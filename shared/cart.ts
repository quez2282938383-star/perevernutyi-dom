import type { Tariff, TariffCode } from './types';

/** Количество по кодам тарифов. Нулевые позиции можно не указывать. */
export type CartQuantities = Partial<Record<TariffCode, number>>;

export const MAX_QTY = 99;

const HOUSE_CODES: readonly TariffCode[] = [
  'HOUSE_ADULT',
  'HOUSE_CHILD',
  'HOUSE_BENEFIT',
  'HOUSE_QUEST',
  'HOUSE_GROUP',
];

export type CartProblem = 'EMPTY' | 'GROUP_MIN_10' | 'QTY_INVALID';

export interface CartLine {
  code: TariffCode;
  qty: number;
  unitPrice: number;
  isCompanion: boolean;
}

export interface NormalizedCart {
  quantities: CartQuantities;
  /** Строки заказа, включая бесплатных сопровождающих. */
  lines: CartLine[];
  houseTickets: number;
  documentsRequired: number;
  total: number;
  problem: CartProblem | null;
}

export function countHouseTickets(cart: CartQuantities): number {
  return HOUSE_CODES.reduce((sum, code) => sum + (cart[code] ?? 0), 0);
}

/**
 * Единый расчёт корзины для приложения и сервера.
 * Все билеты в Тоннель складываются: в пределах числа билетов в Дом они идут
 * по спеццене, остальные — по обычной.
 */
export function normalizeCart(cart: CartQuantities, tariffs: readonly Tariff[]): NormalizedCart {
  const houseTickets = countHouseTickets(cart);
  const tunnelTotal = (cart.TUNNEL_STD ?? 0) + (cart.TUNNEL_GUEST ?? 0);
  const guest = Math.min(tunnelTotal, houseTickets);
  const source: CartQuantities = { ...cart, TUNNEL_GUEST: guest, TUNNEL_STD: tunnelTotal - guest };

  const quantities: CartQuantities = {};
  const lines: CartLine[] = [];
  let documentsRequired = 0;
  let total = 0;
  let problem: CartProblem | null = null;

  for (const tariff of tariffs) {
    const qty = source[tariff.code] ?? 0;
    if (!Number.isInteger(qty) || qty < 0 || qty > MAX_QTY * 2) {
      problem = 'QTY_INVALID';
      continue;
    }
    if (qty === 0) continue;
    if (qty < tariff.minQty) problem ??= 'GROUP_MIN_10';
    quantities[tariff.code] = qty;
    lines.push({ code: tariff.code, qty, unitPrice: tariff.price, isCompanion: false });
    if (tariff.freeCompanion) {
      lines.push({ code: tariff.code, qty: 1, unitPrice: 0, isCompanion: true });
    }
    if (tariff.requiresDocument) documentsRequired += qty;
    total += tariff.price * qty;
  }

  if (problem === null && total === 0) problem = 'EMPTY';
  return { quantities, lines, houseTickets, documentsRequired, total, problem };
}

/** Следующее количество при нажатии «+» или «−» с учётом группового минимума. */
export function stepQuantity(tariff: Tariff, current: number, direction: 1 | -1): number {
  if (direction === 1) {
    return current === 0 && tariff.minQty > 1 ? tariff.minQty : Math.min(MAX_QTY, current + 1);
  }
  return current <= tariff.minQty ? 0 : current - 1;
}

/** Нажатие «+»/«−» на карточке тарифа. */
export function stepCart(
  cart: CartQuantities,
  tariff: Tariff,
  direction: 1 | -1,
  tariffs: readonly Tariff[],
): CartQuantities {
  const next = { ...cart, [tariff.code]: stepQuantity(tariff, cart[tariff.code] ?? 0, direction) };
  return normalizeCart(next, tariffs).quantities;
}

/** Можно ли нажать «+». Спеццена на Тоннель ограничена числом билетов в Дом. */
export function canIncrement(cart: CartQuantities, tariff: Tariff): boolean {
  const qty = cart[tariff.code] ?? 0;
  if (tariff.requiresHouse) return qty < countHouseTickets(cart);
  return qty < MAX_QTY;
}

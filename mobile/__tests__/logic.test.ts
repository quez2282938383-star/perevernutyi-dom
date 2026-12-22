import { canIncrement, normalizeCart, stepCart, type CartQuantities } from '@shared/cart';
import { TARIFFS } from '@shared/content';
import { aqtauDate, bookingDates } from '@shared/dates';
import { formatCode, formatMoney, hidePhone, maskPhone, phoneToE164 } from '@shared/format';
import { highlightRich, matchesSearch, parseRich } from '@shared/richText';
import { dateProblem, lastEntryTime, parseHours } from '@shared/dates';
import { planReminders } from '@/lib/reminders';
import { visitTimer } from '@shared/timer';
import type { TariffCode, TicketDto } from '@shared/types';
import { pickTicket, ticketToThank } from '@/lib/pickTicket';
import kk from '@/i18n/kk.json';
import ru from '@/i18n/ru.json';

const tariff = (code: TariffCode) => {
  const found = TARIFFS.find((t) => t.code === code);
  if (found === undefined) throw new Error(code);
  return found;
};
const step = (cart: CartQuantities, code: TariffCode, direction: 1 | -1) => stepCart(cart, tariff(code), direction, TARIFFS);

describe('normalizeCart', () => {
  it('считает пример с макета', () => {
    const cart = normalizeCart({ HOUSE_ADULT: 1, HOUSE_CHILD: 1, TUNNEL_GUEST: 1, PHOTO_FRAME_10x15: 1 }, TARIFFS);
    expect(formatMoney(cart.total)).toBe('10\u00A0500\u00A0₸');
  });

  it('«+» у обычной цены сначала заполняет спеццену', () => {
    let cart: CartQuantities = { HOUSE_ADULT: 1 };
    cart = step(cart, 'TUNNEL_STD', 1);
    expect(cart).toEqual({ HOUSE_ADULT: 1, TUNNEL_GUEST: 1 });
    cart = step(cart, 'TUNNEL_STD', 1);
    expect(cart).toEqual({ HOUSE_ADULT: 1, TUNNEL_GUEST: 1, TUNNEL_STD: 1 });
    cart = step(cart, 'HOUSE_ADULT', -1);
    expect(cart).toEqual({ TUNNEL_STD: 2 });
  });

  it('спеццена недоступна без билета в Дом', () => {
    expect(canIncrement({}, tariff('TUNNEL_GUEST'))).toBe(false);
    expect(canIncrement({ HOUSE_ADULT: 1 }, tariff('TUNNEL_GUEST'))).toBe(true);
    expect(canIncrement({ HOUSE_ADULT: 1, TUNNEL_GUEST: 1 }, tariff('TUNNEL_GUEST'))).toBe(false);
  });

  it('группа шагает 0 → 10 → 11 и 10 → 0', () => {
    const ten = step({}, 'HOUSE_GROUP', 1);
    expect(ten.HOUSE_GROUP).toBe(10);
    expect(step(ten, 'HOUSE_GROUP', 1).HOUSE_GROUP).toBe(11);
    expect(step(ten, 'HOUSE_GROUP', -1).HOUSE_GROUP).toBeUndefined();
    expect(normalizeCart({ HOUSE_GROUP: 9 }, TARIFFS).problem).toBe('GROUP_MIN_10');
  });
});

describe('форматирование', () => {
  it('телефон: ввод, стирание и вставка', () => {
    expect(maskPhone('+7 7005808191')).toBe('+7 700 580-81-91');
    expect(maskPhone('87005808191')).toBe('+7 700 580-81-91');
    expect(maskPhone('+7 +77005808191')).toBe('+7 700 580-81-91');
    expect(maskPhone('+7 87005808191')).toBe('+7 700 580-81-91');
    expect(maskPhone('+7 700 580-81-915')).toBe('+7 700 580-81-91');
    expect(maskPhone('+7 700 5')).toBe('+7 700 5');
    expect(maskPhone('+7')).toBe('+7 ');
    expect(phoneToE164('+7 700 580-81-91')).toBe('+77005808191');
    expect(phoneToE164('+7 700 580')).toBeNull();
    expect(hidePhone('+77005808191')).toBe('+7 700 •••-81-91');
  });

  it('деньги и код', () => {
    expect(formatMoney(900)).toBe('900\u00A0₸');
    expect(formatMoney(1234567)).toBe('1\u00A0234\u00A0567\u00A0₸');
    expect(formatCode('849217')).toBe('849 217');
  });
});

describe('поиск по FAQ', () => {
  it('не различает регистр и «ё»', () => {
    expect(matchesSearch('УПАДЕТ', 'А дом не упадёт?')).toBe(true);
    expect(matchesSearch('70 тонн', 'фундамент около **70 тонн**')).toBe(true);
    expect(matchesSearch('вертолёт', 'А дом не упадёт?')).toBe(false);
  });

  it('подсвечивает совпадение и сохраняет разметку', () => {
    const parts = highlightRich('около **70 тонн** стали', 'тонн ст');
    expect(parts.map((p) => p.text).join('')).toBe('около 70 тонн стали');
    expect(parts.filter((p) => p.match).map((p) => [p.text, p.bold])).toEqual([['тонн', true], [' ст', false]]);
    expect(parseRich('*курт*')[0]).toMatchObject({ italic: true, text: 'курт' });
  });
});

describe('время', () => {
  const start = '2026-12-22T10:00:00.000Z';
  const at = (sec: number) => Date.parse(start) + sec * 1000;

  it('таймер посещения', () => {
    expect(visitTimer(null, 60, at(0))).toEqual({ text: '60:00', started: false, finished: false });
    expect(visitTimer(start, 60, at(61)).text).toBe('58:59');
    expect(visitTimer(start, 4, at(240))).toEqual({ text: '00:00', started: true, finished: true });
  });

  it('дата считается по Актау', () => {
    expect(aqtauDate(Date.parse('2026-12-22T18:59:00Z'))).toBe('2026-12-22');
    expect(aqtauDate(Date.parse('2026-12-22T19:00:00Z'))).toBe('2026-12-23');
    const dates = bookingDates(Date.parse('2026-12-22T10:00:00Z'));
    expect([dates.length, dates[13]]).toEqual([14, '2027-01-04']);
  });
});

describe('выбор билета', () => {
  const now = Date.parse('2026-12-22T12:00:00Z');
  const ticket = (id: string, patch: Partial<TicketDto>) => ({
    id, orderNumber: 1, code: '000000', qrToken: '', status: 'active' as const, visitDate: '2026-12-25', totalKzt: 0,
    paid: true,
    paymentTitle: '', redeemedAt: null, houseMin: 60, tunnelMin: null, items: [], thanksShown: false, ...patch,
  });
  const ago = (min: number) => new Date(now - min * 60_000).toISOString();

  it('показывает идущее посещение, затем ближайший активный', () => {
    const late = ticket('late', {});
    const soon = ticket('soon', { visitDate: '2026-12-23' });
    const visiting = ticket('visiting', { status: 'used', redeemedAt: ago(20) });
    expect(pickTicket([late, soon, visiting], null, now)?.id).toBe('visiting');
    expect(pickTicket([late, soon], null, now)?.id).toBe('soon');
    expect(pickTicket([late, soon], 'late', now)?.id).toBe('late');
    expect(pickTicket([ticket('old', { status: 'used', redeemedAt: ago(600) })], null, now)).toBeNull();
  });

  it('благодарит один раз и только за недавний визит', () => {
    const done = ticket('done', { status: 'used', redeemedAt: ago(61) });
    expect(ticketToThank([done], now)?.id).toBe('done');
    expect(ticketToThank([{ ...done, thanksShown: true }], now)).toBeNull();
    expect(ticketToThank([ticket('x', { status: 'used', redeemedAt: ago(30) })], now)).toBeNull();
    expect(ticketToThank([ticket('y', { status: 'used', redeemedAt: ago(60 * 48) })], now)).toBeNull();
  });
});

describe('переводы', () => {
  const keys = (value: object, prefix = ''): string[] =>
    Object.entries(value).flatMap(([k, v]) => (typeof v === 'object' && v !== null ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`]));
  it('в русском и казахском одинаковый набор строк', () => {
    expect(keys(kk).sort()).toEqual(keys(ru).sort());
  });
});

describe('запись по графику', () => {
  const schedule = { hoursWeekdays: '15:00 – 22:00', hoursWeekend: '11:00 – 02:00', closedDates: ['2027-01-15'], lastEntryMin: 60 };
  const at = (day: string, time: string) => Date.parse(`${day}T${time}:00+05:00`);

  it('закрывает сегодня за час до закрытия, но не раньше', () => {
    expect(dateProblem('2027-01-13', schedule, at('2027-01-13', '20:59'))).toBeNull();
    expect(dateProblem('2027-01-13', schedule, at('2027-01-13', '21:00'))).toBe('late');
    expect(dateProblem('2027-01-14', schedule, at('2027-01-13', '23:00'))).toBeNull();
    expect(dateProblem('2027-01-15', schedule, at('2027-01-13', '12:00'))).toBe('closed');
    expect(dateProblem('2027-03-01', schedule, at('2027-01-13', '12:00'))).toBe('range');
  });

  it('понимает закрытие после полуночи', () => {
    expect(parseHours('11:00 – 02:00')).toEqual({ open: 660, close: 1560 });
    expect(lastEntryTime('2027-01-16', schedule)).toBe('25:00');
    expect(dateProblem('2027-01-16', schedule, at('2027-01-16', '23:59'))).toBeNull();
    expect(parseHours('круглосуточно')).toBeNull();
  });
});

describe('напоминания', () => {
  const base = { id: 'a', redeemedAt: null, houseMin: 60 } as TicketDto;
  const now = Date.parse('2027-01-13T12:00:00+05:00');
  it('накануне в 18:00 и за 10 минут до конца, прошедшие не ставит', () => {
    const tomorrow = { ...base, status: 'active', visitDate: '2027-01-14' } as TicketDto;
    const today = { ...base, status: 'active', visitDate: '2027-01-13' } as TicketDto;
    const inside = { ...base, status: 'used', visitDate: '2027-01-13', redeemedAt: new Date(now).toISOString() } as TicketDto;
    expect(planReminders([tomorrow, today, inside], now).map((r) => [r.kind, new Date(r.at).toISOString()])).toEqual([
      ['tomorrow', '2027-01-13T13:00:00.000Z'],
      ['ending', '2027-01-13T07:50:00.000Z'],
    ]);
    expect(planReminders([{ ...tomorrow, status: 'cancelled' }], now)).toEqual([]);
  });
});

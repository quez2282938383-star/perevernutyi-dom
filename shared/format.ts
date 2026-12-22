const NBSP = '\u00A0';

export function formatNumber(value: number): string {
  return String(Math.trunc(value)).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
}

/** 10500 → «10 500 ₸» с неразрывными пробелами. */
export function formatMoney(value: number): string {
  return `${formatNumber(value)}${NBSP}₸`;
}

/** «849217» → «849 217» */
export function formatCode(code: string): string {
  const digits = code.replace(/\D/g, '').slice(0, 6);
  return digits.length > 3 ? `${digits.slice(0, 3)} ${digits.slice(3)}` : digits;
}

export function formatOrderNumber(orderNumber: number): string {
  return `#${orderNumber}-АКТ`;
}

/** Маска «+7 700 580-81-91» для поля ввода. */
export function maskPhone(raw: string): string {
  const pastedInternational = /^\+7 \+?[78]\d{10}$/.test(raw);
  const digits = raw.replace(/\D/g, '');
  let rest: string;
  if (raw.startsWith('+')) rest = digits.slice(1);
  else if (digits.length === 11 && /^[78]/.test(digits)) rest = digits.slice(1);
  else rest = digits;
  if (pastedInternational || rest.startsWith('8')) rest = rest.slice(1);
  rest = rest.slice(0, 10);

  let out = '+7 ' + rest.slice(0, 3);
  if (rest.length > 3) out += ' ' + rest.slice(3, 6);
  if (rest.length > 6) out += '-' + rest.slice(6, 8);
  if (rest.length > 8) out += '-' + rest.slice(8, 10);
  return out;
}

/** Маска → E.164, либо null, если номер неполный. */
export function phoneToE164(masked: string): string | null {
  const digits = masked.replace(/\D/g, '');
  return digits.length === 11 && digits.startsWith('7') ? `+${digits}` : null;
}

/** «+77005808191» → «+7 700 •••-81-91» */
export function hidePhone(e164: string): string {
  const d = e164.replace(/\D/g, '');
  return `+7 ${d.slice(1, 4)} •••-${d.slice(7, 9)}-${d.slice(9, 11)}`;
}

/** Телефон для показа: хранение E.164 → маска. */
export function displayPhone(e164: string): string {
  return maskPhone(e164);
}

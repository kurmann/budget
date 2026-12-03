// Amounts are integers in Rappen (1 CHF = 100 Rappen). No floating point in stored data.

const MINUS = '−';

/** Integer division, rounded half away from zero. */
export function divRound(n, d) {
  const sign = n < 0 ? -1 : 1;
  return sign * Math.floor((2 * Math.abs(n) + d) / (2 * d));
}

/** 170000 -> "1'700.00", -67220 -> "−672.20" */
export function formatAmount(rappen) {
  const abs = Math.abs(rappen);
  const whole = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, "'");
  const cents = String(abs % 100).padStart(2, '0');
  return `${rappen < 0 ? MINUS : ''}${whole}.${cents}`;
}

/** "1'700.00", "1700", "1700,5", "−12.30" -> Rappen. Returns null if not a valid amount. */
export function parseAmount(text) {
  const cleaned = String(text ?? '')
    .trim()
    .replace(/[\s'’`]/g, '')
    .replace(MINUS, '-')
    .replace(',', '.');
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) return null;
  const value = Number(match[2]) * 100 + Number((match[3] ?? '').padEnd(2, '0'));
  if (!Number.isSafeInteger(value)) return null;
  return match[1] && value !== 0 ? -value : value;
}

/** Plain decimal for input fields: 170000 -> "1700.00" */
export function toInput(rappen) {
  if (rappen === null || rappen === undefined) return '';
  return formatAmount(rappen).replace(/'/g, '').replace(MINUS, '-');
}

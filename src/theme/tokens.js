// ZYAM POS v2 — token names for JS (chart colours, payment-method whitelist).
// Values mirror theme/tokens.css. Components never hard-code hex.
export const TOKENS = {
  lime: '#C6F135',
  limeHover: '#A8D92E',
  limeInk: '#101613',
  canvasDark: '#0F0F0F',
  cardDark: '#1F1F1F',
  inkDark: '#F4F4F1',
  ink2Dark: '#A7A8A1',
  canvasLight: '#F4F3EF',
  inkLight: '#111827',
  ink2Light: '#5C665F',
  ok: '#22C55E',
  okLight: '#16A34A',
  warn: '#F59E0B',
  warnLight: '#D97706',
  bad: '#EF4444',
  badLight: '#DC2626',
  info: '#60A5FA',
  infoLight: '#2563EB',
}

// Payment methods — server whitelist order: Cash first in Pakistan.
export const PAYMENT_METHODS = ['cash', 'jazzcash', 'easypaisa', 'card', 'raast', 'udhaar', 'points']
export const PAYMENT_METHOD_LABELS = {
  cash: 'Cash',
  card: 'Card',
  jazzcash: 'JazzCash',
  easypaisa: 'Easypaisa',
  raast: 'Raast',
  udhaar: 'Udhaar',
  points: 'Points',
}

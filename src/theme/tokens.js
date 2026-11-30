// Zyam POS — design tokens (single source of truth; index.css @theme mirrors these).
// Midnight + Lime. Lime is accent only (10-15% of screen).
export const COLORS = {
  midnight: '#0E0F13',
  midnightSoft: '#17181D',
  midnightCard: '#1D1F26',
  paper: '#F7F7F5',
  ink: '#141414',
  lime: '#C6F135',
  limeDark: '#A8D61F',
  ok: '#22C55E', // green = ok / free / done
  warn: '#F59E0B', // amber = warning / pending
  bad: '#EF4444', // red = urgent / out of stock
  muted: '#6B7280', // grey = closed / off
}

export const MOTION = {
  fast: 150, // ms — item tap, chip toggle
  normal: 200, // ms — panel open, total count-up
  slow: 250, // ms — KOT card slide-in, toast slide-up
  ease: 'cubic-bezier(0.22, 1, 0.36, 1)',
}

export const BREAKPOINTS = {
  mobile: '1-col bottom nav (<768px)',
  tablet: '2-col, icons-only sidebar (768-1279px)',
  desktop: '3-col (1280px+)',
}

// Payment methods — the ONLY methods the server accepts (14-hacks fix #6).
export const PAYMENT_METHODS = [
  'cash',
  'card',
  'easypaisa',
  'jazzcash',
  'raast',
  'udhaar',
  'points',
]

export const TRIAL_DAYS = 7
export const MONTHLY_PRICE_PKR = 1500
export const WHATSAPP_NUMBER = '923200025667'
export const WHATSAPP_LINK = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(
  'Assalam-o-Alaikum! I want to start the 7-day free trial of Zyam POS.'
)}`

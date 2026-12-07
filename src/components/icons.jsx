// ZYAM POS v2 — ONE line-icon set (Lucide-style, 1.5px stroke, rounded caps).
// This file is the only icon source. No emoji icons, no second icon set.
const P = ({ children, size = 18, className = '', ...rest }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true" {...rest}>{children}</svg>
)
export const Icon = {
  home: (p) => <P {...p}><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V21h14V9.5" /></P>,
  cart: (p) => <P {...p}><circle cx="9" cy="20" r="1.6" /><circle cx="17" cy="20" r="1.6" /><path d="M3 4h2l2.4 11.2a1.5 1.5 0 0 0 1.5 1.2h7.9a1.5 1.5 0 0 0 1.5-1.2L20 7H6" /></P>,
  receipt: (p) => <P {...p}><path d="M5 3h14v18l-2.3-1.5L14.4 21l-2.4-1.5L9.6 21l-2.3-1.5L5 21z" /><path d="M9 8h6M9 12h6" /></P>,
  table: (p) => <P {...p}><rect x="3" y="7" width="18" height="10" rx="2" /><path d="M7 7V5M17 7V5M7 17v2M17 17v2" /></P>,
  kitchen: (p) => <P {...p}><path d="M4 17h16M6 17V7a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v10" /><path d="M9 9h.01M15 9h.01M12 12v3" /></P>,
  box: (p) => <P {...p}><path d="M21 8 12 3 3 8v8l9 5 9-5z" /><path d="M3 8l9 5 9-5M12 13v8" /></P>,
  users: (p) => <P {...p}><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.8-3.2 3.4-5 6.5-5s5.7 1.8 6.5 5" /><path d="M16 4.5a3.5 3.5 0 0 1 0 7M17.5 15.5c2 .6 3.5 2 4 4.5" /></P>,
  user: (p) => <P {...p}><circle cx="12" cy="8" r="3.5" /><path d="M5 20c.8-3.2 3.4-5 7-5s6.2 1.8 7 5" /></P>,
  chart: (p) => <P {...p}><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></P>,
  wallet: (p) => <P {...p}><rect x="3" y="6" width="18" height="14" rx="2" /><path d="M3 10h18M16 15h2" /></P>,
  settings: (p) => <P {...p}><circle cx="12" cy="12" r="3" /><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3 1a7 7 0 0 0-2-1.2L14.2 3h-4l-.4 2.7a7 7 0 0 0-2 1.2l-2.3-1-2 3.4 2 1.5A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.5 2 3.4 2.3-1a7 7 0 0 0 2 1.2l.4 2.7h4l.4-2.7a7 7 0 0 0 2-1.2l2.3 1 2-3.4-2-1.5c.1-.4.1-.8.1-1.2z" /></P>,
  search: (p) => <P {...p}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></P>,
  plus: (p) => <P {...p}><path d="M12 5v14M5 12h14" /></P>,
  minus: (p) => <P {...p}><path d="M5 12h14" /></P>,
  x: (p) => <P {...p}><path d="M6 6l12 12M18 6 6 18" /></P>,
  check: (p) => <P {...p}><path d="m4 12.5 5 5L20 6.5" /></P>,
  chevronDown: (p) => <P {...p}><path d="m6 9 6 6 6-6" /></P>,
  chevronRight: (p) => <P {...p}><path d="m9 6 6 6-6 6" /></P>,
  arrowRight: (p) => <P {...p}><path d="M4 12h16m-6-6 6 6-6 6" /></P>,
  arrowUpRight: (p) => <P {...p}><path d="M7 17 17 7M8 7h9v9" /></P>,
  sun: (p) => <P {...p}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></P>,
  moon: (p) => <P {...p}><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></P>,
  logout: (p) => <P {...p}><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" /></P>,
  bell: (p) => <P {...p}><path d="M18 8a6 6 0 1 0-12 0c0 7-3 8-3 8h18s-3-1-3-8" /><path d="M10.3 21a2 2 0 0 0 3.4 0" /></P>,
  alert: (p) => <P {...p}><path d="M12 3 2 20h20z" /><path d="M12 10v4M12 17.5h.01" /></P>,
  tag: (p) => <P {...p}><path d="M20.6 13.4 12 22 2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8z" /><circle cx="7.5" cy="7.5" r="1.2" /></P>,
  printer: (p) => <P {...p}><path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" /><rect x="6" y="14" width="12" height="7" /></P>,
  wifi: (p) => <P {...p}><path d="M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M2 9a15 15 0 0 1 20 0" /><circle cx="12" cy="19.5" r="1" /></P>,
  wifiOff: (p) => <P {...p}><path d="m2 2 20 20M8.5 16a5 5 0 0 1 7 0M5 12.5a10 10 0 0 1 5-2.7M12 20h.01M2 9a15 15 0 0 1 6.4-3.4" /></P>,
  book: (p) => <P {...p}><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V2H6.5A2.5 2.5 0 0 0 4 4.5z" /><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5" /></P>,
  grad: (p) => <P {...p}><path d="m2 9 10-5 10 5-10 5z" /><path d="M6 11.5V16c0 1.7 2.7 3 6 3s6-1.3 6-3v-4.5M22 9v5" /></P>,
  clock: (p) => <P {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></P>,
  copy: (p) => <P {...p}><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></P>,
  refresh: (p) => <P {...p}><path d="M21 12a9 9 0 1 1-2.6-6.4M21 3v6h-6" /></P>,
  menu: (p) => <P {...p}><path d="M4 6h16M4 12h16M4 18h16" /></P>,
  dots: (p) => <P {...p}><circle cx="5" cy="12" r="1.4" /><circle cx="12" cy="12" r="1.4" /><circle cx="19" cy="12" r="1.4" /></P>,
  lock: (p) => <P {...p}><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></P>,
  eye: (p) => <P {...p}><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" /><circle cx="12" cy="12" r="3" /></P>,
  whatsapp: (p) => <P {...p}><path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.5L3 21l2-5.4A8.5 8.5 0 1 1 21 11.5z" /><path d="M9 9.5c.5 2.5 3 5 5.5 5.5l1-1.5-2-1-1 .5c-.8-.5-1.5-1.2-2-2l.5-1-1-2z" /></P>,
  download: (p) => <P {...p}><path d="M12 3v12m-6-4 6 6 6-6M4 21h16" /></P>,
  trash: (p) => <P {...p}><path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6" /></P>,
  edit: (p) => <P {...p}><path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z" /></P>,
  star: (p) => <P {...p}><path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z" /></P>,
  zap: (p) => <P {...p}><path d="M13 2 3 14h7l-1 8 10-12h-7z" /></P>,
  shield: (p) => <P {...p}><path d="M12 22s8-3.5 8-10V5l-8-3-8 3v7c0 6.5 8 10 8 10z" /></P>,
  globe: (p) => <P {...p}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.6 3.8 5.7 3.8 9S14.5 18.4 12 21c-2.5-2.6-3.8-5.7-3.8-9S9.5 5.6 12 3z" /></P>,
  grid: (p) => <P {...p}><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></P>,
  filter: (p) => <P {...p}><path d="M3 5h18l-7 8v5l-4 2v-7z" /></P>,
  trending: (p) => <P {...p}><path d="m3 17 6-6 4 4 8-8" /><path d="M15 7h6v6" /></P>,
  package: (p) => <P {...p}><path d="M21 8 12 3 3 8v8l9 5 9-5z" /><path d="M3.5 8.5 12 13l8.5-4.5M12 13v8" /></P>,
  // --- Food icons (restaurant menu tiles, counter grid) ------------------
  bowl: (p) => <P {...p}><path d="M4 12h16a8 8 0 0 1-16 0z" /><path d="M9 5.5c0-1.6 1.8-1.6 1.8-3.2M14.5 5.5c0-1.6 1.8-1.6 1.8-3.2" /><path d="M9 20h6" /></P>,
  cup: (p) => <P {...p}><path d="M5 9h11v5a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4z" /><path d="M16 10h1.5a2.5 2.5 0 0 1 0 5H16" /><path d="M8 6c0-1.2 1.2-1.2 1.2-2.4M12 6c0-1.2 1.2-1.2 1.2-2.4" /></P>,
  dessert: (p) => <P {...p}><path d="M4 20h16M5 20v-6.5L12 8l7 5.5V20" /><circle cx="12" cy="5.5" r="1.3" /><path d="M9 16.5h6" /></P>,
  bread: (p) => <P {...p}><ellipse cx="12" cy="13.5" rx="8.5" ry="5.5" /><path d="M8 11.5l1.8 4M12 11l1.8 4M16 11.5l1.8 4" /></P>,
  kebab: (p) => <P {...p}><path d="M4 20 20 4" /><circle cx="9" cy="15" r="2.1" /><circle cx="13" cy="11" r="2.1" /><circle cx="17" cy="7" r="2.1" /></P>,
  fries: (p) => <P {...p}><path d="M7 10.5h10l-1.2 9.5a1 1 0 0 1-1 .9H9.2a1 1 0 0 1-1-.9z" /><path d="M9.5 10.5V5M12.5 10.5V3.5M15.5 10.5V5" /></P>,
  bottle: (p) => <P {...p}><path d="M10 2.5h4M10.5 2.5V6L8.5 9.5V20a1.5 1.5 0 0 0 1.5 1.5h4A1.5 1.5 0 0 0 15.5 20V9.5L13.5 6V2.5" /><path d="M8.5 13.5h7" /></P>,
  merge: (p) => <P {...p}><path d="M7 4v4a3 3 0 0 0 3 3h6" /><path d="m13 8 3 3-3 3" /><path d="M17 4v4a3 3 0 0 1-3 3" /></P>,
  split: (p) => <P {...p}><path d="M12 3v4" /><path d="M12 7H8a3 3 0 0 0-3 3v1" /><path d="m6 9-2.5 2.5L6 14" /><path d="M12 7h4a3 3 0 0 1 3 3v1" /><path d="m18 9 2.5 2.5L18 14" /></P>,
  bike: (p) => <P {...p}><circle cx="6" cy="17" r="3.5" /><circle cx="18" cy="17" r="3.5" /><path d="M6 17l3.5-7H14l4 7M9.5 10 8 6h2.5M14 10l-1.5-4H15" /></P>,
  calendar: (p) => <P {...p}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M8 3v4M16 3v4M3 10h18" /></P>,
  flask: (p) => <P {...p}><path d="M9 3h6M10 3v5.5L4.5 18a2 2 0 0 0 1.8 3h11.4a2 2 0 0 0 1.8-3L14 8.5V3" /><path d="M7.5 14h9" /></P>,
  car: (p) => <P {...p}><path d="M5 11 6.5 6h11L19 11M5 11h14a2 2 0 0 1 2 2v4h-2.5M5 11a2 2 0 0 0-2 2v4h2.5" /><circle cx="7.5" cy="17.5" r="1.8" /><circle cx="16.5" cy="17.5" r="1.8" /><path d="M9.3 17.5h5.4" /></P>,
  truck: (p) => <P {...p}><path d="M2 7h12v10H2zM14 10h4l3 3v4h-7" /><circle cx="6.5" cy="17.5" r="1.8" /><circle cx="17" cy="17.5" r="1.8" /></P>,
  phone: (p) => <P {...p}><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.13.96.36 1.9.7 2.8a2 2 0 0 1-.45 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.45c.9.34 1.84.57 2.8.7A2 2 0 0 1 22 16.9z" /></P>,
  navigate: (p) => <P {...p}><path d="m3 11 19-9-9 19-2-8z" /><path d="M21 2 11 13" /></P>,
}
export default Icon

/** Food icon for a menu product: keyword match on the name first, then the
 * category. Returns one of the Icon components above (never an emoji). */
export function foodIconFor(p) {
  const name = String(p?.name || '').toLowerCase()
  const cat = String(p?.category || '').toLowerCase()
  if (/chai|doodh|patti|tea|coffee|lassi|margarita|juice|shake|falooda|milk/.test(name)) return Icon.cup
  if (/cold drink|coke|pepsi|sprite|dew|fanta|water|soda|bottle|345ml|1\.5l/.test(name)) return Icon.bottle
  if (/zarda|gulab|jamun|kheer|rasmalai|cake|falooda|barfi|halwa|dessert|sweet|ice ?cream|brownie|cupcake/.test(name)) return Icon.dessert
  if (/naan|roti|paratha|chapati|bread|kulcha/.test(name)) return Icon.bread
  if (/kabab|kebab|tikka|seekh|shami|boti|malai/.test(name)) return Icon.kebab
  if (/fries|chips|nugget|wings|finger/.test(name)) return Icon.fries
  if (/biryani|karahi|rice|daal|dal|curry|haleem|nihari|handi|soup|salad|raita|chicken|beef|mutton|fish|prawn/.test(name)) return Icon.bowl
  if (cat.includes('beverage') || cat.includes('drink')) return Icon.cup
  if (cat.includes('dessert') || cat.includes('cake')) return Icon.dessert
  if (cat.includes('main')) return Icon.bowl
  return Icon.package
}

/** Category tint for a food tile chip — reuses the cat tokens (midnight +
 * lime palette; the category colours are the existing blue/green/amber). */
export function foodTintFor(p) {
  const cat = String(p?.category || '').toLowerCase()
  if (cat.includes('beverage') || cat.includes('drink')) return 'bg-catbev/15 text-catbev'
  if (cat.includes('dessert') || cat.includes('cake')) return 'bg-catdes/15 text-catdes'
  if (cat.includes('main')) return 'bg-catmain/15 text-catmain'
  return 'bg-lime/15 text-lime'
}

/** Per-mode icon for the landing chooser (and anywhere a mode needs a mark):
 *  same single line-icon set, one icon per business type — never the
 *  generic grid icon for every mode. */
export function modeIconFor(key) {
  switch (key) {
    case 'restaurant': return Icon.bowl
    case 'cafe': return Icon.cup
    case 'fast_food': return Icon.fries
    case 'retail': return Icon.cart
    case 'pharmacy': return Icon.shield
    case 'grocery': return Icon.box
    case 'bakery': return Icon.bread
    case 'electronics': return Icon.zap
    case 'mobile_shop': return Icon.phone
    case 'clothing': return Icon.tag
    case 'shoes': return Icon.package
    case 'cosmetics': return Icon.star
    case 'hardware': return Icon.settings
    case 'bookshop': return Icon.book
    case 'school': return Icon.grad
    case 'academy': return Icon.book
    case 'salon': return Icon.user
    case 'laundry': return Icon.refresh
    case 'services': return Icon.globe
    case 'perfume': return Icon.bottle
    case 'quick_sale': return Icon.trending
    case 'hotel': return Icon.home
    case 'gym': return Icon.users
    case 'clinic': return Icon.plus
    case 'laboratory': return Icon.flask
    case 'distributor': return Icon.truck
    case 'auto_moto': return Icon.car
    case 'small_business': return Icon.grid
    default: return Icon.grid
  }
}

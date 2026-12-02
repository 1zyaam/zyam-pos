// OrderWeb — PUBLIC customer ordering web, route #/order/<slug>. No login.
// Flow (migration 014, manual payment only — NO online gateway anywhere):
//   menu -> cart -> checkout (name + phone + delivery address + JazzCash /
//   Easypaisa) -> place_customer_order -> confirmation screen with the
//   order number, the client's payment details (account title + number,
//   copy buttons, exact amount) and a WhatsApp button that opens wa.me
//   with the order details prefilled so the customer sends the payment
//   screenshot. Tapping WhatsApp marks the proof as sent (best-effort;
//   the link always opens even if that call fails).
// Only get_public_order_site / place_customer_order /
// mark_payment_proof_sent are used here: prices are re-checked
// server-side, so a customer can never set a price or total.
//
// LOOK (2026-12-02, FOODIZO inspiration only — Instagram
// https://www.instagram.com/p/DOV5AuZEtKe/ by siren.uix, designer
// Surendar V; NEVER copied as-is, and the POS itself keeps its
// Midnight+Lime brand): pale mint/green surfaces, soft shadows, rounded
// cards, clean minimal look, strong green primary button, generous even
// spacing (20px rhythm). All styles are scoped `.ow-*` classes in the
// <style> block below — self-contained in this file, nothing in
// index.css and no other worker's files are touched.
//   HOME maps to: order list, search, real business categories, food
//   rows/cards, an "Items selected — total" bar, bottom nav.
//   CHECKOUT maps to FOODIZO "Payout Details": order ID, itemised
//   order, order summary with total, big green primary button.
//   DELIBERATELY NOT INCLUDED (no data exists for them — never
//   invented): % off badges (the public site receives no deals and
//   place_customer_order charges list price + tax only), item-detail
//   rating / calories / size options / ingredients (products carry
//   name/price/category/stock only). Sold-out / low-stock states come
//   from the real stock the RPC returns. Bottom nav is Home/Menu/Cart
//   only — no fake Chats/Profile.
// Language (i18n): every label/message goes through t() (web.* keys).
// Mobile-first: 360px is the primary customer device.
import { useEffect, useMemo, useState } from 'react'
import { getPublicOrderSite, placeCustomerOrder, markPaymentProofSent } from '../lib/api'
import { useLang } from '../lib/i18n'
import { Icon } from '../components/icons'

const METHODS = ['jazzcash', 'easypaisa']
const METHOD_LABEL = { jazzcash: 'JazzCash', easypaisa: 'Easypaisa' }

// Business WhatsApp/phone -> wa.me digits: leading 0 becomes 92.
export function toWaNumber(raw) {
  const digits = String(raw || '').replace(/\D/g, '')
  if (!digits) return ''
  if (digits.startsWith('92')) return digits
  if (digits.startsWith('0')) return `92${digits.slice(1)}`
  return digits
}

function copyText(text, onDone) {
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).then(onDone, () => fallbackCopy(text, onDone))
  } else {
    fallbackCopy(text, onDone)
  }
}
function fallbackCopy(text, onDone) {
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    document.execCommand('copy')
    document.body.removeChild(ta)
    onDone?.()
  } catch { /* copy is nice-to-have; the number stays visible */ }
}

// Small custom inline-SVG illustration, mint/green, self-contained.
// 'success' = cloche + check (confirmation); 'empty' = shopping bag
// (empty cart / empty menu). No external assets, no other files.
function MintIllustration({ kind = 'empty' }) {
  if (kind === 'success') {
    return (
      <svg width="132" height="132" viewBox="0 0 132 132" fill="none" aria-hidden="true">
        <circle cx="66" cy="66" r="60" fill="#DCFCE7" />
        <circle cx="66" cy="66" r="46" fill="#E7F6E9" />
        <path d="M36 84a30 30 0 0 1 60 0v2H36v-2z" fill="#16A34A" />
        <circle cx="66" cy="50" r="5" fill="#16A34A" />
        <rect x="28" y="86" width="76" height="9" rx="4.5" fill="#15803D" />
        <circle cx="98" cy="98" r="17" fill="#fff" stroke="#16A34A" strokeWidth="3" />
        <path d="M90 98l6 6 11-12" stroke="#16A34A" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    )
  }
  return (
    <svg width="132" height="132" viewBox="0 0 132 132" fill="none" aria-hidden="true">
      <circle cx="66" cy="66" r="60" fill="#DCFCE7" />
      <circle cx="66" cy="66" r="46" fill="#E7F6E9" />
      <path d="M42 58h48l-5 40a9 9 0 0 1-9 8H56a9 9 0 0 1-9-8l-5-40z" fill="#fff" stroke="#16A34A" strokeWidth="3" strokeLinejoin="round" />
      <path d="M52 58v-8a14 14 0 0 1 28 0v8" stroke="#16A34A" strokeWidth="3" strokeLinecap="round" />
      <circle cx="56" cy="80" r="4" fill="#86EFAC" />
      <circle cx="72" cy="88" r="4" fill="#86EFAC" />
      <circle cx="76" cy="74" r="3" fill="#BBF7D0" />
    </svg>
  )
}

function slugFromHash() {
  const hash = window.location.hash || ''
  const m = hash.match(/^#\/order\/([^/?#]+)/)
  return m ? decodeURIComponent(m[1]) : ''
}

// Sold out only from real stock: tracked products with stock <= 0.
function isSoldOut(p) {
  return p.track_stock !== false && Number(p.stock ?? 0) <= 0
}
function isLowStock(p) {
  const s = Number(p.stock ?? 0)
  return p.track_stock !== false && s > 0 && s <= 5
}

export default function OrderWeb() {
  const { t, fmtRs, fmtNum } = useLang()
  const [slug, setSlug] = useState(slugFromHash())
  const [site, setSite] = useState(null)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('all')
  const [cart, setCart] = useState({})
  const [step, setStep] = useState('menu') // menu | checkout | done
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [address, setAddress] = useState('')
  const [method, setMethod] = useState('')
  const [formError, setFormError] = useState('')
  const [placing, setPlacing] = useState(false)
  const [placed, setPlaced] = useState(null) // {order_id, order_no, total, payment_method}
  const [proofSent, setProofSent] = useState(false)
  const [copiedKey, setCopiedKey] = useState('')

  useEffect(() => {
    function onHash() { setSlug(slugFromHash()) }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    if (!slug) { setNotFound(true); setLoading(false); return }
    setLoading(true)
    setNotFound(false)
    setError('')
    setSite(null)
    setCart({})
    setStep('menu')
    setPlaced(null)
    setProofSent(false)
    getPublicOrderSite(slug)
      .then((data) => { setSite(data); setLoading(false) })
      .catch((err) => {
        if (/business_not_found/i.test(err.message)) setNotFound(true)
        else setError(err.message)
        setLoading(false)
      })
  }, [slug])

  const products = useMemo(() => (Array.isArray(site?.products) ? site.products : []), [site])
  const categories = useMemo(() => {
    const seen = []
    for (const p of products) {
      const c = p.category || ''
      if (c && !seen.includes(c)) seen.push(c)
    }
    return seen
  }, [products])
  const enabledMethods = useMemo(
    () => METHODS.filter((m) => site?.payments?.[m]?.enabled && site.payments[m]?.account_number),
    [site],
  )
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase()
    return products.filter((p) => {
      if (category !== 'all' && (p.category || '') !== category) return false
      if (q && !String(p.name || '').toLowerCase().includes(q)) return false
      return true
    })
  }, [products, category, search])

  const cartLines = useMemo(
    () => Object.entries(cart)
      .map(([id, qty]) => ({ product: products.find((p) => String(p.id) === id), qty }))
      .filter((l) => l.product && l.qty > 0),
    [cart, products],
  )
  const subtotal = cartLines.reduce((s, l) => s + Number(l.product.price || 0) * l.qty, 0)
  const taxRate = Number(site?.tax_rate ?? 0.05)
  const tax = Math.round(subtotal * taxRate * 100) / 100
  const total = subtotal + tax
  const cartCount = cartLines.reduce((s, l) => s + l.qty, 0)

  useEffect(() => {
    if (enabledMethods.length && !method) setMethod(enabledMethods[0])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabledMethods.join(',')])

  function setQty(id, qty) {
    setCart((c) => {
      const next = { ...c }
      if (qty <= 0) delete next[id]
      else next[id] = qty
      return next
    })
  }

  function copyField(key, value) {
    copyText(value, () => {
      setCopiedKey(key)
      setTimeout(() => setCopiedKey(''), 2000)
    })
  }

  function goHome() {
    setSearch('')
    setCategory('all')
    setStep('menu')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function placeOrder() {
    if (placing) return
    if (!name.trim() || phone.replace(/\D/g, '').length < 7 || address.trim().length < 5) {
      setFormError(t('web.details_required'))
      return
    }
    if (!method || cartLines.length === 0) return
    setFormError('')
    setPlacing(true)
    try {
      const res = await placeCustomerOrder({
        p_slug: slug,
        p_items: cartLines.map((l) => ({ product_id: l.product.id, qty: l.qty })),
        p_customer_name: name.trim(),
        p_customer_phone: phone.trim(),
        p_delivery_address: address.trim(),
        p_payment_method: method,
      })
      setPlaced(res)
      setCart({})
      setStep('done')
      window.scrollTo({ top: 0 })
    } catch (e) {
      setFormError(t('web.place_failed', { msg: e.message }))
    } finally {
      setPlacing(false)
    }
  }

  function onWhatsAppClick() {
    // Best-effort: the wa.me link opens regardless of this call.
    if (placed?.order_id && !proofSent) {
      markPaymentProofSent(placed.order_id)
        .then(() => setProofSent(true))
        .catch(() => { /* link still opens; proof stays 'none' server-side */ })
    }
  }

  const waNumber = site ? toWaNumber(site.whatsapp) : ''
  const payCfg = placed ? site?.payments?.[placed.payment_method] : null
  const showBottomNav = step !== 'done'
  const showItemsBar = step === 'menu' && cartCount > 0

  return (
    <div className="ow-page">
      <style>{`
        .ow-page { min-height: 100vh; background: #E9F6EC; color: #17301F; font-family: inherit; }
        .ow-wrap { max-width: 672px; margin: 0 auto; padding: 20px 20px 0; }
        .ow-card { background: #fff; border: 1px solid #DCEFE0; border-radius: 24px; box-shadow: 0 10px 28px rgba(21,101,52,.08); }
        .ow-btn-primary { display: inline-flex; align-items: center; justify-content: center; gap: 8px; padding: 14px 24px; border-radius: 9999px; background: #16A34A; color: #fff; font-weight: 700; font-size: 15px; line-height: 1.25; border: none; cursor: pointer; transition: background-color 150ms ease, transform 150ms ease; }
        .ow-btn-primary:hover { background: #15803D; }
        .ow-btn-primary:active { transform: scale(.97); }
        .ow-btn-primary:disabled { opacity: .5; cursor: not-allowed; }
        .ow-btn-ghost { display: inline-flex; align-items: center; justify-content: center; gap: 8px; padding: 12px 24px; border-radius: 9999px; background: #fff; color: #15803D; font-weight: 700; font-size: 14px; line-height: 1.25; border: 1px solid #BBE3C3; cursor: pointer; transition: background-color 150ms ease, transform 150ms ease; }
        .ow-btn-ghost:hover { background: #F0FAF2; }
        .ow-btn-ghost:active { transform: scale(.97); }
        .ow-chip { flex-shrink: 0; padding: 8px 18px; border-radius: 9999px; background: #fff; color: #17301F; font-size: 14px; font-weight: 600; border: 1px solid #DCEFE0; cursor: pointer; transition: background-color 150ms ease, color 150ms ease; }
        .ow-chip-active { background: #16A34A; color: #fff; border-color: #16A34A; }
        .ow-search { width: 100%; border-radius: 9999px; border: 1px solid #DCEFE0; background: #fff; padding: 13px 16px 13px 44px; font-size: 15px; color: #17301F; outline: none; box-shadow: 0 6px 20px rgba(21,101,52,.07); }
        .ow-search::placeholder { color: #8AA392; }
        .ow-search:focus { border-color: #16A34A; }
        .ow-input { width: 100%; border-radius: 16px; border: 1px solid #DCEFE0; background: #F8FCF9; padding: 12px 14px; font-size: 15px; color: #17301F; outline: none; }
        .ow-input::placeholder { color: #8AA392; }
        .ow-input:focus { border-color: #16A34A; background: #fff; }
        .ow-label { display: block; font-size: 13px; font-weight: 700; color: #5C7263; }
        .ow-muted { color: #5C7263; }
        .ow-price { color: #15803D; font-weight: 800; font-variant-numeric: tabular-nums; }
        .ow-step-btn { display: inline-flex; align-items: center; justify-content: center; width: 34px; height: 34px; border-radius: 9999px; border: none; background: #16A34A; color: #fff; cursor: pointer; transition: transform 150ms ease; }
        .ow-step-btn:active { transform: scale(.92); }
        .ow-step-btn:disabled { opacity: .45; cursor: not-allowed; }
        .ow-food { display: flex; align-items: center; gap: 16px; padding: 20px; }
        .ow-food-img { width: 64px; height: 64px; flex-shrink: 0; border-radius: 18px; object-fit: cover; }
        .ow-food-tile { width: 64px; height: 64px; flex-shrink: 0; border-radius: 18px; background: #E7F6E9; color: #16A34A; display: flex; align-items: center; justify-content: center; }
        .ow-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; border-radius: 16px; border: 1px solid #E4F2E7; background: #F8FCF9; padding: 12px 16px; font-size: 14px; }
        .ow-nav { position: fixed; left: 0; right: 0; bottom: 0; z-index: 40; background: #fff; border-top: 1px solid #DCEFE0; box-shadow: 0 -6px 24px rgba(21,101,52,.08); }
        .ow-nav-inner { max-width: 672px; margin: 0 auto; padding: 8px 20px calc(10px + env(safe-area-inset-bottom)); display: grid; grid-template-columns: repeat(3, 1fr); }
        .ow-nav-item { display: flex; flex-direction: column; align-items: center; gap: 3px; padding: 6px 0; background: none; border: none; cursor: pointer; font-size: 12px; font-weight: 600; color: #8AA392; }
        .ow-nav-item-active { color: #15803D; }
        .ow-nav-badge { position: relative; }
        .ow-nav-count { position: absolute; top: -6px; right: -14px; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 9999px; background: #16A34A; color: #fff; font-size: 11px; font-weight: 800; display: flex; align-items: center; justify-content: center; }
        .ow-bar { position: fixed; left: 0; right: 0; z-index: 40; padding: 0 20px; }
        .ow-bar-inner { max-width: 632px; margin: 0 auto; background: #17301F; color: #fff; border-radius: 20px; box-shadow: 0 12px 32px rgba(23,48,31,.30); padding: 14px 14px 14px 20px; display: flex; align-items: center; gap: 12px; }
        .ow-empty { display: flex; flex-direction: column; align-items: center; text-align: center; padding: 48px 24px; }
        .ow-empty h3 { margin: 20px 0 0; font-size: 19px; font-weight: 800; }
        .ow-empty p { margin: 8px 0 0; max-width: 340px; font-size: 14px; line-height: 1.6; color: #5C7263; }
        @media (prefers-reduced-motion: reduce) { .ow-btn-primary, .ow-btn-ghost, .ow-step-btn, .ow-chip { transition: none !important; } }
      `}</style>

      {loading ? (
        <div className="ow-wrap"><p className="ow-muted">{t('common.loading')}</p></div>
      ) : notFound ? (
        <div className="ow-wrap">
          <div className="ow-card ow-empty">
            <MintIllustration kind="empty" />
            <h3>{t('web.not_found')}</h3>
            <p>{t('web.not_found_body')}</p>
            <a href="#/" className="ow-btn-ghost" style={{ marginTop: 20, textDecoration: 'none' }}>{t('site.back_home')}</a>
          </div>
        </div>
      ) : error || !site ? (
        <div className="ow-wrap">
          <div className="ow-card ow-empty">
            <MintIllustration kind="empty" />
            <h3>{t('site.error_title')}</h3>
            <p>{error || t('web.load_failed', { msg: '' })}</p>
            <button type="button" className="ow-btn-primary" style={{ marginTop: 20 }} onClick={() => window.location.reload()}>{t('common.retry')}</button>
          </div>
        </div>
      ) : step === 'done' && placed ? (
        <Confirmation
          t={t} fmtRs={fmtRs} fmtNum={fmtNum} site={site} placed={placed} name={name}
          payCfg={payCfg} waNumber={waNumber} proofSent={proofSent}
          copiedKey={copiedKey} copyField={copyField} onWhatsAppClick={onWhatsAppClick}
          onOrderAgain={() => { setStep('menu'); setPlaced(null); setProofSent(false); window.scrollTo({ top: 0 }) }}
        />
      ) : (
        <div className="ow-wrap" style={{ paddingBottom: showItemsBar ? 168 : 104 }}>
          <header style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
            {site.logo ? (
              <img src={site.logo} alt="" style={{ width: 52, height: 52, flexShrink: 0, borderRadius: 18, objectFit: 'cover', border: '1px solid #DCEFE0' }} />
            ) : (
              <span style={{ width: 52, height: 52, flexShrink: 0, borderRadius: 18, background: '#fff', border: '1px solid #DCEFE0', color: '#16A34A', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 6px 20px rgba(21,101,52,.07)' }}>
                <Icon name="store" size={26} />
              </span>
            )}
            <div style={{ minWidth: 0 }}>
              <h1 style={{ margin: 0, fontSize: 26, fontWeight: 800, lineHeight: 1.2 }}>{site.name}</h1>
              {site.address && <p style={{ margin: '4px 0 0', fontSize: 14, color: '#5C7263' }}>{site.address}</p>}
              {site.phone && <p style={{ margin: '2px 0 0', fontSize: 14, color: '#5C7263' }}>{site.phone}</p>}
            </div>
          </header>

          {step === 'menu' && (
            <>
              <div style={{ position: 'relative', marginTop: 20 }}>
                <span style={{ position: 'absolute', left: 16, top: '50%', transform: 'translateY(-50%)', color: '#8AA392', pointerEvents: 'none', display: 'flex' }}>
                  <Icon name="search" size={18} />
                </span>
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t('web.search_ph')}
                  className="ow-search"
                />
              </div>
              {categories.length > 0 && (
                <div style={{ marginTop: 16, display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 4 }}>
                  <button type="button" onClick={() => setCategory('all')} className={`ow-chip ${category === 'all' ? 'ow-chip-active' : ''}`}>
                    {t('web.all')}
                  </button>
                  {categories.map((c) => (
                    <button key={c} type="button" onClick={() => setCategory(c)} className={`ow-chip ${category === c ? 'ow-chip-active' : ''}`}>
                      {c}
                    </button>
                  ))}
                </div>
              )}

              <h2 style={{ margin: '24px 0 0', fontSize: 19, fontWeight: 800 }}>{t('web.menu')}</h2>
              {products.length === 0 || visible.length === 0 ? (
                <div className="ow-card ow-empty" style={{ marginTop: 16 }}>
                  <MintIllustration kind="empty" />
                  <h3>{t('web.empty_menu')}</h3>
                  <p>{t('web.empty_menu_body')}</p>
                </div>
              ) : (
                <div style={{ marginTop: 16, display: 'grid', gap: 16 }}>
                  {visible.map((p) => {
                    const qty = cart[p.id] || 0
                    const soldOut = isSoldOut(p)
                    const low = !soldOut && isLowStock(p)
                    return (
                      <div key={p.id} className="ow-card ow-food">
                        {p.image ? (
                          <img src={p.image} alt="" className="ow-food-img" />
                        ) : (
                          <span className="ow-food-tile"><Icon name="package" size={28} /></span>
                        )}
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontWeight: 700, fontSize: 15, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</div>
                          {p.category && <div style={{ fontSize: 13, color: '#5C7263', marginTop: 2 }}>{p.category}</div>}
                          <div className="ow-price" style={{ marginTop: 4, fontSize: 15 }}>{fmtRs(p.price)}</div>
                          {soldOut && <div style={{ fontSize: 12, fontWeight: 700, color: '#8AA392', marginTop: 2 }}>{t('web.sold_out')}</div>}
                          {low && <div style={{ fontSize: 12, fontWeight: 600, color: '#5C7263', marginTop: 2 }}>{t('web.only_left', { count: Number(p.stock) })}</div>}
                        </div>
                        {soldOut ? (
                          <span style={{ flexShrink: 0, padding: '8px 16px', borderRadius: 9999, background: '#F0F4F0', color: '#8AA392', fontSize: 13, fontWeight: 700 }}>{t('web.sold_out')}</span>
                        ) : qty === 0 ? (
                          <button type="button" onClick={() => setQty(p.id, 1)} className="ow-btn-primary" style={{ flexShrink: 0, padding: '10px 18px' }}>
                            <Icon name="plus" size={16} /> {t('web.add')}
                          </button>
                        ) : (
                          <span style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 4, padding: 4, borderRadius: 9999, border: '1px solid #DCEFE0', background: '#F8FCF9' }}>
                            <button type="button" onClick={() => setQty(p.id, qty - 1)} className="ow-step-btn" aria-label="−">
                              <Icon name="minus" size={16} />
                            </button>
                            <span style={{ width: 24, textAlign: 'center', fontSize: 15, fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>{fmtNum(qty)}</span>
                            <button type="button" onClick={() => setQty(p.id, qty + 1)} className="ow-step-btn" aria-label="+">
                              <Icon name="plus" size={16} />
                            </button>
                          </span>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </>
          )}

          {step === 'checkout' && (
            <>
              <div className="ow-card" style={{ marginTop: 20, padding: 20 }}>
                <h2 style={{ margin: 0, fontSize: 19, fontWeight: 800 }}>{t('web.payout_details')}</h2>
                <div style={{ marginTop: 16, display: 'grid', gap: 8 }}>
                  <div className="ow-row">
                    <span className="ow-muted">{t('web.order_no')}</span>
                    <span style={{ fontWeight: 700 }}>{t('web.new_order')}</span>
                  </div>
                  {cartLines.length === 0 ? (
                    <p className="ow-muted" style={{ margin: '8px 0 0', fontSize: 14 }}>{t('web.cart_empty')}</p>
                  ) : (
                    <>
                      {cartLines.map((l) => (
                        <div key={l.product.id} className="ow-row">
                          <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {l.product.name} <span className="ow-muted">× {fmtNum(l.qty)}</span>
                          </span>
                          <span style={{ flexShrink: 0, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{fmtRs(Number(l.product.price || 0) * l.qty)}</span>
                        </div>
                      ))}
                      <div className="ow-row">
                        <span className="ow-muted">{t('web.subtotal')}</span>
                        <span style={{ fontVariantNumeric: 'tabular-nums' }}>{fmtRs(subtotal)}</span>
                      </div>
                      <div className="ow-row">
                        <span className="ow-muted">{t('web.tax')}</span>
                        <span style={{ fontVariantNumeric: 'tabular-nums' }}>{fmtRs(tax)}</span>
                      </div>
                      <div className="ow-row" style={{ background: '#E7F6E9', borderColor: '#BBE3C3' }}>
                        <span style={{ fontWeight: 800 }}>{t('web.total')}</span>
                        <span className="ow-price" style={{ fontSize: 17 }}>{fmtRs(total)}</span>
                      </div>
                    </>
                  )}
                </div>
              </div>

              {enabledMethods.length === 0 ? (
                <div className="ow-card ow-empty" style={{ marginTop: 20 }}>
                  <MintIllustration kind="empty" />
                  <h3>{t('web.no_payment')}</h3>
                  <p>{t('web.no_payment_body')}</p>
                  {site.phone && (
                    <a href={`tel:${site.phone.replace(/[^0-9+]/g, '')}`} className="ow-btn-primary" style={{ marginTop: 20, textDecoration: 'none' }}>
                      <Icon name="phone" size={18} /> {t('web.call_business')}
                    </a>
                  )}
                </div>
              ) : (
                <div className="ow-card" style={{ marginTop: 20, padding: 20 }}>
                  <h2 style={{ margin: 0, fontSize: 19, fontWeight: 800 }}>{t('web.your_details')}</h2>
                  <div style={{ marginTop: 16, display: 'grid', gap: 16 }}>
                    <label className="ow-label">{t('web.name')}
                      <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('web.name_ph')} className="ow-input" style={{ marginTop: 6 }} />
                    </label>
                    <label className="ow-label">{t('web.phone')}
                      <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={t('web.phone_ph')} inputMode="tel" className="ow-input" style={{ marginTop: 6 }} />
                    </label>
                    <label className="ow-label">{t('web.address')}
                      <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder={t('web.address_ph')} className="ow-input" style={{ marginTop: 6 }} />
                    </label>
                    <fieldset style={{ border: 'none', margin: 0, padding: 0 }}>
                      <legend className="ow-label">{t('web.pay_method')}</legend>
                      <p style={{ margin: '6px 0 0', fontSize: 13, color: '#5C7263' }}>{t('web.pay_method_note')}</p>
                      <div style={{ marginTop: 10, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                        {enabledMethods.map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setMethod(m)}
                            aria-pressed={method === m}
                            style={{
                              padding: '14px 12px', borderRadius: 16, fontSize: 14, fontWeight: 700, cursor: 'pointer',
                              border: method === m ? '2px solid #16A34A' : '1px solid #DCEFE0',
                              background: method === m ? '#E7F6E9' : '#F8FCF9',
                              color: method === m ? '#15803D' : '#17301F',
                            }}
                          >
                            {METHOD_LABEL[m]}
                          </button>
                        ))}
                      </div>
                    </fieldset>
                  </div>
                  {formError && <p style={{ margin: '16px 0 0', borderRadius: 16, border: '1px solid #FECACA', background: '#FEF2F2', color: '#991B1B', padding: '12px 16px', fontSize: 14 }}>{formError}</p>}
                  <button type="button" onClick={placeOrder} disabled={placing || cartLines.length === 0} className="ow-btn-primary" style={{ width: '100%', marginTop: 20, padding: '16px 24px', fontSize: 16 }}>
                    {placing ? t('web.placing') : `${t('web.checkout')} — ${fmtRs(total)}`}
                  </button>
                  <button type="button" onClick={() => setStep('menu')} className="ow-btn-ghost" style={{ width: '100%', marginTop: 10 }}>
                    {t('web.back_to_menu')}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {showItemsBar && (
        <div className="ow-bar" style={{ bottom: 76 }}>
          <div className="ow-bar-inner">
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontSize: 12, color: 'rgba(255,255,255,.7)' }}>{t('web.items_selected', { count: cartCount })}</div>
              <div style={{ fontSize: 18, fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>{fmtRs(total)}</div>
            </div>
            <button type="button" onClick={() => setStep('checkout')} className="ow-btn-primary" style={{ flexShrink: 0, background: '#22C55E' }}>
              {t('web.checkout')}
            </button>
          </div>
        </div>
      )}

      {showBottomNav && (
        <nav className="ow-nav" aria-label="Order navigation">
          <div className="ow-nav-inner">
            <button type="button" onClick={goHome} className={`ow-nav-item ${step === 'menu' ? 'ow-nav-item-active' : ''}`}>
              <Icon name="home" size={22} /> {t('web.nav_home')}
            </button>
            <button type="button" onClick={() => { setStep('menu'); window.scrollTo({ top: 0, behavior: 'smooth' }) }} className={`ow-nav-item ${step === 'menu' ? 'ow-nav-item-active' : ''}`}>
              <Icon name="menu" size={22} /> {t('web.nav_menu')}
            </button>
            <button type="button" onClick={() => setStep('checkout')} className={`ow-nav-item ${step === 'checkout' ? 'ow-nav-item-active' : ''}`}>
              <span className="ow-nav-badge">
                <Icon name="box" size={22} />
                {cartCount > 0 && <span className="ow-nav-count">{fmtNum(cartCount)}</span>}
              </span>
              {t('web.nav_cart')}
            </button>
          </div>
        </nav>
      )}
    </div>
  )
}

// Confirmation screen — big order number, payment-details card with copy
// buttons, WhatsApp screenshot button, "screenshot sent" state. Payment
// flow is exactly as briefed: manual JazzCash/Easypaisa, no gateway.
function Confirmation({ t, fmtRs, fmtNum, site, placed, name, payCfg, waNumber, proofSent, copiedKey, copyField, onWhatsAppClick, onOrderAgain }) {
  const waText = encodeURIComponent(
    `Assalam-o-Alaikum, I placed order #${placed.order_no} at ${site.name} for ${fmtRs(placed.total)}. `
    + `I have paid via ${METHOD_LABEL[placed.payment_method] || placed.payment_method}. My name: ${name.trim()}. Payment screenshot attached.`,
  )
  return (
    <div className="ow-wrap" style={{ paddingBottom: 40 }}>
      <div className="ow-card" style={{ padding: 24, textAlign: 'center', marginTop: 8 }}>
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <MintIllustration kind="success" />
        </div>
        <h1 style={{ margin: '20px 0 0', fontSize: 24, fontWeight: 800 }}>{t('web.order_placed')}</h1>
        <p style={{ margin: '6px 0 0', fontSize: 14, color: '#5C7263' }}>{site.name}</p>
        <div style={{ marginTop: 20, fontSize: 13, fontWeight: 700, color: '#5C7263' }}>{t('web.order_no')}</div>
        <div style={{ marginTop: 4, fontSize: 52, fontWeight: 800, color: '#15803D', fontVariantNumeric: 'tabular-nums', lineHeight: 1 }}>#{fmtNum(placed.order_no)}</div>
      </div>

      <div className="ow-card" style={{ marginTop: 20, padding: 20 }}>
        <h2 style={{ margin: 0, fontSize: 19, fontWeight: 800 }}>{t('web.pay_now_title')}</h2>
        <p style={{ margin: '6px 0 0', fontSize: 14, lineHeight: 1.6, color: '#5C7263' }}>{t('web.pay_now_body')}</p>
        <div style={{ marginTop: 16, display: 'grid', gap: 8 }}>
          <div className="ow-row">
            <span className="ow-muted">{t('web.pay_method')}</span>
            <span style={{ fontWeight: 700 }}>{METHOD_LABEL[placed.payment_method] || placed.payment_method}</span>
          </div>
          <div className="ow-row">
            <span className="ow-muted">{t('web.account_title')}</span>
            <span style={{ fontWeight: 700 }}>{payCfg?.account_title || '—'}</span>
          </div>
          <div className="ow-row">
            <span className="ow-muted">{t('web.account_number')}</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>{payCfg?.account_number || '—'}</span>
              {payCfg?.account_number && (
                <button type="button" onClick={() => copyField('account', payCfg.account_number)} className="ow-btn-ghost" style={{ padding: '6px 12px', fontSize: 12 }} aria-label={t('common.copy')}>
                  <Icon name="copy" size={14} /> {copiedKey === 'account' ? t('common.copied') : t('common.copy')}
                </button>
              )}
            </span>
          </div>
          <div className="ow-row" style={{ background: '#E7F6E9', borderColor: '#BBE3C3' }}>
            <span style={{ fontWeight: 800 }}>{t('web.amount_to_pay')}</span>
            <span className="ow-price" style={{ fontSize: 18 }}>{fmtRs(placed.total)}</span>
          </div>
        </div>

        {waNumber ? (
          <a
            href={`https://wa.me/${waNumber}?text=${waText}`}
            target="_blank"
            rel="noreferrer"
            onClick={onWhatsAppClick}
            className="ow-btn-primary"
            style={{ width: '100%', marginTop: 20, padding: '16px 24px', fontSize: 16, textDecoration: 'none' }}
          >
            <Icon name="phone" size={18} /> {t('web.whatsapp_btn')}
          </a>
        ) : (
          <p style={{ margin: '20px 0 0', borderRadius: 16, border: '1px solid #DCEFE0', background: '#F8FCF9', padding: '12px 16px', fontSize: 14, color: '#5C7263' }}>
            {t('web.no_whatsapp', { phone: site.phone || '' })}
          </p>
        )}
        {proofSent && (
          <p style={{ margin: '14px 0 0', display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 14, color: '#15803D', fontWeight: 600 }}>
            <Icon name="check" size={18} style={{ marginTop: 1, flexShrink: 0 }} /> {t('web.proof_sent')}
          </p>
        )}
      </div>

      <button type="button" onClick={onOrderAgain} className="ow-btn-ghost" style={{ width: '100%', marginTop: 20 }}>
        {t('web.order_again')}
      </button>
    </div>
  )
}

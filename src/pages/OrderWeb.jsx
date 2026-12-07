// ZYAM POS v2 — customer order web (parity §8, migration 014).
// Public, no login. Mobile-first (360px primary). Light-theme Midnight Lime.
// Manual JazzCash/Easypaisa only — no online payment gateway. Prices re-checked server-side.
import { useEffect, useMemo, useState } from 'react'
import { t, formatMoney } from '../lib/i18n/index.js'
import { getPublicOrderSite } from '../lib/data.js'
import { rpc } from '../lib/rpc.js'
import { isDemo } from '../lib/demo.js'
import { Button } from '../components/Button.jsx'
import { Field, TextInput } from '../components/Modal.jsx'
import { Skeleton } from '../components/feedback.jsx'
import { LogoMark } from '../components/chrome.jsx'
import { Icon } from '../components/icons.jsx'

export default function OrderWeb({ slug }) {
  const [site, setSite] = useState(null)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [cat, setCat] = useState('All')
  const [cart, setCart] = useState({})
  const [step, setStep] = useState('menu') // menu | checkout | done
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [address, setAddress] = useState('')
  const [method, setMethod] = useState('')
  const [order, setOrder] = useState(null)
  const [proofSent, setProofSent] = useState(false)
  const [formError, setFormError] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    let alive = true
    getPublicOrderSite(slug).then((d) => { if (alive) setSite(d) }).catch(() => { if (alive) setError(t('errors.loadFailed')) })
    return () => { alive = false }
  }, [slug])

  const products = useMemo(() => {
    const list = site?.products || site?.menu || []
    return list.filter((p) => p.active !== false)
  }, [site])
  // The live RPC returns a FLAT site object (no nested `business`) — the
  // business fields live on `site` itself. Resolve it ONCE here so the
  // tax rate, payments and contact details all read the same object.
  const business = site?.business || site || {}
  const taxRate = business?.branding?.tax_rate ?? 0.05
  const categories = useMemo(() => ['All', ...new Set(products.map((p) => p.category || p.category_name || 'General'))], [products])
  const visible = products.filter((p) => (cat === 'All' || (p.category || 'General') === cat) && p.name.toLowerCase().includes(search.toLowerCase()))
  const cartLines = Object.entries(cart).map(([id, qty]) => ({ product: products.find((p) => String(p.id) === id), qty })).filter((l) => l.product && l.qty > 0)
  const subtotal = cartLines.reduce((a, l) => a + l.product.price * l.qty, 0)
  const tax = Math.round(subtotal * taxRate)
  const total = subtotal + tax
  const payments = site?.payments || business?.settings?.payments || {}
  const enabledMethods = ['jazzcash', 'easypaisa'].filter((m) => payments[m]?.enabled && payments[m]?.account_number)

  useEffect(() => { if (enabledMethods.length && !method) setMethod(enabledMethods[0]) }, [enabledMethods, method])

  const add = (id) => setCart((c) => ({ ...c, [id]: (c[id] || 0) + 1 }))
  const sub = (id) => setCart((c) => { const n = { ...c }; n[id] = Math.max(0, (n[id] || 0) - 1); if (!n[id]) delete n[id]; return n })

  const place = async () => {
    setFormError('')
    if (!name.trim()) { setFormError(t('orderweb.nameMin')); return }
    if (phone.replace(/\D/g, '').length < 7) { setFormError(t('orderweb.phoneMin')); return }
    if (address.trim().length < 5) { setFormError(t('orderweb.addressMin')); return }
    if (!method) { setFormError(t('orderweb.noPayment')); return }
    setLoading(true)
    try {
      if (isDemo()) {
        setOrder({ order_no: 2001, total, method, account: payments[method] })
      } else {
        const res = await rpc.placeCustomerOrder({
          p_slug: slug,
          p_items: cartLines.map((l) => ({ product_id: l.product.id, qty: l.qty })),
          p_customer_name: name.trim(), p_customer_phone: phone.trim(), p_delivery_address: address.trim(), p_method: method,
        })
        // Confirmation shows the SERVER total (server re-prices + re-taxes);
        // the client total is only a fallback. Keep order_id: the proof-sent
        // RPC needs the uuid, not the order number.
        setOrder({ id: res?.order_id || null, order_no: res?.order_no || res?.id || '—', total: res?.total ?? total, method, account: payments[method] })
      }
      setStep('done')
    } catch (e) { setFormError(e.message || t('errors.tryAgain')) } finally { setLoading(false) }
  }

  if (error) return <div className="mx-auto max-w-2xl px-4 py-10 text-center text-bad">{error}</div>
  if (!site) return <div className="mx-auto max-w-2xl space-y-3 px-4 py-10"><Skeleton className="h-10 w-56" /><Skeleton className="h-32 w-full" /><Skeleton className="h-32 w-full" /></div>

  const waNumber = (business.whatsapp || '').replace(/\D/g, '')
  const bname = business.name || business.business_name || slug
  const bsub = [business.address, business.phone].filter(Boolean).join(' · ')

  if (step === 'done' && order) {
    const waText = encodeURIComponent(`Assalam-o-Alaikum! Order #${order.order_no} — ${name}, ${formatMoney(order.total)} via ${order.method}. Payment screenshot attached.`)
    return (
      <div className="light-scope min-h-screen bg-canvas px-4 py-8 text-ink">
        <div className="mx-auto w-full max-w-lg text-center">
          <span className="art-pop mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-ok/15 text-ok">
            <svg viewBox="0 0 24 24" className="check-draw h-9 w-9" aria-hidden="true">
              <path d="M4 12.5 L9.5 18 L20 6.5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          <h1 className="mt-4 text-2xl font-bold">{t('orderweb.confirmation')}</h1>
          <div className="display tabular mt-2 text-5xl font-bold text-lime">#{order.order_no}</div>
          <div className="mt-6 rounded-xl border border-line bg-card p-5 text-left">
            <div className="text-[13px] text-ink2">{t('orderweb.payAmount')}</div>
            <div className="display tabular text-3xl font-bold">{formatMoney(order.total)}</div>
            <div className="mt-3 space-y-1 text-[14px]">
              <div className="flex justify-between"><span>{t('orderweb.method') || 'Method'}</span><span className="font-semibold">{order.method}</span></div>
              {order.account && <>
                <div className="flex justify-between"><span>{t('settings.accountTitle')}</span><span className="font-semibold">{order.account.account_title}</span></div>
                <div className="flex justify-between"><span>{t('settings.accountNumber')}</span><span className="font-semibold tabular">{order.account.account_number}</span></div>
              </>}
            </div>
            <a href={`https://wa.me/${waNumber}?text=${waText}`} target="_blank" rel="noreferrer"
              onClick={() => {
                setProofSent(true)
                // 014: mark_payment_proof_sent takes p_order_id (uuid) — the
                // old call passed p_order_no (int) and always failed silently.
                // Demo orders have no server id, so skip the call there.
                if (!isDemo() && order.id) rpc.markPaymentProofSent({ p_order_id: order.id }).catch(() => {})
              }}
              className="mt-4 flex h-12 items-center justify-center gap-2 rounded-lg bg-lime text-[15px] font-semibold text-limeink">
              <Icon.whatsapp size={18} /> {t('orderweb.sendScreenshot')}
            </a>
            {proofSent && <p className="mt-2 text-center text-[13px] font-semibold text-ok">{t('orderweb.screenshotSent')}</p>}
          </div>
          <Button variant="secondary" className="mt-4" onClick={() => { setCart({}); setStep('menu'); setOrder(null); setProofSent(false) }}>{t('orderweb.orderAgain')}</Button>
        </div>
      </div>
    )
  }

  return (
    <div className="light-scope min-h-screen bg-canvas pb-28 text-ink">
      <div className="mx-auto w-full max-w-2xl px-4 pt-6">
        <div className="flex items-center gap-3">
          <LogoMark size={44} />
          <div>
            <h1 className="text-xl font-bold">{bname}</h1>
            {bsub && <p className="text-[13px] text-ink2">{bsub}</p>}
          </div>
        </div>
        {step === 'menu' && <>
          <div className="relative mt-5">
            <Icon.search size={18} className="absolute top-3.5 left-3 text-ink2" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('orderweb.searchMenu')} className="h-11 w-full pl-10" />
          </div>
          <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
            {categories.map((c) => (
              <button key={c} type="button" onClick={() => setCat(c)}
                className={`h-9 shrink-0 cursor-pointer rounded-full px-4 text-[13px] font-semibold ${cat === c ? 'bg-lime text-limeink' : 'border border-line bg-card text-ink'}`}>{c}</button>
            ))}
          </div>
          <div className="stagger mt-4 space-y-2">
            {visible.map((p) => {
              const soldOut = p.track_stock !== false && (p.stock ?? 0) <= 0
              const lowLeft = p.track_stock !== false && (p.stock ?? 0) >= 1 && (p.stock ?? 0) <= 5
              const qty = cart[p.id] || 0
              return (
                <div key={p.id} className="flex items-center gap-3 rounded-xl border border-line bg-card p-3">
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold">{p.name}</div>
                    <div className="text-[12px] text-ink2">{p.category || 'General'}</div>
                    <div className="tabular mt-0.5 font-bold text-limetext">{formatMoney(p.price)}</div>
                    {soldOut && <span className="text-[12px] font-semibold text-bad">{t('orderweb.soldOut')}</span>}
                    {lowLeft && <span className="text-[12px] font-semibold text-warn">{t('orderweb.onlyLeft', { n: p.stock })}</span>}
                  </div>
                  {soldOut ? null : qty === 0 ? (
                    <Button size="s" onClick={() => add(p.id)}>{t('common.add')}</Button>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button type="button" aria-label="Decrease" onClick={() => sub(p.id)} className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg bg-elevated text-ink"><Icon.minus size={16} /></button>
                      <span className="tabular w-5 text-center font-bold">{qty}</span>
                      <button type="button" aria-label="Increase" onClick={() => add(p.id)} className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg bg-lime text-limeink"><Icon.plus size={16} /></button>
                    </div>
                  )}
                </div>
              )
            })}
            {visible.length === 0 && <p className="py-8 text-center text-ink2">{t('common.noData')}</p>}
          </div>
        </>}
        {step === 'checkout' && <>
          <h2 className="mt-5 text-lg font-semibold">{t('orderweb.payoutDetails')}</h2>
          <div className="mt-3 rounded-xl border border-line bg-card p-4">
            {cartLines.map((l) => (
              <div key={l.product.id} className="flex justify-between py-1 text-[14px]">
                <span>{l.qty} × {l.product.name}</span>
                <span className="tabular">{formatMoney(l.product.price * l.qty)}</span>
              </div>
            ))}
            <div className="mt-2 space-y-1 border-t border-line pt-2 text-[14px]">
              <div className="flex justify-between"><span>{t('common.subtotal')}</span><span className="tabular">{formatMoney(subtotal)}</span></div>
              <div className="flex justify-between"><span>{t('common.tax')}</span><span className="tabular">{formatMoney(tax)}</span></div>
              <div className="flex justify-between text-base font-bold"><span>{t('common.total')}</span><span className="tabular">{formatMoney(total)}</span></div>
            </div>
          </div>
          <div className="mt-4 space-y-3">
            <Field label={`${t('common.name')} *`}><TextInput value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label={`${t('common.phone')} *`}><TextInput value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" /></Field>
            <Field label={`${t('common.address')} *`}><TextInput value={address} onChange={(e) => setAddress(e.target.value)} /></Field>
            <Field label={t('billing.paymentMethod')}>
              {enabledMethods.length === 0 ? (
                <p className="rounded-lg border border-line bg-card p-3 text-[14px] text-ink2">{t('orderweb.noPayment')}</p>
              ) : (
                <div className="flex gap-2">
                  {enabledMethods.map((m) => (
                    <button key={m} type="button" onClick={() => setMethod(m)}
                      className={`h-12 flex-1 cursor-pointer rounded-lg border px-3 text-[15px] font-semibold ${method === m ? 'border-lime bg-lime/10 text-limetext' : 'border-line bg-card text-ink'}`}>{m === 'jazzcash' ? 'JazzCash' : 'Easypaisa'}</button>
                  ))}
                </div>
              )}
            </Field>
            {formError && <p className="text-[13px] font-medium text-bad">{formError}</p>}
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => setStep('menu')}>{t('common.back')}</Button>
              <Button size="l" className="flex-1" loading={loading} onClick={place}>{t('orderweb.placeOrder')} · {formatMoney(total)}</Button>
            </div>
          </div>
        </>}
      </div>
      {cartLines.length > 0 && step === 'menu' && (
        <div className="toast-in fixed inset-x-0 bottom-0 z-40 border-t border-line bg-rail px-4 py-3">
          <div className="mx-auto flex w-full max-w-2xl items-center justify-between gap-3">
            <div>
              <div className="text-[12px] text-ink2">{t('orderweb.itemsSelected')} · {cartLines.reduce((a, l) => a + l.qty, 0)}</div>
              <div className="tabular text-lg font-bold">{formatMoney(total)}</div>
            </div>
            <Button size="l" onClick={() => setStep('checkout')}>{t('orderweb.checkout')} <Icon.arrowRight size={16} /></Button>
          </div>
        </div>
      )}
    </div>
  )
}

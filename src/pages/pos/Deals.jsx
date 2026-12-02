import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useBusiness, fmtRs } from '../../hooks/useBusiness'
import { useLang } from '../../lib/i18n'
import PosNav from '../../components/PosNav'
import PageHeader from '../../components/PageHeader'
import EmptyState from '../../components/EmptyState'
import Drawer from '../../components/Drawer'
import { Icon } from '../../components/icons'

// Deals — list with active toggle + add-deal form.
// Server rule: har order par sirf BEST single deal lagti hai — deals stack
// nahi hoti (fn_best_deal, day/time window ke andar).
// Language (i18n, 2026-12-02): every label/message goes through t();
// counts render with fmtNum so Urdu mode shows Urdu-Indic digits.
const KINDS = [
  { value: 'combo', label: 'Combo (bundle price)' },
  { value: 'percent', label: 'Percent off (%)' },
  { value: 'rupees', label: 'Rupees off (Rs)' },
  { value: 'bogo', label: 'BOGO (Buy 1 Get 1)' },
]
const DAYS = [
  { key: 'mon', label: 'Mon', bit: 1 }, { key: 'tue', label: 'Tue', bit: 2 }, { key: 'wed', label: 'Wed', bit: 4 },
  { key: 'thu', label: 'Thu', bit: 8 }, { key: 'fri', label: 'Fri', bit: 16 }, { key: 'sat', label: 'Sat', bit: 32 }, { key: 'sun', label: 'Sun', bit: 64 },
]
const EMPTY_FORM = { name: '', kind: 'percent', value: '', day_mask: 127, start_time: '', end_time: '', active: true, product_id: '', combo_items: [] }

export default function Deals() {
  const { business, businesses, switchBusiness, pinSession, loading } = useBusiness()
  const { t, fmtNum } = useLang()
  const [deals, setDeals] = useState([])
  const [products, setProducts] = useState([])
  const [listLoading, setListLoading] = useState(true)
  const [form, setForm] = useState(EMPTY_FORM)
  const [comboProduct, setComboProduct] = useState('')
  const [comboQty, setComboQty] = useState(1)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)

  function openDrawer() {
    setMsg('')
    setDrawerOpen(true)
  }

  // Day / kind codes → translated labels; fall back to the raw code/label
  // if the key is missing (never show a raw key).
  function dayLabel(d) {
    const k = `deals.day_${d.key}`
    const v = t(k)
    return v !== k ? v : d.label
  }
  function dayNames(mask) {
    return DAYS.filter((d) => (mask & d.bit) !== 0).map((d) => dayLabel(d)).join(', ') || t('deals.no_days')
  }
  function kindLabel(kind) {
    const k = `deals.kind_${kind}`
    const v = t(k)
    return v !== k ? v : kind
  }
  function kindSelectLabel(k) {
    const key = `deals.kind_${k.value}_label`
    const v = t(key)
    return v !== key ? v : k.label
  }
  function dealValueLabel(d) {
    if (d.kind === 'percent') return t('deals.percent_off', { value: Number(d.value) })
    if (d.kind === 'rupees') return t('deals.rupees_off', { amount: fmtRs(d.value) })
    if (d.kind === 'combo') return t('deals.bundle_value', { amount: fmtRs(d.value) })
    return t('deals.bogo_value')
  }
  // Deal kind → icon name (same stroke set as the rest of the app).
  function kindIcon(kind) {
    if (kind === 'percent') return 'percent'
    if (kind === 'rupees') return 'money'
    if (kind === 'combo') return 'package'
    return 'tag'
  }

  // Stale-data guard (Pass 2): the effect-driven load is cancelled when
  // the business switches mid-fetch, so a late response for the old
  // business can never overwrite the new business's deals. Manual
  // reloads (after add-deal) pass no predicate — they always fetch for
  // the business that is current when they run.
  async function load(bizId, isCancelled = () => false) {
    const [{ data, error }, { data: prods }] = await Promise.all([
      supabase
        .from('deals').select('id, name, kind, value, product_id, combo_items, day_mask, start_time, end_time, channels, order_types, active')
        .eq('business_id', bizId).order('name'),
      supabase
        .from('products').select('id, name, price').eq('business_id', bizId).eq('active', true).order('name'),
    ])
    if (isCancelled()) return
    if (error) throw error
    setDeals(data || [])
    setProducts(prods || [])
  }

  useEffect(() => {
    if (!business?.id || pinSession) { setListLoading(false); return }
    let cancelled = false
    setListLoading(true)
    load(business.id, () => cancelled)
      .catch((e) => { if (!cancelled) setErr(e.message || t('deals.load_failed')) })
      .finally(() => { if (!cancelled) setListLoading(false) })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [business?.id, pinSession])

  async function toggleActive(d) {
    setDeals((prev) => prev.map((x) => (x.id === d.id ? { ...x, active: !x.active } : x)))
    const { error } = await supabase.from('deals').update({ active: !d.active }).eq('id', d.id)
    if (error) setErr(t('deals.update_failed', { msg: error.message }))
  }

  function toggleDay(bit) {
    setForm((f) => ({ ...f, day_mask: f.day_mask ^ bit }))
  }

  async function addDeal(e) {
    e.preventDefault()
    if (!form.name.trim()) return setMsg(t('deals.name_required'))
    if (Number(form.value) < 0) return setMsg(t('deals.value_negative', { zero: 0 }))
    if (form.kind === 'percent' && Number(form.value) > 100) return setMsg(t('deals.percent_max', { max: 100 }))
    // Combo / BOGO need their product links — without them the server deal
    // engine (fn_best_deal) can never match the deal, so the form used to
    // create deals that silently never applied.
    if (form.kind === 'bogo' && !form.product_id) return setMsg(t('deals.bogo_product_required'))
    if (form.kind === 'combo' && form.combo_items.length === 0) return setMsg(t('deals.combo_item_required'))
    setBusy(true)
    setMsg('')
    try {
      const { error } = await supabase.from('deals').insert({
        business_id: business.id,
        name: form.name.trim(),
        kind: form.kind,
        value: Number(form.value) || 0,
        product_id: form.kind === 'bogo' ? form.product_id : null,
        combo_items: form.kind === 'combo' ? form.combo_items : [],
        day_mask: form.day_mask,
        start_time: form.start_time || null,
        end_time: form.end_time || null,
        active: form.active,
      })
      if (error) throw error
      setForm(EMPTY_FORM)
      setComboProduct('')
      setComboQty(1)
      setMsg(t('deals.added'))
      setDrawerOpen(false)
      await load(business.id)
    } catch (e2) {
      setMsg(t('deals.add_failed', { msg: e2.message }))
    } finally {
      setBusy(false)
    }
  }

  function addComboItem() {
    if (!comboProduct) return
    setForm((f) => {
      const existing = f.combo_items.find((c) => c.product_id === comboProduct)
      const next = existing
        ? f.combo_items.map((c) => (c.product_id === comboProduct ? { ...c, qty: Number(comboQty) || 1 } : c))
        : [...f.combo_items, { product_id: comboProduct, qty: Number(comboQty) || 1 }]
      return { ...f, combo_items: next }
    })
  }

  function removeComboItem(productId) {
    setForm((f) => ({ ...f, combo_items: f.combo_items.filter((c) => c.product_id !== productId) }))
  }

  function productName(id) {
    return products.find((p) => p.id === id)?.name || t('deals.item')
  }

  const inputCls = 'w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none placeholder:text-white/30 focus:border-lime/60'

  return (
    <div className="min-h-screen">
      <PosNav business={business} businesses={businesses} onSwitchBusiness={switchBusiness} pinSession={pinSession} />
      <div className="mx-auto max-w-6xl px-4 py-8">
        <PageHeader
          icon="tag"
          title={t('nav.deals')}
          subtitle={t('deals.subtitle')}
          action={business && !pinSession ? (
            <button type="button" onClick={openDrawer} className="btn-primary btn-press inline-flex items-center gap-1.5"><Icon name="plus" size={16} />{t('deals.add_button')}</button>
          ) : null}
        />
        {loading ? (
          <p className="mt-6 text-white/60">{t('common.loading')}</p>
        ) : !business ? (
          <p className="mt-6 text-sm text-white/70">{t('deals.login_prompt')} <a href="#/login" className="font-semibold text-lime">{t('deals.login_link')}</a></p>
        ) : pinSession ? (
          <div className="mt-6 rounded-2xl bg-midnight-card p-6">
            <p className="text-sm text-white/70">{t('deals.pin_blocked')}</p>
            <a href="#/login" className="mt-4 inline-block rounded-full bg-lime px-5 py-3 font-bold text-ink">{t('common.login_email')}</a>
          </div>
        ) : (
          <>
            {err && <p className="mt-4 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white/80">{err}</p>}
            <div className="mt-6">
              <div className="anim-stagger space-y-3">
                {listLoading ? (
                  <div className="space-y-3" aria-hidden>
                    {[0, 1, 2].map((i) => (
                      <div key={i} className="flex items-center gap-3 rounded-2xl bg-midnight-card p-4">
                        <div className="skeleton h-10 w-10 shrink-0 rounded-xl" />
                        <div className="flex-1 space-y-2">
                          <div className="skeleton h-4 w-1/3" />
                          <div className="skeleton h-3 w-1/2" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : deals.length === 0 ? (
                  <EmptyState icon="tag" vector="EmptyGeneric" title={t('deals.no_deals')} actionLabel={t('deals.add_button')} onAction={openDrawer} />
                ) : deals.map((d) => (
                  <div key={d.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-midnight-card p-4">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-lime/10 text-lime"><Icon name={kindIcon(d.kind)} size={20} /></span>
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold">{d.name} {!d.active && <span className="text-xs text-white/40">({t('common.inactive')})</span>}</div>
                      <div className="mt-1 text-sm text-white/60">
                        {kindLabel(d.kind)} · <span className="font-semibold text-lime">{dealValueLabel(d)}</span>
                        {d.kind === 'bogo' && d.product_id ? ` · ${productName(d.product_id)}` : ''}
                        {d.kind === 'combo' && Array.isArray(d.combo_items) && d.combo_items.length > 0
                          ? ` · ${d.combo_items.map((c) => `${fmtNum(c.qty)} × ${productName(c.product_id)}`).join(', ')}`
                          : ''}
                      </div>
                      <div className="mt-1 text-xs text-white/40">
                        {t('deals.days_label', { days: dayNames(d.day_mask) })}
                        {d.start_time ? ` · ${d.start_time}–${d.end_time || ''}` : ` · ${t('deals.all_day')}`}
                        {Array.isArray(d.channels) ? ` · ${t('deals.channels', { list: d.channels.join(', ') })}` : ''}
                      </div>
                    </div>
                    <button onClick={() => toggleActive(d)} className="inline-flex items-center gap-1.5 rounded-full border border-white/20 px-4 py-2 text-sm font-semibold">
                      <Icon name={d.active ? 'x' : 'check'} size={14} />
                      {d.active ? t('deals.active_deactivate') : t('deals.inactive_activate')}
                    </button>
                  </div>
                ))}
              </div>
            </div>
            <Drawer
              open={drawerOpen}
              onClose={() => setDrawerOpen(false)}
              title={t('deals.add_title')}
              closeLabel={t('common.close')}
              footer={(
                <button type="button" className="btn-ghost" onClick={() => setDrawerOpen(false)}>{t('common.cancel')}</button>
              )}
            >
              <form onSubmit={addDeal} className="space-y-3">
                  <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={t('deals.name_ph')} className={inputCls} />
                  <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })} className="w-full rounded-xl border border-white/10 bg-midnight-soft px-3 py-2 text-sm text-white outline-none">
                    {KINDS.map((k) => <option key={k.value} value={k.value}>{kindSelectLabel(k)}</option>)}
                  </select>
                  <input type="number" min="0" step="0.01" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} placeholder={form.kind === 'percent' ? t('deals.value_percent_ph', { ex: fmtNum(15) }) : form.kind === 'combo' ? t('deals.value_combo_ph', { ex: fmtNum(649) }) : t('deals.value_rupees_ph', { ex: fmtNum(100) })} className={inputCls} />
                  {form.kind === 'bogo' && (
                    <label className="block text-xs font-semibold text-white/60">{t('deals.bogo_product')}
                      <select value={form.product_id} onChange={(e) => setForm({ ...form, product_id: e.target.value })} className="mt-1 w-full rounded-xl border border-white/10 bg-midnight-soft px-3 py-2 text-sm text-white outline-none">
                        <option value="">{t('deals.choose_product')}</option>
                        {products.map((p) => <option key={p.id} value={p.id}>{p.name} — {fmtRs(p.price)}</option>)}
                      </select>
                    </label>
                  )}
                  {form.kind === 'combo' && (
                    <div>
                      <div className="text-xs font-semibold text-white/60">{t('deals.combo_items')}</div>
                      {form.combo_items.length > 0 && (
                        <ul className="mt-2 space-y-1">
                          {form.combo_items.map((c) => (
                            <li key={c.product_id} className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm">
                              <span>{fmtNum(c.qty)} × {productName(c.product_id)}</span>
                              <button type="button" onClick={() => removeComboItem(c.product_id)} className="text-white/50 hover:text-bad"><Icon name="x" size={14} /></button>
                            </li>
                          ))}
                        </ul>
                      )}
                      <div className="mt-2 flex gap-2">
                        <select value={comboProduct} onChange={(e) => setComboProduct(e.target.value)} className="min-w-0 flex-1 rounded-xl border border-white/10 bg-midnight-soft px-3 py-2 text-sm text-white outline-none">
                          <option value="">{t('deals.choose_item')}</option>
                          {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </select>
                        <input type="number" min="1" step="1" value={comboQty} onChange={(e) => setComboQty(e.target.value)} className="w-16 rounded-xl border border-white/10 bg-white/5 px-2 py-2 text-sm outline-none" aria-label={t('deals.quantity')} />
                        <button type="button" onClick={addComboItem} className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/20 px-3 py-2 text-sm font-semibold"><Icon name="plus" size={14} />{t('common.add')}</button>
                      </div>
                    </div>
                  )}
                  <div>
                    <div className="text-xs font-semibold text-white/60">{t('deals.days')}</div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {DAYS.map((d) => (
                        <button type="button" key={d.bit} onClick={() => toggleDay(d.bit)} className={(form.day_mask & d.bit) ? 'rounded-full bg-lime px-3 py-1 text-xs font-bold text-ink' : 'rounded-full border border-white/20 px-3 py-1 text-xs font-semibold text-white/70'}>
                          {dayLabel(d)}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-xs text-white/60">{t('deals.start_time')}
                      <input type="time" value={form.start_time} onChange={(e) => setForm({ ...form, start_time: e.target.value })} className="mt-1 w-full rounded-xl border border-white/10 bg-midnight-soft px-3 py-2 text-sm text-white outline-none" />
                    </label>
                    <label className="text-xs text-white/60">{t('deals.end_time')}
                      <input type="time" value={form.end_time} onChange={(e) => setForm({ ...form, end_time: e.target.value })} className="mt-1 w-full rounded-xl border border-white/10 bg-midnight-soft px-3 py-2 text-sm text-white outline-none" />
                    </label>
                  </div>
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} className="h-4 w-4 accent-lime" />
                    {t('common.active')}
                  </label>
                  <button disabled={busy} className="btn-press inline-flex w-full items-center justify-center gap-2 rounded-full bg-lime py-3 font-bold text-ink disabled:opacity-50"><Icon name="plus" size={18} />{busy ? t('deals.adding') : t('deals.add_button')}</button>
                  {msg && <p className="text-sm text-white/70">{msg}</p>}
                </form>
            </Drawer>
          </>
        )}
        <p className="mt-6"><a href="#/pos" className="inline-flex items-center gap-1.5 text-lime"><Icon name="arrowLeft" size={16} />{t('common.back_to_dashboard')}</a></p>
      </div>
    </div>
  )
}

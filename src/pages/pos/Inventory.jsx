import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useBusiness, fmtRs } from '../../hooks/useBusiness'
import { useLang } from '../../lib/i18n'
import PosNav from '../../components/PosNav'
import PageHeader from '../../components/PageHeader'
import EmptyState from '../../components/EmptyState'
import Drawer from '../../components/Drawer'
import { Icon } from '../../components/icons'

// Inventory — products with price, cost, stock and low-stock badges.
// Add-product form, inline stock adjust (+/−), active toggle. All direct
// supabase-js (RLS owner policies allow it).
// Language (i18n, 2026-12-02): every label/message goes through t();
// counts render with fmtNum so Urdu mode shows Urdu-Indic digits.
const EMPTY_FORM = { name: '', category_id: '', price: '', cost: '', stock: '', low_stock_at: '', barcode: '' }

export default function Inventory() {
  const { business, businesses, switchBusiness, pinSession, loading } = useBusiness()
  const { t, fmtNum } = useLang()
  const [products, setProducts] = useState([])
  const [categories, setCategories] = useState([])
  const [listLoading, setListLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [catFilter, setCatFilter] = useState('all')
  const [form, setForm] = useState(EMPTY_FORM)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)

  function openDrawer() {
    setMsg('')
    setDrawerOpen(true)
  }

  // Stale-data guard (Pass 2): the effect-driven load is cancelled when
  // the business switches mid-fetch, so a late response for the old
  // business can never overwrite the new business's products. Manual
  // reloads (after add-product) pass no predicate — they always fetch
  // for the business that is current when they run.
  async function load(bizId, isCancelled = () => false) {
    const [{ data: prods, error: perr }, { data: cats }] = await Promise.all([
      supabase.from('products').select('id, name, price, cost, stock, low_stock_at, barcode, category_id, active').eq('business_id', bizId).order('name'),
      supabase.from('categories').select('id, name').eq('business_id', bizId).order('sort_order').order('name'),
    ])
    if (isCancelled()) return
    if (perr) throw perr
    setProducts(prods || [])
    setCategories(cats || [])
  }

  useEffect(() => {
    if (!business?.id || pinSession) { setListLoading(false); return }
    let cancelled = false
    setListLoading(true)
    load(business.id, () => cancelled)
      .catch((e) => { if (!cancelled) setErr(e.message || t('inv.load_failed')) })
      .finally(() => { if (!cancelled) setListLoading(false) })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [business?.id, pinSession])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return products.filter((p) => {
      if (catFilter !== 'all' && p.category_id !== catFilter) return false
      if (q && !(p.name.toLowerCase().includes(q) || (p.barcode || '').toLowerCase().includes(q))) return false
      return true
    })
  }, [products, search, catFilter])

  const catName = (id) => categories.find((c) => c.id === id)?.name || '—'

  async function adjustStock(p, delta) {
    const next = Math.max(0, Number(p.stock || 0) + delta)
    setProducts((prev) => prev.map((x) => (x.id === p.id ? { ...x, stock: next } : x)))
    const { error } = await supabase.from('products').update({ stock: next }).eq('id', p.id)
    if (error) {
      setErr(t('inv.stock_failed', { msg: error.message }))
      setProducts((prev) => prev.map((x) => (x.id === p.id ? { ...x, stock: p.stock } : x)))
    }
  }

  async function toggleActive(p) {
    setProducts((prev) => prev.map((x) => (x.id === p.id ? { ...x, active: !x.active } : x)))
    const { error } = await supabase.from('products').update({ active: !p.active }).eq('id', p.id)
    if (error) setErr(t('inv.update_failed', { msg: error.message }))
  }

  async function addProduct(e) {
    e.preventDefault()
    if (!form.name.trim()) return setMsg(t('inv.name_required'))
    if (Number(form.price) < 0 || Number(form.cost) < 0) return setMsg(t('inv.price_negative'))
    setBusy(true)
    setMsg('')
    try {
      const { error } = await supabase.from('products').insert({
        business_id: business.id,
        category_id: form.category_id || null,
        name: form.name.trim(),
        price: Number(form.price) || 0,
        cost: Number(form.cost) || 0,
        stock: Number(form.stock) || 0,
        low_stock_at: Number(form.low_stock_at) || 0,
        barcode: form.barcode.trim() || null,
      })
      if (error) throw error
      setForm(EMPTY_FORM)
      setMsg(t('inv.added'))
      setDrawerOpen(false)
      await load(business.id)
    } catch (e2) {
      setMsg(t('inv.add_failed', { msg: e2.message }))
    } finally {
      setBusy(false)
    }
  }

  const inputCls = 'w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none placeholder:text-white/30 focus:border-lime/60'

  return (
    <div className="min-h-screen">
      <PosNav business={business} businesses={businesses} onSwitchBusiness={switchBusiness} pinSession={pinSession} />
      <div className="mx-auto max-w-6xl px-4 py-8">
        <PageHeader
          icon="box"
          title={t('nav.inventory')}
          subtitle={t('inv.subtitle')}
          action={business && !pinSession ? (
            <button type="button" onClick={openDrawer} className="btn-primary btn-press inline-flex items-center gap-1.5"><Icon name="plus" size={16} />{t('inv.add_button')}</button>
          ) : null}
        />
        {loading ? (
          <p className="mt-6 text-white/60">{t('common.loading')}</p>
        ) : !business ? (
          <p className="mt-6 text-sm text-white/70">{t('inv.login_prefix')}<a href="#/login" className="font-semibold text-lime">{t('inv.login_link')}</a>{t('inv.login_suffix')}</p>
        ) : pinSession ? (
          <div className="mt-6 rounded-2xl bg-midnight-card p-6">
            <p className="text-sm text-white/70">{t('inv.pin_readonly')}</p>
            <a href="#/login" className="mt-4 inline-block rounded-full bg-lime px-5 py-3 font-bold text-ink">{t('common.login_email')}</a>
          </div>
        ) : (
          <>
            {err && <p className="mt-4 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white/80">{err}</p>}
            <div className="mt-6">
              <div>
                <div className="flex flex-wrap gap-2">
                  <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('inv.search_placeholder')} className="min-w-0 flex-1 rounded-xl border border-white/10 bg-white/5 px-4 py-3 outline-none placeholder:text-white/30 focus:border-lime/60" />
                  <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="rounded-xl border border-white/10 bg-midnight-soft px-3 py-2 text-sm text-white outline-none">
                    <option value="all">{t('inv.all_categories')}</option>
                    {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
                {listLoading ? (
                  <div className="mt-4 space-y-3" aria-hidden>
                    {[0, 1, 2].map((i) => (
                      <div key={i} className="space-y-2 rounded-2xl bg-midnight-card p-4">
                        <div className="skeleton h-5 w-1/2" />
                        <div className="skeleton h-4 w-2/3" />
                      </div>
                    ))}
                  </div>
                ) : filtered.length === 0 ? (
                  <EmptyState icon="box" vector="EmptyProducts" title={t('inv.no_products')} actionLabel={t('inv.add_button')} onAction={openDrawer} />
                ) : (
                  <div className="anim-stagger mt-4 space-y-3">
                    {filtered.map((p) => {
                      const low = Number(p.stock || 0) <= Number(p.low_stock_at || 0)
                      return (
                        <div key={p.id} className="rounded-2xl bg-midnight-card p-4">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-lime/10 text-lime"><Icon name="box" size={18} /></span>
                            <div className="min-w-0 flex-1">
                              <div className="font-semibold">{p.name} {!p.active && <span className="text-xs text-white/40">{t('inv.inactive')}</span>}</div>
                              <div className="text-xs text-white/50">{catName(p.category_id)}{p.barcode ? ` · ${t('inv.barcode', { code: p.barcode })}` : ''}</div>
                            </div>
                            {low && <span className="rounded-full border border-warn/50 bg-warn/10 px-3 py-1 text-xs font-bold text-warn">{t('inv.low_stock')}</span>}
                            <button onClick={() => toggleActive(p)} className="inline-flex items-center gap-1.5 rounded-full border border-white/20 px-3 py-1 text-xs font-semibold"><Icon name={p.active ? 'x' : 'check'} size={14} />{t('inv.toggle', { state: p.active ? t('common.active') : t('common.inactive') })}</button>
                          </div>
                          <div className="mt-3 flex flex-wrap items-center gap-4 text-sm">
                            <span>{t('inv.price')} <span className="tnum font-semibold text-lime">{fmtRs(p.price)}</span></span>
                            <span>{t('inv.cost')} <span className="tnum">{fmtRs(p.cost)}</span></span>
                            <span className="flex items-center gap-2">{t('inv.stock')}
                              <button onClick={() => adjustStock(p, -1)} aria-label={t('inv.stock_dec_aria')} className="flex h-7 w-7 items-center justify-center rounded-full border border-white/20 font-bold"><Icon name="minus" size={14} /></button>
                              <span className={`tnum font-bold ${low ? 'text-warn' : ''}`}>{fmtNum(Number(p.stock || 0))}</span>
                              <button onClick={() => adjustStock(p, 1)} aria-label={t('inv.stock_inc_aria')} className="flex h-7 w-7 items-center justify-center rounded-full border border-white/20 font-bold"><Icon name="plus" size={14} /></button>
                            </span>
                            <span className="text-xs text-white/40">{t('inv.low_at', { count: Number(p.low_stock_at || 0) })}</span>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>
            <Drawer
              open={drawerOpen}
              onClose={() => setDrawerOpen(false)}
              title={t('inv.add_title')}
              closeLabel={t('common.close')}
              footer={(
                <button type="button" className="btn-ghost" onClick={() => setDrawerOpen(false)}>{t('common.cancel')}</button>
              )}
            >
              <form onSubmit={addProduct} className="space-y-3">
                <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={t('inv.name_placeholder')} className={inputCls} />
                <select value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })} className="w-full rounded-xl border border-white/10 bg-midnight-soft px-3 py-2 text-sm text-white outline-none">
                  <option value="">{t('inv.no_category')}</option>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <input type="number" min="0" step="0.01" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} placeholder={t('inv.price_placeholder')} className={inputCls} />
                  <input type="number" min="0" step="0.01" value={form.cost} onChange={(e) => setForm({ ...form, cost: e.target.value })} placeholder={t('inv.cost_placeholder')} className={inputCls} />
                  <input type="number" min="0" step="0.01" value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} placeholder={t('inv.stock_placeholder')} className={inputCls} />
                  <input type="number" min="0" step="0.01" value={form.low_stock_at} onChange={(e) => setForm({ ...form, low_stock_at: e.target.value })} placeholder={t('inv.low_placeholder')} className={inputCls} />
                </div>
                <input value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} placeholder={t('inv.barcode_placeholder')} className={inputCls} />
                <button disabled={busy} className="btn-press inline-flex w-full items-center justify-center gap-2 rounded-full bg-lime py-3 font-bold text-ink disabled:opacity-50"><Icon name="plus" size={18} />{busy ? t('inv.adding') : t('inv.add_button')}</button>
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

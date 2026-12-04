// ZYAM POS v4 — Studio: Products. Tabs All / Ready-made / Custom, search,
// add-product dialog (custom adds variants/options), stock status + recipe
// link, Recipe toggle.
import { useMemo, useState } from 'react'
import { t, formatMoney } from '../../lib/i18n/index.js'
import { usePhxStore } from '../../lib/phoenix.js'
import { Icon } from '../../components/icons.jsx'
import { Button, Toggle } from '../../components/Button.jsx'
import { Modal, Field, TextInput } from '../../components/Modal.jsx'
import { StatusPill } from '../../components/Table.jsx'
import { pushToast } from '../../components/feedback.jsx'
import { PhxPageHead, PhxCard, PhxEmpty, PhxTabs } from '../../components/phx.jsx'
import { Seg, useForm, money } from './studio-shared.jsx'

export default function Products() {
  const { store, add, update } = usePhxStore()
  const [tab, setTab] = useState('all')
  const [query, setQuery] = useState('')
  const [showRecipe, setShowRecipe] = useState(false)
  const [open, setOpen] = useState(false)
  const form = useForm({
    type: 'ready', name: '', description: '', price: 500, stock: 10, lowStockAt: 2, expiryDate: '',
    weights: '1, 2, 3, 4', shapes: 'Round, Square, Heart', frostings: 'Cream cheese, Fondant, Ganache', extras: 'Candles: 150',
  })
  const filtered = useMemo(() => store.products.filter((p) => {
    if (tab === 'ready' && p.type !== 'ready') return false
    if (tab === 'custom' && p.type !== 'custom') return false
    return (p.name + ' ' + (p.description || '')).toLowerCase().includes(query.toLowerCase())
  }), [store.products, tab, query])
  const recipeFor = (pid) => store.recipes.find((r) => r.productId === pid)

  const save = () => {
    if (!form.form.name.trim()) { pushToast(t('phx.studio.fillRequired')); return }
    const base = {
      name: form.form.name.trim(), description: form.form.description.trim(),
      price: Number(form.form.price) || 0, stock: Number(form.form.stock) || 0,
      lowStockAt: Number(form.form.lowStockAt) || 0, type: form.form.type, active: true,
      expiryDate: form.form.expiryDate || null,
      category: form.form.type === 'custom' ? 'Cakes' : 'General',
    }
    if (form.form.type === 'custom') {
      base.options = {
        weights: form.form.weights.split(',').map((s) => s.trim()).filter(Boolean).map((w) => `${w} lb`),
        shapes: form.form.shapes.split(',').map((s) => s.trim()).filter(Boolean),
        frostings: form.form.frostings.split(',').map((s) => s.trim()).filter(Boolean),
        extras: form.form.extras.split(',').map((s) => s.trim()).filter(Boolean).map((e) => {
          const [name, price] = e.split(':').map((x) => x.trim())
          return { name, price: Number(price) || 0 }
        }),
      }
      base.variants = null
    } else base.variants = null
    add('products', base)
    form.reset(); setOpen(false)
    pushToast(t('phx.products.added'), { success: true })
  }
  const stockTone = (p) => (p.stock <= 0 ? 'red' : p.stock <= p.lowStockAt ? 'amber' : 'green')
  const stockLabel = (p) => (p.stock <= 0 ? t('phx.products.outOfStock') : p.stock <= p.lowStockAt ? t('phx.products.lowStock') : t('phx.products.inStock'))

  return (
    <div>
      <PhxPageHead title={t('phx.nav.products')} subtitle={t('phx.products.subtitle')} icon={Icon.grid}
        actions={<>
          <Button variant="secondary" icon={<Icon.book size={16} />} onClick={() => setShowRecipe((v) => !v)}>{t('phx.products.recipe')}</Button>
          <Button icon={<Icon.plus size={16} />} onClick={() => setOpen(true)}>{t('phx.products.addProduct')}</Button>
        </>} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <PhxTabs tabs={[
          { id: 'all', label: t('phx.products.tabAll') },
          { id: 'ready', label: t('phx.products.tabReady') },
          { id: 'custom', label: t('phx.products.tabCustom') },
        ]} active={tab} onChange={setTab} />
        <div className="relative min-w-56 flex-1 sm:max-w-sm">
          <span className="absolute top-1/2 left-3 -translate-y-1/2 text-ink2"><Icon.search size={16} /></span>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('phx.products.search')}
            className="h-11 w-full rounded-lg border border-line bg-card pr-3 pl-9 text-[15px] text-ink placeholder:text-ink3" />
        </div>
      </div>
      {filtered.length ? (
        <div className="stagger grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((p) => {
            const recipe = recipeFor(p.id)
            return (
              <PhxCard key={p.id} title={p.name} subtitle={p.description || p.category}>
                <div className="flex items-center justify-between gap-2">
                  <span className="tabular text-[18px] font-bold text-ink">{formatMoney(p.price)}</span>
                  <StatusPill tone={stockTone(p)}>{stockLabel(p)} · {p.stock}</StatusPill>
                </div>
                {p.variants?.length > 0 && <p className="mt-2 text-[13px] text-ink2">{t('phx.products.variants')}: {p.variants.map((v) => `${v.label} ${formatMoney(v.price)}`).join(' · ')}</p>}
                {p.options && <p className="mt-2 text-[13px] text-ink2">{p.options.weights?.join(', ')} · {p.options.shapes?.join(', ')} · {p.options.frostings?.join(', ')}</p>}
                <div className="mt-3 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-[13px] text-ink2">
                    <Icon.book size={14} className="text-lime" />
                    {recipe ? `${t('phx.products.withRecipe')} · ${money(recipe.costPerUnit || 0)}` : t('phx.products.noRecipe')}
                  </span>
                  <div className="flex items-center gap-2">
                    <Toggle checked={p.active} onChange={(v) => { update('products', p.id, { active: v }); pushToast(t('phx.studio.updated'), { success: true }) }} label={p.name} />
                    <Button variant="secondary" size="s" icon={<Icon.edit size={13} />} onClick={() => { window.location.hash = '#/pos/phx/materials' }}>{t('phx.products.recipe')}</Button>
                  </div>
                </div>
                {showRecipe && recipe && (
                  <ul className="mt-3 space-y-1 rounded-xl bg-elevated p-3 text-[13px] text-ink2">
                    {recipe.lines.map((l) => {
                      const m = store.materials.find((x) => x.id === l.materialId)
                      return <li key={l.materialId} className="flex justify-between"><span>{m?.name || l.materialId}</span><span className="tabular">{l.qty} {m?.unit || ''}</span></li>
                    })}
                  </ul>
                )}
              </PhxCard>
            )
          })}
        </div>
      ) : (
        <PhxEmpty kind="stock" title={store.products.length ? t('phx.studio.noResults') : t('phx.products.noProducts')}
          body={store.products.length ? '' : t('phx.products.noProductsBody')}
          ctaLabel={t('phx.products.addProduct')} onCta={() => setOpen(true)} />
      )}
      <Modal open={open} onClose={() => setOpen(false)} title={t('phx.products.addProduct')}
        footer={<>
          <Button variant="secondary" onClick={() => setOpen(false)}>{t('phx.studio.back')}</Button>
          <Button onClick={save}>{t('phx.products.saveProduct')}</Button>
        </>}>
        <div className="space-y-3">
          <Seg options={[{ id: 'ready', label: t('phx.products.readyMade') }, { id: 'custom', label: t('phx.products.custom') }]} value={form.form.type} onChange={(v) => form.set('type', v)} label="Type" />
          <Field label={t('phx.products.prodName')}><TextInput placeholder={t('phx.products.prodNamePh')} value={form.form.name} onChange={(e) => form.set('name', e.target.value)} /></Field>
          <Field label={t('phx.products.description')}><TextInput placeholder={t('phx.products.descriptionPh')} value={form.form.description} onChange={(e) => form.set('description', e.target.value)} /></Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label={t('phx.products.price')}><TextInput type="number" min={0} value={form.form.price} onChange={(e) => form.set('price', Number(e.target.value) || 0)} /></Field>
            <Field label={t('phx.products.stock')}><TextInput type="number" min={0} value={form.form.stock} onChange={(e) => form.set('stock', Number(e.target.value) || 0)} /></Field>
            <Field label={t('phx.products.stockAlertAt')}><TextInput type="number" min={0} value={form.form.lowStockAt} onChange={(e) => form.set('lowStockAt', Number(e.target.value) || 0)} /></Field>
          </div>
          <p className="text-[12px] text-ink2">{t('phx.products.alertNote')}</p>
          <Field label={t('phx.products.expiryDate')}><TextInput type="date" value={form.form.expiryDate} onChange={(e) => form.set('expiryDate', e.target.value)} /></Field>
          {form.form.type === 'custom' && (
            <div className="space-y-3 rounded-xl border border-line bg-elevated p-3">
              <Field label={t('phx.products.weights')}><TextInput placeholder={t('phx.products.weightsPh')} value={form.form.weights} onChange={(e) => form.set('weights', e.target.value)} /></Field>
              <Field label={t('phx.products.shapes')}><TextInput placeholder={t('phx.products.shapesPh')} value={form.form.shapes} onChange={(e) => form.set('shapes', e.target.value)} /></Field>
              <Field label={t('phx.products.frostings')}><TextInput placeholder={t('phx.products.frostingsPh')} value={form.form.frostings} onChange={(e) => form.set('frostings', e.target.value)} /></Field>
              <Field label={t('phx.products.extras')}><TextInput placeholder={t('phx.products.extrasPh')} value={form.form.extras} onChange={(e) => form.set('extras', e.target.value)} /></Field>
            </div>
          )}
        </div>
      </Modal>
    </div>
  )
}

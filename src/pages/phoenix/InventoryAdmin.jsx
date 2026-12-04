// ZYAM POS v4 — Inventory (Admin / Products & Stock). Stock, reorder,
// product costs, purchases & suppliers, history, purchase orders, expiry
// alerts, wastage and stock movements. Store-only, offline-first.
// Purchase orders live in `purchaseOrders`; receiving one writes a
// `purchases` record and `stockMovements` rows. Every stock change here
// logs a signed movement in `stockMovements` (+ in / − out).
import { useMemo, useState } from 'react'
import { t, formatMoney, formatDate } from '../../lib/i18n/index.js'
import { usePhxStore, phxRecomputeRollups, logStockMovement, getExpiryAlerts, STOCK_MOVEMENT_TYPES } from '../../lib/phoenix.js'
import { Icon } from '../../components/icons.jsx'
import { Button } from '../../components/Button.jsx'
import { Field, TextInput, Select, Modal } from '../../components/Modal.jsx'
import { pushToast, CountUp } from '../../components/feedback.jsx'
import { PhxPageHead, PhxCard, PhxEmpty, PhxKpiRow, PhxTabs } from '../../components/phx.jsx'

const UNITS = ['kg', 'grams', 'litre', 'ml', 'pieces', 'dozen', 'pack']
const TODAY = '2026-12-03'

export default function InventoryAdmin() {
  const { list, add, update } = usePhxStore()
  const stockItems = list('stockItems')
  const materials = list('materials')
  const products = list('products')
  const recipes = list('recipes')
  const suppliers = list('suppliers')
  const activityLog = list('activityLog')
  const purchaseOrders = list('purchaseOrders')
  const purchases = list('purchases')
  const stockMovements = list('stockMovements')
  const settings = list('settings')
  const [tab, setTab] = useState('stock')
  const [orderDays, setOrderDays] = useState(14)
  const [targetMargin, setTargetMargin] = useState(settings.targetMargin ?? 60)
  const [addOpen, setAddOpen] = useState(false)
  const [stockForm, setStockForm] = useState({ name: '', unit: 'kg', rate: '', warnBelow: 0, qty: 0, expiryDate: '' })
  const [buyOpen, setBuyOpen] = useState(false)
  const [buyForm, setBuyForm] = useState({ supplierId: suppliers[0]?.id || '', itemId: stockItems[0]?.id || '', qty: '', cost: '', note: '' })
  const [poOpen, setPoOpen] = useState(false)
  const [poForm, setPoForm] = useState({ supplierId: suppliers[0]?.id || '', note: '', lines: [{ itemId: stockItems[0]?.id || '', qty: '', cost: '' }] })
  const [receivePo, setReceivePo] = useState(null)
  const [receiveQty, setReceiveQty] = useState({})
  const [wasteForm, setWasteForm] = useState({ productId: products[0]?.id || '', qty: '', reason: '', date: TODAY })
  const [moveFilter, setMoveFilter] = useState('all')

  const stockValue = stockItems.reduce((s, i) => s + i.qty * i.rate, 0)
  const lowItems = stockItems.filter((i) => i.qty <= i.warnBelow)
  const owed = suppliers.reduce((s, x) => s + (x.balance || 0), 0)
  const marginOf = (p) => (p.price > 0 ? Math.round(((p.price - (p.cost || 0)) / p.price) * 100) : 0)
  const underTarget = products.filter((p) => marginOf(p) < targetMargin)

  const costPerDish = (item) => {
    const uses = recipes.flatMap((r) => r.lines.filter((l) => {
      const m = materials.find((x) => x.id === l.materialId)
      return m && m.name === item.name
    }))
    if (!uses.length) return null
    return Math.round(uses.reduce((s, l) => s + l.qty * item.rate, 0))
  }

  // Expiry alerts: products + stock items past expiry or expiring within
  // 30 days, earliest expiry first.
  const expiryAlerts = useMemo(() => getExpiryAlerts(
    [
      ...products.map((p) => ({ ...p, kind: 'product' })),
      ...stockItems.filter((i) => i.expiryDate).map((i) => ({ ...i, kind: 'stock' })),
    ],
    TODAY, 30,
  ), [products, stockItems])
  // Wastage history is the stock-movement log filtered to type 'wastage'.
  const wastageRows = useMemo(
    () => stockMovements.filter((m) => m.type === 'wastage').slice().reverse(),
    [stockMovements],
  )
  const movementRows = useMemo(() => {
    const rows = stockMovements.slice().reverse()
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    return moveFilter === 'all' ? rows : rows.filter((m) => m.type === moveFilter)
  }, [stockMovements, moveFilter])
  // Purchases tab: real `purchases` records; fall back to the legacy
  // activity-log purchases for stores that predate the collection.
  const purchaseRows = useMemo(() => {
    if (purchases.length) {
      return purchases.slice().reverse().map((p) => ({
        id: p.id,
        title: `${p.supplierName || ''} — ${p.items.map((i) => `${i.name} × ${i.qty} ${i.unit || ''}`).join(', ')}`.trim(),
        sub: `${formatDate(p.date)}${p.poNo ? ` · ${p.poNo}` : ''}${p.note ? ` · ${p.note}` : ''}`,
        amount: p.total,
      }))
    }
    return activityLog.filter((a) => a.type === 'purchase').slice().reverse().map((a) => ({
      id: a.id, title: a.note, sub: `${formatDate(a.date)}${a.time ? ` · ${a.time}` : ''}`, amount: a.amount,
    }))
  }, [purchases, activityLog])
  const history = useMemo(
    () => activityLog.filter((a) => a.type === 'purchase' || a.type === 'stock-add').slice().reverse().slice(0, 150),
    [activityLog],
  )
  const reorderList = useMemo(() => lowItems.map((i) => ({
    ...i,
    suggested: Math.max(0, Math.ceil((i.warnBelow * 2 - i.qty) * (orderDays / 14))),
  })), [lowItems, orderDays])

  const setS = (k, v) => setStockForm((f) => ({ ...f, [k]: v }))
  const setB = (k, v) => setBuyForm((f) => ({ ...f, [k]: v }))

  const saveStockItem = () => {
    if (!stockForm.name.trim() || !Number(stockForm.rate)) return
    const qty = Number(stockForm.qty) || 0
    const rate = Number(stockForm.rate)
    const expiryDate = stockForm.expiryDate || null
    const material = add('materials', {
      name: stockForm.name.trim(), unit: stockForm.unit,
      qty, costPerUnit: rate,
      value: Math.round(qty * rate),
      ...(expiryDate ? { expiryDate } : {}),
    })
    const item = add('stockItems', {
      materialId: material.id, name: stockForm.name.trim(), unit: stockForm.unit,
      qty, rate,
      value: Math.round(qty * rate),
      warnBelow: Number(stockForm.warnBelow) || 0,
      ...(expiryDate ? { expiryDate } : {}),
    })
    add('activityLog', {
      type: 'stock-add', staff: 'Wajid Ali', staffId: 'st1', amount: 0,
      note: `${t('phx.inventory.addStockTitle')}: ${stockForm.name.trim()} × ${stockForm.qty} ${stockForm.unit}`,
      date: TODAY, time: '12:00', flagged: false,
    })
    if (qty > 0) logStockMovement({ productId: item.id, productName: item.name, type: 'adjustment', qty, reason: 'Initial stock', date: TODAY })
    phxRecomputeRollups()
    pushToast(t('phx.inventory.stockAdded'), { success: true })
    setStockForm({ name: '', unit: 'kg', rate: '', warnBelow: 0, qty: 0, expiryDate: '' }); setAddOpen(false)
  }

  const recordPurchase = () => {
    const item = stockItems.find((i) => i.id === buyForm.itemId)
    const supplier = suppliers.find((s) => s.id === buyForm.supplierId)
    const qty = Number(buyForm.qty) || 0
    const cost = Number(buyForm.cost) || 0
    if (!item || qty <= 0) return
    const total = Math.round(qty * cost)
    const newQty = item.qty + qty
    update('stockItems', item.id, { qty: newQty, rate: cost || item.rate, value: Math.round(newQty * (cost || item.rate)) })
    const material = materials.find((m) => m.id === item.materialId || m.name === item.name)
    if (material) update('materials', material.id, { qty: (material.qty || 0) + qty, costPerUnit: cost || material.costPerUnit, value: Math.round(((material.qty || 0) + qty) * (cost || material.costPerUnit)) })
    if (supplier) update('suppliers', supplier.id, { balance: (supplier.balance || 0) + total })
    add('purchases', {
      poId: null, poNo: null, supplierId: supplier?.id || null, supplierName: supplier?.name || '',
      date: TODAY, note: buyForm.note || '',
      items: [{ itemId: item.id, name: item.name, unit: item.unit, qty, cost }],
      total,
    })
    logStockMovement({ productId: item.id, productName: item.name, type: 'purchase', qty, reason: buyForm.note || 'Direct purchase', date: TODAY })
    add('activityLog', {
      type: 'purchase', staff: 'Wajid Ali', staffId: 'st1', amount: total,
      note: `${supplier ? supplier.name : ''} — ${item.name} × ${qty} ${item.unit}${buyForm.note ? ` — ${buyForm.note}` : ''}`,
      date: TODAY, time: '12:00', flagged: false,
    })
    phxRecomputeRollups()
    pushToast(t('phx.inventory.purchaseRecorded'), { success: true })
    setBuyOpen(false)
  }

  const saveMargin = () => {
    update('settings', null, { targetMargin: Number(targetMargin) || 0 })
    pushToast(t('phx.inventory.marginSaved'), { success: true })
  }

  // Create a real purchase order (Draft) from the reorder list.
  const createPo = (item) => {
    const supplier = suppliers[0]
    add('purchaseOrders', {
      poNo: `PO-${1001 + purchaseOrders.length}`,
      supplierId: supplier?.id || null, supplierName: supplier?.name || '',
      date: TODAY, status: 'draft', note: '',
      items: [{ itemId: item.id, name: item.name, unit: item.unit, qty: item.suggested, cost: item.rate, receivedQty: 0 }],
      total: Math.round(item.suggested * item.rate), receivedDate: null,
    })
    pushToast(t('phx.inventory.poCreated'), { success: true })
  }

  const poTotal = (lines) => lines.reduce((s, l) => s + (Number(l.qty) || 0) * (Number(l.cost) || 0), 0)

  const submitPo = () => {
    const supplier = suppliers.find((s) => s.id === poForm.supplierId)
    const lines = poForm.lines
      .filter((l) => l.itemId && (Number(l.qty) || 0) > 0)
      .map((l) => {
        const item = stockItems.find((i) => i.id === l.itemId)
        return { itemId: l.itemId, name: item?.name || '', unit: item?.unit || '', qty: Number(l.qty), cost: Number(l.cost) || 0, receivedQty: 0 }
      })
    if (!supplier || lines.length === 0) return
    add('purchaseOrders', {
      poNo: `PO-${1001 + purchaseOrders.length}`,
      supplierId: supplier.id, supplierName: supplier.name,
      date: TODAY, status: 'draft', note: poForm.note.trim(),
      items: lines, total: Math.round(poTotal(lines)), receivedDate: null,
    })
    pushToast(t('phx.inventory.poCreated'), { success: true })
    setPoOpen(false)
    setPoForm({ supplierId: suppliers[0]?.id || '', note: '', lines: [{ itemId: stockItems[0]?.id || '', qty: '', cost: '' }] })
    setTab('reorder')
  }

  const markPoOrdered = (po) => {
    update('purchaseOrders', po.id, { status: 'ordered' })
    pushToast(t('phx.inventory.poOrdered'), { success: true })
  }

  const openReceive = (po) => {
    setReceivePo(po)
    setReceiveQty(Object.fromEntries(po.items.map((l, i) => [i, Math.max(0, l.qty - (l.receivedQty || 0))])))
  }

  // Receive a PO: stock in per line, one `purchases` record, one movement
  // per line, supplier balance up, PO status → received (all lines) or partial.
  const confirmReceive = () => {
    if (!receivePo) return
    const po = receivePo
    const received = po.items.map((l, i) => ({ ...l, recv: Math.max(0, Math.min(Number(receiveQty[i]) || 0, l.qty - (l.receivedQty || 0))) }))
    if (!received.some((l) => l.recv > 0)) { setReceivePo(null); return }
    received.filter((l) => l.recv > 0).forEach((l) => {
      const item = stockItems.find((i) => i.id === l.itemId)
      if (!item) return
      const newQty = item.qty + l.recv
      update('stockItems', item.id, { qty: newQty, rate: l.cost || item.rate, value: Math.round(newQty * (l.cost || item.rate)) })
      const material = materials.find((m) => m.id === item.materialId || m.name === item.name)
      if (material) update('materials', material.id, { qty: (material.qty || 0) + l.recv, costPerUnit: l.cost || material.costPerUnit, value: Math.round(((material.qty || 0) + l.recv) * (l.cost || material.costPerUnit)) })
      logStockMovement({ productId: item.id, productName: item.name, type: 'purchase', qty: l.recv, reason: `${po.poNo} received`, refId: po.poNo, date: TODAY })
    })
    const supplier = suppliers.find((s) => s.id === po.supplierId)
    const total = Math.round(received.filter((l) => l.recv > 0).reduce((s, l) => s + l.recv * l.cost, 0))
    add('purchases', {
      poId: po.id, poNo: po.poNo, supplierId: po.supplierId, supplierName: po.supplierName,
      date: TODAY, note: po.note || '',
      items: received.filter((l) => l.recv > 0).map((l) => ({ itemId: l.itemId, name: l.name, unit: l.unit, qty: l.recv, cost: l.cost })),
      total,
    })
    if (supplier) update('suppliers', supplier.id, { balance: (supplier.balance || 0) + total })
    add('activityLog', {
      type: 'purchase', staff: 'Wajid Ali', staffId: 'st1', amount: total,
      note: `${po.supplierName} — ${po.poNo} received (${received.filter((l) => l.recv > 0).map((l) => `${l.name} × ${l.recv} ${l.unit}`).join(', ')})`,
      date: TODAY, time: '12:00', flagged: false,
    })
    const nextItems = received.map(({ recv, ...l }) => ({ ...l, receivedQty: (l.receivedQty || 0) + recv }))
    update('purchaseOrders', po.id, {
      items: nextItems,
      status: nextItems.every((l) => l.receivedQty >= l.qty) ? 'received' : 'partial',
      receivedDate: TODAY,
    })
    phxRecomputeRollups()
    pushToast(t('phx.inventory.poReceived'), { success: true })
    setReceivePo(null)
  }

  // Wastage: take stock out of a product and log a 'wastage' movement.
  const recordWastage = () => {
    const product = products.find((p) => p.id === wasteForm.productId)
    const qty = Number(wasteForm.qty) || 0
    if (!product || qty <= 0) return
    if (qty > (product.stock || 0)) { pushToast(t('phx.inventory.wastageTooMuch')); return }
    update('products', product.id, { stock: (product.stock || 0) - qty })
    logStockMovement({ productId: product.id, productName: product.name, type: 'wastage', qty: -qty, reason: wasteForm.reason.trim() || 'Wastage', date: wasteForm.date || TODAY })
    pushToast(t('phx.inventory.wastageRecorded'), { success: true })
    setWasteForm({ productId: products[0]?.id || '', qty: '', reason: '', date: TODAY })
  }

  return (
    <div>
      <PhxPageHead title={t('phx.inventory.title')} subtitle={t('phx.inventory.subtitle')} icon={Icon.box}
        actions={<>
          <Button variant="secondary" icon={<Icon.refresh size={16} />} onClick={() => { phxRecomputeRollups(); pushToast(t('phx.inventory.ratesUpdated'), { success: true }) }}>{t('phx.inventory.todayRates')}</Button>
          <Button variant="secondary" icon={<Icon.plus size={16} />} onClick={() => setBuyOpen(true)}>{t('phx.inventory.recordPurchase')}</Button>
          <Button icon={<Icon.plus size={16} />} onClick={() => setAddOpen(true)}>{t('phx.inventory.addStockItem')}</Button>
        </>} />
      <PhxKpiRow stats={[
        { label: t('phx.inventory.stockValue'), value: stockValue, money: true, sub: `${stockItems.length} ${t('phx.inventory.stockValueSub')}`, icon: <Icon.box size={18} /> },
        { label: t('phx.inventory.lowOrOut'), value: lowItems.length, sub: t('phx.inventory.lowOrOutSub'), icon: <Icon.alert size={18} />, onClick: () => setTab('reorder') },
        { label: t('phx.inventory.underTarget'), value: underTarget.length, sub: t('phx.inventory.underTargetSub'), icon: <Icon.chart size={18} />, onClick: () => setTab('costs') },
        { label: t('phx.inventory.owedSuppliers'), value: owed, money: true, sub: t('phx.inventory.owedSuppliersSub'), icon: <Icon.wallet size={18} /> },
        { label: t('phx.inventory.expiryKpi'), value: expiryAlerts.length, sub: t('phx.inventory.expiryKpiSub'), icon: <Icon.alert size={18} />, onClick: () => setTab('expiry') },
      ]} />
      <PhxTabs tabs={[
        { id: 'stock', label: t('phx.inventory.tabStock'), icon: Icon.box },
        { id: 'reorder', label: t('phx.inventory.tabReorder'), icon: Icon.alert },
        { id: 'costs', label: t('phx.inventory.tabCosts'), icon: Icon.chart },
        { id: 'purchases', label: t('phx.inventory.tabPurchases'), icon: Icon.receipt },
        { id: 'history', label: t('phx.inventory.tabHistory'), icon: Icon.clock },
        { id: 'expiry', label: t('phx.inventory.expiryTab'), icon: Icon.alert },
        { id: 'wastage', label: t('phx.inventory.wastageTab'), icon: Icon.trash },
        { id: 'movements', label: t('phx.inventory.movementsTab'), icon: Icon.trending },
      ]} active={tab} onChange={setTab} />

      {tab === 'stock' && (
        <PhxCard title={t('phx.inventory.tabStock')}>
          {stockItems.length === 0 ? (
            <PhxEmpty kind="stock" title={t('phx.inventory.noStock')} body={t('phx.inventory.noStockBody')} ctaLabel={t('phx.inventory.addStockItem')} onCta={() => setAddOpen(true)} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-[14px]">
                <thead>
                  <tr className="border-b border-line text-[12px] uppercase text-ink2">
                    <th className="py-2 pr-3">{t('phx.inventory.colItem')}</th>
                    <th className="py-2 pr-3">{t('phx.inventory.colQty')}</th>
                    <th className="py-2 pr-3">{t('phx.inventory.colUnit')}</th>
                    <th className="py-2 pr-3">{t('phx.inventory.colRate')}</th>
                    <th className="py-2 pr-3">{t('phx.inventory.colValue')}</th>
                    <th className="py-2 pr-3">{t('phx.inventory.colCostPerDish')}</th>
                    <th className="py-2">{t('phx.inventory.colActions')}</th>
                  </tr>
                </thead>
                <tbody className="stagger">
                  {stockItems.map((i) => {
                    const cpd = costPerDish(i)
                    const isLow = i.qty <= i.warnBelow
                    return (
                      <tr key={i.id} className="border-b border-line last:border-0">
                        <td className="py-3 pr-3 font-semibold text-ink">
                          {i.name}
                          {isLow && <span className={`ml-2 rounded-full px-2 py-0.5 text-[11px] font-semibold ${i.qty === 0 ? 'bg-bad/15 text-bad' : 'bg-lime/15 text-limetext'}`}>{i.qty === 0 ? t('phx.inventory.outLabel') : t('phx.inventory.lowLabel')}</span>}
                        </td>
                        <td className="py-3 pr-3"><CountUp value={i.qty} /></td>
                        <td className="py-3 pr-3 text-ink2">{i.unit}</td>
                        <td className="py-3 pr-3">{formatMoney(i.rate)}</td>
                        <td className="py-3 pr-3 font-semibold">{formatMoney(i.qty * i.rate)}</td>
                        <td className="py-3 pr-3">{cpd == null ? '—' : formatMoney(cpd)}</td>
                        <td className="py-3">
                          <Button variant="secondary" size="s" icon={<Icon.plus size={14} />} onClick={() => { setBuyForm({ supplierId: suppliers[0]?.id || '', itemId: i.id, qty: '', cost: i.rate, note: '' }); setBuyOpen(true) }}>{t('phx.inventory.recordPurchase')}</Button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </PhxCard>
      )}

      {tab === 'reorder' && (
        <div className="stagger grid items-start gap-4 lg:grid-cols-2">
          <PhxCard title={t('phx.inventory.reorderTitle')} subtitle={t('phx.inventory.reorderSub')}>
            <Field label={t('phx.inventory.orderFor')}>
              <div className="flex gap-2">
                {[7, 14, 30].map((d) => (
                  <button key={d} type="button" onClick={() => setOrderDays(d)}
                    className={`pressable h-10 cursor-pointer rounded-full px-4 text-[14px] font-semibold ${orderDays === d ? 'bg-lime text-limeink' : 'bg-elevated text-ink2 hover:text-ink'}`}>
                    {t(d === 7 ? 'phx.inventory.days7' : d === 14 ? 'phx.inventory.days14' : 'phx.inventory.days30')}
                  </button>
                ))}
              </div>
            </Field>
            <div className="mt-4 space-y-2">
              {reorderList.length === 0 ? (
                <PhxEmpty kind="stock" title={t('phx.inventory.nothingNeeds')} body={t('phx.inventory.nothingNeedsBody')} />
              ) : reorderList.map((i) => (
                <div key={i.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-elevated p-3">
                  <div>
                    <span className="text-[15px] font-semibold text-ink">{i.name}</span>
                    <span className="ml-2 text-[13px] text-ink2">{i.qty} {i.unit} · {t('phx.inventory.suggestedQty')}: {i.suggested} {i.unit}</span>
                  </div>
                  <Button variant="secondary" size="s" icon={<Icon.plus size={14} />} onClick={() => createPo(i)}>{t('phx.inventory.newOrderBtn')}</Button>
                </div>
              ))}
            </div>
          </PhxCard>
          <PhxCard title={t('phx.inventory.purchaseOrders')}
            actions={<Button variant="secondary" size="s" icon={<Icon.plus size={15} />} onClick={() => { setPoForm({ supplierId: suppliers[0]?.id || '', note: '', lines: [{ itemId: stockItems[0]?.id || '', qty: '', cost: '' }] }); setPoOpen(true) }}>{t('phx.inventory.poNew')}</Button>}>
            {purchaseOrders.length === 0 ? (
              <PhxEmpty kind="data" title={t('phx.inventory.noPurchaseOrders')} />
            ) : (
              <div className="stagger space-y-2">
                {purchaseOrders.slice().reverse().map((po) => (
                  <div key={po.id} className="rounded-xl border border-line bg-elevated p-3 text-[14px]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-ink">{po.poNo} · {po.supplierName}</span>
                      <span className={`rounded-full px-2.5 py-1 text-[12px] font-semibold ${po.status === 'received' ? 'bg-ok/15 text-ok' : po.status === 'partial' ? 'bg-lime/15 text-limetext' : 'bg-elevated text-ink2'}`}>
                        {t(`phx.inventory.poStatus${po.status[0].toUpperCase()}${po.status.slice(1)}`)}
                      </span>
                    </div>
                    <div className="mt-1 text-ink2">
                      {po.items.map((l) => `${l.name} × ${l.qty} ${l.unit}${l.receivedQty ? ` (${t('phx.inventory.poReceivedQty')}: ${l.receivedQty})` : ''}`).join(' · ')}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-ink2">{formatDate(po.date)} · {formatMoney(po.total)}</span>
                      <span className="flex gap-2">
                        {po.status === 'draft' && <Button variant="secondary" size="s" onClick={() => markPoOrdered(po)}>{t('phx.inventory.poMarkOrdered')}</Button>}
                        {(po.status === 'ordered' || po.status === 'partial') && <Button size="s" icon={<Icon.check size={14} />} onClick={() => openReceive(po)}>{t('phx.inventory.poReceive')}</Button>}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </PhxCard>
        </div>
      )}

      {tab === 'costs' && (
        <PhxCard title={t('phx.inventory.costsTitle')} subtitle={t('phx.inventory.costsSub')}
          actions={<div className="flex items-center gap-2">
            <span className="text-[14px] text-ink2">{t('phx.inventory.targetMargin')}</span>
            <TextInput type="number" min="0" max="100" value={targetMargin} onChange={(e) => setTargetMargin(e.target.value)} className="w-20" />
            <span className="text-[14px]">%</span>
            <Button size="s" icon={<Icon.check size={15} />} onClick={saveMargin}>{t('phx.inventory.save')}</Button>
          </div>}>
          {products.length === 0 ? (
            <PhxEmpty kind="data" title={t('phx.inventory.noProducts')} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-[14px]">
                <thead>
                  <tr className="border-b border-line text-[12px] uppercase text-ink2">
                    <th className="py-2 pr-3">{t('phx.inventory.colProduct')}</th>
                    <th className="py-2 pr-3">{t('phx.inventory.colCost')}</th>
                    <th className="py-2 pr-3">{t('phx.inventory.colPrice')}</th>
                    <th className="py-2 pr-3">{t('phx.inventory.colMargin')}</th>
                    <th className="py-2">{t('phx.inventory.colActions')}</th>
                  </tr>
                </thead>
                <tbody className="stagger">
                  {products.map((p) => {
                    const m = marginOf(p)
                    const under = m < targetMargin
                    return (
                      <tr key={p.id} className="border-b border-line last:border-0">
                        <td className="py-3 pr-3 font-semibold text-ink">{p.name}</td>
                        <td className="py-3 pr-3">{formatMoney(p.cost || 0)}</td>
                        <td className="py-3 pr-3">{formatMoney(p.price)}</td>
                        <td className="py-3 pr-3 font-semibold">{m}%</td>
                        <td className="py-3">
                          <span className={`rounded-full px-2.5 py-1 text-[12px] font-semibold ${under ? 'bg-bad/15 text-bad' : 'bg-ok/15 text-ok'}`}>
                            {under ? t('phx.inventory.underTargetLabel') : t('phx.inventory.onTargetLabel')}
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </PhxCard>
      )}

      {tab === 'purchases' && (
        <div className="stagger grid items-start gap-4 lg:grid-cols-2">
          <PhxCard title={t('phx.inventory.recentPurchases')}
            actions={<Button variant="secondary" size="s" icon={<Icon.plus size={15} />} onClick={() => setBuyOpen(true)}>{t('phx.inventory.recordPurchase')}</Button>}>
            {purchaseRows.length === 0 ? (
              <PhxEmpty kind="money" title={t('phx.inventory.noPurchases')} />
            ) : (
              <div className="stagger space-y-2">
                {purchaseRows.map((a) => (
                  <div key={a.id} className="flex justify-between gap-2 rounded-xl border border-line bg-elevated p-3 text-[14px]">
                    <div><span className="font-medium text-ink">{a.title}</span><span className="block text-[12px] text-ink2">{a.sub}</span></div>
                    <span className="font-bold whitespace-nowrap">{formatMoney(a.amount)}</span>
                  </div>
                ))}
              </div>
            )}
          </PhxCard>
          <PhxCard title={t('phx.inventory.suppliersTitle')}>
            {suppliers.length === 0 ? (
              <PhxEmpty kind="customers" title={t('phx.inventory.noSuppliers')} />
            ) : (
              <div className="stagger space-y-2">
                {suppliers.map((s) => (
                  <div key={s.id} className="flex justify-between gap-2 rounded-xl border border-line bg-elevated p-3 text-[14px]">
                    <div><span className="font-semibold text-ink">{s.name}</span><span className="block text-[12px] text-ink2">{s.phone}</span></div>
                    <span className="font-bold whitespace-nowrap">{formatMoney(s.balance || 0)}</span>
                  </div>
                ))}
              </div>
            )}
          </PhxCard>
        </div>
      )}

      {tab === 'history' && (
        <PhxCard title={t('phx.inventory.historyTitle')} subtitle={t('phx.inventory.historySub')}>
          {history.length === 0 ? (
            <PhxEmpty kind="data" title={t('phx.inventory.noHistory')} body={t('phx.inventory.noHistoryBody')} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-[14px]">
                <thead>
                  <tr className="border-b border-line text-[12px] uppercase text-ink2">
                    <th className="py-2 pr-3">{t('phx.inventory.colDate')}</th>
                    <th className="py-2 pr-3">{t('phx.inventory.colType')}</th>
                    <th className="py-2 pr-3">{t('phx.inventory.colNote')}</th>
                    <th className="py-2">{t('phx.inventory.colAmount')}</th>
                  </tr>
                </thead>
                <tbody className="stagger">
                  {history.map((a) => (
                    <tr key={a.id} className="border-b border-line last:border-0">
                      <td className="py-3 pr-3 whitespace-nowrap">{formatDate(a.date)}{a.time ? ` ${a.time}` : ''}</td>
                      <td className="py-3 pr-3">{a.type === 'purchase' ? t('phx.inventory.typePurchase') : t('phx.inventory.typeStockAdd')}</td>
                      <td className="py-3 pr-3 text-ink2">{a.note}</td>
                      <td className="py-3 font-semibold">{a.amount ? formatMoney(a.amount) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </PhxCard>
      )}

      {tab === 'expiry' && (
        <PhxCard title={t('phx.inventory.expiryTitle')} subtitle={t('phx.inventory.expirySub')}>
          {expiryAlerts.length === 0 ? (
            <PhxEmpty kind="data" title={t('phx.inventory.expiryNoAlerts')} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-[14px]">
                <thead>
                  <tr className="border-b border-line text-[12px] uppercase text-ink2">
                    <th className="py-2 pr-3">{t('phx.inventory.colItem')}</th>
                    <th className="py-2 pr-3">{t('phx.inventory.expiryDateLabel')}</th>
                    <th className="py-2">{t('phx.inventory.colType')}</th>
                  </tr>
                </thead>
                <tbody className="stagger">
                  {expiryAlerts.map((p) => (
                    <tr key={`${p.kind}-${p.id}`} className="border-b border-line last:border-0">
                      <td className="py-3 pr-3 font-semibold text-ink">
                        {p.name}
                        <span className="block text-[12px] font-normal text-ink2">{p.kind === 'stock' ? (p.unit || '') : (p.category || '')}</span>
                      </td>
                      <td className="py-3 pr-3 whitespace-nowrap">{formatDate(p.expiryDate)}</td>
                      <td className="py-3">
                        <span className={`rounded-full px-2.5 py-1 text-[12px] font-semibold ${p.status === 'expired' ? 'bg-bad/15 text-bad' : 'bg-lime/15 text-limetext'}`}>
                          {p.status === 'expired'
                            ? `${t('phx.inventory.expiryExpired')} · ${t('phx.inventory.expiryDaysOverdue', { n: -p.daysLeft })}`
                            : `${t('phx.inventory.expiryExpiring')} · ${t('phx.inventory.expiryDaysLeft', { n: p.daysLeft })}`}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </PhxCard>
      )}

      {tab === 'wastage' && (
        <div className="stagger grid items-start gap-4 lg:grid-cols-2">
          <PhxCard title={t('phx.inventory.wastageTitle')} subtitle={t('phx.inventory.wastageSub')}>
            <div className="space-y-3">
              <Field label={t('phx.inventory.wastageProduct')}>
                <Select value={wasteForm.productId} onChange={(e) => setWasteForm((f) => ({ ...f, productId: e.target.value }))}>
                  {products.map((p) => <option key={p.id} value={p.id}>{p.name} ({t('phx.inventory.colQty')}: {p.stock})</option>)}
                </Select>
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label={t('phx.inventory.wastageQty')}><TextInput type="number" min="0" value={wasteForm.qty} onChange={(e) => setWasteForm((f) => ({ ...f, qty: e.target.value }))} inputMode="numeric" /></Field>
                <Field label={t('phx.inventory.colDate')}><TextInput type="date" value={wasteForm.date} onChange={(e) => setWasteForm((f) => ({ ...f, date: e.target.value }))} /></Field>
              </div>
              <Field label={t('phx.inventory.wastageReason')}><TextInput value={wasteForm.reason} placeholder={t('phx.inventory.wastageReasonPh')} onChange={(e) => setWasteForm((f) => ({ ...f, reason: e.target.value }))} /></Field>
              <Button icon={<Icon.check size={16} />} onClick={recordWastage}>{t('phx.inventory.wastageRecord')}</Button>
            </div>
          </PhxCard>
          <PhxCard title={t('phx.inventory.wastageHistory')}>
            {wastageRows.length === 0 ? (
              <PhxEmpty kind="data" title={t('phx.inventory.wastageNoRows')} />
            ) : (
              <div className="stagger space-y-2">
                {wastageRows.map((m) => (
                  <div key={m.id} className="flex justify-between gap-2 rounded-xl border border-line bg-elevated p-3 text-[14px]">
                    <div><span className="font-medium text-ink">{m.productName}</span><span className="block text-[12px] text-ink2">{formatDate(m.date)}{m.reason ? ` · ${m.reason}` : ''}</span></div>
                    <span className="font-bold whitespace-nowrap text-bad">{m.qty}</span>
                  </div>
                ))}
              </div>
            )}
          </PhxCard>
        </div>
      )}

      {tab === 'movements' && (
        <PhxCard title={t('phx.inventory.movementsTitle')} subtitle={t('phx.inventory.movementsSub')}
          actions={<Select value={moveFilter} onChange={(e) => setMoveFilter(e.target.value)} className="w-44">
            <option value="all">{t('phx.inventory.movementsFilterAll')}</option>
            {STOCK_MOVEMENT_TYPES.map((ty) => <option key={ty} value={ty}>{t(`phx.inventory.moveType${ty[0].toUpperCase()}${ty.slice(1)}`)}</option>)}
          </Select>}>
          {movementRows.length === 0 ? (
            <PhxEmpty kind="data" title={t('phx.inventory.movementsNoRows')} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-[14px]">
                <thead>
                  <tr className="border-b border-line text-[12px] uppercase text-ink2">
                    <th className="py-2 pr-3">{t('phx.inventory.colDate')}</th>
                    <th className="py-2 pr-3">{t('phx.inventory.colType')}</th>
                    <th className="py-2 pr-3">{t('phx.inventory.colItem')}</th>
                    <th className="py-2 pr-3">{t('phx.inventory.colQty')}</th>
                    <th className="py-2">{t('phx.inventory.wastageReason')}</th>
                  </tr>
                </thead>
                <tbody className="stagger">
                  {movementRows.map((m) => (
                    <tr key={m.id} className="border-b border-line last:border-0">
                      <td className="py-3 pr-3 whitespace-nowrap">{formatDate(m.date)}</td>
                      <td className="py-3 pr-3">{t(`phx.inventory.moveType${m.type[0].toUpperCase()}${m.type.slice(1)}`)}</td>
                      <td className="py-3 pr-3 font-semibold text-ink">{m.productName}</td>
                      <td className={`py-3 pr-3 font-bold ${m.qty > 0 ? 'text-ok' : 'text-bad'}`}>{m.qty > 0 ? `+${m.qty}` : m.qty}</td>
                      <td className="py-3 text-ink2">{m.reason || '—'}{m.refId ? ` · ${m.refId}` : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </PhxCard>
      )}

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title={t('phx.inventory.addStockTitle')}
        footer={<>
          <Button variant="secondary" onClick={() => setAddOpen(false)}>{t('phx.sell.cancel')}</Button>
          <Button icon={<Icon.check size={16} />} onClick={saveStockItem}>{t('phx.inventory.addStockBtn')}</Button>
        </>}>
        <div className="space-y-3">
          <Field label={`${t('phx.inventory.stockName')} *`}><TextInput value={stockForm.name} placeholder={t('phx.inventory.stockNamePh')} onChange={(e) => setS('name', e.target.value)} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('phx.inventory.countedIn')}>
              <Select value={stockForm.unit} onChange={(e) => setS('unit', e.target.value)}>
                {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
              </Select>
            </Field>
            <Field label={t('phx.inventory.ratePerUnit')}><TextInput type="number" min="0" value={stockForm.rate} onChange={(e) => setS('rate', e.target.value)} inputMode="numeric" /></Field>
            <Field label={t('phx.inventory.warnBelow')}><TextInput type="number" min="0" value={stockForm.warnBelow} onChange={(e) => setS('warnBelow', e.target.value)} inputMode="numeric" /></Field>
            <Field label={t('phx.inventory.inStockNow')}><TextInput type="number" min="0" value={stockForm.qty} onChange={(e) => setS('qty', e.target.value)} inputMode="numeric" /></Field>
            <Field label={t('phx.inventory.expiryDateLabel')}><TextInput type="date" value={stockForm.expiryDate} onChange={(e) => setS('expiryDate', e.target.value)} /></Field>
          </div>
        </div>
      </Modal>

      <Modal open={buyOpen} onClose={() => setBuyOpen(false)} title={t('phx.inventory.purchaseTitle')}
        footer={<>
          <Button variant="secondary" onClick={() => setBuyOpen(false)}>{t('phx.sell.cancel')}</Button>
          <Button icon={<Icon.check size={16} />} onClick={recordPurchase}>{t('phx.inventory.recordPurchase')}</Button>
        </>}>
        <div className="space-y-3">
          <Field label={t('phx.inventory.purchaseSupplier')}>
            <Select value={buyForm.supplierId} onChange={(e) => setB('supplierId', e.target.value)}>
              {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </Field>
          <Field label={t('phx.inventory.purchaseItem')}>
            <Select value={buyForm.itemId} onChange={(e) => setB('itemId', e.target.value)}>
              {stockItems.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>)}
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('phx.inventory.purchaseQty')}><TextInput type="number" min="0" value={buyForm.qty} onChange={(e) => setB('qty', e.target.value)} inputMode="numeric" /></Field>
            <Field label={t('phx.inventory.purchaseCost')}><TextInput type="number" min="0" value={buyForm.cost} onChange={(e) => setB('cost', e.target.value)} inputMode="numeric" /></Field>
          </div>
          <Field label={t('phx.inventory.purchaseNote')}><TextInput value={buyForm.note} placeholder={t('phx.inventory.purchaseNotePh')} onChange={(e) => setB('note', e.target.value)} /></Field>
          <p className="text-[14px] text-ink2">
            {t('phx.inventory.colAmount')}: {formatMoney((Number(buyForm.qty) || 0) * (Number(buyForm.cost) || 0))}
          </p>
        </div>
      </Modal>

      <Modal open={poOpen} onClose={() => setPoOpen(false)} title={t('phx.inventory.poCreateTitle')}
        footer={<>
          <Button variant="secondary" onClick={() => setPoOpen(false)}>{t('phx.sell.cancel')}</Button>
          <Button icon={<Icon.check size={16} />} onClick={submitPo}>{t('phx.inventory.poCreate')}</Button>
        </>}>
        <div className="space-y-3">
          <Field label={t('phx.inventory.poSupplier')}>
            <Select value={poForm.supplierId} onChange={(e) => setPoForm((f) => ({ ...f, supplierId: e.target.value }))}>
              {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </Field>
          {poForm.lines.map((l, i) => (
            <div key={i} className="grid grid-cols-[1fr_72px_96px_auto] items-end gap-2">
              <Field label={i === 0 ? t('phx.inventory.poItem') : ''}>
                <Select value={l.itemId} onChange={(e) => setPoForm((f) => ({ ...f, lines: f.lines.map((x, j) => (j === i ? { ...x, itemId: e.target.value } : x)) }))}>
                  {stockItems.map((it) => <option key={it.id} value={it.id}>{it.name} ({it.unit})</option>)}
                </Select>
              </Field>
              <Field label={i === 0 ? t('phx.inventory.poQty') : ''}><TextInput type="number" min="0" value={l.qty} onChange={(e) => setPoForm((f) => ({ ...f, lines: f.lines.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)) }))} inputMode="numeric" /></Field>
              <Field label={i === 0 ? t('phx.inventory.poCost') : ''}><TextInput type="number" min="0" value={l.cost} onChange={(e) => setPoForm((f) => ({ ...f, lines: f.lines.map((x, j) => (j === i ? { ...x, cost: e.target.value } : x)) }))} inputMode="numeric" /></Field>
              <Button variant="secondary" size="s" onClick={() => setPoForm((f) => ({ ...f, lines: f.lines.filter((_, j) => j !== i) }))} disabled={poForm.lines.length <= 1}>{t('phx.inventory.poRemoveLine')}</Button>
            </div>
          ))}
          <Button variant="secondary" size="s" icon={<Icon.plus size={14} />} onClick={() => setPoForm((f) => ({ ...f, lines: [...f.lines, { itemId: stockItems[0]?.id || '', qty: '', cost: '' }] }))}>{t('phx.inventory.poAddLine')}</Button>
          <Field label={t('phx.inventory.poNote')}><TextInput value={poForm.note} placeholder={t('phx.inventory.poNotePh')} onChange={(e) => setPoForm((f) => ({ ...f, note: e.target.value }))} /></Field>
          <p className="text-[14px] text-ink2">{t('phx.inventory.poTotal')}: {formatMoney(Math.round(poTotal(poForm.lines)))}</p>
        </div>
      </Modal>

      <Modal open={!!receivePo} onClose={() => setReceivePo(null)} title={t('phx.inventory.poReceiveTitle')}
        footer={<>
          <Button variant="secondary" onClick={() => setReceivePo(null)}>{t('phx.sell.cancel')}</Button>
          <Button icon={<Icon.check size={16} />} onClick={confirmReceive}>{t('phx.inventory.poReceive')}</Button>
        </>}>
        {receivePo && (
          <div className="space-y-3">
            <p className="text-[14px] text-ink2">{receivePo.poNo} · {receivePo.supplierName}</p>
            {receivePo.items.map((l, i) => (
              <div key={i} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-elevated p-3 text-[14px]">
                <div>
                  <span className="font-semibold text-ink">{l.name}</span>
                  <span className="ml-2 text-ink2">{t('phx.inventory.poOrderedQty')}: {l.qty} {l.unit}</span>
                </div>
                <Field label={t('phx.inventory.poReceivedQty')}>
                  <TextInput type="number" min="0" max={l.qty - (l.receivedQty || 0)} value={receiveQty[i] ?? ''} onChange={(e) => setReceiveQty((q) => ({ ...q, [i]: e.target.value }))} inputMode="numeric" className="w-24" />
                </Field>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  )
}

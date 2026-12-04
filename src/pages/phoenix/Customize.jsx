// ZYAM POS v4 — Customize POS (Admin / Business). POS menu, counter
// layout, brand & receipts (with live 80mm print preview), sections.
// Persists to store.customize. The POS menu preview reflects the saved
// order/visibility; the app nav itself is owned by PosNav (not edited here).
import { useMemo, useRef, useState } from 'react'
import { t, formatMoney, formatDate } from '../../lib/i18n/index.js'
import { usePhxStore } from '../../lib/phoenix.js'
import { Icon } from '../../components/icons.jsx'
import { Button, Toggle } from '../../components/Button.jsx'
import { Field, TextInput, Select, Modal } from '../../components/Modal.jsx'
import { pushToast } from '../../components/feedback.jsx'
import { PhxPageHead, PhxCard, PhxEmpty, PhxTabs } from '../../components/phx.jsx'

const DEFAULT_MENU = [
  { id: 'register', name: 'Register', shown: true },
  { id: 'orders', name: 'Orders', shown: true },
  { id: 'shift', name: 'Shift', shown: true },
  { id: 'delivery', name: 'Delivery', shown: true },
  { id: 'customers', name: 'Customers', shown: true },
  { id: 'udhaar', name: 'Udhaar', shown: true },
  { id: 'dashboard', name: 'Dashboard', shown: true },
  { id: 'menu', name: 'Menu', shown: true },
  { id: 'customize', name: 'Customize POS', shown: true },
  { id: 'reports', name: 'Reports', shown: true },
  { id: 'settings', name: 'Settings', shown: true },
]

const ACCENTS = {
  ember: { label: 'accentEmber', cls: 'bg-orange-700' },
  maroon: { label: 'accentMaroon', cls: 'bg-rose-900' },
  pine: { label: 'accentPine', cls: 'bg-emerald-800' },
  indigo: { label: 'accentIndigo', cls: 'bg-indigo-700' },
  saffron: { label: 'accentSaffron', cls: 'bg-amber-500' },
  graphite: { label: 'accentGraphite', cls: 'bg-zinc-700' },
}
const SECTION_COLORS = {
  clay: 'bg-orange-300', chilli: 'bg-red-600', turmeric: 'bg-amber-400', mint: 'bg-emerald-300',
  lagoon: 'bg-cyan-600', plum: 'bg-purple-700', soot: 'bg-zinc-800', rose: 'bg-rose-400',
}
const QR_PURPOSES = ['qrReview', 'qrMenu', 'qrOrder', 'qrFollow']

export default function Customize() {
  const { list, update } = usePhxStore()
  const customize = list('customize')
  const settings = list('settings')
  const orders = list('orders')
  const staff = list('staff')
  const [tab, setTab] = useState('menu')

  const [menuItems, setMenuItems] = useState(() => customize.posMenu?.length ? customize.posMenu.map((m) => ({ ...m })) : DEFAULT_MENU.map((m) => ({ ...m })))
  const [layout, setLayout] = useState(() => ({ ...customize.counterLayout }))
  const [brand, setBrand] = useState(() => ({
    businessName: customize.branding?.businessName || settings.businessName || '',
    legalName: customize.branding?.legalName || '',
    accent: customize.branding?.accent || 'lime',
    receiptHeader: customize.branding?.receiptHeader || '',
    receiptAddress: customize.branding?.receiptAddress || '',
    receiptPhone: customize.branding?.receiptPhone || '',
    receiptLanguage: customize.branding?.receiptLanguage || 'en',
    ntn: customize.branding?.ntn || '', strn: customize.branding?.strn || '',
    receiptFooter: customize.branding?.receiptFooter || '',
    receiptStyle: customize.branding?.receiptStyle || 'bold',
    receiptFont: customize.branding?.receiptFont || 'Arial',
    receiptTextSize: customize.branding?.receiptTextSize || '13px',
    receiptWeight: customize.branding?.receiptWeight || 'strong',
    offerLine: customize.branding?.offerLine || '',
    wifiName: customize.branding?.wifiName || '', wifiPassword: customize.branding?.wifiPassword || '',
    qrLink: customize.branding?.qrLink || '', showQr: customize.branding?.showQr || false,
    qrText: customize.branding?.qrText || '', qrPurpose: customize.branding?.qrPurpose || 'qrMenu',
    instagram: customize.branding?.instagram || '', facebook: customize.branding?.facebook || '',
    website: customize.branding?.website || '',
  }))
  const [logoName, setLogoName] = useState(customize.branding?.logoName || '')
  const [previewTab, setPreviewTab] = useState('receipt')
  const [separateBilling, setSeparateBilling] = useState(customize.separateBilling !== false)
  const [sectionOpen, setSectionOpen] = useState(false)
  const [sectionForm, setSectionForm] = useState({ type: 'counter', name: '', color: 'lagoon', active: false })
  const logoRef = useRef(null)

  const visibleCount = menuItems.filter((m) => m.shown).length
  const accentCls = ACCENTS[brand.accent]?.cls || 'bg-lime'
  const sampleOrder = useMemo(
    () => orders.find((o) => o.orderNo === 1188) || orders[0],
    [orders],
  )
  const owner = staff.find((s) => s.role === 'owner')?.name || 'Wajid Ali'
  const sections = customize.sections || []

  const move = (i, dir) => {
    setMenuItems((items) => {
      const next = [...items]
      const j = i + dir
      if (j < 0 || j >= next.length) return items
      const tmp = next[i]; next[i] = next[j]; next[j] = tmp
      return next
    })
  }

  const saveMenu = () => { update('customize', null, { posMenu: menuItems }); pushToast(t('phx.customize.menuSaved'), { success: true }) }
  const restoreDefaults = () => {
    const fresh = DEFAULT_MENU.map((m) => ({ ...m }))
    setMenuItems(fresh)
    update('customize', null, { posMenu: fresh })
    pushToast(t('phx.customize.defaultsRestored'), { success: true })
  }
  const saveLayout = () => { update('customize', null, { counterLayout: layout }); pushToast(t('phx.customize.layoutSaved'), { success: true }) }
  const saveBranding = () => {
    update('customize', null, { branding: { ...brand, logoName } })
    pushToast(t('phx.customize.brandingSaved'), { success: true })
  }
  const saveBilling = () => { update('customize', null, { separateBilling }); pushToast(t('phx.customize.billingSaved'), { success: true }) }
  const createSection = () => {
    if (!sectionForm.name.trim()) return
    update('customize', null, {
      sections: [...sections, { id: `sec_${Date.now().toString(36)}`, name: sectionForm.name.trim(), type: sectionForm.type, color: sectionForm.color, active: sectionForm.active }],
    })
    pushToast(t('phx.customize.sectionAdded'), { success: true })
    setSectionForm({ type: 'counter', name: '', color: 'lagoon', active: false }); setSectionOpen(false)
  }
  const removeSection = (id) => {
    update('customize', null, { sections: sections.filter((s) => s.id !== id) })
    pushToast(t('phx.customize.sectionDeleted'), { success: true })
  }

  const receiptFontSize = brand.receiptTextSize === '15px' ? 15 : brand.receiptTextSize === '17px' ? 17 : 13
  const receiptWeight = brand.receiptWeight === 'strong' ? 700 : 500
  const cashPaid = sampleOrder ? Math.max(sampleOrder.advancePaid || 0, sampleOrder.total) : 0

  return (
    <div>
      <PhxPageHead title={t('phx.customize.title')} subtitle={t('phx.customize.subtitle')} icon={Icon.edit} />
      <PhxTabs tabs={[
        { id: 'menu', label: t('phx.customize.tabMenu'), icon: Icon.menu },
        { id: 'layout', label: t('phx.customize.tabLayout'), icon: Icon.grid },
        { id: 'branding', label: t('phx.customize.tabBranding'), icon: Icon.star },
        { id: 'sections', label: t('phx.customize.tabSections'), icon: Icon.box },
      ]} active={tab} onChange={setTab} />

      {tab === 'menu' && (
        <PhxCard title={t('phx.customize.menuTitle')} subtitle={t('phx.customize.menuSub')}>
          <div className="stagger space-y-2">
            {menuItems.map((m, i) => (
              <div key={m.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-elevated p-3">
                <span className="w-6 text-center text-[13px] font-bold text-ink2">{i + 1}</span>
                <label className="flex cursor-pointer items-center gap-2 text-[14px] font-medium">
                  <input type="checkbox" checked={m.shown} onChange={(e) => setMenuItems((items) => items.map((x, j) => (j === i ? { ...x, shown: e.target.checked } : x)))} className="h-4 w-4 accent-lime" />
                  {t('phx.customize.showLabel')}
                </label>
                <span className={`rounded-full px-2 py-0.5 text-[12px] font-semibold ${m.shown ? 'bg-ok/15 text-ok' : 'bg-elevated text-ink2'}`}>
                  {m.shown ? t('phx.customize.shown') : t('phx.customize.hidden')}
                </span>
                <input value={m.name} placeholder={t('phx.customize.renamePh')} aria-label={t('phx.customize.renamePh')}
                  onChange={(e) => setMenuItems((items) => items.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
                  className="h-10 min-w-40 flex-1 rounded-lg border border-line bg-card px-3 text-[14px] text-ink" />
                <div className="flex gap-1">
                  <button type="button" aria-label={t('phx.customize.moveUp')} disabled={i === 0} onClick={() => move(i, -1)}
                    className="pressable cursor-pointer rounded-lg bg-card p-2 text-ink disabled:opacity-40"><Icon.chevronDown size={16} className="rotate-180" /></button>
                  <button type="button" aria-label={t('phx.customize.moveDown')} disabled={i === menuItems.length - 1} onClick={() => move(i, 1)}
                    className="pressable cursor-pointer rounded-lg bg-card p-2 text-ink disabled:opacity-40"><Icon.chevronDown size={16} /></button>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-5">
            <h3 className="mb-2 text-[14px] font-semibold text-ink">{t('phx.customize.previewTitle')} · {visibleCount} {t('phx.customize.visibleLabel')}</h3>
            <div className="flex flex-wrap gap-2">
              {menuItems.filter((m) => m.shown).map((m) => (
                <span key={m.id} className="pressable rounded-full bg-lime px-3.5 py-1.5 text-[13px] font-semibold text-limeink">{m.name || '—'}</span>
              ))}
            </div>
          </div>
          <p className="mt-4 text-[13px] text-ink2">{t('phx.customize.navNote')}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button icon={<Icon.check size={16} />} onClick={saveMenu}>{t('phx.customize.saveMenu')}</Button>
            <Button variant="secondary" icon={<Icon.refresh size={16} />} onClick={restoreDefaults}>{t('phx.customize.restoreDefaults')}</Button>
          </div>
        </PhxCard>
      )}

      {tab === 'layout' && (
        <PhxCard title={t('phx.customize.layoutTitle')} subtitle={t('phx.customize.layoutSub')}>
          <div className="max-w-xl space-y-4">
            <div className="flex items-center justify-between rounded-xl bg-elevated px-3 py-2.5">
              <span className="text-[14px] font-medium">{t('phx.customize.showImages')}</span>
              <Toggle checked={layout.showImages} label={t('phx.customize.showImages')} onChange={(v) => setLayout((l) => ({ ...l, showImages: v }))} />
            </div>
            <div className="flex items-center justify-between rounded-xl bg-elevated px-3 py-2.5">
              <span className="text-[14px] font-medium">{t('phx.customize.showCategoryRail')}</span>
              <Toggle checked={layout.showCategoryRail} label={t('phx.customize.showCategoryRail')} onChange={(v) => setLayout((l) => ({ ...l, showCategoryRail: v }))} />
            </div>
            <Field label={t('phx.customize.productLayout')}>
              <Select value={layout.productLayout} onChange={(e) => setLayout((l) => ({ ...l, productLayout: e.target.value }))}>
                <option value="comfortable">{t('phx.customize.layoutComfortable')}</option>
                <option value="compact">{t('phx.customize.layoutCompact')}</option>
              </Select>
            </Field>
            <Button icon={<Icon.check size={16} />} onClick={saveLayout}>{t('phx.customize.saveLayout')}</Button>
          </div>
        </PhxCard>
      )}

      {tab === 'branding' && (
        <div className="stagger grid items-start gap-4 lg:grid-cols-2">
          <div className="space-y-4">
            <PhxCard title={t('phx.customize.brandTitle')} subtitle={t('phx.customize.brandSub')}>
              <div className="space-y-4">
                <Field label={t('phx.customize.logoLabel')}>
                  <div className="flex items-center gap-2">
                    <input ref={logoRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden"
                      onChange={(e) => setLogoName(e.target.files?.[0]?.name || '')} />
                    <Button variant="secondary" icon={<Icon.plus size={16} />} onClick={() => logoRef.current?.click()}>{t('phx.customize.uploadLogo')}</Button>
                    <span className="text-[13px] text-ink2">{logoName ? `${t('phx.customize.logoChosen')}: ${logoName}` : 'PNG / JPG / WebP'}</span>
                  </div>
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label={`${t('phx.customize.businessName')} *`}>
                    <TextInput value={brand.businessName} onChange={(e) => setBrand((b) => ({ ...b, businessName: e.target.value }))} />
                  </Field>
                  <Field label={t('phx.customize.legalName')}>
                    <TextInput value={brand.legalName} placeholder={t('phx.customize.legalNamePh')} onChange={(e) => setBrand((b) => ({ ...b, legalName: e.target.value }))} />
                  </Field>
                </div>
                <Field label={t('phx.customize.accent')}>
                  <div className="flex flex-wrap gap-2">
                    {Object.entries(ACCENTS).map(([key, a]) => (
                      <button key={key} type="button" onClick={() => setBrand((b) => ({ ...b, accent: key }))}
                        className={`pressable flex cursor-pointer items-center gap-2 rounded-full border px-3 py-2 text-[13px] font-semibold ${brand.accent === key ? 'border-lime bg-lime/10 text-limetext' : 'border-line bg-elevated text-ink'}`}>
                        <span className={`h-4 w-4 rounded-full ${a.cls}`} />{t(`phx.customize.${a.label}`)}
                      </button>
                    ))}
                  </div>
                </Field>
                <div>
                  <h3 className="mb-2 text-[14px] font-semibold text-ink">{t('phx.customize.headerPreview')}</h3>
                  <div className={`flex items-center gap-2 rounded-xl px-4 py-3 ${accentCls}`}>
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-black/25 text-[13px] font-bold text-white">ZY</span>
                    <span className="text-[15px] font-bold text-white">{brand.businessName || 'ZYAM POS'}</span>
                  </div>
                </div>
                <Button icon={<Icon.check size={16} />} onClick={saveBranding}>{t('phx.customize.saveBranding')}</Button>
              </div>
            </PhxCard>

            <PhxCard title={t('phx.customize.receiptTitle')}>
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <Field label={t('phx.customize.headerLine')}><TextInput value={brand.receiptHeader} onChange={(e) => setBrand((b) => ({ ...b, receiptHeader: e.target.value }))} /></Field>
                  <Field label={t('phx.customize.address')}><TextInput value={brand.receiptAddress} onChange={(e) => setBrand((b) => ({ ...b, receiptAddress: e.target.value }))} /></Field>
                  <Field label={t('phx.customize.phone')}><TextInput value={brand.receiptPhone} onChange={(e) => setBrand((b) => ({ ...b, receiptPhone: e.target.value }))} /></Field>
                  <Field label={t('phx.customize.receiptLanguage')}>
                    <Select value={brand.receiptLanguage} onChange={(e) => setBrand((b) => ({ ...b, receiptLanguage: e.target.value }))}>
                      <option value="en">{t('phx.customize.langEn')}</option>
                      <option value="ur">{t('phx.customize.langUr')}</option>
                      <option value="both">{t('phx.customize.langBoth')}</option>
                    </Select>
                  </Field>
                  <Field label={t('phx.customize.ntn')}><TextInput value={brand.ntn} onChange={(e) => setBrand((b) => ({ ...b, ntn: e.target.value }))} /></Field>
                  <Field label={t('phx.customize.strn')}><TextInput value={brand.strn} onChange={(e) => setBrand((b) => ({ ...b, strn: e.target.value }))} /></Field>
                </div>
                <Field label={t('phx.customize.footer')}><TextInput value={brand.receiptFooter} onChange={(e) => setBrand((b) => ({ ...b, receiptFooter: e.target.value }))} /></Field>
                <p className="text-[13px] text-ink2">{t('phx.customize.currencyNote')}</p>
                <h3 className="pt-2 text-[14px] font-semibold text-ink">{t('phx.customize.designTitle')}</h3>
                <div className="grid grid-cols-2 gap-3">
                  <Field label={t('phx.customize.designTitle')}>
                    <Select value={brand.receiptStyle} onChange={(e) => setBrand((b) => ({ ...b, receiptStyle: e.target.value }))}>
                      <option value="bold">{t('phx.customize.styleBold')}</option>
                      <option value="classic">{t('phx.customize.styleClassic')}</option>
                      <option value="compact">{t('phx.customize.styleCompact')}</option>
                    </Select>
                  </Field>
                  <Field label={t('phx.customize.receiptFont')}>
                    <Select value={brand.receiptFont} onChange={(e) => setBrand((b) => ({ ...b, receiptFont: e.target.value }))}>
                      {['Arial', 'Tahoma', 'Verdana', 'IBM Plex Mono', 'Georgia'].map((f) => <option key={f} value={f}>{f}</option>)}
                    </Select>
                  </Field>
                  <Field label={t('phx.customize.textSize')}>
                    <Select value={brand.receiptTextSize} onChange={(e) => setBrand((b) => ({ ...b, receiptTextSize: e.target.value }))}>
                      <option value="13px">{t('phx.customize.sizeReadable')}</option>
                      <option value="15px">{t('phx.customize.sizeLarge')}</option>
                      <option value="17px">{t('phx.customize.sizeXLarge')}</option>
                    </Select>
                  </Field>
                  <Field label={t('phx.customize.textWeight')}>
                    <Select value={brand.receiptWeight} onChange={(e) => setBrand((b) => ({ ...b, receiptWeight: e.target.value }))}>
                      <option value="strong">{t('phx.customize.weightStrong')}</option>
                      <option value="medium">{t('phx.customize.weightMedium')}</option>
                    </Select>
                  </Field>
                  <Field label={t('phx.customize.offerLine')}><TextInput value={brand.offerLine} onChange={(e) => setBrand((b) => ({ ...b, offerLine: e.target.value }))} /></Field>
                  <Field label={t('phx.customize.wifiName')}><TextInput value={brand.wifiName} onChange={(e) => setBrand((b) => ({ ...b, wifiName: e.target.value }))} /></Field>
                  <Field label={t('phx.customize.wifiPassword')}><TextInput value={brand.wifiPassword} onChange={(e) => setBrand((b) => ({ ...b, wifiPassword: e.target.value }))} /></Field>
                  <Field label={t('phx.customize.qrLink')}><TextInput value={brand.qrLink} onChange={(e) => setBrand((b) => ({ ...b, qrLink: e.target.value }))} /></Field>
                </div>
                <div className="flex items-center justify-between rounded-xl bg-elevated px-3 py-2.5">
                  <span className="text-[14px] font-medium">{t('phx.customize.showQr')}</span>
                  <Toggle checked={brand.showQr} label={t('phx.customize.showQr')} onChange={(v) => setBrand((b) => ({ ...b, showQr: v }))} />
                </div>
                <Field label={t('phx.customize.qrText')}><TextInput value={brand.qrText} onChange={(e) => setBrand((b) => ({ ...b, qrText: e.target.value }))} /></Field>
                <Field label={t('phx.customize.qrPurpose')}>
                  <div className="flex flex-wrap gap-2">
                    {QR_PURPOSES.map((q) => (
                      <button key={q} type="button" onClick={() => setBrand((b) => ({ ...b, qrPurpose: q }))}
                        className={`pressable h-9 cursor-pointer rounded-full px-3 text-[13px] font-semibold ${brand.qrPurpose === q ? 'bg-lime text-limeink' : 'bg-elevated text-ink2 hover:text-ink'}`}>
                        {t(`phx.customize.${q}`)}
                      </button>
                    ))}
                  </div>
                </Field>
                <div className="grid grid-cols-3 gap-3">
                  <Field label={t('phx.customize.instagram')}><TextInput value={brand.instagram} onChange={(e) => setBrand((b) => ({ ...b, instagram: e.target.value }))} /></Field>
                  <Field label={t('phx.customize.facebook')}><TextInput value={brand.facebook} onChange={(e) => setBrand((b) => ({ ...b, facebook: e.target.value }))} /></Field>
                  <Field label={t('phx.customize.websiteField')}><TextInput value={brand.website} onChange={(e) => setBrand((b) => ({ ...b, website: e.target.value }))} /></Field>
                </div>
                <Button icon={<Icon.check size={16} />} onClick={saveBranding}>{t('phx.customize.saveBranding')}</Button>
              </div>
            </PhxCard>
          </div>

          <PhxCard title={t('phx.customize.previewTitle')} subtitle={t('phx.customize.sampleNote')}
            actions={<span className="rounded-full bg-lime/15 px-2.5 py-1 text-[12px] font-semibold text-limetext">{t('phx.customize.sampleLabel')}</span>}>
            <div className="mb-3 flex gap-2">
              {['receipt', 'bill', 'kitchen'].map((k) => (
                <button key={k} type="button" onClick={() => setPreviewTab(k)}
                  className={`pressable h-9 cursor-pointer rounded-full px-3 text-[13px] font-semibold ${previewTab === k ? 'bg-lime text-limeink' : 'bg-elevated text-ink2 hover:text-ink'}`}>
                  {t(k === 'receipt' ? 'phx.customize.previewReceipt' : k === 'bill' ? 'phx.customize.previewBill' : 'phx.customize.previewKitchen')}
                </button>
              ))}
            </div>
            <div className="mx-auto w-[300px] rounded-lg border border-line bg-white p-4 text-zinc-900 shadow-lg"
              style={{ fontFamily: brand.receiptFont, fontSize: receiptFontSize, fontWeight: receiptWeight }}>
              <p className="text-center text-[16px] font-bold uppercase">{brand.receiptHeader || brand.businessName}</p>
              <p className="text-center text-[12px]">{brand.receiptAddress}</p>
              <p className="text-center text-[12px]">{brand.receiptPhone}</p>
              {brand.ntn && <p className="text-center text-[12px]">NTN: {brand.ntn}</p>}
              <hr className="my-2 border-dashed border-zinc-400" />
              {sampleOrder ? (
                <>
                  <p className="text-center font-bold">{previewTab === 'kitchen' ? t('phx.customize.previewKitchen') : previewTab === 'bill' ? t('phx.customize.previewBill') : t('phx.customize.previewReceipt')} #{sampleOrder.orderNo}</p>
                  <p className="text-[12px]">{formatDate(sampleOrder.date)} · {sampleOrder.time}</p>
                  <p className="text-[12px]">{t('phx.customize.sampleLabel')}: {sampleOrder.customerName} · {owner}</p>
                  <hr className="my-2 border-dashed border-zinc-400" />
                  {sampleOrder.items.map((l, i) => (
                    <p key={i} className="flex justify-between"><span>{l.name}{l.qty > 1 ? ` × ${l.qty}` : ''}</span><span>{formatMoney(l.lineTotal)}</span></p>
                  ))}
                  <hr className="my-2 border-dashed border-zinc-400" />
                  <p className="flex justify-between"><span>Subtotal</span><span>{formatMoney(sampleOrder.subtotal)}</span></p>
                  {sampleOrder.discount > 0 && <p className="flex justify-between"><span>Discount</span><span>− {formatMoney(sampleOrder.discount)}</span></p>}
                  <p className="flex justify-between font-bold"><span>TOTAL</span><span>{formatMoney(sampleOrder.total)}</span></p>
                  {previewTab !== 'kitchen' && (
                    <>
                      <p className="flex justify-between"><span>Cash</span><span>{formatMoney(cashPaid)}</span></p>
                      <p className="flex justify-between"><span>Change</span><span>{formatMoney(Math.max(0, cashPaid - sampleOrder.total))}</span></p>
                    </>
                  )}
                  {brand.offerLine && <p className="mt-2 text-center text-[12px]">{brand.offerLine}</p>}
                  {brand.showQr && (
                    <div className="mt-3 flex items-center justify-center gap-2">
                      <span className="flex h-12 w-12 items-center justify-center border-2 border-zinc-900 text-[10px]">QR</span>
                      <span className="text-[11px]">{brand.qrText || t(`phx.customize.${brand.qrPurpose}`)}</span>
                    </div>
                  )}
                  {brand.wifiName && <p className="mt-2 text-center text-[12px]">Wi-Fi: {brand.wifiName}</p>}
                  <p className="mt-2 text-center text-[12px]">{brand.receiptFooter}</p>
                  <p className="text-center text-[11px] text-zinc-500">ZYAM POS</p>
                </>
              ) : (
                <p className="text-center">—</p>
              )}
            </div>
          </PhxCard>
        </div>
      )}

      {tab === 'sections' && (
        <div className="stagger grid items-start gap-4 lg:grid-cols-2">
          <PhxCard title={t('phx.customize.sectionsTitle')} subtitle={t('phx.customize.sectionsSub')}>
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3 rounded-xl bg-elevated px-3 py-3">
                <div>
                  <span className="text-[14px] font-medium">{t('phx.customize.separateBilling')}</span>
                  <p className="mt-1 text-[13px] text-ink2">{t('phx.customize.separateBillingNote')}</p>
                </div>
                <Toggle checked={separateBilling} label={t('phx.customize.separateBilling')} onChange={setSeparateBilling} />
              </div>
              <Button icon={<Icon.check size={16} />} onClick={saveBilling}>{t('phx.customize.saveBilling')}</Button>
              <div className="flex justify-end">
                <Button variant="secondary" icon={<Icon.plus size={16} />} onClick={() => setSectionOpen(true)}>{t('phx.customize.addSection')}</Button>
              </div>
              {sections.length === 0 ? (
                <PhxEmpty kind="default" title={t('phx.customize.noSections')} body={t('phx.customize.noSectionsBody')} ctaLabel={t('phx.customize.addSection')} onCta={() => setSectionOpen(true)} />
              ) : (
                <div className="space-y-2">
                  {sections.map((s) => (
                    <div key={s.id} className="flex items-center justify-between gap-2 rounded-xl border border-line bg-elevated p-3">
                      <span className="flex items-center gap-2 text-[14px] font-medium">
                        <span className={`h-4 w-4 rounded-full ${SECTION_COLORS[s.color] || 'bg-lime'}`} />
                        {s.name}
                        <span className="text-[12px] text-ink2">{s.type === 'expense' ? t('phx.customize.typeExpense') : t('phx.customize.typeCounter')}</span>
                        {s.active && <span className="rounded-full bg-ok/15 px-2 py-0.5 text-[11px] font-semibold text-ok">{t('phx.customize.shown')}</span>}
                      </span>
                      <button type="button" aria-label={t('phx.sell.delete')} onClick={() => removeSection(s.id)}
                        className="pressable cursor-pointer rounded-lg p-1.5 text-ink2 hover:text-bad"><Icon.trash size={16} /></button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </PhxCard>
          <PhxCard title={t('phx.customize.previewTitle')} subtitle={t('phx.customize.menuSub')}>
            <div className="flex flex-wrap gap-2">
              {sections.filter((s) => s.active).map((s) => (
                <span key={s.id} className="rounded-full bg-lime px-3.5 py-1.5 text-[13px] font-semibold text-limeink">{s.name}</span>
              ))}
              {sections.filter((s) => !s.active).map((s) => (
                <span key={s.id} className="rounded-full bg-elevated px-3.5 py-1.5 text-[13px] font-semibold text-ink2">{s.name}</span>
              ))}
            </div>
          </PhxCard>
        </div>
      )}

      <Modal open={sectionOpen} onClose={() => setSectionOpen(false)} title={t('phx.customize.addSection')}
        footer={<>
          <Button variant="secondary" onClick={() => setSectionOpen(false)}>{t('phx.sell.cancel')}</Button>
          <Button icon={<Icon.check size={16} />} onClick={createSection}>{t('phx.customize.createSection')}</Button>
        </>}>
        <div className="space-y-3">
          <Field label={t('phx.customize.sectionType')}>
            <Select value={sectionForm.type} onChange={(e) => setSectionForm((f) => ({ ...f, type: e.target.value }))}>
              <option value="counter">{t('phx.customize.typeCounter')}</option>
              <option value="expense">{t('phx.customize.typeExpense')}</option>
            </Select>
          </Field>
          <Field label={`${t('phx.customize.sectionName')} *`}>
            <TextInput value={sectionForm.name} placeholder={t('phx.customize.sectionNamePh')} onChange={(e) => setSectionForm((f) => ({ ...f, name: e.target.value }))} />
          </Field>
          <Field label={t('phx.customize.sectionColor')}>
            <Select value={sectionForm.color} onChange={(e) => setSectionForm((f) => ({ ...f, color: e.target.value }))}>
              {Object.keys(SECTION_COLORS).map((c) => <option key={c} value={c}>{t(`phx.customize.color${c[0].toUpperCase()}${c.slice(1)}`)}</option>)}
            </Select>
          </Field>
          <div className="flex items-center justify-between rounded-xl bg-elevated px-3 py-2.5">
            <span className="text-[14px] font-medium">{t('phx.customize.activeInPos')}</span>
            <Toggle checked={sectionForm.active} label={t('phx.customize.activeInPos')} onChange={(v) => setSectionForm((f) => ({ ...f, active: v }))} />
          </div>
        </div>
      </Modal>
    </div>
  )
}

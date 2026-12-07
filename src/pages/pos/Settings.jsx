// ZYAM POS v2 — Settings: profile, branding, GST (editable + restorable to 5%),
// printer, language (instant save), theme (circle-wipe, instant save), 18 feature
// toggles, customer payments, PIN card (shown once), day-close checklist.
import { useState } from 'react'
import { t, formatMoney } from '../../lib/i18n/index.js'
import { supabase } from '../../lib/supabase.js'
import { FEATURE_FLAGS } from '../../lib/modes.js'
import { listOrders } from '../../lib/data.js'
import { localToday } from '../../lib/dates.js'
import { isDemo, getDemoBusiness } from '../../lib/demo.js'
import { PageHeader } from '../../components/chrome.jsx'
import { Button, Toggle } from '../../components/Button.jsx'
import { Field, TextInput, Select } from '../../components/Modal.jsx'
import { pushToast } from '../../components/feedback.jsx'
import { useLanguage, useTheme } from '../../hooks/index.js'
import { wipeTheme } from '../../theme/theme.js'
import { PinSetupModal } from './Dashboard.jsx'
import { PinBlocked, usePinBlocked } from './shared.jsx'
import { Icon } from '../../components/icons.jsx'

/** Apply the customer font choice (tokens.css reads html[data-pos-font]). */
export function applyPosFont(font) {
  if (font && font !== 'manrope') document.documentElement.dataset.posFont = font
  else delete document.documentElement.dataset.posFont
}

// Day-close records: no day_closes table/RPC exists in the v2 data layer, so
// records persist in localStorage — the same pattern data.js uses for the
// demo journal (zyam-demo-journal) and demo accounts (zyam-demo-accounts).
// One record per business per day (re-closing the same day overwrites it).
const dayCloseKey = (businessId) => `zyam-day-closes-${businessId || 'demo'}`
function loadDayCloses(businessId) {
  try { return JSON.parse(localStorage.getItem(dayCloseKey(businessId)) || '[]') } catch { return [] }
}
function saveDayCloses(businessId, list) {
  try { localStorage.setItem(dayCloseKey(businessId), JSON.stringify(list)) } catch { /* ignore */ }
}

export default function Settings({ business }) {
  const { lang, setLanguage } = useLanguage()
  const { theme, setTheme } = useTheme(business)
  const [pinOpen, setPinOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState(() => ({
    name: business?.name || '',
    phone: business?.phone || '',
    whatsapp: business?.whatsapp || '',
    email: business?.email || '',
    address: business?.address || '',
    ntn_strn: business?.ntn_strn || '',
    receipt_footer: business?.branding?.receipt_footer || '',
    invoice_prefix: business?.branding?.invoice_prefix || 'INV-',
    currency: business?.branding?.currency || 'Rs',
    tax_rate: Math.round((business?.branding?.tax_rate ?? 0.05) * 100),
    tax_off: (business?.branding?.tax_rate ?? 0.05) === 0,
    printer_enabled: business?.settings?.printer?.enabled !== false,
    printer_size: business?.settings?.printer?.size || '80mm',
    printer_connection: business?.settings?.printer?.connection || 'usb',
    accent_color: business?.branding?.accent_color || '#C6F135',
    font_family: business?.branding?.font_family || 'manrope',
    show_tax: business?.branding?.show_tax !== false,
    // Restaurant POS system (master list): 'one' Phoenix-style, 'two' BizPOS-style.
    restaurant_system: business?.restaurant_system === 'two' ? 'two' : 'one',
    features: { ...(business?.settings?.features || {}) },
    jazzcash_enabled: business?.settings?.payments?.jazzcash?.enabled ?? false,
    jazzcash_number: business?.settings?.payments?.jazzcash?.account_number || '',
    jazzcash_title: business?.settings?.payments?.jazzcash?.account_title || '',
    easypaisa_enabled: business?.settings?.payments?.easypaisa?.enabled ?? false,
    easypaisa_number: business?.settings?.payments?.easypaisa?.account_number || '',
    easypaisa_title: business?.settings?.payments?.easypaisa?.account_title || '',
  }))
  const [dayClose, setDayClose] = useState({ orders: false, tills: false, cards: false, summary: false })
  const [closing, setClosing] = useState(false)
  const [closedRecord, setClosedRecord] = useState(() => {
    const list = loadDayCloses(business?.id)
    return list.find((r) => r.date === localToday()) || null
  })
  const [pastCloses, setPastCloses] = useState(() => loadDayCloses(business?.id))
  const pinBlocked = usePinBlocked()
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))
  const setFeature = (flag, v) => setForm((f) => ({ ...f, features: { ...f.features, [flag]: v } }))

  if (pinBlocked) return <PinBlocked message={t('settings.pinBlocked')} />

  const save = async () => {
    setSaving(true)
    try {
      if (isDemo()) {
        const b = getDemoBusiness()
        b.name = form.name; b.phone = form.phone; b.whatsapp = form.whatsapp; b.address = form.address
        b.restaurant_system = form.restaurant_system
        b.branding = { ...b.branding, tax_rate: form.tax_off ? 0 : Math.min(40, Math.max(0, form.tax_rate)) / 100, receipt_footer: form.receipt_footer, invoice_prefix: form.invoice_prefix, currency: form.currency, accent_color: form.accent_color, font_family: form.font_family, show_tax: form.show_tax }
        b.settings = { ...b.settings, features: form.features, printer: { enabled: form.printer_enabled, size: form.printer_size, connection: form.printer_connection }, payments: { jazzcash: { enabled: form.jazzcash_enabled, account_number: form.jazzcash_number, account_title: form.jazzcash_title }, easypaisa: { enabled: form.easypaisa_enabled, account_number: form.easypaisa_number, account_title: form.easypaisa_title } } }
        try { sessionStorage.setItem('zyam_demo_business', JSON.stringify(b)) } catch { /* ignore */ }
        document.documentElement.style.setProperty('--lime', form.accent_color)
        document.documentElement.style.setProperty('--lime-hover', form.accent_color)
        applyPosFont(form.font_family)
        pushToast(t('common.saved'))
        return
      }
      const taxRate = form.tax_off ? 0 : Math.min(40, Math.max(0, form.tax_rate)) / 100
      const { error } = await supabase.from('businesses').update({
        name: form.name, phone: form.phone, whatsapp: form.whatsapp, email: form.email,
        address: form.address, ntn_strn: form.ntn_strn, restaurant_system: form.restaurant_system,
        branding: { ...(business.branding || {}), tax_rate: taxRate, receipt_footer: form.receipt_footer, invoice_prefix: form.invoice_prefix, currency: form.currency, accent_color: form.accent_color, font_family: form.font_family, show_tax: form.show_tax },
        settings: {
          ...(business.settings || {}), features: form.features,
          printer: { enabled: form.printer_enabled, size: form.printer_size, connection: form.printer_connection },
          payments: {
            jazzcash: { enabled: form.jazzcash_enabled, account_number: form.jazzcash_number, account_title: form.jazzcash_title },
            easypaisa: { enabled: form.easypaisa_enabled, account_number: form.easypaisa_number, account_title: form.easypaisa_title },
          },
        },
      }).eq('id', business.id)
      if (error) throw error
      applyPosFont(form.font_family)
      pushToast(t('common.saved'))
    } catch (e) { pushToast(e.message || t('errors.tryAgain')) } finally { setSaving(false) }
  }

  const allClosed = dayClose.orders && dayClose.tills && dayClose.cards && dayClose.summary

  // Real day close: totals come from today's paid orders (same listOrders the
  // Orders page uses), the record is persisted per business per day, and the
  // summary below shows the recorded numbers — no toast-only close.
  // NOTE: the v2 data layer has no activity-log collection/table to write a
  // separate log entry to (only the Phoenix store has one, and it belongs to
  // a different store), so the persisted close record itself is the log and
  // is listed under "Previous closes" below.
  const closeDay = async () => {
    if (!allClosed || closing) return
    setClosing(true)
    try {
      const today = localToday()
      const orders = await listOrders(business.id, 500)
      const paidToday = (orders || []).filter((o) => o.status === 'paid' && String(o.created_at).slice(0, 10) === today)
      const methodTotal = (m) => paidToday.filter((o) => (o.payment_method || 'cash') === m).reduce((s, o) => s + (o.total || 0), 0)
      const cash = methodTotal('cash')
      const card = methodTotal('card')
      const totalSales = paidToday.reduce((s, o) => s + (o.total || 0), 0)
      const record = {
        id: `dc-${today}`, businessId: business.id, date: today,
        orders: paidToday.length, totalSales,
        cash, card, other: totalSales - cash - card,
        discounts: paidToday.reduce((s, o) => s + (o.discount || 0), 0),
        tax: paidToday.reduce((s, o) => s + (o.tax || 0), 0),
        // No opening float is recorded anywhere, so the expected drawer is
        // the day's cash sales. Counted cash is not entered here.
        expectedDrawer: cash,
        closedBy: 'Owner', closedAt: new Date().toISOString(),
      }
      const next = [record, ...loadDayCloses(business.id).filter((r) => r.date !== today)]
      saveDayCloses(business.id, next)
      setClosedRecord(record)
      setPastCloses(next)
      pushToast(t('settings.closeDayDone'), { success: true })
    } catch (e) { pushToast(e.message || t('errors.tryAgain')) } finally { setClosing(false) }
  }
  return (
    <div>
      <PageHeader title={t('settings.title')} description={business?.name}
        action={<Button loading={saving} onClick={save} icon={<Icon.check size={16} />}>{t('common.save')}</Button>} />
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-line bg-card p-5">
          <h2 className="mb-4 font-semibold">{t('settings.profile')}</h2>
          <div className="space-y-3">
            <Field label={`${t('auth.businessName')} *`}><TextInput value={form.name} onChange={(e) => set('name', e.target.value)} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t('common.phone')}><TextInput value={form.phone} onChange={(e) => set('phone', e.target.value)} inputMode="tel" /></Field>
              <Field label={t('settings.whatsappNo')}><TextInput value={form.whatsapp} onChange={(e) => set('whatsapp', e.target.value)} inputMode="tel" /></Field>
              <Field label={t('common.email')}><TextInput type="email" value={form.email} onChange={(e) => set('email', e.target.value)} /></Field>
              <Field label={t('settings.ntn')}><TextInput value={form.ntn_strn} onChange={(e) => set('ntn_strn', e.target.value)} /></Field>
            </div>
            <Field label={t('common.address')}><TextInput value={form.address} onChange={(e) => set('address', e.target.value)} /></Field>
          </div>
        </section>
        <section className="rounded-2xl border border-line bg-card p-5">
          <h2 className="mb-4 font-semibold">{t('settings.branding')}</h2>
          <div className="space-y-3">
            <Field label={t('settings.receiptFooter')}><TextInput value={form.receipt_footer} onChange={(e) => set('receipt_footer', e.target.value)} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t('settings.invoicePrefix')}><TextInput value={form.invoice_prefix} onChange={(e) => set('invoice_prefix', e.target.value)} /></Field>
              <Field label={t('settings.currency')}><TextInput value={form.currency} onChange={(e) => set('currency', e.target.value)} /></Field>
            </div>
            <Field label={t('settings.gstRate')} hint={t('settings.gstNote')}>
              <div className="flex flex-wrap items-center gap-2">
                <TextInput type="number" min="0" max="40" value={form.tax_off ? 0 : form.tax_rate} disabled={form.tax_off}
                  onChange={(e) => set('tax_rate', Math.min(40, Math.max(0, Number(e.target.value) || 0)))} className="w-24" />
                <span className="text-ink2">%</span>
                <button type="button" onClick={() => { set('tax_off', false); set('tax_rate', 5) }} className="h-9 shrink-0 cursor-pointer rounded-lg bg-elevated px-3 text-[13px] font-semibold whitespace-nowrap">Restore 5%</button>
                <label className="flex shrink-0 items-center gap-2 text-[14px] whitespace-nowrap text-ink2">
                  <Toggle checked={form.tax_off} label="Tax off" onChange={(v) => set('tax_off', v)} /> {t('settings.taxOff')}
                </label>
              </div>
            </Field>
            <Field label={t('settings.accentColor')}>
              <div className="flex flex-wrap gap-2">
                {['#C6F135', '#22C55E', '#38BDF8', '#F59E0B', '#F472B6'].map((c) => (
                  <button key={c} type="button" aria-label={`Accent ${c}`} onClick={() => set('accent_color', c)}
                    className={`pressable h-9 w-9 cursor-pointer rounded-full border-2 ${form.accent_color === c ? 'border-ink scale-110' : 'border-line'}`}
                    style={{ backgroundColor: c }} />
                ))}
              </div>
            </Field>
            <Field label={t('settings.fontChoice')} hint={t('settings.fontHint')}>
              <Select value={form.font_family} onChange={(e) => set('font_family', e.target.value)}>
                <option value="manrope">{t('settings.fontManrope')}</option>
                <option value="system">{t('settings.fontSystem')}</option>
                <option value="serif">{t('settings.fontSerif')}</option>
              </Select>
            </Field>
            <div className="flex items-center justify-between">
              <span className="text-[14px]">{t('settings.showTax')}</span>
              <Toggle checked={form.show_tax} label="Show tax on receipt" onChange={(v) => set('show_tax', v)} />
            </div>
            <p className="-mt-2 text-[12px] text-ink2">{t('settings.showTaxHint')}</p>
          </div>
        </section>
        <section className="rounded-2xl border border-line bg-card p-5">
          <h2 className="mb-4 font-semibold">{t('settings.printer')}</h2>
          {form.features.printer === false ? (
            <p className="rounded-xl bg-elevated p-3 text-[13px] text-ink2">{t('settings.printerOffNote')}</p>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between"><span className="text-[14px]">{t('settings.printerEnabled')}</span><Toggle checked={form.printer_enabled} label="Printer enabled" onChange={(v) => set('printer_enabled', v)} /></div>
              <Field label={t('settings.printerSize')}>
                <Select value={form.printer_size} onChange={(e) => set('printer_size', e.target.value)}>
                  <option value="80mm">80 mm</option>
                  <option value="58mm">58 mm</option>
                </Select>
              </Field>
              <Field label={t('settings.printerConnection')}>
                <Select value={form.printer_connection} onChange={(e) => set('printer_connection', e.target.value)}>
                  <option value="usb">USB</option>
                  <option value="bluetooth">Bluetooth</option>
                  <option value="network">Network / Wi-Fi</option>
                </Select>
              </Field>
            </div>
          )}
          <h2 className="mt-6 mb-4 font-semibold">{t('settings.language')} / {t('settings.theme')}</h2>
          {business?.mode === 'restaurant' && (
            <div className="mt-6">
              <Field label={t('auth.restaurantSystem')}>
                <Select value={form.restaurant_system} onChange={(e) => set('restaurant_system', e.target.value)}>
                  <option value="one">{t('auth.systemOne')} — {t('auth.systemOneB')}</option>
                  <option value="two">{t('auth.systemTwo')} — {t('auth.systemTwoB')}</option>
                </Select>
              </Field>
              <p className="mt-1 text-[13px] text-ink2">{t('settings.systemNote')}</p>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant={lang === 'en' ? 'primary' : 'secondary'} size="s" onClick={() => setLanguage('en')}>{t('settings.english')}</Button>
            <Button variant={lang === 'ur' ? 'primary' : 'secondary'} size="s" onClick={() => setLanguage('ur')}>{t('settings.urdu')}</Button>
            <Button variant={theme === 'dark' ? 'primary' : 'secondary'} size="s" onClick={(e) => wipeTheme('dark', e, setTheme)}>{t('settings.dark')}</Button>
            <Button variant={theme === 'light' ? 'primary' : 'secondary'} size="s" onClick={(e) => wipeTheme('light', e, setTheme)}>{t('settings.light')}</Button>
          </div>
          <h2 className="mt-6 mb-3 font-semibold">{t('settings.pinCard')}</h2>
          <Button variant="secondary" icon={<Icon.lock size={16} />} onClick={() => setPinOpen(true)}>{t('settings.setPin')}</Button>
        </section>
        <section className="rounded-2xl border border-line bg-card p-5">
          <h2 className="mb-4 font-semibold">{t('settings.payments')}</h2>
          <p className="mb-3 text-[13px] text-ink2">{t('settings.orderLink')}: <span className="mono text-ink">{window.location.origin}{window.location.pathname}#/order/{business?.slug}</span></p>
          {[
            ['jazzcash', t('settings.jazzcash'), form.jazzcash_enabled, 'jazzcash_enabled', form.jazzcash_number, 'jazzcash_number', form.jazzcash_title, 'jazzcash_title'],
            ['easypaisa', t('settings.easypaisa'), form.easypaisa_enabled, 'easypaisa_enabled', form.easypaisa_number, 'easypaisa_number', form.easypaisa_title, 'easypaisa_title'],
          ].map(([key, label, enabled, ek, number, nk, title, tk]) => (
            <div key={key} className="mb-4 rounded-xl border border-line p-3">
              <div className="flex items-center justify-between"><span className="font-semibold">{label}</span><Toggle checked={enabled} label={`${label} enabled`} onChange={(v) => set(ek, v)} /></div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <Field label={t('settings.accountNumber')}><TextInput value={number} onChange={(e) => set(nk, e.target.value)} /></Field>
                <Field label={t('settings.accountTitle')}><TextInput value={title} onChange={(e) => set(tk, e.target.value)} /></Field>
              </div>
            </div>
          ))}
        </section>
        <section className="rounded-2xl border border-line bg-card p-5 lg:col-span-2">
          <h2 className="mb-4 font-semibold">{t('settings.features')}</h2>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURE_FLAGS.map((flag) => (
              <div key={flag} className="flex items-center justify-between rounded-lg bg-elevated px-3 py-2.5">
                <span className="text-[14px] font-medium capitalize">{flag.replace(/_/g, ' ')}</span>
                <Toggle checked={form.features[flag] !== false} label={flag} onChange={(v) => setFeature(flag, v)} />
              </div>
            ))}
          </div>
        </section>
        {/* COA-MANUAL: Chart of Accounts — icon card + one big button. */}
        <section className="rounded-2xl border border-line bg-card p-5">
          <div className="flex items-center gap-4">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-lime/15 text-lime"><Icon.chart size={26} /></span>
            <div className="min-w-0 flex-1">
              <h2 className="text-[18px] font-semibold">{t('coa.title')}</h2>
              <p className="mt-0.5 text-[13px] text-ink2">{t('coa.openInSettings')}</p>
            </div>
            <a href="#/pos/settings/chart-of-accounts"
              className="pressable inline-flex h-12 shrink-0 items-center gap-2 rounded-xl bg-lime px-5 text-[15px] font-semibold text-limeink hover:bg-limehover">
              <Icon.chart size={18} /> {t('coa.openCoa')} <Icon.arrowRight size={16} />
            </a>
          </div>
        </section>
        <section className="rounded-2xl border border-line bg-card p-5 lg:col-span-2">
          <h2 className="mb-2 font-semibold">{t('settings.closeDay')}</h2>
          <p className="mb-4 text-[13px] text-ink2">{t('settings.closeDaySub')}</p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ['orders', t('settings.closeDayStep1')], ['tills', t('settings.closeDayStep2')], ['cards', t('settings.closeDayStep3')], ['summary', t('settings.closeDayStep4')],
            ].map(([key, label]) => (
              <button key={key} type="button" onClick={() => setDayClose((d) => ({ ...d, [key]: !d[key] }))}
                className={`pressable flex h-14 cursor-pointer items-center gap-2 rounded-xl border px-3 text-left text-[14px] font-semibold ${dayClose[key] ? 'border-lime bg-lime/10 text-limetext' : 'border-line bg-elevated text-ink'}`}>
                {dayClose[key] ? <Icon.check size={18} /> : <span className="flex h-5 w-5 items-center justify-center rounded-full border border-line text-[12px]">{key === 'orders' ? 1 : key === 'tills' ? 2 : key === 'cards' ? 3 : 4}</span>}
                {label}
              </button>
            ))}
          </div>
          <Button className="mt-4" disabled={!allClosed} loading={closing} onClick={closeDay}>{t('settings.closeDayBtn')}</Button>
          {!allClosed && <p className="mt-2 text-[13px] text-ink2">{t('settings.closeDayHint')}</p>}
          {closedRecord && (
            <div className="mt-4 rounded-xl border border-lime/40 bg-lime/10 p-4">
              <h3 className="font-semibold text-ink">{t('settings.closeDaySummaryTitle', { date: closedRecord.date })}</h3>
              <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  [t('settings.closeDayOrders'), String(closedRecord.orders)],
                  [t('settings.closeDayTotalSales'), formatMoney(closedRecord.totalSales)],
                  [t('settings.closeDayCash'), formatMoney(closedRecord.cash)],
                  [t('settings.closeDayCard'), formatMoney(closedRecord.card)],
                  [t('settings.closeDayOther'), formatMoney(closedRecord.other)],
                  [t('settings.closeDayDiscounts'), formatMoney(closedRecord.discounts)],
                  [t('settings.closeDayTax'), formatMoney(closedRecord.tax)],
                  [t('settings.closeDayDrawer'), formatMoney(closedRecord.expectedDrawer)],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-lg bg-card p-3">
                    <div className="text-[12px] text-ink2">{label}</div>
                    <div className="tabular mt-0.5 text-[16px] font-bold text-ink">{value}</div>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-[13px] text-ink2">
                {t('settings.closeDayClosedBy', { by: closedRecord.closedBy, at: new Date(closedRecord.closedAt).toLocaleString() })}
              </p>
              <p className="mt-1 text-[12px] text-ink2">{t('settings.closeDayDrawerNote')}</p>
            </div>
          )}
          {pastCloses.length > 0 && (
            <div className="mt-4">
              <h3 className="mb-2 text-[14px] font-semibold text-ink">{t('settings.closeDayPrevious')}</h3>
              <div className="space-y-1">
                {pastCloses.slice(0, 5).map((r) => (
                  <p key={r.id} className="text-[13px] text-ink2">
                    {r.date} · {t('settings.closeDayOrders')}: {r.orders} · {formatMoney(r.totalSales)} · {t('settings.closeDayCash')}: {formatMoney(r.cash)}
                  </p>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
      <PinSetupModal open={pinOpen} onClose={() => setPinOpen(false)} business={business} />
    </div>
  )
}

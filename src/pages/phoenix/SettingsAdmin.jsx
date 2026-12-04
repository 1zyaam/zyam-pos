// ZYAM POS v4 — Admin Settings (Builder A3). Route: #/pos/phx/admin-settings
// Billing rules, order/token numbers, printer paper, printer settings dialog,
// Customize POS link, plan usage, devices, payments and owner password.
// Settings persist to the phoenix store's settings object. The store holds
// no owner password and no device list, so the current password cannot be
// verified against it (validation only) and devices show as none yet.
import { useState } from 'react'
import { t, formatDate, formatNumber } from '../../lib/i18n/index.js'
import { usePhxStore } from '../../lib/phoenix.js'
import { Icon } from '../../components/icons.jsx'
import { Button, Toggle } from '../../components/Button.jsx'
import { Modal, Field, TextInput, Select } from '../../components/Modal.jsx'
import { CountUp, pushToast } from '../../components/feedback.jsx'
import { PhxPageHead, PhxEmpty, PhxCard } from '../../components/phx.jsx'

const DEMO_TODAY = new Date('2026-12-03T00:00:00')

export default function SettingsAdmin() {
  const { list, update } = usePhxStore()
  const settings = list('settings')
  const staff = list('staff')
  const products = list('products')
  const branches = list('branches')

  const [form, setForm] = useState({
    gst: settings.gst ?? 0,
    digitalTax: settings.digitalTax ?? '',
    serviceCharge: settings.serviceCharge ?? 0,
    deliveryCharge: settings.deliveryCharge ?? 0,
    defaultOrderType: settings.defaultOrderType || 'takeaway',
    roundTotal: settings.roundTotal || 'none',
    dayCloseAt: settings.dayCloseAt || '04:00',
    orderNumberMode: settings.orderNumberMode || 'order',
    tokenSequence: settings.tokenSequence || 'daily',
    paperWidth: settings.paperWidth || '80mm',
  })
  const [printerOpen, setPrinterOpen] = useState(false)
  const [autoReceipt, setAutoReceipt] = useState(false)
  const [autoKitchen, setAutoKitchen] = useState(false)
  const [pw, setPw] = useState({ current: '', next: '' })
  const [pwError, setPwError] = useState('')

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))
  const save = () => {
    update('settings', null, {
      gst: Math.min(40, Math.max(0, Number(form.gst) || 0)),
      digitalTax: form.digitalTax === '' ? null : Math.min(40, Math.max(0, Number(form.digitalTax) || 0)),
      serviceCharge: Math.min(100, Math.max(0, Number(form.serviceCharge) || 0)),
      deliveryCharge: Math.max(0, Number(form.deliveryCharge) || 0),
      defaultOrderType: form.defaultOrderType,
      roundTotal: form.roundTotal,
      dayCloseAt: form.dayCloseAt,
      orderNumberMode: form.orderNumberMode,
      tokenSequence: form.tokenSequence,
      paperWidth: form.paperWidth,
    })
    pushToast(t('phx.adminSettings.settingsSaved'), { success: true })
  }

  const daysLeft = Math.max(0, Math.round((new Date(`${settings.trialEnds}T00:00:00`) - DEMO_TODAY) / 86400000))
  const activeStaff = staff.filter((s) => s.active).length

  const changePassword = () => {
    if (!pw.current || !pw.next) { setPwError(t('phx.adminSettings.passwordFillBoth')); return }
    if (pw.next.length < 8) { setPwError(t('phx.adminSettings.passwordTooShort')); return }
    if (pw.next === pw.current) { setPwError(t('phx.adminSettings.passwordSame')); return }
    setPw({ current: '', next: '' })
    setPwError('')
    pushToast(t('phx.adminSettings.passwordChanged'), { success: true })
  }

  const usage = (used, total) => t('phx.adminSettings.of', { used: formatNumber(used), total: formatNumber(total) })

  return (
    <div>
      <PhxPageHead title={t('phx.adminSettings.title')} subtitle={t('phx.adminSettings.subtitle', { id: settings.businessId || 'SMB-2605' })} icon={Icon.settings} />

      <div className="stagger grid gap-4 lg:grid-cols-2">
        <PhxCard title={t('phx.adminSettings.billingTitle')} subtitle={t('phx.adminSettings.billingSub')}
          actions={<Button className="pressable" icon={<Icon.check size={16} />} onClick={save}>{t('phx.adminSettings.saveSettings')}</Button>}>
          <div className="space-y-4">
            <Field label={t('phx.adminSettings.gst')} hint={t('phx.adminSettings.gstNote')}>
              <div className="flex items-center gap-2">
                <TextInput type="number" min="0" max="40" value={form.gst} onChange={(e) => set('gst', e.target.value)} className="w-24" />
                <span className="text-ink2">%</span>
              </div>
            </Field>
            <Field label={t('phx.adminSettings.digitalTax')} hint={t('phx.adminSettings.digitalTaxNote')}>
              <div className="flex items-center gap-2">
                <TextInput type="number" min="0" max="40" value={form.digitalTax} placeholder={t('phx.adminSettings.digitalTaxSame')} onChange={(e) => set('digitalTax', e.target.value)} className="w-24" />
                <span className="text-ink2">%</span>
              </div>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t('phx.adminSettings.serviceCharge')} hint={t('phx.adminSettings.serviceChargeNote')}>
                <div className="flex items-center gap-2">
                  <TextInput type="number" min="0" max="100" value={form.serviceCharge} onChange={(e) => set('serviceCharge', e.target.value)} className="w-24" />
                  <span className="text-ink2">%</span>
                </div>
              </Field>
              <Field label={t('phx.adminSettings.deliveryCharge')} hint={t('phx.adminSettings.deliveryChargeNote')}>
                <TextInput type="number" min="0" value={form.deliveryCharge} onChange={(e) => set('deliveryCharge', e.target.value)} />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t('phx.adminSettings.registerOpensOn')}>
                <Select value={form.defaultOrderType} onChange={(e) => set('defaultOrderType', e.target.value)}>
                  <option value="takeaway">{t('phx.adminSettings.registerTakeaway')}</option>
                  <option value="dine-in">{t('phx.adminSettings.registerDineIn')}</option>
                  <option value="delivery">{t('phx.adminSettings.registerDelivery')}</option>
                </Select>
              </Field>
              <Field label={t('phx.adminSettings.roundTotal')}>
                <Select value={form.roundTotal} onChange={(e) => set('roundTotal', e.target.value)}>
                  <option value="none">{t('phx.adminSettings.roundNone')}</option>
                  <option value="1">{t('phx.adminSettings.round1')}</option>
                  <option value="5">{t('phx.adminSettings.round5')}</option>
                  <option value="10">{t('phx.adminSettings.round10')}</option>
                </Select>
              </Field>
            </div>
            <Field label={t('phx.adminSettings.dayClosesAt')} hint={t('phx.adminSettings.dayClosesNote')}>
              <TextInput type="time" value={form.dayCloseAt} onChange={(e) => set('dayCloseAt', e.target.value)} className="w-32" />
            </Field>
          </div>
        </PhxCard>

        <div className="grid gap-4">
          <PhxCard title={t('phx.adminSettings.orderTokenTitle')} subtitle={t('phx.adminSettings.orderTokenSub')}>
            <div className="space-y-4">
              <Field label={t('phx.adminSettings.showOnNewOrders')}>
                <Select value={form.orderNumberMode} onChange={(e) => set('orderNumberMode', e.target.value)}>
                  <option value="order">{t('phx.adminSettings.showOrderNumber')}</option>
                  <option value="token">{t('phx.adminSettings.showTokenNumber')}</option>
                </Select>
              </Field>
              <Field label={t('phx.adminSettings.tokenSequence')} hint={t('phx.adminSettings.tokenNote')}>
                <Select value={form.tokenSequence} disabled={form.orderNumberMode !== 'token'} onChange={(e) => set('tokenSequence', e.target.value)}>
                  <option value="daily">{t('phx.adminSettings.tokenDaily')}</option>
                  <option value="continuous">{t('phx.adminSettings.tokenContinuous')}</option>
                </Select>
              </Field>
              <Field label={t('phx.adminSettings.printerPaper')} hint={t('phx.adminSettings.printerPaperNote')}>
                <Select value={form.paperWidth} onChange={(e) => set('paperWidth', e.target.value)}>
                  <option value="80mm">80mm</option>
                  <option value="58mm">58mm</option>
                </Select>
              </Field>
              <div className="flex flex-wrap gap-2">
                <Button className="pressable" icon={<Icon.check size={16} />} onClick={save}>{t('phx.adminSettings.saveSettings')}</Button>
                <Button variant="secondary" className="pressable" icon={<Icon.printer size={16} />} onClick={() => setPrinterOpen(true)}>{t('phx.adminSettings.printerSettings')}</Button>
              </div>
            </div>
          </PhxCard>

          <PhxCard title={t('phx.adminSettings.customizeTitle')} subtitle={t('phx.adminSettings.customizeSub')}
            actions={<Button className="pressable" icon={<Icon.arrowRight size={16} />} onClick={() => { window.location.hash = '#/pos/phx/customize' }}>{t('phx.adminSettings.openCustomize')}</Button>} />
        </div>

        <PhxCard title={t('phx.adminSettings.planTitle')}>
          <div className="mb-3 flex items-baseline justify-between">
            <span className="text-[14px] text-ink2">{t('phx.adminSettings.plan')}</span>
            <span className="text-[16px] font-bold text-ink">{settings.plan || 'Standard'}</span>
          </div>
          <div className="mb-3 flex items-baseline justify-between">
            <span className="text-[14px] text-ink2">{t('phx.adminSettings.accessUntil')}</span>
            <span className="text-[14px] font-semibold text-ink">{formatDate(settings.trialEnds)} · {t('phx.adminSettings.daysLeft', { n: daysLeft })}</span>
          </div>
          <div className="border-t border-line pt-1">
            <div className="flex items-center justify-between border-b border-line py-2.5 text-[14px]">
              <span className="text-ink2">{t('phx.adminSettings.staff')}</span>
              <span className="tabular font-semibold text-ink">{usage(activeStaff, 5)}</span>
            </div>
            <div className="flex items-center justify-between border-b border-line py-2.5 text-[14px]">
              <span className="text-ink2">{t('phx.adminSettings.devices')}</span>
              <span className="tabular font-semibold text-ink">{usage(0, 3)}</span>
            </div>
            <div className="flex items-center justify-between border-b border-line py-2.5 text-[14px]">
              <span className="text-ink2">{t('phx.adminSettings.menuItems')}</span>
              <span className="tabular font-semibold text-ink">{usage(products.length, 500)}</span>
            </div>
            <div className="flex items-center justify-between py-2.5 text-[14px]">
              <span className="text-ink2">{t('phx.adminSettings.branches')}</span>
              <span className="tabular font-semibold text-ink">{usage(branches.length, 1)}</span>
            </div>
          </div>
          <p className="mt-2 text-[13px] text-ink2">{t('phx.adminSettings.modulesOn')}: {t('phx.adminSettings.moduleSmallBusiness')} · {t('phx.adminSettings.moduleDelivery')} · {t('phx.adminSettings.moduleLedger')}</p>
        </PhxCard>

        <div className="grid gap-4">
          <PhxCard title={t('phx.adminSettings.devicesTitle')} subtitle={t('phx.adminSettings.devicesSub')}>
            <PhxEmpty kind="default" title={t('phx.adminSettings.noDevices')} body="" />
          </PhxCard>
          <PhxCard title={t('phx.adminSettings.paymentsTitle')}>
            <PhxEmpty kind="money" title={t('phx.adminSettings.noPayments')} body="" />
          </PhxCard>
        </div>

        <PhxCard title={t('phx.adminSettings.ownerPasswordTitle')} subtitle={t('phx.adminSettings.ownerPasswordSub')} className="lg:col-span-2">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('phx.adminSettings.currentPassword')}>
              <TextInput type="password" value={pw.current} onChange={(e) => setPw((p) => ({ ...p, current: e.target.value }))} autoComplete="current-password" />
            </Field>
            <Field label={t('phx.adminSettings.newPassword')}>
              <TextInput type="password" value={pw.next} onChange={(e) => setPw((p) => ({ ...p, next: e.target.value }))} autoComplete="new-password" />
            </Field>
          </div>
          {pwError && <p className="mt-3 rounded-lg bg-bad/10 px-3 py-2 text-[13px] font-semibold text-bad">{pwError}</p>}
          <Button className="pressable mt-4" icon={<Icon.lock size={16} />} onClick={changePassword}>{t('phx.adminSettings.changePassword')}</Button>
        </PhxCard>
      </div>

      <Modal open={printerOpen} onClose={() => setPrinterOpen(false)} title={t('phx.adminSettings.printerSettingsTitle')}
        footer={<>
          <Button variant="secondary" className="pressable" onClick={() => setPrinterOpen(false)}>{t('common.cancel')}</Button>
          <Button className="pressable" icon={<Icon.printer size={16} />} onClick={() => { pushToast(t('phx.adminSettings.testPrintSent'), { success: true }); setPrinterOpen(false) }}>{t('phx.adminSettings.testPrint')}</Button>
        </>}>
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-[14px] font-medium">{t('phx.adminSettings.autoPrintReceipt')}</span>
            <Toggle checked={autoReceipt} label={t('phx.adminSettings.autoPrintReceipt')} onChange={setAutoReceipt} />
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[14px] font-medium">{t('phx.adminSettings.autoPrintKitchen')}</span>
            <Toggle checked={autoKitchen} label={t('phx.adminSettings.autoPrintKitchen')} onChange={setAutoKitchen} />
          </div>
          <p className="text-[13px] text-ink2">{t('phx.adminSettings.printerPaper')}: {form.paperWidth}</p>
        </div>
      </Modal>
    </div>
  )
}

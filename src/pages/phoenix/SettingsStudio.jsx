// ZYAM POS v4 — Studio: Settings. 2×2 cards (business / money / shop /
// counter), each with its own Save that persists to store.settings.
// Receipt & tax options links to the admin settings page.
import { useRef, useState } from 'react'
import { t } from '../../lib/i18n/index.js'
import { usePhxStore } from '../../lib/phoenix.js'
import { Icon } from '../../components/icons.jsx'
import { Button, Toggle } from '../../components/Button.jsx'
import { Field, TextInput, Select } from '../../components/Modal.jsx'
import { pushToast } from '../../components/feedback.jsx'
import { PhxPageHead, PhxCard } from '../../components/phx.jsx'

export default function SettingsStudio() {
  const { store, update } = usePhxStore()
  const s = store.settings
  const [biz, setBiz] = useState({ businessName: s.businessName, address: s.address, city: s.city, phone: s.phone, whatsapp: s.whatsapp, email: s.email })
  const [moneyF, setMoneyF] = useState({ currency: s.currency, salesTarget: s.salesTarget })
  const [shop, setShop] = useState({ shopName: s.shopName, webSlug: s.webSlug })
  const [counter, setCounter] = useState({ counterName: s.counterName, askPinAtCounter: s.askPinAtCounter, receiptPrinter: s.receiptPrinter })
  const save = (patch) => { update('settings', null, patch); pushToast(t('phx.settings.saved'), { success: true }) }
  const dirty = (a, b) => JSON.stringify(a) !== JSON.stringify(b)
  // Real logo upload (was a toast-only button): read the image, downscale to
  // max 256px so the stored data URL stays small, save to settings.logo.
  // The logo shows on the Counter receipt and in this card's preview.
  const logoRef = useRef(null)
  const [logoBusy, setLogoBusy] = useState(false)
  const onLogoFile = (e) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    if (!f.type.startsWith('image/')) { pushToast(t('phx.settings.logoInvalid')); return }
    setLogoBusy(true)
    const url = URL.createObjectURL(f)
    const img = new Image()
    img.onload = () => {
      const max = 256
      const scale = Math.min(1, max / Math.max(img.width, img.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(img.width * scale))
      canvas.height = Math.max(1, Math.round(img.height * scale))
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
      URL.revokeObjectURL(url)
      update('settings', null, { logo: canvas.toDataURL('image/png') })
      setLogoBusy(false)
      pushToast(t('phx.settings.saved'), { success: true })
    }
    img.onerror = () => { URL.revokeObjectURL(url); setLogoBusy(false); pushToast(t('phx.settings.logoInvalid')) }
    img.src = url
  }

  return (
    <div>
      <PhxPageHead title={t('phx.nav.settings')} subtitle={t('phx.settings.subtitle')} icon={Icon.settings}
        actions={<Button variant="secondary" icon={<Icon.arrowRight size={16} />} onClick={() => { window.location.hash = '#/pos/phx/admin-settings' }}>{t('phx.settings.receiptTax')}</Button>} />
      <div className="stagger grid gap-4 lg:grid-cols-2">
        <PhxCard title={t('phx.settings.businessCard')}>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2"><Field label={t('phx.settings.businessName')}><TextInput value={biz.businessName} onChange={(e) => setBiz({ ...biz, businessName: e.target.value })} /></Field></div>
            <div className="sm:col-span-2"><Field label={t('phx.settings.address')}><TextInput value={biz.address} onChange={(e) => setBiz({ ...biz, address: e.target.value })} /></Field></div>
            <Field label={t('phx.settings.city')}><TextInput value={biz.city} onChange={(e) => setBiz({ ...biz, city: e.target.value })} /></Field>
            <Field label={t('phx.settings.phone')}><TextInput value={biz.phone} onChange={(e) => setBiz({ ...biz, phone: e.target.value })} /></Field>
            <Field label={t('phx.settings.whatsapp')}><TextInput value={biz.whatsapp} onChange={(e) => setBiz({ ...biz, whatsapp: e.target.value })} /></Field>
            <Field label={t('phx.settings.email')}><TextInput value={biz.email} onChange={(e) => setBiz({ ...biz, email: e.target.value })} /></Field>
          </div>
          <Button className="mt-4" disabled={!dirty(biz, { businessName: s.businessName, address: s.address, city: s.city, phone: s.phone, whatsapp: s.whatsapp, email: s.email })} onClick={() => save(biz)}>{t('phx.settings.saveChanges')}</Button>
        </PhxCard>
        <PhxCard title={t('phx.settings.moneyCard')}>
          <div className="space-y-3">
            <Field label={t('phx.settings.currency')}>
              <Select value={moneyF.currency} onChange={(e) => setMoneyF({ ...moneyF, currency: e.target.value })}>
                <option value="PKR">PKR</option>
              </Select>
            </Field>
            <Field label={t('phx.settings.salesTarget')} hint={t('phx.settings.targetNote')}>
              <TextInput type="number" min={0} value={moneyF.salesTarget} onChange={(e) => setMoneyF({ ...moneyF, salesTarget: Number(e.target.value) || 0 })} />
            </Field>
            <p className="rounded-xl bg-elevated p-3 text-[13px] text-ink2">{t('phx.settings.stockNote')}</p>
          </div>
          <Button className="mt-4" disabled={!dirty(moneyF, { currency: s.currency, salesTarget: s.salesTarget })} onClick={() => save(moneyF)}>{t('phx.settings.saveChanges')}</Button>
        </PhxCard>
        <PhxCard title={t('phx.settings.shopCard')}>
          <div className="space-y-3">
            <Field label={t('phx.settings.shopName')}><TextInput value={shop.shopName} onChange={(e) => setShop({ ...shop, shopName: e.target.value })} /></Field>
            <Field label={t('phx.settings.logo')}>
              <div className="flex flex-wrap items-center gap-3">
                {s.logo && <img src={s.logo} alt="" className="h-12 max-w-[160px] rounded-lg border border-line bg-card object-contain p-1" />}
                <input ref={logoRef} type="file" accept="image/*" className="hidden" aria-label={t('phx.settings.uploadLogo')} onChange={onLogoFile} />
                <Button variant="secondary" icon={<Icon.download size={15} />} loading={logoBusy} onClick={() => logoRef.current?.click()}>{t('phx.settings.uploadLogo')}</Button>
                {s.logo && <Button variant="ghost" size="s" onClick={() => { update('settings', null, { logo: '' }); pushToast(t('phx.settings.saved'), { success: true }) }}>{t('phx.settings.logoRemove')}</Button>}
              </div>
            </Field>
            <Field label={t('phx.settings.webAddress')}>
              <div className="flex items-center gap-1">
                <TextInput value={shop.webSlug} onChange={(e) => setShop({ ...shop, webSlug: e.target.value.replace(/\s+/g, '-') })} />
                <span className="shrink-0 text-[13px] text-ink2">/zyampos.pk</span>
              </div>
            </Field>
          </div>
          <Button className="mt-4" disabled={!dirty(shop, { shopName: s.shopName, webSlug: s.webSlug })} onClick={() => save(shop)}>{t('phx.settings.saveChanges')}</Button>
        </PhxCard>
        <PhxCard title={t('phx.settings.counterCard')}>
          <div className="space-y-3">
            <Field label={t('phx.settings.counterName')}><TextInput value={counter.counterName} onChange={(e) => setCounter({ ...counter, counterName: e.target.value })} /></Field>
            <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-elevated p-3">
              <div><p className="text-[14px] font-medium text-ink">{t('phx.settings.askPin')}</p><p className="text-[12px] text-ink2">{t('phx.settings.askPinHint')}</p></div>
              <Toggle checked={counter.askPinAtCounter} onChange={(v) => setCounter({ ...counter, askPinAtCounter: v })} label={t('phx.settings.askPin')} />
            </div>
            <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-elevated p-3">
              <div><p className="text-[14px] font-medium text-ink">{t('phx.settings.receiptPrinter')}</p><p className="text-[12px] text-ink2">{t('phx.settings.printerHint')}</p></div>
              <Toggle checked={counter.receiptPrinter} onChange={(v) => setCounter({ ...counter, receiptPrinter: v })} label={t('phx.settings.receiptPrinter')} />
            </div>
          </div>
          <Button className="mt-4" disabled={!dirty(counter, { counterName: s.counterName, askPinAtCounter: s.askPinAtCounter, receiptPrinter: s.receiptPrinter })} onClick={() => save(counter)}>{t('phx.settings.saveChanges')}</Button>
        </PhxCard>
      </div>
    </div>
  )
}

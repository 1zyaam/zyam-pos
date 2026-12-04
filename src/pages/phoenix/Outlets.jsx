// ZYAM POS v4 — Studio: Outlets. List + add-outlet dialog with commission
// earnings hint. All from the store.
import { useState } from 'react'
import { t, formatMoney } from '../../lib/i18n/index.js'
import { usePhxStore } from '../../lib/phoenix.js'
import { Icon } from '../../components/icons.jsx'
import { Button } from '../../components/Button.jsx'
import { Modal, Field, TextInput, Select } from '../../components/Modal.jsx'
import { pushToast } from '../../components/feedback.jsx'
import { PhxPageHead, PhxCard, PhxEmpty } from '../../components/phx.jsx'
import { useForm, money } from './studio-shared.jsx'

export default function Outlets() {
  const { store, add } = usePhxStore()
  const [open, setOpen] = useState(false)
  const form = useForm({ name: '', type: 'Café', whatsapp: '', commission: 20 })
  const save = () => {
    if (!form.form.name.trim()) { pushToast(t('phx.studio.fillRequired')); return }
    add('outlets', { name: form.form.name.trim(), type: form.form.type, whatsapp: form.form.whatsapp.trim(), commission: Number(form.form.commission) || 0, settled: 0 })
    form.reset(); setOpen(false)
    pushToast(t('phx.outlets.added'), { success: true })
  }
  return (
    <div>
      <PhxPageHead title={t('phx.nav.outlets')} subtitle={t('phx.outlets.subtitle')} icon={Icon.grid}
        actions={<Button icon={<Icon.plus size={16} />} onClick={() => setOpen(true)}>{t('phx.outlets.addOutlet')}</Button>} />
      {store.outlets.length ? (
        <div className="stagger grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {store.outlets.map((o) => (
            <PhxCard key={o.id} title={o.name} subtitle={`${o.type} · ${o.whatsapp || '—'}`}>
              <div className="flex items-center justify-between text-[14px]">
                <span className="flex items-center gap-2 text-ink2"><Icon.tag size={15} className="text-lime" />{t('phx.outlets.commission')}: <b className="text-ink">{o.commission}%</b></span>
                <span className="tabular font-bold text-ink">{money(o.settled || 0)}</span>
              </div>
              <p className="mt-2 text-[12px] text-ink2">{t('phx.outlets.earned')}: {formatMoney((o.commission || 0))} {t('phx.outlets.commissionHint')}</p>
            </PhxCard>
          ))}
        </div>
      ) : (
        <PhxEmpty kind="customers" title={t('phx.outlets.noOutlets')} body={t('phx.outlets.noOutletsBody')}
          ctaLabel={t('phx.outlets.addOutlet')} onCta={() => setOpen(true)} />
      )}
      <Modal open={open} onClose={() => setOpen(false)} title={t('phx.outlets.addOutlet')}
        footer={<>
          <Button variant="secondary" onClick={() => setOpen(false)}>{t('phx.studio.back')}</Button>
          <Button onClick={save}>{t('phx.outlets.saveOutlet')}</Button>
        </>}>
        <div className="space-y-3">
          <Field label={t('phx.outlets.name')}><TextInput placeholder={t('phx.outlets.namePh')} value={form.form.name} onChange={(e) => form.set('name', e.target.value)} /></Field>
          <Field label={t('phx.outlets.type')}>
            <Select value={form.form.type} onChange={(e) => form.set('type', e.target.value)}>
              {[t('phx.outlets.typeCafe'), t('phx.outlets.typeShop'), t('phx.outlets.typeRestaurant'), t('phx.outlets.typeSalePoint'), t('phx.outlets.typeCounter')].map((x) => <option key={x} value={x}>{x}</option>)}
            </Select>
          </Field>
          <Field label={t('phx.outlets.whatsapp')}><TextInput placeholder={t('phx.outlets.whatsappPh')} value={form.form.whatsapp} onChange={(e) => form.set('whatsapp', e.target.value)} /></Field>
          <Field label={t('phx.outlets.commission')} hint={`${formatMoney(Number(form.form.commission) || 0)} ${t('phx.outlets.commissionHint')}`}>
            <TextInput type="number" min={0} max={100} value={form.form.commission} onChange={(e) => form.set('commission', Number(e.target.value) || 0)} />
          </Field>
        </div>
      </Modal>
    </div>
  )
}

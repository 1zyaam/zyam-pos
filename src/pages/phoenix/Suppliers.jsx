// ZYAM POS v4 — Studio: Suppliers. Total owed, add-supplier dialog, list
// with owed amounts, record-purchase link to Materials.
import { useState } from 'react'
import { t } from '../../lib/i18n/index.js'
import { usePhxStore } from '../../lib/phoenix.js'
import { Icon } from '../../components/icons.jsx'
import { Button } from '../../components/Button.jsx'
import { Modal, Field, TextInput } from '../../components/Modal.jsx'
import { pushToast } from '../../components/feedback.jsx'
import { PhxPageHead, PhxCard, PhxEmpty } from '../../components/phx.jsx'
import { useForm, money } from './studio-shared.jsx'

export default function Suppliers() {
  const { store, add } = usePhxStore()
  const [open, setOpen] = useState(false)
  const form = useForm({ name: '', phone: '' })
  const totalOwed = store.suppliers.reduce((s, x) => s + (x.balance || 0), 0)
  const save = () => {
    if (!form.form.name.trim()) { pushToast(t('phx.studio.fillRequired')); return }
    add('suppliers', { name: form.form.name.trim(), phone: form.form.phone.trim(), balance: 0 })
    form.reset(); setOpen(false)
    pushToast(t('phx.suppliers.added'), { success: true })
  }
  return (
    <div>
      <PhxPageHead title={t('phx.nav.suppliers')} subtitle={t('phx.suppliers.subtitle')} icon={Icon.box}
        actions={<>
          <Button variant="secondary" icon={<Icon.arrowRight size={16} />} onClick={() => { window.location.hash = '#/pos/phx/materials' }}>{t('phx.suppliers.recordPurchase')}</Button>
          <Button icon={<Icon.plus size={16} />} onClick={() => setOpen(true)}>{t('phx.suppliers.addSupplier')}</Button>
        </>} />
      <div className="mb-5 rounded-2xl border border-line bg-card p-5">
        <p className="text-[15px] text-ink2">{t('phx.suppliers.oweTotal', { amount: money(totalOwed) })}</p>
      </div>
      {store.suppliers.length ? (
        <div className="stagger grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {store.suppliers.map((s) => (
            <PhxCard key={s.id} title={s.name} subtitle={s.phone || '—'}>
              <div className="flex items-center justify-between text-[14px]">
                <span className="flex items-center gap-2 text-ink2"><Icon.wallet size={15} className="text-lime" />{t('phx.suppliers.owed')}</span>
                <span className={`tabular font-bold ${(s.balance || 0) > 0 ? 'text-warn' : 'text-ok'}`}>
                  {(s.balance || 0) > 0 ? money(s.balance) : t('phx.suppliers.noBalance')}
                </span>
              </div>
              <Button variant="secondary" size="s" className="mt-3" icon={<Icon.cart size={14} />} onClick={() => { window.location.hash = '#/pos/phx/materials' }}>{t('phx.suppliers.recordPurchase')}</Button>
            </PhxCard>
          ))}
        </div>
      ) : (
        <PhxEmpty kind="stock" title={t('phx.suppliers.noSuppliers')} body={t('phx.suppliers.noSuppliersBody')}
          ctaLabel={t('phx.suppliers.addSupplier')} onCta={() => setOpen(true)} />
      )}
      <Modal open={open} onClose={() => setOpen(false)} title={t('phx.suppliers.addSupplier')}
        footer={<>
          <Button variant="secondary" onClick={() => setOpen(false)}>{t('phx.studio.cancel')}</Button>
          <Button onClick={save}>{t('phx.suppliers.saveSupplier')}</Button>
        </>}>
        <div className="space-y-3">
          <Field label={t('phx.suppliers.name')}><TextInput placeholder={t('phx.suppliers.namePh')} value={form.form.name} onChange={(e) => form.set('name', e.target.value)} /></Field>
          <Field label={t('phx.suppliers.phone')}><TextInput placeholder={t('phx.suppliers.phonePh')} value={form.form.phone} onChange={(e) => form.set('phone', e.target.value)} /></Field>
        </div>
      </Modal>
    </div>
  )
}

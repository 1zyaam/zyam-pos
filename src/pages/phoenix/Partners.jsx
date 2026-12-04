// ZYAM POS v4 — Studio: Partners. Stats row + search + add-partner dialog
// + list with orders given / still to pay. All from the store.
import { useMemo, useState } from 'react'
import { t } from '../../lib/i18n/index.js'
import { usePhxStore } from '../../lib/phoenix.js'
import { Icon } from '../../components/icons.jsx'
import { Button } from '../../components/Button.jsx'
import { Modal, Field, TextInput } from '../../components/Modal.jsx'
import { pushToast } from '../../components/feedback.jsx'
import { PhxPageHead, PhxCard, PhxEmpty, PhxKpiRow } from '../../components/phx.jsx'
import { useForm, money } from './studio-shared.jsx'

export default function Partners() {
  const { store, add } = usePhxStore()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const form = useForm({ name: '', whatsapp: '', best: '' })
  const filtered = useMemo(() => store.partners.filter((p) =>
    (p.name + ' ' + (p.best || '')).toLowerCase().includes(query.toLowerCase())), [store.partners, query])
  const save = () => {
    if (!form.form.name.trim()) { pushToast(t('phx.studio.fillRequired')); return }
    add('partners', { name: form.form.name.trim(), whatsapp: form.form.whatsapp.trim(), best: form.form.best.trim(), ordersGiven: 0, stillToPay: 0 })
    form.reset(); setOpen(false)
    pushToast(t('phx.partners.added'), { success: true })
  }
  return (
    <div>
      <PhxPageHead title={t('phx.nav.partners')} subtitle={t('phx.partners.subtitle')} icon={Icon.users}
        actions={<Button icon={<Icon.plus size={16} />} onClick={() => setOpen(true)}>{t('phx.partners.addPartner')}</Button>} />
      <PhxKpiRow stats={[
        { label: t('phx.partners.statPartners'), value: store.partners.length, icon: <Icon.users size={18} /> },
        { label: t('phx.partners.statOrders'), value: store.partners.reduce((s, p) => s + (p.ordersGiven || 0), 0), icon: <Icon.receipt size={18} /> },
        { label: t('phx.partners.statToPay'), value: store.partners.reduce((s, p) => s + (p.stillToPay || 0), 0), money: true, icon: <Icon.wallet size={18} /> },
      ]} />
      <div className="relative mb-4 max-w-md">
        <span className="absolute top-1/2 left-3 -translate-y-1/2 text-ink2"><Icon.search size={16} /></span>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('phx.partners.search')}
          className="h-11 w-full rounded-lg border border-line bg-card pr-3 pl-9 text-[15px] text-ink placeholder:text-ink3" />
      </div>
      {filtered.length ? (
        <div className="stagger grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((p) => (
            <PhxCard key={p.id} title={p.name} subtitle={`${p.best || ''} · ${p.whatsapp || '—'}`}>
              <div className="flex items-center justify-between text-[14px]">
                <span className="text-ink2">{t('phx.partners.ordersGiven')}: <b className="tabular text-ink">{p.ordersGiven || 0}</b></span>
                <span className="text-ink2">{t('phx.partners.stillToPay')}: <b className="tabular text-ink">{money(p.stillToPay || 0)}</b></span>
              </div>
              <Button variant="secondary" size="s" className="mt-3" icon={<Icon.plus size={14} />} onClick={() => { window.location.hash = '#/pos/phx/orders/new' }}>{t('phx.studio.newOrder')}</Button>
            </PhxCard>
          ))}
        </div>
      ) : (
        <PhxEmpty kind="customers" title={store.partners.length ? t('phx.studio.noResults') : t('phx.partners.noPartners')}
          body={store.partners.length ? '' : t('phx.partners.noPartnersBody')}
          ctaLabel={t('phx.partners.addPartner')} onCta={() => setOpen(true)} />
      )}
      <Modal open={open} onClose={() => setOpen(false)} title={t('phx.partners.addPartner')}
        footer={<>
          <Button variant="secondary" onClick={() => setOpen(false)}>{t('phx.studio.back')}</Button>
          <Button onClick={save}>{t('phx.partners.savePartner')}</Button>
        </>}>
        <div className="space-y-3">
          <Field label={t('phx.partners.name')}><TextInput placeholder={t('phx.partners.namePh')} value={form.form.name} onChange={(e) => form.set('name', e.target.value)} /></Field>
          <Field label={t('phx.partners.whatsapp')}><TextInput placeholder={t('phx.partners.whatsappPh')} value={form.form.whatsapp} onChange={(e) => form.set('whatsapp', e.target.value)} /></Field>
          <Field label={t('phx.partners.speciality')}><TextInput placeholder={t('phx.partners.specialityPh')} value={form.form.best} onChange={(e) => form.set('best', e.target.value)} /></Field>
        </div>
      </Modal>
    </div>
  )
}

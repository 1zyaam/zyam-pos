// ZYAM POS v4 — Your website (Admin / Sell). Page setup, own domain,
// what you get, and the set-it-up request form. Store-only, offline-first.
import { useState } from 'react'
import { t } from '../../lib/i18n/index.js'
import { usePhxStore } from '../../lib/phoenix.js'
import { Icon } from '../../components/icons.jsx'
import { Button, Toggle } from '../../components/Button.jsx'
import { Field, TextInput, Select } from '../../components/Modal.jsx'
import { pushToast } from '../../components/feedback.jsx'
import { PhxPageHead, PhxCard } from '../../components/phx.jsx'

const GET_ITEMS = [
  { icon: Icon.menu, key: 'getMenu' },
  { icon: Icon.receipt, key: 'getOrders' },
  { icon: Icon.box, key: 'getPickup' },
  { icon: Icon.wallet, key: 'getNoCommission' },
  { icon: Icon.grid, key: 'getQr' },
]

export default function Website() {
  const { list, update } = usePhxStore()
  const website = list('website')
  const products = list('products')
  const settings = list('settings')
  const [form, setForm] = useState(() => ({
    enabled: website.enabled, slug: website.slug || settings.webSlug || '',
    deliveryOrders: website.deliveryOrders !== false, pickupOrders: website.pickupOrders !== false,
    minDeliveryOrder: website.minDeliveryOrder ?? 0, cookingTimeMin: website.cookingTimeMin ?? 35,
    orderFrom: website.orderFrom || '', orderUntil: website.orderUntil || '',
    deliveryAreas: website.deliveryAreas || '', tagline: website.tagline || '',
    featuredDish: website.featuredDish || 'automatic', about: website.about || '', notice: website.notice || '',
  }))
  const [domain, setDomain] = useState(website.domain || '')
  const [req, setReq] = useState(() => ({
    areas: website.setupRequest?.areas || '', phone: website.setupRequest?.phone || '+92 310 8184225',
    note: website.setupRequest?.note || '',
  }))
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))
  const setR = (k, v) => setReq((r) => ({ ...r, [k]: v }))

  const save = () => {
    update('website', null, {
      ...form, minDeliveryOrder: Number(form.minDeliveryOrder) || 0,
      cookingTimeMin: Number(form.cookingTimeMin) || 0,
    })
    pushToast(t('phx.website.saved'), { success: true })
  }

  const connectDomain = () => {
    update('website', null, { domain: domain.trim() })
    pushToast(t('phx.website.saved'), { success: true })
  }

  const sendRequest = () => {
    update('website', null, { setupRequest: { ...req, date: '2026-12-03' } })
    pushToast(t('phx.website.requestSent'), { success: true })
  }

  const published = form.enabled
  const pageUrl = `${form.slug || 'your-page'}.zyampos.pk`
  const request = website.setupRequest

  return (
    <div>
      <PhxPageHead title={t('phx.website.title')} subtitle={t('phx.website.subtitle')} icon={Icon.globe}
        actions={published ? (
          <Button variant="secondary" icon={<Icon.arrowUpRight size={16} />} onClick={() => window.open(`https://${pageUrl}`, '_blank', 'noopener')}>
            {t('phx.website.visitPage')}
          </Button>
        ) : undefined} />
      <div className="stagger grid items-start gap-4 lg:grid-cols-5">
        <PhxCard title={t('phx.website.setupTitle')} subtitle={t('phx.website.setupSub')} className="lg:col-span-3">
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-xl bg-elevated px-3 py-2.5">
              <span className="flex items-center gap-2 text-[14px] font-medium">
                <Icon.globe size={16} />{t('phx.website.websiteOn')}
                <span className={`text-[12px] font-semibold ${published ? 'text-ok' : 'text-ink2'}`}>
                  {published ? t('phx.website.pageOn') : t('phx.website.pageOff')}
                </span>
              </span>
              <Toggle checked={form.enabled} label={t('phx.website.websiteOn')} onChange={(v) => set('enabled', v)} />
            </div>
            <Field label={t('phx.website.webAddress')} hint={t('phx.website.webAddressHint')}>
              <div className="flex items-center gap-1">
                <TextInput value={form.slug} onChange={(e) => set('slug', e.target.value.replace(/\s+/g, '-').toLowerCase())} />
                <span className="shrink-0 text-[13px] text-ink2">.zyampos.pk</span>
              </div>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex items-center justify-between rounded-xl bg-elevated px-3 py-2.5">
                <span className="text-[14px] font-medium">{t('phx.website.deliveryOrders')}</span>
                <Toggle checked={form.deliveryOrders} label={t('phx.website.deliveryOrders')} onChange={(v) => set('deliveryOrders', v)} />
              </div>
              <div className="flex items-center justify-between rounded-xl bg-elevated px-3 py-2.5">
                <span className="text-[14px] font-medium">{t('phx.website.pickupOrders')}</span>
                <Toggle checked={form.pickupOrders} label={t('phx.website.pickupOrders')} onChange={(v) => set('pickupOrders', v)} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t('phx.website.minDelivery')}>
                <TextInput type="number" min="0" value={form.minDeliveryOrder} onChange={(e) => set('minDeliveryOrder', e.target.value)} inputMode="numeric" />
              </Field>
              <Field label={`${t('phx.website.prepTime')} (min)`}>
                <TextInput type="number" min="0" value={form.cookingTimeMin} onChange={(e) => set('cookingTimeMin', e.target.value)} inputMode="numeric" />
              </Field>
              <Field label={t('phx.website.ordersFrom')}><TextInput type="time" value={form.orderFrom} onChange={(e) => set('orderFrom', e.target.value)} /></Field>
              <Field label={t('phx.website.ordersUntil')}><TextInput type="time" value={form.orderUntil} onChange={(e) => set('orderUntil', e.target.value)} /></Field>
            </div>
            <Field label={t('phx.website.deliveryAreas')}>
              <TextInput value={form.deliveryAreas} placeholder={t('phx.website.deliveryAreasPh')} onChange={(e) => set('deliveryAreas', e.target.value)} />
            </Field>
            <Field label={t('phx.website.tagline')}>
              <TextInput value={form.tagline} placeholder={t('phx.website.taglinePh')} onChange={(e) => set('tagline', e.target.value)} />
            </Field>
            <Field label={t('phx.website.featured')}>
              <Select value={form.featuredDish} onChange={(e) => set('featuredDish', e.target.value)}>
                <option value="automatic">{t('phx.website.featuredAuto')}</option>
                {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select>
            </Field>
            <Field label={t('phx.website.about')}>
              <textarea value={form.about} placeholder={t('phx.website.aboutPh')} onChange={(e) => set('about', e.target.value)}
                className="min-h-20 w-full rounded-lg border border-line bg-elevated px-3 py-2 text-[15px] text-ink" />
            </Field>
            <Field label={t('phx.website.notice')}>
              <textarea value={form.notice} placeholder={t('phx.website.noticePh')} onChange={(e) => set('notice', e.target.value)}
                className="min-h-16 w-full rounded-lg border border-line bg-elevated px-3 py-2 text-[15px] text-ink" />
            </Field>
            <Button icon={<Icon.check size={16} />} onClick={save}>{t('phx.website.save')}</Button>
          </div>
        </PhxCard>

        <div className="space-y-4 lg:col-span-2">
          <PhxCard title={t('phx.website.domainTitle')} subtitle={t('phx.website.domainSub')}>
            <div className="space-y-3">
              <Field label={t('phx.website.domainTitle')}>
                <TextInput value={domain} placeholder={t('phx.website.domainPh')} disabled={!published} onChange={(e) => setDomain(e.target.value)} />
              </Field>
              <Button variant="secondary" icon={<Icon.globe size={16} />} disabled={!published} onClick={connectDomain}>
                {t('phx.website.connectDomain')}
              </Button>
              <p className="flex items-start gap-2 text-[13px] text-ink2">
                <Icon.alert size={15} className="mt-0.5 shrink-0" />
                {published ? t('phx.website.domainNote') : t('phx.website.domainLocked')}
              </p>
            </div>
          </PhxCard>

          <PhxCard title={t('phx.website.whatYouGet')}>
            <ul className="space-y-2.5">
              {GET_ITEMS.map(({ icon: Ico, key }) => (
                <li key={key} className="group flex items-center gap-3 text-[14px]">
                  <span className="group-icon flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-lime/15 text-lime"><Ico size={17} /></span>
                  {t(`phx.website.${key}`)}
                </li>
              ))}
            </ul>
          </PhxCard>

          <PhxCard title={t('phx.website.requestTitle')} subtitle={t('phx.website.requestSub')}>
            <div className="space-y-3">
              <Field label={t('phx.website.areasLabel')}>
                <TextInput value={req.areas} placeholder={t('phx.website.areasPh')} onChange={(e) => setR('areas', e.target.value)} />
              </Field>
              <Field label={t('phx.website.phoneLabel')}>
                <TextInput value={req.phone} inputMode="tel" onChange={(e) => setR('phone', e.target.value)} />
              </Field>
              <Field label={t('phx.website.anythingElse')}>
                <textarea value={req.note} placeholder={t('phx.website.anythingElsePh')} onChange={(e) => setR('note', e.target.value)}
                  className="min-h-16 w-full rounded-lg border border-line bg-elevated px-3 py-2 text-[15px] text-ink" />
              </Field>
              <Button icon={<Icon.check size={16} />} onClick={sendRequest}>{t('phx.website.requestBtn')}</Button>
              <p className="text-[13px] text-ink2">
                {request ? `${t('phx.website.requestSaved')} ${request.areas ? `— ${request.areas}` : ''}` : t('phx.website.noRequestYet')}
              </p>
            </div>
          </PhxCard>
        </div>
      </div>
    </div>
  )
}

// ZYAM POS v4 — Studio: My profile. "Your details" card (read-only tiles:
// Business ID, sign-in name, role; name textbox + Save name) and
// "Change password" card (current + new, ≥8 chars, saves locally + toast;
// note that other sessions sign out). Password is kept in localStorage
// demo storage only — never in the store snapshot.
import { useState } from 'react'
import { t } from '../../lib/i18n/index.js'
import { usePhxStore } from '../../lib/phoenix.js'
import { Icon } from '../../components/icons.jsx'
import { Button } from '../../components/Button.jsx'
import { Field, TextInput } from '../../components/Modal.jsx'
import { pushToast } from '../../components/feedback.jsx'
import { PhxPageHead, PhxCard } from '../../components/phx.jsx'

const PW_KEY = 'zyam-pos-phx-owner-pw'
function savedPw() {
  try { return localStorage.getItem(PW_KEY) || 'owner1234' } catch { return 'owner1234' }
}

export default function Profile() {
  const { store, update } = usePhxStore()
  const settings = store.settings
  const owner = store.staff.find((s) => s.role === 'owner')
  const [name, setName] = useState(owner?.name || 'Wajid Ali')
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [error, setError] = useState('')

  const saveName = () => {
    if (!name.trim()) { pushToast(t('phx.studio.fillRequired')); return }
    if (owner) update('staff', owner.id, { name: name.trim() })
    update('settings', null, { businessName: settings.businessName })
    pushToast(t('phx.profile.nameSaved'), { success: true })
  }
  const changePw = () => {
    setError('')
    if (!current || !next) { setError(t('phx.profile.pwFill')); return }
    if (current !== savedPw()) { setError(t('phx.profile.pwWrong')); return }
    if (next.length < 8) { setError(t('phx.profile.pwShort')); return }
    try { localStorage.setItem(PW_KEY, next) } catch { /* ignore */ }
    setCurrent(''); setNext('')
    pushToast(t('phx.profile.pwSaved'), { success: true })
  }
  const tile = (label, value) => (
    <div className="rounded-xl bg-elevated p-3">
      <p className="text-[11px] font-semibold tracking-wide text-ink2 uppercase">{label}</p>
      <p className="mt-1 truncate text-[15px] font-semibold text-ink">{value}</p>
    </div>
  )
  return (
    <div>
      <PhxPageHead title={t('phx.nav.profile')} subtitle={t('phx.profile.subtitle')} icon={Icon.user} />
      <div className="stagger grid items-start gap-4 lg:grid-cols-2">
        <PhxCard title={t('phx.profile.detailsCard')}>
          <div className="grid gap-2 sm:grid-cols-3">
            {tile(t('phx.profile.businessId'), settings.businessId || 'SMB-2605')}
            {tile(t('phx.profile.signInName'), settings.email)}
            {tile(t('phx.profile.role'), t('phx.profile.owner'))}
          </div>
          <div className="mt-4">
            <Field label={t('phx.profile.yourName')}>
              <TextInput value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
          </div>
          <Button className="mt-4" disabled={name.trim() === (owner?.name || '')} onClick={saveName}>{t('phx.profile.saveName')}</Button>
        </PhxCard>
        <PhxCard title={t('phx.profile.changePwCard')}>
          <p className="mb-4 flex items-start gap-2 text-[13px] text-ink2">
            <Icon.shield size={15} className="mt-0.5 shrink-0 text-lime" />{t('phx.profile.pwNote')}
          </p>
          <div className="space-y-3">
            <Field label={t('phx.profile.currentPw')}><TextInput type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} /></Field>
            <Field label={t('phx.profile.newPw')}><TextInput type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} /></Field>
          </div>
          {error && <p className="mt-3 text-[13px] font-medium text-bad">{error}</p>}
          <Button className="mt-4" disabled={!current || !next} onClick={changePw}>{t('phx.profile.changePw')}</Button>
        </PhxCard>
      </div>
    </div>
  )
}

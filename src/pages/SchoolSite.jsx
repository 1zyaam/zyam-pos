// ZYAM POS v2 — public school site + admission form (parity §6.4–6.5).
// No student/parent personal data reaches an unauthenticated browser.
import { useEffect, useState } from 'react'
import { t } from '../lib/i18n/index.js'
import { getPublicSchoolSite, getPublicOrderSite } from '../lib/data.js'
import { rpc } from '../lib/rpc.js'
import { isDemo } from '../lib/demo.js'
import { Button } from '../components/Button.jsx'
import { Field, TextInput } from '../components/Modal.jsx'
import { Skeleton } from '../components/feedback.jsx'
import { LogoMark } from '../components/chrome.jsx'
import { Icon } from '../components/icons.jsx'
import { formatMoney } from '../lib/i18n/index.js'

export function SchoolSite({ slug }) {
  const [site, setSite] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let alive = true
    getPublicSchoolSite(slug).then((d) => { if (alive) setSite(d) }).catch(() => { if (alive) setError(t('errors.loadFailed')) })
    return () => { alive = false }
  }, [slug])
  if (error) return <PublicShell><p className="text-center text-bad">{error}</p><BackHome /></PublicShell>
  if (!site) return <PublicShell><Skeleton className="h-8 w-64" /><Skeleton className="mt-4 h-40 w-full" /></PublicShell>
  const b = site.business || site
  return (
    <PublicShell>
      <div className="flex items-center gap-3">
        <LogoMark size={44} />
        <div>
          <h1 className="text-2xl font-bold">{b.name}</h1>
          <p className="text-[14px] text-ink2">{b.address || ''}</p>
        </div>
      </div>
      <p className="mt-4 text-[16px] text-ink2">{t('school.welcome', { name: b.name })}</p>
      <div className="mt-6 grid grid-cols-3 gap-3 text-center">
        <div className="rounded-xl border border-line bg-card p-4"><div className="display text-2xl font-bold text-lime">{site.counts?.students ?? site.students_count ?? site.student_count ?? site.students ?? '…'}</div><div className="text-[12px] text-ink2">{t('school.studentsCount')}</div></div>
        <div className="rounded-xl border border-line bg-card p-4"><div className="display text-2xl font-bold text-lime">{site.counts?.teachers ?? site.teachers_count ?? site.teacher_count ?? site.teachers ?? '…'}</div><div className="text-[12px] text-ink2">{t('school.teachersCount')}</div></div>
        <div className="rounded-xl border border-line bg-card p-4"><div className="display text-2xl font-bold text-lime">{site.counts?.rooms ?? site.rooms_count ?? site.room_count ?? site.rooms ?? '…'}</div><div className="text-[12px] text-ink2">{t('school.roomsCount')}</div></div>
      </div>
      {site.announcements?.length > 0 && (
        <div className="mt-6">
          <h2 className="text-lg font-semibold">{t('school.announcements')}</h2>
          {site.announcements.map((a, i) => (
            <div key={i} className="mt-2 rounded-xl border border-line bg-card p-4">
              <div className="font-semibold">{a.title}</div>
              <div className="text-[14px] text-ink2">{a.body}</div>
            </div>
          ))}
        </div>
      )}
      {site.classes?.length > 0 && (
        <div className="mt-6">
          <h2 className="text-lg font-semibold">{t('school.classes')}</h2>
          <div className="mt-2 flex flex-wrap gap-2">
            {site.classes.map((c) => <span key={c} className="rounded-full border border-line bg-card px-3 py-1.5 text-[13px]">{c}</span>)}
          </div>
        </div>
      )}
      <Button size="l" className="mt-8 w-full" onClick={() => { window.location.hash = `#/apply/${slug}` }}>{t('school.applyNow')}</Button>
    </PublicShell>
  )
}

export function AdmissionForm({ slug }) {
  const [name, setName] = useState('')
  const [klass, setKlass] = useState('')
  const [father, setFather] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [address, setAddress] = useState('')
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const submit = async () => {
    setError('')
    if (!name.trim() || !klass.trim()) { setError(t('common.required')); return }
    setLoading(true)
    try {
      if (isDemo()) { setDone(true); return }
      await rpc.submitAdmissionBySlug({ p_slug: slug, p_student_name: name.trim(), p_class: klass.trim(), p_father_name: father.trim() || null, p_phone: phone.trim() || null, p_email: email.trim() || null, p_address: address.trim() || null })
      setDone(true)
    } catch (e) { setError(e.message || t('errors.tryAgain')) } finally { setLoading(false) }
  }
  if (done) {
    return (
      <PublicShell>
        <div className="flex flex-col items-center py-10 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-ok/15 text-ok"><Icon.check size={28} /></span>
          <h1 className="mt-4 text-2xl font-semibold">{t('school.success')}</h1>
          <p className="mt-1 text-ink2">{t('school.successSub')}</p>
          <Button className="mt-6" onClick={() => { window.location.hash = `#/s/${slug}` }}>{t('school.backHome')}</Button>
        </div>
      </PublicShell>
    )
  }
  return (
    <PublicShell>
      <h1 className="text-2xl font-semibold">{t('school.admissionTitle')}</h1>
      <p className="mt-1 text-[14px] text-ink2">{t('school.admissionSub')}</p>
      <div className="mt-6 space-y-4">
        <Field label={`${t('school.studentName')} *`}><TextInput value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label={`${t('students.class')} *`}><TextInput value={klass} onChange={(e) => setKlass(e.target.value)} placeholder="5th" /></Field>
        <Field label={t('students.fatherName')}><TextInput value={father} onChange={(e) => setFather(e.target.value)} /></Field>
        <Field label={t('common.phone')}><TextInput value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" /></Field>
        <Field label={t('common.email')}><TextInput type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label={t('common.address')}><TextInput value={address} onChange={(e) => setAddress(e.target.value)} /></Field>
        {error && <p className="text-[13px] font-medium text-bad">{error}</p>}
        <Button size="l" className="w-full" loading={loading} onClick={submit}>{t('school.submit')}</Button>
      </div>
    </PublicShell>
  )
}

export function PublicShell({ children }) {  return (
    <div className="min-h-screen bg-canvas text-ink">
      <div className="mx-auto w-full max-w-2xl px-4 py-8">
        <a href="#/" className="mb-6 inline-flex items-center gap-2 text-[14px] font-semibold text-limetext"><LogoMark size={28} /> ZYAM POS</a>
        {children}
      </div>
    </div>
  )
}
export function BackHome() {
  return <a href="#/" className="mt-4 inline-block font-semibold text-limetext">{t('school.backHome')}</a>
}
export { getPublicOrderSite }

export default SchoolSite

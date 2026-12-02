import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useBusiness } from '../../hooks/useBusiness'
import { useLang } from '../../lib/i18n'
import PosNav from '../../components/PosNav'
import PageHeader from '../../components/PageHeader'
import EmptyState from '../../components/EmptyState'
import Drawer from '../../components/Drawer'
import { Icon } from '../../components/icons'

// School mode — Students (owner only).
// Business comes from the shared useBusiness hook (deterministic order +
// PosNav switcher), so switching between Ali's Cafe and Bright Future
// School shows this school's students — never a coin-flip .limit(1).
// Language (i18n, 2026-12-02): every label/message goes through t();
// counts render with fmtNum so Urdu mode shows Urdu-Indic digits.
const inputCls =
  'w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 outline-none placeholder:text-white/30 focus:border-lime/60'

const emptyForm = {
  name: '',
  father_name: '',
  class: '',
  section: '',
  roll_no: '',
  reg_no: '',
  guardian_name: '',
  guardian_phone: '',
  emergency_contact: '',
  dob: '',
  admission_date: '',
  session_year: '',
}

export default function Students() {
  const { business: biz, businesses, switchBusiness, loading: bizLoading } = useBusiness()
  const { t } = useLang()
  const [students, setStudents] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [form, setForm] = useState(emptyForm)
  const [msg, setMsg] = useState('')
  const [saving, setSaving] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)

  function openDrawer() {
    setMsg('')
    setDrawerOpen(true)
  }

  // Stale-data guard (Pass 2): the effect-driven load is cancelled when
  // the business switches mid-fetch, so a late response for the old
  // business can never overwrite the new business's students.
  useEffect(() => {
    if (!biz) return
    let cancelled = false
    loadStudents(biz.id, () => cancelled)
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [biz])

  async function loadStudents(businessId, isCancelled = () => false) {
    setLoading(true)
    const { data, error } = await supabase
      .from('students')
      .select('id, reg_no, name, father_name, class, section, roll_no, guardian_phone, families(family_name)')
      .eq('business_id', businessId)
      .order('class', { ascending: true })
      .order('name', { ascending: true })
    if (isCancelled()) return
    if (error) setMsg(error.message)
    else setStudents(data || [])
    setLoading(false)
  }

  const filtered = students.filter((s) => {
    const q = search.trim().toLowerCase()
    if (!q) return true
    return (
      (s.name || '').toLowerCase().includes(q) ||
      (s.reg_no || '').toLowerCase().includes(q)
    )
  })

  function set(key, value) {
    setForm((f) => ({ ...f, [key]: value }))
  }

  async function addStudent(e) {
    e.preventDefault()
    if (!biz) return
    if (!form.name.trim() || !form.class.trim()) {
      setMsg(t('stu.name_class_required'))
      return
    }
    setSaving(true)
    setMsg('')
    const { error } = await supabase.from('students').insert({
      business_id: biz.id,
      name: form.name.trim(),
      father_name: form.father_name.trim() || null,
      class: form.class.trim(),
      section: form.section.trim() || null,
      roll_no: form.roll_no.trim() || null,
      // Blank reg_no is auto-assigned server-side (BFS-### trigger,
      // migration 011) — the office can also type one explicitly.
      reg_no: form.reg_no.trim() || null,
      guardian_name: form.guardian_name.trim() || null,
      guardian_phone: form.guardian_phone.trim() || null,
      emergency_contact: form.emergency_contact.trim() || null,
      dob: form.dob || null,
      admission_date: form.admission_date || null,
      session_year: form.session_year.trim() || null,
    })
    setSaving(false)
    if (error) {
      setMsg(error.message)
      return
    }
    setForm(emptyForm)
    setDrawerOpen(false)
    setMsg(t('stu.added'))
    loadStudents(biz.id)
  }

  if (!biz && !bizLoading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-8">
        <h1 className="flex items-center gap-3 font-display text-3xl font-extrabold">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-lime/10 text-lime">
            <Icon name="grad" size={22} />
          </span>
          <span>{t('stu.title')}</span>
        </h1>
        <p className="mt-4 rounded-2xl bg-midnight-card p-6 text-white/80">
          {t('stu.login_a')}
          <a href="#/login" className="font-semibold text-lime">{t('stu.login_link')}</a>
          {t('stu.login_b')}
        </p>
        <a href="#/pos/dashboard" className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-white/20 px-5 py-3 font-semibold">
          <Icon name="arrowLeft" size={16} />{t('common.back_to_dashboard')}
        </a>
      </div>
    )
  }

  return (
    <div className="min-h-screen">
      <PosNav business={biz} businesses={businesses} onSwitchBusiness={switchBusiness} pinSession={false} />
      <div className="mx-auto max-w-6xl px-4 py-8">
      <PageHeader
        icon="grad"
        title={`${t('stu.title')} — ${biz?.name || ''}`}
        subtitle={t('stu.subtitle', { count: students.length })}
        action={(
          <button type="button" onClick={openDrawer} className="btn-primary btn-press inline-flex items-center gap-1.5"><Icon name="userPlus" size={16} />{t('stu.add_student')}</button>
        )}
      />

      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={t('stu.new_student')}
        closeLabel={t('common.close')}
        footer={(
          <button type="button" className="btn-ghost" onClick={() => setDrawerOpen(false)}>{t('common.cancel')}</button>
        )}
      >
        <form onSubmit={addStudent} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <input value={form.name} onChange={(e) => set('name', e.target.value)} placeholder={t('stu.ph_name')} className={inputCls} />
            <input value={form.father_name} onChange={(e) => set('father_name', e.target.value)} placeholder={t('stu.ph_father')} className={inputCls} />
            <input value={form.class} onChange={(e) => set('class', e.target.value)} placeholder={t('stu.ph_class')} className={inputCls} />
            <input value={form.section} onChange={(e) => set('section', e.target.value)} placeholder={t('stu.ph_section')} className={inputCls} />
            <input value={form.roll_no} onChange={(e) => set('roll_no', e.target.value)} placeholder={t('stu.ph_roll')} className={inputCls} />
            <input value={form.reg_no} onChange={(e) => set('reg_no', e.target.value)} placeholder={t('stu.ph_reg')} className={inputCls} />
            <input value={form.guardian_name} onChange={(e) => set('guardian_name', e.target.value)} placeholder={t('stu.ph_guardian')} className={inputCls} />
            <input value={form.guardian_phone} onChange={(e) => set('guardian_phone', e.target.value)} placeholder={t('stu.ph_guardian_phone')} className={inputCls} />
            <input value={form.emergency_contact} onChange={(e) => set('emergency_contact', e.target.value)} placeholder={t('stu.ph_emergency')} className={inputCls} />
            <label className="text-sm text-white/60">
              {t('stu.dob')}
              <input type="date" value={form.dob} onChange={(e) => set('dob', e.target.value)} className={`${inputCls} mt-1`} />
            </label>
            <label className="text-sm text-white/60">
              {t('stu.admission_date')}
              <input type="date" value={form.admission_date} onChange={(e) => set('admission_date', e.target.value)} className={`${inputCls} mt-1`} />
            </label>
            <input value={form.session_year} onChange={(e) => set('session_year', e.target.value)} placeholder={t('stu.ph_session')} className={inputCls} />
          </div>
          <button disabled={saving} className="btn-press mt-4 inline-flex items-center gap-2 rounded-full bg-lime px-5 py-3 font-bold text-ink disabled:opacity-50">
            <Icon name="check" size={18} />
            {saving ? t('common.saving') : t('stu.save')}
          </button>
          {msg && <p className="text-sm text-white/70">{msg}</p>}
        </form>
      </Drawer>

      <div className="mt-6">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('stu.search_ph')}
          className="w-full max-w-md rounded-xl border border-white/10 bg-white/5 px-4 py-3 outline-none placeholder:text-white/30 focus:border-lime/60"
        />
      </div>

      {msg && <p className="mt-4 text-sm text-white/80">{msg}</p>}

      {loading ? (
        <div className="mt-4 space-y-3 rounded-2xl bg-midnight-card p-4" aria-hidden>
          <div className="skeleton h-5 w-2/3" />
          <div className="skeleton h-5 w-1/2" />
          <div className="skeleton h-5 w-3/5" />
          <div className="skeleton h-5 w-1/2" />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon="grad"
          vector="EmptyGeneric"
          title={students.length === 0 ? t('stu.empty_none') : t('stu.empty_search')}
          actionLabel={students.length === 0 ? t('stu.add_student') : undefined}
          onAction={students.length === 0 ? openDrawer : undefined}
        />
      ) : (
        <div className="mt-4 overflow-x-auto rounded-2xl bg-midnight-card">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="border-b border-white/10 text-white/50">
                <th className="px-4 py-3 font-semibold">{t('stu.th_reg')}</th>
                <th className="px-4 py-3 font-semibold">{t('common.name')}</th>
                <th className="px-4 py-3 font-semibold">{t('stu.th_father')}</th>
                <th className="px-4 py-3 font-semibold">{t('stu.th_class')}</th>
                <th className="px-4 py-3 font-semibold">{t('stu.th_roll')}</th>
                <th className="px-4 py-3 font-semibold">{t('stu.th_guardian_phone')}</th>
                <th className="px-4 py-3 font-semibold">{t('stu.th_family')}</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((s) => (
                <tr key={s.id} className="border-b border-white/5 last:border-0">
                  <td className="tnum px-4 py-3">{s.reg_no || '—'}</td>
                  <td className="px-4 py-3 font-semibold"><span className="inline-flex items-center gap-2"><Icon name="grad" size={16} className="shrink-0 text-lime" />{s.name}</span></td>
                  <td className="px-4 py-3 text-white/80">{s.father_name || '—'}</td>
                  <td className="px-4 py-3">{s.class}{s.section ? ` / ${s.section}` : ''}</td>
                  <td className="tnum px-4 py-3">{s.roll_no || '—'}</td>
                  <td className="tnum px-4 py-3">{s.guardian_phone || '—'}</td>
                  <td className="px-4 py-3 text-white/70">{s.families?.family_name || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="mt-4 text-xs text-white/40">
        {t('stu.note')}
      </p>
      <a href="#/pos/dashboard" className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-white/20 px-5 py-3 font-semibold">
        <Icon name="arrowLeft" size={16} />{t('common.back_to_dashboard')}
      </a>
    </div>
    </div>
  )
}

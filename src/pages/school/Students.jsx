import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useBusiness } from '../../hooks/useBusiness'
import { useLang } from '../../lib/i18n'
import PosNav from '../../components/PosNav'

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
  const [showForm, setShowForm] = useState(false)

  useEffect(() => {
    if (!biz) return
    loadStudents(biz.id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [biz])

  async function loadStudents(businessId) {
    setLoading(true)
    const { data, error } = await supabase
      .from('students')
      .select('id, reg_no, name, father_name, class, section, roll_no, guardian_phone, families(family_name)')
      .eq('business_id', businessId)
      .order('class', { ascending: true })
      .order('name', { ascending: true })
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
    setShowForm(false)
    setMsg(t('stu.added'))
    loadStudents(biz.id)
  }

  if (!biz && !bizLoading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-8">
        <h1 className="font-display text-3xl font-extrabold">{t('stu.title')}</h1>
        <p className="mt-4 rounded-2xl bg-midnight-card p-6 text-white/80">
          {t('stu.login_a')}
          <a href="#/login" className="font-semibold text-lime">{t('stu.login_link')}</a>
          {t('stu.login_b')}
        </p>
        <a href="#/pos/dashboard" className="mt-4 inline-block rounded-full border border-white/20 px-5 py-3 font-semibold">
          {t('common.back_to_dashboard')}
        </a>
      </div>
    )
  }

  return (
    <div className="min-h-screen">
      <PosNav business={biz} businesses={businesses} onSwitchBusiness={switchBusiness} pinSession={false} />
      <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-extrabold">{t('stu.title')} — {biz?.name || ''}</h1>
          <p className="mt-1 text-white/60">
            {t('stu.subtitle', { count: students.length })}
          </p>
        </div>
        <button
          onClick={() => setShowForm((v) => !v)}
          className="rounded-full bg-lime px-5 py-3 font-bold text-ink"
        >
          {showForm ? t('stu.close_form') : t('stu.add_student')}
        </button>
      </div>

      {showForm && (
        <form onSubmit={addStudent} className="mt-6 rounded-3xl border border-white/10 bg-white/[0.04] p-6 backdrop-blur-xl">
          <h2 className="font-display text-xl font-extrabold">{t('stu.new_student')}</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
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
          <button disabled={saving} className="mt-4 rounded-full bg-lime px-5 py-3 font-bold text-ink disabled:opacity-50">
            {saving ? t('common.saving') : t('stu.save')}
          </button>
        </form>
      )}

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
        <p className="mt-6 text-white/60">{t('common.loading')}</p>
      ) : filtered.length === 0 ? (
        <p className="mt-6 rounded-2xl bg-midnight-card p-6 text-white/70">
          {students.length === 0 ? t('stu.empty_none') : t('stu.empty_search')}
        </p>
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
                  <td className="px-4 py-3 font-semibold">{s.name}</td>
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
      <a href="#/pos/dashboard" className="mt-4 inline-block rounded-full border border-white/20 px-5 py-3 font-semibold">
        {t('common.back_to_dashboard')}
      </a>
    </div>
    </div>
  )
}

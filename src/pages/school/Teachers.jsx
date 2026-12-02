import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useBusiness } from '../../hooks/useBusiness'
import { useLang } from '../../lib/i18n'
import PosNav from '../../components/PosNav'
import PageHeader from '../../components/PageHeader'
import EmptyState from '../../components/EmptyState'
import Drawer from '../../components/Drawer'
import { Icon } from '../../components/icons'

// School mode — Teachers (owner only). Simple record list + add form.
// No salary payment flow in this page.
// Language (i18n, 2026-12-02): every label/message goes through t();
// money renders with fmtRs, dates with fmtDate.
const inputCls =
  'w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 outline-none placeholder:text-white/30 focus:border-lime/60'

const emptyForm = {
  name: '',
  qualification: '',
  subjects: '',
  salary_monthly: '',
  joining_date: '',
  cnic: '',
}

function subjectsText(t) {
  if (Array.isArray(t.subjects)) return t.subjects.join(', ')
  if (typeof t.subjects === 'string') return t.subjects
  return '—'
}

export default function Teachers() {
  const { business: biz, businesses, switchBusiness, loading: bizLoading } = useBusiness()
  const { t, fmtRs, fmtDate } = useLang()
  const [teachers, setTeachers] = useState([])
  const [loading, setLoading] = useState(true)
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
  // business can never overwrite the new business's teachers.
  useEffect(() => {
    if (!biz) return
    let cancelled = false
    loadTeachers(biz.id, () => cancelled)
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [biz])

  async function loadTeachers(businessId, isCancelled = () => false) {
    setLoading(true)
    const { data, error } = await supabase
      .from('teachers')
      .select('id, name, cnic, qualification, joining_date, salary_monthly, subjects')
      .eq('business_id', businessId)
      .order('name', { ascending: true })
    if (isCancelled()) return
    if (error) setMsg(error.message)
    else setTeachers(data || [])
    setLoading(false)
  }

  function set(key, value) {
    setForm((f) => ({ ...f, [key]: value }))
  }

  async function addTeacher(e) {
    e.preventDefault()
    if (!biz) return
    if (!form.name.trim()) {
      setMsg(t('teach.name_required'))
      return
    }
    setSaving(true)
    setMsg('')
    const subjects = form.subjects
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    const { error } = await supabase.from('teachers').insert({
      business_id: biz.id,
      name: form.name.trim(),
      qualification: form.qualification.trim() || null,
      subjects,
      salary_monthly: Number(form.salary_monthly) || 0,
      joining_date: form.joining_date || null,
      cnic: form.cnic.trim() || null,
    })
    setSaving(false)
    if (error) {
      setMsg(error.message)
      return
    }
    setForm(emptyForm)
    setDrawerOpen(false)
    setMsg(t('teach.added'))
    loadTeachers(biz.id)
  }

  if (!biz && !bizLoading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-8">
        <h1 className="flex items-center gap-3 font-display text-3xl font-extrabold">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-lime/10 text-lime">
            <Icon name="chalk" size={22} />
          </span>
          <span>{t('teach.title')}</span>
        </h1>
        <p className="mt-4 rounded-2xl bg-midnight-card p-6 text-white/80">
          {t('teach.login_a')}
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
        icon="chalk"
        title={`${t('teach.title')} — ${biz?.name || ''}`}
        subtitle={t('teach.count', { count: teachers.length })}
        action={(
          <button type="button" onClick={openDrawer} className="btn-primary btn-press inline-flex items-center gap-1.5"><Icon name="userPlus" size={16} />{t('teach.add_teacher')}</button>
        )}
      />

      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={t('teach.new_teacher')}
        closeLabel={t('common.close')}
        footer={(
          <button type="button" className="btn-ghost" onClick={() => setDrawerOpen(false)}>{t('common.cancel')}</button>
        )}
      >
        <form onSubmit={addTeacher} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <input value={form.name} onChange={(e) => set('name', e.target.value)} placeholder={t('teach.ph_name')} className={inputCls} />
            <input value={form.qualification} onChange={(e) => set('qualification', e.target.value)} placeholder={t('teach.ph_qualification')} className={inputCls} />
            <input value={form.subjects} onChange={(e) => set('subjects', e.target.value)} placeholder={t('teach.ph_subjects')} className={inputCls} />
            <input type="number" min="0" step="1" value={form.salary_monthly} onChange={(e) => set('salary_monthly', e.target.value)} placeholder={t('teach.ph_salary')} className={inputCls} />
            <label className="text-sm text-white/60">
              {t('teach.joining')}
              <input type="date" value={form.joining_date} onChange={(e) => set('joining_date', e.target.value)} className={`${inputCls} mt-1`} />
            </label>
            <input value={form.cnic} onChange={(e) => set('cnic', e.target.value)} placeholder={t('teach.ph_cnic')} className={inputCls} />
          </div>
          <button disabled={saving} className="btn-press mt-4 inline-flex items-center gap-2 rounded-full bg-lime px-5 py-3 font-bold text-ink disabled:opacity-50">
            <Icon name="check" size={18} />
            {saving ? t('common.saving') : t('teach.save')}
          </button>
          {msg && <p className="text-sm text-white/70">{msg}</p>}
        </form>
      </Drawer>

      {msg && <p className="mt-4 text-sm text-white/80">{msg}</p>}

      {loading ? (
        <div className="mt-6 space-y-3 rounded-2xl bg-midnight-card p-4" aria-hidden>
          <div className="skeleton h-5 w-2/3" />
          <div className="skeleton h-5 w-1/2" />
          <div className="skeleton h-5 w-3/5" />
          <div className="skeleton h-5 w-1/2" />
        </div>
      ) : teachers.length === 0 ? (
        <EmptyState icon="chalk" vector="EmptyGeneric" title={t('teach.empty')} actionLabel={t('teach.add_teacher')} onAction={openDrawer} />
      ) : (
        <div className="mt-6 overflow-x-auto rounded-2xl bg-midnight-card">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead>
              <tr className="border-b border-white/10 text-white/50">
                <th className="px-4 py-3 font-semibold">{t('common.name')}</th>
                <th className="px-4 py-3 font-semibold">{t('teach.th_qualification')}</th>
                <th className="px-4 py-3 font-semibold">{t('teach.th_subjects')}</th>
                <th className="px-4 py-3 font-semibold">{t('teach.th_salary')}</th>
                <th className="px-4 py-3 font-semibold">{t('teach.th_joining')}</th>
                <th className="px-4 py-3 font-semibold">{t('teach.th_cnic')}</th>
              </tr>
            </thead>
            <tbody>
              {teachers.map((t) => (
                <tr key={t.id} className="border-b border-white/5 last:border-0">
                  <td className="px-4 py-3 font-semibold"><span className="inline-flex items-center gap-2"><Icon name="chalk" size={16} className="shrink-0 text-lime" />{t.name}</span></td>
                  <td className="px-4 py-3 text-white/80">{t.qualification || '—'}</td>
                  <td className="px-4 py-3 text-white/80">{subjectsText(t)}</td>
                  <td className="tnum px-4 py-3">{fmtRs(t.salary_monthly)}</td>
                  <td className="px-4 py-3">{t.joining_date ? fmtDate(t.joining_date) : '—'}</td>
                  <td className="px-4 py-3">{t.cnic || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <a href="#/pos/dashboard" className="mt-6 inline-flex items-center gap-1.5 rounded-full border border-white/20 px-5 py-3 font-semibold">
        <Icon name="arrowLeft" size={16} />{t('common.back_to_dashboard')}
      </a>
    </div>
    </div>
  )
}

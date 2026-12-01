import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'

// School mode — Teachers (owner only). Simple record list + add form.
// No salary payment flow in this page.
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

function rs(n) {
  return `Rs ${Number(n || 0).toLocaleString('en-PK')}`
}

function subjectsText(t) {
  if (Array.isArray(t.subjects)) return t.subjects.join(', ')
  if (typeof t.subjects === 'string') return t.subjects
  return '—'
}

export default function Teachers() {
  const [biz, setBiz] = useState(null)
  const [noUser, setNoUser] = useState(false)
  const [teachers, setTeachers] = useState([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState(emptyForm)
  const [msg, setMsg] = useState('')
  const [saving, setSaving] = useState(false)
  const [showForm, setShowForm] = useState(false)

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      const user = data?.user
      if (!user) {
        setNoUser(true)
        setLoading(false)
        return
      }
      const { data: rows } = await supabase
        .from('businesses')
        .select('id, slug, name')
        .eq('owner_id', user.id)
        .limit(1)
      if (rows?.[0]) setBiz(rows[0])
      else setLoading(false)
    })
  }, [])

  useEffect(() => {
    if (!biz) return
    loadTeachers(biz.id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [biz])

  async function loadTeachers(businessId) {
    setLoading(true)
    const { data, error } = await supabase
      .from('teachers')
      .select('id, name, cnic, qualification, joining_date, salary_monthly, subjects')
      .eq('business_id', businessId)
      .order('name', { ascending: true })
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
      setMsg('Teacher ka naam likhna zaroori hai.')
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
    setShowForm(false)
    setMsg('Teacher add ho gaya.')
    loadTeachers(biz.id)
  }

  if (noUser || (!biz && !loading)) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-8">
        <h1 className="font-display text-3xl font-extrabold">Teachers</h1>
        <p className="mt-4 rounded-2xl bg-midnight-card p-6 text-white/80">
          Teachers dekhne ya add karne ke liye pehle{' '}
          <a href="#/login" className="font-semibold text-lime">email/password se login karein</a>.
        </p>
        <a href="#/pos/dashboard" className="mt-4 inline-block rounded-full border border-white/20 px-5 py-3 font-semibold">
          Back to dashboard
        </a>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-extrabold">Teachers — {biz?.name || ''}</h1>
          <p className="mt-1 text-white/60">{teachers.length} teachers.</p>
        </div>
        <button
          onClick={() => setShowForm((v) => !v)}
          className="rounded-full bg-lime px-5 py-3 font-bold text-ink"
        >
          {showForm ? 'Form band karein' : '+ Add teacher'}
        </button>
      </div>

      {showForm && (
        <form onSubmit={addTeacher} className="mt-6 rounded-3xl border border-white/10 bg-white/[0.04] p-6 backdrop-blur-xl">
          <h2 className="font-display text-xl font-extrabold">New teacher</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <input value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="Teacher name *" className={inputCls} />
            <input value={form.qualification} onChange={(e) => set('qualification', e.target.value)} placeholder="Qualification" className={inputCls} />
            <input value={form.subjects} onChange={(e) => set('subjects', e.target.value)} placeholder="Subjects (comma se alag karein)" className={inputCls} />
            <input type="number" min="0" step="1" value={form.salary_monthly} onChange={(e) => set('salary_monthly', e.target.value)} placeholder="Monthly salary (Rs)" className={inputCls} />
            <label className="text-sm text-white/60">
              Joining date
              <input type="date" value={form.joining_date} onChange={(e) => set('joining_date', e.target.value)} className={`${inputCls} mt-1`} />
            </label>
            <input value={form.cnic} onChange={(e) => set('cnic', e.target.value)} placeholder="CNIC" className={inputCls} />
          </div>
          <button disabled={saving} className="mt-4 rounded-full bg-lime px-5 py-3 font-bold text-ink disabled:opacity-50">
            {saving ? 'Saving…' : 'Teacher save karein'}
          </button>
        </form>
      )}

      {msg && <p className="mt-4 text-sm text-white/80">{msg}</p>}

      {loading ? (
        <p className="mt-6 text-white/60">Loading…</p>
      ) : teachers.length === 0 ? (
        <p className="mt-6 rounded-2xl bg-midnight-card p-6 text-white/70">Abhi koi teacher record nahi hai.</p>
      ) : (
        <div className="mt-6 overflow-x-auto rounded-2xl bg-midnight-card">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead>
              <tr className="border-b border-white/10 text-white/50">
                <th className="px-4 py-3 font-semibold">Name</th>
                <th className="px-4 py-3 font-semibold">Qualification</th>
                <th className="px-4 py-3 font-semibold">Subjects</th>
                <th className="px-4 py-3 font-semibold">Monthly salary</th>
                <th className="px-4 py-3 font-semibold">Joining date</th>
                <th className="px-4 py-3 font-semibold">CNIC</th>
              </tr>
            </thead>
            <tbody>
              {teachers.map((t) => (
                <tr key={t.id} className="border-b border-white/5 last:border-0">
                  <td className="px-4 py-3 font-semibold">{t.name}</td>
                  <td className="px-4 py-3 text-white/80">{t.qualification || '—'}</td>
                  <td className="px-4 py-3 text-white/80">{subjectsText(t)}</td>
                  <td className="tnum px-4 py-3">{rs(t.salary_monthly)}</td>
                  <td className="px-4 py-3">{t.joining_date || '—'}</td>
                  <td className="px-4 py-3">{t.cnic || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <a href="#/pos/dashboard" className="mt-6 inline-block rounded-full border border-white/20 px-5 py-3 font-semibold">
        Back to dashboard
      </a>
    </div>
  )
}

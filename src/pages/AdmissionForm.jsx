import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { getPublicSchoolSite, submitAdmissionBySlug } from '../lib/api'

// PUBLIC online admission form — route #/apply/<slug>. No login.
//
// An anonymous visitor CANNOT read the businesses table (RLS allows owner
// select only), so the form cannot obtain a business id itself. It therefore:
//   1. calls getPublicSchoolSite(slug) to confirm the school exists and
//      show its real name, and
//   2. calls submitAdmissionBySlug (migration 004) — a SECURITY DEFINER RPC
//      that resolves the slug to the business id server-side and performs
//      the same insert as submit_admission.
const inputCls =
  'w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 outline-none placeholder:text-white/30 focus:border-lime/60'

function slugFromHash() {
  const hash = window.location.hash || ''
  const m = hash.match(/^#\/apply\/([^/?#]+)/)
  return m ? decodeURIComponent(m[1]) : ''
}

const emptyForm = {
  student_name: '',
  father_name: '',
  class: '',
  phone: '',
  email: '',
  address: '',
}

export default function AdmissionForm() {
  const [slug, setSlug] = useState(slugFromHash())
  const [schoolName, setSchoolName] = useState('')
  const [notFound, setNotFound] = useState(false)
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState(emptyForm)
  const [msg, setMsg] = useState('')
  const [done, setDone] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    function onHash() {
      setSlug(slugFromHash())
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    if (!slug) {
      setNotFound(true)
      setLoading(false)
      return
    }
    setLoading(true)
    setNotFound(false)
    getPublicSchoolSite(slug)
      .then((data) => {
        setSchoolName(data?.name || '')
        setLoading(false)
      })
      .catch((err) => {
        if (/school_not_found/i.test(err.message)) setNotFound(true)
        else setMsg(err.message)
        setLoading(false)
      })
  }, [slug])

  function set(key, value) {
    setForm((f) => ({ ...f, [key]: value }))
  }

  async function submit(e) {
    e.preventDefault()
    if (!form.student_name.trim() || !form.class.trim()) {
      setMsg('Student ka naam aur class likhna zaroori hai.')
      return
    }
    setSubmitting(true)
    setMsg('')
    try {
      const data = await submitAdmissionBySlug({
        p_slug: slug,
        p_student_name: form.student_name.trim(),
        p_father_name: form.father_name.trim() || null,
        p_class: form.class.trim(),
        p_phone: form.phone.trim() || null,
        p_email: form.email.trim() || null,
        p_address: form.address.trim() || null,
      })
      if (data?.ok === false) throw new Error('Admission submit nahi hui.')
      setDone(true)
      setForm(emptyForm)
    } catch (err) {
      const text = err.message || ''
      if (/could not find function|function .* does not exist|PGRST202/i.test(text)) {
        setMsg('Admission form backend is being connected — please try again after the next deploy.')
      } else {
        setMsg(text)
      }
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-8">
        <p className="text-white/60">Loading…</p>
      </div>
    )
  }

  if (notFound) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-8">
        <h1 className="font-display text-3xl font-extrabold">School not found</h1>
        <p className="mt-2 text-white/60">
          Is naam se koi school nahi mili. Link check karein ya school office se rabta karein.
        </p>
        <a href="#/" className="mt-6 inline-block rounded-full border border-white/20 px-5 py-3 font-semibold">
          Back to home
        </a>
      </div>
    )
  }

  if (done) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-8">
        <div className="rounded-3xl border border-white/10 bg-white/[0.04] p-6 backdrop-blur-xl">
          <h1 className="font-display text-3xl font-extrabold">Admission form submit ho gaya</h1>
          <p className="mt-2 text-white/70">
            Shukriya! {schoolName ? `${schoolName} ki` : 'School ki'} office team aap se jald rabta karegi.
          </p>
          <a href={`#/s/${slug}`} className="mt-6 inline-block rounded-full bg-lime px-5 py-3 font-bold text-ink">
            Back to school website
          </a>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <h1 className="font-display text-3xl font-extrabold">Admission Form</h1>
      <p className="mt-1 text-white/60">
        {schoolName ? `Apply for admission at ${schoolName}.` : 'Apply for admission.'} Form submit karne ke
        baad school office aap se rabta karega.
      </p>

      <form onSubmit={submit} className="mt-6 rounded-3xl border border-white/10 bg-white/[0.04] p-6 backdrop-blur-xl">
        <div className="grid gap-3">
          <input value={form.student_name} onChange={(e) => set('student_name', e.target.value)} placeholder="Student name *" className={inputCls} />
          <input value={form.father_name} onChange={(e) => set('father_name', e.target.value)} placeholder="Father name" className={inputCls} />
          <input value={form.class} onChange={(e) => set('class', e.target.value)} placeholder="Class *" className={inputCls} />
          <input value={form.phone} onChange={(e) => set('phone', e.target.value)} placeholder="Phone" className={inputCls} />
          <input type="email" value={form.email} onChange={(e) => set('email', e.target.value)} placeholder="Email" className={inputCls} />
          <textarea value={form.address} onChange={(e) => set('address', e.target.value)} placeholder="Address" rows={3} className={inputCls} />
        </div>
        <button disabled={submitting} className="mt-4 w-full rounded-full bg-lime px-5 py-3 font-bold text-ink disabled:opacity-50">
          {submitting ? 'Submitting…' : 'Submit admission form'}
        </button>
        {msg && <p className="mt-3 text-sm text-white/80">{msg}</p>}
      </form>

      <a href={`#/s/${slug}`} className="mt-6 inline-block rounded-full border border-white/20 px-5 py-3 font-semibold">
        Back to school website
      </a>
    </div>
  )
}

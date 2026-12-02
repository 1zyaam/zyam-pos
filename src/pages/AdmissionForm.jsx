import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { getPublicSchoolSite, submitAdmissionBySlug } from '../lib/api'
import { useLang } from '../lib/i18n'
import { Icon } from '../components/icons'

// PUBLIC online admission form — route #/apply/<slug>. No login.
//
// An anonymous visitor CANNOT read the businesses table (RLS allows owner
// select only), so the form cannot obtain a business id itself. It therefore:
//   1. calls getPublicSchoolSite(slug) to confirm the school exists and
//      show its real name, and
//   2. calls submitAdmissionBySlug (migration 004) — a SECURITY DEFINER RPC
//      that resolves the slug to the business id server-side and performs
//      the same insert as submit_admission.
// Language (i18n, 2026-12-02): every label/message goes through t().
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
  const { t } = useLang()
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
      setMsg(t('apply.name_class_required'))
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
      if (data?.ok === false) throw new Error(t('apply.submit_failed'))
      setDone(true)
      setForm(emptyForm)
    } catch (err) {
      const text = err.message || ''
      if (/could not find function|function .* does not exist|PGRST202/i.test(text)) {
        setMsg(t('apply.backend'))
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
        <p className="text-white/60">{t('common.loading')}</p>
      </div>
    )
  }

  if (notFound) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-8">
        <h1 className="flex items-center gap-3 font-display text-3xl font-extrabold">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-lime/10 text-lime">
            <Icon name="alert" size={22} />
          </span>
          <span>{t('site.not_found')}</span>
        </h1>
        <p className="mt-2 text-white/60">
          {t('apply.not_found_body')}
        </p>
        <a href="#/" className="mt-6 inline-flex items-center gap-1.5 rounded-full border border-white/20 px-5 py-3 font-semibold">
          <Icon name="arrowLeft" size={16} />{t('site.back_home')}
        </a>
      </div>
    )
  }

  if (done) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-8">
        <div className="rounded-3xl border border-white/10 bg-white/[0.04] p-6 backdrop-blur-xl">
          <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-lime/10 text-lime">
            <Icon name="checkCircle" size={28} />
          </span>
          <h1 className="font-display text-3xl font-extrabold">{t('apply.done_title')}</h1>
          <p className="mt-2 text-white/70">
            {t('apply.done_body', { school: schoolName || t('apply.school_word') })}
          </p>
          <a href={`#/s/${slug}`} className="mt-6 inline-flex items-center gap-1.5 rounded-full bg-lime px-5 py-3 font-bold text-ink">
            <Icon name="arrowLeft" size={16} />
            {t('apply.back_site')}
          </a>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <h1 className="flex items-center gap-3 font-display text-3xl font-extrabold">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-lime/10 text-lime">
          <Icon name="grad" size={22} />
        </span>
        <span>{t('apply.title')}</span>
      </h1>
      <p className="mt-1 text-white/60">
        {schoolName ? t('apply.subtitle_school', { school: schoolName }) : t('apply.subtitle_plain')}
      </p>

      <form onSubmit={submit} className="mt-6 rounded-3xl border border-white/10 bg-white/[0.04] p-6 backdrop-blur-xl">
        <div className="grid gap-3">
          <input value={form.student_name} onChange={(e) => set('student_name', e.target.value)} placeholder={t('apply.ph_student')} className={inputCls} />
          <input value={form.father_name} onChange={(e) => set('father_name', e.target.value)} placeholder={t('apply.ph_father')} className={inputCls} />
          <input value={form.class} onChange={(e) => set('class', e.target.value)} placeholder={t('apply.ph_class')} className={inputCls} />
          <input value={form.phone} onChange={(e) => set('phone', e.target.value)} placeholder={t('common.phone')} className={inputCls} />
          <input type="email" value={form.email} onChange={(e) => set('email', e.target.value)} placeholder={t('common.email')} className={inputCls} />
          <textarea value={form.address} onChange={(e) => set('address', e.target.value)} placeholder={t('common.address')} rows={3} className={inputCls} />
        </div>
        <button disabled={submitting} className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-full bg-lime px-5 py-3 font-bold text-ink disabled:opacity-50">
          <Icon name="check" size={18} />
          {submitting ? t('apply.submitting') : t('apply.submit')}
        </button>
        {msg && <p className="mt-3 text-sm text-white/80">{msg}</p>}
      </form>

      <a href={`#/s/${slug}`} className="mt-6 inline-flex items-center gap-1.5 rounded-full border border-white/20 px-5 py-3 font-semibold">
        <Icon name="arrowLeft" size={16} />{t('apply.back_site')}
      </a>
    </div>
  )
}

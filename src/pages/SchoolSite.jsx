import { useEffect, useState } from 'react'
import { getPublicSchoolSite } from '../lib/api'
import { useLang } from '../lib/i18n'
import { Icon } from '../components/icons'

// PUBLIC school website — route #/s/<slug>. No login.
// Only the get_public_school_site RPC is used here: it returns the school
// name, announcements, class names and counts only. No student / parent
// personal data is ever fetched or shown on this page.
// Language (i18n, 2026-12-02): every label/message goes through t();
// counts render with fmtNum, dates with fmtDate.
function slugFromHash() {
  const hash = window.location.hash || ''
  const m = hash.match(/^#\/s\/([^/?#]+)/)
  return m ? decodeURIComponent(m[1]) : ''
}

export default function SchoolSite() {
  const { t, fmtNum, fmtDate } = useLang()
  const [slug, setSlug] = useState(slugFromHash())
  const [site, setSite] = useState(null)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [error, setError] = useState('')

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
    setError('')
    getPublicSchoolSite(slug)
      .then((data) => {
        setSite(data)
        setLoading(false)
      })
      .catch((err) => {
        if (/school_not_found/i.test(err.message)) setNotFound(true)
        else setError(err.message)
        setLoading(false)
      })
  }, [slug])

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-8">
        <p className="text-white/60">{t('common.loading')}</p>
      </div>
    )
  }

  if (notFound) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-8">
        <h1 className="flex items-center gap-3 font-display text-3xl font-extrabold">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-lime/10 text-lime">
            <Icon name="alert" size={22} />
          </span>
          <span>{t('site.not_found')}</span>
        </h1>
        <p className="mt-2 text-white/60">
          {t('site.not_found_body')}
        </p>
        <a href="#/" className="mt-6 inline-flex items-center gap-1.5 rounded-full border border-white/20 px-5 py-3 font-semibold">
          <Icon name="arrowLeft" size={16} />{t('site.back_home')}
        </a>
      </div>
    )
  }

  if (error) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-8">
        <h1 className="flex items-center gap-3 font-display text-3xl font-extrabold">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-lime/10 text-lime">
            <Icon name="alert" size={22} />
          </span>
          <span>{t('site.error_title')}</span>
        </h1>
        <p className="mt-2 text-white/60">{error}</p>
        <a href="#/" className="mt-6 inline-flex items-center gap-1.5 rounded-full border border-white/20 px-5 py-3 font-semibold">
          <Icon name="arrowLeft" size={16} />{t('site.back_home')}
        </a>
      </div>
    )
  }

  const counts = site?.counts || {}
  const announcements = Array.isArray(site?.announcements) ? site.announcements : []
  const classes = Array.isArray(site?.classes) ? site.classes : []

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="flex items-center gap-3 font-display text-3xl font-extrabold sm:text-4xl">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-lime/10 text-lime">
          <Icon name="grad" size={22} />
        </span>
        <span>{site?.name || 'School'}</span>
      </h1>
      <p className="mt-1 text-white/60">{t('site.welcome')}</p>

      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        {[
          [t('site.students'), counts.students ?? 0, 'grad'],
          [t('site.teachers'), counts.teachers ?? 0, 'chalk'],
          [t('site.rooms'), counts.rooms ?? 0, 'home'],
        ].map(([label, value, icon]) => (
          <div key={label} className="rounded-2xl bg-midnight-card p-4">
            <span className="mb-2 flex h-9 w-9 items-center justify-center rounded-xl bg-lime/10 text-lime"><Icon name={icon} size={18} /></span>
            <div className="text-sm text-white/60">{label}</div>
            <div className="tnum mt-1 text-2xl font-bold text-lime">{fmtNum(value)}</div>
          </div>
        ))}
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <div>
          <h2 className="flex items-center gap-2 font-display text-xl font-extrabold"><Icon name="bell" size={20} className="text-lime" />{t('site.announcements')}</h2>
          {announcements.length === 0 ? (
            <p className="mt-4 flex items-center gap-2 rounded-2xl bg-midnight-card p-6 text-white/70"><Icon name="info" size={18} className="shrink-0 text-lime" />{t('site.empty_ann')}</p>
          ) : (
            <div className="mt-4 space-y-3">
              {announcements.map((a, i) => (
                <div key={i} className="flex items-start gap-3 rounded-2xl bg-midnight-card p-4">
                  <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-lime/10 text-lime"><Icon name="bell" size={18} /></span>
                  <div className="min-w-0">
                    <div className="font-semibold">{a.title}</div>
                    {a.body && <p className="mt-1 text-sm text-white/70">{a.body}</p>}
                    {a.created_at && (
                      <p className="mt-2 text-xs text-white/40">{fmtDate(a.created_at)}</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div>
          <h2 className="flex items-center gap-2 font-display text-xl font-extrabold"><Icon name="grad" size={20} className="text-lime" />{t('site.classes')}</h2>
          {classes.length === 0 ? (
            <p className="mt-4 flex items-center gap-2 rounded-2xl bg-midnight-card p-6 text-white/70"><Icon name="info" size={18} className="shrink-0 text-lime" />{t('site.empty_classes')}</p>
          ) : (
            <div className="mt-4 flex flex-wrap gap-2">
              {classes.map((c) => (
                <span key={String(c)} className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-midnight-card px-4 py-2 text-sm font-semibold">
                  <Icon name="grad" size={14} className="text-lime" />
                  {t('site.class_chip', { c })}
                </span>
              ))}
            </div>
          )}

          <div className="mt-8 rounded-3xl border border-white/10 bg-white/[0.04] p-6 backdrop-blur-xl">
            <h2 className="flex items-center gap-2 font-display text-xl font-extrabold"><Icon name="grad" size={20} className="text-lime" />{t('site.admission_open')}</h2>
            <p className="mt-1 text-sm text-white/60">
              {t('site.admission_body')}
            </p>
            <a href={`#/apply/${slug}`} className="mt-4 inline-flex items-center gap-2 rounded-full bg-lime px-5 py-3 font-bold text-ink">
              <Icon name="chevronRight" size={18} />
              {t('site.apply')}
            </a>
          </div>
        </div>
      </div>

      <a href="#/" className="mt-8 inline-flex items-center gap-1.5 rounded-full border border-white/20 px-5 py-3 font-semibold">
        <Icon name="arrowLeft" size={16} />{t('site.back_home')}
      </a>
    </div>
  )
}

import { useEffect, useState } from 'react'
import { getPublicSchoolSite } from '../lib/api'

// PUBLIC school website — route #/s/<slug>. No login.
// Only the get_public_school_site RPC is used here: it returns the school
// name, announcements, class names and counts only. No student / parent
// personal data is ever fetched or shown on this page.
function slugFromHash() {
  const hash = window.location.hash || ''
  const m = hash.match(/^#\/s\/([^/?#]+)/)
  return m ? decodeURIComponent(m[1]) : ''
}

export default function SchoolSite() {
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
        <p className="text-white/60">Loading…</p>
      </div>
    )
  }

  if (notFound) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-8">
        <h1 className="font-display text-3xl font-extrabold">School not found</h1>
        <p className="mt-2 text-white/60">
          Is naam se koi school website nahi mili. Link check karein ya school office se rabta karein.
        </p>
        <a href="#/" className="mt-6 inline-block rounded-full border border-white/20 px-5 py-3 font-semibold">
          Back to home
        </a>
      </div>
    )
  }

  if (error) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-8">
        <h1 className="font-display text-3xl font-extrabold">Something went wrong</h1>
        <p className="mt-2 text-white/60">{error}</p>
        <a href="#/" className="mt-6 inline-block rounded-full border border-white/20 px-5 py-3 font-semibold">
          Back to home
        </a>
      </div>
    )
  }

  const counts = site?.counts || {}
  const announcements = Array.isArray(site?.announcements) ? site.announcements : []
  const classes = Array.isArray(site?.classes) ? site.classes : []

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="font-display text-3xl font-extrabold sm:text-4xl">{site?.name || 'School'}</h1>
      <p className="mt-1 text-white/60">Welcome to our school website.</p>

      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        {[
          ['Students', counts.students ?? 0],
          ['Teachers', counts.teachers ?? 0],
          ['Rooms', counts.rooms ?? 0],
        ].map(([label, value]) => (
          <div key={label} className="rounded-2xl bg-midnight-card p-4">
            <div className="text-sm text-white/60">{label}</div>
            <div className="tnum mt-1 text-2xl font-bold text-lime">{value}</div>
          </div>
        ))}
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <div>
          <h2 className="font-display text-xl font-extrabold">Announcements</h2>
          {announcements.length === 0 ? (
            <p className="mt-4 rounded-2xl bg-midnight-card p-6 text-white/70">Abhi koi announcement nahi hai.</p>
          ) : (
            <div className="mt-4 space-y-3">
              {announcements.map((a, i) => (
                <div key={i} className="rounded-2xl bg-midnight-card p-4">
                  <div className="font-semibold">{a.title}</div>
                  {a.body && <p className="mt-1 text-sm text-white/70">{a.body}</p>}
                  {a.created_at && (
                    <p className="mt-2 text-xs text-white/40">{new Date(a.created_at).toLocaleDateString()}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div>
          <h2 className="font-display text-xl font-extrabold">Classes</h2>
          {classes.length === 0 ? (
            <p className="mt-4 rounded-2xl bg-midnight-card p-6 text-white/70">Abhi koi class list nahi hai.</p>
          ) : (
            <div className="mt-4 flex flex-wrap gap-2">
              {classes.map((c) => (
                <span key={String(c)} className="rounded-full border border-white/20 bg-midnight-card px-4 py-2 text-sm font-semibold">
                  Class {c}
                </span>
              ))}
            </div>
          )}

          <div className="mt-8 rounded-3xl border border-white/10 bg-white/[0.04] p-6 backdrop-blur-xl">
            <h2 className="font-display text-xl font-extrabold">Admission open</h2>
            <p className="mt-1 text-sm text-white/60">
              Apne bachay ki admission ke liye online form bharein — school office aap se rabta karega.
            </p>
            <a href={`#/apply/${slug}`} className="mt-4 inline-block rounded-full bg-lime px-5 py-3 font-bold text-ink">
              Apply for admission →
            </a>
          </div>
        </div>
      </div>

      <a href="#/" className="mt-8 inline-block rounded-full border border-white/20 px-5 py-3 font-semibold">
        Back to home
      </a>
    </div>
  )
}

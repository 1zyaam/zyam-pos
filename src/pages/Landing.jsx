// ZYAM POS v2 — Landing (DESIGN-BRIEF §9.1): price-led hero, 19-mode chooser,
// how-it-works, features by job, pricing, trust, footer. Midnight + lime only.
// Hero motion (HUD rings, glow) lives on the landing page only.
import { useMemo, useState } from 'react'
import { t } from '../lib/i18n/index.js'
import { MODE_KEYS, WHATSAPP_LINK, WHATSAPP_NUMBER } from '../lib/modes.js'
import { Icon, modeIconFor } from '../components/icons.jsx'
import { HudRings, LogoMark } from '../components/chrome.jsx'
import { HeroArt } from '../components/vectors.jsx'
import { Button } from '../components/Button.jsx'
import { startFixedDemo } from '../lib/demo.js'

export default function Landing() {
  const [modeSearch, setModeSearch] = useState('')
  const modes = useMemo(() => {
    const q = modeSearch.trim().toLowerCase()
    if (!q) return MODE_KEYS
    return MODE_KEYS.filter((k) => t(`modes.${k}`).toLowerCase().includes(q) || t(`modeTagline.${k}`).toLowerCase().includes(q))
  }, [modeSearch])
  return (
    <div className="bg-canvas text-ink">
      <header className="sticky top-0 z-40 border-b border-line bg-canvas/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-[1200px] items-center gap-3 px-4">
          <LogoMark size={36} />
          <span className="text-lg font-bold tracking-wide">ZYAM POS</span>
          <div className="flex-1" />
          <a href="#/login" className="hidden h-10 items-center rounded-lg px-3 text-[15px] font-medium text-ink hover:bg-elevated sm:inline-flex">{t('landing.login')}</a>
          <Button size="m" onClick={() => { window.location.hash = '#/signup' }}>{t('landing.startTrial')}</Button>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute -top-24 right-0 opacity-60">
          <HudRings className="hud-ring h-[420px] w-[420px]" />
        </div>
        <div className="glow-pulse pointer-events-none absolute top-10 right-24 h-40 w-40 rounded-full bg-lime/20 blur-3xl" />
        {/* Hero illustration (desktop only): receipt + coin + chart chips,
            floating — the hero's right side is otherwise empty space. */}
        <div className="pointer-events-none absolute top-20 right-10 hidden lg:block" aria-hidden="true">
          <HeroArt className="float-y h-[180px] w-[300px] opacity-90" />
        </div>
        <div className="relative mx-auto max-w-[1200px] px-4 py-16 sm:py-24">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-lime/40 bg-lime/10 px-3 py-1 text-[12px] font-semibold text-limetext">
              <span className="h-1.5 w-1.5 rounded-full bg-lime" /> {t('landing.trialDays')} · {t('landing.noCard')}
            </span>
            <h1 className="display mt-5 text-[48px] leading-[1.05] font-bold tracking-tight sm:text-[62px]">
              {t('landing.heroTitle')}<br />{t('landing.heroTitle2')}
            </h1>
            <p className="mt-4 text-[18px] text-ink2">{t('landing.sub')}</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Button size="l" onClick={() => { window.location.hash = '#/signup' }} icon={<Icon.zap size={18} />}>{t('landing.startTrial')}</Button>
              <Button size="l" variant="secondary" onClick={() => { startFixedDemo(); window.location.hash = '#/pos'; window.location.reload() }} icon={<Icon.eye size={18} />}>{t('landing.tryDemo')}</Button>
              <a href={WHATSAPP_LINK} target="_blank" rel="noreferrer" className="inline-flex h-14 items-center gap-2 rounded-lg border border-line px-5 text-base font-medium text-ink hover:border-lime/60">
                <Icon.whatsapp size={20} /> {t('landing.whatsapp')}
              </a>
            </div>
            <div className="stagger mt-8 grid max-w-lg grid-cols-3 gap-3 text-center">
              <div className="rounded-xl border border-line bg-card p-3"><div className="display text-xl font-bold text-lime">Rs 1,500</div><div className="text-[12px] text-ink2">{t('landing.perMonth')}</div></div>
              <div className="rounded-xl border border-line bg-card p-3"><div className="display text-xl font-bold text-lime">7 {t('common.today') === 'Today' ? 'days' : 'دن'}</div><div className="text-[12px] text-ink2">{t('landing.trialDays')}</div></div>
              <div className="rounded-xl border border-line bg-card p-3"><div className="display text-xl font-bold text-lime">{MODE_KEYS.length}</div><div className="text-[12px] text-ink2">business types</div></div>
            </div>
          </div>
        </div>
      </section>

      {/* Business-type chooser */}
      <section className="mx-auto max-w-[1200px] px-4 py-10">
        <h2 className="text-2xl font-semibold">{t('landing.chooseBusiness')}</h2>
        <p className="mt-1 text-ink2">{t('landing.chooseBusinessSub')}</p>
        <div className="relative mt-5 max-w-md">
          <Icon.search size={18} className="absolute top-3.5 left-3 text-ink2" />
          <input value={modeSearch} onChange={(e) => setModeSearch(e.target.value)} placeholder={t('landing.searchModes')}
            className="h-11 w-full pl-10 text-[15px]" />
        </div>
        <div className="stagger mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {modes.map((k) => (
            <button key={k} type="button" onClick={() => { window.location.hash = `#/signup?mode=${k}` }}
              className="pressable group cursor-pointer rounded-xl border border-line bg-card p-4 text-left hover:border-lime/60">
              <div className="flex items-center gap-2">
                <span className="group-icon flex h-11 w-11 items-center justify-center rounded-full bg-lime/15 text-lime">{(() => { const M = modeIconFor(k); return <M size={22} /> })()}</span>
                <span className="font-semibold">{t(`modes.${k}`)}</span>
              </div>
              <p className="mt-2 text-[13px] text-ink2">{t(`modeTagline.${k}`)}</p>
              <span className="mt-3 inline-flex items-center gap-1 text-[13px] font-semibold text-limetext">{t('landing.startTrial')} <Icon.arrowRight size={14} /></span>
            </button>
          ))}
          {modes.length === 0 && <p className="text-ink2">{t('common.noData')}</p>}
        </div>
      </section>

      {/* How it works */}
      <section className="mx-auto max-w-[1200px] px-4 py-10">
        <h2 className="text-2xl font-semibold">{t('landing.howItWorks')}</h2>
        <div className="stagger mt-5 grid gap-3 md:grid-cols-3">
          {[
            { n: '01', title: t('landing.step1'), body: t('landing.step1b'), icon: <Icon.box size={22} /> },
            { n: '02', title: t('landing.step2'), body: t('landing.step2b'), icon: <Icon.cart size={22} /> },
            { n: '03', title: t('landing.step3'), body: t('landing.step3b'), icon: <Icon.chart size={22} /> },
          ].map((s) => (
            <div key={s.n} className="pressable rounded-xl border border-line bg-card p-5">
              <div className="flex items-center justify-between">
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-lime/15 text-lime">{s.icon}</span>
                <span className="display text-2xl font-bold text-ink3">{s.n}</span>
              </div>
              <h3 className="mt-4 font-semibold">{s.title}</h3>
              <p className="mt-1 text-[14px] text-ink2">{s.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Features by job */}
      <section className="mx-auto max-w-[1200px] px-4 py-10">
        <h2 className="text-2xl font-semibold">{t('landing.features')}</h2>
        <div className="stagger mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { title: t('landing.sellIt'), body: t('landing.sellItB'), icon: <Icon.cart size={22} /> },
            { title: t('landing.stockIt'), body: t('landing.stockItB'), icon: <Icon.box size={22} /> },
            { title: t('landing.knowThem'), body: t('landing.knowThemB'), icon: <Icon.users size={22} /> },
            { title: t('landing.proveIt'), body: t('landing.proveItB'), icon: <Icon.chart size={22} /> },
          ].map((f) => (
            <div key={f.title} className="pressable group rounded-xl border border-line bg-card p-5">
              <span className="group-icon flex h-11 w-11 items-center justify-center rounded-full bg-lime/15 text-lime">{f.icon}</span>
              <h3 className="mt-4 font-semibold">{f.title}</h3>
              <p className="mt-1 text-[14px] text-ink2">{f.body}</p>
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {[t('landing.trust1'), t('landing.trust2'), t('landing.trust3'), t('landing.trust4')].map((x) => (
            <span key={x} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-3 py-1.5 text-[13px] font-medium text-ink2">
              <Icon.check size={14} className="text-lime" /> {x}
            </span>
          ))}
        </div>
      </section>

      {/* Pricing */}
      <section className="mx-auto max-w-[1200px] px-4 py-10">
        <div className="rounded-2xl border border-lime/40 bg-hero p-6 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div>
              <h2 className="text-2xl font-semibold text-ink">{t('landing.pricing')}</h2>
              <p className="mt-1 text-ink2">{t('landing.priceNote')}</p>
              <p className="mt-3 text-[14px] text-ink2">
                <span className="line-through">{t('landing.priceOld')}</span>{' '}
                <span className="font-semibold text-ink">{t('landing.priceAnchor')}</span>
              </p>
            </div>
            <div className="text-right">
              <div className="display tabular text-5xl font-bold text-lime">{t('landing.price')}</div>
              <div className="text-ink2">{t('landing.perMonth')}</div>
              <Button className="mt-4" size="l" onClick={() => { window.location.hash = '#/signup' }}>{t('landing.freeTrialCta')}</Button>
            </div>
          </div>
          <div className="stagger mt-6 flex flex-wrap gap-2">
            {['Staff accounts', 'Free website', 'Unlimited products', 'Mobile access', 'Tax management', 'Theft control', 'Custom receipt', 'Kitchen display', 'Offline billing'].map((f) => (
              <span key={f} className="rounded-full bg-elevated px-3 py-1.5 text-[13px] text-ink">{f}</span>
            ))}
          </div>
        </div>
      </section>

      <footer className="border-t border-line bg-hero">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-3 px-4 py-8 text-[14px] text-ink2">
          <span className="font-bold text-ink">ZYAM POS</span>
          <span>{t('landing.footer')}</span>
          <a href={WHATSAPP_LINK} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 font-semibold text-lime">
            <Icon.whatsapp size={16} /> WhatsApp {WHATSAPP_NUMBER}
          </a>
        </div>
      </footer>

    </div>
  )
}

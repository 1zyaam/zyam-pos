import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useBusiness } from '../../hooks/useBusiness'
import { useLang } from '../../lib/i18n'
import PosNav from '../../components/PosNav'
import PageHeader from '../../components/PageHeader'
import EmptyState from '../../components/EmptyState'
import Drawer from '../../components/Drawer'
import { Icon } from '../../components/icons'

// Staff — list with role, active toggle, and whether a PIN is set.
// PIN hashes are NEVER shown (only a yes/no derived from pin_hash).
// Staff PINs are set via the owner quick-PIN flow (Dashboard) and verified
// by verify_staff_pin — no PIN-set form here.
// Language (i18n, 2026-12-02): every label/message goes through t().
const ROLES = ['owner', 'manager', 'cashier', 'kitchen']

export default function Staff() {
  const { business, businesses, switchBusiness, pinSession, loading } = useBusiness()
  const { t } = useLang()
  const [staff, setStaff] = useState([])
  const [form, setForm] = useState({ name: '', role: 'cashier' })
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)

  function openDrawer() {
    setMsg('')
    setDrawerOpen(true)
  }

  // Role code → translated label; falls back to the raw code if the key
  // is missing (never show a raw key).
  function roleLabel(r) {
    const k = `staff.role_${r}`
    const v = t(k)
    return v !== k ? v : r
  }

  async function load(bizId) {
    // pin_hash is NEVER selected: the hash must not reach the browser at
    // all (it is not rendered, stored or sent anywhere). Staff PINs are
    // per-business via the owner quick-PIN flow (Dashboard) — per-staff
    // PINs are Phase 2, so there is no per-staff PIN state to show here.
    const { data, error } = await supabase
      .from('staff').select('id, name, role, active').eq('business_id', bizId).order('name')
    if (error) throw error
    setStaff((data || []).map((s) => ({ id: s.id, name: s.name, role: s.role, active: s.active })))
  }

  useEffect(() => {
    if (!business?.id || pinSession) return
    load(business.id).catch((e) => setErr(e.message || t('staff.load_failed')))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [business?.id, pinSession])

  async function toggleActive(s) {
    setStaff((prev) => prev.map((x) => (x.id === s.id ? { ...x, active: !x.active } : x)))
    const { error } = await supabase.from('staff').update({ active: !s.active }).eq('id', s.id)
    if (error) setErr(t('staff.update_failed', { msg: error.message }))
  }

  async function addStaff(e) {
    e.preventDefault()
    if (!form.name.trim()) return setMsg(t('staff.name_required'))
    setBusy(true)
    setMsg('')
    try {
      const { error } = await supabase.from('staff').insert({
        business_id: business.id,
        name: form.name.trim(),
        role: form.role,
        active: true,
      })
      if (error) throw error
      setForm({ name: '', role: 'cashier' })
      setMsg(t('staff.added'))
      setDrawerOpen(false)
      await load(business.id)
    } catch (e2) {
      setMsg(t('staff.add_failed', { msg: e2.message }))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-screen">
      <PosNav business={business} businesses={businesses} onSwitchBusiness={switchBusiness} pinSession={pinSession} />
      <div className="mx-auto max-w-6xl px-4 py-8">
        <PageHeader
          icon="user"
          title={t('nav.staff')}
          subtitle={t('staff.subtitle')}
          action={business && !pinSession ? (
            <button type="button" onClick={openDrawer} className="btn-primary btn-press inline-flex items-center gap-1.5"><Icon name="userPlus" size={16} />{t('staff.add_button')}</button>
          ) : null}
        />
        {loading ? (
          <p className="mt-6 text-white/60">{t('common.loading')}</p>
        ) : !business ? (
          <p className="mt-6 text-sm text-white/70">{t('staff.login_prompt')} <a href="#/login" className="font-semibold text-lime">{t('staff.login_link')}</a></p>
        ) : pinSession ? (
          <div className="mt-6 rounded-2xl bg-midnight-card p-6">
            <p className="text-sm text-white/70">{t('staff.pin_blocked')}</p>
            <a href="#/login" className="mt-4 inline-block rounded-full bg-lime px-5 py-3 font-bold text-ink">{t('common.login_email')}</a>
          </div>
        ) : (
          <>
            {err && <p className="mt-4 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white/80">{err}</p>}
            <div className="mt-6">
              <div className="anim-stagger space-y-3">
                {staff.length === 0 ? (
                  <EmptyState icon="user" vector="EmptyGeneric" title={t('staff.no_staff')} actionLabel={t('staff.add_button')} onAction={openDrawer} />
                ) : staff.map((s) => (
                  <div key={s.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-midnight-card p-4">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-lime/10 text-lime"><Icon name="user" size={20} /></span>
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold">{s.name} {!s.active && <span className="text-xs text-white/40">({t('common.inactive')})</span>}</div>
                      <div className="text-sm text-white/50">{t('staff.role_label', { role: roleLabel(s.role) })}</div>
                    </div>
                    <button onClick={() => toggleActive(s)} className="inline-flex items-center gap-1.5 rounded-full border border-white/20 px-4 py-2 text-sm font-semibold">
                      <Icon name={s.active ? 'x' : 'check'} size={14} />
                      {s.active ? t('staff.active_deactivate') : t('staff.inactive_activate')}
                    </button>
                  </div>
                ))}
                <p className="text-xs text-white/40">{t('staff.pin_note')}</p>
              </div>
            </div>
            <Drawer
              open={drawerOpen}
              onClose={() => setDrawerOpen(false)}
              title={t('staff.add_title')}
              closeLabel={t('common.close')}
              footer={(
                <button type="button" className="btn-ghost" onClick={() => setDrawerOpen(false)}>{t('common.cancel')}</button>
              )}
            >
              <form onSubmit={addStaff} className="space-y-3">
                <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={t('staff.name_ph')} className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none placeholder:text-white/30 focus:border-lime/60" />
                <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className="w-full rounded-xl border border-white/10 bg-midnight-soft px-3 py-2 text-sm text-white outline-none">
                  {ROLES.map((r) => <option key={r} value={r}>{roleLabel(r)}</option>)}
                </select>
                <button disabled={busy} className="btn-press inline-flex w-full items-center justify-center gap-2 rounded-full bg-lime py-3 font-bold text-ink disabled:opacity-50"><Icon name="plus" size={18} />{busy ? t('staff.adding') : t('staff.add_button')}</button>
                {msg && <p className="text-sm text-white/70">{msg}</p>}
              </form>
            </Drawer>
          </>
        )}
        <p className="mt-6"><a href="#/pos" className="inline-flex items-center gap-1.5 text-lime"><Icon name="arrowLeft" size={16} />{t('common.back_to_dashboard')}</a></p>
      </div>
    </div>
  )
}

// PinSetupModal — "Setup PIN" popup shown right after signup.
// The client enters a 6-digit PIN, then re-enters the same PIN to verify.
// Both entries must match; a clear error is shown when they do not.
// Built on the shared Modal (never window.alert/confirm). The parent owns
// the save: onSave(pin) is async and must throw on failure (the modal
// shows the message); onDone() runs after a successful save and the
// parent navigates (session case: straight to the owner dashboard).
// onClose = user skipped — the parent shows the fallback (Dashboard PIN
// form / confirmation message) instead of blocking them.
// Language (i18n): every label/message goes through t() (signup.pin_*).
import { useEffect, useState } from 'react'
import { Modal } from './Modal'
import { Icon } from './icons'
import { useLang } from '../lib/i18n'

export default function PinSetupModal({ open, onClose, onSave, onDone }) {
  const { t } = useLang()
  const [pin1, setPin1] = useState('')
  const [pin2, setPin2] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  // Fresh fields every time the popup opens.
  useEffect(() => {
    if (!open) return
    setPin1('')
    setPin2('')
    setErr('')
    setBusy(false)
  }, [open ])

  function digitsOnly(v) {
    return String(v || '').replace(/\D/g, '').slice(0, 6)
  }

  async function submit(e) {
    e.preventDefault()
    if (busy) return
    if (!/^[0-9]{6}$/.test(pin1) || !/^[0-9]{6}$/.test(pin2)) {
      return setErr(t('signup.pin_only_digits'))
    }
    if (pin1 !== pin2) return setErr(t('signup.pin_mismatch'))
    setBusy(true)
    setErr('')
    try {
      await onSave(pin1)
      onDone?.()
    } catch (error) {
      setErr(error?.message || t('signup.failed'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      closeLabel={t('common.close')}
      title={(
        <span className="inline-flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-lime/15 text-lime">
            <Icon name="lock" size={18} />
          </span>
          {t('signup.pin_title')}
        </span>
      )}
      footer={(
        <>
          <button type="button" className="btn-ghost" onClick={onClose} disabled={busy}>
            {t('signup.pin_skip')}
          </button>
          <button type="submit" form="pin-setup-form" className="btn-primary" disabled={busy}>
            {busy ? t('signup.pin_saving') : t('signup.pin_save')}
          </button>
        </>
      )}
    >
      <form id="pin-setup-form" onSubmit={submit} className="space-y-3">
        <p className="text-sm leading-relaxed text-white/70">{t('signup.pin_body')}</p>
        <label className="block">
          <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-white/50">{t('signup.pin_new')}</span>
          <input
            type="password"
            inputMode="numeric"
            autoComplete="new-password"
            value={pin1}
            onChange={(e) => setPin1(digitsOnly(e.target.value))}
            placeholder="••••••"
            className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-center text-xl font-bold tracking-[0.4em] outline-none transition placeholder:text-white/20 focus:border-lime/60 focus:bg-white/[0.07]"
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-white/50">{t('signup.pin_again')}</span>
          <input
            type="password"
            inputMode="numeric"
            autoComplete="new-password"
            value={pin2}
            onChange={(e) => setPin2(digitsOnly(e.target.value))}
            placeholder="••••••"
            className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-center text-xl font-bold tracking-[0.4em] outline-none transition placeholder:text-white/20 focus:border-lime/60 focus:bg-white/[0.07]"
          />
        </label>
        {err && <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">{err}</p>}
      </form>
    </Modal>
  )
}

// Shared helpers for POS pages.
import { useEffect, useState } from 'react'
import { t } from '../../lib/i18n/index.js'
import { getPinSession } from '../../lib/data.js'
import { Button } from '../../components/Button.jsx'

export function PinBlocked({ message }) {
  return (
    <div className="rounded-xl border border-line bg-card p-8 text-center">
      <p className="text-[15px]">{message || t('inventory.pinBlocked')}</p>
      <Button className="mt-4" onClick={() => { window.location.hash = '#/login' }}>{t('landing.login')}</Button>
    </div>
  )
}

export function usePinBlocked() {
  return Boolean(getPinSession())
}

/** Generic list loader with stale-data guard (business switch cancels the load). */
export function useList(loader, deps = []) {
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let alive = true
    setRows(null); setError('')
    loader()
      .then((r) => { if (alive) setRows(r) })
      .catch(() => { if (alive) { setError(t('errors.loadFailed')); setRows([]) } })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  return { rows, error, setRows, reload: () => loader().then(setRows).catch(() => {}) }
}

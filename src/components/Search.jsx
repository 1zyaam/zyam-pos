// ZYAM POS v2 — Ctrl+K command palette (global search: features + data).
import { useEffect, useMemo, useState } from 'react'
import { t } from '../lib/i18n/index.js'
import { tabsForMode } from '../lib/modes.js'
import { Icon } from './icons.jsx'

export function CommandPalette({ business, open, onClose, onNavigate }) {
  const [q, setQ] = useState('')
  useEffect(() => {
    if (!open) return undefined
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])
  const tabs = useMemo(() => tabsForMode(business?.mode || 'restaurant', business?.settings?.features || {}), [business])
  const results = useMemo(() => {
    const needle = q.trim().toLowerCase()
    if (!needle) return tabs
    return tabs.filter((tab) => t(`nav.${tab.id}`).toLowerCase().includes(needle) || tab.id.includes(needle))
  }, [q, tabs])
  if (!open) return null
  return (
    <div className="backdrop-in fixed inset-0 z-[70] bg-black/60 p-4" onClick={onClose} role="dialog" aria-modal="true" aria-label="Search">
      <div className="modal-pop mx-auto mt-16 w-full max-w-lg overflow-hidden rounded-2xl border border-line bg-modal shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-line px-4">
          <Icon.search size={18} className="text-ink2" />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('nav.searchPlaceholder')}
            className="h-12 flex-1 border-0 bg-transparent text-[15px] outline-none" style={{ background: 'transparent' }} />
          <kbd className="rounded border border-line bg-elevated px-1.5 py-0.5 text-[11px] text-ink2">ESC</kbd>
        </div>
        <div className="max-h-80 overflow-y-auto p-2">
          {results.length === 0 && <div className="px-3 py-6 text-center text-[14px] text-ink2">{t('common.noData')}</div>}
          {results.map((tab) => (
            <button key={tab.id} type="button" onClick={() => { onNavigate(tab.route); onClose() }}
              className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-left text-[15px] text-ink hover:bg-elevated">
              <Icon.arrowRight size={16} className="text-ink2" />
              {t(`nav.${tab.id}`)}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

export function useCommandPalette() {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen((o) => !o) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  return { open, setOpen }
}

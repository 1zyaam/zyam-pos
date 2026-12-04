// ZYAM POS v2 — POS Inventory page: BackOffice inventory + expiry alerts.
// Expiry dates come from product.expiryDate (demo seed / Supabase products).
// This file only ADDS the alerts card; the table, forecast and add-product
// drawer still live in BackOffice.jsx (not edited here). The date input on
// each alert row saves the expiry date back via updateProduct.
import { useEffect, useMemo, useState } from 'react'
import { t, formatDate } from '../../lib/i18n/index.js'
import { listProducts, updateProduct } from '../../lib/data.js'
import { getExpiryAlerts } from '../../lib/phoenix.js'
import { localToday } from '../../lib/dates.js'
import { StatusPill } from '../../components/Table.jsx'
import { pushToast } from '../../components/feedback.jsx'
import { Inventory as BackOfficeInventory } from './BackOffice.jsx'

export function Inventory({ business }) {
  const [products, setProducts] = useState(null)
  useEffect(() => {
    let live = true
    if (!business) return undefined
    listProducts(business.id)
      .then((rows) => { if (live) setProducts(rows || []) })
      .catch(() => { if (live) setProducts([]) })
    return () => { live = false }
  }, [business?.id])
  const alerts = useMemo(
    () => (products ? getExpiryAlerts(products, localToday(), 30) : null),
    [products],
  )
  const setExpiry = async (p, date) => {
    try {
      await updateProduct(business.id, p.id, { expiryDate: date || null })
      setProducts((rs) => (rs || []).map((x) => (x.id === p.id ? { ...x, expiryDate: date || null } : x)))
      pushToast(t('inventory.expirySaved'), { success: true })
    } catch { pushToast(t('inventory.expirySaveFailed')) }
  }
  return (
    <div>
      {alerts && (
        <div className="mb-4 rounded-2xl border border-line bg-card p-5">
          <h3 className="font-semibold">{t('inventory.expiryTitle')}</h3>
          <p className="mt-1 text-[13px] text-ink2">{t('inventory.expirySub')}</p>
          {alerts.length === 0 ? (
            <p className="mt-3 text-[14px] text-ink2">{t('inventory.expiryNoAlerts')}</p>
          ) : (
            <div className="mt-3 space-y-2">
              {alerts.map((p) => (
                <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-elevated p-3 text-[14px]">
                  <div>
                    <span className="font-medium">{p.name}</span>
                    <span className="ml-2 text-ink2">
                      {formatDate(p.expiryDate)} · {p.status === 'expired'
                        ? t('inventory.expiryDaysOverdue', { n: -p.daysLeft })
                        : t('inventory.daysLeft', { n: p.daysLeft })}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusPill tone={p.status === 'expired' ? 'red' : 'amber'}>
                      {p.status === 'expired' ? t('inventory.expiryExpired') : t('inventory.expiryExpiring')}
                    </StatusPill>
                    <label className="flex items-center gap-1 text-[13px] text-ink2">
                      {t('inventory.expirySetLabel')}
                      <input type="date" value={p.expiryDate || ''} onChange={(e) => setExpiry(p, e.target.value)}
                        className="h-9 rounded-lg border border-line bg-card px-2 text-[13px] text-ink" />
                    </label>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      <BackOfficeInventory business={business} />
    </div>
  )
}

export default Inventory

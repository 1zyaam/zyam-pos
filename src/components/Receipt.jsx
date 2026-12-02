// Receipt — white thermal-print-style receipt (NOT a web card).
// Pure white background with dark ink text, even inside the dark app, so
// it looks like a professionally generated receipt and prints correctly
// (the existing print CSS targets #print-area — keep that id on the outer
// element). All labels go through t(); every bill.* key used here already
// exists in posA.js / common.js. Data comes only from the props:
// receipt (place_order return: order_no, subtotal, discount, tax, total,
// paid, status, created_at when present), lines [{name, qty, price}],
// business (name, phone, address, ntn_strn, branding.receipt_footer,
// branding.invoice_prefix).
import { useLang } from '../lib/i18n'

export function Receipt({ business, receipt, lines, voided }) {
  const { t, fmtRs, fmtNum, fmtDateTime } = useLang()
  if (!receipt) return null
  const total = Number(receipt.total || 0)
  const paid = Number(receipt.paid || 0)
  const balance = Math.max(0, total - paid)
  const statusKey = voided ? 'bill.status_voided' : `bill.status_${receipt.status || ''}`
  const statusText = t(statusKey) === statusKey ? (receipt.status || '') : t(statusKey)
  const title = business?.branding?.invoice_prefix
    ? t('bill.invoice_label', { prefix: business.branding.invoice_prefix, no: receipt.order_no })
    : t('bill.receipt_label', { no: receipt.order_no })
  const when = receipt.created_at ? fmtDateTime(receipt.created_at) : fmtDateTime(new Date().toISOString())

  return (
    <div id="print-area" className="mx-auto w-full max-w-[340px] text-neutral-900" style={{ background: '#fff', color: '#111' }}>
      <div className="px-5 py-6 text-center" style={{ background: '#fff' }}>
        {/* Logo mark — lime square with Z (Midnight+Lime token). */}
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl font-display text-2xl font-extrabold" style={{ background: '#c6f135', color: '#141414' }}>Z</div>
        <h2 className="mt-3 font-display text-xl font-extrabold tracking-tight" style={{ color: '#111' }}>{business?.name || 'ZYAM POS'}</h2>
        {business?.phone && <p className="mt-1 text-xs" style={{ color: '#444' }}>{t('common.phone')}: {business.phone}</p>}
        {business?.address && <p className="text-xs" style={{ color: '#444' }}>{business.address}</p>}
        {business?.ntn_strn && <p className="text-xs" style={{ color: '#444' }}>{t('bill.ntn_label', { code: business.ntn_strn })}</p>}

        <div className="my-4 border-t border-dashed" style={{ borderColor: '#999' }} />
        <p className="text-sm font-bold" style={{ color: '#111' }}>{title}</p>
        <p className="mt-0.5 text-xs" style={{ color: '#444' }}>{when}</p>
        <p className="mt-1 text-xs" style={{ color: '#444' }}>
          {t('common.status')}: <span className="font-bold" style={{ color: voided ? '#b91c1c' : '#111' }}>{statusText}</span>
        </p>
        <div className="my-4 border-t border-dashed" style={{ borderColor: '#999' }} />

        <div className="space-y-2 text-left">
          {(lines || []).map((l) => (
            <div key={`${l.name}-${l.qty}`} className="flex justify-between gap-3 text-sm">
              <span style={{ color: '#111' }}>{fmtNum(l.qty)} × {l.name}</span>
              <span className="tnum shrink-0" style={{ color: '#111' }}>{fmtRs(Number(l.price || 0) * Number(l.qty || 0))}</span>
            </div>
          ))}
        </div>

        <div className="my-4 border-t border-dashed" style={{ borderColor: '#999' }} />
        <div className="space-y-1.5 text-sm">
          <div className="flex justify-between"><span style={{ color: '#444' }}>{t('bill.subtotal')}</span><span className="tnum" style={{ color: '#111' }}>{fmtRs(receipt.subtotal)}</span></div>
          <div className="flex justify-between"><span style={{ color: '#444' }}>{t('bill.discount')}</span><span className="tnum" style={{ color: '#111' }}>−{fmtRs(receipt.discount)}</span></div>
          <div className="flex justify-between"><span style={{ color: '#444' }}>{t('bill.tax')}</span><span className="tnum" style={{ color: '#111' }}>{fmtRs(receipt.tax)}</span></div>
          <div className="flex justify-between border-t border-dashed pt-2 text-base font-extrabold" style={{ borderColor: '#999' }}><span style={{ color: '#111' }}>{t('bill.total_final')}</span><span className="tnum" style={{ color: '#111' }}>{fmtRs(total)}</span></div>
          <div className="flex justify-between"><span style={{ color: '#444' }}>{t('bill.paid')}</span><span className="tnum" style={{ color: '#111' }}>{fmtRs(paid)}</span></div>
          {balance > 0 && (
            <div className="flex justify-between font-bold"><span style={{ color: '#b91c1c' }}>{t('bill.balance_due')}</span><span className="tnum" style={{ color: '#b91c1c' }}>{fmtRs(balance)}</span></div>
          )}
        </div>
        <div className="my-4 border-t border-dashed" style={{ borderColor: '#999' }} />
        {business?.branding?.receipt_footer && (
          <p className="text-center text-xs font-semibold" style={{ color: '#111' }}>{business.branding.receipt_footer}</p>
        )}
      </div>
    </div>
  )
}

export default Receipt

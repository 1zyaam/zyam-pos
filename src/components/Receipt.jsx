// ZYAM POS v2 — Receipt (DESIGN-BRIEF §9.6): first-class screen.
// White thermal-print style (white bg + dark ink even inside the dark app),
// outer element id `print-area`. Branding + NTN/footer + FBR QR trust mark.
// Downloadable standalone HTML receipt (receipt-<order_no>.html).
import { t, formatMoney, formatDate, formatTime } from '../lib/i18n/index.js'
import { Button } from './Button.jsx'
import { Icon } from './icons.jsx'
import { ReceiptQr } from './vectors.jsx'

export function Receipt({ order, business, onNewOrder, onVoid, onPrint }) {
  if (!order) return null
  const branding = business?.branding || {}
  const lines = order.items || order.order_items || []
  const paid = order.status === 'paid' ? order.total : 0
  const balance = (order.total || 0) - paid
  // Customer phone: v2 orders carry customer_phone, Phoenix orders carry
  // customerPhone. The BUSINESS's own WhatsApp number is never used here —
  // the receipt goes to the customer, not the shop.
  const phone = receiptPhone(order)
  const waUrl = phone ? `https://wa.me/${phone}?text=${encodeURIComponent(buildReceiptMessage(order, business))}` : null
  const smsUrl = phone ? `sms:${phone}?body=${encodeURIComponent(buildReceiptMessage(order, business))}` : null
  return (
    <div>
      <div id="print-area" className="receipt-print mx-auto w-full max-w-[320px] rounded-lg border border-line p-5 text-[#111111]" style={{ fontFamily: "'Manrope', sans-serif" }}>
        <div className="flex flex-col items-center text-center">
          <svg viewBox="0 0 40 40" width="40" height="40" aria-label="ZYAM POS logo" className="rounded-lg">
            <rect width="40" height="40" rx="8" fill="#C6F135" />
            <path d="M12 13 h16 v3.5 L17.5 27 H28 v-3.5 H15" fill="none" stroke="#101613" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" transform="translate(0,1)" />
          </svg>
          <div className="mt-2 text-[16px] font-bold">{business?.name || 'ZYAM POS'}</div>
          {business?.phone && <div className="text-[12px]">{business.phone}</div>}
          {business?.address && <div className="text-[12px]">{business.address}</div>}
          {business?.ntn_strn && <div className="text-[12px]">NTN/STRN: {business.ntn_strn}</div>}
        </div>
        <div className="my-3 border-t border-dashed border-[#999]" />
        <div className="flex justify-between text-[12px]">
          <span>{branding.invoice_prefix || 'INV-'}{order.order_no}</span>
          <span>{formatDate(order.created_at)} {formatTime(order.created_at)}</span>
        </div>
        {order.delivery_address && (
          <div className="mt-1 text-[12px]"><span className="font-bold">{t('orders.deliveryAddress')}: </span>{order.delivery_address}{order.rider_name ? ` · ${order.rider_name}` : ''}</div>
        )}
        {order.status === 'voided' && <div className="mt-1 text-center text-[13px] font-bold text-[#DC2626]">— VOIDED —</div>}
        <div className="my-3 border-t border-dashed border-[#999]" />
        {lines.map((l, i) => (
          <div key={i} className="flex justify-between text-[13px] py-0.5">
            <span>{l.qty} × {l.name}</span>
            <span>{formatMoney(l.line_total ?? l.price * l.qty)}</span>
          </div>
        ))}
        <div className="my-3 border-t border-dashed border-[#999]" />
        <div className="space-y-1 text-[13px]">
          <div className="flex justify-between"><span>{t('receipt.subtotal')}</span><span>{formatMoney(order.subtotal)}</span></div>
          {(order.discount || 0) > 0 && <div className="flex justify-between"><span>{t('receipt.discount')}</span><span>−{formatMoney(order.discount)}</span></div>}
          {branding.show_tax !== false && <div className="flex justify-between"><span>{t('receipt.tax')}</span><span>{formatMoney(order.tax)}</span></div>}
          <div className="flex justify-between text-[18px] font-bold"><span>{t('receipt.total')}</span><span>{formatMoney(order.total)}</span></div>
          <div className="flex justify-between"><span>{t('receipt.paid')}</span><span>{formatMoney(paid)}</span></div>
          {balance > 0 && <div className="flex justify-between font-bold text-[#DC2626]"><span>{t('receipt.balanceDue')}</span><span>{formatMoney(balance)}</span></div>}
          {Array.isArray(order.payments) && order.payments.length > 1 ? (
            <>
              <div className="flex justify-between"><span>{t('receipt.method')}</span><span>{t('splitPay.splitPayment')}</span></div>
              {order.payments.map((p, i) => (
                <div key={i} className="flex justify-between text-[12px]"><span className="pl-3">{splitMethodName(p.method)}</span><span>{formatMoney(p.amount)}</span></div>
              ))}
            </>
          ) : order.payment_method ? (
            <div className="flex justify-between"><span>{t('receipt.method')}</span><span>{order.payment_method}</span></div>
          ) : null}
        </div>
        <div className="my-3 border-t border-dashed border-[#999]" />
        <div className="flex flex-col items-center gap-1 text-center text-[12px]">
          <ReceiptQr value={`${business?.name || 'ZYAM'}-INV-${order.order_no}`} size={84} />
          <div>{t('receipt.fbrQr')}</div>
          {branding.receipt_footer && <div className="mt-1">{branding.receipt_footer}</div>}
          <div className="mt-1">{t('receipt.thanks')}</div>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        {onPrint && <Button variant="secondary" icon={<Icon.printer size={16} />} onClick={onPrint}>{t('receipt.print')}</Button>}
        <Button variant="secondary" icon={<Icon.download size={16} />} onClick={() => downloadReceipt(order, business)}>{t('receipt.download')}</Button>
        {waUrl ? (
          <a href={waUrl} target="_blank" rel="noreferrer"
            className="pressable inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border border-line bg-card px-4 text-[15px] font-semibold text-ink hover:text-limetext">
            <Icon.whatsapp size={16} /> {t('receipt.sendWhatsapp')}
          </a>
        ) : (
          <Button variant="secondary" disabled icon={<Icon.whatsapp size={16} />}>{t('receipt.sendWhatsapp')}</Button>
        )}
        {smsUrl ? (
          <a href={smsUrl}
            className="pressable inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border border-line bg-card px-4 text-[15px] font-semibold text-ink hover:text-limetext">
            {t('receipt.sendSms')}
          </a>
        ) : (
          <Button variant="secondary" disabled>{t('receipt.sendSms')}</Button>
        )}
        {onVoid && order.status !== 'voided' && <Button variant="danger" onClick={onVoid}>{t('receipt.voidOrder')}</Button>}
        {onNewOrder && <Button onClick={onNewOrder}>{t('receipt.newOrder')}</Button>}
      </div>
      {!phone && <p className="mt-2 text-center text-[13px] text-ink2">{t('receipt.noPhone')}</p>}
      {phone && <p className="mt-2 text-center text-[13px] text-ink2">{t('receipt.sendTo', { phone: `+${phone}` })}</p>}
    </div>
  )
}

/** Readable label for a payment-method code on split-payment receipts. */
const SPLIT_METHOD_LABELS = { cash: 'Cash', card: 'Card', easypaisa: 'Easypaisa', jazzcash: 'JazzCash', raast: 'Raast', udhaar: 'Udhaar', points: 'Points', bank: 'Bank' }
const splitMethodName = (m) => SPLIT_METHOD_LABELS[String(m || '').toLowerCase()] || String(m || '')

/** Customer phone in international digits (wa.me / sms: need this), or null.
 *  Pakistani numbers starting with 0 become 92…; anything else is passed
 *  through digits-only. Returns null when the order has no phone — callers
 *  must disable the send actions, never invent a number. */
export function receiptPhone(order) {
  const raw = order?.customer_phone || order?.customerPhone || order?.phone || null
  if (!raw) return null
  const digits = String(raw).replace(/\D/g, '')
  if (!digits) return null
  if (digits.startsWith('92')) return digits
  if (digits.startsWith('0')) return `92${digits.slice(1)}`
  return digits
}

/** Plain-text receipt for WhatsApp / SMS: business, order no., items, totals. */
export function buildReceiptMessage(order, business) {
  const branding = business?.branding || {}
  const lines = (order.items || order.order_items || []).map((l) =>
    `${l.qty} × ${l.name} — ${formatMoney(l.line_total ?? l.lineTotal ?? (l.price || 0) * (l.qty || 0))}`).join('\n')
  const paid = order.status === 'paid' ? order.total : 0
  const balance = (order.total || 0) - paid
  const out = [
    `${business?.name || 'ZYAM POS'}`,
    `${t('receipt.title')} ${(branding.invoice_prefix || 'INV-')}${order.order_no}`,
    `${formatDate(order.created_at || order.date)}${order.time ? ` ${order.time}` : ''}`,
    '—',
    lines,
    '—',
    `${t('receipt.subtotal')}: ${formatMoney(order.subtotal)}`,
  ]
  if ((order.discount || 0) > 0) out.push(`${t('receipt.discount')}: −${formatMoney(order.discount)}`)
  if (branding.show_tax !== false) out.push(`${t('receipt.tax')}: ${formatMoney(order.tax)}`)
  out.push(`${t('receipt.total')}: ${formatMoney(order.total)}`)
  out.push(`${t('receipt.paid')}: ${formatMoney(paid)}`)
  if (balance > 0) out.push(`${t('receipt.balanceDue')}: ${formatMoney(balance)}`)
  if (Array.isArray(order.payments) && order.payments.length > 1) {
    out.push(`${t('receipt.method')}: ${t('splitPay.splitPayment')}`)
    order.payments.forEach((p) => out.push(`  ${splitMethodName(p.method)}: ${formatMoney(p.amount)}`))
  } else if (order.payment_method || order.paymentMethod) out.push(`${t('receipt.method')}: ${order.payment_method || order.paymentMethod}`)
  out.push(branding.receipt_footer || t('receipt.thanks'))
  return out.join('\n')
}

export function downloadReceipt(order, business) {
  const lines = (order.items || order.order_items || []).map((l) => `<tr><td>${l.qty} × ${l.name}</td><td style="text-align:right">${formatMoney(l.line_total ?? l.price * l.qty)}</td></tr>`).join('')
  const splitRows = Array.isArray(order.payments) && order.payments.length > 1
    ? order.payments.map((p) => `<p>${splitMethodName(p.method)}: ${formatMoney(p.amount)}</p>`).join('')
    : ''
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>receipt-${order.order_no}</title><style>body{font-family:'Manrope',Arial,sans-serif;width:80mm;margin:0 auto;color:#111}h1{font-size:16px;text-align:center}table{width:100%;font-size:13px}.tot{font-weight:bold;font-size:18px}</style></head><body><h1>${business?.name || 'ZYAM POS'}</h1><p style="text-align:center">${business?.phone || ''}<br>${business?.address || ''}</p><hr><table>${lines}</table><hr><p>${t('receipt.subtotal')}: ${formatMoney(order.subtotal)}</p><p>${t('receipt.tax')}: ${formatMoney(order.tax)}</p><p class="tot">${t('receipt.total')}: ${formatMoney(order.total)}</p>${splitRows}<p>${business?.branding?.receipt_footer || t('receipt.thanks')}</p></body></html>`
  const blob = new Blob([html], { type: 'text/html' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `receipt-${order.order_no}.html`
  a.click()
  URL.revokeObjectURL(a.href)
}

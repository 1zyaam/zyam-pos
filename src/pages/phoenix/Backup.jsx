// ZYAM POS v4 — Studio: Backup. One card + a real working download: the
// full phx store as a multi-sheet .xlsx file (zyam-pos-backup-YYYY-MM-DD.xlsx).
import { useState } from 'react'
import * as XLSX from 'xlsx'
import { t } from '../../lib/i18n/index.js'
import { usePhxStore, phxSnapshot } from '../../lib/phoenix.js'
import { Icon } from '../../components/icons.jsx'
import { Button } from '../../components/Button.jsx'
import { pushToast } from '../../components/feedback.jsx'
import { PhxPageHead, PhxCard } from '../../components/phx.jsx'
import { TODAY } from './studio-shared.jsx'

export default function Backup() {
  const { store } = usePhxStore()
  const [downloading, setDownloading] = useState(false)
  const download = () => {
    setDownloading(true)
    try {
      const snapshot = phxSnapshot()
      const wb = XLSX.utils.book_new()
      const sheets = {
        Orders: (snapshot.orders || []).map((o) => ({
          Order: o.orderNo, Date: o.date, Time: o.time, Customer: o.customerName,
          Phone: o.customerPhone || '', Status: o.status, Channel: o.channel,
          Items: (o.items || []).map((l) => `${l.name} ×${l.qty}`).join('; '),
          Subtotal: o.subtotal, Discount: o.discount, Total: o.total,
          Advance: o.advancePaid, BalanceDue: o.balanceDue,
          Payment: o.paymentMethod, PaymentStatus: o.paymentStatus,
        })),
        Products: (snapshot.products || []).map((p) => ({
          Name: p.name, Category: p.category, Type: p.type, Price: p.price,
          Cost: p.cost, Stock: p.stock, Active: p.active ? 'Yes' : 'No',
        })),
        Customers: (snapshot.customers || []).map((c) => ({
          Name: c.name, Phone: c.phone, Address: c.address || '',
          Balance: c.balance || 0, LifetimeSpent: c.lifetimeSpent || 0, Points: c.points || 0,
        })),
        Materials: (snapshot.materials || []).map((m) => ({
          Name: m.name, Unit: m.unit, Qty: m.qty, CostPerUnit: m.costPerUnit, Value: m.value,
        })),
        Expenses: (snapshot.expenses || []).map((e) => ({
          Date: e.date, Category: e.category, Amount: e.amount,
          PaidFrom: e.paidFrom || '', Note: e.note || '',
        })),
        Staff: (snapshot.staff || []).map((s) => ({
          Name: s.name, Username: s.username, Role: s.role, Active: s.active ? 'Yes' : 'No',
        })),
        Vouchers: (snapshot.vouchers || []).map((v) => ({
          Date: v.date, Kind: v.kind, For: v.for, Amount: v.amount, PaidBy: v.paidBy || '',
        })),
        KhataLedger: (snapshot.khataLedger || []).map((k) => ({
          Date: k.date, CustomerId: k.customerId, Kind: k.kind, Amount: k.amount, Note: k.note || '',
        })),
      }
      for (const [name, rows] of Object.entries(sheets)) {
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), name)
      }
      XLSX.writeFile(wb, `zyam-pos-backup-${TODAY}.xlsx`)
      pushToast(t('phx.backup.downloaded'), { success: true })
    } finally {
      setTimeout(() => setDownloading(false), 600)
    }
  }
  const counts = [
    { label: t('phx.backup.countProducts'), n: store.products.length },
    { label: t('phx.backup.countOrders'), n: store.orders.length },
    { label: t('phx.backup.countCustomers'), n: store.customers.length },
    { label: t('phx.backup.countStaff'), n: store.staff.length },
    { label: t('phx.backup.countMaterials'), n: store.materials.length },
    { label: t('phx.backup.countSuppliers'), n: store.suppliers.length },
  ]
  return (
    <div>
      <PhxPageHead title={t('phx.nav.backup')} subtitle={t('phx.backup.subtitle')} icon={Icon.download} />
      <PhxCard title={t('phx.backup.cardTitle')}>
        <p className="max-w-2xl text-[14px] leading-relaxed text-ink2">{t('phx.backup.cardBody')}</p>
        <div className="stagger mt-4 grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {counts.map((c) => (
            <div key={c.label} className="rounded-xl bg-elevated p-3 text-center">
              <p className="tabular text-[20px] font-bold text-ink">{c.n}</p>
              <p className="mt-0.5 text-[12px] text-ink2">{c.label}</p>
            </div>
          ))}
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Button loading={downloading} icon={<Icon.download size={16} />} onClick={download}>{t('phx.backup.download')}</Button>
          <span className="flex items-center gap-1.5 text-[13px] text-ink2"><Icon.shield size={15} className="text-lime" />{t('phx.backup.note')}</span>
        </div>
        <p className="mt-3 text-[13px] text-ink2">{t('phx.backup.includes')}</p>
      </PhxCard>
    </div>
  )
}

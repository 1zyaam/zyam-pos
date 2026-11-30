import { useState } from 'react'
import { checkAccess, placeOrder } from '../../lib/api'

// Phase 1 shell: demo cart with Ali's Cafe menu (same verified prices as the
// artifact). When the backend is configured, "Place order" calls place_order()
// — the server prices, applies the best deal and records real costs.
const DEMO_MENU = [
  { id: 'zinger', name: 'Zinger Burger', price: 450 },
  { id: 'chicken-burger', name: 'Chicken Burger', price: 350 },
  { id: 'biryani', name: 'Chicken Biryani', price: 450 },
  { id: 'karahi', name: 'Chicken Karahi', price: 1400 },
  { id: 'fries', name: 'Fries', price: 200 },
  { id: 'drink', name: 'Cold Drink', price: 100 },
  { id: 'chai', name: 'Kashmiri Chai', price: 180 },
  { id: 'naan', name: 'Naan', price: 30 },
]

export default function Billing() {
  const [cart, setCart] = useState({})
  const [msg, setMsg] = useState('')

  const add = (item) => setCart((c) => ({ ...c, [item.id]: (c[item.id] || 0) + 1 }))
  const lines = DEMO_MENU.filter((m) => cart[m.id]).map((m) => ({ ...m, qty: cart[m.id] }))
  const total = lines.reduce((s, l) => s + l.price * l.qty, 0)

  async function checkout() {
    if (lines.length === 0) return
    setMsg('Placing order… (server prices it — client prices are never trusted.)')
    try {
      const res = await placeOrder({
        p_business_id: 'demo',
        p_items: lines.map((l) => ({ product_id: l.id, qty: l.qty })),
        p_payments: [{ method: 'cash', amount: total }],
      })
      setMsg(`Order placed — server total Rs ${res?.total ?? total}.`)
      setCart({})
    } catch (err) {
      setMsg(`Could not place order: ${err.message} (demo mode — connect the backend first.)`)
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="font-display text-3xl font-extrabold">Billing — Ali's Cafe (demo)</h1>
      <p className="mt-1 text-white/60">Search-first, keyboard-friendly. Arrow keys + Enter add items (Phase 2).</p>
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="grid gap-3 sm:grid-cols-2 lg:col-span-2">
          {DEMO_MENU.map((m) => (
            <button key={m.id} onClick={() => add(m)} className="rounded-2xl bg-midnight-card p-4 text-left hover:outline hover:outline-lime">
              <div className="font-semibold">{m.name}</div>
              <div className="tnum mt-1 text-lime">Rs {m.price}</div>
            </button>
          ))}
        </div>
        <div className="rounded-2xl bg-midnight-card p-4">
          <h2 className="font-bold">Order</h2>
          {lines.length === 0 && <p className="mt-2 text-sm text-white/50">Tap items to add them.</p>}
          {lines.map((l) => (
            <div key={l.id} className="mt-2 flex justify-between text-sm">
              <span>{l.qty} × {l.name}</span>
              <span className="tnum">Rs {l.price * l.qty}</span>
            </div>
          ))}
          <div className="mt-4 flex justify-between border-t border-white/10 pt-3 font-bold">
            <span>Total</span>
            <span className="tnum text-lime">Rs {total}</span>
          </div>
          <button onClick={checkout} className="mt-4 w-full rounded-full bg-lime py-3 font-bold text-ink">
            Complete payment (Cash)
          </button>
          {msg && <p className="mt-3 text-sm text-white/70">{msg}</p>}
        </div>
      </div>
      <p className="mt-6">
        <a href="#/pos" className="text-lime">← Back to dashboard</a>
      </p>
    </div>
  )
}

// Phase 1 shell — dashboard KPIs come from Supabase in Phase 2a.
// Values below are the artifact's verified demo numbers (Ali's Cafe).
export default function Dashboard() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="font-display text-3xl font-extrabold">Dashboard — Ali's Cafe</h1>
      <p className="mt-1 text-white/60">Live KPIs wire up in Phase 2a (Supabase realtime).</p>
      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ['Today’s sale', 'Rs 3,571'],
          ['Orders today', '3'],
          ['Low stock', 'Cheese, Buns'],
          ['Pending orders', '2'],
        ].map(([label, value]) => (
          <div key={label} className="rounded-2xl bg-midnight-card p-4">
            <div className="text-sm text-white/60">{label}</div>
            <div className="tnum mt-1 text-2xl font-bold text-lime">{value}</div>
          </div>
        ))}
      </div>
      <div className="mt-6 flex flex-wrap gap-3">
        <a href="#/pos/billing" className="rounded-full bg-lime px-5 py-3 font-bold text-ink">Open billing →</a>
        <a href="#/" className="rounded-full border border-white/20 px-5 py-3 font-semibold">Back to website</a>
      </div>
    </div>
  )
}

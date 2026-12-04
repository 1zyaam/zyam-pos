# ZYAM POS v2 — from-scratch rebuild

**Brand:** ZYAM POS (ALL CAPS) · Midnight `#0F0F0F` + Lime `#C6F135` · Rs 1,500/month · 7-day free trial, no card · freeze-never-delete.
**Stack:** React 19 + Vite 6 + Tailwind v4 + Supabase (project `uxjpxzsyiyvdwwhhmezg`, migrations 003–014, read-only reference in `src/supabase/`). Charts are hand-rolled SVG (zero chart dependency — documented deviation from ARCHITECTURE §1, which allowed "Recharts or equivalent light chart lib").
**Design authority:** `design/DESIGN-BRIEF.md` + `design/ARCHITECTURE.md`. Parity checklist: `research/feature-inventory-parity.md`.

## Run

```bash
npm install
cp .env.example .env.local   # VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY
npm run dev                  # http://localhost:5173
npm run build                # production build (hash routing, lazy chunks)
npm run verify:i18n          # i18n 0-gap audit (en vs ur)
```

## Routes (hash routing — 23 routes)

`#/` landing · `#/signup` · `#/login` · `#/pin/<slug>` · `#/s/<slug>` school site · `#/order/<slug>` order web · `#/apply/<slug>` admission · `#/pos` dashboard · `#/pos/billing` (+`?table=`) · `#/pos/tables` · `#/pos/kot` · `#/pos/orders` · `#/pos/inventory` · `#/pos/customers` · `#/pos/staff` · `#/pos/deals` · `#/pos/reports` · `#/pos/accounts` · `#/pos/settings` · `#/pos/students` · `#/pos/fees` · `#/pos/teachers` · `#admin` **and** `#/admin` (both work; no link in the app points to admin).

## Demo trial

Landing → "Try the demo" → Business Name + Username/Email + Password → popup → dashboard directly. No OTP, no email verification, no PIN. Demo runs on a local-only data layer (`src/lib/demo.js`) with realistic Pakistani sample data; **zero server writes**. Persistent demo banner on every screen with WhatsApp CTA **+92 310 8184225**.

## Rules enforced in code

- No entrance/stagger/fade-up animation on any data screen (no such keyframes exist in the codebase).
- Every text/background pair ≥ 4.5:1 in both themes (tokens in `src/theme/tokens.css` — the only place hex lives).
- Money rules never in the client: server RPCs re-price/re-compute; client totals are labelled estimates.
- Demo data strictly separated from real data. PIN hashes / passwords never reach the browser.
- KOT always dark, receipt always white, order web light by default (functional exceptions).

## Caveats / open confirmations (for Zyam)

- WhatsApp number: the brief specifies **+92 310 8184225** (demo-trial order); v1 landing used +92 320 0025667. The build uses +92 310 8184225 everywhere and does not mix the two — **needs his confirmation**.
- PIN lockout threshold/duration (`pin_locked`), `place_customer_order` order type, demo login credentials — `[VERIFY]` items from parity §15, not yet confirmed.
- `[GAP]` items NOT built (per brief §12, deferred): add-table UI, student edit/delete, voucher-creation UI, admissions-approval UI, salary-payment UI, System Two distinct UI, suppliers/purchases UI, mode-specific screens beyond the school tab set.

## Verification

See `verification/BUILD-LOG.md` for the build + verification log and screenshots (360/768/1280 per page).

# Zyam POS — standalone (Cloudflare Pages + Supabase)

Online point-of-sale web app for Pakistani businesses — 19 business modes,
billing, KOT, inventory, school management, master admin panel.
By **Zyam Tech Agency** (Wajid Ali, Faisalabad). Rs 1,500/month, 7-day free trial, no card.

> **Phase 1 scaffold** — plan + skeleton + full database schema. The 19 modes are
> NOT rebuilt yet; see `../PLAN.md` §11 for the Phase 2+ roadmap.

## Stack (all free tier, no card)

| Part | Choice |
|---|---|
| Frontend | Vite + React 19 + Tailwind v4 → **Cloudflare Pages** (free, unlimited static requests) |
| Backend | **Supabase** free tier (Postgres 500 MB, 1 GB storage, 50k MAU) |
| Code | GitHub `1zyaam/zyam-pos` (public) |
| Auth | Supabase Auth (clients) + token-based master admin (see § Admin) |

**Accounts — FINAL decision (2026-11-30 ~18:37 PKT):** NEW Supabase account AND
NEW Cloudflare account, BOTH with `zyam.techagency@gmail.com`. Zyam Web stays on
the OLD Supabase account (project ref `qiawyevztsvmujzvhuvi`) — untouched, nothing mixes.
Free tier allows 2 projects per account, so POS is project #1 on the new account.

## Quick start (local dev)

```bash
npm install
cp .env.example .env   # fill VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY
npm run dev            # http://localhost:5173
npm run build          # -> dist/ (what Cloudflare Pages deploys)
```

## Deploy

Full steps: `../PLAN.md` §8. Short version:

1. **GitHub** — create repo `1zyaam/zyam-pos` (public, no README — one is here),
   then `git push -u origin main` (needs `gh auth login` once, or a PAT).
2. **Supabase** — sign in to the NEW account (`zyam.techagency@gmail.com`) →
   New project `zyam-pos`, region **South Asia (Mumbai)** → SQL Editor → run
   `supabase/schema.sql`, then `supabase/seed.sql` → Storage → bucket `logos`
   (Public ON) → copy Project URL + anon key.
3. **Cloudflare Pages** — sign in to the NEW account (`zyam.techagency@gmail.com`) →
   Workers & Pages → Connect to Git → `1zyaam/zyam-pos` → Framework **Vite**,
   Build `npm run build`, Output `dist` → env vars `VITE_SUPABASE_URL`,
   `VITE_SUPABASE_ANON_KEY` → Deploy → live at `https://zyam-pos.pages.dev`.

## Admin

There is **no admin button** anywhere in the app. Open `https://<your-site>/#admin`
and log in. First-time setup (run in Supabase SQL Editor, typing YOUR OWN password):

```sql
insert into public.admin_auth (username, password_hash)
values ('admin', crypt('CHOOSE_A_STRONG_PASSWORD_HERE', gen_salt('bf')));
```

Never put a real password in chat, in a file, or in git.

## Security model (the short version)

Money/stock/ownership rules live in Postgres `SECURITY DEFINER` functions
(`supabase/schema.sql`) — never in the browser. The server prices orders from
its own products table, applies the best single deal, records real line costs,
restores stock exactly on void, derives "paid" only from recorded payments,
locks logins after 5 wrong attempts (15 min), and checks ownership on every
mutation. Full mapping: `../PLAN.md` §6.

## Free-tier watch-outs

- Supabase free projects **pause after 7 days of inactivity** — open the
  dashboard weekly or add a keep-alive check; paid plans don't pause.
- Public repo — `.env` is git-ignored; the service_role key must NEVER be in
  the frontend or the repo.
- Demo data: Ali's Cafe + Bright Future School (`supabase/seed.sql`).
  Demo staff PIN is `1234` — change it after deploy.

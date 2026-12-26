# Shop Ledger — Global Multi-Sector Business SaaS

Multi-user accounting & job-tracking SaaS for small businesses. 7 languages (EN TR RU DE FR ES AR, RTL ready),
sector-specific workspaces (Tailor / Dry cleaning / Technical service / Shoe repair), day/month close, Z-report,
Excel/Word/PDF export, backup, AI assistant.

- App: `/app` — ledger + assistant (login REQUIRED, per-user isolated data)
- Sector pick (first login): `/secim` — account page: `/hesabim` (profile, subscription, business field)
- Landing + pricing: `/` — billing: **Polar** (`/api/billing/*`, webhook `/api/billing/polar-webhook`)
- AI: Groq primary, Ollama local, HuggingFace fallback (`src/lib/hf.ts`)
- DB: PostgreSQL via `DATABASE_URL` (production: Neon; local dev: local Postgres).
  Auth + all business data are DB-based and tenant-isolated (`user_id` on every row, enforced server-side).

## Architecture (multi-tenant)

- `src/lib/tenant.ts` — `resolveDb()`: the single gate for ALL data routes. No valid session → 401 gate.
- `src/lib/user-data.ts` — tenant-scoped data layer: every query filtered by `user_id = session userId`.
- `src/db/ensure-business-tables.ts` — idempotent DDL: business tables + `user_id`/`sector` columns +
  sector-specific tables (`teknik_servis_isleri`, `ayakkabi_isleri`, `kullanici_ayarlar`).
- Legacy desktop file data (`%APPDATA%/TailorLedger/data`) is imported ONCE into the first workspace
  (single-owner safe migration; nothing is deleted, multi-user DBs never auto-assign orphans).
- Lemon Squeezy is fully retired: `/api/billing/webhook` returns 410, `src/lib/billing.ts` removed.

## Run

```bash
npm install
cp .env.example .env.local  # fill keys, never commit .env.local
# Local dev DB (example): DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/tailor_ledger_dev
npm run dev
```

Tables are created automatically on first use (no migration step needed).

## Tests

```bash
node scripts/test-saas-e2e.mjs        # full acceptance suite (45 checks: auth, isolation, sectors, Polar)
node scripts/test-polar-webhook.mjs   # Polar webhook signature/plan-sync suite (server must be running)
node scripts/verify-polar.mjs         # verifies Polar product IDs against the live API
```

## Deploy (Vercel)

1. Push this folder to GitHub (private).
2. Vercel → New Project → import.
3. Env vars: `DATABASE_URL` (Neon), `AUTH_SECRET`, `ADMIN_EMAIL`, `GROQ_API_KEY`, `HUGGINGFACE_API_KEY`,
   `POLAR_ACCESS_TOKEN`, `POLAR_WEBHOOK_SECRET`, `NEXT_PUBLIC_APP_URL`.
4. Polar dashboard → Webhooks: `https://YOUR-DOMAIN/api/billing/polar-webhook` (format=raw, api_version=2026-10).

## Notes

- `.env.local`, `data/*.json`, `*.log` are gitignored.
- Production uses Postgres (Vercel filesystem is ephemeral). The old "no-DB local mode" is removed:
  without `DATABASE_URL` the app shows a setup notice instead of an unauthenticated shared panel.

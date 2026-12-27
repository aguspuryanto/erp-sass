# e-ERP SaaS — Starter Boilerplate

Starter project for a hybrid retail/wholesale/production ERP using FIFO inventory valuation, SaaS multi-tenancy, Next.js, Supabase, PWA and Capacitor Android.

## 1. Prerequisites
- Node.js 20+
- npm
- Supabase project
- Android Studio + Android SDK (for Android build)

## 2. Install
```bash
npm install
cp .env.example .env.local
```
Fill Supabase URL and anon key. Never put the service-role key in a `NEXT_PUBLIC_` variable.

## 3. Database
Apply migrations in order:
1. `supabase/migrations/0001_core_saas.sql`
2. `supabase/migrations/0002_fifo_functions.sql`

Use Supabase CLI (`supabase db push`) or SQL Editor. Review migrations in staging before production.

## 4. Auth and tenant onboarding
- Create user accounts through Supabase Auth.
- Tenant and first owner membership must be provisioned by a trusted server-side onboarding endpoint/Edge Function.
- Do not allow browser clients to insert their own owner membership.
- A production onboarding function must validate email/session, create tenant, create owner membership and seed COA in one transaction.
- Dashboard currently displays the first active membership; add a tenant switcher before enabling multi-company users.

## 5. Run
```bash
npm run dev
```
Open http://localhost:3000. Login requires an existing Supabase Auth user and active tenant membership.

## 6. PWA
The starter includes a web manifest, service worker and installable shell. Add real PNG icons at:
- `public/icons/icon-192.png`
- `public/icons/icon-512.png`

The service worker caches the application shell only. It does **not** cache authenticated API responses or financial records. Offline transaction capture requires the IndexedDB outbox, idempotency keys, conflict handling and server-side posting RPC described below.

## 7. Android with Capacitor
For a static Capacitor package, configure Next.js static export (`output: "export"`) and build a static-compatible route set. Authenticated dynamic server routes require a hosted web app or a separate native API architecture. For this starter, the recommended Android approach is a Capacitor shell loading the deployed HTTPS app:
1. Deploy Next.js to HTTPS hosting.
2. Set `server.url` in `capacitor.config.ts` to the deployed URL for development/testing (do not ship live-reload settings as production defaults).
3. `npx cap add android`
4. `npx cap sync android`
5. `npx cap open android`
6. Build signed APK/AAB in Android Studio.

Do not combine `output: "export"` with server-side auth routes without redesigning auth/API. Choose hosted web shell for this SaaS starter.

## 8. Security model
- Every business table has `tenant_id`.
- RLS checks active membership through `is_tenant_member`.
- Membership writes are revoked from authenticated browser clients.
- Never trust a tenant ID supplied by a browser without checking membership.
- Service role key is server-only and bypasses RLS; restrict its use to trusted server functions.
- Add role-specific authorization checks in server actions/RPCs; RLS membership isolation alone is not role authorization.

## 9. FIFO and accounting rules
- Every posted goods receipt creates an inventory movement and FIFO cost layer.
- Every posted sale consumes oldest available FIFO layers using `consume_fifo`.
- Posting must run atomically in a single PostgreSQL transaction: validate document, lock stock, consume FIFO layers, write movement, update balance, write balanced journal, mark source posted.
- Do not expose `consume_fifo` directly to browser clients.
- Never edit posted documents. Use reversal/return documents and audit logs.
- For production: issue raw materials (FIFO consumption) and receive finished goods with calculated production cost (material + labor + overhead allocation).

## 10. Implementation roadmap
### Phase 1 — Core SaaS
Tenant onboarding, tenant switcher, role/permission matrix, branch/warehouse, product master, customer/supplier, audit trail.
### Phase 2 — Sales and purchasing
POS, cashier shifts, promotions, sales returns, purchase orders, goods receipt, supplier returns, receivables/payables.
### Phase 3 — Inventory FIFO
Atomic receipt/sale posting, transfers, stock count, FIFO valuation reports, low-stock alerts.
### Phase 4 — Accounting
COA templates, journal posting RPCs, general ledger, trial balance, P&L, balance sheet, cash flow, period close.
### Phase 5 — Production and HR
BOM, work orders, material issue, finished goods receipt, attendance, overtime, payroll and payslips.
### Phase 6 — Offline and Android
IndexedDB outbox, idempotency keys, retry queue, conflict UI, barcode camera, printer integration, Capacitor packaging.

## 11. Production blockers before go-live
This is a foundation, not a complete accounting/ERP product. Before real transactions:
- Implement and test trusted tenant onboarding.
- Add role-aware server authorization and granular RLS.
- Add document line validation and atomic posting RPCs.
- Add payment allocation, tax configuration and invoice numbering.
- Add journal balance enforcement and fiscal period locks.
- Add comprehensive tests, backup/restore drills and audit review.
- Validate Indonesian tax/payroll/accounting requirements with qualified professionals.

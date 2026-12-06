# ServeIQ — Active Feature Documentation

> **Status:** current as of 3 December 2026
> **Scope:** features that are built and live in the codebase today. Planned roadmap items and decommissioned features are deliberately excluded from the main body; they are listed in [§7 Accuracy notes](#7-accuracy-notes--discrepancies).
> **Source of truth:** the running code (`backend/apps/api/src`, `apps/`, `libs/`). Several older documents in this repository describe features that no longer exist — see [§7](#7-accuracy-notes--discrepancies) before quoting any other doc.

---

## 1. What ServeIQ does

ServeIQ is a cloud restaurant management and point-of-sale platform. It covers the full life of a table: seating a guest, taking and approving orders, routing items to kitchen stations, tracking preparation, billing and taking payment, and following the guest experience afterwards. It also runs the surrounding operations — reservations, delivery riders, inventory, shifts, staff scheduling, analytics and subscriptions — across multiple branches of one business.

Three connected applications make up the product:

| Application                                  | Used by                             | What it does                                                                                                                                   |
| -------------------------------------------- | ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| **Admin / management portal** (`apps/admin`) | Owners, managers, super-admins      | Floor plan, menu, staff, orders, kitchen display, bills, reservations, riders, inventory, shifts, analytics, settings, platform administration |
| **Waiter terminal** (`apps/waiter`)          | Waiters, supervisors, chefs, riders | Table service, ordering, tab and bill handling, payments, supervisor approval queue, kitchen display, waiter calls                             |
| **Guest app** (`apps/public-menu`)           | Customers, no login                 | QR-code menu, online ordering, live order tracking, payment, table-call, reviews, table reservations                                           |

Supporting pieces: a NestJS/PostgreSQL backend, shared Angular libraries (`libs/shared`), an Astro marketing site (`marketing/`), and a PWA/offline sync engine for the waiter terminal.

---

## 2. Active features by domain

### 2.1 Floor and table management

- Live floor view with table statuses: **available / occupied / reserved / out of service**, plus a **VIP** flag and capacity.
- Open a **tab** against a table with customer name, party size and waiter assignment; tabs can also be takeaway (no table).
- **Transfer** a tab to another table and **merge** tabs (permission-gated).
- Force-release a table and void its open tab.
- Close a tab when payment is complete, with the table returning to the floor.
- Each branch has a downloadable **QR code** that opens its public menu and can carry a table ID for dine-in orders.
- Table number resolution for guests (`?number=`) and a unique branch + table-number constraint.

### 2.2 Ordering and kitchen workflow

- Menu items are added to a tab as individual line items with prices snapshotted at the time of order, quantity, **round number**, and modifier options.
- Order lifecycle states include `pending_supervisor_approval`, approved, preparing, ready for pickup, out for delivery and delivered; declined and cancelled states are recorded with actor and timestamp.
- **Supervisor approval queue** with approve / decline and countdown timers.
- **Department routing** — items can be assigned to kitchen departments (stations) and appear on the relevant display.
- **Kitchen Display System (KDS)** with two views: the admin `/app/kds` board and the waiter/chef `/chef` screen. Chefs claim orders (`accept`), which starts a prep timer, then `bump` to mark ready. Includes station filters, mute-alerts, kitchen crew availability and chef history.
- KDS is controlled by the per-branch `kds_enabled` flag; when it is off, orders use the standard supervisor-approval path and the chef screen shows a "KDS is off for this branch" notice.
- An order-timer job runs every 30 seconds, moves expired orders to _ready for pickup_, broadcasts realtime updates and creates dispatch deliveries automatically.
- Modifiers (option groups and choices), units, menu categories and CSV menu import (≤2 MB) are supported.
- Waiters can edit quantities, void items and add items after a tab is open. Supervisors can see and assign all waiters' orders.

### 2.3 Billing and payments

- Generate a bill from a tab; apply discounts with configurable minimum-order thresholds and a below-cost warning.
- Centralised money maths: subtotal → service charge → tax on subtotal → delivery fee for dispatch orders → minus discount, floored at zero. All money is stored as integer **kobo**.
- Payment methods: **cash, card, transfer, USSD and POS terminal**, plus webhook-confirmed payments through **Moniepoint** and **OPay** and a configurable provider catalogue.
- **Cash-intent / counter confirmation** — prepaid takeaway orders are held as `pending_payment_approval` until a supervisor confirms cash at the counter (released straight to the kitchen when KDS is on).
- **POS terminals** with per-branch configuration and active/inactive state; **Moniepoint ERP** push-to-terminal with credential enrolment, sandbox/production environment, secret rotation and push history.
- **Payment webhooks** are signature-verified (HMAC-SHA512, timestamped HMAC, RSA and Stripe-style signatures), with a persistent webhook-event ledger for observability, replay deduplication and health checks.
- **PDF receipts** generated on demand; receipts are also available as JSON and can be shared over WhatsApp from the admin app.
- Idempotency keys prevent double-charging on retries and offline replay.
- Bills, transactions and pending/paid summaries are searchable and filterable in `/app/bills`.

### 2.4 Guest self-service

- **QR menu** per branch with business branding, open/closed state and closing time, preparation time range, categories, search and sold-out badges.
- **Online ordering** from the guest app: dine-in preview, takeaway self-pickup or home delivery; cart with customer name, party size, delivery address and notes; subtotal, service charge, VAT and delivery fee shown before placing the order.
- **Live order tracking** by tracking code: status stepper, per-item status, estimated ready timer, delivery details (address, rider name and phone), "I received my order" and pickup confirmation.
- **Guest payment** on the tracking page: Pay Now with terminal/transfer/cash options, account details copy, auto-confirmation information and a cash-at-counter pending state.
- **Call a waiter** from the table: request, live queue position, accepted/arrived states and cancel. Dine-in only; guests without a known table are prompted for a table number.
- **Reviews** — 1–5 star rating and comment at delivery/pickup completion, visible to management.
- **Advertisements** — super-admin managed campaign banners displayed on guest tracking pages, with scope, sort order and active/inactive state.
- No guest login: identity comes from a tracking code, table ID and tab ID stored in the browser session. The guest app is a PWA and requires no install.

### 2.5 Reservations

- Public availability lookup, booking by date/time slot, confirmation code, lookup and cancellation.
- Management side: reservation list, today's bookings, confirm/cancel, **walk-ins**, edit, seat (creates a tab) and manual reminder sending.
- Per-branch configuration: enabled toggle, online booking toggle, auto-confirm, opening/closing hours, slot interval, party-size limits, advance booking days, hold time and reminder lead time.
- Statuses: pending, confirmed, seated, completed, cancelled, no-show. Sources: public, walk-in, phone, admin.
- **Reservations are disabled by default** per branch — it must be enabled in settings before the public booking flow appears.

### 2.6 Delivery and riders

- Rider records with PIN login, vehicle details and an **online/offline toggle**.
- Delivery jobs are created automatically when orders become ready for dispatch, or managed from the delivery board; riders can accept jobs (first-accept-wins), mark hand-over/delivered, and managers can reassign.
- Delivery fee and rider payout are configurable per branch; the fee is applied to the bill for dispatch orders.
- **Rider payouts**: per-rider earnings ledger, pending payouts, payout batches (Paystack / Flutterwave / manual) with complete/fail states.
- Guests get live rider details in tracking; "available deliveries", "my deliveries" and pending-payout views are available to riders and managers.
- **Delivery is disabled by default** per branch via `settings.delivery.enabled`.

### 2.7 Inventory and suppliers

- Stock tracked directly on menu items with quantity in stock, reorder level, cost price, track-stock flag and supplier.
- Stock movements are a delta/idempotency ledger keyed to tabs and bills; orders deduct stock automatically.
- Restock, manual reconcile, low-stock alerts, untracked-items view, stock-variance report, audit and daily tally.
- Bestsellers report with date range.
- Suppliers and units are managed as branch-scoped catalogues.

### 2.8 Shifts and cash handling

- Shift templates with scheduling, open/close shifts, cash at opening and closing, variance calculation and **handoff** between staff.
- Current shift, shift summary, shift report and a reports/shifts view; history is filterable by date and status.
- Seating a table is gated on an open shift in the waiter terminal.

### 2.9 Analytics and reporting

- Executive dashboard: today's revenue, table velocity, staff on duty, peak-hours chart, recent orders and a "needs attention" panel.
- Reports: sales, peak hours, top items, table velocity and peak efficiency, with date and branch filters.
- Branch comparison analytics with a 30-day revenue trend and per-branch KPIs.
- Business-level KPIs (date-range filterable) and branch dashboard stats.
- Super-admin platform revenue analytics and system health.

### 2.10 Staff, roles and permissions

- Staff records with full name, email, phone, role and **PIN** login for terminal access; PIN reset, activation and deactivation ("they will lose access").
- Roles: **owner, manager, supervisor, waiter, chef, rider, super-admin** (cashier/inventory-officer appear in legacy enums).
- Permission-based access control with roughly 80 backend permission codes and a 71-code catalogue in the admin app; an Owner/super-admin bypasses individual checks.
- A **Roles & Permissions** matrix lets owners assign permissions; the Owner role is protected.
- **Device management** — login fingerprints are captured, devices can be revoked and reactivated (lost-device handling).
- Super-admins can **impersonate** a business with a scoped 15-minute token, suspend businesses, force-logout users and manage users cross-tenant.
- Waiter terminal has role guards (waiter/supervisor for floor screens, chef/supervisor/manager/owner for the kitchen screen) and supports two live UI themes selected per user preference.

### 2.11 Multi-branch and platform administration

- Businesses have branches, each with its own address, phone, branding, currency, tax/VIP/service-charge rates, discount threshold and timezone.
- Branch CRUD, branch settings and branch-scoped data throughout; a business code is shown in settings for staff login.
- Super-admin: businesses list with search/status/plan filters, business suspend/force-logout, cross-tenant users, audit logs, revenue, system health, payment-provider catalogue, subscription plans, shift templates, feedback and advertisements.

### 2.12 Subscriptions

- Plans with pricing and limits (tables, staff, reporting), trial periods, active/past-due/grace/canceled/expired states.
- Subscription initialisation and verification via **Paystack**, plan management and super-admin grant/extend-grace actions.
- A global subscription guard enforces active access while leaving public, auth, tracking, webhook and notification paths reachable; the admin shell shows trial/overdue/expired banners and a lockout countdown.

### 2.13 Notifications, audit and security

- In-app notifications for low stock, tab-left-open, bill voided, stock reorder, subscription expiring, order ready/approved, delivery lifecycle, reservation reminders, payment reconciliation and ERP pushes. Mark single/all as read, unread count, delete.
- **Audit logs** record every financial mutation; filterable by action, user, entity and date, with a super-admin equivalent.
- JWT auth (Bearer or cookie) with refresh tokens, device fingerprints and token-version revocation for sessions; bcrypt for passwords and PINs. User, branch and business active status is checked on every request, so a super-admin suspension cuts access immediately rather than at token expiry.
- Global rate limiting (300 requests/minute) with stricter throttles on auth and public routes.
- Email verification and OTP verification endpoints, helmet, CORS allowlist, whitelisted validation, Sentry error capture, health/liveness and readiness probes, Swagger at `/api/docs`.
- **Offline sync** in the waiter terminal: IndexedDB cache (`serveiq-offline`, stores menu, tables, tabs, orders, bills and sync queue), queued mutations replayed to `/api/v1/sync/queue` with idempotency keys, exponential-backoff retries and offline banners with manual sync.
- Realtime updates through Socket.IO namespaces (`/realtime` for authenticated staff, `/public` for guests by tracking code) and an SSE kitchen-display stream. Redis is used as a Socket.IO fan-out adapter when configured.

### 2.14 AI assistance

- Owner/manager-only endpoints backed by NVIDIA/Nemotron: generate logic, analyse operations/API, natural-language sales reports, wastage insights and restock insights.
- The admin app exposes this as **Autopilot** (`/app/autopilot`) with chat, generated logic, analysis stats and model attribution.
- AI endpoints return 503 when no Nemotron API key is configured.

### 2.15 Feedback and reviews

- In-app feedback widget for staff; super-admin feedback queue with status (open / in review / resolved) and admin notes.
- Customer reviews list with average rating, gated by a view-feedback permission.

---

## 3. What each role can do (quick reference)

| Role            | Main surfaces                         | Typical capabilities                                                                                          |
| --------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| **Owner**       | Admin portal                          | Full venue access, settings, staff, roles, subscriptions, billing                                             |
| **Super-admin** | Admin `/app/admin/*`                  | Platform overview, businesses, plans, providers, audit logs, revenue, health, ads, feedback, impersonation    |
| **Manager**     | Admin portal, waiter supervisor views | Floor, orders, staff, inventory, shifts, reservations, riders, reports; per-permission restrictions may apply |
| **Supervisor**  | Waiter terminal                       | Floor service plus order approval/decline, KDS access, cash confirmation                                      |
| **Waiter**      | Waiter terminal                       | Tables, tabs, ordering, bills/payment, menu, own order history, waiter calls                                  |
| **Chef**        | Waiter terminal `/chef`               | Kitchen display: claim orders, prep timers, bump to ready, station filters                                    |
| **Rider**       | Delivery board                        | Online toggle, accept deliveries, mark hand-over/delivered, view payouts                                      |
| **Guest**       | Guest app                             | Menu, ordering, tracking, payment, waiter call, review, reservation (no login)                                |

---

## 4. Feature flags and configuration

| Setting                                                                                         | Default          | Effect                                                                                           |
| ----------------------------------------------------------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------ |
| `branches.settings.feature_flags.kds_enabled`                                                   | Off              | Enables KDS/direct-to-kitchen flow and chef accept timers; otherwise supervisor approval is used |
| `settings.delivery.enabled` (+ fee, rider payout)                                               | Off              | Enables home delivery on the guest menu, dispatch fees and rider workflow                        |
| `settings.reservation.enabled` (+ hours, party size, advance days, slot interval, auto-confirm) | Off              | Enables public table booking                                                                     |
| Enabled payment providers / webhook secrets / terminal active flags                             | Per branch       | Determines which guest payment methods appear and whether they auto-confirm                      |
| `kds_default_department_id`                                                                     | None             | Default kitchen station for routed orders                                                        |
| Staff / department / ad / table active states                                                   | Per record       | Deactivation removes access or hides the record                                                  |
| Subscription status                                                                             | Trial by default | Trial, overdue, past-due, grace and expired states gate access and show banners                  |
| Waiter UI theme preference                                                                      | Current          | Selects current or legacy waiter UI; both are supported                                          |

Flags are merged (never replaced) when updated via the branch feature-flags endpoint. Only `kds_enabled` is currently read as a boolean feature flag in code; the other behaviours are driven by the branch settings object or record status fields.

---

## 5. Technical appendix — architecture

### 5.1 Stack and deployment

| Layer           | Technology                                                                                                                                  |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Backend         | NestJS 11, TypeScript, PostgreSQL via TypeORM, versioned migrations applied at boot (`synchronize: false`)                                  |
| Frontend        | Angular 22 standalone components, Nx 23 monorepo, SCSS + Tailwind (waiter), Angular Material, Chart.js, Socket.IO client                    |
| Mobile/PWA      | Capacitor + Ionic dependencies present; service workers on the guest and waiter apps                                                        |
| Files / media   | Multer memory uploads to Cloudinary; `pdfkit` for receipts; `qrcode` for menu QR codes                                                      |
| Infra           | Backend on Render (`serveiq-backend.onrender.com`), frontends on Vercel, Sentry monitoring, optional Redis for Socket.IO fan-out            |
| API conventions | Global prefix `/api/v1`, URI versioning, `{ success, data }` response envelope, whitelist validation, rate limiting, Swagger at `/api/docs` |

### 5.2 API surface by module

All paths below are relative to `/api/v1`. Controllers live in `backend/apps/api/src/modules/<domain>/<domain>.controller.ts`.

| Domain                       | Base path                                              | What it exposes                                                                                                                                                |
| ---------------------------- | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Auth                         | `/auth`                                                | Register, login, refresh, logout, `me`, waiter PIN login, business-code resolution, email verification, super-admin setup/impersonation, first-time activation |
| Users                        | `/user`                                                | Profile, staff/waiter CRUD, PIN reset, deactivation                                                                                                            |
| Business / branches          | `/businesses`, `/branches`                             | Business profile, branch CRUD/settings, feature flags, dashboard stats, business KPIs, QR generation, payment providers                                        |
| Menu                         | `/menu-items` (`/menu` alias)                          | Items CRUD, CSV import, availability toggle; categories, units, modifier groups/options                                                                        |
| Tables / tabs                | `/tables`, `/tabs`                                     | Table CRUD/status/release; tab open/close/void/transfer/merge, waiter list, filters                                                                            |
| Orders                       | `/orders`                                              | Add items, approve/decline/cancel, accept/bump (KDS), pickup/deliver, pending/active/preparing/ready/kitchen queues                                            |
| Bills / payments             | `/bills`, `/public/payments`                           | Bill generation, discounts, payment recording, cash confirmation, receipts (JSON/PDF); public payment init, cash intent and provider webhooks                  |
| Subscriptions                | `/subscriptions`, `/webhooks/paystack`                 | Plans, initialize/verify/cancel, admin plans/grants; Paystack webhook                                                                                          |
| Inventory / suppliers        | `/inventory`, `/suppliers`                             | Stock CRUD/movements, restock, reconcile, alerts, reports, audit, daily tally                                                                                  |
| Departments / shifts         | `/departments`, `/shifts`                              | Kitchen stations; shift templates, open/close/handoff, reports                                                                                                 |
| Roles / devices              | `/roles`, `/devices`                                   | Permission matrix, my-permissions; device list/revoke/reactivate                                                                                               |
| Reservations / waiter calls  | `/reservations`, `/waiter-calls`                       | Public availability/book/confirm/cancel/lookup; management list/walk-in/seat/reminders; call queue/accept/arrive/resolve/reassign                              |
| Riders / deliveries          | `/riders`, `/deliveries`                               | Rider CRUD and online toggle; delivery accept/deliver/reassign; pending payouts, ledger and payout batches                                                     |
| Sync                         | `/sync`                                                | Queue, replay, status, full offline bootstrap snapshot                                                                                                         |
| Printers / POS               | `/printers`, `/pos/terminals`                          | Printers and print jobs, send-to-KDS/fire/bump, SSE KDS stream; POS terminal CRUD                                                                              |
| Notifications / audit        | `/notifications`, `/audit-logs`                        | In-app notifications and audit history                                                                                                                         |
| Dashboard / reports          | `/dashboard`, `/reports`                               | Branch and waiter dashboards, sales/peak-hours/items/table-velocity/peak-efficiency reports                                                                    |
| Admin                        | `/admin`                                               | Platform stats, health, revenue, businesses/users, audit logs, providers, feedback, reviews                                                                    |
| Ads / AI / upload / tracking | `/advertisements`, `/ai`, `/upload`, `/tracking/:code` | Ad CRUD and public ads, AI endpoints, Cloudinary uploads, public tracking lookup                                                                               |
| Public / guest               | `/public`                                              | Menu, ads, table resolve, businesses, guest tabs/orders/confirmations/reviews                                                                                  |

### 5.3 Data model (core entities)

Core lifecycle: **Table → Tab → Order (one row per line item) → Bill (with payment fields)**. No separate `Payment` entity exists.

Key entity groups:

- **Tenancy / identity:** `businesses`, `branches`, `users`, `roles`, `permissions`, `devices`, `refresh_tokens`, `verification_tokens`
- **Floor / catalogue:** `tables`, `tabs`, `menu_items`, `menu_categories`, `units`, `modifier_groups`, `modifier_options`, `departments`
- **Operations:** `orders`, `bills`, `stock_movements`, `suppliers`, `shifts`, `shift_templates`, `waiter_calls`, `reservations`, `sync_queue`
- **Kitchen / printing:** `printers`, `print_jobs`
- **Delivery:** `riders`, `deliveries`, `rider_ledger`, `payout_batches`
- **Engagement:** `reviews`, `feedback`, `advertisements`, `notifications`
- **Platform / money:** `plans`, `subscriptions`, `pos_terminals`, `platform_payment_providers`, `webhook_events`, `moniepoint_erp_credentials`, `moniepoint_erp_pushes`
- **History:** `audit_logs`

Design rules: UUID primary keys, integer kobo for money, UTC timestamps, soft deletes, branch/business scoping on queries.

### 5.4 Realtime, jobs and integrations

- **Realtime:** Socket.IO `/realtime` (JWT; rooms for branch, managers, riders, tables, orders, dashboards) and `/public` (anonymous tracking-code rooms). Events cover tabs, tables, orders, dashboards, notifications, shifts, bills, waiter calls, deliveries, riders and reservations. Redis adapter when `REDIS_URL` is set; SSE `/kds/stream` for kitchen displays.
- **Scheduled jobs:** order-timer expiry every 30 seconds; subscription expiry daily; payment/ERP-push reconciliation every 5 minutes. Reservation reminders are manual only.
- **Integrations:** Paystack (subscriptions), Moniepoint (POS webhooks, ERP push-payments, platform API), OPay (webhooks), configurable provider webhook catalogue, Cloudinary (uploads), Nemotron/NVIDIA (AI), Sentry (errors), thermal printing, PDF receipts, QR codes.
- **Not integrated:** no Stripe SDK, no Twilio/SMS, no email provider, no Supabase SDK in the running product.

---

## 6. Source map

| Topic                            | Where to look                                                                                                 |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Complete admin routes and guards | `apps/admin/src/app/app.routes.ts`, `apps/admin/src/app/shell/admin-shell.component.ts`                       |
| Permissions catalogue            | `apps/admin/src/app/roles/permission-codes.const.ts`, `backend/apps/api/src/modules/role/permission-codes.ts` |
| Waiter routes and role guards    | `apps/waiter/src/app/app.routes.ts`, `apps/waiter/src/app/core/role.guards.ts`                                |
| Guest journey                    | `apps/public-menu/src/app/app.routes.ts` and `services/`                                                      |
| Endpoint inventory (client side) | `libs/shared/data-access/src/lib/api/api.config.ts`                                                           |
| Endpoint implementation          | `backend/apps/api/src/modules/<domain>/<domain>.controller.ts`                                                |
| Realtime                         | `backend/apps/api/src/modules/gateway/`, `libs/shared/data-access/src/lib/realtime-socket.service.ts`         |
| Offline sync                     | `libs/shared/data-access/src/lib/offline-*`, `backend/apps/api/src/modules/sync/`                             |
| Migrations                       | `backend/apps/api/src/database/migrations/index.ts`                                                           |
| Pricing (published beta)         | `marketing/src/pages/pricing.astro`                                                                           |

---

## 7. Accuracy notes & discrepancies

Read this section before using older documentation or marketing material as a source.

1. **Split payments are decommissioned.** The marketing site, landing pages, README and SEO plan still advertise "per-guest split payments" with item/amount/percentage/remainder allocation and "split-lock". In the backend there is no split endpoint and no per-guest allocation entity; the `bills` columns `split_group`, `allocation_type` and `allocation_config` are never written to and are only read to invalidate legacy rows. The `split_bill` / `split_table` permission codes gate nothing. Some waiter receipt/payment components still carry `splitAllocations` fields, but they cannot create a split bill. **Do not present split payments as active** without an explicit product decision to reintroduce it.
2. **Recipe system removed.** The old `/recipe` endpoints still exist but always return 404. Stock is tracked directly on menu items.
3. **Password reset / email verification have no delivery channel.** The endpoints exist, but no email or SMS provider is configured; the reset token is no longer returned in production, so the flow is effectively inert.
4. **Beta limitations still open:** offline sync is not device-verified, load testing at 100 concurrent users is not done, production Paystack keys are not wired (test keys only), and clean-machine end-to-end test execution remains outstanding.
5. **Stale documentation claims:** `API_ARCHITECTURE.md` (15-minute tokens, per-tier throttles), `AUTHORIZATION_AUDIT.md` (platform role, permission count), `ARCHITECTURAL_AUDIT.md` ("no WebSocket/event bus"), `PROJECT_BIBLE.md` ("strict TypeScript, no `any`") and `VERSION_ROADMAP.md` (feature flags for all future versions, older pricing) do not match the running code. The published beta pricing is **Free / ₦35,000 per month / ₦100,000 per month**; the roadmap's draft figures are obsolete.
6. **Prototype / hidden admin surfaces:** `/app/pulse` is a hard-coded AI prototype and `/app/premium-dashboard` is a bento dashboard with mock-data fallback; neither is linked in the sidebar. The sidebar also contains a broken "Moniepoint" link to `/app/moniepoint-erp` — the working configuration is under `/app/pos`.
7. **Legacy waiter UI is still live**, not deprecated — both current and legacy themes are routed per user preference.
8. **Supabase directory is scaffolding only** (empty migration, no schema). The real database schema is the TypeORM entity/migration set under `backend/apps/api/src`.
9. **Jobs are in-process** — no Bull queues exist despite the installed packages, and there is no distributed lock, so running more than one backend instance duplicates every cron. Socket.IO also needs `REDIS_URL` to fan out across instances; without it, multi-instance deployments break silently.

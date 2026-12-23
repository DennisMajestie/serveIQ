# ServeIQ — Feature-by-Feature Demo Script

> **Purpose:** a runnable narration for demonstrating ServeIQ to a prospect, investor, or new teammate. Each section tells you what to open, what to click, what to say, and what the audience should take away.
>
> **Companion docs:** `docs/FEATURES.md` is the authoritative capability reference; `DESIGN_PRD.md` holds brand tokens. This file is the *presentation script*, not an API reference.
>
> **Golden rule:** demo the live product. Only claim what the code actually does — see [§12 Do not demo](#12-do-not-demo--accuracy-guardrails).

---

## 0. Before you start

### 0.1 The one-minute pitch

> "ServeIQ runs the whole floor of a restaurant from one system. A guest scans a QR code and orders; the waiter's terminal routes the order to the kitchen; a supervisor approves it; the chef bumps it when it's ready; the guest watches it arrive live; and the bill is settled at the table. Behind that, the same system handles reservations, delivery riders, stock, shifts, staff, and multi-branch reporting — and it keeps working when the internet drops."

### 0.2 Demo data and access you need

| Item | Why |
|---|---|
| A business with at least two branches | Multi-branch settings and branch analytics |
| Three tables: one available, one occupied, one VIP | Floor colours and VIP pricing |
| Staff accounts: owner/manager, supervisor, waiter, chef, rider | Each role has its own surface |
| A menu with 5–10 items, images, one sold-out item, one with a modifier group | Menu + availability + modifiers |
| Stock enabled on at least 5 menu items | Inventory and reconcile demos |
| A low-stock item near its reorder level | Low-stock alert demo |
| One open shift | Seating a table is blocked without it |
| Reservations, delivery and KDS **enabled** in branch settings | These are off by default |

### 0.3 Feature flags to flip first

| Setting | Default | Demo impact |
|---|---|---|
| `feature_flags.kds_enabled` | Off | Off → supervisor approval path. On → direct-to-kitchen chef board. |
| `settings.delivery.enabled` | Off | Off → no home delivery or rider jobs. |
| `settings.reservation.enabled` | Off | Off → "Book a Table" is hidden from guests. |
| Payment providers | Per branch | Determines which guest payment methods appear. |

### 0.4 Suggested run of show (about 22 minutes)

| Act | Audience | Minutes |
|---|---|---|
| 1. Guest journey | Everyone | 4 |
| 2. Waiter service loop | Everyone | 5 |
| 3. Supervisor + kitchen | Ops managers | 3 |
| 4. Billing & payment | Owners | 3 |
| 5. Inventory & Reconcile Stock | Owners / ops | 3 |
| 6. Reservations, delivery, shifts | Owners | 2 |
| 7. Insights & platform | Decision makers | 2 |

---

## 1. Act 1 — The guest journey (no login)

**Start here.** It's the most visual act and it sets up the rest of the demo.

### 1.1 QR Menu — `/public/menu/:branchId`

**What you're looking at:** the guest-facing mobile menu. It opens from a table QR code or the branch's public URL. Branded hero image, open/closed state, prep-time range, category chips, search, item cards with prices and sold-out overlays.

**Demo steps**
1. Scan a table QR (or paste the public menu URL).
2. Point out the branding, the **open/closed** badge and the **prep time** estimate.
3. Search for an item, then switch category chips.
4. Tap a sold-out item and show the overlay.
5. Tap **Call Waiter**.
6. Tap **Rewards**, then **Track an Order** and enter a dummy code.

**Say:** "This is what the guest sees — no app install, no account. The QR identifies the table, so the waiter already knows where the order came from."

**Takeaway:** zero-friction ordering; table identity carried by QR.

### 1.2 Call Waiter — embedded widget

**What you're looking at:** a dine-in-only request flow. Guests with a table QR are identified automatically; others enter a table number. A status card shows *finding a waiter → queued → on the way → arrived → resolved*.

**Demo steps**
1. Tap **Call Waiter** → confirm the table number → **Confirm**.
2. Switch to the waiter app (§2.7) and accept the call.
3. Return to the guest view and show the status change.

**Say:** "The same request lands on the waiter's phone and in the manager's call queue — live."

### 1.3 Cart / Your Order — `/public/menu/:branchId/cart`

**What you're looking at:** cart with −/+ and remove controls, customer name and party size, and — when delivery is enabled — address, phone and notes. Totals show **subtotal, service charge, VAT and delivery fee** before placing the order.

**Demo steps**
1. Add two items from the menu.
2. Open the cart; change a quantity; remove one item.
3. Toggle **Dine In / Takeaway / Home Delivery**.
4. Show the delivery fee appearing only for home delivery.
5. Tap **Place Order**, then copy the **Track Order** link.

**Say:** "Nothing is hidden — the guest sees every charge before they commit. The order comes with a tracking code, which is the guest's identity for the rest of the journey."

### 1.4 Order Tracking — `/public/track/:code`

**What you're looking at:** the live order page. Status stepper, per-item status, ETA, delivery card with rider name/phone, a payment section, ads, and a review prompt at the end. Auto-refreshes every 8 seconds.

**Demo steps**
1. Track a freshly placed order and show the first step.
2. In the supervisor view (§3.1), approve the order; return and show the step advance.
3. In the chef view (§3.2), bump an item; return and show per-item status.
4. Show **Pay Now** with terminal / transfer / cash options.
5. Tap **I received my order**, then submit a 5-star review.

**Say:** "Guests don't need to ask 'is my food ready?' — they can see it, including which items are done and who's bringing it."

**Takeaway:** transparency reduces waiter interruptions and makes the front-of-house quieter.

---

## 2. Act 2 — The waiter service loop

### 2.1 Login — `/login` (waiter app)

**What you're looking at:** two-step sign-in: **business code**, then a 4-digit PIN pad. No passwords to remember for floor staff.

**Demo steps**
1. Enter the business code from **Settings → Branch Setup**.
2. Enter a waiter PIN.
3. Show the role redirect: waiter → tables, supervisor → orders, chef → kitchen.

**Say:** "PIN login means a waiter can log in at any terminal in seconds, and each PIN maps to a role and a set of permissions."

### 2.2 Tables — `/tables`

**What you're looking at:** the floor. Circular table buttons colour-coded **green = available, red = occupied, yellow = reserved**, plus VIP badges, lock icons when another waiter owns the tab, running totals on occupied tables, the VIP lounge strip, shift state, and bottom nav (Tables / History / Menu / Profile / Calls).

**Demo steps**
1. Point out the three status colours and the live covers/wait-time stats.
2. Tap an available table → **Seat Table**.
3. Show that seating is blocked when no shift is open (if you have a second demo state).
4. Tap an occupied table owned by another waiter and show the lock.

**Say:** "One glance tells a waiter where the floor stands. Locks prevent two servers from editing the same tab."

### 2.3 Open Tab — `/tabs/create/:tableId`

**What you're looking at:** a small form — optional customer name, party size (−/+), and **Dine In / Takeaway**.

**Demo steps**
1. Enter "Ada", set party size 4, choose Dine In.
2. Tap **Open Tab**.
3. Landing on tab detail, point out the tab ID and table number in the header.

**Say:** "A tab is the container for everything that happens at that table — orders, bill, payment, receipt."

### 2.4 Menu / order entry — `/menu`

**What you're looking at:** category chips, search, item cards with images and prices, **86'd / Paused** overlays, **Add** buttons, and a VIP price-multiplier notice when the table is VIP.

**Demo steps**
1. Add two items.
2. Open the VIP banner on a VIP table and show the adjusted price.
3. Try to add a sold-out item and show it's blocked.

**Say:** "The waiter orders from the same catalogue the guest sees, so prices and availability can't drift apart."

### 2.5 Tab Detail — `/tabs/detail/:id`

**What you're looking at:** the order itself. Status banners (*pending approval*, *approved with countdown*, *on its way*, *delivered*, *declined*), item lines with quantity controls and **Remove**, and actions: **Place Order**, **Add Item**, **View Bill**, copy tracking code, mark delivery.

**Demo steps**
1. Adjust a quantity with −/+ and remove an item.
2. Open the **Add Item** modal, pick an item, set quantity, add a note, and add it.
3. Tap **Place Order**.
4. Copy the tracking code and paste it into the guest tracking page (§1.4).

**Say:** "Placing the order is the hand-off: it goes to the approval queue or straight to the kitchen, depending on the branch's KDS setting."

### 2.6 My Active Orders — `/my-orders`

**What you're looking at:** the waiter's own live orders with active/ready/needs-attention counts, search by table or tracking code, and status filters. Updates via socket and polling.

**Say:** "Each waiter owns their own orders — no one else's work clutters the screen."

### 2.7 Waiter Calls — `/waiter-calls`

**What you're looking at:** calls assigned to this waiter with a workload card and **Accept / Arrived / Resolve / Cancel** buttons. A global toast announces new calls with **View / Dismiss**.

**Demo steps**
1. Accept the call made in §1.2.
2. Mark **Arrived**, then **Resolve**.
3. Show the guest status flip to resolved.

---

## 3. Act 3 — Supervisor and kitchen

### 3.1 Order Queue — `/app/order-queue` (admin) or `/supervisor/orders` (waiter)

**What you're looking at:** tabs for **Pending / In Progress / Ready / Cash**, a KPI bar, a table floor map, shift snapshot, and an activity feed. Buttons: **Approve**, **Let it go**, **Confirm Pickup**.

**Demo steps**
1. Show a pending order with its countdown.
2. Approve it and watch it move to In Progress.
3. Decline a second order and show the recorded reason/actor.
4. Confirm cash at the counter from the **Cash** tab.

**Say:** "Supervisors control what enters the kitchen. Every approve or decline is timestamped and attributed."

### 3.2 Kitchen display — `/app/kds` (admin) or `/chef` (waiter)

**What you're looking at:** station columns with **Accept All / Bump All**, order cards with urgency timers, a **Ready for Pickup** board, a mute-alerts toggle, and crew status. Chefs can claim items with a prep time, then bump to ready; there's a **History** tab with prep times.

**Demo steps**
1. Show the effect of `kds_enabled` — off means supervisor approval; on means items land directly on stations.
2. **Accept** an order → timer starts.
3. **Bump** it → it appears on Ready for Pickup and on the guest tracking page.
4. Filter by station, mute alerts, open **History**.

**Say:** "The kitchen never touches a phone. Tickets appear on the right station, and prep timers tell everyone what's overdue."

**Note:** an order-timer job runs every 30 seconds; expired orders move to ready and can auto-create dispatch deliveries.

---

## 4. Act 4 — Billing and payment

### 4.1 Bill review — `/tabs/bill/:id` (waiter)

**What you're looking at:** an itemised receipt preview with VAT, service charge and discount, item statuses, and a warning if any item is still pending fulfilment. Actions: **Apply / Remove Discount**, **Add Items**, **Proceed to Payment**.

**Demo steps**
1. Show the totals breakdown and explain the order: subtotal → service charge → tax on subtotal → delivery fee → minus discount.
2. Apply a discount above the minimum threshold; show the below-cost warning if applicable.
3. Try to proceed with a pending item and show the block.
4. Proceed once items are fulfilled.

**Say:** "All money is stored as integer kobo and the totals formula is centralised, so the receipt, the bill and the report always agree."

### 4.2 Payment — `/tabs/payment/:id`

**What you're looking at:** total due, method tiles **Cash / Card / Transfer / USSD / POS**, a POS terminal selector for terminal payments, a numeric keypad, and **Confirm Payment** / **Confirm Cash Payment**. Online payments can be webhook-confirmed via Moniepoint or OPay.

**Demo steps**
1. Select **Transfer** and show the account/reference details.
2. Switch to **POS** and pick a terminal.
3. Complete a cash payment; show the auto-confirmed badge.

**Say:** "Cash, transfer, USSD, card and POS all settle in the same place. Idempotency keys stop a retry or an offline replay from charging twice."

### 4.3 Success & receipt — `/tabs/payment-success/:id`, `/tabs/receipt/:id`

**What you're looking at:** confetti confirmation, amount paid, **View Receipt**, and a verified digital receipt with number, items, totals and payment details. Receipts are also available as PDF from the admin app.

### 4.4 Bills & Payments — `/app/bills` (admin)

**What you're looking at:** revenue, transactions, paid/pending/loaded summary, search, filters by status/source/waiter, sortable table.

**Say:** "Management sees every transaction across branches, with the receipt one click away."

---

## 5. Act 5 — Inventory, stock and Reconcile Stock

This is the act that prompted this script. Slow down here.

### 5.1 Inventory — `/app/inventory`

**What you're looking at:** stock cards for menu items with **quantity in stock**, **reorder level**, **cost price**, **price** and a low-stock filter. Buttons: **Add Item**, **Refresh**, **Audit**, **Reconcile**, **Daily Tally**; each card has **Edit / History / Restock / Delete**.

**Demo steps**
1. Show a healthy item, then a low-stock item.
2. **Restock** an item → quantity rises and a `PURCHASE` movement is written.
3. Open **History** and show the movement ledger: purchases, sales, adjustments and reversals.
4. Take an order and show stock deducted automatically (`ORDER_CONSUMPTION`, keyed to the tab so replays don't double-deduct).
5. Cancel an order and show the `VOID_REVERSAL` restoring stock.

**Say:** "Stock lives on the menu item itself. Every change is a signed delta in a ledger, which is why we can explain any current balance."

### 5.2 Inventory Audit — `/app/inventory/audit`

**What you're looking at:** book versus actual per item — initial, restocked, sold, slippage, status. Slippage is colour-coded with **Balanced / Shortage / Surplus / Unreviewed** pills.

**Say:** "Audit tells you where the system's maths and reality disagree. Reconcile is how you fix it."

### 5.3 Reconcile Stock — `/app/inventory/reconcile`

**What you're looking at (read this aloud, top to bottom):**

- **← Back to Inventory** — returns to the inventory list without saving.
- **Reconcile Stock** — the page title.
- *"Enter physical counts for each item. Differences will be recorded as adjustments."* — the instruction line; this is the whole point of the screen.
- **ID: `60a3a4b7...`** — the reconciliation ID. It is caller-supplied and used as an **idempotency key**: submitting the same sheet twice does nothing the second time.
- **Submit Counts** — commits every row at once.
- The table:
  - **Item** — product name.
  - **Book** — what the system currently believes is in stock.
  - **Physical Count** — the editable field: what you actually counted on the shelf.
  - **Variance** *(currently labelled "Delta")* — `physical − book`, calculated live. Positive = surplus, negative = shortage, zero = no change.

**Demo steps**
1. Point out that the count sheet is prefilled with **Book** values, so a quick confirm pass is easy.
2. Change one item's **Physical Count** — e.g. **Smoky Jollof: 46 → 44**.
3. Show **Variance** update to **−2** immediately.
4. Change another item upward — e.g. **Cat Fish Soup: 18 → 20**, variance **+2**.
5. Leave the rest at zero and press **Submit Counts**.
6. Open **Inventory → History** for the two changed items and show the `manual_adjustment` movements: `quantity_change = −2` and `+2`, `quantity_after = 44` and `20`, each tagged with the reconciliation ID and a note like *"Reconciliation adjustment (physical count: 44)"*.
7. Re-submit the same sheet and show nothing changes — the idempotency guard returns the same adjustments.

**Say:** "You count what's physically on the shelf. The system shows the variance before you commit, so there are no surprises. On submit, only the rows with a non-zero variance become stock movements — and the reconciliation ID makes the whole sheet safe to retry."

**UX copy note:** rename the **Delta** column to **Variance** (the standard inventory term), with a tooltip: *"Physical count minus book stock — the amount that will be recorded as an adjustment."*

**Takeaway:** auditors get a clean, explainable trail from a physical count to a ledger entry.

**Watch out:** the endpoint requires `ADJUST_STOCK` permission and owner/manager role. Zero-variance rows write nothing by design. As with any count sheet, don't run a reconcile concurrently with a sale.

### 5.4 Daily Tally — `/app/inventory/daily-tally`

**What you're looking at:** a date picker, summary cards and a table of opening stock, closing stock, restocks, sales, revenue and **valid/invalid** badges. Validity checks `closing = opening + restocked − sold`.

**Say:** "Daily tally is the end-of-day sanity check. If a row is invalid, you know to investigate before you close the books."

### 5.5 Suppliers and reports

- **Suppliers** — phone, email, address and notes; linked to menu items.
- **Stock Variance report** — expected vs. actual with variance percentage; waste and transfer categories are reserved in the ledger for future reporting.
- **Bestsellers** — date-ranged top sellers.

---

## 6. Act 6 — Reservations, delivery, shifts

### 6.1 Reservations — `/app/reservations` and guest booking

**What you're looking at:** branch selector, **Send Reminders**, **New Walk-in**, summary cards (Pending / Upcoming / Seated / Completed / Walk-ins), status tabs and a reservations table.

**Demo steps**
1. On the guest site, book a table: date → time slot → details → confirmation code.
2. In admin, find the booking and **Seat** it — show that seating creates a tab.
3. Create a **walk-in** and send manual **reminders**.

**Say:** "Public bookings land in the same floor view as walk-ins. Seating a reservation creates a real tab, so the guest is already in the system when they arrive."

**Note:** reservations are off by default and must be enabled per branch.

### 6.2 Delivery and riders — `/app/delivery`, `/app/riders`, `/app/rider-payouts`

**What you're looking at:** a rider's **online/offline** toggle, **Available Deliveries** job cards with customer address/phone/payout and **Accept**, **My Deliveries** status chips, and earnings. Management sees riders, **Process Payout**, and a detail modal with **Ledger / Payout Batches / Pending Deliveries** tabs.

**Demo steps**
1. Place a home-delivery order (§1.3) and let it become ready — a delivery job is created automatically.
2. Toggle a rider online and **Accept** the job (first-accept-wins).
3. Mark delivered and show the rider's earnings and the guest's live rider card.
4. Process a payout and show the ledger entry.

**Say:** "Delivery is part of the same order lifecycle, not a separate app. The fee goes on the bill; the payout goes in the rider's ledger."

### 6.3 Shifts — `/app/shifts`

**What you're looking at:** **Shift Templates / Open Shift**, template chips, a current-shift card with cash at opening/expected cash, shift history, and handoff controls.

**Demo steps**
1. Open a shift from a template.
2. Show the link between an open shift and the waiter's ability to seat a table.
3. Close the shift and show the cash variance summary.

**Say:** "Shifts bound the day's cash handling to the people who were on duty, with a clean handoff between staff."

---

## 7. Act 7 — Insights, people and platform

### 7.1 Dashboard, reports and analytics

- **Executive Control** (`/app/dashboard`) — today's revenue, table velocity, peak hours, *Needs Attention*, recent orders.
- **Reports** (`/app/reports`) — Sales, Peak Hours, Top Items, Table Velocity, Efficiency with date and branch filters.
- **Analytics** (`/app/analytics`) — revenue trends, category ROI, staff performance, CSV export.
- **Branch Analytics** (`/app/analytics/branches`) — revenue, orders, average ticket and trends side by side.

**Say:** "Same data, three lenses: what's happening now, what happened over a period, and how branches compare."

### 7.2 Staff, roles and settings

- **Staff** (`/app/staff`) — add/edit/remove, PIN reset, top performers, duty state.
- **Roles & Permissions** (`/app/roles`) — permission matrix; the Owner role is protected.
- **Settings** (`/app/settings`) — branch setup/business code, delivery fees and payouts, reservation settings, branding, security, email verification.
- **Devices** — revoke a lost device; token versions cut access immediately.

**Say:** "Access is permission-based, not just role-based. If a phone is lost, revoking the device ends its session straight away."

### 7.3 Super-admin — `/app/admin/*`

- **System Overview** — tenant/branch counts, live activity log, deployments, Autopilot state.
- **Businesses** — filters, activate/suspend, extend subscriptions, impersonate a business (15-minute scoped token), manage its shift templates.
- **Plans / Payment Providers / Ads / Feedback** — platform catalogues and moderation.
- **Revenue, System Health, Audit Logs** — platform KPIs, 30-second health snapshot, searchable audit trail.
- **Autopilot** (`/app/autopilot`) — AI reasoning chat and API analysis backed by Nemotron.

**Say:** "One console operates the whole platform — including stepping into a tenant to troubleshoot, with a time-limited token."

### 7.4 Notifications and audit

- **Notifications** — low stock, payments, shift reminders, order events, reservations and ERP pushes; mark one or all as read.
- **Audit logs** — every financial mutation, filterable by action, entity, user and date.

**Say:** "If you can see a change in the system, you can find who made it and when."

### 7.5 Offline-first and realtime

**Demo steps**
1. Turn off the waiter device's network.
2. Take an order and a payment — banners show **offline** and the queued change count.
3. Restore the network and tap **Sync**.
4. Show the order and payment in the admin app with no duplicates.

**Say:** "The waiter terminal caches the menu, tables, tabs, orders and bills in IndexedDB. Mutations queue with idempotency keys and replay safely when connectivity returns."

**Realtime:** Socket.IO updates tables, orders, dashboards, notifications, waiter calls, deliveries and guests; the kitchen uses an SSE stream. Redis fans events out across instances when configured.

---

## 8. Role cheat sheet

| Role | Where to point the camera | What they can do |
|---|---|---|
| Guest | Guest app | Menu, order, track, pay, call waiter, review, reserve |
| Waiter | Waiter `/tables` | Seat tables, take orders, handle bills and payments, own history |
| Supervisor | `/app/order-queue` or `/supervisor/orders` | Approve/decline, cash confirmation, floor map |
| Chef | `/chef` or `/app/kds` | Claim, prep timers, bump, stations, history |
| Rider | `/app/delivery` | Online toggle, accept, deliver, earnings |
| Manager | Admin portal | Floor, menu, staff, inventory, shifts, reservations, reports |
| Owner | Admin portal | Everything above plus settings, roles, subscription, billing |
| Super-admin | `/app/admin/*` | Platform overview, tenants, plans, audit, revenue, impersonation |

---

## 9. Objection handling

| Objection | Answer |
|---|---|
| "We already have a POS." | ServeIQ sits alongside it — POS terminals and Moniepoint ERP push are supported, and guest payments settle through verified webhooks. |
| "Our internet is unreliable." | Offline-first waiter app with queued, idempotent sync. |
| "We need multiple branches." | Branch-scoped settings, branding, currency, tax, charges and reports from one console. |
| "How do we control stock?" | Ledger-based stock with restock, alerts, audit, daily tally and physical-count reconciliation. |
| "What about delivery?" | Riders, jobs, fees, payouts and guest tracking are part of the same order lifecycle. |
| "Can guests find us?" | QR menu per branch, public booking, live tracking and reviews — no app install. |

---

## 10. Closing line

> "One system from the QR code to the receipt — and everything behind it: kitchen, stock, riders, shifts, and the numbers at the end of the day."

---

## 11. Quick reference — routes

| Feature | Route | App |
|---|---|---|
| Guest menu / cart / reserve / rewards | `/public/menu/:branchId`, `/public/menu/:branchId/cart`, `/public/menu/:branchId/reserve`, `/public/menu/:branchId/rewards` | public-menu |
| Guest tracking | `/public/track/:code` | public-menu |
| Waiter login / tables / menu | `/login`, `/tables`, `/menu` | waiter |
| Tab detail / bill / payment / receipt | `/tabs/detail/:id`, `/tabs/bill/:id`, `/tabs/payment/:id`, `/tabs/receipt/:id` | waiter |
| Waiter history / calls / orders | `/tabs/history`, `/waiter-calls`, `/my-orders` | waiter |
| Supervisor / chef | `/supervisor/orders`, `/chef` | waiter |
| Admin dashboard / floor / menu | `/app/dashboard`, `/app/tables`, `/app/menu` | admin |
| Tabs / bills / POS | `/app/tabs`, `/app/bills`, `/app/pos` | admin |
| Order queue / KDS | `/app/order-queue`, `/app/kds` | admin |
| Inventory / Audit / Reconcile / Tally | `/app/inventory`, `/app/inventory/audit`, `/app/inventory/reconcile`, `/app/inventory/daily-tally` | admin |
| Reservations / riders / payouts | `/app/reservations`, `/app/riders`, `/app/rider-payouts` | admin |
| Shifts / reports / analytics | `/app/shifts`, `/app/reports`, `/app/analytics` | admin |
| Staff / roles / settings / billing | `/app/staff`, `/app/roles`, `/app/settings`, `/app/billing` | admin |
| Super-admin | `/app/admin/dashboard`, `/app/admin/businesses`, `/app/admin/revenue`, `/app/autopilot` | admin |

---

## 12. Do not demo — accuracy guardrails

1. **Split payments** are advertised on the marketing site but there is no split endpoint or allocation entity in the running product. Do not claim per-guest split billing.
2. **Password reset / email verification** endpoints exist but no email or SMS provider is wired, so the flow is effectively inert.
3. **Recipe system** endpoints are retired — stock is tracked on menu items.
4. **`/app/pulse`** and **`/app/premium-dashboard`** are prototypes with hard-coded or mock data; the admin sidebar's "Moniepoint" link is broken — the working config is `/app/pos`.
5. **Reconcile caveats:** zero-variance rows write nothing; the reconciliation ID is the idempotency key; avoid concurrent reconcile and sale; the live endpoint gates on `VIEW_INVENTORY` / `ADJUST_STOCK`, not the newer `RECONCILE_INVENTORY` permission code.
6. **Flags off by default:** reservations, delivery and KDS — enable them in the demo tenant before acting 1, 3 and 6.
7. **Multi-instance caveat:** jobs run in-process, and Socket.IO needs `REDIS_URL` to fan out across instances. Demo on a single backend instance.

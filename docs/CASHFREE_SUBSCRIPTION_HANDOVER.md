# Gubbi — Cashfree Payment Gateway & Subscription System Technical Handover

> **Company:** Fourise Software Solutions Private Limited  
> **Platform:** Gubbi (`https://gubbi.gradezy.in/`, previous domain: `https://quizy.gradezy.in/`)  
> **Gateway:** Cashfree Payment Gateway v3 REST API (`2026-01-01`) + `@cashfreepayments/cashfree-js` (Web Checkout SDK v3)  
> **Initial Mode:** Sandbox Only (`PAYMENTS_ENABLED=false` recommended in Production until go-live sign-off)

---

## 1. Existing Gubbi Architecture
- **Frontend (`client/`):** React 19, Vite 8, Tailwind CSS, Framer Motion, TanStack Query v5, Axios (`client/src/services/api.js`), Socket.IO Client (`client/src/services/socketService.js`).
- **Backend (`server/`):** Node.js, Express 5, Mongoose 9 (MongoDB), Socket.IO 4.8, JWT (`server/middleware/authMiddleware.js`). Entry point: `server/index.js` (dual-mounting `/...` and `/api/...`).
- **Production Infrastructure:** Ubuntu VPS, Nginx reverse proxy serving `client/dist/` and proxying `/api/` + `/socket.io/` to `127.0.0.1:5101`, managed by PM2 process `Quizzy` (unchanged by Sandbox implementation).

---

## 2. Pricing & Limit Discrepancies Identified
Before this integration, the repository contained conflicting pricing, limits, and refund copy:

| Item | Conflicting Values Observed | Locations |
|---|---|---|
| Pro Monthly Price | `₹299/month` vs `₹499/month` | `PricingSection.jsx` (`₹299`); `UpgradeModal.jsx`, `infoController.js`, `infoService.js`, inline modals (`₹499`) |
| Pro Yearly Price | `₹239/month` billed annually vs absent | `PricingSection.jsx` only |
| Free Quiz Limit | `5` quizzes vs `Unlimited` | `PricingSection`, `PlanComparisonTable`, `FAQSection`, `QuickRegisterModal` (`5`); `Settings.jsx` & `infoController.js` (`Unlimited`) |
| Free Player Limit / Game | `20` vs `30` vs `50` players | `PricingSection`, `PlanComparisonTable`, `FAQSection`, `QuickRegisterModal` (`20`); `Settings.jsx` (`30`); `infoController.js` (`50`) |
| Pro Player Limit / Game | `Unlimited` vs `250` players | `PricingSection`, `UpgradeModal`, `PlanComparisonTable` (`Unlimited`); `infoController.js` (`250`) |
| Enterprise Price | `Custom` vs `₹1499/month` | `PricingSection.jsx` (`Custom`); `infoController.js` (`₹1499`) |
| Refund Policy | `Final & Non-Refundable` vs `14-day money-back` | `RefundPolicy.jsx` (Final & Non-Refundable); `FAQPage.jsx` (`14-day 100% money-back`) |

**Resolution:**
- `Plan` MongoDB model + `server/config/planConfig.js` is now the single source of truth consumed by `/api/plans` and all React components (`PricingSection.jsx`, `PlanComparisonTable.jsx`, `ComparisonTableSection.jsx`, `UpgradeModal.jsx`, `Settings.jsx`).
- All prices and quotas are configurable via environment variables (`PLAN_PRO_MONTHLY_PRICE`, `PLAN_PRO_YEARLY_PRICE`, `PLAN_FREE_MAX_QUIZZES`, `PLAN_FREE_MAX_PLAYERS`, `PLAN_PRO_MAX_QUIZZES`, `PLAN_PRO_MAX_PLAYERS`) and editable live in SuperAdmin Panel (`AdminPanel.jsx`).
- `FAQPage.jsx` was aligned with `RefundPolicy.jsx` (no unapproved refund eligibility).

---

## 3. Canonical Plan Structure
Defined in `server/models/Plan.js` and `server/config/planConfig.js`:
- `slug`: `'free' | 'pro' | 'enterprise'`
- `monthlyPrice`: Number (`null` for custom Enterprise)
- `yearlyPrice`: Number (`null` for custom Enterprise)
- `limits`:
  - `maxQuizzes`: Number or `null` (`null` = unlimited)
  - `maxPlayersPerGame`: Number or `null` (`null` = unlimited)
  - `aiGenerationEnabled`: Boolean
  - `advancedExportsEnabled`: Boolean
  - `customBrandingEnabled`: Boolean
  - `questionBankEnabled`: Boolean
  - `apiAccessEnabled`: Boolean

---

## 4. Database Changes
1. **`server/models/User.js`:** Added `phone`, `planTier` (`'free'|'pro'|'enterprise'`), `planId`, `subscriptionStatus` (`'free'|'active'|'cancelled'|'expired'|'past_due'`), `billingCycle` (`'monthly'|'yearly'|'custom'|null`), `subscriptionStartDate`, `subscriptionEndDate`, `cancelAtPeriodEnd`, `cancelledAt`, `lastPaymentId`.
2. **`server/models/Plan.js`:** Added `slug`, `subtitle`, `monthlyPrice`, `yearlyPrice`, and `limits`.
3. **`server/models/Payment.js`:** Full Cashfree ledger separating `status` (`PENDING|COMPLETED|FAILED|CANCELLED|EXPIRED|REFUNDED`) from `fulfillmentStatus` (`PENDING|PROCESSING|COMPLETED|FAILED`), plus `reconcileStatus`, `gatewayEnvironment`, `appEnvironment`, `paymentAttempts[]`, `processedWebhookKeys[]`, fenced lease fields (`fulfillmentLockOwner`, `fulfillmentLockUntil`, `fulfillmentLockVersion`), and unique partial indexes (`uniq_payment_order_id`, `uniq_payment_cashfree_order_id`, `uniq_payment_idempotency_key`, `uniq_active_payable_fingerprint`, `uniq_user_checkout_request_id`, `uniq_gateway_env_cf_payment_id`).
4. **`server/models/CheckoutClaim.js`:** Atomic active-checkout claim lock (`uniq_active_user_checkout_claim`) preventing parallel multi-tab duplicate orders.
5. **`server/models/SubscriptionAudit.js`:** Audit trail for `ACTIVATED`, `RENEWED`, `CANCELLED_AT_PERIOD_END`, `EXPIRED`, `ADMIN_GRANTED`, `ADMIN_EXTENDED`, `ADMIN_REVOKED`.
6. **`server/models/SystemMetadata.js`:** Database `environment_identity` guard preventing cross-environment connections.
7. **Migration & Index Scripts:** `server/scripts/migrateUsersToFreePlan.js`, `server/scripts/ensurePaymentIndexes.js`, `server/scripts/provisionDbEnvMarker.js`.

---

## 5. New Backend Services & Middleware
- `server/config/cashfreeConfig.js` — Strict Sandbox/Production parity, URL/API version validation, Axios client with 15s timeout and redacted errors.
- `server/config/planConfig.js` — Canonical plan defaults & limit resolution helpers.
- `server/services/cashfreeService.js` — `createOrder()`, `getOrder()`, `getOrderPayments()`, `verifyOrderAndPayments()`, `terminateOrder()`, integer paise helpers.
- `server/services/paymentService.js` — Server-side pricing, `CheckoutClaim` concurrency lock, `PENDING` ledger creation, authoritative verification, webhook handling.
- `server/services/subscriptionService.js` — Lease-fenced `fulfillVerifiedPayment()`, early renewal extension, lazy expiry, cancellation at period end, SuperAdmin grant/extend/revoke.
- `server/services/subscriptionExpiryService.js` — Periodic 10-minute expiry sweep.
- `server/services/subscriptionReconciliationService.js` — 2-minute sweep with exponential backoff (30s–1920s) recovering unresolved `PENDING` orders and incomplete fulfillments.
- `server/middleware/cashfreeWebhookMiddleware.js` — `express.raw({ type: 'application/json', limit: '64kb' })` + constant-time (`crypto.timingSafeEqual`) HMAC-SHA256 verification.
- `server/middleware/planLimits.js` — `enforceQuizCreationLimit`, `enforceAiGenerationAccess`, `enforceCustomBrandingOnQuiz`, `enforceAdvancedExportsAccess`.

---

## 6. API Endpoints
### Payment & Subscription (`/api/payments/*`)
- `GET /api/payments/config-status` (Public, non-secret mode & availability)
- `POST /api/payments/create-order` (`protect`) — Server-computed INR order & `paymentSessionId`
- `GET /api/payments/verify/:orderId` (`protect`) — Owner/admin authoritative Cashfree verification + fulfillment + refreshed subscription
- `POST /api/payments/webhook` (Raw body + HMAC signature verified, no JWT; mounted before `express.json()`)
- `GET /api/payments/my-subscription` (`protect`) — Effective subscription & usage counts
- `GET /api/payments/history` (`protect`) — Paginated user payment history
- `POST /api/payments/cancel` (`protect`) — Sets `cancelAtPeriodEnd = true`

### Result Export Authorization (`/api/result/*`)
- `GET /api/result/export-check` & `GET /api/result/:sessionId/export-check` (`protect` + `enforceAdvancedExportsAccess`)

### SuperAdmin Subscription & Payment Endpoints (`/api/admin/*`, `protect` + `superAdminOnly`)
- `GET /api/admin/payments` — Paginated environment-isolated payment ledger
- `POST /api/admin/payments/:orderId/reconcile` — Manual authoritative reconciliation
- `POST /api/admin/subscriptions/:userId` — `GRANT`, `EXTEND`, or `REVOKE` with required audit reason
- `GET /api/admin/subscriptions/:userId/audit` — Subscription audit history

---

## 7. Cashfree & Webhook Configuration
- **API Version:** `2026-01-01`
- **Sandbox Base URL:** `https://sandbox.cashfree.com/pg`
- **Production Base URL:** `https://api.cashfree.com/pg`
- **Webhook URL:** `<BACKEND_URL>/api/payments/webhook`
  - Subscribe to: `PAYMENT_SUCCESS_WEBHOOK`, `PAYMENT_FAILED_WEBHOOK`, `PAYMENT_USER_DROPPED_WEBHOOK`.
  - Signature check: `Base64(HMAC_SHA256(CASHFREE_SECRET_KEY, x-webhook-timestamp + rawBody))` verified with `crypto.timingSafeEqual`.
- **Important Credential Isolation Note:** Secret keys prefixed with `cfsk_ma_prod_*` are strictly blocked when `APP_ENV=local` / `CASHFREE_MODE=sandbox`. Use `cfsk_ma_test_*` keys from Cashfree **Test / Sandbox** mode for local/staging testing.

---

## 8. Frontend Checkout, Callback & State Sync
- `client/src/services/cashfreeService.js` — Loads `@cashfreepayments/cashfree-js` v3, verifies `VITE_CASHFREE_MODE` parity, invokes `cashfree.checkout({ paymentSessionId, redirectTarget: '_self' })`.
- `client/src/components/UpgradeModal.jsx` — Unified modal used across `Dashboard`, `MyQuizzes`, `CreateQuiz`, `EditQuiz`, `Reports`, `ResultsAnalytics`, `PricingSection`, and `Settings`.
- `client/src/pages/PaymentStatus.jsx` (`/payment/status`) — Polls `GET /api/payments/verify/:orderId`, requires **both** `status === 'COMPLETED'` and `fulfillmentStatus === 'COMPLETED'` before confirming Pro activation (showing `"Payment received. Your subscription activation is being processed."` if captured while fulfillment is pending), refreshes `localStorage` + React Query caches immediately without logout/login.
- `client/src/pages/Settings.jsx` — Displays active tier, billing cycle, expiry date, period-end cancellation, and paginated billing history.

---

## 9. Enforcement Summary (HTTP + Socket.IO)
- **Quiz Creation (`POST /api/quiz/create`):** Free tier capped at `limits.maxQuizzes` (default `5`); returns `403 PLAN_LIMIT_REACHED`.
- **Live Room Player Capacity:**
  - `POST /api/game/join` resolves `GameSession.hostId`'s effective subscription and enforces `limits.maxPlayersPerGame` atomically via `findOneAndUpdate` (`players.${maxPlayers - 1}: { $exists: false }`), returning `403 PLAN_LIMIT_REACHED` while allowing existing players to reconnect.
  - `server/socket/index.js` (`player-join`) blocks unregistered socket joins when the room has reached the host's `maxPlayersPerGame` (`join_error` / `room_full`).
- **AI Generation (`POST /api/quiz/generate-ai`), Custom Branding (`POST /api/quiz/create`, `PUT /api/quiz/:id`), and Report Exports (`ResultsAnalytics.jsx` + `/api/result/:sessionId/export-check`):** Enforced via `planLimits.js` and gated in UI.

---

## 10. Installation, Migration & Verification Commands
```bash
# 1. Install dependencies
cd server && npm install
cd ../client && npm install

# 2. Populate Sandbox credentials in server/.env (cfsk_ma_test_*)
# 3. Run safe idempotent user/plan migration & sync indexes
cd ../server
node scripts/migrateUsersToFreePlan.js
node scripts/ensurePaymentIndexes.js

# 4. Run backend automated tests & frontend production build
npm test
cd ../client && npm run build
```

---

## 11. Unresolved Business Decisions (For Management Sign-Off)
1. **Final Pro Pricing:** Confirm whether Pro Monthly should be `₹499` (current DB seed/UpgradeModal) or `₹299` (previous `PricingSection.jsx` copy) and confirm Yearly price (`₹4,790` vs `₹2,868`).
2. **Final Free Quotas:** Confirm `5` quizzes / `20` live players vs `30` or `50` players.
3. **Final Pro Player Capacity:** Confirm `Unlimited` vs `250` players per live room.
4. **Sandbox Credentials:** Provide the Cashfree **Test / Sandbox** App ID and Secret Key (`cfsk_ma_test_*`) for `server/.env` (note: a `cfsk_ma_prod_*` key cannot be used in Sandbox).

---

## 12. Production Go-Live Checklist
1. Complete Cashfree merchant KYC and Live Mode activation.
2. Provision Production MongoDB marker: `node scripts/provisionDbEnvMarker.js --env production --confirm`.
3. Configure Production `server/.env` (`APP_ENV=production`, `CASHFREE_MODE=production`, `CASHFREE_BASE_URL=https://api.cashfree.com/pg`, `FRONTEND_URL=https://gubbi.gradezy.in`, `BACKEND_URL=https://gubbi.gradezy.in`, `PAYMENTS_ENABLED=false` initially) and `client/.env.production` (`VITE_CASHFREE_MODE=production`, `VITE_API_URL=https://gubbi.gradezy.in/api`).
4. Whitelist `https://gubbi.gradezy.in` in Cashfree Live Dashboard → Developers → Whitelisting.
5. Register `https://gubbi.gradezy.in/api/payments/webhook` in Cashfree Live Dashboard → Webhooks (`2026-01-01`).
6. Sync indexes (`node scripts/ensurePaymentIndexes.js`), run migration (`node scripts/migrateUsersToFreePlan.js`), build client (`npm run build`), restart PM2 (`pm2 restart Quizzy --update-env`).
7. Perform a controlled INR 1–10 live smoke test, verify capture + Pro activation + billing history, then set `PAYMENTS_ENABLED=true` and `pm2 restart Quizzy --update-env`.

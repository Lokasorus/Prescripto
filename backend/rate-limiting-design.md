# Prescripto — Simplified Rate-Limiting Design

**Status:** Non-binding design reference. Backend rate limiting and frontend 429 notifications are now implemented.
**Basis:** Initial proposal; current runtime behavior is defined by the middleware and route wiring.
**Goal:** Add useful abuse protection without creating a limiter for every endpoint or introducing Redis prematurely.

The implementation uses the four limiter layers described below, but this
proposal is not a complete description of runtime behavior. The proposed
account-based auth sub-limit is not implemented; the current auth limiter is
IP-based only. User and doctor auth middleware now set `req.auth.userId` and
`req.auth.docId`; admin auth sets `req.auth.role`. Both portals display a toast
for API responses with status `429`. The server does not configure Express
proxy trust; deployed `req.ip` behavior still needs verification.

## 1. The simple plan

Start with **three layers only**:

1. **One global IP limiter** on all `/api` requests. A broad safety net.
2. **One stricter auth limiter** on login and registration routes. Brute-force and signup-abuse protection.
3. **One authenticated-user limiter** on the protected API routers. Prevent a single logged-in identity from flooding the API.

Add a separate upload limiter only where file processing occurs, because uploads are expensive. Do not start with individual booking, cancellation, doctor-read, admin-write, payment-create, and payment-verify limiters. Add those later only if observed abuse, cost, or business requirements justify them.

## 2. Request flow

```text
Browser / API client
        |
        v
Express: configure trusted proxy IP (only if deployment proxy is verified)
        |
        v
CORS / preflight handling
        |
        v
GLOBAL API LIMITER (IP)
        |
        v
JSON + cookie parsing
        |
        +---- Public login/register
        |          |
        |          v
        |   AUTH LIMITER (IP; account-key sub-limit proposed only)
        |          |
        |          v
        |   Controller → DB / JWT
        |
        +---- Protected patient / doctor / admin routes
                   |
                   v
              Authentication
              (verify JWT/cookie)
                   |
                   v
              USER LIMITER
              (verified role + ID)
                   |
                   v
              Authorization / validation
                   |
                   v
              Controller → business logic
```

**Upload route special case:**

```text
Global IP limiter → authUser → authenticated API limiter → upload limiter → Multer → controller
```

Verified identity is now stored in `req.auth` before upload middleware runs. Keep that order; don't let the limiter or controller trust a submitted `userId`.

## 3. Policy defaults (initial, not measured)

| Limiter | Applies to | Initial default | Key |
|---|---|---:|---|
| Global API | All `/api` routes | 300 requests / minute | IP |
| Auth limiter | Patient, doctor, admin login + patient registration | 20 attempts / 15 minutes | IP |
| Proposed only: auth account sub-limit | Login attempts | 10 / 15 minutes | HMAC of normalized email or configured admin identity; not implemented |
| Authenticated API limiter | Protected patient, doctor, admin routes | 120 requests / minute | Verified patient/doctor ID; admin IP |
| Upload limiter | Routes that invoke Multer | 5 uploads / 10 minutes | Verified patient/doctor ID; admin IP |

These are conservative starting values for development/demo and must be tuned against legitimate use. The global IP and authenticated-user limit are broad protection, not a claim that these exact quotas are empirically correct.

## 4. What gets attached where

### `backend/server.js`
- Verify the deployed proxy chain before setting Express `trust proxy`.
- Handle CORS/preflight before rate limiting.
- Mount one global limiter at `/api`.
- Keep JSON and cookie parsing before routes that need those values.
- Keep existing routers and error handling.

### `backend/middlewares/rateLimiters.js`
The implementation exports:
- `globalApiLimiter`
- `authLimiter`
- `authenticatedApiLimiter`
- `uploadLimiter`

Use `express-rate-limit`, fixed window, in-memory store, standard headers enabled, legacy headers disabled, and a consistent JSON 429 handler.

### `backend/routes/userRoute.js`
- Apply `authLimiter` to login and registration.
- Apply authenticated limiter after `authUser` to protected routes.
- Profile upload: `authUser → authenticatedApiLimiter → uploadLimiter → Multer → controller`.

### `backend/routes/doctorRoute.js`
- Apply `authLimiter` to doctor login.
- Apply authenticated limiter after `authDoctor` to protected routes.
- For any upload route, limiter/auth must run before Multer.

### `backend/routes/adminRoute.js`
- Apply `authLimiter` to admin login.
- Apply authenticated limiter after `authAdmin` to protected routes.
- Add upload limiter before Multer on doctor-image/add-doctor route.

Avoid attaching the same authenticated limiter both globally and per route. Prefer router-level middleware after router authentication, or attach it consistently to each protected route group—don't double-count.

## 5. Identity rules

- Before login: current limiters use Express `req.ip`; verify proxy trust before relying on client IPs in deployment.
- Login account key: an HMAC of normalized email is a proposal only; it is not implemented.
- After login: verified `req.auth.userId` for patients, `req.auth.docId` for doctors, or `req.auth.role` for the configured admin.
- Admin: fixed configured admin identity plus IP, because this app uses configured admin credentials rather than an individual admin account record.
- Never use `req.body.userId` as the rate-limit identity.

**Current auth contract:** authentication middleware places verified identity in `req.auth`, not `req.body`. Controllers and authenticated limiters use that server-owned identity.

## 6. Algorithm and storage

- **Algorithm:** Fixed window. Easy to understand, low overhead, adequate for this initial request-quota use.
- **Library:** `express-rate-limit`.
- **Storage:** The current implementation uses the in-memory store, so counters are process-local.
- **No Redis store is configured:** If multiple backend instances must enforce one shared quota, select and test a shared store. In-memory counters reset on restart and are not shared across instances.

## 7. 429 response and frontend

Return a consistent response:

```json
{
  "success": false,
  "code": "RATE_LIMITED",
  "message": "Too many requests. Please try again later."
}
```

Send `Retry-After` and standard rate-limit headers. Configure CORS to expose `Retry-After` so browser Axios can read it.

Implemented behavior:
- The patient Axios client and admin/doctor Axios interceptor show the backend 429 message, with a fallback message.
- Local error handlers skip their own toast for 429 responses to avoid duplicate popups.
- The frontend does not automatically retry booking or payment requests.

Disabling actions during the cooldown is not implemented.

## 8. Failure and limitations

- Memory store reset on backend restart is acceptable for this initial design; it means quotas reset, not that the app data is lost.
- If multiple instances are added, memory counters won't be shared—move to Redis then.
- IP limits can affect users behind shared NAT; the authenticated-user limit provides a separate bucket after sign-in. The proposed account-based auth sub-limit is not implemented.
- Proxy trust must be configured correctly or IP-based limits may group users incorrectly or be spoofable.
- Rate limiting does not replace JWT authentication, ownership checks, payment verification, validation, upload size/type limits, or database uniqueness constraints.
- Keep upload size/type validation as a separate protection; the upload limiter only limits frequency.

## 9. Remaining rate-limit test checklist

- The backend has an automated test suite, but it does not currently verify
  rate-limit thresholds or window behavior. Add focused tests so under-limit
  requests remain normal and over-limit requests return 429.
- Verify separate client IPs and authenticated identities receive the
  intended buckets after the deployment proxy behavior is known.
- Verify current auth attempts are limited per IP.
- If an account-based auth sub-limit is implemented later, test that attempts for the same account from different IPs share the intended bucket and invalid/missing emails do not collapse into a blank-account bucket.
- Unauthenticated upload is rejected before Multer runs.
- Authenticated upload is limited before Multer.
- Existing login, profile, booking, payment, doctor and admin routes still work.
- Restart resets in-memory counters as expected.
- `Retry-After` is exposed to frontend JavaScript.

## 10. Deliberately not included in v1

Do **not** initially add:
- A limiter for every individual endpoint.
- Redis or MongoDB rate-limit storage.
- Token bucket/sliding-window algorithms.
- Per-role quotas beyond identity namespaces.
- Automatic retry queues or complex frontend rate-limit state.
- Custom rate-limiting infrastructure.
- Multiple overlapping global and router limiters that count the same request twice.

Add complexity only when a concrete abuse case or production observation requires it.

## 11. Original proposed implementation order

This is the proposal's historical sequence, not a list of remaining
implementation tasks. The repository has backend tests, but no dedicated
rate-limit threshold tests. Proxy trust still requires deployment-specific
verification.

1. Confirm proxy trust / `req.ip` behavior in deployment.
2. Move authenticated identity to `req.auth` and update affected controllers.
3. Install `express-rate-limit`; add the four middleware exports.
4. Mount global API limiter.
5. Attach auth limiter to login/register.
6. Attach authenticated limiter after auth middleware to protected routers.
7. Fix upload order and attach upload limiter before Multer.
8. Add consistent 429 handling and frontend feedback.
9. Run regression and threshold tests.

**Design decision:** Start with a small number of broad policies and one upload-specific protection. Keep the architecture easy to understand and extend; don't create route-by-route limiters without a demonstrated need.

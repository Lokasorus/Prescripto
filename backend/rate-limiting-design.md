# Prescripto — Simplified Rate-Limiting Design

**Status:** Proposed design only. No project files changed.  
**Basis:** The uploaded Prescripto ZIP.  
**Goal:** Add useful abuse protection without creating a limiter for every endpoint or introducing Redis prematurely.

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
        |   AUTH LIMITER (IP + account key)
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
Global IP limiter → authUser → user/upload limiter → Multer → controller
```

First move verified identity from `req.body` to a server-owned field like `req.auth`. Then reordering `authUser` before Multer is safe for controllers that need the authenticated ID. Don't let the limiter or controller trust a submitted `userId`.

## 3. Policy defaults (initial, not measured)

| Limiter | Applies to | Initial default | Key |
|---|---|---:|---|
| Global API | All `/api` routes | 300 requests / minute | IP |
| Auth limiter | Patient, doctor, admin login + patient registration | 20 attempts / 15 minutes | IP |
| Auth account sub-limit | Login attempts | 10 / 15 minutes | HMAC of normalized email or configured admin identity |
| Authenticated API limiter | Protected patient, doctor, admin routes | 120 requests / minute | Role + verified ID |
| Upload limiter | Routes that invoke Multer | 5 uploads / 10 minutes | Role + verified ID |

These are conservative starting values for development/demo and must be tuned against legitimate use. The global IP and authenticated-user limit are broad protection, not a claim that these exact quotas are empirically correct.

## 4. What gets attached where

### `backend/server.js`
- Verify the deployed proxy chain before setting Express `trust proxy`.
- Handle CORS/preflight before rate limiting.
- Mount one global limiter at `/api`.
- Keep JSON and cookie parsing before routes that need those values.
- Keep existing routers and error handling.

### `backend/middlewares/rateLimiters.js` (new)
Create only:
- `globalApiLimiter`
- `authLimiter`
- `authenticatedApiLimiter`
- `uploadLimiter`

Use `express-rate-limit`, fixed window, in-memory store, standard headers enabled, legacy headers disabled, and a consistent JSON 429 handler.

### `backend/routes/userRoute.js`
- Apply `authLimiter` to login and registration.
- Apply authenticated limiter after `authUser` to protected routes.
- Profile upload: `authUser → uploadLimiter → Multer → controller`.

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

- Before login: IP from Express `req.ip`, only after correct proxy trust configuration.
- Login account key: normalized email transformed with HMAC and a dedicated backend secret; never use raw email as the limiter key.
- After login: verified `req.auth.role` + `req.auth.id`.
- Admin: fixed configured admin identity plus IP, because this app uses configured admin credentials rather than an individual admin account record.
- Never use `req.body.userId` as the rate-limit identity.

**Required small auth cleanup:** authentication middleware currently places IDs in `req.body`. Move verified identity to `req.auth`, then update controllers to read the trusted identity from there. This also prevents Multer/body parsing from confusing trusted identity with client input.

## 6. Algorithm and storage

- **Algorithm:** Fixed window. Easy to understand, low overhead, adequate for this initial request-quota use.
- **Library:** `express-rate-limit`.
- **Storage:** In-memory for local development and a single Node process.
- **No Redis now:** The ZIP declares a Render backend service but doesn't establish that multiple backend instances are running. Don't add Redis just for the sake of calling it production-grade.
- **Scale later:** If multiple backend instances must enforce one shared quota, switch to a Redis-backed store. In-memory counters are per process and reset on restart.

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

Frontend:
- Add 429 handling to the existing patient Axios interceptor.
- Show a clear cooldown message.
- Disable repeat actions temporarily where appropriate.
- Don't automatically retry booking or payment requests.
- Admin can adopt the same behavior in its shared API client when convenient; don't refactor all admin Axios calls solely for this feature.

## 8. Failure and limitations

- Memory store reset on backend restart is acceptable for this initial design; it means quotas reset, not that the app data is lost.
- If multiple instances are added, memory counters won't be shared—move to Redis then.
- IP limits can affect users behind shared NAT; account/user limits help balance that.
- Proxy trust must be configured correctly or IP-based limits may group users incorrectly or be spoofable.
- Rate limiting does not replace JWT authentication, ownership checks, payment verification, validation, upload size/type limits, or database uniqueness constraints.
- Keep upload size/type validation as a separate protection; the upload limiter only limits frequency.

## 9. Testing checklist (Stage 5 detail later)

- Under limit returns normal response; over limit returns 429.
- Separate IPs and separate authenticated users have separate buckets.
- Same account login attempts from different IPs hit the account sub-limit.
- Invalid/missing email doesn't create one shared blank-account bucket.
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

## 11. Implementation order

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

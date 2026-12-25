# Backend checks, monitoring, and test roadmap

This is a proposal for backend quality work to add when needed. It describes **future work**, not features currently present in the API. Keep the implementation focused on the Express/MongoDB backend rather than adding frontend monitoring infrastructure that the app does not load.

## Current baseline

- The API starts only after MongoDB and Cloudinary initialization in `server.js`. The root `GET /` route returns `API WORKING`; it is not a dependency health or readiness check.
- There are no dedicated liveness/readiness endpoints, structured request logs, metrics, alert integrations, or backend automated tests.
- `npm test` runs Node's built-in test runner, but the repository currently contains no backend test files, so it exits successfully after discovering zero tests.
- The API has in-memory fixed-window rate limiters. Limits are per process and reset on restart; there is no Redis-backed shared store or Redis cache. The public doctor directory still loads doctors and upcoming appointments from MongoDB and calculates `slots_booked` for the response.
- Before public deployment, verify that Express `req.ip` identifies the real client behind the deployment proxy. If multiple backend instances are used, choose and test shared rate-limit storage.

## Checks worth adding

### 1. Liveness and readiness

Add separate endpoints with clear semantics:

- `GET /health/live`: return success when the Node process can serve requests. Do not query MongoDB on every liveness probe.
- `GET /health/ready`: report whether MongoDB is connected and the API can serve its main workload. Return a non-success status when not ready.

If Cloudinary or a payment provider is temporarily unavailable, decide per operation whether that should make the whole API unready. Usually it should not: image upload or payment routes can return an explicit service-unavailable response while unrelated patient and doctor routes remain usable.

### 2. Request and error checks

- Add one centralized Express error handler and a not-found response, with consistent JSON error shapes and HTTP statuses.
- Validate request bodies, path IDs, uploaded files, and required environment variables at startup or at the boundary where they are used.
- Attach a request/correlation ID to logs and error responses. Do not log passwords, JWTs, cookies, payment secrets, or uploaded file contents.
- Record method, route template, status, duration, and request ID; avoid logging query strings or personal health data by default.

### 3. Operational monitoring

Start with a small set of useful signals:

- HTTP request totals by route and status class, request duration, and 5xx rate.
- MongoDB connection state and operation latency.
- Node process uptime, memory use, event-loop delay, and restart count.
- Booking outcomes: successful bookings, slot conflicts (`409`), and cancellations.
- Payment/provider failures and image-upload failures, without recording credentials or sensitive payloads.

Create alerts only for actionable conditions, such as sustained elevated 5xx responses, readiness failures, abnormal latency, repeated database disconnections, or payment-provider outages. Use the deployment platform's existing metrics/logging first; introduce a metrics or logging package only if those facilities do not meet the need.

## Test plan

The backend currently has no test suite. A practical first version can use Node's built-in `node:test` for unit tests and add an HTTP test helper such as Supertest when route-level integration tests are introduced.

### Unit tests

- `utils/createToken.js`: signing, configured/default expiry, and invalid or missing secret behavior.
- `utils/authCookie.js`: role cookie names, `HttpOnly`, `Secure`, `SameSite`, `Path`, and matching logout clear options.
- Auth middleware: missing, malformed, expired, wrong-role, and valid cookies; ensure legacy auth headers do not authenticate.
- Appointment helpers in `services/appointments.js`: accepted/rejected slot formats, timezone/date normalization, and cancellation eligibility.
- Any request validators or error-mapping helpers added later.

### API integration tests

Use an isolated test database and deterministic environment variables. Do not call production MongoDB, Cloudinary, Razorpay, or real notification services.

- Patient registration: input validation, password hashing, account creation, and cookie issuance without returning a JWT in JSON.
- Patient login/logout: correct and incorrect credentials, cookie clear behavior, and profile restore from a valid cookie.
- Admin and doctor login: role-specific cookies, role separation, authorization failures, and logout.
- Protected routes: missing/invalid/expired cookies return `401`; valid sessions can only access the authenticated account's data.
- CORS and origin policy: configured web origins work with credentials; unapproved origins are rejected.
- Upload and payment routes: validation and provider failure responses using mocks.

### Database and concurrency tests

Run these against a disposable MongoDB test database so indexes and concurrent writes behave realistically:

- Two simultaneous booking requests for the same doctor/time produce exactly one reservation and one conflict.
- Cancelling an appointment releases its slot for a later booking; repeated cancellation does not alter another reservation.
- Doctor-list responses contain the expected booked slots, and changes made by booking/cancellation appear on the next uncached read.
- Dashboard counts and appointment ownership filters return only the expected records.

### Rate-limit tests

Test the exact threshold and window behavior, `429` response and `Retry-After`, IPv4/IPv6 client keying, and multi-instance behavior if a shared store is used. Redis must be explicitly connected and its outage policy tested before it is selected as the store. A local in-memory limiter is not a shared limit across multiple server instances.

## Suggested order

1. Establish the baseline with backend syntax checks and the frontend/admin builds.
2. Add liveness/readiness and standardized error handling.
3. Add unit tests for auth and appointment helpers.
4. Add isolated API integration tests for login, cookies, and protected routes.
5. Add concurrency tests for appointment uniqueness.
6. Connect deployment logs/metrics and alert on a small set of actionable conditions.
7. Before public deployment, decide where rate limiting belongs and verify the chosen implementation under single- and multi-instance operation.

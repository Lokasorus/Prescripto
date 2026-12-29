# Backend checks, monitoring, and test roadmap

This is a proposal for backend quality work to add when needed. It describes **future work**, not features currently present in the API. Keep the implementation focused on the Express/MongoDB backend rather than adding frontend monitoring infrastructure that the app does not load.

## Current baseline

- The API starts only after MongoDB and Cloudinary initialization in `server.js`. The root `GET /` route returns `API WORKING`; it is not a dependency health or readiness check.
- There are no dedicated liveness/readiness endpoints, structured request logs, metrics, or alert integrations.
- The backend has 29 automated tests across unit and integration suites, using Node's built-in test runner, Supertest, and an isolated `mongodb-memory-server` database. The test-only Express app mounts the production routers but duplicates some server middleware setup; importing or starting the production server is not covered.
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

## Remaining test and quality work

The existing suite covers authentication cookies/JWTs and role middleware,
patient registration/login, protected routes, CORS/root response, appointment
normalization, booking concurrency, ownership/cancellation, and payment
ownership. It does not cover every controller or deployment behavior. Keep the
full test inventory and phased test recommendations in
[testing-strategy.md](../testing-strategy.md).

Priority gaps:

- Extract a shared Express app/configuration seam so tests exercise the same
  middleware setup as production, and add a focused startup/configuration
  test.
- Add threshold/window tests for the rate limiters, including `429` and
  `Retry-After`; proxy/client-IP behavior must be verified against the actual
  deployment before setting `trust proxy`.
- Add focused tests for provider-backed payment and upload success/failure
  paths without calling live services.
- Add frontend component tests and a small browser smoke test for sign-in,
  session restoration, and cookie behavior.
- Run backend tests, both frontend lint/builds, and later browser checks in CI.

The current backend tests use a test-only app and call
`prepareAppointmentStorage()` on the isolated database. They do not prove that
production startup installs the appointment index.

## Suggested order

1. Resolve the appointment migration/index rollout and other pre-release blockers in [FUTURE_WORK.md](../FUTURE_WORK.md).
2. Share production and test Express configuration, then add coverage for the actual bootstrap path.
3. Add only the targeted rate-limit, provider-boundary, and session-restoration tests that cover current gaps.
4. Add liveness/readiness and consistent error handling if required by the deployment.
5. Add CI for backend tests and frontend/admin lint/build; add browser E2E only for critical user journeys.
6. Use deployment logs/metrics first and add alerts for actionable conditions.

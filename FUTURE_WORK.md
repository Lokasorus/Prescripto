# Prescripto future work and release checklist

This document tracks work that is **not implemented yet**. It is separate from
the current setup instructions in [Readme.md](Readme.md) and current test status
in [testing-strategy.md](testing-strategy.md). Do not treat a checklist item as
done until its acceptance checks pass.

## Before any public production launch

- [ ] **Investigate and rotate credentials found in repository history.** Historical
  backend environment-file revisions contain nonempty credential fields. Verify
  each value out of band without copying it into logs or reports. Treat any
  usable value as compromised: rotate the MongoDB credential, Cloudinary and
  Razorpay secrets, admin password, and JWT secret. Rotating the JWT secret
  invalidates existing tokens. After rotation, coordinate removal of sensitive
  history and verify all branches/remotes; deleting only the current file is
  insufficient.
- [ ] **Install appointment uniqueness safely in production.** Back up the
  database, identify/resolve duplicate active doctor/time slots, run the legacy
  slot-key migration, create and verify the partial unique index, and only then
  accept bookings. Add startup/deployment behavior that fails clearly if the
  required index is absent. Never run the migration against live data without
  a reviewed rollout plan.
- [ ] **Fix admin/doctor session restoration.** The app mounts both role
  contexts, but both currently respond to the same 401 event. A normal 401 from
  the inactive role's session probe can race with the valid probe and clear the
  active role. Use role-specific expiry handling and test reload/session
  restoration for both roles, including both response orderings.
- [ ] **Set and verify production cookie policy.** For separate-site frontend
  and API domains, configure `COOKIE_SAME_SITE=none` and HTTPS/Secure cookies.
  The current Render Blueprint does not declare this variable. Test sign-in,
  reload, protected API calls, and logout in browsers on the actual deployed
  domains.
- [ ] **Resolve dependency advisories.** The 2026-12-29 audit snapshot reported
  backend production dependencies with 3 critical and 10 high advisories;
  frontend and admin each had 4 high and 1 moderate production advisories.
  Full frontend/admin audits also included critical development-toolchain
  findings. Update dependencies and lockfiles, then rerun production and full
  audits, backend tests, frontend/admin lint, and all builds.
- [ ] **Use production-appropriate hosting.** The Render Blueprint currently
  selects the Free plan, which can sleep and has ephemeral storage. Select an
  appropriate production plan. Document and test MongoDB backup, restore, and
  access-control procedures for the external database.

## Before enabling affected features

- [ ] **Verify rate-limit client IPs.** Determine the deployed proxy chain and
  configure only the necessary trusted proxy/hops. Do not set Express
  `trust proxy` blindly to `true`. Test that users are not all charged against
  one proxy IP and that forwarded headers cannot be spoofed. Add threshold,
  window, and `Retry-After` tests.
- [ ] **Harden uploads.** Add file-size and file-type limits, collision-resistant
  stored names, and guaranteed temporary-file cleanup on upload success and
  failure. Keep auth and upload-frequency limits before Multer. Test oversized,
  malformed, and provider-failure cases.
- [ ] **Harden and test Razorpay verification.** Verify the Checkout HMAC
  signature on the server, bind the verified order to the owned appointment,
  and check expected amount/currency before marking payment complete. Decide
  whether webhooks are needed to reconcile payments if the browser closes
  before its callback completes. Use provider mocks in tests, not live
  credentials.
- [ ] **Remove sensitive browser-console output.** Stop logging appointment,
  patient/profile, and payment response objects in production frontend code.
  Keep logs free of credentials, cookies, tokens, and unnecessary personal
  data.

## Testing, reliability, and maintenance

- [ ] **Share the production Express app setup with tests.** The test helper
  currently recreates some server middleware and routes without importing
  `server.js`. Extract an import-safe app factory and test the same CORS,
  limiter, parser, and routing configuration used in production.
- [ ] **Add focused missing tests.** Cover rate-limit thresholds, upload
  validation/cleanup, Razorpay provider verification, and admin/doctor
  session restoration. The current backend suite has 29 tests; do not add a
  large E2E suite until these highest-risk gaps are covered.
- [ ] **Add lightweight UI and CI checks.** Add a small frontend/admin
  component or browser smoke suite for login, session restore, booking, and
  logout; then configure CI to run backend tests and frontend/admin lint/build.
- [ ] **Improve error handling.** Centralize API error mapping, return
  appropriate HTTP status codes, avoid exposing raw database/provider error
  messages to clients, and validate request bodies and required environment
  variables at clear boundaries.
- [ ] **Add operational visibility.** If the deployment needs it, add separate
  liveness/readiness checks, structured privacy-conscious logs, and a small
  set of actionable alerts. The current `GET /` response is only a basic
  `API WORKING` response, not a readiness check.
- [ ] **Correct lockfile ignore policy.** `.gitignore` currently ignores
  package-lock filenames even though each application's lockfile is tracked.
  Remove the ignore mismatch so future lockfile changes remain easy to stage.

## Optional deployment scope

- [ ] Add app Dockerfiles/full Compose deployment only if containerized app
  deployment becomes a requirement. The existing [docker-compose.yml](docker-compose.yml)
  is for local MongoDB only.

# Prescripto backend

Copy [`.env.example`](./.env.example) to `.env` and configure `MONGODB_URI`, `JWT_SECRET`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` before starting the server. Cloudinary and Razorpay settings are optional; leave their values blank to disable those integrations. See the [local development setup](../Readme.md#2-configure-environment-variables) for configuration details.

Use `npm ci` and `npm start` in this folder. The server listens after connecting to MongoDB and configuring Cloudinary; all Cloudinary settings may be blank. The included Render Blueprint sets this folder as the service root; see the [deployment instructions](../Readme.md#deploying-the-backend-on-render).

| Environment variable | Purpose |
| --- | --- |
| `PORT` | HTTP port; defaults to `4000`. The hosting platform may provide this value. |
| `NODE_ENV` | Runtime environment. In production, auth cookies are Secure automatically. |
| `MONGODB_URI` | Required MongoDB connection URI. Mongoose selects the `prescripto` database with `dbName`. |
| `JWT_SECRET` | Required server-side signing secret. Use a unique random value; never expose it to either frontend. |
| `JWT_EXPIRES_IN` | JWT lifetime; defaults to `7d`. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Required credentials for the configured administrator login. |
| `CORS_ORIGINS` | Comma-separated exact origins allowed to make credentialed requests. `FRONTEND_URL` and `ADMIN_URL` also add allowed origins; HTTP or HTTPS localhost/127.0.0.1 origins are allowed for development. Configure production origins using one of these variables. |
| `COOKIE_SAME_SITE` | Session-cookie SameSite policy. Defaults to `lax`; cross-site deployments may use `none`, which requires secure cookies and HTTPS. |
| `COOKIE_SECURE` | Set to `true` to mark cookies Secure outside production. Production always enables Secure cookies. |
| `CLOUDINARY_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_SECRET_KEY` | Optional image-upload integration. Leave all three blank to disable uploads; a partial configuration prevents startup. |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Optional online-payment integration. Leave both blank to disable payments; configure both to enable them. The matching public Checkout Key ID is also required in the patient frontend environment. |
| `CURRENCY` | Payment currency; defaults to `INR`. |

Authentication tokens are set as role-specific HttpOnly cookies and are not returned in login responses. The browser sends them automatically with credentialed API requests. Use HTTPS in production; client applications cannot read these cookies.

For the complete request-by-request explanation, see [Authentication, JWTs, and session cookies](../AUTHENTICATION_FLOW.md).

## Booking and cancellation

Booking normalizes the date and time and stores a slot key on each new appointment. Cancelling marks the appointment as cancelled; retrying a cancellation only affects that appointment, and completed visits cannot be cancelled. The appointment model defines a partial unique index intended to prevent duplicate active bookings, and `prepareAppointmentStorage()` contains the legacy-slot backfill and index creation.

**Important:** `prepareAppointmentStorage()` is not currently called by server startup. The unique index and legacy backfill therefore are not automatically installed, so concurrent bookings are not guaranteed to be exclusive and startup does not reject duplicate legacy slots. Do not rely on the intended index-based conflict behavior until that initializer is wired into startup and the migration is run against existing data.

## Rate limiting, operational checks, and tests

The API applies four in-memory rate limits: 300 requests per IP per minute
globally, 20 auth requests per IP per 15 minutes, 120 protected requests per
verified identity per minute, and 5 uploads per identity per 10 minutes. These
counters reset on process restart and are not shared across multiple backend
instances. The current auth limit is IP-based; there is no separate
account-based login limit. Express proxy trust is not configured, so verify
deployed `req.ip` behavior before relying on IP-based quotas. See
[rate-limiting-design.md](./rate-limiting-design.md) for implementation details
and known limitations.

The backend currently has 29 automated tests using Node's test runner,
Supertest, and an isolated `mongodb-memory-server` database. Run these commands
from this directory:

```bash
npm test
npm run test:unit
npm run test:integration
npm run test:watch
```

Integration tests mount the real routers in a test-only Express app; they do
not import or start `server.js`, so they do not verify production bootstrap.
The test database calls `prepareAppointmentStorage()` to install its indexes.
Production startup does not currently call that initializer: the migration and
partial unique index are therefore not installed automatically in production.
Check the existing database for duplicate active slots, back up the data, and
complete a controlled migration/index rollout before relying on exclusive
booking behavior.

There is no Redis-backed rate-limit store and no dedicated liveness/readiness
endpoint. `GET /` returns the plain text `API WORKING` response after the
server has connected to MongoDB; it is not a dependency health check. The
doctor directory derives booked slots from MongoDB on each request. See
[QUALITY_CHECKS_ROADMAP.md](./QUALITY_CHECKS_ROADMAP.md) for remaining
operational work and [FUTURE_WORK.md](../FUTURE_WORK.md) for the prioritized
pre-release checklist.

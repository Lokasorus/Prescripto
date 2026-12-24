# Prescripto backend

Copy [`.env.example`](./.env.example) to `.env` and configure the required MongoDB, JWT, and admin credentials before starting the server. Cloudinary and Razorpay settings are optional; leave their values blank to disable those integrations. See the [local development setup](../Readme.md#2-configure-environment-variables) for configuration details.

Use `npm ci` and `npm start` in this folder. The server listens after connecting to MongoDB and running Cloudinary configuration; Cloudinary may be left unconfigured.

| Environment variable | Purpose |
| --- | --- |
| `CORS_ORIGINS` | Comma-separated exact origins allowed to make credentialed requests. `FRONTEND_URL` and `ADMIN_URL` also add allowed origins; HTTP or HTTPS localhost/127.0.0.1 origins are allowed for development. Configure production origins using one of these variables. |
| `COOKIE_SAME_SITE` | Session-cookie SameSite policy. Defaults to `lax`; cross-site deployments may use `none`, which requires secure cookies and HTTPS. |
| `COOKIE_SECURE` | Set to `true` to mark cookies Secure outside production. Production always enables Secure cookies. |

Authentication tokens are set as role-specific HttpOnly cookies and are not returned in login responses. The browser sends them automatically with credentialed API requests. Use HTTPS in production; client applications cannot read these cookies.

For the complete request-by-request explanation, see [Authentication, JWTs, and session cookies](../AUTHENTICATION_FLOW.md).

## Booking and cancellation

Booking normalizes the date and time and stores a slot key on each new appointment. Cancelling marks the appointment as cancelled; retrying a cancellation only affects that appointment, and completed visits cannot be cancelled. The appointment model defines a partial unique index intended to prevent duplicate active bookings, and `prepareAppointmentStorage()` contains the legacy-slot backfill and index creation.

**Important:** `prepareAppointmentStorage()` is not currently called by server startup. The unique index and legacy backfill therefore are not automatically installed, so concurrent bookings are not guaranteed to be exclusive and startup does not reject duplicate legacy slots. Do not rely on the intended index-based conflict behavior until that initializer is wired into startup and the migration is run against existing data.

## Operational checks and tests

The backend currently has no request rate limiter, Redis cache, health/readiness endpoints, or automated test suite. The doctor directory still derives booked slots from MongoDB on each request. See [Backend quality roadmap](./QUALITY_ROADMAP.md) for checks, monitoring, and tests to consider before expanding or deploying the API.

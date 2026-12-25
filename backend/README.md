# Prescripto backend

Use `npm ci` and `npm start` in this folder. The server starts listening after it connects to MongoDB and prepares the appointment indexes. Keep the existing MongoDB, JWT, admin, Cloudinary and Razorpay environment variables configured.

| Environment variable | Purpose |
| --- | --- |
| `CORS_ORIGINS` | Comma-separated frontend and admin origins allowed to make credentialed requests. Production origins must be listed here. Localhost origins are allowed for development. |
| `COOKIE_SAME_SITE` | Session-cookie SameSite policy. Defaults to `lax`; cross-site deployments may use `none`, which requires secure cookies and HTTPS. |
| `COOKIE_SECURE` | Set to `true` to mark cookies Secure outside production. Production always enables Secure cookies. |

Authentication tokens are set as role-specific HttpOnly cookies and are not returned in login responses. The browser sends them automatically with credentialed API requests. Use HTTPS in production; client applications cannot read these cookies.

For the complete request-by-request explanation, see [Authentication, JWTs, and session cookies](../AUTHENTICATION_FLOW.md).

## Booking and cancellation

An appointment is the authoritative reservation. Booking normalizes the date and time, so `09:30` and `9:30 AM` match the same slot. A partial unique index allows one active appointment per doctor and slot. Cancelling sets `cancelled` on the same appointment, which releases its unique key for a new booking. Retrying a cancellation affects only the original appointment. Two simultaneous bookings for the same slot yield one success and an HTTP 409 for the competing write. Completed visits retain their reservations.

Before rolling out against a database created by the prior version, pause booking writes from the prior backend. Startup fills in missing slot keys on legacy active appointments and builds the indexes. If a legacy time cannot be normalized or two active appointments already refer to the same slot, startup stops so the records can be resolved explicitly. It does not delete or silently cancel appointments. This is a schema rollout requirement for the public deployment. The frontend and backend should be released together so the new client always sends locale-independent slot times.

## Operational checks and tests

The backend currently has no request rate limiter, Redis cache, health/readiness endpoints, or automated test suite. The doctor directory still derives booked slots from MongoDB on each request. See [Backend quality roadmap](./QUALITY_ROADMAP.md) for checks, monitoring, and tests to consider before expanding or deploying the API.

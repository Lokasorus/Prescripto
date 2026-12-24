# Prescripto backend

Use `npm ci` and `npm start` in this folder. The server starts listening after it connects to MongoDB and prepares the appointment indexes. Keep the existing MongoDB, JWT, admin, Cloudinary and Razorpay environment variables configured.

| Environment variable | Purpose |
| --- | --- |
| `REDIS_URL` | Redis connection URL for the public doctor directory cache and shared rate limits. Use a private connection and the provider's TLS URL where applicable. |
| `REDIS_KEY_PREFIX` | Namespace for the deployment's keys if several apps or environments use the same Redis database. Defaults to `prescripto`. |
| `TRUST_PROXY_HOPS` | Number of trusted proxy hops for `req.ip`. Defaults to zero. Set it only for a deployment with a known ingress path where clients cannot connect directly around the proxy. |
| `CORS_ORIGINS` | Comma-separated frontend and admin origins allowed to make credentialed requests. Production origins must be listed here. Localhost origins are allowed for development. |
| `COOKIE_SAME_SITE` | Session-cookie SameSite policy. Defaults to `lax`; cross-site deployments may use `none`, which requires secure cookies and HTTPS. |
| `COOKIE_SECURE` | Set to `true` to mark cookies Secure outside production. Production always enables Secure cookies. |

Authentication tokens are set as role-specific HttpOnly cookies and are not returned in login responses. The browser sends them automatically with credentialed API requests. Use HTTPS in production; client applications cannot read these cookies.

For the complete request-by-request explanation, see [Authentication, JWTs, and session cookies](../AUTHENTICATION_FLOW.md).

## Booking and cancellation

An appointment is the authoritative reservation. Booking normalizes the date and time, so `09:30` and `9:30 AM` match the same slot. A partial unique index allows one active appointment per doctor and slot. Cancelling sets `cancelled` on the same appointment, which releases its unique key for a new booking. Retrying a cancellation affects only the original appointment. Two simultaneous bookings for the same slot yield one success and an HTTP 409 for the competing write. Completed visits retain their reservations.

Before rolling out against a database created by the prior version, pause booking writes from the prior backend. Startup fills in missing slot keys on legacy active appointments and builds the indexes. If a legacy time cannot be normalized or two active appointments already refer to the same slot, startup stops so the records can be resolved explicitly. It does not delete or silently cancel appointments. This is a schema rollout requirement for the public deployment. The frontend and backend should be released together so the new client always sends locale-independent slot times.

## Cache and limits

The public doctor directory uses a 15-second Redis cache. Booking, cancellation, adding doctors, and public profile or availability changes invalidate it. A generation check prevents a read already in progress from caching old data after a successful invalidation. The underlying listing derives booked times from appointments. A warm cache may briefly show stale availability if Redis was unavailable during invalidation, but booking still checks MongoDB's unique index. Without usable Redis, the directory reads from MongoDB. `X-Directory-Cache` indicates `HIT`, `MISS`, or `BYPASS`.

Sign-in and registration share a limit of 10 requests per IP in a 60-second window. A patient can submit 8 booking requests per 60 seconds. Protected paths return 429 and a `Retry-After` header when the limit is exceeded. Use Redis when running more than one backend instance. With no Redis URL, the server uses bounded process-local counters for development. When configured Redis is unavailable, the limited endpoints return 503 while the public directory remains available.

# Authentication, JWTs, and session cookies

This guide describes the current authentication flow in Prescripto: patient signup/login, admin and doctor login, browser session restoration, protected API calls, and logout. The patient site is in [frontend/](frontend/), the admin/doctor site is in [admin/](admin/), and the Express API is in [backend/](backend/).

## The important distinction

- **JWT** is the signed credential. The backend creates it and later verifies its signature and expiry.
- **Cookie** is how the browser stores and transports that credential. The JWT is in the browser's cookie jar, not MongoDB, `localStorage`, JavaScript state, or the login response JSON.
- **React auth state** is only an in-memory boolean plus fetched profile data. It is not the JWT and cannot be used to authenticate an API call by itself.

JWTs are signed, not encrypted. A JWT payload can be decoded by anyone who obtains the token, so it must not contain passwords or other secrets. Each JWT includes a role claim so the matching middleware can reject a token issued for a different kind of account. Patient and doctor tokens also include their database ID; the admin token has no database ID.

There is no server-side session row for these logins: each protected request proves possession of a valid signed JWT, and handlers query MongoDB as needed. Clearing a cookie logs out that browser, but does not revoke a JWT that was separately copied; that token remains usable until it expires.

## End-to-end view

```text
Browser (React)                          Express API                         MongoDB
      |                                       |                                  |
      | POST signup/login + credentials      |                                  |
      |-------------------------------------->| validate input / compare password|
      |                                       | hash new password if signup      |
      |                                       | save/find account -------------->|
      |                                       |<---------------- account record  |
      |                                       | sign JWT                          |
      | Set-Cookie: HttpOnly session cookie  |                                  |
      |<--------------------------------------| JSON: { success: true }           |
      |                                       |                                  |
      | Later API call (browser sends cookie) |                                  |
      |-------------------------------------->| cookie-parser -> auth middleware |
      |                                       | jwt.verify -> attach account ID  |
      |                                       | handler / database operation --->|
      |<--------------------------------------| JSON response                    |
```

In production, the cookie has the `Secure` attribute, so browsers only send it over HTTPS. `HttpOnly` prevents page JavaScript from reading it. `SameSite=Lax` is the default; `SameSite=None` is available for a genuinely cross-site deployment and requires secure cookies.

## 1. App starts and restores an existing session

### Patient application

1. [frontend/src/main.jsx](frontend/src/main.jsx) removes any old `token` value left in `localStorage` by the previous bearer-token implementation, then mounts the React app.
2. [frontend/src/context/AppContext.jsx](frontend/src/context/AppContext.jsx) starts with `token === false`. Here, `token` is a historical variable name: it is only a truthy/falsy React session flag, never a JWT.
3. The context calls `loadUserProfileData()`, which sends `GET /api/user/get-profile`.
4. [frontend/src/api/api.js](frontend/src/api/api.js) is the Axios client. `withCredentials: true` allows the browser to attach cookies to API requests, including when the API has a different origin.
5. If the cookie is valid, the profile endpoint returns the user data. The context stores that data in React state and changes the session flag to `true`. If no valid cookie exists, the API returns `401`; the response interceptor dispatches `session-expired`, and the UI remains logged out.

The public doctor-list request can work without a session. Protected patient features use the session state to decide what UI to show.

### Admin and doctor application

[admin/src/main.jsx](admin/src/main.jsx) enables `axios.defaults.withCredentials` and removes the old `aToken` and `dToken` localStorage values.

On startup, [admin/src/context/AdminContext.jsx](admin/src/context/AdminContext.jsx) calls `GET /api/admin/session`; [admin/src/context/DoctorContext.jsx](admin/src/context/DoctorContext.jsx) calls `GET /api/doctor/session`. Each endpoint runs its role's auth middleware. A successful response sets the corresponding in-memory flag; a `401` leaves that role logged out. The contexts do not read a JWT from storage.

**Known current limitation:** both contexts are mounted together and the admin
Axios interceptor sends every `401` through one shared
`admin-session-expired` event. Both contexts listen for that event. Since one
role's session probe normally returns `401` for the other role, response timing
can cause that expected `401` to clear an already-restored session for the
other role. Role-specific session-expiry handling is tracked in
[FUTURE_WORK.md](FUTURE_WORK.md); the behavior above describes the intended
flow, not a guarantee that session restoration is race-free today.

## 2. Patient signup

1. [frontend/src/pages/Login.jsx](frontend/src/pages/Login.jsx) collects the name, email, and password and sends `POST /api/user/register` through `api.js`.
2. [backend/server.js](backend/server.js) applies the global API IP limit. [backend/routes/userRoute.js](backend/routes/userRoute.js) then applies the shared IP-based `authLimiter` to registration and calls `registerUser` in [backend/controllers/userController.js](backend/controllers/userController.js).
3. `registerUser` checks required fields, validates the email, and enforces a minimum password length. It hashes the password with `bcrypt` before saving the patient using [backend/models/userModel.js](backend/models/userModel.js). The plaintext password is not stored in MongoDB.
4. After the database save succeeds, the controller creates a JWT containing the new user's ID and `role: 'user'` with [backend/utils/createToken.js](backend/utils/createToken.js).
5. The controller passes that JWT to `setAuthCookie(res, 'user', token)` from [backend/utils/authCookie.js](backend/utils/authCookie.js). Express responds with a `Set-Cookie` header and a JSON body containing only `{ success: true }`.
6. The browser stores the cookie in its cookie jar. `Login.jsx` then calls `loadUserProfileData()`. When the protected profile request succeeds, the context updates React state and the login page navigates to the home page.

Signup creates the account **and signs the user in**; there is no second login request after successful registration.

## 3. Patient login

1. [frontend/src/pages/Login.jsx](frontend/src/pages/Login.jsx) sends `POST /api/user/login` with the email and password.
2. [backend/server.js](backend/server.js) applies the global API IP limit. [backend/routes/userRoute.js](backend/routes/userRoute.js) then applies the shared IP-based `authLimiter` and calls `loginUser`.
3. `loginUser` loads the account from MongoDB and uses `bcrypt.compare` to compare the submitted password with the stored hash.
4. On a match, it creates a signed JWT with the user's database ID and `role: 'user'`, then sets the `user_session` cookie. It does not return the JWT in JSON.
5. The same profile-loading request described above verifies the session from the browser cookie and updates the UI.

An invalid email/password response does not set a new session cookie.

## 4. JWT creation and what is inside it

[backend/utils/createToken.js](backend/utils/createToken.js) calls `jsonwebtoken`'s `jwt.sign(payload, JWT_SECRET, ...)`. `JWT_SECRET` is a server-side environment secret; it is never sent to the browser. The lifetime is configured by `JWT_EXPIRES_IN`, defaulting to `7d`.

JWTs have three dot-separated parts:

```text
header.payload.signature
```

The header describes the signing algorithm, the payload contains claims, and the signature lets the backend detect tampering. The first two parts are encoded, not encrypted. Current claims are:

| Session | Payload |
| --- | --- |
| Patient | `{ id: <patient MongoDB ID>, role: 'user' }` |
| Doctor | `{ id: <doctor MongoDB ID>, role: 'doctor' }` |
| Admin | `{ role: 'admin' }` |

The admin login first compares the submitted credentials with `ADMIN_EMAIL` and `ADMIN_PASSWORD` in [backend/controllers/adminController.js](backend/controllers/adminController.js). The password itself is **not** put into the JWT. All three role middlewares verify the token; patient and doctor middleware also check the expected `role` and require an `id`, while [backend/middlewares/auth.admin.js](backend/middlewares/auth.admin.js) checks `role: 'admin'`.

## 5. Cookie settings and how the browser sends them

[backend/utils/authCookie.js](backend/utils/authCookie.js) defines separate cookie names:

| Role | Cookie name |
| --- | --- |
| Patient | `user_session` |
| Admin | `admin_session` |
| Doctor | `doctor_session` |

Cookies are host-only because no `Domain` is configured. Shared options are:

- `HttpOnly: true` — JavaScript cannot read the cookie using `document.cookie`.
- `Secure: true` in production, or when `COOKIE_SECURE=true` — the browser sends the cookie only over HTTPS.
- `SameSite: Lax` by default — restricts many cross-site cookie sends.
- `Path: /` — makes the session available to the API paths.

[backend/server.js](backend/server.js) installs `cookie-parser` before the API routers, so the raw `Cookie` request header is parsed into `req.cookies`. It also enables credentialed CORS only for configured origins and rejects requests whose `Origin` is not allowed. This origin check is an additional CSRF defense; it does not replace HTTPS or the cookie's SameSite policy.

`CORS_ORIGINS` is a comma-separated list of exact frontend/admin origins. `FRONTEND_URL` and `ADMIN_URL` are also included. Localhost is allowed for development. For separate-site production deployments, configure the exact origins and set `COOKIE_SAME_SITE=none`; this setting is rejected unless cookies are secure. Deploy both sites over HTTPS.

## 6. A protected request: cookie to middleware to handler

For example, [frontend/src/pages/Appointment.jsx](frontend/src/pages/Appointment.jsx) sends a booking request through the shared Axios client. It does not add a token header:

```js
api.post('/api/user/book-appointment', { docId, slotDate, slotTime })
```

The request path is:

1. Axios sends the request with credentials enabled. The browser attaches `user_session` automatically when cookie rules allow it.
2. [backend/server.js](backend/server.js) has already run `cookie-parser`, so the middleware can read `req.cookies.user_session`.
3. [backend/server.js](backend/server.js) applies the global API IP limit. [backend/routes/userRoute.js](backend/routes/userRoute.js) declares the booking route as `authUser`, then `authenticatedApiLimiter`, then `bookAppointment`.
4. [backend/middlewares/authUser.js](backend/middlewares/authUser.js) reads only the patient cookie. It calls `jwt.verify(token, JWT_SECRET)`. This checks the signature and the JWT's expiry; decoding alone would not prove authenticity.
5. If the token is missing, invalid, expired, missing its patient role claim, or has a different role, the middleware stops the request with HTTP `401`. Otherwise it puts the verified user ID in `req.auth.userId` and calls `next()`.
6. [backend/middlewares/rateLimiters.js](backend/middlewares/rateLimiters.js) keys the authenticated API limit using that verified identity. [backend/controllers/userController.js](backend/controllers/userController.js) also reads the identity from `req.auth`, so the request body cannot choose the authenticated patient ID.
7. The controller returns its JSON response. The frontend updates page state from that result.

The doctor flow follows the same pattern with `authDoctor`, `doctor_session`, `role: 'doctor'`, and `req.auth.docId`. Admin routes use `authAdmin` and `admin_session`; the admin middleware checks `role: 'admin'` before the authenticated limiter runs.

### Role-claim compatibility

Before role claims were added, patient and doctor JWTs contained only `{ id }`, so their middleware verified the signature and expiry but did not check which kind of account the token represented. New patient and doctor logins now issue `{ id, role }`, and the corresponding middleware requires the matching role. This prevents a valid token from one role from being accepted by another role's middleware, even if it is presented in the wrong cookie.

Existing patient and doctor cookies contain role-less JWTs. They will receive `401` on protected requests after this change and must sign in again to receive a token with the new claim. Cookie names, login credentials, response JSON, admin token behavior, and the browser's cookie-based transport do not otherwise change.

Examples of protected routes are in:

- Patient: `GET /api/user/get-profile`, `POST /api/user/book-appointment`, and `GET /api/user/appointments` in [backend/routes/userRoute.js](backend/routes/userRoute.js).
- Doctor: appointments, profile, dashboard, and appointment actions in [backend/routes/doctorRoute.js](backend/routes/doctorRoute.js).
- Admin: doctors, appointments, dashboard, and availability actions in [backend/routes/adminRoute.js](backend/routes/adminRoute.js).

The patient's authenticated UI and requests are in [frontend/src/pages/MyProfile.jsx](frontend/src/pages/MyProfile.jsx), [frontend/src/pages/MyAppointments.jsx](frontend/src/pages/MyAppointments.jsx), and [frontend/src/pages/Appointment.jsx](frontend/src/pages/Appointment.jsx). Admin/doctor requests are made from their contexts and pages, including [admin/src/context/AdminContext.jsx](admin/src/context/AdminContext.jsx), [admin/src/context/DoctorContext.jsx](admin/src/context/DoctorContext.jsx), [admin/src/pages/admin/AddDoctor.jsx](admin/src/pages/admin/AddDoctor.jsx), and [admin/src/pages/doctor/DoctorProfile.jsx](admin/src/pages/doctor/DoctorProfile.jsx).

## 7. Patient, admin, and doctor are separate sessions

The patient site and admin/doctor site use different cookie names and different auth middleware. Admin and doctor login are handled by `loginAdmin` and `loginDoctor`; successful login sets the matching role cookie and clears the other admin/doctor cookie. The admin/doctor UI stores only the booleans `aToken` and `dToken` in React state to control navigation and page rendering.

Patient signup/login, admin login, and doctor login return success data, not a JWT. In every case the credential is transported in `Set-Cookie` and later in the browser-managed `Cookie` request header.

## 8. Logout and expired sessions

- Patient logout calls `POST /api/user/logout`. `logoutUser` clears `user_session` using the same cookie path/options. The frontend then clears the in-memory session flag and profile data.
- Admin/doctor logout calls both role logout endpoints. Each controller clears its role cookie. [admin/src/components/Navbar.jsx](admin/src/components/Navbar.jsx) clears the in-memory role flags after the server responds.
- When a protected request returns `401`, the patient Axios interceptor dispatches `session-expired`; the admin Axios interceptor dispatches `admin-session-expired`. The patient context handles its own event. Both admin and doctor contexts currently handle the shared admin event, so an expected 401 from the inactive role can clear the other role's state; see the known limitation above and [FUTURE_WORK.md](FUTURE_WORK.md).
- When an API request returns `429`, the patient and admin/doctor Axios interceptors display the rate-limit message. Local error handlers do not show a duplicate toast for that response.
- The JWT itself expires based on `JWT_EXPIRES_IN` (seven days by default). A cookie may still exist after JWT expiry, but `jwt.verify` rejects it; the user must log in again.

The logout endpoints clear cookies in the browser; JWTs are not kept in a server-side revocation list in this implementation.

## File map

| Concern | Files |
| --- | --- |
| Patient login UI and React session state | [Login.jsx](frontend/src/pages/Login.jsx), [AppContext.jsx](frontend/src/context/AppContext.jsx), [Navbar.jsx](frontend/src/components/Navbar.jsx) |
| Patient API client and cookie credentials | [api.js](frontend/src/api/api.js) |
| Admin/doctor login, session restore, and logout | [Login.jsx](admin/src/pages/Login.jsx), [AdminContext.jsx](admin/src/context/AdminContext.jsx), [DoctorContext.jsx](admin/src/context/DoctorContext.jsx), [Navbar.jsx](admin/src/components/Navbar.jsx), [main.jsx](admin/src/main.jsx) |
| JWT creation and cookie attributes | [createToken.js](backend/utils/createToken.js), [authCookie.js](backend/utils/authCookie.js) |
| Cookie parsing, CORS, and origin validation | [server.js](backend/server.js) |
| Login/signup, cookie issuance, and cookie clearing | [userController.js](backend/controllers/userController.js), [adminController.js](backend/controllers/adminController.js), [doctorController.js](backend/controllers/doctorController.js) |
| Cookie verification and user/doctor/admin identity injection | [authUser.js](backend/middlewares/authUser.js), [authDoctor.js](backend/middlewares/authDoctor.js), [auth.admin.js](backend/middlewares/auth.admin.js) |
| API route and middleware order | [userRoute.js](backend/routes/userRoute.js), [doctorRoute.js](backend/routes/doctorRoute.js), [adminRoute.js](backend/routes/adminRoute.js) |
| Account records and password hashes | [userModel.js](backend/models/userModel.js), [doctorModel.js](backend/models/doctorModel.js) |

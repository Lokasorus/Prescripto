# Prescripto — Doctor Appointment Booking System

Prescripto is a MERN-stack application for discovering doctors and booking and managing medical appointments. It contains three applications in one repository:

- **Patient portal (`frontend/`)** — patient registration and login, doctor discovery, appointment booking, profile management and appointment history.
- **Admin and doctor portal (`admin/`)** — a separate application for administrator and doctor login, doctor management and appointment management.
- **Backend API (`backend/`)** — an Express API that handles authentication, authorization, application logic, MongoDB access, image uploads and payments.

The patient portal and admin/doctor portal are separate React applications. Both communicate with the same backend API.

## Technology

- **Frontend:** React, Vite, React Router, Axios and Tailwind CSS
- **Backend:** Node.js, Express and Mongoose
- **Database:** MongoDB
- **Authentication:** JSON Web Tokens (JWT) and bcrypt
- **Image uploads:** Multer and Cloudinary
- **Payments:** Razorpay

## Local development setup

### Prerequisites

- Node.js **20.19+** or **22.12+**
- npm
- A MongoDB Atlas cluster or a locally running MongoDB instance

Cloudinary and Razorpay accounts are only needed when testing image-upload and online-payment features. They are not required to start the applications when the optional-integration handling described below is present.

There is no root-level `package.json` or Dockerfile. A Docker Compose configuration is included for local MongoDB; start it with `docker compose up -d mongo` if you use Docker. Otherwise, use a local MongoDB instance or MongoDB Atlas.

### 1. Install dependencies

Run the following commands from the repository root:

```bash
cd backend
npm ci

cd ../frontend
npm ci

cd ../admin
npm ci
```

Each application has its own `package.json` and `package-lock.json`. Keep the lockfiles committed so clean installations remain reproducible.

### 2. Configure environment variables

Copy each application's example file to `.env` in that same directory:

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
cp admin/.env.example admin/.env
```

In `backend/.env`, replace `JWT_SECRET` with a unique random value (for example, generate one with `openssl rand -base64 32`) and set a strong `ADMIN_PASSWORD`. The default MongoDB URI is for a local MongoDB instance; for Atlas, set `MONGODB_URI` to your cluster connection string. The backend selects the `prescripto` database through Mongoose's `dbName` option. URL-encode special characters in an Atlas database password.

The backend example lists all server-side settings used by the API, including allowed browser origins, session-cookie options, and optional Cloudinary and Razorpay credentials. Cloudinary values can remain blank to disable image uploads; Razorpay credentials can remain blank to disable online payments. Configure all three Cloudinary values together when enabling uploads.

The frontend example's `VITE_RAZORPAY_KEY_ID` is the public Checkout Key ID and is only needed for online payments. `VITE_` variables are included in browser-side code: never put `JWT_SECRET`, `CLOUDINARY_SECRET_KEY`, `RAZORPAY_KEY_SECRET`, or other private credentials in either frontend `.env` file. In production, set each app's backend URL and the backend's allowed origins to the deployed HTTPS URLs. Cross-site deployments need `COOKIE_SAME_SITE=none` and secure cookies; production automatically enables the Secure cookie flag.

Do not commit populated `.env` files. Restart the relevant development server after changing its `.env` file.

### 3. Start the applications

Open three terminals from the repository root.

**Terminal 1 — Backend API**

```bash
cd backend
npm run server
```

The backend listens on `http://localhost:4000` by default. It connects to MongoDB before starting the HTTP server. MongoDB must be running locally or accessible through Atlas.

**Terminal 2 — Patient portal**

```bash
cd frontend
npm run dev
```

Open `http://localhost:5173`.

**Terminal 3 — Admin and doctor portal**

```bash
cd admin
npm run dev
```

Open `http://localhost:5174`.

The admin and doctor interfaces are part of the same `admin/` React application. The patient portal is a separate application. Both use the backend URL configured in their respective `.env` files.

### 4. Login and account setup

- **Patients** can register and log in through the patient portal.
- **Administrators** log in through the admin/doctor portal using `ADMIN_EMAIL` and `ADMIN_PASSWORD` from `backend/.env`.
- **Doctors** do not use public self-registration. An administrator creates a doctor account from the admin portal; the doctor then logs in through the doctor login option in that portal.

### 5. Verify the backend

Check the API's basic root response. This is not a liveness or readiness probe:

```bash
curl http://localhost:4000/
```

Expected response:

```text
API WORKING
```

The admin router also provides a simple test endpoint:

```bash
curl http://localhost:4000/api/admin/test
```

Expected response:

```json
{"success":true,"message":"Admin router is working!"}
```

Then open both frontend URLs and verify that they can reach the backend.

## Optional external integrations

### Cloudinary

Cloudinary is used for image uploads. When all three Cloudinary variables are empty, the backend can start without Cloudinary and image-upload operations are unavailable. Configure all three values to enable uploads. Partially configured credentials should be treated as a configuration error.

### Razorpay

Razorpay is used for online appointment payments. Configure `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` in `backend/.env`, and the matching public `VITE_RAZORPAY_KEY_ID` in `frontend/.env`. Use credentials from the same Razorpay test-mode account during local development. Without backend payment credentials, payment endpoints should return a clear service-unavailable response instead of preventing the backend from starting.

## Deploying the backend on Render

The included `render.yaml` defines the backend service with `backend/` as its
root directory. When creating the Blueprint, provide the prompted values for
`MONGODB_URI`, `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `FRONTEND_URL`,
and `ADMIN_URL`. Use an externally hosted MongoDB connection string; this
Blueprint does not provision a database. Generate a unique secret for
`JWT_SECRET`, and set the two URL values to the exact deployed HTTPS origins of
the patient and admin/doctor portals.

Deploy the patient and admin/doctor portals separately. Set each portal's
`VITE_BACKEND_URL` to the deployed backend URL. Cloudinary and Razorpay
credentials remain optional unless those features are enabled.

The Blueprint currently selects Render's Free plan. Render Free services can
spin down when idle and are not intended for production; select an appropriate
paid plan before a public launch. The Blueprint does not declare
`COOKIE_SAME_SITE`: for separately hosted sites, set it manually to `none` in
the Render environment and use HTTPS (production sets the Secure cookie
attribute). For same-site custom domains, verify the cookie policy in a browser.
Cloudinary and Razorpay variables are also not declared by the Blueprint; add
them in the Render dashboard only when enabling those integrations.

## Useful commands

Run each command from its application directory.

| Application | Command | Purpose |
|---|---|---|
| Backend | `npm run server` | Start the API server |
| Backend | `npm start` | Start the API server |
| Backend | `npm test` | Run all backend unit and integration tests |
| Backend | `npm run test:unit` | Run backend unit tests |
| Backend | `npm run test:integration` | Run backend integration tests |
| Backend | `npm run test:watch` | Run backend tests in watch mode |
| Frontend | `npm run dev` | Start the patient portal development server |
| Frontend | `npm run build` | Build the patient portal |
| Frontend | `npm run lint` | Run ESLint |
| Admin | `npm run dev` | Start the admin/doctor portal development server |
| Admin | `npm run build` | Build the admin/doctor portal |
| Admin | `npm run lint` | Run ESLint |

## Troubleshooting

- **MongoDB connection refused:** Check whether local MongoDB is running, or verify the Atlas URI, database-user credentials, network access list and cluster status.
- **Frontend cannot reach the API:** Confirm the backend is running and both frontend `.env` files point to `http://localhost:4000`.
- **Port already in use:** Stop the process occupying the port or update the relevant application port configuration. The patient Vite server uses strict port `5173`; the admin Vite server is configured for port `5174`.
- **Image upload fails:** Check that all three Cloudinary values are present and correct in `backend/.env`.
- **Payment fails:** Check that the backend Key ID and Key Secret and the frontend Key ID belong to the same Razorpay account and mode, and that `CURRENCY` is set.

## Contribution notes

- Never commit populated `.env` files, API secrets or local dependency directories.
- Commit each application's `package-lock.json`; use `npm ci` to install the locked dependencies.
- The backend, patient portal and admin/doctor portal are separate applications in one repository. Run and test each application affected by a change.
- Before submitting a contribution, review the Git diff, run relevant build and lint commands, and document the tests performed.
- See [testing-strategy.md](./testing-strategy.md) for current test coverage and planned frontend/E2E testing. See [FUTURE_WORK.md](./FUTURE_WORK.md) for known release blockers and follow-up work.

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

There is no root-level `package.json` and no Dockerfile or Docker Compose configuration in this repository. Install and run each application from its own directory.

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

Create a separate `.env` file in each application directory. Do not commit populated `.env` files or put backend secrets in either frontend application.

#### `backend/.env`

```env
PORT=4000
TRUST_PROXY_HOPS=0

# MongoDB connection string
MONGODB_URI=mongodb+srv://USERNAME:PASSWORD@YOUR_CLUSTER.mongodb.net/?retryWrites=true&w=majority

# JWT signing secret
JWT_SECRET=replace_with_a_long_random_secret

# Admin login credentials
ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=replace_with_a_strong_local_password

# Cloudinary — optional; required for image uploads
CLOUDINARY_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_SECRET_KEY=

# Razorpay — optional; required for online payments
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
CURRENCY=INR
```

For a local MongoDB instance instead of Atlas, use:

```env
MONGODB_URI=mongodb://127.0.0.1:27017
```

The backend selects the `prescripto` database through Mongoose's `dbName` option. Keep the Atlas connection string intact; do not append `/prescripto` after its query parameters.

For MongoDB Atlas, make sure the database user has the required permissions and your current IP address is allowed under Atlas Network Access. URL-encode special characters in the database password when placing it in the connection string.

Generate a random JWT secret, for example:

```bash
openssl rand -base64 32
```

`TRUST_PROXY_HOPS` defaults to `0` when omitted. Keep it at `0` for direct local access. Set it in a deployment only when the actual trusted proxy topology is known and the proxy sanitizes forwarded headers correctly; do not enable proxy trust by guessing.

#### `frontend/.env`

```env
VITE_BACKEND_URL=http://localhost:4000

# Razorpay Checkout public Key ID — required only for online payments
VITE_RAZORPAY_KEY_ID=
```

#### `admin/.env`

```env
VITE_BACKEND_URL=http://localhost:4000
```

Vite variables prefixed with `VITE_` are exposed to browser-side code. Only put values intended to be public there. In particular, never put `JWT_SECRET`, `CLOUDINARY_SECRET_KEY` or `RAZORPAY_KEY_SECRET` in a frontend or admin `.env` file.

Restart the relevant development server after changing its `.env` file.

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

Check the API health route:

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

## Useful commands

Run each command from its application directory.

| Application | Command | Purpose |
|---|---|---|
| Backend | `npm run server` | Start the API server |
| Backend | `npm start` | Start the API server |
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

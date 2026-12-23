# Prescripto — Doctor Appointment Booking System

Prescripto is a MERN-stack doctor appointment booking application with three independently runnable applications:

- **Patient portal** (`frontend/`) — patients can register, log in, discover doctors, book appointments, manage their profiles and view appointments.
- **Admin and doctor portal** (`admin/`) — administrators manage doctors and appointments; doctors manage their appointments, availability and profiles.
- **Backend API** (`backend/`) — an Express API that handles authentication, application logic, MongoDB access, image uploads and payments.

## Technology stack

- **Frontend:** React, Vite, React Router, Axios and Tailwind CSS
- **Backend:** Node.js, Express and Mongoose
- **Database:** MongoDB
- **Authentication:** JSON Web Tokens (JWT) and bcrypt
- **Image storage:** Cloudinary
- **Payments:** Razorpay

## Local setup

### Prerequisites

- Node.js **20.19+** or **22.12+**
- npm
- A MongoDB Atlas cluster or a locally running MongoDB instance
- Cloudinary credentials only if you want to test image uploads
- Razorpay **test-mode** credentials only if you want to test payments

There is no root-level `package.json`; install and run each application from its own directory. The repository also does not currently include a Dockerfile or Docker Compose configuration, so Docker is not required for this local setup.

### 1. Get the repository and install dependencies

From the repository root, run each installation command:

```bash
cd backend
npm ci

cd ../frontend
npm ci

cd ../admin
npm ci
```

### 2. Configure environment variables

Create one `.env` file in each application directory, using the names and locations shown below. Do not commit these files or put backend secrets in either frontend application.

#### `backend/.env`

```env
PORT=4000

# MongoDB connection string
MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/?retryWrites=true&w=majority

# JWT signing secret
JWT_SECRET=replace_with_a_long_random_secret

# Admin login credentials
ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=replace_with_a_local_admin_password

# Needed only for image upload features
CLOUDINARY_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_SECRET_KEY=

# Needed only for payment features; use Razorpay test-mode credentials
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
CURRENCY=INR

# Optional: 0 for direct local access; configure to match the real trusted proxy topology when deployed
TRUST_PROXY_HOPS=0
```

The MongoDB connection code should select the `prescripto` database separately (for example, with Mongoose's `dbName: 'prescripto'` option). Keep the connection string as supplied by Atlas; do not append `/prescripto` after its query parameters.

For a local MongoDB server, the connection string can be:

```env
MONGODB_URI=mongodb://127.0.0.1:27017
```

Make sure your Atlas database user has the necessary permissions and that your current IP address is allowed under Atlas Network Access.

Generate a strong JWT secret, for example:

```bash
openssl rand -base64 32
```

#### `frontend/.env`

```env
VITE_BACKEND_URL=http://localhost:4000

# Needed only for the Razorpay Checkout flow in the patient portal
VITE_RAZORPAY_KEY_ID=
```

#### `admin/.env`

```env
VITE_BACKEND_URL=http://localhost:4000
```

**Environment-variable security:** Backend variables such as `JWT_SECRET`, `CLOUDINARY_SECRET_KEY` and `RAZORPAY_KEY_SECRET` must remain in `backend/.env`. Vite variables prefixed with `VITE_` are included in client-side code and must be treated as public. The Razorpay Key ID is designed to be exposed to the browser; the Key Secret is not.

### 3. Start the three applications

Open three separate terminals from the repository root.

**Terminal 1 — Backend API**

```bash
cd backend
npm run server
```

The API listens on `http://localhost:4000` by default. The backend should connect to MongoDB before it starts accepting requests.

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

The patient portal and admin/doctor portal both send API requests to the backend URL configured by their respective `VITE_BACKEND_URL` values.

### 4. Verify the backend

Check the API health route:

```bash
curl http://localhost:4000/
```

Expected response:

```text
API WORKING
```

The repository also has an admin-router test endpoint:

```bash
curl http://localhost:4000/api/admin/test
```

Expected response:

```json
{"success":true,"message":"Admin router is working!"}
```

Then open both frontend URLs and check that they can reach the backend.

## External integrations

### MongoDB

MongoDB is required for the application's core functionality, including user, doctor and appointment data. Atlas or a local MongoDB instance can be used.

### Cloudinary

Cloudinary is used for image storage. Leave its three environment variables empty if you only need to start the applications and explore flows that do not upload images. Image-upload operations will require valid Cloudinary credentials.

### Razorpay

The backend uses `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `CURRENCY`. The patient portal uses `VITE_RAZORPAY_KEY_ID` to initialize Razorpay Checkout. Use a matching Razorpay **test-mode** Key ID and Key Secret in local development. Payment flows will not work until these values are configured.

## Useful development commands

Run these from the corresponding application directory:

| Application | Command | Purpose |
|---|---|---|
| Backend | `npm run server` | Start the API server |
| Backend | `npm start` | Start the API server |
| Frontend | `npm run dev` | Start the patient portal's Vite dev server |
| Frontend | `npm run build` | Build the patient portal for production |
| Frontend | `npm run lint` | Run ESLint |
| Admin | `npm run dev` | Start the admin/doctor portal's Vite dev server |
| Admin | `npm run build` | Build the admin/doctor portal for production |
| Admin | `npm run lint` | Run ESLint |

## Troubleshooting

- **MongoDB connection fails:** Check `MONGODB_URI`, Atlas Network Access, database-user credentials and cluster availability.
- **Frontend cannot reach the API:** Confirm the backend is running and that each frontend `.env` has `VITE_BACKEND_URL=http://localhost:4000`. Restart the relevant Vite dev server after changing an environment file.
- **Port already in use:** Stop the process using the port or change the corresponding port configuration. The patient Vite server uses strict port 5173; the admin Vite server is configured for port 5174.
- **Image upload fails:** Check the Cloudinary credentials in `backend/.env`.
- **Payment fails:** Check that the backend Razorpay credentials and frontend Razorpay Key ID belong to the same test-mode account, and that `CURRENCY` is configured.

## Notes for contributors

- Keep secrets out of source control. Commit code changes and safe documentation, never populated `.env` files.
- The backend, patient portal and admin/doctor portal are separate applications in one repository. Run and test each application that is affected by a change.
- Before submitting a contribution, review the Git diff, run the relevant lint/build commands and document the tests performed.
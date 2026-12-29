# Prescripto patient portal

This React/Vite application lets patients find doctors, manage their profile, book appointments, and make appointment payments.

## Local development

From this directory, install dependencies, copy the environment example, and start Vite:

```bash
npm ci
cp .env.example .env
npm run dev
```

The development server uses port `5173` and requires that port to be available. Set `VITE_BACKEND_URL` in `.env` to the backend API URL. To enable Razorpay Checkout, set `VITE_RAZORPAY_KEY_ID` to the public Key ID; never put payment secrets in this file. Vite exposes `VITE_` variables in browser code.

## Commands

- `npm run build` — build the application for production.
- `npm run lint` — run ESLint.

This application does not currently define an automated UI-test command. The
backend tests do not test React components or browser workflows.

See the [repository setup guide](../Readme.md) for running all three
applications and configuring the backend.

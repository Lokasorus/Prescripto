# Prescripto admin and doctor portal

This React/Vite application provides the administrator and doctor interfaces. Both use the Prescripto backend API.

## Local development

From this directory, install dependencies, copy the environment example, and start Vite:

```bash
npm ci
cp .env.example .env
npm run dev
```

The development server uses port `5174` by default. Set `VITE_BACKEND_URL` in `.env` to the backend API URL. Vite exposes `VITE_` variables in browser code, so do not put secrets in this file.

## Commands

- `npm run build` — build the application for production.
- `npm run lint` — run ESLint.

This application does not currently define an automated UI-test command. The
backend tests do not test React components or browser workflows.

See the [repository setup guide](../Readme.md) for running all three
applications and configuring the backend.

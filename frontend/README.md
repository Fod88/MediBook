# MediBook Frontend

React + Vite + Tailwind CSS v4 frontend for the MediBook clinical scheduling, payments, messaging, and administration platform.

## Prerequisites

- Node.js 18+ and npm
- Running MediBook backend API server on `http://localhost:3000` (API prefix `/api`)

## Installation

```bash
npm install
```

## Environment Configuration

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

Available variables:

```env
VITE_API_BASE_URL=http://localhost:3000/api
VITE_USE_MOCK_DATA=false
```

- `VITE_API_BASE_URL`: MediBook backend API base URL (`http://localhost:3000/api` by default).
- `VITE_USE_MOCK_DATA`: Must be explicitly set to `true` only for isolated UI preview; defaults to `false`.

## Development & Build Scripts

- Start development server on port `5173`:
  ```bash
  npm run dev
  ```
- Build production bundle:
  ```bash
  npm run build
  ```
- Preview production build on port `5173`:
  ```bash
  npm run preview
  ```
- Run TypeScript type check / lint:
  ```bash
  npm run lint
  ```

## Supported Portals & Workflows

- **Public & Discovery**: Specialties directory, doctor search & filtering, physician profile, recurring clinic schedule windows & time-off preview (`Africa/Cairo` timezone), and `409` slot-conflict waitlist fallback.
- **Authentication & Account**: Login, patient registration (`POST /auth/register`, E.164 phone normalization), email verification request/verify, password reset, and profile settings.
- **Patient Portal**: Appointments, waitlist claim offers (`POST /waitlist/:id/claim`), Paymob/Cash idempotent checkout (`POST /payments`), backend payment verification & retry (`GET /payments/:id`, `POST /payments/:id/retry`), appointment reviews, messaging, and notifications.
- **Physician Portal**: Doctor onboarding application (using Specialty ObjectId), raw binary profile image & verification document uploads, clinic appointments (`completed` / `no_show`), weekly availability blocks, time-off ranges, cash collection, and patient reviews.
- **Admin Portal**: Overview & physician analytics, doctor application & document review, specialty CRUD & status toggles, payment reconciliation & refunds, and per-doctor review moderation.

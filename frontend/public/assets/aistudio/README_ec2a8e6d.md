# MediBook Backend

Backend API for MediBook. Built with Node.js 20+, Express 5, Mongoose 9, MongoDB, JWT authentication, Paymob (optional), cash payments, notification workers, and durable webhook processing.

This package deliberately keeps external integrations optional during development: cash and in-app notifications work without Paymob, SMTP, WhatsApp, or Kashier credentials. Kashier is disabled by default until its Sandbox integration can be verified.

## Requirements

- Node.js 20 or newer.
- MongoDB replica set or sharded cluster. Multi-document workflows use transactions; a standalone MongoDB deployment is not supported for integration tests or production workflows.
- A local `.env` file copied from `.env.example`.

## Install and run

```bash
npm install
copy .env.example .env
```

Edit `.env` locally. Set `JWT_SECRET` to a unique random secret of at least 32 characters. Do not send secrets in chat or commit `.env`.

```bash
npm run validate:env
npm run dev
```

The API listens on `PORT` (default `3000`). The background scheduler starts only after MongoDB connects.

## Commands

```bash
npm run dev             # local server with Node.js watch mode
npm start                # server
npm run validate:env     # validate local environment configuration
npm run check            # JavaScript syntax check
npm test                 # unit and policy tests
npm run test:integration # API integration tests against an isolated *_test database
npm run test:all         # syntax + unit/policy + API integration suite
npm run db:indexes       # create model indexes (review migration notes first)
npm run smtp:verify      # verify SMTP connection/authentication; sends no email
```

`npm run test:all` clears collections only in the dedicated test database. It refuses a database whose name does not end in `_test`. Do not set `TEST_MONGODB_URI` to production or normal development database names.

## API endpoints

All APIs below are under `/api` unless shown otherwise.

### Health

- `GET /health/live` — process liveness.
- `GET /health/ready` — readiness based on MongoDB connectivity.
- `GET /` — API status.

### Authentication and profile

- `POST /auth/register`
- `POST /auth/login`
- `GET /auth/me`
- `PATCH /auth/me` — update name and E.164 phone only; email/role are not editable here.
- `PATCH /auth/change-password`
- `POST /auth/email-verification/request`
- `POST /auth/email-verification/verify`
- `POST /auth/forgot-password`
- `POST /auth/reset-password`

Verification/reset links use `FRONTEND_BASE_URL`, `EMAIL_VERIFICATION_PATH`, and `PASSWORD_RESET_PATH`. Raw one-time tokens are sent only by email; only their SHA-256 hashes are stored. Password reset and password change increment `tokenVersion`, invalidating previous JWT sessions. Password reset responses intentionally do not disclose whether an email exists.

### Specialties and doctors

- `GET /specialties` — active specialties for public discovery.
- `GET /admin/specialties` — Admin-only listing including inactive specialties.
- `POST /admin/specialties`
- `PATCH /admin/specialties/:id`
- `PATCH /admin/specialties/:id/status`
- `POST /admin/doctors`
- `GET /doctors`
- `GET /doctors/:id`
- `PATCH /admin/doctors/:id`
- `DELETE /admin/doctors/:id` — deactivates the doctor profile.

### Availability and doctor time off

- `POST /doctor/availability`
- `GET /doctors/:doctorId/availability`
- `PATCH /doctor/availability/:id`
- `PATCH /doctor/availability/:id/status`
- `POST /doctor/time-off`
- `GET /doctors/:doctorId/time-off`
- `PATCH /doctor/time-off/:id`
- `DELETE /doctor/time-off/:id` — deactivates the time-off block.

A time-off block must be in the future, may not overlap another active block or booked appointment, and is checked again during appointment creation. One block is limited to 31 days.

### Appointments and reviews

- `POST /appointments`
- `GET /patient/appointments`
- `GET /doctor/appointments`
- `GET /appointments/:id`
- `PATCH /appointments/:id/cancel`
- `PATCH /doctor/appointments/:id/status` — `completed` or `no_show` after appointment end.
- `POST /appointments/:id/review` — patient review for a completed appointment.
- `GET /doctors/:doctorId/reviews`
- `GET /admin/doctors/:doctorId/reviews` — Admin moderation list including hidden reviews.
- `PATCH /admin/reviews/:id/visibility` — Admin moderation and doctor-rating recalculation.

### Payments and reconciliation

- `POST /payments`
- `GET /payments/:id`
- `GET /patient/payments`
- `POST /payments/:id/retry`
- `POST /payments/:id/refund`
- `PATCH /payments/:id/collect-cash`
- `POST /payments/webhook/:provider`
- `GET /admin/payments/reconciliation`
- `PATCH /admin/payments/:id/reconciliation`

Every create/retry/refund request requires an `Idempotency-Key`. Paymob is accepted only when `PAYMOB_SECRET_KEY`, `PAYMOB_PUBLIC_KEY`, `PAYMOB_HMAC_SECRET`, and `PAYMENT_REDIRECT_URL` are configured. Kashier is blocked unless `KASHIER_ENABLED=true` and all its credentials/configuration are present.

Payment webhooks are signature-verified and stored in a durable MongoDB inbox before the provider is acknowledged. The scheduler processes/retries events with bounded backoff and recovers stale processing leases. A late successful payment does not reopen an expired/cancelled appointment: it is flagged for Admin reconciliation. Refunds are not issued automatically on cancellation.

### Notifications

- `GET /notifications`
- `GET /notifications/unread-count`
- `PATCH /notifications/:id/read`
- `PATCH /notifications/read-all`
- `PATCH /notifications/preferences`

In-app notifications work without credentials. Email notifications require complete SMTP configuration, a verified email address, and the user's email preference. WhatsApp requires a complete Cloud API configuration, approved templates, an E.164 number, and explicit opt-in. No delivery is attempted when a channel is not configured and eligible.

## Environment configuration

- MongoDB transactions require a replica set or sharded cluster. The integration suite checks topology before changing data.
- `CORS_ORIGINS` must list exact origins in production. Use HTTPS; never use `*`.
- `TRUST_PROXY_HOPS` must match the actual trusted reverse-proxy hop count.
- Production startup validates the JWT secret, CORS origins, URL schemes, and complete-or-absent integration credential groups.
- Keep `KASHIER_ENABLED=false` until the provider service and Sandbox credentials are ready.
- Run `npm run smtp:verify` after setting SMTP credentials. It checks authentication and sends no message; follow with a real verification/reset email from Staging to validate delivery and Frontend routing.
- Do not turn on WhatsApp until the Meta Cloud API phone number, token, and approved templates are configured. This project does not need the developer's personal WhatsApp number.
- The in-memory rate-limit store is for a single Node process. Multi-instance deployments need a shared rate-limit store.

## Indexes and database migration

Automatic Mongoose index creation is disabled in production. Before deployment:

1. Back up the database and test a restore.
2. Check duplicate records that could conflict with unique indexes (especially active appointment slots, pending payments, payment idempotency keys, notification identity, reviews, and provider transaction IDs).
3. Run `npm run db:indexes` from a controlled migration step with the intended database credentials.
4. Review MongoDB output and confirm every expected unique index exists before deploying traffic.

The script creates missing indexes. It does not automatically remove obsolete indexes or repair conflicting data.

## Tests and what they prove

- Unit/policy suite tests one-time tokens, environment validation, Paymob HMAC, Kashier URL safety, webhook retry policies, notification retry policies, and WhatsApp phone normalization.
- API integration suite uses the real Express app and a dedicated replica-set MongoDB database. Email, Paymob checkout/refund, and other provider boundaries are mocked; no real email, WhatsApp message, payment, or refund is sent.
- The integration suite covers auth/profile/password workflows, doctor/specialty/availability, time off, booking conflicts/cancellation, cash collection/refund, mocked Paymob checkout/retry/webhook/refund, Kashier-off behavior, reconciliation, reviews, no-show, notification preferences/reads, and appointment-hold expiry.

A green local suite is a strong regression signal, not a production certification. Real Sandbox smoke tests remain required for Paymob and SMTP. Kashier Sandbox is intentionally pending provider availability. WhatsApp delivery is intentionally pending the Meta account/number/templates. Deployment, load/concurrency testing under expected traffic, and operational alerting must be verified in staging.

## Release checklist

- [ ] Production MongoDB replica set / sharded cluster configured; backup and restore tested.
- [ ] Unique indexes checked and deployed through migration.
- [ ] Strong production JWT secret set.
- [ ] Exact HTTPS CORS origins, frontend URL, payment return URL, and reverse-proxy hop count set.
- [ ] Paymob Sandbox checkout, signed webhook, duplicate webhook, failure, late success, refund, and unknown outcome tested.
- [ ] SMTP test email delivered; verification and reset links tested from the real Frontend.
- [ ] WhatsApp enabled only after Meta Cloud API sender, templates, language, E.164 recipients, and consent are confirmed.
- [ ] Kashier remains disabled unless its service is available and its end-to-end Sandbox flow passes.
- [ ] `npm run test:all` passes against staging test DB; concurrent booking test is repeated under staging-like load.
- [ ] Monitoring, alerting, log retention, secret rotation, and incident/refund procedures are documented.
- [ ] Business policy approved for cancellation windows, fees, partial refunds, and Admin approval.

## Marketplace modules

The backend now includes doctor applications and verification, geographic doctor discovery, waitlist offers, patient-doctor conversations, and admin analytics. See `INSTALL-AR.md` for the new endpoints, raw binary upload format, and required database migrations. See `IMPLEMENTATION-REPORT.md` for implementation status and test limitations.
#   M e d i B o o k 
 
 
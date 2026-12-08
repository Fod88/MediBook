# MediBook Backend Implementation Report

## Implemented in this pass

### Foundation and compatibility
- Applied `Cache-Control: no-store` to the root health response and all non-static API responses.
- Made login, registration, and authentication-action rate limits environment-configurable while preserving defaults of 5, 5, and 10 per 15 minutes.
- Added multi-role `roles` while retaining the legacy `role` field. Authorization now reads `roles` with a legacy fallback.
- Doctor application approval adds `doctor` without removing `patient`, leaves legacy `role` unchanged, and increments `tokenVersion`.
- Added a roles backfill migration.
- Prevented self-booking and self-messaging.

### Doctor marketplace
- Added DoctorApplication, AuditLog, and VerificationDocument models.
- Added patient doctor-application submission/status and admin review endpoints.
- Approval creates or links an active Doctor profile; approval does not itself grant a verified badge.
- Added doctor profile image and private verification-document upload using raw binary requests, signature checks, size limits, random filenames, private storage, and admin-only document retrieval/review.
- Verification requires an approved medical license and an approved degree or specialty certificate.
- Added governorate/city/area, GeoJSON Point, qualifications, and verification fields to Doctor.
- Extended doctor discovery with location filters, distance search, fee/rating filters, rating/price/experience/distance sorting, and public rating/verification/image fields.
- Kept `$lookup` name search; no `nameSort` denormalization was added.

### Booking, waitlist, messaging
- Extracted appointment creation into `appointmentBookingService` and reused it for normal booking and waitlist claims.
- Added waitlist entry/offer/claim lifecycle, 15-minute offers, claim concurrency state, stale-claim recovery, and in-app offer notifications.
- Added conversation/message models, participant-only access, appointment eligibility for conversation creation, cursor-based message pagination, and read status.

### Payments and analytics
- Added `refundedAmount` without a schema default so legacy unknown values remain distinguishable.
- New payments initialize `refundedAmount` to zero; confirmed full refunds update it only after success.
- Kashier refund webhooks only update cumulative refunded amounts when the provider reconciliation includes a valid cumulative amount. Paymob refund callbacks remain unresolved when the cumulative amount cannot be authenticated.
- Added admin overview and doctor-performance analytics. Confirmed net revenue excludes unresolved payments/refunds and legacy records with unknown refund totals.

## New/important routes

See `INSTALL-AR.md` for the full endpoint list and raw upload request format.

## Database migrations

Run on a backed-up target database, in order:

```bash
npm run db:migrate:roles
npm run db:migrate:notification-dedupe
npm run db:indexes
```

The notification migration drops the legacy unique index `unique_appointment_user_type_channel` and recreates it as a partial index, then adds the `dedupeKey` index. The roles migration does not change legacy `role` values.

## Tests run in this environment

- `npm run check`: passed; syntax checked 95 JavaScript files.
- `npm test`: passed; 30/30 unit/policy tests.
- `npm run test:integration`: not executed successfully. It stopped before connecting because dependencies were not fully installed in this environment (`Cannot find module 'dotenv'`). `npm ci` timed out repeatedly due package registry access, and offline install reported a missing cached package. No MongoDB replica-set integration result is claimed.
- Runtime loading of `src/app.js`, endpoint integration, database index creation, migrations, and payment provider sandbox flows therefore still require local execution after `npm ci` and a dedicated MongoDB replica-set test database are configured.

## Known limitations / manual verification required

- Upload endpoints accept raw binary bodies, not multipart form uploads. Frontend requests must send the File/Blob as the request body with the matching `Content-Type`.
- Storage currently uses local filesystem storage. Production must mount persistent private storage with backups and restrictive filesystem permissions, or implement an S3-compatible adapter. Private document storage is not served statically.
- Malware scanning is not integrated; add a scanning step before accepting professional documents in production.
- Waitlist offers currently notify in-app only. Email/WhatsApp offer notifications can be added after delivery policy and templates are agreed.
- REST polling is used for messaging; no WebSocket transport is included.
- Geo search requires doctors to have valid `location` coordinates; doctors without coordinates are intentionally excluded from distance searches.
- MongoDB migrations and all new indexes have not been executed here because the integration database and fully installed dependencies were unavailable.
- Review the new API contracts with the frontend before deployment.

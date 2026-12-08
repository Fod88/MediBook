# MediBook Backend — Implementation and Release Review

This document describes the completed local implementation and the external release work that still depends on account credentials, hosting, and provider availability. It is not a production certification.

## Implemented in this package

### Accounts and security
- JWT authentication with `tokenVersion` revocation after password reset/change.
- Profile update for name and international-format phone; email and role cannot be changed through this endpoint.
- One-time email verification and password reset tokens. Only SHA-256 hashes are stored; verification expires after 24 hours and reset after 30 minutes.
- Forgot-password response does not disclose whether an email exists.
- Action rate limits, exact production CORS allow-list, body size limit, security headers, health probes, graceful shutdown, environment validation, and transaction-topology validation.

### Scheduling and clinical workflow
- Appointment holds expire automatically; their pending payments are closed.
- Cancellation updates appointment/payment records atomically and creates idempotent cancellation notifications.
- Doctor time-off blocks are checked during appointment booking and cannot overlap existing bookings or active time-off blocks.
- Completed appointments can be reviewed once by the owning patient. Admins can moderate visibility, which recalculates doctor ratings.
- Doctor can mark a past confirmed appointment `completed` or `no_show`.

### Payments and reconciliation
- Cash collection and manual cash refund.
- Paymob checkout, signed webhook inbox, duplicate webhook handling, retry policy, reconciliation, and provider refund service.
- Payment idempotency keys and refund-attempt history.
- Late provider success after appointment cancellation/expiry is retained and flagged for reconciliation; no silent re-confirmation and no automatic refund.
- Kashier is disabled by default and blocked from new checkout, retry, and refund calls until explicitly enabled with complete configuration.

### Notifications
- Idempotent in-app/email/WhatsApp notification queueing based on user preferences, verified email, WhatsApp opt-in, valid E.164 phone number, and complete channel configuration.
- Bounded retries for transient provider failures; unknown external-delivery outcomes are not blindly resent.
- Scheduler recovers stale jobs and processes appointment maintenance plus webhook inbox events.

## Automated verification included

- `npm run check`: JavaScript syntax check.
- `npm test`: environment validation, one-time-token, Paymob HMAC, Kashier URL encoding, notification retry, webhook retry, and WhatsApp number helper tests.
- `npm run test:integration`: real Express API flows against a dedicated `_test` MongoDB replica-set database, with external providers mocked.
- `npm run test:all`: runs the above in order and stops on first failure.
- `npm run smtp:verify`: checks the configured SMTP connection and credentials without sending a message.

The build container does not include a running MongoDB replica set, merchant Sandbox credentials, SMTP access, or Meta WhatsApp sender. Therefore the integration test suite can be syntax-checked here but must be executed on the developer's machine against its dedicated `_test` replica-set database. Provider tests in this suite do not send live messages or money.

## Remaining release-dependent tasks

1. Provide and verify the production/staging MongoDB replica-set URI, backups, restores, indexes, and monitoring.
2. Run Paymob Sandbox checkout, webhook, failure, duplicate, late-success, refund, and unknown-outcome scenarios using the merchant account.
3. Verify SMTP delivery and the real Frontend verification/reset routes.
4. Keep WhatsApp disabled until Meta Cloud API sender number, access token, approved templates, locale, and customer opt-in are ready.
5. Keep Kashier disabled until service availability and end-to-end Sandbox testing are confirmed.
6. Deploy behind HTTPS with exact CORS origins and correct trusted-proxy configuration; use a shared rate-limit store if multiple API instances are used.
7. Confirm business rules for refund windows, cancellation fees, partial refunds, and Admin approval. Current behavior conservatively flags successful payments for Admin action.
8. Add production alerting and run load/concurrency tests on a staging-sized environment.

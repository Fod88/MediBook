export const APPOINTMENT_STATUSES = {
  PENDING_PAYMENT: 'pending_payment',
  PENDING: 'pending',
  CONFIRMED: 'confirmed',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
  NO_SHOW: 'no_show',
};

export const DOCTOR_ALLOWED_APPOINTMENT_TRANSITIONS = [
  APPOINTMENT_STATUSES.COMPLETED,
  APPOINTMENT_STATUSES.NO_SHOW,
];

export const PAYMENT_STATUSES = {
  PENDING: 'pending',
  SUCCEEDED: 'succeeded',
  FAILED: 'failed',
  CANCELLED: 'cancelled',
  REFUND_PENDING: 'refund_pending',
  PARTIALLY_REFUNDED: 'partially_refunded',
  REFUNDED: 'refunded',
};

// Kashier is disabled in backend config; only expose active providers
export const PAYMENT_PROVIDERS = {
  PAYMOB: 'paymob',
  CASH: 'cash',
};

export const RECONCILIATION_STATUSES = {
  REFUND_REQUIRED: 'refund_required',
  UNDER_REVIEW: 'under_review',
  RESOLVED: 'resolved',
};

export const DOCTOR_APPLICATION_STATUSES = {
  PENDING: 'pending',
  UNDER_REVIEW: 'under_review',
  APPROVED: 'approved',
  REJECTED: 'rejected',
};

export const DOCUMENT_TYPES = [
  'medical_license',
  'degree',
  'specialty_certificate',
  'identity',
  'other',
];

export const DOCUMENT_REVIEW_STATUSES = {
  PENDING: 'pending',
  APPROVED: 'approved',
  REJECTED: 'rejected',
};

export const WAITLIST_STATUSES = {
  WAITING: 'waiting',
  OFFERED: 'offered',
  CLAIMED: 'claimed',
  EXPIRED: 'expired',
  CANCELLED: 'cancelled',
};

export const DAYS_OF_WEEK = [
  { value: 0, key: 'sunday' },
  { value: 1, key: 'monday' },
  { value: 2, key: 'tuesday' },
  { value: 3, key: 'wednesday' },
  { value: 4, key: 'thursday' },
  { value: 5, key: 'friday' },
  { value: 6, key: 'saturday' },
];

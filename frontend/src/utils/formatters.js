export const CAIRO_TIMEZONE = 'Africa/Cairo';

export function formatCurrency(amount, currency = 'EGP', lang = 'ar') {
  const value = Number(amount || 0);
  try {
    return new Intl.NumberFormat(lang === 'ar' ? 'ar-EG' : 'en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(value);
  } catch {
    return `${value} ${currency}`;
  }
}

export function formatNumber(num, lang = 'ar') {
  return new Intl.NumberFormat(lang === 'ar' ? 'ar-EG' : 'en-US').format(Number(num || 0));
}

export function formatDate(dateInput, lang = 'ar', options = {}) {
  if (!dateInput) return '—';
  const date = new Date(dateInput);
  if (Number.isNaN(date.getTime())) return String(dateInput);
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en-US', {
    timeZone: CAIRO_TIMEZONE,
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    ...options,
  }).format(date);
}

export function formatTime(dateInput, lang = 'ar') {
  if (!dateInput) return '—';
  const date = new Date(dateInput);
  if (Number.isNaN(date.getTime())) return String(dateInput);
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en-US', {
    timeZone: CAIRO_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

export function formatDateTime(dateInput, lang = 'ar') {
  if (!dateInput) return '—';
  const date = new Date(dateInput);
  if (Number.isNaN(date.getTime())) return String(dateInput);
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en-US', {
    timeZone: CAIRO_TIMEZONE,
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

export function formatFileSize(bytes) {
  const size = Number(bytes || 0);
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(2)} MB`;
}

export function getLocalizedField(item, field, lang = 'ar') {
  if (!item) return '';
  if (typeof item === 'string') return item;
  if (lang === 'ar') {
    return item[`${field}Ar`] || item[field] || item[`${field}En`] || '';
  }
  return item[`${field}En`] || item[field] || item[`${field}Ar`] || '';
}

export function getEntityId(obj) {
  if (!obj) return '';
  if (typeof obj === 'string') return obj.trim();
  if (typeof obj === 'object') {
    if (typeof obj.id === 'string') return obj.id.trim();
    if (typeof obj._id === 'string') return obj._id.trim();
    if (typeof obj.paymentId === 'string') return obj.paymentId.trim();
    if (obj._id && typeof obj._id === 'object') return getEntityId(obj._id);
    if (typeof obj.toHexString === 'function') return obj.toHexString();
  }
  return '';
}

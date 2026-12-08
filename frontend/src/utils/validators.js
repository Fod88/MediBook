export const ALLOWED_DOC_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
];

export const ALLOWED_PROFILE_IMAGE_TYPES = [
  'image/jpeg',
  'image/png',
];

export const MAX_DOC_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_PROFILE_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export function validateEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
}

export function normalizePhoneNumber(phone) {
  const raw = String(phone || '').trim();
  if (!raw) return '';

  const cleaned = raw.replace(/[\s()-]/g, '');
  if (!cleaned) return '';

  // Preserve already-international numbers starting with '+'
  if (cleaned.startsWith('+')) {
    return cleaned;
  }

  // Convert '00' international dialing prefix to '+'
  if (cleaned.startsWith('00')) {
    return `+${cleaned.slice(2)}`;
  }

  // Normalize local Egyptian mobile numbers (e.g., 01012345678 -> +201012345678)
  if (/^01[0125]\d{8}$/.test(cleaned)) {
    return `+20${cleaned.slice(1)}`;
  }

  return cleaned;
}

export function validatePhone(phone) {
  if (!String(phone || '').trim()) return true; // phone is optional where allowed
  const normalized = normalizePhoneNumber(phone);
  return /^\+[1-9]\d{7,14}$/.test(normalized);
}

export function validatePassword(password) {
  return typeof password === 'string' && password.length >= 8;
}

export function validateVerificationFile(file) {
  if (!file) return 'fileRequired';
  if (!ALLOWED_DOC_MIME_TYPES.includes(file.type)) {
    return 'invalidFileType';
  }
  if (file.size > MAX_DOC_FILE_SIZE_BYTES) {
    return 'fileTooLarge';
  }
  return null;
}

export function validateProfileImageFile(file) {
  if (!file) return 'fileRequired';
  if (!ALLOWED_PROFILE_IMAGE_TYPES.includes(file.type)) {
    return 'invalidImageType';
  }
  if (file.size > MAX_PROFILE_IMAGE_SIZE_BYTES) {
    return 'imageTooLarge';
  }
  return null;
}

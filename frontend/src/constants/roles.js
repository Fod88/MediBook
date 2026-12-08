export const USER_ROLES = {
  PATIENT: 'patient',
  DOCTOR: 'doctor',
  ADMIN: 'admin',
};

export const ROLE_HOME_ROUTES = {
  [USER_ROLES.PATIENT]: '/patient/dashboard',
  [USER_ROLES.DOCTOR]: '/doctor/dashboard',
  [USER_ROLES.ADMIN]: '/admin/dashboard',
};

export function getUserId(user) {
  return user?.id || user?._id || null;
}

export function getUserRoles(user) {
  if (!user) return [];
  if (Array.isArray(user.roles) && user.roles.length > 0) {
    return user.roles;
  }
  if (user.role) {
    return [user.role];
  }
  return [];
}

export function hasRole(user, role) {
  return getUserRoles(user).includes(role);
}

export function hasAnyRole(user, allowedRoles = []) {
  if (!allowedRoles || allowedRoles.length === 0) return true;
  const roles = getUserRoles(user);
  return allowedRoles.some((r) => roles.includes(r));
}

export function getPrimaryRole(user) {
  const roles = getUserRoles(user);
  if (roles.includes(USER_ROLES.ADMIN)) return USER_ROLES.ADMIN;
  if (roles.includes(USER_ROLES.DOCTOR)) return USER_ROLES.DOCTOR;
  if (roles.includes(USER_ROLES.PATIENT)) return USER_ROLES.PATIENT;
  return roles[0] || USER_ROLES.PATIENT;
}

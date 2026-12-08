function getUserRoles(user) {
    if (!user) return [];
    if (Array.isArray(user.roles) && user.roles.length) return [...new Set(user.roles)];
    return user.role ? [user.role] : [];
}

function hasRole(user, role) {
    return getUserRoles(user).includes(role);
}

module.exports = { getUserRoles, hasRole };

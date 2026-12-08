const { getUserRoles } = require("../utils/userRoles");

const authorize = (...allowedRoles) => {
    return (req, res, next) => {
        if (!req.user) {
            return res.status(401).json({ success: false, message: "Authentication required." });
        }

        const userRoles = getUserRoles(req.user);
        if (!allowedRoles.some(role => userRoles.includes(role))) {
            return res.status(403).json({
                success: false,
                message: "You are not allowed to access this resource."
            });
        }

        return next();
    };
};

module.exports = authorize;

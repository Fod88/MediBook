const { rateLimit } = require("express-rate-limit");

const loginLimiter = rateLimit({
    windowMs: Number(process.env.AUTH_LOGIN_RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000),
    limit: Number(process.env.AUTH_LOGIN_RATE_LIMIT_MAX || 5),
    skipSuccessfulRequests: true,
    standardHeaders: true,
    legacyHeaders: false,

    message: {
        success: false,
        message: "Too many login attempts. Please try again later."
    }
});

module.exports = loginLimiter;
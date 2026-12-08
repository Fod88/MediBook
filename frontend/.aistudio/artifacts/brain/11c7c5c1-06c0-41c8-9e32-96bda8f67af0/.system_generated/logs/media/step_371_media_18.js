const { rateLimit } = require("express-rate-limit");

const registerLimiter = rateLimit({
    windowMs: Number(process.env.AUTH_REGISTER_RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000),
    limit: Number(process.env.AUTH_REGISTER_RATE_LIMIT_MAX || 5),
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        success: false,
        message: "Too many registration attempts. Please try again later."
    }
});

module.exports = registerLimiter;

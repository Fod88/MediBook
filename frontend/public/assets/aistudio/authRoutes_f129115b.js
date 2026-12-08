const express = require("express");
const {
    register,
    logIn,
    profile,
    updateProfile,
    requestEmailVerification,
    verifyEmail,
    forgotPassword,
    resetPassword,
    changePassword
} = require("../controllers/authController");
const loginLimiter = require("../middleware/loginLimiter");
const registerLimiter = require("../middleware/registerLimiter");
const authenticate = require("../middleware/authenticate");
const { rateLimit } = require("express-rate-limit");

const authActionLimiter = rateLimit({
    windowMs: Number(process.env.AUTH_ACTION_RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000),
    limit: Number(process.env.AUTH_ACTION_RATE_LIMIT_MAX || 10),
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: "Too many requests. Please try again later." }
});

const router = express.Router();
router.post("/register", registerLimiter, register);
router.post("/login", loginLimiter, logIn);
router.get("/me", authenticate, profile);
router.patch("/me", authenticate, updateProfile);
router.patch("/change-password", authenticate, authActionLimiter, changePassword);
router.post("/email-verification/request", authenticate, authActionLimiter, requestEmailVerification);
router.post("/email-verification/verify", authActionLimiter, verifyEmail);
router.post("/forgot-password", authActionLimiter, forgotPassword);
router.post("/reset-password", authActionLimiter, resetPassword);

module.exports = router;

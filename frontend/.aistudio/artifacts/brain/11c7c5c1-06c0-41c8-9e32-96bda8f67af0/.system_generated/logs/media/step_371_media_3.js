const validator = require("validator");
const bcrypt = require("bcrypt");
const User = require("../models/User");
const generateToken = require("../utils/generateToken");
const { getUserRoles } = require("../utils/userRoles");
const { createOneTimeToken, hashOneTimeToken } = require("../utils/oneTimeToken");
const authEmailService = require("../services/authEmailService");

// REGISTER
const register = async (req, res) => {
    try {
        const allowedFields = [
            "name",
            "email",
            "password",
            "phone"
        ];

        if (
            !req.body ||
            typeof req.body !== "object" ||
            Array.isArray(req.body) ||
            Object.keys(req.body).length === 0
        ) {
            return res.status(400).json({
                success: false,
                error: "Request body is required."
            });
        }

        const hasInvalidFields = Object.keys(req.body).some(
            (field) => !allowedFields.includes(field)
        );

        if (hasInvalidFields) {
            return res.status(400).json({
                success: false,
                error: "Request contains invalid fields."
            });
        }

        const { name, email, password, phone } = req.body;

        if (
            typeof name !== "string" ||
            typeof email !== "string" ||
            typeof password !== "string"
        ) {
            return res.status(400).json({
                success: false,
                error: "Name, email, and password must be strings."
            });
        }

        const normalizedName = name.trim();
        const normalizedEmail = email.trim().toLowerCase();

        if (!normalizedName) {
            return res.status(400).json({
                success: false,
                error: "Name is required."
            });
        }

        if (
            normalizedName.length < 2 ||
            normalizedName.length > 100
        ) {
            return res.status(400).json({
                success: false,
                error: "Name must be between 2 and 100 characters."
            });
        }

        if (!validator.isEmail(normalizedEmail)) {
            return res.status(400).json({
                success: false,
                error: "Invalid email format."
            });
        }

        if (password.length < 8) {
            return res.status(400).json({
                success: false,
                error: "Password must be at least 8 characters."
            });
        }

        if (Buffer.byteLength(password, "utf8") > 72) {
            return res.status(400).json({
                success: false,
                error: "Password exceeds the supported length."
            });
        }

        let normalizedPhone;

        if (phone !== undefined && phone !== null) {
            if (
                typeof phone !== "string" ||
                !/^\+[1-9]\d{7,14}$/.test(phone.trim())
            ) {
                return res.status(400).json({
                    success: false,
                    error: "Phone must be a valid E.164 number, for example +201012345678."
                });
            }

            normalizedPhone = phone.trim();
        }

        const existingUser = await User.findOne({
            email: normalizedEmail
        });

        if (existingUser) {
            return res.status(409).json({
                success: false,
                error: "Email is already registered."
            });
        }

        const hashedPassword = await bcrypt.hash(password, 12);

        const newUser = new User({
            name: normalizedName,
            email: normalizedEmail,
            password: hashedPassword,
            ...(normalizedPhone !== undefined && {
                phone: normalizedPhone
            })
            // Do not accept role from the request.
            // User schema will assign "patient".
        });

        await newUser.save();

        // Best effort: send the verification email right away when SMTP is configured.
        // Registration must never fail because of email delivery.
        try {
            if (authEmailService.hasSmtpConfiguration() && process.env.FRONTEND_BASE_URL) {
                const { rawToken, tokenHash } = createOneTimeToken();
                newUser.emailVerificationTokenHash = tokenHash;
                newUser.emailVerificationExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
                await newUser.save();
                await authEmailService.sendVerificationEmail({ user: newUser, token: rawToken });
            }
        } catch (emailError) {
            console.error("Registration verification email failed:", emailError.message);
        }

        return res.status(201).json({
            success: true,
            message: "Account created successfully.",
            user: {
                id: newUser._id,
                name: newUser.name,
                email: newUser.email,
                phone: newUser.phone,
                role: newUser.role,
                roles: getUserRoles(newUser),
                emailVerified: newUser.emailVerified
            }
        });

    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                error: "Email is already registered."
            });
        }

        if (error.name === "ValidationError") {
            return res.status(400).json({
                success: false,
                error: "Invalid user data."
            });
        }

        console.error("Registration error:", error);

        return res.status(500).json({
            success: false,
            error: "Internal server error."
        });
    }
};

// LOGIN
const logIn = async (req, res) => {
    try {
        const allowedFields = ["email", "password"];

        if (
            !req.body ||
            typeof req.body !== "object" ||
            Array.isArray(req.body) ||
            Object.keys(req.body).length === 0
        ) {
            return res.status(400).json({
                success: false,
                error: "Email and password are required."
            });
        }

        const hasInvalidFields = Object.keys(req.body).some(
            (field) => !allowedFields.includes(field)
        );

        if (hasInvalidFields) {
            return res.status(400).json({
                success: false,
                error: "Request contains invalid fields."
            });
        }

        const { email, password } = req.body;

        if (
            typeof email !== "string" ||
            typeof password !== "string" ||
            !email.trim() ||
            !password
        ) {
            return res.status(400).json({
                success: false,
                error: "Email and password are required."
            });
        }

        const normalizedEmail = email.trim().toLowerCase();

        if (!validator.isEmail(normalizedEmail)) {
            return res.status(401).json({
                success: false,
                error: "Invalid email or password."
            });
        }

        const user = await User.findOne({
            email: normalizedEmail
        }).select("+password");

        if (!user || !user.isActive) {
            return res.status(401).json({
                success: false,
                error: "Invalid email or password."
            });
        }

        const isValidPassword = await bcrypt.compare(
            password,
            user.password
        );

        if (!isValidPassword) {
            return res.status(401).json({
                success: false,
                error: "Invalid email or password."
            });
        }

        const token = generateToken(user);

        return res.status(200).json({
            success: true,
            message: "Login successful.",
            token,
            user: {
                id: user._id,
                name: user.name,
                email: user.email,
                phone: user.phone,
                role: user.role,
                roles: getUserRoles(user),
                emailVerified: user.emailVerified
            }
        });

    } catch (error) {
        console.error("Login error:", error);

        return res.status(500).json({
            success: false,
            error: "Internal server error."
        });
    }
};

// CURRENT USER PROFILE
const profile = async (req, res) => {
    return res.status(200).json({
        success: true,
        user: {
            id: req.user._id,
            name: req.user.name,
            email: req.user.email,
            phone: req.user.phone,
            role: req.user.role,
            roles: getUserRoles(req.user),
            emailVerified: req.user.emailVerified
        }
    });
};


// Update the authenticated user's editable profile fields. Email and role are
// intentionally immutable through this endpoint.
const updateProfile = async (req, res) => {
    try {
        const allowedFields = new Set(["name", "phone"]);
        if (!req.body || typeof req.body !== "object" || Array.isArray(req.body) || Object.keys(req.body).length === 0) {
            return res.status(400).json({ success: false, message: "Request body is required." });
        }
        if (Object.keys(req.body).some(field => !allowedFields.has(field))) {
            return res.status(400).json({ success: false, message: "Only name and phone can be updated." });
        }

        const updates = {};
        if (Object.hasOwn(req.body, "name")) {
            if (typeof req.body.name !== "string" || req.body.name.trim().length < 2 || req.body.name.trim().length > 100) {
                return res.status(400).json({ success: false, message: "Name must be between 2 and 100 characters." });
            }
            updates.name = req.body.name.trim();
        }
        if (Object.hasOwn(req.body, "phone")) {
            if (req.body.phone === null || req.body.phone === "") {
                updates.phone = null;
            } else if (typeof req.body.phone !== "string" || !/^\+[1-9]\d{7,14}$/.test(req.body.phone.trim())) {
                return res.status(400).json({ success: false, message: "Phone must be a valid E.164 number, for example +201012345678." });
            } else {
                updates.phone = req.body.phone.trim();
            }
        }

        const user = await User.findByIdAndUpdate(req.user._id, { $set: updates }, {
            returnDocument: "after", runValidators: true
        });
        return res.status(200).json({
            success: true,
            message: "Profile updated successfully.",
            user: {
                id: user._id, name: user.name, email: user.email,
                phone: user.phone, role: user.role, roles: getUserRoles(user), emailVerified: user.emailVerified
            }
        });
    } catch (error) {
        console.error("Profile update error:", error);
        return res.status(500).json({ success: false, message: "Internal server error." });
    }
};

const requestEmailVerification = async (req, res) => {
    try {
        const user = await User.findById(req.user._id);
        if (!user) return res.status(404).json({ success: false, message: "User not found." });
        if (user.emailVerified) return res.status(200).json({ success: true, message: "Email is already verified." });
        if (!authEmailService.hasSmtpConfiguration() || !process.env.FRONTEND_BASE_URL) {
            return res.status(503).json({ success: false, code: "EMAIL_DELIVERY_NOT_CONFIGURED", message: "Email verification is temporarily unavailable." });
        }

        const { rawToken, tokenHash } = createOneTimeToken();
        user.emailVerificationTokenHash = tokenHash;
        user.emailVerificationExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
        await user.save();
        try {
            await authEmailService.sendVerificationEmail({ user, token: rawToken });
        } catch (error) {
            user.emailVerificationTokenHash = null;
            user.emailVerificationExpiresAt = null;
            await user.save();
            console.error("Email verification delivery failed:", error.message);
            return res.status(503).json({ success: false, code: "EMAIL_DELIVERY_FAILED", message: "Could not send verification email. Please try again later." });
        }
        return res.status(202).json({ success: true, message: "Verification email sent if delivery is available." });
    } catch (error) {
        console.error("Request email verification error:", error);
        return res.status(500).json({ success: false, message: "Internal server error." });
    }
};

const verifyEmail = async (req, res) => {
    try {
        if (!req.body || typeof req.body !== "object" || Array.isArray(req.body) ||
            typeof req.body.token !== "string" || Object.keys(req.body).some(key => key !== "token")) {
            return res.status(400).json({ success: false, message: "A verification token is required." });
        }
        const tokenHash = hashOneTimeToken(req.body.token);
        if (!tokenHash) return res.status(400).json({ success: false, message: "Invalid or expired verification token." });

        const user = await User.findOne({
            emailVerificationTokenHash: tokenHash,
            emailVerificationExpiresAt: { $gt: new Date() },
            isActive: true
        }).select("+emailVerificationTokenHash +emailVerificationExpiresAt");
        if (!user) return res.status(400).json({ success: false, message: "Invalid or expired verification token." });

        user.emailVerified = true;
        user.emailVerificationTokenHash = null;
        user.emailVerificationExpiresAt = null;
        await user.save();
        return res.status(200).json({ success: true, message: "Email verified successfully." });
    } catch (error) {
        console.error("Verify email error:", error);
        return res.status(500).json({ success: false, message: "Internal server error." });
    }
};

const forgotPassword = async (req, res) => {
    // The same response is returned for existing and missing accounts to avoid
    // exposing whether an email address is registered.
    const genericResponse = {
        success: true,
        message: "If an active account matches that email, password reset instructions will be sent."
    };
    try {
        if (req.body !== undefined && (!req.body || typeof req.body !== "object" || Array.isArray(req.body) ||
            Object.keys(req.body).some(key => key !== "email"))) {
            return res.status(400).json({ success: false, message: "Only email is accepted." });
        }
        const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
        if (!validator.isEmail(email)) return res.status(200).json(genericResponse);
        if (!authEmailService.hasSmtpConfiguration() || !process.env.FRONTEND_BASE_URL) {
            console.warn("[Auth] Password reset requested but SMTP/FRONTEND_BASE_URL is not configured; no email was sent.");
            return res.status(200).json(genericResponse);
        }
        const user = await User.findOne({ email, isActive: true });
        if (!user) return res.status(200).json(genericResponse);

        const { rawToken, tokenHash } = createOneTimeToken();
        user.passwordResetTokenHash = tokenHash;
        user.passwordResetExpiresAt = new Date(Date.now() + 30 * 60 * 1000);
        await user.save();
        try {
            await authEmailService.sendPasswordResetEmail({ user, token: rawToken });
        } catch (error) {
            user.passwordResetTokenHash = null;
            user.passwordResetExpiresAt = null;
            await user.save();
            console.error("Password reset email delivery failed:", error.message);
        }
        return res.status(200).json(genericResponse);
    } catch (error) {
        console.error("Forgot password error:", error);
        return res.status(200).json(genericResponse);
    }
};

const resetPassword = async (req, res) => {
    try {
        const { token, newPassword } = req.body || {};
        if (!req.body || typeof req.body !== "object" || Array.isArray(req.body) ||
            Object.keys(req.body).some(key => !["token", "newPassword"].includes(key)) ||
            typeof token !== "string" || typeof newPassword !== "string") {
            return res.status(400).json({ success: false, message: "Token and newPassword are required." });
        }
        if (newPassword.length < 8 || Buffer.byteLength(newPassword, "utf8") > 72) {
            return res.status(400).json({ success: false, message: "Password must be 8 to 72 bytes long." });
        }
        const tokenHash = hashOneTimeToken(token);
        if (!tokenHash) return res.status(400).json({ success: false, message: "Invalid or expired reset token." });

        const user = await User.findOne({
            passwordResetTokenHash: tokenHash,
            passwordResetExpiresAt: { $gt: new Date() },
            isActive: true
        }).select("+password +passwordResetTokenHash +passwordResetExpiresAt");
        if (!user) return res.status(400).json({ success: false, message: "Invalid or expired reset token." });

        user.password = await bcrypt.hash(newPassword, 12);
        user.passwordResetTokenHash = null;
        user.passwordResetExpiresAt = null;
        user.tokenVersion = (user.tokenVersion || 0) + 1;
        await user.save();
        return res.status(200).json({ success: true, message: "Password reset successfully. Please log in again." });
    } catch (error) {
        console.error("Reset password error:", error);
        return res.status(500).json({ success: false, message: "Internal server error." });
    }
};

const changePassword = async (req, res) => {
    try {
        const { currentPassword, newPassword } = req.body || {};
        if (Object.keys(req.body || {}).some(key => !["currentPassword", "newPassword"].includes(key)) ||
            typeof currentPassword !== "string" || typeof newPassword !== "string") {
            return res.status(400).json({ success: false, message: "currentPassword and newPassword are required." });
        }
        if (newPassword.length < 8 || Buffer.byteLength(newPassword, "utf8") > 72) {
            return res.status(400).json({ success: false, message: "New password must be 8 to 72 bytes long." });
        }
        const user = await User.findById(req.user._id).select("+password");
        if (!user || !(await bcrypt.compare(currentPassword, user.password))) {
            return res.status(400).json({ success: false, code: "INVALID_CURRENT_PASSWORD", message: "Current password is incorrect." });
        }
        user.password = await bcrypt.hash(newPassword, 12);
        user.tokenVersion = (user.tokenVersion || 0) + 1;
        await user.save();
        return res.status(200).json({ success: true, message: "Password changed. Please log in again." });
    } catch (error) {
        console.error("Change password error:", error);
        return res.status(500).json({ success: false, message: "Internal server error." });
    }
};

module.exports = {
    register,
    logIn,
    profile,
    updateProfile,
    requestEmailVerification,
    verifyEmail,
    forgotPassword,
    resetPassword,
    changePassword
};
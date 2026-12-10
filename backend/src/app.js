const express = require("express");
const cors = require("cors");
const { rateLimit } = require("express-rate-limit");

const authRoutes = require("./routes/authRoutes");
const doctorRoutes = require("./routes/doctorRoutes");
const specialtyRoutes = require("./routes/specialtyRoutes");
const availabilityRoutes = require("./routes/availabilityRoutes");
const appointmentRoutes = require("./routes/appointmentRoutes");
const paymentRoutes = require("./routes/paymentRoutes");
const notificationRoutes = require("./routes/notificationRoutes");
const doctorTimeOffRoutes = require("./routes/doctorTimeOffRoutes");
const reviewRoutes = require("./routes/reviewRoutes");
const doctorApplicationRoutes = require("./routes/doctorApplicationRoutes");
const waitlistRoutes = require("./routes/waitlistRoutes");
const messagingRoutes = require("./routes/messagingRoutes");
const adminAnalyticsRoutes = require("./routes/adminAnalyticsRoutes");
const doctorFileRoutes = require("./routes/doctorFileRoutes");
const mongoose = require("mongoose");
const connectDB = require("./config/database");
const path = require("node:path");

const app = express();

app.disable("x-powered-by");

const defaultTrustProxyHops = process.env.VERCEL ? 1 : 0;
const trustProxyHops = Number(process.env.TRUST_PROXY_HOPS ?? defaultTrustProxyHops);
if (!Number.isInteger(trustProxyHops) || trustProxyHops < 0 || trustProxyHops > 10) {
    throw new Error("TRUST_PROXY_HOPS must be an integer between 0 and 10.");
}
if (trustProxyHops > 0) app.set("trust proxy", trustProxyHops);

const allowedOrigins = new Set(
    String(process.env.CORS_ORIGINS || "")
        .split(",")
        .map(origin => origin.trim())
        .filter(Boolean)
);
if (process.env.NODE_ENV === "production" && allowedOrigins.size === 0) {
    throw new Error("CORS_ORIGINS must contain at least one explicit Frontend origin in production.");
}

app.use(cors({
    origin(origin, callback) {
        // Non-browser clients do not send Origin. Development remains convenient;
        // production browser origins must be explicitly allow-listed.
        if (!origin || process.env.NODE_ENV !== "production") {
            return callback(null, true);
        }
        return callback(null, allowedOrigins.has(origin));
    },
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "Accept-Language", "Idempotency-Key"],
    optionsSuccessStatus: 204
}));

// Apply a normal API limit and a separate, higher webhook limit. Webhooks are
// still rate-limited; their HMAC signatures are verified in the controller/service.
const rateLimitWindowMs = Number(process.env.API_RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000);
const apiRateLimit = rateLimit({
    windowMs: rateLimitWindowMs,
    limit: Number(process.env.API_RATE_LIMIT_MAX || 300),
    standardHeaders: true,
    legacyHeaders: false,
    skip: req => req.method === "OPTIONS",
    message: {
        success: false,
        message: "Too many requests. Please try again later."
    }
});

const webhookRateLimit = rateLimit({
    windowMs: rateLimitWindowMs,
    limit: Number(process.env.WEBHOOK_RATE_LIMIT_MAX || 1200),
    standardHeaders: true,
    legacyHeaders: false,
    skip: req => req.method === "OPTIONS",
    message: {
        success: false,
        message: "Webhook request rate is too high. Please retry later."
    }
});

app.use("/api", (req, res, next) => {
    if (req.path.startsWith("/payments/webhook/")) {
        return webhookRateLimit(req, res, next);
    }
    return apiRateLimit(req, res, next);
});
app.use(express.json({ limit: "50kb" }));

// Basic security headers for this JSON API and public profile-image responses.
app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    res.setHeader("X-Permitted-Cross-Domain-Policies", "none");
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader("Origin-Agent-Cluster", "?1");
    if (process.env.NODE_ENV === "production" && req.secure) {
        res.setHeader("Strict-Transport-Security", "max-age=15552000; includeSubDomains");
    }
    next();
});

// Public profile images use immutable random filenames; private verification files are never mounted here.
app.use("/uploads/doctor-profiles", express.static(path.join(__dirname, "../storage/public/doctor-profiles"), { maxAge: "1d", immutable: true }));

app.use((req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
});

app.get("/", (req, res) => {
    res.status(200).json({
        message: "Welcome to MediBook API",
        status: "success"
    });
});

// Liveness is process-only; readiness also confirms that MongoDB is connected.
app.get("/health/live", (req, res) => {
    res.set("Cache-Control", "no-store");
    return res.status(200).json({ success: true, status: "alive" });
});

app.get("/health/ready", async (req, res) => {
    res.set("Cache-Control", "no-store");
    try {
        await connectDB();
        return res.status(200).json({
            success: true,
            status: "ready",
            dependencies: { mongodb: "connected" }
        });
    } catch (error) {
        console.error("[Readiness] MongoDB is unavailable:", error.message);
        return res.status(503).json({
            success: false,
            status: "not_ready",
            dependencies: { mongodb: "disconnected" }
        });
    }
});

// Vercel may invoke the exported Express app without executing index.js.
// Ensure MongoDB is connected before any API route accesses a model.
app.use("/api", async (req, res, next) => {
    try {
        await connectDB();
        return next();
    } catch (error) {
        console.error("[API Database Guard] MongoDB connection unavailable:", error.message);
        return res.status(503).json({
            success: false,
            message: "Database temporarily unavailable. Please try again shortly."
        });
    }
});

app.use("/api/auth", authRoutes);
app.use("/api", doctorRoutes);
app.use("/api", specialtyRoutes);
app.use("/api", availabilityRoutes);
app.use("/api", appointmentRoutes);
app.use("/api", paymentRoutes);
app.use("/api", notificationRoutes);
app.use("/api", doctorTimeOffRoutes);
app.use("/api", reviewRoutes);
app.use("/api", doctorApplicationRoutes);
app.use("/api", waitlistRoutes);
app.use("/api", messagingRoutes);
app.use("/api", adminAnalyticsRoutes);
app.use("/api", doctorFileRoutes);

app.use((req, res) => {
    return res.status(404).json({
        success: false,
        message: "Resource not found."
    });
});

app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);

    if (error?.type === "entity.parse.failed") {
        return res.status(400).json({
            success: false,
            message: "Request body contains invalid JSON."
        });
    }

    if (error?.type === "entity.too.large") {
        return res.status(413).json({
            success: false,
            message: "Request body is too large."
        });
    }

    console.error("[Express Error Handler]", error);
    return res.status(500).json({
        success: false,
        message: "Internal server error."
    });
});

module.exports = app;

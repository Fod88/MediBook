const SMTP_KEYS = ["SMTP_HOST", "SMTP_USER", "SMTP_PASS", "SMTP_FROM"];
const WHATSAPP_KEYS = [
    "WHATSAPP_ACCESS_TOKEN",
    "WHATSAPP_PHONE_NUMBER_ID",
    "WHATSAPP_TEMPLATE_APPOINTMENT_CONFIRMATION",
    "WHATSAPP_TEMPLATE_APPOINTMENT_REMINDER",
    "WHATSAPP_TEMPLATE_APPOINTMENT_CANCELLATION"
];
const PAYMOB_KEYS = ["PAYMOB_SECRET_KEY", "PAYMOB_PUBLIC_KEY", "PAYMOB_PAYMENT_METHODS", "PAYMOB_HMAC_SECRET"];
const KASHIER_KEYS = [
    "KASHIER_SECRET_KEY",
    "KASHIER_API_KEY",
    "KASHIER_MERCHANT_ID",
    "KASHIER_MERCHANT_REDIRECT",
    "PAYMENT_WEBHOOK_URL"
];

function configured(value) {
    return typeof value === "string" && value.trim().length > 0;
}

function validateAbsoluteUrl(value, key, { httpsOnly = false } = {}) {
    if (!configured(value)) return `${key} is required.`;
    let parsed;
    try {
        parsed = new URL(value);
    } catch {
        return `${key} must be an absolute URL.`;
    }
    if (!['http:', 'https:'].includes(parsed.protocol)) return `${key} must use HTTP or HTTPS.`;
    if (httpsOnly && parsed.protocol !== "https:") return `${key} must use HTTPS in production.`;
    if (parsed.username || parsed.password) return `${key} must not contain URL credentials.`;
    return null;
}

function requireCompleteGroup(env, keys, label, errors) {
    const present = keys.filter(key => configured(env[key]));
    if (present.length > 0 && present.length !== keys.length) {
        const missing = keys.filter(key => !configured(env[key]));
        errors.push(`${label} configuration is incomplete. Missing: ${missing.join(", ")}.`);
    }
}

function validateEnvironment(env = process.env) {
    const errors = [];
    const isProduction = env.NODE_ENV === "production";

    if (!configured(env.JWT_SECRET) || env.JWT_SECRET.length < 32 || env.JWT_SECRET.includes("replace-with-a-random-secret")) {
        errors.push("JWT_SECRET must be a unique random value with at least 32 characters.");
    }
    if (!configured(env.MONGODB_URI)) errors.push("MONGODB_URI is required.");

    requireCompleteGroup(env, SMTP_KEYS, "SMTP", errors);
    requireCompleteGroup(env, WHATSAPP_KEYS, "WhatsApp Cloud API", errors);
    requireCompleteGroup(env, PAYMOB_KEYS, "Paymob", errors);
    const cloudinaryKeys = ["CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"];
    requireCompleteGroup(env, cloudinaryKeys, "Cloudinary", errors);
    if (isProduction && !cloudinaryKeys.every(key => configured(env[key]))) {
        errors.push("Cloudinary must be configured in production for durable doctor profile image uploads.");
    }

    if (configured(env.FRONTEND_BASE_URL)) {
        const error = validateAbsoluteUrl(env.FRONTEND_BASE_URL, "FRONTEND_BASE_URL", { httpsOnly: isProduction });
        if (error) errors.push(error);
    }

    if (PAYMOB_KEYS.every(key => configured(env[key]))) {
        const error = validateAbsoluteUrl(env.PAYMENT_REDIRECT_URL, "PAYMENT_REDIRECT_URL", { httpsOnly: isProduction });
        if (error) errors.push(error);
        if (configured(env.PAYMOB_NOTIFICATION_URL)) {
            const notificationError = validateAbsoluteUrl(env.PAYMOB_NOTIFICATION_URL, "PAYMOB_NOTIFICATION_URL", { httpsOnly: isProduction });
            if (notificationError) errors.push(notificationError);
        } else if (isProduction) {
            errors.push("PAYMOB_NOTIFICATION_URL is required in production so verified payment callbacks can reach MediBook.");
        }
    }

    if (String(env.KASHIER_ENABLED || "false").toLowerCase() === "true") {
        const missing = KASHIER_KEYS.filter(key => !configured(env[key]));
        if (missing.length) errors.push(`Kashier is enabled but missing: ${missing.join(", ")}.`);
        if (!configured(env.KASHIER_MODE) || !["test", "live"].includes(String(env.KASHIER_MODE).toLowerCase())) {
            errors.push("KASHIER_MODE must be test or live when Kashier is enabled.");
        }
        if (configured(env.KASHIER_MERCHANT_REDIRECT)) {
            const redirectError = validateAbsoluteUrl(env.KASHIER_MERCHANT_REDIRECT, "KASHIER_MERCHANT_REDIRECT", { httpsOnly: isProduction });
            if (redirectError) errors.push(redirectError);
        }
        if (configured(env.PAYMENT_WEBHOOK_URL)) {
            const webhookError = validateAbsoluteUrl(env.PAYMENT_WEBHOOK_URL, "PAYMENT_WEBHOOK_URL", { httpsOnly: isProduction });
            if (webhookError) errors.push(webhookError);
        }
    }

    if (isProduction) {
        if (!configured(env.CORS_ORIGINS)) {
            errors.push("CORS_ORIGINS must contain one or more exact Frontend origins in production.");
        } else {
            for (const origin of env.CORS_ORIGINS.split(",").map(value => value.trim()).filter(Boolean)) {
                let parsed;
                try { parsed = new URL(origin); } catch { parsed = null; }
                if (!parsed || parsed.protocol !== "https:" || parsed.origin !== origin || origin === "*") {
                    errors.push(`CORS_ORIGINS contains an invalid or non-HTTPS origin: ${origin}`);
                }
            }
        }
        if (SMTP_KEYS.some(key => configured(env[key])) && !configured(env.FRONTEND_BASE_URL)) {
            errors.push("FRONTEND_BASE_URL is required when SMTP is configured in production.");
        }
    }

    if (errors.length) {
        const error = new Error(`Environment validation failed:\n- ${errors.join("\n- ")}`);
        error.code = "INVALID_ENVIRONMENT";
        error.validationErrors = errors;
        throw error;
    }

    return {
        environment: env.NODE_ENV || "development",
        integrations: {
            paymob: PAYMOB_KEYS.every(key => configured(env[key])),
            kashier: String(env.KASHIER_ENABLED || "false").toLowerCase() === "true",
            email: SMTP_KEYS.every(key => configured(env[key])),
            whatsapp: WHATSAPP_KEYS.every(key => configured(env[key])),
            cloudinary: cloudinaryKeys.every(key => configured(env[key]))
        }
    };
}

module.exports = { validateEnvironment };

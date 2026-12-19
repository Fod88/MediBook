const test = require("node:test");
const assert = require("node:assert/strict");
const { validateEnvironment } = require("../src/config/validateEnvironment");

const validBase = {
    NODE_ENV: "development",
    JWT_SECRET: "local-test-secret-that-is-long-enough-123456",
    MONGODB_URI: "mongodb://127.0.0.1:27017/medibook?replicaSet=rs0"
};

test("environment validation allows cash-only development without optional providers", () => {
    const result = validateEnvironment({ ...validBase });
    assert.deepEqual(result.integrations, {
        paymob: false,
        kashier: false,
        email: false,
        whatsapp: false,
        cloudinary: false
    });
});

test("environment validation rejects partially configured SMTP and Paymob", () => {
    assert.throws(() => validateEnvironment({
        ...validBase,
        SMTP_HOST: "smtp.example.com",
        PAYMOB_SECRET_KEY: "secret"
    }), error => {
        assert.equal(error.code, "INVALID_ENVIRONMENT");
        assert.match(error.message, /SMTP configuration is incomplete/);
        assert.match(error.message, /Paymob configuration is incomplete/);
        return true;
    });
});

test("production requires an HTTPS Frontend origin and strong secrets", () => {
    assert.throws(() => validateEnvironment({
        ...validBase,
        NODE_ENV: "production",
        JWT_SECRET: "short",
        FRONTEND_BASE_URL: "http://example.com",
        CORS_ORIGINS: "http://example.com"
    }), error => {
        assert.equal(error.code, "INVALID_ENVIRONMENT");
        assert.match(error.message, /JWT_SECRET/);
        assert.match(error.message, /FRONTEND_BASE_URL must use HTTPS/);
        assert.match(error.message, /CORS_ORIGINS contains an invalid or non-HTTPS origin/);
        return true;
    });
});

test("production Paymob configuration requires secure return and webhook URLs", () => {
    assert.throws(() => validateEnvironment({
        ...validBase,
        NODE_ENV: "production",
        CORS_ORIGINS: "https://app.example.com",
        FRONTEND_BASE_URL: "https://app.example.com",
        PAYMOB_SECRET_KEY: "secret",
        PAYMOB_PUBLIC_KEY: "public",
        PAYMOB_PAYMENT_METHODS: "12345",
        PAYMOB_HMAC_SECRET: "hmac",
        PAYMENT_REDIRECT_URL: "http://app.example.com/payment/return",
        PAYMOB_NOTIFICATION_URL: "http://api.example.com/api/payments/webhook/paymob"
    }), error => {
        assert.match(error.message, /PAYMENT_REDIRECT_URL must use HTTPS/);
        assert.match(error.message, /PAYMOB_NOTIFICATION_URL must use HTTPS/);
        return true;
    });
});

test("production Paymob cannot be enabled without a public webhook destination", () => {
    assert.throws(() => validateEnvironment({
        ...validBase,
        NODE_ENV: "production",
        CORS_ORIGINS: "https://app.example.com",
        FRONTEND_BASE_URL: "https://app.example.com",
        PAYMOB_SECRET_KEY: "secret",
        PAYMOB_PUBLIC_KEY: "public",
        PAYMOB_PAYMENT_METHODS: "12345",
        PAYMOB_HMAC_SECRET: "hmac",
        PAYMENT_REDIRECT_URL: "https://app.example.com/payment/return"
    }), error => {
        assert.match(error.message, /PAYMOB_NOTIFICATION_URL is required in production/);
        return true;
    });
});

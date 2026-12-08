const test = require("node:test");
const assert = require("node:assert/strict");
const emailProvider = require("../src/services/notification/providers/emailProvider");
const authEmailService = require("../src/services/authEmailService");

const keys = ["SMTP_HOST", "SMTP_USER", "SMTP_PASS", "SMTP_FROM", "FRONTEND_BASE_URL", "EMAIL_VERIFICATION_PATH"];
const original = Object.fromEntries(keys.map(key => [key, process.env[key]]));

function restoreEnvironment() {
    for (const key of keys) {
        if (original[key] === undefined) delete process.env[key];
        else process.env[key] = original[key];
    }
}

test("email verification links stay on the configured Frontend origin", async () => {
    const sent = [];
    const originalSendEmail = emailProvider.sendEmail;
    try {
        process.env.SMTP_HOST = "smtp.example.invalid";
        process.env.SMTP_USER = "test@example.com";
        process.env.SMTP_PASS = "not-a-real-password";
        process.env.SMTP_FROM = "MediBook Test <test@example.com>";
        process.env.FRONTEND_BASE_URL = "https://app.example.com/portal/";
        process.env.EMAIL_VERIFICATION_PATH = "verify-email";
        emailProvider.sendEmail = async message => sent.push(message);

        await authEmailService.sendVerificationEmail({
            user: { name: "Test Patient", email: "patient@example.com" },
            token: "a".repeat(64)
        });

        assert.equal(sent.length, 1);
        const actionUrl = new URL(sent[0].text.match(/https:\/\/[^\s]+/)[0]);
        assert.equal(actionUrl.origin, "https://app.example.com");
        assert.equal(actionUrl.pathname, "/portal/verify-email");
        assert.equal(actionUrl.searchParams.get("token"), "a".repeat(64));
    } finally {
        emailProvider.sendEmail = originalSendEmail;
        restoreEnvironment();
    }
});

test("email action path rejects absolute and scheme-relative external destinations", async () => {
    const originalSendEmail = emailProvider.sendEmail;
    try {
        process.env.SMTP_HOST = "smtp.example.invalid";
        process.env.SMTP_USER = "test@example.com";
        process.env.SMTP_PASS = "not-a-real-password";
        process.env.SMTP_FROM = "MediBook Test <test@example.com>";
        process.env.FRONTEND_BASE_URL = "https://app.example.com";
        process.env.EMAIL_VERIFICATION_PATH = "//evil.example/steal";
        emailProvider.sendEmail = async () => {
            throw new Error("Email should not be sent for an unsafe action path.");
        };

        await assert.rejects(
            authEmailService.sendVerificationEmail({
                user: { name: "Test Patient", email: "patient@example.com" },
                token: "b".repeat(64)
            }),
            /safe relative Frontend path/
        );
    } finally {
        emailProvider.sendEmail = originalSendEmail;
        restoreEnvironment();
    }
});

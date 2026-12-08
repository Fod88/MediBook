const emailProvider = require("./notification/providers/emailProvider");

function hasSmtpConfiguration() {
    return Boolean(
        process.env.SMTP_HOST &&
        process.env.SMTP_USER &&
        process.env.SMTP_PASS &&
        process.env.SMTP_FROM
    );
}

function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, character => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[character]);
}

function buildActionUrl(pathname, token) {
    const base = process.env.FRONTEND_BASE_URL;
    if (!base) throw new Error("FRONTEND_BASE_URL is not configured.");

    const baseUrl = new URL(base);
    const configuredPath = String(pathname || "").trim();
    // The path is deployment configuration, not user input. Still reject an
    // absolute or scheme-relative path so a typo cannot send credentials to a
    // different origin.
    if (
        !configuredPath ||
        /^[a-z][a-z0-9+.-]*:/i.test(configuredPath) ||
        /^[\/]{2}/.test(configuredPath) ||
        configuredPath.includes("\\") ||
        configuredPath.split("/").some(segment => segment === "..")
    ) {
        throw new Error("Email action path must be a safe relative Frontend path.");
    }

    const url = new URL(configuredPath.replace(/^\/+/, ""), baseUrl.href.endsWith("/") ? baseUrl : `${baseUrl.href}/`);
    if (url.origin !== baseUrl.origin) {
        throw new Error("Email action URL must remain on FRONTEND_BASE_URL origin.");
    }
    url.searchParams.set("token", token);
    return url.toString();
}

async function sendVerificationEmail({ user, token }) {
    if (!hasSmtpConfiguration()) {
        const error = new Error("SMTP is not configured.");
        error.code = "SMTP_NOT_CONFIGURED";
        throw error;
    }
    const path = process.env.EMAIL_VERIFICATION_PATH || "verify-email";
    const url = buildActionUrl(path, token);
    const name = user.name || "MediBook user";
    await emailProvider.sendEmail({
        to: user.email,
        subject: "Verify your MediBook email",
        text: `Hello ${name},\n\nVerify your email using this link (valid for 24 hours):\n${url}\n\nIf you did not request this, ignore this email.`,
        html: `<p>Hello ${escapeHtml(name)},</p><p>Verify your MediBook email using the link below. It expires in 24 hours.</p><p><a href="${escapeHtml(url)}">Verify email</a></p><p>If you did not request this, ignore this email.</p>`
    });
}

async function sendPasswordResetEmail({ user, token }) {
    if (!hasSmtpConfiguration()) {
        const error = new Error("SMTP is not configured.");
        error.code = "SMTP_NOT_CONFIGURED";
        throw error;
    }
    const path = process.env.PASSWORD_RESET_PATH || "reset-password";
    const url = buildActionUrl(path, token);
    const name = user.name || "MediBook user";
    await emailProvider.sendEmail({
        to: user.email,
        subject: "Reset your MediBook password",
        text: `Hello ${name},\n\nReset your password using this one-time link (valid for 30 minutes):\n${url}\n\nIf you did not request this, ignore this email.`,
        html: `<p>Hello ${escapeHtml(name)},</p><p>Reset your MediBook password using the one-time link below. It expires in 30 minutes.</p><p><a href="${escapeHtml(url)}">Reset password</a></p><p>If you did not request this, ignore this email.</p>`
    });
}

module.exports = {
    hasSmtpConfiguration,
    sendVerificationEmail,
    sendPasswordResetEmail
};

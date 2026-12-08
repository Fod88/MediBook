let transporter;

function getTransporter() {
    if (transporter) return transporter;
    const nodemailer = require("nodemailer");
    const { SMTP_HOST, SMTP_USER, SMTP_PASS, SMTP_FROM } = process.env;
    const port = Number(process.env.SMTP_PORT || 587);

    if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS || !SMTP_FROM) {
        const error = new Error("SMTP configuration is incomplete");
        error.permanent = true;
        throw error;
    }
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        const error = new Error("SMTP_PORT is invalid");
        error.permanent = true;
        throw error;
    }

    transporter = nodemailer.createTransport({
        host: SMTP_HOST,
        port,
        secure: String(process.env.SMTP_SECURE || "false").toLowerCase() === "true",
        auth: { user: SMTP_USER, pass: SMTP_PASS },
        connectionTimeout: 15000,
        greetingTimeout: 15000,
        socketTimeout: 20000
    });
    return transporter;
}

async function sendEmail({ to, subject, text, html }) {
    if (typeof to !== "string" || !to.trim()) {
        const error = new Error("Email recipient is missing");
        error.permanent = true;
        throw error;
    }
    try {
        const info = await getTransporter().sendMail({
            from: process.env.SMTP_FROM,
            to: to.trim(),
            subject,
            text,
            html
        });
        return { providerMessageId: info.messageId || null };
    } catch (error) {
        // Authentication/envelope errors are configuration or recipient errors.
        // Socket/timeout errors can happen after the server accepted DATA, so we
        // stop automatic retries to avoid duplicate emails.
        if (["EAUTH", "EENVELOPE", "EINVALID", "EMESSAGE"].includes(error.code)) {
            error.permanent = true;
        } else if (["ETIMEDOUT", "ESOCKET", "ECONNECTION", "ECONNRESET"].includes(error.code)) {
            error.outcomeUnknown = true;
        }
        throw error;
    }
}

async function verifyConnection() {
    return getTransporter().verify();
}

module.exports = { sendEmail, verifyConnection };

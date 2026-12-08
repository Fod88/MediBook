require("dotenv").config();

const emailProvider = require("../src/services/notification/providers/emailProvider");

async function main() {
    const required = ["SMTP_HOST", "SMTP_USER", "SMTP_PASS", "SMTP_FROM"];
    const missing = required.filter(key => !String(process.env[key] || "").trim());
    if (missing.length) {
        throw new Error(`SMTP configuration is incomplete. Missing: ${missing.join(", ")}`);
    }

    await emailProvider.verifyConnection();
    process.stdout.write("SMTP connection and authentication verified. No email was sent.\n");
}

main().catch(error => {
    process.stderr.write(`SMTP verification failed: ${error.message}\n`);
    process.exitCode = 1;
});

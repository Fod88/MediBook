const crypto = require("node:crypto");

function createOneTimeToken() {
    const rawToken = crypto.randomBytes(32).toString("hex");
    const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
    return { rawToken, tokenHash };
}

function hashOneTimeToken(rawToken) {
    if (typeof rawToken !== "string" || rawToken.length < 32 || rawToken.length > 256) {
        return null;
    }
    return crypto.createHash("sha256").update(rawToken).digest("hex");
}

module.exports = { createOneTimeToken, hashOneTimeToken };

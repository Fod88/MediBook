const test = require("node:test");
const assert = require("node:assert/strict");
const {
    getWebhookRetryDelayMs,
    isRetryableWebhookProcessingError
} = require("../src/utils/webhookRetryPolicy");

test("transient provider and network webhook errors are retried", () => {
    assert.equal(isRetryableWebhookProcessingError({ statusCode: 503 }), true);
    assert.equal(isRetryableWebhookProcessingError({ providerStatus: 429 }), true);
    assert.equal(isRetryableWebhookProcessingError({ outcomeUnknown: true }), true);
    assert.equal(isRetryableWebhookProcessingError(new Error("database unavailable")), true);
});

test("permanent webhook validation and business errors are not retried", () => {
    assert.equal(isRetryableWebhookProcessingError({ statusCode: 400 }), false);
    assert.equal(isRetryableWebhookProcessingError({ statusCode: 401 }), false);
    assert.equal(isRetryableWebhookProcessingError({ statusCode: 409 }), false);
});

test("a missing local payment is retried because provider event may arrive before the record is visible", () => {
    assert.equal(isRetryableWebhookProcessingError({ statusCode: 404 }), true);
});

test("unsupported MongoDB transaction topology is not retried as a transient webhook error", () => {
    assert.equal(
        isRetryableWebhookProcessingError({ code: 20, message: "Transaction numbers are only allowed on a replica set member or mongos" }),
        false
    );
});

test("webhook retry delay is capped", () => {
    assert.equal(getWebhookRetryDelayMs(1), 30_000);
    assert.equal(getWebhookRetryDelayMs(2), 60_000);
    assert.equal(getWebhookRetryDelayMs(3), 120_000);
    assert.equal(getWebhookRetryDelayMs(10), 30 * 60_000);
});

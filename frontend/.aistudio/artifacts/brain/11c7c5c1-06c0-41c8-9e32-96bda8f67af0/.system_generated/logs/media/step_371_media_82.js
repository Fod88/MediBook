const test = require("node:test");
const assert = require("node:assert/strict");
const {
    shouldRetryNotificationError,
    getNotificationRetryDelayMs,
    buildDueNotificationFilter
} = require("../src/utils/notificationRetryPolicy");

test("permanent notification provider errors are not retried", () => {
    assert.equal(shouldRetryNotificationError({ providerStatus: 400 }, 1, 3), false);
    assert.equal(shouldRetryNotificationError({ statusCode: 422 }, 1, 3), false);
});

test("transient notification errors are retried with a bounded attempt count", () => {
    assert.equal(shouldRetryNotificationError({ providerStatus: 429 }, 1, 3), true);
    assert.equal(shouldRetryNotificationError({ providerStatus: 503 }, 1, 3), true);
    assert.equal(shouldRetryNotificationError(new Error("temporary failure"), 2, 3), true);
    assert.equal(shouldRetryNotificationError({ providerStatus: 503 }, 3, 3), false);
});

test("unknown delivery outcomes and permanent provider errors are not retried automatically", () => {
    assert.equal(shouldRetryNotificationError({ outcomeUnknown: true }, 1, 3), false);
    assert.equal(shouldRetryNotificationError({ permanent: true }, 1, 3), false);
});

test("notification retry delays increase after each attempt", () => {
    assert.equal(getNotificationRetryDelayMs(1), 60_000);
    assert.equal(getNotificationRetryDelayMs(2), 300_000);
    assert.equal(getNotificationRetryDelayMs(3), 900_000);
    assert.equal(getNotificationRetryDelayMs(4), 900_000);
});

test("terminal failed notifications without nextAttemptAt are excluded from the due queue", () => {
    const now = new Date("2026-12-01T12:00:00.000Z");
    const filter = buildDueNotificationFilter(now);
    const failedBranch = filter.$or.find(branch => branch.status === "failed");

    assert.ok(filter.$expr);
    assert.ok(filter.$or.some(branch => branch.status === "pending"));
    assert.deepEqual(failedBranch.nextAttemptAt, { $ne: null, $lte: now });
});

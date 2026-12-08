const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const paymobProvider = require("../src/services/payment/providers/paymobProvider");

function sampleTransaction() {
    return {
        amount_cents: 35000,
        created_at: "2026-12-01T10:00:00Z",
        currency: "EGP",
        error_occured: false,
        has_parent_transaction: false,
        id: 991122,
        integration_id: 123,
        is_3d_secure: true,
        is_auth: false,
        is_capture: false,
        is_refunded: false,
        is_standalone_payment: true,
        is_voided: false,
        order: { id: 554433 },
        owner: 123,
        pending: false,
        source_data: { pan: "1234", sub_type: "MasterCard", type: "card" },
        success: true
    };
}

test("Paymob webhook accepts a correct SHA-512 HMAC and normalizes transaction fields", () => {
    const previousSecret = process.env.PAYMOB_HMAC_SECRET;
    process.env.PAYMOB_HMAC_SECRET = "unit-test-secret";
    try {
        const obj = sampleTransaction();
        const hmac = crypto.createHmac("sha512", process.env.PAYMOB_HMAC_SECRET)
            .update(paymobProvider.buildTransactionHmacString(obj), "utf8")
            .digest("hex");
        const event = paymobProvider.verifyWebhook({ body: { type: "TRANSACTION", obj }, query: { hmac } });
        assert.equal(event.success, true);
        assert.equal(event.orderId, "554433");
        assert.equal(event.amountCents, 35000);
        assert.equal(event.currency, "EGP");
    } finally {
        if (previousSecret === undefined) delete process.env.PAYMOB_HMAC_SECRET;
        else process.env.PAYMOB_HMAC_SECRET = previousSecret;
    }
});

test("Paymob webhook rejects a modified transaction under the original HMAC", () => {
    const previousSecret = process.env.PAYMOB_HMAC_SECRET;
    process.env.PAYMOB_HMAC_SECRET = "unit-test-secret";
    try {
        const obj = sampleTransaction();
        const hmac = crypto.createHmac("sha512", process.env.PAYMOB_HMAC_SECRET)
            .update(paymobProvider.buildTransactionHmacString(obj), "utf8")
            .digest("hex");
        obj.amount_cents = 999999;
        assert.throws(
            () => paymobProvider.verifyWebhook({ body: { type: "TRANSACTION", obj }, query: { hmac } }),
            /verification failed/
        );
    } finally {
        if (previousSecret === undefined) delete process.env.PAYMOB_HMAC_SECRET;
        else process.env.PAYMOB_HMAC_SECRET = previousSecret;
    }
});

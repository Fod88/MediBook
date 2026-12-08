const test = require("node:test");
const assert = require("node:assert/strict");
const { buildRedirectUrl } = require("../src/services/payment/providers/paymobProvider");

test("Paymob redirect carries the internal MediBook payment ID and preserves existing query parameters", () => {
    const result = new URL(buildRedirectUrl(
        "http://localhost:5173/payment/return?source=paymob",
        "64b000000000000000000123"
    ));
    assert.equal(result.pathname, "/payment/return");
    assert.equal(result.searchParams.get("source"), "paymob");
    assert.equal(result.searchParams.get("paymentId"), "64b000000000000000000123");
});

test("Paymob redirect rejects invalid configured URLs", () => {
    assert.throws(() => buildRedirectUrl("/payment/return", "64b000000000000000000123"));
});

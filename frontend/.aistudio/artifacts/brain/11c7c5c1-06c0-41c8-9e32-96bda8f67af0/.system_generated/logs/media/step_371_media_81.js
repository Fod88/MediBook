const test = require("node:test");
const assert = require("node:assert/strict");
const { encodeMerchantRedirect } = require("../src/services/payment/providers/kashierProvider");

test("Kashier merchantRedirect is URL-encoded as required by its session API", () => {
    const redirect = "https://medibook.example/payment/return?source=checkout&status=success";
    const encoded = encodeMerchantRedirect(redirect);

    assert.equal(encoded, encodeURIComponent(redirect));
    assert.equal(decodeURIComponent(encoded), redirect);
});

test("Kashier merchantRedirect rejects relative and unsafe protocol URLs", () => {
    assert.throws(() => encodeMerchantRedirect("/payment/return"), /valid absolute URL/i);
    assert.throws(() => encodeMerchantRedirect("javascript:alert(1)"), /HTTP or HTTPS/i);
});

const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeWhatsAppRecipient } = require("../src/services/notification/providers/whatsappProvider");

test("WhatsApp recipient accepts E.164 numbers and removes the leading plus", () => {
    assert.equal(normalizeWhatsAppRecipient("+201001234567"), "201001234567");
    assert.equal(normalizeWhatsAppRecipient("201001234567"), "201001234567");
});

test("WhatsApp recipient rejects local numbers instead of guessing a country code", () => {
    assert.throws(
        () => normalizeWhatsAppRecipient("01001234567"),
        /international E\.164 format/i
    );
});

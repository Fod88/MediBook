const test = require("node:test");
const assert = require("node:assert/strict");
const { createOneTimeToken, hashOneTimeToken } = require("../src/utils/oneTimeToken");

test("one-time token is cryptographically random and only its SHA-256 hash is stored", () => {
    const first = createOneTimeToken();
    const second = createOneTimeToken();
    assert.match(first.rawToken, /^[a-f0-9]{64}$/);
    assert.match(first.tokenHash, /^[a-f0-9]{64}$/);
    assert.notEqual(first.rawToken, second.rawToken);
    assert.notEqual(first.tokenHash, second.tokenHash);
    assert.equal(hashOneTimeToken(first.rawToken), first.tokenHash);
    assert.notEqual(hashOneTimeToken(second.rawToken), first.tokenHash);
});

test("invalid raw one-time tokens are rejected before hashing", () => {
    assert.equal(hashOneTimeToken(""), null);
    assert.equal(hashOneTimeToken("short"), null);
    assert.equal(hashOneTimeToken(null), null);
    assert.equal(hashOneTimeToken("x".repeat(257)), null);
});

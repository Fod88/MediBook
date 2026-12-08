const test = require("node:test");
const assert = require("node:assert/strict");
const { getUserRoles, hasRole } = require("../src/utils/userRoles");

test("legacy single-role users retain their original authorization", () => {
    assert.deepEqual(getUserRoles({ role: "patient" }), ["patient"]);
    assert.equal(hasRole({ role: "doctor" }, "doctor"), true);
    assert.equal(hasRole({ role: "patient" }, "admin"), false);
});

test("multi-role users retain patient and doctor access without changing legacy role", () => {
    const user = { role: "patient", roles: ["patient", "doctor"] };
    assert.deepEqual(getUserRoles(user), ["patient", "doctor"]);
    assert.equal(user.role, "patient");
    assert.equal(hasRole(user, "patient"), true);
    assert.equal(hasRole(user, "doctor"), true);
});

test("invalid empty role arrays fall back to the legacy role", () => {
    assert.deepEqual(getUserRoles({ role: "admin", roles: [] }), ["admin"]);
});

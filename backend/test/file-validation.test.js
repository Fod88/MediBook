const test = require("node:test");
const assert = require("node:assert/strict");
const { detectFileType, sanitizeOriginalName } = require("../src/utils/fileValidation");

test("detects supported file types from their signatures", () => {
    assert.equal(detectFileType(Buffer.from([0xff, 0xd8, 0xff, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0xff, 0xd9])).mimeType, "image/jpeg");
    assert.equal(detectFileType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0x00, 0x00, 0x00, 0x00])).mimeType, "image/png");
    assert.equal(detectFileType(Buffer.from("%PDF-1.7\nbody\n%%EOF" )).mimeType, "application/pdf");
    assert.equal(detectFileType(Buffer.from("not a file")), null);
});

test("sanitizes uploaded original names and removes path traversal", () => {
    assert.equal(sanitizeOriginalName("../../secret.pdf"), "secret.pdf");
    assert.equal(sanitizeOriginalName("..\\..\\secret.pdf"), "secret.pdf");
    assert.equal(sanitizeOriginalName("bad\r\nname.pdf"), "badname.pdf");
    assert.equal(sanitizeOriginalName(null), "upload");
});

test("accepts JPEG files that carry trailing bytes after the EOI marker", () => {
    const jpeg = Buffer.concat([
        Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]),
        Buffer.from([0xff, 0xd9]),
        Buffer.alloc(64, 0x00)
    ]);
    assert.equal(detectFileType(jpeg).mimeType, "image/jpeg");
    assert.equal(detectFileType(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])), null);
});

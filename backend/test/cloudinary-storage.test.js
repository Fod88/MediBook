const test = require("node:test");
const assert = require("node:assert/strict");
const cloudinary = require("../src/services/storage/cloudinaryStorageProvider");
const profileStorage = require("../src/services/storage/profileImageStorage");

test("Cloudinary signature is deterministic and sorts parameters", () => {
    const a = cloudinary.signature({ timestamp: 123, folder: "doctor-profiles" }, "secret");
    const b = cloudinary.signature({ folder: "doctor-profiles", timestamp: 123 }, "secret");
    assert.equal(a, b);
    assert.match(a, /^[a-f0-9]{40}$/);
});

test("Cloudinary delivery URL resolves its public ID", () => {
    assert.equal(cloudinary.publicIdFromUrl("https://res.cloudinary.com/demo/image/upload/v123/doctor-profiles/abc.jpg"), "doctor-profiles/abc");
    assert.equal(cloudinary.publicIdFromUrl("/uploads/doctor-profiles/abc.jpg"), null);
});

test("production profile image storage refuses ephemeral local fallback", async () => {
    const previous = { nodeEnv: process.env.NODE_ENV, vercel: process.env.VERCEL, cloud: process.env.CLOUDINARY_CLOUD_NAME, key: process.env.CLOUDINARY_API_KEY, secret: process.env.CLOUDINARY_API_SECRET };
    process.env.NODE_ENV = "production"; delete process.env.VERCEL; delete process.env.CLOUDINARY_CLOUD_NAME; delete process.env.CLOUDINARY_API_KEY; delete process.env.CLOUDINARY_API_SECRET;
    try { await assert.rejects(profileStorage.save({ buffer: Buffer.from("x"), folder: "doctor-profiles", extension: ".jpg" }), { code: "CLOUDINARY_NOT_CONFIGURED" }); }
    finally { if (previous.nodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = previous.nodeEnv; if (previous.vercel === undefined) delete process.env.VERCEL; else process.env.VERCEL = previous.vercel; if (previous.cloud === undefined) delete process.env.CLOUDINARY_CLOUD_NAME; else process.env.CLOUDINARY_CLOUD_NAME = previous.cloud; if (previous.key === undefined) delete process.env.CLOUDINARY_API_KEY; else process.env.CLOUDINARY_API_KEY = previous.key; if (previous.secret === undefined) delete process.env.CLOUDINARY_API_SECRET; else process.env.CLOUDINARY_API_SECRET = previous.secret; }
});

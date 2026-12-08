const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");

const root = path.resolve(process.env.UPLOAD_ROOT || path.join(__dirname, "../../../storage"));
const publicRoot = path.join(root, "public");
const privateRoot = path.join(root, "private");

async function save({ buffer, visibility, folder, extension }) {
    if (!Buffer.isBuffer(buffer) || !buffer.length) throw new Error("A non-empty file buffer is required.");
    const base = visibility === "public" ? publicRoot : privateRoot;
    const directory = path.resolve(base, folder);
    if (!directory.startsWith(base + path.sep)) throw new Error("Invalid storage folder.");
    await fs.mkdir(directory, { recursive: true, mode: 0o750 });
    const filename = `${crypto.randomUUID()}${extension}`;
    const absolutePath = path.join(directory, filename);
    await fs.writeFile(absolutePath, buffer, { flag: "wx", mode: 0o640 });
    return { storageKey: path.relative(base, absolutePath).split(path.sep).join("/") };
}

async function readPrivate(storageKey) {
    const absolutePath = path.resolve(privateRoot, storageKey);
    if (!absolutePath.startsWith(privateRoot + path.sep)) throw new Error("Invalid private storage key.");
    return fs.readFile(absolutePath);
}

async function deleteFile({ storageKey, visibility }) {
    const base = visibility === "public" ? publicRoot : privateRoot;
    const absolutePath = path.resolve(base, storageKey);
    if (!absolutePath.startsWith(base + path.sep)) throw new Error("Invalid storage key.");
    await fs.unlink(absolutePath);
}

module.exports = { save, readPrivate, deleteFile, publicRoot, privateRoot };

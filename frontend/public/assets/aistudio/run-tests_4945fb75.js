const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const testDirectory = path.join(__dirname, "..", "test");
const testFiles = fs.readdirSync(testDirectory)
    .filter(file => file.endsWith(".test.js"))
    .sort()
    .map(file => path.join(testDirectory, file));

if (testFiles.length === 0) {
    console.error("No *.test.js files were found in the test directory.");
    process.exit(1);
}

const result = spawnSync(process.execPath, ["--test", ...testFiles], {
    stdio: "inherit",
    env: process.env
});

if (result.error) {
    console.error("Could not start the Node.js test runner:", result.error);
    process.exit(1);
}
process.exit(result.status ?? 1);

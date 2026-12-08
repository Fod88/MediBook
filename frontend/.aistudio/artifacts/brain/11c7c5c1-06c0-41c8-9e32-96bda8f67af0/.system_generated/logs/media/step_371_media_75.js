const { spawnSync } = require("node:child_process");

const steps = [
    { label: "JavaScript syntax check", args: ["scripts/check-syntax.js"] },
    { label: "Unit and policy tests", args: ["scripts/run-tests.js"] },
    { label: "API integration tests", args: ["scripts/run-integration-tests.js"] }
];

for (const step of steps) {
    process.stdout.write(`\n========== ${step.label} ==========\n`);
    const result = spawnSync(process.execPath, step.args, {
        stdio: "inherit",
        env: process.env
    });
    if (result.error) {
        process.stderr.write(`${step.label} could not start: ${result.error.message}\n`);
        process.exit(1);
    }
    if (result.status !== 0) {
        process.stderr.write(`\nStopped: ${step.label} failed.\n`);
        process.exit(result.status ?? 1);
    }
}
process.stdout.write("\nAll MediBook automated checks passed.\n");

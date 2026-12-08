require("dotenv").config();
const { validateEnvironment } = require("../src/config/validateEnvironment");

try {
    const report = validateEnvironment(process.env);
    console.log("Environment configuration is valid.");
    console.log("External integrations:", report.integrations);
} catch (error) {
    console.error(error.message);
    process.exitCode = 1;
}

require("dotenv").config();

const mongoose = require("mongoose");
const app = require("./src/app");
const connectDB = require("./src/config/database");
const { validateEnvironment } = require("./src/config/validateEnvironment");
const {
    startNotificationScheduler,
    stopNotificationScheduler
} = require("./src/services/notification/notificationScheduler");

const PORT = Number(process.env.PORT || 3000);
let server;
let shuttingDown = false;

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
    throw new Error("PORT must be a valid TCP port between 1 and 65535.");
}

const startServer = async () => {
    const environmentReport = validateEnvironment(process.env);
    console.log("[Environment] Validated configuration:", environmentReport.integrations);

    await connectDB();
    startNotificationScheduler();

    server = app.listen(PORT, () => {
        console.log(`Server running on port ${PORT}`);
    });

    server.on("error", error => {
        console.error("[HTTP Server]", error);
        process.exitCode = 1;
    });
};

async function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[Shutdown] ${signal} received; closing MediBook gracefully.`);

    stopNotificationScheduler();

    try {
        if (server) {
            await new Promise((resolve, reject) => {
                server.close(error => error ? reject(error) : resolve());
            });
        }
        await mongoose.disconnect();
    } catch (error) {
        console.error("[Shutdown] Error while closing resources:", error);
        process.exitCode = 1;
    }
}

process.once("SIGINT", () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));

startServer().catch(error => {
    console.error("[Server Startup] Failed to start:", error);
    process.exit(1);
});

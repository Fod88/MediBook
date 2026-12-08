require("dotenv").config();
const mongoose = require("mongoose");
const connectDB = require("../src/config/database");

async function migrate() {
    try {
        await connectDB();
        const result = await mongoose.connection.collection("users").updateMany(
            { roles: { $exists: false }, role: { $in: ["admin", "patient", "doctor"] } },
            [{ $set: { roles: ["$role"] } }]
        );
        console.log(`[Migration] Added legacy role arrays to ${result.modifiedCount} users. The legacy role field was not changed.`);
    } catch (error) {
        console.error("[Migration] User roles migration failed:", error);
        process.exitCode = 1;
    } finally {
        await mongoose.disconnect();
    }
}
migrate();

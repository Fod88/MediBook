require("dotenv").config();
const mongoose = require("mongoose");
const connectDB = require("../src/config/database");
const Notification = require("../src/models/Notification");

async function migrate() {
    try {
        await connectDB();
        const collection = mongoose.connection.collection("notifications");
        try {
            await collection.dropIndex("unique_appointment_user_type_channel");
            console.log("[Migration] Dropped legacy notification unique index.");
        } catch (error) {
            if (error.codeName !== "IndexNotFound" && error.codeName !== "NamespaceNotFound" && error.code !== 27 && error.code !== 26) throw error;
            console.log("[Migration] Legacy notification index was not present.");
        }
        await Notification.createIndexes();
        console.log("[Migration] Notification indexes are ready.");
    } catch (error) {
        console.error("[Migration] Failed:", error);
        process.exitCode = 1;
    } finally {
        await mongoose.disconnect();
    }
}

migrate();

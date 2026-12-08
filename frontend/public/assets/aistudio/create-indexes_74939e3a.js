require("dotenv").config();

const mongoose = require("mongoose");
const connectDB = require("../src/config/database");
const models = [
    require("../src/models/User"),
    require("../src/models/Doctor"),
    require("../src/models/Specialty"),
    require("../src/models/Availability"),
    require("../src/models/Appointment"),
    require("../src/models/Payment"),
    require("../src/models/Notification"),
    require("../src/models/PaymentWebhookEvent"),
    require("../src/models/DoctorTimeOff"),
    require("../src/models/Review"),
    require("../src/models/DoctorApplication"),
    require("../src/models/AuditLog"),
    require("../src/models/VerificationDocument"),
    require("../src/models/WaitlistEntry"),
    require("../src/models/Conversation"),
    require("../src/models/Message")
];

async function createIndexes() {
    try {
        await connectDB();
        for (const Model of models) {
            console.log(`[Indexes] Creating missing indexes for ${Model.modelName}...`);
            await Model.createIndexes();
        }
        console.log("[Indexes] All model indexes are present.");
    } catch (error) {
        console.error("[Indexes] Failed:", error);
        process.exitCode = 1;
    } finally {
        await mongoose.disconnect();
    }
}

createIndexes();

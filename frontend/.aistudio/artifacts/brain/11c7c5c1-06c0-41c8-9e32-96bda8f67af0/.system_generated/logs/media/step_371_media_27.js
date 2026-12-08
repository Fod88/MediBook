const mongoose = require("mongoose");

const notificationSchema = new mongoose.Schema(
    {
        user: { type: mongoose.Schema.Types.ObjectId, required: true, ref: "User" },
        appointment: { type: mongoose.Schema.Types.ObjectId, required: false, default: null, ref: "Appointment" },
        dedupeKey: { type: String, trim: true, maxlength: 300, default: null },
        channel: {
            type: String,
            required: true,
            enum: ["in_app", "email", "whatsapp"]
        },
        type: {
            type: String,
            required: true,
            enum: [
                "appointment_confirmation",
                "appointment_reminder",
                "appointment_cancellation",
                "waitlist_slot_available"
            ]
        },
        title: { type: String, required: true, trim: true, maxlength: 160 },
        message: { type: String, required: true, trim: true, maxlength: 2000 },
        scheduledAt: { type: Date, required: true },
        nextAttemptAt: { type: Date, default: null },
        status: {
            type: String,
            required: true,
            enum: ["pending", "processing", "sent", "failed", "cancelled"],
            default: "pending"
        },
        processingAt: { type: Date, default: null },
        sentAt: { type: Date, default: null },
        attempts: { type: Number, min: 0, default: 0 },
        maxAttempts: { type: Number, min: 1, default: 3 },
        providerMessageId: { type: String, trim: true, default: null },
        lastError: { type: String, maxlength: 1000, default: null },
        isRead: { type: Boolean, default: false },
        readAt: { type: Date, default: null }
    },
    { timestamps: true }
);

notificationSchema.index({ status: 1, scheduledAt: 1, nextAttemptAt: 1 });
notificationSchema.index(
    { appointment: 1, user: 1, type: 1, channel: 1 },
    { unique: true, partialFilterExpression: { appointment: { $type: "objectId" } }, name: "unique_appointment_user_type_channel" }
);
notificationSchema.index(
    { dedupeKey: 1 },
    { unique: true, partialFilterExpression: { dedupeKey: { $type: "string" } }, name: "unique_notification_dedupe_key" }
);
notificationSchema.index({ user: 1, channel: 1, status: 1, createdAt: -1 });

module.exports = mongoose.model("Notification", notificationSchema);

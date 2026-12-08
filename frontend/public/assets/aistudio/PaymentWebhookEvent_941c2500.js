const mongoose = require("mongoose");

const paymentWebhookEventSchema = new mongoose.Schema(
    {
        provider: {
            type: String,
            required: true,
            enum: ["paymob", "kashier"]
        },
        eventId: {
            type: String,
            required: true,
            trim: true,
            maxlength: 300
        },
        // Store only the normalized, signature-verified event. Never store API keys
        // or the full request headers/body received from the provider.
        event: {
            type: mongoose.Schema.Types.Mixed,
            required: true
        },
        status: {
            type: String,
            required: true,
            enum: ["pending", "processing", "processed", "failed"],
            default: "pending"
        },
        attempts: {
            type: Number,
            min: 0,
            default: 0
        },
        maxAttempts: {
            type: Number,
            min: 1,
            default: 10
        },
        nextAttemptAt: {
            type: Date,
            default: Date.now
        },
        processingAt: {
            type: Date,
            default: null
        },
        processedAt: {
            type: Date,
            default: null
        },
        lastError: {
            type: String,
            maxlength: 1000,
            default: null
        }
    },
    { timestamps: true }
);

paymentWebhookEventSchema.index(
    { provider: 1, eventId: 1 },
    { unique: true, name: "unique_provider_webhook_event" }
);

paymentWebhookEventSchema.index({ status: 1, nextAttemptAt: 1, createdAt: 1 });

module.exports = mongoose.model("PaymentWebhookEvent", paymentWebhookEventSchema);

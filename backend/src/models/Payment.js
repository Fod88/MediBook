const mongoose = require("mongoose");

const paymentSchema = new mongoose.Schema(
    {
        appointment: {
            type: mongoose.Schema.Types.ObjectId,
            required: true,
            ref: "Appointment"
        },

        patient: {
            type: mongoose.Schema.Types.ObjectId,
            required: true,
            ref: "User"
        },

        amount: {
            type: Number,
            min: 0,
            required: true
        },

        // Intentionally has no default: legacy records with an unknown historical refund total stay distinguishable from verified zero-refund payments.
        refundedAmount: { type: Number, min: 0 },

        currency: {
            type: String,
            enum: ["EGP"],
            default: "EGP"
        },

        provider: {
            type: String,
            enum: ["paymob", "kashier", "cash"],
            required: true
        },

        // MediBook's merchant order reference at the provider.
        providerOrderId: {
            type: String,
            trim: true,
            default: null
        },

        // Provider-native order ID. Kashier returns this in its verified webhook.
        providerNativeOrderId: {
            type: String,
            trim: true,
            default: null
        },

        providerSessionId: {
            type: String,
            trim: true,
            default: null
        },

        checkoutUrl: {
            type: String,
            default: null,
            select: false
        },

        providerTransactionId: {
            type: String,
            trim: true,
            default: null
        },

        providerRefundTransactionId: {
            type: String,
            trim: true,
            default: null
        },

        idempotencyKey: {
            type: String,
            required: true,
            trim: true,
            maxlength: 200
        },

        status: {
            type: String,
            required: true,
            enum: [
                "pending",
                "succeeded",
                "failed",
                "cancelled",
                "refund_pending",
                "partially_refunded",
                "refunded"
            ],
            default: "pending"
        },

        checkoutStatus: {
            type: String,
            enum: ["not_required", "creating", "created", "unknown", "failed", "cancelled"],
            default: "not_required"
        },

        refundStatus: {
            type: String,
            enum: [
                "not_requested",
                "required",
                "pending",
                "unknown",
                "failed",
                "partially_refunded",
                "succeeded"
            ],
            default: "not_requested"
        },

        refundIdempotencyKey: {
            type: String,
            trim: true,
            maxlength: 200,
            default: null
        },

        refundMethod: {
            type: String,
            enum: ["provider", "manual_cash"],
            default: null
        },

        refundReason: {
            type: String,
            trim: true,
            maxlength: 500,
            default: ""
        },

        refundRequestedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null
        },

        refundRequestedAt: {
            type: Date,
            default: null
        },

        refundFailureMessage: {
            type: String,
            maxlength: 500,
            default: ""
        },

        // Keep every refund request key so an old retry key can never trigger
        // a second provider refund after a later attempt replaces the latest key.
        refundAttempts: {
            type: [{
                idempotencyKey: {
                    type: String,
                    required: true,
                    trim: true,
                    maxlength: 200
                },
                status: {
                    type: String,
                    enum: ["pending", "unknown", "failed", "succeeded"],
                    required: true
                },
                method: {
                    type: String,
                    enum: ["provider", "manual_cash"],
                    required: true
                },
                requestedBy: {
                    type: mongoose.Schema.Types.ObjectId,
                    ref: "User",
                    required: true
                },
                requestedAt: {
                    type: Date,
                    required: true
                },
                completedAt: {
                    type: Date,
                    default: null
                },
                reason: {
                    type: String,
                    maxlength: 500,
                    default: ""
                },
                providerRefundTransactionId: {
                    type: String,
                    default: null
                },
                failureMessage: {
                    type: String,
                    maxlength: 500,
                    default: ""
                }
            }],
            default: []
        },

        collectedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null
        },

        cashCollectedAt: {
            type: Date,
            default: null
        },

        reconciliationStatus: {
            type: String,
            enum: ["not_required", "refund_required", "under_review", "resolved"],
            default: "not_required"
        },

        reconciliationNote: {
            type: String,
            maxlength: 500,
            default: ""
        },

        // Provider callbacks can be delivered more than once. Store a compact
        // idempotency token per event and add it atomically with state changes.
        processedWebhookEventIds: {
            type: [String],
            default: []
        },

        paidAt: {
            type: Date,
            default: null
        },

        refundedAt: {
            type: Date,
            default: null
        }
    },
    { timestamps: true }
);

paymentSchema.index(
    { idempotencyKey: 1 },
    { unique: true, name: "unique_payment_idempotency_key" }
);

paymentSchema.index(
    { provider: 1, providerOrderId: 1 },
    {
        unique: true,
        partialFilterExpression: {
            providerOrderId: { $type: "string", $gt: "" }
        },
        name: "unique_provider_merchant_order"
    }
);

paymentSchema.index(
    { provider: 1, providerNativeOrderId: 1 },
    {
        unique: true,
        partialFilterExpression: {
            providerNativeOrderId: { $type: "string", $gt: "" }
        },
        name: "unique_provider_native_order"
    }
);

paymentSchema.index(
    { provider: 1, providerTransactionId: 1 },
    {
        unique: true,
        partialFilterExpression: {
            providerTransactionId: { $type: "string", $gt: "" }
        },
        name: "unique_provider_transaction"
    }
);

paymentSchema.index(
    { provider: 1, providerRefundTransactionId: 1 },
    {
        unique: true,
        partialFilterExpression: {
            providerRefundTransactionId: { $type: "string", $gt: "" }
        },
        name: "unique_provider_refund_transaction"
    }
);

paymentSchema.index(
    { refundIdempotencyKey: 1 },
    {
        unique: true,
        partialFilterExpression: {
            refundIdempotencyKey: { $type: "string", $gt: "" }
        },
        name: "unique_refund_idempotency_key"
    }
);

paymentSchema.index(
    { "refundAttempts.idempotencyKey": 1 },
    {
        unique: true,
        partialFilterExpression: {
            "refundAttempts.idempotencyKey": { $type: "string", $gt: "" }
        },
        name: "unique_refund_attempt_idempotency_key"
    }
);

paymentSchema.index(
    { appointment: 1 },
    {
        unique: true,
        partialFilterExpression: { status: "pending" },
        name: "unique_pending_payment_per_appointment"
    }
);

paymentSchema.index({ appointment: 1, createdAt: -1 });
paymentSchema.index({ patient: 1, createdAt: -1 });

module.exports = mongoose.model("Payment", paymentSchema);

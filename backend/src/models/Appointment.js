const mongoose = require("mongoose");

const appointmentSchema = new mongoose.Schema(
    {
        patient: {
            type: mongoose.Schema.Types.ObjectId,
            required: true,
            ref: "User"
        },

        doctor: {
            type: mongoose.Schema.Types.ObjectId,
            required: true,
            ref: "Doctor"
        },

        startAt: {
            type: Date,
            required: true
        },

        endAt: {
            type: Date,
            required: true,
            validate: {
                validator: function (value) {
                    return value > this.startAt;
                },
                message: "endAt must be later than startAt"
            }
        },

        status: {
            type: String,
            enum: [
                "pending_payment",
                "confirmed",
                "cancelled",
                "completed",
                "no_show"
            ],
            default: "pending_payment",
            required: true
        },

        consultationFee: {
            type: Number,
            min: 0,
            required: true
        },

        currency: {
            type: String,
            enum: ["EGP"],
            default: "EGP"
        },

        holdExpiresAt: {
            type: Date,
            default: null
        },

        cancellationReason: {
            type: String,
            trim: true,
            maxlength: 500,
            default: ""
        },

        confirmationNotificationsCreatedAt: {
            type: Date,
            default: null
        },

        cancellationNotificationsCreatedAt: {
            type: Date,
            default: null
        }
    },
    { timestamps: true }
);

appointmentSchema.index({
    doctor: 1,
    startAt: 1,
    status: 1
});

appointmentSchema.index({
    patient: 1,
    startAt: -1
});

appointmentSchema.index({
    status: 1,
    confirmationNotificationsCreatedAt: 1,
    startAt: 1
});

appointmentSchema.index({
    status: 1,
    cancellationNotificationsCreatedAt: 1,
    updatedAt: -1
});

// Prevent two active bookings for the same doctor's fixed slot.
appointmentSchema.index(
    { doctor: 1, startAt: 1 },
    {
        unique: true,
        partialFilterExpression: {
            status: {
                $in: ["pending_payment", "confirmed"]
            }
        },
        name: "unique_active_doctor_slot"
    }
);

module.exports = mongoose.model("Appointment", appointmentSchema);

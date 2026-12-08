const mongoose = require("mongoose");

const availabilitySchema = new mongoose.Schema({
    doctor: {
        type: mongoose.Schema.Types.ObjectId,
        required: true,
        ref: "Doctor"
    },

    dayOfWeek: {
        type: Number,
        min: 0,
        max: 6,
        required: true
    },

    startTime: {
        type: String,
        required: true,
        match: /^([01]\d|2[0-3]):[0-5]\d$/
    },

    endTime: {
        type: String,
        required: true,
        match: /^([01]\d|2[0-3]):[0-5]\d$/
    },

    slotDurationMinutes: {
        type: Number,
        required: true,
        min: 5,
        max: 240,
        default: 30
    },

    isActive: {
        type: Boolean,
        default: true
    }
}, { timestamps: true });

availabilitySchema.index({
    doctor: 1,
    dayOfWeek: 1
});

module.exports = mongoose.model("Availability", availabilitySchema);
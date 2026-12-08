const mongoose = require("mongoose");

const doctorTimeOffSchema = new mongoose.Schema({
    doctor: { type: mongoose.Schema.Types.ObjectId, ref: "Doctor", required: true, index: true },
    startAt: { type: Date, required: true },
    endAt: {
        type: Date,
        required: true,
        validate: { validator(value) { return value > this.startAt; }, message: "endAt must be later than startAt" }
    },
    reason: { type: String, trim: true, maxlength: 200, default: "" },
    isActive: { type: Boolean, default: true }
}, { timestamps: true });

doctorTimeOffSchema.index({ doctor: 1, isActive: 1, startAt: 1, endAt: 1 });

module.exports = mongoose.model("DoctorTimeOff", doctorTimeOffSchema);

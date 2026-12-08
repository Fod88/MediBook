const mongoose = require("mongoose");

const reviewSchema = new mongoose.Schema({
    appointment: { type: mongoose.Schema.Types.ObjectId, ref: "Appointment", required: true, unique: true },
    patient: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    doctor: { type: mongoose.Schema.Types.ObjectId, ref: "Doctor", required: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, trim: true, maxlength: 1000, default: "" },
    isVisible: { type: Boolean, default: true }
}, { timestamps: true });

reviewSchema.index({ doctor: 1, isVisible: 1, createdAt: -1 });
reviewSchema.index({ patient: 1, createdAt: -1 });

module.exports = mongoose.model("Review", reviewSchema);

const mongoose = require("mongoose");

const waitlistEntrySchema = new mongoose.Schema({
    patient: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    doctor: { type: mongoose.Schema.Types.ObjectId, ref: "Doctor", required: true },
    slotStart: { type: Date, required: true },
    slotEnd: { type: Date, required: true },
    status: { type: String, enum: ["waiting", "offered", "claiming", "claimed", "expired", "cancelled"], default: "waiting", required: true },
    offeredAt: { type: Date, default: null },
    offerExpiresAt: { type: Date, default: null },
    claimStartedAt: { type: Date, default: null },
    claimedAppointment: { type: mongoose.Schema.Types.ObjectId, ref: "Appointment", default: null },
    notifiedAt: { type: Date, default: null }
}, { timestamps: true });

waitlistEntrySchema.index(
    { patient: 1, doctor: 1, slotStart: 1 },
    { unique: true, partialFilterExpression: { status: { $in: ["waiting", "offered", "claiming"] } }, name: "unique_active_patient_waitlist_slot" }
);
waitlistEntrySchema.index({ doctor: 1, slotStart: 1, status: 1, createdAt: 1 });
waitlistEntrySchema.index({ patient: 1, status: 1, createdAt: -1 });

module.exports = mongoose.model("WaitlistEntry", waitlistEntrySchema);

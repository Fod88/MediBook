const mongoose = require("mongoose");

const conversationSchema = new mongoose.Schema({
    patient: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    doctor: { type: mongoose.Schema.Types.ObjectId, ref: "Doctor", required: true },
    lastMessageAt: { type: Date, default: null },
    lastMessagePreview: { type: String, maxlength: 180, default: "" }
}, { timestamps: true });

conversationSchema.index({ patient: 1, doctor: 1 }, { unique: true, name: "unique_patient_doctor_conversation" });
conversationSchema.index({ patient: 1, lastMessageAt: -1 });
conversationSchema.index({ doctor: 1, lastMessageAt: -1 });

module.exports = mongoose.model("Conversation", conversationSchema);

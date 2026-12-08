const mongoose = require("mongoose");

const verificationDocumentSchema = new mongoose.Schema({
    doctor: { type: mongoose.Schema.Types.ObjectId, ref: "Doctor", required: true },
    documentType: { type: String, required: true, enum: ["medical_license", "degree", "specialty_certificate", "identity", "other"] },
    storageKey: { type: String, required: true, trim: true, maxlength: 500, select: false },
    originalName: { type: String, required: true, trim: true, maxlength: 255 },
    mimeType: { type: String, required: true, enum: ["application/pdf", "image/jpeg", "image/png"] },
    sizeBytes: { type: Number, required: true, min: 1, max: 10 * 1024 * 1024 },
    status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    reviewedAt: { type: Date, default: null },
    reviewNote: { type: String, trim: true, maxlength: 1000, default: "" }
}, { timestamps: true });

verificationDocumentSchema.index({ doctor: 1, status: 1, createdAt: -1 });
verificationDocumentSchema.index({ uploadedBy: 1, createdAt: -1 });

module.exports = mongoose.model("VerificationDocument", verificationDocumentSchema);

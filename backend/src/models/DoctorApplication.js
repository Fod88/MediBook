const mongoose = require("mongoose");

const statusHistorySchema = new mongoose.Schema({
    from: { type: String, enum: ["pending", "under_review", "approved", "rejected"], default: null },
    to: { type: String, enum: ["pending", "under_review", "approved", "rejected"], required: true },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    changedAt: { type: Date, default: Date.now },
    note: { type: String, trim: true, maxlength: 500, default: "" }
}, { _id: false });

const doctorApplicationSchema = new mongoose.Schema({
    applicant: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    specialty: { type: mongoose.Schema.Types.ObjectId, ref: "Specialty", required: true },
    bio: { type: String, trim: true, required: true, minlength: 5, maxlength: 2000 },
    experienceYears: { type: Number, min: 0, max: 80, required: true },
    consultationFee: { type: Number, min: 0, required: true },
    clinicAddress: { type: String, trim: true, required: true, minlength: 5, maxlength: 300 },
    governorate: { type: String, trim: true, maxlength: 100, default: "" },
    city: { type: String, trim: true, maxlength: 100, default: "" },
    area: { type: String, trim: true, maxlength: 100, default: "" },
    qualifications: [{ type: String, trim: true, maxlength: 300 }],
    location: {
        type: { type: String, enum: ["Point"] },
        coordinates: { type: [Number], validate: { validator: value => !value || value.length === 2, message: "Location coordinates must contain longitude and latitude." } }
    },
    status: { type: String, enum: ["pending", "under_review", "approved", "rejected"], default: "pending", required: true },
    rejectionReason: { type: String, trim: true, maxlength: 1000, default: "" },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    reviewedAt: { type: Date, default: null },
    doctor: { type: mongoose.Schema.Types.ObjectId, ref: "Doctor", default: null },
    statusHistory: { type: [statusHistorySchema], default: [] }
}, { timestamps: true });

doctorApplicationSchema.index(
    { applicant: 1 },
    { unique: true, partialFilterExpression: { status: { $in: ["pending", "under_review"] } }, name: "one_active_doctor_application_per_applicant" }
);
doctorApplicationSchema.index({ status: 1, createdAt: 1 });
doctorApplicationSchema.index({ applicant: 1, createdAt: -1 });

module.exports = mongoose.model("DoctorApplication", doctorApplicationSchema);

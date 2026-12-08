const mongoose = require("mongoose");
const DoctorApplication = require("../models/DoctorApplication");
const Doctor = require("../models/Doctor");
const Specialty = require("../models/Specialty");
const User = require("../models/User");
const AuditLog = require("../models/AuditLog");
const { hasRole, getUserRoles } = require("../utils/userRoles");

const allowedSubmissionFields = new Set([
    "specialty", "bio", "experienceYears", "consultationFee", "clinicAddress",
    "governorate", "city", "area", "qualifications", "location"
]);

function validateApplicationBody(body) {
    if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).length === 0) {
        return "Request body is required.";
    }
    if (Object.keys(body).some(key => !allowedSubmissionFields.has(key))) return "Request contains unsupported fields.";
    if (typeof body.specialty !== "string" || !mongoose.isValidObjectId(body.specialty)) return "A valid specialty ID is required.";
    if (typeof body.bio !== "string" || body.bio.trim().length < 5 || body.bio.trim().length > 2000) return "Bio must be between 5 and 2000 characters.";
    if (!Number.isInteger(body.experienceYears) || body.experienceYears < 0 || body.experienceYears > 80) return "Experience years must be an integer between 0 and 80.";
    if (typeof body.consultationFee !== "number" || !Number.isFinite(body.consultationFee) || body.consultationFee <= 0) return "Consultation fee must be greater than 0.";
    if (typeof body.clinicAddress !== "string" || body.clinicAddress.trim().length < 5 || body.clinicAddress.trim().length > 300) return "Clinic address must be between 5 and 300 characters.";
    for (const key of ["governorate", "city", "area"]) {
        if (body[key] !== undefined && (typeof body[key] !== "string" || body[key].length > 100)) return `${key} must be a string up to 100 characters.`;
    }
    if (body.qualifications !== undefined && (!Array.isArray(body.qualifications) || body.qualifications.length > 20 || body.qualifications.some(item => typeof item !== "string" || !item.trim() || item.length > 300))) {
        return "Qualifications must be an array of up to 20 non-empty strings (maximum 300 characters each).";
    }
    if (body.location !== undefined) {
        const coordinates = body.location?.coordinates;
        if (body.location?.type !== "Point" || !Array.isArray(coordinates) || coordinates.length !== 2 ||
            !Number.isFinite(coordinates[0]) || coordinates[0] < -180 || coordinates[0] > 180 ||
            !Number.isFinite(coordinates[1]) || coordinates[1] < -90 || coordinates[1] > 90) {
            return "location must be a GeoJSON Point with [longitude, latitude] coordinates.";
        }
    }
    return null;
}

async function submitDoctorApplication(req, res) {
    try {
        if (!hasRole(req.user, "patient") || hasRole(req.user, "doctor")) {
            return res.status(403).json({ success: false, message: "Only patient accounts that are not already doctors can apply." });
        }
        if (!req.user.emailVerified) return res.status(403).json({ success: false, message: "Verify your email before applying." });
        const validationError = validateApplicationBody(req.body);
        if (validationError) return res.status(400).json({ success: false, message: validationError });

        const specialty = await Specialty.findOne({ _id: req.body.specialty, isActive: true }).select("_id");
        if (!specialty) return res.status(400).json({ success: false, message: "Selected specialty does not exist or is inactive." });

        const application = await DoctorApplication.create({
            applicant: req.user._id,
            specialty: specialty._id,
            bio: req.body.bio.trim(),
            experienceYears: req.body.experienceYears,
            consultationFee: req.body.consultationFee,
            clinicAddress: req.body.clinicAddress.trim(),
            governorate: (req.body.governorate || "").trim(),
            city: (req.body.city || "").trim(),
            area: (req.body.area || "").trim(),
            qualifications: (req.body.qualifications || []).map(item => item.trim()),
            ...(req.body.location ? { location: req.body.location } : {}),
            statusHistory: [{ from: null, to: "pending", changedBy: req.user._id, note: "Application submitted" }]
        });
        return res.status(201).json({ success: true, data: application });
    } catch (error) {
        if (error.code === 11000) return res.status(409).json({ success: false, message: "You already have an active doctor application." });
        if (error.name === "ValidationError") return res.status(400).json({ success: false, message: "Application data is invalid." });
        console.error("Submit doctor application error:", error);
        return res.status(500).json({ success: false, message: "Internal server error." });
    }
}

async function getMyDoctorApplication(req, res) {
    try {
        const application = await DoctorApplication.findOne({ applicant: req.user._id })
            .sort({ createdAt: -1 }).populate("specialty", "name").populate("reviewedBy", "name");
        return res.status(200).json({ success: true, data: application });
    } catch (error) {
        console.error("Get own doctor application error:", error);
        return res.status(500).json({ success: false, message: "Internal server error." });
    }
}

async function listDoctorApplications(req, res) {
    try {
        const allowedQuery = new Set(["page", "limit", "status"]);
        if (Object.keys(req.query || {}).some(key => !allowedQuery.has(key))) return res.status(400).json({ success: false, message: "Unsupported query parameter." });
        const page = Number(req.query.page || 1);
        const limit = Number(req.query.limit || 20);
        if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
            return res.status(400).json({ success: false, message: "Invalid pagination values." });
        }
        const filter = {};
        if (req.query.status) {
            if (!["pending", "under_review", "approved", "rejected"].includes(req.query.status)) return res.status(400).json({ success: false, message: "Invalid status filter." });
            filter.status = req.query.status;
        }
        const [data, total] = await Promise.all([
            DoctorApplication.find(filter).populate("applicant", "name email phone emailVerified")
                .populate("specialty", "name").populate("reviewedBy", "name")
                .sort({ createdAt: 1 }).skip((page - 1) * limit).limit(limit),
            DoctorApplication.countDocuments(filter)
        ]);
        return res.status(200).json({ success: true, data, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } });
    } catch (error) {
        console.error("List doctor applications error:", error);
        return res.status(500).json({ success: false, message: "Internal server error." });
    }
}

async function reviewDoctorApplication(req, res) {
    const applicationId = req.params.id;
    if (!mongoose.isValidObjectId(applicationId)) return res.status(400).json({ success: false, message: "Invalid application ID." });
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body) || Object.keys(req.body).some(key => !["action", "rejectionReason"].includes(key))) {
        return res.status(400).json({ success: false, message: "Invalid review request body." });
    }
    const { action, rejectionReason = "" } = req.body;
    if (!["under_review", "approved", "rejected"].includes(action)) return res.status(400).json({ success: false, message: "Action must be under_review, approved, or rejected." });
    if (action === "rejected" && (typeof rejectionReason !== "string" || rejectionReason.trim().length < 3 || rejectionReason.trim().length > 1000)) {
        return res.status(400).json({ success: false, message: "A rejection reason between 3 and 1000 characters is required." });
    }

    const session = await mongoose.startSession();
    try {
        let responseApplication;
        await session.withTransaction(async () => {
            const application = await DoctorApplication.findById(applicationId).session(session);
            if (!application) throw Object.assign(new Error("Application not found."), { statusCode: 404 });
            if (!["pending", "under_review"].includes(application.status)) throw Object.assign(new Error("This application has already been finalized."), { statusCode: 409 });
            const before = { status: application.status, rejectionReason: application.rejectionReason };

            if (action === "approved") {
                const applicant = await User.findById(application.applicant).session(session);
                if (!applicant || !applicant.isActive || !applicant.emailVerified || !hasRole(applicant, "patient")) {
                    throw Object.assign(new Error("Applicant is no longer eligible for approval."), { statusCode: 409 });
                }
                if (hasRole(applicant, "doctor")) throw Object.assign(new Error("Applicant already has doctor access."), { statusCode: 409 });
                let doctor = await Doctor.findOne({ user: applicant._id }).session(session);
                if (doctor && !doctor.isActive) throw Object.assign(new Error("An inactive doctor profile already exists for this applicant; an admin must review it first."), { statusCode: 409 });
                if (!doctor) {
                    doctor = new Doctor({
                        user: applicant._id,
                        specialty: application.specialty,
                        bio: application.bio,
                        experienceYears: application.experienceYears,
                        consultationFee: application.consultationFee,
                        clinicAddress: application.clinicAddress,
                        governorate: application.governorate,
                        city: application.city,
                        area: application.area,
                        qualifications: application.qualifications,
                        location: application.location,
                        verification: { status: "unverified" }
                    });
                    await doctor.save({ session });
                }
                const roles = getUserRoles(applicant);
                if (!roles.includes("doctor")) applicant.roles = [...roles, "doctor"];
                applicant.tokenVersion = Number(applicant.tokenVersion || 0) + 1;
                await applicant.save({ session });
                application.doctor = doctor._id;
                application.rejectionReason = "";
            } else if (action === "rejected") {
                application.rejectionReason = rejectionReason.trim();
            }

            application.status = action;
            application.reviewedBy = req.user._id;
            application.reviewedAt = new Date();
            application.statusHistory.push({ from: before.status, to: action, changedBy: req.user._id, note: action === "rejected" ? application.rejectionReason : "" });
            await application.save({ session });
            await AuditLog.create([{
                actor: req.user._id,
                action: `doctor_application.${action}`,
                entityType: "DoctorApplication",
                entityId: application._id,
                before,
                after: { status: application.status, rejectionReason: application.rejectionReason, doctor: application.doctor }
            }], { session });
            responseApplication = application;
        });
        return res.status(200).json({ success: true, data: responseApplication });
    } catch (error) {
        const status = error.statusCode || (error.code === 11000 ? 409 : 500);
        if (status === 500) console.error("Review doctor application error:", error);
        return res.status(status).json({ success: false, message: status === 500 ? "Internal server error." : error.message });
    } finally {
        await session.endSession();
    }
}

module.exports = { submitDoctorApplication, getMyDoctorApplication, listDoctorApplications, reviewDoctorApplication };

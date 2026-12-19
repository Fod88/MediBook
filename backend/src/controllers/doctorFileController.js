const mongoose = require("mongoose");
const Doctor = require("../models/Doctor");
const VerificationDocument = require("../models/VerificationDocument");
const AuditLog = require("../models/AuditLog");
const storage = require("../services/storage/profileImageStorage");
const privateStorage = require("../services/storage/localStorageProvider");
const { detectFileType, sanitizeOriginalName } = require("../utils/fileValidation");

function validateRawFile(req, res, allowedMimes, maxBytes) {
    if (!Buffer.isBuffer(req.body) || !req.body.length) { res.status(400).json({ success: false, message: "Upload a raw file body with an allowed Content-Type." }); return null; }
    if (req.body.length > maxBytes) { res.status(413).json({ success: false, message: "File is too large." }); return null; }
    const detected = detectFileType(req.body);
    if (!detected || !allowedMimes.includes(detected.mimeType) || req.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== detected.mimeType) {
        res.status(415).json({ success: false, message: "File content does not match an allowed image or PDF type." }); return null;
    }
    return detected;
}

async function uploadProfileImage(req, res) {
    try {
        const fileType = validateRawFile(req, res, ["image/jpeg", "image/png"], 5 * 1024 * 1024);
        if (!fileType) return;
        const doctor = await Doctor.findOne({ user: req.user._id, isActive: true });
        if (!doctor) return res.status(404).json({ success: false, message: "Doctor profile not found." });
        const saved = await storage.save({ buffer: req.body, visibility: "public", folder: "doctor-profiles", extension: fileType.extension });
        const oldUrl = doctor.profileImageUrl;
        doctor.profileImageUrl = saved.url || `/uploads/doctor-profiles/${saved.storageKey.split("/").pop()}`;
        await doctor.save();
        if (oldUrl?.startsWith("/uploads/doctor-profiles/")) {
            try { await storage.deleteFile({ visibility: "public", storageKey: `doctor-profiles/${oldUrl.split("/").pop()}` }); } catch (error) { console.warn("Old local doctor profile image cleanup failed:", error.message); }
        } else {
            const oldPublicId = storage.publicIdFromUrl(oldUrl);
            if (oldPublicId) { try { await storage.deleteFile({ visibility: "public", storageKey: `cloudinary:${oldPublicId}` }); } catch (error) { console.warn("Old Cloudinary profile image cleanup failed:", error.message); } }
        }
        return res.status(200).json({ success: true, data: { profileImageUrl: doctor.profileImageUrl } });
    } catch (error) {
        console.error("Upload doctor profile image error:", error);
        return res.status(error.code === "CLOUDINARY_NOT_CONFIGURED" ? 503 : 500).json({ success: false, message: error.code === "CLOUDINARY_NOT_CONFIGURED" ? error.message : "Could not save profile image." });
    }
}

async function uploadVerificationDocument(req, res) {
    try {
        const fileType = validateRawFile(req, res, ["application/pdf", "image/jpeg", "image/png"], 10 * 1024 * 1024);
        if (!fileType) return;
        const documentType = req.query.documentType;
        if (!["medical_license", "degree", "specialty_certificate", "identity", "other"].includes(documentType)) return res.status(400).json({ success: false, message: "Invalid documentType." });
        const doctor = await Doctor.findOne({ user: req.user._id, isActive: true });
        if (!doctor) return res.status(404).json({ success: false, message: "Doctor profile not found." });
        const existingDocumentCount = await VerificationDocument.countDocuments({ doctor: doctor._id });
        if (existingDocumentCount >= 20) return res.status(409).json({ success: false, message: "The maximum number of verification documents has been reached." });
        if (process.env.NODE_ENV === "production" || process.env.VERCEL) return res.status(503).json({ success: false, message: "Private document storage is not configured yet. Uploads are temporarily unavailable." });
        const saved = await privateStorage.save({ buffer: req.body, visibility: "private", folder: "verification-documents", extension: fileType.extension });
        let document;
        try {
            document = await VerificationDocument.create({
                doctor: doctor._id,
                documentType,
                storageKey: saved.storageKey,
                originalName: sanitizeOriginalName(req.query.filename),
                mimeType: fileType.mimeType,
                sizeBytes: req.body.length,
                uploadedBy: req.user._id
            });
        } catch (error) {
            await privateStorage.deleteFile({ visibility: "private", storageKey: saved.storageKey }).catch(() => {});
            throw error;
        }
        if (doctor.verification?.status !== "verified") {
            doctor.verification = { ...(doctor.verification?.toObject?.() || {}), status: "pending", verifiedAt: null, verifiedBy: null };
            await doctor.save();
        }
        return res.status(201).json({ success: true, data: { id: document._id, documentType: document.documentType, status: document.status, createdAt: document.createdAt } });
    } catch (error) {
        console.error("Upload verification document error:", error);
        return res.status(500).json({ success: false, message: "Could not save verification document." });
    }
}


async function listMyVerificationDocuments(req, res) {
    try {
        const doctor = await Doctor.findOne({ user: req.user._id, isActive: true }).select("_id");
        if (!doctor) return res.status(404).json({ success: false, message: "Doctor profile not found." });
        const documents = await VerificationDocument.find({ doctor: doctor._id })
            .select("documentType originalName mimeType sizeBytes status reviewedBy reviewedAt reviewNote createdAt updatedAt")
            .populate("reviewedBy", "name")
            .sort({ createdAt: -1 })
            .lean();
        return res.status(200).json({ success: true, data: documents });
    } catch (error) {
        console.error("List own verification documents error:", error);
        return res.status(500).json({ success: false, message: "Could not list verification documents." });
    }
}

async function listVerificationDocuments(req, res) {
    try {
        if (!mongoose.isValidObjectId(req.params.doctorId)) return res.status(400).json({ success: false, message: "Invalid doctor ID." });
        const doctor = await Doctor.findById(req.params.doctorId).select("_id");
        if (!doctor) return res.status(404).json({ success: false, message: "Doctor not found." });
        const documents = await VerificationDocument.find({ doctor: doctor._id })
            .select("documentType originalName mimeType sizeBytes status uploadedBy reviewedBy reviewedAt reviewNote createdAt updatedAt")
            .populate("uploadedBy", "name").populate("reviewedBy", "name").sort({ createdAt: -1 });
        return res.status(200).json({ success: true, data: documents });
    } catch (error) {
        console.error("List verification documents error:", error);
        return res.status(500).json({ success: false, message: "Could not list verification documents." });
    }
}

async function streamVerificationDocument(req, res) {
    try {
        if (!mongoose.isValidObjectId(req.params.doctorId) || !mongoose.isValidObjectId(req.params.documentId)) return res.status(400).json({ success: false, message: "Invalid ID." });
        const document = await VerificationDocument.findOne({ _id: req.params.documentId, doctor: req.params.doctorId }).select("+storageKey mimeType originalName");
        if (!document) return res.status(404).json({ success: false, message: "Document not found." });
        if (process.env.NODE_ENV === "production" || process.env.VERCEL) return res.status(503).json({ success: false, message: "Private document storage is not configured yet." });
        const buffer = await privateStorage.readPrivate(document.storageKey);
        res.set({ "Content-Type": document.mimeType, "Content-Length": String(buffer.length), "Content-Disposition": `inline; filename="${document.originalName.replace(/["\\]/g, "")}"`, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
        return res.status(200).send(buffer);
    } catch (error) {
        if (error.code === "ENOENT") return res.status(404).json({ success: false, message: "Stored document not found." });
        console.error("Stream verification document error:", error);
        return res.status(500).json({ success: false, message: "Could not retrieve verification document." });
    }
}

async function reviewVerificationDocument(req, res) {
    const { status, reviewNote = "" } = req.body || {};
    if (!mongoose.isValidObjectId(req.params.doctorId) || !mongoose.isValidObjectId(req.params.documentId)) return res.status(400).json({ success: false, message: "Invalid ID." });
    if (!["approved", "rejected"].includes(status) || typeof reviewNote !== "string" || reviewNote.length > 1000) return res.status(400).json({ success: false, message: "Invalid review status or note." });
    const session = await mongoose.startSession();
    let response;
    try {
        await session.withTransaction(async () => {
            const document = await VerificationDocument.findOne({ _id: req.params.documentId, doctor: req.params.doctorId }).session(session);
            if (!document) throw Object.assign(new Error("Document not found."), { statusCode: 404 });
            const before = { status: document.status, reviewNote: document.reviewNote };
            document.status = status;
            document.reviewedBy = req.user._id;
            document.reviewedAt = new Date();
            document.reviewNote = reviewNote.trim();
            await document.save({ session });

            const [approvedLicense, approvedQualification, pendingCount, licenseExists, qualificationExists] = await Promise.all([
                VerificationDocument.exists({ doctor: document.doctor, documentType: "medical_license", status: "approved" }).session(session),
                VerificationDocument.exists({ doctor: document.doctor, documentType: { $in: ["degree", "specialty_certificate"] }, status: "approved" }).session(session),
                VerificationDocument.countDocuments({ doctor: document.doctor, status: "pending" }).session(session),
                VerificationDocument.exists({ doctor: document.doctor, documentType: "medical_license" }).session(session),
                VerificationDocument.exists({ doctor: document.doctor, documentType: { $in: ["degree", "specialty_certificate"] } }).session(session)
            ]);
            const doctor = await Doctor.findById(document.doctor).session(session);
            if (!doctor) throw Object.assign(new Error("Doctor profile not found."), { statusCode: 404 });
            if (approvedLicense && approvedQualification) doctor.verification = { status: "verified", verifiedAt: new Date(), verifiedBy: req.user._id };
            else if (pendingCount > 0 || !licenseExists || !qualificationExists) doctor.verification = { status: "pending", verifiedAt: null, verifiedBy: null };
            else doctor.verification = { status: "rejected", verifiedAt: null, verifiedBy: null };
            await doctor.save({ session });
            await AuditLog.create([{
                actor: req.user._id,
                action: `verification_document.${status}`,
                entityType: "VerificationDocument",
                entityId: document._id,
                before,
                after: { status: document.status, reviewNote: document.reviewNote },
                metadata: { doctorId: String(doctor._id) }
            }], { session });
            response = { id: document._id, status: document.status, doctorVerification: doctor.verification };
        });
        return res.status(200).json({ success: true, data: response });
    } catch (error) {
        if (error.statusCode) return res.status(error.statusCode).json({ success: false, message: error.message });
        console.error("Review verification document error:", error);
        return res.status(500).json({ success: false, message: "Could not review verification document." });
    } finally {
        await session.endSession();
    }
}

module.exports = { uploadProfileImage, uploadVerificationDocument, listMyVerificationDocuments, listVerificationDocuments, streamVerificationDocument, reviewVerificationDocument };

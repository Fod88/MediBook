const mongoose = require("mongoose");
const Doctor = require("../models/Doctor");
const DoctorTimeOff = require("../models/DoctorTimeOff");
const Appointment = require("../models/Appointment");

function parseIsoDate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
}

async function getOwnedDoctor(userId) {
    return Doctor.findOne({ user: userId, isActive: true });
}

async function ensureNoConflicts({ doctorId, startAt, endAt, excludeId }) {
    const now = new Date();
    const overlapQuery = {
        doctor: doctorId,
        isActive: true,
        startAt: { $lt: endAt },
        endAt: { $gt: startAt },
        ...(excludeId ? { _id: { $ne: excludeId } } : {})
    };
    const existingBlock = await DoctorTimeOff.findOne(overlapQuery).select("_id");
    if (existingBlock) return { conflict: "time_off" };

    const bookedAppointment = await Appointment.findOne({
        doctor: doctorId,
        startAt: { $lt: endAt },
        endAt: { $gt: startAt },
        $or: [
            { status: "confirmed" },
            { status: "pending_payment", holdExpiresAt: { $gt: now } }
        ]
    }).select("_id");
    if (bookedAppointment) return { conflict: "appointment" };
    return null;
}

async function createDoctorTimeOff(req, res) {
    try {
        const allowed = ["startAt", "endAt", "reason"];
        if (!req.body || typeof req.body !== "object" || Array.isArray(req.body) ||
            Object.keys(req.body).length === 0 || Object.keys(req.body).some(key => !allowed.includes(key))) {
            return res.status(400).json({ success: false, message: "Provide startAt, endAt, and optional reason only." });
        }
        const startAt = parseIsoDate(req.body.startAt);
        const endAt = parseIsoDate(req.body.endAt);
        if (!startAt || !endAt || startAt <= new Date() || endAt <= startAt) {
            return res.status(400).json({ success: false, message: "A valid future startAt and later endAt are required." });
        }
        if (endAt.getTime() - startAt.getTime() > 31 * 24 * 60 * 60 * 1000) {
            return res.status(400).json({ success: false, message: "A single time-off block cannot exceed 31 days." });
        }
        if (req.body.reason !== undefined && (typeof req.body.reason !== "string" || req.body.reason.trim().length > 200)) {
            return res.status(400).json({ success: false, message: "Reason must be a string of at most 200 characters." });
        }
        const doctor = await getOwnedDoctor(req.user._id);
        if (!doctor) return res.status(404).json({ success: false, message: "Doctor profile not found." });
        const conflict = await ensureNoConflicts({ doctorId: doctor._id, startAt, endAt });
        if (conflict) return res.status(409).json({ success: false, code: "TIME_OFF_CONFLICT", message: conflict.conflict === "appointment" ? "This time range overlaps an active appointment." : "This time range overlaps another active time-off block." });

        const timeOff = await DoctorTimeOff.create({
            doctor: doctor._id, startAt, endAt,
            reason: typeof req.body.reason === "string" ? req.body.reason.trim() : ""
        });
        return res.status(201).json({ success: true, data: { timeOff } });
    } catch (error) {
        console.error("Create doctor time off error:", error);
        return res.status(500).json({ success: false, message: "Internal server error." });
    }
}

async function listDoctorTimeOff(req, res) {
    try {
        if (!mongoose.isValidObjectId(req.params.doctorId)) return res.status(400).json({ success: false, message: "Invalid doctor ID." });
        const doctor = await Doctor.findOne({ _id: req.params.doctorId, isActive: true }).select("_id");
        if (!doctor) return res.status(404).json({ success: false, message: "Doctor not found." });
        const from = req.query.from ? parseIsoDate(req.query.from) : new Date();
        const to = req.query.to ? parseIsoDate(req.query.to) : new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);
        if (!from || !to || to <= from || to - from > 366 * 24 * 60 * 60 * 1000) {
            return res.status(400).json({ success: false, message: "Invalid date range. Maximum range is one year." });
        }
        const timeOff = await DoctorTimeOff.find({
            doctor: doctor._id, isActive: true, startAt: { $lt: to }, endAt: { $gt: from }
        }).select("startAt endAt").sort({ startAt: 1 }).lean();
        return res.status(200).json({ success: true, data: { timeOff } });
    } catch (error) {
        console.error("List doctor time off error:", error);
        return res.status(500).json({ success: false, message: "Internal server error." });
    }
}

async function updateDoctorTimeOff(req, res) {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid time-off ID." });
        const allowed = ["startAt", "endAt", "reason", "isActive"];
        if (!req.body || typeof req.body !== "object" || Array.isArray(req.body) ||
            Object.keys(req.body).length === 0 || Object.keys(req.body).some(key => !allowed.includes(key))) {
            return res.status(400).json({ success: false, message: "Invalid time-off update fields." });
        }
        const doctor = await getOwnedDoctor(req.user._id);
        if (!doctor) return res.status(404).json({ success: false, message: "Doctor profile not found." });
        const existing = await DoctorTimeOff.findOne({ _id: req.params.id, doctor: doctor._id, isActive: true });
        if (!existing) return res.status(404).json({ success: false, message: "Time-off block not found." });

        const startAt = req.body.startAt === undefined ? existing.startAt : parseIsoDate(req.body.startAt);
        const endAt = req.body.endAt === undefined ? existing.endAt : parseIsoDate(req.body.endAt);
        if (req.body.isActive !== undefined && typeof req.body.isActive !== "boolean") {
            return res.status(400).json({ success: false, message: "isActive must be boolean." });
        }
        const isActive = req.body.isActive ?? existing.isActive;
        if (!startAt || !endAt || endAt <= startAt || (isActive && startAt <= new Date())) {
            return res.status(400).json({ success: false, message: "An active time-off block must have a valid future startAt and later endAt." });
        }
        if (isActive && endAt.getTime() - startAt.getTime() > 31 * 24 * 60 * 60 * 1000) {
            return res.status(400).json({ success: false, message: "A single time-off block cannot exceed 31 days." });
        }
        if (req.body.reason !== undefined && (typeof req.body.reason !== "string" || req.body.reason.trim().length > 200)) {
            return res.status(400).json({ success: false, message: "Reason must be a string of at most 200 characters." });
        }
        if (isActive) {
            const conflict = await ensureNoConflicts({ doctorId: doctor._id, startAt, endAt, excludeId: existing._id });
            if (conflict) return res.status(409).json({ success: false, code: "TIME_OFF_CONFLICT", message: "The requested time-off range conflicts with an appointment or another time-off block." });
        }
        existing.startAt = startAt;
        existing.endAt = endAt;
        if (req.body.reason !== undefined) existing.reason = req.body.reason.trim();
        existing.isActive = isActive;
        await existing.save();
        return res.status(200).json({ success: true, data: { timeOff: existing } });
    } catch (error) {
        console.error("Update doctor time off error:", error);
        return res.status(500).json({ success: false, message: "Internal server error." });
    }
}

async function deleteDoctorTimeOff(req, res) {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid time-off ID." });
        const doctor = await getOwnedDoctor(req.user._id);
        if (!doctor) return res.status(404).json({ success: false, message: "Doctor profile not found." });
        const updated = await DoctorTimeOff.findOneAndUpdate(
            { _id: req.params.id, doctor: doctor._id, isActive: true },
            { $set: { isActive: false } }, { returnDocument: "after" }
        );
        if (!updated) return res.status(404).json({ success: false, message: "Time-off block not found." });
        return res.status(200).json({ success: true, message: "Time-off block deactivated." });
    } catch (error) {
        console.error("Delete doctor time off error:", error);
        return res.status(500).json({ success: false, message: "Internal server error." });
    }
}

module.exports = { createDoctorTimeOff, listDoctorTimeOff, updateDoctorTimeOff, deleteDoctorTimeOff };

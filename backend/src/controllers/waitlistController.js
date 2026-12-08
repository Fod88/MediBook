const mongoose = require("mongoose");
const waitlistService = require("../services/waitlist/waitlistService");

async function join(req, res) {
    try {
        if (!req.body || typeof req.body !== "object" || Array.isArray(req.body) || Object.keys(req.body).some(key => !["doctorId", "slotStart", "slotEnd"].includes(key))) return res.status(400).json({ success: false, message: "Invalid waitlist request body." });
        const { doctorId, slotStart, slotEnd } = req.body;
        if (!mongoose.isValidObjectId(doctorId) || typeof slotStart !== "string" || typeof slotEnd !== "string") return res.status(400).json({ success: false, message: "doctorId, slotStart, and slotEnd are required." });
        const entry = await waitlistService.joinWaitlist({ patientId: req.user._id, doctorId, slotStart, slotEnd });
        return res.status(201).json({ success: true, data: entry });
    } catch (error) { return sendError(res, error); }
}
async function listMine(req, res) {
    try { return res.status(200).json({ success: true, data: await waitlistService.listPatientWaitlist(req.user._id) }); }
    catch (error) { return sendError(res, error); }
}
async function cancel(req, res) {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid waitlist entry ID." });
        return res.status(200).json({ success: true, data: await waitlistService.cancelWaitlistEntry({ entryId: req.params.id, patientId: req.user._id }) });
    } catch (error) { return sendError(res, error); }
}
async function claim(req, res) {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid waitlist entry ID." });
        return res.status(201).json({ success: true, data: await waitlistService.claimWaitlistEntry({ entryId: req.params.id, patientId: req.user._id }) });
    } catch (error) { return sendError(res, error); }
}
function sendError(res, error) {
    if (error.statusCode) return res.status(error.statusCode).json({ success: false, ...(error.code ? { code: error.code } : {}), message: error.message });
    if (error.code === 11000) return res.status(409).json({ success: false, message: "An active waitlist entry already exists." });
    console.error("Waitlist error:", error);
    return res.status(500).json({ success: false, message: "Internal server error." });
}
module.exports = { join, listMine, cancel, claim };

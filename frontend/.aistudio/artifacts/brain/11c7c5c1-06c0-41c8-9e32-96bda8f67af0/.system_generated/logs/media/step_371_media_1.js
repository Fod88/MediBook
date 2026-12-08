const mongoose = require("mongoose");
const Payment = require("../models/Payment");

async function listReconciliationPayments(req, res) {
    try {
        const allowed = new Set(["status", "page", "limit"]);
        if (Object.keys(req.query || {}).some(key => !allowed.has(key))) {
            return res.status(400).json({ success: false, message: "Invalid query parameters." });
        }
        const page = Number(req.query.page || 1);
        const limit = Number(req.query.limit || 20);
        if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
            return res.status(400).json({ success: false, message: "Invalid pagination values." });
        }
        const status = req.query.status || "refund_required,under_review";
        const statuses = String(status).split(",").map(value => value.trim());
        const allowedStatuses = new Set(["refund_required", "under_review", "resolved"]);
        if (!statuses.length || statuses.some(value => !allowedStatuses.has(value))) {
            return res.status(400).json({ success: false, message: "Invalid reconciliation status filter." });
        }
        const filter = { reconciliationStatus: { $in: statuses } };
        const [payments, total] = await Promise.all([
            Payment.find(filter)
                .select("appointment patient amount refundedAmount currency provider status refundStatus refundReason refundRequestedAt refundedAt reconciliationStatus reconciliationNote createdAt updatedAt")
                .populate("patient", "name email")
                .populate({
                    path: "appointment",
                    select: "startAt endAt status doctor",
                    populate: { path: "doctor", select: "user", populate: { path: "user", select: "name email" } }
                })
                .sort({ updatedAt: -1, _id: -1 })
                .skip((page - 1) * limit)
                .limit(limit)
                .lean(),
            Payment.countDocuments(filter)
        ]);
        return res.status(200).json({
            success: true,
            data: {
                payments,
                pagination: { page, limit, total, pages: Math.ceil(total / limit) }
            }
        });
    } catch (error) {
        console.error("List reconciliation payments error:", error);
        return res.status(500).json({ success: false, message: "Internal server error." });
    }
}

async function updateReconciliationStatus(req, res) {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) {
            return res.status(400).json({ success: false, message: "Invalid payment ID." });
        }
        const allowedFields = new Set(["status", "note"]);
        if (!req.body || typeof req.body !== "object" || Array.isArray(req.body) ||
            Object.keys(req.body).some(key => !allowedFields.has(key)) ||
            !["refund_required", "under_review", "resolved"].includes(req.body.status)) {
            return res.status(400).json({ success: false, message: "A valid reconciliation status is required." });
        }
        if (req.body.note !== undefined && (typeof req.body.note !== "string" || req.body.note.trim().length > 500)) {
            return res.status(400).json({ success: false, message: "Note must be a string of at most 500 characters." });
        }
        const payment = await Payment.findById(req.params.id);
        if (!payment) return res.status(404).json({ success: false, message: "Payment not found." });
        if (req.body.status === "resolved" && !["refunded", "partially_refunded"].includes(payment.status)) {
            return res.status(409).json({ success: false, message: "A reconciliation case can only be resolved after the provider refund outcome is confirmed." });
        }
        if (req.body.status === "resolved" && typeof payment.refundedAmount !== "number") {
            return res.status(409).json({ success: false, message: "The cumulative refunded amount is unknown and must be verified before resolving reconciliation." });
        }
        if (req.body.status === "resolved" && (!req.body.note || req.body.note.trim().length < 5)) {
            return res.status(400).json({ success: false, message: "A resolution note of at least 5 characters is required." });
        }
        // Provider refund completion may resolve the case atomically in the
        // payment service. Accept an Admin's follow-up note without treating
        // that already-resolved state as a conflict.
        if (payment.reconciliationStatus === "resolved" && req.body.status === "resolved") {
            const updatedResolved = await Payment.findOneAndUpdate(
                { _id: payment._id, status: { $in: ["refunded", "partially_refunded"] }, reconciliationStatus: "resolved" },
                { $set: { reconciliationNote: req.body.note.trim() } },
                { returnDocument: "after", runValidators: true }
            ).select("appointment patient amount refundedAmount currency provider status refundStatus refundMethod refundedAt reconciliationStatus reconciliationNote updatedAt");
            if (!updatedResolved) return res.status(409).json({ success: false, message: "Payment changed while this request was being processed. Reload and retry." });
            return res.status(200).json({ success: true, data: { payment: updatedResolved } });
        }
        if (!["refund_required", "under_review"].includes(payment.reconciliationStatus)) {
            return res.status(409).json({ success: false, message: "This payment is not awaiting reconciliation." });
        }
        const updated = await Payment.findOneAndUpdate(
            { _id: payment._id, reconciliationStatus: payment.reconciliationStatus },
            { $set: {
                reconciliationStatus: req.body.status,
                reconciliationNote: req.body.note === undefined ? payment.reconciliationNote : req.body.note.trim()
            } },
            { returnDocument: "after", runValidators: true }
        ).select("appointment patient amount refundedAmount currency provider status refundStatus refundMethod refundedAt reconciliationStatus reconciliationNote updatedAt");
        if (!updated) return res.status(409).json({ success: false, message: "Payment changed while this request was being processed. Reload and retry." });
        return res.status(200).json({ success: true, data: { payment: updated } });
    } catch (error) {
        console.error("Update reconciliation status error:", error);
        return res.status(500).json({ success: false, message: "Internal server error." });
    }
}

module.exports = { listReconciliationPayments, updateReconciliationStatus };

const User = require("../models/User");
const Doctor = require("../models/Doctor");
const DoctorApplication = require("../models/DoctorApplication");
const Appointment = require("../models/Appointment");
const Payment = require("../models/Payment");

async function overview(req, res) {
    try {
        const [totalUsers, patients, doctors, applications, appointmentsByStatus, revenueRows, unresolvedPayments, totalPayments] = await Promise.all([
            User.countDocuments({}),
            User.countDocuments({ $or: [{ roles: "patient" }, { roles: { $exists: false }, role: "patient" }] }),
            Doctor.countDocuments({ isActive: true }),
            DoctorApplication.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
            Appointment.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
            Payment.aggregate([
                { $match: {
                    status: { $in: ["succeeded", "partially_refunded", "refunded"] },
                    refundedAmount: { $type: "number" },
                    reconciliationStatus: { $nin: ["refund_required", "under_review"] },
                    refundStatus: { $nin: ["unknown", "pending", "required"] }
                } },
                { $group: {
                    _id: "$currency",
                    grossConfirmedRevenue: { $sum: "$amount" },
                    confirmedRefunds: { $sum: "$refundedAmount" },
                    netConfirmedRevenue: { $sum: { $subtract: ["$amount", "$refundedAmount"] } },
                    paymentCount: { $sum: 1 }
                } }
            ]),
            Payment.countDocuments({ $or: [
                { status: { $in: ["pending", "refund_pending"] } },
                { refundStatus: { $in: ["unknown", "pending", "required"] } },
                { status: { $in: ["succeeded", "partially_refunded", "refunded"] }, refundedAmount: { $exists: false } },
                { reconciliationStatus: { $in: ["refund_required", "under_review"] } }
            ] }),
            Payment.countDocuments({})
        ]);
        const applicationCounts = Object.fromEntries(applications.map(item => [item._id, item.count]));
        const appointmentCounts = Object.fromEntries(appointmentsByStatus.map(item => [item._id, item.count]));
        return res.status(200).json({ success: true, data: {
            users: { total: totalUsers, patients, activeDoctors: doctors },
            doctorApplications: { total: Object.values(applicationCounts).reduce((sum, count) => sum + count, 0), byStatus: applicationCounts },
            appointments: { total: Object.values(appointmentCounts).reduce((sum, count) => sum + count, 0), byStatus: appointmentCounts },
            payments: { totalAttempts: totalPayments, unresolvedCount: unresolvedPayments, confirmedRevenue: revenueRows.map(row => ({ currency: row._id, gross: row.grossConfirmedRevenue, refunded: row.confirmedRefunds, net: row.netConfirmedRevenue, payments: row.paymentCount })) }
        } });
    } catch (error) {
        console.error("Admin analytics overview error:", error);
        return res.status(500).json({ success: false, message: "Internal server error." });
    }
}

async function doctorPerformance(req, res) {
    try {
        const page = Number(req.query.page || 1), limit = Number(req.query.limit || 20);
        if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100) return res.status(400).json({ success: false, message: "Invalid pagination values." });
        const [data, doctorIds] = await Promise.all([
            Appointment.aggregate([
                { $group: { _id: "$doctor", totalAppointments: { $sum: 1 }, confirmedAppointments: { $sum: { $cond: [{ $in: ["$status", ["confirmed", "completed", "no_show"]] }, 1, 0] } }, cancelledAppointments: { $sum: { $cond: [{ $eq: ["$status", "cancelled"] }, 1, 0] } } } },
                { $lookup: { from: "doctors", localField: "_id", foreignField: "_id", as: "doctor" } },
                { $unwind: "$doctor" },
                { $match: { "doctor.isActive": true } },
                { $lookup: { from: "users", localField: "doctor.user", foreignField: "_id", as: "user" } },
                { $unwind: "$user" },
                { $match: { "user.isActive": true } },
                { $project: { doctorId: "$_id", name: "$user.name", specialty: "$doctor.specialty", averageRating: "$doctor.averageRating", ratingsCount: "$doctor.ratingsCount", totalAppointments: 1, confirmedAppointments: 1, cancelledAppointments: 1 } },
                { $sort: { totalAppointments: -1, doctorId: 1 } },
                { $skip: (page - 1) * limit }, { $limit: limit }
            ]),
            Appointment.distinct("doctor")
        ]);
        const total = await Doctor.countDocuments({ _id: { $in: doctorIds }, isActive: true });
        return res.status(200).json({ success: true, data, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } });
    } catch (error) {
        console.error("Admin doctor analytics error:", error);
        return res.status(500).json({ success: false, message: "Internal server error." });
    }
}

module.exports = { overview, doctorPerformance };

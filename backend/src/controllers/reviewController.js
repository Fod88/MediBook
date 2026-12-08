const mongoose = require("mongoose");
const Appointment = require("../models/Appointment");
const Doctor = require("../models/Doctor");
const Review = require("../models/Review");

async function refreshDoctorRating(doctorId, session) {
    let aggregate = Review.aggregate([
        { $match: { doctor: new mongoose.Types.ObjectId(String(doctorId)), isVisible: true } },
        { $group: { _id: "$doctor", averageRating: { $avg: "$rating" }, ratingsCount: { $sum: 1 } } }
    ]);
    if (session) aggregate = aggregate.session(session);
    const [rating] = await aggregate;
    await Doctor.updateOne(
        { _id: doctorId },
        {
            $set: {
                averageRating: rating ? Math.round(rating.averageRating * 100) / 100 : 0,
                ratingsCount: rating?.ratingsCount || 0
            }
        },
        session ? { session } : {}
    );
}

async function createReview(req, res) {
    let session;
    try {
        const appointmentId = req.params.id;
        if (!mongoose.isValidObjectId(appointmentId)) return res.status(400).json({ success: false, message: "Invalid appointment ID." });
        const allowed = ["rating", "comment"];
        if (!req.body || typeof req.body !== "object" || Array.isArray(req.body) ||
            Object.keys(req.body).some(key => !allowed.includes(key)) ||
            !Number.isInteger(req.body.rating) || req.body.rating < 1 || req.body.rating > 5) {
            return res.status(400).json({ success: false, message: "Rating must be an integer from 1 to 5. Only rating and comment are accepted." });
        }
        if (req.body.comment !== undefined && (typeof req.body.comment !== "string" || req.body.comment.trim().length > 1000)) {
            return res.status(400).json({ success: false, message: "Comment must be a string of at most 1000 characters." });
        }

        session = await mongoose.startSession();
        let created;
        await session.withTransaction(async () => {
            const appointment = await Appointment.findOne({
                _id: appointmentId,
                patient: req.user._id,
                status: "completed",
                endAt: { $lte: new Date() }
            }).session(session);
            if (!appointment) {
                const error = new Error("Only the patient of a completed appointment can review it.");
                error.statusCode = 409;
                throw error;
            }
            const existing = await Review.findOne({ appointment: appointment._id }).session(session);
            if (existing) {
                const error = new Error("This appointment has already been reviewed.");
                error.statusCode = 409;
                throw error;
            }
            const [review] = await Review.create([{
                appointment: appointment._id,
                patient: req.user._id,
                doctor: appointment.doctor,
                rating: req.body.rating,
                comment: typeof req.body.comment === "string" ? req.body.comment.trim() : ""
            }], { session });
            await refreshDoctorRating(appointment.doctor, session);
            created = review;
        });
        return res.status(201).json({ success: true, data: { review: created } });
    } catch (error) {
        if (error.code === 11000) return res.status(409).json({ success: false, message: "This appointment has already been reviewed." });
        if (error.statusCode) return res.status(error.statusCode).json({ success: false, message: error.message });
        console.error("Create review error:", error);
        return res.status(500).json({ success: false, message: "Internal server error." });
    } finally {
        if (session) await session.endSession();
    }
}

async function listDoctorReviews(req, res) {
    try {
        const { doctorId } = req.params;
        if (!mongoose.isValidObjectId(doctorId)) return res.status(400).json({ success: false, message: "Invalid doctor ID." });
        const page = Number(req.query.page || 1);
        const limit = Number(req.query.limit || 10);
        if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 50) {
            return res.status(400).json({ success: false, message: "Invalid pagination values." });
        }
        const doctor = await Doctor.findOne({ _id: doctorId, isActive: true }).select("_id averageRating ratingsCount");
        if (!doctor) return res.status(404).json({ success: false, message: "Doctor not found." });
        const filter = { doctor: doctor._id, isVisible: true };
        const [reviews, total] = await Promise.all([
            Review.find(filter).populate("patient", "name").select("rating comment createdAt patient").sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
            Review.countDocuments(filter)
        ]);
        return res.status(200).json({
            success: true,
            data: {
                doctorRating: { averageRating: doctor.averageRating, ratingsCount: doctor.ratingsCount },
                reviews,
                pagination: { page, limit, total, pages: Math.ceil(total / limit) }
            }
        });
    } catch (error) {
        console.error("List doctor reviews error:", error);
        return res.status(500).json({ success: false, message: "Internal server error." });
    }
}

async function setReviewVisibility(req, res) {
    let session;
    try {
        if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid review ID." });
        if (!req.body || typeof req.body.visible !== "boolean" || Object.keys(req.body).some(key => key !== "visible")) {
            return res.status(400).json({ success: false, message: "visible boolean is required." });
        }
        session = await mongoose.startSession();
        let review;
        await session.withTransaction(async () => {
            review = await Review.findByIdAndUpdate(
                req.params.id,
                { $set: { isVisible: req.body.visible } },
                { returnDocument: "after", session, runValidators: true }
            );
            if (!review) {
                const error = new Error("Review not found.");
                error.statusCode = 404;
                throw error;
            }
            await refreshDoctorRating(review.doctor, session);
        });
        return res.status(200).json({ success: true, data: { review } });
    } catch (error) {
        if (error.statusCode) return res.status(error.statusCode).json({ success: false, message: error.message });
        console.error("Review moderation error:", error);
        return res.status(500).json({ success: false, message: "Internal server error." });
    } finally {
        if (session) await session.endSession();
    }
}


async function listDoctorReviewsForAdmin(req, res) {
    try {
        const { doctorId } = req.params;
        if (!mongoose.isValidObjectId(doctorId)) {
            return res.status(400).json({ success: false, message: "Invalid doctor ID." });
        }
        const page = Number(req.query.page || 1);
        const limit = Number(req.query.limit || 20);
        if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
            return res.status(400).json({ success: false, message: "Invalid pagination values." });
        }
        const doctor = await Doctor.findById(doctorId).select("_id averageRating ratingsCount");
        if (!doctor) return res.status(404).json({ success: false, message: "Doctor not found." });

        const filter = { doctor: doctor._id };
        const [reviews, total] = await Promise.all([
            Review.find(filter)
                .populate("patient", "name")
                .select("rating comment createdAt patient isVisible")
                .sort({ createdAt: -1, _id: -1 })
                .skip((page - 1) * limit)
                .limit(limit)
                .lean(),
            Review.countDocuments(filter)
        ]);

        return res.status(200).json({
            success: true,
            data: {
                doctorRating: { averageRating: doctor.averageRating, ratingsCount: doctor.ratingsCount },
                reviews
            },
            pagination: { page, limit, total, pages: Math.ceil(total / limit) }
        });
    } catch (error) {
        console.error("Admin list doctor reviews error:", error);
        return res.status(500).json({ success: false, message: "Internal server error." });
    }
}

module.exports = { createReview, listDoctorReviews, listDoctorReviewsForAdmin, setReviewVisibility };

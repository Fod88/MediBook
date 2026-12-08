const WaitlistEntry = require("../../models/WaitlistEntry");
const Notification = require("../../models/Notification");
const Doctor = require("../../models/Doctor");
const Appointment = require("../../models/Appointment");
const Availability = require("../../models/Availability");
const DoctorTimeOff = require("../../models/DoctorTimeOff");
const { DateTime } = require("luxon");
const appointmentBookingService = require("../appointment/appointmentBookingService");

class WaitlistError extends Error {
    constructor(message, statusCode = 400, code = null) { super(message); this.name = "WaitlistError"; this.statusCode = statusCode; this.code = code; }
}

async function joinWaitlist({ patientId, doctorId, slotStart, slotEnd }) {
    if (!DateTime.fromISO(slotStart, { setZone: true }).isValid || !DateTime.fromISO(slotEnd, { setZone: true }).isValid) throw new WaitlistError("Valid ISO slotStart and slotEnd values are required.", 400);
    const start = new Date(slotStart), end = new Date(slotEnd);
    if (start <= new Date() || end <= start || end - start > 4 * 60 * 60 * 1000) throw new WaitlistError("The requested slot range is invalid or not in the future.", 400);
    const doctor = await Doctor.findOne({ _id: doctorId, isActive: true, isAcceptingAppointments: true }).select("_id user").populate("user", "isActive");
    if (!doctor || !doctor.user?.isActive) throw new WaitlistError("Doctor not found.", 404);
    if (String(doctor.user._id || doctor.user) === String(patientId)) throw new WaitlistError("Doctors cannot join their own waitlist.", 403, "SELF_WAITLIST_NOT_ALLOWED");

    const localStart = DateTime.fromJSDate(start).setZone("Africa/Cairo");
    if (!localStart.isValid || localStart.second !== 0 || localStart.millisecond !== 0) {
        throw new WaitlistError("The requested slot start is invalid.", 400);
    }
    const availabilities = await Availability.find({
        doctor: doctor._id,
        dayOfWeek: localStart.weekday % 7,
        isActive: true
    });
    const startMinutes = localStart.hour * 60 + localStart.minute;
    const matchingAvailability = availabilities.find(item => {
        const [startHour, startMinute] = item.startTime.split(":").map(Number);
        const [endHour, endMinute] = item.endTime.split(":").map(Number);
        const availabilityStart = startHour * 60 + startMinute;
        const availabilityEnd = endHour * 60 + endMinute;
        const duration = item.slotDurationMinutes;
        return startMinutes >= availabilityStart &&
            startMinutes + duration <= availabilityEnd &&
            startMinutes % duration === availabilityStart % duration;
    });
    if (!matchingAvailability) {
        throw new WaitlistError("The requested time is not an active appointment slot.", 409, "SLOT_UNAVAILABLE");
    }

    const expectedEnd = localStart.plus({ minutes: matchingAvailability.slotDurationMinutes }).toUTC().toJSDate();
    if (expectedEnd.getTime() !== end.getTime()) {
        throw new WaitlistError("The requested slot end does not match the doctor's configured slot duration.", 400);
    }

    const blockedTime = await DoctorTimeOff.findOne({
        doctor: doctor._id,
        isActive: true,
        startAt: { $lt: end },
        endAt: { $gt: start }
    }).select("_id");
    if (blockedTime) throw new WaitlistError("The doctor is unavailable during the requested slot.", 409, "DOCTOR_UNAVAILABLE");

    const occupied = await Appointment.findOne({
        doctor: doctor._id,
        startAt: { $lt: end },
        endAt: { $gt: start },
        $or: [
            { status: "confirmed" },
            { status: "pending_payment", holdExpiresAt: { $gt: new Date() } }
        ]
    }).select("_id");
    if (!occupied) {
        throw new WaitlistError("This slot is currently available. Please book it directly instead of joining the waitlist.", 409, "SLOT_NOT_OCCUPIED");
    }

    try { return await WaitlistEntry.create({ patient: patientId, doctor: doctor._id, slotStart: start, slotEnd: end }); }
    catch (error) { if (error.code === 11000) throw new WaitlistError("You already have an active waitlist entry for this slot.", 409); throw error; }
}

async function listPatientWaitlist(patientId) {
    return WaitlistEntry.find({ patient: patientId })
        .populate({
            path: "doctor",
            select: "user specialty profileImageUrl averageRating ratingsCount",
            populate: [
                { path: "user", select: "name" },
                { path: "specialty", select: "name" }
            ]
        })
        .sort({ createdAt: -1 })
        .limit(100);
}

async function cancelWaitlistEntry({ entryId, patientId }) {
    const entry = await WaitlistEntry.findOneAndUpdate({ _id: entryId, patient: patientId, status: { $in: ["waiting", "offered"] } }, { $set: { status: "cancelled", offerExpiresAt: null } }, { returnDocument: "after" });
    if (!entry) throw new WaitlistError("Active waitlist entry not found.", 404);
    if (entry.status === "cancelled" && entry.offeredAt) await offerNextWaitlistEntry({ doctorId: entry.doctor, slotStart: entry.slotStart, slotEnd: entry.slotEnd });
    return entry;
}

async function offerNextWaitlistEntry({ doctorId, slotStart, slotEnd }) {
    const now = new Date();
    const start = new Date(slotStart);
    const end = slotEnd ? new Date(slotEnd) : new Date(start.getTime() + 60 * 60 * 1000);
    if (start <= now || end <= start) return null;
    const activeBooking = await Appointment.findOne({
        doctor: doctorId,
        startAt: { $lt: end },
        endAt: { $gt: start },
        $or: [{ status: "confirmed" }, { status: "pending_payment", holdExpiresAt: { $gt: now } }]
    }).select("_id");
    if (activeBooking) return null;
    const entry = await WaitlistEntry.findOneAndUpdate(
        { doctor: doctorId, slotStart: new Date(slotStart), status: "waiting" },
        { $set: { status: "offered", offeredAt: now, offerExpiresAt: new Date(now.getTime() + 15 * 60 * 1000), notifiedAt: now } },
        { sort: { createdAt: 1 }, returnDocument: "after" }
    );
    if (!entry) return null;
    const dedupeKey = `waitlist-offer:${entry._id}`;
    await Notification.findOneAndUpdate({ dedupeKey }, { $setOnInsert: {
        user: entry.patient, appointment: null, dedupeKey, channel: "in_app", type: "waitlist_slot_available",
        title: "A requested appointment slot is available", message: "A slot is available. Claim it within 15 minutes.",
        scheduledAt: now, status: "sent", sentAt: now, maxAttempts: 1
    } }, { upsert: true, returnDocument: "after", setDefaultsOnInsert: true, runValidators: true });
    return entry;
}

async function claimWaitlistEntry({ entryId, patientId }) {
    const now = new Date();
    const entry = await WaitlistEntry.findOneAndUpdate(
        { _id: entryId, patient: patientId, status: "offered", offerExpiresAt: { $gt: now } },
        { $set: { status: "claiming", claimStartedAt: now } },
        { returnDocument: "after" }
    );
    if (!entry) {
        const current = await WaitlistEntry.findOne({ _id: entryId, patient: patientId });
        if (!current) throw new WaitlistError("Waitlist entry not found.", 404);
        if (current.status === "offered" && (!current.offerExpiresAt || current.offerExpiresAt <= now)) {
            await WaitlistEntry.updateOne({ _id: current._id, status: "offered" }, { $set: { status: "expired" } });
            await offerNextWaitlistEntry({ doctorId: current.doctor, slotStart: current.slotStart, slotEnd: current.slotEnd });
            throw new WaitlistError("The waitlist offer has expired.", 410, "WAITLIST_OFFER_EXPIRED");
        }
        throw new WaitlistError("This waitlist entry has no claimable offer.", 409);
    }

    let appointment;
    try {
        appointment = await appointmentBookingService.bookAppointment({ patientId, doctorId: entry.doctor, startAt: entry.slotStart.toISOString() });
    } catch (error) {
        const expired = error.statusCode === 409;
        await WaitlistEntry.updateOne(
            { _id: entry._id, status: "claiming" },
            { $set: { status: expired ? "expired" : (entry.offerExpiresAt > new Date() ? "offered" : "expired"), claimStartedAt: null } }
        );
        if (expired) throw new WaitlistError("The slot is no longer available. The offer could not be claimed.", 409, "SLOT_NO_LONGER_AVAILABLE");
        throw error;
    }

    const claimed = await WaitlistEntry.findOneAndUpdate(
        { _id: entry._id, patient: patientId, status: "claiming" },
        { $set: { status: "claimed", claimedAppointment: appointment._id, offerExpiresAt: null, claimStartedAt: null } },
        { returnDocument: "after" }
    );
    if (!claimed) throw new WaitlistError("Appointment was created but the waitlist claim state needs reconciliation.", 503, "WAITLIST_CLAIM_RECONCILIATION_REQUIRED");
    return { entry: claimed, appointment };
}

async function expireWaitlistOffers({ limit = 50 } = {}) {
    const now = new Date();
    const expired = await WaitlistEntry.find({ status: "offered", offerExpiresAt: { $lte: now } }).sort({ offerExpiresAt: 1 }).limit(limit).select("_id doctor slotStart slotEnd").lean();
    let expiredCount = 0;
    for (const item of expired) {
        const result = await WaitlistEntry.updateOne({ _id: item._id, status: "offered", offerExpiresAt: { $lte: now } }, { $set: { status: "expired" } });
        if (result.modifiedCount) {
            expiredCount += 1;
            await offerNextWaitlistEntry({ doctorId: item.doctor, slotStart: item.slotStart, slotEnd: item.slotEnd });
        }
    }

    const staleClaimCutoff = new Date(now.getTime() - 2 * 60 * 1000);
    const staleClaims = await WaitlistEntry.find({ status: "claiming", claimStartedAt: { $lte: staleClaimCutoff } }).sort({ claimStartedAt: 1 }).limit(limit).lean();
    let recoveredClaims = 0;
    for (const item of staleClaims) {
        const appointment = await Appointment.findOne({
            patient: item.patient, doctor: item.doctor, startAt: item.slotStart,
            $or: [
                { status: "confirmed" },
                { status: "pending_payment", holdExpiresAt: { $gt: now } }
            ]
        }).select("_id");
        if (appointment) {
            await WaitlistEntry.updateOne({ _id: item._id, status: "claiming" }, { $set: { status: "claimed", claimedAppointment: appointment._id, offerExpiresAt: null, claimStartedAt: null } });
        } else {
            const stillOffered = item.offerExpiresAt && item.offerExpiresAt > now;
            await WaitlistEntry.updateOne({ _id: item._id, status: "claiming" }, { $set: { status: stillOffered ? "offered" : "expired", claimStartedAt: null } });
            if (!stillOffered) await offerNextWaitlistEntry({ doctorId: item.doctor, slotStart: item.slotStart, slotEnd: item.slotEnd });
        }
        recoveredClaims += 1;
    }
    return { expiredCount, recoveredClaims };
}

module.exports = { WaitlistError, joinWaitlist, listPatientWaitlist, cancelWaitlistEntry, offerNextWaitlistEntry, claimWaitlistEntry, expireWaitlistOffers };

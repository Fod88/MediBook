const mongoose = require("mongoose");
const { DateTime } = require("luxon");
const Doctor = require("../../models/Doctor");
const Availability = require("../../models/Availability");
const Appointment = require("../../models/Appointment");
const DoctorTimeOff = require("../../models/DoctorTimeOff");
const appointmentMaintenanceService = require("./appointmentMaintenanceService");

class AppointmentBookingError extends Error {
    constructor(message, statusCode = 400, code = null) {
        super(message);
        this.name = "AppointmentBookingError";
        this.statusCode = statusCode;
        this.code = code;
    }
}

function isValidFutureDate(value) {
    if (typeof value !== "string") return false;
    const isoRegex = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;
    if (!isoRegex.test(value)) return false;
    const date = new Date(value);
    if (!Number.isFinite(date.getTime()) || date.getTime() <= Date.now()) return false;
    const [year, month, day] = value.split("T")[0].split("-").map(Number);
    const check = new Date(Date.UTC(year, month - 1, day));
    return check.getUTCFullYear() === year && check.getUTCMonth() === month - 1 && check.getUTCDate() === day;
}

function timeToMinutes(value) {
    const [hours, minutes] = value.split(":").map(Number);
    return hours * 60 + minutes;
}

async function bookAppointment({ patientId, doctorId, startAt }) {
    if (!mongoose.isValidObjectId(patientId) || !mongoose.isValidObjectId(doctorId)) {
        throw new AppointmentBookingError("Invalid patient or doctor ID.", 400);
    }
    if (!isValidFutureDate(startAt)) throw new AppointmentBookingError("Invalid start date.", 400);

    const doctor = await Doctor.findOne({ _id: doctorId, isActive: true, isAcceptingAppointments: true }).populate("user", "isActive");
    if (!doctor || !doctor.user?.isActive) throw new AppointmentBookingError("Doctor not found.", 404);
    if (String(doctor.user._id || doctor.user) === String(patientId)) {
        throw new AppointmentBookingError("Doctors cannot book appointments with themselves.", 403, "SELF_BOOKING_NOT_ALLOWED");
    }

    const localStart = DateTime.fromISO(startAt, { setZone: true }).setZone("Africa/Cairo");
    if (!localStart.isValid) throw new AppointmentBookingError("Invalid start date.", 400);
    const availabilities = await Availability.find({ doctor: doctor._id, dayOfWeek: localStart.weekday % 7, isActive: true });
    const startMinutes = localStart.hour * 60 + localStart.minute;
    const matchingAvailability = availabilities.find(item => {
        const start = timeToMinutes(item.startTime);
        const end = timeToMinutes(item.endTime);
        return startMinutes >= start && startMinutes + item.slotDurationMinutes <= end && localStart.second === 0 && localStart.millisecond === 0 && startMinutes % item.slotDurationMinutes === start % item.slotDurationMinutes;
    });
    if (!matchingAvailability) throw new AppointmentBookingError("The selected time is outside the doctor's available slots.", 409, "SLOT_UNAVAILABLE");

    const startDate = localStart.toUTC().toJSDate();
    const endDate = localStart.plus({ minutes: matchingAvailability.slotDurationMinutes }).toUTC().toJSDate();
    const blockedTime = await DoctorTimeOff.findOne({
        doctor: doctor._id,
        isActive: true,
        startAt: { $lt: endDate },
        endAt: { $gt: startDate }
    }).select("_id");
    if (blockedTime) throw new AppointmentBookingError("The doctor is unavailable during the selected time.", 409, "DOCTOR_UNAVAILABLE");

    const now = new Date();

    // Anti slot-hoarding: limit simultaneous unpaid holds and upcoming confirmed bookings per patient.
    const maxHolds = Number(process.env.MAX_ACTIVE_HOLDS_PER_PATIENT || 3);
    const maxUpcoming = Number(process.env.MAX_UPCOMING_APPOINTMENTS_PER_PATIENT || 10);
    const [activeHolds, upcomingConfirmed] = await Promise.all([
        Appointment.countDocuments({ patient: patientId, status: "pending_payment", holdExpiresAt: { $gt: now } }),
        Appointment.countDocuments({ patient: patientId, status: "confirmed", startAt: { $gt: now } })
    ]);
    if (activeHolds >= maxHolds) {
        throw new AppointmentBookingError("You have too many unpaid bookings. Complete or cancel them first.", 429, "TOO_MANY_HOLDS");
    }
    if (upcomingConfirmed >= maxUpcoming) {
        throw new AppointmentBookingError("You have reached the maximum number of upcoming appointments.", 429, "TOO_MANY_UPCOMING");
    }

    await appointmentMaintenanceService.expirePendingAppointmentHolds({
        now, doctorId: doctor._id, startAt: startDate, endAt: endDate, batchSize: 100
    });

    const conflict = await Appointment.findOne({
        doctor: doctor._id,
        startAt: { $lt: endDate },
        endAt: { $gt: startDate },
        $or: [
            { status: "confirmed" },
            { status: "pending_payment", holdExpiresAt: { $gt: now } }
        ]
    }).select("_id");
    if (conflict) throw new AppointmentBookingError("This slot has just been booked by another patient.", 409, "SLOT_ALREADY_BOOKED");

    const appointment = await Appointment.create({
        patient: patientId,
        doctor: doctor._id,
        startAt: startDate,
        endAt: endDate,
        consultationFee: doctor.consultationFee,
        holdExpiresAt: new Date(now.getTime() + 10 * 60 * 1000)
    });
    return appointment;
}

module.exports = { bookAppointment, AppointmentBookingError, isValidFutureDate };

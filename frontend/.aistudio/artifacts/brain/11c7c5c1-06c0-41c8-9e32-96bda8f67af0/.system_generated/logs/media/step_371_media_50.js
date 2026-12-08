const mongoose = require("mongoose");
const Appointment = require("../../models/Appointment");
const Payment = require("../../models/Payment");

/**
 * Atomically expires unpaid appointment holds and closes their pending payments.
 * The optional doctor/time range is used by appointment creation to free a slot
 * immediately; the scheduler calls it without filters to clean all expired holds.
 */
async function expirePendingAppointmentHolds({
    now = new Date(),
    doctorId,
    startAt,
    endAt,
    batchSize = 200
} = {}) {
    if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 1000) {
        throw new TypeError("batchSize must be an integer between 1 and 1000");
    }

    const expiredHoldCondition = {
        $or: [
            { holdExpiresAt: { $type: "date", $lte: now } },
            // A pending_payment record without a hold expiry is malformed/stale.
            // Treat null or missing the same as an expired hold so it cannot
            // block a doctor's slot indefinitely.
            { holdExpiresAt: null }
        ]
    };

    const filter = {
        status: "pending_payment",
        ...expiredHoldCondition
    };

    if (doctorId) filter.doctor = doctorId;
    if (startAt && endAt) {
        filter.startAt = { $lt: endAt };
        filter.endAt = { $gt: startAt };
    }

    // Avoid opening a transaction every scheduler tick when there are no expired holds.
    // The scheduler runs frequently; this existence check keeps the common path cheap.
    const hasExpiredHolds = await Appointment.exists(filter);
    if (!hasExpiredHolds) return { expiredCount: 0 };

    const session = await mongoose.startSession();
    let expiredIds = [];
    let expiredAppointmentsForWaitlist = [];

    try {
        await session.withTransaction(async () => {
            const expiredAppointments = await Appointment.find(filter)
                .select("_id doctor startAt endAt")
                .sort({ holdExpiresAt: 1 })
                .limit(batchSize)
                .session(session)
                .lean();

            expiredAppointmentsForWaitlist = expiredAppointments.map(item => ({ doctor: item.doctor, startAt: item.startAt, endAt: item.endAt }));
            expiredIds = expiredAppointments.map(item => item._id);
            if (!expiredIds.length) return;

            await Appointment.updateMany(
                {
                    _id: { $in: expiredIds },
                    status: "pending_payment",
                    ...expiredHoldCondition
                },
                {
                    $set: {
                        status: "cancelled",
                        holdExpiresAt: null,
                        cancellationReason: "Payment hold expired"
                    }
                },
                { session }
            );

            await Payment.updateMany(
                {
                    appointment: { $in: expiredIds },
                    status: "pending",
                    provider: { $in: ["paymob", "kashier"] }
                },
                {
                    $set: {
                        status: "cancelled",
                        checkoutStatus: "cancelled"
                    }
                },
                { session }
            );

            await Payment.updateMany(
                {
                    appointment: { $in: expiredIds },
                    status: "pending",
                    provider: "cash"
                },
                { $set: { status: "cancelled" } },
                { session }
            );
        });
    } finally {
        await session.endSession();
    }

    return { expiredCount: expiredIds.length, expiredAppointments: expiredAppointmentsForWaitlist };
}

module.exports = { expirePendingAppointmentHolds };

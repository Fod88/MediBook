const mongoose = require("mongoose");

const Appointment = require("../../models/Appointment");
const Payment = require("../../models/Payment");
const Doctor = require("../../models/Doctor");

const paymobProvider = require("./providers/paymobProvider");
const kashierProvider = require("./providers/kashierProvider");

const notificationService = require("../notification/notificationService");
const PaymentWebhookEvent = require("../../models/PaymentWebhookEvent");
const { getWebhookRetryDelayMs, isRetryableWebhookProcessingError } = require("../../utils/webhookRetryPolicy");

class PaymentServiceError extends Error {
    constructor(message, statusCode = 400, details = null) {
        super(message);
        this.name = "PaymentServiceError";
        this.statusCode = statusCode;
        this.details = details;
    }
}

const ONLINE_PROVIDERS = new Set(["paymob", "kashier"]);
const PAYMENT_PROVIDERS = new Set(["paymob", "kashier", "cash"]);
const PAYMENT_STATUSES = new Set([
    "pending",
    "succeeded",
    "failed",
    "cancelled",
    "refund_pending",
    "partially_refunded",
    "refunded"
]);
const FINAL_APPOINTMENT_STATUSES = ["confirmed", "completed", "no_show"];

function assertObjectId(value, label) {
    if (!mongoose.isValidObjectId(value)) {
        throw new PaymentServiceError(`Invalid ${label}`, 400);
    }
}

function normalizeProvider(provider) {
    return String(provider || "").trim().toLowerCase();
}

function assertProviderEnabled(provider) {
    if (provider === "kashier") {
        if (String(process.env.KASHIER_ENABLED || "false").toLowerCase() !== "true") {
            throw new PaymentServiceError("Kashier is temporarily disabled. Choose Paymob or cash.", 503);
        }
        const required = ["KASHIER_SECRET_KEY", "KASHIER_API_KEY", "KASHIER_MERCHANT_ID", "KASHIER_MERCHANT_REDIRECT"];
        if (required.some(key => !String(process.env[key] || "").trim())) {
            throw new PaymentServiceError("Kashier is enabled but its configuration is incomplete.", 503);
        }
    }
    if (provider === "paymob") {
        const required = ["PAYMOB_SECRET_KEY", "PAYMOB_PUBLIC_KEY", "PAYMOB_PAYMENT_METHODS", "PAYMOB_HMAC_SECRET", "PAYMENT_REDIRECT_URL"];
        if (required.some(key => !String(process.env[key] || "").trim())) {
            throw new PaymentServiceError("Paymob is not configured. Use cash or contact support.", 503);
        }
    }
}

function formatPaymentResult(payment, reused = false, extra = {}) {
    const processing = Boolean(
        extra.processing ||
        (payment.provider !== "cash" && ["creating", "unknown"].includes(payment.checkoutStatus)) ||
        payment.status === "refund_pending"
    );

    return {
        payment,
        checkoutUrl: payment.checkoutUrl || null,
        reused,
        processing,
        ...extra
    };
}

function checkSameCreateRequest(payment, data) {
    const samePatient = String(payment.patient) === String(data.patientId);
    const sameAppointment = String(payment.appointment) === String(data.appointmentId);
    const sameProvider = payment.provider === data.provider;

    if (!samePatient || !sameAppointment || !sameProvider) {
        throw new PaymentServiceError(
            "This Idempotency-Key was already used for another payment request",
            409
        );
    }
}

function ensureValidIdempotencyKey(value, label = "Idempotency-Key") {
    if (typeof value !== "string" || !value.trim() || value.trim().length > 200) {
        throw new PaymentServiceError(`${label} is required and must not exceed 200 characters`, 400);
    }
    return value.trim();
}

async function findIdempotentCreatePayment(data) {
    const payment = await Payment.findOne({ idempotencyKey: data.idempotencyKey })
        .select("+checkoutUrl");

    if (!payment) return null;

    checkSameCreateRequest(payment, data);
    return formatPaymentResult(payment, true);
}

async function createCheckout(provider, checkoutData) {
    switch (provider) {
        case "paymob":
            return paymobProvider.createCheckout(checkoutData);
        case "kashier":
            return kashierProvider.createCheckout(checkoutData);
        default:
            throw new PaymentServiceError("Unsupported payment provider", 400);
    }
}

// ------------------------------
// Create Payment: Cash flow
// ------------------------------
async function createCashPayment(data, appointment) {
    const session = await mongoose.startSession();
    let payment;
    let reused = false;

    try {
        await session.withTransaction(async () => {
            const existing = await Payment.findOne({ idempotencyKey: data.idempotencyKey })
                .session(session)
                .select("+checkoutUrl");

            if (existing) {
                checkSameCreateRequest(existing, data);
                payment = existing;
                reused = true;
                return;
            }

            const updatedAppointment = await Appointment.findOneAndUpdate(
                {
                    _id: appointment._id,
                    patient: data.patientId,
                    status: "pending_payment",
                    holdExpiresAt: { $gt: new Date() }
                },
                {
                    $set: {
                        status: "confirmed",
                        holdExpiresAt: null
                    }
                },
                {
                    returnDocument: "after",
                    session,
                    runValidators: true
                }
            );

            if (!updatedAppointment) {
                throw new PaymentServiceError(
                    "Appointment is no longer available for cash booking",
                    409
                );
            }

            payment = new Payment({
                appointment: appointment._id,
                patient: data.patientId,
                amount: appointment.consultationFee,
                refundedAmount: 0,
                currency: appointment.currency,
                provider: "cash",
                idempotencyKey: data.idempotencyKey,
                status: "pending",
                checkoutStatus: "not_required"
            });

            await payment.save({ session });
        });
    } catch (error) {
        if (error.code === 11000) {
            const existing = await Payment.findOne({ idempotencyKey: data.idempotencyKey })
                .select("+checkoutUrl");

            if (existing) {
                checkSameCreateRequest(existing, data);
                payment = existing;
                reused = true;
            } else {
                throw new PaymentServiceError(
                    "An active payment already exists for this appointment",
                    409
                );
            }
        } else {
            throw error;
        }
    } finally {
        await session.endSession();
    }

    return formatPaymentResult(payment, reused);
}

// ------------------------------
// Create Payment: Online flow
// ------------------------------
async function createOnlinePayment(data, appointment) {
    const activeAppointment = await Appointment.exists({
        _id: appointment._id,
        patient: data.patientId,
        status: "pending_payment",
        holdExpiresAt: { $gt: new Date() }
    });

    if (!activeAppointment) {
        throw new PaymentServiceError("Appointment is no longer available for payment", 409);
    }

    let payment;

    try {
        payment = await Payment.create({
            appointment: appointment._id,
            patient: data.patientId,
            amount: appointment.consultationFee,
            refundedAmount: 0,
            currency: appointment.currency,
            provider: data.provider,
            idempotencyKey: data.idempotencyKey,
            status: "pending",
            checkoutStatus: "creating"
        });
    } catch (error) {
        if (error.code !== 11000) throw error;

        const existing = await Payment.findOne({ idempotencyKey: data.idempotencyKey })
            .select("+checkoutUrl");

        if (existing) {
            checkSameCreateRequest(existing, data);
            return formatPaymentResult(existing, true);
        }

        // The patient came back (closed the gateway tab, page reload) with a new
        // Idempotency-Key: hand back the still-valid checkout instead of a dead end.
        const active = await Payment.findOne({
            appointment: appointment._id,
            patient: data.patientId,
            provider: data.provider,
            status: "pending",
            checkoutStatus: "created"
        }).select("+checkoutUrl");
        if (active && active.checkoutUrl) return formatPaymentResult(active, true);

        throw new PaymentServiceError(
            "An active payment already exists for this appointment",
            409
        );
    }

    const customer = appointment.patient;
    if (!customer) {
        await Payment.updateOne(
            { _id: payment._id, status: "pending" },
            { $set: { status: "failed", checkoutStatus: "failed" } }
        );
        throw new PaymentServiceError("Patient information could not be loaded", 422);
    }

    const checkoutData = {
        paymentId: payment._id.toString(),
        patientId: data.patientId.toString(),
        appointmentId: appointment._id.toString(),
        amount: payment.amount,
        currency: payment.currency,
        holdExpiresAt: appointment.holdExpiresAt,
        customer: {
            name: customer.name,
            email: customer.email,
            phone: customer.phone
        }
    };

    let providerResult;
    try {
        providerResult = await createCheckout(data.provider, checkoutData);
    } catch (error) {
        if (error.outcomeUnknown) {
            await Payment.updateOne(
                { _id: payment._id, status: "pending" },
                { $set: { checkoutStatus: "unknown" } }
            );
            throw new PaymentServiceError(
                "Checkout creation result is unknown; reconcile with the provider before retrying",
                503,
                { paymentId: payment._id.toString() }
            );
        }

        await Payment.updateOne(
            { _id: payment._id, status: "pending" },
            { $set: { status: "failed", checkoutStatus: "failed" } }
        );

        throw new PaymentServiceError(
            "Could not create checkout with the payment provider",
            502,
            { paymentId: payment._id.toString() }
        );
    }

    try {
        const session = await mongoose.startSession();
        let updatedPayment;
        let checkoutStillAvailable = false;

        try {
            await session.withTransaction(async () => {
                const now = new Date();
                const latestAppointment = await Appointment.findOne({
                    _id: appointment._id,
                    patient: data.patientId,
                    status: "pending_payment",
                    holdExpiresAt: { $gt: now }
                }).session(session);

                const latestPayment = await Payment.findById(payment._id)
                    .select("+checkoutUrl")
                    .session(session);

                if (!latestPayment) {
                    throw new Error("Payment record disappeared while saving checkout details");
                }

                checkoutStillAvailable = Boolean(
                    latestAppointment && latestPayment.status === "pending"
                );

                latestPayment.providerOrderId = providerResult.providerOrderId;
                latestPayment.providerSessionId = providerResult.providerSessionId || null;

                if (checkoutStillAvailable) {
                    latestPayment.checkoutUrl = providerResult.checkoutUrl;
                    latestPayment.checkoutStatus = "created";
                } else {
                    // The provider created a session while the appointment was
                    // cancelled/expired. Keep provider IDs for late-webhook matching,
                    // but do not expose an active checkout URL to the patient.
                    latestPayment.checkoutUrl = null;
                    latestPayment.checkoutStatus = "cancelled";
                    if (latestPayment.status === "pending") {
                        latestPayment.status = "cancelled";
                    }
                }

                await latestPayment.save({ session });
                updatedPayment = latestPayment;
            });
        } finally {
            await session.endSession();
        }

        if (!checkoutStillAvailable) {
            throw new PaymentServiceError(
                "Appointment expired or was cancelled while checkout was being created. Any later captured payment will be flagged for refund/reconciliation.",
                409,
                { paymentId: payment._id.toString() }
            );
        }

        return formatPaymentResult(updatedPayment);
    } catch (error) {
        if (error instanceof PaymentServiceError) throw error;

        await Payment.updateOne(
            { _id: payment._id, status: "pending" },
            { $set: { checkoutStatus: "unknown" } }
        );

        throw new PaymentServiceError(
            "Provider created the checkout but MediBook could not safely save its details; reconciliation is required",
            503,
            { paymentId: payment._id.toString() }
        );
    }
}

async function notifyAppointmentConfirmedSafely(appointmentId) {
    try {
        await notificationService.createAppointmentNotifications({
            appointmentId
        });
    } catch (error) {
        // Notification failure must not affect payment success.
        console.error(
            "[Payment Service] Could not create appointment notifications:",
            error
        );
    }
}

async function createPayment({ patientId, appointmentId, provider, idempotencyKey }) {
    assertObjectId(patientId, "patient ID");
    assertObjectId(appointmentId, "appointment ID");

    const data = {
        patientId,
        appointmentId,
        provider: normalizeProvider(provider),
        idempotencyKey: ensureValidIdempotencyKey(idempotencyKey)
    };

    if (!PAYMENT_PROVIDERS.has(data.provider)) {
        throw new PaymentServiceError("Unsupported payment provider", 400);
    }
    assertProviderEnabled(data.provider);

    // Look up the request key first so a legitimate repeat can receive its prior result.
    const previousResult = await findIdempotentCreatePayment(data);
    if (previousResult) return previousResult;

    const appointment = await Appointment.findOne({
        _id: data.appointmentId,
        patient: data.patientId
    }).populate("patient", "name email phone");

    if (!appointment) {
        throw new PaymentServiceError("Appointment not found", 404);
    }

    if (appointment.status !== "pending_payment") {
        throw new PaymentServiceError("Appointment is not waiting for payment", 409);
    }

    const holdExpiry = appointment.holdExpiresAt
        ? new Date(appointment.holdExpiresAt).getTime()
        : NaN;

    if (!Number.isFinite(holdExpiry) || holdExpiry <= Date.now()) {
        throw new PaymentServiceError("Appointment payment hold has expired", 409);
    }

    const amount = Number(appointment.consultationFee);
    if (!Number.isFinite(amount) || amount <= 0) {
        throw new PaymentServiceError("Invalid appointment consultation fee", 400);
    }

    if (data.provider === "cash") {
        const result = await createCashPayment(data, appointment);

        await notifyAppointmentConfirmedSafely(
            result.payment.appointment
        );

        return result;
    }

    return createOnlinePayment(data, appointment);
}

// ------------------------------
// Read Payment APIs
// ------------------------------
async function getPayment({ paymentId, requester }) {
    assertObjectId(paymentId, "payment ID");
    const roles = requester?.roles || (requester?.role ? [requester.role] : []);
    if (!requester || !requester.userId || !roles.some(role => ["patient", "doctor", "admin"].includes(role))) {
        throw new PaymentServiceError("Invalid payment requester", 400);
    }

    let query = Payment.findById(paymentId);
    if (roles.includes("patient")) query = query.select("+checkoutUrl");

    const payment = await query;
    if (!payment) throw new PaymentServiceError("Payment not found", 404);
    if (roles.includes("admin")) return { payment };

    if (roles.includes("patient") && String(payment.patient) === String(requester.userId)) {
        return { payment };
    }

    if (roles.includes("doctor")) {
        const doctor = await Doctor.findOne({ user: requester.userId, isActive: true }).select("_id");
        if (doctor) {
            const appointment = await Appointment.findById(payment.appointment).select("doctor");
            if (appointment && String(appointment.doctor) === String(doctor._id)) return { payment };
        }
    }

    throw new PaymentServiceError("Payment not found", 404);
}

async function getPatientPayments({ patientId, filters = {} }) {
    assertObjectId(patientId, "patient ID");

    const page = Number(filters.page || 1);
    const limit = Number(filters.limit || 10);

    if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 50) {
        throw new PaymentServiceError("Invalid pagination values", 400);
    }

    const filter = { patient: patientId };
    if (filters.status) {
        const normalizedStatus = String(filters.status).trim().toLowerCase();
        if (!PAYMENT_STATUSES.has(normalizedStatus)) {
            throw new PaymentServiceError("Invalid payment status filter", 400);
        }
        filter.status = normalizedStatus;
    }
    if (filters.provider) filter.provider = normalizeProvider(filters.provider);

    if (filter.provider && !PAYMENT_PROVIDERS.has(filter.provider)) {
        throw new PaymentServiceError("Invalid payment provider filter", 400);
    }

    const skip = (page - 1) * limit;
    const [payments, total] = await Promise.all([
        Payment.find(filter)
            .select("+checkoutUrl")
            .sort({ createdAt: -1, _id: -1 })
            .skip(skip)
            .limit(limit),
        Payment.countDocuments(filter)
    ]);

    return {
        payments,
        pagination: {
            page,
            limit,
            total,
            pages: Math.ceil(total / limit)
        }
    };
}

// ------------------------------
// Retry a failed online payment
// ------------------------------
async function retryPayment({ paymentId, patientId, idempotencyKey }) {
    assertObjectId(paymentId, "payment ID");
    assertObjectId(patientId, "patient ID");
    const newKey = ensureValidIdempotencyKey(idempotencyKey, "New Idempotency-Key");

    const previousPayment = await Payment.findOne({
        _id: paymentId,
        patient: patientId
    });

    if (!previousPayment) throw new PaymentServiceError("Payment not found", 404);
    if (!ONLINE_PROVIDERS.has(previousPayment.provider)) {
        throw new PaymentServiceError("Cash payments cannot be retried online", 409);
    }
    assertProviderEnabled(previousPayment.provider);

    if (newKey === previousPayment.idempotencyKey) {
        throw new PaymentServiceError("Retry must use a new Idempotency-Key", 409);
    }

    // A repeated retry request with the same new key returns that retry attempt.
    const keyedPayment = await Payment.findOne({ idempotencyKey: newKey }).select("+checkoutUrl");
    if (keyedPayment) {
        checkSameCreateRequest(keyedPayment, {
            patientId,
            appointmentId: String(previousPayment.appointment),
            provider: previousPayment.provider
        });
        return formatPaymentResult(keyedPayment, true);
    }

    if (previousPayment.status === "pending" && previousPayment.checkoutStatus === "unknown") {
        throw new PaymentServiceError(
            "Previous checkout outcome is unknown; reconcile it before retrying",
            409,
            { paymentId: previousPayment._id.toString() }
        );
    }

    if (!["failed", "cancelled"].includes(previousPayment.status)) {
        throw new PaymentServiceError("Only failed or cancelled payments can be retried", 409);
    }

    const appointment = await Appointment.findOne({
        _id: previousPayment.appointment,
        patient: patientId,
        status: "pending_payment",
        holdExpiresAt: { $gt: new Date() }
    }).populate("patient", "name email phone");

    if (!appointment) {
        throw new PaymentServiceError(
            "Appointment is no longer available for retry",
            409
        );
    }

    return createOnlinePayment({
        patientId,
        appointmentId: String(previousPayment.appointment),
        provider: previousPayment.provider,
        idempotencyKey: newKey
    }, appointment);
}

// ------------------------------
// Cash collection
// ------------------------------
async function collectCashPayment({ paymentId, collector }) {
    assertObjectId(paymentId, "payment ID");

    const collectorRoles = collector?.roles || (collector?.role ? [collector.role] : []);
    if (!collector || !collector.userId || !collectorRoles.some(role => ["doctor", "admin"].includes(role))) {
        throw new PaymentServiceError("Invalid cash collector", 403);
    }

    const session = await mongoose.startSession();
    let payment;
    let reused = false;

    try {
        await session.withTransaction(async () => {
            payment = await Payment.findById(paymentId).session(session);
            if (!payment) throw new PaymentServiceError("Payment not found", 404);

            if (payment.provider !== "cash") {
                throw new PaymentServiceError("This is not a cash payment", 409);
            }

            const appointment = await Appointment.findById(payment.appointment).session(session);
            if (!appointment || !FINAL_APPOINTMENT_STATUSES.includes(appointment.status)) {
                throw new PaymentServiceError(
                    "Cash cannot be collected for a cancelled or unconfirmed appointment",
                    409
                );
            }

            if (!(collector.roles || [collector.role]).includes("admin") && (collector.roles || [collector.role]).includes("doctor")) {
                const doctor = await Doctor.findOne({ user: collector.userId, isActive: true }).session(session);
                if (!doctor || String(doctor._id) !== String(appointment.doctor)) {
                    throw new PaymentServiceError("Payment not found", 404);
                }
            }

            if (payment.status === "succeeded") {
                reused = true;
                return;
            }

            if (payment.status !== "pending") {
                throw new PaymentServiceError("Cash payment is not collectible", 409);
            }

            const updated = await Payment.findOneAndUpdate(
                {
                    _id: paymentId,
                    provider: "cash",
                    status: "pending"
                },
                {
                    $set: {
                        status: "succeeded",
                        paidAt: new Date(),
                        collectedBy: collector.userId,
                        cashCollectedAt: new Date()
                    }
                },
                { returnDocument: "after", session, runValidators: true }
            );

            if (!updated) {
                throw new PaymentServiceError("Cash payment was already collected", 409);
            }

            payment = updated;
        });
    } finally {
        await session.endSession();
    }

    return { payment, reused };
}

// ------------------------------
// Refund
// ------------------------------
async function refundPayment({ paymentId, adminId, reason, idempotencyKey }) {
    assertObjectId(paymentId, "payment ID");
    assertObjectId(adminId, "admin ID");
    const refundKey = ensureValidIdempotencyKey(idempotencyKey, "Refund Idempotency-Key");

    // Search the full refund-attempt history. Keeping old keys prevents an old
    // client retry from accidentally issuing a second refund after a newer attempt.
    let priorByKey = await Payment.findOne({ "refundAttempts.idempotencyKey": refundKey });
    if (!priorByKey) {
        // Backward compatibility for records created before refundAttempts existed.
        priorByKey = await Payment.findOne({ refundIdempotencyKey: refundKey });
    }

    if (priorByKey) {
        if (String(priorByKey._id) !== String(paymentId)) {
            throw new PaymentServiceError(
                "Refund Idempotency-Key was used for another payment",
                409
            );
        }

        const priorAttempt = priorByKey.refundAttempts?.find(
            attempt => attempt.idempotencyKey === refundKey
        );

        return formatPaymentResult(priorByKey, true, {
            processing: priorAttempt
                ? ["pending", "unknown"].includes(priorAttempt.status)
                : priorByKey.status === "refund_pending",
            manual: priorAttempt
                ? priorAttempt.method === "manual_cash"
                : priorByKey.provider === "cash",
            refundAttemptStatus: priorAttempt?.status || priorByKey.refundStatus
        });
    }

    const payment = await Payment.findById(paymentId);
    if (!payment) throw new PaymentServiceError("Payment not found", 404);
    if (payment.provider !== "cash") assertProviderEnabled(payment.provider);

    if (payment.status === "refund_pending") {
        throw new PaymentServiceError("A refund is already being processed", 409);
    }

    if (["refunded", "partially_refunded"].includes(payment.status)) {
        throw new PaymentServiceError("Payment has already been refunded", 409);
    }

    if (payment.status !== "succeeded") {
        throw new PaymentServiceError("Only successful payments can be refunded", 409);
    }

    const requestedAt = new Date();
    const attemptBase = {
        idempotencyKey: refundKey,
        requestedBy: adminId,
        requestedAt,
        reason: reason || ""
    };

    // Cash refunds are manually confirmed by an Admin after the money is
    // physically returned. They do not call an external payment provider.
    if (payment.provider === "cash") {
        try {
            const updatedCashRefund = await Payment.findOneAndUpdate(
                { _id: paymentId, provider: "cash", status: "succeeded" },
                {
                    $set: {
                        status: "refunded",
                        refundedAmount: payment.amount,
                        refundStatus: "succeeded",
                        reconciliationStatus: "resolved",
                        refundMethod: "manual_cash",
                        refundIdempotencyKey: refundKey,
                        refundReason: reason || "",
                        refundRequestedBy: adminId,
                        refundRequestedAt: requestedAt,
                        refundedAt: requestedAt
                    },
                    $push: {
                        refundAttempts: {
                            ...attemptBase,
                            status: "succeeded",
                            method: "manual_cash",
                            completedAt: requestedAt
                        }
                    }
                },
                { returnDocument: "after", runValidators: true }
            );

            if (!updatedCashRefund) {
                const racedAttempt = await Payment.findOne({
                    "refundAttempts.idempotencyKey": refundKey
                });
                if (racedAttempt && String(racedAttempt._id) === String(paymentId)) {
                    return formatPaymentResult(racedAttempt, true, {
                        processing: false,
                        manual: true,
                        refundAttemptStatus: "succeeded"
                    });
                }
                throw new PaymentServiceError("Cash refund state changed; reload the payment", 409);
            }

            return {
                payment: updatedCashRefund,
                reused: false,
                processing: false,
                manual: true,
                refundAttemptStatus: "succeeded"
            };
        } catch (error) {
            if (error.code === 11000) {
                const racedAttempt = await Payment.findOne({
                    "refundAttempts.idempotencyKey": refundKey
                });
                if (racedAttempt && String(racedAttempt._id) === String(paymentId)) {
                    return formatPaymentResult(racedAttempt, true, {
                        processing: false,
                        manual: true,
                        refundAttemptStatus: "succeeded"
                    });
                }
            }
            throw error;
        }
    }

    if (!ONLINE_PROVIDERS.has(payment.provider)) {
        throw new PaymentServiceError("Unsupported refund provider", 400);
    }

    if (!payment.providerTransactionId) {
        throw new PaymentServiceError(
            "Verified provider transaction ID is required before refund",
            409
        );
    }

    if (payment.provider === "kashier" && !payment.providerNativeOrderId) {
        throw new PaymentServiceError(
            "Kashier native order ID is missing; wait for a verified payment webhook before refunding",
            409
        );
    }

    let claimedPayment;
    try {
        claimedPayment = await Payment.findOneAndUpdate(
            { _id: paymentId, status: "succeeded" },
            {
                $set: {
                    status: "refund_pending",
                    refundStatus: "pending",
                    refundMethod: "provider",
                    refundIdempotencyKey: refundKey,
                    refundReason: reason || "",
                    refundRequestedBy: adminId,
                    refundRequestedAt: requestedAt,
                    refundFailureMessage: ""
                },
                $push: {
                    refundAttempts: {
                        ...attemptBase,
                        status: "pending",
                        method: "provider",
                        completedAt: null
                    }
                }
            },
            { returnDocument: "after", runValidators: true }
        );
    } catch (error) {
        if (error.code === 11000) {
            const racedAttempt = await Payment.findOne({
                "refundAttempts.idempotencyKey": refundKey
            });
            if (racedAttempt && String(racedAttempt._id) === String(paymentId)) {
                return formatPaymentResult(racedAttempt, true, {
                    processing: true,
                    manual: false,
                    refundAttemptStatus: "pending"
                });
            }
        }
        throw error;
    }

    if (!claimedPayment) {
        const racedAttempt = await Payment.findOne({
            "refundAttempts.idempotencyKey": refundKey
        });
        if (racedAttempt && String(racedAttempt._id) === String(paymentId)) {
            const attempt = racedAttempt.refundAttempts?.find(
                item => item.idempotencyKey === refundKey
            );
            return formatPaymentResult(racedAttempt, true, {
                processing: attempt ? ["pending", "unknown"].includes(attempt.status) : true,
                manual: false,
                refundAttemptStatus: attempt?.status || racedAttempt.refundStatus
            });
        }
        throw new PaymentServiceError("Payment state changed before refund could start", 409);
    }

    const attemptQuery = {
        _id: paymentId,
        status: "refund_pending",
        "refundAttempts.idempotencyKey": refundKey
    };

    let providerResult;
    try {
        if (payment.provider === "paymob") {
            providerResult = await paymobProvider.refundPayment({
                transactionId: payment.providerTransactionId,
                amountCents: Math.round(payment.amount * 100)
            });
        } else {
            providerResult = await kashierProvider.refundPayment({
                orderId: payment.providerNativeOrderId,
                transactionId: payment.providerTransactionId,
                reason
            });
        }
    } catch (error) {
        if (error.outcomeUnknown) {
            await Payment.updateOne(
                attemptQuery,
                {
                    $set: {
                        refundStatus: "unknown",
                        refundFailureMessage: "Provider refund outcome is unknown",
                        "refundAttempts.$.status": "unknown",
                        "refundAttempts.$.failureMessage": "Provider refund outcome is unknown"
                    }
                }
            );

            throw new PaymentServiceError(
                "Refund outcome is unknown; reconcile with the provider before retrying",
                503,
                { paymentId: String(paymentId) }
            );
        }

        await Payment.updateOne(
            attemptQuery,
            {
                $set: {
                    status: "succeeded",
                    refundStatus: "failed",
                    refundFailureMessage: "Provider rejected the refund request",
                    "refundAttempts.$.status": "failed",
                    "refundAttempts.$.failureMessage": "Provider rejected the refund request",
                    "refundAttempts.$.completedAt": new Date()
                }
            }
        );

        throw new PaymentServiceError("Provider could not process the refund", 502);
    }

    if (providerResult.status === "succeeded") {
        const completedAt = new Date();
        const refundedPayment = await Payment.findOneAndUpdate(
            attemptQuery,
            {
                $set: {
                    status: "refunded",
                    refundedAmount: payment.amount,
                    refundStatus: "succeeded",
                    providerRefundTransactionId: providerResult.providerRefundTransactionId || null,
                    refundedAt: completedAt,
                    reconciliationStatus: "resolved",
                    "refundAttempts.$.status": "succeeded",
                    "refundAttempts.$.providerRefundTransactionId": providerResult.providerRefundTransactionId || null,
                    "refundAttempts.$.completedAt": completedAt
                }
            },
            { returnDocument: "after", runValidators: true }
        );

        if (refundedPayment) {
            return {
                payment: refundedPayment,
                reused: false,
                processing: false,
                manual: false,
                refundAttemptStatus: "succeeded"
            };
        }

        const latestPayment = await Payment.findById(paymentId);
        if (latestPayment && ["refunded", "partially_refunded"].includes(latestPayment.status)) {
            return {
                payment: latestPayment,
                reused: true,
                processing: false,
                manual: false,
                refundAttemptStatus: "succeeded"
            };
        }

        throw new PaymentServiceError("Refund result needs reconciliation", 503, {
            paymentId: String(paymentId)
        });
    }

    if (providerResult.status === "pending") {
        const pendingPayment = await Payment.findOneAndUpdate(
            attemptQuery,
            {
                $set: {
                    refundStatus: "pending",
                    "refundAttempts.$.status": "pending",
                    "refundAttempts.$.providerRefundTransactionId": providerResult.providerRefundTransactionId || null
                }
            },
            { returnDocument: "after", runValidators: true }
        );

        if (!pendingPayment) {
            const latestPayment = await Payment.findById(paymentId);
            if (!latestPayment) throw new PaymentServiceError("Payment not found", 404);
            return {
                payment: latestPayment,
                reused: true,
                processing: latestPayment.status === "refund_pending",
                manual: false,
                refundAttemptStatus: latestPayment.refundStatus
            };
        }

        return {
            payment: pendingPayment,
            reused: false,
            processing: true,
            manual: false,
            refundAttemptStatus: "pending"
        };
    }

    await Payment.updateOne(
        attemptQuery,
        {
            $set: {
                status: "succeeded",
                refundStatus: "failed",
                refundFailureMessage: "Provider reported refund failure",
                "refundAttempts.$.status": "failed",
                "refundAttempts.$.failureMessage": "Provider reported refund failure",
                "refundAttempts.$.completedAt": new Date()
            }
        }
    );

    throw new PaymentServiceError("Provider reported that the refund failed", 502);
}

// ------------------------------
// Webhook normalization + processing
// ------------------------------
// ------------------------------
// Durable payment webhook inbox
// ------------------------------
async function handleWebhook({ provider, body, query, headers }) {
    const normalizedProvider = normalizeProvider(provider);
    if (!ONLINE_PROVIDERS.has(normalizedProvider)) {
        throw new PaymentServiceError("Unsupported webhook provider", 400);
    }

    let verifiedEvent;
    try {
        verifiedEvent = normalizedProvider === "paymob"
            ? paymobProvider.verifyWebhook({ body, query })
            : kashierProvider.verifyWebhook({ body, headers });
    } catch (error) {
        throw new PaymentServiceError(
            error.message || "Webhook verification failed",
            error.statusCode || 401
        );
    }

    const eventId = normalizedProvider === "paymob"
        ? verifiedEvent.eventId
        : `kashier:${verifiedEvent.transactionId}:${verifiedEvent.status}`;

    if (typeof eventId !== "string" || !eventId) {
        throw new PaymentServiceError("Webhook event could not be identified", 400);
    }

    // Paymob's verifier exposes the original signed object for diagnostics; do not
    // persist it because it may contain payment-source metadata not needed by us.
    const { raw, ...safeEvent } = verifiedEvent;

    try {
        const writeResult = await PaymentWebhookEvent.updateOne(
            { provider: normalizedProvider, eventId },
            {
                $setOnInsert: {
                    provider: normalizedProvider,
                    eventId,
                    event: safeEvent,
                    status: "pending",
                    nextAttemptAt: new Date(),
                    maxAttempts: 10
                }
            },
            { upsert: true, runValidators: true }
        );

        return {
            accepted: true,
            duplicate: (writeResult.upsertedCount || 0) === 0,
            eventId
        };
    } catch (error) {
        if (error.code === 11000) {
            return { accepted: true, duplicate: true, eventId };
        }
        throw error;
    }
}

async function recoverStaleWebhookEvents() {
    const now = new Date();
    const staleBefore = new Date(now.getTime() - 5 * 60 * 1000);
    const retryable = await PaymentWebhookEvent.updateMany(
        {
            status: "processing",
            processingAt: { $lte: staleBefore },
            $expr: {
                $lt: [
                    { $ifNull: ["$attempts", 0] },
                    { $ifNull: ["$maxAttempts", 10] }
                ]
            }
        },
        {
            $set: {
                status: "pending",
                processingAt: null,
                nextAttemptAt: now,
                lastError: "Webhook worker lease expired; event was returned to the queue"
            }
        }
    );
    const exhausted = await PaymentWebhookEvent.updateMany(
        {
            status: "processing",
            processingAt: { $lte: staleBefore },
            $expr: {
                $gte: [
                    { $ifNull: ["$attempts", 0] },
                    { $ifNull: ["$maxAttempts", 10] }
                ]
            }
        },
        {
            $set: {
                status: "failed",
                processingAt: null,
                nextAttemptAt: null,
                lastError: "Webhook worker lease expired after the maximum attempts"
            }
        }
    );

    return {
        requeued: retryable.modifiedCount ?? retryable.nModified ?? 0,
        exhausted: exhausted.modifiedCount ?? exhausted.nModified ?? 0
    };
}


async function processNextWebhookEvent() {
    const now = new Date();
    const webhookEvent = await PaymentWebhookEvent.findOneAndUpdate(
        {
            status: "pending",
            nextAttemptAt: { $lte: now },
            $expr: {
                $lt: [
                    { $ifNull: ["$attempts", 0] },
                    { $ifNull: ["$maxAttempts", 10] }
                ]
            }
        },
        {
            $set: { status: "processing", processingAt: now },
            $inc: { attempts: 1 }
        },
        {
            returnDocument: "after",
            sort: { nextAttemptAt: 1, createdAt: 1 },
            runValidators: true
        }
    );

    if (!webhookEvent) return false;

    try {
        let normalizedEvent = webhookEvent.event;

        // Kashier's webhook's top-level event label is not signed. Reconcile the
        // signed transaction identifiers against Kashier's authenticated API here,
        // in the worker, after the endpoint has durably acknowledged the event.
        if (webhookEvent.provider === "kashier") {
            normalizedEvent = await kashierProvider.reconcileWebhook(normalizedEvent);
        }

        await processVerifiedWebhookEvent({
            provider: webhookEvent.provider,
            event: normalizedEvent
        });

        await PaymentWebhookEvent.updateOne(
            { _id: webhookEvent._id, status: "processing" },
            {
                $set: {
                    status: "processed",
                    processingAt: null,
                    nextAttemptAt: null,
                    processedAt: new Date(),
                    lastError: null
                }
            }
        );
    } catch (error) {
        const attempt = Number(webhookEvent.attempts || 1);
        const maximumAttempts = Number(webhookEvent.maxAttempts || 10);
        const canRetry = isRetryableWebhookProcessingError(error) && attempt < maximumAttempts;
        const delay = canRetry ? getWebhookRetryDelayMs(attempt) : null;

        await PaymentWebhookEvent.updateOne(
            { _id: webhookEvent._id, status: "processing" },
            {
                $set: {
                    status: canRetry ? "pending" : "failed",
                    processingAt: null,
                    nextAttemptAt: canRetry ? new Date(Date.now() + delay) : null,
                    lastError: String(error.message || "Webhook processing failed").slice(0, 1000)
                }
            }
        );

        console.error("[Payment Webhook Worker] Event processing failed:", {
            provider: webhookEvent.provider,
            eventId: webhookEvent.eventId,
            attempt,
            retryScheduled: canRetry,
            error: error.message
        });
    }

    return true;
}

// ------------------------------
// Verified payment webhook state machine
// ------------------------------
async function processVerifiedWebhookEvent({ provider, event }) {
    const normalizedProvider = normalizeProvider(provider);
    if (!ONLINE_PROVIDERS.has(normalizedProvider)) {
        throw new PaymentServiceError("Unsupported webhook provider", 400);
    }
    let paymentQuery;
    if (normalizedProvider === "paymob") {
        paymentQuery = {
            provider: "paymob",
            providerOrderId: event.orderId
        };
    } else {
        paymentQuery = {
            provider: "kashier",
            providerOrderId: event.merchantOrderId
        };
    }

    const session = await mongoose.startSession();
    let result = { duplicate: false, processed: false };

    try {
        await session.withTransaction(async () => {
            const payment = await Payment.findOne(paymentQuery).session(session);
            if (!payment) {
                throw new PaymentServiceError("Payment matching this webhook was not found", 404);
            }

            if (payment.processedWebhookEventIds?.includes(event.eventId)) {
                result = { duplicate: true, processed: true };
                return;
            }

            // Paymob reports amount in minor units. Kashier's authenticated
            // order-reconciliation endpoint reports transaction amounts in major units.
            const expectedAmount = Number(payment.amount.toFixed(2));
            const expectedAmountCents = Math.round(payment.amount * 100);
            const isRefundEvent = normalizedProvider === "paymob"
                ? event.isRefunded
                : event.isRefundEvent === true;
            const isKashierPaymentEvent = normalizedProvider === "kashier"
                ? event.isPaymentEvent === true
                : true;

            let amountMatches = false;
            if (normalizedProvider === "paymob" && isRefundEvent) {
                // Paymob may report the amount for the refund action itself.
                // Accept a positive signed amount up to the original payment,
                // but do not use it to infer the cumulative refunded total.
                amountMatches = Number.isSafeInteger(event.amountCents) &&
                    event.amountCents > 0 &&
                    event.amountCents <= expectedAmountCents;
            } else if (normalizedProvider === "paymob") {
                amountMatches = event.amountCents === expectedAmountCents;
            } else if (isRefundEvent) {
                // A Kashier partial refund is smaller than the original payment.
                amountMatches = Number.isFinite(event.amount) &&
                    event.amount > 0 &&
                    event.amount <= expectedAmount + 0.005;
            } else if (isKashierPaymentEvent) {
                amountMatches = Math.abs(Number(event.amount) - expectedAmount) < 0.005;
            } else {
                // Non-payment operations (e.g. authorize/void) are recorded but
                // do not confirm/fail a MediBook payment.
                amountMatches = Number.isFinite(event.amount) && event.amount > 0;
            }

            if (!amountMatches || event.currency !== payment.currency) {
                throw new PaymentServiceError(
                    "Webhook amount or currency does not match the local payment",
                    409
                );
            }

            const now = new Date();
            const update = { $addToSet: { processedWebhookEventIds: event.eventId } };
            const updateOptions = { returnDocument: "after", session, runValidators: true };

            const hasOpenRefundAttempt = payment.refundAttempts?.some(
                attempt => ["pending", "unknown"].includes(attempt.status)
            );

            if (isRefundEvent && hasOpenRefundAttempt) {
                // Kashier's transaction operation/status comes from its signed
                // webhook plus authenticated order reconciliation. Paymob's
                // signed callback tells us is_refunded, but does not sign the
                // cumulative refunded_amount_cents field. Do not claim that a
                // Paymob refund is fully/partially complete from that callback.
                const refundAttemptStatus = normalizedProvider === "paymob"
                    ? "unknown"
                    : event.status === "SUCCESS"
                        ? "succeeded"
                        : event.status === "FAILURE"
                            ? "failed"
                            : "pending";

                update.$set = {
                    ...(update.$set || {}),
                    "refundAttempts.$[attempt].status": refundAttemptStatus,
                    ...(refundAttemptStatus === "pending" || refundAttemptStatus === "unknown"
                        ? {}
                        : { "refundAttempts.$[attempt].completedAt": now })
                };
                updateOptions.arrayFilters = [
                    { "attempt.status": { $in: ["pending", "unknown"] } }
                ];
            }

            if (normalizedProvider === "kashier" && event.providerNativeOrderId) {
                update.$set = {
                    ...(update.$set || {}),
                    providerNativeOrderId: event.providerNativeOrderId
                };
            }

            if (isRefundEvent) {
                if (normalizedProvider === "paymob") {
                    // `is_refunded` is HMAC-signed, but the cumulative
                    // `refunded_amount_cents` field is not in Paymob's documented
                    // HMAC field list. `amount_cents` is not a safe substitute
                    // for the cumulative refund total. Keep the payment state
                    // unchanged and require authenticated reconciliation before
                    // declaring a full or partial refund.
                    if (!['refunded', 'partially_refunded'].includes(payment.status)) {
                        update.$set = {
                            ...(update.$set || {}),
                            refundStatus: "unknown",
                            reconciliationStatus: "under_review",
                            reconciliationNote: "Paymob reported a refund state; verify the cumulative refunded amount with an authenticated transaction inquiry before finalizing."
                        };
                    }
                } else if (event.status === "SUCCESS") {
                    const refundedSoFar = event.totalRefundedAmount;
                    if (!Number.isFinite(refundedSoFar) || refundedSoFar <= 0 || refundedSoFar > expectedAmount + 0.005 || (Number.isFinite(payment.refundedAmount) && refundedSoFar < payment.refundedAmount - 0.005)) {
                        update.$set = {
                            ...(update.$set || {}),
                            refundStatus: "unknown",
                            reconciliationStatus: "under_review",
                            reconciliationNote: "Kashier confirmed a refund operation but did not provide a verifiable cumulative refunded amount. Reconcile before updating confirmed revenue."
                        };
                    } else {
                        const fullAmount = refundedSoFar >= expectedAmount - 0.005;
                        update.$set = {
                            ...(update.$set || {}),
                            status: fullAmount ? "refunded" : "partially_refunded",
                            refundedAmount: Number(refundedSoFar.toFixed(2)),
                            refundStatus: fullAmount ? "succeeded" : "partially_refunded",
                            providerRefundTransactionId: event.transactionId,
                            ...(fullAmount
                                ? { refundedAt: now, reconciliationStatus: "resolved" }
                                : { reconciliationStatus: "under_review" })
                        };
                    }
                } else if (event.status === "FAILURE") {
                    if (!['refunded', 'partially_refunded'].includes(payment.status)) {
                        update.$set = {
                            ...(update.$set || {}),
                            status: "succeeded",
                            refundStatus: "failed",
                            refundFailureMessage: "Provider webhook reported refund failure"
                        };
                    }
                } else {
                    if (!['refunded', 'partially_refunded'].includes(payment.status)) {
                        update.$set = {
                            ...(update.$set || {}),
                            status: "refund_pending",
                            refundStatus: "pending"
                        };
                    }
                }
            } else if (normalizedProvider === "paymob" && event.isVoided) {
                // A signed void callback must never be treated as a successful payment.
                // If the payment was still unpaid, close this attempt. If it had
                // already been captured, require reconciliation rather than silently
                // rewriting a successful payment to cancelled.
                if (payment.status === "pending") {
                    update.$set = {
                        ...(update.$set || {}),
                        status: "cancelled",
                        checkoutStatus: "failed"
                    };
                } else if (payment.status === "succeeded") {
                    update.$set = {
                        ...(update.$set || {}),
                        reconciliationStatus: "under_review",
                        reconciliationNote: "Paymob reported a void action after the local payment was marked successful; reconcile the provider transaction before changing the payment state."
                    };
                }
            } else if (
                normalizedProvider === "paymob"
                    ? event.success === true
                    : event.isPaymentEvent === true && event.status === "SUCCESS"
            ) {
                if (["refunded", "partially_refunded"].includes(payment.status)) {
                    // A late payment callback must not roll a refunded state backwards.
                } else if (payment.status === "refund_pending") {
                    // A delayed payment-success webhook must not overwrite a refund transition.
                } else if (payment.status === "succeeded") {
                    if (payment.providerTransactionId !== event.transactionId) {
                        update.$set = {
                            ...(update.$set || {}),
                            reconciliationStatus: "under_review",
                            reconciliationNote: "A second successful provider transaction was received for the same Payment"
                        };
                    }
                } else {
                    const appointment = await Appointment.findById(payment.appointment).session(session);
                    let appointmentConfirmed = false;

                    if (appointment && appointment.status === "pending_payment" && appointment.holdExpiresAt > now) {
                        const updatedAppointment = await Appointment.findOneAndUpdate(
                            {
                                _id: appointment._id,
                                status: "pending_payment",
                                holdExpiresAt: { $gt: now }
                            },
                            {
                                $set: {
                                    status: "confirmed",
                                    holdExpiresAt: null
                                }
                            },
                            { returnDocument: "after", session, runValidators: true }
                        );
                        appointmentConfirmed = Boolean(updatedAppointment);
                    }

                    update.$set = {
                        ...(update.$set || {}),
                        status: "succeeded",
                        providerTransactionId: event.transactionId,
                        paidAt: now,
                        ...(appointmentConfirmed
                            ? { reconciliationStatus: "not_required" }
                            : {
                                reconciliationStatus: "refund_required",
                                refundStatus: "required",
                                reconciliationNote: "Payment succeeded after the appointment was no longer confirmable"
                            })
                    };
                }
            } else if (
                normalizedProvider === "paymob"
                    ? event.failed === true
                    : event.isPaymentEvent === true && event.status === "FAILURE"
            ) {
                // Never let a late failure notification downgrade an already captured payment
                // or an in-progress refund. Only an unpaid Payment can become failed.
                if (payment.status === "pending") {
                    update.$set = {
                        ...(update.$set || {}),
                        status: "failed",
                        checkoutStatus: "failed"
                    };
                }
            } else {
                // Pending/unknown provider updates are recorded for replay safety but do not
                // confirm or fail the appointment/payment.
            }

            const updatedPayment = await Payment.findOneAndUpdate(
                {
                    _id: payment._id,
                    processedWebhookEventIds: { $ne: event.eventId }
                },
                update,
                updateOptions
            );

            if (!updatedPayment) {
                result = { duplicate: true, processed: true };
                return;
            }

            result = {
                duplicate: false,
                processed: true,
                paymentId: String(updatedPayment._id),
                status: updatedPayment.status
            };
        });
    } finally {
        await session.endSession();
    }

    // Create appointment notifications after successful online payment.
    try {
        const successfulPaymentEvent = normalizedProvider === "paymob"
            ? event.success === true
            : event.isPaymentEvent === true && event.status === "SUCCESS";

        if (successfulPaymentEvent) {
            const settledPayment = await Payment.findOne(paymentQuery)
                .select("appointment");

            if (settledPayment) {
                await notifyAppointmentConfirmedSafely(
                    settledPayment.appointment
                );
            }
        }
    } catch (notificationLookupError) {
        console.error(
            "[Payment Service] Could not queue confirmation notifications:",
            notificationLookupError
        );
    }

    return result;
}

module.exports = {
    createPayment,
    createCheckout,
    getPayment,
    getPatientPayments,
    retryPayment,
    refundPayment,
    collectCashPayment,
    handleWebhook,
    recoverStaleWebhookEvents,
    processNextWebhookEvent,
    PaymentServiceError
};

const mongoose = require("mongoose");
const paymentService = require("../services/payment/paymentService");
const { hasRole, getUserRoles } = require("../utils/userRoles");

const allowedCreateFields = new Set(["appointmentId", "provider"]);
const allowedRefundFields = new Set(["reason"]);
const allowedProviders = new Set(["paymob", "kashier", "cash"]);
const allowedOnlineProviders = new Set(["paymob", "kashier"]);
const allowedPaymentStatuses = new Set([
    "pending",
    "succeeded",
    "failed",
    "cancelled",
    "refund_pending",
    "partially_refunded",
    "refunded"
]);

function isPlainObject(value) {
    return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function hasUnknownFields(body, allowedFields) {
    return Object.keys(body).some(field => !allowedFields.has(field));
}

function getIdempotencyKey(req) {
    const value = req.get("Idempotency-Key");
    if (typeof value !== "string" || !value.trim() || value.trim().length > 200) {
        return null;
    }
    return value.trim();
}

function requireRole(req, res, roles) {
    if (!req.user || !req.user._id) {
        res.status(401).json({ success: false, message: "Authentication required." });
        return false;
    }

    if (!roles.some(role => hasRole(req.user, role))) {
        res.status(403).json({ success: false, message: "You are not allowed to perform this operation." });
        return false;
    }

    return true;
}

function validatePaymentId(req, res) {
    const paymentId = req.params.id;
    if (!mongoose.isValidObjectId(paymentId)) {
        res.status(400).json({ success: false, message: "Invalid payment ID." });
        return null;
    }
    return paymentId;
}

function isEmptyBody(body) {
    return body === undefined || body === null || (isPlainObject(body) && Object.keys(body).length === 0);
}

function serializePayment(payment, options = {}) {
    if (!payment) return null;

    const appointmentId = payment.appointment?._id || payment.appointment;
    const serialized = {
        paymentId: String(payment._id || payment.id),
        appointmentId: appointmentId ? String(appointmentId) : null,
        amount: payment.amount,
        refundedAmount: payment.refundedAmount,
        currency: payment.currency,
        provider: payment.provider,
        status: payment.status,
        checkoutStatus: payment.checkoutStatus,
        refundStatus: payment.refundStatus,
        paidAt: payment.paidAt || null,
        refundedAt: payment.refundedAt || null,
        cashCollectedAt: payment.cashCollectedAt || null,
        reconciliationStatus: payment.reconciliationStatus,
        createdAt: payment.createdAt,
        updatedAt: payment.updatedAt
    };

    if (
        options.includeCheckoutUrl &&
        payment.provider !== "cash" &&
        payment.status === "pending" &&
        payment.checkoutStatus === "created"
    ) {
        serialized.checkoutUrl = payment.checkoutUrl || null;
    }

    return serialized;
}

function sendControllerError(res, error, operation) {
    console.error(`[Payment Controller - ${operation}]`, error);

    if (error && error.code === 11000) {
        return res.status(409).json({
            success: false,
            message: "A conflicting payment record already exists."
        });
    }

    const isServiceError = Boolean(
        paymentService.PaymentServiceError &&
        error instanceof paymentService.PaymentServiceError
    );

    if (isServiceError) {
        const statusCode = Number.isInteger(error.statusCode) &&
            error.statusCode >= 400 && error.statusCode <= 599
            ? error.statusCode
            : 500;

        return res.status(statusCode).json({
            success: false,
            message: error.message,
            ...(error.details ? { details: error.details } : {})
        });
    }

    return res.status(500).json({
        success: false,
        message: "Internal server error."
    });
}

// POST /api/payments
async function createPayment(req, res) {
    try {
        if (!requireRole(req, res, ["patient"])) return;

        const body = req.body;
        if (!isPlainObject(body) || Object.keys(body).length === 0) {
            return res.status(400).json({
                success: false,
                message: "Request body is required."
            });
        }

        if (hasUnknownFields(body, allowedCreateFields)) {
            return res.status(400).json({
                success: false,
                message: "Request contains invalid fields."
            });
        }

        const { appointmentId, provider } = body;
        if (
            typeof appointmentId !== "string" || !appointmentId.trim() ||
            typeof provider !== "string" || !provider.trim()
        ) {
            return res.status(400).json({
                success: false,
                message: "appointmentId and provider are required."
            });
        }

        if (!mongoose.isValidObjectId(appointmentId.trim())) {
            return res.status(400).json({ success: false, message: "Invalid appointment ID." });
        }

        const normalizedProvider = provider.trim().toLowerCase();
        if (!allowedProviders.has(normalizedProvider)) {
            return res.status(400).json({ success: false, message: "Unsupported payment provider." });
        }

        const idempotencyKey = getIdempotencyKey(req);
        if (!idempotencyKey) {
            return res.status(400).json({
                success: false,
                message: "A valid Idempotency-Key is required."
            });
        }

        const result = await paymentService.createPayment({
            patientId: req.user._id,
            appointmentId: appointmentId.trim(),
            provider: normalizedProvider,
            idempotencyKey
        });

        if (!result || !result.payment) {
            throw new Error("Invalid createPayment Service response");
        }

        const statusCode = result.processing ? 202 : result.reused ? 200 : 201;
        res.set("Cache-Control", "no-store");

        return res.status(statusCode).json({
            success: true,
            data: {
                ...serializePayment(result.payment, { includeCheckoutUrl: true }),
                reused: Boolean(result.reused),
                processing: Boolean(result.processing)
            }
        });
    } catch (error) {
        return sendControllerError(res, error, "Create Payment");
    }
}

// GET /api/payments/:id
async function getPaymentById(req, res) {
    try {
        if (!requireRole(req, res, ["patient", "doctor", "admin"])) return;
        const paymentId = validatePaymentId(req, res);
        if (!paymentId) return;

        const result = await paymentService.getPayment({
            paymentId,
            requester: {
                userId: req.user._id,
                role: req.user.role,
                roles: getUserRoles(req.user)
            }
        });

        if (!result || !result.payment) throw new Error("Invalid getPayment Service response");

        res.set("Cache-Control", "no-store");
        return res.status(200).json({
            success: true,
            data: serializePayment(result.payment, {
                includeCheckoutUrl: hasRole(req.user, "patient") && String(result.payment.patient) === String(req.user._id)
            })
        });
    } catch (error) {
        return sendControllerError(res, error, "Get Payment");
    }
}

// GET /api/patient/payments
async function getPatientPayments(req, res) {
    try {
        if (!requireRole(req, res, ["patient"])) return;

        const allowedQueryFields = new Set(["page", "limit", "status", "provider"]);
        const query = req.query || {};
        if (hasUnknownFields(query, allowedQueryFields)) {
            return res.status(400).json({
                success: false,
                message: "Request contains invalid query parameters."
            });
        }

        const page = query.page === undefined ? 1 : Number(query.page);
        const limit = query.limit === undefined ? 10 : Number(query.limit);
        if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 50) {
            return res.status(400).json({
                success: false,
                message: "page must be positive and limit must be between 1 and 50."
            });
        }

        const status = query.status ? String(query.status).toLowerCase() : undefined;
        const provider = query.provider ? String(query.provider).toLowerCase() : undefined;
        if (status && !allowedPaymentStatuses.has(status)) {
            return res.status(400).json({ success: false, message: "Invalid payment status filter." });
        }
        if (provider && !allowedProviders.has(provider)) {
            return res.status(400).json({ success: false, message: "Invalid payment provider filter." });
        }

        const result = await paymentService.getPatientPayments({
            patientId: req.user._id,
            filters: { page, limit, status, provider }
        });

        if (!result || !Array.isArray(result.payments)) {
            throw new Error("Invalid getPatientPayments Service response");
        }

        res.set("Cache-Control", "no-store");
        return res.status(200).json({
            success: true,
            data: {
                payments: result.payments.map(payment =>
                    serializePayment(payment, { includeCheckoutUrl: true })
                ),
                pagination: result.pagination
            }
        });
    } catch (error) {
        return sendControllerError(res, error, "Get Patient Payments");
    }
}

// POST /api/payments/:id/retry
async function retryPayment(req, res) {
    try {
        if (!requireRole(req, res, ["patient"])) return;
        const paymentId = validatePaymentId(req, res);
        if (!paymentId) return;

        if (!isEmptyBody(req.body)) {
            return res.status(400).json({
                success: false,
                message: "Retry request does not accept a request body."
            });
        }

        const idempotencyKey = getIdempotencyKey(req);
        if (!idempotencyKey) {
            return res.status(400).json({
                success: false,
                message: "A new Idempotency-Key is required for each retry attempt."
            });
        }

        const result = await paymentService.retryPayment({
            paymentId,
            patientId: req.user._id,
            idempotencyKey
        });

        if (!result || !result.payment) throw new Error("Invalid retryPayment Service response");

        const statusCode = result.processing ? 202 : result.reused ? 200 : 201;
        res.set("Cache-Control", "no-store");
        return res.status(statusCode).json({
            success: true,
            data: {
                ...serializePayment(result.payment, { includeCheckoutUrl: true }),
                reused: Boolean(result.reused),
                processing: Boolean(result.processing)
            }
        });
    } catch (error) {
        return sendControllerError(res, error, "Retry Payment");
    }
}

// POST /api/payments/:id/refund
async function refundPayment(req, res) {
    try {
        if (!requireRole(req, res, ["admin"])) return;
        const paymentId = validatePaymentId(req, res);
        if (!paymentId) return;

        const body = req.body === undefined ? {} : req.body;
        if (!isPlainObject(body)) {
            return res.status(400).json({ success: false, message: "Request body must be an object." });
        }
        if (hasUnknownFields(body, allowedRefundFields)) {
            return res.status(400).json({ success: false, message: "Request contains invalid fields." });
        }

        let reason = null;
        if (body.reason !== undefined) {
            if (typeof body.reason !== "string" || body.reason.trim().length > 500) {
                return res.status(400).json({
                    success: false,
                    message: "Refund reason must be a string of at most 500 characters."
                });
            }
            reason = body.reason.trim() || null;
        }

        const idempotencyKey = getIdempotencyKey(req);
        if (!idempotencyKey) {
            return res.status(400).json({
                success: false,
                message: "A valid Idempotency-Key is required for refund requests."
            });
        }

        const result = await paymentService.refundPayment({
            paymentId,
            adminId: req.user._id,
            reason,
            idempotencyKey
        });

        if (!result || !result.payment) throw new Error("Invalid refundPayment Service response");

        return res.status(result.processing ? 202 : 200).json({
            success: true,
            data: {
                payment: serializePayment(result.payment),
                processing: Boolean(result.processing),
                manual: Boolean(result.manual),
                reused: Boolean(result.reused)
            }
        });
    } catch (error) {
        return sendControllerError(res, error, "Refund Payment");
    }
}

// PATCH /api/payments/:id/collect-cash
async function collectCashPayment(req, res) {
    try {
        if (!requireRole(req, res, ["doctor", "admin"])) return;
        const paymentId = validatePaymentId(req, res);
        if (!paymentId) return;

        if (!isEmptyBody(req.body)) {
            return res.status(400).json({
                success: false,
                message: "Cash collection request does not accept a request body."
            });
        }

        const result = await paymentService.collectCashPayment({
            paymentId,
            collector: {
                userId: req.user._id,
                role: req.user.role,
                roles: getUserRoles(req.user)
            }
        });

        if (!result || !result.payment) throw new Error("Invalid collectCashPayment Service response");

        return res.status(200).json({
            success: true,
            data: {
                payment: serializePayment(result.payment),
                reused: Boolean(result.reused)
            }
        });
    } catch (error) {
        return sendControllerError(res, error, "Collect Cash Payment");
    }
}

// POST /api/payments/webhook/:provider
// This endpoint is intentionally public to payment providers. The Service verifies each signature.
async function handlePaymentWebhook(req, res) {
    try {
        const provider = String(req.params.provider || "").trim().toLowerCase();
        if (!allowedOnlineProviders.has(provider)) {
            return res.status(400).json({ success: false, message: "Unsupported webhook provider." });
        }
        if (!isPlainObject(req.body)) {
            return res.status(400).json({ success: false, message: "Invalid webhook payload." });
        }

        await paymentService.handleWebhook({
            provider,
            body: req.body,
            query: req.query || {},
            headers: req.headers || {}
        });

        // Acknowledge promptly with an empty 200 response as Kashier documents.
        return res.status(200).end();
    } catch (error) {
        return sendControllerError(res, error, "Payment Webhook");
    }
}

module.exports = {
    createPayment,
    getPaymentById,
    getPatientPayments,
    retryPayment,
    refundPayment,
    collectCashPayment,
    handlePaymentWebhook
};

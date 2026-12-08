const crypto = require("node:crypto");
const { getJson, postJson, putJson } = require("../http");

function encodeMerchantRedirect(value) {
    if (typeof value !== "string" || !value.trim()) {
        throw new Error("Kashier merchant redirect URL is required");
    }

    let parsed;
    try {
        parsed = new URL(value);
    } catch {
        throw new Error("Kashier merchant redirect must be a valid absolute URL");
    }

    if (!['https:', 'http:'].includes(parsed.protocol)) {
        throw new Error("Kashier merchant redirect must use HTTP or HTTPS");
    }

    return encodeURIComponent(parsed.toString());
}

function safeHexEqual(received, expected) {
    if (
        typeof received !== "string" ||
        !/^[a-f0-9]+$/i.test(received) ||
        received.length !== expected.length
    ) {
        return false;
    }

    const receivedBuffer = Buffer.from(received, "hex");
    const expectedBuffer = Buffer.from(expected, "hex");

    return receivedBuffer.length === expectedBuffer.length &&
        crypto.timingSafeEqual(receivedBuffer, expectedBuffer);
}

function buildWebhookSignaturePayload(data) {
    if (!data || !Array.isArray(data.signatureKeys) || data.signatureKeys.length === 0) {
        throw new Error("Kashier webhook signatureKeys are missing");
    }

    const requiredSignedFields = [
        "amount",
        "currency",
        "kashierOrderId",
        "merchantOrderId",
        "status",
        "transactionId"
    ];

    const keys = [...data.signatureKeys].sort();
    const signedKeySet = new Set(keys);

    for (const requiredKey of requiredSignedFields) {
        if (!signedKeySet.has(requiredKey)) {
            throw new Error(`Kashier webhook signature does not cover required field: ${requiredKey}`);
        }
    }

    if (signedKeySet.size !== keys.length) {
        throw new Error("Kashier webhook signatureKeys contains duplicate fields");
    }

    return keys.map(key => {
        if (!Object.prototype.hasOwnProperty.call(data, key)) {
            throw new Error(`Kashier webhook is missing signed field: ${key}`);
        }

        const value = data[key];
        if (value === null || value === undefined || typeof value === "object") {
            throw new Error(`Kashier webhook contains an invalid signed field: ${key}`);
        }

        return `${key}=${encodeURIComponent(String(value))}`;
    }).join("&");
}

function verifyWebhook({ body, headers }) {
    const paymentApiKey = process.env.KASHIER_API_KEY;
    if (!paymentApiKey) {
        const error = new Error("KASHIER_API_KEY is not configured for webhook verification");
        error.statusCode = 503;
        throw error;
    }

    if (!body || !body.data || typeof body.data !== "object" || typeof body.event !== "string") {
        const error = new Error("Invalid Kashier webhook payload");
        error.statusCode = 400;
        throw error;
    }

    const receivedSignature =
        headers?.["x-kashier-signature"] ||
        headers?.["X-Kashier-Signature"];

    if (typeof receivedSignature !== "string") {
        const error = new Error("Kashier webhook signature is missing");
        error.statusCode = 401;
        throw error;
    }

    let signaturePayload;
    try {
        signaturePayload = buildWebhookSignaturePayload(body.data);
    } catch (error) {
        error.statusCode = 400;
        throw error;
    }

    const expectedSignature = crypto
        .createHmac("sha256", paymentApiKey)
        .update(signaturePayload, "utf8")
        .digest("hex");

    if (!safeHexEqual(receivedSignature, expectedSignature)) {
        const error = new Error("Kashier webhook signature verification failed");
        error.statusCode = 401;
        throw error;
    }

    const data = body.data;
    const amount = Number(data.amount);

    if (
        !data.merchantOrderId ||
        !data.transactionId ||
        !Number.isFinite(amount) ||
        typeof data.currency !== "string" ||
        typeof data.status !== "string"
    ) {
        const error = new Error("Kashier webhook is missing required transaction fields");
        error.statusCode = 400;
        throw error;
    }

    return {
        // The top-level `event` is not part of Kashier's documented HMAC input.
        // Keep it only for diagnostics; never use it to decide payment/refund state.
        untrustedEventHint: typeof body.event === "string" ? body.event : null,
        status: data.status.toUpperCase(),
        merchantOrderId: String(data.merchantOrderId),
        providerNativeOrderId: String(data.kashierOrderId),
        transactionId: String(data.transactionId),
        signedAmount: amount,
        currency: data.currency
    };
}

/**
 * The top-level webhook `event` is not included in signatureKeys.
 * Reconcile the signed merchantOrderId + transactionId against Kashier's
 * authenticated order-reconciliation API, then use its trusted operation,
 * amount and status to decide whether this is a pay/refund event.
 */
async function reconcileWebhook(webhookEvent) {
    const secretKey = process.env.KASHIER_SECRET_KEY;
    if (!secretKey) {
        const error = new Error("KASHIER_SECRET_KEY is required for webhook reconciliation");
        error.statusCode = 503;
        throw error;
    }

    const mode = (process.env.KASHIER_MODE || "test").trim().toLowerCase();
    if (!["test", "live"].includes(mode)) {
        const error = new Error("KASHIER_MODE must be either test or live");
        error.statusCode = 500;
        throw error;
    }

    const baseUrl = mode === "live"
        ? "https://api.kashier.io"
        : "https://test-api.kashier.io";

    const searchUrl =
        `${baseUrl}/v3/payment/orders?search=${encodeURIComponent(webhookEvent.merchantOrderId)}` +
        "&page=1&limit=20";

    const response = await getJson(searchUrl, {
        Authorization: secretKey
    }, 10000);

    const orders = Array.isArray(response.data) ? response.data : [];
    const order = orders.find(item =>
        String(item.merchantOrderId || "") === webhookEvent.merchantOrderId
    );

    if (!order) {
        const error = new Error("Kashier order is not available for reconciliation yet");
        error.statusCode = 503;
        throw error;
    }

    const transaction = Array.isArray(order.transactions)
        ? order.transactions.find(item =>
            String(item.transactionId || "") === webhookEvent.transactionId
        )
        : null;

    if (!transaction) {
        const error = new Error("Kashier transaction is not available for reconciliation yet");
        error.statusCode = 503;
        throw error;
    }

    const operation = String(transaction.operation || "").toLowerCase();
    const status = String(transaction.status || "").toUpperCase();
    const amount = Number(transaction.amount);
    const currency = transaction.currency;

    if (
        !operation ||
        !["SUCCESS", "FAILURE", "PENDING"].includes(status) ||
        !Number.isFinite(amount) || amount <= 0 ||
        typeof currency !== "string" ||
        currency !== webhookEvent.currency ||
        (transaction.amount !== undefined && !Number.isFinite(amount))
    ) {
        const error = new Error("Kashier reconciliation returned incomplete transaction data");
        error.statusCode = 503;
        throw error;
    }

    // The signed webhook amount and the authenticated reconciliation amount
    // should use the same value or a minor-unit representation (x100).
    const webhookAmount = webhookEvent.signedAmount;
    const webhookAmountMatches =
        Math.abs(webhookAmount - amount) < 0.005 ||
        Math.abs(webhookAmount / 100 - amount) < 0.005;

    if (!webhookAmountMatches) {
        const error = new Error("Kashier webhook amount does not match its reconciled transaction");
        error.statusCode = 409;
        throw error;
    }

    const nativeOrderId = String(order.orderId || webhookEvent.providerNativeOrderId);
    if (
        webhookEvent.providerNativeOrderId &&
        nativeOrderId !== webhookEvent.providerNativeOrderId
    ) {
        const error = new Error("Kashier order ID does not match the reconciled order");
        error.statusCode = 409;
        throw error;
    }

    const isPaymentEvent = operation === "pay" || operation === "capture";
    const isRefundEvent = operation === "refund" || operation === "partial_refund";

    return {
        eventId: `kashier:${webhookEvent.transactionId}:${status}`,
        operation,
        status,
        merchantOrderId: webhookEvent.merchantOrderId,
        providerNativeOrderId: nativeOrderId,
        transactionId: webhookEvent.transactionId,
        amount,
        currency,
        totalRefundedAmount: order.totalRefundedAmount === undefined || order.totalRefundedAmount === null || !Number.isFinite(Number(order.totalRefundedAmount))
            ? null
            : Number(order.totalRefundedAmount),
        isPaymentEvent,
        isRefundEvent,
        success: isPaymentEvent && status === "SUCCESS",
        failed: isPaymentEvent && status === "FAILURE"
    };
}

async function createCheckout(checkoutData) {
    const secretKey = process.env.KASHIER_SECRET_KEY;
    const apiKey = process.env.KASHIER_API_KEY;
    const merchantId = process.env.KASHIER_MERCHANT_ID;
    const merchantRedirect = process.env.KASHIER_MERCHANT_REDIRECT;

    if (!secretKey || !apiKey || !merchantId) {
        throw new Error("Kashier credentials are missing");
    }
    if (!merchantRedirect) {
        throw new Error("Kashier merchant redirect URL is missing");
    }

    const amount = Number(checkoutData.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
        throw new Error("Invalid payment amount");
    }

    const customer = checkoutData.customer;
    if (
        !customer ||
        typeof customer.email !== "string" ||
        !customer.email.trim() ||
        !checkoutData.patientId
    ) {
        throw new Error("Customer email and patient reference are required for Kashier");
    }

    const mode = (process.env.KASHIER_MODE || "test").trim().toLowerCase();
    if (!["test", "live"].includes(mode)) {
        throw new Error("KASHIER_MODE must be either test or live");
    }

    const baseUrl = mode === "live"
        ? "https://api.kashier.io"
        : "https://test-api.kashier.io";

    const order = `MBPAY-${checkoutData.paymentId}`;
    const expireAt = checkoutData.holdExpiresAt
        ? new Date(checkoutData.holdExpiresAt)
        : new Date(Date.now() + 15 * 60 * 1000);

    if (!Number.isFinite(expireAt.getTime()) || expireAt <= new Date()) {
        throw new Error("Appointment payment hold is invalid or has expired");
    }

    const payload = {
        expireAt: expireAt.toISOString(),
        maxFailureAttempts: 3,
        paymentType: "credit",
        amount: amount.toFixed(2),
        currency: checkoutData.currency,
        order,
        merchantId,
        merchantRedirect: encodeMerchantRedirect(merchantRedirect),
        display: "ar",
        type: "one-time",
        allowedMethods: "card,wallet",
        customer: {
            email: customer.email.trim(),
            reference: String(checkoutData.patientId)
        },
        metaData: {
            medibookPaymentId: checkoutData.paymentId
        }
    };

    if (process.env.PAYMENT_WEBHOOK_URL) {
        payload.serverWebhook = process.env.PAYMENT_WEBHOOK_URL;
    }

    const response = await postJson(
        `${baseUrl}/v3/payment/sessions`,
        {
            Authorization: secretKey,
            "api-key": apiKey
        },
        payload
    );

    if (!response.sessionUrl || !response._id) {
        const error = new Error("Kashier returned an incomplete response");
        error.outcomeUnknown = true;
        throw error;
    }

    return {
        // This is our merchant order reference. Kashier's native order ID arrives in webhook.
        providerOrderId: order,
        providerSessionId: String(response._id),
        checkoutUrl: response.sessionUrl
    };
}

async function refundPayment({ orderId, transactionId, reason }) {
    const secretKey = process.env.KASHIER_SECRET_KEY;
    if (!secretKey) throw new Error("KASHIER_SECRET_KEY is not configured");
    if (!orderId || !transactionId) {
        throw new Error("Kashier native order ID and transaction ID are required for refund");
    }

    const mode = (process.env.KASHIER_MODE || "test").trim().toLowerCase();
    if (!["test", "live"].includes(mode)) {
        throw new Error("KASHIER_MODE must be either test or live");
    }

    const baseUrl = mode === "live"
        ? "https://fep.kashier.io"
        : "https://test-fep.kashier.io";

    const response = await putJson(
        `${baseUrl}/v3/orders/${encodeURIComponent(orderId)}`,
        { Authorization: secretKey },
        {
            apiOperation: "REFUND",
            ...(reason ? { reason } : {}),
            transaction: {
                targetTransactionId: String(transactionId)
                // amount omitted => full refund
            }
        }
    );

    const status = String(response.status || response.data?.status || "").toUpperCase();

    if (status === "SUCCESS") {
        return {
            status: "succeeded",
            providerRefundTransactionId: (response.transactionId || response.response?.transactionId)
                ? String(response.transactionId || response.response.transactionId)
                : null
        };
    }

    if (status === "PENDING") {
        return {
            status: "pending",
            providerRefundTransactionId: (response.transactionId || response.response?.transactionId)
                ? String(response.transactionId || response.response.transactionId)
                : null
        };
    }

    if (status === "FAILURE") {
        return {
            status: "failed",
            providerRefundTransactionId: (response.transactionId || response.response?.transactionId)
                ? String(response.transactionId || response.response.transactionId)
                : null
        };
    }

    const error = new Error("Kashier refund response has an unknown status");
    error.outcomeUnknown = true;
    throw error;
}

module.exports = {
    createCheckout,
    refundPayment,
    verifyWebhook,
    reconcileWebhook,
    buildWebhookSignaturePayload,
    encodeMerchantRedirect
};

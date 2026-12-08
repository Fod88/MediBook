const crypto = require("node:crypto");
const { postJson } = require("../http");

const TRANSACTION_HMAC_FIELDS = [
    "amount_cents",
    "created_at",
    "currency",
    "error_occured",
    "has_parent_transaction",
    "id",
    "integration_id",
    "is_3d_secure",
    "is_auth",
    "is_capture",
    "is_refunded",
    "is_standalone_payment",
    "is_voided",
    "order.id",
    "owner",
    "pending",
    "source_data.pan",
    "source_data.sub_type",
    "source_data.type",
    "success"
];

function buildRedirectUrl(redirectUrl, paymentId) {
    const parsed = new URL(redirectUrl);
    parsed.searchParams.set("paymentId", String(paymentId));
    return parsed.toString();
}

function getNestedValue(object, path) {
    return path.split(".").reduce(
        (value, key) => value == null ? undefined : value[key],
        object
    );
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

function buildTransactionHmacString(obj) {
    const nullValue = process.env.PAYMOB_HMAC_NULL_VALUE ?? "null";

    return TRANSACTION_HMAC_FIELDS.map(field => {
        const value = getNestedValue(obj, field);

        // Paymob documents the exact field order, but nullable source_data
        // values can vary by payment method. Configure the null representation
        // after checking a real Sandbox callback against Paymob's HMAC tool.
        if (value === undefined) {
            // Preserve JavaScript's string representation for an absent field.
            // Explicit null values use the configurable Paymob null representation.
            return "undefined";
        }

        if (value === null) {
            return nullValue;
        }

        return String(value);
    }).join("");
}

function verifyWebhook({ body, query }) {
    const hmacSecret = process.env.PAYMOB_HMAC_SECRET;

    if (!hmacSecret) {
        const error = new Error("PAYMOB_HMAC_SECRET is not configured");
        error.statusCode = 503;
        throw error;
    }

    if (!body || body.type !== "TRANSACTION" || !body.obj || typeof body.obj !== "object") {
        const error = new Error("Unsupported or invalid Paymob callback payload");
        error.statusCode = 400;
        throw error;
    }

    const receivedHmac = query && query.hmac;
    if (typeof receivedHmac !== "string" || !/^[a-f0-9]{128}$/i.test(receivedHmac)) {
        const error = new Error("Invalid Paymob HMAC signature");
        error.statusCode = 401;
        throw error;
    }

    const signedPayload = buildTransactionHmacString(body.obj);
    const expectedHmac = crypto
        .createHmac("sha512", hmacSecret)
        .update(signedPayload, "utf8")
        .digest("hex");

    if (!safeHexEqual(receivedHmac, expectedHmac)) {
        const error = new Error("Paymob webhook signature verification failed");
        error.statusCode = 401;
        throw error;
    }

    const obj = body.obj;
    const amountCents = Number(obj.amount_cents);

    if (
        !obj.id ||
        !obj.order ||
        obj.order.id === undefined ||
        !Number.isFinite(amountCents) ||
        typeof obj.currency !== "string"
    ) {
        const error = new Error("Paymob callback is missing required transaction fields");
        error.statusCode = 400;
        throw error;
    }

    return {
        eventId: `paymob:${obj.id}:${Boolean(obj.is_refunded)}:${Boolean(obj.is_voided)}:${Boolean(obj.success)}:${Boolean(obj.pending)}:${amountCents}`,
        orderId: String(obj.order.id),
        transactionId: String(obj.id),
        amountCents,
        currency: obj.currency,
        success: obj.success === true &&
            obj.pending === false &&
            obj.error_occured !== true &&
            obj.is_refunded !== true &&
            obj.is_voided !== true &&
            (obj.is_auth !== true || obj.is_capture === true),
        pending: obj.pending === true,
        failed: obj.success === false && obj.pending === false,
        // These two flags are included in Paymob's documented HMAC field list.
        isRefunded: obj.is_refunded === true,
        isVoided: obj.is_voided === true,
        raw: obj
    };
}

async function createCheckout(checkoutData) {
    const secretKey = process.env.PAYMOB_SECRET_KEY;
    const publicKey = process.env.PAYMOB_PUBLIC_KEY;
    const integrationMethods = process.env.PAYMOB_PAYMENT_METHODS;

    if (!secretKey || !publicKey || !integrationMethods) {
        throw new Error("Paymob credentials or payment methods are missing");
    }

    const amount = Number(checkoutData.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
        throw new Error("Invalid payment amount");
    }

    const amountCents = Math.round(amount * 100);
    if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
        throw new Error("Payment amount must be at least one minor currency unit");
    }

    const paymentMethods = integrationMethods
        .split(",")
        .map(value => value.trim())
        .filter(Boolean)
        .map(value => /^\d+$/.test(value) ? Number(value) : value);

    if (paymentMethods.length === 0) {
        throw new Error("No Paymob payment methods are configured");
    }

    const customer = checkoutData.customer;
    if (
        !customer ||
        typeof customer.email !== "string" || !customer.email.trim() ||
        typeof customer.phone !== "string" || !customer.phone.trim()
    ) {
        throw new Error("Customer email and phone are required for Paymob");
    }

    const nameParts = (typeof customer.name === "string" ? customer.name : "")
        .trim()
        .split(/\s+/)
        .filter(Boolean);

    const firstName = nameParts.shift() || "Patient";
    const lastName = nameParts.join(" ") || firstName;

    if (typeof checkoutData.currency !== "string" || !checkoutData.currency) {
        throw new Error("Payment currency is required for Paymob");
    }

    const baseUrl = (
        process.env.PAYMOB_BASE_URL || "https://accept.paymob.com"
    ).replace(/\/$/, "");

    const payload = {
        amount: amountCents,
        currency: checkoutData.currency,
        payment_methods: paymentMethods,
        items: [
            {
                name: "MediBook Appointment",
                amount: amountCents,
                description: `Appointment payment ${checkoutData.paymentId}`,
                quantity: 1
            }
        ],
        billing_data: {
            first_name: firstName,
            last_name: lastName,
            email: customer.email.trim(),
            phone_number: customer.phone.trim()
        },
        special_reference: checkoutData.paymentId,
        extras: {
            medibook_payment_id: checkoutData.paymentId
        }
    };

    if (process.env.PAYMOB_NOTIFICATION_URL) {
        payload.notification_url = process.env.PAYMOB_NOTIFICATION_URL;
    }

    if (process.env.PAYMENT_REDIRECT_URL) {
        // Carry MediBook's own payment ID through the provider redirect so the
        // frontend can query the backend for the authoritative payment status.
        payload.redirection_url = buildRedirectUrl(
            process.env.PAYMENT_REDIRECT_URL,
            checkoutData.paymentId
        );
    }

    if (checkoutData.holdExpiresAt) {
        const holdExpiry = new Date(checkoutData.holdExpiresAt);
        const remainingMilliseconds = holdExpiry.getTime() - Date.now();

        if (!Number.isFinite(remainingMilliseconds) || remainingMilliseconds <= 0) {
            throw new Error("Appointment payment hold is invalid or has expired");
        }

        payload.expiration = Math.floor(remainingMilliseconds / 1000);
    }

    const response = await postJson(
        `${baseUrl}/v1/intention/`,
        { Authorization: `Token ${secretKey}` },
        payload
    );

    if (!response.client_secret || !response.intention_order_id) {
        const error = new Error("Paymob returned an incomplete response");
        error.outcomeUnknown = true;
        throw error;
    }

    // Egypt's current Unified Checkout host is separate from the API host.
    const checkoutBaseUrl = (
        process.env.PAYMOB_CHECKOUT_URL || "https://eg.checkout.paymob.com"
    ).replace(/\/$/, "");

    const checkoutUrl =
        `${checkoutBaseUrl}/?publicKey=${encodeURIComponent(publicKey)}` +
        `&clientSecret=${encodeURIComponent(response.client_secret)}`;

    return {
        providerOrderId: String(response.intention_order_id),
        providerSessionId: response.id ? String(response.id) : null,
        checkoutUrl
    };
}

async function refundPayment({ transactionId, amountCents }) {
    const secretKey = process.env.PAYMOB_SECRET_KEY;
    if (!secretKey) throw new Error("PAYMOB_SECRET_KEY is not configured");

    const amount = Number(amountCents);
    if (!transactionId || !Number.isSafeInteger(amount) || amount <= 0) {
        throw new Error("Valid Paymob transaction ID and refund amount are required");
    }

    const baseUrl = (
        process.env.PAYMOB_BASE_URL || "https://accept.paymob.com"
    ).replace(/\/$/, "");

    const response = await postJson(
        `${baseUrl}/api/acceptance/void_refund/refund`,
        { Authorization: `Token ${secretKey}` },
        {
            transaction_id: String(transactionId),
            amount_cents: String(amount)
        }
    );

    if (response.pending === true) {
        return {
            status: "pending",
            providerRefundTransactionId: response.id ? String(response.id) : null
        };
    }

    if (response.success === true) {
        return {
            status: "succeeded",
            providerRefundTransactionId: response.id ? String(response.id) : null
        };
    }

    if (response.success === false) {
        return { status: "failed", providerRefundTransactionId: response.id ? String(response.id) : null };
    }

    const error = new Error("Paymob refund response has an unknown status");
    error.outcomeUnknown = true;
    throw error;
}

module.exports = {
    createCheckout,
    buildRedirectUrl,
    refundPayment,
    verifyWebhook,
    buildTransactionHmacString,
    TRANSACTION_HMAC_FIELDS
};

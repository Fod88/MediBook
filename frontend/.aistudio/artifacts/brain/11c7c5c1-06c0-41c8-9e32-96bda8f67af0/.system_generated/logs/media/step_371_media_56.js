function getConfig() {
    const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    const apiVersion = process.env.WHATSAPP_GRAPH_API_VERSION || "v27.0";
    if (!accessToken || !phoneNumberId) {
        const error = new Error("WhatsApp Cloud API configuration is incomplete");
        error.permanent = true;
        throw error;
    }
    if (!/^v\d+\.0$/.test(apiVersion)) {
        const error = new Error("WHATSAPP_GRAPH_API_VERSION must look like v27.0");
        error.permanent = true;
        throw error;
    }
    return { accessToken, phoneNumberId, apiVersion };
}

function normalizeWhatsAppRecipient(value) {
    if (typeof value !== "string" || !value.trim()) {
        const error = new Error("WhatsApp recipient phone number is missing");
        error.permanent = true;
        throw error;
    }
    // Require E.164 (with or without the leading +). Never guess a country
    // code or silently convert a local number to a different destination.
    const normalized = value.trim().replace(/[\s().-]/g, "").replace(/^\+/, "");
    if (!/^[1-9]\d{7,14}$/.test(normalized)) {
        const error = new Error("WhatsApp phone number must be stored in international E.164 format, e.g. +201xxxxxxxxx");
        error.permanent = true;
        throw error;
    }
    return normalized;
}

function getTemplateName(type) {
    const names = {
        appointment_confirmation: process.env.WHATSAPP_TEMPLATE_APPOINTMENT_CONFIRMATION,
        appointment_reminder: process.env.WHATSAPP_TEMPLATE_APPOINTMENT_REMINDER,
        appointment_cancellation: process.env.WHATSAPP_TEMPLATE_APPOINTMENT_CANCELLATION
    };
    if (!names[type]) {
        const error = new Error(`WhatsApp template is not configured for ${type}`);
        error.permanent = true;
        throw error;
    }
    return names[type];
}

async function sendTemplateMessage({ to, type, parameters }) {
    const recipient = normalizeWhatsAppRecipient(to);
    if (!Array.isArray(parameters)) {
        const error = new TypeError("WhatsApp template parameters must be an array");
        error.permanent = true;
        throw error;
    }

    const { accessToken, phoneNumberId, apiVersion } = getConfig();
    const templateName = getTemplateName(type);
    const languageCode = process.env.WHATSAPP_TEMPLATE_LANGUAGE || "ar";
    const url = `https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`;
    let response;

    try {
        response = await fetch(url, {
            method: "POST",
            headers: {
                Authorization: `Bearer ${accessToken}`,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                messaging_product: "whatsapp",
                recipient_type: "individual",
                to: recipient,
                type: "template",
                template: {
                    name: templateName,
                    language: { code: languageCode },
                    components: [{
                        type: "body",
                        parameters: parameters.map(value => ({ type: "text", text: String(value) }))
                    }]
                }
            }),
            signal: AbortSignal.timeout(20000)
        });
    } catch (error) {
        error.outcomeUnknown = true;
        throw error;
    }

    let raw;
    try {
        raw = await response.text();
    } catch (error) {
        error.outcomeUnknown = response.ok || response.status >= 500;
        throw error;
    }

    let data = {};
    if (raw) {
        try {
            data = JSON.parse(raw);
        } catch {
            const error = new Error("WhatsApp provider returned invalid JSON");
            error.outcomeUnknown = response.ok || response.status >= 500;
            throw error;
        }
    }

    if (!response.ok) {
        const error = new Error(data.error?.error_user_msg || data.error?.message || "WhatsApp message request failed");
        error.providerStatus = response.status;
        error.outcomeUnknown = response.status >= 500 || response.status === 408;
        throw error;
    }

    const messageId = data.messages?.[0]?.id;
    if (!messageId) {
        const error = new Error("WhatsApp provider response did not include a message ID");
        error.outcomeUnknown = true;
        throw error;
    }
    return { providerMessageId: String(messageId) };
}

module.exports = { sendTemplateMessage, normalizeWhatsAppRecipient };

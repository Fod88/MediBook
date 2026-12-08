/**
 * Shared JSON HTTP helper for payment providers.
 * A network/timeout/unreadable-response error is marked outcomeUnknown because
 * the provider may have processed the request even when MediBook did not get
 * a usable response.
 */
async function requestJson(url, options = {}) {
    const method = options.method || "POST";
    const headers = options.headers || {};
    const body = options.body;
    const timeoutMs = options.timeoutMs || 20000;

    let response;

    try {
        response = await fetch(url, {
            method,
            headers: {
                Accept: "application/json",
                ...(body === undefined ? {} : { "Content-Type": "application/json" }),
                ...headers
            },
            ...(body === undefined ? {} : { body: JSON.stringify(body) }),
            signal: AbortSignal.timeout(timeoutMs)
        });
    } catch (error) {
        error.outcomeUnknown = true;
        throw error;
    }

    let rawResponse;

    try {
        rawResponse = await response.text();
    } catch (error) {
        error.outcomeUnknown = true;
        throw error;
    }

    let data = {};

    if (rawResponse) {
        try {
            data = JSON.parse(rawResponse);
        } catch (error) {
            const parseError = new Error("Payment provider returned invalid JSON");
            parseError.providerStatus = response.status;
            parseError.outcomeUnknown = response.ok || response.status >= 500 || response.status === 408;
            throw parseError;
        }
    }

    if (!response.ok) {
        const error = new Error(
            data.message || data.detail || "Payment provider request failed"
        );
        error.providerStatus = response.status;
        error.outcomeUnknown = response.status >= 500 || response.status === 408;
        throw error;
    }

    if (!data || typeof data !== "object" || Array.isArray(data)) {
        const error = new Error("Invalid payment provider response");
        error.outcomeUnknown = true;
        throw error;
    }

    return data;
}

function getJson(url, headers, timeoutMs = 10000) {
    return requestJson(url, { method: "GET", headers, timeoutMs });
}

function postJson(url, headers, body) {
    return requestJson(url, { method: "POST", headers, body });
}

function putJson(url, headers, body) {
    return requestJson(url, { method: "PUT", headers, body });
}

module.exports = {
    requestJson,
    getJson,
    postJson,
    putJson
};

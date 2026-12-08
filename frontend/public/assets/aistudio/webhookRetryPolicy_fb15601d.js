function getWebhookRetryDelayMs(attempt) {
    const delays = [30_000, 60_000, 2 * 60_000, 5 * 60_000, 15 * 60_000, 30 * 60_000];
    return delays[Math.min(Math.max(attempt - 1, 0), delays.length - 1)];
}

function isRetryableWebhookProcessingError(error) {
    const statusCode = Number(error?.statusCode || error?.providerStatus);
    const message = String(error?.message || "");

    // Unsupported standalone MongoDB transactions are an environment/configuration
    // problem, not a transient provider failure. Retrying the same event cannot fix it.
    if (error?.code === 20 || /transaction numbers are only allowed/i.test(message)) {
        return false;
    }

    return Boolean(
        error?.outcomeUnknown ||
        statusCode === 404 ||
        statusCode === 408 ||
        statusCode === 429 ||
        statusCode >= 500 ||
        !statusCode
    );
}

module.exports = { getWebhookRetryDelayMs, isRetryableWebhookProcessingError };

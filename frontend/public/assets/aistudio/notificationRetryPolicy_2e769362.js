const DEFAULT_MAX_ATTEMPTS = 3;

function shouldRetryNotificationError(error, attempt, maximumAttempts) {
    const statusCode = Number(error?.providerStatus || error?.statusCode);
    const permanentHttpError = statusCode >= 400 && statusCode < 500 &&
        statusCode !== 408 && statusCode !== 429;

    // Unknown delivery outcomes are not retried automatically, since the provider
    // may already have accepted the message and a retry could send it twice.
    return !error?.outcomeUnknown && !error?.permanent &&
        !permanentHttpError && attempt < maximumAttempts;
}

function getNotificationRetryDelayMs(attempt) {
    const delays = [60 * 1000, 5 * 60 * 1000, 15 * 60 * 1000];
    return delays[Math.min(Math.max(attempt - 1, 0), delays.length - 1)];
}

function buildDueNotificationFilter(now = new Date()) {
    return {
        scheduledAt: { $lte: now },
        $expr: {
            $lt: [
                { $ifNull: ["$attempts", 0] },
                { $ifNull: ["$maxAttempts", DEFAULT_MAX_ATTEMPTS] }
            ]
        },
        $or: [
            {
                status: "pending",
                $or: [
                    { nextAttemptAt: null },
                    { nextAttemptAt: { $lte: now } }
                ]
            },
            {
                status: "failed",
                nextAttemptAt: { $ne: null, $lte: now }
            }
        ]
    };
}

module.exports = {
    DEFAULT_MAX_ATTEMPTS,
    shouldRetryNotificationError,
    getNotificationRetryDelayMs,
    buildDueNotificationFilter
};

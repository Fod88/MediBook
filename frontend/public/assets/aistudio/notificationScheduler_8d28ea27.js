const notificationService = require("./notificationService");
const paymentService = require("../payment/paymentService");
const appointmentMaintenanceService = require("../appointment/appointmentMaintenanceService");
const waitlistService = require("../waitlist/waitlistService");

let timer = null;
let tickRunning = false;

function readPositiveInteger(name, fallback, maximum = 100) {
    const value = Number(process.env[name] || fallback);
    if (!Number.isInteger(value) || value < 1 || value > maximum) {
        throw new Error(`${name} must be an integer between 1 and ${maximum}`);
    }
    return value;
}

async function runNotificationTick() {
    if (tickRunning) return;
    tickRunning = true;

    try {
        const tasks = [
            ["appointment hold maintenance", async () => {
                const result = await appointmentMaintenanceService.expirePendingAppointmentHolds({ batchSize: 200 });
                for (const expired of result.expiredAppointments || []) {
                    try {
                        await waitlistService.offerNextWaitlistEntry({
                            doctorId: expired.doctor,
                            slotStart: expired.startAt,
                            slotEnd: expired.endAt
                        });
                    } catch (error) {
                        console.error("[Background Scheduler] Waitlist offer after expired payment hold failed:", error);
                    }
                }
                return result;
            }],
            ["appointment notification reconciliation", () =>
                notificationService.reconcilePendingAppointmentNotifications({ limit: 50 })],
            ["stale notification recovery", () =>
                notificationService.recoverStaleProcessingNotifications()],
            ["stale webhook recovery", () =>
                paymentService.recoverStaleWebhookEvents()],
            ["waitlist offer expiry", () =>
                waitlistService.expireWaitlistOffers({ limit: 50 })]
        ];

        // Each operational task is isolated: e.g. a standalone MongoDB topology
        // may reject multi-document transactions, but that must not prevent the
        // scheduler from handling independent notification or webhook jobs.
        for (const [name, run] of tasks) {
            try {
                await run();
            } catch (error) {
                console.error(`[Background Scheduler] ${name} failed:`, error);
            }
        }

        const notificationBatchSize = readPositiveInteger("NOTIFICATION_BATCH_SIZE", 20, 100);
        for (let index = 0; index < notificationBatchSize; index += 1) {
            try {
                const processed = await notificationService.processNextDueNotification();
                if (!processed) break;
            } catch (error) {
                console.error("[Background Scheduler] Notification delivery batch failed:", error);
                break;
            }
        }

        const webhookBatchSize = readPositiveInteger("PAYMENT_WEBHOOK_BATCH_SIZE", 10, 100);
        for (let index = 0; index < webhookBatchSize; index += 1) {
            try {
                const processed = await paymentService.processNextWebhookEvent();
                if (!processed) break;
            } catch (error) {
                console.error("[Background Scheduler] Payment webhook batch failed:", error);
                break;
            }
        }
    } finally {
        tickRunning = false;
    }
}

function startNotificationScheduler() {
    if (timer) return timer;

    const intervalMs = Number(process.env.NOTIFICATION_POLL_INTERVAL_MS || 15000);
    if (!Number.isInteger(intervalMs) || intervalMs < 5000 || intervalMs > 300000) {
        throw new Error("NOTIFICATION_POLL_INTERVAL_MS must be an integer between 5000 and 300000 ms");
    }

    // Fail fast on invalid batch configuration before announcing the scheduler.
    readPositiveInteger("NOTIFICATION_BATCH_SIZE", 20, 100);
    readPositiveInteger("PAYMENT_WEBHOOK_BATCH_SIZE", 10, 100);

    void runNotificationTick();
    timer = setInterval(() => void runNotificationTick(), intervalMs);
    timer.unref?.();
    console.log(`[Background Scheduler] Started; polling every ${intervalMs} ms`);
    return timer;
}

function stopNotificationScheduler() {
    if (timer) clearInterval(timer);
    timer = null;
}

module.exports = {
    startNotificationScheduler,
    stopNotificationScheduler,
    runNotificationTick
};

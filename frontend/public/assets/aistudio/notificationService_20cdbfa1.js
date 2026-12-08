const mongoose = require("mongoose");
const Notification = require("../../models/Notification");
const Appointment = require("../../models/Appointment");
const User = require("../../models/User");
const emailProvider = require("./providers/emailProvider");
const whatsappProvider = require("./providers/whatsappProvider");
const { buildNotificationContent, buildEmailHtml } = require("./notificationTemplates");

const MAX_ATTEMPTS = 3;
const STALE_PROCESSING_MINUTES = 5;

const {
    shouldRetryNotificationError,
    getNotificationRetryDelayMs,
    buildDueNotificationFilter
} = require("../../utils/notificationRetryPolicy");

class NotificationServiceError extends Error {
    constructor(message, statusCode = 400, details = null) {
        super(message);
        this.name = "NotificationServiceError";
        this.statusCode = statusCode;
        this.details = details;
    }
}

function assertObjectId(value, label = "ID") {
    if (!mongoose.isValidObjectId(value)) throw new NotificationServiceError(`Invalid ${label}`, 400);
}

function userName(user) {
    return user?.name || user?.fullName || "مستخدم MediBook";
}

function getNotificationChannels(user) {
    const channels = ["in_app"];
    const emailConfigured = Boolean(
        process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS && process.env.SMTP_FROM
    );
    if (emailConfigured && user?.email && user.emailVerified === true && user.emailNotificationsEnabled !== false) channels.push("email");

    const whatsappConfigured = Boolean(
        process.env.WHATSAPP_ACCESS_TOKEN &&
        process.env.WHATSAPP_PHONE_NUMBER_ID &&
        process.env.WHATSAPP_TEMPLATE_APPOINTMENT_CONFIRMATION &&
        process.env.WHATSAPP_TEMPLATE_APPOINTMENT_REMINDER &&
        process.env.WHATSAPP_TEMPLATE_APPOINTMENT_CANCELLATION
    );
    if (whatsappConfigured && user?.phone && user.whatsappOptIn === true) channels.push("whatsapp");
    return channels;
}

async function loadAppointmentContext(appointmentId) {
    const appointment = await Appointment.findById(appointmentId)
        .populate({ path: "patient", select: "name email phone emailVerified emailNotificationsEnabled whatsappOptIn" })
        .populate({
            path: "doctor",
            select: "user",
            populate: { path: "user", select: "name email phone emailVerified emailNotificationsEnabled whatsappOptIn" }
        });

    if (!appointment) throw new NotificationServiceError("Appointment not found", 404);

    let patient = appointment.patient;
    if (!patient || (!patient.name && !patient.email && !patient.phone)) {
        patient = await User.findById(appointment.patient?._id || appointment.patient)
            .select("name email phone emailVerified emailNotificationsEnabled whatsappOptIn");
    }

    let doctorUser = appointment.doctor?.user;
    if (!doctorUser || typeof doctorUser !== "object" || !doctorUser._id) {
        doctorUser = await User.findById(doctorUser?._id || doctorUser)
            .select("name email phone emailVerified emailNotificationsEnabled whatsappOptIn");
    }

    if (!patient || !doctorUser) {
        throw new NotificationServiceError("Could not load the patient and doctor notification recipients", 422);
    }
    return { appointment, patient, doctorUser };
}

async function createOneNotification(data) {
    const identity = data.appointment
        ? { appointment: data.appointment, user: data.user, type: data.type, channel: data.channel }
        : { dedupeKey: data.dedupeKey };
    try {
        return await Notification.findOneAndUpdate(
            identity,
            { $setOnInsert: data },
            { returnDocument: "after", upsert: true, setDefaultsOnInsert: true, runValidators: true }
        );
    } catch (error) {
        if (error.code === 11000) return Notification.findOne(identity);
        throw error;
    }
}

async function createNotificationsForRecipient({
    appointment, patient, doctorUser, user, role, type, scheduledAt, cancellationReason
}) {
    const content = buildNotificationContent({
        type,
        appointment: {
            startAt: appointment.startAt,
            patientName: userName(patient),
            doctorName: userName(doctorUser)
        },
        recipientRole: role,
        cancellationReason
    });

    const created = [];
    for (const channel of getNotificationChannels(user)) {
        created.push(await createOneNotification({
            user: user._id,
            appointment: appointment._id,
            channel,
            type,
            title: content.title,
            message: content.message,
            scheduledAt,
            status: "pending",
            maxAttempts: MAX_ATTEMPTS
        }));
    }
    return created;
}

async function createAppointmentNotifications({ appointmentId }) {
    assertObjectId(appointmentId, "appointment ID");
    const { appointment, patient, doctorUser } = await loadAppointmentContext(appointmentId);
    if (appointment.status !== "confirmed") {
        throw new NotificationServiceError("Appointment must be confirmed before confirmation notifications are created", 409);
    }
    if (appointment.confirmationNotificationsCreatedAt) {
        return { createdCount: 0, notifications: [], alreadyQueued: true };
    }

    const now = new Date();
    const appointmentStart = new Date(appointment.startAt);
    if (!Number.isFinite(appointmentStart.getTime())) {
        throw new NotificationServiceError("Appointment start date is invalid", 422);
    }

    const recipients = [
        { user: patient, role: "patient" },
        { user: doctorUser, role: "doctor" }
    ];
    const created = [];

    for (const recipient of recipients) {
        created.push(...await createNotificationsForRecipient({
            appointment, patient, doctorUser, ...recipient,
            type: "appointment_confirmation", scheduledAt: now
        }));

        if (appointmentStart > now) {
            const oneHourBefore = new Date(appointmentStart.getTime() - 60 * 60 * 1000);
            const reminderAt = oneHourBefore > now ? oneHourBefore : now;
            created.push(...await createNotificationsForRecipient({
                appointment, patient, doctorUser, ...recipient,
                type: "appointment_reminder", scheduledAt: reminderAt
            }));
        }
    }

    // Mark only after every recipient/channel record has been upserted. The
    // scheduler can safely retry this operation because each notification has
    // a unique appointment/user/type/channel identity.
    await Appointment.updateOne(
        { _id: appointment._id, status: "confirmed", confirmationNotificationsCreatedAt: null },
        { $set: { confirmationNotificationsCreatedAt: new Date() } }
    );

    return { createdCount: created.length, notifications: created };
}

async function createAppointmentCancellationNotifications({ appointmentId, cancellationReason = "" }) {
    assertObjectId(appointmentId, "appointment ID");
    const { appointment, patient, doctorUser } = await loadAppointmentContext(appointmentId);
    if (appointment.status !== "cancelled") {
        throw new NotificationServiceError("Appointment must be cancelled before cancellation notifications are created", 409);
    }
    if (appointment.cancellationNotificationsCreatedAt) {
        return { createdCount: 0, notifications: [], alreadyQueued: true };
    }

    await Notification.updateMany(
        {
            appointment: appointment._id,
            type: { $in: ["appointment_confirmation", "appointment_reminder"] },
            status: { $in: ["pending", "failed"] }
        },
        {
            $set: {
                status: "cancelled",
                nextAttemptAt: null,
                lastError: "Appointment was cancelled"
            }
        }
    );

    const recipients = [
        { user: patient, role: "patient" },
        { user: doctorUser, role: "doctor" }
    ];
    const created = [];
    for (const recipient of recipients) {
        created.push(...await createNotificationsForRecipient({
            appointment, patient, doctorUser, ...recipient,
            type: "appointment_cancellation",
            scheduledAt: new Date(),
            cancellationReason
        }));
    }

    await Appointment.updateOne(
        { _id: appointment._id, status: "cancelled", cancellationNotificationsCreatedAt: null },
        { $set: { cancellationNotificationsCreatedAt: new Date() } }
    );

    return { createdCount: created.length, notifications: created };
}

async function reconcilePendingAppointmentNotifications({ limit = 50 } = {}) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 200) {
        throw new NotificationServiceError("Notification reconciliation limit must be between 1 and 200", 400);
    }

    const now = new Date();
    const recentCutoff = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const [confirmed, cancelled] = await Promise.all([
        Appointment.find({
            status: "confirmed",
            confirmationNotificationsCreatedAt: null,
            startAt: { $gt: now }
        })
            .select("_id")
            .sort({ updatedAt: 1 })
            .limit(limit)
            .lean(),
        Appointment.find({
            status: "cancelled",
            cancellationNotificationsCreatedAt: null,
            cancellationReason: { $ne: "Payment hold expired" },
            updatedAt: { $gte: recentCutoff }
        })
            .select("_id cancellationReason")
            .sort({ updatedAt: 1 })
            .limit(limit)
            .lean()
    ]);

    let confirmationQueued = 0;
    let cancellationQueued = 0;
    for (const item of confirmed) {
        try {
            await createAppointmentNotifications({ appointmentId: item._id });
            confirmationQueued += 1;
        } catch (error) {
            console.error("[Notification Reconciler] Confirmation notification queue failed:", {
                appointmentId: String(item._id), error: error.message
            });
        }
    }
    for (const item of cancelled) {
        try {
            await createAppointmentCancellationNotifications({
                appointmentId: item._id,
                cancellationReason: item.cancellationReason || ""
            });
            cancellationQueued += 1;
        } catch (error) {
            console.error("[Notification Reconciler] Cancellation notification queue failed:", {
                appointmentId: String(item._id), error: error.message
            });
        }
    }

    return { confirmationQueued, cancellationQueued };
}

async function listUserNotifications({ userId, page = 1, limit = 20, unreadOnly = false }) {
    assertObjectId(userId, "user ID");
    const normalizedPage = Number(page);
    const normalizedLimit = Number(limit);
    if (!Number.isInteger(normalizedPage) || normalizedPage < 1 ||
        !Number.isInteger(normalizedLimit) || normalizedLimit < 1 || normalizedLimit > 50) {
        throw new NotificationServiceError("Invalid pagination values", 400);
    }

    const filter = { user: userId, channel: "in_app", status: "sent" };
    if (unreadOnly) filter.isRead = false;
    const skip = (normalizedPage - 1) * normalizedLimit;
    const [notifications, total] = await Promise.all([
        Notification.find(filter)
            .populate("appointment", "startAt endAt status")
            .sort({ createdAt: -1, _id: -1 })
            .skip(skip)
            .limit(normalizedLimit),
        Notification.countDocuments(filter)
    ]);

    return {
        notifications,
        pagination: { page: normalizedPage, limit: normalizedLimit, total, pages: Math.ceil(total / normalizedLimit) }
    };
}

async function getUnreadCount({ userId }) {
    assertObjectId(userId, "user ID");
    const unreadCount = await Notification.countDocuments({
        user: userId, channel: "in_app", status: "sent", isRead: false
    });
    return { unreadCount };
}

async function markAsRead({ notificationId, userId }) {
    assertObjectId(notificationId, "notification ID");
    assertObjectId(userId, "user ID");
    const notification = await Notification.findOneAndUpdate(
        { _id: notificationId, user: userId, channel: "in_app", status: "sent", isRead: false },
        { $set: { isRead: true, readAt: new Date() } },
        { returnDocument: "after", runValidators: true }
    );
    if (notification) return notification;

    const existing = await Notification.findOne({
        _id: notificationId, user: userId, channel: "in_app", status: "sent"
    });
    if (existing) return existing;
    throw new NotificationServiceError("Notification not found", 404);
}

async function markAllAsRead({ userId }) {
    assertObjectId(userId, "user ID");
    const result = await Notification.updateMany(
        { user: userId, channel: "in_app", status: "sent", isRead: false },
        { $set: { isRead: true, readAt: new Date() } }
    );
    return { modifiedCount: result.modifiedCount ?? result.nModified ?? 0 };
}

async function updateNotificationPreferences({ userId, preferences }) {
    assertObjectId(userId, "user ID");
    if (!preferences || typeof preferences !== "object" || Array.isArray(preferences)) {
        throw new NotificationServiceError("Notification preferences must be an object", 400);
    }

    const allowed = new Set(["emailNotificationsEnabled", "whatsappOptIn"]);
    const keys = Object.keys(preferences);
    if (!keys.length || keys.some(key => !allowed.has(key))) {
        throw new NotificationServiceError("Invalid notification preference fields", 400);
    }

    const update = {};
    for (const key of keys) {
        if (typeof preferences[key] !== "boolean") {
            throw new NotificationServiceError(`${key} must be a boolean`, 400);
        }
        update[key] = preferences[key];
    }

    if (update.whatsappOptIn === true) {
        const currentUser = await User.findById(userId).select("phone");
        if (!currentUser) throw new NotificationServiceError("User not found", 404);
        try {
            whatsappProvider.normalizeWhatsAppRecipient(currentUser.phone);
        } catch (error) {
            throw new NotificationServiceError(error.message, 400);
        }
        update.whatsappOptInAt = new Date();
        update.whatsappOptOutAt = null;
    } else if (update.whatsappOptIn === false) {
        update.whatsappOptOutAt = new Date();
    }

    const user = await User.findByIdAndUpdate(
        userId,
        { $set: update },
        { returnDocument: "after", runValidators: true }
    ).select("name email phone emailVerified emailNotificationsEnabled whatsappOptIn whatsappOptInAt");
    if (!user) throw new NotificationServiceError("User not found", 404);

    const disabledChannels = [];
    if (update.emailNotificationsEnabled === false) disabledChannels.push("email");
    if (update.whatsappOptIn === false) disabledChannels.push("whatsapp");
    if (disabledChannels.length) {
        await Notification.updateMany(
            { user: userId, channel: { $in: disabledChannels }, status: { $in: ["pending", "failed"] } },
            { $set: { status: "cancelled", nextAttemptAt: null, lastError: "User disabled this notification channel" } }
        );
    }
    return { preferences: user };
}

async function recoverStaleProcessingNotifications() {
    const now = new Date();
    const staleBefore = new Date(now.getTime() - STALE_PROCESSING_MINUTES * 60 * 1000);

    // In-app delivery is a local database update and is safe to retry.
    const retryableInApp = await Notification.updateMany(
        {
            status: "processing",
            channel: "in_app",
            processingAt: { $lte: staleBefore },
            $expr: {
                $lt: [
                    { $ifNull: ["$attempts", 0] },
                    { $ifNull: ["$maxAttempts", MAX_ATTEMPTS] }
                ]
            }
        },
        {
            $set: {
                status: "pending",
                processingAt: null,
                nextAttemptAt: now,
                lastError: "In-app notification worker lease expired; job was returned to the queue"
            }
        }
    );

    const externalStale = await Notification.updateMany(
        {
            status: "processing",
            channel: { $in: ["email", "whatsapp"] },
            processingAt: { $lte: staleBefore }
        },
        {
            $set: {
                status: "failed",
                processingAt: null,
                nextAttemptAt: null,
                lastError: "Delivery outcome is unknown after worker interruption; automatic retry was stopped to avoid sending a duplicate. Reconcile with the provider before manual retry."
            }
        }
    );

    const exhaustedInApp = await Notification.updateMany(
        {
            status: "processing",
            channel: "in_app",
            processingAt: { $lte: staleBefore },
            $expr: {
                $gte: [
                    { $ifNull: ["$attempts", 0] },
                    { $ifNull: ["$maxAttempts", MAX_ATTEMPTS] }
                ]
            }
        },
        {
            $set: {
                status: "failed",
                processingAt: null,
                nextAttemptAt: null,
                lastError: "In-app notification worker lease expired after the maximum number of attempts"
            }
        }
    );

    return {
        requeued: retryableInApp.modifiedCount ?? retryableInApp.nModified ?? 0,
        markedUnknown: externalStale.modifiedCount ?? externalStale.nModified ?? 0,
        exhausted: exhaustedInApp.modifiedCount ?? exhaustedInApp.nModified ?? 0
    };
}

async function claimNextDueNotification(now = new Date()) {
    return Notification.findOneAndUpdate(
        buildDueNotificationFilter(now),
        { $set: { status: "processing", processingAt: now }, $inc: { attempts: 1 } },
        { returnDocument: "after", sort: { scheduledAt: 1, createdAt: 1 }, runValidators: true }
    );
}

async function markNotificationCancelled(notificationId, reason) {
    await Notification.updateOne(
        { _id: notificationId, status: "processing" },
        { $set: { status: "cancelled", processingAt: null, nextAttemptAt: null, lastError: reason } }
    );
}

async function deliverNotification(notification) {
    const appointment = await Appointment.findById(notification.appointment)
        .populate({ path: "patient", select: "name" })
        .populate({ path: "doctor", select: "user", populate: { path: "user", select: "name" } });
    if (!appointment) throw new Error("Notification appointment no longer exists");

    if (notification.type !== "appointment_cancellation" && appointment.status !== "confirmed") {
        await markNotificationCancelled(notification._id, "Appointment is no longer confirmed");
        return;
    }
    if (notification.type === "appointment_reminder" && new Date(appointment.startAt) <= new Date()) {
        await markNotificationCancelled(notification._id, "Appointment has already started");
        return;
    }

    if (notification.channel === "in_app") {
        await Notification.updateOne(
            { _id: notification._id, status: "processing" },
            { $set: { status: "sent", sentAt: new Date(), processingAt: null, nextAttemptAt: null, lastError: null } }
        );
        return;
    }

    const user = await User.findById(notification.user)
        .select("name email phone emailVerified whatsappOptIn emailNotificationsEnabled");
    if (!user) throw new Error("Notification recipient no longer exists");

    let providerResult;
    if (notification.channel === "email") {
        if (!user.email || user.emailVerified !== true || user.emailNotificationsEnabled === false) {
            await markNotificationCancelled(notification._id, "User email is unavailable, not verified, or email notifications are disabled");
            return;
        }
        providerResult = await emailProvider.sendEmail({
            to: user.email,
            subject: notification.title,
            text: notification.message,
            html: buildEmailHtml({ title: notification.title, message: notification.message })
        });
    } else if (notification.channel === "whatsapp") {
        if (!user.phone || user.whatsappOptIn !== true) {
            await markNotificationCancelled(notification._id, "User has not opted in to WhatsApp notifications or has no phone number");
            return;
        }

        const recipientRole = String(appointment.patient?._id || appointment.patient) === String(user._id)
            ? "patient"
            : "doctor";
        const recipientName = recipientRole === "doctor"
            ? (appointment.doctor?.user?.name || user.name || "Doctor")
            : (appointment.patient?.name || user.name || "Patient");
        const otherPersonName = recipientRole === "doctor"
            ? (appointment.patient?.name || "Patient")
            : (appointment.doctor?.user?.name || "Doctor");
        const dateText = new Intl.DateTimeFormat("en-GB", {
            timeZone: "Africa/Cairo", dateStyle: "medium", timeStyle: "short"
        }).format(new Date(appointment.startAt));

        providerResult = await whatsappProvider.sendTemplateMessage({
            to: user.phone,
            type: notification.type,
            parameters: [recipientName, otherPersonName, dateText]
        });
    } else {
        throw new Error(`Unsupported notification channel: ${notification.channel}`);
    }

    await Notification.updateOne(
        { _id: notification._id, status: "processing" },
        {
            $set: {
                status: "sent",
                sentAt: new Date(),
                processingAt: null,
                nextAttemptAt: null,
                providerMessageId: providerResult?.providerMessageId || null,
                lastError: null
            }
        }
    );
}

async function processNextDueNotification() {
    const notification = await claimNextDueNotification();
    if (!notification) return false;

    try {
        await deliverNotification(notification);
    } catch (error) {
        const attempt = Number(notification.attempts || 1);
        const maximumAttempts = Number(notification.maxAttempts || MAX_ATTEMPTS);
        const canRetry = shouldRetryNotificationError(error, attempt, maximumAttempts);
        const retryDelayMs = canRetry ? getNotificationRetryDelayMs(attempt) : null;
        await Notification.updateOne(
            { _id: notification._id, status: "processing" },
            {
                $set: {
                    status: "failed",
                    processingAt: null,
                    nextAttemptAt: canRetry && retryDelayMs ? new Date(Date.now() + retryDelayMs) : null,
                    lastError: String(error.message || "Notification delivery failed").slice(0, 1000)
                }
            }
        );
    }
    return true;
}

module.exports = {
    NotificationServiceError,
    createOneNotification,
    createAppointmentNotifications,
    createAppointmentCancellationNotifications,
    reconcilePendingAppointmentNotifications,
    listUserNotifications,
    getUnreadCount,
    markAsRead,
    markAllAsRead,
    updateNotificationPreferences,
    recoverStaleProcessingNotifications,
    processNextDueNotification,
    getNotificationChannels,
    shouldRetryNotificationError,
    getNotificationRetryDelayMs,
    buildDueNotificationFilter
};

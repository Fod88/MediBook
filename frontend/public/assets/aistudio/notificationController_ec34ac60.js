const mongoose = require("mongoose");
const notificationService = require("../services/notification/notificationService");

function sendError(res, error, operation) {
    console.error(`[Notification Controller - ${operation}]`, error);
    if (error?.code === 11000) {
        return res.status(409).json({ success: false, message: "A duplicate notification already exists." });
    }
    if (error instanceof notificationService.NotificationServiceError) {
        return res.status(error.statusCode || 400).json({
            success: false,
            message: error.message,
            ...(error.details ? { details: error.details } : {})
        });
    }
    return res.status(500).json({ success: false, message: "Internal server error." });
}

function requireUser(req, res) {
    if (!req.user || !req.user._id || !mongoose.isValidObjectId(req.user._id)) {
        res.status(401).json({ success: false, message: "Authentication required." });
        return false;
    }
    return true;
}

async function getMyNotifications(req, res) {
    try {
        if (!requireUser(req, res)) return;
        const allowedQuery = new Set(["page", "limit", "unreadOnly"]);
        if (Object.keys(req.query || {}).some(key => !allowedQuery.has(key))) {
            return res.status(400).json({ success: false, message: "Request contains invalid query parameters." });
        }
        if (req.query.unreadOnly !== undefined && !["true", "false"].includes(req.query.unreadOnly)) {
            return res.status(400).json({ success: false, message: "unreadOnly must be true or false." });
        }
        const result = await notificationService.listUserNotifications({
            userId: req.user._id,
            page: req.query.page === undefined ? 1 : Number(req.query.page),
            limit: req.query.limit === undefined ? 20 : Number(req.query.limit),
            unreadOnly: req.query.unreadOnly === "true"
        });
        res.set("Cache-Control", "no-store");
        return res.status(200).json({ success: true, data: result });
    } catch (error) {
        return sendError(res, error, "Get My Notifications");
    }
}

async function getUnreadNotificationCount(req, res) {
    try {
        if (!requireUser(req, res)) return;
        const result = await notificationService.getUnreadCount({ userId: req.user._id });
        res.set("Cache-Control", "no-store");
        return res.status(200).json({ success: true, data: result });
    } catch (error) {
        return sendError(res, error, "Get Unread Count");
    }
}

async function markNotificationAsRead(req, res) {
    try {
        if (!requireUser(req, res)) return;
        if (!mongoose.isValidObjectId(req.params.id)) {
            return res.status(400).json({ success: false, message: "Invalid notification ID." });
        }
        const notification = await notificationService.markAsRead({
            notificationId: req.params.id,
            userId: req.user._id
        });
        return res.status(200).json({ success: true, data: { notification } });
    } catch (error) {
        return sendError(res, error, "Mark Notification As Read");
    }
}

async function markAllNotificationsAsRead(req, res) {
    try {
        if (!requireUser(req, res)) return;
        if (req.body && Object.keys(req.body).length > 0) {
            return res.status(400).json({ success: false, message: "This endpoint does not accept a request body." });
        }
        const result = await notificationService.markAllAsRead({ userId: req.user._id });
        return res.status(200).json({ success: true, data: result });
    } catch (error) {
        return sendError(res, error, "Mark All Notifications As Read");
    }
}

async function updateMyNotificationPreferences(req, res) {
    try {
        if (!requireUser(req, res)) return;
        const result = await notificationService.updateNotificationPreferences({
            userId: req.user._id,
            preferences: req.body
        });
        return res.status(200).json({ success: true, data: result });
    } catch (error) {
        return sendError(res, error, "Update Notification Preferences");
    }
}

module.exports = {
    getMyNotifications,
    getUnreadNotificationCount,
    markNotificationAsRead,
    markAllNotificationsAsRead,
    updateMyNotificationPreferences
};

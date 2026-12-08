const express = require("express");
const authenticate = require("../middleware/authenticate");
const {
    getMyNotifications,
    getUnreadNotificationCount,
    markNotificationAsRead,
    markAllNotificationsAsRead,
    updateMyNotificationPreferences
} = require("../controllers/notificationController");

const router = express.Router();

router.get("/notifications", authenticate, getMyNotifications);
router.get("/notifications/unread-count", authenticate, getUnreadNotificationCount);
router.patch("/notifications/read-all", authenticate, markAllNotificationsAsRead);
router.patch("/notifications/preferences", authenticate, updateMyNotificationPreferences);
router.patch("/notifications/:id/read", authenticate, markNotificationAsRead);

module.exports = router;

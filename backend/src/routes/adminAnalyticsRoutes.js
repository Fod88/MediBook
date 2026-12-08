const express = require("express");
const authenticate = require("../middleware/authenticate");
const authorize = require("../middleware/authorize");
const controller = require("../controllers/adminAnalyticsController");
const router = express.Router();
router.get("/admin/analytics/overview", authenticate, authorize("admin"), controller.overview);
router.get("/admin/analytics/doctors", authenticate, authorize("admin"), controller.doctorPerformance);
module.exports = router;

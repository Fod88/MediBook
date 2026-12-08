const express = require("express");
const authenticate = require("../middleware/authenticate");
const authorize = require("../middleware/authorize");
const controller = require("../controllers/doctorApplicationController");

const router = express.Router();
router.post("/doctor-applications", authenticate, authorize("patient"), controller.submitDoctorApplication);
router.get("/doctor-applications/me", authenticate, authorize("patient", "doctor"), controller.getMyDoctorApplication);
router.get("/admin/doctor-applications", authenticate, authorize("admin"), controller.listDoctorApplications);
router.patch("/admin/doctor-applications/:id", authenticate, authorize("admin"), controller.reviewDoctorApplication);

module.exports = router;

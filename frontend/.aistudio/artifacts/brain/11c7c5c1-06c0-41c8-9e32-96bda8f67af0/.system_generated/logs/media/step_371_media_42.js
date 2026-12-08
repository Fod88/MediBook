const express = require("express");
const authenticate = require("../middleware/authenticate");
const authorize = require("../middleware/authorize");
const {
    createDoctorTimeOff,
    listDoctorTimeOff,
    updateDoctorTimeOff,
    deleteDoctorTimeOff
} = require("../controllers/doctorTimeOffController");

const router = express.Router();
router.post("/doctor/time-off", authenticate, authorize("doctor"), createDoctorTimeOff);
router.get("/doctors/:doctorId/time-off", listDoctorTimeOff);
router.patch("/doctor/time-off/:id", authenticate, authorize("doctor"), updateDoctorTimeOff);
router.delete("/doctor/time-off/:id", authenticate, authorize("doctor"), deleteDoctorTimeOff);
module.exports = router;

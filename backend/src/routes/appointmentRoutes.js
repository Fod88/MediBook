
const express = require("express")
const {
    createAppointment,
    getPatientAppointments,
    getDoctorAppointments,
    getAppointmentDetails,
    cancelAppointment,
    updateAppointmentStatus
}
 = require("../controllers/appointmentController")

const authenticate = require("../middleware/authenticate")
const authorize = require("../middleware/authorize")

const router = express.Router()

// Create Appointment
router.post("/appointments" , authenticate , authorize("patient"), createAppointment)

// Get Patient Appointments
router.get("/patient/appointments" , authenticate , authorize("patient"), getPatientAppointments)

// Get Doctor Appointments
router.get("/doctor/appointments" , authenticate , authorize("doctor"), getDoctorAppointments)

// Get Appointment Details
router.get("/appointments/:id" , authenticate ,authorize("patient", "doctor", "admin"), getAppointmentDetails)

// Cancel Appointment
router.patch("/appointments/:id/cancel" , authenticate , authorize("patient", "doctor") , cancelAppointment)

// Update Appointment Status
router.patch("/doctor/appointments/:id/status" , authenticate , authorize("doctor") , updateAppointmentStatus)


module.exports = router
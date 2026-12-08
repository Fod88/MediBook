const express = require("express")
const {
    createDoctor,
    getDoctors,
    getDoctorById,
    updateDoctor,
    deleteDoctor,
    getMyDoctorProfile,
    updateMyDoctorProfile
}
 = require("../controllers/doctorController")
const authenticate = require("../middleware/authenticate")
const authorize = require("../middleware/authorize")

const router = express.Router()

// TO CREATE NEW DOCTOR
router.post("/admin/doctors" , authenticate , authorize("admin") , createDoctor)

// DOCTOR SELF-SERVICE PROFILE
router.get("/doctor/profile" , authenticate , authorize("doctor") , getMyDoctorProfile)
router.patch("/doctor/profile" , authenticate , authorize("doctor") , updateMyDoctorProfile)

// TO GET DOCTORS
router.get("/doctors" , getDoctors)

// TO GET DOCTORS BY ID
router.get("/doctors/:id" , getDoctorById)

// TO UPDATE DOCTOR
router.patch("/admin/doctors/:id" , authenticate , authorize("admin") , updateDoctor)

// TO DELETE DOCTOR
router.delete("/admin/doctors/:id" , authenticate , authorize("admin") , deleteDoctor)


module.exports = router

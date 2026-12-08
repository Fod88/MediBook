
const express = require("express")
const {
    createAvailability,
    getAvailabilities,
    updateAvailability,
    updateAvailabilityStatus
}
= require("../controllers/availabilityController")

const authenticate = require("../middleware/authenticate")
const authorize = require("../middleware/authorize")

const router = express.Router()

// CREATE NEW AVAIBABLILITY 

router.post("/doctor/availability" , authenticate , authorize("doctor") , createAvailability)

// Get Doctor Availability
router.get("/doctors/:doctorId/availability" , getAvailabilities)

// Update Availability
router.patch("/doctor/availability/:id" , authenticate , authorize("doctor") , updateAvailability)

// Update Availability Status
router.patch("/doctor/availability/:id/status" , authenticate , authorize("doctor") , updateAvailabilityStatus)



module.exports = router


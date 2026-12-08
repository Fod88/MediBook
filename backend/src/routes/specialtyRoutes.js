const express = require("express")
const {
    getSpecialties,
    getAdminSpecialties,
    createSpecialty,
    updateSpecialty,
    updateSpecialtyStatus
} 
= require("../controllers/specialtyController")

const authenticate = require("../middleware/authenticate")
const authorize = require("../middleware/authorize")

const router = express.Router()

// TO GET ALL ACTIVE SPECIALTIES AND FILTER THEM BY NAME
router.get("/specialties" , getSpecialties)
// Admin listing includes inactive specialties so they can be re-enabled.
router.get("/admin/specialties", authenticate, authorize("admin"), getAdminSpecialties)

// TO CREATE NEW SPECIALTY
router.post("/admin/specialties" ,authenticate , authorize("admin") , createSpecialty)

// TO UPDATE NAME OR DESCRIPTION OF A SPECIALTY BY ID
router.patch("/admin/specialties/:id" ,authenticate , authorize("admin") , updateSpecialty)

// TO MAKE SPECIALTY DISACTIVE
router.patch("/admin/specialties/:id/status" ,authenticate , authorize("admin") , updateSpecialtyStatus)



module.exports = router
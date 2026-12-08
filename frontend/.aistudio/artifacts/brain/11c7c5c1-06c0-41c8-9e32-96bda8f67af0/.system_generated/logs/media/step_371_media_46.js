const express = require("express");
const authenticate = require("../middleware/authenticate");
const authorize = require("../middleware/authorize");
const { createReview, listDoctorReviews, listDoctorReviewsForAdmin, setReviewVisibility } = require("../controllers/reviewController");

const router = express.Router();
router.post("/appointments/:id/review", authenticate, authorize("patient"), createReview);
router.get("/doctors/:doctorId/reviews", listDoctorReviews);
router.get("/admin/doctors/:doctorId/reviews", authenticate, authorize("admin"), listDoctorReviewsForAdmin);
router.patch("/admin/reviews/:id/visibility", authenticate, authorize("admin"), setReviewVisibility);
module.exports = router;

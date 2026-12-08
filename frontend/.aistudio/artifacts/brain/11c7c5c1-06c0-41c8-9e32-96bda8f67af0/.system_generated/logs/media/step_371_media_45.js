const express = require("express");
const {
    createPayment,
    getPaymentById,
    getPatientPayments,
    retryPayment,
    refundPayment,
    collectCashPayment,
    handlePaymentWebhook
} = require("../controllers/paymentController");

const authenticate = require("../middleware/authenticate");
const authorize = require("../middleware/authorize");
const { listReconciliationPayments, updateReconciliationStatus } = require("../controllers/adminPaymentController");

const router = express.Router();

// CREATE NEW PAYMENT
router.post("/payments", authenticate, authorize("patient"), createPayment);

// DISPLAY PAYMENT DETAILS BY ID
router.get(
    "/payments/:id",
    authenticate,
    authorize("patient", "doctor", "admin"),
    getPaymentById
);

// DISPLAY PATIENT'S PAYMENT RECORDS
router.get("/patient/payments", authenticate, authorize("patient"), getPatientPayments);

// RETRY PAYMENT
router.post("/payments/:id/retry", authenticate, authorize("patient"), retryPayment);

// REFUND PAYMENT (ADMIN ONLY)
router.post("/payments/:id/refund", authenticate, authorize("admin"), refundPayment);

// RECORD CASH PAYMENT COLLECTION
router.patch(
    "/payments/:id/collect-cash",
    authenticate,
    authorize("doctor", "admin"),
    collectCashPayment
);

// Admin reconciliation queue for late/exception payment outcomes.
router.get("/admin/payments/reconciliation", authenticate, authorize("admin"), listReconciliationPayments);
router.patch("/admin/payments/:id/reconciliation", authenticate, authorize("admin"), updateReconciliationStatus);

// RECEIVE PAYMENT GATEWAY WEBHOOK (provider signature is verified in the Service)
// No JWT middleware here: the provider authenticates using its HMAC signature.
router.post("/payments/webhook/:provider", handlePaymentWebhook);

module.exports = router;

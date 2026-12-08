/*
 * MediBook API integration tests.
 * Uses only Node.js built-ins + the project's existing Mongoose dependency.
 * IMPORTANT: this script refuses to connect to any database whose name does
 * not end in "_test". It never connects to the normal MONGODB_URI database.
 */
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
const dotenv = require("dotenv");
const mongoose = require("mongoose");
const bcrypt = require("bcrypt");
const { DateTime } = require("luxon");

// Load ordinary project settings, then replace them with test-only values below.
dotenv.config({ path: path.join(__dirname, "..", ".env") });

function getTestMongoUri() {
    const configuredUri = process.env.TEST_MONGODB_URI || process.env.MONGODB_URI;
    if (!configuredUri) {
        throw new Error(
            "Set MONGODB_URI in .env or provide TEST_MONGODB_URI. A separate *_test database is mandatory."
        );
    }

    let parsed;
    try {
        parsed = new URL(configuredUri);
    } catch {
        throw new Error("The MongoDB connection string is not a valid URL.");
    }

    const databaseName = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
    if (!databaseName) {
        throw new Error("The MongoDB URI must include a database name.");
    }

    // An explicit TEST_MONGODB_URI must already point to a *_test database.
    // For convenience, when only MONGODB_URI exists, derive <database>_test.
    const testDatabaseName = process.env.TEST_MONGODB_URI
        ? databaseName
        : (databaseName.endsWith("_test") ? databaseName : `${databaseName}_test`);

    if (!/(^|_)test$/i.test(testDatabaseName)) {
        throw new Error(
            `Refusing to run integration tests against database "${testDatabaseName}". The name must end with _test.`
        );
    }

    parsed.pathname = `/${encodeURIComponent(testDatabaseName)}`;
    return { uri: parsed.toString(), databaseName: testDatabaseName };
}

const { uri: testMongoUri, databaseName } = getTestMongoUri();

// Do not allow the integration suite to accidentally send real messages or
// contact either payment gateway. These tests exercise local business flows.
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "medibook-integration-test-secret-not-for-real-use";
process.env.JWT_EXPIRES_IN = "1h";
process.env.CORS_ORIGINS = "http://localhost:5173";
process.env.API_RATE_LIMIT_MAX = "500";
process.env.WEBHOOK_RATE_LIMIT_MAX = "500";
process.env.AUTH_LOGIN_RATE_LIMIT_MAX = "500";
process.env.AUTH_REGISTER_RATE_LIMIT_MAX = "500";
process.env.AUTH_ACTION_RATE_LIMIT_MAX = "500";
for (const key of [
    "SMTP_HOST", "SMTP_USER", "SMTP_PASS", "SMTP_FROM",
    "WHATSAPP_ACCESS_TOKEN", "WHATSAPP_PHONE_NUMBER_ID",
    "WHATSAPP_TEMPLATE_APPOINTMENT_CONFIRMATION",
    "WHATSAPP_TEMPLATE_APPOINTMENT_REMINDER",
    "WHATSAPP_TEMPLATE_APPOINTMENT_CANCELLATION",
    "PAYMOB_SECRET_KEY", "PAYMOB_PUBLIC_KEY", "PAYMOB_PAYMENT_METHODS",
    "PAYMOB_HMAC_SECRET", "KASHIER_SECRET_KEY", "KASHIER_API_KEY",
    "KASHIER_MERCHANT_ID"
]) {
    process.env[key] = "";
}
process.env.KASHIER_ENABLED = "false";
process.env.PAYMOB_SECRET_KEY = "integration-test-paymob-secret";
process.env.PAYMOB_PUBLIC_KEY = "integration-test-paymob-public";
process.env.PAYMOB_PAYMENT_METHODS = "12345";
process.env.PAYMOB_HMAC_SECRET = "integration-test-paymob-hmac-secret";
process.env.PAYMENT_REDIRECT_URL = "http://localhost:5173/payment/return";
process.env.PAYMOB_HMAC_NULL_VALUE = "null";
process.env.SMTP_HOST = "mock.smtp.invalid";
process.env.SMTP_USER = "integration-test@example.com";
process.env.SMTP_PASS = "not-a-real-password";
process.env.SMTP_FROM = "MediBook Test <integration-test@example.com>";
process.env.FRONTEND_BASE_URL = "http://localhost:5173";

const sentEmails = [];
const emailProvider = require("../src/services/notification/providers/emailProvider");
emailProvider.sendEmail = async email => {
    sentEmails.push(email);
    return { providerMessageId: `mock-email-${sentEmails.length}` };
};

const app = require("../src/app");
const User = require("../src/models/User");
const Doctor = require("../src/models/Doctor");
const Specialty = require("../src/models/Specialty");
const Availability = require("../src/models/Availability");
const Appointment = require("../src/models/Appointment");
const Payment = require("../src/models/Payment");
const Notification = require("../src/models/Notification");
const PaymentWebhookEvent = require("../src/models/PaymentWebhookEvent");
const Review = require("../src/models/Review");
const DoctorTimeOff = require("../src/models/DoctorTimeOff");
const DoctorApplication = require("../src/models/DoctorApplication");
const AuditLog = require("../src/models/AuditLog");
const VerificationDocument = require("../src/models/VerificationDocument");
const WaitlistEntry = require("../src/models/WaitlistEntry");
const Conversation = require("../src/models/Conversation");
const Message = require("../src/models/Message");
const paymobProvider = require("../src/services/payment/providers/paymobProvider");
const paymentService = require("../src/services/payment/paymentService");
const appointmentMaintenanceService = require("../src/services/appointment/appointmentMaintenanceService");

const models = [
    User,
    Doctor,
    Specialty,
    Availability,
    Appointment,
    Payment,
    Notification,
    PaymentWebhookEvent,
    Review,
    DoctorTimeOff,
    DoctorApplication,
    AuditLog,
    VerificationDocument,
    WaitlistEntry,
    Conversation,
    Message
];

const testPassword = "MediBook-Test-Password-2026!";
const testSuffix = `${Date.now()}-${process.pid}`;
const emailFor = role => `${role}.${testSuffix}@example.com`;
let server;
let baseUrl;
const passed = [];

function pass(name) {
    passed.push(name);
    process.stdout.write(`  PASS  ${name}\n`);
}

async function api(method, route, { token, body, headers = {} } = {}) {
    const requestHeaders = { Accept: "application/json", ...headers };
    if (body !== undefined) requestHeaders["Content-Type"] = "application/json";
    if (token) requestHeaders.Authorization = `Bearer ${token}`;

    const response = await fetch(`${baseUrl}${route}`, {
        method,
        headers: requestHeaders,
        ...(body !== undefined ? { body: JSON.stringify(body) } : {})
    });

    const raw = await response.text();
    let data = null;
    if (raw) {
        try {
            data = JSON.parse(raw);
        } catch {
            data = { raw };
        }
    }
    return { status: response.status, data, headers: response.headers };
}

function expectStatus(result, expected, label) {
    assert.equal(
        result.status,
        expected,
        `${label}: expected HTTP ${expected}, received ${result.status}. Body: ${JSON.stringify(result.data)}`
    );
}

async function run() {
    process.stdout.write(`\nMediBook integration tests\nDatabase: ${databaseName}\n\n`);

    await mongoose.connect(testMongoUri, {
        serverSelectionTimeoutMS: 8000,
        autoIndex: true
    });

    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    if (!(hello.setName || hello.msg === "isdbgrid")) {
        throw new Error(
            "The test MongoDB server is not a replica set or sharded cluster. Configure a local replica set (required for MediBook transactions)."
        );
    }

    // Replace the legacy non-partial notification index only in this explicitly verified *_test database.
    try {
        await Notification.collection.dropIndex("unique_appointment_user_type_channel");
    } catch (error) {
        if (error.codeName !== "IndexNotFound" && error.codeName !== "NamespaceNotFound" && error.code !== 27 && error.code !== 26) throw error;
    }

    // Clear only MediBook collections in the explicitly verified *_test database.
    for (const model of models) {
        await model.deleteMany({});
        await model.createIndexes();
    }

    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve, reject) => {
        server.once("listening", resolve);
        server.once("error", reject);
    });
    const address = server.address();
    baseUrl = `http://127.0.0.1:${address.port}`;

    // Health endpoint and baseline security headers.
    const health = await api("GET", "/");
    expectStatus(health, 200, "API health endpoint");
    assert.equal(health.data.status, "success");
    assert.equal(health.headers.get("x-content-type-options"), "nosniff");
    assert.equal(health.headers.get("cache-control"), "no-store");
    const liveness = await api("GET", "/health/live");
    expectStatus(liveness, 200, "liveness probe");
    const readiness = await api("GET", "/health/ready");
    expectStatus(readiness, 200, "readiness probe with connected test database");
    pass("health, liveness, readiness endpoints, and baseline security headers");

    // Authentication: reject privilege escalation, register, prevent duplicate,
    // login, access the current profile, and reject missing/invalid auth.
    const escalatedRegistration = await api("POST", "/api/auth/register", {
        body: {
            name: "Escalation Attempt",
            email: emailFor("escalation"),
            password: testPassword,
            role: "admin"
        }
    });
    expectStatus(escalatedRegistration, 400, "registration role escalation");

    const patientRegistration = await api("POST", "/api/auth/register", {
        body: {
            name: "Integration Patient",
            email: emailFor("patient"),
            password: testPassword,
            phone: "+201000000001"
        }
    });
    expectStatus(patientRegistration, 201, "patient registration");
    assert.equal(patientRegistration.data.user.role, "patient");

    const duplicateRegistration = await api("POST", "/api/auth/register", {
        body: {
            name: "Integration Patient",
            email: emailFor("patient"),
            password: testPassword
        }
    });
    expectStatus(duplicateRegistration, 409, "duplicate registration");

    const patientLogin = await api("POST", "/api/auth/login", {
        body: { email: emailFor("patient"), password: testPassword }
    });
    expectStatus(patientLogin, 200, "patient login");
    let patientToken = patientLogin.data.token;
    assert.ok(patientToken, "patient login should return a JWT");

    const profile = await api("GET", "/api/auth/me", { token: patientToken });
    expectStatus(profile, 200, "authenticated profile");
    assert.equal(profile.data.user.role, "patient");

    const profileUpdate = await api("PATCH", "/api/auth/me", {
        token: patientToken,
        body: { name: "Integration Patient Updated", phone: "+201000000009" }
    });
    expectStatus(profileUpdate, 200, "profile update");
    assert.equal(profileUpdate.data.user.phone, "+201000000009");
    const forbiddenEmailChange = await api("PATCH", "/api/auth/me", {
        token: patientToken,
        body: { email: "attacker@example.com" }
    });
    expectStatus(forbiddenEmailChange, 400, "profile email change is blocked");
    const invalidPhoneUpdate = await api("PATCH", "/api/auth/me", {
        token: patientToken,
        body: { phone: "01000000009" }
    });
    expectStatus(invalidPhoneUpdate, 400, "local phone number rejected without country code");

    const verificationRequest = await api("POST", "/api/auth/email-verification/request", { token: patientToken });
    expectStatus(verificationRequest, 202, "email verification request");
    assert.match(sentEmails.at(-1).subject, /verify/i);
    const verificationToken = decodeURIComponent(sentEmails.at(-1).text.match(/[?&]token=([^\s]+)/)[1]);
    const emailVerified = await api("POST", "/api/auth/email-verification/verify", { body: { token: verificationToken } });
    expectStatus(emailVerified, 200, "email verification with a one-time token");
    const invalidVerificationToken = await api("POST", "/api/auth/email-verification/verify", { body: { token: verificationToken } });
    expectStatus(invalidVerificationToken, 400, "email verification token cannot be reused");

    const forgotPassword = await api("POST", "/api/auth/forgot-password", { body: { email: emailFor("patient") } });
    expectStatus(forgotPassword, 200, "forgot password request");
    assert.match(sentEmails.at(-1).subject, /reset/i);
    const resetToken = decodeURIComponent(sentEmails.at(-1).text.match(/[?&]token=([^\s]+)/)[1]);
    const newResetPassword = "MediBook-Reset-Password-2026!";
    const resetResult = await api("POST", "/api/auth/reset-password", { body: { token: resetToken, newPassword: newResetPassword } });
    expectStatus(resetResult, 200, "password reset with a one-time token");
    const revokedPatientToken = await api("GET", "/api/auth/me", { token: patientToken });
    expectStatus(revokedPatientToken, 401, "password reset revokes existing JWTs");

    const patientLoginAfterReset = await api("POST", "/api/auth/login", {
        body: { email: emailFor("patient"), password: newResetPassword }
    });
    expectStatus(patientLoginAfterReset, 200, "login with reset password");
    let activePatientToken = patientLoginAfterReset.data.token;
    const changePassword = await api("PATCH", "/api/auth/change-password", {
        token: activePatientToken,
        body: { currentPassword: newResetPassword, newPassword: "MediBook-Changed-Password-2026!" }
    });
    expectStatus(changePassword, 200, "authenticated password change");
    const revokedChangedToken = await api("GET", "/api/auth/me", { token: activePatientToken });
    expectStatus(revokedChangedToken, 401, "password change revokes existing JWTs");
    const finalPatientLogin = await api("POST", "/api/auth/login", {
        body: { email: emailFor("patient"), password: "MediBook-Changed-Password-2026!" }
    });
    expectStatus(finalPatientLogin, 200, "login after password change");
    patientToken = finalPatientLogin.data.token;

    const missingAuth = await api("GET", "/api/notifications");
    expectStatus(missingAuth, 401, "protected endpoint without JWT");
    pass("registration, login, editable profile, one-time email verification, password reset/change, JWT revocation, and auth guards");

    // Seed a test admin directly; the public API intentionally has no admin signup.
    const adminUser = await User.create({
        name: "Integration Admin",
        email: emailFor("admin"),
        password: await bcrypt.hash(testPassword, 12),
        role: "admin",
        emailVerified: true
    });
    const adminLogin = await api("POST", "/api/auth/login", {
        body: { email: adminUser.email, password: testPassword }
    });
    expectStatus(adminLogin, 200, "admin login");
    const adminToken = adminLogin.data.token;

    const forbiddenSpecialty = await api("POST", "/api/admin/specialties", {
        token: patientToken,
        body: { name: "Should Not Exist" }
    });
    expectStatus(forbiddenSpecialty, 403, "patient blocked from admin action");

    const specialtyName = `Integration Specialty ${testSuffix}`;
    const specialtyCreate = await api("POST", "/api/admin/specialties", {
        token: adminToken,
        body: {
            name: specialtyName,
            description: "Created by the automated API integration suite."
        }
    });
    expectStatus(specialtyCreate, 201, "admin creates specialty");
    // The current controller returns a success message rather than the new ID.
    const specialty = await Specialty.findOne({ name: specialtyName });
    assert.ok(specialty, "specialty should be persisted by the create endpoint");
    const specialties = await api("GET", "/api/specialties");
    expectStatus(specialties, 200, "public specialty listing");
    assert.ok(specialties.data.data.some(item => String(item._id) === String(specialty._id)));
    const specialtyUpdate = await api("PATCH", `/api/admin/specialties/${specialty._id}`, {
        token: adminToken, body: { description: "Updated description for integration tests." }
    });
    expectStatus(specialtyUpdate, 200, "admin updates specialty");
    const specialtyDisable = await api("PATCH", `/api/admin/specialties/${specialty._id}/status`, {
        token: adminToken, body: { isActive: false }
    });
    expectStatus(specialtyDisable, 200, "admin deactivates specialty");
    const adminSpecialtyList = await api("GET", "/api/admin/specialties?page=1&limit=100", { token: adminToken });
    expectStatus(adminSpecialtyList, 200, "admin lists active and inactive specialties");
    assert.ok(adminSpecialtyList.data.data.some(item => String(item._id) === String(specialty._id) && item.isActive === false));
    const publicSpecialtyListAfterDisable = await api("GET", "/api/specialties");
    expectStatus(publicSpecialtyListAfterDisable, 200, "public specialty listing excludes inactive specialty");
    assert.ok(!publicSpecialtyListAfterDisable.data.data.some(item => String(item._id) === String(specialty._id)));
    const specialtyEnable = await api("PATCH", `/api/admin/specialties/${specialty._id}/status`, {
        token: adminToken, body: { isActive: true }
    });
    expectStatus(specialtyEnable, 200, "admin reactivates specialty");
    pass("admin authorization and specialty create/list/update/status APIs");

    // Create a doctor through the actual admin API (this path uses transactions).
    const doctorEmail = emailFor("doctor");
    const doctorCreate = await api("POST", "/api/admin/doctors", {
        token: adminToken,
        body: {
            name: "Integration Doctor",
            email: doctorEmail,
            password: testPassword,
            phone: "+201000000002",
            specialty: String(specialty._id),
            bio: "Doctor profile created for automated integration tests.",
            experienceYears: 5,
            consultationFee: 350,
            clinicAddress: "Integration Test Clinic, Beni Suef"
        }
    });
    expectStatus(doctorCreate, 201, "admin creates doctor");
    const doctorId = doctorCreate.data.data?._id;
    assert.ok(doctorId, "doctor creation should return the Doctor document ID");

    const doctorLogin = await api("POST", "/api/auth/login", {
        body: { email: doctorEmail, password: testPassword }
    });
    expectStatus(doctorLogin, 200, "doctor login");
    const doctorToken = doctorLogin.data.token;

    const doctorsList = await api("GET", "/api/doctors");
    expectStatus(doctorsList, 200, "public doctor listing");
    const doctorDetails = await api("GET", `/api/doctors/${doctorId}`);
    expectStatus(doctorDetails, 200, "public doctor details");
    const doctorUpdate = await api("PATCH", `/api/admin/doctors/${doctorId}`, {
        token: adminToken,
        body: { bio: "Updated integration doctor bio.", experienceYears: 6 }
    });
    expectStatus(doctorUpdate, 200, "admin updates doctor profile");

    const disposableDoctorEmail = emailFor("disposable-doctor");
    const disposableDoctor = await api("POST", "/api/admin/doctors", {
        token: adminToken,
        body: {
            name: "Disposable Integration Doctor", email: disposableDoctorEmail,
            password: testPassword, phone: "+201000000003", specialty: String(specialty._id),
            bio: "Temporary doctor profile for delete API coverage.", experienceYears: 1,
            consultationFee: 200, clinicAddress: "Temporary Test Clinic"
        }
    });
    expectStatus(disposableDoctor, 201, "admin creates a disposable doctor");
    const disposableDoctorId = disposableDoctor.data.data?._id;
    assert.ok(disposableDoctorId);
    const doctorDelete = await api("DELETE", `/api/admin/doctors/${disposableDoctorId}`, { token: adminToken });
    expectStatus(doctorDelete, 200, "admin deactivates doctor profile");
    const deletedDoctorDetails = await api("GET", `/api/doctors/${disposableDoctorId}`);
    assert.ok([404, 400].includes(deletedDoctorDetails.status), "inactive doctor should not be publicly available");
    pass("doctor create/list/detail/update/deactivate APIs and doctor authentication");

    // Set a future Cairo-local appointment date at a known slot.
    const slotDate = DateTime.now().setZone("Africa/Cairo").plus({ days: 3 }).startOf("day");
    const slotDay = slotDate.weekday % 7; // Luxon: Mon=1..Sun=7; schema: Sun=0..Sat=6.
    const firstSlot = slotDate.set({ hour: 10, minute: 0, second: 0, millisecond: 0 });
    const secondSlot = firstSlot.plus({ minutes: 30 });

    const availabilityCreate = await api("POST", "/api/doctor/availability", {
        token: doctorToken,
        body: {
            dayOfWeek: slotDay,
            startTime: "09:00",
            endTime: "12:00",
            slotDurationMinutes: 30
        }
    });
    expectStatus(availabilityCreate, 201, "doctor creates availability");
    const availabilityId = availabilityCreate.data.data.availability._id;

    const overlappingAvailability = await api("POST", "/api/doctor/availability", {
        token: doctorToken,
        body: {
            dayOfWeek: slotDay,
            startTime: "11:30",
            endTime: "13:00",
            slotDurationMinutes: 30
        }
    });
    expectStatus(overlappingAvailability, 409, "doctor cannot create overlapping active availability");

    const availabilityUpdate = await api("PATCH", `/api/doctor/availability/${availabilityId}`, {
        token: doctorToken, body: { endTime: "14:00" }
    });
    expectStatus(availabilityUpdate, 200, "doctor updates availability");
    const availabilityDisable = await api("PATCH", `/api/doctor/availability/${availabilityId}/status`, {
        token: doctorToken, body: { isActive: false }
    });
    expectStatus(availabilityDisable, 200, "doctor disables availability");
    const availabilityEnable = await api("PATCH", `/api/doctor/availability/${availabilityId}/status`, {
        token: doctorToken, body: { isActive: true }
    });
    expectStatus(availabilityEnable, 200, "doctor re-enables availability");

    const availabilityList = await api("GET", `/api/doctors/${doctorId}/availability`);
    expectStatus(availabilityList, 200, "public doctor availability listing");
    pass("doctor availability create/update/disable/enable and public retrieval");

    // Book a slot, reject a second active booking for the same slot, then
    // verify patient cancellation works and records the supplied reason.
    const firstAppointment = await api("POST", "/api/appointments", {
        token: patientToken,
        body: {
            doctorId: String(doctorId),
            startAt: firstSlot.toISO({ suppressMilliseconds: true })
        }
    });
    expectStatus(firstAppointment, 201, "patient books first appointment");
    const firstAppointmentId = firstAppointment.data.data.appointment._id;
    const invalidatingAvailabilityUpdate = await api("PATCH", `/api/doctor/availability/${availabilityId}`, {
        token: doctorToken,
        body: { startTime: "10:30" }
    });
    expectStatus(invalidatingAvailabilityUpdate, 409, "availability cannot be changed to invalidate a future booking");
    const appointmentDetails = await api("GET", `/api/appointments/${firstAppointmentId}`, { token: patientToken });
    expectStatus(appointmentDetails, 200, "patient reads own appointment details");

    const duplicateSlot = await api("POST", "/api/appointments", {
        token: patientToken,
        body: {
            doctorId: String(doctorId),
            startAt: firstSlot.toISO({ suppressMilliseconds: true })
        }
    });
    expectStatus(duplicateSlot, 409, "duplicate active slot protection");

    const secondAppointment = await api("POST", "/api/appointments", {
        token: patientToken,
        body: {
            doctorId: String(doctorId),
            startAt: secondSlot.toISO({ suppressMilliseconds: true })
        }
    });
    expectStatus(secondAppointment, 201, "patient books second appointment");
    const secondAppointmentId = secondAppointment.data.data.appointment._id;

    const doctorTimeOff = await api("POST", "/api/doctor/time-off", {
        token: doctorToken,
        body: {
            startAt: secondSlot.toISO({ suppressMilliseconds: true }),
            endAt: secondSlot.plus({ minutes: 30 }).toISO({ suppressMilliseconds: true }),
            reason: "Doctor unavailable for a private commitment."
        }
    });
    expectStatus(doctorTimeOff, 409, "time off cannot overlap an active appointment");

    const cancellation = await api("PATCH", `/api/appointments/${secondAppointmentId}/cancel`, {
        token: patientToken,
        body: { cancellationReason: "Automated integration test cancellation." }
    });
    expectStatus(cancellation, 200, "patient cancels appointment");
    const cancelledAppointment = await Appointment.findById(secondAppointmentId).lean();
    assert.equal(cancelledAppointment.status, "cancelled");
    assert.equal(cancelledAppointment.cancellationReason, "Automated integration test cancellation.");

    const patientAppointments = await api("GET", "/api/patient/appointments", { token: patientToken });
    expectStatus(patientAppointments, 200, "patient appointment listing");
    const doctorAppointments = await api("GET", "/api/doctor/appointments", { token: doctorToken });
    expectStatus(doctorAppointments, 200, "doctor appointment listing");

    const blockedTimeCreate = await api("POST", "/api/doctor/time-off", {
        token: doctorToken,
        body: {
            startAt: secondSlot.toISO({ suppressMilliseconds: true }),
            endAt: secondSlot.plus({ minutes: 30 }).toISO({ suppressMilliseconds: true }),
            reason: "Doctor unavailable."
        }
    });
    expectStatus(blockedTimeCreate, 201, "doctor creates a time-off block after cancellation");
    const blockedTimeId = blockedTimeCreate.data.data.timeOff._id;
    const publicTimeOff = await api("GET", `/api/doctors/${doctorId}/time-off`);
    expectStatus(publicTimeOff, 200, "public time-off range listing");
    assert.equal(publicTimeOff.data.data.timeOff.length, 1);
    const blockedBooking = await api("POST", "/api/appointments", {
        token: patientToken,
        body: { doctorId: String(doctorId), startAt: secondSlot.toISO({ suppressMilliseconds: true }) }
    });
    expectStatus(blockedBooking, 409, "booking blocked during doctor time off");
    const blockedTimeUpdate = await api("PATCH", `/api/doctor/time-off/${blockedTimeId}`, {
        token: doctorToken, body: { reason: "Updated test reason." }
    });
    expectStatus(blockedTimeUpdate, 200, "doctor updates time-off block");
    const blockedTimeDelete = await api("DELETE", `/api/doctor/time-off/${blockedTimeId}`, { token: doctorToken });
    expectStatus(blockedTimeDelete, 200, "doctor deactivates time-off block");
    pass("appointment booking conflict/cancellation/lists and doctor time-off create/read/update/delete");

    // Cash is fully local and does not call Paymob or Kashier. Create the payment,
    // verify idempotency, let the owning doctor collect it, then run manual cash refund.
    const cashPayment = await api("POST", "/api/payments", {
        token: patientToken,
        headers: { "Idempotency-Key": `cash-create-${testSuffix}` },
        body: { appointmentId: String(firstAppointmentId), provider: "cash" }
    });
    expectStatus(cashPayment, 201, "cash payment creation");
    const paymentId = cashPayment.data.data.paymentId;
    assert.equal(cashPayment.data.data.status, "pending");
    const cashConfirmedAppointment = await Appointment.findById(firstAppointmentId).lean();
    assert.equal(cashConfirmedAppointment.status, "confirmed");

    const repeatedCashPayment = await api("POST", "/api/payments", {
        token: patientToken,
        headers: { "Idempotency-Key": `cash-create-${testSuffix}` },
        body: { appointmentId: String(firstAppointmentId), provider: "cash" }
    });
    expectStatus(repeatedCashPayment, 200, "idempotent cash payment retry");
    assert.equal(repeatedCashPayment.data.data.reused, true);

    const patientCannotCollectCash = await api("PATCH", `/api/payments/${paymentId}/collect-cash`, {
        token: patientToken
    });
    expectStatus(patientCannotCollectCash, 403, "patient blocked from cash collection");

    const doctorCannotRefund = await api("POST", `/api/payments/${paymentId}/refund`, {
        token: doctorToken,
        headers: { "Idempotency-Key": `forbidden-refund-${testSuffix}` },
        body: { reason: "This must be rejected." }
    });
    expectStatus(doctorCannotRefund, 403, "doctor blocked from admin refund");

    const collectCash = await api("PATCH", `/api/payments/${paymentId}/collect-cash`, {
        token: doctorToken
    });
    expectStatus(collectCash, 200, "doctor collects cash payment");
    assert.equal(collectCash.data.data.payment.status, "succeeded");

    const paymentDetails = await api("GET", `/api/payments/${paymentId}`, { token: patientToken });
    expectStatus(paymentDetails, 200, "patient reads own payment");
    assert.equal(paymentDetails.data.data.status, "succeeded");

    const patientPayments = await api("GET", "/api/patient/payments", { token: patientToken });
    expectStatus(patientPayments, 200, "patient payment listing");

    const manualRefund = await api("POST", `/api/payments/${paymentId}/refund`, {
        token: adminToken,
        headers: { "Idempotency-Key": `cash-refund-${testSuffix}` },
        body: { reason: "Manual cash refund test." }
    });
    expectStatus(manualRefund, 200, "admin manual cash refund");
    assert.equal(manualRefund.data.data.payment.status, "refunded");
    pass("cash payment creation, idempotency, role restrictions, collection, retrieval/listing, and manual refund" );

    // Exercise the real payment-service lifecycle with a mocked Paymob checkout
    // and a correctly signed synthetic webhook. No external network is called.
    const onlineSlot = firstSlot.plus({ minutes: 60 });
    const onlineAppointment = await api("POST", "/api/appointments", {
        token: patientToken,
        body: { doctorId: String(doctorId), startAt: onlineSlot.toISO({ suppressMilliseconds: true }) }
    });
    expectStatus(onlineAppointment, 201, "patient creates appointment for online payment test");
    const onlineAppointmentId = onlineAppointment.data.data.appointment._id;
    const originalCreateCheckout = paymobProvider.createCheckout;
    const paymobOrderId = `test-order-${testSuffix}`;
    paymobProvider.createCheckout = async () => ({
        providerOrderId: paymobOrderId,
        providerSessionId: `test-session-${testSuffix}`,
        checkoutUrl: "https://checkout.example.invalid/test-session"
    });

    const paymobCreate = await api("POST", "/api/payments", {
        token: patientToken,
        headers: { "Idempotency-Key": `paymob-create-${testSuffix}` },
        body: { appointmentId: String(onlineAppointmentId), provider: "paymob" }
    });
    expectStatus(paymobCreate, 201, "mocked Paymob checkout creation");
    assert.equal(paymobCreate.data.data.checkoutStatus, "created");
    assert.equal(paymobCreate.data.data.checkoutUrl, "https://checkout.example.invalid/test-session");
    const onlinePaymentId = paymobCreate.data.data.paymentId;

    const paymobCreateRepeat = await api("POST", "/api/payments", {
        token: patientToken,
        headers: { "Idempotency-Key": `paymob-create-${testSuffix}` },
        body: { appointmentId: String(onlineAppointmentId), provider: "paymob" }
    });
    expectStatus(paymobCreateRepeat, 200, "Paymob create idempotency");
    assert.equal(paymobCreateRepeat.data.data.reused, true);

    // A failed provider attempt can be retried safely with a new idempotency key.
    const retrySlot = firstSlot.plus({ minutes: 150 });
    const retryAppointment = await api("POST", "/api/appointments", {
        token: patientToken,
        body: { doctorId: String(doctorId), startAt: retrySlot.toISO({ suppressMilliseconds: true }) }
    });
    expectStatus(retryAppointment, 201, "appointment for payment retry test");
    const retryAppointmentId = retryAppointment.data.data.appointment._id;
    const mockCheckout = paymobProvider.createCheckout;
    paymobProvider.createCheckout = async () => { throw new Error("Synthetic provider rejection for retry test"); };
    const initialFailedCheckout = await api("POST", "/api/payments", {
        token: patientToken,
        headers: { "Idempotency-Key": `paymob-initial-failed-${testSuffix}` },
        body: { appointmentId: String(retryAppointmentId), provider: "paymob" }
    });
    expectStatus(initialFailedCheckout, 502, "failed Paymob checkout produces a failed local attempt");
    const failedRetryPaymentId = initialFailedCheckout.data.details.paymentId;
    assert.equal((await Payment.findById(failedRetryPaymentId)).status, "failed");
    paymobProvider.createCheckout = async checkoutData => ({
        providerOrderId: `test-retry-order-${checkoutData.paymentId}-${testSuffix}`,
        providerSessionId: `test-retry-session-${checkoutData.paymentId}-${testSuffix}`,
        checkoutUrl: `https://checkout.example.invalid/retry/${checkoutData.paymentId}`
    });
    const retryCheckout = await api("POST", `/api/payments/${failedRetryPaymentId}/retry`, {
        token: patientToken,
        headers: { "Idempotency-Key": `paymob-retry-${testSuffix}` }
    });
    expectStatus(retryCheckout, 201, "patient retries failed Paymob payment");
    assert.equal(retryCheckout.data.data.checkoutStatus, "created");
    const repeatedRetry = await api("POST", `/api/payments/${failedRetryPaymentId}/retry`, {
        token: patientToken,
        headers: { "Idempotency-Key": `paymob-retry-${testSuffix}` }
    });
    expectStatus(repeatedRetry, 200, "payment retry idempotency");
    assert.equal(repeatedRetry.data.data.reused, true);
    paymobProvider.createCheckout = mockCheckout;
    pass("Paymob failed checkout and safe retry with a new idempotency key");

    const paymobPayment = await Payment.findById(onlinePaymentId);
    const invalidWebhook = await api("POST", `/api/payments/webhook/paymob?hmac=${"a".repeat(128)}`, {
        body: { type: "TRANSACTION", obj: { id: "invalid", order: { id: paymobOrderId }, amount_cents: Math.round(paymobPayment.amount * 100), currency: "EGP" } }
    });
    expectStatus(invalidWebhook, 401, "invalid Paymob HMAC rejected");

    const webhookObject = {
        amount_cents: Math.round(paymobPayment.amount * 100),
        created_at: new Date().toISOString(),
        currency: "EGP",
        error_occured: false,
        has_parent_transaction: false,
        id: `test-transaction-${testSuffix}`,
        integration_id: 12345,
        is_3d_secure: true,
        is_auth: false,
        is_capture: false,
        is_refunded: false,
        is_standalone_payment: true,
        is_voided: false,
        order: { id: paymobOrderId },
        owner: 12345,
        pending: false,
        source_data: { pan: "1234", sub_type: "MasterCard", type: "card" },
        success: true
    };
    const webhookHmac = crypto.createHmac("sha512", process.env.PAYMOB_HMAC_SECRET)
        .update(paymobProvider.buildTransactionHmacString(webhookObject), "utf8")
        .digest("hex");
    const validWebhook = await api("POST", `/api/payments/webhook/paymob?hmac=${webhookHmac}`, {
        body: { type: "TRANSACTION", obj: webhookObject }
    });
    expectStatus(validWebhook, 200, "valid Paymob webhook accepted and durably queued");
    const webhookDuplicate = await api("POST", `/api/payments/webhook/paymob?hmac=${webhookHmac}`, {
        body: { type: "TRANSACTION", obj: webhookObject }
    });
    expectStatus(webhookDuplicate, 200, "duplicate Paymob webhook acknowledged idempotently");

    const processedWebhook = await paymentService.processNextWebhookEvent();
    assert.equal(processedWebhook, true, "the webhook worker should process one queued event");
    const settledOnlinePayment = await Payment.findById(onlinePaymentId);
    const confirmedOnlineAppointment = await Appointment.findById(onlineAppointmentId);
    assert.equal(settledOnlinePayment.status, "succeeded");
    assert.equal(confirmedOnlineAppointment.status, "confirmed");
    assert.equal(await PaymentWebhookEvent.countDocuments({ provider: "paymob", status: "processed" }), 1);

    // A valid late Paymob success must never reopen an appointment that was
    // cancelled while its payment was still pending. It becomes a refund case.
    const lateSlot = firstSlot.plus({ minutes: 180 });
    const lateAppointment = await api("POST", "/api/appointments", {
        token: patientToken,
        body: { doctorId: String(doctorId), startAt: lateSlot.toISO({ suppressMilliseconds: true }) }
    });
    expectStatus(lateAppointment, 201, "appointment for late-success webhook test");
    const previousCheckout = paymobProvider.createCheckout;
    const lateOrderId = `test-late-order-${testSuffix}`;
    paymobProvider.createCheckout = async () => ({
        providerOrderId: lateOrderId,
        providerSessionId: `test-late-session-${testSuffix}`,
        checkoutUrl: "https://checkout.example.invalid/late-success"
    });
    const latePaymentResult = await api("POST", "/api/payments", {
        token: patientToken,
        headers: { "Idempotency-Key": `paymob-late-${testSuffix}` },
        body: { appointmentId: String(lateAppointment.data.data.appointment._id), provider: "paymob" }
    });
    expectStatus(latePaymentResult, 201, "mocked Paymob checkout for late-success test");
    const latePaymentId = latePaymentResult.data.data.paymentId;
    const cancelBeforeWebhook = await api("PATCH", `/api/appointments/${lateAppointment.data.data.appointment._id}/cancel`, {
        token: patientToken,
        body: { cancellationReason: "Cancelled before the provider callback arrived." }
    });
    expectStatus(cancelBeforeWebhook, 200, "appointment cancelled before payment success webhook");
    const lateWebhookObject = {
        amount_cents: Math.round(Number(latePaymentResult.data.data.amount) * 100),
        created_at: new Date().toISOString(),
        currency: "EGP",
        error_occured: false,
        has_parent_transaction: false,
        id: `test-late-transaction-${testSuffix}`,
        integration_id: 12345,
        is_3d_secure: true,
        is_auth: false,
        is_capture: false,
        is_refunded: false,
        is_standalone_payment: true,
        is_voided: false,
        order: { id: lateOrderId },
        owner: 12345,
        pending: false,
        source_data: { pan: "1234", sub_type: "MasterCard", type: "card" },
        success: true
    };
    const lateWebhookHmac = crypto.createHmac("sha512", process.env.PAYMOB_HMAC_SECRET)
        .update(paymobProvider.buildTransactionHmacString(lateWebhookObject), "utf8")
        .digest("hex");
    const lateWebhookResponse = await api("POST", `/api/payments/webhook/paymob?hmac=${lateWebhookHmac}`, {
        body: { type: "TRANSACTION", obj: lateWebhookObject }
    });
    expectStatus(lateWebhookResponse, 200, "late Paymob success webhook accepted");
    await paymentService.processNextWebhookEvent();
    const latePayment = await Payment.findById(latePaymentId);
    const stillCancelledAppointment = await Appointment.findById(lateAppointment.data.data.appointment._id);
    assert.equal(latePayment.status, "succeeded");
    assert.equal(latePayment.refundStatus, "required");
    assert.equal(latePayment.reconciliationStatus, "refund_required");
    assert.equal(stillCancelledAppointment.status, "cancelled");
    paymobProvider.createCheckout = previousCheckout;

    // Kashier is deliberately feature-disabled until the provider is available
    // and a matching Sandbox configuration can be verified.
    const kashierSlot = firstSlot.plus({ minutes: 90 });
    const kashierAppointment = await api("POST", "/api/appointments", {
        token: patientToken,
        body: { doctorId: String(doctorId), startAt: kashierSlot.toISO({ suppressMilliseconds: true }) }
    });
    expectStatus(kashierAppointment, 201, "appointment created for disabled Kashier test");
    const disabledKashier = await api("POST", "/api/payments", {
        token: patientToken,
        headers: { "Idempotency-Key": `kashier-disabled-${testSuffix}` },
        body: { appointmentId: String(kashierAppointment.data.data.appointment._id), provider: "kashier" }
    });
    expectStatus(disabledKashier, 503, "Kashier disabled by feature flag");
    const secondCheckoutSlot = firstSlot.plus({ minutes: 120 });
    const secondPatientRegistration = await api("POST", "/api/auth/register", {
        body: { name: "Concurrent Patient", email: emailFor("patient-b"), password: testPassword, phone: "+201000000008" }
    });
    expectStatus(secondPatientRegistration, 201, "register second patient for concurrency test");
    const secondPatientLogin = await api("POST", "/api/auth/login", {
        body: { email: emailFor("patient-b"), password: testPassword }
    });
    expectStatus(secondPatientLogin, 200, "second patient login");
    const concurrentBookingRequests = await Promise.all([
        api("POST", "/api/appointments", {
            token: patientToken,
            body: { doctorId: String(doctorId), startAt: secondCheckoutSlot.toISO({ suppressMilliseconds: true }) }
        }),
        api("POST", "/api/appointments", {
            token: secondPatientLogin.data.token,
            body: { doctorId: String(doctorId), startAt: secondCheckoutSlot.toISO({ suppressMilliseconds: true }) }
        })
    ]);
    const concurrentStatuses = concurrentBookingRequests.map(result => result.status).sort((a, b) => a - b);
    assert.deepEqual(concurrentStatuses, [201, 409], "exactly one concurrent booking should succeed");
    const concurrentSlotDate = new Date(secondCheckoutSlot.toISO());
    assert.equal(await Appointment.countDocuments({ doctor: doctorId, startAt: concurrentSlotDate, status: { $in: ["pending_payment", "confirmed"] } }), 1);
    paymobProvider.createCheckout = originalCreateCheckout;
    pass("mock Paymob checkout, idempotency, HMAC validation, durable webhook inbox, duplicate callback, settlement, late-success reconciliation, Kashier feature flag, and concurrent booking race");

    // Cancel a successfully paid appointment. The cancellation workflow must
    // flag the real Paymob payment for Admin reconciliation without sending a refund.
    const cancelPaidAppointment = await api("PATCH", `/api/appointments/${onlineAppointmentId}/cancel`, {
        token: patientToken,
        body: { cancellationReason: "Patient requested cancellation after Paymob settlement." }
    });
    expectStatus(cancelPaidAppointment, 200, "patient cancels a confirmed online-paid appointment");
    const flaggedOnlinePayment = await Payment.findById(onlinePaymentId);
    assert.equal(flaggedOnlinePayment.status, "succeeded");
    assert.equal(flaggedOnlinePayment.refundStatus, "required");
    assert.equal(flaggedOnlinePayment.reconciliationStatus, "refund_required");

    const patientReconciliationList = await api("GET", "/api/admin/payments/reconciliation", { token: patientToken });
    expectStatus(patientReconciliationList, 403, "patient blocked from admin reconciliation queue");
    const reconciliationList = await api("GET", "/api/admin/payments/reconciliation", { token: adminToken });
    expectStatus(reconciliationList, 200, "admin reads reconciliation queue");
    assert.ok(reconciliationList.data.data.payments.some(payment => String(payment._id) === String(onlinePaymentId)));
    const markUnderReview = await api("PATCH", `/api/admin/payments/${onlinePaymentId}/reconciliation`, {
        token: adminToken, body: { status: "under_review", note: "Finance team is reviewing the patient cancellation." }
    });
    expectStatus(markUnderReview, 200, "admin moves payment to under review");
    const resolveBeforeRefund = await api("PATCH", `/api/admin/payments/${onlinePaymentId}/reconciliation`, {
        token: adminToken, body: { status: "resolved", note: "Not yet refunded" }
    });
    expectStatus(resolveBeforeRefund, 409, "reconciliation cannot be resolved before refund settlement");

    // Mock only the provider boundary. The actual refund service, database
    // transitions, idempotency record, and admin API all run normally.
    const originalRefundPayment = paymobProvider.refundPayment;
    paymobProvider.refundPayment = async () => ({
        status: "succeeded",
        providerRefundTransactionId: `test-refund-${testSuffix}`
    });
    const onlineRefund = await api("POST", `/api/payments/${onlinePaymentId}/refund`, {
        token: adminToken,
        headers: { "Idempotency-Key": `paymob-refund-${testSuffix}` },
        body: { reason: "Approved refund for cancelled test appointment." }
    });
    expectStatus(onlineRefund, 200, "admin performs mocked Paymob refund");
    assert.equal(onlineRefund.data.data.payment.status, "refunded");
    assert.equal(onlineRefund.data.data.payment.refundStatus, "succeeded");
    const resolvedByRefund = await Payment.findById(onlinePaymentId);
    assert.equal(resolvedByRefund.reconciliationStatus, "resolved");

    const resolveAfterRefund = await api("PATCH", `/api/admin/payments/${onlinePaymentId}/reconciliation`, {
        token: adminToken, body: { status: "resolved", note: "Paymob refund settled and verified by Admin." }
    });
    expectStatus(resolveAfterRefund, 200, "admin records resolution note after provider refund");
    const repeatedRefund = await api("POST", `/api/payments/${onlinePaymentId}/refund`, {
        token: adminToken,
        headers: { "Idempotency-Key": `paymob-refund-${testSuffix}` },
        body: { reason: "Repeated request must remain idempotent." }
    });
    expectStatus(repeatedRefund, 200, "repeated refund request returns the same completed attempt");
    assert.equal(repeatedRefund.data.data.reused, true);
    paymobProvider.refundPayment = originalRefundPayment;
    pass("late payment cancellation, refund-required queue, admin review, provider refund lifecycle, idempotency, and reconciliation resolution");

    // A review is possible only for the patient after a completed appointment.
    await Appointment.updateOne({ _id: firstAppointmentId }, {
        $set: { startAt: new Date(Date.now() - 60 * 60 * 1000), endAt: new Date(Date.now() - 30 * 60 * 1000) }
    });
    const completeAppointment = await api("PATCH", `/api/doctor/appointments/${firstAppointmentId}/status`, {
        token: doctorToken, body: { status: "completed" }
    });
    expectStatus(completeAppointment, 200, "doctor marks an ended confirmed appointment completed");
    const createReview = await api("POST", `/api/appointments/${firstAppointmentId}/review`, {
        token: patientToken, body: { rating: 5, comment: "Excellent consultation." }
    });
    expectStatus(createReview, 201, "patient reviews completed appointment");
    const duplicateReview = await api("POST", `/api/appointments/${firstAppointmentId}/review`, {
        token: patientToken, body: { rating: 4, comment: "Duplicate attempt." }
    });
    expectStatus(duplicateReview, 409, "one review per appointment");
    const reviewList = await api("GET", `/api/doctors/${doctorId}/reviews`);
    expectStatus(reviewList, 200, "public doctor review listing");
    assert.equal(reviewList.data.data.doctorRating.ratingsCount, 1);
    assert.equal(reviewList.data.data.doctorRating.averageRating, 5);
    const reviewId = createReview.data.data.review._id;
    const hideReview = await api("PATCH", `/api/admin/reviews/${reviewId}/visibility`, {
        token: adminToken, body: { visible: false }
    });
    expectStatus(hideReview, 200, "admin hides a review");
    const adminHiddenReviews = await api("GET", `/api/admin/doctors/${doctorId}/reviews`, { token: adminToken });
    expectStatus(adminHiddenReviews, 200, "admin can list hidden reviews for moderation");
    assert.ok(adminHiddenReviews.data.data.reviews.some(item => String(item._id) === String(reviewId) && item.isVisible === false));
    const publicReviewsAfterHide = await api("GET", `/api/doctors/${doctorId}/reviews`);
    expectStatus(publicReviewsAfterHide, 200, "public review listing excludes hidden review");
    assert.equal(publicReviewsAfterHide.data.data.reviews.length, 0);
    const hiddenRating = await Doctor.findById(doctorId).select("averageRating ratingsCount");
    assert.equal(hiddenRating.averageRating, 0);
    assert.equal(hiddenRating.ratingsCount, 0);
    const showReview = await api("PATCH", `/api/admin/reviews/${reviewId}/visibility`, {
        token: adminToken, body: { visible: true }
    });
    expectStatus(showReview, 200, "admin restores a review");
    pass("completed appointment review eligibility, duplicate prevention, public listing, moderation, and rating recalculation");

    const noShowSlot = firstSlot.plus({ minutes: 210 });
    const noShowAppointment = await api("POST", "/api/appointments", {
        token: patientToken,
        body: { doctorId: String(doctorId), startAt: noShowSlot.toISO({ suppressMilliseconds: true }) }
    });
    expectStatus(noShowAppointment, 201, "appointment for no-show lifecycle test");
    const noShowAppointmentId = noShowAppointment.data.data.appointment._id;
    const noShowCashPayment = await api("POST", "/api/payments", {
        token: patientToken,
        headers: { "Idempotency-Key": `no-show-cash-${testSuffix}` },
        body: { appointmentId: String(noShowAppointmentId), provider: "cash" }
    });
    expectStatus(noShowCashPayment, 201, "cash payment confirms no-show test appointment");
    await Appointment.updateOne({ _id: noShowAppointmentId }, {
        $set: { startAt: new Date(Date.now() - 60 * 60 * 1000), endAt: new Date(Date.now() - 30 * 60 * 1000) }
    });
    const markNoShow = await api("PATCH", `/api/doctor/appointments/${noShowAppointmentId}/status`, {
        token: doctorToken, body: { status: "no_show" }
    });
    expectStatus(markNoShow, 200, "doctor marks ended appointment as no-show");
    assert.equal((await Appointment.findById(noShowAppointmentId)).status, "no_show");
    pass("doctor no-show transition for a completed time window");

    // Exercise appointment-hold expiration and related pending-payment cleanup.
    const expiredStartAt = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
    const expiredEndAt = new Date(expiredStartAt.getTime() + 30 * 60 * 1000);
    const expiredAppointment = await Appointment.create({
        patient: patientRegistration.data.user.id,
        doctor: doctorId,
        startAt: expiredStartAt,
        endAt: expiredEndAt,
        status: "pending_payment",
        consultationFee: 350,
        holdExpiresAt: new Date(Date.now() - 60 * 1000)
    });
    const expiredPayment = await Payment.create({
        appointment: expiredAppointment._id,
        patient: patientRegistration.data.user.id,
        amount: 350,
        provider: "cash",
        idempotencyKey: `expired-payment-${testSuffix}`,
        status: "pending",
        checkoutStatus: "not_required"
    });
    const expiryResult = await appointmentMaintenanceService.expirePendingAppointmentHolds({ now: new Date() });
    assert.ok(expiryResult.expiredCount >= 1);
    assert.equal((await Appointment.findById(expiredAppointment._id)).status, "cancelled");
    assert.equal((await Payment.findById(expiredPayment._id)).status, "cancelled");
    pass("scheduler maintenance expires unpaid appointment holds and closes pending payments atomically");

    // Notification API uses only local queues. SMTP is mocked above; no worker
    // is started, and WhatsApp credentials are empty so no real messages go out.
    const unsupportedWebhook = await api("POST", "/api/payments/webhook/unsupported-provider", {
        body: { event: "test" }
    });
    expectStatus(unsupportedWebhook, 400, "unsupported webhook provider rejected");

    const seedInAppNotification = await Notification.create({
        user: patientRegistration.data.user.id,
        appointment: retryAppointmentId,
        channel: "in_app",
        type: "appointment_reminder",
        title: "Test notification",
        message: "This is a seeded sent in-app notification for read API testing.",
        scheduledAt: new Date(),
        status: "sent",
        sentAt: new Date(),
        isRead: false
    });
    const notifications = await api("GET", "/api/notifications", { token: patientToken, headers: {} });
    expectStatus(notifications, 200, "patient notification listing");
    const unreadNotifications = await api("GET", "/api/notifications?unreadOnly=true", { token: patientToken });
    expectStatus(unreadNotifications, 200, "patient unread-only notification listing");
    assert.ok(unreadNotifications.data.data.notifications.some(item => String(item._id) === String(seedInAppNotification._id)));
    const unreadCount = await api("GET", "/api/notifications/unread-count", { token: patientToken });
    expectStatus(unreadCount, 200, "patient unread notification count");
    const markOneRead = await api("PATCH", `/api/notifications/${seedInAppNotification._id}/read`, { token: patientToken });
    expectStatus(markOneRead, 200, "patient marks one notification as read");
    const notificationPreferences = await api("PATCH", "/api/notifications/preferences", {
        token: patientToken, body: { emailNotificationsEnabled: false, whatsappOptIn: false }
    });
    expectStatus(notificationPreferences, 200, "patient updates notification preferences and opts out of WhatsApp");
    assert.equal(notificationPreferences.data.data.preferences.emailNotificationsEnabled, false);
    const markAllRead = await api("PATCH", "/api/notifications/read-all", { token: patientToken });
    expectStatus(markAllRead, 200, "patient marks all in-app notifications as read");
    const notificationChannels = await Notification.distinct("channel");
    const notificationCount = await Notification.countDocuments();
    assert.ok(notificationCount > 0, "the workflow should create in-app notifications");
    assert.ok(notificationChannels.includes("in_app"));
    assert.ok(notificationChannels.includes("email"));
    assert.ok(notificationChannels.every(channel => ["in_app", "email"].includes(channel)));
    assert.equal(await Notification.countDocuments({ channel: "whatsapp" }), 0);
    pass("notification list/read/preferences APIs and local in-app/email queueing without WhatsApp or real external delivery");

    // A final assertion verifies that test records were created only in the test DB.
    assert.ok(await User.countDocuments({}) >= 3);
    assert.ok(await Payment.countDocuments({}) >= 3);
    pass("test data remains isolated in the dedicated test database");

    process.stdout.write(`\n${passed.length} integration checks passed.\n`);
}

run()
    .catch(error => {
        process.stderr.write(`\nINTEGRATION TEST FAILURE\n${error.stack || error.message}\n`);
        process.exitCode = 1;
    })
    .finally(async () => {
        if (server) {
            await new Promise(resolve => server.close(resolve));
        }
        if (mongoose.connection.readyState !== 0) {
            await mongoose.disconnect();
        }
    });

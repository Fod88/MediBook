require("dotenv").config();

const axios = require("axios");

const BASE_URL = process.env.RACE_TEST_BASE_URL || "http://localhost:3000/api";
const doctorId = process.env.RACE_TEST_DOCTOR_ID;
const startAt = process.env.RACE_TEST_START_AT;
const patientAToken = process.env.RACE_TEST_PATIENT_A_TOKEN;
const patientBToken = process.env.RACE_TEST_PATIENT_B_TOKEN;

if (!doctorId || !startAt || !patientAToken || !patientBToken) {
    console.error(
        "Set RACE_TEST_DOCTOR_ID, RACE_TEST_START_AT, RACE_TEST_PATIENT_A_TOKEN and RACE_TEST_PATIENT_B_TOKEN in your local .env before running this test."
    );
    process.exit(1);
}

const bookingUrl = `${BASE_URL}/appointments`;
const payload = { doctorId, startAt };
const patients = [
    { name: "Patient A", token: patientAToken },
    { name: "Patient B", token: patientBToken }
];

async function sendBooking(patient) {
    try {
        const response = await axios.post(bookingUrl, payload, {
            headers: { Authorization: `Bearer ${patient.token}` },
            timeout: 15000
        });
        return { patient: patient.name, status: response.status, data: response.data };
    } catch (error) {
        return {
            patient: patient.name,
            status: error.response?.status || "Network Error",
            data: error.response?.data || error.message
        };
    }
}

async function runRaceTest() {
    console.log("Starting concurrent booking requests...");
    const results = await Promise.all(patients.map(sendBooking));
    for (const result of results) {
        console.log(`\n${result.patient}`);
        console.log("Status:", result.status);
        console.log("Response:", result.data);
    }
}

runRaceTest().catch(error => {
    console.error("Race test failed:", error);
    process.exitCode = 1;
});

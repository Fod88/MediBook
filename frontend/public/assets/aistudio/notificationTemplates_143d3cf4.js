const TIME_ZONE = "Africa/Cairo";

function formatAppointmentDate(value) {
    const date = value instanceof Date ? value : new Date(value);
    if (!Number.isFinite(date.getTime())) throw new TypeError("Invalid appointment date");
    return new Intl.DateTimeFormat("ar-EG", {
        timeZone: TIME_ZONE,
        dateStyle: "full",
        timeStyle: "short"
    }).format(date);
}

function getAppointmentPeople(appointment, recipientRole) {
    const patientName = appointment.patientName || "المريض";
    const doctorName = appointment.doctorName || "الطبيب";
    return {
        recipientName: recipientRole === "doctor" ? doctorName : patientName,
        otherPersonName: recipientRole === "doctor" ? patientName : doctorName,
        patientName,
        doctorName
    };
}

function buildNotificationContent({ type, appointment, recipientRole, cancellationReason = "" }) {
    const { recipientName, otherPersonName, doctorName } = getAppointmentPeople(appointment, recipientRole);
    const dateText = formatAppointmentDate(appointment.startAt);
    const messages = {
        appointment_confirmation: {
            title: "تم تأكيد الموعد",
            message: recipientRole === "doctor"
                ? `تم تأكيد موعد جديد مع ${otherPersonName} يوم ${dateText}.`
                : `تم تأكيد موعدك مع ${doctorName} يوم ${dateText}.`
        },
        appointment_reminder: {
            title: "تذكير بموعدك",
            message: recipientRole === "doctor"
                ? `تذكير: لديك موعد مع ${otherPersonName} يوم ${dateText}.`
                : `تذكير بموعدك مع ${doctorName} يوم ${dateText}.`
        },
        appointment_cancellation: {
            title: "تم إلغاء الموعد",
            message: recipientRole === "doctor"
                ? `تم إلغاء الموعد مع ${otherPersonName} الذي كان مقررًا يوم ${dateText}.${cancellationReason ? ` السبب: ${cancellationReason}` : ""}`
                : `تم إلغاء موعدك مع ${doctorName} الذي كان مقررًا يوم ${dateText}.${cancellationReason ? ` السبب: ${cancellationReason}` : ""}`
        }
    };
    const content = messages[type];
    if (!content) throw new TypeError(`Unsupported notification type: ${type}`);
    return { ...content, recipientName, otherPersonName, dateText };
}

function escapeHtml(value) {
    return String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/\"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function buildEmailHtml({ title, message }) {
    return `<!doctype html><html lang="ar" dir="rtl"><body style="font-family:Arial,sans-serif;line-height:1.8"><h2>${escapeHtml(title)}</h2><p>${escapeHtml(message)}</p><p>MediBook</p></body></html>`;
}

module.exports = { formatAppointmentDate, buildNotificationContent, buildEmailHtml, escapeHtml };

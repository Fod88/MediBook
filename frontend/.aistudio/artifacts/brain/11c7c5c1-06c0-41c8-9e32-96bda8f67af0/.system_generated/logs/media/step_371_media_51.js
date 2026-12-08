const mongoose = require("mongoose");
const Conversation = require("../../models/Conversation");
const Message = require("../../models/Message");
const Appointment = require("../../models/Appointment");
const Doctor = require("../../models/Doctor");
const { hasRole } = require("../../utils/userRoles");
class MessagingError extends Error { constructor(message, statusCode = 400) { super(message); this.name = "MessagingError"; this.statusCode = statusCode; } }
async function resolveParticipant({ user, doctorId, patientId }) {
    if (hasRole(user, "patient") && doctorId) {
        if (!mongoose.isValidObjectId(doctorId)) throw new MessagingError("Invalid doctor ID.", 400);
        const doctor = await Doctor.findOne({ _id: doctorId, isActive: true }).select("_id user").populate("user", "isActive");
        if (!doctor || !doctor.user?.isActive) throw new MessagingError("Doctor not found.", 404);
        if (String(doctor.user._id || doctor.user) === String(user._id)) throw new MessagingError("Users cannot message themselves.", 403);
        return { patient: user._id, doctor };
    }
    if (hasRole(user, "doctor") && patientId) {
        if (!mongoose.isValidObjectId(patientId)) throw new MessagingError("Invalid patient ID.", 400);
        const doctor = await Doctor.findOne({ user: user._id, isActive: true }).select("_id user");
        if (!doctor) throw new MessagingError("Doctor profile not found.", 404);
        if (String(patientId) === String(user._id)) throw new MessagingError("Users cannot message themselves.", 403);
        return { patient: patientId, doctor };
    }
    throw new MessagingError("Provide doctorId as a patient or patientId as a doctor.", 400);
}
async function assertSharedAppointment(patientId, doctorId) {
    const appointment = await Appointment.findOne({ patient: patientId, doctor: doctorId, status: { $in: ["confirmed", "completed", "no_show"] } }).select("_id");
    if (!appointment) throw new MessagingError("A confirmed appointment with this doctor is required to start a conversation.", 403);
}
async function createOrGetConversation({ user, doctorId, patientId }) {
    const participants = await resolveParticipant({ user, doctorId, patientId });
    await assertSharedAppointment(participants.patient, participants.doctor._id);
    try {
        return await Conversation.findOneAndUpdate({ patient: participants.patient, doctor: participants.doctor._id }, { $setOnInsert: { patient: participants.patient, doctor: participants.doctor._id } }, { upsert: true, returnDocument: "after", setDefaultsOnInsert: true })
            .populate("patient", "name").populate({ path: "doctor", select: "user", populate: { path: "user", select: "name" } });
    } catch (error) {
        if (error.code === 11000) return Conversation.findOne({ patient: participants.patient, doctor: participants.doctor._id });
        throw error;
    }
}
async function getConversationForUser(conversationId, user) {
    if (!mongoose.isValidObjectId(conversationId)) throw new MessagingError("Invalid conversation ID.", 400);
    const conversation = await Conversation.findById(conversationId).populate("doctor", "user");
    if (!conversation) throw new MessagingError("Conversation not found.", 404);
    const isPatient = String(conversation.patient) === String(user._id) && hasRole(user, "patient");
    const isDoctor = conversation.doctor?.user && String(conversation.doctor.user) === String(user._id) && hasRole(user, "doctor");
    if (!isPatient && !isDoctor) throw new MessagingError("Conversation not found.", 404);
    return conversation;
}
async function listConversations(user) {
    const filters = [];
    if (hasRole(user, "patient")) filters.push({ patient: user._id });
    if (hasRole(user, "doctor")) { const doctor = await Doctor.findOne({ user: user._id }).select("_id"); if (doctor) filters.push({ doctor: doctor._id }); }
    if (!filters.length) return [];
    return Conversation.find({ $or: filters }).populate("patient", "name").populate({ path: "doctor", select: "user profileImageUrl", populate: { path: "user", select: "name" } }).sort({ lastMessageAt: -1, updatedAt: -1 }).limit(100);
}
async function listMessages({ conversationId, user, before, limit = 30 }) {
    const conversation = await getConversationForUser(conversationId, user);
    const normalizedLimit = Number(limit);
    if (!Number.isInteger(normalizedLimit) || normalizedLimit < 1 || normalizedLimit > 50) throw new MessagingError("limit must be between 1 and 50.", 400);
    const filter = { conversation: conversation._id };
    if (before) { if (!mongoose.isValidObjectId(before)) throw new MessagingError("Invalid message cursor.", 400); filter._id = { $lt: before }; }
    const messages = await Message.find(filter).populate("sender", "name").sort({ _id: -1 }).limit(normalizedLimit + 1);
    const hasMore = messages.length > normalizedLimit;
    if (hasMore) messages.pop();
    const nextCursor = hasMore && messages.length ? String(messages[0]._id) : null;
    return { conversation, messages: messages.reverse(), hasMore, nextCursor };
}
async function sendMessage({ conversationId, user, body }) {
    const normalized = typeof body === "string" ? body.trim() : "";
    if (!normalized || normalized.length > 4000) throw new MessagingError("Message must be between 1 and 4000 characters.", 400);
    const conversation = await getConversationForUser(conversationId, user);
    const message = await Message.create({ conversation: conversation._id, sender: user._id, body: normalized });
    await Conversation.updateOne({ _id: conversation._id }, { $set: { lastMessageAt: message.createdAt, lastMessagePreview: normalized.slice(0, 180) } });
    return message.populate("sender", "name");
}
async function markConversationRead({ conversationId, user }) {
    const conversation = await getConversationForUser(conversationId, user);
    const result = await Message.updateMany({ conversation: conversation._id, sender: { $ne: user._id }, readAt: null }, { $set: { readAt: new Date() } });
    return { modifiedCount: result.modifiedCount || 0 };
}
module.exports = { MessagingError, createOrGetConversation, listConversations, listMessages, sendMessage, markConversationRead };

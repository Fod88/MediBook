const mongoose = require("mongoose");

const messageSchema = new mongoose.Schema({
    conversation: { type: mongoose.Schema.Types.ObjectId, ref: "Conversation", required: true },
    sender: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    body: { type: String, required: true, trim: true, minlength: 1, maxlength: 4000 },
    readAt: { type: Date, default: null }
}, { timestamps: true });

messageSchema.index({ conversation: 1, _id: -1 });
messageSchema.index({ conversation: 1, sender: 1, readAt: 1 });

module.exports = mongoose.model("Message", messageSchema);


const mongoose = require("mongoose")

const userSchema = new mongoose.Schema({
    name : {
        type : String,
        trim : true,
        required : true,
        minlength : 2,
        maxlength : 100
    },

    email : {
        type : String,
        trim : true,
        lowercase : true,
        required : true,
        unique : true
    },

    password : {
        type : String,
        required : true,
        minlength : 8,
        select : false,
    },

    phone : {
        type : String,
        trim : true,
        default : null
    },

    role : {
        type : String,
        enum : ["admin" , "patient" , "doctor"],
        required : true,
        default : "patient"
    },

    // Multi-role authorization. The legacy `role` field remains unchanged for API compatibility.
    roles: {
        type: [{ type: String, enum: ["admin", "patient", "doctor"] }],
        default: function () { return [this.role || "patient"]; },
        validate: {
            validator: value => Array.isArray(value) && value.length > 0 && new Set(value).size === value.length,
            message: "User roles must be a non-empty array without duplicates."
        }
    },

    emailNotificationsEnabled: {
        type: Boolean,
        default: true
    },

    whatsappOptIn: {
        type: Boolean,
        default: false
    },

    whatsappOptInAt: {
        type: Date,
        default: null
    },

    whatsappOptOutAt: {
        type: Date,
        default: null
    },

    isActive : {
        type : Boolean,
        default : true

    },

    emailVerified : {
        type : Boolean,
        default : false
    },

    emailVerificationTokenHash: { type: String, default: null, select: false },
    emailVerificationExpiresAt: { type: Date, default: null, select: false },
    passwordResetTokenHash: { type: String, default: null, select: false },
    passwordResetExpiresAt: { type: Date, default: null, select: false },
    tokenVersion: { type: Number, min: 0, default: 0 },
    
}, {
    timestamps : true,
    toJSON: {
        transform(doc, ret) {
        delete ret.password;
        delete ret.__v;
        return ret;
        }
    }
})



module.exports = mongoose.model("User" , userSchema)
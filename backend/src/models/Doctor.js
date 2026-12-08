
const mongoose = require("mongoose")

const doctorSchema = new mongoose.Schema({
    user : {
        type : mongoose.Schema.Types.ObjectId,
        unique : true,
        required : true,
        ref : "User"
    },

    specialty : {
        type : mongoose.Schema.Types.ObjectId,
        required : true,
        ref : "Specialty"
    },

    bio : {
        type : String,
        trim : true,
        maxlength : 2000,
        default : ""
    },

    experienceYears : {
        type : Number,
        min : 0,
        max : 80,
        default : 0
    },

    consultationFee : {
        type : Number,
        required : true,
        min : 0
    },

    clinicAddress : {
        type : String,
        required : true,
        trim : true,
        maxlength : 300
    },

    profileImageUrl: { type: String, trim: true, maxlength: 2048, default: "" },
    governorate: { type: String, trim: true, maxlength: 100, default: "" },
    city: { type: String, trim: true, maxlength: 100, default: "" },
    area: { type: String, trim: true, maxlength: 100, default: "" },
    qualifications: [{ type: String, trim: true, maxlength: 300 }],
    location: {
        type: { type: String, enum: ["Point"] },
        coordinates: { type: [Number], validate: { validator: value => !value || value.length === 2, message: "Location coordinates must contain longitude and latitude." } }
    },
    verification: {
        status: { type: String, enum: ["unverified", "pending", "verified", "rejected"], default: "unverified" },
        verifiedAt: { type: Date, default: null },
        verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null }
    },

    averageRating : {
        type : Number,
        min : 0,
        max : 5,
        default : 0
    },

    ratingsCount : {
        type : Number,
        min : 0,
        default : 0
    },

    isAcceptingAppointments : {
        type : Boolean,
        default : true
    },

    isActive : {
        type : Boolean,
        default : true
    }


}, {timestamps : true})

doctorSchema.index({ location: "2dsphere" }, { name: "doctor_location_2dsphere", sparse: true });
doctorSchema.index({ governorate: 1, city: 1, area: 1, isActive: 1, isAcceptingAppointments: 1 }, { name: "doctor_clinic_area_search" });
doctorSchema.index({ averageRating: -1, ratingsCount: -1, isActive: 1, isAcceptingAppointments: 1 }, { name: "doctor_rating_search" });

module.exports = mongoose.model("Doctor" , doctorSchema)

const mongoose = require("mongoose")

const specialtySchema = new mongoose.Schema({
    name : {
        type : String,
        trim : true,
        unique : true,
        required : true,
        maxlength : 100
    },

    description : {
        type : String,
        trim : true,
        maxlength : 500,
        default : "" 
    },

    isActive : {
        type : Boolean,
        default : true
    }
} , {timestamps : true})


module.exports = mongoose.model("Specialty" , specialtySchema)
const mongoose = require("mongoose");
const validator = require("validator")
const bcrypt = require("bcrypt")
const User = require("../models/User");
const Specialty = require("../models/Specialty")
const Doctor = require("../models/Doctor");
const { ObjectId } = require("mongodb");

// TO CREATE NEW DOCTOR ACCOUNT
const createDoctor = async (req ,res) => {
    const session = await mongoose.startSession()
    try{
        const allowedFields = [
            "name",
            "email",
            "password",
            "phone",
            "specialty" , 
            "bio" , 
            "experienceYears" , 
            "consultationFee" , 
            "clinicAddress"
        ]

        if(!req.body || Array.isArray(req.body) || typeof(req.body) !== "object" || Object.keys(req.body).length === 0){
            return res.status(400).json({
                success: false,
                error: "Request body is required."
            });
        }
        

        const hasInvalidFields = Object.keys(req.body).some(
            (field) => !allowedFields.includes(field)
        )

        if(hasInvalidFields){
            return res.status(400).json(
                {
                    success : false,
                    message : "Request contains invalid Fields"
                }
            )
        }

        const {name, email, password, phone, specialty , bio , experienceYears , consultationFee , clinicAddress} = req.body

        if(
            typeof specialty !== "string"||
            typeof bio !== "string" ||
            typeof experienceYears !== "number" ||
            typeof consultationFee !== "number" ||
            typeof clinicAddress !== "string"
        ){
            return res.status(400).json(
                {
                    success : false,
                    message : "user, specialty, bio, experienceYears, consultationFee, clinicAddress must have Invalid format"
                }
            )

        }
        if (
            typeof name !== "string" ||
            typeof email !== "string" ||
            typeof password !== "string"
        ) {
            return res.status(400).json({
                success: false,
                error: "Name, email, and password must be strings."
            });
        }

        const normalizedName = name.trim();
        const normalizedEmail = email.trim().toLowerCase();

        if (!normalizedName) {
            return res.status(400).json({
                success: false,
                error: "Name is required."
            });
        }

        if (
            normalizedName.length < 2 ||
            normalizedName.length > 100
        ) {
            return res.status(400).json({
                success: false,
                error: "Name must be between 2 and 100 characters."
            });
        }

        if (!validator.isEmail(normalizedEmail)) {
            return res.status(400).json({
                success: false,
                error: "Invalid email format."
            });
        }

        if (password.length < 8) {
            return res.status(400).json({
                success: false,
                error: "Password must be at least 8 characters."
            });
        }

        if (Buffer.byteLength(password, "utf8") > 72) {
            return res.status(400).json({
                success: false,
                error: "Password exceeds the supported length."
            });
        }

        let normalizedPhone;

        if (phone !== undefined && phone !== null) {
            if (
                typeof phone !== "string" ||
                phone.trim().length === 0
            ) {
                return res.status(400).json({
                    success: false,
                    error: "Phone must be a non-empty string."
                });
            }

            normalizedPhone = phone.trim();
        }

        const existingUser = await User.findOne({
            email: normalizedEmail
        });

        if (existingUser) {
            return res.status(409).json({
                success: false,
                error: "Email is already registered."
            });
        }

        const hashedPassword = await bcrypt.hash(password, 12);

        // doctor attribute 

        const normalizedSpecialty = specialty.trim()


        if(! normalizedSpecialty){
            return res.status(400).json(
                {
                    success : "specialty required"
                }
            )
        }
        if(! mongoose.isValidObjectId(normalizedSpecialty)){
            return res.status(400).send(
                {
                    success : false,
                    message : "Invalid specialty Id formate"
                }
            )
        }

        

        const normalizedBio = bio.trim()
        const normalizedClinicAddress = clinicAddress.trim()

        if(!normalizedBio){
            return res.status(400).json(
                {
                    success : false,
                    message : "Bio is required"
                }
            )
        }

        if(
            normalizedBio.length < 5 ||
            normalizedBio.length > 2000
        )
        {
            return res.status(400).json(
                {
                    success : false,
                    message : "Bio must be between 5 and 2000"
                }
            )
        }

        if(!normalizedClinicAddress){
            return res.status(400).json(
                {
                    success : false,
                    message : "Clinic Address is required"
                }
            )
        }

        if(
            normalizedClinicAddress.length < 5 ||
            normalizedClinicAddress.length > 300
        )
        {
            return res.status(400).json(
                {
                    success : false,
                    message : "Bio must be between 5 and 3000"
                }
            )
        }

        if(
            experienceYears < 0 ||
            experienceYears > 80
        )
        {
            return res.status(400).json(
                {
                    success : false,
                    message : "Experience Years must be between 0 and 80"
                }
            )
        }

        if(consultationFee <= 0)
        {
            return res.status(400).json(
                {
                    success : false,
                    message : "consultation Fee must be greater than 0"
                }
            )
        }
        
        const existedSpecialty = await Specialty.findById(specialty)
        if(! existedSpecialty ){
            return res.status(404).json(
                {
                    success : false,
                    message : "Specialty Not Found"
                }
            )            
        }

        if(! existedSpecialty.isActive){
            return res.status(400).json(
                {
                    success : false,
                    message : "Specialty Not Active"
                }
            ) 
        }

        // CRETATE USER AND DOCOR.

        await session.startTransaction()
        const newUser = new User({
            name: normalizedName,
            email: normalizedEmail,
            password: hashedPassword,
            role : "doctor",
            ...(normalizedPhone !== undefined && {
                phone: normalizedPhone
            })
            // Do not accept role from the request.
            // User schema will assign "patient".
        });

        await newUser.save({session});
        console.log("User Created successfully")



        const newDoctor = new Doctor({user : newUser._id , specialty : normalizedSpecialty , bio : normalizedBio , clinicAddress :normalizedClinicAddress , consultationFee , experienceYears})


        await newDoctor.save({session})

        await session.commitTransaction()
        
        res.status(201).json({
            success : true,
            data : newDoctor
        })

    }

    catch (error){

        if(session.inTransaction()){
            await session.abortTransaction()
        }

        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                error: "Email is already registered."
            });
        }

        if (error.name === "ValidationError") {
            return res.status(400).json({
                success: false,
                error: "Invalid user data."
            });
        }

        console.error("Registration error:", error);

        return res.status(500).json({
            success: false,
            error: "Internal server error."
        });
    }
    finally {
        await session.endSession();
    }

}


// GET ALL DOCTORS WITH A LIMIT AND PAGTION

const getDoctors = async (req, res) => {
    try {
        const page = Number(req.query.page ?? 1);
        const limit = Number(req.query.limit ?? 10);
        const stringFilters = ["name", "specialty", "governorate", "city", "area", "sort"];
        for (const key of stringFilters) {
            if (req.query[key] !== undefined && typeof req.query[key] !== "string") {
                return res.status(400).json({ success: false, message: `Invalid ${key} search parameter.` });
            }
        }
        if (!Number.isInteger(page) || !Number.isInteger(limit) || page < 1 || limit < 1 || limit > 100) {
            return res.status(400).json({ success: false, message: "Invalid page or limit." });
        }

        const parseOptionalNumber = (key, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) => {
            if (req.query[key] === undefined || req.query[key] === "") return null;
            const value = Number(req.query[key]);
            if (!Number.isFinite(value) || value < min || value > max) throw new Error(`Invalid ${key}.`);
            return value;
        };
        let minFee, maxFee, minRating, lat, lng, maxDistanceKm;
        try {
            minFee = parseOptionalNumber("minFee", { min: 0 });
            maxFee = parseOptionalNumber("maxFee", { min: 0 });
            minRating = parseOptionalNumber("minRating", { min: 0, max: 5 });
            lat = parseOptionalNumber("lat", { min: -90, max: 90 });
            lng = parseOptionalNumber("lng", { min: -180, max: 180 });
            maxDistanceKm = parseOptionalNumber("maxDistanceKm", { min: 0.1, max: 500 });
        } catch (error) {
            return res.status(400).json({ success: false, message: error.message });
        }
        if ((lat === null) !== (lng === null)) return res.status(400).json({ success: false, message: "Both lat and lng are required for distance search." });
        if (maxDistanceKm !== null && lat === null) return res.status(400).json({ success: false, message: "lat and lng are required when maxDistanceKm is supplied." });
        if (minFee !== null && maxFee !== null && minFee > maxFee) return res.status(400).json({ success: false, message: "minFee cannot exceed maxFee." });

        const sort = req.query.sort || "name";
        if (!["name", "rating", "price_asc", "price_desc", "experience", "distance"].includes(sort)) {
            return res.status(400).json({ success: false, message: "Unsupported sort value." });
        }
        if (sort === "distance" && lat === null) return res.status(400).json({ success: false, message: "Distance sorting requires lat and lng." });

        const escaped = value => String(value).trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const basePipeline = [];
        if (lat !== null) {
            const geoNear = {
                $geoNear: {
                    near: { type: "Point", coordinates: [lng, lat] },
                    key: "location",
                    distanceField: "distanceMeters",
                    spherical: true,
                    query: { isActive: true, isAcceptingAppointments: true }
                }
            };
            if (maxDistanceKm !== null) geoNear.$geoNear.maxDistance = maxDistanceKm * 1000;
            basePipeline.push(geoNear);
        }
        basePipeline.push(
            { $match: { isActive: true, isAcceptingAppointments: true } },
            { $lookup: { from: "users", localField: "user", foreignField: "_id", as: "userData" } },
            { $unwind: "$userData" },
            { $match: { "userData.isActive": true } },
            { $lookup: { from: "specialties", localField: "specialty", foreignField: "_id", as: "specialtyData" } },
            { $unwind: "$specialtyData" }
        );

        if (req.query.specialty?.trim()) basePipeline.push({ $match: { "specialtyData.name": req.query.specialty.trim() } });
        if (req.query.name?.trim()) basePipeline.push({ $match: { "userData.name": { $regex: escaped(req.query.name), $options: "i" } } });
        for (const field of ["governorate", "city", "area"]) {
            if (req.query[field]?.trim()) basePipeline.push({ $match: { [field]: { $regex: `^${escaped(req.query[field])}$`, $options: "i" } } });
        }
        if (minFee !== null || maxFee !== null) {
            const fee = {};
            if (minFee !== null) fee.$gte = minFee;
            if (maxFee !== null) fee.$lte = maxFee;
            basePipeline.push({ $match: { consultationFee: fee } });
        }
        if (minRating !== null) basePipeline.push({ $match: { ratingsCount: { $gt: 0 }, averageRating: { $gte: minRating } } });

        let sortStage;
        if (sort === "rating") {
            basePipeline.push({ $addFields: { _unratedSort: { $cond: [{ $gt: ["$ratingsCount", 0] }, 0, 1] } } });
            sortStage = { _unratedSort: 1, averageRating: -1, ratingsCount: -1, _id: 1 };
        } else if (sort === "price_asc") sortStage = { consultationFee: 1, _id: 1 };
        else if (sort === "price_desc") sortStage = { consultationFee: -1, _id: 1 };
        else if (sort === "experience") sortStage = { experienceYears: -1, _id: 1 };
        else if (sort === "distance") sortStage = { distanceMeters: 1, _id: 1 };
        else sortStage = { "userData.name": 1, _id: 1 };

        const skip = (page - 1) * limit;
        const [doctors, countResult] = await Promise.all([
            Doctor.aggregate([
                ...basePipeline,
                { $sort: sortStage },
                { $skip: skip },
                { $limit: limit },
                { $project: {
                    _id: 1,
                    name: "$userData.name",
                    specialtyName: "$specialtyData.name",
                    consultationFee: 1,
                    experienceYears: 1,
                    averageRating: 1,
                    ratingsCount: 1,
                    isVerified: { $eq: ["$verification.status", "verified"] },
                    profileImageUrl: 1,
                    qualifications: 1,
                    governorate: 1,
                    city: 1,
                    area: 1,
                    ...(lat !== null ? { distanceKm: { $divide: ["$distanceMeters", 1000] } } : {})
                } }
            ]),
            Doctor.aggregate([...basePipeline, { $count: "total" }])
        ]);
        const totalDoctors = countResult[0]?.total ?? 0;
        const totalPages = Math.ceil(totalDoctors / limit);
        return res.status(200).json({
            success: true,
            data: doctors,
            pagination: { currentPage: page, limit, totalDoctors, totalPages, hasNextPage: page < totalPages, hasPreviousPage: page > 1 && totalPages > 0 }
        });
    } catch (error) {
        console.error("Get all doctors error:", error);
        return res.status(500).json({ success: false, error: "Internal server error." });
    }
};

// GET A DOCTOR BY ID 
const getDoctorById = async (req , res) => {
    try{
        const _id = req.params.id
        if(!mongoose.isValidObjectId(_id)){
            return res.status(400).json(
                {
                    success : false,
                    message : "Invalid fomate id"
                }
            )
        }

        const data = await Doctor.aggregate([
            {
                $match : {
                    _id : new ObjectId(_id),
                    isActive : true,
                    isAcceptingAppointments: true
                }
            },

            {
                $lookup : {
                    from : "users",
                    localField : "user",
                    foreignField : "_id",
                    as : "userData"
                },
            },

            {
                $unwind : "$userData"
            },

            {
                $match : {
                    "userData.isActive" : true
                }
            },

            {
                $lookup : {
                    from : "specialties",
                    localField : "specialty",
                    foreignField : "_id",
                    as : "specialtyData"
                },
            },

            {
                $unwind : "$specialtyData"
            },
            
            {
                $project : {
                    _id : 1,
                    name : "$userData.name",
                    specialtyName : "$specialtyData.name",
                    bio : 1,
                    experienceYears : 1,
                    clinicAddress : 1,
                    consultationFee : 1,
                    averageRating: 1,
                    ratingsCount: 1,
                    profileImageUrl: 1,
                    qualifications: 1,
                    governorate: 1,
                    city: 1,
                    area: 1,
                    isVerified: { $eq: ["$verification.status", "verified"] },
                    isAcceptingAppointments : 1
                }
            }
        ])
        if(!data || data.length === 0){
            return res.status(404).json(
                {
                    success : false,
                    message : "Doctor Not Found"
                }
            )
        }

        return res.status(200).json(
            {
                success : true,
                data
            }
        )
    }

    catch (error){
        console.error("Get doctor by id error:", error)
        return res.status(500).json({
            success: false,
            error: "Internal server error."
        });
    }
}

// UDATE DOCTORS ACCOUNT BY ID
const updateDoctor = async (req , res) => {
    try{
        const allowedUpdates = [
            "bio" ,
            "experienceYears" ,
            "consultationFee" , 
            "clinicAddress" , 
            "specialty" , 
            "isAcceptingAppointments",
            "governorate",
            "city",
            "area",
            "location",
            "qualifications"
        ]

        const _id = req.params.id
        if(!mongoose.isValidObjectId(_id)){
            return res.status(400).json(
                {
                    success : false,
                    message : "Invalid format id"
                }
            )
        }

        const doctor = await Doctor.findById(_id)
        if(! doctor){
            return res.status(404).json(
                {
                    success : false,
                    message : "Doctor Not Found"
                }
            )
        }

        if(!req.body || Array.isArray(req.body) || typeof(req.body) !== "object" || Object.keys(req.body).length === 0){
            return res.status(400).json({
                success: false,
                error: "Request body is required."
            });
        }
        

        const hasInvalidFields = Object.keys(req.body).some(
            (field) => !allowedUpdates.includes(field)
        )

        if(hasInvalidFields){
            return res.status(400).json(
                {
                    success : false,
                    message : "Request contains invalid Fields"
                }
            )
        }

        const {specialty , bio , experienceYears , consultationFee , clinicAddress , isAcceptingAppointments} = req.body

        const updates = {}

        for (const field of ["governorate", "city", "area"]) {
            if (Object.hasOwn(req.body, field)) {
                if (typeof req.body[field] !== "string" || req.body[field].trim().length > 100) {
                    return res.status(400).json({ success: false, message: `${field} must be a string up to 100 characters.` });
                }
                updates[field] = req.body[field].trim();
            }
        }
        if (Object.hasOwn(req.body, "location")) {
            const coordinates = req.body.location?.coordinates;
            if (req.body.location?.type !== "Point" || !Array.isArray(coordinates) || coordinates.length !== 2 ||
                !Number.isFinite(coordinates[0]) || coordinates[0] < -180 || coordinates[0] > 180 ||
                !Number.isFinite(coordinates[1]) || coordinates[1] < -90 || coordinates[1] > 90) {
                return res.status(400).json({ success: false, message: "location must be a GeoJSON Point with [longitude, latitude] coordinates." });
            }
            updates.location = req.body.location;
        }
        if (Object.hasOwn(req.body, "qualifications")) {
            if (!Array.isArray(req.body.qualifications) || req.body.qualifications.length > 20 || req.body.qualifications.some(item => typeof item !== "string" || !item.trim() || item.length > 300)) {
                return res.status(400).json({ success: false, message: "qualifications must be an array of up to 20 non-empty strings." });
            }
            updates.qualifications = req.body.qualifications.map(item => item.trim());
        }

        if(Object.hasOwn(req.body, "specialty")){

            if(typeof specialty !== "string"){
                return res.status(400).json(
                    {
                        success : false,
                        message : "Specialty must be string"
                    }
                )
            }

            const normalizedSpecialty = specialty.trim()

            if(! normalizedSpecialty){
                return res.status(400).json(
                    {
                        success : "specialty required"
                    }
                )
            }
            if(! mongoose.isValidObjectId(normalizedSpecialty)){
                return res.status(400).send(
                    {
                        success : false,
                        message : "Invalid specialty Id format"
                    }
                )
            }

            const existedSpecialty = await Specialty.findById(normalizedSpecialty)

            if(! existedSpecialty){
                return res.status(404).json(
                    {
                        success : false,
                        message : "Specialty Not Found"
                    }
                )
            }

            updates.specialty = normalizedSpecialty

        }



        if(Object.hasOwn(req.body, "bio")){

            if(typeof bio !== "string"){
                return res.status(400).json(
                    {
                        success : false,
                        message : "Bio must be string"
                    }
                )
            }

            const normalizedBio = bio.trim()

            if(!normalizedBio){
                return res.status(400).json(
                    {
                        success : false,
                        message : "Bio is required"
                    }
                )
            }

            if(
                normalizedBio.length < 5 ||
                normalizedBio.length > 2000
            )
            {
                return res.status(400).json(
                    {
                        success : false,
                        message : "Bio must be between 5 and 2000"
                    }
                )
            }

            updates.bio = normalizedBio
        }
        
        if(Object.hasOwn(req.body, "clinicAddress")){

            if(typeof clinicAddress !== "string"){
                return res.status(400).json(
                    {
                        success : false,
                        message : "Clinic Address must be string"
                    }
                )
            }        
            const normalizedClinicAddress = clinicAddress.trim()

            if(!normalizedClinicAddress){
                return res.status(400).json(
                    {
                        success : false,
                        message : "Clinic Address is required"
                    }
                )
            }

            if(
                normalizedClinicAddress.length < 5 ||
                normalizedClinicAddress.length > 300
            )
            {
                return res.status(400).json(
                    {
                        success : false,
                        message : "Clinc Address must be between 5 and 3000"
                    }
                )
            }

            updates.clinicAddress = normalizedClinicAddress
        }

        if(Object.hasOwn(req.body, "experienceYears")){
            if(typeof experienceYears !== "number"){
                return res.status(400).json(
                    {
                        success : false,
                        message : "Experience Years must be Number"
                    }
                )
            }

            if(
                experienceYears < 0 ||
                experienceYears > 80
            )
            {
                return res.status(400).json(
                    {
                        success : false,
                        message : "Experience Years must be between 0 and 80"
                    }
                )
            }

            updates.experienceYears = experienceYears
        }

        if(Object.hasOwn(req.body, "consultationFee")){
            if(typeof consultationFee !== "number"){
                return res.status(400).json(
                    {
                        success : false,
                        message : "Consultation Fee must be number"
                    }
                )
            }

            if(consultationFee <= 0)
            {
                return res.status(400).json(
                    {
                        success : false,
                        message : "consultation Fee must be greater than 0"
                    }
                )
            }

            updates.consultationFee = consultationFee
        }

        if(Object.hasOwn(req.body, "isAcceptingAppointments")){

            if(typeof isAcceptingAppointments !== "boolean"){
                return res.status(400).json(
                    {
                        success : false,
                        message : "isAcceptingAppointments must be Boolean"
                    }
                )
            }

            updates.isAcceptingAppointments = isAcceptingAppointments
        }

        const data = await Doctor.findByIdAndUpdate(_id , updates , {returnDocument: "after" , runValidators : true})

        res.status(200).json(
            {
                success : true,
                data
            }
        )


    }

    catch (error){
        console.error("Update doctor error:", error)
        return res.status(500).json({
            success: false,
            error: "Internal server error."
        });
    }
}


// DELETE DOCTORS ACCOUNT BY ID
const deleteDoctor = async (req, res) => {
    try {
        const { id } = req.params;

        if (!mongoose.isValidObjectId(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid doctor ID."
            });
        }

        const doctor = await Doctor.findById(id);

        if (!doctor || !doctor.isActive) {
            return res.status(404).json({
                success: false,
                message: "Active doctor profile not found."
            });
        }

        doctor.isActive = false;
        doctor.isAcceptingAppointments = false;

        const Appointment = require("../models/Appointment");
        const Payment = require("../models/Payment");
        const notificationService = require("../services/notification/notificationService");
        const upcoming = await Appointment.find({
            doctor: doctor._id,
            status: { $in: ["pending_payment", "confirmed"] },
            startAt: { $gt: new Date() }
        }).select("_id");
        const upcomingIds = upcoming.map(item => item._id);

        const session = await mongoose.startSession();
        try {
            await session.withTransaction(async () => {
                await doctor.save({ session });
                if (!upcomingIds.length) return;
                await Appointment.updateMany(
                    { _id: { $in: upcomingIds }, status: { $in: ["pending_payment", "confirmed"] } },
                    { $set: { status: "cancelled", holdExpiresAt: null, cancellationReason: "Doctor profile was deactivated" } },
                    { session }
                );
                await Payment.updateMany(
                    { appointment: { $in: upcomingIds }, status: "pending" },
                    { $set: { status: "cancelled", checkoutStatus: "cancelled" } },
                    { session }
                );
                await Payment.updateMany(
                    { appointment: { $in: upcomingIds }, status: "succeeded" },
                    { $set: {
                        refundStatus: "required",
                        reconciliationStatus: "refund_required",
                        reconciliationNote: "Doctor deactivated; Admin refund action is required."
                    } },
                    { session }
                );
            });
        } finally {
            await session.endSession();
        }

        for (const id of upcomingIds) {
            try {
                await notificationService.createAppointmentCancellationNotifications({
                    appointmentId: id,
                    cancellationReason: "Doctor profile was deactivated"
                });
            } catch (notificationError) {
                console.error("Doctor deactivation notification failed:", notificationError.message);
            }
        }

        return res.status(200).json({
            success: true,
            message: "Doctor profile deactivated successfully.",
            cancelledAppointments: upcomingIds.length
        });
    } catch (error) {
        console.error("Delete doctor error:", error);

        return res.status(500).json({
            success: false,
            message: "Internal server error."
        });
    }
};
// DOCTOR SELF-SERVICE PROFILE
const getMyDoctorProfile = async (req, res) => {
    try {
        const doctor = await Doctor.findOne({ user: req.user._id, isActive: true })
            .populate("specialty", "name");
        if (!doctor) return res.status(404).json({ success: false, message: "Doctor profile not found." });
        return res.status(200).json({ success: true, data: { doctor } });
    } catch (error) {
        console.error("Get my doctor profile error:", error);
        return res.status(500).json({ success: false, message: "Internal server error." });
    }
};

const updateMyDoctorProfile = async (req, res) => {
    try {
        const allowed = new Set(["bio", "experienceYears", "consultationFee", "clinicAddress", "isAcceptingAppointments"]);
        const body = req.body;
        if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).length === 0) {
            return res.status(400).json({ success: false, message: "Request body is required." });
        }
        if (Object.keys(body).some(key => !allowed.has(key))) {
            return res.status(400).json({ success: false, message: "Request contains unsupported fields." });
        }
        const updates = {};
        if (Object.hasOwn(body, "bio")) {
            if (typeof body.bio !== "string" || body.bio.trim().length > 2000) {
                return res.status(400).json({ success: false, message: "Bio must be a string of at most 2000 characters." });
            }
            updates.bio = body.bio.trim();
        }
        if (Object.hasOwn(body, "experienceYears")) {
            if (!Number.isInteger(body.experienceYears) || body.experienceYears < 0 || body.experienceYears > 80) {
                return res.status(400).json({ success: false, message: "Experience years must be an integer between 0 and 80." });
            }
            updates.experienceYears = body.experienceYears;
        }
        if (Object.hasOwn(body, "consultationFee")) {
            if (typeof body.consultationFee !== "number" || !Number.isFinite(body.consultationFee) || body.consultationFee <= 0) {
                return res.status(400).json({ success: false, message: "Consultation fee must be greater than 0." });
            }
            updates.consultationFee = body.consultationFee;
        }
        if (Object.hasOwn(body, "clinicAddress")) {
            if (typeof body.clinicAddress !== "string" || body.clinicAddress.trim().length < 5 || body.clinicAddress.trim().length > 300) {
                return res.status(400).json({ success: false, message: "Clinic address must be between 5 and 300 characters." });
            }
            updates.clinicAddress = body.clinicAddress.trim();
        }
        if (Object.hasOwn(body, "isAcceptingAppointments")) {
            if (typeof body.isAcceptingAppointments !== "boolean") {
                return res.status(400).json({ success: false, message: "isAcceptingAppointments must be Boolean." });
            }
            updates.isAcceptingAppointments = body.isAcceptingAppointments;
        }
        const doctor = await Doctor.findOneAndUpdate(
            { user: req.user._id, isActive: true },
            { $set: updates },
            { returnDocument: "after", runValidators: true }
        ).populate("specialty", "name");
        if (!doctor) return res.status(404).json({ success: false, message: "Doctor profile not found." });
        return res.status(200).json({ success: true, message: "Profile updated successfully.", data: { doctor } });
    } catch (error) {
        console.error("Update my doctor profile error:", error);
        return res.status(500).json({ success: false, message: "Internal server error." });
    }
};

module.exports = {
    getMyDoctorProfile,
    updateMyDoctorProfile,
    createDoctor,
    getDoctors,
    getDoctorById,
    updateDoctor,
    deleteDoctor

}
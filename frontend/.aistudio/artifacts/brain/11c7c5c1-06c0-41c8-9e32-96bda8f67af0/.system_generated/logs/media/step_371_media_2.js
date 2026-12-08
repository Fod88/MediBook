const mongoose = require("mongoose");
const Doctor = require("../models/Doctor");
const Appointment = require("../models/Appointment");
const Payment = require("../models/Payment");

const notificationService = require("../services/notification/notificationService");

const { DateTime } = require("luxon");
const { hasRole } = require("../utils/userRoles");
const appointmentBookingService = require("../services/appointment/appointmentBookingService");
const statuses = [
    "pending_payment",
    "confirmed",
    "cancelled",
    "completed",        
    "no_show",
]

// Create Appointment

const createAppointment = async (req, res) => {
    try {
        if (!req.body || typeof req.body !== "object" || Array.isArray(req.body) || Object.keys(req.body).length === 0) {
            return res.status(400).json({ success: false, message: "Request body is required." });
        }
        const allowedFields = new Set(["doctorId", "startAt"]);
        if (Object.keys(req.body).some(field => !allowedFields.has(field))) {
            return res.status(400).json({ success: false, message: "Request contains invalid fields." });
        }
        const appointment = await appointmentBookingService.bookAppointment({
            patientId: req.user._id,
            doctorId: req.body.doctorId,
            startAt: req.body.startAt
        });
        return res.status(201).json({ success: true, data: { appointment } });
    } catch (error) {
        if (error.statusCode) {
            return res.status(error.statusCode).json({ success: false, ...(error.code ? { code: error.code } : {}), message: error.message });
        }
        if (error.code === 11000) return res.status(409).json({ success: false, code: "SLOT_ALREADY_BOOKED", message: "This slot has just been booked by another patient." });
        console.error("Create appointment error:", error);
        return res.status(500).json({ success: false, message: "Internal server error." });
    }
};

// Get Patient Appointments

const getPatientAppointments = async (req , res) => {
    try{
        const page = Number(req.query.page ?? 1)
        const limit = Number(req.query.limit ?? 10)
        const status = req.query.status ?? ""
        if(
            !Number.isInteger(page) ||
            !Number.isInteger(limit) ||
            page < 1 ||
            limit < 1 ||
            limit > 100
        )
        {
            return res.status(400).json(
                {
                    success : false,
                    message : "Invalid page or limit "
                }
            )
        }

        if(typeof status !== "string"){
            return res.status(400).json(
                {
                    success : false,
                    message : "status must be a string "
                }
            )
        }

        const normalizedStatus = status.trim()

        const basePipline = [
            {
                $match : {
                    patient : req.user._id
                }
            },
            {
                $lookup : {
                    from : "doctors",
                    localField : "doctor",
                    foreignField : "_id",
                    as : "doctorData"
                }
            },
            {
                $unwind : "$doctorData"
            },
            {
                $lookup : {
                    from : "users",
                    localField : "doctorData.user",
                    foreignField : "_id",
                    as : "userData"
                }
            },
            {
                $unwind : "$userData"
            },
            {
                $lookup : {
                    from : "specialties",
                    localField : "doctorData.specialty",
                    foreignField : "_id",
                    as : "specialtyData"
                }
            },
            {
                $unwind : "$specialtyData"
            },

        ]

        if(normalizedStatus !== ""){
            if(!statuses.includes(normalizedStatus)){
                return res.status(400).json(
                    {
                        success : false,
                        message : "status is incorrect"
                    }
                )                
            }
            basePipline.splice(1, 0, {
                $match : {
                    status : normalizedStatus,
                }
            })
        }

        const skip = (page - 1) * limit

        const appointments = await Appointment.aggregate([
            ...basePipline,
            {
                $sort : {
                    startAt : -1,
                    _id : 1
                }
            },
            {
                $facet : {
                    data : [
                        {
                            $skip : skip
                        },
                        {
                            $limit : limit
                        },
                        {
                            $project : {
                                _id : 1,
                                "doctorName" : "$userData.name",
                                "specialtyName" : "$specialtyData.name",
                                startAt : 1,
                                endAt : 1,
                                status : 1,
                                currency : 1,
                                consultationFee : 1

                            }
                        }
                    ],
                    metadata : [
                        {
                            $count : "total"
                        }
                    ]
                }
            }

        ])

        const totalAppointments = appointments[0]?.metadata?.[0]?.total ?? 0
        const totalPages = Math.ceil(totalAppointments / limit)

        return res.status(200).json({
            success: true,
            data: appointments[0].data,
            pagination: {
                currentPage: page,
                limit,
                totalAppointments,
                totalPages,
                hasNextPage: page < totalPages,
                hasPreviousPage: page > 1 && totalPages > 0
            }
        });

    }
    catch (error){
        console.error(error.message)

        return res.status(500).json({
            success : false,
            message : "Internal server error."
        })
    }
}


// Get Doctor Appointments

const getDoctorAppointments = async (req , res) => {
    try{
        const doctor = await Doctor.findOne({user : req.user._id, isActive: true})
        if(!doctor){
            return res.status(404).json(
                {
                    success : false,
                    message : "Doctor not found"
                }
            )
        }
        const page = Number(req.query.page ?? 1)
        const limit = Number(req.query.limit ?? 10)
        const status = req.query.status ?? ""
        const from = req.query.from ?? ""
        const to = req.query.to ?? ""
        if(
            !Number.isInteger(page) ||
            !Number.isInteger(limit) ||
            page < 1 ||
            limit < 1 ||
            limit > 100
        )
        {
            return res.status(400).json(
                {
                    success : false,
                    message : "Invalid page or limit "
                }
            )
        }

        if(typeof status !== "string"){
            return res.status(400).json(
                {
                    success : false,
                    message : "status must be a string "
                }
            )
        }
        const normalizedStatus = status.trim()

        if(typeof from !== "string" || typeof to !== "string"){
            return res.status(400).json(
                {
                    success : false,
                    message : "from and to must be a string "
                }
            )
        }

        const normalizedFrom = from.trim()
        const normalizedTo = to.trim()

        const matchStage = {
                doctor: doctor._id
            };

        if(normalizedStatus !== ""){
            if(!statuses.includes(normalizedStatus)){
                return res.status(400).json(
                    {
                        success : false,
                        message : "status is incorrect"
                    }
                )                
            }
            matchStage.status = normalizedStatus
        }

        if(normalizedFrom !== "" || normalizedTo !== ""){
            if(normalizedFrom === ""){
                return res.status(400).json({
                    success : false,
                    message : "Key which call 'from' is required"
                })
            }

            if(normalizedTo === ""){
                return res.status(400).json({
                    success : false,
                    message : "Key which call 'to' is required"
                })
            }

            const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
            if(!dateRegex.test(normalizedFrom)){
                return res.status(400).json({
                    success : false,
                    message : "Formate of date must be such as (YYYY-MM-DD)"
                })
            }
            if(!dateRegex.test(normalizedTo)){
                return res.status(400).json({
                    success : false,
                    message : "Formate of date must be such as (YYYY-MM-DD)"
                })
            }

            const fromDate = DateTime.fromISO(normalizedFrom , {
                zone : "Africa/Cairo",
                setZone : true
            })
            const toDate = DateTime.fromISO(normalizedTo , {
                zone : "Africa/Cairo",
                setZone : true
            })

            if(!fromDate.isValid || !toDate.isValid){
                return res.status(400).json({
                    success : false,
                    message : "Invalid date formate"
                })
            }
            
            if(toDate < fromDate){
                return res.status(400).json({
                    success : false,
                    message : "Key which call 'to' must be after key which call 'from'. "
                })
            }

            const nextDate = toDate.plus({day : 1})
            const fromDateObject = fromDate.toJSDate()
            const toDateObject = nextDate.toJSDate()

            matchStage.startAt = {
                $gte : fromDateObject,
                $lt : toDateObject
            }
        }

        const skip = (page - 1) * limit

        const appointments = await Appointment.aggregate([
            {
                $match : matchStage
            },
            {
                $lookup : {
                    from : "users",
                    localField : "patient",
                    foreignField : "_id",
                    as : "userData"
                }
            },
            {
                $unwind : "$userData"
            },
            {
                $sort : {
                    startAt : 1
                }
            },
            {
                $facet : {
                    data : [
                        {
                            $skip : skip
                        },
                        {
                            $limit : limit
                        },
                        {
                            $project : {
                                _id : 1,
                                "patientName" : "$userData.name",
                                startAt : 1,
                                endAt : 1,
                                status : 1,
                                consultationFee : 1,
                                currency : 1
                            }
                        }
                    ],
                    metadata : [
                        {
                            $count : "total"
                        }
                    ]
                }
            }

        ])

        const totalAppointments = appointments[0]?.metadata?.[0]?.total ?? 0
        const totalPages = Math.ceil(totalAppointments / limit)

        return res.status(200).json({
            success: true,
            data: appointments[0].data,
            pagination: {
                currentPage: page,
                limit,
                totalAppointments,
                totalPages,
                hasNextPage: page < totalPages,
                hasPreviousPage: page > 1 && totalPages > 0
            }
        });

    }
    catch (error){
        console.error(error.message)

        return res.status(500).json({
            success : false,
            message : "Internal server error."
        })
    }
}


// Get Appointment Details

const getAppointmentDetails = async (req ,res) => {
    try{
        const _id = req.params.id
        if(!mongoose.isValidObjectId(_id)){
            return res.status(400).json({
                success : false,
                message : "Invaild id formate"
            })
        }

        const appointment = await Appointment.findById(_id)
            .select("_id startAt endAt status consultationFee currency cancellationReason")
            .populate({
                path : "patient",
                select : "name"
            })
            .populate({
                path: "doctor",
                populate: [
                    {
                        path: "user",
                        select : "name"
                    },
                    {
                        path : "specialty",
                        select : "name"
                    }
                ],
                select : "user specialty experienceYears consultationFee clinicAddress"
                
            })
        if(!appointment){
            return res.status(404).json({
                success : false,
                message : "Appointment not found"
            })
        }

        
        const user = req.user;
        const isPatientOwner = hasRole(user, "patient") && user._id.equals(appointment.patient._id);
        let isDoctorOwner = false;
        if (hasRole(user, "doctor")) {
            const doctor = await Doctor.findOne({ user: user._id, isActive: true }).select("_id");
            isDoctorOwner = Boolean(doctor && doctor._id.equals(appointment.doctor._id));
        }
        if (!hasRole(user, "admin") && !isPatientOwner && !isDoctorOwner) {
            return res.status(404).json({ success: false, message: "Appointment not found" });
        }

        // Return only safe payment metadata for the appointment. checkoutUrl and
        // provider secrets must never be exposed by the appointment details API.
        const payment = await Payment.findOne({ appointment: appointment._id })
            .sort({ createdAt: -1, _id: -1 })
            .select("_id appointment amount refundedAmount currency provider status checkoutStatus refundStatus reconciliationStatus createdAt updatedAt")
            .lean();

        return res.status(200).json({
            success : true,
            appointment,
            payment: payment || null,
        })


    }
    catch (error){
        console.error(error.message)

        return res.status(500).json({
            success : false,
            message : "Internal server error."
        })
    }
}


// Cancel Appointment

const cancelAppointment = async (req, res) => {
    try {
        const _id = req.params.id;

        // Validate Appointment ID
        if (!mongoose.isValidObjectId(_id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid ID format"
            });
        }

        const appointment = await Appointment.findById(_id);

        if (!appointment) {
            return res.status(404).json({
                success: false,
                message: "Appointment not found"
            });
        }

        // Check ownership and authorization
        const user = req.user;
        const owner = {};

        if (hasRole(user, "patient") && appointment.patient.equals(user._id)) {
            owner.patient = user._id;
        } else if (hasRole(user, "doctor")) {
            const doctor = await Doctor.findOne({ user: user._id, isActive: true });
            if (!doctor || !appointment.doctor.equals(doctor._id)) {
                return res.status(404).json({ success: false, message: "Appointment not found" });
            }
            owner.doctor = doctor._id;
        } else {
            return res.status(403).json({
                success: false,
                message: "You are not allowed to cancel this appointment."
            });
        }

        // Check current Appointment status
        if (appointment.status === "cancelled") {
            return res.status(400).json({
                success: false,
                message: "The appointment was cancelled beforehand."
            });
        }

        if (!["pending_payment", "confirmed"].includes(appointment.status)) {
            return res.status(400).json({
                success: false,
                message: "You can't cancel this appointment"
            });
        }

        // Appointment must be in the future
        if (appointment.startAt.getTime() <= Date.now()) {
            return res.status(400).json({
                success: false,
                message: "You can't cancel this appointment"
            });
        }

        // Late-cancellation policy: patients cannot cancel a confirmed appointment too close to its start.
        // Doctors are exempt. Set CANCELLATION_MIN_HOURS=0 to disable.
        const minHours = Number(process.env.CANCELLATION_MIN_HOURS ?? 2);
        if (owner.patient && appointment.status === "confirmed" && minHours > 0 &&
            appointment.startAt.getTime() - Date.now() < minHours * 60 * 60 * 1000) {
            return res.status(409).json({
                success: false,
                code: "CANCELLATION_WINDOW_CLOSED",
                message: `Confirmed appointments cannot be cancelled less than ${minHours} hours before the start time. Please contact the doctor.`
            });
        }

        // Validate request body
        const body = req.body ?? {};

        if (
            typeof body !== "object" ||
            Array.isArray(body)
        ) {
            return res.status(400).json({
                success: false,
                message: "Request body must be an object"
            });
        }

        // Validate allowed fields
        const allowedFields = ["cancellationReason"];

        const hasInvalidFields = Object.keys(body).some(
            field => !allowedFields.includes(field)
        );

        if (hasInvalidFields) {
            return res.status(400).json({
                success: false,
                message: "Request contains invalid fields"
            });
        }

        // Validate cancellation reason
        const cancellationReason = body.cancellationReason ?? "";

        if (typeof cancellationReason !== "string") {
            return res.status(400).json({
                success: false,
                message: "Cancellation reason must be a string"
            });
        }

        const normalizedCancellationReason = cancellationReason.trim();

        if (normalizedCancellationReason.length > 500) {
            return res.status(400).json({
                success: false,
                message: "Cancellation reason must not exceed 500 characters"
            });
        }

        // Cancel the appointment and reconcile related local payment states atomically.
        const session = await mongoose.startSession();
        let updatedAppointment;

        try {
            await session.withTransaction(async () => {
                updatedAppointment = await Appointment.findOneAndUpdate(
                    {
                        _id: appointment._id,
                        ...owner,
                        status: { $in: ["pending_payment", "confirmed"] },
                        startAt: { $gt: new Date() }
                    },
                    {
                        $set: {
                            status: "cancelled",
                            cancellationReason: normalizedCancellationReason,
                            holdExpiresAt: null
                        }
                    },
                    {
                        returnDocument: "after",
                        session,
                        runValidators: true
                    }
                );

                if (!updatedAppointment) {
                    const conflict = new Error("Appointment could not be cancelled because its state changed.");
                    conflict.statusCode = 409;
                    throw conflict;
                }

                // Unpaid attempts are closed locally. A late provider success webhook
                // can still be correlated and will be marked for refund/reconciliation.
                await Payment.updateMany(
                    {
                        appointment: appointment._id,
                        status: "pending",
                        provider: { $in: ["paymob", "kashier"] }
                    },
                    {
                        $set: {
                            status: "cancelled",
                            checkoutStatus: "cancelled"
                        }
                    },
                    { session }
                );

                await Payment.updateMany(
                    {
                        appointment: appointment._id,
                        status: "pending",
                        provider: "cash"
                    },
                    { $set: { status: "cancelled" } },
                    { session }
                );

                // Do not issue refunds automatically. Preserve the successful payment
                // and flag it for the Admin refund workflow (manual for cash).
                await Payment.updateMany(
                    {
                        appointment: appointment._id,
                        status: "succeeded"
                    },
                    {
                        $set: {
                            refundStatus: "required",
                            reconciliationStatus: "refund_required",
                            reconciliationNote: "Appointment cancelled after successful payment; Admin refund action is required."
                        }
                    },
                    { session }
                );

                await Payment.updateMany(
                    {
                        appointment: appointment._id,
                        status: "partially_refunded"
                    },
                    {
                        $set: {
                            reconciliationStatus: "under_review",
                            reconciliationNote: "Appointment cancelled after a partial refund; Admin must reconcile the remaining refundable balance with the provider."
                        }
                    },
                    { session }
                );
            });
        } finally {
            await session.endSession();
        }

        // Create cancellation notifications
        try {
            await notificationService.createAppointmentCancellationNotifications({
                appointmentId: updatedAppointment._id,
                cancellationReason: updatedAppointment.cancellationReason
            });
        } catch (notificationError) {
            console.error(
                "[Appointment Controller] Could not create cancellation notifications:",
                notificationError
            );
        }

        try {
            const waitlistService = require("../services/waitlist/waitlistService");
            await waitlistService.offerNextWaitlistEntry({
                doctorId: updatedAppointment.doctor,
                slotStart: updatedAppointment.startAt,
                slotEnd: updatedAppointment.endAt
            });
        } catch (waitlistError) {
            console.error("[Appointment Controller] Could not offer the freed slot to the waitlist:", waitlistError);
        }

        return res.status(200).json({
            success: true,
            message: "Your appointment has been cancelled.",
            data: {
                appointment: updatedAppointment
            }
        });

    } catch (error) {
        if (error.statusCode === 409) {
            return res.status(409).json({
                success: false,
                message: error.message
            });
        }

        console.error("[Cancel Appointment]", error);

        return res.status(500).json({
            success: false,
            message: "Internal server error."
        });
    }
};


// Update Appointment Status

const updateAppointmentStatus = async (req , res) => {
    try{
        // التحقق من ID.
        const _id = req.params.id
        if(!mongoose.isValidObjectId(_id)){
            return res.status(400).json({
                success : false,
                message : "Invaild id formate"
            })
        }

        const appointment = await Appointment.findById(_id)
        if(!appointment){
            return res.status(404).json({
                success : false,
                message : "Appointment not found"
            })
        }

        // التأكد أن الموعد يخص الطبيب الحالي
        const doctor = await Doctor.findOne({user : req.user._id , isActive : true})
        if(!doctor){
            return res.status(404).json({
                success : false,
                message : "Appointment not found"
            })            
        }
        if(!appointment.doctor.equals(doctor._id)){
            return res.status(404).json({
                success : false,
                message : "Appointment not found"
            })
        }        

        // التأكد أن الحالة الحالية confirmed.
        if(appointment.status !== "confirmed"){
            return res.status(400).json({
                success : false,
                message : "You Can't update this appointment"
            })
        }

  // body التاكد من وجود ال 
        if(!req.body || Array.isArray(req.body) || typeof(req.body) !== "object" || Object.keys(req.body).length === 0){
            return res.status(400).json({
                success: false,
                error: "Request body is required."
            });
        }
        
        // التاكد من عدم دخول حقل غير مسموح بيه
        const hasInvalidFields = Object.keys(req.body).some(
            (field) => !["status"].includes(field)
        )

        if(hasInvalidFields){
            return res.status(400).json(
                {
                    success : false,
                    message : "Request contains invalid Fields"
                }
            )
        }

        // السماح فقط بـ completed أو no_show.
        const status = req.body.status ?? ""
        if(typeof status !== "string"){
            return res.status(400).json(
                {
                    success : false,
                    message : "status must be a string"
                }
            )            
        }
        
        const normalizedStatus = status.trim()
        if(normalizedStatus === ""){
            return res.status(400).json({
                success : false,
                message : "status is required"
            })
        }

        if(!["completed" , "no_show"].includes(normalizedStatus)){
            return res.status(400).json({
                success : false,
                message : "Invalid status value. Status must be completed or no_show."
            })
        }

        // التأكد أن موعد الكشف انتهى قبل تغيير الحالة.
        const now = new Date()
        if(appointment.endAt.getTime() > now){
            return res.status(400).json({
                success : false,
                message : "You can't update this appointment."
            })
        }

        //  حفظ الحالة الجديدة.
        const updatedAppointment =  await Appointment.findOneAndUpdate(
            {
                _id: appointment._id,
                doctor : doctor._id,
                status: "confirmed",
                endAt : {$lte : now}
            },
            {
                $set: {
                    status: normalizedStatus,
                }
            },
            {
                returnDocument: "after",
                runValidators: true
            }
        );

        if(!updatedAppointment){
            return res.status(409).json({
                success : false,
                message : "The operation failed; please try again later."
            })
        }
        return res.status(200).json({
            success : true,
            message : "Appointment has been updated."
        })

    }
    catch (error){
        console.error(error.message)

        return res.status(500).json({
            success : false,
            message : "Internal server error."
        })
    }
}

module.exports = {
    createAppointment,
    getPatientAppointments,
    getDoctorAppointments,
    getAppointmentDetails,
    cancelAppointment,
    updateAppointmentStatus
    
}

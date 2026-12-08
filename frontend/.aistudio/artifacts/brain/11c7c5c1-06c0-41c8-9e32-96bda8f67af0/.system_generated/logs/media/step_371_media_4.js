const mongoose = require("mongoose");
const Doctor = require("../models/Doctor");
const Availability = require("../models/Availability");
const Appointment = require("../models/Appointment");

const allowedFields = [
    "dayOfWeek",
    "startTime",
    "endTime",
    "slotDurationMinutes"
]
const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

const weekdayNumbers = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6
};

function getCairoAppointmentInterval(appointment) {
    const formatter = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Africa/Cairo",
        weekday: "short",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23"
    });
    const getParts = date => Object.fromEntries(
        formatter.formatToParts(new Date(date))
            .filter(part => part.type !== "literal")
            .map(part => [part.type, part.value])
    );
    const start = getParts(appointment.startAt);
    const end = getParts(appointment.endAt);
    return {
        dayOfWeek: weekdayNumbers[start.weekday],
        startMinutes: Number(start.hour) * 60 + Number(start.minute),
        endDayOfWeek: weekdayNumbers[end.weekday],
        endMinutes: Number(end.hour) * 60 + Number(end.minute)
    };
}

function timeToMinutes(value) {
    const [hours, minutes] = value.split(":").map(Number);
    return hours * 60 + minutes;
}

async function findAppointmentsInvalidatedByAvailabilityChange({
    doctorId,
    oldDay,
    oldStart,
    oldEnd,
    newDay,
    newStart,
    newEnd,
    newDuration
}) {
    const now = new Date();
    const appointments = await Appointment.find({
        doctor: doctorId,
        startAt: { $gte: now },
        $or: [
            { status: "confirmed" },
            { status: "pending_payment", holdExpiresAt: { $gt: now } }
        ]
    }).select("startAt endAt").lean();

    const oldStartMinutes = timeToMinutes(oldStart);
    const oldEndMinutes = timeToMinutes(oldEnd);
    const nextStartMinutes = timeToMinutes(newStart);
    const nextEndMinutes = timeToMinutes(newEnd);

    return appointments.filter(appointment => {
        const interval = getCairoAppointmentInterval(appointment);
        // Only bookings that fell inside the existing weekly availability are
        // affected by an edit to this availability record.
        if (interval.dayOfWeek !== oldDay || interval.endDayOfWeek !== oldDay) return false;
        const overlapsOldAvailability =
            interval.startMinutes < oldEndMinutes && interval.endMinutes > oldStartMinutes;
        if (!overlapsOldAvailability) return false;

        const fitsNewAvailability =
            interval.dayOfWeek === newDay &&
            interval.startMinutes >= nextStartMinutes &&
            interval.endMinutes <= nextEndMinutes &&
            (interval.startMinutes - nextStartMinutes) % newDuration === 0;

        return !fitsNewAvailability;
    });
}

// CREATE NEW AVAILABILITY.
const createAvailability = async (req , res) => {
    try{
        //   لتخزين الحقول object تعريف
        const fields = {}

        //  التاكد من ان المستخدم عنده حساب ك دكتور مفعل
        const userId = req.user._id
        const doctorExisted = await Doctor.findOne({user : userId ,isAcceptingAppointments: true , isActive : true})
        if(! doctorExisted){
            return res.status(400).json({
                success : false,
                message : "You can't create availability please check your doctor account "
            })
        }
        fields.doctor = doctorExisted._id

        // body التاكد من وجود ال 
        if(!req.body || Array.isArray(req.body) || typeof(req.body) !== "object" || Object.keys(req.body).length === 0){
            return res.status(400).json({
                success: false,
                error: "Request body is required."
            });
        }
        
        // التاكد من عدم دخول حقل غير مسموح بيه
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

        const {dayOfWeek , startTime , endTime , slotDurationMinutes} = req.body

        // التاكد من وجود كل الحقول اللى الزامى المستخدم يدخلها
        if(
            ! Object.hasOwn(req.body , "dayOfWeek") ||
            ! Object.hasOwn(req.body , "startTime") ||
            ! Object.hasOwn(req.body , "endTime")
        )
        {
            return res.status(400).json({
                success : false,
                message : "Day of week, start time ,and end time are required"
            })
        }

        // dayOfWeek التاكد من صحة البيانات الموجودة داخل الحقل 
        if(!Number.isInteger(dayOfWeek)){
            return res.status(400).json({
                success : false,
                message : "Day of week must be a number"
            }) 
        }

        if(dayOfWeek < 0 || dayOfWeek > 6){
            return res.status(400).json({
                success : false,
                message : "Day of week must be from 0 to 6"
            })
        }

        fields.dayOfWeek = dayOfWeek

        // startTime التاكد من صحة البيانات الموجودة داخل الحقل 

        if(typeof startTime != "string"){
            return res.status(400).json({
                success : false,
                message : "Start time must be a string"
            })            
        }

        const normalizedStartTime = startTime.trim()

        if(! timeRegex.test(normalizedStartTime)){
            return res.status(400).json({
                success : false,
                message : "Invalid start time formate"
            })
        }

        fields.startTime = normalizedStartTime
        // endTime التاكد من صحة البيانات الموجودة داخل الحقل 

        if(typeof endTime != "string"){
            return res.status(400).json({
                success : false,
                message : "End time must be a string"
            })            
        }

        const normalizedEndTime = endTime.trim()

        if(! timeRegex.test(normalizedEndTime)){
            return res.status(400).json({
                success : false,
                message : "Invalid end time formate"
            })
        }

        fields.endTime = normalizedEndTime

        if(normalizedStartTime >= normalizedEndTime){
            return res.status(400).json({
                success : false,
                message : "end time precedes the start time."
            })
        }

        const overlap = await Availability.findOne({
            doctor: doctorExisted._id,
            dayOfWeek,
            isActive: true,
            startTime: { $lt: normalizedEndTime },
            endTime: { $gt: normalizedStartTime }
        });

        if(overlap){
            return res.status(409).json({
                success : false,
                message : "This period overlaps with your active periods."
            })
        }
        // اذا وجد slotDurationMinutes التاكد من صحة البيانات الموجودة داخل الحقل  
        if(Object.hasOwn(req.body , "slotDurationMinutes")){
            if(!Number.isInteger(slotDurationMinutes)){
                return res.status(400).json({
                    success : false,
                    message : "slotDurationMinutes must be a number"
                }) 
            }

            if(slotDurationMinutes < 5 || slotDurationMinutes > 240){
                return res.status(400).json({
                    success : false,
                    message : "slotDurationMinutes must be from 5 to 240 minites"
                })
            }
        }




        const newAvailability = await new Availability({...fields , slotDurationMinutes})
        await newAvailability.save()

        return res.status(201).json(
            {
                success : true,
                data : {
                    availability : newAvailability
                }
            }
        )


    }catch(error){
        console.error(error)

        return res.status(500).json({
            success : false,
            message : "Internal server error."
        })
    }
}

// GET DOCTOR AVAILABILTIES
const getAvailabilities = async (req , res) => {
    try{
        const doctorId = req.params.doctorId
        if(!mongoose.isValidObjectId(doctorId)){
            return res.status(400).json({
                success : false,
                message : "Invalid id format"
            })
        }

        const doctorExisted = await Doctor.findOne({_id : doctorId ,isAcceptingAppointments: true , isActive : true})
        if(! doctorExisted){
            return res.status(404).json({
                success : false,
                message : "Doctor not found"
            })
        }

        const data = await Availability.find({ doctor : doctorExisted._id, isActive : true})
        .sort({
            dayOfWeek : 1,
            startTime : 1
        })
        .select("dayOfWeek startTime endTime slotDurationMinutes")

        return res.status(200).json(
            {
                success : true,
                data,
            }
        )
        

    }catch(error){
        return res.status(500).json(
            {
                success : false,
                message : "Internal server error."
            }
        )
    }
}


// Update Availability
const updateAvailability = async (req ,res) => {
    try{
        const _id = req.params.id
        if(!mongoose.isValidObjectId(_id)){
            return res.status(400).json({
                success : false,
                message : "Invalid id format"
            })
        }

        const doctor = await Doctor.findOne({user : req.user._id, isActive: true})
        if(!doctor){
            return res.status(400).json({
                success : false,
                message : "Check your doctor account."
            })
        }

        const existedAvailability = await Availability.findOne({_id , doctor : doctor._id})
        if(!existedAvailability){
            return res.status(404).json({
                success : false,
                message : "Availability not found"
            })
        }

        const updates = {}
        
        if(!req.body || Array.isArray(req.body) || typeof(req.body) !== "object" || Object.keys(req.body).length === 0){
            return res.status(400).json({
                success: false,
                error: "Request body is required."
            });
        }
        
        // التاكد من عدم دخول حقل غير مسموح بيه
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

        const {dayOfWeek , startTime , endTime , slotDurationMinutes} = req.body

        if(Object.hasOwn(req.body , "dayOfWeek")){
            // dayOfWeek التاكد من صحة البيانات الموجودة داخل الحقل 
            if(!Number.isInteger(dayOfWeek)){
                return res.status(400).json({
                    success : false,
                    message : "Day of week must be a number"
                }) 
            }

            if(dayOfWeek < 0 || dayOfWeek > 6){
                return res.status(400).json({
                    success : false,
                    message : "Day of week must be from 0 to 6"
                })
            }

            updates.dayOfWeek = dayOfWeek
        }

        // startTime التاكد من صحة البيانات الموجودة داخل الحقل 

        if(Object.hasOwn(req.body , "startTime")){
            if(typeof startTime != "string"){
                return res.status(400).json({
                    success : false,
                    message : "Start time must be a string"
                })            
            }

            const normalizedStartTime = startTime.trim()

            if(! timeRegex.test(normalizedStartTime)){
                return res.status(400).json({
                    success : false,
                    message : "Invalid start time formate"
                })
            }

            updates.startTime = normalizedStartTime
        }
        // endTime التاكد من صحة البيانات الموجودة داخل الحقل 

        if(Object.hasOwn(req.body , "endTime")){
            if(typeof endTime != "string"){
                return res.status(400).json({
                    success : false,
                    message : "End time must be a string"
                })            
            }

            const normalizedEndTime = endTime.trim()

            if(! timeRegex.test(normalizedEndTime)){
                return res.status(400).json({
                    success : false,
                    message : "Invalid end time formate"
                })
            }

            updates.endTime = normalizedEndTime
        }




        const newDay = updates.dayOfWeek ?? existedAvailability.dayOfWeek;

        const newStart = updates.startTime ?? existedAvailability.startTime;

        const newEnd = updates.endTime ?? existedAvailability.endTime;

        if(newStart >= newEnd){
             return res.status(400).json({
                success : false,
                message : "end time precedes the start time."
            })
        }
        
        if(existedAvailability.isActive){
            const overlap = await Availability.findOne({
                _id : {$ne : existedAvailability._id},
                doctor: doctor._id,
                dayOfWeek : newDay,
                startTime: { $lt: newEnd },
                endTime: { $gt: newStart },
                isActive : true
            });

            if(overlap){
                return res.status(409).json({
                    success : false,
                    message : "This period overlaps with your active periods."
                })
            }
        }
        // اذا وجد slotDurationMinutes التاكد من صحة البيانات الموجودة داخل الحقل  
        if(Object.hasOwn(req.body , "slotDurationMinutes")){
            if(!Number.isInteger(slotDurationMinutes)){
                return res.status(400).json({
                    success : false,
                    message : "slotDurationMinutes must be a number"
                }) 
            }

            if(slotDurationMinutes < 5 || slotDurationMinutes > 240){
                return res.status(400).json({
                    success : false,
                    message : "slotDurationMinutes must be from 5 to 240 minites"
                })
            }
            updates.slotDurationMinutes = slotDurationMinutes
        }

        const newDuration = updates.slotDurationMinutes ?? existedAvailability.slotDurationMinutes;
        const invalidatedAppointments = await findAppointmentsInvalidatedByAvailabilityChange({
            doctorId: doctor._id,
            oldDay: existedAvailability.dayOfWeek,
            oldStart: existedAvailability.startTime,
            oldEnd: existedAvailability.endTime,
            newDay,
            newStart,
            newEnd,
            newDuration
        });

        if (invalidatedAppointments.length) {
            return res.status(409).json({
                success: false,
                message: "This availability change would invalidate existing future appointments. Keep their times covered or cancel/reschedule those appointments first.",
                details: { affectedAppointments: invalidatedAppointments.length }
            });
        }

        const data = await Availability.findOneAndUpdate(
            { _id, doctor: doctor._id },
            updates,
            { returnDocument: "after", runValidators: true }
        )
        .select("dayOfWeek startTime endTime slotDurationMinutes")
        
        if(!data){
            return res.status(404).json({
                success : false,
                message : "Availability not found"
            })
        }

        return res.status(200).json({
            success : true,
            data , 
        })

    }
    catch (error){
        console.error(error)
        return res.status(500).json({
            success : false,
            message : "Internal server error."
        })
    }
}


// Update Availability Status

const updateAvailabilityStatus = async (req , res) => {
    try{
        const _id = req.params.id
        if(!mongoose.isValidObjectId(_id)){
            return res.status(400).json({
                success : false,
                message : "Invalid id format"
            })
        }

        const doctor = await Doctor.findOne({user : req.user._id, isActive: true})
        if(!doctor){
            return res.status(400).json({
                success : false,
                message : "Check your doctor account."
            })
        }

        const existedAvailability = await Availability.findOne({_id , doctor : doctor._id})
        if(!existedAvailability){
            return res.status(404).json({
                success : false,
                message : "Availability not found"
            })
        }

        if(!req.body || Array.isArray(req.body) || typeof(req.body) !== "object" || Object.keys(req.body).length === 0){
            return res.status(400).json({
                success: false,
                error: "Request body is required."
            });
        }
        
        // التاكد من عدم دخول حقل غير مسموح بيه
        const hasInvalidFields = Object.keys(req.body).some(
            (field) => !["isActive"].includes(field)
        )

        if(hasInvalidFields){
            return res.status(400).json(
                {
                    success : false,
                    message : "Request contains invalid Fields"
                }
            )
        }

        if(!Object.hasOwn(req.body , "isActive")){
            return res.status(400).json({
                success : false,
                message : "isActive is required."
            })
        }

        const isActive = req.body.isActive

        if(typeof isActive !== "boolean"){
            return res.status(400).json({
                success : false,
                message : "isActive must be a boolean."
            })
        }

        if(isActive && !existedAvailability.isActive){
            const dayOfWeek = existedAvailability.dayOfWeek
            const startTime = existedAvailability.startTime
            const endTime = existedAvailability.endTime

            const overlap = await Availability.findOne({
                _id : {$ne : existedAvailability._id},
                doctor: doctor._id,
                dayOfWeek,
                startTime: { $lt: endTime },
                endTime: { $gt: startTime },
                isActive: true
            });

            if(overlap){
                return res.status(409).json({
                    success : false,
                    message : "This period overlaps with your active periods."
                })
            }
        }


        if (!isActive) {
            const affectedAppointments = await findAppointmentsInvalidatedByAvailabilityChange({
                doctorId: doctor._id,
                oldDay: existedAvailability.dayOfWeek,
                oldStart: existedAvailability.startTime,
                oldEnd: existedAvailability.endTime,
                newDay: -1,
                newStart: "00:00",
                newEnd: "00:00",
                newDuration: existedAvailability.slotDurationMinutes
            });

            if (affectedAppointments.length) {
                return res.status(409).json({
                    success: false,
                    message: "This availability cannot be deactivated while future appointments still depend on it. Cancel or reschedule those appointments first.",
                    details: { affectedAppointments: affectedAppointments.length }
                });
            }
        }

        existedAvailability.isActive = isActive
        await existedAvailability.save()

        const data = existedAvailability.toObject()

        delete data.doctor
        delete data.createdAt
        delete data.updatedAt
        delete data.__v

        return res.status(200).json({
            success : true,
            data
        })


    }
    catch(error){
        console.log(error)
        return res.status(500).json({
            success : false,
            message : "Internal server error."
        })
    }
}

module.exports = {
    createAvailability,
    getAvailabilities,
    updateAvailability,
    updateAvailabilityStatus
}
const mongoose = require("mongoose")
const Specialty = require("../models/Specialty");

const allowedFields = [
    "name",
    "description"
]

// GET ALL SPECIALTIES
const getSpecialties = async (req ,res) => {
    try{
        const page = Number(req.query.page ?? 1)
        const limit = Number(req.query.limit ?? 10)
        const name = req.query.name ?? ""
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

        const skip = (page - 1) * limit
        const basePipeline = [
            {
                $match : {
                    isActive : true
                }
            }
        ]

        if(typeof name !== "string"){
            return res.status(400).json({
                success : false,
                message : "name must be string"
            })
        }

        if(name.trim() !== ""){
            const escapedName = name.trim().replace(
                /[.*+?^${}()|[\]\\]/g,
                "\\$&"
            );

            const searchRegex = new RegExp(escapedName, "i");

            basePipeline.push({
                $match : {
                    name : searchRegex
                }
            })
        }
        
        const result = await Specialty.aggregate([
            ...basePipeline,
            {
                $facet : {
                    data : [
            {
                        $sort : {
                                name : 1,
                                _id : 1
                            }
                        },

                        {
                            $skip : skip
                        },

                        {
                            $limit : limit
                        },
                        {
                            $project : {
                                isActive : 0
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

        const totalSpecialties = result[0]?.metadata?.[0]?.total ?? 0
        const totalPages = Math.ceil(totalSpecialties / limit)

        return res.status(200).json({
            success: true,
            data: result[0].data,
            pagination: {
                currentPage: page,
                limit,
                totalSpecialties,
                totalPages,
                hasNextPage: page < totalPages,
                hasPreviousPage: page > 1 && totalPages > 0
            }
        });

    }catch (error) {
        console.error("Get all specialties error:", error);

        return res.status(500).json({
            success: false,
            message: "Internal server error."
        });
    }
}



// CREATE OR ADD NEW SPEICALTY TO DATABASE

const createSpecialty = async (req , res) => {
    try{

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

        const {name , description} = req.body
        if(
            !name || 
            typeof name !== "string"
        )
        {
            return res.status(400).json(
                {
                    success : false,
                    message : "name is required , and its value must be string"
                }
            )
        }

        const fields = {}
        
        const normalizedName = name.trim()

        if(!normalizedName ){
            return res.status(400).json(
                {
                    success : false,
                    message : "name is required"
                }
            )
        }

        if(normalizedName.length > 100){
            return res.status(400).json(
                {
                    success : false,
                    message : "name must not exceed 100 characters"
                }
            )
        }

        fields.name = normalizedName

        if(Object.hasOwn(req.body , "description")){
            if(typeof description !== "string"){
                return res.status(400).json({
                    success : false,
                    message : "description must be a string"
                })
            }
            const normalizedDescription = description.trim()

            if(normalizedDescription.length > 500){
                return res.status(400).json(
                    {
                        success : false,
                        message : "description must not exceed 500 characters"
                    }
                )
            }

            fields.description = normalizedDescription
        }
        const specialty = await Specialty.findOne({name : normalizedName})
        if(specialty){
            return res.status(409).json({
                success : false,
                message : "Specialty name already exists"
            })
        }

        const newSpecialty = new Specialty(fields)
        await newSpecialty.save()

        return res.status(201).json({
            success : true,
            message : "Created Successfully"
        })

    }catch(error){
        console.log("Create specialty error: " , error)

        if(error.code === 11000){
            return res.status(409).json(
                {
                    success : false,
                    message : "Specialty name already exists"
                }
            )
        }
        return res.status(500).json({
            success: false,
            message: "Internal server error."
        });
    }
}


// TO UPDATE NAME OR DESCRIPTION OF A SPECIALTY BY ID
const updateSpecialty = async (req , res) => {
    try{
        const _id = req.params.id
        if(!mongoose.isValidObjectId(_id)){
            return res.status(400).json(
                {
                    success : false,
                    message : "Invalid format id"
                }
            )
        }

        const specialty = await Specialty.findById(_id)
        if(! specialty){
            return res.status(404).json(
                {
                    success : false,
                    message : "Specialty Not Found"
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
        
        const updates = {}
        const {name , description} = req.body
        if(Object.hasOwn(req.body , "name")){
            if(typeof name !== "string"){
                return res.status(400).json({
                    success : false,
                    message : "name must be string"
                })
            }

            const normalizedName = name.trim()
            if(!normalizedName ){
                return res.status(400).json(
                    {
                        success : false,
                        message : "name is required"
                    }
                )
            }

            if(normalizedName.length > 100){
                return res.status(400).json(
                    {
                        success : false,
                        message : "name must not exceed 100 characters"
                    }
                )
            }

            const specialty = await Specialty.findOne({
                name : normalizedName,
                _id : {$ne : _id}
            })
            if(specialty){
                return res.status(409).json({
                    success : false,
                    message : "Specialty name already exists"
                })
            }

            updates.name = normalizedName
        }

        if(Object.hasOwn(req.body , "description")){
            if(typeof description !== "string"){
                return res.status(400).json({
                    success : false,
                    message : "description must be string"
                })
            }

            const normalizedDescription = description.trim()

            if(normalizedDescription.length > 500){
                return res.status(400).json(
                    {
                        success : false,
                        message : "description must not exceed 500 characters"
                    }
                )
            }

            updates.description = normalizedDescription
        }

        if (Object.keys(updates).length === 0) {
            return res.status(400).json({
                success: false,
                message: "At least one field is required for update"
            });
        }

        const updatedSpecialty = await Specialty.findByIdAndUpdate(_id , updates , {returnDocument : "after" , runValidators : true})
        .select({
            name : 1,
            description : 1,
        })



        if (!updatedSpecialty) {
            return res.status(404).json({
                success: false,
                message: "Specialty not found"
            });
        }

        return res.status(200).json({
            success : true,
            data : updatedSpecialty
        })


    }catch(error){
        console.error("Update specialty error: " , error.message)

        if(error.code === 11000){
            return res.status(409).json({
                success : false,
                message : "Specialty name already exists"
            })
        }
        return res.status(500).json({
            success : false,
            message : "Internal server error."
        })
    }
}

// TO MAKE SPECIALTY DISACTIVE

const updateSpecialtyStatus = async (req , res) => {
    try{
        const _id = req.params.id
        if(!mongoose.isValidObjectId(_id)){
            return res.status(400).json(
                {
                    success : false,
                    message : "Invalid format id"
                }
            )
        }

        const specialty = await Specialty.findById(_id)
        if(! specialty){
            return res.status(404).json(
                {
                    success : false,
                    message : "Specialty Not Found"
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
        
        const {isActive} = req.body
        if(!Object.hasOwn(req.body , "isActive") || typeof isActive !== "boolean"){
            return res.status(400).json({
                success : false,
                message : "isActive is required and must be boolean"
            })
        }
        const updatedSpecialty = await Specialty.findByIdAndUpdate(_id , {isActive} , {returnDocument : "after" , runValidators : true})
        .select({
            name : 1,
            description : 1,
            isActive : 1
        })

        if (!updatedSpecialty) {
            return res.status(404).json({
                success: false,
                message: "Specialty not found"
            });
        }

        return res.status(200).json({
            success : true,
            data : updatedSpecialty
        })


    }catch(error){
        console.error("Update specialty error: " , error.message)
        return res.status(500).json({
            success : false,
            message : "Internal server error."
        })
    }
}



// Admin-only listing includes inactive specialties so an Admin can re-enable them.
const getAdminSpecialties = async (req, res) => {
    try {
        const page = Number(req.query.page ?? 1);
        const limit = Number(req.query.limit ?? 100);
        if (!Number.isInteger(page) || !Number.isInteger(limit) || page < 1 || limit < 1 || limit > 100) {
            return res.status(400).json({ success: false, message: "Invalid page or limit." });
        }
        if (req.query.name !== undefined && typeof req.query.name !== "string") {
            return res.status(400).json({ success: false, message: "name must be a string." });
        }

        const filter = {};
        if (req.query.name?.trim()) {
            const escapedName = req.query.name.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            filter.name = new RegExp(escapedName, "i");
        }
        if (req.query.isActive !== undefined) {
            if (!["true", "false"].includes(String(req.query.isActive))) {
                return res.status(400).json({ success: false, message: "isActive must be true or false." });
            }
            filter.isActive = String(req.query.isActive) === "true";
        }

        const [data, total] = await Promise.all([
            Specialty.find(filter)
                .select("_id name description isActive createdAt updatedAt")
                .sort({ name: 1, _id: 1 })
                .skip((page - 1) * limit)
                .limit(limit)
                .lean(),
            Specialty.countDocuments(filter)
        ]);

        return res.status(200).json({
            success: true,
            data,
            pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
        });
    } catch (error) {
        console.error("Admin get specialties error:", error);
        return res.status(500).json({ success: false, message: "Internal server error." });
    }
};

module.exports = {
    getSpecialties,
    getAdminSpecialties,
    createSpecialty,
    updateSpecialty,
    updateSpecialtyStatus
}

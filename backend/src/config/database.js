const mongoose = require("mongoose");

const connectDB = async () => {
    const uri = process.env.MONGODB_URI;
    if (!uri) {
        throw new Error("MONGODB_URI is not configured.");
    }

    try {
        await mongoose.connect(uri, {
            serverSelectionTimeoutMS: Number(process.env.MONGODB_SERVER_SELECTION_TIMEOUT_MS || 10000),
            autoIndex: process.env.NODE_ENV !== "production"
        });

        const hello = await mongoose.connection.db.admin().command({ hello: 1 });
        const supportsTransactions = Boolean(hello.setName || hello.msg === "isdbgrid");
        if (!supportsTransactions) {
            const message = "MongoDB is running as a standalone server. MediBook payment and multi-document appointment workflows require a replica set or sharded cluster for transactions.";
            if (process.env.NODE_ENV === "production") {
                throw new Error(message);
            }
            console.warn(`[MongoDB] WARNING: ${message}`);
        }

        console.log(`MongoDB connected successfully (database: ${mongoose.connection.db.databaseName})`);
    } catch (error) {
        console.error("MongoDB connection failed:", error.message);
        throw error;
    }
};

module.exports = connectDB;

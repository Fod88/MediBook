require("dotenv").config();

const mongoose = require("mongoose");

const connectDB = require("./src/config/database");
const User = require("./src/models/User");

const testModels = async () => {
  try {
    // 1. Connect to MongoDB
    await connectDB();

    // 2. Create a temporary test user
    const testUser = await User.create({
      name: "MediBook Test",
      email: `test-${Date.now()}@example.com`,
      password: "TestPassword123!",
      role: "patient",
    });

    console.log("\nTest user created successfully:");
    console.log({
      id: testUser._id.toString(),
      email: testUser.email,
      role: testUser.role,
    });

    // 3. Find the user in MongoDB
    const foundUser = await User.findById(testUser._id);

    if (!foundUser) {
      throw new Error("Test user was not found in MongoDB.");
    }

    console.log("\nTest user retrieved successfully.");

    // 4. Delete the temporary test user
    await User.findByIdAndDelete(testUser._id);

    console.log("Test user deleted successfully.");
    console.log("\nMongoDB model test passed!");
  } catch (error) {
    console.error("\nMongoDB model test failed:", error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
};

testModels();
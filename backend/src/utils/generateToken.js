const jwt = require("jsonwebtoken");

const generateToken = (user) => {
    if (!process.env.JWT_SECRET) {
        throw new Error("JWT_SECRET is not configured.");
    }

    if (!user || !user._id) {
        throw new Error("A valid user is required to generate a token.");
    }

    return jwt.sign(
        {
            _id: user._id.toString(),
            tokenVersion: Number(user.tokenVersion || 0)
        },
        process.env.JWT_SECRET,
        {
            expiresIn: process.env.JWT_EXPIRES_IN || "1d",
            algorithm: "HS256"
        }
    );
};

module.exports = generateToken;
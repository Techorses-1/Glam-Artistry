const mongoose = require("mongoose");

// Stores the single Instagram access token (one document, key = "main").
// The token is refreshed by a cron job, so it must live in the database, not in .env.
const instagramTokenSchema = new mongoose.Schema(
    {
        key: { type: String, default: "main", unique: true },
        accessToken: { type: String, required: true },
        expiresAt: { type: Date, required: true },
        lastRefreshedAt: { type: Date, default: null },
        // The .env token this document was created from.
        // If .env gets a new token later, we detect the change and re-seed.
        seededFrom: { type: String, default: "" },
    },
    { timestamps: true }
);

module.exports = mongoose.model("InstagramToken", instagramTokenSchema);
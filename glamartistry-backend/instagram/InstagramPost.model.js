const mongoose = require("mongoose");

// Cached Instagram posts. Refreshed by the hourly cron job
// because Instagram media URLs are temporary.
const instagramPostSchema = new mongoose.Schema(
    {
        instagramId: { type: String, required: true, unique: true, index: true },
        caption: { type: String, default: "" },
        mediaType: {
            type: String,
            enum: ["IMAGE", "VIDEO", "CAROUSEL_ALBUM"],
            required: true,
        },
        mediaUrl: { type: String, default: "" },
        thumbnailUrl: { type: String, default: "" }, // only present for VIDEO (reels)
        permalink: { type: String, required: true },
        timestamp: { type: Date, required: true, index: true },
    },
    { timestamps: true }
);

module.exports = mongoose.model("InstagramPost", instagramPostSchema);
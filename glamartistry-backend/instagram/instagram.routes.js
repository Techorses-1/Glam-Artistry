const express = require("express");
const router = express.Router();
const InstagramPost = require("./InstagramPost.model");

// ========== PUBLIC FEED ==========
// GET /instagram/feed
// Optional query: ?limit=8 (1-24)  &type=images | reels
router.get("/feed", async (req, res) => {
    try {
        const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 8, 1), 24);
        const { type } = req.query;

        const filter = {};
        if (type === "images") filter.mediaType = { $in: ["IMAGE", "CAROUSEL_ALBUM"] };
        else if (type === "reels") filter.mediaType = "VIDEO";

        const posts = await InstagramPost.find(filter)
            .sort({ timestamp: -1 })
            .limit(limit)
            .lean();

        // Send only what the frontend needs. The access token is never exposed.
        const data = posts.map((p) => ({
            id: p.instagramId,
            caption: p.caption,
            mediaType: p.mediaType,
            isReel: p.mediaType === "VIDEO",
            isCarousel: p.mediaType === "CAROUSEL_ALBUM",
            // For reels use the thumbnail, for images and carousels use the image itself
            previewUrl: p.thumbnailUrl || p.mediaUrl,
            permalink: p.permalink,
            timestamp: p.timestamp,
        }));

        res.set("Cache-Control", "public, max-age=300");
        res.json({ success: true, data });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

module.exports = router;
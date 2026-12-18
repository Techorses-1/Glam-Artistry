/**
 * Path: backend/models/Product.js
 * CHANGES: hsn, weight (kg), gstRate on the product; unique sku on each variation.
 */
const mongoose = require("mongoose");
const { v4: uuidv4 } = require("uuid");

const variationSchema = new mongoose.Schema({
    variationId: {
        type: String,
        unique: true,
        default: () => `VAR-${Date.now()}-${uuidv4().substr(0, 8)}`,
    },
    designName: {
        type: String,
        required: true,
        trim: true,
    },
    // NEW: unique stock code, used by Shiprocket. Empty value = not set yet (old products).
    sku: {
        type: String,
        trim: true,
        set: (value) => {
            const cleaned = typeof value === "string" ? value.trim().toUpperCase() : "";
            return cleaned || undefined;
        },
    },
    images: {
        type: [String],
        default: [],
    },
    sellingPrice: {
        type: Number,
        required: true,
        min: 0,
    },
    originalPrice: {
        type: Number,
        required: true,
        min: 0,
    },
});

const productSchema = new mongoose.Schema(
    {
        productId: {
            type: String,
            unique: true,
            default: () => `PRD-${Date.now()}-${uuidv4().substr(0, 8)}`,
        },

        slug: {
            type: String,
            unique: true,
            lowercase: true,
            trim: true,
            index: true,
        },

        name: {
            type: String,
            required: true,
            trim: true,
            index: true,
        },
        description: {
            type: String,
            required: true,
        },
        specifications: {
            type: Map,
            of: String,
            default: {},
        },
        thumbnail: {
            type: String,
            required: true,
        },
        mainCategory: {
            type: String,
            required: true,
        },
        subCategory: {
            type: String,
            required: true,
        },

        // NEW: Shiprocket / GST details
        hsn: { type: String, trim: true, default: "" }, // can be the same for many products
        weight: { type: Number, min: 0, default: 0 }, // packed weight in kg, pre-fills the ship screen
        gstRate: { type: Number, min: 0, max: 28, default: 18 }, // price already includes this GST

        variations: [variationSchema],
    },
    { timestamps: true }
);

// Index for search optimization
productSchema.index({ name: "text" });

// SKU must be unique across all products. Products without a SKU are ignored by this index.
// (Two variations with the same SKU inside ONE product must be rejected in the product route.)
productSchema.index(
    { "variations.sku": 1 },
    { unique: true, partialFilterExpression: { "variations.sku": { $type: "string" } } }
);

module.exports = mongoose.model("Product", productSchema);
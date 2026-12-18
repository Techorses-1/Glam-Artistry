/**
 * Order item schema, shared by Order and CancelledOrder.
 * Path: backend/models/schemas/orderItemSchema.js
 */
const mongoose = require("mongoose");

const orderItemSchema = new mongoose.Schema({
    productId: { type: String, required: true },
    productName: { type: String, required: true },
    variationId: { type: String, required: true },
    designName: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1 },
    sellingPrice: { type: Number, required: true },
    originalPrice: { type: Number, required: true },
    thumbnail: { type: String, required: true },
    subCategory: { type: String, required: true },

    // NEW: copied from the product at the time of the order (needed by Shiprocket)
    sku: { type: String, default: "" },
    hsn: { type: String, default: "" },
    taxRate: { type: Number, default: 18 }, // GST % (price already includes it)
});

module.exports = orderItemSchema;
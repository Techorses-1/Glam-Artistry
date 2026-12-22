/**
 * Path: backend/models/CancelledOrder.js
 * CHANGES: shared item schema (+sku, hsn, taxRate), customerEmail, shipment (Shiprocket) details,
 *          stockToBeChecked flag for returned parcels.
 */
const mongoose = require("mongoose");
const orderItemSchema = require("./schemas/orderItemSchema");
const shipmentSchema = require("./schemas/shipmentSchema");

const shippingAddressSchema = new mongoose.Schema({
    fullName: { type: String, required: true },
    phone: { type: String, required: true },
    addressLine1: { type: String, required: true },
    addressLine2: { type: String, default: "" },
    city: { type: String, required: true },
    state: { type: String, required: true },
    pincode: { type: String, required: true },
    landmark: { type: String, default: "" },
});

const cancelledOrderSchema = new mongoose.Schema({
    orderId: { type: String, required: true, index: true },
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true,
    },
    customerEmail: { type: String, default: "", lowercase: true, trim: true },
    items: [orderItemSchema],
    shippingAddress: shippingAddressSchema,
    paymentMethod: { type: String, enum: ["cod", "online"], default: "online" },
    paymentStatus: { type: String, enum: ["pending", "paid", "failed"], default: "pending" },
    testPayment: { type: Boolean, default: false },
    // Manual payment (temporary flow until Razorpay): filled when the admin marks the order paid
    paymentNote: { type: String, default: "" }, // e.g. UPI reference, written by the admin
    paidMarkedBy: { type: String, default: "" }, // admin who marked it paid
    paidMarkedAt: { type: Date, default: null },
    orderStatus: { type: String, default: "cancelled" },
    subtotal: { type: Number, required: true },
    savings: { type: Number, default: 0 },
    shipping: { type: Number, required: true },
    tax: { type: Number, required: true },
    total: { type: Number, required: true },
    orderDate: { type: Date, required: true },

    shipment: { type: shipmentSchema, default: () => ({}) },

    cancelledAt: { type: Date, default: Date.now },
    cancelledBy: { type: String, default: "system" },
    cancelReason: { type: String, default: "" },
    originalCreatedAt: { type: Date },
    originalUpdatedAt: { type: Date },

    // Returned parcel (RTO): stock is NOT added back automatically.
    // true = admin still has to check the items and add the stock back by hand.
    stockToBeChecked: { type: Boolean, default: false },
    stockCheckedAt: { type: Date, default: null },
}, { timestamps: true });

cancelledOrderSchema.index({ stockToBeChecked: 1 });
cancelledOrderSchema.index({ "shipment.awbCode": 1 }, { sparse: true });

module.exports = mongoose.model("CancelledOrder", cancelledOrderSchema);
/**
 * Path: backend/models/Order.js
 * CHANGES: shared item schema (+sku, hsn, taxRate), customerEmail, shipment (Shiprocket) details,
 *          online payment default, order id from OrderCounter (never reused), lookup indexes.
 */
const mongoose = require("mongoose");
require("./OrderCounter");
require("./CancelledOrder"); // makes sure the model exists for the order id check
const orderItemSchema = require("./schemas/orderItemSchema");
const shipmentSchema = require("./schemas/shipmentSchema");
const { generateOrderId } = require("../utils/orderIdGenerator");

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

const orderSchema = new mongoose.Schema({
    orderId: { type: String, unique: true },
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true,
    },
    customerEmail: { type: String, default: "", lowercase: true, trim: true }, // NEW: Shiprocket needs it
    items: [orderItemSchema],
    shippingAddress: shippingAddressSchema,

    // "cod" stays in the list only so OLD orders remain valid. New orders are online only.
    paymentMethod: { type: String, enum: ["cod", "online"], default: "online" },
    paymentStatus: { type: String, enum: ["pending", "paid", "failed"], default: "pending" },
    testPayment: { type: Boolean, default: false }, // TEST ONLY: marked paid without real money (see ALLOW_TEST_PAYMENT)
    // Manual payment (temporary flow until Razorpay): filled when the admin marks the order paid
    paymentNote: { type: String, default: "" }, // e.g. UPI reference, written by the admin
    paidMarkedBy: { type: String, default: "" }, // admin who marked it paid
    paidMarkedAt: { type: Date, default: null },
    orderStatus: {
        type: String,
        enum: ["pending", "confirmed", "processing", "shipped", "delivered", "cancelled"],
        default: "pending",
    },

    subtotal: { type: Number, required: true }, // items total, GST included
    savings: { type: Number, default: 0 },
    shipping: { type: Number, required: true },
    tax: { type: Number, required: true }, // GST contained in the total (informational, NOT added on top)
    total: { type: Number, required: true }, // subtotal + shipping
    orderDate: { type: Date, default: Date.now },

    shipment: { type: shipmentSchema, default: () => ({}) }, // NEW: Shiprocket details
}, { timestamps: true });

// lookups used by the Shiprocket webhook / tracking
orderSchema.index({ "shipment.awbCode": 1 }, { sparse: true });
orderSchema.index({ "shipment.shiprocketOrderId": 1 }, { sparse: true });
orderSchema.index({ "shipment.shipmentId": 1 }, { sparse: true });

// Generate orderId before saving. Numbers only go up and are never reused.
orderSchema.pre("save", async function () {
    if (this.orderId) return;
    this.orderId = await generateOrderId();
});

module.exports = mongoose.model("Order", orderSchema);
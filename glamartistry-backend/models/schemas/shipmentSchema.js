/**
 * Shiprocket shipment details, shared by Order and CancelledOrder.
 * Path: backend/models/schemas/shipmentSchema.js
 * Everything is optional: old orders simply have an empty shipment.
 */
const mongoose = require("mongoose");

const shipmentSchema = new mongoose.Schema(
    {
        // parcel details entered by the admin when shipping
        parcel: {
            weight: { type: Number, default: null }, // kg
            length: { type: Number, default: null }, // cm
            breadth: { type: Number, default: null },
            height: { type: Number, default: null },
        },

        // Shiprocket ids
        shiprocketOrderId: { type: Number, default: null },
        shipmentId: { type: Number, default: null },
        awbCode: { type: String, default: "" },

        // courier
        courierId: { type: Number, default: null },
        courierName: { type: String, default: "" },
        courierCharge: { type: Number, default: null }, // what the courier costs the client (not what the customer paid)

        // pickup
        pickupScheduledDate: { type: String, default: "" },
        pickupTokenNumber: { type: String, default: "" },

        // documents / links
        labelUrl: { type: String, default: "" },
        invoiceUrl: { type: String, default: "" },
        manifestUrl: { type: String, default: "" },
        trackUrl: { type: String, default: "" },

        // latest status from Shiprocket
        statusCode: { type: Number, default: null },
        statusLabel: { type: String, default: "" },
        lastSyncedAt: { type: Date, default: null },

        shippedAt: { type: Date, default: null },
        deliveredAt: { type: Date, default: null },
        returnedAt: { type: Date, default: null },
    },
    { _id: false }
);

module.exports = shipmentSchema;
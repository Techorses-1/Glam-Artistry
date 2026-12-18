/**
 * Generates order ids like ord-20260001 using OrderCounter.
 * Path: backend/utils/orderIdGenerator.js
 *
 * - The counter only goes up, so a number is NEVER reused (Shiprocket rejects ids of cancelled orders).
 * - Safe when two orders are placed at the same moment (atomic $inc).
 * - First time in a year, the counter starts from the highest existing order id of that year
 *   (looked up in both Order and CancelledOrder), so old numbers are never repeated.
 */
const mongoose = require("mongoose");

async function highestExistingSequence(prefix, models) {
    const regex = new RegExp(`^${prefix}\\d{4,}$`);
    let highest = 0;

    for (const Model of [models.Order, models.CancelledOrder]) {
        if (!Model) continue;
        const latest = await Model.findOne({ orderId: { $regex: regex } })
            .sort({ orderId: -1 })
            .lean();
        if (latest?.orderId) {
            const seq = parseInt(latest.orderId.slice(prefix.length), 10);
            if (!isNaN(seq) && seq > highest) highest = seq;
        }
    }
    return highest;
}

async function generateOrderId(models = {}) {
    const resolved = {
        Order: models.Order || mongoose.model("Order"),
        CancelledOrder: models.CancelledOrder || mongoose.models.CancelledOrder,
        OrderCounter: models.OrderCounter || mongoose.model("OrderCounter"),
    };

    const year = new Date().getFullYear();
    const prefix = `ord-${year}`;

    // create the counter for this year once, starting from existing orders
    const existing = await resolved.OrderCounter.findOne({ year });
    if (!existing) {
        const start = await highestExistingSequence(prefix, resolved);
        try {
            await resolved.OrderCounter.create({ year, sequence: start });
        } catch (err) {
            if (err.code !== 11000) throw err; // another request created it first: fine
        }
    }

    const counter = await resolved.OrderCounter.findOneAndUpdate(
        { year },
        { $inc: { sequence: 1 } },
        { new: true }
    );

    return `${prefix}${String(counter.sequence).padStart(4, "0")}`;
}

module.exports = { generateOrderId };
/**
 * Receives tracking updates from Shiprocket.
 * Path: backend/routes/shipping/shiprocketWebhook.js   (NEW file)
 *
 * Mounted at  POST /shiprocket/webhook
 *
 * .env needed:
 *   SHIPROCKET_WEBHOOK_TOKEN=<a long random secret you make up>
 * In the Shiprocket panel (Settings > API > Webhooks) put the same value in the token / secret field.
 * The token is expected in the "x-api-key" header. Requests without the right token are refused.
 *
 * NOTE: the exact payload field names (awb, order_id, current_status_id ...) are taken from memory of
 * Shiprocket's docs and are NOT verified. The first time you test, check the server log.
 */
const express = require("express");
const crypto = require("crypto");
const router = express.Router();
const Order = require("../../models/Order");
const { applyShipmentStatus } = require("../../services/shiprocket/applyShipmentStatus");

const tokenMatches = (sent, expected) => {
    const a = Buffer.from(String(sent || ""));
    const b = Buffer.from(String(expected || ""));
    return a.length === b.length && crypto.timingSafeEqual(a, b);
};

router.post("/webhook", async (req, res) => {
    const secret = process.env.SHIPROCKET_WEBHOOK_TOKEN;
    if (!secret) {
        console.error("[Shiprocket webhook] SHIPROCKET_WEBHOOK_TOKEN is not set in .env");
        return res.status(503).json({ success: false, message: "Webhook is not configured" });
    }

    if (!tokenMatches(req.get("x-api-key"), secret)) {
        return res.status(401).json({ success: false, message: "Invalid token" });
    }

    try {
        const body = req.body || {};
        const awb = String(body.awb || "").trim();
        const ourOrderId = String(body.order_id || "").trim();
        const statusCode = body.current_status_id ?? body.shipment_status_id;

        if ((!awb && !ourOrderId) || statusCode === undefined || statusCode === null || statusCode === "") {
            console.warn("[Shiprocket webhook] Payload without awb/order_id/status id:", JSON.stringify(body).slice(0, 500));
            return res.status(200).json({ success: true, ignored: true });
        }

        const conditions = [];
        if (awb) conditions.push({ "shipment.awbCode": awb });
        if (ourOrderId) conditions.push({ orderId: ourOrderId });

        const order = await Order.findOne({ $or: conditions });
        if (!order) {
            // not an active order of ours (test ping, already cancelled / returned, or another channel)
            console.log(`[Shiprocket webhook] No active order for awb=${awb} order_id=${ourOrderId}`);
            return res.status(200).json({ success: true, ignored: true });
        }

        const result = await applyShipmentStatus(order, {
            statusCode,
            deliveredDate: body.delivered_date || null,
        });

        console.log(`[Shiprocket webhook] ${order.orderId}: ${result.info.label} (code ${result.info.code})`);
        return res.status(200).json({ success: true });
    } catch (error) {
        // answer 200 anyway: the admin "refresh tracking" button is the backup
        console.error("[Shiprocket webhook] Processing error:", error);
        return res.status(200).json({ success: false });
    }
});

module.exports = router;
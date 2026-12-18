/**
 * Applies one Shiprocket status code to one of our orders.
 * Path: backend/services/shiprocket/applyShipmentStatus.js   (NEW file)
 *
 * Used by the webhook and by the admin "refresh tracking" button, so both behave the same.
 *
 * Rules (from shiprocketStatus.js):
 *  - order status only moves FORWARD, a late or repeated update changes nothing
 *  - CANCELLED  -> order is cancelled and the stock is added back (parcel never left)
 *  - RTO_COMPLETE (parcel returned) -> order is cancelled, stock is NOT touched,
 *                  the archive gets stockToBeChecked = true so the admin checks the items and adds stock by hand
 *  - unknown codes never change the order status
 */
const { getStatusInfo, canMoveOrderStatus } = require("./shiprocketStatus");
const { cancelOrderFully } = require("../../utils/orderCancellation");
const User = require("../../models/User");
const { sendOrderStatusUpdateEmail } = require("../../utils/orderEmail");

const trackingLink = (awb) => (awb ? `https://shiprocket.co/tracking/${encodeURIComponent(awb)}` : "");

/**
 * order: a Mongoose Order document (active order)
 * update: { statusCode, trackUrl?, deliveredDate? }
 * Returns { info, orderStatusChanged, cancelled }
 */
async function applyShipmentStatus(order, update) {
    const info = getStatusInfo(update.statusCode);
    if (info.unknown) {
        console.warn(`[Shiprocket] Unknown status code ${update.statusCode} for order ${order.orderId} (ignored for order status)`);
    }

    const previousStatus = order.orderStatus;
    const now = new Date();

    order.set("shipment.statusCode", info.code);
    order.set("shipment.statusLabel", info.label);
    order.set("shipment.lastSyncedAt", now);

    const link = update.trackUrl || (!order.shipment?.trackUrl ? trackingLink(order.shipment?.awbCode) : "");
    if (link && !order.shipment?.trackUrl) order.set("shipment.trackUrl", link);

    // ----- cancelled at Shiprocket (parcel never left) -----
    if (info.action === "CANCELLED") {
        await order.save();
        const result = await cancelOrderFully(order, {
            cancelledBy: "shiprocket",
            reason: "Shipment cancelled in Shiprocket",
            restoreStock: true,
        });
        return { info, orderStatusChanged: result.done, cancelled: result.done };
    }

    // ----- parcel came back to the seller -----
    if (info.action === "RTO_COMPLETE") {
        order.set("shipment.returnedAt", now);
        await order.save();
        const result = await cancelOrderFully(order, {
            cancelledBy: "shiprocket",
            reason: "Parcel returned (RTO). Check the items and add the stock back manually.",
            restoreStock: false,
            stockToBeChecked: true,
        });
        return { info, orderStatusChanged: result.done, cancelled: result.done };
    }

    // ----- normal forward progress -----
    let orderStatusChanged = false;
    if (info.orderStatus && canMoveOrderStatus(previousStatus, info.orderStatus)) {
        order.orderStatus = info.orderStatus;
        orderStatusChanged = true;
        if (info.orderStatus === "shipped" && !order.shipment?.shippedAt) order.set("shipment.shippedAt", now);
        if (info.orderStatus === "delivered" && !order.shipment?.deliveredAt) {
            order.set("shipment.deliveredAt", update.deliveredDate ? new Date(update.deliveredDate) : now);
        }
    }

    await order.save();

    // email the customer only when the order really moved to shipped / delivered
    if (orderStatusChanged && ["shipped", "delivered"].includes(order.orderStatus)) {
        try {
            const user = await User.findById(order.userId);
            if (user?.email) {
                await sendOrderStatusUpdateEmail(order, user.email, user.name, order.orderStatus);
            }
        } catch (error) {
            console.error("Shipment status email error:", error);
        }
    }

    return { info, orderStatusChanged, cancelled: false };
}

module.exports = { applyShipmentStatus, trackingLink };
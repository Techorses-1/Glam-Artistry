/**
 * Cancels an order completely: marks it cancelled, (optionally) restores stock, archives it
 * in CancelledOrder, removes it from Order and emails the customer.
 * Path: backend/utils/orderCancellation.js   (NEW file)
 *
 * Used by the Shiprocket routes. Your existing routes/orders.js is NOT changed and keeps its own copy.
 * Safe to run twice: the first call claims the order, the second one does nothing.
 */
const Order = require("../models/Order");
const CancelledOrder = require("../models/CancelledOrder");
const Inventory = require("../models/Inventory");
const User = require("../models/User");
const { sendOrderCancelledToUser } = require("./orderEmail");

// A history problem must never block a stock change
const recordStockHistory = async (inventory, item, oldStock, newStock, changedBy, reason, note) => {
    try {
        const StockHistory = require("../models/StockHistory");
        let stockHistory = await StockHistory.findOne({ inventoryId: inventory.inventoryId });
        if (!stockHistory) {
            stockHistory = new StockHistory({
                inventoryId: inventory.inventoryId,
                productId: item.productId,
                variationId: item.variationId,
                history: [],
            });
        }
        stockHistory.history.push({ oldStock, newStock, changedBy, reason, note });
        await stockHistory.save();
    } catch (error) {
        console.error("Stock history error:", error);
    }
};

const restoreStock = async (items, orderId, changedBy, note) => {
    for (const item of items) {
        const inventory = await Inventory.findOneAndUpdate(
            { productId: item.productId, variationId: item.variationId },
            { $inc: { stock: item.quantity } },
            { new: true }
        );
        if (inventory) {
            await recordStockHistory(
                inventory,
                item,
                inventory.stock - item.quantity,
                inventory.stock,
                changedBy,
                "order_cancelled",
                note || `Order ${orderId} cancelled`
            );
        }
    }
};

/**
 * options:
 *   cancelledBy       text saved on the archive (admin email, "shiprocket", ...)
 *   reason            text saved on the archive
 *   restoreStock      true  = add the items back to stock now
 *   stockToBeChecked  true  = returned parcel, admin must check the items and add the stock by hand
 *   notify            send the cancellation email to the customer (default true)
 * Returns { done: true } or { done: false } if the order was already cancelled.
 */
async function cancelOrderFully(order, options = {}) {
    const {
        cancelledBy = "system",
        reason = "",
        restoreStock: doRestore = false,
        stockToBeChecked = false,
        notify = true,
    } = options;

    // claim the order in ONE step, so two requests cannot both cancel it
    const claimed = await Order.findOneAndUpdate(
        { _id: order._id, orderStatus: { $ne: "cancelled" } },
        { $set: { orderStatus: "cancelled" } },
        { new: true }
    );
    if (!claimed) return { done: false };

    if (doRestore) {
        await restoreStock(claimed.items, claimed.orderId, cancelledBy, `Order ${claimed.orderId} cancelled: ${reason}`);
    }

    const alreadyArchived = await CancelledOrder.findOne({ orderId: claimed.orderId });
    if (!alreadyArchived) {
        await new CancelledOrder({
            orderId: claimed.orderId,
            userId: claimed.userId,
            customerEmail: claimed.customerEmail,
            items: claimed.items,
            shippingAddress: claimed.shippingAddress,
            paymentMethod: claimed.paymentMethod,
            paymentStatus: claimed.paymentStatus,
            testPayment: claimed.testPayment,
            paymentNote: claimed.paymentNote,
            paidMarkedBy: claimed.paidMarkedBy,
            paidMarkedAt: claimed.paidMarkedAt,
            orderStatus: "cancelled",
            subtotal: claimed.subtotal,
            savings: claimed.savings,
            shipping: claimed.shipping,
            tax: claimed.tax,
            total: claimed.total,
            orderDate: claimed.orderDate,
            shipment: claimed.shipment,
            cancelledAt: new Date(),
            cancelledBy,
            cancelReason: reason,
            originalCreatedAt: claimed.createdAt,
            originalUpdatedAt: claimed.updatedAt,
            stockToBeChecked,
        }).save();
    }

    await Order.deleteOne({ _id: claimed._id });

    if (notify) {
        try {
            const user = await User.findById(claimed.userId);
            if (user?.email) {
                await sendOrderCancelledToUser(claimed, user.email, user.name, "admin");
            }
        } catch (error) {
            console.error("Cancellation email error:", error);
        }
    }

    return { done: true };
}

module.exports = { cancelOrderFully, restoreStock };
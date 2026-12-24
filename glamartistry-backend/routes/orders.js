/**
 * Path: backend/routes/orders.js   (replaces your current file)
 *
 * CHANGES
 *  - Stock is deducted atomically (two customers can no longer buy the last item together)
 *  - Price already includes GST (no extra 18%), shipping Rs 100 / free above Rs 1500 (utils/orderPricing.js)
 *  - Online payment only. COD is refused unless ALLOW_COD=true is set in .env (temporary bridge until Razorpay is live)
 *  - Saves customer email + sku / hsn / taxRate on the order
 *  - Quantity checks, duplicate items merged, phone / pincode checked
 *  - Emails can no longer turn a successful order into an error
 *  - Cancel: cannot run twice (stock restored only once), cannot cancel after shipping started
 *  - Admin status update: "cancelled" removed (use the cancel route), status can only move forward,
 *    unpaid online orders cannot move past "pending"
 *  - Admin search is regex-safe, page size capped
 *  - NEW: returned-parcel list helpers (stockToBeChecked)
 *  - Customer routes (my-orders, single order) hide internal shipment data (courier charge, Shiprocket ids, documents)
 */
const express = require("express");
const router = express.Router();
const Order = require("../models/Order");
const CancelledOrder = require("../models/CancelledOrder");
const Cart = require("../models/Cart");
const Product = require("../models/Product");
const Inventory = require("../models/Inventory");
const User = require("../models/User");
const authUser = require("../middleware/authUser");
const authAdmin = require("../middleware/authAdmin");
const { calculateOrderTotals } = require("../utils/orderPricing");
const { canMoveOrderStatus } = require("../services/shiprocket/shiprocketStatus");
const {
    sendOrderConfirmationToUser,
    sendOrderNotificationToAdmin,
    sendOrderStatusUpdateEmail,
    sendOrderCancelledToUser,
    sendOrderCancelledToAdmin,
} = require("../utils/orderEmail");
const { sendPurchaseEvent } = require("../utils/metaCapi");

const ALLOW_COD = process.env.ALLOW_COD === "true";

// TEST ONLY. Lets the checkout "Test Payment" option place an order that is already marked paid,
// so the shipping flow can be tested before Razorpay is live. Keep this OFF on the real site.
const ALLOW_TEST_PAYMENT = process.env.ALLOW_TEST_PAYMENT === "true";

// Customers must not see our internal shipping data (what the courier costs us, Shiprocket ids, documents).
// They still get: courier name, AWB, shipment status, tracking link and dates.
const CUSTOMER_HIDDEN_FIELDS = [
    "-shipment.courierCharge",
    "-shipment.courierId",
    "-shipment.shiprocketOrderId",
    "-shipment.shipmentId",
    "-shipment.parcel",
    "-shipment.pickupTokenNumber",
    "-shipment.labelUrl",
    "-shipment.invoiceUrl",
    "-shipment.manifestUrl",
    "-paymentNote",
    "-paidMarkedBy",
    "-paidMarkedAt",
].join(" ");

const escapeRegex = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// ---------- stock helpers ----------

// Helper: write a stock history line. A history problem must never undo or block a stock change.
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

// Helper: restore stock (atomic add)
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

// Helper: deduct stock. Each item is one atomic step: it only succeeds if enough stock is left.
// If any item fails, the items already deducted are put back.
const deductStock = async (items, orderId) => {
    const done = [];
    try {
        for (const item of items) {
            const inventory = await Inventory.findOneAndUpdate(
                {
                    productId: item.productId,
                    variationId: item.variationId,
                    stock: { $gte: item.quantity },
                },
                { $inc: { stock: -item.quantity } },
                { new: true }
            );

            if (!inventory) {
                throw new Error(`Insufficient stock for ${item.productName} - ${item.designName}`);
            }

            done.push(item);
            await recordStockHistory(
                inventory,
                item,
                inventory.stock + item.quantity,
                inventory.stock,
                "system",
                "order_placed",
                `Order placed - Order ID: ${orderId}`
            );
        }
    } catch (error) {
        await restoreStock(done, orderId, "system", `Order ${orderId} could not be completed - stock put back`);
        throw error;
    }
};

// ---------- cancel helpers ----------

// Helper: archive cancelled order and remove from active collection (safe to run twice)
const archiveCancelledOrder = async (order, changedBy, cancelReason = "") => {
    const alreadyArchived = await CancelledOrder.findOne({ orderId: order.orderId });

    if (!alreadyArchived) {
        const archiveDoc = new CancelledOrder({
            orderId: order.orderId,
            userId: order.userId,
            customerEmail: order.customerEmail,
            items: order.items,
            shippingAddress: order.shippingAddress,
            paymentMethod: order.paymentMethod,
            paymentStatus: order.paymentStatus,
            testPayment: order.testPayment,
            paymentNote: order.paymentNote,
            paidMarkedBy: order.paidMarkedBy,
            paidMarkedAt: order.paidMarkedAt,
            orderStatus: "cancelled",
            subtotal: order.subtotal,
            savings: order.savings,
            shipping: order.shipping,
            tax: order.tax,
            total: order.total,
            orderDate: order.orderDate,
            shipment: order.shipment,
            cancelledAt: new Date(),
            cancelledBy: changedBy,
            cancelReason,
            originalCreatedAt: order.createdAt,
            originalUpdatedAt: order.updatedAt,
        });

        await archiveDoc.save();
    }

    await Order.deleteOne({ _id: order._id });
};

// Helper: send cancellation emails without failing the request
const notifyCancellation = async (order, cancelledBy) => {
    try {
        const user = await User.findById(order.userId);

        if (user?.email) {
            await sendOrderCancelledToUser(order, user.email, user.name, cancelledBy);
        }
        if (cancelledBy === "user") {
            await sendOrderCancelledToAdmin(order);
        }
    } catch (error) {
        console.error("Cancellation email error:", error);
    }
};

// ---------- input helpers ----------

const cleanText = (value) => (typeof value === "string" ? value.trim() : "");

// Returns { address } or { error }
const validateShippingAddress = (input) => {
    if (!input || typeof input !== "object") return { error: "Shipping address is required" };

    const phone = cleanText(input.phone).replace(/\D/g, "").slice(-10);
    const pincode = cleanText(input.pincode).replace(/\s/g, "");

    const address = {
        fullName: cleanText(input.fullName),
        phone,
        addressLine1: cleanText(input.addressLine1),
        addressLine2: cleanText(input.addressLine2),
        city: cleanText(input.city),
        state: cleanText(input.state),
        pincode,
        landmark: cleanText(input.landmark),
    };

    if (!address.fullName || !address.addressLine1 || !address.city || !address.state) {
        return { error: "Name, address, city and state are required" };
    }
    if (phone.length !== 10) return { error: "Please enter a valid 10 digit phone number" };
    if (!/^\d{6}$/.test(pincode)) return { error: "Please enter a valid 6 digit pincode" };

    return { address };
};

// ========== CREATE ORDER ==========
router.post("/create", authUser, async (req, res) => {
    try {
        const { items, shippingAddress, paymentMethod, orderType, testPayment } = req.body;
        const wantsTestPayment = testPayment === true;

        if (!Array.isArray(items) || items.length === 0) {
            return res.status(400).json({ success: false, message: "No items in order" });
        }

        if (wantsTestPayment && !ALLOW_TEST_PAYMENT) {
            return res.status(400).json({ success: false, message: "Test payment is not enabled on this server." });
        }

        // Online payment only. COD works only while ALLOW_COD=true (temporary).
        const method = wantsTestPayment ? "online" : paymentMethod === "cod" ? "cod" : "online";
        if (method === "cod" && !ALLOW_COD) {
            return res.status(400).json({
                success: false,
                message: "Cash on delivery is not available. Please pay online.",
            });
        }

        const { address, error: addressError } = validateShippingAddress(shippingAddress);
        if (addressError) {
            return res.status(400).json({ success: false, message: addressError });
        }

        // Merge the same product + variation, and check quantities
        const wanted = new Map();
        for (const item of items) {
            const quantity = Number(item?.quantity);
            if (!item?.productId || !item?.variationId || !Number.isInteger(quantity) || quantity < 1) {
                return res.status(400).json({ success: false, message: "Invalid item or quantity" });
            }
            const key = `${item.productId}::${item.variationId}`;
            const existing = wanted.get(key);
            if (existing) {
                existing.quantity += quantity;
            } else {
                wanted.set(key, { productId: item.productId, variationId: item.variationId, quantity });
            }
        }

        const user = await User.findById(req.user.id);
        if (!user) {
            return res.status(404).json({ success: false, message: "User not found" });
        }

        const verifiedItems = [];

        for (const item of wanted.values()) {
            const product = await Product.findOne({ productId: item.productId });
            if (!product) {
                return res.status(404).json({ success: false, message: `Product ${item.productId} not found` });
            }

            const variation = product.variations.find((v) => v.variationId === item.variationId);
            if (!variation) {
                return res.status(404).json({ success: false, message: `Variation not found for ${product.name}` });
            }

            const inventory = await Inventory.findOne({
                productId: item.productId,
                variationId: item.variationId,
            });

            if (!inventory || inventory.stock < item.quantity) {
                return res.status(400).json({
                    success: false,
                    message: `${product.name} (${variation.designName}) - Only ${inventory?.stock || 0} left in stock`,
                });
            }

            verifiedItems.push({
                productId: item.productId,
                productName: product.name,
                variationId: item.variationId,
                designName: variation.designName,
                quantity: item.quantity,
                sellingPrice: variation.sellingPrice,
                originalPrice: variation.originalPrice,
                thumbnail: variation.images?.[0] || product.thumbnail,
                subCategory: product.subCategory,
                sku: variation.sku || "",
                hsn: product.hsn || "",
                taxRate: product.gstRate ?? 18,
            });
        }

        // Prices already include GST: nothing is added on top
        const { subtotal, savings, shipping, tax, total } = calculateOrderTotals(verifiedItems);

        const order = new Order({
            userId: req.user.id,
            customerEmail: user.email,
            items: verifiedItems,
            shippingAddress: address,
            paymentMethod: method,
            // becomes "paid" only after the payment is verified on the server (TEST payment: paid straight away)
            paymentStatus: wantsTestPayment ? "paid" : "pending",
            testPayment: wantsTestPayment,
            orderStatus: "pending",
            subtotal,
            savings,
            shipping,
            tax,
            total,
        });

        await order.save();

        if (wantsTestPayment) {
            console.warn(`[TEST PAYMENT] Order ${order.orderId} was marked paid without a real payment.`);
        }

        // Atomic stock deduction. If it fails (someone took the last item first), the order is removed.
        try {
            await deductStock(verifiedItems, order.orderId);
        } catch (stockError) {
            await Order.deleteOne({ _id: order._id });
            return res.status(400).json({ success: false, message: stockError.message });
        }

        // From here the order is placed. Nothing below may turn it into an error.
        if (orderType === "cart") {
            try {
                await Cart.deleteMany({ userId: req.user.id });
            } catch (cartError) {
                console.error("Cart clear error:", cartError);
            }
        }

        // Meta Conversions API (test orders are not counted). Not awaited, so checkout is not slowed down.
        if (!wantsTestPayment) sendPurchaseEvent(order, req);

        try {
            await sendOrderConfirmationToUser(order, user.email, user.name);
            await sendOrderNotificationToAdmin(order);
        } catch (emailError) {
            console.error("Order email error:", emailError);
        }

        res.status(201).json({
            success: true,
            message: "Order placed successfully",
            data: order,
        });
    } catch (error) {
        console.error("Create order error:", error);
        res.status(500).json({ success: false, message: error.message });
    }
});

// ========== GET USER'S ORDERS ==========
router.get("/my-orders", authUser, async (req, res) => {
    try {
        const orders = await Order.find({ userId: req.user.id })
            .select(CUSTOMER_HIDDEN_FIELDS)
            .sort({ orderDate: -1 });
        res.json({ success: true, data: orders, count: orders.length });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// ========== GET SINGLE ORDER ==========
router.get("/:orderId", authUser, async (req, res) => {
    try {
        const order = await Order.findOne({ orderId: req.params.orderId }).select(CUSTOMER_HIDDEN_FIELDS);
        if (!order) {
            return res.status(404).json({ success: false, message: "Order not found" });
        }
        if (order.userId.toString() !== req.user.id && req.user.role !== "admin") {
            return res.status(403).json({ success: false, message: "Unauthorized" });
        }
        res.json({ success: true, data: order });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// ========== USER: CANCEL ORDER (only before dispatch) ==========
router.put("/cancel/:orderId", authUser, async (req, res) => {
    try {
        const existing = await Order.findOne({ orderId: req.params.orderId });
        if (!existing) {
            return res.status(404).json({ success: false, message: "Order not found" });
        }
        if (existing.userId.toString() !== req.user.id) {
            return res.status(403).json({ success: false, message: "Unauthorized" });
        }
        if (existing.orderStatus !== "pending" && existing.orderStatus !== "confirmed") {
            return res.status(400).json({
                success: false,
                message: `Order cannot be cancelled. Current status: ${existing.orderStatus}. Only orders that are not yet dispatched can be cancelled.`,
            });
        }
        if (existing.shipment?.shiprocketOrderId) {
            return res.status(400).json({
                success: false,
                message: "This order is already being prepared for dispatch. Please contact support.",
            });
        }

        // Claim the order in ONE step, so a double click / second request cannot restore stock twice
        const order = await Order.findOneAndUpdate(
            {
                _id: existing._id,
                orderStatus: { $in: ["pending", "confirmed"] },
                "shipment.shiprocketOrderId": null,
            },
            { $set: { orderStatus: "cancelled" } },
            { new: true }
        );
        if (!order) {
            return res.status(409).json({
                success: false,
                message: "This order is already cancelled or is being processed.",
            });
        }

        await restoreStock(order.items, order.orderId, req.user.email || "user");
        await archiveCancelledOrder(order, req.user.email || "user", "Cancelled by user");
        await notifyCancellation(order, "user");

        res.json({
            success: true,
            message: "Order cancelled successfully. Stock has been restored and order archived.",
        });
    } catch (error) {
        console.error("User cancel order error:", error);
        res.status(500).json({ success: false, message: error.message });
    }
});

// ========== ADMIN: GET ALL ORDERS ==========
router.get("/admin/all", authAdmin, async (req, res) => {
    try {
        const page = Math.max(parseInt(req.query.page) || 1, 1);
        const limit = Math.min(Math.max(parseInt(req.query.limit) || 20, 1), 100);
        const { status, search } = req.query;
        const skip = (page - 1) * limit;

        let query = {};
        if (status) query.orderStatus = String(status);
        if (search) {
            const pattern = escapeRegex(search);
            query.$or = [
                { orderId: { $regex: pattern, $options: "i" } },
                { "shippingAddress.fullName": { $regex: pattern, $options: "i" } },
                { "shippingAddress.phone": { $regex: pattern, $options: "i" } },
            ];
        }

        const [orders, total] = await Promise.all([
            Order.find(query).sort({ orderDate: -1 }).skip(skip).limit(limit).populate("userId", "name email"),
            Order.countDocuments(query),
        ]);

        res.json({
            success: true,
            data: orders,
            pagination: {
                currentPage: page,
                totalPages: Math.ceil(total / limit),
                totalItems: total,
                limit,
            },
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// ========== ADMIN: GET CANCELLED ORDERS (ARCHIVE) ==========
// Add ?stockToBeChecked=true to list returned parcels whose items still need to be added back to stock.
router.get("/admin/cancelled", authAdmin, async (req, res) => {
    try {
        const page = Math.max(parseInt(req.query.page) || 1, 1);
        const limit = Math.min(Math.max(parseInt(req.query.limit) || 20, 1), 100);
        const { search, stockToBeChecked } = req.query;
        const skip = (page - 1) * limit;

        let query = {};
        if (stockToBeChecked === "true") query.stockToBeChecked = true;
        if (search) {
            const pattern = escapeRegex(search);
            query.$or = [
                { orderId: { $regex: pattern, $options: "i" } },
                { "shippingAddress.fullName": { $regex: pattern, $options: "i" } },
                { "shippingAddress.phone": { $regex: pattern, $options: "i" } },
            ];
        }

        const [orders, total] = await Promise.all([
            CancelledOrder.find(query).sort({ cancelledAt: -1 }).skip(skip).limit(limit).populate("userId", "name email"),
            CancelledOrder.countDocuments(query),
        ]);

        res.json({
            success: true,
            data: orders,
            pagination: {
                currentPage: page,
                totalPages: Math.ceil(total / limit),
                totalItems: total,
                limit,
            },
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// ========== ADMIN: MARK A RETURNED PARCEL AS CHECKED ==========
// Call this after you have checked the returned items and added the stock back yourself (Inventory page).
router.put("/admin/cancelled/:orderId/stock-checked", authAdmin, async (req, res) => {
    try {
        const cancelled = await CancelledOrder.findOneAndUpdate(
            { orderId: req.params.orderId, stockToBeChecked: true },
            { $set: { stockToBeChecked: false, stockCheckedAt: new Date() } },
            { new: true }
        );

        if (!cancelled) {
            return res.status(404).json({
                success: false,
                message: "No returned parcel waiting for a stock check with this order id",
            });
        }

        res.json({ success: true, message: "Marked as checked", data: cancelled });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// ========== ADMIN: UPDATE ORDER STATUS (sends email on confirmed/processing/shipped/delivered) ==========
// "cancelled" is NOT allowed here any more: use the cancel route (it restores stock and archives the order).
router.put("/admin/update/:orderId", authAdmin, async (req, res) => {
    try {
        const { orderStatus } = req.body;
        const order = await Order.findOne({ orderId: req.params.orderId });

        if (!order) {
            return res.status(404).json({ success: false, message: "Order not found" });
        }

        if (orderStatus === "cancelled") {
            return res.status(400).json({
                success: false,
                message: "Use the Cancel Order option to cancel an order (it restores stock and archives the order).",
            });
        }

        const validStatuses = ["pending", "confirmed", "processing", "shipped", "delivered"];
        if (!validStatuses.includes(orderStatus)) {
            return res.status(400).json({ success: false, message: "Invalid order status" });
        }

        const previousStatus = order.orderStatus;

        if (previousStatus !== orderStatus && !canMoveOrderStatus(previousStatus, orderStatus)) {
            return res.status(400).json({
                success: false,
                message: `Status cannot go back from ${previousStatus} to ${orderStatus}`,
            });
        }

        // Online orders must be paid before they move on
        if (order.paymentMethod === "online" && order.paymentStatus !== "paid" && orderStatus !== "pending") {
            return res.status(400).json({
                success: false,
                message: "Payment has not been received for this order yet. Mark the order as paid first.",
            });
        }

        order.orderStatus = orderStatus;

        // COD only (kept while ALLOW_COD is used): mark as paid when delivered
        if (orderStatus === "delivered" && order.paymentMethod === "cod" && order.paymentStatus !== "paid") {
            order.paymentStatus = "paid";
        }

        await order.save();

        // Send email only if status actually changed and it's one we notify on
        if (previousStatus !== orderStatus) {
            try {
                const user = await User.findById(order.userId);
                if (user?.email && ["confirmed", "processing", "shipped", "delivered"].includes(orderStatus)) {
                    await sendOrderStatusUpdateEmail(order, user.email, user.name, orderStatus);
                }
            } catch (emailErr) {
                console.error("Status email error:", emailErr);
            }
        }

        res.json({
            success: true,
            message: `Order status updated to ${orderStatus}`,
            data: order,
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// ========== ADMIN: MARK AN ORDER AS PAID (temporary flow until online payment is live) ==========
// The team contacts the customer, gets the payment outside the site, then marks the order paid here.
router.put("/admin/mark-paid/:orderId", authAdmin, async (req, res) => {
    try {
        const note = cleanText(req.body?.note).slice(0, 200);
        const adminName = req.admin?.email || req.user?.email || "admin";

        const existing = await Order.findOne({ orderId: req.params.orderId });
        if (!existing) {
            return res.status(404).json({ success: false, message: "Order not found" });
        }
        if (existing.paymentMethod === "cod") {
            return res.status(400).json({
                success: false,
                message: "Cash on delivery orders are marked paid automatically when delivered.",
            });
        }
        if (existing.paymentStatus === "paid") {
            return res.status(400).json({ success: false, message: "This order is already marked as paid." });
        }

        // one step, so two admins clicking together cannot both mark it
        const order = await Order.findOneAndUpdate(
            { _id: existing._id, paymentStatus: { $ne: "paid" } },
            { $set: { paymentStatus: "paid", paymentNote: note, paidMarkedBy: adminName, paidMarkedAt: new Date() } },
            { new: true }
        );
        if (!order) {
            return res.status(409).json({ success: false, message: "This order was just marked as paid. Please refresh." });
        }

        console.log(`[Payment] Order ${order.orderId} marked PAID by ${adminName}${note ? ` (${note})` : ""}`);
        res.json({ success: true, message: "Order marked as paid", data: order });
    } catch (error) {
        console.error("Mark paid error:", error);
        res.status(500).json({ success: false, message: error.message });
    }
});

// ========== ADMIN: UNDO "PAID" (only before shipping starts) ==========
router.put("/admin/mark-unpaid/:orderId", authAdmin, async (req, res) => {
    try {
        const existing = await Order.findOne({ orderId: req.params.orderId });
        if (!existing) {
            return res.status(404).json({ success: false, message: "Order not found" });
        }
        if (existing.paymentStatus !== "paid") {
            return res.status(400).json({ success: false, message: "This order is not marked as paid." });
        }
        if (!["pending", "confirmed"].includes(existing.orderStatus) || existing.shipment?.shiprocketOrderId) {
            return res.status(400).json({
                success: false,
                message: "Payment cannot be undone once shipping has started.",
            });
        }

        // an unpaid order cannot stay confirmed, so it goes back to pending
        const order = await Order.findOneAndUpdate(
            {
                _id: existing._id,
                paymentStatus: "paid",
                orderStatus: { $in: ["pending", "confirmed"] },
                "shipment.shiprocketOrderId": null,
            },
            { $set: { paymentStatus: "pending", orderStatus: "pending", paymentNote: "", paidMarkedBy: "", paidMarkedAt: null } },
            { new: true }
        );
        if (!order) {
            return res.status(409).json({ success: false, message: "The order has just changed. Please refresh." });
        }

        console.log(`[Payment] Order ${order.orderId} set back to UNPAID`);
        res.json({ success: true, message: "Order set back to payment pending", data: order });
    } catch (error) {
        console.error("Mark unpaid error:", error);
        res.status(500).json({ success: false, message: error.message });
    }
});

// ========== ADMIN: CANCEL ORDER ==========
router.put("/admin/cancel/:orderId", authAdmin, async (req, res) => {
    try {
        const existing = await Order.findOne({ orderId: req.params.orderId });
        if (!existing) {
            return res.status(404).json({ success: false, message: "Order not found" });
        }
        if (existing.orderStatus === "delivered") {
            return res.status(400).json({ success: false, message: "Delivered orders cannot be cancelled" });
        }
        if (existing.orderStatus === "shipped") {
            return res.status(400).json({ success: false, message: "Shipped orders cannot be cancelled here" });
        }
        if (existing.shipment?.shiprocketOrderId) {
            return res.status(400).json({
                success: false,
                message: "This order already exists in Shiprocket. Cancel the shipment through the shipping option instead.",
            });
        }

        // Claim in ONE step so stock is restored only once
        const order = await Order.findOneAndUpdate(
            {
                _id: existing._id,
                orderStatus: { $in: ["pending", "confirmed", "processing"] },
                "shipment.shiprocketOrderId": null,
            },
            { $set: { orderStatus: "cancelled" } },
            { new: true }
        );
        if (!order) {
            return res.status(409).json({
                success: false,
                message: "This order is already cancelled or has just changed. Please refresh.",
            });
        }

        await restoreStock(order.items, order.orderId, "admin");
        await archiveCancelledOrder(order, req.admin?.email || "admin", "Cancelled by admin");
        await notifyCancellation(order, "admin");

        res.json({
            success: true,
            message: "Order cancelled successfully. Stock restored and order archived.",
        });
    } catch (error) {
        console.error("Admin cancel order error:", error);
        res.status(500).json({ success: false, message: error.message });
    }
});

// ========== ADMIN: GET ORDER STATISTICS ==========
router.get("/admin/stats", authAdmin, async (req, res) => {
    try {
        const stats = await Order.aggregate([
            { $group: { _id: "$orderStatus", count: { $sum: 1 }, totalRevenue: { $sum: "$total" } } },
        ]);

        const totalOrders = await Order.countDocuments();
        const totalRevenue = await Order.aggregate([
            { $match: { orderStatus: { $ne: "cancelled" } } },
            { $group: { _id: null, total: { $sum: "$total" } } },
        ]);

        res.json({
            success: true,
            data: {
                byStatus: stats,
                totalOrders,
                totalRevenue: totalRevenue[0]?.total || 0,
            },
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

module.exports = router;
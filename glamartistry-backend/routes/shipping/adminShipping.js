/**
 * Admin shipping routes (Shiprocket).
 * Path: backend/routes/shipping/adminShipping.js   (NEW file)
 *
 * Mounted at  /admin/shipping   (all routes are admin only)
 *
 *   GET  /config                  is Shiprocket set up, sandbox or live, which pickup location
 *   POST /rates/:orderId          body { parcel }                       -> couriers + prices (books nothing)
 *   POST /ship/:orderId           body { parcel, courierId, courierRate } -> create order, AWB, pickup, label, invoice
 *   POST /pickup/:orderId         retry the pickup request
 *   POST /documents/:orderId      (re)create label, invoice and manifest links
 *   GET  /track/:orderId          refresh tracking from Shiprocket (backup for the webhook)
 *   POST /cancel/:orderId         cancel the shipment (and the order)
 *
 *   parcel = { weight (kg), length (cm), breadth (cm), height (cm) }
 *
 * Shipping only works for orders that are: paid online, status confirmed or processing.
 * Every item needs a SKU (add it in the product in the admin panel).
 */
const express = require("express");
const router = express.Router();
const Order = require("../../models/Order");
const Product = require("../../models/Product");
const authAdmin = require("../../middleware/authAdmin");
const shiprocket = require("../../services/shiprocket/shiprocketService");
const { canMoveOrderStatus } = require("../../services/shiprocket/shiprocketStatus");
const { applyShipmentStatus, trackingLink } = require("../../services/shiprocket/applyShipmentStatus");
const { cancelOrderFully } = require("../../utils/orderCancellation");

const { ShiprocketError } = shiprocket;

router.use(authAdmin);

// ---------- helpers ----------

class InputError extends Error {
    constructor(message, status = 400) {
        super(message);
        this.status = status;
    }
}

// Orders being shipped right now. Stops a double click from creating two shipments.
// (Works because the backend runs as ONE process. If you ever run several copies, tell me.)
const inProgress = new Set();

// Never send 401 / 403 to the browser: the frontend could treat them as "admin logged out".
function sendError(res, error, hint = "") {
    if (error instanceof InputError) {
        return res.status(error.status).json({ success: false, message: error.message });
    }
    if (error instanceof ShiprocketError) {
        const status = error.status === 401 || error.status === 403 ? 502 : error.status >= 400 && error.status < 600 ? error.status : 502;
        console.error("[Shiprocket] error:", error.message, error.details ? JSON.stringify(error.details).slice(0, 500) : "");
        return res.status(status === 498 ? 502 : status).json({
            success: false,
            message: `Shiprocket: ${error.message}${hint ? ` ${hint}` : ""}`,
        });
    }
    console.error("Shipping route error:", error);
    return res.status(500).json({ success: false, message: error.message });
}

const readParcel = (input) => ({
    weight: Number(input?.weight),
    length: Number(input?.length),
    breadth: Number(input?.breadth),
    height: Number(input?.height),
});

function checkParcel(parcel) {
    if (!(parcel.weight > 0)) throw new InputError("Parcel weight must be more than 0 kg");
    if (parcel.weight > 100) throw new InputError("Parcel weight looks too high (more than 100 kg)");
    for (const key of ["length", "breadth", "height"]) {
        if (!(parcel[key] > 0.5)) throw new InputError(`Parcel ${key} must be more than 0.5 cm`);
    }
}

async function findActiveOrder(orderId) {
    const order = await Order.findOne({ orderId });
    if (!order) throw new InputError("Order not found (it may be cancelled or archived)", 404);
    return order;
}

// Returns a message if the order cannot be shipped, otherwise null
function shippingProblem(order) {
    if (order.paymentMethod === "cod") {
        return "COD orders cannot be shipped through this Shiprocket integration (prepaid only)";
    }
    if (order.paymentStatus !== "paid") {
        return "Payment has not been received for this order yet";
    }
    // a TEST payment order must never create a real shipment on the live Shiprocket account
    if (order.testPayment && !shiprocket.isSandbox()) {
        return "This order was placed with the TEST payment, so it cannot be shipped on the live Shiprocket account";
    }
    if (!["confirmed", "processing"].includes(order.orderStatus)) {
        return `Only confirmed orders can be shipped. Current status: ${order.orderStatus}`;
    }
    return null;
}

// Makes sure every item has a SKU (and a HSN if possible). Old orders may have empty values copied at order time,
// so the CURRENT product values are used. Returns warnings (missing HSN).
async function fillItemCodes(order) {
    const missingSku = [];
    const missingHsn = [];

    for (const item of order.items) {
        if (item.sku && item.hsn) continue;

        const product = await Product.findOne({ productId: item.productId }).lean();
        const variation = product?.variations?.find((v) => v.variationId === item.variationId);

        if (!item.sku && variation?.sku) item.sku = variation.sku;
        if (!item.hsn && product?.hsn) item.hsn = product.hsn;

        const label = `${item.productName} - ${item.designName}`;
        if (!item.sku) missingSku.push(label);
        if (!item.hsn) missingHsn.push(label);
    }

    if (missingSku.length) {
        throw new InputError(`Add a SKU in the admin panel first for: ${missingSku.join(", ")}`);
    }

    return missingHsn.length ? [`HSN code is missing for: ${missingHsn.join(", ")}`] : [];
}

// ---------- GET /config ----------
router.get("/config", async (req, res) => {
    try {
        const configured = Boolean(
            process.env.SHIPROCKET_BASE_URL && process.env.SHIPROCKET_EMAIL && process.env.SHIPROCKET_PASSWORD
        );
        if (!configured) {
            return res.json({ success: true, data: { configured: false, sandbox: shiprocket.isSandbox() } });
        }

        const pickup = await shiprocket.getDefaultPickupLocation();
        res.json({
            success: true,
            data: {
                configured: true,
                sandbox: shiprocket.isSandbox(), // show a "TEST mode" banner in the admin when true
                pickup: { name: pickup.name, pincode: pickup.pincode, phoneVerified: pickup.phoneVerified },
            },
        });
    } catch (error) {
        sendError(res, error);
    }
});

// ---------- POST /rates/:orderId ----------
router.post("/rates/:orderId", async (req, res) => {
    try {
        const order = await findActiveOrder(req.params.orderId);
        const problem = shippingProblem(order);
        if (problem) throw new InputError(problem);

        const parcel = readParcel(req.body.parcel);
        checkParcel(parcel);

        const pickup = await shiprocket.getDefaultPickupLocation();
        const result = await shiprocket.checkRates({
            pickupPostcode: pickup.pincode,
            deliveryPostcode: order.shippingAddress.pincode,
            weight: parcel.weight,
            length: parcel.length,
            breadth: parcel.breadth,
            height: parcel.height,
            declaredValue: Math.round(order.subtotal),
        });

        res.json({
            success: true,
            data: {
                sandbox: shiprocket.isSandbox(),
                pickup: { name: pickup.name, pincode: pickup.pincode },
                deliveryPincode: order.shippingAddress.pincode,
                ...result, // couriers (cheapest first), recommendedCourierId, blocked
            },
        });
    } catch (error) {
        sendError(res, error);
    }
});

// ---------- POST /ship/:orderId ----------
// Safe to press again if it stopped half way: steps that are already done are skipped.
router.post("/ship/:orderId", async (req, res) => {
    const orderId = req.params.orderId;

    if (inProgress.has(orderId)) {
        return res.status(409).json({ success: false, message: "This order is already being shipped. Please wait." });
    }
    inProgress.add(orderId);

    let shiprocketOrderCreated = false;

    try {
        const order = await findActiveOrder(orderId);

        // an order that already has an AWB is finished; one with only a Shiprocket order id can continue
        if (order.shipment?.awbCode) {
            throw new InputError("This order is already shipped. Use the label / tracking options.", 409);
        }

        const problem = shippingProblem(order);
        if (problem) throw new InputError(problem);

        const parcel = readParcel(req.body.parcel);
        checkParcel(parcel);

        const courierId = Number(req.body.courierId);
        if (!Number.isInteger(courierId) || courierId <= 0) {
            throw new InputError("Please choose a courier");
        }

        const warnings = await fillItemCodes(order);

        // 1) create the order in Shiprocket (skipped if an earlier attempt already did it)
        if (!order.shipment?.shiprocketOrderId) {
            const pickup = await shiprocket.getDefaultPickupLocation();
            if (!pickup.phoneVerified) {
                warnings.push("The pickup address phone number is not verified in Shiprocket.");
            }

            const payload = shiprocket.buildOrderPayload(order.toObject(), parcel, pickup.name);
            const created = await shiprocket.createOrder(payload);

            // save the Shiprocket ids straight away
            order.set("shipment.parcel", parcel);
            order.set("shipment.shiprocketOrderId", created.shiprocketOrderId);
            order.set("shipment.shipmentId", created.shipmentId);
            await order.save();
        }
        shiprocketOrderCreated = true;

        // 2) assign the courier -> AWB
        const awb = await shiprocket.assignAwb(order.shipment.shipmentId, courierId);
        const rate = Number(req.body.courierRate);

        order.set("shipment.awbCode", awb.awbCode);
        order.set("shipment.courierId", Number(awb.courierId) || courierId);
        order.set("shipment.courierName", awb.courierName || "");
        if (Number.isFinite(rate) && rate >= 0) order.set("shipment.courierCharge", rate);
        if (awb.pickupScheduledDate) order.set("shipment.pickupScheduledDate", String(awb.pickupScheduledDate));
        order.set("shipment.trackUrl", trackingLink(awb.awbCode));
        order.set("shipment.statusCode", 1);
        order.set("shipment.statusLabel", "AWB Assigned");
        if (canMoveOrderStatus(order.orderStatus, "processing")) order.orderStatus = "processing";
        await order.save();

        // 3) pickup, label, invoice, manifest: a problem here does not undo the shipment
        try {
            const pickup = await shiprocket.schedulePickup(order.shipment.shipmentId);
            if (pickup.pickupScheduledDate) order.set("shipment.pickupScheduledDate", String(pickup.pickupScheduledDate));
            if (pickup.pickupTokenNumber) order.set("shipment.pickupTokenNumber", String(pickup.pickupTokenNumber));
        } catch (error) {
            warnings.push(`Pickup was not scheduled automatically (${error.message}). Use "Retry pickup".`);
        }

        try {
            const label = await shiprocket.generateLabel(order.shipment.shipmentId);
            order.set("shipment.labelUrl", label.labelUrl);
        } catch (error) {
            warnings.push(`Label could not be created yet (${error.message}).`);
        }

        try {
            const invoice = await shiprocket.printInvoice(order.shipment.shiprocketOrderId);
            order.set("shipment.invoiceUrl", invoice.invoiceUrl);
        } catch (error) {
            warnings.push(`Invoice could not be created yet (${error.message}).`);
        }

        try {
            const manifest = await shiprocket.generateManifest(order.shipment.shipmentId);
            if (manifest.manifestUrl) order.set("shipment.manifestUrl", manifest.manifestUrl);
        } catch (error) {
            warnings.push(`Manifest could not be created yet (${error.message}).`);
        }

        await order.save();

        res.json({
            success: true,
            message: `Shipment created. Courier: ${order.shipment.courierName}, AWB: ${order.shipment.awbCode}`,
            warnings,
            data: order,
        });
    } catch (error) {
        sendError(
            res,
            error,
            shiprocketOrderCreated ? "The order already exists in Shiprocket. Press Ship again to continue." : ""
        );
    } finally {
        inProgress.delete(orderId);
    }
});

// ---------- POST /pickup/:orderId ----------
router.post("/pickup/:orderId", async (req, res) => {
    try {
        const order = await findActiveOrder(req.params.orderId);
        if (!order.shipment?.shipmentId || !order.shipment?.awbCode) {
            throw new InputError("This order has no courier assigned yet");
        }

        const pickup = await shiprocket.schedulePickup(order.shipment.shipmentId, { retry: true });
        if (pickup.pickupScheduledDate) order.set("shipment.pickupScheduledDate", String(pickup.pickupScheduledDate));
        if (pickup.pickupTokenNumber) order.set("shipment.pickupTokenNumber", String(pickup.pickupTokenNumber));
        await order.save();

        res.json({ success: true, message: pickup.message || "Pickup requested", data: order.shipment });
    } catch (error) {
        sendError(res, error);
    }
});

// ---------- POST /documents/:orderId ----------
router.post("/documents/:orderId", async (req, res) => {
    try {
        const order = await findActiveOrder(req.params.orderId);
        if (!order.shipment?.shipmentId) throw new InputError("This order is not in Shiprocket yet");

        const warnings = [];

        try {
            const label = await shiprocket.generateLabel(order.shipment.shipmentId);
            order.set("shipment.labelUrl", label.labelUrl);
        } catch (error) {
            warnings.push(`Label: ${error.message}`);
        }

        try {
            const invoice = await shiprocket.printInvoice(order.shipment.shiprocketOrderId);
            order.set("shipment.invoiceUrl", invoice.invoiceUrl);
        } catch (error) {
            warnings.push(`Invoice: ${error.message}`);
        }

        if (order.shipment.awbCode) {
            try {
                const manifest = await shiprocket.generateManifest(order.shipment.shipmentId);
                if (manifest.manifestUrl) order.set("shipment.manifestUrl", manifest.manifestUrl);
            } catch (error) {
                warnings.push(`Manifest: ${error.message}`);
            }
        }

        await order.save();

        res.json({
            success: true,
            warnings,
            data: {
                labelUrl: order.shipment.labelUrl,
                invoiceUrl: order.shipment.invoiceUrl,
                manifestUrl: order.shipment.manifestUrl,
            },
        });
    } catch (error) {
        sendError(res, error);
    }
});

// ---------- GET /track/:orderId ----------
router.get("/track/:orderId", async (req, res) => {
    try {
        const order = await findActiveOrder(req.params.orderId);
        const awb = order.shipment?.awbCode;
        if (!awb) throw new InputError("This order has no AWB yet");

        const tracking = await shiprocket.trackByAwb(awb);
        if (!tracking.found) {
            return res.json({ success: true, found: false, message: tracking.message });
        }

        const result = await applyShipmentStatus(order, {
            statusCode: tracking.statusCode,
            trackUrl: tracking.trackUrl,
            deliveredDate: tracking.deliveredDate,
        });

        res.json({
            success: true,
            found: true,
            status: result.info.label,
            cancelled: result.cancelled,
            courierName: tracking.courierName,
            etd: tracking.etd,
            trackUrl: tracking.trackUrl || trackingLink(awb),
            activities: tracking.activities,
        });
    } catch (error) {
        sendError(res, error);
    }
});

// ---------- POST /cancel/:orderId ----------
// No AWB yet: cancelled at once, order cancelled, stock restored.
// AWB assigned: cancellation is requested; Shiprocket finishes it in the background and the webhook
// (or the refresh tracking button) then cancels the order and restores the stock.
router.post("/cancel/:orderId", async (req, res) => {
    try {
        const order = await findActiveOrder(req.params.orderId);
        if (!order.shipment?.shiprocketOrderId) {
            throw new InputError("This order is not in Shiprocket. Use the normal Cancel Order option.");
        }
        if (["delivered", "cancelled"].includes(order.orderStatus)) {
            throw new InputError(`An order that is ${order.orderStatus} cannot be cancelled`);
        }

        if (order.shipment.awbCode) {
            const result = await shiprocket.cancelShipmentByAwb(order.shipment.awbCode);
            order.set("shipment.statusLabel", "Cancellation requested");
            await order.save();
            return res.json({
                success: true,
                pending: true,
                message: `${result.message}. The order is cancelled and the stock restored when Shiprocket confirms.`,
            });
        }

        await shiprocket.cancelOrders([order.shipment.shiprocketOrderId]);
        const done = await cancelOrderFully(order, {
            cancelledBy: req.admin?.email || "admin",
            reason: "Shipment cancelled by admin",
            restoreStock: true,
        });

        res.json({
            success: true,
            pending: false,
            message: done.done
                ? "Shipment cancelled. Order cancelled and stock restored."
                : "This order was already cancelled.",
        });
    } catch (error) {
        sendError(res, error);
    }
});

module.exports = router;
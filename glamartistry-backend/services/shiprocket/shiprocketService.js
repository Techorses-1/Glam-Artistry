/**
 * Shiprocket API service
 * Path: backend/services/shiprocket/shiprocketService.js
 *
 * Uses Node's built-in fetch (no extra package needed).
 *
 * .env needed:
 *   SHIPROCKET_BASE_URL=https://api-sandbox.shiprocket.in   (live: https://apiv2.shiprocket.in)
 *   SHIPROCKET_EMAIL=<API user email>
 *   SHIPROCKET_PASSWORD=<API user password>
 *   SHIPROCKET_PICKUP_LOCATION=<optional: exact pickup location name; otherwise the primary one is used>
 */

const TOKEN_TTL_MS = 9 * 24 * 60 * 60 * 1000; // token is valid 10 days, refresh after 9
const REQUEST_TIMEOUT_MS = 30000;

let cachedToken = null;
let tokenExpiresAt = 0;
let loginPromise = null;

class ShiprocketError extends Error {
    constructor(message, { status = 500, details = null } = {}) {
        super(message);
        this.name = "ShiprocketError";
        this.status = status;
        this.details = details;
    }
}

const baseUrl = () => (process.env.SHIPROCKET_BASE_URL || "").replace(/\/+$/, "");

const isSandbox = () => baseUrl().includes("sandbox");

// ---------- helpers ----------

function extractMessage(data, fallback) {
    if (!data || typeof data !== "object") return fallback;
    const parts = [];
    if (data.message) parts.push(data.message);
    if (data.errors && typeof data.errors === "object") {
        for (const value of Object.values(data.errors)) {
            parts.push(Array.isArray(value) ? value.join(", ") : String(value));
        }
    }
    return parts.length ? parts.join(" - ") : fallback;
}

async function send(method, url, headers, body) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
        const res = await fetch(url, {
            method,
            headers,
            body: body !== undefined ? JSON.stringify(body) : undefined,
            signal: controller.signal,
        });
        const text = await res.text();
        let data = null;
        if (text) {
            try {
                data = JSON.parse(text);
            } catch {
                data = { message: text.slice(0, 300) };
            }
        }
        return { res, data };
    } catch (err) {
        if (err.name === "AbortError") {
            throw new ShiprocketError("Shiprocket did not respond in time. Please try again.", { status: 504 });
        }
        throw new ShiprocketError(`Could not reach Shiprocket: ${err.message}`, { status: 502 });
    } finally {
        clearTimeout(timer);
    }
}

function buildUrl(path, query) {
    const url = new URL(`${baseUrl()}${path}`);
    if (query) {
        for (const [key, value] of Object.entries(query)) {
            if (value !== undefined && value !== null && value !== "") {
                url.searchParams.append(key, String(value));
            }
        }
    }
    return url.toString();
}

// ---------- authentication ----------

async function login() {
    const email = process.env.SHIPROCKET_EMAIL;
    const password = process.env.SHIPROCKET_PASSWORD;

    if (!baseUrl() || !email || !password) {
        throw new ShiprocketError("Shiprocket is not configured. Check SHIPROCKET_* values in .env", { status: 500 });
    }

    const { res, data } = await send(
        "POST",
        `${baseUrl()}/v1/external/auth/login`,
        { "Content-Type": "application/json", Accept: "application/json" },
        { email, password }
    );

    if (!res.ok || !data?.token) {
        throw new ShiprocketError(extractMessage(data, "Shiprocket login failed"), {
            status: res.status || 500,
            details: data,
        });
    }

    cachedToken = data.token;
    tokenExpiresAt = Date.now() + TOKEN_TTL_MS;
    return cachedToken;
}

async function getToken(force = false) {
    if (!force && cachedToken && Date.now() < tokenExpiresAt) return cachedToken;
    if (!loginPromise) {
        loginPromise = login().finally(() => {
            loginPromise = null;
        });
    }
    return loginPromise;
}

async function request(method, path, { query, body } = {}) {
    let token = await getToken();

    for (let attempt = 0; attempt < 2; attempt++) {
        const { res, data } = await send(
            method,
            buildUrl(path, query),
            {
                Authorization: `Bearer ${token}`,
                "Content-Type": "application/json",
                Accept: "application/json",
            },
            body
        );

        // token expired or revoked: log in again once and retry
        if (res.status === 401 && attempt === 0) {
            token = await getToken(true);
            continue;
        }

        if (!res.ok) {
            throw new ShiprocketError(extractMessage(data, `Shiprocket request failed (${res.status})`), {
                status: res.status,
                details: data,
            });
        }

        return data ?? {}; // some calls (e.g. cancel) return 204 with no body
    }

    throw new ShiprocketError("Shiprocket authentication failed", { status: 401 });
}

function findUrl(data, keys) {
    if (!data || typeof data !== "object") return null;
    for (const key of keys) {
        if (typeof data[key] === "string" && data[key].startsWith("http")) return data[key];
    }
    return null;
}

// ---------- pickup locations ----------

async function getPickupLocations() {
    const data = await request("GET", "/v1/external/settings/company/pickup");
    return data?.data?.shipping_address || [];
}

/** The pickup location to use for orders: .env override, else the primary one, else the first. */
async function getDefaultPickupLocation() {
    const locations = await getPickupLocations();
    if (!locations.length) {
        throw new ShiprocketError("No pickup location found in the Shiprocket account", { status: 400 });
    }

    const wanted = (process.env.SHIPROCKET_PICKUP_LOCATION || "").trim().toLowerCase();
    const chosen =
        (wanted && locations.find((l) => (l.pickup_location || "").toLowerCase() === wanted)) ||
        locations.find((l) => l.is_primary_location === 1) ||
        locations[0];

    return {
        name: chosen.pickup_location,
        pincode: String(chosen.pin_code),
        city: chosen.city,
        state: chosen.state,
        phoneVerified: chosen.phone_verified === 1,
    };
}

// ---------- courier rates ----------

/**
 * Check available couriers and their charges (books nothing).
 * Returns couriers sorted by price, cheapest first.
 */
async function checkRates({ pickupPostcode, deliveryPostcode, weight, length, breadth, height, declaredValue }) {
    const data = await request("GET", "/v1/external/courier/serviceability", {
        query: {
            pickup_postcode: pickupPostcode,
            delivery_postcode: deliveryPostcode,
            cod: 0, // prepaid only (COD is removed)
            weight,
            length,
            breadth,
            height,
            declared_value: declaredValue,
        },
    });

    // Shiprocket sometimes answers HTTP 200 with an error status inside the body
    if (data?.status && data.status !== 200 && !data?.data) {
        throw new ShiprocketError(extractMessage(data, "Could not fetch courier rates"), { status: 400, details: data });
    }

    const list = data?.data?.available_courier_companies || [];
    const recommendedId =
        data?.data?.recommended_courier_company_id ?? data?.data?.shiprocket_recommended_courier_id ?? null;

    const couriers = list
        .map((c) => ({
            courierId: c.courier_company_id,
            courierName: c.courier_name,
            rate: Number(c.rate),
            freightCharge: Number(c.freight_charge),
            chargeWeight: c.charge_weight,
            estimatedDeliveryDays: c.estimated_delivery_days,
            etd: c.etd,
            rating: c.rating,
            isRecommended: c.courier_company_id === recommendedId,
        }))
        .sort((a, b) => a.rate - b.rate);

    return {
        couriers,
        recommendedCourierId: recommendedId,
        blocked: (data?.data?.blocked_courier_companies || []).map((b) => ({
            courierName: b.courier_name,
            reason: b.block_reason,
        })),
    };
}

// ---------- order payload ----------

const onlyDigits = (value) => String(value || "").replace(/\D/g, "");

function formatOrderDate(date) {
    // "YYYY-MM-DD HH:mm" in Indian time
    return new Date(date || Date.now())
        .toLocaleString("sv-SE", { timeZone: "Asia/Kolkata" })
        .slice(0, 16);
}

function validateParcel(parcel) {
    const { weight, length, breadth, height } = parcel || {};
    if (!(Number(weight) > 0)) {
        throw new ShiprocketError("Parcel weight must be more than 0 kg", { status: 400 });
    }
    for (const [label, value] of [["length", length], ["breadth", breadth], ["height", height]]) {
        if (!(Number(value) > 0.5)) {
            throw new ShiprocketError(`Parcel ${label} must be more than 0.5 cm`, { status: 400 });
        }
    }
}

/**
 * Builds the Create Order body from one of OUR orders.
 * `order` is the Order document (plain object). Items are expected to carry sku, hsn, taxRate.
 * `parcel` = { weight (kg), length, breadth, height (cm) } entered by the admin.
 */
function buildOrderPayload(order, parcel, pickupLocationName) {
    validateParcel(parcel);

    const address = order.shippingAddress || {};
    const phone = onlyDigits(address.phone).slice(-10);
    if (phone.length !== 10) {
        throw new ShiprocketError("Customer phone number is not a valid 10 digit number", { status: 400 });
    }
    if (!order.customerEmail) {
        throw new ShiprocketError("Customer email is missing on this order", { status: 400 });
    }
    if (!pickupLocationName) {
        throw new ShiprocketError("Pickup location name is missing", { status: 400 });
    }

    const nameParts = String(address.fullName || "").trim().split(/\s+/);
    const firstName = nameParts.shift() || "Customer";
    const lastName = nameParts.join(" ");

    const orderItems = (order.items || []).map((item) => {
        const row = {
            name: `${item.productName} - ${item.designName}`.slice(0, 100),
            sku: String(item.sku || item.variationId),
            units: Number(item.quantity),
            selling_price: Number(item.sellingPrice), // per unit, GST included
            discount: 0,
            tax: Number(item.taxRate ?? 18), // percentage
        };
        const hsn = onlyDigits(item.hsn);
        if (hsn) row.hsn = Number(hsn);
        return row;
    });

    return {
        order_id: String(order.orderId), // must be unique and is never reusable, even after cancelling
        order_date: formatOrderDate(order.orderDate || order.createdAt),
        pickup_location: pickupLocationName,
        billing_customer_name: firstName,
        billing_last_name: lastName,
        billing_address: address.addressLine1,
        billing_address_2: [address.addressLine2, address.landmark].filter(Boolean).join(", "),
        billing_city: address.city,
        billing_pincode: Number(onlyDigits(address.pincode)),
        billing_state: address.state,
        billing_country: "India",
        billing_email: order.customerEmail,
        billing_phone: Number(phone),
        shipping_is_billing: true,
        order_items: orderItems,
        payment_method: "Prepaid",
        shipping_charges: Number(order.shipping || 0),
        total_discount: 0,
        // TO CONFIRM IN SANDBOX: whether Shiprocket wants items only, or items + shipping.
        // For now: the full amount the customer paid.
        sub_total: Number(order.total),
        length: Number(parcel.length),
        breadth: Number(parcel.breadth),
        height: Number(parcel.height),
        weight: Number(parcel.weight),
    };
}

// ---------- order / shipment calls ----------

async function createOrder(payload) {
    const data = await request("POST", "/v1/external/orders/create/adhoc", { body: payload });

    if (!data?.order_id || !data?.shipment_id) {
        throw new ShiprocketError(extractMessage(data, "Shiprocket did not create the order"), {
            status: 400,
            details: data,
        });
    }

    return {
        shiprocketOrderId: data.order_id,
        shipmentId: data.shipment_id,
        status: data.status,
        raw: data,
    };
}

async function assignAwb(shipmentId, courierId) {
    const data = await request("POST", "/v1/external/courier/assign/awb", {
        body: { shipment_id: Number(shipmentId), courier_id: Number(courierId) },
    });

    const info = data?.response?.data;
    if (data?.awb_assign_status !== 1 || !info?.awb_code) {
        throw new ShiprocketError(extractMessage(data, "Could not assign a courier / AWB"), {
            status: 400,
            details: data,
        });
    }

    return {
        awbCode: String(info.awb_code),
        courierId: info.courier_company_id,
        courierName: info.courier_name,
        appliedWeight: info.applied_weight,
        pickupScheduledDate: info.pickup_scheduled_date || null,
        raw: data,
    };
}

/** Request pickup. Call after the AWB is assigned. Pass a retry flag if an earlier request failed. */
async function schedulePickup(shipmentId, { retry = false } = {}) {
    const body = { shipment_id: [Number(shipmentId)] };
    if (retry) body.status = "retry";

    const data = await request("POST", "/v1/external/courier/generate/pickup", { body });

    if (data?.pickup_status !== 1) {
        throw new ShiprocketError(extractMessage(data, "Pickup request failed"), { status: 400, details: data });
    }

    return {
        pickupScheduledDate: data.response?.pickup_scheduled_date || null,
        pickupTokenNumber: data.response?.pickup_token_number || null,
        message: data.response?.data || "",
        raw: data,
    };
}

async function generateManifest(shipmentId) {
    const data = await request("POST", "/v1/external/manifests/generate", {
        body: { shipment_id: [Number(shipmentId)] },
    });
    return { manifestUrl: findUrl(data, ["manifest_url", "manifest"]), raw: data };
}

async function printManifest(shiprocketOrderId) {
    const data = await request("POST", "/v1/external/manifests/print", {
        body: { order_ids: [Number(shiprocketOrderId)] },
    });
    return { manifestUrl: findUrl(data, ["manifest_url", "manifest"]), raw: data };
}

async function generateLabel(shipmentId) {
    const data = await request("POST", "/v1/external/courier/generate/label", {
        body: { shipment_id: [Number(shipmentId)] },
    });

    if (data?.label_created !== 1 || !data?.label_url) {
        throw new ShiprocketError(extractMessage(data, "Could not generate the label"), {
            status: 400,
            details: data,
        });
    }
    return { labelUrl: data.label_url, raw: data };
}

async function printInvoice(shiprocketOrderId) {
    const data = await request("POST", "/v1/external/orders/print/invoice", {
        body: { ids: [Number(shiprocketOrderId)] },
    });

    // exact field name not confirmed in docs, so a few likely names are checked
    const invoiceUrl = findUrl(data, ["invoice_url", "invoice", "url"]);
    if (!invoiceUrl) {
        throw new ShiprocketError(extractMessage(data, "Could not generate the invoice"), {
            status: 400,
            details: data,
        });
    }
    return { invoiceUrl, raw: data };
}

// ---------- cancel ----------

/** Cancel orders that have NO courier assigned yet (takes Shiprocket order ids). */
async function cancelOrders(shiprocketOrderIds) {
    const ids = [].concat(shiprocketOrderIds).map(Number);
    await request("POST", "/v1/external/orders/cancel", { body: { ids } });
    return { cancelled: true };
}

/** Cancel shipments that already have an AWB. Runs in the background at Shiprocket. */
async function cancelShipmentByAwb(awbCodes) {
    const awbs = [].concat(awbCodes).map(String);
    const data = await request("POST", "/v1/external/orders/cancel/shipment/awbs", { body: { awbs } });
    return { message: data?.message || "Cancellation requested", raw: data };
}

// ---------- tracking ----------

async function trackByAwb(awbCode) {
    const data = await request("GET", `/v1/external/courier/track/awb/${encodeURIComponent(awbCode)}`);
    const tracking = data?.tracking_data;

    if (!tracking || tracking.track_status === 0) {
        return { found: false, message: tracking?.error || "No tracking data yet" };
    }

    const track = tracking.shipment_track?.[0] || {};
    return {
        found: true,
        statusCode: tracking.shipment_status,
        currentStatus: track.current_status || null,
        courierName: track.courier_name || null,
        pickupDate: track.pickup_date || null,
        deliveredDate: track.delivered_date || null,
        etd: tracking.etd || null,
        trackUrl: tracking.track_url || null,
        activities: tracking.shipment_track_activities || [],
    };
}

async function getShipment(shipmentId) {
    const data = await request("GET", `/v1/external/shipments/${encodeURIComponent(shipmentId)}`);
    const s = data?.data;
    if (!s) return null;
    return {
        shipmentId: s.id,
        shiprocketOrderId: s.order_id,
        awb: s.awb,
        statusCode: s.status,
        labelUrl: s.label_url,
        manifestUrl: s.manifest_url,
        shippedDate: s.shipped_date,
        deliveredDate: s.delivered_date,
        returnedDate: s.returned_date,
    };
}

module.exports = {
    ShiprocketError,
    isSandbox,
    getToken,
    getPickupLocations,
    getDefaultPickupLocation,
    checkRates,
    buildOrderPayload,
    createOrder,
    assignAwb,
    schedulePickup,
    generateManifest,
    printManifest,
    generateLabel,
    printInvoice,
    cancelOrders,
    cancelShipmentByAwb,
    trackByAwb,
    getShipment,
};
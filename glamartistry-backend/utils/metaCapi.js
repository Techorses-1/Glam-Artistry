// Path: backend/utils/metaCapi.js
// Sends events to Meta from the server (Conversions API). Needs Node 18 or newer.
const crypto = require("crypto");

const hash = (value) =>
    value ? crypto.createHash("sha256").update(String(value).trim().toLowerCase()).digest("hex") : undefined;

const sendEvent = async (eventName, eventId, req, { email, phone, customData }) => {
    const { META_PIXEL_ID, META_ACCESS_TOKEN, META_TEST_EVENT_CODE } = process.env;
    if (!META_PIXEL_ID || !META_ACCESS_TOKEN || !eventId) return;

    try {
        const body = {
            data: [{
                event_name: eventName,
                event_time: Math.floor(Date.now() / 1000),
                event_id: String(eventId), // same ID as the browser Pixel, so it is counted once
                action_source: "website",
                event_source_url: req.get("referer") || "https://buyglamartistry.com/",
                user_data: {
                    em: hash(email),
                    ph: hash(phone ? `91${phone}` : ""),
                    client_ip_address: req.get("x-forwarded-for")?.split(",")[0].trim() || req.socket.remoteAddress,
                    client_user_agent: req.get("user-agent"),
                    fbp: req.cookies?._fbp,
                    fbc: req.cookies?._fbc,
                },
                custom_data: { currency: "INR", content_type: "product", ...customData },
            }],
        };
        if (META_TEST_EVENT_CODE) body.test_event_code = META_TEST_EVENT_CODE;

        const response = await fetch(`https://graph.facebook.com/v26.0/${META_PIXEL_ID}/events`, {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${META_ACCESS_TOKEN}` },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(10000),
        });
        if (!response.ok) console.error("Meta CAPI error:", response.status, await response.text());
    } catch (error) {
        console.error("Meta CAPI error:", error.message);
    }
};

const sendPurchaseEvent = (order, req) =>
    sendEvent("Purchase", order.orderId, req, {
        email: order.customerEmail,
        phone: order.shippingAddress?.phone,
        customData: { value: order.total, content_ids: order.items.map((item) => item.productId) },
    });

module.exports = { sendEvent, sendPurchaseEvent };
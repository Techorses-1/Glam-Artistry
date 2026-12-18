/**
 * Price rules shown to the customer. MUST match the backend (backend/utils/orderPricing.js).
 * Suggested path: src/utils/orderPricing.js
 *
 * - Prices already include GST: GST is NOT added on top, it is only shown as "included".
 * - Shipping Rs 100, free when the items total is MORE than Rs 1500.
 * The server always recalculates the real total when the order is placed.
 */
export const SHIPPING_CHARGE = 100;
export const FREE_SHIPPING_ABOVE = 1500;
export const DEFAULT_GST_RATE = 18;

export const POLICY_NOTE = "No refund and no exchange. Orders can be cancelled only before dispatch.";

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

export const gstIncludedIn = (amount, rate = DEFAULT_GST_RATE) =>
    round2((Number(amount) * Number(rate)) / (100 + Number(rate)));

/**
 * items: [{ sellingPrice, originalPrice, quantity, gstRate? }]
 */
export function calculateTotals(items = []) {
    let subtotal = 0;
    let originalTotal = 0;
    let gstIncluded = 0;

    for (const item of items) {
        const qty = Number(item.quantity) || 0;
        const line = Number(item.sellingPrice) * qty;
        subtotal += line;
        originalTotal += Number(item.originalPrice ?? item.sellingPrice) * qty;
        gstIncluded += gstIncludedIn(line, item.gstRate ?? DEFAULT_GST_RATE);
    }

    subtotal = round2(subtotal);
    const shipping = subtotal > 0 && subtotal <= FREE_SHIPPING_ABOVE ? SHIPPING_CHARGE : 0;

    return {
        subtotal,
        originalTotal: round2(originalTotal),
        savings: round2(Math.max(0, originalTotal - subtotal)),
        shipping,
        gstIncluded: round2(gstIncluded),
        total: round2(subtotal + shipping),
        // smallest amount to add so the items total goes ABOVE the free shipping limit (0 when already free / empty cart)
        amountForFreeShipping: subtotal > 0 && subtotal <= FREE_SHIPPING_ABOVE ? Math.floor(FREE_SHIPPING_ABOVE - subtotal) + 1 : 0,
    };
}
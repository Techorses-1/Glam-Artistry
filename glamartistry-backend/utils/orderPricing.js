/**
 * Order money rules in one place.
 * Path: backend/utils/orderPricing.js
 *
 * - Product prices already INCLUDE GST (18%), so GST is NOT added on top.
 * - Shipping: Rs 100, free when the items total is above Rs 1500.
 *
 * Optional .env overrides: SHIPPING_CHARGE, FREE_SHIPPING_ABOVE, DEFAULT_GST_RATE
 */

const SHIPPING_CHARGE = Number(process.env.SHIPPING_CHARGE ?? 100);
const FREE_SHIPPING_ABOVE = Number(process.env.FREE_SHIPPING_ABOVE ?? 1500);
const DEFAULT_GST_RATE = Number(process.env.DEFAULT_GST_RATE ?? 18);

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

/** GST contained inside a GST-inclusive amount. e.g. 118 at 18% -> 18 */
function gstIncludedIn(amount, rate = DEFAULT_GST_RATE) {
    return round2((Number(amount) * Number(rate)) / (100 + Number(rate)));
}

function shippingFor(itemsTotal) {
    return Number(itemsTotal) > FREE_SHIPPING_ABOVE ? 0 : SHIPPING_CHARGE;
}

/**
 * items: [{ sellingPrice, originalPrice, quantity, taxRate? }]
 * Returns values that fit the Order model fields:
 *   subtotal = items total (GST included), savings, shipping,
 *   tax      = GST contained in the total (informational, NOT added),
 *   total    = subtotal + shipping
 */
function calculateOrderTotals(items) {
    let subtotal = 0;
    let savings = 0;
    let gstInItems = 0;

    for (const item of items) {
        const qty = Number(item.quantity);
        const line = Number(item.sellingPrice) * qty;
        subtotal += line;
        savings += Math.max(0, (Number(item.originalPrice) - Number(item.sellingPrice)) * qty);
        gstInItems += gstIncludedIn(line, item.taxRate ?? DEFAULT_GST_RATE);
    }

    subtotal = round2(subtotal);
    const shipping = shippingFor(subtotal);

    return {
        subtotal,
        savings: round2(savings),
        shipping,
        tax: round2(gstInItems),
        total: round2(subtotal + shipping),
    };
}

module.exports = {
    SHIPPING_CHARGE,
    FREE_SHIPPING_ABOVE,
    DEFAULT_GST_RATE,
    gstIncludedIn,
    shippingFor,
    calculateOrderTotals,
};
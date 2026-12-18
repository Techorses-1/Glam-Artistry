/**
 * Maps Shiprocket numeric shipment status codes to our order statuses.
 * Path: backend/services/shiprocket/shiprocketStatus.js
 *
 * orderStatus = value for Order.orderStatus (null = leave the order status unchanged)
 * action:
 *   "RTO_COMPLETE" -> parcel is back with the seller: mark order cancelled (reason: parcel returned),
 *                     do NOT touch stock, flag it so the admin checks the items and adds stock manually.
 *   "CANCELLED"    -> shipment cancelled at Shiprocket.
 *   "ATTENTION"    -> admin should look at this shipment (lost, damaged, undelivered...).
 */

const STATUS_MAP = {
    1: { label: "AWB Assigned", group: "processing", orderStatus: "processing" },
    2: { label: "Label Generated", group: "processing", orderStatus: "processing" },
    3: { label: "Pickup Scheduled", group: "processing", orderStatus: "processing" },
    4: { label: "Pickup Queued", group: "processing", orderStatus: "processing" },
    5: { label: "Manifest Generated", group: "processing", orderStatus: "processing" },
    6: { label: "Shipped", group: "shipped", orderStatus: "shipped" },
    7: { label: "Delivered", group: "delivered", orderStatus: "delivered" },
    8: { label: "Cancelled", group: "cancelled", orderStatus: null, action: "CANCELLED" },
    9: { label: "RTO Initiated", group: "rto", orderStatus: null },
    10: { label: "RTO Delivered", group: "rto", orderStatus: null, action: "RTO_COMPLETE" },
    11: { label: "Pending", group: "processing", orderStatus: null },
    12: { label: "Lost", group: "attention", orderStatus: null, action: "ATTENTION" },
    13: { label: "Pickup Error", group: "attention", orderStatus: null, action: "ATTENTION" },
    14: { label: "RTO Acknowledged", group: "rto", orderStatus: null, action: "RTO_COMPLETE" },
    15: { label: "Pickup Rescheduled", group: "processing", orderStatus: "processing" },
    16: { label: "Cancellation Requested", group: "processing", orderStatus: null },
    17: { label: "Out For Delivery", group: "shipped", orderStatus: "shipped" },
    18: { label: "In Transit", group: "shipped", orderStatus: "shipped" },
    19: { label: "Out For Pickup", group: "processing", orderStatus: "processing" },
    20: { label: "Pickup Exception", group: "attention", orderStatus: null, action: "ATTENTION" },
    21: { label: "Undelivered", group: "attention", orderStatus: null, action: "ATTENTION" },
    22: { label: "Delayed", group: "shipped", orderStatus: "shipped" },
    23: { label: "Partially Delivered", group: "attention", orderStatus: null, action: "ATTENTION" },
    24: { label: "Destroyed", group: "attention", orderStatus: null, action: "ATTENTION" },
    25: { label: "Damaged", group: "attention", orderStatus: null, action: "ATTENTION" },
    26: { label: "Fulfilled", group: "delivered", orderStatus: "delivered" },
    38: { label: "Reached Destination Hub", group: "shipped", orderStatus: "shipped" },
    39: { label: "Misrouted", group: "attention", orderStatus: null, action: "ATTENTION" },
    40: { label: "RTO NDR", group: "rto", orderStatus: null },
    41: { label: "RTO Out For Delivery", group: "rto", orderStatus: null },
    42: { label: "Picked Up", group: "shipped", orderStatus: "shipped" },
    45: { label: "Cancelled Before Dispatch", group: "cancelled", orderStatus: null, action: "CANCELLED" },
    46: { label: "RTO In Transit", group: "rto", orderStatus: null },
    47: { label: "QC Failed", group: "attention", orderStatus: null, action: "ATTENTION" },
    48: { label: "Reached Warehouse", group: "shipped", orderStatus: "shipped" },
    51: { label: "Handover To Courier", group: "shipped", orderStatus: "shipped" },
    52: { label: "Shipment Booked", group: "processing", orderStatus: "processing" },
};

/** Always returns an object, even for codes we don't know (those never change the order). */
function getStatusInfo(code) {
    const info = STATUS_MAP[Number(code)];
    if (info) return { code: Number(code), action: null, ...info };
    return {
        code: Number(code),
        label: `Status ${code}`,
        group: "other",
        orderStatus: null,
        action: null,
        unknown: true,
    };
}

/** Order progress only moves forward, so a late or repeated update cannot move an order backwards. */
const ORDER_STATUS_RANK = {
    pending: 0,
    confirmed: 1,
    processing: 2,
    shipped: 3,
    delivered: 4,
};

function canMoveOrderStatus(current, next) {
    if (!next) return false;
    if (!(current in ORDER_STATUS_RANK) || !(next in ORDER_STATUS_RANK)) return false;
    return ORDER_STATUS_RANK[next] > ORDER_STATUS_RANK[current];
}

module.exports = { STATUS_MAP, getStatusInfo, canMoveOrderStatus };
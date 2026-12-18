/**
 * Quick sandbox check. Books nothing, creates no order.
 * Path: backend/scripts/testShiprocket.js
 *
 * Run from the backend folder:
 *   node scripts/testShiprocket.js 400001
 * (the number is the delivery pincode to test rates for; default 400001)
 */
require("dotenv").config();
const sr = require("../services/shiprocket/shiprocketService");

(async () => {
    try {
        console.log("Base URL :", process.env.SHIPROCKET_BASE_URL, sr.isSandbox() ? "(SANDBOX)" : "(LIVE!)");

        await sr.getToken();
        console.log("1. Login OK");

        const pickup = await sr.getDefaultPickupLocation();
        console.log("2. Pickup location:", pickup);

        const deliveryPincode = process.argv[2] || "400001";
        const rates = await sr.checkRates({
            pickupPostcode: pickup.pincode,
            deliveryPostcode: deliveryPincode,
            weight: 0.5,
            length: 10,
            breadth: 10,
            height: 10,
            declaredValue: 500,
        });

        console.log(`3. Couriers for ${deliveryPincode} (cheapest first):`);
        console.table(
            rates.couriers.map((c) => ({
                id: c.courierId,
                courier: c.courierName,
                rate: c.rate,
                days: c.estimatedDeliveryDays,
                rating: c.rating,
                recommended: c.isRecommended ? "yes" : "",
            }))
        );
    } catch (err) {
        console.error("FAILED:", err.message);
        if (err.details) console.error(JSON.stringify(err.details, null, 2));
        process.exit(1);
    }
})();
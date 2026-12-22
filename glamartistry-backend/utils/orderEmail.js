const sendEmail = require("./sendEmail");

const sendOrderConfirmationToUser = async (order, userEmail, userName) => {
    try {
        // Temporary flow until online payment is live: the team contacts the customer about the payment.
        const paymentPending = order.paymentStatus !== "paid";

        const itemsList = order.items.map(item => `
            <tr>
                <td style="padding: 8px; border-bottom: 1px solid #eee;">${item.productName} (${item.designName})</td>
                <td style="padding: 8px; border-bottom: 1px solid #eee; text-align: center;">${item.quantity}</td>
                <td style="padding: 8px; border-bottom: 1px solid #eee; text-align: right;">₹${item.sellingPrice.toFixed(2)}</td>
                <td style="padding: 8px; border-bottom: 1px solid #eee; text-align: right;">₹${(item.sellingPrice * item.quantity).toFixed(2)}</td>
            </tr>
        `).join('');

        const emailHtml = `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 10px;">
                <h2 style="color: #2b2664; text-align: center;">${paymentPending ? "Order Received" : "Order Confirmation"}</h2>
                <hr style="border: none; border-top: 1px solid #e0e0e0;">
                <p>Dear ${userName},</p>
                <p>Thank you for your order! Your order has been placed successfully.</p>
                ${paymentPending ? `<p style="background: #fff8e1; border-radius: 8px; padding: 12px 16px;"><strong>Payment pending:</strong> our team will contact you shortly to complete the payment. Your order will be processed once the payment is received.</p>` : ""}
                <p><strong>Order ID:</strong> ${order.orderId}</p>
                <p><strong>Order Date:</strong> ${new Date(order.orderDate).toLocaleDateString()}</p>
                
                <h3>Order Items:</h3>
                <table style="width: 100%; border-collapse: collapse;">
                    <thead>
                        <tr style="background: #f5f5f5;">
                            <th style="padding: 8px; text-align: left;">Product</th>
                            <th style="padding: 8px; text-align: center;">Qty</th>
                            <th style="padding: 8px; text-align: right;">Price</th>
                            <th style="padding: 8px; text-align: right;">Total</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${itemsList}
                    </tbody>
                </table>
                
                <hr style="border: none; border-top: 1px solid #e0e0e0;">
                <div style="text-align: right;">
                    <p><strong>Subtotal:</strong> ₹${order.subtotal.toFixed(2)}</p>
                    ${order.savings > 0 ? `<p><strong>Savings:</strong> -₹${order.savings.toFixed(2)}</p>` : ''}
                    <p><strong>Shipping:</strong> ${order.shipping === 0 ? "Free" : `₹${order.shipping.toFixed(2)}`}</p>
                    <p><strong>GST included (18%):</strong> ₹${order.tax.toFixed(2)}</p>
                    <h3><strong>Total:</strong> ₹${order.total.toFixed(2)}</h3>
                </div>
                
                <hr style="border: none; border-top: 1px solid #e0e0e0;">
                <p><strong>Shipping Address:</strong></p>
                <p>
                    ${order.shippingAddress.fullName}<br>
                    ${order.shippingAddress.addressLine1}<br>
                    ${order.shippingAddress.addressLine2 ? `${order.shippingAddress.addressLine2}<br>` : ''}
                    ${order.shippingAddress.city}, ${order.shippingAddress.state} - ${order.shippingAddress.pincode}<br>
                    Phone: ${order.shippingAddress.phone}
                </p>
                
                <p><strong>Payment Method:</strong> ${order.paymentMethod === "cod" ? "Cash on Delivery" : "Online Payment"}</p>
                ${order.paymentMethod === "cod" ? "" : `<p><strong>Payment Status:</strong> ${paymentPending ? "Pending (our team will contact you)" : "Paid"}</p>`}
                <p><strong>Order Status:</strong> ${order.orderStatus}</p>
                
                <hr style="border: none; border-top: 1px solid #e0e0e0;">
                <p style="font-size: 12px; color: #888; text-align: center;">Glam Artistry - Thank you for shopping with us!</p>
            </div>
        `;

        await sendEmail(userEmail, `${paymentPending ? "Order Received" : "Order Confirmed"} - ${order.orderId}`, emailHtml);
        console.log(`Order confirmation email sent to ${userEmail}`);
    } catch (error) {
        console.error("Failed to send order confirmation email:", error);
    }
};

const sendOrderNotificationToAdmin = async (order) => {
    try {
        const paymentPending = order.paymentStatus !== "paid" && order.paymentMethod !== "cod";

        const itemsList = order.items.map(item => `
            <tr>
                <td style="padding: 8px; border-bottom: 1px solid #eee;">${item.productName} (${item.designName})</td>
                <td style="padding: 8px; border-bottom: 1px solid #eee; text-align: center;">${item.quantity}</td>
                <td style="padding: 8px; border-bottom: 1px solid #eee; text-align: right;">₹${(item.sellingPrice * item.quantity).toFixed(2)}</td>
            </tr>
        `).join('');

        const emailHtml = `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 10px;">
                <h2 style="color: #2b2664; text-align: center;">🛒 New Order Received</h2>
                <hr style="border: none; border-top: 1px solid #e0e0e0;">
                <p><strong>Order ID:</strong> ${order.orderId}</p>
                <p><strong>Customer:</strong> ${order.shippingAddress.fullName}</p>
                <p><strong>Phone:</strong> ${order.shippingAddress.phone}</p>
                ${order.customerEmail ? `<p><strong>Email:</strong> ${order.customerEmail}</p>` : ""}
                <p><strong>Order Date:</strong> ${new Date(order.orderDate).toLocaleString()}</p>
                ${paymentPending ? `<p style="background: #fff8e1; border-radius: 8px; padding: 12px 16px;"><strong>PAYMENT PENDING:</strong> please contact the customer to collect the payment. Mark the order as paid in the admin panel once it is received.</p>` : ""}
                
                <h3>Order Items:</h3>
                <table style="width: 100%; border-collapse: collapse;">
                    <thead>
                        <tr style="background: #f5f5f5;">
                            <th style="padding: 8px; text-align: left;">Product</th>
                            <th style="padding: 8px; text-align: center;">Qty</th>
                            <th style="padding: 8px; text-align: right;">Total</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${itemsList}
                    </tbody>
                </table>
                
                <hr style="border: none; border-top: 1px solid #e0e0e0;">
                <div style="text-align: right;">
                    <p><strong>Subtotal:</strong> ₹${order.subtotal.toFixed(2)}</p>
                    <p><strong>Shipping:</strong> ${order.shipping === 0 ? "Free" : `₹${order.shipping.toFixed(2)}`}</p>
                    <p><strong>GST included:</strong> ₹${order.tax.toFixed(2)}</p>
                    <h3><strong>Total:</strong> ₹${order.total.toFixed(2)}</h3>
                </div>
                
                <p><strong>Payment Method:</strong> ${order.paymentMethod === "cod" ? "Cash on Delivery" : "Online Payment"}</p>
                ${order.paymentMethod === "cod" ? "" : `<p><strong>Payment Status:</strong> ${paymentPending ? "PENDING" : "Paid"}</p>`}
                <hr style="border: none; border-top: 1px solid #e0e0e0;">
                <p style="font-size: 12px; color: #888; text-align: center;">Glam Artistry - Admin Notification</p>
            </div>
        `;

        await sendEmail(process.env.ADMIN_EMAIL, `New Order${paymentPending ? " (payment pending)" : ""} - ${order.orderId}`, emailHtml);
        console.log(`Admin notification sent for order ${order.orderId}`);
    } catch (error) {
        console.error("Failed to send admin notification:", error);
    }
};

// ─── STATUS UPDATE EMAIL ───
// For "delivered" → full detail email (items, totals, shipping address, payment method)
// For "confirmed" / "processing" / "shipped" → short email (orderId, status, total only)
const sendOrderStatusUpdateEmail = async (order, userEmail, userName, newStatus) => {
    try {
        // ─────────────────────────────────────────────────
        // DELIVERED — FULL DETAIL EMAIL
        // ─────────────────────────────────────────────────
        if (newStatus === "delivered") {
            const itemsList = order.items.map(item => `
                <tr>
                    <td style="padding: 8px; border-bottom: 1px solid #eee;">${item.productName} (${item.designName})</td>
                    <td style="padding: 8px; border-bottom: 1px solid #eee; text-align: center;">${item.quantity}</td>
                    <td style="padding: 8px; border-bottom: 1px solid #eee; text-align: right;">₹${item.sellingPrice.toFixed(2)}</td>
                    <td style="padding: 8px; border-bottom: 1px solid #eee; text-align: right;">₹${(item.sellingPrice * item.quantity).toFixed(2)}</td>
                </tr>
            `).join('');

            const emailHtml = `
                <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 10px;">
                    <h2 style="color: #2AB453; text-align: center;">Order Delivered</h2>
                    <hr style="border: none; border-top: 1px solid #e0e0e0;">
                    <p>Dear ${userName},</p>
                    <p>Great news — your order has been delivered. We hope you love it!</p>
                    <p><strong>Order ID:</strong> ${order.orderId}</p>
                    <p><strong>Order Date:</strong> ${new Date(order.orderDate).toLocaleDateString()}</p>
                    
                    <h3>Order Items:</h3>
                    <table style="width: 100%; border-collapse: collapse;">
                        <thead>
                            <tr style="background: #f5f5f5;">
                                <th style="padding: 8px; text-align: left;">Product</th>
                                <th style="padding: 8px; text-align: center;">Qty</th>
                                <th style="padding: 8px; text-align: right;">Price</th>
                                <th style="padding: 8px; text-align: right;">Total</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${itemsList}
                        </tbody>
                    </table>
                    
                    <hr style="border: none; border-top: 1px solid #e0e0e0;">
                    <div style="text-align: right;">
                        <p><strong>Subtotal:</strong> ₹${order.subtotal.toFixed(2)}</p>
                        ${order.savings > 0 ? `<p><strong>Savings:</strong> -₹${order.savings.toFixed(2)}</p>` : ''}
                        <p><strong>Shipping:</strong> ${order.shipping === 0 ? "Free" : `₹${order.shipping.toFixed(2)}`}</p>
                        <p><strong>GST included (18%):</strong> ₹${order.tax.toFixed(2)}</p>
                        <h3><strong>Total:</strong> ₹${order.total.toFixed(2)}</h3>
                    </div>
                    
                    <hr style="border: none; border-top: 1px solid #e0e0e0;">
                    <p><strong>Shipping Address:</strong></p>
                    <p>
                        ${order.shippingAddress.fullName}<br>
                        ${order.shippingAddress.addressLine1}<br>
                        ${order.shippingAddress.addressLine2 ? `${order.shippingAddress.addressLine2}<br>` : ''}
                        ${order.shippingAddress.city}, ${order.shippingAddress.state} - ${order.shippingAddress.pincode}<br>
                        Phone: ${order.shippingAddress.phone}
                    </p>
                    
                    <p><strong>Payment Method:</strong> ${order.paymentMethod === "cod" ? "Cash on Delivery" : "Online Payment"}</p>
                    <p><strong>Order Status:</strong> <span style="color: #2AB453; font-weight: bold; text-transform: uppercase;">DELIVERED</span></p>
                    
                    <hr style="border: none; border-top: 1px solid #e0e0e0;">
                    <p style="font-size: 12px; color: #888; text-align: center;">Glam Artistry - Thank you for shopping with us!</p>
                </div>
            `;

            await sendEmail(userEmail, `Order ${order.orderId} - Delivered`, emailHtml);
            console.log(`Delivered email sent to ${userEmail} for order ${order.orderId}`);
            return;
        }

        // ─────────────────────────────────────────────────
        // CONFIRMED / PROCESSING / SHIPPED — SHORT EMAIL
        // ─────────────────────────────────────────────────
        const statusMessages = {
            confirmed: "Your order has been confirmed and is being prepared.",
            processing: "Your order is being processed and packed.",
            shipped: "Your order has been shipped and is on the way.",
        };

        const message = statusMessages[newStatus] || `Your order status has been updated to ${newStatus}.`;

        // SHIPPED: add courier, AWB (tracking number) and tracking link when Shiprocket details exist
        let trackingHtml = "";
        const shipment = order.shipment;
        if (newStatus === "shipped" && shipment && shipment.awbCode) {
            const trackUrl = shipment.trackUrl || `https://shiprocket.co/tracking/${encodeURIComponent(shipment.awbCode)}`;
            trackingHtml = `
                <div style="background: #f5f5f5; border-radius: 8px; padding: 12px 16px; margin: 12px 0;">
                    ${shipment.courierName ? `<p style="margin: 4px 0;"><strong>Courier:</strong> ${shipment.courierName}</p>` : ""}
                    <p style="margin: 4px 0;"><strong>Tracking number (AWB):</strong> ${shipment.awbCode}</p>
                </div>
                <p style="text-align: center; margin: 16px 0;">
                    <a href="${trackUrl}" style="background: #2b2664; color: #ffffff; padding: 10px 22px; border-radius: 6px; text-decoration: none; font-weight: bold;">Track your order</a>
                </p>
            `;
        }

        const emailHtml = `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 10px;">
                <h2 style="color: #2b2664; text-align: center;">Order Status Update</h2>
                <hr style="border: none; border-top: 1px solid #e0e0e0;">
                <p>Dear ${userName},</p>
                <p>${message}</p>
                <p><strong>Order ID:</strong> ${order.orderId}</p>
                <p><strong>New Status:</strong> <span style="color: #2b2664; font-weight: bold; text-transform: uppercase;">${newStatus}</span></p>
                <p><strong>Total:</strong> ₹${order.total.toFixed(2)}</p>
                ${trackingHtml}
                <hr style="border: none; border-top: 1px solid #e0e0e0;">
                <p style="font-size: 12px; color: #888; text-align: center;">Glam Artistry - Thank you for shopping with us!</p>
            </div>
        `;

        await sendEmail(userEmail, `Order ${order.orderId} - Status Updated to ${newStatus}`, emailHtml);
        console.log(`Status update email sent to ${userEmail} for order ${order.orderId}`);
    } catch (error) {
        console.error("Failed to send status update email:", error);
    }
};

// ─── CANCELLATION EMAILS ───
const buildCancellationHtml = (order, title, intro) => {
    const itemsList = order.items.map(item => `
        <tr>
            <td style="padding: 8px; border-bottom: 1px solid #eee;">${item.productName} (${item.designName})</td>
            <td style="padding: 8px; border-bottom: 1px solid #eee; text-align: center;">${item.quantity}</td>
            <td style="padding: 8px; border-bottom: 1px solid #eee; text-align: right;">₹${(item.sellingPrice * item.quantity).toFixed(2)}</td>
        </tr>
    `).join('');

    return `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 10px;">
            <h2 style="color: #e53935; text-align: center;">${title}</h2>
            <hr style="border: none; border-top: 1px solid #e0e0e0;">
            ${intro}
            <p><strong>Order ID:</strong> ${order.orderId}</p>
            <p><strong>Order Date:</strong> ${new Date(order.orderDate).toLocaleDateString()}</p>
            <table style="width: 100%; border-collapse: collapse;">
                <thead>
                    <tr style="background: #f5f5f5;">
                        <th style="padding: 8px; text-align: left;">Product</th>
                        <th style="padding: 8px; text-align: center;">Qty</th>
                        <th style="padding: 8px; text-align: right;">Total</th>
                    </tr>
                </thead>
                <tbody>${itemsList}</tbody>
            </table>
            <h3 style="text-align: right;">Order Total: ₹${order.total.toFixed(2)}</h3>
            <hr style="border: none; border-top: 1px solid #e0e0e0;">
            <p style="font-size: 12px; color: #888; text-align: center;">Glam Artistry</p>
        </div>
    `;
};

const sendOrderCancelledToUser = async (order, userEmail, userName, cancelledBy) => {
    try {
        const reason = cancelledBy === "user"
            ? "Your order has been cancelled as you requested."
            : "Your order has been cancelled by our team. Please contact us if you have any questions.";

        const html = buildCancellationHtml(order, "Order Cancelled", `<p>Dear ${userName},</p><p>${reason}</p>`);

        await sendEmail(userEmail, `Order Cancelled - ${order.orderId}`, html);
        console.log(`Cancellation email sent to ${userEmail} for order ${order.orderId}`);
    } catch (error) {
        console.error("Failed to send cancellation email to user:", error);
    }
};

const sendOrderCancelledToAdmin = async (order) => {
    try {
        const intro = `
            <p>A customer has cancelled this order. Please do not pack or ship it.</p>
            <p><strong>Customer:</strong> ${order.shippingAddress.fullName}<br>
            <strong>Phone:</strong> ${order.shippingAddress.phone}</p>
        `;

        const html = buildCancellationHtml(order, "Order Cancelled by Customer", intro);

        await sendEmail(process.env.ADMIN_EMAIL, `Order Cancelled - ${order.orderId}`, html);
        console.log(`Admin cancellation alert sent for order ${order.orderId}`);
    } catch (error) {
        console.error("Failed to send cancellation alert to admin:", error);
    }
};

module.exports = {
    sendOrderConfirmationToUser,
    sendOrderNotificationToAdmin,
    sendOrderStatusUpdateEmail,
    sendOrderCancelledToUser,
    sendOrderCancelledToAdmin,
};
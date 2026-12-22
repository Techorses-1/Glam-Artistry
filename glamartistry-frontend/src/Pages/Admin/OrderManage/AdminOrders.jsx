import React, { useState, useEffect, useRef } from "react";
import { toast, ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import {
    FiSearch,
    FiFilter,
    FiEye,
    FiX,
    FiCheck,
    FiPackage,
    FiDollarSign,
    FiClock,
    FiDownload,
    FiChevronLeft,
    FiChevronRight,
    FiAlertTriangle,
} from "react-icons/fi";
import ShippingPanel from "./ShippingPanel";
import ConfirmDialog from "./ConfirmDialog";
import "./AdminOrders.scss";

const API_URL = import.meta.env.VITE_API_URL;

// order of the normal status flow (an order can only move forward)
const STATUS_RANK = { pending: 0, confirmed: 1, processing: 2, shipped: 3, delivered: 4 };

const manualStatuses = [
    { value: "pending", label: "Pending" },
    { value: "confirmed", label: "Confirmed" },
    { value: "processing", label: "Processing" },
    { value: "shipped", label: "Shipped" },
    { value: "delivered", label: "Delivered" },
];

const AdminOrders = () => {
    const [orders, setOrders] = useState([]);
    const [loading, setLoading] = useState(false);
    const [searchTerm, setSearchTerm] = useState("");
    const [statusFilter, setStatusFilter] = useState("all");
    const [stockOnly, setStockOnly] = useState(false); // cancelled tab: only returned parcels waiting for a stock check
    const [currentPage, setCurrentPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);
    const [selectedOrder, setSelectedOrder] = useState(null);
    const [showDetailModal, setShowDetailModal] = useState(false);
    const [updatingStatus, setUpdatingStatus] = useState(false);
    const [confirmDialog, setConfirmDialog] = useState(null);
    const [paidNote, setPaidNote] = useState(""); // optional note typed in the "Mark as paid" pop-up
    const paidNoteRef = useRef(""); // always holds the latest note (the pop-up button reads it)
    const [shippingConfig, setShippingConfig] = useState(null);
    const [configError, setConfigError] = useState("");
    const [stats, setStats] = useState({
        totalOrders: 0,
        totalRevenue: 0,
        pendingOrders: 0,
        deliveredOrders: 0,
    });

    const statusOptions = [
        { value: "all", label: "All Orders", color: "" },
        { value: "pending", label: "Pending", color: "pending" },
        { value: "confirmed", label: "Confirmed", color: "confirmed" },
        { value: "processing", label: "Processing", color: "processing" },
        { value: "shipped", label: "Shipped", color: "shipped" },
        { value: "delivered", label: "Delivered", color: "delivered" },
        { value: "cancelled", label: "Cancelled", color: "cancelled" },
    ];

    const isCancelledView = statusFilter === "cancelled";

    // Fetch orders
    const fetchOrders = async () => {
        setLoading(true);
        try {
            // Cancelled orders are stored separately and have their own API
            const endpoint = isCancelledView ? "cancelled" : "all";
            const params = new URLSearchParams({ page: currentPage, limit: 10 });
            if (statusFilter !== "all" && !isCancelledView) {
                params.set("status", statusFilter);
            }
            if (isCancelledView && stockOnly) {
                params.set("stockToBeChecked", "true");
            }
            if (searchTerm) {
                params.set("search", searchTerm);
            }

            const response = await fetch(`${API_URL}/orders/admin/${endpoint}?${params}`, { credentials: "include" });
            const data = await response.json();

            if (data.success) {
                setOrders(data.data);
                setTotalPages(data.pagination.totalPages);
            } else {
                toast.error(data.message || "Failed to fetch orders");
            }
        } catch (error) {
            toast.error("Failed to load orders");
        } finally {
            setLoading(false);
        }
    };

    // Fetch statistics
    const fetchStats = async () => {
        try {
            const response = await fetch(`${API_URL}/orders/admin/stats`, { credentials: "include" });
            const data = await response.json();

            if (data.success) {
                const statsData = data.data;
                setStats({
                    totalOrders: statsData.totalOrders || 0,
                    totalRevenue: statsData.totalRevenue || 0,
                    pendingOrders: statsData.byStatus?.find((s) => s._id === "pending")?.count || 0,
                    deliveredOrders: statsData.byStatus?.find((s) => s._id === "delivered")?.count || 0,
                });
            }
        } catch (error) {
            console.error("Failed to fetch stats:", error);
        }
    };

    // Shiprocket settings (sandbox or live, pickup location). Loaded once.
    const fetchShippingConfig = async () => {
        try {
            const response = await fetch(`${API_URL}/admin/shipping/config`, { credentials: "include" });
            const data = await response.json();
            if (data.success) {
                setShippingConfig(data.data);
                setConfigError("");
            } else {
                setConfigError(data.message || "Could not load Shiprocket settings");
            }
        } catch (error) {
            setConfigError("Could not load Shiprocket settings");
        }
    };

    useEffect(() => {
        fetchOrders();
        fetchStats();
    }, [currentPage, statusFilter, searchTerm, stockOnly]);

    useEffect(() => {
        fetchShippingConfig();
    }, []);

    // Reload ONE order (after a shipping action) and refresh the row and the open pop-up.
    // If the order is no longer active (cancelled and archived), the pop-up is closed.
    const reloadOrder = async (orderId) => {
        try {
            const params = new URLSearchParams({ search: orderId, limit: 5 });
            const response = await fetch(`${API_URL}/orders/admin/all?${params}`, { credentials: "include" });
            const data = await response.json();
            const fresh = data.success ? data.data.find((o) => o.orderId === orderId) : null;

            if (fresh) {
                setOrders((prev) => prev.map((o) => (o._id === fresh._id ? fresh : o)));
                setSelectedOrder((prev) => (prev && prev._id === fresh._id ? fresh : prev));
            } else if (data.success) {
                setShowDetailModal(false);
                setSelectedOrder(null);
                fetchOrders();
            }
            fetchStats();
        } catch (error) {
            console.error("Failed to reload order:", error);
        }
    };

    // Update order status
    const handleUpdateStatus = async (orderId, newStatus) => {
        setUpdatingStatus(true);
        try {
            const response = await fetch(`${API_URL}/orders/admin/update/${orderId}`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                credentials: "include",
                body: JSON.stringify({ orderStatus: newStatus }),
            });
            const data = await response.json();

            if (data.success) {
                toast.success(`Order status updated to ${newStatus}`);
                fetchOrders();
                fetchStats();
                if (selectedOrder && selectedOrder.orderId === orderId) {
                    // Keep the customer name and email already loaded
                    setSelectedOrder({ ...data.data, userId: selectedOrder.userId });
                }
            } else {
                toast.error(data.message || "Failed to update status");
            }
        } catch (error) {
            toast.error("Failed to update order status");
        } finally {
            setUpdatingStatus(false);
        }
    };

    // Cancel order - open confirmation pop-up
    const handleCancelOrder = (orderId) => {
        setConfirmDialog({
            title: "Cancel Order",
            message: "Are you sure you want to cancel this order?",
            warning: "This action cannot be undone. The stock will be restored.",
            confirmText: "Yes, Cancel Order",
            onConfirm: () => confirmCancelOrder(orderId),
        });
    };

    // Confirm cancel order
    const confirmCancelOrder = async (orderId) => {
        setConfirmDialog(null);
        setUpdatingStatus(true);
        try {
            const response = await fetch(`${API_URL}/orders/admin/cancel/${orderId}`, {
                method: "PUT",
                credentials: "include",
            });
            const data = await response.json();

            if (data.success) {
                toast.success("Order cancelled successfully");
                setShowDetailModal(false);
                setSelectedOrder(null);
                fetchOrders();
                fetchStats();
            } else {
                toast.error(data.message || "Failed to cancel order");
            }
        } catch (error) {
            toast.error("Failed to cancel order");
        } finally {
            setUpdatingStatus(false);
        }
    };

    // Returned parcel: the admin checked the items and added the stock back by hand
    const handleStockChecked = (orderId) => {
        setConfirmDialog({
            title: "Stock checked",
            message: "Have you checked the returned items and added the stock back in Inventory?",
            warning: "The stock is NOT added automatically. Only confirm after you have done it.",
            confirmText: "Yes, mark as checked",
            onConfirm: () => confirmStockChecked(orderId),
        });
    };

    const confirmStockChecked = async (orderId) => {
        setConfirmDialog(null);
        setUpdatingStatus(true);
        try {
            const response = await fetch(`${API_URL}/orders/admin/cancelled/${orderId}/stock-checked`, {
                method: "PUT",
                credentials: "include",
            });
            const data = await response.json();

            if (data.success) {
                toast.success("Marked as checked");
                setSelectedOrder((prev) => (prev && prev.orderId === orderId ? { ...prev, stockToBeChecked: false } : prev));
                fetchOrders();
            } else {
                toast.error(data.message || "Failed to update");
            }
        } catch (error) {
            toast.error("Failed to update");
        } finally {
            setUpdatingStatus(false);
        }
    };

    // Payment (temporary flow until online payment is live): the team contacts the customer, gets the payment,
    // then the admin marks the order paid. Only after that the order can be confirmed and shipped.
    const canMarkPaid = (order) =>
        order.paymentMethod !== "cod" && order.paymentStatus !== "paid" && order.orderStatus !== "cancelled";

    // "Undo paid" is only possible before shipping starts (the server checks this too)
    const canUndoPaid = (order) =>
        order.paymentMethod !== "cod" &&
        order.paymentStatus === "paid" &&
        ["pending", "confirmed"].includes(order.orderStatus) &&
        !isInShiprocket(order);

    const handleMarkPaid = (order) => {
        paidNoteRef.current = "";
        setPaidNote("");
        setConfirmDialog({
            kind: "markPaid",
            title: "Mark as Paid",
            message: `Have you received the payment for order ${order.orderId} (${formatPrice(order.total)})?`,
            warning: "After this the order can be confirmed and shipped.",
            confirmText: "Yes, mark as paid",
            onConfirm: () => confirmMarkPaid(order.orderId),
        });
    };

    const confirmMarkPaid = async (orderId) => {
        const note = paidNoteRef.current.trim();
        setConfirmDialog(null);
        setUpdatingStatus(true);
        try {
            const response = await fetch(`${API_URL}/orders/admin/mark-paid/${orderId}`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                credentials: "include",
                body: JSON.stringify({ note }),
            });
            const data = await response.json();

            if (data.success) {
                toast.success("Order marked as paid");
                setSelectedOrder((prev) => (prev && prev.orderId === orderId ? { ...data.data, userId: prev.userId } : prev));
                fetchOrders();
                fetchStats();
            } else {
                toast.error(data.message || "Failed to mark as paid");
            }
        } catch (error) {
            toast.error("Failed to mark as paid");
        } finally {
            setUpdatingStatus(false);
        }
    };

    const handleMarkUnpaid = (order) => {
        setConfirmDialog({
            title: "Undo payment",
            message: `Set order ${order.orderId} back to payment pending?`,
            warning: "The order also goes back to Pending status. This is possible only before shipping starts.",
            confirmText: "Yes, set back to pending",
            onConfirm: () => confirmMarkUnpaid(order.orderId),
        });
    };

    const confirmMarkUnpaid = async (orderId) => {
        setConfirmDialog(null);
        setUpdatingStatus(true);
        try {
            const response = await fetch(`${API_URL}/orders/admin/mark-unpaid/${orderId}`, {
                method: "PUT",
                credentials: "include",
            });
            const data = await response.json();

            if (data.success) {
                toast.success("Order set back to payment pending");
                setSelectedOrder((prev) => (prev && prev.orderId === orderId ? { ...data.data, userId: prev.userId } : prev));
                fetchOrders();
                fetchStats();
            } else {
                toast.error(data.message || "Failed to undo payment");
            }
        } catch (error) {
            toast.error("Failed to undo payment");
        } finally {
            setUpdatingStatus(false);
        }
    };

    // View order details
    const handleViewOrder = async (order) => {
        setSelectedOrder(order);
        setShowDetailModal(true);
    };

    // Format date
    const formatDate = (dateString) => {
        return new Date(dateString).toLocaleDateString("en-IN", {
            day: "2-digit",
            month: "short",
            year: "numeric",
        });
    };

    const formatDateTime = (dateString) => {
        if (!dateString) return "-";
        return new Date(dateString).toLocaleString("en-IN", {
            day: "2-digit",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
        });
    };

    // Format price
    const formatPrice = (price) => `₹${price?.toFixed(2) || "0.00"}`;

    // Get status badge class
    const getStatusBadge = (status) => {
        const classes = {
            pending: "ao__status--pending",
            confirmed: "ao__status--confirmed",
            processing: "ao__status--processing",
            shipped: "ao__status--shipped",
            delivered: "ao__status--delivered",
            cancelled: "ao__status--cancelled",
        };
        return classes[status] || "ao__status--pending";
    };

    // Get status label
    const getStatusLabel = (status) => {
        return status.charAt(0).toUpperCase() + status.slice(1);
    };

    const customerEmailOf = (order) => order.customerEmail || order.userId?.email || "";

    const isInShiprocket = (order) => Boolean(order.shipment?.shiprocketOrderId);

    // GST is included in the price for new orders. Old orders had tax added on top.
    const isTaxIncluded = (order) =>
        Math.abs((order.total || 0) - ((order.subtotal || 0) + (order.shipping || 0))) < 0.01;

    const paymentMethodLabel = (order) => (order.paymentMethod === "cod" ? "COD" : "Online");

    // Check if cancel button should be shown (not delivered, not cancelled, not shipped, not yet in Shiprocket)
    const canShowCancelButton = (order) => {
        return !["delivered", "cancelled", "shipped"].includes(order.orderStatus) && !isInShiprocket(order);
    };

    // Manual status select: not for delivered / cancelled orders, and not once Shiprocket manages the order
    const canShowStatusSelect = (order) => {
        return !["delivered", "cancelled"].includes(order.orderStatus) && !isInShiprocket(order);
    };

    // Status can only go forward; an unpaid online order cannot move past pending
    const renderStatusOptions = (order) => {
        const currentRank = STATUS_RANK[order.orderStatus] ?? 0;
        const unpaidOnline = order.paymentMethod === "online" && order.paymentStatus !== "paid";

        return manualStatuses.map((s) => (
            <option
                key={s.value}
                value={s.value}
                disabled={
                    STATUS_RANK[s.value] < currentRank ||
                    (unpaidOnline && s.value !== "pending" && s.value !== order.orderStatus)
                }
            >
                {s.label}
            </option>
        ));
    };

    const renderShipmentSummary = (order) => {
        const shipment = order.shipment || {};
        if (!shipment.awbCode) return null;
        return (
            <small className="ao__shipment-mini">
                {shipment.courierName ? `${shipment.courierName} | ` : ""}AWB {shipment.awbCode}
                {shipment.statusLabel ? ` | ${shipment.statusLabel}` : ""}
            </small>
        );
    };

    return (
        <div className="ao">
            <ToastContainer position="top-right" autoClose={3000} />

            <div className="ao__header">
                <h1>Order Management</h1>
            </div>

            {/* Shiprocket test / problem banners */}
            {shippingConfig?.sandbox && (
                <div className="ao__test-banner">
                    <FiAlertTriangle /> TEST MODE: Shiprocket sandbox is active. Shipments created now are not real.
                </div>
            )}
            {configError && (
                <div className="ao__config-warning">
                    <FiAlertTriangle /> {configError}
                </div>
            )}

            {/* Statistics Cards */}
            <div className="ao__stats-grid">
                <div className="ao__stat-card">
                    <div className="ao__stat-icon ao__stat-icon--total">
                        <FiPackage />
                    </div>
                    <div className="ao__stat-info">
                        <h3>{stats.totalOrders}</h3>
                        <p>Total Orders</p>
                    </div>
                </div>
                <div className="ao__stat-card">
                    <div className="ao__stat-icon ao__stat-icon--revenue">
                        <FiDollarSign />
                    </div>
                    <div className="ao__stat-info">
                        <h3>{formatPrice(stats.totalRevenue)}</h3>
                        <p>Total Revenue</p>
                    </div>
                </div>
                <div className="ao__stat-card">
                    <div className="ao__stat-icon ao__stat-icon--pending">
                        <FiClock />
                    </div>
                    <div className="ao__stat-info">
                        <h3>{stats.pendingOrders}</h3>
                        <p>Pending Orders</p>
                    </div>
                </div>
                <div className="ao__stat-card">
                    <div className="ao__stat-icon ao__stat-icon--delivered">
                        <FiCheck />
                    </div>
                    <div className="ao__stat-info">
                        <h3>{stats.deliveredOrders}</h3>
                        <p>Delivered Orders</p>
                    </div>
                </div>
            </div>

            {/* Filters */}
            <div className="ao__filters">
                <div className="ao__search-box">
                    <FiSearch />
                    <input
                        type="text"
                        placeholder="Search by Order ID or Customer..."
                        value={searchTerm}
                        onChange={(e) => {
                            setSearchTerm(e.target.value);
                            setCurrentPage(1);
                        }}
                    />
                </div>
                <div className="ao__filter-box">
                    <FiFilter />
                    <select
                        value={statusFilter}
                        onChange={(e) => {
                            setStatusFilter(e.target.value);
                            setStockOnly(false);
                            setCurrentPage(1);
                        }}
                    >
                        {statusOptions.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                                {opt.label}
                            </option>
                        ))}
                    </select>
                </div>
                {isCancelledView && (
                    <label className="ao__stock-filter">
                        <input
                            type="checkbox"
                            checked={stockOnly}
                            onChange={(e) => {
                                setStockOnly(e.target.checked);
                                setCurrentPage(1);
                            }}
                        />
                        Returned parcels waiting for stock check
                    </label>
                )}
                <button className="ao__export-btn" onClick={() => toast.info("Export feature coming soon")}>
                    <FiDownload /> Export
                </button>
            </div>

            {/* Orders Table */}
            <div className="ao__table-wrapper">
                {loading ? (
                    <div className="ao__loading">
                        <div className="ao__spinner"></div>
                        <p>Loading orders...</p>
                    </div>
                ) : orders.length === 0 ? (
                    <div className="ao__empty">
                        <FiPackage />
                        <p>No orders found</p>
                    </div>
                ) : (
                    <div className="ao__table-responsive">
                        <table className="ao__table">
                            <thead>
                                <tr>
                                    <th>Order ID</th>
                                    <th>Date</th>
                                    <th>Customer</th>
                                    <th>Items</th>
                                    <th>Total</th>
                                    <th>Payment</th>
                                    <th>Status</th>
                                    {isCancelledView && <th>Stock check</th>}
                                    <th>Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {orders.map((order) => (
                                    <tr key={order._id}>
                                        <td className="ao__order-id">{order.orderId}</td>
                                        <td className="ao__order-date">{formatDate(order.orderDate)}</td>
                                        <td>
                                            <div className="ao__customer-info">
                                                <strong>{order.shippingAddress?.fullName}</strong>
                                                <small>{customerEmailOf(order)}</small>
                                            </div>
                                        </td>
                                        <td className="ao__order-item">{order.items?.length || 0} items</td>
                                        <td className="ao__total-price">{formatPrice(order.total)}</td>
                                        <td className="ao__order-payment">
                                            {paymentMethodLabel(order)}
                                            <small className={`ao__pay-status ao__pay-status--${order.paymentStatus}`}>
                                                {order.paymentStatus === "pending" && order.paymentMethod !== "cod" ? "payment pending" : order.paymentStatus}
                                            </small>
                                            {order.testPayment && <small className="ao__test-badge">TEST PAYMENT</small>}
                                        </td>
                                        <td>
                                            <span className={`ao__status-badge ${getStatusBadge(order.orderStatus)}`}>
                                                {getStatusLabel(order.orderStatus)}
                                            </span>
                                            {renderShipmentSummary(order)}
                                        </td>
                                        {isCancelledView && (
                                            <td>
                                                {order.stockToBeChecked ? (
                                                    <span className="ao__stock-badge ao__stock-badge--check">Check stock</span>
                                                ) : (
                                                    <span className="ao__stock-badge">-</span>
                                                )}
                                            </td>
                                        )}
                                        <td>
                                            <div className="ao__action-buttons">
                                                <button
                                                    className="ao__view-btn"
                                                    onClick={() => handleViewOrder(order)}
                                                    title="View Details"
                                                >
                                                    <FiEye />
                                                </button>
                                                {canMarkPaid(order) && !isCancelledView && (
                                                    <button
                                                        className="ao__markpaid-btn"
                                                        onClick={() => handleMarkPaid(order)}
                                                        disabled={updatingStatus}
                                                    >
                                                        Mark paid
                                                    </button>
                                                )}
                                                {/* Status Select - only for orders that are not delivered, cancelled or managed by Shiprocket */}
                                                {canShowStatusSelect(order) && (
                                                    <select
                                                        className="ao__status-select"
                                                        value={order.orderStatus}
                                                        onChange={(e) => handleUpdateStatus(order.orderId, e.target.value)}
                                                        disabled={updatingStatus}
                                                    >
                                                        {renderStatusOptions(order)}
                                                    </select>
                                                )}
                                                {!isCancelledView && isInShiprocket(order) && order.orderStatus !== "delivered" && (
                                                    <span className="ao__managed-note">Managed by Shiprocket</span>
                                                )}
                                                {isCancelledView && order.stockToBeChecked && (
                                                    <button
                                                        className="ao__stock-btn"
                                                        onClick={() => handleStockChecked(order.orderId)}
                                                        disabled={updatingStatus}
                                                    >
                                                        Mark stock checked
                                                    </button>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
                <div className="ao__pagination">
                    <button
                        className="ao__page-btn"
                        disabled={currentPage === 1}
                        onClick={() => setCurrentPage((prev) => prev - 1)}
                    >
                        <FiChevronLeft /> Previous
                    </button>
                    <span className="ao__page-info">
                        Page {currentPage} of {totalPages}
                    </span>
                    <button
                        className="ao__page-btn"
                        disabled={currentPage === totalPages}
                        onClick={() => setCurrentPage((prev) => prev + 1)}
                    >
                        Next <FiChevronRight />
                    </button>
                </div>
            )}

            {/* Order Details Modal */}
            {showDetailModal && selectedOrder && (
                <div className="ao__overlay" onClick={() => setShowDetailModal(false)}>
                    <div className="ao__modal" onClick={(e) => e.stopPropagation()}>
                        <div className="ao__modal-header">
                            <h2>Order Details</h2>
                            <button className="ao__close-btn" onClick={() => setShowDetailModal(false)}>
                                <FiX />
                            </button>
                        </div>

                        <div className="ao__modal-body">
                            {/* Order Info */}
                            <div className="ao__info-section">
                                <h3>Order Information</h3>
                                <div className="ao__info-grid">
                                    <div className="ao__info-item">
                                        <span className="ao__info-label">Order ID:</span>
                                        <span className="ao__info-value">{selectedOrder.orderId}</span>
                                    </div>
                                    <div className="ao__info-item">
                                        <span className="ao__info-label">Order Date:</span>
                                        <span className="ao__info-value">{formatDate(selectedOrder.orderDate)}</span>
                                    </div>
                                    <div className="ao__info-item">
                                        <span className="ao__info-label">Status:</span>
                                        <span className={`ao__status-badge ${getStatusBadge(selectedOrder.orderStatus)}`}>
                                            {getStatusLabel(selectedOrder.orderStatus)}
                                        </span>
                                    </div>
                                    <div className="ao__info-item">
                                        <span className="ao__info-label">Payment Method:</span>
                                        <span className="ao__info-value">
                                            {selectedOrder.paymentMethod === "cod" ? "Cash on Delivery (old order)" : "Online Payment"}
                                        </span>
                                    </div>
                                    <div className="ao__info-item">
                                        <span className="ao__info-label">Payment Status:</span>
                                        <span className="ao__info-value">
                                            {selectedOrder.paymentStatus}
                                            {selectedOrder.testPayment && <span className="ao__test-badge"> TEST PAYMENT (no real money)</span>}
                                        </span>
                                    </div>
                                    {selectedOrder.paymentStatus === "paid" && selectedOrder.paidMarkedAt && (
                                        <div className="ao__info-item">
                                            <span className="ao__info-label">Marked paid:</span>
                                            <span className="ao__info-value">
                                                {formatDateTime(selectedOrder.paidMarkedAt)}
                                                {selectedOrder.paidMarkedBy ? ` by ${selectedOrder.paidMarkedBy}` : ""}
                                            </span>
                                        </div>
                                    )}
                                    {selectedOrder.paymentNote && (
                                        <div className="ao__info-item">
                                            <span className="ao__info-label">Payment note:</span>
                                            <span className="ao__info-value">{selectedOrder.paymentNote}</span>
                                        </div>
                                    )}
                                </div>

                                {/* Payment pending: the team has to contact the customer */}
                                {canMarkPaid(selectedOrder) && selectedOrder.orderStatus !== "cancelled" && (
                                    <div className="ao__payment-alert">
                                        <p>
                                            <FiAlertTriangle /> Payment pending. Contact the customer
                                            ({selectedOrder.shippingAddress?.phone}
                                            {customerEmailOf(selectedOrder) ? `, ${customerEmailOf(selectedOrder)}` : ""}) to collect the
                                            payment, then mark the order as paid. It cannot be confirmed or shipped before that.
                                        </p>
                                        <button
                                            className="ao__markpaid-btn"
                                            onClick={() => handleMarkPaid(selectedOrder)}
                                            disabled={updatingStatus}
                                        >
                                            Mark as Paid
                                        </button>
                                    </div>
                                )}
                                {canUndoPaid(selectedOrder) && (
                                    <button
                                        className="ao__undopaid-btn"
                                        onClick={() => handleMarkUnpaid(selectedOrder)}
                                        disabled={updatingStatus}
                                    >
                                        Undo paid
                                    </button>
                                )}
                            </div>

                            {/* Cancellation details (cancelled archive only) */}
                            {selectedOrder.orderStatus === "cancelled" && (
                                <div className="ao__info-section ao__cancel-info">
                                    <h3>Cancellation</h3>
                                    <div className="ao__info-grid">
                                        <div className="ao__info-item">
                                            <span className="ao__info-label">Cancelled on:</span>
                                            <span className="ao__info-value">{formatDateTime(selectedOrder.cancelledAt)}</span>
                                        </div>
                                        <div className="ao__info-item">
                                            <span className="ao__info-label">Cancelled by:</span>
                                            <span className="ao__info-value">{selectedOrder.cancelledBy || "-"}</span>
                                        </div>
                                        <div className="ao__info-item">
                                            <span className="ao__info-label">Reason:</span>
                                            <span className="ao__info-value">{selectedOrder.cancelReason || "-"}</span>
                                        </div>
                                        {selectedOrder.shipment?.awbCode && (
                                            <div className="ao__info-item">
                                                <span className="ao__info-label">Shipment:</span>
                                                <span className="ao__info-value">
                                                    {selectedOrder.shipment.courierName || "Courier"} | AWB {selectedOrder.shipment.awbCode}
                                                    {selectedOrder.shipment.statusLabel ? ` | ${selectedOrder.shipment.statusLabel}` : ""}
                                                </span>
                                            </div>
                                        )}
                                    </div>
                                    {selectedOrder.stockToBeChecked && (
                                        <div className="ao__stock-notice">
                                            <p>
                                                <FiAlertTriangle /> This parcel came back. Check the items and add the stock back in
                                                Inventory yourself, then mark it as checked.
                                            </p>
                                            <button
                                                className="ao__stock-btn"
                                                onClick={() => handleStockChecked(selectedOrder.orderId)}
                                                disabled={updatingStatus}
                                            >
                                                Mark stock checked
                                            </button>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Customer Info */}
                            <div className="ao__info-section">
                                <h3>Customer Information</h3>
                                <div className="ao__info-grid">
                                    <div className="ao__info-item">
                                        <span className="ao__info-label">Name:</span>
                                        <span className="ao__info-value">{selectedOrder.shippingAddress?.fullName}</span>
                                    </div>
                                    <div className="ao__info-item">
                                        <span className="ao__info-label">Phone:</span>
                                        <span className="ao__info-value">{selectedOrder.shippingAddress?.phone}</span>
                                    </div>
                                    <div className="ao__info-item">
                                        <span className="ao__info-label">Email:</span>
                                        <span className="ao__info-value">{customerEmailOf(selectedOrder)}</span>
                                    </div>
                                </div>
                            </div>

                            {/* Shipping Address */}
                            <div className="ao__info-section">
                                <h3>Shipping Address</h3>
                                <div className="ao__address-box">
                                    <p>{selectedOrder.shippingAddress?.fullName}</p>
                                    <p>{selectedOrder.shippingAddress?.addressLine1}</p>
                                    {selectedOrder.shippingAddress?.addressLine2 && <p>{selectedOrder.shippingAddress?.addressLine2}</p>}
                                    <p>{selectedOrder.shippingAddress?.city}, {selectedOrder.shippingAddress?.state} - {selectedOrder.shippingAddress?.pincode}</p>
                                    <p>Phone: {selectedOrder.shippingAddress?.phone}</p>
                                    {selectedOrder.shippingAddress?.landmark && <p>Landmark: {selectedOrder.shippingAddress?.landmark}</p>}
                                </div>
                            </div>

                            {/* Shipping (Shiprocket): active orders only. key = reset the panel when another order is opened */}
                            {selectedOrder.orderStatus !== "cancelled" && (
                                <ShippingPanel
                                    key={selectedOrder._id}
                                    order={selectedOrder}
                                    config={shippingConfig}
                                    configError={configError}
                                    onReload={() => reloadOrder(selectedOrder.orderId)}
                                />
                            )}

                            {/* Order Items */}
                            <div className="ao__info-section">
                                <h3>Order Items</h3>
                                <div className="ao__items-table-wrapper">
                                    <table className="ao__items-table">
                                        <thead>
                                            <tr>
                                                <th>Product</th>
                                                <th>Design</th>
                                                <th>SKU</th>
                                                <th>Qty</th>
                                                <th>Price</th>
                                                <th>Total</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {selectedOrder.items?.map((item, idx) => (
                                                <tr key={idx}>
                                                    <td>
                                                        <div className="ao__product-info">
                                                            <img src={item.thumbnail} alt={item.productName} />
                                                            <span>{item.productName}</span>
                                                        </div>
                                                    </td>
                                                    <td>{item.designName}</td>
                                                    <td>{item.sku || <span className="ao__sku-missing">No SKU</span>}</td>
                                                    <td>{item.quantity}</td>
                                                    <td>{formatPrice(item.sellingPrice)}</td>
                                                    <td>{formatPrice(item.sellingPrice * item.quantity)}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>

                            {/* Price Summary */}
                            <div className="ao__info-section">
                                <h3>Price Summary</h3>
                                <div className="ao__price-summary">
                                    <div className="ao__summary-row">
                                        <span>Subtotal</span>
                                        <span>{formatPrice(selectedOrder.subtotal)}</span>
                                    </div>
                                    {selectedOrder.savings > 0 && (
                                        <div className="ao__summary-row ao__summary-row--savings">
                                            <span>Savings</span>
                                            <span>- {formatPrice(selectedOrder.savings)}</span>
                                        </div>
                                    )}
                                    <div className="ao__summary-row">
                                        <span>Shipping</span>
                                        <span>{selectedOrder.shipping === 0 ? "Free" : formatPrice(selectedOrder.shipping)}</span>
                                    </div>
                                    <div className="ao__summary-row">
                                        <span>{isTaxIncluded(selectedOrder) ? "GST (included in price)" : "Tax"}</span>
                                        <span>{formatPrice(selectedOrder.tax)}</span>
                                    </div>
                                    <div className="ao__summary-divider"></div>
                                    <div className="ao__summary-row ao__summary-row--total">
                                        <span>Total</span>
                                        <span>{formatPrice(selectedOrder.total)}</span>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="ao__modal-footer">
                            {/* Status Update Select - only for orders that are not delivered, cancelled or managed by Shiprocket */}
                            {canShowStatusSelect(selectedOrder) && (
                                <select
                                    className="ao__status-update-select"
                                    value={selectedOrder.orderStatus}
                                    onChange={(e) => handleUpdateStatus(selectedOrder.orderId, e.target.value)}
                                    disabled={updatingStatus}
                                >
                                    {renderStatusOptions(selectedOrder)}
                                </select>
                            )}
                            {isInShiprocket(selectedOrder) && selectedOrder.orderStatus !== "cancelled" && (
                                <span className="ao__managed-note">Status is updated by Shiprocket</span>
                            )}
                            {/* Cancel Order Button - not for shipped, delivered, cancelled or orders already in Shiprocket
                                (use Cancel Shipment in the Shipping section for those) */}
                            {canShowCancelButton(selectedOrder) && (
                                <button
                                    className="ao__cancel-order-btn"
                                    onClick={() => handleCancelOrder(selectedOrder.orderId)}
                                    disabled={updatingStatus}
                                >
                                    Cancel Order
                                </button>
                            )}
                            <button className="ao__close-modal-btn" onClick={() => setShowDetailModal(false)}>
                                Close
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Custom confirmation pop-up (cancel order, stock checked) */}
            <ConfirmDialog dialog={confirmDialog} onClose={() => setConfirmDialog(null)} busy={updatingStatus}>
                {confirmDialog?.kind === "markPaid" && (
                    <label className="ao__note-field">
                        <span>Payment note (optional)</span>
                        <input
                            type="text"
                            maxLength={200}
                            placeholder="e.g. UPI ref 123456 / bank transfer"
                            value={paidNote}
                            onChange={(e) => {
                                paidNoteRef.current = e.target.value;
                                setPaidNote(e.target.value);
                            }}
                        />
                    </label>
                )}
            </ConfirmDialog>
        </div>
    );
};

export default AdminOrders;
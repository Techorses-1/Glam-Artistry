/**
 * Shipping (Shiprocket) section shown inside the order details pop-up.
 * Place next to AdminOrders.jsx.  Only used for ACTIVE orders (not the cancelled archive).
 *
 * Props
 *   order        the order (with its shipment block)
 *   config       result of GET /admin/shipping/config  (null while loading)
 *   configError  text if the config call failed
 *   onReload     async function: reloads this order in the page after something changed
 *
 * Calls (all under  VITE_API_URL/admin/shipping):
 *   POST /rates/:id  POST /ship/:id  POST /pickup/:id  POST /documents/:id  GET /track/:id  POST /cancel/:id
 */
import React, { useRef, useState } from "react";
import { toast } from "react-toastify";
import { FiTruck, FiExternalLink, FiRefreshCw, FiFileText, FiXCircle, FiPhoneCall, FiAlertTriangle } from "react-icons/fi";
import ConfirmDialog from "./ConfirmDialog";

const API_URL = import.meta.env.VITE_API_URL;

const formatPrice = (price) => `₹${Number(price ?? 0).toFixed(2)}`;
const toNumber = (value) => (value === "" || value === null || value === undefined ? NaN : Number(value));

const PARCEL_FIELDS = [
    { key: "weight", label: "Weight (kg)", step: "0.01" },
    { key: "length", label: "Length (cm)", step: "0.1" },
    { key: "breadth", label: "Breadth (cm)", step: "0.1" },
    { key: "height", label: "Height (cm)", step: "0.1" },
];

const ShippingPanel = ({ order, config, configError, onReload }) => {
    const shipment = order.shipment || {};
    const hasShiprocketOrder = Boolean(shipment.shiprocketOrderId);
    const hasAwb = Boolean(shipment.awbCode);

    const [parcel, setParcel] = useState(() => {
        const saved = shipment.parcel || {};
        return {
            weight: saved.weight ?? "",
            length: saved.length ?? "",
            breadth: saved.breadth ?? "",
            height: saved.height ?? "",
        };
    });
    const [parcelError, setParcelError] = useState("");
    const [rates, setRates] = useState(null);
    const [selectedCourierId, setSelectedCourierId] = useState(null);
    const [warnings, setWarnings] = useState([]);
    const [tracking, setTracking] = useState(null);
    const [busy, setBusy] = useState(null); // "rates" | "ship" | "pickup" | "documents" | "track" | "cancel"
    const [dialog, setDialog] = useState(null);
    const busyRef = useRef(false); // blocks a second click before the screen has updated

    // ---------- helpers ----------

    const call = async (method, path, body) => {
        const response = await fetch(`${API_URL}/admin/shipping${path}`, {
            method,
            headers: body ? { "Content-Type": "application/json" } : undefined,
            credentials: "include",
            body: body ? JSON.stringify(body) : undefined,
        });

        let data = null;
        try {
            data = await response.json();
        } catch {
            data = null;
        }

        if (!response.ok || !data?.success) {
            throw new Error(data?.message || `Request failed (${response.status})`);
        }
        return data;
    };

    // Runs one action at a time. Returns true when it worked.
    const run = async (name, action) => {
        if (busyRef.current) return false;
        busyRef.current = true;
        setBusy(name);
        try {
            await action();
            return true;
        } catch (error) {
            toast.error(error.message || "Something went wrong");
            return false;
        } finally {
            busyRef.current = false;
            setBusy(null);
        }
    };

    const parcelNumbers = () => ({
        weight: toNumber(parcel.weight),
        length: toNumber(parcel.length),
        breadth: toNumber(parcel.breadth),
        height: toNumber(parcel.height),
    });

    // same rules as the server
    const checkParcel = () => {
        const p = parcelNumbers();
        if (!(p.weight > 0)) return "Enter the parcel weight in kg";
        if (p.weight > 100) return "Parcel weight looks too high (more than 100 kg)";
        for (const { key, label } of PARCEL_FIELDS.slice(1)) {
            if (!(p[key] > 0.5)) return `${label.replace(" (cm)", "")} must be more than 0.5 cm`;
        }
        return "";
    };

    const changeParcel = (key, value) => {
        setParcel((prev) => ({ ...prev, [key]: value }));
        setParcelError("");
        // old prices no longer match the new size
        if (rates) {
            setRates(null);
            setSelectedCourierId(null);
        }
    };

    const shipBlocker = (() => {
        if (order.paymentMethod === "cod") {
            return "Cash on delivery orders cannot be shipped through Shiprocket (prepaid orders only).";
        }
        if (order.paymentStatus !== "paid") return "Payment has not been received yet. Mark the order as paid first.";
        if (order.testPayment && config && !config.sandbox) {
            return "This order used the TEST payment, so it cannot be shipped on the live Shiprocket account.";
        }
        if (!["confirmed", "processing"].includes(order.orderStatus)) {
            return `Set the order to Confirmed before shipping. Current status: ${order.orderStatus}.`;
        }
        return "";
    })();

    const notConfigured = config && config.configured === false;
    const selectedCourier = rates?.couriers?.find((c) => c.courierId === selectedCourierId) || null;

    // ---------- actions ----------

    const handleCheckRates = async () => {
        const problem = checkParcel();
        setParcelError(problem);
        if (problem) return;

        await run("rates", async () => {
            const data = await call("POST", `/rates/${order.orderId}`, { parcel: parcelNumbers() });
            setRates(data.data);
            setSelectedCourierId(null);
            if (!data.data.couriers?.length) toast.info("No courier is available for this pincode");
        });
    };

    const askShip = () => {
        if (!selectedCourier) return;
        const sandbox = config?.sandbox;
        setDialog({
            title: "Ship with Shiprocket",
            message: `Create the shipment for order ${order.orderId}?`,
            details: [
                `Courier: ${selectedCourier.courierName}`,
                `Estimated charge: ${formatPrice(selectedCourier.rate)}`,
                `Parcel: ${parcel.weight} kg, ${parcel.length} x ${parcel.breadth} x ${parcel.height} cm`,
            ],
            warning: sandbox
                ? "TEST MODE: this is the Shiprocket sandbox, no real parcel is booked."
                : "This books the courier and the charge is taken from your Shiprocket wallet.",
            confirmText: "Yes, Ship",
            onConfirm: doShip,
        });
    };

    const doShip = async () => {
        setDialog(null);
        const courier = selectedCourier;
        if (!courier) return;

        const ok = await run("ship", async () => {
            const data = await call("POST", `/ship/${order.orderId}`, {
                parcel: parcelNumbers(),
                courierId: courier.courierId,
                courierRate: courier.rate,
            });
            toast.success(data.message || "Shipment created");
            setWarnings(data.warnings || []);
            setRates(null);
            setSelectedCourierId(null);
        });

        // also after a failure: the order may already exist in Shiprocket (half done), so show the real state
        await onReload();
        return ok;
    };

    const handleRetryPickup = async () => {
        const ok = await run("pickup", async () => {
            const data = await call("POST", `/pickup/${order.orderId}`);
            toast.success(data.message || "Pickup requested");
        });
        if (ok) await onReload();
    };

    const handleDocuments = async () => {
        const ok = await run("documents", async () => {
            const data = await call("POST", `/documents/${order.orderId}`);
            setWarnings(data.warnings || []);
            toast.success("Documents updated");
        });
        if (ok) await onReload();
    };

    const handleTrack = async () => {
        let cancelled = false;
        const ok = await run("track", async () => {
            const data = await call("GET", `/track/${order.orderId}`);
            if (!data.found) {
                setTracking(null);
                toast.info(data.message || "No tracking data yet");
                return;
            }
            setTracking(data);
            cancelled = Boolean(data.cancelled);
            toast.success(`Status: ${data.status}`);
        });
        if (ok) await onReload();
        if (ok && cancelled) toast.info("This shipment was cancelled, so the order has been cancelled.");
    };

    const askCancelShipment = () => {
        setDialog({
            title: "Cancel Shipment",
            message: hasAwb
                ? "A courier is already assigned. Shiprocket cancels it in the background; the order is cancelled and the stock restored when Shiprocket confirms."
                : "This cancels the shipment in Shiprocket, cancels the order and restores the stock.",
            warning: "This action cannot be undone.",
            confirmText: "Yes, Cancel Shipment",
            onConfirm: doCancelShipment,
        });
    };

    const doCancelShipment = async () => {
        setDialog(null);
        const ok = await run("cancel", async () => {
            const data = await call("POST", `/cancel/${order.orderId}`);
            if (data.pending) toast.info(data.message);
            else toast.success(data.message);
        });
        if (ok) await onReload();
    };

    // ---------- render ----------

    const isBusy = Boolean(busy);
    const missingDocs = hasAwb && (!shipment.labelUrl || !shipment.invoiceUrl || !shipment.manifestUrl);
    const canCancelShipment = hasShiprocketOrder && ["confirmed", "processing"].includes(order.orderStatus);

    return (
        <div className="ao__info-section ao__ship">
            <div className="ao__ship-header">
                <h3>
                    <FiTruck /> Shipping (Shiprocket)
                </h3>
                {config?.sandbox && <span className="ao__ship-badge ao__ship-badge--test">TEST MODE</span>}
            </div>

            {configError && (
                <p className="ao__ship-alert ao__ship-alert--error">
                    <FiAlertTriangle /> {configError}
                </p>
            )}
            {notConfigured && (
                <p className="ao__ship-alert ao__ship-alert--error">
                    <FiAlertTriangle /> Shiprocket is not set up on the server (check the SHIPROCKET_ values in .env).
                </p>
            )}
            {config?.configured && config.pickup && (
                <p className="ao__ship-pickup">
                    Pickup from: <strong>{config.pickup.name}</strong> ({config.pickup.pincode})
                    {config.pickup.phoneVerified === false && (
                        <span className="ao__ship-alert ao__ship-alert--warn"> Pickup phone number is not verified in Shiprocket.</span>
                    )}
                </p>
            )}

            {warnings.length > 0 && (
                <ul className="ao__ship-warnings">
                    {warnings.map((text, i) => (
                        <li key={i}>
                            <FiAlertTriangle /> {text}
                        </li>
                    ))}
                </ul>
            )}

            {/* ---------- courier already assigned ---------- */}
            {hasAwb && (
                <div className="ao__ship-details">
                    <div className="ao__info-grid">
                        <div className="ao__info-item">
                            <span className="ao__info-label">Courier:</span>
                            <span className="ao__info-value">{shipment.courierName || "-"}</span>
                        </div>
                        <div className="ao__info-item">
                            <span className="ao__info-label">AWB:</span>
                            <span className="ao__info-value">{shipment.awbCode}</span>
                        </div>
                        <div className="ao__info-item">
                            <span className="ao__info-label">Courier charge:</span>
                            <span className="ao__info-value">
                                {shipment.courierCharge !== null && shipment.courierCharge !== undefined
                                    ? formatPrice(shipment.courierCharge)
                                    : "-"}
                            </span>
                        </div>
                        <div className="ao__info-item">
                            <span className="ao__info-label">Shipment status:</span>
                            <span className="ao__info-value">{shipment.statusLabel || "-"}</span>
                        </div>
                        <div className="ao__info-item">
                            <span className="ao__info-label">Pickup:</span>
                            <span className="ao__info-value">
                                {shipment.pickupTokenNumber
                                    ? `Confirmed${shipment.pickupScheduledDate ? ` (${shipment.pickupScheduledDate})` : ""}`
                                    : "Not confirmed yet"}
                            </span>
                        </div>
                        {shipment.pickupTokenNumber && (
                            <div className="ao__info-item">
                                <span className="ao__info-label">Pickup ref:</span>
                                <span className="ao__info-value">{shipment.pickupTokenNumber}</span>
                            </div>
                        )}
                    </div>

                    <div className="ao__ship-links">
                        {shipment.labelUrl && (
                            <a href={shipment.labelUrl} target="_blank" rel="noopener noreferrer" className="ao__ship-link">
                                <FiFileText /> Label
                            </a>
                        )}
                        {shipment.invoiceUrl && (
                            <a href={shipment.invoiceUrl} target="_blank" rel="noopener noreferrer" className="ao__ship-link">
                                <FiFileText /> Invoice
                            </a>
                        )}
                        {shipment.manifestUrl && (
                            <a href={shipment.manifestUrl} target="_blank" rel="noopener noreferrer" className="ao__ship-link">
                                <FiFileText /> Manifest
                            </a>
                        )}
                        {shipment.trackUrl && (
                            <a href={shipment.trackUrl} target="_blank" rel="noopener noreferrer" className="ao__ship-link">
                                <FiExternalLink /> Track
                            </a>
                        )}
                    </div>

                    <div className="ao__ship-actions">
                        <button className="ao__ship-btn" onClick={handleTrack} disabled={isBusy}>
                            <FiRefreshCw /> {busy === "track" ? "Refreshing..." : "Refresh Tracking"}
                        </button>
                        {!shipment.pickupTokenNumber && (
                            <button className="ao__ship-btn" onClick={handleRetryPickup} disabled={isBusy}>
                                <FiPhoneCall /> {busy === "pickup" ? "Requesting..." : "Retry Pickup"}
                            </button>
                        )}
                        {missingDocs && (
                            <button className="ao__ship-btn" onClick={handleDocuments} disabled={isBusy}>
                                <FiFileText /> {busy === "documents" ? "Creating..." : "Create Missing Documents"}
                            </button>
                        )}
                        {canCancelShipment && (
                            <button className="ao__ship-btn ao__ship-btn--danger" onClick={askCancelShipment} disabled={isBusy}>
                                <FiXCircle /> {busy === "cancel" ? "Cancelling..." : "Cancel Shipment"}
                            </button>
                        )}
                    </div>

                    {tracking && (
                        <div className="ao__ship-tracking">
                            <p>
                                <strong>{tracking.status}</strong>
                                {tracking.etd ? ` | Expected delivery: ${tracking.etd}` : ""}
                            </p>
                            {tracking.activities?.length > 0 && (
                                <ul>
                                    {tracking.activities.slice(0, 5).map((a, i) => (
                                        <li key={i}>
                                            <span>{a.date}</span> {a.activity || a.status}
                                            {a.location ? ` - ${a.location}` : ""}
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    )}
                </div>
            )}

            {/* ---------- not shipped yet (or stopped half way) ---------- */}
            {!hasAwb && (
                <>
                    {hasShiprocketOrder && (
                        <p className="ao__ship-alert ao__ship-alert--warn">
                            <FiAlertTriangle /> This order already exists in Shiprocket but no courier is assigned yet. Choose a
                            courier and press Ship to continue.
                        </p>
                    )}

                    {shipBlocker ? (
                        <p className="ao__ship-alert ao__ship-alert--info">{shipBlocker}</p>
                    ) : (
                        <>
                            <div className="ao__ship-form">
                                {PARCEL_FIELDS.map(({ key, label, step }) => (
                                    <label key={key} className="ao__ship-field">
                                        <span>{label}</span>
                                        <input
                                            type="number"
                                            min="0"
                                            step={step}
                                            inputMode="decimal"
                                            value={parcel[key]}
                                            onChange={(e) => changeParcel(key, e.target.value)}
                                            disabled={isBusy}
                                        />
                                    </label>
                                ))}
                            </div>
                            <p className="ao__ship-hint">
                                Enter the size and weight of the packed parcel. Deliver to pincode {order.shippingAddress?.pincode}.
                            </p>
                            {parcelError && <p className="ao__ship-alert ao__ship-alert--error">{parcelError}</p>}

                            <div className="ao__ship-actions">
                                <button
                                    className="ao__ship-btn"
                                    onClick={handleCheckRates}
                                    disabled={isBusy || notConfigured}
                                >
                                    {busy === "rates" ? "Checking..." : "Check Courier Rates"}
                                </button>
                            </div>

                            {rates && (
                                <div className="ao__couriers">
                                    {rates.couriers?.length === 0 && (
                                        <p className="ao__ship-alert ao__ship-alert--info">
                                            No courier is available for this pincode.
                                        </p>
                                    )}

                                    {rates.couriers?.map((courier, index) => (
                                        <label
                                            key={courier.courierId}
                                            className={`ao__courier ${selectedCourierId === courier.courierId ? "ao__courier--selected" : ""}`}
                                        >
                                            <input
                                                type="radio"
                                                name={`courier-${order.orderId}`}
                                                checked={selectedCourierId === courier.courierId}
                                                onChange={() => setSelectedCourierId(courier.courierId)}
                                                disabled={isBusy}
                                            />
                                            <span className="ao__courier-main">
                                                <strong>{courier.courierName}</strong>
                                                {index === 0 && <em className="ao__ship-badge">Cheapest</em>}
                                                {courier.isRecommended && <em className="ao__ship-badge ao__ship-badge--rec">Recommended</em>}
                                            </span>
                                            <span className="ao__courier-meta">
                                                <span className="ao__courier-rate">{formatPrice(courier.rate)}</span>
                                                <span>
                                                    {courier.estimatedDeliveryDays ? `${courier.estimatedDeliveryDays} days` : "-"}
                                                    {courier.etd ? ` (${courier.etd})` : ""}
                                                </span>
                                                {courier.rating ? <span>Rating {courier.rating}</span> : null}
                                            </span>
                                        </label>
                                    ))}

                                    {rates.blocked?.length > 0 && (
                                        <p className="ao__ship-hint">
                                            Not available: {rates.blocked.map((b) => `${b.courierName} (${b.reason})`).join(", ")}
                                        </p>
                                    )}

                                    <p className="ao__ship-hint">Charges are estimates. If the courier measures a bigger or heavier parcel, extra can be charged.</p>
                                </div>
                            )}

                            <div className="ao__ship-actions">
                                <button
                                    className="ao__ship-btn ao__ship-btn--primary"
                                    onClick={askShip}
                                    disabled={isBusy || !selectedCourier || notConfigured}
                                >
                                    <FiTruck /> {busy === "ship" ? "Shipping..." : "Ship with Shiprocket"}
                                </button>
                                {hasShiprocketOrder && canCancelShipment && (
                                    <button className="ao__ship-btn ao__ship-btn--danger" onClick={askCancelShipment} disabled={isBusy}>
                                        <FiXCircle /> {busy === "cancel" ? "Cancelling..." : "Cancel Shipment"}
                                    </button>
                                )}
                            </div>
                        </>
                    )}
                </>
            )}

            <ConfirmDialog dialog={dialog} onClose={() => setDialog(null)} busy={isBusy} />
        </div>
    );
};

export default ShippingPanel;
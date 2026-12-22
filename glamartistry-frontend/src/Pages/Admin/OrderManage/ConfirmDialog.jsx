/**
 * Small confirmation pop-up used by AdminOrders and ShippingPanel.
 * Place next to AdminOrders.jsx.  It reuses the existing ao__confirm-* class names.
 *
 * dialog = { title, message, details?: string[], warning?, confirmText?, cancelText?, onConfirm }
 * children (optional) = extra content shown under the message, e.g. a note input
 */
import React from "react";
import { FiX } from "react-icons/fi";

const ConfirmDialog = ({ dialog, onClose, busy = false, children }) => {
    if (!dialog) return null;

    return (
        <div className="ao__confirm-overlay" onClick={onClose}>
            <div className="ao__confirm-modal" onClick={(e) => e.stopPropagation()}>
                <div className="ao__confirm-header">
                    <h3>{dialog.title}</h3>
                    <button className="ao__confirm-close" onClick={onClose}>
                        <FiX />
                    </button>
                </div>
                <div className="ao__confirm-body">
                    <p>{dialog.message}</p>
                    {dialog.details?.length > 0 && (
                        <ul className="ao__confirm-details">
                            {dialog.details.map((line, i) => (
                                <li key={i}>{line}</li>
                            ))}
                        </ul>
                    )}
                    {children}
                    {dialog.warning && <p className="ao__confirm-warning">{dialog.warning}</p>}
                </div>
                <div className="ao__confirm-actions">
                    <button className="ao__confirm-cancel" onClick={onClose}>
                        {dialog.cancelText || "No, Go Back"}
                    </button>
                    <button className="ao__confirm-proceed" onClick={dialog.onConfirm} disabled={busy}>
                        {dialog.confirmText || "Yes"}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default ConfirmDialog;
import React from 'react';
import { AlertTriangle, X } from 'lucide-react';

interface ConfirmModalProps {
    isOpen: boolean;
    title: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    variant?: 'primary' | 'danger';
    onConfirm: () => void;
    onCancel: () => void;
}

const ConfirmModal: React.FC<ConfirmModalProps> = ({
    isOpen,
    title,
    message,
    confirmLabel = 'Ya, Lanjutkan',
    cancelLabel = 'Batal',
    variant = 'primary',
    onConfirm,
    onCancel,
}) => {
    if (!isOpen) return null;

    return (
        <div className="modal-overlay open" onClick={onCancel} style={{ zIndex: 1100 }}>
            <div
                className="modal-content"
                onClick={e => e.stopPropagation()}
                style={{ maxWidth: '400px' }}
            >
                <div className="modal-header">
                    <h3 className="font-bold flex items-center gap-sm">
                        {variant === 'danger' && <AlertTriangle size={18} className="text-error" />}
                        {title}
                    </h3>
                    <button onClick={onCancel} className="btn btn-ghost btn-icon btn-sm">
                        <X size={18} />
                    </button>
                </div>

                <div className="modal-body">
                    <p className="text-sm text-secondary">{message}</p>
                </div>

                <div className="modal-footer flex gap-sm justify-end" style={{ padding: 'var(--space-md)', borderTop: '1px solid var(--border)' }}>
                    <button onClick={onCancel} className="btn btn-secondary btn-sm">
                        {cancelLabel}
                    </button>
                    <button
                        onClick={onConfirm}
                        className={`btn btn-sm ${variant === 'danger' ? 'btn-primary' : 'btn-primary'}`}
                        style={variant === 'danger' ? { background: 'var(--error)', borderColor: 'var(--error)' } : undefined}
                    >
                        {confirmLabel}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default ConfirmModal;

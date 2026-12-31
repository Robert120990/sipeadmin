import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

export default function Modal({ open, isOpen, onClose, title, size = 'md', footer, children }) {
    const activeOpen = Boolean(open !== undefined ? open : isOpen);

    useEffect(() => {
        if (!activeOpen) return undefined;
        const onKey = (e) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        const prevCount = Number(document.body.dataset.modalLockCount || '0');
        document.body.dataset.modalLockCount = String(prevCount + 1);
        document.body.style.overflow = 'hidden';
        return () => {
            window.removeEventListener('keydown', onKey);
            const curCount = Number(document.body.dataset.modalLockCount || '1');
            const nextCount = Math.max(0, curCount - 1);
            if (nextCount === 0) {
                delete document.body.dataset.modalLockCount;
                document.body.style.overflow = '';
            } else {
                document.body.dataset.modalLockCount = String(nextCount);
            }
        };
    }, [activeOpen, onClose]);

    if (!activeOpen) return null;

    const sizeClass = size === 'sm' ? 'modal-sm' : size === 'lg' ? 'modal-lg' : size === 'xl' ? 'modal-xl' : '';

    const modalNode = (
        <div className="modal-overlay" role="dialog" aria-modal="true" onClick={onClose}>
            <div className={`modal-content ${sizeClass}`} onClick={e => e.stopPropagation()}>
                <div className="modal-header">
                    <h2>{title}</h2>
                    <button className="icon-btn" onClick={onClose} aria-label="Cerrar">
                        <X size={20} />
                    </button>
                </div>
                <div className="modal-body">{children}</div>
                {footer && <div className="modal-footer">{footer}</div>}
            </div>
        </div>
    );

    return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
}

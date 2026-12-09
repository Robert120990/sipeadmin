import React, { useLayoutEffect, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FileText } from 'lucide-react';

/**
 * Panel flotante (flyout) para el menú lateral colapsado en escritorio.
 * Se muestra al posicionar el cursor sobre un grupo e incluye puente invisible
 * para permitir deslizar el puntero desde el icono hasta las opciones.
 */
export default function SidebarCollapsedFlyout({
    group,
    anchorRect,
    activeTabPath,
    onSelectItem,
    onMouseEnter,
    onMouseLeave,
    onClose
}) {
    const panelRef = useRef(null);
    const [pos, setPos] = useState(() => ({
        left: (anchorRect?.right ?? 84) + 8,
        top: Math.max(12, anchorRect?.top ?? 80)
    }));

    useLayoutEffect(() => {
        if (!anchorRect) return;
        const margin = 12;
        const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
        const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
        const panelEl = panelRef.current;
        const panelHeight = panelEl ? panelEl.offsetHeight : 260;
        const panelWidth = panelEl ? panelEl.offsetWidth : 248;

        const left = Math.min(anchorRect.right + 8, Math.max(margin, vw - panelWidth - margin));
        const maxTop = Math.max(margin, vh - panelHeight - margin);
        const top = Math.max(margin, Math.min(anchorRect.top, maxTop));

        setPos({ left, top });
    }, [anchorRect, group]);

    useEffect(() => {
        const handleKeyDown = (e) => {
            if (e.key === 'Escape') {
                onClose?.();
            }
        };
        const handlePointerDown = (e) => {
            if (panelRef.current && panelRef.current.contains(e.target)) return;
            if (e.target?.closest?.('.sidebar-rail-item')) return;
            onClose?.();
        };
        window.addEventListener('keydown', handleKeyDown);
        document.addEventListener('pointerdown', handlePointerDown);
        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            document.removeEventListener('pointerdown', handlePointerDown);
        };
    }, [onClose]);

    if (!group || !anchorRect) return null;

    const sections = Array.isArray(group.sections) ? group.sections.filter(s => Array.isArray(s.items) && s.items.length > 0) : [];
    const totalItems = sections.reduce((acc, s) => acc + s.items.length, 0);

    return createPortal(
        <div
            ref={panelRef}
            className="sidebar-flyout"
            role="menu"
            aria-label={group.label}
            style={{
                left: `${pos.left}px`,
                top: `${pos.top}px`
            }}
            onMouseEnter={onMouseEnter}
            onMouseLeave={onMouseLeave}
        >
            <div className="sidebar-flyout-header">
                <div className="sidebar-flyout-title">
                    <span className="sidebar-flyout-title-icon">{group.icon}</span>
                    <span>{group.label}</span>
                </div>
                <span className="sidebar-flyout-badge" title={`${totalItems} opciones disponibles`}>
                    {totalItems}
                </span>
            </div>

            <div className="sidebar-flyout-body">
                {sections.map((section, sIdx) => (
                    <div key={section.key || section.title || sIdx} className="sidebar-flyout-section">
                        {section.title && (
                            <div className="sidebar-flyout-section-label">
                                {section.icon}
                                <span>{section.title}</span>
                            </div>
                        )}
                        {section.items.map((item) => {
                            const Icon = item.icon || FileText;
                            const isActive = activeTabPath === item.path;
                            return (
                                <button
                                    key={item.path || item.name}
                                    type="button"
                                    role="menuitem"
                                    className={`sidebar-flyout-item ${isActive ? 'active' : ''}`}
                                    onClick={() => {
                                        onSelectItem?.(item);
                                        onClose?.();
                                    }}
                                >
                                    <span className="sidebar-flyout-item-icon">
                                        <Icon size={17} />
                                    </span>
                                    <span className="sidebar-flyout-item-label">{item.name}</span>
                                </button>
                            );
                        })}
                    </div>
                ))}
            </div>
        </div>,
        document.body
    );
}

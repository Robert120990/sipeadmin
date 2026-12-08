import React, { useState, useMemo } from 'react';
import { Search, Columns, X, Pin, ArrowRight, FileText } from 'lucide-react';

/**
 * Selector estilo navegador para elegir qué pestaña abierta o módulo
 * cargar en el panel izquierdo o derecho de la Pantalla Dividida.
 */
export default function SplitScreenPicker({
    side = 'right',
    otherTabPath = null,
    tabs = [],
    navItems = [],
    isFocused = false,
    widthStyle,
    order = 3,
    onFocusPane,
    onSelectTab,
    onCancel,
}) {
    const [query, setQuery] = useState('');
    const [highlightIdx, setHighlightIdx] = useState(0);

    const openCandidates = useMemo(() => {
        return tabs
            .filter((t) => t.path && t.path !== otherTabPath)
            .map((t) => ({
                path: t.path,
                name: t.name,
                icon: t.icon,
                pinned: Boolean(t.pinned),
                groupLabel: 'Pestaña abierta',
            }));
    }, [tabs, otherTabPath]);

    const moduleCandidates = useMemo(() => {
        const openSet = new Set(tabs.map((t) => t.path));
        return navItems
            .filter((item) => item?.path && item.path !== otherTabPath && !openSet.has(item.path))
            .map((item) => ({
                path: item.path,
                name: item.name,
                icon: item.icon,
                pinned: false,
                groupLabel: item.category || 'General',
            }));
    }, [navItems, tabs, otherTabPath]);

    const filtered = useMemo(() => {
        const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
        const matches = (entry) => {
            if (tokens.length === 0) return true;
            const hay = `${entry.name} ${entry.groupLabel} ${entry.path}`.toLowerCase();
            return tokens.every((tok) => hay.includes(tok));
        };
        const openList = openCandidates.filter(matches);
        const modList = moduleCandidates.filter(matches).slice(0, tokens.length > 0 ? 36 : 24);
        return {
            openList,
            modList,
            all: [...openList, ...modList],
        };
    }, [openCandidates, moduleCandidates, query]);

    const safeIdx = filtered.all.length > 0 ? Math.min(highlightIdx, filtered.all.length - 1) : 0;

    const handleKeyDown = (e) => {
        if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            onCancel?.();
            return;
        }
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            setHighlightIdx((prev) => (filtered.all.length > 0 ? (prev + 1) % filtered.all.length : 0));
            return;
        }
        if (e.key === 'ArrowUp') {
            e.preventDefault();
            setHighlightIdx((prev) =>
                filtered.all.length > 0 ? (prev - 1 + filtered.all.length) % filtered.all.length : 0
            );
            return;
        }
        if (e.key === 'Enter' && filtered.all[safeIdx]) {
            e.preventDefault();
            onSelectTab?.(filtered.all[safeIdx].path, side);
        }
    };

    const renderCard = (entry, globalIdx) => {
        const IconComp = entry.icon || FileText;
        const isHighlighted = globalIdx === safeIdx;
        return (
            <button
                key={entry.path}
                type="button"
                onMouseEnter={() => setHighlightIdx(globalIdx)}
                onClick={() => onSelectTab?.(entry.path, side)}
                className={`ws-picker-card ${isHighlighted ? 'highlighted' : ''}`}
            >
                <div className="ws-picker-card-left">
                    <span className="ws-picker-card-icon">
                        <IconComp size={16} />
                    </span>
                    <div className="ws-picker-card-meta">
                        <div className="ws-picker-card-title">
                            <span>{entry.name}</span>
                            {entry.pinned && <Pin size={11} className="ws-picker-pin" />}
                        </div>
                        <div className="ws-picker-card-sub">{entry.groupLabel}</div>
                    </div>
                </div>
                <ArrowRight size={14} className="ws-picker-arrow" />
            </button>
        );
    };

    return (
        <div
            data-split-pane={side}
            style={{ ...widthStyle, order }}
            onMouseDownCapture={() => onFocusPane?.(side)}
            onFocusCapture={() => onFocusPane?.(side)}
            className={`ws-picker ${isFocused ? 'is-focused' : ''}`}
        >
            <div className="ws-pane-header">
                <div className="ws-pane-header-left">
                    <span className={`ws-pane-badge ${isFocused ? 'active' : ''}`}>
                        {side === 'left' ? 'IZQ' : 'DER'} · {isFocused ? 'ACTIVO' : 'EN ESPERA'}
                    </span>
                    <span className="ws-pane-title">Elige qué pantalla abrir aquí</span>
                </div>
                <button
                    type="button"
                    onClick={onCancel}
                    className="ws-pane-btn danger"
                    title="Salir de pantalla dividida (Alt+S)"
                >
                    <X size={14} />
                </button>
            </div>

            <div className="ws-picker-body">
                <div className="ws-picker-inner">
                    <div className="ws-picker-hero">
                        <div className="ws-picker-hero-icon">
                            <Columns size={20} />
                        </div>
                        <div>
                            <h3>Pantalla Dividida</h3>
                            <p>
                                Elige una pestaña abierta, un módulo o haz clic desde el menú lateral / <kbd>Ctrl+K</kbd>.
                            </p>
                        </div>
                    </div>

                    <div className="ws-picker-search">
                        <Search size={16} className="ws-picker-search-icon" />
                        <input
                            autoFocus
                            type="text"
                            value={query}
                            onChange={(e) => {
                                setQuery(e.target.value);
                                setHighlightIdx(0);
                            }}
                            onKeyDown={handleKeyDown}
                            placeholder="Buscar pestaña o módulo (ej. Cheques, Ventas, Bancos, Conciliación)..."
                        />
                    </div>

                    {filtered.openList.length > 0 && (
                        <div className="ws-picker-section">
                            <h4>Pestañas abiertas</h4>
                            <div className="ws-picker-grid">
                                {filtered.openList.map((entry, idx) => renderCard(entry, idx))}
                            </div>
                        </div>
                    )}

                    {filtered.modList.length > 0 && (
                        <div className="ws-picker-section">
                            <h4>Módulos y pantallas</h4>
                            <div className="ws-picker-grid">
                                {filtered.modList.map((entry, idx) =>
                                    renderCard(entry, filtered.openList.length + idx)
                                )}
                            </div>
                        </div>
                    )}

                    {filtered.all.length === 0 && (
                        <div className="ws-picker-empty">
                            No se encontraron pantallas que coincidan con &ldquo;{query}&rdquo;
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

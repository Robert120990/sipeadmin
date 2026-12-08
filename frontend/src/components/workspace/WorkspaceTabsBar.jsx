import React, { useRef, useState, useEffect, useCallback } from 'react';
import {
    X,
    RotateCw,
    Pin,
    ChevronLeft,
    ChevronRight,
    MoreHorizontal,
    Columns,
    FileText,
} from 'lucide-react';
import { TabBarOptionsMenu, TabContextMenu } from './TabContextMenu';

/**
 * Barra superior de pestañas de espacio de trabajo (desktop y compacto móvil).
 * Soporta fijado, recarga, menú contextual por clic derecho, cierre por clic central y Pantalla Dividida.
 */
export default function WorkspaceTabsBar({
    tabs = [],
    activeTabPath,
    focusedTabPath,
    split,
    showAltHints = false,
    maxOpenTabs = 12,
    isMobile = false,
    onActivateTab,
    onCloseTab,
    onCloseOtherTabs,
    onCloseAllTabs,
    onTogglePin,
    onReloadTab,
    onToggleSplitScreen,
    onOpenInSplit,
    onToggleFocusedPane,
    onSwapPanes,
    onOpenShortcutsModal,
}) {
    const scrollRef = useRef(null);
    const [canScrollLeft, setCanScrollLeft] = useState(false);
    const [canScrollRight, setCanScrollRight] = useState(false);
    const [menuOpen, setMenuOpen] = useState(false);
    const [contextMenu, setContextMenu] = useState(null);

    const updateScrollState = useCallback(() => {
        const el = scrollRef.current;
        if (!el) return;
        setCanScrollLeft(el.scrollLeft > 4);
        setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
    }, []);

    useEffect(() => {
        updateScrollState();
        const el = scrollRef.current;
        if (!el) return undefined;
        const onResize = () => updateScrollState();
        el.addEventListener('scroll', updateScrollState, { passive: true });
        window.addEventListener('resize', onResize);
        return () => {
            el.removeEventListener('scroll', updateScrollState);
            window.removeEventListener('resize', onResize);
        };
    }, [tabs.length, updateScrollState]);

    useEffect(() => {
        if (!focusedTabPath && !activeTabPath) return;
        const activeEl = scrollRef.current?.querySelector('[data-tab-active="true"]');
        if (activeEl && typeof activeEl.scrollIntoView === 'function') {
            activeEl.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
        }
    }, [focusedTabPath, activeTabPath, tabs.length]);

    useEffect(() => {
        if (!contextMenu && !menuOpen) return undefined;
        const closeMenus = () => {
            setContextMenu(null);
            setMenuOpen(false);
        };
        const onEsc = (e) => {
            if (e.key === 'Escape') closeMenus();
        };
        window.addEventListener('click', closeMenus);
        window.addEventListener('keydown', onEsc);
        return () => {
            window.removeEventListener('click', closeMenus);
            window.removeEventListener('keydown', onEsc);
        };
    }, [contextMenu, menuOpen]);

    const currentFocusPath = focusedTabPath || activeTabPath;
    const scrollStrip = (delta) => scrollRef.current?.scrollBy({ left: delta, behavior: 'smooth' });

    const handleTabsWheel = (e) => {
        if (e.deltaY !== 0 && scrollRef.current) {
            scrollRef.current.scrollLeft += e.deltaY;
        }
    };

    const handleContextMenu = (e, tab) => {
        if (isMobile) return;
        e.preventDefault();
        setMenuOpen(false);
        setContextMenu({
            x: Math.max(8, Math.min(e.clientX, window.innerWidth - 235)),
            y: Math.max(8, Math.min(e.clientY, window.innerHeight - 290)),
            tab,
        });
    };

    const canCloseAny = tabs.length > 1;

    return (
        <div className={`ws-tabs-bar ${isMobile ? 'is-mobile' : ''}`}>
            {!isMobile && canScrollLeft && (
                <button
                    type="button"
                    onClick={() => scrollStrip(-220)}
                    className="ws-tabs-scroll-btn"
                    title="Desplazar pestañas a la izquierda"
                    aria-label="Desplazar pestañas a la izquierda"
                >
                    <ChevronLeft size={14} />
                </button>
            )}

            <div
                ref={scrollRef}
                onWheel={handleTabsWheel}
                className="ws-tabs-scroll"
                role="tablist"
            >
                {tabs.map((tab, index) => {
                    const isActive = split?.enabled && !isMobile
                        ? tab.path === focusedTabPath
                        : tab.path === activeTabPath;
                    const splitSide = split?.enabled && !isMobile
                        ? (tab.path === split.leftTabPath ? 'IZQ' : (tab.path === split.rightTabPath ? 'DER' : null))
                        : null;
                    const isSecondaryVisible = Boolean(splitSide && !isActive);
                    const IconComp = tab.icon || FileText;
                    const shortcutHint = !isMobile
                        ? (index < 8 ? index + 1 : (index === tabs.length - 1 ? 9 : null))
                        : null;
                    const canCloseThis = !tab.pinned && canCloseAny;

                    return (
                        <div
                            key={tab.path}
                            role="tab"
                            aria-selected={isActive}
                            data-tab-active={isActive ? 'true' : 'false'}
                            onClick={() => onActivateTab(tab.path)}
                            onAuxClick={(e) => {
                                if (e.button === 1 && !tab.pinned && canCloseAny) {
                                    e.preventDefault();
                                    onCloseTab(tab.path);
                                }
                            }}
                            onContextMenu={(e) => handleContextMenu(e, tab)}
                            title={`${tab.name}${shortcutHint ? ` (Alt+${shortcutHint})` : ''}${tab.pinned ? ' · Fijada' : ''}`}
                            className={`ws-tab ${isActive ? 'active' : ''} ${isSecondaryVisible ? 'split-secondary' : ''} ${tab.pinned ? 'pinned' : ''}`}
                        >
                            {showAltHints && shortcutHint !== null ? (
                                <span className={`ws-tab-alt-hint ${isActive ? 'active' : ''}`}>
                                    {shortcutHint}
                                </span>
                            ) : (
                                <span className="ws-tab-icon">
                                    <IconComp size={14} />
                                </span>
                            )}

                            {splitSide && (
                                <span className={`ws-tab-split-badge ${isActive ? 'active' : ''}`}>
                                    {splitSide}
                                </span>
                            )}

                            {tab.pinned && (
                                <Pin
                                    size={11}
                                    className="ws-tab-pin"
                                    title="Pestaña fijada"
                                />
                            )}

                            <span className="ws-tab-title">{tab.name}</span>

                            {canCloseThis && (
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        onCloseTab(tab.path);
                                    }}
                                    className="ws-tab-close"
                                    title="Cerrar pestaña (Alt+W)"
                                    aria-label={`Cerrar pestaña ${tab.name}`}
                                >
                                    <X size={12} />
                                </button>
                            )}
                        </div>
                    );
                })}
            </div>

            {!isMobile && canScrollRight && (
                <button
                    type="button"
                    onClick={() => scrollStrip(220)}
                    className="ws-tabs-scroll-btn"
                    title="Desplazar pestañas a la derecha"
                    aria-label="Desplazar pestañas a la derecha"
                >
                    <ChevronRight size={14} />
                </button>
            )}

            {!isMobile && (
                <div className="ws-tabs-actions">
                    <button
                        type="button"
                        onClick={onToggleSplitScreen}
                        className={`ws-tabs-action-btn ${split?.enabled ? 'active' : ''}`}
                        title={split?.enabled ? 'Salir de pantalla dividida (Alt+S)' : 'Pantalla dividida (Alt+S)'}
                        aria-label={split?.enabled ? 'Salir de pantalla dividida' : 'Pantalla dividida'}
                    >
                        <Columns size={14} />
                    </button>

                    <button
                        type="button"
                        onClick={() => onReloadTab(currentFocusPath)}
                        className="ws-tabs-action-btn"
                        title="Recargar pestaña activa (Alt+R)"
                        aria-label="Recargar pestaña activa"
                    >
                        <RotateCw size={14} />
                    </button>

                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            setContextMenu(null);
                            setMenuOpen((prev) => !prev);
                        }}
                        className="ws-tabs-action-btn counter"
                        title="Opciones de pestañas"
                        aria-label="Opciones de pestañas"
                    >
                        <span>{tabs.length}/{maxOpenTabs}</span>
                        <MoreHorizontal size={14} />
                    </button>

                    {menuOpen && (
                        <TabBarOptionsMenu
                            splitEnabled={Boolean(split?.enabled)}
                            onReloadActive={() => { onReloadTab(currentFocusPath); setMenuOpen(false); }}
                            onToggleSplit={() => { onToggleSplitScreen(); setMenuOpen(false); }}
                            onToggleFocusedPane={() => { onToggleFocusedPane(); setMenuOpen(false); }}
                            onSwapPanes={() => { onSwapPanes(); setMenuOpen(false); }}
                            onCloseOthers={() => { onCloseOtherTabs(currentFocusPath); setMenuOpen(false); }}
                            onCloseAll={() => { onCloseAllTabs(); setMenuOpen(false); }}
                            onOpenShortcuts={() => { onOpenShortcutsModal(); setMenuOpen(false); }}
                        />
                    )}
                </div>
            )}

            {!isMobile && (
                <TabContextMenu
                    contextMenu={contextMenu}
                    split={split}
                    canCloseTab={canCloseAny}
                    onReloadTab={onReloadTab}
                    onTogglePin={onTogglePin}
                    onOpenInSplit={onOpenInSplit}
                    onExitSplit={onToggleSplitScreen}
                    onCloseTab={onCloseTab}
                    onCloseOtherTabs={onCloseOtherTabs}
                    onCloseAllTabs={onCloseAllTabs}
                    onCloseMenu={() => setContextMenu(null)}
                />
            )}
        </div>
    );
}

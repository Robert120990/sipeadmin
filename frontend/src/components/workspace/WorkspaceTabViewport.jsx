import React, { useRef, useState, useEffect, useCallback } from 'react';
import { Shield } from 'lucide-react';
import LoadingFallback from '../LoadingFallback';
import ErrorBoundary from '../ErrorBoundary';
import { getRouteElement } from '../../config/routeRegistry';
import SplitPaneFrame from './SplitPaneFrame';
import SplitScreenPicker from './SplitScreenPicker';

const DIVIDER_WIDTH_PX = 6;

/**
 * Renderizador Keep-Alive con soporte de Pantalla Dividida (Split Screen).
 * Mantiene montadas hasta 8 pestañas sin perder estado interno ni scroll.
 */
export default function WorkspaceTabViewport({
    tabs = [],
    mountedTabPaths,
    activeTabPath,
    focusedTabPath,
    split,
    navItems = [],
    isMobile = false,
    hasPermission,
    onFocusPane,
    onOpenInSplit,
    onClearSplitPane,
    onCloseSplitPane,
    onSwapPanes,
    onReloadTab,
    onSetSplitRatio,
}) {
    const viewportRef = useRef(null);
    const [isDraggingSplit, setIsDraggingSplit] = useState(false);

    const effectiveSplitEnabled = Boolean(split?.enabled && !isMobile);

    // Desenfocar elemento activo si pertenece a un panel que perdió el foco en Pantalla Dividida
    useEffect(() => {
        if (!effectiveSplitEnabled) return;
        const container = viewportRef.current;
        const activeEl = document.activeElement;
        if (!container || !(activeEl instanceof HTMLElement) || !container.contains(activeEl)) {
            return;
        }
        let targetEl = null;
        if (focusedTabPath) {
            for (const node of container.querySelectorAll('[data-tab-id]')) {
                if (node.getAttribute('data-tab-id') === focusedTabPath) {
                    targetEl = node;
                    break;
                }
            }
        }
        if (!targetEl || !targetEl.contains(activeEl)) {
            activeEl.blur();
        }
    }, [focusedTabPath, effectiveSplitEnabled, split?.focusedPane]);

    const handleStartDrag = useCallback((e) => {
        e.preventDefault();
        setIsDraggingSplit(true);
    }, []);

    useEffect(() => {
        if (!isDraggingSplit) return undefined;
        const handleMouseMove = (e) => {
            const rect = viewportRef.current?.getBoundingClientRect();
            if (!rect || rect.width <= 0) return;
            const pct = ((e.clientX - rect.left) / rect.width) * 100;
            onSetSplitRatio?.(pct);
        };
        const handleMouseUp = () => setIsDraggingSplit(false);

        window.addEventListener('mousemove', handleMouseMove);
        window.addEventListener('mouseup', handleMouseUp);
        return () => {
            window.removeEventListener('mousemove', handleMouseMove);
            window.removeEventListener('mouseup', handleMouseUp);
        };
    }, [isDraggingSplit, onSetSplitRatio]);

    const ratio = split?.ratio ?? 50;
    const leftWidthStyle = {
        width: `calc(${ratio}% - ${DIVIDER_WIDTH_PX / 2}px)`,
        flexShrink: 0,
    };
    const rightWidthStyle = {
        width: `calc(${100 - ratio}% - ${DIVIDER_WIDTH_PX / 2}px)`,
        flexShrink: 0,
    };

    return (
        <div
            ref={viewportRef}
            className={`ws-viewport ${isDraggingSplit ? 'is-dragging' : ''}`}
        >
            {tabs.map((tab) => {
                let isVisible = false;
                let isActive = false;
                let paneSide = 'single';
                let widthStyle;
                let order = 4;

                if (effectiveSplitEnabled) {
                    if (tab.path === split.leftTabPath) {
                        isVisible = true;
                        paneSide = 'left';
                        isActive = split.focusedPane === 'left';
                        widthStyle = leftWidthStyle;
                        order = 1;
                    } else if (tab.path === split.rightTabPath) {
                        isVisible = true;
                        paneSide = 'right';
                        isActive = split.focusedPane === 'right';
                        widthStyle = rightWidthStyle;
                        order = 3;
                    }
                } else if (tab.path === activeTabPath) {
                    isVisible = true;
                    isActive = true;
                    paneSide = 'single';
                    order = 1;
                }

                const isMounted = mountedTabPaths.has(tab.path) || isVisible;
                if (!isMounted) return null;

                return (
                    <SplitPaneFrame
                        key={`${tab.path}:${tab.reloadNonce || 0}`}
                        tab={tab}
                        isVisible={isVisible}
                        isActive={isActive}
                        isSplitActive={effectiveSplitEnabled}
                        paneSide={paneSide}
                        widthStyle={widthStyle}
                        order={order}
                        isDraggingSplit={isDraggingSplit}
                        onFocusPane={onFocusPane}
                        onChangeScreen={onClearSplitPane}
                        onReload={onReloadTab}
                        onSwapPanes={onSwapPanes}
                        onCloseSplit={onCloseSplitPane}
                    >
                        <React.Suspense fallback={<LoadingFallback message={`Cargando ${tab.name}...`} />}>
                            <ErrorBoundary tabName={tab.name} tabPath={tab.path} isTabLevel>
                                {hasPermission(tab.path) || tab.path === '/dashboard' ? (
                                    getRouteElement(tab.path) || (
                                        <div className="card glass">Módulo no registrado: {tab.path}</div>
                                    )
                                ) : (
                                    <div className="card glass" style={{ textAlign: 'center', padding: '3rem' }}>
                                        <Shield size={48} color="var(--danger)" style={{ marginBottom: '1rem' }} />
                                        <h2>Acceso Restringido</h2>
                                        <p>No tiene permisos suficientes para ver el módulo {tab.path}.</p>
                                    </div>
                                )}
                            </ErrorBoundary>
                        </React.Suspense>
                    </SplitPaneFrame>
                );
            })}

            {effectiveSplitEnabled && !split.leftTabPath && (
                <SplitScreenPicker
                    side="left"
                    otherTabPath={split.rightTabPath}
                    tabs={tabs}
                    navItems={navItems}
                    isFocused={split.focusedPane === 'left'}
                    widthStyle={leftWidthStyle}
                    order={1}
                    onFocusPane={onFocusPane}
                    onSelectTab={onOpenInSplit}
                    onCancel={() => onCloseSplitPane?.('left')}
                />
            )}

            {effectiveSplitEnabled && (
                <div
                    role="separator"
                    aria-orientation="vertical"
                    aria-label="Redimensionar pantalla dividida"
                    onMouseDown={handleStartDrag}
                    onDoubleClick={() => onSetSplitRatio?.(50)}
                    style={{ order: 2, width: `${DIVIDER_WIDTH_PX}px` }}
                    title="Arrastra para ajustar ancho · Doble clic para restablecer 50/50"
                    className={`ws-split-divider ${isDraggingSplit ? 'is-dragging' : ''}`}
                >
                    <span className="ws-split-divider-handle" />
                </div>
            )}

            {effectiveSplitEnabled && !split.rightTabPath && (
                <SplitScreenPicker
                    side="right"
                    otherTabPath={split.leftTabPath}
                    tabs={tabs}
                    navItems={navItems}
                    isFocused={split.focusedPane === 'right'}
                    widthStyle={rightWidthStyle}
                    order={3}
                    onFocusPane={onFocusPane}
                    onSelectTab={onOpenInSplit}
                    onCancel={() => onCloseSplitPane?.('right')}
                />
            )}
        </div>
    );
}

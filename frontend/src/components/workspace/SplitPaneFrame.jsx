import React, { useRef, useEffect } from 'react';
import { ArrowLeftRight, FileText, Pin, RotateCw, Search, X } from 'lucide-react';
import { TabActivityProvider } from '../../context/TabActivityContext';

/**
 * Envoltorio persistente por pestaña dentro de WorkspaceTabViewport.
 * - Preserva el nodo DOM intacto y la posición de scroll al cambiar de pestaña o entrar/salir de Split Screen.
 * - Muestra barra superior de control del panel cuando Pantalla Dividida está activa.
 */
export default function SplitPaneFrame({
    tab,
    isVisible,
    isActive,
    isSplitActive,
    paneSide = 'single',
    widthStyle,
    order = 1,
    isDraggingSplit = false,
    onFocusPane,
    onChangeScreen,
    onReload,
    onSwapPanes,
    onCloseSplit,
    children,
}) {
    const scrollRef = useRef(null);
    const savedScrollTopRef = useRef(0);

    // Restaurar scroll cuando la pestaña vuelve a hacerse visible
    useEffect(() => {
        const el = scrollRef.current;
        if (!el || !isVisible) return undefined;
        const target = savedScrollTopRef.current || 0;
        el.scrollTop = target;
        const rafId = requestAnimationFrame(() => {
            if (scrollRef.current) {
                scrollRef.current.scrollTop = target;
            }
        });
        return () => cancelAnimationFrame(rafId);
    }, [isVisible]);

    const handleScroll = () => {
        if (!scrollRef.current || !isVisible) return;
        savedScrollTopRef.current = scrollRef.current.scrollTop;
    };

    const IconComp = tab?.icon || FileText;
    const isLeft = paneSide === 'left';

    return (
        <section
            data-split-pane={paneSide}
            data-tab-id={tab.path}
            aria-hidden={!isVisible}
            onMouseDownCapture={() => {
                if (isSplitActive && !isActive && (paneSide === 'left' || paneSide === 'right')) {
                    onFocusPane?.(paneSide);
                }
            }}
            onFocusCapture={() => {
                if (isSplitActive && !isActive && (paneSide === 'left' || paneSide === 'right')) {
                    onFocusPane?.(paneSide);
                }
            }}
            style={{
                ...(isSplitActive && widthStyle ? widthStyle : { width: '100%' }),
                order,
                transform: 'translateZ(0)',
            }}
            className={
                isVisible
                    ? `ws-pane ${isSplitActive ? 'is-split' : 'is-single'} ${isSplitActive && isActive ? 'is-focused' : ''}`
                    : 'ws-pane is-hidden'
            }
        >
            {isSplitActive && isVisible && (
                <div
                    onClick={() => (paneSide === 'left' || paneSide === 'right') && onFocusPane?.(paneSide)}
                    className={`ws-pane-header ${isActive ? 'is-focused' : ''}`}
                >
                    <div className="ws-pane-header-left">
                        <span
                            title={
                                isActive
                                    ? 'Panel activo: las nuevas pantallas que abras se cargarán aquí'
                                    : 'Haz clic en este panel para activarlo'
                            }
                            className={`ws-pane-badge ${isActive ? 'active' : ''}`}
                        >
                            {isActive && <span className="ws-pane-dot" />}
                            <span>{isLeft ? 'IZQ' : 'DER'}</span>
                            <span className="ws-pane-badge-sub">· {isActive ? 'ACTIVO' : 'CLIC P/ ACTIVAR'}</span>
                        </span>

                        <span className="ws-pane-icon">
                            <IconComp size={14} />
                        </span>
                        <span className="ws-pane-title">{tab.name}</span>
                        {tab.pinned && <Pin size={11} className="ws-tab-pin-inline" />}
                    </div>

                    <div
                        className="ws-pane-actions"
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => e.stopPropagation()}
                    >
                        <button
                            type="button"
                            onClick={() => onChangeScreen?.(paneSide)}
                            className="ws-pane-btn"
                            title="Cambiar pantalla en este panel"
                        >
                            <Search size={13} />
                        </button>
                        <button
                            type="button"
                            onClick={() => onReload?.(tab.path)}
                            className="ws-pane-btn"
                            title="Recargar este panel (Alt+R)"
                        >
                            <RotateCw size={13} />
                        </button>
                        <button
                            type="button"
                            onClick={onSwapPanes}
                            className="ws-pane-btn"
                            title="Intercambiar izquierda / derecha"
                        >
                            <ArrowLeftRight size={13} />
                        </button>
                        <button
                            type="button"
                            onClick={() => onCloseSplit?.(paneSide)}
                            className="ws-pane-btn danger"
                            title="Cerrar este panel y salir de pantalla dividida"
                        >
                            <X size={14} />
                        </button>
                    </div>
                </div>
            )}

            <div
                ref={scrollRef}
                onScroll={handleScroll}
                className={`ws-pane-scroll ${isSplitActive ? 'is-split' : ''} ${isDraggingSplit ? 'is-dragging' : ''}`}
                style={{ WebkitOverflowScrolling: 'touch' }}
            >
                <div className="ws-pane-content">
                    <TabActivityProvider
                        tabPath={tab.path}
                        isActive={isActive}
                        isVisible={isVisible}
                        isSplitView={isSplitActive}
                        pane={paneSide}
                        activationCount={tab.activationCount || 1}
                    >
                        {children}
                    </TabActivityProvider>
                </div>
            </div>
        </section>
    );
}

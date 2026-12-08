import React from 'react';
import {
    X,
    RotateCw,
    Pin,
    PinOff,
    Keyboard,
    Columns,
    ArrowLeftRight,
    PanelLeft,
    PanelRight,
} from 'lucide-react';

/**
 * Menú de opciones generales de la barra de pestañas (botón "...").
 */
export function TabBarOptionsMenu({
    splitEnabled,
    onReloadActive,
    onToggleSplit,
    onToggleFocusedPane,
    onSwapPanes,
    onCloseOthers,
    onCloseAll,
    onOpenShortcuts,
}) {
    return (
        <div
            onClick={(e) => e.stopPropagation()}
            className="ws-menu ws-menu-options"
            role="menu"
        >
            <button
                type="button"
                onClick={onReloadActive}
                className="ws-menu-item"
                role="menuitem"
            >
                <span className="ws-menu-label">
                    <RotateCw size={14} className="ws-menu-icon primary" />
                    <span>Recargar actual</span>
                </span>
                <span className="ws-menu-kbd">Alt+R</span>
            </button>

            <button
                type="button"
                onClick={onToggleSplit}
                className="ws-menu-item"
                role="menuitem"
            >
                <span className="ws-menu-label">
                    <Columns size={14} className="ws-menu-icon primary" />
                    <span>{splitEnabled ? 'Salir de pantalla dividida' : 'Pantalla dividida'}</span>
                </span>
                <span className="ws-menu-kbd">Alt+S</span>
            </button>

            {splitEnabled && (
                <>
                    <button
                        type="button"
                        onClick={onToggleFocusedPane}
                        className="ws-menu-item"
                        role="menuitem"
                    >
                        <span className="ws-menu-label">
                            <ArrowLeftRight size={14} className="ws-menu-icon success" />
                            <span>Cambiar foco de panel</span>
                        </span>
                        <span className="ws-menu-kbd">Alt+X</span>
                    </button>
                    <button
                        type="button"
                        onClick={onSwapPanes}
                        className="ws-menu-item"
                        role="menuitem"
                    >
                        <span className="ws-menu-label">
                            <ArrowLeftRight size={14} className="ws-menu-icon primary" />
                            <span>Intercambiar paneles</span>
                        </span>
                    </button>
                </>
            )}

            <div className="ws-menu-divider" />

            <button
                type="button"
                onClick={onCloseOthers}
                className="ws-menu-item"
                role="menuitem"
            >
                <span className="ws-menu-label">
                    <X size={14} className="ws-menu-icon muted" />
                    <span>Cerrar otras pestañas</span>
                </span>
            </button>

            <button
                type="button"
                onClick={onCloseAll}
                className="ws-menu-item danger"
                role="menuitem"
            >
                <span className="ws-menu-label">
                    <X size={14} className="ws-menu-icon danger" />
                    <span>Cerrar todas</span>
                </span>
            </button>

            <div className="ws-menu-divider" />

            <button
                type="button"
                onClick={onOpenShortcuts}
                className="ws-menu-item primary"
                role="menuitem"
            >
                <span className="ws-menu-label">
                    <Keyboard size={14} className="ws-menu-icon primary" />
                    <span>Alt+1..9 · Alt+S · Alt+X · Alt+W</span>
                </span>
            </button>
        </div>
    );
}

/**
 * Menú contextual por clic derecho sobre una pestaña.
 */
export function TabContextMenu({
    contextMenu,
    split,
    canCloseTab,
    onReloadTab,
    onTogglePin,
    onOpenInSplit,
    onExitSplit,
    onCloseTab,
    onCloseOtherTabs,
    onCloseAllTabs,
    onCloseMenu,
}) {
    if (!contextMenu?.tab) return null;

    const tab = contextMenu.tab;
    const isLeft = split?.enabled && split.leftTabPath === tab.path;
    const isRight = split?.enabled && split.rightTabPath === tab.path;

    return (
        <div
            onClick={(e) => e.stopPropagation()}
            style={{ left: contextMenu.x, top: contextMenu.y }}
            className="ws-menu ws-menu-context"
            role="menu"
        >
            <button
                type="button"
                onClick={() => { onReloadTab(tab.path); onCloseMenu(); }}
                className="ws-menu-item"
                role="menuitem"
            >
                <span className="ws-menu-label">
                    <RotateCw size={14} className="ws-menu-icon primary" />
                    <span>Recargar pestaña</span>
                </span>
            </button>

            <button
                type="button"
                onClick={() => { onTogglePin(tab.path); onCloseMenu(); }}
                className="ws-menu-item"
                role="menuitem"
            >
                <span className="ws-menu-label">
                    {tab.pinned ? (
                        <>
                            <PinOff size={14} className="ws-menu-icon warning" />
                            <span>Desfijar pestaña</span>
                        </>
                    ) : (
                        <>
                            <Pin size={14} className="ws-menu-icon warning" />
                            <span>Fijar pestaña</span>
                        </>
                    )}
                </span>
            </button>

            <div className="ws-menu-divider" />

            {!split?.enabled ? (
                <button
                    type="button"
                    onClick={() => { onOpenInSplit(tab.path, 'right'); onCloseMenu(); }}
                    className="ws-menu-item primary"
                    role="menuitem"
                >
                    <span className="ws-menu-label">
                        <Columns size={14} className="ws-menu-icon primary" />
                        <span>Abrir en pantalla dividida</span>
                    </span>
                </button>
            ) : (
                <>
                    {!isLeft && (
                        <button
                            type="button"
                            onClick={() => { onOpenInSplit(tab.path, 'left'); onCloseMenu(); }}
                            className="ws-menu-item primary"
                            role="menuitem"
                        >
                            <span className="ws-menu-label">
                                <PanelLeft size={14} className="ws-menu-icon primary" />
                                <span>Mostrar en panel izquierdo</span>
                            </span>
                        </button>
                    )}
                    {!isRight && (
                        <button
                            type="button"
                            onClick={() => { onOpenInSplit(tab.path, 'right'); onCloseMenu(); }}
                            className="ws-menu-item primary"
                            role="menuitem"
                        >
                            <span className="ws-menu-label">
                                <PanelRight size={14} className="ws-menu-icon primary" />
                                <span>Mostrar en panel derecho</span>
                            </span>
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => { onExitSplit(); onCloseMenu(); }}
                        className="ws-menu-item"
                        role="menuitem"
                    >
                        <span className="ws-menu-label">
                            <X size={14} className="ws-menu-icon muted" />
                            <span>Salir de pantalla dividida</span>
                        </span>
                    </button>
                </>
            )}

            <div className="ws-menu-divider" />

            {!tab.pinned && canCloseTab && (
                <button
                    type="button"
                    onClick={() => { onCloseTab(tab.path); onCloseMenu(); }}
                    className="ws-menu-item"
                    role="menuitem"
                >
                    <span className="ws-menu-label">
                        <X size={14} className="ws-menu-icon muted" />
                        <span>Cerrar esta pestaña</span>
                    </span>
                </button>
            )}

            <button
                type="button"
                onClick={() => { onCloseOtherTabs(tab.path); onCloseMenu(); }}
                className="ws-menu-item"
                role="menuitem"
            >
                <span className="ws-menu-label">
                    <X size={14} className="ws-menu-icon muted" />
                    <span>Cerrar las demás</span>
                </span>
            </button>

            <button
                type="button"
                onClick={() => { onCloseAllTabs(); onCloseMenu(); }}
                className="ws-menu-item danger"
                role="menuitem"
            >
                <span className="ws-menu-label">
                    <X size={14} className="ws-menu-icon danger" />
                    <span>Cerrar todas</span>
                </span>
            </button>
        </div>
    );
}

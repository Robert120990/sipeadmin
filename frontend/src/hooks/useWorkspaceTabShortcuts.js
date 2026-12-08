import { useEffect, useRef } from 'react';

const isTypingTarget = (target) => {
    if (!target) return false;
    const tag = (target.tagName || '').toUpperCase();
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(target.isContentEditable);
};

const hasBlockingDialogOpen = () => {
    if (typeof document === 'undefined') return false;
    return Boolean(document.querySelector('.modal-overlay, [role="dialog"], .confirm-dialog-overlay'));
};

/**
 * Atajos globales de teclado para Workspace Tabs y Pantalla Dividida.
 * Diseñados para NO interferir con SO (Alt+Tab), navegador (Ctrl+Tab / Ctrl+W),
 * teclado LATAM/ES (AltGr), ni códigos ASCII (Alt+Numpad).
 */
export function useWorkspaceTabShortcuts({
    enabled,
    activateTabByIndex,
    activateLastTab,
    toggleLastUsedTab,
    activateAdjacentTab,
    closeActiveTab,
    reloadActiveTab,
    toggleSplitScreen,
    toggleFocusedPane,
    setShowAltHints,
}) {
    const altTimerRef = useRef(null);
    const actionsRef = useRef({});
    actionsRef.current = {
        activateTabByIndex,
        activateLastTab,
        toggleLastUsedTab,
        activateAdjacentTab,
        closeActiveTab,
        reloadActiveTab,
        toggleSplitScreen,
        toggleFocusedPane,
        setShowAltHints,
    };

    useEffect(() => {
        if (!enabled) {
            actionsRef.current.setShowAltHints?.(false);
            return undefined;
        }

        const clearAltHint = () => {
            if (altTimerRef.current) {
                clearTimeout(altTimerRef.current);
                altTimerRef.current = null;
            }
            actionsRef.current.setShowAltHints?.(false);
        };

        const handleKeyDown = (e) => {
            if (hasBlockingDialogOpen()) {
                clearAltHint();
                return;
            }

            // Mostrar badges numéricos 1..8 al mantener pulsado Alt izquierdo sin otras teclas
            if (e.key === 'Alt' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.location === 1) {
                if (altTimerRef.current) clearTimeout(altTimerRef.current);
                altTimerRef.current = setTimeout(() => {
                    actionsRef.current.setShowAltHints?.(true);
                }, 180);
                return;
            }

            // Guard estricta: solo Alt izquierdo (excluir AltGr en teclados ES/LATAM y Ctrl/Cmd)
            const isAltGraph = typeof e.getModifierState === 'function' && e.getModifierState('AltGraph');
            if (!e.altKey || e.ctrlKey || e.metaKey || isAltGraph) {
                return;
            }

            // Ignorar Numpad (Alt + Numpad en Windows se usa para códigos ASCII)
            if (e.location === 3 || (e.code && e.code.startsWith('Numpad'))) {
                return;
            }

            // Alt + 1..8 -> Ir a pestaña N
            if (!e.shiftKey && /^Digit[1-8]$/.test(e.code)) {
                e.preventDefault();
                e.stopPropagation();
                clearAltHint();
                const idx = Number(e.code.replace('Digit', '')) - 1;
                actionsRef.current.activateTabByIndex?.(idx);
                return;
            }

            // Alt + 9 -> Ir a la última pestaña abierta
            if (!e.shiftKey && e.code === 'Digit9') {
                e.preventDefault();
                e.stopPropagation();
                clearAltHint();
                actionsRef.current.activateLastTab?.();
                return;
            }

            // Alt + Q o Alt + Backquote -> Alternar última pestaña usada (MRU)
            if (!e.shiftKey && (e.code === 'KeyQ' || e.code === 'Backquote')) {
                e.preventDefault();
                e.stopPropagation();
                clearAltHint();
                actionsRef.current.toggleLastUsedTab?.();
                return;
            }

            // Alt + RePág / AvPág -> Pestaña anterior / siguiente
            if (!e.shiftKey && e.code === 'PageUp') {
                e.preventDefault();
                e.stopPropagation();
                clearAltHint();
                actionsRef.current.activateAdjacentTab?.(-1);
                return;
            }
            if (!e.shiftKey && e.code === 'PageDown') {
                e.preventDefault();
                e.stopPropagation();
                clearAltHint();
                actionsRef.current.activateAdjacentTab?.(1);
                return;
            }

            // Alt + Shift + Flecha Izq/Der (fuera de campos de texto) -> Pestaña anterior / siguiente
            if (e.shiftKey && !isTypingTarget(e.target) && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) {
                e.preventDefault();
                e.stopPropagation();
                clearAltHint();
                actionsRef.current.activateAdjacentTab?.(e.code === 'ArrowLeft' ? -1 : 1);
                return;
            }

            // Alt + W -> Cerrar pestaña activa
            if (!e.shiftKey && e.code === 'KeyW') {
                e.preventDefault();
                e.stopPropagation();
                clearAltHint();
                actionsRef.current.closeActiveTab?.();
                return;
            }

            // Alt + R -> Recargar solo la pestaña activa
            if (!e.shiftKey && e.code === 'KeyR') {
                e.preventDefault();
                e.stopPropagation();
                clearAltHint();
                actionsRef.current.reloadActiveTab?.();
                return;
            }

            // Alt + S -> Activar o salir de Pantalla Dividida (Split Screen)
            if (!e.shiftKey && e.code === 'KeyS') {
                e.preventDefault();
                e.stopPropagation();
                clearAltHint();
                actionsRef.current.toggleSplitScreen?.();
                return;
            }

            // Alt + X -> Alternar foco entre panel izquierdo y derecho en Split Screen
            if (!e.shiftKey && e.code === 'KeyX') {
                e.preventDefault();
                e.stopPropagation();
                clearAltHint();
                actionsRef.current.toggleFocusedPane?.();
            }
        };

        const handleKeyUp = (e) => {
            if (e.key === 'Alt') {
                clearAltHint();
            }
        };

        window.addEventListener('keydown', handleKeyDown, true);
        window.addEventListener('keyup', handleKeyUp, true);
        window.addEventListener('blur', clearAltHint);

        return () => {
            clearAltHint();
            window.removeEventListener('keydown', handleKeyDown, true);
            window.removeEventListener('keyup', handleKeyUp, true);
            window.removeEventListener('blur', clearAltHint);
        };
    }, [enabled]);
}

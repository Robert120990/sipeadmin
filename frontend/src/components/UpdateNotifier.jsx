import React, { useEffect, useRef, useState, useCallback } from 'react';
import { RefreshCw, AlertTriangle, Sparkles, X } from 'lucide-react';
import { markPostUpdateEmailPrompt } from '../utils/emailOnboardingUtils';

const CHECK_INTERVAL_MS = 3 * 60 * 1000; // Cada 3 minutos
const UPDATING_COOLDOWN_MS = 30 * 1000; // 30 segundos de enfriamiento tras aplicar actualización
const SESSION_UPDATING_KEY = 'sipeadmin_updating_to';
const SESSION_MINIMIZED_KEY = 'sipeadmin_update_minimized';

/**
 * UpdateNotifier
 * Detecta nuevas versiones comparando la versión local (inyectada por Vite)
 * con /version.json (o por nuevo Service Worker en espera).
 * En entorno de desarrollo (npm run dev / Vite HMR), permanece inactivo.
 * En producción, muestra una alerta no invasiva advirtiendo al usuario
 * que guarde sus cambios pendientes antes de proceder a actualizar.
 */
export default function UpdateNotifier() {
    const isDev = Boolean(import.meta.env.DEV);

    const [updateInfo, setUpdateInfo] = useState({
        available: false,
        newVersion: '',
        currentVersion: typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0.0',
        buildId: ''
    });
    const [isMinimized, setIsMinimized] = useState(() => {
        try {
            return sessionStorage.getItem(SESSION_MINIMIZED_KEY) === '1';
        } catch {
            return false;
        }
    });
    const [isUpdating, setIsUpdating] = useState(false);
    const busyRef = useRef(false);

    const checkVersion = useCallback(async () => {
        if (isDev || busyRef.current || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
        busyRef.current = true;
        try {
            const res = await fetch(`/version.json?t=${Date.now()}`, {
                cache: 'no-store',
                headers: { 'Cache-Control': 'no-cache' }
            });
            if (!res.ok) return;

            const remote = await res.json();
            const local = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : null;
            const localBuildId = typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : null;
            if (!local || !remote?.version) return;

            const versionMatches = remote.version === local;
            const buildMatches = !localBuildId || !remote.buildId || remote.buildId === localBuildId;

            // Si ya estamos en la misma versión y buildId que el servidor, limpiar flags de actualización
            if (versionMatches && buildMatches) {
                try {
                    sessionStorage.removeItem(SESSION_UPDATING_KEY);
                    sessionStorage.removeItem(SESSION_MINIMIZED_KEY);
                } catch {
                    // ignorar
                }
                setUpdateInfo(prev => prev.available ? { ...prev, available: false } : prev);
                return;
            }

            const releaseKey = remote.buildId ? `${remote.version}:${remote.buildId}` : remote.version;

            // Si el usuario ya pulsó "Actualizar ahora" hace menos de 30s para esta versión+build,
            // evitar re-mostrar inmediatamente durante la transición; si tras 30s sigue desactualizado, re-avisar.
            try {
                const rawGuard = sessionStorage.getItem(SESSION_UPDATING_KEY);
                if (rawGuard) {
                    let guard = null;
                    try {
                        guard = JSON.parse(rawGuard);
                    } catch {
                        guard = { key: rawGuard, ts: 0 };
                    }
                    if (guard && guard.key === releaseKey && guard.ts && (Date.now() - guard.ts) < UPDATING_COOLDOWN_MS) {
                        return;
                    }
                }
            } catch {
                // ignorar
            }

            // Detecta si la versión o buildId del servidor difiere de la instalada actualmente
            setUpdateInfo({
                available: true,
                newVersion: remote.version,
                currentVersion: local,
                buildId: remote.buildId || ''
            });
        } catch {
            // Silencioso ante fallas transitorias de red
        } finally {
            busyRef.current = false;
        }
    }, [isDev]);

    useEffect(() => {
        if (isDev) return;

        let cancelled = false;
        let activeReg = null;
        const onUpdateFound = () => {
            const newWorker = activeReg?.installing;
            if (newWorker) {
                newWorker.addEventListener('statechange', () => {
                    if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                        checkVersion();
                    }
                });
            }
        };

        // Escucha si un nuevo Service Worker entra en estado 'waiting'
        if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
            navigator.serviceWorker.getRegistration().then(reg => {
                if (cancelled || !reg) return;
                activeReg = reg;
                if (reg.waiting) {
                    checkVersion();
                }
                reg.addEventListener('updatefound', onUpdateFound);
            }).catch(() => {});
        }

        const onVisibility = () => {
            if (document.visibilityState === 'visible') {
                checkVersion();
            }
        };

        const onFocus = () => {
            checkVersion();
        };

        const initialTimer = setTimeout(checkVersion, 3000);
        const interval = setInterval(checkVersion, CHECK_INTERVAL_MS);

        document.addEventListener('visibilitychange', onVisibility);
        window.addEventListener('focus', onFocus);
        window.addEventListener('online', checkVersion);

        return () => {
            cancelled = true;
            if (activeReg) {
                activeReg.removeEventListener('updatefound', onUpdateFound);
            }
            clearTimeout(initialTimer);
            clearInterval(interval);
            document.removeEventListener('visibilitychange', onVisibility);
            window.removeEventListener('focus', onFocus);
            window.removeEventListener('online', checkVersion);
        };
    }, [isDev, checkVersion]);

    const handleMinimize = () => {
        setIsMinimized(true);
        try {
            sessionStorage.setItem(SESSION_MINIMIZED_KEY, '1');
        } catch {
            // ignorar
        }
    };

    const handleApplyUpdate = async () => {
        setIsUpdating(true);
        markPostUpdateEmailPrompt();
        try {
            if (updateInfo.newVersion) {
                const releaseKey = updateInfo.buildId ? `${updateInfo.newVersion}:${updateInfo.buildId}` : updateInfo.newVersion;
                sessionStorage.setItem(SESSION_UPDATING_KEY, JSON.stringify({ key: releaseKey, ts: Date.now() }));
            }

            if (typeof window !== 'undefined' && 'caches' in window) {
                const keys = await window.caches.keys();
                await Promise.all(keys.map((k) => window.caches.delete(k)));
            }

            if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
                const reg = await navigator.serviceWorker.getRegistration();
                if (reg) {
                    await reg.update().catch(() => {});
                    if (reg.waiting) {
                        await new Promise((resolve) => {
                            let settled = false;
                            const finish = () => {
                                if (!settled) {
                                    settled = true;
                                    navigator.serviceWorker.removeEventListener('controllerchange', finish);
                                    resolve();
                                }
                            };
                            navigator.serviceWorker.addEventListener('controllerchange', finish);
                            setTimeout(finish, 600);
                            reg.waiting.postMessage('CLEAR_CACHES_AND_SKIP_WAITING');
                            reg.waiting.postMessage('SKIP_WAITING');
                        });
                    } else {
                        await reg.unregister().catch(() => {});
                    }
                }
            }
        } catch (err) {
            console.warn('Error al activar nuevo Service Worker:', err);
        }

        // Forzar recarga limpia sin caché HTTP mediante parámetro temporal _reload (limpiado en main.jsx)
        setTimeout(() => {
            try {
                const url = new URL(window.location.href);
                url.searchParams.set('_reload', String(Date.now()));
                window.location.replace(url.toString());
            } catch {
                window.location.reload();
            }
        }, 250);
    };

    if (isDev || !updateInfo.available) return null;

    // Estado minimizado: Píldora flotante accesible y no invasiva
    if (isMinimized) {
        return (
            <button
                type="button"
                className="update-minimized-pill"
                onClick={() => setIsMinimized(false)}
                title="Haga clic para ver los detalles de la actualización"
            >
                <span className="update-pulse-dot" />
                <RefreshCw size={15} style={{ color: '#10b981' }} />
                <span>Actualización v{updateInfo.newVersion} disponible</span>
            </button>
        );
    }

    // Estado expandido: Alerta completa con advertencia de guardado
    return (
        <div className="update-alert-container">
            <div className="update-alert-card" role="alert" aria-live="polite">
                <div className="update-alert-header">
                    <div className="update-alert-title-wrap">
                        <div className="update-alert-icon">
                            <Sparkles size={18} />
                        </div>
                        <h4 className="update-alert-title">
                            ¡Nueva versión disponible!
                            <span className="update-version-badge">v{updateInfo.newVersion}</span>
                        </h4>
                    </div>
                    <button
                        type="button"
                        className="update-alert-close"
                        onClick={handleMinimize}
                        title="Minimizar notificación"
                        aria-label="Minimizar notificación"
                    >
                        <X size={17} />
                    </button>
                </div>

                <div className="update-alert-body">
                    <p style={{ margin: 0 }}>
                        Hay una nueva actualización del sistema lista para instalarse.
                    </p>

                    <div className="update-alert-warning">
                        <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
                        <p>
                            <strong>Atención:</strong> Si tiene información o formularios sin guardar en pantalla,
                            por favor <strong>guárdelos antes de actualizar</strong> para evitar perder sus cambios.
                        </p>
                    </div>
                </div>

                <div className="update-alert-actions">
                    <button
                        type="button"
                        className="update-btn-secondary"
                        onClick={handleMinimize}
                        disabled={isUpdating}
                    >
                        Recordar más tarde
                    </button>
                    <button
                        type="button"
                        className="update-btn-primary"
                        onClick={handleApplyUpdate}
                        disabled={isUpdating}
                    >
                        <RefreshCw size={14} className={isUpdating ? 'spin' : ''} />
                        {isUpdating ? 'Actualizando...' : 'Actualizar ahora'}
                    </button>
                </div>
            </div>
        </div>
    );
}

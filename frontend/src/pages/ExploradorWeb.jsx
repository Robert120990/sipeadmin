import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
    Globe, ArrowLeft, ArrowRight, RotateCw, Home, ExternalLink, PanelRightOpen,
    Star, Plus, X, Lock, AlertTriangle, ShieldAlert, Trash2, Copy, Check, ZoomIn, Clock
} from 'lucide-react';
import api from '../services/api';
import Modal from '../components/Modal';
import ColorIcon from '../components/ColorIcon';
import { useToast } from '../components/Toast';
import { useConfirm } from '../components/ConfirmDialog';
import {
    WEB_EXPLORER_PENDING_URL_KEY,
    WEB_EXPLORER_EVENT_OPEN_URL,
    normalizeBrowserUrl
} from '../utils/webExplorerUtils';

import { getStoredUser } from '../utils/auth';

const MAX_INNER_TABS = 6;
const MAX_HISTORY_ENTRIES = 16;

const PRESET_BOOKMARKS = [
    { id: 'preset-sipe-saas', title: 'SIPE SaaS (Facturación)', url: 'https://sys.sipesv.com', category: 'Interno' },
    { id: 'preset-dgehm', title: 'DGEHM El Salvador', url: 'https://www.dgehm.gob.sv', category: 'Combustible' },
    { id: 'preset-puma', title: 'Puma Energy', url: 'https://www.pumaenergy.com', category: 'Combustible' },
    { id: 'preset-mh', title: 'Ministerio de Hacienda SV', url: 'https://www.mh.gob.sv', category: 'Gobierno' },
    { id: 'preset-bcr', title: 'Banco Central de Reserva', url: 'https://www.bcr.gob.sv', category: 'Finanzas' },
    { id: 'preset-agricola', title: 'Banco Agrícola', url: 'https://www.bancoagricola.com', category: 'Bancos' },
    { id: 'preset-bac', title: 'BAC Credomatic SV', url: 'https://www.baccredomatic.com/es-sv', category: 'Bancos' },
    { id: 'preset-davivienda', title: 'Davivienda SV', url: 'https://www.davivienda.com.sv', category: 'Bancos' },
    { id: 'preset-promerica', title: 'Banco Promerica SV', url: 'https://www.promerica.com.sv', category: 'Bancos' }
];

const createInnerTab = (url = '', title = 'Nueva pestaña') => ({
    id: `wt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title,
    url,
    history: url ? [url] : [''],
    historyIndex: 0,
    zoom: 100
});

const getDomainLabel = (url) => {
    if (!url) return 'Inicio';
    try {
        return new URL(url).hostname.replace(/^www\./, '');
    } catch {
        return url.slice(0, 26);
    }
};

export default function ExploradorWeb() {
    const { addToast } = useToast();
    const { confirm } = useConfirm();
    const user = useMemo(() => getStoredUser(), []);
    const storageKey = `sipe_web_explorer_v1:${user?.id || user?.username || 'anon'}`;

    const [innerTabs, setInnerTabs] = useState(() => {
        try {
            const raw = localStorage.getItem(storageKey);
            const parsed = raw ? JSON.parse(raw) : null;
            if (Array.isArray(parsed?.tabs) && parsed.tabs.length > 0) {
                return parsed.tabs.slice(0, MAX_INNER_TABS).map((t) => ({
                    id: t.id || `wt-${Math.random().toString(36).slice(2, 7)}`,
                    title: t.title || getDomainLabel(t.url),
                    url: t.url || '',
                    history: Array.isArray(t.history) && t.history.length > 0 ? t.history : [t.url || ''],
                    historyIndex: Number.isInteger(t.historyIndex) ? Math.max(0, t.historyIndex) : 0,
                    zoom: [80, 90, 100, 110].includes(Number(t.zoom)) ? Number(t.zoom) : 100
                }));
            }
        } catch {
            /* ignorar cache corrupta */
        }
        return [createInnerTab('', 'Inicio · Marcadores')];
    });

    const [activeInnerTabId, setActiveInnerTabId] = useState(() => {
        try {
            const raw = localStorage.getItem(storageKey);
            const parsed = raw ? JSON.parse(raw) : null;
            if (parsed?.activeInnerTabId) return parsed.activeInnerTabId;
        } catch {
            /* ignorar */
        }
        return null;
    });

    const [customBookmarks, setCustomBookmarks] = useState(() => {
        try {
            const raw = localStorage.getItem(storageKey);
            const parsed = raw ? JSON.parse(raw) : null;
            return Array.isArray(parsed?.customBookmarks) ? parsed.customBookmarks : [];
        } catch {
            return [];
        }
    });

    const [recentHistory, setRecentHistory] = useState(() => {
        try {
            const raw = localStorage.getItem(storageKey);
            const parsed = raw ? JSON.parse(raw) : null;
            return Array.isArray(parsed?.recentHistory) ? parsed.recentHistory : [];
        } catch {
            return [];
        }
    });

    const activeTab = useMemo(() => {
        return innerTabs.find((t) => t.id === activeInnerTabId) || innerTabs[0];
    }, [innerTabs, activeInnerTabId]);

    const [addressInput, setAddressInput] = useState(activeTab?.url || '');
    const [probeStates, setProbeStates] = useState({});
    const [iframeLoadingMap, setIframeLoadingMap] = useState({});
    const [reloadSeedMap, setReloadSeedMap] = useState({});
    const [copiedUrl, setCopiedUrl] = useState(false);

    // Modal para guardar marcador
    const [bookmarkModalOpen, setBookmarkModalOpen] = useState(false);
    const [bookmarkForm, setBookmarkForm] = useState({ title: '', url: '', category: 'Mis sitios' });

    const mountedProbeUrlsRef = useRef(new Set());

    useEffect(() => {
        setAddressInput(activeTab?.url || '');
    }, [activeTab?.id, activeTab?.url]);

    useEffect(() => {
        try {
            localStorage.setItem(storageKey, JSON.stringify({
                tabs: innerTabs,
                activeInnerTabId: activeTab?.id || innerTabs[0]?.id,
                customBookmarks,
                recentHistory
            }));
        } catch {
            /* ignorar límite de storage */
        }
    }, [innerTabs, activeTab?.id, customBookmarks, recentHistory, storageKey]);

    const probeUrl = useCallback(async (url, { forceIframe = false } = {}) => {
        if (!url) return;
        setProbeStates((prev) => ({
            ...prev,
            [url]: { ...(prev[url] || {}), status: 'checking', forceIframe: forceIframe || Boolean(prev[url]?.forceIframe) }
        }));

        try {
            const res = await api.get('/web-explorer/check', { params: { url } });
            const data = res?.data || {};
            setProbeStates((prev) => ({
                ...prev,
                [url]: {
                    status: 'ready',
                    embeddable: Boolean(data.embeddable),
                    finalUrl: data.finalUrl || url,
                    blockReason: data.blockReason || null,
                    probeWarning: data.probeWarning || null,
                    xFrameOptions: data.xFrameOptions || null,
                    frameAncestors: data.frameAncestors || null,
                    forceIframe: forceIframe || Boolean(prev[url]?.forceIframe)
                }
            }));
            if (data.embeddable || forceIframe) {
                setIframeLoadingMap((prev) => ({ ...prev, [url]: true }));
                setTimeout(() => {
                    setIframeLoadingMap((prev) => ({ ...prev, [url]: false }));
                }, 2500);
            }
        } catch (err) {
            const status = err?.response?.status;
            const msg = err?.response?.data?.message || 'No se pudo verificar la URL.';
            if (status === 400 || status === 403) {
                setProbeStates((prev) => ({
                    ...prev,
                    [url]: {
                        status: 'blocked_policy',
                        embeddable: false,
                        finalUrl: url,
                        blockReason: msg,
                        forceIframe: false
                    }
                }));
                return;
            }
            setProbeStates((prev) => ({
                ...prev,
                [url]: {
                    status: 'ready',
                    embeddable: true,
                    finalUrl: url,
                    probeWarning: 'Verificación previa omitida; intentando carga directa en navegador.',
                    forceIframe: true
                }
            }));
        }
    }, []);

    // Verificar URLs restauradas al montar
    useEffect(() => {
        if (activeTab?.url && !mountedProbeUrlsRef.current.has(activeTab.url)) {
            mountedProbeUrlsRef.current.add(activeTab.url);
            probeUrl(activeTab.url);
        }
    }, [activeTab?.url, probeUrl]);

    const navigateTabTo = useCallback((rawInput, { titleHint = '', newInnerTab = false } = {}) => {
        const parsed = normalizeBrowserUrl(rawInput);
        if (!parsed.ok) {
            addToast(parsed.error, 'warning');
            return;
        }
        const targetUrl = parsed.url;
        const domainTitle = titleHint || getDomainLabel(targetUrl);

        setRecentHistory((prev) => {
            const filtered = prev.filter((item) => item.url !== targetUrl);
            return [{ url: targetUrl, title: domainTitle, visitedAt: new Date().toISOString() }, ...filtered].slice(0, MAX_HISTORY_ENTRIES);
        });

        if (newInnerTab && innerTabs.length < MAX_INNER_TABS) {
            const created = createInnerTab(targetUrl, domainTitle);
            setInnerTabs((prev) => [...prev, created]);
            setActiveInnerTabId(created.id);
        } else {
            const targetId = activeTab?.id;
            setInnerTabs((prev) => prev.map((t) => {
                if (t.id !== targetId) return t;
                const sliced = (t.history || ['']).slice(0, (t.historyIndex || 0) + 1);
                const nextHist = sliced[sliced.length - 1] === targetUrl ? sliced : [...sliced, targetUrl];
                return {
                    ...t,
                    url: targetUrl,
                    title: domainTitle,
                    history: nextHist,
                    historyIndex: nextHist.length - 1
                };
            }));
        }

        setAddressInput(targetUrl);
        mountedProbeUrlsRef.current.add(targetUrl);
        probeUrl(targetUrl);
    }, [activeTab?.id, addToast, innerTabs.length, probeUrl]);

    // Soportar apertura directa desde SplitScreenPicker (sessionStorage o CustomEvent)
    useEffect(() => {
        try {
            const pendingUrl = sessionStorage.getItem(WEB_EXPLORER_PENDING_URL_KEY);
            if (pendingUrl) {
                sessionStorage.removeItem(WEB_EXPLORER_PENDING_URL_KEY);
                navigateTabTo(pendingUrl);
            }
        } catch {
            /* ignorar */
        }

        const onExternalOpen = (ev) => {
            const url = ev?.detail?.url;
            if (url) {
                sessionStorage.removeItem(WEB_EXPLORER_PENDING_URL_KEY);
                navigateTabTo(url);
            }
        };
        window.addEventListener(WEB_EXPLORER_EVENT_OPEN_URL, onExternalOpen);
        return () => window.removeEventListener(WEB_EXPLORER_EVENT_OPEN_URL, onExternalOpen);
    }, [navigateTabTo]);

    const handleFormSubmit = (e) => {
        e.preventDefault();
        navigateTabTo(addressInput);
    };

    const handleGoHome = () => {
        setInnerTabs((prev) => prev.map((t) => {
            if (t.id !== activeTab.id) return t;
            const sliced = (t.history || ['']).slice(0, (t.historyIndex || 0) + 1);
            const nextHist = sliced[sliced.length - 1] === '' ? sliced : [...sliced, ''];
            return {
                ...t,
                url: '',
                title: 'Inicio · Marcadores',
                history: nextHist,
                historyIndex: nextHist.length - 1
            };
        }));
        setAddressInput('');
    };

    const handleHistoryStep = (delta) => {
        if (!activeTab) return;
        const nextIdx = activeTab.historyIndex + delta;
        if (nextIdx < 0 || nextIdx >= activeTab.history.length) return;
        const nextUrl = activeTab.history[nextIdx] || '';
        setInnerTabs((prev) => prev.map((t) => (
            t.id === activeTab.id
                ? {
                    ...t,
                    url: nextUrl,
                    title: nextUrl ? getDomainLabel(nextUrl) : 'Inicio · Marcadores',
                    historyIndex: nextIdx
                }
                : t
        )));
        setAddressInput(nextUrl);
        if (nextUrl) probeUrl(nextUrl);
    };

    const handleReloadPage = () => {
        if (!activeTab?.url) return;
        setReloadSeedMap((prev) => ({ ...prev, [activeTab.id]: (prev[activeTab.id] || 0) + 1 }));
        probeUrl(activeTab.url, { forceIframe: Boolean(probeStates[activeTab.url]?.forceIframe) });
    };

    const handleAddInnerTab = () => {
        if (innerTabs.length >= MAX_INNER_TABS) {
            addToast(`Máximo ${MAX_INNER_TABS} pestañas dentro del explorador.`, 'warning');
            return;
        }
        const newTab = createInnerTab('', 'Inicio · Marcadores');
        setInnerTabs((prev) => [...prev, newTab]);
        setActiveInnerTabId(newTab.id);
    };

    const handleCloseInnerTab = (tabId, e) => {
        e?.stopPropagation();
        if (innerTabs.length === 1) {
            handleGoHome();
            return;
        }
        const idx = innerTabs.findIndex((t) => t.id === tabId);
        const next = innerTabs.filter((t) => t.id !== tabId);
        setInnerTabs(next);
        if (activeTab?.id === tabId) {
            const fallback = next[Math.max(0, idx - 1)] || next[0];
            setActiveInnerTabId(fallback.id);
        }
    };

    const handleZoomChange = (val) => {
        const z = Number(val) || 100;
        setInnerTabs((prev) => prev.map((t) => (t.id === activeTab.id ? { ...t, zoom: z } : t)));
    };

    const openInDockedWindow = (urlToOpen) => {
        const target = urlToOpen || activeTab?.url;
        if (!target) return;
        const availW = window.screen?.availWidth || 1366;
        const availH = window.screen?.availHeight || 768;
        const availLeft = window.screen?.availLeft || 0;
        const availTop = window.screen?.availTop || 0;
        const width = Math.max(460, Math.round(availW * 0.5));
        const height = Math.max(540, availH - 40);
        const left = availLeft + (availW - width);
        const top = availTop + 20;
        const features = `popup=yes,noopener,noreferrer,width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`;
        const win = window.open(target, 'sipe_external_dock', features);
        if (!win) {
            addToast('Tu navegador bloqueó la ventana acoplada; habilita pop-ups para admin.sipesv.com o usa Nueva Pestaña.', 'warning', 4500);
        }
    };

    const openInNewBrowserTab = (urlToOpen) => {
        const target = urlToOpen || activeTab?.url;
        if (!target) return;
        window.open(target, '_blank', 'noopener,noreferrer');
    };

    const handleCopyUrl = async () => {
        if (!activeTab?.url) return;
        try {
            await navigator.clipboard.writeText(activeTab.url);
            setCopiedUrl(true);
            setTimeout(() => setCopiedUrl(false), 1800);
        } catch {
            addToast('No se pudo copiar la dirección.', 'warning');
        }
    };

    const openSaveBookmarkModal = () => {
        setBookmarkForm({
            title: activeTab?.url ? getDomainLabel(activeTab.url) : '',
            url: activeTab?.url || '',
            category: 'Mis sitios'
        });
        setBookmarkModalOpen(true);
    };

    const handleSaveBookmark = (e) => {
        e.preventDefault();
        const parsed = normalizeBrowserUrl(bookmarkForm.url);
        if (!parsed.ok) {
            addToast(parsed.error, 'warning');
            return;
        }
        const title = String(bookmarkForm.title || '').trim() || getDomainLabel(parsed.url);
        setCustomBookmarks((prev) => {
            const withoutSame = prev.filter((b) => b.url !== parsed.url);
            return [
                {
                    id: `bm-${Date.now()}`,
                    title,
                    url: parsed.url,
                    category: String(bookmarkForm.category || 'Mis sitios').trim() || 'Mis sitios'
                },
                ...withoutSame
            ];
        });
        setBookmarkModalOpen(false);
        addToast(`Marcador "${title}" guardado`, 'success');
    };

    const handleDeleteBookmark = async (bm, e) => {
        e?.stopPropagation();
        const ok = await confirm(`¿Eliminar el marcador "${bm.title}"?`, { variant: 'danger' });
        if (!ok) return;
        setCustomBookmarks((prev) => prev.filter((item) => item.id !== bm.id));
        addToast('Marcador eliminado', 'info');
    };

    const currentUrl = activeTab?.url || '';
    const probe = currentUrl ? probeStates[currentUrl] : null;
    const canGoBack = Boolean(activeTab && activeTab.historyIndex > 0);
    const canGoForward = Boolean(activeTab && activeTab.historyIndex < (activeTab.history?.length || 1) - 1);
    const zoomPct = activeTab?.zoom || 100;
    const zoomScale = zoomPct / 100;
    const showIframe = Boolean(currentUrl && probe && (probe.embeddable || probe.forceIframe) && probe.status !== 'blocked_policy');

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', height: 'calc(100vh - 142px)', minHeight: '500px' }}>
            {/* Header compacto */}
            <div className="page-header" style={{ marginBottom: 0, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <ColorIcon icon="flat-color-icons:globe" size={22} />
                    <div>
                        <h1 style={{ fontSize: '1.15rem', margin: 0, lineHeight: 1.2 }}>Explorador Web Externo</h1>
                        <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                            Consulta sitios y portales externos junto a tu trabajo sin salir de SIPE Admin
                        </span>
                    </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                    <button
                        type="button"
                        onClick={openSaveBookmarkModal}
                        className="btn-secondary"
                        style={{ height: '34px', padding: '0 0.7rem', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                        title="Guardar página o URL en Mis Marcadores"
                    >
                        <Star size={14} />
                        <span>Guardar marcador</span>
                    </button>
                </div>
            </div>

            {/* Pestañas internas del explorador */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexWrap: 'wrap' }}>
                {innerTabs.map((t) => {
                    const isAct = t.id === activeTab?.id;
                    return (
                        <button
                            key={t.id}
                            type="button"
                            onClick={() => setActiveInnerTabId(t.id)}
                            style={{
                                height: '30px',
                                padding: '0 0.55rem',
                                borderRadius: '6px',
                                border: `1px solid ${isAct ? 'var(--primary)' : 'var(--border)'}`,
                                background: isAct ? 'var(--bg-active, rgba(59,130,246,0.14))' : 'var(--card-bg)',
                                color: isAct ? 'var(--primary)' : 'var(--text-color)',
                                fontSize: '0.75rem',
                                fontWeight: isAct ? 700 : 500,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.35rem',
                                cursor: 'pointer',
                                maxWidth: '190px'
                            }}
                            title={t.url || 'Inicio · Marcadores'}
                        >
                            <Globe size={12} style={{ flexShrink: 0 }} />
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {t.title || 'Inicio'}
                            </span>
                            <span
                                role="button"
                                tabIndex={0}
                                onClick={(e) => handleCloseInnerTab(t.id, e)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') handleCloseInnerTab(t.id, e);
                                }}
                                style={{ display: 'inline-flex', alignItems: 'center', opacity: 0.7, paddingLeft: '2px' }}
                                title="Cerrar pestaña"
                            >
                                <X size={12} />
                            </span>
                        </button>
                    );
                })}
                {innerTabs.length < MAX_INNER_TABS && (
                    <button
                        type="button"
                        onClick={handleAddInnerTab}
                        className="btn-secondary"
                        style={{ height: '30px', width: '30px', padding: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                        title="Nueva pestaña en el explorador"
                    >
                        <Plus size={14} />
                    </button>
                )}
            </div>

            {/* Barra de navegación estilo navegador */}
            <div className="card glass" style={{ padding: '0.5rem 0.65rem', display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                    <button
                        type="button"
                        onClick={() => handleHistoryStep(-1)}
                        disabled={!canGoBack}
                        className="btn-secondary"
                        style={{ height: '34px', width: '32px', padding: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', opacity: canGoBack ? 1 : 0.45 }}
                        title="Atrás"
                    >
                        <ArrowLeft size={14} />
                    </button>
                    <button
                        type="button"
                        onClick={() => handleHistoryStep(1)}
                        disabled={!canGoForward}
                        className="btn-secondary"
                        style={{ height: '34px', width: '32px', padding: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', opacity: canGoForward ? 1 : 0.45 }}
                        title="Adelante"
                    >
                        <ArrowRight size={14} />
                    </button>
                    <button
                        type="button"
                        onClick={handleReloadPage}
                        disabled={!currentUrl}
                        className="btn-secondary"
                        style={{ height: '34px', width: '32px', padding: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', opacity: currentUrl ? 1 : 0.45 }}
                        title="Recargar página"
                    >
                        <RotateCw size={14} />
                    </button>
                    <button
                        type="button"
                        onClick={handleGoHome}
                        className="btn-secondary"
                        style={{ height: '34px', width: '32px', padding: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                        title="Ir a Inicio / Marcadores"
                    >
                        <Home size={14} />
                    </button>
                </div>

                <form onSubmit={handleFormSubmit} style={{ flex: '1 1 220px', display: 'flex', alignItems: 'center', gap: '0.35rem', minWidth: '180px' }}>
                    <div style={{ position: 'relative', flex: 1, display: 'flex', alignItems: 'center' }}>
                        <span style={{ position: 'absolute', left: '0.6rem', color: currentUrl.startsWith('https://') ? '#10b981' : 'var(--text-muted)', display: 'inline-flex' }}>
                            {currentUrl.startsWith('https://') ? <Lock size={13} /> : <Globe size={13} />}
                        </span>
                        <input
                            type="text"
                            value={addressInput}
                            onChange={(e) => setAddressInput(e.target.value)}
                            placeholder="Escribe una dirección web (ej. dgehm.gob.sv o https://...)"
                            style={{
                                width: '100%',
                                height: '34px',
                                paddingLeft: '1.85rem',
                                paddingRight: '2rem',
                                fontSize: '0.82rem',
                                borderRadius: '6px',
                                border: '1px solid var(--border)',
                                background: 'var(--bg-color)',
                                color: 'var(--text-color)'
                            }}
                        />
                        {currentUrl && (
                            <button
                                type="button"
                                onClick={handleCopyUrl}
                                style={{ position: 'absolute', right: '0.45rem', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', display: 'inline-flex' }}
                                title="Copiar URL"
                            >
                                {copiedUrl ? <Check size={13} color="#10b981" /> : <Copy size={13} />}
                            </button>
                        )}
                    </div>
                    <button
                        type="submit"
                        className="btn-primary"
                        style={{ height: '34px', padding: '0 0.85rem', fontSize: '0.8rem', fontWeight: 600 }}
                    >
                        Ir
                    </button>
                </form>

                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }} title="Escala visual para adaptar sitios en pantalla dividida">
                        <ZoomIn size={13} color="var(--text-muted)" />
                        <select
                            value={zoomPct}
                            onChange={(e) => handleZoomChange(e.target.value)}
                            style={{ height: '34px', fontSize: '0.76rem', padding: '0 0.35rem', borderRadius: '6px', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)' }}
                        >
                            <option value={80}>80%</option>
                            <option value={90}>90%</option>
                            <option value={100}>100%</option>
                            <option value={110}>110%</option>
                        </select>
                    </div>

                    {currentUrl && (
                        <>
                            <button
                                type="button"
                                onClick={() => openInDockedWindow(currentUrl)}
                                className="btn-secondary"
                                style={{ height: '34px', padding: '0 0.65rem', fontSize: '0.76rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                                title="Abrir en ventana acoplada a la mitad de la pantalla (ideal para bancos o portales bloqueados)"
                            >
                                <PanelRightOpen size={14} />
                                <span>Ventana acoplada</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => openInNewBrowserTab(currentUrl)}
                                className="btn-secondary"
                                style={{ height: '34px', padding: '0 0.6rem', fontSize: '0.76rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                                title="Abrir en pestaña externa del navegador"
                            >
                                <ExternalLink size={14} />
                            </button>
                        </>
                    )}
                </div>
            </div>

            {/* Área principal de contenido */}
            <div
                className="card glass"
                style={{
                    flex: 1,
                    minHeight: '360px',
                    padding: 0,
                    overflow: 'hidden',
                    display: 'flex',
                    flexDirection: 'column',
                    position: 'relative'
                }}
            >
                {!currentUrl ? (
                    <div style={{ padding: '1rem 1.25rem', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                        {/* Mis Marcadores */}
                        <div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem', flexWrap: 'wrap', gap: '0.4rem' }}>
                                <span style={{ fontSize: '0.76rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--primary)' }}>
                                    Mis Marcadores Guardados ({customBookmarks.length})
                                </span>
                                <button
                                    type="button"
                                    onClick={openSaveBookmarkModal}
                                    style={{ background: 'none', border: 'none', color: 'var(--primary)', fontSize: '0.76rem', fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}
                                >
                                    <Plus size={13} />
                                    Agregar sitio
                                </button>
                            </div>
                            {customBookmarks.length === 0 ? (
                                <div style={{ padding: '0.65rem 0.85rem', borderRadius: '6px', border: '1px dashed var(--border)', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                    Aún no has guardado sitios propios. Usa <b>Guardar marcador</b> o ingresa cualquier URL en la barra superior.
                                </div>
                            ) : (
                                <div className="form-grid form-grid-3" style={{ gap: '0.5rem' }}>
                                    {customBookmarks.map((bm) => (
                                        <div
                                            key={bm.id}
                                            onClick={() => navigateTabTo(bm.url, { titleHint: bm.title })}
                                            style={{
                                                padding: '0.55rem 0.7rem',
                                                borderRadius: '8px',
                                                border: '1px solid var(--border)',
                                                background: 'var(--bg-active, rgba(255,255,255,0.03))',
                                                cursor: 'pointer',
                                                display: 'flex',
                                                justifyContent: 'space-between',
                                                alignItems: 'center',
                                                gap: '0.5rem'
                                            }}
                                        >
                                            <div style={{ minWidth: 0 }}>
                                                <div style={{ fontSize: '0.82rem', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{bm.title}</div>
                                                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{getDomainLabel(bm.url)}</div>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={(e) => handleDeleteBookmark(bm, e)}
                                                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--danger, #ef4444)', padding: '2px' }}
                                                title="Eliminar marcador"
                                            >
                                                <Trash2 size={13} />
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* Accesos rápidos */}
                        <div>
                            <div style={{ fontSize: '0.76rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-muted)', marginBottom: '0.5rem' }}>
                                Portales de Productividad (Operaciones, Gobierno y Bancos)
                            </div>
                            <div className="form-grid form-grid-3" style={{ gap: '0.5rem' }}>
                                {PRESET_BOOKMARKS.map((preset) => (
                                    <button
                                        key={preset.id}
                                        type="button"
                                        onClick={() => navigateTabTo(preset.url, { titleHint: preset.title })}
                                        style={{
                                            textAlign: 'left',
                                            padding: '0.55rem 0.7rem',
                                            borderRadius: '8px',
                                            border: '1px solid var(--border)',
                                            background: 'var(--bg-color)',
                                            color: 'var(--text-color)',
                                            cursor: 'pointer',
                                            display: 'flex',
                                            flexDirection: 'column',
                                            gap: '0.15rem'
                                        }}
                                    >
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.35rem' }}>
                                            <span style={{ fontSize: '0.82rem', fontWeight: 600 }}>{preset.title}</span>
                                            <span style={{ fontSize: '0.66rem', padding: '0.1rem 0.35rem', borderRadius: '4px', background: 'rgba(59,130,246,0.14)', color: 'var(--primary)' }}>
                                                {preset.category}
                                            </span>
                                        </div>
                                        <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{getDomainLabel(preset.url)}</span>
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* Historial reciente */}
                        {recentHistory.length > 0 && (
                            <div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.76rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-muted)', marginBottom: '0.45rem' }}>
                                    <Clock size={13} />
                                    <span>Historial Reciente</span>
                                </div>
                                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                                    {recentHistory.slice(0, 8).map((item) => (
                                        <button
                                            key={item.url}
                                            type="button"
                                            onClick={() => navigateTabTo(item.url, { titleHint: item.title })}
                                            className="btn-secondary"
                                            style={{ height: '30px', padding: '0 0.65rem', fontSize: '0.75rem' }}
                                            title={item.url}
                                        >
                                            {item.title || getDomainLabel(item.url)}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                ) : (!probe || probe.status === 'checking') ? (
                    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', padding: '1.5rem', color: 'var(--text-muted)' }}>
                        <RotateCw size={22} className="spin" />
                        <span style={{ fontSize: '0.85rem' }}>Verificando compatibilidad de {getDomainLabel(currentUrl)}...</span>
                    </div>
                ) : showIframe ? (
                    <>
                        {(iframeLoadingMap[currentUrl] || probe.probeWarning) && (
                            <div style={{
                                padding: '0.3rem 0.7rem',
                                background: 'rgba(234,179,8,0.08)',
                                borderBottom: '1px solid var(--border)',
                                fontSize: '0.74rem',
                                color: 'var(--text-muted)',
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                gap: '0.5rem',
                                flexWrap: 'wrap'
                            }}>
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                                    <AlertTriangle size={13} color="#eab308" />
                                    {iframeLoadingMap[currentUrl]
                                        ? 'Cargando sitio externo... Si ves la pantalla en blanco, el portal bloquea incrustación directa.'
                                        : probe.probeWarning}
                                </span>
                                <button
                                    type="button"
                                    onClick={() => openInDockedWindow(probe.finalUrl || currentUrl)}
                                    style={{ background: 'none', border: 'none', color: 'var(--primary)', fontWeight: 600, fontSize: '0.74rem', cursor: 'pointer', textDecoration: 'underline' }}
                                >
                                    Abrir en Ventana Acoplada
                                </button>
                            </div>
                        )}
                        <div style={{ flex: 1, position: 'relative', overflow: 'hidden', background: '#fff' }}>
                            <iframe
                                key={`${activeTab.id}-${reloadSeedMap[activeTab.id] || 0}-${probe.finalUrl || currentUrl}`}
                                title={activeTab.title || getDomainLabel(currentUrl)}
                                src={probe.finalUrl || currentUrl}
                                onLoad={() => setIframeLoadingMap((prev) => ({ ...prev, [currentUrl]: false }))}
                                sandbox="allow-same-origin allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads"
                                referrerPolicy="no-referrer-when-downgrade"
                                style={{
                                    border: 0,
                                    width: `${100 / zoomScale}%`,
                                    height: `${100 / zoomScale}%`,
                                    transform: `scale(${zoomScale})`,
                                    transformOrigin: 'top left'
                                }}
                            />
                        </div>
                    </>
                ) : (
                    <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.5rem' }}>
                        <div style={{ maxWidth: '520px', width: '100%', padding: '1.25rem', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--bg-active, rgba(255,255,255,0.03))', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                                <ShieldAlert size={24} color="#f59e0b" />
                                <div>
                                    <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>Sitio protegido contra incrustación directa</div>
                                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{getDomainLabel(currentUrl)}</div>
                                </div>
                            </div>
                            <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-color)', lineHeight: 1.45 }}>
                                {probe.blockReason || 'Este sitio web bloquea la visualización dentro de un iframe por política de seguridad del proveedor (ej. portales bancarios o gubernamentales).'}
                            </p>
                            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.25rem' }}>
                                <button
                                    type="button"
                                    onClick={() => openInDockedWindow(probe.finalUrl || currentUrl)}
                                    className="btn-primary"
                                    style={{ height: '36px', padding: '0 0.9rem', fontSize: '0.82rem', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                                >
                                    <PanelRightOpen size={15} />
                                    <span>Abrir en Ventana Acoplada (Mitad Derecha)</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => openInNewBrowserTab(probe.finalUrl || currentUrl)}
                                    className="btn-secondary"
                                    style={{ height: '36px', padding: '0 0.85rem', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                                >
                                    <ExternalLink size={14} />
                                    <span>Nueva Pestaña</span>
                                </button>
                                {probe.status !== 'blocked_policy' && (
                                    <button
                                        type="button"
                                        onClick={() => setProbeStates((prev) => ({
                                            ...prev,
                                            [currentUrl]: { ...prev[currentUrl], forceIframe: true }
                                        }))}
                                        className="btn-secondary"
                                        style={{ height: '36px', padding: '0 0.75rem', fontSize: '0.76rem' }}
                                    >
                                        Intentar iframe
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>
                )}
            </div>

            <Modal
                isOpen={bookmarkModalOpen}
                onClose={() => setBookmarkModalOpen(false)}
                title="Guardar Marcador en Explorador Web"
                size="sm"
            >
                <form onSubmit={handleSaveBookmark} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    <div>
                        <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 600, marginBottom: '0.2rem' }}>Nombre</label>
                        <input
                            type="text"
                            required
                            value={bookmarkForm.title}
                            onChange={(e) => setBookmarkForm((p) => ({ ...p, title: e.target.value }))}
                            placeholder="Ej. Portal Ministerio de Hacienda"
                            style={{ width: '100%', height: '36px', padding: '0 0.65rem', borderRadius: '6px', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)' }}
                        />
                    </div>
                    <div>
                        <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 600, marginBottom: '0.2rem' }}>URL</label>
                        <input
                            type="text"
                            required
                            value={bookmarkForm.url}
                            onChange={(e) => setBookmarkForm((p) => ({ ...p, url: e.target.value }))}
                            placeholder="https://..."
                            style={{ width: '100%', height: '36px', padding: '0 0.65rem', borderRadius: '6px', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)' }}
                        />
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.25rem' }}>
                        <button type="button" onClick={() => setBookmarkModalOpen(false)} className="btn-secondary" style={{ height: '36px', padding: '0 0.9rem' }}>
                            Cancelar
                        </button>
                        <button type="submit" className="btn-primary" style={{ height: '36px', padding: '0 1rem' }}>
                            Guardar
                        </button>
                    </div>
                </form>
            </Modal>
        </div>
    );
}

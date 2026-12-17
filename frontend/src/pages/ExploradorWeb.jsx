import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
    Globe, ArrowLeft, ArrowRight, RotateCw, Home, ExternalLink, PanelRightOpen,
    Star, Plus, X, Lock, AlertTriangle, ShieldAlert, Trash2, Copy, Check, ZoomIn, Clock,
    Download, Upload, Monitor, Server, Eye, FileSpreadsheet, FileText, File, Cast, Layers, Search
} from 'lucide-react';
import api from '../services/api';
import { socket, syncSocketSession } from '../services/socket';
import Modal from '../components/Modal';
import ColorIcon from '../components/ColorIcon';
import { useToast } from '../components/Toast';
import { useConfirm } from '../components/ConfirmDialog';
import { getStoredUser } from '../utils/auth';
import {
    WEB_EXPLORER_PENDING_URL_KEY,
    WEB_EXPLORER_EVENT_OPEN_URL,
    normalizeBrowserUrl,
    resolveOmniboxInput,
    formatBytesHuman,
    getCapturePreviewKind
} from '../utils/webExplorerUtils';

const MAX_INNER_TABS = 6;
const MAX_HISTORY_ENTRIES = 16;
const MAX_SCREEN_CAPTURES = 12;

const SPECIAL_REMOTE_KEYS = new Set([
    'Enter', 'Backspace', 'Tab', 'Escape', 'Delete',
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
    'Home', 'End', 'PageUp', 'PageDown'
]);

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

const blobToBase64 = (blob) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('No se pudo leer el archivo.'));
    reader.readAsDataURL(blob);
});

const triggerBrowserSave = (blobUrl, filename) => {
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = filename || 'descarga';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
};

const clampRemoteViewport = (w, h) => ({
    width: Math.max(420, Math.min(1440, Math.round(Number(w) || 1024))),
    height: Math.max(340, Math.min(960, Math.round(Number(h) || 640)))
});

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

    // Estado del motor Navegador Remoto (169.58.207.115) vs Iframe
    const [remoteHealth, setRemoteHealth] = useState({ checked: false, online: false, configured: false });
    const [renderMode, setRenderMode] = useState('iframe'); // 'remote' | 'iframe'
    const [searchEngine, setSearchEngine] = useState(() => {
        try {
            const raw = localStorage.getItem(storageKey);
            const parsed = raw ? JSON.parse(raw) : null;
            if (parsed?.searchEngine === 'google' || parsed?.searchEngine === 'bing') {
                return parsed.searchEngine;
            }
        } catch {
            /* ignorar */
        }
        return 'bing';
    });
    const [remoteTabStates, setRemoteTabStates] = useState({}); // tabId -> { sessionId, ready, loading, url, title, canGoBack, canGoForward, error }

    // Captura de descargas (Pantalla y Servidor)
    const [showDownloadsPanel, setShowDownloadsPanel] = useState(false);
    const [downloadsTab, setDownloadsTab] = useState('screen');
    const [captureMode, setCaptureMode] = useState('both'); // 'screen' | 'server' | 'both'
    const [captureUrlInput, setCaptureUrlInput] = useState('');
    const [isCapturing, setIsCapturing] = useState(false);
    const [isDraggingFile, setIsDraggingFile] = useState(false);
    const [screenCaptures, setScreenCaptures] = useState([]);
    const [serverDownloads, setServerDownloads] = useState([]);
    const [loadingServerDownloads, setLoadingServerDownloads] = useState(false);

    // Visor en pantalla
    const [viewerItem, setViewerItem] = useState(null);
    const [viewerState, setViewerState] = useState({ loading: false, kind: 'binary', text: '', sheets: [], activeSheet: 0, error: null });

    // Modal para guardar marcador
    const [bookmarkModalOpen, setBookmarkModalOpen] = useState(false);
    const [bookmarkForm, setBookmarkForm] = useState({ title: '', url: '', category: 'Mis sitios' });

    const mountedProbeUrlsRef = useRef(new Set());
    const createdObjectUrlsRef = useRef(new Set());
    const fileInputRef = useRef(null);
    const canvasRef = useRef(null);
    const canvasWrapRef = useRef(null);
    const activeTabIdRef = useRef(activeTab?.id);
    activeTabIdRef.current = activeTab?.id;
    const captureModeRef = useRef(captureMode);
    captureModeRef.current = captureMode;
    const lastMouseMoveTsRef = useRef(0);
    const remoteTabStatesRef = useRef(remoteTabStates);
    remoteTabStatesRef.current = remoteTabStates;
    const activeRemoteTabsSetRef = useRef(new Set());

    useEffect(() => {
        const urlsRef = createdObjectUrlsRef.current;
        const remoteTabsRef = activeRemoteTabsSetRef.current;
        return () => {
            for (const tabId of remoteTabsRef) {
                socket.emit('remote_browser:stop', { tabId });
            }
            remoteTabsRef.clear();
            for (const u of urlsRef) {
                try { URL.revokeObjectURL(u); } catch { /* noop */ }
            }
            urlsRef.clear();
        };
    }, []);

    const fetchServerDownloads = useCallback(async () => {
        setLoadingServerDownloads(true);
        try {
            const res = await api.get('/web-explorer/downloads');
            setServerDownloads(Array.isArray(res?.data?.items) ? res.data.items : []);
        } catch {
            /* fallo silencioso en carga inicial */
        } finally {
            setLoadingServerDownloads(false);
        }
    }, []);

    useEffect(() => {
        syncSocketSession();
        fetchServerDownloads();
        api.get('/web-explorer/remote/status')
            .then((res) => {
                const d = res?.data || {};
                const online = Boolean(d.online);
                setRemoteHealth({ checked: true, online, configured: Boolean(d.configured) });
                if (online) {
                    setRenderMode('remote');
                }
            })
            .catch(() => {
                setRemoteHealth({ checked: true, online: false, configured: false });
            });
    }, [fetchServerDownloads]);

    useEffect(() => {
        const activeRemoteUrl = renderMode === 'remote' ? remoteTabStates[activeTab?.id]?.url : '';
        setAddressInput(activeRemoteUrl || activeTab?.url || '');
    }, [activeTab?.id, activeTab?.url, renderMode, remoteTabStates]);

    useEffect(() => {
        try {
            localStorage.setItem(storageKey, JSON.stringify({
                tabs: innerTabs,
                activeInnerTabId: activeTab?.id || innerTabs[0]?.id,
                customBookmarks,
                recentHistory,
                searchEngine
            }));
        } catch {
            /* ignorar límite de storage */
        }
    }, [innerTabs, activeTab?.id, customBookmarks, recentHistory, searchEngine, storageKey]);

    const registerObjectUrl = useCallback((blob) => {
        const objUrl = URL.createObjectURL(blob);
        createdObjectUrlsRef.current.add(objUrl);
        return objUrl;
    }, []);

    const openBlobInViewer = useCallback(async ({ filename, mimeType, sizeBytes, blob, objectUrl, sourceUrl = '', serverItem = null }) => {
        const kind = getCapturePreviewKind(filename, mimeType);
        const resolvedUrl = objectUrl || registerObjectUrl(blob);

        setViewerItem({
            filename,
            mimeType,
            sizeBytes: sizeBytes || blob?.size || 0,
            objectUrl: resolvedUrl,
            blob,
            sourceUrl,
            serverId: serverItem?.id || null
        });
        setViewerState({ loading: true, kind, text: '', sheets: [], activeSheet: 0, error: null });

        try {
            if (kind === 'text') {
                const rawText = await blob.text();
                let formatted = rawText;
                if (filename.toLowerCase().endsWith('.json') || mimeType.includes('json')) {
                    try {
                        formatted = JSON.stringify(JSON.parse(rawText), null, 2);
                    } catch {
                        /* dejar texto plano */
                    }
                }
                setViewerState({ loading: false, kind, text: formatted.slice(0, 200000), sheets: [], activeSheet: 0, error: null });
            } else if (kind === 'spreadsheet') {
                const XLSX = await import('xlsx');
                const arrBuf = await blob.arrayBuffer();
                const wb = XLSX.read(arrBuf, { type: 'array' });
                const sheets = wb.SheetNames.map((name) => {
                    const sheet = wb.Sheets[name];
                    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false }).slice(0, 250);
                    return { name, rows };
                });
                setViewerState({ loading: false, kind, text: '', sheets, activeSheet: 0, error: null });
            } else {
                setViewerState({ loading: false, kind, text: '', sheets: [], activeSheet: 0, error: null });
            }
        } catch (err) {
            setViewerState({ loading: false, kind: 'binary', text: '', sheets: [], activeSheet: 0, error: err?.message || 'No se pudo previsualizar este archivo.' });
        }
    }, [registerObjectUrl]);

    const addScreenCaptureEntry = useCallback(({ filename, mimeType, sizeBytes, blob, sourceUrl = '', serverId = null }) => {
        const objectUrl = registerObjectUrl(blob);
        const entry = {
            id: `sc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            filename,
            mimeType,
            sizeBytes: sizeBytes || blob.size,
            blob,
            objectUrl,
            sourceUrl,
            serverId,
            capturedAt: new Date().toISOString()
        };
        setScreenCaptures((prev) => [entry, ...prev].slice(0, MAX_SCREEN_CAPTURES));
        return entry;
    }, [registerObjectUrl]);

    const transferRemoteDownload = useCallback(async ({ sessionId, downloadId, filename, sourceUrl, mode = captureModeRef.current }) => {
        if (!sessionId || !downloadId) return;
        setIsCapturing(true);
        try {
            if (mode === 'screen') {
                const res = await api.post(
                    `/web-explorer/remote/downloads/${encodeURIComponent(downloadId)}/transfer`,
                    { sessionId, mode: 'screen', filename, sourceUrl },
                    { responseType: 'blob' }
                );
                const hdrName = res.headers?.['x-captured-filename'];
                const resolvedName = hdrName ? decodeURIComponent(hdrName) : (filename || 'descarga');
                const mimeType = res.headers?.['x-captured-mime'] || res.data?.type || 'application/octet-stream';
                const blob = res.data instanceof Blob ? res.data : new Blob([res.data], { type: mimeType });
                const entry = addScreenCaptureEntry({ filename: resolvedName, mimeType, sizeBytes: blob.size, blob, sourceUrl });
                setDownloadsTab('screen');
                setShowDownloadsPanel(true);
                addToast(`Descarga capturada en pantalla: ${entry.filename}`, 'success');
                openBlobInViewer(entry);
            } else {
                const res = await api.post(`/web-explorer/remote/downloads/${encodeURIComponent(downloadId)}/transfer`, {
                    sessionId,
                    mode,
                    filename,
                    sourceUrl
                });
                const item = res?.data?.item;
                await fetchServerDownloads();
                setShowDownloadsPanel(true);
                setDownloadsTab(mode === 'both' ? 'screen' : 'server');
                if (mode === 'both' && item) {
                    const fileRes = await api.get(`/web-explorer/downloads/${item.id}/file`, { responseType: 'blob' });
                    const blob = fileRes.data instanceof Blob ? fileRes.data : new Blob([fileRes.data], { type: item.mime_type });
                    const entry = addScreenCaptureEntry({
                        filename: item.original_filename,
                        mimeType: item.mime_type,
                        sizeBytes: item.size_bytes,
                        blob,
                        sourceUrl: item.source_url,
                        serverId: item.id
                    });
                    addToast(`Descarga capturada (Pantalla y Servidor): ${item.original_filename}`, 'success');
                    openBlobInViewer({ ...entry, serverItem: item });
                } else if (item) {
                    addToast(`Descarga guardada en el servidor: ${item.original_filename}`, 'success');
                }
            }
        } catch (err) {
            addToast(err?.response?.data?.message || 'Error al capturar la descarga remota.', 'error');
        } finally {
            setIsCapturing(false);
        }
    }, [addScreenCaptureEntry, addToast, fetchServerDownloads, openBlobInViewer]);

    // Listeners de Socket.io para Navegador Remoto (frames + estado + descargas)
    useEffect(() => {
        const handleFrame = async (payload) => {
            if (!payload || payload.tabId !== activeTabIdRef.current || !payload.frame) return;
            const canvas = canvasRef.current;
            if (!canvas) return;
            try {
                const blob = new Blob([payload.frame], { type: 'image/jpeg' });
                const bmp = await createImageBitmap(blob);
                if (canvas.width !== bmp.width || canvas.height !== bmp.height) {
                    canvas.width = bmp.width;
                    canvas.height = bmp.height;
                }
                const ctx = canvas.getContext('2d');
                if (ctx) {
                    ctx.drawImage(bmp, 0, 0);
                }
                bmp.close?.();
            } catch {
                /* ignorar frame corrupto */
            }
        };

        const handleReady = (payload) => {
            if (!payload?.tabId) return;
            activeRemoteTabsSetRef.current.add(payload.tabId);
            setRemoteTabStates((prev) => ({
                ...prev,
                [payload.tabId]: {
                    ...(prev[payload.tabId] || {}),
                    ready: true,
                    sessionId: payload.sessionId,
                    error: null
                }
            }));
        };

        const handleState = (payload) => {
            if (!payload?.tabId) return;
            setRemoteTabStates((prev) => ({
                ...prev,
                [payload.tabId]: {
                    ...(prev[payload.tabId] || {}),
                    ready: true,
                    sessionId: payload.sessionId || prev[payload.tabId]?.sessionId,
                    url: payload.url || '',
                    title: payload.title || '',
                    canGoBack: Boolean(payload.canGoBack),
                    canGoForward: Boolean(payload.canGoForward),
                    loading: Boolean(payload.loading),
                    error: null
                }
            }));
            if (payload.url) {
                setInnerTabs((prev) => prev.map((t) => (
                    t.id === payload.tabId
                        ? { ...t, url: payload.url, title: payload.title ? payload.title.slice(0, 32) : getDomainLabel(payload.url) }
                        : t
                )));
            }
        };

        const handleDownloadReady = (payload) => {
            if (!payload?.downloadId || !payload?.sessionId) return;
            transferRemoteDownload({
                sessionId: payload.sessionId,
                downloadId: payload.downloadId,
                filename: payload.filename,
                sourceUrl: payload.sourceUrl,
                mode: captureModeRef.current
            });
        };

        const handleError = (payload) => {
            if (!payload?.tabId) return;
            const msg = payload.message || 'Error en navegador remoto';
            setRemoteTabStates((prev) => ({
                ...prev,
                [payload.tabId]: {
                    ...(prev[payload.tabId] || {}),
                    loading: false,
                    error: msg
                }
            }));
            addToast(msg, 'warning');
        };

        const handleClosed = (payload) => {
            if (!payload?.tabId) return;
            activeRemoteTabsSetRef.current.delete(payload.tabId);
            setRemoteTabStates((prev) => ({
                ...prev,
                [payload.tabId]: {
                    ...(prev[payload.tabId] || {}),
                    ready: false,
                    loading: false
                }
            }));
        };

        socket.on('remote_browser:frame', handleFrame);
        socket.on('remote_browser:ready', handleReady);
        socket.on('remote_browser:state', handleState);
        socket.on('remote_browser:download_ready', handleDownloadReady);
        socket.on('remote_browser:error', handleError);
        socket.on('remote_browser:closed', handleClosed);

        return () => {
            socket.off('remote_browser:frame', handleFrame);
            socket.off('remote_browser:ready', handleReady);
            socket.off('remote_browser:state', handleState);
            socket.off('remote_browser:download_ready', handleDownloadReady);
            socket.off('remote_browser:error', handleError);
            socket.off('remote_browser:closed', handleClosed);
        };
    }, [addToast, transferRemoteDownload]);

    const startOrNavigateRemoteTab = useCallback((tabId, targetUrl) => {
        syncSocketSession();
        const rect = canvasWrapRef.current?.getBoundingClientRect();
        const vp = clampRemoteViewport(rect?.width || 1024, rect?.height || 640);
        const curState = remoteTabStatesRef.current[tabId];

        if (curState?.ready && curState?.sessionId) {
            setRemoteTabStates((prev) => ({
                ...prev,
                [tabId]: { ...(prev[tabId] || {}), loading: true, error: null }
            }));
            socket.emit('remote_browser:navigate', { tabId, url: targetUrl });
            return;
        }

        activeRemoteTabsSetRef.current.add(tabId);
        setRemoteTabStates((prev) => ({
            ...prev,
            [tabId]: { ...(prev[tabId] || {}), ready: false, loading: true, error: null }
        }));
        socket.emit('remote_browser:start', {
            tabId,
            url: targetUrl,
            width: vp.width,
            height: vp.height
        });
    }, []);

    // ResizeObserver para ajustar viewport del Chromium remoto al tamaño del panel (Split Screen o móvil)
    useEffect(() => {
        if (renderMode !== 'remote' || !activeTab?.url) return undefined;
        const wrap = canvasWrapRef.current;
        if (!wrap || typeof ResizeObserver === 'undefined') return undefined;

        let timer = null;
        const observer = new ResizeObserver((entries) => {
            const cr = entries[0]?.contentRect;
            if (!cr || cr.width < 200 || cr.height < 200) return;
            clearTimeout(timer);
            timer = setTimeout(() => {
                const tid = activeTabIdRef.current;
                if (remoteTabStatesRef.current[tid]?.ready) {
                    const vp = clampRemoteViewport(cr.width, cr.height);
                    socket.emit('remote_browser:resize', { tabId: tid, width: vp.width, height: vp.height });
                }
            }, 320);
        });
        observer.observe(wrap);
        return () => {
            clearTimeout(timer);
            observer.disconnect();
        };
    }, [renderMode, activeTab?.id, activeTab?.url]);

    // Si la pestaña activa tiene URL y está en modo remoto sin sesión iniciada, iniciarla automáticamente
    useEffect(() => {
        if (renderMode !== 'remote' || !activeTab?.id || !activeTab?.url) return;
        const st = remoteTabStatesRef.current[activeTab.id];
        if (!st || (!st.ready && !st.loading && !st.error)) {
            startOrNavigateRemoteTab(activeTab.id, activeTab.url);
        }
    }, [renderMode, activeTab?.id, activeTab?.url, startOrNavigateRemoteTab]);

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
                    isDownloadable: Boolean(data.isDownloadable),
                    suggestedFileName: data.suggestedFileName || null,
                    contentLength: data.contentLength || null,
                    contentType: data.contentType || null,
                    finalUrl: data.finalUrl || url,
                    blockReason: data.blockReason || null,
                    probeWarning: data.probeWarning || null,
                    xFrameOptions: data.xFrameOptions || null,
                    frameAncestors: data.frameAncestors || null,
                    forceIframe: forceIframe || Boolean(prev[url]?.forceIframe)
                }
            }));
            if (!data.isDownloadable && (data.embeddable || forceIframe)) {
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
                        isDownloadable: false,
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
                    isDownloadable: false,
                    finalUrl: url,
                    probeWarning: 'Verificación previa omitida; intentando carga directa en navegador.',
                    forceIframe: true
                }
            }));
        }
    }, []);

    useEffect(() => {
        if (renderMode === 'iframe' && activeTab?.url && !mountedProbeUrlsRef.current.has(activeTab.url)) {
            mountedProbeUrlsRef.current.add(activeTab.url);
            probeUrl(activeTab.url);
        }
    }, [renderMode, activeTab?.url, probeUrl]);

    const handleCaptureFromUrl = async (rawTargetUrl, mode = captureMode) => {
        const parsed = normalizeBrowserUrl(rawTargetUrl || captureUrlInput || activeTab?.url);
        if (!parsed.ok) {
            addToast(parsed.error, 'warning');
            return;
        }
        const targetUrl = parsed.url;
        setIsCapturing(true);

        try {
            if (mode === 'screen') {
                const res = await api.post(
                    '/web-explorer/downloads/capture-url',
                    { url: targetUrl, mode: 'screen' },
                    { responseType: 'blob' }
                );
                const hdrName = res.headers?.['x-captured-filename'];
                const filename = hdrName ? decodeURIComponent(hdrName) : getDomainLabel(targetUrl);
                const mimeType = res.headers?.['x-captured-mime'] || res.data?.type || 'application/octet-stream';
                const blob = res.data instanceof Blob ? res.data : new Blob([res.data], { type: mimeType });
                const entry = addScreenCaptureEntry({ filename, mimeType, sizeBytes: blob.size, blob, sourceUrl: targetUrl });
                setDownloadsTab('screen');
                setShowDownloadsPanel(true);
                addToast(`Capturado en pantalla: ${entry.filename}`, 'success');
                openBlobInViewer(entry);
            } else {
                const res = await api.post('/web-explorer/downloads/capture-url', { url: targetUrl, mode });
                const item = res?.data?.item;
                await fetchServerDownloads();
                setShowDownloadsPanel(true);
                setDownloadsTab(mode === 'both' ? 'screen' : 'server');

                if (mode === 'both' && item) {
                    const fileRes = await api.get(`/web-explorer/downloads/${item.id}/file`, { responseType: 'blob' });
                    const blob = fileRes.data instanceof Blob ? fileRes.data : new Blob([fileRes.data], { type: item.mime_type });
                    const entry = addScreenCaptureEntry({
                        filename: item.original_filename,
                        mimeType: item.mime_type,
                        sizeBytes: item.size_bytes,
                        blob,
                        sourceUrl: item.source_url,
                        serverId: item.id
                    });
                    addToast(`Guardado en servidor y pantalla: ${item.original_filename}`, 'success');
                    openBlobInViewer({ ...entry, serverItem: item });
                } else if (item) {
                    addToast(`Guardado en el servidor: ${item.original_filename}`, 'success');
                }
            }
            setCaptureUrlInput('');
        } catch (err) {
            let errMsg = err?.response?.data?.message || 'Error al capturar la descarga.';
            if (err?.response?.data instanceof Blob) {
                try {
                    const txt = await err.response.data.text();
                    const parsedErr = JSON.parse(txt);
                    if (parsedErr?.message) errMsg = parsedErr.message;
                } catch {
                    /* ignore */
                }
            }
            addToast(errMsg, 'error');
        } finally {
            setIsCapturing(false);
        }
    };

    const handleCaptureLocalFiles = useCallback(async (fileList, mode = captureMode) => {
        const files = Array.from(fileList || []);
        if (!files.length) return;
        setIsCapturing(true);
        try {
            for (const file of files) {
                if (file.size > 15 * 1024 * 1024) {
                    addToast(`"${file.name}" supera el máximo de 15 MB.`, 'warning');
                    continue;
                }

                let serverItem = null;
                if (mode === 'server' || mode === 'both') {
                    const base64Data = await blobToBase64(file);
                    const uploadRes = await api.post('/web-explorer/downloads/upload', {
                        filename: file.name,
                        mimeType: file.type || 'application/octet-stream',
                        base64Data,
                        sourceUrl: activeTab?.url || null
                    });
                    serverItem = uploadRes?.data?.item || null;
                }

                if (mode === 'screen' || mode === 'both') {
                    const entry = addScreenCaptureEntry({
                        filename: serverItem?.original_filename || file.name,
                        mimeType: serverItem?.mime_type || file.type || 'application/octet-stream',
                        sizeBytes: file.size,
                        blob: file,
                        sourceUrl: activeTab?.url || '',
                        serverId: serverItem?.id || null
                    });
                    setDownloadsTab('screen');
                    if (files.length === 1) {
                        openBlobInViewer({ ...entry, serverItem });
                    }
                } else {
                    setDownloadsTab('server');
                }
            }

            if (mode === 'server' || mode === 'both') {
                await fetchServerDownloads();
            }
            setShowDownloadsPanel(true);
            addToast(
                mode === 'screen'
                    ? `${files.length} archivo(s) capturado(s) en pantalla`
                    : mode === 'server'
                        ? `${files.length} archivo(s) guardado(s) en el servidor`
                        : `${files.length} archivo(s) capturado(s) en pantalla y servidor`,
                'success'
            );
        } catch (err) {
            addToast(err?.response?.data?.message || err?.message || 'Error al procesar archivo.', 'error');
        } finally {
            setIsCapturing(false);
        }
    }, [activeTab?.url, addScreenCaptureEntry, addToast, captureMode, fetchServerDownloads, openBlobInViewer]);

    const handlePromoteScreenToServer = async (entry) => {
        if (!entry?.blob) return;
        setIsCapturing(true);
        try {
            const base64Data = await blobToBase64(entry.blob);
            const res = await api.post('/web-explorer/downloads/upload', {
                filename: entry.filename,
                mimeType: entry.mimeType,
                base64Data,
                sourceUrl: entry.sourceUrl || null
            });
            const saved = res?.data?.item;
            setScreenCaptures((prev) => prev.map((sc) => (
                (sc.id === entry.id || sc.objectUrl === entry.objectUrl) ? { ...sc, serverId: saved?.id || true } : sc
            )));
            setViewerItem((prev) => (prev && prev.objectUrl === entry.objectUrl ? { ...prev, serverId: saved?.id || true } : prev));
            await fetchServerDownloads();
            addToast(`"${entry.filename}" guardado en el servidor`, 'success');
        } catch (err) {
            addToast(err?.response?.data?.message || 'No se pudo guardar en el servidor.', 'error');
        } finally {
            setIsCapturing(false);
        }
    };

    const handleOpenServerItemInScreen = async (item, { forceDownload = false } = {}) => {
        try {
            const res = await api.get(`/web-explorer/downloads/${item.id}/file`, {
                params: forceDownload ? { download: '1' } : undefined,
                responseType: 'blob'
            });
            const blob = res.data instanceof Blob ? res.data : new Blob([res.data], { type: item.mime_type });
            const objUrl = registerObjectUrl(blob);
            if (forceDownload) {
                triggerBrowserSave(objUrl, item.original_filename);
                return;
            }
            openBlobInViewer({
                filename: item.original_filename,
                mimeType: item.mime_type,
                sizeBytes: item.size_bytes,
                blob,
                objectUrl: objUrl,
                sourceUrl: item.source_url,
                serverItem: item
            });
        } catch (err) {
            addToast(err?.response?.data?.message || 'No se pudo abrir el archivo del servidor.', 'error');
        }
    };

    const handleDeleteServerDownload = async (item) => {
        const ok = await confirm(`¿Eliminar "${item.original_filename}" del servidor?`, { variant: 'danger' });
        if (!ok) return;
        try {
            await api.delete(`/web-explorer/downloads/${item.id}`);
            setServerDownloads((prev) => prev.filter((d) => d.id !== item.id));
            addToast('Archivo eliminado del servidor', 'info');
        } catch (err) {
            addToast(err?.response?.data?.message || 'No se pudo eliminar el archivo.', 'error');
        }
    };

    const handleRemoveScreenCapture = (entry) => {
        if (entry?.objectUrl) {
            try { URL.revokeObjectURL(entry.objectUrl); } catch { /* noop */ }
            createdObjectUrlsRef.current.delete(entry.objectUrl);
        }
        setScreenCaptures((prev) => prev.filter((sc) => sc.id !== entry.id));
    };

    const navigateTabTo = useCallback((rawInput, { titleHint = '', newInnerTab = false } = {}) => {
        const parsed = resolveOmniboxInput(rawInput, { searchEngine });
        if (!parsed.ok) {
            addToast(parsed.error, 'warning');
            return;
        }
        const targetUrl = parsed.url;
        const engineLabel = parsed.searchEngine === 'google' ? 'Google' : 'Bing';
        const domainTitle = titleHint || (parsed.isSearch ? `${engineLabel}: ${parsed.query.slice(0, 24)}` : getDomainLabel(targetUrl));

        setRecentHistory((prev) => {
            const filtered = prev.filter((item) => item.url !== targetUrl);
            return [{ url: targetUrl, title: domainTitle, visitedAt: new Date().toISOString() }, ...filtered].slice(0, MAX_HISTORY_ENTRIES);
        });

        let resolvedTabId = activeTab?.id;
        if (newInnerTab && innerTabs.length < MAX_INNER_TABS) {
            const created = createInnerTab(targetUrl, domainTitle);
            resolvedTabId = created.id;
            setInnerTabs((prev) => [...prev, created]);
            setActiveInnerTabId(created.id);
        } else {
            setInnerTabs((prev) => prev.map((t) => {
                if (t.id !== resolvedTabId) return t;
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

        if (renderMode === 'remote' && remoteHealth.online) {
            startOrNavigateRemoteTab(resolvedTabId, targetUrl);
        } else {
            mountedProbeUrlsRef.current.add(targetUrl);
            probeUrl(targetUrl);
        }
    }, [activeTab?.id, addToast, innerTabs.length, probeUrl, remoteHealth.online, renderMode, searchEngine, startOrNavigateRemoteTab]);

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
        if (activeTab?.id && remoteTabStates[activeTab.id]?.ready) {
            socket.emit('remote_browser:stop', { tabId: activeTab.id });
            activeRemoteTabsSetRef.current.delete(activeTab.id);
        }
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
        if (renderMode === 'remote' && remoteTabStates[activeTab.id]?.ready) {
            socket.emit('remote_browser:nav_action', {
                tabId: activeTab.id,
                action: delta < 0 ? 'back' : 'forward'
            });
            return;
        }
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
        if (renderMode === 'remote' && remoteHealth.online) {
            if (remoteTabStates[activeTab.id]?.ready) {
                socket.emit('remote_browser:nav_action', { tabId: activeTab.id, action: 'reload' });
            } else {
                startOrNavigateRemoteTab(activeTab.id, activeTab.url);
            }
            return;
        }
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
        if (remoteTabStates[tabId]?.ready) {
            socket.emit('remote_browser:stop', { tabId });
            activeRemoteTabsSetRef.current.delete(tabId);
        }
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

    const handleSwitchRenderMode = (nextMode) => {
        if (nextMode === 'remote' && !remoteHealth.online) {
            addToast('El servidor de navegador remoto (169.58.207.115) no está disponible en este momento.', 'warning');
            return;
        }
        setRenderMode(nextMode);
        if (nextMode === 'remote' && activeTab?.url) {
            startOrNavigateRemoteTab(activeTab.id, activeTab.url);
        } else if (nextMode === 'iframe' && activeTab?.url) {
            if (remoteTabStates[activeTab.id]?.ready) {
                socket.emit('remote_browser:stop', { tabId: activeTab.id });
                activeRemoteTabsSetRef.current.delete(activeTab.id);
            }
            probeUrl(activeTab.url);
        }
    };

    // Eventos de ratón y teclado para el <canvas> remoto
    const getRemoteCanvasCoords = (e) => {
        const canvas = canvasRef.current;
        if (!canvas) return { x: 0, y: 0 };
        const rect = canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return { x: 0, y: 0 };
        const scaleX = (canvas.width || rect.width) / rect.width;
        const scaleY = (canvas.height || rect.height) / rect.height;
        return {
            x: Math.max(0, Math.round((e.clientX - rect.left) * scaleX)),
            y: Math.max(0, Math.round((e.clientY - rect.top) * scaleY))
        };
    };

    const mapMouseButton = (btn) => (btn === 2 ? 'right' : btn === 1 ? 'middle' : 'left');

    const handleCanvasMouseMove = (e) => {
        const now = Date.now();
        if (now - lastMouseMoveTsRef.current < 40) return;
        lastMouseMoveTsRef.current = now;
        const { x, y } = getRemoteCanvasCoords(e);
        socket.emit('remote_browser:input', { tabId: activeTab.id, kind: 'mouse', action: 'move', x, y });
    };

    const handleCanvasMouseDown = (e) => {
        canvasRef.current?.focus();
        const { x, y } = getRemoteCanvasCoords(e);
        socket.emit('remote_browser:input', {
            tabId: activeTab.id,
            kind: 'mouse',
            action: 'down',
            x,
            y,
            button: mapMouseButton(e.button)
        });
    };

    const handleCanvasMouseUp = (e) => {
        const { x, y } = getRemoteCanvasCoords(e);
        socket.emit('remote_browser:input', {
            tabId: activeTab.id,
            kind: 'mouse',
            action: 'up',
            x,
            y,
            button: mapMouseButton(e.button)
        });
    };

    const handleCanvasDblClick = (e) => {
        const { x, y } = getRemoteCanvasCoords(e);
        socket.emit('remote_browser:input', {
            tabId: activeTab.id,
            kind: 'mouse',
            action: 'dblclick',
            x,
            y,
            button: 'left'
        });
    };

    const handleCanvasWheel = (e) => {
        e.preventDefault();
        socket.emit('remote_browser:input', {
            tabId: activeTab.id,
            kind: 'mouse',
            action: 'wheel',
            deltaX: Math.round(e.deltaX),
            deltaY: Math.round(e.deltaY)
        });
    };

    const handleCanvasKeyDown = (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
            return; // Dejar que onPaste maneje el pegado
        }
        if ((e.ctrlKey || e.metaKey) && ['a', 'c', 'x', 'z', 'y'].includes(e.key.toLowerCase())) {
            e.preventDefault();
            socket.emit('remote_browser:input', {
                tabId: activeTab.id,
                kind: 'key',
                action: 'press',
                key: `Control+${e.key.toLowerCase()}`
            });
            return;
        }
        if (SPECIAL_REMOTE_KEYS.has(e.key)) {
            e.preventDefault();
            socket.emit('remote_browser:input', {
                tabId: activeTab.id,
                kind: 'key',
                action: 'press',
                key: e.key
            });
            return;
        }
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
            e.preventDefault();
            socket.emit('remote_browser:input', {
                tabId: activeTab.id,
                kind: 'key',
                action: 'text',
                text: e.key
            });
        }
    };

    const handleCanvasPaste = (e) => {
        const text = e.clipboardData?.getData('text/plain');
        if (text) {
            e.preventDefault();
            socket.emit('remote_browser:input', {
                tabId: activeTab.id,
                kind: 'key',
                action: 'text',
                text
            });
        }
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
        const urlToCopy = activeTab?.url || addressInput;
        if (!urlToCopy) return;
        try {
            await navigator.clipboard.writeText(urlToCopy);
            setCopiedUrl(true);
            setTimeout(() => setCopiedUrl(false), 1800);
        } catch {
            addToast('No se pudo copiar la dirección.', 'warning');
        }
    };

    const openSaveBookmarkModal = () => {
        const urlNow = activeTab?.url || '';
        setBookmarkForm({
            title: urlNow ? getDomainLabel(urlNow) : '',
            url: urlNow,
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
    const activeRemoteState = activeTab ? remoteTabStates[activeTab.id] : null;
    const probe = currentUrl ? probeStates[currentUrl] : null;

    const canGoBack = renderMode === 'remote'
        ? Boolean(activeRemoteState?.canGoBack)
        : Boolean(activeTab && activeTab.historyIndex > 0);
    const canGoForward = renderMode === 'remote'
        ? Boolean(activeRemoteState?.canGoForward)
        : Boolean(activeTab && activeTab.historyIndex < (activeTab.history?.length || 1) - 1);

    const zoomPct = activeTab?.zoom || 100;
    const zoomScale = zoomPct / 100;
    const showDownloadPrompt = renderMode === 'iframe' && Boolean(currentUrl && probe && probe.isDownloadable && !probe.forceIframe && probe.status !== 'blocked_policy');
    const showIframe = renderMode === 'iframe' && Boolean(currentUrl && probe && !showDownloadPrompt && (probe.embeddable || probe.forceIframe) && probe.status !== 'blocked_policy');
    const totalCapturedCount = screenCaptures.length + serverDownloads.length;

    const renderFileKindIcon = (filename, mimeType) => {
        const kind = getCapturePreviewKind(filename, mimeType);
        if (kind === 'spreadsheet') return <FileSpreadsheet size={15} color="#10b981" />;
        if (kind === 'pdf' || kind === 'text') return <FileText size={15} color="#3b82f6" />;
        return <File size={15} color="var(--text-muted)" />;
    };

    return (
        <div
            onPaste={(e) => {
                if (!showDownloadsPanel) return;
                const pastedFiles = e.clipboardData?.files;
                if (pastedFiles && pastedFiles.length > 0) {
                    e.preventDefault();
                    handleCaptureLocalFiles(pastedFiles, captureMode);
                }
            }}
            style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '0.5rem',
                height: 'calc(100vh - 142px)',
                minHeight: '500px',
                width: '100%',
                minWidth: 0,
                overflowX: 'hidden'
            }}
        >
            {/* Header compacto */}
            <div className="page-header" style={{ marginBottom: 0, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0 }}>
                    <ColorIcon icon="flat-color-icons:globe" size={22} />
                    <div style={{ minWidth: 0 }}>
                        <h1 style={{ fontSize: '1.15rem', margin: 0, lineHeight: 1.2 }}>Explorador Web Externo</h1>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                            {remoteHealth.online
                                ? 'Motor Remoto en línea (sin bloqueos X-Frame) y captura automática de descargas'
                                : 'Navega portales externos y captura descargas hacia la pantalla o el servidor'}
                        </span>
                    </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                    {remoteHealth.checked && (
                        <div
                            style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                borderRadius: '6px',
                                border: '1px solid var(--border)',
                                overflow: 'hidden',
                                height: '32px'
                            }}
                            title="Elegir motor del explorador"
                        >
                            <button
                                type="button"
                                onClick={() => handleSwitchRenderMode('remote')}
                                disabled={!remoteHealth.online}
                                style={{
                                    height: '100%',
                                    padding: '0 0.55rem',
                                    border: 'none',
                                    fontSize: '0.74rem',
                                    fontWeight: 600,
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '0.3rem',
                                    cursor: remoteHealth.online ? 'pointer' : 'not-allowed',
                                    opacity: remoteHealth.online ? 1 : 0.45,
                                    background: renderMode === 'remote' ? 'var(--primary)' : 'var(--bg-color)',
                                    color: renderMode === 'remote' ? '#fff' : 'var(--text-color)'
                                }}
                            >
                                <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: remoteHealth.online ? '#10b981' : '#ef4444' }} />
                                <Cast size={12} />
                                <span>Remoto</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => handleSwitchRenderMode('iframe')}
                                style={{
                                    height: '100%',
                                    padding: '0 0.55rem',
                                    border: 'none',
                                    borderLeft: '1px solid var(--border)',
                                    fontSize: '0.74rem',
                                    fontWeight: 600,
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '0.3rem',
                                    cursor: 'pointer',
                                    background: renderMode === 'iframe' ? 'var(--primary)' : 'var(--bg-color)',
                                    color: renderMode === 'iframe' ? '#fff' : 'var(--text-color)'
                                }}
                            >
                                <Layers size={12} />
                                <span>Iframe</span>
                            </button>
                        </div>
                    )}
                    <button
                        type="button"
                        onClick={() => setShowDownloadsPanel((prev) => !prev)}
                        className={showDownloadsPanel ? 'btn-primary' : 'btn-secondary'}
                        style={{ height: '32px', padding: '0 0.65rem', fontSize: '0.76rem', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                        title="Capturar descargas por URL o archivo local hacia la pantalla o el servidor"
                    >
                        <Download size={14} />
                        <span>Descargas ({totalCapturedCount})</span>
                    </button>
                    <button
                        type="button"
                        onClick={openSaveBookmarkModal}
                        className="btn-secondary"
                        style={{ height: '32px', padding: '0 0.65rem', fontSize: '0.76rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                        title="Guardar página o URL en Mis Marcadores"
                    >
                        <Star size={14} />
                        <span>Marcador</span>
                    </button>
                </div>
            </div>

            {/* Pestañas internas del explorador */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexWrap: 'wrap', minWidth: 0 }}>
                {innerTabs.map((t) => {
                    const isAct = t.id === activeTab?.id;
                    return (
                        <button
                            key={t.id}
                            type="button"
                            onClick={() => setActiveInnerTabId(t.id)}
                            style={{
                                height: '28px',
                                padding: '0 0.5rem',
                                borderRadius: '6px',
                                border: `1px solid ${isAct ? 'var(--primary)' : 'var(--border)'}`,
                                background: isAct ? 'var(--bg-active, rgba(59,130,246,0.14))' : 'var(--card-bg)',
                                color: isAct ? 'var(--primary)' : 'var(--text-color)',
                                fontSize: '0.74rem',
                                fontWeight: isAct ? 700 : 500,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.3rem',
                                cursor: 'pointer',
                                maxWidth: '185px'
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
                        style={{ height: '28px', width: '28px', padding: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                        title="Nueva pestaña en el explorador"
                    >
                        <Plus size={14} />
                    </button>
                )}
            </div>

            {/* Barra de navegación estilo navegador (sin recorte horizontal) */}
            <div className="card glass" style={{ padding: '0.45rem 0.6rem', display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap', minWidth: 0 }}>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.2rem', flexShrink: 0 }}>
                    <button
                        type="button"
                        onClick={() => handleHistoryStep(-1)}
                        disabled={!canGoBack}
                        className="btn-secondary"
                        style={{ height: '32px', width: '30px', padding: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', opacity: canGoBack ? 1 : 0.45 }}
                        title="Atrás"
                    >
                        <ArrowLeft size={14} />
                    </button>
                    <button
                        type="button"
                        onClick={() => handleHistoryStep(1)}
                        disabled={!canGoForward}
                        className="btn-secondary"
                        style={{ height: '32px', width: '30px', padding: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', opacity: canGoForward ? 1 : 0.45 }}
                        title="Adelante"
                    >
                        <ArrowRight size={14} />
                    </button>
                    <button
                        type="button"
                        onClick={handleReloadPage}
                        disabled={!currentUrl}
                        className="btn-secondary"
                        style={{ height: '32px', width: '30px', padding: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', opacity: currentUrl ? 1 : 0.45 }}
                        title="Recargar página"
                    >
                        <RotateCw size={14} className={activeRemoteState?.loading ? 'spin' : undefined} />
                    </button>
                    <button
                        type="button"
                        onClick={handleGoHome}
                        className="btn-secondary"
                        style={{ height: '32px', width: '30px', padding: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                        title="Ir a Inicio / Marcadores"
                    >
                        <Home size={14} />
                    </button>
                </div>

                <form onSubmit={handleFormSubmit} style={{ flex: '1 1 200px', display: 'flex', alignItems: 'center', gap: '0.3rem', minWidth: '150px' }}>
                    <div style={{ position: 'relative', flex: 1, display: 'flex', alignItems: 'center', minWidth: 0 }}>
                        <span style={{ position: 'absolute', left: '0.55rem', color: (addressInput || '').startsWith('https://') ? '#10b981' : 'var(--text-muted)', display: 'inline-flex' }}>
                            {(addressInput || '').startsWith('https://') ? <Lock size={13} /> : <Globe size={13} />}
                        </span>
                        <input
                            type="text"
                            value={addressInput}
                            onChange={(e) => setAddressInput(e.target.value)}
                            placeholder="Buscar en la web o escribir dirección (ej. sys.sipesv.com)..."
                            style={{
                                width: '100%',
                                minWidth: 0,
                                height: '32px',
                                paddingLeft: '1.75rem',
                                paddingRight: '1.85rem',
                                fontSize: '0.8rem',
                                borderRadius: '6px',
                                border: '1px solid var(--border)',
                                background: 'var(--bg-color)',
                                color: 'var(--text-color)'
                            }}
                        />
                        {addressInput && (
                            <button
                                type="button"
                                onClick={handleCopyUrl}
                                style={{ position: 'absolute', right: '0.4rem', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', display: 'inline-flex' }}
                                title="Copiar URL"
                            >
                                {copiedUrl ? <Check size={13} color="#10b981" /> : <Copy size={13} />}
                            </button>
                        )}
                    </div>
                    <div
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '0.2rem', flexShrink: 0 }}
                        title="Buscador web predeterminado (Bing funciona sin bloqueos desde el navegador remoto)"
                    >
                        <Search size={13} color="var(--text-muted)" />
                        <select
                            value={searchEngine}
                            onChange={(e) => setSearchEngine(e.target.value)}
                            aria-label="Buscador web"
                            style={{ height: '32px', fontSize: '0.74rem', padding: '0 0.35rem', borderRadius: '6px', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)' }}
                        >
                            <option value="bing">Bing</option>
                            <option value="google">Google</option>
                        </select>
                    </div>
                    <button
                        type="submit"
                        className="btn-primary"
                        style={{ height: '32px', padding: '0 0.75rem', fontSize: '0.78rem', fontWeight: 600, flexShrink: 0 }}
                    >
                        Ir
                    </button>
                </form>

                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', flexWrap: 'wrap' }}>
                    {renderMode === 'iframe' && (
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }} title="Escala visual">
                            <ZoomIn size={13} color="var(--text-muted)" />
                            <select
                                value={zoomPct}
                                onChange={(e) => handleZoomChange(e.target.value)}
                                style={{ height: '32px', fontSize: '0.74rem', padding: '0 0.3rem', borderRadius: '6px', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)' }}
                            >
                                <option value={80}>80%</option>
                                <option value={90}>90%</option>
                                <option value={100}>100%</option>
                                <option value={110}>110%</option>
                            </select>
                        </div>
                    )}

                    {currentUrl && (
                        <>
                            <button
                                type="button"
                                disabled={isCapturing}
                                onClick={() => handleCaptureFromUrl(currentUrl, captureMode)}
                                className="btn-secondary"
                                style={{ height: '32px', padding: '0 0.55rem', fontSize: '0.74rem', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}
                                title="Capturar esta URL/archivo para la pantalla o el servidor"
                            >
                                <Download size={13} />
                                <span>Capturar URL</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => openInDockedWindow(currentUrl)}
                                className="btn-secondary"
                                style={{ height: '32px', padding: '0 0.55rem', fontSize: '0.74rem', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}
                                title="Abrir en ventana acoplada a la mitad de la pantalla"
                            >
                                <PanelRightOpen size={13} />
                                <span>Acoplada</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => openInNewBrowserTab(currentUrl)}
                                className="btn-secondary"
                                style={{ height: '32px', padding: '0 0.5rem', fontSize: '0.74rem', display: 'inline-flex', alignItems: 'center' }}
                                title="Abrir en pestaña nueva del navegador"
                            >
                                <ExternalLink size={13} />
                            </button>
                        </>
                    )}
                </div>
            </div>

            {/* Panel de Captura de Descargas (Para Pantalla o Servidor) */}
            {showDownloadsPanel && (
                <div
                    className="card glass"
                    onDragOver={(e) => {
                        e.preventDefault();
                        setIsDraggingFile(true);
                    }}
                    onDragLeave={() => setIsDraggingFile(false)}
                    onDrop={(e) => {
                        e.preventDefault();
                        setIsDraggingFile(false);
                        if (e.dataTransfer?.files?.length) {
                            handleCaptureLocalFiles(e.dataTransfer.files, captureMode);
                        }
                    }}
                    style={{
                        padding: '0.6rem 0.8rem',
                        border: isDraggingFile ? '2px dashed var(--primary)' : '1px solid rgba(59,130,246,0.35)',
                        background: isDraggingFile ? 'rgba(59,130,246,0.08)' : undefined,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.5rem',
                        maxHeight: '285px',
                        overflowY: 'auto'
                    }}
                >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', flexWrap: 'wrap' }}>
                            <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--primary)', textTransform: 'uppercase' }}>
                                Capturar hacia:
                            </span>
                            {[
                                { id: 'screen', label: 'Solo Pantalla', icon: Monitor },
                                { id: 'server', label: 'Servidor', icon: Server },
                                { id: 'both', label: 'Pantalla + Servidor', icon: Download }
                            ].map((opt) => {
                                const IconOpt = opt.icon;
                                const active = captureMode === opt.id;
                                return (
                                    <button
                                        key={opt.id}
                                        type="button"
                                        onClick={() => setCaptureMode(opt.id)}
                                        style={{
                                            height: '26px',
                                            padding: '0 0.5rem',
                                            borderRadius: '5px',
                                            border: `1px solid ${active ? 'var(--primary)' : 'var(--border)'}`,
                                            background: active ? 'var(--primary)' : 'var(--bg-color)',
                                            color: active ? '#fff' : 'var(--text-color)',
                                            fontSize: '0.7rem',
                                            fontWeight: 600,
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            gap: '0.25rem',
                                            cursor: 'pointer'
                                        }}
                                    >
                                        <IconOpt size={11} />
                                        <span>{opt.label}</span>
                                    </button>
                                );
                            })}
                        </div>

                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                            <button
                                type="button"
                                onClick={() => setDownloadsTab('screen')}
                                className={downloadsTab === 'screen' ? 'btn-primary' : 'btn-secondary'}
                                style={{ height: '26px', padding: '0 0.55rem', fontSize: '0.7rem' }}
                            >
                                En Pantalla ({screenCaptures.length})
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    setDownloadsTab('server');
                                    fetchServerDownloads();
                                }}
                                className={downloadsTab === 'server' ? 'btn-primary' : 'btn-secondary'}
                                style={{ height: '26px', padding: '0 0.55rem', fontSize: '0.7rem' }}
                            >
                                Servidor ({serverDownloads.length})
                            </button>
                            <button
                                type="button"
                                onClick={() => setShowDownloadsPanel(false)}
                                className="btn-secondary"
                                style={{ height: '26px', width: '26px', padding: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                                title="Ocultar panel de descargas"
                            >
                                <X size={12} />
                            </button>
                        </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                        <form
                            onSubmit={(e) => {
                                e.preventDefault();
                                handleCaptureFromUrl(captureUrlInput, captureMode);
                            }}
                            style={{ flex: '1 1 220px', display: 'flex', gap: '0.3rem', minWidth: '160px' }}
                        >
                            <input
                                type="text"
                                value={captureUrlInput}
                                onChange={(e) => setCaptureUrlInput(e.target.value)}
                                placeholder="Enlace directo de descarga (PDF, Excel, CSV, XML, ZIP)..."
                                style={{
                                    flex: 1,
                                    minWidth: 0,
                                    height: '30px',
                                    padding: '0 0.55rem',
                                    fontSize: '0.76rem',
                                    borderRadius: '6px',
                                    border: '1px solid var(--border)',
                                    background: 'var(--bg-color)',
                                    color: 'var(--text-color)'
                                }}
                            />
                            <button
                                type="submit"
                                disabled={isCapturing}
                                className="btn-primary"
                                style={{ height: '30px', padding: '0 0.65rem', fontSize: '0.74rem', fontWeight: 600 }}
                            >
                                {isCapturing ? 'Capturando...' : 'Capturar enlace'}
                            </button>
                        </form>

                        <input
                            ref={fileInputRef}
                            type="file"
                            multiple
                            style={{ display: 'none' }}
                            onChange={(e) => {
                                if (e.target.files?.length) {
                                    handleCaptureLocalFiles(e.target.files, captureMode);
                                    e.target.value = '';
                                }
                            }}
                        />
                        <button
                            type="button"
                            disabled={isCapturing}
                            onClick={() => fileInputRef.current?.click()}
                            className="btn-secondary"
                            style={{ height: '30px', padding: '0 0.65rem', fontSize: '0.74rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                            title="También puedes arrastrar aquí un archivo o presionar Ctrl+V"
                        >
                            <Upload size={12} />
                            <span>Subir / Arrastrar</span>
                        </button>
                    </div>

                    {downloadsTab === 'screen' ? (
                        screenCaptures.length === 0 ? (
                            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', padding: '0.25rem 0' }}>
                                No hay archivos capturados en pantalla aún. Cualquier descarga en Navegador Remoto se capturará aquí automáticamente.
                            </div>
                        ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                                {screenCaptures.map((sc) => (
                                    <div
                                        key={sc.id}
                                        style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'space-between',
                                            gap: '0.45rem',
                                            flexWrap: 'wrap',
                                            padding: '0.3rem 0.5rem',
                                            borderRadius: '6px',
                                            border: '1px solid var(--border)',
                                            background: 'var(--bg-color)'
                                        }}
                                    >
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', minWidth: 0, flex: '1 1 180px' }}>
                                            {renderFileKindIcon(sc.filename, sc.mimeType)}
                                            <div style={{ minWidth: 0 }}>
                                                <div style={{ fontSize: '0.76rem', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                                    {sc.filename}
                                                </div>
                                                <div style={{ fontSize: '0.66rem', color: 'var(--text-muted)' }}>
                                                    {formatBytesHuman(sc.sizeBytes)} · {sc.serverId ? 'Pantalla + Servidor' : 'Solo Pantalla'}
                                                </div>
                                            </div>
                                        </div>
                                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', flexWrap: 'wrap' }}>
                                            <button
                                                type="button"
                                                onClick={() => openBlobInViewer(sc)}
                                                className="btn-primary"
                                                style={{ height: '26px', padding: '0 0.5rem', fontSize: '0.7rem', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}
                                            >
                                                <Eye size={11} />
                                                <span>Ver</span>
                                            </button>
                                            {!sc.serverId && (
                                                <button
                                                    type="button"
                                                    disabled={isCapturing}
                                                    onClick={() => handlePromoteScreenToServer(sc)}
                                                    className="btn-secondary"
                                                    style={{ height: '26px', padding: '0 0.5rem', fontSize: '0.7rem', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}
                                                >
                                                    <Server size={11} />
                                                    <span>Guardar</span>
                                                </button>
                                            )}
                                            <button
                                                type="button"
                                                onClick={() => triggerBrowserSave(sc.objectUrl, sc.filename)}
                                                className="btn-secondary"
                                                style={{ height: '26px', padding: '0 0.45rem', fontSize: '0.7rem' }}
                                                title="Descargar copia"
                                            >
                                                <Download size={11} />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleRemoveScreenCapture(sc)}
                                                className="btn-secondary"
                                                style={{ height: '26px', padding: '0 0.4rem', color: 'var(--danger, #ef4444)' }}
                                                title="Quitar"
                                            >
                                                <X size={11} />
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )
                    ) : loadingServerDownloads ? (
                        <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', padding: '0.25rem 0' }}>
                            Cargando descargas del servidor...
                        </div>
                    ) : serverDownloads.length === 0 ? (
                        <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', padding: '0.25rem 0' }}>
                            No tienes descargas almacenadas en el servidor aún.
                        </div>
                    ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                            {serverDownloads.map((item) => (
                                <div
                                    key={item.id}
                                    style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'space-between',
                                        gap: '0.45rem',
                                        flexWrap: 'wrap',
                                        padding: '0.3rem 0.5rem',
                                        borderRadius: '6px',
                                        border: '1px solid var(--border)',
                                        background: 'var(--bg-color)'
                                    }}
                                >
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', minWidth: 0, flex: '1 1 180px' }}>
                                        {renderFileKindIcon(item.original_filename, item.mime_type)}
                                        <div style={{ minWidth: 0 }}>
                                            <div style={{ fontSize: '0.76rem', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                                {item.original_filename}
                                            </div>
                                            <div style={{ fontSize: '0.66rem', color: 'var(--text-muted)' }}>
                                                {formatBytesHuman(item.size_bytes)} · {item.source_url ? getDomainLabel(item.source_url) : 'Local'} · {new Date(item.created_at).toLocaleString()}
                                            </div>
                                        </div>
                                    </div>
                                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', flexWrap: 'wrap' }}>
                                        <button
                                            type="button"
                                            onClick={() => handleOpenServerItemInScreen(item)}
                                            className="btn-primary"
                                            style={{ height: '26px', padding: '0 0.5rem', fontSize: '0.7rem', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}
                                        >
                                            <Eye size={11} />
                                            <span>Ver</span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => handleOpenServerItemInScreen(item, { forceDownload: true })}
                                            className="btn-secondary"
                                            style={{ height: '26px', padding: '0 0.45rem', fontSize: '0.7rem' }}
                                            title="Descargar copia"
                                        >
                                            <Download size={11} />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => handleDeleteServerDownload(item)}
                                            className="btn-secondary"
                                            style={{ height: '26px', padding: '0 0.4rem', color: 'var(--danger, #ef4444)' }}
                                            title="Eliminar del servidor"
                                        >
                                            <Trash2 size={11} />
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {/* Área principal de contenido */}
            <div
                ref={canvasWrapRef}
                className="card glass"
                style={{
                    flex: 1,
                    minHeight: '320px',
                    padding: 0,
                    overflow: 'hidden',
                    display: 'flex',
                    flexDirection: 'column',
                    position: 'relative',
                    minWidth: 0
                }}
            >
                {!currentUrl ? (
                    <div style={{ padding: '1rem 1.2rem', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
                        <div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.45rem', flexWrap: 'wrap', gap: '0.4rem' }}>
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
                                <div style={{ padding: '0.6rem 0.8rem', borderRadius: '6px', border: '1px dashed var(--border)', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                                    Aún no has guardado sitios propios. Usa <b>Marcador</b> o ingresa cualquier URL en la barra superior.
                                </div>
                            ) : (
                                <div className="form-grid form-grid-3" style={{ gap: '0.5rem' }}>
                                    {customBookmarks.map((bm) => (
                                        <div
                                            key={bm.id}
                                            onClick={() => navigateTabTo(bm.url, { titleHint: bm.title })}
                                            style={{
                                                padding: '0.5rem 0.65rem',
                                                borderRadius: '8px',
                                                border: '1px solid var(--border)',
                                                background: 'var(--bg-active, rgba(255,255,255,0.03))',
                                                cursor: 'pointer',
                                                display: 'flex',
                                                justifyContent: 'space-between',
                                                alignItems: 'center',
                                                gap: '0.45rem'
                                            }}
                                        >
                                            <div style={{ minWidth: 0 }}>
                                                <div style={{ fontSize: '0.8rem', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{bm.title}</div>
                                                <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{getDomainLabel(bm.url)}</div>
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

                        <div>
                            <div style={{ fontSize: '0.76rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-muted)', marginBottom: '0.45rem' }}>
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
                                            padding: '0.5rem 0.65rem',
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
                                            <span style={{ fontSize: '0.8rem', fontWeight: 600 }}>{preset.title}</span>
                                            <span style={{ fontSize: '0.64rem', padding: '0.1rem 0.35rem', borderRadius: '4px', background: 'rgba(59,130,246,0.14)', color: 'var(--primary)' }}>
                                                {preset.category}
                                            </span>
                                        </div>
                                        <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{getDomainLabel(preset.url)}</span>
                                    </button>
                                ))}
                            </div>
                        </div>

                        {recentHistory.length > 0 && (
                            <div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.76rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-muted)', marginBottom: '0.4rem' }}>
                                    <Clock size={13} />
                                    <span>Historial Reciente</span>
                                </div>
                                <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                                    {recentHistory.slice(0, 8).map((item) => (
                                        <button
                                            key={item.url}
                                            type="button"
                                            onClick={() => navigateTabTo(item.url, { titleHint: item.title })}
                                            className="btn-secondary"
                                            style={{ height: '28px', padding: '0 0.6rem', fontSize: '0.74rem' }}
                                            title={item.url}
                                        >
                                            {item.title || getDomainLabel(item.url)}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                ) : renderMode === 'remote' ? (
                    <div style={{ flex: 1, position: 'relative', display: 'flex', flexDirection: 'column', overflow: 'hidden', background: '#111827' }}>
                        {activeRemoteState?.loading && (
                            <div style={{
                                position: 'absolute',
                                top: 0,
                                left: 0,
                                right: 0,
                                zIndex: 4,
                                padding: '0.25rem 0.65rem',
                                background: 'rgba(15, 23, 42, 0.85)',
                                borderBottom: '1px solid var(--border)',
                                fontSize: '0.72rem',
                                color: '#93c5fd',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.4rem'
                            }}>
                                <RotateCw size={12} className="spin" />
                                <span>Cargando {getDomainLabel(currentUrl)} en navegador remoto...</span>
                            </div>
                        )}
                        {activeRemoteState?.error && (
                            <div style={{
                                position: 'absolute',
                                bottom: '0.75rem',
                                left: '0.75rem',
                                right: '0.75rem',
                                zIndex: 5,
                                padding: '0.5rem 0.75rem',
                                borderRadius: '6px',
                                background: 'rgba(127, 29, 29, 0.92)',
                                color: '#fecaca',
                                fontSize: '0.76rem',
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                gap: '0.5rem',
                                flexWrap: 'wrap'
                            }}>
                                <span>{activeRemoteState.error}</span>
                                <button
                                    type="button"
                                    onClick={() => startOrNavigateRemoteTab(activeTab.id, currentUrl)}
                                    className="btn-secondary"
                                    style={{ height: '28px', padding: '0 0.6rem', fontSize: '0.72rem' }}
                                >
                                    Reintentar
                                </button>
                            </div>
                        )}
                        <canvas
                            ref={canvasRef}
                            tabIndex={0}
                            onMouseMove={handleCanvasMouseMove}
                            onMouseDown={handleCanvasMouseDown}
                            onMouseUp={handleCanvasMouseUp}
                            onDoubleClick={handleCanvasDblClick}
                            onWheel={handleCanvasWheel}
                            onContextMenu={(e) => e.preventDefault()}
                            onKeyDown={handleCanvasKeyDown}
                            onPaste={handleCanvasPaste}
                            style={{
                                width: '100%',
                                height: '100%',
                                display: 'block',
                                outline: 'none',
                                cursor: 'default',
                                objectFit: 'contain'
                            }}
                        />
                    </div>
                ) : (!probe || probe.status === 'checking') ? (
                    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', padding: '1.5rem', color: 'var(--text-muted)' }}>
                        <RotateCw size={22} className="spin" />
                        <span style={{ fontSize: '0.85rem' }}>Verificando compatibilidad de {getDomainLabel(currentUrl)}...</span>
                    </div>
                ) : showDownloadPrompt ? (
                    <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.5rem' }}>
                        <div style={{ maxWidth: '540px', width: '100%', padding: '1.25rem', borderRadius: '10px', border: '1px solid rgba(16,185,129,0.35)', background: 'var(--bg-active, rgba(16,185,129,0.06))', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                                <Download size={24} color="#10b981" />
                                <div style={{ minWidth: 0 }}>
                                    <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>Archivo / Descarga Detectada</div>
                                    <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', wordBreak: 'break-all' }}>
                                        {probe.suggestedFileName || getDomainLabel(currentUrl)}
                                        {probe.contentLength ? ` · ${formatBytesHuman(probe.contentLength)}` : ''}
                                    </div>
                                </div>
                            </div>
                            <p style={{ margin: 0, fontSize: '0.82rem', lineHeight: 1.45 }}>
                                Elige si deseas capturar este archivo para verlo directamente en la pantalla de SIPE Admin o almacenarlo en el servidor para acceso futuro.
                            </p>
                            <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                                <button
                                    type="button"
                                    disabled={isCapturing}
                                    onClick={() => handleCaptureFromUrl(probe.finalUrl || currentUrl, 'screen')}
                                    className="btn-primary"
                                    style={{ height: '36px', padding: '0 0.85rem', fontSize: '0.8rem', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                                >
                                    <Monitor size={14} />
                                    <span>Ver en Pantalla</span>
                                </button>
                                <button
                                    type="button"
                                    disabled={isCapturing}
                                    onClick={() => handleCaptureFromUrl(probe.finalUrl || currentUrl, 'server')}
                                    className="btn-secondary"
                                    style={{ height: '36px', padding: '0 0.85rem', fontSize: '0.8rem', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                                >
                                    <Server size={14} />
                                    <span>Guardar en Servidor</span>
                                </button>
                                <button
                                    type="button"
                                    disabled={isCapturing}
                                    onClick={() => handleCaptureFromUrl(probe.finalUrl || currentUrl, 'both')}
                                    className="btn-secondary"
                                    style={{ height: '36px', padding: '0 0.85rem', fontSize: '0.8rem', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                                >
                                    <Download size={14} />
                                    <span>Ambos (Pantalla + Servidor)</span>
                                </button>
                            </div>
                        </div>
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
                                        ? 'Cargando sitio externo...'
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
                                {probe.blockReason || 'Este sitio web bloquea la visualización dentro de un iframe por política de seguridad del proveedor.'}
                            </p>
                            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.25rem' }}>
                                {remoteHealth.online && (
                                    <button
                                        type="button"
                                        onClick={() => handleSwitchRenderMode('remote')}
                                        className="btn-primary"
                                        style={{ height: '36px', padding: '0 0.9rem', fontSize: '0.82rem', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                                    >
                                        <Cast size={15} />
                                        <span>Abrir con Navegador Remoto</span>
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={() => openInDockedWindow(probe.finalUrl || currentUrl)}
                                    className="btn-secondary"
                                    style={{ height: '36px', padding: '0 0.85rem', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                                >
                                    <PanelRightOpen size={15} />
                                    <span>Ventana Acoplada</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => openInNewBrowserTab(probe.finalUrl || currentUrl)}
                                    className="btn-secondary"
                                    style={{ height: '36px', padding: '0 0.8rem', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                                >
                                    <ExternalLink size={14} />
                                    <span>Nueva Pestaña</span>
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>

            {/* Visor en pantalla para descargas capturadas */}
            <Modal
                isOpen={Boolean(viewerItem)}
                onClose={() => setViewerItem(null)}
                title={viewerItem ? `Vista Previa: ${viewerItem.filename}` : 'Vista Previa'}
                size="xl"
            >
                {viewerItem && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                            <span>
                                {viewerItem.mimeType} · {formatBytesHuman(viewerItem.sizeBytes)}
                                {viewerItem.serverId ? ' · Guardado en servidor' : ' · Solo en pantalla'}
                            </span>
                            <div style={{ display: 'inline-flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                                {!viewerItem.serverId && viewerItem.blob && (
                                    <button
                                        type="button"
                                        disabled={isCapturing}
                                        onClick={() => handlePromoteScreenToServer(viewerItem)}
                                        className="btn-secondary"
                                        style={{ height: '32px', padding: '0 0.75rem', fontSize: '0.76rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                                    >
                                        <Server size={13} />
                                        <span>Guardar en Servidor</span>
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={() => triggerBrowserSave(viewerItem.objectUrl, viewerItem.filename)}
                                    className="btn-primary"
                                    style={{ height: '32px', padding: '0 0.8rem', fontSize: '0.76rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                                >
                                    <Download size={13} />
                                    <span>Descargar copia</span>
                                </button>
                            </div>
                        </div>

                        {viewerState.loading ? (
                            <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>Cargando vista previa...</div>
                        ) : viewerState.kind === 'pdf' ? (
                            <iframe
                                title={viewerItem.filename}
                                src={viewerItem.objectUrl}
                                style={{ width: '100%', height: '68vh', border: '1px solid var(--border)', borderRadius: '6px', background: '#fff' }}
                            />
                        ) : viewerState.kind === 'image' ? (
                            <div style={{ display: 'flex', justifyContent: 'center', background: 'rgba(0,0,0,0.2)', borderRadius: '6px', padding: '0.5rem' }}>
                                <img src={viewerItem.objectUrl} alt={viewerItem.filename} style={{ maxWidth: '100%', maxHeight: '68vh', objectFit: 'contain' }} />
                            </div>
                        ) : viewerState.kind === 'spreadsheet' && viewerState.sheets.length > 0 ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                                {viewerState.sheets.length > 1 && (
                                    <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
                                        {viewerState.sheets.map((sh, idx) => (
                                            <button
                                                key={sh.name}
                                                type="button"
                                                onClick={() => setViewerState((prev) => ({ ...prev, activeSheet: idx }))}
                                                className={viewerState.activeSheet === idx ? 'btn-primary' : 'btn-secondary'}
                                                style={{ height: '28px', padding: '0 0.6rem', fontSize: '0.74rem' }}
                                            >
                                                {sh.name}
                                            </button>
                                        ))}
                                    </div>
                                )}
                                <div className="table-responsive" style={{ maxHeight: '62vh' }}>
                                    <table style={{ width: '100%', minWidth: '800px', borderCollapse: 'collapse' }}>
                                        <tbody>
                                            {(viewerState.sheets[viewerState.activeSheet]?.rows || []).map((row, rIdx) => (
                                                <tr key={rIdx} style={{ borderBottom: '1px solid var(--border)', fontWeight: rIdx === 0 ? 700 : 400, background: rIdx === 0 ? 'var(--bg-active)' : undefined }}>
                                                    {row.map((cell, cIdx) => (
                                                        <td key={cIdx} style={{ padding: '0.4rem 0.5rem', fontSize: '0.78rem' }}>
                                                            {cell ?? ''}
                                                        </td>
                                                    ))}
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        ) : viewerState.kind === 'text' ? (
                            <pre style={{
                                maxHeight: '66vh',
                                overflow: 'auto',
                                padding: '0.85rem',
                                margin: 0,
                                borderRadius: '6px',
                                border: '1px solid var(--border)',
                                background: 'var(--bg-color)',
                                fontSize: '0.78rem',
                                whiteSpace: 'pre-wrap',
                                wordBreak: 'break-word'
                            }}>
                                {viewerState.text}
                            </pre>
                        ) : (
                            <div style={{ padding: '1.5rem', textAlign: 'center', border: '1px dashed var(--border)', borderRadius: '8px', fontSize: '0.85rem' }}>
                                {viewerState.error || 'Este formato binario no tiene visor directo; puedes almacenarlo en el servidor o descargar una copia a tu computadora.'}
                            </div>
                        )}
                    </div>
                )}
            </Modal>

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

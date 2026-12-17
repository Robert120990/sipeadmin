const path = require('path');
const WebSocket = require('ws');

const DOWNLOAD_OWNERSHIP_TTL_MS = 25 * 60 * 1000;
const HEALTH_TIMEOUT_MS = 3500;
const DOWNLOAD_FETCH_TIMEOUT_MS = 15000;

// Mantiene ownership temporal sessionId -> { userId, createdAt } incluso tras cerrar la sesión para permitir transferir descargas recientes
const sessionOwnershipMap = new Map();

function getRemoteBrowserConfig() {
    const rawUrl = String(process.env.REMOTE_BROWSER_URL || '').trim().replace(/\/+$/, '');
    const apiKey = String(process.env.REMOTE_BROWSER_API_KEY || '').trim();
    return {
        baseUrl: rawUrl,
        apiKey
    };
}

function isRemoteBrowserConfigured() {
    const { baseUrl, apiKey } = getRemoteBrowserConfig();
    return Boolean(baseUrl && apiKey);
}

function registerRemoteSessionOwnership(sessionId, userId) {
    if (!sessionId || !userId) return;
    sessionOwnershipMap.set(String(sessionId), {
        userId: Number(userId),
        createdAt: Date.now()
    });
}

function markRemoteSessionClosedOwnership(sessionId) {
    const entry = sessionOwnershipMap.get(String(sessionId));
    if (!entry) return;
    setTimeout(() => {
        const cur = sessionOwnershipMap.get(String(sessionId));
        if (cur && cur === entry) {
            sessionOwnershipMap.delete(String(sessionId));
        }
    }, DOWNLOAD_OWNERSHIP_TTL_MS).unref?.();
}

/**
 * Valida que el sessionId pertenezca al usuario autenticado (protección contra acceso cruzado).
 * @param {number|string} userId
 * @param {string} sessionId
 * @returns {boolean}
 */
function getUserRemoteSession(userId, sessionId) {
    if (!userId || !sessionId) return false;
    const entry = sessionOwnershipMap.get(String(sessionId));
    if (!entry) return false;
    return Number(entry.userId) === Number(userId);
}

/**
 * Consulta la salud del servicio de navegador remoto en 169.58.207.115.
 */
async function checkRemoteBrowserHealth() {
    const { baseUrl, apiKey } = getRemoteBrowserConfig();
    if (!baseUrl || !apiKey) {
        return {
            ok: true,
            configured: false,
            online: false,
            activeSessions: 0,
            maxSessions: 0,
            reason: 'Navegador remoto no configurado en variables de entorno.'
        };
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), HEALTH_TIMEOUT_MS);

    try {
        const res = await fetch(`${baseUrl}/health`, {
            method: 'GET',
            signal: controller.signal,
            headers: { 'x-remote-browser-key': apiKey }
        });
        if (!res.ok) {
            return {
                ok: true,
                configured: true,
                online: false,
                activeSessions: 0,
                maxSessions: 0,
                reason: `HTTP ${res.status} al verificar navegador remoto.`
            };
        }
        const data = await res.json();
        return {
            ok: true,
            configured: true,
            online: Boolean(data?.ok),
            activeSessions: Number(data?.activeSessions || 0),
            maxSessions: Number(data?.maxSessions || 6),
            browserConnected: Boolean(data?.browserConnected)
        };
    } catch (err) {
        return {
            ok: true,
            configured: true,
            online: false,
            activeSessions: 0,
            maxSessions: 0,
            reason: err?.message || 'Sin conexión al servidor de navegador remoto.'
        };
    } finally {
        clearTimeout(timeout);
    }
}

/**
 * Descarga desde el servidor remoto un archivo capturado por Chromium headless.
 */
async function fetchRemoteDownload({ sessionId, downloadId }) {
    const { baseUrl, apiKey } = getRemoteBrowserConfig();
    if (!baseUrl || !apiKey) {
        const err = new Error('Navegador remoto no configurado.');
        err.status = 503;
        throw err;
    }

    const safeSession = path.basename(String(sessionId || ''));
    const safeDownload = path.basename(String(downloadId || ''));
    if (!safeSession || !safeDownload) {
        const err = new Error('Parámetros de descarga remota inválidos.');
        err.status = 400;
        throw err;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), DOWNLOAD_FETCH_TIMEOUT_MS);

    try {
        const target = `${baseUrl}/downloads/${encodeURIComponent(safeSession)}/${encodeURIComponent(safeDownload)}`;
        const res = await fetch(target, {
            method: 'GET',
            signal: controller.signal,
            headers: { 'x-remote-browser-key': apiKey }
        });

        if (!res.ok) {
            const err = new Error(res.status === 404 ? 'Descarga remota expirada o no encontrada.' : `Error HTTP ${res.status} al transferir descarga remota.`);
            err.status = res.status === 404 ? 404 : 502;
            throw err;
        }

        const arrBuf = await res.arrayBuffer();
        const buffer = Buffer.from(arrBuf);
        const rawFilename = res.headers.get('x-captured-filename');
        const filename = rawFilename ? decodeURIComponent(rawFilename) : `descarga_${safeDownload}`;
        const mimeType = String(res.headers.get('x-captured-mime') || res.headers.get('content-type') || 'application/octet-stream').split(';')[0].trim().toLowerCase();
        const rawSource = res.headers.get('x-captured-source');
        const sourceUrl = rawSource ? decodeURIComponent(rawSource) : null;

        return {
            buffer,
            filename,
            mimeType,
            sourceUrl,
            sizeBytes: buffer.length
        };
    } finally {
        clearTimeout(timeout);
    }
}

/**
 * Registra los eventos Socket.io del navegador remoto para un socket ya autenticado.
 * @param {import('socket.io').Socket} socket
 */
function registerRemoteBrowserSocketEvents(socket) {
    if (!socket || !socket.user?.id) return;
    const tabSessions = new Map(); // tabId -> { remoteWs, sessionId }

    const closeTabRemoteWs = (tabId) => {
        const cur = tabSessions.get(tabId);
        if (!cur) return;
        tabSessions.delete(tabId);
        if (cur.sessionId) {
            markRemoteSessionClosedOwnership(cur.sessionId);
        }
        try {
            if (cur.remoteWs && cur.remoteWs.readyState === WebSocket.OPEN) {
                cur.remoteWs.send(JSON.stringify({ type: 'stop' }));
            }
            if (cur.remoteWs && cur.remoteWs.readyState !== WebSocket.CLOSED) {
                cur.remoteWs.close();
            }
        } catch {
            /* noop */
        }
    };

    const sendToRemoteTab = (tabId, payload) => {
        const cur = tabSessions.get(tabId);
        if (!cur || !cur.remoteWs || cur.remoteWs.readyState !== WebSocket.OPEN) {
            return false;
        }
        cur.remoteWs.send(JSON.stringify(payload));
        return true;
    };

    socket.on('remote_browser:start', (payload = {}) => {
        const tabId = String(payload.tabId || 'default').slice(0, 64);
        const { baseUrl, apiKey } = getRemoteBrowserConfig();
        if (!baseUrl || !apiKey) {
            socket.emit('remote_browser:error', {
                tabId,
                message: 'El servicio de navegador remoto no está configurado en el servidor.'
            });
            return;
        }

        closeTabRemoteWs(tabId);

        const wsBase = baseUrl.replace(/^http:/i, 'ws:').replace(/^https:/i, 'wss:');
        const params = new URLSearchParams({
            userId: String(socket.user.id),
            width: String(Math.round(Number(payload.width) || 1024)),
            height: String(Math.round(Number(payload.height) || 680))
        });
        if (payload.url) {
            params.set('url', String(payload.url));
        }

        const remoteWs = new WebSocket(`${wsBase}/?${params.toString()}`, {
            headers: { 'x-remote-browser-key': apiKey },
            handshakeTimeout: 8000
        });

        const entry = { remoteWs, sessionId: null };
        tabSessions.set(tabId, entry);

        remoteWs.on('message', (data, isBinary) => {
            if (tabSessions.get(tabId) !== entry) return;
            if (isBinary) {
                socket.emit('remote_browser:frame', {
                    tabId,
                    sessionId: entry.sessionId,
                    frame: Buffer.isBuffer(data) ? data : Buffer.from(data)
                });
                return;
            }

            let msg;
            try {
                msg = JSON.parse(data.toString());
            } catch {
                return;
            }

            if (msg.type === 'ready') {
                entry.sessionId = msg.sessionId;
                registerRemoteSessionOwnership(msg.sessionId, socket.user.id);
                socket.emit('remote_browser:ready', { tabId, ...msg });
            } else if (msg.type === 'state') {
                if (msg.sessionId && !entry.sessionId) {
                    entry.sessionId = msg.sessionId;
                    registerRemoteSessionOwnership(msg.sessionId, socket.user.id);
                }
                socket.emit('remote_browser:state', { tabId, ...msg });
            } else if (msg.type === 'download_ready') {
                socket.emit('remote_browser:download_ready', { tabId, ...msg });
            } else if (msg.type === 'error') {
                socket.emit('remote_browser:error', { tabId, message: msg.message || 'Error en navegador remoto' });
            } else if (msg.type === 'closed') {
                if (entry.sessionId) markRemoteSessionClosedOwnership(entry.sessionId);
                tabSessions.delete(tabId);
                socket.emit('remote_browser:closed', { tabId, sessionId: msg.sessionId, reason: msg.reason });
            }
        });

        remoteWs.on('error', (err) => {
            if (tabSessions.get(tabId) !== entry) return;
            socket.emit('remote_browser:error', {
                tabId,
                message: `No se pudo conectar al navegador remoto: ${err?.message || 'Error de red'}`
            });
        });

        remoteWs.on('close', () => {
            if (tabSessions.get(tabId) === entry) {
                if (entry.sessionId) markRemoteSessionClosedOwnership(entry.sessionId);
                tabSessions.delete(tabId);
                socket.emit('remote_browser:closed', { tabId, sessionId: entry.sessionId, reason: 'connection_closed' });
            }
        });
    });

    socket.on('remote_browser:navigate', (payload = {}) => {
        const tabId = String(payload.tabId || 'default').slice(0, 64);
        if (!sendToRemoteTab(tabId, { type: 'navigate', url: payload.url })) {
            socket.emit('remote_browser:error', { tabId, message: 'Sesión remota inactiva. Recargando sesión...' });
        }
    });

    socket.on('remote_browser:input', (payload = {}) => {
        const tabId = String(payload.tabId || 'default').slice(0, 64);
        const { kind, ...rest } = payload;
        if (kind === 'mouse' || kind === 'key') {
            sendToRemoteTab(tabId, { type: kind, ...rest });
        }
    });

    socket.on('remote_browser:nav_action', (payload = {}) => {
        const tabId = String(payload.tabId || 'default').slice(0, 64);
        if (['back', 'forward', 'reload'].includes(payload.action)) {
            sendToRemoteTab(tabId, { type: payload.action });
        }
    });

    socket.on('remote_browser:resize', (payload = {}) => {
        const tabId = String(payload.tabId || 'default').slice(0, 64);
        sendToRemoteTab(tabId, { type: 'resize', width: payload.width, height: payload.height });
    });

    socket.on('remote_browser:stop', (payload = {}) => {
        const tabId = String(payload.tabId || 'default').slice(0, 64);
        closeTabRemoteWs(tabId);
    });

    socket.on('disconnect', () => {
        for (const tabId of [...tabSessions.keys()]) {
            closeTabRemoteWs(tabId);
        }
    });
}

function attachRemoteBrowserSocketHandlers(io) {
    if (!io || typeof io.on !== 'function') return;
    io.on('connection', (socket) => {
        registerRemoteBrowserSocketEvents(socket);
    });
}

module.exports = {
    isRemoteBrowserConfigured,
    registerRemoteSessionOwnership,
    getUserRemoteSession,
    checkRemoteBrowserHealth,
    fetchRemoteDownload,
    registerRemoteBrowserSocketEvents,
    attachRemoteBrowserSocketHandlers
};

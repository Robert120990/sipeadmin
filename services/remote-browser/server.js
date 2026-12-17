const crypto = require('crypto');
const fs = require('fs');
const fsp = require('fs/promises');
const http = require('http');
const path = require('path');
const dotenv = require('dotenv');
const express = require('express');
const { WebSocketServer } = require('ws');
const { chromium } = require('playwright-core');
const { isPrivateIpAddress, validatePublicWebUrl, assertPublicHostDns } = require('./ssrfGuard');

dotenv.config();

const PORT = Number(process.env.PORT || 8795);
const HOST = process.env.HOST || '0.0.0.0';
const API_KEY = String(process.env.REMOTE_BROWSER_API_KEY || '').trim();

const MAX_SESSIONS = 6;
const MAX_SESSIONS_PER_USER = 2;
const IDLE_TIMEOUT_MS = 15 * 60 * 1000;
const DOWNLOAD_TTL_MS = 20 * 60 * 1000;
const MAX_DOWNLOAD_BYTES = 15 * 1024 * 1024;
const DOWNLOADS_ROOT = '/tmp/sipe-remote-downloads';

const BLOCKED_DOWNLOAD_EXT = new Set([
    '.exe', '.bat', '.cmd', '.msi', '.ps1', '.sh', '.vbs', '.vbe',
    '.js', '.jse', '.wsf', '.wsh', '.dll', '.scr', '.hta', '.com',
    '.pif', '.jar', '.php', '.py', '.rb'
]);

const EXT_TO_MIME = {
    '.pdf': 'application/pdf',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.xls': 'application/vnd.ms-excel',
    '.csv': 'text/csv',
    '.xml': 'application/xml',
    '.json': 'application/json',
    '.zip': 'application/zip',
    '.txt': 'text/plain',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.doc': 'application/msword',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
};

let sharedBrowser = null;
let browserLaunchPromise = null;
const activeSessions = new Map(); // sessionId -> sessionObj
const downloadRegistry = new Map(); // downloadId -> meta

const clampViewport = (w, h) => ({
    width: Math.max(420, Math.min(1440, Math.round(Number(w) || 1024))),
    height: Math.max(340, Math.min(960, Math.round(Number(h) || 680)))
});

function safeKeyEquals(providedRaw) {
    if (!API_KEY) return false;
    const provided = String(providedRaw || '').trim();
    const a = Buffer.from(provided, 'utf8');
    const b = Buffer.from(API_KEY, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
}

function authMiddleware(req, res, next) {
    if (!safeKeyEquals(req.headers['x-remote-browser-key'])) {
        return res.status(401).json({ ok: false, message: 'Unauthorized remote browser key' });
    }
    return next();
}

function sanitizeFilename(rawName = '') {
    const leaf = String(rawName || '').trim().split(/[\\/]/).filter(Boolean).pop() || '';
    const cleaned = leaf.replace(/["'\\/:*?<>|]/g, '_').replace(/\s+/g, '_').replace(/^[_ .]+/, '').slice(0, 140);
    return cleaned || `descarga_${Date.now()}`;
}

async function getBrowser() {
    if (sharedBrowser && sharedBrowser.isConnected()) {
        return sharedBrowser;
    }
    if (!browserLaunchPromise) {
        browserLaunchPromise = chromium.launch({
            headless: true,
            args: [
                '--no-sandbox',
                '--disable-setuid-sandbox',
                '--disable-dev-shm-usage',
                '--disable-gpu',
                '--disable-background-timer-throttling',
                '--disable-renderer-backgrounding'
            ]
        }).then((browser) => {
            sharedBrowser = browser;
            browser.on('disconnected', () => {
                sharedBrowser = null;
                browserLaunchPromise = null;
            });
            browserLaunchPromise = null;
            return browser;
        }).catch((err) => {
            browserLaunchPromise = null;
            throw err;
        });
    }
    return browserLaunchPromise;
}

async function destroySession(sessionId, reason = 'closed') {
    const session = activeSessions.get(sessionId);
    if (!session) return;
    activeSessions.delete(sessionId);

    if (session.idleTimer) clearTimeout(session.idleTimer);
    if (session.cdp) {
        await session.cdp.send('Page.stopScreencast').catch(() => {});
        await session.cdp.detach().catch(() => {});
    }
    if (session.context) {
        await session.context.close().catch(() => {});
    }
    if (session.ws && session.ws.readyState === session.ws.OPEN) {
        try {
            session.ws.send(JSON.stringify({ type: 'closed', sessionId, reason }));
            session.ws.close(1000, reason);
        } catch {
            /* noop */
        }
    }
    const dirPath = path.join(DOWNLOADS_ROOT, path.basename(sessionId));
    setTimeout(() => {
        fsp.rm(dirPath, { recursive: true, force: true }).catch(() => {});
    }, DOWNLOAD_TTL_MS).unref?.();
}

function enforceSessionLimits(userId) {
    const userSessions = [...activeSessions.values()]
        .filter((s) => String(s.userId) === String(userId))
        .sort((a, b) => a.createdAt - b.createdAt);
    while (userSessions.length >= MAX_SESSIONS_PER_USER) {
        const victim = userSessions.shift();
        if (victim) destroySession(victim.sessionId, 'user_limit');
    }

    const allSessions = [...activeSessions.values()].sort((a, b) => a.lastActivityAt - b.lastActivityAt);
    while (allSessions.length >= MAX_SESSIONS) {
        const victim = allSessions.shift();
        if (victim) destroySession(victim.sessionId, 'global_limit');
    }
}

async function assertUrlSafeToVisit(rawUrl) {
    const valid = validatePublicWebUrl(rawUrl);
    if (!valid.ok) {
        const err = new Error(valid.error);
        err.status = 400;
        throw err;
    }
    await assertPublicHostDns(valid.parsed.hostname);
    return valid.url;
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

app.get('/health', authMiddleware, (_req, res) => {
    res.json({
        ok: true,
        activeSessions: activeSessions.size,
        maxSessions: MAX_SESSIONS,
        browserConnected: Boolean(sharedBrowser && sharedBrowser.isConnected())
    });
});

app.get('/downloads/:sessionId/:downloadId', authMiddleware, (req, res) => {
    const safeSession = path.basename(String(req.params.sessionId || ''));
    const safeDownload = path.basename(String(req.params.downloadId || ''));
    const meta = downloadRegistry.get(safeDownload);
    if (!meta || meta.sessionId !== safeSession) {
        return res.status(404).json({ ok: false, message: 'Descarga expirada o no encontrada.' });
    }
    if (!fs.existsSync(meta.filePath)) {
        downloadRegistry.delete(safeDownload);
        return res.status(404).json({ ok: false, message: 'El archivo descargado ya no está disponible.' });
    }

    res.setHeader('Content-Type', meta.mimeType || 'application/octet-stream');
    res.setHeader('X-Captured-Filename', encodeURIComponent(meta.filename));
    res.setHeader('X-Captured-Mime', meta.mimeType || 'application/octet-stream');
    res.setHeader('X-Captured-Source', encodeURIComponent(meta.sourceUrl || ''));
    return res.sendFile(meta.filePath);
});

const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (request, socket, head) => {
    if (!safeKeyEquals(request.headers['x-remote-browser-key'])) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
    });
});

wss.on('connection', async (ws, request) => {
    let urlObj;
    try {
        urlObj = new URL(request.url, `http://${request.headers.host || 'localhost'}`);
    } catch {
        ws.close(1008, 'Invalid WS URL');
        return;
    }

    const userId = String(urlObj.searchParams.get('userId') || 'anon').slice(0, 64);
    const sessionId = `rb-${userId}-${crypto.randomUUID().slice(0, 10)}`;
    const initialUrlParam = urlObj.searchParams.get('url') || '';
    const viewport = clampViewport(urlObj.searchParams.get('width'), urlObj.searchParams.get('height'));

    enforceSessionLimits(userId);

    const session = {
        sessionId,
        userId,
        ws,
        viewport,
        loading: false,
        createdAt: Date.now(),
        lastActivityAt: Date.now(),
        context: null,
        page: null,
        cdp: null,
        idleTimer: null
    };
    activeSessions.set(sessionId, session);

    const touchActivity = () => {
        session.lastActivityAt = Date.now();
        if (session.idleTimer) clearTimeout(session.idleTimer);
        session.idleTimer = setTimeout(() => {
            destroySession(sessionId, 'idle_timeout');
        }, IDLE_TIMEOUT_MS);
        session.idleTimer.unref?.();
    };
    touchActivity();

    const sendJson = (payload) => {
        if (ws.readyState === ws.OPEN) {
            ws.send(JSON.stringify(payload));
        }
    };

    const emitState = async (overrideLoading = null) => {
        if (!session.page || session.page.isClosed()) return;
        let canGoBack = false;
        let canGoForward = false;
        let title = '';
        let currentUrl = session.page.url() || '';

        try {
            title = await session.page.title();
        } catch {
            title = '';
        }
        if (session.cdp) {
            try {
                const nav = await session.cdp.send('Page.getNavigationHistory');
                const idx = Number(nav?.currentIndex || 0);
                const len = Array.isArray(nav?.entries) ? nav.entries.length : 0;
                canGoBack = idx > 0;
                canGoForward = idx >= 0 && idx < len - 1;
            } catch {
                /* noop */
            }
        }
        sendJson({
            type: 'state',
            sessionId,
            url: currentUrl === 'about:blank' ? '' : currentUrl,
            title,
            canGoBack,
            canGoForward,
            loading: overrideLoading !== null ? overrideLoading : session.loading,
            viewport: session.viewport
        });
    };

    const startScreencast = async () => {
        if (!session.cdp) return;
        await session.cdp.send('Page.startScreencast', {
            format: 'jpeg',
            quality: 72,
            maxWidth: session.viewport.width,
            maxHeight: session.viewport.height,
            everyNthFrame: 1
        }).catch(() => {});
    };

    try {
        const browser = await getBrowser();
        const context = await browser.newContext({
            viewport: session.viewport,
            acceptDownloads: true,
            locale: 'es-SV',
            timezoneId: 'America/El_Salvador',
            userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
        });

        // Bloquear requests del navegador hacia redes privadas/locales (SSRF en subrecursos o redirects)
        await context.route('**/*', (route) => {
            const reqUrl = route.request().url();
            if (reqUrl === 'about:blank' || reqUrl.startsWith('data:') || reqUrl.startsWith('blob:')) {
                return route.continue();
            }
            try {
                const u = new URL(reqUrl);
                if (u.protocol !== 'http:' && u.protocol !== 'https:') {
                    return route.abort();
                }
                const h = u.hostname.toLowerCase();
                if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) {
                    return route.abort();
                }
                if (isPrivateIpAddress(h) && require('net').isIP(h)) {
                    return route.abort();
                }
            } catch {
                return route.abort();
            }
            return route.continue();
        });

        const page = await context.newPage();
        const cdp = await context.newCDPSession(page);

        session.context = context;
        session.page = page;
        session.cdp = cdp;

        cdp.on('Page.screencastFrame', (frame) => {
            cdp.send('Page.screencastFrameAck', { sessionId: frame.sessionId }).catch(() => {});
            if (ws.readyState === ws.OPEN && frame.data) {
                ws.send(Buffer.from(frame.data, 'base64'), { binary: true });
            }
        });

        page.on('framenavigated', (frame) => {
            if (frame === page.mainFrame()) {
                emitState().catch(() => {});
            }
        });
        page.on('load', () => {
            session.loading = false;
            emitState(false).catch(() => {});
        });

        // Mantener popups dentro de la misma pestaña remota
        context.on('page', async (popupPage) => {
            try {
                await popupPage.waitForLoadState('domcontentloaded', { timeout: 5000 }).catch(() => {});
                const popupUrl = popupPage.url();
                await popupPage.close().catch(() => {});
                if (popupUrl && popupUrl !== 'about:blank') {
                    const safeUrl = await assertUrlSafeToVisit(popupUrl);
                    await page.goto(safeUrl, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => {});
                    await emitState(false);
                }
            } catch {
                await popupPage.close().catch(() => {});
            }
        });

        // Capturar descargas automáticamente y notificar a SIPE Admin
        page.on('download', async (download) => {
            try {
                const suggested = sanitizeFilename(download.suggestedFilename() || 'archivo');
                const ext = path.extname(suggested).toLowerCase();
                if (BLOCKED_DOWNLOAD_EXT.has(ext)) {
                    await download.cancel().catch(() => {});
                    sendJson({ type: 'error', message: `Descarga bloqueada por seguridad (${ext})` });
                    return;
                }

                const downloadId = crypto.randomUUID();
                const sessionDir = path.join(DOWNLOADS_ROOT, path.basename(sessionId));
                await fsp.mkdir(sessionDir, { recursive: true });
                const filePath = path.join(sessionDir, `${downloadId}-${suggested}`);
                await download.saveAs(filePath);

                const stat = await fsp.stat(filePath);
                if (stat.size > MAX_DOWNLOAD_BYTES) {
                    await fsp.unlink(filePath).catch(() => {});
                    sendJson({ type: 'error', message: 'La descarga supera el límite permitido de 15 MB.' });
                    return;
                }

                const mimeType = EXT_TO_MIME[ext] || 'application/octet-stream';
                const sourceUrl = download.url() || page.url() || '';
                downloadRegistry.set(downloadId, {
                    downloadId,
                    sessionId,
                    filename: suggested,
                    mimeType,
                    sizeBytes: stat.size,
                    sourceUrl,
                    filePath,
                    createdAt: Date.now()
                });
                setTimeout(() => {
                    const current = downloadRegistry.get(downloadId);
                    if (current) {
                        downloadRegistry.delete(downloadId);
                        fsp.unlink(current.filePath).catch(() => {});
                    }
                }, DOWNLOAD_TTL_MS).unref?.();

                sendJson({
                    type: 'download_ready',
                    sessionId,
                    downloadId,
                    filename: suggested,
                    mimeType,
                    sizeBytes: stat.size,
                    sourceUrl
                });
            } catch (err) {
                sendJson({ type: 'error', message: `No se pudo capturar descarga: ${err.message}` });
            }
        });

        await startScreencast();
        sendJson({ type: 'ready', sessionId, viewport: session.viewport });

        if (initialUrlParam) {
            try {
                const safeInitial = await assertUrlSafeToVisit(initialUrlParam);
                session.loading = true;
                await emitState(true);
                await page.goto(safeInitial, { waitUntil: 'domcontentloaded', timeout: 20000 });
            } catch (navErr) {
                sendJson({ type: 'error', message: navErr.message || 'No se pudo cargar la URL inicial.' });
            } finally {
                session.loading = false;
                await emitState(false);
            }
        }
    } catch (initErr) {
        sendJson({ type: 'error', message: `No se pudo iniciar Chromium remoto: ${initErr.message}` });
        destroySession(sessionId, 'init_error');
        return;
    }

    ws.on('message', async (raw) => {
        touchActivity();
        let msg;
        try {
            msg = JSON.parse(raw.toString());
        } catch {
            return;
        }
        const page = session.page;
        if (!page || page.isClosed()) return;

        try {
            if (msg.type === 'navigate') {
                const safeUrl = await assertUrlSafeToVisit(msg.url);
                session.loading = true;
                await emitState(true);
                await page.goto(safeUrl, { waitUntil: 'domcontentloaded', timeout: 20000 });
                session.loading = false;
                await emitState(false);
            } else if (msg.type === 'back') {
                session.loading = true;
                await page.goBack({ waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
                session.loading = false;
                await emitState(false);
            } else if (msg.type === 'forward') {
                session.loading = true;
                await page.goForward({ waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
                session.loading = false;
                await emitState(false);
            } else if (msg.type === 'reload') {
                session.loading = true;
                await emitState(true);
                await page.reload({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => {});
                session.loading = false;
                await emitState(false);
            } else if (msg.type === 'resize') {
                const nextVp = clampViewport(msg.width, msg.height);
                if (nextVp.width !== session.viewport.width || nextVp.height !== session.viewport.height) {
                    session.viewport = nextVp;
                    await page.setViewportSize(nextVp);
                    await session.cdp.send('Page.stopScreencast').catch(() => {});
                    await startScreencast();
                }
            } else if (msg.type === 'mouse') {
                const x = Math.max(0, Math.min(session.viewport.width, Number(msg.x) || 0));
                const y = Math.max(0, Math.min(session.viewport.height, Number(msg.y) || 0));
                const button = ['left', 'right', 'middle'].includes(msg.button) ? msg.button : 'left';
                if (msg.action === 'move') {
                    await page.mouse.move(x, y);
                } else if (msg.action === 'down') {
                    await page.mouse.move(x, y);
                    await page.mouse.down({ button });
                } else if (msg.action === 'up') {
                    await page.mouse.move(x, y);
                    await page.mouse.up({ button });
                } else if (msg.action === 'dblclick') {
                    await page.mouse.dblclick(x, y, { button });
                } else if (msg.action === 'wheel') {
                    await page.mouse.wheel(Number(msg.deltaX) || 0, Number(msg.deltaY) || 0);
                }
            } else if (msg.type === 'key') {
                if (msg.action === 'text' && typeof msg.text === 'string' && msg.text.length > 0) {
                    await session.cdp.send('Input.insertText', { text: msg.text });
                } else if (msg.action === 'press' && typeof msg.key === 'string' && msg.key.length > 0) {
                    await page.keyboard.press(msg.key);
                }
            } else if (msg.type === 'stop') {
                destroySession(sessionId, 'client_stop');
            }
        } catch (err) {
            session.loading = false;
            sendJson({ type: 'error', message: err.message || 'Error en acción del navegador remoto' });
            await emitState(false).catch(() => {});
        }
    });

    ws.on('close', () => {
        destroySession(sessionId, 'ws_closed');
    });
});

server.listen(PORT, HOST, () => {
    console.log(`[RemoteBrowser] Servicio escuchando en http://${HOST}:${PORT}`);
});

const express = require('express');
const crypto = require('crypto');
const dns = require('dns').promises;
const fs = require('fs');
const fsp = require('fs/promises');
const http = require('http');
const https = require('https');
const net = require('net');
const path = require('path');
const { authenticateToken, isAdminUser } = require('../middleware/auth');
const { sendSafeError } = require('../utils/errorHandler');
const { getDb } = require('../db');
const {
    checkRemoteBrowserHealth,
    fetchRemoteDownload,
    getUserRemoteSession
} = require('../services/remoteBrowserBridge');

const router = express.Router();

const BLOCKED_HOSTNAMES = new Set([
    'localhost',
    'localhost.localdomain',
    'ip6-localhost',
    'ip6-loopback',
    '0.0.0.0',
    'broadcasthost'
]);

const ALLOWED_SELF_HOSTS = new Set([
    'admin.sipesv.com',
    'localhost',
    '127.0.0.1'
]);

const BLOCKED_FILE_EXTENSIONS = new Set([
    '.exe', '.bat', '.cmd', '.msi', '.ps1', '.sh', '.vbs', '.vbe',
    '.js', '.jse', '.wsf', '.wsh', '.dll', '.scr', '.hta', '.com',
    '.pif', '.jar', '.html', '.htm', '.svg', '.php', '.py', '.rb'
]);

const DOWNLOAD_MIME_PREFIXES = [
    'application/pdf',
    'application/octet-stream',
    'application/zip',
    'application/x-zip-compressed',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.',
    'application/msword',
    'text/csv',
    'application/csv',
    'application/xml',
    'text/xml'
];

const DOWNLOAD_EXTENSIONS = new Set([
    '.pdf', '.xlsx', '.xls', '.csv', '.xml', '.json', '.zip',
    '.txt', '.doc', '.docx', '.png', '.jpg', '.jpeg', '.webp'
]);

const INLINE_PREVIEW_EXTENSIONS = new Set([
    '.pdf', '.png', '.jpg', '.jpeg', '.webp', '.txt', '.csv', '.json', '.xml'
]);

const MIME_TO_DEFAULT_EXT = {
    'application/pdf': '.pdf',
    'text/csv': '.csv',
    'application/csv': '.csv',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
    'application/vnd.ms-excel': '.xls',
    'application/json': '.json',
    'application/xml': '.xml',
    'text/xml': '.xml',
    'text/plain': '.txt',
    'application/zip': '.zip',
    'application/x-zip-compressed': '.zip',
    'image/png': '.png',
    'image/jpeg': '.jpg',
    'image/webp': '.webp',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
    'application/msword': '.doc'
};

const MAX_REDIRECT_HOPS = 3;
const PROBE_TIMEOUT_MS = 4500;
const DOWNLOAD_TIMEOUT_MS = 15000;
const MAX_CAPTURE_BYTES = 15 * 1024 * 1024; // 15 MB
const MAX_CAPTURES_PER_USER = 50;
const MAX_STORAGE_BYTES_PER_USER = 150 * 1024 * 1024; // 150 MB por usuario
const WEB_EXPLORER_UPLOADS_DIR = path.join(__dirname, '..', 'uploads', 'web-explorer');

let schemaInitPromise = null;

/**
 * Garantiza que exista la tabla web_explorer_downloads en la base local.
 */
async function ensureWebExplorerSchema(pool) {
    if (!pool || typeof pool.query !== 'function') return;
    if (!schemaInitPromise) {
        schemaInitPromise = pool.query(`
            CREATE TABLE IF NOT EXISTS web_explorer_downloads (
                id INT AUTO_INCREMENT PRIMARY KEY,
                user_id INT NULL,
                user_name VARCHAR(120) NULL,
                original_filename VARCHAR(255) NOT NULL,
                stored_filename VARCHAR(255) NOT NULL,
                mime_type VARCHAR(120) NOT NULL DEFAULT 'application/octet-stream',
                size_bytes INT UNSIGNED NOT NULL DEFAULT 0,
                sha256 CHAR(64) NULL,
                source_url VARCHAR(2048) NULL,
                notes VARCHAR(500) NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                INDEX idx_wed_user_created (user_id, created_at),
                INDEX idx_wed_created (created_at)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `).catch((err) => {
            schemaInitPromise = null;
            throw err;
        });
    }
    await schemaInitPromise;
}

function readHeaderValue(headers, name) {
    if (!headers) return null;
    if (typeof headers.get === 'function') return headers.get(name);
    const key = Object.keys(headers).find((k) => k.toLowerCase() === name.toLowerCase());
    return key ? headers[key] : null;
}

/**
 * Determina si una dirección IPv4 o IPv6 pertenece a rangos privados, locales o reservados (protección SSRF).
 * @param {string} rawIp
 * @returns {boolean}
 */
function isPrivateIpAddress(rawIp = '') {
    const clean = String(rawIp || '').trim().toLowerCase().replace(/^\[|\]$/g, '').split('%')[0];
    if (!clean) return true;

    const ipVersion = net.isIP(clean);
    if (ipVersion === 4) {
        const parts = clean.split('.').map(Number);
        if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;
        const [a, b] = parts;
        if (a === 0) return true;
        if (a === 10) return true;
        if (a === 127) return true;
        if (a === 100 && b >= 64 && b <= 127) return true;
        if (a === 169 && b === 254) return true;
        if (a === 172 && b >= 16 && b <= 31) return true;
        if (a === 192 && b === 168) return true;
        if (a === 192 && b === 0 && parts[2] === 0) return true;
        if (a >= 224) return true;
        return false;
    }

    if (ipVersion === 6) {
        if (clean === '::' || clean === '::1') return true;
        if (clean.startsWith('::ffff:')) {
            return isPrivateIpAddress(clean.slice(7));
        }
        const firstHextet = parseInt(clean.split(':')[0] || '0', 16);
        if (Number.isNaN(firstHextet)) return true;
        if ((firstHextet & 0xfe00) === 0xfc00) return true;
        if ((firstHextet & 0xffc0) === 0xfe80) return true;
        if ((firstHextet & 0xff00) === 0xff00) return true;
        return false;
    }

    return true;
}

/**
 * Valida y normaliza una URL externa HTTP/HTTPS segura para el Explorador Web.
 * @param {string} rawInput
 * @returns {{ ok: boolean, url?: string, parsed?: URL, error?: string }}
 */
function validatePublicWebUrl(rawInput = '') {
    const trimmed = String(rawInput || '').trim();
    if (!trimmed) {
        return { ok: false, error: 'Ingresa una dirección web válida.' };
    }
    if (trimmed.length > 2048) {
        return { ok: false, error: 'La dirección web excede el largo máximo permitido.' };
    }

    const withProtocol = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)
        ? trimmed
        : `https://${trimmed}`;

    let parsed;
    try {
        parsed = new URL(withProtocol);
    } catch {
        return { ok: false, error: 'Formato de URL inválido.' };
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return { ok: false, error: 'Solo se permiten direcciones HTTP o HTTPS.' };
    }
    if (parsed.username || parsed.password) {
        return { ok: false, error: 'No se permiten credenciales embebidas en la URL.' };
    }

    const port = parsed.port;
    if (port && port !== '80' && port !== '443') {
        return { ok: false, error: 'Solo se permiten puertos web estándar (80 / 443).' };
    }

    const host = parsed.hostname.toLowerCase();
    if (!host || BLOCKED_HOSTNAMES.has(host) || host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.localhost')) {
        return { ok: false, error: 'No está permitido acceder a direcciones locales o internas del servidor.' };
    }
    if (net.isIP(host)) {
        if (isPrivateIpAddress(host)) {
            return { ok: false, error: 'No está permitido acceder a direcciones IP privadas o reservadas.' };
        }
    } else if (!host.includes('.')) {
        return { ok: false, error: 'Ingresa un dominio público completo (ej. dgehm.gob.sv).' };
    }

    return { ok: true, url: parsed.toString(), parsed };
}

/**
 * Resuelve DNS del host, verifica que ninguna IP resuelta sea privada o interna (SSRF)
 * y devuelve el registro validado para fijar la conexión (evita DNS rebinding TOCTOU).
 * @param {string} hostname
 * @param {Function} [lookupFn]
 */
async function assertPublicHostDns(hostname, lookupFn = dns.lookup) {
    if (net.isIP(hostname)) {
        if (isPrivateIpAddress(hostname)) {
            const err = new Error('Dirección IP privada bloqueada');
            err.status = 403;
            throw err;
        }
        return { address: hostname, family: net.isIP(hostname) };
    }

    const records = await lookupFn(hostname, { all: true, verbatim: true });
    if (!Array.isArray(records) || records.length === 0) {
        const err = new Error('No se pudo resolver el dominio');
        err.status = 502;
        throw err;
    }

    for (const rec of records) {
        if (isPrivateIpAddress(rec.address)) {
            const err = new Error('El dominio apunta a una red interna no permitida');
            err.status = 403;
            throw err;
        }
    }

    return {
        address: records[0].address,
        family: records[0].family || net.isIP(records[0].address) || 4
    };
}

/**
 * Ejecuta una petición HTTP/HTTPS fijando la IP pública previamente verificada
 * mediante lookup personalizado, eliminando ventanas de DNS rebinding.
 */
function performPinnedHttpRequest(targetUrl, { method = 'GET', timeoutMs = DOWNLOAD_TIMEOUT_MS, headers = {}, discardBody = false, maxBytes = MAX_CAPTURE_BYTES, pinnedIp }) {
    return new Promise((resolve, reject) => {
        const parsed = new URL(targetUrl);
        const client = parsed.protocol === 'https:' ? https : http;
        let settled = false;

        const finishErr = (err) => {
            if (settled) return;
            settled = true;
            reject(err);
        };

        const req = client.request(parsed, {
            method,
            headers,
            timeout: timeoutMs,
            lookup: (_host, opts, cb) => {
                if (typeof opts === 'function') {
                    return opts(null, pinnedIp.address, pinnedIp.family);
                }
                if (opts && opts.all) {
                    return cb(null, [{ address: pinnedIp.address, family: pinnedIp.family }]);
                }
                return cb(null, pinnedIp.address, pinnedIp.family);
            }
        }, (res) => {
            const status = Number(res.statusCode || 0);
            const resHeaders = res.headers || {};

            if (discardBody || (status >= 300 && status < 400)) {
                res.resume();
                if (!settled) {
                    settled = true;
                    resolve({ status, headers: resHeaders, buffer: Buffer.alloc(0) });
                }
                return;
            }

            const chunks = [];
            let total = 0;
            res.on('data', (chunk) => {
                total += chunk.length;
                if (total > maxBytes) {
                    res.destroy();
                    const err = new Error('El archivo excede el límite máximo permitido de 15 MB.');
                    err.status = 413;
                    finishErr(err);
                    return;
                }
                chunks.push(chunk);
            });
            res.on('end', () => {
                if (!settled) {
                    settled = true;
                    resolve({ status, headers: resHeaders, buffer: Buffer.concat(chunks, total) });
                }
            });
            res.on('error', (err) => finishErr(err));
        });

        req.on('timeout', () => {
            req.destroy();
            const err = new Error('Tiempo de espera agotado al consultar el sitio remoto.');
            err.status = 504;
            finishErr(err);
        });
        req.on('error', (err) => finishErr(err));
        req.end();
    });
}

/**
 * Evalúa las cabeceras HTTP X-Frame-Options y Content-Security-Policy (frame-ancestors)
 * para detectar si un sitio permite cargarse dentro de un iframe en SIPE Admin.
 */
function evaluateFrameHeaders(headers, targetHost = '') {
    const rawXfo = readHeaderValue(headers, 'x-frame-options');
    const xFrameOptions = rawXfo ? String(rawXfo).trim() : null;
    const rawCsp = readHeaderValue(headers, 'content-security-policy');

    let frameAncestors = null;
    if (rawCsp) {
        const directives = String(rawCsp).split(';');
        const faDir = directives.find((d) => d.trim().toLowerCase().startsWith('frame-ancestors'));
        if (faDir) {
            frameAncestors = faDir.trim().slice('frame-ancestors'.length).trim();
        }
    }

    if (frameAncestors !== null) {
        const tokens = frameAncestors
            .toLowerCase()
            .split(/\s+/)
            .filter(Boolean);
        const allowsAdmin = tokens.some((tok) => (
            tok === '*'
            || tok === 'https:'
            || tok === 'https://admin.sipesv.com'
            || tok === 'admin.sipesv.com'
            || tok === '*.sipesv.com'
            || tok === 'https://*.sipesv.com'
        ));
        if (allowsAdmin) {
            return {
                embeddable: true,
                xFrameOptions,
                frameAncestors,
                blockReason: null
            };
        }
        const allowsSelf = tokens.includes("'self'") && ALLOWED_SELF_HOSTS.has(String(targetHost || '').toLowerCase());
        return {
            embeddable: allowsSelf,
            xFrameOptions,
            frameAncestors,
            blockReason: allowsSelf
                ? null
                : `Este sitio restringe ser embebido en otras páginas (CSP frame-ancestors: ${frameAncestors || "'none'"}).`
        };
    }

    if (xFrameOptions) {
        const normalizedXfo = xFrameOptions.toLowerCase();
        const isSelfSameHost = normalizedXfo.includes('sameorigin') && ALLOWED_SELF_HOSTS.has(String(targetHost || '').toLowerCase());
        if (!isSelfSameHost && (normalizedXfo.includes('deny') || normalizedXfo.includes('sameorigin'))) {
            return {
                embeddable: false,
                xFrameOptions,
                frameAncestors,
                blockReason: `Este sitio bloquea su visualización dentro de un marco por política de seguridad (${xFrameOptions}).`
            };
        }
        if (normalizedXfo.includes('allow-from') && !normalizedXfo.includes('admin.sipesv.com')) {
            return {
                embeddable: false,
                xFrameOptions,
                frameAncestors,
                blockReason: `Este sitio restringe marcos externos (${xFrameOptions}).`
            };
        }
    }

    return {
        embeddable: true,
        xFrameOptions,
        frameAncestors,
        blockReason: null
    };
}

/**
 * Sanitiza el nombre de archivo capturado preservando una extensión válida y segura.
 * @param {string} rawName
 * @param {string} [mimeType]
 */
function sanitizeDownloadFilename(rawName = '', mimeType = '') {
    const cleanMime = String(mimeType || '').split(';')[0].trim().toLowerCase();
    const rawLeaf = String(rawName || '').trim().split(/[\\/]/).filter(Boolean).pop() || '';
    let base = path.basename(rawLeaf.replace(/["'\\/:*?<>|]/g, '_'));
    base = base.replace(/\s+/g, '_').replace(/^[_ .]+/, '').slice(0, 140);
    if (!base) {
        base = `archivo_${Date.now()}`;
    }
    const ext = path.extname(base).toLowerCase();
    if (!ext && MIME_TO_DEFAULT_EXT[cleanMime]) {
        base += MIME_TO_DEFAULT_EXT[cleanMime];
    }
    return base;
}

/**
 * Valida que el tipo/extensión de archivo capturado no sea ejecutable o HTML activo peligroso.
 */
function validateCaptureExtension(filename = '', mimeType = '') {
    const ext = path.extname(String(filename || '')).toLowerCase();
    const cleanMime = String(mimeType || '').split(';')[0].trim().toLowerCase();
    if (BLOCKED_FILE_EXTENSIONS.has(ext)) {
        return { ok: false, error: `Tipo de archivo no permitido por seguridad (${ext}).` };
    }
    if (cleanMime === 'text/html' || cleanMime === 'image/svg+xml' || cleanMime === 'application/x-msdownload') {
        return { ok: false, error: `El contenido (${cleanMime}) no corresponde a un documento descargable seguro.` };
    }
    return { ok: true };
}

/**
 * Evalúa si la URL/cabeceras corresponden a un archivo o descarga directa (PDF, Excel, CSV, XML, ZIP, etc.).
 */
function evaluateDownloadHeaders(headers, targetUrl = '') {
    const disposition = String(readHeaderValue(headers, 'content-disposition') || '').trim();
    const contentType = String(readHeaderValue(headers, 'content-type') || '').split(';')[0].trim().toLowerCase();
    const rawLen = Number(readHeaderValue(headers, 'content-length') || 0);
    const contentLength = Number.isFinite(rawLen) && rawLen > 0 ? rawLen : null;

    let fileNameFromDisp = '';
    const utf8Match = disposition.match(/filename\*=UTF-8''([^;\r\n]+)/i);
    if (utf8Match?.[1]) {
        try {
            fileNameFromDisp = decodeURIComponent(utf8Match[1].trim());
        } catch {
            fileNameFromDisp = utf8Match[1].trim();
        }
    } else {
        const plainMatch = disposition.match(/filename="?([^";\r\n]+)"?/i);
        if (plainMatch?.[1]) fileNameFromDisp = plainMatch[1].trim();
    }

    let urlExt = '';
    let urlBase = '';
    try {
        const parsed = new URL(targetUrl);
        urlBase = path.basename(parsed.pathname || '');
        urlExt = path.extname(urlBase).toLowerCase();
    } catch {
        urlExt = '';
    }

    const isAttachment = /\battachment\b/i.test(disposition);
    const isDownloadMime = DOWNLOAD_MIME_PREFIXES.some((prefix) => contentType.startsWith(prefix));
    const isDownloadExt = DOWNLOAD_EXTENSIONS.has(urlExt) && !contentType.startsWith('text/html');
    const isDownloadable = Boolean(isAttachment || isDownloadMime || isDownloadExt);

    const suggestedFileName = sanitizeDownloadFilename(
        fileNameFromDisp || (urlExt ? urlBase : ''),
        contentType
    );

    return {
        isDownloadable,
        suggestedFileName,
        contentLength
    };
}

/**
 * Ejecuta HEAD (con fallback GET abortado al recibir cabeceras) siguiendo redirecciones con validación SSRF
 * e IP resuelta fijada (protección anti-DNS rebinding).
 */
async function probeExternalWebHeaders(initialUrl) {
    let currentUrl = initialUrl;

    for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop += 1) {
        const parsed = new URL(currentUrl);
        const pinnedIp = await assertPublicHostDns(parsed.hostname);

        let response = await performPinnedHttpRequest(currentUrl, {
            method: 'HEAD',
            timeoutMs: PROBE_TIMEOUT_MS,
            discardBody: true,
            pinnedIp,
            headers: {
                'User-Agent': 'SIPE-Admin-WebExplorer/1.0 (+https://admin.sipesv.com)',
                'Accept': 'text/html,application/xhtml+xml,application/pdf,*/*;q=0.8'
            }
        });

        if (response.status === 405 || response.status === 501) {
            response = await performPinnedHttpRequest(currentUrl, {
                method: 'GET',
                timeoutMs: PROBE_TIMEOUT_MS,
                discardBody: true,
                pinnedIp,
                headers: {
                    'User-Agent': 'SIPE-Admin-WebExplorer/1.0 (+https://admin.sipesv.com)',
                    'Accept': 'text/html,application/xhtml+xml,application/pdf,*/*;q=0.8'
                }
            });
        }

        if (response.status >= 300 && response.status < 400) {
            const loc = readHeaderValue(response.headers, 'location');
            if (loc && hop < MAX_REDIRECT_HOPS) {
                const resolved = new URL(loc, currentUrl).toString();
                const checkNext = validatePublicWebUrl(resolved);
                if (!checkNext.ok) {
                    const err = new Error(checkNext.error || 'Redirección bloqueada por seguridad');
                    err.status = 403;
                    throw err;
                }
                currentUrl = checkNext.url;
                continue;
            }
        }

        const finalHost = new URL(currentUrl).hostname;
        const frameInfo = evaluateFrameHeaders(response.headers, finalHost);
        const downloadInfo = evaluateDownloadHeaders(response.headers, currentUrl);
        return {
            ok: true,
            url: initialUrl,
            finalUrl: currentUrl,
            statusCode: response.status,
            contentType: readHeaderValue(response.headers, 'content-type') || null,
            ...frameInfo,
            ...downloadInfo
        };
    }

    return {
        ok: true,
        url: initialUrl,
        finalUrl: currentUrl,
        statusCode: 302,
        contentType: null,
        embeddable: true,
        xFrameOptions: null,
        frameAncestors: null,
        blockReason: null,
        isDownloadable: false,
        suggestedFileName: null,
        contentLength: null
    };
}

/**
 * Descarga de manera segura un archivo externo (máx. 15 MB) aplicando protección SSRF
 * e IP resuelta fijada en cada salto.
 */
async function fetchExternalFileWithSsrfGuard(initialUrl) {
    let currentUrl = initialUrl;

    for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop += 1) {
        const parsed = new URL(currentUrl);
        const pinnedIp = await assertPublicHostDns(parsed.hostname);

        const response = await performPinnedHttpRequest(currentUrl, {
            method: 'GET',
            timeoutMs: DOWNLOAD_TIMEOUT_MS,
            discardBody: false,
            maxBytes: MAX_CAPTURE_BYTES,
            pinnedIp,
            headers: {
                'User-Agent': 'SIPE-Admin-WebExplorer/1.0 (+https://admin.sipesv.com)',
                'Accept': '*/*'
            }
        });

        if (response.status >= 300 && response.status < 400) {
            const loc = readHeaderValue(response.headers, 'location');
            if (loc && hop < MAX_REDIRECT_HOPS) {
                const resolved = new URL(loc, currentUrl).toString();
                const checkNext = validatePublicWebUrl(resolved);
                if (!checkNext.ok) {
                    const err = new Error(checkNext.error || 'Redirección bloqueada por seguridad');
                    err.status = 403;
                    throw err;
                }
                currentUrl = checkNext.url;
                continue;
            }
        }

        if (response.status < 200 || response.status >= 300) {
            const err = new Error(`El sitio remoto respondió HTTP ${response.status}`);
            err.status = 502;
            throw err;
        }

        const downloadMeta = evaluateDownloadHeaders(response.headers, currentUrl);
        if (downloadMeta.contentLength && downloadMeta.contentLength > MAX_CAPTURE_BYTES) {
            const err = new Error('El archivo excede el límite máximo permitido de 15 MB.');
            err.status = 413;
            throw err;
        }

        const contentType = String(readHeaderValue(response.headers, 'content-type') || 'application/octet-stream').split(';')[0].trim().toLowerCase();
        const extCheck = validateCaptureExtension(downloadMeta.suggestedFileName, contentType);
        if (!extCheck.ok) {
            const err = new Error(extCheck.error);
            err.status = 400;
            throw err;
        }

        return {
            buffer: response.buffer,
            finalUrl: currentUrl,
            mimeType: contentType,
            suggestedFileName: downloadMeta.suggestedFileName,
            sizeBytes: response.buffer.length
        };
    }

    const err = new Error('Demasiadas redirecciones al intentar capturar la descarga.');
    err.status = 502;
    throw err;
}

/**
 * Persiste en disco (uploads/web-explorer) y BD (web_explorer_downloads) un archivo capturado
 * respetando cuota por usuario (máx. 50 archivos / 150 MB).
 */
async function persistCapturedFileOnServer({ pool, user, buffer, filename, mimeType, sourceUrl = null, notes = null }) {
    await ensureWebExplorerSchema(pool);

    const userId = user?.id ? Number(user.id) : null;
    if (userId) {
        const [[quota]] = await pool.query(
            `SELECT COUNT(*) AS file_count, COALESCE(SUM(size_bytes), 0) AS total_bytes
             FROM web_explorer_downloads
             WHERE user_id = ?`,
            [userId]
        );
        const currentFiles = Number(quota?.file_count || 0);
        const currentBytes = Number(quota?.total_bytes || 0);
        if (currentFiles >= MAX_CAPTURES_PER_USER) {
            const err = new Error(`Cuota alcanzada: máximo ${MAX_CAPTURES_PER_USER} descargas guardadas por usuario. Elimine archivos antiguos para guardar nuevos.`);
            err.status = 413;
            throw err;
        }
        if ((currentBytes + buffer.length) > MAX_STORAGE_BYTES_PER_USER) {
            const err = new Error('Cuota de almacenamiento alcanzada (150 MB por usuario). Elimine descargas antiguas para liberar espacio.');
            err.status = 413;
            throw err;
        }
    }

    await fsp.mkdir(WEB_EXPLORER_UPLOADS_DIR, { recursive: true });

    const safeOriginal = sanitizeDownloadFilename(filename, mimeType);
    const storedName = `${Date.now()}-${crypto.randomUUID()}-${safeOriginal}`;
    const targetPath = path.join(WEB_EXPLORER_UPLOADS_DIR, storedName);
    const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');

    await fsp.writeFile(targetPath, buffer);

    const userName = String(user?.nombre || user?.name || user?.username || '').trim().slice(0, 120) || null;
    const cleanMime = String(mimeType || 'application/octet-stream').split(';')[0].trim().slice(0, 120) || 'application/octet-stream';
    const cleanUrl = sourceUrl ? String(sourceUrl).slice(0, 2048) : null;
    const cleanNotes = notes ? String(notes).trim().slice(0, 500) : null;

    const [insertRes] = await pool.query(
        `INSERT INTO web_explorer_downloads
            (user_id, user_name, original_filename, stored_filename, mime_type, size_bytes, sha256, source_url, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [userId, userName, safeOriginal, storedName, cleanMime, buffer.length, sha256, cleanUrl, cleanNotes]
    );

    return {
        id: insertRes.insertId,
        user_id: userId,
        user_name: userName,
        original_filename: safeOriginal,
        mime_type: cleanMime,
        size_bytes: buffer.length,
        sha256,
        source_url: cleanUrl,
        notes: cleanNotes,
        file_url: `/api/web-explorer/downloads/${insertRes.insertId}/file`,
        created_at: new Date().toISOString()
    };
}

/**
 * GET /api/web-explorer/check?url=...
 * Comprueba si una URL pública permite iframe y si corresponde a un archivo descargable.
 */
router.get('/check', authenticateToken, async (req, res) => {
    const rawUrl = req.query?.url;
    const validation = validatePublicWebUrl(rawUrl);
    if (!validation.ok) {
        return res.status(400).json({ ok: false, message: validation.error });
    }

    try {
        const result = await probeExternalWebHeaders(validation.url);
        return res.json(result);
    } catch (err) {
        if (err && err.status === 403) {
            return res.status(403).json({ ok: false, message: err.message });
        }
        return res.json({
            ok: true,
            url: validation.url,
            finalUrl: validation.url,
            statusCode: null,
            contentType: null,
            embeddable: true,
            isDownloadable: false,
            suggestedFileName: null,
            contentLength: null,
            probeWarning: 'No se pudieron pre-validar las cabeceras desde el servidor; intentando carga directa en navegador.',
            xFrameOptions: null,
            frameAncestors: null,
            blockReason: null
        });
    }
});

/**
 * GET /api/web-explorer/downloads
 * Lista las descargas capturadas y guardadas en el servidor.
 */
router.get('/downloads', authenticateToken, async (req, res) => {
    try {
        const pool = getDb();
        await ensureWebExplorerSchema(pool);
        const showAll = isAdminUser(req.user) && req.query?.scope === 'all';
        const sql = showAll
            ? `SELECT id, user_id, user_name, original_filename, mime_type, size_bytes, sha256, source_url, notes, created_at
               FROM web_explorer_downloads
               ORDER BY id DESC
               LIMIT 100`
            : `SELECT id, user_id, user_name, original_filename, mime_type, size_bytes, sha256, source_url, notes, created_at
               FROM web_explorer_downloads
               WHERE user_id = ?
               ORDER BY id DESC
               LIMIT 100`;
        const params = showAll ? [] : [Number(req.user.id)];
        const [rows] = await pool.query(sql, params);
        const items = rows.map((r) => ({
            ...r,
            file_url: `/api/web-explorer/downloads/${r.id}/file`
        }));
        return res.json({ ok: true, items });
    } catch (err) {
        return sendSafeError(res, err, 'Error listando descargas guardadas.');
    }
});

/**
 * POST /api/web-explorer/downloads/capture-url
 * Captura una descarga desde una URL hacia la pantalla (binario temporal) o hacia el servidor (persistente).
 */
router.post('/downloads/capture-url', authenticateToken, async (req, res) => {
    const rawUrl = req.body?.url;
    const mode = ['screen', 'server', 'both'].includes(req.body?.mode) ? req.body.mode : 'screen';
    const customFilename = req.body?.filename;
    const notes = req.body?.notes;

    const validation = validatePublicWebUrl(rawUrl);
    if (!validation.ok) {
        return res.status(400).json({ ok: false, message: validation.error });
    }

    try {
        const captured = await fetchExternalFileWithSsrfGuard(validation.url);
        const finalFilename = sanitizeDownloadFilename(customFilename || captured.suggestedFileName, captured.mimeType);
        const extCheck = validateCaptureExtension(finalFilename, captured.mimeType);
        if (!extCheck.ok) {
            return res.status(400).json({ ok: false, message: extCheck.error });
        }

        if (mode === 'screen') {
            res.setHeader('X-Content-Type-Options', 'nosniff');
            res.setHeader('Content-Type', captured.mimeType || 'application/octet-stream');
            res.setHeader('X-Captured-Filename', encodeURIComponent(finalFilename));
            res.setHeader('X-Captured-Mime', captured.mimeType || 'application/octet-stream');
            res.setHeader('X-Captured-Source', encodeURIComponent(captured.finalUrl || validation.url));
            res.setHeader('Content-Disposition', `inline; filename="${finalFilename.replace(/"/g, '')}"`);
            return res.send(captured.buffer);
        }

        const pool = getDb();
        const item = await persistCapturedFileOnServer({
            pool,
            user: req.user,
            buffer: captured.buffer,
            filename: finalFilename,
            mimeType: captured.mimeType,
            sourceUrl: captured.finalUrl || validation.url,
            notes
        });

        return res.status(201).json({ ok: true, mode, item });
    } catch (err) {
        const status = err?.status && err.status >= 400 && err.status < 600 ? err.status : 502;
        return res.status(status).json({ ok: false, message: err?.message || 'No se pudo capturar el archivo desde la URL.' });
    }
});

/**
 * POST /api/web-explorer/downloads/upload
 * Recibe un archivo capturado/soltado en el navegador (base64) y lo guarda en el servidor.
 */
router.post('/downloads/upload', authenticateToken, async (req, res) => {
    try {
        const { filename, mimeType = 'application/octet-stream', base64Data, sourceUrl = null, notes = null } = req.body || {};
        if (!base64Data || typeof base64Data !== 'string') {
            return res.status(400).json({ ok: false, message: 'No se recibió el contenido del archivo.' });
        }

        const cleanBase64 = base64Data.includes('base64,') ? base64Data.split('base64,').pop() : base64Data;
        const buffer = Buffer.from(cleanBase64, 'base64');
        if (!buffer.length) {
            return res.status(400).json({ ok: false, message: 'El archivo recibido está vacío.' });
        }
        if (buffer.length > MAX_CAPTURE_BYTES) {
            return res.status(413).json({ ok: false, message: 'El archivo excede el máximo de 15 MB.' });
        }

        const safeName = sanitizeDownloadFilename(filename || `captura_${Date.now()}`, mimeType);
        const extCheck = validateCaptureExtension(safeName, mimeType);
        if (!extCheck.ok) {
            return res.status(400).json({ ok: false, message: extCheck.error });
        }

        const pool = getDb();
        const item = await persistCapturedFileOnServer({
            pool,
            user: req.user,
            buffer,
            filename: safeName,
            mimeType,
            sourceUrl,
            notes
        });

        return res.status(201).json({ ok: true, item });
    } catch (err) {
        if (err && err.status && err.status >= 400 && err.status < 500) {
            return res.status(err.status).json({ ok: false, message: err.message });
        }
        return sendSafeError(res, err, 'Error guardando descarga en el servidor.');
    }
});

/**
 * GET /api/web-explorer/downloads/:id/file
 * Sirve un archivo capturado guardado en servidor para vista previa en pantalla o descarga.
 */
router.get('/downloads/:id/file', authenticateToken, async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ ok: false, message: 'ID de descarga inválido.' });
    }

    try {
        const pool = getDb();
        await ensureWebExplorerSchema(pool);
        const [rows] = await pool.query(`SELECT * FROM web_explorer_downloads WHERE id = ? LIMIT 1`, [id]);
        const row = rows?.[0];
        if (!row) {
            return res.status(404).json({ ok: false, message: 'Descarga no encontrada.' });
        }
        if (Number(row.user_id) !== Number(req.user.id) && !isAdminUser(req.user)) {
            return res.status(403).json({ ok: false, message: 'Sin permiso para acceder a este archivo.' });
        }

        const safeStored = path.basename(String(row.stored_filename || ''));
        const filePath = path.join(WEB_EXPLORER_UPLOADS_DIR, safeStored);
        if (!safeStored || !fs.existsSync(filePath)) {
            return res.status(404).json({ ok: false, message: 'El archivo ya no existe en el servidor.' });
        }

        const ext = path.extname(row.original_filename || '').toLowerCase();
        const forceAttachment = req.query?.download === '1' || !INLINE_PREVIEW_EXTENSIONS.has(ext);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Content-Type', row.mime_type || 'application/octet-stream');
        res.setHeader(
            'Content-Disposition',
            `${forceAttachment ? 'attachment' : 'inline'}; filename="${String(row.original_filename || safeStored).replace(/"/g, '')}"`
        );
        return res.sendFile(filePath);
    } catch (err) {
        return sendSafeError(res, err, 'Error leyendo archivo guardado.');
    }
});

/**
 * DELETE /api/web-explorer/downloads/:id
 * Elimina un archivo capturado del servidor y su registro.
 */
router.delete('/downloads/:id', authenticateToken, async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ ok: false, message: 'ID de descarga inválido.' });
    }

    try {
        const pool = getDb();
        await ensureWebExplorerSchema(pool);
        const [rows] = await pool.query(`SELECT * FROM web_explorer_downloads WHERE id = ? LIMIT 1`, [id]);
        const row = rows?.[0];
        if (!row) {
            return res.status(404).json({ ok: false, message: 'Descarga no encontrada.' });
        }
        if (Number(row.user_id) !== Number(req.user.id) && !isAdminUser(req.user)) {
            return res.status(403).json({ ok: false, message: 'Sin permiso para eliminar este archivo.' });
        }

        const safeStored = path.basename(String(row.stored_filename || ''));
        if (safeStored) {
            const filePath = path.join(WEB_EXPLORER_UPLOADS_DIR, safeStored);
            await fsp.unlink(filePath).catch(() => {});
        }
        await pool.query(`DELETE FROM web_explorer_downloads WHERE id = ?`, [id]);
        return res.json({ ok: true, id });
    } catch (err) {
        return sendSafeError(res, err, 'Error eliminando descarga.');
    }
});

/**
 * GET /api/web-explorer/remote/status
 * Verifica si el servicio de Navegador Remoto en 169.58.207.115 está activo.
 */
router.get('/remote/status', authenticateToken, async (_req, res) => {
    const status = await checkRemoteBrowserHealth();
    return res.json(status);
});

/**
 * POST /api/web-explorer/remote/downloads/:downloadId/transfer
 * Transfiere una descarga capturada por Chromium remoto hacia la pantalla o hacia el servidor.
 */
router.post('/remote/downloads/:downloadId/transfer', authenticateToken, async (req, res) => {
    const downloadId = path.basename(String(req.params.downloadId || ''));
    const sessionId = path.basename(String(req.body?.sessionId || ''));
    const mode = ['screen', 'server', 'both'].includes(req.body?.mode) ? req.body.mode : 'both';
    const customFilename = req.body?.filename;
    const notes = req.body?.notes;

    if (!downloadId || !sessionId) {
        return res.status(400).json({ ok: false, message: 'Se requiere sessionId y downloadId válidos.' });
    }
    if (!getUserRemoteSession(req.user.id, sessionId) && !isAdminUser(req.user)) {
        return res.status(403).json({ ok: false, message: 'No tienes permiso sobre esta sesión de navegador remoto.' });
    }

    try {
        const fetched = await fetchRemoteDownload({ sessionId, downloadId });
        if (fetched.sizeBytes > MAX_CAPTURE_BYTES) {
            return res.status(413).json({ ok: false, message: 'El archivo excede el límite máximo permitido de 15 MB.' });
        }

        const finalFilename = sanitizeDownloadFilename(customFilename || fetched.filename, fetched.mimeType);
        const extCheck = validateCaptureExtension(finalFilename, fetched.mimeType);
        if (!extCheck.ok) {
            return res.status(400).json({ ok: false, message: extCheck.error });
        }

        if (mode === 'screen') {
            res.setHeader('X-Content-Type-Options', 'nosniff');
            res.setHeader('Content-Type', fetched.mimeType || 'application/octet-stream');
            res.setHeader('X-Captured-Filename', encodeURIComponent(finalFilename));
            res.setHeader('X-Captured-Mime', fetched.mimeType || 'application/octet-stream');
            if (fetched.sourceUrl) {
                res.setHeader('X-Captured-Source', encodeURIComponent(fetched.sourceUrl));
            }
            res.setHeader('Content-Disposition', `inline; filename="${finalFilename.replace(/"/g, '')}"`);
            return res.send(fetched.buffer);
        }

        const pool = getDb();
        const item = await persistCapturedFileOnServer({
            pool,
            user: req.user,
            buffer: fetched.buffer,
            filename: finalFilename,
            mimeType: fetched.mimeType,
            sourceUrl: fetched.sourceUrl || req.body?.sourceUrl || null,
            notes
        });

        return res.status(201).json({ ok: true, mode, item });
    } catch (err) {
        const status = err?.status && err.status >= 400 && err.status < 600 ? err.status : 502;
        return res.status(status).json({ ok: false, message: err?.message || 'Error al transferir descarga remota.' });
    }
});

module.exports = router;
module.exports.isPrivateIpAddress = isPrivateIpAddress;
module.exports.validatePublicWebUrl = validatePublicWebUrl;
module.exports.assertPublicHostDns = assertPublicHostDns;
module.exports.evaluateFrameHeaders = evaluateFrameHeaders;
module.exports.evaluateDownloadHeaders = evaluateDownloadHeaders;
module.exports.sanitizeDownloadFilename = sanitizeDownloadFilename;
module.exports.validateCaptureExtension = validateCaptureExtension;
module.exports.ensureWebExplorerSchema = ensureWebExplorerSchema;
module.exports.persistCapturedFileOnServer = persistCapturedFileOnServer;
module.exports.MAX_CAPTURES_PER_USER = MAX_CAPTURES_PER_USER;
module.exports.MAX_STORAGE_BYTES_PER_USER = MAX_STORAGE_BYTES_PER_USER;

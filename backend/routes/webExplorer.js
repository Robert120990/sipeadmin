const express = require('express');
const dns = require('dns').promises;
const net = require('net');
const { authenticateToken } = require('../middleware/auth');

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

const MAX_REDIRECT_HOPS = 3;
const PROBE_TIMEOUT_MS = 4500;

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
        if (a === 0) return true; // 0.0.0.0/8
        if (a === 10) return true; // 10.0.0.0/8
        if (a === 127) return true; // 127.0.0.0/8
        if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
        if (a === 169 && b === 254) return true; // Link-local / cloud metadata 169.254.0.0/16
        if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
        if (a === 192 && b === 168) return true; // 192.168.0.0/16
        if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24
        if (a >= 224) return true; // Multicast / reserved
        return false;
    }

    if (ipVersion === 6) {
        if (clean === '::' || clean === '::1') return true;
        if (clean.startsWith('::ffff:')) {
            return isPrivateIpAddress(clean.slice(7));
        }
        const firstHextet = parseInt(clean.split(':')[0] || '0', 16);
        if (Number.isNaN(firstHextet)) return true;
        if ((firstHextet & 0xfe00) === 0xfc00) return true; // Unique local fc00::/7
        if ((firstHextet & 0xffc0) === 0xfe80) return true; // Link-local fe80::/10
        if ((firstHextet & 0xff00) === 0xff00) return true; // Multicast ff00::/8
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
 * Resuelve DNS del host y verifica que ninguna IP resuelta sea privada o interna (SSRF).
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
        return;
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
}

/**
 * Evalúa las cabeceras HTTP X-Frame-Options y Content-Security-Policy (frame-ancestors)
 * para detectar si un sitio permite cargarse dentro de un iframe en SIPE Admin.
 * @param {Headers|Record<string,string>} headers
 * @param {string} [targetHost]
 * @returns {{ embeddable: boolean, xFrameOptions: string|null, frameAncestors: string|null, blockReason: string|null }}
 */
function evaluateFrameHeaders(headers, targetHost = '') {
    const readHeader = (name) => {
        if (!headers) return null;
        if (typeof headers.get === 'function') return headers.get(name);
        const key = Object.keys(headers).find((k) => k.toLowerCase() === name.toLowerCase());
        return key ? headers[key] : null;
    };

    const rawXfo = readHeader('x-frame-options');
    const xFrameOptions = rawXfo ? String(rawXfo).trim() : null;
    const rawCsp = readHeader('content-security-policy');

    let frameAncestors = null;
    if (rawCsp) {
        const directives = String(rawCsp).split(';');
        const faDir = directives.find((d) => d.trim().toLowerCase().startsWith('frame-ancestors'));
        if (faDir) {
            frameAncestors = faDir.trim().slice('frame-ancestors'.length).trim();
        }
    }

    // CSP frame-ancestors tiene precedencia moderna sobre X-Frame-Options en navegadores actuales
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
 * Ejecuta HEAD (con fallback GET abortado al recibir cabeceras) siguiendo redirecciones con validación SSRF.
 * @param {string} initialUrl
 */
async function probeExternalWebHeaders(initialUrl) {
    let currentUrl = initialUrl;

    for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop += 1) {
        const parsed = new URL(currentUrl);
        await assertPublicHostDns(parsed.hostname);

        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);

        try {
            let response = await fetch(currentUrl, {
                method: 'HEAD',
                redirect: 'manual',
                signal: controller.signal,
                headers: {
                    'User-Agent': 'SIPE-Admin-WebExplorer/1.0 (+https://admin.sipesv.com)',
                    'Accept': 'text/html,application/xhtml+xml,application/pdf,*/*;q=0.8'
                }
            });

            if (response.status === 405 || response.status === 501) {
                response = await fetch(currentUrl, {
                    method: 'GET',
                    redirect: 'manual',
                    signal: controller.signal,
                    headers: {
                        'User-Agent': 'SIPE-Admin-WebExplorer/1.0 (+https://admin.sipesv.com)',
                        'Accept': 'text/html,application/xhtml+xml,application/pdf,*/*;q=0.8'
                    }
                });
                // No necesitamos el cuerpo de respuesta, solo cabeceras
                if (response.body && typeof response.body.cancel === 'function') {
                    response.body.cancel().catch(() => {});
                }
            }

            if (response.status >= 300 && response.status < 400) {
                const loc = response.headers.get('location');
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
            return {
                ok: true,
                url: initialUrl,
                finalUrl: currentUrl,
                statusCode: response.status,
                contentType: response.headers.get('content-type') || null,
                ...frameInfo
            };
        } finally {
            clearTimeout(timeout);
        }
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
        blockReason: null
    };
}

/**
 * GET /api/web-explorer/check?url=...
 * Comprueba si una URL pública permite ser embebida en iframe o requiere abrirse en ventana acoplada.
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
        // Si el servidor remoto rechazó HEAD/GET desde VPS (ej. WAF/timeout), devolvemos embeddable: true para que el navegador intente cargarlo directamente
        return res.json({
            ok: true,
            url: validation.url,
            finalUrl: validation.url,
            statusCode: null,
            contentType: null,
            embeddable: true,
            probeWarning: 'No se pudieron pre-validar las cabeceras desde el servidor; intentando carga directa en navegador.',
            xFrameOptions: null,
            frameAncestors: null,
            blockReason: null
        });
    }
});

module.exports = router;
module.exports.isPrivateIpAddress = isPrivateIpAddress;
module.exports.validatePublicWebUrl = validatePublicWebUrl;
module.exports.assertPublicHostDns = assertPublicHostDns;
module.exports.evaluateFrameHeaders = evaluateFrameHeaders;

const dns = require('dns').promises;
const net = require('net');

const BLOCKED_HOSTNAMES = new Set([
    'localhost',
    'localhost.localdomain',
    'ip6-localhost',
    'ip6-loopback',
    '0.0.0.0',
    'broadcasthost'
]);

/**
 * Determina si una IPv4 o IPv6 pertenece a rangos privados, locales o reservados (protección SSRF).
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
 * Valida y normaliza una URL HTTP/HTTPS pública segura.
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
        return { ok: false, error: 'No está permitido acceder a direcciones locales o internas.' };
    }
    if (net.isIP(host)) {
        if (isPrivateIpAddress(host)) {
            return { ok: false, error: 'No está permitido acceder a direcciones IP privadas o reservadas.' };
        }
    } else if (!host.includes('.')) {
        return { ok: false, error: 'Ingresa un dominio público completo (ej. sys.sipesv.com).' };
    }

    return { ok: true, url: parsed.toString(), parsed };
}

/**
 * Resuelve DNS del host y verifica que ninguna IP sea privada/interna (SSRF).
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

module.exports = {
    isPrivateIpAddress,
    validatePublicWebUrl,
    assertPublicHostDns
};

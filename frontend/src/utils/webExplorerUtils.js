export const WEB_EXPLORER_PATH = '/dashboard/explorador-web';
export const WEB_EXPLORER_PENDING_URL_KEY = 'sipe_web_explorer_pending_url';
export const WEB_EXPLORER_EVENT_OPEN_URL = 'sipe-web-explorer-open-url';

/**
 * Normaliza una entrada de URL en el navegador (auto-antepone https:// y bloquea esquemas inseguros).
 * @param {string} raw
 * @returns {{ ok: boolean, url?: string, error?: string }}
 */
export const normalizeBrowserUrl = (raw = '') => {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return { ok: false, error: 'Escribe una dirección web para navegar.' };

    const lower = trimmed.toLowerCase();
    if (
        lower.startsWith('javascript:')
        || lower.startsWith('data:')
        || lower.startsWith('vbscript:')
        || lower.startsWith('file:')
    ) {
        return { ok: false, error: 'Esquema de URL bloqueado por seguridad.' };
    }

    const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    try {
        const parsed = new URL(withScheme);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
            return { ok: false, error: 'Solo se permiten direcciones HTTP o HTTPS.' };
        }
        return { ok: true, url: parsed.toString() };
    } catch {
        return { ok: false, error: 'La dirección ingresada no es una URL válida.' };
    }
};

/**
 * Detecta si un texto de búsqueda parece una URL o dominio público directo.
 * @param {string} raw
 * @returns {string|null}
 */
export const extractDirectUrlCandidate = (raw = '') => {
    const clean = String(raw || '').trim();
    if (!clean || /\s/.test(clean)) return null;
    if (/^https?:\/\/[^\s]+/i.test(clean)) {
        const norm = normalizeBrowserUrl(clean);
        return norm.ok ? norm.url : null;
    }
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/[^\s]*)?$/i.test(clean)) {
        const norm = normalizeBrowserUrl(clean);
        return norm.ok ? norm.url : null;
    }
    return null;
};

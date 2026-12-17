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

export const SEARCH_ENGINES = {
    bing: {
        id: 'bing',
        label: 'Bing',
        buildUrl: (query) => `https://www.bing.com/search?q=${encodeURIComponent(query)}&setlang=es`
    },
    google: {
        id: 'google',
        label: 'Google',
        buildUrl: (query) => `https://www.google.com/search?q=${encodeURIComponent(query)}&hl=es`
    }
};

/**
 * Resuelve la entrada de la barra de direcciones estilo Omnibox:
 * - URLs o dominios válidos navegan directamente.
 * - Cualquier otro texto o frase se abre en el buscador configurado (Bing por defecto, compatible con navegador remoto).
 * @param {string} raw
 * @param {{ searchEngine?: 'bing'|'google' }} [options]
 * @returns {{ ok: boolean, url?: string, isSearch?: boolean, query?: string, searchEngine?: string, error?: string }}
 */
export const resolveOmniboxInput = (raw = '', { searchEngine = 'bing' } = {}) => {
    const trimmed = String(raw || '').trim();
    if (!trimmed) {
        return { ok: false, error: 'Escribe una búsqueda o dirección web.' };
    }

    const lower = trimmed.toLowerCase();
    if (
        lower.startsWith('javascript:')
        || lower.startsWith('data:')
        || lower.startsWith('vbscript:')
        || lower.startsWith('file:')
    ) {
        return { ok: false, error: 'Esquema de URL bloqueado por seguridad.' };
    }

    if (/^https?:\/\/[^\s]+$/i.test(trimmed)) {
        const norm = normalizeBrowserUrl(trimmed);
        return norm.ok ? { ok: true, url: norm.url, isSearch: false } : norm;
    }

    if (!/\s/.test(trimmed) && /^[a-z0-9-]+(\.[a-z0-9-]+)+([/:?#][^\s]*)?$/i.test(trimmed)) {
        const norm = normalizeBrowserUrl(trimmed);
        if (norm.ok) return { ok: true, url: norm.url, isSearch: false };
    }

    const engine = SEARCH_ENGINES[searchEngine] || SEARCH_ENGINES.bing;
    return {
        ok: true,
        url: engine.buildUrl(trimmed),
        isSearch: true,
        query: trimmed,
        searchEngine: engine.id
    };
};

/**
 * Formatea tamaño en bytes legible para UI (B, KB, MB).
 * @param {number} bytes
 */
export const formatBytesHuman = (bytes = 0) => {
    const n = Number(bytes || 0);
    if (!Number.isFinite(n) || n <= 0) return '0 B';
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(2)} MB`;
};

/**
 * Clasifica cómo previsualizar en pantalla un archivo capturado.
 * @param {string} filename
 * @param {string} mimeType
 * @returns {'pdf'|'image'|'spreadsheet'|'text'|'binary'}
 */
export const getCapturePreviewKind = (filename = '', mimeType = '') => {
    const lowerName = String(filename || '').toLowerCase();
    const cleanMime = String(mimeType || '').split(';')[0].trim().toLowerCase();

    if (cleanMime === 'application/pdf' || lowerName.endsWith('.pdf')) return 'pdf';
    if (cleanMime.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/.test(lowerName)) return 'image';
    if (
        cleanMime === 'text/csv'
        || cleanMime === 'application/csv'
        || cleanMime === 'application/vnd.ms-excel'
        || cleanMime.includes('spreadsheetml')
        || /\.(xlsx|xls|csv)$/.test(lowerName)
    ) {
        return 'spreadsheet';
    }
    if (
        cleanMime.startsWith('text/')
        || cleanMime === 'application/json'
        || cleanMime === 'application/xml'
        || /\.(txt|json|xml|log)$/.test(lowerName)
    ) {
        return 'text';
    }
    return 'binary';
};

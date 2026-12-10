import api from '../services/api';

const CATALOG_TTL_MS = 120_000;

let cachedItems = null;
let cachedAt = 0;
let inFlightPromise = null;
const listeners = new Set();

function normalizeCatalogItem(item) {
    if (!item || typeof item !== 'object') return item;
    return {
        ...item,
        uso_count: Number(item.usos_count ?? item.uso_count ?? 0),
        alias: item.palabras_clave || item.alias || ''
    };
}

function notifyListeners(items) {
    for (const fn of listeners) {
        try {
            fn(items);
        } catch {
            // ignore subscriber error
        }
    }
}

export function subscribeConceptosCatalog(listener) {
    if (typeof listener !== 'function') return () => {};
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

export function getSnapshotConceptosCatalog() {
    if (!Array.isArray(cachedItems)) return null;
    if (Date.now() - cachedAt > CATALOG_TTL_MS) return null;
    return cachedItems;
}

export async function loadConceptosCatalog({ force = false } = {}) {
    if (!force && Array.isArray(cachedItems) && Date.now() - cachedAt <= CATALOG_TTL_MS) {
        return cachedItems;
    }

    if (!force && inFlightPromise) {
        return inFlightPromise;
    }

    inFlightPromise = api
        .get('/bancos/conceptos', {
            params: { activo: 1, limit: 250 }
        })
        .then((res) => {
            const raw = res?.data?.conceptos || res?.data?.items || [];
            const normalized = Array.isArray(raw) ? raw.map(normalizeCatalogItem) : [];
            cachedItems = normalized;
            cachedAt = Date.now();
            notifyListeners(normalized);
            return normalized;
        })
        .catch(() => {
            return Array.isArray(cachedItems) ? cachedItems : [];
        })
        .finally(() => {
            inFlightPromise = null;
        });

    return inFlightPromise;
}

export function upsertConceptoInCache(item) {
    if (!item || typeof item !== 'object') return;
    const normalized = normalizeCatalogItem(item);
    const base = Array.isArray(cachedItems) ? [...cachedItems] : [];
    const idx = base.findIndex(
        (c) => (normalized.id && c.id === normalized.id) ||
            (normalized.codigo && c.codigo === normalized.codigo)
    );
    if (idx >= 0) {
        base[idx] = { ...base[idx], ...normalized };
    } else {
        base.unshift(normalized);
    }
    cachedItems = base;
    cachedAt = Date.now();
    notifyListeners(cachedItems);
}

export function invalidateConceptosCatalogCache() {
    cachedItems = null;
    cachedAt = 0;
    inFlightPromise = null;
    notifyListeners(null);
}

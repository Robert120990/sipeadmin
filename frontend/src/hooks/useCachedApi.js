import { useState, useEffect, useCallback, useRef } from 'react';

const responseCache = new Map();
const inFlightRequests = new Map();
const keyVersions = new Map();

const DEFAULT_TTL_MS = 60_000;

function bumpKeyVersion(key) {
    keyVersions.set(key, (keyVersions.get(key) || 0) + 1);
}

/**
 * Invalida entradas de la caché en memoria para una clave exacta, prefijo o expresión regular.
 * Si no se pasa argumento, limpia toda la caché.
 *
 * @param {string|RegExp|null|undefined} [prefix]
 */
export function invalidateCachedApi(prefix) {
    if (prefix === undefined || prefix === null || prefix === '') {
        for (const key of responseCache.keys()) bumpKeyVersion(key);
        for (const key of inFlightRequests.keys()) bumpKeyVersion(key);
        responseCache.clear();
        inFlightRequests.clear();
        return;
    }

    const matches = (key) => {
        if (prefix instanceof RegExp) return prefix.test(key);
        const p = String(prefix);
        return key === p || key.startsWith(p);
    };

    for (const key of Array.from(responseCache.keys())) {
        if (matches(key)) {
            bumpKeyVersion(key);
            responseCache.delete(key);
        }
    }

    for (const key of Array.from(inFlightRequests.keys())) {
        if (matches(key)) {
            bumpKeyVersion(key);
            inFlightRequests.delete(key);
        }
    }
}

/**
 * Hook React con caché en memoria por clave, TTL configurable,
 * deduplicación de promesas concurrentes y cancelación con AbortController al desmontar.
 *
 * @param {string|null|undefined} cacheKey - Clave única de caché; si es falsy, no ejecuta la consulta.
 * @param {(ctx: { signal: AbortSignal }) => Promise<any>} fetcher - Función asíncrona que retorna los datos.
 * @param {Object} [options]
 * @param {number} [options.ttl=60000] - Tiempo de vida de caché en milisegundos.
 * @param {boolean} [options.enabled=true] - Habilita la ejecución automática.
 * @param {any} [options.initialData=null] - Valor inicial antes de cargar.
 * @param {Function} [options.onSuccess] - Callback al recibir datos.
 * @param {Function} [options.onError] - Callback al ocurrir un error (no AbortError).
 */
export function useCachedApi(cacheKey, fetcher, options = {}) {
    const {
        ttl = DEFAULT_TTL_MS,
        enabled = true,
        initialData = null,
        onSuccess,
        onError
    } = options;

    const fetcherRef = useRef(fetcher);
    fetcherRef.current = fetcher;

    const onSuccessRef = useRef(onSuccess);
    onSuccessRef.current = onSuccess;

    const onErrorRef = useRef(onError);
    onErrorRef.current = onError;

    const readValidCache = useCallback((key) => {
        if (!key) return null;
        const entry = responseCache.get(key);
        if (!entry) return null;
        if (entry.expiresAt <= Date.now()) {
            responseCache.delete(key);
            return null;
        }
        return entry;
    }, []);

    const initialCached = enabled ? readValidCache(cacheKey) : null;
    const [data, setData] = useState(() => (initialCached ? initialCached.data : initialData));
    const [loading, setLoading] = useState(() => Boolean(enabled && cacheKey && !initialCached));
    const [error, setError] = useState(null);
    const [isFromCache, setIsFromCache] = useState(() => Boolean(initialCached));

    const mountedRef = useRef(true);
    const activeTokenRef = useRef(null);

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
        };
    }, []);

    const cleanupSubscription = useCallback((token) => {
        if (!token) return;
        const { key, entry } = token;
        if (!entry) return;
        entry.subscribers.delete(token);
        if (entry.subscribers.size === 0) {
            entry.controller.abort();
            if (inFlightRequests.get(key) === entry) {
                inFlightRequests.delete(key);
            }
        }
    }, []);

    const executeFetch = useCallback(async ({ force = false } = {}) => {
        if (!cacheKey || typeof fetcherRef.current !== 'function') {
            return null;
        }

        if (!force) {
            const cached = readValidCache(cacheKey);
            if (cached) {
                if (mountedRef.current) {
                    setData(cached.data);
                    setError(null);
                    setLoading(false);
                    setIsFromCache(true);
                }
                return cached.data;
            }
        } else {
            responseCache.delete(cacheKey);
            bumpKeyVersion(cacheKey);
            const previousEntry = inFlightRequests.get(cacheKey);
            if (previousEntry) {
                inFlightRequests.delete(cacheKey);
                previousEntry.controller.abort();
            }
        }

        if (activeTokenRef.current) {
            cleanupSubscription(activeTokenRef.current);
            activeTokenRef.current = null;
        }

        let entry = !force ? inFlightRequests.get(cacheKey) : null;
        if (!entry) {
            const controller = new AbortController();
            const startVersion = keyVersions.get(cacheKey) || 0;
            const subscribers = new Set();

            const promise = Promise.resolve()
                .then(() => fetcherRef.current({ signal: controller.signal }))
                .then((result) => {
                    const currentVersion = keyVersions.get(cacheKey) || 0;
                    if (!controller.signal.aborted && currentVersion === startVersion && ttl > 0) {
                        responseCache.set(cacheKey, {
                            data: result,
                            expiresAt: Date.now() + ttl
                        });
                    }
                    return result;
                })
                .finally(() => {
                    if (inFlightRequests.get(cacheKey) === entry) {
                        inFlightRequests.delete(cacheKey);
                    }
                });

            entry = { promise, controller, subscribers };
            inFlightRequests.set(cacheKey, entry);
        }

        const token = { key: cacheKey, entry, cancelled: false };
        entry.subscribers.add(token);
        activeTokenRef.current = token;

        if (mountedRef.current) {
            setLoading(true);
            setError(null);
            setIsFromCache(false);
        }

        try {
            const result = await entry.promise;
            if (mountedRef.current && !token.cancelled && activeTokenRef.current === token) {
                setData(result);
                setError(null);
                setLoading(false);
                setIsFromCache(false);
                onSuccessRef.current?.(result);
            }
            return result;
        } catch (err) {
            const isAbort = err?.name === 'AbortError' || err?.code === 'ERR_CANCELED';
            if (mountedRef.current && !token.cancelled && activeTokenRef.current === token) {
                if (!isAbort) {
                    setError(err);
                    setLoading(false);
                    onErrorRef.current?.(err);
                }
            }
            if (isAbort) return null;
            throw err;
        }
    }, [cacheKey, ttl, readValidCache, cleanupSubscription]);

    useEffect(() => {
        if (!enabled || !cacheKey) {
            setLoading(false);
            return undefined;
        }

        executeFetch({ force: false }).catch(() => {
            // El estado de error ya se refleja en `error` y `onError`.
        });

        return () => {
            if (activeTokenRef.current) {
                activeTokenRef.current.cancelled = true;
                cleanupSubscription(activeTokenRef.current);
                activeTokenRef.current = null;
            }
        };
    }, [cacheKey, enabled, executeFetch, cleanupSubscription]);

    const refetch = useCallback(() => executeFetch({ force: true }), [executeFetch]);

    const invalidate = useCallback(() => {
        if (cacheKey) {
            invalidateCachedApi(cacheKey);
        }
    }, [cacheKey]);

    return {
        data,
        loading,
        error,
        refetch,
        invalidate,
        isFromCache
    };
}

export default useCachedApi;

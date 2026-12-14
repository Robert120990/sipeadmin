import { useState, useEffect, useCallback, useRef } from 'react';

const responseCache = new Map();
const inFlightRequests = new Map();
const keyVersions = new Map();

const DEFAULT_TTL_MS = 60_000;

function bumpKeyVersion(key, versionsMap = keyVersions) {
    versionsMap.set(key, (versionsMap.get(key) || 0) + 1);
}

/**
 * Lee una entrada vigente de caché eliminándola si expiró.
 */
export function readCacheEntry(key, cacheMap = responseCache, now = Date.now()) {
    if (!key) return null;
    const entry = cacheMap.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= now) {
        cacheMap.delete(key);
        return null;
    }
    return entry;
}

/**
 * Calcula el estado inicial o de transición al cambiar `cacheKey`.
 */
export function resolveCacheKeyTransitionState({
    cacheKey,
    enabled = true,
    initialData = null,
    cacheMap = responseCache,
    now = Date.now()
} = {}) {
    const cached = enabled ? readCacheEntry(cacheKey, cacheMap, now) : null;
    return {
        data: cached ? cached.data : initialData,
        error: null,
        isFromCache: Boolean(cached),
        loading: Boolean(enabled && cacheKey && !cached)
    };
}

/**
 * Desuscribe un token de un request en vuelo; aborta sólo si no quedan otros suscriptores vivos.
 */
export function detachSubscriberFromEntry(token, inFlightMap = inFlightRequests) {
    if (!token) return;
    token.cancelled = true;
    const { key, entry } = token;
    if (!entry) return;
    entry.subscribers.delete(token);
    if (entry.subscribers.size === 0) {
        entry.controller.abort();
        if (inFlightMap.get(key) === entry) {
            inFlightMap.delete(key);
        }
    }
}

/**
 * Prepara un `force` refetch invalidando caché y desacoplando sin abortar a otros suscriptores vivos.
 */
export function prepareForcedRefetch(
    key,
    activeToken,
    cacheMap = responseCache,
    inFlightMap = inFlightRequests,
    versionsMap = keyVersions
) {
    cacheMap.delete(key);
    bumpKeyVersion(key, versionsMap);
    if (activeToken) {
        detachSubscriberFromEntry(activeToken, inFlightMap);
    }
    const previousEntry = inFlightMap.get(key);
    if (previousEntry) {
        inFlightMap.delete(key);
        if (previousEntry.subscribers.size === 0) {
            previousEntry.controller.abort();
        }
    }
}

export function isAbortError(err) {
    return Boolean(err && (err.name === 'AbortError' || err.code === 'ERR_CANCELED'));
}

/**
 * Determina cómo actualizar estado ante un error (incluyendo AbortError/ERR_CANCELED) sin dejar `loading` atrapado.
 */
export function resolveFetchErrorAction({ err, isMounted, token, activeToken }) {
    const isAbort = isAbortError(err);
    if (!isMounted || token?.cancelled || activeToken !== token) {
        return { shouldUpdateState: false, isAbort };
    }
    if (isAbort) {
        return {
            shouldUpdateState: true,
            isAbort: true,
            shouldSetLoadingFalse: true,
            shouldSetError: false
        };
    }
    return {
        shouldUpdateState: true,
        isAbort: false,
        shouldSetLoadingFalse: true,
        shouldSetError: true
    };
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

    const readValidCache = useCallback((key) => readCacheEntry(key), []);

    const [trackedCacheKey, setTrackedCacheKey] = useState(cacheKey);
    const initialState = resolveCacheKeyTransitionState({ cacheKey, enabled, initialData });
    const [data, setData] = useState(() => initialState.data);
    const [loading, setLoading] = useState(() => initialState.loading);
    const [error, setError] = useState(null);
    const [isFromCache, setIsFromCache] = useState(() => initialState.isFromCache);

    if (!Object.is(trackedCacheKey, cacheKey)) {
        setTrackedCacheKey(cacheKey);
        const nextState = resolveCacheKeyTransitionState({ cacheKey, enabled, initialData });
        setData(nextState.data);
        setError(nextState.error);
        setIsFromCache(nextState.isFromCache);
        setLoading(nextState.loading);
    }

    const mountedRef = useRef(true);
    const activeTokenRef = useRef(null);

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
        };
    }, []);

    const cleanupSubscription = useCallback((token) => {
        detachSubscriberFromEntry(token);
    }, []);

    const executeFetch = useCallback(async ({ force = false } = {}) => {
        if (!cacheKey || typeof fetcherRef.current !== 'function') {
            return null;
        }

        if (!force) {
            const cached = readValidCache(cacheKey);
            if (cached) {
                if (activeTokenRef.current) {
                    cleanupSubscription(activeTokenRef.current);
                    activeTokenRef.current = null;
                }
                if (mountedRef.current) {
                    setData(cached.data);
                    setError(null);
                    setLoading(false);
                    setIsFromCache(true);
                }
                return cached.data;
            }
            if (activeTokenRef.current) {
                cleanupSubscription(activeTokenRef.current);
                activeTokenRef.current = null;
            }
        } else {
            prepareForcedRefetch(cacheKey, activeTokenRef.current);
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
            entry.subscribers.delete(token);
            if (mountedRef.current && !token.cancelled && activeTokenRef.current === token) {
                activeTokenRef.current = null;
                setData(result);
                setError(null);
                setLoading(false);
                setIsFromCache(false);
                onSuccessRef.current?.(result);
            }
            return result;
        } catch (err) {
            entry.subscribers.delete(token);
            const action = resolveFetchErrorAction({
                err,
                isMounted: mountedRef.current,
                token,
                activeToken: activeTokenRef.current
            });
            if (action.shouldUpdateState) {
                activeTokenRef.current = null;
                if (action.shouldSetError) {
                    setError(err);
                    onErrorRef.current?.(err);
                }
                if (action.shouldSetLoadingFalse) {
                    setLoading(false);
                }
            }
            if (action.isAbort) return null;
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

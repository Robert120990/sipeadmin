/* SIPE Admin — Service Worker
 * Estrategia PWA robusta:
 *  - Peticiones de navegación SPA (mode === 'navigate'): Network-First con fallback a /index.html cacheado.
 *    Esto asegura que cualquier ruta (/login, /dashboard, etc.) siempre cargue los bundles de JS actualizados.
 *  - /assets/* (hasheados por Vite): Cache-First con almacenamiento en caché.
 *  - /version.json: Network-First (detector de versiones).
 *  - /api/* y /socket.io/*: NUNCA se cachean (datos dinámicos de sesión).
 *  - Recursos estáticos de shell (iconos, manifest, favicon): Cache-First.
 */

const SW_APP_VERSION = '__SW_APP_VERSION__';
const SW_BUILD_ID = '__SW_BUILD_ID__';
const HAS_STAMPED_BUILD = Boolean(SW_BUILD_ID && !SW_BUILD_ID.startsWith('__SW_'));
const STATIC_CACHE_NAME = HAS_STAMPED_BUILD ? `sipeadmin-${SW_BUILD_ID}` : null;
const VERSION_URL = '/version.json';

async function getActiveCacheName() {
    if (STATIC_CACHE_NAME) return STATIC_CACHE_NAME;
    const keys = await caches.keys();
    const found = keys
        .filter((k) => k.startsWith('sipeadmin-') && k !== 'sipeadmin-unknown')
        .sort()
        .pop();
    return found || 'sipeadmin-shell';
}

self.addEventListener('install', (event) => {
    event.waitUntil(
        (async () => {
            let buildId = HAS_STAMPED_BUILD ? SW_BUILD_ID : 'shell';
            if (buildId === 'shell') {
                try {
                    const res = await fetch(VERSION_URL, { cache: 'no-store' });
                    if (res.ok) {
                        const version = await res.json();
                        if (version?.buildId) buildId = version.buildId;
                    }
                } catch (e) {
                    // Sin red durante install inicial
                }
            }

            const cacheName = `sipeadmin-${buildId}`;
            const cache = await caches.open(cacheName);
            const shellUrls = [
                '/',
                '/index.html',
                VERSION_URL,
                '/manifest.webmanifest',
                '/favicon.svg',
                '/icons/icon-192.png',
                '/icons/icon-512.png',
                '/icons/icon-maskable-512.png',
                '/icons/apple-touch-icon.png',
            ];
            await Promise.all(
                shellUrls.map(async (assetUrl) => {
                    const res = await fetch(new Request(assetUrl, { cache: 'no-store' }));
                    if (res && res.ok) {
                        await cache.put(assetUrl, res);
                    }
                })
            );
            if (!self.registration.active) {
                self.skipWaiting();
            }
        })()
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        (async () => {
            let targetCache = STATIC_CACHE_NAME;
            if (!targetCache) {
                try {
                    const res = await fetch(VERSION_URL, { cache: 'no-store' });
                    if (res.ok) {
                        const v = await res.json();
                        if (v?.buildId) targetCache = `sipeadmin-${v.buildId}`;
                    }
                } catch (e) {
                    // Modo offline
                }
            }

            const keys = await caches.keys();
            if (!targetCache) {
                targetCache = keys.filter((k) => k.startsWith('sipeadmin-')).sort().pop();
            }

            await Promise.all(
                keys.filter((k) => targetCache && k !== targetCache).map((k) => caches.delete(k))
            );
            await self.clients.claim();
        })()
    );
});

async function cacheFirstWithRevalidate(request, { revalidate = false } = {}) {
    const cacheName = await getActiveCacheName();
    const cache = await caches.open(cacheName);
    const cached = await cache.match(request);
    if (cached) {
        if (revalidate) {
            fetch(request)
                .then((res) => {
                    if (res && res.ok) {
                        cache.put(request, res.clone());
                    }
                })
                .catch(() => {});
        }
        return cached;
    }

    try {
        const res = await fetch(request);
        if (res && res.ok) {
            cache.put(request, res.clone());
        }
        return res;
    } catch (err) {
        return Response.error();
    }
}

self.addEventListener('fetch', (event) => {
    const url = new URL(event.request.url);

    // Solo peticiones GET/HEAD y del mismo origen
    if (event.request.method !== 'GET' && event.request.method !== 'HEAD') return;
    if (url.origin !== self.location.origin) return;

    // API y WebSocket nunca se interceptan ni se cachean
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/socket.io/')) return;

    // 1. Petición del detector de versiones: siempre a la red
    if (url.pathname === VERSION_URL) {
        event.respondWith(
            fetch(event.request, { cache: 'no-store' }).catch(async () => {
                const cacheName = await getActiveCacheName();
                const cache = await caches.open(cacheName);
                return (await cache.match(VERSION_URL)) || Response.error();
            })
        );
        return;
    }

    // 2. NAVEGACIÓN SPA (/login, /dashboard, /dashboard/*, etc.):
    // Modo navigate siempre obtiene el index.html nuevo de la red.
    // Si falla (offline), entrega el index.html del shell cacheado.
    if (event.request.mode === 'navigate') {
        event.respondWith(
            fetch(new Request(event.request.url, {
                cache: 'no-store',
                credentials: 'same-origin',
                headers: { 'Cache-Control': 'no-cache' }
            }))
                .then(async (res) => {
                    if (res && res.ok) {
                        const cacheName = await getActiveCacheName();
                        const cache = await caches.open(cacheName);
                        cache.put('/index.html', res.clone());
                    }
                    return res;
                })
                .catch(async () => {
                    const cacheName = await getActiveCacheName();
                    const cache = await caches.open(cacheName);
                    const fallback = (await cache.match('/index.html')) || (await cache.match('/'));
                    return fallback || Response.error();
                })
        );
        return;
    }

    // 3. Assets JS/CSS con hash inmutable: Cache-First sin revalidación innecesaria
    if (url.pathname.startsWith('/assets/')) {
        event.respondWith(cacheFirstWithRevalidate(event.request, { revalidate: false }));
        return;
    }

    // 4. Recursos estáticos generales (iconos, favicon, manifest): stale-while-revalidate
    event.respondWith(cacheFirstWithRevalidate(event.request, { revalidate: true }));
});

// Mensajes de la app (actualización forzada de versión)
self.addEventListener('message', (event) => {
    if (event.data === 'CLEAR_CACHES_AND_SKIP_WAITING') {
        event.waitUntil(
            caches.keys()
                .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
                .finally(() => self.skipWaiting())
        );
        return;
    }
    if (event.data === 'SKIP_WAITING') {
        self.skipWaiting();
    }
});

// Clic en notificaciones nativas / PWA emitidas vía Service Worker
self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const payload = event.notification?.data || {};
    const targetUrl = payload.url || (payload.view === 'email' ? '/dashboard/correo' : '/dashboard');

    event.waitUntil(
        self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
            for (const client of clientList) {
                try {
                    const clientUrl = new URL(client.url);
                    if (clientUrl.origin === self.location.origin && 'focus' in client) {
                        client.postMessage({ type: 'SIPE_NOTIFICATION_CLICK', payload });
                        return client.focus();
                    }
                } catch {
                    // noop
                }
            }
            if (self.clients.openWindow) {
                return self.clients.openWindow(targetUrl);
            }
            return undefined;
        })
    );
});

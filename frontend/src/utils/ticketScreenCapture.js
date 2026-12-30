import { compressTicketImage } from './ticketImageCompressor.js';

export const MAX_AUTO_CAPTURE_NODES = 1600;
export const MAX_MANUAL_CAPTURE_NODES = 4500;
export const AUTO_CAPTURE_TIMEOUT_MS = 2800;
export const MANUAL_CAPTURE_TIMEOUT_MS = 4500;
export const SLOW_CAPTURE_THRESHOLD_MS = 2200;

const IGNORED_CAPTURE_TAGS = new Set([
    'SCRIPT',
    'NOSCRIPT',
    'IFRAME',
    'VIDEO',
    'AUDIO',
    'TEMPLATE',
    'OBJECT',
    'EMBED'
]);

let activeCapturePromise = null;
let lastCaptureWasSlow = false;

export const resetTicketCaptureGuardState = () => {
    activeCapturePromise = null;
    lastCaptureWasSlow = false;
};

/**
 * Determina si un elemento DOM debe omitirse al clonar con html2canvas.
 * Evita clonar pestañas ocultas keep-alive (.ws-pane.is-hidden), overlays de modales/toasts
 * y filas de tabla fuera del viewport inferior (que causan congelamientos "La página no responde").
 */
export const shouldIgnoreElementForTicketCapture = (el, viewportHeight = 900) => {
    if (!el || el.nodeType !== 1) return false;
    const tag = String(el.tagName || '').toUpperCase();
    if (IGNORED_CAPTURE_TAGS.has(tag)) return true;

    if (typeof el.getAttribute === 'function') {
        if (el.getAttribute('data-ticket-capture-ignore') === 'true') return true;
        if (el.getAttribute('aria-hidden') === 'true' && el.hasAttribute?.('data-tab-id')) return true;
    }

    if (el.classList?.contains('is-hidden') && el.classList?.contains('ws-pane')) {
        return true;
    }

    if (el.style?.display === 'none' || el.style?.visibility === 'hidden') {
        return true;
    }

    // Omitir filas de tabla por debajo del borde inferior visible (no altera scroll ni layout superior)
    if (tag === 'TR' && String(el.parentElement?.tagName || '').toUpperCase() === 'TBODY') {
        if (typeof el.getBoundingClientRect === 'function') {
            const rect = el.getBoundingClientRect();
            if (rect && Number.isFinite(rect.top) && rect.top > viewportHeight + 120) {
                return true;
            }
        }
    }

    return false;
};

/**
 * Cuenta de forma acotada los nodos visibles que realmente clonaría html2canvas,
 * deteniéndose inmediatamente al superar `limit` (< 2 ms).
 */
export const estimateVisibleCaptureNodeCount = (rootEl, viewportHeight = 900, limit = MAX_AUTO_CAPTURE_NODES) => {
    if (!rootEl) return 0;
    let count = 0;
    const stack = [rootEl];
    while (stack.length > 0) {
        const node = stack.pop();
        if (!node || node.nodeType !== 1) continue;
        if (node !== rootEl && shouldIgnoreElementForTicketCapture(node, viewportHeight)) continue;
        count += 1;
        if (count > limit) return count;
        const children = node.children;
        if (children && children.length > 0) {
            for (let i = children.length - 1; i >= 0; i -= 1) {
                stack.push(children[i]);
            }
        }
    }
    return count;
};

const waitNextPaint = () => new Promise((resolve) => {
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
        window.requestAnimationFrame(() => setTimeout(resolve, 16));
    } else {
        setTimeout(resolve, 16);
    }
});

/**
 * Captura optimizada de la vista activa en WebP con:
 * - Exclusión de pestañas keep-alive ocultas y filas debajo del viewport
 * - Desactivación de backdrop-filter/animaciones en el clon
 * - Cortocircuito por tamaño de DOM y timeout duro para evitar "La página no responde"
 * - Protección anti-reentrada (una sola captura a la vez)
 */
export const captureTicketScreenSafe = async ({
    isAutoCapture = false,
    timeoutMs = isAutoCapture ? AUTO_CAPTURE_TIMEOUT_MS : MANUAL_CAPTURE_TIMEOUT_MS,
    maxNodes = isAutoCapture ? MAX_AUTO_CAPTURE_NODES : MAX_MANUAL_CAPTURE_NODES
} = {}) => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
        return { dataUrl: null, reason: 'unsupported', durationMs: 0, nodeCount: 0 };
    }
    if (activeCapturePromise) {
        return { dataUrl: null, reason: 'busy', durationMs: 0, nodeCount: 0 };
    }
    if (isAutoCapture && lastCaptureWasSlow) {
        return { dataUrl: null, reason: 'slow_device', durationMs: 0, nodeCount: 0 };
    }

    const viewportWidth = Math.max(1, window.innerWidth || document.documentElement?.clientWidth || 1280);
    const viewportHeight = Math.max(1, window.innerHeight || document.documentElement?.clientHeight || 720);
    const targetEl = document.querySelector('.dashboard-layout, .mobile-shell') || document.body;

    const nodeCount = estimateVisibleCaptureNodeCount(targetEl, viewportHeight, maxNodes);
    if (nodeCount > maxNodes) {
        return { dataUrl: null, reason: 'too_heavy', durationMs: 0, nodeCount };
    }

    const startedAt = Date.now();
    const runCapture = (async () => {
        try {
            await waitNextPaint();
            const html2canvasModule = await import('html2canvas');
            const html2canvas = html2canvasModule.default || html2canvasModule;

            const renderPromise = html2canvas(targetEl, {
                useCORS: true,
                allowTaint: true,
                logging: false,
                scale: 1,
                imageTimeout: 1200,
                foreignObjectRendering: false,
                removeContainer: true,
                windowWidth: viewportWidth,
                windowHeight: viewportHeight,
                x: 0,
                y: 0,
                width: viewportWidth,
                height: viewportHeight,
                ignoreElements: (el) => shouldIgnoreElementForTicketCapture(el, viewportHeight),
                onclone: (clonedDoc) => {
                    try {
                        const style = clonedDoc.createElement('style');
                        style.textContent = [
                            '*, *::before, *::after { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; transition: none !important; animation: none !important; }',
                            '.ws-pane.is-hidden, [data-ticket-capture-ignore="true"] { display: none !important; }'
                        ].join(' ');
                        clonedDoc.head?.appendChild(style);
                        clonedDoc
                            .querySelectorAll('.ws-pane.is-hidden, [data-ticket-capture-ignore="true"]')
                            .forEach((n) => n.remove());
                    } catch {
                        // Best-effort cleanup en el DOM clonado
                    }
                }
            });

            let timerId = null;
            const timeoutPromise = new Promise((resolve) => {
                timerId = setTimeout(() => resolve(null), timeoutMs);
            });

            const canvas = await Promise.race([renderPromise, timeoutPromise]);
            if (timerId) clearTimeout(timerId);

            const durationMs = Date.now() - startedAt;
            if (!canvas) {
                lastCaptureWasSlow = true;
                return { dataUrl: null, reason: 'timeout', durationMs, nodeCount };
            }
            if (durationMs > SLOW_CAPTURE_THRESHOLD_MS) {
                lastCaptureWasSlow = true;
            }

            let dataUrl = null;
            if (canvas.width <= 1440) {
                const directWebp = canvas.toDataURL('image/webp', 0.78);
                dataUrl = directWebp && directWebp.startsWith('data:image/webp')
                    ? directWebp
                    : canvas.toDataURL('image/jpeg', 0.78);
            } else {
                const rawWebp = canvas.toDataURL('image/webp', 0.8);
                dataUrl = await compressTicketImage(rawWebp, { maxWidth: 1440, quality: 0.78 });
            }

            return { dataUrl: dataUrl || null, reason: dataUrl ? 'ok' : 'error', durationMs, nodeCount };
        } catch (err) {
            console.warn('[TicketCapture] Fallback sin captura automática:', err?.message);
            return { dataUrl: null, reason: 'error', durationMs: Date.now() - startedAt, nodeCount };
        }
    })();

    activeCapturePromise = runCapture;
    try {
        return await runCapture;
    } finally {
        if (activeCapturePromise === runCapture) {
            activeCapturePromise = null;
        }
    }
};

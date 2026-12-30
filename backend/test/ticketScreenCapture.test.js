const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const makeMockEl = ({
    tagName = 'DIV',
    classes = [],
    attrs = {},
    style = {},
    parentTag = 'DIV',
    rectTop = 100,
    children = []
} = {}) => {
    const classSet = new Set(classes);
    const parentElement = { tagName: parentTag };
    const el = {
        nodeType: 1,
        tagName,
        style,
        parentElement,
        children,
        classList: { contains: (c) => classSet.has(c) },
        getAttribute: (name) => (Object.prototype.hasOwnProperty.call(attrs, name) ? attrs[name] : null),
        hasAttribute: (name) => Object.prototype.hasOwnProperty.call(attrs, name),
        getBoundingClientRect: () => ({ top: rectTop, bottom: rectTop + 40, left: 0, right: 200 })
    };
    return el;
};

test('ticketScreenCapture: omite pestañas keep-alive ocultas, modales y filas fuera del viewport para evitar congelamientos', async () => {
    const {
        shouldIgnoreElementForTicketCapture,
        estimateVisibleCaptureNodeCount
    } = await import('../../frontend/src/utils/ticketScreenCapture.js');

    // 1. Pestaña keep-alive oculta (.ws-pane.is-hidden) -> ignorada
    const hiddenTab = makeMockEl({ tagName: 'SECTION', classes: ['ws-pane', 'is-hidden'], attrs: { 'data-tab-id': '/dashboard/correo', 'aria-hidden': 'true' } });
    assert.equal(shouldIgnoreElementForTicketCapture(hiddenTab, 800), true);

    // 2. Pestaña visible -> NO ignorada
    const visibleTab = makeMockEl({ tagName: 'SECTION', classes: ['ws-pane', 'is-single'], attrs: { 'data-tab-id': '/dashboard/operaciones/recordatorios', 'aria-hidden': 'false' } });
    assert.equal(shouldIgnoreElementForTicketCapture(visibleTab, 800), false);

    // 3. Elementos marcados con data-ticket-capture-ignore="true" -> ignorados
    const modalOverlay = makeMockEl({ attrs: { 'data-ticket-capture-ignore': 'true' } });
    assert.equal(shouldIgnoreElementForTicketCapture(modalOverlay, 800), true);

    // 4. Filas <tr> dentro de <tbody> debajo del viewport -> ignoradas; filas visibles -> conservadas
    const rowVisible = makeMockEl({ tagName: 'TR', parentTag: 'TBODY', rectTop: 320 });
    const rowBelowFold = makeMockEl({ tagName: 'TR', parentTag: 'TBODY', rectTop: 1200 });
    assert.equal(shouldIgnoreElementForTicketCapture(rowVisible, 800), false);
    assert.equal(shouldIgnoreElementForTicketCapture(rowBelowFold, 800), true);

    // 5. Etiquetas pesadas (IFRAME / VIDEO / SCRIPT) -> ignoradas
    assert.equal(shouldIgnoreElementForTicketCapture(makeMockEl({ tagName: 'IFRAME' }), 800), true);
    assert.equal(shouldIgnoreElementForTicketCapture(makeMockEl({ tagName: 'SCRIPT' }), 800), true);

    // 6. Conteo acotado omite subárboles de pestañas ocultas
    const bigHiddenSubtree = makeMockEl({
        tagName: 'SECTION',
        classes: ['ws-pane', 'is-hidden'],
        children: Array.from({ length: 50 }, () => makeMockEl())
    });
    const root = makeMockEl({
        children: [
            bigHiddenSubtree,
            makeMockEl({ children: [makeMockEl(), makeMockEl()] })
        ]
    });
    assert.equal(estimateVisibleCaptureNodeCount(root, 800, 100), 4, 'Debe omitir los 50 nodos dentro de la pestaña oculta');

    // 7. Contratos de TicketContext, QuickTicketModal y Toast para apertura instantánea sin congelar
    const repoRoot = path.resolve(__dirname, '..', '..');
    const ctxSrc = fs.readFileSync(path.join(repoRoot, 'frontend/src/context/TicketContext.jsx'), 'utf8');
    assert.ok(!ctxSrc.includes('html2canvas(document.body'), 'TicketContext no debe clonar document.body completo');
    assert.ok(ctxSrc.includes('captureTicketScreenSafe'), 'TicketContext debe usar captureTicketScreenSafe');
    assert.ok(ctxSrc.includes('openingQuickTicketRef'), 'TicketContext debe proteger contra doble clic concurrente');

    const modalSrc = fs.readFileSync(path.join(repoRoot, 'frontend/src/components/tickets/QuickTicketModal.jsx'), 'utf8');
    assert.ok(modalSrc.includes('data-ticket-capture-ignore="true"'), 'QuickTicketModal debe excluirse de captura');

    const toastSrc = fs.readFileSync(path.join(repoRoot, 'frontend/src/components/Toast.jsx'), 'utf8');
    assert.ok(toastSrc.includes('data-ticket-capture-ignore="true"'), 'Toast debe excluirse de captura');
});

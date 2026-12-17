process.env.NODE_ENV = 'test';
const { describe, it } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');

const bancosRouter = require('../routes/bancos');
const consultaPedidosRouter = require('../routes/consultaPedidos');

const { validateEditOrderPayload } = consultaPedidosRouter;

async function withTestServer(mountPath, router, callback) {
    const app = express();
    app.use(express.json());
    app.use(mountPath, router);
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    try {
        await callback(`http://127.0.0.1:${port}`);
    } finally {
        await new Promise((resolve) => server.close(resolve));
    }
}

describe('ADM-0031: Búsqueda General de Movimientos en Todas las Cuentas', () => {
    it('debe registrar la ruta GET /api/bancos/movimientos/busqueda-general y exigir autenticación (401)', async () => {
        await withTestServer('/api/bancos', bancosRouter, async (baseUrl) => {
            const res = await fetch(`${baseUrl}/api/bancos/movimientos/busqueda-general?concepto=REMESA`);
            assert.strictEqual(res.status, 401);
        });
    });

    it('debe exponer la pantalla en navegación, lazyPages y routeRegistry con cumplimiento de reglas UI', () => {
        const repoRoot = path.resolve(__dirname, '../..');
        const navSrc = fs.readFileSync(path.join(repoRoot, 'frontend/src/config/navigation.js'), 'utf8');
        const routeSrc = fs.readFileSync(path.join(repoRoot, 'frontend/src/config/routeRegistry.jsx'), 'utf8');
        const lazySrc = fs.readFileSync(path.join(repoRoot, 'frontend/src/pages/lazyPages.js'), 'utf8');
        const pageSrc = fs.readFileSync(path.join(repoRoot, 'frontend/src/pages/BusquedaMovimientosGeneral.jsx'), 'utf8');

        assert.ok(navSrc.includes('/dashboard/bancos/busqueda-movimientos'), 'Debe estar en bancosMenu de navigation.js');
        assert.ok(routeSrc.includes("defineRoute('bancos/busqueda-movimientos'"), 'Debe registrarse en routeRegistry.jsx');
        assert.ok(lazySrc.includes('BusquedaMovimientosGeneral'), 'Debe exportarse en lazyPages.js');

        // Reglas obligatorias de UI compacta y reportes (AGENTS.md)
        assert.ok(pageSrc.includes('table-responsive'), 'La tabla debe envolverse en .table-responsive');
        assert.ok(pageSrc.includes('ReportPreviewModal'), 'Debe previsualizar PDF con ReportPreviewModal');
        assert.ok(pageSrc.includes('formatCuentaLabel') && pageSrc.includes('sortCuentas'), 'Debe usar formatCuentaLabel y sortCuentas');
        assert.ok(pageSrc.includes('open={viewerOpen}') && pageSrc.includes('comprobantes={viewerReceipts}'), 'ReceiptViewerModal debe usar props open y comprobantes');
        const rootReturnIdx = pageSrc.indexOf('return (');
        const rootSnippet = pageSrc.slice(rootReturnIdx, rootReturnIdx + 300);
        assert.ok(!rootSnippet.includes("padding: '2rem'"), 'No debe usar padding inline 2rem en el contenedor raíz');
    });
});

describe('ADM-0034: Edición de Pedidos Ingresados en Consulta de Pedidos', () => {
    const pendingOrder = {
        id: 1050,
        fecha: '2026-12-16',
        numero: '84920',
        id_estacion: '006',
        forma_pago: 'CREDITO PUMA',
        observacion: '',
        estado: 'PENDIENTE',
        p_diesel: 4000,
        p_regular: 2000,
        p_super: 2000,
        p_ion: 0,
        costo_d: 3.12,
        costo_r: 3.45,
        costo_s: 3.78,
        costo_i: 0,
        flete: 0.045,
        pipa: 8000,
        id_transportista: 1,
        id_carrier_local: 1,
        compartido: 0
    };

    it('debe permitir recortes de galones, cambio de transporte/flete y agregar formas de pago en pedidos PENDIENTE o VISTO', () => {
        const res = validateEditOrderPayload({
            fecha: '2026-12-17',
            numero: '84920-A',
            id_estacion: '006',
            forma_pago: 'CHEQUE 9910 / TRANSF BAC CHALCHUAPA',
            observacion: 'Recorte de 1000 gln Súper por terminal',
            p_diesel: 4000,
            p_regular: 2000,
            p_super: 1000,
            p_ion: 0,
            costo_d: 3.12,
            costo_r: 3.45,
            costo_s: 3.80,
            costo_i: 0,
            flete: 0.052,
            pipa: 8000,
            id_carrier_local: 2
        }, pendingOrder);

        assert.strictEqual(res.valid, true);
        assert.strictEqual(res.restrictedToPaymentMeta, false);
        assert.strictEqual(res.parsed.p_super, 1000);
        assert.strictEqual(res.parsed.total_galones, 7000);
        assert.strictEqual(res.parsed.forma_pago, 'CHEQUE 9910 / TRANSF BAC CHALCHUAPA');
        assert.strictEqual(res.parsed.id_carrier_local, 2);
        assert.strictEqual(res.parsed.id_transportista, 2);
        assert.strictEqual(res.parsed.flete, 0.052);
    });

    it('debe rechazar pedidos con 0 galones totales o sin número de orden', () => {
        const zeroGal = validateEditOrderPayload({
            p_diesel: 0,
            p_regular: 0,
            p_super: 0,
            p_ion: 0
        }, pendingOrder);
        assert.strictEqual(zeroGal.valid, false);
        assert.match(zeroGal.error, /galones mayores a 0/i);

        const emptyNum = validateEditOrderPayload({ numero: '   ' }, pendingOrder);
        assert.strictEqual(emptyNum.valid, false);
        assert.match(emptyNum.error, /número de orden/i);

        const badDate = validateEditOrderPayload({ fecha: 'no-es-fecha' }, pendingOrder);
        assert.strictEqual(badDate.valid, false);
    });

    it('debe restringir pedidos RECIBIDOS únicamente a actualizar forma_pago y observacion', () => {
        const receivedOrder = { ...pendingOrder, estado: 'RECIBIDO' };

        // Permitido: solo actualizar forma_pago y observacion
        const okRes = validateEditOrderPayload({
            forma_pago: 'CHQ #4501 + TRANSF BAC CHALCHUAPA',
            observacion: 'Se agregó segunda forma de pago'
        }, receivedOrder);
        assert.strictEqual(okRes.valid, true);
        assert.strictEqual(okRes.restrictedToPaymentMeta, true);
        assert.strictEqual(okRes.parsed.forma_pago, 'CHQ #4501 + TRANSF BAC CHALCHUAPA');

        // Rechazado: intentar alterar galones en pedido ya RECIBIDO
        const blockedRes = validateEditOrderPayload({
            forma_pago: 'CHQ #4501',
            p_diesel: 3000
        }, receivedOrder);
        assert.strictEqual(blockedRes.valid, false);
        assert.strictEqual(blockedRes.restrictedToPaymentMeta, true);
        assert.match(blockedRes.error, /RECIBIDO/i);
    });

    it('debe proteger con autenticación (401) GET /carriers y PUT /orders/:id', async () => {
        await withTestServer('/api/operaciones/consulta-pedidos', consultaPedidosRouter, async (baseUrl) => {
            const carriersRes = await fetch(`${baseUrl}/api/operaciones/consulta-pedidos/carriers`);
            assert.strictEqual(carriersRes.status, 401);

            const putRes = await fetch(`${baseUrl}/api/operaciones/consulta-pedidos/orders/1050`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ forma_pago: 'TEST' })
            });
            assert.strictEqual(putRes.status, 401);
        });
    });

    it('debe registrar edit_consulta_pedidos en navigation.js, db.js y ConsultaPedidos UI', () => {
        const repoRoot = path.resolve(__dirname, '../..');
        const navSrc = fs.readFileSync(path.join(repoRoot, 'frontend/src/config/navigation.js'), 'utf8');
        const dbSrc = fs.readFileSync(path.join(repoRoot, 'backend/db.js'), 'utf8');
        const pageSrc = fs.readFileSync(path.join(repoRoot, 'frontend/src/pages/ConsultaPedidos.jsx'), 'utf8');
        const modalSrc = fs.readFileSync(path.join(repoRoot, 'frontend/src/components/pedidos/ConsultaPedidoEditModal.jsx'), 'utf8');

        assert.ok(navSrc.includes("path: 'edit_consulta_pedidos'"), 'Debe existir el permiso especial edit_consulta_pedidos en navigation.js');
        assert.ok(dbSrc.includes("'edit_consulta_pedidos'"), 'Debe existir seed de edit_consulta_pedidos en backend/db.js');
        assert.ok(dbSrc.includes("'/dashboard/bancos/busqueda-movimientos'"), 'Debe existir seed de /dashboard/bancos/busqueda-movimientos en backend/db.js');
        assert.ok(pageSrc.includes('ConsultaPedidoEditModal') && pageSrc.includes('onDoubleClick'), 'ConsultaPedidos debe integrar ConsultaPedidoEditModal y doble clic');
        assert.ok(modalSrc.includes('form-grid form-grid-3') && modalSrc.includes('table-responsive'), 'ConsultaPedidoEditModal debe usar clases responsive estándar');
    });
});

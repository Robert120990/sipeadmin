process.env.NODE_ENV = 'test';
const { describe, it } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');

const bancosRouter = require('../routes/bancos');
const consultaPedidosRouter = require('../routes/consultaPedidos');
const authRouter = require('../routes/auth');

const {
    validateEditOrderPayload,
    evaluateOrderEditPolicy,
    extractProtectedPaymentTokens,
    hasConsultaPedidosEditPermission
} = consultaPedidosRouter;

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

describe('ADM-0034: Edición Mitigada de Pedidos Ingresados en Consulta de Pedidos', () => {
    const pendingOrder = {
        id: 1050,
        fecha: '2026-12-16',
        numero: '84920',
        id_estacion: '006',
        forma_pago: 'SHELL CHALCHUAPA - $38,246.75',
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

    it('debe clasificar correctamente las políticas de modificación por estado, vínculos y viaje compartido', () => {
        const fullPolicy = evaluateOrderEditPolicy(pendingOrder, { isAdmin: false });
        assert.strictEqual(fullPolicy.tier, 'FULL');
        assert.strictEqual(fullPolicy.editableFields.gallons, true);
        assert.strictEqual(fullPolicy.editableFields.id_estacion, true);

        const sharedPolicy = evaluateOrderEditPolicy({ ...pendingOrder, compartido: 8500 }, { isAdmin: false });
        assert.strictEqual(sharedPolicy.isShared, true);
        assert.strictEqual(sharedPolicy.editableFields.numero, false);
        assert.strictEqual(sharedPolicy.editableFields.id_estacion, false);

        const vistoUserPolicy = evaluateOrderEditPolicy({ ...pendingOrder, estado: 'VISTO' }, { isAdmin: false });
        assert.strictEqual(vistoUserPolicy.tier, 'VISTO_CONTROLLED');
        assert.strictEqual(vistoUserPolicy.editableFields.gallons, true);
        assert.strictEqual(vistoUserPolicy.editableFields.forma_pago, true);
        assert.strictEqual(vistoUserPolicy.editableFields.fecha, true);
        assert.strictEqual(vistoUserPolicy.editableFields.numero, true);
        assert.strictEqual(vistoUserPolicy.editableFields.id_estacion, false);
        assert.strictEqual(vistoUserPolicy.requiresReason, true);

        const vistoSharedPolicy = evaluateOrderEditPolicy({ ...pendingOrder, estado: 'VISTO', compartido: 8500 }, { isAdmin: false });
        assert.strictEqual(vistoSharedPolicy.editableFields.fecha, true);
        assert.strictEqual(vistoSharedPolicy.editableFields.numero, false);
        assert.strictEqual(vistoSharedPolicy.editableFields.id_estacion, false);

        const linkedPolicy = evaluateOrderEditPolicy(
            { ...pendingOrder, estado: 'VISTO' },
            { isAdmin: true, links: { vouchers: 0, movimientos: 0, costos: 2 } }
        );
        assert.strictEqual(linkedPolicy.tier, 'LINKED_META_ONLY');
        assert.strictEqual(linkedPolicy.restrictedToPaymentMeta, true);
        assert.strictEqual(linkedPolicy.editableFields.gallons, false);

        const receivedAdminPolicy = evaluateOrderEditPolicy({ ...pendingOrder, estado: 'RECIBIDO' }, { isAdmin: true });
        assert.strictEqual(receivedAdminPolicy.tier, 'RECEIVED_META_ONLY');
        assert.strictEqual(receivedAdminPolicy.restrictedToPaymentMeta, true);
        assert.strictEqual(receivedAdminPolicy.editableFields.gallons, false);
    });

    it('debe permitir recortes de galones, cambio de transporte/flete y agregar formas de pago en PENDIENTE con auditoría', () => {
        const res = validateEditOrderPayload({
            expected_estado: 'PENDIENTE',
            fecha: '2026-12-17',
            numero: '84920-A',
            id_estacion: '006',
            forma_pago: 'SHELL CHALCHUAPA - $38,246.75 - PROM#1897',
            observacion: 'Recorte de 1000 gln Súper por terminal',
            motivo_cambio: 'Recorte de 1000 gln Súper en terminal',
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
        assert.strictEqual(res.parsed.forma_pago, 'SHELL CHALCHUAPA - $38,246.75 - PROM#1897');
        assert.strictEqual(res.parsed.id_carrier_local, 2);
        assert.strictEqual(res.parsed.id_transportista, 2);
        assert.strictEqual(res.parsed.flete, 0.052);
        assert.ok(res.changes.p_super && res.changes.p_super.before === 2000 && res.changes.p_super.after === 1000);
    });

    it('debe mitigar estado VISTO (ADM-0041): permite fecha, N° de orden, recortes y forma de pago con motivo; bloquea estación para no-Admin y orden en compartido', () => {
        const vistoOrder = { ...pendingOrder, estado: 'VISTO' };

        const okCut = validateEditOrderPayload({
            expected_estado: 'VISTO',
            fecha: '2026-12-23',
            numero: '30257035-R',
            p_super: 1300,
            forma_pago: 'SHELL CHALCHUAPA - $38,246.75 - PROM#1897',
            motivo_cambio: 'Reprogramación de fecha a día 23 y recorte en terminal'
        }, vistoOrder, { isAdmin: false });
        assert.strictEqual(okCut.valid, true);
        assert.strictEqual(okCut.parsed.fecha, '2026-12-23');
        assert.strictEqual(okCut.parsed.numero, '30257035-R');
        assert.strictEqual(okCut.parsed.p_super, 1300);

        const blockedStation = validateEditOrderPayload({
            expected_estado: 'VISTO',
            id_estacion: '002',
            motivo_cambio: 'Cambio de estación indebido'
        }, vistoOrder, { isAdmin: false });
        assert.strictEqual(blockedStation.valid, false);
        assert.match(blockedStation.error, /VISTO/i);

        const blockedSharedNumero = validateEditOrderPayload({
            expected_estado: 'VISTO',
            numero: '99999',
            motivo_cambio: 'Intento cambiar orden en viaje compartido'
        }, { ...vistoOrder, compartido: 8500 }, { isAdmin: false });
        assert.strictEqual(blockedSharedNumero.valid, false);
        assert.match(blockedSharedNumero.error, /VISTO/i);

        const missingReason = validateEditOrderPayload({
            expected_estado: 'VISTO',
            p_super: 1500
        }, vistoOrder, { isAdmin: false });
        assert.strictEqual(missingReason.valid, false);
        assert.match(missingReason.error, /motivo/i);
    });

    it('debe detectar conflictos de concurrencia (409), límites de galones, costo cero y ediciones sin cambios', () => {
        const raceConflict = validateEditOrderPayload({
            expected_estado: 'PENDIENTE',
            forma_pago: 'NUEVA FORMA'
        }, { ...pendingOrder, estado: 'RECIBIDO' });
        assert.strictEqual(raceConflict.valid, false);
        assert.strictEqual(raceConflict.statusCode, 409);

        const zeroGal = validateEditOrderPayload({
            p_diesel: 0,
            p_regular: 0,
            p_super: 0,
            p_ion: 0,
            motivo_cambio: 'Intento cero'
        }, pendingOrder);
        assert.strictEqual(zeroGal.valid, false);
        assert.match(zeroGal.error, /galones mayores a 0/i);

        const hugeGal = validateEditOrderPayload({
            p_diesel: 30000,
            motivo_cambio: 'Error de dedo'
        }, pendingOrder);
        assert.strictEqual(hugeGal.valid, false);
        assert.match(hugeGal.error, /límite seguro/i);

        const zeroCost = validateEditOrderPayload({
            costo_d: 0,
            motivo_cambio: 'Error borrando costo'
        }, pendingOrder);
        assert.strictEqual(zeroCost.valid, false);
        assert.match(zeroCost.error, /\$0\.00/i);

        const noChanges = validateEditOrderPayload({}, pendingOrder);
        assert.strictEqual(noChanges.valid, false);
        assert.match(noChanges.error, /No se detectaron cambios/i);

        const emptyNum = validateEditOrderPayload({ numero: '   ' }, pendingOrder);
        assert.strictEqual(emptyNum.valid, false);
        assert.match(emptyNum.error, /número de orden/i);
    });

    it('debe proteger pedidos RECIBIDOS: bloquea galones, evita vaciar forma_pago y preserva referencias de cheques/transferencias', () => {
        const receivedOrder = {
            ...pendingOrder,
            estado: 'RECIBIDO',
            forma_pago: 'SHELL CHALCHUAPA - $38,155.87 - PROM#1897#1897CH#4165597(38,131.67)-'
        };

        const tokens = extractProtectedPaymentTokens(receivedOrder.forma_pago);
        assert.ok(tokens.includes('#1897CH#4165597(38,131.67)'), 'Debe detectar referencia de cheque generada por RRS');

        // Permitido: complementar forma_pago conservando referencia de cheque y con motivo
        const okRes = validateEditOrderPayload({
            forma_pago: `${receivedOrder.forma_pago} + TRANSF BAC`,
            observacion: 'Se agregó segunda forma de pago',
            motivo_cambio: 'Complementar forma de pago Chalchuapa'
        }, receivedOrder, { isAdmin: false });
        assert.strictEqual(okRes.valid, true);
        assert.strictEqual(okRes.restrictedToPaymentMeta, true);

        // Rechazado: borrar referencia de cheque existente en RECIBIDO
        const wipedCheque = validateEditOrderPayload({
            forma_pago: 'SHELL CHALCHUAPA - SOLO TEXTO',
            motivo_cambio: 'Intento de borrar cheque'
        }, receivedOrder, { isAdmin: false });
        assert.strictEqual(wipedCheque.valid, false);
        assert.match(wipedCheque.error, /referencias bancarias\/cheques/i);

        // Rechazado: dejar forma_pago vacía en RECIBIDO
        const blankPayment = validateEditOrderPayload({
            forma_pago: '   ',
            motivo_cambio: 'Intento vaciar'
        }, receivedOrder, { isAdmin: false });
        assert.strictEqual(blankPayment.valid, false);

        // Rechazado: alterar galones en RECIBIDO
        const blockedGallons = validateEditOrderPayload({
            forma_pago: receivedOrder.forma_pago,
            p_diesel: 3000,
            motivo_cambio: 'Intento alterar inventario'
        }, receivedOrder, { isAdmin: true });
        assert.strictEqual(blockedGallons.valid, false);
        assert.match(blockedGallons.error, /RECIBIDO/i);
    });

    it('debe validar permisos de edición para Admin y rol Asistente (Dania) con edit_consulta_pedidos', () => {
        assert.strictEqual(hasConsultaPedidosEditPermission({ role_id: 1, permissions: [] }), true);
        assert.strictEqual(hasConsultaPedidosEditPermission({ role_id: 2, permissions: ['edit_consulta_pedidos'] }), true);
        assert.strictEqual(hasConsultaPedidosEditPermission({ role_id: 2, permissions: ['/dashboard/operaciones/consulta-pedidos'] }), false);
    });

    it('debe proteger con autenticación (401) GET /api/verify, GET /carriers y PUT /orders/:id', async () => {
        await withTestServer('/api', authRouter, async (baseUrl) => {
            const verifyRes = await fetch(`${baseUrl}/api/verify`);
            assert.strictEqual(verifyRes.status, 401);
        });
        await withTestServer('/api/operaciones/consulta-pedidos', consultaPedidosRouter, async (baseUrl) => {
            const carriersRes = await fetch(`${baseUrl}/api/operaciones/consulta-pedidos/carriers`);
            assert.strictEqual(carriersRes.status, 401);

            const putRes = await fetch(`${baseUrl}/api/operaciones/consulta-pedidos/orders/1050`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ forma_pago: 'TEST' })
            });
            assert.strictEqual(putRes.status, 401);

            const unseenRes = await fetch(`${baseUrl}/api/operaciones/consulta-pedidos/orders/1/unseen`, {
                method: 'PATCH'
            });
            assert.strictEqual(unseenRes.status, 401);
        });
    });

    it('debe cablear sincronización en vivo de permisos, botón Editar y reglas UI en frontend', () => {
        const repoRoot = path.resolve(__dirname, '../..');
        const navSrc = fs.readFileSync(path.join(repoRoot, 'frontend/src/config/navigation.js'), 'utf8');
        const dbSrc = fs.readFileSync(path.join(repoRoot, 'backend/db.js'), 'utf8');
        const authUtilSrc = fs.readFileSync(path.join(repoRoot, 'frontend/src/utils/auth.js'), 'utf8');
        const layoutSrc = fs.readFileSync(path.join(repoRoot, 'frontend/src/pages/DashboardLayout.jsx'), 'utf8');
        const pageSrc = fs.readFileSync(path.join(repoRoot, 'frontend/src/pages/ConsultaPedidos.jsx'), 'utf8');
        const modalSrc = fs.readFileSync(path.join(repoRoot, 'frontend/src/components/pedidos/ConsultaPedidoEditModal.jsx'), 'utf8');

        assert.ok(navSrc.includes("path: 'edit_consulta_pedidos'"), 'Debe existir el permiso especial edit_consulta_pedidos en navigation.js');
        assert.ok(dbSrc.includes("'edit_consulta_pedidos'"), 'Debe existir seed de edit_consulta_pedidos en backend/db.js');
        assert.ok(dbSrc.includes("'/dashboard/bancos/busqueda-movimientos'"), 'Debe existir seed de /dashboard/bancos/busqueda-movimientos en backend/db.js');
        assert.ok(authUtilSrc.includes('syncStoredUser') && authUtilSrc.includes('USER_UPDATED_EVENT'), 'auth.js debe exponer syncStoredUser');
        assert.ok(layoutSrc.includes("api.get('/verify')") && layoutSrc.includes('syncStoredUser'), 'DashboardLayout debe sincronizar permisos vivos con /api/verify');
        assert.ok(pageSrc.includes('ConsultaPedidoEditModal') && pageSrc.includes('onDoubleClick') && pageSrc.includes('serverCapabilities'), 'ConsultaPedidos debe integrar ConsultaPedidoEditModal, doble clic y capabilities del servidor');
        assert.ok(pageSrc.includes('useConfirm') && pageSrc.includes('/unseen'), 'ConsultaPedidos debe usar useConfirm y soportar revertir VISTO a PENDIENTE vía /unseen');
        assert.ok(modalSrc.includes('form-grid form-grid-3') && modalSrc.includes('table-responsive') && modalSrc.includes('expected_estado') && modalSrc.includes('motivo_cambio'), 'ConsultaPedidoEditModal debe cumplir reglas responsive, bloqueo optimista y motivo de cambio');
    });
});

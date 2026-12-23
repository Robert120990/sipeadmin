process.env.NODE_ENV = 'test';
const { describe, it } = require('node:test');
const assert = require('node:assert');
const consultaPedidosRouter = require('../routes/consultaPedidos');

const {
    formatDateToDDMMYYYY,
    formatOrderDateYMD,
    buildOrdersSummary,
    validateReceivePayload,
    resolveStationName
} = consultaPedidosRouter;

describe('Consulta de Pedidos (RRS) - Helpers y Contratos', () => {
    it('debe convertir fechas YYYY-MM-DD a DD/MM/YYYY y preservar formatos existentes', () => {
        assert.strictEqual(formatDateToDDMMYYYY('2026-11-24'), '24/11/2026');
        assert.strictEqual(formatDateToDDMMYYYY('24/11/2026'), '24/11/2026');
        assert.strictEqual(formatDateToDDMMYYYY(''), '');
    });

    it('debe extraer fecha YYYY-MM-DD válida para combustibles_costos', () => {
        assert.strictEqual(formatOrderDateYMD('2026-11-24T10:30:00Z'), '2026-11-24');
        assert.strictEqual(formatOrderDateYMD('24/11/2026'), '2026-11-24');
        assert.strictEqual(formatOrderDateYMD(new Date('2026-11-20T12:00:00Z')), '2026-11-20');
    });

    it('debe resolver nombres oficiales de estaciones (002, 006, 008, 014, 015, 016)', () => {
        assert.strictEqual(resolveStationName('002'), 'Puma Miraflores');
        assert.strictEqual(resolveStationName('006'), 'Shell Chalchuapa');
        assert.strictEqual(resolveStationName('008'), 'Puma Costa del Sol');
        assert.strictEqual(resolveStationName('014'), 'Puma La Loma (San Martín)');
        assert.strictEqual(resolveStationName('015'), 'Shell 14 Avenida');
        assert.strictEqual(resolveStationName('016'), 'Shell Poliedro');
    });

    it('debe calcular correctamente los totales de KPI y total_galones por pedido', () => {
        const { formattedRows, summary } = buildOrdersSummary([
            { id: 1, p_diesel: 5000, p_regular: 3000, p_super: 1000, p_ion: 0 },
            { id: 2, p_diesel: 2000, p_regular: 0, p_super: 1500, p_ion: 500 }
        ]);

        assert.strictEqual(formattedRows[0].total_galones, 9000);
        assert.strictEqual(formattedRows[1].total_galones, 4000);
        assert.strictEqual(summary.totalOrders, 2);
        assert.strictEqual(summary.totalDiesel, 7000);
        assert.strictEqual(summary.totalRegular, 3000);
        assert.strictEqual(summary.totalSuper, 2500);
        assert.strictEqual(summary.totalIon, 500);
        assert.strictEqual(summary.totalGallons, 13000);
    });

    it('debe validar estrictamente el payload de recepción de pedido', () => {
        const baseOrder = {
            id: 10,
            estado: 'VISTO',
            p_diesel: 5000,
            p_regular: 0,
            p_super: 0,
            p_ion: 0
        };

        assert.strictEqual(
            validateReceivePayload({ fecha_descarga: '2026-11-24' }, baseOrder).valid,
            false
        );
        assert.strictEqual(
            validateReceivePayload({ documento: '53930' }, baseOrder).valid,
            false
        );
        assert.strictEqual(
            validateReceivePayload(
                { documento: '53930', fecha_descarga: '2026-11-24', r_diesel: 5000, costo_d: 3.5 },
                { ...baseOrder, estado: 'PENDIENTE' }
            ).valid,
            false
        );
        assert.strictEqual(
            validateReceivePayload(
                { documento: '53930', fecha_descarga: '2026-11-24', r_diesel: 0, costo_d: 0 },
                { ...baseOrder, p_diesel: 0 }
            ).valid,
            false
        );
        assert.strictEqual(
            validateReceivePayload(
                { documento: '53930', fecha_descarga: '2026-11-24', r_diesel: 5000, costo_d: 0 },
                baseOrder
            ).valid,
            false
        );

        const badTransfer = validateReceivePayload(
            {
                metodo_pago: 'TRANSFERENCIA',
                documento: '53930',
                fecha_descarga: '2026-11-24',
                r_diesel: 5000,
                costo_d: 3.5,
                numero_cuenta: '',
                referencia: '123456',
                monto: 17500
            },
            baseOrder
        );
        assert.strictEqual(badTransfer.valid, false);

        const okTransfer = validateReceivePayload(
            {
                metodo_pago: 'TRANSFERENCIA',
                documento: '53930',
                fecha_descarga: '2026-11-24',
                r_diesel: 5000,
                costo_d: 3.5,
                numero_cuenta: '123456789',
                referencia: '12345678901234',
                monto: 17500
            },
            baseOrder
        );
        assert.strictEqual(okTransfer.valid, true);
        assert.strictEqual(okTransfer.parsed.referencia, '1234567890');
        assert.strictEqual(okTransfer.parsed.formattedFechaDescarga, '24/11/2026');

        const okCheque = validateReceivePayload(
            {
                metodo_pago: 'CHEQUE',
                documento: '53930',
                fecha_descarga: '2026-11-24',
                r_diesel: 5000,
                costo_d: 3.5,
                cheques: [{ numero_cuenta: '111', cheque: '999', valor: 17500 }]
            },
            baseOrder
        );
        assert.strictEqual(okCheque.valid, true);
        assert.strictEqual(okCheque.parsed.cheques.length, 1);
    });

    it('debe exponer las 12 rutas HTTP esperadas en el router', () => {
        const signatures = consultaPedidosRouter.stack
            .filter((layer) => layer.route)
            .map((layer) => `${Object.keys(layer.route.methods).join(',').toUpperCase()} ${layer.route.path}`);

        const expected = [
            'GET /stations',
            'GET /carriers',
            'GET /orders',
            'PUT /orders/:id',
            'PATCH /orders/:id/seen',
            'PATCH /orders/:id/unseen',
            'GET /banks',
            'GET /bank-accounts',
            'GET /vouchers/validate',
            'GET /orders/:id/vouchers',
            'GET /orders/:id/transfer',
            'PATCH /orders/:id/receive'
        ];

        assert.strictEqual(signatures.length, expected.length);
        expected.forEach((sig) => {
            assert.ok(signatures.includes(sig), `Falta ruta esperada: ${sig}`);
        });
    });
});

describe('Consulta de Pedidos (ADM-0023) - Filtros, búsqueda y ordenamiento por columna', () => {
    const sampleOrders = [
        {
            id: 101,
            numero: '30253417',
            estacion_nombre: 'Shell Poliedro',
            id_estacion: '016',
            fecha: '2026-12-03',
            estado: 'VISTO',
            p_diesel: 2000,
            p_regular: 4000,
            p_super: 2500,
            p_ion: 0,
            total_galones: 8500,
            forma_pago: 'SHELL EL POLIEDRO $39,783.38',
            documento: 'DOC-9001',
            observacion: 'Entrega mañana',
            ncr_numero: ''
        },
        {
            id: 102,
            numero: '30253414',
            estacion_nombre: 'Puma La Loma (San Martín)',
            id_estacion: '014',
            fecha: '2026-12-03',
            estado: 'PENDIENTE',
            p_diesel: 4000,
            p_regular: 3000,
            p_super: 1000,
            p_ion: 0,
            total_galones: 8000,
            forma_pago: 'PUMA LA LOMA - $37,291.78',
            documento: 'DOC-9002',
            observacion: '',
            ncr_numero: 'NC-44'
        },
        {
            id: 103,
            numero: '30252874',
            estacion_nombre: 'Puma La Loma (San Martín)',
            id_estacion: '014',
            fecha: '2026-12-01',
            estado: 'PENDIENTE',
            p_diesel: 0,
            p_regular: 0,
            p_super: 0,
            p_ion: 1000,
            total_galones: 1000,
            forma_pago: 'PUMA SAN MARTIN - $4,891.20',
            documento: '',
            observacion: 'Pedido Ion especial',
            ncr_numero: ''
        },
        {
            id: 104,
            numero: '30252709',
            estacion_nombre: 'Puma Miraflores',
            id_estacion: '002',
            fecha: '2026-11-30',
            estado: 'RECIBIDO',
            p_diesel: 5000,
            p_regular: 2000,
            p_super: 1000,
            p_ion: 0,
            total_galones: 8000,
            forma_pago: 'PUMA MIRAFLORES $36,655.41',
            documento: 'FAC-771',
            observacion: '',
            ncr_numero: ''
        }
    ];

    it('debe soportar filtros numéricos con operadores, rangos, cero exacto y coincidencias con/sin comas', async () => {
        const { matchesNumericFilter } = await import('../../frontend/src/utils/consultaPedidosFilters.js');

        assert.strictEqual(matchesNumericFilter(2000, '2000'), true);
        assert.strictEqual(matchesNumericFilter(2000, '2,000'), true);
        assert.strictEqual(matchesNumericFilter(2500, '2500'), true);
        assert.strictEqual(matchesNumericFilter(1000, '>0'), true);
        assert.strictEqual(matchesNumericFilter(0, '>0'), false);
        assert.strictEqual(matchesNumericFilter(0, '0'), true);
        assert.strictEqual(matchesNumericFilter(0, '=0'), true);
        assert.strictEqual(matchesNumericFilter(1000, '0'), false);
        assert.strictEqual(matchesNumericFilter(4000, '>=4000'), true);
        assert.strictEqual(matchesNumericFilter(3999, '>=4000'), false);
        assert.strictEqual(matchesNumericFilter(3000, '2000-4000'), true);
        assert.strictEqual(matchesNumericFilter(5000, '2000-4000'), false);
        assert.strictEqual(matchesNumericFilter(5000, '<=5000'), true);
        assert.strictEqual(matchesNumericFilter(5000, '!=0'), true);
    });

    it('debe filtrar por estación sin acentos, marca, fecha DD/MM/AAAA, estado, galones y monto en forma de pago', async () => {
        const {
            filterAndSortOrders,
            computeOrdersSummary,
            countActiveColumnFilters
        } = await import('../../frontend/src/utils/consultaPedidosFilters.js');

        // Marca Puma + acentos ignorados ("san martin")
        const pumaSanMartin = filterAndSortOrders(sampleOrders, {
            columnFilters: { estacion: 'puma san martin' }
        });
        assert.strictEqual(pumaSanMartin.length, 2);

        // Solo pedidos con ION > 0
        const onlyIon = filterAndSortOrders(sampleOrders, {
            columnFilters: { p_ion: '>0' }
        });
        assert.deepStrictEqual(onlyIon.map((o) => o.numero), ['30252874']);

        // Fecha formato DD/MM/AAAA + estado VISTO
        const dec03Visto = filterAndSortOrders(sampleOrders, {
            columnFilters: { fecha: '03/12/2026', estado: 'VISTO' }
        });
        assert.deepStrictEqual(dec03Visto.map((o) => o.numero), ['30253417']);

        // Monto sin comas ni signo $ dentro de forma_pago + multi-token
        const byAmount = filterAndSortOrders(sampleOrders, {
            columnFilters: { forma_pago: 'poliedro 39783' }
        });
        assert.deepStrictEqual(byAmount.map((o) => o.numero), ['30253417']);

        // Recálculo de KPI sobre el subconjunto filtrado
        const kpi = computeOrdersSummary(pumaSanMartin);
        assert.strictEqual(kpi.totalOrders, 2);
        assert.strictEqual(kpi.totalDiesel, 4000);
        assert.strictEqual(kpi.totalRegular, 3000);
        assert.strictEqual(kpi.totalSuper, 1000);
        assert.strictEqual(kpi.totalIon, 1000);
        assert.strictEqual(kpi.totalGallons, 9000);

        assert.strictEqual(countActiveColumnFilters({ estacion: 'puma', p_diesel: '>=2000', fecha: '  ' }), 2);
    });

    it('debe ordenar correctamente por fecha cronológica, columnas numéricas y estación', async () => {
        const { filterAndSortOrders } = await import('../../frontend/src/utils/consultaPedidosFilters.js');

        const byDateAsc = filterAndSortOrders(sampleOrders, {
            sortConfig: { key: 'fecha', direction: 'asc' }
        });
        assert.deepStrictEqual(
            byDateAsc.map((o) => o.fecha),
            ['2026-11-30', '2026-12-01', '2026-12-03', '2026-12-03']
        );

        const byDieselDesc = filterAndSortOrders(sampleOrders, {
            sortConfig: { key: 'p_diesel', direction: 'desc' }
        });
        assert.deepStrictEqual(
            byDieselDesc.map((o) => o.p_diesel),
            [5000, 4000, 2000, 0]
        );

        const byStationAsc = filterAndSortOrders(sampleOrders, {
            sortConfig: { key: 'estacion_nombre', direction: 'asc' }
        });
        assert.strictEqual(byStationAsc[0].estacion_nombre, 'Puma La Loma (San Martín)');
        assert.strictEqual(byStationAsc[3].estacion_nombre, 'Shell Poliedro');
    });
});

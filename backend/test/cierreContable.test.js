process.env.NODE_ENV = 'test';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const EventEmitter = require('node:events');

const {
    buildPrePartidasPreview,
    contabilizarPrePartida,
    listHistorialPrePartidas
} = require('../services/cierreContableService');
const {
    ensureRecordatoriosPagosTables,
    getNativeConsolidationStatus
} = require('../services/recordatoriosPagosService');
const cierreContableRouter = require('../routes/cierreContable');
const { cierreViewPerms, cierreManagePerms } = cierreContableRouter;

function createMockCierrePool(initial = {}) {
    const state = {
        cuentas: (initial.cuentas || []).map((c) => ({ ...c })),
        movimientos: (initial.movimientos || []).map((m) => ({ ...m })),
        cheques: (initial.cheques || []).map((ch) => ({ ...ch })),
        reglas: (initial.reglas || []).map((r) => ({ ...r })),
        catalogo: (initial.catalogo || []).map((c) => ({ ...c })),
        prepartidas: (initial.prepartidas || []).map((p) => ({ ...p })),
        auditoria: [],
        txEvents: [],
        queries: []
    };

    let nextPrePartidaId = state.prepartidas.reduce((m, r) => Math.max(m, Number(r.id || 0)), 0) + 1;

    const queryFn = async (sql, params = []) => {
        state.queries.push({ sql, params });
        const norm = sql.replace(/\s+/g, ' ').trim();
        const upper = norm.toUpperCase();

        if (upper.includes('FROM CUENTAS_BANCARIAS')) {
            const ctaId = Number(params[0]);
            const cta = state.cuentas.find((c) => Number(c.id) === ctaId);
            return [cta ? [cta] : [], []];
        }

        if (upper.includes('FROM MOVIMIENTOS_BANCARIOS')) {
            const [ctaId, desde, hasta] = params;
            const rows = state.movimientos.filter((m) => (
                Number(m.cuenta_bancaria_id) === Number(ctaId) &&
                !m.deleted_at &&
                m.fecha_aplicado !== null && m.fecha_aplicado !== undefined &&
                Number(m.es_contabilizado || 0) === 0 &&
                m.fecha >= desde && m.fecha <= hasta
            ));
            return [rows, []];
        }

        if (upper.includes('FROM CHEQUES')) {
            const [ctaId, desde, hasta] = params;
            const rows = state.cheques.filter((ch) => (
                Number(ch.cuenta_bancaria_id) === Number(ctaId) &&
                !ch.deleted_at &&
                !ch.cheque_anulado &&
                !ch.fue_noemitido &&
                !ch.es_reservado &&
                ch.fecha_aplicado !== null && ch.fecha_aplicado !== undefined &&
                Number(ch.es_contabilizado || 0) === 0 &&
                ch.fecha >= desde && ch.fecha <= hasta
            ));
            return [rows, []];
        }

        if (upper.includes('FROM CONCILIACION_REGLAS_CLASIFICACION')) {
            return [state.reglas.filter((r) => Number(r.activo ?? 1) === 1 && r.cod_cta && String(r.cod_cta).trim() !== ''), []];
        }

        if (upper.includes('FROM CATALOGO_CONCEPTOS')) {
            return [state.catalogo.filter((c) => Number(c.activo ?? 1) === 1 && c.cod_cta && String(c.cod_cta).trim() !== ''), []];
        }

        if (upper.startsWith('SELECT NUM_PARTIDA FROM CONTABILIDAD_PREPARTIDAS WHERE NUM_PARTIDA LIKE')) {
            const likePrefix = String(params[0] || '').replace(/%$/, '');
            const matches = state.prepartidas
                .filter((p) => String(p.num_partida || '').startsWith(likePrefix))
                .map((p) => ({ num_partida: p.num_partida }));
            return [matches, []];
        }

        if (upper.startsWith('SELECT ID FROM CONTABILIDAD_PREPARTIDAS WHERE NUM_PARTIDA = ?')) {
            const found = state.prepartidas.filter((p) => p.num_partida === params[0]).map((p) => ({ id: p.id }));
            return [found, []];
        }

        if (upper.startsWith('UPDATE MOVIMIENTOS_BANCARIOS SET COD_CTA = ?, NUM_PARTIDA = ?, ES_CONTABILIZADO = 1')) {
            const [codCta, numPartida, movId, ctaId] = params;
            const mov = state.movimientos.find((m) => Number(m.id) === Number(movId) && Number(m.cuenta_bancaria_id) === Number(ctaId));
            if (mov && !mov.deleted_at && Number(mov.es_contabilizado || 0) === 0) {
                mov.cod_cta = codCta;
                mov.num_partida = numPartida;
                mov.es_contabilizado = 1;
                return [{ affectedRows: 1 }, []];
            }
            return [{ affectedRows: 0 }, []];
        }

        if (upper.startsWith('UPDATE CHEQUES SET NUM_PARTIDA = ?, ES_CONTABILIZADO = 1')) {
            const [numPartida, chqId, ctaId] = params;
            const chq = state.cheques.find((c) => Number(c.id) === Number(chqId) && Number(c.cuenta_bancaria_id) === Number(ctaId));
            if (chq && !chq.deleted_at && Number(chq.es_contabilizado || 0) === 0) {
                chq.num_partida = numPartida;
                chq.es_contabilizado = 1;
                return [{ affectedRows: 1 }, []];
            }
            return [{ affectedRows: 0 }, []];
        }

        if (upper.startsWith('INSERT INTO CONTABILIDAD_PREPARTIDAS')) {
            const [
                num_partida,
                cuenta_bancaria_id,
                fecha_desde,
                fecha_hasta,
                total_debe,
                total_haber,
                total_movimientos,
                detalle_json,
                created_by
            ] = params;
            const id = nextPrePartidaId++;
            state.prepartidas.push({
                id,
                num_partida,
                cuenta_bancaria_id,
                fecha_desde,
                fecha_hasta,
                total_debe,
                total_haber,
                total_movimientos,
                estado: 'CONTABILIZADA',
                detalle_json,
                created_by,
                created_at: new Date().toISOString()
            });
            return [{ insertId: id, affectedRows: 1 }, []];
        }

        if (upper.startsWith('INSERT INTO BANCOS_AUDITORIA_DETALLE')) {
            state.auditoria.push({
                cuenta_bancaria_id: params[0],
                entidad: params[1],
                entidad_id: params[2],
                accion: params[3],
                user_id: params[4],
                username: params[5],
                ip_address: params[6],
                motivo: params[7],
                before_json: params[8],
                after_json: params[9],
                metadata_json: params[10]
            });
            return [{ insertId: state.auditoria.length, affectedRows: 1 }, []];
        }

        if (upper.includes('FROM CONTABILIDAD_PREPARTIDAS CP')) {
            let list = [...state.prepartidas];
            if (upper.includes('WHERE CP.CUENTA_BANCARIA_ID = ?')) {
                list = list.filter((p) => Number(p.cuenta_bancaria_id) === Number(params[0]));
            }
            return [list.map((p) => {
                const cta = state.cuentas.find((c) => Number(c.id) === Number(p.cuenta_bancaria_id));
                return {
                    ...p,
                    cuenta_numero: cta?.numero || '',
                    cuenta_nombre: cta?.nombre || '',
                    cuenta_cod_cta: cta?.cod_cta || null,
                    banco_nombre: cta?.banco_nombre || 'BANCO',
                    created_by_username: 'contador',
                    created_by_nombre: 'Contador Test'
                };
            }), []];
        }

        return [[], []];
    };

    const pool = {
        state,
        query: queryFn,
        async getConnection() {
            return {
                query: queryFn,
                async beginTransaction() { state.txEvents.push('BEGIN'); },
                async commit() { state.txEvents.push('COMMIT'); },
                async rollback() { state.txEvents.push('ROLLBACK'); },
                release() { state.txEvents.push('RELEASE'); }
            };
        }
    };

    return pool;
}

describe('Cierre Contable Asistido (Pre-Partidas) + Consolidación Nativa Recordatorios', () => {
    it('construye pre-partida balanceada (Debe === Haber) con sugerencia de cod_cta desde reglas y catálogo', async () => {
        const pool = createMockCierrePool({
            cuentas: [
                {
                    id: 10,
                    empresa_id: 1,
                    banco_id: 2,
                    banco_codigo: 'PROM',
                    banco_nombre: 'PROMERICA',
                    numero: '2000123456',
                    numero_cuenta: '2000123456',
                    nombre: 'CUENTA MIRAFLORES',
                    cod_cta: '1102-01-01',
                    activa: 1
                }
            ],
            movimientos: [
                // 1. Abono ya tiene cod_cta explícita
                {
                    id: 101,
                    cuenta_bancaria_id: 10,
                    fecha: '2026-12-02',
                    fecha_aplicado: '2026-12-03',
                    documento: 'REM-001',
                    concepto: 'VENTA DIARIA PISTA',
                    abono: 500.00,
                    cargo: 0,
                    monto: 500.00,
                    cod_remesa: 'RM',
                    cod_cta: '4101-01-01',
                    es_contabilizado: 0
                },
                // 2. Cargo sin cod_cta -> sugerido desde conciliacion_reglas_clasificacion
                {
                    id: 102,
                    cuenta_bancaria_id: 10,
                    fecha: '2026-12-04',
                    fecha_aplicado: '2026-12-04',
                    documento: 'NC-88',
                    concepto: 'COMISION BANCARIA TRANSFER365',
                    abono: 0,
                    cargo: 15.50,
                    monto: 15.50,
                    cod_remesa: 'NC',
                    cod_cta: null,
                    es_contabilizado: 0
                },
                // 3. Abono sin cod_cta -> sugerido desde catalogo_conceptos
                {
                    id: 103,
                    cuenta_bancaria_id: 10,
                    fecha: '2026-12-05',
                    fecha_aplicado: '2026-12-05',
                    documento: 'LIQ-10',
                    concepto: 'LIQUIDACION PROMERICA MIRAFLORES',
                    abono: 250.25,
                    cargo: 0,
                    monto: 250.25,
                    cod_remesa: 'NA',
                    cod_cta: null,
                    es_contabilizado: 0
                },
                // 4. Movimiento en tránsito (fecha_aplicado NULL) -> debe excluirse
                {
                    id: 104,
                    cuenta_bancaria_id: 10,
                    fecha: '2026-12-05',
                    fecha_aplicado: null,
                    documento: 'TR-99',
                    concepto: 'EN TRANSITO',
                    abono: 999.00,
                    cargo: 0,
                    monto: 999.00,
                    cod_cta: '1102-99',
                    es_contabilizado: 0
                },
                // 5. Movimiento ya contabilizado -> debe excluirse
                {
                    id: 105,
                    cuenta_bancaria_id: 10,
                    fecha: '2026-12-05',
                    fecha_aplicado: '2026-12-05',
                    documento: 'OLD-1',
                    concepto: 'YA CONTABILIZADO',
                    abono: 100.00,
                    cargo: 0,
                    monto: 100.00,
                    cod_cta: '4101-01',
                    es_contabilizado: 1
                }
            ],
            reglas: [
                {
                    id: 1,
                    banco_codigo: 'PROM',
                    cuenta_bancaria_id: 10,
                    nombre: 'Comisión Transfer365',
                    patron: 'COMISION BANCARIA',
                    tipo_match: 'CONTAINS',
                    tipo_movimiento: 'CARGO',
                    signo: 'CARGO',
                    cod_cta: '5203-04-01',
                    prioridad: 10,
                    activo: 1
                }
            ],
            catalogo: [
                {
                    id: 7,
                    codigo: '0572',
                    descripcion: 'LIQUIDACION PROMERICA MIRAFLORES',
                    descripcion_norm: 'LIQUIDACION PROMERICA MIRAFLORES',
                    cod_cta: '1103-02-05',
                    tipo_movimiento: 'ABONO',
                    usos_count: 15,
                    activo: 1
                }
            ]
        });

        const preview = await buildPrePartidasPreview(pool, {
            cuenta_bancaria_id: 10,
            fecha_desde: '2026-12-01',
            fecha_hasta: '2026-12-31'
        });

        assert.equal(preview.total_movimientos, 3);
        assert.equal(preview.total_lineas, 6);
        assert.equal(preview.total_debe, 765.75);
        assert.equal(preview.total_haber, 765.75);
        assert.equal(preview.cuadra, true);
        assert.equal(preview.puede_contabilizar, true);
        assert.equal(preview.movimientos_sin_cod_cta.length, 0);

        const mov101 = preview.movimientos.find((m) => m.id === 101);
        const mov102 = preview.movimientos.find((m) => m.id === 102);
        const mov103 = preview.movimientos.find((m) => m.id === 103);

        assert.equal(mov101.cod_cta, '4101-01-01');
        assert.equal(mov101.cod_cta_origen, 'movimiento');

        assert.equal(mov102.cod_cta, '5203-04-01');
        assert.equal(mov102.cod_cta_origen, 'regla_clasificacion');

        assert.equal(mov103.cod_cta, '1103-02-05');
        assert.equal(mov103.cod_cta_origen, 'catalogo_conceptos');

        // Verificar dirección Debe/Haber: abono carga banco, cargo abona banco
        const abonoBancoLine = preview.lineas.find((l) => l.movimiento_id === 101 && l.rol === 'BANCO');
        const abonoContraLine = preview.lineas.find((l) => l.movimiento_id === 101 && l.rol === 'CONTRAPARTIDA');
        assert.equal(abonoBancoLine.cod_cta, '1102-01-01');
        assert.equal(abonoBancoLine.debe, 500.00);
        assert.equal(abonoBancoLine.haber, 0);
        assert.equal(abonoContraLine.cod_cta, '4101-01-01');
        assert.equal(abonoContraLine.debe, 0);
        assert.equal(abonoContraLine.haber, 500.00);

        const cargoContraLine = preview.lineas.find((l) => l.movimiento_id === 102 && l.rol === 'CONTRAPARTIDA');
        const cargoBancoLine = preview.lineas.find((l) => l.movimiento_id === 102 && l.rol === 'BANCO');
        assert.equal(cargoContraLine.cod_cta, '5203-04-01');
        assert.equal(cargoContraLine.debe, 15.50);
        assert.equal(cargoContraLine.haber, 0);
        assert.equal(cargoBancoLine.cod_cta, '1102-01-01');
        assert.equal(cargoBancoLine.debe, 0);
        assert.equal(cargoBancoLine.haber, 15.50);
    });

    it('detecta cod_cta faltante, bloquea contabilización y permite completar mediante asignación manual con rollback/commit', async () => {
        const pool = createMockCierrePool({
            cuentas: [
                {
                    id: 20,
                    empresa_id: 1,
                    banco_codigo: 'BAC',
                    banco_nombre: 'BAC',
                    numero: '30009999',
                    nombre: 'CTA OPERATIVA',
                    cod_cta: '1102-02-01',
                    activa: 1
                }
            ],
            movimientos: [
                {
                    id: 201,
                    cuenta_bancaria_id: 20,
                    fecha: '2026-12-10',
                    fecha_aplicado: '2026-12-10',
                    documento: 'ND-55',
                    concepto: 'PAGO PROVEEDOR DESCONOCIDO',
                    abono: 0,
                    cargo: 320.00,
                    monto: 320.00,
                    cod_remesa: 'NC',
                    cod_cta: null,
                    es_contabilizado: 0
                }
            ]
        });

        const preview = await buildPrePartidasPreview(pool, {
            cuenta_bancaria_id: 20,
            fecha_desde: '2026-12-01',
            fecha_hasta: '2026-12-15'
        });

        assert.equal(preview.cuadra, true);
        assert.equal(preview.puede_contabilizar, false);
        assert.equal(preview.movimientos_sin_cod_cta.length, 1);
        assert.equal(preview.movimientos_sin_cod_cta[0].id, 201);

        // Debe bloquear si falta cod_cta y hacer ROLLBACK de la transacción
        await assert.rejects(
            () => contabilizarPrePartida(pool, {
                cuenta_bancaria_id: 20,
                fecha_desde: '2026-12-01',
                fecha_hasta: '2026-12-15',
                user: { id: 5, username: 'contador' }
            }),
            /Faltan cuentas contables/
        );
        assert.deepEqual(pool.state.txEvents, ['BEGIN', 'ROLLBACK', 'RELEASE']);
        assert.equal(pool.state.prepartidas.length, 0);
        assert.equal(pool.state.movimientos[0].es_contabilizado, 0);

        // Ahora sí contabiliza enviando asignaciones_cod_cta manuales
        pool.state.txEvents.length = 0;
        const result = await contabilizarPrePartida(pool, {
            cuenta_bancaria_id: 20,
            fecha_desde: '2026-12-01',
            fecha_hasta: '2026-12-15',
            asignaciones_cod_cta: { 'MOV:201': '2101-03-02' },
            user: { id: 5, username: 'contador', nombre: 'Contador Principal' },
            ipAddress: '127.0.0.1'
        });

        assert.equal(result.ok, true);
        assert.equal(result.prepartida.num_partida, 'PP-20261215-001');
        assert.equal(result.prepartida.total_debe, 320.00);
        assert.equal(result.prepartida.total_haber, 320.00);
        assert.equal(result.prepartida.total_movimientos, 1);
        assert.deepEqual(pool.state.txEvents, ['BEGIN', 'COMMIT', 'RELEASE']);

        // Movimiento actualizado en BD
        assert.equal(pool.state.movimientos[0].cod_cta, '2101-03-02');
        assert.equal(pool.state.movimientos[0].num_partida, 'PP-20261215-001');
        assert.equal(pool.state.movimientos[0].es_contabilizado, 1);

        // Registro guardado en contabilidad_prepartidas
        assert.equal(pool.state.prepartidas.length, 1);
        const savedDetalle = JSON.parse(pool.state.prepartidas[0].detalle_json);
        assert.equal(savedDetalle.lineas.length, 2);

        // Auditoría registrada en bancos_auditoria_detalle
        assert.equal(pool.state.auditoria.length, 1);
        assert.equal(pool.state.auditoria[0].entidad, 'contabilidad_prepartidas');
        assert.equal(pool.state.auditoria[0].accion, 'CONTABILIZAR_PREPARTIDA');

        // Historial lista la pre-partida contabilizada
        const historial = await listHistorialPrePartidas(pool, { cuenta_bancaria_id: 20, limit: 10 });
        assert.equal(historial.length, 1);
        assert.equal(historial[0].num_partida, 'PP-20261215-001');
        assert.equal(historial[0].detalle.totales.total_debe, 320.00);
    });

    it('detecta tablas nativas de recordatorios sin DDL innecesario y expone getNativeConsolidationStatus', async () => {
        const queries = [];
        const mockPool = {
            async query(sql) {
                queries.push(sql);
                const upper = sql.replace(/\s+/g, ' ').trim().toUpperCase();
                if (upper.includes('FROM INFORMATION_SCHEMA.TABLES')) {
                    return [[
                        { TABLE_NAME: 'recordatorios_vencimientos_meta' },
                        { TABLE_NAME: 'recordatorios_pagos_abonos' },
                        { TABLE_NAME: 'recordatorios_pagos_comprobantes' }
                    ], []];
                }
                if (upper.includes('FROM INFORMATION_SCHEMA.COLUMNS')) {
                    return [[
                        { COLUMN_NAME: 'beneficiario' },
                        { COLUMN_NAME: 'cheque_id' }
                    ], []];
                }
                if (upper.includes('FROM SCHEMA_MIGRATIONS')) {
                    return [[{ version: '002_recordatorios_native_tables' }], []];
                }
                if (upper.includes('FROM RECORDATORIOS_VENCIMIENTOS_META')) {
                    return [[{ total: 14 }], []];
                }
                if (upper.includes('FROM RECORDATORIOS_PAGOS_ABONOS')) {
                    return [[{ total: 28, vencimientos_distintos: 20, pendientes: 5, conciliados: 21, no_aplica: 2 }], []];
                }
                if (upper.includes('FROM RECORDATORIOS_PAGOS_COMPROBANTES')) {
                    return [[{ total: 19 }], []];
                }
                return [[], []];
            }
        };

        await ensureRecordatoriosPagosTables(mockPool);
        const ddlExecuted = queries.some((q) => /CREATE\s+TABLE|ALTER\s+TABLE/i.test(q));
        assert.equal(ddlExecuted, false, 'No debe ejecutar CREATE/ALTER TABLE si las tablas migradas ya existen');

        const status = await getNativeConsolidationStatus(mockPool);
        assert.equal(status.migration_version, '002_recordatorios_native_tables');
        assert.equal(status.migration_002_applied, true);
        assert.equal(status.all_native_tables_present, true);
        assert.equal(status.ready_for_native_consolidation, true);
        assert.equal(status.external_db_mode, 'hybrid_legacy_sync');
        assert.deepEqual(status.counts, {
            meta_count: 14,
            abonos_count: 28,
            vencimientos_con_abonos: 20,
            abonos_pendientes_conciliacion: 5,
            abonos_conciliados: 21,
            abonos_no_aplica: 2,
            comprobantes_count: 19
        });
    });

    it('expone rutas /prepartidas, /contabilizar y /historial con validateRequest y permisos bancarios', async () => {
        assert.ok(cierreViewPerms.includes('view_bancos'));
        assert.ok(cierreViewPerms.includes('view_conciliacion_bancaria'));
        assert.ok(cierreManagePerms.includes('manage_conciliacion'));
        assert.ok(cierreManagePerms.includes('manage_conciliacion_bancaria'));
        assert.ok(cierreManagePerms.includes('manage_movimientos'));

        const routes = cierreContableRouter.stack
            .filter((layer) => layer.route)
            .map((layer) => ({
                path: layer.route.path,
                methods: Object.keys(layer.route.methods)
            }));

        assert.ok(routes.some((r) => r.path === '/prepartidas' && r.methods.includes('get')));
        assert.ok(routes.some((r) => r.path === '/contabilizar' && r.methods.includes('post')));
        assert.ok(routes.some((r) => r.path === '/historial' && r.methods.includes('get')));

        // Probar middleware de validación en GET /prepartidas con query inválida
        const preLayer = cierreContableRouter.stack.find((l) => l.route?.path === '/prepartidas');
        const handlers = preLayer.route.stack.map((s) => s.handle);
        const validateMiddleware = handlers[handlers.length - 2];

        const req = {
            query: { cuenta_bancaria_id: 'abc', fecha_desde: '2026-12-01', fecha_hasta: '2026-12-31' },
            params: {},
            body: {}
        };
        const res = new EventEmitter();
        res.statusCode = 200;
        res.body = null;
        res.status = (code) => { res.statusCode = code; return res; };
        res.json = (payload) => { res.body = payload; return res; };

        let nextCalled = false;
        validateMiddleware(req, res, () => { nextCalled = true; });
        assert.equal(nextCalled, false);
        assert.equal(res.statusCode, 400);
        assert.equal(res.body.error, 'Validación fallida');
    });
});

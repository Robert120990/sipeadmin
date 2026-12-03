process.env.NODE_ENV = 'test';

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const jwt = require('jsonwebtoken');

const dbModule = require('../db');
const { JWT_SECRET } = require('../middleware/auth');
const {
    computeAccountsReconciliationSummaryBatch
} = require('../services/bancosIntegrityService');
const rhPlanillaService = require('../services/rhPlanillaService');
const { getAuditoriaDineroEnTransito } = require('../services/operationalAuditService');

function makeJsonReq(baseUrl, method, pathUrl, { body = null, token = null } = {}) {
    return new Promise((resolve, reject) => {
        const parsed = new URL(pathUrl, baseUrl);
        const payload = body !== null ? JSON.stringify(body) : null;
        const headers = { 'Content-Type': 'application/json' };
        if (token) headers.Authorization = `Bearer ${token}`;
        if (payload !== null) headers['Content-Length'] = Buffer.byteLength(payload);

        const req = http.request({
            hostname: parsed.hostname,
            port: parsed.port,
            path: parsed.pathname + parsed.search,
            method,
            headers
        }, (res) => {
            const chunks = [];
            res.on('data', c => chunks.push(c));
            res.on('end', () => {
                const text = Buffer.concat(chunks).toString('utf8');
                let json = null;
                try { json = JSON.parse(text); } catch (_) { json = text; }
                resolve({ status: res.statusCode, headers: res.headers, body: json });
            });
        });
        req.on('error', reject);
        if (payload !== null) req.write(payload);
        req.end();
    });
}

describe('Bloques A, B y C — Integridad, Rendimiento Batch, Límites y Frontend', () => {
    let origGetDb;
    let origWithTransaction;
    let origGetExternalDb;
    let origGetDbIfReady;
    let state;
    let server;
    let baseUrl;
    let adminToken;
    let operadorToken;
    let contadoToken;

    before(async () => {
        origGetDb = dbModule.getDb;
        origWithTransaction = dbModule.withTransaction;
        origGetExternalDb = dbModule.getExternalDb;
        origGetDbIfReady = dbModule.getDbIfReady;

        const createState = () => ({
            capturedQueries: [],
            capturedExternalQueries: [],
            empresas: [{ id: 1, codigo: 'E1', nombre: 'SIPE SA' }],
            bancos: [{ id: 1, empresa_id: 1, codigo: '01', descripcion: 'PROMERICA' }],
            tipos_cuenta_bancaria: [{ id: 1, empresa_id: 1, codigo: '01', descripcion: 'CORRIENTE' }],
            cuentas_bancarias: [
                {
                    id: 1,
                    empresa_id: 1,
                    banco_id: 1,
                    tipo_cuenta_id: 1,
                    numero: '100-01',
                    nombre: 'Cuenta 1',
                    cod_cta: '1101',
                    activa: 1,
                    orden: 1,
                    saldo_inicial: 500,
                    fecha_saldo_inicial: '2026-10-01'
                },
                {
                    id: 2,
                    empresa_id: 1,
                    banco_id: 1,
                    tipo_cuenta_id: 1,
                    numero: '200-02',
                    nombre: 'Cuenta 2',
                    cod_cta: '1102',
                    activa: 1,
                    orden: 2,
                    saldo_inicial: 0,
                    fecha_saldo_inicial: null
                }
            ],
            conciliacion_periodos: [
                { id: 1, cuenta_bancaria_id: 1, fecha_corte: '2026-10-31', estado: 'CERRADO' }
            ],
            conciliacion_reapertura_solicitudes: [
                { id: 10, cuenta_bancaria_id: 1, fecha_corte: '2026-10-31', estado: 'PENDIENTE', solicitado_at: '2026-11-01' }
            ],
            conciliacion_cruces: [
                { id: 88, cuenta_bancaria_id: 2, estado: 'ACTIVO', fecha_aplicado: '2026-11-15', monto_total: 100 }
            ],
            conciliacion_cruce_items: [
                { id: 1, cruce_id: 88, lado: 'LIBRO', origen_tipo: 'MOV', entidad_id: 61, monto: 100, fecha: '2026-11-15' }
            ],
            movimientos_bancarios: [
                {
                    id: 60,
                    empresa_id: 1,
                    cuenta_bancaria_id: 2,
                    fecha: '2026-11-10',
                    fecha_aplicado: null,
                    documento: 'TFB000001',
                    concepto: 'TRASPASO INTERNO',
                    monto: 300,
                    cargo: 300,
                    abono: 0,
                    es_contabilizado: 0,
                    transfer_group_id: 'TFB000001',
                    deleted_at: null,
                    version: 1
                },
                {
                    id: 61,
                    empresa_id: 1,
                    cuenta_bancaria_id: 2,
                    fecha: '2026-11-15',
                    fecha_aplicado: '2026-11-15',
                    documento: 'DOC-61',
                    concepto: 'MOV EN CRUCE',
                    monto: 100,
                    cargo: 0,
                    abono: 100,
                    es_contabilizado: 0,
                    transfer_group_id: null,
                    deleted_at: null,
                    version: 1
                }
            ],
            cheques: []
        });

        state = { current: createState(), reset: () => { state.current = createState(); } };

        const queryHandler = async (sql, params = [], targetState = state.current) => {
            const raw = String(sql).trim();
            const upper = raw.toUpperCase();
            targetState.capturedQueries.push({ sql: raw, params });

            if (upper.includes('FROM EMPRESAS')) {
                const emp = targetState.empresas.find(e => e.codigo === params[0] || Number(e.id) === Number(params[0]));
                return [emp ? [emp] : []];
            }
            if (upper.includes('FROM BANCOS')) {
                return [targetState.bancos];
            }
            if (upper.includes('FROM TIPOS_CUENTA_BANCARIA')) {
                return [targetState.tipos_cuenta_bancaria];
            }
            if (upper.includes('FROM CUENTAS_BANCARIAS')) {
                if (upper.includes('WHERE ID = ?')) {
                    const c = targetState.cuentas_bancarias.find(x => Number(x.id) === Number(params[0]));
                    return [c ? [c] : []];
                }
                if (upper.includes('WHERE EMPRESA_ID = ? AND NUMERO = ?')) {
                    return [targetState.cuentas_bancarias.filter(x => x.empresa_id === Number(params[0]) && x.numero === params[1] && Number(x.id) !== Number(params[2]))];
                }
                return [targetState.cuentas_bancarias];
            }
            if (upper.includes('FROM CONCILIACION_PERIODOS')) {
                const ctaId = Number(params[0]);
                const rows = targetState.conciliacion_periodos.filter(p => Number(p.cuenta_bancaria_id) === ctaId);
                if (upper.includes("ESTADO = 'CERRADO'")) {
                    const closed = rows.filter(p => p.estado === 'CERRADO');
                    if (upper.includes('MAX(FECHA_CORTE)')) {
                        const max = closed.map(c => c.fecha_corte).sort().pop() || null;
                        return [[{ max_corte: max }]];
                    }
                    return [closed];
                }
                return [rows];
            }
            if (upper.includes('FROM CONCILIACION_REAPERTURA_SOLICITUDES')) {
                return [targetState.conciliacion_reapertura_solicitudes];
            }
            if (upper.includes('FROM CONCILIACION_CRUCES')) {
                return [targetState.conciliacion_cruces];
            }
            if (upper.includes('FROM CONCILIACION_CRUCE_ITEMS')) {
                return [targetState.conciliacion_cruce_items];
            }
            if (upper.startsWith('SELECT COUNT(*) AS CNT FROM MOVIMIENTOS_BANCARIOS')) {
                return [[{ cnt: 0 }]];
            }
            if (upper.startsWith('SELECT COUNT(*) AS CNT FROM CHEQUES')) {
                return [[{ cnt: 0 }]];
            }
            if (upper.includes('FROM MOVIMIENTOS_BANCARIOS')) {
                if (upper.includes('WHERE ID = ?')) {
                    const m = targetState.movimientos_bancarios.find(x => Number(x.id) === Number(params[0]));
                    return [m ? [m] : []];
                }
                if (upper.includes('TRANSFER_GROUP_ID IS NOT NULL')) {
                    return [targetState.movimientos_bancarios.filter(m => m.transfer_group_id && !m.deleted_at)];
                }
                return [[]];
            }
            if (upper.startsWith('UPDATE CUENTAS_BANCARIAS SET')) {
                const id = Number(params[params.length - 1]);
                const c = targetState.cuentas_bancarias.find(x => Number(x.id) === id);
                if (c) {
                    c.activa = params[6];
                    c.saldo_inicial = params[8];
                    c.fecha_saldo_inicial = params[9];
                }
                return [{ affectedRows: c ? 1 : 0 }];
            }
            if (upper.startsWith('UPDATE MOVIMIENTOS_BANCARIOS SET')) {
                const id = Number(params[params.length - 1]);
                const m = targetState.movimientos_bancarios.find(x => Number(x.id) === id);
                if (m) m.concepto = params[0];
                return [{ affectedRows: m ? 1 : 0 }];
            }
            return [[], { affectedRows: 1 }];
        };

        const mockDb = {
            query: (sql, params) => queryHandler(sql, params)
        };

        dbModule.getDb = () => mockDb;
        dbModule.getDbIfReady = () => null;
        dbModule.withTransaction = async (cb) => {
            const snapshot = JSON.parse(JSON.stringify(state.current));
            const conn = { query: (sql, params) => queryHandler(sql, params, state.current) };
            try {
                return await cb(conn);
            } catch (err) {
                state.current = snapshot;
                throw err;
            }
        };
        dbModule.getExternalDb = async () => ({
            async query(sql, params = []) {
                state.current.capturedExternalQueries.push({ sql: String(sql), params });
                return [[]];
            }
        });

        const app = express();
        app.use(express.json());
        app.use('/api/bancos/conciliacion', require('../routes/conciliacion'));
        app.use('/api/bancos', require('../routes/bancos'));
        app.use('/api/cheques', require('../routes/cheques'));

        await new Promise((resolve) => {
            server = app.listen(0, '127.0.0.1', () => {
                baseUrl = `http://127.0.0.1:${server.address().port}`;
                resolve();
            });
        });

        adminToken = jwt.sign(
            { id: 1, username: 'admin', status: 'active', role_id: 1, role_name: 'Administrator', permissions: [] },
            JWT_SECRET,
            { expiresIn: '10m' }
        );
        operadorToken = jwt.sign(
            {
                id: 2,
                username: 'op',
                status: 'active',
                role_id: 2,
                role_name: 'Contador',
                permissions: ['view_conciliacion_bancaria', 'manage_conciliacion_bancaria', 'edit_monto_conciliacion', 'manage_cuentas']
            },
            JWT_SECRET,
            { expiresIn: '10m' }
        );
        contadoToken = jwt.sign(
            {
                id: 3,
                username: 'contado_user',
                status: 'active',
                role_id: 3,
                role_name: 'Caja',
                permissions: ['/dashboard/bancos/cheques-contado']
            },
            JWT_SECRET,
            { expiresIn: '10m' }
        );
    });

    after(async () => {
        dbModule.getDb = origGetDb;
        dbModule.withTransaction = origWithTransaction;
        dbModule.getExternalDb = origGetExternalDb;
        dbModule.getDbIfReady = origGetDbIfReady;
        if (server) await new Promise(r => server.close(r));
    });

    beforeEach(() => {
        state.reset();
    });

    it('A1: PUT /conciliacion/movimiento/:id bloquea cambio de monto/fecha en transferencia o cruce activo (409), permitiendo editar solo concepto', async () => {
        // Transferencia #60: cambiar monto -> 409
        const trMonto = await makeJsonReq(baseUrl, 'PUT', '/api/bancos/conciliacion/movimiento/60', {
            token: operadorToken,
            body: { monto: 450 }
        });
        assert.equal(trMonto.status, 409);
        assert.equal(trMonto.body.transfer_group_id, 'TFB000001');

        // Transferencia #60: editar solo concepto sin cambiar monto ni fecha -> 200
        const trConc = await makeJsonReq(baseUrl, 'PUT', '/api/bancos/conciliacion/movimiento/60', {
            token: operadorToken,
            body: { concepto: 'TRASPASO ACLARADO' }
        });
        assert.equal(trConc.status, 200);

        // Movimiento #61 en cruce activo #88: cambiar fecha -> 409
        const crFecha = await makeJsonReq(baseUrl, 'PUT', '/api/bancos/conciliacion/movimiento/61', {
            token: operadorToken,
            body: { fecha: '2026-11-16' }
        });
        assert.equal(crFecha.status, 409);
        assert.equal(crFecha.body.cruce_id, 88);
    });

    it('A2: PUT /bancos/cuentas/:id preserva activa cuando se omite y devuelve 423 al cambiar saldo_inicial con período CERRADO', async () => {
        // Cuenta 2 (sin períodos cerrados) omitiendo `activa` -> preserva activa=1
        const keepActiva = await makeJsonReq(baseUrl, 'PUT', '/api/bancos/cuentas/2', {
            token: operadorToken,
            body: {
                id_empresa: 'E1',
                numero: '200-02',
                nombre: 'Cuenta 2 Renovada',
                cod_banco: '01',
                cod_tipo: '01'
            }
        });
        assert.equal(keepActiva.status, 200);
        assert.equal(state.current.cuentas_bancarias.find(c => c.id === 2).activa, 1);

        // Cuenta 1 (con período CERRADO) intentando cambiar saldo_inicial -> 423
        const lockedSaldo = await makeJsonReq(baseUrl, 'PUT', '/api/bancos/cuentas/1', {
            token: operadorToken,
            body: {
                id_empresa: 'E1',
                numero: '100-01',
                nombre: 'Cuenta 1',
                cod_banco: '01',
                cod_tipo: '01',
                saldo_inicial: 999
            }
        });
        assert.equal(lockedSaldo.status, 423);
    });

    it('A3: GET /conciliacion/periodos sin cuenta_id bloquea con 403 a no aprobadores y bancosViewPerms incluye permisos de Contado', async () => {
        const denyGlobal = await makeJsonReq(baseUrl, 'GET', '/api/bancos/conciliacion/periodos', {
            token: operadorToken
        });
        assert.equal(denyGlobal.status, 403);

        const allowGlobal = await makeJsonReq(baseUrl, 'GET', '/api/bancos/conciliacion/periodos', {
            token: adminToken
        });
        assert.equal(allowGlobal.status, 200);

        const contadoBancos = await makeJsonReq(baseUrl, 'GET', '/api/bancos/entidades-banco?id_empresa=E1', {
            token: contadoToken
        });
        assert.equal(contadoBancos.status, 200);
    });

    it('A4: rhPlanillaService.anularPagoPlanilla usa soft-delete y operationalAuditService excluye borrados y transferencias internas', async () => {
        const origAdminDb = rhPlanillaService;
        assert.ok(origAdminDb);

        const prevGetDb = dbModule.getDb;
        const prevWithTransaction = dbModule.withTransaction;
        try {
            // Probar anularPagoPlanilla inyectando queries en getDb() y withTransaction()
            const queriesRun = [];
            dbModule.getDb = () => ({
                async query(sql, params = []) {
                    queriesRun.push({ sql: String(sql), params });
                    const s = String(sql).toLowerCase();
                    if (s.includes('from rh_planilla_pagos p')) {
                        return [[{
                            id: 77,
                            company_id: 9,
                            periodo_anio: 2026,
                            periodo_mes: 11,
                            quincena: 1,
                            movimiento_bancario_id: 901,
                            fecha_aplicado: null
                        }]];
                    }
                    if (s.includes('select count(*) as count from rh_planilla_pagos')) {
                        return [[{ count: 1 }]];
                    }
                    if (s.includes('from movimientos_bancarios')) {
                        return [[{ fecha: '2026-11-15', total_abono: 200 }]];
                    }
                    return [[]];
                }
            });
            dbModule.withTransaction = async (cb) => {
                const conn = {
                    async query(sql, params = []) {
                        queriesRun.push({ sql: String(sql), params });
                        const s = String(sql).toLowerCase();
                        if (s.includes('from movimientos_bancarios where id = ?')) {
                            return [[{ id: 901, cuenta_bancaria_id: 1, fecha: '2026-11-15', fecha_aplicado: null, es_contabilizado: 0, monto: 500, documento: 'P1', concepto: 'PLANILLA' }]];
                        }
                        return [[], { affectedRows: 1 }];
                    }
                };
                return cb(conn);
            };

            await rhPlanillaService.anularPagoPlanilla({ pagoId: 77, userId: 1 });
            const hardDeleteMov = queriesRun.find(q => /DELETE\s+FROM\s+movimientos_bancarios/i.test(q.sql));
            const softDeleteMov = queriesRun.find(q => /UPDATE\s+movimientos_bancarios\s+SET\s+deleted_at\s*=\s*NOW\(\)/i.test(q.sql));
            assert.equal(hardDeleteMov, undefined, 'No debe hacer hard DELETE sobre movimientos_bancarios');
            assert.ok(softDeleteMov, 'Debe ejecutar soft-delete sobre movimientos_bancarios');

            // Probar operationalAuditService fallback local
            queriesRun.length = 0;
            const mockSaas = { async query() { return [[]]; } };
            const mockExt = { async query() { throw new Error('offline'); } };
            await getAuditoriaDineroEnTransito({
                dias: 14,
                accountingDb: mockSaas,
                externalDb: mockExt
            });
            const auditMovSql = queriesRun.find(q => /FROM\s+movimientos_bancarios/i.test(q.sql))?.sql || '';
            assert.match(auditMovSql, /deleted_at\s+IS\s+NULL/i);
            assert.match(auditMovSql, /transfer_group_id\s+IS\s+NULL/i);
        } finally {
            dbModule.getDb = prevGetDb;
            dbModule.withTransaction = prevWithTransaction;
        }
    });

    it('B1: computeAccountsReconciliationSummaryBatch usa 2 queries batch y hace fallback seguro en mocks simples', async () => {
        // 1. Camino batch real (2 queries en paralelo)
        let batchQueriesCount = 0;
        const batchDb = {
            async query(sql) {
                batchQueriesCount++;
                const s = String(sql);
                if (s.includes('batch_abonos_libros')) {
                    return [[
                        { cuenta_bancaria_id: 1, saldo_inicial: 100, fecha_saldo_inicial: '2026-11-01', batch_abonos_libros: 500, batch_cargos_libros: 50, batch_abonos_transito: 0, batch_cargos_transito: 10 },
                        { cuenta_bancaria_id: 2, saldo_inicial: 0, fecha_saldo_inicial: null, batch_abonos_libros: 0, batch_cargos_libros: 25, batch_abonos_transito: 0, batch_cargos_transito: 0 }
                    ]];
                }
                if (s.includes('batch_cheques_libros')) {
                    return [[
                        { cuenta_bancaria_id: 1, batch_cheques_libros: 100, batch_cheques_transito: 20, batch_reservados_count: 1, batch_reservados_monto: 50 },
                        { cuenta_bancaria_id: 2, batch_cheques_libros: 0, batch_cheques_transito: 0, batch_reservados_count: 0, batch_reservados_monto: 0 }
                    ]];
                }
                throw new Error(`Unexpected query in batchDb: ${s}`);
            }
        };

        const batchRes = await computeAccountsReconciliationSummaryBatch(batchDb, [1, 2, 1], '2026-11-30');
        assert.equal(batchQueriesCount, 2, 'Debe ejecutar solo 2 queries para N cuentas');
        assert.equal(batchRes.length, 3);
        assert.equal(batchRes[0].saldo_chequera, 450); // 100 + 500 - 50 - 100
        assert.equal(batchRes[0].saldo_conciliado_libros, 480); // 450 - 0 + (10 + 20)
        assert.equal(batchRes[1].saldo_chequera, -25);
        assert.equal(batchRes[2].saldo_chequera, 450);

        // 2. Fallback transparente ante mock individual
        const singleDb = {
            async query(sql, params) {
                const s = String(sql);
                if (s.includes('batch_abonos_libros') || s.includes('batch_cheques_libros')) {
                    return [[]];
                }
                if (s.includes('FROM cuentas_bancarias')) {
                    return [[{ id: params[0], saldo_inicial: 200, fecha_saldo_inicial: null }]];
                }
                if (s.includes('total_abonos_libros')) {
                    return [[{ total_abonos_libros: 50, total_cargos_libros: 10, abonos_en_transito: 0, cargos_en_transito: 0 }]];
                }
                if (s.includes('total_cheques_libros')) {
                    return [[{ total_cheques_libros: 20, cheques_en_transito: 0 }]];
                }
                return [[{ cheques_reservados_count: 0, cheques_reservados_monto: 0 }]];
            }
        };
        const fallbackRes = await computeAccountsReconciliationSummaryBatch(singleDb, [10], '2026-11-30');
        assert.equal(fallbackRes.length, 1);
        assert.equal(fallbackRes[0].saldo_chequera, 220); // 200 + 50 - 10 - 20
    });

    it('B2: GET /bancos/transferencias, GET /conciliacion/cruces y GET /cheques/contado/solicitudes aplican LIMIT seguro', async () => {
        const tfRes = await makeJsonReq(baseUrl, 'GET', '/api/bancos/transferencias?desde=2026-11-01&hasta=2026-11-30&limit=50', {
            token: adminToken
        });
        assert.equal(tfRes.status, 200);
        const tfQuery = state.current.capturedQueries.find(q => q.sql.includes('transfer_group_id IS NOT NULL'));
        assert.match(tfQuery.sql, /LIMIT \?/i);
        assert.ok(tfQuery.params.includes(100)); // limit * 2 patas

        const crRes = await makeJsonReq(baseUrl, 'GET', '/api/bancos/conciliacion/cruces?limit=25', {
            token: adminToken
        });
        assert.equal(crRes.status, 200);
        const crQuery = state.current.capturedQueries.find(q => q.sql.includes('FROM conciliacion_cruces'));
        assert.match(crQuery.sql, /LIMIT \?/i);
        assert.ok(crQuery.params.includes(25));

        const solRes = await makeJsonReq(baseUrl, 'GET', '/api/cheques/contado/solicitudes?estacion=E1&limit=75', {
            token: adminToken
        });
        assert.equal(solRes.status, 200);
        const solQuery = state.current.capturedExternalQueries.find(q => q.sql.includes('FROM solicitud_chq_contado'));
        assert.match(solQuery.sql, /LIMIT \?/i);
        assert.ok(solQuery.params.includes(75));
    });

    it('C1 y C2: Contratos Frontend de ImpresionCheques.jsx y TransferenciasBancarias.jsx están presentes', () => {
        const impSrc = fs.readFileSync(path.resolve(__dirname, '../../frontend/src/pages/ImpresionCheques.jsx'), 'utf8');
        assert.match(impSrc, /const\s+selectedCheques\s*=\s*useMemo\(\(\)\s*=>\s*\{\s*return\s+visibleCheques\.filter/);

        const tfSrc = fs.readFileSync(path.resolve(__dirname, '../../frontend/src/pages/TransferenciasBancarias.jsx'), 'utf8');
        assert.match(tfSrc, /const\s+rootRef\s*=\s*useRef\(null\)/);
        assert.match(tfSrc, /ref=\{rootRef\}/);
        assert.match(tfSrc, /if\s*\(!rootRef\.current\s*\|\|\s*rootRef\.current\.offsetParent\s*===\s*null\)\s*return;/);
    });
});

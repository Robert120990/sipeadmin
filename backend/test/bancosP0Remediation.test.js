process.env.NODE_ENV = 'test';

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const jwt = require('jsonwebtoken');

const dbModule = require('../db');
const { JWT_SECRET, invalidateUserAuthCache } = require('../middleware/auth');
const { guardProtectedUploadsMiddleware } = require('../utils/uploadSigner');
const {
    parseAndMatchBankStatement
} = require('../services/bankStatementParserService');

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

function makeMockRes() {
    const res = {
        statusCode: 200,
        headers: {},
        body: null,
        setHeader(k, v) { this.headers[String(k).toLowerCase()] = v; },
        getHeader(k) { return this.headers[String(k).toLowerCase()]; },
        status(code) { this.statusCode = code; return this; },
        json(data) { this.body = data; return this; }
    };
    return res;
}

describe('P0 Remediation — Parser D/C y Falsos Positivos YA_CONCILIADO', () => {
    it('interpreta "C" en columna D/C como ABONO y "D" como CARGO (P0 #2)', async () => {
        const csv = [
            'Fecha,Documento,Descripcion,D/C,Monto,Saldo',
            '15/11/2026,101,REMESA EFECTIVO,C,500.00,1500.00',
            '16/11/2026,102,COMISION BANCARIA,D,15.00,1485.00'
        ].join('\n');

        const result = parseAndMatchBankStatement({
            rawData: csv,
            pendientes: [],
            conciliadosExistentes: [],
            rules: [],
            tiposRemesas: []
        });

        assert.equal(result.transacciones.length, 2);
        assert.equal(result.transacciones[0].tipo, 'ABONO');
        assert.equal(result.transacciones[0].abono, 500);
        assert.equal(result.transacciones[0].cargo, 0);
        assert.equal(result.transacciones[1].tipo, 'CARGO');
        assert.equal(result.transacciones[1].cargo, 15);
        assert.equal(result.transacciones[1].abono, 0);
    });

    it('desambigua columna "Cargo/Abono" con valores "C" y "A" correctamente', async () => {
        const csv = [
            'Fecha,Documento,Descripcion,Cargo/Abono,Monto,Saldo',
            '15/11/2026,201,RETIRO ATM,C,100.00,900.00',
            '16/11/2026,202,DEPOSITO CLIENTE,A,250.00,1150.00'
        ].join('\n');

        const result = parseAndMatchBankStatement({
            rawData: csv,
            pendientes: [],
            conciliadosExistentes: [],
            rules: [],
            tiposRemesas: []
        });

        assert.equal(result.transacciones.length, 2);
        assert.equal(result.transacciones[0].tipo, 'CARGO');
        assert.equal(result.transacciones[1].tipo, 'ABONO');
    });

    it('no marca como YA_CONCILIADO dos cheques distintos del mismo día y monto y aplica consumo 1:1 (P0 #7)', () => {
        const csv = [
            'Fecha,Documento,Descripcion,D/C,Monto',
            '20/11/2026,1002,CHEQUE #1002,D,250.00',
            '20/11/2026,,COMISION SIN DOC 1,D,10.00',
            '20/11/2026,,COMISION SIN DOC 2,D,10.00'
        ].join('\n');

        const res = parseAndMatchBankStatement({
            rawData: csv,
            pendientes: [
                {
                    id: 502,
                    origen_tipo: 'CK',
                    documento: '1002',
                    concepto: 'PAGO PROV B',
                    monto: 250,
                    cargo: 250,
                    abono: 0,
                    fecha: '2026-11-20'
                }
            ],
            conciliadosExistentes: [
                {
                    id: 501,
                    origen_tipo: 'CK',
                    documento: '1001',
                    concepto: 'PAGO PROV A',
                    monto: 250,
                    cargo: 250,
                    abono: 0,
                    fecha: '2026-11-20',
                    fecha_aplicado: '2026-11-20'
                },
                {
                    id: 601,
                    origen_tipo: 'MOV',
                    documento: '',
                    concepto: 'COMISION YA CONCILIADA',
                    monto: 10,
                    cargo: 10,
                    abono: 0,
                    fecha: '2026-11-18',
                    fecha_aplicado: '2026-11-20'
                }
            ]
        });

        assert.equal(res.transacciones[0].matchType, 'EXACTO_DOC_MONTO');
        assert.equal(res.transacciones[0].match?.id, 502);
        // La primera comisión sin doc coincide por fecha_aplicado (2026-11-20)
        assert.equal(res.transacciones[1].matchType, 'YA_CONCILIADO');
        // La segunda comisión idéntica no se marca falsamente como YA_CONCILIADO por consumo 1:1
        assert.equal(res.transacciones[2].matchType, 'NINGUNO');
    });
});

describe('P0 Remediation — Seguridad de Uploads Bancarios (uploadSigner.js)', () => {
    let origGetDbIfReady;
    const users = {
        10: { id: 10, username: 'ventas', nombre: 'Usuario Ventas', status: 'active', role_id: 10, role_name: 'Vendedor', token_version: 1 },
        11: { id: 11, username: 'bancos', nombre: 'Usuario Bancos', status: 'active', role_id: 11, role_name: 'Contador', token_version: 1 }
    };
    const permsByRole = {
        10: ['/dashboard/operaciones/ventas'],
        11: ['/dashboard/bancos/movimientos']
    };

    before(() => {
        origGetDbIfReady = dbModule.getDbIfReady;
        dbModule.getDbIfReady = () => ({
            async query(sql, params = []) {
                const s = String(sql).toLowerCase();
                if (s.includes('from users')) {
                    const u = users[Number(params[0])];
                    return [u ? [u] : []];
                }
                if (s.includes('role_permissions')) {
                    const list = permsByRole[Number(params[0])] || [];
                    return [list.map(name => ({ name }))];
                }
                return [[]];
            }
        });
    });

    after(() => {
        dbModule.getDbIfReady = origGetDbIfReady;
        invalidateUserAuthCache(10);
        invalidateUserAuthCache(11);
    });

    it('rechaza con 403 Bearer sin permiso de Bancos en /movimientos/ y /bancos/, y permite con permiso + no-store (P0 #9)', async () => {
        const ventasToken = jwt.sign({ id: 10, username: 'ventas', status: 'active', tv: 1 }, JWT_SECRET, { expiresIn: '5m' });
        const bancosToken = jwt.sign({ id: 11, username: 'bancos', status: 'active', tv: 1 }, JWT_SECRET, { expiresIn: '5m' });

        for (const dirPath of ['/movimientos/comp_1.webp', '/bancos/estado.pdf']) {
            const resDeny = makeMockRes();
            let calledDeny = false;
            await new Promise((resolve) => {
                guardProtectedUploadsMiddleware(
                    { baseUrl: '/api/uploads', path: dirPath, query: {}, headers: { authorization: `Bearer ${ventasToken}` } },
                    resDeny,
                    () => { calledDeny = true; resolve(); }
                );
                setTimeout(resolve, 40);
            });
            assert.equal(calledDeny, false);
            assert.equal(resDeny.statusCode, 403);

            const resAllow = makeMockRes();
            let calledAllow = false;
            await new Promise((resolve) => {
                guardProtectedUploadsMiddleware(
                    { baseUrl: '/api/uploads', path: dirPath, query: {}, headers: { authorization: `Bearer ${bancosToken}` } },
                    resAllow,
                    () => { calledAllow = true; resolve(); }
                );
                setTimeout(resolve, 40);
            });
            assert.equal(calledAllow, true);
            assert.equal(resAllow.getHeader('cache-control'), 'private, no-store, max-age=0');
            assert.equal(resAllow.getHeader('pragma'), 'no-cache');
        }
    });
});

describe('P0 Remediation — Rutas Cheques, Bancos y Conciliación', () => {
    let origGetDb;
    let origWithTransaction;
    let origGetExternalDb;
    let origGetDbIfReady;
    let state;
    let server;
    let baseUrl;
    let adminToken;

    before(async () => {
        origGetDb = dbModule.getDb;
        origWithTransaction = dbModule.withTransaction;
        origGetExternalDb = dbModule.getExternalDb;
        origGetDbIfReady = dbModule.getDbIfReady;

        const createState = () => ({
            seq: { cheques: 100, movimientos_bancarios: 500, audit: 1 },
            cuentas_bancarias: [
                { id: 1, empresa_id: 1, numero: '100-01', nombre: 'Cuenta 1', activa: 1 },
                { id: 2, empresa_id: 1, numero: '200-02', nombre: 'Cuenta 2', activa: 1 }
            ],
            empresas: [{ id: 1, codigo: 'E1', nombre: 'SIPE SA' }],
            tipos_remesas: [{ id: 1, empresa_id: 1, codigo: 'RM', descripcion: 'REMESA' }],
            cheques: [
                {
                    id: 10,
                    empresa_id: 1,
                    cuenta_bancaria_id: 1,
                    cheque: '5001',
                    llave: 'CHQ00000000000000010',
                    fecha: '2026-10-15',
                    fecha_aplicado: null,
                    valor: 100,
                    a_nombre: 'PROVEEDOR UNO',
                    cheque_anulado: 0,
                    fue_noemitido: 0,
                    es_reservado: 0,
                    deleted_at: null
                },
                {
                    id: 11,
                    empresa_id: 1,
                    cuenta_bancaria_id: 1,
                    cheque: '5002',
                    llave: 'CHQ00000000000000011',
                    fecha: '2026-11-05',
                    fecha_aplicado: '2026-11-06',
                    valor: 200,
                    a_nombre: 'PROVEEDOR DOS',
                    cheque_anulado: 0,
                    fue_noemitido: 0,
                    es_reservado: 0,
                    deleted_at: null
                },
                {
                    id: 12,
                    empresa_id: 1,
                    cuenta_bancaria_id: 1,
                    cheque: '5003',
                    llave: 'CHQ00000000000000012',
                    fecha: '2026-11-10',
                    fecha_aplicado: null,
                    valor: 75,
                    a_nombre: 'RESERVADO',
                    cheque_anulado: 0,
                    fue_noemitido: 0,
                    es_reservado: 1,
                    deleted_at: null
                },
                {
                    id: 13,
                    empresa_id: 1,
                    cuenta_bancaria_id: 1,
                    cheque: '5004',
                    llave: 'CHQ00000000000000013',
                    fecha: '2026-10-18',
                    fecha_aplicado: '2026-10-20',
                    valor: 150,
                    a_nombre: 'PROVEEDOR CERRADO',
                    cheque_anulado: 0,
                    fue_noemitido: 0,
                    es_reservado: 0,
                    deleted_at: null
                }
            ],
            movimientos_bancarios: [
                {
                    id: 50,
                    empresa_id: 1,
                    cuenta_bancaria_id: 1,
                    fecha: '2026-11-10',
                    fecha_aplicado: null,
                    documento: 'TFB000001',
                    concepto: 'TRANSFERENCIA INTERNA',
                    monto: 300,
                    cargo: 300,
                    abono: 0,
                    es_contabilizado: 0,
                    transfer_group_id: 'TFB000001',
                    deleted_at: null,
                    version: 1
                },
                {
                    id: 51,
                    empresa_id: 1,
                    cuenta_bancaria_id: 1,
                    fecha: '2026-11-10',
                    fecha_aplicado: '2026-11-11',
                    documento: 'D51',
                    concepto: 'MOV YA CONCILIADO',
                    monto: 120,
                    cargo: 0,
                    abono: 120,
                    es_contabilizado: 0,
                    transfer_group_id: null,
                    deleted_at: null,
                    version: 1
                },
                {
                    id: 52,
                    empresa_id: 1,
                    cuenta_bancaria_id: 1,
                    fecha: '2026-11-10',
                    fecha_aplicado: null,
                    documento: 'D52',
                    concepto: 'MOV EN CRUCE ACTIVO',
                    monto: 80,
                    cargo: 0,
                    abono: 80,
                    es_contabilizado: 0,
                    transfer_group_id: null,
                    deleted_at: null,
                    version: 1
                }
            ],
            conciliacion_periodos: [
                { id: 1, cuenta_bancaria_id: 1, fecha_corte: '2026-10-31', estado: 'CERRADO' }
            ],
            conciliacion_cruces: [
                { id: 77, cuenta_bancaria_id: 1, estado: 'ACTIVO' }
            ],
            conciliacion_cruce_items: [
                { id: 1, cruce_id: 77, origen_tipo: 'MOV', entidad_id: 52 }
            ],
            solicitud_chq_contado: [
                { llave: 'SOL-1', id_empresa: 'E1', fecha: '2026-11-10', cod_proveedor: 'P1', nombre: 'PROVEEDOR UNO', monto: 75, num_cheque: '', llave_cheque: '' },
                { llave: 'SOL-2', id_empresa: 'E1', fecha: '2026-10-15', cod_proveedor: 'P1', nombre: 'PROVEEDOR UNO', monto: 100, num_cheque: '', llave_cheque: '' },
                { llave: 'SOL-3', id_empresa: 'E1', fecha: '2026-10-15', cod_proveedor: 'P1', nombre: 'PROVEEDOR UNO', monto: 100, num_cheque: '', llave_cheque: '' }
            ],
            simulateConcurrentContadoUpdate: false,
            forUpdateSeenOnCuentas: false,
            insertedTempLlaves: []
        });

        state = { current: createState(), reset: () => { state.current = createState(); } };

        const queryHandler = async (sql, params = [], currentSnapshot = null) => {
            const st = currentSnapshot || state.current;
            const raw = String(sql).trim();
            const upper = raw.toUpperCase();

            if (upper.includes('FROM CUENTAS_BANCARIAS')) {
                if (upper.includes('FOR UPDATE')) st.forUpdateSeenOnCuentas = true;
                const cta = st.cuentas_bancarias.find(c => Number(c.id) === Number(params[0]));
                return [cta ? [cta] : []];
            }
            if (upper.includes('FROM EMPRESAS')) {
                const emp = st.empresas.find(e => e.codigo === params[0] || Number(e.id) === Number(params[0]));
                return [emp ? [emp] : []];
            }
            if (upper.includes('FROM CONCILIACION_PERIODOS')) {
                const closed = st.conciliacion_periodos.filter(p => Number(p.cuenta_bancaria_id) === Number(params[0]) && p.estado === 'CERRADO');
                if (upper.includes('MAX(FECHA_CORTE)')) {
                    const maxDate = closed.map(c => c.fecha_corte).sort().pop() || null;
                    return [[{ max_corte: maxDate }]];
                }
                return [closed];
            }
            if (upper.includes('FROM CONCILIACION_CRUCES')) {
                return [st.conciliacion_cruces.filter(c => Number(c.cuenta_bancaria_id) === Number(params[0]) && c.estado === 'ACTIVO')];
            }
            if (upper.includes('FROM CONCILIACION_CRUCE_ITEMS')) {
                return [st.conciliacion_cruce_items];
            }
            if (upper.startsWith('SELECT') && upper.includes('FROM CHEQUES')) {
                if (upper.includes('AND CHEQUE = ?')) {
                    const ctaId = Number(params[0]);
                    const chqNum = String(params[1]);
                    return [st.cheques.filter(c => c.cuenta_bancaria_id === ctaId && c.cheque === chqNum && !c.deleted_at && !c.cheque_anulado)];
                }
                if (upper.includes('WHERE ID IN')) {
                    const ids = new Set(params.map(Number));
                    return [st.cheques.filter(c => ids.has(Number(c.id)))];
                }
                if (upper.includes('WHERE CH.EMPRESA_ID = ?')) {
                    return [st.cheques.filter(c => c.empresa_id === Number(params[0]) && !c.deleted_at && !c.cheque_anulado && !c.fue_noemitido && !c.es_reservado)];
                }
                return [[]];
            }
            if (upper.startsWith('SELECT') && upper.includes('FROM MOVIMIENTOS_BANCARIOS')) {
                if (upper.includes('WHERE ID = ?')) {
                    const m = st.movimientos_bancarios.find(x => Number(x.id) === Number(params[0]));
                    return [m ? [m] : []];
                }
                if (upper.includes('WHERE ID IN')) {
                    const ids = new Set(params.map(Number));
                    return [st.movimientos_bancarios.filter(x => ids.has(Number(x.id)))];
                }
                return [[]];
            }
            if (upper.startsWith('INSERT INTO CHEQUES')) {
                const tempLlave = params[2];
                st.insertedTempLlaves.push(tempLlave);
                const id = ++st.seq.cheques;
                st.cheques.push({
                    id,
                    empresa_id: params[0],
                    cuenta_bancaria_id: params[1],
                    llave: tempLlave,
                    fecha: params[3],
                    cheque: params[4],
                    valor: params[5],
                    a_nombre: params[6],
                    concepto: params[7],
                    cheque_anulado: 0,
                    fue_noemitido: 0,
                    es_reservado: 0,
                    deleted_at: null
                });
                return [{ insertId: id, affectedRows: 1 }];
            }
            if (upper.includes('FROM TIPOS_REMESAS')) {
                return [st.tipos_remesas];
            }
            if (upper.startsWith('INSERT INTO CONCILIACION_IMPORTACIONES')) {
                return [{ insertId: 901, affectedRows: 1 }];
            }
            if (upper.startsWith('UPDATE CHEQUES SET FECHA_APLICADO =')) {
                const chqId = Number(params[2]);
                const row = st.cheques.find(c => Number(c.id) === chqId && !c.deleted_at && !c.fecha_aplicado);
                if (row) row.fecha_aplicado = params[0];
                return [{ affectedRows: row ? 1 : 0 }];
            }
            if (upper.startsWith('UPDATE CHEQUES SET LLAVE =')) {
                const id = Number(params[params.length - 1]);
                const row = st.cheques.find(c => c.id === id);
                if (row) row.llave = params[0];
                return [{ affectedRows: row ? 1 : 0 }];
            }
            if (upper.includes('FROM CHEQUERAS') || upper.includes('UPDATE CHEQUERAS')) {
                return [[]];
            }
            if (upper.startsWith('INSERT INTO BANCOS_AUDITORIA_DETALLE')) {
                return [{ insertId: ++st.seq.audit }];
            }
            if (upper.includes('BANCOS_IDEMPOTENCY_KEYS')) {
                return [[]];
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
                const st = state.current;
                const upper = String(sql).trim().toUpperCase();
                if (upper.startsWith('SELECT NUM_CHEQUE FROM SOLICITUD_CHQ_CONTADO')) {
                    const row = st.solicitud_chq_contado.find(s => s.llave === String(params[0]).trim() && s.id_empresa === String(params[2]).trim());
                    return [row ? [{ num_cheque: row.num_cheque }] : []];
                }
                if (upper.includes('SELECT TRIM(NUM_CHEQUE) AS NUM_CHEQUE')) {
                    return [st.solicitud_chq_contado.filter(s => s.id_empresa === params[0] && String(s.num_cheque || '').trim() !== '')];
                }
                if (upper.includes('FROM SOLICITUD_CHQ_CONTADO A')) {
                    return [st.solicitud_chq_contado.filter(s => s.id_empresa === params[0] && String(s.num_cheque || '').trim() === '')];
                }
                if (upper.startsWith('UPDATE SOLICITUD_CHQ_CONTADO')) {
                    if (st.simulateConcurrentContadoUpdate) {
                        return [{ affectedRows: 0 }];
                    }
                    const row = st.solicitud_chq_contado.find(s => s.llave === String(params[2]).trim() && s.id_empresa === String(params[4]).trim() && String(s.num_cheque || '').trim() === '');
                    if (!row) return [{ affectedRows: 0 }];
                    row.num_cheque = params[0];
                    row.llave_cheque = params[1];
                    return [{ affectedRows: 1 }];
                }
                return [[]];
            }
        });

        const app = express();
        app.use(express.json());
        app.use('/api/cheques', require('../routes/cheques'));
        app.use('/api/bancos/conciliacion', require('../routes/conciliacion'));
        app.use('/api/bancos', require('../routes/bancos'));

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

    it('rechaza con 409 PUT y DELETE sobre una pata de transferencia interna (P0 #4)', async () => {
        const putRes = await makeJsonReq(baseUrl, 'PUT', '/api/bancos/movimientos/50', {
            token: adminToken,
            body: {
                cuenta_bancaria_id: 1,
                fecha: '2026-11-10',
                monto: 300,
                tipo: 'CARGO',
                concepto: 'EDITAR PATA'
            }
        });
        assert.equal(putRes.status, 409);
        assert.equal(putRes.body.transfer_group_id, 'TFB000001');

        const delRes = await makeJsonReq(baseUrl, 'DELETE', '/api/bancos/movimientos/50', {
            token: adminToken,
            body: { motivo: 'Prueba' }
        });
        assert.equal(delRes.status, 409);
        assert.equal(delRes.body.transfer_group_id, 'TFB000001');
    });

    it('bloquea en crear-masivo-y-aplicar ítems conciliados en período cerrado, ya conciliados y en cruces activos, permitiendo tránsito legítimo (P0 #3)', async () => {
        // 1. Cheque #13 ya tiene fecha_aplicado 2026-10-20 (período cerrado hasta 2026-10-31) -> 423
        const closedRes = await makeJsonReq(baseUrl, 'POST', '/api/bancos/conciliacion/crear-masivo-y-aplicar', {
            token: adminToken,
            body: {
                cuenta_bancaria_id: 1,
                items: [],
                coincidencias_a_aplicar: [{ tipo: 'CK', id: 13, fecha_aplicado: '2026-11-15' }]
            }
        });
        assert.equal(closedRes.status, 423);

        // 2. Movimiento #51 ya tiene fecha_aplicado en período abierto -> 409
        const dupRes = await makeJsonReq(baseUrl, 'POST', '/api/bancos/conciliacion/crear-masivo-y-aplicar', {
            token: adminToken,
            body: {
                cuenta_bancaria_id: 1,
                items: [],
                coincidencias_a_aplicar: [{ tipo: 'MOV', id: 51, fecha_aplicado: '2026-11-15' }]
            }
        });
        assert.equal(dupRes.status, 409);

        // 3. Movimiento #52 pertenece a cruce agrupado activo #77 -> 409
        const cruceRes = await makeJsonReq(baseUrl, 'POST', '/api/bancos/conciliacion/crear-masivo-y-aplicar', {
            token: adminToken,
            body: {
                cuenta_bancaria_id: 1,
                items: [],
                coincidencias_a_aplicar: [{ tipo: 'MOV', id: 52, fecha_aplicado: '2026-11-15' }]
            }
        });
        assert.equal(cruceRes.status, 409);
        assert.equal(cruceRes.body.cruce_id, 77);

        // 4. Cheque #10 emitido en octubre (fecha=2026-10-15, fecha_aplicado=null) en tránsito se puede conciliar en noviembre (2026-11-15) -> 200
        const transitRes = await makeJsonReq(baseUrl, 'POST', '/api/bancos/conciliacion/crear-masivo-y-aplicar', {
            token: adminToken,
            body: {
                cuenta_bancaria_id: 1,
                items: [],
                coincidencias_a_aplicar: [{ tipo: 'CK', id: 10, fecha_aplicado: '2026-11-15' }]
            }
        });
        assert.equal(transitRes.status, 200);
        assert.equal(transitRes.body.conciliados, 1);
    });

    it('hace ROLLBACK real en /contado/generar ante carrera concurrente y usa tempLlave <= 20 chars + FOR UPDATE (P0 #1 y #5)', async () => {
        state.current.simulateConcurrentContadoUpdate = true;
        const beforeCount = state.current.cheques.length;

        const res = await makeJsonReq(baseUrl, 'POST', '/api/cheques/contado/generar', {
            token: adminToken,
            body: {
                llave: 'SOL-1',
                estacion_solicitud: 'E1',
                cuenta_bancaria_id: 1,
                cheque_num: '9001',
                fecha: '2026-11-10',
                valor: 75,
                a_nombre: 'PROVEEDOR UNO'
            }
        });

        assert.equal(res.status, 409);
        assert.equal(state.current.cheques.length, beforeCount, 'El cheque local debió revertirse por rollback');

        // Ahora permitir ejecución normal y verificar tempLlave <= 20 chars + FOR UPDATE
        state.current.simulateConcurrentContadoUpdate = false;
        const okRes = await makeJsonReq(baseUrl, 'POST', '/api/cheques/contado/generar', {
            token: adminToken,
            body: {
                llave: 'SOL-1',
                estacion_solicitud: 'E1',
                cuenta_bancaria_id: 1,
                cheque_num: '9001',
                fecha: '2026-11-10',
                valor: 75,
                a_nombre: 'PROVEEDOR UNO'
            }
        });
        assert.equal(okRes.status, 200);
        assert.equal(state.current.forUpdateSeenOnCuentas, true);
        assert.ok(state.current.insertedTempLlaves.length >= 1);
        for (const tl of state.current.insertedTempLlaves) {
            assert.ok(String(tl).length <= 20, `tempLlave excede VARCHAR(20): ${tl}`);
        }
    });

    it('empareja 1:1 en /contado/sincronizar-emitidos sin reutilizar cheque ni asignar reservados (P0 #5)', async () => {
        const res = await makeJsonReq(baseUrl, 'POST', '/api/cheques/contado/sincronizar-emitidos', {
            token: adminToken,
            body: { estacion: 'E1' }
        });
        assert.equal(res.status, 200);
        // Solo existe 1 cheque activo no reservado de $100 (id=10, #5001), así que solo sincroniza 1 de las 2 solicitudes de $100
        // y nunca sincroniza SOL-1 ($75) con el cheque reservado id=12 (#5003).
        assert.equal(res.body.syncedCount, 1);
        const linked = state.current.solicitud_chq_contado.filter(s => s.num_cheque);
        assert.equal(linked.length, 1);
        assert.equal(linked[0].num_cheque, '5001');
    });
});

describe('P0 Remediation — executiveFlashService y Contratos Frontend', () => {
    it('executiveFlashService delega saldos en getSaldosBancosData conservando sobregiros (P0 #8)', async () => {
        const telegramDataService = require('../services/telegramDataService');
        const origGetSaldos = telegramDataService.getSaldosBancosData;
        const origGetDb = dbModule.getDb;
        const origGetAccountingDb = dbModule.getAccountingDb;

        try {
            dbModule.getDb = () => ({ async query() { return [[]]; } });
            dbModule.getAccountingDb = async () => ({ async query() { return [[]]; } });
            telegramDataService.getSaldosBancosData = async () => ({
                total: -1250.4,
                cuentas: [
                    { banco: 'Banco Davivienda', cuenta: 'CDS (001)', saldo: -1250.4 }
                ]
            });

            // Re-require fresh para evitar cache si fuera necesario, aunque executiveFlashService desestructura en carga;
            // probemos limpiando require.cache para que tome el mock actual de getSaldosBancosData
            const flashPath = require.resolve('../services/executiveFlashService');
            delete require.cache[flashPath];
            const { getFlashEjecutivo } = require('../services/executiveFlashService');

            const flash = await getFlashEjecutivo();
            assert.equal(flash.kpi.liquidez_bancos_usd, -1250);
            assert.equal(flash.bancos.length, 1);
            assert.equal(flash.bancos[0].saldo, -1250);
        } finally {
            telegramDataService.getSaldosBancosData = origGetSaldos;
            dbModule.getDb = origGetDb;
            dbModule.getAccountingDb = origGetAccountingDb;
            const flashPath = require.resolve('../services/executiveFlashService');
            delete require.cache[flashPath];
        }
    });

    it('contratos Frontend P0 #5, #6 y #11 están correctamente corregidos', () => {
        const tfSrc = fs.readFileSync(path.resolve(__dirname, '../../frontend/src/pages/TransferenciasBancarias.jsx'), 'utf8');
        assert.match(tfSrc, /res\.data\?\.analisis/);
        assert.match(tfSrc, /ext\.monto_usd/);

        const ccSrc = fs.readFileSync(path.resolve(__dirname, '../../frontend/src/pages/ChequesContado.jsx'), 'utf8');
        assert.match(ccSrc, /handleEstacionChange/);
        assert.match(ccSrc, /setSolicitudes\(\[\]\)/);

        const tbSrc = fs.readFileSync(path.resolve(__dirname, '../../frontend/src/modules/check-designer/components/toolbox/Toolbox.jsx'), 'utf8');
        assert.match(tbSrc, /onAddField\(variable\.tipo,\s*10,\s*10,\s*variable\.etiqueta\)/);

        const udSrc = fs.readFileSync(path.resolve(__dirname, '../../frontend/src/modules/check-designer/hooks/useDesigner.js'), 'utf8');
        assert.match(udSrc, /Number\.isFinite\(x\)/);
        assert.match(udSrc, /Number\.isFinite\(y\)/);
    });
});

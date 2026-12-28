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

describe('Auditoría Exhaustiva Bancos y Tickets de Dania (ADM-0026 / ADM-0027 / ADM-0028)', () => {
    let origGetDb;
    let origWithTransaction;
    let origGetDbIfReady;
    let origGetExternalDb;
    let state;
    let server;
    let baseUrl;
    let adminToken;
    let daniaToken;
    let sinPermMontoToken;
    const uploadedFilesToClean = [];

    before(async () => {
        origGetDb = dbModule.getDb;
        origWithTransaction = dbModule.withTransaction;
        origGetDbIfReady = dbModule.getDbIfReady;
        origGetExternalDb = dbModule.getExternalDb;

        const createState = () => ({
            capturedQueries: [],
            emittedEvents: [],
            empresas: [
                { id: 1, codigo: '001', nombre: 'SIPE ESTACIONES' },
                { id: 2, codigo: '002', nombre: 'ANDELSA' }
            ],
            bancos: [
                { id: 1, empresa_id: 1, codigo: '01', descripcion: 'BANCO AGRICOLA' }
            ],
            cuentas_bancarias: [
                {
                    id: 536,
                    empresa_id: 1,
                    id_empresa: 1,
                    banco_id: 1,
                    cod_banco: '01',
                    banco_nombre: 'BANCO AGRICOLA',
                    numero: '00536001',
                    nombre: 'CUENTA SHELL CHALCHUAPA',
                    cod_cta: '110201',
                    activa: 1,
                    saldo_inicial: 1000,
                    fecha_saldo_inicial: '2026-10-01'
                },
                {
                    id: 570,
                    empresa_id: 2,
                    id_empresa: 2,
                    banco_id: 1,
                    cod_banco: '01',
                    banco_nombre: 'BANCO AGRICOLA',
                    numero: '00570001',
                    nombre: 'CUENTA ANDELSA',
                    cod_cta: '110202',
                    activa: 1,
                    saldo_inicial: 500,
                    fecha_saldo_inicial: '2026-10-01'
                }
            ],
            tipos_remesas: [
                { id: 10, empresa_id: 1, codigo: '01', descripcion: 'REMESA DIARIA' },
                { id: 11, empresa_id: 1, codigo: '02', descripcion: 'NOTA DE CARGO' },
                { id: 12, empresa_id: 1, codigo: '03', descripcion: 'NOTA DE ABONO' },
                { id: 13, empresa_id: 1, codigo: '04', descripcion: 'TRANSFERENCIA BANCARIA' },
                { id: 20, empresa_id: 2, codigo: '01', descripcion: 'REMESA DIARIA ANDELSA' },
                { id: 21, empresa_id: 2, codigo: '02', descripcion: 'NOTA DE CARGO ANDELSA' }
            ],
            conciliacion_periodos: [],
            conciliacion_reapertura_solicitudes: [],
            conciliacion_cruces: [],
            conciliacion_cruce_items: [],
            movimientos_bancarios_comprobantes: [
                {
                    id: 501,
                    movimiento_id: 70,
                    nombre_original: 'existente.png',
                    archivo_url: '/api/uploads/movimientos/existente_mock.png',
                    mime_type: 'image/png',
                    tamano_bytes: 120,
                    ancho: 1,
                    alto: 1,
                    nota: 'Preexistente',
                    ocr_json: null,
                    uploaded_by: 1,
                    uploaded_by_name: 'admin',
                    created_at: '2026-12-01 08:00:00'
                }
            ],
            conciliacion_auditoria: [
                {
                    id: 90,
                    cuenta_bancaria_id: 536,
                    entidad: 'movimientos_bancarios',
                    entidad_id: 1527659,
                    accion: 'EDITAR_MOVIMIENTO',
                    usuario_id: 6,
                    usuario_nombre: 'dania',
                    ip_address: '127.0.0.1',
                    metadata_json: '{corrupt-json-no-crash',
                    created_at: '2026-12-08 10:00:00'
                }
            ],
            movimientos_bancarios: [
                // Caso ADM-0027 / ADM-0028: ingresado erroneamente como 02 Nota de Cargo (cargo=119.95)
                {
                    id: 1527659,
                    empresa_id: 1,
                    id_empresa: 1,
                    cuenta_bancaria_id: 536,
                    tipo_remesa_id: 11,
                    cod_remesa: '02',
                    tipo: 'CARGO',
                    fecha: '2026-12-05',
                    fecha_aplicado: '2026-12-05',
                    documento: '551100',
                    concepto: 'REMESA SHELL CHALCHUAPA',
                    monto: 119.95,
                    cargo: 119.95,
                    abono: 0,
                    num_partida: 'P-100',
                    cod_cta: '110201',
                    es_contabilizado: 0,
                    transfer_group_id: null,
                    deleted_at: null,
                    version: 1,
                    comprobante_url: null
                },
                // Caso P0: monto = 0 pero abono = 250.00 (conciliado/pendiente con monto desincronizado)
                {
                    id: 70,
                    empresa_id: 1,
                    id_empresa: 1,
                    cuenta_bancaria_id: 536,
                    tipo_remesa_id: 10,
                    cod_remesa: '01',
                    tipo: 'ABONO',
                    fecha: '2026-12-06',
                    fecha_aplicado: null,
                    documento: '998877',
                    concepto: 'REMESA SIN MONTO COLUMN',
                    monto: 0,
                    cargo: 0,
                    abono: 250,
                    num_partida: null,
                    cod_cta: null,
                    es_contabilizado: 0,
                    transfer_group_id: null,
                    deleted_at: null,
                    version: 1,
                    comprobante_url: '/api/uploads/movimientos/existente_mock.png'
                },
                // Grupo transferencia interna con segunda pata perteneciente a cuenta 570
                {
                    id: 80,
                    empresa_id: 1,
                    id_empresa: 1,
                    cuenta_bancaria_id: 536,
                    tipo_remesa_id: 13,
                    cod_remesa: '04',
                    tipo: 'CARGO',
                    fecha: '2026-12-04',
                    fecha_aplicado: null,
                    documento: 'TFB000000000080',
                    concepto: 'TRASPASO SALIENTE',
                    monto: 500,
                    cargo: 500,
                    abono: 0,
                    num_partida: null,
                    cod_cta: null,
                    es_contabilizado: 0,
                    transfer_group_id: 'TFB000000000080',
                    deleted_at: null,
                    version: 1,
                    comprobante_url: null
                },
                {
                    id: 81,
                    empresa_id: 2,
                    id_empresa: 2,
                    cuenta_bancaria_id: 570,
                    tipo_remesa_id: 13,
                    cod_remesa: '04',
                    tipo: 'ABONO',
                    fecha: '2026-12-04',
                    fecha_aplicado: null,
                    documento: 'TFB000000000080',
                    concepto: 'TRASPASO ENTRANTE',
                    monto: 500,
                    cargo: 0,
                    abono: 500,
                    num_partida: null,
                    cod_cta: null,
                    es_contabilizado: 0,
                    transfer_group_id: 'TFB000000000080',
                    deleted_at: null,
                    version: 1,
                    comprobante_url: null
                }
            ],
            cheques: [
                {
                    id: 300,
                    empresa_id: 1,
                    cuenta_bancaria_id: 536,
                    cheque: '1001',
                    fecha: '2026-12-01',
                    fecha_aplicado: null,
                    a_nombre: 'PROVEEDOR A',
                    concepto: 'PAGO FACTURA 1',
                    valor: 150,
                    es_contabilizado: 0,
                    cheque_anulado: 0,
                    es_reservado: 0,
                    fue_noemitido: 0,
                    num_partida: null,
                    deleted_at: null,
                    version: 1
                },
                {
                    id: 301,
                    empresa_id: 1,
                    cuenta_bancaria_id: 536,
                    cheque: '1002',
                    fecha: '2026-12-02',
                    fecha_aplicado: null,
                    a_nombre: 'PROVEEDOR B',
                    concepto: 'PAGO FACTURA 2',
                    valor: 200,
                    es_contabilizado: 0,
                    cheque_anulado: 0,
                    es_reservado: 0,
                    fue_noemitido: 0,
                    num_partida: null,
                    deleted_at: null,
                    version: 1
                }
            ],
            check_format: [
                {
                    id: 1,
                    name: 'BAC Standard',
                    description: 'Formato carta',
                    banco_id: 1,
                    banco_nombre: 'BANCO AGRICOLA',
                    width: 152.4,
                    height: 69.85,
                    orientation: 'horizontal',
                    margin_top: 0,
                    margin_right: 0,
                    margin_bottom: 0,
                    margin_left: 0,
                    resolution: 96,
                    printer_name: null,
                    is_active: 1,
                    design_json: '{bad-json',
                    created_at: '2026-12-01',
                    updated_at: '2026-12-01'
                }
            ],
            nextId: 2000
        });

        state = { current: createState(), reset: () => { state.current = createState(); } };

        const queryHandler = async (sql, params = [], targetState = state.current) => {
            const raw = String(sql).trim();
            const upper = raw.toUpperCase();
            targetState.capturedQueries.push({ sql: raw, params });

            if (upper.includes('FROM EMPRESAS')) {
                const emp = targetState.empresas.find(e => Number(e.id) === Number(params[0]) || e.codigo === params[0]);
                return [emp ? [emp] : []];
            }
            if (upper.includes('FROM BANCOS_AUDITORIA_DETALLE')) {
                if (upper.includes('COUNT(*)')) {
                    return [[{ total: targetState.conciliacion_auditoria.length }]];
                }
                return [targetState.conciliacion_auditoria];
            }
            if (upper.includes('FROM BANCOS ') || upper.endsWith('FROM BANCOS')) {
                const b = params[0] ? targetState.bancos.filter(x => Number(x.id) === Number(params[0])) : targetState.bancos;
                return [b];
            }
            if (upper.includes('FROM CUENTAS_BANCARIAS')) {
                if (upper.includes('WHERE') && upper.includes('ID = ?') && !upper.includes('EMPRESA_ID = ?')) {
                    const c = targetState.cuentas_bancarias.find(x => Number(x.id) === Number(params[0]));
                    return [c ? [c] : []];
                }
                return [targetState.cuentas_bancarias];
            }
            if (upper.includes('FROM TIPOS_REMESAS')) {
                if (upper.includes('WHERE ID = ? AND EMPRESA_ID = ?')) {
                    const t = targetState.tipos_remesas.find(x => Number(x.id) === Number(params[0]) && Number(x.empresa_id) === Number(params[1]));
                    return [t ? [t] : []];
                }
                if (upper.includes('WHERE ID = ?')) {
                    const t = targetState.tipos_remesas.find(x => Number(x.id) === Number(params[0]));
                    return [t ? [t] : []];
                }
                if (upper.includes('WHERE EMPRESA_ID = ? AND CODIGO = ?')) {
                    const t = targetState.tipos_remesas.find(x => Number(x.empresa_id) === Number(params[0]) && String(x.codigo) === String(params[1]));
                    return [t ? [t] : []];
                }
                if (upper.includes('WHERE EMPRESA_ID = ?')) {
                    return [targetState.tipos_remesas.filter(x => Number(x.empresa_id) === Number(params[0]))];
                }
                return [targetState.tipos_remesas];
            }
            if (upper.includes('FROM CONCILIACION_PERIODOS')) {
                return [targetState.conciliacion_periodos.filter(p =>
                    (!params[0] || Number(p.cuenta_bancaria_id) === Number(params[0])) &&
                    (!upper.includes("ESTADO = 'CERRADO'") || p.estado === 'CERRADO')
                )];
            }
            if (upper.includes('FROM CONCILIACION_REAPERTURA_SOLICITUDES')) {
                return [[]];
            }
            if (upper.includes('FROM CONCILIACION_CRUCES')) {
                return [targetState.conciliacion_cruces];
            }
            if (upper.includes('FROM CONCILIACION_CRUCE_ITEMS')) {
                return [targetState.conciliacion_cruce_items];
            }
            if (upper.includes('FROM BANCOS_AUDITORIA_DETALLE')) {
                if (upper.includes('COUNT(*)')) {
                    return [[{ total: targetState.conciliacion_auditoria.length }]];
                }
                return [targetState.conciliacion_auditoria];
            }
            if (upper.includes('FROM MOVIMIENTOS_BANCARIOS_COMPROBANTES')) {
                if (upper.includes('WHERE MOVIMIENTO_ID = ?')) {
                    return [targetState.movimientos_bancarios_comprobantes.filter(c => Number(c.movimiento_id) === Number(params[0]))];
                }
                return [[]];
            }
            if (upper.startsWith('INSERT INTO MOVIMIENTOS_BANCARIOS_COMPROBANTES')) {
                const newId = ++targetState.nextId;
                targetState.movimientos_bancarios_comprobantes.push({
                    id: newId,
                    movimiento_id: Number(params[0]),
                    nombre_original: params[1],
                    archivo_url: params[2],
                    mime_type: params[3],
                    tamano_bytes: params[4],
                    ancho: params[5],
                    alto: params[6],
                    nota: params[7],
                    ocr_json: params[8],
                    uploaded_by: params[9],
                    uploaded_by_name: params[10],
                    created_at: '2026-12-08 12:00:00'
                });
                return [{ insertId: newId, affectedRows: 1 }];
            }
            if (upper.includes('FROM MOVIMIENTOS_BANCARIOS')) {
                if (upper.includes('SELECT COUNT(*) AS TOTAL')) {
                    return [[{ total: targetState.movimientos_bancarios.filter(m => !m.deleted_at).length }]];
                }
                if (upper.includes('WHERE') && upper.includes('ID = ?') && !upper.includes('TRANSFER_GROUP_ID')) {
                    const m = targetState.movimientos_bancarios.find(x => Number(x.id) === Number(params[0]));
                    if (!m) return [[]];
                    const tr = targetState.tipos_remesas.find(t => Number(t.id) === Number(m.tipo_remesa_id));
                    return [[{ ...m, tipo_remesa_codigo: tr?.codigo || m.cod_remesa, tipo_remesa_descripcion: tr?.descripcion || null }]];
                }
                if (upper.includes('SELECT DISTINCT') && upper.includes('TRANSFER_GROUP_ID')) {
                    return [[{ transfer_group_id: 'TFB000000000080', fecha: '2026-12-04', created_at: '2026-12-04' }]];
                }
                if (upper.includes('MB.TRANSFER_GROUP_ID IN')) {
                    return [targetState.movimientos_bancarios
                        .filter(m => m.transfer_group_id && !m.deleted_at)
                        .map(m => {
                            const c = targetState.cuentas_bancarias.find(cb => Number(cb.id) === Number(m.cuenta_bancaria_id));
                            const e = targetState.empresas.find(em => Number(em.id) === Number(c?.empresa_id));
                            return {
                                ...m,
                                cuenta_nombre: c?.nombre || '',
                                cuenta_numero: c?.numero || '',
                                banco_id: c?.banco_id || 1,
                                banco_nombre: c?.banco_nombre || 'BANCO AGRICOLA',
                                empresa_id: c?.empresa_id || m.empresa_id,
                                empresa_nombre: e?.nombre || '',
                                comprobante_url: m.comprobante_url
                            };
                        })];
                }
                if (upper.includes('FROM MOVIMIENTOS_BANCARIOS M') && upper.includes('CUENTA_BANCARIA_ID = ?')) {
                    const ctaId = Number(params[0]);
                    const isAppliedQuery = upper.includes('M.FECHA_APLICADO IS NOT NULL');
                    const isPendingQuery = upper.includes('M.FECHA_APLICADO IS NULL');
                    const rows = targetState.movimientos_bancarios
                        .filter(m => Number(m.cuenta_bancaria_id) === ctaId && !m.deleted_at)
                        .filter(m => (isAppliedQuery ? !!m.fecha_aplicado : isPendingQuery ? !m.fecha_aplicado : true))
                        .map(m => {
                            const tr = targetState.tipos_remesas.find(t => Number(t.id) === Number(m.tipo_remesa_id));
                            return {
                                ...m,
                                tipo_remesa_codigo: tr?.codigo || m.cod_remesa,
                                tipo_remesa_descripcion: tr?.descripcion || null
                            };
                        });
                    return [rows];
                }
                if (upper.includes('FROM MOVIMIENTOS_BANCARIOS M')) {
                    return [targetState.movimientos_bancarios.filter(m => !m.deleted_at)];
                }
                return [[]];
            }
            if (upper.includes('FROM CHEQUES')) {
                if (upper.includes('WHERE ID = ?')) {
                    const c = targetState.cheques.find(x => Number(x.id) === Number(params[0]));
                    return [c ? [c] : []];
                }
                if (upper.includes('WHERE CUENTA_BANCARIA_ID = ? AND CHEQUE = ?')) {
                    return [targetState.cheques.filter(x =>
                        Number(x.cuenta_bancaria_id) === Number(params[0]) &&
                        String(x.cheque) === String(params[1]) &&
                        !x.deleted_at &&
                        (!params[2] || Number(x.id) !== Number(params[2]))
                    )];
                }
                return [[]];
            }
            if (upper.startsWith('UPDATE CHEQUES SET')) {
                if (upper.includes('CONCEPTO = ?, CHEQUE = ?, FECHA = ?, VALOR = ?, NUM_PARTIDA = ?')) {
                    const c = targetState.cheques.find(x => Number(x.id) === Number(params[params.length - 1]));
                    if (c) {
                        c.concepto = params[0];
                        c.cheque = params[1];
                        c.fecha = params[2];
                        c.valor = params[3];
                        c.num_partida = params[4];
                        if (upper.includes('FECHA_APLICADO = ?')) {
                            c.fecha_aplicado = params[5];
                            c.conciliado_by = params[6];
                        } else if (upper.includes('FECHA_APLICADO = NULL')) {
                            c.fecha_aplicado = null;
                            c.conciliado_by = null;
                        }
                        c.version = (c.version || 1) + 1;
                    }
                    return [{ affectedRows: c ? 1 : 0 }];
                }
                return [{ affectedRows: 1 }];
            }
            if (upper.startsWith('UPDATE MOVIMIENTOS_BANCARIOS SET')) {
                if (upper.includes('COMPROBANTE_URL = ? WHERE ID = ?')) {
                    const m = targetState.movimientos_bancarios.find(x => Number(x.id) === Number(params[1]));
                    if (m) m.comprobante_url = params[0];
                    return [{ affectedRows: m ? 1 : 0 }];
                }
                if (upper.includes('CONCEPTO = ?, DOCUMENTO = ?, FECHA = ?, MONTO = ?, CARGO = ?, ABONO = ?, TIPO_REMESA_ID = ?')) {
                    const m = targetState.movimientos_bancarios.find(x => Number(x.id) === Number(params[params.length - 1]));
                    if (m) {
                        m.concepto = params[0];
                        m.documento = params[1];
                        m.fecha = params[2];
                        m.monto = params[3];
                        m.cargo = params[4];
                        m.abono = params[5];
                        m.tipo_remesa_id = params[6];
                        m.num_partida = params[7];
                        m.cod_cta = params[8];
                        m.fingerprint = params[9];
                        if (upper.includes('FECHA_APLICADO = ?')) {
                            m.fecha_aplicado = params[10];
                            m.conciliado_by = params[11];
                        } else if (upper.includes('FECHA_APLICADO = NULL')) {
                            m.fecha_aplicado = null;
                            m.conciliado_by = null;
                        }
                        m.version = (m.version || 1) + 1;
                    }
                    return [{ affectedRows: m ? 1 : 0 }];
                }
                if (upper.includes('EMPRESA_ID = ?')) {
                    const m = targetState.movimientos_bancarios.find(x => Number(x.id) === Number(params[params.length - 1]));
                    if (m) {
                        m.empresa_id = params[0];
                        m.cuenta_bancaria_id = params[1];
                        m.fecha = params[2];
                        m.fecha_aplicado = params[3];
                        m.documento = params[4];
                        m.concepto = params[5];
                        m.monto = params[6];
                        m.cargo = params[7];
                        m.abono = params[8];
                        m.tipo_remesa_id = params[9];
                        m.cod_cta = params[10];
                        m.num_partida = params[11];
                        m.conciliado_by = params[12];
                        m.version = (m.version || 1) + 1;
                    }
                    return [{ affectedRows: m ? 1 : 0 }];
                }
                return [{ affectedRows: 1 }];
            }
            if (upper.startsWith('INSERT INTO MOVIMIENTOS_BANCARIOS')) {
                const newId = ++targetState.nextId;
                targetState.movimientos_bancarios.push({
                    id: newId,
                    empresa_id: params[0],
                    cuenta_bancaria_id: params[1],
                    fecha: params[2],
                    fecha_aplicado: params[3],
                    documento: params[4],
                    concepto: params[5],
                    monto: params[6],
                    cargo: params[7],
                    abono: params[8],
                    tipo_remesa_id: params[9],
                    cod_remesa: params[10],
                    tipo: params[11],
                    num_partida: params[12],
                    cod_cta: params[13],
                    version: 1,
                    deleted_at: null
                });
                return [{ insertId: newId, affectedRows: 1 }];
            }
            if (upper.includes('FROM CHECK_FORMAT')) {
                if (upper.includes('WHERE CF.ID = ?') || upper.includes('WHERE ID = ?')) {
                    const cf = targetState.check_format.find(x => Number(x.id) === Number(params[0]));
                    return [cf ? [cf] : []];
                }
                return [targetState.check_format];
            }
            if (upper.includes('FROM VALIDACIONES_SALDO_BANCO')) {
                return [[]];
            }
            if (upper.startsWith('CALL SP_')) {
                return [[[]]];
            }
            return [[], { affectedRows: 1 }];
        };

        const mockDb = {
            query: (sql, params) => queryHandler(sql, params)
        };

        dbModule.getDb = () => mockDb;
        dbModule.getDbIfReady = () => null;
        dbModule.getExternalDb = async () => null;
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

        const app = express();
        app.use(express.json());
        app.use((req, _res, next) => {
            req.io = {
                emit(event, payload) {
                    state.current.emittedEvents.push({ event, payload });
                }
            };
            next();
        });

        app.use('/api/bancos/conciliacion', require('../routes/conciliacion'));
        app.use('/api/bancos', require('../routes/bancos'));
        app.use('/api/cheques', require('../routes/cheques'));
        app.use('/api/check-designer', require('../routes/checkDesigner'));
        app.use('/api', require('../routes/consultas'));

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
        daniaToken = jwt.sign(
            {
                id: 6,
                username: 'dania',
                nombre: 'Dania Climaco',
                status: 'active',
                role_id: 2,
                role_name: 'Asistente',
                permissions: ['/dashboard/bancos/conciliacion', 'edit_monto_conciliacion']
            },
            JWT_SECRET,
            { expiresIn: '10m' }
        );
        sinPermMontoToken = jwt.sign(
            {
                id: 9,
                username: 'auxiliar',
                status: 'active',
                role_id: 2,
                role_name: 'Auxiliar',
                permissions: ['/dashboard/bancos/conciliacion']
            },
            JWT_SECRET,
            { expiresIn: '10m' }
        );
    });

    after(async () => {
        dbModule.getDb = origGetDb;
        dbModule.withTransaction = origWithTransaction;
        dbModule.getDbIfReady = origGetDbIfReady;
        dbModule.getExternalDb = origGetExternalDb;
        for (const fp of uploadedFilesToClean) {
            try { if (fs.existsSync(fp)) fs.unlinkSync(fp); } catch (_) { /* ignore */ }
        }
        if (server) await new Promise(r => server.close(r));
    });

    beforeEach(() => {
        state.reset();
    });

    it('ADM-0027: GET /conciliacion/data devuelve tipo_remesa_id, tipo_remesa_descripcion y monto_display exacto', async () => {
        const res = await makeJsonReq(baseUrl, 'GET', '/api/bancos/conciliacion/data?cuenta_id=536', { token: daniaToken });
        assert.equal(res.status, 200);

        const appliedMov = res.body.movimientos_conciliados.find(x => Number(x.id) === 1527659);
        assert.ok(appliedMov, 'Debe incluir movimiento aplicado 1527659');
        assert.equal(appliedMov.tipo_remesa_id, 11);
        assert.equal(appliedMov.tipo_remesa_descripcion, 'NOTA DE CARGO');
        assert.equal(appliedMov.monto_display, 119.95);

        const pendingZeroMonto = res.body.pendientes.find(x => Number(x.id) === 70);
        assert.ok(pendingZeroMonto, 'Debe incluir movimiento pendiente 70');
        assert.equal(pendingZeroMonto.tipo_remesa_descripcion, 'REMESA DIARIA');
        assert.equal(pendingZeroMonto.monto_display, 250);
    });

    it('ADM-0028 + P0: PUT /conciliacion/movimiento/:id permite cambiar Nota de Cargo a Remesa Diaria (01/ABONO) y preserva abono cuando monto DB=0', async () => {
        // 1. P0 regression check: mov 70 tiene monto=0, abono=250. Editar solo concepto no debe destruir abono=250.
        const keepRes = await makeJsonReq(baseUrl, 'PUT', '/api/bancos/conciliacion/movimiento/70', {
            token: sinPermMontoToken,
            body: { origen_tipo: 'MOV', concepto: 'REMESA CORREGIDA CONCEPTO', version: 1 }
        });
        assert.equal(keepRes.status, 200);
        assert.equal(Number(state.current.movimientos_bancarios.find(m => m.id === 70).abono), 250);
        assert.equal(Number(state.current.movimientos_bancarios.find(m => m.id === 70).monto), 250);

        // 2. Usuario SIN edit_monto_conciliacion NO puede invertir sentido CARGO <-> ABONO
        const denyRes = await makeJsonReq(baseUrl, 'PUT', '/api/bancos/conciliacion/movimiento/1527659', {
            token: sinPermMontoToken,
            body: { origen_tipo: 'MOV', tipo_remesa_id: 10, cod_remesa: '01', tipo: 'ABONO', version: 1 }
        });
        assert.equal(denyRes.status, 403);

        // 3. Dania CON edit_monto_conciliacion convierte 1527659 (02 Nota Cargo) -> 01 Remesa Diaria (ABONO)
        const flipRes = await makeJsonReq(baseUrl, 'PUT', '/api/bancos/conciliacion/movimiento/1527659', {
            token: daniaToken,
            body: {
                origen_tipo: 'MOV',
                tipo_remesa_id: 10,
                cod_remesa: '01',
                tipo: 'ABONO',
                num_partida: 'P-100B',
                cod_cta: '110209',
                version: 1
            }
        });
        assert.equal(flipRes.status, 200);
        const updated = state.current.movimientos_bancarios.find(m => m.id === 1527659);
        assert.equal(updated.tipo_remesa_id, 10);
        assert.equal(Number(updated.abono), 119.95);
        assert.equal(Number(updated.cargo), 0);
        assert.equal(Number(updated.monto), 119.95);
        assert.equal(updated.num_partida, 'P-100B');
        assert.equal(updated.cod_cta, '110209');
        assert.ok(state.current.emittedEvents.some(e => e.event === 'movimientos_updated'));

        // 4. Validaciones negativas: empresa distinta, contradicción código vs sentido, transferencia bloqueada, cheque duplicado
        const mismatchEmp = await makeJsonReq(baseUrl, 'PUT', '/api/bancos/conciliacion/movimiento/1527659', {
            token: daniaToken,
            body: { origen_tipo: 'MOV', tipo_remesa_id: 20, version: updated.version }
        });
        assert.equal(mismatchEmp.status, 400);

        const contraRes = await makeJsonReq(baseUrl, 'PUT', '/api/bancos/conciliacion/movimiento/1527659', {
            token: daniaToken,
            body: { origen_tipo: 'MOV', tipo_remesa_id: 10, tipo: 'CARGO', version: updated.version }
        });
        assert.equal(contraRes.status, 400);

        const tfrLock = await makeJsonReq(baseUrl, 'PUT', '/api/bancos/conciliacion/movimiento/80', {
            token: daniaToken,
            body: { origen_tipo: 'MOV', tipo_remesa_id: 10, tipo: 'ABONO', version: 1 }
        });
        assert.equal(tfrLock.status, 409);

        const dupCk = await makeJsonReq(baseUrl, 'PUT', '/api/bancos/conciliacion/movimiento/300', {
            token: daniaToken,
            body: { origen_tipo: 'CK', documento: '1002', version: 1 }
        });
        assert.equal(dupCk.status, 409);
    });

    it('Conciliacion: POST /crear-y-aplicar valida empresa de tipo_remesa y GET /auditoria tolera metadata corrupta', async () => {
        const badTipo = await makeJsonReq(baseUrl, 'POST', '/api/bancos/conciliacion/crear-y-aplicar', {
            token: daniaToken,
            body: {
                cuenta_bancaria_id: 536,
                fecha: '2026-12-08',
                concepto: 'PRUEBA REMESA',
                monto: 100,
                tipo_remesa_id: 20 // pertenece a empresa 2, no a empresa 1
            }
        });
        assert.equal(badTipo.status, 400);

        const auditRes = await makeJsonReq(baseUrl, 'GET', '/api/bancos/conciliacion/auditoria?cuenta_id=536', {
            token: daniaToken
        });
        assert.equal(auditRes.status, 200);
        assert.equal(auditRes.body.items[0].metadata_json, '{corrupt-json-no-crash');
    });

    it('Bancos: DELETE 404, filtro SQL transferencias + split-leg, comprobantes completos y cruce inter-empresa', async () => {
        const delMissing = await makeJsonReq(baseUrl, 'DELETE', '/api/bancos/cuentas/99999', { token: adminToken });
        assert.equal(delMissing.status, 404);

        const badDate = await makeJsonReq(baseUrl, 'GET', '/api/bancos/movimientos?desde=2026-99-99', { token: adminToken });
        assert.equal(badDate.status, 400);

        const trfRes = await makeJsonReq(baseUrl, 'GET', '/api/bancos/transferencias?cuenta_id=536&empresa_id=1&limit=50', { token: adminToken });
        assert.equal(trfRes.status, 200);
        const existsSql = state.current.capturedQueries.find(q => q.sql.includes('TRANSFER_GROUP_ID') || q.sql.includes('EXISTS'));
        assert.ok(existsSql, 'Debe filtrar transferencias en SQL');
        assert.equal(trfRes.body.transferencias.length, 1);
        assert.equal(trfRes.body.transferencias[0].debito.cuenta_bancaria_id, 536);
        assert.equal(trfRes.body.transferencias[0].credito.cuenta_bancaria_id, 570);

        // Cambio inter-empresa en PUT /bancos/movimientos/:id remapea tipo_remesa_id 10 -> 20 (codigo '01')
        const moveRes = await makeJsonReq(baseUrl, 'PUT', '/api/bancos/movimientos/70', {
            token: adminToken,
            body: {
                cuenta_bancaria_id: 570,
                fecha: '2026-12-06',
                tipo_remesa_id: 10,
                documento: '998877',
                concepto: 'TRASLADO EMPRESA 2',
                monto: 250,
                tipo: 'ABONO',
                version: 1
            }
        });
        assert.equal(moveRes.status, 200);
        const moved = state.current.movimientos_bancarios.find(m => m.id === 70);
        assert.equal(moved.empresa_id, 2);
        assert.equal(moved.tipo_remesa_id, 20);

        // Adjuntar comprobante retorna lista completa (preexistente + nuevo)
        const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
        const uploadRes = await makeJsonReq(baseUrl, 'POST', '/api/bancos/movimientos/70/comprobantes', {
            token: adminToken,
            body: { comprobante: { data_url: tinyPng, nombre_original: 'nuevo_test.png' } }
        });
        assert.equal(uploadRes.status, 201);
        assert.equal(uploadRes.body.added_count, 1);
        assert.equal(uploadRes.body.total_count, 2);
        assert.equal(uploadRes.body.comprobantes.length, 2);
        for (const c of uploadRes.body.comprobantes) {
            if (c.archivo_url && c.archivo_url.includes('mov_70_')) {
                const fname = path.basename(String(c.archivo_url).split('?')[0]);
                uploadedFilesToClean.push(path.join(__dirname, '../uploads/movimientos', fname));
            }
        }
    });

    it('Cheques, CheckDesigner y Consultas: validaciones estrictas, 404 y corte en validaciones_saldo_banco', async () => {
        const badRange = await makeJsonReq(baseUrl, 'GET', '/api/cheques/rango?desde=20&hasta=10', { token: adminToken });
        assert.equal(badRange.status, 400);

        const badReportDate = await makeJsonReq(baseUrl, 'GET', '/api/cheques/reporte-fecha?fecha_inicio=invalida', { token: adminToken });
        assert.equal(badReportDate.status, 400);

        const anuladoConFecha = await makeJsonReq(baseUrl, 'POST', '/api/cheques', {
            token: adminToken,
            body: {
                cuenta_bancaria_id: 536,
                cheque: '9001',
                fecha: '2026-12-08',
                fecha_aplicado: '2026-12-08',
                cheque_anulado: true,
                valor: 0
            }
        });
        assert.equal(anuladoConFecha.status, 400);

        const missingFormat = await makeJsonReq(baseUrl, 'PUT', '/api/check-designer/formats/9999', {
            token: adminToken,
            body: { name: 'NoExiste' }
        });
        assert.equal(missingFormat.status, 404);

        const outOfRangeFormat = await makeJsonReq(baseUrl, 'POST', '/api/check-designer/formats', {
            token: adminToken,
            body: { name: 'Gigante', width: 9999, resolution: 5, design_json: {} }
        });
        assert.equal(outOfRangeFormat.status, 400);

        const corruptDesignGet = await makeJsonReq(baseUrl, 'GET', '/api/check-designer/formats/1', { token: adminToken });
        assert.equal(corruptDesignGet.status, 200);
        assert.deepEqual(corruptDesignGet.body.design_json, { campos: [] });

        const saldosRes = await makeJsonReq(baseUrl, 'GET', '/api/consultas/saldos-bancos?fecha_corte=2026-10-31', { token: adminToken });
        assert.equal(saldosRes.status, 200);
        const valQuery = state.current.capturedQueries.find(q => q.sql.toUpperCase().includes('VALIDACIONES_SALDO_BANCO'));
        assert.ok(valQuery, 'Debe consultar validaciones_saldo_banco');
        assert.ok(valQuery.sql.includes('COALESCE(fecha_corte, DATE(fecha_validacion)) <= ?'), 'Debe filtrar validaciones hasta fecha_corte');
        assert.ok(valQuery.params.includes('2026-10-31'));
    });

    it('Contratos estáticos: triggers MySQL en db.js y utilidades/componentes Frontend ADM-0026/27/28 + ReportPreviewModal', () => {
        const dbCode = fs.readFileSync(path.join(__dirname, '../db.js'), 'utf8');
        assert.ok(dbCode.includes('trg_mov_bancarios_sign_guard_ins'));
        assert.ok(dbCode.includes('trg_mov_bancarios_sign_guard_upd'));
        assert.ok(dbCode.includes('id = 1357368'));

        const utilsPath = path.join(__dirname, '../../frontend/src/utils/tipoRemesaUtils.js');
        assert.ok(fs.existsSync(utilsPath), 'Debe existir frontend/src/utils/tipoRemesaUtils.js');
        const utilsCode = fs.readFileSync(utilsPath, 'utf8');
        assert.ok(utilsCode.includes('getTipoRemesaDirection'));
        assert.ok(utilsCode.includes('getTipoRemesaBadgeMeta'));
        assert.ok(utilsCode.includes('buildCanonicalTipoRemesaOptions'));

        const concilCode = fs.readFileSync(path.join(__dirname, '../../frontend/src/pages/ConciliacionBancaria.jsx'), 'utf8');
        assert.ok(concilCode.includes('tipo_remesa_descripcion'));
        assert.ok(concilCode.includes('editTipoRemesaOptions'));
        assert.ok(concilCode.includes('edit_monto_conciliacion'));

        const movsCode = fs.readFileSync(path.join(__dirname, '../../frontend/src/pages/MovimientosBancarios.jsx'), 'utf8');
        assert.ok(movsCode.includes('buildCanonicalTipoRemesaOptions'));
        assert.ok(movsCode.includes('movimientos_updated'));

        const fmtMgrCode = fs.readFileSync(path.join(__dirname, '../../frontend/src/modules/check-designer/components/layout/FormatManager.jsx'), 'utf8');
        assert.ok(fmtMgrCode.includes('table-responsive'), 'FormatManager debe envolver la tabla en .table-responsive');
        assert.ok(fmtMgrCode.includes("minWidth: '720px'"), 'FormatManager debe fijar minWidth en la tabla');
        assert.ok(!/className="fade-in"[^>]*padding:\s*'2rem'/.test(fmtMgrCode), 'FormatManager raíz no debe usar padding 2rem inline');

        const designerViewCode = fs.readFileSync(path.join(__dirname, '../../frontend/src/modules/check-designer/components/layout/DesignerView.jsx'), 'utf8');
        assert.ok(designerViewCode.includes('ReportPreviewModal'));
        assert.ok(!designerViewCode.includes('window.print('));
    });

    it('ADM-0029: permite editar y limpiar fecha_aplicado en Conciliación (movimientos, cheques y transferencias) respetando período cerrado y cruce activo', async () => {
        // 1) Usuario sin permiso edit_monto_conciliacion SÍ puede editar fecha de conciliación en movimiento
        const movUpd = await makeJsonReq(baseUrl, 'PUT', '/api/bancos/conciliacion/movimiento/1527659', {
            token: sinPermMontoToken,
            body: {
                concepto: 'REMESA SHELL CHALCHUAPA',
                documento: '551100',
                fecha: '2026-12-05',
                fecha_aplicado: '2026-12-07',
                version: 1
            }
        });
        assert.equal(movUpd.status, 200);
        assert.equal(movUpd.body.fecha_aplicado, '2026-12-07');
        const updatedMov = state.current.movimientos_bancarios.find(m => m.id === 1527659);
        assert.equal(updatedMov.fecha_aplicado, '2026-12-07');
        assert.equal(updatedMov.conciliado_by, 9);

        // 2) Permite limpiar fecha_aplicado (null) para devolver movimiento a pendientes
        const movClear = await makeJsonReq(baseUrl, 'PUT', '/api/bancos/conciliacion/movimiento/1527659', {
            token: daniaToken,
            body: {
                concepto: 'REMESA SHELL CHALCHUAPA',
                fecha_aplicado: null,
                version: 2
            }
        });
        assert.equal(movClear.status, 200);
        assert.equal(movClear.body.fecha_aplicado, null);
        assert.equal(state.current.movimientos_bancarios.find(m => m.id === 1527659).fecha_aplicado, null);

        // 3) Permite editar y limpiar fecha_aplicado en cheque emitido (#300)
        const chkSet = await makeJsonReq(baseUrl, 'PUT', '/api/bancos/conciliacion/movimiento/300', {
            token: sinPermMontoToken,
            body: { origen_tipo: 'CK', fecha_aplicado: '2026-12-08', version: 1 }
        });
        assert.equal(chkSet.status, 200);
        assert.equal(state.current.cheques.find(c => c.id === 300).fecha_aplicado, '2026-12-08');

        const chkClear = await makeJsonReq(baseUrl, 'PUT', '/api/bancos/conciliacion/movimiento/300', {
            token: sinPermMontoToken,
            body: { origen_tipo: 'CK', fecha_aplicado: '', version: 2 }
        });
        assert.equal(chkClear.status, 200);
        assert.equal(state.current.cheques.find(c => c.id === 300).fecha_aplicado, null);

        // 4) Permite editar fecha_aplicado en pata de transferencia interna (cada cuenta concilia por separado)
        const trUpd = await makeJsonReq(baseUrl, 'PUT', '/api/bancos/conciliacion/movimiento/80', {
            token: daniaToken,
            body: { fecha_aplicado: '2026-12-06', version: 1 }
        });
        assert.equal(trUpd.status, 200);
        assert.equal(state.current.movimientos_bancarios.find(m => m.id === 80).fecha_aplicado, '2026-12-06');

        // 5) Rechaza fecha_aplicado inválida con 400
        const badDate = await makeJsonReq(baseUrl, 'PUT', '/api/bancos/conciliacion/movimiento/70', {
            token: daniaToken,
            body: { fecha_aplicado: '2026-02-31', version: 1 }
        });
        assert.equal(badDate.status, 400);

        // 6) Rechaza con 409 si pertenece a un cruce agrupado ACTIVO
        state.current.conciliacion_cruces.push({ id: 44, cuenta_bancaria_id: 536, estado: 'ACTIVO' });
        state.current.conciliacion_cruce_items.push({ id: 500, cruce_id: 44, origen_tipo: 'MOV', entidad_id: 70 });
        const blockedCruce = await makeJsonReq(baseUrl, 'PUT', '/api/bancos/conciliacion/movimiento/70', {
            token: daniaToken,
            body: { fecha_aplicado: '2026-12-08', version: 1 }
        });
        assert.equal(blockedCruce.status, 409);

        // 7) Rechaza con 423 si la fecha_aplicado cae en un período CERRADO
        state.current.conciliacion_periodos.push({ id: 12, cuenta_bancaria_id: 536, fecha_corte: '2026-11-30', estado: 'CERRADO' });
        const blockedPeriod = await makeJsonReq(baseUrl, 'PUT', '/api/bancos/conciliacion/movimiento/1527659', {
            token: daniaToken,
            body: { fecha_aplicado: '2026-11-25', version: 3 }
        });
        assert.equal(blockedPeriod.status, 423);

        // 8) Contrato UI Frontend ConciliacionBancaria.jsx (Fecha de Ingreso + Fecha de Conciliación / Aplicación + grid responsivo)
        const concilCode = fs.readFileSync(path.join(__dirname, '../../frontend/src/pages/ConciliacionBancaria.jsx'), 'utf8');
        assert.ok(concilCode.includes('Fecha de Ingreso:'), 'Modal debe etiquetar explícitamente Fecha de Ingreso');
        assert.ok(concilCode.includes('Fecha de Conciliación / Aplicación:'), 'Modal debe incluir Fecha de Conciliación / Aplicación');
        assert.ok(concilCode.includes('originalFechaAplicado'), 'handleSaveEdit debe rastrear cambios en fecha_aplicado');
        assert.doesNotMatch(concilCode, /gridTemplateColumns/, 'ConciliacionBancaria no debe usar gridTemplateColumns inline');
    });

    it('ADM-0042: detecta COINCIDENCIAS_MULTIPLES con candidatos ordenados, desambigua multi-pasada/doc en descripción y expone selector inline en UI', () => {
        const { parseAndMatchBankStatement } = require('../services/bankStatementParserService');

        const pendientesBase = [
            {
                id: 1725707,
                origen_tipo: 'MOV',
                documento: '0231966361',
                concepto: 'OTRAS REMESAS',
                monto: 60,
                cargo: 0,
                abono: 60,
                fecha: '2026-12-24'
            },
            {
                id: 1725649,
                origen_tipo: 'MOV',
                documento: '0231979020',
                concepto: 'CARROS A ESCALA',
                monto: 60,
                cargo: 0,
                abono: 60,
                fecha: '2026-12-23'
            },
            {
                id: 1725999,
                origen_tipo: 'CK',
                documento: '9521782',
                concepto: 'CHEQUE PROVEEDOR MISMO MONTO',
                monto: 60,
                cargo: 60,
                abono: 0,
                fecha: '2026-12-24'
            }
        ];

        // 1) Caso exacto reportado en ADM-0042: 1 fila extracto SERSAPROSA ($60) vs 2 remesas pendientes ($60)
        const resAdm42 = parseAndMatchBankStatement({
            rawData: '24/12/2026\t43332799\tREMESA CUENTA CORRIENTE SERSAPROSA\t60.00',
            bancoFormato: 'AUTO',
            pendientes: pendientesBase,
            conciliadosExistentes: []
        });
        assert.equal(resAdm42.transacciones.length, 1);
        const tx0 = resAdm42.transacciones[0];
        assert.equal(tx0.matchType, 'COINCIDENCIAS_MULTIPLES');
        assert.equal(tx0.match, null);
        assert.equal(tx0.auto_conciliable, false);
        assert.equal(tx0.candidatos_total, 2);
        assert.equal(tx0.candidatos_match.length, 2);
        // No incluye el cheque CARGO de $60.00 (respeta dirección ABONO)
        assert.deepEqual(tx0.candidatos_match.map(c => c.id), [1725707, 1725649]);
        assert.equal(tx0.candidatos_match[0].diff_dias, 0);
        assert.equal(tx0.candidatos_match[1].diff_dias, 1);
        assert.equal(resAdm42.resumen_extracto.coincidencias_multiples, 1);
        assert.equal(resAdm42.resumen_extracto.nuevos_sin_cruce, 0);

        // 2) Multi-pasada: si una fila posterior coincide exactamente por doc (#0231966361), la primera queda con match único (#0231979020)
        const resMultiPass = parseAndMatchBankStatement({
            rawData: [
                '24/12/2026\t43332799\tREMESA CUENTA CORRIENTE SERSAPROSA\t60.00',
                '24/12/2026\t0231966361\tREMESA OTRAS\t60.00'
            ].join('\n'),
            bancoFormato: 'AUTO',
            pendientes: pendientesBase,
            conciliadosExistentes: []
        });
        assert.equal(resMultiPass.transacciones[1].matchType, 'EXACTO_DOC_MONTO');
        assert.equal(resMultiPass.transacciones[1].match?.id, 1725707);
        assert.equal(resMultiPass.transacciones[0].matchType, 'EXACTO_FECHA_MONTO_UNICO');
        assert.equal(resMultiPass.transacciones[0].match?.id, 1725649);

        // 3) Dos filas de $60 sin doc coincidente reciben ambas el pool de candidatos sin auto-consumir erróneamente
        const resTwoBank = parseAndMatchBankStatement({
            rawData: [
                '24/12/2026\t43332799\tREMESA CUENTA CORRIENTE SERSAPROSA\t60.00',
                '25/12/2026\t43332800\tREMESA CUENTA CORRIENTE SERSAPROSA\t60.00'
            ].join('\n'),
            bancoFormato: 'AUTO',
            pendientes: pendientesBase,
            conciliadosExistentes: []
        });
        assert.equal(resTwoBank.transacciones[0].matchType, 'COINCIDENCIAS_MULTIPLES');
        assert.equal(resTwoBank.transacciones[1].matchType, 'COINCIDENCIAS_MULTIPLES');
        assert.equal(resTwoBank.transacciones[0].candidatos_match.length, 2);
        assert.equal(resTwoBank.transacciones[1].candidatos_match.length, 2);

        // 4) Desambiguación automática cuando el número de boleta aparece embebido en la descripción bancaria
        const resEmbeddedDoc = parseAndMatchBankStatement({
            rawData: '24/12/2026\t43332799\tREMESA SERSAPROSA BOLETA 0231979020\t60.00',
            bancoFormato: 'AUTO',
            pendientes: pendientesBase,
            conciliadosExistentes: []
        });
        assert.equal(resEmbeddedDoc.transacciones[0].matchType, 'EXACTO_DOC_MONTO');
        assert.equal(resEmbeddedDoc.transacciones[0].match?.id, 1725649);

        // 5) Movimiento legacy con monto=0 pero abono=60 y documento con espacio ('2302 88594' vs '230288594')
        const resLegacyDocSpace = parseAndMatchBankStatement({
            rawData: '24/12/2026\t230288594\tREMESA ESTACION\t60.00',
            bancoFormato: 'AUTO',
            pendientes: [
                {
                    id: 9901,
                    origen_tipo: 'MOV',
                    documento: '2302 88594',
                    concepto: 'REMESA TIENDA',
                    monto: 0,
                    cargo: 0,
                    abono: 60,
                    fecha: '2026-12-24'
                }
            ],
            conciliadosExistentes: []
        });
        assert.equal(resLegacyDocSpace.transacciones[0].matchType, 'EXACTO_DOC_MONTO');
        assert.equal(resLegacyDocSpace.transacciones[0].match?.id, 9901);
        assert.equal(resLegacyDocSpace.transacciones[0].match?.monto, 60);

        // 6) Contratos UI Frontend (ConciliacionBancaria.jsx + AssignMovementModal.jsx)
        const concilCode = fs.readFileSync(path.join(__dirname, '../../frontend/src/pages/ConciliacionBancaria.jsx'), 'utf8');
        const assignModalCode = fs.readFileSync(path.join(__dirname, '../../frontend/src/components/conciliacion/AssignMovementModal.jsx'), 'utf8');
        assert.ok(concilCode.includes('COINCIDENCIAS_MULTIPLES'), 'ConciliacionBancaria debe manejar COINCIDENCIAS_MULTIPLES');
        assert.ok(concilCode.includes('handleSelectCandidateMatch'), 'ConciliacionBancaria debe ofrecer selección inline de candidatos');
        assert.ok(concilCode.includes('matchesMontoQuery'), 'Búsqueda debe soportar montos formateados (ej. 60.00 y $60.00)');
        assert.ok(concilCode.includes('docMatchesAnyPending'), 'handleOpenAssignModal no debe ocultar pendientes con doc bancario sin coincidencia');
        assert.ok(concilCode.includes('compatiblePendientesCountForLink'), 'Debe pasar conteo real de pendientes compatibles al modal');
        assert.ok(assignModalCode.includes('compatiblePendingCount'), 'AssignMovementModal debe mostrar pendientes compatibles y botón para limpiar filtro');
    });

    it('ADM-0042 Blindaje Integral: ventana ±7d (fin de semana), competencia descendente, espacios con miles, PDF lookback, 1:1 HTTP 400 y cancelaciones', async () => {
        const {
            parseAndMatchBankStatement,
            extractBankStatementWithGemini
        } = require('../services/bankStatementParserService');

        // 1) Ventana de compensación ±7d: remesa viernes (19/12, +3d) + lunes (22/12, 0d) NO auto-concilia la del lunes; expone ambas
        const resWeekend = parseAndMatchBankStatement({
            rawData: '22/12/2026\t55001\tREMESA CUENTA CORRIENTE SERSAPROSA\t600.00',
            bancoFormato: 'AUTO',
            pendientes: [
                { id: 801, origen_tipo: 'MOV', documento: '11101', concepto: 'REMESA VIERNES', monto: 600, cargo: 0, abono: 600, fecha: '2026-12-19' },
                { id: 802, origen_tipo: 'MOV', documento: '11102', concepto: 'REMESA LUNES', monto: 600, cargo: 0, abono: 600, fecha: '2026-12-22' }
            ],
            conciliadosExistentes: []
        });
        assert.equal(resWeekend.transacciones[0].matchType, 'COINCIDENCIAS_MULTIPLES');
        assert.equal(resWeekend.transacciones[0].match, null);
        assert.deepEqual(resWeekend.transacciones[0].candidatos_match.map(c => c.id), [802, 801]);

        // 1b) Con >= 2 pendientes del mismo monto (aunque uno sea antiguo), NO auto-elige ninguno: exige selección manual
        const resOldVsFresh = parseAndMatchBankStatement({
            rawData: '24/12/2026\t55002\tREMESA SERSAPROSA\t600.00',
            bancoFormato: 'AUTO',
            pendientes: [
                { id: 803, origen_tipo: 'MOV', documento: '11103', concepto: 'REMESA SEPTIEMBRE', monto: 600, cargo: 0, abono: 600, fecha: '2026-09-01' },
                { id: 804, origen_tipo: 'MOV', documento: '11104', concepto: 'REMESA AYER', monto: 600, cargo: 0, abono: 600, fecha: '2026-12-23' }
            ],
            conciliadosExistentes: []
        });
        assert.equal(resOldVsFresh.transacciones[0].matchType, 'COINCIDENCIAS_MULTIPLES');
        assert.equal(resOldVsFresh.transacciones[0].match, null);
        assert.equal(resOldVsFresh.transacciones[0].auto_conciliable, false);
        assert.deepEqual(resOldVsFresh.transacciones[0].candidatos_match.map(c => c.id), [804, 803]);

        // 1d) Escenario real cuenta 529 (captura 28/12): #0231979020 ($60) ya conciliado el 24/12 + #0231966361 ($60) aún pendiente -> alerta y bloquea auto-conciliación
        const resSimilarConc = parseAndMatchBankStatement({
            rawData: '24/12/2026\t43332799\tREMESA CUENTA CORRIENTE SERSAPROSA\t60.00',
            bancoFormato: 'AUTO',
            pendientes: [
                { id: 1725707, origen_tipo: 'MOV', documento: '0231966361', concepto: 'OTRAS REMESAS', monto: 60, cargo: 0, abono: 60, fecha: '2026-12-24' }
            ],
            conciliadosExistentes: [
                { id: 1725649, origen_tipo: 'MOV', documento: '0231979020', concepto: 'CARROS A ESCALA', monto: 60, cargo: 0, abono: 60, fecha: '2026-12-23', fecha_aplicado: '2026-12-24' }
            ]
        });
        assert.equal(resSimilarConc.transacciones[0].matchType, 'SUGERIDO_MONTO_UNICO');
        assert.equal(resSimilarConc.transacciones[0].auto_conciliable, false);
        assert.equal(resSimilarConc.transacciones[0].match?.id, 1725707);
        assert.equal(resSimilarConc.transacciones[0].alerta_conciliado_similar?.id, 1725649);
        assert.equal(resSimilarConc.resumen_extracto.requieren_confirmacion, 1);

        // 1c) Pendiente fechado DESPUÉS del banco no se auto-concilia si existe uno más antiguo del mismo monto
        const resFutureGuard = parseAndMatchBankStatement({
            rawData: '22/12/2026\t55003\tREMESA SERSAPROSA\t600.00',
            bancoFormato: 'AUTO',
            pendientes: [
                { id: 805, origen_tipo: 'MOV', documento: '11105', concepto: 'REMESA ANTERIOR', monto: 600, cargo: 0, abono: 600, fecha: '2026-12-10' },
                { id: 806, origen_tipo: 'MOV', documento: '11106', concepto: 'REMESA POSTERIOR', monto: 600, cargo: 0, abono: 600, fecha: '2026-12-23' }
            ],
            conciliadosExistentes: []
        });
        assert.equal(resFutureGuard.transacciones[0].matchType, 'COINCIDENCIAS_MULTIPLES');
        assert.equal(resFutureGuard.transacciones[0].match, null);

        // 2) Competencia en extracto descendente: fila con fecha exacta (23/12) gana frente a fila lejana (25/12)
        const resDescOrder = parseAndMatchBankStatement({
            rawData: [
                '25/12/2026\t99002\tREMESA SERSAPROSA\t60.00',
                '23/12/2026\t99001\tREMESA SERSAPROSA\t60.00'
            ].join('\n'),
            bancoFormato: 'AUTO',
            pendientes: [
                { id: 810, origen_tipo: 'MOV', documento: '0231979020', concepto: 'CARROS A ESCALA', monto: 60, cargo: 0, abono: 60, fecha: '2026-12-23' }
            ],
            conciliadosExistentes: []
        });
        assert.equal(resDescOrder.transacciones[1].matchType, 'EXACTO_FECHA_MONTO_UNICO');
        assert.equal(resDescOrder.transacciones[1].match?.id, 810);
        assert.equal(resDescOrder.transacciones[0].matchType, 'NINGUNO');

        // 2b) Empate exacto de 2 filas del mismo día contra 1 pendiente baja a SUGERIDO_MONTO_UNICO (auto_conciliable = false)
        const resTie = parseAndMatchBankStatement({
            rawData: [
                '24/12/2026\t99010\tREMESA A\t60.00',
                '24/12/2026\t99011\tREMESA B\t60.00'
            ].join('\n'),
            bancoFormato: 'AUTO',
            pendientes: [
                { id: 811, origen_tipo: 'MOV', documento: '0231979020', concepto: 'CARROS A ESCALA', monto: 60, cargo: 0, abono: 60, fecha: '2026-12-23' }
            ],
            conciliadosExistentes: []
        });
        assert.equal(resTie.transacciones[0].matchType, 'SUGERIDO_MONTO_UNICO');
        assert.equal(resTie.transacciones[0].auto_conciliable, false);
        assert.equal(resTie.transacciones[1].matchType, 'NINGUNO');

        // 3) Pegado separado por múltiples espacios (sin tabs) incluyendo separador de miles en monto
        const resSpaces = parseAndMatchBankStatement({
            rawData: '24/12/2026      43332799       REMESA CUENTA CORRIENTE SERSAPROSA       1,250.00',
            bancoFormato: 'AUTO',
            pendientes: [
                { id: 820, origen_tipo: 'MOV', documento: '777001', concepto: 'REMESA DIA', monto: 1250, cargo: 0, abono: 1250, fecha: '2026-12-24' }
            ],
            conciliadosExistentes: []
        });
        assert.equal(resSpaces.transacciones.length, 1);
        assert.equal(resSpaces.transacciones[0].documento, '43332799');
        assert.equal(resSpaces.transacciones[0].monto, 1250);
        assert.equal(resSpaces.transacciones[0].matchType, 'EXACTO_FECHA_MONTO_UNICO');
        assert.equal(resSpaces.transacciones[0].match?.id, 820);

        // 4) Extracción PDF/Imagen expande lookback histórico sin re-llamar a Gemini y detecta YA_CONCILIADO
        const minimalPdfBase64 = Buffer.from('%PDF-1.4\n%%EOF\n', 'ascii').toString('base64');
        let geminiCalls = 0;
        let widerLookbackRequested = null;
        const pdfResult = await extractBankStatementWithGemini({
            data_url: `data:application/pdf;base64,${minimalPdfBase64}`,
            bancoFormato: 'PROMERICA',
            pendientes: [],
            conciliadosExistentes: [],
            loadWiderContextFn: async (days) => {
                widerLookbackRequested = days;
                return {
                    pendientes: [],
                    conciliadosExistentes: [
                        {
                            id: 901,
                            origen_tipo: 'MOV',
                            documento: 'OLD-777',
                            concepto: 'REMESA HISTORICA',
                            monto: 250,
                            cargo: 0,
                            abono: 250,
                            fecha: '2025-01-15',
                            fecha_aplicado: '2025-01-15'
                        }
                    ]
                };
            },
            generateWithGeminiFn: async () => {
                geminiCalls += 1;
                return {
                    modelUsed: 'mock-gemini',
                    text: JSON.stringify({
                        banco_detectado: 'PROMERICA',
                        moneda: 'USD',
                        transacciones: [
                            { fecha: '2025-01-15', documento: 'OLD-777', descripcion: 'REMESA HISTORICA', cargo: 0, abono: 250, monto: 250, tipo: 'ABONO' }
                        ]
                    })
                };
            }
        });
        assert.equal(geminiCalls, 1, 'No debe volver a llamar a Gemini al expandir lookback');
        assert.ok(widerLookbackRequested > 180, 'Debe solicitar lookback ampliado para extractos históricos');
        assert.equal(pdfResult.transacciones[0].matchType, 'YA_CONCILIADO');
        assert.equal(pdfResult.transacciones[0].es_duplicado_probable, true);

        // 5) Backend HTTP 400 rechaza documentos repetidos (1-a-1 estricto) en /aplicar y /crear-masivo-y-aplicar
        const dupAplicar = await makeJsonReq(baseUrl, 'POST', '/api/bancos/conciliacion/aplicar', {
            token: daniaToken,
            body: {
                cuenta_bancaria_id: 536,
                fecha_aplicado: '2026-12-24',
                items: [
                    { id: 1527659, origen_tipo: 'MOV', fecha_aplicado: '2026-12-24' },
                    { id: 1527659, origen_tipo: 'MOV', fecha_aplicado: '2026-12-25' }
                ]
            }
        });
        assert.equal(dupAplicar.status, 400);
        assert.match(dupAplicar.body.message, /repetido|1-a-1/i);

        const dupMasivo = await makeJsonReq(baseUrl, 'POST', '/api/bancos/conciliacion/crear-masivo-y-aplicar', {
            token: daniaToken,
            body: {
                cuenta_bancaria_id: 536,
                fecha_aplicado_general: '2026-12-24',
                coincidencias_a_aplicar: [
                    { id: 1527659, origen_tipo: 'MOV', fecha_aplicado: '2026-12-24' },
                    { id: 1527659, origen_tipo: 'MOV', fecha_aplicado: '2026-12-25' }
                ],
                items: []
            }
        });
        assert.equal(dupMasivo.status, 400);
        assert.ok(Array.isArray(dupMasivo.body.errors) && dupMasivo.body.errors.some(e => /repetido|1-a-1/i.test(e)));

        // 5b) NINGUNO con conciliado similar (0 pendientes $60, #0231979020 ya conciliado el 24/12) -> alerta posible duplicado y cuentan en requieren_confirmacion
        const resNoneWithSimilar = parseAndMatchBankStatement({
            rawData: '24/12/2026\t43332799\tREMESA CUENTA CORRIENTE SERSAPROSA\t60.00',
            bancoFormato: 'AUTO',
            pendientes: [],
            conciliadosExistentes: [
                { id: 1725649, origen_tipo: 'MOV', documento: '0231979020', concepto: 'CARROS A ESCALA', monto: 60, cargo: 0, abono: 60, fecha: '2026-12-23', fecha_aplicado: '2026-12-24' }
            ]
        });
        assert.equal(resNoneWithSimilar.transacciones[0].matchType, 'NINGUNO');
        assert.equal(resNoneWithSimilar.transacciones[0].alerta_conciliado_similar?.id, 1725649);
        assert.equal(resNoneWithSimilar.resumen_extracto.requieren_confirmacion, 1);

        // 5c) COINCIDENCIAS_MULTIPLES + conciliado similar en misma fecha
        const resMultiWithSimilar = parseAndMatchBankStatement({
            rawData: '24/12/2026\t43332799\tREMESA CUENTA CORRIENTE SERSAPROSA\t60.00',
            bancoFormato: 'AUTO',
            pendientes: [
                { id: 1725707, origen_tipo: 'MOV', documento: '0231966361', concepto: 'OTRAS REMESAS', monto: 60, cargo: 0, abono: 60, fecha: '2026-12-24' },
                { id: 1725800, origen_tipo: 'MOV', documento: '0231966362', concepto: 'OTRAS REMESAS 2', monto: 60, cargo: 0, abono: 60, fecha: '2026-12-23' }
            ],
            conciliadosExistentes: [
                { id: 1725649, origen_tipo: 'MOV', documento: '0231979020', concepto: 'CARROS A ESCALA', monto: 60, cargo: 0, abono: 60, fecha: '2026-12-23', fecha_aplicado: '2026-12-24' }
            ]
        });
        assert.equal(resMultiWithSimilar.transacciones[0].matchType, 'COINCIDENCIAS_MULTIPLES');
        assert.equal(resMultiWithSimilar.transacciones[0].alerta_conciliado_similar?.id, 1725649);
        assert.equal(resMultiWithSimilar.resumen_extracto.requieren_confirmacion, 1);

        // 5d) Consumo 1:1 en usedConciliatedKeys: conciliado consumido por fila YA_CONCILIADO NO dispara alerta falsa en 2da fila sin doc
        const resOneToOneConsumed = parseAndMatchBankStatement({
            rawData: [
                '20/11/2026\t\tCOMISION SIN DOC 1\t-10.00',
                '20/11/2026\t\tCOMISION SIN DOC 2\t-10.00'
            ].join('\n'),
            bancoFormato: 'AUTO',
            pendientes: [],
            conciliadosExistentes: [
                { id: 601, origen_tipo: 'MOV', documento: '', concepto: 'COMISION YA CONCILIADA', monto: 10, cargo: 10, abono: 0, fecha: '2026-11-18', fecha_aplicado: '2026-11-20' }
            ]
        });
        assert.equal(resOneToOneConsumed.transacciones[0].matchType, 'YA_CONCILIADO');
        assert.equal(resOneToOneConsumed.transacciones[1].matchType, 'NINGUNO');
        assert.equal(resOneToOneConsumed.transacciones[1].alerta_conciliado_similar, null);

        // 6) Contratos frontend: linkablePendientes excluye post-corte/conciliados, helper unificado y confirmaciones
        const concilCode = fs.readFileSync(path.join(__dirname, '../../frontend/src/pages/ConciliacionBancaria.jsx'), 'utf8');
        const assignModalCode = fs.readFileSync(path.join(__dirname, '../../frontend/src/components/conciliacion/AssignMovementModal.jsx'), 'utf8');
        const apiCode = fs.readFileSync(path.join(__dirname, '../../frontend/src/services/api.js'), 'utf8');
        const diagCode = fs.readFileSync(path.join(__dirname, '../../frontend/src/utils/ticketDiagnostics.js'), 'utf8');
        assert.ok(concilCode.includes('linkablePendientes'), 'Debe unificar pendientes vinculables excluyendo post-corte');
        assert.ok(concilCode.includes('blockedKeys'), 'linkablePendientes debe excluir candidatos ya conciliados en sesión o en libros');
        assert.ok(concilCode.includes('isRowPendingConfirmation'), 'Debe unificar conteo y renderizado de filas pendientes de confirmar');
        assert.ok(concilCode.includes('PENDIENTE DE CONFIRMAR (Posible duplicado)'), 'Debe alertar filas NINGUNO con posible duplicado conciliado');
        assert.ok(concilCode.includes('PENDIENTE DE CONFIRMAR'), 'Debe mostrar badge inequívoco PENDIENTE DE CONFIRMAR');
        assert.ok(concilCode.includes('pendiente(s) de confirmar'), 'Debe mostrar banner superior de acción requerida');
        assert.ok(concilCode.includes('alerta_conciliado_similar'), 'Debe mostrar alerta cuando ya existe otro conciliado similar');
        assert.ok(concilCode.includes('Confirmas que la transacción correcta a conciliar'), 'handleConciliarSingleMatch debe pedir confirmación para sugerencias o alertas');
        assert.ok(concilCode.includes('remainingPending'), 'Debe mantener el modal abierto cuando quedan filas pendientes de confirmar');
        assert.ok(assignModalCode.includes('alerta_conciliado_similar'), 'AssignMovementModal debe mostrar alerta de conciliado similar');
        assert.doesNotMatch(concilCode, /gridTemplateColumns/, 'ConciliacionBancaria no debe usar gridTemplateColumns inline');
        assert.ok(apiCode.includes('ERR_CANCELED') && apiCode.includes('axios.isCancel'), 'api.js debe ignorar cancelaciones de AbortController');
        assert.ok(diagCode.includes('ERR_CANCELED') && !diagCode.includes('l.status || 500'), 'ticketDiagnostics.js no debe convertir status 0/cancelado en HTTP 500');
    });
});

process.env.NODE_ENV = 'test';
const { describe, it } = require('node:test');
const assert = require('node:assert');

const {
    validateVoucherInSipeAdmin,
    validateReceiveBankPreconditions,
    syncOrderTransferToSipeAdmin,
    syncOrderChequesToSipeAdmin
} = require('../services/consultaPedidosBankSyncService');
const { computeMovementFingerprint } = require('../services/bancosIntegrityService');

function createMockBankDb(initialState = {}) {
    const state = {
        cuentas: initialState.cuentas || [
            { id: 562, empresa_id: 50, numero: '10000060002375', cod_cta: '1101', activa: 1 },
            { id: 529, empresa_id: 54, numero: '10000033001897', cod_cta: '1102', activa: 1 }
        ],
        tipos_remesas: initialState.tipos_remesas || [
            { id: 146, empresa_id: 50, codigo: '02' },
            { id: 165, empresa_id: 50, codigo: 'NC' },
            { id: 152, empresa_id: 54, codigo: '02' }
        ],
        conciliacion_periodos: initialState.conciliacion_periodos || [],
        movimientos_bancarios: initialState.movimientos_bancarios || [],
        cheques: initialState.cheques || [],
        links: initialState.links || [],
        audits: []
    };
    let nextMovId = 1000;
    let nextChequeId = 2000;
    let nextLinkId = 3000;

    const query = async (sql, params = []) => {
        const s = String(sql).replace(/\s+/g, ' ').trim();

        if (s.startsWith('CREATE TABLE IF NOT EXISTS consulta_pedidos_bank_links')) {
            return [[]];
        }

        // cuentas_bancarias lookup
        if (s.includes('FROM cuentas_bancarias WHERE numero = ?')) {
            const match = state.cuentas.filter((c) => c.numero === params[0]);
            return [match];
        }
        if (s.includes('FROM cuentas_bancarias WHERE REPLACE(numero')) {
            const match = state.cuentas.filter((c) => c.numero.replace(/\s+/g, '') === params[0]);
            return [match];
        }
        if (s.includes('FROM cuentas_bancarias WHERE numero LIKE ?')) {
            const suffix = String(params[0] || '').replace(/^%/, '');
            const match = state.cuentas.filter((c) => c.numero.endsWith(suffix));
            return [match];
        }

        // tipos_remesas lookup
        if (s.includes('FROM tipos_remesas WHERE empresa_id = ?')) {
            const match = state.tipos_remesas.filter(
                (t) => Number(t.empresa_id) === Number(params[0]) && t.codigo.toUpperCase() === String(params[1]).toUpperCase()
            );
            return [match];
        }

        // conciliacion_periodos closed period check
        if (s.includes('FROM conciliacion_periodos')) {
            const match = state.conciliacion_periodos
                .filter((p) => Number(p.cuenta_bancaria_id) === Number(params[0]) && p.estado === 'CERRADO')
                .sort((a, b) => String(b.fecha_corte).localeCompare(String(a.fecha_corte)));
            return [match.slice(0, 1)];
        }

        // consulta_pedidos_bank_links
        if (s.includes('FROM consulta_pedidos_bank_links WHERE pedido_id = ? AND target_table = \'movimientos_bancarios\'')) {
            return [state.links.filter((l) => l.pedido_id === String(params[0]) && l.target_table === 'movimientos_bancarios')];
        }
        if (s.includes('FROM consulta_pedidos_bank_links WHERE pedido_id = ? AND target_table = \'cheques\'')) {
            return [state.links.filter((l) => l.pedido_id === String(params[0]) && l.target_table === 'cheques')];
        }
        if (s.includes('FROM consulta_pedidos_bank_links WHERE pedido_id = ?')) {
            return [state.links.filter((l) => l.pedido_id === String(params[0]))];
        }
        if (s.includes('FROM consulta_pedidos_bank_links WHERE target_table = \'movimientos_bancarios\' AND target_id = ? AND pedido_id != ?')) {
            return [state.links.filter(
                (l) => l.target_table === 'movimientos_bancarios' && Number(l.target_id) === Number(params[0]) && l.pedido_id !== String(params[1])
            )];
        }
        if (s.startsWith('INSERT INTO consulta_pedidos_bank_links')) {
            const [pedidoId, sourceType, targetTable, targetId, cuentaBancariaId, documento, rrsLlave] = params;
            const existing = state.links.find(
                (l) => l.pedido_id === String(pedidoId) && l.target_table === targetTable && Number(l.target_id) === Number(targetId)
            );
            if (existing) {
                existing.source_type = sourceType;
                existing.cuenta_bancaria_id = cuentaBancariaId;
                existing.documento = documento;
                if (rrsLlave) existing.rrs_llave = rrsLlave;
            } else {
                state.links.push({
                    id: ++nextLinkId,
                    pedido_id: String(pedidoId),
                    source_type: sourceType,
                    target_table: targetTable,
                    target_id: Number(targetId),
                    cuenta_bancaria_id: Number(cuentaBancariaId),
                    documento,
                    rrs_llave: rrsLlave
                });
            }
            return [{ insertId: nextLinkId }];
        }
        if (s.startsWith('DELETE FROM consulta_pedidos_bank_links WHERE pedido_id = ? AND target_table = \'movimientos_bancarios\' AND target_id != ?')) {
            state.links = state.links.filter(
                (l) => !(l.pedido_id === String(params[0]) && l.target_table === 'movimientos_bancarios' && Number(l.target_id) !== Number(params[1]))
            );
            return [{ affectedRows: 1 }];
        }
        if (s.startsWith('DELETE FROM consulta_pedidos_bank_links WHERE pedido_id = ? AND target_table = \'cheques\' AND target_id NOT IN')) {
            const keepSet = new Set(params.slice(1).map(Number));
            state.links = state.links.filter(
                (l) => !(l.pedido_id === String(params[0]) && l.target_table === 'cheques' && !keepSet.has(Number(l.target_id)))
            );
            return [{ affectedRows: 1 }];
        }
        if (s.startsWith('DELETE FROM consulta_pedidos_bank_links WHERE pedido_id = ? AND target_table = \'cheques\'')) {
            state.links = state.links.filter((l) => !(l.pedido_id === String(params[0]) && l.target_table === 'cheques'));
            return [{ affectedRows: 1 }];
        }
        if (s.startsWith('DELETE FROM consulta_pedidos_bank_links WHERE id = ?')) {
            state.links = state.links.filter((l) => Number(l.id) !== Number(params[0]));
            return [{ affectedRows: 1 }];
        }

        // movimientos_bancarios
        if (s.includes('FROM movimientos_bancarios WHERE id IN')) {
            const idSet = new Set(params.map(Number));
            return [state.movimientos_bancarios.filter((m) => idSet.has(Number(m.id)) && !m.deleted_at)];
        }
        if (s.includes('FROM movimientos_bancarios WHERE id = ? AND deleted_at IS NULL')) {
            return [state.movimientos_bancarios.filter((m) => Number(m.id) === Number(params[0]) && !m.deleted_at)];
        }
        if (s.includes('FROM movimientos_bancarios WHERE fingerprint = ? AND deleted_at IS NULL')) {
            return [state.movimientos_bancarios.filter((m) => m.fingerprint === params[0] && !m.deleted_at)];
        }
        if (s.includes('FROM movimientos_bancarios WHERE cuenta_bancaria_id = ? AND TRIM(documento) = ? AND fecha = ? AND ABS(cargo - ?) < 0.01')) {
            return [state.movimientos_bancarios.filter(
                (m) => !m.deleted_at && Number(m.cuenta_bancaria_id) === Number(params[0]) && String(m.documento || '').trim() === params[1]
                    && m.fecha === params[2] && Math.abs(Number(m.cargo || 0) - Number(params[3])) < 0.01
            )];
        }
        if (s.includes('FROM movimientos_bancarios WHERE cuenta_bancaria_id = ? AND TRIM(documento) = ? AND deleted_at IS NULL')) {
            return [state.movimientos_bancarios.filter(
                (m) => !m.deleted_at && Number(m.cuenta_bancaria_id) === Number(params[0]) && String(m.documento || '').trim() === params[1]
            )];
        }
        if (s.startsWith('INSERT INTO movimientos_bancarios')) {
            const [empresa_id, cuenta_bancaria_id, fecha, fecha_aplicado, documento, concepto, monto, cargo, tipo_remesa_id, fingerprint, created_by] = params;
            const id = ++nextMovId;
            state.movimientos_bancarios.push({
                id,
                empresa_id,
                cuenta_bancaria_id,
                fecha,
                fecha_aplicado,
                documento,
                concepto,
                monto,
                cargo,
                abono: 0,
                tipo_remesa_id,
                fingerprint,
                num_partida: null,
                es_contabilizado: 0,
                created_by,
                deleted_at: null
            });
            return [{ insertId: id }];
        }
        if (s.startsWith('UPDATE movimientos_bancarios SET deleted_at = NOW()')) {
            const mov = state.movimientos_bancarios.find((m) => Number(m.id) === Number(params[1]) && !m.deleted_at);
            if (mov) mov.deleted_at = '2026-12-24 12:00:00';
            return [{ affectedRows: mov ? 1 : 0 }];
        }
        if (s.startsWith('UPDATE movimientos_bancarios SET empresa_id = ?')) {
            const mov = state.movimientos_bancarios.find((m) => Number(m.id) === Number(params[11]) && !m.deleted_at);
            if (mov) {
                mov.empresa_id = params[0];
                mov.cuenta_bancaria_id = params[1];
                mov.fecha = params[2];
                mov.fecha_aplicado = params[3];
                mov.documento = params[4];
                mov.concepto = params[5];
                mov.monto = params[6];
                mov.cargo = params[7];
                mov.abono = 0;
                mov.tipo_remesa_id = params[8];
                mov.fingerprint = params[9];
            }
            return [{ affectedRows: mov ? 1 : 0 }];
        }

        // cheques
        if (s.includes('FROM cheques WHERE id IN')) {
            const idSet = new Set(params.map(Number));
            return [state.cheques.filter((c) => idSet.has(Number(c.id)) && !c.deleted_at)];
        }
        if (s.includes('FROM cheques WHERE cuenta_bancaria_id = ? AND TRIM(cheque) = ? AND llave = ? AND deleted_at IS NULL')) {
            return [state.cheques.filter(
                (c) => !c.deleted_at && Number(c.cuenta_bancaria_id) === Number(params[0])
                    && String(c.cheque).trim() === params[1] && c.llave === params[2]
            )];
        }
        if (s.includes('FROM cheques WHERE cuenta_bancaria_id = ? AND TRIM(cheque) = ? AND deleted_at IS NULL')) {
            return [state.cheques.filter(
                (c) => !c.deleted_at && Number(c.cuenta_bancaria_id) === Number(params[0]) && String(c.cheque).trim() === params[1]
            )];
        }
        if (s.startsWith('INSERT INTO cheques')) {
            const [empresa_id, cuenta_bancaria_id, llave, fecha, cheque, valor, a_nombre, concepto, es_pago_contado, created_by] = params;
            const id = ++nextChequeId;
            state.cheques.push({
                id,
                empresa_id,
                cuenta_bancaria_id,
                llave,
                fecha,
                cheque_anulado: 0,
                cheque,
                valor,
                a_nombre,
                fecha_aplicado: null,
                concepto,
                es_reservado: 0,
                es_contabilizado: 0,
                es_pago_contado,
                fue_noemitido: 0,
                num_partida: null,
                created_by,
                deleted_at: null
            });
            return [{ insertId: id }];
        }
        if (s.startsWith('UPDATE cheques SET llave = ? WHERE id = ?')) {
            const chq = state.cheques.find((c) => Number(c.id) === Number(params[1]));
            if (chq) chq.llave = params[0];
            return [{ affectedRows: chq ? 1 : 0 }];
        }
        if (s.startsWith('UPDATE cheques SET es_reservado = 1')) {
            const chq = state.cheques.find((c) => Number(c.id) === Number(params[1]) && !c.deleted_at && !c.es_contabilizado);
            if (chq) {
                chq.es_reservado = 1;
                chq.fue_noemitido = 0;
                chq.concepto = '***** CHEQUE NO EMITIDO *****';
                chq.valor = 0;
                chq.fecha = null;
            }
            return [{ affectedRows: chq ? 1 : 0 }];
        }
        if (s.startsWith('UPDATE cheques SET es_reservado = 0')) {
            const chq = state.cheques.find((c) => Number(c.id) === Number(params[5]) && !c.deleted_at);
            if (chq) {
                chq.es_reservado = 0;
                chq.fue_noemitido = 0;
                chq.concepto = params[0];
                chq.valor = params[1];
                chq.fecha = params[2];
                chq.a_nombre = params[3];
            }
            return [{ affectedRows: chq ? 1 : 0 }];
        }

        // bancos_auditoria_detalle
        if (s.startsWith('INSERT INTO bancos_auditoria_detalle')) {
            state.audits.push({
                cuenta_bancaria_id: params[0],
                entidad: params[1],
                entidad_id: params[2],
                accion: params[3]
            });
            return [{ insertId: state.audits.length }];
        }

        throw new Error(`Unexpected SQL in mock DB: ${s}`);
    };

    const db = { query };
    const withTransaction = async (fn) => fn(db);
    return { db, withTransaction, state };
}

describe('Consulta de Pedidos -> Sincronización Dual db_sipe_admin', () => {
    it('valida cheques existentes y rechaza cheques anulados en db_sipe_admin', async () => {
        const { db } = createMockBankDb({
            cheques: [
                { id: 10, cuenta_bancaria_id: 529, llave: 'CHQ0001', cheque: '4165599', valor: 0, concepto: '***** CHEQUE NO EMITIDO *****', a_nombre: 'PUMA', es_reservado: 1, fue_noemitido: 1, cheque_anulado: 0, es_contabilizado: 0, deleted_at: null },
                { id: 11, cuenta_bancaria_id: 529, llave: 'CHQ0002', cheque: '4165600', valor: 0, concepto: 'ANULADO', a_nombre: '', es_reservado: 0, fue_noemitido: 0, cheque_anulado: 1, es_contabilizado: 0, deleted_at: null }
            ]
        });

        const ok = await validateVoucherInSipeAdmin(db, { account: '10000033001897', cheque: '4165599' });
        assert.strictEqual(ok.exists, true);
        assert.strictEqual(ok.source, 'sipe_admin');
        assert.strictEqual(ok.voucher.cheque, '4165599');
        assert.strictEqual(ok.voucher.fue_noemitido, 1);

        const annulled = await validateVoucherInSipeAdmin(db, { account: '10000033001897', cheque: '4165600' });
        assert.strictEqual(annulled.exists, false);
        assert.strictEqual(annulled.annulled, true);

        const missing = await validateVoucherInSipeAdmin(db, { account: '10000033001897', cheque: '999999' });
        assert.strictEqual(missing.exists, false);
    });

    it('bloquea recepción con 423 si la fecha cae en período de conciliación cerrado', async () => {
        const { db } = createMockBankDb({
            conciliacion_periodos: [
                { id: 1, cuenta_bancaria_id: 562, fecha_corte: '2026-12-20', estado: 'CERRADO' }
            ]
        });

        const res = await validateReceiveBankPreconditions(db, {
            orderId: 5904,
            metodoPago: 'TRANSFERENCIA',
            numeroCuenta: '10000060002375',
            referencia: '611533015',
            montoTransfer: 37777.48,
            fechaPago: '20/12/2026',
            fechaDescarga: '20/12/2026'
        });

        assert.strictEqual(res.ok, false);
        assert.strictEqual(res.statusCode, 423);
        assert.match(res.error, /Período de conciliación cerrado/);
    });

    it('inserta transferencia como CARGO con fingerprint, auditoría, link y eventos Socket.io', async () => {
        const { withTransaction, state } = createMockBankDb();
        const emitted = [];
        const mockIo = {
            to: () => ({
                to: () => ({
                    emit: (ev, payload) => emitted.push({ ev, payload })
                })
            })
        };

        const result = await syncOrderTransferToSipeAdmin({
            withTransaction,
            io: mockIo,
            user: { id: 6, username: 'dania' },
            ipAddress: '127.0.0.1',
            orderId: 5904,
            numeroCuenta: '10000060002375',
            referencia: '611533015',
            monto: 37777.48,
            fechaPago: '21/12/2026',
            concepto: 'PAGO DE PIPA CCF# 71622',
            rrsLlave: 'MVB00000000000299759'
        });

        assert.strictEqual(result.action, 'inserted');
        assert.strictEqual(state.movimientos_bancarios.length, 1);
        const mov = state.movimientos_bancarios[0];
        assert.strictEqual(mov.cuenta_bancaria_id, 562);
        assert.strictEqual(mov.tipo_remesa_id, 146);
        assert.strictEqual(mov.fecha, '2026-12-21');
        assert.strictEqual(mov.fecha_aplicado, '2026-12-21');
        assert.strictEqual(mov.cargo, 37777.48);
        assert.strictEqual(mov.abono, 0);
        assert.strictEqual(mov.monto, 37777.48);
        assert.strictEqual(
            mov.fingerprint,
            computeMovementFingerprint({
                cuentaBancariaId: 562,
                fecha: '2026-12-21',
                documento: '611533015',
                cargo: 37777.48,
                abono: 0,
                concepto: 'PAGO DE PIPA CCF# 71622'
            })
        );
        assert.strictEqual(state.links.length, 1);
        assert.strictEqual(state.links[0].pedido_id, '5904');
        assert.strictEqual(state.audits.some((a) => a.accion === 'CREATE_PEDIDO_TRANSFER'), true);
        assert.strictEqual(emitted.some((e) => e.ev === 'movimientos_updated'), true);
        assert.strictEqual(emitted.some((e) => e.ev === 'conciliacion_updated'), true);
    });

    it('vincula transferencia manual preexistente sin duplicar movimiento en db_sipe_admin', async () => {
        const { db, withTransaction, state } = createMockBankDb({
            movimientos_bancarios: [
                {
                    id: 1725669,
                    empresa_id: 50,
                    cuenta_bancaria_id: 562,
                    fecha: '2026-12-21',
                    fecha_aplicado: '2026-12-21',
                    documento: '611533015',
                    concepto: 'PIPA COSTA DEL SOL DTE#71622',
                    cargo: 37777.48,
                    abono: 0,
                    monto: 37777.48,
                    es_contabilizado: 0,
                    num_partida: null,
                    deleted_at: null
                }
            ]
        });

        const precheck = await validateReceiveBankPreconditions(db, {
            orderId: 5904,
            metodoPago: 'TRANSFERENCIA',
            numeroCuenta: '10000060002375',
            referencia: '611533015',
            montoTransfer: 37777.48,
            fechaPago: '21/12/2026',
            fechaDescarga: '14/12/2026'
        });
        assert.strictEqual(precheck.ok, true);

        const res = await syncOrderTransferToSipeAdmin({
            withTransaction,
            orderId: 5904,
            numeroCuenta: '10000060002375',
            referencia: '611533015',
            monto: 37777.48,
            fechaPago: '21/12/2026',
            concepto: 'PAGO DE PIPA CCF# 71622'
        });

        assert.strictEqual(res.action, 'linked_existing');
        assert.strictEqual(res.movimiento_id, 1725669);
        assert.strictEqual(state.movimientos_bancarios.length, 1);
        assert.strictEqual(state.links.length, 1);
    });

    it('al cambiar de TRANSFERENCIA a CHEQUE, hace soft-delete de la transferencia previa y actualiza cheque No Emitido', async () => {
        const { withTransaction, state } = createMockBankDb({
            movimientos_bancarios: [
                {
                    id: 901,
                    empresa_id: 50,
                    cuenta_bancaria_id: 562,
                    fecha: '2026-12-21',
                    fecha_aplicado: '2026-12-21',
                    documento: '611533015',
                    concepto: 'PAGO DE PIPA CCF# 71622',
                    cargo: 37777.48,
                    abono: 0,
                    monto: 37777.48,
                    es_contabilizado: 0,
                    num_partida: null,
                    deleted_at: null
                }
            ],
            links: [
                {
                    id: 1,
                    pedido_id: '5904',
                    source_type: 'transfer',
                    target_table: 'movimientos_bancarios',
                    target_id: 901,
                    cuenta_bancaria_id: 562,
                    documento: '611533015'
                }
            ],
            cheques: [
                {
                    id: 77,
                    empresa_id: 54,
                    cuenta_bancaria_id: 529,
                    llave: 'CHQ00000000000000077',
                    fecha: null,
                    cheque_anulado: 0,
                    cheque: '4165599',
                    valor: 0,
                    a_nombre: 'PUMA ENERGY',
                    concepto: '***** CHEQUE NO EMITIDO *****',
                    es_reservado: 1,
                    fue_noemitido: 1,
                    es_contabilizado: 0,
                    num_partida: null,
                    deleted_at: null
                }
            ]
        });

        const res = await syncOrderChequesToSipeAdmin({
            withTransaction,
            orderId: 5904,
            fechaDescarga: '24/12/2026',
            documento: '73725',
            cheques: [
                { numero_cuenta: '10000033001897', cheque: '4165599', valor: 37760.54, concepto: 'PAGO DE PIPA CCF# 73725' }
            ]
        });

        assert.strictEqual(Boolean(state.movimientos_bancarios[0].deleted_at), true);
        assert.strictEqual(res.cheques.length, 1);
        assert.strictEqual(res.cheques[0].action, 'updated');
        assert.strictEqual(state.cheques[0].valor, 37760.54);
        assert.strictEqual(state.cheques[0].fecha, '2026-12-24');
        assert.strictEqual(state.cheques[0].es_reservado, 0);
        assert.strictEqual(state.cheques[0].fue_noemitido, 0);
        assert.strictEqual(state.cheques[0].a_nombre, 'PUMA ENERGY');
        assert.strictEqual(state.links.length, 1);
        assert.strictEqual(state.links[0].target_table, 'cheques');
        assert.strictEqual(state.links[0].target_id, 77);
    });

    it('al insertar un cheque que solo existía en RRS, genera llave CHQ automáticamente si falta', async () => {
        const { withTransaction, state } = createMockBankDb();

        const res = await syncOrderChequesToSipeAdmin({
            withTransaction,
            orderId: 5930,
            fechaDescarga: '24/12/2026',
            documento: '73900',
            cheques: [
                { numero_cuenta: '10000033001897', cheque: '4165650', valor: 15000.25 }
            ]
        });

        assert.strictEqual(res.cheques.length, 1);
        assert.strictEqual(res.cheques[0].action, 'inserted');
        assert.strictEqual(state.cheques.length, 1);
        assert.match(state.cheques[0].llave, /^CHQ\d{17}$/);
        assert.strictEqual(state.cheques[0].concepto, 'PAGO DE PIPA CCF# 73900');
    });
});

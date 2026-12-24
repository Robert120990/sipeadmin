'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
    syncRrsRwqRemesas,
    RWQ_SYNC_CRON,
    RWQ_SYNC_TIMEZONE
} = require('../services/rrsRemesasSyncService');
const { computeMovementFingerprint } = require('../services/bancosIntegrityService');

function createMockEnv({
    empresas = [{ id: 50, codigo: 'E-1' }],
    cuentas = [{ id: 541, empresa_id: 50, numero: '10000033001900', activa: 1 }],
    tiposRemesas = [{ id: 145, empresa_id: 50, codigo: '01' }],
    movimientos = [],
    syncLog = [],
    periodos = [],
    rrsRows = []
} = {}) {
    const state = {
        seqMov: 1726000,
        seqLog: 1,
        empresas: empresas.map((x) => ({ ...x })),
        cuentas: cuentas.map((x) => ({ ...x })),
        tiposRemesas: tiposRemesas.map((x) => ({ ...x })),
        movimientos: movimientos.map((x) => ({ ...x })),
        syncLog: syncLog.map((x) => ({ ...x })),
        periodos: periodos.map((x) => ({ ...x })),
        audits: [],
        rrsRows: rrsRows.map((x) => ({ ...x })),
        socketEvents: []
    };

    const db = {
        async query(sql, params = []) {
            const s = String(sql).replace(/\s+/g, ' ').trim();
            const sl = s.toLowerCase();

            if (sl.startsWith('create table if not exists rrs_remesas_sync_log')) {
                return [{ warningStatus: 0 }];
            }
            if (sl.startsWith('select id, trim(codigo) as codigo from empresas')) {
                return [state.empresas];
            }
            if (sl.startsWith('select id, empresa_id, trim(numero) as numero, activa from cuentas_bancarias')) {
                return [state.cuentas];
            }
            if (sl.startsWith('select id, empresa_id, trim(codigo) as codigo from tipos_remesas')) {
                return [state.tiposRemesas];
            }
            if (sl.startsWith('select rrs_llave, status from rrs_remesas_sync_log where rrs_llave in')) {
                const set = new Set(params.map(String));
                return [state.syncLog.filter((l) => set.has(String(l.rrs_llave)))];
            }
            if (sl.startsWith('select id, status from rrs_remesas_sync_log where rrs_llave = ?')) {
                const hit = state.syncLog.find((l) => String(l.rrs_llave) === String(params[0]));
                return [hit ? [hit] : []];
            }
            if (sl.startsWith('select id from movimientos_bancarios where cuenta_bancaria_id = ?')) {
                const [ctaId, fp, fecha, doc, abono, cargo, conc] = params;
                const found = state.movimientos.find((m) =>
                    Number(m.cuenta_bancaria_id) === Number(ctaId) && (
                        (m.fingerprint && m.fingerprint === fp) ||
                        (
                            String(m.fecha).slice(0, 10) === String(fecha) &&
                            String(m.documento || '').trim() === String(doc || '').trim() &&
                            Math.abs(Number(m.abono || 0) - Number(abono || 0)) < 0.005 &&
                            Math.abs(Number(m.cargo || 0) - Number(cargo || 0)) < 0.005 &&
                            String(m.concepto || '').trim().toUpperCase() === String(conc || '').trim().toUpperCase()
                        )
                    )
                );
                return [found ? [{ id: found.id }] : []];
            }
            if (sl.includes('from conciliacion_periodos')) {
                const ctaId = Number(params[0]);
                const rows = state.periodos
                    .filter((p) => Number(p.cuenta_bancaria_id) === ctaId && p.estado === 'CERRADO')
                    .sort((a, b) => String(b.fecha_corte).localeCompare(String(a.fecha_corte)));
                return [rows.slice(0, 1)];
            }
            if (sl.startsWith('insert into movimientos_bancarios')) {
                const id = ++state.seqMov;
                const [
                    empresa_id, cuenta_bancaria_id, fecha, fecha_aplicado, documento, concepto,
                    monto, cargo, abono, tipo_remesa_id, cod_cta, es_contabilizado, num_partida,
                    fingerprint, created_by
                ] = params;
                state.movimientos.push({
                    id, empresa_id, cuenta_bancaria_id, fecha, fecha_aplicado, documento, concepto,
                    monto, cargo, abono, tipo_remesa_id, cod_cta, es_contabilizado, num_partida,
                    fingerprint, created_by, deleted_at: null, version: 1
                });
                return [{ insertId: id, affectedRows: 1 }];
            }
            if (sl.startsWith('insert into rrs_remesas_sync_log')) {
                const [rrs_id, rrs_llave, movimiento_bancario_id, cuenta_bancaria_id, fingerprint, fecha, monto] = params;
                const status = sl.includes("'linked_existing'") ? 'LINKED_EXISTING' : 'INSERTED';
                const prev = state.syncLog.find((l) => l.rrs_llave === rrs_llave);
                if (prev) {
                    prev.movimiento_bancario_id = movimiento_bancario_id;
                    prev.status = status;
                } else {
                    state.syncLog.push({
                        id: ++state.seqLog,
                        rrs_id, rrs_llave, movimiento_bancario_id, cuenta_bancaria_id,
                        fingerprint, fecha, monto, status
                    });
                }
                return [{ insertId: state.seqLog, affectedRows: 1 }];
            }
            if (sl.startsWith('insert into bancos_auditoria_detalle')) {
                state.audits.push({ sql: s, params });
                return [{ insertId: state.audits.length, affectedRows: 1 }];
            }

            throw new Error(`Unexpected DB SQL in rrsRemesasSync test: ${s}`);
        }
    };

    const externalDb = {
        async query(sql, params = []) {
            const sl = String(sql).toLowerCase();
            if (sl.includes("where llave like 'rwq%'")) {
                const limit = Number(params[0] || 300);
                const sorted = state.rrsRows
                    .filter((r) => String(r.llave || '').startsWith('RWQ'))
                    .sort((a, b) => Number(b.id) - Number(a.id))
                    .slice(0, limit);
                return [sorted];
            }
            throw new Error(`Unexpected externalDb SQL in rrsRemesasSync test: ${sql}`);
        }
    };

    const withTx = async (fn) => fn(db);
    const io = {
        emit(event, payload) {
            state.socketEvents.push({ event, payload });
        }
    };

    return { state, db, externalDb, withTx, io };
}

describe('rrsRemesasSyncService (Sincronización Incremental RWQ RRS -> SIPE Admin)', () => {
    it('inserta remesas RWQ nuevas con conversión oficial de signos, vincula existentes sin duplicar y emite eventos Socket.io', async () => {
        const existingFp = computeMovementFingerprint({
            cuentaBancariaId: 541,
            fecha: '2026-12-19',
            documento: '232555434',
            cargo: 0,
            abono: 9608.92,
            concepto: 'PUMA MIRAFLORES (19/12/2026 HORA: 07:04)'
        });

        const env = createMockEnv({
            movimientos: [{
                id: 1725462,
                empresa_id: 50,
                cuenta_bancaria_id: 541,
                fecha: '2026-12-19',
                fecha_aplicado: null,
                documento: '232555434',
                concepto: 'PUMA MIRAFLORES (19/12/2026 HORA: 07:04)',
                monto: 9608.92,
                cargo: 0,
                abono: 9608.92,
                tipo_remesa_id: 145,
                fingerprint: existingFp,
                deleted_at: null
            }],
            rrsRows: [
                {
                    id: 198353,
                    llave: 'RWQ00000000000299687',
                    id_empresa: 'E-1',
                    numero_cuenta: '10000033001900',
                    fecha: '19/12/2026',
                    fecha_aplicado: '',
                    documento: '232555434',
                    concepto: 'PUMA MIRAFLORES (19/12/2026 HORA: 07:04)',
                    cargo: 9608.92,
                    abono: 0,
                    monto: 9608.92,
                    cod_remesa: '01'
                },
                {
                    id: 198431,
                    llave: 'RWQ00000000000299788',
                    id_empresa: 'E-1',
                    numero_cuenta: '10000033001900',
                    fecha: '20/12/2026',
                    fecha_aplicado: '',
                    documento: '232555435',
                    concepto: 'PUMA MIRAFLORS (20/12/2026 HORA: 09;40)',
                    cargo: 10628.88,
                    abono: 0,
                    monto: 10628.88,
                    cod_remesa: '01'
                },
                {
                    id: 198464,
                    llave: 'RWQ00000000000299799',
                    id_empresa: 'E-1',
                    numero_cuenta: '10000033001900',
                    fecha: '23/12/2026',
                    fecha_aplicado: '',
                    documento: '232555438',
                    concepto: 'PUMA MIRAFLORES (23/12/2026 HORA: 08:10)',
                    cargo: 10592.75,
                    abono: 0,
                    monto: 10592.75,
                    cod_remesa: '01'
                }
            ]
        });

        const res1 = await syncRrsRwqRemesas({
            db: env.db,
            externalDb: env.externalDb,
            withTransaction: env.withTx,
            io: env.io,
            referenceDate: '2026-12-24'
        });

        assert.equal(res1.ok, true);
        assert.equal(res1.linked_existing, 1);
        assert.equal(res1.inserted, 2);
        assert.deepEqual(res1.affected_accounts, [541]);
        assert.equal(env.state.movimientos.length, 3);
        assert.equal(env.state.syncLog.length, 3);

        const inserted20 = env.state.movimientos.find((m) => m.documento === '232555435');
        assert.ok(inserted20);
        assert.equal(inserted20.abono, 10628.88);
        assert.equal(inserted20.cargo, 0);
        assert.equal(inserted20.tipo_remesa_id, 145);
        assert.equal(inserted20.fecha, '2026-12-20');
        assert.equal(inserted20.fecha_aplicado, null);
        assert.equal(env.state.audits.length, 2);
        assert.equal(env.state.socketEvents.some((e) => e.event === 'conciliacion_updated' && e.payload.cuenta_bancaria_id === 541), true);

        // Segunda corrida es 100% idempotente incluso si el usuario editó o eliminó el movimiento en Web
        inserted20.concepto = 'PUMA MIRAFLORES CORREGIDO POR USUARIO';
        inserted20.deleted_at = '2026-12-24T12:00:00Z';

        const res2 = await syncRrsRwqRemesas({
            db: env.db,
            externalDb: env.externalDb,
            withTransaction: env.withTx,
            io: env.io,
            referenceDate: '2026-12-24'
        });

        assert.equal(res2.inserted, 0);
        assert.equal(res2.linked_existing, 0);
        assert.equal(res2.skipped_already_synced, 3);
        assert.equal(env.state.movimientos.length, 3);
    });

    it('respeta períodos cerrados, no resucita movimientos eliminados previos, y dryRun no modifica tablas', async () => {
        const deletedFp = computeMovementFingerprint({
            cuentaBancariaId: 541,
            fecha: '2026-12-22',
            documento: '232555437',
            cargo: 0,
            abono: 2792.90,
            concepto: 'SUPER 7 MIRAFLORES (22/12/2026 HORA: 07:10)'
        });

        const env = createMockEnv({
            periodos: [{ id: 1, cuenta_bancaria_id: 541, fecha_corte: '2026-12-20', estado: 'CERRADO' }],
            movimientos: [{
                id: 1725900,
                empresa_id: 50,
                cuenta_bancaria_id: 541,
                fecha: '2026-12-22',
                documento: '232555437',
                concepto: 'SUPER 7 MIRAFLORES (22/12/2026 HORA: 07:10)',
                abono: 2792.90,
                cargo: 0,
                monto: 2792.90,
                fingerprint: deletedFp,
                deleted_at: '2026-12-23T09:00:00Z'
            }],
            rrsRows: [
                {
                    id: 198431,
                    llave: 'RWQ00000000000299788',
                    id_empresa: 'E-1',
                    numero_cuenta: '10000033001900',
                    fecha: '20/12/2026', // dentro de período cerrado
                    fecha_aplicado: '',
                    documento: '232555435',
                    concepto: 'PUMA MIRAFLORS (20/12/2026 HORA: 09;40)',
                    cargo: 10628.88,
                    abono: 0,
                    monto: 10628.88,
                    cod_remesa: '01'
                },
                {
                    id: 198457,
                    llave: 'RWQ00000000000299798',
                    id_empresa: 'E-1',
                    numero_cuenta: '10000033001900',
                    fecha: '22/12/2026', // ya existía eliminado -> no resucitar
                    fecha_aplicado: '',
                    documento: '232555437',
                    concepto: 'SUPER 7 MIRAFLORES (22/12/2026 HORA: 07:10)',
                    cargo: 2792.90,
                    abono: 0,
                    monto: 2792.90,
                    cod_remesa: '01'
                },
                {
                    id: 198464,
                    llave: 'RWQ00000000000299799',
                    id_empresa: 'E-1',
                    numero_cuenta: '10000033001900',
                    fecha: '23/12/2026', // válido en período abierto
                    fecha_aplicado: '',
                    documento: '232555438',
                    concepto: 'PUMA MIRAFLORES (23/12/2026 HORA: 08:10)',
                    cargo: 10592.75,
                    abono: 0,
                    monto: 10592.75,
                    cod_remesa: '01'
                },
                {
                    id: 190001,
                    llave: 'RWQ00000000000100001',
                    id_empresa: 'E-1',
                    numero_cuenta: '10000033001900',
                    fecha: '01/08/2026', // fuera de ventana lookbackDays
                    fecha_aplicado: '',
                    documento: 'OLD-1',
                    concepto: 'REMESA VIEJA',
                    cargo: 100,
                    abono: 0,
                    monto: 100,
                    cod_remesa: '01'
                }
            ]
        });

        // 1. Dry-run no escribe ni emite eventos
        const dryRes = await syncRrsRwqRemesas({
            db: env.db,
            externalDb: env.externalDb,
            withTransaction: env.withTx,
            io: env.io,
            referenceDate: '2026-12-24',
            dryRun: true
        });
        assert.equal(dryRes.inserted, 1);
        assert.equal(dryRes.linked_existing, 1);
        assert.equal(dryRes.skipped_closed_period, 1);
        assert.equal(dryRes.skipped_out_of_window, 1);
        assert.equal(env.state.movimientos.length, 1);
        assert.equal(env.state.socketEvents.length, 0);

        // 2. Ejecución real aplica solo la del 23/12
        const liveRes = await syncRrsRwqRemesas({
            db: env.db,
            externalDb: env.externalDb,
            withTransaction: env.withTx,
            io: env.io,
            referenceDate: '2026-12-24',
            dryRun: false
        });
        assert.equal(liveRes.inserted, 1);
        assert.equal(liveRes.linked_existing, 1);
        assert.equal(liveRes.skipped_closed_period, 1);
        assert.equal(liveRes.skipped_out_of_window, 1);
        assert.equal(env.state.movimientos.length, 2);
        assert.equal(env.state.movimientos[1].fecha, '2026-12-23');
    });

    it('registra correctamente el scheduler en server.js y las rutas protegidas en bancos.js', () => {
        assert.equal(RWQ_SYNC_CRON, '*/5 * * * *');
        assert.equal(RWQ_SYNC_TIMEZONE, 'America/El_Salvador');

        const serverSrc = fs.readFileSync(path.join(__dirname, '../server.js'), 'utf8');
        assert.match(serverSrc, /initRrsRemesasSyncScheduler/);
        assert.match(serverSrc, /stopRrsRemesasSyncScheduler/);

        const bancosSrc = fs.readFileSync(path.join(__dirname, '../routes/bancos.js'), 'utf8');
        assert.match(bancosSrc, /\/movimientos\/sincronizar-rwq/);
        assert.match(bancosSrc, /requirePermission\(rwqSyncPerms\)/);
    });
});

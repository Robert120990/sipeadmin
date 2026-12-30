const test = require('node:test');
const assert = require('node:assert/strict');
const {
    buildCanonicalMovementKey,
    buildCanonicalChequeKey,
    identifyMissingRrsMovements,
    identifyMissingRrsCheques,
    syncMissingRrsMovements
} = require('../services/rrsMovementsSyncService');
const { computeMovementFingerprint } = require('../services/bancosIntegrityService');

function createMockEnv({
    accounts,
    remesas,
    rrsRows = [],
    vouchersRows = [],
    localRows = [],
    localCheques = [],
    closedCutoffs = {},
    rwqLlaves = []
}) {
    let nextId = 1000;
    const insertedMovements = [];
    const insertedCheques = [];
    const updatedCheques = [];
    const auditEntries = [];
    const rwqInserted = [];
    const emittedEvents = [];

    const dbRows = localRows.map((r) => ({
        ...r,
        fingerprint: r.fingerprint || computeMovementFingerprint({
            cuentaBancariaId: r.cuenta_bancaria_id,
            fecha: r.fecha,
            documento: r.documento,
            cargo: r.cargo,
            abono: r.abono,
            concepto: r.concepto
        })
    }));

    const dbCheques = localCheques.map((c) => ({ ...c }));

    const queryHandler = async (sql, params = []) => {
        const s = String(sql).replace(/\s+/g, ' ').trim();

        if (/^SELECT cb\.id, cb\.empresa_id/i.test(s)) {
            if (s.includes('WHERE cb.id = ?')) {
                return [accounts.filter((a) => a.id === Number(params[0]))];
            }
            return [accounts.filter((a) => a.activa)];
        }
        if (/^SELECT id, empresa_id, TRIM\(codigo\)/i.test(s)) {
            return [remesas];
        }
        if (/FROM conciliacion_periodos/i.test(s)) {
            const cutoff = closedCutoffs[Number(params[0])];
            if (!cutoff) return [[]];
            return [[{ id: 1, cuenta_bancaria_id: Number(params[0]), fecha_corte: cutoff, estado: 'CERRADO' }]];
        }
        if (/SELECT rrs_llave FROM rrs_remesas_sync_log/i.test(s)) {
            return [rwqLlaves.map((k) => ({ rrs_llave: k }))];
        }
        if (/FROM movimientos_bancarios WHERE cuenta_bancaria_id IN/i.test(s)) {
            const hasta = params[params.length - 1];
            const desde = params[params.length - 2];
            const ids = new Set(params.slice(0, params.length - 2).map(Number));
            return [dbRows.filter((r) => ids.has(Number(r.cuenta_bancaria_id)) && r.fecha >= desde && r.fecha <= hasta)];
        }
        if (/FROM movimientos_bancarios WHERE cuenta_bancaria_id = \?/i.test(s)) {
            const [accId, desde, hasta] = params;
            return [dbRows.filter((r) => Number(r.cuenta_bancaria_id) === Number(accId) && r.fecha >= desde && r.fecha <= hasta)];
        }
        if (/FROM cheques WHERE cuenta_bancaria_id IN .* AND fecha BETWEEN/i.test(s)) {
            const hasta = params[params.length - 1];
            const desde = params[params.length - 2];
            const ids = new Set(params.slice(0, params.length - 2).map(Number));
            return [dbCheques.filter((c) => ids.has(Number(c.cuenta_bancaria_id)) && c.fecha >= desde && c.fecha <= hasta)];
        }
        if (/FROM cheques WHERE cuenta_bancaria_id IN .* AND llave IN/i.test(s)) {
            const accMatch = s.match(/cuenta_bancaria_id IN \(([^)]+)\)/i);
            const accCount = accMatch ? accMatch[1].split(',').length : 0;
            const ids = new Set(params.slice(0, accCount).map(Number));
            const llaves = new Set(params.slice(accCount).map((k) => String(k || '').trim()));
            return [dbCheques.filter((c) => ids.has(Number(c.cuenta_bancaria_id)) && c.llave && llaves.has(String(c.llave).trim()))];
        }
        if (/^INSERT INTO movimientos_bancarios/i.test(s)) {
            const [
                empresa_id, cuenta_bancaria_id, fecha, fecha_aplicado, documento, concepto,
                monto, cargo, abono, tipo_remesa_id, cod_cta, es_contabilizado, num_partida,
                fingerprint, created_by
            ] = params;
            const id = nextId++;
            const row = {
                id,
                empresa_id,
                cuenta_bancaria_id,
                fecha,
                fecha_aplicado,
                documento,
                concepto,
                monto,
                cargo,
                abono,
                tipo_remesa_id,
                cod_cta,
                es_contabilizado,
                num_partida,
                fingerprint,
                created_by,
                deleted_at: null
            };
            dbRows.push(row);
            insertedMovements.push(row);
            return [{ insertId: id }];
        }
        if (/^INSERT INTO cheques/i.test(s)) {
            const [
                empresa_id, cuenta_bancaria_id, llave, fecha, cheque_anulado, cheque,
                valor, a_nombre, fecha_aplicado, concepto, es_reservado, es_contabilizado,
                es_pago_contado, fue_noemitido, num_partida, created_by
            ] = params;
            const id = nextId++;
            const row = {
                id,
                empresa_id,
                cuenta_bancaria_id,
                llave,
                fecha,
                cheque_anulado,
                cheque,
                valor,
                a_nombre,
                fecha_aplicado,
                concepto,
                es_reservado,
                es_contabilizado,
                es_pago_contado,
                fue_noemitido,
                num_partida,
                created_by,
                deleted_at: null
            };
            dbCheques.push(row);
            insertedCheques.push(row);
            return [{ insertId: id }];
        }
        if (/^UPDATE cheques SET/i.test(s)) {
            const targetId = Number(params[params.length - 1]);
            const row = dbCheques.find((c) => Number(c.id) === targetId && c.deleted_at === null);
            if (!row) return [{ affectedRows: 0 }];
            row.fecha = params[0];
            row.fecha_aplicado = params[1];
            row.cheque = params[2];
            row.valor = params[3];
            row.a_nombre = params[4];
            row.concepto = params[5];
            row.cheque_anulado = params[6];
            row.fue_noemitido = params[7];
            row.es_reservado = params[8];
            row.es_contabilizado = params[9];
            row.es_pago_contado = params[10];
            row.num_partida = params[11];
            row.updated_by = params[12];
            updatedCheques.push({ ...row });
            return [{ affectedRows: 1 }];
        }
        if (/^INSERT IGNORE INTO rrs_remesas_sync_log/i.test(s)) {
            rwqInserted.push({ rrs_id: params[0], rrs_llave: params[1], mov_id: params[2] });
            return [{ affectedRows: 1 }];
        }
        if (/^INSERT INTO bancos_auditoria_detalle/i.test(s)) {
            auditEntries.push({
                cuenta_bancaria_id: params[0],
                entidad: params[1],
                entidad_id: params[2],
                accion: params[3],
                motivo: params[7],
                before: params[8] ? JSON.parse(params[8]) : null,
                after: JSON.parse(params[9] || '{}')
            });
            return [{ insertId: 1 }];
        }
        throw new Error(`Unexpected DB query in test: ${s}`);
    };

    const db = { query: queryHandler };
    const externalDb = {
        query: async (sql, params = []) => {
            const s = String(sql).replace(/\s+/g, ' ').trim();
            const isVoucher = /FROM vouchers/i.test(s);
            const sourceRows = isVoucher ? vouchersRows : rrsRows;
            if (s.includes('WHERE TRIM(numero_cuenta) = ?')) {
                const targetNum = String(params[0]).trim();
                return [sourceRows.filter((r) => String(r.numero_cuenta).trim() === targetNum)];
            }
            return [sourceRows];
        }
    };
    const withTransaction = async (fn) => fn(db);
    const io = {
        emit: (event, payload) => emittedEvents.push({ event, payload })
    };

    return { db, externalDb, withTransaction, io, insertedMovements, insertedCheques, updatedCheques, auditEntries, rwqInserted, emittedEvents };
}

test('identifyMissingRrsMovements handles multiplicity and prevents resurrecting soft-deleted rows', () => {
    const mkCandidate = (rrsId, overrides = {}) => {
        const base = {
            rrs_id: rrsId,
            llave: '',
            cuenta_bancaria_id: 10,
            fecha: '2026-04-05',
            documento: 'FEE-1',
            cargo: 1.5,
            abono: 0,
            concepto: 'COMISION BANCARIA',
            ...overrides
        };
        return {
            ...base,
            match_key: buildCanonicalMovementKey({
                cuentaBancariaId: base.cuenta_bancaria_id,
                fecha: base.fecha,
                documento: base.documento,
                cargo: base.cargo,
                abono: base.abono,
                concepto: base.concepto
            }),
            fingerprint: computeMovementFingerprint({
                cuentaBancariaId: base.cuenta_bancaria_id,
                fecha: base.fecha,
                documento: base.documento,
                cargo: base.cargo,
                abono: base.abono,
                concepto: base.concepto
            })
        };
    };

    const res1 = identifyMissingRrsMovements(
        [mkCandidate(1), mkCandidate(2)],
        [{
            id: 50,
            cuenta_bancaria_id: 10,
            fecha: '2026-04-05',
            documento: 'FEE-1',
            cargo: 1.5,
            abono: 0,
            concepto: 'COMISION BANCARIA',
            deleted_at: null
        }]
    );
    assert.equal(res1.missing.length, 1);
    assert.equal(res1.missing[0].rrs_id, 2);
    assert.equal(res1.existing.length, 1);

    const res2 = identifyMissingRrsMovements(
        [mkCandidate(1), mkCandidate(2)],
        [
            { id: 50, cuenta_bancaria_id: 10, fecha: '2026-04-05', documento: 'FEE-1', cargo: 1.5, abono: 0, concepto: 'COMISION BANCARIA', deleted_at: null },
            { id: 51, cuenta_bancaria_id: 10, fecha: '2026-04-05', documento: 'FEE-1', cargo: 1.5, abono: 0, concepto: 'COMISION BANCARIA', deleted_at: null }
        ]
    );
    assert.equal(res2.missing.length, 0);
    assert.equal(res2.existing.length, 2);

    const res3 = identifyMissingRrsMovements(
        [mkCandidate(3, { documento: 'DEL-9', concepto: 'ELIMINADO MANUALMENTE' })],
        [{
            id: 52,
            cuenta_bancaria_id: 10,
            fecha: '2026-04-05',
            documento: 'DEL-9',
            cargo: 1.5,
            abono: 0,
            concepto: 'ELIMINADO MANUALMENTE',
            deleted_at: '2026-04-06 10:00:00'
        }]
    );
    assert.equal(res3.missing.length, 0);
    assert.equal(res3.existing.length, 1);
});

test('identifyMissingRrsCheques matches by llave, canonical tuple, and respects soft-deleted cheques', () => {
    const mkCheque = (overrides = {}) => {
        const base = {
            cuenta_bancaria_id: 20,
            llave: 'CHQ00000000000301747',
            fecha: '2026-12-31',
            cheque: '3262381',
            valor: 115,
            ...overrides
        };
        return {
            ...base,
            match_key: buildCanonicalChequeKey({
                cuentaBancariaId: base.cuenta_bancaria_id,
                fecha: base.fecha,
                cheque: base.cheque,
                valor: base.valor
            })
        };
    };

    const res = identifyMissingRrsCheques(
        [
            mkCheque({ llave: 'CHQ-DATE-EDITED', cheque: '100', fecha: '2026-12-10', valor: 50 }),
            mkCheque({ llave: 'CHQ-MANUAL', cheque: '101', fecha: '2026-12-15', valor: 75 }),
            mkCheque({ llave: 'CHQ-DELETED', cheque: '102', fecha: '2026-12-18', valor: 80 }),
            mkCheque({ llave: 'CHQ00000000000301747', cheque: '3262381', fecha: '2026-12-31', valor: 115 })
        ],
        [
            { id: 1, cuenta_bancaria_id: 20, llave: 'CHQ-DATE-EDITED', fecha: '2026-12-12', cheque: '100', valor: 50, deleted_at: null },
            { id: 2, cuenta_bancaria_id: 20, llave: null, fecha: '2026-12-15', cheque: '101', valor: 75, deleted_at: null },
            { id: 3, cuenta_bancaria_id: 20, llave: 'CHQ-DELETED', fecha: '2026-12-18', cheque: '102', valor: 80, deleted_at: '2026-12-20 08:00:00' }
        ]
    );

    assert.equal(res.existing.length, 3);
    assert.equal(res.missing.length, 1);
    assert.equal(res.missing[0].cheque, '3262381');
});

test('syncMissingRrsMovements converts signs, remaps legacy trigger conflicts, and respects closed periods', async () => {
    const accounts = [{
        id: 10,
        empresa_id: 1,
        empresa_codigo: 'E-1',
        empresa_nombre: 'SIPE SA',
        banco_nombre: 'PROMERICA',
        numero: '1000001234',
        nombre: 'CUENTA PRINCIPAL',
        activa: 1
    }];
    const remesas = [
        { id: 101, empresa_id: 1, codigo: 'RM' },
        { id: 102, empresa_id: 1, codigo: 'NC' },
        { id: 103, empresa_id: 1, codigo: 'NA' }
    ];
    const rrsRows = [
        {
            id: 1,
            llave: '',
            id_empresa: 'E-1',
            numero_cuenta: '1000001234',
            fecha: '25/03/2026',
            fecha_aplicado: '25/03/2026',
            documento: 'DOC-OLD',
            concepto: 'PERIODO CERRADO',
            monto: 100,
            cargo: 100,
            abono: 0,
            cod_remesa: 'RM'
        },
        {
            id: 2,
            llave: 'RWQ9001',
            id_empresa: 'E-1',
            numero_cuenta: '1000001234',
            fecha: '05/04/2026',
            fecha_aplicado: '06/04/2026',
            documento: 'DEP-1',
            concepto: 'REMESA DIARIA',
            monto: 500,
            cargo: 500,
            abono: 0,
            cod_remesa: 'RM'
        },
        {
            id: 3,
            llave: '',
            id_empresa: 'E-1',
            numero_cuenta: '1000001234',
            fecha: '07/04/2026',
            fecha_aplicado: '07/04/2026',
            documento: 'REV-1',
            concepto: 'REVERSION DUPLICADO',
            monto: 200,
            cargo: 0,
            abono: 200,
            cod_remesa: '01'
        }
    ];

    const env = createMockEnv({
        accounts,
        remesas,
        rrsRows,
        closedCutoffs: { 10: '2026-03-31' }
    });

    const dryRes = await syncMissingRrsMovements({
        db: env.db,
        externalDb: env.externalDb,
        withTransaction: env.withTransaction,
        io: env.io,
        user: { id: 7, username: 'tester' },
        cuentaId: 10,
        scope: 'account',
        desde: '2026-03-01',
        hasta: '2026-04-30',
        dryRun: true
    });

    assert.equal(dryRes.ok, true);
    assert.equal(dryRes.dry_run, true);
    assert.equal(dryRes.scanned, 3);
    assert.equal(dryRes.missing_found, 2);
    assert.equal(dryRes.inserted, 0);
    assert.equal(dryRes.skipped_closed_period, 1);
    assert.equal(dryRes.remapped_sign_type, 1);
    assert.equal(env.insertedMovements.length, 0);
    assert.equal(env.emittedEvents.length, 0);

    const runRes = await syncMissingRrsMovements({
        db: env.db,
        externalDb: env.externalDb,
        withTransaction: env.withTransaction,
        io: env.io,
        user: { id: 7, username: 'tester' },
        cuentaId: 10,
        scope: 'account',
        desde: '2026-03-01',
        hasta: '2026-04-30',
        dryRun: false
    });

    assert.equal(runRes.inserted, 2);
    assert.equal(runRes.skipped_closed_period, 1);
    assert.equal(env.insertedMovements.length, 2);

    const depRow = env.insertedMovements.find((r) => r.documento === 'DEP-1');
    assert.equal(depRow.abono, 500);
    assert.equal(depRow.cargo, 0);
    assert.equal(depRow.tipo_remesa_id, 101);

    const revRow = env.insertedMovements.find((r) => r.documento === 'REV-1');
    assert.equal(revRow.cargo, 200);
    assert.equal(revRow.abono, 0);
    assert.equal(revRow.tipo_remesa_id, 102);

    assert.equal(env.rwqInserted.length, 1);
    assert.equal(env.rwqInserted[0].rrs_llave, 'RWQ9001');
    assert.equal(env.auditEntries.length, 1);
    assert.equal(env.auditEntries[0].accion, 'SYNC_RRS_MISSING');
    assert.equal(env.emittedEvents.length, 2);
    assert.equal(env.emittedEvents[0].event, 'movimientos_updated');
    assert.equal(env.emittedEvents[1].event, 'conciliacion_updated');

    const secondRun = await syncMissingRrsMovements({
        db: env.db,
        externalDb: env.externalDb,
        withTransaction: env.withTransaction,
        io: env.io,
        user: { id: 7, username: 'tester' },
        cuentaId: 10,
        scope: 'account',
        desde: '2026-03-01',
        hasta: '2026-04-30',
        dryRun: false
    });
    assert.equal(secondRun.inserted, 0);
    assert.equal(secondRun.skipped_existing, 2);
    assert.equal(secondRun.skipped_closed_period, 1);
});

test('syncMissingRrsMovements detects and syncs missing cheques alongside movements', async () => {
    const accounts = [{
        id: 20,
        empresa_id: 5,
        empresa_codigo: 'E-5',
        empresa_nombre: 'INVERSIONES LIL',
        banco_nombre: 'PROMERICA',
        numero: '10000046000204',
        nombre: 'E-MARKET #0204 SAN MARTIN',
        activa: 1
    }];
    const remesas = [{ id: 201, empresa_id: 5, codigo: 'RM' }];
    const rrsRows = [
        {
            id: 10,
            llave: '',
            id_empresa: 'E-5',
            numero_cuenta: '10000046000204',
            fecha: '20/12/2026',
            fecha_aplicado: '20/12/2026',
            documento: 'REM-1',
            concepto: 'REMESA TIENDA',
            monto: 300,
            cargo: 300,
            abono: 0,
            cod_remesa: 'RM'
        }
    ];
    const vouchersRows = [
        {
            llave: 'CHQ-CLOSED',
            id_empresa: 'E-5',
            numero_cuenta: '10000046000204',
            fecha: '25/11/2026',
            fecha_aplicado: null,
            cheque_anulado: 0,
            cheque: '3262300',
            valor: 45,
            a_nombre: 'PROVEEDOR VIEJO',
            concepto: 'PERIODO CERRADO',
            es_reservado: 0,
            es_contabilizado: 0,
            es_pago_contado: 0,
            fue_noemitido: 'N',
            num_partida: null
        },
        {
            llave: 'CHQ00000000000301747',
            id_empresa: 'E-5',
            numero_cuenta: '10000046000204',
            fecha: '31/12/2026',
            fecha_aplicado: null,
            cheque_anulado: 0,
            cheque: '3262381',
            valor: 115,
            a_nombre: 'ZULMA ABIGAIL CASTILLO RAMIREZ',
            concepto: 'PAGO DE A PROVEEDOR (CONTADO)',
            es_reservado: 0,
            es_contabilizado: 0,
            es_pago_contado: 1,
            fue_noemitido: 'N',
            num_partida: null
        },
        {
            llave: 'CHQ-ANULADO',
            id_empresa: 'E-5',
            numero_cuenta: '10000046000204',
            fecha: '29/12/2026',
            fecha_aplicado: null,
            cheque_anulado: 1,
            cheque: '3262380',
            valor: 0,
            a_nombre: 'ANULADO',
            concepto: 'CHEQUE ANULADO',
            es_reservado: 0,
            es_contabilizado: 0,
            es_pago_contado: 0,
            fue_noemitido: 'N',
            num_partida: null
        }
    ];

    const env = createMockEnv({
        accounts,
        remesas,
        rrsRows,
        vouchersRows,
        closedCutoffs: { 20: '2026-11-30' }
    });

    const dryRes = await syncMissingRrsMovements({
        db: env.db,
        externalDb: env.externalDb,
        withTransaction: env.withTransaction,
        io: env.io,
        user: { id: 9, username: 'tester' },
        cuentaId: 20,
        scope: 'account',
        desde: '2026-11-01',
        hasta: '2027-01-01',
        dryRun: true
    });

    assert.equal(dryRes.ok, true);
    assert.equal(dryRes.scanned, 4);
    assert.equal(dryRes.missing_found, 3);
    assert.equal(dryRes.skipped_closed_period, 1);
    assert.equal(dryRes.movements.missing_found, 1);
    assert.equal(dryRes.cheques.missing_found, 2);
    assert.equal(dryRes.cheques.skipped_closed_period, 1);

    const previewCheque = dryRes.items.find((i) => i.origen_tipo === 'CK' && i.documento === '3262381');
    assert.ok(previewCheque);
    assert.equal(previewCheque.beneficiario, 'ZULMA ABIGAIL CASTILLO RAMIREZ');
    assert.equal(previewCheque.cargo, 115);

    const previewVoided = dryRes.items.find((i) => i.origen_tipo === 'CK' && i.documento === '3262380');
    assert.ok(previewVoided);
    assert.equal(previewVoided.cheque_anulado, true);
    assert.equal(previewVoided.cargo, 0);

    assert.equal(env.insertedCheques.length, 0);
    assert.equal(env.insertedMovements.length, 0);

    const runRes = await syncMissingRrsMovements({
        db: env.db,
        externalDb: env.externalDb,
        withTransaction: env.withTransaction,
        io: env.io,
        user: { id: 9, username: 'tester' },
        cuentaId: 20,
        scope: 'account',
        desde: '2026-11-01',
        hasta: '2027-01-01',
        dryRun: false
    });

    assert.equal(runRes.inserted, 3);
    assert.equal(runRes.movements.inserted, 1);
    assert.equal(runRes.cheques.inserted, 2);
    assert.equal(env.insertedMovements.length, 1);
    assert.equal(env.insertedCheques.length, 2);
    assert.ok(env.auditEntries.some((a) => a.entidad === 'movimientos_bancarios' && a.accion === 'SYNC_RRS_MISSING'));
    assert.ok(env.auditEntries.some((a) => a.entidad === 'cheques' && a.accion === 'SYNC_RRS_MISSING'));
    assert.ok(env.emittedEvents.some((e) => e.event === 'movimientos_updated'));
    assert.ok(env.emittedEvents.some((e) => e.event === 'cheques_updated'));
    assert.ok(env.emittedEvents.some((e) => e.event === 'conciliacion_updated'));

    // Second run must be idempotent
    const secondRun = await syncMissingRrsMovements({
        db: env.db,
        externalDb: env.externalDb,
        withTransaction: env.withTransaction,
        io: env.io,
        user: { id: 9, username: 'tester' },
        cuentaId: 20,
        scope: 'account',
        desde: '2026-11-01',
        hasta: '2027-01-01',
        dryRun: false
    });
    assert.equal(secondRun.inserted, 0);
    assert.equal(secondRun.cheques.inserted, 0);
    assert.equal(secondRun.cheques.skipped_existing, 2);
    assert.equal(secondRun.cheques.skipped_closed_period, 1);
});

test('syncMissingRrsMovements updates reserved/non-emitted cheques once emitted in RRS', async () => {
    const accounts = [{
        id: 579,
        empresa_id: 50,
        empresa_codigo: 'E-1',
        empresa_nombre: 'CORINA MARGARITA MENDEZ DE SOSA',
        banco_nombre: 'DAVIVIENDA',
        numero: '15510057147',
        nombre: 'DAVIVIENDA - CORRIENTE - CDS',
        activa: 1
    }];
    const localCheques = [
        {
            id: 643348,
            cuenta_bancaria_id: 579,
            llave: 'CHQ00000000000298006',
            fecha: null,
            fecha_aplicado: null,
            cheque: '385900',
            valor: 0,
            a_nombre: 'C. IMBERTON, S.A DE C.V.',
            concepto: '***** CHEQUE NO EMITIDO *****',
            cheque_anulado: 0,
            fue_noemitido: 1,
            es_reservado: 1,
            deleted_at: null
        },
        {
            id: 643349,
            cuenta_bancaria_id: 579,
            llave: 'CHQ-DEL-RESERVED',
            fecha: null,
            fecha_aplicado: null,
            cheque: '385901',
            valor: 0,
            a_nombre: 'BORRADO',
            concepto: '***** CHEQUE NO EMITIDO *****',
            cheque_anulado: 0,
            fue_noemitido: 1,
            es_reservado: 1,
            deleted_at: '2026-12-20 10:00:00'
        },
        {
            id: 643350,
            cuenta_bancaria_id: 579,
            llave: 'CHQ-CLOSED-RESERVED',
            fecha: null,
            fecha_aplicado: null,
            cheque: '385800',
            valor: 0,
            a_nombre: 'OLD',
            concepto: '***** CHEQUE NO EMITIDO *****',
            cheque_anulado: 0,
            fue_noemitido: 1,
            es_reservado: 1,
            deleted_at: null
        }
    ];
    const vouchersRows = [
        {
            llave: 'CHQ00000000000298006',
            id_empresa: 'E-1',
            numero_cuenta: '15510057147',
            fecha: '23/12/2026',
            fecha_aplicado: '',
            cheque_anulado: 0,
            cheque: '385900',
            valor: 935.41,
            a_nombre: 'C. IMBERTON, S.A DE C.V.',
            concepto: 'PAGO DE PROVEEDOR CCF#184294',
            es_reservado: 0,
            es_contabilizado: 'N',
            es_pago_contado: 0,
            fue_noemitido: 'S',
            num_partida: ''
        },
        {
            llave: 'CHQ-DEL-RESERVED',
            id_empresa: 'E-1',
            numero_cuenta: '15510057147',
            fecha: '24/12/2026',
            fecha_aplicado: '',
            cheque_anulado: 0,
            cheque: '385901',
            valor: 150,
            a_nombre: 'BORRADO',
            concepto: 'NO DEBE RESUCITAR',
            es_reservado: 0,
            es_contabilizado: 'N',
            es_pago_contado: 0,
            fue_noemitido: 'N',
            num_partida: ''
        },
        {
            llave: 'CHQ-CLOSED-RESERVED',
            id_empresa: 'E-1',
            numero_cuenta: '15510057147',
            fecha: '25/11/2026',
            fecha_aplicado: '',
            cheque_anulado: 0,
            cheque: '385800',
            valor: 200,
            a_nombre: 'OLD',
            concepto: 'PERIODO CERRADO',
            es_reservado: 0,
            es_contabilizado: 'N',
            es_pago_contado: 0,
            fue_noemitido: 'N',
            num_partida: ''
        }
    ];

    const env = createMockEnv({
        accounts,
        remesas: [],
        vouchersRows,
        localCheques,
        closedCutoffs: { 579: '2026-11-30' }
    });

    const dryRes = await syncMissingRrsMovements({
        db: env.db,
        externalDb: env.externalDb,
        withTransaction: env.withTransaction,
        io: env.io,
        user: { id: 3, username: 'tester' },
        cuentaId: 579,
        scope: 'account',
        desde: '2026-11-01',
        hasta: '2026-12-30',
        dryRun: true
    });

    assert.equal(dryRes.missing_found, 1);
    assert.equal(dryRes.cheques.to_update_found, 1);
    assert.equal(dryRes.skipped_closed_period, 1);
    assert.equal(dryRes.items.length, 1);
    assert.equal(dryRes.items[0].sync_action, 'UPDATE_RESERVED');
    assert.equal(dryRes.items[0].documento, '385900');
    assert.equal(dryRes.items[0].cargo, 935.41);
    assert.equal(env.updatedCheques.length, 0);
    assert.equal(env.insertedCheques.length, 0);

    const runRes = await syncMissingRrsMovements({
        db: env.db,
        externalDb: env.externalDb,
        withTransaction: env.withTransaction,
        io: env.io,
        user: { id: 3, username: 'tester' },
        cuentaId: 579,
        scope: 'account',
        desde: '2026-11-01',
        hasta: '2026-12-30',
        dryRun: false
    });

    assert.equal(runRes.inserted, 0);
    assert.equal(runRes.updated, 1);
    assert.equal(runRes.synced_total, 1);
    assert.equal(env.insertedCheques.length, 0);
    assert.equal(env.updatedCheques.length, 1);
    assert.equal(env.updatedCheques[0].id, 643348);
    assert.equal(env.updatedCheques[0].valor, 935.41);
    assert.equal(env.updatedCheques[0].fecha, '2026-12-23');
    assert.equal(env.updatedCheques[0].fue_noemitido, 0);
    assert.equal(env.updatedCheques[0].es_reservado, 0);
    assert.ok(env.auditEntries.some((a) => a.entidad === 'cheques' && a.accion === 'SYNC_RRS_UPDATE_RESERVED' && a.before.valor === 0 && a.after.valor === 935.41));
    assert.ok(env.emittedEvents.some((e) => e.event === 'cheques_updated'));
    assert.ok(env.emittedEvents.some((e) => e.event === 'conciliacion_updated'));

    // Second run must be idempotent
    const secondRun = await syncMissingRrsMovements({
        db: env.db,
        externalDb: env.externalDb,
        withTransaction: env.withTransaction,
        io: env.io,
        user: { id: 3, username: 'tester' },
        cuentaId: 579,
        scope: 'account',
        desde: '2026-11-01',
        hasta: '2026-12-30',
        dryRun: false
    });
    assert.equal(secondRun.inserted, 0);
    assert.equal(secondRun.updated, 0);
    assert.equal(secondRun.synced_total, 0);
});

test('syncMissingRrsMovements validates date ranges and scope limits', async () => {
    await assert.rejects(
        () => syncMissingRrsMovements({
            scope: 'account',
            cuentaId: 1,
            desde: '2026-05-01',
            hasta: '2026-04-01'
        }),
        (err) => err.status === 400
    );

    await assert.rejects(
        () => syncMissingRrsMovements({
            scope: 'all',
            desde: '2024-01-01',
            hasta: '2026-01-01'
        }),
        (err) => err.status === 400
    );

    await assert.rejects(
        () => syncMissingRrsMovements({
            scope: 'account',
            cuentaId: null,
            desde: '2026-04-01',
            hasta: '2026-04-10'
        }),
        (err) => err.status === 400
    );
});

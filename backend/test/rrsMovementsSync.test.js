const test = require('node:test');
const assert = require('node:assert/strict');
const {
    buildCanonicalMovementKey,
    identifyMissingRrsMovements,
    syncMissingRrsMovements
} = require('../services/rrsMovementsSyncService');
const { computeMovementFingerprint } = require('../services/bancosIntegrityService');

function createMockEnv({ accounts, remesas, rrsRows, localRows = [], closedCutoffs = {}, rwqLlaves = [] }) {
    let nextId = 1000;
    const insertedMovements = [];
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
        if (/^INSERT IGNORE INTO rrs_remesas_sync_log/i.test(s)) {
            rwqInserted.push({ rrs_id: params[0], rrs_llave: params[1], mov_id: params[2] });
            return [{ affectedRows: 1 }];
        }
        if (/^INSERT INTO bancos_auditoria_detalle/i.test(s)) {
            auditEntries.push({
                cuenta_bancaria_id: params[0],
                entidad: params[1],
                accion: params[3],
                motivo: params[7],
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
            if (s.includes('WHERE TRIM(numero_cuenta) = ?')) {
                const targetNum = String(params[0]).trim();
                return [rrsRows.filter((r) => String(r.numero_cuenta).trim() === targetNum)];
            }
            return [rrsRows];
        }
    };
    const withTransaction = async (fn) => fn(db);
    const io = {
        emit: (event, payload) => emittedEvents.push({ event, payload })
    };

    return { db, externalDb, withTransaction, io, insertedMovements, auditEntries, rwqInserted, emittedEvents };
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

    // Case 1: 2 identical RRS fee rows, 1 existing local row -> 1 missing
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

    // Case 2: 2 identical RRS rows, 2 existing local rows -> 0 missing
    const res2 = identifyMissingRrsMovements(
        [mkCandidate(1), mkCandidate(2)],
        [
            { id: 50, cuenta_bancaria_id: 10, fecha: '2026-04-05', documento: 'FEE-1', cargo: 1.5, abono: 0, concepto: 'COMISION BANCARIA', deleted_at: null },
            { id: 51, cuenta_bancaria_id: 10, fecha: '2026-04-05', documento: 'FEE-1', cargo: 1.5, abono: 0, concepto: 'COMISION BANCARIA', deleted_at: null }
        ]
    );
    assert.equal(res2.missing.length, 0);
    assert.equal(res2.existing.length, 2);

    // Case 3: soft-deleted local row prevents resurrection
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
        // Closed period row (should be skipped)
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
        // Open period deposit (RRS cargo -> SIPE abono)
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
        // Open period legacy reversed sign (cod_remesa '01' with RRS abono 200 -> SIPE cargo 200, remapped to NC)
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

    // Dry-run must NOT write anything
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

    // Execute sync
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
    assert.equal(revRow.tipo_remesa_id, 102); // NC remapped

    assert.equal(env.rwqInserted.length, 1);
    assert.equal(env.rwqInserted[0].rrs_llave, 'RWQ9001');
    assert.equal(env.auditEntries.length, 1);
    assert.equal(env.auditEntries[0].accion, 'SYNC_RRS_MISSING');
    assert.equal(env.emittedEvents.length, 2);
    assert.equal(env.emittedEvents[0].event, 'movimientos_updated');
    assert.equal(env.emittedEvents[1].event, 'conciliacion_updated');

    // Second run must be idempotent (0 inserted)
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

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
    trimOrEmpty,
    trimOrNull,
    toBoolInt,
    parseRrsDate,
    parseRrsAppliedDate,
    normalizeRrsVoucherFlags,
    resolveSignSafeRemesaCode,
    migrateBanks
} = require('../migrate-bancos');

function createMockDb(initialState = {}) {
    const queries = [];
    const txQueries = [];
    const state = {
        empresas: [...(initialState.empresas || [])],
        bancos: [...(initialState.bancos || [])],
        tipos_cuenta_bancaria: [...(initialState.tipos_cuenta_bancaria || [])],
        tipos_remesas: [...(initialState.tipos_remesas || [])],
        cuentas_bancarias: [...(initialState.cuentas_bancarias || [])],
        movimientos_bancarios: [...(initialState.movimientos_bancarios || [])],
        cheques: [...(initialState.cheques || [])]
    };
    let nextId = 100;

    const handleQuery = async (sql, params = [], targetLog = queries) => {
        targetLog.push({ sql, params });
        const upper = sql.trim().toUpperCase();

        if (upper.startsWith('ALTER TABLE')) {
            return [{ affectedRows: 0 }];
        }
        if (upper === 'SELECT COUNT(*) AS CNT FROM MOVIMIENTOS_BANCARIOS') {
            return [[{ cnt: state.movimientos_bancarios.length }]];
        }
        if (upper === 'SELECT COUNT(*) AS CNT FROM CHEQUES') {
            return [[{ cnt: state.cheques.length }]];
        }
        if (upper.startsWith('SELECT ID, TRIM(CODIGO) AS CODIGO FROM EMPRESAS')) {
            return [state.empresas.map(e => ({ id: e.id, codigo: e.codigo }))];
        }
        if (upper.startsWith('SELECT B.ID, TRIM(E.CODIGO) AS EMP_CODIGO, TRIM(B.CODIGO) AS CODIGO FROM BANCOS')) {
            return [state.bancos.map(b => {
                const emp = state.empresas.find(e => e.id === b.empresa_id);
                return { id: b.id, emp_codigo: emp?.codigo || '', codigo: b.codigo };
            })];
        }
        if (upper.startsWith('SELECT T.ID, TRIM(E.CODIGO) AS EMP_CODIGO, TRIM(T.CODIGO) AS CODIGO FROM TIPOS_CUENTA_BANCARIA')) {
            return [state.tipos_cuenta_bancaria.map(t => {
                const emp = state.empresas.find(e => e.id === t.empresa_id);
                return { id: t.id, emp_codigo: emp?.codigo || '', codigo: t.codigo };
            })];
        }
        if (upper.startsWith('SELECT R.ID, TRIM(E.CODIGO) AS EMP_CODIGO, TRIM(R.CODIGO) AS CODIGO FROM TIPOS_REMESAS')) {
            return [state.tipos_remesas.map(r => {
                const emp = state.empresas.find(e => e.id === r.empresa_id);
                return { id: r.id, emp_codigo: emp?.codigo || '', codigo: r.codigo };
            })];
        }
        if (upper.startsWith('SELECT C.ID, TRIM(E.CODIGO) AS EMP_CODIGO, TRIM(C.NUMERO) AS NUMERO FROM CUENTAS_BANCARIAS')) {
            return [state.cuentas_bancarias.map(c => {
                const emp = state.empresas.find(e => e.id === c.empresa_id);
                return { id: c.id, emp_codigo: emp?.codigo || '', numero: c.numero };
            })];
        }

        if (upper.startsWith('INSERT INTO EMPRESAS')) {
            const [codigo, nombre] = params;
            const existing = state.empresas.find(e => e.codigo === codigo);
            if (existing) {
                existing.nombre = nombre;
                return [{ insertId: existing.id }];
            }
            const row = { id: nextId++, codigo, nombre };
            state.empresas.push(row);
            return [{ insertId: row.id }];
        }
        if (upper.startsWith('SELECT ID FROM EMPRESAS WHERE CODIGO = ?')) {
            const existing = state.empresas.find(e => e.codigo === params[0]);
            return [existing ? [{ id: existing.id }] : []];
        }

        for (const table of ['bancos', 'tipos_cuenta_bancaria', 'tipos_remesas']) {
            if (upper.startsWith(`INSERT INTO ${table.toUpperCase()}`)) {
                const [empresa_id, codigo, descripcion] = params;
                const existing = state[table].find(r => r.empresa_id === empresa_id && r.codigo === codigo);
                if (existing) {
                    existing.descripcion = descripcion;
                    return [{ insertId: existing.id }];
                }
                const row = { id: nextId++, empresa_id, codigo, descripcion };
                state[table].push(row);
                return [{ insertId: row.id }];
            }
            if (upper.startsWith(`INSERT IGNORE INTO ${table.toUpperCase()}`)) {
                const [empresa_id, codigo, descripcion] = params;
                const existing = state[table].find(r => r.empresa_id === empresa_id && r.codigo === codigo);
                if (!existing) {
                    state[table].push({ id: nextId++, empresa_id, codigo, descripcion });
                }
                return [{ affectedRows: existing ? 0 : 1 }];
            }
            if (upper.startsWith(`SELECT ID FROM ${table.toUpperCase()} WHERE EMPRESA_ID = ? AND CODIGO = ?`)) {
                const existing = state[table].find(r => r.empresa_id === params[0] && r.codigo === params[1]);
                return [existing ? [{ id: existing.id }] : []];
            }
        }

        if (upper.startsWith('SELECT ID FROM CUENTAS_BANCARIAS WHERE EMPRESA_ID = ? AND TRIM(NUMERO) = ?')) {
            const existing = state.cuentas_bancarias.find(
                c => c.empresa_id === params[0] && String(c.numero).trim() === String(params[1]).trim()
            );
            return [existing ? [{ id: existing.id }] : []];
        }
        if (upper.startsWith('UPDATE CUENTAS_BANCARIAS SET')) {
            const [banco_id, tipo_cuenta_id, numero, nombre, cod_cta, activa, orden, saldo_inicial, id] = params;
            const existing = state.cuentas_bancarias.find(c => c.id === id);
            if (existing) {
                Object.assign(existing, { banco_id, tipo_cuenta_id, numero, nombre, cod_cta, activa, orden, saldo_inicial });
            }
            return [{ affectedRows: existing ? 1 : 0 }];
        }
        if (upper.startsWith('INSERT INTO CUENTAS_BANCARIAS')) {
            const [empresa_id, banco_id, tipo_cuenta_id, numero, nombre, cod_cta, activa, orden, saldo_inicial] = params;
            const row = { id: nextId++, empresa_id, banco_id, tipo_cuenta_id, numero, nombre, cod_cta, activa, orden, saldo_inicial };
            state.cuentas_bancarias.push(row);
            return [{ insertId: row.id }];
        }

        if (upper === 'DELETE FROM MOVIMIENTOS_BANCARIOS') {
            state.movimientos_bancarios = [];
            return [{ affectedRows: 1 }];
        }
        if (upper === 'DELETE FROM CHEQUES') {
            state.cheques = [];
            return [{ affectedRows: 1 }];
        }

        if (upper.startsWith('INSERT INTO MOVIMIENTOS_BANCARIOS')) {
            if (initialState.failOnMovInsert) {
                throw new Error('Simulated insert failure');
            }
            const width = 14;
            for (let i = 0; i < params.length; i += width) {
                state.movimientos_bancarios.push(params.slice(i, i + width));
            }
            return [{ affectedRows: params.length / width }];
        }
        if (upper.startsWith('INSERT INTO CHEQUES')) {
            if (initialState.failOnChequeInsert) {
                throw new Error('Simulated cheque insert failure');
            }
            const width = 15;
            for (let i = 0; i < params.length; i += width) {
                state.cheques.push(params.slice(i, i + width));
            }
            return [{ affectedRows: params.length / width }];
        }

        throw new Error(`Unexpected SQL in mock db: ${sql}`);
    };

    const db = {
        query: (sql, params) => handleQuery(sql, params, queries)
    };

    const withTransaction = async (cb) => {
        const snapshot = JSON.parse(JSON.stringify(state));
        const conn = {
            query: (sql, params) => handleQuery(sql, params, txQueries)
        };
        try {
            return await cb(conn);
        } catch (err) {
            state.movimientos_bancarios = snapshot.movimientos_bancarios;
            state.cheques = snapshot.cheques;
            throw err;
        }
    };

    return { db, withTransaction, state, queries, txQueries };
}

function createMockExternalDb(data = {}) {
    return {
        async query(sql) {
            const upper = sql.toUpperCase();
            if (upper.includes('FROM EMPRESAS_MAYORES')) return [data.empresas || []];
            if (upper.includes('FROM BANCOS')) return [data.bancos || []];
            if (upper.includes('FROM TIPOS_CUENTA_BANCARIA')) return [data.tiposCuenta || []];
            if (upper.includes('FROM TIPOS_REMESAS')) return [data.tiposRemesas || []];
            if (upper.includes('FROM CUENTAS_BANCARIAS')) return [data.cuentas || []];
            if (upper.includes('FROM MOVIMIENTOS_BANCARIOS')) return [data.movimientos || []];
            if (upper.includes('FROM VOUCHERS')) return [data.vouchers || []];
            throw new Error(`Unexpected SQL in mock externalDb: ${sql}`);
        }
    };
}

const silentLogger = { log() {}, warn() {}, error() {} };

describe('migrate-bancos helpers', () => {
    it('trims strings safely', () => {
        assert.equal(trimOrEmpty('  001  '), '001');
        assert.equal(trimOrEmpty(null), '');
        assert.equal(trimOrNull('   '), null);
        assert.equal(trimOrNull(' 123 '), '123');
    });

    it('normalizes boolean flags to 1 or 0', () => {
        assert.equal(toBoolInt('S'), 1);
        assert.equal(toBoolInt('s'), 1);
        assert.equal(toBoolInt(1), 1);
        assert.equal(toBoolInt(true), 1);
        assert.equal(toBoolInt('N'), 0);
        assert.equal(toBoolInt(0), 0);
        assert.equal(toBoolInt(null), 0);
    });

    it('parses DD/MM/YYYY, D/M/YYYY, YYYY-MM-DD, Date, and rejects invalid dates', () => {
        assert.equal(parseRrsDate('26/11/2026'), '2026-11-26');
        assert.equal(parseRrsDate('8/2/2021'), '2021-02-08');
        assert.equal(parseRrsDate('2026-05-09'), '2026-05-09');
        assert.equal(parseRrsDate(new Date(Date.UTC(2026, 0, 15))), '2026-01-15');
        assert.equal(parseRrsDate(''), null);
        assert.equal(parseRrsDate(null), null);
        assert.equal(parseRrsDate('00/00/0000'), null);
        assert.equal(parseRrsDate('31/02/2026'), null);
    });

    it('normalizes legacy fue_noemitido and es_reservado flags only on non-voided positive-value vouchers', () => {
        assert.deepEqual(
            normalizeRrsVoucherFlags({ cheque_anulado: 0, valor: 250, fue_noemitido: 'S', es_reservado: 0 }),
            { chequeAnulado: 0, fueNoEmitido: 0, esReservado: 0, normalizedNoEmitido: true, normalizedReservado: false }
        );
        assert.deepEqual(
            normalizeRrsVoucherFlags({ cheque_anulado: 0, valor: 770.19, fue_noemitido: 'N', es_reservado: 1 }),
            { chequeAnulado: 0, fueNoEmitido: 0, esReservado: 0, normalizedNoEmitido: false, normalizedReservado: true }
        );
        assert.deepEqual(
            normalizeRrsVoucherFlags({ cheque_anulado: 0, valor: 0, fue_noemitido: 'S', es_reservado: 1 }),
            { chequeAnulado: 0, fueNoEmitido: 1, esReservado: 1, normalizedNoEmitido: false, normalizedReservado: false }
        );
        assert.deepEqual(
            normalizeRrsVoucherFlags({ cheque_anulado: 1, valor: 100, fue_noemitido: 'S', es_reservado: 1 }),
            { chequeAnulado: 1, fueNoEmitido: 1, esReservado: 1, normalizedNoEmitido: false, normalizedReservado: false }
        );
    });

    it('normalizes malformed 3-digit year and future-typo fecha_aplicado values', () => {
        assert.deepEqual(parseRrsAppliedDate('', '2026-11-20', '2026-11-30'), { value: null, normalized: false });
        assert.deepEqual(parseRrsAppliedDate(null, '2026-11-20', '2026-11-30'), { value: null, normalized: false });
        assert.deepEqual(parseRrsAppliedDate('26/11/2026', '2026-11-20', '2026-11-30'), { value: '2026-11-26', normalized: false });
        assert.deepEqual(parseRrsAppliedDate('11/12/015', '2015-11-11', '2026-11-30'), { value: '2015-11-11', normalized: true });
        assert.deepEqual(parseRrsAppliedDate('16/04/208', '2018-04-14', '2026-11-30'), { value: '2018-04-14', normalized: true });
        assert.deepEqual(parseRrsAppliedDate('05/09/5017', '2017-09-05', '2026-11-30'), { value: '2017-09-05', normalized: true });
        assert.deepEqual(parseRrsAppliedDate('07/12/2047', '2017-12-07', '2026-11-30'), { value: '2017-12-07', normalized: true });
        assert.deepEqual(parseRrsAppliedDate('17/12/2026', '2026-11-17', '2026-11-30'), { value: '2026-11-17', normalized: true });
        assert.deepEqual(parseRrsAppliedDate('17/12/2026', '2026-12-17', '2026-11-30'), { value: '2026-12-17', normalized: false });
    });
});

describe('migrateBanks', () => {
    const sampleRrs = {
        empresas: [
            { id: 'E-1', nombre: 'EMPRESA UNO' },
            { id: 'E-6', nombre: 'ANDELSA' }
        ],
        bancos: [
            { id: '01', id_empresa: 'E-1', descripcion: 'PROMERICA' },
            { id: '02', id_empresa: 'E-6', descripcion: 'HIPOTECARIO' }
        ],
        tiposCuenta: [
            { id: '01', id_empresa: 'E-1', descripcion: 'CORRIENTE' },
            { id: '02', id_empresa: 'E-1', descripcion: 'AHORRO' },
            { id: '01', id_empresa: 'E-6', descripcion: 'CORRIENTE' }
        ],
        tiposRemesas: [
            { id: '01', id_empresa: 'E-1', descripcion: 'REMESA' },
            { id: '02', id_empresa: 'E-6', descripcion: 'NOTA DE CARGO' }
        ],
        cuentas: [
            { corr: 1, id_empresa: 'E-1', numero: '100-1', nombre: 'CTA 1', cod_banco: '01', cod_tipo: '01', cod_cta: '1102', activa: 'S', orden: 1, saldo_inicial: 44790.76 },
            { corr: 2, id_empresa: 'E-6', numero: '200-2', nombre: 'CTA E6', cod_banco: '02', cod_tipo: '02', cod_cta: '1103', activa: 'S', orden: 2, saldo_inicial: 8914.29 }
        ],
        movimientos: [
            // RRS inflow: cargo=500, abono=0 -> SIPE must store cargo=0, abono=500; future-typo applied date -> normalized
            { id: 1, llave: 'M1', id_empresa: 'E-1', numero_cuenta: '100-1', fecha: '26/11/2026', fecha_aplicado: '05/09/5017', documento: 'D1', concepto: 'REMESA', monto: 500, cargo: 500, abono: 0, cod_remesa: '01', cod_cta: '1102', es_contabilizado: 'S', num_partida: 'P1' },
            // RRS outflow with empty id_empresa -> rescued by unique numero_cuenta '200-2' and swapped to cargo=100, abono=0
            { id: 2, llave: 'M2', id_empresa: '', numero_cuenta: '200-2', fecha: '8/2/2021', fecha_aplicado: '9/2/2021', documento: 'D2', concepto: 'CARGO E6', monto: 100, cargo: 0, abono: 100, cod_remesa: '02', cod_cta: '', es_contabilizado: 'N', num_partida: '' },
            // True orphan (unknown account)
            { id: 3, llave: 'M3', id_empresa: 'E-9', numero_cuenta: '999', fecha: '26/11/2026', fecha_aplicado: '', documento: 'D3', concepto: 'ORPHAN', monto: 10, cargo: 10, abono: 0, cod_remesa: '', cod_cta: '', es_contabilizado: 'N', num_partida: '' }
        ],
        vouchers: [
            // Paid cheque with legacy fue_noemitido='S', mismatched id_empresa, and 3-digit year fecha_aplicado -> rescued & normalized
            { id_empresa: 'E-6', llave: 'CHQ1', fecha: '25/11/2026', cheque_anulado: 0, numero_cuenta: '100-1', cheque: '1001', valor: 250, a_nombre: 'PROVEEDOR', fecha_aplicado: '11/12/015', concepto: 'PAGO', es_reservado: 0, es_contabilizado: 'S', es_pago_contado: 0, fue_noemitido: 'S', num_partida: 'P2' },
            // Paid cheque with legacy es_reservado=1 and valor > 0 -> normalized
            { id_empresa: 'E-1', llave: 'CHQ2', fecha: '26/11/2026', cheque_anulado: 0, numero_cuenta: '100-1', cheque: '1002', valor: 770.19, a_nombre: 'TESORERIA', fecha_aplicado: '26/11/2026', concepto: 'PAGO 2', es_reservado: 1, es_contabilizado: 'N', es_pago_contado: 0, fue_noemitido: 'N', num_partida: '' },
            // Zero-value reserved voucher without date -> keeps es_reservado=1, fue_noemitido=1, fecha=null
            { id_empresa: 'E-6', llave: 'CHQ3', fecha: null, cheque_anulado: 0, numero_cuenta: '200-2', cheque: '2001', valor: 0, a_nombre: '', fecha_aplicado: '', concepto: 'RESERVADO', es_reservado: 1, es_contabilizado: 'N', es_pago_contado: 0, fue_noemitido: 'S', num_partida: '' }
        ]
    };

    it('standardizes cargo/abono signs, migrates saldo_inicial, normalizes legacy voucher flags, rescues unique accounts, and cleans on rerun', async () => {
        const mock = createMockDb({
            empresas: [{ id: 50, codigo: 'E-1', nombre: 'EMPRESA UNO' }],
            bancos: [{ id: 726, empresa_id: 50, codigo: '15', descripcion: 'BANCOVI' }],
            movimientos_bancarios: [['stale-1'], ['stale-2']],
            cheques: [['stale-chq-1']]
        });
        const externalDb = createMockExternalDb(sampleRrs);

        const result = await migrateBanks({
            db: mock.db,
            externalDb,
            withTransaction: mock.withTransaction,
            batchSize: 1,
            logger: silentLogger,
            referenceDate: '2026-11-30'
        });

        assert.equal(result.before.movimientos, 2);
        assert.equal(result.before.cheques, 1);
        assert.equal(result.after.movimientos, 2);
        assert.equal(result.after.cheques, 3);
        assert.equal(result.movements.rescuedByAccount, 1);
        assert.equal(result.movements.normalizedAppliedDates, 1);
        assert.equal(result.movements.skippedOrphan, 1);
        assert.equal(result.cheques.rescuedByAccount, 1);
        assert.equal(result.cheques.normalizedNoEmitido, 1);
        assert.equal(result.cheques.normalizedReservado, 1);
        assert.equal(result.cheques.normalizedAppliedDates, 1);
        assert.equal(result.cheques.nullDates, 1);
        assert.equal(result.catalogs.autoHealedCatalogs, 1);

        // Verify saldo_inicial persisted on cuentas_bancarias
        const cta1 = mock.state.cuentas_bancarias.find(c => c.numero === '100-1');
        const cta2 = mock.state.cuentas_bancarias.find(c => c.numero === '200-2');
        assert.equal(cta1.saldo_inicial, 44790.76);
        assert.equal(cta2.saldo_inicial, 8914.29);

        // Verify cargo <-> abono swap + normalized fecha_aplicado + SHA-256 fingerprint on movimientos_bancarios
        // Row format: [empresaId, cuentaId, fecha, fechaAplicado, doc, conc, monto, cargo, abono, remesaId, codCta, esCont, numPartida, fingerprint]
        const [mov1, mov2] = mock.state.movimientos_bancarios;
        assert.equal(mov1[3], '2026-11-26'); // normalized from 05/09/5017 -> dbFecha
        assert.equal(mov1[7], 0);     // cargo = 0
        assert.equal(mov1[8], 500);   // abono = 500 (from RRS cargo=500)
        assert.match(mov1[13], /^[a-f0-9]{64}$/);
        assert.equal(mov2[7], 100);   // cargo = 100 (from RRS abono=100)
        assert.equal(mov2[8], 0);     // abono = 0
        assert.ok(mov2[9] !== null);  // remesaId resolved via rescued E-6 empCode

        // Verify cheque flag normalization: [emp, cta, llave, fecha, anulado, chq, valor, a_nom, app, conc, es_res, es_cont, es_contado, fue_noem, part]
        const chq1 = mock.state.cheques.find(c => c[2] === 'CHQ1');
        const chq2 = mock.state.cheques.find(c => c[2] === 'CHQ2');
        const chq3 = mock.state.cheques.find(c => c[2] === 'CHQ3');
        assert.equal(chq1[0], 50); // rescued to E-1 (id=50)
        assert.equal(chq1[8], '2026-11-25'); // normalized from 11/12/015 -> dbFecha
        assert.equal(chq1[13], 0); // fue_noemitido normalized to 0
        assert.equal(chq2[10], 0); // es_reservado normalized to 0
        assert.equal(chq3[10], 1); // zero-value reserved kept at 1
        assert.equal(chq3[13], 1); // zero-value fue_noemitido kept at 1

        // Local-only catalog entry (BANCOVI) is preserved
        assert.ok(mock.state.bancos.some(b => b.codigo === '15' && b.descripcion === 'BANCOVI'));

        // Never deletes catalog tables
        const allDeletes = [...mock.queries, ...mock.txQueries].filter(q => q.sql.toUpperCase().startsWith('DELETE'));
        assert.deepEqual(
            allDeletes.map(q => q.sql),
            ['DELETE FROM movimientos_bancarios', 'DELETE FROM cheques']
        );

        // Re-running replaces everything cleanly without duplicating rows or accounts
        const accountCountBeforeRerun = mock.state.cuentas_bancarias.length;
        const secondRun = await migrateBanks({
            db: mock.db,
            externalDb,
            withTransaction: mock.withTransaction,
            batchSize: 10,
            logger: silentLogger
        });
        assert.equal(secondRun.before.movimientos, 2);
        assert.equal(secondRun.after.movimientos, 2);
        assert.equal(mock.state.movimientos_bancarios.length, 2);
        assert.equal(mock.state.cheques.length, 3);
        assert.equal(mock.state.cuentas_bancarias.length, accountCountBeforeRerun);
    });

    it('performs zero write operations in dryRun mode', async () => {
        const mock = createMockDb({
            empresas: [{ id: 50, codigo: 'E-1', nombre: 'EMPRESA UNO' }],
            movimientos_bancarios: [['existing-mov']],
            cheques: [['existing-chq']]
        });
        const externalDb = createMockExternalDb(sampleRrs);

        const result = await migrateBanks({
            dryRun: true,
            db: mock.db,
            externalDb,
            withTransaction: mock.withTransaction,
            logger: silentLogger
        });

        assert.equal(result.dryRun, true);
        assert.equal(result.movements.prepared, 2);
        assert.equal(result.movements.rescuedByAccount, 1);
        assert.equal(result.cheques.prepared, 3);
        assert.equal(result.cheques.rescuedByAccount, 1);
        assert.equal(mock.txQueries.length, 0);
        const writeQueries = mock.queries.filter(q => /^(INSERT|UPDATE|DELETE|ALTER|DROP|TRUNCATE)/i.test(q.sql.trim()));
        assert.equal(writeQueries.length, 0);
        assert.equal(mock.state.movimientos_bancarios.length, 1);
        assert.equal(mock.state.cheques.length, 1);
    });

    it('aborts without deleting local data if RRS returns zero empresas_mayores', async () => {
        const mock = createMockDb({
            movimientos_bancarios: [['keep-me']],
            cheques: [['keep-chq']]
        });
        const externalDb = createMockExternalDb({ empresas: [] });

        await assert.rejects(
            () => migrateBanks({
                db: mock.db,
                externalDb,
                withTransaction: mock.withTransaction,
                logger: silentLogger
            }),
            /empresas_mayores/
        );

        assert.equal(mock.state.movimientos_bancarios.length, 1);
        assert.equal(mock.state.cheques.length, 1);
    });

    it('rolls back movimientos_bancarios and cheques if an insert fails mid-transaction', async () => {
        const mock = createMockDb({
            movimientos_bancarios: [['original-mov']],
            cheques: [['original-chq']],
            failOnChequeInsert: true
        });
        const externalDb = createMockExternalDb(sampleRrs);

        await assert.rejects(
            () => migrateBanks({
                db: mock.db,
                externalDb,
                withTransaction: mock.withTransaction,
                logger: silentLogger
            }),
            /Simulated cheque insert failure/
        );

        assert.deepEqual(mock.state.movimientos_bancarios, [['original-mov']]);
        assert.deepEqual(mock.state.cheques, [['original-chq']]);
    });

    it('remaps sign-conflicting legacy movement codes to stay compatible with sign-guard triggers', () => {
        for (const code of ['01', 'RM', '03', 'NA']) {
            assert.deepEqual(resolveSignSafeRemesaCode(code, 1992.64, 0), { code: 'NC', remapped: true });
        }
        for (const code of ['02', 'NC', 'CH']) {
            assert.deepEqual(resolveSignSafeRemesaCode(code, 0, 250.5), { code: 'NA', remapped: true });
        }
        assert.deepEqual(resolveSignSafeRemesaCode('01', 0, 500), { code: '01', remapped: false });
        assert.deepEqual(resolveSignSafeRemesaCode('NC', 500, 0), { code: 'NC', remapped: false });
        assert.deepEqual(resolveSignSafeRemesaCode('TR', 100, 0), { code: 'TR', remapped: false });
        assert.deepEqual(resolveSignSafeRemesaCode('TR', 0, 100), { code: 'TR', remapped: false });
    });
});

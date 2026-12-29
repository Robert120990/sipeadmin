const { getDb, getExternalDb, withTransaction } = require('../db');
const { getElSalvadorTodayYMD } = require('../utils/dateSv');
const {
    round2,
    parseStrictDBDate,
    computeMovementFingerprint,
    isDateInClosedPeriod,
    recordBankAudit,
    emitBankUpdate
} = require('./bancosIntegrityService');
const {
    trimOrEmpty,
    trimOrNull,
    toBoolInt,
    parseRrsDate,
    parseRrsAppliedDate,
    resolveSignSafeRemesaCode
} = require('../migrate-bancos');

const MAX_DAYS_ALL_ACCOUNTS = 366;
const MAX_DAYS_SINGLE_ACCOUNT = 730;
const MAX_PREVIEW_ITEMS = 500;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

function createHttpError(status, message) {
    const err = new Error(message);
    err.status = status;
    return err;
}

function normalizeUpperCollapsed(val, maxLen = null) {
    const text = String(val || '').trim().toUpperCase().replace(/\s+/g, ' ');
    return maxLen ? text.slice(0, maxLen) : text;
}

function diffDaysInclusive(desdeYmd, hastaYmd) {
    const [y1, m1, d1] = desdeYmd.split('-').map(Number);
    const [y2, m2, d2] = hastaYmd.split('-').map(Number);
    const t1 = Date.UTC(y1, m1 - 1, d1);
    const t2 = Date.UTC(y2, m2 - 1, d2);
    return Math.round((t2 - t1) / MS_PER_DAY);
}

function formatAccountLabel(acc) {
    if (!acc) return '';
    const bank = acc.banco_nombre ? `[${acc.banco_nombre}] ` : '';
    const name = acc.nombre || '';
    const num = acc.numero || '';
    return `${bank}${name}${num ? ` - (${num})` : ''}`.trim();
}

/**
 * Builds a deterministic canonical match key aligned with computeMovementFingerprint.
 */
function buildCanonicalMovementKey({ cuentaBancariaId, fecha, documento, cargo, abono, concepto }) {
    const cta = String(Number(cuentaBancariaId) || 0);
    const f = parseStrictDBDate(fecha) || String(fecha || '').trim().slice(0, 10);
    const doc = normalizeUpperCollapsed(documento);
    const c = round2(cargo || 0).toFixed(2);
    const a = round2(abono || 0).toFixed(2);
    const conc = normalizeUpperCollapsed(concepto, 140);
    return `${cta}|${f}|${doc}|${c}|${a}|${conc}`;
}

/**
 * Classifies prepared RRS movement candidates against existing local rows using
 * multiplicity counting so legitimate duplicate bank fees are preserved accurately
 * while soft-deleted local rows (deleted_at IS NOT NULL) are never resurrected.
 */
function identifyMissingRrsMovements(rrsCandidates = [], existingLocalRows = [], syncedRwqLlavesSet = new Set()) {
    const existingCounts = new Map();
    const existingFingerprints = new Map();

    for (const row of existingLocalRows) {
        const key = buildCanonicalMovementKey({
            cuentaBancariaId: row.cuenta_bancaria_id,
            fecha: row.fecha,
            documento: row.documento,
            cargo: row.cargo,
            abono: row.abono,
            concepto: row.concepto
        });
        existingCounts.set(key, (existingCounts.get(key) || 0) + 1);

        const fp = trimOrEmpty(row.fingerprint);
        if (fp) {
            existingFingerprints.set(fp, (existingFingerprints.get(fp) || 0) + 1);
        }
    }

    const sortedCandidates = rrsCandidates.slice().sort((a, b) => {
        const dateCmp = String(a.fecha || '').localeCompare(String(b.fecha || ''));
        if (dateCmp !== 0) return dateCmp;
        return Number(a.rrs_id || 0) - Number(b.rrs_id || 0);
    });

    const missing = [];
    const existing = [];

    for (const cand of sortedCandidates) {
        const llave = trimOrEmpty(cand.llave);
        if (llave && syncedRwqLlavesSet && syncedRwqLlavesSet.has(llave)) {
            existing.push({ candidate: cand, reason: 'already_synced_rwq' });
            continue;
        }

        const keyCount = existingCounts.get(cand.match_key) || 0;
        if (keyCount > 0) {
            existingCounts.set(cand.match_key, keyCount - 1);
            if (cand.fingerprint) {
                const fpCount = existingFingerprints.get(cand.fingerprint) || 0;
                if (fpCount > 0) {
                    existingFingerprints.set(cand.fingerprint, fpCount - 1);
                }
            }
            existing.push({ candidate: cand, reason: 'already_exists' });
            continue;
        }

        const fpCount = cand.fingerprint ? (existingFingerprints.get(cand.fingerprint) || 0) : 0;
        if (fpCount > 0) {
            existingFingerprints.set(cand.fingerprint, fpCount - 1);
            existing.push({ candidate: cand, reason: 'already_exists_fingerprint' });
            continue;
        }

        missing.push(cand);
    }

    return { missing, existing };
}

function buildRemesaResolver(remesaRows = []) {
    const remesaMap = new Map();
    for (const r of remesaRows) {
        const empId = Number(r.empresa_id);
        const code = trimOrEmpty(r.codigo).toUpperCase();
        if (empId && code) {
            remesaMap.set(`${empId}:${code}`, Number(r.id));
        }
    }

    return (empresaId, safeCode) => {
        const empId = Number(empresaId);
        const code = trimOrEmpty(safeCode).toUpperCase();
        if (!code) return null;
        if (remesaMap.has(`${empId}:${code}`)) return remesaMap.get(`${empId}:${code}`);
        if (code === 'NC' && remesaMap.has(`${empId}:02`)) return remesaMap.get(`${empId}:02`);
        if (code === 'NA' && remesaMap.has(`${empId}:03`)) return remesaMap.get(`${empId}:03`);
        if (code === 'RM' && remesaMap.has(`${empId}:01`)) return remesaMap.get(`${empId}:01`);
        return null;
    };
}

function buildAccountLookups(accountRows = []) {
    const byCompanyAndNumber = new Map();
    const byNumberList = new Map();
    const byId = new Map();

    for (const row of accountRows) {
        const acc = {
            id: Number(row.id),
            empresa_id: Number(row.empresa_id),
            empresa_codigo: trimOrEmpty(row.empresa_codigo),
            empresa_nombre: trimOrEmpty(row.empresa_nombre),
            banco_nombre: trimOrEmpty(row.banco_nombre),
            numero: trimOrEmpty(row.numero),
            nombre: trimOrEmpty(row.nombre),
            activa: Boolean(row.activa)
        };
        acc.label = formatAccountLabel(acc);
        byId.set(acc.id, acc);

        if (acc.empresa_codigo && acc.numero) {
            byCompanyAndNumber.set(`${acc.empresa_codigo}:${acc.numero}`, acc);
        }
        if (acc.numero) {
            if (!byNumberList.has(acc.numero)) {
                byNumberList.set(acc.numero, []);
            }
            byNumberList.get(acc.numero).push(acc);
        }
    }

    const byUniqueNumber = new Map();
    for (const [num, list] of byNumberList.entries()) {
        if (list.length === 1) {
            byUniqueNumber.set(num, list[0]);
        } else {
            const active = list.filter((x) => x.activa);
            if (active.length === 1) {
                byUniqueNumber.set(num, active[0]);
            }
        }
    }

    return {
        byId,
        resolve(rawEmpCode, rawNumCuenta) {
            const empCode = trimOrEmpty(rawEmpCode);
            const num = trimOrEmpty(rawNumCuenta);
            if (!num) return null;
            if (empCode && byCompanyAndNumber.has(`${empCode}:${num}`)) {
                return byCompanyAndNumber.get(`${empCode}:${num}`);
            }
            if (byUniqueNumber.has(num)) {
                return byUniqueNumber.get(num);
            }
            return null;
        }
    };
}

function serializeItem(cand) {
    return {
        rrs_id: cand.rrs_id,
        llave: cand.llave || null,
        cuenta_bancaria_id: cand.cuenta_bancaria_id,
        cuenta_label: cand.cuenta_label,
        numero_cuenta: cand.numero_cuenta,
        fecha: cand.fecha,
        fecha_aplicado: cand.fecha_aplicado,
        tipo_codigo: cand.tipo_codigo,
        documento: cand.documento,
        concepto: cand.concepto,
        cargo: cand.cargo,
        abono: cand.abono,
        monto: cand.monto,
        remapped_sign: cand.remapped_sign
    };
}

function isNoSuchTableError(err) {
    return Boolean(err && (err.code === 'ER_NO_SUCH_TABLE' || err.errno === 1146));
}

async function loadSyncedRwqLlaves(dbOrConn, desde, hasta) {
    const llaves = new Set();
    try {
        const [rows] = await dbOrConn.query(
            `SELECT rrs_llave FROM rrs_remesas_sync_log
             WHERE status IN ('INSERTED', 'LINKED_EXISTING')
               AND fecha BETWEEN ? AND ?`,
            [desde, hasta]
        );
        for (const r of (rows || [])) {
            const k = trimOrEmpty(r.rrs_llave);
            if (k) llaves.add(k);
        }
    } catch (err) {
        if (!isNoSuchTableError(err)) {
            throw err;
        }
    }
    return llaves;
}

async function getLockedDateForAccount(dbOrConn, accountId) {
    const check = await isDateInClosedPeriod(dbOrConn, accountId, []);
    return check && check.lockedDate ? check.lockedDate : null;
}

function isCandidateInClosedPeriod(cand, lockedDate) {
    if (!lockedDate) return false;
    if (cand.fecha && cand.fecha <= lockedDate) return true;
    if (cand.fecha_aplicado && cand.fecha_aplicado <= lockedDate) return true;
    return false;
}

/**
 * Incrementally synchronizes missing bank movements from external RRS
 * (db_system_rrs.movimientos_bancarios) into SIPE Admin (db_sipe_admin.movimientos_bancarios).
 *
 * Guarantees:
 *  - Read-only SELECT queries against external RRS.
 *  - Never deletes, overwrites, or resurrects soft-deleted rows (deleted_at IS NOT NULL).
 *  - Multiplicity-aware deduplication prevents duplicating valid rows or skipping a second identical fee.
 *  - Respects closed reconciliation periods and MySQL sign-guard triggers.
 *  - Re-validates inside a per-account transaction with FOR UPDATE locking to avoid concurrent double-inserts.
 */
async function syncMissingRrsMovements(options = {}) {
    const startedAt = Date.now();
    const scope = String(options.scope || 'account').trim().toLowerCase() === 'all' ? 'all' : 'account';
    const dryRun = Boolean(options.dryRun);
    const desde = parseStrictDBDate(options.desde);
    const hasta = parseStrictDBDate(options.hasta);
    const referenceDate = parseStrictDBDate(options.referenceDate) || getElSalvadorTodayYMD();

    if (!desde || !hasta) {
        throw createHttpError(400, 'Debe indicar un rango de fechas válido (desde y hasta).');
    }
    if (desde > hasta) {
        throw createHttpError(400, 'La fecha inicial no puede ser mayor que la fecha final.');
    }

    const daySpan = diffDaysInclusive(desde, hasta);
    if (scope === 'all' && daySpan > MAX_DAYS_ALL_ACCOUNTS) {
        throw createHttpError(
            400,
            `Para sincronizar todas las cuentas el rango máximo permitido es de ${MAX_DAYS_ALL_ACCOUNTS} días.`
        );
    }
    if (scope === 'account' && daySpan > MAX_DAYS_SINGLE_ACCOUNT) {
        throw createHttpError(
            400,
            `Para una cuenta individual el rango máximo permitido es de ${MAX_DAYS_SINGLE_ACCOUNT} días.`
        );
    }

    let parsedCuentaId = null;
    if (scope === 'account') {
        parsedCuentaId = parseInt(options.cuentaId, 10);
        if (!Number.isInteger(parsedCuentaId) || parsedCuentaId <= 0) {
            throw createHttpError(400, 'Debe seleccionar una cuenta bancaria válida.');
        }
    }

    const db = options.db || getDb();
    if (!db || typeof db.query !== 'function') {
        throw createHttpError(500, 'Base de datos principal no disponible.');
    }
    const externalDb = options.externalDb || (await getExternalDb());
    if (!externalDb || typeof externalDb.query !== 'function') {
        throw createHttpError(503, 'Base de datos externa RRS no disponible.');
    }
    const runInTransaction = options.withTransaction || withTransaction;
    const io = options.io;
    const user = options.user || null;
    const ipAddress = options.ipAddress || null;

    // 1. Load target bank account(s) and remesa type catalog from SIPE Admin
    const accountSql = scope === 'account'
        ? `SELECT cb.id, cb.empresa_id, TRIM(e.codigo) AS empresa_codigo, e.nombre AS empresa_nombre,
                  b.descripcion AS banco_nombre, TRIM(cb.numero) AS numero, cb.nombre, cb.activa
           FROM cuentas_bancarias cb
           LEFT JOIN empresas e ON cb.empresa_id = e.id
           LEFT JOIN bancos b ON cb.banco_id = b.id
           WHERE cb.id = ?
           LIMIT 1`
        : `SELECT cb.id, cb.empresa_id, TRIM(e.codigo) AS empresa_codigo, e.nombre AS empresa_nombre,
                  b.descripcion AS banco_nombre, TRIM(cb.numero) AS numero, cb.nombre, cb.activa
           FROM cuentas_bancarias cb
           LEFT JOIN empresas e ON cb.empresa_id = e.id
           LEFT JOIN bancos b ON cb.banco_id = b.id
           WHERE cb.activa = TRUE`;

    const [accountRows] = await db.query(accountSql, scope === 'account' ? [parsedCuentaId] : []);
    if (!accountRows || accountRows.length === 0) {
        if (scope === 'account') {
            throw createHttpError(404, 'La cuenta bancaria seleccionada no fue encontrada.');
        }
        return {
            ok: true,
            dry_run: dryRun,
            scope,
            desde,
            hasta,
            scanned: 0,
            missing_found: 0,
            inserted: 0,
            skipped_existing: 0,
            skipped_closed_period: 0,
            skipped_unresolved: 0,
            skipped_invalid: 0,
            remapped_sign_type: 0,
            affected_accounts: [],
            items: [],
            items_truncated: false,
            duration_ms: Date.now() - startedAt
        };
    }

    const accountLookups = buildAccountLookups(accountRows);
    const targetAccount = scope === 'account' ? accountLookups.byId.get(parsedCuentaId) : null;

    const [remesaRows] = await db.query('SELECT id, empresa_id, TRIM(codigo) AS codigo FROM tipos_remesas');
    const resolveTipoRemesaId = buildRemesaResolver(remesaRows || []);

    // 2. Read-only query from external RRS
    const selectCols = `
        SELECT id, TRIM(llave) AS llave, TRIM(id_empresa) AS id_empresa, TRIM(numero_cuenta) AS numero_cuenta,
               fecha, fecha_aplicado, TRIM(documento) AS documento, TRIM(concepto) AS concepto,
               monto, cargo, abono, TRIM(cod_remesa) AS cod_remesa, TRIM(cod_cta) AS cod_cta,
               TRIM(es_contabilizado) AS es_contabilizado, TRIM(num_partida) AS num_partida
        FROM movimientos_bancarios`;

    let rrsRows;
    if (scope === 'account') {
        [rrsRows] = await externalDb.query(
            `${selectCols} WHERE TRIM(numero_cuenta) = ?`,
            [targetAccount.numero]
        );
    } else {
        [rrsRows] = await externalDb.query(
            `${selectCols} WHERE STR_TO_DATE(fecha, '%d/%m/%Y') BETWEEN ? AND ?`,
            [desde, hasta]
        );
    }

    // 3. Parse, validate, convert signs, and prepare RRS candidates
    let scanned = 0;
    let skippedUnresolved = 0;
    let skippedInvalid = 0;
    let remappedSignType = 0;
    const preparedCandidates = [];
    const targetAccountIdsSet = new Set();

    for (const m of (rrsRows || [])) {
        const dbFecha = parseRrsDate(m.fecha);
        if (!dbFecha) {
            if (scope === 'all') {
                scanned++;
                skippedInvalid++;
            }
            continue;
        }
        if (dbFecha < desde || dbFecha > hasta) {
            continue;
        }

        const resolvedAcc = accountLookups.resolve(m.id_empresa, m.numero_cuenta);
        if (!resolvedAcc) {
            if (scope === 'all') {
                scanned++;
                skippedUnresolved++;
            }
            continue;
        }

        if (scope === 'account' && resolvedAcc.id !== targetAccount.id) {
            continue;
        }

        scanned++;

        // Official sign convention: RRS cargo (deposit) -> SIPE abono; RRS abono (withdrawal) -> SIPE cargo
        const sipeAbono = round2(m.cargo || 0);
        const sipeCargo = round2(m.abono || 0);
        const rawMonto = round2(m.monto || 0);
        if (sipeAbono === 0 && sipeCargo === 0 && rawMonto === 0) {
            skippedInvalid++;
            continue;
        }

        const safeType = resolveSignSafeRemesaCode(m.cod_remesa, sipeCargo, sipeAbono);
        if (safeType.remapped) {
            remappedSignType++;
        }

        const appliedRes = parseRrsAppliedDate(m.fecha_aplicado, dbFecha, referenceDate);
        const documento = trimOrEmpty(m.documento);
        const concepto = trimOrEmpty(m.concepto);
        const sipeMonto = rawMonto > 0 ? rawMonto : round2(Math.max(sipeCargo, sipeAbono));
        const fingerprint = computeMovementFingerprint({
            cuentaBancariaId: resolvedAcc.id,
            fecha: dbFecha,
            documento,
            cargo: sipeCargo,
            abono: sipeAbono,
            concepto
        });
        const matchKey = buildCanonicalMovementKey({
            cuentaBancariaId: resolvedAcc.id,
            fecha: dbFecha,
            documento,
            cargo: sipeCargo,
            abono: sipeAbono,
            concepto
        });

        targetAccountIdsSet.add(resolvedAcc.id);
        preparedCandidates.push({
            rrs_id: Number(m.id || 0),
            llave: trimOrEmpty(m.llave),
            empresa_id: resolvedAcc.empresa_id,
            cuenta_bancaria_id: resolvedAcc.id,
            cuenta_label: resolvedAcc.label,
            numero_cuenta: resolvedAcc.numero,
            fecha: dbFecha,
            fecha_aplicado: appliedRes.value,
            documento,
            concepto,
            monto: sipeMonto,
            cargo: sipeCargo,
            abono: sipeAbono,
            tipo_codigo: safeType.code || '',
            tipo_remesa_id: resolveTipoRemesaId(resolvedAcc.empresa_id, safeType.code),
            remapped_sign: Boolean(safeType.remapped),
            cod_cta: trimOrNull(m.cod_cta),
            es_contabilizado: toBoolInt(m.es_contabilizado),
            num_partida: trimOrNull(m.num_partida),
            fingerprint,
            match_key: matchKey
        });
    }

    if (preparedCandidates.length === 0) {
        return {
            ok: true,
            dry_run: dryRun,
            scope,
            desde,
            hasta,
            scanned,
            missing_found: 0,
            inserted: 0,
            skipped_existing: 0,
            skipped_closed_period: 0,
            skipped_unresolved: skippedUnresolved,
            skipped_invalid: skippedInvalid,
            remapped_sign_type: remappedSignType,
            affected_accounts: [],
            items: [],
            items_truncated: false,
            duration_ms: Date.now() - startedAt
        };
    }

    // 4. Load existing local rows (including soft-deleted rows!) and synced RWQ keys
    const targetAccountIds = [...targetAccountIdsSet];
    const placeholders = targetAccountIds.map(() => '?').join(',');
    const [existingLocalRows] = await db.query(
        `SELECT id, cuenta_bancaria_id, fecha, documento, cargo, abono, concepto, fingerprint, deleted_at
         FROM movimientos_bancarios
         WHERE cuenta_bancaria_id IN (${placeholders})
           AND fecha BETWEEN ? AND ?`,
        [...targetAccountIds, desde, hasta]
    );
    const syncedRwqLlaves = await loadSyncedRwqLlaves(db, desde, hasta);

    const initialDiff = identifyMissingRrsMovements(
        preparedCandidates,
        existingLocalRows || [],
        syncedRwqLlaves
    );

    let skippedExisting = initialDiff.existing.length;
    let skippedClosedPeriod = 0;

    const candidatesByAccount = new Map();
    for (const cand of initialDiff.missing) {
        if (!candidatesByAccount.has(cand.cuenta_bancaria_id)) {
            candidatesByAccount.set(cand.cuenta_bancaria_id, []);
        }
        candidatesByAccount.get(cand.cuenta_bancaria_id).push(cand);
    }

    const accountSummaries = new Map();
    const getOrCreateAccountSummary = (accId) => {
        if (!accountSummaries.has(accId)) {
            const acc = accountLookups.byId.get(accId);
            accountSummaries.set(accId, {
                cuenta_bancaria_id: accId,
                numero_cuenta: acc ? acc.numero : '',
                cuenta_label: acc ? acc.label : '',
                missing: 0,
                inserted: 0,
                closed_period: 0
            });
        }
        return accountSummaries.get(accId);
    };

    const resultItems = [];
    let totalMissingEligible = 0;
    let totalInserted = 0;

    if (dryRun) {
        for (const [accId, accCandidates] of candidatesByAccount.entries()) {
            const lockedDate = await getLockedDateForAccount(db, accId);
            const accSummary = getOrCreateAccountSummary(accId);
            for (const cand of accCandidates) {
                if (isCandidateInClosedPeriod(cand, lockedDate)) {
                    skippedClosedPeriod++;
                    accSummary.closed_period++;
                } else {
                    totalMissingEligible++;
                    accSummary.missing++;
                    if (resultItems.length < MAX_PREVIEW_ITEMS) {
                        resultItems.push(serializeItem(cand));
                    }
                }
            }
        }

        return {
            ok: true,
            dry_run: true,
            scope,
            desde,
            hasta,
            scanned,
            missing_found: totalMissingEligible,
            inserted: 0,
            skipped_existing: skippedExisting,
            skipped_closed_period: skippedClosedPeriod,
            skipped_unresolved: skippedUnresolved,
            skipped_invalid: skippedInvalid,
            remapped_sign_type: remappedSignType,
            affected_accounts: [...accountSummaries.values()].sort((a, b) => a.cuenta_label.localeCompare(b.cuenta_label)),
            items: resultItems,
            items_truncated: totalMissingEligible > MAX_PREVIEW_ITEMS,
            duration_ms: Date.now() - startedAt
        };
    }

    // 5. Execution mode: lock and re-verify per account inside a transaction
    for (const [accId, accCandidates] of candidatesByAccount.entries()) {
        const txResult = await runInTransaction(async (conn) => {
            const [lockedRows] = await conn.query(
                `SELECT id, cuenta_bancaria_id, fecha, documento, cargo, abono, concepto, fingerprint, deleted_at
                 FROM movimientos_bancarios
                 WHERE cuenta_bancaria_id = ?
                   AND fecha BETWEEN ? AND ?
                 FOR UPDATE`,
                [accId, desde, hasta]
            );
            const lockedRwqLlaves = await loadSyncedRwqLlaves(conn, desde, hasta);
            const lockedDiff = identifyMissingRrsMovements(
                accCandidates,
                lockedRows || [],
                lockedRwqLlaves
            );

            const lockedDate = await getLockedDateForAccount(conn, accId);
            const insertedRows = [];
            const insertedIds = [];
            let closedCount = 0;
            let totalAbonos = 0;
            let totalCargos = 0;

            for (const cand of lockedDiff.missing) {
                if (isCandidateInClosedPeriod(cand, lockedDate)) {
                    closedCount++;
                    continue;
                }

                const [insRes] = await conn.query(
                    `INSERT INTO movimientos_bancarios
                        (empresa_id, cuenta_bancaria_id, fecha, fecha_aplicado, documento, concepto,
                         monto, cargo, abono, tipo_remesa_id, cod_cta, es_contabilizado, num_partida,
                         fingerprint, created_by, version)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
                    [
                        cand.empresa_id,
                        cand.cuenta_bancaria_id,
                        cand.fecha,
                        cand.fecha_aplicado,
                        cand.documento,
                        cand.concepto,
                        cand.monto,
                        cand.cargo,
                        cand.abono,
                        cand.tipo_remesa_id,
                        cand.cod_cta,
                        cand.es_contabilizado,
                        cand.num_partida,
                        cand.fingerprint,
                        user?.id || null
                    ]
                );

                const newId = Number(insRes.insertId);
                insertedIds.push(newId);
                totalAbonos = round2(totalAbonos + cand.abono);
                totalCargos = round2(totalCargos + cand.cargo);
                insertedRows.push(cand);

                if (cand.llave && cand.llave.toUpperCase().startsWith('RWQ')) {
                    try {
                        await conn.query(
                            `INSERT IGNORE INTO rrs_remesas_sync_log
                                (rrs_id, rrs_llave, movimiento_bancario_id, cuenta_bancaria_id, fingerprint, fecha, monto, status)
                             VALUES (?, ?, ?, ?, ?, ?, ?, 'INSERTED')`,
                            [
                                cand.rrs_id,
                                cand.llave,
                                newId,
                                cand.cuenta_bancaria_id,
                                cand.fingerprint,
                                cand.fecha,
                                cand.monto
                            ]
                        );
                    } catch (errLog) {
                        if (!isNoSuchTableError(errLog)) {
                            throw errLog;
                        }
                    }
                }
            }

            if (insertedIds.length > 0) {
                await recordBankAudit(conn, {
                    cuentaBancariaId: accId,
                    entidad: 'movimientos_bancarios',
                    entidadId: insertedIds[0],
                    accion: 'SYNC_RRS_MISSING',
                    user,
                    ipAddress,
                    motivo: `Sincronización incremental de ${insertedIds.length} movimiento(s) faltante(s) desde RRS (${desde} a ${hasta})`,
                    after: {
                        inserted_count: insertedIds.length,
                        total_abonos: totalAbonos,
                        total_cargos: totalCargos,
                        desde,
                        hasta,
                        inserted_ids: insertedIds.slice(0, 50)
                    }
                });
            }

            return {
                insertedRows,
                closedCount,
                extraExisting: lockedDiff.existing.length
            };
        });

        const accSummary = getOrCreateAccountSummary(accId);
        skippedExisting += txResult.extraExisting;
        skippedClosedPeriod += txResult.closedCount;
        accSummary.closed_period += txResult.closedCount;
        accSummary.missing += txResult.insertedRows.length;
        accSummary.inserted += txResult.insertedRows.length;
        totalMissingEligible += txResult.insertedRows.length;
        totalInserted += txResult.insertedRows.length;

        for (const cand of txResult.insertedRows) {
            if (resultItems.length < MAX_PREVIEW_ITEMS) {
                resultItems.push(serializeItem(cand));
            }
        }

        if (txResult.insertedRows.length > 0) {
            emitBankUpdate(io, 'movimientos_updated', {
                cuenta_bancaria_id: accId,
                source: 'rrs_sync',
                count: txResult.insertedRows.length
            });
            emitBankUpdate(io, 'conciliacion_updated', {
                cuenta_bancaria_id: accId,
                accion: 'SYNC_RRS_MISSING',
                count: txResult.insertedRows.length
            });
        }
    }

    return {
        ok: true,
        dry_run: false,
        scope,
        desde,
        hasta,
        scanned,
        missing_found: totalMissingEligible,
        inserted: totalInserted,
        skipped_existing: skippedExisting,
        skipped_closed_period: skippedClosedPeriod,
        skipped_unresolved: skippedUnresolved,
        skipped_invalid: skippedInvalid,
        remapped_sign_type: remappedSignType,
        affected_accounts: [...accountSummaries.values()].sort((a, b) => a.cuenta_label.localeCompare(b.cuenta_label)),
        items: resultItems,
        items_truncated: totalMissingEligible > MAX_PREVIEW_ITEMS,
        duration_ms: Date.now() - startedAt
    };
}

module.exports = {
    buildCanonicalMovementKey,
    identifyMissingRrsMovements,
    syncMissingRrsMovements
};

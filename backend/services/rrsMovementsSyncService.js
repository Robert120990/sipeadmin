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
    normalizeRrsVoucherFlags,
    resolveSignSafeRemesaCode
} = require('../migrate-bancos');

const MAX_DAYS_ALL_ACCOUNTS = 366;
const MAX_DAYS_SINGLE_ACCOUNT = 730;
const MAX_PREVIEW_ITEMS = 500;
const LLAVE_QUERY_CHUNK_SIZE = 500;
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
 * Builds a deterministic canonical match key for bank movements aligned with computeMovementFingerprint.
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
 * Builds a deterministic canonical match key for cheques.
 */
function buildCanonicalChequeKey({ cuentaBancariaId, fecha, cheque, valor }) {
    const cta = String(Number(cuentaBancariaId) || 0);
    const f = parseStrictDBDate(fecha) || String(fecha || '').trim().slice(0, 10);
    const num = normalizeUpperCollapsed(cheque);
    const val = round2(valor || 0).toFixed(2);
    return `${cta}|${f}|${num}|${val}`;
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

function isReservedPlaceholderCheque(localRow) {
    if (!localRow || localRow.deleted_at !== null || Boolean(localRow.cheque_anulado)) {
        return false;
    }
    return (
        Boolean(localRow.fue_noemitido) ||
        Boolean(localRow.es_reservado) ||
        (round2(localRow.valor || 0) === 0 && !parseStrictDBDate(localRow.fecha))
    );
}

function isEmittedRrsChequeCandidate(cand) {
    return Boolean(
        cand &&
        !cand.cheque_anulado &&
        !cand.fue_noemitido &&
        !cand.es_reservado &&
        round2(cand.valor || 0) > 0 &&
        cand.fecha
    );
}

/**
 * Classifies prepared RRS voucher candidates against existing local cheques.
 * Matches by exact (account, llave) first (even if date was modified locally) and
 * falls back to multiplicity-aware canonical tuple matching (account, fecha, cheque, valor).
 * Reserved/non-emitted placeholders ($0.00) that are now emitted (valor > 0) in RRS are
 * returned in `toUpdate` so they can be safely updated in place.
 * Soft-deleted rows (deleted_at IS NOT NULL) are included so deleted cheques are never resurrected.
 */
function identifyMissingRrsCheques(rrsChequeCandidates = [], existingLocalCheques = []) {
    const existingByLlave = new Map();
    const existingKeyCounts = new Map();

    for (const row of existingLocalCheques) {
        const accId = Number(row.cuenta_bancaria_id) || 0;
        const normLlave = normalizeUpperCollapsed(row.llave);
        if (normLlave) {
            const llaveKey = `${accId}|${normLlave}`;
            const prev = existingByLlave.get(llaveKey);
            if (!prev) {
                existingByLlave.set(llaveKey, row);
            } else {
                const prevDeleted = prev.deleted_at !== null && prev.deleted_at !== undefined;
                const curDeleted = row.deleted_at !== null && row.deleted_at !== undefined;
                const prevPlaceholder = isReservedPlaceholderCheque(prev);
                const curPlaceholder = isReservedPlaceholderCheque(row);
                // Prefer non-deleted non-placeholder rows when duplicate llaves exist locally
                if ((prevDeleted && !curDeleted) || (!prevDeleted && !curDeleted && prevPlaceholder && !curPlaceholder)) {
                    existingByLlave.set(llaveKey, row);
                }
            }
        }
        const key = buildCanonicalChequeKey({
            cuentaBancariaId: accId,
            fecha: row.fecha,
            cheque: row.cheque,
            valor: row.valor
        });
        existingKeyCounts.set(key, (existingKeyCounts.get(key) || 0) + 1);
    }

    const sortedCandidates = rrsChequeCandidates.slice().sort((a, b) => {
        const dateCmp = String(a.fecha || '').localeCompare(String(b.fecha || ''));
        if (dateCmp !== 0) return dateCmp;
        const llaveCmp = String(a.llave || '').localeCompare(String(b.llave || ''));
        if (llaveCmp !== 0) return llaveCmp;
        return String(a.cheque || '').localeCompare(String(b.cheque || ''));
    });

    const missing = [];
    const toUpdate = [];
    const existing = [];

    for (const cand of sortedCandidates) {
        const normLlave = normalizeUpperCollapsed(cand.llave);
        const llaveKey = normLlave ? `${cand.cuenta_bancaria_id}|${normLlave}` : '';
        if (llaveKey && existingByLlave.has(llaveKey)) {
            const localRow = existingByLlave.get(llaveKey);
            if (isReservedPlaceholderCheque(localRow) && isEmittedRrsChequeCandidate(cand)) {
                toUpdate.push({
                    ...cand,
                    existing_cheque_id: Number(localRow.id),
                    existing_before: {
                        fecha: parseStrictDBDate(localRow.fecha),
                        fecha_aplicado: parseStrictDBDate(localRow.fecha_aplicado),
                        cheque: trimOrEmpty(localRow.cheque),
                        valor: round2(localRow.valor || 0),
                        a_nombre: trimOrEmpty(localRow.a_nombre),
                        concepto: trimOrEmpty(localRow.concepto),
                        fue_noemitido: toBoolInt(localRow.fue_noemitido),
                        es_reservado: toBoolInt(localRow.es_reservado)
                    }
                });
            } else {
                existing.push({ candidate: cand, reason: 'already_exists_llave' });
            }
            continue;
        }

        const keyCount = existingKeyCounts.get(cand.match_key) || 0;
        if (keyCount > 0) {
            existingKeyCounts.set(cand.match_key, keyCount - 1);
            existing.push({ candidate: cand, reason: 'already_exists_tuple' });
            continue;
        }

        missing.push(cand);
    }

    return { missing, toUpdate, existing };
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

function serializeMovementItem(cand) {
    return {
        origen_tipo: 'MOV',
        sync_action: 'INSERT',
        rrs_id: cand.rrs_id,
        llave: cand.llave || null,
        cuenta_bancaria_id: cand.cuenta_bancaria_id,
        cuenta_label: cand.cuenta_label,
        numero_cuenta: cand.numero_cuenta,
        fecha: cand.fecha,
        fecha_aplicado: cand.fecha_aplicado,
        tipo_codigo: cand.tipo_codigo,
        documento: cand.documento,
        beneficiario: '',
        concepto: cand.concepto,
        cargo: cand.cargo,
        abono: cand.abono,
        monto: cand.monto,
        remapped_sign: cand.remapped_sign
    };
}

function serializeChequeItem(cand, syncAction = 'INSERT') {
    const isNonAffecting = Boolean(cand.cheque_anulado || cand.fue_noemitido || cand.es_reservado);
    return {
        origen_tipo: 'CK',
        sync_action: syncAction,
        existing_cheque_id: cand.existing_cheque_id || null,
        rrs_id: null,
        llave: cand.llave,
        cuenta_bancaria_id: cand.cuenta_bancaria_id,
        cuenta_label: cand.cuenta_label,
        numero_cuenta: cand.numero_cuenta,
        fecha: cand.fecha,
        fecha_aplicado: cand.fecha_aplicado,
        tipo_codigo: 'CK',
        documento: cand.cheque,
        beneficiario: cand.a_nombre,
        concepto: cand.concepto,
        cargo: isNonAffecting ? 0 : cand.valor,
        abono: 0,
        monto: cand.valor,
        cheque_anulado: Boolean(cand.cheque_anulado),
        fue_noemitido: Boolean(cand.fue_noemitido),
        es_reservado: Boolean(cand.es_reservado),
        remapped_sign: false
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

async function loadExistingLocalCheques(dbOrConn, accountIds, desde, hasta, candidateLlaves = [], forUpdate = false) {
    if (!accountIds || accountIds.length === 0) return [];
    const uniqueLlaves = [...new Set(candidateLlaves.map((k) => trimOrNull(k)).filter(Boolean))];
    const accPlaceholders = accountIds.map(() => '?').join(',');
    const lockSql = forUpdate ? ' FOR UPDATE' : '';

    // Always include soft-deleted rows (do NOT filter deleted_at IS NULL) to avoid resurrecting deleted cheques
    const chequeSelectCols = `id, cuenta_bancaria_id, llave, fecha, fecha_aplicado, cheque, valor,
                              a_nombre, concepto, cheque_anulado, fue_noemitido, es_reservado,
                              es_contabilizado, es_pago_contado, num_partida, deleted_at`;
    const byId = new Map();
    const [dateRows] = await dbOrConn.query(
        `SELECT ${chequeSelectCols}
         FROM cheques
         WHERE cuenta_bancaria_id IN (${accPlaceholders})
           AND fecha BETWEEN ? AND ?${lockSql}`,
        [...accountIds, desde, hasta]
    );
    for (const r of (dateRows || [])) {
        byId.set(Number(r.id), r);
    }

    // Also fetch matches by llave regardless of fecha in case a cheque date was edited or placeholder had NULL fecha
    for (let i = 0; i < uniqueLlaves.length; i += LLAVE_QUERY_CHUNK_SIZE) {
        const chunk = uniqueLlaves.slice(i, i + LLAVE_QUERY_CHUNK_SIZE);
        const llavePlaceholders = chunk.map(() => '?').join(',');
        const [llaveRows] = await dbOrConn.query(
            `SELECT ${chequeSelectCols}
             FROM cheques
             WHERE cuenta_bancaria_id IN (${accPlaceholders})
               AND llave IN (${llavePlaceholders})${lockSql}`,
            [...accountIds, ...chunk]
        );
        for (const r of (llaveRows || [])) {
            byId.set(Number(r.id), r);
        }
    }

    return [...byId.values()];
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

function sortCombinedItems(items = []) {
    return items.slice().sort((a, b) => {
        const dateCmp = String(a.fecha || '').localeCompare(String(b.fecha || ''));
        if (dateCmp !== 0) return dateCmp;
        const typeCmp = String(a.origen_tipo || '').localeCompare(String(b.origen_tipo || ''));
        if (typeCmp !== 0) return typeCmp;
        return String(a.documento || '').localeCompare(String(b.documento || ''));
    });
}

/**
 * Incrementally synchronizes missing bank movements (movimientos_bancarios) and
 * missing cheques (vouchers -> cheques) from external RRS into SIPE Admin.
 *
 * Guarantees:
 *  - Read-only SELECT queries against external RRS.
 *  - Never deletes, overwrites, or resurrects soft-deleted rows (deleted_at IS NOT NULL).
 *  - Multiplicity-aware deduplication prevents duplicating valid rows or skipping a second identical fee.
 *  - Matches cheques by (account, llave) first and falls back to (account, fecha, cheque, valor).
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
            updated: 0,
            synced_total: 0,
            skipped_existing: 0,
            skipped_closed_period: 0,
            skipped_unresolved: 0,
            skipped_invalid: 0,
            remapped_sign_type: 0,
            movements: { scanned: 0, missing_found: 0, inserted: 0, skipped_existing: 0, skipped_closed_period: 0 },
            cheques: { scanned: 0, missing_found: 0, to_update_found: 0, inserted: 0, updated: 0, skipped_existing: 0, skipped_closed_period: 0 },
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

    // 2. Read-only queries from external RRS (movimientos_bancarios + vouchers)
    const movSelectCols = `
        SELECT id, TRIM(llave) AS llave, TRIM(id_empresa) AS id_empresa, TRIM(numero_cuenta) AS numero_cuenta,
               fecha, fecha_aplicado, TRIM(documento) AS documento, TRIM(concepto) AS concepto,
               monto, cargo, abono, TRIM(cod_remesa) AS cod_remesa, TRIM(cod_cta) AS cod_cta,
               TRIM(es_contabilizado) AS es_contabilizado, TRIM(num_partida) AS num_partida
        FROM movimientos_bancarios`;

    const voucherSelectCols = `
        SELECT TRIM(llave) AS llave, TRIM(id_empresa) AS id_empresa, TRIM(numero_cuenta) AS numero_cuenta,
               fecha, fecha_aplicado, cheque_anulado, TRIM(cheque) AS cheque, valor,
               TRIM(a_nombre) AS a_nombre, TRIM(concepto) AS concepto, es_reservado,
               TRIM(es_contabilizado) AS es_contabilizado, es_pago_contado, fue_noemitido,
               TRIM(num_partida) AS num_partida
        FROM vouchers`;

    let rrsMovRows;
    let rrsVoucherRows;
    if (scope === 'account') {
        [[rrsMovRows], [rrsVoucherRows]] = await Promise.all([
            externalDb.query(`${movSelectCols} WHERE TRIM(numero_cuenta) = ?`, [targetAccount.numero]),
            externalDb.query(`${voucherSelectCols} WHERE TRIM(numero_cuenta) = ?`, [targetAccount.numero])
        ]);
    } else {
        [[rrsMovRows], [rrsVoucherRows]] = await Promise.all([
            externalDb.query(`${movSelectCols} WHERE STR_TO_DATE(fecha, '%d/%m/%Y') BETWEEN ? AND ?`, [desde, hasta]),
            externalDb.query(`${voucherSelectCols} WHERE STR_TO_DATE(fecha, '%d/%m/%Y') BETWEEN ? AND ?`, [desde, hasta])
        ]);
    }

    // 3. Parse, validate, convert signs, and prepare RRS movement candidates
    let movScanned = 0;
    let skippedUnresolved = 0;
    let skippedInvalid = 0;
    let remappedSignType = 0;
    const preparedMovCandidates = [];
    const targetMovAccountIdsSet = new Set();

    for (const m of (rrsMovRows || [])) {
        const dbFecha = parseRrsDate(m.fecha);
        if (!dbFecha) {
            if (scope === 'all') {
                movScanned++;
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
                movScanned++;
                skippedUnresolved++;
            }
            continue;
        }

        if (scope === 'account' && resolvedAcc.id !== targetAccount.id) {
            continue;
        }

        movScanned++;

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

        targetMovAccountIdsSet.add(resolvedAcc.id);
        preparedMovCandidates.push({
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

    // 4. Parse, validate, and prepare RRS voucher (cheque) candidates
    let chequeScanned = 0;
    const preparedChequeCandidates = [];
    const targetChequeAccountIdsSet = new Set();

    for (const v of (rrsVoucherRows || [])) {
        const dbFecha = parseRrsDate(v.fecha);
        if (!dbFecha) {
            if (scope === 'all') {
                chequeScanned++;
                skippedInvalid++;
            }
            continue;
        }
        if (dbFecha < desde || dbFecha > hasta) {
            continue;
        }

        const resolvedAcc = accountLookups.resolve(v.id_empresa, v.numero_cuenta);
        if (!resolvedAcc) {
            if (scope === 'all') {
                chequeScanned++;
                skippedUnresolved++;
            }
            continue;
        }

        if (scope === 'account' && resolvedAcc.id !== targetAccount.id) {
            continue;
        }

        chequeScanned++;

        const appliedRes = parseRrsAppliedDate(v.fecha_aplicado, dbFecha, referenceDate);
        const flags = normalizeRrsVoucherFlags(v);
        const chequeNum = trimOrEmpty(v.cheque);
        const valor = round2(v.valor || 0);
        const llave = trimOrNull(v.llave);
        const aNombre = trimOrEmpty(v.a_nombre);
        const concepto = trimOrEmpty(v.concepto);
        const matchKey = buildCanonicalChequeKey({
            cuentaBancariaId: resolvedAcc.id,
            fecha: dbFecha,
            cheque: chequeNum,
            valor
        });

        targetChequeAccountIdsSet.add(resolvedAcc.id);
        preparedChequeCandidates.push({
            llave,
            empresa_id: resolvedAcc.empresa_id,
            cuenta_bancaria_id: resolvedAcc.id,
            cuenta_label: resolvedAcc.label,
            numero_cuenta: resolvedAcc.numero,
            fecha: dbFecha,
            fecha_aplicado: appliedRes.value,
            cheque_anulado: flags.chequeAnulado,
            cheque: chequeNum,
            valor,
            a_nombre: aNombre,
            concepto,
            es_reservado: flags.esReservado,
            es_contabilizado: toBoolInt(v.es_contabilizado),
            es_pago_contado: toBoolInt(v.es_pago_contado),
            fue_noemitido: flags.fueNoEmitido,
            num_partida: trimOrNull(v.num_partida),
            match_key: matchKey
        });
    }

    if (preparedMovCandidates.length === 0 && preparedChequeCandidates.length === 0) {
        return {
            ok: true,
            dry_run: dryRun,
            scope,
            desde,
            hasta,
            scanned: movScanned + chequeScanned,
            missing_found: 0,
            inserted: 0,
            updated: 0,
            synced_total: 0,
            skipped_existing: 0,
            skipped_closed_period: 0,
            skipped_unresolved: skippedUnresolved,
            skipped_invalid: skippedInvalid,
            remapped_sign_type: remappedSignType,
            movements: { scanned: movScanned, missing_found: 0, inserted: 0, skipped_existing: 0, skipped_closed_period: 0 },
            cheques: { scanned: chequeScanned, missing_found: 0, to_update_found: 0, inserted: 0, updated: 0, skipped_existing: 0, skipped_closed_period: 0 },
            affected_accounts: [],
            items: [],
            items_truncated: false,
            duration_ms: Date.now() - startedAt
        };
    }

    // 5. Load existing local movements & cheques (INCLUDING soft-deleted rows!)
    let movExistingCount = 0;
    let movMissingCandidates = [];
    if (preparedMovCandidates.length > 0) {
        const movAccIds = [...targetMovAccountIdsSet];
        const movPlaceholders = movAccIds.map(() => '?').join(',');
        const [existingLocalMovRows] = await db.query(
            `SELECT id, cuenta_bancaria_id, fecha, documento, cargo, abono, concepto, fingerprint, deleted_at
             FROM movimientos_bancarios
             WHERE cuenta_bancaria_id IN (${movPlaceholders})
               AND fecha BETWEEN ? AND ?`,
            [...movAccIds, desde, hasta]
        );
        const syncedRwqLlaves = await loadSyncedRwqLlaves(db, desde, hasta);
        const movDiff = identifyMissingRrsMovements(
            preparedMovCandidates,
            existingLocalMovRows || [],
            syncedRwqLlaves
        );
        movExistingCount = movDiff.existing.length;
        movMissingCandidates = movDiff.missing;
    }

    let chequeExistingCount = 0;
    let chequeMissingCandidates = [];
    let chequeToUpdateCandidates = [];
    if (preparedChequeCandidates.length > 0) {
        const chequeAccIds = [...targetChequeAccountIdsSet];
        const chequeLlaves = preparedChequeCandidates.map((c) => c.llave).filter(Boolean);
        const existingLocalCheques = await loadExistingLocalCheques(db, chequeAccIds, desde, hasta, chequeLlaves, false);
        const chequeDiff = identifyMissingRrsCheques(preparedChequeCandidates, existingLocalCheques);
        chequeExistingCount = chequeDiff.existing.length;
        chequeMissingCandidates = chequeDiff.missing;
        chequeToUpdateCandidates = chequeDiff.toUpdate;
    }

    // Group missing & updateable candidates by account
    const movByAccount = new Map();
    for (const cand of movMissingCandidates) {
        if (!movByAccount.has(cand.cuenta_bancaria_id)) {
            movByAccount.set(cand.cuenta_bancaria_id, []);
        }
        movByAccount.get(cand.cuenta_bancaria_id).push(cand);
    }

    const chequeByAccount = new Map();
    for (const cand of chequeMissingCandidates) {
        if (!chequeByAccount.has(cand.cuenta_bancaria_id)) {
            chequeByAccount.set(cand.cuenta_bancaria_id, []);
        }
        chequeByAccount.get(cand.cuenta_bancaria_id).push(cand);
    }

    const chequeUpdateByAccount = new Map();
    for (const cand of chequeToUpdateCandidates) {
        if (!chequeUpdateByAccount.has(cand.cuenta_bancaria_id)) {
            chequeUpdateByAccount.set(cand.cuenta_bancaria_id, []);
        }
        chequeUpdateByAccount.get(cand.cuenta_bancaria_id).push(cand);
    }

    const affectedAccountIds = [...new Set([
        ...movByAccount.keys(),
        ...chequeByAccount.keys(),
        ...chequeUpdateByAccount.keys()
    ])];

    const accountSummaries = new Map();
    const getOrCreateAccountSummary = (accId) => {
        if (!accountSummaries.has(accId)) {
            const acc = accountLookups.byId.get(accId);
            accountSummaries.set(accId, {
                cuenta_bancaria_id: accId,
                numero_cuenta: acc ? acc.numero : '',
                cuenta_label: acc ? acc.label : '',
                missing: 0,
                missing_movements: 0,
                missing_cheques: 0,
                to_update_cheques: 0,
                inserted: 0,
                inserted_movements: 0,
                inserted_cheques: 0,
                updated_cheques: 0,
                closed_period: 0
            });
        }
        return accountSummaries.get(accId);
    };

    let movSkippedClosed = 0;
    let chequeSkippedClosed = 0;
    let movMissingEligible = 0;
    let chequeMissingEligible = 0;
    let chequeUpdatedEligible = 0;
    let movInsertedTotal = 0;
    let chequeInsertedTotal = 0;
    let chequeUpdatedTotal = 0;
    const allResultItems = [];

    if (dryRun) {
        for (const accId of affectedAccountIds) {
            const lockedDate = await getLockedDateForAccount(db, accId);
            const accSummary = getOrCreateAccountSummary(accId);

            for (const cand of (movByAccount.get(accId) || [])) {
                if (isCandidateInClosedPeriod(cand, lockedDate)) {
                    movSkippedClosed++;
                    accSummary.closed_period++;
                } else {
                    movMissingEligible++;
                    accSummary.missing++;
                    accSummary.missing_movements++;
                    allResultItems.push(serializeMovementItem(cand));
                }
            }

            for (const cand of (chequeByAccount.get(accId) || [])) {
                if (isCandidateInClosedPeriod(cand, lockedDate)) {
                    chequeSkippedClosed++;
                    accSummary.closed_period++;
                } else {
                    chequeMissingEligible++;
                    accSummary.missing++;
                    accSummary.missing_cheques++;
                    allResultItems.push(serializeChequeItem(cand, 'INSERT'));
                }
            }

            for (const cand of (chequeUpdateByAccount.get(accId) || [])) {
                if (isCandidateInClosedPeriod(cand, lockedDate)) {
                    chequeSkippedClosed++;
                    accSummary.closed_period++;
                } else {
                    chequeUpdatedEligible++;
                    accSummary.missing++;
                    accSummary.missing_cheques++;
                    accSummary.to_update_cheques++;
                    allResultItems.push(serializeChequeItem(cand, 'UPDATE_RESERVED'));
                }
            }
        }

        const sortedItems = sortCombinedItems(allResultItems);
        const totalMissing = movMissingEligible + chequeMissingEligible + chequeUpdatedEligible;

        return {
            ok: true,
            dry_run: true,
            scope,
            desde,
            hasta,
            scanned: movScanned + chequeScanned,
            missing_found: totalMissing,
            inserted: 0,
            updated: 0,
            synced_total: 0,
            skipped_existing: movExistingCount + chequeExistingCount,
            skipped_closed_period: movSkippedClosed + chequeSkippedClosed,
            skipped_unresolved: skippedUnresolved,
            skipped_invalid: skippedInvalid,
            remapped_sign_type: remappedSignType,
            movements: {
                scanned: movScanned,
                missing_found: movMissingEligible,
                inserted: 0,
                skipped_existing: movExistingCount,
                skipped_closed_period: movSkippedClosed
            },
            cheques: {
                scanned: chequeScanned,
                missing_found: chequeMissingEligible + chequeUpdatedEligible,
                to_update_found: chequeUpdatedEligible,
                inserted: 0,
                updated: 0,
                skipped_existing: chequeExistingCount,
                skipped_closed_period: chequeSkippedClosed
            },
            affected_accounts: [...accountSummaries.values()].sort((a, b) => a.cuenta_label.localeCompare(b.cuenta_label)),
            items: sortedItems.slice(0, MAX_PREVIEW_ITEMS),
            items_truncated: totalMissing > MAX_PREVIEW_ITEMS,
            duration_ms: Date.now() - startedAt
        };
    }

    // 6. Execution mode: lock and re-verify per account inside a transaction
    for (const accId of affectedAccountIds) {
        const accMovCandidates = movByAccount.get(accId) || [];
        const accChequeCandidates = [
            ...(chequeByAccount.get(accId) || []),
            ...(chequeUpdateByAccount.get(accId) || [])
        ];

        const txResult = await runInTransaction(async (conn) => {
            const lockedDate = await getLockedDateForAccount(conn, accId);

            // 6a. Movements
            const insertedMovRows = [];
            const insertedMovIds = [];
            let movClosedCount = 0;
            let movExtraExisting = 0;
            let totalAbonos = 0;
            let totalCargos = 0;

            if (accMovCandidates.length > 0) {
                const [lockedMovRows] = await conn.query(
                    `SELECT id, cuenta_bancaria_id, fecha, documento, cargo, abono, concepto, fingerprint, deleted_at
                     FROM movimientos_bancarios
                     WHERE cuenta_bancaria_id = ?
                       AND fecha BETWEEN ? AND ?
                     FOR UPDATE`,
                    [accId, desde, hasta]
                );
                const lockedRwqLlaves = await loadSyncedRwqLlaves(conn, desde, hasta);
                const lockedMovDiff = identifyMissingRrsMovements(
                    accMovCandidates,
                    lockedMovRows || [],
                    lockedRwqLlaves
                );
                movExtraExisting = lockedMovDiff.existing.length;

                for (const cand of lockedMovDiff.missing) {
                    if (isCandidateInClosedPeriod(cand, lockedDate)) {
                        movClosedCount++;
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
                    insertedMovIds.push(newId);
                    totalAbonos = round2(totalAbonos + cand.abono);
                    totalCargos = round2(totalCargos + cand.cargo);
                    insertedMovRows.push(cand);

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

                if (insertedMovIds.length > 0) {
                    await recordBankAudit(conn, {
                        cuentaBancariaId: accId,
                        entidad: 'movimientos_bancarios',
                        entidadId: insertedMovIds[0],
                        accion: 'SYNC_RRS_MISSING',
                        user,
                        ipAddress,
                        motivo: `Sincronización incremental de ${insertedMovIds.length} movimiento(s) faltante(s) desde RRS (${desde} a ${hasta})`,
                        after: {
                            inserted_count: insertedMovIds.length,
                            total_abonos: totalAbonos,
                            total_cargos: totalCargos,
                            desde,
                            hasta,
                            inserted_ids: insertedMovIds.slice(0, 50)
                        }
                    });
                }
            }

            // 6b. Cheques (inserts + reserved->emitted updates)
            const insertedChequeRows = [];
            const insertedChequeIds = [];
            const updatedChequeRows = [];
            let chequeClosedCount = 0;
            let chequeExtraExisting = 0;
            let totalChequeValor = 0;

            if (accChequeCandidates.length > 0) {
                const candidateLlaves = accChequeCandidates.map((c) => c.llave).filter(Boolean);
                const lockedCheques = await loadExistingLocalCheques(conn, [accId], desde, hasta, candidateLlaves, true);
                const lockedChequeDiff = identifyMissingRrsCheques(accChequeCandidates, lockedCheques);
                chequeExtraExisting = lockedChequeDiff.existing.length;

                for (const cand of lockedChequeDiff.missing) {
                    if (isCandidateInClosedPeriod(cand, lockedDate)) {
                        chequeClosedCount++;
                        continue;
                    }

                    const [insRes] = await conn.query(
                        `INSERT INTO cheques
                            (empresa_id, cuenta_bancaria_id, llave, fecha, cheque_anulado, cheque,
                             valor, a_nombre, fecha_aplicado, concepto, es_reservado, es_contabilizado,
                             es_pago_contado, fue_noemitido, num_partida, created_by, version)
                         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
                        [
                            cand.empresa_id,
                            cand.cuenta_bancaria_id,
                            cand.llave,
                            cand.fecha,
                            cand.cheque_anulado,
                            cand.cheque,
                            cand.valor,
                            cand.a_nombre,
                            cand.fecha_aplicado,
                            cand.concepto,
                            cand.es_reservado,
                            cand.es_contabilizado,
                            cand.es_pago_contado,
                            cand.fue_noemitido,
                            cand.num_partida,
                            user?.id || null
                        ]
                    );

                    const newId = Number(insRes.insertId);
                    insertedChequeIds.push(newId);
                    totalChequeValor = round2(totalChequeValor + cand.valor);
                    insertedChequeRows.push(cand);
                }

                if (insertedChequeIds.length > 0) {
                    await recordBankAudit(conn, {
                        cuentaBancariaId: accId,
                        entidad: 'cheques',
                        entidadId: insertedChequeIds[0],
                        accion: 'SYNC_RRS_MISSING',
                        user,
                        ipAddress,
                        motivo: `Sincronización incremental de ${insertedChequeIds.length} cheque(s) faltante(s) desde RRS (${desde} a ${hasta})`,
                        after: {
                            inserted_count: insertedChequeIds.length,
                            total_valor: totalChequeValor,
                            desde,
                            hasta,
                            inserted_ids: insertedChequeIds.slice(0, 50)
                        }
                    });
                }

                for (const cand of lockedChequeDiff.toUpdate) {
                    if (isCandidateInClosedPeriod(cand, lockedDate)) {
                        chequeClosedCount++;
                        continue;
                    }

                    const [updRes] = await conn.query(
                        `UPDATE cheques
                         SET fecha = ?,
                             fecha_aplicado = ?,
                             cheque = ?,
                             valor = ?,
                             a_nombre = ?,
                             concepto = ?,
                             cheque_anulado = ?,
                             fue_noemitido = ?,
                             es_reservado = ?,
                             es_contabilizado = ?,
                             es_pago_contado = ?,
                             num_partida = ?,
                             updated_by = ?,
                             version = COALESCE(version, 1) + 1
                         WHERE id = ?
                           AND deleted_at IS NULL`,
                        [
                            cand.fecha,
                            cand.fecha_aplicado,
                            cand.cheque,
                            cand.valor,
                            cand.a_nombre,
                            cand.concepto,
                            cand.cheque_anulado,
                            cand.fue_noemitido,
                            cand.es_reservado,
                            cand.es_contabilizado,
                            cand.es_pago_contado,
                            cand.num_partida,
                            user?.id || null,
                            cand.existing_cheque_id
                        ]
                    );

                    if (updRes && Number(updRes.affectedRows) > 0) {
                        updatedChequeRows.push(cand);
                        await recordBankAudit(conn, {
                            cuentaBancariaId: accId,
                            entidad: 'cheques',
                            entidadId: cand.existing_cheque_id,
                            accion: 'SYNC_RRS_UPDATE_RESERVED',
                            user,
                            ipAddress,
                            motivo: `Actualización de cheque reservado/no emitido ${cand.cheque} (${cand.llave}) ya emitido en RRS`,
                            before: cand.existing_before,
                            after: {
                                fecha: cand.fecha,
                                fecha_aplicado: cand.fecha_aplicado,
                                cheque: cand.cheque,
                                valor: cand.valor,
                                a_nombre: cand.a_nombre,
                                concepto: cand.concepto,
                                fue_noemitido: cand.fue_noemitido,
                                es_reservado: cand.es_reservado
                            }
                        });
                    }
                }
            }

            return {
                insertedMovRows,
                movClosedCount,
                movExtraExisting,
                insertedChequeRows,
                updatedChequeRows,
                chequeClosedCount,
                chequeExtraExisting
            };
        });

        const accSummary = getOrCreateAccountSummary(accId);
        movExistingCount += txResult.movExtraExisting;
        chequeExistingCount += txResult.chequeExtraExisting;
        movSkippedClosed += txResult.movClosedCount;
        chequeSkippedClosed += txResult.chequeClosedCount;
        accSummary.closed_period += txResult.movClosedCount + txResult.chequeClosedCount;

        const mCount = txResult.insertedMovRows.length;
        const cCount = txResult.insertedChequeRows.length;
        const uCount = txResult.updatedChequeRows.length;
        accSummary.missing_movements += mCount;
        accSummary.inserted_movements += mCount;
        accSummary.missing_cheques += cCount + uCount;
        accSummary.to_update_cheques += uCount;
        accSummary.inserted_cheques += cCount;
        accSummary.updated_cheques += uCount;
        accSummary.missing += mCount + cCount + uCount;
        accSummary.inserted += mCount + cCount;

        movMissingEligible += mCount;
        movInsertedTotal += mCount;
        chequeMissingEligible += cCount;
        chequeInsertedTotal += cCount;
        chequeUpdatedEligible += uCount;
        chequeUpdatedTotal += uCount;

        for (const cand of txResult.insertedMovRows) {
            allResultItems.push(serializeMovementItem(cand));
        }
        for (const cand of txResult.insertedChequeRows) {
            allResultItems.push(serializeChequeItem(cand, 'INSERT'));
        }
        for (const cand of txResult.updatedChequeRows) {
            allResultItems.push(serializeChequeItem(cand, 'UPDATE_RESERVED'));
        }

        if (mCount > 0) {
            emitBankUpdate(io, 'movimientos_updated', {
                cuenta_bancaria_id: accId,
                source: 'rrs_sync',
                count: mCount
            });
        }
        if (cCount + uCount > 0) {
            emitBankUpdate(io, 'cheques_updated', {
                cuenta_bancaria_id: accId,
                source: 'rrs_sync',
                count: cCount + uCount
            });
        }
        if (mCount + cCount + uCount > 0) {
            emitBankUpdate(io, 'conciliacion_updated', {
                cuenta_bancaria_id: accId,
                accion: 'SYNC_RRS_MISSING',
                count: mCount + cCount + uCount
            });
        }
    }

    const sortedItems = sortCombinedItems(allResultItems);
    const totalInserted = movInsertedTotal + chequeInsertedTotal;
    const syncedTotal = totalInserted + chequeUpdatedTotal;

    return {
        ok: true,
        dry_run: false,
        scope,
        desde,
        hasta,
        scanned: movScanned + chequeScanned,
        missing_found: movMissingEligible + chequeMissingEligible + chequeUpdatedEligible,
        inserted: totalInserted,
        updated: chequeUpdatedTotal,
        synced_total: syncedTotal,
        skipped_existing: movExistingCount + chequeExistingCount,
        skipped_closed_period: movSkippedClosed + chequeSkippedClosed,
        skipped_unresolved: skippedUnresolved,
        skipped_invalid: skippedInvalid,
        remapped_sign_type: remappedSignType,
        movements: {
            scanned: movScanned,
            missing_found: movMissingEligible,
            inserted: movInsertedTotal,
            skipped_existing: movExistingCount,
            skipped_closed_period: movSkippedClosed
        },
        cheques: {
            scanned: chequeScanned,
            missing_found: chequeMissingEligible + chequeUpdatedEligible,
            to_update_found: chequeUpdatedEligible,
            inserted: chequeInsertedTotal,
            updated: chequeUpdatedTotal,
            skipped_existing: chequeExistingCount,
            skipped_closed_period: chequeSkippedClosed
        },
        affected_accounts: [...accountSummaries.values()].sort((a, b) => a.cuenta_label.localeCompare(b.cuenta_label)),
        items: sortedItems.slice(0, MAX_PREVIEW_ITEMS),
        items_truncated: syncedTotal > MAX_PREVIEW_ITEMS,
        duration_ms: Date.now() - startedAt
    };
}

module.exports = {
    buildCanonicalMovementKey,
    buildCanonicalChequeKey,
    identifyMissingRrsMovements,
    identifyMissingRrsCheques,
    syncMissingRrsMovements
};

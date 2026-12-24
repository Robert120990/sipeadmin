const cron = require('node-cron');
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
    registerScheduler,
    recordSchedulerRun,
    markSchedulerStopped
} = require('../utils/schedulerRegistry');

const RWQ_SYNC_CRON = '*/5 * * * *';
const RWQ_SYNC_TIMEZONE = 'America/El_Salvador';
const DEFAULT_LOOKBACK_DAYS = 45;
const DEFAULT_LIMIT = 300;

let rwqCronTask = null;
let rwqStartupTimer = null;
let rwqIo = null;
let syncInProgress = false;
let lastSyncResult = null;

function trimOrEmpty(val) {
    if (val === null || val === undefined) return '';
    return String(val).trim();
}

function trimOrNull(val) {
    const clean = trimOrEmpty(val);
    return clean === '' ? null : clean;
}

function toBoolInt(val) {
    if (val === true || val === 1) return 1;
    if (val === false || val === 0 || val === null || val === undefined) return 0;
    const normalized = String(val).trim().toLowerCase();
    return ['1', 's', 'y', 'true'].includes(normalized) ? 1 : 0;
}

function subtractDaysYmd(ymdStr, days) {
    const [y, m, d] = String(ymdStr).split('-').map(Number);
    const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) - Number(days || 0)));
    return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

async function ensureRrsRemesasSyncSchema(db) {
    await db.query(`
        CREATE TABLE IF NOT EXISTS rrs_remesas_sync_log (
            id INT AUTO_INCREMENT PRIMARY KEY,
            rrs_id INT NOT NULL,
            rrs_llave VARCHAR(50) NOT NULL,
            movimiento_bancario_id INT NULL,
            cuenta_bancaria_id INT NOT NULL,
            fingerprint VARCHAR(64) NOT NULL,
            fecha DATE NOT NULL,
            monto DECIMAL(14,2) NOT NULL DEFAULT 0.00,
            status ENUM('INSERTED','LINKED_EXISTING','SKIPPED_CLOSED_PERIOD') NOT NULL DEFAULT 'INSERTED',
            synced_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY uk_rrs_llave (rrs_llave),
            INDEX idx_rrs_id (rrs_id),
            INDEX idx_cuenta_fecha (cuenta_bancaria_id, fecha)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
}

/**
 * Sincronización incremental e idempotente de remesas RWQ% desde db_system_rrs.movimientos_bancarios
 * hacia db_sipe_admin.movimientos_bancarios.
 *
 * Garantías:
 *  - Doble anti-duplicado: tabla rrs_remesas_sync_log (uk_rrs_llave) + verificación de fingerprint y coincidencia exacta
 *    en movimientos_bancarios (incluyendo registros eliminados con deleted_at IS NOT NULL).
 *  - Respeta estrictamente períodos cerrados de conciliación (isDateInClosedPeriod).
 *  - Convención oficial de signos: RRS cargo -> SIPE Admin abono; RRS abono -> SIPE Admin cargo.
 *  - Emite eventos Socket.io (movimientos_updated / conciliacion_updated) solo para cuentas afectadas.
 */
async function syncRrsRwqRemesas(options = {}) {
    if (syncInProgress) {
        return {
            ok: true,
            skipped: true,
            reason: 'already_in_progress'
        };
    }

    syncInProgress = true;
    const startedAt = Date.now();
    try {
        const db = options.db || getDb();
        if (!db || typeof db.query !== 'function') {
            throw new Error('Base de datos principal no disponible');
        }
        const externalDb = options.externalDb || (await getExternalDb());
        if (!externalDb || typeof externalDb.query !== 'function') {
            throw new Error('Base de datos externa RRS no disponible');
        }
        const runInTransaction = options.withTransaction || withTransaction;
        const io = options.io !== undefined ? options.io : rwqIo;
        const dryRun = Boolean(options.dryRun);
        const lookbackDays = Math.min(180, Math.max(1, parseInt(options.lookbackDays, 10) || DEFAULT_LOOKBACK_DAYS));
        const limit = Math.min(1000, Math.max(10, parseInt(options.limit, 10) || DEFAULT_LIMIT));
        const referenceDate = parseStrictDBDate(options.referenceDate) || getElSalvadorTodayYMD();
        const cutoffYmd = subtractDaysYmd(referenceDate, lookbackDays);

        if (!dryRun) {
            await ensureRrsRemesasSyncSchema(db);
        }

        const [rrsRows] = await externalDb.query(
            `SELECT id, TRIM(llave) AS llave, TRIM(id_empresa) AS id_empresa, TRIM(numero_cuenta) AS numero_cuenta,
                    fecha, fecha_aplicado, TRIM(documento) AS documento, TRIM(concepto) AS concepto,
                    monto, cargo, abono, TRIM(cod_remesa) AS cod_remesa, TRIM(cod_cta) AS cod_cta,
                    TRIM(es_contabilizado) AS es_contabilizado, TRIM(num_partida) AS num_partida
             FROM movimientos_bancarios
             WHERE llave LIKE 'RWQ%'
             ORDER BY id DESC
             LIMIT ?`,
            [limit]
        );

        const candidates = (Array.isArray(rrsRows) ? rrsRows : [])
            .slice()
            .sort((a, b) => Number(a.id || 0) - Number(b.id || 0));

        const summary = {
            ok: true,
            dryRun,
            cutoff_fecha: cutoffYmd,
            scanned: candidates.length,
            inserted: 0,
            linked_existing: 0,
            skipped_already_synced: 0,
            skipped_out_of_window: 0,
            skipped_closed_period: 0,
            skipped_unresolved: 0,
            skipped_invalid: 0,
            affected_accounts: [],
            items_inserted: [],
            durationMs: 0
        };

        if (candidates.length === 0) {
            summary.durationMs = Date.now() - startedAt;
            lastSyncResult = { ...summary, ranAt: new Date().toISOString() };
            return summary;
        }

        // Cargar catálogos locales para resolver empresa, cuenta bancaria y tipo de remesa
        const [empRows] = await db.query('SELECT id, TRIM(codigo) AS codigo FROM empresas');
        const empIdByCode = new Map();
        const empCodeById = new Map();
        for (const e of (empRows || [])) {
            empIdByCode.set(trimOrEmpty(e.codigo), Number(e.id));
            empCodeById.set(Number(e.id), trimOrEmpty(e.codigo));
        }

        const [ctaRows] = await db.query('SELECT id, empresa_id, TRIM(numero) AS numero, activa FROM cuentas_bancarias');
        const ctaByEmpNum = new Map();
        const ctasByNum = new Map();
        for (const c of (ctaRows || [])) {
            const empCode = empCodeById.get(Number(c.empresa_id)) || '';
            const num = trimOrEmpty(c.numero);
            const rec = {
                id: Number(c.id),
                empresaId: Number(c.empresa_id),
                empCode,
                numero: num,
                activa: Boolean(c.activa)
            };
            if (empCode && num) {
                ctaByEmpNum.set(`${empCode}:${num}`, rec);
            }
            if (num) {
                if (!ctasByNum.has(num)) ctasByNum.set(num, []);
                ctasByNum.get(num).push(rec);
            }
        }

        const [remRows] = await db.query('SELECT id, empresa_id, TRIM(codigo) AS codigo FROM tipos_remesas');
        const remesaByEmpCod = new Map();
        for (const r of (remRows || [])) {
            remesaByEmpCod.set(`${Number(r.empresa_id)}:${trimOrEmpty(r.codigo).toUpperCase()}`, Number(r.id));
        }

        const resolveAccount = (rawEmpCode, rawNumCuenta) => {
            const empCode = trimOrEmpty(rawEmpCode);
            const num = trimOrEmpty(rawNumCuenta);
            if (!num) return null;
            if (empCode && ctaByEmpNum.has(`${empCode}:${num}`)) {
                return ctaByEmpNum.get(`${empCode}:${num}`);
            }
            const byNum = ctasByNum.get(num) || [];
            if (byNum.length === 1) return byNum[0];
            const activeMatches = byNum.filter((x) => x.activa);
            if (activeMatches.length === 1) return activeMatches[0];
            return null;
        };

        const resolveTipoRemesaId = (empresaId, rawCod) => {
            const cod = trimOrEmpty(rawCod).toUpperCase();
            if (cod && remesaByEmpCod.has(`${empresaId}:${cod}`)) {
                return remesaByEmpCod.get(`${empresaId}:${cod}`);
            }
            if (remesaByEmpCod.has(`${empresaId}:01`)) {
                return remesaByEmpCod.get(`${empresaId}:01`);
            }
            if (remesaByEmpCod.has(`${empresaId}:RM`)) {
                return remesaByEmpCod.get(`${empresaId}:RM`);
            }
            return null;
        };

        // Pre-filtrar llaves ya sincronizadas en rrs_remesas_sync_log
        const alreadySyncedLlaves = new Set();
        const candidateLlaves = candidates.map((m) => trimOrEmpty(m.llave)).filter(Boolean);
        if (candidateLlaves.length > 0) {
            try {
                const placeholders = candidateLlaves.map(() => '?').join(',');
                const [logRows] = await db.query(
                    `SELECT rrs_llave, status FROM rrs_remesas_sync_log WHERE rrs_llave IN (${placeholders})`,
                    candidateLlaves
                );
                for (const lr of (logRows || [])) {
                    if (lr.status === 'INSERTED' || lr.status === 'LINKED_EXISTING') {
                        alreadySyncedLlaves.add(trimOrEmpty(lr.rrs_llave));
                    }
                }
            } catch (errLog) {
                if (!errLog || (errLog.code !== 'ER_NO_SUCH_TABLE' && errLog.errno !== 1146)) {
                    throw errLog;
                }
            }
        }

        const affectedAccountSet = new Set();

        for (const m of candidates) {
            const rrsLlave = trimOrEmpty(m.llave);
            const rrsId = Number(m.id || 0);
            if (!rrsLlave) {
                summary.skipped_invalid++;
                continue;
            }
            if (alreadySyncedLlaves.has(rrsLlave)) {
                summary.skipped_already_synced++;
                continue;
            }

            const dbFecha = parseStrictDBDate(m.fecha);
            if (!dbFecha) {
                summary.skipped_invalid++;
                continue;
            }
            if (dbFecha < cutoffYmd) {
                summary.skipped_out_of_window++;
                continue;
            }

            const resolvedAcc = resolveAccount(m.id_empresa, m.numero_cuenta);
            if (!resolvedAcc) {
                summary.skipped_unresolved++;
                continue;
            }

            // Convención RRS (+cargo = ingreso banco / -abono = salida banco) -> SIPE Admin (+abono / -cargo)
            const sipeAbono = round2(m.cargo || 0);
            const sipeCargo = round2(m.abono || 0);
            const rawMonto = round2(m.monto || 0);
            const sipeMonto = rawMonto > 0 ? rawMonto : round2(Math.max(sipeCargo, sipeAbono));
            if (sipeMonto <= 0 || (sipeAbono <= 0 && sipeCargo <= 0)) {
                summary.skipped_invalid++;
                continue;
            }

            const rawFechaApl = trimOrEmpty(m.fecha_aplicado);
            const dbFechaAplicado = rawFechaApl ? parseStrictDBDate(rawFechaApl) : null;
            const documento = trimOrEmpty(m.documento).slice(0, 50);
            const concepto = trimOrEmpty(m.concepto).slice(0, 255);
            const tipoRemesaId = resolveTipoRemesaId(resolvedAcc.empresaId, m.cod_remesa);
            const fingerprint = computeMovementFingerprint({
                cuentaBancariaId: resolvedAcc.id,
                fecha: dbFecha,
                documento,
                cargo: sipeCargo,
                abono: sipeAbono,
                concepto
            });

            if (dryRun) {
                const [existingRows] = await db.query(
                    `SELECT id FROM movimientos_bancarios
                     WHERE cuenta_bancaria_id = ?
                       AND (
                           fingerprint = ?
                           OR (fecha = ? AND TRIM(COALESCE(documento, '')) = ?
                               AND ABS(abono - ?) < 0.005 AND ABS(cargo - ?) < 0.005
                               AND UPPER(TRIM(COALESCE(concepto, ''))) = UPPER(TRIM(?)))
                       )
                     LIMIT 1`,
                    [resolvedAcc.id, fingerprint, dbFecha, documento, sipeAbono, sipeCargo, concepto]
                );
                if (existingRows && existingRows.length > 0) {
                    summary.linked_existing++;
                } else {
                    const lockCheck = await isDateInClosedPeriod(db, resolvedAcc.id, [dbFecha, dbFechaAplicado]);
                    if (lockCheck.closed) {
                        summary.skipped_closed_period++;
                    } else {
                        summary.inserted++;
                        affectedAccountSet.add(resolvedAcc.id);
                        summary.items_inserted.push({
                            rrs_id: rrsId,
                            rrs_llave: rrsLlave,
                            cuenta_bancaria_id: resolvedAcc.id,
                            numero_cuenta: resolvedAcc.numero,
                            fecha: dbFecha,
                            documento,
                            concepto,
                            abono: sipeAbono,
                            cargo: sipeCargo,
                            monto: sipeMonto
                        });
                    }
                }
                continue;
            }

            const txOutcome = await runInTransaction(async (conn) => {
                // 1. Re-chequear log dentro de transacción para evitar carreras concurrentes
                const [logHit] = await conn.query(
                    'SELECT id, status FROM rrs_remesas_sync_log WHERE rrs_llave = ? LIMIT 1 FOR UPDATE',
                    [rrsLlave]
                );
                if (logHit && logHit.length > 0 && (logHit[0].status === 'INSERTED' || logHit[0].status === 'LINKED_EXISTING')) {
                    return { action: 'already_synced' };
                }

                // 2. Verificar si ya existe en movimientos_bancarios (incluyendo eliminados para no resucitar)
                const [existingRows] = await conn.query(
                    `SELECT id FROM movimientos_bancarios
                     WHERE cuenta_bancaria_id = ?
                       AND (
                           fingerprint = ?
                           OR (fecha = ? AND TRIM(COALESCE(documento, '')) = ?
                               AND ABS(abono - ?) < 0.005 AND ABS(cargo - ?) < 0.005
                               AND UPPER(TRIM(COALESCE(concepto, ''))) = UPPER(TRIM(?)))
                       )
                     LIMIT 1 FOR UPDATE`,
                    [resolvedAcc.id, fingerprint, dbFecha, documento, sipeAbono, sipeCargo, concepto]
                );

                if (existingRows && existingRows.length > 0) {
                    const existingId = Number(existingRows[0].id);
                    await conn.query(
                        `INSERT INTO rrs_remesas_sync_log
                            (rrs_id, rrs_llave, movimiento_bancario_id, cuenta_bancaria_id, fingerprint, fecha, monto, status)
                         VALUES (?, ?, ?, ?, ?, ?, ?, 'LINKED_EXISTING')
                         ON DUPLICATE KEY UPDATE movimiento_bancario_id = VALUES(movimiento_bancario_id), status = 'LINKED_EXISTING', synced_at = CURRENT_TIMESTAMP`,
                        [rrsId, rrsLlave, existingId, resolvedAcc.id, fingerprint, dbFecha, sipeMonto]
                    );
                    return { action: 'linked_existing', existingId };
                }

                // 3. Respetar períodos cerrados de conciliación
                const lockCheck = await isDateInClosedPeriod(conn, resolvedAcc.id, [dbFecha, dbFechaAplicado]);
                if (lockCheck.closed) {
                    return { action: 'closed_period', lockedDate: lockCheck.lockedDate };
                }

                // 4. Insertar movimiento bancario con convención oficial y fingerprint
                const [insRes] = await conn.query(
                    `INSERT INTO movimientos_bancarios
                        (empresa_id, cuenta_bancaria_id, fecha, fecha_aplicado, documento, concepto,
                         monto, cargo, abono, tipo_remesa_id, cod_cta, es_contabilizado, num_partida,
                         fingerprint, created_by, version)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
                    [
                        resolvedAcc.empresaId,
                        resolvedAcc.id,
                        dbFecha,
                        dbFechaAplicado,
                        documento,
                        concepto,
                        sipeMonto,
                        sipeCargo,
                        sipeAbono,
                        tipoRemesaId,
                        trimOrNull(m.cod_cta),
                        toBoolInt(m.es_contabilizado),
                        trimOrNull(m.num_partida),
                        fingerprint,
                        options.user?.id || null
                    ]
                );
                const newMovId = Number(insRes.insertId);

                await conn.query(
                    `INSERT INTO rrs_remesas_sync_log
                        (rrs_id, rrs_llave, movimiento_bancario_id, cuenta_bancaria_id, fingerprint, fecha, monto, status)
                     VALUES (?, ?, ?, ?, ?, ?, ?, 'INSERTED')
                     ON DUPLICATE KEY UPDATE movimiento_bancario_id = VALUES(movimiento_bancario_id), status = 'INSERTED', synced_at = CURRENT_TIMESTAMP`,
                    [rrsId, rrsLlave, newMovId, resolvedAcc.id, fingerprint, dbFecha, sipeMonto]
                );

                await recordBankAudit(conn, {
                    cuentaBancariaId: resolvedAcc.id,
                    entidad: 'movimientos_bancarios',
                    entidadId: newMovId,
                    accion: 'SYNC_RWQ_RRS',
                    user: options.user || null,
                    ipAddress: options.ipAddress || null,
                    motivo: `Sincronización incremental remesa ${rrsLlave} desde RRS`,
                    after: {
                        id: newMovId,
                        rrs_id: rrsId,
                        rrs_llave: rrsLlave,
                        fecha: dbFecha,
                        documento,
                        concepto,
                        abono: sipeAbono,
                        cargo: sipeCargo,
                        monto: sipeMonto
                    }
                });

                return { action: 'inserted', movId: newMovId };
            });

            if (txOutcome.action === 'already_synced') {
                summary.skipped_already_synced++;
            } else if (txOutcome.action === 'linked_existing') {
                summary.linked_existing++;
            } else if (txOutcome.action === 'closed_period') {
                summary.skipped_closed_period++;
            } else if (txOutcome.action === 'inserted') {
                summary.inserted++;
                affectedAccountSet.add(resolvedAcc.id);
                summary.items_inserted.push({
                    id: txOutcome.movId,
                    rrs_id: rrsId,
                    rrs_llave: rrsLlave,
                    cuenta_bancaria_id: resolvedAcc.id,
                    numero_cuenta: resolvedAcc.numero,
                    fecha: dbFecha,
                    documento,
                    concepto,
                    abono: sipeAbono,
                    cargo: sipeCargo,
                    monto: sipeMonto
                });
            }
        }

        summary.affected_accounts = [...affectedAccountSet];
        if (!dryRun && io && summary.affected_accounts.length > 0) {
            for (const ctaId of summary.affected_accounts) {
                emitBankUpdate(io, 'movimientos_updated', { cuenta_bancaria_id: ctaId, accion: 'SYNC_RWQ_RRS' });
                emitBankUpdate(io, 'conciliacion_updated', { cuenta_bancaria_id: ctaId, accion: 'SYNC_RWQ_RRS' });
            }
        }

        summary.durationMs = Date.now() - startedAt;
        lastSyncResult = { ...summary, ranAt: new Date().toISOString() };
        if (!dryRun && summary.inserted > 0) {
            console.log(
                `[RrsRemesasSync] ✅ ${summary.inserted} remesa(s) RWQ sincronizada(s) desde RRS ` +
                `(cuentas: ${summary.affected_accounts.join(', ')}, vinculadas previas: ${summary.linked_existing}, ${summary.durationMs}ms).`
            );
        }
        return summary;
    } finally {
        syncInProgress = false;
    }
}

function initRrsRemesasSyncScheduler(io = null) {
    rwqIo = io || rwqIo;
    if (process.env.NODE_ENV === 'test') return null;

    if (process.env.NODE_APP_INSTANCE !== undefined && process.env.NODE_APP_INSTANCE !== '0') {
        console.log(`[RrsRemesasSync] Instancia secundaria PM2 (#${process.env.NODE_APP_INSTANCE}) detectada. Cron omitido.`);
        return null;
    }

    stopRrsRemesasSyncScheduler();

    registerScheduler('rrsRemesasSync', {
        cronExpression: RWQ_SYNC_CRON,
        timezone: RWQ_SYNC_TIMEZONE,
        status: 'running'
    });

    const runTracked = async (trigger) => {
        const t0 = Date.now();
        try {
            const res = await syncRrsRwqRemesas({ io: rwqIo });
            recordSchedulerRun('rrsRemesasSync', {
                ok: true,
                durationMs: Date.now() - t0,
                details: {
                    trigger,
                    inserted: res.inserted || 0,
                    linked_existing: res.linked_existing || 0,
                    skipped_closed_period: res.skipped_closed_period || 0
                }
            });
        } catch (err) {
            console.warn(`[RrsRemesasSync] Error en sincronización (${trigger}):`, err.message);
            recordSchedulerRun('rrsRemesasSync', {
                ok: false,
                durationMs: Date.now() - t0,
                error: err
            });
        }
    };

    rwqCronTask = cron.schedule(RWQ_SYNC_CRON, () => runTracked('cron'), {
        timezone: RWQ_SYNC_TIMEZONE
    });

    rwqStartupTimer = setTimeout(() => {
        rwqStartupTimer = null;
        runTracked('startup');
    }, 15000);
    if (rwqStartupTimer && typeof rwqStartupTimer.unref === 'function') {
        rwqStartupTimer.unref();
    }

    console.log(`[RrsRemesasSync] Scheduler activo (cada 5 min ${RWQ_SYNC_TIMEZONE}, sincronización incremental RWQ RRS -> SIPE Admin).`);
    return rwqCronTask;
}

function stopRrsRemesasSyncScheduler() {
    if (rwqStartupTimer) {
        clearTimeout(rwqStartupTimer);
        rwqStartupTimer = null;
    }
    if (rwqCronTask && typeof rwqCronTask.stop === 'function') {
        try {
            rwqCronTask.stop();
        } catch (_) {
            // noop
        }
    }
    rwqCronTask = null;
    markSchedulerStopped('rrsRemesasSync');
}

function getRrsRemesasSyncStatus() {
    return {
        inProgress: syncInProgress,
        cronExpression: RWQ_SYNC_CRON,
        timezone: RWQ_SYNC_TIMEZONE,
        lastResult: lastSyncResult
    };
}

module.exports = {
    RWQ_SYNC_CRON,
    RWQ_SYNC_TIMEZONE,
    ensureRrsRemesasSyncSchema,
    syncRrsRwqRemesas,
    initRrsRemesasSyncScheduler,
    stopRrsRemesasSyncScheduler,
    getRrsRemesasSyncStatus
};

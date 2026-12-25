const crypto = require('crypto');
const { getDb, withTransaction } = require('../db');
const {
    round2,
    parseStrictDBDate,
    computeMovementFingerprint,
    isDateInClosedPeriod,
    recordBankAudit,
    emitBankUpdate
} = require('./bancosIntegrityService');

function trimOrEmpty(val) {
    if (val === null || val === undefined) return '';
    return String(val).trim();
}

function isRowContabilizado(row) {
    return Boolean(
        row && (
            row.es_contabilizado == 1 ||
            row.es_contabilizado === true ||
            row.es_contabilizado === 'S' ||
            (row.num_partida && String(row.num_partida).trim() !== '')
        )
    );
}

function generateTempChequeLlave() {
    return 'T' + crypto.randomBytes(9).toString('hex');
}

async function ensureConsultaPedidosBankLinksSchema(dbOrConn) {
    await dbOrConn.query(`
        CREATE TABLE IF NOT EXISTS consulta_pedidos_bank_links (
            id INT AUTO_INCREMENT PRIMARY KEY,
            pedido_id VARCHAR(50) NOT NULL,
            source_type ENUM('transfer','cheque') NOT NULL,
            target_table ENUM('movimientos_bancarios','cheques') NOT NULL,
            target_id INT NOT NULL,
            cuenta_bancaria_id INT NOT NULL,
            documento VARCHAR(100) NULL,
            rrs_llave VARCHAR(50) NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            UNIQUE KEY uk_pedido_target (pedido_id, target_table, target_id),
            INDEX idx_pedido_id (pedido_id),
            INDEX idx_target (target_table, target_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
}

async function resolveSipeAdminAccount(conn, accountRef) {
    const raw = trimOrEmpty(accountRef);
    const clean = raw.replace(/\s+/g, '');
    const last4 = clean.slice(-4);
    if (!clean) return null;

    const queries = [
        [
            'SELECT id, empresa_id, numero, cod_cta, activa FROM cuentas_bancarias WHERE numero = ? ORDER BY activa DESC, id DESC LIMIT 1',
            [raw]
        ],
        [
            'SELECT id, empresa_id, numero, cod_cta, activa FROM cuentas_bancarias WHERE REPLACE(numero, " ", "") = ? ORDER BY activa DESC, id DESC LIMIT 1',
            [clean]
        ]
    ];

    if (last4.length === 4) {
        queries.push([
            'SELECT id, empresa_id, numero, cod_cta, activa FROM cuentas_bancarias WHERE numero LIKE ? ORDER BY activa DESC, id DESC LIMIT 1',
            [`%${last4}`]
        ]);
    }

    for (const [sql, params] of queries) {
        const [rows] = await conn.query(sql, params);
        if (rows && rows.length > 0) {
            return {
                id: Number(rows[0].id),
                empresa_id: Number(rows[0].empresa_id),
                numero: trimOrEmpty(rows[0].numero),
                cod_cta: rows[0].cod_cta || null,
                activa: Boolean(rows[0].activa)
            };
        }
    }
    return null;
}

async function resolveTipoRemesaId(conn, empresaId, preferredCodes = ['02', 'NC', 'TR']) {
    for (const code of preferredCodes) {
        const [rows] = await conn.query(
            'SELECT id FROM tipos_remesas WHERE empresa_id = ? AND UPPER(TRIM(codigo)) = ? LIMIT 1',
            [empresaId, String(code).trim().toUpperCase()]
        );
        if (rows && rows[0]?.id) {
            return Number(rows[0].id);
        }
    }
    return null;
}

async function upsertBankLink(conn, { pedidoId, sourceType, targetTable, targetId, cuentaBancariaId, documento = null, rrsLlave = null }) {
    await conn.query(
        `INSERT INTO consulta_pedidos_bank_links
            (pedido_id, source_type, target_table, target_id, cuenta_bancaria_id, documento, rrs_llave)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
            source_type = VALUES(source_type),
            cuenta_bancaria_id = VALUES(cuenta_bancaria_id),
            documento = VALUES(documento),
            rrs_llave = COALESCE(VALUES(rrs_llave), rrs_llave)`,
        [
            String(pedidoId),
            sourceType,
            targetTable,
            Number(targetId),
            Number(cuentaBancariaId),
            documento ? String(documento).slice(0, 100) : null,
            rrsLlave ? String(rrsLlave).slice(0, 50) : null
        ]
    );
}

/**
 * Valida un cheque en db_sipe_admin.cheques (soporta cheques creados desde SIPE Admin Web).
 */
async function validateVoucherInSipeAdmin(dbOrPool, { account, cheque }) {
    const db = dbOrPool || getDb();
    if (!db || typeof db.query !== 'function') {
        return { exists: false };
    }
    const cleanAccount = trimOrEmpty(account);
    const cleanCheque = trimOrEmpty(cheque);
    if (!cleanAccount || !cleanCheque) {
        return { exists: false };
    }

    const cuenta = await resolveSipeAdminAccount(db, cleanAccount);
    if (!cuenta) {
        return { exists: false };
    }

    const [rows] = await db.query(
        `SELECT id, llave, cheque, valor, concepto, a_nombre, fecha,
                es_reservado, fue_noemitido, cheque_anulado, es_contabilizado, num_partida
         FROM cheques
         WHERE cuenta_bancaria_id = ?
           AND TRIM(cheque) = ?
           AND deleted_at IS NULL
         ORDER BY id DESC
         LIMIT 1`,
        [cuenta.id, cleanCheque]
    );

    if (!rows || rows.length === 0) {
        return { exists: false };
    }

    const row = rows[0];
    if (row.cheque_anulado) {
        return {
            exists: false,
            annulled: true,
            message: `El cheque #${cleanCheque} está anulado en SIPE Admin y no puede asignarse al pedido.`
        };
    }

    return {
        exists: true,
        source: 'sipe_admin',
        voucher: {
            id: Number(row.id),
            llave: row.llave || null,
            numero_cuenta: cuenta.numero,
            cheque: trimOrEmpty(row.cheque),
            valor: round2(row.valor || 0),
            concepto: row.concepto || '',
            a_nombre: row.a_nombre || '',
            es_reservado: row.es_reservado ? 1 : 0,
            fue_noemitido: row.fue_noemitido ? 1 : 0,
            cheque_anulado: 0,
            es_contabilizado: isRowContabilizado(row) ? 1 : 0,
            id_origen: null
        }
    };
}

/**
 * Pre-validaciones bancarias en db_sipe_admin ANTES de confirmar cambios en RRS:
 *  - Períodos cerrados de conciliación (423)
 *  - Registros previamente vinculados ya contabilizados (409)
 *  - Cheques anulados o ya contabilizados en otra operación (409)
 *  - Transferencias duplicadas (400)
 */
async function validateReceiveBankPreconditions(dbOrPool, {
    orderId,
    metodoPago,
    numeroCuenta,
    referencia,
    montoTransfer,
    fechaPago,
    fechaDescarga,
    cheques = []
}) {
    const db = dbOrPool || getDb();
    if (!db || typeof db.query !== 'function') {
        return { ok: true, skipped: true };
    }

    await ensureConsultaPedidosBankLinksSchema(db);

    const strOrderId = String(orderId);
    const [existingLinks] = await db.query(
        `SELECT id, source_type, target_table, target_id, cuenta_bancaria_id, documento
         FROM consulta_pedidos_bank_links
         WHERE pedido_id = ?`,
        [strOrderId]
    );

    const linkedMovIds = new Set(
        (existingLinks || [])
            .filter((l) => l.target_table === 'movimientos_bancarios')
            .map((l) => Number(l.target_id))
    );
    const linkedChequeIds = new Set(
        (existingLinks || [])
            .filter((l) => l.target_table === 'cheques')
            .map((l) => Number(l.target_id))
    );

    // Verificar si algún movimiento vinculado previo ya está contabilizado antes de modificarlo/eliminarlo
    if (linkedMovIds.size > 0) {
        const ids = [...linkedMovIds];
        const placeholders = ids.map(() => '?').join(',');
        const [movRows] = await db.query(
            `SELECT id, documento, num_partida, es_contabilizado
             FROM movimientos_bancarios
             WHERE id IN (${placeholders}) AND deleted_at IS NULL`,
            ids
        );
        const posted = (movRows || []).find(isRowContabilizado);
        if (posted) {
            return {
                ok: false,
                statusCode: 409,
                error: `La transferencia bancaria previa (Ref. ${posted.documento || posted.id}) del pedido ya está contabilizada en SIPE Admin y no puede sobrescribirse.`
            };
        }
    }

    if (metodoPago === 'TRANSFERENCIA') {
        const fechaIso = parseStrictDBDate(fechaPago || fechaDescarga);
        if (!fechaIso) {
            return { ok: false, statusCode: 400, error: 'Fecha de pago inválida para registro bancario.' };
        }

        const cuenta = await resolveSipeAdminAccount(db, numeroCuenta);
        if (!cuenta) {
            return {
                ok: false,
                statusCode: 400,
                error: `No se encontró la cuenta bancaria "${numeroCuenta}" en SIPE Admin.`
            };
        }

        const lockCheck = await isDateInClosedPeriod(db, cuenta.id, [fechaIso]);
        if (lockCheck.closed) {
            return {
                ok: false,
                statusCode: 423,
                error: `Período de conciliación cerrado hasta ${lockCheck.lockedDate} para la cuenta ${cuenta.numero}.`
            };
        }

        // Si había cheques vinculados previos, verificar que no estén contabilizados antes de liberarlos
        if (linkedChequeIds.size > 0) {
            const ids = [...linkedChequeIds];
            const placeholders = ids.map(() => '?').join(',');
            const [chqRows] = await db.query(
                `SELECT id, cheque, num_partida, es_contabilizado
                 FROM cheques
                 WHERE id IN (${placeholders}) AND deleted_at IS NULL`,
                ids
            );
            const postedChq = (chqRows || []).find(isRowContabilizado);
            if (postedChq) {
                return {
                    ok: false,
                    statusCode: 409,
                    error: `El cheque previo #${postedChq.cheque} del pedido ya está contabilizado en SIPE Admin y no puede liberarse.`
                };
            }
        }

        // Verificar duplicado en db_sipe_admin.movimientos_bancarios
        const cleanRef = trimOrEmpty(referencia);
        const montoRounded = round2(montoTransfer);
        const [dupMovs] = await db.query(
            `SELECT id, fecha, cargo, abono, monto, es_contabilizado, num_partida
             FROM movimientos_bancarios
             WHERE cuenta_bancaria_id = ?
               AND TRIM(documento) = ?
               AND deleted_at IS NULL`,
            [cuenta.id, cleanRef]
        );

        for (const m of (dupMovs || [])) {
            const movId = Number(m.id);
            if (linkedMovIds.has(movId)) continue;

            // Revisar si está vinculado a OTRO pedido
            const [otherLink] = await db.query(
                `SELECT pedido_id FROM consulta_pedidos_bank_links
                 WHERE target_table = 'movimientos_bancarios' AND target_id = ? AND pedido_id != ?
                 LIMIT 1`,
                [movId, strOrderId]
            );
            if (otherLink && otherLink.length > 0) {
                return {
                    ok: false,
                    statusCode: 400,
                    error: `Transferencia Repetida. La referencia ${cleanRef} ya está asociada al pedido #${otherLink[0].pedido_id} en SIPE Admin.`
                };
            }

            // Si coincide exactamente en fecha y cargo (ej. ingresado manualmente antes), permitimos vincularlo idempotentemente
            const mFecha = parseStrictDBDate(m.fecha);
            const mCargo = round2(m.cargo || 0);
            if (mFecha === fechaIso && Math.abs(mCargo - montoRounded) < 0.01) {
                continue;
            }

            return {
                ok: false,
                statusCode: 400,
                error: `Transferencia Repetida. Ya existe un movimiento bancario en SIPE Admin con cuenta ${cuenta.numero} y referencia ${cleanRef}.`
            };
        }

        return { ok: true, cuenta, fechaIso };
    }

    // Método CHEQUE
    const fechaIso = parseStrictDBDate(fechaDescarga);
    if (!fechaIso) {
        return { ok: false, statusCode: 400, error: 'Fecha de descarga inválida para registro de cheques.' };
    }

    const incomingKeys = new Set();
    for (const chq of (Array.isArray(cheques) ? cheques : [])) {
        const numCta = trimOrEmpty(chq.numero_cuenta);
        const numCheque = trimOrEmpty(chq.cheque);
        const valor = round2(chq.valor || 0);
        if (!numCta || !numCheque || valor <= 0) continue;

        const cuenta = await resolveSipeAdminAccount(db, numCta);
        if (!cuenta) {
            return {
                ok: false,
                statusCode: 400,
                error: `No se encontró la cuenta bancaria "${numCta}" en SIPE Admin para el cheque #${numCheque}.`
            };
        }

        const lockCheck = await isDateInClosedPeriod(db, cuenta.id, [fechaIso]);
        if (lockCheck.closed) {
            return {
                ok: false,
                statusCode: 423,
                error: `Período de conciliación cerrado hasta ${lockCheck.lockedDate} para la cuenta ${cuenta.numero}.`
            };
        }

        const [existingChqs] = await db.query(
            `SELECT id, cheque, valor, cheque_anulado, es_contabilizado, num_partida
             FROM cheques
             WHERE cuenta_bancaria_id = ? AND TRIM(cheque) = ? AND deleted_at IS NULL
             ORDER BY id DESC
             LIMIT 1`,
            [cuenta.id, numCheque]
        );

        if (existingChqs && existingChqs[0]) {
            const ex = existingChqs[0];
            if (ex.cheque_anulado) {
                return {
                    ok: false,
                    statusCode: 409,
                    error: `El cheque #${numCheque} está anulado en SIPE Admin y no puede asignarse al pedido.`
                };
            }
            if (isRowContabilizado(ex) && !linkedChequeIds.has(Number(ex.id))) {
                return {
                    ok: false,
                    statusCode: 409,
                    error: `El cheque #${numCheque} ya está contabilizado en SIPE Admin y no puede modificarse.`
                };
            }
            incomingKeys.add(Number(ex.id));
        }
    }

    // Verificar cheques previos que se liberarían (no están en la nueva lista)
    const toReleaseIds = [...linkedChequeIds].filter((cid) => !incomingKeys.has(cid));
    if (toReleaseIds.length > 0) {
        const placeholders = toReleaseIds.map(() => '?').join(',');
        const [chqRows] = await db.query(
            `SELECT id, cheque, num_partida, es_contabilizado
             FROM cheques
             WHERE id IN (${placeholders}) AND deleted_at IS NULL`,
            toReleaseIds
        );
        const postedChq = (chqRows || []).find(isRowContabilizado);
        if (postedChq) {
            return {
                ok: false,
                statusCode: 409,
                error: `El cheque previo #${postedChq.cheque} del pedido ya está contabilizado en SIPE Admin y no puede liberarse.`
            };
        }
    }

    return { ok: true, fechaIso };
}

async function releaseLinkedOrderCheques(conn, {
    orderId,
    previousRrsVouchers = [],
    keepChequeIds = new Set(),
    user = null,
    ipAddress = null
}) {
    const strOrderId = String(orderId);
    const affectedAccounts = new Set();

    const [mapped] = await conn.query(
        `SELECT id, target_id, cuenta_bancaria_id
         FROM consulta_pedidos_bank_links
         WHERE pedido_id = ? AND target_table = 'cheques'`,
        [strOrderId]
    );

    const candidateIds = new Set((mapped || []).map((m) => Number(m.target_id)));

    for (const pv of (Array.isArray(previousRrsVouchers) ? previousRrsVouchers : [])) {
        const numCta = trimOrEmpty(pv?.numero_cuenta);
        const numChq = trimOrEmpty(pv?.cheque);
        if (!numCta || !numChq) continue;

        const cta = await resolveSipeAdminAccount(conn, numCta);
        if (!cta) continue;

        let found = [];
        if (pv.llave) {
            [found] = await conn.query(
                'SELECT id FROM cheques WHERE cuenta_bancaria_id = ? AND TRIM(cheque) = ? AND llave = ? AND deleted_at IS NULL LIMIT 1',
                [cta.id, numChq, trimOrEmpty(pv.llave)]
            );
        }
        if (!found || found.length === 0) {
            [found] = await conn.query(
                'SELECT id FROM cheques WHERE cuenta_bancaria_id = ? AND TRIM(cheque) = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT 1',
                [cta.id, numChq]
            );
        }
        if (found && found[0]?.id) {
            candidateIds.add(Number(found[0].id));
        }
    }

    const releaseIds = [...candidateIds].filter((cid) => !keepChequeIds.has(cid));
    if (releaseIds.length > 0) {
        const placeholders = releaseIds.map(() => '?').join(',');
        const [beforeRows] = await conn.query(
            `SELECT id, cuenta_bancaria_id, cheque, valor, concepto, fecha, es_reservado, fue_noemitido, es_contabilizado, num_partida
             FROM cheques
             WHERE id IN (${placeholders}) AND deleted_at IS NULL`,
            releaseIds
        );

        for (const row of (beforeRows || [])) {
            if (isRowContabilizado(row)) continue;
            await conn.query(
                `UPDATE cheques
                 SET es_reservado = 1,
                     fue_noemitido = 0,
                     concepto = '***** CHEQUE NO EMITIDO *****',
                     valor = 0.00,
                     fecha = NULL,
                     updated_by = ?
                 WHERE id = ? AND deleted_at IS NULL AND (es_contabilizado = 0 OR es_contabilizado IS NULL)`,
                [user?.id || null, row.id]
            );
            affectedAccounts.add(Number(row.cuenta_bancaria_id));
            await recordBankAudit(conn, {
                cuentaBancariaId: Number(row.cuenta_bancaria_id),
                entidad: 'cheques',
                entidadId: row.id,
                accion: 'RELEASE_PEDIDO_CHEQUE',
                user,
                ipAddress,
                before: {
                    cheque: row.cheque,
                    valor: round2(row.valor),
                    concepto: row.concepto,
                    fecha: parseStrictDBDate(row.fecha)
                },
                after: {
                    cheque: row.cheque,
                    valor: 0,
                    es_reservado: 1,
                    fecha: null,
                    pedido_id: strOrderId
                }
            });
        }
    }

    // Eliminar links obsoletos
    if (keepChequeIds.size === 0) {
        await conn.query(
            `DELETE FROM consulta_pedidos_bank_links WHERE pedido_id = ? AND target_table = 'cheques'`,
            [strOrderId]
        );
    } else {
        const keepList = [...keepChequeIds];
        const placeholders = keepList.map(() => '?').join(',');
        await conn.query(
            `DELETE FROM consulta_pedidos_bank_links
             WHERE pedido_id = ? AND target_table = 'cheques' AND target_id NOT IN (${placeholders})`,
            [strOrderId, ...keepList]
        );
    }

    return affectedAccounts;
}

/**
 * Sincroniza la transferencia bancaria de un pedido recibido hacia db_sipe_admin.movimientos_bancarios.
 */
async function syncOrderTransferToSipeAdmin({
    withTransaction: txRunner,
    io = null,
    user = null,
    ipAddress = null,
    orderId,
    numeroCuenta,
    referencia,
    monto,
    fechaPago,
    concepto,
    rrsLlave = null,
    previousRrsVouchers = []
}) {
    const runInTransaction = txRunner || withTransaction;
    const fechaIso = parseStrictDBDate(fechaPago);
    if (!fechaIso) {
        throw new Error('Fecha de pago inválida para sincronizar transferencia a SIPE Admin');
    }

    const strOrderId = String(orderId);
    const cleanRef = trimOrEmpty(referencia).slice(0, 100);
    const cleanConcepto = trimOrEmpty(concepto).slice(0, 255);
    const montoNum = round2(monto);

    const txResult = await runInTransaction(async (conn) => {
        await ensureConsultaPedidosBankLinksSchema(conn);

        const releasedChequeAccounts = await releaseLinkedOrderCheques(conn, {
            orderId: strOrderId,
            previousRrsVouchers,
            user,
            ipAddress
        });

        const cuenta = await resolveSipeAdminAccount(conn, numeroCuenta);
        if (!cuenta) {
            throw new Error(`No se encontró la cuenta bancaria "${numeroCuenta}" en SIPE Admin`);
        }

        const tipoRemesaId = await resolveTipoRemesaId(conn, cuenta.empresa_id, ['02', 'NC', 'TR']);
        const fingerprint = computeMovementFingerprint({
            cuentaBancariaId: cuenta.id,
            fecha: fechaIso,
            documento: cleanRef,
            cargo: montoNum,
            abono: 0,
            concepto: cleanConcepto
        });

        let existing = null;
        let matchedViaManual = false;

        // 1. Buscar movimiento previamente vinculado a este pedido
        const [mapped] = await conn.query(
            `SELECT target_id FROM consulta_pedidos_bank_links
             WHERE pedido_id = ? AND target_table = 'movimientos_bancarios'
             ORDER BY id DESC LIMIT 1`,
            [strOrderId]
        );
        if (mapped && mapped[0]?.target_id) {
            const [rows] = await conn.query(
                `SELECT id, cuenta_bancaria_id, fecha, fecha_aplicado, documento, concepto, cargo, abono, monto, es_contabilizado, num_partida
                 FROM movimientos_bancarios
                 WHERE id = ? AND deleted_at IS NULL
                 LIMIT 1 FOR UPDATE`,
                [mapped[0].target_id]
            );
            existing = rows?.[0] || null;
        }

        // 2. Buscar por fingerprint oficial (anti-duplicado)
        if (!existing) {
            const [fpRows] = await conn.query(
                `SELECT id, cuenta_bancaria_id, fecha, fecha_aplicado, documento, concepto, cargo, abono, monto, es_contabilizado, num_partida
                 FROM movimientos_bancarios
                 WHERE fingerprint = ? AND deleted_at IS NULL
                 LIMIT 1 FOR UPDATE`,
                [fingerprint]
            );
            existing = fpRows?.[0] || null;
            if (existing) matchedViaManual = true;
        }

        // 3. Buscar coincidencia exacta de cuenta + documento + fecha + cargo (ej. ingresado manualmente antes)
        if (!existing) {
            const [exactRows] = await conn.query(
                `SELECT id, cuenta_bancaria_id, fecha, fecha_aplicado, documento, concepto, cargo, abono, monto, es_contabilizado, num_partida
                 FROM movimientos_bancarios
                 WHERE cuenta_bancaria_id = ?
                   AND TRIM(documento) = ?
                   AND fecha = ?
                   AND ABS(cargo - ?) < 0.01
                   AND deleted_at IS NULL
                 LIMIT 1 FOR UPDATE`,
                [cuenta.id, cleanRef, fechaIso, montoNum]
            );
            existing = exactRows?.[0] || null;
            if (existing) matchedViaManual = true;
        }

        let movimientoId;
        let action;
        const affectedMovAccounts = new Set([cuenta.id]);

        if (existing) {
            movimientoId = Number(existing.id);
            if (existing.cuenta_bancaria_id) {
                affectedMovAccounts.add(Number(existing.cuenta_bancaria_id));
            }

            if (matchedViaManual || isRowContabilizado(existing)) {
                action = 'linked_existing';
            } else {
                await conn.query(
                    `UPDATE movimientos_bancarios
                     SET empresa_id = ?,
                         cuenta_bancaria_id = ?,
                         fecha = ?,
                         fecha_aplicado = ?,
                         documento = ?,
                         concepto = ?,
                         monto = ?,
                         cargo = ?,
                         abono = 0.00,
                         tipo_remesa_id = ?,
                         fingerprint = ?,
                         updated_by = ?
                     WHERE id = ? AND deleted_at IS NULL`,
                    [
                        cuenta.empresa_id,
                        cuenta.id,
                        fechaIso,
                        fechaIso,
                        cleanRef,
                        cleanConcepto,
                        montoNum,
                        montoNum,
                        tipoRemesaId,
                        fingerprint,
                        user?.id || null,
                        movimientoId
                    ]
                );
                action = 'updated';
            }

            await recordBankAudit(conn, {
                cuentaBancariaId: cuenta.id,
                entidad: 'movimientos_bancarios',
                entidadId: movimientoId,
                accion: action === 'linked_existing' ? 'LINK_PEDIDO_TRANSFER' : 'UPDATE_PEDIDO_TRANSFER',
                user,
                ipAddress,
                before: {
                    documento: existing.documento,
                    cargo: round2(existing.cargo),
                    fecha: parseStrictDBDate(existing.fecha),
                    concepto: existing.concepto
                },
                after: {
                    pedido_id: strOrderId,
                    documento: cleanRef,
                    cargo: montoNum,
                    fecha: fechaIso,
                    rrs_llave: rrsLlave || null,
                    action
                }
            });
        } else {
            const [ins] = await conn.query(
                `INSERT INTO movimientos_bancarios
                    (empresa_id, cuenta_bancaria_id, fecha, fecha_aplicado, documento, concepto,
                     monto, cargo, abono, tipo_remesa_id, fingerprint, num_partida, cod_cta, es_contabilizado, created_by)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0.00, ?, ?, NULL, NULL, 0, ?)`,
                [
                    cuenta.empresa_id,
                    cuenta.id,
                    fechaIso,
                    fechaIso,
                    cleanRef,
                    cleanConcepto,
                    montoNum,
                    montoNum,
                    tipoRemesaId,
                    fingerprint,
                    user?.id || null
                ]
            );
            movimientoId = Number(ins.insertId);
            action = 'inserted';

            await recordBankAudit(conn, {
                cuentaBancariaId: cuenta.id,
                entidad: 'movimientos_bancarios',
                entidadId: movimientoId,
                accion: 'CREATE_PEDIDO_TRANSFER',
                user,
                ipAddress,
                after: {
                    pedido_id: strOrderId,
                    cuenta_numero: cuenta.numero,
                    documento: cleanRef,
                    cargo: montoNum,
                    fecha: fechaIso,
                    concepto: cleanConcepto,
                    rrs_llave: rrsLlave || null
                }
            });
        }

        // Limpiar cualquier link antiguo de movimientos distinto al actual y registrar el nuevo
        await conn.query(
            `DELETE FROM consulta_pedidos_bank_links
             WHERE pedido_id = ? AND target_table = 'movimientos_bancarios' AND target_id != ?`,
            [strOrderId, movimientoId]
        );
        await upsertBankLink(conn, {
            pedidoId: strOrderId,
            sourceType: 'transfer',
            targetTable: 'movimientos_bancarios',
            targetId: movimientoId,
            cuentaBancariaId: cuenta.id,
            documento: cleanRef,
            rrsLlave
        });

        return {
            action,
            movimiento_id: movimientoId,
            cuenta_bancaria_id: cuenta.id,
            cuenta_numero: cuenta.numero,
            affectedMovAccounts: [...affectedMovAccounts],
            releasedChequeAccounts: [...releasedChequeAccounts]
        };
    });

    if (io) {
        for (const cuentaId of txResult.affectedMovAccounts) {
            emitBankUpdate(io, 'movimientos_updated', { cuenta_bancaria_id: cuentaId, source: 'consulta_pedidos' });
            emitBankUpdate(io, 'conciliacion_updated', { cuenta_bancaria_id: cuentaId, source: 'consulta_pedidos' });
        }
        for (const cuentaId of txResult.releasedChequeAccounts) {
            emitBankUpdate(io, 'cheques_updated', { cuenta_bancaria_id: cuentaId, source: 'consulta_pedidos' });
            emitBankUpdate(io, 'conciliacion_updated', { cuenta_bancaria_id: cuentaId, source: 'consulta_pedidos' });
        }
    }

    return txResult;
}

/**
 * Sincroniza los cheques de un pedido recibido hacia db_sipe_admin.cheques.
 */
async function syncOrderChequesToSipeAdmin({
    withTransaction: txRunner,
    io = null,
    user = null,
    ipAddress = null,
    orderId,
    fechaDescarga,
    documento,
    cheques = [],
    previousRrsVouchers = [],
    rrsVoucherMetaMap = new Map()
}) {
    const runInTransaction = txRunner || withTransaction;
    const fechaIso = parseStrictDBDate(fechaDescarga);
    if (!fechaIso) {
        throw new Error('Fecha de descarga inválida para sincronizar cheques a SIPE Admin');
    }

    const strOrderId = String(orderId);

    const txResult = await runInTransaction(async (conn) => {
        await ensureConsultaPedidosBankLinksSchema(conn);

        const affectedMovAccounts = new Set();
        const affectedChequeAccounts = new Set();

        // 1. Si el pedido tenía una transferencia previa en db_sipe_admin, soft-delete si no está contabilizada
        const [mappedTransfers] = await conn.query(
            `SELECT id, target_id, cuenta_bancaria_id
             FROM consulta_pedidos_bank_links
             WHERE pedido_id = ? AND target_table = 'movimientos_bancarios'`,
            [strOrderId]
        );
        for (const mt of (mappedTransfers || [])) {
            const [mRows] = await conn.query(
                'SELECT id, cuenta_bancaria_id, documento, cargo, es_contabilizado, num_partida FROM movimientos_bancarios WHERE id = ? AND deleted_at IS NULL LIMIT 1 FOR UPDATE',
                [mt.target_id]
            );
            if (mRows && mRows[0] && !isRowContabilizado(mRows[0])) {
                await conn.query(
                    'UPDATE movimientos_bancarios SET deleted_at = NOW(), updated_by = ? WHERE id = ? AND deleted_at IS NULL',
                    [user?.id || null, mt.target_id]
                );
                affectedMovAccounts.add(Number(mRows[0].cuenta_bancaria_id));
                await recordBankAudit(conn, {
                    cuentaBancariaId: Number(mRows[0].cuenta_bancaria_id),
                    entidad: 'movimientos_bancarios',
                    entidadId: mt.target_id,
                    accion: 'DELETE_PEDIDO_TRANSFER_ON_CHEQUE',
                    user,
                    ipAddress,
                    before: {
                        documento: mRows[0].documento,
                        cargo: round2(mRows[0].cargo)
                    },
                    after: { deleted: true, pedido_id: strOrderId }
                });
            }
            await conn.query('DELETE FROM consulta_pedidos_bank_links WHERE id = ?', [mt.id]);
        }

        // 2. Aplicar cada cheque del pedido en db_sipe_admin.cheques
        const keepChequeIds = new Set();
        const syncedCheques = [];

        for (const chq of (Array.isArray(cheques) ? cheques : [])) {
            const numCta = trimOrEmpty(chq.numero_cuenta);
            const numCheque = trimOrEmpty(chq.cheque);
            const valor = round2(chq.valor || 0);
            if (!numCta || !numCheque || valor <= 0) continue;

            const cuenta = await resolveSipeAdminAccount(conn, numCta);
            if (!cuenta) {
                throw new Error(`No se encontró la cuenta bancaria "${numCta}" en SIPE Admin para el cheque #${numCheque}`);
            }

            const cConcepto = (trimOrEmpty(chq.concepto) || `PAGO DE PIPA CCF# ${trimOrEmpty(documento)}`).slice(0, 200);
            const metaKey = `${numCta}|${numCheque}`;
            const rrsMeta = rrsVoucherMetaMap instanceof Map
                ? rrsVoucherMetaMap.get(metaKey)
                : (rrsVoucherMetaMap ? rrsVoucherMetaMap[metaKey] : null);

            let existing = [];
            if (rrsMeta?.llave) {
                [existing] = await conn.query(
                    `SELECT id, llave, valor, concepto, a_nombre, fecha, es_reservado, fue_noemitido, es_contabilizado, num_partida
                     FROM cheques
                     WHERE cuenta_bancaria_id = ? AND TRIM(cheque) = ? AND llave = ? AND deleted_at IS NULL
                     LIMIT 1 FOR UPDATE`,
                    [cuenta.id, numCheque, trimOrEmpty(rrsMeta.llave)]
                );
            }
            if (!existing || existing.length === 0) {
                [existing] = await conn.query(
                    `SELECT id, llave, valor, concepto, a_nombre, fecha, es_reservado, fue_noemitido, es_contabilizado, num_partida
                     FROM cheques
                     WHERE cuenta_bancaria_id = ? AND TRIM(cheque) = ? AND deleted_at IS NULL
                     ORDER BY id DESC
                     LIMIT 1 FOR UPDATE`,
                    [cuenta.id, numCheque]
                );
            }

            let chequeId;
            let action;
            if (existing && existing[0]?.id) {
                const row = existing[0];
                chequeId = Number(row.id);
                const nextNombre = trimOrEmpty(row.a_nombre) || trimOrEmpty(rrsMeta?.a_nombre).slice(0, 150);
                await conn.query(
                    `UPDATE cheques
                     SET es_reservado = 0,
                         fue_noemitido = 0,
                         concepto = ?,
                         valor = ?,
                         fecha = ?,
                         a_nombre = ?,
                         updated_by = ?
                     WHERE id = ? AND deleted_at IS NULL`,
                    [cConcepto, valor, fechaIso, nextNombre, user?.id || null, chequeId]
                );
                action = 'updated';

                await recordBankAudit(conn, {
                    cuentaBancariaId: cuenta.id,
                    entidad: 'cheques',
                    entidadId: chequeId,
                    accion: 'UPDATE_PEDIDO_CHEQUE',
                    user,
                    ipAddress,
                    before: {
                        cheque: numCheque,
                        valor: round2(row.valor),
                        fecha: parseStrictDBDate(row.fecha),
                        es_reservado: row.es_reservado ? 1 : 0,
                        fue_noemitido: row.fue_noemitido ? 1 : 0
                    },
                    after: {
                        pedido_id: strOrderId,
                        cheque: numCheque,
                        valor,
                        fecha: fechaIso,
                        concepto: cConcepto
                    }
                });
            } else {
                const initialLlave = trimOrEmpty(rrsMeta?.llave) || generateTempChequeLlave();
                const [ins] = await conn.query(
                    `INSERT INTO cheques
                        (empresa_id, cuenta_bancaria_id, llave, fecha, cheque_anulado, cheque, valor, a_nombre,
                         fecha_aplicado, concepto, es_reservado, es_contabilizado, es_pago_contado, fue_noemitido, num_partida, created_by)
                     VALUES (?, ?, ?, ?, 0, ?, ?, ?, NULL, ?, 0, 0, ?, 0, NULL, ?)`,
                    [
                        cuenta.empresa_id,
                        cuenta.id,
                        initialLlave,
                        fechaIso,
                        numCheque,
                        valor,
                        trimOrEmpty(rrsMeta?.a_nombre).slice(0, 150),
                        cConcepto,
                        rrsMeta?.es_pago_contado ? 1 : 0,
                        user?.id || null
                    ]
                );
                chequeId = Number(ins.insertId);
                if (!trimOrEmpty(rrsMeta?.llave)) {
                    const finalLlave = 'CHQ' + String(chequeId).padStart(17, '0');
                    await conn.query('UPDATE cheques SET llave = ? WHERE id = ?', [finalLlave, chequeId]);
                }
                action = 'inserted';

                await recordBankAudit(conn, {
                    cuentaBancariaId: cuenta.id,
                    entidad: 'cheques',
                    entidadId: chequeId,
                    accion: 'CREATE_PEDIDO_CHEQUE',
                    user,
                    ipAddress,
                    after: {
                        pedido_id: strOrderId,
                        cuenta_numero: cuenta.numero,
                        cheque: numCheque,
                        valor,
                        fecha: fechaIso,
                        concepto: cConcepto
                    }
                });
            }

            keepChequeIds.add(chequeId);
            affectedChequeAccounts.add(cuenta.id);

            await upsertBankLink(conn, {
                pedidoId: strOrderId,
                sourceType: 'cheque',
                targetTable: 'cheques',
                targetId: chequeId,
                cuentaBancariaId: cuenta.id,
                documento: numCheque,
                rrsLlave: rrsMeta?.llave || null
            });

            syncedCheques.push({ cheque_id: chequeId, cuenta_bancaria_id: cuenta.id, cheque: numCheque, action });
        }

        // 3. Liberar cualquier cheque previo del pedido que ya no esté en la lista actual
        const releasedAccounts = await releaseLinkedOrderCheques(conn, {
            orderId: strOrderId,
            previousRrsVouchers,
            keepChequeIds,
            user,
            ipAddress
        });
        releasedAccounts.forEach((cid) => affectedChequeAccounts.add(cid));

        return {
            cheques: syncedCheques,
            affectedChequeAccounts: [...affectedChequeAccounts],
            affectedMovAccounts: [...affectedMovAccounts]
        };
    });

    if (io) {
        for (const cuentaId of txResult.affectedChequeAccounts) {
            emitBankUpdate(io, 'cheques_updated', { cuenta_bancaria_id: cuentaId, source: 'consulta_pedidos' });
            emitBankUpdate(io, 'conciliacion_updated', { cuenta_bancaria_id: cuentaId, source: 'consulta_pedidos' });
        }
        for (const cuentaId of txResult.affectedMovAccounts) {
            emitBankUpdate(io, 'movimientos_updated', { cuenta_bancaria_id: cuentaId, source: 'consulta_pedidos' });
            emitBankUpdate(io, 'conciliacion_updated', { cuenta_bancaria_id: cuentaId, source: 'consulta_pedidos' });
        }
    }

    return txResult;
}

async function getOrderVouchersFromSipeAdmin(dbOrPool, orderId) {
    const db = dbOrPool || getDb();
    if (!db || typeof db.query !== 'function') return [];
    try {
        const [rows] = await db.query(
            `SELECT cb.numero AS numero_cuenta, c.concepto, c.cheque, c.valor, c.llave,
                    e.codigo AS id_empresa, cb.nombre AS nombre_cuenta
             FROM consulta_pedidos_bank_links l
             JOIN cheques c ON c.id = l.target_id AND c.deleted_at IS NULL
             JOIN cuentas_bancarias cb ON cb.id = c.cuenta_bancaria_id
             LEFT JOIN empresas e ON e.id = c.empresa_id
             WHERE l.pedido_id = ? AND l.target_table = 'cheques'
             ORDER BY c.id ASC`,
            [String(orderId)]
        );
        return rows || [];
    } catch (err) {
        if (err && (err.code === 'ER_NO_SUCH_TABLE' || err.errno === 1146)) return [];
        throw err;
    }
}

async function getOrderTransferFromSipeAdmin(dbOrPool, orderId) {
    const db = dbOrPool || getDb();
    if (!db || typeof db.query !== 'function') return null;
    try {
        const [rows] = await db.query(
            `SELECT m.id, cb.numero AS numero_cuenta, m.documento, m.concepto, m.monto,
                    m.cargo, m.abono, DATE_FORMAT(m.fecha, '%d/%m/%Y') AS fecha,
                    DATE_FORMAT(m.fecha_aplicado, '%d/%m/%Y') AS fecha_aplicado,
                    CONCAT(COALESCE(b.descripcion, ''), ' - ', cb.numero, ' - ', cb.nombre) AS descri_cuenta
             FROM consulta_pedidos_bank_links l
             JOIN movimientos_bancarios m ON m.id = l.target_id AND m.deleted_at IS NULL
             JOIN cuentas_bancarias cb ON cb.id = m.cuenta_bancaria_id
             LEFT JOIN bancos b ON b.id = cb.banco_id
             WHERE l.pedido_id = ? AND l.target_table = 'movimientos_bancarios'
             ORDER BY m.id DESC
             LIMIT 1`,
            [String(orderId)]
        );
        return rows?.[0] || null;
    } catch (err) {
        if (err && (err.code === 'ER_NO_SUCH_TABLE' || err.errno === 1146)) return null;
        throw err;
    }
}

function emitConsultaPedidosBankUpdates(io, syncResult) {
    if (!io || !syncResult) return;
    const movAccounts = Array.isArray(syncResult.affectedMovAccounts) ? syncResult.affectedMovAccounts : [];
    const chequeAccounts = [
        ...(Array.isArray(syncResult.affectedChequeAccounts) ? syncResult.affectedChequeAccounts : []),
        ...(Array.isArray(syncResult.releasedChequeAccounts) ? syncResult.releasedChequeAccounts : [])
    ];
    for (const cuentaId of new Set(movAccounts)) {
        emitBankUpdate(io, 'movimientos_updated', { cuenta_bancaria_id: cuentaId, source: 'consulta_pedidos' });
        emitBankUpdate(io, 'conciliacion_updated', { cuenta_bancaria_id: cuentaId, source: 'consulta_pedidos' });
    }
    for (const cuentaId of new Set(chequeAccounts)) {
        emitBankUpdate(io, 'cheques_updated', { cuenta_bancaria_id: cuentaId, source: 'consulta_pedidos' });
        emitBankUpdate(io, 'conciliacion_updated', { cuenta_bancaria_id: cuentaId, source: 'consulta_pedidos' });
    }
}

module.exports = {
    ensureConsultaPedidosBankLinksSchema,
    resolveSipeAdminAccount,
    resolveTipoRemesaId,
    validateVoucherInSipeAdmin,
    validateReceiveBankPreconditions,
    syncOrderTransferToSipeAdmin,
    syncOrderChequesToSipeAdmin,
    emitConsultaPedidosBankUpdates,
    getOrderVouchersFromSipeAdmin,
    getOrderTransferFromSipeAdmin
};

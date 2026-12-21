const express = require('express');
const router = express.Router();
const dbModule = require('../../db');
const { authenticateToken, requirePermission } = require('../../middleware/auth');
const { sendSafeError } = require('../../utils/errorHandler');
const { getElSalvadorTodayYMD } = require('../../utils/dateSv');
const {
    round2,
    parseStrictPositiveAmount,
    parseStrictDBDate,
    computeMovementFingerprint,
    isDateInClosedPeriod,
    recordBankAudit,
    beginIdempotentRequest,
    saveIdempotentResponse,
    generateNextTransferCode,
    validateManualTransferCode,
    emitBankUpdate
} = require('../../services/bancosIntegrityService');
const {
    toDisplayDate,
    conciliacionManagePerms,
    getRowDirectionValue,
    getIdempotencyKey,
    cleanupPendingIdempotency
} = require('./conciliacionShared');

// ── Identificar / Vincular Transferencias Internas desde Conciliación ─────────
router.post('/vincular-transferencia-interna', authenticateToken, requirePermission(conciliacionManagePerms), async (req, res) => {
    const {
        modo = 'VINCULAR_EXISTENTES',
        cuenta_bancaria_id,
        movimiento_id,
        movimiento_contraparte_id,
        cuenta_contraparte_id,
        direccion_actual,
        fecha,
        fecha_aplicado,
        fecha_aplicado_contraparte,
        documento,
        documento_contraparte,
        codigo_transferencia,
        concepto,
        concepto_contraparte,
        monto,
        cod_cta,
        cod_cta_contraparte,
        num_partida,
        num_partida_contraparte,
        aplicar_inmediatamente = true,
        aplicar_contraparte = false,
        permitir_duplicado = false
    } = req.body || {};

    const cleanModo = String(modo || 'VINCULAR_EXISTENTES').trim().toUpperCase();
    if (!['VINCULAR_EXISTENTES', 'CREAR_Y_VINCULAR_ESPEJO', 'CREAR_PAR_COMPLETO'].includes(cleanModo)) {
        return res.status(400).json({ message: 'Modo de vinculación de transferencia interna no válido.' });
    }

    const cuentaId = parseInt(cuenta_bancaria_id, 10);
    if (!Number.isInteger(cuentaId) || cuentaId <= 0) {
        return res.status(400).json({ message: 'Debe especificar una cuenta bancaria válida.' });
    }

    const idempotencyKey = getIdempotencyKey(req);
    const idempotencyScope = 'conciliacion_vincular_transferencia';

    try {
        const txResult = await dbModule.withTransaction(async (conn) => {
            if (idempotencyKey) {
                const idem = await beginIdempotentRequest(conn, {
                    key: idempotencyKey,
                    scope: idempotencyScope,
                    userId: req.user?.id,
                    payload: {
                        modo: cleanModo,
                        cuentaId,
                        movimiento_id,
                        movimiento_contraparte_id,
                        cuenta_contraparte_id,
                        direccion_actual,
                        fecha,
                        fecha_aplicado,
                        documento,
                        monto,
                        aplicar_inmediatamente: aplicar_inmediatamente !== false,
                        aplicar_contraparte: Boolean(aplicar_contraparte),
                        ...(fecha_aplicado_contraparte ? { fecha_aplicado_contraparte } : {}),
                        ...(concepto_contraparte ? { concepto_contraparte } : {}),
                        ...(permitir_duplicado ? { permitir_duplicado: true } : {}),
                        ...(documento_contraparte ? { documento_contraparte } : {}),
                        ...(codigo_transferencia ? { codigo_transferencia } : {})
                    }
                });
                if (idem.replayed) return { replayed: true, statusCode: idem.statusCode, body: idem.responseBody };
                if (idem.conflict) return { conflict: true };
            }

            const abortTx = async (errorStatus, messageOrBody) => {
                await cleanupPendingIdempotency(conn, idempotencyKey, idempotencyScope);
                const errorBody = typeof messageOrBody === 'string' ? { message: messageOrBody } : messageOrBody;
                return { errorStatus, errorBody };
            };

            const resolveTrId = async (empId, dir) => {
                const codes = dir === 'CARGO' ? ['TR', 'NC'] : ['TR', 'NA'];
                const [trRows] = await conn.query(
                    `SELECT id FROM tipos_remesas WHERE empresa_id = ? AND codigo IN (?, ?) ORDER BY (codigo = 'TR') DESC LIMIT 1`,
                    [empId, codes[0], codes[1]]
                );
                return trRows && trRows.length > 0 ? trRows[0].id : null;
            };

            if (cleanModo === 'VINCULAR_EXISTENTES') {
                const movId = parseInt(movimiento_id, 10);
                const cpId = parseInt(movimiento_contraparte_id, 10);
                if (!Number.isInteger(movId) || movId <= 0 || !Number.isInteger(cpId) || cpId <= 0) {
                    return abortTx(400, 'Debe especificar ambos IDs de movimiento para vincular la transferencia interna.');
                }
                if (movId === cpId) {
                    return abortTx(400, 'No puede vincular un movimiento consigo mismo.');
                }

                const orderedIds = [movId, cpId].sort((a, b) => a - b);
                const [lockedRows] = await conn.query(
                    `SELECT * FROM movimientos_bancarios WHERE id IN (?, ?) FOR UPDATE`,
                    orderedIds
                );
                const localMov = (lockedRows || []).find(r => Number(r.id) === movId);
                const cpMov = (lockedRows || []).find(r => Number(r.id) === cpId);
                if (!localMov || localMov.deleted_at || !cpMov || cpMov.deleted_at) {
                    return abortTx(404, 'Uno o ambos movimientos no existen o fueron eliminados.');
                }
                if (Number(localMov.cuenta_bancaria_id) !== cuentaId) {
                    return abortTx(403, 'El movimiento local no pertenece a la cuenta bancaria seleccionada.');
                }
                if (Number(localMov.cuenta_bancaria_id) === Number(cpMov.cuenta_bancaria_id)) {
                    return abortTx(400, 'Los movimientos espejo deben pertenecer a cuentas bancarias distintas.');
                }
                if (localMov.transfer_group_id || cpMov.transfer_group_id) {
                    return abortTx(409, 'Al menos uno de los movimientos ya está vinculado a otra transferencia interna.');
                }

                const dirLocal = getRowDirectionValue(localMov);
                const dirCp = getRowDirectionValue(cpMov);
                if (dirLocal === dirCp) {
                    return abortTx(400, 'Los movimientos de una transferencia interna deben tener dirección opuesta (CARGO vs ABONO).');
                }
                const montoLocal = Number(localMov.monto || localMov.cargo || localMov.abono || 0);
                const montoCp = Number(cpMov.monto || cpMov.cargo || cpMov.abono || 0);
                if (Math.abs(montoLocal - montoCp) >= 0.01) {
                    return abortTx(400, `Los montos no coinciden ($${montoLocal.toFixed(2)} vs $${montoCp.toFixed(2)}).`);
                }

                const lockLocal = await isDateInClosedPeriod(conn, localMov.cuenta_bancaria_id, [localMov.fecha, localMov.fecha_aplicado]);
                if (lockLocal.closed) {
                    return abortTx(423, `Período cerrado hasta ${toDisplayDate(lockLocal.lockedDate)} en la cuenta actual.`);
                }
                const lockCp = await isDateInClosedPeriod(conn, cpMov.cuenta_bancaria_id, [cpMov.fecha, cpMov.fecha_aplicado]);
                if (lockCp.closed) {
                    return abortTx(423, `Período cerrado hasta ${toDisplayDate(lockCp.lockedDate)} en la cuenta contraparte.`);
                }

                const transferGroupId = await generateNextTransferCode(conn);
                await conn.query(
                    'UPDATE movimientos_bancarios SET transfer_group_id = ?, updated_by = ?, version = version + 1 WHERE id IN (?, ?) AND deleted_at IS NULL',
                    [transferGroupId, req.user?.id || null, movId, cpId]
                );

                await recordBankAudit(conn, {
                    cuentaBancariaId: localMov.cuenta_bancaria_id,
                    entidad: 'movimientos_bancarios',
                    entidadId: movId,
                    accion: 'LINK_INTERNAL_TRANSFER',
                    user: req.user,
                    ipAddress: req.ip,
                    after: { id: movId, counterpart_id: cpId, transfer_group_id: transferGroupId }
                });
                await recordBankAudit(conn, {
                    cuentaBancariaId: cpMov.cuenta_bancaria_id,
                    entidad: 'movimientos_bancarios',
                    entidadId: cpId,
                    accion: 'LINK_INTERNAL_TRANSFER',
                    user: req.user,
                    ipAddress: req.ip,
                    after: { id: cpId, counterpart_id: movId, transfer_group_id: transferGroupId }
                });

                const body = {
                    message: `Transferencia interna vinculada (${transferGroupId}).`,
                    modo: cleanModo,
                    transfer_group_id: transferGroupId,
                    movimiento_id: movId,
                    movimiento_contraparte_id: cpId
                };
                if (idempotencyKey) {
                    await saveIdempotentResponse(conn, { key: idempotencyKey, scope: idempotencyScope, statusCode: 200, responseBody: body });
                }
                return {
                    statusCode: 200,
                    body,
                    cuentaIds: [Number(localMov.cuenta_bancaria_id), Number(cpMov.cuenta_bancaria_id)]
                };
            }

            if (cleanModo === 'CREAR_Y_VINCULAR_ESPEJO') {
                const cpId = parseInt(movimiento_contraparte_id, 10);
                if (!Number.isInteger(cpId) || cpId <= 0) {
                    return abortTx(400, 'Debe especificar el movimiento espejo existente en la otra cuenta.');
                }

                const [[ctaActual]] = await conn.query(
                    'SELECT c.id, c.empresa_id, c.numero, c.nombre, c.activa, e.nombre AS empresa_nombre, b.descripcion AS banco_nombre FROM cuentas_bancarias c LEFT JOIN empresas e ON c.empresa_id = e.id LEFT JOIN bancos b ON c.banco_id = b.id WHERE c.id = ? LIMIT 1',
                    [cuentaId]
                );
                if (!ctaActual || !ctaActual.activa) {
                    return abortTx(404, 'Cuenta bancaria actual no encontrada o inactiva.');
                }

                const [[cpMov]] = await conn.query('SELECT * FROM movimientos_bancarios WHERE id = ? FOR UPDATE', [cpId]);
                if (!cpMov || cpMov.deleted_at) {
                    return abortTx(404, 'Movimiento espejo en contraparte no encontrado o eliminado.');
                }
                if (Number(cpMov.cuenta_bancaria_id) === cuentaId) {
                    return abortTx(400, 'El movimiento espejo pertenece a la misma cuenta bancaria.');
                }
                if (cpMov.transfer_group_id) {
                    return abortTx(409, `El movimiento espejo #${cpId} ya pertenece a la transferencia ${cpMov.transfer_group_id}.`);
                }

                const cpDir = getRowDirectionValue(cpMov);
                const localDir = cpDir === 'CARGO' ? 'ABONO' : 'CARGO';
                if (direccion_actual !== undefined && direccion_actual !== null && String(direccion_actual).trim() !== '') {
                    const reqDir = String(direccion_actual).trim().toUpperCase();
                    if (reqDir !== localDir) {
                        return abortTx(
                            400,
                            `La dirección seleccionada (${reqDir}) no es compatible con el movimiento espejo #${cpId} (${cpDir}). Debe ser ${localDir}.`
                        );
                    }
                }
                const montoExacto = round2(Number(cpMov.monto || cpMov.cargo || cpMov.abono || 0));
                if (montoExacto <= 0) {
                    return abortTx(400, 'El monto del movimiento espejo no es válido.');
                }
                if (monto !== undefined && monto !== null && monto !== '') {
                    const parsedMontoCheck = parseStrictPositiveAmount(monto);
                    if (parsedMontoCheck === null || Math.abs(parsedMontoCheck - montoExacto) >= 0.01) {
                        return abortTx(
                            400,
                            `El monto ingresado ($${(parsedMontoCheck || 0).toFixed(2)}) no coincide con el movimiento espejo #${cpId} ($${montoExacto.toFixed(2)}). La vinculación requiere exactamente el mismo monto en ambas cuentas.`
                        );
                    }
                }

                const dbFecha = parseStrictDBDate(fecha || cpMov.fecha || getElSalvadorTodayYMD());
                if (!dbFecha) {
                    return abortTx(400, 'La fecha del movimiento no es válida.');
                }
                const aplicarNow = aplicar_inmediatamente !== false;
                const dbFechaAplicado = aplicarNow ? parseStrictDBDate(fecha_aplicado || dbFecha) : null;
                if (aplicarNow && !dbFechaAplicado) {
                    return abortTx(400, 'La fecha de aplicación no es válida.');
                }
                if (dbFechaAplicado && dbFechaAplicado < dbFecha) {
                    return abortTx(400, 'La fecha de aplicación no puede ser anterior a la fecha del movimiento.');
                }

                const lockLocal = await isDateInClosedPeriod(conn, cuentaId, [dbFecha, dbFechaAplicado]);
                if (lockLocal.closed) {
                    return abortTx(423, `Período cerrado hasta ${toDisplayDate(lockLocal.lockedDate)} en la cuenta actual.`);
                }
                const lockCp = await isDateInClosedPeriod(conn, cpMov.cuenta_bancaria_id, [cpMov.fecha, cpMov.fecha_aplicado]);
                if (lockCp.closed) {
                    return abortTx(423, `Período cerrado hasta ${toDisplayDate(lockCp.lockedDate)} en la cuenta contraparte.`);
                }

                const transferGroupId = await generateNextTransferCode(conn);
                const cleanDoc = (String(documento || cpMov.documento || '').trim() || transferGroupId).slice(0, 100);
                const cleanConcepto = (String(concepto || '').trim().toUpperCase() || `TRANSFERENCIA ${localDir === 'CARGO' ? 'A' : 'DE'} CTA ESPEJO #${cpMov.id}`).slice(0, 255);
                const cargo = localDir === 'CARGO' ? montoExacto : 0;
                const abono = localDir === 'ABONO' ? montoExacto : 0;
                const trId = await resolveTrId(ctaActual.empresa_id, localDir);
                const fp = computeMovementFingerprint({ cuentaBancariaId: cuentaId, fecha: dbFecha, documento: cleanDoc, cargo, abono, concepto: cleanConcepto });

                if (!permitir_duplicado) {
                    const [dupRows] = await conn.query(
                        `SELECT id, fecha, documento, monto, concepto
                         FROM movimientos_bancarios
                         WHERE cuenta_bancaria_id = ? AND deleted_at IS NULL AND fingerprint = ?
                         LIMIT 1 FOR UPDATE`,
                        [cuentaId, fp]
                    );
                    if (dupRows && dupRows.length > 0) {
                        return abortTx(409, {
                            message: `Ya existe un movimiento idéntico registrado (#${dupRows[0].id} · ${toDisplayDate(dupRows[0].fecha)} · $${Number(dupRows[0].monto || 0).toFixed(2)}).`,
                            duplicate_of: dupRows[0]
                        });
                    }
                }

                const debVal = localDir === 'CARGO' ? montoExacto : 0;
                const credVal = localDir === 'ABONO' ? montoExacto : 0;
                const [ins] = localDir === 'CARGO'
                    ? await conn.query(
                        `INSERT INTO movimientos_bancarios
                            (empresa_id, cuenta_bancaria_id, fecha, fecha_aplicado, documento, concepto,
                             monto, cargo, abono, tipo_remesa_id, cod_cta, num_partida,
                             created_by, conciliado_by, conciliado_at, transfer_group_id, fingerprint, version)
                         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
                        [ctaActual.empresa_id, cuentaId, dbFecha, dbFechaAplicado, cleanDoc, cleanConcepto, montoExacto, debVal, trId, cod_cta || null, num_partida || null, req.user?.id || null, dbFechaAplicado ? (req.user?.id || null) : null, dbFechaAplicado ? new Date() : null, transferGroupId, fp]
                    )
                    : await conn.query(
                        `INSERT INTO movimientos_bancarios
                            (empresa_id, cuenta_bancaria_id, fecha, fecha_aplicado, documento, concepto,
                             monto, cargo, abono, tipo_remesa_id, cod_cta, num_partida,
                             created_by, conciliado_by, conciliado_at, transfer_group_id, fingerprint, version)
                         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
                        [ctaActual.empresa_id, cuentaId, dbFecha, dbFechaAplicado, cleanDoc, cleanConcepto, montoExacto, credVal, trId, cod_cta || null, num_partida || null, req.user?.id || null, dbFechaAplicado ? (req.user?.id || null) : null, dbFechaAplicado ? new Date() : null, transferGroupId, fp]
                    );

                await conn.query(
                    'UPDATE movimientos_bancarios SET transfer_group_id = ?, updated_by = ?, version = version + 1 WHERE id = ? AND deleted_at IS NULL',
                    [transferGroupId, req.user?.id || null, cpId]
                );

                await recordBankAudit(conn, {
                    cuentaBancariaId: cuentaId,
                    entidad: 'movimientos_bancarios',
                    entidadId: ins.insertId,
                    accion: 'CREATE_AND_LINK_MIRROR_TRANSFER',
                    user: req.user,
                    ipAddress: req.ip,
                    after: { id: ins.insertId, counterpart_id: cpId, transfer_group_id: transferGroupId, monto: montoExacto }
                });
                await recordBankAudit(conn, {
                    cuentaBancariaId: cpMov.cuenta_bancaria_id,
                    entidad: 'movimientos_bancarios',
                    entidadId: cpId,
                    accion: 'LINK_INTERNAL_TRANSFER',
                    user: req.user,
                    ipAddress: req.ip,
                    after: { id: cpId, counterpart_id: ins.insertId, transfer_group_id: transferGroupId }
                });

                const body = {
                    message: `Movimiento creado, conciliado y vinculado como transferencia interna ${transferGroupId}.`,
                    modo: cleanModo,
                    transfer_group_id: transferGroupId,
                    movimiento_id: ins.insertId,
                    movimiento_contraparte_id: cpId
                };
                if (idempotencyKey) {
                    await saveIdempotentResponse(conn, { key: idempotencyKey, scope: idempotencyScope, statusCode: 201, responseBody: body });
                }
                return {
                    statusCode: 201,
                    body,
                    cuentaIds: [cuentaId, Number(cpMov.cuenta_bancaria_id)]
                };
            }

            // CREAR_PAR_COMPLETO
            const cpCuentaId = parseInt(cuenta_contraparte_id, 10);
            if (!Number.isInteger(cpCuentaId) || cpCuentaId <= 0 || cpCuentaId === cuentaId) {
                return abortTx(400, 'Debe especificar una cuenta bancaria contraparte distinta y válida.');
            }
            const parsedMonto = parseStrictPositiveAmount(monto);
            if (parsedMonto === null) {
                return abortTx(400, 'El monto de la transferencia debe ser mayor a $0.00.');
            }
            const dirActual = String(direccion_actual || 'CARGO').trim().toUpperCase() === 'ABONO' ? 'ABONO' : 'CARGO';
            const dbFecha = parseStrictDBDate(fecha || getElSalvadorTodayYMD());
            if (!dbFecha) {
                return abortTx(400, 'La fecha de la transferencia no es válida.');
            }
            const aplicarNow = aplicar_inmediatamente !== false;
            const dbFechaAplActual = aplicarNow ? parseStrictDBDate(fecha_aplicado || dbFecha) : null;
            if (aplicarNow && !dbFechaAplActual) {
                return abortTx(400, 'La fecha de aplicación no es válida.');
            }
            if (dbFechaAplActual && dbFechaAplActual < dbFecha) {
                return abortTx(400, 'La fecha de aplicación no puede ser anterior a la fecha de la transferencia.');
            }
            let dbFechaAplCp = null;
            if (aplicar_contraparte) {
                dbFechaAplCp = parseStrictDBDate(fecha_aplicado_contraparte || dbFechaAplActual || dbFecha);
                if (!dbFechaAplCp) {
                    return abortTx(400, 'La fecha de aplicación de la cuenta contraparte no es válida.');
                }
                if (dbFechaAplCp < dbFecha) {
                    return abortTx(400, 'La fecha de aplicación en la cuenta contraparte no puede ser anterior a la fecha de la transferencia.');
                }
            }

            const [[ctaActual]] = await conn.query(
                'SELECT c.id, c.empresa_id, c.numero, c.nombre, c.activa, e.nombre AS empresa_nombre, b.descripcion AS banco_nombre FROM cuentas_bancarias c LEFT JOIN empresas e ON c.empresa_id = e.id LEFT JOIN bancos b ON c.banco_id = b.id WHERE c.id = ? LIMIT 1',
                [cuentaId]
            );
            const [[ctaCp]] = await conn.query(
                'SELECT c.id, c.empresa_id, c.numero, c.nombre, c.activa, e.nombre AS empresa_nombre, b.descripcion AS banco_nombre FROM cuentas_bancarias c LEFT JOIN empresas e ON c.empresa_id = e.id LEFT JOIN bancos b ON c.banco_id = b.id WHERE c.id = ? LIMIT 1',
                [cpCuentaId]
            );
            if (!ctaActual || !ctaActual.activa || !ctaCp || !ctaCp.activa) {
                return abortTx(404, 'Una o ambas cuentas bancarias no existen o están inactivas.');
            }

            const ctaDeb = dirActual === 'CARGO' ? ctaActual : ctaCp;
            const ctaCred = dirActual === 'CARGO' ? ctaCp : ctaActual;
            const fechaAplDeb = dirActual === 'CARGO' ? dbFechaAplActual : dbFechaAplCp;
            const fechaAplCred = dirActual === 'ABONO' ? dbFechaAplActual : dbFechaAplCp;

            const lockDeb = await isDateInClosedPeriod(conn, ctaDeb.id, [dbFecha, fechaAplDeb]);
            if (lockDeb.closed) {
                return abortTx(423, `Período cerrado hasta ${toDisplayDate(lockDeb.lockedDate)} en la cuenta origen.`);
            }
            const lockCred = await isDateInClosedPeriod(conn, ctaCred.id, [dbFecha, fechaAplCred]);
            if (lockCred.closed) {
                return abortTx(423, `Período cerrado hasta ${toDisplayDate(lockCred.lockedDate)} en la cuenta destino.`);
            }

            let transferGroupId = null;
            if (codigo_transferencia && String(codigo_transferencia).trim()) {
                const codeCheck = await validateManualTransferCode(conn, codigo_transferencia);
                if (!codeCheck.ok) {
                    return abortTx(codeCheck.status || 400, codeCheck.message);
                }
                transferGroupId = codeCheck.code;
            } else {
                transferGroupId = await generateNextTransferCode(conn);
            }

            const cleanDocActual = (String(documento || '').trim() || transferGroupId).slice(0, 100);
            const cleanDocCp = (String(documento_contraparte || '').trim() || cleanDocActual).slice(0, 100);
            const docDeb = dirActual === 'CARGO' ? cleanDocActual : cleanDocCp;
            const docCred = dirActual === 'ABONO' ? cleanDocActual : cleanDocCp;

            const intercompany = Number(ctaDeb.empresa_id) !== Number(ctaCred.empresa_id);
            const baseConceptActual = String(concepto || '').trim().toUpperCase();
            const baseConceptCp = String(concepto_contraparte || '').trim().toUpperCase();
            const fallbackConceptDeb = `TRANSFERENCIA A ${ctaCred.banco_nombre || ''} #${ctaCred.numero}`;
            const fallbackConceptCred = `TRANSFERENCIA DE ${ctaDeb.banco_nombre || ''} #${ctaDeb.numero}`;
            const conceptoDeb = (dirActual === 'CARGO'
                ? (baseConceptActual || fallbackConceptDeb)
                : (baseConceptCp || baseConceptActual || fallbackConceptDeb)).slice(0, 255);
            const conceptoCred = (dirActual === 'ABONO'
                ? (baseConceptActual || fallbackConceptCred)
                : (baseConceptCp || baseConceptActual || fallbackConceptCred)).slice(0, 255);

            const codCtaActual = cod_cta ? String(cod_cta).trim().slice(0, 50) : null;
            const codCtaCp = cod_cta_contraparte !== undefined
                ? (String(cod_cta_contraparte || '').trim().slice(0, 50) || null)
                : codCtaActual;
            const codCtaDeb = dirActual === 'CARGO' ? codCtaActual : codCtaCp;
            const codCtaCred = dirActual === 'ABONO' ? codCtaActual : codCtaCp;

            const numPartidaActual = num_partida ? String(num_partida).trim().slice(0, 50) : null;
            const numPartidaCp = num_partida_contraparte !== undefined
                ? (String(num_partida_contraparte || '').trim().slice(0, 50) || null)
                : numPartidaActual;
            const numPartidaDeb = dirActual === 'CARGO' ? numPartidaActual : numPartidaCp;
            const numPartidaCred = dirActual === 'ABONO' ? numPartidaActual : numPartidaCp;

            const trDebId = await resolveTrId(ctaDeb.empresa_id, 'CARGO');
            const trCredId = await resolveTrId(ctaCred.empresa_id, 'ABONO');
            const fpDeb = computeMovementFingerprint({ cuentaBancariaId: ctaDeb.id, fecha: dbFecha, documento: docDeb, cargo: parsedMonto, abono: 0, concepto: conceptoDeb });
            const fpCred = computeMovementFingerprint({ cuentaBancariaId: ctaCred.id, fecha: dbFecha, documento: docCred, cargo: 0, abono: parsedMonto, concepto: conceptoCred });

            if (!permitir_duplicado) {
                const hasExplicitDocDeb = Boolean(String(dirActual === 'CARGO' ? (documento || '') : (documento_contraparte || documento || '')).trim());
                const hasExplicitDocCred = Boolean(String(dirActual === 'ABONO' ? (documento || '') : (documento_contraparte || documento || '')).trim());
                const findDuplicateLeg = async (targetCta, dir, docVal, hasExplicitDoc, fpVal) => {
                    const [dupRows] = await conn.query(
                        `SELECT id, cuenta_bancaria_id, fecha, documento, monto, cargo, abono, concepto, transfer_group_id, fingerprint
                         FROM movimientos_bancarios
                         WHERE cuenta_bancaria_id = ?
                           AND deleted_at IS NULL
                           AND (
                               fingerprint = ?
                               OR (? = 1 AND fecha = ? AND UPPER(TRIM(documento)) = UPPER(TRIM(?)) AND ABS((CASE WHEN ? = 'CARGO' THEN cargo ELSE abono END) - ?) < 0.01)
                           )
                         LIMIT 1 FOR UPDATE`,
                        [targetCta.id, fpVal, hasExplicitDoc ? 1 : 0, dbFecha, docVal, dir, parsedMonto]
                    );
                    if (dupRows && dupRows.length > 0) {
                        const dup = dupRows[0];
                        return abortTx(409, {
                            message: `Ya existe un movimiento activo similar (#${dup.id} · Ref ${dup.documento || 'N/A'} · ${toDisplayDate(dup.fecha)} · $${Number(dup.monto || 0).toFixed(2)}) en ${targetCta.banco_nombre || ''} #${targetCta.numero}. Use "Vincular con espejo existente" o elimine el duplicado antes de crear la transferencia.`,
                            duplicate_of: dup,
                            account_role: dir === 'CARGO' ? 'ORIGEN' : 'DESTINO'
                        });
                    }
                    return null;
                };

                const dupDeb = await findDuplicateLeg(ctaDeb, 'CARGO', docDeb, hasExplicitDocDeb, fpDeb);
                if (dupDeb) return dupDeb;
                const dupCred = await findDuplicateLeg(ctaCred, 'ABONO', docCred, hasExplicitDocCred, fpCred);
                if (dupCred) return dupCred;
            }

            const [resDeb] = await conn.query(
                `INSERT INTO movimientos_bancarios
                    (empresa_id, cuenta_bancaria_id, fecha, fecha_aplicado, documento, concepto,
                     monto, cargo, abono, tipo_remesa_id, cod_cta, num_partida,
                     created_by, conciliado_by, conciliado_at, transfer_group_id, fingerprint, version)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
                [ctaDeb.empresa_id, ctaDeb.id, dbFecha, fechaAplDeb, docDeb, conceptoDeb, parsedMonto, parsedMonto, trDebId, codCtaDeb, numPartidaDeb, req.user?.id || null, fechaAplDeb ? (req.user?.id || null) : null, fechaAplDeb ? new Date() : null, transferGroupId, fpDeb]
            );
            const [resCred] = await conn.query(
                `INSERT INTO movimientos_bancarios
                    (empresa_id, cuenta_bancaria_id, fecha, fecha_aplicado, documento, concepto,
                     monto, cargo, abono, tipo_remesa_id, cod_cta, num_partida,
                     created_by, conciliado_by, conciliado_at, transfer_group_id, fingerprint, version)
                 VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
                [ctaCred.empresa_id, ctaCred.id, dbFecha, fechaAplCred, docCred, conceptoCred, parsedMonto, parsedMonto, trCredId, codCtaCred, numPartidaCred, req.user?.id || null, fechaAplCred ? (req.user?.id || null) : null, fechaAplCred ? new Date() : null, transferGroupId, fpCred]
            );

            await recordBankAudit(conn, {
                cuentaBancariaId: ctaDeb.id,
                entidad: 'movimientos_bancarios',
                entidadId: resDeb.insertId,
                accion: 'CREATE_TRANSFER_DEBIT',
                user: req.user,
                ipAddress: req.ip,
                after: { id: resDeb.insertId, transfer_group_id: transferGroupId, intercompany, cargo: parsedMonto, fecha: dbFecha, fecha_aplicado: fechaAplDeb, documento: docDeb }
            });
            await recordBankAudit(conn, {
                cuentaBancariaId: ctaCred.id,
                entidad: 'movimientos_bancarios',
                entidadId: resCred.insertId,
                accion: 'CREATE_TRANSFER_CREDIT',
                user: req.user,
                ipAddress: req.ip,
                after: { id: resCred.insertId, transfer_group_id: transferGroupId, intercompany, abono: parsedMonto, fecha: dbFecha, fecha_aplicado: fechaAplCred, documento: docCred }
            });

            const body = {
                message: dbFechaAplActual && dbFechaAplCp
                    ? `Transferencia interna ${transferGroupId} creada y aplicada en ambas cuentas.`
                    : (dbFechaAplActual
                        ? `Transferencia interna ${transferGroupId} creada y aplicada en cuenta actual (pendiente en contraparte).`
                        : `Transferencia interna ${transferGroupId} registrada en ambas cuentas.`),
                modo: cleanModo,
                transfer_group_id: transferGroupId,
                debit_id: resDeb.insertId,
                credit_id: resCred.insertId,
                documento_debito: docDeb,
                documento_credito: docCred,
                aplicado_contraparte: Boolean(dbFechaAplCp),
                fecha_aplicado_contraparte: dbFechaAplCp || null,
                intercompany
            };
            if (idempotencyKey) {
                await saveIdempotentResponse(conn, { key: idempotencyKey, scope: idempotencyScope, statusCode: 201, responseBody: body });
            }
            return {
                statusCode: 201,
                body,
                cuentaIds: [Number(ctaDeb.id), Number(ctaCred.id)]
            };
        });

        if (txResult.conflict) {
            return res.status(409).json({ message: 'Solicitud duplicada en proceso. Espere unos segundos.' });
        }
        if (txResult.replayed) {
            return res.status(txResult.statusCode).json(txResult.body);
        }
        if (txResult.errorStatus) {
            return res.status(txResult.errorStatus).json(txResult.errorBody);
        }

        for (const ctaId of (txResult.cuentaIds || [])) {
            emitBankUpdate(req.io, 'movimientos_updated', { cuenta_bancaria_id: ctaId, transfer_group_id: txResult.body?.transfer_group_id });
            emitBankUpdate(req.io, 'conciliacion_updated', { cuenta_bancaria_id: ctaId, transfer_group_id: txResult.body?.transfer_group_id });
        }

        res.status(txResult.statusCode || 200).json(txResult.body);
    } catch (error) {
        sendSafeError(res, error, 'Error al vincular transferencia interna');
    }
});

module.exports = router;

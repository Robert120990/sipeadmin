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
    emitBankUpdate
} = require('../../services/bancosIntegrityService');
const { ensureRecordatoriosPagosTables } = require('../../services/recordatoriosPagosService');
const {
    toDisplayDate,
    conciliacionManagePerms
} = require('./conciliacionShared');

// ── Vincular o Crear y Conciliar Sugerencia de Control de Pagos ──────────────
router.post('/vincular-control-pago', authenticateToken, requirePermission(conciliacionManagePerms), async (req, res) => {
    const {
        abono_id,
        accion = 'VINCULAR', // 'VINCULAR' | 'CREAR_Y_CONCILIAR' | 'DESCARTAR'
        movimiento_bancario_id = null,
        origen_tipo = 'MOV',
        fecha_aplicado = null
    } = req.body || {};

    const parsedAbonoId = parseInt(abono_id, 10);
    if (!Number.isInteger(parsedAbonoId) || parsedAbonoId <= 0) {
        return res.status(400).json({ message: 'Debe indicar el ID del pago de Control de Pagos.' });
    }

    if (!['VINCULAR', 'CREAR_Y_CONCILIAR', 'DESCARTAR'].includes(accion)) {
        return res.status(400).json({ message: 'Acción no válida.' });
    }

    try {
        await ensureRecordatoriosPagosTables(dbModule.getDb());
        const txResult = await dbModule.withTransaction(async (conn) => {
            const [[abono]] = await conn.query(
                'SELECT * FROM recordatorios_pagos_abonos WHERE id = ? LIMIT 1 FOR UPDATE',
                [parsedAbonoId]
            );
            if (!abono) {
                return { errorStatus: 404, errorBody: { message: 'Registro de pago no encontrado.' } };
            }
            if (abono.estado_conciliacion !== 'PENDIENTE') {
                return { errorStatus: 409, errorBody: { message: `Este pago ya fue procesado con estado ${abono.estado_conciliacion}.` } };
            }

            if (accion === 'DESCARTAR') {
                await conn.query(
                    "UPDATE recordatorios_pagos_abonos SET estado_conciliacion = 'NO_APLICA' WHERE id = ?",
                    [parsedAbonoId]
                );
                await recordBankAudit(conn, {
                    cuentaBancariaId: abono.cuenta_bancaria_id || null,
                    entidad: 'control_pagos_abono',
                    entidadId: parsedAbonoId,
                    accion: 'DESCARTAR_CONTROL_PAGO',
                    user: req.user,
                    ipAddress: req.ip,
                    before: { estado_conciliacion: abono.estado_conciliacion },
                    after: { estado_conciliacion: 'NO_APLICA' }
                });
                return {
                    cuentaId: abono.cuenta_bancaria_id,
                    body: { success: true, message: 'Sugerencia descartada de conciliación.' }
                };
            }

            const dbFechaAplicado = parseStrictDBDate(fecha_aplicado || abono.fecha_pago || getElSalvadorTodayYMD());
            if (!dbFechaAplicado) {
                return { errorStatus: 400, errorBody: { message: 'Fecha de aplicación inválida.' } };
            }

            if (accion === 'VINCULAR') {
                const targetId = movimiento_bancario_id ? parseInt(movimiento_bancario_id, 10) || null : null;
                if (!targetId) {
                    return { errorStatus: 400, errorBody: { message: 'Debe indicar el documento bancario a vincular.' } };
                }
                const abonoMonto = round2(abono.monto || 0);

                let linkedMovId = null;
                let linkedChkId = null;
                if (origen_tipo === 'CK') {
                    const [[chk]] = await conn.query(
                        'SELECT id, cuenta_bancaria_id, valor, fecha_aplicado, cheque_anulado, fue_noemitido, es_reservado, deleted_at FROM cheques WHERE id = ? FOR UPDATE',
                        [targetId]
                    );
                    if (!chk || chk.deleted_at || chk.cheque_anulado || chk.fue_noemitido || chk.es_reservado) {
                        return { errorStatus: 404, errorBody: { message: 'Cheque destino no encontrado o no conciliable.' } };
                    }
                    if (abono.cuenta_bancaria_id && Number(chk.cuenta_bancaria_id) !== Number(abono.cuenta_bancaria_id)) {
                        return { errorStatus: 403, errorBody: { message: 'El cheque no pertenece a la misma cuenta bancaria del pago.' } };
                    }
                    const chkMonto = round2(chk.valor || 0);
                    if (Math.abs(chkMonto - abonoMonto) > 0.01) {
                        return { errorStatus: 400, errorBody: { message: `El monto del cheque ($${chkMonto.toFixed(2)}) no coincide con el monto del pago ($${abonoMonto.toFixed(2)}).` } };
                    }
                    const [linkedAbonos] = await conn.query(
                        'SELECT id, estado_conciliacion FROM recordatorios_pagos_abonos WHERE cheque_id = ? FOR UPDATE',
                        [targetId]
                    );
                    const conflictAbono = (linkedAbonos || []).find(
                        (a) => a.estado_conciliacion === 'CONCILIADO' && Number(a.id) !== parsedAbonoId
                    );
                    if (conflictAbono) {
                        return { errorStatus: 409, errorBody: { message: `El cheque #${targetId} ya se encuentra vinculado al pago conciliado #${conflictAbono.id}.` } };
                    }
                    const lockCheck = await isDateInClosedPeriod(conn, chk.cuenta_bancaria_id, [chk.fecha_aplicado || dbFechaAplicado]);
                    if (lockCheck.closed) {
                        return { errorStatus: 423, errorBody: { message: `Período cerrado hasta ${toDisplayDate(lockCheck.lockedDate)}.` } };
                    }
                    if (!chk.fecha_aplicado) {
                        await conn.query(
                            'UPDATE cheques SET fecha_aplicado = ?, conciliado_by = ?, conciliado_at = NOW(), version = version + 1 WHERE id = ?',
                            [dbFechaAplicado, req.user?.id || null, targetId]
                        );
                    }
                    linkedChkId = targetId;
                } else {
                    const [[mov]] = await conn.query(
                        'SELECT id, cuenta_bancaria_id, monto, cargo, abono, fecha_aplicado, deleted_at FROM movimientos_bancarios WHERE id = ? FOR UPDATE',
                        [targetId]
                    );
                    if (!mov || mov.deleted_at) {
                        return { errorStatus: 404, errorBody: { message: 'Movimiento bancario destino no encontrado.' } };
                    }
                    if (abono.cuenta_bancaria_id && Number(mov.cuenta_bancaria_id) !== Number(abono.cuenta_bancaria_id)) {
                        return { errorStatus: 403, errorBody: { message: 'El movimiento no pertenece a la misma cuenta bancaria del pago.' } };
                    }
                    const movMonto = round2(mov.monto || mov.cargo || mov.abono || 0);
                    if (Math.abs(movMonto - abonoMonto) > 0.01) {
                        return { errorStatus: 400, errorBody: { message: `El monto del movimiento ($${movMonto.toFixed(2)}) no coincide con el monto del pago ($${abonoMonto.toFixed(2)}).` } };
                    }
                    const [linkedAbonos] = await conn.query(
                        'SELECT id, estado_conciliacion FROM recordatorios_pagos_abonos WHERE movimiento_bancario_id = ? FOR UPDATE',
                        [targetId]
                    );
                    const conflictAbono = (linkedAbonos || []).find(
                        (a) => a.estado_conciliacion === 'CONCILIADO' && Number(a.id) !== parsedAbonoId
                    );
                    if (conflictAbono) {
                        return { errorStatus: 409, errorBody: { message: `El movimiento bancario #${targetId} ya se encuentra vinculado al pago conciliado #${conflictAbono.id}.` } };
                    }
                    const lockCheck = await isDateInClosedPeriod(conn, mov.cuenta_bancaria_id, [mov.fecha_aplicado || dbFechaAplicado]);
                    if (lockCheck.closed) {
                        return { errorStatus: 423, errorBody: { message: `Período cerrado hasta ${toDisplayDate(lockCheck.lockedDate)}.` } };
                    }
                    if (!mov.fecha_aplicado) {
                        await conn.query(
                            'UPDATE movimientos_bancarios SET fecha_aplicado = ?, conciliado_by = ?, conciliado_at = NOW(), version = version + 1 WHERE id = ?',
                            [dbFechaAplicado, req.user?.id || null, targetId]
                        );
                    }
                    linkedMovId = targetId;
                }

                await conn.query(
                    "UPDATE recordatorios_pagos_abonos SET estado_conciliacion = 'CONCILIADO', movimiento_bancario_id = ?, cheque_id = ? WHERE id = ?",
                    [linkedMovId, linkedChkId, parsedAbonoId]
                );

                await recordBankAudit(conn, {
                    cuentaBancariaId: abono.cuenta_bancaria_id,
                    entidad: 'control_pagos_abono',
                    entidadId: parsedAbonoId,
                    accion: 'VINCULAR_CONTROL_PAGO',
                    user: req.user,
                    ipAddress: req.ip,
                    after: { origen_tipo, target_id: targetId, movimiento_bancario_id: linkedMovId, cheque_id: linkedChkId, fecha_aplicado: dbFechaAplicado }
                });

                return {
                    cuentaId: abono.cuenta_bancaria_id,
                    body: { success: true, message: 'Pago de Control de Pagos vinculado y conciliado.' }
                };
            }

            // CREAR_Y_CONCILIAR
            if (!abono.cuenta_bancaria_id) {
                return { errorStatus: 400, errorBody: { message: 'El pago no tiene cuenta bancaria asociada.' } };
            }
            const [[cuenta]] = await conn.query(
                'SELECT id, empresa_id, cod_cta, activa FROM cuentas_bancarias WHERE id = ? LIMIT 1',
                [abono.cuenta_bancaria_id]
            );
            if (!cuenta || !cuenta.activa) {
                return { errorStatus: 404, errorBody: { message: 'Cuenta bancaria no encontrada o inactiva.' } };
            }

            const monto = parseStrictPositiveAmount(abono.monto);
            if (monto === null) {
                return { errorStatus: 400, errorBody: { message: 'El monto del pago es inválido.' } };
            }

            const fechaMov = parseStrictDBDate(abono.fecha_pago) || getElSalvadorTodayYMD();
            const lockCheck = await isDateInClosedPeriod(conn, cuenta.id, [fechaMov, dbFechaAplicado]);
            if (lockCheck.closed) {
                return { errorStatus: 423, errorBody: { message: `Período cerrado hasta ${toDisplayDate(lockCheck.lockedDate)}.` } };
            }

            const isIngreso = abono.tipo_operacion === 'CXC';
            const cargo = isIngreso ? 0 : monto;
            const abonoVal = isIngreso ? monto : 0;
            const documento = String(abono.referencia_doc || `CP-${abono.vencimiento_id}-${abono.id}`).slice(0, 100);
            const concepto = `[CONTROL PAGOS · ${abono.metodo_pago}] ${abono.descripcion_ref || ''}${abono.beneficiario ? ` · A FAVOR DE: ${abono.beneficiario}` : ''}${abono.ubicacion ? ` (${abono.ubicacion})` : ''}${abono.notas ? ` - ${abono.notas}` : ''}`
                .toUpperCase()
                .slice(0, 255);

            const tipoCodigo = isIngreso ? 'NA' : 'TR';
            const [remRows] = await conn.query(
                'SELECT id FROM tipos_remesas WHERE empresa_id = ? AND codigo = ? LIMIT 1',
                [cuenta.empresa_id, tipoCodigo]
            );
            const remesaId = remRows?.[0]?.id || null;
            const fingerprint = computeMovementFingerprint({
                cuentaBancariaId: cuenta.id,
                fecha: fechaMov,
                documento,
                cargo,
                abono: abonoVal,
                concepto
            });

            const [ins] = await conn.query(
                `INSERT INTO movimientos_bancarios
                    (empresa_id, cuenta_bancaria_id, fecha, fecha_aplicado, documento, concepto,
                     monto, cargo, abono, tipo_remesa_id, cod_cta, es_contabilizado,
                     created_by, conciliado_by, conciliado_at, fingerprint, version)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, NOW(), ?, 1)`,
                [
                    cuenta.empresa_id,
                    cuenta.id,
                    fechaMov,
                    dbFechaAplicado,
                    documento,
                    concepto,
                    monto,
                    cargo,
                    abonoVal,
                    remesaId,
                    cuenta.cod_cta || '',
                    req.user?.id || null,
                    req.user?.id || null,
                    fingerprint
                ]
            );

            await conn.query(
                "UPDATE recordatorios_pagos_abonos SET estado_conciliacion = 'CONCILIADO', movimiento_bancario_id = ?, cheque_id = NULL WHERE id = ?",
                [ins.insertId, parsedAbonoId]
            );

            await recordBankAudit(conn, {
                cuentaBancariaId: cuenta.id,
                entidad: 'control_pagos_abono',
                entidadId: parsedAbonoId,
                accion: 'CREAR_Y_CONCILIAR_CONTROL_PAGO',
                user: req.user,
                ipAddress: req.ip,
                after: { movimiento_bancario_id: ins.insertId, monto, fecha: fechaMov, fecha_aplicado: dbFechaAplicado }
            });

            return {
                cuentaId: cuenta.id,
                body: {
                    success: true,
                    message: 'Movimiento bancario creado y conciliado desde Control de Pagos.',
                    movimiento_bancario_id: ins.insertId
                }
            };
        });

        if (txResult.errorStatus) {
            return res.status(txResult.errorStatus).json(txResult.errorBody);
        }

        emitBankUpdate(req.io, 'conciliacion_updated', {
            cuenta_bancaria_id: txResult.cuentaId,
            accion: 'CONTROL_PAGO',
            actor_user_id: req.user?.id || null
        });

        res.json(txResult.body);
    } catch (error) {
        sendSafeError(res, error, 'Error al conciliar pago desde Control de Pagos');
    }
});

module.exports = router;

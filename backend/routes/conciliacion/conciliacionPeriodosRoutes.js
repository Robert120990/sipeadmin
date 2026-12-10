const express = require('express');
const router = express.Router();
const dbModule = require('../../db');
const { authenticateToken, requirePermission } = require('../../middleware/auth');
const { sendSafeError } = require('../../utils/errorHandler');
const { getElSalvadorTodayYMD } = require('../../utils/dateSv');
const {
    round2,
    parseStrictFiniteAmount,
    parseStrictDBDate,
    computeAccountReconciliationSummary,
    recordBankAudit,
    canApproveReapertura,
    canCloseConciliacion,
    getReaperturaApproverIds,
    notifyReaperturaEvent,
    emitBankUpdate
} = require('../../services/bancosIntegrityService');
const {
    toDisplayDate,
    withRetry,
    conciliacionViewPerms,
    conciliacionManagePerms,
    safeJsonParseValue
} = require('./conciliacionShared');

// ── Registrar Validación de Saldo en Banco (y Cierre Opcional de Período) ─────
router.post('/validar-saldo', authenticateToken, requirePermission(conciliacionManagePerms), async (req, res) => {
    const {
        cuenta_bancaria_id,
        monto_banco,
        fecha_corte,
        hasta,
        notas,
        cerrar_periodo = false,
        confirmar_con_diferencia = false
    } = req.body || {};

    const cuentaId = parseInt(cuenta_bancaria_id, 10);
    if (!Number.isInteger(cuentaId) || cuentaId <= 0) {
        return res.status(400).json({ message: 'Cuenta bancaria requerida.' });
    }

    const montoBancoNum = parseStrictFiniteAmount(monto_banco);
    if (montoBancoNum === null) {
        return res.status(400).json({ message: 'El saldo en banco ingresado no es válido.' });
    }

    const dbFechaCorte = parseStrictDBDate(fecha_corte || hasta || getElSalvadorTodayYMD());
    if (!dbFechaCorte) {
        return res.status(400).json({ message: 'La fecha de corte no es válida.' });
    }

    if (cerrar_periodo && !canCloseConciliacion(req.user)) {
        return res.status(403).json({ message: 'No cuenta con permisos para cerrar períodos de conciliación.' });
    }

    try {
        const txResult = await dbModule.withTransaction(async (conn) => {
            if (cerrar_periodo) {
                const [[ctaLock]] = await conn.query(
                    'SELECT id FROM cuentas_bancarias WHERE id = ? FOR UPDATE',
                    [cuentaId]
                );
                if (!ctaLock) {
                    return { errorStatus: 404, errorBody: { message: 'Cuenta bancaria no encontrada.' } };
                }
            }

            const summary = await computeAccountReconciliationSummary(conn, cuentaId, dbFechaCorte);
            if (!summary) {
                return { errorStatus: 404, errorBody: { message: 'Cuenta bancaria no encontrada.' } };
            }

            if (cerrar_periodo) {
                const [existingPeriodos] = await conn.query(
                    'SELECT id, fecha_corte, estado FROM conciliacion_periodos WHERE cuenta_bancaria_id = ? FOR UPDATE',
                    [cuentaId]
                );
                const blockingPeriodo = (existingPeriodos || []).find((p) => {
                    if (p.estado !== 'CERRADO') return false;
                    const pFecha = parseStrictDBDate(p.fecha_corte);
                    return pFecha && pFecha >= dbFechaCorte;
                });
                if (blockingPeriodo) {
                    return {
                        errorStatus: 409,
                        errorBody: {
                            message: `Ya existe un período cerrado hasta el ${toDisplayDate(blockingPeriodo.fecha_corte)} que cubre la fecha solicitada (${toDisplayDate(dbFechaCorte)}). Debe solicitar y aprobar la reapertura primero.`
                        }
                    };
                }
            }

            const diferenciaReal = round2(montoBancoNum - summary.saldo_conciliado_libros);
            if (cerrar_periodo && Math.abs(diferenciaReal) >= 0.01 && !confirmar_con_diferencia) {
                return {
                    errorStatus: 400,
                    errorBody: {
                        message: `Existe una diferencia de $${diferenciaReal.toFixed(2)} respecto al saldo conciliado en libros. Confirme explícitamente si desea cerrar con diferencia.`,
                        requires_confirmation: true,
                        diferencia: diferenciaReal
                    }
                };
            }

            const snapshotObj = {
                ...summary,
                monto_banco: montoBancoNum,
                diferencia: diferenciaReal,
                fecha_corte: dbFechaCorte
            };

            const [result] = await conn.query(
                `INSERT INTO validaciones_saldo_banco
                    (cuenta_bancaria_id, fecha_validacion, fecha_corte, monto_banco, saldo_chequera,
                     saldo_conciliado_libros, abonos_en_transito, cargos_cheques_en_transito,
                     diferencia, notas, snapshot_json, created_by)
                 VALUES (?, NOW(), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    cuentaId,
                    dbFechaCorte,
                    montoBancoNum,
                    summary.saldo_chequera,
                    summary.saldo_conciliado_libros,
                    summary.abonos_en_transito,
                    summary.cargos_cheques_en_transito,
                    diferenciaReal,
                    String(notas || '').slice(0, 1000),
                    JSON.stringify(snapshotObj),
                    req.user?.id || null
                ]
            );

            let periodoRow = null;
            if (cerrar_periodo) {
                const actorName = req.user?.nombre || req.user?.username || 'Usuario';
                await conn.query(
                    `INSERT INTO conciliacion_periodos
                        (cuenta_bancaria_id, fecha_corte, estado, saldo_banco, saldo_chequera,
                         saldo_conciliado_libros, abonos_en_transito, cargos_cheques_en_transito,
                         diferencia, snapshot_json, notas, cerrado_by, cerrado_por_nombre, cerrado_at)
                     VALUES (?, ?, 'CERRADO', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())
                     ON DUPLICATE KEY UPDATE
                        estado = 'CERRADO',
                        saldo_banco = VALUES(saldo_banco),
                        saldo_chequera = VALUES(saldo_chequera),
                        saldo_conciliado_libros = VALUES(saldo_conciliado_libros),
                        abonos_en_transito = VALUES(abonos_en_transito),
                        cargos_cheques_en_transito = VALUES(cargos_cheques_en_transito),
                        diferencia = VALUES(diferencia),
                        snapshot_json = VALUES(snapshot_json),
                        notas = VALUES(notas),
                        cerrado_by = VALUES(cerrado_by),
                        cerrado_por_nombre = VALUES(cerrado_por_nombre),
                        cerrado_at = NOW()`,
                    [
                        cuentaId,
                        dbFechaCorte,
                        montoBancoNum,
                        summary.saldo_chequera,
                        summary.saldo_conciliado_libros,
                        summary.abonos_en_transito,
                        summary.cargos_cheques_en_transito,
                        diferenciaReal,
                        JSON.stringify(snapshotObj),
                        String(notas || '').slice(0, 1000),
                        req.user?.id || null,
                        String(actorName).slice(0, 150)
                    ]
                );

                const [[pSaved]] = await conn.query(
                    'SELECT * FROM conciliacion_periodos WHERE cuenta_bancaria_id = ? AND fecha_corte = ? LIMIT 1',
                    [cuentaId, dbFechaCorte]
                );
                periodoRow = pSaved || null;
            }

            const [[saved]] = await conn.query('SELECT * FROM validaciones_saldo_banco WHERE id = ?', [result.insertId]);

            await recordBankAudit(conn, {
                cuentaBancariaId: cuentaId,
                entidad: cerrar_periodo ? 'conciliacion_periodo' : 'validacion_saldo',
                entidadId: cerrar_periodo ? (periodoRow?.id || dbFechaCorte) : result.insertId,
                accion: cerrar_periodo ? 'VALIDAR_Y_CERRAR_PERIODO' : 'VALIDAR_SALDO',
                user: req.user,
                ipAddress: req.ip,
                after: snapshotObj
            });

            return { saved, periodoRow, summary, diferenciaReal };
        });

        if (txResult.errorStatus) {
            return res.status(txResult.errorStatus).json(txResult.errorBody);
        }

        emitBankUpdate(req.io, 'conciliacion_updated', {
            cuenta_bancaria_id: cuentaId,
            accion: cerrar_periodo ? 'PERIODO_CERRADO' : 'VALIDAR_SALDO',
            actor_user_id: req.user?.id || null
        });

        res.json({
            message: cerrar_periodo
                ? `Validación guardada y período cerrado al ${toDisplayDate(dbFechaCorte)}.`
                : 'Validación de saldo guardada exitosamente (recalculada en servidor).',
            validacion: txResult.saved,
            periodo: txResult.periodoRow,
            resumen_recalculado: {
                ...txResult.summary,
                monto_banco: montoBancoNum,
                diferencia: txResult.diferenciaReal
            }
        });
    } catch (error) {
        sendSafeError(res, error, 'Error al guardar validación');
    }
});

// ── Períodos Cerrados, Solicitudes de Reapertura y Auditoría ──────────────────
router.get('/periodos', authenticateToken, requirePermission(conciliacionViewPerms), async (req, res) => {
    const { cuenta_id, all } = req.query;
    try {
        const db = dbModule.getDb();
        const hasCuentaParam = cuenta_id !== undefined && String(cuenta_id).trim() !== '';
        const parsedCtaId = hasCuentaParam ? parseInt(cuenta_id, 10) : null;
        if (hasCuentaParam && (!Number.isInteger(parsedCtaId) || parsedCtaId <= 0)) {
            return res.status(400).json({ message: 'ID de cuenta inválido.' });
        }

        let periodos = [];
        if (parsedCtaId) {
            const [rows] = await withRetry(() => db.query(
                `SELECT p.*, cb.numero as cuenta_numero, cb.nombre as cuenta_nombre, b.descripcion as banco_nombre
                 FROM conciliacion_periodos p
                 JOIN cuentas_bancarias cb ON p.cuenta_bancaria_id = cb.id
                 LEFT JOIN bancos b ON cb.banco_id = b.id
                 WHERE p.cuenta_bancaria_id = ?
                 ORDER BY p.fecha_corte DESC
                 LIMIT 50`,
                [parsedCtaId]
            ));
            periodos = rows.map(p => ({ ...p, fecha_corte_display: toDisplayDate(p.fecha_corte) }));
        }

        let solicitudesQuery = `
            SELECT s.*, cb.numero as cuenta_numero, cb.nombre as cuenta_nombre, b.descripcion as banco_nombre
            FROM conciliacion_reapertura_solicitudes s
            JOIN cuentas_bancarias cb ON s.cuenta_bancaria_id = cb.id
            LEFT JOIN bancos b ON cb.banco_id = b.id
            WHERE 1=1
        `;
        const params = [];
        if (parsedCtaId && all !== '1') {
            solicitudesQuery += ' AND s.cuenta_bancaria_id = ?';
            params.push(parsedCtaId);
        } else if (!canApproveReapertura(req.user)) {
            return res.status(403).json({ message: 'No autorizado para listar solicitudes globales.' });
        }
        solicitudesQuery += ' ORDER BY FIELD(s.estado, "PENDIENTE", "APROBADA", "RECHAZADA", "CANCELADA"), s.solicitado_at DESC LIMIT 100';

        const [solRows] = await withRetry(() => db.query(solicitudesQuery, params));
        const solicitudes = solRows.map(s => ({ ...s, fecha_corte_display: toDisplayDate(s.fecha_corte) }));

        res.json({
            periodos,
            solicitudes,
            can_approve_reapertura: canApproveReapertura(req.user),
            can_close_periodo: canCloseConciliacion(req.user)
        });
    } catch (error) {
        sendSafeError(res, error, 'Error al consultar períodos de conciliación');
    }
});

router.post('/periodos/cerrar', authenticateToken, requirePermission(conciliacionManagePerms), async (req, res) => {
    if (!canCloseConciliacion(req.user)) {
        return res.status(403).json({ message: 'No cuenta con permisos para cerrar períodos de conciliación.' });
    }
    const { cuenta_bancaria_id, fecha_corte, monto_banco, notas, confirmar_con_diferencia = false } = req.body || {};
    const cuentaId = parseInt(cuenta_bancaria_id, 10);
    const dbFechaCorte = parseStrictDBDate(fecha_corte);
    const montoBancoNum = parseStrictFiniteAmount(monto_banco);
    if (!Number.isInteger(cuentaId) || cuentaId <= 0 || !dbFechaCorte || montoBancoNum === null) {
        return res.status(400).json({ message: 'Se requiere cuenta bancaria, fecha de corte válida y saldo en banco válido.' });
    }

    try {
        const txResult = await dbModule.withTransaction(async (conn) => {
            const [[ctaLock]] = await conn.query(
                'SELECT id FROM cuentas_bancarias WHERE id = ? FOR UPDATE',
                [cuentaId]
            );
            if (!ctaLock) {
                return { errorStatus: 404, errorBody: { message: 'Cuenta bancaria no encontrada.' } };
            }

            const [existingPeriodos] = await conn.query(
                'SELECT id, fecha_corte, estado FROM conciliacion_periodos WHERE cuenta_bancaria_id = ? FOR UPDATE',
                [cuentaId]
            );
            const blockingPeriodo = (existingPeriodos || []).find((p) => {
                if (p.estado !== 'CERRADO') return false;
                const pFecha = parseStrictDBDate(p.fecha_corte);
                return pFecha && pFecha >= dbFechaCorte;
            });
            if (blockingPeriodo) {
                return {
                    errorStatus: 409,
                    errorBody: {
                        message: `Ya existe un período cerrado hasta el ${toDisplayDate(blockingPeriodo.fecha_corte)} que cubre la fecha solicitada (${toDisplayDate(dbFechaCorte)}). Debe solicitar y aprobar la reapertura primero.`
                    }
                };
            }

            const summary = await computeAccountReconciliationSummary(conn, cuentaId, dbFechaCorte);
            if (!summary) {
                return { errorStatus: 404, errorBody: { message: 'Cuenta bancaria no encontrada.' } };
            }
            const diferenciaReal = round2(montoBancoNum - summary.saldo_conciliado_libros);
            if (Math.abs(diferenciaReal) >= 0.01 && !confirmar_con_diferencia) {
                return {
                    errorStatus: 400,
                    errorBody: {
                        message: `Diferencia pendiente de $${diferenciaReal.toFixed(2)}. Confirme explícitamente si desea cerrar el período.`,
                        requires_confirmation: true,
                        diferencia: diferenciaReal
                    }
                };
            }

            const snapshotObj = { ...summary, monto_banco: montoBancoNum, diferencia: diferenciaReal, fecha_corte: dbFechaCorte };
            const actorName = req.user?.nombre || req.user?.username || 'Usuario';

            await conn.query(
                `INSERT INTO conciliacion_periodos
                    (cuenta_bancaria_id, fecha_corte, estado, saldo_banco, saldo_chequera,
                     saldo_conciliado_libros, abonos_en_transito, cargos_cheques_en_transito,
                     diferencia, snapshot_json, notas, cerrado_by, cerrado_por_nombre, cerrado_at)
                 VALUES (?, ?, 'CERRADO', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())
                 ON DUPLICATE KEY UPDATE
                    estado = 'CERRADO',
                    saldo_banco = VALUES(saldo_banco),
                    saldo_chequera = VALUES(saldo_chequera),
                    saldo_conciliado_libros = VALUES(saldo_conciliado_libros),
                    abonos_en_transito = VALUES(abonos_en_transito),
                    cargos_cheques_en_transito = VALUES(cargos_cheques_en_transito),
                    diferencia = VALUES(diferencia),
                    snapshot_json = VALUES(snapshot_json),
                    notas = VALUES(notas),
                    cerrado_by = VALUES(cerrado_by),
                    cerrado_por_nombre = VALUES(cerrado_por_nombre),
                    cerrado_at = NOW()`,
                [
                    cuentaId, dbFechaCorte, montoBancoNum, summary.saldo_chequera,
                    summary.saldo_conciliado_libros, summary.abonos_en_transito,
                    summary.cargos_cheques_en_transito, diferenciaReal,
                    JSON.stringify(snapshotObj), String(notas || '').slice(0, 1000),
                    req.user?.id || null, String(actorName).slice(0, 150)
                ]
            );

            const [[periodo]] = await conn.query(
                'SELECT * FROM conciliacion_periodos WHERE cuenta_bancaria_id = ? AND fecha_corte = ? LIMIT 1',
                [cuentaId, dbFechaCorte]
            );

            await recordBankAudit(conn, {
                cuentaBancariaId: cuentaId,
                entidad: 'conciliacion_periodo',
                entidadId: periodo.id,
                accion: 'CERRAR_PERIODO',
                user: req.user,
                ipAddress: req.ip,
                after: snapshotObj
            });

            return { periodo };
        });

        if (txResult.errorStatus) {
            return res.status(txResult.errorStatus).json(txResult.errorBody);
        }

        emitBankUpdate(req.io, 'conciliacion_updated', {
            cuenta_bancaria_id: cuentaId,
            accion: 'PERIODO_CERRADO',
            actor_user_id: req.user?.id || null
        });

        res.json({
            message: `Período cerrado exitosamente hasta el ${toDisplayDate(dbFechaCorte)}.`,
            periodo: txResult.periodo
        });
    } catch (error) {
        sendSafeError(res, error, 'Error al cerrar período de conciliación');
    }
});

router.post('/periodos/:id/solicitar-reapertura', authenticateToken, requirePermission(conciliacionManagePerms), async (req, res) => {
    const periodoId = parseInt(req.params.id, 10);
    const motivo = String(req.body?.motivo || '').trim();
    if (!Number.isInteger(periodoId) || periodoId <= 0) {
        return res.status(400).json({ message: 'ID de período inválido.' });
    }
    if (motivo.length < 10) {
        return res.status(400).json({ message: 'Debe indicar un motivo detallado de al menos 10 caracteres.' });
    }

    try {
        const txResult = await dbModule.withTransaction(async (conn) => {
            const [[periodo]] = await conn.query(
                `SELECT p.*, cb.numero as cuenta_numero, cb.nombre as cuenta_nombre, b.descripcion as banco_nombre
                 FROM conciliacion_periodos p
                 JOIN cuentas_bancarias cb ON p.cuenta_bancaria_id = cb.id
                 LEFT JOIN bancos b ON cb.banco_id = b.id
                 WHERE p.id = ? FOR UPDATE`,
                [periodoId]
            );
            if (!periodo) {
                return { errorStatus: 404, errorBody: { message: 'Período de conciliación no encontrado.' } };
            }
            if (periodo.estado !== 'CERRADO') {
                return { errorStatus: 409, errorBody: { message: 'Este período ya se encuentra abierto.' } };
            }

            const [existingPend] = await conn.query(
                "SELECT id FROM conciliacion_reapertura_solicitudes WHERE periodo_id = ? AND estado = 'PENDIENTE' LIMIT 1 FOR UPDATE",
                [periodoId]
            );
            if (existingPend && existingPend.length > 0) {
                return { errorStatus: 409, errorBody: { message: 'Ya existe una solicitud de reapertura pendiente para este período.' } };
            }

            const solicitanteNombre = req.user?.nombre || req.user?.username || 'Usuario';
            const fechaCorteYmd = parseStrictDBDate(periodo.fecha_corte);
            const [ins] = await conn.query(
                `INSERT INTO conciliacion_reapertura_solicitudes
                    (periodo_id, cuenta_bancaria_id, fecha_corte, estado, motivo_solicitud, solicitado_by, solicitado_por_nombre, solicitado_at)
                 VALUES (?, ?, ?, 'PENDIENTE', ?, ?, ?, NOW())`,
                [periodoId, periodo.cuenta_bancaria_id, fechaCorteYmd, motivo.slice(0, 1000), req.user?.id || 0, String(solicitanteNombre).slice(0, 150)]
            );

            await recordBankAudit(conn, {
                cuentaBancariaId: periodo.cuenta_bancaria_id,
                entidad: 'conciliacion_reapertura',
                entidadId: ins.insertId,
                accion: 'SOLICITAR_REAPERTURA',
                user: req.user,
                ipAddress: req.ip,
                motivo: motivo.slice(0, 255),
                after: { periodo_id: periodoId, fecha_corte: fechaCorteYmd, estado: 'PENDIENTE' }
            });

            return {
                solicitudId: ins.insertId,
                periodo,
                fechaCorteDisplay: toDisplayDate(fechaCorteYmd),
                solicitanteNombre
            };
        });

        if (txResult.errorStatus) {
            return res.status(txResult.errorStatus).json(txResult.errorBody);
        }

        // Notificar a Admins y usuarios con approve_reapertura_conciliacion
        try {
            const db = dbModule.getDb();
            const approvers = await getReaperturaApproverIds(db);
            await notifyReaperturaEvent(db, req.io, {
                targetUserIds: approvers,
                type: 'conciliacion_reapertura_solicitud',
                title: 'Solicitud de Reapertura de Conciliación',
                message: `${txResult.solicitanteNombre} solicita reabrir el período cerrado al ${txResult.fechaCorteDisplay} (${txResult.periodo.banco_nombre || ''} ${txResult.periodo.cuenta_numero}). Motivo: ${motivo.slice(0, 160)}`,
                data: {
                    solicitud_id: txResult.solicitudId,
                    periodo_id: periodoId,
                    cuenta_bancaria_id: txResult.periodo.cuenta_bancaria_id,
                    path: '/dashboard/bancos/conciliacion'
                }
            });
        } catch (_) { /* notificación no bloqueante */ }

        emitBankUpdate(req.io, 'conciliacion_updated', {
            cuenta_bancaria_id: txResult.periodo.cuenta_bancaria_id,
            accion: 'REAPERTURA_SOLICITADA',
            actor_user_id: req.user?.id || null
        });

        res.status(201).json({
            message: 'Solicitud de reapertura enviada a los administradores y usuarios autorizados.',
            solicitud_id: txResult.solicitudId
        });
    } catch (error) {
        sendSafeError(res, error, 'Error al solicitar reapertura de período');
    }
});

router.post('/reaperturas/:solicitudId/resolver', authenticateToken, requirePermission(conciliacionManagePerms), async (req, res) => {
    if (!canApproveReapertura(req.user)) {
        return res.status(403).json({ message: 'Solo administradores o usuarios designados pueden aprobar o rechazar reaperturas.' });
    }

    const solicitudId = parseInt(req.params.solicitudId, 10);
    const decision = String(req.body?.decision || '').trim().toUpperCase();
    const comentario = String(req.body?.comentario || '').trim();
    if (!Number.isInteger(solicitudId) || solicitudId <= 0) {
        return res.status(400).json({ message: 'ID de solicitud inválido.' });
    }
    if (decision !== 'APROBAR' && decision !== 'RECHAZAR') {
        return res.status(400).json({ message: 'La decisión debe ser APROBAR o RECHAZAR.' });
    }
    if (decision === 'RECHAZAR' && comentario.length < 5) {
        return res.status(400).json({ message: 'Debe ingresar un comentario explicando el rechazo.' });
    }

    try {
        const txResult = await dbModule.withTransaction(async (conn) => {
            const [[sol]] = await conn.query(
                'SELECT * FROM conciliacion_reapertura_solicitudes WHERE id = ? FOR UPDATE',
                [solicitudId]
            );
            if (!sol) {
                return { errorStatus: 404, errorBody: { message: 'Solicitud de reapertura no encontrada.' } };
            }
            if (sol.estado !== 'PENDIENTE') {
                return { errorStatus: 409, errorBody: { message: `La solicitud ya fue resuelta como ${sol.estado}.` } };
            }

            const [[periodo]] = await conn.query(
                'SELECT * FROM conciliacion_periodos WHERE id = ? FOR UPDATE',
                [sol.periodo_id]
            );
            if (!periodo) {
                return { errorStatus: 404, errorBody: { message: 'Período asociado no encontrado.' } };
            }

            const resolverNombre = req.user?.nombre || req.user?.username || 'Administrador';
            const nuevoEstadoSol = decision === 'APROBAR' ? 'APROBADA' : 'RECHAZADA';

            await conn.query(
                `UPDATE conciliacion_reapertura_solicitudes
                 SET estado = ?, resuelto_by = ?, resuelto_por_nombre = ?, resuelto_at = NOW(), comentario_resolucion = ?
                 WHERE id = ?`,
                [nuevoEstadoSol, req.user?.id || null, String(resolverNombre).slice(0, 150), comentario.slice(0, 1000) || null, solicitudId]
            );

            if (decision === 'APROBAR') {
                await conn.query(
                    `UPDATE conciliacion_periodos
                     SET estado = 'REABIERTO', reabierto_by = ?, reabierto_por_nombre = ?, reabierto_at = NOW(),
                         motivo_reapertura = ?
                     WHERE id = ?`,
                    [
                        req.user?.id || null,
                        String(resolverNombre).slice(0, 150),
                        `${sol.motivo_solicitud}${comentario ? ' | Respuesta: ' + comentario : ''}`.slice(0, 1000),
                        periodo.id
                    ]
                );
            }

            await recordBankAudit(conn, {
                cuentaBancariaId: sol.cuenta_bancaria_id,
                entidad: 'conciliacion_reapertura',
                entidadId: solicitudId,
                accion: decision === 'APROBAR' ? 'APROBAR_REAPERTURA' : 'RECHAZAR_REAPERTURA',
                user: req.user,
                ipAddress: req.ip,
                motivo: comentario || sol.motivo_solicitud,
                before: { solicitud_estado: sol.estado, periodo_estado: periodo.estado },
                after: { solicitud_estado: nuevoEstadoSol, periodo_estado: decision === 'APROBAR' ? 'REABIERTO' : periodo.estado }
            });

            return { sol, periodo, nuevoEstadoSol, resolverNombre };
        });

        if (txResult.errorStatus) {
            return res.status(txResult.errorStatus).json(txResult.errorBody);
        }

        // Notificar al usuario solicitante
        try {
            if (txResult.sol.solicitado_by) {
                const db = dbModule.getDb();
                const fechaDisplay = toDisplayDate(txResult.sol.fecha_corte);
                await notifyReaperturaEvent(db, req.io, {
                    targetUserIds: [txResult.sol.solicitado_by],
                    type: 'conciliacion_reapertura_resolucion',
                    title: txResult.nuevoEstadoSol === 'APROBADA' ? 'Reapertura de Conciliación Aprobada' : 'Reapertura de Conciliación Rechazada',
                    message: `${txResult.resolverNombre} ${txResult.nuevoEstadoSol === 'APROBADA' ? 'aprobó' : 'rechazó'} tu solicitud para el corte ${fechaDisplay}.${comentario ? ' Nota: ' + comentario : ''}`,
                    data: {
                        solicitud_id: solicitudId,
                        periodo_id: txResult.periodo.id,
                        cuenta_bancaria_id: txResult.sol.cuenta_bancaria_id,
                        decision: txResult.nuevoEstadoSol,
                        path: '/dashboard/bancos/conciliacion'
                    }
                });
            }
        } catch (_) { /* ignore */ }

        emitBankUpdate(req.io, 'conciliacion_updated', {
            cuenta_bancaria_id: txResult.sol.cuenta_bancaria_id,
            accion: txResult.nuevoEstadoSol === 'APROBADA' ? 'PERIODO_REABIERTO' : 'REAPERTURA_RECHAZADA',
            actor_user_id: req.user?.id || null
        });

        res.json({
            message: txResult.nuevoEstadoSol === 'APROBADA'
                ? 'Reapertura aprobada. El período quedó habilitado para ajustes.'
                : 'Solicitud rechazada.',
            estado: txResult.nuevoEstadoSol
        });
    } catch (error) {
        sendSafeError(res, error, 'Error al resolver solicitud de reapertura');
    }
});

router.post('/periodos/:id/reabrir-directo', authenticateToken, requirePermission(conciliacionManagePerms), async (req, res) => {
    if (!canApproveReapertura(req.user)) {
        return res.status(403).json({ message: 'Solo administradores o usuarios designados pueden reabrir períodos directamente.' });
    }

    const periodoId = parseInt(req.params.id, 10);
    const motivo = String(req.body?.motivo || '').trim();
    if (!Number.isInteger(periodoId) || periodoId <= 0) {
        return res.status(400).json({ message: 'ID de período inválido.' });
    }
    if (motivo.length < 10) {
        return res.status(400).json({ message: 'Debe indicar un motivo de al menos 10 caracteres para reabrir el período.' });
    }

    try {
        const txResult = await dbModule.withTransaction(async (conn) => {
            const [[periodo]] = await conn.query('SELECT * FROM conciliacion_periodos WHERE id = ? FOR UPDATE', [periodoId]);
            if (!periodo) {
                return { errorStatus: 404, errorBody: { message: 'Período no encontrado.' } };
            }
            if (periodo.estado !== 'CERRADO') {
                return { errorStatus: 409, errorBody: { message: 'El período ya se encuentra abierto.' } };
            }

            const resolverNombre = req.user?.nombre || req.user?.username || 'Administrador';
            await conn.query(
                `UPDATE conciliacion_periodos
                 SET estado = 'REABIERTO', reabierto_by = ?, reabierto_por_nombre = ?, reabierto_at = NOW(), motivo_reapertura = ?
                 WHERE id = ?`,
                [req.user?.id || null, String(resolverNombre).slice(0, 150), motivo.slice(0, 1000), periodoId]
            );

            await conn.query(
                `UPDATE conciliacion_reapertura_solicitudes
                 SET estado = 'APROBADA', resuelto_by = ?, resuelto_por_nombre = ?, resuelto_at = NOW(), comentario_resolucion = 'Reapertura directa autorizada'
                 WHERE periodo_id = ? AND estado = 'PENDIENTE'`,
                [req.user?.id || null, String(resolverNombre).slice(0, 150), periodoId]
            );

            await recordBankAudit(conn, {
                cuentaBancariaId: periodo.cuenta_bancaria_id,
                entidad: 'conciliacion_periodo',
                entidadId: periodoId,
                accion: 'REABRIR_DIRECTO',
                user: req.user,
                ipAddress: req.ip,
                motivo: motivo.slice(0, 255),
                before: { estado: periodo.estado },
                after: { estado: 'REABIERTO' }
            });

            return { periodo };
        });

        if (txResult.errorStatus) {
            return res.status(txResult.errorStatus).json(txResult.errorBody);
        }

        emitBankUpdate(req.io, 'conciliacion_updated', {
            cuenta_bancaria_id: txResult.periodo.cuenta_bancaria_id,
            accion: 'PERIODO_REABIERTO',
            actor_user_id: req.user?.id || null
        });

        res.json({ message: 'Período reabierto exitosamente.' });
    } catch (error) {
        sendSafeError(res, error, 'Error al reabrir período');
    }
});

router.get('/auditoria', authenticateToken, requirePermission(conciliacionViewPerms), async (req, res) => {
    const cuentaId = req.query.cuenta_id ? parseInt(req.query.cuenta_id, 10) : null;
    const limit = Math.min(200, Math.max(10, parseInt(req.query.limit, 10) || 50));
    const offset = Math.max(0, parseInt(req.query.offset, 10) || 0);

    try {
        const db = dbModule.getDb();
        let where = 'WHERE 1=1';
        const params = [];
        if (cuentaId) {
            where += ' AND cuenta_bancaria_id = ?';
            params.push(cuentaId);
        }

        const [[countRow]] = await withRetry(() => db.query(`SELECT COUNT(*) AS total FROM bancos_auditoria_detalle ${where}`, params));
        const [rows] = await withRetry(() => db.query(
            `SELECT * FROM bancos_auditoria_detalle ${where} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
            [...params, limit, offset]
        ));

        res.json({
            total: Number(countRow?.total || 0),
            items: (rows || []).map(r => ({
                ...r,
                before_json: safeJsonParseValue(r.before_json),
                after_json: safeJsonParseValue(r.after_json),
                metadata_json: safeJsonParseValue(r.metadata_json)
            }))
        });
    } catch (error) {
        sendSafeError(res, error, 'Error al consultar auditoría bancaria');
    }
});

module.exports = router;

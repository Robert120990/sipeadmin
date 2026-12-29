const express = require('express');
const path = require('path');
const router = express.Router();
const dbModule = require('../db');
const { authenticateToken, requirePermission } = require('../middleware/auth');
const { sendSafeError } = require('../utils/errorHandler');
const { signUploadUrl } = require('../utils/uploadSigner');
const { formatDateYMD, getElSalvadorTodayYMD } = require('../utils/dateSv');
const {
    round2,
    parseStrictPositiveAmount,
    parseStrictFiniteAmount,
    parseStrictDBDate,
    normalizeMovementDirection,
    computeMovementFingerprint,
    computeAccountReconciliationSummary,
    classifyCheckAging,
    summarizeChecksAging,
    isDateInClosedPeriod,
    recordBankAudit,
    beginIdempotentRequest,
    saveIdempotentResponse,
    canApproveReapertura,
    canCloseConciliacion,
    canEditMontoConciliacion,
    emitBankUpdate
} = require('../services/bancosIntegrityService');
const {
    parseAndMatchBankStatement,
    extractBankStatementWithGemini
} = require('../services/bankStatementParserService');
const {
    toDisplayDate,
    withRetry,
    conciliacionViewPerms,
    conciliacionManagePerms,
    isNoSuchTableError,
    FIXED_CREDIT_REMESA_CODES,
    FIXED_DEBIT_REMESA_CODES,
    resolveTipoRemesaDescripcion,
    loadTransferCounterpartsByGroups,
    findMirrorTransferSuggestions,
    canManageConciliacion,
    canManageConciliacionReglas,
    canDeleteMovimientoConciliacion,
    getIdempotencyKey,
    cleanupPendingIdempotency,
    formatSignedMovComprobante,
    loadStatementMatchingContext,
    findActiveCruceForDocument
} = require('./conciliacion/conciliacionShared');

const periodosRoutes = require('./conciliacion/conciliacionPeriodosRoutes');
const reglasRoutes = require('./conciliacion/conciliacionReglasRoutes');
const crucesRoutes = require('./conciliacion/conciliacionCrucesRoutes');
const transferenciasRoutes = require('./conciliacion/conciliacionTransferenciasRoutes');
const controlPagosRoutes = require('./conciliacion/conciliacionControlPagosRoutes');
const rrsSyncRoutes = require('./conciliacion/conciliacionRrsSyncRoutes');

// ── 1. Catálogos para la pantalla ─────────────────────────────────────────────
router.get('/catalogos', authenticateToken, requirePermission(conciliacionViewPerms), async (req, res) => {
    try {
        const db = dbModule.getDb();
        const [empresas] = await withRetry(() => db.query('SELECT id, codigo, nombre FROM empresas ORDER BY nombre'));
        const [cuentas] = await withRetry(() => db.query(
            'SELECT cb.id, cb.empresa_id, e.codigo as empresa_codigo, e.nombre as empresa_nombre, ' +
            'cb.banco_id, b.codigo as banco_codigo, b.descripcion as banco_nombre, ' +
            'cb.numero, cb.nombre, cb.cod_cta, cb.orden, cb.saldo_inicial, cb.fecha_saldo_inicial ' +
            'FROM cuentas_bancarias cb ' +
            'LEFT JOIN empresas e ON cb.empresa_id = e.id ' +
            'LEFT JOIN bancos b ON cb.banco_id = b.id ' +
            'WHERE cb.activa = TRUE ' +
            'ORDER BY b.descripcion ASC, cb.numero ASC'
        ));
        const [tiposRemesas] = await withRetry(() => db.query(
            'SELECT id, empresa_id, codigo, descripcion FROM tipos_remesas ORDER BY id ASC'
        ));
        res.json({
            empresas,
            cuentas,
            tipos_remesas: tiposRemesas,
            permissions: {
                can_manage_conciliacion: canManageConciliacion(req.user),
                can_close_periodo: canCloseConciliacion(req.user),
                can_approve_reapertura: canApproveReapertura(req.user),
                can_edit_monto: canEditMontoConciliacion(req.user),
                can_manage_reglas: canManageConciliacionReglas(req.user),
                can_delete_movimiento: canDeleteMovimientoConciliacion(req.user)
            }
        });
    } catch (error) {
        sendSafeError(res, error, 'Error al cargar catálogos');
    }
});

// ── 2. Datos Principales de Conciliación ─────────────────────────────────────
router.get('/data', authenticateToken, requirePermission(conciliacionViewPerms), async (req, res) => {
    const { cuenta_id, desde, hasta } = req.query;
    const cuentaId = parseInt(cuenta_id, 10);
    if (!Number.isInteger(cuentaId) || cuentaId <= 0) {
        return res.status(400).json({ message: 'Debe especificar un ID de cuenta bancaria válido.' });
    }

    const dbDesde = desde ? parseStrictDBDate(desde) : '2000-01-01';
    const dbHasta = hasta ? parseStrictDBDate(hasta) : '2099-12-31';
    if ((desde && !dbDesde) || (hasta && !dbHasta)) {
        return res.status(400).json({ message: 'El rango de fechas indicado no es válido (use YYYY-MM-DD).' });
    }
    if (dbDesde > dbHasta) {
        return res.status(400).json({ message: 'La fecha inicial no puede ser mayor que la fecha final.' });
    }

    try {
        const db = dbModule.getDb();

        const [[cuenta]] = await withRetry(() => db.query(
            'SELECT cb.*, e.codigo as empresa_codigo, e.nombre as empresa_nombre, ' +
            'b.codigo as banco_codigo, b.descripcion as banco_nombre ' +
            'FROM cuentas_bancarias cb ' +
            'LEFT JOIN empresas e ON cb.empresa_id = e.id ' +
            'LEFT JOIN bancos b ON cb.banco_id = b.id ' +
            'WHERE cb.id = ?',
            [cuentaId]
        ));

        if (!cuenta) {
            return res.status(404).json({ message: 'Cuenta bancaria no encontrada.' });
        }

        const fechaSaldoInicial = cuenta.fecha_saldo_inicial ? parseStrictDBDate(cuenta.fecha_saldo_inicial) : null;

        // 2. Última validación registrada para la cuenta (hasta dbHasta)
        let ultimaValidacion = null;
        try {
            const [valRows] = await withRetry(() => db.query(
                'SELECT * FROM validaciones_saldo_banco WHERE cuenta_bancaria_id = ? AND COALESCE(fecha_corte, DATE(fecha_validacion)) <= ? ORDER BY COALESCE(fecha_corte, DATE(fecha_validacion)) DESC, id DESC LIMIT 1',
                [cuentaId, dbHasta]
            ));
            const rows = valRows || [];
            if (rows.length > 0) {
                const withDates = rows
                    .map((row) => ({
                        row,
                        ymd: parseStrictDBDate(row.fecha_corte) || parseStrictDBDate(row.fecha_validacion)
                    }))
                    .filter((item) => Boolean(item.ymd));
                if (withDates.length > 0) {
                    const eligible = withDates
                        .filter((item) => item.ymd <= dbHasta)
                        .sort((a, b) => b.ymd.localeCompare(a.ymd) || (Number(b.row.id || 0) - Number(a.row.id || 0)));
                    ultimaValidacion = eligible[0]?.row || null;
                } else {
                    ultimaValidacion = rows[0] || null;
                }
            }
        } catch (e) {
            console.warn('validaciones_saldo_banco query warning:', e.message);
        }

        // 3. Movimientos bancarios APLICADOS (Conciliados)
        const movAplParams = [cuentaId, dbDesde, dbHasta];
        let movFloorSql = '';
        if (fechaSaldoInicial) {
            movFloorSql = ' AND m.fecha >= ?';
            movAplParams.push(fechaSaldoInicial);
        }
        movAplParams.push(dbHasta);
        const [movimientosAplicadosRows] = await withRetry(() => db.query(
            'SELECT m.id, "MOV" as origen_tipo, m.tipo_remesa_id, tr.codigo as tipo_doc, tr.descripcion as tipo_remesa_descripcion, ' +
            'm.fecha, m.fecha_aplicado, m.documento, m.concepto, "" as beneficiario, ' +
            'm.monto, m.cargo, m.abono, m.num_partida, m.cod_cta, m.es_contabilizado, m.version, m.comprobante_url, m.transfer_group_id ' +
            'FROM movimientos_bancarios m ' +
            'LEFT JOIN tipos_remesas tr ON m.tipo_remesa_id = tr.id ' +
            'WHERE m.cuenta_bancaria_id = ? ' +
            'AND m.deleted_at IS NULL ' +
            'AND m.fecha_aplicado IS NOT NULL ' +
            `AND m.fecha_aplicado BETWEEN ? AND ?${movFloorSql} AND m.fecha <= ? ` +
            'ORDER BY m.fecha_aplicado DESC, m.id DESC',
            movAplParams
        ));

        // 4. Cheques APLICADOS (Cobrados) — excluyendo anulados, no emitidos y reservados
        const chkAplParams = [cuentaId, dbDesde, dbHasta];
        let chkFloorSql = '';
        if (fechaSaldoInicial) {
            chkFloorSql = ' AND ch.fecha >= ?';
            chkAplParams.push(fechaSaldoInicial);
        }
        chkAplParams.push(dbHasta);
        const [chequesAplicadosRows] = await withRetry(() => db.query(
            'SELECT ch.id, "CK" as origen_tipo, NULL as tipo_remesa_id, "CH" as tipo_doc, "CHEQUE" as tipo_remesa_descripcion, ' +
            'ch.fecha, ch.fecha_aplicado, ch.cheque as documento, ch.concepto, ch.a_nombre as beneficiario, ' +
            'ch.valor as monto, ch.valor as cargo, 0 as abono, ch.num_partida, "" as cod_cta, ch.es_contabilizado, ch.version ' +
            'FROM cheques ch ' +
            'WHERE ch.cuenta_bancaria_id = ? ' +
            'AND ch.deleted_at IS NULL ' +
            'AND ch.fecha_aplicado IS NOT NULL ' +
            'AND ch.cheque_anulado = FALSE AND ch.fue_noemitido = FALSE AND ch.es_reservado = FALSE ' +
            `AND ch.fecha_aplicado BETWEEN ? AND ?${chkFloorSql} AND ch.fecha <= ? ` +
            'ORDER BY ch.fecha_aplicado DESC, ch.id DESC',
            chkAplParams
        ));

        // 5. Movimientos bancarios PENDIENTES (Sin fecha aplicado o posterior al rango)
        const movPendParams = [cuentaId, dbHasta, dbHasta];
        if (fechaSaldoInicial) movPendParams.push(fechaSaldoInicial);
        const [movimientosPendientesRows] = await withRetry(() => db.query(
            'SELECT m.id, "MOV" as origen_tipo, m.tipo_remesa_id, tr.codigo as tipo_doc, tr.descripcion as tipo_remesa_descripcion, ' +
            'm.fecha, m.fecha_aplicado, m.documento, m.concepto, "" as beneficiario, ' +
            'm.monto, m.cargo, m.abono, m.num_partida, m.cod_cta, m.es_contabilizado, m.version, m.comprobante_url, m.transfer_group_id ' +
            'FROM movimientos_bancarios m ' +
            'LEFT JOIN tipos_remesas tr ON m.tipo_remesa_id = tr.id ' +
            'WHERE m.cuenta_bancaria_id = ? ' +
            'AND m.deleted_at IS NULL ' +
            'AND (m.fecha_aplicado IS NULL OR m.fecha_aplicado > ?) ' +
            `AND m.fecha <= ?${movFloorSql} ` +
            'ORDER BY m.fecha DESC, m.id DESC',
            movPendParams
        ));

        // 6. Cheques PENDIENTES (En tránsito / No cobrados)
        const chkPendParams = [cuentaId, dbHasta, dbHasta];
        if (fechaSaldoInicial) chkPendParams.push(fechaSaldoInicial);
        const [chequesPendientesRows] = await withRetry(() => db.query(
            'SELECT ch.id, "CK" as origen_tipo, NULL as tipo_remesa_id, "CH" as tipo_doc, "CHEQUE" as tipo_remesa_descripcion, ' +
            'ch.fecha, ch.fecha_aplicado, ch.cheque as documento, ch.concepto, ch.a_nombre as beneficiario, ' +
            'ch.valor as monto, ch.valor as cargo, 0 as abono, ch.num_partida, "" as cod_cta, ch.es_contabilizado, ch.version ' +
            'FROM cheques ch ' +
            'WHERE ch.cuenta_bancaria_id = ? ' +
            'AND ch.deleted_at IS NULL ' +
            'AND (ch.fecha_aplicado IS NULL OR ch.fecha_aplicado > ?) ' +
            `AND ch.fecha <= ?${chkFloorSql} ` +
            'AND ch.cheque_anulado = FALSE AND ch.fue_noemitido = FALSE AND ch.es_reservado = FALSE ' +
            'ORDER BY ch.fecha DESC, ch.id DESC',
            chkPendParams
        ));

        // 6.1 R5.3 Comprobantes firmados para movimientos bancarios
        const allMovIds = [...new Set(
            [...(movimientosAplicadosRows || []), ...(movimientosPendientesRows || [])]
                .map(r => Number(r.id))
                .filter(id => Number.isInteger(id) && id > 0)
        )];
        const movComprobantesMap = new Map();
        if (allMovIds.length > 0) {
            try {
                const [compRows] = await withRetry(() => db.query(
                    `SELECT id, movimiento_id, nombre_original, archivo_url, mime_type, tamano_bytes, ancho, alto, nota, ocr_json, uploaded_by, uploaded_by_name, created_at
                     FROM movimientos_bancarios_comprobantes
                     WHERE movimiento_id IN (${allMovIds.map(() => '?').join(',')})
                     ORDER BY created_at DESC, id DESC`,
                    allMovIds
                ));
                for (const row of (compRows || [])) {
                    const mid = Number(row.movimiento_id);
                    if (!movComprobantesMap.has(mid)) movComprobantesMap.set(mid, []);
                    movComprobantesMap.get(mid).push(formatSignedMovComprobante(row));
                }
            } catch (errMovComp) {
                if (!isNoSuchTableError(errMovComp)) throw errMovComp;
            }
        }

        const attachMovementReceipts = (r) => {
            if (r.origen_tipo !== 'MOV') {
                return {
                    comprobante_url: null,
                    signed_url: null,
                    comprobante_signed_url: null,
                    comprobantes_count: 0,
                    comprobantes: []
                };
            }
            const existing = (movComprobantesMap.get(Number(r.id)) || []).slice();
            if (existing.length === 0 && r.comprobante_url) {
                const rawUrl = String(r.comprobante_url).split('?')[0];
                const signed = rawUrl ? signUploadUrl(rawUrl) : null;
                if (rawUrl) {
                    existing.push({
                        id: null,
                        movimiento_id: Number(r.id),
                        nombre_original: path.basename(rawUrl),
                        archivo_url: rawUrl,
                        signed_url: signed,
                        mime_type: null,
                        tamano_bytes: 0,
                        nota: null,
                        ocr_json: null,
                        created_at: null
                    });
                }
            }
            const rawPrimary = r.comprobante_url ? String(r.comprobante_url).split('?')[0] : null;
            const primarySigned = existing[0]?.signed_url || (rawPrimary ? signUploadUrl(rawPrimary) : null);
            return {
                comprobante_url: primarySigned,
                signed_url: primarySigned,
                comprobante_signed_url: primarySigned,
                comprobantes_count: existing.length,
                comprobantes: existing
            };
        };

        // 6.2 R4.2 Cruces agrupados activos para la cuenta
        let crucesActivos = [];
        const activeCruceByEntityKey = new Map();
        try {
            const [cruceRows] = await withRetry(() => db.query(
                `SELECT * FROM conciliacion_cruces
                 WHERE cuenta_bancaria_id = ? AND estado = 'ACTIVO'
                 ORDER BY fecha_aplicado DESC, id DESC`,
                [cuentaId]
            ));
            const filteredCruces = (cruceRows || []).filter(
                (c) => Number(c.cuenta_bancaria_id) === cuentaId && String(c.estado || '').toUpperCase() === 'ACTIVO'
            );
            if (filteredCruces.length > 0) {
                const cruceIds = filteredCruces.map((c) => Number(c.id));
                const [itemRows] = await withRetry(() => db.query(
                    `SELECT * FROM conciliacion_cruce_items
                     WHERE cruce_id IN (${cruceIds.map(() => '?').join(',')})
                     ORDER BY id ASC`,
                    cruceIds
                ));
                const itemsByCruce = new Map();
                for (const it of (itemRows || [])) {
                    const cid = Number(it.cruce_id);
                    if (!cruceIds.includes(cid)) continue;
                    if (!itemsByCruce.has(cid)) itemsByCruce.set(cid, []);
                    itemsByCruce.get(cid).push(it);
                }
                crucesActivos = filteredCruces.map((c) => {
                    const items = itemsByCruce.get(Number(c.id)) || [];
                    for (const it of items) {
                        if ((it.origen_tipo === 'MOV' || it.origen_tipo === 'CK') && it.entidad_id) {
                            activeCruceByEntityKey.set(`${it.origen_tipo}_${it.entidad_id}`, {
                                cruce_id: Number(c.id),
                                tipo_cruce: c.tipo_cruce
                            });
                        }
                    }
                    return {
                        ...c,
                        monto_total: Number(c.monto_total || 0),
                        fecha_aplicado_ymd: parseStrictDBDate(c.fecha_aplicado),
                        fecha_aplicado_display: toDisplayDate(c.fecha_aplicado),
                        items
                    };
                });
            }
        } catch (errCruces) {
            if (!isNoSuchTableError(errCruces)) throw errCruces;
        }

        const allTransferGroupIds = [...new Set(
            [...(movimientosAplicadosRows || []), ...(movimientosPendientesRows || [])]
                .map(r => String(r.transfer_group_id || '').trim())
                .filter(Boolean)
        )];
        const transferCounterpartsMap = await loadTransferCounterpartsByGroups(db, allTransferGroupIds, cuentaId);
        const buildTransferRowMeta = (r) => {
            if (r.origen_tipo !== 'MOV' || !r.transfer_group_id) {
                return {
                    transfer_group_id: null,
                    es_transferencia_interna: false,
                    transfer_contraparte: null
                };
            }
            const gid = String(r.transfer_group_id).trim();
            const cp = transferCounterpartsMap.get(gid) || null;
            const isInterbank = Boolean(
                cp && (
                    (cp.banco_id && cuenta.banco_id && Number(cp.banco_id) !== Number(cuenta.banco_id)) ||
                    (!cp.banco_id && cp.banco_nombre && cuenta.banco_nombre &&
                        String(cp.banco_nombre).trim().toUpperCase() !== String(cuenta.banco_nombre).trim().toUpperCase())
                )
            );
            return {
                transfer_group_id: gid,
                es_transferencia_interna: true,
                transfer_contraparte: cp ? {
                    ...cp,
                    intercompany: Boolean(cp.empresa_id && cuenta.empresa_id && Number(cp.empresa_id) !== Number(cuenta.empresa_id)),
                    interbank: isInterbank
                } : null
            };
        };

        const movimientosConciliados = [...movimientosAplicadosRows, ...chequesAplicadosRows]
            .sort((a, b) => new Date(b.fecha_aplicado) - new Date(a.fecha_aplicado) || b.id - a.id)
            .map(r => {
                const key = `${r.origen_tipo}_${r.id}`;
                const cruceMeta = activeCruceByEntityKey.get(key) || null;
                const resolvedTipo = r.tipo_doc || (r.origen_tipo === 'CK' ? 'CH' : (Number(r.abono) > 0 ? 'RM' : 'NC'));
                const efectivoMonto = r.origen_tipo === 'MOV'
                    ? (Math.max(Number(r.cargo || 0), Number(r.abono || 0)) || Number(r.monto || 0))
                    : Number(r.monto || r.cargo || r.abono || 0);
                return {
                    ...r,
                    ...attachMovementReceipts(r),
                    ...buildTransferRowMeta(r),
                    key,
                    tipo: resolvedTipo,
                    tipo_remesa_id: r.tipo_remesa_id ? Number(r.tipo_remesa_id) : null,
                    tipo_remesa_descripcion: resolveTipoRemesaDescripcion(resolvedTipo, r.tipo_remesa_descripcion, r.origen_tipo),
                    fecha_ymd: parseStrictDBDate(r.fecha),
                    fecha_aplicado_ymd: parseStrictDBDate(r.fecha_aplicado),
                    fecha_display: toDisplayDate(r.fecha),
                    fecha_aplicado_display: toDisplayDate(r.fecha_aplicado),
                    monto_display: efectivoMonto,
                    es_contabilizado: Boolean(r.es_contabilizado),
                    cruce_id: cruceMeta ? cruceMeta.cruce_id : null,
                    cruce_tipo: cruceMeta ? cruceMeta.tipo_cruce : null
                };
            });

        // 6.3 R3.3 Antigüedad de cheques en circulación (Aging)
        const agingRefDate = hasta ? dbHasta : getElSalvadorTodayYMD();
        const chequesPendingForAging = (chequesPendientesRows || []).filter(
            (ch) => !ch.fecha_aplicado || parseStrictDBDate(ch.fecha_aplicado) > dbHasta
        );
        const agingSummary = summarizeChecksAging(chequesPendingForAging, agingRefDate);

        const pendientes = [...movimientosPendientesRows, ...chequesPendientesRows]
            .sort((a, b) => new Date(b.fecha) - new Date(a.fecha) || b.id - a.id)
            .map(r => {
                const resolvedTipo = r.tipo_doc || (r.origen_tipo === 'CK' ? 'CH' : (Number(r.abono) > 0 ? 'RM' : 'NC'));
                const efectivoMonto = r.origen_tipo === 'MOV'
                    ? (Math.max(Number(r.cargo || 0), Number(r.abono || 0)) || Number(r.monto || 0))
                    : Number(r.monto || r.cargo || r.abono || 0);
                return {
                    ...r,
                    ...attachMovementReceipts(r),
                    ...buildTransferRowMeta(r),
                    ...(r.origen_tipo === 'CK' ? classifyCheckAging(r.fecha, agingRefDate) : {}),
                    key: `${r.origen_tipo}_${r.id}`,
                    tipo: resolvedTipo,
                    tipo_remesa_id: r.tipo_remesa_id ? Number(r.tipo_remesa_id) : null,
                    tipo_remesa_descripcion: resolveTipoRemesaDescripcion(resolvedTipo, r.tipo_remesa_descripcion, r.origen_tipo),
                    fecha_ymd: parseStrictDBDate(r.fecha),
                    fecha_aplicado_ymd: parseStrictDBDate(r.fecha_aplicado),
                    fecha_display: toDisplayDate(r.fecha),
                    fecha_aplicado_display: toDisplayDate(r.fecha_aplicado),
                    monto_display: efectivoMonto,
                    es_contabilizado: Boolean(r.es_contabilizado)
                };
            });

        // 7. Cálculo oficial de Saldos (Chequera + Tránsitos + Saldo Conciliado en Libros)
        const summary = await withRetry(() => computeAccountReconciliationSummary(db, cuentaId, dbHasta));

        const saldoBanco = ultimaValidacion ? Number(ultimaValidacion.monto_banco) : summary.saldo_conciliado_libros;
        const diferencia = round2(saldoBanco - summary.saldo_conciliado_libros);
        const diferenciaVsChequera = round2(saldoBanco - summary.saldo_chequera);

        // 7.1 Estado de períodos cerrados y solicitudes de reapertura pendientes
        let periodoCerradoHasta = null;
        let periodosRecientes = [];
        let solicitudesPendientes = [];
        try {
            const [perRows] = await withRetry(() => db.query(
                `SELECT id, cuenta_bancaria_id, fecha_corte, estado, saldo_banco, saldo_chequera,
                        saldo_conciliado_libros, abonos_en_transito, cargos_cheques_en_transito,
                        diferencia, cerrado_por_nombre, cerrado_at, reabierto_por_nombre, reabierto_at, motivo_reapertura
                 FROM conciliacion_periodos
                 WHERE cuenta_bancaria_id = ?
                 ORDER BY fecha_corte DESC
                 LIMIT 24`,
                [cuentaId]
            ));
            periodosRecientes = (perRows || []).map(p => ({
                ...p,
                fecha_corte_ymd: parseStrictDBDate(p.fecha_corte),
                fecha_corte_display: toDisplayDate(p.fecha_corte)
            }));
            const closedLatest = periodosRecientes.find(p => p.estado === 'CERRADO');
            periodoCerradoHasta = closedLatest ? closedLatest.fecha_corte_ymd : null;

            const [reqRows] = await withRetry(() => db.query(
                `SELECT s.*, p.estado AS periodo_estado
                 FROM conciliacion_reapertura_solicitudes s
                 LEFT JOIN conciliacion_periodos p ON s.periodo_id = p.id
                 WHERE s.cuenta_bancaria_id = ? AND s.estado = 'PENDIENTE'
                 ORDER BY s.solicitado_at DESC`,
                [cuentaId]
            ));
            solicitudesPendientes = (reqRows || []).map(s => ({
                ...s,
                fecha_corte_ymd: parseStrictDBDate(s.fecha_corte),
                fecha_corte_display: toDisplayDate(s.fecha_corte)
            }));
        } catch (_errPer) {
            periodoCerradoHasta = null;
            periodosRecientes = [];
            solicitudesPendientes = [];
        }

        // 8. Sugerencias desde Control de Pagos
        let sugerenciasControlPagos = [];
        try {
            const [abRows] = await withRetry(() => db.query(
                `SELECT a.id, a.vencimiento_id, a.recordatorio_id, a.ubicacion, a.descripcion_ref,
                        a.tipo_operacion, a.metodo_pago, a.cuenta_bancaria_id, a.cuenta_label,
                        a.beneficiario, a.referencia_doc, a.fecha_pago, a.monto, a.notas, a.estado_conciliacion,
                        a.created_by
                 FROM recordatorios_pagos_abonos a
                 WHERE a.cuenta_bancaria_id = ?
                   AND a.estado_conciliacion = 'PENDIENTE'
                   AND a.fecha_pago <= ?
                 ORDER BY a.fecha_pago DESC, a.id DESC
                 LIMIT 100`,
                [cuentaId, dbHasta]
            ));

            const venIds = [...new Set(
                (abRows || [])
                    .map(ab => Number(ab.vencimiento_id))
                    .filter(id => Number.isInteger(id) && id > 0)
            )];
            let pagoCompRows = [];
            if (venIds.length > 0) {
                try {
                    const [cRows] = await withRetry(() => db.query(
                        `SELECT id, vencimiento_id, abono_id, nombre_original, archivo_url, mime_type, tamano_bytes, ancho, alto, nota, uploaded_by, created_at
                         FROM recordatorios_pagos_comprobantes
                         WHERE vencimiento_id IN (${venIds.map(() => '?').join(',')})
                         ORDER BY created_at DESC, id DESC`,
                        venIds
                    ));
                    pagoCompRows = cRows || [];
                } catch (errPagoComp) {
                    if (!isNoSuchTableError(errPagoComp)) throw errPagoComp;
                }
            }

            const allCandidates = [...pendientes, ...movimientosConciliados];
            sugerenciasControlPagos = (abRows || []).map(ab => {
                const abMonto = Number(ab.monto || 0);
                const abYmd = formatDateYMD(ab.fecha_pago);
                const abTime = abYmd ? new Date(abYmd + 'T12:00:00Z').getTime() : 0;
                const abRef = String(ab.referencia_doc || '').trim().toLowerCase();

                const suggestedMatch = allCandidates.find(m => {
                    const mMonto = Number(m.monto_display || m.monto || 0);
                    if (Math.abs(mMonto - abMonto) > 0.05) return false;
                    if (abRef && String(m.documento || '').toLowerCase().includes(abRef)) return true;
                    const mYmd = formatDateYMD(m.fecha);
                    const mDate = mYmd ? new Date(mYmd + 'T12:00:00Z').getTime() : 0;
                    return Math.abs(mDate - abTime) <= 7 * 24 * 3600 * 1000;
                }) || null;

                const matchedComps = pagoCompRows
                    .filter(c =>
                        Number(c.vencimiento_id) === Number(ab.vencimiento_id) &&
                        (c.abono_id === null || c.abono_id === undefined || Number(c.abono_id) === Number(ab.id))
                    )
                    .map(c => {
                        const rawUrl = c.archivo_url ? String(c.archivo_url).split('?')[0] : null;
                        return {
                            ...c,
                            archivo_url: rawUrl,
                            signed_url: rawUrl ? signUploadUrl(rawUrl) : null
                        };
                    });

                if (matchedComps.length === 0 && ab.comprobante_url) {
                    const rawFallback = String(ab.comprobante_url).split('?')[0];
                    if (rawFallback) {
                        matchedComps.push({
                            id: null,
                            vencimiento_id: Number(ab.vencimiento_id),
                            abono_id: Number(ab.id),
                            nombre_original: path.basename(rawFallback),
                            archivo_url: rawFallback,
                            signed_url: signUploadUrl(rawFallback),
                            mime_type: null,
                            tamano_bytes: 0,
                            nota: null,
                            created_at: null
                        });
                    }
                }

                const primarySigned = matchedComps[0]?.signed_url || null;
                const finalCount = matchedComps.length > 0 ? matchedComps.length : Number(ab.comprobantes_count || 0);

                return {
                    ...ab,
                    monto: abMonto,
                    fecha_pago_display: toDisplayDate(ab.fecha_pago),
                    comprobante_url: primarySigned,
                    signed_url: primarySigned,
                    comprobantes_count: finalCount,
                    comprobantes: matchedComps,
                    suggested_match: suggestedMatch ? {
                        id: suggestedMatch.id,
                        origen_tipo: suggestedMatch.origen_tipo,
                        documento: suggestedMatch.documento,
                        concepto: suggestedMatch.concepto,
                        fecha_display: suggestedMatch.fecha_display,
                        monto_display: suggestedMatch.monto_display,
                        ya_conciliado: Boolean(suggestedMatch.fecha_aplicado)
                    } : null
                };
            });
        } catch (_errSug) {
            sugerenciasControlPagos = [];
        }

        // 9. Identificación de Transferencias Internas (Vinculadas + Sugerencias de Espejos)
        let sugerenciasEspejo = [];
        try {
            const unlinkedLocalMovs = [...movimientosConciliados, ...pendientes]
                .filter(r => r.origen_tipo === 'MOV' && !r.transfer_group_id);
            if (unlinkedLocalMovs.length > 0) {
                const dateWindowMin = unlinkedLocalMovs.reduce((minD, m) => (!minD || (m.fecha_ymd && m.fecha_ymd < minD) ? m.fecha_ymd : minD), null) || dbDesde;
                const dateWindowMax = unlinkedLocalMovs.reduce((maxD, m) => (!maxD || (m.fecha_ymd && m.fecha_ymd > maxD) ? m.fecha_ymd : maxD), null) || dbHasta;
                const [otherUnlinkedRows] = await withRetry(() => db.query(
                    `SELECT mb.id, mb.empresa_id, mb.cuenta_bancaria_id, mb.fecha, mb.fecha_aplicado,
                            mb.documento, mb.concepto, mb.monto, mb.cargo, mb.abono, mb.transfer_group_id,
                            cb.numero AS numero_cuenta, cb.nombre AS cuenta_nombre,
                            b.descripcion AS banco_nombre, e.codigo AS empresa_codigo, e.nombre AS empresa_nombre
                     FROM movimientos_bancarios mb
                     LEFT JOIN cuentas_bancarias cb ON mb.cuenta_bancaria_id = cb.id
                     LEFT JOIN bancos b ON cb.banco_id = b.id
                     LEFT JOIN empresas e ON mb.empresa_id = e.id
                     WHERE mb.transfer_group_id IS NULL
                       AND mb.deleted_at IS NULL
                       AND mb.cuenta_bancaria_id != ?
                       AND mb.fecha BETWEEN DATE_SUB(?, INTERVAL 5 DAY) AND DATE_ADD(?, INTERVAL 5 DAY)
                     ORDER BY mb.fecha DESC, mb.id DESC
                     LIMIT 300`,
                    [cuentaId, dateWindowMin, dateWindowMax]
                ));
                let otrasCuentasCatalog = [];
                try {
                    const [accRows] = await withRetry(() => db.query(
                        'SELECT id, numero FROM cuentas_bancarias WHERE activa = 1 AND id != ?',
                        [cuentaId]
                    ));
                    otrasCuentasCatalog = accRows || [];
                } catch (_) {
                    otrasCuentasCatalog = [];
                }
                sugerenciasEspejo = findMirrorTransferSuggestions({
                    cuentaId,
                    cuentaEmpresaId: cuenta.empresa_id,
                    cuentaNumero: cuenta.numero,
                    localMovs: unlinkedLocalMovs,
                    otherMovs: otherUnlinkedRows || [],
                    otrasCuentasInternas: otrasCuentasCatalog
                });
            }
        } catch (_) {
            sugerenciasEspejo = [];
        }

        const vinculadasInternas = [...movimientosConciliados, ...pendientes]
            .filter(r => r.es_transferencia_interna)
            .map(r => {
                const localConc = Boolean(r.fecha_aplicado);
                const cpConc = Boolean(r.transfer_contraparte?.conciliado);
                let estadoSimetria = 'AMBAS_PENDIENTES';
                if (localConc && cpConc) estadoSimetria = 'AMBAS_CONCILIADAS';
                else if (localConc && !cpConc) estadoSimetria = 'FALTA_CONTRAPARTE';
                else if (!localConc && cpConc) estadoSimetria = 'FALTA_ACTUAL';
                return {
                    id: Number(r.id),
                    origen_tipo: 'MOV',
                    transfer_group_id: r.transfer_group_id,
                    fecha_ymd: r.fecha_ymd,
                    fecha_display: r.fecha_display,
                    fecha_aplicado_ymd: r.fecha_aplicado_ymd,
                    fecha_aplicado_display: r.fecha_aplicado_display,
                    conciliado: localConc,
                    es_contabilizado: Boolean(r.es_contabilizado),
                    documento: r.documento || '',
                    concepto: r.concepto || '',
                    direccion: Number(r.cargo || 0) > 0 ? 'CARGO' : 'ABONO',
                    monto: Number(r.monto_display || r.monto || 0),
                    transfer_contraparte: r.transfer_contraparte || null,
                    simetrica: localConc && cpConc,
                    estado_simetria: estadoSimetria,
                    signed_url: r.signed_url || r.comprobante_url || null,
                    comprobantes_count: r.comprobantes_count || 0
                };
            });

        const pendientesConContraparteAplicada = vinculadasInternas.filter(v => v.estado_simetria === 'FALTA_ACTUAL');
        const transferenciasInternas = {
            vinculadas: vinculadasInternas,
            sugerencias_espejo: sugerenciasEspejo,
            total_vinculadas: vinculadasInternas.length,
            total_asimetricas: vinculadasInternas.filter(v => v.estado_simetria === 'FALTA_ACTUAL' || v.estado_simetria === 'FALTA_CONTRAPARTE').length,
            total_sugerencias_espejo: sugerenciasEspejo.length,
            total_pendientes_con_contraparte_aplicada: pendientesConContraparteAplicada.length,
            monto_pendientes_con_contraparte_aplicada: round2(
                pendientesConContraparteAplicada.reduce((acc, v) => acc + Number(v.monto || 0), 0)
            )
        };

        const todayYmd = getElSalvadorTodayYMD();
        const corteFuturo = Boolean(hasta && dbHasta > todayYmd);
        const posfechadosPendientes = corteFuturo
            ? pendientes.filter((p) => p.fecha_ymd && p.fecha_ymd > todayYmd)
            : [];
        const posfechadosCheques = posfechadosPendientes.filter((p) => p.origen_tipo === 'CK');
        const posfechadosMovs = posfechadosPendientes.filter((p) => p.origen_tipo === 'MOV');
        const posfechadosMovAbono = round2(posfechadosMovs.reduce((acc, m) => acc + Number(m.abono || 0), 0));
        const posfechadosMovCargo = round2(posfechadosMovs.reduce((acc, m) => acc + Number(m.cargo || 0), 0));
        const posfechadosChqMonto = round2(posfechadosCheques.reduce((acc, c) => acc + Number(c.monto_display || c.monto || 0), 0));
        const posfechadosResumen = {
            corte_futuro: corteFuturo,
            fecha_hoy: todayYmd,
            fecha_hasta: dbHasta,
            total_count: posfechadosPendientes.length,
            cheques_count: posfechadosCheques.length,
            cheques_monto: posfechadosChqMonto,
            movimientos_count: posfechadosMovs.length,
            movimientos_monto: round2(posfechadosMovs.reduce((acc, m) => acc + Number(m.monto_display || m.monto || 0), 0)),
            movimientos_abono_monto: posfechadosMovAbono,
            movimientos_cargo_monto: posfechadosMovCargo,
            impacto_neto_chequera: round2(posfechadosMovAbono - posfechadosMovCargo - posfechadosChqMonto),
            total_monto: round2(posfechadosPendientes.reduce((acc, p) => acc + Number(p.monto_display || p.monto || 0), 0))
        };

        res.json({
            cuenta,
            movimientos_conciliados: movimientosConciliados,
            pendientes,
            sugerencias_control_pagos: sugerenciasControlPagos,
            periodos_recientes: periodosRecientes,
            solicitudes_reapertura_pendientes: solicitudesPendientes,
            aging_resumen: agingSummary,
            aging_cheques: agingSummary,
            cruces_activos: crucesActivos,
            transferencias_internas: transferenciasInternas,
            resumen: {
                saldo_banco: saldoBanco,
                saldo_chequera: summary.saldo_chequera,
                saldo_conciliado_libros: summary.saldo_conciliado_libros,
                abonos_en_transito: summary.abonos_en_transito,
                cargos_en_transito: summary.cargos_en_transito,
                cheques_en_transito: summary.cheques_en_transito,
                cargos_cheques_en_transito: summary.cargos_cheques_en_transito,
                saldo_inicial: summary.saldo_inicial,
                fecha_saldo_inicial: summary.fecha_saldo_inicial,
                cheques_reservados_count: summary.cheques_reservados_count,
                cheques_reservados_monto: summary.cheques_reservados_monto,
                diferencia,
                diferencia_vs_chequera: diferenciaVsChequera,
                periodo_cerrado_hasta: periodoCerradoHasta,
                posfechados_resumen: posfechadosResumen,
                aging_resumen: agingSummary,
                ultima_validacion: ultimaValidacion ? {
                    id: ultimaValidacion.id,
                    fecha_validacion: ultimaValidacion.fecha_validacion,
                    fecha_corte: parseStrictDBDate(ultimaValidacion.fecha_corte),
                    monto_banco: Number(ultimaValidacion.monto_banco),
                    saldo_chequera: Number(ultimaValidacion.saldo_chequera),
                    saldo_conciliado_libros: Number(ultimaValidacion.saldo_conciliado_libros || ultimaValidacion.saldo_chequera || 0),
                    diferencia: Number(ultimaValidacion.diferencia),
                    notas: ultimaValidacion.notas
                } : null
            }
        });
    } catch (error) {
        sendSafeError(res, error, 'Error al consultar conciliación');
    }
});

// ── 3. Aplicar o Desconciliar Masivamente ────────────────────────────────────
router.post('/aplicar', authenticateToken, requirePermission(conciliacionManagePerms), async (req, res) => {
    const { items, fecha_aplicado, accion, cuenta_bancaria_id } = req.body || {};
    if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ message: 'Debe seleccionar al menos un documento.' });
    }
    if (items.length > 500) {
        return res.status(400).json({ message: 'Máximo 500 documentos por lote de conciliación.' });
    }

    const esConciliar = accion !== 'DESCONCILIAR';
    const defaultDbFecha = esConciliar ? parseStrictDBDate(fecha_aplicado || getElSalvadorTodayYMD()) : null;
    if (esConciliar && !defaultDbFecha) {
        return res.status(400).json({ message: 'La fecha de aplicación enviada no es válida (use YYYY-MM-DD).' });
    }

    const expectedCuentaId = cuenta_bancaria_id ? parseInt(cuenta_bancaria_id, 10) : null;
    const normalizedItems = [];
    const seenItemKeys = new Set();
    for (const raw of items) {
        const id = parseInt(raw?.id, 10);
        const tipo = String(raw?.origen_tipo || raw?.tipo || '').toUpperCase();
        if (!Number.isInteger(id) || id <= 0 || (tipo !== 'MOV' && tipo !== 'CK')) {
            return res.status(400).json({ message: 'Uno o más documentos seleccionados tienen identificador o tipo inválido.' });
        }
        const itemKey = `${tipo}_${id}`;
        if (seenItemKeys.has(itemKey)) {
            return res.status(400).json({ message: `El documento ${tipo} #${id} está repetido en el lote. Cada documento solo puede procesarse una vez (1-a-1).` });
        }
        seenItemKeys.add(itemKey);
        let itemFecha = defaultDbFecha;
        if (esConciliar && raw?.fecha_aplicado) {
            itemFecha = parseStrictDBDate(raw.fecha_aplicado);
            if (!itemFecha) {
                return res.status(400).json({ message: `Fecha de aplicación inválida para documento #${id}.` });
            }
        }
        normalizedItems.push({ id, tipo, fecha_aplicado: itemFecha });
    }

    const idempotencyKey = getIdempotencyKey(req);

    try {
        const txResult = await dbModule.withTransaction(async (conn) => {
            if (idempotencyKey) {
                const idem = await beginIdempotentRequest(conn, {
                    key: idempotencyKey,
                    scope: 'conciliacion_aplicar',
                    userId: req.user?.id,
                    payload: { items: normalizedItems, accion: esConciliar ? 'CONCILIAR' : 'DESCONCILIAR' }
                });
                if (idem.replayed) return { replayed: true, statusCode: idem.statusCode, body: idem.responseBody };
                if (idem.conflict) return { conflict: true };
            }

            const abortTx = async (errorStatus, errorBody) => {
                await cleanupPendingIdempotency(conn, idempotencyKey, 'conciliacion_aplicar');
                return { errorStatus, errorBody };
            };

            const movItems = normalizedItems.filter(i => i.tipo === 'MOV');
            const chkItems = normalizedItems.filter(i => i.tipo === 'CK');
            const movIds = [...new Set(movItems.map(i => i.id))];
            const chkIds = [...new Set(chkItems.map(i => i.id))];

            const foundAccounts = new Set();
            const datesToVerifyByAccount = new Map();
            const addDateCheck = (ctaId, d) => {
                if (!d) return;
                if (!datesToVerifyByAccount.has(ctaId)) datesToVerifyByAccount.set(ctaId, []);
                datesToVerifyByAccount.get(ctaId).push(d);
            };

            let movRows = [];
            if (movIds.length > 0) {
                const [rows] = await conn.query(
                    `SELECT id, cuenta_bancaria_id, fecha, fecha_aplicado, documento, concepto, monto, cargo, abono, deleted_at
                     FROM movimientos_bancarios WHERE id IN (${movIds.map(() => '?').join(',')}) FOR UPDATE`,
                    movIds
                );
                movRows = rows || [];
                if (movRows.length !== movIds.length) {
                    return abortTx(404, { message: 'Uno o más movimientos bancarios no existen.' });
                }
                for (const m of movRows) {
                    if (m.deleted_at) {
                        return abortTx(409, { message: `El movimiento #${m.id} fue eliminado y no puede modificarse.` });
                    }
                    foundAccounts.add(Number(m.cuenta_bancaria_id));
                    const targetItem = movItems.find(x => x.id === m.id);
                    addDateCheck(Number(m.cuenta_bancaria_id), m.fecha_aplicado);
                    if (esConciliar) addDateCheck(Number(m.cuenta_bancaria_id), targetItem?.fecha_aplicado);
                }
            }

            let chkRows = [];
            if (chkIds.length > 0) {
                const [rows] = await conn.query(
                    `SELECT id, cuenta_bancaria_id, fecha, fecha_aplicado, cheque, concepto, valor, cheque_anulado, fue_noemitido, es_reservado, deleted_at
                     FROM cheques WHERE id IN (${chkIds.map(() => '?').join(',')}) FOR UPDATE`,
                    chkIds
                );
                chkRows = rows || [];
                if (chkRows.length !== chkIds.length) {
                    return abortTx(404, { message: 'Uno o más cheques no existen.' });
                }
                for (const ch of chkRows) {
                    if (ch.deleted_at) {
                        return abortTx(409, { message: `El cheque #${ch.cheque || ch.id} fue eliminado y no puede modificarse.` });
                    }
                    if (ch.cheque_anulado || ch.fue_noemitido || ch.es_reservado) {
                        return abortTx(409, { message: `El cheque #${ch.cheque || ch.id} está anulado, reservado o no emitido.` });
                    }
                    foundAccounts.add(Number(ch.cuenta_bancaria_id));
                    const targetItem = chkItems.find(x => x.id === ch.id);
                    addDateCheck(Number(ch.cuenta_bancaria_id), ch.fecha_aplicado);
                    if (esConciliar) addDateCheck(Number(ch.cuenta_bancaria_id), targetItem?.fecha_aplicado);
                }
            }

            if (foundAccounts.size > 1) {
                return abortTx(400, { message: 'Todos los documentos del lote deben pertenecer a la misma cuenta bancaria.' });
            }
            const targetCuentaId = [...foundAccounts][0];
            if (expectedCuentaId && targetCuentaId !== expectedCuentaId) {
                return abortTx(403, { message: 'Los documentos no pertenecen a la cuenta bancaria seleccionada.' });
            }

            // Verificar si algún documento pertenece a un cruce agrupado ACTIVO antes de conciliar o desconciliar
            try {
                const [activeCruces] = await conn.query(
                    `SELECT id FROM conciliacion_cruces WHERE cuenta_bancaria_id = ? AND estado = 'ACTIVO'`,
                    [targetCuentaId]
                );
                const validActiveCruces = (activeCruces || []).filter(
                    (c) => Number(c.cuenta_bancaria_id ?? targetCuentaId) === targetCuentaId &&
                        String(c.estado || 'ACTIVO').toUpperCase() === 'ACTIVO'
                );
                const activeCruceIds = validActiveCruces.map((c) => Number(c.id));
                if (activeCruceIds.length > 0) {
                    const [cruceItems] = await conn.query(
                        `SELECT id, cruce_id, origen_tipo, entidad_id FROM conciliacion_cruce_items WHERE cruce_id IN (${activeCruceIds.map(() => '?').join(',')})`,
                        activeCruceIds
                    );
                    const activeCruceIdSet = new Set(activeCruceIds);
                    const movIdSet = new Set(movIds.map(Number));
                    const chkIdSet = new Set(chkIds.map(Number));
                    const conflictingItem = (cruceItems || []).find((ci) =>
                        activeCruceIdSet.has(Number(ci.cruce_id)) &&
                        ((ci.origen_tipo === 'MOV' && movIdSet.has(Number(ci.entidad_id))) ||
                         (ci.origen_tipo === 'CK' && chkIdSet.has(Number(ci.entidad_id))))
                    );
                    if (conflictingItem) {
                        return abortTx(409, {
                            message: `El documento ${conflictingItem.origen_tipo} #${conflictingItem.entidad_id} pertenece al cruce agrupado activo #${conflictingItem.cruce_id}. Debe gestionar o desconciliar el cruce completo.`,
                            cruce_id: Number(conflictingItem.cruce_id)
                        });
                    }
                }
            } catch (errCruceGuard) {
                if (!isNoSuchTableError(errCruceGuard)) throw errCruceGuard;
            }

            if (esConciliar) {
                for (const m of movRows) {
                    if (m.fecha_aplicado) {
                        return abortTx(409, {
                            message: `El movimiento #${m.id} ya se encuentra conciliado (${toDisplayDate(m.fecha_aplicado)}). Desconcilie primero antes de re-aplicar.`
                        });
                    }
                }
                for (const ch of chkRows) {
                    if (ch.fecha_aplicado) {
                        return abortTx(409, {
                            message: `El cheque #${ch.cheque || ch.id} ya se encuentra conciliado (${toDisplayDate(ch.fecha_aplicado)}). Desconcilie primero antes de re-aplicar.`
                        });
                    }
                }
            }

            // Verificar período cerrado
            const lockCheck = await isDateInClosedPeriod(conn, targetCuentaId, datesToVerifyByAccount.get(targetCuentaId) || []);
            if (lockCheck.closed) {
                return abortTx(423, {
                    message: `Período cerrado hasta ${toDisplayDate(lockCheck.lockedDate)}. Solicite reapertura para modificar movimientos en fecha ${toDisplayDate(lockCheck.offendingDate)}.`,
                    locked_until: lockCheck.lockedDate,
                    periodo_id: lockCheck.periodo?.id
                });
            }

            let actualizados = 0;
            if (esConciliar) {
                for (const item of movItems) {
                    const [upd] = await conn.query(
                        'UPDATE movimientos_bancarios SET fecha_aplicado = ?, conciliado_by = ?, conciliado_at = NOW(), version = version + 1 WHERE id = ? AND deleted_at IS NULL',
                        [item.fecha_aplicado, req.user?.id || null, item.id]
                    );
                    actualizados += Number(upd.affectedRows || 0);
                }
                for (const item of chkItems) {
                    const [upd] = await conn.query(
                        'UPDATE cheques SET fecha_aplicado = ?, conciliado_by = ?, conciliado_at = NOW(), version = version + 1 WHERE id = ? AND deleted_at IS NULL',
                        [item.fecha_aplicado, req.user?.id || null, item.id]
                    );
                    actualizados += Number(upd.affectedRows || 0);
                }
            } else {
                if (movIds.length > 0) {
                    const [upd] = await conn.query(
                        `UPDATE movimientos_bancarios SET fecha_aplicado = NULL, conciliado_by = NULL, conciliado_at = NULL, version = version + 1 WHERE id IN (${movIds.map(() => '?').join(',')}) AND deleted_at IS NULL`,
                        movIds
                    );
                    actualizados += Number(upd.affectedRows || 0);
                    // Revertir estado_conciliacion en recordatorios_pagos_abonos vinculados si existen
                    try {
                        await conn.query(
                            `UPDATE recordatorios_pagos_abonos SET estado_conciliacion = 'PENDIENTE', movimiento_bancario_id = NULL WHERE movimiento_bancario_id IN (${movIds.map(() => '?').join(',')}) AND estado_conciliacion = 'CONCILIADO'`,
                            movIds
                        );
                    } catch (_) { /* tabla opcional */ }
                }
                if (chkIds.length > 0) {
                    const [upd] = await conn.query(
                        `UPDATE cheques SET fecha_aplicado = NULL, conciliado_by = NULL, conciliado_at = NULL, version = version + 1 WHERE id IN (${chkIds.map(() => '?').join(',')}) AND deleted_at IS NULL`,
                        chkIds
                    );
                    actualizados += Number(upd.affectedRows || 0);
                    try {
                        await conn.query(
                            `UPDATE recordatorios_pagos_abonos SET estado_conciliacion = 'PENDIENTE', cheque_id = NULL WHERE cheque_id IN (${chkIds.map(() => '?').join(',')}) AND estado_conciliacion = 'CONCILIADO'`,
                            chkIds
                        );
                    } catch (_) { /* tabla opcional */ }
                }
            }

            await recordBankAudit(conn, {
                cuentaBancariaId: targetCuentaId,
                entidad: 'conciliacion_lote',
                entidadId: `${movIds.length}M_${chkIds.length}C`,
                accion: esConciliar ? 'CONCILIAR' : 'DESCONCILIAR',
                user: req.user,
                ipAddress: req.ip,
                before: {
                    movimientos: movRows.map(m => ({ id: m.id, fecha_aplicado: parseStrictDBDate(m.fecha_aplicado), monto: Number(m.monto) })),
                    cheques: chkRows.map(c => ({ id: c.id, fecha_aplicado: parseStrictDBDate(c.fecha_aplicado), valor: Number(c.valor) }))
                },
                after: {
                    fecha_aplicado: defaultDbFecha,
                    items: normalizedItems,
                    actualizados
                }
            });

            const body = {
                message: esConciliar
                    ? `Se conciliaron ${actualizados} documento(s) con fecha ${toDisplayDate(defaultDbFecha)}.`
                    : `Se desconciliaron ${actualizados} documento(s) exitosamente.`,
                actualizados,
                cuenta_bancaria_id: targetCuentaId
            };

            if (idempotencyKey) {
                await saveIdempotentResponse(conn, {
                    key: idempotencyKey,
                    scope: 'conciliacion_aplicar',
                    statusCode: 200,
                    responseBody: body
                });
            }

            return { statusCode: 200, body, targetCuentaId, actualizados };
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

        emitBankUpdate(req.io, 'conciliacion_updated', {
            cuenta_bancaria_id: txResult.targetCuentaId,
            count: txResult.actualizados,
            accion: esConciliar ? 'CONCILIAR' : 'DESCONCILIAR',
            actor_user_id: req.user?.id || null
        });

        res.json(txResult.body);
    } catch (error) {
        sendSafeError(res, error, 'Error al aplicar cambios en conciliación');
    }
});

// ── 4. Parser y Auto-Matcher de Extractos Bancarios (CSV/TSV + Gemini PDF/Img)
router.post('/parse-extracto', express.json({ limit: '20mb' }), authenticateToken, requirePermission(conciliacionManagePerms), async (req, res) => {
    const { cuenta_id, cuenta_bancaria_id, raw_data, banco_formato } = req.body || {};
    const cuentaId = parseInt(cuenta_id || cuenta_bancaria_id, 10);
    if (!Number.isInteger(cuentaId) || cuentaId <= 0 || !raw_data) {
        return res.status(400).json({ message: 'Faltan datos requeridos (cuenta válida y datos de extracto).' });
    }

    try {
        const db = dbModule.getDb();
        let ctx = await loadStatementMatchingContext(db, cuentaId);
        if (!ctx) {
            return res.status(404).json({ message: 'Cuenta bancaria no encontrada.' });
        }

        let parsed = parseAndMatchBankStatement({
            rawData: raw_data,
            bancoFormato: banco_formato || 'AUTO',
            pendientes: ctx.pendientes,
            conciliadosExistentes: ctx.conciliadosExistentes,
            rules: ctx.rules,
            tiposRemesas: ctx.tiposRemesas,
            allTiposRemesas: ctx.allTiposRemesas,
            cuentaId,
            cuentaNumero: ctx.cuenta.numero,
            empresaId: ctx.cuenta.empresa_id,
            bancoCodigo: ctx.cuenta.banco_codigo,
            otrasCuentasInternas: ctx.otrasCuentasInternas,
            movimientosOtrasCuentas: ctx.movimientosOtrasCuentas,
            transferCounterpartsByGroup: ctx.transferCounterpartsByGroup,
            loadWiderContextFn: (widerLookback) => loadStatementMatchingContext(db, cuentaId, { lookbackDays: widerLookback })
        });

        const minYmd = (parsed.transacciones || [])
            .map(t => t.fecha_ymd)
            .filter(Boolean)
            .sort()[0];
        if (minYmd) {
            const diffDays = Math.ceil((Date.now() - new Date(`${minYmd}T12:00:00Z`).getTime()) / 86400000);
            if (diffDays > 175) {
                const widerLookback = Math.min(3650, diffDays + 45);
                ctx = await loadStatementMatchingContext(db, cuentaId, { lookbackDays: widerLookback });
                parsed = parseAndMatchBankStatement({
                    rawData: raw_data,
                    bancoFormato: banco_formato || 'AUTO',
                    pendientes: ctx.pendientes,
                    conciliadosExistentes: ctx.conciliadosExistentes,
                    rules: ctx.rules,
                    tiposRemesas: ctx.tiposRemesas,
                    allTiposRemesas: ctx.allTiposRemesas,
                    cuentaId,
                    cuentaNumero: ctx.cuenta.numero,
                    empresaId: ctx.cuenta.empresa_id,
                    bancoCodigo: ctx.cuenta.banco_codigo,
                    otrasCuentasInternas: ctx.otrasCuentasInternas,
                    movimientosOtrasCuentas: ctx.movimientosOtrasCuentas,
                    transferCounterpartsByGroup: ctx.transferCounterpartsByGroup
                });
            }
        }

        let extractoYaImportado = null;
        try {
            const [impRows] = await withRetry(() => db.query(
                `SELECT id, created_at, total_filas, creados_count, conciliados_count
                 FROM conciliacion_importaciones
                 WHERE cuenta_bancaria_id = ? AND file_hash = ?
                 ORDER BY id DESC LIMIT 1`,
                [cuentaId, parsed.file_hash]
            ));
            if (impRows && impRows.length > 0) {
                extractoYaImportado = impRows[0];
            }
        } catch (_) { /* ignore */ }

        res.json({
            ...parsed,
            extracto_ya_importado: extractoYaImportado
        });
    } catch (error) {
        sendSafeError(res, error, 'Error al parsear extracto bancario');
    }
});

async function handleParseMultimodalStatement(req, res) {
    const {
        cuenta_id,
        cuenta_bancaria_id,
        data_url,
        base64,
        file_base64,
        mime_type,
        mimeType,
        files,
        pages,
        archivos,
        banco_formato,
        archivo_nombre,
        nombre_original
    } = req.body || {};

    const cuentaId = parseInt(cuenta_id || cuenta_bancaria_id, 10);
    if (!Number.isInteger(cuentaId) || cuentaId <= 0) {
        return res.status(400).json({ message: 'Debe especificar una cuenta bancaria válida.' });
    }

    try {
        const db = dbModule.getDb();
        const ctx = await loadStatementMatchingContext(db, cuentaId);
        if (!ctx) {
            return res.status(404).json({ message: 'Cuenta bancaria no encontrada.' });
        }

        const parsed = await extractBankStatementWithGemini({
            files,
            pages,
            archivos,
            data_url,
            base64,
            file_base64,
            mime_type,
            mimeType,
            bancoFormato: banco_formato || 'AUTO',
            pendientes: ctx.pendientes,
            conciliadosExistentes: ctx.conciliadosExistentes,
            rules: ctx.rules,
            tiposRemesas: ctx.tiposRemesas,
            allTiposRemesas: ctx.allTiposRemesas,
            cuentaId,
            cuentaNumero: ctx.cuenta.numero,
            empresaId: ctx.cuenta.empresa_id,
            bancoCodigo: ctx.cuenta.banco_codigo,
            otrasCuentasInternas: ctx.otrasCuentasInternas,
            movimientosOtrasCuentas: ctx.movimientosOtrasCuentas,
            transferCounterpartsByGroup: ctx.transferCounterpartsByGroup,
            loadWiderContextFn: (widerLookback) => loadStatementMatchingContext(db, cuentaId, { lookbackDays: widerLookback })
        });

        let extractoYaImportado = null;
        try {
            const [impRows] = await withRetry(() => db.query(
                `SELECT id, created_at, total_filas, creados_count, conciliados_count
                 FROM conciliacion_importaciones
                 WHERE cuenta_bancaria_id = ? AND file_hash = ?
                 ORDER BY id DESC LIMIT 1`,
                [cuentaId, parsed.file_hash]
            ));
            if (impRows && impRows.length > 0) {
                extractoYaImportado = impRows[0];
            }
        } catch (_) { /* ignore */ }

        res.json({
            ...parsed,
            archivo_nombre: archivo_nombre || nombre_original || null,
            extracto_ya_importado: extractoYaImportado
        });
    } catch (error) {
        if (error && Number(error.statusCode) >= 400 && Number(error.statusCode) < 500) {
            return res.status(Number(error.statusCode)).json({ message: error.message });
        }
        if (error && Number(error.statusCode) === 502) {
            return res.status(502).json({ message: error.message });
        }
        sendSafeError(res, error, 'Error al analizar estado de cuenta con IA');
    }
}

router.post('/parse-extracto-pdf', express.json({ limit: '20mb' }), authenticateToken, requirePermission(conciliacionManagePerms), handleParseMultimodalStatement);
router.post('/importar-pdf', express.json({ limit: '20mb' }), authenticateToken, requirePermission(conciliacionManagePerms), handleParseMultimodalStatement);

// ── 4.1. Crear Movimiento y Conciliar Directamente ─────────────────────────
router.post('/crear-y-aplicar', authenticateToken, requirePermission(conciliacionManagePerms), async (req, res) => {
    const {
        cuenta_bancaria_id,
        fecha,
        fecha_aplicado,
        documento,
        concepto,
        monto,
        tipo,
        tipo_remesa_codigo,
        tipo_remesa_id,
        num_partida,
        cod_cta,
        aplicar_inmediatamente,
        permitir_duplicado = false
    } = req.body || {};

    const cuentaId = parseInt(cuenta_bancaria_id, 10);
    if (!Number.isInteger(cuentaId) || cuentaId <= 0) {
        return res.status(400).json({ message: 'Cuenta bancaria requerida.' });
    }

    const montoNum = parseStrictPositiveAmount(monto);
    if (montoNum === null) {
        return res.status(400).json({ message: 'El monto debe ser un valor numérico mayor a $0.00.' });
    }

    const dbFecha = fecha ? parseStrictDBDate(fecha) : getElSalvadorTodayYMD();
    if (!dbFecha) {
        return res.status(400).json({ message: 'La fecha de emisión no es válida.' });
    }

    const aplicarNow = aplicar_inmediatamente !== false;
    const dbFechaAplicado = aplicarNow ? parseStrictDBDate(fecha_aplicado || dbFecha) : null;
    if (aplicarNow && !dbFechaAplicado) {
        return res.status(400).json({ message: 'La fecha de aplicación no es válida.' });
    }

    const cleanConcepto = String(concepto || '').trim().toUpperCase().slice(0, 255);
    if (!cleanConcepto) {
        return res.status(400).json({ message: 'El concepto es requerido.' });
    }
    const cleanDocumento = String(documento || '').trim().slice(0, 100);
    const idempotencyKey = getIdempotencyKey(req);

    try {
        const txResult = await dbModule.withTransaction(async (conn) => {
            if (idempotencyKey) {
                const idem = await beginIdempotentRequest(conn, {
                    key: idempotencyKey,
                    scope: 'conciliacion_crear_y_aplicar',
                    userId: req.user?.id,
                    payload: { cuentaId, dbFecha, dbFechaAplicado, cleanDocumento, cleanConcepto, montoNum, tipo, tipo_remesa_codigo, tipo_remesa_id }
                });
                if (idem.replayed) return { replayed: true, statusCode: idem.statusCode, body: idem.responseBody };
                if (idem.conflict) return { conflict: true };
            }

            const abortTx = async (errorStatus, errorBody) => {
                await cleanupPendingIdempotency(conn, idempotencyKey, 'conciliacion_crear_y_aplicar');
                return { errorStatus, errorBody };
            };

            const [[cuenta]] = await conn.query(
                'SELECT id, empresa_id, activa FROM cuentas_bancarias WHERE id = ? LIMIT 1',
                [cuentaId]
            );
            if (!cuenta) {
                return abortTx(404, { message: 'Cuenta bancaria no encontrada.' });
            }
            if (!cuenta.activa) {
                return abortTx(409, { message: 'La cuenta bancaria se encuentra inactiva.' });
            }

            let remesaId = null;
            let resolvedRemesaCodigo = tipo_remesa_codigo ? String(tipo_remesa_codigo).trim().toUpperCase() : null;
            const parsedRemesaId = tipo_remesa_id !== undefined && tipo_remesa_id !== null && String(tipo_remesa_id).trim() !== ''
                ? parseInt(tipo_remesa_id, 10)
                : null;
            if (tipo_remesa_id !== undefined && tipo_remesa_id !== null && String(tipo_remesa_id).trim() !== '') {
                if (!Number.isInteger(parsedRemesaId) || parsedRemesaId <= 0) {
                    return abortTx(400, { message: 'El tipo de remesa indicado es inválido.' });
                }
                const [remRows] = await conn.query(
                    'SELECT id, codigo FROM tipos_remesas WHERE id = ? AND empresa_id = ? LIMIT 1',
                    [parsedRemesaId, cuenta.empresa_id]
                );
                if (!remRows || remRows.length === 0) {
                    return abortTx(400, { message: 'El tipo de movimiento indicado no pertenece a la empresa de la cuenta.' });
                }
                remesaId = remRows[0].id;
                resolvedRemesaCodigo = String(remRows[0].codigo || resolvedRemesaCodigo || '').trim().toUpperCase() || null;
            } else if (resolvedRemesaCodigo) {
                const [remRows] = await conn.query(
                    'SELECT id, codigo FROM tipos_remesas WHERE empresa_id = ? AND codigo = ? LIMIT 1',
                    [cuenta.empresa_id, resolvedRemesaCodigo]
                );
                if (remRows && remRows.length > 0) {
                    remesaId = remRows[0].id;
                    resolvedRemesaCodigo = String(remRows[0].codigo || resolvedRemesaCodigo).trim().toUpperCase();
                } else {
                    const [anyRem] = await conn.query(
                        'SELECT id, codigo FROM tipos_remesas WHERE codigo = ? LIMIT 1',
                        [resolvedRemesaCodigo]
                    );
                    if (anyRem && anyRem.length > 0) {
                        remesaId = anyRem[0].id;
                    }
                }
            }

            const requestedTipo = tipo !== undefined && tipo !== null && String(tipo).trim() !== ''
                ? String(tipo).trim().toUpperCase()
                : null;
            if (requestedTipo && requestedTipo !== 'CARGO' && requestedTipo !== 'ABONO') {
                return abortTx(400, { message: 'El tipo de dirección debe ser CARGO o ABONO.' });
            }
            if (resolvedRemesaCodigo && FIXED_CREDIT_REMESA_CODES.has(resolvedRemesaCodigo) && requestedTipo === 'CARGO') {
                return abortTx(400, { message: 'Una Remesa o Nota de Abono debe registrarse como ABONO, no como CARGO.' });
            }
            if (resolvedRemesaCodigo && FIXED_DEBIT_REMESA_CODES.has(resolvedRemesaCodigo) && requestedTipo === 'ABONO') {
                return abortTx(400, { message: 'Una Nota de Cargo o Cheque debe registrarse como CARGO, no como ABONO.' });
            }

            const direction = normalizeMovementDirection({
                tipo: requestedTipo,
                codRemesa: resolvedRemesaCodigo,
                descripcion: cleanConcepto
            });
            const cargo = direction === 'CARGO' ? montoNum : 0;
            const abono = direction === 'ABONO' ? montoNum : 0;
            const fingerprint = computeMovementFingerprint({
                cuentaBancariaId: cuentaId,
                fecha: dbFecha,
                documento: cleanDocumento,
                cargo,
                abono,
                concepto: cleanConcepto
            });

            const lockCheck = await isDateInClosedPeriod(conn, cuentaId, [dbFecha, dbFechaAplicado]);
            if (lockCheck.closed) {
                return abortTx(423, {
                    message: `Período cerrado hasta ${toDisplayDate(lockCheck.lockedDate)}. Solicite reapertura para registrar en fecha ${toDisplayDate(lockCheck.offendingDate)}.`,
                    locked_until: lockCheck.lockedDate,
                    periodo_id: lockCheck.periodo?.id
                });
            }

            if (!permitir_duplicado) {
                const [dupRows] = await conn.query(
                    `SELECT id, fecha, documento, monto, concepto
                     FROM movimientos_bancarios
                     WHERE cuenta_bancaria_id = ? AND deleted_at IS NULL AND fingerprint = ?
                     LIMIT 1 FOR UPDATE`,
                    [cuentaId, fingerprint]
                );
                if (dupRows && dupRows.length > 0) {
                    return abortTx(409, {
                        message: `Ya existe un movimiento idéntico registrado (#${dupRows[0].id} · ${toDisplayDate(dupRows[0].fecha)} · $${Number(dupRows[0].monto).toFixed(2)}).`,
                        duplicate_of: dupRows[0]
                    });
                }
            }

            const [result] = await conn.query(
                `INSERT INTO movimientos_bancarios
                    (empresa_id, cuenta_bancaria_id, fecha, fecha_aplicado, documento, concepto,
                     monto, cargo, abono, tipo_remesa_id, cod_cta, num_partida,
                     created_by, conciliado_by, conciliado_at, fingerprint, version)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
                [
                    cuenta.empresa_id,
                    cuentaId,
                    dbFecha,
                    dbFechaAplicado,
                    cleanDocumento,
                    cleanConcepto,
                    montoNum,
                    cargo,
                    abono,
                    remesaId,
                    cod_cta || null,
                    num_partida || null,
                    req.user?.id || null,
                    dbFechaAplicado ? (req.user?.id || null) : null,
                    dbFechaAplicado ? new Date() : null,
                    fingerprint
                ]
            );

            await recordBankAudit(conn, {
                cuentaBancariaId: cuentaId,
                entidad: 'movimientos_bancarios',
                entidadId: result.insertId,
                accion: 'CREAR_CONCILIACION',
                user: req.user,
                ipAddress: req.ip,
                after: {
                    id: result.insertId,
                    fecha: dbFecha,
                    fecha_aplicado: dbFechaAplicado,
                    documento: cleanDocumento,
                    concepto: cleanConcepto,
                    monto: montoNum,
                    cargo,
                    abono
                }
            });

            const body = {
                message: dbFechaAplicado
                    ? 'Movimiento registrado y conciliado exitosamente'
                    : 'Movimiento registrado como pendiente',
                id: result.insertId,
                fecha_aplicado: dbFechaAplicado
            };

            if (idempotencyKey) {
                await saveIdempotentResponse(conn, {
                    key: idempotencyKey,
                    scope: 'conciliacion_crear_y_aplicar',
                    statusCode: 201,
                    responseBody: body
                });
            }

            return { statusCode: 201, body };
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

        emitBankUpdate(req.io, 'conciliacion_updated', {
            cuenta_bancaria_id: cuentaId,
            id: txResult.body.id,
            accion: 'CREAR',
            actor_user_id: req.user?.id || null
        });
        emitBankUpdate(req.io, 'movimientos_updated', {
            cuenta_bancaria_id: cuentaId,
            id: txResult.body.id
        });

        res.status(201).json(txResult.body);
    } catch (error) {
        sendSafeError(res, error, 'Error al registrar movimiento');
    }
});

// ── 4.2. Crear y Aplicar Movimientos Masivamente (100% Atómico) ──────────────
router.post('/crear-masivo-y-aplicar', express.json({ limit: '20mb' }), authenticateToken, requirePermission(conciliacionManagePerms), async (req, res) => {
    const {
        cuenta_bancaria_id,
        items = [],
        coincidencias_a_aplicar = [],
        fecha_aplicado_general,
        aplicar_inmediatamente = true,
        omitir_duplicados = true,
        file_hash = null,
        archivo_nombre = null,
        banco_formato = 'AUTO',
        saldo_final_extracto = null
    } = req.body || {};

    const cuentaId = parseInt(cuenta_bancaria_id, 10);
    const itemsArr = Array.isArray(items) ? items : [];
    const coincArr = Array.isArray(coincidencias_a_aplicar) ? coincidencias_a_aplicar : [];

    if (!Number.isInteger(cuentaId) || cuentaId <= 0 || (itemsArr.length === 0 && coincArr.length === 0)) {
        return res.status(400).json({ message: 'Debe especificar la cuenta bancaria y al menos un movimiento o coincidencia.' });
    }
    if (itemsArr.length + coincArr.length > 2000) {
        return res.status(400).json({ message: 'El lote supera el límite máximo permitido de 2,000 filas.' });
    }

    const aplicarNow = aplicar_inmediatamente !== false;
    const generalFechaApl = fecha_aplicado_general ? parseStrictDBDate(fecha_aplicado_general) : getElSalvadorTodayYMD();
    if (aplicarNow && fecha_aplicado_general && !generalFechaApl) {
        return res.status(400).json({ message: 'La fecha de aplicación general no es válida.' });
    }

    // Pre-validación estricta de todas las filas antes de tocar la base de datos
    const validationErrors = [];
    const preparedItems = [];
    for (let idx = 0; idx < itemsArr.length; idx++) {
        const item = itemsArr[idx] || {};
        const montoNum = parseStrictPositiveAmount(item.monto);
        if (montoNum === null) {
            validationErrors.push(`Fila #${idx + 1}: monto inválido (${item.monto}).`);
            continue;
        }
        const dbFecha = parseStrictDBDate(item.fecha_ymd || item.fecha);
        if (!dbFecha) {
            validationErrors.push(`Fila #${idx + 1}: fecha inválida (${item.fecha}).`);
            continue;
        }
        const dbFechaApl = aplicarNow
            ? parseStrictDBDate(item.fecha_aplicado || dbFecha || generalFechaApl)
            : null;
        if (aplicarNow && !dbFechaApl) {
            validationErrors.push(`Fila #${idx + 1}: fecha de aplicación inválida.`);
            continue;
        }
        const direction = normalizeMovementDirection({
            tipo: item.tipo,
            codRemesa: item.tipo_remesa_codigo,
            descripcion: item.descripcion || item.concepto
        });
        const cargo = direction === 'CARGO' ? montoNum : 0;
        const abono = direction === 'ABONO' ? montoNum : 0;
        const tipoCodigo = item.tipo_remesa_codigo || (direction === 'CARGO' ? 'NC' : 'RM');
        const rawTipoRemesaId = item.tipo_remesa_id ? parseInt(item.tipo_remesa_id, 10) || null : null;
        const cleanCodCta = item.cod_cta ? String(item.cod_cta).trim().slice(0, 50) : null;
        const cleanNumPartida = item.num_partida ? String(item.num_partida).trim().slice(0, 50) : null;
        const cleanDoc = String(item.documento || '').trim().slice(0, 100);
        const cleanConcepto = String(item.concepto_limpio || item.descripcion || item.concepto || `${tipoCodigo} EXTRACTO`).trim().toUpperCase().slice(0, 255);
        const fingerprint = computeMovementFingerprint({
            cuentaBancariaId: cuentaId,
            fecha: dbFecha,
            documento: cleanDoc,
            cargo,
            abono,
            concepto: cleanConcepto
        });

        preparedItems.push({
            idx,
            dbFecha,
            dbFechaApl,
            cleanDoc,
            cleanConcepto,
            cleanCodCta,
            cleanNumPartida,
            rawTipoRemesaId,
            montoNum,
            cargo,
            abono,
            tipoCodigo,
            fingerprint
        });
    }

    const preparedCoincidencias = [];
    const seenCoincKeys = new Set();
    for (let idx = 0; idx < coincArr.length; idx++) {
        const c = coincArr[idx] || {};
        const id = parseInt(c.id, 10);
        const tipo = String(c.origen_tipo || c.tipo || '').toUpperCase();
        const fApl = parseStrictDBDate(c.fecha_aplicado || generalFechaApl);
        if (!Number.isInteger(id) || id <= 0 || (tipo !== 'MOV' && tipo !== 'CK') || !fApl) {
            validationErrors.push(`Coincidencia #${idx + 1}: datos inválidos.`);
            continue;
        }
        const cKey = `${tipo}_${id}`;
        if (seenCoincKeys.has(cKey)) {
            validationErrors.push(`Coincidencia #${idx + 1}: el documento ${tipo} #${id} está repetido en el lote (solo se permite cruce 1-a-1).`);
            continue;
        }
        seenCoincKeys.add(cKey);
        preparedCoincidencias.push({ id, tipo, fecha_aplicado: fApl });
    }

    if (validationErrors.length > 0) {
        return res.status(400).json({
            message: `El lote contiene ${validationErrors.length} fila(s) con errores y no fue procesado.`,
            errors: validationErrors.slice(0, 25)
        });
    }

    const idempotencyKey = getIdempotencyKey(req);

    try {
        const txResult = await dbModule.withTransaction(async (conn) => {
            if (idempotencyKey) {
                const idem = await beginIdempotentRequest(conn, {
                    key: idempotencyKey,
                    scope: 'conciliacion_crear_masivo',
                    userId: req.user?.id,
                    payload: { cuentaId, file_hash, itemsCount: preparedItems.length, coincCount: preparedCoincidencias.length }
                });
                if (idem.replayed) return { replayed: true, statusCode: idem.statusCode, body: idem.responseBody };
                if (idem.conflict) return { conflict: true };
            }

            const abortTx = async (errorStatus, errorBody) => {
                await cleanupPendingIdempotency(conn, idempotencyKey, 'conciliacion_crear_masivo');
                return { errorStatus, errorBody };
            };

            const [[cuenta]] = await conn.query(
                'SELECT id, empresa_id, activa FROM cuentas_bancarias WHERE id = ? LIMIT 1',
                [cuentaId]
            );
            if (!cuenta) {
                return abortTx(404, { message: 'Cuenta bancaria no encontrada.' });
            }
            if (!cuenta.activa) {
                return abortTx(409, { message: 'La cuenta bancaria se encuentra inactiva.' });
            }

            // Validar fechas contra período cerrado antes de insertar nada
            const allDates = [
                ...preparedItems.flatMap(i => [i.dbFecha, i.dbFechaApl]),
                ...preparedCoincidencias.map(c => c.fecha_aplicado)
            ];
            const lockCheck = await isDateInClosedPeriod(conn, cuentaId, allDates);
            if (lockCheck.closed) {
                return abortTx(423, {
                    message: `Período cerrado hasta ${toDisplayDate(lockCheck.lockedDate)}. El lote incluye la fecha ${toDisplayDate(lockCheck.offendingDate)}. Solicite reapertura primero.`,
                    locked_until: lockCheck.lockedDate,
                    periodo_id: lockCheck.periodo?.id
                });
            }

            // 1. Aplicar coincidencias dentro de la misma transacción (con bloqueo de doble conciliación, período previo y cruces activos)
            let conciliadosCount = 0;
            const movCoinc = preparedCoincidencias.filter(c => c.tipo === 'MOV');
            const chkCoinc = preparedCoincidencias.filter(c => c.tipo === 'CK');

            if (movCoinc.length > 0 || chkCoinc.length > 0) {
                try {
                    const [activeCruces] = await conn.query(
                        `SELECT id FROM conciliacion_cruces WHERE cuenta_bancaria_id = ? AND estado = 'ACTIVO'`,
                        [cuentaId]
                    );
                    const validActiveCruces = (activeCruces || []).filter(
                        (c) => Number(c.cuenta_bancaria_id ?? cuentaId) === cuentaId &&
                            String(c.estado || 'ACTIVO').toUpperCase() === 'ACTIVO'
                    );
                    const activeCruceIds = validActiveCruces.map((c) => Number(c.id));
                    if (activeCruceIds.length > 0) {
                        const [cruceItems] = await conn.query(
                            `SELECT id, cruce_id, origen_tipo, entidad_id FROM conciliacion_cruce_items WHERE cruce_id IN (${activeCruceIds.map(() => '?').join(',')})`,
                            activeCruceIds
                        );
                        const activeCruceIdSet = new Set(activeCruceIds);
                        const movIdSet = new Set(movCoinc.map(c => Number(c.id)));
                        const chkIdSet = new Set(chkCoinc.map(c => Number(c.id)));
                        const conflictingItem = (cruceItems || []).find((ci) =>
                            activeCruceIdSet.has(Number(ci.cruce_id)) &&
                            ((ci.origen_tipo === 'MOV' && movIdSet.has(Number(ci.entidad_id))) ||
                             (ci.origen_tipo === 'CK' && chkIdSet.has(Number(ci.entidad_id))))
                        );
                        if (conflictingItem) {
                            return abortTx(409, {
                                message: `El documento ${conflictingItem.origen_tipo} #${conflictingItem.entidad_id} pertenece al cruce agrupado activo #${conflictingItem.cruce_id}. Debe gestionar o desconciliar el cruce completo.`,
                                cruce_id: Number(conflictingItem.cruce_id)
                            });
                        }
                    }
                } catch (errCruceGuard) {
                    if (!isNoSuchTableError(errCruceGuard)) throw errCruceGuard;
                }
            }

            if (movCoinc.length > 0) {
                const movIds = movCoinc.map(c => c.id);
                const [existingMovs] = await conn.query(
                    `SELECT id, cuenta_bancaria_id, fecha, fecha_aplicado, deleted_at FROM movimientos_bancarios WHERE id IN (${movIds.map(() => '?').join(',')}) FOR UPDATE`,
                    movIds
                );
                if (existingMovs.length !== new Set(movIds).size) {
                    return abortTx(404, { message: 'Una o más coincidencias de movimientos no existen.' });
                }
                const prevAppliedMovDates = [];
                for (const m of existingMovs) {
                    if (Number(m.cuenta_bancaria_id) !== cuentaId || m.deleted_at) {
                        return abortTx(409, { message: `El movimiento #${m.id} no pertenece a la cuenta o fue eliminado.` });
                    }
                    if (m.fecha_aplicado) prevAppliedMovDates.push(m.fecha_aplicado);
                }
                const prevMovLock = await isDateInClosedPeriod(conn, cuentaId, prevAppliedMovDates);
                if (prevMovLock.closed) {
                    return abortTx(423, {
                        message: `Período cerrado hasta ${toDisplayDate(prevMovLock.lockedDate)}. La coincidencia incluye un movimiento conciliado en período cerrado (${toDisplayDate(prevMovLock.offendingDate)}).`,
                        locked_until: prevMovLock.lockedDate,
                        periodo_id: prevMovLock.periodo?.id
                    });
                }
                for (const m of existingMovs) {
                    if (m.fecha_aplicado) {
                        return abortTx(409, { message: `El movimiento #${m.id} ya se encuentra conciliado (${toDisplayDate(m.fecha_aplicado)}). Desconcilie primero antes de re-aplicar.` });
                    }
                }
                for (const mc of movCoinc) {
                    const [u] = await conn.query(
                        'UPDATE movimientos_bancarios SET fecha_aplicado = ?, conciliado_by = ?, conciliado_at = NOW(), version = version + 1 WHERE id = ? AND deleted_at IS NULL AND fecha_aplicado IS NULL',
                        [mc.fecha_aplicado, req.user?.id || null, mc.id]
                    );
                    conciliadosCount += Number(u.affectedRows || 0);
                }
            }

            if (chkCoinc.length > 0) {
                const chkIds = chkCoinc.map(c => c.id);
                const [existingChks] = await conn.query(
                    `SELECT id, cuenta_bancaria_id, cheque, fecha, fecha_aplicado, cheque_anulado, fue_noemitido, es_reservado, deleted_at FROM cheques WHERE id IN (${chkIds.map(() => '?').join(',')}) FOR UPDATE`,
                    chkIds
                );
                if (existingChks.length !== new Set(chkIds).size) {
                    return abortTx(404, { message: 'Una o más coincidencias de cheques no existen.' });
                }
                const prevAppliedChkDates = [];
                for (const ch of existingChks) {
                    if (Number(ch.cuenta_bancaria_id) !== cuentaId || ch.deleted_at || ch.cheque_anulado || ch.fue_noemitido || ch.es_reservado) {
                        return abortTx(409, { message: `El cheque #${ch.id} no es conciliable.` });
                    }
                    if (ch.fecha_aplicado) prevAppliedChkDates.push(ch.fecha_aplicado);
                }
                const prevChkLock = await isDateInClosedPeriod(conn, cuentaId, prevAppliedChkDates);
                if (prevChkLock.closed) {
                    return abortTx(423, {
                        message: `Período cerrado hasta ${toDisplayDate(prevChkLock.lockedDate)}. La coincidencia incluye un cheque conciliado en período cerrado (${toDisplayDate(prevChkLock.offendingDate)}).`,
                        locked_until: prevChkLock.lockedDate,
                        periodo_id: prevChkLock.periodo?.id
                    });
                }
                for (const ch of existingChks) {
                    if (ch.fecha_aplicado) {
                        return abortTx(409, { message: `El cheque #${ch.cheque || ch.id} ya se encuentra conciliado (${toDisplayDate(ch.fecha_aplicado)}). Desconcilie primero antes de re-aplicar.` });
                    }
                }
                for (const cc of chkCoinc) {
                    const [u] = await conn.query(
                        'UPDATE cheques SET fecha_aplicado = ?, conciliado_by = ?, conciliado_at = NOW(), version = version + 1 WHERE id = ? AND deleted_at IS NULL AND fecha_aplicado IS NULL',
                        [cc.fecha_aplicado, req.user?.id || null, cc.id]
                    );
                    conciliadosCount += Number(u.affectedRows || 0);
                }
            }

            // 2. Verificar duplicados por fingerprint contra BD y dentro del mismo lote
            const existingFingerprints = new Set();
            if (preparedItems.length > 0) {
                const fps = [...new Set(preparedItems.map(p => p.fingerprint))];
                const [dupRows] = await conn.query(
                    `SELECT fingerprint FROM movimientos_bancarios WHERE cuenta_bancaria_id = ? AND deleted_at IS NULL AND fingerprint IN (${fps.map(() => '?').join(',')}) FOR UPDATE`,
                    [cuentaId, ...fps]
                );
                for (const d of (dupRows || [])) {
                    if (d.fingerprint) existingFingerprints.add(d.fingerprint);
                }
            }

            const [tiposRemesas] = await conn.query(
                'SELECT id, codigo FROM tipos_remesas WHERE empresa_id = ?',
                [cuenta.empresa_id]
            );
            const remesaMap = new Map();
            const companyRemesaIds = new Set();
            tiposRemesas.forEach(tr => {
                remesaMap.set(String(tr.codigo || '').toUpperCase(), Number(tr.id));
                companyRemesaIds.add(Number(tr.id));
            });

            // Si algún item trae tipo_remesa_id de otra empresa (ej. regla global), resolver por código en la empresa de la cuenta
            const foreignRemesaCodeMap = new Map();
            const unknownRemesaIds = [...new Set(
                preparedItems
                    .map(i => i.rawTipoRemesaId)
                    .filter(id => id && !companyRemesaIds.has(id))
            )];
            if (unknownRemesaIds.length > 0) {
                const [allTrRows] = await conn.query(
                    `SELECT id, codigo FROM tipos_remesas WHERE id IN (${unknownRemesaIds.map(() => '?').join(',')})`,
                    unknownRemesaIds
                );
                for (const tr of (allTrRows || [])) {
                    foreignRemesaCodeMap.set(Number(tr.id), String(tr.codigo || '').toUpperCase());
                }
            }

            // 3. Registrar cabecera de importación
            const [batchRes] = await conn.query(
                `INSERT INTO conciliacion_importaciones
                    (cuenta_bancaria_id, banco_formato, file_hash, archivo_nombre, total_filas,
                     creados_count, conciliados_count, duplicados_omitidos, saldo_final_extracto, created_by)
                 VALUES (?, ?, ?, ?, ?, 0, 0, 0, ?, ?)`,
                [
                    cuentaId,
                    String(banco_formato || 'AUTO').slice(0, 40),
                    String(file_hash || 'MANUAL').slice(0, 64),
                    archivo_nombre ? String(archivo_nombre).slice(0, 255) : null,
                    preparedItems.length + preparedCoincidencias.length,
                    saldo_final_extracto !== null && saldo_final_extracto !== undefined ? parseStrictFiniteAmount(saldo_final_extracto) : null,
                    req.user?.id || null
                ]
            );
            const batchId = batchRes.insertId;

            let creadosCount = 0;
            let duplicadosOmitidos = 0;
            const seenBatchFps = new Set();

            for (const item of preparedItems) {
                const isDup = existingFingerprints.has(item.fingerprint) || seenBatchFps.has(item.fingerprint);
                if (isDup) {
                    if (!omitir_duplicados) {
                        throw Object.assign(new Error(`Movimiento duplicado en fila #${item.idx + 1}: ${item.cleanConcepto} ($${item.montoNum.toFixed(2)})`), { status: 409 });
                    }
                    duplicadosOmitidos++;
                    continue;
                }
                seenBatchFps.add(item.fingerprint);

                let remesaId = null;
                if (item.rawTipoRemesaId && companyRemesaIds.has(item.rawTipoRemesaId)) {
                    remesaId = item.rawTipoRemesaId;
                } else if (item.rawTipoRemesaId && foreignRemesaCodeMap.has(item.rawTipoRemesaId)) {
                    remesaId = remesaMap.get(foreignRemesaCodeMap.get(item.rawTipoRemesaId)) || null;
                }
                if (!remesaId) {
                    remesaId = remesaMap.get(String(item.tipoCodigo || '').toUpperCase()) || null;
                }

                await conn.query(
                    `INSERT INTO movimientos_bancarios
                        (empresa_id, cuenta_bancaria_id, fecha, fecha_aplicado, documento, concepto,
                         monto, cargo, abono, tipo_remesa_id, cod_cta, num_partida,
                         created_by, conciliado_by, conciliado_at, import_batch_id, fingerprint, version)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
                    [
                        cuenta.empresa_id,
                        cuentaId,
                        item.dbFecha,
                        item.dbFechaApl,
                        item.cleanDoc,
                        item.cleanConcepto,
                        item.montoNum,
                        item.cargo,
                        item.abono,
                        remesaId,
                        item.cleanCodCta,
                        item.cleanNumPartida,
                        req.user?.id || null,
                        item.dbFechaApl ? (req.user?.id || null) : null,
                        item.dbFechaApl ? new Date() : null,
                        batchId,
                        item.fingerprint
                    ]
                );
                creadosCount++;
            }

            await conn.query(
                `UPDATE conciliacion_importaciones
                 SET creados_count = ?, conciliados_count = ?, duplicados_omitidos = ?
                 WHERE id = ?`,
                [creadosCount, conciliadosCount, duplicadosOmitidos, batchId]
            );

            await recordBankAudit(conn, {
                cuentaBancariaId: cuentaId,
                entidad: 'conciliacion_importacion',
                entidadId: batchId,
                accion: 'IMPORTAR_LOTE_EXTRACTO',
                user: req.user,
                ipAddress: req.ip,
                after: {
                    batch_id: batchId,
                    creados: creadosCount,
                    conciliados: conciliadosCount,
                    duplicados_omitidos: duplicadosOmitidos,
                    file_hash
                }
            });

            const body = {
                message: `Lote procesado atómicamente: ${creadosCount} creado(s), ${conciliadosCount} conciliado(s)${duplicadosOmitidos > 0 ? `, ${duplicadosOmitidos} duplicado(s) omitido(s)` : ''}.`,
                creados: creadosCount,
                conciliados: conciliadosCount,
                duplicados_omitidos: duplicadosOmitidos,
                import_batch_id: batchId
            };

            if (idempotencyKey) {
                await saveIdempotentResponse(conn, {
                    key: idempotencyKey,
                    scope: 'conciliacion_crear_masivo',
                    statusCode: 200,
                    responseBody: body
                });
            }

            return { statusCode: 200, body };
        });

        if (txResult.conflict) {
            return res.status(409).json({ message: 'Importación duplicada en proceso. Espere unos segundos.' });
        }
        if (txResult.replayed) {
            return res.status(txResult.statusCode).json(txResult.body);
        }
        if (txResult.errorStatus) {
            return res.status(txResult.errorStatus).json(txResult.errorBody);
        }

        emitBankUpdate(req.io, 'conciliacion_updated', {
            cuenta_bancaria_id: cuentaId,
            count: (txResult.body.creados || 0) + (txResult.body.conciliados || 0),
            accion: 'CREAR_MASIVO',
            actor_user_id: req.user?.id || null
        });

        res.json(txResult.body);
    } catch (error) {
        if (error.status === 409) {
            return res.status(409).json({ message: error.message });
        }
        sendSafeError(res, error, 'Error al procesar movimientos en lote');
    }
});

// ── 5. Edición Controlada de Movimiento ──────────────────────────────────────
router.put('/movimiento/:id', authenticateToken, requirePermission(conciliacionManagePerms), async (req, res) => {
    const id = parseInt(req.params.id, 10);
    if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ message: 'ID de registro inválido.' });
    }

    const {
        concepto,
        documento,
        fecha,
        fecha_aplicado,
        monto,
        origen_tipo,
        version,
        tipo_remesa_id,
        tipo_remesa_codigo,
        cod_remesa,
        tipo,
        num_partida,
        cod_cta
    } = req.body || {};
    const isCheque = String(origen_tipo || '').toUpperCase() === 'CK';
    const tienePermisoMonto = canEditMontoConciliacion(req.user);

    const hasFechaAplicadoInput = fecha_aplicado !== undefined;
    let parsedFechaAplicado = null;
    if (hasFechaAplicadoInput && fecha_aplicado !== null && String(fecha_aplicado).trim() !== '') {
        parsedFechaAplicado = parseStrictDBDate(fecha_aplicado);
        if (!parsedFechaAplicado) {
            return res.status(400).json({ message: 'Fecha de conciliación / aplicación inválida (use YYYY-MM-DD).' });
        }
    }

    try {
        const txResult = await dbModule.withTransaction(async (conn) => {
            if (isCheque) {
                const [[chk]] = await conn.query('SELECT * FROM cheques WHERE id = ? FOR UPDATE', [id]);
                if (!chk || chk.deleted_at) {
                    return { errorStatus: 404, errorBody: { message: 'Cheque no encontrado' } };
                }
                if (chk.es_contabilizado) {
                    return { errorStatus: 409, errorBody: { message: 'Este cheque ya está contabilizado y no puede editarse.' } };
                }
                if (version !== undefined && Number(version) !== Number(chk.version || 1)) {
                    return { errorStatus: 409, errorBody: { message: 'El cheque fue modificado por otro usuario. Recargue los datos.' } };
                }

                const montoChanged = monto !== undefined && round2(monto) !== round2(chk.valor);
                let nuevoMonto = Number(chk.valor);
                if (montoChanged) {
                    if (!tienePermisoMonto) {
                        return { errorStatus: 403, errorBody: { message: 'No tienes autorización para modificar el monto de un cheque.' } };
                    }
                    const parsed = parseStrictPositiveAmount(monto);
                    if (parsed === null) {
                        return { errorStatus: 400, errorBody: { message: 'El monto debe ser mayor a $0.00.' } };
                    }
                    nuevoMonto = parsed;
                }

                const prevFecha = parseStrictDBDate(chk.fecha);
                const dbFecha = fecha !== undefined ? parseStrictDBDate(fecha) : prevFecha;
                if (!dbFecha) {
                    return { errorStatus: 400, errorBody: { message: 'Fecha inválida.' } };
                }
                const fechaChanged = fecha !== undefined && dbFecha !== prevFecha;

                const prevFechaAplicado = chk.fecha_aplicado ? parseStrictDBDate(chk.fecha_aplicado) : null;
                const dbFechaAplicado = hasFechaAplicadoInput ? parsedFechaAplicado : prevFechaAplicado;
                const fechaAplicadoChanged = hasFechaAplicadoInput && dbFechaAplicado !== prevFechaAplicado;
                if (fechaAplicadoChanged && dbFechaAplicado !== null && (chk.cheque_anulado || chk.es_reservado || chk.fue_noemitido)) {
                    return { errorStatus: 400, errorBody: { message: 'No se puede asignar fecha de conciliación a un cheque anulado, reservado o no emitido.' } };
                }

                const lockCheck = await isDateInClosedPeriod(conn, chk.cuenta_bancaria_id, [chk.fecha, dbFecha, chk.fecha_aplicado, dbFechaAplicado]);
                if (lockCheck.closed) {
                    return {
                        errorStatus: 423,
                        errorBody: { message: `Período cerrado hasta ${toDisplayDate(lockCheck.lockedDate)}. Solicite reapertura para editar este cheque.` }
                    };
                }

                if (montoChanged || fechaChanged || fechaAplicadoChanged) {
                    const activeCruceId = await findActiveCruceForDocument(conn, chk.cuenta_bancaria_id, 'CK', id);
                    if (activeCruceId) {
                        return {
                            errorStatus: 409,
                            errorBody: {
                                message: `El cheque #${chk.cheque || id} pertenece al cruce agrupado activo #${activeCruceId}. Desconcilie el cruce antes de modificar su monto o fecha.`,
                                cruce_id: activeCruceId
                            }
                        };
                    }
                }

                const newConcepto = concepto !== undefined ? String(concepto).trim().toUpperCase().slice(0, 255) : (chk.concepto || '');
                const newDoc = documento !== undefined ? String(documento).trim().slice(0, 20) : (chk.cheque || '');
                if (documento !== undefined && !newDoc) {
                    return { errorStatus: 400, errorBody: { message: 'El número de cheque es requerido.' } };
                }
                if (!chk.cheque_anulado && newDoc && newDoc !== String(chk.cheque || '')) {
                    const [dupRows] = await conn.query(
                        'SELECT id FROM cheques WHERE cuenta_bancaria_id = ? AND cheque = ? AND id != ? AND deleted_at IS NULL AND cheque_anulado = FALSE LIMIT 1 FOR UPDATE',
                        [chk.cuenta_bancaria_id, newDoc, id]
                    );
                    if (dupRows && dupRows.length > 0) {
                        return { errorStatus: 409, errorBody: { message: `Ya existe otro cheque activo #${newDoc} en esta cuenta bancaria.` } };
                    }
                }
                const newNumPartida = num_partida !== undefined
                    ? (String(num_partida || '').trim().slice(0, 50) || null)
                    : chk.num_partida;

                if (fechaAplicadoChanged && dbFechaAplicado !== null) {
                    await conn.query(
                        'UPDATE cheques SET concepto = ?, cheque = ?, fecha = ?, valor = ?, num_partida = ?, fecha_aplicado = ?, conciliado_by = ?, conciliado_at = NOW(), updated_by = ?, version = version + 1 WHERE id = ?',
                        [newConcepto, newDoc, dbFecha, nuevoMonto, newNumPartida, dbFechaAplicado, req.user?.id || null, req.user?.id || null, id]
                    );
                } else if (fechaAplicadoChanged && dbFechaAplicado === null) {
                    await conn.query(
                        'UPDATE cheques SET concepto = ?, cheque = ?, fecha = ?, valor = ?, num_partida = ?, fecha_aplicado = NULL, conciliado_by = NULL, conciliado_at = NULL, updated_by = ?, version = version + 1 WHERE id = ?',
                        [newConcepto, newDoc, dbFecha, nuevoMonto, newNumPartida, req.user?.id || null, id]
                    );
                    try {
                        await conn.query(
                            'UPDATE recordatorios_pagos_abonos SET estado_conciliacion = "PENDIENTE", cheque_id = NULL WHERE cheque_id = ? AND estado_conciliacion = "CONCILIADO"',
                            [id]
                        );
                    } catch (_) { /* tabla opcional */ }
                } else {
                    await conn.query(
                        'UPDATE cheques SET concepto = ?, cheque = ?, fecha = ?, valor = ?, num_partida = ?, updated_by = ?, version = version + 1 WHERE id = ?',
                        [newConcepto, newDoc, dbFecha, nuevoMonto, newNumPartida, req.user?.id || null, id]
                    );
                }

                await recordBankAudit(conn, {
                    cuentaBancariaId: chk.cuenta_bancaria_id,
                    entidad: 'cheques',
                    entidadId: id,
                    accion: 'UPDATE_CONCILIACION',
                    user: req.user,
                    ipAddress: req.ip,
                    before: { concepto: chk.concepto, cheque: chk.cheque, fecha: prevFecha, fecha_aplicado: prevFechaAplicado, valor: Number(chk.valor), num_partida: chk.num_partida },
                    after: { concepto: newConcepto, cheque: newDoc, fecha: dbFecha, fecha_aplicado: dbFechaAplicado, valor: nuevoMonto, num_partida: newNumPartida }
                });

                return { cuentaId: chk.cuenta_bancaria_id, isCheque: true, fecha_aplicado: dbFechaAplicado };
            }

            const [[mov]] = await conn.query('SELECT * FROM movimientos_bancarios WHERE id = ? FOR UPDATE', [id]);
            if (!mov || mov.deleted_at) {
                return { errorStatus: 404, errorBody: { message: 'Movimiento no encontrado' } };
            }
            if (mov.es_contabilizado) {
                return { errorStatus: 409, errorBody: { message: 'Este movimiento ya está contabilizado y no puede editarse.' } };
            }
            if (version !== undefined && Number(version) !== Number(mov.version || 1)) {
                return { errorStatus: 409, errorBody: { message: 'El movimiento fue modificado por otro usuario. Recargue los datos.' } };
            }

            // Fix P0: preservar cargo/abono efectivo si legacy mov.monto difiere del valor real en libros
            const montoActual = Math.max(Number(mov.cargo || 0), Number(mov.abono || 0)) || Number(mov.monto || 0);
            const montoChanged = monto !== undefined && round2(monto) !== round2(montoActual);
            let nuevoMonto = montoActual;
            if (montoChanged) {
                if (!tienePermisoMonto) {
                    return { errorStatus: 403, errorBody: { message: 'No tienes autorización para modificar el monto de un movimiento bancario.' } };
                }
                const parsed = parseStrictPositiveAmount(monto);
                if (parsed === null) {
                    return { errorStatus: 400, errorBody: { message: 'El monto debe ser mayor a $0.00.' } };
                }
                nuevoMonto = parsed;
            }

            const prevFecha = parseStrictDBDate(mov.fecha);
            const dbFecha = fecha !== undefined ? parseStrictDBDate(fecha) : prevFecha;
            if (!dbFecha) {
                return { errorStatus: 400, errorBody: { message: 'Fecha inválida.' } };
            }
            const fechaChanged = fecha !== undefined && dbFecha !== prevFecha;

            const prevFechaAplicado = mov.fecha_aplicado ? parseStrictDBDate(mov.fecha_aplicado) : null;
            const dbFechaAplicado = hasFechaAplicadoInput ? parsedFechaAplicado : prevFechaAplicado;
            const fechaAplicadoChanged = hasFechaAplicadoInput && dbFechaAplicado !== prevFechaAplicado;

            const lockCheck = await isDateInClosedPeriod(conn, mov.cuenta_bancaria_id, [mov.fecha, dbFecha, mov.fecha_aplicado, dbFechaAplicado]);
            if (lockCheck.closed) {
                return {
                    errorStatus: 423,
                    errorBody: { message: `Período cerrado hasta ${toDisplayDate(lockCheck.lockedDate)}. Solicite reapertura para editar este movimiento.` }
                };
            }

            let currentRemesaCodigo = null;
            if (mov.tipo_remesa_id) {
                const [curTrRows] = await conn.query(
                    'SELECT id, codigo FROM tipos_remesas WHERE id = ? LIMIT 1',
                    [mov.tipo_remesa_id]
                );
                if (curTrRows && curTrRows.length > 0) {
                    currentRemesaCodigo = String(curTrRows[0].codigo || '').trim().toUpperCase() || null;
                }
            }

            let nextTipoRemesaId = mov.tipo_remesa_id ? Number(mov.tipo_remesa_id) : null;
            let nextTipoRemesaCodigo = currentRemesaCodigo;
            const rawReqRemesaId = tipo_remesa_id;
            const rawReqRemesaCode = tipo_remesa_codigo !== undefined ? tipo_remesa_codigo : cod_remesa;
            const remesaWasProvided = rawReqRemesaId !== undefined || rawReqRemesaCode !== undefined;

            if (remesaWasProvided) {
                const hasIdVal = rawReqRemesaId !== undefined && rawReqRemesaId !== null && String(rawReqRemesaId).trim() !== '';
                const hasCodeVal = rawReqRemesaCode !== undefined && rawReqRemesaCode !== null && String(rawReqRemesaCode).trim() !== '';
                if (!hasIdVal && !hasCodeVal) {
                    nextTipoRemesaId = null;
                    nextTipoRemesaCodigo = null;
                } else {
                    let remRows = [];
                    if (hasIdVal) {
                        const parsedRemId = parseInt(rawReqRemesaId, 10);
                        if (!Number.isInteger(parsedRemId) || parsedRemId <= 0) {
                            return { errorStatus: 400, errorBody: { message: 'ID de tipo de movimiento inválido.' } };
                        }
                        [remRows] = await conn.query(
                            'SELECT id, codigo FROM tipos_remesas WHERE id = ? AND empresa_id = ? LIMIT 1',
                            [parsedRemId, mov.empresa_id]
                        );
                    } else {
                        const cleanCode = String(rawReqRemesaCode).trim().toUpperCase();
                        [remRows] = await conn.query(
                            'SELECT id, codigo FROM tipos_remesas WHERE empresa_id = ? AND codigo = ? LIMIT 1',
                            [mov.empresa_id, cleanCode]
                        );
                    }
                    if (!remRows || remRows.length === 0) {
                        return { errorStatus: 400, errorBody: { message: 'El tipo de movimiento seleccionado no pertenece a la empresa de esta cuenta.' } };
                    }
                    nextTipoRemesaId = Number(remRows[0].id);
                    nextTipoRemesaCodigo = String(remRows[0].codigo || '').trim().toUpperCase() || null;
                }
            }

            const prevEsCargo = Number(mov.cargo || 0) > 0 && Number(mov.abono || 0) === 0;
            const requestedTipo = tipo !== undefined && tipo !== null && String(tipo).trim() !== ''
                ? String(tipo).trim().toUpperCase()
                : null;
            if (requestedTipo && requestedTipo !== 'CARGO' && requestedTipo !== 'ABONO') {
                return { errorStatus: 400, errorBody: { message: 'El tipo de dirección debe ser CARGO o ABONO.' } };
            }

            let nextEsCargo = prevEsCargo;
            if (nextTipoRemesaCodigo && FIXED_CREDIT_REMESA_CODES.has(nextTipoRemesaCodigo)) {
                if (requestedTipo === 'CARGO') {
                    return { errorStatus: 400, errorBody: { message: 'Una Remesa o Nota de Abono debe registrarse como ABONO, no como CARGO.' } };
                }
                nextEsCargo = false;
            } else if (nextTipoRemesaCodigo && FIXED_DEBIT_REMESA_CODES.has(nextTipoRemesaCodigo)) {
                if (requestedTipo === 'ABONO') {
                    return { errorStatus: 400, errorBody: { message: 'Una Nota de Cargo o Cheque debe registrarse como CARGO, no como ABONO.' } };
                }
                nextEsCargo = true;
            } else if (requestedTipo) {
                nextEsCargo = requestedTipo === 'CARGO';
            }

            const directionChanged = nextEsCargo !== prevEsCargo;
            const tipoRemesaChanged = Number(nextTipoRemesaId || 0) !== Number(mov.tipo_remesa_id || 0);

            if (directionChanged && !tienePermisoMonto) {
                return { errorStatus: 403, errorBody: { message: 'No tienes autorización para cambiar la dirección (Cargo/Abono) de un movimiento bancario.' } };
            }

            if (montoChanged || fechaChanged || directionChanged || tipoRemesaChanged) {
                if (mov.transfer_group_id && String(mov.transfer_group_id).trim() !== '') {
                    return {
                        errorStatus: 409,
                        errorBody: {
                            message: `Este movimiento pertenece a la transferencia interna ${mov.transfer_group_id}. No puede modificarse su monto, fecha o tipo desde conciliación.`,
                            transfer_group_id: mov.transfer_group_id
                        }
                    };
                }
            }
            if (montoChanged || fechaChanged || directionChanged || fechaAplicadoChanged) {
                const activeCruceId = await findActiveCruceForDocument(conn, mov.cuenta_bancaria_id, 'MOV', id);
                if (activeCruceId) {
                    return {
                        errorStatus: 409,
                        errorBody: {
                            message: `El movimiento #${id} pertenece al cruce agrupado activo #${activeCruceId}. Desconcilie el cruce antes de modificar su monto, fecha o dirección.`,
                            cruce_id: activeCruceId
                        }
                    };
                }
            }

            const nuevoCargo = nextEsCargo ? nuevoMonto : 0;
            const nuevoAbono = !nextEsCargo ? nuevoMonto : 0;
            const newConcepto = concepto !== undefined ? String(concepto).trim().toUpperCase().slice(0, 255) : (mov.concepto || '');
            const newDoc = documento !== undefined ? String(documento).trim().slice(0, 100) : (mov.documento || '');
            const newNumPartida = num_partida !== undefined
                ? (String(num_partida || '').trim().slice(0, 50) || null)
                : mov.num_partida;
            const newCodCta = cod_cta !== undefined
                ? (String(cod_cta || '').trim().slice(0, 50) || null)
                : mov.cod_cta;

            const newFp = computeMovementFingerprint({
                cuentaBancariaId: mov.cuenta_bancaria_id,
                fecha: dbFecha,
                documento: newDoc,
                cargo: nuevoCargo,
                abono: nuevoAbono,
                concepto: newConcepto
            });

            if (fechaAplicadoChanged && dbFechaAplicado !== null) {
                await conn.query(
                    'UPDATE movimientos_bancarios SET concepto = ?, documento = ?, fecha = ?, monto = ?, cargo = ?, abono = ?, tipo_remesa_id = ?, num_partida = ?, cod_cta = ?, fingerprint = ?, fecha_aplicado = ?, conciliado_by = ?, conciliado_at = NOW(), updated_by = ?, version = version + 1 WHERE id = ?',
                    [newConcepto, newDoc, dbFecha, nuevoMonto, nuevoCargo, nuevoAbono, nextTipoRemesaId, newNumPartida, newCodCta, newFp, dbFechaAplicado, req.user?.id || null, req.user?.id || null, id]
                );
            } else if (fechaAplicadoChanged && dbFechaAplicado === null) {
                await conn.query(
                    'UPDATE movimientos_bancarios SET concepto = ?, documento = ?, fecha = ?, monto = ?, cargo = ?, abono = ?, tipo_remesa_id = ?, num_partida = ?, cod_cta = ?, fingerprint = ?, fecha_aplicado = NULL, conciliado_by = NULL, conciliado_at = NULL, updated_by = ?, version = version + 1 WHERE id = ?',
                    [newConcepto, newDoc, dbFecha, nuevoMonto, nuevoCargo, nuevoAbono, nextTipoRemesaId, newNumPartida, newCodCta, newFp, req.user?.id || null, id]
                );
                try {
                    await conn.query(
                        'UPDATE recordatorios_pagos_abonos SET estado_conciliacion = "PENDIENTE", movimiento_bancario_id = NULL WHERE movimiento_bancario_id = ? AND estado_conciliacion = "CONCILIADO"',
                        [id]
                    );
                } catch (_) { /* tabla opcional */ }
            } else {
                await conn.query(
                    'UPDATE movimientos_bancarios SET concepto = ?, documento = ?, fecha = ?, monto = ?, cargo = ?, abono = ?, tipo_remesa_id = ?, num_partida = ?, cod_cta = ?, fingerprint = ?, updated_by = ?, version = version + 1 WHERE id = ?',
                    [newConcepto, newDoc, dbFecha, nuevoMonto, nuevoCargo, nuevoAbono, nextTipoRemesaId, newNumPartida, newCodCta, newFp, req.user?.id || null, id]
                );
            }

            await recordBankAudit(conn, {
                cuentaBancariaId: mov.cuenta_bancaria_id,
                entidad: 'movimientos_bancarios',
                entidadId: id,
                accion: 'UPDATE_CONCILIACION',
                user: req.user,
                ipAddress: req.ip,
                before: {
                    concepto: mov.concepto,
                    documento: mov.documento,
                    fecha: prevFecha,
                    fecha_aplicado: prevFechaAplicado,
                    monto: Number(mov.monto),
                    cargo: Number(mov.cargo),
                    abono: Number(mov.abono),
                    tipo_remesa_id: mov.tipo_remesa_id ? Number(mov.tipo_remesa_id) : null,
                    tipo_remesa_codigo: currentRemesaCodigo,
                    num_partida: mov.num_partida,
                    cod_cta: mov.cod_cta
                },
                after: {
                    concepto: newConcepto,
                    documento: newDoc,
                    fecha: dbFecha,
                    fecha_aplicado: dbFechaAplicado,
                    monto: nuevoMonto,
                    cargo: nuevoCargo,
                    abono: nuevoAbono,
                    tipo_remesa_id: nextTipoRemesaId,
                    tipo_remesa_codigo: nextTipoRemesaCodigo,
                    num_partida: newNumPartida,
                    cod_cta: newCodCta
                }
            });

            return { cuentaId: mov.cuenta_bancaria_id, isCheque: false, fecha_aplicado: dbFechaAplicado };
        });

        if (txResult.errorStatus) {
            return res.status(txResult.errorStatus).json(txResult.errorBody);
        }

        emitBankUpdate(req.io, 'conciliacion_updated', {
            cuenta_bancaria_id: txResult.cuentaId,
            id,
            accion: 'EDITAR',
            actor_user_id: req.user?.id || null
        });
        emitBankUpdate(req.io, txResult.isCheque ? 'cheques_updated' : 'movimientos_updated', {
            cuenta_bancaria_id: txResult.cuentaId,
            id
        });

        res.json({
            message: 'Registro actualizado correctamente',
            fecha_aplicado: txResult.fecha_aplicado ?? null
        });
    } catch (error) {
        sendSafeError(res, error, 'Error al actualizar registro');
    }
});

// ── 6. Sub-routers Modulares ──────────────────────────────────────────────────
router.use(controlPagosRoutes);
router.use(periodosRoutes);
router.use(reglasRoutes);
router.use(crucesRoutes);
router.use(transferenciasRoutes);
router.use(rrsSyncRoutes);

module.exports = router;

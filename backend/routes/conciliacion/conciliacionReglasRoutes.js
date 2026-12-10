const express = require('express');
const router = express.Router();
const dbModule = require('../../db');
const { authenticateToken, requirePermission } = require('../../middleware/auth');
const { sendSafeError } = require('../../utils/errorHandler');
const { recordBankAudit, emitBankUpdate } = require('../../services/bancosIntegrityService');
const {
    applyClassificationRules,
    validateClassificationRulePattern
} = require('../../services/bankStatementParserService');
const {
    withRetry,
    conciliacionReglasViewPerms,
    conciliacionReglasManagePerms,
    isNoSuchTableError
} = require('./conciliacionShared');

// ── Reglas de Autoclasificación (R4.2) ───────────────────────────────────────
router.get('/reglas', authenticateToken, requirePermission(conciliacionReglasViewPerms), async (req, res) => {
    const cuentaFilter = req.query.cuenta_bancaria_id || req.query.cuenta_id
        ? parseInt(req.query.cuenta_bancaria_id || req.query.cuenta_id, 10)
        : null;
    const bancoFilter = req.query.banco_codigo ? String(req.query.banco_codigo).trim().toUpperCase() : null;
    const activoParam = req.query.activo !== undefined ? String(req.query.activo).trim().toLowerCase() : null;

    try {
        const db = dbModule.getDb();
        let rawRules = [];
        try {
            const [rows] = await withRetry(() => db.query(
                'SELECT * FROM conciliacion_reglas_clasificacion ORDER BY prioridad ASC, id ASC'
            ));
            rawRules = rows || [];
        } catch (errRules) {
            if (!isNoSuchTableError(errRules)) throw errRules;
        }

        let cuentas = [];
        let bancos = [];
        let tiposRemesas = [];
        try {
            const [cRows] = await withRetry(() => db.query('SELECT id, banco_id, numero, nombre FROM cuentas_bancarias'));
            cuentas = cRows || [];
            const [bRows] = await withRetry(() => db.query('SELECT id, codigo, descripcion FROM bancos'));
            bancos = bRows || [];
            const [trRows] = await withRetry(() => db.query('SELECT id, empresa_id, codigo, descripcion FROM tipos_remesas'));
            tiposRemesas = trRows || [];
        } catch (_) { /* catálogos opcionales */ }

        const cuentaMap = new Map(cuentas.map((c) => [Number(c.id), c]));
        const bancoByCode = new Map(bancos.map((b) => [String(b.codigo || '').toUpperCase(), b]));
        const bancoById = new Map(bancos.map((b) => [Number(b.id), b]));
        const remesaMap = new Map(tiposRemesas.map((tr) => [Number(tr.id), tr]));

        let filtered = rawRules.slice();
        if (Number.isInteger(cuentaFilter) && cuentaFilter > 0) {
            filtered = filtered.filter((r) => Number(r.cuenta_bancaria_id) === cuentaFilter);
        }
        if (bancoFilter) {
            filtered = filtered.filter((r) => String(r.banco_codigo || '').trim().toUpperCase() === bancoFilter);
        }
        if (activoParam === '1' || activoParam === 'true') {
            filtered = filtered.filter((r) => Number(r.activo) === 1);
        } else if (activoParam === '0' || activoParam === 'false') {
            filtered = filtered.filter((r) => Number(r.activo) === 0);
        }

        const enriched = filtered.map((r) => {
            const cta = r.cuenta_bancaria_id ? cuentaMap.get(Number(r.cuenta_bancaria_id)) : null;
            const bco = (cta && bancoById.get(Number(cta.banco_id))) ||
                (r.banco_codigo ? bancoByCode.get(String(r.banco_codigo).toUpperCase()) : null);
            const tr = r.tipo_remesa_id ? remesaMap.get(Number(r.tipo_remesa_id)) : null;
            return {
                ...r,
                id: Number(r.id),
                cuenta_bancaria_id: r.cuenta_bancaria_id ? Number(r.cuenta_bancaria_id) : null,
                tipo_remesa_id: r.tipo_remesa_id ? Number(r.tipo_remesa_id) : null,
                prioridad: Number(r.prioridad ?? 100),
                activo: Number(r.activo ?? 1),
                cuenta_numero: cta?.numero || null,
                cuenta_nombre: cta?.nombre || null,
                banco_nombre: bco?.descripcion || null,
                tipo_remesa_codigo: tr?.codigo || null,
                tipo_remesa_descripcion: tr?.descripcion || null
            };
        });

        res.json({ reglas: enriched, total: enriched.length });
    } catch (error) {
        sendSafeError(res, error, 'Error al consultar reglas de autoclasificación');
    }
});

router.post('/reglas/probar', authenticateToken, requirePermission(conciliacionReglasManagePerms), async (req, res) => {
    const body = req.body || {};
    const cuentaId = body.cuenta_bancaria_id || body.cuenta_id ? parseInt(body.cuenta_bancaria_id || body.cuenta_id, 10) : null;
    const bancoCodigo = body.banco_codigo ? String(body.banco_codigo).trim().toUpperCase() : null;

    let rulesToEvaluate = [];
    if (body.patron !== undefined) {
        const check = validateClassificationRulePattern(body.patron, body.tipo_match || 'CONTAINS');
        if (!check.valid) {
            return res.status(400).json({ message: check.message });
        }
        const tipoMov = String(body.tipo_movimiento || 'AMBOS').toUpperCase();
        const signo = String(body.signo || (tipoMov === 'AMBOS' ? 'CUALQUIERA' : tipoMov)).toUpperCase();
        rulesToEvaluate = [{
            id: 0,
            nombre: String(body.nombre || 'Prueba'),
            patron: check.patron,
            tipo_match: check.tipo_match,
            tipo_movimiento: tipoMov,
            signo,
            tipo_remesa_id: body.tipo_remesa_id ? parseInt(body.tipo_remesa_id, 10) || null : null,
            tipo_remesa_codigo: body.tipo_remesa_codigo || null,
            concepto_limpio: body.concepto_limpio || null,
            cod_cta: body.cod_cta || null,
            prioridad: 1,
            activo: 1,
            cuenta_bancaria_id: cuentaId,
            banco_codigo: bancoCodigo
        }];
    }

    try {
        const db = dbModule.getDb();
        let resolvedBancoCodigo = bancoCodigo;
        let empresaId = null;
        if (cuentaId) {
            const [[cta]] = await withRetry(() => db.query(
                'SELECT cb.id, cb.empresa_id, b.codigo as banco_codigo FROM cuentas_bancarias cb LEFT JOIN bancos b ON cb.banco_id = b.id WHERE cb.id = ? LIMIT 1',
                [cuentaId]
            ));
            if (cta) {
                empresaId = cta.empresa_id;
                if (!resolvedBancoCodigo && cta.banco_codigo) {
                    resolvedBancoCodigo = String(cta.banco_codigo).toUpperCase();
                }
            }
        }

        if (rulesToEvaluate.length === 0) {
            try {
                const [rows] = await withRetry(() => db.query(
                    'SELECT * FROM conciliacion_reglas_clasificacion WHERE activo = 1 ORDER BY prioridad ASC, id ASC'
                ));
                rulesToEvaluate = rows || [];
            } catch (errRules) {
                if (!isNoSuchTableError(errRules)) throw errRules;
                rulesToEvaluate = [];
            }
        }

        const [allTrRows] = await withRetry(() => db.query('SELECT id, empresa_id, codigo, descripcion FROM tipos_remesas'));
        const allTiposRemesas = allTrRows || [];
        const tiposRemesas = empresaId
            ? allTiposRemesas.filter((tr) => Number(tr.empresa_id) === Number(empresaId))
            : allTiposRemesas;

        const rawSamples = Array.isArray(body.items)
            ? body.items
            : (Array.isArray(body.descripciones)
                ? body.descripciones.map((d) => (typeof d === 'string' ? { descripcion: d, tipo: body.tipo || 'CARGO' } : d))
                : [{ descripcion: body.descripcion || '', tipo: body.tipo || 'CARGO', monto: body.monto || 100 }]);

        const sampleTxs = rawSamples.map((s, idx) => ({
            fila_origen: idx + 1,
            descripcion: String(s?.descripcion || s?.concepto || '').trim().toUpperCase(),
            tipo: String(s?.tipo || (Number(s?.cargo || 0) > 0 ? 'CARGO' : 'ABONO')).toUpperCase(),
            monto: Number(s?.monto || 0)
        }));

        const applied = applyClassificationRules(sampleTxs, rulesToEvaluate, tiposRemesas, {
            cuentaId,
            bancoCodigo: resolvedBancoCodigo,
            allTiposRemesas
        });

        res.json({
            resultados: applied.transacciones,
            reglas_aplicadas_count: applied.reglas_aplicadas_count,
            reglas_evaluadas: rulesToEvaluate.length
        });
    } catch (error) {
        sendSafeError(res, error, 'Error al probar reglas de autoclasificación');
    }
});

async function validateAndNormalizeReglaPayload(conn, body, existing = null) {
    const nombre = String(body.nombre !== undefined ? body.nombre : (existing?.nombre || '')).trim().slice(0, 120);
    if (!nombre) {
        return { errorStatus: 400, errorBody: { message: 'El nombre de la regla es requerido.' } };
    }

    const patron = body.patron !== undefined ? body.patron : existing?.patron;
    const tipoMatch = body.tipo_match !== undefined ? body.tipo_match : (existing?.tipo_match || 'CONTAINS');
    const patternCheck = validateClassificationRulePattern(patron, tipoMatch);
    if (!patternCheck.valid) {
        return { errorStatus: 400, errorBody: { message: patternCheck.message } };
    }

    let tipoMov = body.tipo_movimiento !== undefined
        ? String(body.tipo_movimiento || 'AMBOS').trim().toUpperCase()
        : null;
    let signo = body.signo !== undefined
        ? String(body.signo || 'CUALQUIERA').trim().toUpperCase()
        : null;

    if (!tipoMov && signo) {
        tipoMov = signo === 'CUALQUIERA' ? 'AMBOS' : signo;
    } else if (!tipoMov) {
        tipoMov = String(existing?.tipo_movimiento || 'AMBOS').toUpperCase();
    }
    if (!signo) {
        signo = tipoMov === 'AMBOS' ? 'CUALQUIERA' : tipoMov;
    }

    if (!['CARGO', 'ABONO', 'AMBOS'].includes(tipoMov)) {
        return { errorStatus: 400, errorBody: { message: 'tipo_movimiento inválido (CARGO, ABONO, AMBOS).' } };
    }
    if (!['CARGO', 'ABONO', 'CUALQUIERA'].includes(signo)) {
        return { errorStatus: 400, errorBody: { message: 'signo inválido (CARGO, ABONO, CUALQUIERA).' } };
    }

    const rawCuentaId = body.cuenta_bancaria_id !== undefined ? body.cuenta_bancaria_id : existing?.cuenta_bancaria_id;
    const cuentaBancariaId = rawCuentaId !== null && rawCuentaId !== undefined && rawCuentaId !== ''
        ? parseInt(rawCuentaId, 10)
        : null;
    if (rawCuentaId !== null && rawCuentaId !== undefined && rawCuentaId !== '' && (!Number.isInteger(cuentaBancariaId) || cuentaBancariaId <= 0)) {
        return { errorStatus: 400, errorBody: { message: 'cuenta_bancaria_id inválido.' } };
    }

    let cuentaEmpresaId = null;
    if (cuentaBancariaId) {
        const [[cta]] = await conn.query('SELECT id, empresa_id FROM cuentas_bancarias WHERE id = ? LIMIT 1', [cuentaBancariaId]);
        if (!cta) {
            return { errorStatus: 404, errorBody: { message: 'La cuenta bancaria especificada no existe.' } };
        }
        cuentaEmpresaId = cta.empresa_id;
    }

    const rawBancoCod = body.banco_codigo !== undefined ? body.banco_codigo : existing?.banco_codigo;
    const bancoCodigo = rawBancoCod ? String(rawBancoCod).trim().toUpperCase().slice(0, 50) : null;

    let tipoRemesaId = null;
    const rawTrId = body.tipo_remesa_id !== undefined ? body.tipo_remesa_id : existing?.tipo_remesa_id;
    if (rawTrId !== null && rawTrId !== undefined && rawTrId !== '') {
        const parsedTr = parseInt(rawTrId, 10);
        if (!Number.isInteger(parsedTr) || parsedTr <= 0) {
            return { errorStatus: 400, errorBody: { message: 'tipo_remesa_id inválido.' } };
        }
        try {
            const [[trExists]] = await conn.query('SELECT id FROM tipos_remesas WHERE id = ? LIMIT 1', [parsedTr]);
            if (!trExists) {
                return { errorStatus: 404, errorBody: { message: 'El tipo de remesa especificado no existe.' } };
            }
        } catch (errTr) {
            if (!isNoSuchTableError(errTr)) throw errTr;
        }
        tipoRemesaId = parsedTr;
    } else if (body.tipo_remesa_codigo) {
        const code = String(body.tipo_remesa_codigo).trim().toUpperCase();
        const [trRows] = cuentaEmpresaId
            ? await conn.query('SELECT id FROM tipos_remesas WHERE empresa_id = ? AND codigo = ? LIMIT 1', [cuentaEmpresaId, code])
            : await conn.query('SELECT id FROM tipos_remesas WHERE codigo = ? LIMIT 1', [code]);
        if (trRows && trRows.length > 0) {
            tipoRemesaId = Number(trRows[0].id);
        }
    }

    const rawConcepto = body.concepto_limpio !== undefined ? body.concepto_limpio : existing?.concepto_limpio;
    const conceptoLimpio = rawConcepto ? String(rawConcepto).trim().toUpperCase().slice(0, 255) : null;

    const rawCodCta = body.cod_cta !== undefined ? body.cod_cta : existing?.cod_cta;
    const codCta = rawCodCta ? String(rawCodCta).trim().slice(0, 50) : null;

    const rawPrioridad = body.prioridad !== undefined ? body.prioridad : (existing?.prioridad ?? 100);
    const prioridad = parseInt(rawPrioridad, 10);
    if (!Number.isInteger(prioridad) || prioridad < 0 || prioridad > 99999) {
        return { errorStatus: 400, errorBody: { message: 'prioridad debe ser un entero entre 0 y 99999.' } };
    }

    const rawActivo = body.activo !== undefined ? body.activo : (existing?.activo ?? 1);
    const activo = (rawActivo === false || Number(rawActivo) === 0 || String(rawActivo) === 'false') ? 0 : 1;

    return {
        data: {
            banco_codigo: bancoCodigo,
            cuenta_bancaria_id: cuentaBancariaId,
            nombre,
            patron: patternCheck.patron,
            tipo_match: patternCheck.tipo_match,
            tipo_movimiento: tipoMov,
            signo,
            tipo_remesa_id: tipoRemesaId,
            concepto_limpio: conceptoLimpio,
            cod_cta: codCta,
            prioridad,
            activo
        }
    };
}

router.post('/reglas', authenticateToken, requirePermission(conciliacionReglasManagePerms), async (req, res) => {
    try {
        const txResult = await dbModule.withTransaction(async (conn) => {
            const validated = await validateAndNormalizeReglaPayload(conn, req.body || {});
            if (validated.errorStatus) return validated;
            const d = validated.data;

            const [ins] = await conn.query(
                `INSERT INTO conciliacion_reglas_clasificacion
                    (banco_codigo, cuenta_bancaria_id, nombre, patron, tipo_match, tipo_movimiento,
                     signo, tipo_remesa_id, concepto_limpio, cod_cta, prioridad, activo, created_by)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    d.banco_codigo,
                    d.cuenta_bancaria_id,
                    d.nombre,
                    d.patron,
                    d.tipo_match,
                    d.tipo_movimiento,
                    d.signo,
                    d.tipo_remesa_id,
                    d.concepto_limpio,
                    d.cod_cta,
                    d.prioridad,
                    d.activo,
                    req.user?.id || null
                ]
            );

            const [[saved]] = await conn.query(
                'SELECT * FROM conciliacion_reglas_clasificacion WHERE id = ?',
                [ins.insertId]
            );

            await recordBankAudit(conn, {
                cuentaBancariaId: d.cuenta_bancaria_id,
                entidad: 'conciliacion_reglas',
                entidadId: ins.insertId,
                accion: 'CREATE_REGLA',
                user: req.user,
                ipAddress: req.ip,
                after: d
            });

            return { id: ins.insertId, regla: saved || { id: ins.insertId, ...d } };
        });

        if (txResult.errorStatus) {
            return res.status(txResult.errorStatus).json(txResult.errorBody);
        }

        emitBankUpdate(req.io, 'conciliacion_reglas_updated', {
            id: txResult.id,
            accion: 'CREATE',
            actor_user_id: req.user?.id || null
        });

        res.status(201).json({
            id: txResult.id,
            message: 'Regla de autoclasificación creada exitosamente.',
            regla: txResult.regla
        });
    } catch (error) {
        sendSafeError(res, error, 'Error al crear regla de autoclasificación');
    }
});

router.put('/reglas/:id', authenticateToken, requirePermission(conciliacionReglasManagePerms), async (req, res) => {
    const ruleId = parseInt(req.params.id, 10);
    if (!Number.isInteger(ruleId) || ruleId <= 0) {
        return res.status(400).json({ message: 'ID de regla inválido.' });
    }

    try {
        const txResult = await dbModule.withTransaction(async (conn) => {
            const [[existing]] = await conn.query(
                'SELECT * FROM conciliacion_reglas_clasificacion WHERE id = ? FOR UPDATE',
                [ruleId]
            );
            if (!existing) {
                return { errorStatus: 404, errorBody: { message: 'Regla de autoclasificación no encontrada.' } };
            }

            const validated = await validateAndNormalizeReglaPayload(conn, req.body || {}, existing);
            if (validated.errorStatus) return validated;
            const d = validated.data;

            await conn.query(
                `UPDATE conciliacion_reglas_clasificacion
                 SET banco_codigo = ?, cuenta_bancaria_id = ?, nombre = ?, patron = ?, tipo_match = ?,
                     tipo_movimiento = ?, signo = ?, tipo_remesa_id = ?, concepto_limpio = ?,
                     cod_cta = ?, prioridad = ?, activo = ?
                 WHERE id = ?`,
                [
                    d.banco_codigo,
                    d.cuenta_bancaria_id,
                    d.nombre,
                    d.patron,
                    d.tipo_match,
                    d.tipo_movimiento,
                    d.signo,
                    d.tipo_remesa_id,
                    d.concepto_limpio,
                    d.cod_cta,
                    d.prioridad,
                    d.activo,
                    ruleId
                ]
            );

            const [[updated]] = await conn.query(
                'SELECT * FROM conciliacion_reglas_clasificacion WHERE id = ?',
                [ruleId]
            );

            await recordBankAudit(conn, {
                cuentaBancariaId: d.cuenta_bancaria_id,
                entidad: 'conciliacion_reglas',
                entidadId: ruleId,
                accion: 'UPDATE_REGLA',
                user: req.user,
                ipAddress: req.ip,
                before: existing,
                after: d
            });

            return { id: ruleId, regla: updated || { id: ruleId, ...d } };
        });

        if (txResult.errorStatus) {
            return res.status(txResult.errorStatus).json(txResult.errorBody);
        }

        emitBankUpdate(req.io, 'conciliacion_reglas_updated', {
            id: ruleId,
            accion: 'UPDATE',
            actor_user_id: req.user?.id || null
        });

        res.json({
            id: ruleId,
            message: 'Regla de autoclasificación actualizada exitosamente.',
            regla: txResult.regla
        });
    } catch (error) {
        sendSafeError(res, error, 'Error al actualizar regla de autoclasificación');
    }
});

router.delete('/reglas/:id', authenticateToken, requirePermission(conciliacionReglasManagePerms), async (req, res) => {
    const ruleId = parseInt(req.params.id, 10);
    if (!Number.isInteger(ruleId) || ruleId <= 0) {
        return res.status(400).json({ message: 'ID de regla inválido.' });
    }

    try {
        const txResult = await dbModule.withTransaction(async (conn) => {
            const [[existing]] = await conn.query(
                'SELECT * FROM conciliacion_reglas_clasificacion WHERE id = ? FOR UPDATE',
                [ruleId]
            );
            if (!existing) {
                return { errorStatus: 404, errorBody: { message: 'Regla de autoclasificación no encontrada.' } };
            }

            await conn.query('DELETE FROM conciliacion_reglas_clasificacion WHERE id = ?', [ruleId]);

            await recordBankAudit(conn, {
                cuentaBancariaId: existing.cuenta_bancaria_id || null,
                entidad: 'conciliacion_reglas',
                entidadId: ruleId,
                accion: 'DELETE_REGLA',
                user: req.user,
                ipAddress: req.ip,
                before: existing
            });

            return { id: ruleId };
        });

        if (txResult.errorStatus) {
            return res.status(txResult.errorStatus).json(txResult.errorBody);
        }

        emitBankUpdate(req.io, 'conciliacion_reglas_updated', {
            id: ruleId,
            accion: 'DELETE',
            actor_user_id: req.user?.id || null
        });

        res.json({ message: 'Regla eliminada exitosamente.', id: ruleId });
    } catch (error) {
        sendSafeError(res, error, 'Error al eliminar regla de autoclasificación');
    }
});

module.exports = router;

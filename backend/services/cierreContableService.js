const {
    round2,
    parseStrictDBDate,
    normalizeMovementDirection,
    recordBankAudit
} = require('./bancosIntegrityService');
const { normalizeConceptText } = require('./conceptosPredictivosService');
const { validateClassificationRulePattern } = require('./bankStatementParserService');
const { getElSalvadorTodayYMD } = require('../utils/dateSv');

function createServiceError(message, statusCode = 400, details = null) {
    const err = new Error(message);
    err.statusCode = statusCode;
    if (details !== null && details !== undefined) {
        err.details = details;
    }
    return err;
}

function normalizeCodCta(val) {
    if (val === null || val === undefined) return null;
    const clean = String(val).trim();
    if (!clean) return null;
    return clean.slice(0, 50);
}

function normalizeAsignacionesMap(raw) {
    const map = new Map();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return map;
    }
    for (const [key, val] of Object.entries(raw)) {
        const cleanKey = String(key || '').trim().toUpperCase();
        const cleanVal = normalizeCodCta(val);
        if (cleanKey && cleanVal) {
            map.set(cleanKey, cleanVal);
        }
    }
    return map;
}

function resolveAssignedCodCta(asignacionesMap, origenTipo, id) {
    if (!asignacionesMap || asignacionesMap.size === 0) return null;
    const prefixedKey = `${String(origenTipo || 'MOV').toUpperCase()}:${id}`;
    if (asignacionesMap.has(prefixedKey)) {
        return asignacionesMap.get(prefixedKey);
    }
    if (String(origenTipo || 'MOV').toUpperCase() === 'MOV' && asignacionesMap.has(String(id))) {
        return asignacionesMap.get(String(id));
    }
    return null;
}

function getRuleSpecificityTier(rule, cuentaId, bancoCodigo) {
    if (
        cuentaId &&
        rule.cuenta_bancaria_id !== null &&
        rule.cuenta_bancaria_id !== undefined &&
        Number(rule.cuenta_bancaria_id) === Number(cuentaId)
    ) {
        return 3;
    }
    if (
        bancoCodigo &&
        rule.banco_codigo &&
        String(rule.banco_codigo).trim().toUpperCase() === String(bancoCodigo).trim().toUpperCase()
    ) {
        return 2;
    }
    return 1;
}

function isRuleScopeCompatible(rule, cuentaId, bancoCodigo) {
    if (rule.cuenta_bancaria_id !== null && rule.cuenta_bancaria_id !== undefined) {
        if (Number(rule.cuenta_bancaria_id) !== Number(cuentaId)) return false;
    }
    if (rule.banco_codigo && String(rule.banco_codigo).trim() !== '') {
        if (!bancoCodigo) return false;
        if (String(rule.banco_codigo).trim().toUpperCase() !== String(bancoCodigo).trim().toUpperCase()) {
            return false;
        }
    }
    return true;
}

function isRuleDirectionCompatible(rule, direction) {
    const movDir = String(direction || '').toUpperCase();
    const rMov = String(rule?.tipo_movimiento || 'AMBOS').trim().toUpperCase();
    const rSigno = String(rule?.signo || 'CUALQUIERA').trim().toUpperCase();
    if (rMov !== 'AMBOS' && rMov !== movDir) return false;
    if (rSigno !== 'CUALQUIERA' && rSigno !== 'AMBOS' && rSigno !== movDir) return false;
    return true;
}

function matchClassificationRule(rawText, rule) {
    const patronRaw = String(rule?.patron ?? '').trim();
    if (!patronRaw) return false;

    const text = String(rawText || '').trim();
    if (!text) return false;

    const textUpper = text.toUpperCase();
    const textNorm = normalizeConceptText(text);
    const patronUpper = patronRaw.toUpperCase();
    const patronNorm = normalizeConceptText(patronRaw);
    const matchType = String(rule?.tipo_match || 'CONTAINS').trim().toUpperCase();

    if (matchType === 'CONTAINS') {
        return textUpper.includes(patronUpper) || (patronNorm ? textNorm.includes(patronNorm) : false);
    }
    if (matchType === 'STARTS_WITH') {
        return textUpper.startsWith(patronUpper) || (patronNorm ? textNorm.startsWith(patronNorm) : false);
    }
    if (matchType === 'EXACT') {
        return textUpper === patronUpper || (patronNorm ? textNorm === patronNorm : false);
    }
    if (matchType === 'REGEX') {
        const check = validateClassificationRulePattern(patronRaw, 'REGEX');
        if (!check.valid || !check.regex) return false;
        try {
            return check.regex.test(text.slice(0, 500));
        } catch (_) {
            return false;
        }
    }
    return false;
}

function findSuggestedCodCtaFromRules(mov, reglas, cuentaId, bancoCodigo) {
    if (!Array.isArray(reglas) || reglas.length === 0) return null;
    const rawSearchText = [mov.concepto, mov.beneficiario, mov.documento].filter(Boolean).join(' ').trim();
    if (!rawSearchText) return null;

    const candidates = [];
    for (const rule of reglas) {
        const ruleCodCta = normalizeCodCta(rule?.cod_cta);
        if (!ruleCodCta) continue;
        if (rule.activo !== undefined && !Number(rule.activo)) continue;
        if (!isRuleScopeCompatible(rule, cuentaId, bancoCodigo)) continue;
        if (!isRuleDirectionCompatible(rule, mov.tipo)) continue;
        if (!matchClassificationRule(rawSearchText, rule)) continue;

        candidates.push({
            rule,
            cod_cta: ruleCodCta,
            tier: getRuleSpecificityTier(rule, cuentaId, bancoCodigo),
            prioridad: Number(rule.prioridad ?? 100),
            id: Number(rule.id || 0)
        });
    }

    if (candidates.length === 0) return null;
    candidates.sort((a, b) => {
        if (b.tier !== a.tier) return b.tier - a.tier;
        if (a.prioridad !== b.prioridad) return a.prioridad - b.prioridad;
        return a.id - b.id;
    });

    const best = candidates[0];
    return {
        cod_cta: best.cod_cta,
        origen: 'regla_clasificacion',
        fuente_id: best.rule.id || null,
        fuente_nombre: best.rule.nombre || best.rule.patron || 'Regla de clasificación'
    };
}

function findSuggestedCodCtaFromCatalogo(mov, catalogo, empresaId, bancoCodigo) {
    if (!Array.isArray(catalogo) || catalogo.length === 0) return null;
    const conceptNorm = normalizeConceptText(mov.concepto || '');
    if (!conceptNorm) return null;

    let bestMatch = null;
    let bestScore = -1;

    for (const item of catalogo) {
        const itemCodCta = normalizeCodCta(item?.cod_cta);
        if (!itemCodCta) continue;
        if (item.activo !== undefined && !Number(item.activo)) continue;

        const itemMov = String(item.tipo_movimiento || 'AMBOS').trim().toUpperCase();
        if (itemMov !== 'AMBOS' && itemMov !== mov.tipo) continue;

        if (item.empresa_id !== null && item.empresa_id !== undefined && empresaId && Number(item.empresa_id) !== Number(empresaId)) {
            continue;
        }
        if (item.banco_codigo && bancoCodigo && String(item.banco_codigo).trim().toUpperCase() !== String(bancoCodigo).trim().toUpperCase()) {
            continue;
        }

        const descNorm = item.descripcion_norm
            ? normalizeConceptText(item.descripcion_norm)
            : normalizeConceptText(item.descripcion || '');
        if (!descNorm) continue;

        let matchScore = 0;
        if (descNorm === conceptNorm) {
            matchScore = 100;
        } else if (descNorm.length >= 5 && conceptNorm.includes(descNorm)) {
            matchScore = 75;
        } else if (conceptNorm.length >= 5 && descNorm.includes(conceptNorm)) {
            matchScore = 65;
        } else if (item.palabras_clave) {
            const kws = String(item.palabras_clave)
                .split(/[,;|]+/)
                .map((k) => normalizeConceptText(k))
                .filter((k) => k.length >= 3);
            if (kws.length > 0 && kws.some((k) => conceptNorm.includes(k))) {
                matchScore = 55;
            }
        }

        if (matchScore <= 0) continue;

        const scopeBonus = (item.empresa_id ? 3 : 0) + (item.banco_codigo ? 2 : 0);
        const usageBonus = Math.min(20, Number(item.usos_count || 0) * 0.25);
        const totalScore = matchScore + scopeBonus + usageBonus;

        if (totalScore > bestScore) {
            bestScore = totalScore;
            bestMatch = {
                cod_cta: itemCodCta,
                origen: 'catalogo_conceptos',
                fuente_id: item.id || null,
                fuente_nombre: `${item.codigo ? `${item.codigo} - ` : ''}${item.descripcion || descNorm}`
            };
        }
    }

    return bestMatch;
}

function suggestCodCtaForMovement(mov, { reglas, catalogo, cuentaId, empresaId, bancoCodigo }) {
    const fromRule = findSuggestedCodCtaFromRules(mov, reglas, cuentaId, bancoCodigo);
    if (fromRule) return fromRule;
    return findSuggestedCodCtaFromCatalogo(mov, catalogo, empresaId, bancoCodigo);
}

function validatePreviewParams(params = {}) {
    const cuentaId = parseInt(params.cuenta_bancaria_id, 10);
    if (!Number.isInteger(cuentaId) || cuentaId <= 0) {
        throw createServiceError('El campo cuenta_bancaria_id es requerido y debe ser un entero positivo.', 400);
    }

    const fechaDesde = parseStrictDBDate(params.fecha_desde);
    const fechaHasta = parseStrictDBDate(params.fecha_hasta);
    if (!fechaDesde || !fechaHasta) {
        throw createServiceError('Los parámetros fecha_desde y fecha_hasta son requeridos en formato YYYY-MM-DD válido.', 400);
    }
    if (fechaDesde > fechaHasta) {
        throw createServiceError('La fecha_desde no puede ser mayor que fecha_hasta.', 400);
    }

    return { cuentaId, fechaDesde, fechaHasta };
}

async function safeQueryRows(connOrPool, sql, params = []) {
    try {
        const [rows] = await connOrPool.query(sql, params);
        return Array.isArray(rows) ? rows : [];
    } catch (err) {
        if (err && (err.code === 'ER_NO_SUCH_TABLE' || err.errno === 1146)) {
            return [];
        }
        throw err;
    }
}

async function runInTransaction(pool, callback) {
    if (!pool || typeof pool.query !== 'function') {
        throw createServiceError('Conexión de base de datos no disponible.', 500);
    }
    if (typeof pool.getConnection === 'function') {
        const conn = await pool.getConnection();
        try {
            if (typeof conn.beginTransaction === 'function') {
                await conn.beginTransaction();
            }
            const result = await callback(conn);
            if (typeof conn.commit === 'function') {
                await conn.commit();
            }
            return result;
        } catch (err) {
            if (typeof conn.rollback === 'function') {
                try {
                    await conn.rollback();
                } catch (_) {
                    // Ignorar error secundario en rollback
                }
            }
            throw err;
        } finally {
            if (typeof conn.release === 'function') {
                conn.release();
            }
        }
    }

    // Si ya se recibió una conexión transaccional activa (sin getConnection), ejecutar dentro de la transacción existente.
    return callback(pool);
}

async function buildPrePartidasPreviewInternal(connOrPool, params = {}, options = {}) {
    if (!connOrPool || typeof connOrPool.query !== 'function') {
        throw createServiceError('Conexión de base de datos no disponible.', 500);
    }

    const { cuentaId, fechaDesde, fechaHasta } = validatePreviewParams(params);
    const forUpdate = Boolean(options.forUpdate);
    const lockClause = forUpdate ? ' FOR UPDATE' : '';
    const asignacionesMap = normalizeAsignacionesMap(params.asignaciones_cod_cta);

    const [ctaRows] = await connOrPool.query(
        `SELECT cb.id, cb.empresa_id, cb.banco_id, cb.numero, cb.numero AS numero_cuenta,
                cb.nombre, cb.cod_cta, cb.activa,
                b.codigo AS banco_codigo, b.descripcion AS banco_nombre,
                e.codigo AS empresa_codigo, e.nombre AS empresa_nombre
         FROM cuentas_bancarias cb
         LEFT JOIN bancos b ON cb.banco_id = b.id
         LEFT JOIN empresas e ON cb.empresa_id = e.id
         WHERE cb.id = ?
         LIMIT 1${lockClause}`,
        [cuentaId]
    );
    const cta = Array.isArray(ctaRows) ? ctaRows[0] : null;
    if (!cta) {
        throw createServiceError('Cuenta bancaria no encontrada.', 404);
    }

    const codCtaBanco = normalizeCodCta(cta.cod_cta);

    const [movRowsRaw] = await connOrPool.query(
        `SELECT m.id, m.empresa_id, m.cuenta_bancaria_id, m.fecha, m.fecha_aplicado,
                m.documento, m.concepto, m.monto, m.cargo, m.abono,
                m.tipo_remesa_id, m.cod_cta, m.num_partida, m.es_contabilizado,
                tr.codigo AS cod_remesa, tr.descripcion AS tipo_remesa_desc
         FROM movimientos_bancarios m
         LEFT JOIN tipos_remesas tr ON m.tipo_remesa_id = tr.id
         WHERE m.cuenta_bancaria_id = ?
           AND m.deleted_at IS NULL
           AND m.fecha_aplicado IS NOT NULL
           AND COALESCE(m.es_contabilizado, 0) = 0
           AND m.fecha BETWEEN ? AND ?
         ORDER BY m.fecha ASC, m.id ASC${lockClause}`,
        [cuentaId, fechaDesde, fechaHasta]
    );

    const chqRowsRaw = await safeQueryRows(
        connOrPool,
        `SELECT ch.id, ch.empresa_id, ch.cuenta_bancaria_id, ch.fecha, ch.fecha_aplicado,
                ch.cheque, ch.llave, ch.valor, ch.a_nombre, ch.concepto,
                ch.num_partida, ch.es_contabilizado
         FROM cheques ch
         WHERE ch.cuenta_bancaria_id = ?
           AND ch.deleted_at IS NULL
           AND ch.cheque_anulado = FALSE
           AND ch.fue_noemitido = FALSE
           AND ch.es_reservado = FALSE
           AND ch.fecha_aplicado IS NOT NULL
           AND COALESCE(ch.es_contabilizado, 0) = 0
           AND ch.fecha BETWEEN ? AND ?
         ORDER BY ch.fecha ASC, ch.id ASC${lockClause}`,
        [cuentaId, fechaDesde, fechaHasta]
    );

    const reglasRows = await safeQueryRows(
        connOrPool,
        `SELECT id, banco_codigo, cuenta_bancaria_id, nombre, patron, tipo_match,
                tipo_movimiento, signo, tipo_remesa_id, concepto_limpio, cod_cta, prioridad, activo
         FROM conciliacion_reglas_clasificacion
         WHERE activo = 1
           AND cod_cta IS NOT NULL
           AND TRIM(cod_cta) <> ''
         ORDER BY prioridad ASC, id ASC
         LIMIT 500`
    );

    const catalogoRows = await safeQueryRows(
        connOrPool,
        `SELECT id, codigo, descripcion, descripcion_norm, empresa_id, banco_codigo,
                tipo_movimiento, tipo_remesa_id, cod_cta, palabras_clave, usos_count, activo
         FROM catalogo_conceptos
         WHERE activo = 1
           AND cod_cta IS NOT NULL
           AND TRIM(cod_cta) <> ''
         ORDER BY usos_count DESC, id ASC
         LIMIT 1000`
    );

    const movimientosNormalizados = [];

    for (const m of (Array.isArray(movRowsRaw) ? movRowsRaw : [])) {
        const abonoVal = round2(m.abono || 0);
        const cargoVal = round2(m.cargo || 0);
        let tipoMov = 'ABONO';
        let montoMov = 0;

        if (abonoVal > 0 && cargoVal <= 0) {
            tipoMov = 'ABONO';
            montoMov = abonoVal;
        } else if (cargoVal > 0 && abonoVal <= 0) {
            tipoMov = 'CARGO';
            montoMov = cargoVal;
        } else if (abonoVal > 0 && cargoVal > 0) {
            tipoMov = abonoVal >= cargoVal ? 'ABONO' : 'CARGO';
            montoMov = round2(Math.max(abonoVal, cargoVal));
        } else {
            montoMov = round2(m.monto || 0);
            tipoMov = normalizeMovementDirection({
                cod_remesa: m.cod_remesa,
                descripcion: m.concepto
            });
        }

        if (montoMov <= 0) continue;

        movimientosNormalizados.push({
            origen_tipo: 'MOV',
            id: Number(m.id),
            key: `MOV:${Number(m.id)}`,
            fecha: parseStrictDBDate(m.fecha),
            fecha_aplicado: parseStrictDBDate(m.fecha_aplicado),
            documento: String(m.documento || '').trim(),
            concepto: String(m.concepto || '').trim(),
            beneficiario: null,
            cod_remesa: m.cod_remesa || null,
            tipo_remesa_desc: m.tipo_remesa_desc || null,
            tipo: tipoMov,
            monto: montoMov,
            cod_cta_original: normalizeCodCta(m.cod_cta)
        });
    }

    for (const ch of (Array.isArray(chqRowsRaw) ? chqRowsRaw : [])) {
        const montoVal = round2(ch.valor || 0);
        if (montoVal <= 0) continue;

        const docNum = ch.cheque ? String(ch.cheque).trim() : String(ch.llave || '').trim();
        movimientosNormalizados.push({
            origen_tipo: 'CK',
            id: Number(ch.id),
            key: `CK:${Number(ch.id)}`,
            fecha: parseStrictDBDate(ch.fecha),
            fecha_aplicado: parseStrictDBDate(ch.fecha_aplicado),
            documento: docNum ? `CHQ ${docNum}` : 'CHEQUE',
            concepto: String(ch.concepto || (ch.a_nombre ? `CHEQUE A FAVOR DE ${ch.a_nombre}` : 'CHEQUE')).trim(),
            beneficiario: ch.a_nombre ? String(ch.a_nombre).trim() : null,
            cod_remesa: 'CH',
            tipo_remesa_desc: 'CHEQUE',
            tipo: 'CARGO',
            monto: montoVal,
            cod_cta_original: null
        });
    }

    movimientosNormalizados.sort((a, b) => {
        const cmp = String(a.fecha || '').localeCompare(String(b.fecha || ''));
        if (cmp !== 0) return cmp;
        if (a.origen_tipo !== b.origen_tipo) return a.origen_tipo === 'MOV' ? -1 : 1;
        return a.id - b.id;
    });

    const movimientos = [];
    const lineas = [];
    const movimientosSinCodCta = [];
    let totalDebe = 0;
    let totalHaber = 0;
    let lineNo = 1;

    for (const item of movimientosNormalizados) {
        const manualCodCta = resolveAssignedCodCta(asignacionesMap, item.origen_tipo, item.id);
        let effectiveCodCta = manualCodCta || item.cod_cta_original || null;
        let codCtaOrigen = manualCodCta
            ? 'manual'
            : (item.cod_cta_original ? 'movimiento' : null);
        let sugerencia = null;

        if (!effectiveCodCta) {
            sugerencia = suggestCodCtaForMovement(item, {
                reglas: reglasRows,
                catalogo: catalogoRows,
                cuentaId,
                empresaId: cta.empresa_id,
                bancoCodigo: cta.banco_codigo
            });
            if (sugerencia && sugerencia.cod_cta) {
                effectiveCodCta = sugerencia.cod_cta;
                codCtaOrigen = sugerencia.origen;
            }
        }

        const movSummary = {
            ...item,
            cod_cta: effectiveCodCta,
            cod_cta_sugerida: sugerencia ? sugerencia.cod_cta : null,
            cod_cta_origen: codCtaOrigen,
            sugerencia_fuente: sugerencia ? sugerencia.fuente_nombre : null,
            falta_cod_cta: !effectiveCodCta
        };
        movimientos.push(movSummary);

        if (!effectiveCodCta) {
            movimientosSinCodCta.push({
                key: item.key,
                origen_tipo: item.origen_tipo,
                id: item.id,
                fecha: item.fecha,
                fecha_aplicado: item.fecha_aplicado,
                documento: item.documento,
                concepto: item.concepto,
                tipo: item.tipo,
                monto: item.monto
            });
        }

        if (item.tipo === 'ABONO') {
            lineas.push({
                line_no: lineNo++,
                key: item.key,
                origen_tipo: item.origen_tipo,
                movimiento_id: item.id,
                fecha: item.fecha,
                fecha_aplicado: item.fecha_aplicado,
                documento: item.documento,
                concepto: item.concepto,
                tipo_movimiento: 'ABONO',
                rol: 'BANCO',
                cod_cta: codCtaBanco,
                cod_cta_original: codCtaBanco,
                cod_cta_origen: codCtaBanco ? 'cuenta_bancaria' : null,
                sugerencia_fuente: null,
                debe: item.monto,
                haber: 0,
                editable_cod_cta: false,
                falta_cod_cta: !codCtaBanco
            });
            lineas.push({
                line_no: lineNo++,
                key: item.key,
                origen_tipo: item.origen_tipo,
                movimiento_id: item.id,
                fecha: item.fecha,
                fecha_aplicado: item.fecha_aplicado,
                documento: item.documento,
                concepto: item.concepto,
                tipo_movimiento: 'ABONO',
                rol: 'CONTRAPARTIDA',
                cod_cta: effectiveCodCta,
                cod_cta_original: item.cod_cta_original,
                cod_cta_origen: codCtaOrigen,
                sugerencia_fuente: sugerencia ? sugerencia.fuente_nombre : null,
                debe: 0,
                haber: item.monto,
                editable_cod_cta: true,
                falta_cod_cta: !effectiveCodCta
            });
        } else {
            lineas.push({
                line_no: lineNo++,
                key: item.key,
                origen_tipo: item.origen_tipo,
                movimiento_id: item.id,
                fecha: item.fecha,
                fecha_aplicado: item.fecha_aplicado,
                documento: item.documento,
                concepto: item.concepto,
                tipo_movimiento: 'CARGO',
                rol: 'CONTRAPARTIDA',
                cod_cta: effectiveCodCta,
                cod_cta_original: item.cod_cta_original,
                cod_cta_origen: codCtaOrigen,
                sugerencia_fuente: sugerencia ? sugerencia.fuente_nombre : null,
                debe: item.monto,
                haber: 0,
                editable_cod_cta: true,
                falta_cod_cta: !effectiveCodCta
            });
            lineas.push({
                line_no: lineNo++,
                key: item.key,
                origen_tipo: item.origen_tipo,
                movimiento_id: item.id,
                fecha: item.fecha,
                fecha_aplicado: item.fecha_aplicado,
                documento: item.documento,
                concepto: item.concepto,
                tipo_movimiento: 'CARGO',
                rol: 'BANCO',
                cod_cta: codCtaBanco,
                cod_cta_original: codCtaBanco,
                cod_cta_origen: codCtaBanco ? 'cuenta_bancaria' : null,
                sugerencia_fuente: null,
                debe: 0,
                haber: item.monto,
                editable_cod_cta: false,
                falta_cod_cta: !codCtaBanco
            });
        }

        totalDebe = round2(totalDebe + item.monto);
        totalHaber = round2(totalHaber + item.monto);
    }

    const diferencia = round2(totalDebe - totalHaber);
    const cuadra = Math.abs(diferencia) < 0.01;
    const cuentaSinCodCta = !codCtaBanco;
    const puedeContabilizar = (
        movimientos.length > 0 &&
        cuadra &&
        movimientosSinCodCta.length === 0 &&
        !cuentaSinCodCta
    );

    return {
        cuenta: {
            id: Number(cta.id),
            empresa_id: cta.empresa_id ? Number(cta.empresa_id) : null,
            empresa_codigo: cta.empresa_codigo || null,
            empresa_nombre: cta.empresa_nombre || null,
            banco_id: cta.banco_id ? Number(cta.banco_id) : null,
            banco_codigo: cta.banco_codigo || null,
            banco_nombre: cta.banco_nombre || 'BANCO',
            numero: cta.numero || cta.numero_cuenta || '',
            numero_cuenta: cta.numero_cuenta || cta.numero || '',
            nombre: cta.nombre || '',
            cod_cta: codCtaBanco
        },
        fecha_desde: fechaDesde,
        fecha_hasta: fechaHasta,
        total_movimientos: movimientos.length,
        total_lineas: lineas.length,
        total_debe: totalDebe,
        total_haber: totalHaber,
        diferencia,
        cuadra,
        cuenta_sin_cod_cta: cuentaSinCodCta,
        puede_contabilizar: puedeContabilizar,
        movimientos_sin_cod_cta: movimientosSinCodCta,
        movimientos,
        lineas
    };
}

/**
 * Construye la vista previa balanceada (Debe/Haber) de pre-partidas contables
 * para movimientos conciliados y no contabilizados de una cuenta en un rango de fechas.
 */
async function buildPrePartidasPreview(pool, params = {}) {
    return buildPrePartidasPreviewInternal(pool, params, { forUpdate: false });
}

async function generateCorrelativeNumPartida(conn, fechaHasta) {
    const baseYmd = (fechaHasta || getElSalvadorTodayYMD()).replace(/-/g, '');
    const prefix = `PP-${baseYmd}-`;
    const [existingRows] = await conn.query(
        `SELECT num_partida
         FROM contabilidad_prepartidas
         WHERE num_partida LIKE ?
         ORDER BY LENGTH(num_partida) DESC, num_partida DESC
         LIMIT 20 FOR UPDATE`,
        [`${prefix}%`]
    );

    let maxSeq = 0;
    for (const r of (Array.isArray(existingRows) ? existingRows : [])) {
        const str = String(r.num_partida || '').trim();
        if (str.startsWith(prefix)) {
            const tail = str.slice(prefix.length);
            if (/^\d+$/.test(tail)) {
                const n = parseInt(tail, 10);
                if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
            }
        }
    }

    return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
}

/**
 * Contabiliza de forma atómica un lote de pre-partida contable:
 * revalida cuentas contables y cuadre, actualiza movimientos/cheques,
 * inserta en contabilidad_prepartidas y deja auditoría detallada.
 */
async function contabilizarPrePartida(pool, {
    cuenta_bancaria_id,
    fecha_desde,
    fecha_hasta,
    num_partida = null,
    asignaciones_cod_cta = null,
    user = null,
    ipAddress = null
} = {}) {
    const requestedNumPartida = num_partida ? String(num_partida).trim().toUpperCase().slice(0, 50) : null;

    return runInTransaction(pool, async (conn) => {
        const preview = await buildPrePartidasPreviewInternal(
            conn,
            { cuenta_bancaria_id, fecha_desde, fecha_hasta, asignaciones_cod_cta },
            { forUpdate: true }
        );

        if (preview.total_movimientos === 0) {
            throw createServiceError('No hay movimientos conciliados pendientes de contabilizar en el rango indicado.', 400);
        }
        if (preview.cuenta_sin_cod_cta) {
            throw createServiceError(
                'La cuenta bancaria seleccionada no tiene asignada una cuenta contable (cod_cta). Configúrela primero en Cuentas Bancarias.',
                400
            );
        }
        if (preview.movimientos_sin_cod_cta.length > 0) {
            throw createServiceError(
                `Faltan cuentas contables (cod_cta) en ${preview.movimientos_sin_cod_cta.length} movimiento(s). Complete todas las cuentas antes de contabilizar.`,
                400,
                { movimientos_sin_cod_cta: preview.movimientos_sin_cod_cta }
            );
        }
        if (!preview.cuadra) {
            throw createServiceError(
                `La pre-partida no cuadra: Debe=${preview.total_debe.toFixed(2)}, Haber=${preview.total_haber.toFixed(2)}.`,
                400
            );
        }

        let finalNumPartida = requestedNumPartida;
        if (finalNumPartida) {
            const [dupRows] = await conn.query(
                'SELECT id FROM contabilidad_prepartidas WHERE num_partida = ? LIMIT 1 FOR UPDATE',
                [finalNumPartida]
            );
            if (Array.isArray(dupRows) && dupRows.length > 0) {
                throw createServiceError(`El número de partida '${finalNumPartida}' ya existe.`, 409);
            }
        } else {
            finalNumPartida = await generateCorrelativeNumPartida(conn, preview.fecha_hasta);
        }

        const movItems = preview.movimientos.filter((m) => m.origen_tipo === 'MOV');
        const chqItems = preview.movimientos.filter((m) => m.origen_tipo === 'CK');

        for (const mov of movItems) {
            await conn.query(
                `UPDATE movimientos_bancarios
                 SET cod_cta = ?, num_partida = ?, es_contabilizado = 1
                 WHERE id = ? AND cuenta_bancaria_id = ? AND deleted_at IS NULL AND COALESCE(es_contabilizado, 0) = 0`,
                [mov.cod_cta, finalNumPartida, mov.id, preview.cuenta.id]
            );
        }

        for (const chq of chqItems) {
            await conn.query(
                `UPDATE cheques
                 SET num_partida = ?, es_contabilizado = 1
                 WHERE id = ? AND cuenta_bancaria_id = ? AND deleted_at IS NULL AND COALESCE(es_contabilizado, 0) = 0`,
                [finalNumPartida, chq.id, preview.cuenta.id]
            );
        }

        const detallePayload = {
            num_partida: finalNumPartida,
            cuenta: preview.cuenta,
            periodo: {
                fecha_desde: preview.fecha_desde,
                fecha_hasta: preview.fecha_hasta
            },
            totales: {
                total_debe: preview.total_debe,
                total_haber: preview.total_haber,
                total_movimientos: preview.total_movimientos,
                total_lineas: preview.total_lineas
            },
            movimientos: preview.movimientos,
            lineas: preview.lineas
        };

        const [insertRes] = await conn.query(
            `INSERT INTO contabilidad_prepartidas
                (num_partida, cuenta_bancaria_id, fecha_desde, fecha_hasta,
                 total_debe, total_haber, total_movimientos, estado, detalle_json, created_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'CONTABILIZADA', ?, ?)`,
            [
                finalNumPartida,
                preview.cuenta.id,
                preview.fecha_desde,
                preview.fecha_hasta,
                preview.total_debe,
                preview.total_haber,
                preview.total_movimientos,
                JSON.stringify(detallePayload),
                user?.id || null
            ]
        );

        const prePartidaId = insertRes?.insertId || null;

        await recordBankAudit(conn, {
            cuentaBancariaId: preview.cuenta.id,
            entidad: 'contabilidad_prepartidas',
            entidadId: prePartidaId || finalNumPartida,
            accion: 'CONTABILIZAR_PREPARTIDA',
            user,
            ipAddress,
            motivo: `Contabilización de pre-partida ${finalNumPartida} (${preview.fecha_desde} a ${preview.fecha_hasta})`,
            before: {
                movimientos_ids: movItems.map((m) => m.id),
                cheques_ids: chqItems.map((c) => c.id),
                es_contabilizado: 0
            },
            after: {
                id: prePartidaId,
                num_partida: finalNumPartida,
                es_contabilizado: 1,
                total_debe: preview.total_debe,
                total_haber: preview.total_haber,
                total_movimientos: preview.total_movimientos
            },
            metadata: {
                fecha_desde: preview.fecha_desde,
                fecha_hasta: preview.fecha_hasta,
                asignaciones_manuales: movItems.filter((m) => m.cod_cta_origen === 'manual').length + chqItems.filter((c) => c.cod_cta_origen === 'manual').length
            }
        });

        return {
            ok: true,
            prepartida: {
                id: prePartidaId,
                num_partida: finalNumPartida,
                cuenta_bancaria_id: preview.cuenta.id,
                fecha_desde: preview.fecha_desde,
                fecha_hasta: preview.fecha_hasta,
                total_debe: preview.total_debe,
                total_haber: preview.total_haber,
                total_movimientos: preview.total_movimientos,
                estado: 'CONTABILIZADA'
            },
            detalle: detallePayload
        };
    });
}

/**
 * Lista el historial de pre-partidas contabilizadas en contabilidad_prepartidas.
 */
async function listHistorialPrePartidas(pool, { cuenta_bancaria_id = null, limit = 50 } = {}) {
    if (!pool || typeof pool.query !== 'function') {
        throw createServiceError('Conexión de base de datos no disponible.', 500);
    }

    const safeLimit = Math.min(200, Math.max(1, parseInt(limit, 10) || 50));
    const whereClauses = [];
    const params = [];

    if (cuenta_bancaria_id !== null && cuenta_bancaria_id !== undefined && cuenta_bancaria_id !== '') {
        const cuentaId = parseInt(cuenta_bancaria_id, 10);
        if (!Number.isInteger(cuentaId) || cuentaId <= 0) {
            throw createServiceError('El filtro cuenta_bancaria_id debe ser un entero positivo.', 400);
        }
        whereClauses.push('cp.cuenta_bancaria_id = ?');
        params.push(cuentaId);
    }

    const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
    params.push(safeLimit);

    const rows = await safeQueryRows(
        pool,
        `SELECT cp.id, cp.num_partida, cp.cuenta_bancaria_id, cp.fecha_desde, cp.fecha_hasta,
                cp.total_debe, cp.total_haber, cp.total_movimientos, cp.estado,
                cp.detalle_json, cp.created_by, cp.created_at,
                cb.numero AS cuenta_numero, cb.nombre AS cuenta_nombre, cb.cod_cta AS cuenta_cod_cta,
                b.descripcion AS banco_nombre,
                u.username AS created_by_username, u.nombre AS created_by_nombre
         FROM contabilidad_prepartidas cp
         LEFT JOIN cuentas_bancarias cb ON cp.cuenta_bancaria_id = cb.id
         LEFT JOIN bancos b ON cb.banco_id = b.id
         LEFT JOIN users u ON cp.created_by = u.id
         ${whereSql}
         ORDER BY cp.created_at DESC, cp.id DESC
         LIMIT ?`,
        params
    );

    return rows.map((row) => {
        let detalle = null;
        if (row.detalle_json) {
            if (typeof row.detalle_json === 'string') {
                try {
                    detalle = JSON.parse(row.detalle_json);
                } catch (_) {
                    detalle = null;
                }
            } else if (typeof row.detalle_json === 'object') {
                detalle = row.detalle_json;
            }
        }
        return {
            id: Number(row.id),
            num_partida: row.num_partida,
            cuenta_bancaria_id: Number(row.cuenta_bancaria_id),
            cuenta_numero: row.cuenta_numero || '',
            cuenta_nombre: row.cuenta_nombre || '',
            cuenta_cod_cta: row.cuenta_cod_cta || null,
            banco_nombre: row.banco_nombre || 'BANCO',
            fecha_desde: parseStrictDBDate(row.fecha_desde),
            fecha_hasta: parseStrictDBDate(row.fecha_hasta),
            total_debe: round2(row.total_debe || 0),
            total_haber: round2(row.total_haber || 0),
            total_movimientos: Number(row.total_movimientos || 0),
            estado: row.estado || 'CONTABILIZADA',
            created_by: row.created_by ? Number(row.created_by) : null,
            created_by_nombre: row.created_by_nombre || row.created_by_username || null,
            created_at: row.created_at || null,
            detalle
        };
    });
}

module.exports = {
    buildPrePartidasPreview,
    contabilizarPrePartida,
    listHistorialPrePartidas,
    suggestCodCtaForMovement,
    generateCorrelativeNumPartida
};

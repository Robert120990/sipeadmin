const { signUploadUrl } = require('../../utils/uploadSigner');
const { formatDisplayDMY } = require('../../utils/dateSv');
const { parseStrictDBDate } = require('../../services/bancosIntegrityService');

const toDisplayDate = (dateVal) => {
    const formatted = formatDisplayDMY(dateVal);
    return formatted || null;
};

const withRetry = async (fn, retries = 2) => {
    try {
        return await fn();
    } catch (err) {
        if ((err.code === 'ECONNRESET' || err.code === 'PROTOCOL_CONNECTION_LOST' || err.code === 'ETIMEDOUT') && retries > 0) {
            console.warn(`[CONCILIACION] Retrying DB query due to ${err.code}...`);
            await new Promise(r => setTimeout(r, 200));
            return await withRetry(fn, retries - 1);
        }
        throw err;
    }
};

const conciliacionViewPerms = [
    'view_conciliacion_bancaria',
    'manage_conciliacion_bancaria',
    '/dashboard/bancos/conciliacion',
    'manage_movimientos',
    '/dashboard/bancos/movimientos'
];

const conciliacionManagePerms = [
    'manage_conciliacion_bancaria',
    '/dashboard/bancos/conciliacion'
];

const conciliacionReglasViewPerms = [
    ...conciliacionViewPerms,
    'manage_conciliacion_reglas'
];

const conciliacionReglasManagePerms = [
    ...conciliacionManagePerms,
    'manage_conciliacion_reglas'
];

const isNoSuchTableError = (err) => Boolean(err && (err.code === 'ER_NO_SUCH_TABLE' || err.errno === 1146));

const TRANSFER_KEYWORD_RE = /\b(TRANSFER|TRANSF|T365|TRANSFER365|TRASLADO|ENTRE CUENTAS|CTA PROPIA|CUENTA PROPIA|TFB\d+)\b/i;

const FIXED_CREDIT_REMESA_CODES = new Set(['01', 'RM', '03', 'NA']);
const FIXED_DEBIT_REMESA_CODES = new Set(['02', 'NC', 'CH']);

function resolveTipoRemesaDescripcion(tipoDoc, rawDesc, origenTipo) {
    const desc = String(rawDesc || '').trim();
    if (desc) return desc;
    const cod = String(tipoDoc || '').trim().toUpperCase();
    if (origenTipo === 'CK' || cod === 'CH' || cod === 'CK') return 'CHEQUE';
    if (cod === '01' || cod === 'RM') return 'REMESA DIARIA';
    if (cod === '02' || cod === 'NC') return 'NOTA DE CARGO';
    if (cod === '03' || cod === 'NA') return 'NOTA DE ABONO';
    if (cod === 'TR' || cod === '04') return 'TRANSFERENCIA';
    return cod || 'MOVIMIENTO';
}

function safeJsonParseValue(raw) {
    if (raw === null || raw === undefined) return null;
    if (typeof raw !== 'string') return raw;
    try {
        return JSON.parse(raw);
    } catch {
        return raw;
    }
}

function getRowDirectionValue(row) {
    if (!row) return 'ABONO';
    if (Number(row.cargo || 0) > 0 && Number(row.abono || 0) === 0) return 'CARGO';
    if (Number(row.abono || 0) > 0 && Number(row.cargo || 0) === 0) return 'ABONO';
    const rawTipo = String(row.tipo || '').trim().toUpperCase();
    return rawTipo === 'CARGO' ? 'CARGO' : 'ABONO';
}

function getYmdDayDiffLocal(ymdA, ymdB) {
    if (!ymdA || !ymdB) return 999;
    const tA = new Date(`${ymdA}T12:00:00Z`).getTime();
    const tB = new Date(`${ymdB}T12:00:00Z`).getTime();
    if (!Number.isFinite(tA) || !Number.isFinite(tB)) return 999;
    return Math.round(Math.abs(tA - tB) / (24 * 3600 * 1000));
}

async function loadTransferCounterpartsByGroups(dbOrConn, groupIds = [], excludeCuentaId = null) {
    const cleanGroups = [...new Set((groupIds || []).map(g => String(g || '').trim()).filter(Boolean))];
    const map = new Map();
    if (cleanGroups.length === 0) return map;
    try {
        const params = [...cleanGroups];
        let excludeSql = '';
        if (excludeCuentaId) {
            excludeSql = ' AND mb.cuenta_bancaria_id != ?';
            params.push(Number(excludeCuentaId));
        }
        const [rows] = await withRetry(() => dbOrConn.query(
            `SELECT mb.id, mb.transfer_group_id, mb.cuenta_bancaria_id, mb.empresa_id,
                    mb.fecha, mb.fecha_aplicado, mb.documento, mb.concepto,
                    mb.monto, mb.cargo, mb.abono, mb.es_contabilizado,
                    cb.numero AS numero_cuenta, cb.nombre AS cuenta_nombre, cb.banco_id,
                    b.descripcion AS banco_nombre,
                    e.codigo AS empresa_codigo, e.nombre AS empresa_nombre
             FROM movimientos_bancarios mb
             LEFT JOIN cuentas_bancarias cb ON mb.cuenta_bancaria_id = cb.id
             LEFT JOIN bancos b ON cb.banco_id = b.id
             LEFT JOIN empresas e ON mb.empresa_id = e.id
             WHERE mb.transfer_group_id IN (${cleanGroups.map(() => '?').join(',')})
               AND mb.deleted_at IS NULL${excludeSql}`,
            params
        ));
        for (const r of (rows || [])) {
            const gid = String(r.transfer_group_id || '').trim();
            if (!gid || map.has(gid)) continue;
            map.set(gid, {
                id: Number(r.id),
                transfer_group_id: gid,
                cuenta_bancaria_id: Number(r.cuenta_bancaria_id || 0),
                empresa_id: Number(r.empresa_id || 0),
                empresa_codigo: r.empresa_codigo || '',
                empresa_nombre: r.empresa_nombre || '',
                banco_id: r.banco_id ? Number(r.banco_id) : null,
                banco_nombre: r.banco_nombre || '',
                numero_cuenta: r.numero_cuenta || '',
                cuenta_nombre: r.cuenta_nombre || '',
                documento: r.documento || '',
                concepto: r.concepto || '',
                monto: Number(r.monto || r.cargo || r.abono || 0),
                cargo: Number(r.cargo || 0),
                abono: Number(r.abono || 0),
                direccion: getRowDirectionValue(r),
                fecha: r.fecha,
                fecha_ymd: parseStrictDBDate(r.fecha),
                fecha_display: toDisplayDate(r.fecha),
                fecha_aplicado: r.fecha_aplicado || null,
                fecha_aplicado_ymd: r.fecha_aplicado ? parseStrictDBDate(r.fecha_aplicado) : null,
                fecha_aplicado_display: r.fecha_aplicado ? toDisplayDate(r.fecha_aplicado) : null,
                conciliado: Boolean(r.fecha_aplicado),
                es_contabilizado: Boolean(r.es_contabilizado)
            });
        }
    } catch (_) {
        // Fallback seguro ante mocks parciales
    }
    return map;
}

function extractAccountMentionTokens(text) {
    const upper = String(text || '').toUpperCase();
    const pairTokens = new Set();
    const hashTokens = new Set();
    const pairMatches = [...upper.matchAll(/(?:^|\b(?:DE|DESDE)\s+|#|\b)(\d{4})\s*(?:A|PARA|HACIA|->|\/)\s*#?(\d{4})\b/g)];
    for (const pm of pairMatches) {
        pairTokens.add(pm[1]);
        pairTokens.add(pm[2]);
    }
    const hashMatches = [...upper.matchAll(/#(\d{4})\b/g)];
    for (const hm of hashMatches) {
        hashTokens.add(hm[1]);
    }
    const allTokens = new Set([...pairTokens, ...hashTokens]);
    return { pairTokens, hashTokens, allTokens };
}

function findMirrorTransferSuggestions({ cuentaId, cuentaEmpresaId, cuentaNumero = null, localMovs = [], otherMovs = [], otrasCuentasInternas = [] }) {
    const unlinkedLocal = (localMovs || []).filter(m => m && m.origen_tipo === 'MOV' && !m.transfer_group_id);
    const unlinkedOther = (otherMovs || []).filter(m =>
        m && !m.transfer_group_id && !m.deleted_at && Number(m.cuenta_bancaria_id) !== Number(cuentaId)
    );
    if (unlinkedLocal.length === 0 || unlinkedOther.length === 0) return [];

    const normDoc = (v) => String(v || '').trim().replace(/^0+/, '').toUpperCase();
    const digitsOnly = (v) => String(v || '').replace(/\D+/g, '');
    const curDigits = digitsOnly(cuentaNumero);
    const curLast4 = curDigits.length >= 4 ? curDigits.slice(-4) : null;
    const knownLast4Set = new Set();
    for (const m of unlinkedOther) {
        const d = digitsOnly(m.numero_cuenta);
        if (d.length >= 4) knownLast4Set.add(d.slice(-4));
    }
    for (const c of (otrasCuentasInternas || [])) {
        const d = digitsOnly(c.numero);
        if (d.length >= 4) knownLast4Set.add(d.slice(-4));
    }
    const usedOtherIds = new Set();
    const suggestions = [];

    for (const local of unlinkedLocal) {
        const lDir = getRowDirectionValue(local);
        const oppDir = lDir === 'CARGO' ? 'ABONO' : 'CARGO';
        const lMonto = Number(local.monto_display || local.monto || local.cargo || local.abono || 0);
        if (lMonto <= 0) continue;
        const lYmd = local.fecha_ymd || parseStrictDBDate(local.fecha);
        const lDoc = normDoc(local.documento);
        const lConcepto = String(local.concepto || '').toUpperCase();
        const lDigits = digitsOnly(lConcepto);
        const lHasKw = TRANSFER_KEYWORD_RE.test(lConcepto);
        const lMentions = extractAccountMentionTokens(lConcepto);
        const lExplicitOtherTokens = [...lMentions.allTokens].filter(tok =>
            tok !== curLast4 && knownLast4Set.has(tok)
        );

        const candidates = [];
        for (const other of unlinkedOther) {
            if (usedOtherIds.has(Number(other.id))) continue;
            const oDir = getRowDirectionValue(other);
            if (oDir !== oppDir) continue;
            const oMonto = Number(other.monto || other.cargo || other.abono || 0);
            if (Math.abs(oMonto - lMonto) >= 0.01) continue;
            const oYmd = parseStrictDBDate(other.fecha);
            const diffDays = getYmdDayDiffLocal(lYmd, oYmd);
            if (diffDays > 5) continue;

            const oDigits = digitsOnly(other.numero_cuenta);
            const oLast4 = oDigits.length >= 4 ? oDigits.slice(-4) : null;
            const oConcepto = String(other.concepto || '').toUpperCase();

            // Si el movimiento local menciona explícitamente otra cuenta interna (ej. "1900 A 7147"), descartar cuentas distintas
            if (lExplicitOtherTokens.length > 0 && (!oLast4 || !lExplicitOtherTokens.includes(oLast4))) {
                continue;
            }
            // Si el concepto de la contraparte nombra explícitamente dos cuentas #XXXX ... #YYYY y ninguna coincide con la cuenta actual, descartar
            if (curLast4) {
                const oMentions = extractAccountMentionTokens(oConcepto);
                const oOtherTokens = [...oMentions.allTokens].filter(tok => tok !== oLast4 && knownLast4Set.has(tok));
                if (oOtherTokens.length > 0 && !oMentions.allTokens.has(curLast4)) {
                    continue;
                }
            }

            let score = 0;
            const reasons = [];
            const oDoc = normDoc(other.documento);
            if (lDoc && oDoc && lDoc === oDoc) {
                score += 50;
                reasons.push(`misma ref #${other.documento}`);
            }
            if (oDigits.length >= 6 && lDigits.includes(oDigits)) {
                score += 35;
                reasons.push(`menciona cta #${other.numero_cuenta}`);
            }
            if (lHasKw || TRANSFER_KEYWORD_RE.test(oConcepto)) {
                score += 20;
                reasons.push('concepto de transferencia');
            }
            if (diffDays === 0) {
                score += 15;
                reasons.push('misma fecha');
            } else if (diffDays <= 2) {
                score += 8;
                reasons.push(`fecha ±${diffDays}d`);
            }

            if (score >= 15) {
                candidates.push({ other, score, diffDays, reasons });
            }
        }

        if (candidates.length > 0) {
            candidates.sort((a, b) => b.score - a.score || a.diffDays - b.diffDays);
            const best = candidates[0];
            const cp = best.other;
            usedOtherIds.add(Number(cp.id));
            const cpYmd = parseStrictDBDate(cp.fecha);
            suggestions.push({
                movimiento_local_id: Number(local.id),
                movimiento_local_fecha_ymd: lYmd,
                movimiento_local_fecha_display: local.fecha_display || toDisplayDate(local.fecha),
                movimiento_local_documento: local.documento || '',
                movimiento_local_concepto: local.concepto || '',
                movimiento_local_direccion: lDir,
                movimiento_local_conciliado: Boolean(local.fecha_aplicado),
                movimiento_contraparte_id: Number(cp.id),
                cuenta_contraparte_id: Number(cp.cuenta_bancaria_id),
                empresa_id: Number(cp.empresa_id || 0),
                empresa_codigo: cp.empresa_codigo || '',
                empresa_nombre: cp.empresa_nombre || '',
                banco_nombre: cp.banco_nombre || '',
                numero_cuenta: cp.numero_cuenta || '',
                cuenta_nombre: cp.cuenta_nombre || '',
                intercompany: Boolean(cuentaEmpresaId && cp.empresa_id && Number(cp.empresa_id) !== Number(cuentaEmpresaId)),
                contraparte_fecha_ymd: cpYmd,
                contraparte_fecha_display: toDisplayDate(cp.fecha),
                contraparte_fecha_aplicado_display: cp.fecha_aplicado ? toDisplayDate(cp.fecha_aplicado) : null,
                contraparte_documento: cp.documento || '',
                contraparte_concepto: cp.concepto || '',
                contraparte_direccion: getRowDirectionValue(cp),
                contraparte_conciliado: Boolean(cp.fecha_aplicado),
                monto: lMonto,
                confianza: best.score >= 40 ? 'ALTA' : 'MEDIA',
                motivo: best.reasons.join(' · ')
            });
        }
    }

    return suggestions;
}

const canManageConciliacion = (user) => {
    if (!user) return false;
    const roleLower = String(user.role || '').toLowerCase();
    if (Number(user.role_id) === 1 || ['admin', 'administrator', 'administrador', 'super admin', 'superadmin', 'super administrador'].includes(roleLower)) {
        return true;
    }
    const perms = Array.isArray(user.permissions) ? user.permissions : [];
    return conciliacionManagePerms.some(p => perms.includes(p));
};

const canManageConciliacionReglas = (user) => {
    if (!user) return false;
    const roleLower = String(user.role || '').toLowerCase();
    if (Number(user.role_id) === 1 || ['admin', 'administrator', 'administrador', 'super admin', 'superadmin', 'super administrador'].includes(roleLower)) {
        return true;
    }
    const perms = Array.isArray(user.permissions) ? user.permissions : [];
    return perms.includes('manage_conciliacion_reglas') ||
        perms.includes('manage_conciliacion_bancaria') ||
        perms.includes('/dashboard/bancos/conciliacion');
};

const canDeleteMovimientoConciliacion = (user) => {
    if (!user) return false;
    const roleLower = String(user.role || '').toLowerCase();
    if (Number(user.role_id) === 1 || ['admin', 'administrator', 'administrador', 'super admin', 'superadmin', 'super administrador'].includes(roleLower)) {
        return true;
    }
    const perms = Array.isArray(user.permissions) ? user.permissions : [];
    return perms.includes('manage_movimientos') ||
        perms.includes('/dashboard/bancos/movimientos');
};

const getIdempotencyKey = (req) => {
    const hdr = req.headers?.['x-idempotency-key'] || req.headers?.['idempotency-key'];
    return typeof hdr === 'string' && hdr.trim() ? hdr.trim().slice(0, 128) : null;
};

async function cleanupPendingIdempotency(conn, key, scope) {
    const cleanKey = typeof key === 'string' ? key.trim().slice(0, 128) : '';
    if (!cleanKey) return;
    try {
        await conn.query(
            'DELETE FROM bancos_idempotency_keys WHERE idempotency_key = ? AND scope = ? AND status_code IS NULL',
            [cleanKey, String(scope).slice(0, 80)]
        );
    } catch (err) {
        if (isNoSuchTableError(err)) return;
        throw err;
    }
}

function formatSignedMovComprobante(row) {
    if (!row) return null;
    const rawUrl = row.archivo_url ? String(row.archivo_url).split('?')[0] : null;
    let parsedOcr = row.ocr_json || null;
    if (typeof parsedOcr === 'string') {
        try { parsedOcr = JSON.parse(parsedOcr); } catch (_) { parsedOcr = null; }
    }
    return {
        ...row,
        id: row.id !== null && row.id !== undefined ? Number(row.id) : null,
        movimiento_id: row.movimiento_id !== undefined ? Number(row.movimiento_id) : undefined,
        archivo_url: rawUrl,
        signed_url: rawUrl ? signUploadUrl(rawUrl) : null,
        tamano_bytes: Number(row.tamano_bytes || 0),
        ocr_json: parsedOcr
    };
}

async function loadStatementMatchingContext(db, cuentaId, options = {}) {
    const lookbackDays = Number.isInteger(options.lookbackDays) && options.lookbackDays >= 180
        ? options.lookbackDays
        : 180;
    const [[cuenta]] = await withRetry(() => db.query(
        `SELECT cb.id, cb.empresa_id, cb.banco_id, cb.activa, cb.numero, b.codigo as banco_codigo, b.descripcion as banco_nombre
         FROM cuentas_bancarias cb
         LEFT JOIN bancos b ON cb.banco_id = b.id
         WHERE cb.id = ? LIMIT 1`,
        [cuentaId]
    ));
    if (!cuenta) return null;

    const [movPendientes] = await withRetry(() => db.query(
        'SELECT id, "MOV" as origen_tipo, documento, concepto, monto, cargo, abono, fecha, transfer_group_id ' +
        'FROM movimientos_bancarios ' +
        'WHERE cuenta_bancaria_id = ? AND deleted_at IS NULL AND fecha_aplicado IS NULL',
        [cuentaId]
    ));

    const [chkPendientes] = await withRetry(() => db.query(
        'SELECT id, "CK" as origen_tipo, cheque as documento, concepto, valor as monto, valor as cargo, 0 as abono, fecha, a_nombre as beneficiario ' +
        'FROM cheques ' +
        'WHERE cuenta_bancaria_id = ? AND deleted_at IS NULL AND fecha_aplicado IS NULL ' +
        'AND cheque_anulado = FALSE AND fue_noemitido = FALSE AND es_reservado = FALSE',
        [cuentaId]
    ));

    const [movConciliados] = await withRetry(() => db.query(
        'SELECT id, "MOV" as origen_tipo, documento, concepto, monto, cargo, abono, fecha, fecha_aplicado, transfer_group_id ' +
        'FROM movimientos_bancarios ' +
        'WHERE cuenta_bancaria_id = ? AND deleted_at IS NULL AND fecha_aplicado IS NOT NULL ' +
        `AND fecha >= DATE_SUB(CURDATE(), INTERVAL ${lookbackDays} DAY)`,
        [cuentaId]
    ));

    const [chkConciliados] = await withRetry(() => db.query(
        'SELECT id, "CK" as origen_tipo, cheque as documento, concepto, valor as monto, valor as cargo, 0 as abono, fecha, fecha_aplicado, a_nombre as beneficiario ' +
        'FROM cheques ' +
        'WHERE cuenta_bancaria_id = ? AND deleted_at IS NULL AND fecha_aplicado IS NOT NULL ' +
        'AND cheque_anulado = FALSE AND fue_noemitido = FALSE AND es_reservado = FALSE ' +
        `AND fecha >= DATE_SUB(CURDATE(), INTERVAL ${lookbackDays} DAY)`,
        [cuentaId]
    ));

    let rules = [];
    try {
        const [ruleRows] = await withRetry(() => db.query(
            'SELECT * FROM conciliacion_reglas_clasificacion WHERE activo = 1 ORDER BY prioridad ASC, id ASC'
        ));
        rules = ruleRows || [];
    } catch (errRules) {
        if (!isNoSuchTableError(errRules)) throw errRules;
    }

    let allTiposRemesas = [];
    try {
        const [trRows] = await withRetry(() => db.query(
            'SELECT id, empresa_id, codigo, descripcion FROM tipos_remesas ORDER BY id ASC'
        ));
        allTiposRemesas = trRows || [];
    } catch (errTr) {
        if (!isNoSuchTableError(errTr)) throw errTr;
    }
    const tiposRemesas = allTiposRemesas.filter((tr) => Number(tr.empresa_id) === Number(cuenta.empresa_id));

    let otrasCuentasInternas = [];
    let movimientosOtrasCuentas = [];
    const localTransferGroups = new Set(
        [...(movPendientes || []), ...(movConciliados || [])]
            .map(m => String(m.transfer_group_id || '').trim())
            .filter(Boolean)
    );
    const transferCounterpartsByGroup = await loadTransferCounterpartsByGroups(db, [...localTransferGroups], cuentaId);

    try {
        const [ctaRows] = await withRetry(() => db.query(
            `SELECT cb.id, cb.empresa_id, cb.numero, cb.nombre,
                    b.descripcion AS banco_nombre, e.codigo AS empresa_codigo, e.nombre AS empresa_nombre
             FROM cuentas_bancarias cb
             LEFT JOIN bancos b ON cb.banco_id = b.id
             LEFT JOIN empresas e ON cb.empresa_id = e.id
             WHERE cb.activa = TRUE AND cb.id != ?`,
            [cuentaId]
        ));
        otrasCuentasInternas = ctaRows || [];
    } catch (_) {
        otrasCuentasInternas = [];
    }

    try {
        const [otherMovRows] = await withRetry(() => db.query(
            `SELECT mb.id, mb.empresa_id, mb.cuenta_bancaria_id, mb.fecha, mb.fecha_aplicado,
                    mb.documento, mb.concepto, mb.monto, mb.cargo, mb.abono, mb.transfer_group_id,
                    cb.numero AS numero_cuenta, cb.nombre AS cuenta_nombre, cb.banco_id,
                    b.descripcion AS banco_nombre, e.codigo AS empresa_codigo, e.nombre AS empresa_nombre
             FROM movimientos_bancarios mb
             LEFT JOIN cuentas_bancarias cb ON mb.cuenta_bancaria_id = cb.id
             LEFT JOIN bancos b ON cb.banco_id = b.id
             LEFT JOIN empresas e ON mb.empresa_id = e.id
             WHERE mb.cuenta_bancaria_id != ?
               AND mb.transfer_group_id IS NULL
               AND mb.deleted_at IS NULL
               AND mb.fecha >= DATE_SUB(CURDATE(), INTERVAL 120 DAY)
             ORDER BY mb.fecha DESC, mb.id DESC
             LIMIT 500`,
            [cuentaId]
        ));
        movimientosOtrasCuentas = (otherMovRows || []).map(r => ({
            ...r,
            paired_with_current_account: Boolean(r.transfer_group_id && localTransferGroups.has(String(r.transfer_group_id).trim()))
        }));
    } catch (_) {
        movimientosOtrasCuentas = [];
    }

    return {
        cuenta,
        pendientes: [...(movPendientes || []), ...(chkPendientes || [])],
        conciliadosExistentes: [...(movConciliados || []), ...(chkConciliados || [])],
        rules,
        tiposRemesas: tiposRemesas.length > 0 ? tiposRemesas : allTiposRemesas,
        allTiposRemesas,
        otrasCuentasInternas,
        movimientosOtrasCuentas,
        transferCounterpartsByGroup
    };
}

/** Verifica si un documento pertenece a algún cruce agrupado ACTIVO de la cuenta. */
async function findActiveCruceForDocument(conn, cuentaBancariaId, origenTipo, entidadId) {
    try {
        const targetCuentaId = Number(cuentaBancariaId);
        const [activeCruces] = await conn.query(
            `SELECT id FROM conciliacion_cruces WHERE cuenta_bancaria_id = ? AND estado = 'ACTIVO'`,
            [targetCuentaId]
        );
        const validActiveCruces = (activeCruces || []).filter(
            (c) => Number(c.cuenta_bancaria_id ?? targetCuentaId) === targetCuentaId &&
                String(c.estado || 'ACTIVO').toUpperCase() === 'ACTIVO'
        );
        const activeCruceIds = validActiveCruces.map((c) => Number(c.id));
        if (activeCruceIds.length === 0) return null;

        const [cruceItems] = await conn.query(
            `SELECT id, cruce_id, origen_tipo, entidad_id FROM conciliacion_cruce_items WHERE cruce_id IN (${activeCruceIds.map(() => '?').join(',')})`,
            activeCruceIds
        );
        const activeCruceIdSet = new Set(activeCruceIds);
        const targetId = Number(entidadId);
        const conflictingItem = (cruceItems || []).find((ci) =>
            activeCruceIdSet.has(Number(ci.cruce_id)) &&
            ci.origen_tipo === origenTipo &&
            Number(ci.entidad_id) === targetId
        );
        return conflictingItem ? Number(conflictingItem.cruce_id) : null;
    } catch (errCruceGuard) {
        if (!isNoSuchTableError(errCruceGuard)) throw errCruceGuard;
        return null;
    }
}

module.exports = {
    toDisplayDate,
    withRetry,
    conciliacionViewPerms,
    conciliacionManagePerms,
    conciliacionReglasViewPerms,
    conciliacionReglasManagePerms,
    isNoSuchTableError,
    TRANSFER_KEYWORD_RE,
    FIXED_CREDIT_REMESA_CODES,
    FIXED_DEBIT_REMESA_CODES,
    resolveTipoRemesaDescripcion,
    safeJsonParseValue,
    getRowDirectionValue,
    getYmdDayDiffLocal,
    loadTransferCounterpartsByGroups,
    extractAccountMentionTokens,
    findMirrorTransferSuggestions,
    canManageConciliacion,
    canManageConciliacionReglas,
    canDeleteMovimientoConciliacion,
    getIdempotencyKey,
    cleanupPendingIdempotency,
    formatSignedMovComprobante,
    loadStatementMatchingContext,
    findActiveCruceForDocument
};

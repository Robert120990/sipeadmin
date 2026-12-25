const { validateClassificationRulePattern } = require('./bankStatementParserService');

const VALID_TIPO_MOVIMIENTO = new Set(['AMBOS', 'CARGO', 'ABONO']);

const STATION_GROUPS = [
    { canonical: 'DESVIO', aliases: ['DESVIO'] },
    { canonical: 'MIRAFLORES', aliases: ['MIRAFLORES'] },
    { canonical: 'CHALCHUAPA', aliases: ['CHALCHUAPA'] },
    { canonical: 'SAN MARTIN', aliases: ['SAN MARTIN'] },
    { canonical: 'PEDREGAL', aliases: ['EL PEDREGAL', 'PEDREGAL'] },
    { canonical: 'YVR', aliases: ['YVR'] }
];

const ENTITY_KEYWORDS = [
    'PROMERICA',
    'VERSATEC',
    'ATH',
    'AFP',
    'CRECER',
    'CONFIA',
    'IVA',
    'VIGILANCIA',
    'PRESTAMO',
    'MAQUINAS',
    'YVR',
    'PUMA',
    'PRIS',
    'SERSAPROSA',
    'TRANSFER365',
    'HACIENDA',
    'ISSS',
    'PLANILLA',
    'POS',
    'ATM',
    'COMISION',
    'INTERESES',
    'LIQUIDACION',
    'REMESA',
    'CHEQUE',
    'BAC',
    'AGRICOLA',
    'CUSCATLAN',
    'DAVIVIENDA',
    'HIPOTECARIO',
    'ATLANTIDA'
];

const ABBREVIATION_EXPANSIONS = {
    LIQ: 'LIQUIDACION',
    PROMERIKA: 'PROMERICA',
    VERSATEK: 'VERSATEC',
    T365: 'TRANSFER365',
    TRANSF: 'TRANSFERENCIA',
    TRF: 'TRANSFERENCIA',
    COMIS: 'COMISION',
    VIG: 'VIGILANCIA',
    PREST: 'PRESTAMO',
    CHEQ: 'CHEQUE',
    REM: 'REMESA',
    MH: 'HACIENDA',
    DEP: 'DEPOSITO',
    RET: 'RETIRO',
    INT: 'INTERESES',
    PGO: 'PAGO'
};

const STOPWORDS = new Set(['DE', 'LA', 'EL', 'LOS', 'LAS', 'EN', 'POR', 'PARA', 'CON', 'SIN', 'DEL', 'AL', 'A', 'Y', 'O', 'X']);

const PROCESSOR_BRANDS = new Set([
    'PROMERICA',
    'VERSATEC',
    'ATH',
    'PUMA',
    'PRIS',
    'SERSAPROSA',
    'CRECER',
    'CONFIA',
    'VIGILANCIA',
    'MAQUINAS',
    'IVA',
    'HACIENDA',
    'ISSS',
    'PRESTAMO'
]);

const GENERIC_STATEMENT_KEYWORDS = new Set(['POS', 'ABONO', 'CARGO', 'PAGO', 'LIQUIDACION', 'REMESA', 'CHEQUE']);

const SOURCE_PRIORITY = {
    regla_ia: 4,
    catalogo: 3,
    historico_cuenta: 2,
    historico_global: 1
};

/**
 * Normaliza un texto de concepto: quita tildes (NFD), pasa a mayúsculas,
 * conserva alfanuméricos y colapsa espacios/puntuación.
 */
function normalizeConceptText(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function normalizeKeywordsInput(keywordsNorm) {
    if (Array.isArray(keywordsNorm)) {
        return normalizeConceptText(keywordsNorm.join(' '));
    }
    return normalizeConceptText(keywordsNorm || '');
}

function normalizeSigno(signo) {
    if (!signo) return null;
    const upper = String(signo).trim().toUpperCase();
    if (upper === 'CARGO' || upper === 'DEBITO' || upper === 'DEBIT' || upper === 'DB' || upper === '-') {
        return 'CARGO';
    }
    if (upper === 'ABONO' || upper === 'CREDITO' || upper === 'CREDIT' || upper === 'CR' || upper === '+') {
        return 'ABONO';
    }
    return null;
}

/**
 * Distancia de Levenshtein optimizada en espacio O(min(m, n)).
 */
function levenshteinDistance(a, b) {
    const s1 = String(a || '');
    const s2 = String(b || '');
    if (s1 === s2) return 0;
    if (!s1.length) return s2.length;
    if (!s2.length) return s1.length;

    let shortStr = s1;
    let longStr = s2;
    if (shortStr.length > longStr.length) {
        shortStr = s2;
        longStr = s1;
    }

    const m = shortStr.length;
    const n = longStr.length;
    let prev = new Array(m + 1);
    let curr = new Array(m + 1);

    for (let i = 0; i <= m; i++) prev[i] = i;

    for (let j = 1; j <= n; j++) {
        curr[0] = j;
        const chLong = longStr[j - 1];
        for (let i = 1; i <= m; i++) {
            const cost = shortStr[i - 1] === chLong ? 0 : 1;
            curr[i] = Math.min(
                curr[i - 1] + 1,
                prev[i] + 1,
                prev[i - 1] + cost
            );
        }
        const tmp = prev;
        prev = curr;
        curr = tmp;
    }

    return prev[m];
}

function tokenSimilarity(qt, tt) {
    if (!qt || !tt) return 0;
    if (qt === tt) return 1.0;

    if (tt.startsWith(qt) && qt.length >= 2) {
        return Math.min(0.96, 0.88 + 0.08 * (qt.length / tt.length));
    }
    if (qt.startsWith(tt) && tt.length >= 3) {
        return 0.84 * (tt.length / qt.length);
    }
    if (tt.includes(qt) && qt.length >= 3) {
        return 0.78;
    }

    const maxLen = Math.max(qt.length, tt.length);
    if (maxLen < 3) return 0;

    const dist = levenshteinDistance(qt, tt);
    const sim = 1 - dist / maxLen;

    if (
        (maxLen >= 4 && dist <= 2 && sim >= 0.65) ||
        (maxLen >= 7 && dist <= 3 && sim >= 0.62) ||
        (maxLen === 3 && dist === 1 && qt[0] === tt[0])
    ) {
        return sim * 0.92;
    }

    return 0;
}

/**
 * Calcula puntaje de similitud (0-100) entre una consulta normalizada y un texto objetivo + palabras clave.
 * Soporta coincidencia exacta, prefijo, subcadena, Jaccard/contención de tokens y Levenshtein para typos.
 */
function computeSimilarityScore(queryNorm, targetNorm, keywordsNorm = '') {
    const q = normalizeConceptText(queryNorm);
    const t = normalizeConceptText(targetNorm);
    const k = normalizeKeywordsInput(keywordsNorm);

    if (!q || (!t && !k)) return 0;
    if (q === t) return 100;

    let targetScore = 0;
    if (t) {
        if (t.startsWith(q)) {
            targetScore = Math.min(98, 88 + Math.round(10 * (q.length / Math.max(t.length, 1))));
        } else if (t.includes(q)) {
            targetScore = Math.min(86, 72 + Math.round(14 * (q.length / Math.max(t.length, 1))));
        }
    }

    const qTokens = q.split(' ').filter(Boolean);
    const tTokens = t ? t.split(' ').filter(Boolean) : [];
    const kTokens = k ? k.split(' ').filter(Boolean) : [];

    let sumBestCombined = 0;
    let matchedCount = 0;

    for (const qt of qTokens) {
        let bestTarget = 0;
        for (const tt of tTokens) {
            const sim = tokenSimilarity(qt, tt);
            if (sim > bestTarget) bestTarget = sim;
        }
        let bestKeyword = 0;
        for (const kt of kTokens) {
            const sim = tokenSimilarity(qt, kt) * 0.92;
            if (sim > bestKeyword) bestKeyword = sim;
        }
        const bestCombined = Math.max(bestTarget, bestKeyword);
        sumBestCombined += bestCombined;
        if (bestCombined >= 0.60) {
            matchedCount += 1;
        }
    }

    const avgQueryCoverage = qTokens.length > 0 ? sumBestCombined / qTokens.length : 0;
    const unionCount = Math.max(1, qTokens.length + tTokens.length - matchedCount);
    const jaccard = matchedCount / unionCount;
    const wholeLevenshtein = (q.length >= 4 && t.length >= 4)
        ? Math.max(0, 1 - levenshteinDistance(q, t) / Math.max(q.length, t.length))
        : 0;

    let tokenScore = 0;
    if (matchedCount === 0 && wholeLevenshtein < 0.65) {
        tokenScore = Math.round(wholeLevenshtein * 45);
    } else {
        const raw = avgQueryCoverage * 68 + jaccard * 20 + (matchedCount === qTokens.length ? 8 : 0);
        tokenScore = Math.min(89, Math.round(Math.max(raw, wholeLevenshtein * 80)));
    }

    let keywordDirect = 0;
    if (k) {
        if (k === q) keywordDirect = 90;
        else if (k.startsWith(q)) keywordDirect = 82;
        else if (k.includes(q)) keywordDirect = 70;
    }

    return Math.min(100, Math.max(targetScore, tokenScore, keywordDirect));
}

function expandStatementTokens(normText) {
    const rawTokens = normText ? normText.split(' ').filter(Boolean) : [];
    const expandedSet = new Set(rawTokens);
    for (const tok of rawTokens) {
        if (ABBREVIATION_EXPANSIONS[tok]) {
            expandedSet.add(ABBREVIATION_EXPANSIONS[tok]);
        }
    }
    return {
        rawTokens,
        expandedTokens: Array.from(expandedSet),
        expandedText: Array.from(expandedSet).join(' ')
    };
}

function extractStationTags(normText) {
    if (!normText) return [];
    const padded = ` ${normText} `;
    const found = [];
    for (const grp of STATION_GROUPS) {
        if (grp.aliases.some(alias => padded.includes(` ${alias} `))) {
            found.push(grp.canonical);
        }
    }
    return found;
}

function extractEntityTags(normText) {
    if (!normText) return [];
    const padded = ` ${normText} `;
    const found = [];
    for (const kw of ENTITY_KEYWORDS) {
        if (padded.includes(` ${kw} `)) {
            found.push(kw);
        }
    }
    return found;
}

function computeStatementMatchScore(bankNorm, targetNorm, keywordsNorm = '') {
    if (!bankNorm || (!targetNorm && !keywordsNorm)) return 0;

    const { expandedTokens, expandedText } = expandStatementTokens(bankNorm);
    const tTokensAll = targetNorm ? targetNorm.split(' ').filter(Boolean) : [];
    const tTokens = tTokensAll.filter(tok => !STOPWORDS.has(tok));
    const effectiveTargetTokens = tTokens.length > 0 ? tTokens : tTokensAll;
    const kTokens = keywordsNorm ? keywordsNorm.split(' ').filter(Boolean).filter(tok => !STOPWORDS.has(tok)) : [];

    let matchedTargetWeight = 0;
    for (const tt of effectiveTargetTokens) {
        let best = 0;
        for (const bt of expandedTokens) {
            const sim = tokenSimilarity(tt, bt);
            if (sim > best) best = sim;
        }
        if (best >= 0.65) {
            matchedTargetWeight += best;
        }
    }
    const targetCoverage = effectiveTargetTokens.length > 0
        ? matchedTargetWeight / effectiveTargetTokens.length
        : 0;

    const meaningfulBankTokens = expandedTokens.filter(tok => !STOPWORDS.has(tok));
    let matchedBankCount = 0;
    for (const bt of meaningfulBankTokens) {
        const hasMatchInTarget = effectiveTargetTokens.some(tt => tokenSimilarity(bt, tt) >= 0.65);
        const hasMatchInKeywords = kTokens.some(kt => tokenSimilarity(bt, kt) >= 0.65);
        if (hasMatchInTarget || hasMatchInKeywords) {
            matchedBankCount += 1;
        }
    }
    const bankCoverage = meaningfulBankTokens.length > 0
        ? matchedBankCount / meaningfulBankTokens.length
        : 0;

    let keywordBoost = 0;
    const specificKTokens = kTokens.filter(kt => !GENERIC_STATEMENT_KEYWORDS.has(kt));
    if (specificKTokens.length > 0) {
        let kwMatched = 0;
        for (const kt of specificKTokens) {
            if (expandedTokens.some(bt => tokenSimilarity(kt, bt) >= 0.72)) {
                kwMatched += 1;
            }
        }
        keywordBoost = Math.min(8, Math.round((kwMatched / specificKTokens.length) * 8));
    }

    const baseSim = computeSimilarityScore(expandedText, targetNorm, keywordsNorm);
    let score = Math.round(
        targetCoverage * 50 +
        bankCoverage * 22 +
        baseSim * 0.14 +
        keywordBoost
    );

    if (targetCoverage >= 0.99 && effectiveTargetTokens.length >= 2) {
        score = Math.max(score, 84);
    }

    return Math.min(100, Math.max(0, score));
}

function ruleMatchesText(rule, rawText, normText) {
    const patronRaw = String(rule?.patron ?? rule?.patron_descripcion ?? '').trim();
    if (!patronRaw) return false;

    const rawUpper = String(rawText || '').trim().toUpperCase();
    const normUpper = String(normText || '').trim().toUpperCase();
    const patronUpper = patronRaw.toUpperCase();
    const patronNorm = normalizeConceptText(patronRaw);
    const matchType = String(rule?.tipo_match || 'CONTAINS').trim().toUpperCase();

    if (matchType === 'CONTAINS') {
        return rawUpper.includes(patronUpper) || (patronNorm ? normUpper.includes(patronNorm) : false);
    }
    if (matchType === 'STARTS_WITH') {
        return rawUpper.startsWith(patronUpper) || (patronNorm ? normUpper.startsWith(patronNorm) : false);
    }
    if (matchType === 'EXACT') {
        return rawUpper === patronUpper || (patronNorm ? normUpper === patronNorm : false);
    }
    if (matchType === 'REGEX') {
        const check = validateClassificationRulePattern(patronRaw, 'REGEX');
        if (!check.valid || !check.regex) return false;
        try {
            return check.regex.test(String(rawText || '').slice(0, 500));
        } catch (_) {
            return false;
        }
    }
    return false;
}

function isRuleDirectionCompatible(rule, signoNorm) {
    if (!signoNorm) return true;
    const ruleMov = String(rule?.tipo_movimiento || 'AMBOS').trim().toUpperCase();
    const ruleSigno = String(rule?.signo || 'CUALQUIERA').trim().toUpperCase();
    if (ruleMov !== 'AMBOS' && ruleMov !== signoNorm) return false;
    if (ruleSigno !== 'CUALQUIERA' && ruleSigno !== 'AMBOS' && ruleSigno !== signoNorm) return false;
    return true;
}

function computeRecencyBonus(dateValue) {
    if (!dateValue) return 0;
    const ts = new Date(dateValue).getTime();
    if (!Number.isFinite(ts)) return 0;
    const ageDays = Math.max(0, (Date.now() - ts) / (1000 * 60 * 60 * 24));
    if (ageDays <= 7) return 4;
    if (ageDays <= 30) return 2;
    return 0;
}

function buildReadableMotivo({ fuente, codigo, matchedBank, matchedQuery, matchedRule, inAccountHistory }) {
    const parts = [];
    if (matchedRule) parts.push('Regla IA');
    if (matchedBank) parts.push('Coincide con extracto');
    else if (matchedQuery) parts.push('Coincide con búsqueda');

    if (fuente === 'catalogo' || codigo) {
        parts.push(codigo ? `Catálogo ${codigo}` : 'Catálogo');
    }
    if (inAccountHistory || fuente === 'historico_cuenta') {
        parts.push('Histórico de esta cuenta');
    } else if (fuente === 'historico_global' && parts.length === 0) {
        parts.push('Histórico frecuente');
    } else if (fuente === 'historico_global') {
        parts.push('Histórico global');
    }

    if (parts.length === 0) {
        if (fuente === 'regla_ia') return 'Regla IA';
        if (fuente === 'catalogo') return codigo ? `Catálogo ${codigo}` : 'Catálogo';
        return 'Sugerencia contextual';
    }
    return Array.from(new Set(parts)).join(' + ');
}

function safePositiveInt(val) {
    if (val === null || val === undefined || val === '') return null;
    const parsed = parseInt(val, 10);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

/**
 * Sugeridor predictivo e inteligente de conceptos bancarios.
 */
async function suggestConcepts(pool, params = {}) {
    if (!pool || typeof pool.query !== 'function') {
        throw new Error('Se requiere una conexión de base de datos válida.');
    }

    const qRaw = String(params.q || '').trim();
    const qNorm = normalizeConceptText(qRaw);
    const conceptoBancoRaw = String(params.concepto_banco || '').trim();
    const bankNorm = normalizeConceptText(conceptoBancoRaw);
    const { expandedText: bankExpandedText } = expandStatementTokens(bankNorm);

    const cuentaBancariaId = safePositiveInt(params.cuenta_bancaria_id);
    let empresaId = safePositiveInt(params.empresa_id);
    let bancoCodigo = params.banco_codigo ? String(params.banco_codigo).trim().toUpperCase() : null;
    const signoNorm = normalizeSigno(params.signo);
    const rawLimit = parseInt(params.limit, 10);
    const limit = Number.isInteger(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 50) : 10;

    // 0. Enriquecimiento opcional con información de la cuenta bancaria
    let accountStations = [];
    if (cuentaBancariaId) {
        try {
            const [ctaRows] = await pool.query(
                `SELECT cb.id, cb.empresa_id, cb.nombre, cb.cod_cta, b.codigo AS banco_codigo
                 FROM cuentas_bancarias cb
                 LEFT JOIN bancos b ON cb.banco_id = b.id
                 WHERE cb.id = ?
                 LIMIT 1`,
                [cuentaBancariaId]
            );
            const cta = Array.isArray(ctaRows) ? ctaRows[0] : null;
            if (cta) {
                if (!empresaId && cta.empresa_id) empresaId = Number(cta.empresa_id);
                if (!bancoCodigo && cta.banco_codigo) bancoCodigo = String(cta.banco_codigo).trim().toUpperCase();
                if (cta.nombre) {
                    accountStations = extractStationTags(normalizeConceptText(cta.nombre));
                }
            }
        } catch (_) {
            // Consulta opcional segura para mocks parciales
        }
    }

    // 1. Lectura segura de todas las fuentes
    let catalogoRows = [];
    try {
        const [rows] = await pool.query(
            `SELECT id, codigo, descripcion, descripcion_norm, empresa_id, banco_codigo,
                    tipo_movimiento, tipo_remesa_id, cod_cta, palabras_clave,
                    usos_count, ultimo_uso_at, activo
             FROM catalogo_conceptos
             WHERE activo = 1
             ORDER BY usos_count DESC, ultimo_uso_at DESC, codigo ASC
             LIMIT 1000`
        );
        catalogoRows = Array.isArray(rows) ? rows : [];
    } catch (_) {
        catalogoRows = [];
    }

    let reglasRows = [];
    try {
        const [rows] = await pool.query(
            `SELECT id, banco_codigo, cuenta_bancaria_id, nombre, patron, tipo_match,
                    tipo_movimiento, signo, tipo_remesa_id, concepto_limpio, cod_cta, prioridad, activo
             FROM conciliacion_reglas_clasificacion
             WHERE activo = 1
             ORDER BY prioridad ASC, id ASC
             LIMIT 500`
        );
        reglasRows = Array.isArray(rows) ? rows : [];
    } catch (_) {
        reglasRows = [];
    }

    let histCuentaRows = [];
    if (cuentaBancariaId) {
        try {
            const [rows] = await pool.query(
                `SELECT concepto, MAX(cod_cta) AS cod_cta, MAX(tipo_remesa_id) AS tipo_remesa_id,
                        COUNT(*) AS freq, MAX(fecha) AS ultima_fecha
                 FROM movimientos_bancarios
                 WHERE deleted_at IS NULL
                   AND cuenta_bancaria_id = ? AND concepto IS NOT NULL AND TRIM(concepto) <> ''
                 GROUP BY concepto
                 ORDER BY freq DESC, ultima_fecha DESC
                 LIMIT 150`,
                [cuentaBancariaId]
            );
            histCuentaRows = Array.isArray(rows) ? rows : [];
        } catch (_) {
            histCuentaRows = [];
        }
    }

    let histGlobalRows = [];
    try {
        const [rows] = await pool.query(
            `SELECT concepto, MAX(cod_cta) AS cod_cta, MAX(tipo_remesa_id) AS tipo_remesa_id,
                    COUNT(*) AS freq, MAX(fecha) AS ultima_fecha
             FROM movimientos_bancarios
             WHERE deleted_at IS NULL
               AND concepto IS NOT NULL AND TRIM(concepto) <> ''
             GROUP BY concepto
             ORDER BY freq DESC, ultima_fecha DESC
             LIMIT 150`
        );
        histGlobalRows = Array.isArray(rows) ? rows : [];
    } catch (_) {
        histGlobalRows = [];
    }

    let chequesRows = [];
    try {
        if (cuentaBancariaId) {
            const [rows] = await pool.query(
                `SELECT concepto, COUNT(*) AS freq, MAX(fecha) AS ultima_fecha
                 FROM cheques
                 WHERE deleted_at IS NULL
                   AND cheque_anulado = FALSE
                   AND fue_noemitido = FALSE
                   AND es_reservado = FALSE
                   AND cuenta_bancaria_id = ? AND concepto IS NOT NULL AND TRIM(concepto) <> ''
                 GROUP BY concepto
                 ORDER BY freq DESC, ultima_fecha DESC
                 LIMIT 100`,
                [cuentaBancariaId]
            );
            chequesRows = Array.isArray(rows) ? rows : [];
        } else {
            const [rows] = await pool.query(
                `SELECT concepto, COUNT(*) AS freq, MAX(fecha) AS ultima_fecha
                 FROM cheques
                 WHERE deleted_at IS NULL
                   AND cheque_anulado = FALSE
                   AND fue_noemitido = FALSE
                   AND es_reservado = FALSE
                   AND concepto IS NOT NULL AND TRIM(concepto) <> ''
                 GROUP BY concepto
                 ORDER BY freq DESC, ultima_fecha DESC
                 LIMIT 100`
            );
            chequesRows = Array.isArray(rows) ? rows : [];
        }
    } catch (_) {
        chequesRows = [];
    }

    // Mapas rápidos de historial por descripción normalizada
    const accountHistoryMap = new Map();
    for (const row of histCuentaRows) {
        const norm = normalizeConceptText(row.concepto);
        if (!norm) continue;
        const prev = accountHistoryMap.get(norm);
        const freq = Number(row.freq || 1);
        if (!prev || freq > prev.freq) {
            accountHistoryMap.set(norm, {
                concepto: String(row.concepto).trim(),
                cod_cta: row.cod_cta || null,
                tipo_remesa_id: row.tipo_remesa_id ? Number(row.tipo_remesa_id) : null,
                freq,
                ultima_fecha: row.ultima_fecha || null
            });
        }
    }
    if (cuentaBancariaId) {
        for (const row of chequesRows) {
            const norm = normalizeConceptText(row.concepto);
            if (!norm) continue;
            if (!accountHistoryMap.has(norm)) {
                accountHistoryMap.set(norm, {
                    concepto: String(row.concepto).trim(),
                    cod_cta: null,
                    tipo_remesa_id: null,
                    freq: Number(row.freq || 1),
                    ultima_fecha: row.ultima_fecha || null
                });
            }
        }
    }

    // Evaluar reglas IA activas aplicables al contexto
    const matchingRulesByNorm = new Map();
    const ruleCandidates = [];
    const textForRulesRaw = conceptoBancoRaw || qRaw;
    const textForRulesNorm = bankExpandedText || qNorm;

    for (const rule of reglasRows) {
        if (!rule || Number(rule.activo ?? 1) !== 1) continue;
        if (rule.cuenta_bancaria_id && cuentaBancariaId && Number(rule.cuenta_bancaria_id) !== cuentaBancariaId) {
            continue;
        }
        if (rule.cuenta_bancaria_id && !cuentaBancariaId) {
            continue;
        }
        if (rule.banco_codigo && bancoCodigo && String(rule.banco_codigo).trim().toUpperCase() !== bancoCodigo) {
            continue;
        }
        if (!isRuleDirectionCompatible(rule, signoNorm)) {
            continue;
        }

        const matchedByPattern = textForRulesRaw
            ? ruleMatchesText(rule, textForRulesRaw, textForRulesNorm)
            : false;

        const targetDesc = String(rule.concepto_limpio || rule.nombre || '').trim();
        const targetNorm = normalizeConceptText(targetDesc);
        if (!targetNorm) continue;

        if (matchedByPattern || !textForRulesRaw) {
            const ruleEntry = {
                fuente: 'regla_ia',
                id: null,
                regla_id: rule.id ? Number(rule.id) : null,
                codigo: null,
                descripcion: targetDesc.toUpperCase(),
                descripcion_norm: targetNorm,
                empresa_id: null,
                banco_codigo: rule.banco_codigo ? String(rule.banco_codigo).trim().toUpperCase() : null,
                tipo_movimiento: String(rule.tipo_movimiento || 'AMBOS').toUpperCase(),
                tipo_remesa_id: rule.tipo_remesa_id ? Number(rule.tipo_remesa_id) : null,
                cod_cta: rule.cod_cta ? String(rule.cod_cta).trim() : null,
                palabras_clave: normalizeConceptText(rule.patron || rule.patron_descripcion || ''),
                usos_count: 0,
                ultimo_uso_at: null,
                matchedByPattern,
                rulePriority: Number(rule.prioridad ?? 100)
            };
            ruleCandidates.push(ruleEntry);
            if (matchedByPattern) {
                matchingRulesByNorm.set(targetNorm, ruleEntry);
            }
        }
    }

    // Construir lista unificada de candidatos antes de puntuar y deduplicar
    const rawCandidates = [];

    for (const rc of ruleCandidates) {
        rawCandidates.push(rc);
    }

    for (const c of catalogoRows) {
        if (!c || Number(c.activo ?? 1) !== 1) continue;
        const desc = String(c.descripcion || '').trim();
        const descNorm = normalizeConceptText(c.descripcion_norm || desc);
        if (!descNorm) continue;
        rawCandidates.push({
            fuente: 'catalogo',
            id: c.id ? Number(c.id) : null,
            codigo: c.codigo ? String(c.codigo).trim() : null,
            descripcion: desc,
            descripcion_norm: descNorm,
            empresa_id: c.empresa_id ? Number(c.empresa_id) : null,
            banco_codigo: c.banco_codigo ? String(c.banco_codigo).trim().toUpperCase() : null,
            tipo_movimiento: String(c.tipo_movimiento || 'AMBOS').toUpperCase(),
            tipo_remesa_id: c.tipo_remesa_id ? Number(c.tipo_remesa_id) : null,
            cod_cta: c.cod_cta ? String(c.cod_cta).trim() : null,
            palabras_clave: c.palabras_clave ? String(c.palabras_clave).trim() : null,
            usos_count: Number(c.usos_count || 0),
            ultimo_uso_at: c.ultimo_uso_at || null,
            matchedByPattern: matchingRulesByNorm.has(descNorm)
        });
    }

    for (const h of histCuentaRows) {
        const desc = String(h.concepto || '').trim();
        const descNorm = normalizeConceptText(desc);
        if (!descNorm) continue;
        rawCandidates.push({
            fuente: 'historico_cuenta',
            id: null,
            codigo: null,
            descripcion: desc,
            descripcion_norm: descNorm,
            empresa_id: empresaId || null,
            banco_codigo: bancoCodigo || null,
            tipo_movimiento: 'AMBOS',
            tipo_remesa_id: h.tipo_remesa_id ? Number(h.tipo_remesa_id) : null,
            cod_cta: h.cod_cta ? String(h.cod_cta).trim() : null,
            palabras_clave: null,
            usos_count: Number(h.freq || 1),
            ultimo_uso_at: h.ultima_fecha || null,
            matchedByPattern: matchingRulesByNorm.has(descNorm)
        });
    }

    for (const h of histGlobalRows) {
        const desc = String(h.concepto || '').trim();
        const descNorm = normalizeConceptText(desc);
        if (!descNorm) continue;
        rawCandidates.push({
            fuente: 'historico_global',
            id: null,
            codigo: null,
            descripcion: desc,
            descripcion_norm: descNorm,
            empresa_id: null,
            banco_codigo: null,
            tipo_movimiento: 'AMBOS',
            tipo_remesa_id: h.tipo_remesa_id ? Number(h.tipo_remesa_id) : null,
            cod_cta: h.cod_cta ? String(h.cod_cta).trim() : null,
            palabras_clave: null,
            usos_count: Number(h.freq || 1),
            ultimo_uso_at: h.ultima_fecha || null,
            matchedByPattern: matchingRulesByNorm.has(descNorm)
        });
    }

    for (const ch of chequesRows) {
        const desc = String(ch.concepto || '').trim();
        const descNorm = normalizeConceptText(desc);
        if (!descNorm) continue;
        rawCandidates.push({
            fuente: cuentaBancariaId ? 'historico_cuenta' : 'historico_global',
            id: null,
            codigo: null,
            descripcion: desc,
            descripcion_norm: descNorm,
            empresa_id: empresaId || null,
            banco_codigo: bancoCodigo || null,
            tipo_movimiento: 'CARGO',
            tipo_remesa_id: null,
            cod_cta: null,
            palabras_clave: null,
            usos_count: Number(ch.freq || 1),
            ultimo_uso_at: ch.ultima_fecha || null,
            matchedByPattern: matchingRulesByNorm.has(descNorm)
        });
    }

    const bankStations = extractStationTags(bankExpandedText);
    const bankEntities = extractEntityTags(bankExpandedText);
    const queryStations = extractStationTags(qNorm);
    const activeStations = bankStations.length > 0
        ? bankStations
        : (queryStations.length > 0 ? queryStations : accountStations);

    // Puntuar cada candidato
    const scored = [];
    for (const cand of rawCandidates) {
        const kwNorm = normalizeConceptText(cand.palabras_clave || '');
        const candFullNorm = `${cand.descripcion_norm} ${kwNorm}`.trim();

        const qSim = qNorm ? computeSimilarityScore(qNorm, cand.descripcion_norm, kwNorm) : 0;
        const bankSim = bankNorm ? computeStatementMatchScore(bankNorm, cand.descripcion_norm, kwNorm) : 0;

        // Filtro temprano si el usuario escribió texto y ni la búsqueda ni el extracto ni una regla IA coinciden
        if (qNorm && qSim < 28 && bankSim < 45 && !cand.matchedByPattern) {
            continue;
        }
        // Si no escribió texto pero sí hay extracto bancario, filtrar ruido totalmente ajeno salvo reglas o historial fuerte
        if (!qNorm && bankNorm && bankSim < 20 && !cand.matchedByPattern && cand.fuente === 'historico_global') {
            continue;
        }

        let score = 0;
        if (qNorm && bankNorm) {
            score = Math.min(100, qSim * 0.72 + bankSim * 0.28 + (qSim >= 50 && bankSim >= 50 ? 8 : 0));
        } else if (qNorm) {
            score = qSim;
        } else if (bankNorm) {
            score = bankSim;
        } else {
            if (cand.fuente === 'regla_ia') score = 48;
            else if (cand.fuente === 'catalogo') score = 42;
            else if (cand.fuente === 'historico_cuenta') score = 38;
            else score = 24;
        }

        // Alineación de estaciones y entidades clave del extracto bancario / cuenta
        const candStations = extractStationTags(candFullNorm);
        const candEntities = extractEntityTags(candFullNorm);

        if (activeStations.length > 0 && candStations.length > 0) {
            const stationMatched = candStations.some(st => activeStations.includes(st));
            if (stationMatched) {
                score += 8;
            } else if (bankStations.length > 0) {
                // El extracto especificó otra estación distinta
                score -= 22;
            }
        }

        if (bankEntities.length > 0 && candEntities.length > 0) {
            const matchedEntities = candEntities.filter(ent => bankEntities.includes(ent));
            if (matchedEntities.length > 0) {
                score += Math.min(12, matchedEntities.length * 5);
            }
            const bankBrands = bankEntities.filter(ent => PROCESSOR_BRANDS.has(ent));
            const candBrands = candEntities.filter(ent => PROCESSOR_BRANDS.has(ent));
            if (bankBrands.length > 0 && candBrands.length > 0 && !candBrands.some(b => bankBrands.includes(b))) {
                score -= 24;
            }
        }

        // Boost por regla IA
        const hasRuleBoost = Boolean(cand.matchedByPattern);
        if (hasRuleBoost) {
            score = Math.max(score + 16, bankNorm || qNorm ? 88 : 60);
        }

        // Compatibilidad de signo (CARGO / ABONO)
        if (signoNorm) {
            if (cand.tipo_movimiento === signoNorm) {
                score += 4;
            } else if (cand.tipo_movimiento !== 'AMBOS') {
                score -= 25;
            }
        }

        // Alineación de empresa y banco
        if (empresaId && cand.empresa_id) {
            score += Number(cand.empresa_id) === empresaId ? 5 : -12;
        }
        if (bancoCodigo && cand.banco_codigo) {
            score += cand.banco_codigo === bancoCodigo ? 6 : -10;
        }

        // Historial de cuenta y frecuencia/recencia de uso
        const acctHist = accountHistoryMap.get(cand.descripcion_norm);
        const inAccountHistory = Boolean(acctHist);
        if (inAccountHistory) {
            score += 6 + Math.min(4, Math.log2((acctHist.freq || 1) + 1) * 1.2);
        }

        if (cand.usos_count > 0) {
            score += Math.min(5, Math.log2(cand.usos_count + 1) * 1.2);
        }
        score += computeRecencyBonus(cand.ultimo_uso_at);

        const rawScore = score;
        const clampedScore = Math.max(0, Math.min(100, Math.round(score)));
        const matchedBank = Boolean(bankNorm && (bankSim >= 40 || hasRuleBoost));
        const matchedQuery = Boolean(qNorm && qSim >= 35);

        scored.push({
            ...cand,
            rawScore,
            score: clampedScore,
            inAccountHistory,
            matchedBank,
            matchedQuery,
            matchedRule: hasRuleBoost
        });
    }

    // Deduplicar por descripcion_norm conservando la fuente más rica y combinando metadatos
    const dedupMap = new Map();
    for (const item of scored) {
        const key = item.descripcion_norm;
        const existing = dedupMap.get(key);
        if (!existing) {
            dedupMap.set(key, item);
            continue;
        }

        const existingPrio = SOURCE_PRIORITY[existing.fuente] || 0;
        const currentPrio = SOURCE_PRIORITY[item.fuente] || 0;

        const primary = (currentPrio > existingPrio || (currentPrio === existingPrio && item.score > existing.score))
            ? item
            : existing;
        const secondary = primary === item ? existing : item;

        const merged = {
            ...primary,
            id: primary.id || secondary.id || null,
            codigo: primary.codigo || secondary.codigo || null,
            cod_cta: primary.cod_cta || secondary.cod_cta || null,
            tipo_remesa_id: primary.tipo_remesa_id || secondary.tipo_remesa_id || null,
            palabras_clave: primary.palabras_clave || secondary.palabras_clave || null,
            usos_count: Math.max(Number(primary.usos_count || 0), Number(secondary.usos_count || 0)),
            rawScore: Math.max(primary.rawScore || primary.score, secondary.rawScore || secondary.score),
            score: Math.min(100, Math.max(primary.score, secondary.score)),
            inAccountHistory: primary.inAccountHistory || secondary.inAccountHistory,
            matchedBank: primary.matchedBank || secondary.matchedBank,
            matchedQuery: primary.matchedQuery || secondary.matchedQuery,
            matchedRule: primary.matchedRule || secondary.matchedRule
        };
        dedupMap.set(key, merged);
    }

    const finalResults = Array.from(dedupMap.values())
        .sort((a, b) => {
            if (b.score !== a.score) return b.score - a.score;
            const rawDiff = (b.rawScore || b.score) - (a.rawScore || a.score);
            if (rawDiff !== 0) return rawDiff;
            const prioDiff = (SOURCE_PRIORITY[b.fuente] || 0) - (SOURCE_PRIORITY[a.fuente] || 0);
            if (prioDiff !== 0) return prioDiff;
            if (b.usos_count !== a.usos_count) return b.usos_count - a.usos_count;
            return a.descripcion.localeCompare(b.descripcion);
        })
        .slice(0, limit)
        .map((item) => ({
            id: item.id || null,
            codigo: item.codigo || null,
            descripcion: item.descripcion,
            descripcion_norm: item.descripcion_norm,
            empresa_id: item.empresa_id || null,
            banco_codigo: item.banco_codigo || null,
            tipo_movimiento: item.tipo_movimiento || 'AMBOS',
            tipo_remesa_id: item.tipo_remesa_id || null,
            cod_cta: item.cod_cta || null,
            palabras_clave: item.palabras_clave || null,
            usos_count: Number(item.usos_count || 0),
            score: item.score,
            fuente: item.fuente,
            motivo: buildReadableMotivo(item)
        }));

    return finalResults;
}

/**
 * Calcula el siguiente código secuencial de 4 dígitos (ej. '0598').
 */
async function getNextCodigo(pool) {
    const [rows] = await pool.query(
        "SELECT MAX(CAST(codigo AS UNSIGNED)) AS max_cod, MAX(codigo) AS raw_max FROM catalogo_conceptos WHERE codigo REGEXP '^[0-9]+$'"
    );

    let maxNum = 0;
    if (Array.isArray(rows) && rows.length > 0) {
        if (rows[0].max_cod !== undefined && rows[0].max_cod !== null) {
            maxNum = Number(rows[0].max_cod) || 0;
        } else {
            for (const row of rows) {
                if (row && /^\d+$/.test(String(row.codigo || '').trim())) {
                    const n = parseInt(String(row.codigo).trim(), 10);
                    if (n > maxNum) maxNum = n;
                }
            }
        }
    }

    const next = maxNum + 1;
    return String(next).padStart(4, '0');
}

function validateConceptoPayload(payload = {}, { isUpdate = false } = {}) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, message: 'El cuerpo de la solicitud debe ser un objeto JSON válido.' };
    }

    const clean = {};

    if (!isUpdate || payload.descripcion !== undefined) {
        const desc = String(payload.descripcion || '').trim();
        if (!desc) {
            return { valid: false, message: 'La descripción del concepto es requerida.' };
        }
        if (desc.length > 255) {
            return { valid: false, message: 'La descripción no debe exceder 255 caracteres.' };
        }
        clean.descripcion = desc.toUpperCase();
        clean.descripcion_norm = normalizeConceptText(clean.descripcion);
        if (!clean.descripcion_norm) {
            return { valid: false, message: 'La descripción debe contener caracteres alfanuméricos válidos.' };
        }
    }

    if (payload.codigo !== undefined && payload.codigo !== null && String(payload.codigo).trim() !== '') {
        let cod = String(payload.codigo).trim().toUpperCase();
        if (cod.length > 20) {
            return { valid: false, message: 'El código no debe exceder 20 caracteres.' };
        }
        if (/^\d+$/.test(cod) && cod.length < 4) {
            cod = cod.padStart(4, '0');
        }
        clean.codigo = cod;
    } else if (!isUpdate) {
        clean.codigo = null;
    }

    if (payload.empresa_id !== undefined) {
        if (payload.empresa_id === null || payload.empresa_id === '') {
            clean.empresa_id = null;
        } else {
            const empId = parseInt(payload.empresa_id, 10);
            if (!Number.isInteger(empId) || empId <= 0) {
                return { valid: false, message: 'empresa_id inválido.' };
            }
            clean.empresa_id = empId;
        }
    }

    if (payload.banco_codigo !== undefined) {
        const bc = payload.banco_codigo === null ? '' : String(payload.banco_codigo).trim().toUpperCase();
        if (bc.length > 40) {
            return { valid: false, message: 'banco_codigo no debe exceder 40 caracteres.' };
        }
        clean.banco_codigo = bc || null;
    }

    if (payload.tipo_movimiento !== undefined) {
        const tm = String(payload.tipo_movimiento || 'AMBOS').trim().toUpperCase();
        if (!VALID_TIPO_MOVIMIENTO.has(tm)) {
            return { valid: false, message: "tipo_movimiento debe ser 'AMBOS', 'CARGO' o 'ABONO'." };
        }
        clean.tipo_movimiento = tm;
    } else if (!isUpdate) {
        clean.tipo_movimiento = 'AMBOS';
    }

    if (payload.tipo_remesa_id !== undefined) {
        if (payload.tipo_remesa_id === null || payload.tipo_remesa_id === '') {
            clean.tipo_remesa_id = null;
        } else {
            const trId = parseInt(payload.tipo_remesa_id, 10);
            if (!Number.isInteger(trId) || trId <= 0) {
                return { valid: false, message: 'tipo_remesa_id inválido.' };
            }
            clean.tipo_remesa_id = trId;
        }
    }

    if (payload.cod_cta !== undefined) {
        const cc = payload.cod_cta === null ? '' : String(payload.cod_cta).trim();
        if (cc.length > 50) {
            return { valid: false, message: 'cod_cta no debe exceder 50 caracteres.' };
        }
        clean.cod_cta = cc || null;
    }

    if (payload.palabras_clave !== undefined) {
        const rawKw = Array.isArray(payload.palabras_clave)
            ? payload.palabras_clave.join(', ')
            : (payload.palabras_clave === null ? '' : String(payload.palabras_clave));
        const kw = rawKw.trim().toUpperCase();
        if (kw.length > 500) {
            return { valid: false, message: 'palabras_clave no debe exceder 500 caracteres.' };
        }
        clean.palabras_clave = kw || null;
    }

    if (payload.activo !== undefined) {
        clean.activo = payload.activo === false || payload.activo === 0 || payload.activo === '0' || payload.activo === 'false' ? 0 : 1;
    } else if (!isUpdate) {
        clean.activo = 1;
    }

    return { valid: true, data: clean };
}

function validateRegistrarUsoPayload(payload = {}) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, message: 'El cuerpo de la solicitud debe ser un objeto JSON válido.' };
    }

    const id = safePositiveInt(payload.id);
    const descripcion = payload.descripcion !== undefined && payload.descripcion !== null
        ? String(payload.descripcion).trim()
        : '';

    if (!id && !descripcion) {
        return { valid: false, message: 'Debe proporcionar id o descripcion para registrar el uso del concepto.' };
    }
    if (descripcion.length > 255) {
        return { valid: false, message: 'La descripción no debe exceder 255 caracteres.' };
    }

    const cod_cta = payload.cod_cta ? String(payload.cod_cta).trim().slice(0, 50) : null;
    const tipo_remesa_id = safePositiveInt(payload.tipo_remesa_id);
    const banco_codigo = payload.banco_codigo ? String(payload.banco_codigo).trim().toUpperCase().slice(0, 40) : null;
    const empresa_id = safePositiveInt(payload.empresa_id);
    const tm = payload.tipo_movimiento ? String(payload.tipo_movimiento).trim().toUpperCase() : 'AMBOS';
    const tipo_movimiento = VALID_TIPO_MOVIMIENTO.has(tm) ? tm : 'AMBOS';

    return {
        valid: true,
        data: {
            id,
            descripcion: descripcion ? descripcion.toUpperCase() : null,
            cod_cta,
            tipo_remesa_id,
            banco_codigo,
            empresa_id,
            tipo_movimiento
        }
    };
}

async function listConceptos(pool, filters = {}) {
    const whereClauses = [];
    const params = [];

    if (filters.activo !== undefined && filters.activo !== '' && String(filters.activo).toLowerCase() !== 'all') {
        const activoVal = filters.activo === false || filters.activo === 0 || filters.activo === '0' || filters.activo === 'false' ? 0 : 1;
        whereClauses.push('c.activo = ?');
        params.push(activoVal);
    }

    const empId = safePositiveInt(filters.empresa_id);
    if (empId) {
        whereClauses.push('(c.empresa_id IS NULL OR c.empresa_id = ?)');
        params.push(empId);
    }

    if (filters.banco_codigo) {
        const bc = String(filters.banco_codigo).trim().toUpperCase();
        whereClauses.push('(c.banco_codigo IS NULL OR UPPER(c.banco_codigo) = ?)');
        params.push(bc);
    }

    if (filters.tipo_movimiento) {
        const tm = String(filters.tipo_movimiento).trim().toUpperCase();
        if (VALID_TIPO_MOVIMIENTO.has(tm) && tm !== 'AMBOS') {
            whereClauses.push("(c.tipo_movimiento = 'AMBOS' OR c.tipo_movimiento = ?)");
            params.push(tm);
        }
    }

    if (filters.q && String(filters.q).trim()) {
        const qNorm = normalizeConceptText(filters.q);
        const qRaw = String(filters.q).trim();
        whereClauses.push('(c.codigo LIKE ? OR c.descripcion LIKE ? OR c.descripcion_norm LIKE ? OR c.palabras_clave LIKE ?)');
        params.push(`%${qRaw}%`, `%${qRaw}%`, `%${qNorm}%`, `%${qNorm}%`);
    }

    const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
    const rawLimit = parseInt(filters.limit, 10);
    const limit = Number.isInteger(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 1000) : 200;
    const rawOffset = parseInt(filters.offset, 10);
    const offset = Number.isInteger(rawOffset) && rawOffset >= 0 ? rawOffset : 0;

    const [rows] = await pool.query(
        `SELECT c.*, e.nombre AS empresa_nombre, tr.codigo AS tipo_remesa_codigo, tr.descripcion AS tipo_remesa_descripcion
         FROM catalogo_conceptos c
         LEFT JOIN empresas e ON c.empresa_id = e.id
         LEFT JOIN tipos_remesas tr ON c.tipo_remesa_id = tr.id
         ${whereSql}
         ORDER BY c.activo DESC, c.usos_count DESC, c.codigo ASC
         LIMIT ? OFFSET ?`,
        [...params, limit, offset]
    );

    let total = Array.isArray(rows) ? rows.length : 0;
    try {
        const [countRows] = await pool.query(
            `SELECT COUNT(*) AS total FROM catalogo_conceptos c ${whereSql}`,
            params
        );
        if (Array.isArray(countRows) && countRows[0] && countRows[0].total !== undefined) {
            total = Number(countRows[0].total);
        }
    } catch (_) {
        // Fallback para mocks simples
    }

    return {
        items: Array.isArray(rows) ? rows : [],
        total,
        limit,
        offset
    };
}

async function createConcepto(pool, data, userId = null) {
    const validated = validateConceptoPayload(data, { isUpdate: false });
    if (!validated.valid) {
        const err = new Error(validated.message);
        err.statusCode = 400;
        throw err;
    }

    const d = validated.data;
    const codigo = d.codigo || (await getNextCodigo(pool));

    const [dupRows] = await pool.query(
        'SELECT id, codigo, descripcion FROM catalogo_conceptos WHERE codigo = ? OR descripcion_norm = ? LIMIT 1',
        [codigo, d.descripcion_norm]
    );
    if (Array.isArray(dupRows) && dupRows.length > 0) {
        const dup = dupRows[0];
        const msg = dup.codigo === codigo
            ? `Ya existe un concepto con el código '${codigo}'.`
            : `Ya existe un concepto equivalente ('${dup.descripcion}').`;
        const err = new Error(msg);
        err.statusCode = 409;
        throw err;
    }

    const [res] = await pool.query(
        `INSERT INTO catalogo_conceptos
            (codigo, descripcion, descripcion_norm, empresa_id, banco_codigo, tipo_movimiento,
             tipo_remesa_id, cod_cta, palabras_clave, usos_count, activo, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
        [
            codigo,
            d.descripcion,
            d.descripcion_norm,
            d.empresa_id ?? null,
            d.banco_codigo ?? null,
            d.tipo_movimiento || 'AMBOS',
            d.tipo_remesa_id ?? null,
            d.cod_cta ?? null,
            d.palabras_clave ?? null,
            d.activo ?? 1,
            userId || null
        ]
    );

    const newId = res?.insertId || null;
    if (newId) {
        const [createdRows] = await pool.query('SELECT * FROM catalogo_conceptos WHERE id = ? LIMIT 1', [newId]);
        if (Array.isArray(createdRows) && createdRows[0]) {
            return createdRows[0];
        }
    }

    return {
        id: newId,
        codigo,
        descripcion: d.descripcion,
        descripcion_norm: d.descripcion_norm,
        empresa_id: d.empresa_id ?? null,
        banco_codigo: d.banco_codigo ?? null,
        tipo_movimiento: d.tipo_movimiento || 'AMBOS',
        tipo_remesa_id: d.tipo_remesa_id ?? null,
        cod_cta: d.cod_cta ?? null,
        palabras_clave: d.palabras_clave ?? null,
        usos_count: 0,
        activo: d.activo ?? 1,
        created_by: userId || null
    };
}

async function updateConcepto(pool, id, data) {
    const conceptId = safePositiveInt(id);
    if (!conceptId) {
        const err = new Error('ID de concepto inválido.');
        err.statusCode = 400;
        throw err;
    }

    const [existingRows] = await pool.query('SELECT * FROM catalogo_conceptos WHERE id = ? LIMIT 1', [conceptId]);
    const existing = Array.isArray(existingRows) ? existingRows[0] : null;
    if (!existing) {
        const err = new Error('Concepto no encontrado.');
        err.statusCode = 404;
        throw err;
    }

    const validated = validateConceptoPayload(data, { isUpdate: true });
    if (!validated.valid) {
        const err = new Error(validated.message);
        err.statusCode = 400;
        throw err;
    }

    const d = validated.data;
    const nextCodigo = d.codigo !== undefined ? d.codigo : existing.codigo;
    const nextDesc = d.descripcion !== undefined ? d.descripcion : existing.descripcion;
    const nextDescNorm = d.descripcion_norm !== undefined ? d.descripcion_norm : existing.descripcion_norm;

    const [dupRows] = await pool.query(
        'SELECT id, codigo, descripcion FROM catalogo_conceptos WHERE (codigo = ? OR descripcion_norm = ?) AND id <> ? LIMIT 1',
        [nextCodigo, nextDescNorm, conceptId]
    );
    if (Array.isArray(dupRows) && dupRows.length > 0) {
        const dup = dupRows[0];
        const msg = dup.codigo === nextCodigo
            ? `Ya existe otro concepto con el código '${nextCodigo}'.`
            : `Ya existe otro concepto equivalente ('${dup.descripcion}').`;
        const err = new Error(msg);
        err.statusCode = 409;
        throw err;
    }

    const nextValues = {
        codigo: nextCodigo,
        descripcion: nextDesc,
        descripcion_norm: nextDescNorm,
        empresa_id: d.empresa_id !== undefined ? d.empresa_id : existing.empresa_id,
        banco_codigo: d.banco_codigo !== undefined ? d.banco_codigo : existing.banco_codigo,
        tipo_movimiento: d.tipo_movimiento !== undefined ? d.tipo_movimiento : existing.tipo_movimiento,
        tipo_remesa_id: d.tipo_remesa_id !== undefined ? d.tipo_remesa_id : existing.tipo_remesa_id,
        cod_cta: d.cod_cta !== undefined ? d.cod_cta : existing.cod_cta,
        palabras_clave: d.palabras_clave !== undefined ? d.palabras_clave : existing.palabras_clave,
        activo: d.activo !== undefined ? d.activo : existing.activo
    };

    await pool.query(
        `UPDATE catalogo_conceptos
         SET codigo = ?, descripcion = ?, descripcion_norm = ?, empresa_id = ?, banco_codigo = ?,
             tipo_movimiento = ?, tipo_remesa_id = ?, cod_cta = ?, palabras_clave = ?, activo = ?
         WHERE id = ?`,
        [
            nextValues.codigo,
            nextValues.descripcion,
            nextValues.descripcion_norm,
            nextValues.empresa_id ?? null,
            nextValues.banco_codigo ?? null,
            nextValues.tipo_movimiento || 'AMBOS',
            nextValues.tipo_remesa_id ?? null,
            nextValues.cod_cta ?? null,
            nextValues.palabras_clave ?? null,
            nextValues.activo ?? 1,
            conceptId
        ]
    );

    const [updatedRows] = await pool.query('SELECT * FROM catalogo_conceptos WHERE id = ? LIMIT 1', [conceptId]);
    return {
        before: existing,
        after: (Array.isArray(updatedRows) && updatedRows[0]) ? updatedRows[0] : { ...existing, ...nextValues, id: conceptId }
    };
}

async function deactivateConcepto(pool, id) {
    const conceptId = safePositiveInt(id);
    if (!conceptId) {
        const err = new Error('ID de concepto inválido.');
        err.statusCode = 400;
        throw err;
    }

    const [existingRows] = await pool.query('SELECT * FROM catalogo_conceptos WHERE id = ? LIMIT 1', [conceptId]);
    const existing = Array.isArray(existingRows) ? existingRows[0] : null;
    if (!existing) {
        const err = new Error('Concepto no encontrado.');
        err.statusCode = 404;
        throw err;
    }

    await pool.query('UPDATE catalogo_conceptos SET activo = 0 WHERE id = ?', [conceptId]);
    return {
        before: existing,
        after: { ...existing, activo: 0 }
    };
}

/**
 * Registra el uso de un concepto (incrementa usos_count + ultimo_uso_at)
 * o crea automáticamente el concepto si es nuevo en el catálogo.
 */
async function registerConceptoUse(pool, payload = {}) {
    const validated = validateRegistrarUsoPayload(payload);
    if (!validated.valid) {
        const err = new Error(validated.message);
        err.statusCode = 400;
        throw err;
    }

    const d = validated.data;
    let existing = null;

    if (d.id) {
        const [rows] = await pool.query('SELECT * FROM catalogo_conceptos WHERE id = ? LIMIT 1', [d.id]);
        existing = Array.isArray(rows) ? rows[0] : null;
    }

    if (!existing && d.descripcion) {
        const descNorm = normalizeConceptText(d.descripcion);
        if (descNorm) {
            const [rows] = await pool.query('SELECT * FROM catalogo_conceptos WHERE descripcion_norm = ? LIMIT 1', [descNorm]);
            existing = Array.isArray(rows) ? rows[0] : null;
        }
    }

    if (existing) {
        const nextCodCta = existing.cod_cta || d.cod_cta || null;
        const nextTipoRemesaId = existing.tipo_remesa_id || d.tipo_remesa_id || null;
        await pool.query(
            `UPDATE catalogo_conceptos
             SET usos_count = COALESCE(usos_count, 0) + 1,
                 ultimo_uso_at = NOW(),
                 activo = 1,
                 cod_cta = COALESCE(cod_cta, ?),
                 tipo_remesa_id = COALESCE(tipo_remesa_id, ?)
             WHERE id = ?`,
            [d.cod_cta, d.tipo_remesa_id, existing.id]
        );
        const [updatedRows] = await pool.query('SELECT * FROM catalogo_conceptos WHERE id = ? LIMIT 1', [existing.id]);
        const updated = (Array.isArray(updatedRows) && updatedRows[0])
            ? updatedRows[0]
            : {
                ...existing,
                usos_count: Number(existing.usos_count || 0) + 1,
                activo: 1,
                cod_cta: nextCodCta,
                tipo_remesa_id: nextTipoRemesaId
            };
        return { action: 'incremented', concepto: updated };
    }

    const descNorm = normalizeConceptText(d.descripcion);
    const codigo = await getNextCodigo(pool);
    const [insRes] = await pool.query(
        `INSERT INTO catalogo_conceptos
            (codigo, descripcion, descripcion_norm, empresa_id, banco_codigo, tipo_movimiento,
             tipo_remesa_id, cod_cta, palabras_clave, usos_count, ultimo_uso_at, activo, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, 1, NOW(), 1, ?)`,
        [
            codigo,
            d.descripcion,
            descNorm,
            d.empresa_id ?? null,
            d.banco_codigo ?? null,
            d.tipo_movimiento || 'AMBOS',
            d.tipo_remesa_id ?? null,
            d.cod_cta ?? null,
            payload.userId || null
        ]
    );

    const newId = insRes?.insertId || null;
    let created = null;
    if (newId) {
        const [rows] = await pool.query('SELECT * FROM catalogo_conceptos WHERE id = ? LIMIT 1', [newId]);
        created = Array.isArray(rows) ? rows[0] : null;
    }

    return {
        action: 'created',
        concepto: created || {
            id: newId,
            codigo,
            descripcion: d.descripcion,
            descripcion_norm: descNorm,
            empresa_id: d.empresa_id ?? null,
            banco_codigo: d.banco_codigo ?? null,
            tipo_movimiento: d.tipo_movimiento || 'AMBOS',
            tipo_remesa_id: d.tipo_remesa_id ?? null,
            cod_cta: d.cod_cta ?? null,
            usos_count: 1,
            activo: 1
        }
    };
}

module.exports = {
    VALID_TIPO_MOVIMIENTO,
    normalizeConceptText,
    normalizeSigno,
    levenshteinDistance,
    computeSimilarityScore,
    computeStatementMatchScore,
    suggestConcepts,
    getNextCodigo,
    listConceptos,
    createConcepto,
    updateConcepto,
    deactivateConcepto,
    registerConceptoUse,
    validateConceptoPayload,
    validateRegistrarUsoPayload
};

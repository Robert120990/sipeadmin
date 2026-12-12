const PRICE_FIELDS = [
    'super_a',
    'regular_a',
    'ion_a',
    'diesel_a',
    'super_c',
    'regular_c',
    'ion_c',
    'diesel_c'
];

const toNum = (val) => {
    const n = Number(val || 0);
    return Number.isFinite(n) ? n : 0;
};

/**
 * Normaliza el nombre de una estación eliminando tildes, símbolos y espacios extra
 * para emparejar catálogo, snapshot actual e historial de forma consistente.
 */
function normStationKey(str = '') {
    return String(str || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^A-Z0-9 ]/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .toUpperCase();
}

/**
 * Indica si un registro de precios contiene al menos un precio reportado (> 0).
 */
function hasValidCompetenciaPrice(row) {
    if (!row || typeof row !== 'object') return false;
    return PRICE_FIELDS.some((field) => toNum(row[field]) > 0);
}

/**
 * Combina estaciones monitoreadas con el snapshot actual (`web_precios_competencia`)
 * y el último registro válido en historial (`web_precios_competencia_historial`).
 * Garantiza que en "Precios Actuales" siempre aparezcan los últimos precios reportados
 * aun cuando la sincronización reciente no incluya una estación o llegue en cero.
 */
function mergeLatestCompetenciaRows({
    monitoredRows = [],
    snapshotRows = [],
    latestHistoryRows = []
} = {}) {
    const snapMap = new Map();
    for (const row of snapshotRows) {
        const key = normStationKey(row?.estacion);
        if (!key) continue;
        const prev = snapMap.get(key);
        if (!prev || (!hasValidCompetenciaPrice(prev) && hasValidCompetenciaPrice(row))) {
            snapMap.set(key, row);
        }
    }

    const histMap = new Map();
    for (const row of latestHistoryRows) {
        const key = normStationKey(row?.estacion);
        if (!key) continue;
        const prev = histMap.get(key);
        if (!prev || (!hasValidCompetenciaPrice(prev) && hasValidCompetenciaPrice(row))) {
            histMap.set(key, row);
        }
    }

    const merged = [];
    const seenPairs = new Set();

    for (const mon of monitoredRows) {
        const competenciaName = String(mon?.competencia || '').trim();
        const key = normStationKey(competenciaName);
        if (!key) continue;

        const pairKey = `${mon?.id_estacion || ''}::${key}`;
        if (seenPairs.has(pairKey)) continue;

        const snap = snapMap.get(key) || null;
        const hist = histMap.get(key) || null;
        const snapValid = snap && hasValidCompetenciaPrice(snap);
        const histValid = hist && hasValidCompetenciaPrice(hist);

        const chosen = snapValid ? snap : (histValid ? hist : null);
        if (!chosen) continue;

        seenPairs.add(pairKey);
        merged.push({
            id_estacion: mon.id_estacion || null,
            titulo: mon.titulo || '',
            estacion: competenciaName || chosen.estacion,
            modificacion: chosen.modificacion || snap?.modificacion || hist?.modificacion || '',
            super_c: toNum(chosen.super_c),
            regular_c: toNum(chosen.regular_c),
            ion_c: toNum(chosen.ion_c),
            diesel_c: toNum(chosen.diesel_c),
            super_a: toNum(chosen.super_a),
            regular_a: toNum(chosen.regular_a),
            ion_a: toNum(chosen.ion_a),
            diesel_a: toNum(chosen.diesel_a),
            es_propia: Number(mon?.es_propia || 0) ? 1 : 0,
            fuente_precio: snapValid ? 'actual' : 'historial',
            fecha_ultimo_reporte: hist?.fecha_registro || null
        });
    }

    merged.sort((a, b) => {
        const cmpTitulo = String(a.titulo || '').localeCompare(String(b.titulo || ''), 'es');
        if (cmpTitulo !== 0) return cmpTitulo;
        if ((b.es_propia || 0) !== (a.es_propia || 0)) {
            return (b.es_propia || 0) - (a.es_propia || 0);
        }
        return String(a.estacion || '').localeCompare(String(b.estacion || ''), 'es');
    });

    return merged;
}

/**
 * Construye el snapshot no destructivo a guardar en `web_precios_competencia`.
 * Si una estación monitoreada no viene en la carga/sincronización actual (o viene en $0),
 * conserva su último precio reportado desde el snapshot previo o del historial.
 */
function mergeSnapshotPreservingPrevious({
    incomingRows = [],
    mappedStations = [],
    existingSnapshotRows = [],
    latestHistoryRows = []
} = {}) {
    const incomingMap = new Map();
    for (const row of incomingRows) {
        const key = normStationKey(row?.estacion);
        if (!key) continue;
        incomingMap.set(key, row);
    }

    const existingMap = new Map();
    for (const row of existingSnapshotRows) {
        const key = normStationKey(row?.estacion);
        if (!key) continue;
        existingMap.set(key, row);
    }

    const histMap = new Map();
    for (const row of latestHistoryRows) {
        const key = normStationKey(row?.estacion);
        if (!key) continue;
        histMap.set(key, row);
    }

    const result = [];
    const seenKeys = new Set();

    const toSnapshotRecord = (estacionName, src) => ({
        estacion: String(estacionName || src.estacion || '').trim(),
        modificacion: src.modificacion || '',
        super_c: toNum(src.super_c),
        regular_c: toNum(src.regular_c),
        ion_c: toNum(src.ion_c),
        diesel_c: toNum(src.diesel_c),
        super_a: toNum(src.super_a),
        regular_a: toNum(src.regular_a),
        ion_a: toNum(src.ion_a),
        diesel_a: toNum(src.diesel_a)
    });

    for (const m of mappedStations) {
        const dbName = String(m?.competencia || m?.estacion || '').trim();
        const key = normStationKey(dbName);
        if (!key || seenKeys.has(key)) continue;

        const inc = incomingMap.get(key);
        const prev = existingMap.get(key);
        const hist = histMap.get(key);

        if (inc && hasValidCompetenciaPrice(inc)) {
            seenKeys.add(key);
            result.push(toSnapshotRecord(inc.estacion || dbName, inc));
        } else if (prev && hasValidCompetenciaPrice(prev)) {
            seenKeys.add(key);
            result.push(toSnapshotRecord(dbName, prev));
        } else if (hist && hasValidCompetenciaPrice(hist)) {
            seenKeys.add(key);
            result.push(toSnapshotRecord(dbName, hist));
        } else if (inc) {
            seenKeys.add(key);
            result.push(toSnapshotRecord(inc.estacion || dbName, inc));
        }
    }

    for (const inc of incomingRows) {
        const key = normStationKey(inc?.estacion);
        if (!key || seenKeys.has(key)) continue;
        seenKeys.add(key);
        result.push(toSnapshotRecord(inc.estacion, inc));
    }

    return result;
}

/**
 * Obtiene del historial el último registro con al menos un precio válido (> 0)
 * para cada estación monitoreada.
 */
async function fetchLatestHistoryByStation(localDb, withRetryFn = (fn) => fn()) {
    if (!localDb) return [];
    const [rows] = await withRetryFn(() => localDb.query(`
        SELECT h.estacion,
               h.modificacion,
               DATE_FORMAT(h.fecha_registro, '%Y-%m-%d') as fecha_registro,
               h.super_c, h.regular_c, h.ion_c, h.diesel_c,
               h.super_a, h.regular_a, h.ion_a, h.diesel_a
        FROM web_precios_competencia_historial h
        INNER JOIN (
            SELECT estacion, MAX(fecha_registro) as max_fecha
            FROM web_precios_competencia_historial
            WHERE (
                COALESCE(super_a, 0) > 0 OR COALESCE(regular_a, 0) > 0 OR COALESCE(ion_a, 0) > 0 OR COALESCE(diesel_a, 0) > 0
                OR COALESCE(super_c, 0) > 0 OR COALESCE(regular_c, 0) > 0 OR COALESCE(ion_c, 0) > 0 OR COALESCE(diesel_c, 0) > 0
            )
            GROUP BY estacion
        ) latest ON h.estacion = latest.estacion AND h.fecha_registro = latest.max_fecha
        ORDER BY h.fecha_registro DESC, h.id DESC
    `));
    return Array.isArray(rows) ? rows : [];
}

/**
 * Devuelve la lista consolidada de precios actuales garantizando que cada estación
 * configurada muestre su último precio reportado (desde snapshot actual o historial).
 */
async function getLatestCompetenciaRows(localDb, { withRetryFn = (fn) => fn() } = {}) {
    const [monitoredRows] = await withRetryFn(() => localDb.query(`
        SELECT b.id_estacion, c.titulo, b.competencia, IFNULL(b.es_propia, 0) as es_propia
        FROM web_estaciones_competencia b
        INNER JOIN web_consolidado c ON b.id_estacion = c.id_empresa AND c.grupo = 'ESTACION'
    `));

    const [snapshotRows] = await withRetryFn(() => localDb.query(`
        SELECT estacion, modificacion,
               super_c, regular_c, ion_c, diesel_c,
               super_a, regular_a, ion_a, diesel_a
        FROM web_precios_competencia
    `));

    const latestHistoryRows = await fetchLatestHistoryByStation(localDb, withRetryFn).catch(() => []);

    return mergeLatestCompetenciaRows({
        monitoredRows: Array.isArray(monitoredRows) ? monitoredRows : [],
        snapshotRows: Array.isArray(snapshotRows) ? snapshotRows : [],
        latestHistoryRows
    });
}

module.exports = {
    normStationKey,
    hasValidCompetenciaPrice,
    mergeLatestCompetenciaRows,
    mergeSnapshotPreservingPrevious,
    fetchLatestHistoryByStation,
    getLatestCompetenciaRows
};

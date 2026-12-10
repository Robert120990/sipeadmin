/**
 * Utilidades puras ESM para normalización, puntuación, ranking y resaltado
 * de conceptos en autocompletado (sin dependencias externas).
 */

const DIACRITICS_REGEX = /[\u0300-\u036f]/g;

/**
 * Normaliza un texto para comparaciones insensibles a acentos, mayúsculas y espacios repetidos.
 *
 * @param {string|number|null|undefined} text
 * @returns {string}
 */
export function normalizeConceptText(text) {
    if (text === null || text === undefined) return '';
    return String(text)
        .normalize('NFD')
        .replace(DIACRITICS_REGEX, '')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();
}

function extractPrimaryText(item, getText) {
    if (typeof getText === 'function') {
        return String(getText(item) ?? '');
    }
    if (item === null || item === undefined) return '';
    if (typeof item === 'string' || typeof item === 'number') return String(item);
    return String(
        item.concepto ??
        item.nombre ??
        item.label ??
        item.titulo ??
        item.descripcion ??
        ''
    );
}

function extractSecondaryText(item) {
    if (!item || typeof item !== 'object') return '';
    const parts = [
        item.descripcion,
        item.categoria,
        item.codigo,
        item.alias,
        item.subcategoria
    ].filter(Boolean);
    return parts.join(' ');
}

function getFrequencyBoost(item) {
    if (!item || typeof item !== 'object') return 0;
    const rawFreq = Number(item.uso_count ?? item.frecuencia ?? item.prioridad ?? 0);
    if (!Number.isFinite(rawFreq) || rawFreq <= 0) return 0;
    return Math.min(50, rawFreq * 0.5);
}

/**
 * Calcula una puntuación de coincidencia entre un concepto (string u objeto) y una consulta.
 * Mayor puntuación indica mayor relevancia; 0 indica sin coincidencia.
 *
 * @param {string|Object} item
 * @param {string} query
 * @param {Object} [options]
 * @param {(item: any) => string} [options.getText]
 * @returns {number}
 */
export function scoreConceptMatch(item, query, options = {}) {
    const primaryRaw = extractPrimaryText(item, options.getText);
    const candidate = normalizeConceptText(primaryRaw);
    if (!candidate) return 0;

    const normalizedQuery = normalizeConceptText(query);
    if (!normalizedQuery) {
        return 1 + getFrequencyBoost(item);
    }

    const freqBoost = getFrequencyBoost(item);

    if (candidate === normalizedQuery) {
        return 1000 + freqBoost;
    }

    if (candidate.startsWith(normalizedQuery)) {
        return 800 - Math.min(50, candidate.length - normalizedQuery.length) + freqBoost;
    }

    const candidateWords = candidate.split(' ');
    const startsWord = candidateWords.some((word) => word.startsWith(normalizedQuery));
    if (startsWord) {
        return 650 + freqBoost;
    }

    const substringIdx = candidate.indexOf(normalizedQuery);
    if (substringIdx !== -1) {
        return Math.max(300, 500 - substringIdx) + freqBoost;
    }

    const queryTokens = normalizedQuery.split(' ').filter(Boolean);
    if (queryTokens.length > 1) {
        const allTokensInCandidate = queryTokens.every((tok) => candidate.includes(tok));
        if (allTokensInCandidate) {
            const wordStartsCount = queryTokens.filter((tok) =>
                candidateWords.some((w) => w.startsWith(tok))
            ).length;
            return 240 + (wordStartsCount * 25) + freqBoost;
        }
    }

    const secondary = normalizeConceptText(extractSecondaryText(item));
    if (secondary) {
        if (secondary.includes(normalizedQuery)) {
            return 140 + freqBoost;
        }
        if (queryTokens.length > 1 && queryTokens.every((tok) => `${candidate} ${secondary}`.includes(tok))) {
            return 110 + freqBoost;
        }
    }

    return 0;
}

/**
 * Filtra y ordena una lista local de conceptos según su relevancia frente a `query`.
 *
 * @template T
 * @param {Array<T>} items
 * @param {string} [query='']
 * @param {Object} [options]
 * @param {number} [options.limit=20]
 * @param {number} [options.minScore=1]
 * @param {(item: T) => string} [options.getText]
 * @returns {Array<T>}
 */
export function filterAndRankLocalConcepts(items = [], query = '', options = {}) {
    if (!Array.isArray(items) || items.length === 0) return [];

    const {
        limit = 20,
        minScore = 1,
        getText
    } = options;

    const normalizedQuery = normalizeConceptText(query);
    const maxItems = Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : items.length;

    const scored = [];
    for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const text = extractPrimaryText(item, getText);
        if (!normalizeConceptText(text)) continue;

        const score = scoreConceptMatch(item, normalizedQuery, { getText });
        if (score >= minScore) {
            scored.push({
                item,
                score,
                length: text.length,
                text,
                index: i
            });
        }
    }

    scored.sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        if (normalizedQuery) {
            if (a.length !== b.length) return a.length - b.length;
            const cmp = a.text.localeCompare(b.text, 'es', { sensitivity: 'base' });
            if (cmp !== 0) return cmp;
        }
        return a.index - b.index;
    });

    return scored.slice(0, maxItems).map((entry) => entry.item);
}

/**
 * Construye una cadena normalizada sin acentos conservando el índice original de cada carácter.
 */
function buildCharMap(text) {
    const chars = [];
    const origIndices = [];
    const str = String(text ?? '');

    for (let i = 0; i < str.length; i++) {
        const base = str[i].normalize('NFD').replace(DIACRITICS_REGEX, '').toLowerCase();
        for (let j = 0; j < base.length; j++) {
            chars.push(base[j]);
            origIndices.push(i);
        }
    }

    return {
        mapped: chars.join(''),
        origIndices
    };
}

/**
 * Encuentra los rangos `{ start, end }` sobre el texto original para resaltar coincidencias
 * insensibles a acentos y mayúsculas.
 *
 * @param {string} text
 * @param {string} query
 * @returns {Array<{ start: number, end: number }>}
 */
export function findHighlightRanges(text, query) {
    const rawText = String(text ?? '');
    const normalizedQuery = normalizeConceptText(query);
    if (!rawText || !normalizedQuery) return [];

    const { mapped, origIndices } = buildCharMap(rawText);
    if (!mapped) return [];

    const ranges = [];

    const collectMatches = (needle) => {
        if (!needle) return;
        let from = 0;
        while (from <= mapped.length - needle.length) {
            const idx = mapped.indexOf(needle, from);
            if (idx === -1) break;
            const start = origIndices[idx];
            const end = origIndices[idx + needle.length - 1] + 1;
            ranges.push({ start, end });
            from = idx + needle.length;
        }
    };

    // 1. Intentar coincidencia de la frase completa
    collectMatches(normalizedQuery);

    // 2. Si no hubo coincidencia contigua y hay múltiples palabras, resaltar por token
    if (ranges.length === 0) {
        const tokens = Array.from(new Set(normalizedQuery.split(' ').filter(Boolean)));
        for (const token of tokens) {
            collectMatches(token);
        }
    }

    if (ranges.length <= 1) return ranges;

    // Ordenar y fusionar rangos solapados o adyacentes
    ranges.sort((a, b) => a.start - b.start || a.end - b.end);
    const merged = [ranges[0]];
    for (let i = 1; i < ranges.length; i++) {
        const prev = merged[merged.length - 1];
        const curr = ranges[i];
        if (curr.start <= prev.end) {
            prev.end = Math.max(prev.end, curr.end);
        } else {
            merged.push(curr);
        }
    }

    return merged;
}

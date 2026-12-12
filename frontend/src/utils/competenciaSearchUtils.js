/**
 * Normaliza texto para búsqueda en Precios de Competencia:
 * elimina tildes/diacríticos, signos de puntuación y espacios múltiples.
 */
export function normalizeSearchText(str = '') {
    return String(str || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function levenshteinBounded(a, b, maxDist = 1) {
    if (a === b) return 0;
    const lenA = a.length;
    const lenB = b.length;
    if (Math.abs(lenA - lenB) > maxDist) return maxDist + 1;

    let prev = new Array(lenB + 1);
    let curr = new Array(lenB + 1);
    for (let j = 0; j <= lenB; j++) prev[j] = j;

    for (let i = 1; i <= lenA; i++) {
        curr[0] = i;
        let rowMin = curr[0];
        for (let j = 1; j <= lenB; j++) {
            const cost = a[i - 1] === b[j - 1] ? 0 : 1;
            curr[j] = Math.min(
                prev[j] + 1,
                curr[j - 1] + 1,
                prev[j - 1] + cost
            );
            if (curr[j] < rowMin) rowMin = curr[j];
        }
        if (rowMin > maxDist) return maxDist + 1;
        const tmp = prev;
        prev = curr;
        curr = tmp;
    }

    return prev[lenB];
}

/**
 * Evalúa si todos los tokens de búsqueda coinciden con alguno de los campos:
 * - Coincidencia exacta sin tildes ni mayúsculas/minúsculas (ej. "andalucia" -> "TEXACO ANDALUCÍA").
 * - Coincidencia tolerante a 1 error tipográfico en palabras largas (>= 6 caracteres),
 *   ej. "andalucio" -> "TEXACO ANDALUCÍA".
 */
export function matchesCompetenciaSearch(query, ...fields) {
    const cleanQuery = normalizeSearchText(query);
    if (!cleanQuery) return true;

    const haystack = fields.map((f) => normalizeSearchText(f)).filter(Boolean).join(' ');
    if (!haystack) return false;

    const hayWords = haystack.split(' ').filter(Boolean);
    const tokens = cleanQuery.split(' ').filter(Boolean);

    return tokens.every((tok) => {
        if (haystack.includes(tok)) return true;
        if (tok.length >= 6) {
            return hayWords.some((w) => w.length >= 6 && levenshteinBounded(tok, w, 1) <= 1);
        }
        return false;
    });
}

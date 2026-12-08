/**
 * Utilidades canonicas para clasificacion, badges y selectores de Tipos de Remesa / Movimiento Bancario.
 * Unifica los codigos historicos (01, 02, 03, 04) con los codigos modernos (RM, NC, NA, TR, CH)
 * para evitar ambiguedades visuales o etiquetas genericas en Conciliacion y Movimientos.
 */

export const FIXED_CREDIT_REMESA_CODES = new Set(['01', 'RM', '03', 'NA']);
export const FIXED_DEBIT_REMESA_CODES = new Set(['02', 'NC', 'CH', 'CK']);
export const TRANSFER_REMESA_CODES = new Set(['TR', '04']);

/**
 * Determina la direccion contable de un codigo de tipo de remesa.
 * @param {string} codigo
 * @param {string} [descripcion]
 * @returns {'ABONO' | 'CARGO' | 'NEUTRAL'}
 */
export function getTipoRemesaDirection(codigo, descripcion = '') {
    const cod = String(codigo || '').trim().toUpperCase();
    const desc = String(descripcion || '').trim().toUpperCase();
    if (TRANSFER_REMESA_CODES.has(cod) || desc.includes('TRANSFER') || desc.includes('TRASLADO')) {
        return 'NEUTRAL';
    }
    if (FIXED_CREDIT_REMESA_CODES.has(cod)) return 'ABONO';
    if (FIXED_DEBIT_REMESA_CODES.has(cod)) return 'CARGO';
    if (desc.includes('CARGO') || desc.includes('CHEQUE') || desc.includes('DEBITO') || desc.includes('RETIRO') || desc.includes('SALIDA') || desc.includes('EGRESO')) {
        return 'CARGO';
    }
    if (desc.includes('REMESA') || desc.includes('ABONO') || desc.includes('CREDITO') || desc.includes('DEPOSITO') || desc.includes('INGRESO')) {
        return 'ABONO';
    }
    return 'NEUTRAL';
}

/**
 * Devuelve estilo visual y descripcion legible para renderizar el badge de tipo de movimiento.
 * @param {string} codigo
 * @param {string} [descripcion]
 * @returns {{ code: string, label: string, color: string, bg: string, direction: string }}
 */
export function getTipoRemesaBadgeMeta(codigo, descripcion = '') {
    const cod = String(codigo || '').trim().toUpperCase();
    const rawDesc = String(descripcion || '').trim();
    const direction = getTipoRemesaDirection(cod, rawDesc);

    if (cod === 'CH' || cod === 'CK') {
        return {
            code: cod,
            label: rawDesc || 'CHEQUE',
            color: '#ef4444',
            bg: 'rgba(239, 68, 68, 0.15)',
            direction: 'CARGO'
        };
    }
    if (cod === 'RM' || cod === '01') {
        return {
            code: cod,
            label: rawDesc || 'REMESA DIARIA',
            color: '#10b981',
            bg: 'rgba(16, 185, 129, 0.15)',
            direction: 'ABONO'
        };
    }
    if (cod === 'NC' || cod === '02') {
        return {
            code: cod,
            label: rawDesc || 'NOTA DE CARGO',
            color: '#f59e0b',
            bg: 'rgba(245, 158, 11, 0.15)',
            direction: 'CARGO'
        };
    }
    if (cod === 'NA' || cod === '03') {
        return {
            code: cod,
            label: rawDesc || 'NOTA DE ABONO',
            color: '#8b5cf6',
            bg: 'rgba(139, 92, 246, 0.15)',
            direction: 'ABONO'
        };
    }
    if (TRANSFER_REMESA_CODES.has(cod)) {
        return {
            code: cod,
            label: rawDesc || 'TRANSFERENCIA',
            color: '#6366f1',
            bg: 'rgba(99, 102, 241, 0.16)',
            direction: 'NEUTRAL'
        };
    }

    return {
        code: cod || 'MOV',
        label: rawDesc || (direction === 'CARGO' ? 'NOTA DE CARGO' : (direction === 'ABONO' ? 'ABONO / REMESA' : 'MOVIMIENTO')),
        color: direction === 'CARGO' ? '#f59e0b' : '#3b82f6',
        bg: direction === 'CARGO' ? 'rgba(245, 158, 11, 0.15)' : 'rgba(59, 130, 246, 0.15)',
        direction
    };
}

const LEGACY_TO_MODERN_EQUIVALENT = {
    '01': 'RM',
    '02': 'NC',
    '03': 'NA',
    '04': 'TR'
};

/**
 * Construye una lista deduplicada y etiquetada ([COD] DESCRIPCION) para selectores de Tipo de Movimiento.
 * Oculta codigos legados redundantes (01/02/03/04) cuando la empresa ya cuenta con el codigo moderno (RM/NC/NA/TR),
 * excepto si el movimiento actualmente seleccionado usa ese codigo legado.
 *
 * @param {Array<Object>} list
 * @param {number|string|null} [currentTipoRemesaId]
 * @param {string|null} [currentCode]
 * @returns {Array<Object>}
 */
export function buildCanonicalTipoRemesaOptions(list = [], currentTipoRemesaId = null, currentCode = null) {
    if (!Array.isArray(list) || list.length === 0) return [];
    const curIdStr = currentTipoRemesaId !== null && currentTipoRemesaId !== undefined && currentTipoRemesaId !== ''
        ? String(currentTipoRemesaId)
        : null;
    const curCodUpper = currentCode ? String(currentCode).trim().toUpperCase() : null;

    const codeSet = new Set(
        list.map(tr => String(tr?.codigo || tr?.id || '').trim().toUpperCase()).filter(Boolean)
    );

    const out = [];
    const seen = new Set();
    for (const tr of list) {
        if (!tr) continue;
        const idStr = tr.id !== undefined && tr.id !== null ? String(tr.id) : '';
        const codUpper = String(tr.codigo || tr.id || '').trim().toUpperCase();
        if (!codUpper || seen.has(codUpper)) continue;

        const modernEq = LEGACY_TO_MODERN_EQUIVALENT[codUpper];
        const isCurrent = (curIdStr && idStr === curIdStr) || (curCodUpper && codUpper === curCodUpper);
        if (modernEq && codeSet.has(modernEq) && !isCurrent) {
            continue;
        }

        seen.add(codUpper);
        const rawDesc = String(tr.descripcion || codUpper).trim();
        const suffix = modernEq && isCurrent ? ' (Legado)' : '';
        out.push({
            ...tr,
            codigo: tr.codigo || tr.id,
            codigo_upper: codUpper,
            direction: getTipoRemesaDirection(codUpper, rawDesc),
            option_label: `[${codUpper}] ${rawDesc}${suffix}`
        });
    }
    return out;
}

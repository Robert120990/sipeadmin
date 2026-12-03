import { formatDateDMY } from './date.js';

export const EMPTY_COLUMN_FILTERS = Object.freeze({
    numero: '',
    estacion: '',
    fecha: '',
    estado: '',
    p_diesel: '',
    p_regular: '',
    p_super: '',
    p_ion: '',
    total_galones: '',
    forma_pago: ''
});

export function normalizeSearchText(value) {
    return String(value ?? '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

function stripNumberDecorators(value) {
    return String(value ?? '').replace(/[$,\s]/g, '');
}

/**
 * Evaluates a numeric gallon filter string against a cell numeric value.
 * Supports:
 *  - Operators: >0, >=3000, <5000, <=2000, =4000, !=0
 *  - Ranges: 1000-4000 (inclusive)
 *  - Exact zero: "0"
 *  - Partial/formatted match: "4000", "4,000", "2500"
 */
export function matchesNumericFilter(rawValue, rawFilter) {
    const trimmed = String(rawFilter ?? '').trim();
    if (!trimmed) return true;

    const num = Number.parseFloat(rawValue) || 0;

    // Operator expressions: >=, <=, !=, >, <, =
    const opMatch = trimmed.match(/^(>=|<=|!=|>|<|=)\s*([0-9][0-9,\s.]*)$/);
    if (opMatch) {
        const operator = opMatch[1];
        const target = Number.parseFloat(opMatch[2].replace(/[,\s]/g, ''));
        if (Number.isNaN(target)) return true;
        if (operator === '>') return num > target;
        if (operator === '>=') return num >= target;
        if (operator === '<') return num < target;
        if (operator === '<=') return num <= target;
        if (operator === '=') return Math.abs(num - target) < 0.005;
        if (operator === '!=') return Math.abs(num - target) >= 0.005;
    }

    // Range expressions: e.g. 1000-5000 or 1,000 - 5,000
    const rangeMatch = trimmed.match(/^([0-9][0-9,\s.]*)\s*-\s*([0-9][0-9,\s.]*)$/);
    if (rangeMatch) {
        const minVal = Number.parseFloat(rangeMatch[1].replace(/[,\s]/g, ''));
        const maxVal = Number.parseFloat(rangeMatch[2].replace(/[,\s]/g, ''));
        if (!Number.isNaN(minVal) && !Number.isNaN(maxVal)) {
            const low = Math.min(minVal, maxVal);
            const high = Math.max(minVal, maxVal);
            return num >= low && num <= high;
        }
    }

    const cleaned = stripNumberDecorators(trimmed);
    if (!cleaned) return true;

    if (cleaned === '0' || cleaned === '0.00' || cleaned === '0.0') {
        return Math.abs(num) < 0.005;
    }

    const exactTarget = Number.parseFloat(cleaned);
    if (!Number.isNaN(exactTarget) && Math.abs(num - exactTarget) < 0.005) {
        return true;
    }

    const plainFixed = num.toFixed(2);
    const plainInt = Number.isInteger(num) ? String(num) : String(num);
    const formatted = num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    return (
        plainFixed.includes(cleaned) ||
        plainInt.includes(cleaned) ||
        stripNumberDecorators(formatted).includes(cleaned) ||
        formatted.toLowerCase().includes(trimmed.toLowerCase())
    );
}

function extractSortableDate(rawDate) {
    if (!rawDate) return '';
    const str = String(rawDate).trim();
    const iso = str.match(/^(\d{4}-\d{2}-\d{2})/);
    if (iso) return iso[1];
    const dmy = str.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
    return str;
}

function matchesMultiTokenText(haystack, query) {
    const qNorm = normalizeSearchText(query);
    if (!qNorm) return true;

    const rawHaystack = normalizeSearchText(haystack);
    const compactHaystack = stripNumberDecorators(rawHaystack);

    const tokens = qNorm.split(/\s+/).filter(Boolean);
    return tokens.every((tk) => {
        if (rawHaystack.includes(tk)) return true;
        const compactTk = stripNumberDecorators(tk);
        return Boolean(compactTk) && compactHaystack.includes(compactTk);
    });
}

export function countActiveColumnFilters(columnFilters = EMPTY_COLUMN_FILTERS) {
    if (!columnFilters) return 0;
    return Object.values(columnFilters).filter((v) => String(v ?? '').trim() !== '').length;
}

export function computeOrdersSummary(orders = []) {
    let totalDiesel = 0;
    let totalRegular = 0;
    let totalSuper = 0;
    let totalIon = 0;

    for (const order of orders || []) {
        totalDiesel += Number.parseFloat(order?.p_diesel) || 0;
        totalRegular += Number.parseFloat(order?.p_regular) || 0;
        totalSuper += Number.parseFloat(order?.p_super) || 0;
        totalIon += Number.parseFloat(order?.p_ion) || 0;
    }

    return {
        totalOrders: (orders || []).length,
        totalDiesel,
        totalRegular,
        totalSuper,
        totalIon,
        totalGallons: totalDiesel + totalRegular + totalSuper + totalIon
    };
}

export function filterAndSortOrders(
    orders = [],
    {
        columnFilters = EMPTY_COLUMN_FILTERS,
        sortConfig = { key: 'fecha', direction: 'desc' }
    } = {}
) {
    const filters = { ...EMPTY_COLUMN_FILTERS, ...(columnFilters || {}) };

    const filtered = (orders || []).filter((order) => {
        if (filters.numero.trim()) {
            const numBlob = `${order.numero || ''} #${order.id || ''} ${order.id || ''} ${order.documento || ''}`;
            if (!matchesMultiTokenText(numBlob, filters.numero)) return false;
        }

        if (filters.estacion.trim()) {
            const stationBlob = `${order.estacion_nombre || ''} ${order.id_estacion || ''}`;
            if (!matchesMultiTokenText(stationBlob, filters.estacion)) return false;
        }

        if (filters.fecha.trim()) {
            const dmy = formatDateDMY(order.fecha);
            const iso = extractSortableDate(order.fecha);
            const dateBlob = `${dmy} ${iso} ${order.fecha || ''}`;
            if (!matchesMultiTokenText(dateBlob, filters.fecha)) return false;
        }

        if (filters.estado.trim()) {
            const target = normalizeSearchText(filters.estado);
            const current = normalizeSearchText(order.estado);
            if (current !== target) return false;
        }

        if (filters.p_diesel.trim() && !matchesNumericFilter(order.p_diesel, filters.p_diesel)) return false;
        if (filters.p_regular.trim() && !matchesNumericFilter(order.p_regular, filters.p_regular)) return false;
        if (filters.p_super.trim() && !matchesNumericFilter(order.p_super, filters.p_super)) return false;
        if (filters.p_ion.trim() && !matchesNumericFilter(order.p_ion, filters.p_ion)) return false;
        if (filters.total_galones.trim() && !matchesNumericFilter(order.total_galones, filters.total_galones)) return false;

        if (filters.forma_pago.trim()) {
            const payBlob = `${order.forma_pago || ''} ${order.documento || ''} ${order.observacion || ''} ${order.ncr_numero || ''}`;
            if (!matchesMultiTokenText(payBlob, filters.forma_pago)) return false;
        }

        return true;
    });

    const { key, direction } = sortConfig || {};
    if (!key) return filtered;
    const dir = direction === 'desc' ? -1 : 1;

    return [...filtered].sort((a, b) => {
        let cmp = 0;

        if (key === 'p_diesel' || key === 'p_regular' || key === 'p_super' || key === 'p_ion' || key === 'total_galones') {
            cmp = (Number.parseFloat(a[key]) || 0) - (Number.parseFloat(b[key]) || 0);
        } else if (key === 'fecha') {
            cmp = extractSortableDate(a.fecha).localeCompare(extractSortableDate(b.fecha));
        } else if (key === 'numero') {
            const na = String(a.numero || a.id || '');
            const nb = String(b.numero || b.id || '');
            cmp = na.localeCompare(nb, 'es', { numeric: true, sensitivity: 'base' });
        } else if (key === 'estacion_nombre') {
            const sa = String(a.estacion_nombre || a.id_estacion || '');
            const sb = String(b.estacion_nombre || b.id_estacion || '');
            cmp = sa.localeCompare(sb, 'es', { numeric: true, sensitivity: 'base' });
        } else {
            const va = String(a[key] || '');
            const vb = String(b[key] || '');
            cmp = va.localeCompare(vb, 'es', { numeric: true, sensitivity: 'base' });
        }

        if (cmp !== 0) return cmp * dir;
        return ((Number(a.id) || 0) - (Number(b.id) || 0)) * dir;
    });
}

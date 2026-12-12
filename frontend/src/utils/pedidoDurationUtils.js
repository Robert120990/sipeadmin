const WEEKDAY_NAMES_ES = [
    'DOMINGO',
    'LUNES',
    'MARTES',
    'MIÉRCOLES',
    'JUEVES',
    'VIERNES',
    'SÁBADO'
];

function toDurationTenths(durDias) {
    const val = Number(durDias || 0);
    if (!Number.isFinite(val) || val <= 0) return 0;
    return Math.round(val * 10);
}

function normalizeYMD(val) {
    if (!val) return '';
    const clean = String(val).trim().split('T')[0].split(' ')[0];
    return /^\d{4}-\d{2}-\d{2}$/.test(clean) ? clean : '';
}

function shiftYMD(ymd, deltaDays) {
    const parts = ymd.split('-').map(Number);
    const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + deltaDays, 12, 0, 0));
    const yyyy = dt.getUTCFullYear();
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(dt.getUTCDate()).padStart(2, '0');
    return {
        ymd: `${yyyy}-${mm}-${dd}`,
        dayName: WEEKDAY_NAMES_ES[dt.getUTCDay()]
    };
}

/**
 * Extrae la hora (0-23) desde una cadena HH:mm, YYYY-MM-DD HH:mm:ss o hh:mm AM/PM.
 */
export function extractHour24(timeOrDateTime) {
    if (!timeOrDateTime) return null;
    const raw = String(timeOrDateTime).trim();
    const match12 = raw.match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)\b/i);
    if (match12) {
        let hour = Number(match12[1]);
        const meridiem = match12[3].toUpperCase();
        if (meridiem === 'PM' && hour < 12) hour += 12;
        if (meridiem === 'AM' && hour === 12) hour = 0;
        return Number.isFinite(hour) ? hour : null;
    }
    const match24 = raw.match(/(?:^|\s|T)(\d{1,2}):(\d{2})(?::\d{2})?/);
    if (match24) {
        const hour = Number(match24[1]);
        return hour >= 0 && hour <= 23 ? hour : null;
    }
    return null;
}

/**
 * Determina si el día de la lectura de tanque ya finalizó operativamente
 * (fecha anterior al día actual, Turno 3+ cerrado, o Turno 2 cerrado en la noche >= 18:00).
 * Si el día aún está en curso (ej. Turno 1 matutino), el día actual cuenta como Día 1 de cobertura.
 */
export function isReadingDayCompleted({ baseDate, turno = null, fechaHoraCierre = null, todayDate = null } = {}) {
    const cleanBase = normalizeYMD(baseDate);
    if (!cleanBase) return false;
    const cleanToday = normalizeYMD(todayDate);
    if (cleanToday && cleanBase < cleanToday) {
        return true;
    }
    const shiftNum = Number(turno || 0);
    if (Number.isFinite(shiftNum) && shiftNum >= 3) {
        return true;
    }
    if (shiftNum === 2) {
        const hour = extractHour24(fechaHoraCierre);
        if (hour !== null && hour >= 18) {
            return true;
        }
    }
    return false;
}

/**
 * Formatea la duración en días a 1 decimal usando exactamente la misma
 * base en décimos enteros que `roundDurationDays`.
 */
export function formatDurationDays(durDias) {
    const tenthsTotal = toDurationTenths(durDias);
    return (tenthsTotal / 10).toFixed(1);
}

/**
 * Redondea los días de duración de inventario de combustible para proyectar
 * la fecha límite usando el mismo valor visible a 1 decimal:
 * - fracciones visibles <= 0.5 se truncan (ej. 2.1 -> 2, 2.5 -> 2, 3.5 -> 3)
 * - fracciones visibles >= 0.6 suben al día siguiente (ej. 2.6 -> 3, 3.6 -> 4)
 * Garantiza coherencia 100% entre el valor mostrado (ej. 3.6) y los días/fecha proyectados (ADM-0030).
 */
export function roundDurationDays(durDias) {
    const tenthsTotal = toDurationTenths(durDias);
    if (tenthsTotal <= 0) return 0;
    const whole = Math.floor(tenthsTotal / 10);
    const tenths = tenthsTotal % 10;
    return tenths >= 6 ? whole + 1 : whole;
}

/**
 * Proyecta la fecha límite inclusiva de duración del inventario de combustible (ADM-0032).
 * - Si la lectura es del día en curso (ej. T1 matutino de hoy sábado), hoy es el Día 1,
 *   por lo que 3 días cubren Sábado (1), Domingo (2) y Lunes (3) -> Lunes 14.
 * - Si la lectura corresponde a un día ya finalizado (día anterior o cierre nocturno),
 *   el Día 1 inicia al día siguiente calendario.
 */
export function projectDurationEndDate({
    baseDate,
    duracionDias,
    turno = null,
    fechaHoraCierre = null,
    todayDate = null
} = {}) {
    const durDiasRedondeados = roundDurationDays(duracionDias);
    const cleanBase = normalizeYMD(baseDate);
    if (!Number.isFinite(Number(duracionDias)) || Number(duracionDias) <= 0 || !cleanBase) {
        return {
            durDiasRedondeados,
            startDate: '',
            endDate: '',
            dayName: '',
            dayCompleted: false
        };
    }

    const dayCompleted = isReadingDayCompleted({
        baseDate: cleanBase,
        turno,
        fechaHoraCierre,
        todayDate
    });
    const startOffset = dayCompleted ? 1 : 0;
    const coverageSpan = Math.max(0, durDiasRedondeados - 1);
    const start = shiftYMD(cleanBase, startOffset);
    const end = shiftYMD(cleanBase, startOffset + coverageSpan);

    return {
        durDiasRedondeados,
        startDate: start.ymd,
        endDate: end.ymd,
        dayName: end.dayName,
        dayCompleted
    };
}

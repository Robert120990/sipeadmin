function toDurationTenths(durDias) {
    const val = Number(durDias || 0);
    if (!Number.isFinite(val) || val <= 0) return 0;
    return Math.round(val * 10);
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

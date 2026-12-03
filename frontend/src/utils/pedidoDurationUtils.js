/**
 * Redondea los días de duración de inventario de combustible para proyectar
 * la fecha límite: fracciones < 0.6 se truncan (ej. 2.1 -> 2, 2.5 -> 2)
 * y fracciones >= 0.6 suben al día siguiente (ej. 2.6 -> 3).
 */
export function roundDurationDays(durDias) {
    const val = Number(durDias || 0);
    if (!Number.isFinite(val) || val <= 0) return 0;
    const whole = Math.floor(val);
    const frac = Number((val - whole).toFixed(4));
    return frac >= 0.6 ? whole + 1 : whole;
}

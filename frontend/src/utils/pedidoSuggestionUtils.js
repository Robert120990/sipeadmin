const FUEL_ORDER = ['D', 'R', 'S', 'I'];

export const FUEL_META = {
    D: { key: 'D', label: 'DIESEL', short: 'DIES', color: '#d97706', bg: 'rgba(245, 158, 11, 0.16)', border: 'rgba(245, 158, 11, 0.45)' },
    R: { key: 'R', label: 'REGULAR', short: 'REG', color: '#059669', bg: 'rgba(16, 185, 129, 0.16)', border: 'rgba(16, 185, 129, 0.45)' },
    S: { key: 'S', label: 'SUPER', short: 'SUP', color: '#dc2626', bg: 'rgba(239, 68, 68, 0.16)', border: 'rgba(239, 68, 68, 0.45)' },
    I: { key: 'I', label: 'IONDIESEL', short: 'ION', color: '#7c3aed', bg: 'rgba(139, 92, 246, 0.16)', border: 'rgba(139, 92, 246, 0.45)' }
};

const toPositiveNum = (v) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : 0;
};

const roundMoney2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

/**
 * Extrae las unidades físicas cargables (compartimientos y sus separaciones)
 * de una pipa en el orden físico C1..CN.
 */
export function extractTankerSlots(tanker) {
    if (!tanker) return [];
    let rawComps = tanker.parsedCompartments || tanker.compartments || [];
    if (typeof rawComps === 'string') {
        try {
            rawComps = JSON.parse(rawComps);
        } catch {
            rawComps = [];
        }
    }
    if (!Array.isArray(rawComps) || rawComps.length === 0) return [];

    const slots = [];
    rawComps.forEach((comp, idx) => {
        const compNumber = Number(comp?.number || comp?.compartment_number || idx + 1);
        const seps = Array.isArray(comp?.separations) && comp.separations.length > 0
            ? comp.separations.map((s) => toPositiveNum(s?.capacity)).filter((cap) => cap > 0)
            : [];

        if (seps.length > 0) {
            seps.forEach((cap, sIdx) => {
                slots.push({
                    slotId: `C${compNumber}-S${sIdx + 1}`,
                    compNumber,
                    sepNumber: sIdx + 1,
                    totalSeparations: seps.length,
                    capacity: cap
                });
            });
        } else {
            const cap = toPositiveNum(comp?.capacity);
            if (cap > 0) {
                slots.push({
                    slotId: `C${compNumber}-S1`,
                    compNumber,
                    sepNumber: 1,
                    totalSeparations: 1,
                    capacity: cap
                });
            }
        }
    });

    return slots;
}

/**
 * Obtiene precios unitarios iniciales por producto a partir de los pedidos recientes
 * del portal (con costos unitarios o items_json) y los precios quincenales configurados.
 */
export function deriveDefaultFuelPrices({
    preciosCombustible = [],
    portalOrders = [],
    stationTitle = ''
} = {}) {
    const prices = { D: 0, R: 0, S: 0, I: 0 };
    const normTitle = String(stationTitle || '').trim().toUpperCase();

    const extractFromOrder = (order) => {
        if (!order) return;
        let items = order.items_json;
        if (typeof items === 'string') {
            try { items = JSON.parse(items); } catch { items = []; }
        }
        if (Array.isArray(items) && items.length > 0) {
            for (const item of items) {
                const name = String(item?.productName || '').toUpperCase();
                const qty = toPositiveNum(item?.quantity || item?.invoicedQuantity);
                const totalItemPrice = Number(String(item?.totalPrice || '').replace(/,/g, ''));
                const unitPrice = toPositiveNum(item?.pricePerUnit) + toPositiveNum(item?.taxUnitPrice);
                const derivedUnit = (qty > 0 && Number.isFinite(totalItemPrice) && totalItemPrice > 0)
                    ? Math.round((totalItemPrice / qty) * 10000) / 10000
                    : Math.round(unitPrice * 10000) / 10000;

                if (derivedUnit <= 0) continue;
                if (!prices.I && (name.includes('ION') || name.includes('ULSD'))) prices.I = derivedUnit;
                else if (!prices.D && name.includes('DIESEL')) prices.D = derivedUnit;
                else if (!prices.S && (name.includes('SUPER') || name.includes('V-POWER') || name.includes('PREMIUM'))) prices.S = derivedUnit;
                else if (!prices.R && name.includes('REGULAR')) prices.R = derivedUnit;
            }
        }
        if (!prices.D && toPositiveNum(order.costo_diesel) > 0) prices.D = toPositiveNum(order.costo_diesel);
        if (!prices.R && toPositiveNum(order.costo_regular) > 0) prices.R = toPositiveNum(order.costo_regular);
        if (!prices.S && toPositiveNum(order.costo_super) > 0) prices.S = toPositiveNum(order.costo_super);
        if (!prices.I && toPositiveNum(order.costo_ion) > 0) prices.I = toPositiveNum(order.costo_ion);
    };

    const sortedOrders = [...(portalOrders || [])].sort((a, b) =>
        String(b?.fecha_pedido || '').localeCompare(String(a?.fecha_pedido || ''))
    );
    if (normTitle) {
        for (const o of sortedOrders) {
            if (String(o?.estacion_nombre || '').trim().toUpperCase() === normTitle) {
                extractFromOrder(o);
            }
        }
    }
    for (const o of sortedOrders) {
        if (prices.D && prices.R && prices.S && prices.I) break;
        extractFromOrder(o);
    }

    const latestQuincena = Array.isArray(preciosCombustible) && preciosCombustible.length > 0
        ? preciosCombustible[0]
        : null;
    if (latestQuincena) {
        if (!prices.D) prices.D = toPositiveNum(latestQuincena.precio_diesel);
        if (!prices.R) prices.R = toPositiveNum(latestQuincena.precio_regular);
        if (!prices.S) prices.S = toPositiveNum(latestQuincena.precio_super);
        if (!prices.I) prices.I = toPositiveNum(latestQuincena.precio_ion);
    }

    return {
        D: prices.D > 0 ? Number(prices.D.toFixed(4)) : 0,
        R: prices.R > 0 ? Number(prices.R.toFixed(4)) : 0,
        S: prices.S > 0 ? Number(prices.S.toFixed(4)) : 0,
        I: prices.I > 0 ? Number(prices.I.toFixed(4)) : 0
    };
}

/**
 * Selecciona la pipa más adecuada para la necesidad y/o presupuesto cuando el usuario
 * aún no ha seleccionado una pipa específica.
 */
export function suggestOptimalTanker({
    pipas = [],
    totalNeededGal = 0,
    maxBudget = 0,
    avgUnitPrice = 0
} = {}) {
    if (!Array.isArray(pipas) || pipas.length === 0) return null;

    const normalized = pipas.map((p) => {
        const slots = extractTankerSlots(p);
        const slotTotal = slots.reduce((s, x) => s + x.capacity, 0);
        const cap = toPositiveNum(p?.totalCapacity) || slotTotal;
        return { ...p, totalCapacity: cap, _slots: slots };
    }).filter((p) => p.totalCapacity > 0 || p._slots.length > 0);

    if (normalized.length === 0) return pipas[0] || null;

    const budget = toPositiveNum(maxBudget);
    const estGalCapByBudget = (budget > 0 && toPositiveNum(avgUnitPrice) > 0)
        ? budget / toPositiveNum(avgUnitPrice)
        : Infinity;

    const effectiveTarget = Math.min(
        totalNeededGal > 0 ? totalNeededGal : Infinity,
        estGalCapByBudget
    );

    if (Number.isFinite(effectiveTarget) && effectiveTarget > 0) {
        const fitting = normalized
            .filter((p) => p.totalCapacity <= effectiveTarget + 500)
            .sort((a, b) => b.totalCapacity - a.totalCapacity);
        if (fitting.length > 0) return fitting[0];
    }

    const smallest = [...normalized].sort((a, b) => a.totalCapacity - b.totalCapacity);
    return smallest[0];
}

function buildBucketStates(matrix, stationKey = 'E1') {
    if (!matrix) return [];
    const list = [];
    for (const fuel of FUEL_ORDER) {
        const col = matrix[fuel];
        const cap = toPositiveNum(col?.capacidad);
        if (cap <= 0) continue;
        const inv = toPositiveNum(col?.inventario);
        const prog = toPositiveNum(col?.programado);
        const res = toPositiveNum(col?.reserva);
        const prom = toPositiveNum(col?.promedio);
        list.push({
            id: `${stationKey}:${fuel}`,
            stationKey,
            fuel,
            capacidad: cap,
            inventario: inv,
            programado: prog,
            reserva: res,
            promedio: prom,
            allocated: 0
        });
    }
    return list;
}

function computeBucketMetrics(bucket) {
    const projectedInv = bucket.inventario + bucket.programado + bucket.allocated;
    const remSpace = Math.max(0, bucket.capacidad - projectedInv);
    const projectedDays = bucket.promedio > 0
        ? Math.max(0, (projectedInv - bucket.reserva) / bucket.promedio)
        : 9999;
    return { projectedInv, remSpace, projectedDays };
}

/**
 * Compara dos candidatos (combustible / estación) priorizando:
 * 1) Menor duración proyectada en días (cubrir primero productos próximos a agotarse),
 * 2) En urgencia comparable (diferencia <= 0.45 días), mayor venta promedio diaria ("mayor venta necesidad"),
 * 3) Mayor espacio disponible en tanque.
 */
function pickBestBucket(candidates, slotCap, remainingBudget, pricesByFuel, avoidOverflow) {
    const affordable = candidates.filter((b) => {
        const unitPrice = toPositiveNum(pricesByFuel[b.fuel]);
        if (remainingBudget !== Infinity && unitPrice > 0) {
            return (slotCap * unitPrice) <= (remainingBudget + 0.01);
        }
        return true;
    });
    if (affordable.length === 0) return { bucket: null, reason: 'budget' };

    const eligibleSpace = avoidOverflow
        ? affordable.filter((b) => computeBucketMetrics(b).remSpace >= slotCap * 0.9)
        : affordable;

    if (eligibleSpace.length === 0) {
        return { bucket: null, reason: 'overflow' };
    }

    const scored = eligibleSpace.map((b) => {
        const metrics = computeBucketMetrics(b);
        return { bucket: b, ...metrics };
    });

    scored.sort((a, b) => {
        const daysDiff = a.projectedDays - b.projectedDays;
        if (Math.abs(daysDiff) > 0.45) {
            return daysDiff;
        }
        // Igual urgencia -> gana el producto con mayor venta promedio diaria
        if (Math.abs(b.bucket.promedio - a.bucket.promedio) > 1) {
            return b.bucket.promedio - a.bucket.promedio;
        }
        if (Math.abs(daysDiff) > 0.02) {
            return daysDiff;
        }
        return b.remSpace - a.remSpace;
    });

    return { bucket: scored[0].bucket, reason: null };
}

/**
 * Reordena asignaciones entre slots de igual capacidad para que los compartimientos
 * con el mismo producto y estación queden agrupados de forma continua y ordenada (C1..CN).
 */
function packContiguousCompartments(slots, rawAssignments) {
    const bySlotId = new Map(rawAssignments.map((a) => [a.slotId, a]));

    // Agrupar slots que tienen exactamente la misma capacidad física
    const groupsByCap = new Map();
    for (const s of slots) {
        const capKey = String(s.capacity);
        if (!groupsByCap.has(capKey)) groupsByCap.set(capKey, []);
        groupsByCap.get(capKey).push(s);
    }

    for (const groupSlots of groupsByCap.values()) {
        if (groupSlots.length <= 1) continue;
        // Orden físico de los slots de esa capacidad
        groupSlots.sort((a, b) => a.compNumber - b.compNumber || a.sepNumber - b.sepNumber);

        const groupAssigns = groupSlots.map((s) => bySlotId.get(s.slotId) || null);
        // Ordenar por estación (E1 antes de E2), luego orden lógico D -> R -> S -> I, vacíos al final
        groupAssigns.sort((a, b) => {
            if (!a && !b) return 0;
            if (!a) return 1;
            if (!b) return -1;
            if (a.stationKey !== b.stationKey) return a.stationKey.localeCompare(b.stationKey);
            return FUEL_ORDER.indexOf(a.fuel) - FUEL_ORDER.indexOf(b.fuel);
        });

        groupSlots.forEach((slot, i) => {
            const assign = groupAssigns[i];
            if (assign) {
                bySlotId.set(slot.slotId, {
                    ...assign,
                    slotId: slot.slotId,
                    compNumber: slot.compNumber,
                    sepNumber: slot.sepNumber
                });
            } else {
                bySlotId.delete(slot.slotId);
            }
        });
    }

    // Construir vista agrupada por número de compartimiento físico (C1..CN)
    const compMap = new Map();
    for (const slot of slots) {
        if (!compMap.has(slot.compNumber)) {
            compMap.set(slot.compNumber, {
                compNumber: slot.compNumber,
                totalCapacity: 0,
                assignments: []
            });
        }
        const entry = compMap.get(slot.compNumber);
        entry.totalCapacity += slot.capacity;
        const assigned = bySlotId.get(slot.slotId) || null;
        entry.assignments.push({
            slotId: slot.slotId,
            sepNumber: slot.sepNumber,
            capacity: slot.capacity,
            fuel: assigned ? assigned.fuel : null,
            stationKey: assigned ? assigned.stationKey : null,
            cost: assigned ? assigned.cost : 0
        });
    }

    return Array.from(compMap.values()).sort((a, b) => a.compNumber - b.compNumber);
}

/**
 * Calcula la sugerencia inteligente de carga por compartimientos para una pipa específica,
 * considerando precios por producto, presupuesto máximo ($) y necesidad por venta/duración.
 */
export function calculateCompartmentSuggestion({
    tanker,
    matrixE1,
    matrixE2 = null,
    esCompartido = false,
    pricesByFuel = {},
    maxBudget = 0,
    avoidOverflow = true
} = {}) {
    const slots = extractTankerSlots(tanker);
    if (!tanker || slots.length === 0) {
        return {
            ok: false,
            error: 'La pipa seleccionada no tiene compartimientos/calibraciones configuradas.'
        };
    }

    const buckets = [
        ...buildBucketStates(matrixE1, 'E1'),
        ...(esCompartido && matrixE2 ? buildBucketStates(matrixE2, 'E2') : [])
    ];
    if (buckets.length === 0) {
        return {
            ok: false,
            error: 'No hay tanques activos con capacidad configurada en la estación.'
        };
    }

    const prices = {
        D: toPositiveNum(pricesByFuel.D),
        R: toPositiveNum(pricesByFuel.R),
        S: toPositiveNum(pricesByFuel.S),
        I: toPositiveNum(pricesByFuel.I)
    };
    const budgetLimit = toPositiveNum(maxBudget);
    const hasBudget = budgetLimit > 0;
    let remainingBudget = hasBudget ? budgetLimit : Infinity;
    let totalCost = 0;

    // Procesar slots de mayor a menor capacidad para aprovechar mejor cada compartimiento
    const sortedSlots = [...slots].sort(
        (a, b) => b.capacity - a.capacity || a.compNumber - b.compNumber || a.sepNumber - b.sepNumber
    );

    const rawAssignments = [];
    let skippedBudgetCount = 0;
    let skippedOverflowCount = 0;

    for (const slot of sortedSlots) {
        const { bucket, reason } = pickBestBucket(
            buckets,
            slot.capacity,
            remainingBudget,
            prices,
            avoidOverflow
        );
        if (!bucket) {
            if (reason === 'budget') skippedBudgetCount++;
            else if (reason === 'overflow') skippedOverflowCount++;
            continue;
        }

        const slotCost = roundMoney2(slot.capacity * prices[bucket.fuel]);
        bucket.allocated += slot.capacity;
        totalCost = roundMoney2(totalCost + slotCost);
        if (hasBudget) {
            remainingBudget = Math.max(0, roundMoney2(budgetLimit - totalCost));
        }

        rawAssignments.push({
            slotId: slot.slotId,
            compNumber: slot.compNumber,
            sepNumber: slot.sepNumber,
            capacity: slot.capacity,
            fuel: bucket.fuel,
            stationKey: bucket.stationKey,
            cost: slotCost
        });
    }

    const allocE1 = { D: 0, R: 0, S: 0, I: 0 };
    const allocE2 = { D: 0, R: 0, S: 0, I: 0 };
    for (const b of buckets) {
        if (b.stationKey === 'E1') allocE1[b.fuel] = b.allocated;
        else if (b.stationKey === 'E2') allocE2[b.fuel] = b.allocated;
    }

    const totalGallons = Object.values(allocE1).reduce((s, n) => s + n, 0)
        + Object.values(allocE2).reduce((s, n) => s + n, 0);

    const compartmentPlan = packContiguousCompartments(slots, rawAssignments);
    const tankerCapacity = toPositiveNum(tanker.totalCapacity)
        || slots.reduce((s, x) => s + x.capacity, 0);

    const notes = [];
    if (skippedOverflowCount > 0 && avoidOverflow) {
        notes.push(`${skippedOverflowCount} compartimiento(s) sin asignar para evitar sobrellenado (>100%).`);
    }
    if (skippedBudgetCount > 0 && hasBudget) {
        notes.push(`${skippedBudgetCount} compartimiento(s) omitidos por tope de presupuesto ($${budgetLimit.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}).`);
    }

    return {
        ok: totalGallons > 0,
        tanker,
        tankerCapacity,
        totalGallons,
        totalCost,
        budgetLimit: hasBudget ? budgetLimit : null,
        budgetRemaining: hasBudget ? remainingBudget : null,
        skippedBudgetCount,
        skippedOverflowCount,
        warningMessage: notes.join(' '),
        allocE1,
        allocE2,
        compartmentPlan
    };
}

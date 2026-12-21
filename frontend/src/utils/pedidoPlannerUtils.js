import {
    FUEL_META,
    extractTankerSlots,
    deriveDefaultFuelPrices,
    calculateCompartmentSuggestion
} from './pedidoSuggestionUtils.js';

const FUEL_KEYS = ['D', 'R', 'S', 'I'];
const WEEKDAY_SHORT_ES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const WEEKDAY_FULL_ES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const MONTH_SHORT_ES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

const toPos = (v) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : 0;
};

const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

export function normalizeYMD(raw) {
    if (!raw) return '';
    const str = String(raw).trim().split('T')[0].split(' ')[0];
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
    const dmy = str.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
    return '';
}

export function shiftYMD(ymd, deltaDays = 0) {
    const clean = normalizeYMD(ymd);
    if (!clean) return '';
    const [y, m, d] = clean.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + deltaDays, 12, 0, 0));
    const yy = dt.getUTCFullYear();
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(dt.getUTCDate()).padStart(2, '0');
    return `${yy}-${mm}-${dd}`;
}

export function getDateInfo(ymd) {
    const clean = normalizeYMD(ymd);
    if (!clean) return { ymd: '', dow: 0, dayShort: '', dayFull: '', labelDM: '', labelDMY: '' };
    const [y, m, d] = clean.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
    const dow = dt.getUTCDay();
    const dd = String(d).padStart(2, '0');
    const mm = String(m).padStart(2, '0');
    return {
        ymd: clean,
        dow,
        dayShort: WEEKDAY_SHORT_ES[dow],
        dayFull: WEEKDAY_FULL_ES[dow],
        labelDM: `${dd} ${MONTH_SHORT_ES[m - 1]}`,
        labelDMY: `${dd}/${mm}/${y}`
    };
}

/**
 * Construye perfil de demanda diaria por día de la semana (0=Dom..6=Sáb) a partir
 * del desglose real de últimos 7 días, normalizado para conservar exactamente el promedio diario.
 */
export function buildWeekdayDemandProfile(tanquesDetalle = {}, promedioVentana = null) {
    const flat = {};
    const byDow = {};
    FUEL_KEYS.forEach((f) => {
        const avg = toPos(tanquesDetalle?.[f]?.promedio);
        flat[f] = avg;
        byDow[f] = Array(7).fill(avg);
    });

    const dailyRows = Array.isArray(promedioVentana?.desglose_diario) ? promedioVentana.desglose_diario : [];
    if (dailyRows.length < 3) {
        return { flat, byDow, hasSeasonality: false };
    }

    const dowBuckets = {};
    FUEL_KEYS.forEach((f) => {
        dowBuckets[f] = Array.from({ length: 7 }, () => []);
    });

    dailyRows.forEach((row) => {
        const ymd = normalizeYMD(row?.fecha);
        if (!ymd) return;
        const { dow } = getDateInfo(ymd);
        FUEL_KEYS.forEach((f) => {
            const val = Number(row?.[f]);
            if (Number.isFinite(val) && val >= 0) {
                dowBuckets[f][dow].push(val);
            }
        });
    });

    let usedAny = false;
    FUEL_KEYS.forEach((f) => {
        const avg = flat[f];
        if (avg <= 0) return;

        const rawWeek = [];
        for (let d = 0; d < 7; d++) {
            const samples = dowBuckets[f][d];
            if (samples.length > 0) {
                const sampleAvg = samples.reduce((a, b) => a + b, 0) / samples.length;
                const blended = (0.65 * sampleAvg) + (0.35 * avg);
                const clamped = Math.max(avg * 0.65, Math.min(avg * 1.45, blended));
                rawWeek.push(clamped);
                usedAny = true;
            } else {
                rawWeek.push(avg);
            }
        }
        const sumRaw = rawWeek.reduce((a, b) => a + b, 0);
        const normFactor = sumRaw > 0 ? (avg * 7) / sumRaw : 1;
        byDow[f] = rawWeek.map((v) => round2(v * normFactor));
    });

    return { flat, byDow, hasSeasonality: usedAny };
}

/**
 * Evalúa la flota disponible y elige la pipa que mejor cubre el combustible detonante
 * con alta utilización de compartimientos y sin sobrellenar tanques.
 */
export function selectBestTankerForSimulation({
    pipas = [],
    preferredTankerId = '',
    preferredCarrierId = '',
    matrixE1,
    triggerFuel,
    pricesByFuel = {},
    maxBudget = 0,
    avoidOverflow = true
}) {
    const validPipas = (pipas || []).filter((p) => extractTankerSlots(p).length > 0);
    if (!validPipas.length) return null;

    if (preferredTankerId) {
        const pinned = validPipas.find((p) => String(p.id) === String(preferredTankerId));
        if (pinned) {
            const plan = calculateCompartmentSuggestion({
                tanker: pinned,
                matrixE1,
                pricesByFuel,
                maxBudget,
                avoidOverflow
            });
            return { tanker: pinned, plan };
        }
    }

    const pool = preferredCarrierId
        ? validPipas.filter((p) => String(p.carrier_id) === String(preferredCarrierId))
        : validPipas;
    const candidates = pool.length > 0 ? pool : validPipas;

    // Evaluar todas las pipas elegibles con el motor real de compartimientos
    const evaluated = [];
    for (const tanker of candidates) {
        const plan = calculateCompartmentSuggestion({
            tanker,
            matrixE1,
            pricesByFuel,
            maxBudget,
            avoidOverflow
        });
        if (!plan.ok || plan.totalGallons <= 0) continue;

        const coversTrigger = triggerFuel ? toPos(plan.allocE1?.[triggerFuel]) > 0 : true;
        const utilPct = plan.tankerCapacity > 0 ? (plan.totalGallons / plan.tankerCapacity) * 100 : 0;
        const highUtil = utilPct >= 82;

        evaluated.push({
            tanker,
            plan,
            coversTrigger,
            utilPct,
            highUtil,
            totalGallons: plan.totalGallons,
            tankerCapacity: plan.tankerCapacity
        });
    }

    if (!evaluated.length) return null;

    // Ranking:
    // 1) Que sí cargue el combustible detonante de la alerta
    // 2) Que aproveche bien la pipa (>= 82% llena) para no enviar viajes medio vacíos
    // 3) Mayor galonaje total efectivo (menos viajes al mes = menos fletes/operación)
    // 4) Mayor porcentaje de aprovechamiento de compartimientos
    evaluated.sort((a, b) => {
        if (a.coversTrigger !== b.coversTrigger) return a.coversTrigger ? -1 : 1;
        if (a.highUtil !== b.highUtil) return a.highUtil ? -1 : 1;
        if (Math.abs(b.totalGallons - a.totalGallons) > 100) return b.totalGallons - a.totalGallons;
        return b.utilPct - a.utilPct;
    });

    return { tanker: evaluated[0].tanker, plan: evaluated[0].plan };
}

function summarizeCompartments(compartmentPlan = []) {
    if (!Array.isArray(compartmentPlan) || !compartmentPlan.length) return '';
    return compartmentPlan
        .map((c) => {
            const parts = (c.assignments || [])
                .filter((a) => a.fuel)
                .map((a) => `${FUEL_META[a.fuel]?.short || a.fuel}:${a.capacity}`);
            return parts.length ? `C${c.compNumber}(${parts.join('+')})` : `C${c.compNumber}(Vacío)`;
        })
        .join(' · ');
}

/**
 * Construye un plan manual de compartimientos a partir de un mapa { [slotId]: 'D'|'R'|'S'|'I'|'' }
 * y calcula galones por combustible, costo total, porcentaje de uso y resumen textual.
 */
export function buildManualCompartmentPlan(tanker, slotFuelMap = {}, pricesByFuel = {}) {
    const slots = extractTankerSlots(tanker);
    const alloc = { D: 0, R: 0, S: 0, I: 0 };
    const compMap = new Map();
    let totalCost = 0;
    let slotSumCap = 0;

    for (const slot of slots) {
        slotSumCap += slot.capacity;
        const rawFuel = slotFuelMap?.[slot.slotId];
        const fuel = FUEL_KEYS.includes(rawFuel) ? rawFuel : null;
        const unitPrice = fuel ? toPos(pricesByFuel?.[fuel]) : 0;
        const cost = fuel ? round2(slot.capacity * unitPrice) : 0;

        if (fuel) {
            alloc[fuel] = round2(alloc[fuel] + slot.capacity);
            totalCost = round2(totalCost + cost);
        }

        if (!compMap.has(slot.compNumber)) {
            compMap.set(slot.compNumber, {
                compNumber: slot.compNumber,
                totalCapacity: 0,
                assignments: []
            });
        }
        const entry = compMap.get(slot.compNumber);
        entry.totalCapacity = round2(entry.totalCapacity + slot.capacity);
        entry.assignments.push({
            slotId: slot.slotId,
            sepNumber: slot.sepNumber,
            capacity: slot.capacity,
            fuel,
            stationKey: fuel ? 'E1' : null,
            cost
        });
    }

    const compartmentPlan = Array.from(compMap.values()).sort((a, b) => a.compNumber - b.compNumber);
    const totalGallons = round2(alloc.D + alloc.R + alloc.S + alloc.I);
    const tankerCapacity = toPos(tanker?.totalCapacity) || slotSumCap;
    const utilizationPct = tankerCapacity > 0 ? Math.round((totalGallons / tankerCapacity) * 100) : 0;

    return {
        alloc,
        totalGallons,
        totalCost: round2(totalCost),
        tankerCapacity,
        utilizationPct,
        compartmentPlan,
        compartmentSummary: summarizeCompartments(compartmentPlan)
    };
}

function normalizeOverrideEntry(raw = {}) {
    const alloc = raw.alloc
        ? {
            D: toPos(raw.alloc.D),
            R: toPos(raw.alloc.R),
            S: toPos(raw.alloc.S),
            I: toPos(raw.alloc.I)
        }
        : {
            D: toPos(raw.diesel),
            R: toPos(raw.regular),
            S: toPos(raw.super_gln ?? raw.super),
            I: toPos(raw.iondiesel)
        };
    const totalGallons = round2(alloc.D + alloc.R + alloc.S + alloc.I);
    return {
        id: raw.id ?? null,
        itemType: raw.item_type || raw.itemType || 'station_override',
        action: raw.action_type || raw.action || 'upsert',
        stationId: raw.station_id ?? raw.stationId ?? null,
        clientName: String(raw.client_name ?? raw.clientName ?? '').trim(),
        brand: String(raw.brand || 'OTRA').trim().toUpperCase(),
        deliveryDate: normalizeYMD(raw.delivery_date ?? raw.deliveryDate),
        originalDate: normalizeYMD(raw.original_date ?? raw.originalDate) || null,
        tankerId: raw.tanker_id ?? raw.tankerId ?? null,
        carrierId: raw.carrier_id ?? raw.carrierId ?? null,
        alloc,
        totalGallons,
        customCost: toPos(raw.custom_cost ?? raw.customCost) || null,
        compartmentPlan: Array.isArray(raw.compartment_plan ?? raw.compartmentPlan)
            ? (raw.compartment_plan ?? raw.compartmentPlan)
            : null,
        notes: String(raw.notes || '').trim()
    };
}

function computeUrgencyForOrderDate(orderDate, cleanStart) {
    const diffFromStart = Math.round(
        (Date.parse(`${orderDate}T12:00:00Z`) - Date.parse(`${cleanStart}T12:00:00Z`)) / 86400000
    );
    return diffFromStart <= 0
        ? 'HOY'
        : diffFromStart === 1
            ? 'MAÑANA'
            : diffFromStart <= 6
                ? 'ESTA_SEMANA'
                : 'PROXIMO';
}

function resolveTankerMeta(tankerId, carrierId, fallbackCode, fallbackCarrierName, totalGallons, pipas, carrierNameById) {
    const matched = tankerId !== null && tankerId !== undefined && tankerId !== ''
        ? (pipas || []).find((p) => String(p.id) === String(tankerId))
        : null;
    if (matched) {
        const slots = extractTankerSlots(matched);
        const cap = toPos(matched.totalCapacity) || slots.reduce((s, x) => s + x.capacity, 0);
        const resolvedCarrierId = matched.carrier_id || carrierId || null;
        return {
            id: matched.id,
            code: matched.code || `Pipa #${matched.id}`,
            carrier_id: resolvedCarrierId,
            carrier_name: carrierNameById.get(String(resolvedCarrierId)) || matched.carrier_name || fallbackCarrierName,
            totalCapacity: cap
        };
    }
    const resolvedCarrierId = carrierId || null;
    return {
        id: null,
        code: fallbackCode,
        carrier_id: resolvedCarrierId,
        carrier_name: (resolvedCarrierId && carrierNameById.get(String(resolvedCarrierId))) || fallbackCarrierName,
        totalCapacity: totalGallons
    };
}

function dominantFuelFromAlloc(alloc = {}) {
    let best = 'D';
    let bestVal = -1;
    for (const f of FUEL_KEYS) {
        const v = toPos(alloc[f]);
        if (v > bestVal) {
            bestVal = v;
            best = f;
        }
    }
    return best;
}

/**
 * Simula día a día el consumo de tanques y genera un plan completo de pipas para
 * 1 semana (7d), quincena (14d) o 1 mes (30d) por estación o para toda la red.
 */
export function simulateFuelOrderPlan({
    stationsData = [],
    startDate = '',
    horizonDays = 7,
    stationFilter = 'TODAS',
    pipas = [],
    carriers = [],
    portalOrders = [],
    preciosCombustible = [],
    priceOverrides = null,
    preferredCarrierId = '',
    preferredTankerId = '',
    safetyBufferDays = 1.2,
    leadTimeDays = 1,
    useWeekdaySeasonality = true,
    noSundayDeliveries = false,
    avoidOverflow = true,
    maxBudgetPerTrip = 0,
    demandMultiplierPct = 0,
    stationOverrides = [],
    directClientOrders = []
} = {}) {
    const cleanStart = normalizeYMD(startDate) || new Date().toISOString().slice(0, 10);
    const daysCount = Math.max(1, Math.min(60, parseInt(horizonDays, 10) || 7));
    const bufferDays = Math.max(0.2, Math.min(5, Number(safetyBufferDays) || 1.2));
    const leadDays = Math.max(0, Math.min(5, parseInt(leadTimeDays, 10) || 0));
    const demandFactor = Math.max(0.5, Math.min(2.0, 1 + ((Number(demandMultiplierPct) || 0) / 100)));

    const carrierNameById = new Map(
        (carriers || []).map((c) => [String(c.id), c.description || c.name || c.code || `Transp. #${c.id}`])
    );

    const includeOnlyClients = stationFilter === 'CLIENTES';
    const filteredStations = includeOnlyClients
        ? []
        : (stationsData || []).filter((st) => {
            if (!st || !st.id_empresa) return false;
            if (stationFilter && stationFilter !== 'TODAS') {
                return String(st.id_empresa) === String(stationFilter);
            }
            return true;
        });

    const normalizedOverrides = (stationOverrides || []).map(normalizeOverrideEntry);
    const normalizedClientOrders = (directClientOrders || []).map((o) =>
        normalizeOverrideEntry({ ...o, item_type: 'direct_client', action_type: 'upsert' })
    );

    const horizonDates = Array.from({ length: daysCount }, (_, idx) => {
        const ymd = shiftYMD(cleanStart, idx);
        return { dayIdx: idx, ...getDateInfo(ymd) };
    });

    const allTrips = [];
    const allExistingOrders = [];
    const stationSummaries = [];
    const dayMap = new Map(
        horizonDates.map((d) => [
            d.ymd,
            {
                ...d,
                weekIndex: Math.floor(d.dayIdx / 7) + 1,
                trips: [],
                orderReminders: [],
                existingOrders: [],
                totalGallons: 0,
                totalCost: 0,
                alerts: []
            }
        ])
    );

    let editedTripsCount = 0;
    let skippedDaysCount = 0;

    for (const st of filteredStations) {
        const stationId = String(st.id_empresa);
        const stationName = st.estacion || st.titulo || `Estación ${stationId}`;
        const tanques = st.tanques_detalle || {};
        const activeFuels = FUEL_KEYS.filter((f) => toPos(tanques[f]?.capacidad) > 0);
        if (!activeFuels.length) continue;

        const derivedPrices = deriveDefaultFuelPrices({
            preciosCombustible,
            portalOrders,
            stationTitle: stationName
        });
        const pricesByFuel = {
            D: toPos(priceOverrides?.D) || derivedPrices.D,
            R: toPos(priceOverrides?.R) || derivedPrices.R,
            S: toPos(priceOverrides?.S) || derivedPrices.S,
            I: toPos(priceOverrides?.I) || derivedPrices.I
        };

        const profile = buildWeekdayDemandProfile(tanques, st.promedio_ventana);
        const stock = {};
        const initialStock = {};
        const capacity = {};
        const reserve = {};
        const avgDaily = {};

        FUEL_KEYS.forEach((f) => {
            stock[f] = toPos(tanques[f]?.inventario);
            initialStock[f] = stock[f];
            capacity[f] = toPos(tanques[f]?.capacidad);
            reserve[f] = toPos(tanques[f]?.reserva);
            avgDaily[f] = round2(profile.flat[f] * demandFactor);
        });

        // Indexar overrides de escenario de esta estación
        const upsertsByDate = new Map();
        const skipOverrideByDate = new Map();
        const suppressedDates = new Set();

        normalizedOverrides.forEach((ovr) => {
            if (String(ovr.stationId) !== stationId) return;
            if (!ovr.deliveryDate) return;

            if (ovr.action === 'skip') {
                skipOverrideByDate.set(ovr.deliveryDate, ovr);
                suppressedDates.add(ovr.deliveryDate);
                if (dayMap.has(ovr.deliveryDate)) skippedDaysCount += 1;
                if (ovr.originalDate) suppressedDates.add(ovr.originalDate);
                return;
            }

            if (ovr.totalGallons <= 0) return;
            if (!upsertsByDate.has(ovr.deliveryDate)) upsertsByDate.set(ovr.deliveryDate, []);
            upsertsByDate.get(ovr.deliveryDate).push(ovr);
            suppressedDates.add(ovr.deliveryDate);
            if (ovr.originalDate) suppressedDates.add(ovr.originalDate);
        });

        // Indexar pedidos ya programados/pendientes por fecha dentro de la ventana
        const scheduledByDate = new Map();
        (st.pedidos || []).forEach((ord) => {
            const rawDate = normalizeYMD(ord.fecha) || cleanStart;
            const effectiveDate = rawDate < cleanStart ? cleanStart : rawDate;
            if (!dayMap.has(effectiveDate)) return;

            const entry = {
                id_pedido: ord.id_pedido,
                numero: ord.numero || '',
                stationId,
                stationName,
                fecha: effectiveDate,
                originalDate: rawDate,
                D: toPos(ord.diesel ?? ord.pendiente_diesel),
                R: toPos(ord.regular ?? ord.pendiente_regular),
                S: toPos(ord.super ?? ord.pendiente_super),
                I: toPos(ord.iondiesel ?? ord.pendiente_iondiesel),
                totalGallons: toPos(ord.total_galones) || (toPos(ord.diesel) + toPos(ord.regular) + toPos(ord.super) + toPos(ord.iondiesel)),
                transportista: ord.transportista_nombre || 'Sin asignar',
                pipa: ord.pipa_placa || 'Sin asignar'
            };
            if (entry.totalGallons <= 0) return;

            if (!scheduledByDate.has(effectiveDate)) scheduledByDate.set(effectiveDate, []);
            scheduledByDate.get(effectiveDate).push(entry);
            allExistingOrders.push(entry);
            dayMap.get(effectiveDate).existingOrders.push(entry);
        });

        const stationTrips = [];
        const dailyTimeline = [];
        let minDaysProjected = Infinity;

        const getDemandForDay = (fuel, dow) => {
            const base = useWeekdaySeasonality ? profile.byDow[fuel][dow] : profile.flat[fuel];
            return round2(base * demandFactor);
        };

        for (let idx = 0; idx < horizonDates.length; idx++) {
            const dInfo = horizonDates[idx];
            const dayBucket = dayMap.get(dInfo.ymd);
            const isSunday = dInfo.dow === 0;
            const isSaturday = dInfo.dow === 6;
            const stockBeforeArrivals = { ...stock };

            // A) Recibir entregas ya programadas en RRS para este día
            const arrivingExisting = scheduledByDate.get(dInfo.ymd) || [];
            arrivingExisting.forEach((ex) => {
                FUEL_KEYS.forEach((f) => {
                    if (ex[f] > 0) {
                        stock[f] = round2(stock[f] + ex[f]);
                    }
                });
            });
            const stockAfterExisting = { ...stock };

            // B) Demanda del día actual y del día siguiente (si evitamos entregas en domingo)
            const demandToday = {};
            const demandTomorrow = {};
            const tomorrowDow = (dInfo.dow + 1) % 7;
            FUEL_KEYS.forEach((f) => {
                demandToday[f] = getDemandForDay(f, dInfo.dow);
                demandTomorrow[f] = getDemandForDay(f, tomorrowDow);
            });

            // C) Evaluar necesidad de despacho de pipa hoy
            const evaluateTrigger = () => {
                let worstFuel = null;
                let worstDays = Infinity;
                let emergencyDry = false;

                for (const f of activeFuels) {
                    const dailyAvg = avgDaily[f];
                    if (dailyAvg <= 0) continue;

                    const endToday = stock[f] - demandToday[f];
                    const daysEndToday = (endToday - reserve[f]) / dailyAvg;
                    if (endToday <= 0) emergencyDry = true;

                    let effectiveDays = daysEndToday;
                    // Si es sábado y se evitan descargas en domingo, mirar también el cierre del domingo
                    if (noSundayDeliveries && isSaturday) {
                        const endSunday = endToday - demandTomorrow[f];
                        const daysEndSunday = (endSunday - reserve[f]) / dailyAvg;
                        effectiveDays = Math.min(daysEndToday, daysEndSunday);
                    }

                    if (effectiveDays < worstDays) {
                        worstDays = effectiveDays;
                        worstFuel = f;
                    }
                }

                const shouldDispatch = worstFuel !== null && worstDays < bufferDays;
                if (noSundayDeliveries && isSunday && !emergencyDry) {
                    return { shouldDispatch: false, triggerFuel: worstFuel, worstDays, emergencyDry: false };
                }
                return { shouldDispatch, triggerFuel: worstFuel, worstDays, emergencyDry };
            };

            const dayPlannedTrips = [];

            // A2) Aplicar overrides manuales/editados de escenario para esta fecha
            const dayOverrides = upsertsByDate.get(dInfo.ymd) || [];
            for (const ovr of dayOverrides) {
                const checkBefore = evaluateTrigger();
                FUEL_KEYS.forEach((f) => {
                    if (ovr.alloc[f] > 0) {
                        stock[f] = round2(stock[f] + ovr.alloc[f]);
                    }
                });

                const tankerInfo = resolveTankerMeta(
                    ovr.tankerId,
                    ovr.carrierId,
                    'Manual',
                    'Manual',
                    ovr.totalGallons,
                    pipas,
                    carrierNameById
                );
                const estimatedCost = round2(
                    (ovr.alloc.D * pricesByFuel.D) +
                    (ovr.alloc.R * pricesByFuel.R) +
                    (ovr.alloc.S * pricesByFuel.S) +
                    (ovr.alloc.I * pricesByFuel.I)
                );
                const rawOrderDate = shiftYMD(dInfo.ymd, -leadDays);
                const orderDate = rawOrderDate < cleanStart ? cleanStart : rawOrderDate;
                const orderInfo = getDateInfo(orderDate);
                const urgency = computeUrgencyForOrderDate(orderDate, cleanStart);
                const trigFuel = checkBefore.triggerFuel || dominantFuelFromAlloc(ovr.alloc);
                const isEdited = Boolean(ovr.originalDate);
                if (isEdited) editedTripsCount += 1;

                const trip = {
                    id: `ovr-${ovr.id ?? `${stationId}-${dInfo.ymd}`}`,
                    overrideId: ovr.id,
                    originalDate: ovr.originalDate,
                    isEdited,
                    isManual: !isEdited,
                    isDirectClient: false,
                    notes: ovr.notes,
                    stationId,
                    stationName,
                    deliveryDate: dInfo.ymd,
                    deliveryDayShort: dInfo.dayShort,
                    deliveryDayFull: dInfo.dayFull,
                    deliveryLabelDM: dInfo.labelDM,
                    deliveryLabelDMY: dInfo.labelDMY,
                    orderDate,
                    orderDayShort: orderInfo.dayShort,
                    orderLabelDM: orderInfo.labelDM,
                    orderLabelDMY: orderInfo.labelDMY,
                    weekIndex: Math.floor(idx / 7) + 1,
                    urgency,
                    emergencySunday: false,
                    triggerFuel: trigFuel,
                    triggerFuelLabel: FUEL_META[trigFuel]?.label || trigFuel,
                    daysBeforeTrip: Number.isFinite(checkBefore.worstDays) ? round2(Math.max(0, checkBefore.worstDays)) : 0,
                    tanker: tankerInfo,
                    alloc: { ...ovr.alloc },
                    totalGallons: ovr.totalGallons,
                    utilizationPct: tankerInfo.totalCapacity > 0 ? Math.round((ovr.totalGallons / tankerInfo.totalCapacity) * 100) : 100,
                    estimatedCost,
                    pricesUsed: { ...pricesByFuel },
                    compartmentPlan: ovr.compartmentPlan || [],
                    compartmentSummary: summarizeCompartments(ovr.compartmentPlan || [])
                };

                dayPlannedTrips.push(trip);
                stationTrips.push(trip);
                allTrips.push(trip);

                dayBucket.trips.push(trip);
                dayBucket.totalGallons = round2(dayBucket.totalGallons + trip.totalGallons);
                dayBucket.totalCost = round2(dayBucket.totalCost + trip.estimatedCost);

                if (dayMap.has(orderDate)) {
                    dayMap.get(orderDate).orderReminders.push(trip);
                }
            }

            // C2) Despacho automático IA (solo si la fecha no está suprimida por editado/movido/omitido)
            if (!suppressedDates.has(dInfo.ymd)) {
                for (let tripSeq = 1; tripSeq <= 2; tripSeq++) {
                    const check = evaluateTrigger();
                    if (!check.shouldDispatch) break;

                    // Construir matriz virtual para el motor de compartimientos
                    const matrixE1 = {};
                    activeFuels.forEach((f) => {
                        matrixE1[f] = {
                            capacidad: capacity[f],
                            inventario: Math.max(0, stock[f]),
                            programado: 0,
                            reserva: reserve[f],
                            promedio: avgDaily[f]
                        };
                    });

                    const selected = selectBestTankerForSimulation({
                        pipas,
                        preferredTankerId,
                        preferredCarrierId,
                        matrixE1,
                        triggerFuel: check.triggerFuel,
                        pricesByFuel,
                        maxBudget: maxBudgetPerTrip,
                        avoidOverflow
                    });

                    if (!selected || !selected.plan?.ok || selected.plan.totalGallons <= 0) {
                        const alertMsg = `${stationName}: ${FUEL_META[check.triggerFuel]?.label || check.triggerFuel} bajo el umbral el ${dInfo.labelDM}, pero no hubo pipa compatible con el espacio/tope actual.`;
                        dayBucket.alerts.push(alertMsg);
                        break;
                    }

                    const { tanker, plan } = selected;
                    const alloc = {
                        D: toPos(plan.allocE1?.D),
                        R: toPos(plan.allocE1?.R),
                        S: toPos(plan.allocE1?.S),
                        I: toPos(plan.allocE1?.I)
                    };

                    FUEL_KEYS.forEach((f) => {
                        stock[f] = round2(stock[f] + alloc[f]);
                    });

                    const rawOrderDate = shiftYMD(dInfo.ymd, -leadDays);
                    const orderDate = rawOrderDate < cleanStart ? cleanStart : rawOrderDate;
                    const orderInfo = getDateInfo(orderDate);
                    const urgency = computeUrgencyForOrderDate(orderDate, cleanStart);

                    const trip = {
                        id: `plan-${stationId}-${dInfo.ymd}-${tripSeq}`,
                        isEdited: false,
                        isManual: false,
                        isDirectClient: false,
                        notes: '',
                        stationId,
                        stationName,
                        deliveryDate: dInfo.ymd,
                        deliveryDayShort: dInfo.dayShort,
                        deliveryDayFull: dInfo.dayFull,
                        deliveryLabelDM: dInfo.labelDM,
                        deliveryLabelDMY: dInfo.labelDMY,
                        orderDate,
                        orderDayShort: orderInfo.dayShort,
                        orderLabelDM: orderInfo.labelDM,
                        orderLabelDMY: orderInfo.labelDMY,
                        weekIndex: Math.floor(idx / 7) + 1,
                        urgency,
                        emergencySunday: Boolean(noSundayDeliveries && isSunday && check.emergencyDry),
                        triggerFuel: check.triggerFuel,
                        triggerFuelLabel: FUEL_META[check.triggerFuel]?.label || check.triggerFuel,
                        daysBeforeTrip: round2(Math.max(0, check.worstDays)),
                        tanker: {
                            id: tanker.id,
                            code: tanker.code || `Pipa #${tanker.id}`,
                            carrier_id: tanker.carrier_id || null,
                            carrier_name: carrierNameById.get(String(tanker.carrier_id)) || tanker.carrier_name || 'Transportista',
                            totalCapacity: plan.tankerCapacity
                        },
                        alloc,
                        totalGallons: plan.totalGallons,
                        utilizationPct: plan.tankerCapacity > 0 ? Math.round((plan.totalGallons / plan.tankerCapacity) * 100) : 0,
                        estimatedCost: round2(plan.totalCost),
                        pricesUsed: { ...pricesByFuel },
                        compartmentPlan: plan.compartmentPlan || [],
                        compartmentSummary: summarizeCompartments(plan.compartmentPlan)
                    };

                    dayPlannedTrips.push(trip);
                    stationTrips.push(trip);
                    allTrips.push(trip);

                    dayBucket.trips.push(trip);
                    dayBucket.totalGallons = round2(dayBucket.totalGallons + trip.totalGallons);
                    dayBucket.totalCost = round2(dayBucket.totalCost + trip.estimatedCost);

                    if (dayMap.has(orderDate)) {
                        dayMap.get(orderDate).orderReminders.push(trip);
                    }

                    // Si la primera pipa ya subió el combustible crítico sobre el umbral, no duplicar viaje el mismo día
                    const afterFirst = evaluateTrigger();
                    if (!afterFirst.shouldDispatch) break;
                }
            }

            // D) Consumir ventas del día
            const endStocks = {};
            const endPct = {};
            const endDays = {};
            let dayMinDays = Infinity;

            activeFuels.forEach((f) => {
                stock[f] = Math.max(0, round2(stock[f] - demandToday[f]));
                endStocks[f] = stock[f];
                endPct[f] = capacity[f] > 0 ? Math.min(100, Math.round((stock[f] / capacity[f]) * 100)) : 0;
                const dLeft = avgDaily[f] > 0 ? Math.max(0, round2((stock[f] - reserve[f]) / avgDaily[f])) : 99;
                endDays[f] = dLeft;
                if (avgDaily[f] > 0 && dLeft < dayMinDays) {
                    dayMinDays = dLeft;
                }
            });

            if (dayMinDays < minDaysProjected) {
                minDaysProjected = dayMinDays;
            }

            const skipOvr = skipOverrideByDate.get(dInfo.ymd) || null;
            dailyTimeline.push({
                date: dInfo.ymd,
                dayShort: dInfo.dayShort,
                labelDM: dInfo.labelDM,
                startStocks: stockBeforeArrivals,
                stockAfterExisting,
                endStocks,
                endPct,
                endDays,
                minDays: Number.isFinite(dayMinDays) ? round2(dayMinDays) : null,
                plannedTripsCount: dayPlannedTrips.length,
                existingOrdersCount: arrivingExisting.length,
                isSkipped: Boolean(skipOvr),
                skipOverrideId: skipOvr?.id ?? null
            });
        }

        const stGallons = { D: 0, R: 0, S: 0, I: 0 };
        let stCost = 0;
        stationTrips.forEach((t) => {
            FUEL_KEYS.forEach((f) => { stGallons[f] += t.alloc[f]; });
            stCost += t.estimatedCost;
        });

        stationSummaries.push({
            stationId,
            stationName,
            fechaLectura: st.fecha_lectura || '',
            hasSeasonality: profile.hasSeasonality,
            pricesByFuel,
            stationMeta: {
                capacity,
                reserve,
                avgDaily,
                initialStock
            },
            tripCount: stationTrips.length,
            existingCount: allExistingOrders.filter((e) => e.stationId === stationId).length,
            gallonsByFuel: stGallons,
            totalGallons: round2(stGallons.D + stGallons.R + stGallons.S + stGallons.I),
            totalCost: round2(stCost),
            nextOrderDate: stationTrips[0]?.orderDate || null,
            nextOrderLabel: stationTrips[0] ? `${stationTrips[0].orderDayShort} ${stationTrips[0].orderLabelDM}` : 'Cubierta',
            nextDeliveryDate: stationTrips[0]?.deliveryDate || null,
            minDaysProjected: Number.isFinite(minDaysProjected) ? round2(minDaysProjected) : null,
            dailyTimeline
        });
    }

    // -----------------------------------------------------------------------
    // Despachos Directos a Clientes: NO afectan inventario ni promedio de ninguna estación
    // -----------------------------------------------------------------------
    const includeDirectClients = !stationFilter || stationFilter === 'TODAS' || stationFilter === 'CLIENTES';
    const clientTrips = [];
    let outsideHorizonClientOrdersCount = 0;

    if (includeDirectClients && normalizedClientOrders.length > 0) {
        normalizedClientOrders.forEach((order, cIdx) => {
            if (!order.clientName || order.totalGallons <= 0) return;
            if (!order.deliveryDate || !dayMap.has(order.deliveryDate)) {
                outsideHorizonClientOrdersCount += 1;
                return;
            }

            const derivedClientPrices = deriveDefaultFuelPrices({
                preciosCombustible,
                portalOrders,
                stationTitle: order.brand && order.brand !== 'OTRA' ? order.brand : ''
            });
            const clientPrices = {
                D: toPos(priceOverrides?.D) || derivedClientPrices.D,
                R: toPos(priceOverrides?.R) || derivedClientPrices.R,
                S: toPos(priceOverrides?.S) || derivedClientPrices.S,
                I: toPos(priceOverrides?.I) || derivedClientPrices.I
            };

            const dayBucket = dayMap.get(order.deliveryDate);
            const dInfo = getDateInfo(order.deliveryDate);
            const rawOrderDate = shiftYMD(order.deliveryDate, -leadDays);
            const orderDate = rawOrderDate < cleanStart ? cleanStart : rawOrderDate;
            const orderInfo = getDateInfo(orderDate);
            const urgency = computeUrgencyForOrderDate(orderDate, cleanStart);
            const calcCost = round2(
                (order.alloc.D * clientPrices.D) +
                (order.alloc.R * clientPrices.R) +
                (order.alloc.S * clientPrices.S) +
                (order.alloc.I * clientPrices.I)
            );
            const estimatedCost = order.customCost ? round2(order.customCost) : calcCost;
            const tankerInfo = resolveTankerMeta(
                order.tankerId,
                order.carrierId,
                'Directo',
                'Despacho Directo',
                order.totalGallons,
                pipas,
                carrierNameById
            );
            const clientKey = order.clientName.toUpperCase();
            const domFuel = dominantFuelFromAlloc(order.alloc);

            const trip = {
                id: `cli-${order.id ?? cIdx}`,
                clientOrderId: order.id,
                isDirectClient: true,
                isManual: true,
                isEdited: false,
                clientName: order.clientName,
                brand: order.brand || 'OTRA',
                stationId: `CLIENT:${clientKey}`,
                stationName: `Cliente: ${order.clientName}`,
                deliveryDate: order.deliveryDate,
                deliveryDayShort: dInfo.dayShort,
                deliveryDayFull: dInfo.dayFull,
                deliveryLabelDM: dInfo.labelDM,
                deliveryLabelDMY: dInfo.labelDMY,
                orderDate,
                orderDayShort: orderInfo.dayShort,
                orderLabelDM: orderInfo.labelDM,
                orderLabelDMY: orderInfo.labelDMY,
                weekIndex: dayBucket.weekIndex,
                urgency,
                emergencySunday: false,
                triggerFuel: domFuel,
                triggerFuelLabel: 'Despacho Directo',
                daysBeforeTrip: null,
                customCost: order.customCost,
                notes: order.notes,
                tanker: tankerInfo,
                alloc: { ...order.alloc },
                totalGallons: order.totalGallons,
                utilizationPct: tankerInfo.totalCapacity > 0 ? Math.round((order.totalGallons / tankerInfo.totalCapacity) * 100) : 100,
                estimatedCost,
                pricesUsed: { ...clientPrices },
                compartmentPlan: order.compartmentPlan || [],
                compartmentSummary: summarizeCompartments(order.compartmentPlan || [])
            };

            clientTrips.push(trip);
            allTrips.push(trip);
            dayBucket.trips.push(trip);
            dayBucket.totalGallons = round2(dayBucket.totalGallons + trip.totalGallons);
            dayBucket.totalCost = round2(dayBucket.totalCost + trip.estimatedCost);
            if (dayMap.has(orderDate)) {
                dayMap.get(orderDate).orderReminders.push(trip);
            }
        });
    }

    // Construir resúmenes agrupados por cliente directo
    const clientSummaryMap = new Map();
    clientTrips.forEach((t) => {
        const key = t.stationId;
        if (!clientSummaryMap.has(key)) {
            clientSummaryMap.set(key, {
                stationId: key,
                stationName: t.stationName,
                clientName: t.clientName,
                brand: t.brand || 'OTRA',
                isDirectClient: true,
                tripCount: 0,
                existingCount: 0,
                gallonsByFuel: { D: 0, R: 0, S: 0, I: 0 },
                totalGallons: 0,
                totalCost: 0,
                trips: []
            });
        }
        const entry = clientSummaryMap.get(key);
        entry.tripCount += 1;
        FUEL_KEYS.forEach((f) => { entry.gallonsByFuel[f] = round2(entry.gallonsByFuel[f] + t.alloc[f]); });
        entry.totalGallons = round2(entry.totalGallons + t.totalGallons);
        entry.totalCost = round2(entry.totalCost + t.estimatedCost);
        entry.trips.push(t);
    });
    const clientSummaries = Array.from(clientSummaryMap.values()).map((c) => {
        c.trips.sort((a, b) => a.orderDate.localeCompare(b.orderDate) || a.deliveryDate.localeCompare(b.deliveryDate));
        const nextTrip = c.trips[0];
        return {
            stationId: c.stationId,
            stationName: c.stationName,
            clientName: c.clientName,
            brand: c.brand,
            isDirectClient: true,
            tripCount: c.tripCount,
            existingCount: 0,
            gallonsByFuel: c.gallonsByFuel,
            totalGallons: c.totalGallons,
            totalCost: c.totalCost,
            nextOrderDate: nextTrip?.orderDate || null,
            nextOrderLabel: nextTrip ? `${nextTrip.orderDayShort} ${nextTrip.orderLabelDM}` : '—'
        };
    }).sort((a, b) => a.clientName.localeCompare(b.clientName, 'es'));

    // Orden cronológico: primero fecha en que hay que pedir, luego descarga, luego estación
    allTrips.sort((a, b) =>
        a.orderDate.localeCompare(b.orderDate) ||
        a.deliveryDate.localeCompare(b.deliveryDate) ||
        a.stationName.localeCompare(b.stationName, 'es')
    );

    const calendarDays = horizonDates.map((d) => dayMap.get(d.ymd));

    // Resumen semanal (Semana 1..N)
    const weekMap = new Map();
    calendarDays.forEach((day) => {
        if (!weekMap.has(day.weekIndex)) {
            weekMap.set(day.weekIndex, {
                weekIndex: day.weekIndex,
                weekLabel: `Semana ${day.weekIndex}`,
                startDate: day.ymd,
                endDate: day.ymd,
                startLabel: day.labelDM,
                endLabel: day.labelDM,
                tripCount: 0,
                existingCount: 0,
                gallonsByFuel: { D: 0, R: 0, S: 0, I: 0 },
                totalGallons: 0,
                totalCost: 0
            });
        }
        const wk = weekMap.get(day.weekIndex);
        wk.endDate = day.ymd;
        wk.endLabel = day.labelDM;
        wk.existingCount += day.existingOrders.length;
        day.trips.forEach((t) => {
            wk.tripCount += 1;
            FUEL_KEYS.forEach((f) => { wk.gallonsByFuel[f] += t.alloc[f]; });
            wk.totalGallons = round2(wk.totalGallons + t.totalGallons);
            wk.totalCost = round2(wk.totalCost + t.estimatedCost);
        });
    });
    const weeklySummary = Array.from(weekMap.values()).sort((a, b) => a.weekIndex - b.weekIndex);

    const totalDiesel = round2(allTrips.reduce((s, t) => s + t.alloc.D, 0));
    const totalRegular = round2(allTrips.reduce((s, t) => s + t.alloc.R, 0));
    const totalSuper = round2(allTrips.reduce((s, t) => s + t.alloc.S, 0));
    const totalIon = round2(allTrips.reduce((s, t) => s + t.alloc.I, 0));
    const totalGallons = round2(totalDiesel + totalRegular + totalSuper + totalIon);
    const totalCost = round2(allTrips.reduce((s, t) => s + t.estimatedCost, 0));
    const urgentTodayCount = allTrips.filter((t) => t.urgency === 'HOY').length;
    const directClientTripsCount = clientTrips.length;
    const directClientGallons = round2(clientTrips.reduce((s, t) => s + t.totalGallons, 0));
    const directClientCost = round2(clientTrips.reduce((s, t) => s + t.estimatedCost, 0));
    const weeksSpan = Math.max(1, daysCount / 7);

    return {
        startDate: cleanStart,
        endDate: horizonDates[horizonDates.length - 1]?.ymd || cleanStart,
        horizonDays: daysCount,
        trips: allTrips,
        existingOrders: allExistingOrders,
        calendarDays,
        weeklySummary,
        stationSummaries,
        clientSummaries,
        totals: {
            totalTrips: allTrips.length,
            urgentTodayCount,
            existingOrdersCount: allExistingOrders.length,
            totalDiesel,
            totalRegular,
            totalSuper,
            totalIon,
            totalGallons,
            totalCost,
            directClientTripsCount,
            directClientGallons,
            directClientCost,
            editedTripsCount,
            skippedDaysCount,
            outsideHorizonClientOrdersCount,
            avgTripsPerWeek: round2(allTrips.length / weeksSpan),
            avgWeeklyCost: round2(totalCost / weeksSpan),
            nextTrip: allTrips[0] || null
        }
    };
}

/**
 * Construye una matriz ordenada por Estación × Semana y Estación × Día a partir de un plan
 * generado por `simulateFuelOrderPlan`, optimizada para visualización ejecutiva y reportes PDF.
 */
export function buildStationWeekMatrix(plan) {
    if (!plan || !Array.isArray(plan.stationSummaries) || !Array.isArray(plan.calendarDays)) {
        return { weeks: [], rows: [], dailyTotals: [] };
    }

    const weeks = (plan.weeklySummary || []).map((w) => ({
        ...w,
        days: plan.calendarDays.filter((d) => d.weekIndex === w.weekIndex)
    }));

    const buildMatrixRow = (st, isDirectClient = false) => {
        const upper = String(st.stationName || '').toUpperCase();
        const brand = isDirectClient
            ? (st.brand || 'OTRA')
            : (upper.includes('PUMA') ? 'PUMA' : upper.includes('SHELL') ? 'SHELL' : 'OTRA');

        const timelineByDate = new Map((st.dailyTimeline || []).map((t) => [t.date, t]));
        const cellsByDay = {};

        plan.calendarDays.forEach((d) => {
            const trips = (d.trips || []).filter((t) => String(t.stationId) === String(st.stationId));
            const existing = isDirectClient
                ? []
                : (d.existingOrders || []).filter((e) => String(e.stationId) === String(st.stationId));
            const orderReminders = (d.orderReminders || []).filter((t) => String(t.stationId) === String(st.stationId));
            cellsByDay[d.ymd] = {
                date: d.ymd,
                weekIndex: d.weekIndex,
                trips,
                existing,
                orderReminders,
                timeline: timelineByDate.get(d.ymd) || null,
                totalGallons: round2(trips.reduce((s, t) => s + t.totalGallons, 0)),
                totalCost: round2(trips.reduce((s, t) => s + t.estimatedCost, 0))
            };
        });

        const cellsByWeek = weeks.map((w) => {
            const trips = [];
            const existing = [];
            w.days.forEach((d) => {
                const cell = cellsByDay[d.ymd];
                if (!cell) return;
                trips.push(...cell.trips);
                existing.push(...cell.existing);
            });
            trips.sort((a, b) => a.deliveryDate.localeCompare(b.deliveryDate) || a.orderDate.localeCompare(b.orderDate));
            existing.sort((a, b) => a.fecha.localeCompare(b.fecha));
            return {
                weekIndex: w.weekIndex,
                trips,
                existing,
                tripCount: trips.length,
                existingCount: existing.length,
                totalGallons: round2(trips.reduce((s, t) => s + t.totalGallons, 0)),
                existingGallons: round2(existing.reduce((s, e) => s + e.totalGallons, 0)),
                totalCost: round2(trips.reduce((s, t) => s + t.estimatedCost, 0))
            };
        });

        return {
            stationId: st.stationId,
            stationName: st.stationName,
            clientName: isDirectClient ? (st.clientName || st.stationName) : null,
            isDirectClient,
            brand,
            tripCount: st.tripCount,
            existingCount: st.existingCount,
            totalGallons: st.totalGallons,
            totalCost: st.totalCost,
            nextOrderLabel: st.nextOrderLabel,
            cellsByWeek,
            cellsByDay
        };
    };

    const rows = plan.stationSummaries.map((st) => buildMatrixRow(st, false));
    if (Array.isArray(plan.clientSummaries) && plan.clientSummaries.length > 0) {
        plan.clientSummaries.forEach((cl) => rows.push(buildMatrixRow(cl, true)));
    }

    const dailyTotals = plan.calendarDays.map((d) => ({
        date: d.ymd,
        weekIndex: d.weekIndex,
        dayShort: d.dayShort,
        labelDM: d.labelDM,
        tripCount: (d.trips || []).length,
        existingCount: (d.existingOrders || []).length,
        orderRemindersCount: (d.orderReminders || []).length,
        totalGallons: round2(d.totalGallons || 0),
        totalCost: round2(d.totalCost || 0)
    }));

    return { weeks, rows, dailyTotals };
}

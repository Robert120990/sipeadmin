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
    demandMultiplierPct = 0
} = {}) {
    const cleanStart = normalizeYMD(startDate) || new Date().toISOString().slice(0, 10);
    const daysCount = Math.max(1, Math.min(60, parseInt(horizonDays, 10) || 7));
    const bufferDays = Math.max(0.2, Math.min(5, Number(safetyBufferDays) || 1.2));
    const leadDays = Math.max(0, Math.min(5, parseInt(leadTimeDays, 10) || 0));
    const demandFactor = Math.max(0.5, Math.min(2.0, 1 + ((Number(demandMultiplierPct) || 0) / 100)));

    const carrierNameById = new Map(
        (carriers || []).map((c) => [String(c.id), c.description || c.name || c.code || `Transp. #${c.id}`])
    );

    const filteredStations = (stationsData || []).filter((st) => {
        if (!st || !st.id_empresa) return false;
        if (stationFilter && stationFilter !== 'TODAS') {
            return String(st.id_empresa) === String(stationFilter);
        }
        return true;
    });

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
        const capacity = {};
        const reserve = {};
        const avgDaily = {};

        FUEL_KEYS.forEach((f) => {
            stock[f] = toPos(tanques[f]?.inventario);
            capacity[f] = toPos(tanques[f]?.capacidad);
            reserve[f] = toPos(tanques[f]?.reserva);
            avgDaily[f] = round2(profile.flat[f] * demandFactor);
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

            // A) Recibir entregas ya programadas en RRS para este día
            const arrivingExisting = scheduledByDate.get(dInfo.ymd) || [];
            arrivingExisting.forEach((ex) => {
                FUEL_KEYS.forEach((f) => {
                    if (ex[f] > 0) {
                        stock[f] = round2(stock[f] + ex[f]);
                    }
                });
            });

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
                const diffFromStart = Math.round(
                    (Date.parse(`${orderDate}T12:00:00Z`) - Date.parse(`${cleanStart}T12:00:00Z`)) / 86400000
                );
                const urgency = diffFromStart <= 0
                    ? 'HOY'
                    : diffFromStart === 1
                        ? 'MAÑANA'
                        : diffFromStart <= 6
                            ? 'ESTA_SEMANA'
                            : 'PROXIMO';

                const trip = {
                    id: `plan-${stationId}-${dInfo.ymd}-${tripSeq}`,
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

            dailyTimeline.push({
                date: dInfo.ymd,
                dayShort: dInfo.dayShort,
                labelDM: dInfo.labelDM,
                endStocks,
                endPct,
                endDays,
                minDays: Number.isFinite(dayMinDays) ? round2(dayMinDays) : null,
                plannedTripsCount: dayPlannedTrips.length,
                existingOrdersCount: arrivingExisting.length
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

    const rows = plan.stationSummaries.map((st) => {
        const upper = String(st.stationName || '').toUpperCase();
        const brand = upper.includes('PUMA') ? 'PUMA' : upper.includes('SHELL') ? 'SHELL' : 'OTRA';

        const timelineByDate = new Map((st.dailyTimeline || []).map((t) => [t.date, t]));
        const cellsByDay = {};

        plan.calendarDays.forEach((d) => {
            const trips = (d.trips || []).filter((t) => String(t.stationId) === String(st.stationId));
            const existing = (d.existingOrders || []).filter((e) => String(e.stationId) === String(st.stationId));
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
            brand,
            tripCount: st.tripCount,
            existingCount: st.existingCount,
            totalGallons: st.totalGallons,
            totalCost: st.totalCost,
            nextOrderLabel: st.nextOrderLabel,
            cellsByWeek,
            cellsByDay
        };
    });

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

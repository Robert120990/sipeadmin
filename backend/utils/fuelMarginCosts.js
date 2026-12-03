const FOVIAL_COTRANS = 0.30000;
const IVA_RATE = 0.13;

const round5 = (n) => Math.round(Number(n || 0) * 100000) / 100000;

function parseNumericString(val) {
    if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
    if (val === null || val === undefined) return 0;
    const cleaned = String(val).replace(/,/g, '').trim();
    if (!cleaned) return 0;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : 0;
}

function classifyFuelProduct(name) {
    const u = String(name || '').toUpperCase();
    if (!u) return null;
    if (u.includes('ION')) return 'ion';
    if (u.includes('DIESEL') || u.includes('DIÉSEL')) return 'diesel';
    if (u.includes('REGULAR')) return 'regular';
    if (u.includes('SUPER') || u.includes('SÚPER') || u.includes('PREMIUM') || u.includes('V-POWER')) return 'super';
    return null;
}

function buildBreakdownFromTotal(totalCost, flete, meta = {}) {
    const total = round5(totalCost);
    if (total <= 0) {
        return { base: 0, flete: 0, subtotal: 0, iva: 0, fovial: 0, total: 0, fuente: meta.fuente || 'Sin costo' };
    }
    const safeFlete = round5(flete);
    const subtotal = round5(Math.max(0, (total - FOVIAL_COTRANS) / (1 + IVA_RATE)));
    const iva = round5(Math.max(0, total - FOVIAL_COTRANS - subtotal));
    const base = round5(Math.max(0, subtotal - safeFlete));
    return {
        base,
        flete: safeFlete,
        subtotal,
        iva,
        fovial: FOVIAL_COTRANS,
        total,
        fuente: meta.fuente || 'Factura pipa (portal_pedidos)',
        fecha_factura: meta.fecha_factura || null,
        numero_orden: meta.numero_orden || null
    };
}

function buildBreakdownFromBase(baseCost, flete, meta = {}) {
    const base = round5(baseCost);
    if (base <= 0) {
        return { base: 0, flete: 0, subtotal: 0, iva: 0, fovial: 0, total: 0, fuente: meta.fuente || 'Sin costo' };
    }
    const safeFlete = round5(flete);
    const subtotal = round5(base + safeFlete);
    const iva = round5(subtotal * IVA_RATE);
    const total = round5(subtotal + iva + FOVIAL_COTRANS);
    return {
        base,
        flete: safeFlete,
        subtotal,
        iva,
        fovial: FOVIAL_COTRANS,
        total,
        fuente: meta.fuente || 'Referencia quincenal',
        fecha_factura: meta.fecha_factura || null,
        numero_orden: meta.numero_orden || null
    };
}

function extractInvoiceFuelCosts(orderRow, stationFlete = 0.04) {
    const result = {};
    if (!orderRow) return result;

    const ordenRef = orderRow.numero_orden || orderRow.id || '';
    const fechaRaw = orderRow.fecha_pedido ? String(orderRow.fecha_pedido).slice(0, 10) : '';
    const fuenteLabel = ordenRef
        ? `Factura pipa #${ordenRef}${fechaRaw ? ` (${fechaRaw})` : ''}`
        : `Factura pipa${fechaRaw ? ` (${fechaRaw})` : ''}`;

    let parsedItems = null;
    if (orderRow.items_json) {
        try {
            const raw = typeof orderRow.items_json === 'string'
                ? JSON.parse(orderRow.items_json)
                : orderRow.items_json;
            if (Array.isArray(raw) && raw.length > 0) {
                parsedItems = raw;
            }
        } catch (_err) {
            parsedItems = null;
        }
    }

    if (parsedItems) {
        const accum = {};
        for (const item of parsedItems) {
            const fuelType = classifyFuelProduct(item?.productName);
            if (!fuelType) continue;
            const qty = parseNumericString(item.invoicedQuantity ?? item.quantity ?? item.loadedquantity);
            const totalPrice = parseNumericString(item.totalPrice);
            const pricePerUnit = parseNumericString(item.pricePerUnit);
            const taxUnitPrice = parseNumericString(item.taxUnitPrice);

            let totalUnit = 0;
            if (qty > 0 && totalPrice > 0) {
                totalUnit = totalPrice / qty;
            } else if (pricePerUnit > 0 && taxUnitPrice > 0) {
                totalUnit = pricePerUnit + taxUnitPrice;
            }
            if (totalUnit <= 0) continue;

            if (!accum[fuelType]) {
                accum[fuelType] = { weightedTotal: 0, totalQty: 0, fallbackTotal: totalUnit };
            }
            if (qty > 0) {
                accum[fuelType].weightedTotal += totalUnit * qty;
                accum[fuelType].totalQty += qty;
            }
        }

        for (const [fuelType, agg] of Object.entries(accum)) {
            const unitCost = agg.totalQty > 0 ? agg.weightedTotal / agg.totalQty : agg.fallbackTotal;
            result[fuelType] = buildBreakdownFromTotal(unitCost, stationFlete, {
                fuente: fuenteLabel,
                fecha_factura: fechaRaw || null,
                numero_orden: ordenRef || null
            });
        }
    }

    const colPairs = [
        ['diesel', orderRow.costo_diesel],
        ['regular', orderRow.costo_regular],
        ['super', orderRow.costo_super],
        ['ion', orderRow.costo_ion]
    ];
    for (const [fuelType, rawCol] of colPairs) {
        if (result[fuelType]) continue;
        const colCost = parseNumericString(rawCol);
        if (colCost <= 0) continue;
        const subtotalBeforeTax = Math.max(0, colCost - FOVIAL_COTRANS);
        const totalCost = subtotalBeforeTax * (1 + IVA_RATE) + FOVIAL_COTRANS;
        result[fuelType] = buildBreakdownFromTotal(totalCost, stationFlete, {
            fuente: fuenteLabel,
            fecha_factura: fechaRaw || null,
            numero_orden: ordenRef || null
        });
    }

    return result;
}

function buildLatestPortalCostsMap(orderRows, mapStationCode, stationFletes = {}) {
    const portalCostsMap = {};
    for (const row of (orderRows || [])) {
        const stCode = mapStationCode(row.id_estacion, row.estacion_nombre);
        if (!stCode) continue;
        const flete = stationFletes[stCode] !== undefined ? stationFletes[stCode] : 0.04000;
        const extracted = extractInvoiceFuelCosts(row, flete);
        if (!portalCostsMap[stCode]) portalCostsMap[stCode] = {};
        for (const [fuelType, breakdown] of Object.entries(extracted)) {
            if (!portalCostsMap[stCode][fuelType] && breakdown.total > 0) {
                portalCostsMap[stCode][fuelType] = breakdown;
            }
        }
    }
    return portalCostsMap;
}

function resolveFuelCostBreakdown({
    idEmpresa,
    fuelType,
    portalCostsMap = {},
    stationQuincenalMap = {},
    quincenaRow = null,
    quincenaIsExact = false,
    legacyCostsMap = {},
    stationFletes = {},
    defaultBases = {}
}) {
    const idKey = String(idEmpresa).padStart(3, '0');
    const flete = stationFletes[idKey] !== undefined ? stationFletes[idKey] : 0.04000;

    // 1. Factura / pedido de pipa más reciente en portal_pedidos
    const portalBreakdown = portalCostsMap[idKey]?.[fuelType];
    if (portalBreakdown && portalBreakdown.total > 0) {
        return portalBreakdown;
    }

    // 2. Precio base quincenal por estación vigente
    const stQ = stationQuincenalMap[idKey];
    if (stQ && Number(stQ[`costo_${fuelType}`] || 0) > 0) {
        return buildBreakdownFromBase(stQ[`costo_${fuelType}`], flete, {
            fuente: 'Precio quincenal por estación'
        });
    }

    // 3. Precio de referencia quincenal que cubre exactamente la fecha
    if (quincenaIsExact && quincenaRow && Number(quincenaRow[`precio_${fuelType}`] || 0) > 0) {
        return buildBreakdownFromBase(quincenaRow[`precio_${fuelType}`], flete, {
            fuente: 'Referencia quincenal general'
        });
    }

    // 4. Costo histórico de externalDb
    const legacyKey = fuelType === 'ion' ? 'IONDIESEL' : fuelType.toUpperCase();
    if (legacyCostsMap[idKey] && Number(legacyCostsMap[idKey][legacyKey] || 0) > 0) {
        return buildBreakdownFromBase(legacyCostsMap[idKey][legacyKey], flete, {
            fuente: 'Histórico combustibles_costos'
        });
    }

    // 5. Quincena histórica más cercana
    if (quincenaRow && Number(quincenaRow[`precio_${fuelType}`] || 0) > 0) {
        return buildBreakdownFromBase(quincenaRow[`precio_${fuelType}`], flete, {
            fuente: 'Última quincena registrada'
        });
    }

    // 6. Último recurso: predeterminado de referencia
    const fallbackBase = Number(defaultBases[fuelType] || 0);
    if (fallbackBase > 0) {
        return buildBreakdownFromBase(fallbackBase, flete, {
            fuente: 'Referencia base predeterminada'
        });
    }

    return { base: 0, flete: 0, subtotal: 0, iva: 0, fovial: 0, total: 0, fuente: 'Sin costo' };
}

module.exports = {
    FOVIAL_COTRANS,
    IVA_RATE,
    parseNumericString,
    classifyFuelProduct,
    extractInvoiceFuelCosts,
    buildLatestPortalCostsMap,
    resolveFuelCostBreakdown
};

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

describe('ADM-0037: Sugerencia IA por compartimientos, precios por producto y monto total de pipa', () => {
    const loadModule = async () => {
        const modUrl = pathToFileURL(path.resolve(__dirname, '../../frontend/src/utils/pedidoSuggestionUtils.js')).href;
        return import(modUrl);
    };

    const RE_2050 = {
        id: 9,
        carrier_id: 3,
        code: 'RE 2050',
        compartments: [
            { number: 1, capacity: 2000, separations: [{ capacity: 2000 }] },
            { number: 2, capacity: 2500, separations: [{ capacity: 1000 }, { capacity: 1500 }] },
            { number: 3, capacity: 1000, separations: [{ capacity: 1000 }] },
            { number: 4, capacity: 2000, separations: [{ capacity: 2000 }] },
            { number: 5, capacity: 1000, separations: [{ capacity: 1000 }] },
            { number: 6, capacity: 2500, separations: [{ capacity: 1000 }, { capacity: 1500 }] }
        ]
    };

    const RE_3139 = {
        id: 10,
        carrier_id: 3,
        code: 'RE 3139',
        compartments: [
            { number: 1, capacity: 2000, separations: [{ capacity: 2000 }] },
            { number: 2, capacity: 1500, separations: [{ capacity: 1500 }] },
            { number: 3, capacity: 500, separations: [{ capacity: 500 }] },
            { number: 4, capacity: 2000, separations: [{ capacity: 2000 }] },
            { number: 5, capacity: 1000, separations: [{ capacity: 1000 }] },
            { number: 6, capacity: 1000, separations: [{ capacity: 1000 }] }
        ]
    };

    const matrixSample = {
        D: { capacidad: 10000, inventario: 2000, programado: 0, reserva: 150, promedio: 2900 }, // espacio 8000, urgencia alta (0.64d) y mayor venta
        R: { capacidad: 7000, inventario: 1500, programado: 0, reserva: 300, promedio: 1200 },  // espacio 5500, urgencia media (1.0d)
        S: { capacidad: 5000, inventario: 1000, programado: 0, reserva: 150, promedio: 650 },   // espacio 4000, urgencia 1.31d
        I: { capacidad: 0, inventario: 0, programado: 0, reserva: 0, promedio: 0 }
    };

    it('se adapta dinámicamente a la pipa seleccionada y asigna por compartimientos y separaciones de forma ordenada', async () => {
        const { extractTankerSlots, calculateCompartmentSuggestion } = await loadModule();

        const slots2050 = extractTankerSlots(RE_2050);
        assert.equal(slots2050.length, 8);
        assert.equal(slots2050.reduce((s, x) => s + x.capacity, 0), 11000);

        const res2050 = calculateCompartmentSuggestion({
            tanker: RE_2050,
            matrixE1: matrixSample,
            pricesByFuel: { D: 4.13, R: 4.01, S: 4.28 },
            avoidOverflow: true
        });
        assert.equal(res2050.ok, true);
        assert.equal(res2050.totalGallons, 11000);
        assert.ok(res2050.allocE1.D >= res2050.allocE1.R, 'Diésel debe recibir al menos tanto como Regular por mayor venta/necesidad');
        assert.ok(res2050.allocE1.D <= 8000 && res2050.allocE1.R <= 5500 && res2050.allocE1.S <= 4000);

        const res3139 = calculateCompartmentSuggestion({
            tanker: RE_3139,
            matrixE1: matrixSample,
            pricesByFuel: { D: 4.13, R: 4.01, S: 4.28 },
            avoidOverflow: true
        });
        assert.equal(res3139.ok, true);
        assert.equal(res3139.totalGallons, 8000);
        assert.notEqual(res3139.totalGallons, res2050.totalGallons, 'Debe cambiar el galonaje total según la pipa seleccionada');

        // Verificar que los compartimientos iguales quedan agrupados en orden lógico D -> R -> S
        assert.equal(res3139.compartmentPlan.length, 6);
        const c1Fuel = res3139.compartmentPlan[0].assignments[0].fuel;
        const c4Fuel = res3139.compartmentPlan[3].assignments[0].fuel;
        const fuelRank = { D: 0, R: 1, S: 2, I: 3 };
        assert.ok(fuelRank[c1Fuel] <= fuelRank[c4Fuel], 'Los compartimientos equivalentes deben quedar ordenados');
    });

    it('respeta precio por producto y monto total máximo de pipa ($)', async () => {
        const { calculateCompartmentSuggestion } = await loadModule();

        const prices = { D: 4.0, R: 4.0, S: 4.5 };
        const res = calculateCompartmentSuggestion({
            tanker: RE_3139,
            matrixE1: matrixSample,
            pricesByFuel: prices,
            maxBudget: 20000,
            avoidOverflow: true
        });

        assert.equal(res.ok, true);
        assert.ok(res.totalCost <= 20000, `Costo (${res.totalCost}) no debe exceder tope ($20,000)`);
        assert.ok(res.totalCost >= 16000, 'Debe aprovechar compartimientos disponibles dentro del presupuesto');
        assert.ok(res.skippedBudgetCount > 0);
        assert.ok(res.warningMessage.includes('presupuesto'));
    });

    it('evita sobrellenado (>100%) cuando un tanque ya tiene pedidos programados en exceso (caso Miraflores 17/12)', async () => {
        const { calculateCompartmentSuggestion } = await loadModule();

        const mirafloresToday = {
            D: { capacidad: 10000, inventario: 6318, programado: 5000, reserva: 150, promedio: 2935.61 }, // 113.18% lleno
            R: { capacidad: 7000, inventario: 2537, programado: 2000, reserva: 300, promedio: 1244.32 },  // espacio libre 2463
            S: { capacidad: 3000, inventario: 1612, programado: 1000, reserva: 150, promedio: 673.10 },   // espacio libre 388
            I: { capacidad: 0, inventario: 0, programado: 0, reserva: 0, promedio: 0 }
        };

        const resSafe = calculateCompartmentSuggestion({
            tanker: RE_3139,
            matrixE1: mirafloresToday,
            pricesByFuel: { D: 4.13, R: 4.01, S: 4.28 },
            avoidOverflow: true
        });
        assert.equal(resSafe.allocE1.D, 0, 'No debe agregar Diésel si ya excede 100%');
        assert.ok(resSafe.allocE1.R > 0 && resSafe.allocE1.R <= 2600, 'Debe priorizar Regular según espacio y necesidad');
        assert.ok(resSafe.skippedOverflowCount > 0);

        const resFull = calculateCompartmentSuggestion({
            tanker: RE_3139,
            matrixE1: mirafloresToday,
            pricesByFuel: { D: 4.13, R: 4.01, S: 4.28 },
            avoidOverflow: false
        });
        assert.equal(resFull.totalGallons, 8000, 'Si el usuario desactiva evitar sobrellenado, asigna la pipa completa ordenada');
    });

    it('soporta viaje compartido multiparada (E1 + E2) y extrae precios recientes de portal_pedidos', async () => {
        const { calculateCompartmentSuggestion, deriveDefaultFuelPrices } = await loadModule();

        const matrixE2 = {
            D: { capacidad: 10000, inventario: 1200, programado: 0, reserva: 150, promedio: 1800 }, // 0.58d muy urgente
            R: { capacidad: 7000, inventario: 5000, programado: 0, reserva: 200, promedio: 800 },
            S: { capacidad: 4000, inventario: 3500, programado: 0, reserva: 150, promedio: 400 },
            I: { capacidad: 0, inventario: 0, programado: 0, reserva: 0, promedio: 0 }
        };

        const resShared = calculateCompartmentSuggestion({
            tanker: RE_3139,
            matrixE1: matrixSample,
            matrixE2,
            esCompartido: true,
            pricesByFuel: { D: 4.13, R: 4.01, S: 4.28 },
            avoidOverflow: true
        });
        assert.equal(resShared.ok, true);
        assert.ok(resShared.allocE2.D > 0, 'E2 con urgencia crítica de Diésel debe recibir compartimientos');

        const derived = deriveDefaultFuelPrices({
            stationTitle: 'PUMA MIRAFLORES',
            portalOrders: [
                {
                    estacion_nombre: 'PUMA MIRAFLORES',
                    fecha_pedido: '2026-10-14',
                    costo_diesel: '4.1281',
                    costo_regular: '4.0120',
                    costo_super: '4.2800',
                    items_json: JSON.stringify([
                        { productName: 'Gasolina Regular con CLEANTEC', quantity: 4000, totalPrice: '17,978.22' },
                        { productName: 'Diesel Bajo Azufre', quantity: 2000, totalPrice: '9,251.50' }
                    ])
                }
            ],
            preciosCombustible: [
                { precio_diesel: 3.68, precio_regular: 3.85, precio_super: 4.18, precio_ion: 3.78 }
            ]
        });
        assert.ok(derived.D > 4.5, 'Debe derivar precio unitario con impuestos de items_json');
        assert.ok(derived.R > 4.4);
        assert.equal(derived.S, 4.28);
        assert.equal(derived.I, 3.78);
    });
});

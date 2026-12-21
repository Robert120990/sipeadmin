const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

describe('Planificador IA de Pipas (Horizonte Semanal 7d y Mensual 30d)', () => {
    const loadModule = async () => {
        const modUrl = pathToFileURL(path.resolve(__dirname, '../../frontend/src/utils/pedidoPlannerUtils.js')).href;
        return import(modUrl);
    };

    const PIPA_8000 = {
        id: 10,
        carrier_id: 3,
        code: 'RE 3139',
        totalCapacity: 8000,
        parsedCompartments: [
            { number: 1, capacity: 2000, separations: [{ capacity: 2000 }] },
            { number: 2, capacity: 1500, separations: [{ capacity: 1500 }] },
            { number: 3, capacity: 500, separations: [{ capacity: 500 }] },
            { number: 4, capacity: 2000, separations: [{ capacity: 2000 }] },
            { number: 5, capacity: 1000, separations: [{ capacity: 1000 }] },
            { number: 6, capacity: 1000, separations: [{ capacity: 1000 }] }
        ]
    };

    const PIPA_4000 = {
        id: 11,
        carrier_id: 3,
        code: 'RE 1040',
        totalCapacity: 4000,
        parsedCompartments: [
            { number: 1, capacity: 2000, separations: [{ capacity: 2000 }] },
            { number: 2, capacity: 1000, separations: [{ capacity: 1000 }] },
            { number: 3, capacity: 1000, separations: [{ capacity: 1000 }] }
        ]
    };

    const sampleStations = [
        {
            id_empresa: '002',
            estacion: 'Puma Miraflores',
            fecha_lectura: '2026-12-19',
            tanques_detalle: {
                D: { capacidad: 12000, inventario: 4200, reserva: 500, promedio: 2200 },
                R: { capacidad: 10000, inventario: 4000, reserva: 400, promedio: 1400 },
                S: { capacidad: 8000, inventario: 3000, reserva: 300, promedio: 800 },
                I: { capacidad: 0, inventario: 0, reserva: 0, promedio: 0 }
            },
            promedio_ventana: {
                desglose_diario: [
                    { fecha: '2026-12-13', D: 1600, R: 1100, S: 600, I: 0 }, // Dom
                    { fecha: '2026-12-14', D: 2100, R: 1300, S: 750, I: 0 }, // Lun
                    { fecha: '2026-12-15', D: 2200, R: 1400, S: 800, I: 0 }, // Mar
                    { fecha: '2026-12-16', D: 2200, R: 1400, S: 800, I: 0 }, // Mie
                    { fecha: '2026-12-17', D: 2300, R: 1450, S: 850, I: 0 }, // Jue
                    { fecha: '2026-12-18', D: 2700, R: 1750, S: 1000, I: 0 }, // Vie
                    { fecha: '2026-12-19', D: 2300, R: 1400, S: 800, I: 0 }  // Sab
                ]
            },
            pedidos: []
        },
        {
            id_empresa: '006',
            estacion: 'Shell Chalchuapa',
            fecha_lectura: '2026-12-19',
            tanques_detalle: {
                D: { capacidad: 10000, inventario: 6500, reserva: 400, promedio: 1500 },
                R: { capacidad: 8000, inventario: 5000, reserva: 300, promedio: 1000 },
                S: { capacidad: 6000, inventario: 3500, reserva: 200, promedio: 500 },
                I: { capacidad: 0, inventario: 0, reserva: 0, promedio: 0 }
            },
            promedio_ventana: null,
            pedidos: []
        }
    ];

    const samplePrices = [{ precio_diesel: 3.95, precio_regular: 3.85, precio_super: 4.15, precio_ion: 4.1 }];
    const sampleCarriers = [{ id: 3, code: 'TD', description: 'Transportes y Diversos' }];

    it('debe proyectar un plan semanal (7d) y mensual (30d) con fechas de pedido, descarga, compartimientos y flujo semanal', async () => {
        const { simulateFuelOrderPlan } = await loadModule();

        const weekPlan = simulateFuelOrderPlan({
            stationsData: sampleStations,
            startDate: '2026-12-21',
            horizonDays: 7,
            pipas: [PIPA_8000, PIPA_4000],
            carriers: sampleCarriers,
            preciosCombustible: samplePrices,
            safetyBufferDays: 1.2,
            leadTimeDays: 1
        });

        assert.strictEqual(weekPlan.horizonDays, 7);
        assert.strictEqual(weekPlan.calendarDays.length, 7);
        assert.strictEqual(weekPlan.weeklySummary.length, 1);
        assert.ok(weekPlan.trips.length >= 2, `Se esperaban >= 2 pipas en 7 días, obtuvo ${weekPlan.trips.length}`);
        assert.ok(weekPlan.totals.totalCost > 0, 'Debe estimar inversión en dólares');

        // Cada viaje debe traer desglose de compartimientos y fecha de pedido <= descarga
        for (const trip of weekPlan.trips) {
            assert.ok(trip.orderDate <= trip.deliveryDate, 'La fecha de pedido debe ser anterior o igual a la descarga');
            assert.ok(trip.totalGallons > 0);
            assert.ok(trip.compartmentPlan.length > 0);
        }

        const monthPlan = simulateFuelOrderPlan({
            stationsData: sampleStations,
            startDate: '2026-12-21',
            horizonDays: 30,
            pipas: [PIPA_8000, PIPA_4000],
            carriers: sampleCarriers,
            preciosCombustible: samplePrices,
            safetyBufferDays: 1.2,
            leadTimeDays: 1
        });

        assert.strictEqual(monthPlan.horizonDays, 30);
        assert.strictEqual(monthPlan.calendarDays.length, 30);
        assert.strictEqual(monthPlan.weeklySummary.length, 5);
        assert.ok(monthPlan.trips.length > weekPlan.trips.length * 3, 'El plan mensual debe proyectar múltiples semanas de pipas');
        assert.strictEqual(monthPlan.stationSummaries.length, 2);
        assert.strictEqual(monthPlan.stationSummaries[0].dailyTimeline.length, 30);
    });

    it('debe descontar pedidos ya programados en RRS para evitar duplicar pipas', async () => {
        const { simulateFuelOrderPlan } = await loadModule();

        const withoutExisting = simulateFuelOrderPlan({
            stationsData: [sampleStations[0]],
            startDate: '2026-12-21',
            horizonDays: 7,
            pipas: [PIPA_8000, PIPA_4000],
            carriers: sampleCarriers,
            preciosCombustible: samplePrices
        });

        const withExisting = simulateFuelOrderPlan({
            stationsData: [
                {
                    ...sampleStations[0],
                    pedidos: [
                        {
                            id_pedido: 999,
                            fecha: '2026-12-21',
                            diesel: 5000,
                            regular: 2000,
                            super: 1000,
                            iondiesel: 0,
                            total_galones: 8000,
                            transportista_nombre: 'Transportes y Diversos',
                            pipa_placa: 'RE 3139'
                        }
                    ]
                }
            ],
            startDate: '2026-12-21',
            horizonDays: 7,
            pipas: [PIPA_8000, PIPA_4000],
            carriers: sampleCarriers,
            preciosCombustible: samplePrices
        });

        assert.strictEqual(withExisting.totals.existingOrdersCount, 1);
        assert.ok(
            withExisting.totals.totalGallons < withoutExisting.totals.totalGallons,
            'Con 8,000 gln ya programados el día 1, debe sugerir menos galones adicionales en la semana'
        );
    });

    it('debe preservar el promedio semanal en estacionalidad Lun-Dom y respetar opción de evitar descargas en Domingo', async () => {
        const { buildWeekdayDemandProfile, simulateFuelOrderPlan, getDateInfo } = await loadModule();

        const profile = buildWeekdayDemandProfile(
            sampleStations[0].tanques_detalle,
            sampleStations[0].promedio_ventana
        );
        assert.strictEqual(profile.hasSeasonality, true);
        const avgD = profile.byDow.D.reduce((a, b) => a + b, 0) / 7;
        assert.ok(Math.abs(avgD - 2200) < 1, `Promedio semanal normalizado esperado ~2200, obtuvo ${avgD}`);
        assert.ok(profile.byDow.D[5] > profile.byDow.D[0], 'Viernes debe proyectar mayor consumo que Domingo');

        // Simular mes evitando domingos
        const noSunPlan = simulateFuelOrderPlan({
            stationsData: [sampleStations[1]],
            startDate: '2026-12-21',
            horizonDays: 21,
            pipas: [PIPA_8000, PIPA_4000],
            carriers: sampleCarriers,
            preciosCombustible: samplePrices,
            safetyBufferDays: 1.5,
            noSundayDeliveries: true
        });
        const nonEmergencySundayTrips = noSunPlan.trips.filter(
            (t) => getDateInfo(t.deliveryDate).dow === 0 && !t.emergencySunday
        );
        assert.strictEqual(nonEmergencySundayTrips.length, 0, 'No debe agendar descargas regulares en domingo cuando noSundayDeliveries=true');
    });

    it('debe responder a escenarios de mayor demanda (+20%) y cumplir estándares UI en PlanificadorPipasPanel', async () => {
        const { simulateFuelOrderPlan } = await loadModule();

        const base30 = simulateFuelOrderPlan({
            stationsData: [sampleStations[0]],
            startDate: '2026-12-21',
            horizonDays: 30,
            pipas: [PIPA_8000, PIPA_4000],
            carriers: sampleCarriers,
            preciosCombustible: samplePrices,
            demandMultiplierPct: 0
        });
        const peak30 = simulateFuelOrderPlan({
            stationsData: [sampleStations[0]],
            startDate: '2026-12-21',
            horizonDays: 30,
            pipas: [PIPA_8000, PIPA_4000],
            carriers: sampleCarriers,
            preciosCombustible: samplePrices,
            demandMultiplierPct: 20
        });
        assert.ok(peak30.totals.totalGallons > base30.totals.totalGallons, 'Un escenario +20% demanda debe proyectar más galones/pipas');

        const repoRoot = path.resolve(__dirname, '../..');
        const panelSrc = fs.readFileSync(path.join(repoRoot, 'frontend/src/components/pedidos/PlanificadorPipasPanel.jsx'), 'utf8');
        const matrixSrc = fs.readFileSync(path.join(repoRoot, 'frontend/src/components/pedidos/PlanificadorVisualMatrix.jsx'), 'utf8');
        const pageSrc = fs.readFileSync(path.join(repoRoot, 'frontend/src/pages/PedidosCombustible.jsx'), 'utf8');

        assert.ok(panelSrc.includes('ReportPreviewModal'), 'Debe previsualizar PDF Carta con ReportPreviewModal');
        assert.ok(panelSrc.includes('table-responsive'), 'Las tablas deben usar .table-responsive');
        assert.ok(panelSrc.includes('useConfirm') && panelSrc.includes('useToast'), 'Debe usar useConfirm y useToast');
        assert.ok(panelSrc.includes('PlanificadorVisualMatrix') && panelSrc.includes("useState('visual')"), 'PlanificadorPipasPanel debe mostrar PlanificadorVisualMatrix por defecto');
        assert.ok(matrixSrc.includes('buildStationWeekMatrix') && matrixSrc.includes('table-responsive') && matrixSrc.includes('Estaciones × Semanas') && matrixSrc.includes('Estaciones × Días'), 'PlanificadorVisualMatrix debe soportar vistas Estaciones × Semanas y Estaciones × Días');
        assert.ok(pageSrc.includes('PlanificadorPipasPanel') && pageSrc.includes("setActiveTab('planificador')"), 'PedidosCombustible debe integrar la pestaña Planificador IA');
    });

    it('debe construir matriz Estación × Semana y Estación × Día consistente con totales del plan mensual', async () => {
        const { simulateFuelOrderPlan, buildStationWeekMatrix } = await loadModule();

        const plan30 = simulateFuelOrderPlan({
            stationsData: sampleStations,
            startDate: '2026-12-21',
            horizonDays: 30,
            pipas: [PIPA_8000, PIPA_4000],
            carriers: sampleCarriers,
            preciosCombustible: samplePrices
        });

        const matrix = buildStationWeekMatrix(plan30);
        assert.strictEqual(matrix.rows.length, 2);
        assert.strictEqual(matrix.weeks.length, 5);
        assert.strictEqual(matrix.dailyTotals.length, 30);

        const sumRowTrips = matrix.rows.reduce((s, r) => s + r.tripCount, 0);
        const sumWeekCellTrips = matrix.rows.reduce(
            (s, r) => s + r.cellsByWeek.reduce((ws, c) => ws + c.tripCount, 0),
            0
        );
        const sumDayTrips = matrix.dailyTotals.reduce((s, d) => s + d.tripCount, 0);

        assert.strictEqual(sumRowTrips, plan30.totals.totalTrips);
        assert.strictEqual(sumWeekCellTrips, plan30.totals.totalTrips);
        assert.strictEqual(sumDayTrips, plan30.totals.totalTrips);
        assert.strictEqual(matrix.rows[0].brand, 'PUMA');
        assert.strictEqual(matrix.rows[1].brand, 'SHELL');
    });
});

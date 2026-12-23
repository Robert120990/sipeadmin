const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const dbModule = require('../db');
const { getHomeResumenInteligente } = require('../services/operationalAuditService');
const {
    extractInvoiceFuelCosts,
    buildLatestPortalCostsMap,
    resolveFuelCostBreakdown
} = require('../utils/fuelMarginCosts');

describe('Validación integral ADM-0015 / ADM-0020 / ADM-0021 / ADM-0022', () => {
    const origWithRetry = dbModule.withRetry;
    const origGetDb = dbModule.getDb;
    const origGetAccountingDb = dbModule.getAccountingDb;

    afterEach(() => {
        dbModule.withRetry = origWithRetry;
        dbModule.getDb = origGetDb;
        dbModule.getAccountingDb = origGetAccountingDb;
    });

    it('ADM-0015/0021: extrae costos totales exactos desde facturas reales de portal_pedidos y prioriza la más reciente', () => {
        const orderMiraflores = {
            id: 38,
            numero_orden: '30241553',
            id_estacion: '002',
            estacion_nombre: 'PUMA MIRAFLORES',
            fecha_pedido: '2026-09-29',
            costo_diesel: '4.1281',
            costo_regular: '4.0120',
            costo_super: '4.2800',
            items_json: JSON.stringify([
                { productName: 'Gasolina Regular con CLEANTEC', invoicedQuantity: 2500, totalPrice: '11,236.39', pricePerUnit: '4.01200', taxUnitPrice: '0.48256' },
                { productName: 'Diesel Bajo Azufre con Hitec 6600D', invoicedQuantity: 4000, totalPrice: '18,502.99', pricePerUnit: '4.12810', taxUnitPrice: '0.49765' },
                { productName: 'Gasolina Premium con CLEANTEC PRO', invoicedQuantity: 2000, totalPrice: '9,594.88', pricePerUnit: '4.28003', taxUnitPrice: '0.51741' }
            ])
        };

        const costsMiraflores = extractInvoiceFuelCosts(orderMiraflores, 0.04630);
        assert.equal(costsMiraflores.diesel.total, 4.62575);
        assert.equal(costsMiraflores.regular.total, 4.49456);
        assert.equal(costsMiraflores.super.total, 4.79744);
        assert.match(costsMiraflores.diesel.fuente, /30241553/);

        const orderChalchuapa = {
            id: 138,
            numero_orden: '30241568',
            id_estacion: '006',
            estacion_nombre: 'SHELL CHALCHUAPA',
            fecha_pedido: '2026-09-29',
            items_json: JSON.stringify([
                { productName: 'Shell V-Power', invoicedQuantity: 2000, totalPrice: '9,696.92' },
                { productName: 'Shell FuelSave Regular', invoicedQuantity: 4000, totalPrice: '18,182.30' },
                { productName: 'Shell FuelSave Diesel', invoicedQuantity: 3000, totalPrice: '14,000.30' }
            ])
        };
        const costsChalchuapa = extractInvoiceFuelCosts(orderChalchuapa, 0.03110);
        assert.equal(costsChalchuapa.diesel.total, 4.66677);

        const orderFallbackSinJson = {
            id: 188,
            numero_orden: '30241409',
            id_estacion: '014',
            estacion_nombre: 'PUMA LA LOMA',
            fecha_pedido: '2026-09-29',
            costo_diesel: '4.1889'
        };
        const costsLaLoma = extractInvoiceFuelCosts(orderFallbackSinJson, 0.04690);
        assert.equal(costsLaLoma.diesel.total, 4.69446);

        // Construir mapa tomando únicamente el pedido más reciente de cada estación
        const orderVieja = {
            id: 10,
            numero_orden: '30000001',
            id_estacion: '002',
            estacion_nombre: 'PUMA MIRAFLORES',
            fecha_pedido: '2026-09-01',
            costo_diesel: '3.5000'
        };
        const mapCode = (id) => String(id).padStart(3, '0');
        const stationFletes = { '002': 0.04630, '006': 0.03110, '014': 0.04690 };
        const portalMap = buildLatestPortalCostsMap([orderMiraflores, orderChalchuapa, orderFallbackSinJson, orderVieja], mapCode, stationFletes);

        const resolved = resolveFuelCostBreakdown({
            idEmpresa: '002',
            fuelType: 'diesel',
            portalCostsMap: portalMap,
            stationQuincenalMap: {},
            quincenaRow: { precio_diesel: 3.1 },
            quincenaIsExact: false,
            legacyCostsMap: {},
            stationFletes,
            defaultBases: { diesel: 3.82810 }
        });
        assert.equal(resolved.total, 4.62575);
        assert.match(resolved.fuente, /30241553/);

        const fallbackResolved = resolveFuelCostBreakdown({
            idEmpresa: '008',
            fuelType: 'diesel',
            portalCostsMap: portalMap,
            stationQuincenalMap: {},
            quincenaRow: null,
            quincenaIsExact: false,
            legacyCostsMap: {},
            stationFletes,
            defaultBases: { diesel: 3.82810 }
        });
        assert.equal(fallbackResolved.fuente, 'Referencia base predeterminada');
        assert.ok(fallbackResolved.total > 4.6);
    });

    it('ADM-0022 / ADM-0030: formatDurationDays y roundDurationDays alinean el valor visible a 1 decimal con la proyección (>= 0.6)', async () => {
        const modUrl = pathToFileURL(path.resolve(__dirname, '../../frontend/src/utils/pedidoDurationUtils.js')).href;
        const { formatDurationDays, roundDurationDays } = await import(modUrl);

        assert.equal(formatDurationDays(0), '0.0');
        assert.equal(roundDurationDays(0), 0);
        assert.equal(formatDurationDays(-1.2), '0.0');
        assert.equal(roundDurationDays(-1.2), 0);

        assert.equal(formatDurationDays(2.1), '2.1');
        assert.equal(roundDurationDays(2.1), 2);
        assert.equal(formatDurationDays(2.5), '2.5');
        assert.equal(roundDurationDays(2.5), 2);
        assert.equal(formatDurationDays(2.54), '2.5');
        assert.equal(roundDurationDays(2.54), 2);

        // Caso [X.55, X.60) mostrado como X.6 (ej. ADM-0022 = 2.5952 y ADM-0030 Regular = 3.5827)
        assert.equal(formatDurationDays(2.55), '2.6');
        assert.equal(roundDurationDays(2.55), 3);
        assert.equal(formatDurationDays(2.5952), '2.6');
        assert.equal(roundDurationDays(2.5952), 3);

        assert.equal(formatDurationDays(2.6), '2.6');
        assert.equal(roundDurationDays(2.6), 3);
        assert.equal(formatDurationDays(2.9), '2.9');
        assert.equal(roundDurationDays(2.9), 3);
        assert.equal(formatDurationDays(2.99), '3.0');
        assert.equal(roundDurationDays(2.99), 3);

        // Caso real ADM-0030 (Shell Chalchuapa 10/12/2026: Regular 3.5827 y Super 3.6442 muestran 3.6 -> ambos 4d)
        assert.equal(formatDurationDays(3.0014), '3.0');
        assert.equal(roundDurationDays(3.0014), 3);
        assert.equal(formatDurationDays(3.5827), '3.6');
        assert.equal(roundDurationDays(3.5827), 4);
        assert.equal(formatDurationDays(3.6442), '3.6');
        assert.equal(roundDurationDays(3.6442), 4);

        // Invariante exhaustivo 0.00..5.00 paso 0.01: todo X.6..X.9 visible sube a X+1; X.0..X.5 queda en X
        for (let cents = 0; cents <= 500; cents++) {
            const v = cents / 100;
            const label = formatDurationDays(v);
            const wholeFromLabel = Math.floor(Number(label));
            const tenthsDigit = Number(label.split('.')[1]);
            const expectedDays = tenthsDigit >= 6 ? wholeFromLabel + 1 : wholeFromLabel;
            assert.equal(
                roundDurationDays(v),
                expectedDays,
                `Discrepancia para v=${v} (label=${label}): esperado ${expectedDays}`
            );
        }
    });

    it('ADM-0020: getHomeResumenInteligente muestra cumpleanos_hoy solo a usuarios con ver_cumpleanos_dashboard activo', async () => {
        dbModule.withRetry = async (fn) => fn();
        dbModule.getAccountingDb = async () => ({
            query: async (sql) => {
                if (sql.includes('FROM rh_empleados')) {
                    return [[{
                        nombre: 'Ana Gómez',
                        fecha_nacimiento: '03/12/1992',
                        dia: 3,
                        mes: 12,
                        edad_cumplida: 34,
                        empresa: 'Inversiones Lil',
                        departamento: 'Administración'
                    }]];
                }
                return [[]];
            }
        });
        dbModule.getDb = () => ({ query: async () => [[]] });

        const sinPermiso = await getHomeResumenInteligente({
            id: 2,
            role_id: 2,
            role: 'Contador',
            permissions: [],
            ver_cumpleanos_dashboard: false
        });
        assert.equal(sinPermiso.permisos_bloques.cumpleanos_hoy, false);
        assert.equal(sinPermiso.cumpleanos_hoy, null);

        const conPermiso = await getHomeResumenInteligente({
            id: 3,
            role_id: 2,
            role: 'Contador',
            permissions: [],
            ver_cumpleanos_dashboard: true
        });
        assert.equal(conPermiso.permisos_bloques.cumpleanos_hoy, true);
        assert.equal(Array.isArray(conPermiso.cumpleanos_hoy), true);
        assert.equal(conPermiso.cumpleanos_hoy.length, 1);
        assert.equal(conPermiso.cumpleanos_hoy[0].nombre, 'Ana Gómez');
    });

    it('ADM-0032: projectDurationEndDate cuenta el día en curso (ej. sábado T1 + 3d = lunes 14) y alinea estaciones con cierre previo', async () => {
        const modUrl = pathToFileURL(path.resolve(__dirname, '../../frontend/src/utils/pedidoDurationUtils.js')).href;
        const esm = await import(modUrl);
        const cjs = require('../utils/pedidoDurationUtils');

        const cases = [
            // Caso real ADM-0032 (Puma Miraflores 12/12/2026 06:42 AM T1, hoy sábado 12/12/2026)
            {
                name: 'Puma Miraflores T1 matutino Diesel 3.0 (3d)',
                input: {
                    baseDate: '2026-12-12',
                    duracionDias: 3.0,
                    turno: '1',
                    fechaHoraCierre: '2026-12-12 06:42:40',
                    todayDate: '2026-12-12'
                },
                expected: { durDiasRedondeados: 3, startDate: '2026-12-12', endDate: '2026-12-14', dayName: 'LUNES', dayCompleted: false }
            },
            {
                name: 'Puma Miraflores T1 matutino Regular 3.8 (4d)',
                input: {
                    baseDate: '2026-12-12',
                    duracionDias: 3.8,
                    turno: '1',
                    fechaHoraCierre: '2026-12-12 06:42:40',
                    todayDate: '2026-12-12'
                },
                expected: { durDiasRedondeados: 4, startDate: '2026-12-12', endDate: '2026-12-15', dayName: 'MARTES', dayCompleted: false }
            },
            {
                name: 'Puma Miraflores T1 matutino Super 3.4 (3d)',
                input: {
                    baseDate: '2026-12-12',
                    duracionDias: 3.4,
                    turno: '1',
                    fechaHoraCierre: '2026-12-12 06:42:40',
                    todayDate: '2026-12-12'
                },
                expected: { durDiasRedondeados: 3, startDate: '2026-12-12', endDate: '2026-12-14', dayName: 'LUNES', dayCompleted: false }
            },
            {
                name: 'Cobertura crítica 0.4d (0d) y 1.0d (1d) terminan el mismo día en curso',
                input: {
                    baseDate: '2026-12-12',
                    duracionDias: 0.4,
                    turno: '1',
                    fechaHoraCierre: '2026-12-12 06:42:40',
                    todayDate: '2026-12-12'
                },
                expected: { durDiasRedondeados: 0, startDate: '2026-12-12', endDate: '2026-12-12', dayName: 'SÁBADO', dayCompleted: false }
            },
            {
                name: 'Cobertura exactamente 1.0d en turno matutino termina el mismo sábado',
                input: {
                    baseDate: '2026-12-12',
                    duracionDias: 1.0,
                    turno: '1',
                    fechaHoraCierre: '2026-12-12 06:42:40',
                    todayDate: '2026-12-12'
                },
                expected: { durDiasRedondeados: 1, startDate: '2026-12-12', endDate: '2026-12-12', dayName: 'SÁBADO', dayCompleted: false }
            },
            // Simetría entre estaciones con cierre de ayer (Poliedro T3 y 14 Avenida T2)
            {
                name: 'Shell Poliedro cierre T3 ayer (11/12 cerrado hoy 06:25 AM), 3d => lunes 14',
                input: {
                    baseDate: '2026-12-11',
                    duracionDias: 3.0,
                    turno: '3',
                    fechaHoraCierre: '2026-12-12 06:25:16',
                    todayDate: '2026-12-12'
                },
                expected: { durDiasRedondeados: 3, startDate: '2026-12-12', endDate: '2026-12-14', dayName: 'LUNES', dayCompleted: true }
            },
            {
                name: 'Shell 14 Avenida cierre T2 ayer (11/12 20:24), 3d => lunes 14',
                input: {
                    baseDate: '2026-12-11',
                    duracionDias: 3.0,
                    turno: '2',
                    fechaHoraCierre: '2026-12-11 20:24:00',
                    todayDate: '2026-12-12'
                },
                expected: { durDiasRedondeados: 3, startDate: '2026-12-12', endDate: '2026-12-14', dayName: 'LUNES', dayCompleted: true }
            },
            // Turno final del mismo día vs turno vespertino (estaciones de 2 o 3 turnos)
            {
                name: 'Puma Miraflores T2 nocturno mismo día (21:58 >= 18:00), 3d => dom 13..mar 15',
                input: {
                    baseDate: '2026-12-12',
                    duracionDias: 3.0,
                    turno: '2',
                    fechaHoraCierre: '2026-12-12 21:58:08',
                    todayDate: '2026-12-12'
                },
                expected: { durDiasRedondeados: 3, startDate: '2026-12-13', endDate: '2026-12-15', dayName: 'MARTES', dayCompleted: true }
            },
            {
                name: 'Puma San Martín II T2 vespertino mismo día (15:23 < 18:00), 3d => sab 12..lun 14',
                input: {
                    baseDate: '2026-12-12',
                    duracionDias: 3.0,
                    turno: '2',
                    fechaHoraCierre: '2026-12-12 15:23:55',
                    todayDate: '2026-12-12'
                },
                expected: { durDiasRedondeados: 3, startDate: '2026-12-12', endDate: '2026-12-14', dayName: 'LUNES', dayCompleted: false }
            },
            {
                name: 'Puma San Martín II T3 cierre final mismo día (22:15), 3d => dom 13..mar 15',
                input: {
                    baseDate: '2026-12-12',
                    duracionDias: 3.0,
                    turno: '3',
                    fechaHoraCierre: '2026-12-12 22:15:37',
                    todayDate: '2026-12-12'
                },
                expected: { durDiasRedondeados: 3, startDate: '2026-12-13', endDate: '2026-12-15', dayName: 'MARTES', dayCompleted: true }
            },
            // Caso real 21/12/2026 (Shell 14 Avenida: closeout 1481 del dom 20/12 editado el lun 21/12 09:14 AM)
            {
                name: 'Shell 14 Avenida cierre ayer 20/12 T1 con hoy=21/12, Regular 3.4469 (3d) => mié 23',
                input: {
                    baseDate: '2026-12-20',
                    duracionDias: 3.4469,
                    turno: '1',
                    fechaHoraCierre: '2026-12-20 18:22:32',
                    todayDate: '2026-12-21'
                },
                expected: { durDiasRedondeados: 3, startDate: '2026-12-21', endDate: '2026-12-23', dayName: 'MIÉRCOLES', dayCompleted: true }
            },
            {
                name: 'Shell 14 Avenida cierre ayer 20/12 T1 con hoy=21/12, Diesel 4.2593 (4d) => jue 24',
                input: {
                    baseDate: '2026-12-20',
                    duracionDias: 4.2593,
                    turno: '1',
                    fechaHoraCierre: '2026-12-20 18:22:32',
                    todayDate: '2026-12-21'
                },
                expected: { durDiasRedondeados: 4, startDate: '2026-12-21', endDate: '2026-12-24', dayName: 'JUEVES', dayCompleted: true }
            }
        ];

        for (const c of cases) {
            const esmRes = esm.projectDurationEndDate(c.input);
            const cjsRes = cjs.projectDurationEndDate(c.input);
            assert.deepEqual(esmRes, c.expected, `ESM falló en: ${c.name}`);
            assert.deepEqual(cjsRes, c.expected, `CJS falló en: ${c.name}`);
        }

        // Guarda estática: PedidosCombustible debe guardar fecha_actual (hoy) en fechaServidor, nunca fecha_ayer
        const pageSrc = fs.readFileSync(path.resolve(__dirname, '../../frontend/src/pages/PedidosCombustible.jsx'), 'utf8');
        assert.ok(
            !pageSrc.includes('setFechaServidor(fa);'),
            'PedidosCombustible no debe asignar fecha_ayer (fa) a fechaServidor porque desfasa 1 día la proyección de duración'
        );
        assert.ok(
            pageSrc.includes('const serverToday = fp || fa;') && pageSrc.includes('setFechaServidor(serverToday);'),
            'PedidosCombustible debe almacenar fecha_actual en fechaServidor para alinear todayDate con la carga inicial y Actualizar'
        );
    });
});

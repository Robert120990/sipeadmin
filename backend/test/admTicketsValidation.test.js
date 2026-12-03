const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');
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

    it('ADM-0022: roundDurationDays aplica corte >= 0.6 para proyección de fecha', async () => {
        const modUrl = pathToFileURL(path.resolve(__dirname, '../../frontend/src/utils/pedidoDurationUtils.js')).href;
        const { roundDurationDays } = await import(modUrl);

        assert.equal(roundDurationDays(0), 0);
        assert.equal(roundDurationDays(2.1), 2);
        assert.equal(roundDurationDays(2.5), 2);
        assert.equal(roundDurationDays(2.59), 2);
        assert.equal(roundDurationDays(2.6), 3);
        assert.equal(roundDurationDays(2.9), 3);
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
});

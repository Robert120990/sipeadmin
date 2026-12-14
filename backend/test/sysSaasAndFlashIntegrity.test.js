const { describe, it, beforeEach, afterEach, after } = require('node:test');
const assert = require('node:assert/strict');
const {
    ANDELSA_COMPANY_ID,
    _setMockDb,
    getAndelsaCuentasPorCobrar,
    getAndelsaFinanzasResumen
} = require('../services/sysSaasService');

function clearModule(relPath) {
    try {
        delete require.cache[require.resolve(relPath)];
    } catch (_) { /* ignore */ }
}

/**
 * Simula la evaluación SQL de preagregación de sales_headers + customer_payments
 * sobre un conjunto en memoria para verificar ausencia de multiplicación cartesiana.
 */
function evaluatePreaggregatedCartera({ customers, salesHeaders, customerPayments, companyId }) {
    const salesByCustomer = new Map();
    for (const sh of salesHeaders) {
        const isCredit = sh.condicion_operacion === 2 || String(sh.payment_condition || '').toLowerCase().includes('credito');
        const isValidStatus = sh.estado === 'emitido' || sh.estado == null;
        if (sh.company_id === companyId && isCredit && isValidStatus) {
            salesByCustomer.set(sh.customer_id, (salesByCustomer.get(sh.customer_id) || 0) + Number(sh.total_pagar || 0));
        }
    }

    const paymentsByCustomer = new Map();
    for (const cp of customerPayments) {
        if (cp.company_id === companyId) {
            paymentsByCustomer.set(cp.customer_id, (paymentsByCustomer.get(cp.customer_id) || 0) + Number(cp.monto || 0));
        }
    }

    let totalFacturado = 0;
    let totalPagado = 0;
    for (const c of customers) {
        if (c.company_id !== companyId) continue;
        const hasSales = salesByCustomer.has(c.id);
        if (c.es_credito === 1 || hasSales) {
            totalFacturado += salesByCustomer.get(c.id) || 0;
            totalPagado += paymentsByCustomer.get(c.id) || 0;
        }
    }
    return Number((totalFacturado - totalPagado).toFixed(2));
}

describe('SysSaasService Cartera Integrity & ExecutiveFlash Control de Pagos', () => {
    beforeEach(() => {
        _setMockDb(null);
    });

    afterEach(() => {
        _setMockDb(null);
    });

    after(() => {
        _setMockDb(undefined);
    });

    it('sumSql y cxcSql deben preagregar sales_headers por customer_id antes del LEFT JOIN con customer_payments (sin multiplicación cartesiana)', async () => {
        const dataset = {
            customers: [{ id: 101, company_id: ANDELSA_COMPANY_ID, es_credito: 1 }],
            salesHeaders: [
                { id: 1, company_id: ANDELSA_COMPANY_ID, customer_id: 101, condicion_operacion: 2, estado: 'emitido', total_pagar: 100 },
                { id: 2, company_id: ANDELSA_COMPANY_ID, customer_id: 101, condicion_operacion: 2, estado: 'emitido', total_pagar: 100 },
                { id: 3, company_id: ANDELSA_COMPANY_ID, customer_id: 101, condicion_operacion: 2, estado: 'emitido', total_pagar: 100 }
            ],
            customerPayments: [
                { id: 10, company_id: ANDELSA_COMPANY_ID, customer_id: 101, monto: 50 }
            ]
        };

        const capturedCarteraQueries = [];
        const mockDb = {
            query: async (sql, params) => {
                const norm = String(sql).replace(/\s+/g, ' ').trim();

                if (norm.includes('AS total_cartera') || norm.includes('AS cartera_por_cobrar')) {
                    capturedCarteraQueries.push({ norm, params });

                    // Verifica que sales_headers esté preagregado en subconsulta derivada `s`
                    const hasDerivedSales = /LEFT JOIN\s*\(\s*SELECT customer_id,\s*SUM\(total_pagar\) AS total_facturado\s+FROM sales_headers\b[\s\S]*?GROUP BY customer_id\s*\)\s*s ON c\.id = s\.customer_id/i.test(norm);
                    const hasDerivedPayments = /LEFT JOIN\s*\(\s*SELECT customer_id,\s*SUM\(monto\) AS total_pagado\s+FROM customer_payments\b[\s\S]*?GROUP BY customer_id\s*\)\s*p ON c\.id = p\.customer_id/i.test(norm);

                    assert.ok(hasDerivedSales, 'La consulta de cartera debe preagregar sales_headers en subconsulta derivada s');
                    assert.ok(hasDerivedPayments, 'La consulta de cartera debe preagregar customer_payments en subconsulta derivada p');
                    assert.ok(!/LEFT JOIN sales_headers s ON/i.test(norm), 'No debe unir sales_headers directamente sin preagregar');
                    assert.deepStrictEqual(params, [ANDELSA_COMPANY_ID, ANDELSA_COMPANY_ID, ANDELSA_COMPANY_ID]);

                    const total = evaluatePreaggregatedCartera({ ...dataset, companyId: ANDELSA_COMPANY_ID });
                    if (norm.includes('AS total_cartera')) return [[{ total_cartera: total }]];
                    return [[{ cartera_por_cobrar: total }]];
                }

                if (norm.includes('AS saldo_pendiente')) {
                    return [[{
                        customer_id: 101,
                        cliente: 'Cliente Prueba',
                        dias_credito: 30,
                        limite: null,
                        facturado_credito: 300,
                        total_pagado: 50,
                        saldo_pendiente: 250,
                        facturas_pendientes: 3
                    }]];
                }
                if (norm.includes('facturacion_total_usd')) return [[{ facturacion_total_usd: 300, transacciones_totales: 3 }]];
                if (norm.includes('unidades_vendidas')) return [[{ unidades_vendidas: 10 }]];
                if (norm.includes('valor_inventario_usd')) return [[{ valor_inventario_usd: 500 }]];
                if (norm.includes('total_clientes')) return [[{ total_clientes: 1 }]];
                return [[]];
            }
        };

        _setMockDb(mockDb);

        const cxc = await getAndelsaCuentasPorCobrar({ limit: 10 });
        assert.strictEqual(cxc.isFallback, false);
        assert.strictEqual(cxc.resumen.total_cartera_por_cobrar, 250, '3 facturas de $100 - 1 pago de $50 debe ser $250, no $150');

        const resumen = await getAndelsaFinanzasResumen({ startDate: '2026-10-01', endDate: '2026-10-31' });
        assert.strictEqual(resumen.isFallback, false);
        assert.strictEqual(resumen.cartera_por_cobrar_usd, 250, 'cartera_por_cobrar_usd debe ser $250 sin multiplicación cartesiana');

        assert.strictEqual(capturedCarteraQueries.length, 2);
    });

    it('executiveFlashService debe incluir vencimiento_id, forma_pago y saldo_pendiente en compromisos_48h', async () => {
        const dbPath = require.resolve('../db');
        const dataPath = require.resolve('../services/telegramDataService');
        const fuelPath = require.resolve('../services/fuelIntelligence');
        const solarPath = require.resolve('../services/solarEnergyService');
        const saasPath = require.resolve('../services/sysSaasService');
        const opAuditPath = require.resolve('../services/operationalAuditService');
        const discAuditPath = require.resolve('../services/stationDiscrepancyAuditService');
        const credPath = require.resolve('../services/creditRiskService');
        const gemPath = require.resolve('../services/telegramGeminiService');

        const orig = {
            db: require.cache[dbPath],
            data: require.cache[dataPath],
            fuel: require.cache[fuelPath],
            solar: require.cache[solarPath],
            saas: require.cache[saasPath],
            opAudit: require.cache[opAuditPath],
            discAudit: require.cache[discAuditPath],
            cred: require.cache[credPath],
            gem: require.cache[gemPath]
        };

        const mockMainDb = {
            async query(sql) {
                const norm = String(sql).replace(/\s+/g, ' ').trim();
                if (norm.includes('FROM recordatorios_pagos_abonos')) {
                    return [[
                        { vencimiento_id: 88, pagado: 76.55, tipo_op: 'CXP' }
                    ]];
                }
                if (norm.includes('FROM recordatorios_vencimientos_meta')) {
                    return [[
                        { vencimiento_id: 88, tipo_operacion: 'CXP' },
                        { vencimiento_id: 89, tipo_operacion: 'CXP' }
                    ]];
                }
                return [[]];
            }
        };

        const mockAccDb = { async query() { return [[]]; } };
        const mockExtDb = {
            async query(sql) {
                const norm = String(sql).replace(/\s+/g, ' ').trim();
                if (norm.includes('FROM web_rc_recordatorios_vencimientos')) {
                    assert.ok(norm.includes('forma_pago'), 'La consulta de recordatorios debe seleccionar forma_pago');
                    return [[
                        {
                            vencimiento_id: 88,
                            fecha_vence: '2025-05-01',
                            descripcion: 'Servicio Internet Fibra',
                            monto: 200,
                            ubicacion: 'San Martín',
                            forma_pago: '  TRANSFERENCIA  '
                        },
                        {
                            vencimiento_id: 89,
                            fecha_vence: '2025-05-02',
                            descripcion: 'Agua Potable',
                            monto: 45.5,
                            ubicacion: '',
                            forma_pago: null
                        }
                    ]];
                }
                return [[]];
            }
        };

        require.cache[dbPath] = {
            id: dbPath, filename: dbPath, loaded: true,
            exports: {
                getDb: () => mockMainDb,
                getAccountingDb: async () => mockAccDb,
                getExternalDb: async () => mockExtDb,
                withRetry: (fn) => fn()
            }
        };
        require.cache[dataPath] = {
            id: dataPath, filename: dataPath, loaded: true,
            exports: { getSaldosBancosData: async () => ({ total: 0, total_saldo_chequera: 0, total_cheques_en_transito: 0, cuentas: [] }) }
        };
        require.cache[fuelPath] = {
            id: fuelPath, filename: fuelPath, loaded: true,
            exports: { getTanquesAutonomia: async () => ({ tanques: [] }) }
        };
        require.cache[solarPath] = {
            id: solarPath, filename: solarPath, loaded: true,
            exports: { getSolarAhorroMensual: async () => null }
        };
        require.cache[saasPath] = {
            id: saasPath, filename: saasPath, loaded: true,
            exports: { getAndelsaFinanzasResumen: async () => null }
        };
        require.cache[opAuditPath] = {
            id: opAuditPath, filename: opAuditPath, loaded: true,
            exports: { getAuditoriaDineroEnTransito: async () => ({ resumen: {} }) }
        };
        require.cache[discAuditPath] = {
            id: discAuditPath, filename: discAuditPath, loaded: true,
            exports: { auditStationCloseoutsAndRemesas: async () => ({ resumen: {} }) }
        };
        require.cache[credPath] = {
            id: credPath, filename: credPath, loaded: true,
            exports: { getRiesgoCreditoFlotas: async () => ({ resumen_cartera: {} }) }
        };
        require.cache[gemPath] = {
            id: gemPath, filename: gemPath, loaded: true,
            exports: { generateWithGeminiFallback: async () => ({ text: 'ok', modelUsed: 'mock' }) }
        };

        clearModule('../services/executiveFlashService');

        try {
            const { getFlashEjecutivo } = require('../services/executiveFlashService');
            const flash = await getFlashEjecutivo({ skipAi: true });

            const item88 = flash.compromisos_48h.find(c => c.vencimiento_id === 88);
            assert.ok(item88, 'Debe incluir vencimiento_id: 88');
            assert.strictEqual(item88.forma_pago, 'TRANSFERENCIA');
            assert.strictEqual(item88.saldo_pendiente, 123.45);
            assert.strictEqual(item88.monto, 123);

            const item89 = flash.compromisos_48h.find(c => c.vencimiento_id === 89);
            assert.ok(item89, 'Debe incluir vencimiento_id: 89');
            assert.strictEqual(item89.forma_pago, null);
            assert.strictEqual(item89.saldo_pendiente, 45.5);
        } finally {
            clearModule('../services/executiveFlashService');
            const map = {
                [dbPath]: orig.db,
                [dataPath]: orig.data,
                [fuelPath]: orig.fuel,
                [solarPath]: orig.solar,
                [saasPath]: orig.saas,
                [opAuditPath]: orig.opAudit,
                [discAuditPath]: orig.discAudit,
                [credPath]: orig.cred,
                [gemPath]: orig.gem
            };
            for (const [k, v] of Object.entries(map)) {
                if (v) require.cache[k] = v; else delete require.cache[k];
            }
        }
    });
});

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
    formatAdvancePaymentDetails,
    aggregateAnticiposBalances,
    buildAnticiposLedger,
    getAnticiposBalancesReport,
    getAnticiposCustomerMovements
} = require('../services/anticiposNovaService');

describe('anticiposNovaService', () => {
    describe('formatAdvancePaymentDetails', () => {
        it('formats single and mixed payment methods cleanly', () => {
            assert.equal(
                formatAdvancePaymentDetails({ efectivo: 200 }),
                'Efectivo $200.00'
            );
            assert.equal(
                formatAdvancePaymentDetails({
                    transferencia: 1000,
                    transferencia_referencia: '1001'
                }),
                'Transferencia $1,000.00 (Ref: 1001)'
            );
            assert.equal(
                formatAdvancePaymentDetails({
                    cheque: 400,
                    cheque_referencia: '3110837',
                    efectivo: 50
                }),
                'Efectivo $50.00 · Cheque $400.00 (Cheque #3110837)'
            );
        });

        it('returns fallback label when all payment amounts are zero', () => {
            assert.equal(formatAdvancePaymentDetails({}), 'Anticipo recibido');
        });
    });

    describe('aggregateAnticiposBalances', () => {
        const advances = [
            {
                customer_id: 10,
                customer_name: 'Hache S.A.',
                tax_id: '0614-10',
                nrc: '10-1',
                branch_name: 'Shell Poliedro',
                advances_count: 2,
                total_amount: 1500,
                last_date: '2026-12-09'
            },
            {
                customer_id: 20,
                customer_name: 'Civing S.A.',
                tax_id: '0614-20',
                nrc: '20-1',
                branch_name: 'Puma Costa del Sol',
                advances_count: 1,
                total_amount: 600,
                last_date: '2026-11-20'
            }
        ];
        const consumptions = [
            {
                customer_id: 10,
                customer_name: 'Hache S.A.',
                branch_name: 'Shell Poliedro',
                consumptions_count: 4,
                total_amount: 888.35,
                last_date: '2026-12-10'
            },
            {
                customer_id: 20,
                customer_name: 'Civing S.A.',
                branch_name: 'Puma Costa del Sol',
                consumptions_count: 3,
                total_amount: 600,
                last_date: '2026-12-01'
            },
            {
                customer_id: 30,
                customer_name: 'Cliente Sobregirado',
                tax_id: '0614-30',
                nrc: '30-1',
                branch_name: 'Puma San Martin II',
                consumptions_count: 1,
                total_amount: 58.4,
                last_date: '2026-12-04'
            }
        ];

        it('computes available balances, statuses, and summary including cross-branch overdraws', () => {
            const { customers, summary } = aggregateAnticiposBalances(advances, consumptions);
            assert.equal(customers.length, 3);

            const hache = customers.find((c) => c.customer_id === 10);
            assert.equal(hache.available_balance, 611.65);
            assert.equal(hache.status, 'DISPONIBLE');
            assert.equal(hache.last_activity_date, '2026-12-10');

            const civing = customers.find((c) => c.customer_id === 20);
            assert.equal(civing.available_balance, 0);
            assert.equal(civing.status, 'AGOTADO');

            const overdrawn = customers.find((c) => c.customer_id === 30);
            assert.equal(overdrawn.available_balance, -58.4);
            assert.equal(overdrawn.status, 'SOBREGIRADO');

            assert.equal(summary.total_advanced, 2100);
            assert.equal(summary.total_consumed, 1546.75);
            assert.equal(summary.total_available, 553.25);
            assert.equal(summary.customers_with_balance, 1);
            assert.equal(summary.customers_exhausted, 1);
            assert.equal(summary.customers_overdrawn, 1);
        });

        it('applies search and status filters cleanly', () => {
            const onlyAvailable = aggregateAnticiposBalances(advances, consumptions, {
                statusFilter: 'available'
            });
            assert.equal(onlyAvailable.customers.length, 1);
            assert.equal(onlyAvailable.customers[0].customer_id, 10);

            const bySearch = aggregateAnticiposBalances(advances, consumptions, {
                search: 'civing'
            });
            assert.equal(bySearch.customers.length, 1);
            assert.equal(bySearch.customers[0].customer_id, 20);
        });
    });

    describe('buildAnticiposLedger', () => {
        const movements = [
            { id: 'cons-1', movement_type: 'DESPACHO', date: '2026-12-09', sort_key: 1, deposit: 0, consumption: 150 },
            { id: 'adv-1', movement_type: 'ANTICIPO', date: '2026-12-09', sort_key: 2, deposit: 500, consumption: 0 },
            { id: 'cons-2', movement_type: 'DESPACHO', date: '2026-12-10', sort_key: 3, deposit: 0, consumption: 120 }
        ];

        it('orders ANTICIPO before DESPACHO on the same date and tracks running available balance', () => {
            const res = buildAnticiposLedger(movements);
            assert.deepEqual(res.movements.map((m) => m.id), ['adv-1', 'cons-1', 'cons-2']);
            assert.deepEqual(res.movements.map((m) => m.running_balance), [500, 350, 230]);
            assert.equal(res.summary.total_deposited, 500);
            assert.equal(res.summary.total_consumed, 270);
            assert.equal(res.summary.closing_balance, 230);
        });

        it('prepends SALDO_ANTERIOR when startDate filters earlier entries', () => {
            const res = buildAnticiposLedger(movements, { startDate: '2026-12-10', endDate: '2026-12-10' });
            assert.equal(res.movements[0].movement_type, 'SALDO_ANTERIOR');
            assert.equal(res.movements[0].running_balance, 350);
            assert.equal(res.movements[1].id, 'cons-2');
            assert.equal(res.movements[1].running_balance, 230);
            assert.equal(res.summary.opening_balance, 350);
            assert.equal(res.summary.closing_balance, 230);
        });
    });

    describe('query orchestration with mock accounting DB', () => {
        it('reconciles summary available_balance with customer ledger closing_balance', async () => {
            const mockDb = {
                async query(sql) {
                    const s = sql.replace(/\s+/g, ' ').trim();
                    if (s.startsWith('SELECT id, razon_social, nombre_comercial, nit FROM companies WHERE id = ?')) {
                        return [[{ id: 1, razon_social: 'Inversiones Test', nombre_comercial: 'INV', nit: '0614-1' }]];
                    }
                    if (s.startsWith('SELECT id, company_id, nombre FROM branches WHERE id = ? AND company_id = ?')) {
                        return [[{ id: 7, company_id: 1, nombre: 'Shell Poliedro' }]];
                    }
                    if (s.includes('ROUND(SUM(a.monto), 2) AS total_amount')) {
                        return [[{
                            customer_id: 99,
                            customer_name: 'Cliente Prepago',
                            trade_name: null,
                            tax_id: '0614-99',
                            nrc: '99-1',
                            phone: '2200-0000',
                            email: 'p@test.com',
                            branch_name: 'Shell Poliedro',
                            advances_count: 1,
                            total_amount: 1000,
                            last_date: '2026-12-09'
                        }]];
                    }
                    if (s.includes('ROUND(SUM(ad.monto), 2) AS total_amount')) {
                        return [[{
                            customer_id: 99,
                            customer_name: 'Cliente Prepago',
                            trade_name: null,
                            tax_id: '0614-99',
                            nrc: '99-1',
                            phone: '2200-0000',
                            email: 'p@test.com',
                            branch_name: 'Shell Poliedro',
                            consumptions_count: 1,
                            total_amount: 388.35,
                            last_date: '2026-12-10'
                        }]];
                    }
                    if (s.includes('FROM customers WHERE id = ? AND company_id = ?')) {
                        return [[{ id: 99, company_id: 1, nombre: 'Cliente Prepago', tax_id: '0614-99', nrc: '99-1' }]];
                    }
                    if (s.includes('FROM gas_station_advances a LEFT JOIN branches b')) {
                        return [[{
                            id: 69,
                            date: '2026-12-09',
                            document_number: '0812001',
                            branch_name: 'Shell Poliedro',
                            deposit: 1000,
                            row_available: 611.65,
                            notes: null,
                            efectivo: 0,
                            tarjeta: 0,
                            cheque: 0,
                            transferencia: 1000,
                            transferencia_referencia: '1001'
                        }]];
                    }
                    if (s.includes('FROM gas_station_closeout_anticipos_despachados ad JOIN gas_station_closeouts gsc')) {
                        return [[{
                            id: 1966,
                            date: '2026-12-10',
                            document_number: '1124',
                            doc_type: 'CCF',
                            branch_name: 'Shell Poliedro',
                            product_description: 'REGULAR AUTO',
                            quantity: 100,
                            unit_price: 3.8835,
                            vehicle_plate: 'P1234',
                            mileage: '50000',
                            shift_number: 1,
                            consumption: 388.35
                        }]];
                    }
                    throw new Error(`Unexpected query in mock: ${s}`);
                }
            };

            const report = await getAnticiposBalancesReport(mockDb, {
                companyId: 1,
                branchId: 7,
                cutoffDate: '2026-12-10'
            });
            const ledger = await getAnticiposCustomerMovements(mockDb, {
                companyId: 1,
                branchId: 7,
                customerId: 99,
                endDate: '2026-12-10'
            });

            assert.equal(report.customers.length, 1);
            assert.equal(report.customers[0].available_balance, 611.65);
            assert.equal(ledger.summary.closing_balance, 611.65);
            assert.equal(ledger.movements[0].payment_details, 'Transferencia $1,000.00 (Ref: 1001)');
        });
    });
});

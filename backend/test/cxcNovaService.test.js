const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
    resolveCxcBranchConfigFromRows,
    buildCreditSaleFilterSql,
    aggregateCustomerAging,
    buildCustomerLedger,
    getCxcAgingReport,
    getCxcCustomerMovements
} = require('../services/cxcNovaService');

describe('cxcNovaService', () => {
    describe('resolveCxcBranchConfigFromRows', () => {
        it('defaults to dte_only when no settings exist', () => {
            const cfg = resolveCxcBranchConfigFromRows([], 1);
            assert.deepEqual(cfg, {
                mode: 'dte_only',
                gasActive: false,
                desdeFecha: null
            });
        });

        it('falls back to hybrid when legacy creditos_afectan_cxc is 1 and sets desdeFecha', () => {
            const rows = [
                { branch_id: 1, setting_key: 'creditos_afectan_cxc', setting_value: '1' },
                { branch_id: 1, setting_key: 'creditos_afectan_cxc_desde', setting_value: '2026-08-01' }
            ];
            const cfg = resolveCxcBranchConfigFromRows(rows, 1);
            assert.deepEqual(cfg, {
                mode: 'hybrid',
                gasActive: true,
                desdeFecha: '2026-08-01'
            });
        });

        it('prioritizes branch-level settings over company-wide null settings and supports vales_only', () => {
            const rows = [
                { branch_id: null, setting_key: 'cxc_source_mode', setting_value: 'dte_only' },
                { branch_id: null, setting_key: 'creditos_afectan_cxc_desde', setting_value: '2026-01-01' },
                { branch_id: 7, setting_key: 'cxc_source_mode', setting_value: 'vales_only' },
                { branch_id: 7, setting_key: 'creditos_afectan_cxc_desde', setting_value: '2026-11-12' }
            ];
            assert.deepEqual(resolveCxcBranchConfigFromRows(rows, 7), {
                mode: 'vales_only',
                gasActive: true,
                desdeFecha: '2026-11-12'
            });
            assert.deepEqual(resolveCxcBranchConfigFromRows(rows, 2), {
                mode: 'dte_only',
                gasActive: false,
                desdeFecha: null
            });
        });

        it('ignores malformed desdeFecha strings', () => {
            const rows = [
                { branch_id: 4, setting_key: 'creditos_afectan_cxc', setting_value: 'true' },
                { branch_id: 4, setting_key: 'creditos_afectan_cxc_desde', setting_value: '2026-02-31' }
            ];
            const cfg = resolveCxcBranchConfigFromRows(rows, 4);
            assert.equal(cfg.mode, 'hybrid');
            assert.equal(cfg.gasActive, true);
            assert.equal(cfg.desdeFecha, null);
        });
    });

    describe('buildCreditSaleFilterSql', () => {
        it('returns 1=1 for dte_only', () => {
            assert.equal(buildCreditSaleFilterSql('h', { mode: 'dte_only' }), '1=1');
        });

        it('includes gas_station_closeout_creditos check with desdeFecha for hybrid', () => {
            const sql = buildCreditSaleFilterSql('h', { mode: 'hybrid', desdeFecha: '2026-08-01' });
            assert.match(sql, /NOT EXISTS/);
            assert.match(sql, /gas_station_closeout_creditos gcc_lnk/);
            assert.match(sql, /gsc_lnk\.fecha_turno >= '2026-08-01'/);
            assert.match(sql, /customer_payments cp_lnk/);
        });

        it('restricts to opening balances, direct payments, and pre-desdeFecha sales for vales_only', () => {
            const sql = buildCreditSaleFilterSql('h', { mode: 'vales_only', desdeFecha: '2026-10-01' });
            assert.match(sql, /h\.tipo_documento = '00'/);
            assert.match(sql, /SALDO INICIAL/);
            assert.match(sql, /h\.fecha_emision < '2026-10-01'/);
        });
    });

    describe('aggregateCustomerAging', () => {
        const sampleDocs = [
            {
                customer_id: 10,
                customer_name: 'Transportes Alfa',
                tax_id: '0614-010190-101-1',
                nrc: '12345-6',
                branch_name: 'Puma Miraflores',
                doc_date: '2026-12-01',
                age_days: 0,
                pending_balance: 100
            },
            {
                customer_id: 10,
                customer_name: 'Transportes Alfa',
                tax_id: '0614-010190-101-1',
                nrc: '12345-6',
                branch_name: 'Puma Miraflores',
                doc_date: '2026-11-10',
                age_days: 30,
                pending_balance: 50
            },
            {
                customer_id: 10,
                customer_name: 'Transportes Alfa',
                tax_id: '0614-010190-101-1',
                nrc: '12345-6',
                branch_name: 'Puma Miraflores',
                doc_date: '2026-11-09',
                age_days: 31,
                pending_balance: 200
            },
            {
                customer_id: 10,
                customer_name: 'Transportes Alfa',
                tax_id: '0614-010190-101-1',
                nrc: '12345-6',
                branch_name: 'Puma Miraflores',
                doc_date: '2026-10-10',
                age_days: 60,
                pending_balance: 75
            },
            {
                customer_id: 10,
                customer_name: 'Transportes Alfa',
                tax_id: '0614-010190-101-1',
                nrc: '12345-6',
                branch_name: 'Puma Miraflores',
                doc_date: '2026-10-09',
                age_days: 61,
                pending_balance: 80
            },
            {
                customer_id: 10,
                customer_name: 'Transportes Alfa',
                tax_id: '0614-010190-101-1',
                nrc: '12345-6',
                branch_name: 'Puma Miraflores',
                doc_date: '2026-09-11',
                age_days: 90,
                pending_balance: 20
            },
            {
                customer_id: 10,
                customer_name: 'Transportes Alfa',
                tax_id: '0614-010190-101-1',
                nrc: '12345-6',
                branch_name: 'Puma Miraflores',
                doc_date: '2026-09-01',
                age_days: 91,
                pending_balance: 300
            },
            {
                customer_id: 20,
                customer_name: 'Logistica Beta',
                tax_id: '0614-020290-102-2',
                nrc: '99887-1',
                branch_name: 'Shell Poliedro',
                doc_date: '2026-11-25',
                age_days: 15,
                pending_balance: 400
            }
        ];

        it('assigns exact aging boundaries and deducts unallocated credit FIFO from oldest buckets', () => {
            const { customers, summary } = aggregateCustomerAging(
                sampleDocs,
                [{ customer_id: 10, unallocated_amount: 350 }]
            );

            assert.equal(customers.length, 2);
            const alfa = customers.find((c) => c.customer_id === 10);
            assert.equal(alfa.bucket_over_90, 0);
            assert.equal(alfa.bucket_61_90, 50);
            assert.equal(alfa.bucket_31_60, 275);
            assert.equal(alfa.bucket_0_30, 150);
            assert.equal(alfa.total_balance, 475);
            assert.equal(alfa.pending_docs_count, 7);
            assert.equal(alfa.max_age_days, 91);

            assert.equal(summary.total_balance, 875);
            assert.equal(summary.bucket_0_30, 550);
            assert.equal(summary.bucket_31_60, 275);
            assert.equal(summary.bucket_61_90, 50);
            assert.equal(summary.bucket_over_90, 0);
            assert.equal(summary.total_customers, 2);
            assert.equal(summary.total_pending_docs, 8);
        });

        it('filters by search term and aging range accurately', () => {
            const over90 = aggregateCustomerAging(sampleDocs, [], { agingFilter: 'over_90' });
            assert.equal(over90.customers.length, 1);
            assert.equal(over90.customers[0].customer_id, 10);
            assert.equal(over90.summary.customers_over_90, 1);

            const bySearch = aggregateCustomerAging(sampleDocs, [], { search: 'beta' });
            assert.equal(bySearch.customers.length, 1);
            assert.equal(bySearch.customers[0].customer_id, 20);
        });
    });

    describe('buildCustomerLedger', () => {
        const movements = [
            { id: 'pay-2', movement_type: 'ABONO', date: '2026-10-05', sort_key: 2, charge: 0, payment: 120 },
            { id: 'sale-1', movement_type: 'DESPACHO', date: '2026-10-01', sort_key: 1, charge: 200, payment: 0 },
            { id: 'sale-3', movement_type: 'DESPACHO', date: '2026-10-05', sort_key: 3, charge: 300, payment: 0 },
            { id: 'gas-4', movement_type: 'DESPACHO', date: '2026-09-20', sort_key: 4, charge: 100, payment: 0 }
        ];

        it('sorts chronologically with DESPACHO before ABONO on same date and computes running balance', () => {
            const res = buildCustomerLedger(movements);
            assert.deepEqual(
                res.movements.map((m) => m.id),
                ['gas-4', 'sale-1', 'sale-3', 'pay-2']
            );
            assert.deepEqual(
                res.movements.map((m) => m.running_balance),
                [100, 300, 600, 480]
            );
            assert.equal(res.summary.total_charges, 600);
            assert.equal(res.summary.total_payments, 120);
            assert.equal(res.summary.closing_balance, 480);
        });

        it('computes opening SALDO_ANTERIOR row when startDate is provided', () => {
            const res = buildCustomerLedger(movements, { startDate: '2026-10-02', endDate: '2026-10-05' });
            assert.equal(res.movements[0].movement_type, 'SALDO_ANTERIOR');
            assert.equal(res.movements[0].running_balance, 300);
            assert.equal(res.movements[1].id, 'sale-3');
            assert.equal(res.movements[1].running_balance, 600);
            assert.equal(res.movements[2].id, 'pay-2');
            assert.equal(res.movements[2].running_balance, 480);
            assert.equal(res.summary.opening_balance, 300);
            assert.equal(res.summary.closing_balance, 480);
        });
    });

    describe('query orchestration with mock accounting DB', () => {
        it('reconciles aging balance with movements ledger closing balance', async () => {
            const mockDb = {
                async query(sql) {
                    const s = sql.replace(/\s+/g, ' ').trim();
                    if (s.startsWith('SELECT id, razon_social, nombre_comercial, nit FROM companies WHERE id = ?')) {
                        return [[{ id: 1, razon_social: 'Empresa Test', nombre_comercial: 'Test', nit: '0614-1' }]];
                    }
                    if (s.startsWith('SELECT id, company_id, nombre FROM branches WHERE id = ? AND company_id = ?')) {
                        return [[{ id: 1, company_id: 1, nombre: 'Sucursal Norte' }]];
                    }
                    if (s.includes('FROM gas_station_settings')) {
                        return [[{ company_id: 1, branch_id: 1, setting_key: 'cxc_source_mode', setting_value: 'hybrid' }]];
                    }
                    if (s.includes('FROM sales_headers h JOIN customers c')) {
                        return [[{
                            customer_id: 50,
                            customer_name: 'Cliente Reconciliado',
                            trade_name: null,
                            tax_id: '0614-50',
                            nrc: '50-1',
                            phone: '2222-2222',
                            email: 'c@test.com',
                            credit_days: 30,
                            branch_name: 'Sucursal Norte',
                            doc_date: '2026-11-01',
                            age_days: 39,
                            pending_balance: 150
                        }]];
                    }
                    if (s.includes('AS pending_balance FROM gas_station_closeout_creditos gcc')) {
                        return [[{
                            customer_id: 50,
                            customer_name: 'Cliente Reconciliado',
                            trade_name: null,
                            tax_id: '0614-50',
                            nrc: '50-1',
                            phone: '2222-2222',
                            email: 'c@test.com',
                            credit_days: 30,
                            branch_name: 'Sucursal Norte',
                            doc_date: '2026-12-05',
                            age_days: 5,
                            pending_balance: 80
                        }]];
                    }
                    if (s.includes('FROM customer_payments p JOIN customers c')) {
                        return [[]];
                    }
                    if (s.includes('FROM customers WHERE id = ? AND company_id = ?')) {
                        return [[{ id: 50, company_id: 1, nombre: 'Cliente Reconciliado', tax_id: '0614-50', nrc: '50-1', dias_credito: 30 }]];
                    }
                    if (s.includes('h.id AS sale_id')) {
                        return [[{
                            sale_id: 101,
                            date: '2026-11-01',
                            doc_type: 'CCF',
                            document_number: 'DTE-03-0001',
                            branch_name: 'Sucursal Norte',
                            vehicle_plate: 'P123456',
                            charge: 250,
                            paid_amount: 100,
                            notes: null
                        }]];
                    }
                    if (s.includes('gcc.id AS gas_credito_id')) {
                        return [[{
                            gas_credito_id: 202,
                            date: '2026-12-05',
                            doc_type: 'Vale Pista - CCF',
                            document_number: 'V-88',
                            branch_name: 'Sucursal Norte',
                            product_description: 'DIESEL',
                            quantity: 20,
                            vehicle_plate: 'P123456',
                            mileage: '10500',
                            shift_number: 2,
                            charge: 80,
                            paid_amount: 0
                        }]];
                    }
                    if (s.includes('MIN(p.id) AS first_payment_id')) {
                        return [[{
                            first_payment_id: 303,
                            receipt_key: 'REC-10',
                            date: '2026-11-15',
                            branch_name: 'Sucursal Norte',
                            payment_method: 'Transferencia',
                            reference: 'TRF-99',
                            notes: null,
                            applied_docs_count: 1,
                            payment_amount: 100
                        }]];
                    }
                    if (s.includes('FROM sales_items')) {
                        return [[{ sale_id: 101, items_desc: 'GASOLINA SUPER', total_qty: 55.5 }]];
                    }
                    throw new Error(`Unexpected query in mock: ${s}`);
                }
            };

            const aging = await getCxcAgingReport(mockDb, {
                companyId: 1,
                branchId: 1,
                cutoffDate: '2026-12-10'
            });
            const ledger = await getCxcCustomerMovements(mockDb, {
                companyId: 1,
                branchId: 1,
                customerId: 50
            });

            assert.equal(aging.customers.length, 1);
            assert.equal(aging.customers[0].bucket_0_30, 80);
            assert.equal(aging.customers[0].bucket_31_60, 150);
            assert.equal(aging.customers[0].total_balance, 230);
            assert.equal(ledger.summary.closing_balance, 230);
            assert.equal(ledger.movements[0].product_description, 'GASOLINA SUPER');
        });
    });
});

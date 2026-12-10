const { getElSalvadorTodayYMD } = require('../utils/dateSv');

const INVALID_DTE_STATUSES = ["'REJECTED'", "'ERROR'", "'INVALIDADO'"];
const VALID_CXC_MODES = new Set(['dte_only', 'hybrid', 'vales_only']);

/**
 * Rounds a numeric value to 2 decimal places safely.
 */
function round2(value) {
    const num = Number(value || 0);
    if (!Number.isFinite(num)) return 0;
    return Math.round((num + Number.EPSILON) * 100) / 100;
}

/**
 * Validates and normalizes a YYYY-MM-DD date string. Returns null when invalid.
 */
function sanitizeYmdDate(raw) {
    if (!raw) return null;
    const str = String(raw).trim();
    const match = str.match(/^(\d{4}-\d{2}-\d{2})$/);
    if (!match) return null;
    const [y, m, d] = match[1].split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (
        Number.isNaN(dt.getTime()) ||
        dt.getUTCFullYear() !== y ||
        dt.getUTCMonth() + 1 !== m ||
        dt.getUTCDate() !== d
    ) {
        return null;
    }
    return match[1];
}

/**
 * Normalizes Nova SIPE setting rows for a branch, giving precedence to branch-specific
 * overrides over company-wide defaults (branch_id IS NULL).
 */
function resolveCxcBranchConfigFromRows(rows = [], branchId = null) {
    const settingsMap = {};
    const targetBranchId = branchId !== null && branchId !== undefined ? Number(branchId) : null;

    const sortedRows = [...rows].sort((a, b) => {
        const aIsBranch = a.branch_id !== null && a.branch_id !== undefined && Number(a.branch_id) === targetBranchId ? 1 : 0;
        const bIsBranch = b.branch_id !== null && b.branch_id !== undefined && Number(b.branch_id) === targetBranchId ? 1 : 0;
        return aIsBranch - bIsBranch;
    });

    for (const row of sortedRows) {
        const rowBranch = row.branch_id !== null && row.branch_id !== undefined ? Number(row.branch_id) : null;
        if (rowBranch !== null && targetBranchId !== null && rowBranch !== targetBranchId) {
            continue;
        }
        if (row.setting_key) {
            settingsMap[row.setting_key] = row.setting_value;
        }
    }

    let mode = settingsMap.cxc_source_mode;
    if (!VALID_CXC_MODES.has(mode)) {
        const legacyFlag = settingsMap.creditos_afectan_cxc;
        mode = legacyFlag === '1' || legacyFlag === 'true' ? 'hybrid' : 'dte_only';
    }

    const gasActive = mode === 'hybrid' || mode === 'vales_only';
    const rawDesde = settingsMap.creditos_afectan_cxc_desde
        ? sanitizeYmdDate(settingsMap.creditos_afectan_cxc_desde)
        : null;

    return {
        mode,
        gasActive,
        desdeFecha: gasActive ? rawDesde : null
    };
}

/**
 * Builds the SQL EXISTS predicate matching Nova SIPE's valid DTE rule.
 */
function buildValidDteExistsSql(alias = 'h') {
    const statuses = INVALID_DTE_STATUSES.join(', ');
    return `(
        (${alias}.codigo_generacion IS NOT NULL AND ${alias}.codigo_generacion != '' AND EXISTS (
            SELECT 1 FROM dtes dtx2
            WHERE dtx2.codigo_generacion = ${alias}.codigo_generacion
              AND dtx2.status NOT IN (${statuses})
        ))
        OR EXISTS (
            SELECT 1 FROM dtes dtx
            WHERE dtx.venta_id = ${alias}.id
              AND dtx.status NOT IN (${statuses})
              AND dtx.id = (SELECT MAX(d2x.id) FROM dtes d2x WHERE d2x.venta_id = ${alias}.id)
        )
    )`;
}

/**
 * Builds the scalar SQL expression resolving the latest DTE column with header fallback.
 */
function buildLatestDteColSql(alias, column) {
    return `COALESCE(
        NULLIF(${alias}.${column}, ''),
        (
            SELECT d2.${column} FROM dtes d2
            WHERE ${alias}.codigo_generacion IS NOT NULL AND ${alias}.codigo_generacion != ''
              AND d2.codigo_generacion = ${alias}.codigo_generacion
            LIMIT 1
        ),
        (
            SELECT d3.${column} FROM dtes d3
            WHERE d3.venta_id = ${alias}.id
            ORDER BY d3.id DESC LIMIT 1
        )
    )`;
}

/**
 * Excludes credit sales that are already backed by closeout credit vouchers unless directly paid.
 */
function buildUnlinkedCreditSaleSql(alias = 'h', gasActive = true, desdeFecha = null) {
    if (!gasActive) return '1=1';
    const safeDesde = sanitizeYmdDate(desdeFecha);
    const desdeFilter = safeDesde ? ` AND gsc_lnk.fecha_turno >= '${safeDesde}'` : '';
    return `(
        NOT EXISTS (
            SELECT 1
            FROM gas_station_closeout_creditos gcc_lnk
            JOIN gas_station_closeouts gsc_lnk ON gsc_lnk.id = gcc_lnk.closeout_id
            WHERE gcc_lnk.sale_id = ${alias}.id${desdeFilter}
        )
        OR EXISTS (
            SELECT 1
            FROM customer_payments cp_lnk
            WHERE cp_lnk.sale_id = ${alias}.id
        )
    )`;
}

/**
 * Filters credit sales according to branch CXC mode (dte_only | hybrid | vales_only).
 */
function buildCreditSaleFilterSql(alias = 'h', { mode = 'dte_only', desdeFecha = null } = {}) {
    if (mode === 'dte_only') return '1=1';
    if (mode === 'hybrid') return buildUnlinkedCreditSaleSql(alias, true, desdeFecha);
    if (mode === 'vales_only') {
        const safeDesde = sanitizeYmdDate(desdeFecha);
        const preDesdeClause = safeDesde
            ? `OR (${alias}.fecha_emision < '${safeDesde}' AND ${buildUnlinkedCreditSaleSql(alias, true, null)})`
            : '';
        return `(
            ${alias}.tipo_documento = '00'
            OR ${alias}.observaciones LIKE '%SALDO INICIAL%'
            OR EXISTS (
                SELECT 1
                FROM customer_payments cp_lnk
                WHERE cp_lnk.sale_id = ${alias}.id
            )
            ${preDesdeClause}
        )`;
    }
    return '1=1';
}

/**
 * Classifies a pending document amount into standard CXC aging buckets by days elapsed.
 */
function assignAgingBucket(customerRecord, ageDays, pendingAmount) {
    const days = Number(ageDays || 0);
    const amount = round2(pendingAmount);
    if (days <= 30) {
        customerRecord.bucket_0_30 = round2(customerRecord.bucket_0_30 + amount);
    } else if (days <= 60) {
        customerRecord.bucket_31_60 = round2(customerRecord.bucket_31_60 + amount);
    } else if (days <= 90) {
        customerRecord.bucket_61_90 = round2(customerRecord.bucket_61_90 + amount);
    } else {
        customerRecord.bucket_over_90 = round2(customerRecord.bucket_over_90 + amount);
    }
}

/**
 * Creates a normalized empty customer aging accumulator entry.
 */
function createCustomerBucketRecord(src) {
    return {
        customer_id: Number(src.customer_id),
        customer_name: src.customer_name || 'Cliente sin nombre',
        trade_name: src.trade_name || null,
        tax_id: src.tax_id || '-',
        nrc: src.nrc || '-',
        phone: src.phone || null,
        email: src.email || null,
        credit_days: Number(src.credit_days || 0),
        pending_docs_count: 0,
        max_age_days: 0,
        oldest_doc_date: null,
        branches_set: new Set(),
        bucket_0_30: 0,
        bucket_31_60: 0,
        bucket_61_90: 0,
        bucket_over_90: 0,
        unapplied_credit: 0,
        total_balance: 0
    };
}

/**
 * Deducts unallocated payments FIFO starting from the oldest aging bucket (>90 -> 61-90 -> 31-60 -> 0-30).
 */
function applyUnallocatedCreditToBuckets(record, creditAmount) {
    let remaining = round2(creditAmount);
    if (remaining <= 0) return;

    const bucketKeys = ['bucket_over_90', 'bucket_61_90', 'bucket_31_60', 'bucket_0_30'];
    for (const key of bucketKeys) {
        if (remaining <= 0) break;
        const available = round2(record[key]);
        if (available > 0) {
            const deduction = Math.min(available, remaining);
            record[key] = round2(available - deduction);
            remaining = round2(remaining - deduction);
        }
    }

    if (remaining > 0.001) {
        record.unapplied_credit = round2(record.unapplied_credit + remaining);
    }
}

/**
 * Aggregates open credit documents and unallocated payments into per-customer aging rows and summary totals.
 */
function aggregateCustomerAging(openDocs = [], unallocatedPayments = [], options = {}) {
    const { search = '', agingFilter = 'all' } = options;
    const customerMap = new Map();

    for (const doc of openDocs) {
        const customerId = Number(doc.customer_id);
        const pending = round2(doc.pending_balance);
        if (!customerId || pending <= 0.001) continue;

        let rec = customerMap.get(customerId);
        if (!rec) {
            rec = createCustomerBucketRecord(doc);
            customerMap.set(customerId, rec);
        }

        const ageDays = Number(doc.age_days || 0);
        assignAgingBucket(rec, ageDays, pending);
        rec.pending_docs_count += 1;
        if (ageDays > rec.max_age_days) {
            rec.max_age_days = ageDays;
        }
        if (doc.doc_date && (!rec.oldest_doc_date || doc.doc_date < rec.oldest_doc_date)) {
            rec.oldest_doc_date = doc.doc_date;
        }
        if (doc.branch_name) {
            rec.branches_set.add(doc.branch_name);
        }
    }

    for (const pay of unallocatedPayments) {
        const customerId = Number(pay.customer_id);
        const amount = round2(pay.unallocated_amount ?? pay.amount ?? 0);
        if (!customerId || amount <= 0.001) continue;

        let rec = customerMap.get(customerId);
        if (!rec) {
            rec = createCustomerBucketRecord(pay);
            customerMap.set(customerId, rec);
        }
        if (pay.branch_name) {
            rec.branches_set.add(pay.branch_name);
        }
        applyUnallocatedCreditToBuckets(rec, amount);
    }

    const normalizedSearch = String(search || '').trim().toLowerCase();
    const customers = [];

    for (const rec of customerMap.values()) {
        const totalBalance = round2(
            rec.bucket_0_30 +
            rec.bucket_31_60 +
            rec.bucket_61_90 +
            rec.bucket_over_90 -
            rec.unapplied_credit
        );
        if (Math.abs(totalBalance) <= 0.001) continue;

        const row = {
            customer_id: rec.customer_id,
            customer_name: rec.customer_name,
            trade_name: rec.trade_name,
            tax_id: rec.tax_id,
            nrc: rec.nrc,
            phone: rec.phone,
            email: rec.email,
            credit_days: rec.credit_days,
            pending_docs_count: rec.pending_docs_count,
            max_age_days: rec.max_age_days,
            oldest_doc_date: rec.oldest_doc_date,
            branches: Array.from(rec.branches_set),
            bucket_0_30: rec.bucket_0_30,
            bucket_31_60: rec.bucket_31_60,
            bucket_61_90: rec.bucket_61_90,
            bucket_over_90: rec.bucket_over_90,
            unapplied_credit: rec.unapplied_credit,
            total_balance: totalBalance
        };

        if (normalizedSearch) {
            const haystack = [
                row.customer_name,
                row.trade_name,
                row.tax_id,
                row.nrc,
                ...row.branches
            ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();
            if (!haystack.includes(normalizedSearch)) continue;
        }

        if (agingFilter === '0_30' && row.bucket_0_30 <= 0.001) continue;
        if (agingFilter === '31_60' && row.bucket_31_60 <= 0.001) continue;
        if (agingFilter === '61_90' && row.bucket_61_90 <= 0.001) continue;
        if (agingFilter === 'over_90' && row.bucket_over_90 <= 0.001) continue;
        if (
            agingFilter === 'overdue_30' &&
            round2(row.bucket_31_60 + row.bucket_61_90 + row.bucket_over_90) <= 0.001
        ) {
            continue;
        }

        customers.push(row);
    }

    customers.sort((a, b) => {
        if (b.total_balance !== a.total_balance) return b.total_balance - a.total_balance;
        return a.customer_name.localeCompare(b.customer_name, 'es');
    });

    const summary = customers.reduce(
        (acc, row) => {
            acc.total_balance = round2(acc.total_balance + row.total_balance);
            acc.bucket_0_30 = round2(acc.bucket_0_30 + row.bucket_0_30);
            acc.bucket_31_60 = round2(acc.bucket_31_60 + row.bucket_31_60);
            acc.bucket_61_90 = round2(acc.bucket_61_90 + row.bucket_61_90);
            acc.bucket_over_90 = round2(acc.bucket_over_90 + row.bucket_over_90);
            acc.unapplied_credit = round2(acc.unapplied_credit + row.unapplied_credit);
            acc.total_customers += 1;
            acc.total_pending_docs += row.pending_docs_count;
            if (row.bucket_over_90 > 0.001) acc.customers_over_90 += 1;
            return acc;
        },
        {
            total_balance: 0,
            bucket_0_30: 0,
            bucket_31_60: 0,
            bucket_61_90: 0,
            bucket_over_90: 0,
            unapplied_credit: 0,
            total_customers: 0,
            total_pending_docs: 0,
            customers_over_90: 0
        }
    );

    return { customers, summary };
}

/**
 * Builds a chronological customer movements ledger (dispatches & payments) with running balance.
 */
function buildCustomerLedger(rawMovements = [], { startDate = null, endDate = null } = {}) {
    const cleanStart = sanitizeYmdDate(startDate);
    const cleanEnd = sanitizeYmdDate(endDate);

    const sorted = [...rawMovements].sort((a, b) => {
        const dA = String(a.date || '');
        const dB = String(b.date || '');
        if (dA !== dB) return dA.localeCompare(dB);
        const typeOrderA = a.movement_type === 'DESPACHO' ? 0 : 1;
        const typeOrderB = b.movement_type === 'DESPACHO' ? 0 : 1;
        if (typeOrderA !== typeOrderB) return typeOrderA - typeOrderB;
        return Number(a.sort_key || 0) - Number(b.sort_key || 0);
    });

    let openingBalance = 0;
    const filtered = [];

    for (const item of sorted) {
        const dateStr = sanitizeYmdDate(item.date) || String(item.date || '').slice(0, 10);
        const charge = round2(item.charge);
        const payment = round2(item.payment);

        if (cleanStart && dateStr < cleanStart) {
            openingBalance = round2(openingBalance + charge - payment);
        } else if (!cleanEnd || dateStr <= cleanEnd) {
            filtered.push({ ...item, date: dateStr, charge, payment });
        }
    }

    let runningBalance = openingBalance;
    let totalCharges = 0;
    let totalPayments = 0;
    let dispatchesCount = 0;
    let paymentsCount = 0;

    const periodRows = filtered.map((item) => {
        runningBalance = round2(runningBalance + item.charge - item.payment);
        totalCharges = round2(totalCharges + item.charge);
        totalPayments = round2(totalPayments + item.payment);
        if (item.movement_type === 'DESPACHO') dispatchesCount += 1;
        if (item.movement_type === 'ABONO') paymentsCount += 1;

        return {
            ...item,
            running_balance: runningBalance
        };
    });

    const movements = cleanStart
        ? [
              {
                  id: 'opening-balance',
                  movement_type: 'SALDO_ANTERIOR',
                  source: 'opening',
                  date: cleanStart,
                  doc_type: 'SALDO',
                  document_number: '—',
                  branch_name: '',
                  product_description: 'Saldo acumulado previo al período',
                  quantity: null,
                  vehicle_plate: null,
                  mileage: null,
                  payment_method: null,
                  reference: null,
                  notes: null,
                  charge: openingBalance > 0 ? openingBalance : 0,
                  payment: openingBalance < 0 ? Math.abs(openingBalance) : 0,
                  running_balance: openingBalance
              },
              ...periodRows
          ]
        : periodRows;

    return {
        movements,
        summary: {
            opening_balance: openingBalance,
            total_charges: totalCharges,
            total_payments: totalPayments,
            closing_balance: runningBalance,
            dispatches_count: dispatchesCount,
            payments_count: paymentsCount
        }
    };
}

/**
 * Fetches companies and branches catalog from Nova SIPE (read-only).
 */
async function getCxcCatalogs(db) {
    const [companies] = await db.query(
        'SELECT id, razon_social, nombre_comercial, nit FROM companies ORDER BY razon_social ASC, id ASC'
    );
    const [branches] = await db.query(
        'SELECT id, company_id, nombre FROM branches ORDER BY company_id ASC, nombre ASC, id ASC'
    );
    return { companies, branches };
}

/**
 * Resolves company/branches metadata and per-branch CXC settings from Nova SIPE.
 */
async function loadCompanyBranchesAndConfigs(db, companyId, branchId = null) {
    const [companyRows] = await db.query(
        'SELECT id, razon_social, nombre_comercial, nit FROM companies WHERE id = ?',
        [companyId]
    );
    if (!companyRows.length) {
        const err = new Error('Empresa no encontrada en Nova SIPE');
        err.status = 404;
        throw err;
    }

    const numericBranchId =
        branchId !== null && branchId !== undefined && branchId !== '' && branchId !== 'all'
            ? Number(branchId)
            : null;

    let branchRows;
    if (numericBranchId) {
        const [rows] = await db.query(
            'SELECT id, company_id, nombre FROM branches WHERE id = ? AND company_id = ?',
            [numericBranchId, companyId]
        );
        if (!rows.length) {
            const err = new Error('Sucursal no encontrada para la empresa seleccionada');
            err.status = 404;
            throw err;
        }
        branchRows = rows;
    } else {
        const [rows] = await db.query(
            'SELECT id, company_id, nombre FROM branches WHERE company_id = ? ORDER BY nombre ASC, id ASC',
            [companyId]
        );
        branchRows = rows;
    }

    const [settingRows] = await db.query(
        `SELECT company_id, branch_id, setting_key, setting_value
         FROM gas_station_settings
         WHERE company_id = ?
           AND setting_key IN ('cxc_source_mode', 'creditos_afectan_cxc', 'creditos_afectan_cxc_desde')`,
        [companyId]
    );

    const branchConfigs = branchRows.map((branch) => ({
        branch_id: Number(branch.id),
        branch_name: branch.nombre,
        ...resolveCxcBranchConfigFromRows(settingRows, branch.id)
    }));

    return {
        company: companyRows[0],
        selectedBranch: numericBranchId ? branchRows[0] : null,
        branchConfigs
    };
}

/**
 * Queries Nova SIPE read-only for customer CXC balances grouped into aging buckets (0-30, 31-60, 61-90, >90).
 */
async function getCxcAgingReport(
    db,
    { companyId, branchId = null, cutoffDate = null, search = '', agingFilter = 'all' }
) {
    const effectiveCutoff = sanitizeYmdDate(cutoffDate) || getElSalvadorTodayYMD();
    const { company, selectedBranch, branchConfigs } = await loadCompanyBranchesAndConfigs(
        db,
        companyId,
        branchId
    );

    const openDocs = [];
    const unallocatedPayments = [];

    for (const cfg of branchConfigs) {
        const branchFilterId = cfg.branch_id;
        const saleFilterSql = buildCreditSaleFilterSql('h', {
            mode: cfg.mode,
            desdeFecha: cfg.desdeFecha
        });

        const [saleDocs] = await db.query(
            `SELECT
                h.customer_id,
                c.nombre AS customer_name,
                c.nombre_comercial AS trade_name,
                COALESCE(NULLIF(c.nit, ''), NULLIF(c.numero_documento, ''), '-') AS tax_id,
                COALESCE(NULLIF(c.nrc, ''), '-') AS nrc,
                c.telefono AS phone,
                c.correo AS email,
                COALESCE(c.dias_credito, 0) AS credit_days,
                b.nombre AS branch_name,
                DATE_FORMAT(h.fecha_emision, '%Y-%m-%d') AS doc_date,
                DATEDIFF(?, DATE(h.fecha_emision)) AS age_days,
                ROUND(h.total_pagar - COALESCE(pay.paid_amount, 0), 2) AS pending_balance
            FROM sales_headers h
            JOIN customers c ON h.customer_id = c.id
            JOIN branches b ON h.branch_id = b.id
            LEFT JOIN (
                SELECT sale_id, SUM(monto) AS paid_amount
                FROM customer_payments
                WHERE sale_id IS NOT NULL AND DATE(fecha_pago) <= ?
                GROUP BY sale_id
            ) pay ON pay.sale_id = h.id
            WHERE h.company_id = ?
              AND h.branch_id = ?
              AND h.customer_id IS NOT NULL
              AND (h.payment_condition = 2 OR h.condicion_operacion = 2)
              AND h.estado != 'ANULADO'
              AND DATE(h.fecha_emision) <= ?
              AND ${buildValidDteExistsSql('h')}
              AND ${saleFilterSql}
            HAVING pending_balance > 0.001`,
            [effectiveCutoff, effectiveCutoff, companyId, branchFilterId, effectiveCutoff]
        );
        openDocs.push(...saleDocs);

        if (cfg.gasActive) {
            const [gasDocs] = await db.query(
                `SELECT
                    gcc.cliente_id AS customer_id,
                    cust.nombre AS customer_name,
                    cust.nombre_comercial AS trade_name,
                    COALESCE(NULLIF(cust.nit, ''), NULLIF(cust.numero_documento, ''), '-') AS tax_id,
                    COALESCE(NULLIF(cust.nrc, ''), '-') AS nrc,
                    cust.telefono AS phone,
                    cust.correo AS email,
                    COALESCE(cust.dias_credito, 0) AS credit_days,
                    b.nombre AS branch_name,
                    DATE_FORMAT(gsc.fecha_turno, '%Y-%m-%d') AS doc_date,
                    DATEDIFF(?, DATE(gsc.fecha_turno)) AS age_days,
                    ROUND(gcc.monto - COALESCE(pay.paid_amount, 0), 2) AS pending_balance
                FROM gas_station_closeout_creditos gcc
                JOIN gas_station_closeouts gsc ON gcc.closeout_id = gsc.id
                JOIN customers cust ON gcc.cliente_id = cust.id
                JOIN branches b ON gsc.branch_id = b.id
                LEFT JOIN (
                    SELECT gas_credito_id, SUM(monto) AS paid_amount
                    FROM customer_payments
                    WHERE gas_credito_id IS NOT NULL AND DATE(fecha_pago) <= ?
                    GROUP BY gas_credito_id
                ) pay ON pay.gas_credito_id = gcc.id
                WHERE gsc.company_id = ?
                  AND gsc.branch_id = ?
                  AND gcc.cliente_id IS NOT NULL
                  AND DATE(gsc.fecha_turno) <= ?
                  ${cfg.desdeFecha ? 'AND DATE(gsc.fecha_turno) >= ?' : ''}
                HAVING pending_balance > 0.001`,
                [
                    effectiveCutoff,
                    effectiveCutoff,
                    companyId,
                    branchFilterId,
                    effectiveCutoff,
                    ...(cfg.desdeFecha ? [cfg.desdeFecha] : [])
                ]
            );
            openDocs.push(...gasDocs);
        }

        const [unallocRows] = await db.query(
            `SELECT
                p.customer_id,
                c.nombre AS customer_name,
                c.nombre_comercial AS trade_name,
                COALESCE(NULLIF(c.nit, ''), NULLIF(c.numero_documento, ''), '-') AS tax_id,
                COALESCE(NULLIF(c.nrc, ''), '-') AS nrc,
                c.telefono AS phone,
                c.correo AS email,
                COALESCE(c.dias_credito, 0) AS credit_days,
                b.nombre AS branch_name,
                ROUND(SUM(p.monto), 2) AS unallocated_amount
            FROM customer_payments p
            JOIN customers c ON p.customer_id = c.id
            JOIN branches b ON p.branch_id = b.id
            WHERE p.company_id = ?
              AND p.branch_id = ?
              AND p.sale_id IS NULL
              AND p.gas_credito_id IS NULL
              AND DATE(p.fecha_pago) <= ?
            GROUP BY p.customer_id, c.nombre, c.nombre_comercial, c.nit, c.numero_documento, c.nrc, c.telefono, c.correo, c.dias_credito, b.nombre
            HAVING unallocated_amount > 0.001`,
            [companyId, branchFilterId, effectiveCutoff]
        );
        unallocatedPayments.push(...unallocRows);
    }

    const { customers, summary } = aggregateCustomerAging(openDocs, unallocatedPayments, {
        search,
        agingFilter
    });

    return {
        company,
        branch: selectedBranch,
        cutoff_date: effectiveCutoff,
        branch_configs: branchConfigs,
        summary,
        customers
    };
}

/**
 * Fetches chronological dispatches and payments (and running balance) for one customer in Nova SIPE.
 */
async function getCxcCustomerMovements(
    db,
    { companyId, branchId = null, customerId, startDate = null, endDate = null }
) {
    const [customerRows] = await db.query(
        `SELECT
            id,
            company_id,
            nombre,
            nombre_comercial,
            COALESCE(NULLIF(nit, ''), NULLIF(numero_documento, ''), '-') AS tax_id,
            COALESCE(NULLIF(nrc, ''), '-') AS nrc,
            telefono,
            correo,
            COALESCE(dias_credito, 0) AS dias_credito
         FROM customers
         WHERE id = ? AND company_id = ?`,
        [customerId, companyId]
    );

    if (!customerRows.length) {
        const err = new Error('Cliente no encontrado en Nova SIPE para esta empresa');
        err.status = 404;
        throw err;
    }

    const { company, selectedBranch, branchConfigs } = await loadCompanyBranchesAndConfigs(
        db,
        companyId,
        branchId
    );

    const rawMovements = [];
    const allSaleIds = [];

    for (const cfg of branchConfigs) {
        const branchFilterId = cfg.branch_id;
        const saleFilterSql = buildCreditSaleFilterSql('h', {
            mode: cfg.mode,
            desdeFecha: cfg.desdeFecha
        });

        const [saleRows] = await db.query(
            `SELECT
                h.id AS sale_id,
                DATE_FORMAT(h.fecha_emision, '%Y-%m-%d') AS date,
                COALESCE(cat.description, h.tipo_documento, 'DTE') AS doc_type,
                COALESCE(${buildLatestDteColSql('h', 'numero_control')}, CONCAT('VTA-', h.id)) AS document_number,
                b.nombre AS branch_name,
                COALESCE(NULLIF(h.vehicle_plate, ''), NULLIF(cf.placa, ''), NULL) AS vehicle_plate,
                ROUND(h.total_pagar, 2) AS charge,
                ROUND(COALESCE(pay.paid_amount, 0), 2) AS paid_amount,
                h.observaciones AS notes
            FROM sales_headers h
            JOIN branches b ON h.branch_id = b.id
            LEFT JOIN cat_002_tipo_dte cat ON h.tipo_documento = cat.code
            LEFT JOIN customer_fleets cf ON h.customer_fleet_id = cf.id
            LEFT JOIN (
                SELECT sale_id, SUM(monto) AS paid_amount
                FROM customer_payments
                WHERE sale_id IS NOT NULL
                GROUP BY sale_id
            ) pay ON pay.sale_id = h.id
            WHERE h.company_id = ?
              AND h.branch_id = ?
              AND h.customer_id = ?
              AND (h.payment_condition = 2 OR h.condicion_operacion = 2)
              AND h.estado != 'ANULADO'
              AND ${buildValidDteExistsSql('h')}
              AND ${saleFilterSql}`,
            [companyId, branchFilterId, customerId]
        );

        for (const s of saleRows) {
            allSaleIds.push(s.sale_id);
            rawMovements.push({
                id: `sale-${s.sale_id}`,
                sale_id: s.sale_id,
                movement_type: 'DESPACHO',
                source: 'sales_headers',
                date: s.date,
                sort_key: Number(s.sale_id),
                doc_type: s.doc_type,
                document_number: s.document_number,
                branch_name: s.branch_name,
                product_description: s.notes ? s.notes : 'Despacho / Venta al crédito',
                quantity: null,
                vehicle_plate: s.vehicle_plate,
                mileage: null,
                payment_method: null,
                reference: null,
                notes: s.notes,
                paid_amount: round2(s.paid_amount),
                pending_amount: Math.max(0, round2(Number(s.charge) - Number(s.paid_amount))),
                charge: round2(s.charge),
                payment: 0
            });
        }

        if (cfg.gasActive) {
            const [gasRows] = await db.query(
                `SELECT
                    gcc.id AS gas_credito_id,
                    DATE_FORMAT(gsc.fecha_turno, '%Y-%m-%d') AS date,
                    CONCAT('Vale Pista - ', COALESCE(NULLIF(gcc.tipo_documento, ''), 'CRÉDITO')) AS doc_type,
                    COALESCE(NULLIF(gcc.documento, ''), CONCAT('GCC-', gcc.id)) AS document_number,
                    b.nombre AS branch_name,
                    COALESCE(NULLIF(gcc.producto_descripcion, ''), 'COMBUSTIBLE') AS product_description,
                    gcc.cantidad AS quantity,
                    NULLIF(gcc.placa, '') AS vehicle_plate,
                    NULLIF(gcc.kilometraje, '') AS mileage,
                    COALESCE(gsc.numero_turno, gsc.id) AS shift_number,
                    ROUND(gcc.monto, 2) AS charge,
                    ROUND(COALESCE(pay.paid_amount, 0), 2) AS paid_amount
                FROM gas_station_closeout_creditos gcc
                JOIN gas_station_closeouts gsc ON gcc.closeout_id = gsc.id
                JOIN branches b ON gsc.branch_id = b.id
                LEFT JOIN (
                    SELECT gas_credito_id, SUM(monto) AS paid_amount
                    FROM customer_payments
                    WHERE gas_credito_id IS NOT NULL
                    GROUP BY gas_credito_id
                ) pay ON pay.gas_credito_id = gcc.id
                WHERE gsc.company_id = ?
                  AND gsc.branch_id = ?
                  AND gcc.cliente_id = ?
                  ${cfg.desdeFecha ? 'AND DATE(gsc.fecha_turno) >= ?' : ''}`,
                [companyId, branchFilterId, customerId, ...(cfg.desdeFecha ? [cfg.desdeFecha] : [])]
            );

            for (const g of gasRows) {
                rawMovements.push({
                    id: `gas-${g.gas_credito_id}`,
                    gas_credito_id: g.gas_credito_id,
                    movement_type: 'DESPACHO',
                    source: 'gas_closeout',
                    date: g.date,
                    sort_key: Number(g.gas_credito_id),
                    doc_type: g.doc_type,
                    document_number: g.document_number,
                    branch_name: g.branch_name,
                    product_description: g.product_description,
                    quantity: g.quantity !== null && g.quantity !== undefined ? Number(g.quantity) : null,
                    vehicle_plate: g.vehicle_plate,
                    mileage: g.mileage,
                    payment_method: null,
                    reference: null,
                    notes: g.shift_number ? `Turno #${g.shift_number}` : null,
                    paid_amount: round2(g.paid_amount),
                    pending_amount: Math.max(0, round2(Number(g.charge) - Number(g.paid_amount))),
                    charge: round2(g.charge),
                    payment: 0
                });
            }
        }

        const [paymentRows] = await db.query(
            `SELECT
                MIN(p.id) AS first_payment_id,
                COALESCE(CAST(p.recibo_numero AS CHAR), CONCAT('REC-', p.id)) AS receipt_key,
                DATE_FORMAT(p.fecha_pago, '%Y-%m-%d') AS date,
                b.nombre AS branch_name,
                COALESCE(NULLIF(p.metodo_pago, ''), 'Pago') AS payment_method,
                NULLIF(p.referencia, '') AS reference,
                NULLIF(p.notas, '') AS notes,
                COUNT(*) AS applied_docs_count,
                ROUND(SUM(p.monto), 2) AS payment_amount
            FROM customer_payments p
            JOIN branches b ON p.branch_id = b.id
            WHERE p.company_id = ?
              AND p.branch_id = ?
              AND p.customer_id = ?
              AND (
                  p.gas_credito_id IS NULL OR (
                      ? = 1 AND EXISTS (
                          SELECT 1 FROM gas_station_closeout_creditos gcc2
                          JOIN gas_station_closeouts gsc2 ON gcc2.closeout_id = gsc2.id
                          WHERE gcc2.id = p.gas_credito_id
                          ${cfg.desdeFecha ? 'AND DATE(gsc2.fecha_turno) >= ?' : ''}
                      )
                  )
              )
            GROUP BY
                COALESCE(CAST(p.recibo_numero AS CHAR), CONCAT('REC-', p.id)),
                DATE_FORMAT(p.fecha_pago, '%Y-%m-%d'),
                b.nombre,
                COALESCE(NULLIF(p.metodo_pago, ''), 'Pago'),
                NULLIF(p.referencia, ''),
                NULLIF(p.notas, '')`,
            [
                companyId,
                branchFilterId,
                customerId,
                cfg.gasActive ? 1 : 0,
                ...(cfg.gasActive && cfg.desdeFecha ? [cfg.desdeFecha] : [])
            ]
        );

        for (const pay of paymentRows) {
            rawMovements.push({
                id: `pay-${pay.first_payment_id}`,
                movement_type: 'ABONO',
                source: 'customer_payments',
                date: pay.date,
                sort_key: Number(pay.first_payment_id),
                doc_type: 'RECIBO',
                document_number: pay.receipt_key,
                branch_name: pay.branch_name,
                product_description: pay.notes || 'Abono registrado a cuenta',
                quantity: null,
                vehicle_plate: null,
                mileage: null,
                payment_method: pay.payment_method,
                reference: pay.reference,
                notes: pay.notes,
                applied_docs_count: Number(pay.applied_docs_count || 1),
                charge: 0,
                payment: round2(pay.payment_amount)
            });
        }
    }

    // Batch-enrich invoiced sales with item descriptions and quantities from sales_items
    if (allSaleIds.length > 0) {
        const uniqueSaleIds = [...new Set(allSaleIds)];
        const [itemRows] = await db.query(
            `SELECT
                sale_id,
                GROUP_CONCAT(DISTINCT NULLIF(TRIM(descripcion), '') ORDER BY id SEPARATOR ' / ') AS items_desc,
                SUM(COALESCE(cantidad, 0)) AS total_qty
             FROM sales_items
             WHERE sale_id IN (?)
             GROUP BY sale_id`,
            [uniqueSaleIds]
        );
        const itemMap = new Map(itemRows.map((r) => [Number(r.sale_id), r]));
        for (const mov of rawMovements) {
            if (mov.sale_id && itemMap.has(Number(mov.sale_id))) {
                const info = itemMap.get(Number(mov.sale_id));
                if (info.items_desc) mov.product_description = info.items_desc;
                const qty = Number(info.total_qty || 0);
                if (qty > 0) mov.quantity = qty;
            }
        }
    }

    const ledger = buildCustomerLedger(rawMovements, { startDate, endDate });

    return {
        company,
        branch: selectedBranch,
        customer: customerRows[0],
        branch_configs: branchConfigs,
        summary: ledger.summary,
        movements: ledger.movements
    };
}

module.exports = {
    round2,
    sanitizeYmdDate,
    resolveCxcBranchConfigFromRows,
    buildValidDteExistsSql,
    buildLatestDteColSql,
    buildUnlinkedCreditSaleSql,
    buildCreditSaleFilterSql,
    assignAgingBucket,
    aggregateCustomerAging,
    buildCustomerLedger,
    getCxcCatalogs,
    getCxcAgingReport,
    getCxcCustomerMovements
};

const { getElSalvadorTodayYMD } = require('../utils/dateSv');
const { round2, sanitizeYmdDate, getCxcCatalogs } = require('./cxcNovaService');

/**
 * Formats an USD amount for advance payment method breakdowns.
 */
function formatAmountStr(val) {
    const num = round2(val);
    return `$${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * Builds a readable Spanish breakdown of payment methods used for an advance deposit.
 */
function formatAdvancePaymentDetails(row = {}) {
    const parts = [];
    const cash = round2(row.efectivo);
    const transfer = round2(row.transferencia);
    const check = round2(row.cheque);
    const card = round2(row.tarjeta);

    if (cash > 0) {
        parts.push(`Efectivo ${formatAmountStr(cash)}`);
    }
    if (transfer > 0) {
        const ref = row.transferencia_referencia ? ` (Ref: ${String(row.transferencia_referencia).trim()})` : '';
        parts.push(`Transferencia ${formatAmountStr(transfer)}${ref}`);
    }
    if (check > 0) {
        const ref = row.cheque_referencia ? ` (Cheque #${String(row.cheque_referencia).trim()})` : '';
        parts.push(`Cheque ${formatAmountStr(check)}${ref}`);
    }
    if (card > 0) {
        const ref = row.tarjeta_referencia ? ` (Ref: ${String(row.tarjeta_referencia).trim()})` : '';
        parts.push(`Tarjeta ${formatAmountStr(card)}${ref}`);
    }

    return parts.length > 0 ? parts.join(' · ') : 'Anticipo recibido';
}

/**
 * Creates a normalized accumulator entry for one customer in the advances balance report.
 */
function createCustomerAdvanceRecord(src = {}) {
    return {
        customer_id: Number(src.customer_id),
        customer_name: src.customer_name || 'Cliente sin nombre',
        trade_name: src.trade_name || null,
        tax_id: src.tax_id || '-',
        nrc: src.nrc || '-',
        phone: src.phone || null,
        email: src.email || null,
        branches_set: new Set(),
        advances_count: 0,
        consumptions_count: 0,
        total_advanced: 0,
        total_consumed: 0,
        last_advance_date: null,
        last_consumption_date: null
    };
}

/**
 * Updates metadata fields on a customer accumulator when merging a row.
 */
function mergeCustomerMetadata(rec, row) {
    if ((!rec.customer_name || rec.customer_name === 'Cliente sin nombre') && row.customer_name) {
        rec.customer_name = row.customer_name;
    }
    if (!rec.trade_name && row.trade_name) rec.trade_name = row.trade_name;
    if ((!rec.tax_id || rec.tax_id === '-') && row.tax_id && row.tax_id !== '-') rec.tax_id = row.tax_id;
    if ((!rec.nrc || rec.nrc === '-') && row.nrc && row.nrc !== '-') rec.nrc = row.nrc;
    if (!rec.phone && row.phone) rec.phone = row.phone;
    if (!rec.email && row.email) rec.email = row.email;
    if (row.branch_name) rec.branches_set.add(row.branch_name);
}

/**
 * Aggregates advance deposits and closeout consumptions per customer with filtering and summary totals.
 */
function aggregateAnticiposBalances(advancesRows = [], consumptionsRows = [], options = {}) {
    const { search = '', statusFilter = 'all' } = options;
    const customerMap = new Map();

    for (const adv of advancesRows) {
        const customerId = Number(adv.customer_id);
        if (!customerId) continue;

        let rec = customerMap.get(customerId);
        if (!rec) {
            rec = createCustomerAdvanceRecord(adv);
            customerMap.set(customerId, rec);
        }
        mergeCustomerMetadata(rec, adv);

        rec.advances_count += Number(adv.advances_count ?? 1);
        rec.total_advanced = round2(rec.total_advanced + Number(adv.total_amount ?? adv.monto ?? 0));
        const advDate = sanitizeYmdDate(adv.last_date ?? adv.date ?? adv.fecha);
        if (advDate && (!rec.last_advance_date || advDate > rec.last_advance_date)) {
            rec.last_advance_date = advDate;
        }
    }

    for (const cons of consumptionsRows) {
        const customerId = Number(cons.customer_id);
        if (!customerId) continue;

        let rec = customerMap.get(customerId);
        if (!rec) {
            rec = createCustomerAdvanceRecord(cons);
            customerMap.set(customerId, rec);
        }
        mergeCustomerMetadata(rec, cons);

        rec.consumptions_count += Number(cons.consumptions_count ?? 1);
        rec.total_consumed = round2(rec.total_consumed + Number(cons.total_amount ?? cons.monto ?? 0));
        const consDate = sanitizeYmdDate(cons.last_date ?? cons.date ?? cons.fecha_turno);
        if (consDate && (!rec.last_consumption_date || consDate > rec.last_consumption_date)) {
            rec.last_consumption_date = consDate;
        }
    }

    const normalizedSearch = String(search || '').trim().toLowerCase();
    const customers = [];

    for (const rec of customerMap.values()) {
        const availableBalance = round2(rec.total_advanced - rec.total_consumed);
        let status = 'AGOTADO';
        if (availableBalance > 0.001) {
            status = 'DISPONIBLE';
        } else if (availableBalance < -0.001) {
            status = 'SOBREGIRADO';
        }

        const consumptionPct =
            rec.total_advanced > 0
                ? round2(Math.min(999.9, (rec.total_consumed / rec.total_advanced) * 100))
                : rec.total_consumed > 0
                  ? 100
                  : 0;

        let lastActivityDate = rec.last_advance_date;
        if (rec.last_consumption_date && (!lastActivityDate || rec.last_consumption_date > lastActivityDate)) {
            lastActivityDate = rec.last_consumption_date;
        }

        const row = {
            customer_id: rec.customer_id,
            customer_name: rec.customer_name,
            trade_name: rec.trade_name,
            tax_id: rec.tax_id,
            nrc: rec.nrc,
            phone: rec.phone,
            email: rec.email,
            branches: Array.from(rec.branches_set),
            advances_count: rec.advances_count,
            consumptions_count: rec.consumptions_count,
            total_advanced: rec.total_advanced,
            total_consumed: rec.total_consumed,
            available_balance: availableBalance,
            consumption_pct: consumptionPct,
            last_advance_date: rec.last_advance_date,
            last_consumption_date: rec.last_consumption_date,
            last_activity_date: lastActivityDate,
            status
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

        if (statusFilter === 'available' && status !== 'DISPONIBLE') continue;
        if (statusFilter === 'exhausted' && status !== 'AGOTADO') continue;
        if (statusFilter === 'overdrawn' && status !== 'SOBREGIRADO') continue;

        customers.push(row);
    }

    customers.sort((a, b) => {
        if (b.available_balance !== a.available_balance) return b.available_balance - a.available_balance;
        if (b.total_advanced !== a.total_advanced) return b.total_advanced - a.total_advanced;
        return a.customer_name.localeCompare(b.customer_name, 'es');
    });

    const summary = customers.reduce(
        (acc, row) => {
            acc.total_advanced = round2(acc.total_advanced + row.total_advanced);
            acc.total_consumed = round2(acc.total_consumed + row.total_consumed);
            acc.total_available = round2(acc.total_available + row.available_balance);
            acc.total_customers += 1;
            acc.total_advances_count += row.advances_count;
            acc.total_consumptions_count += row.consumptions_count;
            if (row.status === 'DISPONIBLE') acc.customers_with_balance += 1;
            if (row.status === 'AGOTADO') acc.customers_exhausted += 1;
            if (row.status === 'SOBREGIRADO') acc.customers_overdrawn += 1;
            return acc;
        },
        {
            total_advanced: 0,
            total_consumed: 0,
            total_available: 0,
            total_customers: 0,
            customers_with_balance: 0,
            customers_exhausted: 0,
            customers_overdrawn: 0,
            total_advances_count: 0,
            total_consumptions_count: 0
        }
    );

    return { customers, summary };
}

/**
 * Builds a chronological advances ledger (deposits +dispatches -) with running available balance.
 */
function buildAnticiposLedger(rawMovements = [], { startDate = null, endDate = null } = {}) {
    const cleanStart = sanitizeYmdDate(startDate);
    const cleanEnd = sanitizeYmdDate(endDate);

    const sorted = [...rawMovements].sort((a, b) => {
        const dA = String(a.date || '');
        const dB = String(b.date || '');
        if (dA !== dB) return dA.localeCompare(dB);
        const typeOrderA = a.movement_type === 'ANTICIPO' ? 0 : 1;
        const typeOrderB = b.movement_type === 'ANTICIPO' ? 0 : 1;
        if (typeOrderA !== typeOrderB) return typeOrderA - typeOrderB;
        return Number(a.sort_key || 0) - Number(b.sort_key || 0);
    });

    let openingBalance = 0;
    const filtered = [];

    for (const item of sorted) {
        const dateStr = sanitizeYmdDate(item.date) || String(item.date || '').slice(0, 10);
        const deposit = round2(item.deposit);
        const consumption = round2(item.consumption);

        if (cleanStart && dateStr < cleanStart) {
            openingBalance = round2(openingBalance + deposit - consumption);
        } else if (!cleanEnd || dateStr <= cleanEnd) {
            filtered.push({ ...item, date: dateStr, deposit, consumption });
        }
    }

    let runningBalance = openingBalance;
    let totalDeposited = 0;
    let totalConsumed = 0;
    let advancesCount = 0;
    let dispatchesCount = 0;

    const periodRows = filtered.map((item) => {
        runningBalance = round2(runningBalance + item.deposit - item.consumption);
        totalDeposited = round2(totalDeposited + item.deposit);
        totalConsumed = round2(totalConsumed + item.consumption);
        if (item.movement_type === 'ANTICIPO') advancesCount += 1;
        if (item.movement_type === 'DESPACHO') dispatchesCount += 1;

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
                  detail: 'Saldo disponible acumulado previo al período',
                  payment_details: null,
                  quantity: null,
                  vehicle_plate: null,
                  mileage: null,
                  notes: null,
                  deposit: openingBalance > 0 ? openingBalance : 0,
                  consumption: openingBalance < 0 ? Math.abs(openingBalance) : 0,
                  running_balance: openingBalance
              },
              ...periodRows
          ]
        : periodRows;

    return {
        movements,
        summary: {
            opening_balance: openingBalance,
            total_deposited: totalDeposited,
            total_consumed: totalConsumed,
            closing_balance: runningBalance,
            advances_count: advancesCount,
            dispatches_count: dispatchesCount
        }
    };
}

/**
 * Validates selected company and optional branch against Nova SIPE.
 */
async function validateCompanyAndBranch(db, companyId, branchId = null) {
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

    let selectedBranch = null;
    if (numericBranchId) {
        const [branchRows] = await db.query(
            'SELECT id, company_id, nombre FROM branches WHERE id = ? AND company_id = ?',
            [numericBranchId, companyId]
        );
        if (!branchRows.length) {
            const err = new Error('Sucursal no encontrada para la empresa seleccionada');
            err.status = 404;
            throw err;
        }
        selectedBranch = branchRows[0];
    }

    return {
        company: companyRows[0],
        selectedBranch,
        numericBranchId
    };
}

/**
 * Queries Nova SIPE read-only for customer advance balances (deposits - closeout consumptions).
 */
async function getAnticiposBalancesReport(
    db,
    { companyId, branchId = null, cutoffDate = null, search = '', statusFilter = 'all' }
) {
    const effectiveCutoff = sanitizeYmdDate(cutoffDate) || getElSalvadorTodayYMD();
    const { company, selectedBranch, numericBranchId } = await validateCompanyAndBranch(
        db,
        companyId,
        branchId
    );

    const [advancesRows] = await db.query(
        `SELECT
            a.cliente_id AS customer_id,
            COALESCE(NULLIF(c.nombre, ''), NULLIF(a.cliente_nombre, ''), 'Cliente sin nombre') AS customer_name,
            c.nombre_comercial AS trade_name,
            COALESCE(NULLIF(c.nit, ''), NULLIF(c.numero_documento, ''), '-') AS tax_id,
            COALESCE(NULLIF(c.nrc, ''), '-') AS nrc,
            c.telefono AS phone,
            c.correo AS email,
            b.nombre AS branch_name,
            COUNT(*) AS advances_count,
            ROUND(SUM(a.monto), 2) AS total_amount,
            DATE_FORMAT(MAX(DATE(a.fecha)), '%Y-%m-%d') AS last_date
         FROM gas_station_advances a
         LEFT JOIN customers c ON a.cliente_id = c.id
         LEFT JOIN branches b ON a.branch_id = b.id
         WHERE a.company_id = ?
           AND a.cliente_id IS NOT NULL
           AND DATE(a.fecha) <= ?
           ${numericBranchId ? 'AND (a.branch_id = ? OR a.branch_id IS NULL)' : ''}
         GROUP BY
            a.cliente_id,
            COALESCE(NULLIF(c.nombre, ''), NULLIF(a.cliente_nombre, ''), 'Cliente sin nombre'),
            c.nombre_comercial,
            COALESCE(NULLIF(c.nit, ''), NULLIF(c.numero_documento, ''), '-'),
            COALESCE(NULLIF(c.nrc, ''), '-'),
            c.telefono,
            c.correo,
            b.nombre`,
        [companyId, effectiveCutoff, ...(numericBranchId ? [numericBranchId] : [])]
    );

    const [consumptionsRows] = await db.query(
        `SELECT
            ad.cliente_id AS customer_id,
            COALESCE(NULLIF(c.nombre, ''), NULLIF(ad.cliente_nombre, ''), 'Cliente sin nombre') AS customer_name,
            c.nombre_comercial AS trade_name,
            COALESCE(NULLIF(c.nit, ''), NULLIF(c.numero_documento, ''), '-') AS tax_id,
            COALESCE(NULLIF(c.nrc, ''), '-') AS nrc,
            c.telefono AS phone,
            c.correo AS email,
            b.nombre AS branch_name,
            COUNT(*) AS consumptions_count,
            ROUND(SUM(ad.monto), 2) AS total_amount,
            DATE_FORMAT(MAX(DATE(gsc.fecha_turno)), '%Y-%m-%d') AS last_date
         FROM gas_station_closeout_anticipos_despachados ad
         JOIN gas_station_closeouts gsc ON ad.closeout_id = gsc.id
         LEFT JOIN customers c ON ad.cliente_id = c.id
         LEFT JOIN branches b ON gsc.branch_id = b.id
         WHERE gsc.company_id = ?
           AND ad.cliente_id IS NOT NULL
           AND DATE(gsc.fecha_turno) <= ?
           ${numericBranchId ? 'AND gsc.branch_id = ?' : ''}
         GROUP BY
            ad.cliente_id,
            COALESCE(NULLIF(c.nombre, ''), NULLIF(ad.cliente_nombre, ''), 'Cliente sin nombre'),
            c.nombre_comercial,
            COALESCE(NULLIF(c.nit, ''), NULLIF(c.numero_documento, ''), '-'),
            COALESCE(NULLIF(c.nrc, ''), '-'),
            c.telefono,
            c.correo,
            b.nombre`,
        [companyId, effectiveCutoff, ...(numericBranchId ? [numericBranchId] : [])]
    );

    const { customers, summary } = aggregateAnticiposBalances(advancesRows, consumptionsRows, {
        search,
        statusFilter
    });

    return {
        company,
        branch: selectedBranch,
        cutoff_date: effectiveCutoff,
        summary,
        customers
    };
}

/**
 * Queries Nova SIPE read-only for chronological advance deposits and fuel dispatches of one customer.
 */
async function getAnticiposCustomerMovements(
    db,
    { companyId, branchId = null, customerId, startDate = null, endDate = null }
) {
    const { company, selectedBranch, numericBranchId } = await validateCompanyAndBranch(
        db,
        companyId,
        branchId
    );

    const [customerRows] = await db.query(
        `SELECT
            id,
            company_id,
            nombre,
            nombre_comercial,
            COALESCE(NULLIF(nit, ''), NULLIF(numero_documento, ''), '-') AS tax_id,
            COALESCE(NULLIF(nrc, ''), '-') AS nrc,
            telefono,
            correo
         FROM customers
         WHERE id = ? AND company_id = ?`,
        [customerId, companyId]
    );

    if (!customerRows.length) {
        const err = new Error('Cliente no encontrado en Nova SIPE para esta empresa');
        err.status = 404;
        throw err;
    }

    const [advances] = await db.query(
        `SELECT
            a.id,
            DATE_FORMAT(a.fecha, '%Y-%m-%d') AS date,
            COALESCE(NULLIF(a.numero, ''), CONCAT('ANT-', a.id)) AS document_number,
            COALESCE(b.nombre, 'General') AS branch_name,
            ROUND(a.monto, 2) AS deposit,
            ROUND(a.monto_disponible, 2) AS row_available,
            NULLIF(TRIM(a.notas), '') AS notes,
            a.efectivo,
            a.tarjeta,
            a.tarjeta_referencia,
            a.cheque,
            a.cheque_referencia,
            a.transferencia,
            a.transferencia_referencia
         FROM gas_station_advances a
         LEFT JOIN branches b ON a.branch_id = b.id
         WHERE a.company_id = ?
           AND a.cliente_id = ?
           ${numericBranchId ? 'AND (a.branch_id = ? OR a.branch_id IS NULL)' : ''}`,
        [companyId, customerId, ...(numericBranchId ? [numericBranchId] : [])]
    );

    const [consumptions] = await db.query(
        `SELECT
            ad.id,
            DATE_FORMAT(gsc.fecha_turno, '%Y-%m-%d') AS date,
            COALESCE(NULLIF(ad.documento, ''), CONCAT('DESP-', ad.id)) AS document_number,
            COALESCE(NULLIF(ad.tipo_documento, ''), 'DESPACHO') AS doc_type,
            b.nombre AS branch_name,
            COALESCE(NULLIF(ad.producto_descripcion, ''), 'CONSUMO ANTICIPO') AS product_description,
            ad.cantidad AS quantity,
            ad.precio AS unit_price,
            NULLIF(ad.placa, '') AS vehicle_plate,
            NULLIF(ad.kilometraje, '') AS mileage,
            COALESCE(gsc.numero_turno, gsc.id) AS shift_number,
            ROUND(ad.monto, 2) AS consumption
         FROM gas_station_closeout_anticipos_despachados ad
         JOIN gas_station_closeouts gsc ON ad.closeout_id = gsc.id
         LEFT JOIN branches b ON gsc.branch_id = b.id
         WHERE gsc.company_id = ?
           AND ad.cliente_id = ?
           ${numericBranchId ? 'AND gsc.branch_id = ?' : ''}`,
        [companyId, customerId, ...(numericBranchId ? [numericBranchId] : [])]
    );

    const rawMovements = [
        ...advances.map((a) => {
            const paymentDetails = formatAdvancePaymentDetails(a);
            return {
                id: `adv-${a.id}`,
                movement_type: 'ANTICIPO',
                source: 'gas_station_advances',
                date: a.date,
                sort_key: Number(a.id),
                doc_type: 'ANTICIPO',
                document_number: a.document_number,
                branch_name: a.branch_name,
                detail: a.notes || paymentDetails,
                payment_details: paymentDetails,
                quantity: null,
                vehicle_plate: null,
                mileage: null,
                notes: a.notes,
                row_available: round2(a.row_available),
                deposit: round2(a.deposit),
                consumption: 0
            };
        }),
        ...consumptions.map((c) => ({
            id: `cons-${c.id}`,
            movement_type: 'DESPACHO',
            source: 'gas_station_closeout_anticipos_despachados',
            date: c.date,
            sort_key: Number(c.id),
            doc_type: c.doc_type,
            document_number: c.document_number,
            branch_name: c.branch_name,
            detail: c.product_description,
            payment_details: null,
            quantity: c.quantity !== null && c.quantity !== undefined ? Number(c.quantity) : null,
            unit_price: c.unit_price !== null && c.unit_price !== undefined ? Number(c.unit_price) : null,
            vehicle_plate: c.vehicle_plate,
            mileage: c.mileage,
            notes: c.shift_number ? `Turno #${c.shift_number}` : null,
            deposit: 0,
            consumption: round2(c.consumption)
        }))
    ];

    const ledger = buildAnticiposLedger(rawMovements, { startDate, endDate });

    return {
        company,
        branch: selectedBranch,
        customer: customerRows[0],
        summary: ledger.summary,
        movements: ledger.movements
    };
}

module.exports = {
    formatAdvancePaymentDetails,
    aggregateAnticiposBalances,
    buildAnticiposLedger,
    getAnticiposCatalogs: getCxcCatalogs,
    getAnticiposBalancesReport,
    getAnticiposCustomerMovements
};

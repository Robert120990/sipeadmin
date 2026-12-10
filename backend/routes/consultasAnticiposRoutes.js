const express = require('express');
const dbModule = require('../db');
const { authenticateToken, requirePermission } = require('../middleware/auth');
const { sendSafeError } = require('../utils/errorHandler');
const { getElSalvadorTodayYMD } = require('../utils/dateSv');
const { anticiposViewPerms } = require('../services/consultasCatalog');
const { sanitizeYmdDate } = require('../services/cxcNovaService');
const {
    getAnticiposCatalogs,
    getAnticiposBalancesReport,
    getAnticiposCustomerMovements
} = require('../services/anticiposNovaService');

const router = express.Router();

const getAccountingDb = (...args) => dbModule.getAccountingDb(...args);
const withRetry = (...args) => dbModule.withRetry(...args);

/**
 * Parses a positive integer ID safely or returns null.
 */
function parsePositiveInt(val) {
    const num = Number(val);
    return Number.isInteger(num) && num > 0 ? num : null;
}

/**
 * Ensures the Nova SIPE (accounting) DB pool is configured and reachable.
 */
async function requireAccountingPool() {
    const accountingDb = await getAccountingDb();
    if (!accountingDb || typeof accountingDb.query !== 'function') {
        const err = new Error('Base de datos de Nova SIPE (Contabilidad) no configurada o inaccesible');
        err.status = 503;
        throw err;
    }
    return accountingDb;
}

router.get(
    '/catalogos',
    authenticateToken,
    requirePermission(anticiposViewPerms),
    async (req, res) => {
        try {
            const accountingDb = await requireAccountingPool();
            const catalogs = await withRetry(() => getAnticiposCatalogs(accountingDb));
            res.json({
                ...catalogs,
                default_cutoff_date: getElSalvadorTodayYMD()
            });
        } catch (error) {
            if (error.status) {
                return res.status(error.status).json({ message: error.message });
            }
            sendSafeError(res, error, 'Error al cargar catálogos de empresas y sucursales desde Nova SIPE');
        }
    }
);

router.get(
    '/saldos',
    authenticateToken,
    requirePermission(anticiposViewPerms),
    async (req, res) => {
        try {
            const companyId = parsePositiveInt(req.query.company_id);
            if (!companyId) {
                return res.status(400).json({ message: 'Debe seleccionar una empresa válida' });
            }

            const rawBranchId = req.query.branch_id;
            let branchId = null;
            if (rawBranchId !== undefined && rawBranchId !== null && rawBranchId !== '' && rawBranchId !== 'all') {
                branchId = parsePositiveInt(rawBranchId);
                if (!branchId) {
                    return res.status(400).json({ message: 'Identificador de sucursal inválido' });
                }
            }

            const rawCutoff = req.query.fecha_corte;
            let cutoffDate = getElSalvadorTodayYMD();
            if (rawCutoff && String(rawCutoff).trim() !== '') {
                cutoffDate = sanitizeYmdDate(rawCutoff);
                if (!cutoffDate) {
                    return res.status(400).json({ message: 'Formato de fecha de corte inválido (use YYYY-MM-DD)' });
                }
            }

            const search = String(req.query.search || '').trim();
            const statusFilter = String(req.query.estado || 'all').trim();

            const accountingDb = await requireAccountingPool();
            const report = await withRetry(() =>
                getAnticiposBalancesReport(accountingDb, {
                    companyId,
                    branchId,
                    cutoffDate,
                    search,
                    statusFilter
                })
            );
            res.json(report);
        } catch (error) {
            if (error.status) {
                return res.status(error.status).json({ message: error.message });
            }
            sendSafeError(res, error, 'Error al consultar estado de anticipos en Nova SIPE');
        }
    }
);

router.get(
    '/cliente/:customerId/movimientos',
    authenticateToken,
    requirePermission(anticiposViewPerms),
    async (req, res) => {
        try {
            const customerId = parsePositiveInt(req.params.customerId);
            const companyId = parsePositiveInt(req.query.company_id);
            if (!customerId || !companyId) {
                return res.status(400).json({ message: 'Cliente y empresa son obligatorios' });
            }

            const rawBranchId = req.query.branch_id;
            let branchId = null;
            if (rawBranchId !== undefined && rawBranchId !== null && rawBranchId !== '' && rawBranchId !== 'all') {
                branchId = parsePositiveInt(rawBranchId);
                if (!branchId) {
                    return res.status(400).json({ message: 'Identificador de sucursal inválido' });
                }
            }

            let startDate = null;
            if (req.query.desde && String(req.query.desde).trim() !== '') {
                startDate = sanitizeYmdDate(req.query.desde);
                if (!startDate) {
                    return res.status(400).json({ message: 'Fecha inicial inválida (use YYYY-MM-DD)' });
                }
            }

            let endDate = null;
            if (req.query.hasta && String(req.query.hasta).trim() !== '') {
                endDate = sanitizeYmdDate(req.query.hasta);
                if (!endDate) {
                    return res.status(400).json({ message: 'Fecha final inválida (use YYYY-MM-DD)' });
                }
            }

            const accountingDb = await requireAccountingPool();
            const ledger = await withRetry(() =>
                getAnticiposCustomerMovements(accountingDb, {
                    companyId,
                    branchId,
                    customerId,
                    startDate,
                    endDate
                })
            );
            res.json(ledger);
        } catch (error) {
            if (error.status) {
                return res.status(error.status).json({ message: error.message });
            }
            sendSafeError(res, error, 'Error al obtener historial de anticipos y consumos del cliente');
        }
    }
);

module.exports = router;

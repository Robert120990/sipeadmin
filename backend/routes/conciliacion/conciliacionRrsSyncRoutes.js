const express = require('express');
const router = express.Router();
const { authenticateToken, requirePermission } = require('../../middleware/auth');
const { sendSafeError } = require('../../utils/errorHandler');
const { syncMissingRrsMovements } = require('../../services/rrsMovementsSyncService');
const { conciliacionManagePerms } = require('./conciliacionShared');

// Incrementally sync missing bank movements from external RRS (dry-run preview or execution)
router.post('/sincronizar-rrs', authenticateToken, requirePermission(conciliacionManagePerms), async (req, res) => {
    try {
        const {
            cuenta_id,
            scope = 'account',
            desde,
            hasta,
            dry_run = true
        } = req.body || {};

        const result = await syncMissingRrsMovements({
            cuentaId: cuenta_id,
            scope,
            desde,
            hasta,
            dryRun: Boolean(dry_run),
            io: req.io,
            user: req.user,
            ipAddress: req.ip
        });

        res.json(result);
    } catch (error) {
        if (error && (error.status === 400 || error.status === 404 || error.status === 503)) {
            return res.status(error.status).json({ error: error.message });
        }
        return sendSafeError(res, error, 'Error al sincronizar movimientos bancarios desde RRS');
    }
});

module.exports = router;

const express = require('express');
const router = express.Router();
const { getDb } = require('../db');
const { authenticateToken, requirePermission } = require('../middleware/auth');
const { validateRequest } = require('../middleware/validate');
const { sendSafeError } = require('../utils/errorHandler');
const { emitBankUpdate } = require('../services/bancosIntegrityService');
const {
    buildPrePartidasPreview,
    contabilizarPrePartida,
    listHistorialPrePartidas
} = require('../services/cierreContableService');

const cierreViewPerms = [
    'view_bancos',
    'view_conciliacion_bancaria',
    'manage_conciliacion',
    'manage_conciliacion_bancaria',
    'manage_movimientos',
    'manage_movimientos_bancarios',
    '/dashboard/bancos/conciliacion',
    '/dashboard/bancos/movimientos',
    '/dashboard/bancos/cierre-contable'
];

const cierreManagePerms = [
    'manage_conciliacion',
    'manage_conciliacion_bancaria',
    'manage_movimientos',
    'manage_movimientos_bancarios',
    '/dashboard/bancos/conciliacion',
    '/dashboard/bancos/movimientos',
    '/dashboard/bancos/cierre-contable'
];

function stripEmptyQueryParams(req, _res, next) {
    if (req.query && typeof req.query === 'object') {
        for (const [k, v] of Object.entries(req.query)) {
            if (v === '') {
                delete req.query[k];
            }
        }
    }
    next();
}

const prepartidasQuerySchema = validateRequest({
    query: {
        cuenta_bancaria_id: { type: 'integer', required: true, min: 1 },
        fecha_desde: { type: 'date', required: true },
        fecha_hasta: { type: 'date', required: true }
    }
});

const contabilizarBodySchema = validateRequest({
    body: {
        cuenta_bancaria_id: { type: 'integer', required: true, min: 1 },
        fecha_desde: { type: 'date', required: true },
        fecha_hasta: { type: 'date', required: true },
        num_partida: { type: 'string', required: false, nullable: true, trim: true, maxLength: 50 },
        asignaciones_cod_cta: { type: 'object', required: false, nullable: true }
    }
});

const historialQuerySchema = validateRequest({
    query: {
        cuenta_bancaria_id: { type: 'integer', required: false, nullable: true, min: 1 },
        limit: { type: 'integer', required: false, nullable: true, min: 1, max: 200 }
    }
});

function handleServiceOrUnexpectedError(res, err, defaultMessage) {
    if (err && Number.isInteger(err.statusCode) && err.statusCode >= 400 && err.statusCode < 500) {
        return res.status(err.statusCode).json({
            message: err.message,
            ...(err.details ? { details: err.details } : {})
        });
    }
    return sendSafeError(res, err, defaultMessage);
}

/**
 * GET /prepartidas
 * Genera la vista previa balanceada Debe/Haber de movimientos conciliados sin contabilizar.
 */
router.get(
    '/prepartidas',
    authenticateToken,
    requirePermission(cierreViewPerms),
    stripEmptyQueryParams,
    prepartidasQuerySchema,
    async (req, res) => {
        try {
            const db = getDb();
            const preview = await buildPrePartidasPreview(db, {
                cuenta_bancaria_id: req.query.cuenta_bancaria_id,
                fecha_desde: req.query.fecha_desde,
                fecha_hasta: req.query.fecha_hasta
            });
            return res.json(preview);
        } catch (err) {
            return handleServiceOrUnexpectedError(res, err, 'Error al generar vista previa de pre-partidas');
        }
    }
);

/**
 * POST /contabilizar
 * Contabiliza transaccionalmente un lote de pre-partida validando cuadre y cuentas contables.
 */
router.post(
    '/contabilizar',
    authenticateToken,
    requirePermission(cierreManagePerms),
    contabilizarBodySchema,
    async (req, res) => {
        try {
            const db = getDb();
            const ipAddress = req.ip || req.headers?.['x-forwarded-for'] || null;
            const result = await contabilizarPrePartida(db, {
                cuenta_bancaria_id: req.body.cuenta_bancaria_id,
                fecha_desde: req.body.fecha_desde,
                fecha_hasta: req.body.fecha_hasta,
                num_partida: req.body.num_partida || null,
                asignaciones_cod_cta: req.body.asignaciones_cod_cta || null,
                user: req.user || null,
                ipAddress
            });

            const io = req.app?.get?.('io');
            if (io) {
                emitBankUpdate(io, 'bancos:prepartida_contabilizada', {
                    cuenta_bancaria_id: result.prepartida.cuenta_bancaria_id,
                    num_partida: result.prepartida.num_partida,
                    total_movimientos: result.prepartida.total_movimientos
                });
            }

            return res.status(201).json(result);
        } catch (err) {
            return handleServiceOrUnexpectedError(res, err, 'Error al contabilizar pre-partida');
        }
    }
);

/**
 * GET /historial
 * Lista el historial de pre-partidas contabilizadas.
 */
router.get(
    '/historial',
    authenticateToken,
    requirePermission(cierreViewPerms),
    stripEmptyQueryParams,
    historialQuerySchema,
    async (req, res) => {
        try {
            const db = getDb();
            const historial = await listHistorialPrePartidas(db, {
                cuenta_bancaria_id: req.query.cuenta_bancaria_id || null,
                limit: req.query.limit || 50
            });
            return res.json({ items: historial, total: historial.length });
        } catch (err) {
            return handleServiceOrUnexpectedError(res, err, 'Error al consultar historial de pre-partidas');
        }
    }
);

module.exports = router;
module.exports.cierreViewPerms = cierreViewPerms;
module.exports.cierreManagePerms = cierreManagePerms;

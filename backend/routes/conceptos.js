const express = require('express');
const router = express.Router();
const { getDb, withTransaction } = require('../db');
const { authenticateToken, requirePermission } = require('../middleware/auth');
const { validateRequest } = require('../middleware/validate');
const { sendSafeError } = require('../utils/errorHandler');
const { recordBankAudit } = require('../services/bancosIntegrityService');
const {
    suggestConcepts,
    getNextCodigo,
    listConceptos,
    createConcepto,
    updateConcepto,
    deactivateConcepto,
    registerConceptoUse
} = require('../services/conceptosPredictivosService');

const conceptosViewPerms = [
    'view_bancos',
    'manage_conciliacion',
    'manage_conciliacion_bancaria',
    'view_conciliacion_bancaria',
    'manage_bancos',
    'manage_cuentas',
    'manage_movimientos_bancarios',
    'manage_movimientos',
    'manage_cheques',
    'manage_cheques_contado',
    '/dashboard/bancos/cuentas',
    '/dashboard/bancos/movimientos',
    '/dashboard/bancos/transferencias',
    '/dashboard/bancos/conciliacion',
    '/dashboard/bancos/cheques',
    '/dashboard/bancos/cheques-contado',
    '/dashboard/bancos/conceptos'
];

const conceptosManagePerms = [
    'manage_conciliacion',
    'manage_conciliacion_bancaria',
    'manage_bancos',
    'manage_cuentas',
    'manage_movimientos_bancarios',
    'manage_movimientos',
    'manage_cheques',
    '/dashboard/bancos/cuentas',
    '/dashboard/bancos/movimientos',
    '/dashboard/bancos/conciliacion',
    '/dashboard/bancos/cheques',
    '/dashboard/bancos/conceptos'
];

const conceptosUsePerms = [
    ...conceptosManagePerms,
    'manage_cheques_contado',
    '/dashboard/bancos/transferencias',
    '/dashboard/bancos/cheques-contado'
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

const listQuerySchema = validateRequest({
    query: {
        q: { type: 'string', trim: true, maxLength: 255 },
        empresa_id: { type: 'integer', min: 1 },
        banco_codigo: { type: 'string', trim: true, maxLength: 40 },
        tipo_movimiento: { type: 'string', trim: true, maxLength: 20 },
        activo: { type: 'string', trim: true, maxLength: 10 },
        limit: { type: 'integer', min: 1, max: 1000 },
        offset: { type: 'integer', min: 0 }
    }
});

const suggestQuerySchema = validateRequest({
    query: {
        q: { type: 'string', trim: true, maxLength: 255 },
        cuenta_bancaria_id: { type: 'integer', min: 1 },
        empresa_id: { type: 'integer', min: 1 },
        banco_codigo: { type: 'string', trim: true, maxLength: 40 },
        signo: { type: 'string', trim: true, maxLength: 20 },
        monto: { type: 'number' },
        concepto_banco: { type: 'string', trim: true, maxLength: 500 },
        limit: { type: 'integer', min: 1, max: 50 }
    }
});

const createConceptoSchema = validateRequest({
    body: {
        codigo: { type: 'string', trim: true, maxLength: 20, nullable: true },
        descripcion: { type: 'string', trim: true, required: true, minLength: 1, maxLength: 255 },
        empresa_id: { type: 'integer', min: 1, nullable: true },
        banco_codigo: { type: 'string', trim: true, maxLength: 40, nullable: true },
        tipo_movimiento: { type: 'string', trim: true, maxLength: 20 },
        tipo_remesa_id: { type: 'integer', min: 1, nullable: true },
        cod_cta: { type: 'string', trim: true, maxLength: 50, nullable: true },
        palabras_clave: { type: 'string', trim: true, maxLength: 500, nullable: true },
        activo: { type: 'boolean' }
    }
});

const updateConceptoSchema = validateRequest({
    params: {
        id: { type: 'integer', required: true, min: 1 }
    },
    body: {
        codigo: { type: 'string', trim: true, maxLength: 20, nullable: true },
        descripcion: { type: 'string', trim: true, minLength: 1, maxLength: 255 },
        empresa_id: { type: 'integer', min: 1, nullable: true },
        banco_codigo: { type: 'string', trim: true, maxLength: 40, nullable: true },
        tipo_movimiento: { type: 'string', trim: true, maxLength: 20 },
        tipo_remesa_id: { type: 'integer', min: 1, nullable: true },
        cod_cta: { type: 'string', trim: true, maxLength: 50, nullable: true },
        palabras_clave: { type: 'string', trim: true, maxLength: 500, nullable: true },
        activo: { type: 'boolean' }
    }
});

const idParamSchema = validateRequest({
    params: {
        id: { type: 'integer', required: true, min: 1 }
    }
});

const registrarUsoSchema = validateRequest({
    body: {
        id: { type: 'integer', min: 1, nullable: true },
        descripcion: { type: 'string', trim: true, maxLength: 255, nullable: true },
        cod_cta: { type: 'string', trim: true, maxLength: 50, nullable: true },
        tipo_remesa_id: { type: 'integer', min: 1, nullable: true },
        banco_codigo: { type: 'string', trim: true, maxLength: 40, nullable: true },
        empresa_id: { type: 'integer', min: 1, nullable: true },
        tipo_movimiento: { type: 'string', trim: true, maxLength: 20 }
    }
});

/**
 * GET /api/conceptos/sugerir
 * Sugeridor predictivo inteligente de conceptos bancarios.
 */
router.get(
    '/sugerir',
    authenticateToken,
    requirePermission(conceptosViewPerms),
    stripEmptyQueryParams,
    suggestQuerySchema,
    async (req, res) => {
        try {
            const db = getDb();
            const sugerencias = await suggestConcepts(db, req.query || {});
            res.json({
                sugerencias,
                items: sugerencias,
                total: sugerencias.length
            });
        } catch (error) {
            sendSafeError(res, error, 'Error al generar sugerencias de conceptos');
        }
    }
);

/**
 * GET /api/conceptos/siguiente-codigo
 * Obtiene el siguiente código correlativo de 4 dígitos (ej. 0598).
 */
router.get(
    '/siguiente-codigo',
    authenticateToken,
    requirePermission(conceptosViewPerms),
    async (req, res) => {
        try {
            const db = getDb();
            const codigo = await getNextCodigo(db);
            res.json({ codigo });
        } catch (error) {
            sendSafeError(res, error, 'Error al calcular el siguiente código de concepto');
        }
    }
);

/**
 * GET /api/conceptos
 * Lista el catálogo de conceptos con filtros opcionales.
 */
router.get(
    '/',
    authenticateToken,
    requirePermission(conceptosViewPerms),
    stripEmptyQueryParams,
    listQuerySchema,
    async (req, res) => {
        try {
            const db = getDb();
            const result = await listConceptos(db, req.query || {});
            res.json({
                conceptos: result.items,
                items: result.items,
                total: result.total,
                limit: result.limit,
                offset: result.offset
            });
        } catch (error) {
            sendSafeError(res, error, 'Error al listar el catálogo de conceptos');
        }
    }
);

/**
 * POST /api/conceptos
 * Crea un nuevo concepto en el catálogo.
 */
router.post(
    '/',
    authenticateToken,
    requirePermission(conceptosManagePerms),
    createConceptoSchema,
    async (req, res) => {
        try {
            const created = await withTransaction(async (conn) => {
                const record = await createConcepto(conn, req.body || {}, req.user?.id || null);
                await recordBankAudit(conn, {
                    entidad: 'catalogo_conceptos',
                    entidadId: record?.id || record?.codigo || null,
                    accion: 'CREATE_CONCEPTO',
                    user: req.user,
                    ipAddress: req.ip,
                    after: record
                });
                return record;
            });

            res.status(201).json({
                message: 'Concepto creado exitosamente',
                concepto: created
            });
        } catch (error) {
            if (error?.statusCode === 400 || error?.statusCode === 409) {
                return res.status(error.statusCode).json({ message: error.message });
            }
            if (error?.code === 'ER_DUP_ENTRY') {
                return res.status(409).json({ message: 'Ya existe un concepto con ese código o descripción.' });
            }
            sendSafeError(res, error, 'Error al crear el concepto');
        }
    }
);

/**
 * POST /api/conceptos/registrar-uso
 * Incrementa usos_count + ultimo_uso_at o auto-aprende un concepto nuevo.
 */
router.post(
    '/registrar-uso',
    authenticateToken,
    requirePermission(conceptosUsePerms),
    registrarUsoSchema,
    async (req, res) => {
        try {
            const db = getDb();
            const result = await registerConceptoUse(db, {
                ...(req.body || {}),
                userId: req.user?.id || null
            });
            res.status(result.action === 'created' ? 201 : 200).json({
                message: result.action === 'created'
                    ? 'Concepto registrado y agregado al catálogo'
                    : 'Uso de concepto registrado',
                action: result.action,
                concepto: result.concepto
            });
        } catch (error) {
            if (error?.statusCode === 400) {
                return res.status(400).json({ message: error.message });
            }
            sendSafeError(res, error, 'Error al registrar el uso del concepto');
        }
    }
);

/**
 * PUT /api/conceptos/:id
 * Actualiza un concepto existente.
 */
router.put(
    '/:id',
    authenticateToken,
    requirePermission(conceptosManagePerms),
    updateConceptoSchema,
    async (req, res) => {
        try {
            const updated = await withTransaction(async (conn) => {
                const { before, after } = await updateConcepto(conn, req.params.id, req.body || {});
                await recordBankAudit(conn, {
                    entidad: 'catalogo_conceptos',
                    entidadId: after?.id || req.params.id,
                    accion: 'UPDATE_CONCEPTO',
                    user: req.user,
                    ipAddress: req.ip,
                    before,
                    after
                });
                return after;
            });

            res.json({
                message: 'Concepto actualizado exitosamente',
                concepto: updated
            });
        } catch (error) {
            if (error?.statusCode === 400 || error?.statusCode === 404 || error?.statusCode === 409) {
                return res.status(error.statusCode).json({ message: error.message });
            }
            if (error?.code === 'ER_DUP_ENTRY') {
                return res.status(409).json({ message: 'Ya existe otro concepto con ese código o descripción.' });
            }
            sendSafeError(res, error, 'Error al actualizar el concepto');
        }
    }
);

/**
 * DELETE /api/conceptos/:id
 * Desactiva (soft-delete, activo = 0) un concepto del catálogo.
 */
router.delete(
    '/:id',
    authenticateToken,
    requirePermission(conceptosManagePerms),
    idParamSchema,
    async (req, res) => {
        try {
            const deactivated = await withTransaction(async (conn) => {
                const { before, after } = await deactivateConcepto(conn, req.params.id);
                await recordBankAudit(conn, {
                    entidad: 'catalogo_conceptos',
                    entidadId: req.params.id,
                    accion: 'DEACTIVATE_CONCEPTO',
                    user: req.user,
                    ipAddress: req.ip,
                    before,
                    after
                });
                return after;
            });

            res.json({
                message: 'Concepto desactivado exitosamente',
                concepto: deactivated
            });
        } catch (error) {
            if (error?.statusCode === 400 || error?.statusCode === 404) {
                return res.status(error.statusCode).json({ message: error.message });
            }
            sendSafeError(res, error, 'Error al desactivar el concepto');
        }
    }
);

module.exports = router;

const express = require('express');
const router = express.Router();
const { getDb } = require('../db');
const { authenticateToken, requirePermission } = require('../middleware/auth');
const { sendSafeError } = require('../utils/errorHandler');

function safeParseDesignJson(raw) {
    if (raw === null || raw === undefined) return { campos: [] };
    if (typeof raw !== 'string') return raw;
    try {
        return JSON.parse(raw);
    } catch {
        return { campos: [] };
    }
}

function parseBoundedNumber(val, min, max, fallback = undefined) {
    if (val === undefined || val === null || val === '') return fallback;
    const n = Number(val);
    if (!Number.isFinite(n) || n < min || n > max) return null;
    return n;
}

const checkDesignerPerms = [
    'manage_check_designer',
    '/dashboard/bancos/check-designer',
    '/dashboard/bancos/cheques',
    '/dashboard/bancos/impresion-cheques',
    '/dashboard/bancos/reportes/impresion-cheques',
    'manage_cheques'
];

/**
 * @route GET /api/check-designer/formats
 * @desc Listar todos los formatos de cheque, opcionalmente filtrados por banco o estado.
 * @query {banco_id} Opcional. {banco_nombre} Opcional (descripción del banco). {is_active} Opcional ('true' o 'false').
 */
router.get('/formats', authenticateToken, requirePermission(checkDesignerPerms), async (req, res) => {
    const { banco_id, banco_nombre, is_active } = req.query;
    try {
        const db = getDb();
        let query = `
            SELECT cf.id, cf.name, cf.description, cf.banco_id, b.descripcion as banco_nombre,
                   cf.width, cf.height, cf.orientation, cf.margin_top, cf.margin_right,
                   cf.margin_bottom, cf.margin_left, cf.resolution, cf.printer_name,
                   cf.is_active, cf.design_json, cf.created_at, cf.updated_at
            FROM check_format cf
            LEFT JOIN bancos b ON cf.banco_id = b.id
            WHERE 1=1
        `;
        const params = [];

        if (banco_id) {
            query += ' AND cf.banco_id = ?';
            params.push(banco_id);
        }
        if (banco_nombre) {
            query += ' AND b.descripcion = ?';
            params.push(banco_nombre);
        }
        if (is_active !== undefined) {
            query += ' AND cf.is_active = ?';
            params.push(is_active === 'true' || is_active === true);
        }

        query += ' ORDER BY cf.name ASC';
        const [formats] = await db.query(query, params);
        const normalized = (formats || []).map(f => ({
            ...f,
            design_json: safeParseDesignJson(f.design_json)
        }));
        res.json(normalized);
    } catch (error) {
        sendSafeError(res, error, 'Error al cargar formatos de cheque');
    }
});

/**
 * @route POST /api/check-designer/formats
 * @desc Crear un nuevo formato de cheque.
 */
router.post('/formats', authenticateToken, requirePermission(['manage_check_designer', '/dashboard/bancos/check-designer']), async (req, res) => {
    const { name, banco_id, description, width, height, orientation, margin_top, margin_right, margin_bottom, margin_left, resolution, printer_name, design_json } = req.body;
    try {
        const db = getDb();

        // Validaciones básicas
        if (!name) return res.status(400).json({ message: 'El nombre del formato es requerido' });
        if (!design_json) return res.status(400).json({ message: 'El diseño JSON es requerido' });

        const widthNum = parseBoundedNumber(width, 20, 500, 152.4);
        const heightNum = parseBoundedNumber(height, 20, 500, 69.85);
        const mTop = parseBoundedNumber(margin_top, 0, 100, 0);
        const mRight = parseBoundedNumber(margin_right, 0, 100, 0);
        const mBottom = parseBoundedNumber(margin_bottom, 0, 100, 0);
        const mLeft = parseBoundedNumber(margin_left, 0, 100, 0);
        const resNum = parseBoundedNumber(resolution, 36, 1200, 96);
        if ([widthNum, heightNum, mTop, mRight, mBottom, mLeft, resNum].some(v => v === null)) {
            return res.status(400).json({ message: 'Las dimensiones, márgenes o resolución están fuera de los rangos permitidos.' });
        }

        // Validar que el banco_id pertenezca a la empresa si se proporciona
        if (banco_id) {
            const [bancoRows] = await db.query('SELECT id FROM bancos WHERE id = ?', [banco_id]);
            if (bancoRows.length === 0) return res.status(400).json({ message: 'Banco no encontrado' });
        }

        const [result] = await db.query(
            'INSERT INTO check_format (name, banco_id, description, width, height, orientation, margin_top, margin_right, margin_bottom, margin_left, resolution, printer_name, design_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [name, banco_id || null, description, widthNum, heightNum, orientation || 'horizontal', mTop, mRight, mBottom, mLeft, resNum, printer_name || null, JSON.stringify(design_json)]
        );

        req.io?.emit('check_formats_updated', { id: result.insertId });
        res.status(201).json({ message: 'Formato de cheque creado exitosamente', id: result.insertId });
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            res.status(409).json({ message: 'Ya existe un formato con ese nombre' });
        } else {
            sendSafeError(res, error, 'Error al crear formato de cheque');
        }
    }
});

/**
 * @route GET /api/check-designer/formats/:id
 * @desc Obtener un formato de cheque específico por su ID, incluyendo su diseño JSON.
 */
router.get('/formats/:id', authenticateToken, requirePermission(checkDesignerPerms), async (req, res) => {
    const { id } = req.params;
    try {
        const db = getDb();
        const [formats] = await db.query(
            `SELECT cf.id, cf.name, cf.description, cf.banco_id, b.descripcion as banco_nombre,
                    cf.width, cf.height, cf.orientation, cf.margin_top, cf.margin_right,
                    cf.margin_bottom, cf.margin_left, cf.resolution, cf.printer_name,
                    cf.is_active, cf.design_json, cf.created_at, cf.updated_at
             FROM check_format cf
             LEFT JOIN bancos b ON cf.banco_id = b.id
             WHERE cf.id = ?`,
            [id]
        );

        if (formats.length === 0) {
            return res.status(404).json({ message: 'Formato de cheque no encontrado' });
        }

        const format = formats[0];
        // Asegúrate de que design_json se devuelva como un objeto, no como una cadena.
        format.design_json = safeParseDesignJson(format.design_json);

        res.json(format);
    } catch (error) {
        sendSafeError(res, error, 'Error al obtener formato de cheque');
    }
});

/**
 * @route PUT /api/check-designer/formats/:id
 * @desc Actualizar la configuración general de un formato de cheque (no el diseño JSON).
 */
router.put('/formats/:id', authenticateToken, requirePermission(['manage_check_designer', '/dashboard/bancos/check-designer']), async (req, res) => {
    const { id } = req.params;
    const { name, banco_id, description, width, height, orientation, margin_top, margin_right, margin_bottom, margin_left, resolution, printer_name, is_active } = req.body;
    try {
        const db = getDb();

        const [existsRows] = await db.query('SELECT id FROM check_format WHERE id = ?', [id]);
        if (existsRows.length === 0) {
            return res.status(404).json({ message: 'Formato de cheque no encontrado' });
        }

        // Validaciones básicas
        if (name !== undefined) {
            const [existing] = await db.query('SELECT id FROM check_format WHERE name = ? AND id != ?', [name, id]);
            if (existing.length > 0) return res.status(409).json({ message: 'Ya existe un formato con ese nombre' });
        }

        if (banco_id) {
            const [bancoRows] = await db.query('SELECT id FROM bancos WHERE id = ?', [banco_id]);
            if (bancoRows.length === 0) return res.status(400).json({ message: 'Banco no encontrado' });
        }

        const fieldsToUpdate = [];
        const values = [];

        // Dinámicamente construir la consulta solo con los campos proporcionados
        if (name !== undefined) { fieldsToUpdate.push('name = ?'); values.push(name); }
        if (banco_id !== undefined) { fieldsToUpdate.push('banco_id = ?'); values.push(banco_id || null); }
        if (description !== undefined) { fieldsToUpdate.push('description = ?'); values.push(description); }
        if (width !== undefined) {
            const w = parseBoundedNumber(width, 20, 500);
            if (w === null) return res.status(400).json({ message: 'El ancho debe estar entre 20 y 500 mm' });
            fieldsToUpdate.push('width = ?'); values.push(w);
        }
        if (height !== undefined) {
            const h = parseBoundedNumber(height, 20, 500);
            if (h === null) return res.status(400).json({ message: 'El alto debe estar entre 20 y 500 mm' });
            fieldsToUpdate.push('height = ?'); values.push(h);
        }
        if (orientation !== undefined) { fieldsToUpdate.push('orientation = ?'); values.push(orientation); }
        if (margin_top !== undefined) {
            const mt = parseBoundedNumber(margin_top, 0, 100);
            if (mt === null) return res.status(400).json({ message: 'El margen superior debe estar entre 0 y 100 mm' });
            fieldsToUpdate.push('margin_top = ?'); values.push(mt);
        }
        if (margin_right !== undefined) {
            const mr = parseBoundedNumber(margin_right, 0, 100);
            if (mr === null) return res.status(400).json({ message: 'El margen derecho debe estar entre 0 y 100 mm' });
            fieldsToUpdate.push('margin_right = ?'); values.push(mr);
        }
        if (margin_bottom !== undefined) {
            const mb = parseBoundedNumber(margin_bottom, 0, 100);
            if (mb === null) return res.status(400).json({ message: 'El margen inferior debe estar entre 0 y 100 mm' });
            fieldsToUpdate.push('margin_bottom = ?'); values.push(mb);
        }
        if (margin_left !== undefined) {
            const ml = parseBoundedNumber(margin_left, 0, 100);
            if (ml === null) return res.status(400).json({ message: 'El margen izquierdo debe estar entre 0 y 100 mm' });
            fieldsToUpdate.push('margin_left = ?'); values.push(ml);
        }
        if (resolution !== undefined) {
            const rn = parseBoundedNumber(resolution, 36, 1200);
            if (rn === null) return res.status(400).json({ message: 'La resolución debe estar entre 36 y 1200 DPI' });
            fieldsToUpdate.push('resolution = ?'); values.push(rn);
        }
        if (printer_name !== undefined) { fieldsToUpdate.push('printer_name = ?'); values.push(printer_name || null); }
        if (is_active !== undefined) { fieldsToUpdate.push('is_active = ?'); values.push(is_active); }

        if (fieldsToUpdate.length === 0) {
            return res.status(400).json({ message: 'No se proporcionaron campos para actualizar' });
        }

        values.push(id);
        await db.query(`UPDATE check_format SET ${fieldsToUpdate.join(', ')} WHERE id = ?`, values);

        req.io?.emit('check_formats_updated', { id: Number(id) || id });
        res.json({ message: 'Formato de cheque actualizado exitosamente' });
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            res.status(409).json({ message: 'Ya existe un formato con ese nombre' });
        } else {
            sendSafeError(res, error, 'Error al actualizar formato de cheque');
        }
    }
});

/**
 * @route PATCH /api/check-designer/formats/:id/design
 * @desc Actualizar específicamente el diseño JSON de un formato.
 */
router.patch('/formats/:id/design', authenticateToken, requirePermission(['manage_check_designer', '/dashboard/bancos/check-designer']), async (req, res) => {
    const { id } = req.params;
    const { design_json } = req.body;

    if (!design_json) return res.status(400).json({ message: 'El diseño JSON es requerido' });

    try {
        const db = getDb();
        const [existing] = await db.query('SELECT id FROM check_format WHERE id = ?', [id]);
        if (existing.length === 0) {
            return res.status(404).json({ message: 'Formato de cheque no encontrado' });
        }

        await db.query('UPDATE check_format SET design_json = ? WHERE id = ?', [JSON.stringify(design_json), id]);

        req.io?.emit('check_formats_updated', { id: Number(id) || id });
        res.json({ message: 'Diseño del formato actualizado exitosamente' });
    } catch (error) {
        sendSafeError(res, error, 'Error al actualizar el diseño del formato');
    }
});

/**
 * @route DELETE /api/check-designer/formats/:id
 * @desc Desactivar (borrado lógico) un formato de cheque.
 */
router.delete('/formats/:id', authenticateToken, requirePermission(['manage_check_designer', '/dashboard/bancos/check-designer']), async (req, res) => {
    const { id } = req.params;
    try {
        const db = getDb();
        const [existing] = await db.query('SELECT id FROM check_format WHERE id = ?', [id]);
        if (existing.length === 0) {
            return res.status(404).json({ message: 'Formato de cheque no encontrado' });
        }

        await db.query('UPDATE check_format SET is_active = FALSE WHERE id = ?', [id]);
        req.io?.emit('check_formats_updated', { id: Number(id) || id });
        res.json({ message: 'Formato de cheque desactivado exitosamente' });
    } catch (error) {
        sendSafeError(res, error, 'Error al desactivar formato de cheque');
    }
});

// --- Calibración de Impresoras ---

/**
 * @route GET /api/check-designer/calibrations
 * @desc Listar todas las calibraciones de impresoras.
 */
router.get('/calibrations', authenticateToken, requirePermission(checkDesignerPerms), async (req, res) => {
    try {
        const db = getDb();
        const [calibrations] = await db.query('SELECT * FROM printer_calibration ORDER BY printer_name ASC');
        res.json(calibrations);
    } catch (error) {
        sendSafeError(res, error, 'Error al cargar calibraciones');
    }
});

/**
 * @route POST /api/check-designer/calibrations
 * @desc Crear o actualizar una calibración de impresora.
 */
router.post('/calibrations', authenticateToken, requirePermission(['manage_check_designer', '/dashboard/bancos/check-designer']), async (req, res) => {
    const { printer_name, offset_x, offset_y, scale } = req.body;
    try {
        const db = getDb();
        if (!printer_name) return res.status(400).json({ message: 'El nombre de la impresora es requerido' });

        const ox = parseBoundedNumber(offset_x, -100, 100, 0);
        const oy = parseBoundedNumber(offset_y, -100, 100, 0);
        const sc = parseBoundedNumber(scale, 0.5, 2.0, 1.0);
        if (ox === null || oy === null || sc === null) {
            return res.status(400).json({ message: 'Los parámetros de calibración (offset_x/y [-100..100], scale [0.5..2.0]) están fuera de rango.' });
        }

        // Usar UPSERT para crear o actualizar la calibración de una impresora específica
        await db.query(
            'INSERT INTO printer_calibration (printer_name, offset_x, offset_y, scale) VALUES (?, ?, ?, ?) ' +
            'ON DUPLICATE KEY UPDATE offset_x = VALUES(offset_x), offset_y = VALUES(offset_y), scale = VALUES(scale)',
            [printer_name, ox, oy, sc]
        );

        res.status(201).json({ message: 'Calibración guardada exitosamente' });
    } catch (error) {
        sendSafeError(res, error, 'Error al guardar calibración');
    }
});

/**
 * @route GET /api/check-designer/bancos
 * @desc Listar todos los bancos para poblar el selector al crear/editar formatos.
 */
router.get('/bancos', authenticateToken, requirePermission(checkDesignerPerms), async (req, res) => {
    try {
        const db = getDb();
        // Consolidar bancos: un banco existe una vez por empresa (bancos.empresa_id),
        // pero el formato es el mismo sin importar la empresa. Agrupamos por descripción
        // para que cada banco aparezca una sola vez en el selector.
        const [bancos] = await db.query(
            'SELECT MIN(b.id) as id, b.descripcion, COUNT(DISTINCT b.empresa_id) as num_empresas ' +
            'FROM bancos b ' +
            'GROUP BY b.descripcion ' +
            'ORDER BY b.descripcion ASC'
        );
        res.json(bancos);
    } catch (error) {
        sendSafeError(res, error, 'Error al cargar bancos');
    }
});

module.exports = router;

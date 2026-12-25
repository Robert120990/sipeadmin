const express = require('express');
const router = express.Router();
const { generateWithGeminiFallback } = require('../services/telegramGeminiService');
const dbModule = require('../db');
const { getDb, withTransaction } = dbModule;
const { authenticateToken, requirePermission } = require('../middleware/auth');
const { sendSafeError } = require('../utils/errorHandler');
const { getElSalvadorTodayYMD, addDaysYMD, formatDateYMD } = require('../utils/dateSv');
const {
    computeMovementFingerprint,
    isDateInClosedPeriod,
    summarizeChecksAging,
    recordBankAudit,
    emitBankUpdate
} = require('../services/bancosIntegrityService');

let movColChecked = false;
const ensurePrestamosPagosMovCol = async (conn) => {
    if (movColChecked) return;
    try {
        await conn.query('ALTER TABLE prestamos_pagos ADD COLUMN movimiento_bancario_id INT NULL');
    } catch (_e) {
        // Ignorar si ya existe o en entornos mock
    }
    movColChecked = true;
};

const safeRequire = (p) => {
    try {
        return require(p);
    } catch (_) {
        return null;
    }
};

// --- Helper Functions ---
// Las tablas se inicializan centralmente en initDB() al arrancar el servidor
const ensureFinanzasTables = async () => {};

const safeJsonParseArray = (val) => {
    if (Array.isArray(val)) return val;
    if (typeof val !== 'string' || !val.trim()) return [];
    try {
        const parsed = JSON.parse(val);
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
};

const parseStrictDateYmd = (val) => {
    const s = String(val || '').trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(s) && s.length >= 10) {
        const ymd = s.slice(0, 10);
        const [y, m, d] = ymd.split('-').map(Number);
        const dt = new Date(Date.UTC(y, m - 1, d));
        if (dt.getUTCFullYear() === y && dt.getUTCMonth() + 1 === m && dt.getUTCDate() === d) return ymd;
    }
    return null;
};

const normOptType = (val) => (!val || val === 'ninguno') ? 'none' : String(val);

const getLoanFrequencyMultiplier = (freq) => {
    const f = String(freq || 'mensual').toLowerCase();
    if (f === 'quincenal') return 2;
    if (f === 'semanal') return 4.3333;
    return 1;
};

const isValidNonNegRate = (val) => (
    val !== undefined &&
    val !== null &&
    val !== '' &&
    Number.isFinite(Number(val)) &&
    Number(val) >= 0
);

const recalculateLoanPaymentBalances = async (connection, prestamoId, montoOriginal, preserveCancelled = false) => {
    const [orderedPayments] = await connection.query(
        'SELECT id, monto_capital FROM prestamos_pagos WHERE prestamo_id = ? ORDER BY fecha_pago ASC, id ASC FOR UPDATE',
        [prestamoId]
    );
    let saldo = Math.max(0, Number(montoOriginal || 0));
    for (const p of (orderedPayments || [])) {
        saldo = Math.max(0, Math.round((saldo - Number(p.monto_capital || 0)) * 100) / 100);
        await connection.query('UPDATE prestamos_pagos SET saldo_restante = ? WHERE id = ?', [saldo, p.id]);
    }
    if (!preserveCancelled) {
        const nextStatus = saldo <= 0.05 ? 'pagado' : 'activo';
        await connection.query(
            'UPDATE prestamos SET estado = ? WHERE id = ? AND estado != "cancelado"',
            [nextStatus, prestamoId]
        );
    }
    return saldo;
};

const parseNonNegAmount = (val, fallback = 0) => {
    if (val === undefined || val === null || val === '') return fallback;
    const n = Number(val);
    if (!Number.isFinite(n) || n < 0) return null;
    return Math.round(n * 100) / 100;
};

const calculatePMT = (principal, annualRate, termMonths, frequency = 'mensual') => {
    const P = parseFloat(principal);
    const rate = parseFloat(annualRate);
    const nMonths = parseInt(termMonths, 10);
    if (!Number.isFinite(P) || P <= 0 || !Number.isFinite(rate) || rate < 0 || !Number.isFinite(nMonths) || nMonths <= 0) return 0;

    let periodsPerYear = 12;
    let totalPeriods = nMonths;
    if (frequency === 'quincenal') {
        periodsPerYear = 24;
        totalPeriods = Math.round(nMonths * 2);
    } else if (frequency === 'semanal') {
        periodsPerYear = 52;
        totalPeriods = Math.round(nMonths * 4.3333);
    }

    if (rate === 0) {
        return Math.round((P / totalPeriods) * 100) / 100;
    }

    const r = (rate / 100) / periodsPerYear;
    const pmt = (P * r * Math.pow(1 + r, totalPeriods)) / (Math.pow(1 + r, totalPeriods) - 1);
    return Math.round(pmt * 100) / 100;
};

const finanzasCatalogosPerms = [
    'manage_finanzas_prestamos',
    'manage_finanzas_inversiones',
    'manage_finanzas_mantenimiento',
    'manage_finanzas_asesor',
    '/dashboard/finanzas/prestamos',
    '/dashboard/finanzas/calculadora',
    '/dashboard/finanzas/inversiones',
    '/dashboard/finanzas/planes-mantenimiento',
    '/dashboard/finanzas/asesor',
    '/dashboard/finanzas/crecimiento',
    'manage_finanzas_crecimiento',
    '/dashboard/finanzas/resumen'
];

const prestamosViewPerms = [
    'manage_finanzas_prestamos',
    '/dashboard/finanzas/prestamos',
    '/dashboard/finanzas/calculadora',
    '/dashboard/finanzas/resumen'
];

const resumenViewPerms = [
    'manage_finanzas_prestamos',
    'manage_finanzas_inversiones',
    'manage_finanzas_mantenimiento',
    '/dashboard/finanzas/resumen',
    '/dashboard/finanzas/prestamos',
    '/dashboard/finanzas/inversiones',
    '/dashboard/finanzas/planes-mantenimiento',
    '/dashboard/finanzas/asesor'
];

const proyectosViewPerms = [
    'manage_finanzas_inversiones',
    '/dashboard/finanzas/inversiones',
    '/dashboard/finanzas/resumen'
];

const mantenimientoViewPerms = [
    'manage_finanzas_mantenimiento',
    '/dashboard/finanzas/planes-mantenimiento',
    '/dashboard/finanzas/resumen'
];

// --- GET /catalogos ---
router.get('/catalogos', authenticateToken, requirePermission(finanzasCatalogosPerms), async (req, res) => {
    try {
        const db = getDb();
        const [empresas] = await db.query('SELECT id, codigo, nombre FROM empresas ORDER BY nombre ASC');
        const [bancos] = await db.query('SELECT id, empresa_id, codigo, descripcion FROM bancos ORDER BY descripcion ASC');
        const [cuentas] = await db.query(`
            SELECT c.id, c.empresa_id, c.banco_id, c.numero, c.nombre, b.descripcion as banco_nombre
            FROM cuentas_bancarias c
            LEFT JOIN bancos b ON c.banco_id = b.id
            WHERE c.activa = TRUE
            ORDER BY b.descripcion ASC, c.numero ASC
        `);

        res.json({ empresas, bancos, cuentas });
    } catch (error) {
        sendSafeError(res, error, 'Error al obtener catálogos');
    }
});

// --- GET /prestamos ---
router.get('/prestamos', authenticateToken, requirePermission(prestamosViewPerms), async (req, res) => {
    const { empresa_id, estado, search } = req.query;
    try {
        const db = getDb();
        let query = `
            SELECT 
                p.*,
                e.nombre AS empresa_nombre,
                e.codigo AS empresa_codigo,
                b.descripcion AS banco_nombre,
                cb.numero AS cuenta_numero,
                cb.nombre AS cuenta_nombre,
                COALESCE(SUM(pp.monto_capital), 0) AS total_capital_pagado,
                COALESCE(SUM(pp.monto_interes), 0) AS total_interes_pagado,
                COALESCE(SUM(pp.monto_total), 0) AS total_pagado,
                COUNT(pp.id) AS pagos_realizados_count,
                MAX(pp.fecha_pago) AS ultimo_pago_fecha,
                (p.monto_original - COALESCE(SUM(pp.monto_capital), 0)) AS saldo_actual
            FROM prestamos p
            LEFT JOIN empresas e ON p.empresa_id = e.id
            LEFT JOIN bancos b ON p.banco_id = b.id
            LEFT JOIN cuentas_bancarias cb ON p.cuenta_bancaria_id = cb.id
            LEFT JOIN prestamos_pagos pp ON p.id = pp.prestamo_id
            WHERE 1=1
        `;

        const params = [];

        if (empresa_id) {
            query += ' AND p.empresa_id = ?';
            params.push(empresa_id);
        }

        if (estado && estado !== 'todos') {
            query += ' AND p.estado = ?';
            params.push(estado);
        }

        if (search) {
            query += ' AND (p.numero_prestamo LIKE ? OR p.descripcion LIKE ? OR b.descripcion LIKE ?)';
            const s = `%${search}%`;
            params.push(s, s, s);
        }

        query += ' GROUP BY p.id ORDER BY p.fecha_inicio DESC, p.id DESC';

        const [rows] = await db.query(query, params);

        // Process rows and determine estimated next due date
        const formatted = rows.map(r => {
            const saldo = Math.max(0, parseFloat(r.saldo_actual) || 0);
            return {
                ...r,
                monto_original: parseFloat(r.monto_original),
                tasa_interes_anual: parseFloat(r.tasa_interes_anual),
                seguro_tipo: r.seguro_tipo || 'ninguno',
                seguro_valor: parseFloat(r.seguro_valor || 0),
                seguro_cuota: parseFloat(r.seguro_cuota || 0),
                ahorro_tipo: r.ahorro_tipo || 'ninguno',
                ahorro_valor: parseFloat(r.ahorro_valor || 0),
                ahorro_cuota: parseFloat(r.ahorro_cuota || 0),
                cuota_total: parseFloat(r.cuota_total || r.cuota_calculada),
                total_capital_pagado: parseFloat(r.total_capital_pagado),
                total_interes_pagado: parseFloat(r.total_interes_pagado),
                total_pagado: parseFloat(r.total_pagado),
                saldo_actual: saldo,
                porcentaje_amortizado: r.monto_original > 0 
                    ? Math.min(100, Math.round(((r.monto_original - saldo) / r.monto_original) * 10000) / 100) 
                    : 0
            };
        });

        res.json(formatted);
    } catch (error) {
        sendSafeError(res, error, 'Error al listar préstamos');
    }
});

// --- GET /prestamos/:id ---
router.get('/prestamos/:id', authenticateToken, requirePermission(prestamosViewPerms), async (req, res) => {
    const { id } = req.params;
    try {
        const db = getDb();
        const [rows] = await db.query(`
            SELECT 
                p.*,
                e.nombre AS empresa_nombre,
                e.codigo AS empresa_codigo,
                b.descripcion AS banco_nombre,
                cb.numero AS cuenta_numero,
                cb.nombre AS cuenta_nombre
            FROM prestamos p
            LEFT JOIN empresas e ON p.empresa_id = e.id
            LEFT JOIN bancos b ON p.banco_id = b.id
            LEFT JOIN cuentas_bancarias cb ON p.cuenta_bancaria_id = cb.id
            WHERE p.id = ?
        `, [id]);

        if (rows.length === 0) {
            return res.status(404).json({ message: 'Préstamo no encontrado' });
        }

        const prestamo = rows[0];

        // Fetch payments
        const [pagos] = await db.query(`
            SELECT 
                pp.*,
                cb.numero AS cuenta_origen_numero,
                cb.nombre AS cuenta_origen_nombre,
                u.nombre AS usuario_registro
            FROM prestamos_pagos pp
            LEFT JOIN cuentas_bancarias cb ON pp.cuenta_origen_id = cb.id
            LEFT JOIN users u ON pp.created_by = u.id
            WHERE pp.prestamo_id = ?
            ORDER BY pp.fecha_pago ASC, pp.id ASC
        `, [id]);

        // Aggregate numbers
        const totalCapitalPagado = pagos.reduce((acc, p) => acc + parseFloat(p.monto_capital || 0), 0);
        const totalInteresPagado = pagos.reduce((acc, p) => acc + parseFloat(p.monto_interes || 0), 0);
        const totalPagado = pagos.reduce((acc, p) => acc + parseFloat(p.monto_total || 0), 0);
        const saldoActual = Math.max(0, parseFloat(prestamo.monto_original) - totalCapitalPagado);

        res.json({
            ...prestamo,
            monto_original: parseFloat(prestamo.monto_original),
            tasa_interes_anual: parseFloat(prestamo.tasa_interes_anual),
            cuota_calculada: parseFloat(prestamo.cuota_calculada),
            seguro_tipo: prestamo.seguro_tipo || 'ninguno',
            seguro_valor: parseFloat(prestamo.seguro_valor || 0),
            seguro_cuota: parseFloat(prestamo.seguro_cuota || 0),
            ahorro_tipo: prestamo.ahorro_tipo || 'ninguno',
            ahorro_valor: parseFloat(prestamo.ahorro_valor || 0),
            ahorro_cuota: parseFloat(prestamo.ahorro_cuota || 0),
            cuota_total: parseFloat(prestamo.cuota_total || prestamo.cuota_calculada),
            total_capital_pagado: totalCapitalPagado,
            total_interes_pagado: totalInteresPagado,
            total_pagado: totalPagado,
            saldo_actual: saldoActual,
            porcentaje_amortizado: prestamo.monto_original > 0 
                ? Math.min(100, Math.round(((prestamo.monto_original - saldoActual) / prestamo.monto_original) * 10000) / 100) 
                : 0,
            pagos: pagos.map(p => ({
                ...p,
                monto_total: parseFloat(p.monto_total),
                monto_capital: parseFloat(p.monto_capital),
                monto_interes: parseFloat(p.monto_interes),
                monto_seguro: parseFloat(p.monto_seguro || 0),
                monto_ahorro: parseFloat(p.monto_ahorro || 0),
                monto_otros: parseFloat(p.monto_otros || 0),
                saldo_restante: parseFloat(p.saldo_restante)
            }))
        });
    } catch (error) {
        sendSafeError(res, error, 'Error al obtener detalle del préstamo');
    }
});

// --- POST /prestamos ---
router.post('/prestamos', authenticateToken, requirePermission(['manage_finanzas_prestamos', '/dashboard/finanzas/prestamos']), async (req, res) => {
    const {
        empresa_id,
        banco_id,
        cuenta_bancaria_id,
        numero_prestamo,
        descripcion,
        monto_original,
        tasa_interes_anual,
        plazo_meses,
        frecuencia_pago = 'mensual',
        fecha_inicio,
        fecha_primer_pago,
        cuota_calculada,
        seguro_tipo = 'ninguno',
        seguro_valor = 0,
        seguro_cuota = 0,
        ahorro_tipo = 'ninguno',
        ahorro_valor = 0,
        ahorro_cuota = 0,
        cuota_total = 0,
        comision_tipo = 'none',
        comision_valor = 0,
        comision_monto = 0,
        monto_neto_desembolsado = 0,
        dias_gracia = 0,
        notas
    } = req.body;

    const cleanInicio = parseStrictDateYmd(fecha_inicio);
    const cleanPrimerPago = parseStrictDateYmd(fecha_primer_pago);
    const montoNum = Number(monto_original);
    const plazoNum = parseInt(plazo_meses, 10);

    if (!empresa_id || !numero_prestamo || !descripcion || !Number.isFinite(montoNum) || montoNum <= 0 || !isValidNonNegRate(tasa_interes_anual) || !Number.isInteger(plazoNum) || plazoNum <= 0 || !cleanInicio || !cleanPrimerPago) {
        return res.status(400).json({ message: 'Todos los campos obligatorios deben ser completados con valores válidos' });
    }

    try {
        const db = getDb();
        const segTipoNorm = normOptType(seguro_tipo);
        const ahorrTipoNorm = normOptType(ahorro_tipo);
        const comTipoNorm = normOptType(comision_tipo);
        const cuota = parseFloat(cuota_calculada) || calculatePMT(montoNum, tasa_interes_anual, plazoNum, frecuencia_pago);
        const segCuota = parseFloat(seguro_cuota) || 0;
        const ahorrCuota = parseFloat(ahorro_cuota) || 0;
        const totalCuota = parseFloat(cuota_total) || Math.round((cuota + segCuota + ahorrCuota) * 100) / 100;
        const P = montoNum;
        const comVal = parseFloat(comision_valor || 0);
        let comMonto = parseFloat(comision_monto || 0);
        if (comMonto === 0 && comTipoNorm === 'percent' && comVal > 0) {
            comMonto = Math.round((P * (comVal / 100)) * 100) / 100;
        } else if (comMonto === 0 && comTipoNorm === 'fixed' && comVal > 0) {
            comMonto = Math.round(comVal * 100) / 100;
        }
        const neto = parseFloat(monto_neto_desembolsado) || Math.max(0, P - comMonto);

        const [result] = await db.query(`
            INSERT INTO prestamos (
                empresa_id, banco_id, cuenta_bancaria_id, numero_prestamo, descripcion,
                monto_original, tasa_interes_anual, plazo_meses, frecuencia_pago,
                fecha_inicio, fecha_primer_pago, cuota_calculada,
                seguro_tipo, seguro_valor, seguro_cuota,
                ahorro_tipo, ahorro_valor, ahorro_cuota, cuota_total,
                comision_tipo, comision_valor, comision_monto, monto_neto_desembolsado,
                dias_gracia, estado, notas, created_by
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'activo', ?, ?)
        `, [
            empresa_id,
            banco_id || null,
            cuenta_bancaria_id || null,
            numero_prestamo.trim().toUpperCase(),
            descripcion.trim().toUpperCase(),
            P,
            parseFloat(tasa_interes_anual),
            plazoNum,
            frecuencia_pago,
            cleanInicio,
            cleanPrimerPago,
            cuota,
            segTipoNorm,
            parseFloat(seguro_valor || 0),
            segCuota,
            ahorrTipoNorm,
            parseFloat(ahorro_valor || 0),
            ahorrCuota,
            totalCuota,
            comTipoNorm,
            comVal,
            comMonto,
            neto,
            parseInt(dias_gracia || 0, 10),
            notas || null,
            req.user?.id || null
        ]);

        res.status(201).json({ message: 'Préstamo registrado exitosamente', id: result.insertId, cuota_calculada: cuota, cuota_total: totalCuota });
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(400).json({ message: `El número de préstamo "${numero_prestamo}" ya se encuentra registrado` });
        }
        sendSafeError(res, error, 'Error al registrar préstamo');
    }
});

// --- PUT /prestamos/:id ---
router.put('/prestamos/:id', authenticateToken, requirePermission(['manage_finanzas_prestamos', '/dashboard/finanzas/prestamos']), async (req, res) => {
    const { id } = req.params;
    const {
        empresa_id,
        banco_id,
        cuenta_bancaria_id,
        numero_prestamo,
        descripcion,
        monto_original,
        tasa_interes_anual,
        plazo_meses,
        frecuencia_pago,
        fecha_inicio,
        fecha_primer_pago,
        cuota_calculada,
        seguro_tipo,
        seguro_valor,
        seguro_cuota,
        ahorro_tipo,
        ahorro_valor,
        ahorro_cuota,
        cuota_total,
        comision_tipo,
        comision_valor,
        comision_monto,
        monto_neto_desembolsado,
        dias_gracia,
        estado,
        notas
    } = req.body;

    const loanId = parseInt(id, 10);
    const cleanInicio = parseStrictDateYmd(fecha_inicio);
    const cleanPrimerPago = parseStrictDateYmd(fecha_primer_pago);
    const montoNum = Number(monto_original);
    const plazoNum = parseInt(plazo_meses, 10);

    if (!Number.isInteger(loanId) || loanId <= 0 || !empresa_id || !numero_prestamo || !descripcion || !Number.isFinite(montoNum) || montoNum <= 0 || !isValidNonNegRate(tasa_interes_anual) || !Number.isInteger(plazoNum) || plazoNum <= 0 || !cleanInicio || !cleanPrimerPago) {
        return res.status(400).json({ message: 'Datos inválidos o campos obligatorios incompletos para actualizar el préstamo' });
    }

    try {
        const db = getDb();
        const [[existing]] = await db.query('SELECT id, estado FROM prestamos WHERE id = ?', [loanId]);
        if (!existing) {
            return res.status(404).json({ message: 'Préstamo no encontrado' });
        }

        const segTipoNorm = normOptType(seguro_tipo);
        const ahorrTipoNorm = normOptType(ahorro_tipo);
        const comTipoNorm = normOptType(comision_tipo);
        const cuota = parseFloat(cuota_calculada) || calculatePMT(montoNum, tasa_interes_anual, plazoNum, frecuencia_pago);
        const segCuota = parseFloat(seguro_cuota) || 0;
        const ahorrCuota = parseFloat(ahorro_cuota) || 0;
        const totalCuota = parseFloat(cuota_total) || Math.round((cuota + segCuota + ahorrCuota) * 100) / 100;
        const P = montoNum;
        const comVal = parseFloat(comision_valor || 0);
        let comMonto = parseFloat(comision_monto || 0);
        if (comMonto === 0 && comTipoNorm === 'percent' && comVal > 0) {
            comMonto = Math.round((P * (comVal / 100)) * 100) / 100;
        } else if (comMonto === 0 && comTipoNorm === 'fixed' && comVal > 0) {
            comMonto = Math.round(comVal * 100) / 100;
        }
        const neto = parseFloat(monto_neto_desembolsado) || Math.max(0, P - comMonto);
        const nextEstado = estado || existing.estado || 'activo';

        await db.query(`
            UPDATE prestamos SET
                empresa_id = ?,
                banco_id = ?,
                cuenta_bancaria_id = ?,
                numero_prestamo = ?,
                descripcion = ?,
                monto_original = ?,
                tasa_interes_anual = ?,
                plazo_meses = ?,
                frecuencia_pago = ?,
                fecha_inicio = ?,
                fecha_primer_pago = ?,
                cuota_calculada = ?,
                seguro_tipo = ?,
                seguro_valor = ?,
                seguro_cuota = ?,
                ahorro_tipo = ?,
                ahorro_valor = ?,
                ahorro_cuota = ?,
                cuota_total = ?,
                comision_tipo = ?,
                comision_valor = ?,
                comision_monto = ?,
                monto_neto_desembolsado = ?,
                dias_gracia = ?,
                estado = ?,
                notas = ?
            WHERE id = ?
        `, [
            empresa_id,
            banco_id || null,
            cuenta_bancaria_id || null,
            numero_prestamo.trim().toUpperCase(),
            descripcion.trim().toUpperCase(),
            P,
            parseFloat(tasa_interes_anual),
            plazoNum,
            frecuencia_pago || 'mensual',
            cleanInicio,
            cleanPrimerPago,
            cuota,
            segTipoNorm,
            parseFloat(seguro_valor || 0),
            segCuota,
            ahorrTipoNorm,
            parseFloat(ahorro_valor || 0),
            ahorrCuota,
            totalCuota,
            comTipoNorm,
            comVal,
            comMonto,
            neto,
            parseInt(dias_gracia || 0, 10),
            nextEstado,
            notas || null,
            loanId
        ]);

        res.json({ message: 'Préstamo actualizado exitosamente' });
    } catch (error) {
        sendSafeError(res, error, 'Error al actualizar préstamo');
    }
});

// --- DELETE /prestamos/:id ---
router.delete('/prestamos/:id', authenticateToken, requirePermission(['manage_finanzas_prestamos', '/dashboard/finanzas/prestamos']), async (req, res) => {
    const id = parseInt(req.params.id, 10);
    if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ message: 'ID de préstamo inválido' });
    }
    try {
        const txResult = await withTransaction(async (conn) => {
            const [[existing]] = await conn.query('SELECT id FROM prestamos WHERE id = ? FOR UPDATE', [id]);
            if (!existing) {
                return { status: 404, message: 'Préstamo no encontrado' };
            }
            const [pagos] = await conn.query('SELECT id FROM prestamos_pagos WHERE prestamo_id = ? FOR UPDATE', [id]);
            if (pagos.length > 0) {
                await conn.query('UPDATE prestamos SET estado = "cancelado" WHERE id = ?', [id]);
                return { status: 200, message: 'Préstamo marcado como cancelado debido a pagos registrados' };
            }

            await conn.query('DELETE FROM prestamos WHERE id = ?', [id]);
            return { status: 200, message: 'Préstamo eliminado exitosamente' };
        });
        res.status(txResult.status).json({ message: txResult.message });
    } catch (error) {
        sendSafeError(res, error, 'Error al eliminar préstamo');
    }
});

// --- POST /prestamos/:id/pagos ---
router.post('/prestamos/:id/pagos', authenticateToken, requirePermission(['manage_finanzas_pagos', '/dashboard/finanzas/prestamos']), async (req, res) => {
    const { id } = req.params;
    const {
        numero_cuota,
        fecha_pago,
        tipo_pago = 'cuota_regular',
        monto_total,
        monto_capital,
        monto_interes = 0,
        monto_seguro = 0,
        monto_ahorro = 0,
        monto_otros = 0,
        numero_comprobante,
        cuenta_origen_id,
        registrar_en_bancos = false,
        notas
    } = req.body;

    const cleanFechaPago = parseStrictDateYmd(fecha_pago);
    const totalNum = parseNonNegAmount(monto_total, null);
    const capitalNum = parseNonNegAmount(monto_capital, null);
    const interesNum = parseNonNegAmount(monto_interes, 0);
    const seguroNum = parseNonNegAmount(monto_seguro, 0);
    const ahorroNum = parseNonNegAmount(monto_ahorro, 0);
    const otrosNum = parseNonNegAmount(monto_otros, 0);

    if (
        !cleanFechaPago ||
        totalNum === null || totalNum <= 0 ||
        capitalNum === null ||
        interesNum === null || seguroNum === null || ahorroNum === null || otrosNum === null
    ) {
        return res.status(400).json({ message: 'Debe ingresar fecha YYYY-MM-DD válida y montos positivos o no negativos válidos para pago y capital' });
    }

    const sumaDesglose = Math.round((capitalNum + interesNum + seguroNum + ahorroNum + otrosNum) * 100) / 100;
    if (Math.abs(sumaDesglose - totalNum) > 0.05) {
        return res.status(400).json({ message: `El total pagado ($${totalNum.toFixed(2)}) debe coincidir con la suma de capital, interés, seguro, ahorro y otros ($${sumaDesglose.toFixed(2)})` });
    }

    try {
        const responseData = await withTransaction(async (connection) => {
            const [pRows] = await connection.query('SELECT * FROM prestamos WHERE id = ? FOR UPDATE', [id]);
            if (pRows.length === 0) {
                const err = new Error('Préstamo no encontrado');
                err.status = 404;
                throw err;
            }
            const prestamo = pRows[0];
            if (prestamo.estado === 'pagado' || prestamo.estado === 'cancelado') {
                const err = new Error(`No se pueden registrar pagos sobre un préstamo en estado ${prestamo.estado}`);
                err.status = 400;
                throw err;
            }

            // Get current capital paid so far
            const [sumRows] = await connection.query('SELECT COALESCE(SUM(monto_capital), 0) as pagado FROM prestamos_pagos WHERE prestamo_id = ?', [id]);
            const capitalPagadoAnterior = parseFloat(sumRows[0].pagado || 0);
            const saldoAnterior = Math.max(0, parseFloat(prestamo.monto_original) - capitalPagadoAnterior);
            if (capitalNum > saldoAnterior + 0.05) {
                const err = new Error(`El abono a capital ($${capitalNum.toFixed(2)}) excede el saldo pendiente del préstamo ($${saldoAnterior.toFixed(2)})`);
                err.status = 400;
                throw err;
            }

            let movimientoBancarioId = null;
            const linkBankRequested = ['1', 'true', 'si', 'yes'].includes(String(registrar_en_bancos).trim().toLowerCase()) || registrar_en_bancos === true;
            if (linkBankRequested) {
                const ctaId = parseInt(cuenta_origen_id, 10);
                if (!Number.isInteger(ctaId) || ctaId <= 0) {
                    const err = new Error('Debe seleccionar una cuenta bancaria válida para registrar el cargo automático.');
                    err.status = 400;
                    throw err;
                }
                await ensurePrestamosPagosMovCol(connection);

                const [ctaRows] = await connection.query(
                    'SELECT id, empresa_id, numero FROM cuentas_bancarias WHERE id = ? LIMIT 1',
                    [ctaId]
                );
                if (!ctaRows || ctaRows.length === 0) {
                    const err = new Error('Cuenta bancaria de origen no encontrada.');
                    err.status = 400;
                    throw err;
                }
                const cta = ctaRows[0];

                const lockCheck = await isDateInClosedPeriod(connection, cta.id, [cleanFechaPago]);
                if (lockCheck?.closed) {
                    const err = new Error(`El período de conciliación bancaria hasta ${lockCheck.lockedDate} está cerrado para esta cuenta. No es posible registrar el cargo en ${cleanFechaPago}.`);
                    err.status = 409;
                    throw err;
                }

                const cleanDoc = numero_comprobante ? numero_comprobante.trim().toUpperCase() : `PRE-${prestamo.numero_prestamo || id}`;
                const cleanConcepto = `PAGO PRÉSTAMO ${prestamo.numero_prestamo || id} - ${prestamo.descripcion || ''}`.trim().slice(0, 250);
                const fp = computeMovementFingerprint({
                    cuentaBancariaId: cta.id,
                    fecha: cleanFechaPago,
                    documento: cleanDoc,
                    cargo: totalNum,
                    abono: 0,
                    concepto: cleanConcepto
                });

                const [movRes] = await connection.query(`
                    INSERT INTO movimientos_bancarios
                        (empresa_id, cuenta_bancaria_id, fecha, fecha_aplicado, documento, concepto,
                         monto, cargo, abono, created_by, fingerprint, version)
                    VALUES (?, ?, ?, NULL, ?, ?, ?, ?, 0, ?, ?, 1)
                `, [
                    cta.empresa_id || prestamo.empresa_id || null,
                    cta.id,
                    cleanFechaPago,
                    cleanDoc,
                    cleanConcepto,
                    totalNum,
                    totalNum,
                    req.user?.id || null,
                    fp
                ]);
                movimientoBancarioId = movRes.insertId || null;

                if (movimientoBancarioId) {
                    await recordBankAudit(connection, {
                        cuentaBancariaId: cta.id,
                        entidad: 'movimientos_bancarios',
                        entidadId: movimientoBancarioId,
                        accion: 'CREATE_LOAN_PAYMENT_DEBIT',
                        user: req.user,
                        ipAddress: req.ip,
                        after: { prestamo_id: id, monto_cargo: totalNum, fecha: cleanFechaPago, documento: cleanDoc }
                    });
                }
            }

            const insertSql = movimientoBancarioId
                ? `INSERT INTO prestamos_pagos (
                    prestamo_id, numero_cuota, fecha_pago, tipo_pago,
                    monto_total, monto_capital, monto_interes, monto_seguro, monto_ahorro, monto_otros,
                    saldo_restante, numero_comprobante, cuenta_origen_id,
                    notas, created_by, movimiento_bancario_id
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
                : `INSERT INTO prestamos_pagos (
                    prestamo_id, numero_cuota, fecha_pago, tipo_pago,
                    monto_total, monto_capital, monto_interes, monto_seguro, monto_ahorro, monto_otros,
                    saldo_restante, numero_comprobante, cuenta_origen_id,
                    notas, created_by
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

            const insertParams = [
                id,
                numero_cuota || null,
                cleanFechaPago,
                tipo_pago,
                totalNum,
                capitalNum,
                interesNum,
                seguroNum,
                ahorroNum,
                otrosNum,
                Math.max(0, Math.round((saldoAnterior - capitalNum) * 100) / 100),
                numero_comprobante ? numero_comprobante.trim().toUpperCase() : null,
                cuenta_origen_id || null,
                notas || null,
                req.user?.id || null
            ];
            if (movimientoBancarioId) insertParams.push(movimientoBancarioId);

            const [result] = await connection.query(insertSql, insertParams);

            const nuevoSaldo = await recalculateLoanPaymentBalances(connection, id, parseFloat(prestamo.monto_original));

            return {
                id: result.insertId,
                saldo_restante: nuevoSaldo,
                liquidado: nuevoSaldo <= 0.05,
                movimiento_bancario_id: movimientoBancarioId
            };
        });

        res.status(201).json({
            message: 'Pago registrado exitosamente',
            ...responseData
        });
    } catch (error) {
        if (error.status === 404 || error.status === 400 || error.status === 409) {
            return res.status(error.status).json({ message: error.message });
        }
        sendSafeError(res, error, 'Error al registrar pago');
    }
});

// --- DELETE /pagos/:pagoId ---
router.delete('/pagos/:pagoId', authenticateToken, requirePermission(['manage_finanzas_pagos', '/dashboard/finanzas/prestamos']), async (req, res) => {
    const { pagoId } = req.params;
    try {
        let affectedCuentaId = null;
        await withTransaction(async (connection) => {
            const [pagoRows] = await connection.query('SELECT * FROM prestamos_pagos WHERE id = ? FOR UPDATE', [pagoId]);
            if (pagoRows.length === 0) {
                const err = new Error('Pago no encontrado');
                err.status = 404;
                throw err;
            }
            const pago = pagoRows[0];
            const prestamoId = pago.prestamo_id;

            if (pago.movimiento_bancario_id) {
                const [movRows] = await connection.query(
                    `SELECT id, cuenta_bancaria_id, fecha, fecha_aplicado, es_contabilizado, num_partida, cargo, documento
                     FROM movimientos_bancarios
                     WHERE id = ? AND deleted_at IS NULL
                     FOR UPDATE`,
                    [pago.movimiento_bancario_id]
                );
                if (movRows && movRows.length > 0) {
                    const mov = movRows[0];
                    if (mov.fecha_aplicado) {
                        const err = new Error(`No se puede revertir este pago porque el movimiento bancario (#${mov.id}) ya está conciliado en Bancos. Desconcílielo primero en Bancos > Conciliación Bancaria.`);
                        err.status = 409;
                        throw err;
                    }
                    if (mov.es_contabilizado || (mov.num_partida && String(mov.num_partida).trim() !== '')) {
                        const err = new Error(`No se puede revertir este pago porque el movimiento bancario (#${mov.id}) ya fue contabilizado.`);
                        err.status = 409;
                        throw err;
                    }
                    const movDateYmd = formatDateYMD(mov.fecha) || formatDateYMD(pago.fecha_pago);
                    const lockCheck = await isDateInClosedPeriod(connection, mov.cuenta_bancaria_id, [movDateYmd]);
                    if (lockCheck?.closed) {
                        const err = new Error(`El movimiento bancario vinculado (${movDateYmd}) pertenece a un período cerrado hasta ${lockCheck.lockedDate}. Solicite reapertura en Bancos antes de anular.`);
                        err.status = 409;
                        throw err;
                    }
                    await connection.query(
                        'UPDATE movimientos_bancarios SET deleted_at = NOW(), updated_by = ? WHERE id = ? AND deleted_at IS NULL',
                        [req.user?.id || null, mov.id]
                    );
                    affectedCuentaId = mov.cuenta_bancaria_id;
                    await recordBankAudit(connection, {
                        cuentaBancariaId: mov.cuenta_bancaria_id,
                        entidad: 'movimientos_bancarios',
                        entidadId: mov.id,
                        accion: 'DELETE_LOAN_PAYMENT_DEBIT',
                        user: req.user,
                        ipAddress: req.ip,
                        before: mov
                    });
                }
            }

            await connection.query('DELETE FROM prestamos_pagos WHERE id = ?', [pagoId]);

            const [pRows] = await connection.query('SELECT monto_original FROM prestamos WHERE id = ? FOR UPDATE', [prestamoId]);
            if (pRows.length > 0) {
                await recalculateLoanPaymentBalances(connection, prestamoId, parseFloat(pRows[0].monto_original));
            }
        });

        if (affectedCuentaId && req.io) {
            emitBankUpdate(req.io, 'movimientos_updated', { cuenta_bancaria_id: affectedCuentaId, source: 'finanzas_prestamos' });
            emitBankUpdate(req.io, 'conciliacion_updated', { cuenta_bancaria_id: affectedCuentaId, source: 'finanzas_prestamos' });
        }

        res.json({ message: 'Pago revertido exitosamente' });
    } catch (error) {
        if (error.status === 404 || error.status === 409) {
            return res.status(error.status).json({ message: error.message });
        }
        sendSafeError(res, error, 'Error al revertir pago');
    }
});

// --- GET /resumen ---
router.get('/resumen', authenticateToken, requirePermission(resumenViewPerms), async (req, res) => {
    try {
        const db = getDb();

        // 1. Overall stats
        const [statsRows] = await db.query(`
            SELECT 
                COUNT(*) AS total_prestamos,
                SUM(CASE WHEN estado = 'activo' THEN 1 ELSE 0 END) AS prestamos_activos,
                SUM(CASE WHEN estado = 'pagado' THEN 1 ELSE 0 END) AS prestamos_pagados,
                COALESCE(SUM(monto_original), 0) AS total_monto_contratado,
                COALESCE(SUM(CASE WHEN estado = 'activo' THEN
                    COALESCE(NULLIF(cuota_total, 0), cuota_calculada, 0) *
                    CASE frecuencia_pago WHEN 'quincenal' THEN 2 WHEN 'semanal' THEN 4.3333 ELSE 1 END
                ELSE 0 END), 0) AS cuota_mensual_total
            FROM prestamos
            WHERE estado != 'cancelado'
        `);

        // 2. Payments aggregate
        const [paymentsRows] = await db.query(`
            SELECT 
                COALESCE(SUM(pp.monto_capital), 0) AS total_capital_amortizado,
                COALESCE(SUM(pp.monto_interes), 0) AS total_interes_pagado
            FROM prestamos_pagos pp
            INNER JOIN prestamos p ON pp.prestamo_id = p.id
            WHERE p.estado != 'cancelado'
        `);

        const totalContratado = parseFloat(statsRows[0].total_monto_contratado || 0);
        const totalAmortizado = parseFloat(paymentsRows[0].total_capital_amortizado || 0);
        const totalInteres = parseFloat(paymentsRows[0].total_interes_pagado || 0);

        const [saldoRows] = await db.query(`
            SELECT COALESCE(SUM(GREATEST(0, p.monto_original - COALESCE(pp.capital_pagado, 0))), 0) AS saldo_total_activos
            FROM prestamos p
            LEFT JOIN (
                SELECT prestamo_id, COALESCE(SUM(monto_capital), 0) AS capital_pagado
                FROM prestamos_pagos
                GROUP BY prestamo_id
            ) pp ON p.id = pp.prestamo_id
            WHERE p.estado = 'activo'
        `);
        const saldoTotal = Math.round(parseFloat(saldoRows?.[0]?.saldo_total_activos || 0) * 100) / 100;

        // 3. Debt by Company (pre-agregar pagos por préstamo para evitar multiplicación cartesiana)
        const [byCompany] = await db.query(`
            SELECT 
                e.id,
                e.nombre AS empresa_nombre,
                e.codigo AS empresa_codigo,
                COUNT(p.id) AS cantidad_prestamos,
                COALESCE(SUM(p.monto_original), 0) AS monto_original,
                COALESCE(SUM(COALESCE(pp.capital_pagado, 0)), 0) AS capital_pagado,
                GREATEST(0, COALESCE(SUM(p.monto_original), 0) - COALESCE(SUM(COALESCE(pp.capital_pagado, 0)), 0)) AS saldo_deudor
            FROM prestamos p
            INNER JOIN empresas e ON p.empresa_id = e.id
            LEFT JOIN (
                SELECT prestamo_id, COALESCE(SUM(monto_capital), 0) AS capital_pagado
                FROM prestamos_pagos
                GROUP BY prestamo_id
            ) pp ON p.id = pp.prestamo_id
            WHERE p.estado = 'activo'
            GROUP BY e.id, e.nombre, e.codigo
            ORDER BY saldo_deudor DESC
        `);

        // 4. Debt by Bank (pre-agregar pagos por préstamo para evitar multiplicación cartesiana)
        const [byBank] = await db.query(`
            SELECT 
                COALESCE(b.id, 0) as banco_id,
                COALESCE(b.descripcion, 'SIN BANCO / OTROS') AS banco_nombre,
                COUNT(p.id) AS cantidad_prestamos,
                COALESCE(SUM(p.monto_original), 0) AS monto_original,
                GREATEST(0, COALESCE(SUM(p.monto_original), 0) - COALESCE(SUM(COALESCE(pp.capital_pagado, 0)), 0)) AS saldo_deudor
            FROM prestamos p
            LEFT JOIN bancos b ON p.banco_id = b.id
            LEFT JOIN (
                SELECT prestamo_id, COALESCE(SUM(monto_capital), 0) AS capital_pagado
                FROM prestamos_pagos
                GROUP BY prestamo_id
            ) pp ON p.id = pp.prestamo_id
            WHERE p.estado = 'activo'
            GROUP BY b.id, b.descripcion
            ORDER BY saldo_deudor DESC
        `);

        // 5. Active loans list with current balance, effective installment and frequency
        const [activeLoans] = await db.query(`
            SELECT 
                p.id,
                p.numero_prestamo,
                p.descripcion,
                p.cuota_calculada,
                p.cuota_total,
                p.frecuencia_pago,
                p.fecha_primer_pago,
                p.monto_original,
                e.nombre AS empresa_nombre,
                b.descripcion AS banco_nombre,
                GREATEST(0, p.monto_original - COALESCE(SUM(pp.monto_capital), 0)) AS saldo_actual,
                MAX(pp.fecha_pago) AS ultimo_pago
            FROM prestamos p
            LEFT JOIN empresas e ON p.empresa_id = e.id
            LEFT JOIN bancos b ON p.banco_id = b.id
            LEFT JOIN prestamos_pagos pp ON p.id = pp.prestamo_id
            WHERE p.estado = 'activo'
            GROUP BY p.id
            ORDER BY COALESCE(NULLIF(p.cuota_total, 0), p.cuota_calculada, 0) DESC
        `);

        // 6. Bloque Tesorería 360° (Bancos nativos, cheques >180d, conciliación y vencimientos 30d)
        const todaySv = getElSalvadorTodayYMD();
        const horizon30Str = addDaysYMD(todaySv, 30);
        const tesoreria = {
            liquidez_bancos_usd: 0,
            saldo_chequera_usd: 0,
            cheques_en_transito_usd: 0,
            cuentas_sobregiro_count: 0,
            cheques_vencidos_180d_count: 0,
            cheques_vencidos_180d_usd: 0,
            conciliacion_periodos_cerrados: 0,
            reaperturas_pendientes: 0
        };
        const proximosVencimientos = [];

        try {
            const tDataMod = safeRequire('../services/telegramDataService');
            if (tDataMod?.getSaldosBancosData) {
                const bData = await tDataMod.getSaldosBancosData();
                if (bData) {
                    const ctas = Array.isArray(bData.cuentas) ? bData.cuentas : [];
                    tesoreria.liquidez_bancos_usd = Math.round(Number(bData.total || 0) * 100) / 100;
                    tesoreria.saldo_chequera_usd = Math.round(Number(bData.total_saldo_chequera ?? bData.total ?? 0) * 100) / 100;
                    tesoreria.cheques_en_transito_usd = Math.round(Number(bData.total_cheques_en_transito || 0) * 100) / 100;
                    tesoreria.cuentas_sobregiro_count = ctas.filter(c => Number(c.saldo || 0) < 0).length;
                }
            }
        } catch { /* fallback 0 */ }

        try {
            const [pendingChq] = await db.query(`
                SELECT id, fecha, valor, cheque_anulado, fue_noemitido, es_reservado, deleted_at
                FROM cheques
                WHERE deleted_at IS NULL
                  AND cheque_anulado = FALSE
                  AND fue_noemitido = FALSE
                  AND es_reservado = FALSE
                  AND fecha_aplicado IS NULL
            `);
            if (Array.isArray(pendingChq) && pendingChq.length > 0) {
                const aging = summarizeChecksAging(pendingChq, todaySv);
                tesoreria.cheques_vencidos_180d_count = Number(aging.caducos_count || 0);
                tesoreria.cheques_vencidos_180d_usd = Math.round(Number(aging.caducos_monto || 0) * 100) / 100;
            }
        } catch { /* tabla opcional en mock */ }

        try {
            const [[pCerr]] = await db.query("SELECT COUNT(*) AS c FROM conciliacion_periodos WHERE estado = 'CERRADO'");
            tesoreria.conciliacion_periodos_cerrados = Number(pCerr?.c || 0);
        } catch { /* tabla opcional */ }
        try {
            const [[reapPend]] = await db.query("SELECT COUNT(*) AS c FROM conciliacion_reaperturas_solicitudes WHERE estado = 'PENDIENTE'");
            tesoreria.reaperturas_pendientes = Number(reapPend?.c || 0);
        } catch { /* tabla opcional */ }

        const svYearMonth = todaySv.slice(0, 7);
        const [svY, svM] = svYearMonth.split('-').map(Number);
        const nextMonthY = svM === 12 ? svY + 1 : svY;
        const nextMonthM = svM === 12 ? 1 : svM + 1;
        const formatYmDay = (y, m, d) => {
            const maxD = new Date(Date.UTC(y, m, 0)).getUTCDate();
            return `${y}-${String(m).padStart(2, '0')}-${String(Math.min(maxD, Math.max(1, d))).padStart(2, '0')}`;
        };

        (activeLoans || []).forEach(l => {
            const cuotaEf = parseFloat(l.cuota_total || 0) > 0 ? parseFloat(l.cuota_total) : parseFloat(l.cuota_calculada || 0);
            if (cuotaEf <= 0) return;
            const primerYmd = formatDateYMD(l.fecha_primer_pago);
            const diaPago = primerYmd ? Number(primerYmd.slice(8, 10)) : 15;
            let candDate = formatYmDay(svY, svM, diaPago);
            if (candDate < todaySv) candDate = formatYmDay(nextMonthY, nextMonthM, diaPago);
            if (candDate <= horizon30Str) {
                proximosVencimientos.push({
                    origen: 'Préstamo',
                    descripcion: `${l.numero_prestamo} - ${l.descripcion}`,
                    empresa: l.empresa_nombre || 'SIPE',
                    fecha: candDate,
                    monto: Math.round(cuotaEf * 100) / 100,
                    vencido: candDate < todaySv
                });
            }
        });

        try {
            const [mRows] = await db.query(`
                SELECT m.nombre_activo, m.fecha_programada, m.costo_estimado, e.nombre AS empresa_nombre
                FROM finanzas_planes_mantenimiento m
                LEFT JOIN empresas e ON m.empresa_id = e.id
                WHERE m.estado IN ('programado', 'pendiente', 'en_proceso')
                  AND m.fecha_programada <= ?
                ORDER BY m.fecha_programada ASC
                LIMIT 20
            `, [horizon30Str]);
            (mRows || []).forEach(mr => {
                const costo = Number(mr.costo_estimado || 0);
                if (costo <= 0) return;
                const fYmd = formatDateYMD(mr.fecha_programada) || todaySv;
                proximosVencimientos.push({
                    origen: 'Mantenimiento',
                    descripcion: mr.nombre_activo || 'Mantenimiento',
                    empresa: mr.empresa_nombre || 'Corporativo',
                    fecha: fYmd,
                    monto: Math.round(costo * 100) / 100,
                    vencido: fYmd < todaySv
                });
            });
        } catch { /* tabla opcional */ }

        try {
            const externalDb = typeof dbModule.getExternalDb === 'function'
                ? await Promise.resolve(dbModule.getExternalDb()).catch(() => null)
                : null;
            if (externalDb && typeof externalDb.query === 'function') {
                const [cpRows] = await externalDb.query(`
                    SELECT a.id AS vencimiento_id, a.vencimiento AS fecha_vence,
                           b.descripcion, b.monto, COALESCE(c.descripcion, '') AS ubicacion
                    FROM web_rc_recordatorios_vencimientos a
                    INNER JOIN web_rc_recordatorios b ON a.id_recordatorio = b.id
                    LEFT JOIN web_rc_ubicaciones c ON b.id_ubicacion = c.id
                    WHERE b.activo = 1 AND a.estado = 'P' AND a.vencimiento <= ?
                    LIMIT 30
                `, [horizon30Str]);
                if (Array.isArray(cpRows) && cpRows.length > 0) {
                    const venIds = cpRows.map(r => Number(r.vencimiento_id)).filter(Boolean);
                    const abMap = new Map();
                    const metaMap = new Map();
                    if (venIds.length > 0) {
                        const ph = venIds.map(() => '?').join(',');
                        try {
                            const [abRows] = await db.query(
                                `SELECT vencimiento_id, COALESCE(SUM(monto), 0) AS pagado, MAX(tipo_operacion) AS tipo_op
                                 FROM recordatorios_pagos_abonos WHERE vencimiento_id IN (${ph}) GROUP BY vencimiento_id`,
                                venIds
                            );
                            (abRows || []).forEach(r => abMap.set(Number(r.vencimiento_id), { pagado: Number(r.pagado || 0), tipo_op: r.tipo_op }));
                        } catch { /* ignore */ }
                        try {
                            const [mRows] = await db.query(
                                `SELECT vencimiento_id, tipo_operacion FROM recordatorios_vencimientos_meta WHERE vencimiento_id IN (${ph})`,
                                venIds
                            );
                            (mRows || []).forEach(r => metaMap.set(Number(r.vencimiento_id), r.tipo_op || r.tipo_operacion));
                        } catch { /* ignore */ }
                    }
                    for (const row of cpRows) {
                        const vid = Number(row.vencimiento_id);
                        const ab = abMap.get(vid);
                        const tipoOp = metaMap.get(vid) || ab?.tipo_op || 'CXP';
                        if (String(tipoOp).toUpperCase() === 'CXC') continue;
                        const rem = Math.max(0, Number(row.monto || 0) - (ab ? ab.pagado : 0));
                        if (rem <= 0) continue;
                        const fYmd = formatDateYMD(row.fecha_vence) || todaySv;
                        proximosVencimientos.push({
                            origen: 'Control de Pagos',
                            descripcion: row.descripcion || 'Obligación fija',
                            empresa: row.ubicacion || 'Corporativo',
                            fecha: fYmd,
                            monto: Math.round(rem * 100) / 100,
                            vencido: fYmd < todaySv
                        });
                    }
                }
            }
        } catch { /* externalDb opcional */ }

        proximosVencimientos.sort((a, b) => {
            if (Boolean(a.vencido) !== Boolean(b.vencido)) return a.vencido ? -1 : 1;
            return String(a.fecha).localeCompare(String(b.fecha)) || (b.monto - a.monto);
        });

        res.json({
            kpi: {
                total_prestamos: statsRows[0].total_prestamos,
                prestamos_activos: statsRows[0].prestamos_activos,
                prestamos_pagados: statsRows[0].prestamos_pagados,
                total_monto_contratado: totalContratado,
                total_capital_amortizado: totalAmortizado,
                total_interes_pagado: totalInteres,
                saldo_total_pendiente: saldoTotal,
                cuota_mensual_total: parseFloat(statsRows[0].cuota_mensual_total || 0)
            },
            por_empresa: byCompany.map(c => ({
                ...c,
                monto_original: parseFloat(c.monto_original),
                capital_pagado: parseFloat(c.capital_pagado),
                saldo_deudor: Math.max(0, parseFloat(c.saldo_deudor))
            })),
            por_banco: byBank.map(b => ({
                ...b,
                monto_original: parseFloat(b.monto_original),
                saldo_deudor: Math.max(0, parseFloat(b.saldo_deudor))
            })),
            prestamos_activos: activeLoans.map(l => {
                const cuotaEfectiva = parseFloat(l.cuota_total || 0) > 0 ? parseFloat(l.cuota_total) : parseFloat(l.cuota_calculada || 0);
                const cuotaMensualEquiv = Math.round(cuotaEfectiva * getLoanFrequencyMultiplier(l.frecuencia_pago) * 100) / 100;
                return {
                    ...l,
                    cuota_calculada: parseFloat(l.cuota_calculada || 0),
                    cuota_total: parseFloat(l.cuota_total || 0),
                    cuota_efectiva: cuotaEfectiva,
                    cuota_mensual_equivalente: cuotaMensualEquiv,
                    saldo_actual: Math.max(0, parseFloat(l.saldo_actual || 0))
                };
            }),
            tesoreria,
            proximos_vencimientos: proximosVencimientos.slice(0, 35)
        });
    } catch (error) {
        sendSafeError(res, error, 'Error al obtener resumen de finanzas');
    }
});

// ==========================================
// --- PROYECTOS DE INVERSIÓN Y RENTABILIDAD ---
// ==========================================

// GET /proyectos
router.get('/proyectos', authenticateToken, requirePermission(proyectosViewPerms), async (req, res) => {
    try {
        const db = getDb();
        await ensureFinanzasTables(db);
        const { empresa_id, estado } = req.query;

        let query = `
            SELECT p.*, e.nombre AS empresa_nombre
            FROM finanzas_proyectos_inversion p
            LEFT JOIN empresas e ON p.empresa_id = e.id
            WHERE 1=1
        `;
        const params = [];

        if (empresa_id) {
            query += ' AND p.empresa_id = ?';
            params.push(empresa_id);
        }
        if (estado) {
            query += ' AND p.estado = ?';
            params.push(estado);
        }

        query += ' ORDER BY p.created_at DESC';

        const [rows] = await db.query(query, params);
        res.json(rows.map(r => ({
            ...r,
            inversion_inicial: parseFloat(r.inversion_inicial || 0),
            tasa_descuento: parseFloat(r.tasa_descuento || 0),
            valor_residual: parseFloat(r.valor_residual || 0),
            roi_estimado: parseFloat(r.roi_estimado || 0),
            vpn_estimado: parseFloat(r.vpn_estimado || 0),
            tir_estimada: r.tir_estimada !== null && r.tir_estimada !== undefined ? parseFloat(r.tir_estimada) : null,
            payback_meses: parseFloat(r.payback_meses || 0),
            payback_descontado_meses: parseFloat(r.payback_descontado_meses || 0),
            relacion_bc: parseFloat(r.relacion_bc || 0),
            flujos_json: safeJsonParseArray(r.flujos_json)
        })));
    } catch (error) {
        sendSafeError(res, error, 'Error al obtener proyectos de inversión');
    }
});

// GET /proyectos/:id
router.get('/proyectos/:id', authenticateToken, requirePermission(proyectosViewPerms), async (req, res) => {
    try {
        const db = getDb();
        await ensureFinanzasTables(db);
        const { id } = req.params;

        const [rows] = await db.query(`
            SELECT p.*, e.nombre AS empresa_nombre
            FROM finanzas_proyectos_inversion p
            LEFT JOIN empresas e ON p.empresa_id = e.id
            WHERE p.id = ?
        `, [id]);

        if (rows.length === 0) {
            return res.status(404).json({ message: 'Proyecto no encontrado' });
        }

        const r = rows[0];
        res.json({
            ...r,
            inversion_inicial: parseFloat(r.inversion_inicial || 0),
            tasa_descuento: parseFloat(r.tasa_descuento || 0),
            valor_residual: parseFloat(r.valor_residual || 0),
            roi_estimado: parseFloat(r.roi_estimado || 0),
            vpn_estimado: parseFloat(r.vpn_estimado || 0),
            tir_estimada: r.tir_estimada !== null && r.tir_estimada !== undefined ? parseFloat(r.tir_estimada) : null,
            payback_meses: parseFloat(r.payback_meses || 0),
            payback_descontado_meses: parseFloat(r.payback_descontado_meses || 0),
            relacion_bc: parseFloat(r.relacion_bc || 0),
            flujos_json: safeJsonParseArray(r.flujos_json)
        });
    } catch (error) {
        sendSafeError(res, error, 'Error al obtener detalle del proyecto');
    }
});

// POST /proyectos
router.post('/proyectos', authenticateToken, requirePermission(['manage_finanzas_inversiones', '/dashboard/finanzas/inversiones']), async (req, res) => {
    try {
        const db = getDb();
        await ensureFinanzasTables(db);
        const {
            empresa_id,
            nombre_proyecto,
            descripcion,
            categoria,
            inversion_inicial,
            tasa_descuento,
            plazo_anios,
            valor_residual,
            roi_estimado,
            vpn_estimado,
            tir_estimada,
            payback_meses,
            payback_descontado_meses,
            relacion_bc,
            flujos_json,
            estado
        } = req.body;

        if (!empresa_id || !nombre_proyecto || !inversion_inicial) {
            return res.status(400).json({ message: 'Empresa, nombre de proyecto e inversión inicial son requeridos' });
        }

        const flujosStr = typeof flujos_json === 'object' ? JSON.stringify(flujos_json) : (flujos_json || '[]');

        const [result] = await db.query(`
            INSERT INTO finanzas_proyectos_inversion (
                empresa_id, nombre_proyecto, descripcion, categoria,
                inversion_inicial, tasa_descuento, plazo_anios, valor_residual,
                roi_estimado, vpn_estimado, tir_estimada, payback_meses,
                payback_descontado_meses, relacion_bc, flujos_json, estado, created_by
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [
            empresa_id,
            nombre_proyecto,
            descripcion || null,
            categoria || 'general',
            parseFloat(inversion_inicial),
            parseFloat(tasa_descuento || 10),
            parseInt(plazo_anios || 5, 10),
            parseFloat(valor_residual || 0),
            parseFloat(roi_estimado || 0),
            parseFloat(vpn_estimado || 0),
            tir_estimada !== null && tir_estimada !== undefined && tir_estimada !== '' ? parseFloat(tir_estimada) : null,
            parseFloat(payback_meses || 0),
            parseFloat(payback_descontado_meses || 0),
            parseFloat(relacion_bc || 0),
            flujosStr,
            estado || 'evaluacion',
            req.user?.id || null
        ]);

        res.status(201).json({ id: result.insertId, message: 'Proyecto registrado exitosamente' });
    } catch (error) {
        sendSafeError(res, error, 'Error al registrar proyecto de inversión');
    }
});

// PUT /proyectos/:id
router.put('/proyectos/:id', authenticateToken, requirePermission(['manage_finanzas_inversiones', '/dashboard/finanzas/inversiones']), async (req, res) => {
    try {
        const db = getDb();
        await ensureFinanzasTables(db);
        const {
            empresa_id,
            nombre_proyecto,
            descripcion,
            categoria,
            inversion_inicial,
            tasa_descuento,
            plazo_anios,
            valor_residual,
            roi_estimado,
            vpn_estimado,
            tir_estimada,
            payback_meses,
            payback_descontado_meses,
            relacion_bc,
            flujos_json,
            estado
        } = req.body;

        const projId = parseInt(req.params.id, 10);
        if (!Number.isInteger(projId) || projId <= 0 || !empresa_id || !nombre_proyecto || !Number.isFinite(Number(inversion_inicial)) || Number(inversion_inicial) < 0) {
            return res.status(400).json({ message: 'ID o datos de proyecto inválidos' });
        }

        const flujosStr = typeof flujos_json === 'object' ? JSON.stringify(flujos_json) : (flujos_json || '[]');

        const [updRes] = await db.query(`
            UPDATE finanzas_proyectos_inversion SET
                empresa_id = ?,
                nombre_proyecto = ?,
                descripcion = ?,
                categoria = ?,
                inversion_inicial = ?,
                tasa_descuento = ?,
                plazo_anios = ?,
                valor_residual = ?,
                roi_estimado = ?,
                vpn_estimado = ?,
                tir_estimada = ?,
                payback_meses = ?,
                payback_descontado_meses = ?,
                relacion_bc = ?,
                flujos_json = ?,
                estado = ?
            WHERE id = ?
        `, [
            empresa_id,
            nombre_proyecto,
            descripcion || null,
            categoria || 'general',
            parseFloat(inversion_inicial),
            parseFloat(tasa_descuento || 10),
            parseInt(plazo_anios || 5, 10),
            parseFloat(valor_residual || 0),
            parseFloat(roi_estimado || 0),
            parseFloat(vpn_estimado || 0),
            tir_estimada !== null && tir_estimada !== undefined && tir_estimada !== '' ? parseFloat(tir_estimada) : null,
            parseFloat(payback_meses || 0),
            parseFloat(payback_descontado_meses || 0),
            parseFloat(relacion_bc || 0),
            flujosStr,
            estado || 'evaluacion',
            projId
        ]);
        if (!updRes || updRes.affectedRows === 0) {
            return res.status(404).json({ message: 'Proyecto de inversión no encontrado' });
        }

        res.json({ message: 'Proyecto actualizado exitosamente' });
    } catch (error) {
        sendSafeError(res, error, 'Error al actualizar proyecto');
    }
});

// DELETE /proyectos/:id
router.delete('/proyectos/:id', authenticateToken, requirePermission(['manage_finanzas_inversiones', '/dashboard/finanzas/inversiones']), async (req, res) => {
    try {
        const db = getDb();
        await ensureFinanzasTables(db);
        const projId = parseInt(req.params.id, 10);
        if (!Number.isInteger(projId) || projId <= 0) {
            return res.status(400).json({ message: 'ID de proyecto inválido' });
        }
        const [delRes] = await db.query('DELETE FROM finanzas_proyectos_inversion WHERE id = ?', [projId]);
        if (!delRes || delRes.affectedRows === 0) {
            return res.status(404).json({ message: 'Proyecto de inversión no encontrado' });
        }
        res.json({ message: 'Proyecto eliminado exitosamente' });
    } catch (error) {
        sendSafeError(res, error, 'Error al eliminar proyecto');
    }
});

// ==========================================
// --- PLANES DE MANTENIMIENTO (CapEx vs OpEx) ---
// ==========================================

// GET /mantenimiento
router.get('/mantenimiento', authenticateToken, requirePermission(mantenimientoViewPerms), async (req, res) => {
    try {
        const db = getDb();
        await ensureFinanzasTables(db);
        const { empresa_id, estado, tipo_gasto } = req.query;

        let query = `
            SELECT m.*, e.nombre AS empresa_nombre
            FROM finanzas_planes_mantenimiento m
            LEFT JOIN empresas e ON m.empresa_id = e.id
            WHERE 1=1
        `;
        const params = [];

        if (empresa_id) {
            query += ' AND m.empresa_id = ?';
            params.push(empresa_id);
        }
        if (estado) {
            query += ' AND m.estado = ?';
            params.push(estado);
        }
        if (tipo_gasto) {
            query += ' AND m.tipo_gasto = ?';
            params.push(tipo_gasto);
        }

        query += ' ORDER BY m.fecha_programada ASC';

        const [rows] = await db.query(query, params);
        res.json(rows.map(r => ({
            ...r,
            costo_estimado: parseFloat(r.costo_estimado || 0)
        })));
    } catch (error) {
        sendSafeError(res, error, 'Error al obtener planes de mantenimiento');
    }
});

// POST /mantenimiento
router.post('/mantenimiento', authenticateToken, requirePermission(['manage_finanzas_mantenimiento', '/dashboard/finanzas/planes-mantenimiento']), async (req, res) => {
    try {
        const db = getDb();
        await ensureFinanzasTables(db);
        const {
            empresa_id,
            nombre_activo,
            tipo_activo,
            costo_estimado,
            tipo_gasto,
            frecuencia,
            fecha_programada,
            responsable,
            proveedor,
            criticidad,
            estado,
            notas
        } = req.body;

        if (!empresa_id || !nombre_activo || !costo_estimado || !fecha_programada) {
            return res.status(400).json({ message: 'Empresa, activo, costo y fecha programada son requeridos' });
        }

        const [result] = await db.query(`
            INSERT INTO finanzas_planes_mantenimiento (
                empresa_id, nombre_activo, tipo_activo, costo_estimado,
                tipo_gasto, frecuencia, fecha_programada, responsable,
                proveedor, criticidad, estado, notas, created_by
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [
            empresa_id,
            nombre_activo,
            tipo_activo || 'General',
            parseFloat(costo_estimado),
            tipo_gasto || 'preventivo',
            frecuencia || 'anual',
            fecha_programada,
            responsable || null,
            proveedor || null,
            criticidad || 'media',
            estado || 'programado',
            notas || null,
            req.user?.id || null
        ]);

        res.status(201).json({ id: result.insertId, message: 'Plan de mantenimiento registrado exitosamente' });
    } catch (error) {
        sendSafeError(res, error, 'Error al registrar mantenimiento');
    }
});

// PUT /mantenimiento/:id
router.put('/mantenimiento/:id', authenticateToken, requirePermission(['manage_finanzas_mantenimiento', '/dashboard/finanzas/planes-mantenimiento']), async (req, res) => {
    try {
        const db = getDb();
        await ensureFinanzasTables(db);
        const mantId = parseInt(req.params.id, 10);
        const {
            empresa_id,
            nombre_activo,
            tipo_activo,
            costo_estimado,
            tipo_gasto,
            frecuencia,
            fecha_programada,
            fecha_ejecutada,
            responsable,
            proveedor,
            criticidad,
            estado,
            notas
        } = req.body;

        const cleanProg = parseStrictDateYmd(fecha_programada);
        const cleanEjec = fecha_ejecutada ? parseStrictDateYmd(fecha_ejecutada) : null;
        if (!Number.isInteger(mantId) || mantId <= 0 || !empresa_id || !nombre_activo || !cleanProg || !Number.isFinite(Number(costo_estimado)) || Number(costo_estimado) < 0) {
            return res.status(400).json({ message: 'Datos inválidos para actualizar el plan de mantenimiento' });
        }

        const [updRes] = await db.query(`
            UPDATE finanzas_planes_mantenimiento SET
                empresa_id = ?,
                nombre_activo = ?,
                tipo_activo = ?,
                costo_estimado = ?,
                tipo_gasto = ?,
                frecuencia = ?,
                fecha_programada = ?,
                fecha_ejecutada = ?,
                responsable = ?,
                proveedor = ?,
                criticidad = ?,
                estado = ?,
                notas = ?
            WHERE id = ?
        `, [
            empresa_id,
            nombre_activo,
            tipo_activo || 'General',
            parseFloat(costo_estimado),
            tipo_gasto || 'preventivo',
            frecuencia || 'anual',
            cleanProg,
            cleanEjec,
            responsable || null,
            proveedor || null,
            criticidad || 'media',
            estado || 'programado',
            notas || null,
            mantId
        ]);
        if (!updRes || updRes.affectedRows === 0) {
            return res.status(404).json({ message: 'Plan de mantenimiento no encontrado' });
        }

        res.json({ message: 'Mantenimiento actualizado exitosamente' });
    } catch (error) {
        sendSafeError(res, error, 'Error al actualizar mantenimiento');
    }
});

// DELETE /mantenimiento/:id
router.delete('/mantenimiento/:id', authenticateToken, requirePermission(['manage_finanzas_mantenimiento', '/dashboard/finanzas/planes-mantenimiento']), async (req, res) => {
    try {
        const db = getDb();
        await ensureFinanzasTables(db);
        const mantId = parseInt(req.params.id, 10);
        if (!Number.isInteger(mantId) || mantId <= 0) {
            return res.status(400).json({ message: 'ID de mantenimiento inválido' });
        }
        const [delRes] = await db.query('DELETE FROM finanzas_planes_mantenimiento WHERE id = ?', [mantId]);
        if (!delRes || delRes.affectedRows === 0) {
            return res.status(404).json({ message: 'Plan de mantenimiento no encontrado' });
        }
        res.json({ message: 'Registro de mantenimiento eliminado exitosamente' });
    } catch (error) {
        sendSafeError(res, error, 'Error al eliminar mantenimiento');
    }
});

// ==========================================
// --- CONSEJERO FINANCIERO Y PROYECCIONES IA ---
// ==========================================

// POST /asesor-ia
router.post('/asesor-ia', authenticateToken, requirePermission(['/dashboard/finanzas/asesor', 'manage_finanzas_asesor']), async (req, res) => {
    try {
        const db = getDb();
        await ensureFinanzasTables(db);
        const { prompt, proyecto_id, empresa_id } = req.body;

        // 1. Obtener préstamos activos
        let loanQuery = `
            SELECT 
                p.id, p.empresa_id, e.nombre AS empresa_nombre,
                p.numero_prestamo, p.descripcion,
                p.monto_original, p.tasa_interes_anual, p.plazo_meses, p.frecuencia_pago,
                p.cuota_calculada, p.cuota_total,
                (p.monto_original - COALESCE(SUM(pp.monto_capital), 0)) AS saldo_actual,
                COALESCE(SUM(pp.monto_interes), 0) AS interes_pagado
            FROM prestamos p
            LEFT JOIN empresas e ON p.empresa_id = e.id
            LEFT JOIN prestamos_pagos pp ON p.id = pp.prestamo_id
            WHERE p.estado = 'activo'
        `;
        const loanParams = [];
        if (empresa_id) {
            loanQuery += ' AND p.empresa_id = ?';
            loanParams.push(empresa_id);
        }
        loanQuery += ' GROUP BY p.id';
        const [activeLoans] = await db.query(loanQuery, loanParams);

        // 2. Obtener proyectos de inversión
        let projectQuery = `
            SELECT p.*, e.nombre AS empresa_nombre
            FROM finanzas_proyectos_inversion p
            LEFT JOIN empresas e ON p.empresa_id = e.id
            WHERE 1=1
        `;
        const projParams = [];
        if (empresa_id) {
            projectQuery += ' AND p.empresa_id = ?';
            projParams.push(empresa_id);
        }
        if (proyecto_id) {
            projectQuery += ' AND p.id = ?';
            projParams.push(proyecto_id);
        }
        projectQuery += ' ORDER BY p.created_at DESC LIMIT 10';
        const [projects] = await db.query(projectQuery, projParams);

        // 3. Obtener mantenimientos programados próximos
        let mantQuery = `
            SELECT m.*, e.nombre AS empresa_nombre
            FROM finanzas_planes_mantenimiento m
            LEFT JOIN empresas e ON m.empresa_id = e.id
            WHERE m.estado IN ('programado', 'en_proceso')
        `;
        const mantParams = [];
        if (empresa_id) {
            mantQuery += ' AND m.empresa_id = ?';
            mantParams.push(empresa_id);
        }
        mantQuery += ' ORDER BY m.fecha_programada ASC LIMIT 15';
        const [maintenances] = await db.query(mantQuery, mantParams);

        // Consolidación de métricas de deuda (ponderada por frecuencia mensual equivalente)
        const totalSaldoDeuda = activeLoans.reduce((sum, l) => sum + Math.max(0, parseFloat(l.saldo_actual || 0)), 0);
        const totalCuotaMensual = activeLoans.reduce((sum, l) => {
            const baseCuota = parseFloat(l.cuota_total || 0) > 0 ? parseFloat(l.cuota_total) : parseFloat(l.cuota_calculada || 0);
            return sum + (baseCuota * getLoanFrequencyMultiplier(l.frecuencia_pago));
        }, 0);
        
        let weightedRateSum = 0;
        activeLoans.forEach(l => {
            const saldo = Math.max(0, parseFloat(l.saldo_actual || 0));
            weightedRateSum += saldo * (parseFloat(l.tasa_interes_anual || 0));
        });
        const tasaPromedioPonderadaDeuda = totalSaldoDeuda > 0 ? (weightedRateSum / totalSaldoDeuda) : 0;

        // Presupuesto mantenimiento
        const totalPresupuestoMant = maintenances.reduce((sum, m) => sum + parseFloat(m.costo_estimado || 0), 0);
        const proyectosRentables = projects.filter(p => parseFloat(p.vpn_estimado || 0) > 0);

        // 4. Liquidez en Bancos (filtrada por empresa_id si aplica), Cheques >180d y Control de Pagos 30d
        const liquidezBancos = {
            saldo_bancos_usd: 0,
            cheques_en_transito_usd: 0,
            cuentas_sobregiro_count: 0,
            cheques_vencidos_180d_count: 0
        };
        const controlPagos30d = {
            pendientes_count: 0,
            total_pendiente_usd: 0
        };
        try {
            const tDataMod = safeRequire('../services/telegramDataService');
            if (tDataMod?.getSaldosBancosData) {
                const bData = await tDataMod.getSaldosBancosData();
                if (bData) {
                    let ctas = Array.isArray(bData.cuentas) ? bData.cuentas : [];
                    if (empresa_id) {
                        let empName = '';
                        try {
                            const [er] = await db.query('SELECT nombre FROM empresas WHERE id = ? LIMIT 1', [empresa_id]);
                            empName = String(er?.[0]?.nombre || '').trim().toLowerCase();
                        } catch { /* ignore */ }
                        ctas = ctas.filter(c => (c.empresa_id != null ? Number(c.empresa_id) === Number(empresa_id) : (empName && String(c.empresa || '').trim().toLowerCase() === empName)));
                    }
                    const totSaldo = empresa_id ? ctas.reduce((s, c) => s + Number(c.saldo || 0), 0) : Number(bData.total || 0);
                    const totTrans = empresa_id ? ctas.reduce((s, c) => s + Number(c.cheques_en_transito || 0), 0) : Number(bData.total_cheques_en_transito || 0);
                    liquidezBancos.saldo_bancos_usd = Math.round(totSaldo * 100) / 100;
                    liquidezBancos.cheques_en_transito_usd = Math.round(totTrans * 100) / 100;
                    liquidezBancos.cuentas_sobregiro_count = ctas.filter(c => Number(c.saldo || 0) < 0).length;
                }
            }
            let chkSql = `SELECT id, fecha, valor, cheque_anulado, fue_noemitido, es_reservado, deleted_at
                          FROM cheques
                          WHERE deleted_at IS NULL AND cheque_anulado = FALSE AND fue_noemitido = FALSE AND es_reservado = FALSE AND fecha_aplicado IS NULL`;
            const chkParams = [];
            if (empresa_id) {
                chkSql += ' AND empresa_id = ?';
                chkParams.push(empresa_id);
            }
            const [chkRows] = await db.query(chkSql, chkParams);
            if (Array.isArray(chkRows) && chkRows.length > 0) {
                const aging = summarizeChecksAging(chkRows, getElSalvadorTodayYMD());
                liquidezBancos.cheques_vencidos_180d_count = Number(aging.caducos_count || 0);
            }
        } catch { /* ignore */ }

        try {
            const externalDb = typeof dbModule.getExternalDb === 'function'
                ? await Promise.resolve(dbModule.getExternalDb()).catch(() => null)
                : null;
            if (externalDb && typeof externalDb.query === 'function') {
                const horizon30 = addDaysYMD(getElSalvadorTodayYMD(), 30);
                const [cpRows] = await externalDb.query(`
                    SELECT a.id AS vencimiento_id, b.monto
                    FROM web_rc_recordatorios_vencimientos a
                    INNER JOIN web_rc_recordatorios b ON a.id_recordatorio = b.id
                    WHERE b.activo = 1 AND a.estado = 'P' AND a.vencimiento <= ?
                `, [horizon30]);
                if (Array.isArray(cpRows) && cpRows.length > 0) {
                    const venIds = cpRows.map(r => Number(r.vencimiento_id)).filter(Boolean);
                    const abMap = new Map();
                    const metaMap = new Map();
                    if (venIds.length > 0) {
                        const ph = venIds.map(() => '?').join(',');
                        try {
                            const [abRows] = await db.query(
                                `SELECT vencimiento_id, COALESCE(SUM(monto), 0) AS pagado, MAX(tipo_operacion) AS tipo_op
                                 FROM recordatorios_pagos_abonos WHERE vencimiento_id IN (${ph}) GROUP BY vencimiento_id`,
                                venIds
                            );
                            (abRows || []).forEach(r => abMap.set(Number(r.vencimiento_id), { pagado: Number(r.pagado || 0), tipo_op: r.tipo_op }));
                        } catch { /* ignore */ }
                        try {
                            const [mRows] = await db.query(
                                `SELECT vencimiento_id, tipo_operacion FROM recordatorios_vencimientos_meta WHERE vencimiento_id IN (${ph})`,
                                venIds
                            );
                            (mRows || []).forEach(r => metaMap.set(Number(r.vencimiento_id), r.tipo_op || r.tipo_operacion));
                        } catch { /* ignore */ }
                    }
                    let count30 = 0;
                    let total30 = 0;
                    for (const row of cpRows) {
                        const vid = Number(row.vencimiento_id);
                        const ab = abMap.get(vid);
                        const tipoOp = metaMap.get(vid) || ab?.tipo_op || 'CXP';
                        if (String(tipoOp).toUpperCase() === 'CXC') continue;
                        const rem = Math.max(0, Number(row.monto || 0) - (ab ? ab.pagado : 0));
                        if (rem <= 0) continue;
                        count30 += 1;
                        total30 += rem;
                    }
                    controlPagos30d.pendientes_count = count30;
                    controlPagos30d.total_pendiente_usd = Math.round(total30 * 100) / 100;
                }
            }
        } catch { /* ignore */ }

        const financialContext = {
            total_prestamos_activos: activeLoans.length,
            saldo_total_deuda: Math.round(totalSaldoDeuda * 100) / 100,
            cuota_mensual_total: Math.round(totalCuotaMensual * 100) / 100,
            tasa_ponderada_deuda_anual: +(tasaPromedioPonderadaDeuda).toFixed(2),
            liquidez_bancos: liquidezBancos,
            control_pagos_30d: controlPagos30d,
            prestamos: activeLoans.map(l => ({
                id: l.id,
                empresa: l.empresa_nombre,
                codigo: l.numero_prestamo,
                descripcion: l.descripcion,
                saldo_actual: Math.round(parseFloat(l.saldo_actual || 0)),
                tasa_interes: parseFloat(l.tasa_interes_anual),
                cuota_mensual: parseFloat(l.cuota_total || l.cuota_calculada)
            })),
            proyectos: projects.map(p => ({
                id: p.id,
                nombre: p.nombre_proyecto,
                empresa: p.empresa_nombre,
                inversion: parseFloat(p.inversion_inicial),
                tasa_descuento: parseFloat(p.tasa_descuento),
                vpn: parseFloat(p.vpn_estimado),
                tir: p.tir_estimada !== null && p.tir_estimada !== undefined ? parseFloat(p.tir_estimada) : null,
                roi: parseFloat(p.roi_estimado),
                payback_meses: parseFloat(p.payback_meses),
                estado: p.estado
            })),
            mantenimiento_proximo: {
                total_comprometido: Math.round(totalPresupuestoMant * 100) / 100,
                cantidad_eventos: maintenances.length,
                detalles: maintenances.slice(0, 5).map(m => ({
                    activo: m.nombre_activo,
                    costo: parseFloat(m.costo_estimado),
                    fecha: m.fecha_programada,
                    criticidad: m.criticidad
                }))
            }
        };

        // Invocar Gemini con rotación automática de claves candidatas y modelos estables
        try {
            const systemInstruction = `Eres el Director Financiero Corporativo (CFO) y Asesor Estratégico Senior del Grupo Empresarial SIPE (estaciones de servicio de combustible, transporte de hidrocarburos e inversiones).
Tu misión es emitir diagnósticos de alto rigor financiero, evaluar rentabilidad (VPN, TIR, ROI, Payback), arbitraje de capital (prepagar deuda bancaria vs financiar nuevos proyectos), y planes de mantenimiento.
Responde de manera estructurada, ejecutiva, con números exactos y recomendaciones prioritarias.

FORMATO DE RESPUESTA JSON ESTRICTO:
{
    "diagnostico": "Resumen ejecutivo del estado financiero actual del grupo/empresa.",
    "salud_financiera": "Optima | Buena | Precaucion | Critica",
    "arbitraje_deuda_vs_inversion": {
        "tasa_deuda_referencia": "${tasaPromedioPonderadaDeuda.toFixed(2)}%",
        "tir_promedio_proyectos": "...",
        "recomendacion_estrategica": "Recomienda con claridad si conviene prepagar préstamos para ahorrar intereses o ejecutar proyectos con TIR superior."
    },
    "alertas_riesgo": ["Alerta 1", "Alerta 2"],
    "recomendaciones_prioritarias": [
        { "titulo": "...", "detalle": "...", "impacto": "Alto | Medio | Inmediato" }
    ],
    "analisis_proyeccion": "Proyección a 12-36 meses considerando flujo para cuotas bancarias y mantenimiento.",
    "reply_markdown": "Respuesta detallada y profesional en Markdown con tablas o viñetas para que el usuario la lea con total claridad."
}`;

            const userPromptText = prompt
                ? `CONSULTA ESPECÍFICA DEL USUARIO: ${prompt}\n\nDATOS FINANCIEROS Y OPERATIVOS EN SISTEMA:\n${JSON.stringify(financialContext)}`
                : `Realiza un diagnóstico integral de salud financiera, arbitraje de deuda vs proyectos y recomendaciones para la gerencia general.\n\nDATOS FINANCIEROS Y OPERATIVOS EN SISTEMA:\n${JSON.stringify(financialContext)}`;

            const aiRes = await generateWithGeminiFallback({
                contents: [{ role: 'user', parts: [{ text: userPromptText }] }],
                config: {
                    systemInstruction,
                    responseMimeType: "application/json"
                },
                logPrefix: '[Finanzas IA]'
            });

            if (aiRes && aiRes.text) {
                let rawText = aiRes.text;
                if (rawText.startsWith('```json')) {
                    rawText = rawText.replace(/```json/g, '').replace(/```/g, '').trim();
                }

                const parsed = JSON.parse(rawText);
                return res.json({
                    success: true,
                    fuente: 'gemini',
                    modelo: aiRes.modelUsed || 'gemini-2.5-flash-lite',
                    contexto_base: financialContext,
                    data: parsed
                });
            }
        } catch (aiErr) {
            console.warn('Gemini Finanzas call failed, intentando fallback LLM local:', aiErr.message);
        }

        // Intentar LLM local configurado antes del motor heurístico determinista
        try {
            const localMod = safeRequire('../services/localLlmFallbackService');
            if (localMod?.isLocalLlmConfigured && localMod.isLocalLlmConfigured()) {
                const lRes = await localMod.generateWithLocalLlm({
                    contents: [{ role: 'user', parts: [{ text: `CONSULTA: ${prompt || 'Diagnóstico integral'}\nDATOS:\n${JSON.stringify(financialContext)}` }] }],
                    systemInstruction: 'Responde SOLO JSON válido con claves: diagnostico, salud_financiera, arbitraje_deuda_vs_inversion{tasa_deuda_referencia,tir_promedio_proyectos,recomendacion_estrategica}, alertas_riesgo, recomendaciones_prioritarias[{titulo,detalle,impacto}], analisis_proyeccion, reply_markdown.',
                    jsonMode: true,
                    temperature: 0.2,
                    maxTokens: 900,
                    logPrefix: '[Finanzas LocalLLM]'
                });
                if (lRes?.text) {
                    const parsedLocal = JSON.parse(String(lRes.text).replace(/```json|```/g, '').trim());
                    return res.json({
                        success: true,
                        fuente: 'local_llm',
                        modelo: lRes.modelUsed || 'local-llm',
                        contexto_base: financialContext,
                        data: parsedLocal
                    });
                }
            }
        } catch (localErr) {
            console.warn('Local LLM Finanzas fallback skipped:', localErr.message);
        }

        // --- MOTOR HEURÍSTICO / MATEMÁTICO DE CONTINGENCIA (Fallback Offline) ---
        const bestProject = projects.reduce((best, p) => (!best || (p.tir_estimada || 0) > (best.tir_estimada || 0)) ? p : best, null);
        const bestTIR = bestProject?.tir_estimada || 0;
        const spreadArbitraje = bestTIR - tasaPromedioPonderadaDeuda;

        let recomendacionArbitraje = "";
        if (spreadArbitraje > 5) {
            recomendacionArbitraje = `La TIR del mejor proyecto (${bestProject?.nombre_proyecto || 'Nuevo Proyecto'}: ${bestTIR}%) supera por ${spreadArbitraje.toFixed(2)}% el costo de la deuda bancaria (${tasaPromedioPonderadaDeuda.toFixed(2)}%). Conviene priorizar la ejecución del proyecto ya que genera mayor valor que el ahorro por prepagar préstamos.`;
        } else if (spreadArbitraje > 0) {
            recomendacionArbitraje = `El rendimiento del proyecto (${bestTIR}%) es moderadamente superior al costo financiero (${tasaPromedioPonderadaDeuda.toFixed(2)}%). Considera una estrategia mixta: amortización parcial de deuda cara y avance por fases en la inversión.`;
        } else {
            recomendacionArbitraje = `El costo promedio de la deuda bancaria (${tasaPromedioPonderadaDeuda.toFixed(2)}%) es mayor o igual a los retornos proyectados. Se recomienda amortizar extraordinariamente el capital de los préstamos más caros para blindar la liquidez.`;
        }

        const fallbackResponse = {
            diagnostico: `El grupo gestiona una deuda activa total de $${totalSaldoDeuda.toLocaleString('en-US', { minimumFractionDigits: 2 })} distribuida en ${activeLoans.length} préstamo(s), con una carga mensual de $${totalCuotaMensual.toLocaleString('en-US', { minimumFractionDigits: 2 })} y un costo ponderado del ${tasaPromedioPonderadaDeuda.toFixed(2)}% anual. Existen ${projects.length} proyecto(s) evaluados y compromisos de mantenimiento por $${totalPresupuestoMant.toLocaleString('en-US', { minimumFractionDigits: 2 })}.`,
            salud_financiera: totalSaldoDeuda === 0 ? "Optima" : (totalCuotaMensual > 0 && spreadArbitraje >= 0 ? "Buena" : "Precaucion"),
            arbitraje_deuda_vs_inversion: {
                tasa_deuda_referencia: `${tasaPromedioPonderadaDeuda.toFixed(2)}%`,
                tir_promedio_proyectos: bestProject ? `${bestTIR}% (${bestProject.nombre_proyecto})` : "N/A",
                recomendacion_estrategica: recomendacionArbitraje
            },
            alertas_riesgo: [
                totalPresupuestoMant > 15000 ? `Compromiso significativo de mantenimiento preventivo ($${totalPresupuestoMant.toLocaleString('en-US')}) programado en el corto plazo.` : null,
                totalSaldoDeuda > 0 ? `Carga mensual recurrente de servicio de deuda por $${totalCuotaMensual.toLocaleString('en-US')}.` : null,
                projects.some(p => (p.vpn_estimado || 0) < 0) ? 'Existen proyectos con VPN negativo que deben ser replanteados o descartados.' : null
            ].filter(Boolean),
            recomendaciones_prioritarias: [
                {
                    titulo: "Optimización de Estructura de Capital",
                    detalle: recomendacionArbitraje,
                    impacto: "Alto"
                },
                {
                    titulo: "Programación de Fondos de Mantenimiento",
                    detalle: `Asegurar provisión anticipada de $${totalPresupuestoMant.toLocaleString('en-US')} para mantenimientos críticos sin afectar el capital de trabajo de combustible.`,
                    impacto: "Medio"
                },
                {
                    titulo: "Seguimiento a Proyectos Rentables",
                    detalle: proyectosRentables.length > 0 ? `Monitorear el inicio de ${proyectosRentables.map(p => p.nombre_proyecto).join(', ')} para consolidar flujos positivos.` : "Formular proyectos de expansión o eficiencia energética con VPN positivo.",
                    impacto: "Inmediato"
                }
            ],
            analisis_proyeccion: `Con la estructura actual, el flujo operativo debe cubrir primeramente los $${(totalCuotaMensual * 12).toLocaleString('en-US')} anuales de cuotas bancarias más $${totalPresupuestoMant.toLocaleString('en-US')} de mantenimiento programado. Los proyectos aprobados tienen un potencial de retorno acumulado que reforzará la rentabilidad sobre activos.`,
            reply_markdown: `### Diagnóstico Financiero Ejecutivo
- **Saldo Total de Deuda Activa:** $${totalSaldoDeuda.toLocaleString('en-US', { minimumFractionDigits: 2 })}
- **Costo Financiero Ponderado (Tasa Anual):** ${tasaPromedioPonderadaDeuda.toFixed(2)}%
- **Servicio Mensual de Deuda:** $${totalCuotaMensual.toLocaleString('en-US', { minimumFractionDigits: 2 })}
- **Mantenimiento Comprometido:** $${totalPresupuestoMant.toLocaleString('en-US', { minimumFractionDigits: 2 })}

#### Análisis de Arbitraje Financiero:
${recomendacionArbitraje}

#### Próximos Pasos Recomendados:
1. **Prioridad 1:** Gestionar la liquidez operativa mensual asegurando la cobertura de cuotas de deuda.
2. **Prioridad 2:** ${proyectosRentables.length > 0 ? `Ejecutar proyecto prioritario "${bestProject?.nombre_proyecto || 'En evaluación'}" (TIR: ${bestTIR}%, VPN: $${bestProject?.vpn_estimado?.toLocaleString('en-US') || 0}).` : 'Evaluar alternativas de inversión que superen la tasa de corte corporativa.'}
3. **Prioridad 3:** Coordinar con operaciones la ventana de ejecución de mantenimientos preventivos para evitar paros no programados.`
        };

        return res.json({
            success: true,
            fuente: 'motor_heuristico',
            contexto_base: financialContext,
            data: fallbackResponse
        });
    } catch (error) {
        sendSafeError(res, error, 'Error al procesar asesoría financiera con IA');
    }
});

router.use('/crecimiento', require('./finanzasCrecimiento'));

module.exports = router;

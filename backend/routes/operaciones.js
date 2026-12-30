const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const { getDb, getExternalDb, getAccountingDb, withRetry, withTransaction } = require('../db');
const {
    parseStrictPositiveAmount,
    parseStrictDBDate,
    computeMovementFingerprint,
    isDateInClosedPeriod,
    recordBankAudit,
    emitBankUpdate
} = require('../services/bancosIntegrityService');
const { authenticateToken, requirePermission } = require('../middleware/auth');
const { sendSafeError } = require('../utils/errorHandler');
const energyLatamService = require('../services/energyLatamService');
const solarEnergyService = require('../services/solarEnergyService');
const salesHourlyService = require('../services/salesHourlyService');
const recordatoriosPagosService = require('../services/recordatoriosPagosService');
const { signUploadUrl } = require('../utils/uploadSigner');
const { projectDurationEndDate } = require('../utils/pedidoDurationUtils');

const vencimientosViewPerms = [
    '/dashboard',
    'view_dashboard',
    'manage_recordatorios',
    '/dashboard/operaciones/recordatorios',
    '/dashboard/finanzas/resumen'
];

const pedidosViewPerms = [
    'manage_pedidos',
    '/dashboard/operaciones/pedidos',
    '/dashboard/operaciones/pedidos-programados',
    '/dashboard/estrategia/torre-control',
    '/dashboard/estrategia/combustible'
];

const recordatoriosViewPerms = [
    'manage_recordatorios',
    '/dashboard/operaciones/recordatorios',
    '/dashboard',
    'view_dashboard',
    '/dashboard/finanzas/resumen'
];

const recordatoriosManagePerms = [
    'manage_recordatorios',
    '/dashboard/operaciones/recordatorios'
];

const pedidosManagePerms = [
    'manage_pedidos',
    '/dashboard/operaciones/pedidos'
];

async function runInOperacionesTransaction(db, callback) {
    if (db && typeof db.getConnection === 'function') {
        return withTransaction(callback);
    }
    return callback(db);
}

const roundOperacionesMoney = (val) => Math.round((Number(val) || 0) * 100) / 100;

/**
 * Parsea y sanitiza los parámetros de paginación para consultas de pedidos.
 * Por defecto limita a 10 transacciones para no sobrecargar el sistema.
 * Permite ampliar a 20, 50, o 'all', y calcular offset progresivo (scroll infinito).
 */
function parsePedidosPagination(query = {}) {
    const rawLimit = query.limit;
    const rawOffset = query.offset;

    if (rawLimit === 'all' || rawLimit === 'ALL' || rawLimit === '-1') {
        const offset = Math.max(0, parseInt(rawOffset, 10) || 0);
        return { limit: null, offset, isAll: true };
    }

    let limit = 10; // 10 transacciones por defecto según requerimiento
    if (rawLimit !== undefined && rawLimit !== null && rawLimit !== '') {
        const parsed = parseInt(rawLimit, 10);
        if (isNaN(parsed) || parsed < 1) {
            limit = 1;
        } else {
            limit = parsed;
        }
    }

    let offset = 0;
    if (rawOffset !== undefined && rawOffset !== null && rawOffset !== '') {
        const parsedOff = parseInt(rawOffset, 10);
        offset = isNaN(parsedOff) || parsedOff < 0 ? 0 : parsedOff;
    }

    return { limit, offset, isAll: false };
}

/**
 * Determina si existen más registros disponibles por consultar
 */
function calculateHasMore(total, offset, countLoaded, isAll = false) {
    if (isAll) return false;
    const t = Number(total) || 0;
    const off = Number(offset) || 0;
    const loaded = Number(countLoaded) || 0;
    return (off + loaded) < t;
}

/**
 * Resuelve la condición SQL y parámetros para el filtro de estación.
 * Permite filtrar de forma inteligente por:
 *  - ID de empresa ('008', '002', '004', '006', '014', '015')
 *  - Nombre en web_consolidado ('ENERGY GAS COSTA DEL SOL', 'PUMA LA LOMA (SAN MARTÍN)', etc.)
 *  - Nombre en portal Puma ('PUMA COSTA DEL SOL', 'SHELL CHALCHUAPA', etc.)
 *  - Palabras clave ('COSTA', 'MIRAFLORES', 'DESVIO', 'CHALCHUAPA', 'LOMA', '14')
 */
function buildEstacionFilterClause(estacionInput) {
    if (!estacionInput) return null;
    const s = String(estacionInput).trim().toUpperCase();

    // 1. Costa del Sol (ENERGY GAS COSTA DEL SOL / PUMA COSTA DEL SOL)
    if (s === '008' || s.includes('COSTA') || s.includes('SOL') || s.includes('ENERGY GAS')) {
        return {
            sql: "(p.id_estacion = '008' OR p.estacion_nombre LIKE '%COSTA%' OR p.estacion_nombre LIKE '%SOL%')",
            params: []
        };
    }

    // 2. Puma Miraflores
    if (s === '002' || s.includes('MIRAFLORES')) {
        return {
            sql: "(p.id_estacion = '002' OR p.estacion_nombre LIKE '%MIRAFLORES%')",
            params: []
        };
    }

    // 3. Shell Poliedro (prioridad sobre Desvío de Opico)
    if (s === '016' || s === '7' || s === '12' || s.includes('POLIEDRO') || s.includes('OPICO')) {
        return {
            sql: "(p.id_estacion = '016' OR p.estacion_nombre LIKE '%POLIEDRO%' OR p.estacion_nombre LIKE '%OPICO%')",
            params: []
        };
    }

    // 4. Puma El Desvío (inactiva)
    if ((s === '004' || s.includes('DESVIO') || s.includes('DESVÍO')) && !s.includes('POLIEDRO')) {
        return {
            sql: "(p.id_estacion = '004' OR p.estacion_nombre LIKE '%DESVIO%' OR p.estacion_nombre LIKE '%DESVÍO%')",
            params: []
        };
    }

    // 5. Shell Chalchuapa
    if (s === '006' || s.includes('CHALCHUAPA')) {
        return {
            sql: "(p.id_estacion = '006' OR p.estacion_nombre LIKE '%CHALCHUAPA%')",
            params: []
        };
    }

    // 6. Puma La Loma / San Martín / Inversiones LIL
    if (s === '014' || s.includes('LOMA') || s.includes('SAN MARTIN') || s.includes('SAN MARTÍN') || s.includes('LIL')) {
        return {
            sql: "(p.id_estacion = '014' OR p.estacion_nombre LIKE '%LOMA%' OR p.estacion_nombre LIKE '%SAN MARTIN%')",
            params: []
        };
    }

    // 7. Shell 14 Avenida
    if (s === '015' || s.includes('14 AVENIDA') || s.includes('14TA') || s.includes('14A') || s.includes('14 AV')) {
        return {
            sql: "(p.id_estacion = '015' OR p.estacion_nombre LIKE '%14 AVENIDA%' OR p.estacion_nombre LIKE '%14TA%')",
            params: []
        };
    }

    // Fallback genérico por coincidencia directa
    return {
        sql: "(p.id_estacion = ? OR p.estacion_nombre LIKE ?)",
        params: [estacionInput, `%${estacionInput}%`]
    };
}

// --- Dashboard / Vencimientos ---
router.get('/dashboard/vencimientos', authenticateToken, requirePermission(vencimientosViewPerms), async (req, res) => {
    try {
        const externalDb = await getExternalDb();
        const toDate = addDaysYMD(getElSalvadorTodayYMD(), 7);
        
        const query = `
            SELECT c.descripcion as ubicacion, b.descripcion, a.vencimiento as vence, b.monto, a.id, b.id as id_recordatorio
            FROM web_rc_recordatorios_vencimientos a 
            INNER JOIN web_rc_recordatorios b ON a.id_recordatorio = b.id 
            INNER JOIN web_rc_ubicaciones c ON b.id_ubicacion = c.id 
            WHERE a.vencimiento <= ? 
            AND a.estado = 'P' AND b.activo = 1
            ORDER BY a.vencimiento DESC
        `;
        const [rows] = await externalDb.query(query, [toDate]);
        res.json(rows);
    } catch (error) { 
        sendSafeError(res, error, 'Error al consultar vencimientos'); 
    }
});

// --- Pedidos de Combustible ---
const OFFICIAL_ESTACIONES = [
    { id_empresa: '002', branch_id: 4, saas_branch_id: 4, company_id: 8, titulo: 'Puma Miraflores', orden: 1 },
    { id_empresa: '006', branch_id: 3, saas_branch_id: 3, company_id: 2, titulo: 'Shell Chalchuapa', orden: 2 },
    { id_empresa: '008', branch_id: 8, saas_branch_id: 8, company_id: 8, titulo: 'Puma Costa del Sol', orden: 3 },
    { id_empresa: '014', branch_id: 1, saas_branch_id: 1, company_id: 1, titulo: 'Puma La Loma (San Martín)', orden: 4 },
    { id_empresa: '015', branch_id: 2, saas_branch_id: 2, company_id: 1, titulo: 'Shell 14 Avenida', orden: 5 },
    { id_empresa: '016', branch_id: 7, saas_branch_id: 7, company_id: 1, titulo: 'Shell Poliedro', orden: 6 }
];

const POLIEDRO_RESERVA_FALLBACK = { S: 175, R: 320, D: 210, I: 210 };

const getCleanStationName = (id, defaultTitulo) => {
    const matched = OFFICIAL_ESTACIONES.find(s => s.id_empresa === String(id) || String(s.branch_id) === String(id));
    if (matched) return matched.titulo;
    const upper = String(defaultTitulo || '').toUpperCase();
    if (upper.includes('POLIEDRO')) return 'Shell Poliedro';
    if (upper.includes('14 AVENIDA') || upper.includes('ZURITA')) return 'Shell 14 Avenida';
    if (upper.includes('SAN MARTIN') || upper.includes('LA LOMA')) return 'Puma La Loma (San Martín)';
    if (upper.includes('COSTA')) return 'Puma Costa del Sol';
    if (upper.includes('CHALCHUAPA')) return 'Shell Chalchuapa';
    if (upper.includes('MIRAFLORES')) return 'Puma Miraflores';
    return defaultTitulo;
};

router.get('/operaciones/estaciones', authenticateToken, requirePermission(pedidosViewPerms), async (req, res) => {
    try {
        const externalDb = await getExternalDb();
        let rows = [];
        if (externalDb) {
            // Omitir Puma El Desvío (004, inactiva)
            const [dbRows] = await externalDb.query("SELECT id_empresa, titulo FROM web_consolidado WHERE grupo = 'ESTACION' AND id_empresa != '004' ORDER BY orden");
            rows = (dbRows || []).map(r => ({
                id_empresa: r.id_empresa,
                titulo: getCleanStationName(r.id_empresa, r.titulo).toUpperCase()
            }));
        }
        const existingIds = new Set(rows.map(r => String(r.id_empresa)));
        OFFICIAL_ESTACIONES.forEach(st => {
            if (!existingIds.has(st.id_empresa)) {
                rows.push({
                    id_empresa: st.id_empresa,
                    titulo: st.titulo.toUpperCase()
                });
                existingIds.add(st.id_empresa);
            }
        });
        res.json(rows);
    } catch (error) { 
        sendSafeError(res, error, 'Error al consultar estaciones'); 
    }
});

router.get('/operaciones/fecha-servidor', authenticateToken, requirePermission(pedidosViewPerms), async (req, res) => {
    try {
        const accountingDb = await getAccountingDb().catch(() => null);
        if (accountingDb) {
            const [saasRows] = await accountingDb.query("SELECT DATE_FORMAT(MAX(fecha_turno), '%Y-%m-%d') as fecha_servidor FROM gas_station_closeouts WHERE estado = 'cerrado' AND branch_id != 12");
            if (saasRows[0]?.fecha_servidor) {
                return res.json({ fecha_servidor: saasRows[0].fecha_servidor });
            }
        }
        const externalDb = await getExternalDb();
        const [rows] = await externalDb.query("SELECT MAX(fecha) as fecha_servidor FROM lecturas_tanque");
        res.json({ fecha_servidor: rows[0]?.fecha_servidor || null });
    } catch (error) { 
        sendSafeError(res, error, 'Error al consultar fecha del servidor'); 
    }
});

const SV_TIMEZONE = 'America/El_Salvador';

function formatDateYMD(val) {
    if (!val) return null;
    if (val instanceof Date && !isNaN(val.getTime())) {
        return val.toISOString().split('T')[0];
    }
    const str = String(val).trim();
    const match = str.match(/^(\d{4}-\d{2}-\d{2})/);
    return match ? match[1] : null;
}

function addDaysYMD(ymd, deltaDays) {
    const clean = formatDateYMD(ymd);
    if (!clean) return null;
    const [y, m, d] = clean.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + deltaDays, 12, 0, 0));
    return dt.toISOString().split('T')[0];
}

function getElSalvadorTodayYMD(now = new Date()) {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: SV_TIMEZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).format(now);
}

/**
 * Formatea una marca de tiempo DATETIME/TIMESTAMP almacenada en hora local SV
 * (devuelta como 'YYYY-MM-DD HH:mm:ss' por DATE_FORMAT) sin aplicar un segundo desfase UTC.
 */
function formatSqlDateTimeSV(val) {
    if (!val) return null;
    let raw = '';
    if (val instanceof Date && !isNaN(val.getTime())) {
        const y = val.getUTCFullYear();
        const mo = String(val.getUTCMonth() + 1).padStart(2, '0');
        const d = String(val.getUTCDate()).padStart(2, '0');
        const h = String(val.getUTCHours()).padStart(2, '0');
        const mi = String(val.getUTCMinutes()).padStart(2, '0');
        const s = String(val.getUTCSeconds()).padStart(2, '0');
        raw = `${y}-${mo}-${d} ${h}:${mi}:${s}`;
    } else {
        raw = String(val).trim().replace('T', ' ').replace(/\.\d+Z?$/, '').replace(/Z$/, '');
    }
    const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})[ ](\d{2}):(\d{2})(?::(\d{2}))?/);
    if (!m) return null;
    const [, year, month, day, hourStr, minute, sec = '00'] = m;
    const hour24 = Number(hourStr);
    const ampm = hour24 >= 12 ? 'PM' : 'AM';
    const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
    const hora = `${String(hour12).padStart(2, '0')}:${minute} ${ampm}`;
    const fecha = `${day}/${month}/${year}`;
    return {
        iso: `${year}-${month}-${day} ${hourStr}:${minute}:${sec}`,
        fecha,
        hora,
        label: `${fecha} • ${hora}`
    };
}

router.get('/operaciones/fecha-servidor-global', authenticateToken, requirePermission(pedidosViewPerms), async (req, res) => {
    try {
        const fechaActual = getElSalvadorTodayYMD();
        const fechaAyer = addDaysYMD(fechaActual, -1);
        res.json({ fecha_actual: fechaActual, fecha_ayer: fechaAyer });
    } catch (error) { 
        sendSafeError(res, error, 'Error al consultar fecha global del servidor'); 
    }
});

async function resolveStationBranchId(accountingDb, id_empresa) {
    if (!id_empresa) return null;
    const cleanId = String(id_empresa).trim();
    if (cleanId === '016' || cleanId === '7' || cleanId === '12') return 7; // Inversiones LIL - Shell Poliedro
    const matched = OFFICIAL_ESTACIONES.find(s => s.id_empresa === cleanId || String(s.branch_id) === cleanId);
    if (matched) return matched.branch_id;
    if (!accountingDb) return null;
    try {
        const [settings] = await accountingDb.query('SELECT branch_id FROM gas_station_settings WHERE setting_key = ? AND setting_value = ? AND branch_id != 12 ORDER BY company_id ASC LIMIT 1', ['rrs_id_empresa', cleanId]);
        if (settings.length) return settings[0].branch_id;
        const parsed = parseInt(cleanId, 10);
        if (!isNaN(parsed)) {
            const [b] = await accountingDb.query('SELECT id FROM branches WHERE id = ? LIMIT 1', [parsed]);
            if (b.length) return b[0].id;
        }
    } catch (e) {
        console.warn('Error resolviendo branch_id para estación', id_empresa, e.message);
    }
    return null;
}

async function fetchTankReadings(id_empresa, fecha, externalDb, accountingDb) {
    // 1. Prioridad: nuevo sistema SaaS (accountingDb - Inversiones LIL branch_id=7 para Shell Poliedro)
    if (accountingDb) {
        try {
            const branchId = await resolveStationBranchId(accountingDb, id_empresa);
            if (branchId) {
                const [closeoutRows] = await accountingDb.query(`
                    SELECT id, branch_id,
                           DATE_FORMAT(fecha_turno, '%Y-%m-%d') as fecha_turno,
                           numero_turno,
                           DATE_FORMAT(COALESCE(updated_at, closed_at, created_at), '%Y-%m-%d %H:%i:%s') as fecha_hora_datos,
                           DATE_FORMAT(COALESCE(closed_at, created_at), '%Y-%m-%d %H:%i:%s') as fecha_hora_cierre
                    FROM gas_station_closeouts 
                    WHERE branch_id = ? AND estado = 'cerrado'
                    ORDER BY fecha_turno DESC, numero_turno DESC 
                    LIMIT 1
                `, [branchId]);

                if (closeoutRows.length) {
                    const closeout = closeoutRows[0];
                    const [tanks] = await accountingDb.query(`
                        SELECT 
                            t.codigo as id_tanque,
                            COALESCE(tr.lectura_actual, 0) as lectura,
                            t.capacidad,
                            t.reserva,
                            CASE 
                                WHEN t.tipo_combustible = 4 OR t.descripcion LIKE '%Ion%' THEN 'I'
                                WHEN t.tipo_combustible = 3 OR t.descripcion LIKE '%Diesel%' THEN 'D'
                                WHEN t.tipo_combustible = 2 OR t.descripcion LIKE '%Super%' THEN 'S'
                                WHEN t.tipo_combustible = 1 OR t.descripcion LIKE '%Regular%' THEN 'R'
                                ELSE 'D'
                            END as tipo_combustible
                        FROM gas_station_tanks t
                        LEFT JOIN gas_station_closeout_tank_readings tr ON t.id = tr.tank_id AND tr.closeout_id = ?
                        WHERE t.branch_id = ?
                        ORDER BY t.codigo
                    `, [closeout.id, branchId]);

                    if (tanks && tanks.length > 0) {
                        const normalizedTanks = tanks.map(t => {
                            const rVal = Number(t.reserva || 0);
                            if (rVal === 0 && branchId === 7) {
                                return { ...t, reserva: POLIEDRO_RESERVA_FALLBACK[t.tipo_combustible] || 0 };
                            }
                            return t;
                        });
                        const effectiveDate = closeout.fecha_turno instanceof Date 
                            ? closeout.fecha_turno.toISOString().split('T')[0] 
                            : String(closeout.fecha_turno || fecha).split('T')[0];
                        const dtDatos = formatSqlDateTimeSV(closeout.fecha_hora_datos);
                        const dtCierre = formatSqlDateTimeSV(closeout.fecha_hora_cierre);
                        return {
                            fecha: effectiveDate,
                            turno: closeout.numero_turno,
                            fecha_hora_datos: dtDatos?.iso || null,
                            fecha_hora_label: dtDatos?.label || null,
                            hora_datos: dtDatos?.hora || null,
                            fecha_hora_cierre: dtCierre?.iso || null,
                            fecha_hora_cierre_label: dtCierre?.label || null,
                            inventario: normalizedTanks
                        };
                    }
                }
            }
        } catch (saasErr) {
            console.warn('SaaS datos-tanque warning:', saasErr.message);
        }
    }

    // 2. Fallback a base heredada (externalDb)
    if (externalDb) {
        try {
            const maxFechaQ = `SELECT MAX(fecha) as last_date FROM lecturas_tanque WHERE id_empresa = ? AND fecha <= ?`;
            const [maxRows] = await externalDb.query(maxFechaQ, [id_empresa, fecha]);
            let targetDate = fecha;
            if (maxRows.length && maxRows[0].last_date) {
                targetDate = maxRows[0].last_date;
                if (targetDate instanceof Date) { targetDate = targetDate.toISOString().split('T')[0]; }
            }
            const query = `
                SELECT 
                    b.id_producto AS id_tanque, 
                    SUM(b.lectura) AS lectura, 
                    SUM(
                        CASE 
                            WHEN a.id_empresa = '008' AND (b.descripcion LIKE '%DIESEL%' OR (a.id LIKE '%-T' AND b.codigo_producto = '03')) THEN 5000
                            WHEN a.id_empresa = '008' AND (b.descripcion LIKE '%SUPER%' OR (a.id LIKE '%-T' AND b.codigo_producto = '01')) THEN 3000
                            WHEN a.id_empresa = '008' AND (b.descripcion LIKE '%REGULAR%' OR (a.id LIKE '%-T' AND b.codigo_producto = '02')) THEN 
                                IF(a.id LIKE '%-T', 6000, c.capacidad)
                            ELSE COALESCE(c.capacidad, 0)
                        END
                    ) AS capacidad, 
                    SUM(
                        CASE 
                            WHEN a.id_empresa = '008' AND (b.descripcion LIKE '%DIESEL%' OR (a.id LIKE '%-T' AND b.codigo_producto = '03')) THEN 86
                            WHEN a.id_empresa = '008' AND (b.descripcion LIKE '%SUPER%' OR (a.id LIKE '%-T' AND b.codigo_producto = '01')) THEN 86
                            WHEN a.id_empresa = '008' AND (b.descripcion LIKE '%REGULAR%' OR (a.id LIKE '%-T' AND b.codigo_producto = '02')) THEN 
                                IF(a.id LIKE '%-T', 105, c.galones_reserva)
                            ELSE COALESCE(c.galones_reserva, 0)
                        END
                    ) AS reserva, 
                    CASE 
                        WHEN a.id_empresa = '008' THEN 
                            CASE 
                                WHEN b.descripcion LIKE '%DIESEL%' OR (a.id LIKE '%-T' AND b.codigo_producto = '03') THEN 'D'
                                WHEN b.descripcion LIKE '%SUPER%' OR (a.id LIKE '%-T' AND b.codigo_producto = '01') THEN 'S'
                                WHEN b.descripcion LIKE '%REGULAR%' OR (a.id LIKE '%-T' AND b.codigo_producto = '02') THEN 'R'
                                ELSE IF(c.tipo_combustible='M','I',c.tipo_combustible)
                            END
                        ELSE IF(c.tipo_combustible='M','I',c.tipo_combustible)
                    END AS tipo_combustible
                FROM lecturas_tanque a 
                INNER JOIN (
                    SELECT id_empresa, fecha, MAX(turno) as max_turno 
                    FROM lecturas_tanque 
                    WHERE id_empresa = ? AND fecha = ?
                    GROUP BY id_empresa, fecha
                ) m ON a.id_empresa = m.id_empresa AND a.fecha = m.fecha AND a.turno = m.max_turno
                INNER JOIN detalle_lecturas_tanque b ON a.id = b.id_lectura AND a.id_empresa = b.id_empresa 
                LEFT JOIN tanques c ON b.codigo_producto = c.id AND b.id_empresa = c.id_empresa 
                WHERE a.id_empresa = ? AND a.fecha = ?
                GROUP BY 
                    CASE 
                        WHEN a.id_empresa = '008' THEN 
                            CASE 
                                WHEN b.descripcion LIKE '%DIESEL%' OR (a.id LIKE '%-T' AND b.codigo_producto = '03') THEN 'D'
                                WHEN b.descripcion LIKE '%SUPER%' OR (a.id LIKE '%-T' AND b.codigo_producto = '01') THEN 'S'
                                WHEN b.descripcion LIKE '%REGULAR%' OR (a.id LIKE '%-T' AND b.codigo_producto = '02') THEN 'R'
                                ELSE IF(c.tipo_combustible='M','I',c.tipo_combustible)
                            END
                        ELSE IF(c.tipo_combustible='M','I',c.tipo_combustible)
                    END
            `;
            const [rows] = await externalDb.query(query, [id_empresa, targetDate, id_empresa, targetDate]);
            return { fecha: targetDate, inventario: rows || [] };
        } catch (extErr) {
            console.warn('ExternalDb datos-tanque warning:', extErr.message);
        }
    }

    return { fecha: fecha, inventario: [] };
}

function aggregateTankHistoryRows(rawRows = []) {
    const fuelKeys = ['D', 'R', 'S', 'I'];
    const emptyFuelMap = () => ({ D: 0, R: 0, S: 0, I: 0 });
    const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

    const dayMap = new Map();

    for (const row of rawRows || []) {
        const fecha = formatDateYMD(row?.fecha);
        if (!fecha) continue;
        const tipo = String(row?.tipo_combustible || '').trim().toUpperCase();
        if (!fuelKeys.includes(tipo)) continue;
        const turnoNum = parseInt(row?.turno, 10) || 1;

        if (!dayMap.has(fecha)) {
            dayMap.set(fecha, new Map());
        }
        const turnoMap = dayMap.get(fecha);
        if (!turnoMap.has(turnoNum)) {
            const dt = formatSqlDateTimeSV(row?.fecha_hora_datos);
            turnoMap.set(turnoNum, {
                fecha,
                turno: turnoNum,
                hora_datos: dt?.hora || null,
                fecha_hora_label: dt?.label || null,
                inventario: emptyFuelMap(),
                inicial: emptyFuelMap(),
                recarga: emptyFuelMap(),
                consumo: emptyFuelMap(),
                capacidad: emptyFuelMap(),
                reserva: emptyFuelMap()
            });
        }

        const shift = turnoMap.get(turnoNum);
        shift.inventario[tipo] = round2(shift.inventario[tipo] + (Number(row?.lectura_actual) || 0));
        shift.inicial[tipo] = round2(shift.inicial[tipo] + (Number(row?.lectura_anterior) || 0));
        shift.recarga[tipo] = round2(shift.recarga[tipo] + (Number(row?.recarga) || 0));
        shift.consumo[tipo] = round2(shift.consumo[tipo] + (Number(row?.diferencia) || 0));
        shift.capacidad[tipo] = round2(shift.capacidad[tipo] + (Number(row?.capacidad) || 0));
        shift.reserva[tipo] = round2(shift.reserva[tipo] + (Number(row?.reserva) || 0));
        if (!shift.hora_datos && row?.fecha_hora_datos) {
            const dt = formatSqlDateTimeSV(row.fecha_hora_datos);
            shift.hora_datos = dt?.hora || null;
            shift.fecha_hora_label = dt?.label || null;
        }
    }

    const sortedDates = Array.from(dayMap.keys()).sort((a, b) => b.localeCompare(a));

    return sortedDates.map((fecha) => {
        const turnoMap = dayMap.get(fecha);
        const turnosAsc = Array.from(turnoMap.values())
            .sort((a, b) => a.turno - b.turno)
            .map((s) => ({
                ...s,
                total_galones: round2(s.inventario.D + s.inventario.R + s.inventario.S + s.inventario.I),
                total_recarga: round2(s.recarga.D + s.recarga.R + s.recarga.S + s.recarga.I)
            }));

        const firstShift = turnosAsc[0];
        const lastShift = turnosAsc[turnosAsc.length - 1];
        const recargaDia = emptyFuelMap();
        const consumoDia = emptyFuelMap();

        for (const s of turnosAsc) {
            for (const k of fuelKeys) {
                recargaDia[k] = round2(recargaDia[k] + s.recarga[k]);
                consumoDia[k] = round2(consumoDia[k] + s.consumo[k]);
            }
        }

        return {
            fecha,
            ultimo_turno: lastShift.turno,
            turnos_count: turnosAsc.length,
            hora_datos: lastShift.hora_datos,
            fecha_hora_label: lastShift.fecha_hora_label,
            inventario: { ...lastShift.inventario },
            inicial: { ...firstShift.inicial },
            recarga: recargaDia,
            consumo: consumoDia,
            capacidad: { ...lastShift.capacidad },
            total_galones: lastShift.total_galones,
            total_recarga: round2(recargaDia.D + recargaDia.R + recargaDia.S + recargaDia.I),
            turnos: turnosAsc
        };
    });
}

async function fetchTankInventoryHistory(id_empresa, { desde = null, hasta = null, dias = 15 } = {}, externalDb = null, accountingDb = null) {
    const hoySV = getElSalvadorTodayYMD();
    const safeDias = Math.min(90, Math.max(1, parseInt(dias, 10) || 15));
    let hastaYMD = formatDateYMD(hasta) || hoySV;
    let desdeYMD = formatDateYMD(desde) || addDaysYMD(hastaYMD, -(safeDias - 1));

    if (desdeYMD > hastaYMD) {
        const tmp = desdeYMD;
        desdeYMD = hastaYMD;
        hastaYMD = tmp;
    }

    // Limitar ventana máxima a 90 días para proteger rendimiento en BD
    const minAllowedDesde = addDaysYMD(hastaYMD, -89);
    if (desdeYMD < minAllowedDesde) {
        desdeYMD = minAllowedDesde;
    }

    // 1. Prioridad: sistema SaaS (gas_station_closeouts + gas_station_closeout_tank_readings)
    if (accountingDb) {
        try {
            const branchId = await resolveStationBranchId(accountingDb, id_empresa);
            if (branchId) {
                const [rows] = await accountingDb.query(`
                    SELECT
                        DATE_FORMAT(c.fecha_turno, '%Y-%m-%d') AS fecha,
                        c.numero_turno AS turno,
                        DATE_FORMAT(COALESCE(c.updated_at, c.closed_at, c.created_at), '%Y-%m-%d %H:%i:%s') AS fecha_hora_datos,
                        CASE
                            WHEN t.tipo_combustible = 4 OR t.descripcion LIKE '%Ion%' THEN 'I'
                            WHEN t.tipo_combustible = 3 OR t.descripcion LIKE '%Diesel%' THEN 'D'
                            WHEN t.tipo_combustible = 2 OR t.descripcion LIKE '%Super%' THEN 'S'
                            WHEN t.tipo_combustible = 1 OR t.descripcion LIKE '%Regular%' THEN 'R'
                            ELSE 'D'
                        END AS tipo_combustible,
                        COALESCE(tr.lectura_anterior, 0) AS lectura_anterior,
                        COALESCE(tr.recarga, 0) AS recarga,
                        COALESCE(tr.lectura_actual, 0) AS lectura_actual,
                        COALESCE(tr.diferencia, 0) AS diferencia,
                        COALESCE(t.capacidad, 0) AS capacidad,
                        COALESCE(t.reserva, 0) AS reserva
                    FROM gas_station_closeouts c
                    INNER JOIN gas_station_closeout_tank_readings tr ON tr.closeout_id = c.id
                    INNER JOIN gas_station_tanks t ON t.id = tr.tank_id
                    WHERE c.branch_id = ?
                      AND c.estado = 'cerrado'
                      AND c.fecha_turno BETWEEN ? AND ?
                    ORDER BY c.fecha_turno DESC, CAST(c.numero_turno AS UNSIGNED) ASC, t.codigo ASC
                `, [branchId, desdeYMD, hastaYMD]);

                if (rows && rows.length > 0) {
                    const diasAgg = aggregateTankHistoryRows(rows);
                    return {
                        id_empresa: String(id_empresa),
                        fuente: 'saas',
                        desde: desdeYMD,
                        hasta: hastaYMD,
                        dias_con_datos: diasAgg.length,
                        dias: diasAgg
                    };
                }
            }
        } catch (saasErr) {
            console.warn('SaaS historial-inventario warning:', saasErr.message);
        }
    }

    // 2. Fallback: base heredada (externalDb - lecturas_tanque)
    if (externalDb) {
        try {
            const [rows] = await externalDb.query(`
                SELECT
                    DATE_FORMAT(a.fecha, '%Y-%m-%d') AS fecha,
                    a.turno AS turno,
                    DATE_FORMAT(a.fec_copia, '%Y-%m-%d %H:%i:%s') AS fecha_hora_datos,
                    CASE
                        WHEN a.id_empresa = '008' THEN
                            CASE
                                WHEN b.descripcion LIKE '%DIESEL%' OR (a.id LIKE '%-T' AND b.codigo_producto = '03') THEN 'D'
                                WHEN b.descripcion LIKE '%SUPER%' OR (a.id LIKE '%-T' AND b.codigo_producto = '01') THEN 'S'
                                WHEN b.descripcion LIKE '%REGULAR%' OR (a.id LIKE '%-T' AND b.codigo_producto = '02') THEN 'R'
                                ELSE IF(c.tipo_combustible='M','I',c.tipo_combustible)
                            END
                        ELSE IF(c.tipo_combustible='M','I',c.tipo_combustible)
                    END AS tipo_combustible,
                    COALESCE(b.anterior, 0) AS lectura_anterior,
                    COALESCE(b.recarga, 0) AS recarga,
                    COALESCE(b.lectura, 0) AS lectura_actual,
                    COALESCE(b.diferencia, 0) AS diferencia,
                    COALESCE(c.capacidad, 0) AS capacidad,
                    COALESCE(c.galones_reserva, 0) AS reserva
                FROM lecturas_tanque a
                INNER JOIN detalle_lecturas_tanque b ON a.id = b.id_lectura AND a.id_empresa = b.id_empresa
                LEFT JOIN tanques c ON b.codigo_producto = c.id AND b.id_empresa = c.id_empresa
                WHERE a.id_empresa = ?
                  AND a.fecha BETWEEN ? AND ?
                ORDER BY a.fecha DESC, a.turno ASC
            `, [id_empresa, desdeYMD, hastaYMD]);

            if (rows && rows.length > 0) {
                const diasAgg = aggregateTankHistoryRows(rows);
                return {
                    id_empresa: String(id_empresa),
                    fuente: 'external',
                    desde: desdeYMD,
                    hasta: hastaYMD,
                    dias_con_datos: diasAgg.length,
                    dias: diasAgg
                };
            }
        } catch (extErr) {
            console.warn('ExternalDb historial-inventario warning:', extErr.message);
        }
    }

    return {
        id_empresa: String(id_empresa),
        fuente: 'none',
        desde: desdeYMD,
        hasta: hastaYMD,
        dias_con_datos: 0,
        dias: []
    };
}

async function fetchPromedios(id_empresa, fecha, externalDb, accountingDb, options = {}) {
    const agg = { D: 0, R: 0, S: 0, I: 0 };
    const now = options.now instanceof Date ? options.now : new Date();
    const hoySV = getElSalvadorTodayYMD(now);
    const ayerSV = addDaysYMD(hoySV, -1);
    const requestedYMD = formatDateYMD(fecha);
    // ADM-0014: Nunca incluir el día calendario en curso (hoySV) en el promedio móvil de 7 días.
    // Los turnos parciales de madrugada (Turno 1) reducían artificialmente el promedio diario ~15%
    // al desplazar la ventana de 7 días completos a 6 días completos + 1 turno parcial.
    const maxAllowedCompleteDate = (requestedYMD && requestedYMD < hoySV) ? requestedYMD : ayerSV;

    // 1. Prioridad: nuevo sistema SaaS (accountingDb)
    if (accountingDb) {
        try {
            const branchId = await resolveStationBranchId(accountingDb, id_empresa);
            if (branchId) {
                const [maxRows] = await accountingDb.query(
                    "SELECT DATE_FORMAT(MAX(fecha_turno), '%Y-%m-%d') as max_fecha FROM gas_station_closeouts WHERE branch_id = ? AND estado = 'cerrado' AND fecha_turno <= ?",
                    [branchId, maxAllowedCompleteDate]
                );
                let rawRef = formatDateYMD(maxRows[0]?.max_fecha);
                if (!rawRef) {
                    const [fallbackMax] = await accountingDb.query(
                        "SELECT DATE_FORMAT(MAX(fecha_turno), '%Y-%m-%d') as max_fecha FROM gas_station_closeouts WHERE branch_id = ? AND estado = 'cerrado'",
                        [branchId]
                    );
                    rawRef = formatDateYMD(fallbackMax[0]?.max_fecha) || maxAllowedCompleteDate;
                }
                const dateHasta = rawRef;
                const dateDesde = addDaysYMD(dateHasta, -6);

                // Contar días operativos cerrados a nivel de estación (evita sobreestimar productos
                // de baja rotación como Ion Diesel si no tuvieron ventas en algún día de la ventana).
                const [daysRows] = await accountingDb.query(`
                    SELECT COUNT(DISTINCT fecha_turno) as dias_activos
                    FROM gas_station_closeouts
                    WHERE branch_id = ?
                      AND fecha_turno BETWEEN ? AND ?
                      AND estado = 'cerrado'
                `, [branchId, dateDesde, dateHasta]);
                const activeDays = Math.max(1, Number(daysRows[0]?.dias_activos || 0));

                const [rows] = await accountingDb.query(`
                    SELECT 
                        fecha,
                        tipo_combustible,
                        SUM(GREATEST(0, COALESCE(diferencia, 0))) as total_galones
                    FROM (
                        SELECT 
                            DATE_FORMAT(c.fecha_turno, '%Y-%m-%d') as fecha,
                            r.diferencia,
                            CASE 
                                WHEN p.tipo_combustible = 1 OR r.descripcion_producto LIKE '%REGULAR%' THEN 'R'
                                WHEN p.tipo_combustible = 2 OR r.descripcion_producto LIKE '%SUPER%' OR r.descripcion_producto LIKE '%V-POWER%' THEN 'S'
                                WHEN p.tipo_combustible = 4 OR r.descripcion_producto LIKE '%ION%' OR r.descripcion_producto LIKE '%ULSD%' THEN 'I'
                                WHEN p.tipo_combustible IN (3, 5) OR r.descripcion_producto LIKE '%DIESEL%' THEN 'D'
                                ELSE NULL
                            END as tipo_combustible
                        FROM gas_station_closeouts c
                        JOIN gas_station_closeout_readings r ON r.closeout_id = c.id
                        LEFT JOIN products p ON r.product_id = p.id
                        WHERE c.branch_id = ? 
                          AND c.fecha_turno BETWEEN ? AND ? 
                          AND c.estado = 'cerrado'
                    ) sub
                    WHERE tipo_combustible IS NOT NULL
                    GROUP BY fecha, tipo_combustible
                    ORDER BY fecha ASC
                `, [branchId, dateDesde, dateHasta]);

                const totalsByFuel = { D: 0, R: 0, S: 0, I: 0 };
                const dailyMap = new Map();
                let hasDailyRows = false;

                (rows || []).forEach(r => {
                    if (!['D', 'R', 'S', 'I'].includes(r.tipo_combustible)) return;
                    const gal = Number(r.total_galones || 0);
                    totalsByFuel[r.tipo_combustible] += gal;
                    if (r.fecha) {
                        hasDailyRows = true;
                        const dateKey = formatDateYMD(r.fecha) || String(r.fecha);
                        if (!dailyMap.has(dateKey)) {
                            dailyMap.set(dateKey, { fecha: dateKey, D: 0, R: 0, S: 0, I: 0 });
                        }
                        dailyMap.get(dateKey)[r.tipo_combustible] = Math.round((dailyMap.get(dateKey)[r.tipo_combustible] + gal) * 100) / 100;
                    }
                });

                let totalProm = 0;
                ['D', 'R', 'S', 'I'].forEach(k => {
                    const val = Math.round((totalsByFuel[k] / activeDays) * 100) / 100;
                    agg[k] = val;
                    totalProm += val;
                });

                if (totalProm > 0) {
                    const meta = {
                        fecha_desde: dateDesde,
                        fecha_hasta: dateHasta,
                        dias_activos: activeDays,
                        fuente: 'saas'
                    };
                    if (hasDailyRows) {
                        meta.desglose_diario = Array.from(dailyMap.values()).sort((a, b) => a.fecha.localeCompare(b.fecha));
                        meta.totales_ventana = Object.fromEntries(
                            Object.entries(totalsByFuel).map(([k, v]) => [k, Math.round(v * 100) / 100])
                        );
                    }
                    return {
                        ...agg,
                        meta
                    };
                }
            }
        } catch (saasErr) {
            console.warn('SaaS promedios warning:', saasErr.message);
        }
    }

    // 2. Fallback a base heredada (externalDb)
    if (externalDb) {
        try {
            const dates = [];
            for (let i = 0; i < 7; i++) {
                const ymd = addDaysYMD(maxAllowedCompleteDate, -i);
                const [year, month, day] = ymd.split('-');
                dates.push(`${day}/${month}/${year}`);
            }
            const query = `
               SELECT IF(a.id_empresa = '004' AND a.codigo_producto = '0007','I', LEFT(a.nom_producto,1)) AS tipo_combustible,
                      SUM(a.total)/7 as promedio
               FROM cierre_turno_lecturas a 
               INNER JOIN cierre_turno b ON a.id_cierre_turno = b.id AND a.id_empresa=b.id_empresa 
               WHERE a.id_empresa = ? AND b.fecha_turno IN (?)
               GROUP BY codigo_producto, a.id_empresa
            `;
            const [rows] = await externalDb.query(query, [id_empresa, dates]);
            (rows || []).forEach(r => {
                if (['D', 'R', 'S', 'I'].includes(r.tipo_combustible)) {
                    agg[r.tipo_combustible] = Math.round((agg[r.tipo_combustible] + Number(r.promedio || 0)) * 100) / 100;
                }
            });
            return {
                ...agg,
                meta: {
                    fecha_desde: addDaysYMD(maxAllowedCompleteDate, -6),
                    fecha_hasta: maxAllowedCompleteDate,
                    dias_activos: 7,
                    fuente: 'external'
                }
            };
        } catch (extErr) {
            console.warn('ExternalDb promedios warning:', extErr.message);
        }
    }

    return agg;
}

router.get('/operaciones/pedidos/datos-tanque/:id_empresa/:fecha', authenticateToken, requirePermission(pedidosViewPerms), async (req, res) => {
    try {
        const { id_empresa, fecha } = req.params;
        const externalDb = await getExternalDb().catch(() => null);
        const accountingDb = await getAccountingDb().catch(() => null);
        const data = await fetchTankReadings(id_empresa, fecha, externalDb, accountingDb);
        res.json(data);
    } catch (error) { 
        sendSafeError(res, error, 'Error al consultar datos de tanque'); 
    }
});

router.get('/operaciones/pedidos/historial-inventario/:id_empresa', authenticateToken, requirePermission(pedidosViewPerms), async (req, res) => {
    try {
        const { id_empresa } = req.params;
        const { desde, hasta, dias } = req.query || {};
        const externalDb = await getExternalDb().catch(() => null);
        const accountingDb = await getAccountingDb().catch(() => null);
        const history = await fetchTankInventoryHistory(
            id_empresa,
            { desde, hasta, dias },
            externalDb,
            accountingDb
        );
        res.json(history);
    } catch (error) {
        sendSafeError(res, error, 'Error al consultar historial de inventarios');
    }
});

router.get('/operaciones/pedidos/promedios/:id_empresa/:fecha', authenticateToken, requirePermission(pedidosViewPerms), async (req, res) => {
    try {
        const { id_empresa, fecha } = req.params;
        const externalDb = await getExternalDb().catch(() => null);
        const accountingDb = await getAccountingDb().catch(() => null);
        const promedios = await fetchPromedios(id_empresa, fecha, externalDb, accountingDb);
        res.json(promedios);
    } catch (error) { 
        sendSafeError(res, error, 'Error al consultar promedios de pedidos'); 
    }
});

// Asegurar columnas de viaje compartido en web_pedidos_temp
let sharedColsChecked = false;
async function ensureSharedColumns(db) {
    if (sharedColsChecked) return;
    try {
        await db.query("ALTER TABLE web_pedidos_temp ADD COLUMN id_estacion_compartida VARCHAR(50) NULL");
    } catch (e) { /* columna ya existe */ }
    try {
        await db.query("ALTER TABLE web_pedidos_temp ADD COLUMN id_pedido_compartido INT NULL");
    } catch (e) { /* columna ya existe */ }
    sharedColsChecked = true;
}

/**
 * Normalizes and filters scheduled orders without discounting physical tank refills.
 * Kept exported as reconcileScheduledOrdersWithRefills for backwards compatibility.
 */
function reconcileScheduledOrdersWithRefills(orders = [], hoySV, refillProfile = {}, options = {}) {
    void refillProfile;
    const minVisibleDate = options.minVisibleDate || hoySV;
    const isHistorical = Boolean(options.isHistorical);

    const sorted = [...(orders || [])].sort((a, b) => {
        const fa = formatDateYMD(a.fecha) || '';
        const fb = formatDateYMD(b.fecha) || '';
        if (fa !== fb) return fa.localeCompare(fb);
        return Number(a.id_pedido || a.id || 0) - Number(b.id_pedido || b.id || 0);
    });

    const result = [];
    for (const o of sorted) {
        const orderDate = formatDateYMD(o.fecha);
        if (!orderDate) continue;
        if (isHistorical) {
            if (orderDate <= minVisibleDate) continue;
        } else if (orderDate < minVisibleDate) {
            continue;
        }

        const d = Number(o.diesel || 0);
        const r = Number(o.regular || 0);
        const s = Number(o.super || 0);
        const i = Number(o.iondiesel || 0);

        result.push({
            ...o,
            fecha: orderDate,
            diesel: d,
            regular: r,
            super: s,
            iondiesel: i,
            pendiente_diesel: d,
            pendiente_regular: r,
            pendiente_super: s,
            pendiente_iondiesel: i,
            ya_descargado: false,
            descarga_parcial: false,
            nombre_estacion_compartida: getCleanStationName(o.id_estacion_compartida, o.nombre_estacion_compartida) || null
        });
    }

    return result;
}

async function fetchProgramadosEstacion(id_estacion, fechaParam, externalDb, accountingDb, options = {}) {
    void accountingDb;
    const now = options.now instanceof Date ? options.now : new Date();
    const hoySV = getElSalvadorTodayYMD(now);
    const ayerSV = addDaysYMD(hoySV, -1);
    const reqYMD = formatDateYMD(fechaParam);
    // ADM-0016: When querying current operations (fecha >= ayerSV, including when
    // Turno 1 today already closed and effectiveDate === hoySV), always include orders with fecha >= hoySV.
    const isHistorical = Boolean(reqYMD && reqYMD < ayerSV);
    const sqlMinDate = isHistorical ? reqYMD : hoySV;
    const sqlOp = isHistorical ? '>' : '>=';

    const query = `
        SELECT t.fecha, t.numero, t.diesel, t.regular, t.super, t.iondiesel,
               IFNULL(t.id_carrier_local, t.id_transportista) as id_transportista,
               IFNULL(t.id_tanker_local, t.id_calibracion_diesel) as id_calibracion_diesel,
               t.id as id_pedido,
               t.id_estacion_compartida,
               t.id_pedido_compartido,
               e2.titulo as nombre_estacion_compartida,
               t2.diesel as diesel_compartido,
               t2.regular as regular_compartido,
               t2.super as super_compartido,
               t2.iondiesel as iondiesel_compartido
        FROM web_pedidos_temp t
        LEFT JOIN web_consolidado e2 ON t.id_estacion_compartida = e2.id_empresa AND e2.grupo = 'ESTACION'
        LEFT JOIN web_pedidos_temp t2 ON t.id_pedido_compartido = t2.id
        WHERE t.id_estacion = ? AND t.fecha ${sqlOp} ?
        ORDER BY t.fecha ASC, t.id ASC
    `;
    const [rows] = await externalDb.query(query, [id_estacion, sqlMinDate]);

    return reconcileScheduledOrdersWithRefills(rows || [], hoySV, {}, {
        minVisibleDate: isHistorical ? reqYMD : hoySV,
        isHistorical
    });
}

router.get('/operaciones/pedidos/programados/:id_estacion/:fecha', authenticateToken, requirePermission(pedidosViewPerms), async (req, res) => {
    try {
        const { id_estacion, fecha } = req.params;
        const externalDb = await getExternalDb();
        const accountingDb = await getAccountingDb().catch(() => null);
        await ensureSharedColumns(externalDb);
        const enriched = await fetchProgramadosEstacion(id_estacion, fecha, externalDb, accountingDb);
        res.json(enriched);
    } catch (error) { 
        sendSafeError(res, error, 'Error al consultar pedidos programados'); 
    }
});

router.get('/operaciones/pedidos-programados/consolidado', authenticateToken, requirePermission(pedidosViewPerms), async (req, res) => {
    try {
        const externalDb = await getExternalDb();
        const localDb = getDb();
        await ensureSharedColumns(externalDb);

        // Fetch carriers and tankers from local DB for human-readable labels
        let carrierMap = {};
        let tankerMap = {};
        try {
            const [carriers] = await localDb.query("SELECT id, COALESCE(NULLIF(TRIM(description), ''), code) AS name FROM carriers");
            const [tankers] = await localDb.query('SELECT id, code AS plate FROM tankers');
            carrierMap = Object.fromEntries(carriers.map(c => [c.id, c.name]));
            tankerMap = Object.fromEntries(tankers.map(t => [t.id, t.plate]));
        } catch (e) {
            console.warn('Error preloading carriers/tankers:', e.message);
        }

        // Fechas oficiales en zona horaria America/El_Salvador
        const fechaActual = getElSalvadorTodayYMD();
        const fechaAyer = addDaysYMD(fechaActual, -1);

        // Stations: excluir Puma El Desvío (004, inactiva) y garantizar Shell Poliedro (016)
        const [dbEstaciones] = await externalDb.query("SELECT id_empresa, titulo FROM web_consolidado WHERE grupo = 'ESTACION' AND id_empresa != '004' ORDER BY orden");
        let estaciones = (dbEstaciones || []).map(r => ({
            id_empresa: r.id_empresa,
            titulo: getCleanStationName(r.id_empresa, r.titulo)
        }));
        const existingIds = new Set(estaciones.map(r => String(r.id_empresa)));
        OFFICIAL_ESTACIONES.forEach(st => {
            if (!existingIds.has(st.id_empresa)) {
                estaciones.push({
                    id_empresa: st.id_empresa,
                    titulo: st.titulo
                });
                existingIds.add(st.id_empresa);
            }
        });

        const accountingDb = await getAccountingDb().catch(() => null);

        // Compute rows for each station in parallel
        const rows = await Promise.all(estaciones.map(async (est) => {
            const [reconciledOrders, tanquesData, promedios] = await Promise.all([
                fetchProgramadosEstacion(est.id_empresa, fechaActual, externalDb, accountingDb),
                fetchTankReadings(est.id_empresa, fechaAyer, externalDb, accountingDb),
                fetchPromedios(est.id_empresa, fechaAyer, externalDb, accountingDb)
            ]);

            const sumProg = { D: 0, R: 0, S: 0, I: 0 };
            const enrichedOrders = reconciledOrders.map(o => {
                const d = Number(o.diesel || 0);
                const r = Number(o.regular || 0);
                const s = Number(o.super || 0);
                const i = Number(o.iondiesel || 0);
                sumProg.D += d;
                sumProg.R += r;
                sumProg.S += s;
                sumProg.I += i;
                return {
                    id_pedido: o.id_pedido,
                    fecha: o.fecha,
                    numero: o.numero || '',
                    diesel: d,
                    regular: r,
                    super: s,
                    iondiesel: i,
                    pendiente_diesel: d,
                    pendiente_regular: r,
                    pendiente_super: s,
                    pendiente_iondiesel: i,
                    ya_descargado: false,
                    descarga_parcial: false,
                    total_galones: d + r + s + i,
                    transportista_nombre: carrierMap[o.id_transportista] || 'Sin asignar',
                    pipa_placa: tankerMap[o.id_calibracion_diesel] || 'Sin asignar',
                    nombre_estacion_compartida: o.nombre_estacion_compartida || null
                };
            });

            const tanques = tanquesData.inventario || [];
            const refTankDate = formatDateYMD(tanquesData.fecha) || fechaAyer;

            const getInv = (tipo) => {
                const items = tanques.filter(t => t.tipo_combustible === tipo);
                return items.reduce((acc, curr) => ({
                    capacidad: acc.capacidad + Number(curr.capacidad || 0),
                    reserva: acc.reserva + Number(curr.reserva || 0),
                    lectura: acc.lectura + Number(curr.lectura || 0)
                }), { capacidad: 0, reserva: 0, lectura: 0 });
            };

            const calcType = (tipo) => {
                const tk = getInv(tipo);
                const prom = Number(promedios[tipo] || 0);
                const prog = Number(sumProg[tipo] || 0);
                let durDias = 0;
                if (prom > 0) {
                    durDias = Math.max(0, (tk.lectura + prog - tk.reserva) / prom);
                }
                durDias = Math.round(durDias * 10) / 10;

                let nivel = 0;
                if (tk.capacidad > 0) {
                    nivel = Math.round(((tk.lectura + prog) / tk.capacidad) * 100);
                }

                let fechaStr = "";
                const proj = projectDurationEndDate({
                    baseDate: refTankDate,
                    duracionDias: durDias,
                    turno: tanquesData.turno,
                    fechaHoraCierre: tanquesData.fecha_hora_cierre || tanquesData.fecha_hora_datos || tanquesData.hora_datos,
                    todayDate: fechaActual
                });
                if (proj.endDate) {
                    const [yyyy, mm, dd] = proj.endDate.split('-');
                    fechaStr = `${dd}/${mm}/${yyyy} (${proj.dayName.toLowerCase()})`;
                }

                return {
                    durDias,
                    durDiasRedondeados: proj.durDiasRedondeados,
                    fechaStr,
                    inventario: tk.lectura,
                    capacidad: tk.capacidad,
                    reserva: tk.reserva,
                    promedio: prom,
                    programado: prog,
                    nivel
                };
            };

            const D = calcType('D');
            const I = calcType('I');
            const R = calcType('R');
            const S = calcType('S');

            const totalPedido = sumProg.D + sumProg.I + sumProg.R + sumProg.S;
            const pendingCount = enrichedOrders.length;

            return {
                id_empresa: est.id_empresa,
                estacion: est.titulo,
                fecha_lectura: refTankDate,
                turno_lectura: tanquesData.turno || null,
                promedio_ventana: promedios.meta || null,
                pedido_diesel: sumProg.D,
                pedido_diesel_ion: sumProg.I,
                pedido_regular: sumProg.R,
                pedido_super: sumProg.S,
                total_pedido: totalPedido,
                d_d: D.durDias,
                d_i: I.durDias,
                d_r: R.durDias,
                d_s: S.durDias,
                fecha_diesel: D.fechaStr,
                fecha_diesel_ion: I.fechaStr,
                fecha_regular: R.fechaStr,
                fecha_super: S.fechaStr,
                tanques_detalle: { D, I, R, S },
                pedidos: enrichedOrders,
                pedidos_count: pendingCount
            };
        }));

        // Totals
        const totales = {
            pedido_diesel: rows.reduce((s, r) => s + r.pedido_diesel, 0),
            pedido_diesel_ion: rows.reduce((s, r) => s + r.pedido_diesel_ion, 0),
            pedido_regular: rows.reduce((s, r) => s + r.pedido_regular, 0),
            pedido_super: rows.reduce((s, r) => s + r.pedido_super, 0),
            total_general: rows.reduce((s, r) => s + r.total_pedido, 0),
            total_pedidos_activos: rows.reduce((s, r) => s + r.pedidos_count, 0)
        };

        res.json({
            fecha_actual: fechaActual,
            fecha_corte: fechaAyer,
            timestamp: new Date().toISOString(),
            estaciones: rows,
            totales
        });
    } catch (error) {
        sendSafeError(res, error, 'Error al consultar consolidado de pedidos programados');
    }
});

// ---------------------------------------------------------------------------
// Planificador IA: Ajustes de escenario y Pedidos Directos a Cliente (DB local)
// ---------------------------------------------------------------------------
let plannerScenarioTableChecked = false;
async function ensurePlannerScenarioTable(localDb) {
    if (plannerScenarioTableChecked) return;
    await localDb.query(`
        CREATE TABLE IF NOT EXISTS planificador_escenario_items (
            id INT AUTO_INCREMENT PRIMARY KEY,
            item_type ENUM('station_override', 'direct_client') NOT NULL,
            action_type ENUM('upsert', 'skip') NOT NULL DEFAULT 'upsert',
            station_id VARCHAR(50) NULL,
            client_name VARCHAR(150) NULL,
            brand VARCHAR(30) NULL DEFAULT 'OTRA',
            delivery_date DATE NOT NULL,
            original_date DATE NULL,
            tanker_id INT NULL,
            carrier_id INT NULL,
            diesel DECIMAL(12,2) NOT NULL DEFAULT 0,
            regular DECIMAL(12,2) NOT NULL DEFAULT 0,
            super_gln DECIMAL(12,2) NOT NULL DEFAULT 0,
            iondiesel DECIMAL(12,2) NOT NULL DEFAULT 0,
            custom_cost DECIMAL(12,2) NULL,
            compartment_plan_json LONGTEXT NULL,
            notes VARCHAR(255) NULL,
            created_by VARCHAR(100) NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX idx_plan_delivery (delivery_date),
            INDEX idx_plan_type_station (item_type, station_id)
        )
    `);
    plannerScenarioTableChecked = true;
}

const VALID_PLANNER_BRANDS = new Set(['PUMA', 'SHELL', 'OTRA']);
const PLANNER_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function formatPlannerScenarioRow(row) {
    if (!row) return null;
    let compartmentPlan = null;
    if (row.compartment_plan_json) {
        try {
            const parsed = JSON.parse(row.compartment_plan_json);
            if (Array.isArray(parsed)) compartmentPlan = parsed;
        } catch {
            compartmentPlan = null;
        }
    }
    const diesel = Number(row.diesel) || 0;
    const regular = Number(row.regular) || 0;
    const superGln = Number(row.super_gln) || 0;
    const iondiesel = Number(row.iondiesel) || 0;
    return {
        id: row.id,
        item_type: row.item_type,
        action_type: row.action_type || 'upsert',
        station_id: row.station_id || null,
        client_name: row.client_name || null,
        brand: row.brand || 'OTRA',
        delivery_date: formatDateYMD(row.delivery_date) || '',
        original_date: formatDateYMD(row.original_date) || null,
        tanker_id: row.tanker_id !== null && row.tanker_id !== undefined ? Number(row.tanker_id) : null,
        carrier_id: row.carrier_id !== null && row.carrier_id !== undefined ? Number(row.carrier_id) : null,
        diesel,
        regular,
        super_gln: superGln,
        iondiesel,
        total_gallons: diesel + regular + superGln + iondiesel,
        custom_cost: row.custom_cost !== null && row.custom_cost !== undefined ? Number(row.custom_cost) : null,
        compartment_plan: compartmentPlan,
        notes: row.notes || '',
        created_by: row.created_by || '',
        created_at: row.created_at || null,
        updated_at: row.updated_at || null
    };
}

function validatePlannerScenarioPayload(body = {}) {
    const itemType = String(body.item_type || '').trim();
    if (itemType !== 'station_override' && itemType !== 'direct_client') {
        return { error: 'Tipo de ajuste inválido (station_override o direct_client).' };
    }

    let actionType = String(body.action_type || 'upsert').trim();
    if (itemType === 'direct_client') {
        actionType = 'upsert';
    } else if (actionType !== 'upsert' && actionType !== 'skip') {
        return { error: 'Acción inválida (upsert o skip).' };
    }

    const deliveryDate = formatDateYMD(body.delivery_date);
    if (!deliveryDate || !PLANNER_DATE_RE.test(deliveryDate)) {
        return { error: 'La fecha de descarga debe tener formato YYYY-MM-DD.' };
    }

    const rawOriginalDate = body.original_date ? formatDateYMD(body.original_date) : null;
    const originalDate = rawOriginalDate && PLANNER_DATE_RE.test(rawOriginalDate) ? rawOriginalDate : null;

    const toNonNeg = (v) => {
        const n = Number(v);
        return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
    };
    const diesel = actionType === 'skip' ? 0 : toNonNeg(body.diesel);
    const regular = actionType === 'skip' ? 0 : toNonNeg(body.regular);
    const superGln = actionType === 'skip' ? 0 : toNonNeg(body.super_gln ?? body.super);
    const iondiesel = actionType === 'skip' ? 0 : toNonNeg(body.iondiesel);
    const totalGallons = diesel + regular + superGln + iondiesel;

    const stationId = itemType === 'station_override' ? String(body.station_id || '').trim().slice(0, 50) : null;
    const clientName = itemType === 'direct_client' ? String(body.client_name || '').trim().slice(0, 150) : null;
    const rawBrand = String(body.brand || 'OTRA').trim().toUpperCase();
    const brand = VALID_PLANNER_BRANDS.has(rawBrand) ? rawBrand : 'OTRA';

    if (itemType === 'station_override' && !stationId) {
        return { error: 'Debe seleccionar una estación válida.' };
    }
    if (itemType === 'direct_client' && !clientName) {
        return { error: 'Debe ingresar el nombre del cliente o destino.' };
    }
    if (actionType === 'upsert' && totalGallons <= 0) {
        return { error: 'El pedido debe tener al menos un combustible con galones mayores a 0.' };
    }

    const tankerIdNum = Number(body.tanker_id);
    const tankerId = Number.isInteger(tankerIdNum) && tankerIdNum > 0 ? tankerIdNum : null;
    const carrierIdNum = Number(body.carrier_id);
    const carrierId = Number.isInteger(carrierIdNum) && carrierIdNum > 0 ? carrierIdNum : null;

    const customCostRaw = Number(body.custom_cost);
    const customCost = (body.custom_cost !== '' && body.custom_cost !== null && body.custom_cost !== undefined && Number.isFinite(customCostRaw) && customCostRaw > 0)
        ? Math.round(customCostRaw * 100) / 100
        : null;

    let compartmentPlanJson = null;
    if (actionType === 'upsert' && Array.isArray(body.compartment_plan) && body.compartment_plan.length > 0) {
        compartmentPlanJson = JSON.stringify(body.compartment_plan.slice(0, 24));
    }

    const notes = body.notes ? String(body.notes).trim().slice(0, 255) : null;

    return {
        data: {
            item_type: itemType,
            action_type: actionType,
            station_id: stationId,
            client_name: clientName,
            brand,
            delivery_date: deliveryDate,
            original_date: originalDate,
            tanker_id: tankerId,
            carrier_id: carrierId,
            diesel,
            regular,
            super_gln: superGln,
            iondiesel,
            custom_cost: customCost,
            compartment_plan_json: compartmentPlanJson,
            notes
        }
    };
}

router.get('/operaciones/planificador/ajustes', authenticateToken, requirePermission(pedidosViewPerms), async (req, res) => {
    try {
        const localDb = getDb();
        await ensurePlannerScenarioTable(localDb);
        const minDate = addDaysYMD(getElSalvadorTodayYMD(), -1);

        const [rows] = await localDb.query(`
            SELECT *
            FROM planificador_escenario_items
            WHERE delivery_date >= ?
            ORDER BY delivery_date ASC, id ASC
        `, [minDate]);

        const [clientRows] = await localDb.query(`
            SELECT DISTINCT TRIM(client_name) AS client_name
            FROM planificador_escenario_items
            WHERE item_type = 'direct_client'
              AND client_name IS NOT NULL
              AND TRIM(client_name) != ''
            ORDER BY client_name ASC
            LIMIT 100
        `);

        res.json({
            items: (rows || []).map(formatPlannerScenarioRow),
            clientNames: (clientRows || []).map((r) => r.client_name).filter(Boolean)
        });
    } catch (error) {
        sendSafeError(res, error, 'Error al cargar ajustes del planificador');
    }
});

router.post('/operaciones/planificador/ajustes', authenticateToken, requirePermission(['manage_pedidos', '/dashboard/operaciones/pedidos']), async (req, res) => {
    try {
        const { error, data } = validatePlannerScenarioPayload(req.body);
        if (error) return res.status(400).json({ message: error });

        const localDb = getDb();
        await ensurePlannerScenarioTable(localDb);

        const createdBy = String(req.user?.username || req.user?.email || req.user?.id || '').slice(0, 100);
        const [result] = await localDb.query(`
            INSERT INTO planificador_escenario_items (
                item_type, action_type, station_id, client_name, brand,
                delivery_date, original_date, tanker_id, carrier_id,
                diesel, regular, super_gln, iondiesel, custom_cost,
                compartment_plan_json, notes, created_by
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [
            data.item_type, data.action_type, data.station_id, data.client_name, data.brand,
            data.delivery_date, data.original_date, data.tanker_id, data.carrier_id,
            data.diesel, data.regular, data.super_gln, data.iondiesel, data.custom_cost,
            data.compartment_plan_json, data.notes, createdBy
        ]);

        const [savedRows] = await localDb.query('SELECT * FROM planificador_escenario_items WHERE id = ?', [result.insertId]);
        res.status(201).json({
            success: true,
            item: formatPlannerScenarioRow(savedRows[0])
        });
    } catch (error) {
        sendSafeError(res, error, 'Error al guardar ajuste del planificador');
    }
});

router.put('/operaciones/planificador/ajustes/:id', authenticateToken, requirePermission(['manage_pedidos', '/dashboard/operaciones/pedidos']), async (req, res) => {
    try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({ message: 'ID de ajuste inválido.' });
        }

        const { error, data } = validatePlannerScenarioPayload(req.body);
        if (error) return res.status(400).json({ message: error });

        const localDb = getDb();
        await ensurePlannerScenarioTable(localDb);

        const [result] = await localDb.query(`
            UPDATE planificador_escenario_items
            SET item_type = ?, action_type = ?, station_id = ?, client_name = ?, brand = ?,
                delivery_date = ?, original_date = ?, tanker_id = ?, carrier_id = ?,
                diesel = ?, regular = ?, super_gln = ?, iondiesel = ?, custom_cost = ?,
                compartment_plan_json = ?, notes = ?
            WHERE id = ?
        `, [
            data.item_type, data.action_type, data.station_id, data.client_name, data.brand,
            data.delivery_date, data.original_date, data.tanker_id, data.carrier_id,
            data.diesel, data.regular, data.super_gln, data.iondiesel, data.custom_cost,
            data.compartment_plan_json, data.notes, id
        ]);

        if (!result.affectedRows) {
            return res.status(404).json({ message: 'Ajuste no encontrado.' });
        }

        const [savedRows] = await localDb.query('SELECT * FROM planificador_escenario_items WHERE id = ?', [id]);
        res.json({
            success: true,
            item: formatPlannerScenarioRow(savedRows[0])
        });
    } catch (error) {
        sendSafeError(res, error, 'Error al actualizar ajuste del planificador');
    }
});

router.delete('/operaciones/planificador/ajustes/:id', authenticateToken, requirePermission(['manage_pedidos', '/dashboard/operaciones/pedidos']), async (req, res) => {
    try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({ message: 'ID de ajuste inválido.' });
        }

        const localDb = getDb();
        await ensurePlannerScenarioTable(localDb);

        await localDb.query('DELETE FROM planificador_escenario_items WHERE id = ?', [id]);
        res.json({ success: true });
    } catch (error) {
        sendSafeError(res, error, 'Error al eliminar ajuste del planificador');
    }
});

router.delete('/operaciones/planificador/ajustes', authenticateToken, requirePermission(['manage_pedidos', '/dashboard/operaciones/pedidos']), async (req, res) => {
    try {
        const scope = String(req.query.scope || 'all').trim();
        const localDb = getDb();
        await ensurePlannerScenarioTable(localDb);
        const minDate = addDaysYMD(getElSalvadorTodayYMD(), -1);

        let sql = 'DELETE FROM planificador_escenario_items WHERE delivery_date >= ?';
        const params = [minDate];
        if (scope === 'station_overrides') {
            sql += ' AND item_type = ?';
            params.push('station_override');
        } else if (scope === 'direct_clients') {
            sql += ' AND item_type = ?';
            params.push('direct_client');
        } else if (scope !== 'all') {
            return res.status(400).json({ message: 'Alcance inválido (station_overrides, direct_clients o all).' });
        }

        const [result] = await localDb.query(sql, params);
        res.json({ success: true, deletedCount: result.affectedRows || 0 });
    } catch (error) {
        sendSafeError(res, error, 'Error al limpiar ajustes del planificador');
    }
});

router.post('/operaciones/pedidos/agregar', authenticateToken, requirePermission(['manage_pedidos', '/dashboard/operaciones/pedidos']), async (req, res) => {
    try {
        const {
            id_pedido,
            id_estacion,
            fecha,
            id_transportista,
            diesel,
            regular,
            super: s,
            iondiesel,
            id_calibracion_diesel,
            es_compartido,
            id_estacion_compartida,
            diesel_compartido,
            regular_compartido,
            super_compartido,
            iondiesel_compartido
        } = req.body;
        const externalDb = await getExternalDb();
        await ensureSharedColumns(externalDb);

        if (id_pedido) {
            await externalDb.query(`UPDATE web_pedidos_temp SET fecha=?, id_carrier_local=?, diesel=?, regular=?, super=?, iondiesel=?, id_tanker_local=?, id_estacion_compartida=? WHERE id=?`, 
                [fecha, id_transportista, diesel || 0, regular || 0, s || 0, iondiesel || 0, id_calibracion_diesel || null, es_compartido ? id_estacion_compartida : null, id_pedido]);

            // Sincronizar fecha, pipa y cantidades con el pedido compañero si existe
            const [curr] = await externalDb.query("SELECT id_pedido_compartido FROM web_pedidos_temp WHERE id = ?", [id_pedido]);
            if (curr.length && curr[0].id_pedido_compartido) {
                if (es_compartido) {
                    await externalDb.query(`UPDATE web_pedidos_temp SET fecha=?, id_carrier_local=?, id_tanker_local=?, diesel=?, regular=?, super=?, iondiesel=?, id_estacion_compartida=? WHERE id=?`, 
                        [fecha, id_transportista, id_calibracion_diesel || null, diesel_compartido || 0, regular_compartido || 0, super_compartido || 0, iondiesel_compartido || 0, id_estacion, curr[0].id_pedido_compartido]);
                } else {
                    await externalDb.query("DELETE FROM web_pedidos_temp WHERE id = ?", [curr[0].id_pedido_compartido]);
                    await externalDb.query("UPDATE web_pedidos_temp SET id_pedido_compartido = NULL, id_estacion_compartida = NULL WHERE id = ?", [id_pedido]);
                }
            } else if (es_compartido && id_estacion_compartida) {
                const [res2] = await externalDb.query(`
                    INSERT INTO web_pedidos_temp 
                    (id_estacion, fecha, id_carrier_local, diesel, regular, super, iondiesel, id_tanker_local, id_estacion_compartida, id_pedido_compartido) 
                    VALUES (?,?,?,?,?,?,?,?,?,?)
                `, [id_estacion_compartida, fecha, id_transportista, diesel_compartido || 0, regular_compartido || 0, super_compartido || 0, iondiesel_compartido || 0, id_calibracion_diesel || null, id_estacion, id_pedido]);
                await externalDb.query("UPDATE web_pedidos_temp SET id_pedido_compartido = ?, id_estacion_compartida = ? WHERE id = ?", [res2.insertId, id_estacion_compartida, id_pedido]);
            }
        } else {
            if (es_compartido && id_estacion_compartida) {
                const totalComp = Number(diesel_compartido || 0) + Number(regular_compartido || 0) + Number(super_compartido || 0) + Number(iondiesel_compartido || 0);
                if (totalComp > 0) {
                    // 1. Insertar entrega para la estación principal
                    const [res1] = await externalDb.query(`
                        INSERT INTO web_pedidos_temp 
                        (id_estacion, fecha, id_carrier_local, diesel, regular, super, iondiesel, id_tanker_local, id_estacion_compartida) 
                        VALUES (?,?,?,?,?,?,?,?,?)
                    `, [id_estacion, fecha, id_transportista, diesel || 0, regular || 0, s || 0, iondiesel || 0, id_calibracion_diesel || null, id_estacion_compartida]);
                    const id1 = res1.insertId;

                    // 2. Insertar entrega para la estación compañera
                    const [res2] = await externalDb.query(`
                        INSERT INTO web_pedidos_temp 
                        (id_estacion, fecha, id_carrier_local, diesel, regular, super, iondiesel, id_tanker_local, id_estacion_compartida, id_pedido_compartido) 
                        VALUES (?,?,?,?,?,?,?,?,?,?)
                    `, [id_estacion_compartida, fecha, id_transportista, diesel_compartido || 0, regular_compartido || 0, super_compartido || 0, iondiesel_compartido || 0, id_calibracion_diesel || null, id_estacion, id1]);
                    const id2 = res2.insertId;

                    // 3. Vincular id de la segunda entrega en la principal
                    await externalDb.query("UPDATE web_pedidos_temp SET id_pedido_compartido = ? WHERE id = ?", [id2, id1]);

                    return res.json({ success: true, message: '¡Viaje Compartido programado exitosamente para ambas estaciones!' });
                }
            }

            // Pedido regular de una sola estación
            await externalDb.query(`INSERT INTO web_pedidos_temp (id_estacion, fecha, id_carrier_local, diesel, regular, super, iondiesel, id_tanker_local) VALUES (?,?,?,?,?,?,?,?)`, 
                [id_estacion, fecha, id_transportista, diesel || 0, regular || 0, s || 0, iondiesel || 0, id_calibracion_diesel || null]);
        }
        res.json({ success: true, message: 'Pedido Guardado!' });
    } catch (error) { sendSafeError(res, error, 'Error agregando pedido'); }
});

router.delete('/operaciones/pedidos/anular/:id', authenticateToken, requirePermission(['manage_pedidos', '/dashboard/operaciones/pedidos']), async (req, res) => {
    try {
        const externalDb = await getExternalDb();
        await ensureSharedColumns(externalDb);
        const [ex] = await externalDb.query("SELECT count(id_origen) as cont FROM web_pedidos WHERE id_origen = ?", [req.params.id]);
        if (ex[0].cont > 0) return res.status(400).json({ message: "Pedido Confirmado. No Puede Anular." });

        // Si tiene pedido compartido vinculado, anular también el compañero si no está confirmado
        const [row] = await externalDb.query("SELECT id_pedido_compartido FROM web_pedidos_temp WHERE id = ?", [req.params.id]);
        if (row.length && row[0].id_pedido_compartido) {
            const partnerId = row[0].id_pedido_compartido;
            const [exPartner] = await externalDb.query("SELECT count(id_origen) as cont FROM web_pedidos WHERE id_origen = ?", [partnerId]);
            if (!exPartner[0].cont) {
                await externalDb.query("DELETE FROM web_pedidos_temp WHERE id = ?", [partnerId]);
            }
        }

        await externalDb.query("DELETE FROM web_pedidos_temp WHERE id = ?", [req.params.id]);
        res.json({ success: true, message: 'Pedido Anulado' });
    } catch (error) { sendSafeError(res, error, 'Error anulando pedido'); }
});

router.post('/operaciones/pedidos/confirmar', authenticateToken, requirePermission(['manage_pedidos', '/dashboard/operaciones/pedidos']), async (req, res) => {
    try {
        const { id_pedido, numero, id_estacion, forma_pago, costo_d, costo_s, costo_r, costo_i } = req.body;
        const externalDb = await getExternalDb();
        await ensureSharedColumns(externalDb);
        const [exCheck] = await externalDb.query("SELECT count(id_origen) as cont FROM web_pedidos WHERE id_origen = ?", [id_pedido]);
        if (exCheck[0].cont > 0) return res.status(400).json({ message: "Pedido Confirmado. No Puede Volver a Confirmar." });
        const [tempReq] = await externalDb.query("SELECT * FROM web_pedidos_temp WHERE id = ?", [id_pedido]);
        if (!tempReq.length) return res.status(404).json({ message: "Pedido temporal no encontrado." });
        const p = tempReq[0];

        // Verificar si tiene entrega compañera vinculada
        let partnerReq = null;
        if (p.id_pedido_compartido) {
            const [pRows] = await externalDb.query("SELECT * FROM web_pedidos_temp WHERE id = ?", [p.id_pedido_compartido]);
            if (pRows.length) partnerReq = pRows[0];
        }

        const nTotal = Number(p.diesel || 0) + Number(p.regular || 0) + Number(p.super || 0) + Number(p.iondiesel || 0);
        const partnerTotal = partnerReq ? (Number(partnerReq.diesel || 0) + Number(partnerReq.regular || 0) + Number(partnerReq.super || 0) + Number(partnerReq.iondiesel || 0)) : 0;
        const granTotalViaje = nTotal + partnerTotal;

        const pipa = granTotalViaje >= 8000 ? 8000 : 4000;
        const fleteCol = granTotalViaje >= 8000 ? "pipa8000" : "pipa4000";
        let flete = 0.0;
        try {
            const [fRows] = await externalDb.query(`SELECT ${fleteCol} as cost FROM web_fletes WHERE id_estacion = ? AND id_transportista = ?`, [id_estacion, p.id_transportista || p.id_carrier_local]);
            if (fRows.length) flete = fRows[0].cost || 0;
        } catch(e) { /* flete lookup is optional */ }
        const cDate = p.fecha instanceof Date ? p.fecha.toISOString().split('T')[0] : p.fecha;
        const connection = await externalDb.getConnection();
        await connection.beginTransaction();
        try {
            const [exNum] = await connection.query("SELECT count(numero) as c FROM web_pedidos WHERE numero = ?", [numero]);
            if (exNum[0].c > 0) {
                await connection.query("UPDATE web_pedidos SET p_diesel = p_diesel + ?, p_regular = p_regular + ?, p_super = p_super + ?, p_ion = p_ion + ?, compartido = ? WHERE numero = ?", 
                    [p.diesel, p.regular, p.super, p.iondiesel, granTotalViaje, numero]);
            } else {
                await connection.query(`INSERT INTO web_pedidos (fecha, numero, id_estacion, forma_pago, p_diesel, p_regular, p_super, p_ion, id_carrier_local, id_tanker_local, flete, pipa, costo_d, costo_s, costo_r, costo_i, id_origen, compartido) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, 
                    [cDate, numero, id_estacion, forma_pago, p.diesel, p.regular, p.super, p.iondiesel, p.id_carrier_local, p.id_tanker_local, flete, pipa, costo_d || 0, costo_s || 0, costo_r || 0, costo_i || 0, id_pedido, partnerReq ? granTotalViaje : 0]);
            }
            await connection.query("UPDATE web_pedidos_temp SET numero = ? WHERE id = ?", [numero, id_pedido]);

            // Si hay pedido compartido vinculado, confirmarlo también con el mismo número de orden del portal
            if (partnerReq) {
                await connection.query("UPDATE web_pedidos_temp SET numero = ? WHERE id = ?", [numero, partnerReq.id]);
                await connection.query("UPDATE web_pedidos SET p_diesel = p_diesel + ?, p_regular = p_regular + ?, p_super = p_super + ?, p_ion = p_ion + ?, compartido = ? WHERE numero = ?", 
                    [partnerReq.diesel, partnerReq.regular, partnerReq.super, partnerReq.iondiesel, granTotalViaje, numero]);
            }

            await connection.commit();
            res.json({ success: true, message: partnerReq ? '¡Viaje Compartido confirmado exitosamente para ambas estaciones!' : 'Pedido Confirmado y Creado!' });
        } catch(errTransaction) {
            await connection.rollback();
            throw errTransaction;
        } finally {
            connection.release();
        }
    } catch (error) { sendSafeError(res, error, 'Error al confirmar pedido'); }
});

// --- RECORDATORIOS / PAGOS ---
function normalizeAccountDigits(val) {
    return String(val || '').replace(/[^0-9]/g, '');
}

function inferBankNameFromText(rawText = '') {
    const upper = String(rawText || '').toUpperCase();
    if (upper.includes('AMERICA CENTRAL') || /\bBAC\b/.test(upper)) return 'AMERICA CENTRAL';
    if (upper.includes('DAVIVIENDA') || /\bDAVI\b/.test(upper)) return 'DAVIVIENDA';
    if (upper.includes('PROMERICA') || /\bPROM\b/.test(upper)) return 'PROMERICA';
    if (upper.includes('AGRICOLA') || upper.includes('AGRÍCOLA') || /\bBCO AGRICOLA\b/.test(upper)) return 'AGRICOLA';
    if (upper.includes('HIPOTECARIO') || upper.includes('HIPOTECARIIO') || /\bBH\b/.test(upper)) return 'HIPOTECARIO';
    if (upper.includes('CUSCATLAN') || upper.includes('CUSCATLÁN')) return 'CUSCATLAN';
    if (upper.includes('AZUL')) return 'BANCO AZUL';
    if (upper.includes('ATLANTIDA') || upper.includes('ATLÁNTIDA')) return 'ATLANTIDA';
    if (upper.includes('SCOTIABANK')) return 'SCOTIABANK';
    if (upper.includes('CITIBANK') || upper.includes('BANCO CITY') || /\bCITI\b/.test(upper)) return 'CITIBANK';
    if (upper.includes('BANCOVI')) return 'BANCOVI';
    if (upper.includes('ABANK')) return 'ABANK';
    if (upper.includes('CONSTELACION')) return 'CONSTELACION';
    if (/\bBFA\b/.test(upper) || upper.includes('FOMENTO AGROPECUARIO')) return 'BFA';
    return 'BANCO';
}

function compactBankCode(bancoNombre = '') {
    const upper = String(bancoNombre || '').toUpperCase();
    if (upper.includes('AMERICA CENTRAL') || upper === 'BAC') return 'BAC';
    if (upper.includes('DAVIVIENDA')) return 'DAVI';
    if (upper.includes('PROMERICA')) return 'PROM';
    if (upper.includes('AGRICOLA')) return 'AGRICOLA';
    if (upper.includes('HIPOTECARIO')) return 'BH';
    if (upper.includes('CUSCATLAN')) return 'CUSCATLAN';
    if (upper.includes('AZUL')) return 'AZUL';
    if (upper.includes('ATLANTIDA')) return 'ATLANTIDA';
    if (upper.includes('CITIBANK')) return 'CITI';
    return upper.slice(0, 10) || 'BANCO';
}

function buildCompactPresetValue(bancoNombre, nombreCuenta, numeroCuenta) {
    const cleanBanco = String(bancoNombre || 'BANCO').trim();
    const cleanNombre = String(nombreCuenta || '').replace(/\s+/g, ' ').trim();
    const cleanNumero = String(numeroCuenta || '').trim();
    const standard = cleanNumero
        ? `[${cleanBanco}] ${cleanNombre} - (${cleanNumero})`
        : `[${cleanBanco}] ${cleanNombre}`;
    if (standard.length <= 50) return standard;

    const shortBank = compactBankCode(cleanBanco);
    if (!cleanNumero) {
        return `[${shortBank}] ${cleanNombre}`.slice(0, 50).trim();
    }
    const suffix = ` - (${cleanNumero})`;
    const prefix = `[${shortBank}] `;
    const maxNameLen = Math.max(6, 50 - prefix.length - suffix.length);
    const trimmedName = cleanNombre.slice(0, maxNameLen).trim();
    return `${prefix}${trimmedName}${suffix}`.slice(0, 50);
}

function inferUbicacionTags(account = {}) {
    const blob = `${account.empresa_nombre || ''} ${account.nombre || ''} ${account.banco_nombre || ''}`.toUpperCase();
    const tags = new Set();
    if (blob.includes('ANDELSA')) tags.add('ANDELSA');
    if (blob.includes('MIRAFLORES')) tags.add('ESTACION MIRAFLORES');
    if (blob.includes('CHALCHUAPA') || blob.includes('CHALCHUPA')) tags.add('ESTACION CHALCHUAPA');
    if (blob.includes('SAN MARTIN') || blob.includes('LOMA') || blob.includes('LIL')) tags.add('ESTACION SAN MARTIN');
    if (blob.includes('DESVIO') || blob.includes('CDH')) tags.add('ESTACION DESVIO');
    if (blob.includes('COSTA DEL SOL') || /\bCDS\b/.test(blob)) tags.add('ENERGY GAS COSTA DEL SOL');
    if (blob.includes('SUPER') || blob.includes('PEDREGAL') || blob.includes('CERRO VERDE')) tags.add('SUPER EL PEDREGAL');
    if (blob.includes('14 AVENIDA') || blob.includes('ZURITA')) tags.add('SHELL 14 AVENIDA');
    if (blob.includes('RAUL') || blob.includes('CORINA') || blob.includes('RABIDA') || blob.includes('CMR')) {
        tags.add('OFICINA CENTRAL');
        tags.add('PERSONAL');
    }
    return Array.from(tags);
}

router.get('/operaciones/recordatorios/presets-pago', authenticateToken, requirePermission(recordatoriosViewPerms), async (req, res) => {
    try {
        const db = getDb();
        const cuentasMap = new Map();

        try {
            const [adminCuentas] = await db.query(`
                SELECT c.id, c.empresa_id, c.numero, c.nombre,
                       COALESCE(b.descripcion, 'BANCO') AS banco_nombre,
                       COALESCE(e.nombre, '') AS empresa_nombre
                FROM cuentas_bancarias c
                LEFT JOIN bancos b ON c.banco_id = b.id
                LEFT JOIN empresas e ON c.empresa_id = e.id
                WHERE c.activa = 1
                ORDER BY b.descripcion ASC, c.numero ASC
            `);

            for (const row of (adminCuentas || [])) {
                const numero = String(row.numero || '').trim();
                const nombre = String(row.nombre || '').replace(/\s+/g, ' ').trim();
                const bancoNombre = String(row.banco_nombre || inferBankNameFromText(nombre)).trim();
                const empresaNombre = String(row.empresa_nombre || '').trim();
                const key = normalizeAccountDigits(numero) || `adm-${row.id}`;
                const displayNombre = empresaNombre && !nombre.toUpperCase().includes('ANDELSA') && empresaNombre.toUpperCase().includes('ANDELSA')
                    ? `ANDELSA - ${nombre}`
                    : nombre;
                const item = {
                    id: `cta-${row.id}`,
                    raw_id: Number(row.id),
                    source: 'admin_bancos',
                    banco_nombre: bancoNombre,
                    nombre: displayNombre,
                    numero,
                    empresa_nombre: empresaNombre,
                    preset_value: buildCompactPresetValue(bancoNombre, displayNombre, numero)
                };
                item.ubicacion_tags = inferUbicacionTags(item);
                cuentasMap.set(key, item);
            }
        } catch (errAdmin) {
            console.warn('[Recordatorios] Aviso cargando cuentas_bancarias:', errAdmin.message);
        }

        try {
            const accountingDb = await getAccountingDb().catch(() => null);
            if (accountingDb) {
                const [coaRows] = await accountingDb.query(`
                    SELECT ca.id, ca.company_id, ca.code, ca.name,
                           COALESCE(co.nombre_comercial, co.razon_social, '') AS company_name
                    FROM chart_of_accounts ca
                    LEFT JOIN companies co ON ca.company_id = co.id
                    WHERE ca.code LIKE '110103%' AND LENGTH(ca.code) >= 9
                    ORDER BY ca.company_id ASC, ca.code ASC
                `);
                for (const row of (coaRows || [])) {
                    const rawName = String(row.name || '').replace(/\s+/g, ' ').trim();
                    if (!rawName || /^DEPOSITOS\b/i.test(rawName)) continue;
                    const numMatch = rawName.match(/([0-9][0-9-]{4,}[0-9])/);
                    const numero = numMatch ? numMatch[1].trim() : '';
                    const digits = normalizeAccountDigits(numero);
                    if (digits && cuentasMap.has(digits)) continue;

                    const bancoNombre = inferBankNameFromText(rawName);
                    const companyName = String(row.company_name || '').replace(/\s+/g, ' ').trim();
                    const shortCompany = companyName.toUpperCase().includes('ANDELSA')
                        ? 'ANDELSA'
                        : companyName.toUpperCase().includes('LIL')
                            ? 'INVERSIONES LIL'
                            : companyName;
                    const cleanedLabel = rawName
                        .replace(/([#Nº]|CTA\.?\s*CTE\.?|CTA\.?\s*AHO\.?|CTA)\s*[#Nº]*\s*[0-9][0-9-]{4,}[0-9]/gi, '')
                        .replace(new RegExp(numero.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), '')
                        .replace(/\s+/g, ' ')
                        .trim();
                    const displayNombre = shortCompany && !cleanedLabel.toUpperCase().includes(shortCompany.toUpperCase())
                        ? `${shortCompany} - ${cleanedLabel || bancoNombre}`
                        : (cleanedLabel || shortCompany || bancoNombre);

                    const key = digits || `saas-${row.id}`;
                    const item = {
                        id: `coa-${row.id}`,
                        source: 'contabilidad_saas',
                        banco_nombre: bancoNombre,
                        nombre: displayNombre,
                        numero,
                        empresa_nombre: companyName,
                        preset_value: buildCompactPresetValue(bancoNombre, displayNombre, numero)
                    };
                    item.ubicacion_tags = inferUbicacionTags(item);
                    cuentasMap.set(key, item);
                }
            }
        } catch (errCoa) {
            console.warn('[Recordatorios] Aviso cargando cuentas contables SaaS:', errCoa.message);
        }

        res.json({
            cuentas: Array.from(cuentasMap.values()),
            metodos_base: [
                'TRANSFERENCIA',
                'CHEQUE',
                'TARJETA DE CREDITO',
                'TARJETA DE DEBITO',
                'EFECTIVO',
                'NOTA DE CREDITO',
                'REMISION',
                'DEBITO AUTOMATICO',
                'DEPOSITO',
                'COMPENSACION'
            ],
            metodos_catalogo: recordatoriosPagosService.PAYMENT_METHODS
        });
    } catch (error) {
        sendSafeError(res, error, 'Error al consultar presets de pago');
    }
});

router.get('/operaciones/recordatorios/ubicaciones', authenticateToken, requirePermission(recordatoriosViewPerms), async (req, res) => {
    try {
        const externalDb = await getExternalDb();
        const [rows] = await externalDb.query("SELECT id, descripcion FROM web_rc_ubicaciones ORDER BY descripcion");
        res.json(rows);
    } catch (error) { 
        sendSafeError(res, error, 'Error al consultar ubicaciones'); 
    }
});

router.get('/operaciones/recordatorios', authenticateToken, requirePermission(recordatoriosViewPerms), async (req, res) => {
    try {
        const { desde, hasta, estado, id_recordatorio } = req.query;
        const db = getDb();
        const externalDb = await getExternalDb();
        let statusFilter = "a.estado IN ('P', 'C')";
        if (estado === 'P' || estado === 'PARCIAL') statusFilter = "a.estado = 'P'";
        else if (estado === 'C') statusFilter = "a.estado = 'C'";
        let query = `
            SELECT c.descripcion as ubicacion, b.id_ubicacion, b.descripcion, a.vencimiento as vence, b.forma_pago as observacion, 
                   a.forma_pago, b.monto, IF(a.estado = 'P','PENDIENTE','CANCELADO') as estado, a.fecha_cancelacion, a.id, b.id as id_recordatorio
            FROM web_rc_recordatorios_vencimientos a 
            INNER JOIN web_rc_recordatorios b ON a.id_recordatorio = b.id 
            INNER JOIN web_rc_ubicaciones c ON b.id_ubicacion = c.id 
            WHERE 1=1 
        `;
        const params = [];
        if (id_recordatorio) {
            query += " AND b.id = ? ";
            params.push(id_recordatorio);
        } else {
            query += ` AND b.activo = 1 AND ${statusFilter} AND a.vencimiento BETWEEN ? AND ? `;
            params.push(desde, hasta);
        }
        query += " ORDER BY a.vencimiento ";
        const [rows] = await externalDb.query(query, params);
        const enriched = await recordatoriosPagosService.enrichRecordatoriosList(db, rows, { externalDb });
        let finalRows = enriched;
        if (estado === 'PARCIAL') {
            finalRows = enriched.filter(r => r.estado_pago === 'PARCIAL');
        } else if (estado === 'P') {
            finalRows = enriched.filter(r => r.estado_pago !== 'CANCELADO');
        }
        res.json(finalRows);
    } catch (error) { 
        sendSafeError(res, error, 'Error al consultar recordatorios'); 
    }
});

router.get('/operaciones/recordatorios/:id', authenticateToken, requirePermission(recordatoriosViewPerms), async (req, res) => {
    try {
        const externalDb = await getExternalDb();
        const [rows] = await externalDb.query("SELECT * FROM web_rc_recordatorios WHERE id = ?", [req.params.id]);
        if (rows.length === 0) return res.status(404).json({ message: 'Not found' });
        const [pagados] = await externalDb.query("SELECT COUNT(*) as cont FROM web_rc_recordatorios_vencimientos WHERE id_recordatorio = ? AND estado = 'C'", [req.params.id]);
        res.json({ recordatorio: rows[0], pagados: pagados[0].cont });
    } catch (error) { 
        sendSafeError(res, error, 'Error al consultar detalle del recordatorio'); 
    }
});

router.get('/operaciones/recordatorios/parents/buscar', authenticateToken, requirePermission(recordatoriosViewPerms), async (req, res) => {
    try {
        const externalDb = await getExternalDb();
        const query = `
            SELECT b.id, b.descripcion, b.iniciar as fecha_inicio, c.descripcion as ubicacion, 
                   b.monto, b.forma_pago as observacion, b.repetir as cuotas, b.repetir_desc, IF(b.activo=1,'SI','NO') as activo
            FROM web_rc_recordatorios b 
            LEFT JOIN web_rc_ubicaciones c ON b.id_ubicacion = c.id 
            ORDER BY b.iniciar DESC
        `;
        const [rows] = await externalDb.query(query);
        res.json(rows);
    } catch (error) { 
        sendSafeError(res, error, 'Error al buscar recordatorios principales'); 
    }
});

function calculateRecurringDate(iniciarStr, n, repetirDesc) {
    const cleanStr = String(iniciarStr).split('T')[0];
    const [yStr, mStr, dStr] = cleanStr.split('-');
    const startYear = parseInt(yStr, 10);
    const startMonth = parseInt(mStr, 10); // 1 - 12
    const startDay = parseInt(dStr, 10);   // 1 - 31

    if (isNaN(startYear) || isNaN(startMonth) || isNaN(startDay)) {
        return cleanStr;
    }

    const desc = String(repetirDesc || '').toUpperCase().trim();

    if (desc === 'VEZ' || n === 1) {
        return `${startYear}-${String(startMonth).padStart(2, '0')}-${String(startDay).padStart(2, '0')}`;
    }

    if (desc === 'MES' || desc === 'MESES') {
        const totalMonths = (startYear * 12) + (startMonth - 1) + (n - 1);
        const targetYear = Math.floor(totalMonths / 12);
        const targetMonth = (totalMonths % 12) + 1; // 1 - 12
        // Last day of targetMonth in targetYear using UTC
        const daysInTargetMonth = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
        const targetDay = Math.min(startDay, daysInTargetMonth);
        return `${targetYear}-${String(targetMonth).padStart(2, '0')}-${String(targetDay).padStart(2, '0')}`;
    }

    if (desc === 'AÑO' || desc === 'ANO' || desc === 'AÑOS' || desc === 'ANOS') {
        const targetYear = startYear + (n - 1);
        const targetMonth = startMonth;
        const daysInTargetMonth = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
        const targetDay = Math.min(startDay, daysInTargetMonth);
        return `${targetYear}-${String(targetMonth).padStart(2, '0')}-${String(targetDay).padStart(2, '0')}`;
    }

    if (desc === 'DIAS' || desc === 'DÍAS') {
        const d = new Date(Date.UTC(startYear, startMonth - 1, startDay));
        d.setUTCDate(d.getUTCDate() + (n - 1));
        const y = d.getUTCFullYear();
        const m = d.getUTCMonth() + 1;
        const day = d.getUTCDate();
        return `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }

    return cleanStr;
}

router.post('/operaciones/recordatorios', authenticateToken, requirePermission(['manage_recordatorios', '/dashboard/operaciones/recordatorios']), async (req, res) => {
    try {
        const {
            id, descripcion, id_ubicacion, iniciar, activo, monto, repetir, repetir_desc,
            forma_pago, pagado, fecPago, formaPago2, comprobantes = [], pago_detalle = null
        } = req.body || {};

        // Validación temprana de monto e iniciar antes de abrir transacciones
        const rawMontoStr = monto === undefined || monto === null ? '' : String(monto).trim();
        const parsedMonto = rawMontoStr === '' ? NaN : Number(rawMontoStr);
        if (!Number.isFinite(parsedMonto) || parsedMonto < 0) {
            return res.status(400).json({ message: 'El monto debe ser un número válido mayor o igual a $0.00' });
        }
        const cleanMonto = Math.round(parsedMonto * 100) / 100;

        const cleanIniciar = formatDateYMD(iniciar);
        if (!cleanIniciar) {
            return res.status(400).json({ message: 'La fecha de inicio es requerida y debe tener formato válido (YYYY-MM-DD)' });
        }
        const [iy, im, idd] = cleanIniciar.split('-').map(Number);
        const dtIniciarCheck = new Date(Date.UTC(iy, im - 1, idd));
        if (dtIniciarCheck.getUTCFullYear() !== iy || (dtIniciarCheck.getUTCMonth() + 1) !== im || dtIniciarCheck.getUTCDate() !== idd) {
            return res.status(400).json({ message: 'La fecha de inicio no es válida (use YYYY-MM-DD)' });
        }

        const safeFormaPago = String(forma_pago || '').trim().slice(0, 50);
        const safeFormaPago2 = String(formaPago2 || '').trim().slice(0, 50);
        const pdObj = (pago_detalle && typeof pago_detalle === 'object') ? pago_detalle : null;
        const effectiveFormaPago2 = (safeFormaPago2 || String(pdObj?.cuenta_label || pdObj?.metodo_pago || safeFormaPago || '').trim()).slice(0, 50);
        const safeRepetir = Math.max(1, parseInt(repetir, 10) || 1);
        const hasFecPago = fecPago !== undefined && fecPago !== null && String(fecPago).trim() !== '';
        const safeFecPago = hasFecPago ? parseStrictDBDate(fecPago) : getElSalvadorTodayYMD();
        if (!safeFecPago) {
            return res.status(400).json({ message: 'La fecha de pago no es válida (use YYYY-MM-DD)' });
        }
        const isPaidCreation = !id && (String(repetir_desc || '').toUpperCase().trim() === 'VEZ') && Boolean(pagado);

        // Validar comprobantes antes de iniciar transacción para evitar registros huérfanos
        const incomingComprobantes = Array.isArray(comprobantes) ? comprobantes.slice(0, 10) : [];
        for (const comp of incomingComprobantes) {
            if (!comp || !comp.data_url) {
                return res.status(400).json({ message: 'Cada comprobante adjunto debe incluir un archivo válido' });
            }
            try {
                recordatoriosPagosService.parseReceiptDataUrl(comp.data_url);
            } catch (parseErr) {
                return res.status(400).json({ message: parseErr.message || 'Comprobante inválido' });
            }
        }

        const externalDb = await getExternalDb();
        const db = getDb();
        const connection = await externalDb.getConnection();
        let recordatorioId = id;
        let preservePaidSchedule = false;
        let firstVencimientoId = null;
        let existingIds = [];

        try {
            await connection.beginTransaction();
            if (id) {
                await connection.query(`UPDATE web_rc_recordatorios SET descripcion=?, id_ubicacion=?, iniciar=?, monto=?, repetir=?, repetir_desc=?, activo=?, forma_pago=? WHERE id=?`, 
                    [descripcion, id_ubicacion, cleanIniciar, cleanMonto, safeRepetir, repetir_desc, activo ? 1 : 0, safeFormaPago, id]);

                const [existingVens] = await connection.query(
                    "SELECT id, estado FROM web_rc_recordatorios_vencimientos WHERE id_recordatorio = ?",
                    [id]
                );
                existingIds = (existingVens || []).map(v => v.id);
                const hasPaidLegacy = (existingVens || []).some(v => String(v.estado || '').toUpperCase() === 'C');
                let hasLinkedAbonos = false;
                if (existingIds.length > 0 && db) {
                    try {
                        const [abCnt] = await db.query(
                            `SELECT COUNT(*) AS cnt FROM recordatorios_pagos_abonos WHERE vencimiento_id IN (${existingIds.map(() => '?').join(',')})`,
                            existingIds
                        );
                        hasLinkedAbonos = Number(abCnt[0]?.cnt || 0) > 0;
                    } catch (_) {
                        // Tabla opcional en entornos mínimos
                    }
                }
                // Nunca destruir vencimientos ya pagados o con abonos vinculados al editar un recordatorio
                preservePaidSchedule = hasPaidLegacy || hasLinkedAbonos;
            } else {
                const [result] = await connection.query(`INSERT INTO web_rc_recordatorios (descripcion, id_ubicacion, iniciar, monto, repetir, repetir_desc, activo, forma_pago) VALUES (?,?,?,?,?,?,?,?)`, 
                    [descripcion, id_ubicacion, cleanIniciar, cleanMonto, safeRepetir, repetir_desc, activo ? 1 : 0, safeFormaPago]);
                recordatorioId = result.insertId;
            }

            if (!preservePaidSchedule) {
                await connection.query("DELETE FROM web_rc_recordatorios_vencimientos WHERE id_recordatorio = ?", [recordatorioId]);
                for (let n = 1; n <= safeRepetir; n++) {
                    const formattedDate = calculateRecurringDate(cleanIniciar, n, repetir_desc);
                    let isPagado = false;
                    if (String(repetir_desc || '').toUpperCase().trim() === 'VEZ') { if (pagado) isPagado = true; }
                    if (isPagado) {
                        const [vRes] = await connection.query("INSERT INTO web_rc_recordatorios_vencimientos (id_recordatorio, vencimiento, estado, fecha_cancelacion, forma_pago) VALUES (?, ?, 'C', ?, ?)", [recordatorioId, formattedDate, safeFecPago, effectiveFormaPago2]);
                        if (!firstVencimientoId && vRes?.insertId) firstVencimientoId = vRes.insertId;
                    } else {
                        const [vRes] = await connection.query("INSERT INTO web_rc_recordatorios_vencimientos (id_recordatorio, vencimiento, estado, fecha_cancelacion, forma_pago) VALUES (?, ?, 'P', NULL, '')", [recordatorioId, formattedDate]);
                        if (!firstVencimientoId && vRes?.insertId) firstVencimientoId = vRes.insertId;
                    }
                }
            } else {
                const [firstRow] = await connection.query(
                    "SELECT id FROM web_rc_recordatorios_vencimientos WHERE id_recordatorio = ? ORDER BY vencimiento ASC, id ASC LIMIT 1",
                    [recordatorioId]
                );
                firstVencimientoId = firstRow?.[0]?.id || null;
            }
            await connection.commit();
        } catch (errTx) {
            await connection.rollback().catch(() => {});
            throw errTx;
        } finally {
            connection.release();
        }

        // ADM-0035: Si se editó un recordatorio existente con cuotas/abonos preservados (p. ej. cambio de monto),
        // re-sincronizar el estado legacy de cada vencimiento con sus abonos para evitar que pagos 100% cubiertos
        // queden atascados como 'P' (PENDIENTE) o que un aumento de monto deje un parcial en 'C'.
        if (id && preservePaidSchedule && existingIds.length > 0 && db) {
            for (const venId of existingIds) {
                try {
                    await recordatoriosPagosService.syncVencimientoWithAbonos({
                        db,
                        externalDb,
                        vencimientoId: venId
                    });
                } catch (syncErr) {
                    console.warn(`[Recordatorios] Aviso re-sincronizando vencimiento #${venId} tras editar recordatorio #${id}:`, syncErr.message);
                }
            }
        }

        // Si se editó un recordatorio pendiente que ya tenía comprobantes o meta preasignados,
        // reasignarlos al nuevo primer vencimiento SOLO después de confirmar el commit en externalDb.
        if (id && !preservePaidSchedule && firstVencimientoId && existingIds.length > 0 && db) {
            try {
                const placeholders = existingIds.map(() => '?').join(',');
                await db.query(
                    `UPDATE recordatorios_pagos_comprobantes SET vencimiento_id = ? WHERE vencimiento_id IN (${placeholders})`,
                    [firstVencimientoId, ...existingIds]
                );
                const [metaRows] = await db.query(
                    `SELECT vencimiento_id FROM recordatorios_vencimientos_meta WHERE vencimiento_id IN (${placeholders}) ORDER BY updated_at DESC LIMIT 1`,
                    existingIds
                );
                if (metaRows && metaRows.length > 0) {
                    const keepOldId = metaRows[0].vencimiento_id;
                    const otherOldIds = existingIds.filter(eid => Number(eid) !== Number(keepOldId));
                    if (otherOldIds.length > 0) {
                        await db.query(
                            `DELETE FROM recordatorios_vencimientos_meta WHERE vencimiento_id IN (${otherOldIds.map(() => '?').join(',')})`,
                            otherOldIds
                        );
                    }
                    if (Number(keepOldId) !== Number(firstVencimientoId)) {
                        await db.query(
                            `UPDATE recordatorios_vencimientos_meta SET vencimiento_id = ? WHERE vencimiento_id = ?`,
                            [firstVencimientoId, keepOldId]
                        );
                    }
                }
            } catch (_) {
                // Tabla opcional en entornos mínimos
            }
        }

        let createdAbonoId = null;
        let createdMetaVenId = null;
        const savedComprobantes = [];
        const savedFiles = [];
        const insertedComprobanteIds = [];
        const hasPagoDetalle = pdObj
            && Object.values(pdObj).some(v => v !== null && v !== undefined && String(v).trim() !== '');

        if (!id && firstVencimientoId && db && (incomingComprobantes.length > 0 || (isPaidCreation && (hasPagoDetalle || safeFormaPago2)) || hasPagoDetalle)) {
            try {
                await recordatoriosPagosService.ensureRecordatoriosPagosTables(db);
                const actor = req.user?.username || req.user?.email || 'sistema';
                const pd = pdObj || {};
                const normOp = recordatoriosPagosService.normalizeTipoOperacion(pd.tipo_operacion || 'CXP');
                const rawMetodo = pd.metodo_pago || (isPaidCreation ? effectiveFormaPago2 : safeFormaPago) || '';
                const normMetodo = rawMetodo ? recordatoriosPagosService.normalizeMetodoPago(rawMetodo) : null;
                const parsedCuentaId = pd.cuenta_bancaria_id ? parseInt(pd.cuenta_bancaria_id, 10) || null : null;
                const safeCuentaLabel = pd.cuenta_label ? String(pd.cuenta_label).trim().slice(0, 150) : null;
                const safeTarjeta = pd.tarjeta_ref ? String(pd.tarjeta_ref).trim().slice(0, 100) : null;
                const safeBeneficiario = pd.beneficiario ? String(pd.beneficiario).trim().slice(0, 150) : null;
                const safeRef = pd.referencia_doc ? String(pd.referencia_doc).trim().slice(0, 120) : null;
                const safeNotas = pd.notas ? String(pd.notas).trim().slice(0, 1000) : null;

                if (pd.tipo_operacion || normMetodo || parsedCuentaId || safeCuentaLabel || safeTarjeta || safeNotas) {
                    await db.query(
                        `INSERT INTO recordatorios_vencimientos_meta
                            (vencimiento_id, recordatorio_id, tipo_operacion, metodo_pago_preferido, cuenta_bancaria_id, cuenta_label, tarjeta_ref, notas_control, updated_by)
                         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                         ON DUPLICATE KEY UPDATE
                            tipo_operacion = VALUES(tipo_operacion),
                            metodo_pago_preferido = COALESCE(VALUES(metodo_pago_preferido), metodo_pago_preferido),
                            cuenta_bancaria_id = COALESCE(VALUES(cuenta_bancaria_id), cuenta_bancaria_id),
                            cuenta_label = COALESCE(VALUES(cuenta_label), cuenta_label),
                            tarjeta_ref = COALESCE(VALUES(tarjeta_ref), tarjeta_ref),
                            notas_control = COALESCE(VALUES(notas_control), notas_control),
                            updated_by = VALUES(updated_by)`,
                        [firstVencimientoId, recordatorioId, normOp, normMetodo, parsedCuentaId, safeCuentaLabel, safeTarjeta, safeNotas, actor]
                    );
                    createdMetaVenId = firstVencimientoId;
                }

                if (isPaidCreation && cleanMonto > 0 && (incomingComprobantes.length > 0 || hasPagoDetalle)) {
                    let ubicacionNombre = '';
                    try {
                        const [ubRows] = await externalDb.query('SELECT descripcion FROM web_rc_ubicaciones WHERE id = ? LIMIT 1', [id_ubicacion]);
                        ubicacionNombre = ubRows?.[0]?.descripcion || '';
                    } catch (_) {
                        // Opcional
                    }
                    const abonoMetodo = normMetodo || 'TRANSFERENCIA';
                    const abonoCuentaLabel = safeCuentaLabel || effectiveFormaPago2 || safeFormaPago || null;
                    const estadoConc = (parsedCuentaId && recordatoriosPagosService.BANK_RECONCILIABLE_METHODS.has(abonoMetodo))
                        ? 'PENDIENTE'
                        : 'NO_APLICA';
                    const [abIns] = await db.query(
                        `INSERT INTO recordatorios_pagos_abonos
                            (vencimiento_id, recordatorio_id, ubicacion, descripcion_ref, tipo_operacion, metodo_pago,
                             cuenta_bancaria_id, cuenta_label, tarjeta_ref, beneficiario, referencia_doc, fecha_pago, monto, notas,
                             estado_conciliacion, created_by)
                         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                        [
                            firstVencimientoId,
                            recordatorioId,
                            String(ubicacionNombre || '').slice(0, 120),
                            String(descripcion || '').slice(0, 150),
                            normOp,
                            abonoMetodo,
                            parsedCuentaId,
                            abonoCuentaLabel ? String(abonoCuentaLabel).slice(0, 150) : null,
                            safeTarjeta,
                            safeBeneficiario,
                            safeRef,
                            safeFecPago,
                            cleanMonto,
                            safeNotas,
                            estadoConc,
                            actor
                        ]
                    );
                    createdAbonoId = abIns?.insertId || null;
                }

                for (const comp of incomingComprobantes) {
                    const saved = recordatoriosPagosService.saveReceiptBase64({
                        dataUrl: comp.data_url,
                        nombreOriginal: comp.nombre_original || 'comprobante.webp',
                        vencimientoId: firstVencimientoId
                    });
                    savedFiles.push(saved.archivo_url);
                    const notaVal = comp.nota ? String(comp.nota).trim().slice(0, 255) : null;
                    const [cIns] = await db.query(
                        `INSERT INTO recordatorios_pagos_comprobantes
                            (vencimiento_id, abono_id, nombre_original, archivo_url, mime_type, tamano_bytes, ancho, alto, nota, uploaded_by)
                         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                        [
                            firstVencimientoId,
                            createdAbonoId,
                            saved.nombre_original,
                            saved.archivo_url,
                            saved.mime_type,
                            saved.tamano_bytes,
                            comp.ancho ? parseInt(comp.ancho, 10) || null : null,
                            comp.alto ? parseInt(comp.alto, 10) || null : null,
                            notaVal,
                            actor
                        ]
                    );
                    if (cIns?.insertId) insertedComprobanteIds.push(cIns.insertId);
                    savedComprobantes.push({
                        id: cIns?.insertId || null,
                        ...saved,
                        nota: notaVal,
                        abono_id: createdAbonoId,
                        signed_url: signUploadUrl(saved.archivo_url)
                    });
                }
            } catch (postCommitErr) {
                for (const fileUrl of savedFiles) {
                    try { recordatoriosPagosService.deleteReceiptFile(fileUrl); } catch (_) { /* noop */ }
                }
                for (const cid of insertedComprobanteIds) {
                    try { await db.query('DELETE FROM recordatorios_pagos_comprobantes WHERE id = ?', [cid]); } catch (_) { /* noop */ }
                }
                if (createdAbonoId) {
                    try { await db.query('DELETE FROM recordatorios_pagos_abonos WHERE id = ?', [createdAbonoId]); } catch (_) { /* noop */ }
                }
                if (createdMetaVenId) {
                    try { await db.query('DELETE FROM recordatorios_vencimientos_meta WHERE vencimiento_id = ?', [createdMetaVenId]); } catch (_) { /* noop */ }
                }
                throw postCommitErr;
            }
        }

        res.json({
            success: true,
            recordatorio_id: Number(recordatorioId),
            first_vencimiento_id: firstVencimientoId ? Number(firstVencimientoId) : null,
            abono_id: createdAbonoId ? Number(createdAbonoId) : null,
            comprobantes: savedComprobantes,
            message: preservePaidSchedule
                ? 'Recordatorio actualizado (se conservaron las cuotas existentes con pagos o abonos registrados).'
                : 'Recordatorio Guardado!'
        });
    } catch (error) { sendSafeError(res, error, 'Error al guardar recordatorio'); }
});

router.put('/operaciones/recordatorios/pagar/:id', authenticateToken, requirePermission(['manage_recordatorios', '/dashboard/operaciones/recordatorios']), async (req, res) => {
    try {
        const { id } = req.params;
        const { forma_pago, fecha_cancelacion } = req.body;
        const safeFormaPago = String(forma_pago || '').trim().slice(0, 50);
        const externalDb = await getExternalDb();
        await externalDb.query("UPDATE web_rc_recordatorios_vencimientos SET estado = 'C', fecha_cancelacion = ?, forma_pago = ? WHERE id = ?", [fecha_cancelacion, safeFormaPago, id]);
        res.json({ success: true, message: 'Pago Realizado!' });
    } catch (error) { sendSafeError(res, error, 'Error al registrar pago'); }
});

router.patch('/operaciones/recordatorios/vencimiento/:id', authenticateToken, requirePermission(recordatoriosManagePerms), async (req, res) => {
    try {
        const { id } = req.params;
        const { forma_pago, fecha_cancelacion, observacion, id_recordatorio } = req.body;
        const safeFormaPago = forma_pago !== undefined ? String(forma_pago || '').trim().slice(0, 50) : undefined;
        const safeObs = observacion !== undefined ? String(observacion || '').trim().slice(0, 50) : undefined;
        const externalDb = await getExternalDb();

        if (safeFormaPago !== undefined) {
            if (fecha_cancelacion) {
                await externalDb.query(
                    'UPDATE web_rc_recordatorios_vencimientos SET forma_pago = ?, fecha_cancelacion = ? WHERE id = ?',
                    [safeFormaPago, fecha_cancelacion, id]
                );
            } else {
                await externalDb.query(
                    'UPDATE web_rc_recordatorios_vencimientos SET forma_pago = ? WHERE id = ?',
                    [safeFormaPago, id]
                );
            }
        }

        if (safeObs !== undefined) {
            let parentId = id_recordatorio;
            if (!parentId) {
                const [vRows] = await externalDb.query('SELECT id_recordatorio FROM web_rc_recordatorios_vencimientos WHERE id = ? LIMIT 1', [id]);
                parentId = vRows[0]?.id_recordatorio;
            }
            if (parentId) {
                await externalDb.query(
                    'UPDATE web_rc_recordatorios SET forma_pago = ? WHERE id = ?',
                    [safeObs, parentId]
                );
            }
        }

        res.json({
            success: true,
            message: 'Método de pago actualizado',
            forma_pago: safeFormaPago,
            observacion: safeObs
        });
    } catch (error) {
        sendSafeError(res, error, 'Error al actualizar forma de pago');
    }
});

router.delete('/operaciones/recordatorios/vencimiento/:id', authenticateToken, requirePermission(['manage_recordatorios', '/dashboard/operaciones/recordatorios']), async (req, res) => {
    try {
        const db = getDb();
        const externalDb = await getExternalDb();
        const venId = parseInt(req.params.id, 10);
        await externalDb.query("DELETE FROM web_rc_recordatorios_vencimientos WHERE id = ?", [venId]);
        try {
            await recordatoriosPagosService.ensureRecordatoriosPagosTables(db);
            const [comps] = await db.query('SELECT archivo_url FROM recordatorios_pagos_comprobantes WHERE vencimiento_id = ?', [venId]);
            await db.query('DELETE FROM recordatorios_pagos_comprobantes WHERE vencimiento_id = ?', [venId]);
            await db.query('DELETE FROM recordatorios_pagos_abonos WHERE vencimiento_id = ?', [venId]);
            await db.query('DELETE FROM recordatorios_vencimientos_meta WHERE vencimiento_id = ?', [venId]);
            for (const c of comps) {
                const [refRows] = await db.query(
                    'SELECT COUNT(*) AS cnt FROM recordatorios_pagos_comprobantes WHERE archivo_url = ?',
                    [c.archivo_url]
                );
                if (Number(refRows?.[0]?.cnt || 0) === 0) {
                    recordatoriosPagosService.deleteReceiptFile(c.archivo_url);
                }
            }
        } catch (cleanupErr) {
            console.warn('[Recordatorios] Aviso limpiando abonos/comprobantes al eliminar vencimiento:', cleanupErr.message);
        }
        res.json({ success: true, message: 'Recordatorio Eliminado!' });
    } catch (error) { sendSafeError(res, error, 'Error al eliminar vencimiento'); }
});

// --- CONTROL DE PAGOS AVANZADO: MULTI-ABONOS, PARCIALES, COMPROBANTES Y SUGERENCIAS ---

router.get('/operaciones/recordatorios/vencimiento/:id/detalle', authenticateToken, requirePermission(recordatoriosViewPerms), async (req, res) => {
    try {
        const venId = parseInt(req.params.id, 10);
        if (!venId) return res.status(400).json({ message: 'ID de vencimiento inválido' });
        const db = getDb();
        const externalDb = await getExternalDb();
        const detail = await recordatoriosPagosService.getVencimientoDetail({ db, externalDb, vencimientoId: venId });
        if (!detail) return res.status(404).json({ message: 'Vencimiento no encontrado' });
        res.json(detail);
    } catch (error) {
        sendSafeError(res, error, 'Error al consultar detalle de pagos del vencimiento');
    }
});

router.patch('/operaciones/recordatorios/vencimiento/:id/meta', authenticateToken, requirePermission(recordatoriosManagePerms), async (req, res) => {
    try {
        const venId = parseInt(req.params.id, 10);
        if (!venId) return res.status(400).json({ message: 'ID de vencimiento inválido' });
        const {
            tipo_operacion,
            metodo_pago_preferido,
            cuenta_bancaria_id,
            cuenta_label,
            tarjeta_ref,
            notas_control,
            forma_pago_legacy
        } = req.body || {};

        const db = getDb();
        const externalDb = await getExternalDb();
        await recordatoriosPagosService.ensureRecordatoriosPagosTables(db);

        const [venRows] = await externalDb.query(
            'SELECT id, id_recordatorio FROM web_rc_recordatorios_vencimientos WHERE id = ? LIMIT 1',
            [venId]
        );
        if (!venRows || venRows.length === 0) {
            return res.status(404).json({ message: 'Vencimiento no encontrado' });
        }
        const recordatorioId = venRows[0].id_recordatorio;
        const normOp = recordatoriosPagosService.normalizeTipoOperacion(tipo_operacion);
        const normMetodo = metodo_pago_preferido ? recordatoriosPagosService.normalizeMetodoPago(metodo_pago_preferido) : null;
        const parsedCuentaId = cuenta_bancaria_id ? parseInt(cuenta_bancaria_id, 10) || null : null;
        const safeCuentaLabel = cuenta_label ? String(cuenta_label).trim().slice(0, 150) : null;
        const safeTarjeta = tarjeta_ref ? String(tarjeta_ref).trim().slice(0, 100) : null;
        const safeNotas = notas_control !== undefined ? String(notas_control || '').trim().slice(0, 1000) : null;
        const actor = req.user?.username || req.user?.email || 'sistema';

        await db.query(
            `INSERT INTO recordatorios_vencimientos_meta
                (vencimiento_id, recordatorio_id, tipo_operacion, metodo_pago_preferido, cuenta_bancaria_id, cuenta_label, tarjeta_ref, notas_control, updated_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
                tipo_operacion = VALUES(tipo_operacion),
                metodo_pago_preferido = COALESCE(VALUES(metodo_pago_preferido), metodo_pago_preferido),
                cuenta_bancaria_id = VALUES(cuenta_bancaria_id),
                cuenta_label = VALUES(cuenta_label),
                tarjeta_ref = VALUES(tarjeta_ref),
                notas_control = COALESCE(VALUES(notas_control), notas_control),
                updated_by = VALUES(updated_by)`,
            [venId, recordatorioId, normOp, normMetodo, parsedCuentaId, safeCuentaLabel, safeTarjeta, safeNotas, actor]
        );

        // Si el usuario preasignó una forma de pago textual o cuenta, actualizar el campo legacy si aún no hay abonos
        const [abonoCnt] = await db.query('SELECT COUNT(*) AS c FROM recordatorios_pagos_abonos WHERE vencimiento_id = ?', [venId]);
        if (Number(abonoCnt[0]?.c || 0) === 0) {
            const legacyText = String(forma_pago_legacy || safeCuentaLabel || safeTarjeta || (normMetodo ? recordatoriosPagosService.getMethodMeta(normMetodo).label : '')).trim().slice(0, 50);
            if (legacyText) {
                await externalDb.query(
                    'UPDATE web_rc_recordatorios_vencimientos SET forma_pago = ? WHERE id = ?',
                    [legacyText, venId]
                );
            }
        } else if (tipo_operacion) {
            await db.query('UPDATE recordatorios_pagos_abonos SET tipo_operacion = ? WHERE vencimiento_id = ?', [normOp, venId]);
        }

        const detail = await recordatoriosPagosService.getVencimientoDetail({ db, externalDb, vencimientoId: venId });
        res.json({ success: true, message: 'Clasificación y método actualizados', detail });
    } catch (error) {
        sendSafeError(res, error, 'Error al actualizar configuración del pago');
    }
});

router.post('/operaciones/recordatorios/vencimiento/:id/abonos', authenticateToken, requirePermission(recordatoriosManagePerms), async (req, res) => {
    try {
        const venId = parseInt(req.params.id, 10);
        if (!venId) return res.status(400).json({ message: 'ID de vencimiento inválido' });

        const {
            tipo_operacion = 'CXP',
            metodo_pago = 'TRANSFERENCIA',
            cuenta_bancaria_id = null,
            cuenta_label = null,
            tarjeta_ref = null,
            beneficiario = null,
            referencia_doc = null,
            fecha_pago,
            monto,
            notas = null,
            comprobantes = []
        } = req.body || {};

        const numericMonto = Math.round((Number(monto) || 0) * 100) / 100;
        if (!Number.isFinite(numericMonto) || numericMonto <= 0) {
            return res.status(400).json({ message: 'El monto del abono debe ser mayor a $0.00' });
        }

        const hasFechaPago = fecha_pago !== undefined && fecha_pago !== null && String(fecha_pago).trim() !== '';
        const cleanFecha = hasFechaPago ? parseStrictDBDate(fecha_pago) : getElSalvadorTodayYMD();
        if (!cleanFecha) {
            return res.status(400).json({ message: 'La fecha de pago no es válida (use YYYY-MM-DD)' });
        }

        // Pre-validar todos los comprobantes antes de insertar abono para evitar registros huérfanos
        const incomingComprobantes = Array.isArray(comprobantes) ? comprobantes.slice(0, 10) : [];
        for (const comp of incomingComprobantes) {
            if (!comp || !comp.data_url) {
                return res.status(400).json({ message: 'Cada comprobante adjunto debe incluir un archivo válido' });
            }
            try {
                recordatoriosPagosService.parseReceiptDataUrl(comp.data_url);
            } catch (parseErr) {
                return res.status(400).json({ message: parseErr.message || 'Comprobante inválido' });
            }
        }

        const db = getDb();
        const externalDb = await getExternalDb();
        await recordatoriosPagosService.ensureRecordatoriosPagosTables(db);

        const [venRows] = await externalDb.query(
            `SELECT a.id, a.id_recordatorio, b.descripcion, b.monto, c.descripcion AS ubicacion
             FROM web_rc_recordatorios_vencimientos a
             INNER JOIN web_rc_recordatorios b ON a.id_recordatorio = b.id
             LEFT JOIN web_rc_ubicaciones c ON b.id_ubicacion = c.id
             WHERE a.id = ? LIMIT 1`,
            [venId]
        );
        if (!venRows || venRows.length === 0) {
            return res.status(404).json({ message: 'Vencimiento no encontrado' });
        }
        const ven = venRows[0];

        const normOp = recordatoriosPagosService.normalizeTipoOperacion(tipo_operacion);
        const normMetodo = recordatoriosPagosService.normalizeMetodoPago(metodo_pago);
        const parsedCuentaId = cuenta_bancaria_id ? parseInt(cuenta_bancaria_id, 10) || null : null;
        const safeCuentaLabel = cuenta_label ? String(cuenta_label).trim().slice(0, 150) : null;
        const safeTarjeta = tarjeta_ref ? String(tarjeta_ref).trim().slice(0, 100) : null;
        const safeBeneficiario = beneficiario ? String(beneficiario).trim().slice(0, 150) : null;
        const safeRef = referencia_doc ? String(referencia_doc).trim().slice(0, 120) : null;
        const safeNotas = notas ? String(notas).trim().slice(0, 1000) : null;
        const actor = req.user?.username || req.user?.email || 'sistema';

        // Según preferencia: no inserta automáticamente en movimientos_bancarios;
        // queda como PENDIENTE de conciliación si tiene cuenta bancaria asociada para sugerirlo en Conciliación Bancaria.
        const estadoConciliacion = (parsedCuentaId && recordatoriosPagosService.BANK_RECONCILIABLE_METHODS.has(normMetodo))
            ? 'PENDIENTE'
            : 'NO_APLICA';

        const txResult = await runInOperacionesTransaction(db, async (conn) => {
            await conn.query('SELECT * FROM recordatorios_vencimientos_meta WHERE vencimiento_id = ? FOR UPDATE', [venId]);
            const [existingAbonos] = await conn.query(
                'SELECT * FROM recordatorios_pagos_abonos WHERE vencimiento_id = ? FOR UPDATE',
                [venId]
            );
            const existingSum = roundOperacionesMoney(
                (existingAbonos || []).reduce((acc, a) => acc + Math.max(0, Number(a.monto || 0)), 0)
            );
            const vencimientoMonto = roundOperacionesMoney(ven.monto);
            if (roundOperacionesMoney(existingSum + numericMonto) > vencimientoMonto + 0.005) {
                const restante = Math.max(0, roundOperacionesMoney(vencimientoMonto - existingSum));
                return {
                    errorStatus: 409,
                    errorBody: {
                        message: `El monto del abono ($${numericMonto.toFixed(2)}) excede el saldo pendiente ($${restante.toFixed(2)}) del vencimiento ($${vencimientoMonto.toFixed(2)}).`
                    }
                };
            }

            const [ins] = await conn.query(
                `INSERT INTO recordatorios_pagos_abonos
                    (vencimiento_id, recordatorio_id, ubicacion, descripcion_ref, tipo_operacion, metodo_pago,
                     cuenta_bancaria_id, cuenta_label, tarjeta_ref, beneficiario, referencia_doc, fecha_pago, monto, notas,
                     estado_conciliacion, created_by)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    venId,
                    ven.id_recordatorio,
                    String(ven.ubicacion || '').slice(0, 120),
                    String(ven.descripcion || '').slice(0, 150),
                    normOp,
                    normMetodo,
                    parsedCuentaId,
                    safeCuentaLabel,
                    safeTarjeta,
                    safeBeneficiario,
                    safeRef,
                    cleanFecha,
                    numericMonto,
                    safeNotas,
                    estadoConciliacion,
                    actor
                ]
            );
            const createdAbonoId = ins.insertId;

            const savedPaths = [];
            const insertedComprobanteIds = [];
            try {
                // Actualizar meta con el tipo_operacion y método más reciente
                await conn.query(
                    `INSERT INTO recordatorios_vencimientos_meta
                        (vencimiento_id, recordatorio_id, tipo_operacion, metodo_pago_preferido, cuenta_bancaria_id, cuenta_label, tarjeta_ref, updated_by)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                     ON DUPLICATE KEY UPDATE
                        tipo_operacion = VALUES(tipo_operacion),
                        metodo_pago_preferido = VALUES(metodo_pago_preferido),
                        cuenta_bancaria_id = COALESCE(VALUES(cuenta_bancaria_id), cuenta_bancaria_id),
                        cuenta_label = COALESCE(VALUES(cuenta_label), cuenta_label),
                        tarjeta_ref = COALESCE(VALUES(tarjeta_ref), tarjeta_ref),
                        updated_by = VALUES(updated_by)`,
                    [venId, ven.id_recordatorio, normOp, normMetodo, parsedCuentaId, safeCuentaLabel, safeTarjeta, actor]
                );

                // Guardar comprobantes adjuntos (si se enviaron múltiples archivos junto al abono)
                if (incomingComprobantes.length > 0) {
                    for (const comp of incomingComprobantes) {
                        const saved = recordatoriosPagosService.saveReceiptBase64({
                            dataUrl: comp.data_url,
                            nombreOriginal: comp.nombre_original || 'comprobante.webp',
                            vencimientoId: venId
                        });
                        savedPaths.push(saved.archivo_url);
                        const [cIns] = await conn.query(
                            `INSERT INTO recordatorios_pagos_comprobantes
                                (vencimiento_id, abono_id, nombre_original, archivo_url, mime_type, tamano_bytes, ancho, alto, nota, uploaded_by)
                             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                            [
                                venId,
                                createdAbonoId,
                                saved.nombre_original,
                                saved.archivo_url,
                                saved.mime_type,
                                saved.tamano_bytes,
                                comp.ancho ? parseInt(comp.ancho, 10) || null : null,
                                comp.alto ? parseInt(comp.alto, 10) || null : null,
                                comp.nota ? String(comp.nota).trim().slice(0, 255) : null,
                                actor
                            ]
                        );
                        if (cIns?.insertId) insertedComprobanteIds.push(cIns.insertId);
                    }
                }
            } catch (writeErr) {
                for (const pUrl of savedPaths) {
                    try { recordatoriosPagosService.deleteReceiptFile(pUrl); } catch (_) { /* noop */ }
                }
                for (const cid of insertedComprobanteIds) {
                    try { await conn.query('DELETE FROM recordatorios_pagos_comprobantes WHERE id = ?', [cid]); } catch (_) { /* noop */ }
                }
                try { await conn.query('DELETE FROM recordatorios_pagos_abonos WHERE id = ?', [createdAbonoId]); } catch (_) { /* noop */ }
                throw writeErr;
            }

            return { abonoId: createdAbonoId };
        });

        if (txResult?.errorStatus) {
            return res.status(txResult.errorStatus).json(txResult.errorBody);
        }
        const abonoId = txResult.abonoId;

        const synced = await recordatoriosPagosService.syncVencimientoWithAbonos({ db, externalDb, vencimientoId: venId });
        const detail = await recordatoriosPagosService.getVencimientoDetail({ db, externalDb, vencimientoId: venId });

        const msg = synced?.balance?.estado_pago === 'CANCELADO'
            ? 'Pago registrado y saldo liquidado al 100% (CANCELADO)'
            : `Abono parcial registrado (${synced?.balance?.porcentaje_pagado || 0}% · Saldo pendiente: $${Number(synced?.balance?.saldo_pendiente || 0).toFixed(2)})`;

        res.status(201).json({ success: true, message: msg, abono_id: abonoId, detail });
    } catch (error) {
        sendSafeError(res, error, 'Error al registrar abono/pago');
    }
});

router.post('/operaciones/recordatorios/vencimiento/:id/abonos/lote', authenticateToken, requirePermission(recordatoriosManagePerms), async (req, res) => {
    try {
        const venId = parseInt(req.params.id, 10);
        if (!venId) return res.status(400).json({ message: 'ID de vencimiento inválido' });

        const { tipo_operacion = 'CXP', items = [] } = req.body || {};
        if (!Array.isArray(items) || items.length === 0) {
            return res.status(400).json({ message: 'Debes incluir al menos un abono o nota de crédito en el lote.' });
        }
        if (items.length > 10) {
            return res.status(400).json({ message: 'El lote admite un máximo de 10 abonos/NC por operación.' });
        }

        const normDefaultOp = recordatoriosPagosService.normalizeTipoOperacion(tipo_operacion);
        const actor = req.user?.username || req.user?.email || 'sistema';
        const validatedItems = [];
        let totalComprobantes = 0;

        for (let idx = 0; idx < items.length; idx++) {
            const raw = items[idx] || {};
            const numericMonto = roundOperacionesMoney(raw.monto);
            if (!Number.isFinite(numericMonto) || numericMonto <= 0) {
                return res.status(400).json({ message: `El ítem #${idx + 1} del lote debe tener un monto mayor a $0.00.` });
            }
            const hasFecha = raw.fecha_pago !== undefined && raw.fecha_pago !== null && String(raw.fecha_pago).trim() !== '';
            const cleanFecha = hasFecha ? parseStrictDBDate(raw.fecha_pago) : getElSalvadorTodayYMD();
            if (!cleanFecha) {
                return res.status(400).json({ message: `La fecha del ítem #${idx + 1} no es válida (use YYYY-MM-DD).` });
            }

            const itemComps = Array.isArray(raw.comprobantes) ? raw.comprobantes.slice(0, 5) : [];
            totalComprobantes += itemComps.length;
            if (totalComprobantes > 15) {
                return res.status(400).json({ message: 'El lote supera el máximo de 15 comprobantes adjuntos.' });
            }
            for (const comp of itemComps) {
                if (!comp || !comp.data_url) {
                    return res.status(400).json({ message: `El comprobante del ítem #${idx + 1} no contiene un archivo válido.` });
                }
                try {
                    recordatoriosPagosService.parseReceiptDataUrl(comp.data_url);
                } catch (parseErr) {
                    return res.status(400).json({ message: `Ítem #${idx + 1}: ${parseErr.message || 'Comprobante inválido'}` });
                }
            }

            const normOp = raw.tipo_operacion ? recordatoriosPagosService.normalizeTipoOperacion(raw.tipo_operacion) : normDefaultOp;
            const normMetodo = recordatoriosPagosService.normalizeMetodoPago(raw.metodo_pago || 'TRANSFERENCIA');
            const parsedCuentaId = raw.cuenta_bancaria_id ? parseInt(raw.cuenta_bancaria_id, 10) || null : null;
            const safeCuentaLabel = raw.cuenta_label ? String(raw.cuenta_label).trim().slice(0, 150) : null;
            const safeTarjeta = raw.tarjeta_ref ? String(raw.tarjeta_ref).trim().slice(0, 100) : null;
            const safeBeneficiario = raw.beneficiario ? String(raw.beneficiario).trim().slice(0, 150) : null;
            const safeRef = raw.referencia_doc ? String(raw.referencia_doc).trim().slice(0, 120) : null;
            const safeNotas = raw.notas ? String(raw.notas).trim().slice(0, 1000) : null;
            const estadoConciliacion = (parsedCuentaId && recordatoriosPagosService.BANK_RECONCILIABLE_METHODS.has(normMetodo))
                ? 'PENDIENTE'
                : 'NO_APLICA';

            validatedItems.push({
                normOp,
                normMetodo,
                parsedCuentaId,
                safeCuentaLabel,
                safeTarjeta,
                safeBeneficiario,
                safeRef,
                cleanFecha,
                numericMonto,
                safeNotas,
                estadoConciliacion,
                comprobantes: itemComps
            });
        }

        const batchTotal = roundOperacionesMoney(validatedItems.reduce((acc, it) => acc + it.numericMonto, 0));
        const ncTotal = roundOperacionesMoney(
            validatedItems.filter(it => it.normMetodo === 'NOTA_CREDITO').reduce((acc, it) => acc + it.numericMonto, 0)
        );
        const otrosTotal = roundOperacionesMoney(batchTotal - ncTotal);

        const db = getDb();
        const externalDb = await getExternalDb();
        await recordatoriosPagosService.ensureRecordatoriosPagosTables(db);

        const [venRows] = await externalDb.query(
            `SELECT a.id, a.id_recordatorio, b.descripcion, b.monto, c.descripcion AS ubicacion
             FROM web_rc_recordatorios_vencimientos a
             INNER JOIN web_rc_recordatorios b ON a.id_recordatorio = b.id
             LEFT JOIN web_rc_ubicaciones c ON b.id_ubicacion = c.id
             WHERE a.id = ? LIMIT 1`,
            [venId]
        );
        if (!venRows || venRows.length === 0) {
            return res.status(404).json({ message: 'Vencimiento no encontrado' });
        }
        const ven = venRows[0];

        const txResult = await runInOperacionesTransaction(db, async (conn) => {
            await conn.query('SELECT * FROM recordatorios_vencimientos_meta WHERE vencimiento_id = ? FOR UPDATE', [venId]);
            const [existingAbonos] = await conn.query(
                'SELECT * FROM recordatorios_pagos_abonos WHERE vencimiento_id = ? FOR UPDATE',
                [venId]
            );
            const existingSum = roundOperacionesMoney(
                (existingAbonos || []).reduce((acc, a) => acc + Math.max(0, Number(a.monto || 0)), 0)
            );
            const vencimientoMonto = roundOperacionesMoney(ven.monto);
            if (roundOperacionesMoney(existingSum + batchTotal) > vencimientoMonto + 0.005) {
                const restante = Math.max(0, roundOperacionesMoney(vencimientoMonto - existingSum));
                return {
                    errorStatus: 409,
                    errorBody: {
                        message: `El total del lote ($${batchTotal.toFixed(2)}) excede el saldo pendiente ($${restante.toFixed(2)}) del vencimiento ($${vencimientoMonto.toFixed(2)}).`
                    }
                };
            }

            const createdAbonoIds = [];
            const savedPaths = [];
            const insertedComprobanteIds = [];

            try {
                for (const it of validatedItems) {
                    const [ins] = await conn.query(
                        `INSERT INTO recordatorios_pagos_abonos
                            (vencimiento_id, recordatorio_id, ubicacion, descripcion_ref, tipo_operacion, metodo_pago,
                             cuenta_bancaria_id, cuenta_label, tarjeta_ref, beneficiario, referencia_doc, fecha_pago, monto, notas,
                             estado_conciliacion, created_by)
                         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                        [
                            venId,
                            ven.id_recordatorio,
                            String(ven.ubicacion || '').slice(0, 120),
                            String(ven.descripcion || '').slice(0, 150),
                            it.normOp,
                            it.normMetodo,
                            it.parsedCuentaId,
                            it.safeCuentaLabel,
                            it.safeTarjeta,
                            it.safeBeneficiario,
                            it.safeRef,
                            it.cleanFecha,
                            it.numericMonto,
                            it.safeNotas,
                            it.estadoConciliacion,
                            actor
                        ]
                    );
                    const createdAbonoId = ins.insertId;
                    createdAbonoIds.push(createdAbonoId);

                    for (const comp of it.comprobantes) {
                        const saved = recordatoriosPagosService.saveReceiptBase64({
                            dataUrl: comp.data_url,
                            nombreOriginal: comp.nombre_original || 'comprobante.webp',
                            vencimientoId: venId
                        });
                        savedPaths.push(saved.archivo_url);
                        const [cIns] = await conn.query(
                            `INSERT INTO recordatorios_pagos_comprobantes
                                (vencimiento_id, abono_id, nombre_original, archivo_url, mime_type, tamano_bytes, ancho, alto, nota, uploaded_by)
                             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                            [
                                venId,
                                createdAbonoId,
                                saved.nombre_original,
                                saved.archivo_url,
                                saved.mime_type,
                                saved.tamano_bytes,
                                comp.ancho ? parseInt(comp.ancho, 10) || null : null,
                                comp.alto ? parseInt(comp.alto, 10) || null : null,
                                comp.nota ? String(comp.nota).trim().slice(0, 255) : null,
                                actor
                            ]
                        );
                        if (cIns?.insertId) insertedComprobanteIds.push(cIns.insertId);
                    }
                }

                // Actualizar meta con el último ítem que tenga cuenta bancaria o con el último ítem del lote
                const metaSource = [...validatedItems].reverse().find(it => it.parsedCuentaId) || validatedItems[validatedItems.length - 1];
                await conn.query(
                    `INSERT INTO recordatorios_vencimientos_meta
                        (vencimiento_id, recordatorio_id, tipo_operacion, metodo_pago_preferido, cuenta_bancaria_id, cuenta_label, tarjeta_ref, updated_by)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                     ON DUPLICATE KEY UPDATE
                        tipo_operacion = VALUES(tipo_operacion),
                        metodo_pago_preferido = VALUES(metodo_pago_preferido),
                        cuenta_bancaria_id = COALESCE(VALUES(cuenta_bancaria_id), cuenta_bancaria_id),
                        cuenta_label = COALESCE(VALUES(cuenta_label), cuenta_label),
                        tarjeta_ref = COALESCE(VALUES(tarjeta_ref), tarjeta_ref),
                        updated_by = VALUES(updated_by)`,
                    [
                        venId,
                        ven.id_recordatorio,
                        metaSource.normOp,
                        metaSource.normMetodo,
                        metaSource.parsedCuentaId,
                        metaSource.safeCuentaLabel,
                        metaSource.safeTarjeta,
                        actor
                    ]
                );
            } catch (writeErr) {
                for (const pUrl of savedPaths) {
                    try { recordatoriosPagosService.deleteReceiptFile(pUrl); } catch (_) { /* noop */ }
                }
                for (const cid of insertedComprobanteIds) {
                    try { await conn.query('DELETE FROM recordatorios_pagos_comprobantes WHERE id = ?', [cid]); } catch (_) { /* noop */ }
                }
                for (const aid of createdAbonoIds) {
                    try { await conn.query('DELETE FROM recordatorios_pagos_abonos WHERE id = ?', [aid]); } catch (_) { /* noop */ }
                }
                throw writeErr;
            }

            return { abonoIds: createdAbonoIds };
        });

        if (txResult?.errorStatus) {
            return res.status(txResult.errorStatus).json(txResult.errorBody);
        }

        const synced = await recordatoriosPagosService.syncVencimientoWithAbonos({ db, externalDb, vencimientoId: venId });
        const detail = await recordatoriosPagosService.getVencimientoDetail({ db, externalDb, vencimientoId: venId });

        const count = txResult.abonoIds.length;
        const msg = synced?.balance?.estado_pago === 'CANCELADO'
            ? `Lote de ${count} abono(s)/NC por $${batchTotal.toFixed(2)} aplicado y saldo liquidado al 100% (CANCELADO)`
            : `Lote de ${count} abono(s)/NC por $${batchTotal.toFixed(2)} aplicado (${synced?.balance?.porcentaje_pagado || 0}% · Saldo pendiente: $${Number(synced?.balance?.saldo_pendiente || 0).toFixed(2)})`;

        res.status(201).json({
            success: true,
            message: msg,
            abono_ids: txResult.abonoIds,
            count,
            batch_total: batchTotal,
            nc_total: ncTotal,
            otros_total: otrosTotal,
            detail
        });
    } catch (error) {
        sendSafeError(res, error, 'Error al registrar lote de abonos/NC');
    }
});

router.put('/operaciones/recordatorios/abonos/:abonoId', authenticateToken, requirePermission(recordatoriosManagePerms), async (req, res) => {
    try {
        const abonoId = parseInt(req.params.abonoId, 10);
        if (!abonoId) return res.status(400).json({ message: 'ID de abono inválido' });

        const db = getDb();
        const externalDb = await getExternalDb();
        await recordatoriosPagosService.ensureRecordatoriosPagosTables(db);

        const txResult = await runInOperacionesTransaction(db, async (conn) => {
            const [existingRows] = await conn.query(
                'SELECT * FROM recordatorios_pagos_abonos WHERE id = ? LIMIT 1 FOR UPDATE',
                [abonoId]
            );
            if (!existingRows || existingRows.length === 0) {
                return { errorStatus: 404, errorBody: { message: 'Abono no encontrado' } };
            }
            const existing = existingRows[0];

            const {
                tipo_operacion = existing.tipo_operacion,
                metodo_pago = existing.metodo_pago,
                cuenta_bancaria_id = existing.cuenta_bancaria_id,
                cuenta_label = existing.cuenta_label,
                tarjeta_ref = existing.tarjeta_ref,
                beneficiario = existing.beneficiario,
                referencia_doc = existing.referencia_doc,
                fecha_pago = existing.fecha_pago,
                monto = existing.monto,
                notas = existing.notas
            } = req.body || {};

            const numericMonto = Math.round((Number(monto) || 0) * 100) / 100;
            if (!Number.isFinite(numericMonto) || numericMonto <= 0) {
                return { errorStatus: 400, errorBody: { message: 'El monto del abono debe ser mayor a $0.00' } };
            }
            const hasBodyFechaPago = req.body?.fecha_pago !== undefined && req.body?.fecha_pago !== null && String(req.body.fecha_pago).trim() !== '';
            const cleanFecha = hasBodyFechaPago
                ? parseStrictDBDate(fecha_pago)
                : (formatDateYMD(existing.fecha_pago) || getElSalvadorTodayYMD());
            if (hasBodyFechaPago && !cleanFecha) {
                return { errorStatus: 400, errorBody: { message: 'La fecha de pago no es válida (use YYYY-MM-DD)' } };
            }

            await conn.query('SELECT * FROM recordatorios_vencimientos_meta WHERE vencimiento_id = ? FOR UPDATE', [existing.vencimiento_id]);
            const [venAbonos] = await conn.query(
                'SELECT * FROM recordatorios_pagos_abonos WHERE vencimiento_id = ? FOR UPDATE',
                [existing.vencimiento_id]
            );
            const [venRows] = await externalDb.query(
                `SELECT a.id, a.id_recordatorio, b.descripcion, b.monto, c.descripcion AS ubicacion
                 FROM web_rc_recordatorios_vencimientos a
                 INNER JOIN web_rc_recordatorios b ON a.id_recordatorio = b.id
                 LEFT JOIN web_rc_ubicaciones c ON b.id_ubicacion = c.id
                 WHERE a.id = ? LIMIT 1`,
                [existing.vencimiento_id]
            );
            if (venRows && venRows.length > 0) {
                const existingOtherSum = roundOperacionesMoney(
                    (venAbonos || [])
                        .filter((a) => Number(a.id) !== Number(abonoId))
                        .reduce((acc, a) => acc + Math.max(0, Number(a.monto || 0)), 0)
                );
                const vencimientoMonto = roundOperacionesMoney(venRows[0].monto);
                if (roundOperacionesMoney(existingOtherSum + numericMonto) > vencimientoMonto + 0.005) {
                    const maxPermitido = Math.max(0, roundOperacionesMoney(vencimientoMonto - existingOtherSum));
                    return {
                        errorStatus: 409,
                        errorBody: {
                            message: `El monto actualizado ($${numericMonto.toFixed(2)}) excede el saldo permitido ($${maxPermitido.toFixed(2)}) del vencimiento ($${vencimientoMonto.toFixed(2)}).`
                        }
                    };
                }
            }

            const normOp = recordatoriosPagosService.normalizeTipoOperacion(tipo_operacion);
            const normMetodo = recordatoriosPagosService.normalizeMetodoPago(metodo_pago);
            const parsedCuentaId = cuenta_bancaria_id ? parseInt(cuenta_bancaria_id, 10) || null : null;
            const estadoConc = existing.estado_conciliacion === 'CONCILIADO'
                ? 'CONCILIADO'
                : ((parsedCuentaId && recordatoriosPagosService.BANK_RECONCILIABLE_METHODS.has(normMetodo)) ? 'PENDIENTE' : 'NO_APLICA');

            await conn.query(
                `UPDATE recordatorios_pagos_abonos
                 SET tipo_operacion = ?, metodo_pago = ?, cuenta_bancaria_id = ?, cuenta_label = ?,
                     tarjeta_ref = ?, beneficiario = ?, referencia_doc = ?, fecha_pago = ?, monto = ?, notas = ?,
                     estado_conciliacion = ?
                 WHERE id = ?`,
                [
                    normOp,
                    normMetodo,
                    parsedCuentaId,
                    cuenta_label ? String(cuenta_label).trim().slice(0, 150) : null,
                    tarjeta_ref ? String(tarjeta_ref).trim().slice(0, 100) : null,
                    beneficiario ? String(beneficiario).trim().slice(0, 150) : null,
                    referencia_doc ? String(referencia_doc).trim().slice(0, 120) : null,
                    cleanFecha,
                    numericMonto,
                    notas ? String(notas).trim().slice(0, 1000) : null,
                    estadoConc,
                    abonoId
                ]
            );

            return { vencimientoId: existing.vencimiento_id };
        });

        if (txResult?.errorStatus) {
            return res.status(txResult.errorStatus).json(txResult.errorBody);
        }

        await recordatoriosPagosService.syncVencimientoWithAbonos({ db, externalDb, vencimientoId: txResult.vencimientoId });
        const detail = await recordatoriosPagosService.getVencimientoDetail({ db, externalDb, vencimientoId: txResult.vencimientoId });
        res.json({ success: true, message: 'Abono actualizado correctamente', detail });
    } catch (error) {
        sendSafeError(res, error, 'Error al actualizar abono');
    }
});

router.post('/operaciones/recordatorios/analizar-comprobante', authenticateToken, requirePermission(recordatoriosViewPerms), async (req, res) => {
    try {
        const {
            data_url = null,
            archivo_url = null,
            dte_json = null,
            nombre_original = '',
            contexto = {}
        } = req.body || {};

        if (!data_url && !archivo_url && !dte_json) {
            return res.status(400).json({ message: 'Debe proporcionar un comprobante (imagen, PDF o JSON DTE) para analizar.' });
        }

        const db = getDb();
        const externalDb = await getExternalDb().catch(() => null);
        const analisis = await recordatoriosPagosService.analyzePaymentReceiptWithAI({
            dataUrl: data_url,
            archivoUrl: archivo_url,
            dteJson: dte_json,
            nombreOriginal: nombre_original,
            db,
            externalDb,
            contexto: contexto && typeof contexto === 'object' ? contexto : {}
        });

        res.json({
            ok: true,
            analisis
        });
    } catch (error) {
        sendSafeError(res, error, 'No se pudo leer el comprobante con IA');
    }
});

// Análisis determinista en lote (o individual) de archivos JSON DTE oficiales de Hacienda El Salvador (<10 ms, $0 IA)
router.post('/operaciones/recordatorios/analizar-dte-json', authenticateToken, requirePermission(recordatoriosViewPerms), async (req, res) => {
    try {
        const body = req.body || {};
        const rawItems = Array.isArray(body.items)
            ? body.items.slice(0, 30)
            : (body.dte_json ? [{ dte_json: body.dte_json, nombre_original: body.nombre_original || 'dte.json', contexto: body.contexto || {} }] : []);

        if (rawItems.length === 0) {
            return res.status(400).json({ message: 'Debe proporcionar al menos un archivo JSON DTE para analizar.' });
        }

        const db = getDb();
        const externalDb = await getExternalDb().catch(() => null);
        let ubicaciones = [];
        if (externalDb) {
            try {
                const [uRows] = await externalDb.query('SELECT id, descripcion FROM web_rc_ubicaciones ORDER BY id ASC');
                ubicaciones = uRows || [];
            } catch (_) {
                ubicaciones = [];
            }
        }

        const resultados = [];
        for (let i = 0; i < rawItems.length; i += 1) {
            const it = rawItems[i] || {};
            try {
                const analisis = await recordatoriosPagosService.analyzePaymentReceiptWithAI({
                    dteJson: it.dte_json,
                    nombreOriginal: it.nombre_original || `dte_${i + 1}.json`,
                    db,
                    externalDb,
                    ubicaciones,
                    contexto: it.contexto && typeof it.contexto === 'object' ? it.contexto : {}
                });
                resultados.push({ ok: true, index: i, analisis });
            } catch (itemErr) {
                resultados.push({
                    ok: false,
                    index: i,
                    nombre_original: String(it.nombre_original || `dte_${i + 1}.json`).slice(0, 120),
                    error: itemErr?.message || 'JSON DTE inválido'
                });
            }
        }

        res.json({
            ok: true,
            total: resultados.length,
            exitosos: resultados.filter((r) => r.ok).length,
            resultados,
            analisis: resultados[0]?.ok ? resultados[0].analisis : null
        });
    } catch (error) {
        sendSafeError(res, error, 'No se pudo procesar el lote JSON DTE');
    }
});

router.delete('/operaciones/recordatorios/abonos/:abonoId', authenticateToken, requirePermission(recordatoriosManagePerms), async (req, res) => {
    try {
        const abonoId = parseInt(req.params.abonoId, 10);
        if (!abonoId) return res.status(400).json({ message: 'ID de abono inválido' });

        const db = getDb();
        const externalDb = await getExternalDb();
        await recordatoriosPagosService.ensureRecordatoriosPagosTables(db);

        const [existingRows] = await db.query('SELECT * FROM recordatorios_pagos_abonos WHERE id = ? LIMIT 1', [abonoId]);
        if (!existingRows || existingRows.length === 0) {
            return res.status(404).json({ message: 'Abono no encontrado' });
        }
        const existing = existingRows[0];

        // Desvincular comprobantes de este abono (manteniéndolos en el vencimiento para no perder evidencia)
        await db.query('UPDATE recordatorios_pagos_comprobantes SET abono_id = NULL WHERE abono_id = ?', [abonoId]);
        await db.query('DELETE FROM recordatorios_pagos_abonos WHERE id = ?', [abonoId]);

        await recordatoriosPagosService.syncVencimientoWithAbonos({
            db,
            externalDb,
            vencimientoId: existing.vencimiento_id,
            forcePendingOnEmpty: true
        });
        const detail = await recordatoriosPagosService.getVencimientoDetail({ db, externalDb, vencimientoId: existing.vencimiento_id });
        res.json({ success: true, message: 'Abono eliminado y saldo recalculado', detail });
    } catch (error) {
        sendSafeError(res, error, 'Error al eliminar abono');
    }
});

router.post('/operaciones/recordatorios/vencimiento/:id/comprobantes', authenticateToken, requirePermission(recordatoriosManagePerms), async (req, res) => {
    try {
        const venId = parseInt(req.params.id, 10);
        if (!venId) return res.status(400).json({ message: 'ID de vencimiento inválido' });

        const { abono_id = null, comprobantes = [] } = req.body || {};
        if (!Array.isArray(comprobantes) || comprobantes.length === 0) {
            return res.status(400).json({ message: 'Debe adjuntar al menos un comprobante' });
        }

        const slice = comprobantes.slice(0, 10);
        for (const comp of slice) {
            if (!comp || !comp.data_url) {
                return res.status(400).json({ message: 'Cada comprobante debe incluir un archivo válido' });
            }
            try {
                recordatoriosPagosService.parseReceiptDataUrl(comp.data_url);
            } catch (parseErr) {
                return res.status(400).json({ message: parseErr.message || 'Comprobante inválido' });
            }
        }

        const db = getDb();
        const externalDb = await getExternalDb();
        await recordatoriosPagosService.ensureRecordatoriosPagosTables(db);

        const [venRows] = await externalDb.query(
            'SELECT id FROM web_rc_recordatorios_vencimientos WHERE id = ? LIMIT 1',
            [venId]
        );
        if (!venRows || venRows.length === 0) {
            return res.status(404).json({ message: 'Vencimiento no encontrado' });
        }

        const actor = req.user?.username || req.user?.email || 'sistema';
        const parsedAbonoId = abono_id ? parseInt(abono_id, 10) || null : null;
        const inserted = [];
        const savedPaths = [];
        const insertedIds = [];

        try {
            for (const comp of slice) {
                const saved = recordatoriosPagosService.saveReceiptBase64({
                    dataUrl: comp.data_url,
                    nombreOriginal: comp.nombre_original || 'comprobante.webp',
                    vencimientoId: venId
                });
                savedPaths.push(saved.archivo_url);
                const notaVal = comp.nota ? String(comp.nota).trim().slice(0, 255) : null;
                const [ins] = await db.query(
                    `INSERT INTO recordatorios_pagos_comprobantes
                        (vencimiento_id, abono_id, nombre_original, archivo_url, mime_type, tamano_bytes, ancho, alto, nota, uploaded_by)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                    [
                        venId,
                        parsedAbonoId,
                        saved.nombre_original,
                        saved.archivo_url,
                        saved.mime_type,
                        saved.tamano_bytes,
                        comp.ancho ? parseInt(comp.ancho, 10) || null : null,
                        comp.alto ? parseInt(comp.alto, 10) || null : null,
                        notaVal,
                        actor
                    ]
                );
                if (ins?.insertId) insertedIds.push(ins.insertId);
                inserted.push({
                    id: ins.insertId,
                    ...saved,
                    nota: notaVal,
                    signed_url: signUploadUrl(saved.archivo_url)
                });
            }
        } catch (uploadErr) {
            for (const pUrl of savedPaths) {
                try { recordatoriosPagosService.deleteReceiptFile(pUrl); } catch (_) { /* noop */ }
            }
            for (const cid of insertedIds) {
                try { await db.query('DELETE FROM recordatorios_pagos_comprobantes WHERE id = ?', [cid]); } catch (_) { /* noop */ }
            }
            throw uploadErr;
        }

        const detail = await recordatoriosPagosService.getVencimientoDetail({ db, externalDb, vencimientoId: venId });
        res.status(201).json({
            success: true,
            message: `${inserted.length} comprobante(s) guardado(s) correctamente`,
            comprobantes: inserted,
            detail
        });
    } catch (error) {
        sendSafeError(res, error, 'Error al subir comprobante(s)');
    }
});

router.patch('/operaciones/recordatorios/comprobantes/:comprobanteId', authenticateToken, requirePermission(recordatoriosManagePerms), async (req, res) => {
    try {
        const compId = parseInt(req.params.comprobanteId, 10);
        if (!compId) return res.status(400).json({ message: 'ID de comprobante inválido' });

        const db = getDb();
        const externalDb = await getExternalDb();
        await recordatoriosPagosService.ensureRecordatoriosPagosTables(db);

        const [rows] = await db.query('SELECT * FROM recordatorios_pagos_comprobantes WHERE id = ? LIMIT 1', [compId]);
        if (!rows || rows.length === 0) {
            return res.status(404).json({ message: 'Comprobante no encontrado' });
        }
        const comp = rows[0];
        const rawNota = req.body?.nota;
        const cleanNota = rawNota !== undefined && rawNota !== null
            ? (String(rawNota).trim().slice(0, 255) || null)
            : null;

        await db.query('UPDATE recordatorios_pagos_comprobantes SET nota = ? WHERE id = ?', [cleanNota, compId]);
        const detail = await recordatoriosPagosService.getVencimientoDetail({ db, externalDb, vencimientoId: comp.vencimiento_id });
        res.json({ success: true, message: 'Nota del comprobante actualizada', detail });
    } catch (error) {
        sendSafeError(res, error, 'Error al actualizar nota del comprobante');
    }
});

router.delete('/operaciones/recordatorios/comprobantes/:comprobanteId', authenticateToken, requirePermission(recordatoriosManagePerms), async (req, res) => {
    try {
        const compId = parseInt(req.params.comprobanteId, 10);
        if (!compId) return res.status(400).json({ message: 'ID de comprobante inválido' });

        const db = getDb();
        const externalDb = await getExternalDb();
        await recordatoriosPagosService.ensureRecordatoriosPagosTables(db);

        const txResult = await runInOperacionesTransaction(db, async (conn) => {
            const [rows] = await conn.query('SELECT * FROM recordatorios_pagos_comprobantes WHERE id = ? LIMIT 1 FOR UPDATE', [compId]);
            if (!rows || rows.length === 0) {
                return { errorStatus: 404, errorBody: { message: 'Comprobante no encontrado' } };
            }
            const comp = rows[0];
            await conn.query('DELETE FROM recordatorios_pagos_comprobantes WHERE id = ?', [compId]);
            const [refRows] = await conn.query(
                'SELECT COUNT(*) AS cnt FROM recordatorios_pagos_comprobantes WHERE archivo_url = ?',
                [comp.archivo_url]
            );
            return {
                comp,
                shouldUnlink: Number(refRows?.[0]?.cnt || 0) === 0
            };
        });

        if (txResult?.errorStatus) {
            return res.status(txResult.errorStatus).json(txResult.errorBody);
        }
        if (txResult.shouldUnlink) {
            recordatoriosPagosService.deleteReceiptFile(txResult.comp.archivo_url);
        }

        const detail = await recordatoriosPagosService.getVencimientoDetail({ db, externalDb, vencimientoId: txResult.comp.vencimiento_id });
        res.json({ success: true, message: 'Comprobante eliminado', detail });
    } catch (error) {
        sendSafeError(res, error, 'Error al eliminar comprobante');
    }
});

// --- PORTAL ENERGY-LATAM / PUMA ORDERS & BANK INTEGRATION ---

let portalTablesInitialized = false;
let portalInitPromise = null;

async function ensurePortalTablesAndSeed(db) {
    if (portalTablesInitialized) return;
    if (portalInitPromise) return portalInitPromise;

    portalInitPromise = (async () => {
        try {
        await db.query(`
            CREATE TABLE IF NOT EXISTS portal_pedidos (
                id INT AUTO_INCREMENT PRIMARY KEY,
                numero_orden VARCHAR(50) NOT NULL UNIQUE,
                id_estacion VARCHAR(50) NULL,
                estacion_nombre VARCHAR(150) NULL,
                fecha_pedido DATETIME NULL,
                fecha_solicitada DATE NULL,
                tipo_entrega VARCHAR(50) NULL,
                tipo_producto VARCHAR(50) NULL DEFAULT 'Bulk',
                estado VARCHAR(50) NOT NULL DEFAULT 'PENDIENTE',
                estado_original VARCHAR(50) NULL,
                razon_estado TEXT NULL,
                monto_total DECIMAL(12,2) NOT NULL DEFAULT 0.00,
                metodo_pago VARCHAR(50) NULL,
                costo_diesel DECIMAL(10,4) DEFAULT 0.0000,
                costo_regular DECIMAL(10,4) DEFAULT 0.0000,
                costo_super DECIMAL(10,4) DEFAULT 0.0000,
                costo_ion DECIMAL(10,4) DEFAULT 0.0000,
                galones_diesel DECIMAL(10,2) DEFAULT 0.00,
                galones_regular DECIMAL(10,2) DEFAULT 0.00,
                galones_super DECIMAL(10,2) DEFAULT 0.00,
                galones_ion DECIMAL(10,2) DEFAULT 0.00,
                factura_numero VARCHAR(50) NULL,
                factura_monto DECIMAL(12,2) DEFAULT 0.00,
                factura_saldo_pendiente DECIMAL(12,2) DEFAULT 0.00,
                factura_fecha_vencimiento DATE NULL,
                factura_fecha_emision DATE NULL,
                factura_pdf_url TEXT NULL,
                orden_pdf_url TEXT NULL,
                items_json LONGTEXT NULL,
                raw_data_json LONGTEXT NULL,
                estado_pago ENUM('PENDIENTE', 'PAGADO', 'PARCIAL', 'CONCILIADO') DEFAULT 'PENDIENTE',
                cuenta_bancaria_id INT NULL,
                movimiento_bancario_id INT NULL,
                cheque_id INT NULL,
                tipo_pago VARCHAR(50) DEFAULT 'Transferencia',
                referencia_pago VARCHAR(100) NULL,
                fecha_pago DATE NULL,
                monto_pagado DECIMAL(12,2) DEFAULT 0.00,
                observaciones_pago TEXT NULL,
                listo_conciliacion TINYINT(1) DEFAULT 0,
                fecha_conciliado DATE NULL,
                sincronizado_at DATETIME NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX idx_portal_orden (numero_orden),
                INDEX idx_portal_estacion (id_estacion),
                INDEX idx_portal_estado (estado),
                INDEX idx_portal_fecha (fecha_pedido),
                INDEX idx_portal_pago (estado_pago, listo_conciliacion)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);

        await db.query(`
            CREATE TABLE IF NOT EXISTS portal_resumen_cuenta (
                id INT AUTO_INCREMENT PRIMARY KEY,
                cuenta_nombre VARCHAR(150),
                cuenta_numero VARCHAR(50),
                saldo_disponible DECIMAL(12,2) DEFAULT 0.00,
                limite_credito DECIMAL(12,2) DEFAULT 0.00,
                porcentaje_disponible DECIMAL(5,2) DEFAULT 0.00,
                ordenes_activas_count INT DEFAULT 0,
                ordenes_anteriores_count INT DEFAULT 0,
                ultima_sincronizacion DATETIME,
                raw_user_json LONGTEXT NULL,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);

        await db.query(`
            CREATE TABLE IF NOT EXISTS combustible_precios_quincenales (
                id INT AUTO_INCREMENT PRIMARY KEY,
                periodo_inicio DATE NOT NULL,
                periodo_fin DATE NOT NULL,
                precio_diesel DECIMAL(10,4) NOT NULL DEFAULT 0.0000,
                precio_regular DECIMAL(10,4) NOT NULL DEFAULT 0.0000,
                precio_super DECIMAL(10,4) NOT NULL DEFAULT 0.0000,
                precio_ion DECIMAL(10,4) NOT NULL DEFAULT 0.0000,
                variacion_diesel DECIMAL(10,4) DEFAULT 0.0000,
                variacion_regular DECIMAL(10,4) DEFAULT 0.0000,
                variacion_super DECIMAL(10,4) DEFAULT 0.0000,
                variacion_ion DECIMAL(10,4) DEFAULT 0.0000,
                fuente VARCHAR(100) DEFAULT 'Portal Energy-Latam / DGEHM',
                activo TINYINT(1) DEFAULT 1,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                UNIQUE KEY uk_periodo (periodo_inicio, periodo_fin)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);

        const [cnt] = await db.query('SELECT COUNT(*) as c, COUNT(DISTINCT id_estacion) as distinct_est FROM portal_pedidos');
        if (cnt[0].c < 250 || (cnt[0].distinct_est || 0) < 4) {
            console.log('[ensurePortalTablesAndSeed] Seeding complete multi-station orders from snapshot...');
            await energyLatamService.seedInitialPortalOrders(true);
        }

        // Asegurar que las órdenes en la base de datos tengan su id_estacion y nombre normalizado
        await db.query(`
            UPDATE portal_pedidos SET id_estacion = '008', estacion_nombre = 'PUMA COSTA DEL SOL'
            WHERE (id_estacion IS NULL OR id_estacion = '' OR id_estacion != '008') 
              AND (estacion_nombre LIKE '%COSTA%' OR raw_data_json LIKE '%COSTA%')
        `);
        await db.query(`
            UPDATE portal_pedidos SET id_estacion = '002', estacion_nombre = 'PUMA MIRAFLORES'
            WHERE (id_estacion IS NULL OR id_estacion = '' OR id_estacion != '002') 
              AND (estacion_nombre LIKE '%MIRAFLORES%' OR raw_data_json LIKE '%MIRAFLORES%')
        `);
        await db.query(`
            UPDATE portal_pedidos SET id_estacion = '016', estacion_nombre = 'SHELL POLIEDRO'
            WHERE (id_estacion IS NULL OR id_estacion = '' OR id_estacion != '016') 
              AND (estacion_nombre LIKE '%POLIEDRO%' OR raw_data_json LIKE '%POLIEDRO%')
        `);
        await db.query(`
            UPDATE portal_pedidos SET id_estacion = '004', estacion_nombre = 'PUMA EL DESVIO'
            WHERE (id_estacion IS NULL OR id_estacion = '' OR id_estacion != '004') 
              AND (estacion_nombre LIKE '%DESVIO%' OR estacion_nombre LIKE '%DESVÍO%' OR raw_data_json LIKE '%DESVIO%')
              AND estacion_nombre NOT LIKE '%POLIEDRO%' AND raw_data_json NOT LIKE '%POLIEDRO%'
        `);
        await db.query(`
            UPDATE portal_pedidos SET id_estacion = '006', estacion_nombre = 'SHELL CHALCHUAPA'
            WHERE (id_estacion IS NULL OR id_estacion = '' OR id_estacion != '006') 
              AND (estacion_nombre LIKE '%CHALCHUAPA%' OR raw_data_json LIKE '%CHALCHUAPA%')
        `);
        await db.query(`
            UPDATE portal_pedidos SET id_estacion = '014', estacion_nombre = 'PUMA LA LOMA'
            WHERE (id_estacion IS NULL OR id_estacion = '' OR id_estacion != '014') 
              AND (estacion_nombre LIKE '%LOMA%' OR estacion_nombre LIKE '%SAN MARTIN%' OR raw_data_json LIKE '%INVERSIONES LIL%')
        `);
        await db.query(`
            UPDATE portal_pedidos SET id_estacion = '015', estacion_nombre = 'SHELL 14 AVENIDA'
            WHERE (id_estacion IS NULL OR id_estacion = '' OR id_estacion != '015') 
              AND (estacion_nombre LIKE '%14 AVENIDA%' OR raw_data_json LIKE '%14 AVENIDA%')
        `);
        portalTablesInitialized = true;
        } catch(err) {
            console.warn('[ensurePortalTablesAndSeed] Note:', err.message);
        } finally {
            portalInitPromise = null;
        }
    })();

    return portalInitPromise;
}

// 1. Obtener listado de pedidos del portal
router.get('/operaciones/portal/pedidos', authenticateToken, requirePermission(pedidosViewPerms), async (req, res) => {
    try {
        const db = getDb();
        await ensurePortalTablesAndSeed(db);

        const { estacion, estado, tipo_producto, estado_pago, desde, hasta, search } = req.query;
        const pagination = parsePedidosPagination(req.query);

        let whereClause = " WHERE 1=1 ";
        const filterParams = [];

        if (estacion) {
            const estCond = buildEstacionFilterClause(estacion);
            if (estCond) {
                whereClause += ` AND ${estCond.sql}`;
                filterParams.push(...estCond.params);
            }
        }
        if (estado) {
            whereClause += " AND p.estado = ?";
            filterParams.push(estado);
        }
        if (tipo_producto) {
            whereClause += " AND p.tipo_producto = ?";
            filterParams.push(tipo_producto);
        }
        if (estado_pago) {
            whereClause += " AND p.estado_pago = ?";
            filterParams.push(estado_pago);
        }
        if (desde && hasta) {
            whereClause += " AND DATE(p.fecha_pedido) BETWEEN ? AND ?";
            filterParams.push(desde, hasta);
        }
        if (search) {
            const estSearchCond = buildEstacionFilterClause(search);
            if (estSearchCond && estSearchCond.params.length === 0) {
                whereClause += ` AND (${estSearchCond.sql} OR p.numero_orden LIKE ? OR p.factura_numero LIKE ? OR p.razon_estado LIKE ?)`;
                const s = `%${search}%`;
                filterParams.push(s, s, s);
            } else {
                whereClause += " AND (p.numero_orden LIKE ? OR p.factura_numero LIKE ? OR p.estacion_nombre LIKE ? OR p.razon_estado LIKE ?)";
                const s = `%${search}%`;
                filterParams.push(s, s, s, s);
            }
        }

        // 1. Obtener conteo total para cálculo de páginas y scroll infinito
        const countQuery = `SELECT COUNT(*) as total FROM portal_pedidos p ${whereClause}`;
        const [countRows] = await withRetry(() => db.query(countQuery, filterParams));
        const total = countRows[0]?.total || 0;

        // 2. Consulta de registros con límite y desplazamiento
        let query = `
            SELECT p.*,
                   cb.numero as cuenta_numero, cb.nombre as cuenta_nombre, b.descripcion as banco_nombre,
                   m.documento as mov_documento, m.fecha_aplicado as mov_fecha_aplicado,
                   IF(m.fecha_aplicado IS NOT NULL, 1, 0) as es_conciliado
            FROM portal_pedidos p
            LEFT JOIN cuentas_bancarias cb ON p.cuenta_bancaria_id = cb.id
            LEFT JOIN bancos b ON cb.banco_id = b.id
            LEFT JOIN movimientos_bancarios m ON p.movimiento_bancario_id = m.id
            ${whereClause}
            ORDER BY p.fecha_pedido DESC
        `;

        const queryParams = [...filterParams];
        if (!pagination.isAll && pagination.limit !== null) {
            query += " LIMIT ? OFFSET ?";
            queryParams.push(pagination.limit, pagination.offset);
        }

        const [rows] = await withRetry(() => db.query(query, queryParams));
        const hasMore = calculateHasMore(total, pagination.offset, rows.length, pagination.isAll);

        res.json({
            success: true,
            data: rows,
            total,
            limit: pagination.limit,
            offset: pagination.offset,
            hasMore
        });
    } catch (error) {
        sendSafeError(res, error, 'Error al obtener pedidos del portal');
    }
});

// 2. Resumen de cuenta del portal (saldo disponible, crédito, etc.)
router.get('/operaciones/portal/resumen-cuenta', authenticateToken, requirePermission(pedidosViewPerms), async (req, res) => {
    try {
        const db = getDb();
        await ensurePortalTablesAndSeed(db);
        const [rows] = await withRetry(() => db.query("SELECT * FROM portal_resumen_cuenta ORDER BY id DESC LIMIT 1"));
        let data = rows.length > 0 ? { ...rows[0] } : {
            saldo_disponible: 633.00,
            limite_credito: 2000.00,
            porcentaje_disponible: 32.00,
            cuenta_nombre: 'corina sosah',
            cuenta_numero: '3409396',
            ultima_sincronizacion: null
        };

        const { getAutoSyncStatus } = require('../services/autoSyncScheduler');
        const autoSync = getAutoSyncStatus();

        if (!data.ultima_sincronizacion) {
            if (autoSync?.lastSync?.lastRunAt) {
                data.ultima_sincronizacion = autoSync.lastSync.lastRunAt;
            } else {
                const [lastOrder] = await withRetry(() => db.query("SELECT MAX(sincronizado_at) as last_order_sync FROM portal_pedidos")).catch(() => [[]]);
                data.ultima_sincronizacion = lastOrder[0]?.last_order_sync || data.updated_at || new Date().toISOString();
            }
        }

        // NOTA: La sincronización automática con Puppeteer está delegada exclusivamente al servidor de automatizaciones (169.58.207.115).
        // En este servidor principal NO se ejecuta scraping en segundo plano para no sobrecargar la CPU.

        if (data.ultima_sincronizacion) {
            try {
                const d = new Date(data.ultima_sincronizacion);
                if (!isNaN(d.getTime())) {
                    data.ultima_sincronizacion_hora = d.toLocaleTimeString('es-SV', {
                        timeZone: 'America/El_Salvador',
                        hour: 'numeric',
                        minute: '2-digit',
                        hour12: true
                    });
                    data.ultima_sincronizacion_fecha = d.toLocaleDateString('es-SV', {
                        timeZone: 'America/El_Salvador',
                        day: '2-digit',
                        month: '2-digit',
                        year: 'numeric'
                    });
                }
            } catch (err) {
                // ignore
            }
        }

        res.json(data);
    } catch (error) {
        sendSafeError(res, error, 'Error al obtener resumen de cuenta');
    }
});

// Middleware para permitir acceso tanto a administradores autenticados (JWT) como al orquestador remoto (169.58.207.115 / n8n) vía API key
const safeCompareSyncKey = (a, b) => {
    if (!a || !b || typeof a !== 'string' || typeof b !== 'string') return false;
    const bufA = Buffer.from(a);
    const bufB = Buffer.from(b);
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
};

const getValidSyncKeys = () => [
    process.env.INTERNAL_API_KEY,
    process.env.N8N_API_KEY,
    process.env.SYNC_API_KEY,
    process.env.PORTAL_SYNC_API_KEY,
    process.env.TELEGRAM_API_KEY,
    process.env.TELEGRAM_BROADCAST_KEY,
    process.env.NODE_ENV !== 'production' ? 'sipe_orchestrator_2026_secure_token' : null
].filter(Boolean);

const authenticateSyncOrAdmin = (req, res, next) => {
    const apiKey = req.headers['x-api-key'] || req.headers['x-n8n-key'] || req.headers['x-n8n-token'] || req.headers['authorization']?.replace(/^Bearer\s+/i, '');
    const validKeys = getValidSyncKeys();

    if (apiKey && validKeys.some(k => safeCompareSyncKey(String(apiKey), String(k)))) {
        req.user = {
            id: 0,
            username: 'remote-orchestrator-169',
            role_name: 'Administrator',
            role_id: 1,
            permissions: ['manage_pedidos', '/dashboard/operaciones/pedidos', 'admin']
        };
        return next();
    }

    return authenticateToken(req, res, () => {
        requirePermission(['manage_pedidos', '/dashboard/operaciones/pedidos'])(req, res, next);
    });
};

// 3. Sincronizar todo desde el portal Energy Latam (manual o API remota)
router.post('/operaciones/portal/sincronizar', authenticateSyncOrAdmin, async (req, res) => {
    try {
        const io = req.app.get('io');
        const limitParam = req.body?.limit;
        const limit = limitParam !== undefined ? (limitParam === 'all' ? 50 : Math.min(50, Math.max(1, parseInt(limitParam, 10) || 10))) : 10;
        const result = await energyLatamService.syncFromPortal(io, null, limit);
        try {
            const db = getDb();
            await withRetry(() => db.query("UPDATE portal_resumen_cuenta SET ultima_sincronizacion = NOW() ORDER BY id DESC LIMIT 1"));
        } catch (dbErr) {
            console.warn('[sincronizar] Error al actualizar timestamp en portal_resumen_cuenta:', dbErr.message);
        }
        res.json(result);
    } catch (error) {
        sendSafeError(res, error, 'Error al sincronizar con el portal Energy Latam');
    }
});

// 3b. Endpoint exclusivo para disparar ciclo unificado de sincronización desde servidor remoto de automatizaciones (169.58.207.115)
router.post('/operaciones/portal/auto-sync-remote', authenticateSyncOrAdmin, async (req, res) => {
    try {
        const io = req.app.get('io');
        const { executeAutoSyncCycle } = require('../services/autoSyncScheduler');
        const source = req.body?.source || 'REMOTE_CRON_169.58.207.115';
        const result = await executeAutoSyncCycle(io, source);
        res.json({
            success: true,
            message: 'Ciclo unificado de sincronización completado',
            ...result
        });
    } catch (error) {
        sendSafeError(res, error, 'Error al ejecutar sincronización remota');
    }
});

// 3a1. Consultar estado y configuración de sincronización automática
router.get('/operaciones/portal/sincronizacion-horarios', authenticateToken, requirePermission(pedidosViewPerms), (req, res) => {
    try {
        const { getAutoSyncStatus } = require('../services/autoSyncScheduler');
        res.json(getAutoSyncStatus());
    } catch (error) {
        sendSafeError(res, error, 'Error al consultar horarios de sincronización automática');
    }
});

// 3a2. Disparar sincronización manual completa (Portal Pedidos + Precios Competencia)
router.post('/operaciones/portal/sincronizar-todo', authenticateToken, requirePermission(['manage_pedidos', '/dashboard/operaciones/pedidos']), async (req, res) => {
    try {
        const io = req.app.get('io');
        const { executeAutoSyncCycle } = require('../services/autoSyncScheduler');
        const result = await executeAutoSyncCycle(io, 'MANUAL_DISPATCH');
        try {
            const db = getDb();
            await withRetry(() => db.query("UPDATE portal_resumen_cuenta SET ultima_sincronizacion = NOW() ORDER BY id DESC LIMIT 1"));
        } catch (dbErr) {
            console.warn('[sincronizar-todo] Error al actualizar timestamp en portal_resumen_cuenta:', dbErr.message);
        }
        res.json(result);
    } catch (error) {
        sendSafeError(res, error, 'Error al ejecutar sincronización unificada');
    }
});

// 3a3. Actualizar explícitamente la hora registrada de sincronización
router.post('/operaciones/portal/actualizar-hora-sincronizacion', authenticateToken, requirePermission(['manage_pedidos', '/dashboard/operaciones/pedidos']), async (req, res) => {
    try {
        const db = getDb();
        await withRetry(() => db.query("UPDATE portal_resumen_cuenta SET ultima_sincronizacion = NOW() ORDER BY id DESC LIMIT 1"));
        const [rows] = await withRetry(() => db.query("SELECT * FROM portal_resumen_cuenta ORDER BY id DESC LIMIT 1"));
        const io = req.app.get('io');
        if (io) {
            io.emit('portal_pedidos_updated', {
                timestamp: new Date().toISOString(),
                resumen: rows[0]
            });
        }
        res.json({ success: true, message: 'Hora de sincronización actualizada exitosamente', resumen: rows[0] });
    } catch (error) {
        sendSafeError(res, error, 'Error al actualizar hora de sincronización');
    }
});

// 3b. Diagnosticar estado de conexión con el portal Puma / Salesforce
router.get('/operaciones/portal/diagnostico', authenticateToken, requirePermission(['manage_pedidos', '/dashboard/operaciones/pedidos']), async (req, res) => {
    try {
        const result = await energyLatamService.checkPortalStatus();
        res.json(result);
    } catch (error) {
        sendSafeError(res, error, 'Error al diagnosticar portal');
    }
});

// 3c. Enviar código de verificación OTP a Salesforce (2FA)
router.post('/operaciones/portal/verificar-codigo', authenticateToken, requirePermission(['manage_pedidos', '/dashboard/operaciones/pedidos']), async (req, res) => {
    try {
        const { code } = req.body;
        const result = await energyLatamService.submit2FACode(code);
        res.json(result);
    } catch (error) {
        sendSafeError(res, error, 'Error al procesar código de verificación');
    }
});

// 3d. Consultar estado y configuración de credenciales del portal Energy Latam
router.get('/operaciones/portal/credenciales', authenticateToken, requirePermission(['manage_pedidos', '/dashboard/operaciones/pedidos']), async (req, res) => {
    try {
        const creds = await energyLatamService.getPortalCredentials();
        res.json({
            success: true,
            configured: Boolean(creds.user && creds.pass),
            user: creds.user || '',
            hasPassword: Boolean(creds.pass),
            source: creds.source,
            url: creds.url
        });
    } catch (error) {
        sendSafeError(res, error, 'Error al consultar credenciales del portal');
    }
});

// 3e. Guardar credenciales de acceso al portal Energy Latam
router.post('/operaciones/portal/credenciales', authenticateToken, requirePermission(['manage_pedidos', '/dashboard/operaciones/pedidos']), async (req, res) => {
    try {
        const { user, password, url } = req.body;
        if (!user || !String(user).trim()) {
            return res.status(400).json({ error: 'El usuario o correo electrónico es obligatorio' });
        }
        if (!password || !String(password).trim()) {
            return res.status(400).json({ error: 'La contraseña es obligatoria' });
        }
        const result = await energyLatamService.savePortalCredentials({ user, password, url });
        res.json(result);
    } catch (error) {
        sendSafeError(res, error, 'Error al guardar credenciales del portal');
    }
});

// 4. Actualizar pedido individual
router.post('/operaciones/portal/actualizar-pedido/:numero_orden', authenticateToken, requirePermission(['manage_pedidos', '/dashboard/operaciones/pedidos']), async (req, res) => {
    try {
        const { numero_orden } = req.params;
        const io = req.app.get('io');
        const result = await energyLatamService.syncFromPortal(io, numero_orden);
        res.json(result);
    } catch (error) {
        sendSafeError(res, error, 'Error al actualizar pedido individual');
    }
});

// 5. Vincular pedido con pago y alistarlo para conciliación bancaria
router.post('/operaciones/portal/vincular-pago', authenticateToken, requirePermission(['manage_pedidos', '/dashboard/operaciones/pedidos']), async (req, res) => {
    try {
        const {
            numero_orden,
            cuenta_bancaria_id,
            tipo_pago,
            referencia_pago,
            fecha_pago,
            monto_pagado,
            observaciones,
            alistar_conciliacion
        } = req.body;

        if (!numero_orden) return res.status(400).json({ message: 'Se requiere el número de orden' });
        if (!cuenta_bancaria_id) return res.status(400).json({ message: 'Se requiere seleccionar la cuenta bancaria' });
        const dbFechaPago = parseStrictDBDate(fecha_pago);
        if (!dbFechaPago) return res.status(400).json({ message: 'Se requiere una fecha de pago válida' });
        const montoPag = parseStrictPositiveAmount(monto_pagado);
        if (montoPag === null) return res.status(400).json({ message: 'El monto de pago debe ser mayor a $0.00' });

        const txResult = await withTransaction(async (conn) => {
            const [ordRows] = await conn.query('SELECT * FROM portal_pedidos WHERE numero_orden = ? FOR UPDATE', [numero_orden]);
            if (ordRows.length === 0) return { errorStatus: 404, errorBody: { message: 'Pedido no encontrado' } };
            const orden = ordRows[0];

            const [ctaRows] = await conn.query(
                'SELECT c.*, b.descripcion as banco_nombre FROM cuentas_bancarias c LEFT JOIN bancos b ON c.banco_id = b.id WHERE c.id = ? AND c.activa = TRUE',
                [cuenta_bancaria_id]
            );
            if (ctaRows.length === 0) return { errorStatus: 404, errorBody: { message: 'Cuenta bancaria no encontrada o inactiva' } };
            const cta = ctaRows[0];

            let movimientoId = orden.movimiento_bancario_id;

            if (alistar_conciliacion) {
                const lockNew = await isDateInClosedPeriod(conn, cta.id, [dbFechaPago]);
                if (lockNew.closed) {
                    return { errorStatus: 423, errorBody: { message: `Período cerrado hasta ${lockNew.lockedDate} para la cuenta seleccionada.` } };
                }

                let tipoRemesaCode = (tipo_pago || '').toUpperCase().includes('CHEQ') ? 'CH' : 'TR';
                const [remesas] = await conn.query('SELECT id FROM tipos_remesas WHERE empresa_id = ? AND codigo = ? LIMIT 1', [cta.empresa_id, tipoRemesaCode]);
                const tipoRemesaId = remesas[0]?.id || null;

                const docRef = String(referencia_pago || orden.factura_numero || orden.numero_orden).slice(0, 100);
                const concepto = `Pago Pedido Combustible #${orden.numero_orden} - ${orden.estacion_nombre || 'Puma'}${observaciones ? ' (' + observaciones + ')' : ''}`.toUpperCase().slice(0, 255);
                const fp = computeMovementFingerprint({ cuentaBancariaId: cta.id, fecha: dbFechaPago, documento: docRef, cargo: montoPag, abono: 0, concepto });

                let existingMov = null;
                if (movimientoId) {
                    const [movRows] = await conn.query('SELECT * FROM movimientos_bancarios WHERE id = ? FOR UPDATE', [movimientoId]);
                    existingMov = movRows?.[0] || null;
                    if (existingMov && !existingMov.deleted_at) {
                        if (existingMov.es_contabilizado) {
                            return { errorStatus: 409, errorBody: { message: 'El movimiento bancario vinculado ya está contabilizado.' } };
                        }
                        if (existingMov.fecha_aplicado) {
                            return { errorStatus: 409, errorBody: { message: 'El movimiento bancario vinculado ya fue conciliado. Desconcilie primero antes de modificar el pago.' } };
                        }
                        const lockOld = await isDateInClosedPeriod(conn, existingMov.cuenta_bancaria_id, [existingMov.fecha]);
                        if (lockOld.closed) {
                            return { errorStatus: 423, errorBody: { message: `El movimiento original pertenece a un período cerrado (${lockOld.lockedDate}).` } };
                        }
                        await conn.query(`
                            UPDATE movimientos_bancarios SET
                                empresa_id = ?,
                                cuenta_bancaria_id = ?,
                                fecha = ?,
                                documento = ?,
                                concepto = ?,
                                monto = ?,
                                cargo = ?,
                                abono = 0,
                                tipo_remesa_id = ?,
                                fingerprint = ?,
                                updated_by = ?,
                                version = version + 1
                            WHERE id = ?
                        `, [cta.empresa_id, cta.id, dbFechaPago, docRef, concepto, montoPag, montoPag, tipoRemesaId, fp, req.user?.id || null, movimientoId]);
                    } else {
                        movimientoId = null;
                    }
                }

                if (!movimientoId) {
                    const [movResult] = await conn.query(`
                        INSERT INTO movimientos_bancarios (
                            empresa_id, cuenta_bancaria_id, fecha, documento, concepto,
                            monto, cargo, abono, tipo_remesa_id, num_partida, es_contabilizado,
                            created_by, fingerprint, version
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, NULL, 0, ?, ?, 1)
                    `, [cta.empresa_id, cta.id, dbFechaPago, docRef, concepto, montoPag, montoPag, tipoRemesaId, req.user?.id || null, fp]);
                    movimientoId = movResult.insertId;
                }

                await recordBankAudit(conn, {
                    cuentaBancariaId: cta.id,
                    entidad: 'portal_pedidos_pago',
                    entidadId: numero_orden,
                    accion: existingMov ? 'UPDATE_PAGO_PEDIDO' : 'CREATE_PAGO_PEDIDO',
                    user: req.user,
                    ipAddress: req.ip,
                    after: { movimiento_bancario_id: movimientoId, monto: montoPag, fecha: dbFechaPago }
                });
            }

            const montoTotal = Number(orden.monto_total || 0);
            const nuevoEstadoPago = montoPag >= montoTotal ? 'PAGADO' : 'PARCIAL';

            await conn.query(`
                UPDATE portal_pedidos SET
                    cuenta_bancaria_id = ?,
                    movimiento_bancario_id = ?,
                    tipo_pago = ?,
                    referencia_pago = ?,
                    fecha_pago = ?,
                    monto_pagado = ?,
                    observaciones_pago = ?,
                    estado_pago = ?,
                    listo_conciliacion = ?
                WHERE numero_orden = ?
            `, [
                cta.id,
                movimientoId,
                tipo_pago || 'Transferencia',
                referencia_pago || null,
                dbFechaPago,
                montoPag,
                observaciones || null,
                nuevoEstadoPago,
                alistar_conciliacion ? 1 : 0,
                numero_orden
            ]);

            return { cta, movimientoId, nuevoEstadoPago };
        });

        if (txResult.errorStatus) {
            return res.status(txResult.errorStatus).json(txResult.errorBody);
        }

        const io = req.app.get('io');
        if (io) {
            io.emit('portal_pedidos_updated', { numero_orden, estado_pago: txResult.nuevoEstadoPago });
            emitBankUpdate(io, 'movimientos_updated', { cuenta_bancaria_id: txResult.cta.id });
            emitBankUpdate(io, 'conciliacion_updated', { cuenta_bancaria_id: txResult.cta.id });
        }

        res.json({
            success: true,
            message: 'Pago vinculado exitosamente y alistado para conciliación bancaria',
            movimiento_bancario_id: txResult.movimientoId,
            estado_pago: txResult.nuevoEstadoPago
        });
    } catch (error) {
        sendSafeError(res, error, 'Error al vincular pago con pedido');
    }
});

// 5b. Actualizar método de pago y/o cuenta bancaria directamente en la tabla (inline)
router.patch('/operaciones/portal/metodo-pago/:numero_orden', authenticateToken, requirePermission(pedidosManagePerms), async (req, res) => {
    try {
        const { numero_orden } = req.params;
        const { tipo_pago, cuenta_bancaria_id } = req.body;

        const txResult = await withTransaction(async (conn) => {
            const [ordRows] = await conn.query('SELECT * FROM portal_pedidos WHERE numero_orden = ? FOR UPDATE', [numero_orden]);
            if (ordRows.length === 0) return { errorStatus: 404, errorBody: { message: 'Pedido no encontrado' } };
            const orden = ordRows[0];

            const nextTipoPago = tipo_pago !== undefined ? (String(tipo_pago || '').trim() || 'Transferencia') : (orden.tipo_pago || 'Transferencia');
            const nextCuentaId = cuenta_bancaria_id !== undefined ? (cuenta_bancaria_id || null) : orden.cuenta_bancaria_id;

            let previousCuentaId = null;
            if (orden.movimiento_bancario_id && nextCuentaId) {
                const [movRows] = await conn.query('SELECT * FROM movimientos_bancarios WHERE id = ? FOR UPDATE', [orden.movimiento_bancario_id]);
                const mov = movRows?.[0];
                if (mov && !mov.deleted_at) {
                    if (mov.es_contabilizado || mov.fecha_aplicado) {
                        return { errorStatus: 409, errorBody: { message: 'El movimiento bancario ya fue conciliado o contabilizado. Desconcilie primero en Bancos.' } };
                    }
                    const [ctaRows] = await conn.query('SELECT * FROM cuentas_bancarias WHERE id = ? AND activa = TRUE', [nextCuentaId]);
                    if (ctaRows.length === 0) {
                        return { errorStatus: 404, errorBody: { message: 'Cuenta bancaria destino no encontrada o inactiva.' } };
                    }
                    const cta = ctaRows[0];
                    previousCuentaId = Number(mov.cuenta_bancaria_id) || null;
                    const lockOld = await isDateInClosedPeriod(conn, mov.cuenta_bancaria_id, [mov.fecha]);
                    const lockNew = await isDateInClosedPeriod(conn, cta.id, [mov.fecha]);
                    if (lockOld.closed || lockNew.closed) {
                        return { errorStatus: 423, errorBody: { message: 'La fecha del movimiento pertenece a un período cerrado en conciliación.' } };
                    }

                    const tipoRemesaCode = nextTipoPago.toUpperCase().includes('CHEQ') ? 'CH' : 'TR';
                    const [remesas] = await conn.query('SELECT id FROM tipos_remesas WHERE empresa_id = ? AND codigo = ? LIMIT 1', [cta.empresa_id, tipoRemesaCode]);
                    const tipoRemesaId = remesas[0]?.id || null;
                    const newFingerprint = computeMovementFingerprint({
                        cuentaBancariaId: cta.id,
                        fecha: parseStrictDBDate(mov.fecha),
                        documento: mov.documento || '',
                        cargo: Number(mov.cargo || 0),
                        abono: Number(mov.abono || 0),
                        concepto: mov.concepto || ''
                    });

                    await conn.query(
                        'UPDATE movimientos_bancarios SET empresa_id = ?, cuenta_bancaria_id = ?, tipo_remesa_id = ?, fingerprint = ?, updated_by = ?, version = version + 1 WHERE id = ?',
                        [cta.empresa_id, cta.id, tipoRemesaId, newFingerprint, req.user?.id || null, orden.movimiento_bancario_id]
                    );

                    await recordBankAudit(conn, {
                        cuentaBancariaId: cta.id,
                        entidad: 'movimientos_bancarios',
                        entidadId: mov.id,
                        accion: 'REASIGNAR_CUENTA_PEDIDO',
                        user: req.user,
                        ipAddress: req.ip,
                        before: {
                            empresa_id: mov.empresa_id,
                            cuenta_bancaria_id: mov.cuenta_bancaria_id,
                            tipo_remesa_id: mov.tipo_remesa_id
                        },
                        after: {
                            empresa_id: cta.empresa_id,
                            cuenta_bancaria_id: cta.id,
                            tipo_remesa_id: tipoRemesaId,
                            numero_orden
                        }
                    });
                }
            }

            await conn.query(
                'UPDATE portal_pedidos SET tipo_pago = ?, cuenta_bancaria_id = ? WHERE numero_orden = ?',
                [nextTipoPago, nextCuentaId, numero_orden]
            );

            return { nextTipoPago, nextCuentaId, previousCuentaId };
        });

        if (txResult.errorStatus) {
            return res.status(txResult.errorStatus).json(txResult.errorBody);
        }

        const io = req.app.get('io');
        if (io) {
            io.emit('portal_pedidos_updated', { numero_orden, tipo_pago: txResult.nextTipoPago, cuenta_bancaria_id: txResult.nextCuentaId });
            if (txResult.nextCuentaId) {
                emitBankUpdate(io, 'movimientos_updated', { cuenta_bancaria_id: txResult.nextCuentaId });
                emitBankUpdate(io, 'conciliacion_updated', { cuenta_bancaria_id: txResult.nextCuentaId });
            }
            if (txResult.previousCuentaId && txResult.previousCuentaId !== Number(txResult.nextCuentaId)) {
                emitBankUpdate(io, 'movimientos_updated', { cuenta_bancaria_id: txResult.previousCuentaId });
                emitBankUpdate(io, 'conciliacion_updated', { cuenta_bancaria_id: txResult.previousCuentaId });
            }
        }

        res.json({
            success: true,
            message: 'Método de pago actualizado',
            tipo_pago: txResult.nextTipoPago,
            cuenta_bancaria_id: txResult.nextCuentaId
        });
    } catch (error) {
        sendSafeError(res, error, 'Error al actualizar método de pago');
    }
});

// 6. Desvincular pago de un pedido
router.post('/operaciones/portal/desvincular-pago', authenticateToken, requirePermission(['manage_pedidos', '/dashboard/operaciones/pedidos']), async (req, res) => {
    try {
        const { numero_orden } = req.body;
        const txResult = await withTransaction(async (conn) => {
            const [ordRows] = await conn.query('SELECT * FROM portal_pedidos WHERE numero_orden = ? FOR UPDATE', [numero_orden]);
            if (ordRows.length === 0) return { errorStatus: 404, errorBody: { message: 'Pedido no encontrado' } };
            const orden = ordRows[0];

            let cuentaAffected = orden.cuenta_bancaria_id || null;
            if (orden.movimiento_bancario_id) {
                const [movRows] = await conn.query('SELECT * FROM movimientos_bancarios WHERE id = ? FOR UPDATE', [orden.movimiento_bancario_id]);
                const mov = movRows?.[0];
                if (mov && !mov.deleted_at) {
                    if (mov.es_contabilizado) {
                        return { errorStatus: 409, errorBody: { message: 'El movimiento bancario ya fue contabilizado.' } };
                    }
                    if (mov.fecha_aplicado) {
                        return { errorStatus: 409, errorBody: { message: 'El movimiento bancario ya fue conciliado. Desconcilie primero en Conciliación Bancaria antes de desvincular.' } };
                    }
                    const lockCheck = await isDateInClosedPeriod(conn, mov.cuenta_bancaria_id, [mov.fecha]);
                    if (lockCheck.closed) {
                        return { errorStatus: 423, errorBody: { message: `Período cerrado hasta ${lockCheck.lockedDate}.` } };
                    }
                    cuentaAffected = mov.cuenta_bancaria_id;
                    await conn.query(
                        'UPDATE movimientos_bancarios SET deleted_at = NOW(), deleted_by = ?, motivo_eliminacion = ?, version = version + 1 WHERE id = ?',
                        [req.user?.id || null, `Desvinculación de pago pedido #${numero_orden}`, orden.movimiento_bancario_id]
                    );
                    await recordBankAudit(conn, {
                        cuentaBancariaId: mov.cuenta_bancaria_id,
                        entidad: 'movimientos_bancarios',
                        entidadId: orden.movimiento_bancario_id,
                        accion: 'SOFT_DELETE_PEDIDO_DESVINCULAR',
                        user: req.user,
                        ipAddress: req.ip,
                        before: { id: mov.id, monto: Number(mov.monto), documento: mov.documento }
                    });
                }
            }

            await conn.query(`
                UPDATE portal_pedidos SET
                    cuenta_bancaria_id = NULL,
                    movimiento_bancario_id = NULL,
                    cheque_id = NULL,
                    referencia_pago = NULL,
                    fecha_pago = NULL,
                    monto_pagado = 0,
                    observaciones_pago = NULL,
                    estado_pago = 'PENDIENTE',
                    listo_conciliacion = 0
                WHERE numero_orden = ?
            `, [numero_orden]);

            return { cuentaAffected };
        });

        if (txResult.errorStatus) {
            return res.status(txResult.errorStatus).json(txResult.errorBody);
        }

        const io = req.app.get('io');
        if (io) {
            io.emit('portal_pedidos_updated', { numero_orden, estado_pago: 'PENDIENTE' });
            emitBankUpdate(io, 'movimientos_updated', { cuenta_bancaria_id: txResult.cuentaAffected });
            emitBankUpdate(io, 'conciliacion_updated', { cuenta_bancaria_id: txResult.cuentaAffected });
        }

        res.json({ success: true, message: 'Pago desvinculado del pedido' });
    } catch (error) {
        sendSafeError(res, error, 'Error al desvincular pago');
    }
});

// 7. Precios quincenales de combustibles
router.get('/operaciones/portal/precios-combustible', authenticateToken, requirePermission(pedidosViewPerms), async (req, res) => {
    try {
        const db = getDb();
        const [rows] = await withRetry(() => db.query("SELECT * FROM combustible_precios_quincenales ORDER BY periodo_inicio DESC LIMIT 24"));
        res.json(rows);
    } catch (error) {
        sendSafeError(res, error, 'Error al obtener precios de combustible');
    }
});

// 8. Guardar nuevo precio o actualización quincenal de combustible
router.post('/operaciones/portal/guardar-precios-combustible', authenticateToken, requirePermission(['manage_pedidos', '/dashboard/operaciones/pedidos']), async (req, res) => {
    try {
        const {
            periodo_inicio,
            periodo_fin,
            precio_diesel,
            precio_regular,
            precio_super,
            precio_ion,
            variacion_diesel,
            variacion_regular,
            variacion_super,
            variacion_ion,
            fuente,
            aplicar_a_pedidos_pendientes
        } = req.body;

        if (!periodo_inicio || !periodo_fin) {
            return res.status(400).json({ message: 'Se requiere fecha de inicio y fin de la quincena' });
        }

        const db = getDb();
        await db.query(`
            INSERT INTO combustible_precios_quincenales (
                periodo_inicio, periodo_fin, precio_diesel, precio_regular, precio_super, precio_ion,
                variacion_diesel, variacion_regular, variacion_super, variacion_ion, fuente, activo
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
            ON DUPLICATE KEY UPDATE
                precio_diesel = VALUES(precio_diesel),
                precio_regular = VALUES(precio_regular),
                precio_super = VALUES(precio_super),
                precio_ion = VALUES(precio_ion),
                variacion_diesel = VALUES(variacion_diesel),
                variacion_regular = VALUES(variacion_regular),
                variacion_super = VALUES(variacion_super),
                variacion_ion = VALUES(variacion_ion),
                fuente = VALUES(fuente),
                activo = 1
        `, [
            periodo_inicio, periodo_fin,
            Number(precio_diesel || 0), Number(precio_regular || 0), Number(precio_super || 0), Number(precio_ion || 0),
            Number(variacion_diesel || 0), Number(variacion_regular || 0), Number(variacion_super || 0), Number(variacion_ion || 0),
            fuente || 'Ajuste Quincenal Oficial'
        ]);

        if (aplicar_a_pedidos_pendientes) {
            const pD = Number(precio_diesel || 0);
            const pR = Number(precio_regular || 0);
            const pS = Number(precio_super || 0);
            const pI = Number(precio_ion || 0);
            await db.query(`
                UPDATE portal_pedidos SET
                    costo_diesel = IF(galones_diesel > 0, ?, costo_diesel),
                    costo_regular = IF(galones_regular > 0, ?, costo_regular),
                    costo_super = IF(galones_super > 0, ?, costo_super),
                    costo_ion = IF(galones_ion > 0, ?, costo_ion),
                    monto_total = IF(tipo_producto = 'Bulk', 
                        (galones_diesel * ?) + (galones_regular * ?) + (galones_super * ?) + (galones_ion * ?),
                        monto_total
                    )
                WHERE estado IN ('PENDIENTE', 'RETENIDO', 'LIBERADO', 'EN_PROCESO')
            `, [pD, pR, pS, pI, pD, pR, pS, pI]);
        }

        const io = req.app.get('io');
        if (io) io.emit('combustible_precios_updated', {});

        res.json({ success: true, message: 'Precios quincenales guardados y actualizados exitosamente' });
    } catch (error) {
        sendSafeError(res, error, 'Error al guardar precios de combustible');
    }
});

// 9. Ajustar costos aplicados por pedido
router.post('/operaciones/portal/ajustar-costos-pedido', authenticateToken, requirePermission(['manage_pedidos', '/dashboard/operaciones/pedidos']), async (req, res) => {
    try {
        const { numero_orden, costo_diesel, costo_regular, costo_super, costo_ion } = req.body;
        if (!numero_orden) return res.status(400).json({ message: 'Se requiere el número de orden' });

        const db = getDb();
        const [rows] = await db.query('SELECT * FROM portal_pedidos WHERE numero_orden = ?', [numero_orden]);
        if (rows.length === 0) return res.status(404).json({ message: 'Pedido no encontrado' });
        const p = rows[0];

        const cD = Number(costo_diesel !== undefined ? costo_diesel : p.costo_diesel);
        const cR = Number(costo_regular !== undefined ? costo_regular : p.costo_regular);
        const cS = Number(costo_super !== undefined ? costo_super : p.costo_super);
        const cI = Number(costo_ion !== undefined ? costo_ion : p.costo_ion);

        let nuevoTotal = Number(p.monto_total);
        if (p.tipo_producto === 'Bulk' && (p.galones_diesel > 0 || p.galones_regular > 0 || p.galones_super > 0 || p.galones_ion > 0)) {
            nuevoTotal = (Number(p.galones_diesel || 0) * cD) +
                         (Number(p.galones_regular || 0) * cR) +
                         (Number(p.galones_super || 0) * cS) +
                         (Number(p.galones_ion || 0) * cI);
        }

        await db.query(`
            UPDATE portal_pedidos SET
                costo_diesel = ?,
                costo_regular = ?,
                costo_super = ?,
                costo_ion = ?,
                monto_total = ?
            WHERE numero_orden = ?
        `, [cD, cR, cS, cI, nuevoTotal, numero_orden]);

        const io = req.app.get('io');
        if (io) io.emit('portal_pedidos_updated', { numero_orden });

        res.json({ success: true, message: 'Costos de combustible ajustados para el pedido', nuevo_total: nuevoTotal });
    } catch (error) {
        sendSafeError(res, error, 'Error al ajustar costos del pedido');
    }
});

// =========================================================================
// SERVICIOS DE ENERGÍA SOLAR Y ALMACENAMIENTO (BATERÍAS)
// =========================================================================
const energiaSolarViewPerms = [
    '/dashboard/operaciones/energia-solar',
    '/dashboard/consultas/ia-asistente',
    '/dashboard/estrategia/torre-control',
    'view_direccion_estrategica'
];

const horasPicoViewPerms = [
    '/dashboard/consultas/estaciones/ventas',
    '/dashboard/consultas/estaciones/resumen-cierre',
    '/dashboard/consultas/ia-asistente',
    '/dashboard/estrategia/torre-control',
    'view_direccion_estrategica',
    'view_ventas'
];

router.get('/energia/instalaciones', authenticateToken, requirePermission(energiaSolarViewPerms), async (req, res) => {
    try {
        const data = await solarEnergyService.getInstalacionesSolares();
        res.json({ success: true, data });
    } catch (error) {
        sendSafeError(res, error, 'Error al obtener instalaciones solares');
    }
});

router.get('/energia/ahorro-diario', authenticateToken, requirePermission(energiaSolarViewPerms), async (req, res) => {
    try {
        const { fecha, estacion_id } = req.query;
        const data = await solarEnergyService.getSolarAhorroDiario(fecha, estacion_id);
        res.json({ success: true, data });
    } catch (error) {
        sendSafeError(res, error, 'Error al obtener ahorro solar diario');
    }
});

router.get('/energia/ahorro-mensual', authenticateToken, requirePermission(energiaSolarViewPerms), async (req, res) => {
    try {
        const { anio, mes, year, month, estacion_id } = req.query;
        const data = await solarEnergyService.getSolarAhorroMensual(year || anio, month || mes, estacion_id);
        res.json({ success: true, data });
    } catch (error) {
        sendSafeError(res, error, 'Error al obtener ahorro solar mensual');
    }
});

router.get('/energia/ahorro-rango', authenticateToken, requirePermission(energiaSolarViewPerms), async (req, res) => {
    try {
        const { fecha_desde, fecha_hasta, estacion_id } = req.query;
        const data = await solarEnergyService.getSolarAhorroRango(fecha_desde, fecha_hasta, estacion_id);
        res.json({ success: true, data });
    } catch (error) {
        sendSafeError(res, error, 'Error al obtener ahorro solar por rango');
    }
});

router.get('/energia/estado-actual', authenticateToken, requirePermission(energiaSolarViewPerms), async (req, res) => {
    try {
        const data = await solarEnergyService.getSolarEstadoActual();
        res.json({ success: true, data });
    } catch (error) {
        sendSafeError(res, error, 'Error al obtener estado solar actual');
    }
});

// =========================================================================
// SERVICIOS DE ANÁLISIS DE HORAS PICO DE VENTA
// =========================================================================

router.get('/ventas/horas-pico', authenticateToken, requirePermission(horasPicoViewPerms), async (req, res) => {
    try {
        const { fecha, branch_id } = req.query;
        const data = await salesHourlyService.getHorasPicoVentas(fecha, branch_id);
        res.json({ success: true, data });
    } catch (error) {
        sendSafeError(res, error, 'Error al obtener horas pico de venta');
    }
});

router.get('/ventas/horas-pico-rango', authenticateToken, requirePermission(horasPicoViewPerms), async (req, res) => {
    try {
        const { fecha_desde, fecha_hasta, branch_id } = req.query;
        const data = await salesHourlyService.getHorasPicoRango(fecha_desde, fecha_hasta, branch_id);
        res.json({ success: true, data });
    } catch (error) {
        sendSafeError(res, error, 'Error al obtener análisis consolidado de horas pico');
    }
});

router.parsePedidosPagination = parsePedidosPagination;
router.calculateHasMore = calculateHasMore;
router.buildEstacionFilterClause = buildEstacionFilterClause;
router.buildCompactPresetValue = buildCompactPresetValue;
router.inferBankNameFromText = inferBankNameFromText;
router.inferUbicacionTags = inferUbicacionTags;
router.formatDateYMD = formatDateYMD;
router.formatSqlDateTimeSV = formatSqlDateTimeSV;
router.addDaysYMD = addDaysYMD;
router.getElSalvadorTodayYMD = getElSalvadorTodayYMD;
router.fetchPromedios = fetchPromedios;
router.aggregateTankHistoryRows = aggregateTankHistoryRows;
router.fetchTankInventoryHistory = fetchTankInventoryHistory;
router.reconcileScheduledOrdersWithRefills = reconcileScheduledOrdersWithRefills;
router.fetchProgramadosEstacion = fetchProgramadosEstacion;

module.exports = router;
module.exports.parsePedidosPagination = parsePedidosPagination;
module.exports.calculateHasMore = calculateHasMore;
module.exports.buildEstacionFilterClause = buildEstacionFilterClause;
module.exports.buildCompactPresetValue = buildCompactPresetValue;
module.exports.inferBankNameFromText = inferBankNameFromText;
module.exports.inferUbicacionTags = inferUbicacionTags;
module.exports.formatDateYMD = formatDateYMD;
module.exports.formatSqlDateTimeSV = formatSqlDateTimeSV;
module.exports.addDaysYMD = addDaysYMD;
module.exports.getElSalvadorTodayYMD = getElSalvadorTodayYMD;
module.exports.fetchPromedios = fetchPromedios;
module.exports.aggregateTankHistoryRows = aggregateTankHistoryRows;
module.exports.fetchTankInventoryHistory = fetchTankInventoryHistory;
module.exports.reconcileScheduledOrdersWithRefills = reconcileScheduledOrdersWithRefills;
module.exports.fetchProgramadosEstacion = fetchProgramadosEstacion;

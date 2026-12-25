const nodemailer = require('nodemailer');
const { decryptConfigSecret } = require('../utils/secretCrypto');
const { generateWithGeminiFallback } = require('./telegramGeminiService');
const dbModule = require('../db');
const getDb = (...args) => dbModule.getDb(...args);
const getAccountingDb = (...args) => dbModule.getAccountingDb(...args);
const getExternalDb = (...args) => (typeof dbModule.getExternalDb === 'function' ? dbModule.getExternalDb(...args) : null);
const withRetry = (...args) => dbModule.withRetry(...args);
const { getTanquesAutonomia } = require('./fuelIntelligence');
const { getSaldosBancosData } = require('./telegramDataService');
const { getElSalvadorTodayYMD, addDaysYMD, formatDateYMD } = require('../utils/dateSv');

// Caché en memoria para Diagnóstico IA del Flash Ejecutivo (TTL 10 min)
const FLASH_AI_CACHE_TTL_MS = 10 * 60 * 1000;
let flashAiCache = {
    key: null,
    text: null,
    fuente: null,
    expiresAt: 0
};

const safeLazyRequire = (modPath) => {
    try {
        return require(modPath);
    } catch (_) {
        return null;
    }
};

const withTimeoutClean = (promise, timeoutMs = 8000, fallbackValue = null) => {
    let timer = null;
    return Promise.race([
        Promise.resolve(promise).catch(() => fallbackValue),
        new Promise((resolve) => {
            timer = setTimeout(() => resolve(fallbackValue), timeoutMs);
        })
    ]).finally(() => {
        if (timer) clearTimeout(timer);
    });
};

/**
 * Formatea una fecha YYYY-MM-DD a texto en español (ej. sábado, 19 de septiembre de 2026)
 */
const formatFechaTexto = (dateStr) => {
    if (!dateStr) return '';
    const [y, m, d] = String(dateStr).split('-').map(Number);
    if (!y || !m || !d) return String(dateStr);
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString('es-SV', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
};

/**
 * Genera el Flash Ejecutivo Diario para Dueños y Directores (Torre de Control 360°)
 */
const getFlashEjecutivo = async ({ skipAi = false, forceRefreshAi = false } = {}) => {
    const db = getDb();
    const accountingDb = await getAccountingDb();
    const todayStr = getElSalvadorTodayYMD();
    const yesterdayStr = addDaysYMD(todayStr, -1);

    // 1. Ventas por estación (solo turnos cerrados, excluyendo duplicado branch_id = 12) para Ayer y Hoy
    const sqlVentasTurno = `
        SELECT b.id as id_empresa, b.nombre as estacion,
               COALESCE(SUM(GREATEST(0, COALESCE(r.diferencia, 0))), 0.0) as galones,
               COALESCE(SUM(r.monto), 0.0) as venta_monto
        FROM branches b
        JOIN gas_station_closeouts c ON b.id = c.branch_id
        JOIN gas_station_closeout_readings r ON c.id = r.closeout_id
        WHERE c.estado = 'cerrado' AND b.id != 12 AND c.fecha_turno = ?
        GROUP BY b.id, b.nombre
        ORDER BY b.id
    `;

    const fetchVentasAyer = async () => {
        let ventasAyer = {
            fecha: yesterdayStr,
            fecha_texto: formatFechaTexto(yesterdayStr),
            total_galones: 0,
            total_dolares: 0,
            margen_promedio_galon: 0.28,
            estaciones: []
        };
        try {
            let [rowsAyer] = await withRetry(() => accountingDb.query(sqlVentasTurno, [yesterdayStr]));
            let fechaAplicada = yesterdayStr;

            // Si ayer aún no tiene turnos cerrados, tomar el último día COMPLETO (< todayStr) con turnos cerrados
            if (rowsAyer.length === 0) {
                const [latestClosedRows] = await withRetry(() => accountingDb.query(
                    "SELECT DATE_FORMAT(MAX(fecha_turno), '%Y-%m-%d') as latest_date FROM gas_station_closeouts WHERE estado = 'cerrado' AND branch_id != 12 AND fecha_turno < ?",
                    [todayStr]
                ));
                const lastClosedDate = formatDateYMD(latestClosedRows[0]?.latest_date);
                if (lastClosedDate) {
                    fechaAplicada = lastClosedDate;
                    const [rowsLatest] = await withRetry(() => accountingDb.query(sqlVentasTurno, [lastClosedDate]));
                    rowsAyer = rowsLatest;
                }
            }

            if (rowsAyer.length > 0) {
                const totG = rowsAyer.reduce((s, r) => s + Number(r.galones || 0), 0);
                const totV = rowsAyer.reduce((s, r) => s + Number(r.venta_monto || 0), 0);
                ventasAyer = {
                    fecha: fechaAplicada,
                    fecha_texto: formatFechaTexto(fechaAplicada),
                    total_galones: Math.round(totG),
                    total_dolares: Math.round(totV),
                    margen_promedio_galon: 0.28,
                    estaciones: rowsAyer.map(r => ({
                        id_empresa: r.id_empresa,
                        estacion: r.estacion,
                        galones: Math.round(Number(r.galones || 0)),
                        venta_monto: Math.round(Number(r.venta_monto || 0))
                    }))
                };
            }
        } catch (err) {
            console.warn('Error al obtener ventas de ayer:', err.message);
        }
        return ventasAyer;
    };

    const fetchVentasHoy = async () => {
        let ventasHoy = {
            fecha: todayStr,
            fecha_texto: formatFechaTexto(todayStr),
            total_galones: 0,
            total_dolares: 0,
            margen_promedio_galon: 0.28,
            estaciones: []
        };
        try {
            const [rowsHoy] = await withRetry(() => accountingDb.query(sqlVentasTurno, [todayStr]));
            if (rowsHoy.length > 0) {
                const totGHoy = rowsHoy.reduce((s, r) => s + Number(r.galones || 0), 0);
                const totVHoy = rowsHoy.reduce((s, r) => s + Number(r.venta_monto || 0), 0);
                ventasHoy = {
                    fecha: todayStr,
                    fecha_texto: formatFechaTexto(todayStr),
                    total_galones: Math.round(totGHoy),
                    total_dolares: Math.round(totVHoy),
                    margen_promedio_galon: 0.28,
                    estaciones: rowsHoy.map(r => ({
                        id_empresa: r.id_empresa,
                        estacion: r.estacion,
                        galones: Math.round(Number(r.galones || 0)),
                        venta_monto: Math.round(Number(r.venta_monto || 0))
                    }))
                };
            }
        } catch (err) {
            console.warn('Error al obtener ventas de hoy:', err.message);
        }
        return ventasHoy;
    };

    // 2. Saldos disponibles en bancos usando fuente única de verdad (todas las cuentas + sobregiros + tránsito)
    const fetchBancos = async () => {
        let totalBancos = 0;
        let bancosDetalle = [];
        let bancosResumen = {
            total_conciliado_libros: 0,
            total_saldo_chequera: 0,
            total_cheques_en_transito: 0,
            total_abonos_en_transito: 0,
            total_cargos_en_transito: 0,
            cuentas_sobregiro_count: 0
        };
        try {
            const bancosData = await getSaldosBancosData();
            const cuentas = Array.isArray(bancosData?.cuentas) ? bancosData.cuentas : [];
            bancosDetalle = cuentas.map(c => {
                const saldoVal = Math.round(Number(c.saldo || 0));
                const saldoLibros = Math.round(Number(c.saldo_conciliado_libros ?? c.saldo ?? 0));
                const saldoChequera = Math.round(Number(c.saldo_chequera ?? c.saldo ?? 0));
                const chTransito = Math.round(Number(c.cheques_en_transito || 0));
                const abTransito = Math.round(Number(c.abonos_en_transito || 0));
                const cgTransito = Math.round(Number(c.cargos_en_transito || 0));
                return {
                    empresa: c.empresa || '',
                    banco: c.banco || 'Banco',
                    cuenta: c.cuenta || c.numero || '',
                    numero: c.numero || '',
                    saldo: saldoVal,
                    saldo_conciliado_libros: saldoLibros,
                    saldo_chequera: saldoChequera,
                    cheques_en_transito: chTransito,
                    abonos_en_transito: abTransito,
                    cargos_en_transito: cgTransito,
                    sobregiro: saldoVal < 0
                };
            });
            totalBancos = Math.round(Number(bancosData?.total ?? bancosDetalle.reduce((sum, b) => sum + b.saldo, 0)));
            bancosResumen = {
                total_conciliado_libros: Math.round(Number(bancosData?.total_conciliado_libros ?? totalBancos)),
                total_saldo_chequera: Math.round(Number(bancosData?.total_saldo_chequera ?? bancosDetalle.reduce((s, b) => s + b.saldo_chequera, 0))),
                total_cheques_en_transito: Math.round(Number(bancosData?.total_cheques_en_transito ?? bancosDetalle.reduce((s, b) => s + b.cheques_en_transito, 0))),
                total_abonos_en_transito: Math.round(Number(bancosData?.total_abonos_en_transito ?? bancosDetalle.reduce((s, b) => s + b.abonos_en_transito, 0))),
                total_cargos_en_transito: Math.round(Number(bancosData?.total_cargos_en_transito ?? bancosDetalle.reduce((s, b) => s + b.cargos_en_transito, 0))),
                cuentas_sobregiro_count: bancosDetalle.filter(b => b.sobregiro).length
            };
        } catch (err) {
            console.warn('Error al obtener saldos bancarios vía getSaldosBancosData:', err.message);
        }
        return { totalBancos, bancosDetalle, bancosResumen };
    };

    // 3. Autonomía de Tanques y Alertas Críticas
    const fetchTanques = async () => {
        let tanquesCriticos = [];
        let emergenciasReales = [];
        let cubiertosEnRuta = [];
        try {
            const autonomia = await getTanquesAutonomia();
            tanquesCriticos = (autonomia?.tanques || []).filter(t => t.estado === 'critico' || t.horas_restantes < 24);
            emergenciasReales = tanquesCriticos.filter(t => t.riesgo_real === 'emergencia_real');
            cubiertosEnRuta = tanquesCriticos.filter(t => t.riesgo_real === 'cubierto_en_ruta');
        } catch (err) {
            console.warn('Error al verificar tanques críticos:', err.message);
        }
        return { tanquesCriticos, emergenciasReales, cubiertosEnRuta };
    };

    // 4. Compromisos financieros 48h (préstamos, quedans, Puma, Control de Pagos y mantenimientos; incluye vencidos)
    const fetchCompromisos48h = async () => {
        const compromisosProximos = [];
        let totalCompromisos48h = 0;
        const mananaStr = addDaysYMD(todayStr, 1);
        const en48hStr = addDaysYMD(todayStr, 2);

        // 4a. Préstamos bancarios activos
        try {
            const diaHoy = Number(todayStr.slice(8, 10));
            const diaManana = Number(mananaStr.slice(8, 10));
            const diaPasado = Number(en48hStr.slice(8, 10));
            const diaToDate = { [diaHoy]: todayStr, [diaManana]: mananaStr, [diaPasado]: en48hStr };
            const [pRows] = await db.query(`
                SELECT numero_prestamo, descripcion, COALESCE(NULLIF(cuota_total, 0), cuota_calculada, 0) as cuota_efectiva,
                       COALESCE(DAY(fecha_primer_pago), 15) as dia_pago
                FROM prestamos
                WHERE estado = 'activo' AND COALESCE(DAY(fecha_primer_pago), 15) IN (?, ?, ?)
            `, [diaHoy, diaManana, diaPasado]);
            (pRows || []).forEach(p => {
                const m = Number(p.cuota_efectiva || 0);
                if (m <= 0) return;
                totalCompromisos48h += m;
                compromisosProximos.push({
                    tipo: 'Préstamo Bancario',
                    descripcion: `${p.numero_prestamo} - ${p.descripcion}`,
                    monto: Math.round(m),
                    fecha: diaToDate[Number(p.dia_pago)] || todayStr,
                    vencido: false
                });
            });
        } catch (err) {
            console.warn('Error al verificar préstamos 48h:', err.message);
        }

        // 4b. Quedans pendientes en Nova SaaS
        try {
            const [recRows] = await withRetry(() => accountingDb.query(`
                SELECT fecha_vencimiento, CONCAT('Quedan #', num_quedan) as descripcion, total as monto
                FROM purchase_quedans
                WHERE fecha_vencimiento <= ?
                  AND status IN ('PENDING', 'SOLICITADO')
            `, [en48hStr]));
            (recRows || []).forEach(r => {
                const m = Number(r.monto || 0);
                if (m <= 0) return;
                const rawYmd = formatDateYMD(r.fecha_vencimiento) || todayStr;
                totalCompromisos48h += m;
                compromisosProximos.push({
                    tipo: 'Pago / Quedan',
                    descripcion: r.descripcion,
                    monto: Math.round(m),
                    fecha: rawYmd,
                    vencido: rawYmd < todayStr
                });
            });
        } catch (err) {
            console.warn('Error al verificar quedans 48h:', err.message);
        }

        // 4c. Facturas de combustible Puma (portal_pedidos) <= 48h o vencidas
        try {
            const [pumaRows] = await db.query(`
                SELECT numero_pedido, estacion,
                       COALESCE(factura_fecha_vencimiento, fecha_solicitada, DATE(fecha_pedido)) as fecha_vence,
                       CASE WHEN factura_saldo_pendiente > 0 THEN factura_saldo_pendiente ELSE (monto_total - COALESCE(monto_pagado, 0)) END as monto
                FROM portal_pedidos
                WHERE estado_pago IN ('PENDIENTE', 'PARCIAL')
                  AND UPPER(estado) IN ('FACTURADO', 'LIBERADO')
                  AND COALESCE(factura_fecha_vencimiento, fecha_solicitada, DATE(fecha_pedido)) <= ?
            `, [en48hStr]);
            (pumaRows || []).forEach(pr => {
                const m = Number(pr.monto || 0);
                if (m <= 0) return;
                const rawYmd = formatDateYMD(pr.fecha_vence) || todayStr;
                totalCompromisos48h += m;
                compromisosProximos.push({
                    tipo: 'Factura Puma',
                    descripcion: `Pedido #${pr.numero_pedido || 'S/N'}${pr.estacion ? ` (${pr.estacion})` : ''}`,
                    monto: Math.round(m),
                    fecha: rawYmd,
                    vencido: rawYmd < todayStr
                });
            });
        } catch (_errPuma) { /* tabla opcional */ }

        // 4d. Mantenimiento programado / en proceso <= 48h
        try {
            const [mRows] = await db.query(`
                SELECT nombre_activo, fecha_programada, costo_estimado
                FROM finanzas_planes_mantenimiento
                WHERE estado IN ('programado', 'pendiente', 'en_proceso')
                  AND fecha_programada <= ?
            `, [en48hStr]);
            (mRows || []).forEach(mr => {
                const m = Number(mr.costo_estimado || 0);
                if (m <= 0) return;
                const rawYmd = formatDateYMD(mr.fecha_programada) || todayStr;
                totalCompromisos48h += m;
                compromisosProximos.push({
                    tipo: 'Mantenimiento',
                    descripcion: mr.nombre_activo || 'Mantenimiento programado',
                    monto: Math.round(m),
                    fecha: rawYmd,
                    vencido: rawYmd < todayStr
                });
            });
        } catch (_errMant) { /* tabla opcional */ }

        // 4e. Control de Pagos (web_rc_recordatorios_vencimientos) <= 48h (excluyendo CXC y descontando abonos)
        try {
            const externalDb = await Promise.resolve(getExternalDb()).catch(() => null);
            if (externalDb && typeof externalDb.query === 'function') {
                const [cpRows] = await externalDb.query(`
                    SELECT a.id AS vencimiento_id, a.vencimiento AS fecha_vence,
                           b.descripcion, b.monto, COALESCE(c.descripcion, '') AS ubicacion,
                           COALESCE(NULLIF(TRIM(a.forma_pago), ''), NULLIF(TRIM(b.forma_pago), '')) AS forma_pago
                    FROM web_rc_recordatorios_vencimientos a
                    INNER JOIN web_rc_recordatorios b ON a.id_recordatorio = b.id
                    LEFT JOIN web_rc_ubicaciones c ON b.id_ubicacion = c.id
                    WHERE b.activo = 1
                      AND a.estado = 'P'
                      AND a.vencimiento <= ?
                `, [en48hStr]);

                if (Array.isArray(cpRows) && cpRows.length > 0) {
                    const venIds = cpRows.map(r => Number(r.vencimiento_id)).filter(Boolean);
                    const abonosMap = new Map();
                    const metaMap = new Map();
                    if (venIds.length > 0) {
                        const ph = venIds.map(() => '?').join(',');
                        try {
                            const [abRows] = await db.query(
                                `SELECT vencimiento_id, COALESCE(SUM(monto), 0) AS pagado, MAX(tipo_operacion) AS tipo_op
                                 FROM recordatorios_pagos_abonos
                                 WHERE vencimiento_id IN (${ph})
                                 GROUP BY vencimiento_id`,
                                venIds
                            );
                            (abRows || []).forEach(r => abonosMap.set(Number(r.vencimiento_id), { pagado: Number(r.pagado || 0), tipo_op: r.tipo_op }));
                        } catch (_eAb) { /* ignore */ }
                        try {
                            const [mRows] = await db.query(
                                `SELECT vencimiento_id, tipo_operacion FROM recordatorios_vencimientos_meta WHERE vencimiento_id IN (${ph})`,
                                venIds
                            );
                            (mRows || []).forEach(r => metaMap.set(Number(r.vencimiento_id), r.tipo_op || r.tipo_operacion));
                        } catch (_eMeta) { /* ignore */ }
                    }

                    for (const row of cpRows) {
                        const vid = Number(row.vencimiento_id);
                        const abInfo = abonosMap.get(vid);
                        const tipoOp = metaMap.get(vid) || abInfo?.tipo_op || 'CXP';
                        if (String(tipoOp).toUpperCase() === 'CXC') continue;
                        const total = Number(row.monto || 0);
                        const saldoPendiente = Math.max(0, total - (abInfo ? abInfo.pagado : 0));
                        if (saldoPendiente <= 0) continue;
                        const rawYmd = formatDateYMD(row.fecha_vence) || todayStr;
                        totalCompromisos48h += saldoPendiente;
                        compromisosProximos.push({
                            tipo: 'Control de Pagos',
                            vencimiento_id: vid,
                            descripcion: `${row.descripcion || 'Pago fijo'}${row.ubicacion ? ` (${row.ubicacion})` : ''}`,
                            monto: Math.round(saldoPendiente),
                            saldo_pendiente: Number(saldoPendiente.toFixed(2)),
                            forma_pago: row.forma_pago ? String(row.forma_pago).trim() : null,
                            fecha: rawYmd,
                            vencido: rawYmd < todayStr
                        });
                    }
                }
            }
        } catch (_errCp) { /* externalDb opcional */ }

        compromisosProximos.sort((a, b) => {
            if (Boolean(a.vencido) !== Boolean(b.vencido)) return a.vencido ? -1 : 1;
            return String(a.fecha || '').localeCompare(String(b.fecha || '')) || (b.monto - a.monto);
        });

        return { compromisosProximos, totalCompromisos48h };
    };

    // 5. Solar + Andelsa corporativo (rechazando datos fallback sintéticos)
    const fetchEnergiaAndelsa = async () => {
        const energiaAndelsa = {
            solar_ahorro_mes_usd: 0,
            solar_generacion_mes_kwh: 0,
            andelsa_disponible: false,
            andelsa_facturacion_usd: 0,
            andelsa_cxc_usd: 0
        };
        try {
            const [svY, svM] = todayStr.split('-').map(Number);
            const solarMod = safeLazyRequire('./solarEnergyService');
            const saasMod = safeLazyRequire('./sysSaasService');
            const [solarRes, andelsaRes] = await Promise.allSettled([
                solarMod?.getSolarAhorroMensual ? withTimeoutClean(solarMod.getSolarAhorroMensual(svY, svM), 3500, null) : Promise.resolve(null),
                saasMod?.getAndelsaFinanzasResumen ? withTimeoutClean(saasMod.getAndelsaFinanzasResumen(), 3500, null) : Promise.resolve(null)
            ]);
            const solarData = solarRes.status === 'fulfilled' ? solarRes.value : null;
            if (solarData?.totales) {
                energiaAndelsa.solar_ahorro_mes_usd = Math.round(Number(solarData.totales.ahorro_total_usd || 0) * 100) / 100;
                energiaAndelsa.solar_generacion_mes_kwh = Math.round(Number(solarData.totales.generacion_total_kwh || 0) * 100) / 100;
            }
            const andelsa = andelsaRes.status === 'fulfilled' ? andelsaRes.value : null;
            if (andelsa && !andelsa.isFallback) {
                energiaAndelsa.andelsa_disponible = true;
                energiaAndelsa.andelsa_facturacion_usd = Math.round(Number(andelsa.facturacion_total_usd || 0) * 100) / 100;
                energiaAndelsa.andelsa_cxc_usd = Math.round(Number(andelsa.cartera_por_cobrar_usd || 0) * 100) / 100;
            }
        } catch (_) { /* fallback limpio */ }
        return energiaAndelsa;
    };

    // 6. Radar Centinela 360° (Cortes, Tránsito, Flotas mora)
    const fetchRadarOperativo = async () => {
        const auditMod = safeLazyRequire('./operationalAuditService');
        const discMod = safeLazyRequire('./stationDiscrepancyAuditService');
        const credMod = safeLazyRequire('./creditRiskService');
        const [discRes, transitRes, credRes] = await Promise.allSettled([
            discMod?.auditStationCloseoutsAndRemesas ? withTimeoutClean(discMod.auditStationCloseoutsAndRemesas({ dias: 3 }), 3500, null) : Promise.resolve(null),
            auditMod?.getAuditoriaDineroEnTransito ? withTimeoutClean(auditMod.getAuditoriaDineroEnTransito({ dias: 7 }), 3500, null) : Promise.resolve(null),
            credMod?.getRiesgoCreditoFlotas ? withTimeoutClean(credMod.getRiesgoCreditoFlotas(), 3500, null) : Promise.resolve(null)
        ]);
        const discData = discRes.status === 'fulfilled' ? discRes.value : null;
        const transitData = transitRes.status === 'fulfilled' ? transitRes.value : null;
        const credData = credRes.status === 'fulfilled' ? credRes.value : null;

        const cortesDif = Number(discData?.resumen?.cortes_pista_descuadre_count || 0) + Number(discData?.resumen?.cortes_tienda_descuadre_count || 0);
        const remesasSinBanco = Number(discData?.resumen?.remesas_sin_respaldo_48h_count || 0) + Number(discData?.resumen?.envios_remesa_diferencia_count || 0);

        return {
            cortes_con_diferencia_count: cortesDif,
            remesas_sin_banco_count: remesasSinBanco,
            dinero_en_transito_alerta_usd: Math.round(Number(transitData?.resumen?.efectivo_en_transito_48h_usd || 0) * 100) / 100,
            vales_sin_facturar_count: Number(transitData?.resumen?.vales_sin_facturar_count || 0),
            flotas_mora_critica_count: Number(credData?.resumen_cartera?.clientes_criticos_para_bloqueo || 0),
            flotas_mora_usd: Math.round(Number(credData?.resumen_cartera?.total_saldo_vencido_usd || 0) * 100) / 100
        };
    };

    const [
        ventasAyerRes,
        ventasHoyRes,
        bancosRes,
        tanquesRes,
        compRes,
        energiaRes,
        radarRes
    ] = await Promise.allSettled([
        fetchVentasAyer(),
        fetchVentasHoy(),
        fetchBancos(),
        fetchTanques(),
        fetchCompromisos48h(),
        fetchEnergiaAndelsa(),
        fetchRadarOperativo()
    ]);

    const ventasAyer = ventasAyerRes.status === 'fulfilled' ? ventasAyerRes.value : { fecha: yesterdayStr, fecha_texto: formatFechaTexto(yesterdayStr), total_galones: 0, total_dolares: 0, margen_promedio_galon: 0.28, estaciones: [] };
    const ventasHoy = ventasHoyRes.status === 'fulfilled' ? ventasHoyRes.value : { fecha: todayStr, fecha_texto: formatFechaTexto(todayStr), total_galones: 0, total_dolares: 0, margen_promedio_galon: 0.28, estaciones: [] };
    const { totalBancos, bancosDetalle, bancosResumen } = bancosRes.status === 'fulfilled'
        ? bancosRes.value
        : { totalBancos: 0, bancosDetalle: [], bancosResumen: { total_conciliado_libros: 0, total_saldo_chequera: 0, total_cheques_en_transito: 0, total_abonos_en_transito: 0, total_cargos_en_transito: 0, cuentas_sobregiro_count: 0 } };
    const { tanquesCriticos, emergenciasReales, cubiertosEnRuta } = tanquesRes.status === 'fulfilled'
        ? tanquesRes.value
        : { tanquesCriticos: [], emergenciasReales: [], cubiertosEnRuta: [] };
    const { compromisosProximos, totalCompromisos48h } = compRes.status === 'fulfilled'
        ? compRes.value
        : { compromisosProximos: [], totalCompromisos48h: 0 };
    const energiaAndelsa = energiaRes.status === 'fulfilled'
        ? energiaRes.value
        : { solar_ahorro_mes_usd: 0, solar_generacion_mes_kwh: 0, andelsa_disponible: false, andelsa_facturacion_usd: 0, andelsa_cxc_usd: 0 };
    const radarOperativo = radarRes.status === 'fulfilled'
        ? radarRes.value
        : { cortes_con_diferencia_count: 0, remesas_sin_banco_count: 0, dinero_en_transito_alerta_usd: 0, vales_sin_facturar_count: 0, flotas_mora_critica_count: 0, flotas_mora_usd: 0 };

    const centinelaRadar = {
        emergencias_tanques_count: emergenciasReales.length,
        cuentas_sobregiro_count: bancosResumen.cuentas_sobregiro_count,
        ...radarOperativo
    };

    // 7. Diagnóstico de Inteligencia Artificial con Caché TTL 10 min y timeout 8s
    let aiDiagnostico = 'Operaciones de pista y balances financieros dentro de parámetros normales. Mantener monitoreo de tanques y flujo de caja.';
    let aiFuente = 'fallback_local';
    const aiCacheKey = `${todayStr}|${ventasAyer.total_dolares}|${Math.round(totalBancos)}|${tanquesCriticos.length}|${Math.round(totalCompromisos48h)}|${centinelaRadar.cortes_con_diferencia_count}`;
    const nowMs = Date.now();

    if (!forceRefreshAi && flashAiCache.key === aiCacheKey && flashAiCache.text && nowMs < flashAiCache.expiresAt) {
        aiDiagnostico = flashAiCache.text;
        aiFuente = 'cache';
    } else if (!skipAi) {
        try {
            const prompt = `Actúa como el CFO Corporativo del Grupo Empresarial SIPE de estaciones de servicio en El Salvador.
Proporciona un diagnóstico ejecutivo de 2 oraciones concisas y directas para los dueños sobre la situación de hoy:
- Ventas de ayer: $${ventasAyer.total_dolares.toLocaleString()} (${ventasAyer.total_galones.toLocaleString()} galones).
- Saldo en bancos disponible: $${Math.round(totalBancos).toLocaleString()} (${bancosResumen.cuentas_sobregiro_count} cuentas en sobregiro).
- Tanques críticos (<24h combustible): ${tanquesCriticos.length} tanques (${emergenciasReales.length} sin cobertura en ruta).
- Compromisos por pagar próximas 48h: $${Math.round(totalCompromisos48h).toLocaleString()}.
- Radar operativo: ${centinelaRadar.cortes_con_diferencia_count} descuadre(s) de cierre, $${centinelaRadar.dinero_en_transito_alerta_usd.toLocaleString()} en tránsito >48h, ${centinelaRadar.flotas_mora_critica_count} flotas en mora crítica ($${centinelaRadar.flotas_mora_usd.toLocaleString()}).
Responde únicamente con el texto ejecutivo directo sin títulos ni introducciones.`;

            const resAi = await withTimeoutClean(
                generateWithGeminiFallback({
                    contents: [{ role: 'user', parts: [{ text: prompt }] }],
                    logPrefix: '[ExecutiveFlash IA]'
                }),
                8000,
                null
            );
            if (resAi && resAi.text) {
                aiDiagnostico = resAi.text;
                aiFuente = 'gemini';
                flashAiCache = {
                    key: aiCacheKey,
                    text: aiDiagnostico,
                    fuente: 'gemini',
                    expiresAt: nowMs + FLASH_AI_CACHE_TTL_MS
                };
            }
        } catch (e) {
            console.warn('AI executive flash error:', e.message);
        }
    }

    // 6. Generar texto preformateado para WhatsApp / Telegram
    const formatDMY = (dStr) => {
        if (!dStr) return '';
        const parts = String(dStr).split('T')[0].split('-');
        if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
        return dStr;
    };
    const fechaDMY = formatDMY(todayStr);
    let whatsappText = `📊 *FLASH EJECUTIVO SIPE - ${fechaDMY}*\n`;
    whatsappText += `────────────────────────────\n`;
    whatsappText += `⛽ *Ventas de Ayer (${formatDMY(ventasAyer.fecha)}):* $${ventasAyer.total_dolares.toLocaleString()} (${ventasAyer.total_galones.toLocaleString()} gal)\n`;
    if (ventasAyer.estaciones && ventasAyer.estaciones.length > 0) {
        ventasAyer.estaciones.forEach(e => {
            whatsappText += `   • ${e.estacion}: $${e.venta_monto.toLocaleString()} (${e.galones.toLocaleString()} gal)\n`;
        });
    }
    if (ventasHoy.total_dolares > 0) {
        whatsappText += `\n⛽ *Ventas de Hoy (${formatDMY(ventasHoy.fecha)}):* $${ventasHoy.total_dolares.toLocaleString()} (${ventasHoy.total_galones.toLocaleString()} gal en turnos cerrados)\n`;
    }
    whatsappText += `\n🏦 *Liquidez en Bancos:* $${Math.round(totalBancos).toLocaleString()} USD (${bancosDetalle.length} cuentas)\n`;
    whatsappText += `💳 *Compromisos Próximas 48h:* $${Math.round(totalCompromisos48h).toLocaleString()} USD\n`;

    if (tanquesCriticos.length > 0) {
        whatsappText += `\n🚨 *ALERTA TANQUES (<24h combustible):*\n`;
        tanquesCriticos.forEach(t => {
            const rutaTag = t.riesgo_real === 'cubierto_en_ruta'
                ? ` [🚚 En ruta: +${(t.galones_en_transito || 0).toLocaleString()} gal]`
                : (t.pedidos_retenidos_count > 0 ? ' [⛔ Pedido RETENIDO]' : ' [🚨 SIN PEDIDO EN RUTA]');
            whatsappText += `   ⚠️ ${t.estacion} - ${t.nombre_combustible}: ${t.horas_restantes}h restantes (${t.stock_actual} gal)${rutaTag}\n`;
        });
        whatsappText += emergenciasReales.length > 0
            ? `   👉 _Acción urgente: Generar/liberar pedido inmediato para ${emergenciasReales.length} tanque(s) sin cobertura._\n`
            : `   ✅ _Cobertura activa: Todos los tanques <24h cuentan con cisterna liberada en tránsito._\n`;
    } else {
        whatsappText += `\n✅ *Inventario en Tanques:* Todos los tanques con autonomía superior a 24 horas.\n`;
    }

    whatsappText += `\n💡 *Diagnóstico Dirección:* ${aiDiagnostico}\n`;
    whatsappText += `────────────────────────────\n`;
    whatsappText += `_Generado automáticamente por SIPE Admin Suite_`;

    return {
        fecha: todayStr,
        fecha_texto: fechaDMY,
        kpi: {
            ventas_ayer_usd: ventasAyer.total_dolares,
            ventas_ayer_galones: ventasAyer.total_galones,
            ventas_hoy_usd: ventasHoy.total_dolares,
            ventas_hoy_galones: ventasHoy.total_galones,
            liquidez_bancos_usd: Math.round(totalBancos),
            compromisos_48h_usd: Math.round(totalCompromisos48h),
            tanques_criticos_count: tanquesCriticos.length,
            emergencias_reales_count: emergenciasReales.length,
            cubiertos_en_ruta_count: cubiertosEnRuta.length
        },
        ventas_ayer: ventasAyer,
        ventas_hoy: ventasHoy,
        bancos: bancosDetalle,
        bancos_resumen: bancosResumen,
        total_bancos_cuentas: bancosDetalle.length,
        tanques_criticos: tanquesCriticos,
        compromisos_48h: compromisosProximos,
        centinela_radar: centinelaRadar,
        energia_andelsa: energiaAndelsa,
        diagnostico_ia: aiDiagnostico,
        diagnostico_ia_fuente: aiFuente,
        whatsapp_text: whatsappText
    };
};

/**
 * Envía el Flash Ejecutivo por correo a los socios/dueños
 */
const enviarFlashPorEmail = async (destinatario) => {
    const db = getDb();
    const [rows] = await db.query("SELECT * FROM email_configs ORDER BY created_at DESC LIMIT 1");
    if (!rows.length) {
        throw new Error('No hay configuración de correo SMTP registrada en Configuración > Configuración Correo.');
    }
    const config = { ...rows[0], password: decryptConfigSecret(rows[0].password) };
    const targetEmail = destinatario || config.office_email;
    if (!targetEmail) {
        throw new Error('No se especificó un correo destinatario ni hay un correo de oficina configurado.');
    }

    const flash = await getFlashEjecutivo();

    const transporter = nodemailer.createTransport({
        host: config.host,
        port: config.port || 587,
        secure: Boolean(config.secure),
        auth: { user: config.user, pass: config.password },
        tls: { rejectUnauthorized: process.env.SMTP_ALLOW_SELF_SIGNED === 'true' ? false : true }
    });

    const html = `
        <div style="font-family: Arial, sans-serif; background-color: #f8fafc; padding: 20px; color: #1e293b;">
            <div style="max-width: 650px; margin: 0 auto; background: #ffffff; border-radius: 12px; border: 1px solid #e2e8f0; overflow: hidden;">
                <div style="background: linear-gradient(135deg, #1e3a8a, #3b82f6); color: #ffffff; padding: 24px; text-align: center;">
                    <h1 style="margin: 0; font-size: 20px; font-weight: bold; letter-spacing: 0.05em;">SIPE ADMIN | DIRECCIÓN ESTRATÉGICA</h1>
                    <p style="margin: 6px 0 0 0; opacity: 0.9; font-size: 13px;">Resumen Ejecutivo Diario para Socios y Directores</p>
                    <p style="margin: 4px 0 0 0; opacity: 0.75; font-size: 11px;">${flash.fecha_texto.toUpperCase()}</p>
                </div>
                <div style="padding: 24px;">
                    <div style="display: flex; gap: 12px; margin-bottom: 20px;">
                        <div style="flex: 1; background: #eff6ff; border-radius: 8px; padding: 14px; text-align: center; border: 1px solid #bfdbfe;">
                            <div style="font-size: 11px; color: #1e40af; font-weight: bold; text-transform: uppercase;">Ventas de Ayer</div>
                            <div style="font-size: 20px; font-weight: bold; color: #1e3a8a; margin-top: 4px;">$${flash.kpi.ventas_ayer_usd.toLocaleString()}</div>
                            <div style="font-size: 11px; color: #64748b;">${flash.kpi.ventas_ayer_galones.toLocaleString()} galones</div>
                        </div>
                        <div style="flex: 1; background: #f0fdf4; border-radius: 8px; padding: 14px; text-align: center; border: 1px solid #bbf7d0;">
                            <div style="font-size: 11px; color: #166534; font-weight: bold; text-transform: uppercase;">Saldo en Bancos</div>
                            <div style="font-size: 20px; font-weight: bold; color: #15803d; margin-top: 4px;">$${flash.kpi.liquidez_bancos_usd.toLocaleString()}</div>
                            <div style="font-size: 11px; color: #64748b;">Disponible consolidado</div>
                        </div>
                        <div style="flex: 1; background: ${flash.kpi.tanques_criticos_count > 0 ? '#fef2f2' : '#f8fafc'}; border-radius: 8px; padding: 14px; text-align: center; border: 1px solid ${flash.kpi.tanques_criticos_count > 0 ? '#fecaca' : '#e2e8f0'};">
                            <div style="font-size: 11px; color: ${flash.kpi.tanques_criticos_count > 0 ? '#b91c1c' : '#475569'}; font-weight: bold; text-transform: uppercase;">Tanques &lt;24h</div>
                            <div style="font-size: 20px; font-weight: bold; color: ${flash.kpi.tanques_criticos_count > 0 ? '#dc2626' : '#334155'}; margin-top: 4px;">${flash.kpi.tanques_criticos_count}</div>
                            <div style="font-size: 11px; color: #64748b;">En riesgo de quiebre</div>
                        </div>
                    </div>

                    <div style="background: #f1f5f9; border-left: 4px solid #3b82f6; padding: 14px; border-radius: 6px; margin-bottom: 20px;">
                        <h4 style="margin: 0 0 6px 0; color: #1e3a8a; font-size: 13px;">💡 Diagnóstico Directivo</h4>
                        <p style="margin: 0; font-size: 12px; line-height: 1.5; color: #334155;">${flash.diagnostico_ia}</p>
                    </div>

                    ${flash.tanques_criticos.length > 0 ? `
                        <div style="background: #fff1f2; border: 1px solid #fecdd3; border-radius: 8px; padding: 14px; margin-bottom: 20px;">
                            <h4 style="margin: 0 0 8px 0; color: #be123c; font-size: 13px;">🚨 Tanques que requieren recarga urgente</h4>
                            <ul style="margin: 0; padding-left: 18px; font-size: 12px; color: #881337;">
                                ${flash.tanques_criticos.map(t => `<li><b>${t.estacion}</b> (${t.nombre_combustible}): <b>${t.horas_restantes} horas</b> restantes (${t.stock_actual} gal en vara).</li>`).join('')}
                            </ul>
                        </div>
                    ` : ''}

                    <div style="border-top: 1px solid #e2e8f0; padding-top: 14px; font-size: 11px; color: #94a3b8; text-align: center;">
                        Este informe fue compilado automáticamente por el motor de inteligencia de SIPE Admin.
                    </div>
                </div>
            </div>
        </div>
    `;

    await transporter.sendMail({
        from: `"${config.from_address || 'SIPE Admin'}" <${config.user}>`,
        to: targetEmail,
        subject: `[SIPE Flash] Resumen Ejecutivo - ${flash.fecha_texto}`,
        text: flash.whatsapp_text,
        html
    });

    return { success: true, email: targetEmail };
};

module.exports = {
    getFlashEjecutivo,
    enviarFlashPorEmail
};

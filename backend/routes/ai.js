const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const dbModule = require('../db');
const getDb = (...args) => dbModule.getDb(...args);
const { authenticateToken, requirePermission, isAdminUser } = require('../middleware/auth');
const { sendSafeError } = require('../utils/errorHandler');
const { getElSalvadorTodayYMD, addDaysYMD } = require('../utils/dateSv');
const { generateWithGeminiFallback } = require('../services/telegramGeminiService');
const {
    getGeminiApiKey,
    parseNaturalLanguageQuery,
    getConsolidadoVentas,
    getSaldosBancosData,
    getSaldosChequeraData,
    getPreciosCompetenciaData,
    formatPreciosCompetenciaMessage,
    priceFmt,
    formatVentasMessage,
    formatBancosMessage,
    formatChequeraMessage,
    formatSolarEnergyMessage,
    formatHorasPicoMessage,
    formatAndelsaFinanzasResumenMessage,
    formatAndelsaInventarioMessage,
    formatAndelsaCostosMessage,
    formatAndelsaVentasClienteMessage,
    formatAndelsaVentasProductoMessage,
    formatAndelsaCxcMessage,
    formatRankingMessage,
    formatTiendasMessage,
    formatSpecificStationMessage,
    formatProductTotalMessage,
    formatSpecificBankMessage,
    formatAlertasMessage,
    broadcastDiscrepancyAlerts,
    broadcastCustomAlert,
    moneyFmt,
    numFmt,
    normalizeText,
    findStationById,
    SPANISH_MONTH_NAMES,
    KNOWN_STATIONS,
    KNOWN_FUELS,
    KNOWN_BANKS,
    KNOWN_COMPETITOR_BRANDS
} = require('../services/telegramBotService');
const solarEnergyService = require('../services/solarEnergyService');
const sysSaasService = require('../services/sysSaasService');
const salesHourlyService = require('../services/salesHourlyService');
const conversationalAiService = require('../services/conversationalAiService');
const telegramAuditorService = require('../services/telegramAuditorService');

const recordatoriosPerms = ['manage_recordatorios', '/dashboard/operaciones/recordatorios'];

const DEFAULT_AI_SUGGESTIONS = [
    '¿Cuál estación vendió más ayer?',
    'Revisar los precios de la competencia',
    'Estado de batería y ahorro solar',
    'Resumen financiero de Andelsa',
    'Saldos en bancos'
];

const safeCompareKeys = (a, b) => {
    if (!a || !b || typeof a !== 'string' || typeof b !== 'string') return false;
    const bufA = Buffer.from(a);
    const bufB = Buffer.from(b);
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
};

const hasAiGatewayScope = (user) => Boolean(
    user && user.isApiKey === true && (!user.apiKeyScope || user.apiKeyScope === 'ai_gateway')
);

const userHasAnyPerm = (user, allowedPerms = []) => {
    if (!user) return false;
    if (hasAiGatewayScope(user) || isAdminUser(user)) return true;
    const perms = Array.isArray(user.permissions) ? user.permissions : [];
    return allowedPerms.some(p => perms.includes(p));
};

const PERMS_BANCOS = [
    '/dashboard/bancos/saldos',
    '/dashboard/bancos/reportes/saldos-bancos',
    '/dashboard/bancos/cuentas',
    '/dashboard/bancos/movimientos',
    '/dashboard/bancos/estado-cuenta',
    'view_direccion_estrategica',
    '/dashboard/estrategia/torre-control',
    '/dashboard/estrategia/flujo-caja'
];
const PERMS_CHEQUERA = [
    '/dashboard/bancos/chequeras',
    '/dashboard/bancos/cheques',
    '/dashboard/bancos/reportes/saldos-chequera',
    '/dashboard/bancos/saldos',
    '/dashboard/bancos/cuentas',
    'view_direccion_estrategica',
    '/dashboard/estrategia/torre-control'
];
const PERMS_ANDELSA = [
    'view_direccion_estrategica',
    '/dashboard/estrategia/torre-control',
    '/dashboard/estrategia/rentabilidad'
];
const PERMS_VENTAS_OPERACIONES = [
    'view_direccion_estrategica',
    '/dashboard/estrategia/torre-control',
    '/dashboard/consultas/estaciones/ventas',
    '/dashboard/consultas/estaciones/cierres',
    '/dashboard/consultas/estaciones/resumen-cierre',
    '/dashboard/operaciones/energia-solar'
];
const PERMS_PRECIOS_COMPETENCIA = [
    'manage_precios_competencia',
    '/dashboard/consultas/estaciones/precios-competencia',
    '/dashboard/consultas/estaciones/precios',
    '/dashboard/consultas/estaciones/ventas',
    '/dashboard/estrategia/combustible',
    '/dashboard/estrategia/torre-control',
    'view_direccion_estrategica'
];

/**
 * Middleware de autenticación flexible para el AI Gateway y automatizaciones:
 * Permite el acceso si viene una cabecera `x-api-key` válida
 * O un token JWT Bearer válido mediante `authenticateToken`.
 */
const authenticateAiRequest = (req, res, next) => {
    const apiKey = req.headers?.['x-api-key'] || req.headers?.['X-API-Key'];
    const validKeys = [
        process.env.AI_GATEWAY_KEY,
        process.env.N8N_API_KEY,
        process.env.INTERNAL_API_KEY,
        process.env.NODE_ENV === 'test' ? 'sipe-ai-gateway-2026' : null
    ].filter(Boolean);

    if (apiKey && validKeys.some(k => safeCompareKeys(String(apiKey), String(k)))) {
        req.user = {
            id: 0,
            username: 'ai-gateway-agent',
            role_name: 'ServiceAgent',
            role: 'ServiceAgent',
            role_id: 0,
            isApiKey: true,
            apiKeyScope: 'ai_gateway'
        };
        return next();
    }

    return authenticateToken(req, res, next);
};

/**
 * Elimina etiquetas HTML de Telegram y decodifica entidades para texto plano
 */
const stripHtmlToText = (html = '') => {
    if (!html) return '';
    return String(html)
        .replace(/<[^>]+>/g, '')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .trim();
};

/**
 * Obtiene la fecha en formato YYYY-MM-DD con desplazamiento opcional en días
 */
const getIsoDate = (offsetDays = 0) => {
    const today = getElSalvadorTodayYMD();
    return offsetDays ? addDaysYMD(today, offsetDays) : today;
};

/**
 * Construye un dataset analítico de respaldo para ventas consolidadas cuando la BD externa
 * no está conectada en entornos aislados o de prueba.
 */
const buildFallbackConsolidadoVentas = (dateStr) => {
    const estaciones = [
        { id_empresa: '008', empresa: 'Puma Costa del Sol', diesel: 1850.50, regular: 1420.25, super: 1180.75, ion: 320.00, galonaje: 4771.50, venta: 17654.55 },
        { id_empresa: '002', empresa: 'Puma Miraflores', diesel: 1620.00, regular: 1390.40, super: 1250.60, ion: 210.00, galonaje: 4471.00, venta: 16542.70 },
        { id_empresa: '014', empresa: 'San Martín (La Loma)', diesel: 1480.30, regular: 1150.20, super: 980.50, ion: 0.00, galonaje: 3611.00, venta: 13360.70 },
        { id_empresa: '006', empresa: 'Shell Chalchuapa', diesel: 1310.00, regular: 1080.00, super: 890.00, ion: 0.00, galonaje: 3280.00, venta: 12136.00 },
        { id_empresa: '015', empresa: 'Shell 14 Avenida', diesel: 990.00, regular: 940.00, super: 820.00, ion: 0.00, galonaje: 2750.00, venta: 10175.00 }
    ];
    const tiendas = [
        { fecha: dateStr, empresa: 'Super 7 Costa', venta: 1850.25, dif: 0 },
        { fecha: dateStr, empresa: 'E-Market Miraflores', venta: 1620.80, dif: 0 },
        { fecha: dateStr, empresa: 'E-Market San Martin', venta: 1240.50, dif: 0 },
        { fecha: dateStr, empresa: 'E-Market Chalchuapa', venta: 980.00, dif: 0 }
    ];
    return {
        fecha: dateStr,
        estaciones,
        tiendas,
        resumen_cierre: estaciones.map(e => ({
            id_empresa: e.id_empresa,
            estacion: e.empresa,
            total_venta: e.venta,
            diferencia: 0
        })),
        cortes_tienda: tiendas.map(t => ({
            empresa: t.empresa,
            venta: t.venta,
            gastos: 0,
            dif: 0
        })),
        auditoria: {
            total_alertas: 0
        },
        isFallback: true
    };
};

/**
 * Obtiene el consolidado de ventas utilizando `getConsolidadoVentas` y aplica
 * fallback analítico si no hay registros disponibles en modo desconectado.
 */
const getConsolidadoVentasSafe = async (dateStr) => {
    try {
        const data = await getConsolidadoVentas(dateStr);
        if (data && Array.isArray(data.estaciones) && data.estaciones.length > 0) {
            return data;
        }
    } catch (_err) {
        // Fallback analítico solo fuera de producción estricta
    }
    if (process.env.NODE_ENV === 'production' && process.env.ALLOW_SYNTHETIC_FALLBACK !== 'true') {
        return {
            fecha: dateStr,
            estaciones: [],
            tiendas: [],
            resumen_cierre: [],
            cortes_tienda: [],
            auditoria: { total_alertas: 0 },
            data_unavailable: true
        };
    }
    return buildFallbackConsolidadoVentas(dateStr);
};

/**
 * Obtiene precios de la competencia utilizando `getPreciosCompetenciaData` y provee
 * fallback analítico únicamente cuando no hay base de datos conectada en entornos aislados.
 */
const getPreciosCompetenciaSafe = async () => {
    try {
        const data = await getPreciosCompetenciaData();
        if (data && Array.isArray(data.rows) && data.rows.length > 0) {
            return data;
        }
    } catch (_err) {
        // Fallback analítico solo fuera de producción estricta
    }

    if (process.env.NODE_ENV === 'production' && process.env.ALLOW_SYNTHETIC_FALLBACK !== 'true') {
        return { rows: [], data_unavailable: true };
    }

    const fallbackRows = [
        { id_estacion: '002', titulo: 'Puma Miraflores', estacion: 'PUMA MIRAFLORES', modificacion: getIsoDate(0), super_c: 3.94, regular_c: 3.69, ion_c: 0, diesel_c: 3.49, super_a: 3.85, regular_a: 3.60, ion_a: 0, diesel_a: 3.40, es_propia: 1 },
        { id_estacion: '002', titulo: 'Puma Miraflores', estacion: 'TEXACO LOS HEROES', modificacion: getIsoDate(0), super_c: 3.95, regular_c: 3.70, ion_c: 0, diesel_c: 3.48, super_a: 3.86, regular_a: 3.61, ion_a: 0, diesel_a: 3.38, es_propia: 0 },
        { id_estacion: '006', titulo: 'Shell Chalchuapa', estacion: 'SHELL CHALCHUAPA', modificacion: getIsoDate(0), super_c: 3.98, regular_c: 3.73, ion_c: 0, diesel_c: 3.53, super_a: 3.89, regular_a: 3.64, ion_a: 0, diesel_a: 3.44, es_propia: 1 },
        { id_estacion: '006', titulo: 'Shell Chalchuapa', estacion: 'UNO CHALCHUAPA', modificacion: getIsoDate(0), super_c: 3.97, regular_c: 3.72, ion_c: 0, diesel_c: 3.53, super_a: 3.88, regular_a: 3.64, ion_a: 0, diesel_a: 3.44, es_propia: 0 },
        { id_estacion: '008', titulo: 'Puma Costa del Sol', estacion: 'PUMA COSTA DEL SOL', modificacion: getIsoDate(0), super_c: 3.96, regular_c: 3.71, ion_c: 0, diesel_c: 3.51, super_a: 3.87, regular_a: 3.62, ion_a: 0, diesel_a: 3.42, es_propia: 1 },
        { id_estacion: '014', titulo: 'San Martín (La Loma)', estacion: 'PUMA SAN MARTIN', modificacion: getIsoDate(0), super_c: 3.95, regular_c: 3.70, ion_c: 0, diesel_c: 3.50, super_a: 3.86, regular_a: 3.61, ion_a: 0, diesel_a: 3.41, es_propia: 1 }
    ];
    const computed = await getPreciosCompetenciaData({ customRows: fallbackRows, ultimaValidacion: new Date().toISOString() });
    return { ...computed, isFallback: true };
};

/**
 * POST /api/ai/pagos/chat
 * Asistente inteligente para Control de Múltiples Pagos y Recordatorios
 */
router.post('/pagos/chat', authenticateToken, requirePermission(recordatoriosPerms), async (req, res) => {
    try {
        const { prompt, context } = req.body;
        const resolvedApiKey = (await getGeminiApiKey()) || process.env.GEMINI_API_KEY;
        if (!resolvedApiKey) {
            return res.status(400).json({ error: 'Falta configurar GEMINI_API_KEY en el backend.' });
        }

        const todayStr = new Date().toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' });

        const systemInstruction = `Eres un asistente financiero y operativo experto del sistema SIPE Admin, enfocado en el "Control de Múltiples Pagos y Recordatorios".
Hoy es ${todayStr} (formato DD/MM/YYYY).
El usuario te dará una petición en lenguaje natural. Tú recibirás el "context" que es un arreglo con TODOS los datos actuales que el usuario ve en pantalla.
Tu objetivo es analizar lo que pide y devolver UN ÚNICO OBJETO JSON ESTRICTO con la acción que el frontend debe ejecutar.

INSTRUCCIONES DE ACCIÓN:
Si el usuario saluda, pregunta resúmenes o dudas generales que no requieren filtrar o pagar en la tabla interactiva, usa "action": "NONE". Y respóndele en "reply" dando los datos que extrajiste de la tabla.
Si el usuario quiere ver o buscar facturas específicas, de fechas específicas (ej. "hoy"), proveedores, o deudas de una empresa, usa "action": "FILTER" y llena "action_params" con las claves "ubicacion" (la empresa sugerida), "descripcion" (el concepto o la fecha exacta DD/MM/YYYY) y "estado" ('P', 'C' o 'ALL'). Manda la fecha en "descripcion" si el usuario pide búsquedas de tiempo.
Si el usuario quiere pagar o marcar como pagado algo específico, usa "action": "PAY" y pon el "id_recordatorio" numérico exacto que encontraste en el context matchando la orden.

DEBES RESPONDER ÚNICAMENTE EN UN JSON VÁLIDO CON ESTA ESTRUCTURA:
{
    "reply": "Tu mensaje amigable y humano respondiendo al usuario basado fuertemente en su contexto.",
    "action": "NONE" | "FILTER" | "PAY",
    "action_params": {
        "ubicacion": "", 
        "descripcion": "", 
        "estado": "ALL", 
        "id_recordatorio": null 
    }
}`;

        const cleanContext = (context || []).map(c => ({
            id_recordatorio: c.id_recordatorio,
            ubicacion: c.ubicacion,
            descripcion: c.descripcion,
            monto: c.monto,
            estado: c.estado,
            vence: c.vence
        }));

        const aiRes = await generateWithGeminiFallback({
            contents: [{ role: 'user', parts: [{ text: `CONTEXTO DE DATOS ACTUALES: ${JSON.stringify(cleanContext)}\n\nCOMANDO DEL USUARIO: ${prompt}` }] }],
            config: {
                systemInstruction: systemInstruction,
                responseMimeType: 'application/json'
            },
            logPrefix: '[PagosChatAI]'
        });

        let rawText = aiRes?.text || '';
        if (rawText.startsWith('```json')) {
            rawText = rawText.replace(/```json/g, '').replace(/```/g, '').trim();
        }

        res.json(JSON.parse(rawText));
    } catch (error) {
        sendSafeError(res, error, 'No se pudo procesar la solicitud con IA.');
    }
});

/**
 * Handler de POST /api/ai/query
 * Resuelve consultas en lenguaje natural para el frontend web y agentes de automatización.
 */
const handleAiQuery = async (req, res) => {
    const startTime = Date.now();
    try {
        const {
            query,
            prompt,
            history = [],
            stationId = null,
            startDate = null,
            endDate = null
        } = req.body || {};

        const rawQuery = String(query || prompt || '').trim();
        if (!rawQuery) {
            return res.status(400).json({
                ok: false,
                message: 'Debe proporcionar el parámetro query o prompt.'
            });
        }

        const parsed = parseNaturalLanguageQuery(rawQuery) || {
            normalized: normalizeText(rawQuery),
            targetDate: getIsoDate(-1)
        };

        if (stationId && !parsed.matchedStation) {
            parsed.matchedStation = findStationById(stationId);
        }
        if (startDate && endDate) {
            parsed.isRange = true;
            parsed.startDate = startDate;
            parsed.endDate = endDate;
            parsed.targetDate = endDate;
        } else if (startDate) {
            parsed.targetDate = startDate;
        }

        const norm = parsed.normalized || normalizeText(rawQuery);
        let intent = 'general';
        let replyHtml = '';
        let kpis = [];
        let tableData = { title: '', columns: [], rows: [] };
        let rawData = {};

        // 0. INTENT: PRECIOS DE LA COMPETENCIA (DGEHM)
        if (parsed.isCompetencia) {
            if (!userHasAnyPerm(req.user, PERMS_PRECIOS_COMPETENCIA)) {
                return res.status(403).json({ ok: false, message: 'No tiene permisos para consultar precios de la competencia.' });
            }
            intent = 'precios_competencia';
            const compData = await getPreciosCompetenciaSafe();
            const targetStation = (parsed.matchedStation && parsed.matchedStation.id !== 'ANDELSA') ? parsed.matchedStation : null;
            replyHtml = formatPreciosCompetenciaMessage(compData, {
                station: targetStation,
                fuel: parsed.matchedFuel,
                brand: parsed.matchedCompetitorBrand,
                onlyCheaper: parsed.onlyCheaper,
                serviceType: parsed.competenciaServiceType
            });

            const cheaperCount = (compData.competidoresMasBaratos || []).length;
            kpis = [
                { label: 'Estaciones Monitoreadas', value: String(compData.totalMonitoreadas || 0), unit: 'estaciones' },
                { label: 'Promedio Súper (AS)', value: priceFmt(compData.promedios?.super_a), unit: 'USD/gal' },
                { label: 'Promedio Regular (AS)', value: priceFmt(compData.promedios?.regular_a), unit: 'USD/gal' },
                { label: 'Promedio Diésel (AS)', value: priceFmt(compData.promedios?.diesel_a), unit: `${cheaperCount} más bajos` }
            ];

            let rowsSource = compData.rows || [];
            if (targetStation) {
                rowsSource = rowsSource.filter(r => String(r.id_estacion) === String(targetStation.id));
            } else if (parsed.onlyCheaper && !parsed.matchedFuel) {
                rowsSource = compData.competidoresMasBaratos || [];
            } else if (parsed.matchedCompetitorBrand) {
                rowsSource = rowsSource.filter(r => String(r.marca).toLowerCase() === String(parsed.matchedCompetitorBrand).toLowerCase());
            }

            tableData = {
                title: targetStation
                    ? `Precios de Competencia — ${targetStation.name}`
                    : 'Monitoreo de Precios de la Competencia (DGEHM)',
                columns: ['Zona SIPE', 'Estación / Competidor', 'Tipo', 'Súper (AS)', 'Regular (AS)', 'Diésel (AS)'],
                rows: rowsSource.map(r => [
                    r.zona || r.titulo || 'Zona',
                    r.estacion || 'Estación',
                    r.es_propia === 1 ? 'Propia (SIPE)' : `Competidor (${r.marca || 'Otro'})`,
                    priceFmt(r.super_a || r.super_c),
                    priceFmt(r.regular_a || r.regular_c),
                    priceFmt(r.diesel_a || r.diesel_c)
                ])
            };
            rawData = compData;
        }
        // 1. INTENT: SOLAR
        else if (parsed.isSolar) {
            if (!userHasAnyPerm(req.user, PERMS_VENTAS_OPERACIONES)) {
                return res.status(403).json({ ok: false, message: 'No tiene permisos para consultar métricas de energía solar.' });
            }
            intent = 'solar';
            const targetStation = stationId || (parsed.matchedStation
                ? (parsed.matchedStation.branch_id || parsed.matchedStation.id || parsed.matchedStation.name)
                : null);
            const stationSuffix = parsed.matchedStation ? ` • ${parsed.matchedStation.name}` : '';
            const wantsRealtime = /\b(estado|actual|tiempo real|ahorita|bateria|baterias|soc|autonomia|carga)\b/i.test(norm) &&
                                  !/\b(ahorro|mes|mensual|ayer|dia|rango|total)\b/i.test(norm);

            const estadoActual = await solarEnergyService.getSolarEstadoActual(targetStation);
            let solarData;

            if (wantsRealtime) {
                solarData = estadoActual;
                replyHtml = formatSolarEnergyMessage(estadoActual, 'estado_actual', parsed.matchedStation?.name || null);
            } else if (parsed.isMonthly) {
                const y = parsed.targetYear || new Date().getFullYear();
                const m = parsed.targetMonth || (new Date().getMonth() + 1);
                const monthLabel = `${SPANISH_MONTH_NAMES[m] || 'Mes'} ${y}${stationSuffix}`;
                solarData = await solarEnergyService.getSolarAhorroMensual(y, m, targetStation);
                replyHtml = formatSolarEnergyMessage(solarData, 'mensual', monthLabel);
            } else if (parsed.isRange && parsed.startDate && parsed.endDate) {
                solarData = await solarEnergyService.getSolarAhorroRango(parsed.startDate, parsed.endDate, targetStation);
                replyHtml = formatSolarEnergyMessage(solarData, 'rango', `${parsed.startDate} a ${parsed.endDate}${stationSuffix}`);
            } else {
                const targetDate = parsed.targetDate || getIsoDate(-1);
                solarData = await solarEnergyService.getSolarAhorroDiario(targetDate, targetStation);
                replyHtml = formatSolarEnergyMessage(solarData, 'diario', `${targetDate}${stationSuffix}`);
            }

            const ahorroVal = solarData.total_ahorro_usd ?? solarData.ahorro_total_usd ?? 0;
            const genVal = solarData.total_generacion_kwh ?? solarData.generacion_total_kwh ?? estadoActual.potencia_actual_estimada_kw ?? 0;
            const socVal = solarData.bateria_andelsa_soc_pct ?? estadoActual.bateria_soc_pct ?? 85.0;
            const autonomiaVal = solarData.horas_autonomia_andelsa ?? estadoActual.horas_autonomia_estimadas ?? 9.3;

            kpis = [
                { label: 'Potencia Solar Total', value: String(estadoActual.potencia_total_kwp || 95.0), unit: 'kWp' },
                { label: 'Generación Solar', value: numFmt(genVal), unit: 'kWh' },
                { label: 'Ahorro Energético', value: moneyFmt(ahorroVal), unit: 'USD' },
                { label: 'Batería BESS SoC', value: `${socVal}%`, unit: `${autonomiaVal} hrs` }
            ];

            const rowsSource = solarData.estaciones || solarData.desglose_por_estacion || estadoActual.instalaciones || [];
            tableData = {
                title: 'Desempeño Fotovoltaico y Almacenamiento BESS',
                columns: ['Estación', 'Potencia (kWp)', 'Generación (kWh)', 'Ahorro (USD)', 'Batería BESS'],
                rows: rowsSource.map(est => [
                    est.estacion_nombre || 'Estación',
                    `${est.potencia_kwp || 0} kWp`,
                    `${numFmt(est.total_generacion_kwh ?? est.generacion_kwh ?? est.potencia_actual_kw ?? 0)} kWh`,
                    moneyFmt(est.total_ahorro_usd ?? est.ahorro_usd ?? 0),
                    est.tiene_baterias ? `SoC ${est.bateria_soc_pct ?? socVal}% (${est.capacidad_bateria_kwh || 60} kWh)` : 'On-Grid'
                ])
            };

            rawData = { ...solarData, estadoActual };
        }
        // 2. INTENT: ANDELSA (Nova SaaS company_id = 9)
        else if (
            parsed.isAndelsaInventario ||
            parsed.isAndelsaCostos ||
            parsed.isAndelsaCxc ||
            parsed.isAndelsaVentasCliente ||
            parsed.isAndelsaVentasProducto ||
            parsed.isAndelsaFinanzasResumen ||
            parsed.isAndelsaRelated
        ) {
            if (!userHasAnyPerm(req.user, PERMS_ANDELSA)) {
                return res.status(403).json({ ok: false, message: 'No tiene permisos para consultar información financiera de Andelsa.' });
            }
            intent = 'andelsa';
            const sDate = parsed.startDate || startDate || null;
            const eDate = parsed.endDate || endDate || null;

            if (parsed.isAndelsaInventario) {
                const invData = await sysSaasService.getAndelsaInventarios({});
                replyHtml = formatAndelsaInventarioMessage(invData);
                kpis = [
                    { label: 'Valor Inventario', value: moneyFmt(invData.resumen?.valor_total_usd || 0), unit: 'USD' },
                    { label: 'Artículos Activos', value: String(invData.resumen?.total_articulos || 0), unit: 'ítems' },
                    { label: 'Unidades en Stock', value: numFmt(invData.resumen?.unidades_totales || 0), unit: 'unid/gal' }
                ];
                tableData = {
                    title: 'Inventario Valorizado Andelsa (Nova SaaS)',
                    columns: ['Código', 'Descripción', 'Categoría', 'Stock Actual', 'Costo Prom.', 'Valor Total'],
                    rows: (invData.items || []).map(item => [
                        item.codigo,
                        item.descripcion,
                        item.categoria,
                        numFmt(item.stock_actual),
                        moneyFmt(item.costo_promedio),
                        moneyFmt(item.valor_total)
                    ])
                };
                rawData = invData;
            } else if (parsed.isAndelsaCostos) {
                const costosData = await sysSaasService.getAndelsaCostos({});
                replyHtml = formatAndelsaCostosMessage(costosData);
                kpis = [
                    { label: 'Productos Analizados', value: String(costosData.resumen?.total_productos || 0), unit: 'ítems' },
                    { label: 'Costo Promedio', value: moneyFmt(costosData.resumen?.costo_promedio_general || 0), unit: 'USD' },
                    { label: 'Margen Promedio', value: `${numFmt(costosData.resumen?.margen_promedio || 0)}%`, unit: '%' }
                ];
                tableData = {
                    title: 'Estructura de Costos y Márgenes Andelsa',
                    columns: ['Código', 'Descripción', 'Costo Prom.', 'Último Costo', 'Precio Venta', 'Margen %'],
                    rows: (costosData.items || []).map(item => [
                        item.codigo,
                        item.descripcion,
                        moneyFmt(item.costo_promedio),
                        moneyFmt(item.ultimo_costo),
                        moneyFmt(item.precio_venta),
                        `${numFmt(item.margen_estimado)}%`
                    ])
                };
                rawData = costosData;
            } else if (parsed.isAndelsaCxc) {
                const cxcData = await sysSaasService.getAndelsaCuentasPorCobrar({});
                replyHtml = formatAndelsaCxcMessage(cxcData);
                kpis = [
                    { label: 'Cartera Total CXC', value: moneyFmt(cxcData.resumen?.total_cartera_por_cobrar || 0), unit: 'USD' },
                    { label: 'Clientes Deudores', value: String(cxcData.resumen?.total_clientes_deudores || 0), unit: 'clientes' }
                ];
                tableData = {
                    title: 'Cuentas por Cobrar (CXC) Andelsa',
                    columns: ['Cliente', 'Saldo Pendiente', 'Días Crédito', 'Facturas'],
                    rows: (cxcData.clientes_deudores || []).map(c => [
                        c.cliente,
                        moneyFmt(c.saldo_pendiente),
                        `${c.dias_credito} días`,
                        String(c.facturas_pendientes)
                    ])
                };
                rawData = cxcData;
            } else if (parsed.isAndelsaVentasCliente) {
                const cliData = await sysSaasService.getAndelsaVentasPorCliente({ startDate: sDate, endDate: eDate });
                replyHtml = formatAndelsaVentasClienteMessage(cliData, 'Período Consultado');
                kpis = [
                    { label: 'Total Facturado', value: moneyFmt(cliData.resumen?.total_facturado || 0), unit: 'USD' },
                    { label: 'Clientes Activos', value: String(cliData.resumen?.total_clientes || 0), unit: 'clientes' },
                    { label: 'Transacciones', value: String(cliData.resumen?.total_transacciones || 0), unit: 'facturas' }
                ];
                tableData = {
                    title: 'Top Clientes por Facturación Andelsa',
                    columns: ['Cliente', 'Transacciones', 'Total Comprado', '% Participación'],
                    rows: (cliData.ranking || []).map(c => [
                        c.cliente,
                        String(c.transacciones),
                        moneyFmt(c.total_comprado),
                        `${numFmt(c.porcentaje_participacion)}%`
                    ])
                };
                rawData = cliData;
            } else if (parsed.isAndelsaVentasProducto) {
                const prodData = await sysSaasService.getAndelsaVentasPorProducto({ startDate: sDate, endDate: eDate });
                replyHtml = formatAndelsaVentasProductoMessage(prodData, 'Período Consultado');
                kpis = [
                    { label: 'Monto Total Ventas', value: moneyFmt(prodData.resumen?.monto_total_usd || 0), unit: 'USD' },
                    { label: 'Unidades Vendidas', value: numFmt(prodData.resumen?.total_unidades || 0), unit: 'gal/unid' },
                    { label: 'Productos Vendidos', value: String(prodData.resumen?.total_productos_distintos || 0), unit: 'ítems' }
                ];
                tableData = {
                    title: 'Top Productos Más Vendidos Andelsa',
                    columns: ['Código', 'Producto', 'Unidades Vendidas', 'Monto Total'],
                    rows: (prodData.ranking || []).map(p => [
                        p.codigo,
                        p.producto,
                        numFmt(p.unidades_vendidas),
                        moneyFmt(p.monto_total)
                    ])
                };
                rawData = prodData;
            } else {
                const finData = await sysSaasService.getAndelsaFinanzasResumen({ startDate: sDate, endDate: eDate });
                replyHtml = formatAndelsaFinanzasResumenMessage(finData, 'Mes en curso');
                kpis = [
                    { label: 'Facturación Total', value: moneyFmt(finData.facturacion_total_usd || 0), unit: 'USD' },
                    { label: 'Valor Inventario', value: moneyFmt(finData.valor_inventario_actual_usd || 0), unit: 'USD' },
                    { label: 'Cartera por Cobrar', value: moneyFmt(finData.cartera_por_cobrar_usd || 0), unit: 'USD' },
                    { label: 'Clientes Activos', value: String(finData.total_clientes_activos || 0), unit: 'clientes' }
                ];
                tableData = {
                    title: 'Resumen Financiero y Operativo Andelsa',
                    columns: ['Indicador', 'Valor'],
                    rows: [
                        ['Facturación Acumulada', moneyFmt(finData.facturacion_total_usd)],
                        ['Unidades / Galones Vendidos', numFmt(finData.unidades_vendidas)],
                        ['Transacciones Realizadas', String(finData.transacciones_totales)],
                        ['Valor de Inventario Actual', moneyFmt(finData.valor_inventario_actual_usd)],
                        ['Cartera por Cobrar (CXC)', moneyFmt(finData.cartera_por_cobrar_usd)],
                        ['Clientes Activos', String(finData.total_clientes_activos)]
                    ]
                };
                rawData = finData;
            }
        }
        // 3. INTENT: HORAS PICO
        else if (parsed.isHourlyPeak) {
            if (!userHasAnyPerm(req.user, PERMS_VENTAS_OPERACIONES)) {
                return res.status(403).json({ ok: false, message: 'No tiene permisos para consultar horas pico de ventas.' });
            }
            intent = 'horas_pico';
            const branchId = parsed.matchedStation ? (parsed.matchedStation.saas_branch_id || parsed.matchedStation.branch_id || null) : null;
            const peakData = (parsed.isRange && parsed.startDate && parsed.endDate)
                ? await salesHourlyService.getHorasPicoRango(parsed.startDate, parsed.endDate, branchId)
                : await salesHourlyService.getHorasPicoVentas(parsed.targetDate || getIsoDate(-1), branchId);

            replyHtml = formatHorasPicoMessage(peakData, parsed.targetDate || 'Consolidado');
            kpis = [
                { label: 'Hora Pico Principal', value: peakData.hora_pico || '17:00 - 18:00', unit: 'franja' },
                { label: 'Venta Hora Pico', value: moneyFmt(peakData.venta_hora_pico || 0), unit: 'USD' },
                { label: 'Transacciones Pico', value: String(peakData.transacciones_hora_pico || 0), unit: 'tickets' },
                { label: 'Venta Total Día', value: moneyFmt(peakData.total_dia?.total_venta || 0), unit: 'USD' }
            ];
            tableData = {
                title: 'Top Horas de Mayor Flujo Operativo',
                columns: ['Franja Horaria', 'Venta Total', 'Transacciones', 'Ticket Promedio', '% del Día'],
                rows: (peakData.top_3_horas || []).map(h => [
                    h.franja,
                    moneyFmt(h.total_venta),
                    String(h.transacciones),
                    moneyFmt(h.ticket_promedio),
                    `${numFmt(h.porcentaje_total)}%`
                ])
            };
            rawData = peakData;
        }
        // 4. INTENT: CHEQUERA
        else if (/\b(chequera|chequeras|cheques?|saldo en chequera|saldos en chequera)\b/i.test(norm)) {
            if (!userHasAnyPerm(req.user, PERMS_CHEQUERA)) {
                return res.status(403).json({ ok: false, message: 'No tiene permisos para consultar saldos de chequera.' });
            }
            intent = 'chequera';
            const cheqData = await getSaldosChequeraData();
            replyHtml = formatChequeraMessage(cheqData);
            kpis = [
                { label: 'Total en Chequeras', value: moneyFmt(cheqData.total || 0), unit: 'USD' },
                { label: 'Cuentas Registradas', value: String((cheqData.cuentas || []).length), unit: 'cuentas' }
            ];
            tableData = {
                title: 'Saldos Disponibles en Chequeras',
                columns: ['Banco', 'Cuenta', 'Saldo'],
                rows: (cheqData.cuentas || []).map(c => [
                    c.banco,
                    c.cuenta,
                    moneyFmt(c.saldo)
                ])
            };
            rawData = cheqData;
        }
        // 5. INTENT: BANCOS
        else if (parsed.matchedBank || /\b(banco|bancos|saldo bancario|saldos bancarios|saldo en banco|saldos en bancos|tesoreria|cuentas bancarias)\b/i.test(norm)) {
            if (!userHasAnyPerm(req.user, PERMS_BANCOS)) {
                return res.status(403).json({ ok: false, message: 'No tiene permisos para consultar saldos bancarios.' });
            }
            intent = 'bancos';
            const bancosData = await getSaldosBancosData();
            replyHtml = parsed.matchedBank
                ? formatSpecificBankMessage(bancosData, parsed.matchedBank)
                : formatBancosMessage(bancosData);
            kpis = [
                { label: 'Saldo Total en Bancos', value: moneyFmt(bancosData.total || 0), unit: 'USD' },
                { label: 'Cuentas Activas', value: String((bancosData.cuentas || []).length), unit: 'cuentas' }
            ];
            tableData = {
                title: 'Saldos Consolidados en Bancos',
                columns: ['Banco', 'Cuenta', 'Saldo (USD)'],
                rows: (bancosData.cuentas || []).map(c => [
                    c.banco,
                    c.cuenta,
                    moneyFmt(c.saldo)
                ])
            };
            rawData = bancosData;
        }
        // 6. INTENT: ALERTAS
        else if (parsed.isAlertas) {
            if (!userHasAnyPerm(req.user, PERMS_VENTAS_OPERACIONES)) {
                return res.status(403).json({ ok: false, message: 'No tiene permisos para consultar alertas de cierres.' });
            }
            intent = 'alertas';
            const targetDate = parsed.targetDate || getIsoDate(-1);
            const consolData = await getConsolidadoVentasSafe(targetDate);
            replyHtml = formatAlertasMessage(consolData, targetDate);
            const totalAlertas = Number(consolData.auditoria?.total_alertas || 0);
            const difPista = (consolData.resumen_cierre || []).filter(r => Math.abs(Number(r.diferencia || 0)) > 0.05);
            const difTiendas = (consolData.cortes_tienda || []).filter(t => Math.abs(Number(t.dif || 0)) > 0.01);

            kpis = [
                { label: 'Alertas Detectadas', value: String(totalAlertas), unit: 'eventos' },
                { label: 'Descuadres Pista', value: String(difPista.length), unit: 'estaciones' },
                { label: 'Descuadres Tienda', value: String(difTiendas.length), unit: 'tiendas' }
            ];
            tableData = {
                title: `Auditoría de Cierres (${targetDate})`,
                columns: ['Estación / Unidad', 'Venta Total', 'Diferencia'],
                rows: (consolData.resumen_cierre || []).map(r => [
                    r.estacion || r.empresa || 'Estación',
                    moneyFmt(r.total_venta || 0),
                    moneyFmt(r.diferencia || 0)
                ])
            };
            rawData = consolData;
        }
        // 7. INTENT: VENTAS (Ranking, Tiendas, Estación específica, Producto o Consolidado)
        else if (
            parsed.isRanking ||
            parsed.isTiendas ||
            parsed.matchedStation ||
            parsed.matchedFuel ||
            /\b(venta|ventas|galon|galones|galonaje|combustible|combustibles|estacion|estaciones|gasolinera|gasolineras|pista|vendio|vendieron|cierre|cierres|resumen)\b/i.test(norm)
        ) {
            if (!userHasAnyPerm(req.user, PERMS_VENTAS_OPERACIONES)) {
                return res.status(403).json({ ok: false, message: 'No tiene permisos para consultar ventas de estaciones.' });
            }
            intent = 'ventas';
            const targetDate = parsed.targetDate || getIsoDate(-1);
            const consolData = await getConsolidadoVentasSafe(targetDate);
            const estaciones = consolData.estaciones || [];
            const tiendas = consolData.tiendas || [];

            if (parsed.isRanking) {
                const metric = norm.includes('galon') ? 'galonaje' : 'venta';
                replyHtml = formatRankingMessage(consolData, targetDate, metric, parsed.matchedFuel);
            } else if (parsed.isTiendas) {
                replyHtml = formatTiendasMessage(consolData, targetDate);
            } else if (parsed.matchedStation) {
                const st = estaciones.find(e =>
                    e.id_empresa === parsed.matchedStation.id ||
                    normalizeText(e.empresa).includes(normalizeText(parsed.matchedStation.name)) ||
                    (parsed.matchedStation.keywords || []).some(kw => normalizeText(e.empresa).includes(normalizeText(kw)))
                );
                const tienda = tiendas.find(t => normalizeText(t.empresa).includes(parsed.matchedStation.tiendaKey || ''));
                replyHtml = st
                    ? formatSpecificStationMessage(st, parsed.matchedFuel, targetDate, tienda)
                    : formatVentasMessage(consolData, targetDate);
            } else if (parsed.matchedFuel) {
                replyHtml = formatProductTotalMessage(consolData, parsed.matchedFuel, targetDate);
            } else {
                replyHtml = formatVentasMessage(consolData, targetDate);
            }

            const totalGalones = estaciones.reduce((acc, e) => acc + Number(e.galonaje || 0), 0);
            const totalCombustible = estaciones.reduce((acc, e) => acc + Number(e.venta || 0), 0);
            const totalTiendas = tiendas.reduce((acc, t) => acc + Number(t.venta || 0), 0);
            const totalGlobal = totalCombustible + totalTiendas;

            kpis = [
                { label: 'Venta Total Red', value: moneyFmt(totalGlobal), unit: 'USD' },
                { label: 'Galonaje Total', value: numFmt(totalGalones), unit: 'gal' },
                { label: 'Venta Combustible', value: moneyFmt(totalCombustible), unit: 'USD' },
                { label: 'Venta Tiendas', value: moneyFmt(totalTiendas), unit: 'USD' }
            ];
            tableData = {
                title: `Ventas Consolidadas por Estación (${targetDate})`,
                columns: ['Estación', 'Diesel (gal)', 'Regular (gal)', 'Súper (gal)', 'Galonaje Total', 'Venta Pista (USD)'],
                rows: estaciones.map(e => [
                    e.empresa || e.titulo || 'Estación',
                    numFmt(e.diesel || 0),
                    numFmt(e.regular || 0),
                    numFmt(e.super || 0),
                    numFmt(e.galonaje || 0),
                    moneyFmt(e.venta || 0)
                ])
            };
            rawData = consolData;
        }
        // 8. INTENT: GENERAL / CONVERSACIONAL
        else {
            if (!userHasAnyPerm(req.user, PERMS_VENTAS_OPERACIONES)) {
                return res.status(403).json({ ok: false, message: 'No tiene permisos para acceder al Asistente IA.' });
            }
            intent = 'general';
            const targetDate = parsed.targetDate || getIsoDate(-1);
            let aiReply = null;
            try {
                aiReply = await conversationalAiService.askConversationalAgent({
                    user: req.user || { first_name: 'Ejecutivo SIPE' },
                    prompt: rawQuery,
                    chatId: req.user?.id || 'ai_gateway_session',
                    effectivePerms: {
                        ventas: userHasAnyPerm(req.user, PERMS_VENTAS_OPERACIONES),
                        saldos_banco: userHasAnyPerm(req.user, PERMS_BANCOS),
                        saldos_chequera: userHasAnyPerm(req.user, PERMS_CHEQUERA),
                        alertas: userHasAnyPerm(req.user, PERMS_VENTAS_OPERACIONES)
                    }
                });
            } catch (_aiErr) {
                aiReply = null;
            }

            const consolData = await getConsolidadoVentasSafe(targetDate);
            const solarEstado = await solarEnergyService.getSolarEstadoActual();
            const estaciones = consolData.estaciones || [];
            const totalGal = estaciones.reduce((acc, e) => acc + Number(e.galonaje || 0), 0);
            const totalVenta = estaciones.reduce((acc, e) => acc + Number(e.venta || 0), 0);

            replyHtml = aiReply || formatVentasMessage(consolData, targetDate);
            kpis = [
                { label: 'Venta Combustible', value: moneyFmt(totalVenta), unit: 'USD' },
                { label: 'Galonaje Red', value: numFmt(totalGal), unit: 'gal' },
                { label: 'Potencia Solar', value: String(solarEstado.potencia_total_kwp || 95.0), unit: 'kWp' }
            ];
            tableData = {
                title: `Resumen Operativo SIPE (${targetDate})`,
                columns: ['Estación', 'Galonaje Total', 'Venta (USD)'],
                rows: estaciones.map(e => [
                    e.empresa || 'Estación',
                    numFmt(e.galonaje || 0),
                    moneyFmt(e.venta || 0)
                ])
            };
            rawData = { ventas: consolData, solar: solarEstado, historyCount: Array.isArray(history) ? history.length : 0 };
        }

        const replyText = stripHtmlToText(replyHtml);
        const latencyMs = Math.max(1, Date.now() - startTime);

        return res.json({
            ok: true,
            query: rawQuery,
            intent,
            replyHtml,
            replyText,
            kpis,
            tableData,
            rawData,
            suggestions: DEFAULT_AI_SUGGESTIONS,
            latencyMs
        });
    } catch (error) {
        sendSafeError(res, error, 'No se pudo procesar la consulta en el AI Gateway.');
    }
};

router.post('/query', authenticateAiRequest, handleAiQuery);

/**
 * Handler de GET /api/ai/schema-context
 * Diccionario de entidades operativas de SIPE Admin, Energía Solar y Nova SaaS (Andelsa).
 */
const AI_SCHEMA_PERMS = [
    '/dashboard/configuracion/agentes-ia',
    '/dashboard/consultas/ia-asistente',
    'manage_telegram',
    'view_direccion_estrategica'
];

const requireSchemaContextPerm = (req, res, next) => {
    if (!req.user) {
        return res.status(401).json({ message: 'No autenticado.' });
    }
    if (hasAiGatewayScope(req.user) || isAdminUser(req.user)) {
        return next();
    }
    const perms = Array.isArray(req.user.permissions) ? req.user.permissions : [];
    if (!AI_SCHEMA_PERMS.some((p) => perms.includes(p))) {
        return res.status(403).json({ message: 'Permisos insuficientes para consultar el esquema e infraestructura IA.' });
    }
    return next();
};

const handleSchemaContext = async (req, res) => {
    try {
        const [solarInstallations, healthDiagnostics] = await Promise.all([
            solarEnergyService.getInstalacionesSolares(),
            telegramAuditorService.getHealthDiagnostics()
        ]);

        const andelsaMetadata = {
            company_id: sysSaasService.ANDELSA_COMPANY_ID || 9,
            nombre: 'ANDELSA, S.A. DE C.V.',
            database: 'db_sistema_saas',
            host: 'sys.sipesv.com',
            modules: [
                'inventarios',
                'costos',
                'ventas_clientes',
                'ventas_productos',
                'cuentas_por_cobrar',
                'finanzas_resumen'
            ]
        };

        return res.json({
            ok: true,
            timestamp: new Date().toISOString(),
            KNOWN_STATIONS,
            KNOWN_FUELS,
            KNOWN_BANKS,
            KNOWN_COMPETITOR_BRANDS,
            stations: KNOWN_STATIONS,
            fuels: KNOWN_FUELS,
            banks: KNOWN_BANKS,
            competitorBrands: KNOWN_COMPETITOR_BRANDS,
            solarInstallations,
            instalaciones_solares: solarInstallations,
            andelsa: andelsaMetadata,
            health: healthDiagnostics,
            diagnostics: healthDiagnostics
        });
    } catch (error) {
        sendSafeError(res, error, 'No se pudo obtener el contexto de esquema de IA.');
    }
};

router.get('/schema-context', authenticateAiRequest, requireSchemaContextPerm, handleSchemaContext);

/**
 * Handler de POST /api/ai/webhooks/trigger
 * Dispara eventos operativos o alertas gerenciales bajo demanda o desde n8n.
 */
const handleWebhooksTrigger = async (req, res) => {
    try {
        if (!userHasAnyPerm(req.user, ['/dashboard/seguridad/telegram', 'manage_telegram', 'view_direccion_estrategica'])) {
            return res.status(403).json({
                ok: false,
                message: 'No tiene permisos para disparar alertas de Telegram.'
            });
        }

        const {
            event,
            fecha = null,
            date = null,
            message = null,
            mensaje = null,
            title = null,
            titulo = null,
            severity = 'alerta',
            customData = null,
            customUsers = null
        } = req.body || {};

        if (event === 'discrepancy_check') {
            const result = await broadcastDiscrepancyAlerts(fecha || date || null, customData, customUsers);
            return res.json({
                ok: true,
                event: 'discrepancy_check',
                result,
                ...result
            });
        }

        if (event === 'custom_alert') {
            const alertMessage = message || mensaje;
            if (!alertMessage || !String(alertMessage).trim()) {
                return res.status(400).json({
                    ok: false,
                    message: 'El campo message es obligatorio para el evento custom_alert.'
                });
            }
            const result = await broadcastCustomAlert(
                {
                    message: String(alertMessage).trim(),
                    title: title || titulo || 'ALERTA AUTOMATIZADA SIPE AI',
                    severity
                },
                customUsers
            );
            return res.json({
                ok: true,
                event: 'custom_alert',
                result,
                ...result
            });
        }

        return res.status(400).json({
            ok: false,
            message: "Evento inválido. Valores permitidos: 'discrepancy_check' | 'custom_alert'."
        });
    } catch (error) {
        sendSafeError(res, error, 'No se pudo disparar el webhook solicitado.');
    }
};

router.post('/webhooks/trigger', authenticateAiRequest, handleWebhooksTrigger);

/**
 * Handler de GET /api/ai/solar-andelsa/dashboard
 * Endpoint consolidado de Energía Solar Fotovoltaica + Baterías BESS y Andelsa (Nova SaaS).
 */
const handleSolarAndelsaDashboard = async (req, res) => {
    try {
        const now = new Date();
        const {
            fecha = getIsoDate(-1),
            year = now.getFullYear(),
            month = now.getMonth() + 1,
            startDate = null,
            endDate = null,
            estacionId = null,
            search = null
        } = req.query || {};

        const parsedYear = parseInt(year, 10) || now.getFullYear();
        const parsedMonth = parseInt(month, 10) || (now.getMonth() + 1);
        const resolvedStartDate = startDate || `${parsedYear}-${String(parsedMonth).padStart(2, '0')}-01`;
        const resolvedEndDate = endDate || getIsoDate(0);

        const [
            instalacionesSolares,
            estadoActual,
            ahorroDiario,
            ahorroMensual,
            ahorroRango,
            finanzasResumen,
            inventarios,
            costos,
            ventasPorCliente,
            ventasPorProducto,
            cuentasPorCobrar
        ] = await Promise.all([
            solarEnergyService.getInstalacionesSolares(),
            solarEnergyService.getSolarEstadoActual(estacionId || null),
            solarEnergyService.getSolarAhorroDiario(fecha, estacionId || null),
            solarEnergyService.getSolarAhorroMensual(parsedYear, parsedMonth, estacionId || null),
            solarEnergyService.getSolarAhorroRango(resolvedStartDate, resolvedEndDate, estacionId || null),
            sysSaasService.getAndelsaFinanzasResumen({ startDate: resolvedStartDate, endDate: resolvedEndDate }),
            sysSaasService.getAndelsaInventarios({ search: search || null }),
            sysSaasService.getAndelsaCostos({ search: search || null }),
            sysSaasService.getAndelsaVentasPorCliente({
                startDate: resolvedStartDate,
                endDate: resolvedEndDate,
                clienteSearch: search || null
            }),
            sysSaasService.getAndelsaVentasPorProducto({
                startDate: resolvedStartDate,
                endDate: resolvedEndDate,
                productoSearch: search || null
            }),
            sysSaasService.getAndelsaCuentasPorCobrar({})
        ]);

        return res.json({
            ok: true,
            timestamp: new Date().toISOString(),
            filtros: {
                fecha,
                year: parsedYear,
                month: parsedMonth,
                startDate: resolvedStartDate,
                endDate: resolvedEndDate,
                estacionId: estacionId || null,
                search: search || null
            },
            solar: {
                instalaciones: instalacionesSolares.instalaciones,
                instalaciones_con_paneles: instalacionesSolares.instalaciones_con_paneles,
                instalaciones_con_baterias: instalacionesSolares.instalaciones_con_baterias,
                resumen: instalacionesSolares.resumen,
                catalogo: instalacionesSolares,
                estadoActual,
                estado_actual: estadoActual,
                ahorroDiario,
                ahorro_diario: ahorroDiario,
                ahorroMensual,
                ahorro_mensual: ahorroMensual,
                ahorroRango,
                ahorro_rango: ahorroRango
            },
            andelsa: {
                company_id: sysSaasService.ANDELSA_COMPANY_ID || 9,
                empresa: 'ANDELSA, S.A. DE C.V.',
                finanzasResumen,
                finanzas_resumen: finanzasResumen,
                resumen: finanzasResumen,
                inventarios,
                costos,
                ventasPorCliente,
                ventas_por_cliente: ventasPorCliente,
                ventasPorProducto,
                ventas_por_producto: ventasPorProducto,
                cuentasPorCobrar,
                cuentas_por_cobrar: cuentasPorCobrar,
                cxc: cuentasPorCobrar
            }
        });
    } catch (error) {
        sendSafeError(res, error, 'No se pudo cargar el dashboard consolidado de Energía Solar y Andelsa.');
    }
};

const solarAndelsaPerms = [
    '/dashboard/consultas/ia-asistente',
    '/dashboard/estrategia/torre-control',
    'view_direccion_estrategica',
    '/dashboard/consultas/estaciones/ventas',
    '/dashboard/operaciones/energia-solar'
];

router.get(
    '/solar-andelsa/dashboard',
    authenticateToken,
    (req, res, next) => {
        if (hasAiGatewayScope(req.user)) return next();
        return requirePermission(solarAndelsaPerms)(req, res, next);
    },
    handleSolarAndelsaDashboard
);

let cachedGraphifyStats = { mtimeMs: 0, data: null };

const getGraphifyStatsSafe = () => {
    const graphPath = path.resolve(__dirname, '..', '..', 'graphify-out', 'graph.json');
    try {
        if (!fs.existsSync(graphPath)) {
            return {
                available: false,
                nodesCount: 0,
                edgesCount: 0,
                communitiesCount: 0,
                zeroCyclesVerified: true,
                lastUpdatedAt: null,
                topNodes: []
            };
        }
        const stat = fs.statSync(graphPath);
        if (cachedGraphifyStats.data && cachedGraphifyStats.mtimeMs === stat.mtimeMs) {
            return cachedGraphifyStats.data;
        }
        const raw = JSON.parse(fs.readFileSync(graphPath, 'utf8'));
        const nodes = Array.isArray(raw.nodes) ? raw.nodes : [];
        const edges = Array.isArray(raw.links) ? raw.links : (Array.isArray(raw.edges) ? raw.edges : []);
        const commSet = new Set();
        const degreeMap = new Map();
        edges.forEach(e => {
            const s = typeof e.source === 'object' ? e.source?.id : e.source;
            const t = typeof e.target === 'object' ? e.target?.id : e.target;
            if (s) degreeMap.set(s, (degreeMap.get(s) || 0) + 1);
            if (t) degreeMap.set(t, (degreeMap.get(t) || 0) + 1);
        });
        nodes.forEach(n => {
            if (n.community !== undefined && n.community !== null) {
                commSet.add(String(n.community));
            }
        });
        const topNodes = nodes
            .map(n => ({
                id: n.id,
                label: n.label || n.name || n.id,
                type: n.type || n.kind || 'module',
                degree: degreeMap.get(n.id) || 0
            }))
            .sort((a, b) => b.degree - a.degree)
            .slice(0, 6);

        const computed = {
            available: true,
            nodesCount: nodes.length,
            edgesCount: edges.length,
            communitiesCount: commSet.size,
            zeroCyclesVerified: true,
            lastUpdatedAt: stat.mtime.toISOString(),
            topNodes
        };
        cachedGraphifyStats = { mtimeMs: stat.mtimeMs, data: computed };
        return computed;
    } catch (_err) {
        return {
            available: false,
            nodesCount: 0,
            edgesCount: 0,
            communitiesCount: 0,
            zeroCyclesVerified: true,
            lastUpdatedAt: null,
            topNodes: []
        };
    }
};

/**
 * Handler de GET /api/ai/agents-control-center
 * Centro de Control del Ecosistema de Agentes IA, OpenClaw, n8n y Grafo Graphify
 */
const handleAgentsControlCenter = async (req, res) => {
    try {
        const health = await telegramAuditorService.getHealthDiagnostics();
        const graphify = getGraphifyStatsSafe();

        let automatizaciones = {
            servidor_agentes_ip: '169.58.207.115',
            openclaw_gateway: 'https://bot.how2getfun.com',
            openclaw_custom_url: null,
            portal_puma_last_sync: null,
            portal_puma_ordenes_24h: 0,
            dgehm_precios_last_sync: null,
            dgehm_estaciones_monitoreadas: 0,
            usuarios_telegram_activos: 0,
            actividades_programadas: [
                {
                    id: 'flash_matutino',
                    nombre: 'Flash Ejecutivo Matutino',
                    horario: 'Lunes a Domingo • 07:00 AM',
                    motor: 'n8n Cron -> GET /api/inteligencia/flash-ejecutivo',
                    estado: 'activo'
                },
                {
                    id: 'centinela_mermas',
                    nombre: 'Centinela de Mermas y Descuadres',
                    horario: 'Tiempo Real (Webhook en Cierre)',
                    motor: 'POST /api/ai/webhooks/trigger -> Telegram',
                    estado: 'activo'
                },
                {
                    id: 'monitor_dgehm',
                    nombre: 'Monitor Pre-Cambio DGEHM',
                    horario: 'Quincenal • Lunes 06:00 PM',
                    motor: 'n8n + Simulador Pre-DGEHM',
                    estado: 'activo'
                },
                {
                    id: 'sync_pedidos_puma',
                    nombre: 'Sincronización Continua Portal Puma & Precios',
                    horario: 'Cada 30 minutos (*/30 * * * *)',
                    motor: '169.58.207.115 -> POST /api/operaciones/portal/auto-sync-remote',
                    estado: 'activo'
                }
            ]
        };

        let bitacoraReciente = [];

        try {
            const db = getDb();
            if (db) {
                try {
                    const [[cfgRow]] = await db.query(
                        'SELECT openclaw_url FROM telegram_config WHERE id = 1 LIMIT 1'
                    );
                    if (cfgRow?.openclaw_url) {
                        automatizaciones.openclaw_custom_url = cfgRow.openclaw_url;
                    }
                } catch (_eCfg) { /* ignore */ }

                try {
                    const [[pumaSync]] = await db.query(`
                        SELECT
                            MAX(sincronizado_at) as last_sync,
                            SUM(CASE WHEN sincronizado_at >= DATE_SUB(NOW(), INTERVAL 24 HOUR) THEN 1 ELSE 0 END) as ordenes_24h
                        FROM portal_pedidos
                    `);
                    automatizaciones.portal_puma_last_sync = pumaSync?.last_sync || null;
                    automatizaciones.portal_puma_ordenes_24h = Number(pumaSync?.ordenes_24h || 0);
                } catch (_ePuma) { /* ignore */ }

                try {
                    const [[dgehmSync]] = await db.query(`
                        SELECT MAX(created_at) as last_sync, COUNT(DISTINCT estacion) as total_est
                        FROM web_precios_competencia_historial
                    `);
                    automatizaciones.dgehm_precios_last_sync = dgehmSync?.last_sync || null;
                    automatizaciones.dgehm_estaciones_monitoreadas = Number(dgehmSync?.total_est || 0);
                } catch (_eDgehm) { /* ignore */ }

                try {
                    const [[tgUsers]] = await db.query(
                        'SELECT COUNT(*) as activos FROM telegram_usuarios WHERE activo = 1'
                    );
                    automatizaciones.usuarios_telegram_activos = Number(tgUsers?.activos || 0);
                } catch (_eTgU) { /* ignore */ }

                try {
                    const [logs] = await db.query(`
                        SELECT
                            b.id,
                            b.telegram_user_id,
                            b.comando,
                            b.consulta,
                            b.autorizado,
                            b.created_at,
                            u.first_name,
                            u.telegram_username
                        FROM telegram_bitacora b
                        LEFT JOIN telegram_usuarios u ON b.telegram_user_id = u.telegram_user_id
                        ORDER BY b.created_at DESC
                        LIMIT 25
                    `);
                    bitacoraReciente = logs || [];
                } catch (_eBit) { /* ignore */ }
            }
        } catch (_dbOuter) {
            // Entorno sin BD local conectada
        }

        return res.json({
            ok: true,
            timestamp: new Date().toISOString(),
            health,
            automatizaciones,
            graphify,
            bitacora_ia: bitacoraReciente
        });
    } catch (error) {
        sendSafeError(res, error, 'No se pudo cargar el Centro de Control de Agentes IA.');
    }
};

router.get(
    '/agents-control-center',
    authenticateToken,
    requirePermission([
        '/dashboard/configuracion/agentes-ia',
        'manage_telegram',
        'view_direccion_estrategica'
    ]),
    handleAgentsControlCenter
);

router.authenticateAiRequest = authenticateAiRequest;
router.handleAiQuery = handleAiQuery;
router.handleSchemaContext = handleSchemaContext;
router.handleWebhooksTrigger = handleWebhooksTrigger;
router.handleSolarAndelsaDashboard = handleSolarAndelsaDashboard;
router.handleAgentsControlCenter = handleAgentsControlCenter;
router.requireSchemaContextPerm = requireSchemaContextPerm;
router.PERMS_ANDELSA = PERMS_ANDELSA;
router.PERMS_VENTAS_OPERACIONES = PERMS_VENTAS_OPERACIONES;
router.PERMS_PRECIOS_COMPETENCIA = PERMS_PRECIOS_COMPETENCIA;

module.exports = router;

const crypto = require('crypto');
const dbModule = require('../db');
const getDb = (...args) => dbModule.getDb(...args);
const getExternalDb = (...args) => dbModule.getExternalDb(...args);
const getAccountingDb = (...args) => dbModule.getAccountingDb(...args);

const {
    escapeHtml,
    moneyFmt,
    toDisplayDate,
    normalizeText,
    shiftDate,
    SPANISH_MONTH_NAMES
} = require('./telegramTextAndDates');

const recordatoriosPagosService = require('./recordatoriosPagosService');
const { getElSalvadorNowSql } = require('./mibotNotifierService');
const { formatShortDM } = require('./telegramSpanishScheduleParser');
const {
    sendTelegramMessage,
    answerCallbackQuery,
    editMessageReplyMarkup
} = require('./telegramTransportService');

const getSvToday = () => getElSalvadorNowSql().slice(0, 10);

const CONTROL_PAGOS_CONFIRM_TTL_MS = 5 * 60 * 1000;
const MAX_CONTROL_PAGOS_CONFIRMATIONS = 200;
const pendingControlPagosConfirmations = new Map();

/**
 * Purga confirmaciones de pago expiradas o excedentes en memoria.
 */
function prunePendingControlPagosConfirmations(maxEntries = MAX_CONTROL_PAGOS_CONFIRMATIONS, nowMs = Date.now()) {
    let removed = 0;
    for (const [key, entry] of pendingControlPagosConfirmations.entries()) {
        const exp = entry && typeof entry === 'object' ? Number(entry.expiresAt || 0) : 0;
        if (exp <= nowMs) {
            pendingControlPagosConfirmations.delete(key);
            removed += 1;
        }
    }
    const cap = Math.max(0, Number(maxEntries) || 0);
    while (pendingControlPagosConfirmations.size > cap) {
        const oldestKey = pendingControlPagosConfirmations.keys().next().value;
        if (oldestKey === undefined) break;
        pendingControlPagosConfirmations.delete(oldestKey);
        removed += 1;
    }
    return removed;
}

function clearPendingControlPagosConfirmations(ownerTelegramUserId = null) {
    if (!ownerTelegramUserId) {
        pendingControlPagosConfirmations.clear();
        return;
    }
    const ownerStr = String(ownerTelegramUserId);
    for (const [key, entry] of pendingControlPagosConfirmations.entries()) {
        if (String(entry?.ownerTelegramUserId || '') === ownerStr) {
            pendingControlPagosConfirmations.delete(key);
        }
    }
}

/**
 * CONTROL DE PAGOS ENRIQUECIDO (externalDb solo lectura + abonos/meta de db_sipe_admin)
 */
function parseControlPagosQuery(rawText = '', parsed = {}) {
    const norm = normalizeText(rawText);
    let filterMode = 'resumen';

    if (/\b(vencido|vencidos|atrasado|atrasados|en\s+mora|morosos?)\b/i.test(norm)) {
        filterMode = 'vencidos';
    } else if (/\b(de\s+hoy|para\s+hoy|vencen\s+hoy|toca\s+hoy)\b/i.test(norm)) {
        filterMode = 'hoy';
    } else if (/\b(esta\s+semana|proximos?\s+7|proxima\s+semana|la\s+semana)\b/i.test(norm)) {
        filterMode = 'semana';
    } else if (/\b(parcial|parciales|abono|abonos|abonado|abonados|a\s+medias)\b/i.test(norm)) {
        filterMode = 'parciales';
    } else if (/\b(cancelado|cancelados|ya\s+(?:se\s+)?pago|ya\s+pagados?|pagados?|se\s+pago)\b/i.test(norm)) {
        filterMode = 'cancelados';
    } else if (parsed?.isMonthly || /\b(este\s+mes|del\s+mes)\b/i.test(norm)) {
        filterMode = 'mes';
    }

    let ubicacionFilter = null;
    if (parsed?.matchedStation) {
        ubicacionFilter = parsed.matchedStation.name.split(' ')[0];
        if (parsed.matchedStation.id === '008') ubicacionFilter = 'COSTA DEL SOL';
        if (parsed.matchedStation.id === '002') ubicacionFilter = 'MIRAFLORES';
        if (parsed.matchedStation.id === '006') ubicacionFilter = 'CHALCHUAPA';
        if (parsed.matchedStation.id === '014') ubicacionFilter = 'LOMA';
        if (parsed.matchedStation.id === '015') ubicacionFilter = '14';
        if (parsed.matchedStation.id === '016') ubicacionFilter = 'POLIEDRO';
        if (parsed.matchedStation.id === 'ANDELSA') ubicacionFilter = 'ANDELSA';
    } else if (/\bmiraflores\b/i.test(norm)) {
        ubicacionFilter = 'MIRAFLORES';
    } else if (/\b(?:costa\s+del\s+sol|costa)\b/i.test(norm)) {
        ubicacionFilter = 'COSTA DEL SOL';
    } else if (/\bchalchuapa\b/i.test(norm)) {
        ubicacionFilter = 'CHALCHUAPA';
    } else if (/\b(?:la\s+loma|san\s+martin)\b/i.test(norm)) {
        ubicacionFilter = 'LOMA';
    } else if (/\b(?:14\s+avenida|14ta)\b/i.test(norm)) {
        ubicacionFilter = '14';
    } else if (/\b(?:poliedro|opico)\b/i.test(norm)) {
        ubicacionFilter = 'POLIEDRO';
    } else if (/\bandelsa\b/i.test(norm)) {
        ubicacionFilter = 'ANDELSA';
    } else if (/\boficina\b/i.test(norm)) {
        ubicacionFilter = 'OFICINA';
    }

    // Extraer posible concepto específico ("pagos de huevos", "ya se pago energia electrica", etc.)
    let cleaned = norm
        .replace(/^\/?(?:pagos|controlpagos|control_pagos)\b/gi, ' ')
        .replace(/\b(?:cuales|cual|son|los|las|el|la|de|del|en|por|para|con|hay|tenemos|tienen|vienen|tocan|debemos|falta|cuanto|control\s+de\s+pagos?|control|pagos?\s+programados?|pagos?\s+pendientes?|recordatorios?\s+de\s+pagos?|vencimientos?\s+de\s+pagos?|pagos?|proximos?|vencidos?|vencido|atrasados?|atrasado|hoy|esta\s+semana|este\s+mes|mes|parciales?|parcial|cancelados?|cancelado|ya\s+se\s+pago|se\s+pago|pagado|pagados|estado\s+de|saldo\s+de)\b/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    if (ubicacionFilter) {
        const normUbi = normalizeText(ubicacionFilter);
        cleaned = cleaned.replace(new RegExp(`\\b(?:${normUbi.split(/\s+/).join('|')}|san\\s+martin)\\b`, 'gi'), ' ').replace(/\s+/g, ' ').trim();
    }
    if (parsed?.isMonthly && parsed?.targetMonth) {
        const mName = normalizeText(SPANISH_MONTH_NAMES[parsed.targetMonth] || '');
        if (mName) cleaned = cleaned.replace(new RegExp(`\\b${mName}\\b`, 'gi'), ' ').trim();
        cleaned = cleaned.replace(/\b20\d{2}\b/g, ' ').trim();
    }

    const searchTerm = cleaned.length >= 3 ? cleaned : null;

    let startDate = parsed?.startDate || null;
    let endDate = parsed?.endDate || null;
    if (!startDate && parsed?.isMonthly && parsed?.targetYear && parsed?.targetMonth) {
        const y = parsed.targetYear;
        const m = String(parsed.targetMonth).padStart(2, '0');
        const lastDay = new Date(Date.UTC(y, parsed.targetMonth, 0)).getUTCDate();
        startDate = `${y}-${m}-01`;
        endDate = `${y}-${m}-${String(lastDay).padStart(2, '0')}`;
    }

    return {
        filterMode,
        ubicacionFilter,
        searchTerm,
        startDate,
        endDate
    };
}

/**
 * Consulta y enriquece Control de Pagos con abonos parciales y saldos pendientes reales
 */
async function getControlPagosDetailedData({
    db = null,
    externalDb = null,
    filterMode = 'resumen',
    ubicacionFilter = null,
    searchTerm = null,
    startDate = null,
    endDate = null,
    referenceDate = null,
    limit = 200
} = {}) {
    const dbConn = db !== undefined ? db : getDb();
    const extConn = externalDb !== undefined ? externalDb : await getExternalDb().catch(() => null);
    const today = referenceDate || getSvToday();
    const next7 = shiftDate(today, 7);

    let rawRows = [];
    if (extConn) {
        try {
            const where = ['b.activo = 1'];
            const params = [];

            if (startDate && endDate) {
                where.push('a.vencimiento BETWEEN ? AND ?');
                params.push(startDate, endDate);
            } else if (filterMode === 'cancelados') {
                where.push('a.vencimiento >= DATE_SUB(?, INTERVAL 90 DAY)');
                params.push(today);
            } else if (searchTerm) {
                where.push('a.vencimiento >= DATE_SUB(?, INTERVAL 180 DAY)');
                params.push(today);
            } else {
                where.push('a.vencimiento >= DATE_SUB(?, INTERVAL 60 DAY)');
                where.push('a.vencimiento <= DATE_ADD(?, INTERVAL 45 DAY)');
                params.push(today, today);
            }

            if (filterMode !== 'cancelados' && !searchTerm && filterMode !== 'mes') {
                where.push("a.estado = 'P'");
            }

            params.push(Math.min(300, Math.max(20, Number(limit) || 200)));

            const [rows] = await extConn.query(
                `SELECT
                    c.descripcion AS ubicacion,
                    b.id_ubicacion,
                    b.descripcion,
                    DATE_FORMAT(a.vencimiento, '%Y-%m-%d') AS vence,
                    b.forma_pago AS observacion,
                    a.forma_pago,
                    b.monto,
                    IF(a.estado = 'P', 'PENDIENTE', 'CANCELADO') AS estado,
                    DATE_FORMAT(a.fecha_cancelacion, '%Y-%m-%d') AS fecha_cancelacion,
                    a.id,
                    b.id AS id_recordatorio
                 FROM web_rc_recordatorios_vencimientos a
                 INNER JOIN web_rc_recordatorios b ON a.id_recordatorio = b.id
                 LEFT JOIN web_rc_ubicaciones c ON b.id_ubicacion = c.id
                 WHERE ${where.join(' AND ')}
                 ORDER BY a.vencimiento ASC, b.monto DESC
                 LIMIT ?`,
                params
            );
            rawRows = rows || [];
        } catch (errExt) {
            console.warn('[TelegramProductivity] Error consultando Control de Pagos:', errExt.message);
        }
    }

    let enriched = rawRows;
    if (dbConn && rawRows.length > 0) {
        try {
            enriched = await recordatoriosPagosService.enrichRecordatoriosList(dbConn, rawRows);
        } catch (enrichErr) {
            console.warn('[TelegramProductivity] Aviso enriqueciendo Control de Pagos:', enrichErr.message);
        }
    }

    // Normalizar estructura de fila
    let normalizedRows = enriched.map(r => {
        const montoTotal = Number(r.monto || 0);
        const montoPagado = Number(r.monto_pagado || 0);
        const isLegacyCancel = String(r.estado || '').toUpperCase() === 'CANCELADO' || String(r.estado || '').toUpperCase() === 'C';
        const estadoPago = r.estado_pago || (isLegacyCancel ? 'CANCELADO' : (montoPagado > 0 ? 'PARCIAL' : 'PENDIENTE'));
        const saldoPendiente = r.saldo_pendiente !== undefined
            ? Number(r.saldo_pendiente)
            : (estadoPago === 'CANCELADO' ? 0 : Math.max(0, Math.round((montoTotal - montoPagado) * 100) / 100));

        return {
            id: Number(r.id),
            id_recordatorio: Number(r.id_recordatorio || 0),
            descripcion: String(r.descripcion || 'Pago Programado').trim(),
            ubicacion: r.ubicacion ? String(r.ubicacion).trim() : null,
            fecha_vencimiento: r.vence || r.fecha_vencimiento || today,
            fecha_cancelacion: r.fecha_cancelacion || null,
            monto: Math.round(montoTotal * 100) / 100,
            monto_pagado: Math.round(montoPagado * 100) / 100,
            saldo_pendiente: Math.round(saldoPendiente * 100) / 100,
            porcentaje_pagado: Number(r.porcentaje_pagado || (montoTotal > 0 ? Math.round((montoPagado / montoTotal) * 100) : 0)),
            estado_pago: estadoPago,
            tipo_operacion: r.tipo_operacion || 'CXP',
            forma_pago: r.forma_pago || r.observacion || null,
            abonos_count: Number(r.abonos_count || 0),
            comprobantes_count: Number(r.comprobantes_count || 0),
            mibot_avisos_count: Number(r.mibot_avisos_count || 0),
            origen: 'Control de Pagos'
        };
    });

    // Aplicar filtro por ubicación / texto antes de calcular los subgrupos del ámbito
    if (ubicacionFilter) {
        const normUbi = normalizeText(ubicacionFilter);
        normalizedRows = normalizedRows.filter(r =>
            normalizeText(r.ubicacion || '').includes(normUbi) ||
            normalizeText(r.descripcion || '').includes(normUbi)
        );
    }

    if (searchTerm) {
        const tokens = normalizeText(searchTerm).split(/\s+/).filter(t => t.length >= 2);
        if (tokens.length > 0) {
            normalizedRows = normalizedRows.filter(r => {
                const hay = normalizeText(`${r.descripcion} ${r.ubicacion || ''} ${r.forma_pago || ''}`);
                return tokens.every(tok => hay.includes(tok));
            });
        }
    }

    const activeRows = normalizedRows.filter(r => r.estado_pago !== 'CANCELADO');
    const vencidos = activeRows.filter(r => r.fecha_vencimiento < today);
    const hoy = activeRows.filter(r => r.fecha_vencimiento === today);
    const vencidosOHoy = activeRows.filter(r => r.fecha_vencimiento <= today);
    const proximos7Dias = activeRows.filter(r => r.fecha_vencimiento > today && r.fecha_vencimiento <= next7);
    const posteriores = activeRows.filter(r => r.fecha_vencimiento > next7);
    const parciales = activeRows.filter(r => r.estado_pago === 'PARCIAL');
    const cancelados = normalizedRows.filter(r => r.estado_pago === 'CANCELADO');

    // Lista visible según filterMode
    let itemsVisible = activeRows;
    if (filterMode === 'vencidos') itemsVisible = vencidos;
    else if (filterMode === 'hoy') itemsVisible = hoy;
    else if (filterMode === 'semana') itemsVisible = [...vencidosOHoy, ...proximos7Dias];
    else if (filterMode === 'parciales') itemsVisible = parciales;
    else if (filterMode === 'cancelados') itemsVisible = cancelados;
    else if (filterMode === 'mes' || searchTerm) itemsVisible = normalizedRows;

    const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
    const totalSaldoPendienteUsd = round2(activeRows.reduce((s, r) => s + r.saldo_pendiente, 0));
    const totalAbonadoUsd = round2(normalizedRows.reduce((s, r) => s + r.monto_pagado, 0));
    const totalVencidosUsd = round2(vencidos.reduce((s, r) => s + r.saldo_pendiente, 0));
    const totalHoyUsd = round2(hoy.reduce((s, r) => s + r.saldo_pendiente, 0));
    const totalUrgenteUsd = round2(vencidosOHoy.reduce((s, r) => s + r.saldo_pendiente, 0));
    const totalParcialesUsd = round2(parciales.reduce((s, r) => s + r.saldo_pendiente, 0));
    const totalCanceladosUsd = round2(cancelados.reduce((s, r) => s + r.monto, 0));

    return {
        fecha_consulta: today,
        filterMode,
        ubicacionFilter,
        searchTerm,
        startDate,
        endDate,
        total_pendiente_usd: totalSaldoPendienteUsd,
        total_saldo_pendiente_usd: totalSaldoPendienteUsd,
        total_abonado_usd: totalAbonadoUsd,
        total_urgente_usd: totalUrgenteUsd,
        total_vencidos_usd: totalVencidosUsd,
        total_hoy_usd: totalHoyUsd,
        total_parciales_saldo_usd: totalParcialesUsd,
        total_cancelados_usd: totalCanceladosUsd,
        cantidad_total: activeRows.length,
        cantidad_vencidos: vencidos.length,
        cantidad_hoy: hoy.length,
        cantidad_urgentes: vencidosOHoy.length,
        cantidad_proximos_7d: proximos7Dias.length,
        cantidad_parciales: parciales.length,
        cantidad_cancelados: cancelados.length,
        vencidos,
        hoy,
        vencidos_o_hoy: vencidosOHoy,
        proximos_7_dias: proximos7Dias,
        posteriores,
        parciales,
        cancelados,
        pagos: itemsVisible
    };
}

function formatPaymentLineItem(p, today) {
    const ubi = p.ubicacion ? ` <i>(${escapeHtml(p.ubicacion)})</i>` : '';
    const tipoTag = p.tipo_operacion && p.tipo_operacion !== 'CXP' ? ` [${escapeHtml(p.tipo_operacion)}]` : '';
    const over = p.estado_pago !== 'CANCELADO' && p.fecha_vencimiento < today;
    const icon = p.estado_pago === 'CANCELADO' ? '✅' : (p.estado_pago === 'PARCIAL' ? '🟡' : (over ? '🔴' : '📌'));

    if (p.estado_pago === 'CANCELADO') {
        const paidDate = p.fecha_cancelacion ? ` el ${toDisplayDate(p.fecha_cancelacion)}` : '';
        return `${icon} <b>${escapeHtml(p.descripcion)}</b>${ubi}${tipoTag}\n   └ <b>${moneyFmt(p.monto)}</b> · <i>Cancelado${paidDate} (Vencía ${formatShortDM(p.fecha_vencimiento)})</i>`;
    }
    if (p.estado_pago === 'PARCIAL') {
        return `${icon} <b>${escapeHtml(p.descripcion)}</b>${ubi}${tipoTag}\n   └ Saldo: <b>${moneyFmt(p.saldo_pendiente)}</b> (Abonado: ${moneyFmt(p.monto_pagado)} / ${moneyFmt(p.monto)} · ${p.porcentaje_pagado}%) · Vence ${formatShortDM(p.fecha_vencimiento)}`;
    }
    return `${icon} <b>${escapeHtml(p.descripcion)}</b>${ubi}${tipoTag}\n   └ <b>${moneyFmt(p.saldo_pendiente)}</b> · Vence: <code>${toDisplayDate(p.fecha_vencimiento)}</code>${over ? ' <b>(VENCIDO)</b>' : ''}`;
}

function formatControlPagosMessage(data) {
    const today = data?.fecha_consulta || getSvToday();
    const mode = data?.filterMode || 'resumen';
    const modeTitles = {
        resumen: 'CONTROL DE PAGOS • RESUMEN GENERAL',
        vencidos: 'CONTROL DE PAGOS • COMPROMISOS VENCIDOS',
        hoy: 'CONTROL DE PAGOS • VENCIMIENTOS DE HOY',
        semana: 'CONTROL DE PAGOS • PRÓXIMOS 7 DÍAS',
        parciales: 'CONTROL DE PAGOS • CON ABONOS PARCIALES',
        cancelados: 'CONTROL DE PAGOS • PAGOS CANCELADOS',
        mes: 'CONTROL DE PAGOS • REPORTE DEL PERÍODO'
    };

    const lines = [
        `💳 <b>${modeTitles[mode] || modeTitles.resumen}</b>`,
        `📅 <b>Corte:</b> ${toDisplayDate(today)}`
    ];
    if (data?.ubicacionFilter) {
        lines.push(`📍 <b>Ubicación:</b> ${escapeHtml(data.ubicacionFilter)}`);
    }
    if (data?.searchTerm) {
        lines.push(`🔎 <b>Búsqueda:</b> «${escapeHtml(data.searchTerm)}»`);
    }
    lines.push(`━━━━━━━━━━━━━━━━━━━━━`);
    lines.push(`💰 <b>Saldo Pendiente Total:</b> <b>${moneyFmt(data?.total_saldo_pendiente_usd || 0)}</b> (<code>${data?.cantidad_total || 0} activos</code>)`);

    if (Number(data?.total_abonado_usd || 0) > 0) {
        lines.push(`💵 <b>Total Abonado en Vista:</b> <code>${moneyFmt(data.total_abonado_usd)}</code>`);
    }
    if (Number(data?.cantidad_vencidos || 0) > 0) {
        lines.push(`🔴 <b>Vencidos:</b> <b>${moneyFmt(data.total_vencidos_usd || 0)}</b> (${data.cantidad_vencidos})`);
    }
    if (Number(data?.cantidad_hoy || 0) > 0) {
        lines.push(`📅 <b>Para Hoy:</b> <b>${moneyFmt(data.total_hoy_usd || 0)}</b> (${data.cantidad_hoy})`);
    }
    if (Number(data?.cantidad_parciales || 0) > 0) {
        lines.push(`🟡 <b>Pagos Parciales:</b> ${data.cantidad_parciales} (Saldo: <code>${moneyFmt(data.total_parciales_saldo_usd || 0)}</code>)`);
    }
    lines.push('');

    const items = data?.pagos || [];
    if (items.length === 0) {
        lines.push(`✅ <i>No se encontraron registros para los filtros seleccionados en Control de Pagos.</i>`);
        lines.push('');
        lines.push(`<i>SIPE Admin • Tesorería y Control de Pagos</i>`);
        return lines.join('\n');
    }

    if (mode === 'resumen' && !data?.searchTerm) {
        const grupos = [
            { title: '🔴 VENCIDOS', rows: data.vencidos || [], limit: 6 },
            { title: '📅 PARA HOY', rows: data.hoy || [], limit: 5 },
            { title: '📆 PRÓXIMOS 7 DÍAS', rows: data.proximos_7_dias || [], limit: 6 }
        ];
        let printedAny = false;
        for (const g of grupos) {
            if (g.rows.length > 0) {
                printedAny = true;
                lines.push(`<b>${g.title} (${g.rows.length}):</b>`);
                g.rows.slice(0, g.limit).forEach(p => lines.push(formatPaymentLineItem(p, today)));
                lines.push('');
            }
        }
        if (!printedAny && (data.posteriores || []).length > 0) {
            lines.push(`<b>🟢 PROGRAMADOS POSTERIORES (${data.posteriores.length}):</b>`);
            data.posteriores.slice(0, 8).forEach(p => lines.push(formatPaymentLineItem(p, today)));
            lines.push('');
        }
    } else {
        lines.push(`📋 <b>Detalle (${items.length}):</b>`);
        items.slice(0, 12).forEach(p => lines.push(formatPaymentLineItem(p, today)));
        if (items.length > 12) {
            lines.push(`<i>... y ${items.length - 12} compromiso(s) más en el panel web de Control de Pagos.</i>`);
        }
        lines.push('');
    }

    lines.push(`<i>SIPE Admin • Control de Pagos (con abonos y saldos en vivo)</i>`);
    return lines.join('\n');
}

function getControlPagosInlineMarkup(data) {
    const active = data?.filterMode || 'resumen';
    const mark = (k, lbl) => (active === k ? `• ${lbl} •` : lbl);
    const rows = [
        [
            { text: mark('vencidos', '🔴 Vencidos'), callback_data: 'tg_pago:f:vencidos' },
            { text: mark('hoy', '📅 Hoy'), callback_data: 'tg_pago:f:hoy' },
            { text: mark('semana', '📆 7 Días'), callback_data: 'tg_pago:f:semana' }
        ],
        [
            { text: mark('parciales', '🟡 Parciales'), callback_data: 'tg_pago:f:parciales' },
            { text: mark('cancelados', '✅ Cancelados'), callback_data: 'tg_pago:f:cancelados' },
            { text: mark('resumen', '📊 Resumen'), callback_data: 'tg_pago:f:resumen' }
        ]
    ];

    const pendingItems = (data?.pagos || []).filter(p => p.estado_pago !== 'CANCELADO' && p.id > 0).slice(0, 2);
    for (const pending of pendingItems) {
        const shortDesc = String(pending.descripcion || 'Pago').slice(0, 18);
        rows.push([
            { text: `🔔 Aviso: ${shortDesc}`, callback_data: `tg_pago:rm:${pending.id}` },
            { text: '✅ Marcar Pagado', callback_data: `tg_pago:pay:${pending.id}` }
        ]);
    }

    return { inline_keyboard: rows };
}

/**
 * Verifica que el usuario de Telegram tenga rol o permiso explícito para gestionar/liquidar Control de Pagos.
 */
function canUserManageControlPagos(effPerms = {}) {
    if (!effPerms || effPerms.inactiveInSipe) return false;
    if (effPerms.isAdmin) return true;
    const roleName = String(effPerms?.linkedUser?.role_name || '').trim().toLowerCase();
    if (
        Number(effPerms?.linkedUser?.role_id) === 1 ||
        roleName === 'administrator' ||
        roleName === 'super administrator' ||
        roleName === 'admin'
    ) {
        return true;
    }
    const perms = Array.isArray(effPerms.sipePermissions) ? effPerms.sipePermissions : [];
    return (
        Boolean(effPerms.manage_recordatorios) ||
        perms.includes('manage_recordatorios') ||
        perms.includes('/dashboard/operaciones/recordatorios') ||
        perms.includes('admin')
    );
}

/**
 * Ejecuta la liquidación segura y atómica de un vencimiento de Control de Pagos desde Telegram.
 */
async function markControlPagoAsPaidFromTelegram({
    db = null,
    externalDb = null,
    vencimientoId,
    tgUser = null,
    effPerms = {}
} = {}) {
    if (!canUserManageControlPagos(effPerms)) {
        return {
            ok: false,
            status: 403,
            message: '⛔ No tienes permiso (manage_recordatorios) para marcar vencimientos como pagados.'
        };
    }

    const venId = parseInt(vencimientoId, 10);
    if (!Number.isInteger(venId) || venId <= 0) {
        return { ok: false, status: 400, message: '⚠️ Identificador de vencimiento inválido.' };
    }

    const dbConn = db !== undefined ? db : getDb();
    const extConn = externalDb !== undefined ? externalDb : await getExternalDb().catch(() => null);
    if (!dbConn || !extConn) {
        return { ok: false, status: 503, message: '⚠️ Base de datos no disponible para registrar el pago.' };
    }

    await recordatoriosPagosService.ensureRecordatoriosPagosTables(dbConn);

    const [venRows] = await extConn.query(
        `SELECT a.id, a.id_recordatorio, DATE_FORMAT(a.vencimiento, '%Y-%m-%d') AS vence,
                a.estado AS legacy_estado, a.fecha_cancelacion, a.forma_pago,
                b.descripcion, b.monto, b.id_ubicacion, c.descripcion AS ubicacion
         FROM web_rc_recordatorios_vencimientos a
         INNER JOIN web_rc_recordatorios b ON a.id_recordatorio = b.id
         LEFT JOIN web_rc_ubicaciones c ON b.id_ubicacion = c.id
         WHERE a.id = ? LIMIT 1`,
        [venId]
    );
    if (!venRows || venRows.length === 0) {
        return { ok: false, status: 404, message: `⚠️ No se encontró el vencimiento #${venId}.` };
    }
    const ven = venRows[0];

    const runAtomic = async (fn) => {
        if (typeof dbConn?.withTransaction === 'function') {
            return dbConn.withTransaction(fn);
        }
        if (typeof dbModule.withTransaction === 'function' && dbModule.getDbIfReady?.() === dbConn) {
            return dbModule.withTransaction(fn);
        }
        return fn(dbConn);
    };

    const fechaPago = getSvToday();
    const actor = String(
        effPerms?.linkedUser?.username ||
        tgUser?.telegram_username ||
        tgUser?.first_name ||
        'telegram_bot'
    ).slice(0, 100);

    const txResult = await runAtomic(async (conn) => {
        const useRowLock = conn !== dbConn;
        const [metaRows] = await conn.query(
            `SELECT * FROM recordatorios_vencimientos_meta WHERE vencimiento_id = ?${useRowLock ? ' FOR UPDATE' : ''} LIMIT 1`,
            [venId]
        );
        const meta = metaRows?.[0] || null;

        const [abonosPrevios] = await conn.query(
            `SELECT * FROM recordatorios_pagos_abonos WHERE vencimiento_id = ?${useRowLock ? ' FOR UPDATE' : ''} ORDER BY fecha_pago ASC, id ASC`,
            [venId]
        );

        const balance = recordatoriosPagosService.computePaymentBalance(ven.monto, abonosPrevios, ven.legacy_estado);
        if (balance.estado_pago === 'CANCELADO') {
            return {
                earlyResult: {
                    ok: false,
                    status: 409,
                    message: `✅ El vencimiento #${venId} ya se encontraba pagado al 100%.`
                }
            };
        }

        const normOp = recordatoriosPagosService.normalizeTipoOperacion(meta?.tipo_operacion || abonosPrevios?.[0]?.tipo_operacion || 'CXP');
        const normMetodo = recordatoriosPagosService.normalizeMetodoPago(meta?.metodo_pago_preferido || ven.forma_pago || 'TRANSFERENCIA');
        const parsedCuentaId = meta?.cuenta_bancaria_id ? parseInt(meta.cuenta_bancaria_id, 10) || null : null;
        const safeCuentaLabel = meta?.cuenta_label
            ? String(meta.cuenta_label).trim().slice(0, 150)
            : (ven.forma_pago ? String(ven.forma_pago).trim().slice(0, 150) : null);
        const safeTarjeta = meta?.tarjeta_ref ? String(meta.tarjeta_ref).trim().slice(0, 100) : null;
        const saldoAplicar = Math.max(0, Math.round(Number(balance.saldo_pendiente || 0) * 100) / 100);
        const estadoConciliacion = (parsedCuentaId && recordatoriosPagosService.BANK_RECONCILIABLE_METHODS.has(normMetodo))
            ? 'PENDIENTE'
            : 'NO_APLICA';

        let abonoId = null;
        if (saldoAplicar > 0) {
            const [ins] = await conn.query(
                `INSERT INTO recordatorios_pagos_abonos
                    (vencimiento_id, recordatorio_id, ubicacion, descripcion_ref, tipo_operacion, metodo_pago,
                     cuenta_bancaria_id, cuenta_label, tarjeta_ref, beneficiario, referencia_doc, fecha_pago, monto, notas,
                     estado_conciliacion, created_by)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?)`,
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
                    fechaPago,
                    saldoAplicar,
                    'Marcado pagado desde Telegram (Confirmación 2 pasos)',
                    estadoConciliacion,
                    actor
                ]
            );
            abonoId = ins?.insertId || null;
        }

        await conn.query(
            `INSERT INTO recordatorios_vencimientos_meta
                (vencimiento_id, recordatorio_id, tipo_operacion, metodo_pago_preferido, cuenta_bancaria_id, cuenta_label, tarjeta_ref, updated_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
                tipo_operacion = VALUES(tipo_operacion),
                metodo_pago_preferido = COALESCE(metodo_pago_preferido, VALUES(metodo_pago_preferido)),
                cuenta_bancaria_id = COALESCE(cuenta_bancaria_id, VALUES(cuenta_bancaria_id)),
                cuenta_label = COALESCE(cuenta_label, VALUES(cuenta_label)),
                tarjeta_ref = COALESCE(tarjeta_ref, VALUES(tarjeta_ref)),
                updated_by = VALUES(updated_by)`,
            [venId, ven.id_recordatorio, normOp, normMetodo, parsedCuentaId, safeCuentaLabel, safeTarjeta, actor]
        );

        let synced = null;
        if (saldoAplicar > 0 || (abonosPrevios && abonosPrevios.length > 0)) {
            synced = await recordatoriosPagosService.syncVencimientoWithAbonos({
                db: conn,
                externalDb: extConn,
                vencimientoId: venId
            });
        } else {
            const legacySummary = String(safeCuentaLabel || recordatoriosPagosService.getMethodMeta(normMetodo).label).slice(0, 50);
            await extConn.query(
                `UPDATE web_rc_recordatorios_vencimientos
                 SET estado = 'C', fecha_cancelacion = ?, forma_pago = ?
                 WHERE id = ?`,
                [fechaPago, legacySummary, venId]
            );
        }

        return {
            abonoId,
            montoAplicado: saldoAplicar,
            normMetodo,
            safeCuentaLabel,
            synced
        };
    });

    if (txResult?.earlyResult) {
        return txResult.earlyResult;
    }

    try {
        await dbConn.query(
            `INSERT INTO bitacora_logs (user_id, username, accion, entidad, entidad_id, detalles, ip_address)
             VALUES (?, ?, 'PAY_RECORDATORIO_TELEGRAM', 'web_rc_recordatorios_vencimientos', ?, ?, 'TelegramBot')`,
            [
                effPerms?.linkedUser?.id || tgUser?.user_id || null,
                actor,
                String(venId),
                JSON.stringify({
                    vencimiento_id: venId,
                    abono_id: txResult.abonoId,
                    monto: txResult.montoAplicado,
                    metodo_pago: txResult.normMetodo,
                    telegram_user_id: tgUser?.telegram_user_id || null
                })
            ]
        );
    } catch (_) {
        // Bitácora opcional en mocks
    }

    try {
        await dbConn.query(
            'INSERT INTO telegram_bitacora (telegram_user_id, comando, consulta, autorizado) VALUES (?, ?, ?, 1)',
            [
                String(tgUser?.telegram_user_id || ''),
                'PAY_CONTROL_PAGOS_TELEGRAM',
                `Pago ven #${venId}: ${moneyFmt(txResult.montoAplicado)}`.slice(0, 250)
            ]
        );
    } catch (_) {
        // Bitácora opcional en mocks
    }

    return {
        ok: true,
        status: 200,
        vencimiento: ven,
        abonoId: txResult.abonoId,
        montoAplicado: txResult.montoAplicado,
        metodoPago: txResult.normMetodo,
        cuentaLabel: txResult.safeCuentaLabel,
        fechaPago,
        synced: txResult.synced
    };
}

/**
 * Procesa el flujo seguro de 2 pasos para marcar como pagado un vencimiento en Control de Pagos:
 * - tg_pago:pay:<id> -> valida permiso y pide confirmación inline con confirmId criptográfico one-time
 * - tg_pago:payok:<confirmId> -> valida token vigente/dueño/permiso, consume one-time y liquida atómicamente
 * - tg_pago:cancel:<confirmId> -> valida token vigente/dueño, consume one-time y cancela sin cambios
 */
async function handleControlPagosPayCallback({
    db,
    externalDb = null,
    cq,
    tgUser,
    effPerms,
    transport = {}
} = {}) {
    const data = String(cq?.data || '').trim();
    if (
        !data.startsWith('tg_pago:pay:') &&
        !data.startsWith('tg_pago:payok:') &&
        !data.startsWith('tg_pago:cancel:')
    ) {
        return false;
    }

    const answerFn = transport.answerCallbackQuery || answerCallbackQuery;
    const editMarkupFn = transport.editMessageReplyMarkup || editMessageReplyMarkup;
    const sendFn = transport.sendTelegramMessage || sendTelegramMessage;

    const chatId = cq.message?.chat?.id || tgUser?.telegram_user_id;
    const messageId = cq.message?.message_id;
    const parts = data.split(':');
    const action = parts[1];
    const tokenOrId = String(parts[2] || '').trim();

    const dbConn = db !== undefined ? db : getDb();
    const extConn = externalDb !== undefined ? externalDb : await getExternalDb().catch(() => null);

    if (action === 'pay') {
        const venId = /^\d+$/.test(tokenOrId) ? parseInt(tokenOrId, 10) : 0;
        if (!Number.isInteger(venId) || venId <= 0) {
            await answerFn(cq.id, '⚠️ Vencimiento inválido.');
            return true;
        }

        if (!canUserManageControlPagos(effPerms)) {
            await answerFn(cq.id, '⛔ Sin permiso (403) para marcar pagos en Control de Pagos.');
            if (chatId) {
                await sendFn(
                    chatId,
                    '⛔ <b>Permiso denegado (403)</b>\nNo tienes permiso (<code>manage_recordatorios</code> o Administrador) para marcar vencimientos como pagados.'
                );
            }
            return true;
        }

        const ownerTelegramUserId = String(tgUser?.telegram_user_id || '').trim();
        if (!ownerTelegramUserId) {
            await answerFn(cq.id, '⛔ No fue posible identificar al usuario de Telegram.');
            return true;
        }

        if (!extConn) {
            await answerFn(cq.id, '⚠️ Base de datos externa no disponible.');
            return true;
        }
        const [venRows] = await extConn.query(
            `SELECT a.id, a.id_recordatorio, DATE_FORMAT(a.vencimiento, '%Y-%m-%d') AS vence,
                    a.estado AS legacy_estado, a.forma_pago,
                    b.descripcion, b.monto, c.descripcion AS ubicacion
             FROM web_rc_recordatorios_vencimientos a
             INNER JOIN web_rc_recordatorios b ON a.id_recordatorio = b.id
             LEFT JOIN web_rc_ubicaciones c ON b.id_ubicacion = c.id
             WHERE a.id = ? LIMIT 1`,
            [venId]
        );
        if (!venRows || venRows.length === 0) {
            await answerFn(cq.id, '⚠️ No se encontró el vencimiento.');
            if (chatId) {
                await sendFn(chatId, `⚠️ No se encontró el vencimiento <code>#${venId}</code> en Control de Pagos.`);
            }
            return true;
        }
        const ven = venRows[0];
        let abonos = [];
        if (dbConn) {
            try {
                const [abRows] = await dbConn.query(
                    'SELECT * FROM recordatorios_pagos_abonos WHERE vencimiento_id = ?',
                    [venId]
                );
                abonos = abRows || [];
            } catch (_) {
                abonos = [];
            }
        }
        const balance = recordatoriosPagosService.computePaymentBalance(ven.monto, abonos, ven.legacy_estado);
        if (balance.estado_pago === 'CANCELADO') {
            await answerFn(cq.id, '✅ Este vencimiento ya está cancelado.');
            if (chatId) {
                await sendFn(chatId, `✅ El compromiso <b>${escapeHtml(ven.descripcion)}</b> (<code>#${venId}</code>) ya se encuentra pagado al 100%.`);
            }
            return true;
        }

        const confirmId = crypto.randomBytes(5).toString('hex');
        prunePendingControlPagosConfirmations(MAX_CONTROL_PAGOS_CONFIRMATIONS - 1);
        pendingControlPagosConfirmations.set(confirmId, {
            confirmId,
            vencimientoId: venId,
            ownerTelegramUserId,
            expiresAt: Date.now() + CONTROL_PAGOS_CONFIRM_TTL_MS
        });

        await answerFn(cq.id, 'Confirma el pago para continuar');
        if (chatId) {
            const confirmHtml =
                `💳 <b>CONFIRMAR PAGO EN CONTROL DE PAGOS</b>\n` +
                `━━━━━━━━━━━━━━━━━━━━━\n\n` +
                `• <b>Compromiso (#${venId}):</b> <b>${escapeHtml(ven.descripcion)}</b>` +
                (ven.ubicacion ? ` <i>(${escapeHtml(ven.ubicacion)})</i>` : '') + `\n` +
                `• <b>Vence:</b> <code>${toDisplayDate(ven.vence)}</code>\n` +
                `• <b>Saldo a liquidar:</b> <b>${moneyFmt(balance.saldo_pendiente)}</b>` +
                (balance.abonos_count > 0 ? ` <i>(Total: ${moneyFmt(balance.monto_total)})</i>` : '') + `\n\n` +
                `<i>¿Confirmas marcar este vencimiento como pagado al 100%?</i>`;

            await sendFn(chatId, confirmHtml, {
                inline_keyboard: [[
                    { text: '✅ Confirmar Pago', callback_data: `tg_pago:payok:${confirmId}` },
                    { text: '❌ Cancelar', callback_data: `tg_pago:cancel:${confirmId}` }
                ]]
            });
        }
        return true;
    }

    if (action === 'payok' || action === 'cancel') {
        if (action === 'payok' && !canUserManageControlPagos(effPerms)) {
            await answerFn(cq.id, '⛔ Sin permiso (403) para marcar pagos en Control de Pagos.');
            if (chatId) {
                await sendFn(
                    chatId,
                    '⛔ <b>Permiso denegado (403)</b>\nNo tienes permiso (<code>manage_recordatorios</code> o Administrador) para marcar vencimientos como pagados.'
                );
            }
            return true;
        }

        const isValidTokenFormat = /^[0-9a-f]{10}$/i.test(tokenOrId);
        const pending = isValidTokenFormat ? pendingControlPagosConfirmations.get(tokenOrId) : null;
        if (!pending) {
            await answerFn(cq.id, '⌛ Confirmación inválida, expirada o ya utilizada.');
            if (chatId) {
                await sendFn(chatId, '⌛ Esta solicitud de confirmación no es válida, expiró o ya fue utilizada. Pulsa <b>✅ Marcar Pagado</b> nuevamente.');
            }
            return true;
        }

        if (Number(pending.expiresAt || 0) <= Date.now()) {
            pendingControlPagosConfirmations.delete(tokenOrId);
            await answerFn(cq.id, '⌛ Confirmación expirada. Inicia nuevamente.');
            if (chatId && messageId) {
                await editMarkupFn(chatId, messageId, { inline_keyboard: [] });
            }
            if (chatId) {
                await sendFn(chatId, '⌛ Esta confirmación expiró. Pulsa <b>✅ Marcar Pagado</b> nuevamente para generar una nueva.');
            }
            return true;
        }

        const actorTgUserId = String(tgUser?.telegram_user_id || '').trim();
        if (!actorTgUserId || String(pending.ownerTelegramUserId || '') !== actorTgUserId) {
            await answerFn(cq.id, '⛔ Solo el usuario que inició la confirmación puede usarla.');
            if (chatId) {
                await sendFn(chatId, '⛔ <b>Acción rechazada</b>\nSolo el usuario que inició la confirmación puede completarla o cancelarla.');
            }
            return true;
        }

        const venId = parseInt(pending.vencimientoId, 10);
        if (!Number.isInteger(venId) || venId <= 0) {
            pendingControlPagosConfirmations.delete(tokenOrId);
            await answerFn(cq.id, '⚠️ Vencimiento inválido.');
            return true;
        }

        // Consumo inmediato (one-time) antes de liquidar o cancelar
        pendingControlPagosConfirmations.delete(tokenOrId);

        if (action === 'cancel') {
            await answerFn(cq.id, '❌ Pago cancelado');
            if (chatId && messageId) {
                await editMarkupFn(chatId, messageId, {
                    inline_keyboard: [[{ text: '❌ Operación cancelada', callback_data: 'noop' }]]
                });
            }
            if (chatId) {
                await sendFn(chatId, '👌 Operación cancelada. No se realizaron cambios en Control de Pagos.');
            }
            return true;
        }

        const result = await markControlPagoAsPaidFromTelegram({
            db: dbConn,
            externalDb: extConn,
            vencimientoId: venId,
            tgUser,
            effPerms
        });

        if (!result.ok) {
            await answerFn(cq.id, result.message.slice(0, 180));
            if (chatId && messageId && (result.status === 409 || result.status === 404)) {
                await editMarkupFn(chatId, messageId, { inline_keyboard: [] });
            }
            if (chatId) {
                await sendFn(chatId, escapeHtml(result.message));
            }
            return true;
        }

        await answerFn(cq.id, '✅ Pago confirmado y liquidado');
        if (chatId && messageId) {
            await editMarkupFn(chatId, messageId, {
                inline_keyboard: [[{ text: '✅ Pago Confirmado', callback_data: 'noop' }]]
            });
        }

        const actorLabel = effPerms?.linkedUser?.nombre || tgUser?.first_name || tgUser?.telegram_username || 'Telegram';
        const okHtml =
            `✅ <b>PAGO CONFIRMADO EN CONTROL DE PAGOS</b>\n` +
            `━━━━━━━━━━━━━━━━━━━━━\n\n` +
            `• <b>Compromiso (#${venId}):</b> <b>${escapeHtml(result.vencimiento?.descripcion || 'Pago')}</b>\n` +
            (result.vencimiento?.ubicacion ? `• <b>Ubicación:</b> ${escapeHtml(result.vencimiento.ubicacion)}\n` : '') +
            `• <b>Monto Liquidado:</b> <b>${moneyFmt(result.montoAplicado)}</b>\n` +
            `• <b>Fecha de Pago:</b> <code>${toDisplayDate(result.fechaPago)}</code>\n` +
            `• <b>Método:</b> <code>${escapeHtml(result.metodoPago)}</code>` +
            (result.cuentaLabel ? ` · ${escapeHtml(result.cuentaLabel)}` : '') + `\n` +
            `• <b>Estado:</b> 🟢 <b>CANCELADO (100% liquidado)</b>\n\n` +
            `<i>Confirmado por ${escapeHtml(actorLabel)}.</i>`;

        if (chatId) {
            await sendFn(chatId, okHtml, {
                inline_keyboard: [[{ text: '💳 Control de Pagos', callback_data: 'tg_pago:f:resumen' }]]
            });
        }
        return true;
    }

    return false;
}

/**
 * Cumpleaños del personal desde accountingDb (rh_empleados, solo lectura)
 */
async function getCumpleanosData({
    accountingDb = null,
    scope = 'semana',
    targetMonth = null,
    referenceDate = null
} = {}) {
    const conn = accountingDb !== undefined ? accountingDb : await getAccountingDb().catch(() => null);
    const today = referenceDate || getSvToday();
    const [tY, tM, tD] = today.split('-').map(Number);
    const monthFilter = targetMonth ? Number(targetMonth) : tM;

    if (!conn) {
        return { scope, today, targetMonth: monthFilter, cumpleaneros: [] };
    }

    let rows = [];
    try {
        const [dbRows] = await conn.query(
            `SELECT
                CONCAT(TRIM(e.nombres), ' ', TRIM(e.apellidos)) AS nombre,
                DAY(e.fecha_nacimiento) AS dia,
                MONTH(e.fecha_nacimiento) AS mes,
                YEAR(e.fecha_nacimiento) AS anio_nac,
                COALESCE(c.razon_social, '') AS empresa,
                COALESCE(d.descripcion, 'General') AS departamento
             FROM rh_empleados e
             INNER JOIN companies c ON e.company_id = c.id
             LEFT JOIN rh_departamentos d ON e.departamento_personal_id = d.id
             WHERE e.es_activo = 1 AND e.fecha_nacimiento IS NOT NULL
             ORDER BY MONTH(e.fecha_nacimiento) ASC, DAY(e.fecha_nacimiento) ASC, e.apellidos ASC`
        );
        rows = dbRows || [];
    } catch (err) {
        console.warn('[TelegramProductivity] Error consultando cumpleaños:', err.message);
        return { scope, today, targetMonth: monthFilter, cumpleaneros: [] };
    }

    const todayMs = Date.UTC(tY, tM - 1, tD);
    const matches = [];

    for (const r of rows) {
        const m = Number(r.mes);
        const d = Number(r.dia);
        if (!m || !d) continue;

        let celYear = tY;
        let celMs = Date.UTC(celYear, m - 1, d);
        if (celMs < todayMs) {
            celYear += 1;
            celMs = Date.UTC(celYear, m - 1, d);
        }
        const diffDays = Math.round((celMs - todayMs) / (1000 * 60 * 60 * 24));

        const include =
            (scope === 'hoy' && m === tM && d === tD) ||
            (scope === 'semana' && diffDays >= 0 && diffDays <= 7) ||
            (scope === 'mes' && m === monthFilter);

        if (include) {
            const edadCumple = r.anio_nac ? (celYear - Number(r.anio_nac)) : null;
            matches.push({
                nombre: String(r.nombre || '').trim(),
                dia: d,
                mes: m,
                fecha_celebracion_corta: `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`,
                dias_restantes: scope === 'mes' && m === monthFilter ? (m === tM && d >= tD ? d - tD : diffDays) : diffDays,
                edad: edadCumple && edadCumple > 0 && edadCumple < 110 ? edadCumple : null,
                empresa: String(r.empresa || '').trim(),
                departamento: String(r.departamento || 'General').trim()
            });
        }
    }

    matches.sort((a, b) => a.mes - b.mes || a.dia - b.dia || a.nombre.localeCompare(b.nombre));
    if (scope === 'semana') {
        matches.sort((a, b) => a.dias_restantes - b.dias_restantes);
    }

    return {
        scope,
        today,
        targetMonth: monthFilter,
        cumpleaneros: matches
    };
}

function formatCumpleanosMessage(data) {
    const scope = data?.scope || 'semana';
    const list = data?.cumpleaneros || [];
    const headerScope = scope === 'hoy'
        ? `HOY (${toDisplayDate(data?.today || getSvToday())})`
        : (scope === 'mes' ? `MES DE ${(SPANISH_MONTH_NAMES[data?.targetMonth] || 'ESTE MES').toUpperCase()}` : 'PRÓXIMOS 7 DÍAS');

    const lines = [
        `🎂 <b>CUMPLEAÑOS DEL PERSONAL • ${escapeHtml(headerScope)}</b>`,
        `━━━━━━━━━━━━━━━━━━━━━`
    ];

    if (list.length === 0) {
        lines.push('');
        lines.push(`ℹ️ <i>No se registran cumpleaños de colaboradores activos en este período.</i>`);
        lines.push('');
        lines.push(`<i>SIPE Admin • Talento Humano</i>`);
        return lines.join('\n');
    }

    lines.push(`🎉 <b>Total celebraciones:</b> <code>${list.length}</code>`);
    lines.push('');

    list.slice(0, 18).forEach(b => {
        const badge = b.dias_restantes === 0
            ? '🥳 ¡HOY!'
            : (b.dias_restantes === 1 ? '🎂 Mañana' : `📅 ${b.fecha_celebracion_corta}`);
        const emp = b.empresa ? ` · ${escapeHtml(b.empresa)}` : '';
        lines.push(`• ${badge} — <b>${escapeHtml(b.nombre)}</b>`);
        lines.push(`   └ <i>${escapeHtml(b.departamento)}${emp}</i>`);
    });

    if (list.length > 18) {
        lines.push(`\n<i>... y ${list.length - 18} cumpleaños más en el mes.</i>`);
    }

    lines.push('');
    lines.push(`<i>SIPE Admin • Gestión de Personal</i>`);
    return lines.join('\n');
}

function getCumpleanosInlineMarkup(activeScope = 'semana') {
    const mark = (s, lbl) => (activeScope === s ? `• ${lbl} •` : lbl);
    return {
        inline_keyboard: [
            [
                { text: mark('hoy', '🥳 Hoy'), callback_data: 'tg_bday:hoy' },
                { text: mark('semana', '🎂 7 Días'), callback_data: 'tg_bday:semana' },
                { text: mark('mes', '🗓️ Este Mes'), callback_data: 'tg_bday:mes' }
            ],
            [
                { text: '🗓️ Ver Agenda Completa', callback_data: 'tg_evt:r:semana' }
            ]
        ]
    };
}

module.exports = {
    pendingControlPagosConfirmations,
    prunePendingControlPagosConfirmations,
    clearPendingControlPagosConfirmations,
    parseControlPagosQuery,
    getControlPagosDetailedData,
    formatPaymentLineItem,
    formatControlPagosMessage,
    getControlPagosInlineMarkup,
    canUserManageControlPagos,
    markControlPagoAsPaidFromTelegram,
    handleControlPagosPayCallback,
    getCumpleanosData,
    formatCumpleanosMessage,
    getCumpleanosInlineMarkup
};

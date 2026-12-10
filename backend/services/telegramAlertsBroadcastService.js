const dbModule = require('../db');
const getDb = (...args) => dbModule.getDb(...args);

const {
    escapeHtml,
    moneyFmt,
    numFmt,
    toDisplayDate,
    getDateStr,
    parseUserDate,
    resolveStationId
} = require('./telegramTextAndDates');

const { sendTelegramMessage } = require('./telegramTransportService');
const { getConsolidadoVentas } = require('./telegramDataService');
const { auditStationCloseoutsAndRemesas } = require('./stationDiscrepancyAuditService');
const { logTelegramQuery } = require('./telegramFeedbackAndContextService');

/**
 * Generar markup con botones inline para alertas interactivas de discrepancias
 */
const getDiscrepancyInlineMarkup = (date, stationId = '008') => {
    const d = date || getDateStr(-1);
    const sid = stationId || '008';
    return {
        inline_keyboard: [
            [
                { text: '🔍 Ver Detalle', callback_data: `alert_dtl:${d}:${sid}` },
                { text: '🏷️ Justificar', callback_data: `alert_just:${d}:${sid}` }
            ],
            [
                { text: '🔄 Re-verificar', callback_data: `alert_recheck:${d}:${sid}` },
                { text: '📊 Resumen del Día', callback_data: `alert_sum:${d}` }
            ]
        ]
    };
};

/**
 * Formatear mensaje de Alerta Gerencial Urgente de Discrepancias
 */
const formatDiscrepancyAlertMessage = ({ effectiveDate, pistaDiscrepancies = [], tiendaDiscrepancies = [], mermasAnomalas = [], remesasDiscrepancies = [] }, options = {}) => {
    let msg = `🚨 <b>ALERTA GERENCIAL DE DISCREPANCIAS</b>\n`;
    msg += `📅 <b>Fecha Auditada:</b> ${toDisplayDate(effectiveDate)}\n`;
    msg += `━━━━━━━━━━━━━━━━━━━━━\n\n`;

    const totalDescuadres = pistaDiscrepancies.length + tiendaDiscrepancies.length + mermasAnomalas.length + remesasDiscrepancies.length;
    msg += `⚠️ <b>Se detectaron ${totalDescuadres} discrepancia(s) que superan los umbrales de control:</b>\n\n`;

    // 1. Descuadres en Pista (diferencia > $10)
    if (pistaDiscrepancies.length > 0) {
        msg += `⛽ <b>Descuadres en Pista (&gt;$10.00):</b>\n`;
        pistaDiscrepancies.forEach(p => {
            const dif = Number(p.diferencia !== undefined ? p.diferencia : (p.dif || 0));
            const icon = dif < 0 ? '🔴 Faltante' : '🟡 Sobrante';
            const estName = escapeHtml(p.estacion || p.empresa || p.titulo || 'Estación');
            msg += `• ⚠️ <b>${estName}</b>\n`;
            msg += `   └ ${icon}: <code>${moneyFmt(dif)}</code>`;
            if (p.total_venta || p.venta) {
                msg += ` | Venta: ${moneyFmt(p.total_venta || p.venta)}`;
            }
            msg += `\n`;
        });
        msg += `\n`;
    }

    // 2. Descuadres en Cortes de Tienda (diferencia > $5)
    if (tiendaDiscrepancies.length > 0) {
        msg += `🛒 <b>Descuadres en Cortes de Tienda (&gt;$5.00):</b>\n`;
        tiendaDiscrepancies.forEach(t => {
            const dif = Number(t.dif !== undefined ? t.dif : (t.diferencia || 0));
            const icon = dif < 0 ? '🔴 Faltante' : '🟡 Sobrante';
            const tiendaName = escapeHtml(t.empresa || t.tienda_nombre || t.titulo || 'Tienda');
            msg += `• ⚠️ <b>${tiendaName}</b>\n`;
            msg += `   └ ${icon}: <code>${moneyFmt(dif)}</code>`;
            if (t.venta) {
                msg += ` | Venta: ${moneyFmt(t.venta)}`;
            }
            if (t.gastos && Number(t.gastos) > 0) {
                msg += ` | Gastos: ${moneyFmt(t.gastos)}`;
            }
            msg += `\n`;
        });
        msg += `\n`;
    }

    // 3. Mermas Anómalas / Variaciones
    if (mermasAnomalas.length > 0) {
        msg += `⚠️ <b>Mermas Anómalas / Variaciones de Galonaje:</b>\n`;
        mermasAnomalas.forEach(m => {
            const estName = escapeHtml(m.estacion || m.empresa || m.titulo || 'Estación');
            const prod = escapeHtml(m.nombre_combustible || m.producto || m.tipo_combustible || 'Combustible');
            msg += `• ⚠️ <b>${estName} - ${prod}</b>\n`;
            const difGal = m.diferencia_galones !== undefined ? `${numFmt(m.diferencia_galones)} gal` : '';
            const pct = m.porcentaje_variacion !== undefined ? `(${numFmt(m.porcentaje_variacion)}%)` : '';
            const imp = m.impacto_usd ? ` | Impacto: <code>${moneyFmt(m.impacto_usd)}</code>` : '';
            msg += `   └ Variación: ${difGal} ${pct}${imp}\n`;
        });
        msg += `\n`;
    }

    // 4. Diferencias en Dinero Enviado / Remesas vs Banco
    if (remesasDiscrepancies.length > 0) {
        msg += `🏦 <b>Diferencias en Remesas Enviadas / Bancos (&gt;$5.00):</b>\n`;
        remesasDiscrepancies.slice(0, 6).forEach(r => {
            const estName = escapeHtml(r.estacion || r.empresa || 'Estación');
            const refKey = escapeHtml(r.llave_saas || r.tipo_envio || 'Envío');
            const difVal = Number(r.diferencia_banco_vs_sistema ?? r.diferencia ?? 0);
            msg += `• ⚠️ <b>${estName}</b> (${refKey})\n`;
            msg += `   └ Banco vs Sistema: <code>${moneyFmt(difVal)}</code> (${escapeHtml(r.motivo || 'Descuadre en envío')})\n`;
        });
        msg += `\n`;
    }

    msg += `🚨 <i>Notificación automática gerencial emitida por SIPE Admin.</i>\n`;
    msg += `<i>Por favor verificar cierres y cuadres de caja correspondientes.</i>`;

    if (options && (options.withMarkup || options.withButtons)) {
        const primaryStationId = options.stationId ||
            pistaDiscrepancies[0]?.estacion_id ||
            pistaDiscrepancies[0]?.branch_id ||
            resolveStationId(pistaDiscrepancies[0]?.estacion || pistaDiscrepancies[0]?.empresa) ||
            '008';
        return {
            text: msg,
            reply_markup: getDiscrepancyInlineMarkup(effectiveDate, primaryStationId)
        };
    }

    return msg;
};
formatDiscrepancyAlertMessage.getInlineMarkup = getDiscrepancyInlineMarkup;

/**
 * Obtiene usuarios activos autorizados para recibir alertas broadcast, evitando
 * truncamiento de permisos por el límite de 1024 bytes de GROUP_CONCAT.
 */
const fetchAuthorizedAlertUsers = async (db) => {
    try {
        const [users] = await db.query(`
            SELECT tu.*, u.status as sipe_status, u.role_id as sipe_role_id, r.name as sipe_role_name,
                   GROUP_CONCAT(p.name) as sipe_permissions
            FROM telegram_usuarios tu
            LEFT JOIN users u ON tu.user_id = u.id
            LEFT JOIN roles r ON u.role_id = r.id
            LEFT JOIN role_permissions rp ON r.id = rp.role_id
            LEFT JOIN permissions p ON rp.permission_id = p.id
            WHERE tu.activo = 1
            GROUP BY tu.id
        `);

        const roleIds = [...new Set((users || []).map(u => Number(u.sipe_role_id)).filter(id => Number.isFinite(id) && id > 0))];
        const permsByRole = {};
        if (roleIds.length > 0) {
            try {
                const [permRows] = await db.query(
                    'SELECT rp.role_id, p.name FROM role_permissions rp INNER JOIN permissions p ON rp.permission_id = p.id WHERE rp.role_id IN (?)',
                    [roleIds]
                );
                if (Array.isArray(permRows)) {
                    for (const pr of permRows) {
                        const rid = Number(pr.role_id);
                        if (!permsByRole[rid]) permsByRole[rid] = [];
                        if (pr.name) permsByRole[rid].push(String(pr.name).trim());
                    }
                }
            } catch (_) {
                // Fallback a GROUP_CONCAT en mocks
            }
        }

        return (users || []).filter(u => {
            if (u.user_id && u.sipe_status === 'inactive') return false;
            if (Number(u.permiso_alertas) === 1) return true;
            if (u.user_id && (Number(u.sipe_role_id) === 1 || u.sipe_role_name === 'Administrator' || u.sipe_role_name === 'Super Administrator')) return true;
            const directPerms = permsByRole[Number(u.sipe_role_id)];
            const perms = (Array.isArray(directPerms) && directPerms.length > 0)
                ? directPerms
                : (u.sipe_permissions || '').split(',').map(p => p.trim()).filter(Boolean);
            return perms.includes('/dashboard/consultas/estaciones/diferencias-combustible') ||
                perms.includes('/dashboard/consultas/estaciones/resumen-cierre');
        });
    } catch (dbErr) {
        try {
            const [simpleUsers] = await db.query(
                'SELECT * FROM telegram_usuarios WHERE activo = 1 AND permiso_alertas = 1'
            );
            return simpleUsers || [];
        } catch (sErr) {
            console.warn('[TelegramBot] Error consultando telegram_usuarios:', sErr.message);
            return [];
        }
    }
};

/**
 * Difusión Proactiva de Alertas de Discrepancias
 * Analiza consolidado de ventas, filtra descuadres >$10 en pista, >$5 en tiendas o mermas anómalas
 * y lo envía vía Telegram a todos los directores autorizados (activo = 1 y permiso_alertas = 1).
 */
const broadcastDiscrepancyAlerts = async (targetDate = null, customDataOrOptions = null) => {
    const effectiveDate = targetDate ? (parseUserDate(targetDate) || targetDate) : getDateStr(-1);

    let data = null;
    let customUsers = null;

    if (customDataOrOptions) {
        if (customDataOrOptions.resumen_cierre || customDataOrOptions.cortes_tienda || customDataOrOptions.estaciones) {
            data = customDataOrOptions;
        } else if (customDataOrOptions.data) {
            data = customDataOrOptions.data;
            customUsers = customDataOrOptions.users || customDataOrOptions.recipients;
        } else if (Array.isArray(customDataOrOptions)) {
            customUsers = customDataOrOptions;
        }
    }

    if (!data) {
        data = await getConsolidadoVentas(effectiveDate);
    }

    // 1. Filtrar descuadres en pista (diferencia > $10)
    const pistaDiscrepancies = (data?.resumen_cierre || []).filter(r => {
        const dif = Math.abs(Number(r.diferencia !== undefined ? r.diferencia : (r.dif || 0)));
        return dif > 10;
    });

    // 2. Filtrar descuadres en cortes de tienda (diferencia > $5)
    const tiendaDiscrepancies = (data?.cortes_tienda || []).filter(t => {
        const dif = Math.abs(Number(t.dif !== undefined ? t.dif : (t.diferencia || 0)));
        return dif > 5;
    });

    // 3. Filtrar mermas anómalas
    let mermasAnomalas = [];
    if (Array.isArray(data?.mermas)) {
        mermasAnomalas = data.mermas.filter(m =>
            m.estado === 'critico' ||
            Math.abs(Number(m.porcentaje_variacion || 0)) > 0.50 ||
            Math.abs(Number(m.diferencia_galones || 0)) > 50 ||
            Math.abs(Number(m.impacto_usd || 0)) > 50
        );
    } else {
        try {
            const { getAuditoriaMermas } = require('./fuelIntelligence');
            if (typeof getAuditoriaMermas === 'function') {
                const mData = await getAuditoriaMermas(effectiveDate, effectiveDate);
                if (mData && Array.isArray(mData.auditorias)) {
                    mermasAnomalas = mData.auditorias.filter(m =>
                        m.estado === 'critico' ||
                        Math.abs(Number(m.porcentaje_variacion || 0)) > 0.50 ||
                        Math.abs(Number(m.diferencia_galones || 0)) > 50 ||
                        Math.abs(Number(m.impacto_usd || 0)) > 50
                    );
                }
            }
        } catch (_) {
            // Silencioso en caso de entorno sin BD de combustibles
        }
    }

    let remesasDiscrepancies = Array.isArray(data?.remesas_discrepancias) ? data.remesas_discrepancias : [];
    const hasCustomMockData = Boolean(customDataOrOptions && (customDataOrOptions.resumen_cierre || customDataOrOptions.cortes_tienda || customDataOrOptions.estaciones || customDataOrOptions.data));
    if (!hasCustomMockData && !Array.isArray(data?.remesas_discrepancias) && process.env.NODE_ENV !== 'test') {
        try {
            const auditRes = await auditStationCloseoutsAndRemesas({ targetDate: effectiveDate });
            if (Array.isArray(auditRes?.delivery_mismatches)) {
                remesasDiscrepancies = auditRes.delivery_mismatches;
            }
        } catch (_) {
            // Silencioso en caso de falla en auditoría cruzada de remesas
        }
    }

    const totalDiscrepancies = pistaDiscrepancies.length + tiendaDiscrepancies.length + mermasAnomalas.length + remesasDiscrepancies.length;

    // Si no existen discrepancias, no emitir alertas a usuarios
    if (totalDiscrepancies === 0) {
        return {
            ok: true,
            fecha: effectiveDate,
            discrepancies_found: false,
            total_discrepancies: 0,
            descuadres_pista: 0,
            descuadres_tienda: 0,
            mermas_anomalas: 0,
            remesas_diferencias: 0,
            recipients_count: 0,
            recipients: [],
            message: 'No se detectaron descuadres ni mermas anómalas superiores a los umbrales para la fecha auditada.'
        };
    }

    // Obtener usuarios autorizados con activo = 1 y permiso_alertas = 1
    let authorizedUsers = customUsers || [];
    if (!customUsers) {
        const db = getDb();
        if (db) {
            authorizedUsers = await fetchAuthorizedAlertUsers(db);
        }
    }

    const alertMessage = formatDiscrepancyAlertMessage({
        effectiveDate,
        pistaDiscrepancies,
        tiendaDiscrepancies,
        mermasAnomalas,
        remesasDiscrepancies
    });

    const primaryStationId = pistaDiscrepancies[0]?.estacion_id ||
        pistaDiscrepancies[0]?.branch_id ||
        resolveStationId(pistaDiscrepancies[0]?.estacion || pistaDiscrepancies[0]?.empresa) ||
        '008';
    const alertMarkup = getDiscrepancyInlineMarkup(effectiveDate, primaryStationId);

    const sendResults = [];
    for (const user of authorizedUsers) {
        try {
            await sendTelegramMessage(user.telegram_user_id, alertMessage, alertMarkup);
            await logTelegramQuery(
                user.telegram_user_id,
                'BROADCAST_DISCREPANCY_ALERT',
                `Alerta discrepancias ${effectiveDate}: ${pistaDiscrepancies.length} pista, ${tiendaDiscrepancies.length} tienda`,
                1
            );
            sendResults.push({
                telegram_user_id: user.telegram_user_id,
                name: `${user.first_name || ''} ${user.last_name || ''}`.trim() || user.telegram_username,
                status: 'sent'
            });
        } catch (err) {
            console.error(`[TelegramBot] Error al enviar alerta a chat ${user.telegram_user_id}:`, err.message);
            sendResults.push({
                telegram_user_id: user.telegram_user_id,
                name: `${user.first_name || ''} ${user.last_name || ''}`.trim() || user.telegram_username,
                status: 'failed',
                error: err.message
            });
        }
    }

    if (authorizedUsers.length === 0) {
        await logTelegramQuery(
            'SYSTEM',
            'BROADCAST_DISCREPANCY_ALERT',
            `Discrepancias detectadas (${effectiveDate}) sin destinatarios con permiso_alertas activo`,
            0
        );
    }

    return {
        ok: true,
        fecha: effectiveDate,
        discrepancies_found: true,
        total_discrepancies: totalDiscrepancies,
        descuadres_pista: pistaDiscrepancies.length,
        descuadres_tienda: tiendaDiscrepancies.length,
        mermas_anomalas: mermasAnomalas.length,
        remesas_diferencias: remesasDiscrepancies.length,
        recipients_count: authorizedUsers.length,
        recipients: sendResults,
        details: {
            pista: pistaDiscrepancies.map(p => ({
                estacion: p.estacion || p.empresa || p.titulo || 'Estación',
                diferencia: Number(p.diferencia !== undefined ? p.diferencia : (p.dif || 0))
            })),
            tienda: tiendaDiscrepancies.map(t => ({
                empresa: t.empresa || t.tienda_nombre || t.titulo || 'Tienda',
                diferencia: Number(t.dif !== undefined ? t.dif : (t.diferencia || 0))
            })),
            mermas: mermasAnomalas.map(m => ({
                estacion: m.estacion || m.empresa || m.titulo || 'Estación',
                producto: m.nombre_combustible || m.producto || m.tipo_combustible || 'Combustible',
                diferencia_galones: m.diferencia_galones,
                porcentaje_variacion: m.porcentaje_variacion
            }))
        }
    };
};

/**
 * Difusión de Alerta Gerencial Personalizada (Para n8n o Administradores)
 */
const broadcastCustomAlert = async ({ message, title = null, severity = 'alerta' }, customUsers = null) => {
    if (!message || !String(message).trim()) {
        throw new Error('El mensaje de la alerta es obligatorio');
    }

    let authorizedUsers = customUsers || [];
    if (!customUsers) {
        const db = getDb();
        if (db) {
            authorizedUsers = await fetchAuthorizedAlertUsers(db);
        }
    }

    const sevIcon = severity === 'danger' || severity === 'critico' ? '🚨' : (severity === 'info' ? 'ℹ️' : '⚠️');
    const headerTitle = title ? escapeHtml(title) : 'COMUNICADO GERENCIAL SIPE';

    let formattedMsg = `${sevIcon} <b>${headerTitle}</b>\n`;
    formattedMsg += `📅 <b>Fecha:</b> ${toDisplayDate(getDateStr(0))}\n`;
    formattedMsg += `━━━━━━━━━━━━━━━━━━━━━\n\n`;
    formattedMsg += `${escapeHtml(message)}\n\n`;
    formattedMsg += `<i>Mensaje emitido vía SIPE Automation</i>`;

    const sendResults = [];
    for (const user of authorizedUsers) {
        try {
            await sendTelegramMessage(user.telegram_user_id, formattedMsg);
            await logTelegramQuery(
                user.telegram_user_id,
                'BROADCAST_CUSTOM_ALERT',
                message.slice(0, 200),
                1
            );
            sendResults.push({
                telegram_user_id: user.telegram_user_id,
                name: `${user.first_name || ''} ${user.last_name || ''}`.trim() || user.telegram_username,
                status: 'sent'
            });
        } catch (err) {
            sendResults.push({
                telegram_user_id: user.telegram_user_id,
                name: `${user.first_name || ''} ${user.last_name || ''}`.trim() || user.telegram_username,
                status: 'failed',
                error: err.message
            });
        }
    }

    if (authorizedUsers.length === 0) {
        await logTelegramQuery(
            'SYSTEM',
            'BROADCAST_CUSTOM_ALERT',
            `Alerta broadcast emitida sin destinatarios con permiso_alertas activo: ${message.slice(0, 100)}`,
            0
        );
    }

    return {
        ok: true,
        recipients_count: authorizedUsers.length,
        recipients: sendResults,
        message: 'Alerta broadcast procesada con éxito'
    };
};

module.exports = {
    getDiscrepancyInlineMarkup,
    formatDiscrepancyAlertMessage,
    fetchAuthorizedAlertUsers,
    broadcastDiscrepancyAlerts,
    broadcastCustomAlert
};

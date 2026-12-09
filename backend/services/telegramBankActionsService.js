const dbModule = require('../db');
const getDb = (...args) => dbModule.getDb(...args);
const withTransaction = (...args) => dbModule.withTransaction(...args);
const {
    round2,
    parseStrictDBDate,
    classifyCheckAging,
    recordBankAudit
} = require('./bancosIntegrityService');
const {
    escapeHtml,
    moneyFmt,
    toDisplayDate,
    getDateStr
} = require('./telegramTextAndDates');
const { getRealtimeIo } = require('./mibotNotifierService');

/**
 * Verifica de forma fail-closed si el usuario de Telegram puede aprobar/rechazar
 * reaperturas de períodos de conciliación bancaria en SIPE Admin.
 */
function canUserApproveBankReapertura(effectivePerms) {
    if (!effectivePerms) return false;
    if (effectivePerms.isAdmin) return true;
    const linked = effectivePerms.linkedUser;
    if (!linked) return false;
    if (Number(linked.role_id) === 1) return true;
    const perms = Array.isArray(linked.permissions) ? linked.permissions : [];
    return perms.includes('approve_reapertura_conciliacion');
}

/**
 * Consulta cheques vigentes en tránsito con más de 180 días de antigüedad,
 * agrupados por cuenta bancaria para resumen ejecutivo en Telegram.
 */
async function getChequesVencidosData(dbOverride = null, todayOverride = null) {
    const db = dbOverride || getDb();
    const todayStr = todayOverride || getDateStr(0);
    if (!db || typeof db.query !== 'function') {
        return { fecha: todayStr, total_cheques: 0, total_monto: 0, cuentas: [], top_cheques: [] };
    }

    try {
        const [rows] = await db.query(`
            SELECT ch.id, ch.cuenta_bancaria_id, ch.cheque, ch.fecha, ch.valor, ch.a_nombre,
                   c.nombre AS cuenta_nombre, c.numero AS cuenta_numero,
                   b.descripcion AS banco_nombre, e.nombre AS empresa_nombre
            FROM cheques ch
            LEFT JOIN cuentas_bancarias c ON c.id = ch.cuenta_bancaria_id
            LEFT JOIN bancos b ON b.id = c.banco_id
            LEFT JOIN empresas e ON e.id = c.empresa_id
            WHERE ch.deleted_at IS NULL
              AND COALESCE(ch.cheque_anulado, 0) = 0
              AND COALESCE(ch.es_reservado, 0) = 0
              AND COALESCE(ch.fue_noemitido, 0) = 0
              AND ch.fecha_aplicado IS NULL
              AND ch.fecha IS NOT NULL
            ORDER BY ch.fecha ASC
            LIMIT 2500
        `);

        const byAccount = new Map();
        const expiredList = [];
        for (const r of (rows || [])) {
            const aging = classifyCheckAging(r.fecha, todayStr);
            if (!aging || !aging.caduco) continue;
            const checkDays = Number(aging.dias ?? aging.dias_circulacion ?? 0);
            const cid = Number(r.cuenta_bancaria_id);
            const valor = round2(r.valor || 0);
            const fYmd = parseStrictDBDate(r.fecha) || '';
            expiredList.push({
                id: r.id,
                cheque: r.cheque || String(r.id),
                fecha: fYmd,
                days: checkDays,
                valor,
                beneficiario: r.a_nombre || 'Sin beneficiario',
                cuenta_nombre: r.cuenta_nombre || cLabel(r),
                banco_nombre: r.banco_nombre || 'Banco'
            });
            if (!byAccount.has(cid)) {
                byAccount.set(cid, {
                    cuenta_bancaria_id: cid,
                    banco_nombre: r.banco_nombre || 'Banco',
                    cuenta_nombre: r.cuenta_nombre || '',
                    cuenta_numero: r.cuenta_numero || '',
                    empresa_nombre: r.empresa_nombre || '',
                    count: 0,
                    total_monto: 0,
                    oldest_fecha: fYmd,
                    max_days: checkDays
                });
            }
            const grp = byAccount.get(cid);
            grp.count += 1;
            grp.total_monto = round2(grp.total_monto + valor);
            if (fYmd && (!grp.oldest_fecha || fYmd < grp.oldest_fecha)) grp.oldest_fecha = fYmd;
            if (checkDays > grp.max_days) grp.max_days = checkDays;
        }

        const cuentas = [...byAccount.values()].sort((a, b) => b.total_monto - a.total_monto || b.count - a.count);
        const totalMonto = round2(cuentas.reduce((s, c) => s + c.total_monto, 0));
        const totalCheques = cuentas.reduce((s, c) => s + c.count, 0);

        return {
            fecha: todayStr,
            total_cheques: totalCheques,
            total_monto: totalMonto,
            cuentas,
            top_cheques: expiredList.slice(0, 8)
        };
    } catch (err) {
        console.warn('[TelegramBankActions] Error consultando cheques vencidos:', err.message);
        return { fecha: todayStr, total_cheques: 0, total_monto: 0, cuentas: [], top_cheques: [] };
    }
}

function cLabel(r) {
    return `${r.banco_nombre || 'Banco'} ${r.cuenta_numero || ''}`.trim();
}

function formatChequesVencidosMessage(data = {}) {
    let msg = `⚠️ <b>CHEQUES EN TRÁNSITO VENCIDOS (&gt;180 DÍAS)</b>\n`;
    msg += `📅 <b>Corte:</b> ${toDisplayDate(data.fecha || getDateStr(0))}\n`;
    msg += `━━━━━━━━━━━━━━━━━━━━━\n`;

    if (!data.total_cheques) {
        msg += `✅ <i>No hay cheques vigentes en tránsito mayores a 180 días.</i>\n`;
        return msg;
    }

    msg += `🧾 <b>Total Vencidos:</b> <b>${Number(data.total_cheques)}</b> cheques · <code>${moneyFmt(data.total_monto)}</code>\n\n`;
    msg += `🏦 <b>POR CUENTA BANCARIA (Top 8):</b>\n`;
    (data.cuentas || []).slice(0, 8).forEach((c, idx) => {
        msg += `${idx + 1}. <b>${escapeHtml(c.cuenta_nombre || c.banco_nombre)}</b>`;
        if (c.cuenta_numero) msg += ` <code>#${escapeHtml(c.cuenta_numero)}</code>`;
        msg += `\n   └ ${c.count} chq · <b>${moneyFmt(c.total_monto)}</b> (máx ${c.max_days}d)\n`;
    });

    if (Array.isArray(data.top_cheques) && data.top_cheques.length > 0) {
        msg += `\n🕰️ <b>MÁS ANTIGUOS:</b>\n`;
        data.top_cheques.slice(0, 5).forEach((ch) => {
            msg += `• <code>#${escapeHtml(ch.cheque)}</code> (${toDisplayDate(ch.fecha)}, ${ch.days}d) · <b>${moneyFmt(ch.valor)}</b> — ${escapeHtml(ch.beneficiario).slice(0, 35)}\n`;
        });
    }

    msg += `\n<i>SIPE Admin • Control Bancario</i>`;
    return msg;
}

/**
 * Lista solicitudes pendientes de reapertura de períodos de conciliación bancaria.
 */
async function getPendingReaperturasData(dbOverride = null) {
    const db = dbOverride || getDb();
    if (!db || typeof db.query !== 'function') return [];
    try {
        const [rows] = await db.query(`
            SELECT r.id, r.periodo_id, r.cuenta_bancaria_id, r.fecha_corte, r.estado,
                   r.motivo_solicitud, r.solicitado_por_nombre, r.solicitado_at,
                   c.nombre AS cuenta_nombre, c.numero AS cuenta_numero,
                   b.descripcion AS banco_nombre
            FROM conciliacion_reapertura_solicitudes r
            LEFT JOIN cuentas_bancarias c ON c.id = r.cuenta_bancaria_id
            LEFT JOIN bancos b ON b.id = c.banco_id
            WHERE r.estado = 'PENDIENTE'
            ORDER BY r.solicitado_at ASC, r.id ASC
            LIMIT 10
        `);
        return rows || [];
    } catch (err) {
        console.warn('[TelegramBankActions] Error consultando reaperturas pendientes:', err.message);
        return [];
    }
}

function formatPendingReaperturasMessage(rows = []) {
    let msg = `🔓 <b>REAPERTURAS DE CONCILIACIÓN PENDIENTES</b>\n`;
    msg += `━━━━━━━━━━━━━━━━━━━━━\n`;

    if (!rows || rows.length === 0) {
        msg += `✅ <i>No hay solicitudes de reapertura pendientes de aprobación.</i>\n`;
        return msg;
    }

    rows.forEach((r) => {
        const fechaCorte = toDisplayDate(parseStrictDBDate(r.fecha_corte) || r.fecha_corte);
        msg += `\n📌 <b>Solicitud #${r.id}</b> · Período al <b>${fechaCorte}</b>\n`;
        msg += `   • 🏦 <b>Cuenta:</b> ${escapeHtml(r.cuenta_nombre || r.banco_nombre || `Cuenta #${r.cuenta_bancaria_id}`)}`;
        if (r.cuenta_numero) msg += ` (<code>${escapeHtml(r.cuenta_numero)}</code>)`;
        msg += `\n   • 👤 <b>Solicita:</b> ${escapeHtml(r.solicitado_por_nombre || 'Usuario')}\n`;
        if (r.motivo_solicitud) {
            msg += `   • 📝 <b>Motivo:</b> ${escapeHtml(String(r.motivo_solicitud).slice(0, 140))}\n`;
        }
    });

    msg += `\n<i>SIPE Admin • Gobernanza Bancaria</i>`;
    return msg;
}

function getReaperturasInlineMarkup(rows = [], canApprove = false) {
    const inline_keyboard = [];
    if (canApprove && Array.isArray(rows) && rows.length > 0) {
        rows.slice(0, 4).forEach((r) => {
            inline_keyboard.push([
                { text: `✅ Aprobar #${r.id}`, callback_data: `tg_bank:reap:ok:${r.id}` },
                { text: `❌ Rechazar #${r.id}`, callback_data: `tg_bank:reap:no:${r.id}` }
            ]);
        });
    }
    inline_keyboard.push([
        { text: '🔄 Actualizar', callback_data: 'tg_bank:reap:list' },
        { text: '⚠️ Cheques >180d', callback_data: 'tg_bank:vencidos' }
    ]);
    return { inline_keyboard };
}

/**
 * Resuelve (APROBAR o RECHAZAR) una solicitud de reapertura de período desde Telegram.
 */
async function resolveReaperturaFromTelegram({
    db = null,
    io = null,
    solicitudId,
    decision,
    user,
    effectivePerms
}) {
    if (!canUserApproveBankReapertura(effectivePerms)) {
        return {
            ok: false,
            status: 403,
            message: 'No tienes permiso (approve_reapertura_conciliacion) para resolver reaperturas.'
        };
    }

    const idNum = parseInt(solicitudId, 10);
    const accionNorm = String(decision || '').toUpperCase();
    if (!Number.isInteger(idNum) || idNum <= 0 || (accionNorm !== 'APROBAR' && accionNorm !== 'RECHAZAR')) {
        return { ok: false, status: 400, message: 'Solicitud o decisión inválida.' };
    }

    const actorId = effectivePerms?.linkedUser?.id ? Number(effectivePerms.linkedUser.id) : (user?.user_id ? Number(user.user_id) : null);
    const actorNombre = (effectivePerms?.linkedUser?.nombre || `${user?.first_name || ''} ${user?.last_name || ''}`.trim() || user?.telegram_username || 'Aprobador Telegram').slice(0, 150);

    const runTx = async (conn) => {
        const [[sol]] = await conn.query(
            'SELECT * FROM conciliacion_reapertura_solicitudes WHERE id = ? FOR UPDATE',
            [idNum]
        );
        if (!sol) {
            return { ok: false, status: 404, message: `Solicitud #${idNum} no encontrada.` };
        }
        if (sol.estado !== 'PENDIENTE') {
            return { ok: false, status: 409, message: `La solicitud #${idNum} ya fue resuelta (${sol.estado}).` };
        }

        const nuevoEstado = accionNorm === 'APROBAR' ? 'APROBADA' : 'RECHAZADA';
        await conn.query(
            `UPDATE conciliacion_reapertura_solicitudes
             SET estado = ?, resuelto_by = ?, resuelto_por_nombre = ?, resuelto_at = NOW(), comentario_resolucion = ?
             WHERE id = ?`,
            [nuevoEstado, actorId, actorNombre, `${accionNorm} vía Telegram por ${actorNombre}`, idNum]
        );

        if (accionNorm === 'APROBAR') {
            await conn.query(
                `UPDATE conciliacion_periodos
                 SET estado = 'REABIERTO', reabierto_by = ?, reabierto_por_nombre = ?, reabierto_at = NOW(), motivo_reapertura = ?
                 WHERE id = ?`,
                [actorId, actorNombre, sol.motivo_solicitud || 'Reapertura aprobada vía Telegram', sol.periodo_id]
            );
        }

        await recordBankAudit(conn, {
            cuentaBancariaId: sol.cuenta_bancaria_id,
            entidad: 'conciliacion_reapertura',
            entidadId: idNum,
            accion: accionNorm === 'APROBAR' ? 'APROBAR_REAPERTURA_TELEGRAM' : 'RECHAZAR_REAPERTURA_TELEGRAM',
            user: { id: actorId, username: user?.telegram_username || actorNombre, nombre: actorNombre },
            before: { estado: 'PENDIENTE', periodo_id: sol.periodo_id },
            after: { estado: nuevoEstado, periodo_estado: accionNorm === 'APROBAR' ? 'REABIERTO' : 'CERRADO' }
        });

        return {
            ok: true,
            solicitudId: idNum,
            periodoId: sol.periodo_id,
            cuentaBancariaId: sol.cuenta_bancaria_id,
            fechaCorte: parseStrictDBDate(sol.fecha_corte) || sol.fecha_corte,
            estado: nuevoEstado,
            actorNombre
        };
    };

    let result;
    if (db && typeof db.query === 'function' && db !== getDb()) {
        // Test mock path
        result = await runTx(db);
    } else {
        result = await withTransaction(runTx);
    }

    if (result?.ok) {
        const activeIo = io || getRealtimeIo();
        if (activeIo && typeof activeIo.emit === 'function') {
            try {
                activeIo.emit('conciliacion_updated', {
                    cuenta_bancaria_id: result.cuentaBancariaId,
                    accion: result.estado === 'APROBADA' ? 'REAPERTURA_APROBADA' : 'REAPERTURA_RECHAZADA'
                });
            } catch (_) { /* noop */ }
        }
    }

    return result;
}

/**
 * Enrutador de callbacks `tg_bank:*` para consultas ejecutivas y aprobaciones bancarias.
 */
async function handleBankActionsCallback({
    db = null,
    io = null,
    cq,
    user,
    effectivePerms,
    transport = {}
}) {
    const data = String(cq?.data || '');
    if (!data.startsWith('tg_bank:')) return false;

    const activeDb = db || getDb();
    const chatId = cq.message?.chat?.id;
    const messageId = cq.message?.message_id;
    const answerFn = transport.answerCallbackQuery || (async () => {});
    const sendFn = transport.sendTelegramMessage || (async () => {});
    const editMarkupFn = transport.editMessageReplyMarkup || (async () => {});

    const canSeeBanks = Boolean(effectivePerms?.isAdmin || effectivePerms?.saldos_banco || effectivePerms?.saldos_chequera || effectivePerms?.alertas);
    if (!canSeeBanks) {
        await answerFn(cq.id, '⛔ Sin permisos bancarios asignados.', true);
        return true;
    }

    if (data === 'tg_bank:vencidos') {
        await answerFn(cq.id, '⚠️ Consultando cheques >180 días...');
        const resData = await getChequesVencidosData(activeDb);
        await sendFn(chatId, formatChequesVencidosMessage(resData), {
            inline_keyboard: [[
                { text: '🏦 Saldos Bancos', callback_data: 'menu_act:bancos' },
                { text: '🔓 Reaperturas', callback_data: 'tg_bank:reap:list' }
            ]]
        });
        return true;
    }

    if (data === 'tg_bank:reap:list') {
        await answerFn(cq.id, '🔓 Consultando reaperturas pendientes...');
        const rows = await getPendingReaperturasData(activeDb);
        const canApprove = canUserApproveBankReapertura(effectivePerms);
        await sendFn(chatId, formatPendingReaperturasMessage(rows), getReaperturasInlineMarkup(rows, canApprove));
        return true;
    }

    const resolveMatch = data.match(/^tg_bank:reap:(ok|no):(\d+)$/);
    if (resolveMatch) {
        const decision = resolveMatch[1] === 'ok' ? 'APROBAR' : 'RECHAZAR';
        const solId = Number(resolveMatch[2]);
        const res = await resolveReaperturaFromTelegram({
            db: activeDb,
            io,
            solicitudId: solId,
            decision,
            user,
            effectivePerms
        });
        if (!res.ok) {
            await answerFn(cq.id, `⛔ ${res.message}`, true);
            return true;
        }
        await answerFn(cq.id, decision === 'APROBAR' ? `✅ Reapertura #${solId} aprobada` : `❌ Reapertura #${solId} rechazada`);
        if (chatId && messageId) {
            await editMarkupFn(chatId, messageId, {
                inline_keyboard: [[{
                    text: decision === 'APROBAR' ? `✅ Solicitud #${solId} Aprobada` : `❌ Solicitud #${solId} Rechazada`,
                    callback_data: 'noop'
                }]]
            }).catch(() => {});
        }
        const statusMsg = decision === 'APROBAR'
            ? `✅ <b>Reapertura #${solId} Aprobada</b>\n📅 Período al ${toDisplayDate(res.fechaCorte)} reabierto por <b>${escapeHtml(res.actorNombre)}</b>.`
            : `❌ <b>Reapertura #${solId} Rechazada</b>\n📅 Período al ${toDisplayDate(res.fechaCorte)} permanece cerrado (${escapeHtml(res.actorNombre)}).`;
        await sendFn(chatId, statusMsg, {
            inline_keyboard: [[{ text: '🔓 Ver Pendientes', callback_data: 'tg_bank:reap:list' }]]
        });
        return true;
    }

    return false;
}

module.exports = {
    canUserApproveBankReapertura,
    getChequesVencidosData,
    formatChequesVencidosMessage,
    getPendingReaperturasData,
    formatPendingReaperturasMessage,
    getReaperturasInlineMarkup,
    resolveReaperturaFromTelegram,
    handleBankActionsCallback
};

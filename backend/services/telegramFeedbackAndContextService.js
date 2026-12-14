const dbModule = require('../db');
const getDb = (...args) => dbModule.getDb(...args);

const {
    escapeHtml,
    toDisplayDate
} = require('./telegramTextAndDates');

const { sendTelegramMessage } = require('./telegramTransportService');
const {
    shouldSkipLiveTestDbWrite,
    saveTelegramSession,
    loadTelegramSession,
    deleteTelegramSession
} = require('./telegramSessionStore');
const { pruneProductivityWizards } = require('./telegramProductivityService');
const { prunePendingReceiptPayments } = require('./telegramReceiptPaymentService');
const {
    registerScheduler,
    recordSchedulerRun,
    markSchedulerStopped
} = require('../utils/schedulerRegistry');

/**
 * Mapa en memoria para seguimiento de comentarios de mejora pendientes por usuario
 * key: telegramUserId (string) -> { feedbackId, timestamp }
 */
const pendingFeedbackUsers = new Map();

/**
 * Memoria de contexto conversacional multi-turno por usuario
 * TTL: 20 minutos
 * key: telegram_user_id (string) -> {
 *   lastStationId, lastStationName, lastDate, lastProduct, lastTopic,
 *   lastPeriod, lastHourReport, lastSolarReport, history: [], updatedAt
 * }
 */
const userConversationContext = new Map();
const CONVERSATION_CONTEXT_TTL = 20 * 60 * 1000; // 20 minutos

const getUserConversationContext = (userId) => {
    if (!userId) return null;
    const key = String(userId);
    const entry = userConversationContext.get(key);
    if (!entry) return null;
    if (Date.now() - (entry.updatedAt || 0) > CONVERSATION_CONTEXT_TTL) {
        userConversationContext.delete(key);
        return null;
    }
    return entry;
};

const setUserConversationContext = (userId, updates = {}) => {
    if (!userId) return null;
    const key = String(userId);
    const existing = getUserConversationContext(userId) || {
        lastStationId: null,
        lastStationName: null,
        lastDate: null,
        lastProduct: null,
        lastTopic: null,
        lastPeriod: null,
        lastMonth: null,
        lastYear: null,
        lastHourReport: null,
        lastSolarReport: null,
        history: []
    };

    const newHistory = Array.isArray(existing.history) ? [...existing.history] : [];
    if (updates.query) {
        newHistory.push({
            query: updates.query,
            timestamp: Date.now(),
            topic: updates.lastTopic || existing.lastTopic || 'general'
        });
        if (newHistory.length > 20) newHistory.shift();
    }

    const merged = {
        lastStationId: updates.lastStationId !== undefined ? updates.lastStationId : existing.lastStationId,
        lastStationName: updates.lastStationName !== undefined ? updates.lastStationName : existing.lastStationName,
        lastDate: updates.lastDate !== undefined ? updates.lastDate : existing.lastDate,
        lastProduct: updates.lastProduct !== undefined ? updates.lastProduct : existing.lastProduct,
        lastTopic: updates.lastTopic !== undefined ? updates.lastTopic : existing.lastTopic,
        lastPeriod: updates.lastPeriod !== undefined ? updates.lastPeriod : existing.lastPeriod,
        lastMonth: updates.lastMonth !== undefined ? updates.lastMonth : existing.lastMonth,
        lastYear: updates.lastYear !== undefined ? updates.lastYear : existing.lastYear,
        lastHourReport: updates.lastHourReport !== undefined ? updates.lastHourReport : existing.lastHourReport,
        lastSolarReport: updates.lastSolarReport !== undefined ? updates.lastSolarReport : existing.lastSolarReport,
        history: newHistory,
        updatedAt: Date.now()
    };

    userConversationContext.set(key, merged);
    saveTelegramSession('context', key, merged, CONVERSATION_CONTEXT_TTL).catch(() => {});
    return merged;
};

const clearUserConversationContext = (userId) => {
    if (!userId) return;
    const key = String(userId);
    userConversationContext.delete(key);
    deleteTelegramSession('context', key).catch(() => {});
};

const hydrateUserConversationContext = async (userId) => {
    if (!userId) return null;
    const existing = getUserConversationContext(userId);
    if (existing) return existing;
    const key = String(userId);
    const persisted = await loadTelegramSession('context', key).catch(() => null);
    if (persisted && typeof persisted === 'object') {
        const restored = { ...persisted, updatedAt: Date.now() };
        userConversationContext.set(key, restored);
        return restored;
    }
    return null;
};

/**
 * Mapa en memoria para el modo de justificación interactiva de descuadres
 * key: telegram_user_id (string) -> { date, stationId, stationName, timestamp }
 */
const pendingAlertJustifications = new Map();
const PENDING_ACTION_TTL_MS = 30 * 60 * 1000; // 30 minutos
const MAX_BOT_MAP_ENTRIES = 500;
const BOT_MEMORY_SWEEP_INTERVAL_MS = 15 * 60 * 1000; // 15 minutos
let memorySweeperInterval = null;

function pruneTimedMap(map, ttlMs, tsField = 'timestamp', maxEntries = MAX_BOT_MAP_ENTRIES, nowMs = Date.now()) {
    let removed = 0;
    for (const [key, entry] of map.entries()) {
        const ts = entry && typeof entry === 'object' ? (entry[tsField] || entry.updatedAt || entry.timestamp || 0) : 0;
        if (nowMs - ts > ttlMs) {
            map.delete(key);
            removed += 1;
        }
    }
    const cap = Math.max(1, Number(maxEntries) || MAX_BOT_MAP_ENTRIES);
    while (map.size > cap) {
        const oldestKey = map.keys().next().value;
        if (oldestKey === undefined) break;
        map.delete(oldestKey);
        removed += 1;
    }
    return removed;
}

const pruneBotMemoryMaps = (maxEntries = MAX_BOT_MAP_ENTRIES) => {
    const now = Date.now();
    const removedContext = pruneTimedMap(userConversationContext, CONVERSATION_CONTEXT_TTL, 'updatedAt', maxEntries, now);
    const removedFeedback = pruneTimedMap(pendingFeedbackUsers, PENDING_ACTION_TTL_MS, 'timestamp', maxEntries, now);
    const removedJustifications = pruneTimedMap(pendingAlertJustifications, PENDING_ACTION_TTL_MS, 'timestamp', maxEntries, now);
    const removedWizards = typeof pruneProductivityWizards === 'function' ? pruneProductivityWizards(maxEntries) : 0;
    const removedReceipts = typeof prunePendingReceiptPayments === 'function' ? prunePendingReceiptPayments(Math.min(150, maxEntries)) : 0;
    return {
        removedContext,
        removedFeedback,
        removedJustifications,
        removedWizards,
        removedReceipts,
        totalRemoved: removedContext + removedFeedback + removedJustifications + removedWizards + removedReceipts
    };
};

const startBotMemorySweeper = () => {
    if (process.env.NODE_ENV === 'test' || memorySweeperInterval) return;
    registerScheduler('botMemorySweeper', {
        cronExpression: `interval:${Math.round(BOT_MEMORY_SWEEP_INTERVAL_MS / 1000)}s`,
        timezone: 'America/El_Salvador',
        status: 'running'
    });
    memorySweeperInterval = setInterval(() => {
        const startedAt = Date.now();
        try {
            const stats = pruneBotMemoryMaps(MAX_BOT_MAP_ENTRIES);
            recordSchedulerRun('botMemorySweeper', {
                ok: true,
                durationMs: Date.now() - startedAt,
                details: stats
            });
        } catch (err) {
            // Ignorar errores transitorios en limpieza periódica
            recordSchedulerRun('botMemorySweeper', {
                ok: false,
                durationMs: Date.now() - startedAt,
                error: err
            });
        }
    }, BOT_MEMORY_SWEEP_INTERVAL_MS);
    if (memorySweeperInterval && typeof memorySweeperInterval.unref === 'function') {
        memorySweeperInterval.unref();
    }
};

const stopBotMemorySweeper = () => {
    if (memorySweeperInterval) {
        clearInterval(memorySweeperInterval);
        memorySweeperInterval = null;
    }
    markSchedulerStopped('botMemorySweeper');
};

/**
 * Registrar en bitácora de consultas de Telegram
 */
const logTelegramQuery = async (telegramUserId, comando, consulta, autorizado = 1, meta = {}) => {
    try {
        const db = getDb();
        if (!db || shouldSkipLiveTestDbWrite(db)) return;
        const { intent = null, engine = null, durationMs = null } = meta || {};
        const normIntent = intent ? String(intent).slice(0, 64) : null;
        const normEngine = engine ? String(engine).slice(0, 32) : null;
        const normDuration = Number.isFinite(Number(durationMs)) ? Math.max(0, Math.round(Number(durationMs))) : null;
        const params7 = [
            String(telegramUserId),
            String(comando).slice(0, 100),
            String(consulta || '').slice(0, 250),
            autorizado ? 1 : 0,
            normIntent,
            normEngine,
            normDuration
        ];
        try {
            await db.query(
                'INSERT INTO telegram_bitacora (telegram_user_id, comando, consulta, autorizado, intent, engine, duration_ms) VALUES (?, ?, ?, ?, ?, ?, ?)',
                params7
            );
        } catch (colErr) {
            const isMissingCol = colErr?.code === 'ER_BAD_FIELD_ERROR' || colErr?.errno === 1054 || /Unknown column/i.test(String(colErr?.message || ''));
            if (!isMissingCol) throw colErr;
            await db.query(
                'INSERT INTO telegram_bitacora (telegram_user_id, comando, consulta, autorizado) VALUES (?, ?, ?, ?)',
                params7.slice(0, 4)
            );
        }
    } catch (e) {
        console.warn('[TelegramBot] No se pudo guardar bitácora de telegram:', e.message);
    }
};

/**
 * Registrar un nuevo evento de consulta para retroalimentación en telegram_feedback
 */
const createFeedbackEntry = async ({
    telegramUserId,
    telegramUsername = null,
    firstName = null,
    chatId,
    mensajeId = null,
    consultaOriginal,
    respuestaResumen = null,
    calificacion = 'PENDIENTE'
}) => {
    try {
        const db = getDb();
        if (!db) return null;

        const [res] = await db.query(
            `INSERT INTO telegram_feedback 
             (telegram_user_id, telegram_username, first_name, chat_id, mensaje_id, consulta_original, respuesta_resumen, calificacion, estado)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ABIERTO')`,
            [
                String(telegramUserId),
                telegramUsername || null,
                firstName || null,
                String(chatId),
                mensajeId ? String(mensajeId) : null,
                String(consultaOriginal || ''),
                respuestaResumen ? String(respuestaResumen).substring(0, 1000) : null,
                calificacion
            ]
        );
        return res?.insertId || null;
    } catch (err) {
        console.error('[TelegramBot] Error al registrar feedback:', err.message);
        return null;
    }
};

/**
 * Generar markup de teclado inline para calificar la respuesta (Sí / No)
 */
const getFeedbackInlineMarkup = (feedbackId) => {
    if (!feedbackId) return null;
    return {
        inline_keyboard: [
            [
                { text: '👍 Sí', callback_data: `fb_ok:${feedbackId}` },
                { text: '👎 No', callback_data: `fb_no:${feedbackId}` }
            ]
        ]
    };
};

const getVentasFollowupMarkup = () => ({
    inline_keyboard: [[
        { text: '📅 Ayer', callback_data: 'tg_ctx:ventas_ayer' },
        { text: '📈 Mes actual', callback_data: 'tg_ctx:ventas_mes' },
        { text: '📄 PDF', callback_data: 'tg_ctx:ventas_pdf' }
    ]]
});

const getBancosFollowupMarkup = () => ({
    inline_keyboard: [[
        { text: '⚠️ Cheques >180d', callback_data: 'tg_bank:vencidos' },
        { text: '🔓 Reaperturas', callback_data: 'tg_bank:reap:list' }
    ]]
});

/**
 * Enviar mensaje con botones interactivos de retroalimentación (Sí / No)
 */
const sendTelegramResponseWithFeedback = async (chatId, text, { user, query, responseSummary = null, reply_markup = null, skipFeedback = false }) => {
    let feedbackId = null;
    if (!skipFeedback) {
        try {
            const plainBody = String(text || '')
                .replace(/<[^>]+>/g, ' ')
                .replace(/[ \t]+/g, ' ')
                .replace(/\n{3,}/g, '\n\n')
                .trim();
            const richSummary = responseSummary && plainBody && !plainBody.includes(responseSummary)
                ? `[${responseSummary}] ${plainBody}`.substring(0, 980)
                : (plainBody || responseSummary || '').substring(0, 980);

            feedbackId = await createFeedbackEntry({
                telegramUserId: user?.telegram_user_id || chatId,
                telegramUsername: user?.telegram_username,
                firstName: user?.first_name,
                chatId,
                consultaOriginal: query || 'Consulta directa',
                respuestaResumen: richSummary,
                calificacion: 'PENDIENTE'
            });
        } catch (fbErr) {
            console.error('[TelegramBot] Error al preparar feedback:', fbErr.message);
        }
    }

    let finalMarkup = null;
    let finalText = text;
    const extraRows = (reply_markup && reply_markup.inline_keyboard) ? reply_markup.inline_keyboard : [];

    if (!skipFeedback && feedbackId) {
        finalText = `${text}\n\n<i>¿Contesté bien a tu pregunta?</i>`;
        const fbRows = [
            [
                { text: '👍 Sí', callback_data: `fb_ok:${feedbackId}` },
                { text: '👎 No', callback_data: `fb_no:${feedbackId}` }
            ]
        ];
        finalMarkup = {
            inline_keyboard: [...extraRows, ...fbRows]
        };
    } else if (extraRows.length > 0) {
        finalMarkup = { inline_keyboard: extraRows };
    } else {
        finalMarkup = undefined;
    }

    const sent = await sendTelegramMessage(chatId, finalText, finalMarkup);

    if (sent?.message_id && feedbackId) {
        try {
            const db = getDb();
            if (db) {
                await db.query('UPDATE telegram_feedback SET mensaje_id = ? WHERE id = ?', [
                    String(sent.message_id),
                    feedbackId
                ]);
            }
        } catch (_) {
            // Silenciosamente ignorar fallo de actualización de mensaje_id
        }
    }

    return sent;
};

/**
 * Obtener estadísticas consolidadas de satisfacción y retroalimentación del bot
 */
const getFeedbackStats = async () => {
    try {
        const db = getDb();
        if (!db) {
            return {
                total: 0,
                utiles: 0,
                no_utiles: 0,
                pendientes: 0,
                con_comentarios: 0,
                tasa_satisfaccion: 100.0
            };
        }

        const [rows] = await db.query(`
            SELECT 
                COUNT(*) as total,
                SUM(CASE WHEN calificacion = 'UTIL' THEN 1 ELSE 0 END) as utiles,
                SUM(CASE WHEN calificacion = 'NO_UTIL' THEN 1 ELSE 0 END) as no_utiles,
                SUM(CASE WHEN calificacion = 'PENDIENTE' THEN 1 ELSE 0 END) as pendientes,
                SUM(CASE WHEN comentario_mejora IS NOT NULL AND TRIM(comentario_mejora) != '' THEN 1 ELSE 0 END) as con_comentarios
            FROM telegram_feedback
        `);

        const r = rows?.[0] || {};
        const total = Number(r.total || 0);
        const utiles = Number(r.utiles || 0);
        const no_utiles = Number(r.no_utiles || 0);
        const evaluados = utiles + no_utiles;
        const tasa = evaluados > 0 ? Number(((utiles / evaluados) * 100).toFixed(1)) : 100.0;

        return {
            total,
            utiles,
            no_utiles,
            pendientes: Number(r.pendientes || 0),
            con_comentarios: Number(r.con_comentarios || 0),
            tasa_satisfaccion: tasa
        };
    } catch (err) {
        console.error('[TelegramBot] Error al obtener estadísticas de feedback:', err);
        return {
            total: 0,
            utiles: 0,
            no_utiles: 0,
            pendientes: 0,
            con_comentarios: 0,
            tasa_satisfaccion: 100.0
        };
    }
};

/**
 * Obtener listado de registros de retroalimentación para mejora continua
 */
const getFeedbackList = async ({ limit = 50, offset = 0, estado = null, calificacion = null } = {}) => {
    try {
        const db = getDb();
        if (!db) return [];

        let sql = 'SELECT * FROM telegram_feedback WHERE 1=1';
        const params = [];

        if (estado) {
            sql += ' AND estado = ?';
            params.push(estado);
        }
        if (calificacion) {
            sql += ' AND calificacion = ?';
            params.push(calificacion);
        }

        sql += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';
        params.push(Number(limit) || 50, Number(offset) || 0);

        const [rows] = await db.query(sql, params);
        return rows || [];
    } catch (err) {
        console.error('[TelegramBot] Error al obtener listado de feedback:', err);
        return [];
    }
};

/**
 * Formatear lista de las últimas sugerencias/feedback para visualización de administradores
 */
const formatFeedbackListMessage = (feedbacks) => {
    let msg = `📬 <b>ÚLTIMAS 5 SUGERENCIAS Y FEEDBACK</b>\n`;
    msg += `━━━━━━━━━━━━━━━━━━━━━\n\n`;
    if (!feedbacks || feedbacks.length === 0) {
        msg += `<i>No hay sugerencias registradas en la bitácora actualmente.</i>`;
        return msg;
    }

    feedbacks.forEach((f, idx) => {
        const califIcon = f.calificacion === 'UTIL' ? '👍 Útil' : (f.calificacion === 'NO_UTIL' ? '👎 No útil' : '⏳ Pendiente');
        const estadoBadge = f.estado === 'COMPLETADO' ? '🟢 Completado' : (f.estado === 'ABIERTO' ? '🟡 Abierto' : `⚪ ${escapeHtml(f.estado || 'Pendiente')}`);
        const userLabel = escapeHtml(f.first_name || f.telegram_username || f.telegram_user_id || 'Usuario');
        const dStr = f.created_at ? toDisplayDate(new Date(f.created_at).toISOString().split('T')[0]) : '';

        msg += `<b>${idx + 1}. ${userLabel}</b> ${dStr ? `(${dStr})` : ''}\n`;
        msg += `   • <b>Calificación:</b> ${califIcon} | <b>Estado:</b> ${estadoBadge}\n`;
        if (f.consulta_original) {
            msg += `   • <b>Consulta:</b> <i>«${escapeHtml(f.consulta_original.substring(0, 80))}»</i>\n`;
        }
        if (f.comentario_mejora) {
            msg += `   • <b>Sugerencia:</b> 💡 <i>«${escapeHtml(f.comentario_mejora)}»</i>\n`;
        }
        msg += `\n`;
    });

    msg += `<i>Gestiona el ciclo completo de feedback desde SIPE Admin Web.</i>`;
    return msg;
};

module.exports = {
    CONVERSATION_CONTEXT_TTL,
    PENDING_ACTION_TTL_MS,
    MAX_BOT_MAP_ENTRIES,
    BOT_MEMORY_SWEEP_INTERVAL_MS,
    pendingFeedbackUsers,
    userConversationContext,
    pendingAlertJustifications,
    getUserConversationContext,
    setUserConversationContext,
    clearUserConversationContext,
    hydrateUserConversationContext,
    pruneTimedMap,
    pruneBotMemoryMaps,
    startBotMemorySweeper,
    stopBotMemorySweeper,
    logTelegramQuery,
    createFeedbackEntry,
    getFeedbackInlineMarkup,
    getVentasFollowupMarkup,
    getBancosFollowupMarkup,
    sendTelegramResponseWithFeedback,
    getFeedbackStats,
    getFeedbackList,
    formatFeedbackListMessage
};

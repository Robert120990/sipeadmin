const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const { getDb, getExternalDb } = require('../db');
const { authenticateToken, requirePermission } = require('../middleware/auth');
const { sendSafeError } = require('../utils/errorHandler');
const {
    ensureMibotSchema,
    getEligibleMibotRecipients,
    getEligibleSipeOnlyUsers,
    listMibotProgramaciones,
    createMibotProgramacion,
    dispatchMibotProgramacion,
    getMibotProgramacionById,
    normalizeScheduleDatetime,
    getElSalvadorNowSql,
    MIBOT_ESTADOS,
    setRealtimeIo
} = require('../services/mibotNotifierService');

router.use((req, _res, next) => {
    const io = req.app?.get('io') || req.io;
    if (io) setRealtimeIo(io);
    next();
});
const {
    getBotStatus,
    testTelegramConnection,
    restartTelegramBot,
    initTelegramBot,
    stopTelegramBot,
    sendTelegramMessage,
    broadcastDiscrepancyAlerts,
    broadcastCustomAlert,
    getFeedbackStats,
    getFeedbackList,
    handleIncomingMessage,
    handleCallbackQuery,
    isDuplicateTelegramUpdate,
    setTelegramWebhook,
    deleteTelegramWebhook,
    getTelegramWebhookInfo,
    getGeminiApiKey,
    sanitizeGeminiApiKey,
    ensureTelegramConfigSchema,
    setRuntimeGeminiApiKey,
    escapeHtml,
    resolveTelegramUser,
    getUserEffectivePermissions
} = require('../services/telegramBotService');
const { invalidateBotTokenCache, getBotToken } = require('../services/telegramTransportService');
const {
    getHealthDiagnostics,
    getErrors,
    clearErrors
} = require('../services/telegramAuditorService');
const {
    analyzeNegativeFeedbackBatch,
    generateImprovedResponseForFeedback
} = require('../services/telegramFeedbackEvaluator');

const telegramPerms = [
    '/dashboard/seguridad/telegram',
    'manage_telegram'
];

const mibotAccessPerms = [
    ...telegramPerms,
    'manage_recordatorios',
    '/dashboard/operaciones/recordatorios',
    'manage_tasks',
    '/dashboard/operaciones/tareas',
    '/dashboard/finanzas/resumen'
];

const safeCompareSecret = (a, b) => {
    if (!a || !b || typeof a !== 'string' || typeof b !== 'string') return false;
    const bufA = Buffer.from(a);
    const bufB = Buffer.from(b);
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
};

/**
 * POST /api/telegram/webhook
 * Endpoint público de alta velocidad para recepción de updates de Telegram vía Webhook HTTPS (<40ms).
 * Responde inmediatamente con HTTP 200 y despacha el procesamiento de forma asíncrona.
 */
router.post('/webhook', (req, res) => {
    // Verificación obligatoria de secret token con comparación constante en tiempo
    const secretHeader = req.headers['x-telegram-bot-api-secret-token'];
    const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
    const isTestRunner = process.env.NODE_ENV === 'test' || Boolean(process.env.NODE_TEST_CONTEXT);
    if (!expectedSecret && !isTestRunner) {
        return res.status(503).json({ error: 'TELEGRAM_WEBHOOK_SECRET no configurado en el servidor' });
    }
    if (expectedSecret && !safeCompareSecret(String(secretHeader || ''), String(expectedSecret))) {
        return res.status(403).json({ error: 'Secret token inválido' });
    }

    // 1. Inmediata respuesta HTTP 200 OK (< 5ms) para cumplir el SLA de Telegram (<40ms)
    res.sendStatus(200);

    // 2. Despacho asíncrono no bloqueante
    const update = req.body;
    if (!update || typeof update !== 'object') {
        return;
    }
    if (update.update_id !== undefined && isDuplicateTelegramUpdate(update.update_id)) {
        return;
    }

    setImmediate(async () => {
        try {
            if (update.message) {
                await handleIncomingMessage(update.message);
            } else if (update.callback_query) {
                await handleCallbackQuery(update.callback_query);
            }
        } catch (err) {
            console.error('[Telegram Webhook] Error procesando update asíncrono:', err.message);
        }
    });
});

/**
 * POST /api/telegram/webhook/set
 * Configurar Webhook HTTPS en Telegram API
 */
router.post('/webhook/set', authenticateToken, requirePermission(telegramPerms), async (req, res) => {
    try {
        const { webhook_url, url, secret_token, max_connections, drop_pending_updates } = req.body || {};
        const targetUrl = webhook_url || url;
        if (!targetUrl || typeof targetUrl !== 'string' || !targetUrl.startsWith('https://')) {
            return res.status(400).json({
                ok: false,
                message: 'La URL del webhook debe ser una URL HTTPS válida (ej. https://dominio.com/api/telegram/webhook).'
            });
        }

        const allowedHosts = String(process.env.ALLOWED_WEBHOOK_HOSTS || 'admin.sipesv.com')
            .split(',')
            .map((h) => h.trim().toLowerCase())
            .filter(Boolean);
        let parsedWebhookUrl;
        try {
            parsedWebhookUrl = new URL(targetUrl);
        } catch {
            return res.status(400).json({ ok: false, message: 'URL de webhook mal formada.' });
        }
        if (parsedWebhookUrl.protocol !== 'https:' || (allowedHosts.length > 0 && !allowedHosts.includes(parsedWebhookUrl.hostname.toLowerCase()))) {
            return res.status(400).json({
                ok: false,
                message: `Host de webhook no autorizado. Dominios permitidos: ${allowedHosts.join(', ')}`
            });
        }

        const effectiveSecret = secret_token || process.env.TELEGRAM_WEBHOOK_SECRET;
        const result = await setTelegramWebhook({
            url: targetUrl,
            secret_token: effectiveSecret,
            max_connections,
            drop_pending_updates
        });

        stopTelegramBot();

        res.json({
            ok: true,
            message: 'Webhook configurado correctamente en Telegram API',
            result
        });
    } catch (error) {
        sendSafeError(res, error, 'Error al configurar Telegram Webhook');
    }
});

/**
 * POST /api/telegram/webhook/delete
 * Eliminar Webhook de Telegram y volver a modo sondeo/polling
 */
router.post('/webhook/delete', authenticateToken, requirePermission(telegramPerms), async (req, res) => {
    try {
        const { drop_pending_updates } = req.body || {};
        const result = await deleteTelegramWebhook({ drop_pending_updates: Boolean(drop_pending_updates) });
        initTelegramBot(req.io || req.app?.get('io')).catch(() => {});
        res.json({
            ok: true,
            message: 'Webhook eliminado correctamente de Telegram API',
            result
        });
    } catch (error) {
        sendSafeError(res, error, 'Error al eliminar Telegram Webhook');
    }
});

/**
 * GET /api/telegram/webhook/info
 * Consultar estado actual del Webhook en Telegram API
 */
router.get('/webhook/info', authenticateToken, requirePermission(telegramPerms), async (req, res) => {
    try {
        const info = await getTelegramWebhookInfo();
        res.json({
            ok: true,
            info
        });
    } catch (error) {
        sendSafeError(res, error, 'Error al obtener información del Telegram Webhook');
    }
});

/**
 * GET /api/telegram/status
 * Estado de conectividad y sondeo del bot
 */
router.get('/status', authenticateToken, requirePermission(telegramPerms), async (req, res) => {
    try {
        const status = await getBotStatus();
        res.json(status);
    } catch (error) {
        sendSafeError(res, error, 'Error al obtener estado de Telegram Bot');
    }
});

/**
 * POST /api/telegram/test-connection
 * Probar conexión con Telegram API (getMe)
 */
router.post('/test-connection', authenticateToken, requirePermission(telegramPerms), async (req, res) => {
    try {
        const result = await testTelegramConnection();
        res.json({ ok: true, result });
    } catch (error) {
        sendSafeError(res, error, 'Error al probar conexión con Telegram');
    }
});

/**
 * POST /api/telegram/restart-bot
 * Reiniciar el ciclo de polling
 */
router.post('/restart-bot', authenticateToken, requirePermission(telegramPerms), async (req, res) => {
    try {
        await restartTelegramBot();
        const status = await getBotStatus();
        res.json({ ok: true, message: 'Servicio de Telegram reiniciado correctamente', status });
    } catch (error) {
        sendSafeError(res, error, 'Error al reiniciar Telegram Bot');
    }
});

/**
 * POST /api/telegram/toggle-active
 * Pausar o reanudar el sondeo del bot
 */
router.post('/toggle-active', authenticateToken, requirePermission(telegramPerms), async (req, res) => {
    try {
        const db = getDb();
        if (!db) return res.status(500).json({ message: 'Base de datos no inicializada' });

        const [rows] = await db.query('SELECT is_active FROM telegram_config WHERE id = 1');
        const currentActive = rows.length > 0 ? Boolean(rows[0].is_active) : true;
        const newActive = !currentActive;

        await db.query('UPDATE telegram_config SET is_active = ? WHERE id = 1', [newActive ? 1 : 0]);

        if (newActive) {
            await initTelegramBot();
        } else {
            stopTelegramBot();
        }

        res.json({ ok: true, is_active: newActive });
    } catch (error) {
        sendSafeError(res, error, 'Error al alternar estado del bot');
    }
});

/**
 * Función auxiliar para enmascarar token sensible
 */
const maskToken = (token) => {
    if (!token || typeof token !== 'string') return '';
    const trimmed = token.trim();
    if (trimmed.length <= 12) return '••••••••';
    return trimmed.substring(0, 8) + '••••••••' + trimmed.substring(trimmed.length - 4);
};

/**
 * GET /api/telegram/config
 * Obtener configuración actual del bot (token enmascarado para seguridad)
 */
router.get('/config', authenticateToken, requirePermission(telegramPerms), async (req, res) => {
    try {
        const db = getDb();
        if (!db) return res.status(500).json({ message: 'Base de datos no inicializada' });

        await ensureTelegramConfigSchema(db);

        let config = null;
        try {
            const [rows] = await db.query('SELECT bot_token, gemini_api_key, bot_username, bot_first_name, is_active, last_poll_at, updated_at FROM telegram_config WHERE id = 1 LIMIT 1');
            config = rows && rows.length > 0 ? rows[0] : null;
        } catch (_) {
            const [rows] = await db.query('SELECT bot_token, bot_username, bot_first_name, is_active, last_poll_at, updated_at FROM telegram_config WHERE id = 1 LIMIT 1');
            config = rows && rows.length > 0 ? rows[0] : null;
        }

        const currentToken = (config?.bot_token || process.env.TELEGRAM_BOT_TOKEN || '').trim();
        const currentGeminiKey = sanitizeGeminiApiKey(config?.gemini_api_key) || (await getGeminiApiKey()) || '';

        res.json({
            ok: true,
            has_token: Boolean(currentToken),
            masked_token: maskToken(currentToken),
            has_gemini_key: Boolean(currentGeminiKey),
            masked_gemini_key: maskToken(currentGeminiKey),
            bot_username: config?.bot_username || null,
            bot_first_name: config?.bot_first_name || null,
            is_active: config ? Boolean(config.is_active) : true,
            last_poll_at: config?.last_poll_at || null,
            updated_at: config?.updated_at || null
        });
    } catch (error) {
        sendSafeError(res, error, 'Error al obtener configuración de Telegram');
    }
});

/**
 * PUT /api/telegram/config
 * Actualizar token del bot de Telegram y/o clave de Gemini API, verificar conexión y reiniciar servicio
 */
router.put('/config', authenticateToken, requirePermission(telegramPerms), async (req, res) => {
    try {
        const db = getDb();
        if (!db) return res.status(500).json({ message: 'Base de datos no inicializada' });

        await ensureTelegramConfigSchema(db);

        const { bot_token, gemini_api_key, is_active } = req.body;
        const cleanBotToken = typeof bot_token === 'string' ? bot_token.trim() : '';
        const cleanGeminiKey = sanitizeGeminiApiKey(gemini_api_key);

        if (cleanBotToken.length < 15 && !cleanGeminiKey && is_active === undefined) {
            return res.status(400).json({ message: 'Debes proporcionar un token de Telegram o una clave de Gemini válidos (no valores de ejemplo)' });
        }

        let verifiedBot = null;
        const isActiveValue = is_active !== undefined ? (is_active ? 1 : 0) : 1;

        // 1. Si se actualiza bot_token, probarlo de inmediato
        if (cleanBotToken.length >= 15) {
            try {
                verifiedBot = await testTelegramConnection(cleanBotToken);
            } catch (connErr) {
                return res.status(400).json({
                    message: process.env.NODE_ENV === 'production'
                        ? 'El token fue rechazado por la API de Telegram.'
                        : `El token fue rechazado por la API de Telegram: ${connErr.message || 'Error de autenticación'}`
                });
            }

            if (cleanGeminiKey) {
                await db.query(`
                    INSERT INTO telegram_config (id, bot_token, gemini_api_key, bot_username, bot_first_name, is_active, updated_at)
                    VALUES (1, ?, ?, ?, ?, ?, NOW())
                    ON DUPLICATE KEY UPDATE
                        bot_token = VALUES(bot_token),
                        gemini_api_key = VALUES(gemini_api_key),
                        bot_username = VALUES(bot_username),
                        bot_first_name = VALUES(bot_first_name),
                        is_active = VALUES(is_active),
                        updated_at = NOW()
                `, [
                    cleanBotToken,
                    cleanGeminiKey,
                    verifiedBot?.username || 'SIPE_IA_BOT',
                    verifiedBot?.first_name || 'SIPE_BOT',
                    isActiveValue
                ]);
                setRuntimeGeminiApiKey(cleanGeminiKey);
            } else {
                await db.query(`
                    INSERT INTO telegram_config (id, bot_token, bot_username, bot_first_name, is_active, updated_at)
                    VALUES (1, ?, ?, ?, ?, NOW())
                    ON DUPLICATE KEY UPDATE
                        bot_token = VALUES(bot_token),
                        bot_username = VALUES(bot_username),
                        bot_first_name = VALUES(bot_first_name),
                        is_active = VALUES(is_active),
                        updated_at = NOW()
                `, [
                    cleanBotToken,
                    verifiedBot?.username || 'SIPE_IA_BOT',
                    verifiedBot?.first_name || 'SIPE_BOT',
                    isActiveValue
                ]);
            }

            invalidateBotTokenCache();
            await restartTelegramBot();
        } else if (cleanGeminiKey) {
            // Solo se actualiza la clave de Gemini (incluimos bot_token='' en INSERT para compatibilidad con MySQL 8.0 strict mode)
            await db.query(`
                INSERT INTO telegram_config (id, bot_token, gemini_api_key, is_active, updated_at)
                VALUES (1, '', ?, ?, NOW())
                ON DUPLICATE KEY UPDATE
                    gemini_api_key = VALUES(gemini_api_key),
                    is_active = VALUES(is_active),
                    updated_at = NOW()
            `, [
                cleanGeminiKey,
                isActiveValue
            ]);
            setRuntimeGeminiApiKey(cleanGeminiKey);
        } else if (is_active !== undefined) {
            await db.query(`
                UPDATE telegram_config SET is_active = ?, updated_at = NOW() WHERE id = 1
            `, [isActiveValue]);
        }

        const updatedStatus = await getBotStatus();

        res.json({
            ok: true,
            message: 'Configuración actualizada exitosamente.',
            bot: verifiedBot,
            status: updatedStatus
        });
    } catch (error) {
        sendSafeError(res, error, 'Error al actualizar configuración de Telegram');
    }
});

/**
 * POST /api/telegram/test-gemini
 * Probar conectividad y validez de la clave de Gemini API
 */
router.post('/test-gemini', authenticateToken, requirePermission(telegramPerms), async (req, res) => {
    const startTime = Date.now();
    try {
        const providedKey = sanitizeGeminiApiKey(req.body?.gemini_api_key);
        const apiKey = providedKey || (await getGeminiApiKey());

        if (!apiKey) {
            return res.status(400).json({
                ok: false,
                message: 'No se ha proporcionado ni se encuentra configurada ninguna clave válida de Gemini API'
            });
        }

        const { GoogleGenAI } = require('@google/genai');
        const ai = new GoogleGenAI({ apiKey });

        const { GEMINI_FALLBACK_MODELS } = require('../services/telegramGeminiService');
        const candidateModels = Array.isArray(GEMINI_FALLBACK_MODELS) && GEMINI_FALLBACK_MODELS.length > 0
            ? GEMINI_FALLBACK_MODELS
            : ['gemini-2.5-flash-lite', 'gemini-3.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-3.8-flash', 'gemini-flash-latest'];
        let modelUsed = candidateModels[0];
        let response = null;
        let lastErr = null;

        for (const modelName of candidateModels) {
            try {
                modelUsed = modelName;
                response = await ai.models.generateContent({
                    model: modelName,
                    contents: 'Responde únicamente con la palabra OK.'
                });
                lastErr = null;
                break;
            } catch (e) {
                lastErr = e;
                const errMsg = String(e?.message || '');
                if (/(API_KEY_INVALID|API key not valid|API key expired)/i.test(errMsg)) {
                    break;
                }
            }
        }

        if (!response) {
            throw lastErr || new Error('No se recibió respuesta de Gemini API');
        }

        // Si el usuario probó una clave nueva y fue exitosa, la persistimos automáticamente en telegram_config
        let saved = false;
        if (providedKey) {
            try {
                const db = getDb();
                if (db) {
                    await ensureTelegramConfigSchema(db);
                    await db.query(`
                        INSERT INTO telegram_config (id, bot_token, gemini_api_key, is_active, updated_at)
                        VALUES (1, '', ?, 1, NOW())
                        ON DUPLICATE KEY UPDATE
                            gemini_api_key = VALUES(gemini_api_key),
                            updated_at = NOW()
                    `, [providedKey]);
                    saved = true;
                }
            } catch (_) {
                // Ignorar error de persistencia secundaria en prueba
            }
            setRuntimeGeminiApiKey(providedKey);
        }

        const latencyMs = Date.now() - startTime;
        const text = response?.text || response?.candidates?.[0]?.content?.parts?.[0]?.text || '';

        res.json({
            ok: true,
            saved,
            model: modelUsed,
            latencyMs,
            reply: text.trim(),
            message: `Conexión con Gemini AI exitosa (${modelUsed}, latencia: ${latencyMs}ms)${saved ? ' • Clave guardada automáticamente' : ''}`
        });
    } catch (error) {
        res.status(400).json({
            ok: false,
            latencyMs: Date.now() - startTime,
            message: process.env.NODE_ENV === 'production'
                ? 'Error al probar Gemini API: clave inválida o sin cuota.'
                : `Error al probar Gemini API: ${error.message || 'Clave inválida o sin cuota'}`
        });
    }
});

const fetchPermissionsMapByRoleIds = async (db, roleIds = []) => {
    const cleanRoleIds = [...new Set(roleIds.map(Number).filter(id => Number.isFinite(id) && id > 0))];
    const permsByRole = {};
    if (cleanRoleIds.length === 0) return permsByRole;
    try {
        const [rows] = await db.query(
            `SELECT rp.role_id, p.name
             FROM role_permissions rp
             INNER JOIN permissions p ON rp.permission_id = p.id
             WHERE rp.role_id IN (?)`,
            [cleanRoleIds]
        );
        if (Array.isArray(rows)) {
            for (const row of rows) {
                const rid = Number(row.role_id);
                if (!permsByRole[rid]) permsByRole[rid] = [];
                if (row.name) permsByRole[rid].push(String(row.name).trim());
            }
        }
    } catch (_) {
        // Fallback seguro si el entorno usa mock sin tabla role_permissions
    }
    return permsByRole;
};

const computeTelegramModuleFlags = ({ roleId, roleName, perms = [] }) => {
    const rName = String(roleName || '').toLowerCase();
    const isAdmin = Number(roleId) === 1 || rName === 'administrator' || rName === 'super administrator' || rName === 'administrador';
    return {
        isAdmin,
        ventas: isAdmin || perms.includes('/dashboard/consultas/estaciones/ventas'),
        saldos_banco: isAdmin || perms.includes('/dashboard/bancos/reportes/saldos-bancos') || perms.includes('/dashboard/bancos/cuentas') || perms.includes('/dashboard/bancos/movimientos'),
        saldos_chequera: isAdmin || perms.includes('/dashboard/bancos/reportes/saldos-chequera') || perms.includes('/dashboard/bancos/cheques'),
        alertas: isAdmin || perms.includes('/dashboard/consultas/estaciones/diferencias-combustible') || perms.includes('/dashboard/consultas/estaciones/resumen-cierre')
    };
};

/**
 * GET /api/telegram/system-users
 * Lista de usuarios del sistema SIPE Admin con sus roles y permisos para vinculación
 */
router.get('/system-users', authenticateToken, requirePermission(telegramPerms), async (req, res) => {
    try {
        const db = getDb();
        if (!db) return res.status(500).json({ message: 'Base de datos no inicializada' });

        const [users] = await db.query(`
            SELECT u.id, u.username, u.nombre, u.email, u.status, u.role_id, r.name as role_name,
                   GROUP_CONCAT(p.name) as permissions
            FROM users u
            LEFT JOIN roles r ON u.role_id = r.id
            LEFT JOIN role_permissions rp ON r.id = rp.role_id
            LEFT JOIN permissions p ON rp.permission_id = p.id
            WHERE u.status = 'active' OR u.status IS NULL
            GROUP BY u.id
            ORDER BY u.nombre ASC, u.username ASC
        `);

        const permsByRole = await fetchPermissionsMapByRoleIds(db, users.map(u => u.role_id));

        const formatted = users.map(u => {
            const directPerms = permsByRole[Number(u.role_id)];
            const perms = (Array.isArray(directPerms) && directPerms.length > 0)
                ? directPerms
                : (u.permissions || '').split(',').map(p => p.trim()).filter(Boolean);
            const flags = computeTelegramModuleFlags({ roleId: u.role_id, roleName: u.role_name, perms });
            return {
                id: u.id,
                username: u.username,
                nombre: u.nombre || u.username,
                email: u.email || '',
                role_id: u.role_id,
                role_name: u.role_name || 'Sin Rol',
                status: u.status || 'active',
                permissions: {
                    ventas: flags.ventas,
                    saldos_banco: flags.saldos_banco,
                    saldos_chequera: flags.saldos_chequera,
                    alertas: flags.alertas
                }
            };
        });

        res.json(formatted);
    } catch (error) {
        sendSafeError(res, error, 'Error al listar usuarios del sistema');
    }
});

/**
 * GET /api/telegram/users
 * Lista de usuarios autorizados y pendientes con datos vinculados de SIPE Admin
 */
router.get('/users', authenticateToken, requirePermission(telegramPerms), async (req, res) => {
    try {
        const db = getDb();
        if (!db) return res.status(500).json({ message: 'Base de datos no inicializada' });

        await ensureMibotSchema(db);

        const [users] = await db.query(`
            SELECT tu.id, tu.telegram_user_id, tu.telegram_username, tu.first_name, tu.last_name,
                   tu.cargo, tu.user_id, tu.activo, tu.permiso_ventas, tu.permiso_saldos_banco, 
                   tu.permiso_saldos_chequera, tu.permiso_alertas,
                   tu.recibir_mibot, tu.mibot_pagos, tu.mibot_tareas, tu.mibot_validaciones, tu.mibot_reuniones,
                   tu.notas, tu.last_interaction, tu.created_at, tu.updated_at,
                   u.nombre as sipe_nombre, u.username as sipe_username, u.email as sipe_email,
                   u.status as sipe_status, u.role_id as sipe_role_id, r.name as sipe_role_name,
                   GROUP_CONCAT(p.name) as sipe_permissions
            FROM telegram_usuarios tu
            LEFT JOIN users u ON tu.user_id = u.id
            LEFT JOIN roles r ON u.role_id = r.id
            LEFT JOIN role_permissions rp ON r.id = rp.role_id
            LEFT JOIN permissions p ON rp.permission_id = p.id
            GROUP BY tu.id
            ORDER BY tu.activo ASC, tu.created_at DESC
        `);

        const permsByRole = await fetchPermissionsMapByRoleIds(db, users.map(u => u.sipe_role_id));

        const enhancedUsers = users.map(u => {
            const isLinked = Boolean(u.user_id && u.sipe_nombre);
            let effectiveVentas = Boolean(u.permiso_ventas);
            let effectiveBancos = Boolean(u.permiso_saldos_banco);
            let effectiveChequera = Boolean(u.permiso_saldos_chequera);
            let effectiveAlertas = Boolean(u.permiso_alertas);

            if (isLinked) {
                const directPerms = permsByRole[Number(u.sipe_role_id)];
                const perms = (Array.isArray(directPerms) && directPerms.length > 0)
                    ? directPerms
                    : (u.sipe_permissions || '').split(',').map(p => p.trim()).filter(Boolean);
                const flags = computeTelegramModuleFlags({ roleId: u.sipe_role_id, roleName: u.sipe_role_name, perms });
                effectiveVentas = flags.ventas;
                effectiveBancos = flags.saldos_banco;
                effectiveChequera = flags.saldos_chequera;
                effectiveAlertas = flags.alertas;
            }

            return {
                ...u,
                recibir_mibot: u.recibir_mibot !== undefined && u.recibir_mibot !== null ? Number(u.recibir_mibot) : 1,
                mibot_pagos: u.mibot_pagos !== undefined && u.mibot_pagos !== null ? Number(u.mibot_pagos) : 1,
                mibot_tareas: u.mibot_tareas !== undefined && u.mibot_tareas !== null ? Number(u.mibot_tareas) : 1,
                mibot_validaciones: u.mibot_validaciones !== undefined && u.mibot_validaciones !== null ? Number(u.mibot_validaciones) : 1,
                mibot_reuniones: u.mibot_reuniones !== undefined && u.mibot_reuniones !== null ? Number(u.mibot_reuniones) : 1,
                is_linked: isLinked,
                effective_permissions: {
                    ventas: effectiveVentas,
                    saldos_banco: effectiveBancos,
                    saldos_chequera: effectiveChequera,
                    alertas: effectiveAlertas
                }
            };
        });

        const summary = {
            total: enhancedUsers.length,
            activos: enhancedUsers.filter(u => u.activo === 1).length,
            mibot_activos: enhancedUsers.filter(u => u.activo === 1 && Number(u.recibir_mibot) === 1).length,
            vinculados: enhancedUsers.filter(u => u.is_linked).length,
            pendientes: enhancedUsers.filter(u => u.activo === 0 && (u.notas || '').includes('Solicitud')).length,
            inactivos: enhancedUsers.filter(u => u.activo === 0).length
        };

        res.json({ users: enhancedUsers, summary });
    } catch (error) {
        sendSafeError(res, error, 'Error al listar usuarios de Telegram');
    }
});

/**
 * POST /api/telegram/users
 * Registrar o aprobar manualmente un usuario de Telegram
 */
router.post('/users', authenticateToken, requirePermission(telegramPerms), async (req, res) => {
    const {
        telegram_user_id,
        telegram_username,
        first_name,
        last_name,
        cargo,
        user_id,
        activo,
        permiso_ventas,
        permiso_saldos_banco,
        permiso_saldos_chequera,
        permiso_alertas,
        recibir_mibot,
        mibot_pagos,
        mibot_tareas,
        mibot_validaciones,
        mibot_reuniones,
        notas
    } = req.body;

    if (!telegram_user_id) {
        return res.status(400).json({ message: 'El ID de usuario de Telegram es obligatorio.' });
    }

    try {
        const db = getDb();
        if (!db) return res.status(500).json({ message: 'Base de datos no inicializada' });

        await ensureMibotSchema(db);

        const cleanUid = String(telegram_user_id).trim();
        const username = telegram_username ? (telegram_username.startsWith('@') ? telegram_username : `@${telegram_username}`) : null;
        const cleanCargo = cargo !== undefined && cargo !== null && String(cargo).trim()
            ? String(cargo).trim().slice(0, 120)
            : null;
        const targetUserId = user_id ? parseInt(user_id, 10) : null;
        if (targetUserId) {
            const [sipeUsers] = await db.query('SELECT id FROM users WHERE id = ? LIMIT 1', [targetUserId]);
            if (!sipeUsers || sipeUsers.length === 0) {
                return res.status(400).json({ message: 'El usuario de SIPE Admin seleccionado no existe.' });
            }
        }

        await db.query(`
            INSERT INTO telegram_usuarios 
            (telegram_user_id, telegram_username, first_name, last_name, cargo, user_id, activo,
             permiso_ventas, permiso_saldos_banco, permiso_saldos_chequera, permiso_alertas,
             recibir_mibot, mibot_pagos, mibot_tareas, mibot_validaciones, mibot_reuniones,
             notas, last_interaction)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())
            ON DUPLICATE KEY UPDATE
            telegram_username = VALUES(telegram_username),
            first_name = VALUES(first_name),
            last_name = VALUES(last_name),
            cargo = VALUES(cargo),
            user_id = VALUES(user_id),
            activo = VALUES(activo),
            permiso_ventas = VALUES(permiso_ventas),
            permiso_saldos_banco = VALUES(permiso_saldos_banco),
            permiso_saldos_chequera = VALUES(permiso_saldos_chequera),
            permiso_alertas = VALUES(permiso_alertas),
            recibir_mibot = VALUES(recibir_mibot),
            mibot_pagos = VALUES(mibot_pagos),
            mibot_tareas = VALUES(mibot_tareas),
            mibot_validaciones = VALUES(mibot_validaciones),
            mibot_reuniones = VALUES(mibot_reuniones),
            notas = VALUES(notas)
        `, [
            cleanUid,
            username,
            first_name || '',
            last_name || '',
            cleanCargo,
            targetUserId,
            activo !== undefined ? (activo ? 1 : 0) : 1,
            permiso_ventas !== undefined ? (permiso_ventas ? 1 : 0) : 1,
            permiso_saldos_banco !== undefined ? (permiso_saldos_banco ? 1 : 0) : 1,
            permiso_saldos_chequera !== undefined ? (permiso_saldos_chequera ? 1 : 0) : 1,
            permiso_alertas !== undefined ? (permiso_alertas ? 1 : 0) : 1,
            recibir_mibot !== undefined ? (recibir_mibot ? 1 : 0) : 1,
            mibot_pagos !== undefined ? (mibot_pagos ? 1 : 0) : 1,
            mibot_tareas !== undefined ? (mibot_tareas ? 1 : 0) : 1,
            mibot_validaciones !== undefined ? (mibot_validaciones ? 1 : 0) : 1,
            mibot_reuniones !== undefined ? (mibot_reuniones ? 1 : 0) : 1,
            notas || ''
        ]);

        // Si fue activado, enviar notificación de bienvenida al usuario vía Telegram
        if (activo) {
            sendTelegramMessage(
                cleanUid,
                `🎉 ¡<b>Felicidades ${escapeHtml(first_name || '')}</b>! Tu cuenta de Telegram ha sido <b>aprobada y autorizada</b> para realizar consultas y recibir avisos personales de <b>MiBot SIPE</b>.\n\nEscribe <b>/menu</b> o <b>/mibot</b> para comenzar.`
            ).catch(e => console.warn('Aviso de activación no entregado:', e.message));
        }

        res.json({ ok: true, message: 'Usuario de Telegram guardado exitosamente.' });
    } catch (error) {
        sendSafeError(res, error, 'Error al guardar usuario de Telegram');
    }
});

/**
 * PUT /api/telegram/users/:id
 * Actualizar permisos, configuración de MiBot y estado de un usuario
 */
router.put('/users/:id', authenticateToken, requirePermission(telegramPerms), async (req, res) => {
    const { id } = req.params;
    const {
        telegram_username,
        first_name,
        last_name,
        cargo,
        user_id,
        activo,
        permiso_ventas,
        permiso_saldos_banco,
        permiso_saldos_chequera,
        permiso_alertas,
        recibir_mibot,
        mibot_pagos,
        mibot_tareas,
        mibot_validaciones,
        mibot_reuniones,
        notas
    } = req.body;

    try {
        const db = getDb();
        if (!db) return res.status(500).json({ message: 'Base de datos no inicializada' });

        await ensureMibotSchema(db);

        const [currRows] = await db.query('SELECT * FROM telegram_usuarios WHERE id = ?', [id]);
        if (!currRows || currRows.length === 0) {
            return res.status(404).json({ message: 'Usuario de Telegram no encontrado.' });
        }
        const currentUser = currRows[0];

        const username = telegram_username !== undefined
            ? (telegram_username ? (telegram_username.startsWith('@') ? telegram_username : `@${telegram_username}`) : null)
            : currentUser.telegram_username;
        const resolvedCargo = cargo !== undefined
            ? (cargo && String(cargo).trim() ? String(cargo).trim().slice(0, 120) : null)
            : currentUser.cargo;
        const resolvedUserId = user_id !== undefined ? (user_id ? parseInt(user_id, 10) : null) : currentUser.user_id;
        if (resolvedUserId) {
            const [sipeUsers] = await db.query('SELECT id FROM users WHERE id = ? LIMIT 1', [resolvedUserId]);
            if (!sipeUsers || sipeUsers.length === 0) {
                return res.status(400).json({ message: 'El usuario de SIPE Admin seleccionado no existe.' });
            }
        }

        await db.query(`
            UPDATE telegram_usuarios SET
                telegram_username = ?,
                first_name = ?,
                last_name = ?,
                cargo = ?,
                user_id = ?,
                activo = ?,
                permiso_ventas = ?,
                permiso_saldos_banco = ?,
                permiso_saldos_chequera = ?,
                permiso_alertas = ?,
                recibir_mibot = ?,
                mibot_pagos = ?,
                mibot_tareas = ?,
                mibot_validaciones = ?,
                mibot_reuniones = ?,
                notas = ?
            WHERE id = ?
        `, [
            username,
            first_name !== undefined ? first_name : currentUser.first_name,
            last_name !== undefined ? last_name : currentUser.last_name,
            resolvedCargo,
            resolvedUserId,
            activo !== undefined ? (activo ? 1 : 0) : currentUser.activo,
            permiso_ventas !== undefined ? (permiso_ventas ? 1 : 0) : currentUser.permiso_ventas,
            permiso_saldos_banco !== undefined ? (permiso_saldos_banco ? 1 : 0) : currentUser.permiso_saldos_banco,
            permiso_saldos_chequera !== undefined ? (permiso_saldos_chequera ? 1 : 0) : currentUser.permiso_saldos_chequera,
            permiso_alertas !== undefined ? (permiso_alertas ? 1 : 0) : currentUser.permiso_alertas,
            recibir_mibot !== undefined ? (recibir_mibot ? 1 : 0) : (currentUser.recibir_mibot ?? 1),
            mibot_pagos !== undefined ? (mibot_pagos ? 1 : 0) : (currentUser.mibot_pagos ?? 1),
            mibot_tareas !== undefined ? (mibot_tareas ? 1 : 0) : (currentUser.mibot_tareas ?? 1),
            mibot_validaciones !== undefined ? (mibot_validaciones ? 1 : 0) : (currentUser.mibot_validaciones ?? 1),
            mibot_reuniones !== undefined ? (mibot_reuniones ? 1 : 0) : (currentUser.mibot_reuniones ?? 1),
            notas !== undefined ? notas : currentUser.notas,
            id
        ]);

        // Si cambió de inactivo a activo, enviar aviso por Telegram
        if (!currentUser.activo && activo) {
            sendTelegramMessage(
                currentUser.telegram_user_id,
                `🎉 ¡<b>Hola ${escapeHtml(currentUser.first_name || '')}</b>! Tu cuenta de Telegram ha sido <b>activada</b> en <b>SIPE Admin</b>.\n\nEscribe <b>/menu</b> o <b>/mibot</b> para consultar ventas, saldos, alertas y tus avisos personales.`
            ).catch(e => console.warn('Aviso no entregado:', e.message));
        }

        res.json({ ok: true, message: 'Usuario actualizado exitosamente.' });
    } catch (error) {
        sendSafeError(res, error, 'Error al actualizar usuario de Telegram');
    }
});

/**
 * POST /api/telegram/users/:id/link
 * Vincular o desvincular un usuario de Telegram con un usuario de SIPE Admin
 */
router.post('/users/:id/link', authenticateToken, requirePermission(telegramPerms), async (req, res) => {
    const { id } = req.params;
    const { user_id, sync_permissions } = req.body;

    try {
        const db = getDb();
        if (!db) return res.status(500).json({ message: 'Base de datos no inicializada' });

        const targetUserId = user_id ? parseInt(user_id, 10) : null;

        if (targetUserId) {
            const [users] = await db.query(`
                SELECT u.id, u.nombre, u.username, u.role_id, r.name as role_name,
                       GROUP_CONCAT(p.name) as permissions
                FROM users u
                LEFT JOIN roles r ON u.role_id = r.id
                LEFT JOIN role_permissions rp ON r.id = rp.role_id
                LEFT JOIN permissions p ON rp.permission_id = p.id
                WHERE u.id = ?
                GROUP BY u.id
            `, [targetUserId]);

            if (!users || users.length === 0) {
                return res.status(404).json({ message: 'El usuario de SIPE Admin seleccionado no existe.' });
            }

            const su = users[0];
            const permsByRole = await fetchPermissionsMapByRoleIds(db, [su.role_id]);
            const directPerms = permsByRole[Number(su.role_id)];
            const perms = (Array.isArray(directPerms) && directPerms.length > 0)
                ? directPerms
                : (su.permissions || '').split(',').map(p => p.trim()).filter(Boolean);
            const flags = computeTelegramModuleFlags({ roleId: su.role_id, roleName: su.role_name, perms });

            const pVentas = flags.ventas ? 1 : 0;
            const pBancos = flags.saldos_banco ? 1 : 0;
            const pChequera = flags.saldos_chequera ? 1 : 0;
            const pAlertas = flags.alertas ? 1 : 0;

            if (sync_permissions !== false) {
                await db.query(`
                    UPDATE telegram_usuarios SET
                        user_id = ?,
                        permiso_ventas = ?,
                        permiso_saldos_banco = ?,
                        permiso_saldos_chequera = ?,
                        permiso_alertas = ?,
                        updated_at = NOW()
                    WHERE id = ?
                `, [targetUserId, pVentas, pBancos, pChequera, pAlertas, id]);
            } else {
                await db.query(`
                    UPDATE telegram_usuarios SET
                        user_id = ?,
                        updated_at = NOW()
                    WHERE id = ?
                `, [targetUserId, id]);
            }

            return res.json({
                ok: true,
                message: `Usuario de Telegram vinculado exitosamente a "${su.nombre || su.username}" (${su.role_name}).`
            });
        } else {
            await db.query('UPDATE telegram_usuarios SET user_id = NULL, updated_at = NOW() WHERE id = ?', [id]);
            return res.json({ ok: true, message: 'Usuario de Telegram desvinculado de SIPE Admin.' });
        }
    } catch (error) {
        sendSafeError(res, error, 'Error al vincular usuario de Telegram');
    }
});

/**
 * DELETE /api/telegram/users/:id
 * Eliminar acceso de usuario de Telegram
 */
router.delete('/users/:id', authenticateToken, requirePermission(telegramPerms), async (req, res) => {
    const { id } = req.params;
    try {
        const db = getDb();
        if (!db) return res.status(500).json({ message: 'Base de datos no inicializada' });

        const [userRows] = await db.query('SELECT telegram_user_id, first_name FROM telegram_usuarios WHERE id = ?', [id]);
        if (userRows.length > 0) {
            const user = userRows[0];
            sendTelegramMessage(
                user.telegram_user_id,
                `🔒 Tu acceso para consultas de <b>SIPE Admin</b> ha sido revocado por un administrador.`
            ).catch(() => {});
        }

        await db.query('DELETE FROM telegram_usuarios WHERE id = ?', [id]);
        res.json({ ok: true, message: 'Usuario de Telegram eliminado correctamente.' });
    } catch (error) {
        sendSafeError(res, error, 'Error al eliminar usuario de Telegram');
    }
});

/**
 * GET /api/telegram/bitacora
 * Consultas recientes ejecutadas vía Telegram
 */
router.get('/bitacora', authenticateToken, requirePermission(telegramPerms), async (req, res) => {
    try {
        const db = getDb();
        if (!db) return res.status(500).json({ message: 'Base de datos no inicializada' });

        let rows;
        try {
            [rows] = await db.query(`
                SELECT b.id, b.telegram_user_id, b.comando, b.consulta, b.autorizado,
                       b.intent, b.engine, b.duration_ms, b.created_at,
                       u.first_name, u.last_name, u.telegram_username
                FROM telegram_bitacora b
                LEFT JOIN telegram_usuarios u ON b.telegram_user_id = u.telegram_user_id
                ORDER BY b.id DESC
                LIMIT 100
            `);
        } catch (colErr) {
            const isMissingCol = colErr?.code === 'ER_BAD_FIELD_ERROR' || colErr?.errno === 1054 || /Unknown column/i.test(String(colErr?.message || ''));
            if (!isMissingCol) throw colErr;
            [rows] = await db.query(`
                SELECT b.id, b.telegram_user_id, b.comando, b.consulta, b.autorizado, b.created_at,
                       u.first_name, u.last_name, u.telegram_username
                FROM telegram_bitacora b
                LEFT JOIN telegram_usuarios u ON b.telegram_user_id = u.telegram_user_id
                ORDER BY b.id DESC
                LIMIT 100
            `);
        }

        res.json(rows || []);
    } catch (error) {
        sendSafeError(res, error, 'Error al consultar bitácora de Telegram');
    }
});

/**
 * POST /api/telegram/send-test-message
 * Enviar mensaje de prueba a un ID específico
 */
router.post('/send-test-message', authenticateToken, requirePermission(telegramPerms), async (req, res) => {
    const { telegram_user_id, message } = req.body;
    if (!telegram_user_id || !message) {
        return res.status(400).json({ message: 'telegram_user_id y message son requeridos.' });
    }

    try {
        const sent = await sendTelegramMessage(
            telegram_user_id,
            `🔔 <b>Mensaje de Prueba desde SIPE Admin:</b>\n\n${escapeHtml(String(message))}`
        );
        if (!sent) {
            return res.status(502).json({ ok: false, message: 'No se pudo entregar el mensaje de prueba en Telegram. Verifica el chat ID y el token.' });
        }
        res.json({ ok: true, message: 'Mensaje de prueba enviado con éxito.' });
    } catch (error) {
        sendSafeError(res, error, 'Error enviando mensaje de prueba en Telegram');
    }
});

/**
 * Middleware para validar acceso de n8n (vía cabecera x-api-key o x-n8n-token) o administrador vía JWT
 */
const authenticateN8nOrAdmin = (req, res, next) => {
    const apiKey = req.headers['x-api-key'] || req.headers['x-n8n-key'] || req.headers['x-n8n-token'];
    const validKeys = [
        process.env.TELEGRAM_API_KEY,
        process.env.TELEGRAM_BROADCAST_KEY,
        process.env.N8N_API_KEY,
        process.env.INTERNAL_API_KEY
    ].filter(Boolean);

    if (apiKey && validKeys.some(k => safeCompareSecret(String(apiKey), String(k)))) {
        req.user = {
            id: 0,
            username: 'n8n-orchestrator',
            role_name: 'TelegramAutomation',
            role_id: 0,
            isApiKey: true,
            apiKeyScope: 'telegram_automation',
            permissions: telegramPerms
        };
        return next();
    }

    return authenticateToken(req, res, () => {
        requirePermission(telegramPerms)(req, res, next);
    });
};

/**
 * POST /api/telegram/notify-discrepancies
 * Dispara la revisión y notificación de discrepancias (puede recibir { fecha }).
 * Protegido con authenticateToken y requirePermission(telegramPerms).
 */
router.post('/notify-discrepancies', authenticateToken, requirePermission(telegramPerms), async (req, res) => {
    try {
        const { fecha } = req.body || {};
        const result = await broadcastDiscrepancyAlerts(fecha || null);
        res.json(result);
    } catch (error) {
        sendSafeError(res, error, 'Error al procesar alertas de discrepancias');
    }
});

/**
 * POST /api/telegram/broadcast-alert
 * Permite a n8n o administradores enviar una alerta broadcast personalizada a todos los directores con permiso de alertas.
 */
router.post('/broadcast-alert', authenticateN8nOrAdmin, async (req, res) => {
    const { mensaje, message, titulo, title, severidad, severity } = req.body || {};
    const textToSend = mensaje || message;
    if (!textToSend || !String(textToSend).trim()) {
        return res.status(400).json({ message: 'El mensaje de la alerta es obligatorio (campo mensaje o message).' });
    }

    try {
        const result = await broadcastCustomAlert({
            message: String(textToSend).trim(),
            title: titulo || title,
            severity: severidad || severity || 'alerta'
        });
        res.json(result);
    } catch (error) {
        sendSafeError(res, error, 'Error al emitir alerta broadcast');
    }
});

/**
 * GET /api/telegram/feedback/stats
 * Obtener métricas y KPI de satisfacción del bot de Telegram
 */
router.get('/feedback/stats', authenticateN8nOrAdmin, async (req, res) => {
    try {
        const stats = await getFeedbackStats();
        res.json({ ok: true, stats });
    } catch (error) {
        sendSafeError(res, error, 'Error al obtener estadísticas de retroalimentación');
    }
});

/**
 * GET /api/telegram/feedback
 * Listar registros de retroalimentación y sugerencias de mejora continua
 */
router.get('/feedback', authenticateN8nOrAdmin, async (req, res) => {
    try {
        const { limit = 50, offset = 0, estado, calificacion } = req.query;
        const safeLimit = Math.min(200, Math.max(1, parseInt(limit, 10) || 50));
        const safeOffset = Math.max(0, parseInt(offset, 10) || 0);
        const feedbacks = await getFeedbackList({
            limit: safeLimit,
            offset: safeOffset,
            estado: estado || null,
            calificacion: calificacion || null
        });
        res.json({ ok: true, feedbacks });
    } catch (error) {
        sendSafeError(res, error, 'Error al listar registros de retroalimentación');
    }
});

/**
 * PATCH /api/telegram/feedback/:id/revisar
 * Marcar una retroalimentación como revisada con notas de resolución
 */
router.patch('/feedback/:id/revisar', authenticateToken, requirePermission(telegramPerms), async (req, res) => {
    const feedbackId = parseInt(req.params.id, 10);
    if (!feedbackId) {
        return res.status(400).json({ message: 'ID de feedback inválido' });
    }

    const { notas, notas_resolucion } = req.body || {};
    const finalNotas = notas || notas_resolucion || null;

    try {
        const db = getDb();
        if (!db) return res.status(500).json({ message: 'Base de datos no inicializada' });

        await db.query(
            `UPDATE telegram_feedback 
             SET estado = 'REVISADO', notas_resolucion = ?, revisado_por = ?, revisado_at = NOW(), updated_at = NOW() 
             WHERE id = ?`,
            [finalNotas, req.user?.id || null, feedbackId]
        );

        res.json({ ok: true, message: 'Retroalimentación marcada como revisada exitosamente' });
    } catch (error) {
        sendSafeError(res, error, 'Error al actualizar estado de retroalimentación');
    }
});

/**
 * GET /api/telegram/feedback/analisis-negativas
 * Diagnóstico forense agrupado por causa raíz sobre las respuestas calificadas como NO_UTIL
 */
router.get('/feedback/analisis-negativas', authenticateN8nOrAdmin, async (req, res) => {
    try {
        const analisis = await analyzeNegativeFeedbackBatch();
        res.json({ ok: true, analisis });
    } catch (error) {
        sendSafeError(res, error, 'Error al analizar respuestas negativas de Telegram');
    }
});

/**
 * POST /api/telegram/feedback/evaluar-ad-hoc
 * Simulador en vivo para evaluar cómo responde el nuevo motor ante cualquier consulta + aclaración
 */
router.post('/feedback/evaluar-ad-hoc', authenticateToken, requirePermission(telegramPerms), async (req, res) => {
    const { consulta_original, comentario_mejora, respuesta_resumen } = req.body || {};
    if (!consulta_original || !String(consulta_original).trim()) {
        return res.status(400).json({ message: 'La consulta a evaluar es obligatoria' });
    }

    try {
        const resultado = await generateImprovedResponseForFeedback({
            id: null,
            consulta_original: String(consulta_original).trim(),
            comentario_mejora: comentario_mejora ? String(comentario_mejora).trim() : '',
            respuesta_resumen: respuesta_resumen ? String(respuesta_resumen).trim() : ''
        });
        res.json({ ok: true, resultado });
    } catch (error) {
        sendSafeError(res, error, 'Error al simular evaluación de respuesta');
    }
});

/**
 * POST /api/telegram/feedback/:id/regenerar
 * Regenera una mejor respuesta para un feedback negativo (y opcionalmente la envía al usuario en Telegram)
 */
router.post('/feedback/:id/regenerar', authenticateToken, requirePermission(telegramPerms), async (req, res) => {
    const feedbackId = parseInt(req.params.id, 10);
    if (!feedbackId) {
        return res.status(400).json({ message: 'ID de feedback inválido' });
    }

    const {
        comentario_mejora: overrideComment,
        enviar_usuario = false,
        marcar_revisado = false,
        notas_resolucion: customNotas = null
    } = req.body || {};

    try {
        const db = getDb();
        if (!db) return res.status(500).json({ message: 'Base de datos no inicializada' });

        const [rows] = await db.query(
            `SELECT id, telegram_user_id, telegram_username, first_name, chat_id, mensaje_id,
                    consulta_original, respuesta_resumen, calificacion, comentario_mejora, estado
             FROM telegram_feedback
             WHERE id = ?
             LIMIT 1`,
            [feedbackId]
        );

        if (rows.length === 0) {
            return res.status(404).json({ message: 'Registro de retroalimentación no encontrado' });
        }

        const fbRow = {
            ...rows[0],
            comentario_mejora: overrideComment !== undefined ? String(overrideComment || '') : (rows[0].comentario_mejora || '')
        };

        let targetEffectivePerms = null;
        if (fbRow.telegram_user_id) {
            const targetTgUser = await resolveTelegramUser({ id: fbRow.telegram_user_id, first_name: fbRow.first_name }).catch(() => null);
            if (targetTgUser) {
                targetEffectivePerms = await getUserEffectivePermissions(targetTgUser).catch(() => null);
            }
        }

        const resultado = await generateImprovedResponseForFeedback(fbRow, targetEffectivePerms ? { effectivePerms: targetEffectivePerms } : {});

        let enviadoTelegram = false;
        if (enviar_usuario) {
            const targetChatId = fbRow.chat_id || fbRow.telegram_user_id;
            if (targetChatId) {
                const header =
                    `✨ <b>Actualización de tu consulta en SIPE Admin</b>\n` +
                    `💬 <i>«${String(fbRow.consulta_original || '').slice(0, 140).replace(/[<>&]/g, '')}»</i>\n` +
                    `━━━━━━━━━━━━━━━━━━━━━\n\n`;
                const sendRes = await sendTelegramMessage(targetChatId, header + resultado.nueva_respuesta_html);
                enviadoTelegram = Boolean(sendRes);
            }
        }

        let marcadoRevisado = false;
        if (marcar_revisado || enviadoTelegram) {
            const finalNotas = customNotas ||
                (enviadoTelegram
                    ? `Respuesta mejorada regenerada (${resultado.metodo_generacion}) y enviada al usuario en Telegram`
                    : `Respuesta mejorada validada en panel (${resultado.metodo_generacion})`);

            await db.query(
                `UPDATE telegram_feedback
                 SET estado = 'REVISADO',
                     notas_resolucion = ?,
                     revisado_por = ?,
                     revisado_at = NOW(),
                     updated_at = NOW()
                 WHERE id = ?`,
                [finalNotas, req.user?.id || null, feedbackId]
            );
            marcadoRevisado = true;
        }

        res.json({
            ok: true,
            enviado_telegram: enviadoTelegram,
            marcado_revisado: marcadoRevisado,
            resultado
        });
    } catch (error) {
        sendSafeError(res, error, 'Error al regenerar respuesta de Telegram');
    }
});

/**
 * POST /api/telegram/feedback/aplicar-mejoras-lote
 * Evalúa y aplica las mejoras del motor NLU sobre todas las sugerencias negativas (NO_UTIL),
 * actualizando su diagnóstico de resolución y estado a REVISADO.
 */
router.post('/feedback/aplicar-mejoras-lote', authenticateToken, requirePermission(telegramPerms), async (req, res) => {
    try {
        const db = getDb();
        if (!db) return res.status(500).json({ message: 'Base de datos no inicializada' });

        const [rows] = await db.query(
            `SELECT id, telegram_user_id, telegram_username, first_name, chat_id, mensaje_id,
                    consulta_original, respuesta_resumen, calificacion, comentario_mejora, estado
             FROM telegram_feedback
             WHERE calificacion = 'NO_UTIL'
             ORDER BY id DESC
             LIMIT 50`
        );

        const procesados = [];
        for (const fbRow of (rows || [])) {
            const resultado = await generateImprovedResponseForFeedback(fbRow, { useAiFallback: false });
            const causa = resultado.diagnostico_causa?.etiqueta_causa || 'Mejora NLU';
            const intentLabel = resultado.intent_detectado?.etiqueta || resultado.metodo_generacion;
            const notaResolucion = `Autocorregido en Motor NLU: ${causa} → ${intentLabel}`;

            await db.query(
                `UPDATE telegram_feedback
                 SET estado = 'REVISADO',
                     notas_resolucion = ?,
                     revisado_por = ?,
                     revisado_at = NOW(),
                     updated_at = NOW()
                 WHERE id = ?`,
                [notaResolucion, req.user?.id || null, fbRow.id]
            );

            procesados.push({
                id: fbRow.id,
                consulta_original: fbRow.consulta_original,
                comentario_mejora: fbRow.comentario_mejora,
                intent_detectado: resultado.intent_detectado,
                diagnostico_causa: resultado.diagnostico_causa,
                nota_resolucion: notaResolucion
            });
        }

        res.json({
            ok: true,
            total_procesados: procesados.length,
            message: `Se aplicaron y validaron mejoras sobre ${procesados.length} sugerencia(s) en el motor del bot.`,
            procesados
        });
    } catch (error) {
        sendSafeError(res, error, 'Error al aplicar lote de mejoras de retroalimentación');
    }
});

/**
 * GET /api/telegram/audit/health
 * Diagnóstico consolidado de salud, infraestructura, conectividad y métricas operativas
 */
router.get('/audit/health', authenticateN8nOrAdmin, async (req, res) => {
    try {
        const diagnostics = await getHealthDiagnostics();
        res.json({ ok: true, ...diagnostics, diagnostics });
    } catch (error) {
        sendSafeError(res, error, 'Error al obtener diagnóstico de salud de Telegram');
    }
});

/**
 * GET /api/telegram/audit/errors
 * Listado de eventos y errores forenses almacenados en el buffer circular
 */
router.get('/audit/errors', authenticateN8nOrAdmin, async (req, res) => {
    try {
        const { limit = 50, type } = req.query;
        const safeLimit = Math.min(200, Math.max(1, parseInt(limit, 10) || 50));
        const errors = getErrors({ limit: safeLimit, type });
        res.json({ ok: true, count: errors.length, errors });
    } catch (error) {
        sendSafeError(res, error, 'Error al obtener registros de errores forenses');
    }
});

/**
 * POST /api/telegram/audit/clear-errors
 * Limpia el buffer de errores forenses en memoria
 */
router.post('/audit/clear-errors', authenticateN8nOrAdmin, async (req, res) => {
    try {
        const result = clearErrors();
        res.json({ ok: true, message: 'Buffer de errores forenses limpiado exitosamente', ...result });
    } catch (error) {
        sendSafeError(res, error, 'Error al limpiar buffer de errores forenses');
    }
});

/**
 * =========================================================================
 * MIBOT PERSONAL DE TELEGRAM (Recordatorios de Pago, Tareas, Validaciones, Reuniones)
 * Accesible para administradores de Telegram y usuarios de Control de Pagos.
 * =========================================================================
 */

/**
 * GET /api/telegram/mibot/destinatarios
 * Lista de usuarios registrados en Telegram habilitados para recibir avisos personales de MiBot
 */
router.get('/mibot/destinatarios', authenticateToken, requirePermission(mibotAccessPerms), async (req, res) => {
    try {
        const db = getDb();
        if (!db) return res.status(500).json({ message: 'Base de datos no inicializada' });

        const tipo = req.query.tipo ? String(req.query.tipo).trim().toUpperCase() : null;
        const includeAllActive = req.query.include_all === '1' || req.query.include_all === 'true';
        const [destinatarios, sipeOnlyUsers, botTokenInfo] = await Promise.all([
            getEligibleMibotRecipients(db, { tipo, includeAllActive }),
            getEligibleSipeOnlyUsers(db),
            getBotToken().catch(() => ({ token: null, isActive: false }))
        ]);

        res.json({
            ok: true,
            server_time_sv: getElSalvadorNowSql(),
            bot_active: Boolean(botTokenInfo?.token && botTokenInfo?.isActive !== false),
            destinatarios,
            sipe_only_users: sipeOnlyUsers
        });
    } catch (error) {
        sendSafeError(res, error, 'Error al cargar destinatarios de MiBot');
    }
});

/**
 * GET /api/telegram/mibot/programaciones
 * Lista de programaciones MiBot (opcionalmente filtradas por vencimiento_id, estado o tipo)
 */
router.get('/mibot/programaciones', authenticateToken, requirePermission(mibotAccessPerms), async (req, res) => {
    try {
        const db = getDb();
        if (!db) return res.status(500).json({ message: 'Base de datos no inicializada' });

        const vencimientoId = req.query.vencimiento_id ? parseInt(req.query.vencimiento_id, 10) : null;
        const taskId = req.query.task_id ? parseInt(req.query.task_id, 10) : null;
        const estado = req.query.estado ? String(req.query.estado).trim().toUpperCase() : null;
        const tipo = req.query.tipo ? String(req.query.tipo).trim().toUpperCase() : null;
        const limit = req.query.limit ? parseInt(req.query.limit, 10) : 100;

        const programaciones = await listMibotProgramaciones(db, {
            vencimientoId: Number.isFinite(vencimientoId) ? vencimientoId : null,
            taskId: Number.isFinite(taskId) ? taskId : null,
            estado,
            tipo,
            limit
        });

        res.json({
            ok: true,
            server_time_sv: getElSalvadorNowSql(),
            programaciones
        });
    } catch (error) {
        sendSafeError(res, error, 'Error al listar programaciones de MiBot');
    }
});

/**
 * POST /api/telegram/mibot/programaciones
 * Crea una programación de aviso personal MiBot para 1 o varios usuarios registrados en Telegram.
 * Si enviar_ahora=true, despacha inmediatamente un mensaje personal a cada destinatario.
 */
router.post('/mibot/programaciones', authenticateToken, requirePermission(mibotAccessPerms), async (req, res) => {
    try {
        const db = getDb();
        if (!db) return res.status(500).json({ message: 'Base de datos no inicializada' });
        const externalDb = await Promise.resolve(getExternalDb()).catch(() => null);
        const io = req.app?.get('io') || req.io || null;

        const result = await createMibotProgramacion({
            db,
            externalDb,
            payload: req.body || {},
            actorUser: req.user,
            sendTelegramFn: sendTelegramMessage,
            io
        });

        const totalDest = result.programacion?.destinatarios?.length || 0;
        const sipeSent = Number(result.sipe_notifications?.sent || 0);
        const dispatchErrors = Array.isArray(result.dispatch?.errors) ? result.dispatch.errors : [];
        let deliveryStatus = 'scheduled';
        let sentMsg = '';

        if (!result.programacion && sipeSent > 0) {
            deliveryStatus = 'sent';
            sentMsg = `Notificación enviada en tiempo real dentro de SIPE Admin a ${sipeSent} usuario(s).`;
        } else if (result.dispatch) {
            if (result.dispatch.sent === 0 && result.dispatch.failed > 0) {
                deliveryStatus = 'failed';
                const firstErr = dispatchErrors[0]?.error || 'verifica chat ID o bot activo';
                sentMsg = `No se pudo entregar por Telegram (0 de ${result.dispatch.total}): ${firstErr}.${sipeSent > 0 ? ` Sí se envió alerta dentro de SIPE Admin (${sipeSent}).` : ''}`;
            } else if (result.dispatch.failed > 0) {
                deliveryStatus = 'partial';
                sentMsg = `Aviso enviado por Telegram a ${result.dispatch.sent} de ${result.dispatch.total} usuario(s) (${result.dispatch.failed} con error: ${dispatchErrors[0]?.error || 'error'}).${sipeSent > 0 ? ` Notificaciones SIPE Admin: ${sipeSent}.` : ''}`;
            } else {
                deliveryStatus = 'sent';
                sentMsg = `Aviso MiBot enviado personalmente a ${result.dispatch.sent} de ${result.dispatch.total} usuario(s) en Telegram${sipeSent > 0 ? ` y a ${sipeSent} en SIPE Admin` : ''}.`;
            }
        } else {
            deliveryStatus = 'scheduled';
            sentMsg = `Recordatorio MiBot programado para ${totalDest} usuario(s) en Telegram${sipeSent > 0 ? ` (con notificación en SIPE Admin)` : ''}.`;
        }

        res.status(201).json({
            ok: true,
            delivery_status: deliveryStatus,
            message: sentMsg,
            programacion: result.programacion,
            dispatch: result.dispatch,
            sipe_notifications: result.sipe_notifications || null,
            task: result.task || null
        });
    } catch (error) {
        if (error.status === 400 || error.status === 404) {
            return res.status(error.status).json({ ok: false, message: error.message });
        }
        sendSafeError(res, error, 'Error al programar aviso de MiBot');
    }
});

/**
 * POST /api/telegram/mibot/programaciones/:id/enviar-ahora
 * Envía de inmediato una programación MiBot a cada uno de sus destinatarios en Telegram y SIPE Admin
 */
router.post('/mibot/programaciones/:id/enviar-ahora', authenticateToken, requirePermission(mibotAccessPerms), async (req, res) => {
    const id = parseInt(req.params.id, 10);
    if (!Number.isFinite(id) || id <= 0) {
        return res.status(400).json({ ok: false, message: 'ID de programación MiBot inválido.' });
    }

    try {
        const db = getDb();
        if (!db) return res.status(500).json({ message: 'Base de datos no inicializada' });
        const externalDb = await Promise.resolve(getExternalDb()).catch(() => null);
        const io = req.app?.get('io') || req.io || null;

        const dispatch = await dispatchMibotProgramacion({
            db,
            externalDb,
            programacionId: id,
            sendTelegramFn: sendTelegramMessage,
            isAutomaticCron: false,
            io,
            emitSystemNotif: true
        });

        const programacion = await getMibotProgramacionById(db, id);
        const firstErr = Array.isArray(dispatch.errors) && dispatch.errors[0]?.error ? dispatch.errors[0].error : null;
        let deliveryStatus = 'sent';
        let message = `MiBot envió el mensaje personalmente a ${dispatch.sent} de ${dispatch.total} destinatario(s) en Telegram y SIPE Admin.`;
        if (dispatch.sent === 0 && dispatch.failed > 0) {
            deliveryStatus = 'failed';
            message = `No se pudo entregar en Telegram (0 de ${dispatch.total}): ${firstErr || 'verifica chat ID o bot activo'}.`;
        } else if (dispatch.failed > 0) {
            deliveryStatus = 'partial';
            message = `MiBot envió a ${dispatch.sent} de ${dispatch.total} destinatario(s) (${dispatch.failed} con error: ${firstErr || 'error'}).`;
        }

        res.json({
            ok: true,
            delivery_status: deliveryStatus,
            message,
            dispatch,
            programacion
        });
    } catch (error) {
        if (error.status === 400 || error.status === 404) {
            return res.status(error.status).json({ ok: false, message: error.message });
        }
        sendSafeError(res, error, 'Error al enviar aviso de MiBot');
    }
});

/**
 * PATCH /api/telegram/mibot/programaciones/:id/estado
 * Cancelar, completar o reactivar una programación MiBot
 */
router.patch('/mibot/programaciones/:id/estado', authenticateToken, requirePermission(mibotAccessPerms), async (req, res) => {
    const id = parseInt(req.params.id, 10);
    if (!Number.isFinite(id) || id <= 0) {
        return res.status(400).json({ ok: false, message: 'ID de programación MiBot inválido.' });
    }

    const estado = String(req.body?.estado || '').trim().toUpperCase();
    if (!MIBOT_ESTADOS.includes(estado)) {
        return res.status(400).json({ ok: false, message: `Estado inválido. Permitidos: ${MIBOT_ESTADOS.join(', ')}` });
    }

    try {
        const db = getDb();
        if (!db) return res.status(500).json({ message: 'Base de datos no inicializada' });
        await ensureMibotSchema(db);

        const existing = await getMibotProgramacionById(db, id);
        if (!existing) {
            return res.status(404).json({ ok: false, message: 'Programación MiBot no encontrada.' });
        }

        let nextRun = existing.proximo_envio_at;
        if (estado === 'CANCELADO' || estado === 'COMPLETADO') {
            nextRun = null;
        } else if (estado === 'PROGRAMADO') {
            const customWhen = req.body?.programado_para
                ? normalizeScheduleDatetime(req.body.programado_para)
                : null;
            nextRun = customWhen || normalizeScheduleDatetime(existing.programado_para) || getElSalvadorNowSql();
        }

        await db.query(
            `UPDATE mibot_programaciones
             SET estado = ?, proximo_envio_at = ?
             WHERE id = ?`,
            [estado, nextRun, id]
        );

        const updated = await getMibotProgramacionById(db, id);
        res.json({
            ok: true,
            message: `Estado de programación MiBot actualizado a ${estado}.`,
            programacion: updated
        });
    } catch (error) {
        sendSafeError(res, error, 'Error al actualizar estado de programación MiBot');
    }
});

/**
 * DELETE /api/telegram/mibot/programaciones/:id
 * Eliminar una programación MiBot
 */
router.delete('/mibot/programaciones/:id', authenticateToken, requirePermission(mibotAccessPerms), async (req, res) => {
    const id = parseInt(req.params.id, 10);
    if (!Number.isFinite(id) || id <= 0) {
        return res.status(400).json({ ok: false, message: 'ID de programación MiBot inválido.' });
    }

    try {
        const db = getDb();
        if (!db) return res.status(500).json({ message: 'Base de datos no inicializada' });
        await ensureMibotSchema(db);

        const [delRes] = await db.query('DELETE FROM mibot_programaciones WHERE id = ?', [id]);
        if (!delRes || delRes.affectedRows === 0) {
            return res.status(404).json({ ok: false, message: 'Programación MiBot no encontrada.' });
        }

        res.json({ ok: true, message: 'Programación MiBot eliminada correctamente.' });
    } catch (error) {
        sendSafeError(res, error, 'Error al eliminar programación MiBot');
    }
});

router.authenticateN8nOrAdmin = authenticateN8nOrAdmin;
router.maskToken = maskToken;

module.exports = router;

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const https = require('https');
const db = require('../db');
const { signUploadUrl } = require('../utils/uploadSigner');
const {
    registerScheduler,
    recordSchedulerRun,
    markSchedulerStopped
} = require('../utils/schedulerRegistry');
const getDb = (...args) => db.getDb(...args);
const getAccountingDb = (...args) => db.getAccountingDb(...args);

const emitTicketSocketEvent = (io, eventName, payload, ticketObj = null) => {
    if (!io) return;
    if (typeof io.to === 'function') {
        const rooms = new Set(['perm_support_tickets', 'role_admin']);
        const targetTicket = ticketObj || payload?.ticket || payload;
        if (targetTicket) {
            if (targetTicket.admin_user_id && Number(targetTicket.admin_user_id) > 0) {
                rooms.add(`user_${Number(targetTicket.admin_user_id)}`);
            } else if (targetTicket.source_system === 'admin.sipesv.com' && targetTicket.user_id && Number(targetTicket.user_id) > 0) {
                rooms.add(`user_${Number(targetTicket.user_id)}`);
            }
        }
        io.to([...rooms]).emit(eventName, payload);
        return;
    }
    if (typeof io.emit === 'function') {
        io.emit(eventName, payload);
    }
};

const UPLOADS_DIR = path.join(__dirname, '..', 'uploads');
const SIBLING_SAAS_UPLOADS = [
    process.env.SYS_SAAS_UPLOADS_DIR,
    path.resolve(__dirname, '..', '..', '..', 'SIPEWEBgas', 'server', 'uploads'),
    '/var/www/SIPEWEBgas/server/uploads',
    '/opt/nova-saas/server/uploads'
].filter(Boolean);

const ensureUploadsDir = () => {
    if (!fs.existsSync(UPLOADS_DIR)) {
        fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    }
};

const DEFAULT_AGY_MODEL = 'gemini-4-neon-high';
const AVAILABLE_AGY_MODELS = [
    { id: 'gemini-4-neon-high', short: 'Neon High', label: 'gemini-4-neon-high (Recomendado · Neon High)' },
    { id: 'gemini-4-neon-xhigh', short: 'Neon XHigh', label: 'gemini-4-neon-xhigh (Neon XHigh · Máxima Profundidad)' },
    { id: 'gemini-4-carbon-high', short: 'Carbon High', label: 'gemini-4-carbon-high (Carbon High)' },
    { id: 'gemini-4-argon-high', short: 'Argon High', label: 'gemini-4-argon-high (Argon High)' },
    { id: 'claude-opus-5-5-high', short: 'Opus 5.5', label: 'claude-opus-5-5-high (Claude Opus 5.5 High)' },
    { id: 'claude-sonnet-5-5-high', short: 'Sonnet 5.5', label: 'claude-sonnet-5-5-high (Claude Sonnet 5.5 High)' },
    { id: 'gemini-3.8-flash-high', short: 'Flash High', label: 'gemini-3.8-flash-high (Gemini 3.8 Flash · Rápido)' }
];

const getModelShortLabel = (modelId = DEFAULT_AGY_MODEL) => {
    const clean = String(modelId || DEFAULT_AGY_MODEL).trim();
    const found = AVAILABLE_AGY_MODELS.find((m) => m.id === clean);
    return found ? found.short : clean;
};

const AGY_MODEL_ALIASES = {
    neon: 'gemini-4-neon-high',
    'neon-high': 'gemini-4-neon-high',
    'neonhigh': 'gemini-4-neon-high',
    'neon-xhigh': 'gemini-4-neon-xhigh',
    'neonxhigh': 'gemini-4-neon-xhigh',
    xhigh: 'gemini-4-neon-xhigh',
    carbon: 'gemini-4-carbon-high',
    'carbon-high': 'gemini-4-carbon-high',
    'carbonhigh': 'gemini-4-carbon-high',
    argon: 'gemini-4-argon-high',
    'argon-high': 'gemini-4-argon-high',
    opus: 'claude-opus-5-5-high',
    'opus-5.5': 'claude-opus-5-5-high',
    'claude-opus': 'claude-opus-5-5-high',
    sonnet: 'claude-sonnet-5-5-high',
    'sonnet-5.5': 'claude-sonnet-5-5-high',
    'claude-sonnet': 'claude-sonnet-5-5-high',
    flash: 'gemini-3.8-flash-high',
    'flash-high': 'gemini-3.8-flash-high'
};

const resolveAgyModelId = (rawModel = '') => {
    const clean = String(rawModel || '').trim().toLowerCase();
    if (!clean) return null;
    if (AGY_MODEL_ALIASES[clean]) return AGY_MODEL_ALIASES[clean];
    const exact = AVAILABLE_AGY_MODELS.find((m) => m.id.toLowerCase() === clean);
    if (exact) return exact.id;
    if (/^[a-z0-9][a-z0-9._-]{2,79}$/i.test(clean)) return clean;
    return null;
};

const escapeTelegramHtml = (val = '') => String(val || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

const schemaInitializedPools = new WeakSet();
const poolTicketColsMap = new WeakMap();
const lastReconcileByPool = new WeakMap();

const hasTicketCol = (pool, colName) => {
    const colSet = pool ? poolTicketColsMap.get(pool) : null;
    if (!colSet || colSet.size === 0) return true;
    return colSet.has(colName);
};

/**
 * Sincroniza artefactos vinculados (ai_agent_tasks, finanzas_conversaciones, notificaciones previas)
 * cuando un ticket o trabajo en Consola AGY ya fue finalizado.
 */
const syncCompletedTicketArtifacts = async (pool, ticket) => {
    if (!ticket || !ticket.id) return;
    const code = String(ticket.ticket_code || ticket.code || '').trim();

    if (pool && code) {
        try {
            await pool.query(
                `UPDATE ai_agent_tasks
                 SET status = 'completada',
                     progress = 100,
                     current_step = ?,
                     completed_at = COALESCE(completed_at, NOW()),
                     error_message = NULL
                 WHERE status IN ('en_proceso', 'pendiente', 'analizando')
                   AND (
                       title LIKE ?
                       OR title LIKE ?
                       OR (JSON_VALID(output_metadata) AND JSON_UNQUOTE(JSON_EXTRACT(output_metadata, '$.ticket_id')) = ?)
                   )`,
                [
                    ticket.status === 'cerrado'
                        ? 'Ticket cerrado · Trabajo finalizado.'
                        : 'Mejora/corrección aplicada · Ticket resuelto.',
                    `%[Ticket #${code}]%`,
                    `%${code}%`,
                    String(ticket.id)
                ]
            );
        } catch (_) {
            // La tabla ai_agent_tasks es opcional según el esquema activo
        }
    }

    try {
        const localDb = getDb();
        if (localDb) {
            await localDb.query(
                `UPDATE finanzas_conversaciones
                 SET estado_agy = 'completado', updated_at = CURRENT_TIMESTAMP
                 WHERE (ticket_id = ? OR (? != '' AND ticket_code = ?))
                   AND estado_agy IN ('planificando', 'esperando_aprobacion', 'ejecutando')`,
                [Number(ticket.id), code, code]
            ).catch(() => {});

            if (code) {
                await localDb.query(
                    `UPDATE notifications
                     SET is_read = 1
                     WHERE is_read = 0
                       AND type IN ('ticket_pending', 'ticket_created')
                       AND (
                           (JSON_VALID(data) AND JSON_UNQUOTE(JSON_EXTRACT(data, '$.ticket_id')) = ?)
                           OR title LIKE ?
                       )`,
                    [String(ticket.id), `%#${code}%`]
                ).catch(() => {});
            }
        }
    } catch (_) {
        // Silencioso en entornos aislados
    }
};

/**
 * Reconcilia trabajos/tickets finalizados en Consola AGY o Telegram que hayan quedado
 * rezagados en estado 'en_proceso' o 'abierto', así como tareas agénticas (ai_agent_tasks)
 * y modelo predeterminado 'gemini-4-carbon-high' en tickets aún pendientes de planificar.
 */
const reconcileCompletedTicketJobs = async (pool, { force = false } = {}) => {
    if (!pool) return;
    const now = Date.now();
    const lastRun = lastReconcileByPool.get(pool) || 0;
    if (!force && now - lastRun < 10000) return;
    lastReconcileByPool.set(pool, now);

    if (hasTicketCol(pool, 'agy_status')) {
        try {
            const [completedRows] = await pool.query(
                `SELECT id, ticket_code, status, agy_status, agy_approved_by, resolution_notes
                 FROM support_tickets
                 WHERE agy_status = 'completado' AND status IN ('abierto', 'en_proceso')
                 LIMIT 50`
            );
            const stuckCompleted = (completedRows || []).filter(
                (r) => r && r.agy_status === 'completado' && (r.status === 'abierto' || r.status === 'en_proceso')
            );
            for (const row of stuckCompleted) {
                const solverName = row.agy_approved_by
                    ? (String(row.agy_approved_by).includes('(AGY)') ? row.agy_approved_by : `${row.agy_approved_by} (AGY)`)
                    : 'Consola AGY';
                const notes = (row.resolution_notes && String(row.resolution_notes).trim())
                    ? row.resolution_notes
                    : 'Solución ejecutada satisfactoriamente en Consola AGY.';
                try {
                    await pool.query(
                        `UPDATE support_tickets
                         SET status = 'resuelto',
                             include_in_ai_prompt = 0,
                             resolution_notes = ?,
                             resolved_version = NULL,
                             resolved_by_name = COALESCE(NULLIF(resolved_by_name, ''), ?),
                             resolved_at = COALESCE(resolved_at, agy_updated_at, NOW())
                         WHERE id = ?`,
                        [notes, solverName, row.id]
                    );
                } catch (_) {
                    await pool.query(
                        `UPDATE support_tickets
                         SET status = 'resuelto',
                             resolution_notes = ?,
                             resolved_version = NULL,
                             resolved_by_name = ?,
                             resolved_at = NOW(),
                             creator_notified_at = NULL
                         WHERE id = ?`,
                        [notes, solverName, row.id]
                    ).catch(() => {});
                }
                await syncCompletedTicketArtifacts(pool, { ...row, status: 'resuelto' });
            }
        } catch (_) {
            // Ignorar si esquema parcial no soporta la consulta
        }
    }

    if (hasTicketCol(pool, 'include_in_ai_prompt')) {
        try {
            const [staleAiRows] = await pool.query(
                `SELECT id, ticket_code, status, include_in_ai_prompt
                 FROM support_tickets
                 WHERE status IN ('resuelto', 'cerrado') AND include_in_ai_prompt = 1
                 LIMIT 50`
            );
            const toClean = (staleAiRows || []).filter(
                (r) => r && (r.status === 'resuelto' || r.status === 'cerrado') && Number(r.include_in_ai_prompt) === 1
            );
            for (const row of toClean) {
                await pool.query('UPDATE support_tickets SET include_in_ai_prompt = 0 WHERE id = ?', [row.id]).catch(() => {});
                await syncCompletedTicketArtifacts(pool, row);
            }
        } catch (_) { /* ignore */ }
    }

    // Reconciliar tareas agénticas (ai_agent_tasks) cuyos tickets ya están resueltos o cerrados
    try {
        await pool.query(
            `UPDATE ai_agent_tasks t
             INNER JOIN support_tickets st
                 ON st.ticket_code IS NOT NULL
                AND st.ticket_code != ''
                AND (
                    t.title LIKE CONCAT('%[Ticket #', st.ticket_code, ']%')
                    OR t.title LIKE CONCAT('%', st.ticket_code, '%')
                    OR (JSON_VALID(t.output_metadata) AND JSON_UNQUOTE(JSON_EXTRACT(t.output_metadata, '$.ticket_id')) = CAST(st.id AS CHAR))
                )
             SET t.status = 'completada',
                 t.progress = 100,
                 t.current_step = CASE
                     WHEN st.status = 'cerrado' THEN 'Ticket cerrado · Trabajo finalizado.'
                     ELSE 'Mejora/corrección aplicada · Ticket resuelto.'
                 END,
                 t.completed_at = COALESCE(t.completed_at, st.resolved_at, NOW()),
                 t.error_message = NULL
             WHERE t.status IN ('en_proceso', 'pendiente', 'analizando')
               AND (st.status IN ('resuelto', 'cerrado') OR st.agy_status = 'completado')`
        );
    } catch (_) {
        // Tabla ai_agent_tasks no presente en este pool
    }

    // Asegurar que tickets nuevos/idle sin modelo asignado hereden el modelo predeterminado vigente
    if (hasTicketCol(pool, 'agy_model') && hasTicketCol(pool, 'agy_status')) {
        try {
            let activeDefault = DEFAULT_AGY_MODEL;
            try {
                const [cfgRows] = await pool.query('SELECT default_model FROM agy_server_settings WHERE id = 1 LIMIT 1');
                if (cfgRows?.[0]?.default_model) activeDefault = String(cfgRows[0].default_model).trim();
            } catch (_) { /* fallback DEFAULT_AGY_MODEL */ }
            const [legacyModelRows] = await pool.query(
                `SELECT id, agy_model, agy_status, status
                 FROM support_tickets
                 WHERE (agy_model IS NULL OR agy_model = '')
                   AND agy_status = 'idle'
                   AND status IN ('abierto', 'en_proceso')
                 LIMIT 50`
            );
            const toUpgrade = (legacyModelRows || []).filter(
                (r) => r && r.agy_status === 'idle' && (!r.agy_model || r.agy_model === '')
            );
            for (const row of toUpgrade) {
                await pool.query('UPDATE support_tickets SET agy_model = ? WHERE id = ?', [activeDefault, row.id]).catch(() => {});
            }
        } catch (_) { /* ignore */ }
    }
};

const ensureTicketSchema = async (pool) => {
    if (!pool || schemaInitializedPools.has(pool)) return;
    try {
        await pool.query(`
            CREATE TABLE IF NOT EXISTS support_tickets (
                id INT AUTO_INCREMENT PRIMARY KEY,
                ticket_code VARCHAR(32) NOT NULL UNIQUE,
                company_id INT NULL,
                user_id INT NOT NULL,
                admin_user_id INT NULL,
                user_name VARCHAR(150) NOT NULL,
                user_role VARCHAR(60) NULL,
                type ENUM('problema', 'requerimiento', 'mejora', 'consulta') NOT NULL DEFAULT 'problema',
                priority ENUM('baja', 'media', 'alta', 'urgente') NOT NULL DEFAULT 'media',
                status ENUM('abierto', 'en_proceso', 'resuelto', 'cerrado') NOT NULL DEFAULT 'abierto',
                subject VARCHAR(255) NOT NULL,
                description TEXT NOT NULL,
                module_name VARCHAR(120) NULL,
                page_url VARCHAR(255) NULL,
                source_system VARCHAR(40) NULL DEFAULT 'admin.sipesv.com',
                screenshot_url VARCHAR(500) NULL,
                attachments_json LONGTEXT NULL,
                diagnostics_json LONGTEXT NULL,
                diagnostic_relevance VARCHAR(30) NULL DEFAULT 'sin_errores',
                diagnostic_score INT NOT NULL DEFAULT 0,
                include_in_ai_prompt TINYINT(1) NOT NULL DEFAULT 0,
                ai_notes TEXT NULL,
                custom_logs LONGTEXT NULL,
                ai_mode VARCHAR(30) NOT NULL DEFAULT 'agent_prompt',
                agent_platform VARCHAR(40) NOT NULL DEFAULT 'antigravity',
                ai_bundled_at DATETIME NULL,
                agy_status VARCHAR(40) NOT NULL DEFAULT 'idle',
                agy_model VARCHAR(80) NULL DEFAULT 'gemini-4-neon-high',
                agy_plan_markdown LONGTEXT NULL,
                agy_execution_log LONGTEXT NULL,
                agy_approved_by VARCHAR(120) NULL,
                agy_plan_version INT NOT NULL DEFAULT 0,
                agy_telegram_msg_id VARCHAR(64) NULL,
                agy_updated_at DATETIME NULL,
                resolution_notes TEXT NULL,
                resolved_version VARCHAR(50) NULL,
                resolved_by INT NULL,
                resolved_by_name VARCHAR(150) NULL,
                resolved_at DATETIME NULL,
                creator_notified_at DATETIME NULL,
                telegram_message_id VARCHAR(64) NULL,
                telegram_chat_id VARCHAR(64) NULL,
                telegram_messages_json JSON NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX idx_support_tickets_company_status (company_id, status),
                INDEX idx_support_tickets_user_status (user_id, status),
                INDEX idx_support_tickets_admin_user (admin_user_id, status),
                INDEX idx_support_tickets_created (created_at)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);

        const extraColumns = [
            ['admin_user_id', 'INT NULL'],
            ['source_system', "VARCHAR(40) NULL DEFAULT 'sys.sipesv.com'"],
            ['attachments_json', 'LONGTEXT NULL'],
            ['diagnostics_json', 'LONGTEXT NULL'],
            ['diagnostic_relevance', "VARCHAR(30) NULL DEFAULT 'sin_errores'"],
            ['diagnostic_score', 'INT NOT NULL DEFAULT 0'],
            ['include_in_ai_prompt', 'TINYINT(1) NOT NULL DEFAULT 0'],
            ['ai_notes', 'TEXT NULL'],
            ['custom_logs', 'LONGTEXT NULL'],
            ['ai_mode', "VARCHAR(30) NOT NULL DEFAULT 'agent_prompt'"],
            ['agent_platform', "VARCHAR(40) NOT NULL DEFAULT 'antigravity'"],
            ['ai_bundled_at', 'DATETIME NULL'],
            ['agy_status', "VARCHAR(40) NOT NULL DEFAULT 'idle'"],
            ['agy_model', "VARCHAR(80) NULL DEFAULT 'gemini-4-neon-high'"],
            ['agy_plan_markdown', 'LONGTEXT NULL'],
            ['agy_execution_log', 'LONGTEXT NULL'],
            ['agy_approved_by', 'VARCHAR(120) NULL'],
            ['agy_plan_version', 'INT NOT NULL DEFAULT 0'],
            ['agy_telegram_msg_id', 'VARCHAR(64) NULL'],
            ['agy_updated_at', 'DATETIME NULL'],
            ['resolved_version', 'VARCHAR(50) NULL'],
            ['resolved_by', 'INT NULL'],
            ['telegram_messages_json', 'JSON NULL']
        ];

        for (const [colName, colDef] of extraColumns) {
            try {
                const [cols] = await pool.query(`SHOW COLUMNS FROM support_tickets LIKE ?`, [colName]);
                if (!cols || cols.length === 0) {
                    await pool.query(`ALTER TABLE support_tickets ADD COLUMN ${colName} ${colDef}`);
                }
            } catch (_) {
                // Ignore if already exists or restricted
            }
        }

        try {
            await pool.query("ALTER TABLE support_tickets MODIFY COLUMN agy_model VARCHAR(100) NULL DEFAULT 'gemini-4-neon-high'");
        } catch (_) {
            // Ignore if ALTER restricted
        }

        try {
            const [allCols] = await pool.query('SHOW COLUMNS FROM support_tickets');
            if (Array.isArray(allCols) && allCols.length > 0) {
                const colSet = new Set(allCols.map((c) => c.Field || c.COLUMN_NAME).filter(Boolean));
                if (colSet.size > 0) {
                    poolTicketColsMap.set(pool, colSet);
                }
            }
        } catch (_) {
            // Ignore in mock test pools
        }

        await pool.query(`
            CREATE TABLE IF NOT EXISTS support_ticket_messages (
                id INT AUTO_INCREMENT PRIMARY KEY,
                ticket_id INT NOT NULL,
                sender_type VARCHAR(30) NOT NULL DEFAULT 'user',
                sender_id INT NULL,
                sender_user_id INT NULL,
                sender_name VARCHAR(150) NOT NULL,
                sender_role VARCHAR(60) NOT NULL DEFAULT 'user',
                source VARCHAR(30) NOT NULL DEFAULT 'web',
                message TEXT NOT NULL,
                attachment_url VARCHAR(500) NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                INDEX idx_ticket_messages_ticket (ticket_id, created_at)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);

        const msgExtraColumns = [
            ['sender_type', "VARCHAR(30) NOT NULL DEFAULT 'user'"],
            ['sender_id', 'INT NULL'],
            ['sender_user_id', 'INT NULL'],
            ['sender_role', "VARCHAR(60) NOT NULL DEFAULT 'user'"],
            ['source', "VARCHAR(30) NOT NULL DEFAULT 'web'"],
            ['attachment_url', 'VARCHAR(500) NULL']
        ];
        for (const [colName, colDef] of msgExtraColumns) {
            try {
                const [cols] = await pool.query(`SHOW COLUMNS FROM support_ticket_messages LIKE ?`, [colName]);
                if (!cols || cols.length === 0) {
                    await pool.query(`ALTER TABLE support_ticket_messages ADD COLUMN ${colName} ${colDef}`);
                }
            } catch (_) {
                // Ignore
            }
        }

        await pool.query(`
            CREATE TABLE IF NOT EXISTS agy_server_settings (
                id INT PRIMARY KEY DEFAULT 1,
                ssh_host VARCHAR(150) NOT NULL DEFAULT '5.252.55.29',
                ssh_port INT NOT NULL DEFAULT 22,
                ssh_user VARCHAR(80) NOT NULL DEFAULT 'root',
                ssh_password VARCHAR(255) NULL,
                ssh_key_path VARCHAR(255) NULL,
                project_path VARCHAR(255) NOT NULL DEFAULT '/var/www/sipeadmin',
                agy_command VARCHAR(120) NOT NULL DEFAULT 'agy',
                default_model VARCHAR(80) NOT NULL DEFAULT 'gemini-4-neon-high',
                available_models_json TEXT NULL,
                execution_mode VARCHAR(30) NOT NULL DEFAULT 'auto',
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);

        try {
            await pool.query("ALTER TABLE agy_server_settings MODIFY COLUMN default_model VARCHAR(100) NOT NULL DEFAULT 'gemini-4-neon-high'");
        } catch (_) { /* ignore */ }

        try {
            await pool.query(
                `UPDATE agy_server_settings
                 SET default_model = ?
                 WHERE default_model IS NULL OR default_model = ''`,
                [DEFAULT_AGY_MODEL]
            );
        } catch (_) { /* ignore */ }

        await reconcileCompletedTicketJobs(pool, { force: true });

        schemaInitializedPools.add(pool);
    } catch (err) {
        console.warn('[TicketService] ensureTicketSchema warning:', err.message);
    }
};

/**
 * Obtiene el pool principal de tickets:
 * Conecta directamente a `db_sistema_saas` (sys.sipesv.com) para que todos los tickets
 * de admin.sipesv.com alimenten en tiempo real a sys.sipesv.com.
 * Si `db_sistema_saas` no está accesible (ej. entorno de test aislado), usa `getDb()` (db_sipe_admin).
 */
const getTicketPool = async () => {
    if (process.env.TICKET_FORCE_LOCAL_DB === 'true') {
        const localPool = getDb();
        await ensureTicketSchema(localPool);
        return { pool: localPool, isSharedSaas: false };
    }
    try {
        const saasPool = await getAccountingDb();
        await saasPool.query('SELECT 1');
        await ensureTicketSchema(saasPool);
        return { pool: saasPool, isSharedSaas: true };
    } catch (_) {
        const localPool = getDb();
        await ensureTicketSchema(localPool);
        return { pool: localPool, isSharedSaas: false };
    }
};

const isValidImageBuffer = (buf, ext) => {
    if (!Buffer.isBuffer(buf) || buf.length < 12) return false;
    if (ext === 'webp') {
        return buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
    }
    if (ext === 'png') {
        return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47;
    }
    if (ext === 'jpg') {
        return buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF;
    }
    return false;
};

const saveBase64Screenshot = (base64Data, prefix = 'ticket') => {
    if (!base64Data || typeof base64Data !== 'string') return null;
    const trimmed = base64Data.trim();
    if (trimmed.startsWith('/api/uploads/')) {
        if (trimmed.includes('..') || trimmed.includes('\\')) {
            throw new Error('Ruta de adjunto inválida.');
        }
        return trimmed;
    }

    const match = trimmed.match(/^data:image\/(webp|png|jpeg|jpg);base64,([A-Za-z0-9+/=\s]+)$/i);
    if (!match) {
        throw new Error('Formato de imagen no permitido. Solo se aceptan imágenes PNG, JPEG o WebP.');
    }
    const ext = match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase();
    const rawBase64 = match[2].replace(/\s+/g, '');

    const buffer = Buffer.from(rawBase64, 'base64');
    if (buffer.length > 6 * 1024 * 1024) {
        throw new Error('La captura excede el límite de 6MB.');
    }
    if (!isValidImageBuffer(buffer, ext)) {
        throw new Error('El contenido del archivo no corresponde a una imagen válida.');
    }

    ensureUploadsDir();
    const safePrefix = String(prefix || 'ticket').replace(/[^a-zA-Z0-9_-]/g, '');
    const filename = `${safePrefix}-${crypto.randomUUID()}.${ext}`;
    const filepath = path.join(UPLOADS_DIR, filename);
    fs.writeFileSync(filepath, buffer);

    // Copiar también al directorio uploads de sys.sipesv.com si existe en el mismo servidor (excepto tests)
    if (!String(prefix).startsWith('TEST-')) {
        for (const siblingDir of SIBLING_SAAS_UPLOADS) {
            try {
                if (fs.existsSync(siblingDir)) {
                    fs.writeFileSync(path.join(siblingDir, filename), buffer);
                }
            } catch (_) {
                // Ignorar si no tiene permisos en directorio hermano
            }
        }
    }

    return `/api/uploads/${filename}`;
};

const normalizeAttachments = (rawAttachments, fallbackSingleBase64, prefix = 'ticket') => {
    const items = [];
    if (Array.isArray(rawAttachments)) {
        for (const item of rawAttachments.slice(0, 6)) {
            if (!item) continue;
            const src = typeof item === 'string' ? item : (item.base64 || item.dataUrl || item.url);
            if (!src) continue;
            const savedUrl = saveBase64Screenshot(src, prefix);
            if (savedUrl) {
                items.push({
                    url: savedUrl,
                    caption: typeof item === 'object' && item.caption ? String(item.caption).trim().slice(0, 240) : '',
                    annotated: Boolean(typeof item === 'object' && item.annotated),
                    created_at: new Date().toISOString()
                });
            }
        }
    }
    if (items.length === 0 && fallbackSingleBase64) {
        const singleUrl = saveBase64Screenshot(fallbackSingleBase64, prefix);
        if (singleUrl) {
            items.push({ url: singleUrl, caption: '', annotated: false, created_at: new Date().toISOString() });
        }
    }
    return items;
};

const computeDiagnosticRelevance = (diagnostics) => {
    if (!diagnostics || typeof diagnostics !== 'object') {
        return { relevance: 'sin_errores', score: 0, payload: null };
    }
    const clientRelevance = diagnostics.relevance;
    const clientScore = Number(diagnostics.relevanceScore || 0);
    const networkErrors = Array.isArray(diagnostics.networkErrors) ? diagnostics.networkErrors.slice(0, 12) : [];
    const consoleErrors = Array.isArray(diagnostics.consoleErrors) ? diagnostics.consoleErrors.slice(0, 12) : [];
    const runtimeErrors = Array.isArray(diagnostics.runtimeErrors) ? diagnostics.runtimeErrors.slice(0, 8) : [];

    let score = clientScore;
    if (!score) {
        if (networkErrors.some((e) => Number(e.status) >= 500)) score += 65;
        else if (networkErrors.length > 0) score += 40;
        if (runtimeErrors.length > 0) score += 50;
        if (consoleErrors.length > 0) score += 25;
        score = Math.min(100, score);
    }

    const relevance = clientRelevance || (
        score >= 65 ? 'alta' : score >= 35 ? 'media' : score > 0 ? 'baja' : 'sin_errores'
    );

    return {
        relevance,
        score,
        payload: {
            capturedAt: diagnostics.capturedAt || new Date().toISOString(),
            currentRoute: diagnostics.currentRoute || null,
            userAgent: diagnostics.userAgent ? String(diagnostics.userAgent).slice(0, 250) : null,
            viewport: diagnostics.viewport || null,
            relevance,
            relevanceScore: score,
            summary: diagnostics.summary || null,
            networkErrors,
            consoleErrors,
            runtimeErrors
        }
    };
};

const generateTicketCode = async (pool) => {
    try {
        const [admRows] = await pool.query(
            "SELECT ticket_code FROM support_tickets WHERE ticket_code LIKE 'ADM-%' ORDER BY id DESC LIMIT 50"
        );
        let maxSeq = 0;
        for (const r of admRows || []) {
            const m = String(r.ticket_code || '').match(/^ADM-(\d+)$/i);
            if (m) {
                const n = parseInt(m[1], 10);
                if (!isNaN(n) && n > maxSeq) maxSeq = n;
            }
        }
        if (maxSeq > 0) {
            return `ADM-${String(maxSeq + 1).padStart(4, '0')}`;
        }
    } catch (_) {
        // Fallback a MAX(id)
    }
    const [rows] = await pool.query('SELECT MAX(id) AS maxId FROM support_tickets');
    const nextNum = (Number(rows[0]?.maxId) || 0) + 1;
    return `ADM-${String(nextNum).padStart(4, '0')}`;
};

/**
 * Resuelve qué usuarios de db_sipe_admin (admin.sipesv.com) deben recibir notificación
 * para un ticket determinado (el creador y/o administradores).
 */
const resolveTargetAdminUserId = async (ticket) => {
    if (!ticket) return null;
    const localDb = getDb();
    if (ticket.admin_user_id) {
        return Number(ticket.admin_user_id);
    }
    // Si fue creado en admin.sipesv.com, user_id suele corresponder al usuario en db_sipe_admin
    if (ticket.source_system === 'admin.sipesv.com' && ticket.user_id) {
        try {
            const [uRows] = await localDb.query('SELECT id FROM users WHERE id = ? LIMIT 1', [ticket.user_id]);
            if (uRows.length > 0) return Number(uRows[0].id);
        } catch (_) { /* ignore */ }
    }
    // Intentar emparejar por nombre o username
    if (ticket.user_name) {
        try {
            const [uRows] = await localDb.query(
                'SELECT id FROM users WHERE LOWER(nombre) = LOWER(?) OR LOWER(username) = LOWER(?) LIMIT 1',
                [ticket.user_name, ticket.user_name]
            );
            if (uRows.length > 0) return Number(uRows[0].id);
        } catch (_) { /* ignore */ }
    }
    return null;
};

/**
 * Crea una notificación persistente en `db_sipe_admin.notifications` y la emite por Socket.io
 * al usuario en tiempo real (`notification:new`).
 */
const createAndEmitAdminNotification = async ({ io, userId, type, title, message, data }) => {
    if (!userId) return null;
    try {
        const localDb = getDb();
        const dataJson = data ? JSON.stringify(data) : null;
        const [res] = await localDb.query(
            `INSERT INTO notifications (user_id, type, title, message, data, is_read)
             VALUES (?, ?, ?, ?, ?, 0)`,
            [userId, type, title, message, dataJson]
        );
        const notificationObj = {
            id: res.insertId,
            user_id: Number(userId),
            type,
            title,
            message,
            data: data || {},
            is_read: 0,
            created_at: new Date().toISOString()
        };
        if (io) {
            io.to(`user_${userId}`).emit('notification:new', notificationObj);
        }
        return notificationObj;
    } catch (err) {
        console.warn('[TicketService] Error creando notificación local:', err.message);
        return null;
    }
};

const buildInteractiveTicketKeyboard = (ticketId, status = 'abierto', modelId = DEFAULT_AGY_MODEL) => {
    if (!ticketId) return undefined;
    if (status === 'resuelto' || status === 'cerrado') {
        return { inline_keyboard: [[{ text: '💬 Enviar Comentario Adicional', callback_data: `ticket_comment:${ticketId}` }]] };
    }
    const shortModel = getModelShortLabel(modelId);
    return {
        inline_keyboard: [
            [{ text: `🤖 Planificar AGY (${shortModel})`, callback_data: `agy_start_plan:${ticketId}` }],
            [{ text: `🧠 Cambiar Modelo (${shortModel})`, callback_data: `agy_model_menu:${ticketId}` }],
            [{ text: '🛠️ En Proceso', callback_data: `ticket_take:${ticketId}` }, { text: '✅ Marcar Resuelto', callback_data: `ticket_resolve:${ticketId}` }],
            [{ text: '✍️ Resolver con Nota', callback_data: `ticket_resolve_note:${ticketId}` }, { text: '💬 Comentar al Usuario', callback_data: `ticket_comment:${ticketId}` }]
        ]
    };
};

const buildAgyPlanApprovalKeyboard = (ticketId, modelId = DEFAULT_AGY_MODEL) => {
    const shortModel = getModelShortLabel(modelId);
    return {
        inline_keyboard: [
            [{ text: `✅ Aprobar y Ejecutar (${shortModel})`, callback_data: `agy_plan_approve:${ticketId}` }],
            [{ text: `🧠 Cambiar Modelo (${shortModel})`, callback_data: `agy_model_menu:${ticketId}` }],
            [
                { text: '✏️ Ampliar / Re-planificar', callback_data: `agy_plan_feedback:${ticketId}` },
                { text: '❌ Denegar Plan', callback_data: `agy_plan_reject:${ticketId}` }
            ]
        ]
    };
};

/**
 * Envía aviso interactivo a Telegram compartiendo el bot y chats técnicos de sys.sipesv.com (db_sistema_saas)
 * para que los administradores puedan reaccionar con botones inline (Aprobar AGY, En Proceso, Resolver, Comentar).
 */
const sendTelegramSupportAlert = async (htmlText, options = {}) => {
    try {
        const { pool: ticketPool, isSharedSaas } = await getTicketPool();
        const localDb = getDb();
        let botToken = null;
        const targetChatIds = new Set();

        // 1. Priorizar bot y destinatarios de db_sistema_saas (donde está conectado el webhook interactivo de tickets/AGY)
        if (isSharedSaas && ticketPool) {
            try {
                const [saasCfg] = await ticketPool.query('SELECT bot_token, is_active, support_tickets_active FROM telegram_settings WHERE id = 1 LIMIT 1');
                if (saasCfg?.[0]?.bot_token && saasCfg[0].is_active !== 0 && saasCfg[0].support_tickets_active !== 0) {
                    botToken = saasCfg[0].bot_token;
                }
                const [saasChats] = await ticketPool.query(
                    `SELECT DISTINCT chat_id FROM telegram_chat_bindings WHERE receive_support_tickets = 1 AND company_id IS NULL`
                );
                for (const c of saasChats || []) {
                    if (c.chat_id) targetChatIds.add(String(c.chat_id));
                }
            } catch (_) { /* ignore */ }
        }

        // 2. Fallback al bot local de db_sipe_admin si no se obtuvo de SaaS
        if (!botToken) {
            try {
                const [cfgRows] = await localDb.query('SELECT bot_token, is_active FROM telegram_config WHERE id = 1 LIMIT 1');
                botToken = cfgRows?.[0]?.bot_token || process.env.TELEGRAM_BOT_TOKEN;
            } catch (_) {
                botToken = process.env.TELEGRAM_BOT_TOKEN;
            }
        }
        if (!botToken) return false;

        try {
            const [tgUsers] = await localDb.query(
                `SELECT tu.telegram_user_id
                 FROM telegram_usuarios tu
                 INNER JOIN users u ON u.id = tu.user_id
                 LEFT JOIN roles r ON r.id = u.role_id
                 WHERE tu.activo = 1
                   AND u.status = 'active'
                   AND (u.role_id = 1 OR LOWER(COALESCE(r.name, '')) IN ('admin', 'administrator', 'administrador', 'super admin', 'superadmin'))`
            );
            for (const u of tgUsers || []) {
                if (u.telegram_user_id) targetChatIds.add(String(u.telegram_user_id));
            }
        } catch (_) { /* ignore */ }

        if (process.env.TELEGRAM_SUPPORT_CHAT_ID) {
            targetChatIds.add(String(process.env.TELEGRAM_SUPPORT_CHAT_ID));
        }

        const replyMarkup = options.replyMarkup || (options.ticketId ? buildInteractiveTicketKeyboard(options.ticketId, options.status || 'abierto', options.modelId || DEFAULT_AGY_MODEL) : undefined);
        const targets = Array.from(targetChatIds).slice(0, 8);

        for (const chatId of targets) {
            const payloadObj = {
                chat_id: chatId,
                text: htmlText,
                parse_mode: 'HTML'
            };
            if (replyMarkup) {
                payloadObj.reply_markup = replyMarkup;
            }
            const payload = JSON.stringify(payloadObj);
            const req = https.request({
                hostname: 'api.telegram.org',
                path: `/bot${botToken}/sendMessage`,
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Content-Length': Buffer.byteLength(payload)
                },
                timeout: 8000
            }, (res) => {
                res.resume();
            });
            req.on('timeout', () => req.destroy());
            req.on('error', () => {});
            req.write(payload);
            req.end();
        }
        return targets.length > 0;
    } catch (_) {
        // Silencioso para no bloquear flujo principal
        return false;
    }
};

const removeTelegramButtonsForTicket = async (pool, ticketId) => {
    if (!pool || !ticketId || !hasTicketCol(pool, 'telegram_messages_json')) return;
    try {
        const [rows] = await pool.query('SELECT telegram_messages_json FROM support_tickets WHERE id = ? LIMIT 1', [ticketId]);
        const raw = rows?.[0]?.telegram_messages_json;
        const list = typeof raw === 'string' ? JSON.parse(raw) : (Array.isArray(raw) ? raw : []);
        if (!Array.isArray(list) || list.length === 0) return;

        let botToken = null;
        try {
            const [saasCfg] = await pool.query('SELECT bot_token, is_active FROM telegram_settings WHERE id = 1 LIMIT 1');
            if (saasCfg?.[0]?.bot_token && saasCfg[0].is_active !== 0) botToken = saasCfg[0].bot_token;
        } catch (_) { /* ignore */ }
        if (!botToken) {
            try {
                const localDb = getDb();
                const [cfgRows] = await localDb.query('SELECT bot_token FROM telegram_config WHERE id = 1 LIMIT 1');
                botToken = cfgRows?.[0]?.bot_token || process.env.TELEGRAM_BOT_TOKEN;
            } catch (_) {
                botToken = process.env.TELEGRAM_BOT_TOKEN;
            }
        }
        if (!botToken) return;

        for (const item of list) {
            if (!item?.chatId || !item?.messageId) continue;
            const payload = JSON.stringify({
                chat_id: item.chatId,
                message_id: item.messageId,
                reply_markup: { inline_keyboard: [] }
            });
            const req = https.request({
                hostname: 'api.telegram.org',
                path: `/bot${botToken}/editMessageReplyMarkup`,
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Content-Length': Buffer.byteLength(payload)
                },
                timeout: 6000
            }, (res) => {
                res.resume();
            });
            req.on('timeout', () => req.destroy());
            req.on('error', () => {});
            req.write(payload);
            req.end();
        }
    } catch (_) {
        // Silencioso si el mensaje ya fue editado o en entornos sin red
    }
};

const toApiUploadUrl = (url) => {
    if (!url || typeof url !== 'string') return url;
    return url.startsWith('/uploads/') ? `/api${url}` : url;
};

const toSignedApiUploadUrl = (url) => {
    const normalized = toApiUploadUrl(url);
    if (!normalized || typeof normalized !== 'string') return normalized;
    if (normalized.startsWith('/api/uploads/') && !normalized.includes('sig=')) {
        return signUploadUrl(normalized);
    }
    return normalized;
};

const enrichTicketRow = (r) => {
    if (!r) return null;
    let attachments = [];
    if (r.attachments_json) {
        try {
            attachments = typeof r.attachments_json === 'string' ? JSON.parse(r.attachments_json) : r.attachments_json;
        } catch {
            attachments = [];
        }
    }
    const normalizedScreenshotUrl = toApiUploadUrl(r.screenshot_url);
    const signedScreenshotUrl = toSignedApiUploadUrl(normalizedScreenshotUrl);
    if ((!Array.isArray(attachments) || attachments.length === 0) && normalizedScreenshotUrl) {
        attachments = [{
            url: normalizedScreenshotUrl,
            signed_url: signedScreenshotUrl,
            caption: '',
            annotated: false
        }];
    } else if (Array.isArray(attachments)) {
        attachments = attachments.map((a) => {
            if (!a || !a.url) return a;
            const cleanUrl = toApiUploadUrl(a.url);
            return {
                ...a,
                url: cleanUrl,
                signed_url: a.signed_url || toSignedApiUploadUrl(cleanUrl)
            };
        });
    }

    let diagnostics = null;
    if (r.diagnostics_json) {
        try {
            diagnostics = typeof r.diagnostics_json === 'string' ? JSON.parse(r.diagnostics_json) : r.diagnostics_json;
        } catch {
            diagnostics = null;
        }
    }

    const effectiveStatus = (r.agy_status === 'completado' && (r.status === 'abierto' || r.status === 'en_proceso'))
        ? 'resuelto'
        : r.status;
    const effectiveModel = r.agy_model ? String(r.agy_model).trim() : DEFAULT_AGY_MODEL;

    return {
        ...r,
        status: effectiveStatus,
        agy_model: effectiveModel,
        include_in_ai_prompt: (effectiveStatus === 'resuelto' || effectiveStatus === 'cerrado') ? 0 : r.include_in_ai_prompt,
        code: r.ticket_code,
        creator_name: r.user_name,
        creator_username: r.user_name,
        screenshot_url: normalizedScreenshotUrl,
        signed_screenshot_url: signedScreenshotUrl,
        company_name: r.company_name || (r.source_system === 'admin.sipesv.com' ? 'SIPE Admin (admin.sipesv.com)' : 'SIPE SaaS (sys.sipesv.com)'),
        attachments: Array.isArray(attachments) ? attachments : [],
        diagnostics
    };
};

const getTicketById = async (id) => {
    const { pool, isSharedSaas } = await getTicketPool();
    let query = `
        SELECT t.*
        FROM support_tickets t
        WHERE t.id = ?
        LIMIT 1
    `;
    if (isSharedSaas) {
        query = `
            SELECT t.*, c.razon_social AS company_name, b.nombre AS branch_name
            FROM support_tickets t
            LEFT JOIN companies c ON c.id = t.company_id
            LEFT JOIN branches b ON b.id = t.branch_id
            WHERE t.id = ?
            LIMIT 1
        `;
    }
    let rows;
    try {
        [rows] = await pool.query(query, [id]);
    } catch (_) {
        [rows] = await pool.query('SELECT t.* FROM support_tickets t WHERE t.id = ? LIMIT 1', [id]);
    }
    if (!rows || rows.length === 0) return null;

    const [messages] = await pool.query(
        `SELECT * FROM support_ticket_messages WHERE ticket_id = ? ORDER BY created_at ASC, id ASC`,
        [id]
    );

    const enriched = enrichTicketRow(rows[0]);
    const normalizedMessages = (messages || []).map((m) => ({
        ...m,
        attachment_url: toApiUploadUrl(m.attachment_url),
        sender_user_id: m.sender_user_id ?? m.sender_id ?? null,
        sender_role: m.sender_role || (m.sender_type === 'user' ? 'user' : 'tech'),
        source: m.source || (m.sender_type === 'telegram' ? 'telegram' : 'web')
    }));
    return {
        ...enriched,
        messages: normalizedMessages
    };
};

const createTicket = async ({
    companyId = null,
    userId,
    adminUserId = null,
    userName,
    userRole = 'user',
    type = 'problema',
    priority = 'media',
    subject,
    description,
    moduleName = null,
    pageUrl = null,
    screenshotBase64 = null,
    attachments = null,
    diagnostics = null,
    io = null
}) => {
    const { pool } = await getTicketPool();
    let ticketCode = await generateTicketCode(pool);
    const normalizedAttachments = normalizeAttachments(attachments, screenshotBase64, 'ticket');
    const primaryScreenshotUrl = normalizedAttachments[0]?.url || null;
    const attachmentsJson = normalizedAttachments.length > 0 ? JSON.stringify(normalizedAttachments) : null;

    const diagResult = computeDiagnosticRelevance(diagnostics);
    const diagnosticsJson = diagResult.payload ? JSON.stringify(diagResult.payload) : null;

    const effectiveCompanyId = Number(companyId) || 1;
    const effectiveUserId = Number(userId) || 1;
    const effectiveAdminUserId = Number(adminUserId || userId) || effectiveUserId;
    const effectiveModuleName = moduleName
        ? (String(moduleName).includes('Admin') ? moduleName : `${moduleName} (Admin)`)
        : 'SIPE Admin';

    let insertId;
    for (let attempt = 0; attempt < 3; attempt++) {
        try {
            const [result] = await pool.query(
                `INSERT INTO support_tickets
                 (ticket_code, company_id, user_id, admin_user_id, user_name, user_role, type, priority, status,
                  subject, description, module_name, page_url, source_system, screenshot_url,
                  attachments_json, diagnostics_json, diagnostic_relevance, diagnostic_score)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'abierto', ?, ?, ?, ?, 'admin.sipesv.com', ?, ?, ?, ?, ?)`,
                [
                    ticketCode,
                    effectiveCompanyId,
                    effectiveUserId,
                    effectiveAdminUserId,
                    userName || 'Usuario SIPE Admin',
                    userRole || 'user',
                    type || 'problema',
                    priority || 'media',
                    subject,
                    description,
                    effectiveModuleName,
                    pageUrl || '/dashboard',
                    primaryScreenshotUrl,
                    attachmentsJson,
                    diagnosticsJson,
                    diagResult.relevance,
                    diagResult.score
                ]
            );
            insertId = result.insertId;
            break;
        } catch (err) {
            if (err.code === 'ER_DUP_ENTRY' && attempt < 2) {
                ticketCode = `ADM-${Date.now().toString().slice(-5)}`;
                continue;
            }
            if (err.code === 'ER_BAD_FIELD_ERROR') {
                const [fallbackResult] = await pool.query(
                    `INSERT INTO support_tickets
                     (ticket_code, company_id, user_id, user_name, user_role, type, priority, status,
                      subject, description, module_name, page_url, screenshot_url,
                      attachments_json, diagnostics_json, diagnostic_relevance, diagnostic_score)
                     VALUES (?, ?, ?, ?, ?, ?, ?, 'abierto', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                    [
                        ticketCode,
                        effectiveCompanyId,
                        effectiveUserId,
                        userName || 'Usuario SIPE Admin',
                        userRole || 'user',
                        type || 'problema',
                        priority || 'media',
                        subject,
                        description,
                        effectiveModuleName,
                        pageUrl || '/dashboard',
                        primaryScreenshotUrl,
                        attachmentsJson,
                        diagnosticsJson,
                        diagResult.relevance,
                        diagResult.score
                    ]
                );
                insertId = fallbackResult.insertId;
                break;
            }
            throw err;
        }
    }

    try {
        await pool.query(
            `INSERT INTO support_ticket_messages
             (ticket_id, sender_type, sender_id, sender_user_id, sender_name, sender_role, source, message, attachment_url)
             VALUES (?, 'user', ?, ?, ?, ?, 'web', ?, ?)`,
            [insertId, effectiveUserId, effectiveUserId, userName || 'Usuario', userRole || 'user', description, primaryScreenshotUrl]
        );
    } catch (_) {
        await pool.query(
            `INSERT INTO support_ticket_messages
             (ticket_id, sender_type, sender_id, sender_name, message, attachment_url)
             VALUES (?, 'user', ?, ?, ?, ?)`,
            [insertId, effectiveUserId, userName || 'Usuario', description, primaryScreenshotUrl]
        );
    }

    const ticket = await getTicketById(insertId);

    // Registrar estado inicial en el caché de vigilancia en tiempo real
    knownTicketStateCache.set(Number(ticket.id), {
        status: ticket.status,
        updatedAt: String(ticket.updated_at || ''),
        resolvedAt: String(ticket.resolved_at || '')
    });

    // Notificar en tiempo real al creador (confirmación de ticket pendiente) y a los administradores
    if (effectiveAdminUserId) {
        await createAndEmitAdminNotification({
            io,
            userId: effectiveAdminUserId,
            type: 'ticket_pending',
            title: `🎫 Ticket #${ticket.ticket_code} Pendiente`,
            message: `Tu ticket "${ticket.subject}" fue enviado a soporte (sys.sipesv.com) y está pendiente de atención.`,
            data: {
                ticket_id: ticket.id,
                ticket_code: ticket.ticket_code,
                status: 'abierto',
                subject: ticket.subject
            }
        });
    }

    // Notificar a otros administradores en db_sipe_admin
    try {
        const localDb = getDb();
        const [admins] = await localDb.query(
            `SELECT u.id FROM users u
             LEFT JOIN roles r ON r.id = u.role_id
             WHERE (u.role_id = 1 OR LOWER(r.name) IN ('admin', 'administrator', 'administrador'))
               AND u.status = 'active'`
        );
        for (const adm of admins) {
            if (Number(adm.id) === Number(effectiveAdminUserId)) continue;
            await createAndEmitAdminNotification({
                io,
                userId: adm.id,
                type: 'ticket_created',
                title: `🆕 Nuevo Ticket #${ticket.ticket_code} (${ticket.priority.toUpperCase()})`,
                message: `${ticket.user_name}: ${ticket.subject}`,
                data: {
                    ticket_id: ticket.id,
                    ticket_code: ticket.ticket_code,
                    status: 'abierto',
                    subject: ticket.subject
                }
            });
        }
    } catch (_) { /* ignore */ }

    if (io) {
        emitTicketSocketEvent(io, 'ticket:created', ticket, ticket);
    }

    let activeDefaultModel = DEFAULT_AGY_MODEL;
    try {
        const cfg = await getAgySettings();
        if (cfg?.default_model) activeDefaultModel = cfg.default_model;
    } catch (_) { /* ignore */ }
    const effectiveModel = ticket.agy_model || activeDefaultModel;

    sendTelegramSupportAlert(
        `🎫 <b>NUEVO TICKET DE SOPORTE — #${escapeTelegramHtml(ticket.ticket_code)}</b>\n` +
        `🌐 <b>Proyecto:</b> <code>admin.sipesv.com</code> (SIPE Admin)\n` +
        `🧠 <b>Modelo AGY:</b> <code>${escapeTelegramHtml(effectiveModel)}</code>\n\n` +
        `📌 <b>Asunto:</b> ${escapeTelegramHtml(ticket.subject)}\n` +
        `⚡ <b>Prioridad:</b> ${escapeTelegramHtml(String(ticket.priority).toUpperCase())}  |  <b>Tipo:</b> ${escapeTelegramHtml(ticket.type)}\n` +
        `📂 <b>Módulo:</b> ${escapeTelegramHtml(ticket.module_name || 'SIPE Admin')} (<code>${escapeTelegramHtml(ticket.page_url || '/dashboard')}</code>)\n` +
        `👤 <b>Solicitante:</b> ${escapeTelegramHtml(ticket.user_name)}\n\n` +
        `📝 <b>Descripción:</b>\n${escapeTelegramHtml(String(ticket.description || '').slice(0, 400))}\n\n` +
        `<i>Selecciona una acción abajo o usa /agy ${escapeTelegramHtml(ticket.ticket_code)}, /modelo ${escapeTelegramHtml(ticket.ticket_code)} o /resolver ${escapeTelegramHtml(ticket.ticket_code)} &lt;nota&gt;</i>`,
        { ticketId: ticket.id, status: ticket.status, modelId: effectiveModel }
    );

    return ticket;
};

const getTickets = async ({
    userId = null,
    userName = null,
    username = null,
    canManage = false,
    mineOnly = false,
    status = null,
    type = null,
    priority = null,
    search = '',
    page = 1,
    limit = 20
}) => {
    const { pool, isSharedSaas } = await getTicketPool();
    await reconcileCompletedTicketJobs(pool);
    const where = ['1=1'];
    const params = [];

    if (!canManage || mineOnly) {
        const userConds = [];
        if (hasTicketCol(pool, 'admin_user_id')) {
            userConds.push('t.admin_user_id = ?');
            params.push(Number(userId || 0));
        }
        if (hasTicketCol(pool, 'source_system')) {
            userConds.push("(t.source_system = 'admin.sipesv.com' AND t.user_id = ?)");
            params.push(Number(userId || 0));
        } else {
            userConds.push('t.user_id = ?');
            params.push(Number(userId || 0));
        }
        if (userName) {
            userConds.push('LOWER(t.user_name) = LOWER(?)');
            params.push(String(userName));
        }
        if (username && username !== userName) {
            userConds.push('LOWER(t.user_name) = LOWER(?)');
            params.push(String(username));
        }
        where.push(`(${userConds.join(' OR ')})`);
    }

    if (status) {
        where.push('t.status = ?');
        params.push(status);
    }
    if (type) {
        where.push('t.type = ?');
        params.push(type);
    }
    if (priority) {
        where.push('t.priority = ?');
        params.push(priority);
    }
    if (search && String(search).trim()) {
        const q = `%${String(search).trim()}%`;
        where.push('(t.ticket_code LIKE ? OR t.subject LIKE ? OR t.description LIKE ? OR t.user_name LIKE ? OR t.module_name LIKE ?)');
        params.push(q, q, q, q, q);
    }

    const safeLimit = Math.max(1, Math.min(100, parseInt(limit, 10) || 20));
    const safePage = Math.max(1, parseInt(page, 10) || 1);
    const offset = (safePage - 1) * safeLimit;
    const whereClause = where.join(' AND ');

    const [countRows] = await pool.query(
        `SELECT COUNT(*) AS total FROM support_tickets t WHERE ${whereClause}`,
        params
    );
    const total = Number(countRows[0]?.total || 0);

    let rows;
    try {
        if (isSharedSaas) {
            [rows] = await pool.query(
                `SELECT t.*, c.razon_social AS company_name, b.nombre AS branch_name
                 FROM support_tickets t
                 LEFT JOIN companies c ON c.id = t.company_id
                 LEFT JOIN branches b ON b.id = t.branch_id
                 WHERE ${whereClause}
                 ORDER BY
                    CASE t.status WHEN 'abierto' THEN 1 WHEN 'en_proceso' THEN 2 WHEN 'resuelto' THEN 3 ELSE 4 END ASC,
                    t.created_at DESC
                 LIMIT ? OFFSET ?`,
                [...params, safeLimit, offset]
            );
        } else {
            throw new Error('local query');
        }
    } catch (_) {
        [rows] = await pool.query(
            `SELECT t.*
             FROM support_tickets t
             WHERE ${whereClause}
             ORDER BY
                CASE t.status WHEN 'abierto' THEN 1 WHEN 'en_proceso' THEN 2 WHEN 'resuelto' THEN 3 ELSE 4 END ASC,
                t.created_at DESC
             LIMIT ? OFFSET ?`,
            [...params, safeLimit, offset]
        );
    }

    const items = (rows || []).map(enrichTicketRow);

    return {
        items,
        pagination: {
            total,
            page: safePage,
            limit: safeLimit,
            totalPages: Math.ceil(total / safeLimit) || 1
        }
    };
};

const getTicketStats = async ({ userId = null, userName = null, username = null, canManage = false }) => {
    const { pool } = await getTicketPool();
    await reconcileCompletedTicketJobs(pool);
    const where = ['1=1'];
    const params = [];

    if (!canManage && userId) {
        const userConds = [];
        if (hasTicketCol(pool, 'admin_user_id')) {
            userConds.push('admin_user_id = ?');
            params.push(Number(userId));
        }
        if (hasTicketCol(pool, 'source_system')) {
            userConds.push("(source_system = 'admin.sipesv.com' AND user_id = ?)");
            params.push(Number(userId));
        } else {
            userConds.push('user_id = ?');
            params.push(Number(userId));
        }
        if (userName) {
            userConds.push('LOWER(user_name) = LOWER(?)');
            params.push(String(userName));
        }
        if (username && username !== userName) {
            userConds.push('LOWER(user_name) = LOWER(?)');
            params.push(String(username));
        }
        where.push(`(${userConds.join(' OR ')})`);
    }

    const aiSumExpr = hasTicketCol(pool, 'include_in_ai_prompt')
        ? "SUM(CASE WHEN include_in_ai_prompt = 1 AND status IN ('abierto', 'en_proceso') THEN 1 ELSE 0 END)"
        : '0';

    const [rows] = await pool.query(
        `SELECT
            COUNT(*) AS total,
            SUM(CASE WHEN status = 'abierto' THEN 1 ELSE 0 END) AS abiertos,
            SUM(CASE WHEN status = 'en_proceso' THEN 1 ELSE 0 END) AS en_proceso,
            SUM(CASE WHEN status = 'resuelto' THEN 1 ELSE 0 END) AS resueltos,
            SUM(CASE WHEN status = 'cerrado' THEN 1 ELSE 0 END) AS cerrados,
            SUM(CASE WHEN priority = 'urgente' AND status IN ('abierto', 'en_proceso') THEN 1 ELSE 0 END) AS urgentes_pendientes,
            ${aiSumExpr} AS seleccionados_ia
         FROM support_tickets
         WHERE ${where.join(' AND ')}`,
        params
    );
    return rows[0] || {
        total: 0,
        abiertos: 0,
        en_proceso: 0,
        resueltos: 0,
        cerrados: 0,
        urgentes_pendientes: 0,
        seleccionados_ia: 0
    };
};

const updateTicketStatus = async (
    id,
    { status, resolutionNotes = null, resolvedVersion = null, actorId = null, actorName = 'Soporte Técnico', source = 'web', io = null, skipTelegramStatusAlert = false }
) => {
    const { pool } = await getTicketPool();
    const current = await getTicketById(id);
    if (!current) return null;

    const validStatuses = ['abierto', 'en_proceso', 'resuelto', 'cerrado'];
    const nextStatus = validStatuses.includes(status) ? status : current.status;
    const isResolving = nextStatus === 'resuelto';
    const isFinishing = isResolving || nextStatus === 'cerrado';
    const finalNotes = resolutionNotes !== null ? resolutionNotes : current.resolution_notes;
    const finalVersion = resolvedVersion !== null ? resolvedVersion : current.resolved_version;

    if (isResolving) {
        try {
            await pool.query(
                `UPDATE support_tickets
                 SET status = 'resuelto',
                     resolution_notes = ?,
                     resolved_version = ?,
                     resolved_by = ?,
                     resolved_by_name = ?,
                     resolved_at = NOW(),
                     creator_notified_at = NULL
                 WHERE id = ?`,
                [
                    finalNotes || 'Ticket resuelto satisfactoriamente.',
                    finalVersion || null,
                    actorId,
                    actorName,
                    id
                ]
            );
        } catch (_) {
            await pool.query(
                `UPDATE support_tickets
                 SET status = 'resuelto',
                     resolution_notes = ?,
                     resolved_version = ?,
                     resolved_by_name = ?,
                     resolved_at = NOW(),
                     creator_notified_at = NULL
                 WHERE id = ?`,
                [
                    finalNotes || 'Ticket resuelto satisfactoriamente.',
                    finalVersion || null,
                    actorName,
                    id
                ]
            );
        }
    } else {
        await pool.query(`UPDATE support_tickets SET status = ? WHERE id = ?`, [nextStatus, id]);
    }

    if (isFinishing) {
        if (Number(current.include_in_ai_prompt) === 1 && hasTicketCol(pool, 'include_in_ai_prompt')) {
            await pool.query('UPDATE support_tickets SET include_in_ai_prompt = 0 WHERE id = ?', [id]).catch(() => {});
        }
        if (hasTicketCol(pool, 'agy_status') && ['planificando', 'esperando_aprobacion', 'ejecutando'].includes(String(current.agy_status || ''))) {
            await pool.query("UPDATE support_tickets SET agy_status = 'completado', agy_updated_at = NOW() WHERE id = ?", [id]).catch(() => {});
        }
        await removeTelegramButtonsForTicket(pool, id);
    }

    const statusLabelMap = {
        abierto: 'Abierto (Pendiente)',
        en_proceso: 'En Proceso (Pendiente de Solución)',
        resuelto: 'Resuelto',
        cerrado: 'Cerrado'
    };

    const sysMessage = isResolving
        ? `✅ Ticket marcado como RESUELTO por ${actorName}${finalVersion ? ` (Versión ${finalVersion})` : ''}${finalNotes ? `: "${finalNotes}"` : '.'}`
        : `🔄 Estado cambiado a "${statusLabelMap[nextStatus] || nextStatus}" por ${actorName}.`;

    try {
        await pool.query(
            `INSERT INTO support_ticket_messages
             (ticket_id, sender_type, sender_id, sender_user_id, sender_name, sender_role, source, message)
             VALUES (?, 'tech', ?, ?, ?, 'tech', ?, ?)`,
            [id, actorId, actorId, actorName, source, sysMessage]
        );
    } catch (_) {
        await pool.query(
            `INSERT INTO support_ticket_messages
             (ticket_id, sender_type, sender_id, sender_name, message)
             VALUES (?, 'tech', ?, ?, ?)`,
            [id, actorId, actorName, sysMessage]
        );
    }

    const updated = await getTicketById(id);

    if (isFinishing) {
        await syncCompletedTicketArtifacts(pool, updated);
    }

    // Actualizar caché de vigilancia para evitar notificación duplicada en el poller
    knownTicketStateCache.set(Number(updated.id), {
        status: updated.status,
        updatedAt: String(updated.updated_at || ''),
        resolvedAt: String(updated.resolved_at || '')
    });

    // Notificar al usuario creador en admin.sipesv.com en tiempo real
    const targetAdminUserId = await resolveTargetAdminUserId(updated);
    if (targetAdminUserId) {
        if (isResolving) {
            await createAndEmitAdminNotification({
                io,
                userId: targetAdminUserId,
                type: 'ticket_resolved',
                title: `✅ ¡Ticket #${updated.ticket_code} Resuelto!`,
                message: `${updated.subject} — ${updated.resolution_notes || 'Tu solicitud ha sido resuelta.'}`,
                data: {
                    ticket_id: updated.id,
                    ticket_code: updated.ticket_code,
                    status: 'resuelto',
                    subject: updated.subject,
                    resolution_notes: updated.resolution_notes,
                    resolved_by_name: updated.resolved_by_name
                }
            });
            if (io) {
                io.to(`user_${targetAdminUserId}`).emit('ticket:resolved', updated);
            }
        } else {
            await createAndEmitAdminNotification({
                io,
                userId: targetAdminUserId,
                type: 'ticket_pending',
                title: `⏳ Ticket #${updated.ticket_code}: ${statusLabelMap[nextStatus] || nextStatus}`,
                message: `El estado de tu ticket "${updated.subject}" ahora es ${statusLabelMap[nextStatus] || nextStatus}.`,
                data: {
                    ticket_id: updated.id,
                    ticket_code: updated.ticket_code,
                    status: nextStatus,
                    subject: updated.subject
                }
            });
        }
    }

    if (io) {
        emitTicketSocketEvent(io, 'ticket:updated', updated, updated);
        if (isResolving) {
            emitTicketSocketEvent(io, 'ticket:resolved', updated, updated);
        }
    }

    if (!skipTelegramStatusAlert) {
        sendTelegramSupportAlert(
            `${isResolving ? '✅' : '🔄'} <b>ACTUALIZACIÓN DE TICKET (${escapeTelegramHtml(updated.ticket_code)})</b>\n` +
            `📌 <b>Asunto:</b> ${escapeTelegramHtml(updated.subject)}\n` +
            `📊 <b>Nuevo Estado:</b> ${escapeTelegramHtml(statusLabelMap[nextStatus] || nextStatus)}\n` +
            `👨‍💻 <b>Por:</b> ${escapeTelegramHtml(actorName)}\n` +
            (isResolving && finalNotes ? `🛠️ <b>Solución:</b> ${escapeTelegramHtml(finalNotes)}` : '')
        );
    }

    return updated;
};

const addTicketMessage = async (
    id,
    { senderUserId = null, senderName = 'Usuario', senderRole = 'user', source = 'web', message, attachmentBase64 = null, io = null }
) => {
    const { pool } = await getTicketPool();
    const current = await getTicketById(id);
    if (!current) return null;

    const attachmentUrl = attachmentBase64 ? saveBase64Screenshot(attachmentBase64, `ticket-reply-${id}`) : null;
    const senderTypeVal = senderRole === 'user' ? 'user' : (source === 'telegram' ? 'telegram' : 'tech');
    try {
        await pool.query(
            `INSERT INTO support_ticket_messages
             (ticket_id, sender_type, sender_id, sender_user_id, sender_name, sender_role, source, message, attachment_url)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [id, senderTypeVal, senderUserId, senderUserId, senderName, senderRole, source, message, attachmentUrl]
        );
    } catch (_) {
        await pool.query(
            `INSERT INTO support_ticket_messages
             (ticket_id, sender_type, sender_id, sender_name, message, attachment_url)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [id, senderTypeVal, senderUserId, senderName, message, attachmentUrl]
        );
    }

    await pool.query(`UPDATE support_tickets SET updated_at = NOW() WHERE id = ?`, [id]);

    const updated = await getTicketById(id);

    const targetAdminUserId = await resolveTargetAdminUserId(updated);
    if (targetAdminUserId && Number(targetAdminUserId) !== Number(senderUserId)) {
        await createAndEmitAdminNotification({
            io,
            userId: targetAdminUserId,
            type: 'ticket_comment',
            title: `💬 Respuesta en Ticket #${updated.ticket_code}`,
            message: `${senderName}: ${String(message || '').slice(0, 140)}`,
            data: {
                ticket_id: updated.id,
                ticket_code: updated.ticket_code,
                status: updated.status,
                subject: updated.subject
            }
        });
    }

    if (io) {
        emitTicketSocketEvent(io, 'ticket:message', { ticketId: Number(id), ticket: updated }, updated);
        emitTicketSocketEvent(io, 'ticket:updated', updated, updated);
    }

    if (senderRole === 'user') {
        sendTelegramSupportAlert(
            `💬 <b>NUEVO COMENTARIO EN TICKET #${escapeTelegramHtml(updated.ticket_code)}</b>\n` +
            `🌐 <b>Proyecto:</b> <code>admin.sipesv.com</code>\n` +
            `📌 <b>Asunto:</b> ${escapeTelegramHtml(updated.subject)}\n` +
            `👤 <b>Usuario:</b> ${escapeTelegramHtml(senderName)}\n\n` +
            `"${escapeTelegramHtml(String(message || '').slice(0, 400))}"`,
            { ticketId: updated.id, status: updated.status, modelId: updated.agy_model || DEFAULT_AGY_MODEL }
        );
    }

    return updated;
};

const getPendingResolvedForUser = async (userId, userName = null, username = null) => {
    if (!userId) return [];
    const { pool } = await getTicketPool();
    const userConds = [];
    const params = [];
    if (hasTicketCol(pool, 'admin_user_id')) {
        userConds.push('t.admin_user_id = ?');
        params.push(Number(userId));
    }
    if (hasTicketCol(pool, 'source_system')) {
        userConds.push("(t.source_system = 'admin.sipesv.com' AND t.user_id = ?)");
        params.push(Number(userId));
    } else {
        userConds.push('t.user_id = ?');
        params.push(Number(userId));
    }
    if (userName) {
        userConds.push('LOWER(t.user_name) = LOWER(?)');
        params.push(String(userName));
    }
    if (username && username !== userName) {
        userConds.push('LOWER(t.user_name) = LOWER(?)');
        params.push(String(username));
    }

    const [rows] = await pool.query(
        `SELECT t.*
         FROM support_tickets t
         WHERE (${userConds.join(' OR ')})
           AND t.status = 'resuelto'
           AND t.creator_notified_at IS NULL
         ORDER BY t.resolved_at DESC, t.updated_at DESC
         LIMIT 5`,
        params
    );
    return (rows || []).map(enrichTicketRow);
};

const acknowledgeResolution = async (id, userId, userName = null, username = null) => {
    const { pool } = await getTicketPool();
    const userConds = [];
    const params = [Number(id)];
    if (hasTicketCol(pool, 'admin_user_id')) {
        userConds.push('admin_user_id = ?');
        params.push(Number(userId || 0));
    }
    if (hasTicketCol(pool, 'source_system')) {
        userConds.push("(user_id = ? AND COALESCE(source_system, 'admin.sipesv.com') = 'admin.sipesv.com')");
    } else {
        userConds.push('user_id = ?');
    }
    params.push(Number(userId || 0));
    if (userName) {
        userConds.push('LOWER(user_name) = LOWER(?)');
        params.push(String(userName));
    }
    if (username && username !== userName) {
        userConds.push('LOWER(user_name) = LOWER(?)');
        params.push(String(username));
    }

    const [res] = await pool.query(
        `UPDATE support_tickets
         SET creator_notified_at = NOW()
         WHERE id = ? AND (${userConds.join(' OR ')})`,
        params
    );
    return res.affectedRows > 0;
};

const updateTicketAiReview = async (
    id,
    { includeInAiPrompt = undefined, aiNotes = undefined, customLogs = undefined, aiMode = undefined, agentPlatform = undefined }
) => {
    const { pool } = await getTicketPool();
    const sets = [];
    const params = [];
    if (includeInAiPrompt !== undefined && hasTicketCol(pool, 'include_in_ai_prompt')) {
        sets.push('include_in_ai_prompt = ?');
        params.push(includeInAiPrompt ? 1 : 0);
    }
    if (aiNotes !== undefined && hasTicketCol(pool, 'ai_notes')) {
        sets.push('ai_notes = ?');
        params.push(aiNotes ? String(aiNotes).trim() : null);
    }
    if (customLogs !== undefined && hasTicketCol(pool, 'custom_logs')) {
        sets.push('custom_logs = ?');
        params.push(customLogs ? String(customLogs).trim() : null);
    }
    if (aiMode !== undefined && hasTicketCol(pool, 'ai_mode')) {
        sets.push('ai_mode = ?');
        params.push(aiMode === 'internal_api' ? 'internal_api' : 'agent_prompt');
    }
    if (agentPlatform !== undefined && hasTicketCol(pool, 'agent_platform')) {
        sets.push('agent_platform = ?');
        params.push(String(agentPlatform || 'antigravity').slice(0, 40));
    }
    if (sets.length === 0) return getTicketById(id);

    params.push(id);
    try {
        await pool.query(`UPDATE support_tickets SET ${sets.join(', ')} WHERE id = ?`, params);
    } catch (_) {
        // Fallback a solo columnas base v297 si alguna columna extendida no existe
        const fallbackSets = [];
        const fallbackParams = [];
        if (includeInAiPrompt !== undefined) {
            fallbackSets.push('include_in_ai_prompt = ?');
            fallbackParams.push(includeInAiPrompt ? 1 : 0);
        }
        if (aiNotes !== undefined) {
            fallbackSets.push('ai_notes = ?');
            fallbackParams.push(aiNotes ? String(aiNotes).trim() : null);
        }
        if (fallbackSets.length > 0) {
            fallbackParams.push(id);
            await pool.query(`UPDATE support_tickets SET ${fallbackSets.join(', ')} WHERE id = ?`, fallbackParams);
        }
    }
    return getTicketById(id);
};

const buildAiPromptPackage = (tickets = [], { extraContext = '', agentPlatform = 'antigravity', aiMode = 'agent_prompt' } = {}) => {
    const nowStr = new Date().toLocaleString('es-SV', { timeZone: 'America/El_Salvador' });
    const lines = [
        `# 🛠️ PAQUETE DE TICKETS DE SOPORTE PARA RESOLUCIÓN CON IA (SIPE ADMIN / SAAS)`,
        `> **Generado:** ${nowStr}`,
        `> **Total de tickets en este lote:** ${tickets.length}`,
        `> **Modo de Ejecución:** ${aiMode === 'internal_api' ? 'Modo 1 — API Interna Autónoma' : `Modo 2 — Prompt + Logs (${agentPlatform.toUpperCase()})`}`,
        ``
    ];

    if (extraContext && String(extraContext).trim()) {
        lines.push(`## 📌 INSTRUCCIÓN GLOBAL DEL ADMINISTRADOR`);
        lines.push(String(extraContext).trim());
        lines.push(``);
    }

    tickets.forEach((t, index) => {
        lines.push(`---`);
        lines.push(`## ${index + 1}. [${t.ticket_code}] ${t.subject}`);
        lines.push(`- **ID Interno:** \`${t.id}\``);
        lines.push(`- **Tipo / Prioridad:** \`${t.type}\` / \`${String(t.priority).toUpperCase()}\``);
        lines.push(`- **Módulo / Ruta:** ${t.module_name || 'General'} (\`${t.page_url || 'N/A'}\`)`);
        lines.push(`- **Reportado por:** ${t.user_name} (${t.company_name || 'SIPE Admin'})`);
        lines.push(``);
        lines.push(`### 📝 Descripción del Usuario`);
        lines.push(t.description || '_Sin descripción_');
        lines.push(``);
        if (t.ai_notes && String(t.ai_notes).trim()) {
            lines.push(`### 🎯 Directriz Técnica para la IA`);
            lines.push(`> ${String(t.ai_notes).trim().replace(/\n/g, '\n> ')}`);
            lines.push(``);
        }
        if (t.custom_logs && String(t.custom_logs).trim()) {
            lines.push(`### 📋 Logs Adjuntos`);
            lines.push('```text');
            lines.push(String(t.custom_logs).trim().slice(0, 4000));
            lines.push('```');
            lines.push(``);
        }
    });

    return lines.join('\n');
};

const getAiBundleTickets = async ({ ticketIds = null } = {}) => {
    const { pool } = await getTicketPool();
    const where = ['1=1'];
    const params = [];
    if (Array.isArray(ticketIds) && ticketIds.length > 0) {
        where.push(`t.id IN (${ticketIds.map(() => '?').join(',')})`);
        params.push(...ticketIds.map((n) => Number(n)));
    } else {
        where.push("t.include_in_ai_prompt = 1 AND t.status IN ('abierto', 'en_proceso')");
    }
    const [rows] = await pool.query(
        `SELECT t.* FROM support_tickets t WHERE ${where.join(' AND ')} ORDER BY t.created_at ASC`,
        params
    );
    return (rows || []).map(enrichTicketRow);
};

const saveAndGenerateAiBundle = async ({ items = [], extraContext = '', aiMode = 'agent_prompt', agentPlatform = 'antigravity' }) => {
    const { pool } = await getTicketPool();
    const ids = [];
    for (const item of items) {
        if (!item || !item.id) continue;
        ids.push(Number(item.id));
        await updateTicketAiReview(item.id, {
            includeInAiPrompt: item.include_in_ai_prompt !== undefined ? item.include_in_ai_prompt : 1,
            aiNotes: item.ai_notes,
            customLogs: item.custom_logs,
            aiMode,
            agentPlatform
        });
    }
    const tickets = await getAiBundleTickets({ ticketIds: ids.length > 0 ? ids : null });
    if (tickets.length > 0) {
        const ticketIds = tickets.map((t) => t.id);
        const setBundled = hasTicketCol(pool, 'ai_bundled_at')
            ? "ai_bundled_at = NOW(), status = CASE WHEN status = 'abierto' THEN 'en_proceso' ELSE status END"
            : "status = CASE WHEN status = 'abierto' THEN 'en_proceso' ELSE status END";
        try {
            await pool.query(
                `UPDATE support_tickets SET ${setBundled} WHERE id IN (${ticketIds.map(() => '?').join(',')})`,
                ticketIds
            );
        } catch (_) {
            await pool.query(
                `UPDATE support_tickets SET status = CASE WHEN status = 'abierto' THEN 'en_proceso' ELSE status END WHERE id IN (${ticketIds.map(() => '?').join(',')})`,
                ticketIds
            );
        }
    }
    const promptMarkdown = buildAiPromptPackage(tickets, { extraContext, agentPlatform, aiMode });
    return {
        tickets,
        promptMarkdown,
        count: tickets.length
    };
};

const autoTriageTicketsForAi = async () => {
    const { pool } = await getTicketPool();
    const [rows] = await pool.query(
        `SELECT * FROM support_tickets WHERE status IN ('abierto', 'en_proceso') ORDER BY created_at DESC LIMIT 25`
    );
    const triaged = [];
    for (const r of rows) {
        const autoNote = r.ai_notes || `Revisar ruta ${r.page_url || '/dashboard'} (${r.module_name || 'SIPE Admin'}) y validar flujo reportado.`;
        await pool.query(
            `UPDATE support_tickets SET include_in_ai_prompt = 1, ai_notes = ? WHERE id = ?`,
            [autoNote, r.id]
        );
        triaged.push({ id: r.id, ticket_code: r.ticket_code, ai_notes: autoNote });
    }
    return { count: triaged.length, triaged };
};

const resolveAiBundleBatch = async ({ ticketIds = [], resolutionNotes = '', resolvedVersion = null, actorId = null, actorName = 'Soporte IA', io = null }) => {
    const resolvedTickets = [];
    for (const rawId of ticketIds) {
        const id = Number(rawId);
        if (!id) continue;
        const current = await getTicketById(id);
        if (!current) continue;
        const noteToUse = (resolutionNotes && String(resolutionNotes).trim())
            ? String(resolutionNotes).trim()
            : (current.ai_notes ? `Resuelto: ${current.ai_notes}` : 'Atendido y resuelto por el equipo técnico.');
        const updated = await updateTicketStatus(id, {
            status: 'resuelto',
            resolutionNotes: noteToUse,
            resolvedVersion,
            actorId,
            actorName,
            source: 'web',
            io
        });
        await updateTicketAiReview(id, { includeInAiPrompt: 0 });
        if (updated) resolvedTickets.push(updated);
    }
    return resolvedTickets;
};

const getAgySettings = async () => {
    const { pool } = await getTicketPool();
    const [rows] = await pool.query('SELECT * FROM agy_server_settings WHERE id = 1 LIMIT 1');
    const cfg = rows?.[0] || {
        ssh_host: '5.252.55.29',
        ssh_port: 22,
        ssh_user: 'root',
        project_path: '/var/www/sipeadmin',
        agy_command: 'agy',
        default_model: DEFAULT_AGY_MODEL,
        execution_mode: 'auto'
    };
    const { ssh_password, ...safeCfg } = cfg;
    const normalizedDefault = safeCfg.default_model
        ? String(safeCfg.default_model).trim()
        : DEFAULT_AGY_MODEL;
    return {
        ...safeCfg,
        default_model: normalizedDefault,
        ssh_password: '',
        has_ssh_password: Boolean(ssh_password),
        available_models: AVAILABLE_AGY_MODELS
    };
};

const setTicketAgyModel = async (ticketId, rawModel, { setAsDefault = false } = {}) => {
    const resolvedModel = resolveAgyModelId(rawModel);
    if (!resolvedModel) {
        throw new Error(`Modelo AGY no válido: "${rawModel}".`);
    }
    const { pool } = await getTicketPool();

    if (setAsDefault) {
        await pool.query(
            `INSERT INTO agy_server_settings (id, default_model)
             VALUES (1, ?)
             ON DUPLICATE KEY UPDATE default_model = VALUES(default_model)`,
            [resolvedModel]
        );
    }

    let updatedTicket = null;
    if (ticketId) {
        await pool.query(
            `UPDATE support_tickets
             SET agy_model = ?, agy_updated_at = NOW()
             WHERE id = ?`,
            [resolvedModel, Number(ticketId)]
        );
        updatedTicket = await getTicketById(Number(ticketId));
    }

    return {
        model: resolvedModel,
        shortLabel: getModelShortLabel(resolvedModel),
        setAsDefault: Boolean(setAsDefault),
        ticket: updatedTicket
    };
};

const saveAgySettings = async (payload = {}) => {
    const { pool } = await getTicketPool();
    await pool.query(
        `INSERT INTO agy_server_settings (id, ssh_host, ssh_port, ssh_user, ssh_password, project_path, agy_command, default_model, execution_mode)
         VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
            ssh_host = VALUES(ssh_host),
            ssh_port = VALUES(ssh_port),
            ssh_user = VALUES(ssh_user),
            ssh_password = COALESCE(NULLIF(VALUES(ssh_password), ''), ssh_password),
            project_path = VALUES(project_path),
            agy_command = VALUES(agy_command),
            default_model = VALUES(default_model),
            execution_mode = VALUES(execution_mode)`,
        [
            payload.ssh_host || '5.252.55.29',
            Number(payload.ssh_port) || 22,
            payload.ssh_user || 'root',
            payload.ssh_password || null,
            payload.project_path || '/var/www/sipeadmin',
            payload.agy_command || 'agy',
            payload.default_model || DEFAULT_AGY_MODEL,
            payload.execution_mode || 'auto'
        ]
    );
    return getAgySettings();
};

const approveAndGeneratePlan = async (id, { model = DEFAULT_AGY_MODEL, aiNotes = '', feedbackComment = '', actorName = 'Administrador', io = null }) => {
    const { pool } = await getTicketPool();
    const ticket = await getTicketById(id);
    if (!ticket) throw new Error('Ticket no encontrado');

    const chosenModel = String(model || DEFAULT_AGY_MODEL).trim();
    const nextVersion = Number(ticket.agy_plan_version || 0) + 1;
    const planMd = [
        `# 📋 PLAN DE EJECUCIÓN AGY v${nextVersion} — ${ticket.ticket_code}`,
        `- **Modelo:** ${chosenModel}`,
        `- **Asunto:** ${ticket.subject}`,
        `- **Módulo / Ruta:** ${ticket.module_name || 'SIPE Admin'} (${ticket.page_url || '/dashboard'})`,
        aiNotes ? `- **Directriz Técnica:** ${aiNotes}` : null,
        feedbackComment ? `- **Observaciones / Feedback:** ${feedbackComment}` : null,
        ``,
        `## Pasos Propuestos`,
        `1. Inspeccionar componente y controlador asociado a \`${ticket.page_url || '/dashboard'}\`.`,
        `2. Aplicar ajuste solicitado en "${ticket.subject}" respetando reglas de SIPE Admin.`,
        `3. Ejecutar pruebas automatizadas y validar compilación antes de notificar al usuario.`
    ].filter(Boolean).join('\n');

    await pool.query(
        `UPDATE support_tickets
         SET status = CASE WHEN status = 'abierto' THEN 'en_proceso' ELSE status END,
             ai_notes = COALESCE(NULLIF(?, ''), ai_notes),
             agy_status = 'esperando_aprobacion',
             agy_model = ?,
             agy_plan_markdown = ?,
             agy_approved_by = ?,
             agy_plan_version = ?,
             agy_updated_at = NOW()
         WHERE id = ?`,
        [aiNotes, chosenModel, planMd, actorName, nextVersion, id]
    );

    const updated = await getTicketById(id);
    if (io) emitTicketSocketEvent(io, 'ticket:updated', updated, updated);

    sendTelegramSupportAlert(
        `🤖 <b>PLAN DE EJECUCIÓN AGY (v${nextVersion}) — #${escapeTelegramHtml(updated.ticket_code)}</b>\n` +
        `🌐 <b>Proyecto:</b> <code>admin.sipesv.com (SIPE Admin)</code>\n` +
        `🖥️ <b>Entorno:</b> <code>Consola AGY</code>  |  🧠 <b>Modelo:</b> <code>${escapeTelegramHtml(chosenModel)}</code>\n` +
        `📌 <b>Asunto:</b> ${escapeTelegramHtml(updated.subject)}\n` +
        `📂 <b>Módulo / Ruta:</b> ${escapeTelegramHtml(updated.module_name || 'SIPE Admin')} (<code>${escapeTelegramHtml(updated.page_url || '/dashboard')}</code>)\n\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `${escapeTelegramHtml(planMd)}\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `👇 <b>Selecciona una decisión para la Consola AGY:</b>`,
        { replyMarkup: buildAgyPlanApprovalKeyboard(updated.id, chosenModel) }
    );

    return updated;
};

const executeApprovedPlan = async (id, { actorId = null, actorName = 'Administrador', resolutionNotes = null, resolvedVersion = null, io = null } = {}) => {
    const { pool } = await getTicketPool();
    const current = await getTicketById(id);
    if (!current) throw new Error('Ticket no encontrado');

    const usedModel = current.agy_model || DEFAULT_AGY_MODEL;
    const planVer = current.agy_plan_version || 1;
    const logLine = `[${new Date().toISOString()}] Plan v${planVer} (${usedModel}) aprobado y ejecutado por ${actorName}.`;
    const finalResolutionNotes = (resolutionNotes && String(resolutionNotes).trim())
        ? String(resolutionNotes).trim()
        : `Solución ejecutada mediante Plan AGY v${planVer} (${usedModel}).`;

    try {
        await pool.query(
            `UPDATE support_tickets
             SET agy_status = 'completado',
                 include_in_ai_prompt = 0,
                 agy_approved_by = ?,
                 agy_execution_log = CONCAT(COALESCE(agy_execution_log, ''), '\n', ?),
                 agy_updated_at = NOW()
             WHERE id = ?`,
            [actorName, logLine, id]
        );
    } catch (_) {
        await pool.query(
            `UPDATE support_tickets
             SET agy_status = 'completado',
                 agy_execution_log = CONCAT(COALESCE(agy_execution_log, ''), '\n', ?),
                 agy_updated_at = NOW()
             WHERE id = ?`,
            [logLine, id]
        );
    }

    const updated = await updateTicketStatus(id, {
        status: 'resuelto',
        resolutionNotes: finalResolutionNotes,
        resolvedVersion,
        actorId,
        actorName: String(actorName).includes('(AGY)') ? actorName : `${actorName} (AGY)`,
        source: 'web',
        io,
        skipTelegramStatusAlert: true
    });

    sendTelegramSupportAlert(
        `✅ <b>PLAN AGY EJECUTADO Y TICKET RESUELTO — #${escapeTelegramHtml(updated.ticket_code)}</b>\n` +
        `🌐 <b>Proyecto:</b> <code>admin.sipesv.com (SIPE Admin)</code>\n` +
        `🧠 <b>Modelo:</b> <code>${escapeTelegramHtml(usedModel)}</code>\n` +
        `📌 <b>Asunto:</b> ${escapeTelegramHtml(updated.subject)}\n` +
        `👤 <b>Aprobado por:</b> ${escapeTelegramHtml(actorName)}\n` +
        `🛠️ <b>Estado:</b> Resuelto`,
        { replyMarkup: buildInteractiveTicketKeyboard(updated.id, 'resuelto', usedModel) }
    );

    return updated;
};

const rejectPlan = async (id, { reason = 'Denegado por administrador', actorName = 'Administrador', io = null } = {}) => {
    const { pool } = await getTicketPool();
    const logLine = `[${new Date().toISOString()}] Plan denegado por ${actorName}: ${reason}`;
    await pool.query(
        `UPDATE support_tickets
         SET agy_status = 'denegado',
             agy_execution_log = CONCAT(COALESCE(agy_execution_log, ''), '\n', ?),
             agy_updated_at = NOW()
         WHERE id = ?`,
        [logLine, id]
    );
    const updated = await getTicketById(id);
    if (io) emitTicketSocketEvent(io, 'ticket:updated', updated, updated);

    sendTelegramSupportAlert(
        `❌ <b>PLAN AGY DENEGADO — #${escapeTelegramHtml(updated.ticket_code)}</b>\n` +
        `🌐 <b>Proyecto:</b> <code>admin.sipesv.com (SIPE Admin)</code>\n` +
        `📌 <b>Asunto:</b> ${escapeTelegramHtml(updated.subject)}\n` +
        `👤 <b>Por:</b> ${escapeTelegramHtml(actorName)}\n` +
        `📝 <b>Motivo:</b> ${escapeTelegramHtml(reason)}`,
        { replyMarkup: buildInteractiveTicketKeyboard(updated.id, updated.status, updated.agy_model || DEFAULT_AGY_MODEL) }
    );

    return updated;
};

/**
 * Vigilante de sincronización en tiempo real entre `sys.sipesv.com` y `admin.sipesv.com`.
 * Si un técnico en `sys.sipesv.com` (o desde Telegram) cambia un ticket a `en_proceso`, `abierto` o `resuelto`,
 * detecta el cambio y emite las notificaciones Socket.io y campana en `admin.sipesv.com`.
 */
const knownTicketStateCache = new Map();
let watcherBootstrapped = false;

const syncRealtimeTicketUpdates = async (io) => {
    try {
        const { pool } = await getTicketPool();
        await reconcileCompletedTicketJobs(pool);
        const [rows] = await pool.query(
            `SELECT *
             FROM support_tickets
             WHERE created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)
             ORDER BY updated_at DESC
             LIMIT 100`
        );

        for (const r of rows || []) {
            const id = Number(r.id);
            const prev = knownTicketStateCache.get(id);
            const currState = {
                status: r.status,
                updatedAt: String(r.updated_at || ''),
                resolvedAt: String(r.resolved_at || '')
            };

            if (!watcherBootstrapped) {
                knownTicketStateCache.set(id, currState);
                continue;
            }

            if (!prev) {
                knownTicketStateCache.set(id, currState);
                if (io) {
                    const fullNewTicket = await getTicketById(id);
                    if (fullNewTicket) {
                        emitTicketSocketEvent(io, 'ticket:created', fullNewTicket, fullNewTicket);
                    }
                }
                continue;
            }

            if (prev.status !== currState.status) {
                knownTicketStateCache.set(id, currState);
                const fullTicket = await getTicketById(id);
                if (currState.status === 'resuelto' || currState.status === 'cerrado') {
                    await syncCompletedTicketArtifacts(pool, fullTicket || r);
                }
                const targetAdminUserId = await resolveTargetAdminUserId(fullTicket || r);

                if (targetAdminUserId) {
                    if (currState.status === 'resuelto') {
                        await createAndEmitAdminNotification({
                            io,
                            userId: targetAdminUserId,
                            type: 'ticket_resolved',
                            title: `✅ ¡Ticket #${r.ticket_code} Resuelto!`,
                            message: `${r.subject} — ${r.resolution_notes || 'Tu ticket ha sido resuelto en sys.sipesv.com.'}`,
                            data: {
                                ticket_id: id,
                                ticket_code: r.ticket_code,
                                status: 'resuelto',
                                subject: r.subject,
                                resolution_notes: r.resolution_notes
                            }
                        });
                        if (io && fullTicket) {
                            io.to(`user_${targetAdminUserId}`).emit('ticket:resolved', fullTicket);
                        }
                    } else if (currState.status === 'en_proceso' || currState.status === 'abierto') {
                        const label = currState.status === 'en_proceso' ? 'En Proceso' : 'Pendiente (Abierto)';
                        await createAndEmitAdminNotification({
                            io,
                            userId: targetAdminUserId,
                            type: 'ticket_pending',
                            title: `⏳ Ticket #${r.ticket_code}: ${label}`,
                            message: `Tu ticket "${r.subject}" está ${label} en soporte técnico.`,
                            data: {
                                ticket_id: id,
                                ticket_code: r.ticket_code,
                                status: currState.status,
                                subject: r.subject
                            }
                        });
                    }
                }

                if (io && fullTicket) {
                    emitTicketSocketEvent(io, 'ticket:updated', fullTicket, fullTicket);
                    if (currState.status === 'resuelto') {
                        emitTicketSocketEvent(io, 'ticket:resolved', fullTicket, fullTicket);
                    }
                }
            } else if (prev.updatedAt !== currState.updatedAt) {
                knownTicketStateCache.set(id, currState);
                if (io) {
                    const fullTicket = await getTicketById(id);
                    if (fullTicket) {
                        emitTicketSocketEvent(io, 'ticket:updated', fullTicket, fullTicket);
                    }
                }
            }
        }
        watcherBootstrapped = true;
    } catch (_) {
        // Ignorar errores transitorios de red/BD en el poller
    }
};

let watcherIntervalId = null;
const runTicketWatcherTick = async (io) => {
    const startedAt = Date.now();
    try {
        await syncRealtimeTicketUpdates(io);
        recordSchedulerRun('ticketRealtimeWatcher', {
            ok: true,
            durationMs: Date.now() - startedAt
        });
    } catch (err) {
        recordSchedulerRun('ticketRealtimeWatcher', {
            ok: false,
            durationMs: Date.now() - startedAt,
            error: err
        });
    }
};

const initTicketRealtimeWatcher = (io) => {
    if (watcherIntervalId) clearInterval(watcherIntervalId);
    registerScheduler('ticketRealtimeWatcher', {
        cronExpression: 'interval:12s',
        timezone: 'America/El_Salvador',
        status: 'running'
    });
    // Primera carga inmediata para poblar estado base
    runTicketWatcherTick(io);
    watcherIntervalId = setInterval(() => {
        runTicketWatcherTick(io);
    }, 12000);
    if (watcherIntervalId.unref) watcherIntervalId.unref();
};

const stopTicketRealtimeWatcher = () => {
    if (watcherIntervalId) {
        clearInterval(watcherIntervalId);
        watcherIntervalId = null;
    }
    markSchedulerStopped('ticketRealtimeWatcher');
};

module.exports = {
    DEFAULT_AGY_MODEL,
    AVAILABLE_AGY_MODELS,
    getModelShortLabel,
    resolveAgyModelId,
    escapeTelegramHtml,
    buildInteractiveTicketKeyboard,
    buildAgyPlanApprovalKeyboard,
    UPLOADS_DIR,
    SIBLING_SAAS_UPLOADS,
    getTicketPool,
    ensureTicketSchema,
    reconcileCompletedTicketJobs,
    syncCompletedTicketArtifacts,
    saveBase64Screenshot,
    createTicket,
    getTickets,
    getTicketStats,
    getTicketById,
    updateTicketStatus,
    updateTicketAiReview,
    buildAiPromptPackage,
    getAiBundleTickets,
    saveAndGenerateAiBundle,
    autoTriageTicketsForAi,
    resolveAiBundleBatch,
    addTicketMessage,
    getPendingResolvedForUser,
    acknowledgeResolution,
    getAgySettings,
    saveAgySettings,
    setTicketAgyModel,
    approveAndGeneratePlan,
    executeApprovedPlan,
    rejectPlan,
    syncRealtimeTicketUpdates,
    initTicketRealtimeWatcher,
    stopTicketRealtimeWatcher
};

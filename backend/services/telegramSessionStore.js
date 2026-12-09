const dbModule = require('../db');

const ensuredSessionPools = new WeakSet();

const shouldSkipLiveTestDbWrite = (db) => {
    const isTestEnv = process.env.NODE_ENV === 'test' || Boolean(process.env.NODE_TEST_CONTEXT);
    return isTestEnv && Boolean(db?.pool?.config?.connectionConfig?.host);
};

/**
 * Crea de forma idempotente la tabla `telegram_sessions` para conservar contexto
 * multi-turno y el último evento MiBot programado entre reinicios de PM2.
 */
async function ensureTelegramSessionsSchema(db) {
    if (!db || typeof db.query !== 'function') return;
    if (ensuredSessionPools.has(db)) return;
    if (shouldSkipLiveTestDbWrite(db)) return;

    try {
        await db.query(`
            CREATE TABLE IF NOT EXISTS telegram_sessions (
                session_key VARCHAR(120) PRIMARY KEY,
                telegram_user_id VARCHAR(64) NOT NULL,
                kind VARCHAR(32) NOT NULL DEFAULT 'context',
                payload_json LONGTEXT NOT NULL,
                expires_at DATETIME NOT NULL,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX idx_tg_sess_user (telegram_user_id),
                INDEX idx_tg_sess_exp (expires_at)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);
        ensuredSessionPools.add(db);
    } catch (_) {
        // Ignorar en mocks sin DDL completo
    }
}

const buildSessionKey = (kind, telegramUserId) => `${String(kind || 'context')}:${String(telegramUserId || '')}`.slice(0, 120);

async function saveTelegramSession(kind, telegramUserId, payload, ttlMs = 20 * 60 * 1000, dbOverride = null) {
    if (!telegramUserId || !payload) return false;
    const db = dbOverride || dbModule.getDb();
    if (!db || typeof db.query !== 'function' || shouldSkipLiveTestDbWrite(db)) return false;

    try {
        await ensureTelegramSessionsSchema(db);
        const key = buildSessionKey(kind, telegramUserId);
        const ttlSec = Math.max(60, Math.round(Number(ttlMs || 1200000) / 1000));
        const expiresAt = new Date(Date.now() + ttlSec * 1000).toISOString().slice(0, 19).replace('T', ' ');
        const json = JSON.stringify(payload);
        await db.query(
            `INSERT INTO telegram_sessions (session_key, telegram_user_id, kind, payload_json, expires_at)
             VALUES (?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE payload_json = VALUES(payload_json), expires_at = VALUES(expires_at), updated_at = NOW()`,
            [key, String(telegramUserId), String(kind || 'context').slice(0, 32), json, expiresAt]
        );
        return true;
    } catch (_) {
        return false;
    }
}

async function loadTelegramSession(kind, telegramUserId, dbOverride = null) {
    if (!telegramUserId) return null;
    const db = dbOverride || dbModule.getDb();
    if (!db || typeof db.query !== 'function' || shouldSkipLiveTestDbWrite(db)) return null;

    try {
        const key = buildSessionKey(kind, telegramUserId);
        const [rows] = await db.query(
            `SELECT payload_json, expires_at FROM telegram_sessions WHERE session_key = ? LIMIT 1`,
            [key]
        );
        if (!rows || rows.length === 0) return null;
        const row = rows[0];
        if (row.expires_at && new Date(row.expires_at).getTime() <= Date.now()) {
            await db.query('DELETE FROM telegram_sessions WHERE session_key = ?', [key]).catch(() => {});
            return null;
        }
        return JSON.parse(row.payload_json);
    } catch (_) {
        return null;
    }
}

async function deleteTelegramSession(kind, telegramUserId, dbOverride = null) {
    if (!telegramUserId) return false;
    const db = dbOverride || dbModule.getDb();
    if (!db || typeof db.query !== 'function' || shouldSkipLiveTestDbWrite(db)) return false;

    try {
        const key = buildSessionKey(kind, telegramUserId);
        await db.query('DELETE FROM telegram_sessions WHERE session_key = ?', [key]);
        return true;
    } catch (_) {
        return false;
    }
}

async function pruneExpiredTelegramSessions(dbOverride = null) {
    const db = dbOverride || dbModule.getDb();
    if (!db || typeof db.query !== 'function' || shouldSkipLiveTestDbWrite(db)) return 0;

    try {
        const [res] = await db.query('DELETE FROM telegram_sessions WHERE expires_at <= NOW()');
        return Number(res?.affectedRows || 0);
    } catch (_) {
        return 0;
    }
}

module.exports = {
    shouldSkipLiveTestDbWrite,
    ensureTelegramSessionsSchema,
    buildSessionKey,
    saveTelegramSession,
    loadTelegramSession,
    deleteTelegramSession,
    pruneExpiredTelegramSessions
};

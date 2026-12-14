const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { logger } = require('../utils/logger');

const MIGRATION_LOCK_NAME = 'sipe_admin_migrations';
const MIGRATION_LOCK_TIMEOUT_SEC = 30;

const ORDERED_MIGRATIONS = [
    require('./001_catalogo_conceptos'),
    require('./002_recordatorios_native_tables'),
    require('./003_contabilidad_prepartidas')
];

/**
 * Calcula el hash SHA-256 determinístico del archivo de migración o su definición en memoria.
 */
function computeMigrationChecksum(migration) {
    const hash = crypto.createHash('sha256');
    const version = String(migration?.version || '');
    const candidatePath = migration?.filePath || (version ? path.join(__dirname, `${version}.js`) : null);
    if (candidatePath && fs.existsSync(candidatePath)) {
        hash.update(fs.readFileSync(candidatePath));
        return hash.digest('hex');
    }
    const name = String(migration?.name || version);
    const upSrc = typeof migration?.up === 'function' ? migration.up.toString() : '';
    hash.update(`${version}:${name}:${upSrc}`);
    return hash.digest('hex');
}

/**
 * Adquiere un lock distribuido MySQL sobre una sesión dedicada cuando el pool lo soporta,
 * con fallback silencioso para pools mockeados en pruebas.
 */
async function acquireMigrationLock(pool) {
    let conn = null;
    if (typeof pool.getConnection === 'function') {
        try {
            conn = await pool.getConnection();
        } catch (_) {
            return { conn: null, acquired: true, mockFallback: true };
        }
    }

    const executor = conn || pool;
    try {
        const res = await executor.query(
            'SELECT GET_LOCK(?, ?) AS acquired',
            [MIGRATION_LOCK_NAME, MIGRATION_LOCK_TIMEOUT_SEC]
        );
        const rows = Array.isArray(res) ? res[0] : (Array.isArray(res?.rows) ? res.rows : []);
        if (!Array.isArray(rows) || rows.length === 0) {
            return { conn, acquired: true, mockFallback: true };
        }
        const rawVal = rows[0]?.acquired;
        if (rawVal === undefined || rawVal === null) {
            return { conn, acquired: true, mockFallback: true };
        }
        return { conn, acquired: Number(rawVal) === 1, mockFallback: false };
    } catch (_) {
        return { conn, acquired: true, mockFallback: true };
    }
}

/**
 * Ejecuta en orden todas las migraciones versionadas de manera idempotente.
 * Maneja limpiamente pools nulos o mocks de prueba sin soporte completo SQL.
 */
async function runMigrations(pool, options = {}) {
    const migrations = Array.isArray(options.migrations) ? options.migrations : ORDERED_MIGRATIONS;
    const summary = {
        ok: true,
        applied: [],
        skipped: [],
        errors: []
    };

    if (!pool || typeof pool.query !== 'function') {
        summary.skippedAll = true;
        return summary;
    }

    const lock = await acquireMigrationLock(pool);
    try {
        if (!lock.acquired) {
            const errMsg = `No se pudo adquirir GET_LOCK('${MIGRATION_LOCK_NAME}', ${MIGRATION_LOCK_TIMEOUT_SEC})`;
            summary.ok = false;
            summary.errors.push({ version: 'migration_lock', error: errMsg });
            logger.error('Timeout adquiriendo lock exclusivo de migraciones', {
                lockName: MIGRATION_LOCK_NAME,
                timeoutSec: MIGRATION_LOCK_TIMEOUT_SEC
            });
            return summary;
        }

        try {
            await pool.query(`
                CREATE TABLE IF NOT EXISTS schema_migrations (
                    version VARCHAR(100) PRIMARY KEY,
                    name VARCHAR(255) NOT NULL,
                    checksum VARCHAR(64) NULL,
                    applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            `);
        } catch (err) {
            summary.ok = false;
            summary.errors.push({ version: 'schema_migrations', error: err.message });
            logger.warn('No se pudo asegurar tabla schema_migrations; migraciones omitidas en este entorno', {
                error: err.message
            });
            return summary;
        }

        let hasChecksumColumn = true;
        try {
            const colRes = await pool.query(
                `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'schema_migrations' AND COLUMN_NAME = 'checksum'`
            );
            const colRows = Array.isArray(colRes) ? colRes[0] : (Array.isArray(colRes?.rows) ? colRes.rows : []);
            const exists = Array.isArray(colRows) && colRows.some((r) => String(r?.COLUMN_NAME || '').toLowerCase() === 'checksum');
            if (!exists) {
                try {
                    await pool.query('ALTER TABLE schema_migrations ADD COLUMN checksum VARCHAR(64) NULL AFTER name');
                } catch (alterErr) {
                    const msg = String(alterErr?.message || '');
                    if (!/Duplicate column/i.test(msg)) {
                        hasChecksumColumn = false;
                    }
                }
            }
        } catch (_) {
            // Entornos mock sin INFORMATION_SCHEMA completo
        }

        let appliedVersions = new Set();
        try {
            const res = await pool.query('SELECT version FROM schema_migrations');
            const rows = Array.isArray(res) ? res[0] : (Array.isArray(res?.rows) ? res.rows : []);
            if (Array.isArray(rows)) {
                appliedVersions = new Set(rows.map((r) => String(r?.version || '').trim()).filter(Boolean));
            }
        } catch (err) {
            summary.ok = false;
            summary.errors.push({ version: 'schema_migrations_read', error: err.message });
            logger.warn('No se pudieron consultar migraciones previas en schema_migrations', {
                error: err.message
            });
            return summary;
        }

        for (const migration of migrations) {
            if (!migration || !migration.version || typeof migration.up !== 'function') {
                continue;
            }

            const version = String(migration.version);
            const name = String(migration.name || version);
            const checksum = computeMigrationChecksum(migration);

            if (appliedVersions.has(version)) {
                summary.skipped.push(version);
                continue;
            }

            try {
                await migration.up(pool);
                if (hasChecksumColumn) {
                    await pool.query(
                        'INSERT IGNORE INTO schema_migrations (version, name, checksum) VALUES (?, ?, ?)',
                        [version, name, checksum]
                    );
                } else {
                    await pool.query(
                        'INSERT IGNORE INTO schema_migrations (version, name) VALUES (?, ?)',
                        [version, name]
                    );
                }
                appliedVersions.add(version);
                summary.applied.push(version);
                logger.info('Migración aplicada', { version, name, checksum });
            } catch (err) {
                summary.ok = false;
                summary.errors.push({ version, name, checksum, error: err.message });
                logger.error('Error aplicando migración versionada', {
                    version,
                    name,
                    checksum,
                    error: err
                });
            }
        }

        return summary;
    } finally {
        if (lock.acquired && !lock.mockFallback) {
            const releaseExec = lock.conn || pool;
            await releaseExec.query('SELECT RELEASE_LOCK(?)', [MIGRATION_LOCK_NAME]).catch(() => {});
        }
        if (lock.conn && typeof lock.conn.release === 'function') {
            try {
                lock.conn.release();
            } catch (_) {
                // noop
            }
        }
    }
}

module.exports = {
    ORDERED_MIGRATIONS,
    computeMigrationChecksum,
    runMigrations
};

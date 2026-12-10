const { logger } = require('../utils/logger');

const ORDERED_MIGRATIONS = [
    require('./001_catalogo_conceptos'),
    require('./002_recordatorios_native_tables'),
    require('./003_contabilidad_prepartidas')
];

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

    try {
        await pool.query(`
            CREATE TABLE IF NOT EXISTS schema_migrations (
                version VARCHAR(100) PRIMARY KEY,
                name VARCHAR(255) NOT NULL,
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

        if (appliedVersions.has(version)) {
            summary.skipped.push(version);
            continue;
        }

        try {
            await migration.up(pool);
            await pool.query(
                'INSERT IGNORE INTO schema_migrations (version, name) VALUES (?, ?)',
                [version, name]
            );
            appliedVersions.add(version);
            summary.applied.push(version);
            logger.info('Migración aplicada', { version, name });
        } catch (err) {
            summary.ok = false;
            summary.errors.push({ version, name, error: err.message });
            logger.error('Error aplicando migración versionada', {
                version,
                name,
                error: err.message
            });
        }
    }

    return summary;
}

module.exports = {
    ORDERED_MIGRATIONS,
    runMigrations
};

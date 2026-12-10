process.env.NODE_ENV = 'test';

const { describe, it, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const { initDB, getDb, withTransaction, closeAllPools } = require('../db');
const {
    buildPrePartidasPreview,
    contabilizarPrePartida,
    listHistorialPrePartidas
} = require('../services/cierreContableService');
const {
    ensureRecordatoriosPagosTables,
    getNativeConsolidationStatus
} = require('../services/recordatoriosPagosService');

const RUN_MYSQL_SMOKE = process.env.CI === 'true' || process.env.RUN_MYSQL_SMOKE === '1';

describe('Integración MySQL 8 Core (schema_migrations, catalogo_conceptos, recordatorios y pre-partidas)', { skip: !RUN_MYSQL_SMOKE }, () => {
    after(async () => {
        await closeAllPools();
    });

    it('valida schema_migrations, seed 0566..0585, tablas nativas y flujo transaccional de pre-partidas con ROLLBACK', async () => {
        if (!process.env.CI && !process.env.RUN_MYSQL_SMOKE) return;

        await initDB();
        const db = getDb();

        // 1. Verificar migraciones 001..003 registradas en schema_migrations
        const [migRows] = await db.query(
            `SELECT version
             FROM schema_migrations
             WHERE version IN ('001_catalogo_conceptos', '002_recordatorios_native_tables', '003_contabilidad_prepartidas')`
        );
        const migSet = new Set((migRows || []).map((r) => r.version));
        assert.ok(migSet.has('001_catalogo_conceptos'), 'Debe existir migración 001_catalogo_conceptos');
        assert.ok(migSet.has('002_recordatorios_native_tables'), 'Debe existir migración 002_recordatorios_native_tables');
        assert.ok(migSet.has('003_contabilidad_prepartidas'), 'Debe existir migración 003_contabilidad_prepartidas');

        // 2. Verificar catálogo de conceptos seed 0566..0585
        const expectedCodes = [];
        for (let c = 566; c <= 585; c += 1) {
            expectedCodes.push(String(c).padStart(4, '0'));
        }
        const [catRows] = await db.query(
            `SELECT codigo
             FROM catalogo_conceptos
             WHERE codigo BETWEEN '0566' AND '0585'`
        );
        const catSet = new Set((catRows || []).map((r) => r.codigo));
        for (const code of expectedCodes) {
            assert.ok(catSet.has(code), `Debe existir concepto seed código ${code} en catalogo_conceptos`);
        }

        // 3. Verificar tabla contabilidad_prepartidas y consolidación nativa recordatorios
        const [cpTables] = await db.query(
            `SELECT TABLE_NAME
             FROM INFORMATION_SCHEMA.TABLES
             WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'contabilidad_prepartidas'`
        );
        assert.equal((cpTables || []).length, 1, 'Debe existir tabla contabilidad_prepartidas');

        await ensureRecordatoriosPagosTables(db);
        const recStatus = await getNativeConsolidationStatus(db);
        assert.equal(recStatus.all_native_tables_present, true);
        assert.equal(recStatus.ready_for_native_consolidation, true);

        // 4. Probar flujo completo de Pre-Partidas en MySQL real con ROLLBACK obligatorio
        const testPartida = `PP-MYSQL-${Date.now()}`;

        await assert.rejects(
            () => withTransaction(async (conn) => {
                await conn.query("SET SESSION sql_mode = CONCAT(@@sql_mode, ',STRICT_TRANS_TABLES')");

                const [empIns] = await conn.query(
                    "INSERT INTO empresas (codigo, nombre) VALUES ('__COR', 'CORE INT TEST SA')"
                );
                const empId = empIns.insertId;

                const [bcoIns] = await conn.query(
                    "INSERT INTO bancos (empresa_id, codigo, descripcion) VALUES (?, '98', 'BANCO CORE')",
                    [empId]
                );
                const [tipoIns] = await conn.query(
                    "INSERT INTO tipos_cuenta_bancaria (empresa_id, codigo, descripcion) VALUES (?, '98', 'CORRIENTE')",
                    [empId]
                );
                const [ctaIns] = await conn.query(
                    "INSERT INTO cuentas_bancarias (empresa_id, banco_id, tipo_cuenta_id, numero, nombre, cod_cta, activa, saldo_inicial) VALUES (?, ?, ?, '888777666', 'CTA CORE INT', '1102-99-01', 1, 0)",
                    [empId, bcoIns.insertId, tipoIns.insertId]
                );
                const cuentaId = ctaIns.insertId;

                await conn.query(
                    `INSERT INTO movimientos_bancarios
                        (empresa_id, cuenta_bancaria_id, fecha, fecha_aplicado, documento, concepto, monto, cargo, abono, cod_cta, es_contabilizado)
                     VALUES
                        (?, ?, '2026-12-05', '2026-12-05', 'DOC-1', 'REMESA CORE', 250.00, 0, 250.00, '4101-01-01', 0),
                        (?, ?, '2026-12-06', '2026-12-06', 'DOC-2', 'COMISION CORE', 12.50, 12.50, 0, NULL, 0)`,
                    [empId, cuentaId, empId, cuentaId]
                );

                const preview = await buildPrePartidasPreview(conn, {
                    cuenta_bancaria_id: cuentaId,
                    fecha_desde: '2026-12-01',
                    fecha_hasta: '2026-12-31'
                });

                assert.equal(preview.total_movimientos, 2);
                assert.equal(preview.total_debe, 262.50);
                assert.equal(preview.total_haber, 262.50);
                assert.equal(preview.cuadra, true);
                assert.equal(preview.movimientos_sin_cod_cta.length, 1);

                const missingMov = preview.movimientos_sin_cod_cta[0];
                const contabilizado = await contabilizarPrePartida(conn, {
                    cuenta_bancaria_id: cuentaId,
                    fecha_desde: '2026-12-01',
                    fecha_hasta: '2026-12-31',
                    num_partida: testPartida,
                    asignaciones_cod_cta: { [missingMov.key]: '5203-99-01' },
                    user: { id: null, username: 'mysql_smoke' },
                    ipAddress: '127.0.0.1'
                });

                assert.equal(contabilizado.ok, true);
                assert.equal(contabilizado.prepartida.num_partida, testPartida);

                const historial = await listHistorialPrePartidas(conn, { cuenta_bancaria_id: cuentaId, limit: 10 });
                assert.equal(historial.length, 1);
                assert.equal(historial[0].num_partida, testPartida);

                throw new Error('EXPECTED_CORE_INTEGRATION_ROLLBACK');
            }),
            /EXPECTED_CORE_INTEGRATION_ROLLBACK/
        );

        const [[residual]] = await db.query(
            'SELECT COUNT(*) AS cnt FROM contabilidad_prepartidas WHERE num_partida = ?',
            [testPartida]
        );
        assert.equal(Number(residual?.cnt || 0), 0, 'El rollback debe dejar 0 pre-partidas residuales');
    });
});

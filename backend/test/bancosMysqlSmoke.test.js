process.env.NODE_ENV = 'test';

const { describe, it, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const { initDB, getDb, withTransaction, closeAllPools } = require('../db');

const RUN_MYSQL_SMOKE = process.env.CI === 'true' || process.env.RUN_MYSQL_SMOKE === '1';

describe('Bancos MySQL 8 Real Schema & Strict Mode Smoke Test', { skip: !RUN_MYSQL_SMOKE }, () => {
    after(async () => {
        await closeAllPools();
    });

    it('initDB crea check_format/printer_calibration, ensancha num_partida, crea índices y soporta tempLlave <= 20 en Strict Mode con ROLLBACK', async () => {
        await initDB();
        const db = getDb();

        // 1. Verificar tablas de Check Designer creadas por initDB()
        const [cdTables] = await db.query(
            `SELECT TABLE_NAME
             FROM INFORMATION_SCHEMA.TABLES
             WHERE TABLE_SCHEMA = DATABASE()
               AND TABLE_NAME IN ('check_format', 'printer_calibration')`
        );
        const tableSet = new Set((cdTables || []).map(r => r.TABLE_NAME));
        assert.ok(tableSet.has('check_format'), 'Debe existir tabla check_format');
        assert.ok(tableSet.has('printer_calibration'), 'Debe existir tabla printer_calibration');

        // 2. Verificar cheques.num_partida >= 50
        const [[npCol]] = await db.query(
            `SELECT CHARACTER_MAXIMUM_LENGTH AS max_len
             FROM INFORMATION_SCHEMA.COLUMNS
             WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cheques' AND COLUMN_NAME = 'num_partida'`
        );
        assert.ok(Number(npCol?.max_len || 0) >= 50, `cheques.num_partida debe ser >= 50 (actual: ${npCol?.max_len})`);

        // 3. Verificar índices no destructivos
        const [movIdx] = await db.query("SHOW INDEX FROM movimientos_bancarios WHERE Key_name = 'idx_mov_comprobante_url'");
        assert.ok(movIdx.length > 0, 'Debe existir idx_mov_comprobante_url');

        const [mbcIdx] = await db.query("SHOW INDEX FROM movimientos_bancarios_comprobantes WHERE Key_name = 'idx_mbc_archivo_url'");
        assert.ok(mbcIdx.length > 0, 'Debe existir idx_mbc_archivo_url');

        const [chqIdx] = await db.query("SHOW INDEX FROM cheques WHERE Key_name = 'idx_cheques_cta_num_activo'");
        assert.ok(chqIdx.length > 0, 'Debe existir idx_cheques_cta_num_activo');

        // 4. Probar INSERT en cheques bajo STRICT_TRANS_TABLES con rollback obligatorio (cero residuales)
        const rollbackSentinel = new Error('EXPECTED_SMOKE_ROLLBACK');
        const tempLlave = 'T' + crypto.randomBytes(9).toString('hex');
        assert.ok(tempLlave.length <= 20);

        await assert.rejects(
            () => withTransaction(async (conn) => {
                await conn.query("SET SESSION sql_mode = CONCAT(@@sql_mode, ',STRICT_TRANS_TABLES')");

                const [empIns] = await conn.query(
                    "INSERT INTO empresas (codigo, nombre) VALUES ('__SMK', 'SMOKE TEST SA')"
                );
                const empId = empIns.insertId;

                const [bcoIns] = await conn.query(
                    "INSERT INTO bancos (empresa_id, codigo, descripcion) VALUES (?, '99', 'BANCO SMOKE')",
                    [empId]
                );
                const [tipoIns] = await conn.query(
                    "INSERT INTO tipos_cuenta_bancaria (empresa_id, codigo, descripcion) VALUES (?, '99', 'CORRIENTE')",
                    [empId]
                );
                const [ctaIns] = await conn.query(
                    "INSERT INTO cuentas_bancarias (empresa_id, banco_id, tipo_cuenta_id, numero, nombre, activa) VALUES (?, ?, ?, '999999', 'CTA SMOKE', 1)",
                    [empId, bcoIns.insertId, tipoIns.insertId]
                );

                const [chqIns] = await conn.query(
                    `INSERT INTO cheques
                        (empresa_id, cuenta_bancaria_id, llave, fecha, cheque_anulado, cheque, valor, a_nombre, concepto, num_partida)
                     VALUES (?, ?, ?, '2026-12-01', 0, '888881', 123.45, 'SMOKE BENEFICIARIO', 'SMOKE TEST', ?)`,
                    [empId, ctaIns.insertId, tempLlave, 'PARTIDA-2026-12-0001-EXTENDIDA']
                );
                assert.ok(chqIns.insertId > 0);
                throw rollbackSentinel;
            }),
            /EXPECTED_SMOKE_ROLLBACK/
        );

        const [[residual]] = await db.query(
            'SELECT COUNT(*) AS cnt FROM cheques WHERE llave = ?',
            [tempLlave]
        );
        assert.equal(Number(residual?.cnt || 0), 0, 'El rollback debe dejar 0 filas residuales');
    });
});

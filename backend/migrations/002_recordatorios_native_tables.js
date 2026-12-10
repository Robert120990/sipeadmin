module.exports = {
    version: '002_recordatorios_native_tables',
    name: 'Formalizar tablas nativas de recordatorios de pagos y comprobantes',
    async up(pool) {
        await pool.query(`
            CREATE TABLE IF NOT EXISTS recordatorios_vencimientos_meta (
                vencimiento_id INT PRIMARY KEY,
                recordatorio_id INT NOT NULL,
                tipo_operacion ENUM('CXP', 'CXC', 'GASTO') NOT NULL DEFAULT 'CXP',
                metodo_pago_preferido VARCHAR(50) NULL,
                cuenta_bancaria_id INT NULL,
                cuenta_label VARCHAR(150) NULL,
                tarjeta_ref VARCHAR(100) NULL,
                notas_control TEXT NULL,
                updated_by VARCHAR(100) NULL,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX idx_rvm_recordatorio (recordatorio_id),
                INDEX idx_rvm_operacion (tipo_operacion)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS recordatorios_pagos_abonos (
                id INT AUTO_INCREMENT PRIMARY KEY,
                vencimiento_id INT NOT NULL,
                recordatorio_id INT NOT NULL,
                ubicacion VARCHAR(120) NULL,
                descripcion_ref VARCHAR(150) NULL,
                tipo_operacion ENUM('CXP', 'CXC', 'GASTO') NOT NULL DEFAULT 'CXP',
                metodo_pago VARCHAR(50) NOT NULL DEFAULT 'TRANSFERENCIA',
                cuenta_bancaria_id INT NULL,
                cuenta_label VARCHAR(150) NULL,
                tarjeta_ref VARCHAR(100) NULL,
                beneficiario VARCHAR(150) NULL,
                referencia_doc VARCHAR(120) NULL,
                fecha_pago DATE NOT NULL,
                monto DECIMAL(14,2) NOT NULL DEFAULT 0.00,
                notas TEXT NULL,
                movimiento_bancario_id INT NULL,
                cheque_id INT NULL,
                estado_conciliacion ENUM('PENDIENTE', 'CONCILIADO', 'NO_APLICA') NOT NULL DEFAULT 'PENDIENTE',
                created_by VARCHAR(100) NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX idx_rpa_vencimiento (vencimiento_id),
                INDEX idx_rpa_recordatorio (recordatorio_id),
                INDEX idx_rpa_cuenta_conc (cuenta_bancaria_id, estado_conciliacion, fecha_pago),
                INDEX idx_rpa_operacion (tipo_operacion),
                INDEX idx_rpa_fecha (fecha_pago),
                INDEX idx_rpa_cheque (cheque_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS recordatorios_pagos_comprobantes (
                id INT AUTO_INCREMENT PRIMARY KEY,
                vencimiento_id INT NOT NULL,
                abono_id INT NULL,
                nombre_original VARCHAR(255) NOT NULL,
                archivo_url VARCHAR(500) NOT NULL,
                mime_type VARCHAR(80) NOT NULL DEFAULT 'image/webp',
                tamano_bytes INT NOT NULL DEFAULT 0,
                ancho INT NULL,
                alto INT NULL,
                nota VARCHAR(255) NULL,
                uploaded_by VARCHAR(100) NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                INDEX idx_rpc_vencimiento (vencimiento_id),
                INDEX idx_rpc_abono (abono_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);

        try {
            const [cols] = await pool.query(
                `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'recordatorios_pagos_abonos' AND COLUMN_NAME IN ('beneficiario', 'cheque_id')`
            );
            const existingCols = new Set((cols || []).map((c) => c.COLUMN_NAME));
            if (existingCols.size > 0 || (Array.isArray(cols) && cols.length === 0)) {
                if (!existingCols.has('beneficiario')) {
                    await pool.query(`ALTER TABLE recordatorios_pagos_abonos ADD COLUMN beneficiario VARCHAR(150) NULL AFTER tarjeta_ref`).catch(() => {});
                }
                if (!existingCols.has('cheque_id')) {
                    await pool.query(`ALTER TABLE recordatorios_pagos_abonos ADD COLUMN cheque_id INT NULL AFTER movimiento_bancario_id, ADD INDEX idx_rpa_cheque (cheque_id)`).catch(() => {});
                }
            }
        } catch (_) {
            // Ignorar en entornos mock sin INFORMATION_SCHEMA
        }
    }
};

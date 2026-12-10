module.exports = {
    version: '003_contabilidad_prepartidas',
    name: 'Crear tabla contabilidad_prepartidas',
    async up(pool) {
        await pool.query(`
            CREATE TABLE IF NOT EXISTS contabilidad_prepartidas (
                id INT AUTO_INCREMENT PRIMARY KEY,
                num_partida VARCHAR(50) NOT NULL UNIQUE,
                cuenta_bancaria_id INT NOT NULL,
                fecha_desde DATE NOT NULL,
                fecha_hasta DATE NOT NULL,
                total_debe DECIMAL(14,2) NOT NULL DEFAULT 0,
                total_haber DECIMAL(14,2) NOT NULL DEFAULT 0,
                total_movimientos INT NOT NULL DEFAULT 0,
                estado ENUM('BORRADOR','CONTABILIZADA','ANULADA') NOT NULL DEFAULT 'CONTABILIZADA',
                detalle_json LONGTEXT NULL,
                created_by INT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                INDEX idx_cp_cuenta_fecha (cuenta_bancaria_id, fecha_desde, fecha_hasta)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);
    }
};

const { CONCEPTOS_SUGERIDOS } = require('../utils/conceptosSugeridosDefaults');

const BASE_CONCEPTOS = [
    { codigo: '0566', descripcion: 'ATH DESVIO' },
    { codigo: '0567', descripcion: 'SUPERMERCADO EL PEDREGAL VENTA' },
    { codigo: '0568', descripcion: 'LIQUIDACION VERSATEC CHALCHUAPA' },
    { codigo: '0569', descripcion: 'AFILIADO SAN MARTIN' },
    { codigo: '0570', descripcion: 'LIQUIDACION VERSATEC MIRAFLORES' },
    { codigo: '0571', descripcion: 'LIQUIDACION VERSATEC DESVIO' },
    { codigo: '0572', descripcion: 'LIQUIDACION PROMERICA MIRAFLORES' },
    { codigo: '0573', descripcion: 'LIQUIDACION PROMERICA CHALCHUAPA' },
    { codigo: '0574', descripcion: 'LIQUIDACION PROMERICA DESVIO' },
    { codigo: '0575', descripcion: 'LIQUIDACION PROMERICA SAN MARTIN' },
    { codigo: '0576', descripcion: 'MAQUINAS - VENTA DIA' },
    { codigo: '0577', descripcion: 'PAGO DE PRESTAMO EMPLEADO' },
    { codigo: '0578', descripcion: 'PAGO DE VIGILANCIA' },
    { codigo: '0579', descripcion: 'PARA COMPRAS DE SALDO YVR' },
    { codigo: '0580', descripcion: 'AFILIADO CHALCHUAPA' },
    { codigo: '0581', descripcion: 'AFILIADO MIRAFLORES' },
    { codigo: '0582', descripcion: 'AFILIADO DESVIO' },
    { codigo: '0583', descripcion: 'AFP CRECER' },
    { codigo: '0584', descripcion: 'AFP CONFIA' },
    { codigo: '0585', descripcion: 'PAGO DE IVA' }
];

function normalizeConceptDescription(val) {
    return String(val || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toUpperCase()
        .replace(/\s+/g, ' ')
        .trim();
}

function buildSeedConceptos() {
    const seenNorms = new Set();
    const result = [];

    for (const item of BASE_CONCEPTOS) {
        const desc = String(item.descripcion || '').trim();
        const norm = normalizeConceptDescription(desc);
        if (!norm || seenNorms.has(norm)) continue;
        seenNorms.add(norm);
        result.push({
            codigo: item.codigo,
            descripcion: desc,
            descripcion_norm: norm
        });
    }

    const sugeridos = Array.isArray(CONCEPTOS_SUGERIDOS) ? CONCEPTOS_SUGERIDOS : [];
    let nextCodeNum = 586;
    for (const rawDesc of sugeridos) {
        const desc = String(rawDesc || '').trim();
        const norm = normalizeConceptDescription(desc);
        const codigo = String(nextCodeNum).padStart(4, '0');
        nextCodeNum += 1;
        if (!norm || seenNorms.has(norm)) continue;
        seenNorms.add(norm);
        result.push({
            codigo,
            descripcion: desc,
            descripcion_norm: norm
        });
    }

    return result;
}

const SEED_CONCEPTOS = buildSeedConceptos();

module.exports = {
    version: '001_catalogo_conceptos',
    name: 'Crear tabla catalogo_conceptos y poblar conceptos base y sugeridos',
    BASE_CONCEPTOS,
    SEED_CONCEPTOS,
    normalizeConceptDescription,
    async up(pool) {
        await pool.query(`
            CREATE TABLE IF NOT EXISTS catalogo_conceptos (
                id INT AUTO_INCREMENT PRIMARY KEY,
                codigo VARCHAR(20) NOT NULL UNIQUE,
                descripcion VARCHAR(255) NOT NULL,
                descripcion_norm VARCHAR(255) NOT NULL,
                empresa_id INT NULL,
                banco_codigo VARCHAR(40) NULL,
                tipo_movimiento ENUM('AMBOS','CARGO','ABONO') NOT NULL DEFAULT 'AMBOS',
                tipo_remesa_id INT NULL,
                cod_cta VARCHAR(50) NULL,
                palabras_clave TEXT NULL,
                usos_count INT NOT NULL DEFAULT 0,
                ultimo_uso_at DATETIME NULL,
                activo TINYINT(1) NOT NULL DEFAULT 1,
                created_by INT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX idx_cc_norm (descripcion_norm),
                INDEX idx_cc_activo_usos (activo, usos_count)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);

        for (const item of SEED_CONCEPTOS) {
            await pool.query(
                `INSERT IGNORE INTO catalogo_conceptos (codigo, descripcion, descripcion_norm, tipo_movimiento, activo)
                 SELECT ?, ?, ?, 'AMBOS', 1
                 FROM DUAL
                 WHERE NOT EXISTS (
                     SELECT 1 FROM catalogo_conceptos WHERE descripcion_norm = ?
                 )`,
                [item.codigo, item.descripcion, item.descripcion_norm, item.descripcion_norm]
            );
        }
    }
};

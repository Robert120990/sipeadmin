const mysql = require('mysql2/promise');
const dotenv = require('dotenv');
const { generateAgentToken } = require('./utils/cryptoVault');
const { runMigrations } = require('./migrations/migrationRunner');
const { logger } = require('./utils/logger');

dotenv.config(); // Standard config works better across environments

const getDbConfig = () => {
    if (process.env.DATABASE_URL) {
        try {
            const url = new URL(process.env.DATABASE_URL);
            return {
                host: url.hostname,
                user: url.username,
                password: decodeURIComponent(url.password),
                database: url.pathname.substring(1),
                port: url.port ? parseInt(url.port) : 3306,
                connectTimeout: 10000,
                waitForConnections: true,
                connectionLimit: 10,
                maxIdle: 5,
                idleTimeout: 30000,
                enableKeepAlive: true,
                keepAliveInitialDelay: 10000,
                timezone: 'Z'
            };
        } catch (e) {
            console.error('Error parsing DATABASE_URL:', e);
        }
    }

    if (process.env.NODE_ENV === 'production' && !process.env.DATABASE_URL && !process.env.DB_HOST) {
        throw new Error('FATAL: Database configuration missing. DATABASE_URL or DB_HOST must be provided in production.');
    }

    return {
        host: process.env.DB_HOST || '127.0.0.1',
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASSWORD || '',
        database: process.env.DB_NAME || 'db_sipe_admin',
        port: parseInt(process.env.DB_PORT || '3306'),
        connectTimeout: 10000,
        waitForConnections: true,
        connectionLimit: 10,
        maxIdle: 5,
        idleTimeout: 30000,
        enableKeepAlive: true,
        keepAliveInitialDelay: 10000,
        timezone: 'Z'
    };
};

const dbConfig = getDbConfig();

let pool;
let dbInitialized = false;
let externalPools = {};

const initDB = async () => {
    try {
        // En Vercel no podemos correr 15 scripts de CREATE TABLE por timeout de Serverless (10s)
        if (process.env.VERCEL) {
            console.log('Vercel Environment Detected: Bypassing local init schemas.');
            pool = mysql.createPool(dbConfig);
            dbInitialized = true;
            // Test connection but don't crash if it fails (db might be warming up)
            try {
                const conn = await pool.getConnection();
                conn.release();
                console.log('Vercel: DB connection OK.');
            } catch (e) {
                console.error('Vercel: DB connection FAILED on init:', e.message);
                // Pool still exists, route handlers will get the error naturally
            }
            return pool;
        }

        console.log(`Checking connection to ${dbConfig.host}:${dbConfig.port}...`);
        
        // Create connection without database to check if it exists
        const connection = await mysql.createConnection({
            host: dbConfig.host,
            user: dbConfig.user,
            password: dbConfig.password,
            port: dbConfig.port,
            connectTimeout: 10000
        });

        console.log('Database server reachable. Ensuring database exists...');
        await connection.query(`CREATE DATABASE IF NOT EXISTS \`${dbConfig.database}\`;`);
        await connection.end();

        // Connect with the database
        pool = mysql.createPool(dbConfig);
        dbInitialized = true;
        console.log('Connected to MySQL database!');

        // Create tables
        await pool.query(`
            CREATE TABLE IF NOT EXISTS roles (
                id INT AUTO_INCREMENT PRIMARY KEY,
                name VARCHAR(50) UNIQUE NOT NULL,
                description TEXT
            );
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS users (
                id INT AUTO_INCREMENT PRIMARY KEY,
                username VARCHAR(50) UNIQUE NOT NULL,
                nombre VARCHAR(100),
                email VARCHAR(100),
                password VARCHAR(255) NOT NULL,
                role_id INT,
                status ENUM('active', 'inactive') DEFAULT 'active',
                token_version INT NOT NULL DEFAULT 1,
                ver_cumpleanos_dashboard TINYINT(1) NOT NULL DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (role_id) REFERENCES roles(id)
            );
        `);

        // Migrations for existing DB
        try { await pool.query('ALTER TABLE users ADD COLUMN nombre VARCHAR(100)'); } catch(e) { if(e.code !== 'ER_DUP_FIELDNAME') console.error(e); }
        try { await pool.query('ALTER TABLE users ADD COLUMN email VARCHAR(100)'); } catch(e) { if(e.code !== 'ER_DUP_FIELDNAME') console.error(e); }
        try { await pool.query('ALTER TABLE users ADD COLUMN token_version INT NOT NULL DEFAULT 1'); } catch(e) { if(e.code !== 'ER_DUP_FIELDNAME') console.error(e); }
        try { await pool.query('ALTER TABLE users ADD COLUMN ver_cumpleanos_dashboard TINYINT(1) NOT NULL DEFAULT 0'); } catch(e) { if(e.code !== 'ER_DUP_FIELDNAME') console.error(e); }

        await pool.query(`
            CREATE TABLE IF NOT EXISTS permissions (
                id INT AUTO_INCREMENT PRIMARY KEY,
                name VARCHAR(100) UNIQUE NOT NULL,
                description TEXT
            );
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS role_permissions (
                role_id INT,
                permission_id INT,
                PRIMARY KEY (role_id, permission_id),
                FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
                FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
            );
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS external_configs (
                id INT AUTO_INCREMENT PRIMARY KEY,
                host VARCHAR(255) NOT NULL,
                user VARCHAR(255) NOT NULL,
                password VARCHAR(255) NOT NULL,
                database_name VARCHAR(255) NOT NULL,
                port INT DEFAULT 3306,
                type VARCHAR(50) DEFAULT 'main',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            );
        `);

        try { await pool.query("ALTER TABLE external_configs ADD COLUMN type VARCHAR(50) DEFAULT 'main'"); } catch(e) { /* column may already exist */ }

        await pool.query(`
            CREATE TABLE IF NOT EXISTS email_configs (
                id INT AUTO_INCREMENT PRIMARY KEY,
                host VARCHAR(255) NOT NULL,
                port INT DEFAULT 587,
                secure BOOLEAN DEFAULT FALSE,
                user VARCHAR(255) NOT NULL,
                password VARCHAR(255) NOT NULL,
                from_address VARCHAR(255) NOT NULL,
                office_email VARCHAR(255) NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            );
        `);

        try { await pool.query("ALTER TABLE email_configs ADD COLUMN office_email VARCHAR(255) NULL"); } catch(e) { /* column may already exist */ }

        await pool.query(`
            CREATE TABLE IF NOT EXISTS carriers (
                id INT AUTO_INCREMENT PRIMARY KEY,
                code VARCHAR(50) UNIQUE NOT NULL,
                description TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            );
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS tankers (
                id INT AUTO_INCREMENT PRIMARY KEY,
                code VARCHAR(50) UNIQUE NOT NULL,
                carrier_id INT,
                compartments JSON,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                FOREIGN KEY (carrier_id) REFERENCES carriers(id) ON DELETE SET NULL
            );
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS empresas (
                id INT AUTO_INCREMENT PRIMARY KEY,
                codigo VARCHAR(50) NOT NULL,
                nombre VARCHAR(255) NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                UNIQUE KEY uk_codigo (codigo)
            );
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS bancos (
                id INT AUTO_INCREMENT PRIMARY KEY,
                empresa_id INT NOT NULL,
                codigo VARCHAR(50) NOT NULL,
                descripcion VARCHAR(255),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                FOREIGN KEY (empresa_id) REFERENCES empresas(id),
                UNIQUE KEY uk_empresa_codigo (empresa_id, codigo)
            );
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS tipos_cuenta_bancaria (
                id INT AUTO_INCREMENT PRIMARY KEY,
                empresa_id INT NOT NULL,
                codigo VARCHAR(50) NOT NULL,
                descripcion VARCHAR(255),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                FOREIGN KEY (empresa_id) REFERENCES empresas(id),
                UNIQUE KEY uk_empresa_codigo (empresa_id, codigo)
            );
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS tipos_remesas (
                id INT AUTO_INCREMENT PRIMARY KEY,
                empresa_id INT NOT NULL,
                codigo VARCHAR(50) NOT NULL,
                descripcion VARCHAR(255),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                FOREIGN KEY (empresa_id) REFERENCES empresas(id),
                UNIQUE KEY uk_empresa_codigo (empresa_id, codigo)
            );
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS cuentas_bancarias (
                id INT AUTO_INCREMENT PRIMARY KEY,
                empresa_id INT NOT NULL,
                banco_id INT NOT NULL,
                tipo_cuenta_id INT NOT NULL,
                numero VARCHAR(50) NOT NULL,
                nombre VARCHAR(255),
                cod_cta VARCHAR(50),
                activa BOOLEAN DEFAULT TRUE,
                orden INT DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                FOREIGN KEY (empresa_id) REFERENCES empresas(id),
                FOREIGN KEY (banco_id) REFERENCES bancos(id),
                FOREIGN KEY (tipo_cuenta_id) REFERENCES tipos_cuenta_bancaria(id),
                UNIQUE KEY uk_empresa_numero (empresa_id, numero)
            );
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS movimientos_bancarios (
                id INT AUTO_INCREMENT PRIMARY KEY,
                empresa_id INT NOT NULL,
                cuenta_bancaria_id INT NOT NULL,
                fecha DATE NOT NULL,
                fecha_aplicado DATE,
                documento VARCHAR(100),
                concepto VARCHAR(255),
                monto DECIMAL(14,2) DEFAULT 0,
                cargo DECIMAL(14,2) DEFAULT 0,
                abono DECIMAL(14,2) DEFAULT 0,
                tipo_remesa_id INT,
                num_partida VARCHAR(50),
                cod_cta VARCHAR(50),
                es_contabilizado BOOLEAN DEFAULT FALSE,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                FOREIGN KEY (empresa_id) REFERENCES empresas(id),
                FOREIGN KEY (cuenta_bancaria_id) REFERENCES cuentas_bancarias(id),
                FOREIGN KEY (tipo_remesa_id) REFERENCES tipos_remesas(id),
                INDEX idx_fecha (fecha),
                INDEX idx_empresa_fecha (empresa_id, fecha)
            );
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS cheques (
                id INT AUTO_INCREMENT PRIMARY KEY,
                empresa_id INT NOT NULL,
                cuenta_bancaria_id INT NOT NULL,
                llave VARCHAR(20),
                fecha DATE NOT NULL,
                cheque_anulado BOOLEAN DEFAULT FALSE,
                cheque VARCHAR(20),
                valor DECIMAL(14,2) DEFAULT 0,
                a_nombre VARCHAR(150),
                fecha_aplicado DATE,
                concepto VARCHAR(200),
                es_reservado BOOLEAN DEFAULT FALSE,
                es_contabilizado BOOLEAN DEFAULT FALSE,
                es_pago_contado BOOLEAN DEFAULT FALSE,
                fue_noemitido BOOLEAN DEFAULT FALSE,
                num_partida VARCHAR(50),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                FOREIGN KEY (empresa_id) REFERENCES empresas(id),
                FOREIGN KEY (cuenta_bancaria_id) REFERENCES cuentas_bancarias(id),
                INDEX idx_fecha (fecha),
                INDEX idx_empresa_fecha (empresa_id, fecha)
            );
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS bitacora_logs (
                id INT AUTO_INCREMENT PRIMARY KEY,
                user_id INT,
                username VARCHAR(100),
                accion VARCHAR(50) NOT NULL,
                entidad VARCHAR(100) NOT NULL,
                entidad_id VARCHAR(100),
                detalles TEXT,
                ip_address VARCHAR(45),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                INDEX idx_creado (created_at),
                INDEX idx_entidad (entidad),
                INDEX idx_accion (accion)
            );
        `);

        // Tabla de validaciones de saldo de banco (Conciliación)
        await pool.query(`
            CREATE TABLE IF NOT EXISTS validaciones_saldo_banco (
                id INT AUTO_INCREMENT PRIMARY KEY,
                cuenta_bancaria_id INT NOT NULL,
                fecha_validacion DATETIME NOT NULL,
                monto_banco DECIMAL(14,2) NOT NULL DEFAULT 0,
                saldo_chequera DECIMAL(14,2) DEFAULT 0,
                diferencia DECIMAL(14,2) DEFAULT 0,
                notas TEXT,
                created_by INT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (cuenta_bancaria_id) REFERENCES cuentas_bancarias(id) ON DELETE CASCADE,
                INDEX idx_cta_fecha (cuenta_bancaria_id, fecha_validacion)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);

        // Tablas del módulo de Finanzas
        await pool.query(`
            CREATE TABLE IF NOT EXISTS prestamos (
                id INT AUTO_INCREMENT PRIMARY KEY,
                empresa_id INT NOT NULL,
                banco_id INT NULL,
                cuenta_bancaria_id INT NULL,
                numero_prestamo VARCHAR(50) NOT NULL UNIQUE,
                descripcion VARCHAR(255) NOT NULL,
                monto_original DECIMAL(14,2) NOT NULL,
                tasa_interes_anual DECIMAL(6,3) NOT NULL,
                plazo_meses INT NOT NULL,
                frecuencia_pago VARCHAR(20) DEFAULT 'mensual',
                fecha_inicio DATE NOT NULL,
                fecha_primer_pago DATE NOT NULL,
                cuota_calculada DECIMAL(14,2) NOT NULL,
                seguro_tipo VARCHAR(30) DEFAULT 'ninguno',
                seguro_valor DECIMAL(10,4) DEFAULT 0,
                seguro_cuota DECIMAL(10,2) DEFAULT 0,
                ahorro_tipo VARCHAR(30) DEFAULT 'ninguno',
                ahorro_valor DECIMAL(10,4) DEFAULT 0,
                ahorro_cuota DECIMAL(10,2) DEFAULT 0,
                cuota_total DECIMAL(14,2) DEFAULT 0,
                comision_tipo VARCHAR(30) DEFAULT 'none',
                comision_valor DECIMAL(10,4) DEFAULT 0,
                comision_monto DECIMAL(14,2) DEFAULT 0,
                monto_neto_desembolsado DECIMAL(14,2) DEFAULT 0,
                dias_gracia INT DEFAULT 0,
                estado VARCHAR(20) DEFAULT 'activo',
                notas TEXT,
                created_by INT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX idx_empresa_estado (empresa_id, estado)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);

        try { await pool.query("ALTER TABLE prestamos ADD COLUMN comision_tipo VARCHAR(30) DEFAULT 'none'"); } catch(e) { /* existe */ }
        try { await pool.query("ALTER TABLE prestamos ADD COLUMN comision_valor DECIMAL(10,4) DEFAULT 0"); } catch(e) { /* existe */ }
        try { await pool.query("ALTER TABLE prestamos ADD COLUMN comision_monto DECIMAL(14,2) DEFAULT 0"); } catch(e) { /* existe */ }
        try { await pool.query("ALTER TABLE prestamos ADD COLUMN monto_neto_desembolsado DECIMAL(14,2) DEFAULT 0"); } catch(e) { /* existe */ }

        await pool.query(`
            CREATE TABLE IF NOT EXISTS prestamos_pagos (
                id INT AUTO_INCREMENT PRIMARY KEY,
                prestamo_id INT NOT NULL,
                numero_cuota INT NULL,
                fecha_pago DATE NOT NULL,
                tipo_pago VARCHAR(30) DEFAULT 'cuota_normal',
                monto_total DECIMAL(14,2) NOT NULL,
                monto_capital DECIMAL(14,2) NOT NULL,
                monto_interes DECIMAL(14,2) DEFAULT 0,
                monto_seguro DECIMAL(10,2) DEFAULT 0,
                monto_ahorro DECIMAL(10,2) DEFAULT 0,
                monto_otros DECIMAL(10,2) DEFAULT 0,
                saldo_restante DECIMAL(14,2) NOT NULL,
                numero_comprobante VARCHAR(50) NULL,
                cuenta_origen_id INT NULL,
                notas TEXT,
                created_by INT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (prestamo_id) REFERENCES prestamos(id) ON DELETE CASCADE,
                INDEX idx_prestamo_fecha (prestamo_id, fecha_pago)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS finanzas_proyectos_inversion (
                id INT AUTO_INCREMENT PRIMARY KEY,
                empresa_id INT NULL,
                nombre_proyecto VARCHAR(180) NOT NULL,
                descripcion TEXT,
                categoria VARCHAR(80) DEFAULT 'expansion',
                inversion_inicial DECIMAL(14,2) NOT NULL,
                tasa_descuento DECIMAL(6,3) DEFAULT 10.0,
                plazo_anios INT NOT NULL DEFAULT 5,
                valor_residual DECIMAL(14,2) DEFAULT 0,
                roi_estimado DECIMAL(10,3) DEFAULT 0,
                vpn_estimado DECIMAL(14,2) DEFAULT 0,
                tir_estimada DECIMAL(10,3) DEFAULT 0,
                payback_meses DECIMAL(8,2) DEFAULT 0,
                payback_descontado_meses DECIMAL(8,2) DEFAULT 0,
                relacion_bc DECIMAL(10,4) DEFAULT 0,
                flujos_json JSON,
                estado VARCHAR(30) DEFAULT 'en_evaluacion',
                created_by INT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX idx_empresa_inversion (empresa_id, estado)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS finanzas_planes_mantenimiento (
                id INT AUTO_INCREMENT PRIMARY KEY,
                empresa_id INT NULL,
                nombre_activo VARCHAR(180) NOT NULL,
                tipo_activo VARCHAR(80) DEFAULT 'equipo',
                costo_estimado DECIMAL(14,2) NOT NULL,
                tipo_gasto VARCHAR(40) DEFAULT 'OPEX',
                frecuencia VARCHAR(30) DEFAULT 'anual',
                fecha_programada DATE NOT NULL,
                fecha_ejecutada DATE NULL,
                responsable VARCHAR(120),
                proveedor VARCHAR(120),
                criticidad VARCHAR(20) DEFAULT 'media',
                estado VARCHAR(30) DEFAULT 'programado',
                notas TEXT,
                created_by INT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX idx_empresa_mantenimiento (empresa_id, estado, fecha_programada)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);

        // Seed initial data
        const [roles] = await pool.query('SELECT * FROM roles WHERE name = "Administrator"');
        if (roles.length === 0) {
            const [roleResult] = await pool.query('INSERT INTO roles (name, description) VALUES ("Administrator", "Full system access")');
            const adminRoleId = roleResult.insertId;

            const bcrypt = require('bcryptjs');
            const hashedPassword = await bcrypt.hash('admin123', 10);
            await pool.query('INSERT INTO users (username, nombre, password, role_id) VALUES ("admin", "Administrador", ?, ?)', [hashedPassword, adminRoleId]);

            // Add basic permissions
            const permissionsList = [
                ['manage_users', 'Can create, edit, and delete users'],
                ['manage_roles', 'Can manage roles and permissions'],
                ['view_dashboard', 'Can view the main dashboard'],
                ['view_bitacora', 'Can view audit logs'],
                ['manage_telegram', 'Gestionar configuración y accesos de Telegram Bot'],
                ['/dashboard/seguridad/telegram', 'Acceso a Gestión de Usuarios y Bot de Telegram'],
                ['/dashboard/consultas/ia-asistente', 'Acceso al Asistente IA y Copiloto Gerencial'],
                ['/dashboard/operaciones/energia-solar', 'Acceso al Tablero de Energía Solar, Baterías y Andelsa'],
                ['/dashboard/seguridad/tickets', 'Acceso a Centro de Soporte y Tickets'],
                ['view_support_tickets', 'Consultar tickets de soporte técnico'],
                ['manage_support_tickets', 'Gestionar, responder y resolver tickets de soporte'],
                ['/dashboard/finanzas/crecimiento', 'Acceso a Crecimiento Empresarial, Base de Conocimiento IA y Consola AGY'],
                ['manage_finanzas_crecimiento', 'Gestionar base de conocimientos empresariales y ejecutar planes AGY en servidor'],
                ['/dashboard/configuracion/agentes-ia', 'Centro de Control de Agentes IA, OpenClaw, n8n y Graphify'],
                ['/dashboard/operaciones/consulta-pedidos', 'Consulta de Pedidos (Confirmación y Recepción RRS)'],
                ['edit_consulta_pedidos', 'Editar pedidos de combustible ingresados en Consulta de Pedidos'],
                ['/dashboard/bancos/busqueda-movimientos', 'Búsqueda General de Movimientos Bancarios en Todas las Cuentas'],
                ['manage_chequeras', 'Gestionar chequeras y talonarios por cuenta bancaria'],
                ['manage_conciliacion_reglas', 'Gestionar reglas de autoclasificación de conciliación'],
                ['manage_cheques_contado', 'Gestionar emisión y sincronización de cheques al contado'],
                ['manage_check_designer', 'Diseñar formatos y calibración de impresión de cheques'],
                ['/dashboard/bancos/transferencias', 'Transferencias Internas entre Cuentas'],
                ['manage_catalogos', 'Gestionar catálogos de transportistas y cisternas'],
                ['manage_precios_competencia', 'Gestionar precios de competencia y sincronización DGEHM'],
                ['manage_finanzas_asesor', 'Gestionar consultas en Asesor Financiero IA'],
                ['manage_backup_db', 'Consultar estado y verificación de respaldos OneDrive'],
                ['view_ventas', 'Consultar reportes de ventas operativas'],
                ['/dashboard/consultas/estado-cxc', 'Estado de Cuentas por Cobrar (Nova SIPE)'],
                ['/dashboard/consultas/estado-anticipos', 'Estado de Saldos Anticipados (Nova SIPE)'],
                ['/dashboard', 'Panel principal operativo'],
                ['/dashboard/tutoriales', 'Centro de Tutoriales y Guías Paso a Paso'],
                ['/dashboard/carriers', 'Catálogo de Transportistas'],
                ['/dashboard/tankers', 'Catálogo de Pipas'],
                ['/dashboard/consultas/estaciones/ventas', 'Resumen de Ventas de Estaciones'],
                ['/dashboard/consultas/estaciones/lubricantes', 'Venta de Lubricantes'],
                ['/dashboard/consultas/estaciones/resumen-cierre', 'Resumen de Cierre de Pista'],
                ['/dashboard/consultas/estaciones/diferencias-combustible', 'Diferencias de Combustible'],
                ['/dashboard/consultas/estaciones/precios', 'Precios de Estación'],
                ['/dashboard/consultas/estaciones/precios-competencia', 'Precios de la Competencia (DGEHM)'],
                ['/dashboard/consultas/otras/cumpleanos', 'Consulta de Cumpleañeros'],
                ['/dashboard/consultas/otras/backup-db-check', 'Verificación de Backups de BD'],
                ['/dashboard/consultas/saldos-bancos', 'Consulta de Saldos Bancarios'],
                ['/dashboard/consultas/saldos-chequera', 'Consulta de Saldos de Chequera'],
                ['/dashboard/operaciones/pedidos', 'Pedidos de Combustible'],
                ['/dashboard/operaciones/pedidos-programados', 'Pedidos Programados'],
                ['/dashboard/operaciones/recordatorios', 'Control de Pagos y Recordatorios'],
                ['/dashboard/operaciones/tareas', 'Gestión de Tareas'],
                ['/dashboard/bancos/cuentas', 'Cuentas Bancarias'],
                ['/dashboard/bancos/movimientos', 'Movimientos Bancarios'],
                ['/dashboard/bancos/busqueda-movimientos', 'Búsqueda General de Movimientos Bancarios en Todas las Cuentas'],
                ['/dashboard/bancos/conciliacion', 'Conciliación Bancaria'],
                ['/dashboard/bancos/cheques', 'Gestión de Cheques'],
                ['/dashboard/bancos/cheques-contado', 'Cheques al Contado'],
                ['/dashboard/bancos/check-designer', 'Diseñador de Cheques'],
                ['/dashboard/bancos/impresion-cheques', 'Impresión de Cheques'],
                ['/dashboard/bancos/conceptos', 'Catálogo de Conceptos Bancarios'],
                ['/dashboard/bancos/cierre-contable', 'Cierre Contable y Prepartidas'],
                ['/dashboard/bancos/reportes/saldos-bancos', 'Reporte de Saldos Consolidados en Bancos'],
                ['/dashboard/bancos/reportes/saldos-chequera', 'Reporte de Saldos en Chequeras'],
                ['/dashboard/bancos/reportes/impresion-cheques', 'Reporte e Impresión de Cheques por Rango'],
                ['/dashboard/bancos/reportes/cheques-fecha', 'Reporte de Cheques por Rango de Fecha'],
                ['/dashboard/bancos/reportes/movimientos-fecha', 'Reporte de Movimientos Bancarios por Rango de Fecha'],
                ['/dashboard/estrategia/torre-control', 'Torre de Control Ejecutiva y Flash Diario'],
                ['/dashboard/estrategia/combustible', 'Inteligencia de Combustible y Compras DGEHM'],
                ['/dashboard/estrategia/flujo-caja', 'Flujo de Caja Predictivo'],
                ['/dashboard/estrategia/mermas', 'Auditoría de Mermas y Descalibración de Pista'],
                ['/dashboard/estrategia/rentabilidad', 'Rentabilidad Operativa por Estación'],
                ['/dashboard/estrategia/creditos', 'Control de Riesgo de Crédito y Flotas'],
                ['/dashboard/finanzas/resumen', 'Resumen Financiero y Vencimientos'],
                ['/dashboard/finanzas/prestamos', 'Préstamos y Créditos'],
                ['/dashboard/finanzas/calculadora', 'Calculadora de Amortización'],
                ['/dashboard/finanzas/inversiones', 'Evaluador de Inversiones y ROI'],
                ['/dashboard/finanzas/planes-mantenimiento', 'Planes de Mantenimiento'],
                ['/dashboard/finanzas/asesor', 'Asesor Financiero y Proyecciones IA'],
                ['/dashboard/rrhh/planillas', 'Acceso al módulo de Planillas RRHH'],
                ['/dashboard/users', 'Gestión de Usuarios'],
                ['/dashboard/permissions', 'Gestión de Roles y Permisos'],
                ['/dashboard/bitacora', 'Bitácora de Auditoría'],
                ['/dashboard/seguridad/bitacora', 'Bitácora de Auditoría (Seguridad)'],
                ['/dashboard/seguridad/cambios', 'Consulta de Cambios en GitHub'],
                ['/dashboard/seguridad/nas', 'Panel de Control NAS y Respaldos'],
                ['manage_bancos', 'Gestionar bancos y catálogos bancarios'],
                ['view_bancos', 'Consultar bancos y movimientos bancarios'],
                ['manage_cuentas', 'Gestionar cuentas bancarias'],
                ['manage_movimientos', 'Gestionar movimientos bancarios'],
                ['manage_movimientos_bancarios', 'Gestionar movimientos bancarios y cierre contable'],
                ['manage_cheques', 'Gestionar cheques bancarios'],
                ['manage_conciliacion', 'Gestionar conciliación y cierre contable'],
                ['view_conciliacion_bancaria', 'Consultar conciliaciones bancarias'],
                ['manage_conciliacion_bancaria', 'Conciliar y desconciliar movimientos bancarios'],
                ['manage_pedidos', 'Gestionar pedidos de combustible y sincronización'],
                ['edit_consulta_pedidos', 'Editar pedidos de combustible ingresados en Consulta de Pedidos'],
                ['manage_recordatorios', 'Gestionar recordatorios y control de pagos'],
                ['manage_tasks', 'Gestionar tareas y asignaciones'],
                ['manage_finanzas_prestamos', 'Gestionar préstamos financieros'],
                ['manage_finanzas_pagos', 'Registrar y eliminar pagos de préstamos financieros'],
                ['manage_finanzas_inversiones', 'Gestionar proyectos de inversión y presupuestos'],
                ['manage_finanzas_mantenimiento', 'Programar y gestionar mantenimientos'],
                ['manage_nas_backups', 'Configurar servidores NAS y respaldos'],
                ['view_direccion_estrategica', 'Acceso transversal a Dirección Estratégica'],
                ['view_rrhh_planillas', 'Consultar y exportar planillas de RRHH'],
                ['pay_rrhh_planillas', 'Autorizar y registrar pagos de planillas de RRHH'],
                ['/dashboard/correo', 'Acceso a Mi Correo Corporativo (IMAP/SMTP)'],
                ['view_email', 'Consultar bandeja y correos propios'],
                ['create_email', 'Redactar y enviar correos propios'],
                ['edit_email', 'Configurar cuenta propia y actualizar banderas de correo'],
                ['delete_email', 'Eliminar correos propios'],
                ['manage_email_global', 'Administrar políticas globales de correo corporativo'],
                ['view_github_changes', 'Ver cambios y commits de GitHub']
            ];

            for (const [name, desc] of permissionsList) {
                const [pResult] = await pool.query('INSERT IGNORE INTO permissions (name, description) VALUES (?, ?)', [name, desc]);
                const permId = pResult.insertId || (await pool.query('SELECT id FROM permissions WHERE name = ?', [name]))[0][0].id;
                await pool.query('INSERT IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)', [adminRoleId, permId]);
            }

            console.log('Initial setup completed with "admin" user!');
        }

        await pool.query(`
            CREATE TABLE IF NOT EXISTS tasks (
                id INT AUTO_INCREMENT PRIMARY KEY,
                titulo VARCHAR(200) NOT NULL,
                descripcion TEXT NULL,
                tipo_plazo ENUM('dia_especifico', 'rango') DEFAULT 'dia_especifico',
                fecha_inicio DATE NULL,
                fecha_vencimiento DATE NOT NULL,
                hora_limite TIME NULL,
                prioridad ENUM('baja', 'media', 'alta', 'urgente') DEFAULT 'media',
                estado ENUM('pendiente', 'en_proceso', 'en_revision', 'completada', 'cancelada') DEFAULT 'pendiente',
                orden INT DEFAULT 0,
                categoria VARCHAR(50) DEFAULT 'General',
                assigned_to INT NOT NULL,
                created_by INT NOT NULL,
                checklist JSON NULL,
                completada_en DATETIME NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                FOREIGN KEY (assigned_to) REFERENCES users(id) ON DELETE RESTRICT,
                FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT,
                INDEX idx_tasks_assigned (assigned_to, estado),
                INDEX idx_tasks_vencimiento (fecha_vencimiento)
            );
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS task_comments (
                id INT AUTO_INCREMENT PRIMARY KEY,
                task_id INT NOT NULL,
                user_id INT NOT NULL,
                comentario TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
                INDEX idx_comments_task (task_id)
            );
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS task_attachments (
                id INT AUTO_INCREMENT PRIMARY KEY,
                task_id INT NOT NULL,
                comment_id INT NULL,
                nombre_original VARCHAR(255) NOT NULL,
                archivo_url VARCHAR(500) NOT NULL,
                mime_type VARCHAR(80) NOT NULL DEFAULT 'image/webp',
                tamano_bytes INT NOT NULL DEFAULT 0,
                ancho INT NULL,
                alto INT NULL,
                nota VARCHAR(255) NULL,
                es_evidencia_cumplimiento TINYINT(1) NOT NULL DEFAULT 0,
                uploaded_by INT NULL,
                uploaded_by_name VARCHAR(120) NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
                FOREIGN KEY (comment_id) REFERENCES task_comments(id) ON DELETE SET NULL,
                FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL,
                INDEX idx_task_att_task (task_id),
                INDEX idx_task_att_comment (comment_id),
                INDEX idx_task_att_url (archivo_url(191))
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS notifications (
                id INT AUTO_INCREMENT PRIMARY KEY,
                user_id INT NOT NULL,
                type VARCHAR(50) NOT NULL,
                title VARCHAR(255) NOT NULL,
                message TEXT NOT NULL,
                data JSON NULL,
                is_read TINYINT(1) DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
                INDEX idx_user_read (user_id, is_read, created_at)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);

        // Competitor prices and station monitoring tables (migrated to local db_sipe_admin)
        await pool.query(`
            CREATE TABLE IF NOT EXISTS web_consolidado (
                id_empresa char(3) DEFAULT NULL,
                titulo varchar(50) DEFAULT NULL,
                grupo varchar(20) DEFAULT NULL,
                orden int DEFAULT NULL,
                letra char(1) NOT NULL DEFAULT '',
                cod_destino char(2) NOT NULL DEFAULT '',
                zona varchar(3) NOT NULL DEFAULT '',
                descarga_c char(1) NOT NULL DEFAULT 'N'
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS web_estaciones_competencia (
                ID int NOT NULL AUTO_INCREMENT,
                id_estacion varchar(3) DEFAULT NULL,
                competencia varchar(50) DEFAULT NULL,
                es_propia tinyint(1) NOT NULL DEFAULT 0,
                PRIMARY KEY (ID)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS web_precios_competencia (
                estacion varchar(100) DEFAULT NULL,
                modificacion varchar(50) DEFAULT NULL,
                super_c double(15,2) NOT NULL DEFAULT 0.00,
                regular_c double(15,2) NOT NULL DEFAULT 0.00,
                ion_c double(15,2) NOT NULL DEFAULT 0.00,
                diesel_c double(15,2) NOT NULL DEFAULT 0.00,
                super_a double(15,2) NOT NULL DEFAULT 0.00,
                regular_a double(15,2) NOT NULL DEFAULT 0.00,
                ion_a double(15,2) NOT NULL DEFAULT 0.00,
                diesel_a double(15,2) NOT NULL DEFAULT 0.00
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS web_precios_competencia_historial (
                id int NOT NULL AUTO_INCREMENT,
                estacion varchar(150) NOT NULL,
                modificacion varchar(50) DEFAULT NULL,
                fecha_registro date NOT NULL,
                super_c double(15,2) DEFAULT 0.00,
                regular_c double(15,2) DEFAULT 0.00,
                ion_c double(15,2) DEFAULT 0.00,
                diesel_c double(15,2) DEFAULT 0.00,
                super_a double(15,2) DEFAULT 0.00,
                regular_a double(15,2) DEFAULT 0.00,
                ion_a double(15,2) DEFAULT 0.00,
                diesel_a double(15,2) DEFAULT 0.00,
                created_at timestamp NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                UNIQUE KEY uk_estacion_fecha (estacion, fecha_registro),
                KEY idx_estacion_fecha (estacion, fecha_registro),
                KEY idx_fecha (fecha_registro)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        `);

        // Migration for seguro and ahorro columns
        try {
            const [cols] = await pool.query("SHOW COLUMNS FROM prestamos LIKE 'seguro_tipo'");
            if (cols.length === 0) {
                await pool.query(`
                    ALTER TABLE prestamos
                    ADD COLUMN seguro_tipo VARCHAR(30) DEFAULT 'ninguno',
                    ADD COLUMN seguro_valor DECIMAL(10,4) DEFAULT 0,
                    ADD COLUMN seguro_cuota DECIMAL(10,2) DEFAULT 0,
                    ADD COLUMN ahorro_tipo VARCHAR(30) DEFAULT 'ninguno',
                    ADD COLUMN ahorro_valor DECIMAL(10,4) DEFAULT 0,
                    ADD COLUMN ahorro_cuota DECIMAL(10,2) DEFAULT 0,
                    ADD COLUMN cuota_total DECIMAL(14,2) DEFAULT 0
                `);
            }
            const [pCols] = await pool.query("SHOW COLUMNS FROM prestamos_pagos LIKE 'monto_seguro'");
            if (pCols.length === 0) {
                await pool.query(`
                    ALTER TABLE prestamos_pagos
                    ADD COLUMN monto_seguro DECIMAL(14,2) DEFAULT 0.00 AFTER monto_interes,
                    ADD COLUMN monto_ahorro DECIMAL(14,2) DEFAULT 0.00 AFTER monto_seguro
                `);
            }
        } catch (e) {
            console.error('Migration prestamos seguros/ahorros:', e.message);
        }

        // Ensure bank reconciliation permissions exist for Administrator role
        try {
            const [adminRole] = await pool.query('SELECT id FROM roles WHERE name = "Administrator"');
            if (adminRole.length > 0) {
                const adminRoleId = adminRole[0].id;
                const newPerms = [
                    ['view_bitacora', 'Can view audit logs'],
                    ['/dashboard/bancos/conciliacion', 'Acceso a Conciliación Bancaria'],
                    ['view_conciliacion_bancaria', 'Permite consultar conciliaciones bancarias'],
                    ['manage_conciliacion_bancaria', 'Permite conciliar y desconciliar movimientos'],
                    ['edit_monto_conciliacion', 'Permite modificar montos en conciliación'],
                    ['/dashboard/finanzas/prestamos', 'Acceso a Préstamos y Créditos'],
                    ['/dashboard/finanzas/calculadora', 'Acceso a Calculadora de Amortización'],
                    ['/dashboard/finanzas/inversiones', 'Acceso a Evaluador de Inversiones y ROI'],
                    ['/dashboard/finanzas/planes-mantenimiento', 'Acceso a Planes de Mantenimiento'],
                    ['/dashboard/finanzas/asesor', 'Acceso a Asesor Financiero y Proyecciones IA'],
                    ['/dashboard/finanzas/resumen', 'Acceso a Resumen Financiero y Vencimientos'],
                    ['manage_finanzas_prestamos', 'Permite crear, editar y eliminar préstamos'],
                    ['manage_finanzas_pagos', 'Permite registrar y anular pagos de préstamos'],
                    ['manage_finanzas_inversiones', 'Permite gestionar proyectos de inversión y presupuestos'],
                    ['manage_finanzas_mantenimiento', 'Permite programar y gestionar mantenimientos'],
                    ['/dashboard/operaciones/tareas', 'Acceso a Asignación y Gestión de Tareas'],
                    ['manage_tasks', 'Permite crear, asignar y eliminar tareas'],
                    ['/dashboard/operaciones/pedidos', 'Acceso a Pedidos de Combustible'],
                    ['manage_pedidos', 'Permite gestionar pedidos de combustible y sincronización'],
                    ['/dashboard/operaciones/recordatorios', 'Acceso a Control de Recordatorios y Pagos'],
                    ['manage_recordatorios', 'Permite crear, editar, pagar y anular recordatorios'],
                    ['/dashboard/bancos/transferencias', 'Transferencias Internas entre Cuentas']
                ];
                for (const [pName, pDesc] of newPerms) {
                    await pool.query('INSERT IGNORE INTO permissions (name, description) VALUES (?, ?)', [pName, pDesc]);
                    const [[perm]] = await pool.query('SELECT id FROM permissions WHERE name = ?', [pName]);
                    if (perm) {
                        await pool.query('INSERT IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)', [adminRoleId, perm.id]);
                    }
                }
            }
        } catch (e) {
            console.error('Migration permissions conciliacion/finanzas:', e.message);
        }

        // Ensure tipos_remesas has TR (TRANSFERENCIA) for all companies
        try {
            const [empresas] = await pool.query('SELECT id FROM empresas');
            for (const emp of empresas) {
                await pool.query('INSERT IGNORE INTO tipos_remesas (empresa_id, codigo, descripcion) VALUES (?, "TR", "TRANSFERENCIA")', [emp.id]);
                await pool.query('INSERT IGNORE INTO tipos_remesas (empresa_id, codigo, descripcion) VALUES (?, "RM", "REMESA DIARIA")', [emp.id]);
                await pool.query('INSERT IGNORE INTO tipos_remesas (empresa_id, codigo, descripcion) VALUES (?, "NC", "NOTA DE CARGO")', [emp.id]);
                await pool.query('INSERT IGNORE INTO tipos_remesas (empresa_id, codigo, descripcion) VALUES (?, "NA", "NOTA DE ABONO")', [emp.id]);
                await pool.query('INSERT IGNORE INTO tipos_remesas (empresa_id, codigo, descripcion) VALUES (?, "CH", "CHEQUE")', [emp.id]);
            }
        } catch (e) {
            console.error('Migration tipos_remesas:', e.message);
        }

        try {
            await pool.query("UPDATE IGNORE permissions SET name = '/dashboard/bancos/reportes/saldos-bancos' WHERE name = '/dashboard/consultas/saldos-bancos'");
            await pool.query("UPDATE IGNORE permissions SET name = '/dashboard/bancos/reportes/saldos-chequera' WHERE name = '/dashboard/consultas/saldos-chequera'");
            await pool.query("INSERT IGNORE INTO permissions (name, description) VALUES ('/dashboard/bancos/reportes/saldos-bancos', 'Reporte de saldos consolidados en bancos')");
            await pool.query("INSERT IGNORE INTO permissions (name, description) VALUES ('/dashboard/bancos/reportes/saldos-chequera', 'Reporte de saldos en chequeras')");
            await pool.query("INSERT IGNORE INTO permissions (name, description) VALUES ('/dashboard/bancos/reportes/impresion-cheques', 'Reporte e impresión de cheques por rango')");
            await pool.query("INSERT IGNORE INTO permissions (name, description) VALUES ('/dashboard/bancos/reportes/cheques-fecha', 'Reporte de cheques por rango de fecha')");
            await pool.query("INSERT IGNORE INTO permissions (name, description) VALUES ('/dashboard/bancos/reportes/movimientos-fecha', 'Reporte de movimientos bancarios por rango de fecha')");

            // Permisos de Dirección Estratégica
            const estrategiaPerms = [
                ['view_direccion_estrategica', 'Acceso al módulo de Dirección Estratégica'],
                ['/dashboard/estrategia', 'Acceso directo a Dirección Estratégica'],
                ['/dashboard/estrategia/torre-control', 'Torre de Control Ejecutiva y Flash Diario'],
                ['/dashboard/estrategia/combustible', 'Inteligencia de Combustible y Compras DGEHM'],
                ['/dashboard/estrategia/flujo-caja', 'Flujo de Caja Predictivo a 30/60 días'],
                ['/dashboard/estrategia/mermas', 'Auditoría de Mermas y Descalibración de Pista'],
                ['/dashboard/estrategia/rentabilidad', 'P&L y Rentabilidad Operativa por Estación'],
                ['/dashboard/estrategia/creditos', 'Control de Riesgo de Crédito y Flotas']
            ];
            for (const [permName, permDesc] of estrategiaPerms) {
                await pool.query("INSERT IGNORE INTO permissions (name, description) VALUES (?, ?)", [permName, permDesc]);
            }

            // Permisos de Consulta de Cambios (GitHub)
            await pool.query("INSERT IGNORE INTO permissions (name, description) VALUES ('/dashboard/seguridad/cambios', 'Consulta de cambios y versiones subidos a GitHub')");
            await pool.query("INSERT IGNORE INTO permissions (name, description) VALUES ('view_github_changes', 'Ver cambios y commits de GitHub')");

            // Permisos de RRHH (Planillas)
            await pool.query("INSERT IGNORE INTO permissions (name, description) VALUES ('/dashboard/rrhh/planillas', 'Acceso al módulo de Planillas RRHH')");
            await pool.query("INSERT IGNORE INTO permissions (name, description) VALUES ('view_rrhh_planillas', 'Consultar y exportar planillas de RRHH')");
            await pool.query("INSERT IGNORE INTO permissions (name, description) VALUES ('pay_rrhh_planillas', 'Permite pagar planillas y registrar formas de pago')");

            // Tabla de pagos y formas de pago de planillas (afecta bancos y genera movimientos_bancarios)
            await pool.query(`
                CREATE TABLE IF NOT EXISTS rh_planilla_pagos (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    company_id INT NOT NULL,
                    empresa_id INT NULL,
                    periodo_anio INT NOT NULL,
                    periodo_mes INT NOT NULL,
                    quincena ENUM('primera', 'segunda') NOT NULL,
                    cuenta_bancaria_id INT NOT NULL,
                    movimiento_bancario_id INT NULL,
                    monto DECIMAL(14,2) NOT NULL,
                    forma_pago VARCHAR(50) DEFAULT 'Transferencia',
                    tipo_remesa_id INT NULL,
                    documento VARCHAR(100) NULL,
                    concepto VARCHAR(255) NULL,
                    fecha_pago DATE NOT NULL,
                    created_by INT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (cuenta_bancaria_id) REFERENCES cuentas_bancarias(id) ON DELETE CASCADE,
                    FOREIGN KEY (movimiento_bancario_id) REFERENCES movimientos_bancarios(id) ON DELETE SET NULL,
                    INDEX idx_rh_pago_periodo (company_id, periodo_anio, periodo_mes, quincena),
                    INDEX idx_rh_pago_cuenta (cuenta_bancaria_id)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            `);

            const [[adminRole]] = await pool.query("SELECT id FROM roles WHERE name IN ('admin', 'Administrator') LIMIT 1");
            if (adminRole) {
                const [allTargetPerms] = await pool.query("SELECT id FROM permissions WHERE name LIKE '/dashboard/estrategia/%' OR name LIKE '/dashboard/bancos/reportes/%' OR name = 'view_direccion_estrategica' OR name = '/dashboard/seguridad/cambios' OR name = 'view_github_changes' OR name = '/dashboard/rrhh/planillas' OR name = 'view_rrhh_planillas' OR name = 'pay_rrhh_planillas'");
                for (const p of allTargetPerms) {
                    await pool.query("INSERT IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)", [adminRole.id, p.id]);
                }
            }
        } catch (e) {
            console.error('Migration bancos & estrategia & seguridad & rrhh permissions:', e.message);
        }

        // ==============================================================
        // MIGRATION: Permisos de Seguridad (Gestión de Usuarios y Roles)
        // ==============================================================
        try {
            const securityPerms = [
                ['manage_users', 'Can create, edit, and delete users'],
                ['/dashboard/users', 'Acceso a Gestión de Usuarios'],
                ['manage_roles', 'Can manage roles and permissions'],
                ['/dashboard/permissions', 'Acceso a Gestión de Permisos y Roles']
            ];
            for (const [name, desc] of securityPerms) {
                await pool.query('INSERT IGNORE INTO permissions (name, description) VALUES (?, ?)', [name, desc]);
            }

            const [adminRoles] = await pool.query("SELECT id FROM roles WHERE name IN ('admin', 'Administrator', 'Administrador', 'Super Admin', 'Superadmin', 'Super Administrador') OR id = 1");
            const [allSecPerms] = await pool.query("SELECT id FROM permissions WHERE name IN ('manage_users', '/dashboard/users', 'manage_roles', '/dashboard/permissions')");
            for (const r of adminRoles) {
                for (const p of allSecPerms) {
                    await pool.query('INSERT IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)', [r.id, p.id]);
                }
            }
        } catch (e) {
            console.error('Migration user/roles security permissions:', e.message);
        }

        // ==============================================================
        // MIGRATION: Telegram Bot & Usuarios Autorizados
        // ==============================================================
        try {
            await pool.query(`
                CREATE TABLE IF NOT EXISTS telegram_config (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    bot_token VARCHAR(255) NOT NULL DEFAULT '',
                    gemini_api_key VARCHAR(255) NULL,
                    openclaw_url VARCHAR(255) NULL,
                    bot_username VARCHAR(100) NULL,
                    bot_first_name VARCHAR(100) NULL,
                    is_active TINYINT(1) DEFAULT 1,
                    last_poll_at DATETIME NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            `);

            await pool.query(`
                INSERT IGNORE INTO telegram_config (id, bot_token, bot_username, bot_first_name, is_active)
                VALUES (1, ?, 'SIPE_IA_BOT', 'SIPE_BOT', 1);
            `, [process.env.TELEGRAM_BOT_TOKEN || '']);

            await pool.query(`
                CREATE TABLE IF NOT EXISTS telegram_usuarios (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    telegram_user_id VARCHAR(50) NOT NULL UNIQUE,
                    telegram_username VARCHAR(100) NULL,
                    first_name VARCHAR(100) NULL,
                    last_name VARCHAR(100) NULL,
                    user_id INT NULL,
                    activo TINYINT(1) DEFAULT 0,
                    permiso_ventas TINYINT(1) DEFAULT 1,
                    permiso_saldos_banco TINYINT(1) DEFAULT 1,
                    permiso_saldos_chequera TINYINT(1) DEFAULT 1,
                    permiso_alertas TINYINT(1) DEFAULT 1,
                    notas VARCHAR(255) NULL,
                    last_interaction DATETIME NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    INDEX idx_tg_uid (telegram_user_id),
                    INDEX idx_tg_activo (activo)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            `);

            await pool.query(`
                CREATE TABLE IF NOT EXISTS telegram_bitacora (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    telegram_user_id VARCHAR(50) NOT NULL,
                    comando VARCHAR(100) NOT NULL,
                    consulta TEXT NULL,
                    autorizado TINYINT(1) DEFAULT 1,
                    intent VARCHAR(80) NULL,
                    engine VARCHAR(40) NULL,
                    duration_ms INT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    INDEX idx_tg_bitacora_uid (telegram_user_id),
                    INDEX idx_tg_bitacora_date (created_at)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            `);

            // Sesiones persistentes para contexto multi-turno y wizards activos en PM2
            await pool.query(`
                CREATE TABLE IF NOT EXISTS telegram_sessions (
                    session_key VARCHAR(120) PRIMARY KEY,
                    telegram_user_id VARCHAR(64) NOT NULL,
                    kind VARCHAR(32) NOT NULL DEFAULT 'context',
                    payload_json LONGTEXT NOT NULL,
                    expires_at DATETIME NOT NULL,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    INDEX idx_tg_sess_user (telegram_user_id),
                    INDEX idx_tg_sess_exp (expires_at)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            `);

            try { await pool.query('ALTER TABLE telegram_bitacora ADD COLUMN intent VARCHAR(80) NULL'); } catch (_) { /* column already exists */ }
            try { await pool.query('ALTER TABLE telegram_bitacora ADD COLUMN engine VARCHAR(40) NULL'); } catch (_) { /* column already exists */ }
            try { await pool.query('ALTER TABLE telegram_bitacora ADD COLUMN duration_ms INT NULL'); } catch (_) { /* column already exists */ }

            // Tabla de retroalimentación y mejora continua de respuestas del bot
            await pool.query(`
                CREATE TABLE IF NOT EXISTS telegram_feedback (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    telegram_user_id VARCHAR(50) NOT NULL,
                    telegram_username VARCHAR(100) NULL,
                    first_name VARCHAR(100) NULL,
                    chat_id VARCHAR(50) NOT NULL,
                    mensaje_id VARCHAR(50) NULL,
                    consulta_original TEXT NOT NULL,
                    respuesta_resumen TEXT NULL,
                    calificacion ENUM('UTIL', 'NO_UTIL', 'PENDIENTE') DEFAULT 'PENDIENTE',
                    comentario_mejora TEXT NULL,
                    estado ENUM('ABIERTO', 'COMPLETADO', 'REVISADO') DEFAULT 'ABIERTO',
                    notas_resolucion TEXT NULL,
                    revisado_por INT NULL,
                    revisado_at DATETIME NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    INDEX idx_tg_fb_uid (telegram_user_id),
                    INDEX idx_tg_fb_calif (calificacion),
                    INDEX idx_tg_fb_estado (estado),
                    INDEX idx_tg_fb_date (created_at)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            `);

            // Tabla de automejora semántica de alias y apodos
            await pool.query(`
                CREATE TABLE IF NOT EXISTS telegram_aliases (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    entity_type VARCHAR(50) NOT NULL,
                    entity_key VARCHAR(50) NOT NULL,
                    alias VARCHAR(100) NOT NULL UNIQUE,
                    usage_count INT DEFAULT 1,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    INDEX idx_alias (alias)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            `);

            // Migración para configuración de IA y Gemini en telegram_config (compatible con MySQL 8.0 y MariaDB)
            try { await pool.query("ALTER TABLE telegram_config MODIFY COLUMN bot_token VARCHAR(255) NOT NULL DEFAULT ''"); } catch (_) { /* ignore */ }
            try { await pool.query("ALTER TABLE telegram_config ADD COLUMN gemini_api_key VARCHAR(255) NULL"); } catch (_) { /* column already exists */ }
            try { await pool.query("ALTER TABLE telegram_config ADD COLUMN openclaw_url VARCHAR(255) NULL"); } catch (_) { /* column already exists */ }

            // Sembrar alias iniciales del proyecto para automejora
            await pool.query(`
                INSERT IGNORE INTO telegram_aliases (entity_type, entity_key, alias) VALUES
                ('station', '008', 'costa del sol'),
                ('station', '008', 'la costa'),
                ('station', '008', 'puma costa'),
                ('station', '008', 'super 7 costa'),
                ('station', '008', 'costa'),
                ('station', '002', 'miraflores'),
                ('station', '002', 'puma miraflores'),
                ('station', '002', 'e-market miraflores'),
                ('station', '006', 'chalchuapa'),
                ('station', '006', 'shell chalchuapa'),
                ('station', '006', 'santa ana'),
                ('station', '014', 'la loma'),
                ('station', '014', 'san martin'),
                ('station', '014', 'san martín'),
                ('station', '014', 'loma'),
                ('station', '014', 'puma la loma'),
                ('station', '015', '14 avenida'),
                ('station', '015', '14 ave'),
                ('station', '015', 'catorce avenida'),
                ('station', '015', 'shell 14'),
                ('fuel', 'diesel', 'diesel'),
                ('fuel', 'diesel', 'diésel'),
                ('fuel', 'regular', 'regular'),
                ('fuel', 'super', 'super'),
                ('fuel', 'super', 'súper'),
                ('fuel', 'ion', 'ion diesel'),
                ('bank', 'PROMERICA', 'promerica'),
                ('bank', 'AGRICOLA', 'agricola'),
                ('bank', 'AGRICOLA', 'agrícola'),
                ('bank', 'DAVIVIENDA', 'davivienda'),
                ('bank', 'HIPOTECARIO', 'hipotecario'),
                ('bank', 'ATLANTIDA', 'atlantida'),
                ('bank', 'ATLANTIDA', 'atlántida'),
                ('bank', 'CUSCATLAN', 'cuscatlan'),
                ('bank', 'CUSCATLAN', 'cuscatlán'),
                ('bank', 'BAC', 'bac'),
                ('bank', 'AZUL', 'azul');
            `);

            const telegramPerms = [
                ['manage_telegram', 'Gestionar configuración y accesos de Telegram Bot'],
                ['/dashboard/seguridad/telegram', 'Acceso a Gestión de Usuarios y Bot de Telegram'],
                ['/dashboard/consultas/ia-asistente', 'Acceso al Asistente IA y Copiloto Gerencial'],
                ['/dashboard/operaciones/energia-solar', 'Acceso al Tablero de Energía Solar, Baterías y Andelsa'],
                ['/dashboard/seguridad/tickets', 'Acceso a Centro de Soporte y Tickets'],
                ['view_support_tickets', 'Consultar tickets de soporte técnico'],
                ['manage_support_tickets', 'Gestionar, responder y resolver tickets de soporte'],
                ['/dashboard/finanzas/crecimiento', 'Acceso a Crecimiento Empresarial, Base de Conocimiento IA y Consola AGY'],
                ['manage_finanzas_crecimiento', 'Gestionar base de conocimientos empresariales y ejecutar planes AGY en servidor'],
                ['/dashboard/configuracion/agentes-ia', 'Centro de Control de Agentes IA, OpenClaw, n8n y Graphify'],
                ['/dashboard/operaciones/consulta-pedidos', 'Consulta de Pedidos (Confirmación y Recepción RRS)'],
                ['edit_consulta_pedidos', 'Editar pedidos de combustible ingresados en Consulta de Pedidos'],
                ['/dashboard/bancos/busqueda-movimientos', 'Búsqueda General de Movimientos Bancarios en Todas las Cuentas'],
                ['manage_chequeras', 'Gestionar chequeras y talonarios por cuenta bancaria'],
                ['manage_conciliacion_reglas', 'Gestionar reglas de autoclasificación de conciliación'],
                ['manage_cheques_contado', 'Gestionar emisión y sincronización de cheques al contado'],
                ['manage_check_designer', 'Diseñar formatos y calibración de impresión de cheques'],
                ['/dashboard/bancos/transferencias', 'Transferencias Internas entre Cuentas'],
                ['manage_catalogos', 'Gestionar catálogos de transportistas y cisternas'],
                ['manage_precios_competencia', 'Gestionar precios de competencia y sincronización DGEHM'],
                ['manage_finanzas_asesor', 'Gestionar consultas en Asesor Financiero IA'],
                ['manage_backup_db', 'Consultar estado y verificación de respaldos OneDrive'],
                ['view_ventas', 'Consultar reportes de ventas operativas'],
                ['/dashboard/consultas/estado-cxc', 'Estado de Cuentas por Cobrar (Nova SIPE)'],
                ['/dashboard/consultas/estado-anticipos', 'Estado de Saldos Anticipados (Nova SIPE)']
            ];
            for (const [name, desc] of telegramPerms) {
                await pool.query('INSERT IGNORE INTO permissions (name, description) VALUES (?, ?)', [name, desc]);
            }

            const [adminRoles] = await pool.query("SELECT id FROM roles WHERE name IN ('admin', 'Administrator', 'Administrador', 'Super Admin', 'Superadmin', 'Super Administrador') OR id = 1");
            const [allTgPerms] = await pool.query("SELECT id FROM permissions WHERE name IN ('manage_telegram', '/dashboard/seguridad/telegram', '/dashboard/consultas/ia-asistente', '/dashboard/operaciones/energia-solar', '/dashboard/configuracion/agentes-ia', '/dashboard/consultas/estado-cxc', '/dashboard/consultas/estado-anticipos')");
            for (const r of adminRoles) {
                for (const p of allTgPerms) {
                    await pool.query('INSERT IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)', [r.id, p.id]);
                }
            }
        } catch (e) {
            console.error('Migration telegram tables and permissions:', e.message);
        }

        // ==============================================================
        // MIGRATION: Portal Energy-Latam / Pedidos & Precios Combustible
        // ==============================================================
        try {
            await pool.query(`
                CREATE TABLE IF NOT EXISTS portal_pedidos (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    numero_orden VARCHAR(50) NOT NULL UNIQUE,
                    id_estacion VARCHAR(50) NULL,
                    estacion_nombre VARCHAR(150) NULL,
                    fecha_pedido DATETIME NULL,
                    fecha_solicitada DATE NULL,
                    tipo_entrega VARCHAR(50) NULL,
                    tipo_producto VARCHAR(50) NULL DEFAULT 'Bulk',
                    estado VARCHAR(50) NOT NULL DEFAULT 'PENDIENTE',
                    estado_original VARCHAR(50) NULL,
                    razon_estado TEXT NULL,
                    monto_total DECIMAL(12,2) NOT NULL DEFAULT 0.00,
                    metodo_pago VARCHAR(50) NULL,
                    costo_diesel DECIMAL(10,4) DEFAULT 0.0000,
                    costo_regular DECIMAL(10,4) DEFAULT 0.0000,
                    costo_super DECIMAL(10,4) DEFAULT 0.0000,
                    costo_ion DECIMAL(10,4) DEFAULT 0.0000,
                    galones_diesel DECIMAL(10,2) DEFAULT 0.00,
                    galones_regular DECIMAL(10,2) DEFAULT 0.00,
                    galones_super DECIMAL(10,2) DEFAULT 0.00,
                    galones_ion DECIMAL(10,2) DEFAULT 0.00,
                    factura_numero VARCHAR(50) NULL,
                    factura_monto DECIMAL(12,2) DEFAULT 0.00,
                    factura_saldo_pendiente DECIMAL(12,2) DEFAULT 0.00,
                    factura_fecha_vencimiento DATE NULL,
                    factura_fecha_emision DATE NULL,
                    factura_pdf_url TEXT NULL,
                    orden_pdf_url TEXT NULL,
                    items_json LONGTEXT NULL,
                    raw_data_json LONGTEXT NULL,
                    estado_pago ENUM('PENDIENTE', 'PAGADO', 'PARCIAL', 'CONCILIADO') DEFAULT 'PENDIENTE',
                    cuenta_bancaria_id INT NULL,
                    movimiento_bancario_id INT NULL,
                    cheque_id INT NULL,
                    tipo_pago VARCHAR(50) DEFAULT 'Transferencia',
                    referencia_pago VARCHAR(100) NULL,
                    fecha_pago DATE NULL,
                    monto_pagado DECIMAL(12,2) DEFAULT 0.00,
                    observaciones_pago TEXT NULL,
                    listo_conciliacion TINYINT(1) DEFAULT 0,
                    fecha_conciliado DATE NULL,
                    sincronizado_at DATETIME NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    INDEX idx_portal_orden (numero_orden),
                    INDEX idx_portal_estacion (id_estacion),
                    INDEX idx_portal_estado (estado),
                    INDEX idx_portal_fecha (fecha_pedido),
                    INDEX idx_portal_pago (estado_pago, listo_conciliacion)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            `);

            await pool.query(`
                CREATE TABLE IF NOT EXISTS portal_resumen_cuenta (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    cuenta_nombre VARCHAR(150),
                    cuenta_numero VARCHAR(50),
                    saldo_disponible DECIMAL(12,2) DEFAULT 0.00,
                    limite_credito DECIMAL(12,2) DEFAULT 0.00,
                    porcentaje_disponible DECIMAL(5,2) DEFAULT 0.00,
                    ordenes_activas_count INT DEFAULT 0,
                    ordenes_anteriores_count INT DEFAULT 0,
                    ultima_sincronizacion DATETIME,
                    raw_user_json LONGTEXT NULL,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            `);

            await pool.query(`
                CREATE TABLE IF NOT EXISTS combustible_precios_quincenales (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    periodo_inicio DATE NOT NULL,
                    periodo_fin DATE NOT NULL,
                    precio_diesel DECIMAL(10,4) NOT NULL DEFAULT 0.0000,
                    precio_regular DECIMAL(10,4) NOT NULL DEFAULT 0.0000,
                    precio_super DECIMAL(10,4) NOT NULL DEFAULT 0.0000,
                    precio_ion DECIMAL(10,4) NOT NULL DEFAULT 0.0000,
                    variacion_diesel DECIMAL(10,4) DEFAULT 0.0000,
                    variacion_regular DECIMAL(10,4) DEFAULT 0.0000,
                    variacion_super DECIMAL(10,4) DEFAULT 0.0000,
                    variacion_ion DECIMAL(10,4) DEFAULT 0.0000,
                    fuente VARCHAR(100) DEFAULT 'Portal Energy-Latam / DGEHM',
                    activo TINYINT(1) DEFAULT 1,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    UNIQUE KEY uk_periodo (periodo_inicio, periodo_fin)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            `);

            await pool.query(`
                CREATE TABLE IF NOT EXISTS combustible_fletes_estacion (
                    id_estacion VARCHAR(10) PRIMARY KEY,
                    estacion_nombre VARCHAR(100) NOT NULL,
                    flete_galon DECIMAL(10,5) NOT NULL DEFAULT 0.04000,
                    activo TINYINT(1) DEFAULT 1,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            `);

            await pool.query(`
                CREATE TABLE IF NOT EXISTS combustible_precios_estacion_quincenal (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    id_estacion VARCHAR(10) NOT NULL,
                    estacion_nombre VARCHAR(100) NOT NULL,
                    periodo_inicio DATE NOT NULL,
                    periodo_fin DATE NOT NULL,
                    precio_diesel DECIMAL(10,5) NOT NULL DEFAULT 0.00000,
                    precio_regular DECIMAL(10,5) NOT NULL DEFAULT 0.00000,
                    precio_super DECIMAL(10,5) NOT NULL DEFAULT 0.00000,
                    precio_ion DECIMAL(10,5) NOT NULL DEFAULT 0.00000,
                    fuente VARCHAR(100) DEFAULT 'Liquidación Quincenal Puma / SIPE',
                    activo TINYINT(1) DEFAULT 1,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    UNIQUE KEY uk_estacion_periodo (id_estacion, periodo_inicio, periodo_fin)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            `);

            await pool.query(`
                CREATE TABLE IF NOT EXISTS planificador_escenario_items (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    item_type ENUM('station_override', 'direct_client') NOT NULL,
                    action_type ENUM('upsert', 'skip') NOT NULL DEFAULT 'upsert',
                    station_id VARCHAR(50) NULL,
                    client_name VARCHAR(150) NULL,
                    brand VARCHAR(30) NULL DEFAULT 'OTRA',
                    delivery_date DATE NOT NULL,
                    original_date DATE NULL,
                    tanker_id INT NULL,
                    carrier_id INT NULL,
                    diesel DECIMAL(12,2) NOT NULL DEFAULT 0,
                    regular DECIMAL(12,2) NOT NULL DEFAULT 0,
                    super_gln DECIMAL(12,2) NOT NULL DEFAULT 0,
                    iondiesel DECIMAL(12,2) NOT NULL DEFAULT 0,
                    custom_cost DECIMAL(12,2) NULL,
                    compartment_plan_json LONGTEXT NULL,
                    notes VARCHAR(255) NULL,
                    created_by VARCHAR(100) NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    INDEX idx_plan_delivery (delivery_date),
                    INDEX idx_plan_type_station (item_type, station_id)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            `);

            await pool.query(`
                CREATE TABLE IF NOT EXISTS web_pedidos_temp (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    id_estacion VARCHAR(50) NOT NULL,
                    fecha DATE NOT NULL,
                    id_carrier_local INT NULL,
                    id_transportista INT NULL,
                    id_tanker_local INT NULL,
                    id_calibracion_diesel INT NULL,
                    diesel DOUBLE(15,2) DEFAULT 0,
                    regular DOUBLE(15,2) DEFAULT 0,
                    super DOUBLE(15,2) DEFAULT 0,
                    iondiesel DOUBLE(15,2) DEFAULT 0,
                    numero VARCHAR(50) NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
            `);

            await pool.query(`
                CREATE TABLE IF NOT EXISTS web_pedidos (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    fecha DATE NOT NULL,
                    numero VARCHAR(50) NOT NULL,
                    id_estacion VARCHAR(50) NOT NULL,
                    forma_pago VARCHAR(50) NULL,
                    p_diesel DOUBLE(15,2) DEFAULT 0,
                    p_regular DOUBLE(15,2) DEFAULT 0,
                    p_super DOUBLE(15,2) DEFAULT 0,
                    p_ion DOUBLE(15,2) DEFAULT 0,
                    id_carrier_local INT NULL,
                    id_tanker_local INT NULL,
                    flete VARCHAR(50) NULL,
                    pipa INT DEFAULT 0,
                    costo_d DOUBLE(15,4) DEFAULT 0,
                    costo_s DOUBLE(15,4) DEFAULT 0,
                    costo_r DOUBLE(15,4) DEFAULT 0,
                    costo_i DOUBLE(15,4) DEFAULT 0,
                    compartido DOUBLE(15,2) DEFAULT 0,
                    id_origen INT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
            `);

            // Seed initial resumen
            await pool.query(`
                INSERT IGNORE INTO portal_resumen_cuenta (id, cuenta_nombre, cuenta_numero, saldo_disponible, limite_credito, porcentaje_disponible, ultima_sincronizacion)
                VALUES (1, 'corina sosah', '3409396', 642.00, 2000.00, 32.00, NOW())
            `);

            // Seed real reference quincenas (exact wholesale base prices from Puma fuel liquidation)
            await pool.query(`
                INSERT INTO combustible_precios_quincenales 
                (periodo_inicio, periodo_fin, precio_diesel, precio_regular, precio_super, precio_ion, fuente, activo)
                VALUES 
                ('2026-09-15', '2026-09-28', 3.8281, 3.7120, 3.9800, 4.0274, 'Liquidación Quincenal Puma / SIPE', 0),
                ('2026-09-29', '2026-10-12', 3.8281, 3.7120, 3.9800, 4.0274, 'Liquidación Quincenal Puma / SIPE', 1)
                ON DUPLICATE KEY UPDATE
                precio_diesel = VALUES(precio_diesel),
                precio_regular = VALUES(precio_regular),
                precio_super = VALUES(precio_super),
                precio_ion = VALUES(precio_ion),
                fuente = VALUES(fuente),
                activo = VALUES(activo)
            `);

            // Seed exact wholesale station prices (Base Facturación Puma)
            await pool.query(`
                INSERT INTO combustible_precios_estacion_quincenal
                (id_estacion, estacion_nombre, periodo_inicio, periodo_fin, precio_diesel, precio_regular, precio_super, precio_ion)
                VALUES
                ('002', 'Puma Miraflores', '2026-09-15', '2026-09-28', 3.82810, 3.71200, 3.98000, 0.00000),
                ('006', 'Shell Chalchuapa', '2026-09-15', '2026-09-28', 3.83330, 3.72610, 3.99410, 0.00000),
                ('008', 'Puma Costa del Sol', '2026-09-15', '2026-09-28', 3.82810, 3.71200, 3.98004, 0.00000),
                ('014', 'Puma San Martin (La Loma)', '2026-09-15', '2026-09-28', 3.85040, 3.73430, 4.00234, 4.02739),
                ('015', 'Shell 14 Avenida (Zurita)', '2026-09-15', '2026-09-28', 3.85420, 3.73810, 4.00614, 0.00000),
                ('016', 'Shell Poliedro', '2026-09-15', '2026-09-28', 3.85420, 3.73810, 4.00614, 4.02739),
                ('004', 'Puma El Desvio', '2026-09-15', '2026-09-28', 3.83000, 3.72000, 3.99000, 0.00000),

                ('002', 'Puma Miraflores', '2026-09-29', '2026-10-12', 3.82810, 3.71200, 3.98000, 0.00000),
                ('006', 'Shell Chalchuapa', '2026-09-29', '2026-10-12', 3.83330, 3.72610, 3.99410, 0.00000),
                ('008', 'Puma Costa del Sol', '2026-09-29', '2026-10-12', 3.82810, 3.71200, 3.98004, 0.00000),
                ('014', 'Puma San Martin (La Loma)', '2026-09-29', '2026-10-12', 3.85040, 3.73430, 4.00234, 4.02739),
                ('015', 'Shell 14 Avenida (Zurita)', '2026-09-29', '2026-10-12', 3.85420, 3.73810, 4.00614, 0.00000),
                ('016', 'Shell Poliedro', '2026-09-29', '2026-10-12', 3.85420, 3.73810, 4.00614, 4.02739),
                ('004', 'Puma El Desvio', '2026-09-29', '2026-10-12', 3.83000, 3.72000, 3.99000, 0.00000)
                ON DUPLICATE KEY UPDATE
                precio_diesel = VALUES(precio_diesel),
                precio_regular = VALUES(precio_regular),
                precio_super = VALUES(precio_super),
                precio_ion = VALUES(precio_ion)
            `);

            // Seed default station freight rates per gallon
            await pool.query(`
                INSERT INTO combustible_fletes_estacion (id_estacion, estacion_nombre, flete_galon) VALUES
                ('002', 'Puma Miraflores', 0.04630),
                ('006', 'Shell Chalchuapa', 0.03110),
                ('008', 'Puma Costa del Sol', 0.05370),
                ('014', 'Puma San Martin (La Loma)', 0.04690),
                ('015', 'Shell 14 Avenida (Zurita)', 0.02820),
                ('016', 'Shell Poliedro', 0.02820),
                ('004', 'Puma El Desvio', 0.04000)
                ON DUPLICATE KEY UPDATE
                flete_galon = VALUES(flete_galon),
                estacion_nombre = VALUES(estacion_nombre)
            `);

            // Seed / Ensure Shell Poliedro in web_consolidado
            try {
                await pool.query(`
                    INSERT INTO web_consolidado (orden, id_empresa, titulo, grupo, letra, cod_destino, zona, descarga_c)
                    SELECT 7, '016', 'SHELL POLIEDRO', 'ESTACION', 'P', '18', 'CEN', 'N'
                    WHERE NOT EXISTS (SELECT 1 FROM web_consolidado WHERE id_empresa = '016' AND grupo = 'ESTACION')
                `);
            } catch (e) {
                // Table might not exist in standalone tests
            }
        } catch (e) {
            console.error('Migration portal_pedidos & combustible_precios:', e.message);
        }

        // Tablas y migración para Energía Solar y Almacenamiento (Baterías)
        try {
            await pool.query(`
                CREATE TABLE IF NOT EXISTS energia_instalaciones (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    id_empresa VARCHAR(50) NULL,
                    estacion_nombre VARCHAR(100) NOT NULL,
                    branch_id INT NULL,
                    saas_branch_id INT NULL,
                    tiene_paneles TINYINT(1) DEFAULT 0,
                    potencia_kwp DECIMAL(8,2) DEFAULT 0.00,
                    tiene_baterias TINYINT(1) DEFAULT 0,
                    capacidad_bateria_kwh DECIMAL(8,2) DEFAULT 0.00,
                    tarifa_kwh DECIMAL(8,4) DEFAULT 0.1800,
                    activo TINYINT(1) DEFAULT 1,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    UNIQUE KEY uk_branch_id (branch_id)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
            `);

            await pool.query(`
                CREATE TABLE IF NOT EXISTS energia_registros_diarios (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    instalacion_id INT NOT NULL,
                    fecha DATE NOT NULL,
                    generacion_kwh DECIMAL(10,2) DEFAULT 0.00,
                    autoconsumo_kwh DECIMAL(10,2) DEFAULT 0.00,
                    bateria_carga_kwh DECIMAL(10,2) DEFAULT 0.00,
                    bateria_descarga_kwh DECIMAL(10,2) DEFAULT 0.00,
                    bateria_soc_pct DECIMAL(5,2) DEFAULT 0.00,
                    ahorro_usd DECIMAL(10,2) DEFAULT 0.00,
                    co2_evitado_kg DECIMAL(10,2) DEFAULT 0.00,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (instalacion_id) REFERENCES energia_instalaciones(id) ON DELETE CASCADE,
                    UNIQUE KEY uk_instalacion_fecha (instalacion_id, fecha)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
            `);
        } catch (e) {
            console.error('Migration energia_instalaciones & registros_diarios:', e.message);
        }

        // ==============================================================
        // MIGRATION: Centro de Soporte y Tickets (integrado con sys.sipesv.com)
        // ==============================================================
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
                    agy_model VARCHAR(80) NULL DEFAULT 'gemini-4-carbon-high',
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
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    INDEX idx_support_tickets_company_status (company_id, status),
                    INDEX idx_support_tickets_user_status (user_id, status),
                    INDEX idx_support_tickets_admin_user (admin_user_id, status),
                    INDEX idx_support_tickets_created (created_at)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            `);

            await pool.query(`
                CREATE TABLE IF NOT EXISTS support_ticket_messages (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    ticket_id INT NOT NULL,
                    sender_user_id INT NULL,
                    sender_name VARCHAR(150) NOT NULL,
                    sender_role VARCHAR(60) NOT NULL DEFAULT 'user',
                    source ENUM('web', 'telegram', 'system') NOT NULL DEFAULT 'web',
                    message TEXT NOT NULL,
                    attachment_url VARCHAR(500) NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    INDEX idx_ticket_messages_ticket (ticket_id, created_at)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            `);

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
                    default_model VARCHAR(80) NOT NULL DEFAULT 'gemini-4-carbon-high',
                    available_models_json TEXT NULL,
                    execution_mode VARCHAR(30) NOT NULL DEFAULT 'auto',
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            `);

            // Migrar modelo predeterminado AGY a gemini-4-carbon-high y reconciliar tickets finalizados
            try {
                await pool.query("ALTER TABLE support_tickets MODIFY COLUMN agy_model VARCHAR(100) NULL DEFAULT 'gemini-4-carbon-high'");
            } catch (_) { /* ignore */ }
            try {
                await pool.query("ALTER TABLE agy_server_settings MODIFY COLUMN default_model VARCHAR(100) NOT NULL DEFAULT 'gemini-4-carbon-high'");
            } catch (_) { /* ignore */ }
            try {
                await pool.query("UPDATE agy_server_settings SET default_model = 'gemini-4-carbon-high' WHERE default_model = 'gemini-4-argon-high' OR default_model IS NULL OR default_model = ''");
            } catch (_) { /* ignore */ }
            try {
                await pool.query("UPDATE support_tickets SET agy_model = 'gemini-4-carbon-high' WHERE (agy_model IS NULL OR agy_model = '' OR agy_model = 'gemini-4-argon-high') AND status IN ('abierto', 'en_proceso') AND COALESCE(agy_status, 'idle') != 'completado'");
            } catch (_) { /* ignore */ }
            try {
                await pool.query("UPDATE support_tickets SET status = 'resuelto', include_in_ai_prompt = 0, resolved_at = COALESCE(resolved_at, agy_updated_at, NOW()) WHERE agy_status = 'completado' AND status IN ('abierto', 'en_proceso')");
            } catch (_) { /* ignore */ }

            const ticketPerms = [
                ['/dashboard/seguridad/tickets', 'Acceso a Centro de Soporte y Tickets'],
                ['view_support_tickets', 'Consultar tickets de soporte técnico'],
                ['manage_support_tickets', 'Gestionar, responder y resolver tickets de soporte'],
                ['/dashboard/finanzas/crecimiento', 'Acceso a Crecimiento Empresarial, Base de Conocimiento IA y Consola AGY'],
                ['manage_finanzas_crecimiento', 'Gestionar base de conocimientos empresariales y ejecutar planes AGY en servidor'],
                ['/dashboard/configuracion/agentes-ia', 'Centro de Control de Agentes IA, OpenClaw, n8n y Graphify'],
                ['/dashboard/operaciones/consulta-pedidos', 'Consulta de Pedidos (Confirmación y Recepción RRS)'],
                ['edit_consulta_pedidos', 'Editar pedidos de combustible ingresados en Consulta de Pedidos'],
                ['/dashboard/bancos/busqueda-movimientos', 'Búsqueda General de Movimientos Bancarios en Todas las Cuentas'],
                ['manage_chequeras', 'Gestionar chequeras y talonarios por cuenta bancaria'],
                ['manage_conciliacion_reglas', 'Gestionar reglas de autoclasificación de conciliación'],
                ['manage_cheques_contado', 'Gestionar emisión y sincronización de cheques al contado'],
                ['manage_check_designer', 'Diseñar formatos y calibración de impresión de cheques'],
                ['/dashboard/bancos/transferencias', 'Transferencias Internas entre Cuentas'],
                ['manage_catalogos', 'Gestionar catálogos de transportistas y cisternas'],
                ['manage_precios_competencia', 'Gestionar precios de competencia y sincronización DGEHM'],
                ['manage_finanzas_asesor', 'Gestionar consultas en Asesor Financiero IA'],
                ['manage_backup_db', 'Consultar estado y verificación de respaldos OneDrive'],
                ['view_ventas', 'Consultar reportes de ventas operativas']
            ];
            for (const [name, desc] of ticketPerms) {
                await pool.query('INSERT IGNORE INTO permissions (name, description) VALUES (?, ?)', [name, desc]);
            }

            const [allRoles] = await pool.query('SELECT id, name FROM roles');
            const [viewPerms] = await pool.query("SELECT id FROM permissions WHERE name IN ('/dashboard/seguridad/tickets', 'view_support_tickets')");
            const [managePerms] = await pool.query("SELECT id FROM permissions WHERE name = 'manage_support_tickets'");
            for (const r of allRoles) {
                for (const vp of viewPerms) {
                    await pool.query('INSERT IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)', [r.id, vp.id]);
                }
                const isAdminRole = ['admin', 'administrator', 'administrador', 'super admin', 'superadmin', 'super administrador'].includes(String(r.name || '').toLowerCase()) || r.id === 1;
                if (isAdminRole) {
                    for (const mp of managePerms) {
                        await pool.query('INSERT IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)', [r.id, mp.id]);
                    }
                }
            }
        } catch (e) {
            console.error('Migration support_tickets & permissions:', e.message);
        }

        // ==============================================================
        // MIGRATION: Crecimiento Empresarial, Auto-Build Knowledge & Consola AGY
        // ==============================================================
        try {
            await pool.query(`
                CREATE TABLE IF NOT EXISTS finanzas_conocimiento (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    clave VARCHAR(140) UNIQUE NULL,
                    categoria VARCHAR(60) NOT NULL DEFAULT 'estrategia_crecimiento',
                    titulo VARCHAR(220) NOT NULL,
                    contenido TEXT NOT NULL,
                    resumen_ejecutivo VARCHAR(500) NULL,
                    etiquetas VARCHAR(300) NULL,
                    origen VARCHAR(40) NOT NULL DEFAULT 'auto_sistema',
                    confianza DECIMAL(4,2) NOT NULL DEFAULT 0.95,
                    fijado TINYINT(1) NOT NULL DEFAULT 1,
                    activo TINYINT(1) NOT NULL DEFAULT 1,
                    empresa_id INT NULL,
                    metricas_json JSON NULL,
                    veces_usado INT NOT NULL DEFAULT 0,
                    created_by INT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    INDEX idx_fin_conocimiento_cat (categoria, activo, fijado)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            `);

            await pool.query(`
                CREATE TABLE IF NOT EXISTS finanzas_conversaciones (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    titulo VARCHAR(220) NOT NULL,
                    modo VARCHAR(40) NOT NULL DEFAULT 'consultoria_financiera',
                    proyecto_destino VARCHAR(30) NOT NULL DEFAULT 'sipeadmin',
                    modelo_ia VARCHAR(80) NOT NULL DEFAULT 'gemini-4-carbon-high',
                    empresa_id INT NULL,
                    ticket_id INT NULL,
                    ticket_code VARCHAR(32) NULL,
                    estado_agy VARCHAR(40) NOT NULL DEFAULT 'idle',
                    plan_markdown LONGTEXT NULL,
                    plan_version INT NOT NULL DEFAULT 0,
                    execution_log LONGTEXT NULL,
                    archivos_relacionados JSON NULL,
                    created_by INT NULL,
                    created_by_name VARCHAR(150) NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    INDEX idx_fin_conv_user (created_by, updated_at)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            `);

            try {
                await pool.query("ALTER TABLE finanzas_conversaciones MODIFY COLUMN modelo_ia VARCHAR(80) NOT NULL DEFAULT 'gemini-4-carbon-high'");
            } catch (_) { /* ignore */ }

            await pool.query(`
                CREATE TABLE IF NOT EXISTS finanzas_conversacion_mensajes (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    conversacion_id INT NOT NULL,
                    rol VARCHAR(30) NOT NULL DEFAULT 'user',
                    autor VARCHAR(120) NULL,
                    contenido LONGTEXT NOT NULL,
                    conocimientos_extraidos_json JSON NULL,
                    metadata_json JSON NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (conversacion_id) REFERENCES finanzas_conversaciones(id) ON DELETE CASCADE,
                    INDEX idx_fin_msg_conv (conversacion_id, created_at)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            `);

            const crecimientoPerms = [
                ['/dashboard/finanzas/crecimiento', 'Acceso a Crecimiento Empresarial, Base de Conocimiento IA y Consola AGY'],
                ['manage_finanzas_crecimiento', 'Gestionar base de conocimientos empresariales y ejecutar planes AGY en servidor'],
                ['/dashboard/configuracion/agentes-ia', 'Centro de Control de Agentes IA, OpenClaw, n8n y Graphify'],
                ['/dashboard/operaciones/consulta-pedidos', 'Consulta de Pedidos (Confirmación y Recepción RRS)'],
                ['edit_consulta_pedidos', 'Editar pedidos de combustible ingresados en Consulta de Pedidos'],
                ['/dashboard/bancos/busqueda-movimientos', 'Búsqueda General de Movimientos Bancarios en Todas las Cuentas'],
                ['manage_chequeras', 'Gestionar chequeras y talonarios por cuenta bancaria'],
                ['manage_conciliacion_reglas', 'Gestionar reglas de autoclasificación de conciliación'],
                ['manage_cheques_contado', 'Gestionar emisión y sincronización de cheques al contado'],
                ['manage_check_designer', 'Diseñar formatos y calibración de impresión de cheques'],
                ['/dashboard/bancos/transferencias', 'Transferencias Internas entre Cuentas'],
                ['manage_catalogos', 'Gestionar catálogos de transportistas y cisternas'],
                ['manage_precios_competencia', 'Gestionar precios de competencia y sincronización DGEHM'],
                ['manage_finanzas_asesor', 'Gestionar consultas en Asesor Financiero IA'],
                ['manage_backup_db', 'Consultar estado y verificación de respaldos OneDrive'],
                ['view_ventas', 'Consultar reportes de ventas operativas']
            ];
            for (const [name, desc] of crecimientoPerms) {
                await pool.query('INSERT IGNORE INTO permissions (name, description) VALUES (?, ?)', [name, desc]);
            }

            const [allRolesCrec] = await pool.query('SELECT id, name FROM roles');
            const [crecPermRows] = await pool.query(
                "SELECT id FROM permissions WHERE name IN ('/dashboard/finanzas/crecimiento', 'manage_finanzas_crecimiento', '/dashboard/bancos/busqueda-movimientos', 'edit_consulta_pedidos')"
            );
            for (const r of allRolesCrec) {
                const isAdminRole = ['admin', 'administrator', 'administrador', 'super admin', 'superadmin', 'super administrador'].includes(String(r.name || '').toLowerCase()) || r.id === 1;
                if (isAdminRole) {
                    for (const cp of crecPermRows) {
                        await pool.query('INSERT IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)', [r.id, cp.id]);
                    }
                }
            }
        } catch (e) {
            console.error('Migration finanzas_crecimiento & permissions:', e.message);
        }

        // Módulo de Seguridad: Panel de Control NAS & Respaldos de Bases de Datos (Synology / WebDAV / SFTP / Pull)
        try {
            await pool.query(`
                CREATE TABLE IF NOT EXISTS nas_servers (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    nombre VARCHAR(120) NOT NULL,
                    tipo_nas VARCHAR(40) NOT NULL DEFAULT 'synology',
                    modo_conexion VARCHAR(30) NOT NULL DEFAULT 'synology_pull',
                    host_lan VARCHAR(255) NULL,
                    host_remoto VARCHAR(255) NULL,
                    puerto INT NOT NULL DEFAULT 5001,
                    usar_ssl TINYINT(1) NOT NULL DEFAULT 1,
                    permitir_cert_autofirmado TINYINT(1) NOT NULL DEFAULT 1,
                    usuario VARCHAR(120) NOT NULL,
                    password_enc TEXT NULL,
                    ssh_private_key_enc TEXT NULL,
                    ruta_destino VARCHAR(255) NOT NULL DEFAULT '/volume1/backups/sipe-db',
                    servidor_origen_ip VARCHAR(100) NOT NULL DEFAULT '5.252.55.29',
                    bases_datos_json JSON NULL,
                    respaldar_todas TINYINT(1) NOT NULL DEFAULT 1,
                    programacion_activa TINYINT(1) NOT NULL DEFAULT 1,
                    frecuencia VARCHAR(30) NOT NULL DEFAULT 'daily',
                    cron_expresion VARCHAR(80) NOT NULL DEFAULT '0 2 * * *',
                    retencion_dias INT NOT NULL DEFAULT 30,
                    notificar_telegram TINYINT(1) NOT NULL DEFAULT 1,
                    es_principal TINYINT(1) NOT NULL DEFAULT 0,
                    activo TINYINT(1) NOT NULL DEFAULT 1,
                    agent_token_hash VARCHAR(128) NULL,
                    agent_token_prefix VARCHAR(32) NULL,
                    agent_token_enc TEXT NULL,
                    estado_conexion VARCHAR(30) NOT NULL DEFAULT 'pendiente',
                    ultimo_check_at DATETIME NULL,
                    ultimo_heartbeat_at DATETIME NULL,
                    ultimo_backup_at DATETIME NULL,
                    ultimo_backup_estado VARCHAR(30) NULL,
                    ultimo_error TEXT NULL,
                    telemetria_json JSON NULL,
                    archivos_remotos_json JSON NULL,
                    notas TEXT NULL,
                    created_by INT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    INDEX idx_nas_servers_activo (activo, es_principal),
                    INDEX idx_nas_servers_token (agent_token_hash)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            `);

            await pool.query(`
                CREATE TABLE IF NOT EXISTS nas_backup_logs (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    nas_id INT NOT NULL,
                    tipo_ejecucion VARCHAR(30) NOT NULL DEFAULT 'manual',
                    modo_conexion VARCHAR(30) NOT NULL DEFAULT 'synology_pull',
                    servidor_origen VARCHAR(100) NOT NULL DEFAULT '5.252.55.29',
                    estado VARCHAR(30) NOT NULL DEFAULT 'en_progreso',
                    bases_objetivo_json JSON NULL,
                    archivos_generados_json JSON NULL,
                    total_bases INT NOT NULL DEFAULT 0,
                    bases_exitosas INT NOT NULL DEFAULT 0,
                    tamano_total_bytes BIGINT NOT NULL DEFAULT 0,
                    duracion_ms INT NOT NULL DEFAULT 0,
                    archivos_purgados INT NOT NULL DEFAULT 0,
                    mensaje TEXT NULL,
                    error_detalle TEXT NULL,
                    iniciado_por VARCHAR(100) NULL,
                    iniciado_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    finalizado_at DATETIME NULL,
                    FOREIGN KEY (nas_id) REFERENCES nas_servers(id) ON DELETE CASCADE,
                    INDEX idx_nas_logs_nas_fecha (nas_id, iniciado_at)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            `);

            // Seed inicial del Synology NAS principal de oficina (solo si aún no existe ningún NAS registrado)
            const [nasCountRows] = await pool.query('SELECT COUNT(*) AS total FROM nas_servers');
            if (Number(nasCountRows?.[0]?.total || 0) === 0) {
                const tokenBundle = generateAgentToken();
                await pool.query(
                    `INSERT INTO nas_servers (
                        nombre, tipo_nas, modo_conexion, host_lan, host_remoto, puerto,
                        usar_ssl, permitir_cert_autofirmado, usuario, ruta_destino,
                        servidor_origen_ip, bases_datos_json, respaldar_todas,
                        programacion_activa, frecuencia, cron_expresion, retencion_dias,
                        notificar_telegram, es_principal, activo,
                        agent_token_hash, agent_token_prefix, agent_token_enc,
                        estado_conexion, notas
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                    [
                        'Synology NAS Oficina (Principal)',
                        'synology',
                        'synology_pull',
                        '192.168.31.222',
                        '',
                        5001,
                        1,
                        1,
                        'raulsosa',
                        '/volume1/backups/sipe-db',
                        '5.252.55.29',
                        JSON.stringify([]),
                        1,
                        1,
                        'daily',
                        '0 2 * * *',
                        30,
                        1,
                        1,
                        1,
                        tokenBundle.hash,
                        tokenBundle.prefix,
                        tokenBundle.encrypted,
                        'pendiente',
                        'Synology NAS pre-registrado para respaldar bases de datos MySQL de 5.252.55.29. Instale el script generado en DSM Task Scheduler (Modo Pull, sin abrir puertos en el router) o configure Tailscale/DDNS y contraseña para Modo Push directo.'
                    ]
                );
            }

            const nasPerms = [
                ['/dashboard/seguridad/nas', 'Panel de Control NAS y Respaldos de Bases de Datos'],
                ['manage_nas_backups', 'Configurar servidores NAS, ejecutar respaldos y descargar volcados SQL']
            ];
            for (const [pName, pDesc] of nasPerms) {
                await pool.query('INSERT IGNORE INTO permissions (name, description) VALUES (?, ?)', [pName, pDesc]);
            }

            const [allRolesNas] = await pool.query('SELECT id, name FROM roles');
            const [nasPermRows] = await pool.query("SELECT id FROM permissions WHERE name IN ('/dashboard/seguridad/nas', 'manage_nas_backups')");
            for (const r of allRolesNas) {
                const isAdminRole = ['admin', 'administrator', 'administrador', 'super admin', 'superadmin', 'super administrador'].includes(String(r.name || '').toLowerCase()) || r.id === 1;
                if (isAdminRole) {
                    for (const np of nasPermRows) {
                        await pool.query('INSERT IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)', [r.id, np.id]);
                    }
                }
            }
        } catch (nasErr) {
            console.error('Migration nas_servers & nas_backup_logs:', nasErr.message);
        }

        // Sincronización canónica idempotente de permisos de rutas y acciones críticas
        try {
            const canonicalPermissions = [
                ['/dashboard', 'Panel principal operativo'],
                ['/dashboard/tutoriales', 'Centro de Tutoriales y Guías Paso a Paso'],
                ['/dashboard/carriers', 'Catálogo de Transportistas'],
                ['/dashboard/tankers', 'Catálogo de Pipas'],
                ['/dashboard/consultas/estaciones/ventas', 'Resumen de Ventas de Estaciones'],
                ['/dashboard/consultas/estaciones/lubricantes', 'Venta de Lubricantes'],
                ['/dashboard/consultas/estaciones/resumen-cierre', 'Resumen de Cierre de Pista'],
                ['/dashboard/consultas/estaciones/diferencias-combustible', 'Diferencias de Combustible'],
                ['/dashboard/consultas/estaciones/precios', 'Precios de Estación'],
                ['/dashboard/consultas/estaciones/precios-competencia', 'Precios de la Competencia (DGEHM)'],
                ['/dashboard/operaciones/pedidos', 'Pedidos de Combustible'],
                ['/dashboard/operaciones/pedidos-programados', 'Pedidos Programados'],
                ['/dashboard/operaciones/consulta-pedidos', 'Consulta de Pedidos (Confirmación y Recepción RRS)'],
                ['/dashboard/operaciones/recordatorios', 'Control de Pagos y Recordatorios'],
                ['/dashboard/operaciones/tareas', 'Gestión de Tareas'],
                ['/dashboard/operaciones/energia-solar', 'Energía Solar & Andelsa'],
                ['/dashboard/bancos/cuentas', 'Cuentas Bancarias'],
                ['/dashboard/bancos/movimientos', 'Movimientos Bancarios'],
                ['/dashboard/bancos/transferencias', 'Transferencias Internas entre Cuentas'],
                ['/dashboard/bancos/conciliacion', 'Conciliación Bancaria'],
                ['/dashboard/bancos/cheques', 'Gestión de Cheques'],
                ['/dashboard/bancos/cheques-contado', 'Cheques al Contado'],
                ['/dashboard/bancos/check-designer', 'Diseñador de Cheques'],
                ['/dashboard/consultas/ia-asistente', 'Asistente IA y Copiloto Gerencial'],
                ['/dashboard/consultas/estado-cxc', 'Estado de Cuentas por Cobrar (Nova SIPE)'],
                ['/dashboard/consultas/estado-anticipos', 'Estado de Saldos Anticipados (Nova SIPE)'],
                ['/dashboard/consultas/otras/cumpleanos', 'Consulta de Cumpleañeros'],
                ['/dashboard/consultas/otras/backup-db-check', 'Verificación de Backups de BD'],
                ['/dashboard/users', 'Gestión de Usuarios'],
                ['/dashboard/permissions', 'Gestión de Roles y Permisos'],
                ['/dashboard/seguridad/telegram', 'Gestión de Usuarios y Bot de Telegram'],
                ['/dashboard/seguridad/nas', 'Panel de Control NAS y Respaldos de Bases de Datos'],
                ['/dashboard/bitacora', 'Bitácora de Auditoría'],
                ['/dashboard/seguridad/cambios', 'Consulta de Cambios en GitHub'],
                ['/dashboard/seguridad/tickets', 'Centro de Soporte y Tickets'],
                ['/dashboard/settings/theme', 'Tema y Apariencia'],
                ['/dashboard/settings/database', 'Conexión Externa de Base de Datos'],
                ['/dashboard/settings/accounting', 'Conexión de Contabilidad'],
                ['/dashboard/settings/email', 'Configuración de Correo'],
                ['/dashboard/configuracion/agentes-ia', 'Centro de Control de Agentes IA, OpenClaw, n8n y Graphify'],
                ['manage_support_tickets', 'Gestionar, responder y resolver tickets de soporte'],
                ['view_support_tickets', 'Consultar tickets de soporte técnico'],
                ['manage_finanzas_pagos', 'Registrar y eliminar pagos de préstamos financieros'],
                ['manage_finanzas_crecimiento', 'Gestionar base de conocimientos y ejecutar planes AGY'],
                ['manage_telegram', 'Gestionar configuración y webhooks de Telegram'],
                ['manage_nas_backups', 'Configurar servidores NAS, ejecutar respaldos y descargar volcados SQL'],
                ['manage_recordatorios', 'Gestionar recordatorios y control de pagos'],
                ['view_direccion_estrategica', 'Acceso transversal a Dirección Estratégica'],
                ['view_rrhh_planillas', 'Consultar y exportar planillas de RRHH'],
                ['pay_rrhh_planillas', 'Autorizar y registrar pagos de planillas de RRHH'],
                ['manage_users', 'Crear, editar y eliminar usuarios'],
                ['manage_roles', 'Administrar roles y matriz de permisos'],
                ['view_bitacora', 'Consultar registros de bitácora'],
                ['manage_catalogos', 'Gestionar catálogos de transportistas y cisternas'],
                ['manage_precios_competencia', 'Gestionar precios de competencia y sincronización DGEHM'],
                ['manage_finanzas_asesor', 'Gestionar consultas en Asesor Financiero IA'],
                ['manage_backup_db', 'Consultar estado y verificación de respaldos OneDrive'],
                ['view_ventas', 'Consultar reportes de ventas operativas'],
                ['/dashboard/bancos/cierre-contable', 'Cierre Contable y Prepartidas'],
                ['/dashboard/bancos/conceptos', 'Catálogo de Conceptos Bancarios'],
                ['/dashboard/bancos/impresion-cheques', 'Impresión de Cheques'],
                ['/dashboard/bancos/reportes/cheques-fecha', 'Reporte de Cheques por Rango de Fecha'],
                ['/dashboard/bancos/reportes/impresion-cheques', 'Reporte e Impresión de Cheques por Rango'],
                ['/dashboard/bancos/reportes/movimientos-fecha', 'Reporte de Movimientos Bancarios por Rango de Fecha'],
                ['/dashboard/bancos/reportes/saldos-bancos', 'Reporte de Saldos Consolidados en Bancos'],
                ['/dashboard/bancos/reportes/saldos-chequera', 'Reporte de Saldos en Chequeras'],
                ['/dashboard/consultas/saldos-bancos', 'Consulta de Saldos Bancarios'],
                ['/dashboard/consultas/saldos-chequera', 'Consulta de Saldos de Chequera'],
                ['/dashboard/estrategia/combustible', 'Inteligencia de Combustible y Compras DGEHM'],
                ['/dashboard/estrategia/creditos', 'Control de Riesgo de Crédito y Flotas'],
                ['/dashboard/estrategia/flujo-caja', 'Flujo de Caja Predictivo'],
                ['/dashboard/estrategia/mermas', 'Auditoría de Mermas y Descalibración de Pista'],
                ['/dashboard/estrategia/rentabilidad', 'Rentabilidad Operativa por Estación'],
                ['/dashboard/estrategia/torre-control', 'Torre de Control Ejecutiva y Flash Diario'],
                ['/dashboard/finanzas/asesor', 'Asesor Financiero y Proyecciones IA'],
                ['/dashboard/finanzas/calculadora', 'Calculadora de Amortización'],
                ['/dashboard/finanzas/crecimiento', 'Acceso a Crecimiento Empresarial y Base de Conocimiento IA'],
                ['/dashboard/finanzas/inversiones', 'Evaluador de Inversiones y ROI'],
                ['/dashboard/finanzas/planes-mantenimiento', 'Planes de Mantenimiento'],
                ['/dashboard/finanzas/prestamos', 'Préstamos y Créditos'],
                ['/dashboard/finanzas/resumen', 'Resumen Financiero y Vencimientos'],
                ['/dashboard/rrhh/planillas', 'Acceso al módulo de Planillas RRHH'],
                ['/dashboard/seguridad/bitacora', 'Bitácora de Auditoría (Seguridad)'],
                ['manage_bancos', 'Gestionar bancos y catálogos bancarios'],
                ['manage_check_designer', 'Diseñar formatos y calibración de impresión de cheques'],
                ['manage_chequeras', 'Gestionar chequeras y talonarios por cuenta bancaria'],
                ['manage_cheques', 'Gestionar cheques bancarios'],
                ['manage_cheques_contado', 'Gestionar emisión y sincronización de cheques al contado'],
                ['manage_conciliacion', 'Gestionar conciliación y cierre contable'],
                ['manage_conciliacion_bancaria', 'Conciliar y desconciliar movimientos bancarios'],
                ['manage_conciliacion_reglas', 'Gestionar reglas de autoclasificación de conciliación'],
                ['manage_cuentas', 'Gestionar cuentas bancarias'],
                ['manage_finanzas_inversiones', 'Gestionar proyectos de inversión y presupuestos'],
                ['manage_finanzas_mantenimiento', 'Programar y gestionar mantenimientos'],
                ['manage_finanzas_prestamos', 'Gestionar préstamos financieros'],
                ['manage_movimientos', 'Gestionar movimientos bancarios'],
                ['manage_movimientos_bancarios', 'Gestionar movimientos bancarios y cierre contable'],
                ['manage_pedidos', 'Gestionar pedidos de combustible y sincronización'],
                ['manage_tasks', 'Gestionar tareas y asignaciones'],
                ['view_bancos', 'Consultar bancos y movimientos bancarios'],
                ['view_conciliacion_bancaria', 'Consultar conciliaciones bancarias'],
                ['view_dashboard', 'Consultar panel principal operativo'],
                ['/dashboard/correo', 'Acceso a Mi Correo Corporativo (IMAP/SMTP)'],
                ['view_email', 'Consultar bandeja y correos propios'],
                ['create_email', 'Redactar y enviar correos propios'],
                ['edit_email', 'Configurar cuenta propia y actualizar banderas de correo'],
                ['delete_email', 'Eliminar correos propios'],
                ['manage_email_global', 'Administrar políticas globales de correo corporativo'],
                ['view_github_changes', 'Ver cambios y commits de GitHub']
            ];
            for (const [pName, pDesc] of canonicalPermissions) {
                await pool.query('INSERT IGNORE INTO permissions (name, description) VALUES (?, ?)', [pName, pDesc]);
            }
        } catch (permErr) {
            console.error('Migration canonicalPermissions:', permErr.message);
        }

        // ==============================================================
        // MIGRATION: Blindaje Integral Módulo Bancos y Conciliación (F1)
        // ==============================================================
        try {
            const ensureColumn = async (table, column, ddl) => {
                const [cols] = await pool.query(`SHOW COLUMNS FROM \`${table}\` LIKE ?`, [column]);
                if (!cols || cols.length === 0) {
                    await pool.query(`ALTER TABLE \`${table}\` ADD COLUMN ${ddl}`);
                }
            };

            const ensureIndex = async (table, indexName, ddl) => {
                const [idxs] = await pool.query(`SHOW INDEX FROM \`${table}\` WHERE Key_name = ?`, [indexName]);
                if (!idxs || idxs.length === 0) {
                    await pool.query(`ALTER TABLE \`${table}\` ADD INDEX \`${indexName}\` ${ddl}`);
                }
            };

            // 1. cuentas_bancarias
            await ensureColumn('cuentas_bancarias', 'saldo_inicial', 'saldo_inicial DECIMAL(14,2) NOT NULL DEFAULT 0.00');
            await ensureColumn('cuentas_bancarias', 'fecha_saldo_inicial', 'fecha_saldo_inicial DATE NULL DEFAULT NULL');

            // 2. movimientos_bancarios
            await ensureColumn('movimientos_bancarios', 'created_by', 'created_by INT NULL');
            await ensureColumn('movimientos_bancarios', 'updated_by', 'updated_by INT NULL');
            await ensureColumn('movimientos_bancarios', 'conciliado_by', 'conciliado_by INT NULL');
            await ensureColumn('movimientos_bancarios', 'conciliado_at', 'conciliado_at DATETIME NULL');
            await ensureColumn('movimientos_bancarios', 'deleted_at', 'deleted_at DATETIME NULL DEFAULT NULL');
            await ensureColumn('movimientos_bancarios', 'deleted_by', 'deleted_by INT NULL');
            await ensureColumn('movimientos_bancarios', 'motivo_eliminacion', 'motivo_eliminacion VARCHAR(255) NULL');
            await ensureColumn('movimientos_bancarios', 'version', 'version INT NOT NULL DEFAULT 1');
            await ensureColumn('movimientos_bancarios', 'transfer_group_id', 'transfer_group_id VARCHAR(64) NULL');
            await ensureColumn('movimientos_bancarios', 'import_batch_id', 'import_batch_id INT NULL');
            await ensureColumn('movimientos_bancarios', 'fingerprint', 'fingerprint VARCHAR(64) NULL');

            await ensureIndex('movimientos_bancarios', 'idx_mov_cta_apl', '(cuenta_bancaria_id, fecha_aplicado)');
            await ensureIndex('movimientos_bancarios', 'idx_mov_cta_fecha', '(cuenta_bancaria_id, fecha)');
            await ensureIndex('movimientos_bancarios', 'idx_mov_cta_doc', '(cuenta_bancaria_id, documento)');
            await ensureIndex('movimientos_bancarios', 'idx_mov_cta_fp', '(cuenta_bancaria_id, fingerprint)');
            await ensureIndex('movimientos_bancarios', 'idx_mov_deleted', '(deleted_at)');
            await ensureIndex('movimientos_bancarios', 'idx_mov_transfer_group', '(transfer_group_id)');
            await ensureIndex('movimientos_bancarios', 'idx_mov_saldo_covering', '(cuenta_bancaria_id, deleted_at, fecha, fecha_aplicado, abono, cargo)');

            // 3. cheques
            try {
                await pool.query('ALTER TABLE cheques MODIFY COLUMN concepto VARCHAR(255)');
            } catch (_) { /* ignore if already 255 or compatible */ }
            try {
                const [npCols] = await pool.query(
                    `SELECT CHARACTER_MAXIMUM_LENGTH AS max_len
                     FROM INFORMATION_SCHEMA.COLUMNS
                     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cheques' AND COLUMN_NAME = 'num_partida'`
                );
                if (npCols && npCols.length > 0 && Number(npCols[0].max_len || 0) > 0 && Number(npCols[0].max_len) < 50) {
                    await pool.query('ALTER TABLE cheques MODIFY COLUMN num_partida VARCHAR(50) NULL');
                }
            } catch (_) { /* ignore if INFORMATION_SCHEMA unavailable in mocks */ }
            try {
                const [fechaCols] = await pool.query(
                    `SELECT IS_NULLABLE
                     FROM INFORMATION_SCHEMA.COLUMNS
                     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cheques' AND COLUMN_NAME = 'fecha'`
                );
                if (fechaCols && fechaCols.length > 0 && String(fechaCols[0].IS_NULLABLE || '').toUpperCase() === 'NO') {
                    await pool.query('ALTER TABLE cheques MODIFY COLUMN fecha DATE NULL');
                }
            } catch (_) { /* ignore if INFORMATION_SCHEMA unavailable in mocks */ }
            await ensureColumn('cheques', 'created_by', 'created_by INT NULL');
            await ensureColumn('cheques', 'updated_by', 'updated_by INT NULL');
            await ensureColumn('cheques', 'conciliado_by', 'conciliado_by INT NULL');
            await ensureColumn('cheques', 'conciliado_at', 'conciliado_at DATETIME NULL');
            await ensureColumn('cheques', 'deleted_at', 'deleted_at DATETIME NULL DEFAULT NULL');
            await ensureColumn('cheques', 'deleted_by', 'deleted_by INT NULL');
            await ensureColumn('cheques', 'motivo_eliminacion', 'motivo_eliminacion VARCHAR(255) NULL');
            await ensureColumn('cheques', 'anulado_by', 'anulado_by INT NULL');
            await ensureColumn('cheques', 'anulado_at', 'anulado_at DATETIME NULL');
            await ensureColumn('cheques', 'valor_original', 'valor_original DECIMAL(14,2) NULL');
            await ensureColumn('cheques', 'beneficiario_original', 'beneficiario_original VARCHAR(150) NULL');
            await ensureColumn('cheques', 'concepto_original', 'concepto_original VARCHAR(255) NULL');
            await ensureColumn('cheques', 'version', 'version INT NOT NULL DEFAULT 1');

            await ensureIndex('cheques', 'idx_chq_cta_apl', '(cuenta_bancaria_id, fecha_aplicado)');
            await ensureIndex('cheques', 'idx_chq_cta_fecha', '(cuenta_bancaria_id, fecha)');
            await ensureIndex('cheques', 'idx_chq_cta_num', '(cuenta_bancaria_id, cheque)');
            await ensureIndex('cheques', 'idx_chq_deleted', '(deleted_at)');
            await ensureIndex('cheques', 'idx_cheques_cta_num_activo', '(cuenta_bancaria_id, cheque, deleted_at, cheque_anulado)');

            // 4. validaciones_saldo_banco
            await ensureColumn('validaciones_saldo_banco', 'fecha_corte', 'fecha_corte DATE NULL');
            await ensureColumn('validaciones_saldo_banco', 'saldo_conciliado_libros', 'saldo_conciliado_libros DECIMAL(14,2) DEFAULT 0');
            await ensureColumn('validaciones_saldo_banco', 'abonos_en_transito', 'abonos_en_transito DECIMAL(14,2) DEFAULT 0');
            await ensureColumn('validaciones_saldo_banco', 'cargos_cheques_en_transito', 'cargos_cheques_en_transito DECIMAL(14,2) DEFAULT 0');
            await ensureColumn('validaciones_saldo_banco', 'snapshot_json', 'snapshot_json JSON NULL');

            // 5. Tablas de periodos, reaperturas, importaciones, auditoria e idempotencia
            await pool.query(`
                CREATE TABLE IF NOT EXISTS conciliacion_periodos (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    cuenta_bancaria_id INT NOT NULL,
                    fecha_corte DATE NOT NULL,
                    estado ENUM('CERRADO','REABIERTO') NOT NULL DEFAULT 'CERRADO',
                    saldo_banco DECIMAL(14,2) NOT NULL DEFAULT 0,
                    saldo_chequera DECIMAL(14,2) NOT NULL DEFAULT 0,
                    saldo_conciliado_libros DECIMAL(14,2) NOT NULL DEFAULT 0,
                    abonos_en_transito DECIMAL(14,2) NOT NULL DEFAULT 0,
                    cargos_cheques_en_transito DECIMAL(14,2) NOT NULL DEFAULT 0,
                    diferencia DECIMAL(14,2) NOT NULL DEFAULT 0,
                    snapshot_json JSON NULL,
                    notas TEXT NULL,
                    cerrado_by INT NULL,
                    cerrado_por_nombre VARCHAR(150) NULL,
                    cerrado_at DATETIME NULL,
                    reabierto_by INT NULL,
                    reabierto_por_nombre VARCHAR(150) NULL,
                    reabierto_at DATETIME NULL,
                    motivo_reapertura TEXT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    FOREIGN KEY (cuenta_bancaria_id) REFERENCES cuentas_bancarias(id) ON DELETE RESTRICT,
                    UNIQUE KEY uk_conc_periodo_cta_corte (cuenta_bancaria_id, fecha_corte),
                    INDEX idx_conc_periodo_estado (cuenta_bancaria_id, estado, fecha_corte)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            `);

            await pool.query(`
                CREATE TABLE IF NOT EXISTS conciliacion_reapertura_solicitudes (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    periodo_id INT NOT NULL,
                    cuenta_bancaria_id INT NOT NULL,
                    fecha_corte DATE NOT NULL,
                    estado ENUM('PENDIENTE','APROBADA','RECHAZADA','CANCELADA') NOT NULL DEFAULT 'PENDIENTE',
                    motivo_solicitud TEXT NOT NULL,
                    solicitado_by INT NOT NULL,
                    solicitado_por_nombre VARCHAR(150) NULL,
                    solicitado_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    resuelto_by INT NULL,
                    resuelto_por_nombre VARCHAR(150) NULL,
                    resuelto_at DATETIME NULL,
                    comentario_resolucion TEXT NULL,
                    FOREIGN KEY (periodo_id) REFERENCES conciliacion_periodos(id) ON DELETE RESTRICT,
                    FOREIGN KEY (cuenta_bancaria_id) REFERENCES cuentas_bancarias(id) ON DELETE RESTRICT,
                    INDEX idx_reap_estado (estado, cuenta_bancaria_id),
                    INDEX idx_reap_periodo (periodo_id, estado)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            `);

            await pool.query(`
                CREATE TABLE IF NOT EXISTS conciliacion_importaciones (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    cuenta_bancaria_id INT NOT NULL,
                    banco_formato VARCHAR(40) DEFAULT 'AUTO',
                    file_hash VARCHAR(64) NOT NULL,
                    archivo_nombre VARCHAR(255) NULL,
                    total_filas INT NOT NULL DEFAULT 0,
                    creados_count INT NOT NULL DEFAULT 0,
                    conciliados_count INT NOT NULL DEFAULT 0,
                    duplicados_omitidos INT NOT NULL DEFAULT 0,
                    saldo_final_extracto DECIMAL(14,2) NULL,
                    created_by INT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (cuenta_bancaria_id) REFERENCES cuentas_bancarias(id) ON DELETE RESTRICT,
                    INDEX idx_imp_cta_hash (cuenta_bancaria_id, file_hash)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            `);

            await pool.query(`
                CREATE TABLE IF NOT EXISTS bancos_auditoria_detalle (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    cuenta_bancaria_id INT NULL,
                    entidad VARCHAR(60) NOT NULL,
                    entidad_id VARCHAR(64) NULL,
                    accion VARCHAR(50) NOT NULL,
                    user_id INT NULL,
                    username VARCHAR(100) NULL,
                    ip_address VARCHAR(45) NULL,
                    motivo VARCHAR(255) NULL,
                    before_json JSON NULL,
                    after_json JSON NULL,
                    metadata_json JSON NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    INDEX idx_baud_cta_fecha (cuenta_bancaria_id, created_at),
                    INDEX idx_baud_entidad (entidad, entidad_id)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            `);
            await ensureIndex('bancos_auditoria_detalle', 'idx_bad_created_id', '(created_at, id)');

            await pool.query(`
                CREATE TABLE IF NOT EXISTS bancos_idempotency_keys (
                    idempotency_key VARCHAR(128) NOT NULL,
                    scope VARCHAR(80) NOT NULL,
                    user_id INT NULL,
                    request_hash VARCHAR(64) NULL,
                    status_code INT NULL,
                    response_json JSON NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (idempotency_key, scope),
                    INDEX idx_idem_created (created_at)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            `);

            // 6. Tablas F2/F3 de Bancos (Chequeras, Auditoría de Impresión, Reglas, Cruces N:1/1:N y Comprobantes)
            await pool.query(`
                CREATE TABLE IF NOT EXISTS chequeras (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    cuenta_bancaria_id INT NOT NULL,
                    serie VARCHAR(30) NULL,
                    desde BIGINT UNSIGNED NOT NULL,
                    hasta BIGINT UNSIGNED NOT NULL,
                    siguiente_correlativo BIGINT UNSIGNED NOT NULL,
                    alerta_stock_bajo INT NOT NULL DEFAULT 10,
                    activo TINYINT(1) NOT NULL DEFAULT 1,
                    notas VARCHAR(255) NULL,
                    created_by INT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    FOREIGN KEY (cuenta_bancaria_id) REFERENCES cuentas_bancarias(id) ON DELETE RESTRICT,
                    INDEX idx_chequeras_cta_activo (cuenta_bancaria_id, activo, id)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            `);

            await ensureColumn('cheques', 'impreso_at', 'impreso_at DATETIME NULL DEFAULT NULL');
            await ensureColumn('cheques', 'impreso_por', 'impreso_por INT NULL DEFAULT NULL');
            await ensureColumn('cheques', 'veces_impreso', 'veces_impreso INT NOT NULL DEFAULT 0');
            await ensureColumn('cheques', 'chequera_id', 'chequera_id INT NULL DEFAULT NULL');
            await ensureIndex('cheques', 'idx_chq_chequera', '(chequera_id)');

            await pool.query(`
                CREATE TABLE IF NOT EXISTS conciliacion_reglas_clasificacion (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    banco_codigo VARCHAR(50) NULL,
                    cuenta_bancaria_id INT NULL,
                    nombre VARCHAR(120) NOT NULL,
                    patron VARCHAR(255) NOT NULL,
                    tipo_match ENUM('CONTAINS','STARTS_WITH','REGEX','EXACT') NOT NULL DEFAULT 'CONTAINS',
                    tipo_movimiento ENUM('CARGO','ABONO','AMBOS') NOT NULL DEFAULT 'AMBOS',
                    signo ENUM('CARGO','ABONO','CUALQUIERA') NOT NULL DEFAULT 'CUALQUIERA',
                    tipo_remesa_id INT NULL,
                    concepto_limpio VARCHAR(255) NULL,
                    cod_cta VARCHAR(50) NULL,
                    prioridad INT NOT NULL DEFAULT 100,
                    activo TINYINT(1) NOT NULL DEFAULT 1,
                    created_by INT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    FOREIGN KEY (cuenta_bancaria_id) REFERENCES cuentas_bancarias(id) ON DELETE CASCADE,
                    FOREIGN KEY (tipo_remesa_id) REFERENCES tipos_remesas(id) ON DELETE SET NULL,
                    INDEX idx_crc_lookup (activo, banco_codigo, cuenta_bancaria_id, prioridad)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            `);

            await pool.query(`
                CREATE TABLE IF NOT EXISTS conciliacion_cruces (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    cuenta_bancaria_id INT NOT NULL,
                    tipo_cruce ENUM('1_A_N','N_A_1','N_A_M') NOT NULL DEFAULT 'N_A_1',
                    direccion ENUM('CARGO','ABONO') NOT NULL,
                    monto_total DECIMAL(14,2) NOT NULL DEFAULT 0.00,
                    fecha_aplicado DATE NOT NULL,
                    estado ENUM('ACTIVO','DESCONCILIADO') NOT NULL DEFAULT 'ACTIVO',
                    importacion_id INT NULL,
                    referencia_banco VARCHAR(120) NULL,
                    concepto_banco VARCHAR(255) NULL,
                    notas VARCHAR(255) NULL,
                    created_by INT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    desconciliado_by INT NULL,
                    desconciliado_at DATETIME NULL,
                    FOREIGN KEY (cuenta_bancaria_id) REFERENCES cuentas_bancarias(id) ON DELETE RESTRICT,
                    INDEX idx_ccruce_cta_estado (cuenta_bancaria_id, estado, fecha_aplicado)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            `);

            await pool.query(`
                CREATE TABLE IF NOT EXISTS conciliacion_cruce_items (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    cruce_id INT NOT NULL,
                    lado ENUM('LIBRO','BANCO') NOT NULL,
                    origen_tipo ENUM('MOV','CK','EXTRACTO') NOT NULL,
                    entidad_id INT NULL,
                    documento VARCHAR(100) NULL,
                    fecha DATE NULL,
                    concepto VARCHAR(255) NULL,
                    monto DECIMAL(14,2) NOT NULL DEFAULT 0.00,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (cruce_id) REFERENCES conciliacion_cruces(id) ON DELETE CASCADE,
                    INDEX idx_ccruce_item_cruce (cruce_id),
                    INDEX idx_ccruce_item_entidad (origen_tipo, entidad_id)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            `);

            await ensureColumn('movimientos_bancarios', 'comprobante_url', 'comprobante_url VARCHAR(500) NULL DEFAULT NULL');
            await ensureIndex('movimientos_bancarios', 'idx_mov_comprobante_url', '(comprobante_url(191))');
            await pool.query(`
                CREATE TABLE IF NOT EXISTS movimientos_bancarios_comprobantes (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    movimiento_id INT NOT NULL,
                    nombre_original VARCHAR(255) NOT NULL,
                    archivo_url VARCHAR(500) NOT NULL,
                    mime_type VARCHAR(80) NOT NULL DEFAULT 'image/webp',
                    tamano_bytes INT NOT NULL DEFAULT 0,
                    ancho INT NULL,
                    alto INT NULL,
                    nota VARCHAR(255) NULL,
                    ocr_json JSON NULL,
                    uploaded_by INT NULL,
                    uploaded_by_name VARCHAR(100) NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (movimiento_id) REFERENCES movimientos_bancarios(id) ON DELETE CASCADE,
                    INDEX idx_mbc_movimiento (movimiento_id),
                    INDEX idx_mbc_archivo_url (archivo_url(191))
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            `);
            await ensureIndex('movimientos_bancarios_comprobantes', 'idx_mbc_archivo_url', '(archivo_url(191))');

            try {
                await pool.query(`
                    CREATE TABLE IF NOT EXISTS check_format (
                        id INT AUTO_INCREMENT PRIMARY KEY,
                        name VARCHAR(100) NOT NULL,
                        banco_id INT,
                        description TEXT,
                        width DECIMAL(10,2) NOT NULL DEFAULT 152.4,
                        height DECIMAL(10,2) NOT NULL DEFAULT 69.85,
                        orientation ENUM('vertical', 'horizontal') NOT NULL DEFAULT 'horizontal',
                        margin_top DECIMAL(10,2) DEFAULT 0,
                        margin_right DECIMAL(10,2) DEFAULT 0,
                        margin_bottom DECIMAL(10,2) DEFAULT 0,
                        margin_left DECIMAL(10,2) DEFAULT 0,
                        resolution INT NOT NULL DEFAULT 96,
                        printer_name VARCHAR(255),
                        is_active BOOLEAN DEFAULT TRUE,
                        design_json JSON NOT NULL,
                        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                        UNIQUE KEY uk_name (name),
                        FOREIGN KEY (banco_id) REFERENCES bancos(id) ON DELETE SET NULL
                    )
                `);
                await pool.query(`
                    CREATE TABLE IF NOT EXISTS printer_calibration (
                        id INT AUTO_INCREMENT PRIMARY KEY,
                        printer_name VARCHAR(255) NOT NULL,
                        offset_x DECIMAL(10,2) DEFAULT 0,
                        offset_y DECIMAL(10,2) DEFAULT 0,
                        scale DECIMAL(5,2) DEFAULT 1.00,
                        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                        UNIQUE KEY uk_printer (printer_name)
                    )
                `);
            } catch (cdErr) {
                console.warn('Migration check_format/printer_calibration:', cdErr.message);
            }

            // 7. Permisos granulares de Bancos y Conciliacion
            const bancosPerms = [
                ['close_conciliacion_periodo', 'Cerrar períodos/cortes de Conciliación Bancaria'],
                ['approve_reapertura_conciliacion', 'Autorizar reapertura de períodos cerrados de Conciliación'],
                ['view_conciliacion_bancaria', 'Consultar conciliaciones bancarias (solo lectura)'],
                ['manage_conciliacion_bancaria', 'Conciliar y desconciliar movimientos bancarios'],
                ['edit_monto_conciliacion', 'Modificar montos en conciliación bancaria'],
                ['manage_cuentas', 'Gestionar cuentas bancarias'],
                ['manage_movimientos', 'Gestionar movimientos bancarios'],
                ['manage_cheques', 'Gestionar cheques bancarios'],
                ['manage_chequeras', 'Gestionar chequeras y talonarios por cuenta bancaria'],
                ['manage_conciliacion_reglas', 'Gestionar reglas de autoclasificación de conciliación'],
                ['manage_cheques_contado', 'Gestionar emisión y sincronización de cheques al contado'],
                ['manage_check_designer', 'Diseñar formatos y calibración de impresión de cheques'],
                ['/dashboard/bancos/transferencias', 'Transferencias Internas entre Cuentas'],
                ['manage_catalogos', 'Gestionar catálogos de transportistas y cisternas'],
                ['manage_precios_competencia', 'Gestionar precios de competencia y sincronización DGEHM'],
                ['manage_finanzas_asesor', 'Gestionar consultas en Asesor Financiero IA'],
                ['manage_backup_db', 'Consultar estado y verificación de respaldos OneDrive'],
                ['view_ventas', 'Consultar reportes de ventas operativas']
            ];
            for (const [bPermName, bPermDesc] of bancosPerms) {
                await pool.query('INSERT IGNORE INTO permissions (name, description) VALUES (?, ?)', [bPermName, bPermDesc]);
            }

            const [adminRolesBancos] = await pool.query(
                "SELECT id FROM roles WHERE LOWER(name) IN ('admin', 'administrator', 'administrador', 'super admin', 'superadmin', 'super administrador') OR id = 1"
            );
            const [bancosPermRows] = await pool.query(
                'SELECT id FROM permissions WHERE name IN (?)',
                [bancosPerms.map(p => p[0])]
            );
            for (const r of adminRolesBancos) {
                for (const bp of bancosPermRows) {
                    await pool.query('INSERT IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)', [r.id, bp.id]);
                }
            }

            // ADM-0025: Asignar permiso edit_monto_conciliacion al rol Asistente si tiene acceso a Conciliación Bancaria
            try {
                const [[editMontoPerm]] = await pool.query(
                    "SELECT id FROM permissions WHERE name = 'edit_monto_conciliacion' LIMIT 1"
                );
                if (editMontoPerm?.id) {
                    const [asistenteRoles] = await pool.query(
                        `SELECT DISTINCT r.id
                         FROM roles r
                         INNER JOIN role_permissions rp ON rp.role_id = r.id
                         INNER JOIN permissions p ON p.id = rp.permission_id
                         WHERE LOWER(r.name) = 'asistente'
                           AND p.name IN ('/dashboard/bancos/conciliacion', 'manage_conciliacion_bancaria')`
                    );
                    for (const ar of asistenteRoles) {
                        await pool.query(
                            'INSERT IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)',
                            [ar.id, editMontoPerm.id]
                        );
                    }
                }
            } catch (asistPermErr) {
                console.warn('Migration Asistente edit_monto_conciliacion:', asistPermErr.message);
            }
            // ADM-0026/0027/0028: Saneamiento puntual y blindaje SQL contra signos invertidos en movimientos_bancarios
            try {
                await pool.query(
                    `UPDATE movimientos_bancarios m
                     INNER JOIN tipos_remesas tr_old ON tr_old.id = m.tipo_remesa_id
                     INNER JOIN tipos_remesas tr_new ON tr_new.empresa_id = m.empresa_id AND tr_new.codigo = '02'
                     SET m.tipo_remesa_id = tr_new.id
                     WHERE m.id = 1357368 AND tr_old.codigo = '01' AND m.cargo > 0 AND m.abono = 0`
                );
                await pool.query(
                    `UPDATE movimientos_bancarios
                     SET monto = GREATEST(COALESCE(cargo, 0), COALESCE(abono, 0))
                     WHERE deleted_at IS NULL
                       AND ABS(COALESCE(monto, 0) - GREATEST(COALESCE(cargo, 0), COALESCE(abono, 0))) > 0.005`
                );

                await pool.query('DROP TRIGGER IF EXISTS trg_mov_bancarios_sign_guard_ins');
                await pool.query(
                    `CREATE TRIGGER trg_mov_bancarios_sign_guard_ins
                     BEFORE INSERT ON movimientos_bancarios
                     FOR EACH ROW
                     BEGIN
                         DECLARE v_cod VARCHAR(20) DEFAULT NULL;
                         SET NEW.cargo = COALESCE(NEW.cargo, 0);
                         SET NEW.abono = COALESCE(NEW.abono, 0);
                         SET NEW.monto = COALESCE(NEW.monto, 0);
                         IF NEW.cargo < 0 OR NEW.abono < 0 OR NEW.monto < 0 THEN
                             SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Los montos de movimiento bancario no pueden ser negativos';
                         END IF;
                         IF NEW.cargo > 0 AND NEW.abono > 0 THEN
                             SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Un movimiento bancario no puede tener cargo y abono simultaneamente';
                         END IF;
                         IF NEW.tipo_remesa_id IS NOT NULL THEN
                             SELECT codigo INTO v_cod FROM tipos_remesas WHERE id = NEW.tipo_remesa_id LIMIT 1;
                             IF UPPER(TRIM(COALESCE(v_cod, ''))) IN ('01', 'RM', '03', 'NA') AND NEW.cargo > 0 THEN
                                 SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Remesa o Nota de Abono debe registrarse en abono y no en cargo';
                             END IF;
                             IF UPPER(TRIM(COALESCE(v_cod, ''))) IN ('02', 'NC', 'CH') AND NEW.abono > 0 THEN
                                 SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Nota de Cargo o Cheque debe registrarse en cargo y no en abono';
                             END IF;
                         END IF;
                         SET NEW.monto = GREATEST(NEW.cargo, NEW.abono);
                     END`
                );

                await pool.query('DROP TRIGGER IF EXISTS trg_mov_bancarios_sign_guard_upd');
                await pool.query(
                    `CREATE TRIGGER trg_mov_bancarios_sign_guard_upd
                     BEFORE UPDATE ON movimientos_bancarios
                     FOR EACH ROW
                     BEGIN
                         DECLARE v_cod VARCHAR(20) DEFAULT NULL;
                         SET NEW.cargo = COALESCE(NEW.cargo, 0);
                         SET NEW.abono = COALESCE(NEW.abono, 0);
                         SET NEW.monto = COALESCE(NEW.monto, 0);
                         IF NEW.deleted_at IS NULL AND (
                             NEW.cargo <> COALESCE(OLD.cargo, 0) OR
                             NEW.abono <> COALESCE(OLD.abono, 0) OR
                             NEW.monto <> COALESCE(OLD.monto, 0) OR
                             NOT (NEW.tipo_remesa_id <=> OLD.tipo_remesa_id)
                         ) THEN
                             IF NEW.cargo < 0 OR NEW.abono < 0 OR NEW.monto < 0 THEN
                                 SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Los montos de movimiento bancario no pueden ser negativos';
                             END IF;
                             IF NEW.cargo > 0 AND NEW.abono > 0 THEN
                                 SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Un movimiento bancario no puede tener cargo y abono simultaneamente';
                             END IF;
                             IF NEW.tipo_remesa_id IS NOT NULL THEN
                                 SELECT codigo INTO v_cod FROM tipos_remesas WHERE id = NEW.tipo_remesa_id LIMIT 1;
                                 IF UPPER(TRIM(COALESCE(v_cod, ''))) IN ('01', 'RM', '03', 'NA') AND NEW.cargo > 0 THEN
                                     SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Remesa o Nota de Abono debe registrarse en abono y no en cargo';
                                 END IF;
                                 IF UPPER(TRIM(COALESCE(v_cod, ''))) IN ('02', 'NC', 'CH') AND NEW.abono > 0 THEN
                                     SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Nota de Cargo o Cheque debe registrarse en cargo y no en abono';
                                 END IF;
                             END IF;
                             SET NEW.monto = GREATEST(NEW.cargo, NEW.abono);
                         END IF;
                     END`
                );
            } catch (trigErr) {
                console.warn('Migration movimientos_bancarios sign guard triggers:', trigErr.message);
            }
        } catch (bancosMigErr) {
            console.error('Migration bancos integrity schema:', bancosMigErr.message);
        }

        // Migración idempotente: Correo Corporativo por usuario (IMAP/SMTP) y políticas globales
        // NOTA: Mantiene email_configs (SMTP global de alertas) 100% intacto.
        try {
            await pool.query(`
                CREATE TABLE IF NOT EXISTS user_email_accounts (
                    id VARCHAR(36) PRIMARY KEY,
                    userId INT NOT NULL,
                    email VARCHAR(150) NOT NULL UNIQUE,
                    account_label VARCHAR(80) NULL,
                    is_primary TINYINT(1) NOT NULL DEFAULT 0,
                    display_name VARCHAR(150) NULL,
                    auth_username VARCHAR(150) NULL,
                    reply_to VARCHAR(150) NULL,
                    password TEXT NOT NULL,
                    imap_host VARCHAR(150) NOT NULL,
                    imap_port INT NOT NULL DEFAULT 993,
                    imap_secure TINYINT(1) NOT NULL DEFAULT 1,
                    imap_tls_reject_unauthorized TINYINT(1) NOT NULL DEFAULT 1,
                    smtp_host VARCHAR(150) NOT NULL,
                    smtp_port INT NOT NULL DEFAULT 465,
                    smtp_secure TINYINT(1) NOT NULL DEFAULT 1,
                    smtp_tls_reject_unauthorized TINYINT(1) NOT NULL DEFAULT 1,
                    default_to VARCHAR(500) NULL,
                    default_cc VARCHAR(500) NULL,
                    default_bcc VARCHAR(500) NULL,
                    signature TEXT NULL,
                    signature_html LONGTEXT NULL,
                    preferences_json LONGTEXT NULL,
                    templates_json LONGTEXT NULL,
                    contacts_json LONGTEXT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    CONSTRAINT fk_user_email_accounts_user FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE,
                    INDEX idx_uea_user (userId),
                    INDEX idx_uea_email (email)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
            `);

            // Migración idempotente multi-cuenta (hasta 2 correos por usuario):
            // 1. Agregar account_label e is_primary si la tabla ya existía.
            // 2. Crear índice no-único idx_uea_user ANTES de eliminar cualquier índice UNIQUE sobre userId (requerido por FK InnoDB).
            // 3. Marcar como principal (is_primary = 1) la cuenta existente de usuarios sin primaria definida.
            try {
                const [ueaCols] = await pool.query('SHOW COLUMNS FROM user_email_accounts');
                const colNames = new Set((ueaCols || []).map((c) => String(c.Field || '').toLowerCase()));
                if (!colNames.has('account_label')) {
                    await pool.query('ALTER TABLE user_email_accounts ADD COLUMN account_label VARCHAR(80) NULL AFTER email');
                }
                if (!colNames.has('is_primary')) {
                    await pool.query('ALTER TABLE user_email_accounts ADD COLUMN is_primary TINYINT(1) NOT NULL DEFAULT 0 AFTER account_label');
                }
                if (!colNames.has('auth_type')) {
                    await pool.query("ALTER TABLE user_email_accounts ADD COLUMN auth_type VARCHAR(30) NOT NULL DEFAULT 'password' AFTER is_primary");
                }
                if (!colNames.has('oauth_access_token')) {
                    await pool.query('ALTER TABLE user_email_accounts ADD COLUMN oauth_access_token LONGTEXT NULL AFTER password');
                }
                if (!colNames.has('oauth_refresh_token')) {
                    await pool.query('ALTER TABLE user_email_accounts ADD COLUMN oauth_refresh_token LONGTEXT NULL AFTER oauth_access_token');
                }
                if (!colNames.has('oauth_expires_at')) {
                    await pool.query('ALTER TABLE user_email_accounts ADD COLUMN oauth_expires_at DATETIME NULL AFTER oauth_refresh_token');
                }
                if (!colNames.has('oauth_scope')) {
                    await pool.query('ALTER TABLE user_email_accounts ADD COLUMN oauth_scope VARCHAR(500) NULL AFTER oauth_expires_at');
                }

                const [ueaIndexes] = await pool.query('SHOW INDEX FROM user_email_accounts');
                const hasNonUniqueUserIdx = (ueaIndexes || []).some(
                    (idx) => String(idx.Column_name || '').toLowerCase() === 'userid' && Number(idx.Non_unique) === 1
                );
                if (!hasNonUniqueUserIdx) {
                    await pool.query('ALTER TABLE user_email_accounts ADD INDEX idx_uea_user (userId)');
                }

                const indexesByName = new Map();
                for (const idx of (ueaIndexes || [])) {
                    if (idx.Key_name === 'PRIMARY') continue;
                    if (!indexesByName.has(idx.Key_name)) {
                        indexesByName.set(idx.Key_name, { nonUnique: Number(idx.Non_unique), cols: [] });
                    }
                    indexesByName.get(idx.Key_name).cols.push(String(idx.Column_name || '').toLowerCase());
                }
                for (const [keyName, info] of indexesByName.entries()) {
                    if (info.nonUnique === 0 && info.cols.length === 1 && info.cols[0] === 'userid') {
                        const safeKey = String(keyName).replace(/`/g, '');
                        await pool.query(`ALTER TABLE user_email_accounts DROP INDEX \`${safeKey}\``);
                    }
                }

                await pool.query(`
                    UPDATE user_email_accounts a
                    INNER JOIN (
                        SELECT userId, MIN(id) AS first_id
                        FROM user_email_accounts
                        GROUP BY userId
                        HAVING MAX(is_primary) = 0
                    ) p ON p.userId = a.userId AND p.first_id = a.id
                    SET a.is_primary = 1
                `);
            } catch (multiAccMigErr) {
                console.error('Migration user_email_accounts multi-account:', multiAccMigErr.message);
            }

            await pool.query(`
                CREATE TABLE IF NOT EXISTS email_send_history (
                    id VARCHAR(36) PRIMARY KEY,
                    userId INT NULL,
                    username VARCHAR(120) NULL,
                    from_email VARCHAR(150) NULL,
                    to_emails TEXT NULL,
                    cc_emails TEXT NULL,
                    subject VARCHAR(255) NULL,
                    entity_type VARCHAR(60) NULL,
                    entity_id VARCHAR(100) NULL,
                    attachments_meta LONGTEXT NULL,
                    message_id VARCHAR(255) NULL,
                    status ENUM('SENT','FAILED') NOT NULL DEFAULT 'SENT',
                    error_message TEXT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    INDEX idx_esh_user_created (userId, created_at),
                    INDEX idx_esh_status_created (status, created_at)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
            `);

            await pool.query(`
                CREATE TABLE IF NOT EXISTS email_message_tags (
                    id BIGINT AUTO_INCREMENT PRIMARY KEY,
                    userId INT NOT NULL,
                    account_id VARCHAR(36) NOT NULL,
                    folder VARCHAR(80) NOT NULL DEFAULT 'INBOX',
                    message_uid VARCHAR(180) NOT NULL,
                    message_id VARCHAR(255) NULL,
                    tag_key VARCHAR(40) NOT NULL,
                    note VARCHAR(160) NULL,
                    subject_preview VARCHAR(200) NULL,
                    from_preview VARCHAR(150) NULL,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    UNIQUE KEY uq_emt_user_acc_folder_uid (userId, account_id, folder, message_uid),
                    INDEX idx_emt_user_acc_tag (userId, account_id, tag_key),
                    INDEX idx_emt_user_acc_folder (userId, account_id, folder),
                    CONSTRAINT fk_emt_user FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
            `);

            await pool.query(`
                CREATE TABLE IF NOT EXISTS system_config (
                    config_key VARCHAR(100) PRIMARY KEY,
                    config_value LONGTEXT NULL,
                    updated_by VARCHAR(100) NULL,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
            `);

            const personalEmailPerms = [
                ['/dashboard/correo', 'Acceso a Mi Correo Corporativo (IMAP/SMTP)'],
                ['view_email', 'Consultar bandeja y correos propios'],
                ['create_email', 'Redactar y enviar correos propios'],
                ['edit_email', 'Configurar cuenta propia y actualizar banderas de correo'],
                ['delete_email', 'Eliminar correos propios']
            ];
            const emailPerms = [
                ...personalEmailPerms,
                ['manage_email_global', 'Administrar políticas globales de correo corporativo']
            ];
            for (const [ePermName, ePermDesc] of emailPerms) {
                await pool.query('INSERT IGNORE INTO permissions (name, description) VALUES (?, ?)', [ePermName, ePermDesc]);
            }
            const [adminRolesEmail] = await pool.query(
                "SELECT id FROM roles WHERE LOWER(name) IN ('admin', 'administrator', 'administrador', 'super admin', 'superadmin', 'super administrador') OR id = 1"
            );
            const [emailPermRows] = await pool.query(
                'SELECT id, name FROM permissions WHERE name IN (?)',
                [emailPerms.map(p => p[0])]
            );
            for (const r of adminRolesEmail) {
                for (const ep of emailPermRows) {
                    await pool.query('INSERT IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)', [r.id, ep.id]);
                }
            }

            // Habilitar Mi Correo Corporativo (permisos personales) para TODOS los roles una sola vez,
            // preservando futuras revocaciones manuales que haga un administrador en Seguridad -> Permisos.
            const [allRolesSeededRows] = await pool.query(
                "SELECT config_key FROM system_config WHERE config_key = 'email_all_roles_seeded_v1' LIMIT 1"
            );
            if (!Array.isArray(allRolesSeededRows) || allRolesSeededRows.length === 0) {
                const personalPermNames = new Set(personalEmailPerms.map(p => p[0]));
                const personalPermIds = emailPermRows.filter(ep => personalPermNames.has(ep.name)).map(ep => ep.id);
                const [allRolesRows] = await pool.query('SELECT id FROM roles');
                for (const r of (allRolesRows || [])) {
                    for (const pid of personalPermIds) {
                        await pool.query('INSERT IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)', [r.id, pid]);
                    }
                }
                await pool.query(
                    "INSERT IGNORE INTO system_config (config_key, config_value, updated_by) VALUES ('email_all_roles_seeded_v1', ?, 'system')",
                    [JSON.stringify({ enabled_at: new Date().toISOString(), roles_count: (allRolesRows || []).length })]
                );
            }
        } catch (emailMigErr) {
            console.error('Migration user_email_accounts / email_send_history / system_config:', emailMigErr.message);
        }

        const migResult = await runMigrations(pool);
        if (migResult && !migResult.ok) {
            logger.error('Una o más migraciones versionadas fallaron durante initDB()', {
                errors: migResult.errors,
                applied: migResult.applied,
                skipped: migResult.skipped
            });
        }

        return pool;
    } catch (error) {
        console.error('DATABASE INITIALIZATION ERROR:', error.message);
        console.error('Hint: Ensure your database is running and accessible. Check connection details (host, user, password, database) and SSL configuration.');
        throw error; // Re-throw to ensure the application handles the failure
    }
};

const withRetry = async (fn, retries = 2) => {
    try {
        return await fn();
    } catch (err) {
        if ((err.code === 'ECONNRESET' || err.code === 'PROTOCOL_CONNECTION_LOST' || err.code === 'ETIMEDOUT') && retries > 0) {
            console.warn(`[DB] Retrying DB query due to ${err.code}...`);
            await new Promise(r => setTimeout(r, 200));
            return await withRetry(fn, retries - 1);
        }
        throw err;
    }
};

const getDb = () => {
    if (!pool) {
        pool = mysql.createPool(dbConfig);
    }
    return pool;
};

const getDbIfReady = () => (dbInitialized && pool ? pool : null);

let configCache = {
    main: { data: null, expiresAt: 0 },
    accounting: { data: null, expiresAt: 0 }
};

const closeExternalPools = async (type = null) => {
    const matchingEntries = Object.entries(externalPools).filter(([key]) => (
        !type || key.startsWith(`${type}:`)
    ));
    if (matchingEntries.length === 0) return;

    const poolsToClose = [];
    for (const [key, extPool] of matchingEntries) {
        delete externalPools[key];
        if (extPool && typeof extPool.end === 'function') {
            poolsToClose.push(extPool.end().catch(() => {}));
        }
    }
    if (poolsToClose.length > 0) {
        await Promise.allSettled(poolsToClose);
    }
};

const closeAllPools = async () => {
    await closeExternalPools();
    if (pool && typeof pool.end === 'function') {
        const currentPool = pool;
        pool = null;
        dbInitialized = false;
        await currentPool.end().catch(() => {});
    }
};

const invalidateConfigCache = (type = null) => {
    if (type && configCache[type]) {
        configCache[type] = { data: null, expiresAt: 0 };
        closeExternalPools(type).catch(() => {});
    } else {
        configCache = {
            main: { data: null, expiresAt: 0 },
            accounting: { data: null, expiresAt: 0 }
        };
        closeExternalPools().catch(() => {});
    }
};

const fetchCachedExternalConfig = async (type) => {
    const now = Date.now();
    if (configCache[type] && configCache[type].data && configCache[type].expiresAt > now) {
        return configCache[type].data;
    }
    try {
        const mainPool = getDb();
        const [rows] = await withRetry(() => mainPool.query("SELECT * FROM external_configs WHERE type = ? ORDER BY created_at DESC LIMIT 1", [type]));
        let config = (rows && rows.length > 0) ? { ...rows[0] } : null;
        if (config && config.password) {
            try {
                const { decryptConfigSecret } = require('./utils/secretCrypto');
                config.password = decryptConfigSecret(config.password);
            } catch (decErr) {
                console.warn(`Warning decrypting external_configs ${type}:`, decErr.message);
            }
        }
        configCache[type] = {
            data: config,
            expiresAt: now + 60000 // 60 segundos de caché en memoria
        };
        return config;
    } catch (err) {
        console.warn(`Warning getting external_configs ${type}:`, err.message);
        return configCache[type]?.data || null;
    }
};

const getExternalDb = async () => {
    const cachedConfig = await fetchCachedExternalConfig('main');
    const config = cachedConfig || {
        host: process.env.EXTERNAL_DB_HOST || process.env.DB_HOST || '127.0.0.1',
        user: process.env.EXTERNAL_DB_USER || process.env.DB_USER || 'root',
        password: process.env.EXTERNAL_DB_PASSWORD || process.env.DB_PASSWORD || '',
        database_name: process.env.EXTERNAL_DB_NAME || 'db_system_rrs',
        database: process.env.EXTERNAL_DB_NAME || 'db_system_rrs',
        port: parseInt(process.env.EXTERNAL_DB_PORT || process.env.DB_PORT || '3306')
    };
    const dbName = config.database_name || config.database || 'db_system_rrs';
    const poolKey = `main:${config.host}:${config.port || 3306}:${dbName}:${config.user}`;
    
    let externalDb = externalPools[poolKey];
    if (!externalDb) {
        externalDb = mysql.createPool({
            host: config.host,
            user: config.user,
            password: config.password,
            database: dbName,
            port: config.port || 3306,
            connectTimeout: 10000,
            waitForConnections: true,
            connectionLimit: 10,
            maxIdle: 5,
            idleTimeout: 30000,
            enableKeepAlive: true,
            keepAliveInitialDelay: 10000,
            timezone: 'Z'
        });
        externalPools[poolKey] = externalDb;
    }
    return externalDb;
};

const getAccountingDb = async () => {
    const cachedConfig = await fetchCachedExternalConfig('accounting');
    const config = cachedConfig || {
        host: process.env.DB_HOST || '127.0.0.1',
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASSWORD || '',
        database_name: 'db_sistema_saas',
        database: 'db_sistema_saas',
        port: parseInt(process.env.DB_PORT || '3306')
    };
    const dbName = config.database_name || config.database || 'db_sistema_saas';
    const poolKey = `accounting:${config.host}:${config.port || 3306}:${dbName}:${config.user}`;
    
    let externalDb = externalPools[poolKey];
    if (!externalDb) {
        externalDb = mysql.createPool({
            host: config.host,
            user: config.user,
            password: config.password,
            database: dbName,
            port: config.port || 3306,
            connectTimeout: 10000,
            waitForConnections: true,
            connectionLimit: 10,
            maxIdle: 5,
            idleTimeout: 30000,
            enableKeepAlive: true,
            keepAliveInitialDelay: 10000,
            timezone: 'Z'
        });
        externalPools[poolKey] = externalDb;
    }
    return externalDb;
};

/**
 * Asegura de forma idempotente la tabla task_attachments (útil en Vercel o entornos de prueba)
 */
const taskAttachmentsInitPromises = new WeakMap();
const ensureTaskAttachmentsTable = async (dbPool = null) => {
    const db = dbPool || pool;
    if (!db || typeof db.query !== 'function') return;
    if (taskAttachmentsInitPromises.has(db)) {
        return taskAttachmentsInitPromises.get(db);
    }
    const initPromise = (async () => {
        await db.query(`
            CREATE TABLE IF NOT EXISTS task_attachments (
                id INT AUTO_INCREMENT PRIMARY KEY,
                task_id INT NOT NULL,
                comment_id INT NULL,
                nombre_original VARCHAR(255) NOT NULL,
                archivo_url VARCHAR(500) NOT NULL,
                mime_type VARCHAR(80) NOT NULL DEFAULT 'image/webp',
                tamano_bytes INT NOT NULL DEFAULT 0,
                ancho INT NULL,
                alto INT NULL,
                nota VARCHAR(255) NULL,
                es_evidencia_cumplimiento TINYINT(1) NOT NULL DEFAULT 0,
                uploaded_by INT NULL,
                uploaded_by_name VARCHAR(120) NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
                FOREIGN KEY (comment_id) REFERENCES task_comments(id) ON DELETE SET NULL,
                FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL,
                INDEX idx_task_att_task (task_id),
                INDEX idx_task_att_comment (comment_id),
                INDEX idx_task_att_url (archivo_url(191))
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        `);
        try {
            const [cols] = await db.query(
                `SELECT COLUMN_NAME
                 FROM INFORMATION_SCHEMA.COLUMNS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'task_attachments'`
            );
            const colSet = new Set((cols || []).map(c => String(c.COLUMN_NAME || '').toLowerCase()));
            if (colSet.size > 0 && !colSet.has('es_evidencia_cumplimiento')) {
                await db.query('ALTER TABLE task_attachments ADD COLUMN es_evidencia_cumplimiento TINYINT(1) NOT NULL DEFAULT 0 AFTER nota');
            }
        } catch (_) {
            // Ignorar si INFORMATION_SCHEMA no está disponible en mocks
        }
    })().catch((err) => {
        taskAttachmentsInitPromises.delete(db);
        throw err;
    });
    taskAttachmentsInitPromises.set(db, initPromise);
    return initPromise;
};

/**
 * Helper para ejecutar operaciones multi-tabla dentro de una transacción gestionada
 */
const withTransaction = async (callback) => {
    const mainPool = getDb();
    if (!mainPool) throw new Error('Database pool not initialized');
    const connection = await mainPool.getConnection();
    try {
        await connection.beginTransaction();
        const result = await callback(connection);
        await connection.commit();
        return result;
    } catch (err) {
        await connection.rollback();
        throw err;
    } finally {
        connection.release();
    }
};

module.exports = { initDB, getDb, getDbIfReady, getExternalDb, getAccountingDb, withRetry, withTransaction, ensureTaskAttachmentsTable, invalidateConfigCache, closeExternalPools, closeAllPools };

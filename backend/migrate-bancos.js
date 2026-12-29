/**
 * migrate-bancos.js
 *
 * Standalone script to clean and reload bank movements and cheques
 * from the external RRS database (db_system_rrs) into SIPE Admin (db_sipe_admin).
 *
 * Usage:
 *   node backend/migrate-bancos.js
 *   node backend/migrate-bancos.js --dry-run
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const { initDB, getDb, getExternalDb, withTransaction, closeAllPools } = require('./db');
const { computeMovementFingerprint, round2 } = require('./services/bancosIntegrityService');
const { normalizeConceptText } = require('./services/conceptosPredictivosService');
const { getElSalvadorTodayYMD } = require('./utils/dateSv');

const STANDARD_REMESAS = [
    ['TR', 'TRANSFERENCIA'],
    ['RM', 'REMESA DIARIA'],
    ['NC', 'NOTA DE CARGO'],
    ['NA', 'NOTA DE ABONO'],
    ['CH', 'CHEQUE']
];

function trimOrEmpty(val) {
    if (val === null || val === undefined) return '';
    return String(val).trim();
}

function trimOrNull(val) {
    const trimmed = trimOrEmpty(val);
    return trimmed === '' ? null : trimmed;
}

function toBoolInt(val) {
    if (val === true || val === 1) return 1;
    if (val === false || val === 0 || val === null || val === undefined) return 0;
    const normalized = String(val).trim().toLowerCase();
    return ['1', 's', 'y', 'true'].includes(normalized) ? 1 : 0;
}

function isValidCalendarDate(year, month, day) {
    if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
    if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31) return false;
    const dt = new Date(Date.UTC(2000, month - 1, day));
    dt.setUTCFullYear(year);
    return dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day;
}

function parseRrsDate(val) {
    if (!val) return null;

    if (val instanceof Date) {
        if (isNaN(val.getTime())) return null;
        const year = val.getUTCFullYear();
        const month = val.getUTCMonth() + 1;
        const day = val.getUTCDate();
        if (!isValidCalendarDate(year, month, day)) return null;
        return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }

    const str = String(val).trim();
    if (!str) return null;

    let year;
    let month;
    let day;

    const isoMatch = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/);
    if (isoMatch) {
        year = Number(isoMatch[1]);
        month = Number(isoMatch[2]);
        day = Number(isoMatch[3]);
    } else {
        const dmyMatch = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
        if (!dmyMatch) return null;
        day = Number(dmyMatch[1]);
        month = Number(dmyMatch[2]);
        year = Number(dmyMatch[3]);
    }

    if (!isValidCalendarDate(year, month, day)) return null;
    return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Normalizes non-empty RRS fecha_aplicado values.
 * RRS sp_saldo_en_bancos treats any non-blank fecha_aplicado as reconciled,
 * including historical 3-digit year typos (e.g. '11/12/015') and impossible future years ('05/09/5017').
 */
function parseRrsAppliedDate(rawApplied, fallbackFechaYmd, maxValidYmd) {
    const trimmed = trimOrEmpty(rawApplied);
    if (!trimmed) {
        return { value: null, normalized: false };
    }

    const parsed = parseRrsDate(trimmed);
    const parsedYear = parsed ? Number(parsed.slice(0, 4)) : 0;
    const isFutureTypo = Boolean(
        parsed &&
        maxValidYmd &&
        parsed > maxValidYmd &&
        fallbackFechaYmd &&
        fallbackFechaYmd <= maxValidYmd
    );

    if (!parsed || parsedYear > 2100 || isFutureTypo) {
        return {
            value: fallbackFechaYmd || maxValidYmd || null,
            normalized: true
        };
    }

    return { value: parsed, normalized: false };
}

/**
 * Normalizes legacy RRS voucher flags.
 * In RRS, thousands of genuine paid cheques carry fue_noemitido = 'S' or es_reservado = 1
 * with valor > 0 and are included in sp_saldo_en_bancos / sp_saldo_en_chequera.
 */
function normalizeRrsVoucherFlags(v) {
    const chequeAnulado = toBoolInt(v?.cheque_anulado);
    const valor = round2(v?.valor || 0);
    const rawNoEmitido = toBoolInt(v?.fue_noemitido);
    const rawReservado = toBoolInt(v?.es_reservado);

    if (!chequeAnulado && valor > 0) {
        return {
            chequeAnulado: 0,
            fueNoEmitido: 0,
            esReservado: 0,
            normalizedNoEmitido: rawNoEmitido === 1,
            normalizedReservado: rawReservado === 1
        };
    }

    return {
        chequeAnulado,
        fueNoEmitido: rawNoEmitido,
        esReservado: rawReservado,
        normalizedNoEmitido: false,
        normalizedReservado: false
    };
}

/**
 * Ensures the remesa/movement type code complies with trg_mov_bancarios_sign_guard_ins.
 * Remaps rare legacy RRS reversal rows (e.g. duplicate remesa stored in RRS abono -> SIPE cargo)
 * to the sign-consistent standard code ('NC' or 'NA') so balances match RRS 1:1 with the trigger active.
 */
function resolveSignSafeRemesaCode(rawCode, sipeCargo, sipeAbono) {
    const code = trimOrEmpty(rawCode);
    const upper = code.toUpperCase();
    if (['01', 'RM', '03', 'NA'].includes(upper) && Number(sipeCargo) > 0) {
        return { code: 'NC', remapped: true };
    }
    if (['02', 'NC', 'CH'].includes(upper) && Number(sipeAbono) > 0) {
        return { code: 'NA', remapped: true };
    }
    return { code, remapped: false };
}

async function ensureMainSchema(db, logger) {
    const alterStatements = [
        ['ALTER TABLE movimientos_bancarios ADD COLUMN num_partida VARCHAR(50) AFTER tipo_remesa_id', 'ER_DUP_FIELDNAME', 'num_partida'],
        ['ALTER TABLE movimientos_bancarios ADD COLUMN fingerprint VARCHAR(64) NULL', 'ER_DUP_FIELDNAME', 'fingerprint'],
        ['ALTER TABLE cuentas_bancarias ADD COLUMN saldo_inicial DECIMAL(14,2) NOT NULL DEFAULT 0.00', 'ER_DUP_FIELDNAME', 'saldo_inicial'],
        ['ALTER TABLE cheques MODIFY COLUMN fecha DATE NULL', null, 'cheques.fecha NULL'],
        ['ALTER TABLE cuentas_bancarias ADD UNIQUE KEY uk_empresa_numero (empresa_id, numero)', 'ER_DUP_KEYNAME', 'uk_empresa_numero']
    ];

    for (const [sql, ignoreCode, label] of alterStatements) {
        try {
            await db.query(sql);
        } catch (e) {
            const isDuplicate = (ignoreCode && e.code === ignoreCode) || e.code === 'ER_DUP_ENTRY';
            if (!isDuplicate) {
                logger.warn(`  - Verificación ${label}:`, e.message);
            }
        }
    }
}

async function insertInBatches(conn, table, columns, rows, batchSize, logger, label) {
    if (rows.length === 0) return 0;

    const colList = columns.join(', ');
    const rowPlaceholder = `(${columns.map(() => '?').join(', ')})`;
    let inserted = 0;

    for (let i = 0; i < rows.length; i += batchSize) {
        const chunk = rows.slice(i, i + batchSize);
        const placeholders = chunk.map(() => rowPlaceholder).join(', ');
        const values = chunk.flat();
        await conn.query(`INSERT INTO ${table} (${colList}) VALUES ${placeholders}`, values);
        inserted += chunk.length;
        logger.log(`  Progreso: ${inserted}/${rows.length} ${label} cargados...`);
    }

    return inserted;
}

async function migrateBanks(options = {}) {
    const startTime = Date.now();
    const {
        dryRun = false,
        batchSize = 1000,
        logger = console,
        referenceDate = getElSalvadorTodayYMD()
    } = options;

    let db = options.db;
    let externalDb = options.externalDb;
    const runInTransaction = options.withTransaction || withTransaction;

    if (!db) {
        logger.log('[1/6] Inicializando conexión a base de datos principal...');
        await initDB();
        db = getDb();
        logger.log('  OK - Conectado a base de datos principal.\n');
    }

    if (!externalDb) {
        logger.log('[2/6] Conectando a base de datos externa (RRS)...');
        externalDb = await getExternalDb();
        logger.log('  OK - Conectado a base de datos RRS.\n');
    }

    logger.log(`[3/6] Leyendo datos origen desde RRS${dryRun ? ' (MODO DRY-RUN: sin escritura)' : ''}...`);
    const [extEmpresas] = await externalDb.query(
        'SELECT TRIM(id) AS id, TRIM(nombre) AS nombre FROM empresas_mayores ORDER BY nombre'
    );
    if (!extEmpresas || extEmpresas.length === 0) {
        throw new Error('RRS no devolvió registros en empresas_mayores; migración abortada sin modificar la base local.');
    }

    const [extBancos] = await externalDb.query(
        'SELECT TRIM(id) AS id, TRIM(id_empresa) AS id_empresa, TRIM(descripcion) AS descripcion FROM bancos'
    );
    const [extTiposCuenta] = await externalDb.query(
        'SELECT TRIM(id) AS id, TRIM(id_empresa) AS id_empresa, TRIM(descripcion) AS descripcion FROM tipos_cuenta_bancaria'
    );
    const [extRemesas] = await externalDb.query(
        'SELECT TRIM(id) AS id, TRIM(id_empresa) AS id_empresa, TRIM(descripcion) AS descripcion FROM tipos_remesas'
    );
    const [extCuentas] = await externalDb.query(
        'SELECT MIN(corr) AS corr, TRIM(id_empresa) AS id_empresa, TRIM(numero) AS numero, ' +
        'MAX(TRIM(nombre)) AS nombre, MAX(TRIM(cod_banco)) AS cod_banco, ' +
        'MAX(TRIM(cod_tipo)) AS cod_tipo, MAX(TRIM(cod_cta)) AS cod_cta, ' +
        'MAX(TRIM(activa)) AS activa, MAX(orden) AS orden, ' +
        'MAX(COALESCE(saldo_inicial, 0)) AS saldo_inicial ' +
        'FROM cuentas_bancarias GROUP BY TRIM(id_empresa), TRIM(numero)'
    );
    const [extMovimientos] = await externalDb.query(
        'SELECT id, TRIM(llave) AS llave, TRIM(id_empresa) AS id_empresa, TRIM(numero_cuenta) AS numero_cuenta, ' +
        'fecha, fecha_aplicado, TRIM(documento) AS documento, TRIM(concepto) AS concepto, ' +
        'monto, cargo, abono, TRIM(cod_remesa) AS cod_remesa, TRIM(cod_cta) AS cod_cta, ' +
        'TRIM(es_contabilizado) AS es_contabilizado, TRIM(num_partida) AS num_partida ' +
        'FROM movimientos_bancarios ORDER BY id'
    );
    const [extCheques] = await externalDb.query(
        'SELECT TRIM(id_empresa) AS id_empresa, TRIM(llave) AS llave, fecha, cheque_anulado, ' +
        'TRIM(numero_cuenta) AS numero_cuenta, TRIM(cheque) AS cheque, valor, TRIM(a_nombre) AS a_nombre, ' +
        'fecha_aplicado, TRIM(concepto) AS concepto, es_reservado, TRIM(es_contabilizado) AS es_contabilizado, ' +
        'es_pago_contado, TRIM(fue_noemitido) AS fue_noemitido, TRIM(num_partida) AS num_partida ' +
        'FROM vouchers ORDER BY llave'
    );

    // Bloque opcional de solo lectura sobre externalDb para catálogo de conceptos (si existe en RRS)
    const extConceptos = [];
    const seenExtConceptNorms = new Set();
    for (const sourceTable of ['catalogo_conceptos', 'conceptos']) {
        try {
            const [rows] = await externalDb.query(`SELECT * FROM ${sourceTable}`);
            if (Array.isArray(rows) && rows.length > 0) {
                for (const r of rows) {
                    const descripcion = trimOrEmpty(r?.descripcion || r?.concepto || r?.nombre).toUpperCase().slice(0, 255);
                    const descripcionNorm = normalizeConceptText(descripcion);
                    if (!descripcionNorm || seenExtConceptNorms.has(descripcionNorm)) continue;
                    seenExtConceptNorms.add(descripcionNorm);

                    const rawTipo = trimOrEmpty(r?.tipo_movimiento || r?.tipo).toUpperCase();
                    const tipoMovimiento = ['CARGO', 'ABONO', 'AMBOS'].includes(rawTipo) ? rawTipo : 'AMBOS';

                    extConceptos.push({
                        codigo: trimOrNull(r?.codigo || r?.cod_concepto || (r?.id !== undefined ? String(r.id) : null)),
                        descripcion,
                        descripcion_norm: descripcionNorm,
                        banco_codigo: trimOrNull(r?.banco_codigo || r?.cod_banco),
                        tipo_movimiento: tipoMovimiento,
                        cod_cta: trimOrNull(r?.cod_cta || r?.cuenta_contable),
                        palabras_clave: trimOrNull(r?.palabras_clave)
                    });
                }
                break;
            }
        } catch (_) {
            // Tabla opcional inexistente en db_system_rrs; continuar sin interrumpir
        }
    }

    const [[movCountRow]] = await db.query('SELECT COUNT(*) AS cnt FROM movimientos_bancarios');
    const [[chqCountRow]] = await db.query('SELECT COUNT(*) AS cnt FROM cheques');
    const before = {
        movimientos: Number(movCountRow?.cnt || 0),
        cheques: Number(chqCountRow?.cnt || 0)
    };

    logger.log(
        `  Origen RRS: ${extEmpresas.length} empresas, ${extCuentas.length} cuentas, ` +
        `${extMovimientos.length} movimientos, ${extCheques.length} cheques.`
    );
    logger.log(
        `  Estado actual local: ${before.movimientos} movimientos, ${before.cheques} cheques.\n`
    );

    if (!dryRun) {
        logger.log('[4/6] Verificando esquema y sincronizando catálogos (sin borrar catálogos locales)...');
        await ensureMainSchema(db, logger);
    } else {
        logger.log('[4/6] Simulando resolución de catálogos (dry-run)...');
    }

    // Build fallback description maps by catalog code across all companies
    const bancoDescByCode = new Map();
    for (const b of extBancos) {
        const code = trimOrEmpty(b.id);
        const desc = trimOrEmpty(b.descripcion);
        if (code && desc && !bancoDescByCode.has(code)) {
            bancoDescByCode.set(code, desc);
        }
    }

    const tipoCuentaDescByCode = new Map();
    for (const t of extTiposCuenta) {
        const code = trimOrEmpty(t.id);
        const desc = trimOrEmpty(t.descripcion);
        if (code && desc && !tipoCuentaDescByCode.has(code)) {
            tipoCuentaDescByCode.set(code, desc);
        }
    }

    const empresaMap = new Map();
    const bancoMap = new Map();
    const tipoCuentaMap = new Map();
    const remesaMap = new Map();
    const cuentaMap = new Map();
    const cuentaEntriesByNumero = new Map();
    let autoHealedCatalogs = 0;

    const registerAccountMapping = (empCode, empresaId, numero, cuentaBancariaId) => {
        const key = `${empCode}:${numero}`;
        cuentaMap.set(key, cuentaBancariaId);
        if (!cuentaEntriesByNumero.has(numero)) {
            cuentaEntriesByNumero.set(numero, []);
        }
        const entries = cuentaEntriesByNumero.get(numero);
        if (!entries.some(e => e.empCode === empCode)) {
            entries.push({ empCode, empresaId, cuentaBancariaId });
        }
    };

    if (dryRun) {
        let syntheticId = -1;
        const nextSyntheticId = () => syntheticId--;

        const [localEmpresas] = await db.query('SELECT id, TRIM(codigo) AS codigo FROM empresas');
        for (const r of localEmpresas) empresaMap.set(trimOrEmpty(r.codigo), r.id);
        for (const emp of extEmpresas) {
            const code = trimOrEmpty(emp.id);
            if (code && !empresaMap.has(code)) empresaMap.set(code, nextSyntheticId());
        }

        const [localBancos] = await db.query(
            'SELECT b.id, TRIM(e.codigo) AS emp_codigo, TRIM(b.codigo) AS codigo FROM bancos b JOIN empresas e ON b.empresa_id = e.id'
        );
        for (const r of localBancos) bancoMap.set(`${trimOrEmpty(r.emp_codigo)}:${trimOrEmpty(r.codigo)}`, r.id);
        for (const b of extBancos) {
            const key = `${trimOrEmpty(b.id_empresa)}:${trimOrEmpty(b.id)}`;
            if (empresaMap.has(trimOrEmpty(b.id_empresa)) && trimOrEmpty(b.id) && !bancoMap.has(key)) {
                bancoMap.set(key, nextSyntheticId());
            }
        }

        const [localTipos] = await db.query(
            'SELECT t.id, TRIM(e.codigo) AS emp_codigo, TRIM(t.codigo) AS codigo FROM tipos_cuenta_bancaria t JOIN empresas e ON t.empresa_id = e.id'
        );
        for (const r of localTipos) tipoCuentaMap.set(`${trimOrEmpty(r.emp_codigo)}:${trimOrEmpty(r.codigo)}`, r.id);
        for (const t of extTiposCuenta) {
            const key = `${trimOrEmpty(t.id_empresa)}:${trimOrEmpty(t.id)}`;
            if (empresaMap.has(trimOrEmpty(t.id_empresa)) && trimOrEmpty(t.id) && !tipoCuentaMap.has(key)) {
                tipoCuentaMap.set(key, nextSyntheticId());
            }
        }

        const [localRemesas] = await db.query(
            'SELECT r.id, TRIM(e.codigo) AS emp_codigo, TRIM(r.codigo) AS codigo FROM tipos_remesas r JOIN empresas e ON r.empresa_id = e.id'
        );
        for (const r of localRemesas) remesaMap.set(`${trimOrEmpty(r.emp_codigo)}:${trimOrEmpty(r.codigo)}`, r.id);
        for (const r of extRemesas) {
            const key = `${trimOrEmpty(r.id_empresa)}:${trimOrEmpty(r.id)}`;
            if (empresaMap.has(trimOrEmpty(r.id_empresa)) && trimOrEmpty(r.id) && !remesaMap.has(key)) {
                remesaMap.set(key, nextSyntheticId());
            }
        }

        const [localCuentas] = await db.query(
            'SELECT c.id, TRIM(e.codigo) AS emp_codigo, TRIM(c.numero) AS numero FROM cuentas_bancarias c JOIN empresas e ON c.empresa_id = e.id'
        );
        for (const r of localCuentas) {
            const empCode = trimOrEmpty(r.emp_codigo);
            const num = trimOrEmpty(r.numero);
            const empresaId = empresaMap.get(empCode);
            if (empCode && empresaId && num) {
                registerAccountMapping(empCode, empresaId, num, r.id);
            }
        }
        for (const c of extCuentas) {
            const empCode = trimOrEmpty(c.id_empresa);
            const num = trimOrEmpty(c.numero);
            const codBanco = trimOrEmpty(c.cod_banco);
            const codTipo = trimOrEmpty(c.cod_tipo);
            const empresaId = empresaMap.get(empCode);
            if (!empresaId || !num || !codBanco || !codTipo) continue;

            if (!bancoMap.has(`${empCode}:${codBanco}`)) {
                bancoMap.set(`${empCode}:${codBanco}`, nextSyntheticId());
                autoHealedCatalogs++;
            }
            if (!tipoCuentaMap.has(`${empCode}:${codTipo}`)) {
                tipoCuentaMap.set(`${empCode}:${codTipo}`, nextSyntheticId());
                autoHealedCatalogs++;
            }
            if (!cuentaMap.has(`${empCode}:${num}`)) {
                registerAccountMapping(empCode, empresaId, num, nextSyntheticId());
            }
        }
    } else {
        const upsertCatalog = async (table, empresaId, codigo, descripcion) => {
            await db.query(
                `INSERT INTO ${table} (empresa_id, codigo, descripcion) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE descripcion = VALUES(descripcion)`,
                [empresaId, codigo, descripcion]
            );
            const [rows] = await db.query(`SELECT id FROM ${table} WHERE empresa_id = ? AND codigo = ?`, [empresaId, codigo]);
            return rows[0].id;
        };

        for (const emp of extEmpresas) {
            const code = trimOrEmpty(emp.id);
            if (!code) continue;
            await db.query(
                'INSERT INTO empresas (codigo, nombre) VALUES (?, ?) ON DUPLICATE KEY UPDATE nombre = VALUES(nombre)',
                [code, trimOrEmpty(emp.nombre)]
            );
            const [empRows] = await db.query('SELECT id FROM empresas WHERE codigo = ?', [code]);
            if (empRows.length > 0) {
                empresaMap.set(code, empRows[0].id);
            }
        }

        for (const b of extBancos) {
            const empCode = trimOrEmpty(b.id_empresa);
            const code = trimOrEmpty(b.id);
            const empresaId = empresaMap.get(empCode);
            if (!empresaId || !code) continue;
            const id = await upsertCatalog('bancos', empresaId, code, trimOrEmpty(b.descripcion));
            bancoMap.set(`${empCode}:${code}`, id);
        }

        for (const t of extTiposCuenta) {
            const empCode = trimOrEmpty(t.id_empresa);
            const code = trimOrEmpty(t.id);
            const empresaId = empresaMap.get(empCode);
            if (!empresaId || !code) continue;
            const id = await upsertCatalog('tipos_cuenta_bancaria', empresaId, code, trimOrEmpty(t.descripcion));
            tipoCuentaMap.set(`${empCode}:${code}`, id);
        }

        for (const r of extRemesas) {
            const empCode = trimOrEmpty(r.id_empresa);
            const code = trimOrEmpty(r.id);
            const empresaId = empresaMap.get(empCode);
            if (!empresaId || !code) continue;
            const id = await upsertCatalog('tipos_remesas', empresaId, code, trimOrEmpty(r.descripcion));
            remesaMap.set(`${empCode}:${code}`, id);
        }

        for (const empresaId of empresaMap.values()) {
            for (const [stdCode, stdDesc] of STANDARD_REMESAS) {
                await db.query(
                    'INSERT IGNORE INTO tipos_remesas (empresa_id, codigo, descripcion) VALUES (?, ?, ?)',
                    [empresaId, stdCode, stdDesc]
                );
            }
        }

        const [refreshedRemesas] = await db.query(
            'SELECT r.id, TRIM(e.codigo) AS emp_codigo, TRIM(r.codigo) AS codigo FROM tipos_remesas r JOIN empresas e ON r.empresa_id = e.id'
        );
        for (const rr of refreshedRemesas) {
            remesaMap.set(`${rr.emp_codigo}:${rr.codigo}`, rr.id);
        }

        for (const c of extCuentas) {
            const empCode = trimOrEmpty(c.id_empresa);
            const numero = trimOrEmpty(c.numero);
            const codBanco = trimOrEmpty(c.cod_banco);
            const codTipo = trimOrEmpty(c.cod_tipo);
            const empresaId = empresaMap.get(empCode);
            if (!empresaId || !numero || !codBanco || !codTipo) continue;

            let bancoId = bancoMap.get(`${empCode}:${codBanco}`);
            if (!bancoId) {
                const fallbackDesc = bancoDescByCode.get(codBanco) || `BANCO ${codBanco}`;
                bancoId = await upsertCatalog('bancos', empresaId, codBanco, fallbackDesc);
                bancoMap.set(`${empCode}:${codBanco}`, bancoId);
                autoHealedCatalogs++;
            }

            let tipoCuentaId = tipoCuentaMap.get(`${empCode}:${codTipo}`);
            if (!tipoCuentaId) {
                const fallbackDesc = tipoCuentaDescByCode.get(codTipo) || `TIPO ${codTipo}`;
                tipoCuentaId = await upsertCatalog('tipos_cuenta_bancaria', empresaId, codTipo, fallbackDesc);
                tipoCuentaMap.set(`${empCode}:${codTipo}`, tipoCuentaId);
                autoHealedCatalogs++;
            }

            const activaBool = toBoolInt(c.activa);
            const saldoInicial = round2(c.saldo_inicial || 0);
            const [existingCuentaRows] = await db.query(
                'SELECT id FROM cuentas_bancarias WHERE empresa_id = ? AND TRIM(numero) = ? ORDER BY id ASC LIMIT 1',
                [empresaId, numero]
            );
            if (existingCuentaRows.length > 0) {
                const existingId = existingCuentaRows[0].id;
                await db.query(
                    'UPDATE cuentas_bancarias SET banco_id = ?, tipo_cuenta_id = ?, numero = ?, nombre = ?, cod_cta = ?, activa = ?, orden = ?, saldo_inicial = ? WHERE id = ?',
                    [bancoId, tipoCuentaId, numero, trimOrEmpty(c.nombre), trimOrNull(c.cod_cta), activaBool, Number(c.orden || 0), saldoInicial, existingId]
                );
                registerAccountMapping(empCode, empresaId, numero, existingId);
            } else {
                const [insCuenta] = await db.query(
                    'INSERT INTO cuentas_bancarias (empresa_id, banco_id, tipo_cuenta_id, numero, nombre, cod_cta, activa, orden, saldo_inicial) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
                    [empresaId, bancoId, tipoCuentaId, numero, trimOrEmpty(c.nombre), trimOrNull(c.cod_cta), activaBool, Number(c.orden || 0), saldoInicial]
                );
                registerAccountMapping(empCode, empresaId, numero, insCuenta.insertId);
            }
        }
    }

    const cuentaByNumeroMap = new Map();
    for (const [numero, entries] of cuentaEntriesByNumero.entries()) {
        if (entries.length === 1) {
            cuentaByNumeroMap.set(numero, entries[0]);
        }
    }

    const resolveAccount = (rawEmpCode, rawNumeroCuenta) => {
        const empCode = trimOrEmpty(rawEmpCode);
        const numeroCuenta = trimOrEmpty(rawNumeroCuenta);
        const empresaId = empresaMap.get(empCode);
        const cuentaBancariaId = cuentaMap.get(`${empCode}:${numeroCuenta}`);

        if (empresaId && cuentaBancariaId) {
            return { empCode, empresaId, cuentaBancariaId, rescued: false };
        }
        if (numeroCuenta) {
            const fallback = cuentaByNumeroMap.get(numeroCuenta);
            if (fallback) {
                return { ...fallback, rescued: true };
            }
        }
        return null;
    };

    logger.log(
        `  Catálogos resueltos: ${empresaMap.size} empresas, ${bancoMap.size} bancos, ` +
        `${tipoCuentaMap.size} tipos de cuenta, ${cuentaMap.size} cuentas` +
        (autoHealedCatalogs > 0 ? ` (${autoHealedCatalogs} referencias faltantes auto-completadas).` : '.') +
        '\n'
    );

    logger.log('[5/6] Validando y preparando movimientos bancarios y cheques...');
    const movRows = [];
    let movSkippedOrphan = 0;
    let movSkippedInvalidDate = 0;
    let movRescuedByAccount = 0;
    let movNormalizedAppliedDates = 0;
    let movRemappedSignType = 0;

    for (const m of extMovimientos) {
        const resolved = resolveAccount(m.id_empresa, m.numero_cuenta);
        if (!resolved) {
            movSkippedOrphan++;
            continue;
        }
        if (resolved.rescued) {
            movRescuedByAccount++;
        }

        const dbFecha = parseRrsDate(m.fecha);
        if (!dbFecha) {
            movSkippedInvalidDate++;
            continue;
        }

        const appliedRes = parseRrsAppliedDate(m.fecha_aplicado, dbFecha, referenceDate);
        if (appliedRes.normalized) {
            movNormalizedAppliedDates++;
        }
        const dbFechaAplicado = appliedRes.value;
        const documento = trimOrEmpty(m.documento);
        const concepto = trimOrEmpty(m.concepto);

        // Standardize signs from RRS bank-asset convention (+cargo / -abono)
        // to SIPE Admin bank-statement convention (+abono / -cargo)
        const sipeAbono = round2(m.cargo || 0);
        const sipeCargo = round2(m.abono || 0);
        const safeType = resolveSignSafeRemesaCode(m.cod_remesa, sipeCargo, sipeAbono);
        if (safeType.remapped) {
            movRemappedSignType++;
        }
        const remesaCode = safeType.code;
        const remesaId = remesaCode ? (remesaMap.get(`${resolved.empCode}:${remesaCode}`) ?? null) : null;
        const rawMonto = round2(m.monto || 0);
        const sipeMonto = rawMonto > 0 ? rawMonto : round2(Math.max(sipeCargo, sipeAbono));
        const fingerprint = computeMovementFingerprint({
            cuentaBancariaId: resolved.cuentaBancariaId,
            fecha: dbFecha,
            documento,
            cargo: sipeCargo,
            abono: sipeAbono,
            concepto
        });

        movRows.push([
            resolved.empresaId,
            resolved.cuentaBancariaId,
            dbFecha,
            dbFechaAplicado,
            documento,
            concepto,
            sipeMonto,
            sipeCargo,
            sipeAbono,
            remesaId,
            trimOrNull(m.cod_cta),
            toBoolInt(m.es_contabilizado),
            trimOrNull(m.num_partida),
            fingerprint
        ]);
    }

    const chequeRows = [];
    let chequeSkippedOrphan = 0;
    let chequeNullDates = 0;
    let chequeRescuedByAccount = 0;
    let normalizedNoEmitidoCount = 0;
    let normalizedReservadoCount = 0;
    let chequeNormalizedAppliedDates = 0;

    for (const v of extCheques) {
        const resolved = resolveAccount(v.id_empresa, v.numero_cuenta);
        if (!resolved) {
            chequeSkippedOrphan++;
            continue;
        }
        if (resolved.rescued) {
            chequeRescuedByAccount++;
        }

        const dbFecha = parseRrsDate(v.fecha);
        if (!dbFecha) {
            chequeNullDates++;
        }
        const appliedRes = parseRrsAppliedDate(v.fecha_aplicado, dbFecha, referenceDate);
        if (appliedRes.normalized) {
            chequeNormalizedAppliedDates++;
        }
        const dbFechaAplicado = appliedRes.value;
        const flags = normalizeRrsVoucherFlags(v);
        if (flags.normalizedNoEmitido) normalizedNoEmitidoCount++;
        if (flags.normalizedReservado) normalizedReservadoCount++;

        chequeRows.push([
            resolved.empresaId,
            resolved.cuentaBancariaId,
            trimOrNull(v.llave),
            dbFecha,
            flags.chequeAnulado,
            trimOrEmpty(v.cheque),
            round2(v.valor || 0),
            trimOrEmpty(v.a_nombre),
            dbFechaAplicado,
            trimOrEmpty(v.concepto),
            flags.esReservado,
            toBoolInt(v.es_contabilizado),
            toBoolInt(v.es_pago_contado),
            flags.fueNoEmitido,
            trimOrNull(v.num_partida)
        ]);
    }

    logger.log(
        `  Movimientos preparados: ${movRows.length} (rescatados por # cuenta: ${movRescuedByAccount}, ` +
        `fechas aplicadas normalizadas: ${movNormalizedAppliedDates}, ` +
        `remapeados por signo: ${movRemappedSignType}, ` +
        `omitidos huérfanos: ${movSkippedOrphan}, fecha inválida: ${movSkippedInvalidDate}).`
    );
    logger.log(
        `  Cheques preparados: ${chequeRows.length} (rescatados por # cuenta: ${chequeRescuedByAccount}, ` +
        `normalizados no-emitido: ${normalizedNoEmitidoCount}, reservado c/valor: ${normalizedReservadoCount}, ` +
        `fechas aplicadas normalizadas: ${chequeNormalizedAppliedDates}, ` +
        `omitidos huérfanos: ${chequeSkippedOrphan}, fecha NULL: ${chequeNullDates}).\n`
    );

    let importedConceptosCount = 0;
    if (dryRun) {
        logger.log('[6/6] Modo --dry-run activo: no se eliminaron ni insertaron registros.');
    } else {
        logger.log('[6/6] Limpiando datos actuales y recargando información dentro de transacción...');
        await runInTransaction(async (conn) => {
            await conn.query('DELETE FROM movimientos_bancarios');
            await conn.query('DELETE FROM cheques');
            logger.log('  OK - Tablas movimientos_bancarios y cheques limpiadas.');

            await insertInBatches(
                conn,
                'movimientos_bancarios',
                [
                    'empresa_id',
                    'cuenta_bancaria_id',
                    'fecha',
                    'fecha_aplicado',
                    'documento',
                    'concepto',
                    'monto',
                    'cargo',
                    'abono',
                    'tipo_remesa_id',
                    'cod_cta',
                    'es_contabilizado',
                    'num_partida',
                    'fingerprint'
                ],
                movRows,
                batchSize,
                logger,
                'movimientos'
            );

            await insertInBatches(
                conn,
                'cheques',
                [
                    'empresa_id',
                    'cuenta_bancaria_id',
                    'llave',
                    'fecha',
                    'cheque_anulado',
                    'cheque',
                    'valor',
                    'a_nombre',
                    'fecha_aplicado',
                    'concepto',
                    'es_reservado',
                    'es_contabilizado',
                    'es_pago_contado',
                    'fue_noemitido',
                    'num_partida'
                ],
                chequeRows,
                batchSize,
                logger,
                'cheques'
            );
        });

        if (extConceptos.length > 0) {
            try {
                const [existingConcepts] = await db.query(
                    'SELECT codigo, descripcion_norm FROM catalogo_conceptos'
                );
                const usedCodes = new Set();
                const usedNorms = new Set();
                let maxCodeNum = 0;

                for (const ec of (Array.isArray(existingConcepts) ? existingConcepts : [])) {
                    const cod = trimOrEmpty(ec.codigo);
                    if (cod) {
                        usedCodes.add(cod);
                        if (/^\d+$/.test(cod)) {
                            const n = parseInt(cod, 10);
                            if (n > maxCodeNum) maxCodeNum = n;
                        }
                    }
                    const norm = trimOrEmpty(ec.descripcion_norm);
                    if (norm) usedNorms.add(norm);
                }

                const newConceptRows = [];
                for (const c of extConceptos) {
                    if (usedNorms.has(c.descripcion_norm)) continue;
                    usedNorms.add(c.descripcion_norm);

                    let cod = c.codigo ? c.codigo.slice(0, 20) : '';
                    if (/^\d+$/.test(cod) && cod.length < 4) {
                        cod = cod.padStart(4, '0');
                    }
                    if (!cod || usedCodes.has(cod)) {
                        maxCodeNum += 1;
                        cod = String(maxCodeNum).padStart(4, '0');
                        while (usedCodes.has(cod)) {
                            maxCodeNum += 1;
                            cod = String(maxCodeNum).padStart(4, '0');
                        }
                    } else if (/^\d+$/.test(cod)) {
                        const n = parseInt(cod, 10);
                        if (n > maxCodeNum) maxCodeNum = n;
                    }
                    usedCodes.add(cod);

                    newConceptRows.push([
                        cod,
                        c.descripcion,
                        c.descripcion_norm,
                        c.banco_codigo,
                        c.tipo_movimiento,
                        c.cod_cta,
                        c.palabras_clave,
                        1
                    ]);
                }

                if (newConceptRows.length > 0) {
                    importedConceptosCount = await insertInBatches(
                        db,
                        'catalogo_conceptos',
                        [
                            'codigo',
                            'descripcion',
                            'descripcion_norm',
                            'banco_codigo',
                            'tipo_movimiento',
                            'cod_cta',
                            'palabras_clave',
                            'activo'
                        ],
                        newConceptRows,
                        batchSize,
                        logger,
                        'conceptos'
                    );
                }
            } catch (errConc) {
                logger.warn('  - Importación opcional de conceptos omitida:', errConc.message);
            }
        }
    }

    const elapsedMs = Date.now() - startTime;
    logger.log(`\n=== MIGRACIÓN ${dryRun ? 'DRY-RUN ' : ''}COMPLETADA EN ${(elapsedMs / 1000).toFixed(2)}s ===`);

    return {
        dryRun,
        before,
        after: {
            movimientos: dryRun ? before.movimientos : movRows.length,
            cheques: dryRun ? before.cheques : chequeRows.length
        },
        catalogs: {
            empresas: empresaMap.size,
            bancos: bancoMap.size,
            tiposCuenta: tipoCuentaMap.size,
            cuentas: cuentaMap.size,
            autoHealedCatalogs
        },
        movements: {
            source: extMovimientos.length,
            prepared: movRows.length,
            rescuedByAccount: movRescuedByAccount,
            normalizedAppliedDates: movNormalizedAppliedDates,
            remappedSignType: movRemappedSignType,
            skippedOrphan: movSkippedOrphan,
            skippedInvalidDate: movSkippedInvalidDate
        },
        cheques: {
            source: extCheques.length,
            prepared: chequeRows.length,
            rescuedByAccount: chequeRescuedByAccount,
            normalizedNoEmitido: normalizedNoEmitidoCount,
            normalizedReservado: normalizedReservadoCount,
            normalizedAppliedDates: chequeNormalizedAppliedDates,
            skippedOrphan: chequeSkippedOrphan,
            nullDates: chequeNullDates
        },
        conceptos: {
            source: extConceptos.length,
            imported: importedConceptosCount
        },
        elapsedMs
    };
}

if (require.main === module) {
    const args = process.argv.slice(2);
    const dryRun = args.includes('--dry-run');

    (async () => {
        try {
            await migrateBanks({ dryRun });
            await closeAllPools();
            process.exit(0);
        } catch (err) {
            console.error('ERROR EN MIGRACIÓN:', err.message);
            console.error(err);
            await closeAllPools().catch(() => {});
            process.exit(1);
        }
    })();
}

module.exports = {
    trimOrEmpty,
    trimOrNull,
    toBoolInt,
    parseRrsDate,
    parseRrsAppliedDate,
    normalizeRrsVoucherFlags,
    resolveSignSafeRemesaCode,
    migrateBanks
};

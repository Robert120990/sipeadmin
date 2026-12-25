const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const express = require('express');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-bloque23';

function makeRequest(server, method, reqPath, token, body) {
    return new Promise((resolve, reject) => {
        const addr = server.address();
        const data = body !== undefined ? JSON.stringify(body) : null;
        const req = http.request({
            hostname: '127.0.0.1',
            port: addr.port,
            path: reqPath,
            method,
            headers: {
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
                ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {})
            }
        }, (res) => {
            let raw = '';
            res.on('data', (chunk) => { raw += chunk; });
            res.on('end', () => {
                let json = null;
                try { json = raw ? JSON.parse(raw) : null; } catch (_) { json = raw; }
                resolve({ status: res.statusCode, body: json });
            });
        });
        req.on('error', reject);
        if (data) req.write(data);
        req.end();
    });
}

function clearModule(relPath) {
    try {
        delete require.cache[require.resolve(relPath)];
    } catch (_) { /* ignore */ }
}

test('Bloque 2A Torre de Control: todas las cuentas (>10), sobregiros, compromisos 48h reales, Radar Centinela 360°, Solar/Andelsa no-sintético y caché IA', async () => {
    const dbPath = require.resolve('../db');
    const dataPath = require.resolve('../services/telegramDataService');
    const fuelPath = require.resolve('../services/fuelIntelligence');
    const solarPath = require.resolve('../services/solarEnergyService');
    const saasPath = require.resolve('../services/sysSaasService');
    const opAuditPath = require.resolve('../services/operationalAuditService');
    const discAuditPath = require.resolve('../services/stationDiscrepancyAuditService');
    const credPath = require.resolve('../services/creditRiskService');
    const gemPath = require.resolve('../services/telegramGeminiService');

    const mockMainDb = {
        async query(sql) {
            const norm = String(sql).replace(/\s+/g, ' ').trim();
            if (norm.includes('FROM prestamos') && norm.includes('WHERE estado = \'activo\'')) {
                return [[{ numero_prestamo: 'PRE-100', descripcion: 'Hipoteca Estación', cuota_efectiva: 1200, dia_pago: 15 }]];
            }
            if (norm.includes('FROM portal_pedidos')) {
                return [[{ numero_pedido: 'PUMA-99', estacion: 'San Martín', fecha_vence: '2025-01-10', monto: 4500 }]];
            }
            if (norm.includes('FROM finanzas_planes_mantenimiento')) {
                return [[{ nombre_activo: 'Bomba #3', fecha_programada: '2026-01-01', costo_estimado: 650 }]];
            }
            if (norm.includes('FROM recordatorios_pagos_abonos')) {
                return [[{ vencimiento_id: 77, pagado: 100, tipo_op: 'CXP' }]];
            }
            if (norm.includes('FROM recordatorios_vencimientos_meta')) {
                return [[{ vencimiento_id: 77, tipo_operacion: 'CXP' }]];
            }
            return [[]];
        }
    };

    const mockAccDb = {
        async query(sql) {
            const norm = String(sql).replace(/\s+/g, ' ').trim();
            if (norm.includes('FROM purchase_quedans')) {
                return [[{ fecha_vencimiento: '2026-01-02', descripcion: 'Quedan #501', monto: 900 }]];
            }
            return [[]];
        }
    };

    const mockExtDb = {
        async query(sql) {
            const norm = String(sql).replace(/\s+/g, ' ').trim();
            if (norm.includes('FROM web_rc_recordatorios_vencimientos')) {
                return [[{ vencimiento_id: 77, fecha_vence: '2020-05-01', descripcion: 'Alquiler Terreno', monto: 600, ubicacion: 'Apopa' }]];
            }
            return [[]];
        }
    };

    const twelveAccounts = Array.from({ length: 12 }, (_, idx) => ({
        empresa: `Empresa ${idx + 1}`,
        banco: idx === 0 ? 'BAC' : 'Agrícola',
        cuenta: `CTA-${idx + 1}`,
        numero: `00${idx + 1}`,
        saldo: idx === 11 ? -450 : 1000 * (idx + 1),
        saldo_conciliado_libros: idx === 11 ? -450 : 1000 * (idx + 1),
        saldo_chequera: idx === 11 ? -450 : 1200 * (idx + 1),
        cheques_en_transito: 200,
        abonos_en_transito: 50,
        cargos_en_transito: 0
    }));

    const orig = {
        db: require.cache[dbPath],
        data: require.cache[dataPath],
        fuel: require.cache[fuelPath],
        solar: require.cache[solarPath],
        saas: require.cache[saasPath],
        opAudit: require.cache[opAuditPath],
        discAudit: require.cache[discAuditPath],
        cred: require.cache[credPath],
        gem: require.cache[gemPath]
    };

    let geminiCalls = 0;

    require.cache[dbPath] = {
        id: dbPath, filename: dbPath, loaded: true,
        exports: {
            getDb: () => mockMainDb,
            getAccountingDb: async () => mockAccDb,
            getExternalDb: async () => mockExtDb,
            withRetry: (fn) => fn()
        }
    };
    require.cache[dataPath] = {
        id: dataPath, filename: dataPath, loaded: true,
        exports: {
            getSaldosBancosData: async () => ({
                total: twelveAccounts.reduce((s, c) => s + c.saldo, 0),
                total_saldo_chequera: twelveAccounts.reduce((s, c) => s + c.saldo_chequera, 0),
                total_cheques_en_transito: 2400,
                cuentas: twelveAccounts
            })
        }
    };
    require.cache[fuelPath] = {
        id: fuelPath, filename: fuelPath, loaded: true,
        exports: {
            getTanquesAutonomia: async () => ({
                tanques: [
                    { estacion: 'San Martín', nombre_combustible: 'SUPER', estado: 'critico', horas_restantes: 14, stock_actual: 900, riesgo_real: 'emergencia_real', pedidos_retenidos_count: 0 }
                ]
            })
        }
    };
    require.cache[solarPath] = {
        id: solarPath, filename: solarPath, loaded: true,
        exports: {
            getSolarAhorroMensual: async () => ({
                totales: { ahorro_total_usd: 1850.5, generacion_total_kwh: 6420 }
            })
        }
    };
    require.cache[saasPath] = {
        id: saasPath, filename: saasPath, loaded: true,
        exports: {
            getAndelsaFinanzasResumen: async () => ({
                facturacion_total_usd: 182449,
                cartera_por_cobrar_usd: 43151.5,
                isFallback: true
            })
        }
    };
    require.cache[opAuditPath] = {
        id: opAuditPath, filename: opAuditPath, loaded: true,
        exports: {
            getAuditoriaDineroEnTransito: async () => ({
                resumen: { efectivo_en_transito_48h_usd: 3200, vales_sin_facturar_count: 4 }
            })
        }
    };
    require.cache[discAuditPath] = {
        id: discAuditPath, filename: discAuditPath, loaded: true,
        exports: {
            auditStationCloseoutsAndRemesas: async () => ({
                resumen: { cortes_pista_descuadre_count: 1, cortes_tienda_descuadre_count: 1, remesas_sin_respaldo_48h_count: 2, envios_remesa_diferencia_count: 0 }
            })
        }
    };
    require.cache[credPath] = {
        id: credPath, filename: credPath, loaded: true,
        exports: {
            getRiesgoCreditoFlotas: async () => ({
                resumen_cartera: { clientes_criticos_para_bloqueo: 3, total_saldo_vencido_usd: 9400 }
            })
        }
    };
    require.cache[gemPath] = {
        id: gemPath, filename: gemPath, loaded: true,
        exports: {
            generateWithGeminiFallback: async () => {
                geminiCalls += 1;
                return { text: 'Liquidez sólida pero atender 1 sobregiro y 2 descuadres.', modelUsed: 'gemini-2.5-flash-lite' };
            }
        }
    };

    clearModule('../services/executiveFlashService');

    try {
        const { getFlashEjecutivo } = require('../services/executiveFlashService');

        // 1. skipAi: true -> no llama Gemini
        const fastFlash = await getFlashEjecutivo({ skipAi: true });
        assert.equal(geminiCalls, 0);
        assert.equal(fastFlash.diagnostico_ia_fuente, 'fallback_local');

        // Todas las 12 cuentas completas sin truncar a 10 + sobregiro marcado
        assert.equal(fastFlash.bancos.length, 12);
        const overdraftAcc = fastFlash.bancos.find(b => b.numero === '0012');
        assert.equal(overdraftAcc.sobregiro, true);
        assert.equal(fastFlash.bancos_resumen.cuentas_sobregiro_count, 1);
        assert.equal(fastFlash.bancos_resumen.total_cheques_en_transito, 2400);

        // Compromisos reales incluyen Puma, Control de Pagos (descontando $100 abono => $500) y Mantenimiento, marcando vencido
        const cpItem = fastFlash.compromisos_48h.find(c => c.tipo === 'Control de Pagos');
        assert.ok(cpItem);
        assert.equal(cpItem.monto, 500);
        assert.equal(cpItem.vencido, true);
        assert.ok(fastFlash.compromisos_48h.some(c => c.tipo === 'Factura Puma'));
        assert.ok(fastFlash.compromisos_48h.some(c => c.tipo === 'Mantenimiento'));

        // Radar Centinela 360°
        assert.equal(fastFlash.centinela_radar.emergencias_tanques_count, 1);
        assert.equal(fastFlash.centinela_radar.cuentas_sobregiro_count, 1);
        assert.equal(fastFlash.centinela_radar.cortes_con_diferencia_count, 2);
        assert.equal(fastFlash.centinela_radar.remesas_sin_banco_count, 2);
        assert.equal(fastFlash.centinela_radar.dinero_en_transito_alerta_usd, 3200);
        assert.equal(fastFlash.centinela_radar.flotas_mora_critica_count, 3);

        // Solar & Andelsa rechaza datos fallback sintéticos ($182,449)
        assert.equal(fastFlash.energia_andelsa.solar_ahorro_mes_usd, 1850.5);
        assert.equal(fastFlash.energia_andelsa.andelsa_disponible, false);
        assert.equal(fastFlash.energia_andelsa.andelsa_facturacion_usd, 0);

        // 2. Llamada con IA -> usa Gemini y cachea en segunda invocación
        const aiFlash1 = await getFlashEjecutivo({ skipAi: false, forceRefreshAi: true });
        assert.equal(geminiCalls, 1);
        assert.equal(aiFlash1.diagnostico_ia_fuente, 'gemini');
        const aiFlash2 = await getFlashEjecutivo({ skipAi: false });
        assert.equal(geminiCalls, 1); // Servido desde caché TTL
        assert.equal(aiFlash2.diagnostico_ia_fuente, 'cache');
    } finally {
        clearModule('../services/executiveFlashService');
        const map = {
            [dbPath]: orig.db,
            [dataPath]: orig.data,
            [fuelPath]: orig.fuel,
            [solarPath]: orig.solar,
            [saasPath]: orig.saas,
            [opAuditPath]: orig.opAudit,
            [discAuditPath]: orig.discAudit,
            [credPath]: orig.cred,
            [gemPath]: orig.gem
        };
        for (const [k, v] of Object.entries(map)) {
            if (v) require.cache[k] = v; else delete require.cache[k];
        }
    }
});

test('Bloque 2B Backend Finanzas <-> Bancos: movimiento_bancario_id, bloqueo 409 en período cerrado y GET /resumen tesorería', async () => {
    const dbPath = require.resolve('../db');
    const authPath = require.resolve('../middleware/auth');
    const tDataPath = require.resolve('../services/telegramDataService');

    const closedPeriods = [{ cuenta_bancaria_id: 50, fecha_corte: '2026-03-31', estado: 'CERRADO' }];
    const loans = [
        { id: 10, empresa_id: 1, banco_id: 1, numero_prestamo: 'PRE-88', descripcion: 'Flota Cisternas', monto_original: 10000, cuota_calculada: 500, cuota_total: 500, frecuencia_pago: 'mensual', fecha_primer_pago: '2026-01-15', estado: 'activo' }
    ];
    const payments = [];
    const movimientos = [];
    let movSeq = 500;
    let paySeq = 900;

    const mockPool = {
        async query(sql, params = []) {
            const norm = String(sql).replace(/\s+/g, ' ').trim();

            if (norm.includes('ALTER TABLE prestamos_pagos')) return [{ affectedRows: 0 }];
            if (norm.includes('FROM conciliacion_periodos') && norm.includes('WHERE cuenta_bancaria_id = ?')) {
                const cid = Number(params[0]);
                const rows = closedPeriods.filter(cp => cp.cuenta_bancaria_id === cid && cp.estado === 'CERRADO');
                return [rows];
            }
            if (norm.includes('SELECT COUNT(*) AS c FROM conciliacion_periodos')) return [[{ c: 1 }]];
            if (norm.includes('SELECT COUNT(*) AS c FROM conciliacion_reaperturas_solicitudes')) return [[{ c: 2 }]];
            if (norm.includes('FROM cheques') && norm.includes('fecha_aplicado IS NULL')) {
                return [[{ id: 1, fecha: '2025-01-01', valor: 750, cheque_anulado: 0, fue_noemitido: 0, es_reservado: 0, deleted_at: null }]];
            }
            if (norm.includes('FROM cuentas_bancarias WHERE id = ?')) {
                return [[{ id: Number(params[0]), empresa_id: 1, numero: '100-200' }]];
            }
            if (norm.includes('INSERT INTO movimientos_bancarios')) {
                const id = movSeq++;
                movimientos.push({ id, cuenta_bancaria_id: params[1], fecha: params[2], cargo: params[6] });
                return [{ insertId: id, affectedRows: 1 }];
            }
            if (norm.startsWith('DELETE FROM movimientos_bancarios WHERE id = ?') || norm.startsWith('UPDATE movimientos_bancarios SET deleted_at = NOW()')) {
                const targetId = norm.startsWith('UPDATE') ? Number(params[1]) : Number(params[0]);
                const idx = movimientos.findIndex(x => x.id === targetId);
                if (idx >= 0) movimientos.splice(idx, 1);
                return [{ affectedRows: idx >= 0 ? 1 : 0 }];
            }
            if (norm.includes('FROM movimientos_bancarios WHERE id = ?')) {
                const m = movimientos.find(x => x.id === Number(params[0]));
                return [m ? [m] : []];
            }
            if (norm.includes('FROM prestamos WHERE id = ? FOR UPDATE')) {
                const l = loans.find(x => x.id === Number(params[0]));
                return [l ? [l] : []];
            }
            if (norm.includes('COALESCE(SUM(monto_capital), 0) as pagado')) {
                return [[{ pagado: payments.reduce((s, p) => s + Number(p.monto_capital || 0), 0) }]];
            }
            if (norm.startsWith('INSERT INTO prestamos_pagos')) {
                const id = paySeq++;
                const movId = params.length >= 16 ? params[15] : null;
                payments.push({ id, prestamo_id: Number(params[0]), fecha_pago: params[2], monto_capital: Number(params[5]), movimiento_bancario_id: movId, saldo_restante: 0 });
                return [{ insertId: id, affectedRows: 1 }];
            }
            if (norm.includes('SELECT id, monto_capital FROM prestamos_pagos WHERE prestamo_id = ?')) {
                return [payments.map(p => ({ id: p.id, monto_capital: p.monto_capital }))];
            }
            if (norm.startsWith('UPDATE prestamos_pagos SET saldo_restante = ?')) return [{ affectedRows: 1 }];
            if (norm.startsWith('UPDATE prestamos SET estado = ?')) return [{ affectedRows: 1 }];
            if (norm.includes('SELECT * FROM prestamos_pagos WHERE id = ? FOR UPDATE')) {
                const p = payments.find(x => x.id === Number(params[0]));
                return [p ? [p] : []];
            }
            if (norm.startsWith('DELETE FROM prestamos_pagos WHERE id = ?')) {
                const idx = payments.findIndex(x => x.id === Number(params[0]));
                if (idx >= 0) payments.splice(idx, 1);
                return [{ affectedRows: idx >= 0 ? 1 : 0 }];
            }
            if (norm.includes('COUNT(*) AS total_prestamos')) {
                return [[{ total_prestamos: 1, prestamos_activos: 1, prestamos_pagados: 0, total_monto_contratado: 10000, cuota_mensual_total: 500 }]];
            }
            if (norm.includes('AS total_capital_amortizado')) return [[{ total_capital_amortizado: 0, total_interes_pagado: 0 }]];
            if (norm.includes('AS saldo_total_activos')) return [[{ saldo_total_activos: 10000 }]];
            if (norm.includes('FROM prestamos p') && (norm.includes('GROUP BY e.id') || norm.includes('GROUP BY b.id'))) return [[]];
            if (norm.includes('FROM prestamos p') && norm.includes('WHERE p.estado = \'activo\'')) {
                return [loans.map(l => ({ ...l, empresa_nombre: 'SIPE', banco_nombre: 'BAC', saldo_actual: 10000, ultimo_pago: null }))];
            }
            return [[]];
        }
    };

    const orig = {
        db: require.cache[dbPath],
        auth: require.cache[authPath],
        tData: require.cache[tDataPath]
    };

    require.cache[dbPath] = {
        id: dbPath, filename: dbPath, loaded: true,
        exports: {
            getDb: () => mockPool,
            getExternalDb: async () => null,
            withTransaction: async (fn) => fn(mockPool)
        }
    };
    require.cache[authPath] = {
        id: authPath, filename: authPath, loaded: true,
        exports: {
            authenticateToken: (req, res, next) => {
                try {
                    req.user = jwt.verify((req.headers.authorization || '').replace('Bearer ', ''), process.env.JWT_SECRET);
                    next();
                } catch (_) {
                    res.status(401).json({ message: 'No auth' });
                }
            },
            requirePermission: () => (_req, _res, next) => next()
        }
    };
    require.cache[tDataPath] = {
        id: tDataPath, filename: tDataPath, loaded: true,
        exports: {
            getSaldosBancosData: async () => ({
                total: 25000,
                total_saldo_chequera: 26000,
                total_cheques_en_transito: 1000,
                cuentas: [{ empresa_id: 1, banco: 'BAC', saldo: 25000 }]
            })
        }
    };

    clearModule('../routes/finanzas');
    const finanzasRouter = require('../routes/finanzas');
    const app = express();
    app.use(express.json());
    app.use('/api/finanzas', finanzasRouter);
    const server = await new Promise((resolve) => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });

    try {
        const token = jwt.sign({ id: 1, role: 'admin', nombre: 'Admin' }, process.env.JWT_SECRET);

        // 1. Período cerrado hasta 2026-03-31 -> rechaza 409 sin crear pago ni movimiento
        const resClosed = await makeRequest(server, 'POST', '/api/finanzas/prestamos/10/pagos', token, {
            fecha_pago: '2026-03-20',
            monto_total: 500,
            monto_capital: 500,
            cuenta_origen_id: 50,
            registrar_en_bancos: true
        });
        assert.equal(resClosed.status, 409);
        assert.equal(movimientos.length, 0);
        assert.equal(payments.length, 0);

        // 2. Fecha posterior al cierre (2026-04-15) -> crea movimiento + pago enlazado
        const resOpen = await makeRequest(server, 'POST', '/api/finanzas/prestamos/10/pagos', token, {
            fecha_pago: '2026-04-15',
            monto_total: 500,
            monto_capital: 500,
            cuenta_origen_id: 50,
            registrar_en_bancos: true
        });
        assert.equal(resOpen.status, 201, JSON.stringify(resOpen.body));
        assert.ok(resOpen.body.movimiento_bancario_id);
        assert.equal(movimientos.length, 1);
        assert.equal(payments.length, 1);

        // 3. GET /resumen devuelve bloque tesoreria con cheques >180d y proximos_vencimientos
        const resResumen = await makeRequest(server, 'GET', '/api/finanzas/resumen', token);
        assert.equal(resResumen.status, 200);
        assert.equal(resResumen.body.tesoreria.liquidez_bancos_usd, 25000);
        assert.equal(resResumen.body.tesoreria.cheques_vencidos_180d_count, 1);
        assert.equal(resResumen.body.tesoreria.reaperturas_pendientes, 2);
        assert.ok(Array.isArray(resResumen.body.proximos_vencimientos));

        // 4. DELETE /pagos/:pagoId elimina tanto pago como movimiento bancario vinculado
        const delOk = await makeRequest(server, 'DELETE', `/api/finanzas/pagos/${resOpen.body.id}`, token);
        assert.equal(delOk.status, 200);
        assert.equal(movimientos.length, 0);
        assert.equal(payments.length, 0);
    } finally {
        server.close();
        clearModule('../routes/finanzas');
        if (orig.db) require.cache[dbPath] = orig.db; else delete require.cache[dbPath];
        if (orig.auth) require.cache[authPath] = orig.auth; else delete require.cache[authPath];
        if (orig.tData) require.cache[tDataPath] = orig.tData; else delete require.cache[tDataPath];
    }
});

test('Bloque 2B Growth Snapshot: rechaza Andelsa sintético (isFallback) y filtra liquidez_bancos por empresaId', async () => {
    const dbPath = require.resolve('../db');
    const tDataPath = require.resolve('../services/telegramDataService');
    const saasPath = require.resolve('../services/sysSaasService');
    const solarPath = require.resolve('../services/solarEnergyService');
    const consultasPath = require.resolve('../routes/consultas');

    const orig = {
        db: require.cache[dbPath],
        tData: require.cache[tDataPath],
        saas: require.cache[saasPath],
        solar: require.cache[solarPath],
        consultas: require.cache[consultasPath]
    };

    const mockDb = {
        async query(sql) {
            const norm = String(sql).replace(/\s+/g, ' ').trim();
            if (norm.includes('SELECT nombre FROM empresas')) return [[{ nombre: 'Estación Apopa' }]];
            return [[]];
        }
    };

    require.cache[dbPath] = {
        id: dbPath, filename: dbPath, loaded: true,
        exports: { getDb: () => mockDb, getExternalDb: async () => null }
    };
    require.cache[tDataPath] = {
        id: tDataPath, filename: tDataPath, loaded: true,
        exports: {
            getSaldosBancosData: async () => ({
                total: 90000,
                total_cheques_en_transito: 5000,
                cuentas: [
                    { empresa_id: 1, empresa: 'Otras', saldo: 70000, cheques_en_transito: 4000 },
                    { empresa_id: 2, empresa: 'Estación Apopa', saldo: 20000, cheques_en_transito: 1000 }
                ]
            }),
            getSaldosChequeraData: async () => ({
                total: 85000,
                cuentas: [
                    { empresa_id: 1, saldo: 66000 },
                    { empresa_id: 2, saldo: 19000 }
                ]
            })
        }
    };
    require.cache[saasPath] = {
        id: saasPath, filename: saasPath, loaded: true,
        exports: {
            getAndelsaFinanzasResumen: async () => ({
                facturacion_total_usd: 182449,
                valor_inventario_actual_usd: 81488,
                cartera_por_cobrar_usd: 43151,
                total_clientes_activos: 28,
                isFallback: true
            })
        }
    };
    require.cache[solarPath] = {
        id: solarPath, filename: solarPath, loaded: true,
        exports: {
            getSolarEstadoActual: async () => ({ potencia_total_kwp: 100, capacidad_bateria_total_kwh: 50 }),
            getSolarAhorroMensual: async () => ({ totales: { ahorro_total_usd: 900, generacion_total_kwh: 3100 } })
        }
    };
    require.cache[consultasPath] = {
        id: consultasPath, filename: consultasPath, loaded: true,
        exports: { getConsolidadoVentasData: async () => ({ estaciones: [], tiendas: [] }) }
    };

    clearModule('../services/businessGrowthAgyService');
    try {
        const growth = require('../services/businessGrowthAgyService');
        const snap = await growth.buildEnterpriseGrowthSnapshot(null, { empresaId: 2 });
        assert.equal(snap.liquidez_bancos.saldo_bancos_usd, 20000);
        assert.equal(snap.liquidez_bancos.saldo_chequera_usd, 19000);
        assert.equal(snap.liquidez_bancos.cheques_en_transito_usd, 1000);
        assert.equal(snap.andelsa.datos_reales, false);
        assert.equal(snap.andelsa.facturacion_mes_usd, 0);
    } finally {
        clearModule('../services/businessGrowthAgyService');
        const map = { [dbPath]: orig.db, [tDataPath]: orig.tData, [saasPath]: orig.saas, [solarPath]: orig.solar, [consultasPath]: orig.consultas };
        for (const [k, v] of Object.entries(map)) {
            if (v) require.cache[k] = v; else delete require.cache[k];
        }
    }
});

test('Bloque 3 Contratos Estáticos Frontend: EstrategiaNav permisos, Torre de Control, Finanzas Markdown/Bancos y eliminación de pdfDoc fantasma', () => {
    const feRoot = path.resolve(__dirname, '../../frontend/src');
    const torre = fs.readFileSync(path.join(feRoot, 'pages/EstrategiaTorreControl.jsx'), 'utf8');
    const nav = fs.readFileSync(path.join(feRoot, 'components/EstrategiaNav.jsx'), 'utf8');
    const asesor = fs.readFileSync(path.join(feRoot, 'pages/FinanzasAsesor.jsx'), 'utf8');
    const prestamos = fs.readFileSync(path.join(feRoot, 'pages/FinanzasPrestamos.jsx'), 'utf8');
    const resumen = fs.readFileSync(path.join(feRoot, 'pages/FinanzasResumen.jsx'), 'utf8');
    const inversiones = fs.readFileSync(path.join(feRoot, 'pages/FinanzasInversiones.jsx'), 'utf8');
    const mant = fs.readFileSync(path.join(feRoot, 'pages/FinanzasPlanesMantenimiento.jsx'), 'utf8');
    const flujo = fs.readFileSync(path.join(feRoot, 'pages/EstrategiaFlujoCaja.jsx'), 'utf8');
    const creditos = fs.readFileSync(path.join(feRoot, 'pages/EstrategiaCreditos.jsx'), 'utf8');

    assert.match(torre, /useConfirm/);
    assert.match(torre, /ReportPreviewModal/);
    assert.match(torre, /skip_ai/);
    assert.match(torre, /Radar Centinela 360°/);

    assert.match(nav, /hasRoutePermission/);

    assert.match(asesor, /SafeMarkdownView/);
    assert.equal(asesor.includes('Gemini 2.0 Flash'), false);

    assert.match(prestamos, /formatCuentaLabel/);
    assert.match(prestamos, /sortCuentas/);
    assert.match(prestamos, /registrar_en_bancos/);

    assert.match(flujo, /ReportPreviewModal/);
    assert.match(flujo, /mantenimiento/);
    assert.match(creditos, /ReportPreviewModal/);
    assert.match(creditos, /saldo_vencido_usd/);

    for (const src of [resumen, prestamos, inversiones, mant]) {
        assert.equal(src.includes('pdfDoc={'), false);
    }
});

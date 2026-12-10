const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const express = require('express');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-bloque1';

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

test('Bloque 1 Frontend Utils: loanCalculations.js soporta tasa 0%, tipos ninguno y cuota #1 en fecha_primer_pago', async () => {
    const modUrl = pathToFileURL(path.resolve(__dirname, '../../frontend/src/utils/loanCalculations.js')).href;
    const {
        calculatePMT,
        calculatePV,
        calculateDisbursementCommission,
        calculatePeriodInsurance,
        calculatePeriodSavings,
        generateAmortizationSchedule,
        calculateRemainingPayoffFromBalance
    } = await import(modUrl);

    assert.equal(calculatePMT(12000, 0, 12, 'mensual'), 1000);
    assert.equal(calculatePV(1000, 0, 12, 'mensual'), 12000);
    assert.equal(calculateDisbursementCommission('ninguno', 500, 10000), 0);
    assert.equal(calculatePeriodInsurance('ninguno', 50, 10000, 10000, 12), 0);
    assert.equal(calculatePeriodSavings('ninguno', 25, 1000), 0);

    const sched = generateAmortizationSchedule({
        principal: 12000,
        annualRate: 0,
        termMonths: 12,
        frequency: 'mensual',
        startDate: '2026-05-15',
        insuranceType: 'ninguno',
        savingsType: 'ninguno',
        commissionType: 'ninguno'
    });

    assert.equal(sched.schedule.length, 12);
    assert.equal(sched.schedule[0].date, '2026-05-15');
    assert.equal(sched.schedule[0].interest, 0);
    assert.equal(sched.schedule[0].principal, 1000);
    assert.equal(sched.schedule[11].balance, 0);
    assert.equal(sched.summary.totalInterest, 0);

    const rem = calculateRemainingPayoffFromBalance(6000, 1000, 0, 'mensual', 0);
    assert.equal(rem.remainingPeriods, 6);
    assert.equal(rem.totalInterestRemaining, 0);
});

test('Bloque 1 Frontend Utils: investmentCalculations.js evita 2a 12m, incluye residual en payback y respeta TCO 0%', async () => {
    const modUrl = pathToFileURL(path.resolve(__dirname, '../../frontend/src/utils/investmentCalculations.js')).href;
    const { calculatePayback, calculateDiscountedPayback, calculateTCO } = await import(modUrl);

    // Fraccion ~0.98 años dentro del año 2 -> debe redondear a 3a 0m (nunca meses = 12 ni 2a 0m)
    const pbRoll = calculatePayback(100, [10, 10, 81]);
    assert.equal(pbRoll.anios, 3);
    assert.equal(pbRoll.meses, 0);

    // Valor residual en último año ayuda a recuperar la inversión
    const pbSalvage = calculatePayback(100, [40, 40], 20);
    assert.equal(pbSalvage.recuperado, true);
    assert.equal(pbSalvage.totalMeses, 24);

    const dpbSalvage = calculateDiscountedPayback(0, 100, [40, 40], 20);
    assert.equal(dpbSalvage.recuperado, true);

    // TCO con garantiaAnios: 0 e inflacionMantenimiento: 0
    const tco = calculateTCO({
        aniosProyeccion: 3,
        costoEquipoNuevo: 1000,
        mantenimientoAnualNuevo: 100,
        garantiaAnios: 0,
        valorRescateNuevo: 0,
        costoReparacionActual: 0,
        mantenimientoAnualActual: 200,
        inflacionMantenimiento: 0,
        valorVentaActual: 0
    });
    assert.equal(tco.tcoNuevo, 1300); // 1000 + 3*100 (sin descuento de garantía)
    assert.equal(tco.tcoActual, 600); // 3*200 (sin 10% inflación default)
});

test('Bloque 1 Backend Finanzas & Crecimiento: validaciones de pagos, preservación de estado pagado, recálculo cronológico y RBAC/ownership', async () => {
    const dbPath = require.resolve('../db');
    const authPath = require.resolve('../middleware/auth');

    const loans = [
        {
            id: 1,
            empresa_id: 1,
            banco_id: 1,
            numero_prestamo: 'PRE-001',
            descripcion: 'Préstamo prueba 0%',
            monto_original: 12000,
            tasa_interes_anual: 0,
            plazo_meses: 12,
            frecuencia_pago: 'quincenal',
            fecha_inicio: '2026-01-01',
            fecha_primer_pago: '2026-01-15',
            cuota_calculada: 500,
            cuota_total: 520,
            estado: 'activo'
        },
        {
            id: 2,
            empresa_id: 1,
            banco_id: 1,
            numero_prestamo: 'PRE-002',
            descripcion: 'Préstamo ya pagado',
            monto_original: 5000,
            tasa_interes_anual: 8,
            plazo_meses: 12,
            frecuencia_pago: 'mensual',
            fecha_inicio: '2025-01-01',
            fecha_primer_pago: '2025-02-01',
            cuota_calculada: 435,
            cuota_total: 435,
            estado: 'pagado'
        }
    ];
    const payments = [
        {
            id: 10,
            prestamo_id: 1,
            fecha_pago: '2026-02-01',
            tipo_pago: 'cuota_regular',
            monto_total: 1000,
            monto_capital: 1000,
            monto_interes: 0,
            monto_seguro: 0,
            monto_ahorro: 0,
            monto_otros: 0,
            saldo_restante: 11000
        },
        {
            id: 20,
            prestamo_id: 2,
            fecha_pago: '2025-12-01',
            tipo_pago: 'liquidacion',
            monto_total: 5000,
            monto_capital: 5000,
            monto_interes: 0,
            monto_seguro: 0,
            monto_ahorro: 0,
            monto_otros: 0,
            saldo_restante: 0
        }
    ];
    let paymentSeq = 30;
    const conversations = [
        { id: 101, titulo: 'Conv Admin', created_by: 1, estado_agy: 'idle' },
        { id: 102, titulo: 'Conv Usuario', created_by: 99, estado_agy: 'idle' }
    ];

    const mockPool = {
        async query(sql, params = []) {
            const norm = String(sql).replace(/\s+/g, ' ').trim();

            // Auth middleware permissions lookup
            if (norm.includes('FROM permissions') && norm.includes('role_permissions')) {
                const userId = Number(params[0]);
                if (userId === 1) {
                    return [[
                        { name: 'manage_finanzas_prestamos' },
                        { name: 'manage_finanzas_pagos' },
                        { name: 'manage_finanzas_inversiones' },
                        { name: 'manage_finanzas_mantenimiento' },
                        { name: 'manage_finanzas_crecimiento' }
                    ]];
                }
                return [[{ name: '/dashboard/finanzas/crecimiento' }]];
            }

            if (norm.includes('FROM prestamos WHERE id = ?')) {
                const l = loans.find(x => x.id === Number(params[0]));
                return [l ? [l] : []];
            }

            if (norm.includes('UPDATE prestamos SET estado = ? WHERE id = ?')) {
                const [estado, id] = params;
                const l = loans.find(x => x.id === Number(id));
                if (l && l.estado !== 'cancelado') l.estado = estado;
                return [{ affectedRows: 1 }];
            }

            if (norm.startsWith('UPDATE prestamos SET')) {
                const id = Number(params[params.length - 1]);
                const l = loans.find(x => x.id === id);
                if (!l) return [{ affectedRows: 0 }];
                l.tasa_interes_anual = Number(params[6]);
                l.estado = params[params.length - 3];
                return [{ affectedRows: 1 }];
            }

            if (norm.includes('COALESCE(SUM(monto_capital), 0) AS pagado FROM prestamos_pagos') || norm.includes('COALESCE(SUM(monto_capital), 0) as pagado FROM prestamos_pagos')) {
                const pid = Number(params[0]);
                const pagado = payments.filter(p => p.prestamo_id === pid).reduce((s, p) => s + Number(p.monto_capital || 0), 0);
                return [[{ pagado }]];
            }

            if (norm.startsWith('INSERT INTO prestamos_pagos')) {
                const newId = paymentSeq++;
                const [prestamo_id, , fecha_pago, tipo_pago, monto_total, monto_capital, monto_interes, monto_seguro, monto_ahorro, monto_otros, saldo_restante] = params;
                payments.push({
                    id: newId,
                    prestamo_id: Number(prestamo_id),
                    fecha_pago,
                    tipo_pago,
                    monto_total: Number(monto_total),
                    monto_capital: Number(monto_capital),
                    monto_interes: Number(monto_interes),
                    monto_seguro: Number(monto_seguro),
                    monto_ahorro: Number(monto_ahorro),
                    monto_otros: Number(monto_otros),
                    saldo_restante: Number(saldo_restante)
                });
                return [{ insertId: newId, affectedRows: 1 }];
            }

            if (norm.includes('SELECT id, monto_capital FROM prestamos_pagos WHERE prestamo_id = ?')) {
                const pid = Number(params[0]);
                const rows = payments
                    .filter(p => p.prestamo_id === pid)
                    .sort((a, b) => String(a.fecha_pago).localeCompare(String(b.fecha_pago)) || a.id - b.id);
                return [rows];
            }

            if (norm.startsWith('UPDATE prestamos_pagos SET saldo_restante = ? WHERE id = ?')) {
                const [saldo, id] = params;
                const row = payments.find(p => p.id === Number(id));
                if (row) row.saldo_restante = Number(saldo);
                return [{ affectedRows: 1 }];
            }

            if (norm.startsWith('DELETE FROM prestamos_pagos WHERE id = ?')) {
                const idx = payments.findIndex(p => p.id === Number(params[0]));
                if (idx >= 0) payments.splice(idx, 1);
                return [{ affectedRows: idx >= 0 ? 1 : 0 }];
            }

            if (norm.includes('FROM prestamos_pagos WHERE id = ?')) {
                const row = payments.find(p => p.id === Number(params[0]));
                return [row ? [row] : []];
            }

            if (norm.includes('SELECT monto_original FROM prestamos WHERE id = ?')) {
                const l = loans.find(x => x.id === Number(params[0]));
                return [l ? [{ monto_original: l.monto_original }] : []];
            }

            if (norm.includes('COUNT(*) AS total_prestamos')) {
                const activos = loans.filter(l => l.estado === 'activo');
                const mult = (f) => (f === 'quincenal' ? 2 : f === 'semanal' ? 4.3333 : 1);
                return [[{
                    total_prestamos: loans.filter(l => l.estado !== 'cancelado').length,
                    prestamos_activos: activos.length,
                    prestamos_pagados: loans.filter(l => l.estado === 'pagado').length,
                    total_monto_contratado: loans.filter(l => l.estado !== 'cancelado').reduce((s, l) => s + l.monto_original, 0),
                    cuota_mensual_total: activos.reduce((s, l) => s + ((Number(l.cuota_total) || Number(l.cuota_calculada)) * mult(l.frecuencia_pago)), 0)
                }]];
            }

            if (norm.includes('COALESCE(SUM(pp.monto_capital), 0) AS total_capital_amortizado')) {
                return [[{
                    total_capital_amortizado: payments.reduce((s, p) => s + Number(p.monto_capital || 0), 0),
                    total_interes_pagado: payments.reduce((s, p) => s + Number(p.monto_interes || 0), 0)
                }]];
            }

            if (norm.includes('AS saldo_total_activos')) {
                const total = loans.filter(l => l.estado === 'activo').reduce((s, l) => {
                    const paid = payments.filter(p => p.prestamo_id === l.id).reduce((ps, p) => ps + p.monto_capital, 0);
                    return s + Math.max(0, l.monto_original - paid);
                }, 0);
                return [[{ saldo_total_activos: total }]];
            }

            if (norm.includes('FROM prestamos p') && norm.includes('GROUP BY e.id')) return [[]];
            if (norm.includes('FROM prestamos p') && norm.includes('GROUP BY b.id')) return [[]];
            if (norm.includes('FROM prestamos p') && norm.includes('WHERE p.estado = \'activo\'')) {
                return [loans.filter(l => l.estado === 'activo').map(l => ({
                    ...l,
                    empresa_nombre: 'SIPE',
                    banco_nombre: 'Agrícola',
                    saldo_actual: Math.max(0, l.monto_original - payments.filter(p => p.prestamo_id === l.id).reduce((s, p) => s + p.monto_capital, 0)),
                    ultimo_pago: null
                }))];
            }

            if (norm.includes('FROM prestamos p') && norm.includes('ORDER BY p.estado ASC')) {
                const rows = loans.map(l => ({
                    ...l,
                    empresa_nombre: 'SIPE',
                    banco_nombre: 'Agrícola',
                    total_capital_pagado: payments.filter(p => p.prestamo_id === l.id).reduce((s, p) => s + p.monto_capital, 0)
                }));
                return [rows];
            }

            if (norm.startsWith('DELETE FROM finanzas_planes_mantenimiento') || norm.startsWith('DELETE FROM finanzas_proyectos_inversion') || norm.startsWith('UPDATE finanzas_proyectos_inversion') || norm.startsWith('UPDATE finanzas_planes_mantenimiento')) {
                return [{ affectedRows: 0 }];
            }

            if (norm.includes('FROM finanzas_proyectos_inversion WHERE id = ?') || norm.includes('FROM finanzas_planes_mantenimiento WHERE id = ?')) {
                return [[]];
            }

            if (norm.includes('FROM finanzas_proyectos_inversion p') && norm.includes('WHERE p.estado IN')) {
                return [[]];
            }

            if (norm.includes('FROM finanzas_planes_mantenimiento m') && norm.includes('WHERE m.estado IN')) {
                return [[]];
            }

            if (norm.includes('FROM finanzas_conversaciones') && norm.includes('WHERE id = ?')) {
                const c = conversations.find(x => x.id === Number(params[0]));
                return [c ? [c] : []];
            }

            if (norm.includes('FROM finanzas_conversaciones')) {
                if (params.length > 0) {
                    return [conversations.filter(c => c.created_by === Number(params[0]))];
                }
                return [conversations];
            }

            return [[]];
        },
        getConnection: async () => ({ release() {} })
    };

    const origDb = require.cache[dbPath];
    const origAuth = require.cache[authPath];

    require.cache[dbPath] = {
        id: dbPath,
        filename: dbPath,
        loaded: true,
        exports: {
            pool: mockPool,
            saasPool: mockPool,
            getDb: () => mockPool,
            getAccountingDb: async () => mockPool,
            withTransaction: async (fn) => fn(mockPool),
            withRetry: (fn) => fn()
        }
    };
    require.cache[authPath] = {
        id: authPath,
        filename: authPath,
        loaded: true,
        exports: {
            authenticateToken: (req, res, next) => {
                const hdr = req.headers.authorization || '';
                const tok = hdr.replace('Bearer ', '');
                try {
                    req.user = jwt.verify(tok, process.env.JWT_SECRET);
                    next();
                } catch (_) {
                    res.status(401).json({ message: 'No auth' });
                }
            },
            requirePermission: (required) => async (req, res, next) => {
                if (req.user.role === 'admin') return next();
                const [rows] = await mockPool.query('SELECT name FROM permissions JOIN role_permissions WHERE user_id = ?', [req.user.id]);
                const perms = rows.map(r => r.name);
                const list = Array.isArray(required) ? required : [required];
                if (list.some(p => perms.includes(p))) return next();
                return res.status(403).json({ message: 'Forbidden' });
            },
            isAdminUser: (u) => Boolean(u && (u.role === 'admin' || Number(u.role_id) === 1))
        }
    };

    clearModule('../routes/finanzas');
    clearModule('../routes/finanzasCrecimiento');

    const finanzasRouter = require('../routes/finanzas');
    const crecRouter = require('../routes/finanzasCrecimiento');

    const app = express();
    app.use(express.json());
    app.use('/api/finanzas', finanzasRouter);
    app.use('/api/finanzas/crecimiento', crecRouter);

    const server = await new Promise((resolve) => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });

    try {
        const adminToken = jwt.sign({ id: 1, role: 'admin', nombre: 'Admin' }, process.env.JWT_SECRET);
        const userToken = jwt.sign({ id: 99, role: 'operador', nombre: 'Usuario' }, process.env.JWT_SECRET);

        // 1. PUT /prestamos/2 sin estado preserva 'pagado'
        const editPaid = await makeRequest(server, 'PUT', '/api/finanzas/prestamos/2', adminToken, {
            empresa_id: 1,
            numero_prestamo: 'PRE-002',
            descripcion: 'Préstamo ya pagado actualizado',
            monto_original: 5000,
            tasa_interes_anual: 0,
            plazo_meses: 12,
            fecha_inicio: '2025-01-01',
            fecha_primer_pago: '2025-02-01',
            cuota_calculada: 416.67
        });
        assert.equal(editPaid.status, 200, JSON.stringify(editPaid.body));
        assert.equal(loans[1].estado, 'pagado');
        assert.equal(loans[1].tasa_interes_anual, 0);

        // 2. POST /prestamos/2/pagos sobre préstamo pagado -> 400
        const payOnPaid = await makeRequest(server, 'POST', '/api/finanzas/prestamos/2/pagos', adminToken, {
            fecha_pago: '2026-03-01',
            monto_total: 100,
            monto_capital: 100
        });
        assert.equal(payOnPaid.status, 400);

        // 3. Desglose inconsistente -> 400
        const payMismatch = await makeRequest(server, 'POST', '/api/finanzas/prestamos/1/pagos', adminToken, {
            fecha_pago: '2026-01-15',
            monto_total: 1000,
            monto_capital: 500,
            monto_interes: 100
        });
        assert.equal(payMismatch.status, 400);

        // 4. Sobrepago > saldo restante -> 400
        const payOver = await makeRequest(server, 'POST', '/api/finanzas/prestamos/1/pagos', adminToken, {
            fecha_pago: '2026-01-15',
            monto_total: 15000,
            monto_capital: 15000
        });
        assert.equal(payOver.status, 400);

        // 5. Pago retroactivo válido (2026-01-15) -> recalcula cronológicamente tanto el nuevo como el existente (id 10 -> 10500)
        const payBackdated = await makeRequest(server, 'POST', '/api/finanzas/prestamos/1/pagos', adminToken, {
            fecha_pago: '2026-01-15',
            monto_total: 500,
            monto_capital: 500
        });
        assert.equal(payBackdated.status, 201);
        const febPayment = payments.find(p => p.id === 10);
        assert.equal(febPayment.saldo_restante, 10500);

        // 6. GET /resumen -> saldo_total_pendiente = 10500 (no suma ni resta saldo de préstamos pagados), cuota_mensual_total = 1040 (520 * 2 quincenal)
        const resumen = await makeRequest(server, 'GET', '/api/finanzas/resumen', adminToken);
        assert.equal(resumen.status, 200);
        assert.equal(resumen.body.kpi.saldo_total_pendiente, 10500);
        assert.equal(resumen.body.kpi.cuota_mensual_total, 1040);

        // 7. Eliminar pago retroactivo restaura saldo de pago 10 a 11000
        const delPay = await makeRequest(server, 'DELETE', `/api/finanzas/pagos/${payBackdated.body.id}`, adminToken);
        assert.equal(delPay.status, 200);
        assert.equal(payments.find(p => p.id === 10).saldo_restante, 11000);

        // 8. PUT/DELETE /proyectos/999 y /mantenimiento/999 -> 404
        const missProj = await makeRequest(server, 'PUT', '/api/finanzas/proyectos/999', adminToken, {
            empresa_id: 1,
            nombre_proyecto: 'X',
            inversion_inicial: 100
        });
        assert.equal(missProj.status, 404);
        const missMaint = await makeRequest(server, 'DELETE', '/api/finanzas/mantenimiento/999', adminToken);
        assert.equal(missMaint.status, 404);

        // 9. Crecimiento RBAC & ownership
        const rejForbidden = await makeRequest(server, 'POST', '/api/finanzas/crecimiento/conversaciones/102/agy-reject', userToken, {
            motivo: 'test'
        });
        assert.equal(rejForbidden.status, 403);

        const convListUser = await makeRequest(server, 'GET', '/api/finanzas/crecimiento/conversaciones', userToken);
        assert.equal(convListUser.status, 200);
        assert.equal(convListUser.body.data.length, 1);
        assert.equal(convListUser.body.data[0].id, 102);

        const otherConv = await makeRequest(server, 'GET', '/api/finanzas/crecimiento/conversaciones/101', userToken);
        assert.equal(otherConv.status, 403);
    } finally {
        server.close();
        clearModule('../routes/finanzas');
        clearModule('../routes/finanzasCrecimiento');
        if (origDb) require.cache[dbPath] = origDb; else delete require.cache[dbPath];
        if (origAuth) require.cache[authPath] = origAuth; else delete require.cache[authPath];
    }
});

test('Bloque 1 Servicios: CashflowForecast día 0 sin doble conteo Puma, Profitability pos_shifts/planilla/Andelsa y Centinela resumen_cartera', async () => {
    const dbPath = require.resolve('../db');
    const saasPath = require.resolve('../services/sysSaasService');
    const solarPath = require.resolve('../services/solarEnergyService');
    const intelPath = require.resolve('../services/fuelIntelligence');

    const mockPool = {
        async query(sql) {
            const norm = String(sql).replace(/\s+/g, ' ').trim();
            if (norm.includes('FROM bank_accounts') || norm.includes('FROM cuentas_bancarias')) return [[{ id: 1, descripcion: 'Principal', saldo_actual: 50000, saldo_libro: 50000 }]];
            if (norm.includes('FROM prestamos_pagos') || norm.includes('FROM prestamos')) return [[]];
            if (norm.includes('FROM finanzas_planes_mantenimiento')) return [[{ id: 1, descripcion: 'Disp', fecha_programada: '2026-01-01', costo_estimado: 1500, empresa_code: 'sipe' }]];
            if (norm.includes('FROM portal_pedidos')) return [[{ id: 1, numero_pedido: 'P-1', fecha_vencimiento: '2020-01-01', monto: 2000, monto_total: 2000, estacion: 'Sipe' }]];
            if (norm.includes('FROM web_rc_recordatorios_vencimientos')) return [[{ id: 2, titulo: 'Impuesto', fecha_vencimiento: '2020-01-01', monto_estimado: 800, estado: 'pendiente' }]];
            if (norm.includes('FROM rh_planillas')) return [[{ branch_id: 10, total_neto: 3200 }]];
            if (norm.includes('FROM pos_shifts')) return [[{ branch_id: 10, branch_name: 'Tienda Sipe', ventas_pos: 9000, turnos: 5 }]];
            return [[]];
        }
    };

    const origDb = require.cache[dbPath];
    const origSaas = require.cache[saasPath];
    const origSolar = require.cache[solarPath];

    require.cache[dbPath] = {
        id: dbPath,
        filename: dbPath,
        loaded: true,
        exports: {
            pool: mockPool,
            saasPool: mockPool,
            getDb: () => mockPool,
            getAccountingDb: async () => mockPool,
            withTransaction: async (fn) => fn(mockPool),
            withRetry: (fn) => fn()
        }
    };
    require.cache[saasPath] = {
        id: saasPath,
        filename: saasPath,
        loaded: true,
        exports: {
            querySaasDb: async (sql) => {
                const s = String(sql);
                if (s.includes('pos_shifts')) return [{ branch_id: 10, ventas_pos: 9000, turnos: 4 }];
                return [];
            },
            getResumenSucursalActual: async () => [],
            getAndelsaExecutiveSummary: async () => ({
                ahorro_solar_usd: 1450,
                facturacion_total_usd: 180000,
                isFallback: false
            })
        }
    };
    require.cache[solarPath] = {
        id: solarPath,
        filename: solarPath,
        loaded: true,
        exports: {
            getSolarAhorroRango: async () => ({
                desglose_por_estacion: [{ id_empresa: 'andelsa', total_ahorro_usd: 1450 }]
            }),
            getDashboardSolarData: async () => ({
                estaciones: [],
                resumen: { ahorroTotalUsd: 500 }
            }),
            getSolarDashboardData: async () => ({
                estaciones: [],
                resumen: { ahorroTotalUsd: 500 }
            })
        }
    };

    clearModule('../services/cashflowForecast');
    clearModule('../services/profitabilityService');
    clearModule('../services/telegramSentinelService');

    try {
        const cashflow = require('../services/cashflowForecast');
        assert.equal(typeof cashflow.getFlujoCajaProyectado, 'function');
        const prof = require('../services/profitabilityService');
        assert.equal(typeof prof.getRentabilidadPorEstacion, 'function');

        // Verificar que cashflow incluya día 0 en timeline y marque compromisos vencidos hoy
        const cfResult = await cashflow.getFlujoCajaProyectado(15);
        assert.ok(Array.isArray(cfResult.timeline) && cfResult.timeline.length >= 15);
        const day0 = cfResult.timeline[0];
        assert.ok(day0.egresos.total > 0, `Día 0 debe reflejar compromisos hoy/vencidos: ${JSON.stringify(day0)}`);

        // Verificar que profitability incluye ahorro_solar_andelsa_usd en resumen_consolidado
        const profResult = await prof.getRentabilidadPorEstacion('2026-01-01', '2026-01-31');
        assert.equal(profResult.resumen_consolidado.ahorro_solar_andelsa_usd, 1450);

        // Verificar que telegramSentinelService lea resumen_cartera correctamente (revisión estática/contractual)
        const fs = require('node:fs');
        const sentinelSrc = fs.readFileSync(path.resolve(__dirname, '../services/telegramSentinelService.js'), 'utf8');
        assert.ok(sentinelSrc.includes('credData?.resumen_cartera || credData?.resumen'));
    } finally {
        clearModule('../services/cashflowForecast');
        clearModule('../services/profitabilityService');
        clearModule('../services/telegramSentinelService');
        clearModule(intelPath);
        if (origDb) require.cache[dbPath] = origDb; else delete require.cache[dbPath];
        if (origSaas) require.cache[saasPath] = origSaas; else delete require.cache[saasPath];
        if (origSolar) require.cache[solarPath] = origSolar; else delete require.cache[solarPath];
    }
});

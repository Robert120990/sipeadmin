const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const fs = require('fs');
const path = require('path');

const { numberToWords, toWords } = require('../utils/numberToWords');
const { isAdminUser } = require('../middleware/auth');
const aiRouter = require('../routes/ai');
const telegramRouter = require('../routes/telegram');
const {
    registerConsultasCompetenciaRoutes,
    getValidSyncKeys,
    authenticateSyncOrAdmin
} = require('../routes/consultasCompetenciaRoutes');
const dbModule = require('../db');
const rhPlanillaService = require('../services/rhPlanillaService');

const createMockReqRes = (options = {}) => {
    const req = {
        headers: options.headers || {},
        body: options.body || {},
        query: options.query || {},
        params: options.params || {},
        user: Object.prototype.hasOwnProperty.call(options, 'user') ? options.user : null
    };
    const res = {
        statusCode: 200,
        body: null,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(payload) {
            this.body = payload;
            return this;
        }
    };
    return { req, res };
};

describe('Security & P0/P1 Fixes Suite', () => {
    describe('1. numberToWords — Corrección ortográfica y casos límite en español', () => {
        it('convierte correctamente 0, 20..29 con tildes, 100 vs 101, 120 y apócopes', () => {
            assert.strictEqual(toWords(0).trim(), 'CERO');
            assert.strictEqual(toWords(20).trim(), 'VEINTE');
            assert.strictEqual(toWords(21).trim(), 'VEINTIUNO');
            assert.strictEqual(toWords(22).trim(), 'VEINTIDÓS');
            assert.strictEqual(toWords(23).trim(), 'VEINTITRÉS');
            assert.strictEqual(toWords(26).trim(), 'VEINTISÉIS');
            assert.strictEqual(toWords(100).trim(), 'CIEN');
            assert.strictEqual(toWords(101).trim(), 'CIENTO UNO');
            assert.strictEqual(toWords(120).trim(), 'CIENTO VEINTE');

            assert.strictEqual(numberToWords(0), 'CERO DÓLARES CON 00/100 USD');
            assert.strictEqual(numberToWords(20), 'VEINTE DÓLARES CON 00/100 USD');
            assert.strictEqual(numberToWords(21), 'VEINTIUNO DÓLARES CON 00/100 USD');
            assert.strictEqual(numberToWords(22), 'VEINTIDÓS DÓLARES CON 00/100 USD');
            assert.strictEqual(numberToWords(23), 'VEINTITRÉS DÓLARES CON 00/100 USD');
            assert.strictEqual(numberToWords(26), 'VEINTISÉIS DÓLARES CON 00/100 USD');
            assert.strictEqual(numberToWords(100), 'CIEN DÓLARES CON 00/100 USD');
            assert.strictEqual(numberToWords(101), 'CIENTO UNO DÓLARES CON 00/100 USD');
            assert.strictEqual(numberToWords(120), 'CIENTO VEINTE DÓLARES CON 00/100 USD');
            assert.strictEqual(numberToWords(21000), 'VEINTIÚN MIL DÓLARES CON 00/100 USD');
            assert.strictEqual(numberToWords(100000), 'CIEN MIL DÓLARES CON 00/100 USD');
            assert.strictEqual(numberToWords(1250.75), 'MIL DOSCIENTOS CINCUENTA DÓLARES CON 75/100 USD');
            assert.strictEqual(numberToWords(100.999), 'CIENTO UNO DÓLARES CON 00/100 USD');
            assert.strictEqual(numberToWords('invalido'), '');
        });
    });

    describe('2. Segregación x-api-key y permisos en backend/routes/ai.js', () => {
        const envKeys = ['AI_GATEWAY_KEY', 'N8N_API_KEY', 'INTERNAL_API_KEY', 'PORTAL_SYNC_API_KEY', 'NODE_ENV'];
        let savedEnv = {};

        beforeEach(() => {
            savedEnv = {};
            for (const k of envKeys) {
                savedEnv[k] = process.env[k];
                delete process.env[k];
            }
        });

        afterEach(() => {
            for (const k of envKeys) {
                if (savedEnv[k] === undefined) delete process.env[k];
                else process.env[k] = savedEnv[k];
            }
        });

        it('rechaza PORTAL_SYNC_API_KEY y rechaza el literal de prueba fuera de NODE_ENV=test', () => {
            process.env.PORTAL_SYNC_API_KEY = 'portal-sync-secret';
            process.env.NODE_ENV = 'production';

            const rPortal = createMockReqRes({ headers: { 'x-api-key': 'portal-sync-secret' } });
            let calledPortal = false;
            aiRouter.authenticateAiRequest(rPortal.req, rPortal.res, () => { calledPortal = true; });
            assert.strictEqual(calledPortal, false);
            assert.strictEqual(rPortal.res.statusCode, 401);

            const rLiteralProd = createMockReqRes({ headers: { 'x-api-key': 'sipe-ai-gateway-2026' } });
            let calledProd = false;
            aiRouter.authenticateAiRequest(rLiteralProd.req, rLiteralProd.res, () => { calledProd = true; });
            assert.strictEqual(calledProd, false);
            assert.strictEqual(rLiteralProd.res.statusCode, 401);

            process.env.NODE_ENV = 'development';
            const rLiteralDev = createMockReqRes({ headers: { 'x-api-key': 'sipe-ai-gateway-2026' } });
            let calledDev = false;
            aiRouter.authenticateAiRequest(rLiteralDev.req, rLiteralDev.res, () => { calledDev = true; });
            assert.strictEqual(calledDev, false);
            assert.strictEqual(rLiteralDev.res.statusCode, 401);
        });

        it('acepta AI_GATEWAY_KEY, N8N_API_KEY, INTERNAL_API_KEY y literal en NODE_ENV=test con principal acotado (sin role_id: 1)', () => {
            process.env.AI_GATEWAY_KEY = 'key-ai';
            process.env.N8N_API_KEY = 'key-n8n';
            process.env.INTERNAL_API_KEY = 'key-internal';
            process.env.NODE_ENV = 'test';

            for (const validKey of ['key-ai', 'key-n8n', 'key-internal', 'sipe-ai-gateway-2026']) {
                const { req, res } = createMockReqRes({ headers: { 'x-api-key': validKey } });
                let nextCalled = false;
                aiRouter.authenticateAiRequest(req, res, () => { nextCalled = true; });
                assert.strictEqual(nextCalled, true, `Debe aceptar ${validKey}`);
                assert.deepStrictEqual(req.user, {
                    id: 0,
                    username: 'ai-gateway-agent',
                    role_name: 'ServiceAgent',
                    role: 'ServiceAgent',
                    role_id: 0,
                    isApiKey: true,
                    apiKeyScope: 'ai_gateway'
                });
                assert.strictEqual(isAdminUser(req.user), false);
            }
        });

        it('elimina /dashboard/consultas/ia-asistente de PERMS_ANDELSA, PERMS_VENTAS_OPERACIONES y PERMS_PRECIOS_COMPETENCIA', () => {
            assert.strictEqual(aiRouter.PERMS_ANDELSA.includes('/dashboard/consultas/ia-asistente'), false);
            assert.strictEqual(aiRouter.PERMS_VENTAS_OPERACIONES.includes('/dashboard/consultas/ia-asistente'), false);
            assert.strictEqual(aiRouter.PERMS_PRECIOS_COMPETENCIA.includes('/dashboard/consultas/ia-asistente'), false);
        });

        it('bloquea con 403 al usuario que solo posee /dashboard/consultas/ia-asistente en dominios protegidos', async () => {
            const chatOnlyUser = {
                id: 42,
                username: 'solo-chat',
                role_id: 5,
                role_name: 'Operador',
                permissions: ['/dashboard/consultas/ia-asistente']
            };

            const domainQueries = [
                'Resumen financiero de Andelsa',
                '¿Cuál estación vendió más ayer?',
                'Ahorro solar de ayer en Andelsa',
                'Revisar los precios de la competencia',
                'Saldos en bancos',
                'Saldos en chequera',
                'Alertas de cierres de ayer',
                'Hola buenos días'
            ];

            for (const query of domainQueries) {
                const { req, res } = createMockReqRes({
                    user: chatOnlyUser,
                    body: { query }
                });
                await aiRouter.handleAiQuery(req, res);
                assert.strictEqual(res.statusCode, 403, `La consulta "${query}" debió retornar 403`);
                assert.strictEqual(res.body.ok, false);
            }
        });

        it('permite /query, /schema-context, /webhooks/trigger y guard de /solar-andelsa/dashboard para principal ai_gateway, pero rechaza otros apiKeyScope', async () => {
            const aiScopedUser = {
                id: 0,
                username: 'ai-gateway-agent',
                role_name: 'ServiceAgent',
                role: 'ServiceAgent',
                role_id: 0,
                isApiKey: true,
                apiKeyScope: 'ai_gateway'
            };

            // 1. requireSchemaContextPerm con ai_gateway vs otro scope
            const scAllowed = createMockReqRes({ user: aiScopedUser });
            let scNext = false;
            aiRouter.requireSchemaContextPerm(scAllowed.req, scAllowed.res, () => { scNext = true; });
            assert.strictEqual(scNext, true);

            const scForeign = createMockReqRes({
                user: { id: 0, username: 'sync', role_id: 0, isApiKey: true, apiKeyScope: 'competencia_sync', permissions: [] }
            });
            let scForeignNext = false;
            aiRouter.requireSchemaContextPerm(scForeign.req, scForeign.res, () => { scForeignNext = true; });
            assert.strictEqual(scForeignNext, false);
            assert.strictEqual(scForeign.res.statusCode, 403);

            // 2. /query con ai_gateway
            const qRes = createMockReqRes({ user: aiScopedUser, body: { query: 'Resumen financiero de Andelsa' } });
            await aiRouter.handleAiQuery(qRes.req, qRes.res);
            assert.strictEqual(qRes.res.statusCode, 200);
            assert.strictEqual(qRes.res.body.ok, true);

            // 3. /webhooks/trigger con ai_gateway
            const whRes = createMockReqRes({
                user: aiScopedUser,
                body: { event: 'custom_alert', title: 'Test', message: 'Mensaje', customUsers: [] }
            });
            await aiRouter.handleWebhooksTrigger(whRes.req, whRes.res);
            assert.strictEqual(whRes.res.statusCode, 200);
            assert.strictEqual(whRes.res.body.ok, true);

            // 4. Guard de /solar-andelsa/dashboard con ai_gateway
            const solarLayer = aiRouter.stack.find(s => s.route?.path === '/solar-andelsa/dashboard' && s.route?.methods?.get);
            assert.ok(solarLayer);
            const permMw = solarLayer.route.stack[1].handle;
            const sdRes = createMockReqRes({ user: aiScopedUser });
            let sdNext = false;
            permMw(sdRes.req, sdRes.res, () => { sdNext = true; });
            assert.strictEqual(sdNext, true);
        });
    });

    describe('3. Segregación x-api-key en backend/routes/consultasCompetenciaRoutes.js', () => {
        const envKeys = [
            'COMPETENCIA_SYNC_API_KEY',
            'N8N_API_KEY',
            'SYNC_API_KEY',
            'INTERNAL_API_KEY',
            'PORTAL_SYNC_API_KEY',
            'TELEGRAM_API_KEY',
            'TELEGRAM_BROADCAST_KEY',
            'NODE_ENV'
        ];
        let savedEnv = {};

        beforeEach(() => {
            savedEnv = {};
            for (const k of envKeys) {
                savedEnv[k] = process.env[k];
                delete process.env[k];
            }
        });

        afterEach(() => {
            for (const k of envKeys) {
                if (savedEnv[k] === undefined) delete process.env[k];
                else process.env[k] = savedEnv[k];
            }
        });

        it('rechaza PORTAL_SYNC_API_KEY, TELEGRAM_API_KEY, TELEGRAM_BROADCAST_KEY y token literal fuera de test', () => {
            process.env.PORTAL_SYNC_API_KEY = 'portal-key';
            process.env.TELEGRAM_API_KEY = 'tg-key';
            process.env.TELEGRAM_BROADCAST_KEY = 'tg-bcast-key';
            process.env.NODE_ENV = 'production';

            assert.deepStrictEqual(getValidSyncKeys(), []);

            for (const badKey of ['portal-key', 'tg-key', 'tg-bcast-key', 'sipe_orchestrator_2026_secure_token']) {
                const { req, res } = createMockReqRes({ headers: { 'x-api-key': badKey } });
                let nextCalled = false;
                authenticateSyncOrAdmin(req, res, () => { nextCalled = true; });
                assert.strictEqual(nextCalled, false, `No debe aceptar ${badKey}`);
                assert.strictEqual(res.statusCode, 401);
            }
        });

        it('acepta claves autorizadas y asigna principal SyncService sin role_id: 1 ni Administrator/admin', () => {
            process.env.COMPETENCIA_SYNC_API_KEY = 'comp-key';
            process.env.N8N_API_KEY = 'n8n-key';
            process.env.SYNC_API_KEY = 'sync-key';
            process.env.INTERNAL_API_KEY = 'int-key';
            process.env.NODE_ENV = 'test';

            for (const goodKey of ['comp-key', 'n8n-key', 'sync-key', 'int-key', 'sipe_orchestrator_2026_secure_token']) {
                const { req, res } = createMockReqRes({ headers: { 'x-api-key': goodKey } });
                let nextCalled = false;
                authenticateSyncOrAdmin(req, res, () => { nextCalled = true; });
                assert.strictEqual(nextCalled, true, `Debe aceptar ${goodKey}`);
                assert.deepStrictEqual(req.user, {
                    id: 0,
                    username: 'remote-orchestrator-169',
                    role_name: 'SyncService',
                    role_id: 0,
                    isApiKey: true,
                    apiKeyScope: 'competencia_sync',
                    permissions: ['manage_precios_competencia', '/dashboard/consultas/estaciones/precios-competencia']
                });
                assert.strictEqual(isAdminUser(req.user), false);
                assert.strictEqual(req.user.permissions.includes('admin'), false);
            }
        });

        it('el middleware inline de GET /consultas/estaciones/precios-competencia/estaciones tampoco asigna role_id: 1 ni admin', () => {
            process.env.COMPETENCIA_SYNC_API_KEY = 'comp-key-est';
            const router = express.Router();
            registerConsultasCompetenciaRoutes(router, { getPreciosEstacionData: async () => ({}) });

            const layer = router.stack.find(
                s => s.route?.path === '/consultas/estaciones/precios-competencia/estaciones' && s.route?.methods?.get
            );
            assert.ok(layer);
            const authMw = layer.route.stack[0].handle;

            const { req, res } = createMockReqRes({ headers: { 'x-api-key': 'comp-key-est' } });
            let nextCalled = false;
            authMw(req, res, () => { nextCalled = true; });
            assert.strictEqual(nextCalled, true);
            assert.strictEqual(req.user.role_id, 0);
            assert.strictEqual(req.user.role_name, 'SyncService');
            assert.strictEqual(req.user.apiKeyScope, 'competencia_sync');
            assert.strictEqual(isAdminUser(req.user), false);
            assert.strictEqual(req.user.permissions.includes('admin'), false);
        });
    });

    describe('4. Segregación x-api-key en backend/routes/telegram.js', () => {
        const envKeys = ['TELEGRAM_API_KEY', 'TELEGRAM_BROADCAST_KEY', 'N8N_API_KEY', 'INTERNAL_API_KEY', 'PORTAL_SYNC_API_KEY', 'AI_GATEWAY_KEY'];
        let savedEnv = {};

        beforeEach(() => {
            savedEnv = {};
            for (const k of envKeys) {
                savedEnv[k] = process.env[k];
                delete process.env[k];
            }
        });

        afterEach(() => {
            for (const k of envKeys) {
                if (savedEnv[k] === undefined) delete process.env[k];
                else process.env[k] = savedEnv[k];
            }
        });

        it('authenticateN8nOrAdmin acepta claves de Telegram/n8n/internal sin role_id: 1 ni Administrator y rechaza claves de otros servicios', () => {
            process.env.TELEGRAM_API_KEY = 'tg-api-key';
            process.env.TELEGRAM_BROADCAST_KEY = 'tg-bcast-key';
            process.env.N8N_API_KEY = 'tg-n8n-key';
            process.env.INTERNAL_API_KEY = 'tg-int-key';
            process.env.PORTAL_SYNC_API_KEY = 'portal-only-key';
            process.env.AI_GATEWAY_KEY = 'ai-only-key';

            for (const goodKey of ['tg-api-key', 'tg-bcast-key', 'tg-n8n-key', 'tg-int-key']) {
                const { req, res } = createMockReqRes({ headers: { 'x-api-key': goodKey } });
                let nextCalled = false;
                telegramRouter.authenticateN8nOrAdmin(req, res, () => { nextCalled = true; });
                assert.strictEqual(nextCalled, true);
                assert.deepStrictEqual(req.user, {
                    id: 0,
                    username: 'n8n-orchestrator',
                    role_name: 'TelegramAutomation',
                    role_id: 0,
                    isApiKey: true,
                    apiKeyScope: 'telegram_automation',
                    permissions: ['/dashboard/seguridad/telegram', 'manage_telegram']
                });
                assert.strictEqual(isAdminUser(req.user), false);
            }

            for (const badKey of ['portal-only-key', 'ai-only-key']) {
                const { req, res } = createMockReqRes({ headers: { 'x-api-key': badKey } });
                let nextCalled = false;
                telegramRouter.authenticateN8nOrAdmin(req, res, () => { nextCalled = true; });
                assert.strictEqual(nextCalled, false);
                assert.strictEqual(res.statusCode, 401);
            }
        });

        it('telegram.js no asigna role_id: 1 ni Administrator en ningún bloque de autenticación por API key', () => {
            const src = fs.readFileSync(path.resolve(__dirname, '../routes/telegram.js'), 'utf8');
            assert.strictEqual(/req\.user\s*=\s*\{[^}]*role_id\s*:\s*1/s.test(src), false);
            assert.strictEqual(/req\.user\s*=\s*\{[^}]*role_name\s*:\s*['"]Administrator['"]/s.test(src), false);
        });
    });

    describe('5. Sanitización CWE-1236 y reversión en backend/services/rhPlanillaService.js', () => {
        let origGetAccountingDb;
        let origGetDb;
        let origWithTransaction;
        let origWithRetry;

        beforeEach(() => {
            origGetAccountingDb = dbModule.getAccountingDb;
            origGetDb = dbModule.getDb;
            origWithTransaction = dbModule.withTransaction;
            origWithRetry = dbModule.withRetry;
        });

        afterEach(() => {
            dbModule.getAccountingDb = origGetAccountingDb;
            dbModule.getDb = origGetDb;
            dbModule.withTransaction = origWithTransaction;
            dbModule.withRetry = origWithRetry;
        });

        it('exportBancario neutraliza prefijos =, +, -, @, \\t y \\r en nombre y cuenta preservando formato ="..." para cuentas limpias', async () => {
            dbModule.withRetry = async (fn) => fn();
            dbModule.getAccountingDb = async () => ({
                query: async (sql) => {
                    if (sql.includes('FROM rh_planillas p')) {
                        return [[
                            {
                                id: 1,
                                empleado_id: 101,
                                empleado_codigo: 'E01',
                                empleado_nombres: 'Juan',
                                empleado_apellidos: 'Pérez',
                                cuenta_planillera: '0012345678',
                                monto_recibir: 500.25,
                                ingresos_total: 500.25,
                                descuentos_total: 0,
                                dias_trabajados: 15
                            },
                            {
                                id: 2,
                                empleado_id: 102,
                                empleado_codigo: 'E02',
                                empleado_nombres: '=CMD("calc")',
                                empleado_apellidos: 'Malicioso',
                                cuenta_planillera: '=1+1',
                                monto_recibir: 100.00,
                                ingresos_total: 100.00,
                                descuentos_total: 0,
                                dias_trabajados: 15
                            },
                            {
                                id: 3,
                                empleado_id: 103,
                                empleado_codigo: 'E03',
                                empleado_nombres: '+SUM(A1)',
                                empleado_apellidos: 'Uno',
                                cuenta_planillera: '-2+3',
                                monto_recibir: 200.00,
                                ingresos_total: 200.00,
                                descuentos_total: 0,
                                dias_trabajados: 15
                            },
                            {
                                id: 4,
                                empleado_id: 104,
                                empleado_codigo: 'E04',
                                empleado_nombres: '@HYPERLINK',
                                empleado_apellidos: 'Dos',
                                cuenta_planillera: '\t=EVIL()',
                                monto_recibir: 300.00,
                                ingresos_total: 300.00,
                                descuentos_total: 0,
                                dias_trabajados: 15
                            },
                            {
                                id: 5,
                                empleado_id: 105,
                                empleado_codigo: 'E05',
                                empleado_nombres: '\r=IMPORTXML',
                                empleado_apellidos: 'Tres',
                                cuenta_planillera: '\r+CMD',
                                monto_recibir: 400.00,
                                ingresos_total: 400.00,
                                descuentos_total: 0,
                                dias_trabajados: 15
                            }
                        ]];
                    }
                    if (sql.includes('FROM rh_planilla_detalles')) {
                        return [[]];
                    }
                    if (sql.includes('FROM companies')) {
                        return [[{ nombre_comercial: 'ANDELSA', razon_social: 'ANDELSA S.A.' }]];
                    }
                    return [[]];
                }
            });

            const res = await rhPlanillaService.exportBancario({
                companyId: 9,
                anio: 2026,
                mes: 12,
                quincena: 'primera'
            });

            const csvLines = res.csv.split('\n');
            assert.strictEqual(csvLines[0], '\uFEFFsep=,');
            // Fila limpia conserva ="0012345678"
            assert.strictEqual(csvLines[1], '="0012345678",500.25,"Juan Pérez"');
            // Filas peligrosas neutralizadas con '
            assert.strictEqual(csvLines[2], `"'=1+1",100.00,"'=CMD(""calc"") Malicioso"`);
            assert.strictEqual(csvLines[3], `"'-2+3",200.00,"'+SUM(A1) Uno"`);
            assert.strictEqual(csvLines[4], `"'\t=EVIL()",300.00,"'@HYPERLINK Dos"`);
            assert.strictEqual(csvLines[5], `"' +CMD",400.00,"' =IMPORTXML Tres"`);

            // Verificar TXT: nunca más de 3 columnas por tabulación ni celdas sin ' ante prefijos peligrosos
            const txtLines = res.txt.split('\n');
            assert.strictEqual(txtLines.length, 5);
            assert.strictEqual(txtLines[0], '0012345678\t500.25\tJuan Pérez');
            for (let i = 1; i < txtLines.length; i++) {
                const cols = txtLines[i].split('\t');
                assert.strictEqual(cols.length, 3, `Fila TXT ${i} no debe dividir columnas por tabulador inyectado`);
                assert.ok(cols[0].startsWith("'"), `Cuenta TXT peligrosa debe iniciar con ': ${cols[0]}`);
                assert.ok(cols[2].startsWith("'"), `Nombre TXT peligroso debe iniciar con ': ${cols[2]}`);
            }
        });

        it('anularPagoPlanilla prioriza movimiento_bancario_id cuando está disponible y evita INTERVAL 1 HOUR', async () => {
            const saasQueries = [];
            dbModule.withRetry = async (fn) => fn();
            dbModule.getDb = () => ({
                query: async (sql) => {
                    if (sql.includes('FROM rh_planilla_pagos p')) {
                        return [[{
                            id: 77,
                            company_id: 9,
                            periodo_anio: 2026,
                            periodo_mes: 12,
                            quincena: 'primera',
                            cuenta_bancaria_id: 5,
                            movimiento_bancario_id: 888,
                            fecha_aplicado: null,
                            movimiento_created_at: '2026-12-01 10:00:00',
                            created_at: '2026-12-01 10:00:00'
                        }]];
                    }
                    if (sql.includes('SELECT COUNT(*) as count FROM rh_planilla_pagos')) {
                        return [[{ count: 0 }]];
                    }
                    return [[]];
                }
            });
            dbModule.withTransaction = async (fn) => {
                const conn = {
                    query: async (sql) => {
                        if (sql.includes('FROM movimientos_bancarios WHERE id = ?')) {
                            return [[{
                                id: 888,
                                cuenta_bancaria_id: 5,
                                fecha: '2026-12-01',
                                fecha_aplicado: null,
                                es_contabilizado: 0,
                                monto: 100,
                                documento: 'TR-1',
                                concepto: 'PLANILLA',
                                created_at: '2026-12-01 10:00:00'
                            }]];
                        }
                        return [[]];
                    }
                };
                await fn(conn);
            };
            dbModule.getAccountingDb = async () => ({
                query: async (sql, params) => {
                    saasQueries.push({ sql, params });
                    if (sql.includes('SELECT DISTINCT empleado_id FROM rh_planillas')) {
                        return [[{ empleado_id: 10 }]];
                    }
                    if (sql.includes("SHOW COLUMNS FROM rh_empleado_descuentos LIKE 'movimiento_bancario_id'")) {
                        return [[{ Field: 'movimiento_bancario_id' }]];
                    }
                    return [[]];
                }
            });

            const res = await rhPlanillaService.anularPagoPlanilla({ pagoId: 77 });
            assert.strictEqual(res.success, true);
            const revertQ = saasQueries.find(q => q.sql.includes('UPDATE rh_empleado_descuentos'));
            assert.ok(revertQ, 'Debe ejecutar reversión en rh_empleado_descuentos');
            assert.ok(revertQ.sql.includes('movimiento_bancario_id = ?'), 'Debe usar movimiento_bancario_id exacto');
            assert.strictEqual(revertQ.sql.includes('INTERVAL 1 HOUR'), false);
            assert.strictEqual(revertQ.params.includes(888), true);
        });

        it('anularPagoPlanilla usa fallback seguro cuando movimiento_bancario_id es nulo (sin INTERVAL 1 HOUR ni NOW())', async () => {
            const saasQueries = [];
            dbModule.withRetry = async (fn) => fn();
            dbModule.getDb = () => ({
                query: async (sql) => {
                    if (sql.includes('FROM rh_planilla_pagos p')) {
                        return [[{
                            id: 78,
                            company_id: 9,
                            periodo_anio: 2026,
                            periodo_mes: 12,
                            quincena: 'primera',
                            cuenta_bancaria_id: 5,
                            movimiento_bancario_id: null,
                            fecha_aplicado: null,
                            movimiento_created_at: null,
                            created_at: null
                        }]];
                    }
                    if (sql.includes('SELECT COUNT(*) as count FROM rh_planilla_pagos')) {
                        return [[{ count: 0 }]];
                    }
                    return [[]];
                }
            });
            dbModule.withTransaction = async (fn) => {
                const conn = { query: async () => [[]] };
                await fn(conn);
            };
            dbModule.getAccountingDb = async () => ({
                query: async (sql, params) => {
                    saasQueries.push({ sql, params });
                    if (sql.includes('SELECT DISTINCT empleado_id FROM rh_planillas')) {
                        return [[{ empleado_id: 11 }]];
                    }
                    return [[]];
                }
            });

            const res = await rhPlanillaService.anularPagoPlanilla({ pagoId: 78 });
            assert.strictEqual(res.success, true);
            const revertQ = saasQueries.find(q => q.sql.includes('UPDATE rh_empleado_descuentos'));
            assert.ok(revertQ);
            assert.strictEqual(revertQ.sql.includes('INTERVAL 1 HOUR'), false);
            assert.strictEqual(revertQ.sql.includes('NOW()'), false);
            assert.strictEqual(revertQ.sql.includes('AND activo = 1'), true);
        });
    });
});

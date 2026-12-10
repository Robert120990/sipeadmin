process.env.NODE_ENV = 'test';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const EventEmitter = require('node:events');
const fs = require('node:fs');
const path = require('node:path');

const { runMigrations, ORDERED_MIGRATIONS } = require('../migrations/migrationRunner');
const mig001 = require('../migrations/001_catalogo_conceptos');
const { CONCEPTOS_SUGERIDOS } = require('../services/bankStatementParserService');
const {
    SLOW_REQUEST_MS,
    redactSensitive,
    createLogger,
    createRequestLogger
} = require('../utils/logger');
const {
    registerScheduler,
    recordSchedulerRun,
    markSchedulerStopped,
    getSchedulerSnapshot,
    resetSchedulerRegistry
} = require('../utils/schedulerRegistry');
const { validateRequest } = require('../middleware/validate');
const {
    initBirthdayScheduler,
    stopBirthdayScheduler
} = require('../services/birthdayNotifier');
const {
    initPaymentScheduler,
    stopPaymentScheduler
} = require('../services/paymentNotifier');
const {
    initAutoSyncScheduler,
    stopAutoSyncScheduler
} = require('../services/autoSyncScheduler');

function createMockRes() {
    const res = new EventEmitter();
    res.statusCode = 200;
    res.headers = {};
    res.body = null;
    res.setHeader = (k, v) => { res.headers[k] = v; };
    res.status = (code) => { res.statusCode = code; return res; };
    res.json = (payload) => { res.body = payload; return res; };
    return res;
}

describe('Bloque 1A — Migraciones Versionadas, Observabilidad, Validador y Graceful Shutdown', () => {
    beforeEach(() => {
        resetSchedulerRegistry();
    });

    afterEach(() => {
        stopBirthdayScheduler();
        stopPaymentScheduler();
        stopAutoSyncScheduler();
        resetSchedulerRegistry();
    });

    describe('1. migrationRunner y migraciones 001..003', () => {
        it('maneja pools nulos o mocks sin query sin lanzar excepción', async () => {
            const resNull = await runMigrations(null);
            assert.equal(resNull.ok, true);
            assert.equal(resNull.skippedAll, true);

            const resNoQuery = await runMigrations({});
            assert.equal(resNoQuery.ok, true);
            assert.equal(resNoQuery.skippedAll, true);

            const resFailingMock = await runMigrations({
                async query() {
                    throw new Error('Mock DB offline');
                }
            });
            assert.equal(resFailingMock.ok, false);
            assert.equal(resFailingMock.errors.length, 1);
        });

        it('ejecuta migraciones 001, 002 y 003 en orden y respeta idempotencia en re-ejecución', async () => {
            const appliedRows = [];
            const queries = [];

            const mockPool = {
                async query(sql, params = []) {
                    queries.push({ sql, params });
                    if (sql.includes('SELECT version FROM schema_migrations')) {
                        return [appliedRows.map((v) => ({ version: v })), []];
                    }
                    if (sql.includes('INSERT IGNORE INTO schema_migrations')) {
                        if (!appliedRows.includes(params[0])) {
                            appliedRows.push(params[0]);
                        }
                        return [{ affectedRows: 1 }, []];
                    }
                    if (sql.includes('INFORMATION_SCHEMA.COLUMNS')) {
                        return [[{ COLUMN_NAME: 'beneficiario' }, { COLUMN_NAME: 'cheque_id' }], []];
                    }
                    return [[], []];
                }
            };

            const firstRun = await runMigrations(mockPool);
            assert.equal(firstRun.ok, true);
            assert.deepEqual(firstRun.applied, [
                '001_catalogo_conceptos',
                '002_recordatorios_native_tables',
                '003_contabilidad_prepartidas'
            ]);
            assert.deepEqual(firstRun.skipped, []);

            // Verificar tablas creadas
            const ddlSqls = queries.map((q) => q.sql).join('\n');
            assert.ok(ddlSqls.includes('CREATE TABLE IF NOT EXISTS schema_migrations'));
            assert.ok(ddlSqls.includes('CREATE TABLE IF NOT EXISTS catalogo_conceptos'));
            assert.ok(ddlSqls.includes('CREATE TABLE IF NOT EXISTS recordatorios_vencimientos_meta'));
            assert.ok(ddlSqls.includes('CREATE TABLE IF NOT EXISTS recordatorios_pagos_abonos'));
            assert.ok(ddlSqls.includes('CREATE TABLE IF NOT EXISTS recordatorios_pagos_comprobantes'));
            assert.ok(ddlSqls.includes('CREATE TABLE IF NOT EXISTS contabilidad_prepartidas'));

            // Segunda ejecución: todas deben ser omitidas por idempotencia
            const secondRun = await runMigrations(mockPool);
            assert.equal(secondRun.ok, true);
            assert.deepEqual(secondRun.applied, []);
            assert.deepEqual(secondRun.skipped, [
                '001_catalogo_conceptos',
                '002_recordatorios_native_tables',
                '003_contabilidad_prepartidas'
            ]);
        });

        it('001_catalogo_conceptos incluye los 20 base (0566-0585) + CONCEPTOS_SUGERIDOS (0586-0597) sin duplicados', () => {
            assert.equal(ORDERED_MIGRATIONS.length, 3);
            assert.equal(mig001.BASE_CONCEPTOS.length, 20);
            assert.equal(CONCEPTOS_SUGERIDOS.length, 12);
            assert.equal(mig001.SEED_CONCEPTOS.length, 32);

            const codes = mig001.SEED_CONCEPTOS.map((c) => c.codigo);
            const norms = mig001.SEED_CONCEPTOS.map((c) => c.descripcion_norm);
            assert.equal(new Set(codes).size, 32);
            assert.equal(new Set(norms).size, 32);
            assert.equal(codes[0], '0566');
            assert.equal(codes[19], '0585');
            assert.equal(codes[20], '0586');
            assert.equal(codes[31], '0597');
        });

        it('aisla fallos por migración sin abortar migraciones posteriores', async () => {
            const appliedRows = [];
            const mockPool = {
                async query(sql, params = []) {
                    if (sql.includes('SELECT version FROM schema_migrations')) {
                        return [appliedRows.map((v) => ({ version: v })), []];
                    }
                    if (sql.includes('INSERT IGNORE INTO schema_migrations')) {
                        appliedRows.push(params[0]);
                        return [{ affectedRows: 1 }, []];
                    }
                    return [[], []];
                }
            };

            const res = await runMigrations(mockPool, {
                migrations: [
                    { version: 'm1', name: 'ok1', async up() {} },
                    { version: 'm2', name: 'fail2', async up() { throw new Error('fallo simulado'); } },
                    { version: 'm3', name: 'ok3', async up() {} }
                ]
            });

            assert.equal(res.ok, false);
            assert.deepEqual(res.applied, ['m1', 'm3']);
            assert.equal(res.errors.length, 1);
            assert.equal(res.errors[0].version, 'm2');
        });
    });

    describe('2. Logger estructurado y redactSensitive', () => {
        it('enmascara claves sensibles recursivamente y maneja referencias circulares', () => {
            const payload = {
                username: 'raul',
                password: 'SuperSecretPassword123',
                token: 'tok-abc',
                accessToken: 'acc-xyz',
                authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9',
                secret: 's3cr3t',
                api_key: 'AIzaSyFakeKey',
                apiKey: 'AIzaSyFakeKey2',
                jwt: 'jwt.payload.sig',
                cookie: 'sid=12345',
                nested: {
                    gemini_api_key: 'AIzaNested',
                    token_version: 2,
                    items: [{ bot_token: '123:ABC', label: 'ok' }]
                }
            };
            payload.self = payload;

            const redacted = redactSensitive(payload);
            assert.equal(redacted.username, 'raul');
            assert.equal(redacted.password, '[REDACTED]');
            assert.equal(redacted.token, '[REDACTED]');
            assert.equal(redacted.accessToken, '[REDACTED]');
            assert.equal(redacted.authorization, '[REDACTED]');
            assert.equal(redacted.secret, '[REDACTED]');
            assert.equal(redacted.api_key, '[REDACTED]');
            assert.equal(redacted.apiKey, '[REDACTED]');
            assert.equal(redacted.jwt, '[REDACTED]');
            assert.equal(redacted.cookie, '[REDACTED]');
            assert.equal(redacted.nested.gemini_api_key, '[REDACTED]');
            assert.equal(redacted.nested.token_version, 2);
            assert.equal(redacted.nested.items[0].bot_token, '[REDACTED]');
            assert.equal(redacted.nested.items[0].label, 'ok');
            assert.equal(redacted.self, '[Circular]');
        });

        it('emite logs JSON correlacionados con requestId y filtra por nivel', () => {
            const captured = [];
            const log = createLogger(
                { service: 'test-svc' },
                {
                    level: 'warn',
                    sink: (level, serialized, entry) => captured.push({ level, serialized, entry })
                }
            );

            log.info('ignorado por nivel warn', { a: 1 });
            log.debug('ignorado debug');
            const reqLog = log.child({ requestId: 'req-123' });
            reqLog.warn('alerta lenta', { password: 'hidden', durationMs: 640 });
            reqLog.error('fallo crítico', { errCode: 'E_FAIL' });

            assert.equal(captured.length, 2);
            assert.equal(captured[0].level, 'warn');
            const parsed0 = JSON.parse(captured[0].serialized);
            assert.equal(parsed0.requestId, 'req-123');
            assert.equal(parsed0.password, '[REDACTED]');
            assert.equal(parsed0.durationMs, 640);
            assert.equal(parsed0.service, 'test-svc');
        });

        it('createRequestLogger registra respuestas >=500 y lentas (>slowMs)', async () => {
            assert.equal(SLOW_REQUEST_MS, 500);
            const events = [];
            const customLogger = createLogger(
                { service: 'http-test' },
                { level: 'info', sink: (level, _ser, entry) => events.push({ level, entry }) }
            );

            const mw = createRequestLogger({ slowMs: 15, logger: customLogger });

            // 1. Petición 500 -> log error
            const reqErr = { method: 'POST', originalUrl: '/api/fail', headers: {} };
            const resErr = createMockRes();
            resErr.statusCode = 500;
            mw(reqErr, resErr, () => {});
            assert.ok(reqErr.id);
            resErr.emit('finish');

            // 2. Petición lenta 200 (>15ms) -> log warn
            const reqSlow = { method: 'GET', originalUrl: '/api/slow', headers: { 'x-request-id': 'req-slow-1' } };
            const resSlow = createMockRes();
            mw(reqSlow, resSlow, () => {});
            await new Promise((r) => setTimeout(r, 30));
            resSlow.emit('finish');

            assert.equal(events.length, 2);
            assert.equal(events[0].level, 'error');
            assert.equal(events[0].entry.statusCode, 500);
            assert.equal(events[1].level, 'warn');
            assert.equal(events[1].entry.requestId, 'req-slow-1');
            assert.ok(events[1].entry.durationMs > 15);
        });
    });

    describe('3. Middleware declarativo validateRequest', () => {
        it('valida tipos, trim, defaults, min/max, enum y retorna 400 con details en errores', () => {
            const middleware = validateRequest({
                params: {
                    id: { type: 'integer', required: true, min: 1 }
                },
                query: {
                    activo: { type: 'boolean', default: true }
                },
                body: {
                    nombre: { type: 'string', required: true, trim: true, min: 3, maxLength: 50 },
                    monto: { type: 'number', required: true, min: 0.01, max: 10000 },
                    fecha: { type: 'date', required: true },
                    estado: { type: 'enum', required: true, values: ['BORRADOR', 'CONTABILIZADA'] },
                    items: { type: 'array', required: true, min: 1 },
                    meta: { type: 'object', required: false }
                }
            });

            // Caso válido con coerción y trim
            const validReq = {
                params: { id: '15' },
                query: {},
                body: {
                    nombre: '  Partida Mensual  ',
                    monto: '250.5',
                    fecha: '2026-12-10',
                    estado: 'CONTABILIZADA',
                    items: [{ cuenta: '1101' }],
                    meta: { origen: 'manual' }
                }
            };
            const validRes = createMockRes();
            let calledNext = false;
            middleware(validReq, validRes, () => { calledNext = true; });
            assert.equal(calledNext, true);
            assert.equal(validReq.params.id, 15);
            assert.equal(validReq.query.activo, true);
            assert.equal(validReq.body.nombre, 'Partida Mensual');
            assert.equal(validReq.body.monto, 250.5);

            // Caso inválido
            const invalidReq = {
                params: { id: 'abc' },
                query: { activo: 'quizas' },
                body: {
                    nombre: '  a ',
                    monto: -5,
                    fecha: '2026-02-30',
                    estado: 'INVALIDO',
                    items: [],
                    meta: ['no-es-objeto']
                }
            };
            const invalidRes = createMockRes();
            let invalidNext = false;
            middleware(invalidReq, invalidRes, () => { invalidNext = true; });
            assert.equal(invalidNext, false);
            assert.equal(invalidRes.statusCode, 400);
            assert.equal(invalidRes.body.error, 'Validación fallida');
            assert.ok(Array.isArray(invalidRes.body.details));
            assert.equal(invalidRes.body.details.length, 8);
        });
    });

    describe('4. schedulerRegistry y Graceful Shutdown de schedulers', () => {
        it('registra schedulers, acumula métricas de ejecución y marca estado stopped', () => {
            registerScheduler('demoJob', { cronExpression: '*/5 * * * *', timezone: 'America/El_Salvador' });
            recordSchedulerRun('demoJob', { ok: true, durationMs: 42, details: { rows: 10 } });
            recordSchedulerRun('demoJob', { ok: false, durationMs: 12, error: new Error('timeout') });

            let snap = getSchedulerSnapshot();
            assert.equal(snap.total, 1);
            assert.equal(snap.activeCount, 1);
            assert.equal(snap.schedulers.demoJob.runCount, 2);
            assert.equal(snap.schedulers.demoJob.errorCount, 1);
            assert.equal(snap.schedulers.demoJob.lastError, 'timeout');

            markSchedulerStopped('demoJob');
            snap = getSchedulerSnapshot();
            assert.equal(snap.activeCount, 0);
            assert.equal(snap.stoppedCount, 1);
            assert.equal(snap.schedulers.demoJob.status, 'stopped');
            assert.ok(snap.schedulers.demoJob.stoppedAt);
        });

        it('init y stop de birthday, payment y autoSync actualizan schedulerRegistry sin fugas', () => {
            process.env.NODE_APP_INSTANCE = '0';

            const bTask = initBirthdayScheduler();
            const pTask = initPaymentScheduler();
            const aTask = initAutoSyncScheduler();
            assert.ok(bTask && pTask && aTask);

            let snap = getSchedulerSnapshot();
            assert.equal(snap.schedulers.birthdayNotifier.status, 'running');
            assert.equal(snap.schedulers.paymentNotifier.status, 'running');
            assert.equal(snap.schedulers.autoSyncScheduler.status, 'running');

            stopBirthdayScheduler();
            stopPaymentScheduler();
            stopAutoSyncScheduler();

            snap = getSchedulerSnapshot();
            assert.equal(snap.schedulers.birthdayNotifier.status, 'stopped');
            assert.equal(snap.schedulers.paymentNotifier.status, 'stopped');
            assert.equal(snap.schedulers.autoSyncScheduler.status, 'stopped');
        });

        it('server.js expone /api/health/diagnostics e invoca stop* en gracefulShutdown', () => {
            const serverSrc = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
            assert.ok(serverSrc.includes("'/api/health/diagnostics'"));
            assert.ok(serverSrc.includes('stopBirthdayScheduler()'));
            assert.ok(serverSrc.includes('stopPaymentScheduler()'));
            assert.ok(serverSrc.includes('stopAutoSyncScheduler()'));
            assert.ok(serverSrc.includes('createRequestLogger()'));
        });
    });
});

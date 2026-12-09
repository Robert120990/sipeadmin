const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const http = require('node:http');

const { getCleanTiendaName } = require('../services/consultasCatalog');
const {
    parseNaturalLanguageQuery
} = require('../services/telegramTextAndDates');
const {
    CHRONIC_BANK_CATEGORIES,
    recordNewBankSentinelAlerts
} = require('../services/telegramSentinelService');
const {
    parseGeminiRetryDelayMs,
    isGeminiModelCoolingDown,
    markGeminiModelCoolingDown,
    clearGeminiModelCooldowns
} = require('../services/telegramGeminiService');
const {
    shouldSkipLiveTestDbWrite,
    saveTelegramSession,
    loadTelegramSession,
    deleteTelegramSession,
    pruneExpiredTelegramSessions
} = require('../services/telegramSessionStore');
const {
    canUserApproveBankReapertura,
    getChequesVencidosData,
    formatChequesVencidosMessage,
    getPendingReaperturasData,
    formatPendingReaperturasMessage,
    getReaperturasInlineMarkup,
    resolveReaperturaFromTelegram,
    handleBankActionsCallback
} = require('../services/telegramBankActionsService');
const { buildMibotInlineKeyboard } = require('../services/mibotNotifierService');
const {
    isDuplicateTelegramUpdate,
    computePollingBackoffMs,
    getVentasFollowupMarkup,
    getBancosFollowupMarkup,
    setUserConversationContext,
    getUserConversationContext,
    hydrateUserConversationContext,
    userConversationContext,
    logTelegramQuery
} = require('../services/telegramBotService');
const dbModule = require('../db');

function createInMemorySessionDb() {
    const store = new Map();
    return {
        queries: [],
        async query(sql, params = []) {
            this.queries.push({ sql, params });
            if (/CREATE TABLE IF NOT EXISTS telegram_sessions/i.test(sql)) {
                return [{ affectedRows: 0 }];
            }
            if (/INSERT INTO telegram_sessions/i.test(sql)) {
                const [session_key, telegram_user_id, kind, payload_json, expires_at] = params;
                store.set(session_key, { session_key, telegram_user_id, kind, payload_json, expires_at });
                return [{ affectedRows: 1 }];
            }
            if (/SELECT payload_json, expires_at FROM telegram_sessions/i.test(sql)) {
                const row = store.get(params[0]);
                return [row ? [row] : []];
            }
            if (/DELETE FROM telegram_sessions WHERE session_key = \?/i.test(sql)) {
                store.delete(params[0]);
                return [{ affectedRows: 1 }];
            }
            if (/DELETE FROM telegram_sessions WHERE expires_at <= NOW\(\)/i.test(sql)) {
                let removed = 0;
                const now = Date.now();
                for (const [k, v] of store.entries()) {
                    if (new Date(v.expires_at).getTime() <= now) {
                        store.delete(k);
                        removed += 1;
                    }
                }
                return [{ affectedRows: removed }];
            }
            return [[]];
        }
    };
}

test('Bloque A.1: getCleanTiendaName distingue Pozo San Martín (022) de E-Market San Martin', () => {
    assert.equal(getCleanTiendaName('022', 'POZO SAN MARTIN'), 'Pozo San Martín');
    assert.equal(getCleanTiendaName('22', 'SAN MARTIN POZO'), 'Pozo San Martín');
    assert.equal(getCleanTiendaName('014', 'E-MARKET SAN MARTIN'), 'E-Market San Martin');
    assert.equal(getCleanTiendaName('002', 'MIRAFLORES TIENDA'), 'E-Market Miraflores');
});

test('Bloque A.2: Centinela bancario suprime hallazgos crónicos ya alertados en los últimos 6 días y alerta los agudos/nuevos', async () => {
    assert.equal(CHRONIC_BANK_CATEGORIES.has('CHEQUE_CADUCO'), true);
    assert.equal(CHRONIC_BANK_CATEGORIES.has('CUENTA_SIN_VALIDAR_7D'), true);
    assert.equal(CHRONIC_BANK_CATEGORIES.has('SOBREGIRO'), false);

    const inserted = [];
    const mockDb = {
        async query(sql, params = []) {
            if (/SELECT DISTINCT sentinel_key\s+FROM telegram_sentinel_log/i.test(sql)) {
                return [[{ sentinel_key: 'bank:cheque_caduco:chq_100' }, { sentinel_key: 'bank:sin_validar:cta_5' }]];
            }
            if (/INSERT IGNORE INTO telegram_sentinel_log/i.test(sql)) {
                inserted.push(params[0]);
                return [{ affectedRows: 1 }];
            }
            return [[]];
        }
    };

    const evaluation = {
        fecha: '2026-12-09',
        alertItems: [
            { sentinelKey: 'bank:cheque_caduco:chq_100', category: 'CHEQUE_CADUCO', severity: 'alerta', summary: 'Chq #100 caduco' },
            { sentinelKey: 'bank:sin_validar:cta_5', category: 'CUENTA_SIN_VALIDAR_7D', severity: 'alerta', summary: 'Cuenta #5 sin validar' },
            { sentinelKey: 'bank:cheque_caduco:chq_999', category: 'CHEQUE_CADUCO', severity: 'alerta', summary: 'Chq #999 recién vencido' },
            { sentinelKey: 'bank:sobregiro:cta_1', category: 'SOBREGIRO', severity: 'critico', summary: 'Sobregiro cuenta #1' }
        ]
    };

    const dispatched = await recordNewBankSentinelAlerts(mockDb, evaluation);
    assert.equal(dispatched.length, 2);
    assert.deepEqual(
        dispatched.map(d => d.sentinelKey),
        ['bank:cheque_caduco:chq_999', 'bank:sobregiro:cta_1']
    );
    assert.deepEqual(inserted, ['bank:cheque_caduco:chq_999', 'bank:sobregiro:cta_1']);
});

test('Bloque A.3: Gemini cooldown cache parsea retryDelay/retry in y salta modelos enfriados tras 429/503', () => {
    clearGeminiModelCooldowns();
    const err429 = new Error('RESOURCE_EXHAUSTED 429 "retryDelay":"180s"');
    err429.status = 429;
    assert.equal(parseGeminiRetryDelayMs(err429), 180000);

    const errHuman = new Error('Quota exceeded 429 Please retry in 2m30s');
    assert.equal(parseGeminiRetryDelayMs(errHuman), 150000);

    const err503 = new Error('503 Service Unavailable high demand');
    assert.equal(parseGeminiRetryDelayMs(err503), 90000);

    assert.equal(isGeminiModelCoolingDown('key-A', 'gemini-2.5-flash-lite'), false);
    markGeminiModelCoolingDown('key-A', 'gemini-2.5-flash-lite', err429);
    assert.equal(isGeminiModelCoolingDown('key-A', 'gemini-2.5-flash-lite'), true);
    assert.equal(isGeminiModelCoolingDown('key-B', 'gemini-2.5-flash-lite'), false);
    clearGeminiModelCooldowns();
});

test('Bloque A.4 & B: NLU corrige promedio mensual de tienda, bare Modificar, reaperturas, cheques vencidos y seguimiento multi-turno', () => {
    // 1. Consulta promedio mensual de tienda sin matchedStoreLine no cae en isTiendaLinea
    const qStoreAvg = parseNaturalLanguageQuery('Venta promedio de tienda miraflores del mes de octubre');
    assert.equal(qStoreAvg.isTiendaLinea, false);
    assert.equal(qStoreAvg.isMonthly, true);
    assert.equal(qStoreAvg.targetMonth, 10);

    // 2. Respuestas directas MiBot "Modificar" / "Cambiar la hora"
    const qMod = parseNaturalLanguageQuery('Modificar');
    assert.equal(qMod.isCambiarHoraEvento, true);
    const qHora = parseNaturalLanguageQuery('Cambiar la hora');
    assert.equal(qHora.isCambiarHoraEvento, true);

    // 3. Intents ejecutivos bancarios
    const qReap = parseNaturalLanguageQuery('reaperturas pendientes de conciliacion');
    assert.equal(qReap.isReaperturas, true);
    const qVenc = parseNaturalLanguageQuery('ver cheques vencidos mayores a 180 dias');
    assert.equal(qVenc.isChequesVencidos, true);

    // 4. Seguimiento multi-turno "¿y el mes pasado?" hereda última estación/tema
    const followUp = parseNaturalLanguageQuery('¿y el mes pasado?', {
        lastTopic: 'ventas_estacion',
        lastStationId: '008',
        lastStationName: 'Miraflores'
    });
    assert.equal(followUp.isMonthly, true);
    assert.ok(followUp.targetMonth >= 1 && followUp.targetMonth <= 12);
    assert.equal(followUp.matchedStation?.id, '008');
});

test('Bloque B: telegramSessionStore guarda/carga sesiones (con guardia anti-test live DB) y MiBot incluye botón Cambiar hora', async () => {
    // Guardia anti-escritura live pool
    assert.equal(
        shouldSkipLiveTestDbWrite({ pool: { config: { connectionConfig: { host: '5.252.55.29' } } } }),
        true
    );
    assert.equal(shouldSkipLiveTestDbWrite({ query: async () => [] }), false);

    const sessDb = createInMemorySessionDb();
    const okSave = await saveTelegramSession(
        'context',
        '770011',
        { lastTopic: 'ventas_estacion', lastStationId: '008', lastDate: '2026-12-08' },
        600000,
        sessDb
    );
    assert.equal(okSave, true);

    const loaded = await loadTelegramSession('context', '770011', sessDb);
    assert.equal(loaded.lastTopic, 'ventas_estacion');
    assert.equal(loaded.lastStationId, '008');

    const okDel = await deleteTelegramSession('context', '770011', sessDb);
    assert.equal(okDel, true);
    assert.equal(await loadTelegramSession('context', '770011', sessDb), null);

    // Prune expiradas
    await saveTelegramSession('context', '770012', { expired: true }, 1000, sessDb);
    const pruned = await pruneExpiredTelegramSessions(sessDb);
    assert.equal(typeof pruned, 'number');

    // MiBot teclado inline con Cambiar hora (tg_evt:re:<id>)
    const kbWithEdit = buildMibotInlineKeyboard(42, 'REUNION', 315);
    const allCb = kbWithEdit.inline_keyboard.flat().map(b => b.callback_data);
    assert.ok(allCb.includes('mibot:visto:42'));
    assert.ok(allCb.includes('mibot:validar:42'));
    assert.ok(allCb.includes('mibot:posponer:42'));
    assert.ok(allCb.includes('tg_evt:re:315'));

    // Contexto en memoria + hidratación
    userConversationContext.delete('551100');
    setUserConversationContext('551100', { lastTopic: 'bancos', lastDate: '2026-12-09' });
    assert.equal(getUserConversationContext('551100')?.lastTopic, 'bancos');
    assert.equal((await hydrateUserConversationContext('551100'))?.lastTopic, 'bancos');
});

test('Bloque B: telegramBankActionsService RBAC fail-closed, aprobación transaccional y cheques >180d', async () => {
    assert.equal(canUserApproveBankReapertura(null), false);
    assert.equal(canUserApproveBankReapertura({ isAdmin: false, linkedUser: { role_id: 2, permissions: ['/dashboard/finanzas/conciliacion'] } }), false);
    assert.equal(canUserApproveBankReapertura({ isAdmin: false, linkedUser: { role_id: 2, permissions: ['approve_reapertura_conciliacion'] } }), true);
    assert.equal(canUserApproveBankReapertura({ isAdmin: true }), true);

    // Fail-closed sin permiso
    const deniedRes = await resolveReaperturaFromTelegram({
        db: { query: async () => [[]] },
        solicitudId: 12,
        decision: 'APROBAR',
        user: { telegram_user_id: '101', first_name: 'Carlos' },
        effectivePerms: { isAdmin: false, linkedUser: { role_id: 3, permissions: [] } }
    });
    assert.equal(deniedRes.ok, false);
    assert.equal(deniedRes.status, 403);

    // Aprobación exitosa con mock transaccional
    const calls = [];
    const emitted = [];
    const txMockDb = {
        async query(sql, params = []) {
            calls.push({ sql, params });
            if (/FROM conciliacion_reapertura_solicitudes WHERE id = \? FOR UPDATE/i.test(sql)) {
                return [[{
                    id: 12,
                    periodo_id: 88,
                    cuenta_bancaria_id: 5,
                    fecha_corte: '2026-11-30',
                    estado: 'PENDIENTE',
                    motivo_solicitud: 'Ajuste de remesa'
                }]];
            }
            return [{ affectedRows: 1 }];
        }
    };
    const approvedRes = await resolveReaperturaFromTelegram({
        db: txMockDb,
        io: { emit: (ev, payload) => emitted.push({ ev, payload }) },
        solicitudId: 12,
        decision: 'APROBAR',
        user: { telegram_user_id: '102', first_name: 'Raul', telegram_username: 'rs' },
        effectivePerms: { isAdmin: false, linkedUser: { id: 7, role_id: 2, nombre: 'Raúl S.', permissions: ['approve_reapertura_conciliacion'] } }
    });
    assert.equal(approvedRes.ok, true);
    assert.equal(approvedRes.estado, 'APROBADA');
    assert.ok(calls.some(c => /UPDATE conciliacion_periodos/i.test(c.sql)));
    assert.equal(emitted.length, 1);
    assert.equal(emitted[0].ev, 'conciliacion_updated');

    // Cheques >180d agrupados
    const chqDb = {
        async query() {
            return [[
                { id: 1, cuenta_bancaria_id: 10, cheque: '5001', fecha: '2026-01-01', valor: 1250.5, a_nombre: 'Proveedor A', cuenta_nombre: 'OperativaBAC', cuenta_numero: '001122', banco_nombre: 'BAC' },
                { id: 2, cuenta_bancaria_id: 10, cheque: '5002', fecha: '2026-02-15', valor: 250, a_nombre: 'Proveedor B', cuenta_nombre: 'OperativaBAC', cuenta_numero: '001122', banco_nombre: 'BAC' },
                { id: 3, cuenta_bancaria_id: 11, cheque: '6001', fecha: '2026-12-01', valor: 999, a_nombre: 'Vigente reciente', cuenta_nombre: 'Promerica', cuenta_numero: '9988', banco_nombre: 'Promerica' }
            ]];
        }
    };
    const vencData = await getChequesVencidosData(chqDb, '2026-12-09');
    assert.equal(vencData.total_cheques, 2);
    assert.equal(vencData.total_monto, 1500.5);
    assert.equal(vencData.cuentas.length, 1);
    assert.ok(formatChequesVencidosMessage(vencData).includes('5001'));

    // Pendientes + callback tg_bank:reap:list
    const reapDb = {
        async query() {
            return [[{
                id: 9,
                periodo_id: 50,
                cuenta_bancaria_id: 4,
                fecha_corte: '2026-11-30',
                motivo_solicitud: 'Comisión no registrada',
                solicitado_por_nombre: 'Dania',
                cuenta_nombre: 'Agrícola Principal',
                cuenta_numero: '300400',
                banco_nombre: 'Banco Agrícola'
            }]];
        }
    };
    const pendingRows = await getPendingReaperturasData(reapDb);
    assert.equal(pendingRows.length, 1);
    assert.ok(formatPendingReaperturasMessage(pendingRows).includes('Solicitud #9'));
    const mk = getReaperturasInlineMarkup(pendingRows, true);
    assert.ok(mk.inline_keyboard.flat().some(b => b.callback_data === 'tg_bank:reap:ok:9'));

    const sentReplies = [];
    const cbHandled = await handleBankActionsCallback({
        db: reapDb,
        cq: { id: 'cq-1', data: 'tg_bank:reap:list', message: { chat: { id: 12345 }, message_id: 88 } },
        user: { telegram_user_id: '102' },
        effectivePerms: { isAdmin: true },
        transport: {
            answerCallbackQuery: async () => {},
            sendTelegramMessage: async (cid, html, markup) => sentReplies.push({ cid, html, markup })
        }
    });
    assert.equal(cbHandled, true);
    assert.equal(sentReplies.length, 1);
    assert.ok(sentReplies[0].html.includes('Solicitud #9'));
});

test('Bloque A & B: deduplicación de update_id, backoff respetando retry_after y botones contextuales', () => {
    assert.equal(isDuplicateTelegramUpdate(990001), false);
    assert.equal(isDuplicateTelegramUpdate(990001), true);
    assert.equal(isDuplicateTelegramUpdate(990002), false);

    assert.equal(
        computePollingBackoffMs({ response: { status: 429, data: { parameters: { retry_after: 12 } } } }, 1),
        12500
    );
    assert.equal(computePollingBackoffMs(new Error('network fail'), 1), 2000);
    assert.equal(computePollingBackoffMs(new Error('network fail'), 3), 8000);
    assert.equal(computePollingBackoffMs(new Error('network fail'), 10), 30000);
    assert.equal(computePollingBackoffMs({ response: { status: 409 } }, 1), 6000);

    const vBtns = getVentasFollowupMarkup().inline_keyboard.flat().map(b => b.callback_data);
    assert.deepEqual(vBtns, ['tg_ctx:ventas_ayer', 'tg_ctx:ventas_mes', 'tg_ctx:ventas_pdf']);
    const bBtns = getBancosFollowupMarkup().inline_keyboard.flat().map(b => b.callback_data);
    assert.deepEqual(bBtns, ['tg_bank:vencidos', 'tg_bank:reap:list']);
});

test('Bloque A & B: rutas /api/telegram/webhook (dedup), logTelegramQuery (meta + fallback + test-guard) y /api/telegram/bitacora', async () => {
    const origGetDb = dbModule.getDb;
    const dbPath = require.resolve('../db');
    const telegramRoutePath = require.resolve('../routes/telegram');
    const origRouterCache = require.cache[telegramRoutePath];

    let activeMockDb = null;
    dbModule.getDb = () => activeMockDb();
    delete require.cache[telegramRoutePath];
    const telegramRouter = require('../routes/telegram');

    const app = express();
    app.use(express.json());
    app.use('/api/telegram', telegramRouter);

    const server = await new Promise((resolve) => {
        const srv = http.createServer(app);
        srv.listen(0, '127.0.0.1', () => resolve(srv));
    });

    try {
        const { port } = server.address();
        const baseUrl = `http://127.0.0.1:${port}/api/telegram`;

        // 1. Webhook dedup (secret check bypassed only in node:test runner without env var)
        const prevSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
        delete process.env.TELEGRAM_WEBHOOK_SECRET;
        const firstWebhook = await fetch(`${baseUrl}/webhook`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Connection: 'close' },
            body: JSON.stringify({ update_id: 88776611 })
        });
        assert.equal(firstWebhook.status, 200);
        assert.equal(isDuplicateTelegramUpdate(88776611), true);
        if (prevSecret !== undefined) process.env.TELEGRAM_WEBHOOK_SECRET = prevSecret;

        // 2. logTelegramQuery: guardia live-pool + insert 7 cols + fallback 4 cols en ER_BAD_FIELD_ERROR
        activeMockDb = () => ({ pool: { config: { connectionConfig: { host: '5.252.55.29' } } }, query: async () => { throw new Error('Should not query live pool'); } });
        await logTelegramQuery('12345', '/ayuda', 'No debe escribir en live pool', 1, { intent: 'ayuda', engine: 'direct' });

        const logQueries = [];
        activeMockDb = () => ({
            async query(sql, params) {
                logQueries.push({ sql, params });
                if (logQueries.length === 2) {
                    const err = new Error("Unknown column 'intent' in 'field list'");
                    err.code = 'ER_BAD_FIELD_ERROR';
                    err.errno = 1054;
                    throw err;
                }
                return [{ affectedRows: 1 }];
            }
        });
        await logTelegramQuery('12345', '/ventas', 'Resumen ventas', 1, { intent: 'ventas_global', engine: 'direct', durationMs: 145 });
        assert.equal(logQueries.length, 1);
        assert.ok(/intent, engine, duration_ms/i.test(logQueries[0].sql));
        assert.equal(logQueries[0].params[4], 'ventas_global');
        assert.equal(logQueries[0].params[5], 'direct');
        assert.equal(logQueries[0].params[6], 145);

        await logTelegramQuery('12345', '/ventas', 'Fallback legacy 4 cols', 1, { intent: 'ventas_global', engine: 'direct', durationMs: 90 });
        assert.equal(logQueries.length, 3);
        assert.equal(logQueries[2].params.length, 4);

        // 3. Handler directo GET /bitacora (éxito con columnas nuevas y fallback ER_BAD_FIELD_ERROR)
        const bitacoraLayer = telegramRouter.stack.find(l => l.route?.path === '/bitacora' && l.route?.methods?.get);
        assert.ok(bitacoraLayer, 'Debe existir ruta GET /bitacora');
        const bitacoraHandler = bitacoraLayer.route.stack[bitacoraLayer.route.stack.length - 1].handle;

        let bCall = 0;
        activeMockDb = () => ({
            async query(sql) {
                bCall += 1;
                if (bCall === 1) {
                    assert.ok(/b\.intent,\s*b\.engine,\s*b\.duration_ms/i.test(sql));
                    return [[{ id: 10, telegram_user_id: '555', comando: '/reaperturas', consulta: 'Pendientes: 1', autorizado: 1, intent: 'reaperturas', engine: 'direct', duration_ms: 42 }]];
                }
                if (bCall === 2) {
                    const err = new Error("Unknown column 'b.intent' in 'field list'");
                    err.code = 'ER_BAD_FIELD_ERROR';
                    err.errno = 1054;
                    throw err;
                }
                return [[{ id: 9, telegram_user_id: '555', comando: '/ventas', consulta: 'Fecha: 2026-12-08', autorizado: 1 }]];
            }
        });

        let payload1 = null;
        await bitacoraHandler({}, { status: () => ({ json: (d) => { payload1 = d; } }), json: (d) => { payload1 = d; } });
        assert.equal(payload1[0].intent, 'reaperturas');
        assert.equal(payload1[0].engine, 'direct');

        let payload2 = null;
        await bitacoraHandler({}, { status: () => ({ json: (d) => { payload2 = d; } }), json: (d) => { payload2 = d; } });
        assert.equal(payload2[0].id, 9);
        assert.equal(dbPath.length > 0, true);
    } finally {
        dbModule.getDb = origGetDb;
        if (origRouterCache) {
            require.cache[telegramRoutePath] = origRouterCache;
        } else {
            delete require.cache[telegramRoutePath];
        }
        if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
        await new Promise((resolve) => server.close(resolve));
    }
});

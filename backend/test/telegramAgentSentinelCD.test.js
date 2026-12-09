const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const dbModule = require('../db');
const {
    ALLOWED_LOCAL_INTENTS,
    mapLocalLlmIntentToCommandText
} = require('../services/localLlmFallbackService');
const {
    buildLiveProjectContext,
    clearLiveContextCache,
    appendToHistory,
    hydrateConversationHistory,
    getFormattedHistory,
    clearConversation,
    askConversationalAgent
} = require('../services/conversationalAiService');
const {
    evaluateSentinelAlerts,
    formatSentinelMessage,
    getSentinelInlineMarkup,
    runBankSentinelChecks
} = require('../services/telegramSentinelService');
const {
    formatFlashEjecutivoTelegramMessage,
    getFlashInlineMarkup,
    formatHelpMessage
} = require('../services/telegramFormatters');
const { getMainInlineMenuMarkup } = require('../services/telegramTransportService');
const { parseNaturalLanguageQuery, getDateStr } = require('../services/telegramTextAndDates');
const {
    isGeminiModelCoolingDown,
    markGeminiModelCoolingDown,
    clearGeminiModelCooldowns
} = require('../services/telegramGeminiService');
const { synthesizeSpeechWavWithGemini } = require('../services/telegramMediaInsightsService');

test('Bloque C.1: server.js pasa io al Centinela y alertas bancarias usan menu_act:bancos', async () => {
    const serverSrc = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
    assert.ok(/initTelegramSentinelScheduler\(io\)/.test(serverSrc), 'server.js debe pasar io a initTelegramSentinelScheduler');

    const sentPayloads = [];
    const seenKeys = new Set();
    const origEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'test';
    try {
        const mockDb = {
            async query(sql, params = []) {
                if (/CREATE TABLE IF NOT EXISTS/i.test(sql)) return [{ affectedRows: 0 }];
                if (/SELECT DISTINCT sentinel_key\s+FROM telegram_sentinel_log/i.test(sql)) return [[]];
                if (/INSERT IGNORE INTO telegram_sentinel_log/i.test(sql)) {
                    const key = `${params[0]}:${params[1]}`;
                    if (seenKeys.has(key)) return [{ affectedRows: 0 }];
                    seenKeys.add(key);
                    return [{ affectedRows: 1 }];
                }
                if (/FROM telegram_usuarios tu/i.test(sql)) {
                    return [[{ telegram_user_id: '101', activo: 1, sipe_role_id: 1, sipe_role_name: 'Administrator', permiso_alertas: 1, permiso_saldos_banco: 1 }]];
                }
                if (/FROM role_permissions/i.test(sql)) return [[]];
                if (/UPDATE telegram_sentinel_log/i.test(sql)) return [{ affectedRows: 1 }];
                return [[]];
            }
        };

        await runBankSentinelChecks({
            db: mockDb,
            todayOverride: '2026-12-09',
            sendTelegramFn: async (uid, msg, markup) => sentPayloads.push({ uid, msg, markup }),
            overrides: {
                remesasSinAcreditar: [{
                    id_empresa: '002',
                    estacion: 'Puma Miraflores',
                    fecha_turno: '2026-12-01',
                    pendiente_conciliar_usd: 1850
                }],
                cuentasRows: [],
                chequesRows: [],
                sobregirosRows: []
            }
        });
        assert.equal(sentPayloads.length, 1);
        const flatCallbacks = sentPayloads[0].markup.inline_keyboard.flat().map(b => b.callback_data);
        assert.ok(flatCallbacks.includes('menu_act:bancos'), 'El botón Saldos Bancos debe usar menu_act:bancos');
        assert.equal(flatCallbacks.includes('tg_fin:bancos'), false);
    } finally {
        process.env.NODE_ENV = origEnv;
    }
});

test('Bloque C.2: synthesizeSpeechWavWithGemini respeta y actualiza Gemini model cooldown cache', async () => {
    clearGeminiModelCooldowns();
    const origGetDb = dbModule.getDb;
    const origEnvKey = process.env.GEMINI_API_KEY;
    const genaiPath = require.resolve('@google/genai');
    const origGenai = require.cache[genaiPath];

    const fakeKey = 'AIzaSyFakeKeyForUnitTestCooldownCheck99';
    process.env.GEMINI_API_KEY = fakeKey;
    dbModule.getDb = () => ({ async query() { return [[]]; } });

    const calls = [];
    require.cache[genaiPath] = {
        id: genaiPath,
        filename: genaiPath,
        loaded: true,
        exports: {
            GoogleGenAI: class FakeGenAI {
                constructor() {
                    this.models = {
                        generateContent: async ({ model }) => {
                            calls.push(model);
                            if (model === 'gemini-3.8-flash-tts') {
                                const e = new Error('429 RESOURCE_EXHAUSTED retryDelay: "120s"');
                                e.status = 429;
                                throw e;
                            }
                            return {
                                candidates: [{
                                    content: {
                                        parts: [{
                                            inlineData: {
                                                mimeType: 'audio/l16;codec=pcm;rate=24000',
                                                data: Buffer.from('01020304', 'hex').toString('base64')
                                            }
                                        }]
                                    }
                                }]
                            };
                        }
                    };
                }
            }
        }
    };

    try {
        const wavRes = await synthesizeSpeechWavWithGemini('Resumen ejecutivo SIPE');
        assert.ok(Buffer.isBuffer(wavRes.buffer));
        assert.deepEqual(calls, ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts']);
        assert.equal(isGeminiModelCoolingDown(fakeKey, 'gemini-3.8-flash-tts'), true);

        // Segunda llamada debe saltar directamente el modelo enfriado sin reintentarlo
        calls.length = 0;
        await synthesizeSpeechWavWithGemini('Segundo resumen');
        assert.deepEqual(calls, ['gemini-3.8-flash-lite-tts']);

        // Si ambos están en cooldown, falla limpio sin pegar a la API
        const err503 = new Error('503 Service Unavailable');
        markGeminiModelCoolingDown(fakeKey, 'gemini-3.8-flash-lite-tts', err503);
        calls.length = 0;
        await assert.rejects(() => synthesizeSpeechWavWithGemini('Tercer resumen'));
        assert.deepEqual(calls, []);
    } finally {
        dbModule.getDb = origGetDb;
        if (origEnvKey !== undefined) process.env.GEMINI_API_KEY = origEnvKey;
        else delete process.env.GEMINI_API_KEY;
        if (origGenai) require.cache[genaiPath] = origGenai;
        else delete require.cache[genaiPath];
        clearGeminiModelCooldowns();
    }
});

test('Bloque C.3: conversationalAiService persiste historial en sesiones, usa fecha SV, paraleliza y respeta RBAC sin mutar caché', async () => {
    clearLiveContextCache();
    const origGetDb = dbModule.getDb;
    const sessionRows = new Map();

    dbModule.getDb = () => ({
        async query(sql, params = []) {
            if (/CREATE TABLE IF NOT EXISTS telegram_sessions/i.test(sql)) return [{ affectedRows: 0 }];
            if (/INSERT INTO telegram_sessions/i.test(sql)) {
                sessionRows.set(params[0], { payload_json: params[3], expires_at: params[4] });
                return [{ affectedRows: 1 }];
            }
            if (/SELECT payload_json, expires_at FROM telegram_sessions/i.test(sql)) {
                const row = sessionRows.get(params[0]);
                return [row ? [row] : []];
            }
            if (/DELETE FROM telegram_sessions/i.test(sql)) {
                sessionRows.delete(params[0]);
                return [{ affectedRows: 1 }];
            }
            if (/FROM prestamos WHERE estado = 'activo'/i.test(sql)) {
                return [[{ total_activos: 3, saldo_total_usd: 150000, cuotas_mensuales_usd: 4500 }]];
            }
            return [[]];
        }
    });

    try {
        // 1. Historial persistido tras reinicio simulado (limpieza en RAM)
        const cid = 'chat-persist-99';
        await clearConversation(cid);
        appendToHistory(cid, 'user', '¿Cómo están los bancos?');
        appendToHistory(cid, 'model', 'Disponibles $85,000 USD.');
        await new Promise(r => setTimeout(r, 20));
        assert.ok(sessionRows.has(`ai_history:${cid}`));

        // Limpiar RAM únicamente manteniendo sessionRows para simular reinicio PM2
        const saved = sessionRows.get(`ai_history:${cid}`);
        clearConversation(cid);
        sessionRows.set(`ai_history:${cid}`, saved);

        const restored = await hydrateConversationHistory(cid);
        assert.equal(restored.length, 2);
        assert.equal(getFormattedHistory(cid).length, 2);
        assert.equal(getFormattedHistory(cid)[0].parts[0].text, '¿Cómo están los bancos?');

        // 2. Contexto live: fecha El Salvador cuando se omite fecha + presencia de nuevos bloques + caché no mutada por RBAC
        const ctxDefault = await buildLiveProjectContext();
        assert.equal(ctxDefault.fecha_consulta, getDateStr(-1));
        assert.ok('flujo_caja_30d' in ctxDefault);
        assert.ok('pagos_programados' in ctxDefault);
        assert.ok('prestamos' in ctxDefault);
        assert.ok('creditos_flotas' in ctxDefault);
        assert.ok('bancos_gobernanza' in ctxDefault);
        assert.ok('andelsa_finanzas' in ctxDefault);

        // Verificar RBAC en askConversationalAgent interceptando generateWithGeminiFallback
        const gemSvc = require('../services/telegramGeminiService');
        const origGen = gemSvc.generateWithGeminiFallback;
        const origGetKey = gemSvc.getGeminiApiKey;
        const capturedInstructions = [];
        gemSvc.getGeminiApiKey = async () => 'fake-ai-key';
        gemSvc.generateWithGeminiFallback = async ({ config }) => {
            capturedInstructions.push(config.systemInstruction);
            return { text: '<b>Respuesta controlada</b>' };
        };

        try {
            await askConversationalAgent({
                user: { first_name: 'Ana', telegram_user_id: '404' },
                prompt: 'Dame resumen completo',
                chatId: 'rbac-chat-1',
                effectivePerms: {
                    isAdmin: false,
                    ventas: true,
                    saldos_banco: false,
                    saldos_chequera: false,
                    control_pagos: false,
                    finanzas_prestamos: false,
                    alertas: false
                }
            });
            assert.equal(capturedInstructions.length, 1);
            assert.ok(!capturedInstructions[0].includes('"prestamos":{"total_activos":3'));
            // Verificar que el caché original sigue conservando prestamos intacto para usuarios autorizados
            const ctxAfter = await buildLiveProjectContext();
            assert.equal(ctxAfter.prestamos?.total_activos, 3);
        } finally {
            gemSvc.generateWithGeminiFallback = origGen;
            gemSvc.getGeminiApiKey = origGetKey;
        }
    } finally {
        clearLiveContextCache();
        dbModule.getDb = origGetDb;
    }
});

test('Bloque C.4: localLlmFallbackService soporta todos los nuevos intents de sipe-nlu y los mapea correctamente', () => {
    for (const expectedIntent of [
        'consultar_flujo',
        'consultar_prestamos',
        'consultar_creditos',
        'consultar_centinela',
        'consultar_reaperturas',
        'consultar_cheques_vencidos',
        'consultar_aprobaciones',
        'consultar_flash',
        'generar_pdf',
        'generar_grafica',
        'generar_audio'
    ]) {
        assert.ok(ALLOWED_LOCAL_INTENTS.has(expectedIntent), `Falta intent ${expectedIntent}`);
    }

    assert.equal(mapLocalLlmIntentToCommandText({ intent: 'consultar_flash', confidence: 0.92 }), '/flash');
    assert.equal(mapLocalLlmIntentToCommandText({ intent: 'consultar_flujo', confidence: 0.88 }), '/flujo');
    assert.equal(mapLocalLlmIntentToCommandText({ intent: 'consultar_reaperturas', confidence: 0.85 }), '/reaperturas');
    assert.equal(mapLocalLlmIntentToCommandText({ intent: 'consultar_cheques_vencidos', confidence: 0.90 }), '/cheques_vencidos');
    assert.equal(
        mapLocalLlmIntentToCommandText({ intent: 'consultar_ventas', confidence: 0.91, stationId: '008', date: '2026-12-08' }),
        'Ventas de Puma Costa del Sol 2026-12-08'
    );
    assert.equal(mapLocalLlmIntentToCommandText({ intent: 'generar_pdf', confidence: 0.82 }), '/pdf');
    assert.equal(mapLocalLlmIntentToCommandText({ intent: 'conversacional', confidence: 0.99 }), null);
    assert.equal(mapLocalLlmIntentToCommandText({ intent: 'consultar_flash', confidence: 0.55 }), null);
});

test('Bloque D.1: Centinela 360° vigila tanques <24h sin cisterna, mora flotas y gobernanza pendiente', async () => {
    const res = await evaluateSentinelAlerts({
        todayOverride: '2026-12-09',
        overrides: {
            bancosData: { total: 95000, cuentas: [{ banco: 'BAC', cuenta: 'Operativa', num_cta: '001', saldo: 95000 }] },
            pagosData: [],
            prestamosRows: [],
            transitoData: { resumen: { efectivo_en_transito_48h_usd: 0, vales_sin_facturar_72h_usd: 0 }, remesas_en_transito: [], vales_pendientes_72h: [] },
            remesasSinAcreditar: [],
            cuentasRows: [],
            chequesRows: [],
            sobregirosRows: [],
            tanquesData: {
                tanques: [
                    { estacion: 'Puma Costa del Sol', nombre_combustible: 'Diésel', horas_restantes: 11.5, estado: 'critico', riesgo_real: 'emergencia_real', galones_en_ruta: 0 },
                    { estacion: 'Shell Chalchuapa', nombre_combustible: 'Regular', horas_restantes: 14, estado: 'critico', riesgo_real: 'cubierto_en_ruta', galones_en_ruta: 4000 }
                ]
            },
            creditosData: {
                resumen: { clientes_criticos_para_bloqueo: 2, total_saldo_vencido_usd: 14200.5 },
                clientes: [{ cliente: 'Transporte Norte', dias_mora: 18, nivel_riesgo: 'critico' }]
            },
            reaperturasRows: [{ id: 15, cuenta_bancaria_id: 2, fecha_corte: '2026-11-30', solicitado_por_nombre: 'Dania' }],
            aprobacionesRows: [{ id: 22, titulo: 'Cheque Proveedor', monto_usd: 8200 }]
        }
    });

    assert.equal(res.hasAlerts, true);
    assert.equal(res.severity, 'critico');
    assert.ok(res.alertKeys.includes('TANQUES_CRITICOS'));
    assert.ok(res.alertKeys.includes('FLOTAS_MORA_CRITICA'));
    assert.ok(res.alertKeys.includes('REAPERTURAS_PENDIENTES'));
    assert.ok(res.alertKeys.includes('APROBACIONES_PENDIENTES'));
    assert.equal(res.abastecimiento.emergencias_reales_count, 1);
    assert.equal(res.abastecimiento.cubiertos_en_ruta_count, 1);

    const html = formatSentinelMessage(res);
    assert.ok(html.includes('TANQUES CRÍTICOS SIN CISTERNA'));
    assert.ok(html.includes('CRÉDITOS DE FLOTAS'));
    assert.ok(html.includes('GOBERNANZA PENDIENTE'));

    const sentinelMarkup = getSentinelInlineMarkup();
    const cbList = sentinelMarkup.inline_keyboard.flat().map(b => b.callback_data);
    assert.ok(cbList.includes('tg_bank:reap:list'));
    assert.ok(cbList.includes('tg_fin:cred:critico'));
});

test('Bloque D.2: /flash, NLU briefing, formateo RBAC, menú inline y /ayuda actualizada', () => {
    assert.equal(parseNaturalLanguageQuery('/flash').isFlashEjecutivo, true);
    assert.equal(parseNaturalLanguageQuery('cómo amanecimos hoy').isFlashEjecutivo, true);
    assert.equal(parseNaturalLanguageQuery('dame el briefing ejecutivo').isFlashEjecutivo, true);

    const sampleFlash = {
        fecha: '2026-12-09',
        fecha_texto: 'miércoles, 9 de diciembre de 2026',
        kpi: {
            ventas_ayer_usd: 48200,
            ventas_ayer_galones: 13500,
            ventas_hoy_usd: 0,
            liquidez_bancos_usd: 110000,
            compromisos_48h_usd: 22500,
            emergencias_reales_count: 1,
            cubiertos_en_ruta_count: 0
        },
        ventas_ayer: {
            fecha: '2026-12-08',
            estaciones: [{ estacion: 'Puma Miraflores', venta_monto: 12500, galones: 3500 }]
        },
        total_bancos_cuentas: 14,
        compromisos_48h: [{ descripcion: 'Pago Puma' }],
        tanques_criticos: [{ estacion: 'Shell Poliedro', nombre_combustible: 'Súper', horas_restantes: 16, riesgo_real: 'emergencia_real' }],
        diagnostico_ia: 'Operación sólida y liquidez suficiente.'
    };

    const htmlAdmin = formatFlashEjecutivoTelegramMessage(sampleFlash, { isAdmin: true });
    assert.ok(htmlAdmin.includes('FLASH EJECUTIVO 360°'));
    assert.ok(htmlAdmin.includes('Puma Miraflores'));
    assert.ok(htmlAdmin.includes('LIQUIDEZ EN BANCOS'));
    assert.ok(htmlAdmin.includes('Shell Poliedro'));

    // Usuario sin permiso de bancos ni ventas no ve montos financieros privados
    const htmlRestricted = formatFlashEjecutivoTelegramMessage(sampleFlash, {
        isAdmin: false,
        ventas: false,
        saldos_banco: false,
        control_pagos: false,
        alertas: true
    });
    assert.equal(htmlRestricted.includes('LIQUIDEZ EN BANCOS'), false);
    assert.equal(htmlRestricted.includes('Puma Miraflores'), false);
    assert.ok(htmlRestricted.includes('Shell Poliedro'));

    const flashBtns = getFlashInlineMarkup().inline_keyboard.flat().map(b => b.callback_data);
    assert.deepEqual(flashBtns, ['tg_ctx:audio_briefing', 'tg_sent:refresh', 'tg_chr:ventas', 'tg_ctx:dossier_pdf']);

    const mainMenuBtns = getMainInlineMenuMarkup().inline_keyboard.flat().map(b => b.callback_data);
    assert.ok(mainMenuBtns.includes('menu_act:flash'));
    assert.ok(mainMenuBtns.includes('tg_sent:refresh'));

    const helpHtml = formatHelpMessage();
    for (const cmd of ['/flash', '/reaperturas', '/cheques_vencidos', '/auditoria_cortes', '/dossier', '/salud']) {
        assert.ok(helpHtml.includes(cmd), `La ayuda debe documentar ${cmd}`);
    }
});

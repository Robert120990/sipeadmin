process.env.NODE_ENV = 'test';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const dbModule = require('../db');
const botService = require('../services/telegramBotService');
const productivityService = require('../services/telegramProductivityService');
const feedbackContextService = require('../services/telegramFeedbackAndContextService');
const alertsBroadcastService = require('../services/telegramAlertsBroadcastService');
const scheduleParserService = require('../services/telegramSpanishScheduleParser');
const controlPagosService = require('../services/telegramControlPagosAndBirthdaysService');

function createMockPagosDatabases({
    vencimientos = [],
    abonos = [],
    meta = [],
    tgUsers = [],
    sipeUsers = [],
    rolePerms = []
} = {}) {
    const venState = vencimientos.map(v => ({ ...v }));
    const abonoState = abonos.map(a => ({ ...a }));
    const metaState = meta.map(m => ({ ...m }));
    const bitacoraLogs = [];
    const tgBitacora = [];
    let nextAbonoId = abonoState.reduce((m, a) => Math.max(m, Number(a.id || 0)), 0) + 1;

    const db = {
        _state: { abonoState, metaState, bitacoraLogs, tgBitacora },
        async query(sql, params = []) {
            const q = String(sql).replace(/\s+/g, ' ').trim();

            if (/^CREATE TABLE IF NOT EXISTS/i.test(q) || /^ALTER TABLE/i.test(q)) {
                return [{ affectedRows: 0 }];
            }
            if (/^SELECT COLUMN_NAME FROM INFORMATION_SCHEMA\.COLUMNS/i.test(q)) {
                return [[
                    { COLUMN_NAME: 'beneficiario' },
                    { COLUMN_NAME: 'cheque_id' }
                ]];
            }
            if (/FROM telegram_usuarios WHERE telegram_user_id = \?/i.test(q)) {
                const found = tgUsers.filter(u => String(u.telegram_user_id) === String(params[0]));
                return [found];
            }
            if (/^UPDATE telegram_usuarios SET telegram_username/i.test(q)) {
                return [{ affectedRows: 1 }];
            }
            if (/FROM users u LEFT JOIN roles r/i.test(q) && /WHERE u\.id = \?/i.test(q)) {
                const u = sipeUsers.find(x => Number(x.id) === Number(params[0]));
                if (!u) return [[]];
                const perms = rolePerms
                    .filter(p => Number(p.role_id) === Number(u.role_id))
                    .map(p => p.name)
                    .join(',');
                return [[{ ...u, permissions: perms }]];
            }
            if (/FROM role_permissions rp INNER JOIN permissions p/i.test(q)) {
                return [rolePerms.filter(p => Number(p.role_id) === Number(params[0])).map(p => ({ name: p.name }))];
            }
            if (/FROM recordatorios_vencimientos_meta WHERE vencimiento_id = \?/i.test(q)) {
                return [metaState.filter(m => Number(m.vencimiento_id) === Number(params[0]))];
            }
            if (/FROM recordatorios_pagos_abonos/i.test(q)) {
                const venId = Number(params[0]);
                return [abonoState.filter(a => Number(a.vencimiento_id) === venId)];
            }
            if (/^INSERT INTO recordatorios_pagos_abonos/i.test(q)) {
                const id = nextAbonoId++;
                abonoState.push({
                    id,
                    vencimiento_id: Number(params[0]),
                    recordatorio_id: Number(params[1]),
                    ubicacion: params[2],
                    descripcion_ref: params[3],
                    tipo_operacion: params[4],
                    metodo_pago: params[5],
                    cuenta_bancaria_id: params[6],
                    cuenta_label: params[7],
                    tarjeta_ref: params[8],
                    fecha_pago: params[9],
                    monto: Number(params[10]),
                    notas: params[11],
                    estado_conciliacion: params[12],
                    created_by: params[13]
                });
                return [{ insertId: id, affectedRows: 1 }];
            }
            if (/^INSERT INTO recordatorios_vencimientos_meta/i.test(q)) {
                const venId = Number(params[0]);
                const idx = metaState.findIndex(m => Number(m.vencimiento_id) === venId);
                const row = {
                    vencimiento_id: venId,
                    recordatorio_id: Number(params[1]),
                    tipo_operacion: params[2],
                    metodo_pago_preferido: params[3],
                    cuenta_bancaria_id: params[4],
                    cuenta_label: params[5],
                    tarjeta_ref: params[6],
                    updated_by: params[7]
                };
                if (idx >= 0) metaState[idx] = { ...metaState[idx], ...row };
                else metaState.push(row);
                return [{ affectedRows: 1 }];
            }
            if (/^INSERT INTO bitacora_logs/i.test(q)) {
                bitacoraLogs.push({ user_id: params[0], username: params[1], entidad_id: params[2], detalles: params[3] });
                return [{ insertId: bitacoraLogs.length, affectedRows: 1 }];
            }
            if (/^INSERT INTO telegram_bitacora/i.test(q)) {
                tgBitacora.push({ telegram_user_id: params[0], comando: params[1], consulta: params[2] });
                return [{ insertId: tgBitacora.length, affectedRows: 1 }];
            }
            return [[]];
        }
    };

    const externalDb = {
        _state: { venState },
        async query(sql, params = []) {
            const q = String(sql).replace(/\s+/g, ' ').trim();
            if (/FROM web_rc_recordatorios_vencimientos a/i.test(q) && /WHERE a\.id = \?/i.test(q)) {
                const vid = Number(params[0]);
                return [venState.filter(v => Number(v.id) === vid)];
            }
            if (/^UPDATE web_rc_recordatorios_vencimientos SET estado = \?, fecha_cancelacion = \?, forma_pago = \? WHERE id = \?/i.test(q)) {
                const row = venState.find(v => Number(v.id) === Number(params[3]));
                if (row) {
                    row.estado = params[0];
                    row.legacy_estado = params[0];
                    row.fecha_cancelacion = params[1];
                    row.forma_pago = params[2];
                }
                return [{ affectedRows: row ? 1 : 0 }];
            }
            return [[]];
        }
    };

    return { db, externalDb };
}

describe('Control de Pagos Telegram: Acción Segura en 2 Pasos y Contratos Modulares', () => {
    it('1. Contratos de modularización: referencias idénticas y mapas compartidos entre submódulos', () => {
        assert.ok(Object.keys(botService).length >= 99);
        assert.strictEqual(botService.pendingFeedbackUsers, feedbackContextService.pendingFeedbackUsers);
        assert.strictEqual(botService.userConversationContext, feedbackContextService.userConversationContext);
        assert.strictEqual(botService.pendingAlertJustifications, feedbackContextService.pendingAlertJustifications);
        assert.strictEqual(botService.broadcastDiscrepancyAlerts, alertsBroadcastService.broadcastDiscrepancyAlerts);
        assert.strictEqual(botService.broadcastCustomAlert, alertsBroadcastService.broadcastCustomAlert);
        assert.strictEqual(botService.formatDiscrepancyAlertMessage, alertsBroadcastService.formatDiscrepancyAlertMessage);
        assert.strictEqual(botService.getDiscrepancyInlineMarkup, alertsBroadcastService.getDiscrepancyInlineMarkup);

        assert.strictEqual(productivityService.extractDateAndTimeFromSpanish, scheduleParserService.extractDateAndTimeFromSpanish);
        assert.strictEqual(productivityService.parseMultiUserTaskInput, scheduleParserService.parseMultiUserTaskInput);
        assert.strictEqual(productivityService.parseScheduleEventInput, scheduleParserService.parseScheduleEventInput);
        assert.strictEqual(productivityService.getControlPagosDetailedData, controlPagosService.getControlPagosDetailedData);
        assert.strictEqual(productivityService.formatControlPagosMessage, controlPagosService.formatControlPagosMessage);
        assert.strictEqual(productivityService.getControlPagosInlineMarkup, controlPagosService.getControlPagosInlineMarkup);
        assert.strictEqual(productivityService.handleControlPagosPayCallback, controlPagosService.handleControlPagosPayCallback);
        assert.strictEqual(botService.handleControlPagosPayCallback, controlPagosService.handleControlPagosPayCallback);
    });

    it('2. getControlPagosInlineMarkup incluye botón compacto "✅ Marcar Pagado" (tg_pago:pay:<id>) para pendientes', () => {
        const markup = controlPagosService.getControlPagosInlineMarkup({
            filterMode: 'resumen',
            pagos: [
                { id: 301, descripcion: 'Energía DELSUR', estado_pago: 'PENDIENTE' },
                { id: 302, descripcion: 'Agua ANDA', estado_pago: 'CANCELADO' }
            ]
        });

        const flatButtons = markup.inline_keyboard.flat();
        const payBtn = flatButtons.find(b => b.callback_data === 'tg_pago:pay:301');
        assert.ok(payBtn, 'Debe incluir botón tg_pago:pay:301');
        assert.strictEqual(payBtn.text, '✅ Marcar Pagado');
        assert.strictEqual(flatButtons.some(b => b.callback_data === 'tg_pago:pay:302'), false);
    });

    it('3. Bloquea usuario sin permiso (403 / mensaje denegado) en paso 1 y paso 2 sin mutar BD', async () => {
        const { db, externalDb } = createMockPagosDatabases({
            vencimientos: [
                { id: 401, id_recordatorio: 10, vence: '2026-12-01', legacy_estado: 'P', estado: 'P', descripcion: 'Alquiler Costa', monto: 1200, ubicacion: 'COSTA DEL SOL', forma_pago: '' }
            ]
        });

        const readOnlyPerms = {
            isAdmin: false,
            inactiveInSipe: false,
            control_pagos: true,
            saldos_banco: true,
            sipePermissions: ['/dashboard/bancos/reportes/saldos-bancos']
        };

        assert.strictEqual(controlPagosService.canUserManageControlPagos(readOnlyPerms), false);

        const directRes = await controlPagosService.markControlPagoAsPaidFromTelegram({
            db,
            externalDb,
            vencimientoId: 401,
            tgUser: { telegram_user_id: '555001', first_name: 'Consulta' },
            effPerms: readOnlyPerms
        });
        assert.strictEqual(directRes.ok, false);
        assert.strictEqual(directRes.status, 403);
        assert.match(directRes.message, /permiso/i);

        const answers = [];
        const sent = [];
        const transport = {
            answerCallbackQuery: async (_id, text) => answers.push(text),
            sendTelegramMessage: async (_cid, html, markup) => {
                sent.push({ html, markup });
                return { message_id: sent.length };
            },
            editMessageReplyMarkup: async () => {}
        };

        const handledStep1 = await controlPagosService.handleControlPagosPayCallback({
            db,
            externalDb,
            cq: { id: 'cq_forbid_1', data: 'tg_pago:pay:401', message: { chat: { id: 555001 }, message_id: 10 } },
            tgUser: { telegram_user_id: '555001', first_name: 'Consulta' },
            effPerms: readOnlyPerms,
            transport
        });
        assert.strictEqual(handledStep1, true);
        assert.match(answers[0], /403|sin permiso/i);
        assert.match(sent[0].html, /Permiso denegado \(403\)/i);

        const handledStep2 = await controlPagosService.handleControlPagosPayCallback({
            db,
            externalDb,
            cq: { id: 'cq_forbid_2', data: 'tg_pago:payok:401', message: { chat: { id: 555001 }, message_id: 11 } },
            tgUser: { telegram_user_id: '555001', first_name: 'Consulta' },
            effPerms: readOnlyPerms,
            transport
        });
        assert.strictEqual(handledStep2, true);
        assert.match(answers[1], /403|sin permiso/i);
        assert.strictEqual(db._state.abonoState.length, 0);
        assert.strictEqual(externalDb._state.venState[0].estado, 'P');
    });

    it('4. Paso 1 (tg_pago:pay:<id>) pide confirmación inline y Paso cancel (tg_pago:cancel:<id>) aborta sin cambios', async () => {
        const { db, externalDb } = createMockPagosDatabases({
            vencimientos: [
                { id: 402, id_recordatorio: 20, vence: '2026-12-05', legacy_estado: 'P', estado: 'P', descripcion: 'Factura Agua ANDA', monto: 350, ubicacion: 'MIRAFLORES', forma_pago: '' }
            ],
            abonos: [
                { id: 1, vencimiento_id: 402, monto: 100, fecha_pago: '2026-12-01', metodo_pago: 'TRANSFERENCIA', tipo_operacion: 'CXP' }
            ]
        });

        const managerPerms = {
            isAdmin: false,
            inactiveInSipe: false,
            control_pagos: true,
            sipePermissions: ['manage_recordatorios'],
            linkedUser: { id: 7, username: 'tesoreria', nombre: 'Tesorería SIPE' }
        };

        const answers = [];
        const sent = [];
        const edited = [];
        const transport = {
            answerCallbackQuery: async (_id, text) => answers.push(text),
            sendTelegramMessage: async (_cid, html, markup) => {
                sent.push({ html, markup });
                return { message_id: sent.length };
            },
            editMessageReplyMarkup: async (chatId, messageId, markup) => {
                edited.push({ chatId, messageId, markup });
            }
        };

        // Paso 1: solicitar confirmación
        const h1 = await controlPagosService.handleControlPagosPayCallback({
            db,
            externalDb,
            cq: { id: 'cq_pay_1', data: 'tg_pago:pay:402', message: { chat: { id: 777001 }, message_id: 21 } },
            tgUser: { telegram_user_id: '777001', first_name: 'Tesorería' },
            effPerms: managerPerms,
            transport
        });
        assert.strictEqual(h1, true);
        assert.match(sent[0].html, /CONFIRMAR PAGO EN CONTROL DE PAGOS/);
        assert.match(sent[0].html, /\$250\.00/);
        const buttons = sent[0].markup.inline_keyboard.flat();
        assert.strictEqual(buttons.length, 2);
        const payokMatch = /^tg_pago:payok:([0-9a-f]{10})$/.exec(buttons[0].callback_data);
        assert.ok(payokMatch, `Se esperaba token criptográfico de 10 hex chars, recibido: ${buttons[0].callback_data}`);
        const confirmId = payokMatch[1];
        assert.strictEqual(buttons[1].callback_data, `tg_pago:cancel:${confirmId}`);
        assert.strictEqual(buttons[0].text, '✅ Confirmar Pago');
        assert.strictEqual(buttons[1].text, '❌ Cancelar');
        assert.ok(controlPagosService.pendingControlPagosConfirmations.has(confirmId));
        assert.strictEqual(db._state.abonoState.length, 1);
        assert.strictEqual(externalDb._state.venState[0].estado, 'P');

        // Cancelar en paso 2 usando confirmId válido
        const hCancel = await controlPagosService.handleControlPagosPayCallback({
            db,
            externalDb,
            cq: { id: 'cq_cancel_1', data: `tg_pago:cancel:${confirmId}`, message: { chat: { id: 777001 }, message_id: 22 } },
            tgUser: { telegram_user_id: '777001', first_name: 'Tesorería' },
            effPerms: managerPerms,
            transport
        });
        assert.strictEqual(hCancel, true);
        assert.match(answers[1], /cancelado/i);
        assert.strictEqual(edited.length, 1);
        assert.match(sent[1].html, /Operación cancelada/i);
        assert.strictEqual(controlPagosService.pendingControlPagosConfirmations.has(confirmId), false);
        assert.strictEqual(db._state.abonoState.length, 1);
        assert.strictEqual(externalDb._state.venState[0].estado, 'P');
    });

    it('5. Paso 2 (tg_pago:payok:<confirmId>) liquida atómicamente vía telegramBotService.handleCallbackQuery y previene reutilización/doble pago', async () => {
        controlPagosService.clearPendingControlPagosConfirmations();
        const { db, externalDb } = createMockPagosDatabases({
            vencimientos: [
                { id: 403, id_recordatorio: 30, vence: '2026-12-08', legacy_estado: 'P', estado: 'P', descripcion: 'Seguro Estación Poliedro', monto: 500, ubicacion: 'POLIEDRO', forma_pago: '' }
            ],
            meta: [
                { vencimiento_id: 403, recordatorio_id: 30, tipo_operacion: 'GASTO', metodo_pago_preferido: 'TRANSFERENCIA', cuenta_bancaria_id: 12, cuenta_label: '[BAC] Cuenta Operativa - (1234)' }
            ],
            tgUsers: [
                { id: 88, user_id: 15, telegram_user_id: '888001', telegram_username: '@gerente_pagos', first_name: 'Gerente', last_name: 'Pagos', activo: 1 }
            ],
            sipeUsers: [
                { id: 15, username: 'gpagos', nombre: 'Gerente Pagos', status: 'active', role_id: 5, role_name: 'Pagos' }
            ],
            rolePerms: [
                { role_id: 5, name: '/dashboard/operaciones/recordatorios' }
            ]
        });

        const origGetDb = dbModule.getDb;
        const origGetExternalDb = dbModule.getExternalDb;
        const axios = require('axios');
        const origAxiosPost = axios.post;
        const telegramCalls = [];

        dbModule.getDb = () => db;
        dbModule.getExternalDb = async () => externalDb;
        process.env.TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || '123456:TEST_TOKEN_FOR_UNIT_TESTS';
        axios.post = async (url, payload) => {
            telegramCalls.push({ url, payload });
            return { data: { ok: true, result: { message_id: telegramCalls.length } } };
        };

        try {
            // Paso 1 vía handleCallbackQuery para obtener confirmId criptográfico
            await botService.handleCallbackQuery({
                id: 'cq_pay_step1',
                from: { id: 888001, username: 'gerente_pagos', first_name: 'Gerente' },
                data: 'tg_pago:pay:403',
                message: { chat: { id: 888001 }, message_id: 49 }
            });

            const step1Send = telegramCalls.find(c => String(c.url).includes('/sendMessage'));
            assert.ok(step1Send, 'Paso 1 debe enviar tarjeta de confirmación');
            const step1Btns = step1Send.payload.reply_markup.inline_keyboard.flat();
            const confirmMatch = /^tg_pago:payok:([0-9a-f]{10})$/.exec(step1Btns[0].callback_data);
            assert.ok(confirmMatch, 'Botón de confirmación debe usar token criptográfico one-time');
            const confirmId = confirmMatch[1];

            // Paso 2 con confirmId válido
            await botService.handleCallbackQuery({
                id: 'cq_payok_1',
                from: { id: 888001, username: 'gerente_pagos', first_name: 'Gerente' },
                data: `tg_pago:payok:${confirmId}`,
                message: { chat: { id: 888001 }, message_id: 50 }
            });

            // Verificar liquidación completa en ambos almacenes y bitácora
            assert.strictEqual(db._state.abonoState.length, 1);
            assert.strictEqual(db._state.abonoState[0].monto, 500);
            assert.strictEqual(db._state.abonoState[0].tipo_operacion, 'GASTO');
            assert.strictEqual(db._state.abonoState[0].cuenta_bancaria_id, 12);
            assert.strictEqual(externalDb._state.venState[0].estado, 'C');
            assert.ok(externalDb._state.venState[0].fecha_cancelacion);
            assert.strictEqual(db._state.bitacoraLogs.length, 1);
            assert.strictEqual(controlPagosService.pendingControlPagosConfirmations.has(confirmId), false);

            const confirmSend = telegramCalls.filter(c => String(c.url).includes('/sendMessage')).pop();
            assert.ok(confirmSend, 'Debe enviar confirmación HTML en Telegram');
            assert.match(confirmSend.payload.text, /PAGO CONFIRMADO EN CONTROL DE PAGOS/);
            assert.match(confirmSend.payload.text, /\$500\.00/);
            assert.match(confirmSend.payload.text, /CANCELADO/);

            // Reintento con el mismo confirmId (token reutilizado) debe ser rechazado sin duplicar abono
            await botService.handleCallbackQuery({
                id: 'cq_payok_reuse',
                from: { id: 888001, username: 'gerente_pagos', first_name: 'Gerente' },
                data: `tg_pago:payok:${confirmId}`,
                message: { chat: { id: 888001 }, message_id: 51 }
            });
            assert.strictEqual(db._state.abonoState.length, 1);
            const reuseAnswer = telegramCalls.filter(c => String(c.url).includes('/answerCallbackQuery')).pop();
            assert.match(reuseAnswer.payload.text, /inválida|expirada|utilizada/i);
        } finally {
            dbModule.getDb = origGetDb;
            dbModule.getExternalDb = origGetExternalDb;
            axios.post = origAxiosPost;
            controlPagosService.clearPendingControlPagosConfirmations();
        }
    });

    it('6. Regresión seguridad (c): tg_pago:payok/cancel rechaza token numérico directo, falsificado, expirado, reutilizado y de otro telegram_user_id', async () => {
        controlPagosService.clearPendingControlPagosConfirmations();
        const { db, externalDb } = createMockPagosDatabases({
            vencimientos: [
                { id: 404, id_recordatorio: 40, vence: '2026-12-10', legacy_estado: 'P', estado: 'P', descripcion: 'Proveedor Combustible', monto: 900, ubicacion: 'MIRAFLORES', forma_pago: '' }
            ]
        });

        const ownerPerms = {
            isAdmin: false,
            inactiveInSipe: false,
            sipePermissions: ['manage_recordatorios'],
            linkedUser: { id: 20, username: 'owner_pagos', nombre: 'Owner Pagos' }
        };
        const otherManagerPerms = {
            isAdmin: false,
            inactiveInSipe: false,
            sipePermissions: ['manage_recordatorios'],
            linkedUser: { id: 21, username: 'other_pagos', nombre: 'Otro Gestor' }
        };

        const answers = [];
        const sent = [];
        const transport = {
            answerCallbackQuery: async (_id, text) => answers.push(text),
            sendTelegramMessage: async (_cid, html, markup) => {
                sent.push({ html, markup });
                return { message_id: sent.length };
            },
            editMessageReplyMarkup: async () => {}
        };

        // 1) Token numérico directo (tg_pago:payok:404) y falsificado (tg_pago:payok:deadbeef00) deben rechazarse
        await controlPagosService.handleControlPagosPayCallback({
            db,
            externalDb,
            cq: { id: 'cq_direct', data: 'tg_pago:payok:404', message: { chat: { id: 910001 }, message_id: 1 } },
            tgUser: { telegram_user_id: '910001', first_name: 'Owner' },
            effPerms: ownerPerms,
            transport
        });
        await controlPagosService.handleControlPagosPayCallback({
            db,
            externalDb,
            cq: { id: 'cq_forged', data: 'tg_pago:payok:deadbeef00', message: { chat: { id: 910001 }, message_id: 2 } },
            tgUser: { telegram_user_id: '910001', first_name: 'Owner' },
            effPerms: ownerPerms,
            transport
        });
        assert.match(answers[0], /inválida|expirada/i);
        assert.match(answers[1], /inválida|expirada/i);
        assert.strictEqual(db._state.abonoState.length, 0);

        // 2) Generar confirmId válido en Paso 1
        await controlPagosService.handleControlPagosPayCallback({
            db,
            externalDb,
            cq: { id: 'cq_gen', data: 'tg_pago:pay:404', message: { chat: { id: 910001 }, message_id: 3 } },
            tgUser: { telegram_user_id: '910001', first_name: 'Owner' },
            effPerms: ownerPerms,
            transport
        });
        const genMarkup = sent[sent.length - 1].markup.inline_keyboard.flat();
        const confirmId = genMarkup[0].callback_data.split(':')[2];
        assert.ok(controlPagosService.pendingControlPagosConfirmations.has(confirmId));

        // 3) Otro telegram_user_id no puede confirmar ni cancelar el confirmId del dueño, y no lo consume
        await controlPagosService.handleControlPagosPayCallback({
            db,
            externalDb,
            cq: { id: 'cq_other_ok', data: `tg_pago:payok:${confirmId}`, message: { chat: { id: 910002 }, message_id: 4 } },
            tgUser: { telegram_user_id: '910002', first_name: 'Intruso' },
            effPerms: otherManagerPerms,
            transport
        });
        await controlPagosService.handleControlPagosPayCallback({
            db,
            externalDb,
            cq: { id: 'cq_other_cancel', data: `tg_pago:cancel:${confirmId}`, message: { chat: { id: 910002 }, message_id: 5 } },
            tgUser: { telegram_user_id: '910002', first_name: 'Intruso' },
            effPerms: otherManagerPerms,
            transport
        });
        assert.match(answers[3], /Solo el usuario que inició/i);
        assert.match(answers[4], /Solo el usuario que inició/i);
        assert.ok(controlPagosService.pendingControlPagosConfirmations.has(confirmId), 'Token del dueño no debe ser consumido por otro usuario');
        assert.strictEqual(db._state.abonoState.length, 0);

        // 4) Token expirado debe rechazarse y limpiarse del Map
        const entry = controlPagosService.pendingControlPagosConfirmations.get(confirmId);
        entry.expiresAt = Date.now() - 1000;
        await controlPagosService.handleControlPagosPayCallback({
            db,
            externalDb,
            cq: { id: 'cq_exp', data: `tg_pago:payok:${confirmId}`, message: { chat: { id: 910001 }, message_id: 6 } },
            tgUser: { telegram_user_id: '910001', first_name: 'Owner' },
            effPerms: ownerPerms,
            transport
        });
        assert.match(answers[5], /expirada|expiró/i);
        assert.strictEqual(controlPagosService.pendingControlPagosConfirmations.has(confirmId), false);
        assert.strictEqual(db._state.abonoState.length, 0);
        assert.strictEqual(externalDb._state.venState[0].estado, 'P');

        // 5) Map acotado a máx. 200 entradas
        for (let i = 0; i < 210; i++) {
            controlPagosService.pendingControlPagosConfirmations.set(`aaaaaaaa0${i}`.slice(-10), {
                confirmId: `aaaaaaaa0${i}`.slice(-10),
                vencimientoId: 1,
                ownerTelegramUserId: '910001',
                expiresAt: Date.now() + 60000
            });
        }
        controlPagosService.prunePendingControlPagosConfirmations(200);
        assert.ok(controlPagosService.pendingControlPagosConfirmations.size <= 200);
        controlPagosService.clearPendingControlPagosConfirmations();
    });
});

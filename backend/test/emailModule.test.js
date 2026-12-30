const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const express = require('express');

const emailService = require('../services/emailService');
const emailAiService = require('../services/emailAiService');
const { createEmailRouter, hasCredentialTargetChanged, hasEmailAccess } = require('../routes/email');
const { sanitizeData } = require('../middleware/bitacora');
const { isEncryptedSecret } = require('../utils/secretCrypto');

const startTestServer = (router, mockUser = null) => {
    const app = express();
    app.use(express.json({ limit: '5mb' }));
    if (mockUser) {
        app.use((req, _res, next) => { req.user = mockUser; next(); });
    }
    app.use('/api/email', router);
    return new Promise((resolve) => {
        const server = app.listen(0, '127.0.0.1', () => {
            const addr = server.address();
            resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
        });
    });
};

const requestJson = (url, options = {}) => new Promise((resolve, reject) => {
    const u = new URL(url);
    const body = options.body !== undefined ? JSON.stringify(options.body) : null;
    const req = http.request({
        hostname: u.hostname,
        port: u.port,
        path: u.pathname + u.search,
        method: options.method || 'GET',
        headers: {
            ...(body ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } : {}),
            ...(options.headers || {})
        }
    }, (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
            const raw = Buffer.concat(chunks).toString('utf8');
            let json = null;
            try { json = JSON.parse(raw); } catch { /* noop */ }
            resolve({ status: res.statusCode, json, raw });
        });
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
});

test('emailService: valores predefinidos usan box5644.bluehost.com con IMAP 993 y SMTP 465 SSL/TLS', () => {
    assert.equal(emailService.DEFAULT_EMAIL_GLOBAL_SETTINGS.defaultImapHost, 'box5644.bluehost.com');
    assert.equal(emailService.DEFAULT_EMAIL_GLOBAL_SETTINGS.defaultImapPort, 993);
    assert.equal(emailService.DEFAULT_EMAIL_GLOBAL_SETTINGS.defaultImapSecure, true);
    assert.equal(emailService.DEFAULT_EMAIL_GLOBAL_SETTINGS.defaultSmtpHost, 'box5644.bluehost.com');
    assert.equal(emailService.DEFAULT_EMAIL_GLOBAL_SETTINGS.defaultSmtpPort, 465);
    assert.equal(emailService.DEFAULT_EMAIL_GLOBAL_SETTINGS.defaultSmtpSecure, true);
});

test('emailService: cifrado AES-256-GCM con secretCrypto es reversible e idempotente', () => {
    const plain = 'ClaveSmtpSuperSegura#2026!';
    const enc = emailService.encryptPassword(plain);
    assert.ok(isEncryptedSecret(enc), 'Debe usar prefijo enc:v1: de secretCrypto');
    assert.notEqual(enc, plain);
    assert.equal(emailService.decryptPassword(enc), plain);
    assert.equal(emailService.encryptPassword(''), '');
    assert.equal(emailService.decryptPassword(''), '');
});

test('emailService: anti-SSRF bloquea localhost, IPs privadas, reservadas e IPv6 mapeadas', () => {
    const blocked = [
        'localhost',
        'sub.localhost',
        'mail.internal',
        '127.0.0.1',
        '10.0.0.1',
        '172.16.5.10',
        '192.168.1.1',
        '169.254.169.254',
        '::1',
        '::ffff:127.0.0.1',
        'fc00::1',
        'https://mail.sipesv.com',
        'mail.sipesv.com/path',
        'singlelabel'
    ];
    for (const h of blocked) {
        const res = emailService.validateMailHost(h);
        assert.equal(res.valid, false, `Host inseguro debió bloquearse: ${h}`);
    }
    assert.equal(emailService.validateMailHost('mail.sipesv.com').valid, true);
    assert.equal(emailService.validateMailHost('imap.gmail.com').valid, true);
});

test('emailService: validación de puertos, header injection y adjuntos', () => {
    assert.equal(emailService.validatePort(993, 993, 'imap'), 993);
    assert.throws(() => emailService.validatePort(22, 993, 'imap'));
    assert.throws(() => emailService.validatePort(8080, 465, 'smtp'));
    assert.equal(emailService.sanitizeHeaderValue('Hola\r\nBcc:evil@x.com'), 'Hola Bcc:evil@x.com');

    const badExt = emailService.validateAttachments([{ filename: 'malware.exe', contentBase64: Buffer.from('MZ').toString('base64') }]);
    assert.equal(badExt.valid, false);

    const goodAtt = emailService.validateAttachments([{ filename: 'estado.pdf', contentType: 'application/pdf', contentBase64: Buffer.from('%PDF-1.4').toString('base64') }]);
    assert.equal(goodAtt.valid, true);
    assert.equal(goodAtt.attachments.length, 1);
});

test('emailService: sanitizador HTML saliente elimina scripts, eventos on* y javascript:', () => {
    const dirty = '<div onclick="alert(1)"><script>evil()</script><p style="color:red;background-image:url(javascript:alert(1))">Hola</p><a href="javascript:alert(1)">mal</a><a href="https://admin.sipesv.com">ok</a></div>';
    const clean = emailService.sanitizeOutgoingEmailHtml(dirty);
    assert.ok(!clean.includes('<script'));
    assert.ok(!clean.includes('onclick'));
    assert.ok(!clean.includes('javascript:'));
    assert.ok(clean.includes('https://admin.sipesv.com'));
    assert.ok(clean.includes('rel="noopener noreferrer"'));
});

test('emailService: mergeHarvestedContacts prioriza dominios SIPE/ANDELSA/CMI y filtra no-reply', () => {
    const merged = emailService.mergeHarvestedContacts([], [
        { email: 'no-reply@sendgrid.net', name: 'Bot', sentCount: 0, recvCount: 10 },
        { email: 'externo@cliente.com', name: 'Cliente Externo', sentCount: 2, recvCount: 3 },
        { email: 'contabilidad@sipesv.com', name: 'Contabilidad SIPE', sentCount: 1, recvCount: 1 },
        { email: 'finanzas@andelsa.com.sv', name: 'Finanzas Andelsa', sentCount: 1, recvCount: 1 }
    ], { ownEmail: 'yo@sipesv.com' });

    assert.equal(merged.contacts.some((c) => c.email.includes('no-reply')), false);
    assert.equal(merged.priorityCount, 2);
    assert.equal(merged.contacts[0].email, 'contabilidad@sipesv.com');
});

test('bitacora: sanitizeData enmascara password, auth_username, contentBase64 y trunca html, body y prompt largos', () => {
    const sanitized = sanitizeData({
        email: 'user@sipesv.com',
        password: 'miPasswordSecreta',
        auth_username: 'secret_user',
        attachments: [{ filename: 'a.pdf', contentBase64: 'AAAABBBB' }],
        html: '<p>' + 'x'.repeat(500) + '</p>',
        body: 'correo confidencial '.repeat(40),
        prompt: 'instruccion extensa '.repeat(40)
    });
    assert.equal(sanitized.password, '***');
    assert.equal(sanitized.auth_username, '***');
    assert.equal(sanitized.attachments[0].contentBase64, '***');
    assert.match(sanitized.html, /contenido omitido/);
    assert.match(sanitized.body, /contenido omitido/);
    assert.match(sanitized.prompt, /contenido omitido/);
});

test('emailAiService: soporta draft, improve, summarize y reply_suggestions con Gemini mockeado', async () => {
    const mockGen = async ({ contents }) => {
        if (contents.includes('Instrucción del usuario')) {
            return { modelUsed: 'gemini-mock', text: JSON.stringify({ subject: 'Confirmación depósito', bodyText: 'Estimados...', bodyHtml: '<p>Estimados,<script>x()</script></p>' }) };
        }
        if (contents.includes('Texto a mejorar')) {
            return { modelUsed: 'gemini-mock', text: JSON.stringify({ subject: 'Asunto mejorado', bodyText: 'Texto formal.', bodyHtml: '<p>Texto formal.</p>' }) };
        }
        if (contents.includes('Contenido:')) {
            return { modelUsed: 'gemini-mock', text: JSON.stringify({ summary: 'Resumen ejecutivo.', keyPoints: ['Punto A'], actionItems: ['Responder hoy'], urgency: 'alta', detectedData: ['$1,422.00'] }) };
        }
        return { modelUsed: 'gemini-mock', text: JSON.stringify({ suggestions: [{ label: 'Confirmado', subject: 'Re: Test', bodyText: 'Recibido y confirmado.' }] }) };
    };

    const draft = await emailAiService.runEmailAiAssist({ mode: 'draft', prompt: 'Confirmar depósito' }, { generateWithGeminiFallback: mockGen });
    assert.equal(draft.subject, 'Confirmación depósito');
    assert.ok(!draft.bodyHtml.includes('<script'));

    const improve = await emailAiService.runEmailAiAssist({ mode: 'improve', body: 'hola revisa esto' }, { generateWithGeminiFallback: mockGen });
    assert.equal(improve.subject, 'Asunto mejorado');

    const summary = await emailAiService.runEmailAiAssist({ mode: 'summarize', body: 'Favor depositar $1,422.00' }, { generateWithGeminiFallback: mockGen });
    assert.equal(summary.urgency, 'alta');
    assert.deepEqual(summary.detectedData, ['$1,422.00']);

    const replies = await emailAiService.runEmailAiAssist({ mode: 'reply_suggestions', body: '¿Ya quedó el pago?' }, { generateWithGeminiFallback: mockGen });
    assert.equal(replies.suggestions.length, 1);
    assert.equal(replies.suggestions[0].label, 'Confirmado');
});

test('routes/email: RBAC fail-closed, anti-IDOR, credential-target-change y global-settings admin only', async () => {
    const accounts = new Map([
        [10, {
            id: 'acc-10',
            userId: 10,
            email: 'user10@sipesv.com',
            password: emailService.encryptPassword('oldPass!'),
            imap_host: 'mail.sipesv.com',
            imap_port: 993,
            imap_secure: 1,
            imap_tls_reject_unauthorized: 1,
            smtp_host: 'mail.sipesv.com',
            smtp_port: 465,
            smtp_secure: 1,
            smtp_tls_reject_unauthorized: 1,
            preferences_json: '{}',
            templates_json: '{}',
            contacts_json: '[]'
        }]
    ]);
    const mockDb = {
        async query(sql, params = []) {
            if (/FROM user_email_accounts WHERE userId = \?/i.test(sql)) {
                const row = accounts.get(Number(params[0]));
                return [row ? [row] : []];
            }
            if (/FROM system_config/i.test(sql)) return [[]];
            if (/SELECT email FROM users WHERE id = \?/i.test(sql)) return [[{ email: 'user10@sipesv.com' }]];
            if (/SELECT id, username FROM users WHERE LOWER\(email\)/i.test(sql)) return [[]];
            if (/SELECT userId, email FROM user_email_accounts WHERE LOWER\(email\)/i.test(sql)) return [[]];
            if (/INSERT INTO system_config/i.test(sql)) return [{ affectedRows: 1 }];
            return [[]];
        }
    };

    const noopAuth = (_req, _res, next) => next();

    // 1. Sin usuario -> 401
    const unauthRouter = createEmailRouter({ getDb: () => mockDb, authenticateToken: noopAuth });
    const unauthSrv = await startTestServer(unauthRouter, null);
    try {
        const res = await requestJson(`${unauthSrv.baseUrl}/api/email/config`);
        assert.equal(res.status, 401);
    } finally {
        unauthSrv.server.close();
    }

    // 2. Usuario sin permisos -> 403
    const noPermSrv = await startTestServer(unauthRouter, { id: 10, role_id: 2, role: 'Asistente', permissions: [] });
    try {
        const res = await requestJson(`${noPermSrv.baseUrl}/api/email/config`);
        assert.equal(res.status, 403);
    } finally {
        noPermSrv.server.close();
    }

    // 3. Usuario con view_email -> recibe DTO sin password y NO puede cambiar global-settings
    const userSrv = await startTestServer(unauthRouter, { id: 10, username: 'u10', role_id: 2, role: 'Asistente', permissions: ['view_email', 'edit_email'] });
    try {
        const cfgRes = await requestJson(`${userSrv.baseUrl}/api/email/config`);
        assert.equal(cfgRes.status, 200);
        assert.equal(cfgRes.json.configured, true);
        assert.equal(cfgRes.json.hasPassword, true);
        assert.equal(cfgRes.json.password, undefined, 'Nunca debe exponer password');

        const globRes = await requestJson(`${userSrv.baseUrl}/api/email/global-settings`, {
            method: 'PUT',
            body: { defaultImapHost: 'mail.sipesv.com' }
        });
        assert.equal(globRes.status, 403);

        // Cambiar host sin reingresar contraseña debe devolver 400
        const chgRes = await requestJson(`${userSrv.baseUrl}/api/email/config`, {
            method: 'POST',
            body: {
                email: 'user10@sipesv.com',
                imap_host: 'imap.gmail.com',
                smtp_host: 'smtp.gmail.com',
                imap_port: 993,
                smtp_port: 465
            }
        });
        assert.equal(chgRes.status, 400);
        assert.match(chgRes.json.message, /volver a ingresar la contraseña/i);
    } finally {
        userSrv.server.close();
    }

    // 4. Admin puede actualizar global-settings
    const adminSrv = await startTestServer(unauthRouter, { id: 1, username: 'admin', role_id: 1, role: 'Administrator', permissions: [] });
    try {
        const globRes = await requestJson(`${adminSrv.baseUrl}/api/email/global-settings`, {
            method: 'PUT',
            body: { defaultImapHost: 'mail.sipesv.com', defaultSmtpHost: 'mail.sipesv.com', maxAttachmentMb: 8 }
        });
        assert.equal(globRes.status, 200);
        assert.equal(globRes.json.settings.maxAttachmentMb, 8);
    } finally {
        adminSrv.server.close();
    }

    assert.equal(hasCredentialTargetChanged(accounts.get(10), { imapHost: 'other.com' }), true);
    assert.equal(hasEmailAccess({ role_id: 2, permissions: ['view_email'] }, 'create'), false);
    assert.equal(hasEmailAccess({ role_id: 2, permissions: ['/dashboard/correo'] }, 'send'), true);
});

test('no-regresión: ConfiguracionEmail.jsx intacto y frontend nuevo cumple reglas AGENTS.md', () => {
    const root = path.resolve(__dirname, '..', '..');
    const legacyEmailCfg = path.join(root, 'frontend/src/pages/ConfiguracionEmail.jsx');
    assert.ok(fs.existsSync(legacyEmailCfg), 'ConfiguracionEmail.jsx debe mantenerse intacto');

    const newFiles = [
        'frontend/src/pages/CorreoCorporativo.jsx',
        'frontend/src/components/email/ComposeEmailModal.jsx',
        'frontend/src/components/email/EmailSettingsPanel.jsx',
        'frontend/src/components/email/RichEmailEditor.jsx',
        'frontend/src/components/email/EmailRecipientsInput.jsx',
        'frontend/src/components/email/EmailAttachmentsBox.jsx',
        'frontend/src/components/email/EmailAttachmentPreviewModal.jsx',
        'frontend/src/components/email/EmailConfigModal.jsx',
        'frontend/src/components/email/EmailPushWatcher.jsx',
        'frontend/src/utils/emailHtmlUtils.js',
        'frontend/src/utils/emailSettingsUtils.js',
        'frontend/src/utils/emailAttachmentPreviewUtils.js',
        'frontend/src/utils/emailPushNotifications.js'
    ];
    for (const rel of newFiles) {
        const content = fs.readFileSync(path.join(root, rel), 'utf8');
        assert.ok(!content.includes('inv_token'), `${rel} no debe referenciar inv_token`);
        assert.ok(!content.includes('react-hot-toast'), `${rel} no debe usar react-hot-toast`);
        assert.ok(!content.includes('window.confirm'), `${rel} no debe usar window.confirm`);
        assert.ok(!content.includes('window.print'), `${rel} no debe usar window.print`);
        assert.ok(!content.includes('gridTemplateColumns'), `${rel} no debe usar gridTemplateColumns inline`);
        assert.ok(!content.includes('useInventory'), `${rel} no debe depender de useInventory`);
    }

    // Contratos de correcciones de auditoría
    const serverSrc = fs.readFileSync(path.join(root, 'backend/server.js'), 'utf8');
    assert.match(serverSrc, /mediaSrc:\s*\["'self'",\s*"blob:"\]/, 'CSP debe permitir mediaSrc self y blob para audio/video');

    const settingsSrc = fs.readFileSync(path.join(root, 'frontend/src/components/email/EmailSettingsPanel.jsx'), 'utf8');
    assert.ok(settingsSrc.includes("height: 'auto'"), 'EmailSettingsPanel textarea debe sobrescribir height: 42px global');
    assert.ok(settingsSrc.includes('autoRefreshMinutes'), 'EmailSettingsPanel debe exponer autoRefreshMinutes');

    const correoSrc = fs.readFileSync(path.join(root, 'frontend/src/pages/CorreoCorporativo.jsx'), 'utf8');
    for (const marker of ['detailReqSeqRef', 'listReqSeqRef', 'adjustMailboxUnseen', 'email-reading-body']) {
        assert.ok(correoSrc.includes(marker), `CorreoCorporativo.jsx debe incluir ${marker}`);
    }

    const previewSrc = fs.readFileSync(path.join(root, 'frontend/src/components/email/EmailAttachmentPreviewModal.jsx'), 'utf8');
    assert.ok(previewSrc.includes("'spreadsheet'"), 'EmailAttachmentPreviewModal debe soportar vista previa spreadsheet');

    // Contratos de notificaciones nativas en escritorio
    const watcherSrc = fs.readFileSync(path.join(root, 'frontend/src/components/email/EmailPushWatcher.jsx'), 'utf8');
    assert.ok(!watcherSrc.includes('document.hidden'), 'EmailPushWatcher no debe bloquear notificaciones cuando la pestaña está en segundo plano');
    assert.ok(watcherSrc.includes('updateUnreadDesktopBadge'), 'EmailPushWatcher debe actualizar badge de escritorio');
    assert.ok(watcherSrc.includes('pushSoundEnabled'), 'EmailPushWatcher debe respetar pushSoundEnabled');
    assert.ok(watcherSrc.includes('sipe-email-force-check'), 'EmailPushWatcher debe escuchar verificación manual');

    const pushUtilsSrc = fs.readFileSync(path.join(root, 'frontend/src/utils/emailPushNotifications.js'), 'utf8');
    assert.ok(pushUtilsSrc.includes('showNotification'), 'emailPushNotifications debe soportar respaldo Service Worker showNotification');
    assert.ok(pushUtilsSrc.includes('updateUnreadDesktopBadge'), 'emailPushNotifications debe exportar updateUnreadDesktopBadge');
    assert.ok(pushUtilsSrc.includes('getDesktopNotificationsEnabled'), 'emailPushNotifications debe exportar getDesktopNotificationsEnabled');
    assert.ok(pushUtilsSrc.includes('setDesktopNotificationsEnabled'), 'emailPushNotifications debe exportar setDesktopNotificationsEnabled');

    const swSrc = fs.readFileSync(path.join(root, 'frontend/public/sw.js'), 'utf8');
    assert.ok(swSrc.includes("addEventListener('notificationclick'"), 'sw.js debe manejar notificationclick');

    const bellSrc = fs.readFileSync(path.join(root, 'frontend/src/components/NotificationBell.jsx'), 'utf8');
    assert.ok(bellSrc.includes('requestPushNotificationPermission'), 'NotificationBell debe permitir activar notificaciones de escritorio');

    const notifCtxSrc = fs.readFileSync(path.join(root, 'frontend/src/context/NotificationContext.jsx'), 'utf8');
    assert.ok(notifCtxSrc.includes('showSystemPushNotification'), 'NotificationContext debe emitir notificaciones de escritorio en tiempo real');
});

test('routes/email: POST /config rechaza 409 si el correo coincide con username de otro usuario', async () => {
    const mockDb = {
        async query(sql) {
            if (/SELECT email FROM users WHERE id = \?/i.test(sql)) return [[{ email: '' }]];
            if (/SELECT id, username FROM users WHERE LOWER\(email\)/i.test(sql)) return [[]];
            if (/SELECT id, username FROM users WHERE LOWER\(username\)/i.test(sql)) {
                return [[{ id: 99, username: 'admin@sipesv.com' }]];
            }
            return [[]];
        }
    };
    const router = createEmailRouter({ getDb: () => mockDb, authenticateToken: (_req, _res, next) => next() });
    const srv = await startTestServer(router, { id: 10, username: 'u10', role_id: 2, role: 'Asistente', permissions: ['/dashboard/correo'] });
    try {
        const res = await requestJson(`${srv.baseUrl}/api/email/config`, {
            method: 'POST',
            body: {
                email: 'admin@sipesv.com',
                password: 'secret!',
                imap_host: 'mail.sipesv.com',
                smtp_host: 'mail.sipesv.com',
                imap_port: 993,
                smtp_port: 465
            }
        });
        assert.equal(res.status, 409);
        assert.match(res.json.message, /nombre de usuario/i);
    } finally {
        srv.server.close();
    }
});

test('routes/email: POST /send no registra FAILED en errores 400 y autocaptura contactos al enviar con éxito', async () => {
    const insertedHistory = [];
    const updatedContacts = [];
    const accountRow = {
        id: 'acc-10',
        userId: 10,
        email: 'user10@sipesv.com',
        password: emailService.encryptPassword('pass!'),
        imap_host: 'mail.sipesv.com',
        imap_port: 993,
        imap_secure: 1,
        imap_tls_reject_unauthorized: 1,
        smtp_host: 'mail.sipesv.com',
        smtp_port: 465,
        smtp_secure: 1,
        smtp_tls_reject_unauthorized: 1,
        preferences_json: '{}',
        templates_json: '{}',
        contacts_json: '[]'
    };
    const mockDb = {
        async query(sql, params = []) {
            if (/FROM user_email_accounts WHERE userId = \?/i.test(sql)) return [[accountRow]];
            if (/FROM system_config/i.test(sql)) return [[]];
            if (/INSERT INTO email_send_history/i.test(sql)) {
                insertedHistory.push(params);
                return [{ affectedRows: 1 }];
            }
            if (/UPDATE user_email_accounts SET contacts_json/i.test(sql)) {
                updatedContacts.push(JSON.parse(params[0]));
                return [{ affectedRows: 1 }];
            }
            return [[]];
        }
    };
    const mockEmailSvc = {
        ...emailService,
        async sendEmail(_cfg, payload) {
            if (!payload.to || String(payload.to).includes('invalido')) {
                const err = new Error('Destinatario inválido');
                err.statusCode = 400;
                throw err;
            }
            return {
                success: true,
                messageId: '<msg-ok@sipesv.com>',
                savedToSent: true,
                to: ['nuevo@sipesv.com'],
                cc: ['copia@andelsa.com.sv'],
                subject: payload.subject,
                attachmentsMeta: []
            };
        }
    };

    const router = createEmailRouter({
        getDb: () => mockDb,
        emailService: mockEmailSvc,
        authenticateToken: (_req, _res, next) => next()
    });
    const srv = await startTestServer(router, { id: 10, username: 'u10', role_id: 2, role: 'Asistente', permissions: ['/dashboard/correo'] });
    try {
        // Error 400 de validación NO debe registrarse en email_send_history
        const badRes = await requestJson(`${srv.baseUrl}/api/email/send`, {
            method: 'POST',
            body: { to: 'invalido', subject: 'Prueba 400', html: '<p>x</p>' }
        });
        assert.equal(badRes.status, 400);
        assert.equal(insertedHistory.length, 0);

        // Envío exitoso debe registrar SENT y autocapturar destinatarios en contacts_json
        const okRes = await requestJson(`${srv.baseUrl}/api/email/send`, {
            method: 'POST',
            body: { to: 'nuevo@sipesv.com', cc: 'copia@andelsa.com.sv', subject: 'Prueba OK', html: '<p>Hola</p>' }
        });
        assert.equal(okRes.status, 200);
        assert.equal(insertedHistory.length, 1);
        assert.equal(insertedHistory[0][11], 'SENT');
        assert.equal(updatedContacts.length, 1);
        const emailsSaved = updatedContacts[0].map((c) => c.email);
        assert.ok(emailsSaved.includes('nuevo@sipesv.com'));
        assert.ok(emailsSaved.includes('copia@andelsa.com.sv'));
    } finally {
        srv.server.close();
    }
});

test('habilitación global de Mi Correo a todos los roles y onboarding post-actualización', async () => {
    const {
        shouldPromptEmailOnboarding,
        detectPresetSuggestionByEmail,
        EMAIL_ONBOARDING_SNOOZE_MS
    } = await import('../../frontend/src/utils/emailOnboardingUtils.js');

    const now = 1_800_000_000_000;

    // 1. Usuario ya configurado nunca debe ver el modal
    assert.equal(shouldPromptEmailOnboarding({
        configured: true,
        canConfigure: true,
        appVersion: '1.0.263',
        postUpdateFlag: true,
        currentPath: '/dashboard',
        nowMs: now,
        state: {}
    }), false);

    // 2. Usuario sin permiso de configurar o ya dentro de /dashboard/correo no ve el modal
    assert.equal(shouldPromptEmailOnboarding({
        configured: false,
        canConfigure: false,
        appVersion: '1.0.263',
        postUpdateFlag: true,
        currentPath: '/dashboard',
        nowMs: now
    }), false);
    assert.equal(shouldPromptEmailOnboarding({
        configured: false,
        canConfigure: true,
        appVersion: '1.0.263',
        postUpdateFlag: true,
        currentPath: '/dashboard/correo',
        nowMs: now
    }), false);

    // 3. Usuario sin configurar recibe el aviso en primer acceso y tras pulsar "Actualizar ahora"
    assert.equal(shouldPromptEmailOnboarding({
        configured: false,
        canConfigure: true,
        appVersion: '1.0.263',
        postUpdateFlag: false,
        currentPath: '/dashboard',
        nowMs: now,
        state: {}
    }), true);
    assert.equal(shouldPromptEmailOnboarding({
        configured: false,
        canConfigure: true,
        appVersion: '1.0.263',
        postUpdateFlag: true,
        currentPath: '/dashboard',
        nowMs: now,
        state: { dismissedVersion: '1.0.263', snoozeUntil: now + EMAIL_ONBOARDING_SNOOZE_MS }
    }), true);

    // 4. Snooze de 24h y omisión por versión se respetan, pero una versión nueva vuelve a solicitarlo
    assert.equal(shouldPromptEmailOnboarding({
        configured: false,
        canConfigure: true,
        appVersion: '1.0.263',
        postUpdateFlag: false,
        currentPath: '/dashboard',
        nowMs: now,
        state: { lastPromptedVersion: '1.0.263', snoozeUntil: now + 60_000 }
    }), false);
    assert.equal(shouldPromptEmailOnboarding({
        configured: false,
        canConfigure: true,
        appVersion: '1.0.263',
        postUpdateFlag: false,
        currentPath: '/dashboard',
        nowMs: now + EMAIL_ONBOARDING_SNOOZE_MS + 1000,
        state: { lastPromptedVersion: '1.0.263', snoozeUntil: now + EMAIL_ONBOARDING_SNOOZE_MS }
    }), true);
    assert.equal(shouldPromptEmailOnboarding({
        configured: false,
        canConfigure: true,
        appVersion: '1.0.263',
        postUpdateFlag: false,
        currentPath: '/dashboard',
        nowMs: now,
        state: { lastPromptedVersion: '1.0.263', dismissedVersion: '1.0.263' }
    }), false);
    assert.equal(shouldPromptEmailOnboarding({
        configured: false,
        canConfigure: true,
        appVersion: '1.0.264',
        postUpdateFlag: false,
        currentPath: '/dashboard',
        nowMs: now,
        state: { lastPromptedVersion: '1.0.263', dismissedVersion: '1.0.263' }
    }), true);

    // 5. Sugerencia automática de proveedor por dominio
    assert.equal(detectPresetSuggestionByEmail('corina.sosah@sipesv.com')?.id, 'cpanel');
    assert.equal(detectPresetSuggestionByEmail('Contabilidad@andelsa.com.sv')?.id, 'cpanel');
    assert.equal(detectPresetSuggestionByEmail('jr_1209@outlook.com')?.id, 'outlook');
    assert.equal(detectPresetSuggestionByEmail('alguien@gmail.com')?.id, 'gmail');
    assert.equal(detectPresetSuggestionByEmail('otro@dominio-desconocido.org'), null);

    // 6. Contratos de migración y cableado frontend/backend (AGENTS.md)
    const root = path.resolve(__dirname, '..', '..');
    const dbSrc = fs.readFileSync(path.join(root, 'backend/db.js'), 'utf8');
    assert.ok(dbSrc.includes('email_all_roles_seeded_v1'), 'db.js debe incluir migración idempotente para todos los roles');
    assert.ok(dbSrc.includes('personalEmailPerms'), 'db.js debe separar permisos personales de manage_email_global');

    const updateSrc = fs.readFileSync(path.join(root, 'frontend/src/components/UpdateNotifier.jsx'), 'utf8');
    assert.ok(updateSrc.includes('markPostUpdateEmailPrompt'), 'UpdateNotifier debe marcar solicitud post-actualización');

    const layoutSrc = fs.readFileSync(path.join(root, 'frontend/src/pages/DashboardLayout.jsx'), 'utf8');
    assert.ok(layoutSrc.includes('EmailOnboardingModal'), 'DashboardLayout debe montar EmailOnboardingModal');

    for (const rel of [
        'frontend/src/components/email/EmailOnboardingModal.jsx',
        'frontend/src/utils/emailOnboardingUtils.js'
    ]) {
        const src = fs.readFileSync(path.join(root, rel), 'utf8');
        assert.ok(!src.includes('gridTemplateColumns'), `${rel} no debe usar gridTemplateColumns inline`);
        assert.ok(!src.includes('window.confirm'), `${rel} no debe usar window.confirm`);
        assert.ok(!src.includes('react-hot-toast'), `${rel} no debe usar react-hot-toast`);
    }
});

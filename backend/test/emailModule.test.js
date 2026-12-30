const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const express = require('express');

const emailService = require('../services/emailService');
const emailAiService = require('../services/emailAiService');
const microsoftMailService = require('../services/microsoftMailService');
const { createEmailRouter, hasCredentialTargetChanged, hasEmailAccess } = require('../routes/email');
const { sanitizeData } = require('../middleware/bitacora');
const { encryptConfigSecret, isEncryptedSecret } = require('../utils/secretCrypto');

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

test('multi-cuenta (hasta 2 correos): CRUD completo, límite de 2, anti-IDOR, envío por cuenta y promoción de principal', async () => {
    const accountStore = [];
    const sendHistory = [];
    const usersEmailUpdates = [];

    const mockDb = {
        async query(sql, params = []) {
            if (/SELECT \* FROM user_email_accounts WHERE userId = \?/i.test(sql)) {
                const uid = Number(params[0]);
                return [accountStore.filter((a) => Number(a.userId) === uid).map((a) => ({ ...a }))];
            }
            if (/FROM system_config/i.test(sql)) return [[]];
            if (/SELECT email FROM users WHERE id = \?/i.test(sql)) {
                return [[{ email: 'sandra@sipesv.com' }]];
            }
            if (/SELECT id, username FROM users WHERE LOWER\(email\)/i.test(sql)) return [[]];
            if (/SELECT id, username FROM users WHERE LOWER\(username\)/i.test(sql)) return [[]];
            if (/SELECT userId, email FROM user_email_accounts WHERE LOWER\(email\)/i.test(sql)) {
                const targetEmail = String(params[0] || '').toLowerCase();
                const actorId = Number(params[1]);
                return [accountStore.filter((a) => a.email.toLowerCase() === targetEmail && Number(a.userId) !== actorId)];
            }
            if (/UPDATE user_email_accounts SET is_primary = 0 WHERE userId = \? AND id != \?/i.test(sql)) {
                const [uid, keepId] = params;
                for (const a of accountStore) {
                    if (Number(a.userId) === Number(uid) && a.id !== keepId) a.is_primary = 0;
                }
                return [{ affectedRows: 1 }];
            }
            if (/UPDATE user_email_accounts SET is_primary = 0 WHERE userId = \?/i.test(sql)) {
                const [uid] = params;
                for (const a of accountStore) {
                    if (Number(a.userId) === Number(uid)) a.is_primary = 0;
                }
                return [{ affectedRows: 1 }];
            }
            if (/UPDATE user_email_accounts SET is_primary = 1 WHERE id = \? AND userId = \?/i.test(sql)) {
                const [id, uid] = params;
                for (const a of accountStore) {
                    if (a.id === id && Number(a.userId) === Number(uid)) a.is_primary = 1;
                }
                return [{ affectedRows: 1 }];
            }
            if (/INSERT INTO user_email_accounts/i.test(sql)) {
                accountStore.push({
                    id: params[0],
                    userId: Number(params[1]),
                    email: params[2],
                    account_label: params[3],
                    is_primary: Number(params[4]),
                    display_name: params[5],
                    auth_username: params[6],
                    reply_to: params[7],
                    password: params[8],
                    imap_host: params[9],
                    imap_port: params[10],
                    imap_secure: params[11],
                    imap_tls_reject_unauthorized: params[12],
                    smtp_host: params[13],
                    smtp_port: params[14],
                    smtp_secure: params[15],
                    smtp_tls_reject_unauthorized: params[16],
                    default_to: params[17],
                    default_cc: params[18],
                    default_bcc: params[19],
                    signature: params[20],
                    signature_html: params[21],
                    preferences_json: params[22],
                    templates_json: params[23],
                    contacts_json: params[24],
                    created_at: new Date().toISOString()
                });
                return [{ affectedRows: 1 }];
            }
            if (/DELETE FROM user_email_accounts WHERE id = \? AND userId = \?/i.test(sql)) {
                const [id, uid] = params;
                const idx = accountStore.findIndex((a) => a.id === id && Number(a.userId) === Number(uid));
                if (idx >= 0) accountStore.splice(idx, 1);
                return [{ affectedRows: idx >= 0 ? 1 : 0 }];
            }
            if (/UPDATE users SET email = \? WHERE id = \?/i.test(sql)) {
                usersEmailUpdates.push({ email: params[0], id: params[1] });
                return [{ affectedRows: 1 }];
            }
            if (/INSERT INTO email_send_history/i.test(sql)) {
                sendHistory.push({
                    id: params[0],
                    userId: params[1],
                    username: params[2],
                    from_email: params[3],
                    to_emails: params[4],
                    subject: params[6],
                    attachments_meta: params[9],
                    status: params[11],
                    created_at: new Date().toISOString()
                });
                return [{ affectedRows: 1 }];
            }
            if (/FROM email_send_history WHERE userId = \? AND LOWER\(from_email\) = LOWER\(\?\)/i.test(sql)) {
                const [uid, fromEmail] = params;
                return [sendHistory.filter((h) => Number(h.userId) === Number(uid) && h.from_email.toLowerCase() === String(fromEmail).toLowerCase())];
            }
            if (/FROM email_send_history WHERE userId = \?/i.test(sql)) {
                const [uid] = params;
                return [sendHistory.filter((h) => Number(h.userId) === Number(uid))];
            }
            if (/UPDATE user_email_accounts SET contacts_json/i.test(sql)) {
                return [{ affectedRows: 1 }];
            }
            return [[]];
        }
    };

    const sentWithAccounts = [];
    const mockEmailSvc = {
        ...emailService,
        async sendEmail(cfg, payload) {
            sentWithAccounts.push({ id: cfg.id, email: cfg.email });
            return {
                success: true,
                messageId: `<msg-${cfg.id}@sipesv.com>`,
                savedToSent: true,
                to: [payload.to],
                cc: [],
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
    const srv = await startTestServer(router, {
        id: 20,
        username: 'sandra',
        nombre: 'Sandra',
        role_id: 4,
        role: 'Contabilidad',
        permissions: ['/dashboard/correo', 'view_email', 'create_email', 'edit_email', 'delete_email']
    });

    try {
        // 1. Primera cuenta principal coincide con assignedEmail
        const acc1Res = await requestJson(`${srv.baseUrl}/api/email/config`, {
            method: 'POST',
            body: {
                email: 'sandra@sipesv.com',
                account_label: 'SIPE',
                password: 'Pass1!',
                imap_host: 'box5644.bluehost.com',
                smtp_host: 'box5644.bluehost.com',
                imap_port: 993,
                smtp_port: 465
            }
        });
        assert.equal(acc1Res.status, 200);
        assert.equal(acc1Res.json.accounts.length, 1);
        assert.equal(acc1Res.json.canAddAccount, true);
        assert.equal(acc1Res.json.accounts[0].is_primary, true);
        const acc1Id = acc1Res.json.accounts[0].id;

        // 2. Probar 2da cuenta en modo create SIN contraseña debe fallar 400 (no reutilizar contraseña de cuenta 1)
        const testNoPass = await requestJson(`${srv.baseUrl}/api/email/test`, {
            method: 'POST',
            body: {
                mode: 'create',
                email: 'contabilidad@andelsa.com.sv',
                imap_host: 'box5644.bluehost.com',
                smtp_host: 'box5644.bluehost.com',
                imap_port: 993,
                smtp_port: 465
            }
        });
        assert.equal(testNoPass.status, 400);

        // 3. Usuario no-admin PUEDE agregar 2da cuenta con correo distinto sin sobrescribir users.email
        const prevUserUpdates = usersEmailUpdates.length;
        const acc2Res = await requestJson(`${srv.baseUrl}/api/email/config`, {
            method: 'POST',
            body: {
                mode: 'create',
                email: 'contabilidad@andelsa.com.sv',
                account_label: 'Andelsa',
                password: 'Pass2!',
                imap_host: 'box5644.bluehost.com',
                smtp_host: 'box5644.bluehost.com',
                imap_port: 993,
                smtp_port: 465
            }
        });
        assert.equal(acc2Res.status, 200);
        assert.equal(acc2Res.json.accounts.length, 2);
        assert.equal(acc2Res.json.canAddAccount, false);
        assert.equal(acc2Res.json.maxAccounts, 2);
        assert.equal(usersEmailUpdates.length, prevUserUpdates, 'Agregar 2da cuenta no debe modificar users.email');
        const acc2 = acc2Res.json.accounts.find((a) => a.email === 'contabilidad@andelsa.com.sv');
        assert.ok(acc2);
        assert.equal(acc2.is_primary, false);
        assert.equal(acc2.account_label, 'Andelsa');

        // 4. Intentar agregar una 3ra cuenta debe devolver 400
        const acc3Res = await requestJson(`${srv.baseUrl}/api/email/config`, {
            method: 'POST',
            body: {
                mode: 'create',
                email: 'tercero@sipesv.com',
                password: 'Pass3!',
                imap_host: 'box5644.bluehost.com',
                smtp_host: 'box5644.bluehost.com',
                imap_port: 993,
                smtp_port: 465
            }
        });
        assert.equal(acc3Res.status, 400);
        assert.match(acc3Res.json.message, /máximo de 2/i);

        // 5. Anti-IDOR: consultar accountId ajeno o inexistente -> 404
        const foreignRes = await requestJson(`${srv.baseUrl}/api/email/config?accountId=ajeno-999`);
        assert.equal(foreignRes.status, 404);

        // 6. Enviar correo desde Cuenta 2 registra from_email de Cuenta 2 y se filtra en /history
        const send2 = await requestJson(`${srv.baseUrl}/api/email/send`, {
            method: 'POST',
            body: { accountId: acc2.id, to: 'destino@cliente.com', subject: 'Desde cuenta 2', html: '<p>Hola</p>' }
        });
        assert.equal(send2.status, 200);
        assert.equal(send2.json.fromEmail, 'contabilidad@andelsa.com.sv');
        assert.equal(sentWithAccounts[0].id, acc2.id);

        const hist2 = await requestJson(`${srv.baseUrl}/api/email/history?accountId=${encodeURIComponent(acc2.id)}`);
        assert.equal(hist2.status, 200);
        assert.equal(hist2.json.history.length, 1);
        assert.equal(hist2.json.history[0].from_email, 'contabilidad@andelsa.com.sv');

        const hist1 = await requestJson(`${srv.baseUrl}/api/email/history?accountId=${encodeURIComponent(acc1Id)}`);
        assert.equal(hist1.status, 200);
        assert.equal(hist1.json.history.length, 0);

        // 7. Establecer Cuenta 2 como principal
        const promRes = await requestJson(`${srv.baseUrl}/api/email/accounts/${encodeURIComponent(acc2.id)}/primary`, {
            method: 'PUT'
        });
        assert.equal(promRes.status, 200);
        assert.equal(promRes.json.accounts[0].id, acc2.id);
        assert.equal(promRes.json.accounts[0].is_primary, true);

        // 8. Eliminar la principal (Cuenta 2) auto-promueve a Cuenta 1 como principal
        const delRes = await requestJson(`${srv.baseUrl}/api/email/accounts/${encodeURIComponent(acc2.id)}`, {
            method: 'DELETE'
        });
        assert.equal(delRes.status, 200);
        assert.equal(delRes.json.remainingCount, 1);
        assert.equal(delRes.json.config.accounts.length, 1);
        assert.equal(delRes.json.config.accounts[0].id, acc1Id);
        assert.equal(delRes.json.config.accounts[0].is_primary, true);
    } finally {
        srv.server.close();
    }

    // 9. Aislamiento de llave de caché de adjuntos entre 2 cuentas del mismo usuario
    assert.equal(emailService.getAttachmentCacheOwnerKey({ userId: 20, id: 'acc-a' }), '20:acc-a');
    assert.equal(emailService.getAttachmentCacheOwnerKey({ userId: 20, id: 'acc-b' }), '20:acc-b');
    assert.notEqual(
        emailService.getAttachmentCacheOwnerKey({ userId: 20, id: 'acc-a' }),
        emailService.getAttachmentCacheOwnerKey({ userId: 20, id: 'acc-b' })
    );

    // 10. Helpers frontend y contratos de migración multi-cuenta
    const {
        extractEmailAccounts,
        resolveActiveEmailAccount,
        formatEmailAccountShortLabel,
        MAX_USER_EMAIL_ACCOUNTS
    } = await import('../../frontend/src/utils/emailSettingsUtils.js');

    assert.equal(MAX_USER_EMAIL_ACCOUNTS, 2);
    const sampleCfg = {
        configured: true,
        id: 'a1',
        email: 'uno@sipesv.com',
        accounts: [
            { id: 'a1', email: 'uno@sipesv.com', account_label: 'SIPE', is_primary: true },
            { id: 'a2', email: 'dos@andelsa.com.sv', account_label: 'Andelsa', is_primary: false }
        ]
    };
    assert.equal(extractEmailAccounts(sampleCfg).length, 2);
    assert.equal(resolveActiveEmailAccount(sampleCfg, 'a2').email, 'dos@andelsa.com.sv');
    assert.equal(resolveActiveEmailAccount(sampleCfg, 'inexistente').email, 'uno@sipesv.com');
    assert.equal(formatEmailAccountShortLabel(sampleCfg.accounts[1]), 'Andelsa · dos@andelsa.com.sv');

    const root = path.resolve(__dirname, '..', '..');
    const dbSrc = fs.readFileSync(path.join(root, 'backend/db.js'), 'utf8');
    assert.ok(dbSrc.includes('idx_uea_user'), 'db.js debe crear índice no-único idx_uea_user antes de retirar UNIQUE(userId)');
    assert.ok(dbSrc.includes('is_primary'), 'db.js debe incluir columna is_primary para multi-cuenta');
    assert.ok(dbSrc.includes('account_label'), 'db.js debe incluir columna account_label');
});

test('microsoftMailService + routes/email: soporte completo Outlook / Hotmail / Microsoft 365 (OAuth2 + Graph API)', async () => {
    // 1. Firma y verificación HMAC-SHA256 del state OAuth2
    const state = microsoftMailService.signOAuthState({ userId: 7, mode: 'create', accountLabel: 'Outlook' });
    const parsedState = microsoftMailService.verifyOAuthState(state);
    assert.equal(parsedState.userId, 7);
    assert.equal(parsedState.mode, 'create');
    assert.equal(microsoftMailService.verifyOAuthState(`${state}tampered`), null);
    assert.equal(microsoftMailService.verifyOAuthState('invalido'), null);

    // 2. Construcción de URL de autorización con tenant common y scopes Graph
    const authUrl = microsoftMailService.buildMicrosoftAuthUrl({
        clientId: '11111111-2222-3333-4444-555555555555',
        tenantId: 'common',
        redirectUri: 'https://admin.sipesv.com/api/email/oauth/microsoft/callback',
        state,
        loginHint: 'jr_1209@outlook.com'
    });
    assert.ok(authUrl.startsWith('https://login.microsoftonline.com/common/oauth2/v2.0/authorize?'));
    assert.ok(authUrl.includes('Mail.ReadWrite'));
    assert.ok(authUrl.includes('Mail.Send'));
    assert.ok(authUrl.includes('offline_access'));
    assert.ok(authUrl.includes('login_hint=jr_1209%40outlook.com'));

    // 3. Renovación automática de token vencido + llamadas Graph (carpetas, detalle con CID, envío, notificaciones)
    const persisted = [];
    const graphCalls = [];
    const mockFetch = async (url, opts = {}) => {
        graphCalls.push({ url, method: opts.method || 'GET' });
        if (url.includes('/oauth2/v2.0/token')) {
            return {
                ok: true,
                status: 200,
                text: async () => JSON.stringify({
                    access_token: 'fresh-access-token',
                    refresh_token: 'rotated-refresh-token',
                    expires_in: 3600,
                    scope: 'User.Read Mail.ReadWrite Mail.Send offline_access'
                })
            };
        }
        if (url.includes('/me/mailFolders?$top=50')) {
            return {
                ok: true,
                status: 200,
                text: async () => JSON.stringify({
                    value: [
                        { id: 'fld-inbox', displayName: 'Bandeja de entrada', totalItemCount: 12, unreadItemCount: 2 },
                        { id: 'fld-sent', displayName: 'Elementos enviados', totalItemCount: 5, unreadItemCount: 0 }
                    ]
                })
            };
        }
        if (url.includes('/me/mailFolders/inbox?$select=id')) {
            return { ok: true, status: 200, text: async () => JSON.stringify({ id: 'fld-inbox' }) };
        }
        if (url.includes('/me/mailFolders/sentitems?$select=id')) {
            return { ok: true, status: 200, text: async () => JSON.stringify({ id: 'fld-sent' }) };
        }
        if (url.includes('/me/mailFolders/')) {
            return { ok: true, status: 200, text: async () => JSON.stringify({ totalItemCount: 12, unreadItemCount: 2, value: [] }) };
        }
        if (url.includes('/me/sendMail')) {
            return { ok: true, status: 202, text: async () => '' };
        }
        return { ok: true, status: 200, text: async () => JSON.stringify({}) };
    };

    const expiredAccount = {
        id: 'ms-acc-1',
        userId: 7,
        email: 'jr_1209@outlook.com',
        auth_type: 'microsoft_oauth',
        oauth_access_token: encryptConfigSecret('old-token'),
        oauth_refresh_token: encryptConfigSecret('old-refresh'),
        oauth_expires_at: new Date(Date.now() - 60000)
    };
    const msCtx = {
        fetch: mockFetch,
        oauthConfig: { clientId: 'cid-123', clientSecret: 'sec-456', tenantId: 'common' },
        persistTokens: async (p) => { persisted.push(p); }
    };

    const boxes = await microsoftMailService.fetchMailboxes(expiredAccount, msCtx);
    assert.equal(persisted.length, 1, 'Debe renovar y persistir tokens cifrados al expirar');
    assert.ok(isEncryptedSecret(persisted[0].accessTokenEnc));
    assert.ok(isEncryptedSecret(persisted[0].refreshTokenEnc));
    assert.equal(boxes[0].path, 'INBOX');
    assert.equal(boxes[0].specialUse, '\\Inbox');
    assert.equal(boxes[1].specialUse, '\\Sent');

    const sentRes = await microsoftMailService.sendEmail(expiredAccount, {
        to: 'dest@sipesv.com',
        subject: 'Prueba Outlook Graph',
        html: '<p>Hola desde Outlook</p>',
        attachments: [{ filename: 'nota.txt', contentType: 'text/plain', contentBase64: Buffer.from('ok').toString('base64') }]
    }, {}, msCtx);
    assert.equal(sentRes.success, true);
    assert.equal(sentRes.to[0], 'dest@sipesv.com');
    assert.ok(graphCalls.some((c) => c.url.includes('/me/sendMail') && c.method === 'POST'));

    // 4. Rutas OAuth2 en routes/email: settings (admin only), start, callback (sin JWT) y edición de cuenta OAuth sin password
    const sysCfg = new Map();
    const accountsStore = [];
    const mockDb = {
        async query(sql, params = []) {
            if (/SELECT config_value FROM system_config WHERE config_key = 'email_microsoft_oauth'/i.test(sql)) {
                const v = sysCfg.get('email_microsoft_oauth');
                return [v ? [{ config_value: v }] : []];
            }
            if (/INSERT INTO system_config[\s\S]*email_microsoft_oauth/i.test(sql)) {
                sysCfg.set('email_microsoft_oauth', params[0]);
                return [{ affectedRows: 1 }];
            }
            if (/FROM system_config/i.test(sql)) return [[]];
            if (/SELECT \* FROM user_email_accounts WHERE userId = \?/i.test(sql)) {
                const uid = Number(params[0]);
                return [accountsStore.filter((a) => Number(a.userId) === uid).map((a) => ({ ...a }))];
            }
            if (/SELECT email FROM users WHERE id = \?/i.test(sql)) return [[{ email: 'jr_1209@outlook.com' }]];
            if (/SELECT id(, username)? FROM users WHERE LOWER\((email|username)\)/i.test(sql)) return [[]];
            if (/SELECT userId(, email)? FROM user_email_accounts WHERE LOWER\(email\)/i.test(sql)) return [[]];
            if (/INSERT INTO user_email_accounts/i.test(sql)) {
                accountsStore.push({
                    id: params[0],
                    userId: Number(params[1]),
                    email: params[2],
                    account_label: params[3],
                    is_primary: Number(params[4]),
                    auth_type: 'microsoft_oauth',
                    display_name: params[5],
                    password: '',
                    oauth_access_token: params[6],
                    oauth_refresh_token: params[7],
                    oauth_expires_at: params[8],
                    oauth_scope: params[9],
                    imap_host: 'outlook.office365.com',
                    imap_port: 993,
                    imap_secure: 1,
                    smtp_host: 'smtp.office365.com',
                    smtp_port: 587,
                    smtp_secure: 0,
                    preferences_json: params[10],
                    templates_json: '{}',
                    contacts_json: '[]'
                });
                return [{ affectedRows: 1 }];
            }
            if (/UPDATE user_email_accounts[\s\S]*SET email = \?/i.test(sql)) {
                const id = params[params.length - 2];
                const acc = accountsStore.find((a) => a.id === id);
                if (acc) acc.account_label = params[1];
                return [{ affectedRows: 1 }];
            }
            return [[]];
        }
    };

    const mockMsRouterSvc = {
        ...microsoftMailService,
        async exchangeCodeForTokens() {
            return {
                accessToken: 'cb-access',
                refreshToken: 'cb-refresh',
                expiresAt: new Date(Date.now() + 3600000),
                scope: 'User.Read Mail.ReadWrite Mail.Send offline_access'
            };
        },
        async fetchMicrosoftProfile() {
            return { email: 'jr_1209@outlook.com', displayName: 'Robert Outlook' };
        },
        async fetchMailboxes() {
            return [{ path: 'INBOX', name: 'Inbox', specialUse: '\\Inbox', total: 3, unseen: 1 }];
        }
    };

    const router = createEmailRouter({
        getDb: () => mockDb,
        microsoftMailService: mockMsRouterSvc,
        authenticateToken: (req, res, next) => {
            if (!req.user) return res.status(401).json({ message: 'No auth' });
            return next();
        }
    });

    // 4a. Usuario no-admin NO puede guardar credenciales Microsoft (403)
    const userSrv = await startTestServer(router, { id: 6, username: 'dania', role_id: 2, role: 'Asistente', permissions: ['/dashboard/correo'] });
    try {
        const denied = await requestJson(`${userSrv.baseUrl}/api/email/oauth/microsoft/settings`, {
            method: 'PUT',
            body: { clientId: 'cid-1', clientSecret: 'sec-1' }
        });
        assert.equal(denied.status, 403);
    } finally {
        userSrv.server.close();
    }

    // 4b. Admin configura credenciales Microsoft, inicia flujo, completa callback SIN Bearer y lista carpetas vía Graph
    const adminSrv = await startTestServer(router, { id: 1, username: 'admin', nombre: 'Admin', role_id: 1, role: 'Administrator', permissions: [] });
    let capturedState = '';
    try {
        const saveCreds = await requestJson(`${adminSrv.baseUrl}/api/email/oauth/microsoft/settings`, {
            method: 'PUT',
            body: { clientId: '11111111-2222-3333-4444-555555555555', clientSecret: 'SuperSecretMs!', tenantId: 'common' }
        });
        assert.equal(saveCreds.status, 200);
        assert.equal(saveCreds.json.microsoftOAuth.configured, true);
        assert.equal(saveCreds.json.microsoftOAuth.clientSecret, undefined, 'Nunca exponer clientSecret');

        const startRes = await requestJson(`${adminSrv.baseUrl}/api/email/oauth/microsoft/start`, {
            method: 'POST',
            body: { mode: 'create', account_label: 'Mi Outlook', email: 'jr_1209@outlook.com' }
        });
        assert.equal(startRes.status, 200);
        assert.ok(startRes.json.authUrl.includes('login.microsoftonline.com/common/oauth2/v2.0/authorize'));
        capturedState = new URL(startRes.json.authUrl).searchParams.get('state');
        assert.ok(capturedState);
    } finally {
        adminSrv.server.close();
    }

    // Callback SIN req.user (simula redirección directa desde Microsoft)
    const publicCbSrv = await startTestServer(router, null);
    try {
        const badCb = await requestJson(`${publicCbSrv.baseUrl}/api/email/oauth/microsoft/callback?code=abc&state=invalido`);
        assert.equal(badCb.status, 400);

        const okCb = await requestJson(`${publicCbSrv.baseUrl}/api/email/oauth/microsoft/callback?code=valid-code&state=${encodeURIComponent(capturedState)}`);
        assert.equal(okCb.status, 200);
        assert.ok(okCb.raw.includes('sipe-email-oauth-result'));
        assert.equal(accountsStore.length, 1);
        assert.equal(accountsStore[0].auth_type, 'microsoft_oauth');
        assert.equal(accountsStore[0].email, 'jr_1209@outlook.com');
        assert.ok(isEncryptedSecret(accountsStore[0].oauth_refresh_token));
    } finally {
        publicCbSrv.server.close();
    }

    // Despacho Graph en /mailboxes + actualización de etiqueta sin exigir password
    const adminAfterSrv = await startTestServer(router, { id: 1, username: 'admin', nombre: 'Admin', role_id: 1, role: 'Administrator', permissions: [] });
    try {
        const mbRes = await requestJson(`${adminAfterSrv.baseUrl}/api/email/mailboxes?accountId=${encodeURIComponent(accountsStore[0].id)}`);
        assert.equal(mbRes.status, 200);
        assert.equal(mbRes.json.mailboxes[0].path, 'INBOX');

        const updRes = await requestJson(`${adminAfterSrv.baseUrl}/api/email/config`, {
            method: 'POST',
            body: {
                accountId: accountsStore[0].id,
                email: 'jr_1209@outlook.com',
                account_label: 'Outlook Principal',
                display_name: 'Robert'
            }
        });
        assert.equal(updRes.status, 200);
        assert.equal(accountsStore[0].account_label, 'Outlook Principal');
    } finally {
        adminAfterSrv.server.close();
    }

    // 5. Helpers frontend y reglas AGENTS.md
    const { isOutlookEmailDomain } = await import('../../frontend/src/utils/emailSettingsUtils.js');
    assert.equal(isOutlookEmailDomain('jr_1209@outlook.com'), true);
    assert.equal(isOutlookEmailDomain('alguien@hotmail.es'), true);
    assert.equal(isOutlookEmailDomain('usuario@live.com'), true);
    assert.equal(isOutlookEmailDomain('dania.climaco@sipesv.com'), false);

    const root = path.resolve(__dirname, '..', '..');
    const dbSrc = fs.readFileSync(path.join(root, 'backend/db.js'), 'utf8');
    assert.ok(dbSrc.includes('oauth_refresh_token') && dbSrc.includes('auth_type'));
    const popupSrc = fs.readFileSync(path.join(root, 'frontend/src/utils/microsoftOAuthPopup.js'), 'utf8');
    assert.ok(popupSrc.includes('sipe-email-oauth-result'));
    assert.ok(!popupSrc.includes('window.confirm'));
});

test('identificadores / flags de seguimiento en Mi Correo Corporativo (CRUD individual, bloque, hidratación y UI)', async () => {
    const accountsStore = [{
        id: 'acc-flags-1',
        userId: 5,
        email: 'raul.sosa@sipesv.com',
        account_label: 'SIPE',
        is_primary: 1,
        auth_type: 'password',
        password: encryptConfigSecret('secret'),
        imap_host: 'box5644.bluehost.com',
        imap_port: 993,
        imap_secure: 1,
        smtp_host: 'box5644.bluehost.com',
        smtp_port: 465,
        smtp_secure: 1,
        preferences_json: '{}'
    }];
    const tagsStore = new Map(); // key = `${userId}|${account_id}|${folder}|${uid}`

    const mockDb = {
        async query(sql, params = []) {
            const q = String(sql || '').replace(/\s+/g, ' ').trim();
            if (/^CREATE TABLE IF NOT EXISTS email_message_tags/i.test(q)) {
                return [{ affectedRows: 0 }];
            }
            if (/^SELECT \* FROM user_email_accounts WHERE userId = \?/i.test(q)) {
                return [accountsStore.filter((a) => Number(a.userId) === Number(params[0]))];
            }
            if (/^INSERT INTO email_message_tags\b/i.test(q)) {
                const [userId, accountId, folder, uid, msgId, tagKey, note, subj, from] = params;
                const k = `${userId}|${accountId}|${folder}|${uid}`;
                tagsStore.set(k, {
                    userId: Number(userId),
                    account_id: String(accountId),
                    folder: String(folder),
                    message_uid: String(uid),
                    message_id: msgId || null,
                    tag_key: String(tagKey),
                    note: note || null,
                    subject_preview: subj || null,
                    from_preview: from || null,
                    updated_at: new Date().toISOString()
                });
                return [{ affectedRows: 1 }];
            }
            if (/^DELETE FROM email_message_tags WHERE userId = \? AND account_id = \? AND folder = \? AND message_uid = \?/i.test(q)) {
                const [userId, accountId, folder, uid] = params;
                tagsStore.delete(`${userId}|${accountId}|${folder}|${uid}`);
                return [{ affectedRows: 1 }];
            }
            if (/^DELETE FROM email_message_tags WHERE userId = \? AND account_id = \? AND folder = \? AND message_uid IN/i.test(q)) {
                const [userId, accountId, folder, ...uids] = params;
                for (const u of uids) tagsStore.delete(`${userId}|${accountId}|${folder}|${u}`);
                return [{ affectedRows: uids.length }];
            }
            if (/FROM email_message_tags WHERE userId = \? AND account_id = \? AND folder = \? AND message_uid IN/i.test(q)) {
                const [userId, accountId, folder, ...uids] = params;
                const uSet = new Set(uids.map((u) => String(u)));
                const rows = Array.from(tagsStore.values()).filter(
                    (r) => r.userId === Number(userId) && r.account_id === String(accountId) && r.folder === String(folder) && uSet.has(r.message_uid)
                );
                return [rows];
            }
            if (/FROM email_message_tags WHERE userId = \? AND account_id = \? AND folder = \? ORDER BY/i.test(q)) {
                const [userId, accountId, folder] = params;
                const rows = Array.from(tagsStore.values()).filter(
                    (r) => r.userId === Number(userId) && r.account_id === String(accountId) && r.folder === String(folder)
                );
                return [rows];
            }
            return [[]];
        }
    };

    const mockEmailSvc = {
        ...emailService,
        async fetchFolderMessagesPage() {
            return {
                folder: 'INBOX',
                total: 2,
                hasMore: false,
                messages: [
                    { uid: 101, subject: 'DTE Puma La Loma', from: [{ name: 'Puma', address: 'dte@puma.com' }], isSeen: false, isFlagged: false },
                    { uid: 102, subject: 'Corte del día', from: [{ name: 'Manuel', address: 'm@sipesv.com' }], isSeen: true, isFlagged: false }
                ]
            };
        },
        async getMessageDetails(_acc, _folder, uid) {
            return {
                uid: Number(uid),
                subject: Number(uid) === 101 ? 'DTE Puma La Loma' : 'Corte del día',
                from: [{ name: 'Puma', address: 'dte@puma.com' }],
                to: [{ address: 'raul.sosa@sipesv.com' }],
                html: '<p>Detalle</p>',
                attachments: []
            };
        }
    };

    const router = createEmailRouter({
        getDb: () => mockDb,
        emailService: mockEmailSvc,
        authenticateToken: (_req, _res, next) => next()
    });
    const srv = await startTestServer(router, {
        id: 5,
        username: 'raul',
        nombre: 'Raúl',
        role_id: 2,
        role: 'Gerente',
        permissions: ['/dashboard/correo', 'view_email', 'edit_email']
    });

    try {
        // 1. Marcar correo #101 como "alerta" con nota
        const set1 = await requestJson(`${srv.baseUrl}/api/email/messages/101/tag`, {
            method: 'PUT',
            body: {
                accountId: 'acc-flags-1',
                folder: 'INBOX',
                tag_key: 'alerta',
                note: 'Revisar vencimiento urgente',
                subject_preview: 'DTE Puma La Loma',
                from_preview: 'Puma'
            }
        });
        assert.equal(set1.status, 200);
        assert.equal(set1.json.workflowTag.tag_key, 'alerta');
        assert.equal(set1.json.workflowTag.note, 'Revisar vencimiento urgente');

        // 2. Rechazar tag_key inválido con 400
        const badTag = await requestJson(`${srv.baseUrl}/api/email/messages/101/tag`, {
            method: 'PUT',
            body: { accountId: 'acc-flags-1', folder: 'INBOX', tag_key: 'inexistente' }
        });
        assert.equal(badTag.status, 400);

        // 3. Asignación en bloque ("en_programacion") a correos #101 y #102
        const bulkRes = await requestJson(`${srv.baseUrl}/api/email/messages/bulk-tag`, {
            method: 'POST',
            body: {
                accountId: 'acc-flags-1',
                folder: 'INBOX',
                uids: [101, 102],
                tag_key: 'en_programacion',
                note: 'Programado en Control de Pagos'
            }
        });
        assert.equal(bulkRes.status, 200);
        assert.equal(bulkRes.json.updatedCount, 2);

        // 4. GET /messages y GET /messages/:uid hidratan workflowTag automáticamente
        const listRes = await requestJson(`${srv.baseUrl}/api/email/messages?accountId=acc-flags-1&folder=INBOX`);
        assert.equal(listRes.status, 200);
        assert.equal(listRes.json.messages[0].workflowTag.tag_key, 'en_programacion');
        assert.equal(listRes.json.messages[1].workflowTag.tag_key, 'en_programacion');

        const detRes = await requestJson(`${srv.baseUrl}/api/email/messages/101?accountId=acc-flags-1&folder=INBOX`);
        assert.equal(detRes.status, 200);
        assert.equal(detRes.json.workflowTag.tag_key, 'en_programacion');

        // 5. GET /tags devuelve conteos exactos por categoría
        const tagsRes = await requestJson(`${srv.baseUrl}/api/email/tags?accountId=acc-flags-1&folder=INBOX`);
        assert.equal(tagsRes.status, 200);
        assert.equal(tagsRes.json.totalTagged, 2);
        assert.equal(tagsRes.json.counts.en_programacion, 2);
        assert.equal(tagsRes.json.counts.alerta, 0);

        // 6. Quitar flag del correo #102
        const clrRes = await requestJson(`${srv.baseUrl}/api/email/messages/102/tag`, {
            method: 'PUT',
            body: { accountId: 'acc-flags-1', folder: 'INBOX', tag_key: null }
        });
        assert.equal(clrRes.status, 200);
        assert.equal(clrRes.json.workflowTag, null);

        const tagsAfter = await requestJson(`${srv.baseUrl}/api/email/tags?accountId=acc-flags-1&folder=INBOX`);
        assert.equal(tagsAfter.json.totalTagged, 1);
    } finally {
        srv.server.close();
    }

    // 7. Contratos frontend (catálogo + UI CorreoCorporativo)
    const { EMAIL_WORKFLOW_TAGS, getEmailWorkflowTag } = await import('../../frontend/src/utils/emailWorkflowTags.js');
    assert.equal(EMAIL_WORKFLOW_TAGS.length, 6);
    assert.equal(getEmailWorkflowTag('alerta').label, 'En Alerta');
    assert.equal(getEmailWorkflowTag('en_programacion').label, 'En Programación');

    const root = path.resolve(__dirname, '..', '..');
    const mailUiSrc = fs.readFileSync(path.join(root, 'frontend/src/pages/CorreoCorporativo.jsx'), 'utf8');
    for (const token of ['EMAIL_WORKFLOW_TAGS', 'handleSetWorkflowTag', 'handleBulkTag', '/email/tags', 'en_programacion']) {
        assert.ok(mailUiSrc.includes(token), `Falta soporte UI para ${token} en CorreoCorporativo.jsx`);
    }
});

test('seguridad de correo: bloqueo de imágenes y archivos para remitentes no seguros + remitentes/dominios configurables', async () => {
    // 1. Preferencias por defecto seguras (bloqueo activo por defecto + filtros de dominios públicos)
    const defaultPrefs = emailService.normalizeUserEmailPreferences({});
    assert.equal(defaultPrefs.blockUntrustedImages, true);
    assert.equal(defaultPrefs.blockUntrustedAttachments, true);
    assert.equal(defaultPrefs.trustInternalDomains, true);
    assert.equal(defaultPrefs.trustSavedContacts, true);
    assert.deepEqual(defaultPrefs.trustedSenders, []);
    assert.deepEqual(defaultPrefs.trustedDomains, []);

    const cleanedPrefs = emailService.normalizeUserEmailPreferences({
        trustedSenders: ['Facturacion@PumaEnergy.com', 'invalido', 'facturacion@pumaenergy.com'],
        trustedDomains: ['@PumaEnergy.com', 'gmail.com', 'outlook.com', 'infile.com.sv']
    });
    assert.deepEqual(cleanedPrefs.trustedSenders, ['facturacion@pumaenergy.com']);
    assert.deepEqual(cleanedPrefs.trustedDomains, ['pumaenergy.com', 'infile.com.sv']);

    // 2. Evaluación de confianza (backend y frontend congruentes)
    const { evaluateSenderTrust: feEvaluateTrust } = await import('../../frontend/src/utils/emailSecurityUtils.js');
    for (const evalFn of [emailService.evaluateSenderTrust, feEvaluateTrust]) {
        // Dominio corporativo confiable
        assert.equal(evalFn({ senderEmail: 'contabilidad@sipesv.com', accountEmail: 'raul.sosa@sipesv.com' }).trusted, true);
        assert.equal(evalFn({ senderEmail: 'dte@andelsa.com.sv', accountEmail: 'raul.sosa@sipesv.com' }).reason, 'internal_domain');

        // Cuenta Outlook NO confía automáticamente en cualquier @outlook.com extraño
        const strangerOutlook = evalFn({ senderEmail: 'desconocido@outlook.com', accountEmail: 'jr_1209@outlook.com' });
        assert.equal(strangerOutlook.trusted, false);
        assert.equal(strangerOutlook.isPublicDomain, true);

        // Contacto guardado confiable solo si trustSavedContacts=true
        const contactRes = evalFn({
            senderEmail: 'proveedor@externo.sv',
            accountEmail: 'raul.sosa@sipesv.com',
            contacts: [{ email: 'proveedor@externo.sv', name: 'Proveedor' }]
        });
        assert.equal(contactRes.trusted, true);
        assert.equal(contactRes.reason, 'saved_contact');

        const contactDisabled = evalFn({
            senderEmail: 'proveedor@externo.sv',
            accountEmail: 'raul.sosa@sipesv.com',
            preferences: { trustSavedContacts: false },
            contacts: [{ email: 'proveedor@externo.sv', name: 'Proveedor' }]
        });
        assert.equal(contactDisabled.trusted, false);

        // Remitente y dominio seguro configurado (incluyendo subdominios)
        assert.equal(evalFn({
            senderEmail: 'facturas@sv.pumaenergy.com',
            accountEmail: 'raul.sosa@sipesv.com',
            preferences: { trustedDomains: ['pumaenergy.com'] }
        }).reason, 'trusted_domain');

        assert.equal(evalFn({
            senderEmail: 'socio@gmail.com',
            accountEmail: 'raul.sosa@sipesv.com',
            preferences: { trustedSenders: ['socio@gmail.com'] }
        }).reason, 'trusted_sender');

        // Externo no configurado -> bloqueado
        assert.equal(evalFn({ senderEmail: 'spam@desconocido.xyz', accountEmail: 'raul.sosa@sipesv.com' }).trusted, false);
    }

    // 3. Sanitizador HTML para lectura bloquea imágenes externas, tracking pixels, fondos y CID/data inline
    const { sanitizeEmailHtmlForReading } = await import('../../frontend/src/utils/emailHtmlUtils.js');
    const hostileHtml = [
        '<p>Factura adjunta <a href="https://admin.sipesv.com/ok">Ver portal</a></p>',
        '<img src="https://tracker.evil.com/pixel.gif" width="1" height="1" />',
        '<img src="https://cdn.externo.com/banner.png" alt="Promoción" />',
        '<img src="//cdn.externo.com/proto.jpg" />',
        '<img src="cid:logo123" alt="Logo" />',
        '<img src="data:image/png;base64,AAAA" alt="Inline" />',
        '<table background="https://evil.com/bg.png"><tr><td background="http://evil.com/td.jpg">Hola</td></tr></table>'
    ].join('');

    const blockedRes = sanitizeEmailHtmlForReading(hostileHtml, {
        blockExternalImages: true,
        blockInlineImages: true
    }, null);
    assert.ok(!blockedRes.html.includes('tracker.evil.com'), 'Tracking pixel remoto debe eliminarse');
    assert.ok(!blockedRes.html.includes('cdn.externo.com'), 'Imágenes externas deben bloquearse');
    assert.ok(!blockedRes.html.includes('evil.com/bg.png'), 'Atributo background remoto debe eliminarse');
    assert.ok(!blockedRes.html.includes('cid:logo123'), 'Imágenes CID deben bloquearse cuando blockInlineImages=true');
    assert.ok(!blockedRes.html.includes('data:image/png'), 'Imágenes data: deben bloquearse cuando blockInlineImages=true');
    assert.ok(blockedRes.html.includes('https://admin.sipesv.com/ok'), 'Enlaces <a href> legítimos deben conservarse');
    assert.equal(blockedRes.blockedExternalImages, 5);
    assert.equal(blockedRes.blockedInlineImages, 2);
    assert.equal(blockedRes.totalBlockedImages, 7);

    const allowedRes = sanitizeEmailHtmlForReading(hostileHtml, {
        blockExternalImages: false,
        blockInlineImages: false
    }, null);
    assert.equal(allowedRes.totalBlockedImages, 0);
    assert.ok(allowedRes.html.includes('cdn.externo.com/banner.png'));

    // 4. Rutas: GET /messages/:uid despoja bytes de adjuntos/CID para remitentes no seguros + PUT /trusted-senders
    const accountRow = {
        id: 'acc-sec-1',
        userId: 8,
        email: 'raul.sosa@sipesv.com',
        account_label: 'SIPE',
        is_primary: 1,
        auth_type: 'password',
        password: encryptConfigSecret('secret'),
        imap_host: 'box5644.bluehost.com',
        imap_port: 993,
        imap_secure: 1,
        smtp_host: 'box5644.bluehost.com',
        smtp_port: 465,
        smtp_secure: 1,
        preferences_json: '{}',
        contacts_json: '[]'
    };

    const mockDb = {
        async query(sql, params = []) {
            const q = String(sql || '').replace(/\s+/g, ' ').trim();
            if (/^SELECT \* FROM user_email_accounts WHERE userId = \?/i.test(q)) {
                return [Number(params[0]) === 8 ? [{ ...accountRow }] : []];
            }
            if (/^UPDATE user_email_accounts SET preferences_json = \? WHERE id = \? AND userId = \?/i.test(q)) {
                accountRow.preferences_json = params[0];
                return [{ affectedRows: 1 }];
            }
            return [[]];
        }
    };

    const mockEmailSvc = {
        ...emailService,
        async getMessageDetails() {
            return {
                uid: 77,
                subject: 'Factura externa',
                from: [{ name: 'Externo', address: 'cobros@proveedor-nuevo.com' }],
                to: [{ address: 'raul.sosa@sipesv.com' }],
                html: '<p>Hola <img src="cid:img1" /></p>',
                attachments: [
                    { index: 0, filename: 'logo.png', contentType: 'image/png', size: 120, contentId: 'img1', hasInlineContent: true, contentBase64: 'iVBORw0KGgo=' },
                    { index: 1, filename: 'factura.pdf', contentType: 'application/pdf', size: 512, contentId: null, hasInlineContent: true, contentBase64: 'JVBERi0xLjQ=' }
                ]
            };
        }
    };

    const router = createEmailRouter({
        getDb: () => mockDb,
        emailService: mockEmailSvc,
        authenticateToken: (_req, _res, next) => next()
    });
    const srv = await startTestServer(router, {
        id: 8,
        username: 'raul',
        nombre: 'Raúl',
        role_id: 2,
        role: 'Gerente',
        permissions: ['/dashboard/correo', 'view_email', 'edit_email']
    });

    try {
        // 4a. Remitente externo NO seguro: servidor no entrega contentBase64 ni de imágenes CID ni de adjuntos
        const untrustedDet = await requestJson(`${srv.baseUrl}/api/email/messages/77?accountId=acc-sec-1&folder=INBOX`);
        assert.equal(untrustedDet.status, 200);
        assert.equal(untrustedDet.json.senderTrust.trusted, false);
        assert.equal(untrustedDet.json.attachments[0].contentBase64, null);
        assert.equal(untrustedDet.json.attachments[0].blockedByPolicy, true);
        assert.equal(untrustedDet.json.attachments[1].contentBase64, null);
        assert.equal(untrustedDet.json.attachments[1].blockedByPolicy, true);

        // 4b. Con allowUntrusted=true (solo tras clic explícito "Mostrar esta vez"), sí entrega inline content
        const unlockedOnce = await requestJson(`${srv.baseUrl}/api/email/messages/77?accountId=acc-sec-1&folder=INBOX&allowUntrusted=true`);
        assert.equal(unlockedOnce.status, 200);
        assert.equal(unlockedOnce.json.attachments[0].contentBase64, 'iVBORw0KGgo=');

        // 4c. Rechazar agregar dominio público (@gmail.com) como dominio seguro (400)
        const badDomain = await requestJson(`${srv.baseUrl}/api/email/trusted-senders`, {
            method: 'PUT',
            body: { accountId: 'acc-sec-1', action: 'add_domain', domain: 'gmail.com' }
        });
        assert.equal(badDomain.status, 400);

        // 4d. Rechazar correo malformado en add_sender (400)
        const badSender = await requestJson(`${srv.baseUrl}/api/email/trusted-senders`, {
            method: 'PUT',
            body: { accountId: 'acc-sec-1', action: 'add_sender', email: 'no-es-correo' }
        });
        assert.equal(badSender.status, 400);

        // 4e. Agregar remitente como seguro y comprobar que ahora GET /messages/77 lo marca confiable y entrega contenido
        const trustRes = await requestJson(`${srv.baseUrl}/api/email/trusted-senders`, {
            method: 'PUT',
            body: { accountId: 'acc-sec-1', action: 'add_sender', email: 'cobros@proveedor-nuevo.com' }
        });
        assert.equal(trustRes.status, 200);
        assert.deepEqual(trustRes.json.preferences.trustedSenders, ['cobros@proveedor-nuevo.com']);

        const trustedDet = await requestJson(`${srv.baseUrl}/api/email/messages/77?accountId=acc-sec-1&folder=INBOX`);
        assert.equal(trustedDet.status, 200);
        assert.equal(trustedDet.json.senderTrust.trusted, true);
        assert.equal(trustedDet.json.senderTrust.reason, 'trusted_sender');
        assert.equal(trustedDet.json.attachments[1].contentBase64, 'JVBERi0xLjQ=');

        // 4f. Quitar remitente seguro
        const rmRes = await requestJson(`${srv.baseUrl}/api/email/trusted-senders`, {
            method: 'PUT',
            body: { accountId: 'acc-sec-1', action: 'remove_sender', email: 'cobros@proveedor-nuevo.com' }
        });
        assert.equal(rmRes.status, 200);
        assert.deepEqual(rmRes.json.preferences.trustedSenders, []);
    } finally {
        srv.server.close();
    }

    // 5. Microsoft Graph: no descarga contentBytes de adjuntos si shouldIncludeAttachmentBytes devuelve false
    const graphUrls = [];
    const msMockFetch = async (url) => {
        graphUrls.push(url);
        if (url.includes('/attachments?')) {
            return {
                ok: true,
                status: 200,
                text: async () => JSON.stringify({
                    value: [{ id: 'att-1', name: 'mal.pdf', contentType: 'application/pdf', size: 2048, isInline: false }]
                })
            };
        }
        return {
            ok: true,
            status: 200,
            text: async () => JSON.stringify({
                id: 'ms-msg-1',
                subject: 'Prueba Graph',
                from: { emailAddress: { name: 'Extrano', address: 'x@extrano.com' } },
                toRecipients: [],
                hasAttachments: true,
                isRead: true,
                body: { contentType: 'html', content: '<p>Hola</p>' }
            })
        };
    };
    const msDet = await microsoftMailService.getMessageDetails(
        {
            id: 'ms-1',
            userId: 8,
            email: 'jr_1209@outlook.com',
            auth_type: 'microsoft_oauth',
            oauth_access_token: encryptConfigSecret('valid-tok'),
            oauth_refresh_token: encryptConfigSecret('valid-ref'),
            oauth_expires_at: new Date(Date.now() + 3600000)
        },
        'INBOX',
        'ms-msg-1',
        { markSeen: false, shouldIncludeAttachmentBytes: () => false },
        { fetch: msMockFetch, oauthConfig: { clientId: 'c', clientSecret: 's', tenantId: 'common' } }
    );
    assert.ok(graphUrls.some((u) => u.includes('$select=id,name,contentType,size,isInline,contentId')), 'Graph debe consultar solo metadatos sin contentBytes');
    assert.equal(msDet.attachments[0].contentBase64, null);

    // 6. Contratos UI y reglas AGENTS.md
    const root = path.resolve(__dirname, '..', '..');
    const secUtilSrc = fs.readFileSync(path.join(root, 'frontend/src/utils/emailSecurityUtils.js'), 'utf8');
    assert.ok(!secUtilSrc.includes('gridTemplateColumns') && !secUtilSrc.includes('window.confirm'));

    const correoSrc = fs.readFileSync(path.join(root, 'frontend/src/pages/CorreoCorporativo.jsx'), 'utf8');
    for (const marker of ['evaluateSenderTrust', 'sanitizeEmailHtmlForReading', '/email/trusted-senders', 'confirmUntrustedAttachmentAction', 'handleAllowImagesOnce']) {
        assert.ok(correoSrc.includes(marker), `CorreoCorporativo.jsx debe incluir ${marker}`);
    }

    const settingsSrc = fs.readFileSync(path.join(root, 'frontend/src/components/email/EmailSettingsPanel.jsx'), 'utf8');
    for (const marker of ['blockUntrustedImages', 'blockUntrustedAttachments', 'trustInternalDomains', 'trustSavedContacts', 'trustedSenders', 'trustedDomains']) {
        assert.ok(settingsSrc.includes(marker), `EmailSettingsPanel.jsx debe incluir ${marker}`);
    }

    // 7. Diagnóstico claro de "Login is disabled" en Outlook/Hotmail por IMAP/SMTP tradicional
    const outlookDisabledErr = emailService.createExposedMailError(
        new Error('Login is disabled'),
        'IMAP',
        'outlook.office365.com'
    );
    assert.equal(outlookDisabledErr.statusCode, 400);
    assert.equal(outlookDisabledErr.exposeToClient, true);
    assert.match(outlookDisabledErr.message, /OAuth2/i);
    assert.ok(correoSrc.includes('needsMicrosoftOAuth'), 'CorreoCorporativo.jsx debe alertar si una cuenta Outlook está por IMAP/SMTP tradicional');
});

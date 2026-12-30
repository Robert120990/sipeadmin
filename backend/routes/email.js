const express = require('express');
const crypto = require('crypto');
const { randomUUID } = crypto;
const rateLimit = require('express-rate-limit');
const { ipKeyGenerator } = rateLimit;
const { getDb } = require('../db');
const { authenticateToken, isAdminUser, invalidateUserAuthCache } = require('../middleware/auth');
const defaultEmailService = require('../services/emailService');
const defaultEmailAiService = require('../services/emailAiService');
const defaultMicrosoftMailService = require('../services/microsoftMailService');
const { encryptConfigSecret, decryptConfigSecret } = require('../utils/secretCrypto');
const { sendSafeError } = require('../utils/errorHandler');

const MAX_SIGNATURE_HTML_BYTES = 100 * 1024; // 100 KB
const MAX_USER_EMAIL_ACCOUNTS = 2;

const EMAIL_WORKFLOW_TAGS = [
    { key: 'alerta', label: 'En Alerta', color: '#ef4444' },
    { key: 'en_programacion', label: 'En Programación', color: '#a855f7' },
    { key: 'pendiente_pago', label: 'Pendiente Pago', color: '#f97316' },
    { key: 'en_revision', label: 'En Revisión', color: '#eab308' },
    { key: 'completado', label: 'Gestionado', color: '#10b981' },
    { key: 'informativo', label: 'Informativo', color: '#38bdf8' }
];
const VALID_EMAIL_TAG_KEYS = new Set(EMAIL_WORKFLOW_TAGS.map((t) => t.key));
const emailTagsTableReadyPools = new WeakSet();

const isMicrosoftOAuthAccount = (account) => (
    String(account?.auth_type || '').trim().toLowerCase() === 'microsoft_oauth'
);

const escapeHtmlText = (raw) => String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const sanitizePopupOrigin = (rawOrigin) => {
    const clean = String(rawOrigin || '').trim();
    if (/^https?:\/\/[a-z0-9.-]+(?::\d{1,5})?$/i.test(clean)) return clean;
    return null;
};

const safeJsonParse = (raw, fallback) => {
    if (raw === undefined || raw === null || raw === '') return fallback;
    if (typeof raw === 'object') return raw;
    try {
        return JSON.parse(String(raw));
    } catch {
        return fallback;
    }
};

const emailRateLimitKeyGenerator = (req) => {
    if (req.user?.id !== undefined && req.user?.id !== null) {
        return String(req.user.id);
    }
    return ipKeyGenerator(req.ip || req.socket?.remoteAddress || '0.0.0.0');
};

const emailTestLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 15,
    keyGenerator: emailRateLimitKeyGenerator,
    message: { message: 'Demasiadas pruebas de conexión de correo. Intenta nuevamente en unos minutos.' },
    standardHeaders: true,
    legacyHeaders: false
});

const emailSendLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 60,
    keyGenerator: emailRateLimitKeyGenerator,
    message: { message: 'Límite temporal de envíos de correo alcanzado. Intenta nuevamente en unos minutos.' },
    standardHeaders: true,
    legacyHeaders: false
});

const emailNotifyCheckLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 240,
    keyGenerator: emailRateLimitKeyGenerator,
    message: { message: 'Demasiadas verificaciones de notificaciones de correo.' },
    standardHeaders: true,
    legacyHeaders: false
});

const emailContactsSyncLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 15,
    keyGenerator: emailRateLimitKeyGenerator,
    message: { message: 'Demasiadas sincronizaciones de contactos seguidas. Intenta nuevamente en unos minutos.' },
    standardHeaders: true,
    legacyHeaders: false
});

const hasCredentialTargetChanged = (existing, {
    email,
    authUsername,
    imapHost,
    smtpHost,
    imapPort,
    smtpPort,
    imapSecure,
    smtpSecure,
    imapTlsReject,
    smtpTlsReject
}) => {
    if (!existing) return false;
    const norm = (v) => String(v || '').trim().toLowerCase();
    const normBool = (v, fallback = true) => (
        v === undefined || v === null ? fallback : (v !== false && v !== 0 && v !== '0')
    );
    const normPort = (v, fallback) => {
        const n = Number.parseInt(String(v ?? fallback), 10);
        return Number.isInteger(n) ? n : fallback;
    };
    const prevAuth = norm(existing.auth_username || existing.email);
    const nextAuth = norm(authUsername || email || existing.auth_username || existing.email);
    if (imapHost && existing.imap_host && norm(imapHost) !== norm(existing.imap_host)) return true;
    if (smtpHost && existing.smtp_host && norm(smtpHost) !== norm(existing.smtp_host)) return true;
    if (email && existing.email && norm(email) !== norm(existing.email)) return true;
    if (nextAuth !== prevAuth) return true;
    if (imapPort !== undefined && normPort(imapPort, 993) !== normPort(existing.imap_port, 993)) return true;
    if (smtpPort !== undefined && normPort(smtpPort, 465) !== normPort(existing.smtp_port, 465)) return true;
    if (imapSecure !== undefined && normBool(imapSecure, true) !== normBool(existing.imap_secure, true)) return true;
    if (smtpSecure !== undefined && normBool(smtpSecure, true) !== normBool(existing.smtp_secure, true)) return true;
    if (imapTlsReject !== undefined && normBool(imapTlsReject, true) !== normBool(existing.imap_tls_reject_unauthorized, true)) return true;
    if (smtpTlsReject !== undefined && normBool(smtpTlsReject, true) !== normBool(existing.smtp_tls_reject_unauthorized, true)) return true;
    return false;
};

const hasEmailAccess = (user, action = 'view') => {
    if (!user) return false;
    if (isAdminUser(user)) return true;
    const perms = Array.isArray(user.permissions) ? user.permissions : [];
    const hasRoute = perms.includes('/dashboard/correo');
    switch (action) {
        case 'view':
            return hasRoute || perms.includes('view_email') || perms.includes('create_email') || perms.includes('edit_email') || perms.includes('delete_email');
        case 'create':
        case 'send':
            return perms.includes('create_email') || hasRoute;
        case 'edit':
        case 'manage':
            return perms.includes('edit_email') || perms.includes('create_email') || hasRoute;
        case 'delete':
            return perms.includes('delete_email') || perms.includes('edit_email') || hasRoute;
        case 'global':
            return perms.includes('manage_email_global');
        default:
            return hasRoute;
    }
};

const requireEmailPermission = (action = 'view') => (req, res, next) => {
    if (!req.user) {
        return res.status(401).json({ message: 'Usuario no autenticado' });
    }
    if (!hasEmailAccess(req.user, action)) {
        return res.status(403).json({
            message: 'No tienes permisos suficientes para esta acción en Correo Corporativo.'
        });
    }
    return next();
};

const handleRouteError = (res, error, defaultMessage) => {
    if ((Number.isInteger(error?.statusCode) && error.statusCode >= 400 && error.statusCode < 500) || error?.exposeToClient === true) {
        const statusCode = Number.isInteger(error?.statusCode) ? error.statusCode : 502;
        return res.status(statusCode).json({
            message: error.message || defaultMessage,
            error: error.message || defaultMessage
        });
    }
    return sendSafeError(res, error, defaultMessage, 500);
};

function createEmailRouter(deps = {}) {
    const router = express.Router();
    const resolveDb = deps.getDb || getDb;
    const svc = deps.emailService || defaultEmailService;
    const aiSvc = deps.emailAiService || defaultEmailAiService;
    const msSvc = deps.microsoftMailService || defaultMicrosoftMailService;
    const authMiddleware = deps.authenticateToken || authenticateToken;

    const resolveDefaultMicrosoftRedirectUri = (req = null) => {
        const envUri = String(process.env.MICROSOFT_REDIRECT_URI || '').trim();
        if (envUri) return envUri;
        if (req) {
            const rawHost = String(req.headers?.['x-forwarded-host'] || req.headers?.host || '').split(',')[0].trim();
            if (rawHost && /^[a-z0-9.-]+(?::\d{1,5})?$/i.test(rawHost)) {
                const rawProto = String(req.headers?.['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim().toLowerCase();
                const proto = (rawProto === 'http' && /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(rawHost)) ? 'http' : 'https';
                return `${proto}://${rawHost}/api/email/oauth/microsoft/callback`;
            }
        }
        return 'https://admin.sipesv.com/api/email/oauth/microsoft/callback';
    };

    const loadMicrosoftOAuthConfig = async (req = null) => {
        const db = resolveDb();
        let dbCfg = null;
        if (db) {
            try {
                const [rows] = await db.query(
                    "SELECT config_value FROM system_config WHERE config_key = 'email_microsoft_oauth' LIMIT 1"
                );
                const parsed = safeJsonParse(rows?.[0]?.config_value, null);
                if (parsed && typeof parsed === 'object') {
                    let decryptedSecret = '';
                    if (parsed.clientSecretEnc) {
                        try { decryptedSecret = decryptConfigSecret(String(parsed.clientSecretEnc)); } catch { decryptedSecret = ''; }
                    }
                    dbCfg = {
                        clientId: String(parsed.clientId || '').trim(),
                        clientSecret: decryptedSecret,
                        tenantId: msSvc.sanitizeTenantId(parsed.tenantId),
                        redirectUri: String(parsed.redirectUri || '').trim()
                    };
                }
            } catch {
                dbCfg = null;
            }
        }

        const envClientId = String(process.env.MICROSOFT_CLIENT_ID || '').trim();
        const envClientSecret = String(process.env.MICROSOFT_CLIENT_SECRET || '').trim();
        const envTenantId = msSvc.sanitizeTenantId(process.env.MICROSOFT_TENANT_ID);
        const defaultRedirect = resolveDefaultMicrosoftRedirectUri(req);

        if (dbCfg?.clientId && dbCfg?.clientSecret) {
            return {
                configured: true,
                source: 'db',
                clientId: dbCfg.clientId,
                clientSecret: dbCfg.clientSecret,
                hasClientSecret: true,
                tenantId: dbCfg.tenantId || msSvc.MICROSOFT_DEFAULT_TENANT,
                redirectUri: dbCfg.redirectUri || defaultRedirect
            };
        }
        if (envClientId && envClientSecret) {
            return {
                configured: true,
                source: 'env',
                clientId: envClientId,
                clientSecret: envClientSecret,
                hasClientSecret: true,
                tenantId: envTenantId,
                redirectUri: defaultRedirect
            };
        }
        return {
            configured: false,
            source: 'none',
            clientId: dbCfg?.clientId || envClientId || '',
            clientSecret: '',
            hasClientSecret: false,
            tenantId: dbCfg?.tenantId || envTenantId || msSvc.MICROSOFT_DEFAULT_TENANT,
            redirectUri: dbCfg?.redirectUri || defaultRedirect
        };
    };

    const buildMicrosoftCtx = async (req = null) => {
        const oauthConfig = await loadMicrosoftOAuthConfig(req);
        const db = resolveDb();
        return {
            oauthConfig,
            persistTokens: async ({ accountId, userId, accessTokenEnc, refreshTokenEnc, expiresAt, scope }) => {
                if (!db || !accountId || !userId) return;
                await db.query(
                    `UPDATE user_email_accounts
                     SET oauth_access_token = ?, oauth_refresh_token = ?, oauth_expires_at = ?, oauth_scope = ?
                     WHERE id = ? AND userId = ?`,
                    [accessTokenEnc, refreshTokenEnc, expiresAt, scope || null, accountId, userId]
                );
            }
        };
    };

    const ensureEmailTagsTable = async (db) => {
        if (!db || typeof db.query !== 'function') return;
        if (emailTagsTableReadyPools.has(db)) return;
        try {
            await db.query(`
                CREATE TABLE IF NOT EXISTS email_message_tags (
                    id BIGINT AUTO_INCREMENT PRIMARY KEY,
                    userId INT NOT NULL,
                    account_id VARCHAR(36) NOT NULL,
                    folder VARCHAR(80) NOT NULL DEFAULT 'INBOX',
                    message_uid VARCHAR(180) NOT NULL,
                    message_id VARCHAR(255) NULL,
                    tag_key VARCHAR(40) NOT NULL,
                    note VARCHAR(160) NULL,
                    subject_preview VARCHAR(200) NULL,
                    from_preview VARCHAR(150) NULL,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    UNIQUE KEY uq_emt_user_acc_folder_uid (userId, account_id, folder, message_uid),
                    INDEX idx_emt_user_acc_tag (userId, account_id, tag_key),
                    INDEX idx_emt_user_acc_folder (userId, account_id, folder)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
            `);
            emailTagsTableReadyPools.add(db);
        } catch {
            // Best-effort en entornos con mocks reducidos
        }
    };

    const loadWorkflowTagsForUids = async (db, { userId, accountId, folder, uids = [] }) => {
        const map = new Map();
        if (!db || typeof db.query !== 'function' || !userId || !accountId) return map;
        const cleanUids = [...new Set((uids || []).map((u) => String(u ?? '').trim()).filter(Boolean))].slice(0, 150);
        if (cleanUids.length === 0) return map;
        try {
            await ensureEmailTagsTable(db);
            const placeholders = cleanUids.map(() => '?').join(',');
            const [rows] = await db.query(
                `SELECT message_uid, tag_key, note, updated_at
                 FROM email_message_tags
                 WHERE userId = ? AND account_id = ? AND folder = ? AND message_uid IN (${placeholders})`,
                [userId, String(accountId), String(folder || 'INBOX').slice(0, 80), ...cleanUids]
            );
            for (const row of (rows || [])) {
                if (row?.message_uid && VALID_EMAIL_TAG_KEYS.has(String(row.tag_key))) {
                    map.set(String(row.message_uid), {
                        tag_key: String(row.tag_key),
                        note: row.note ? String(row.note) : '',
                        updated_at: row.updated_at || null
                    });
                }
            }
        } catch {
            // Best-effort para no interrumpir lectura del buzón
        }
        return map;
    };

    const loadUserEmailAccounts = async (userId) => {
        const db = resolveDb();
        if (!db || !userId) return [];
        const [rows] = await db.query(
            'SELECT * FROM user_email_accounts WHERE userId = ? ORDER BY is_primary DESC, created_at ASC',
            [userId]
        );
        if (!Array.isArray(rows) || rows.length === 0) return [];
        return [...rows].sort((a, b) => {
            const pa = a?.is_primary === 1 || a?.is_primary === true ? 1 : 0;
            const pb = b?.is_primary === 1 || b?.is_primary === true ? 1 : 0;
            if (pb !== pa) return pb - pa;
            const ta = a?.created_at ? new Date(a.created_at).getTime() : 0;
            const tb = b?.created_at ? new Date(b.created_at).getTime() : 0;
            return ta - tb;
        });
    };

    const resolveUserEmailAccount = async (userId, accountId = null) => {
        const accounts = await loadUserEmailAccounts(userId);
        const cleanId = accountId !== undefined && accountId !== null ? String(accountId).trim() : '';
        if (cleanId) {
            const found = accounts.find((a) => String(a.id) === cleanId);
            if (!found) {
                const err = new Error('La cuenta de correo seleccionada no existe o no pertenece a tu usuario.');
                err.statusCode = 404;
                throw err;
            }
            return found;
        }
        return accounts[0] || null;
    };

    const loadUserEmailAccount = async (userId, accountId = null) => (
        resolveUserEmailAccount(userId, accountId)
    );

    const loadUserAssignedEmail = async (userId, fallbackEmail = null) => {
        const db = resolveDb();
        if (!db || !userId) return String(fallbackEmail || '').trim().toLowerCase();
        try {
            const [rows] = await db.query('SELECT email FROM users WHERE id = ? LIMIT 1', [userId]);
            const dbEmail = String(rows?.[0]?.email || '').trim().toLowerCase();
            return dbEmail || String(fallbackEmail || '').trim().toLowerCase();
        } catch {
            return String(fallbackEmail || '').trim().toLowerCase();
        }
    };

    const loadEmailGlobalSettings = async () => {
        const db = resolveDb();
        if (!db) return { ...svc.DEFAULT_EMAIL_GLOBAL_SETTINGS };
        try {
            const [rows] = await db.query(
                "SELECT config_value FROM system_config WHERE config_key = 'email_global_settings' LIMIT 1"
            );
            const raw = rows?.[0]?.config_value;
            const parsed = safeJsonParse(raw, {});
            return svc.normalizeEmailGlobalSettings(parsed);
        } catch {
            return { ...svc.DEFAULT_EMAIL_GLOBAL_SETTINGS };
        }
    };

    const toPublicAccountDto = (row, globalSettings, ownerMeta = {}) => {
        const safeGlobal = globalSettings || { ...svc.DEFAULT_EMAIL_GLOBAL_SETTINGS };
        const assignedEmail = String(ownerMeta.assignedEmail || '').trim().toLowerCase();
        if (!row) {
            return {
                configured: false,
                id: null,
                account_label: '',
                is_primary: true,
                assigned_email: assignedEmail,
                email: assignedEmail,
                display_name: ownerMeta.nombre || '',
                auth_username: '',
                reply_to: '',
                hasPassword: false,
                imap_host: safeGlobal.defaultImapHost,
                imap_port: safeGlobal.defaultImapPort,
                imap_secure: safeGlobal.defaultImapSecure,
                imap_tls_reject_unauthorized: true,
                smtp_host: safeGlobal.defaultSmtpHost,
                smtp_port: safeGlobal.defaultSmtpPort,
                smtp_secure: safeGlobal.defaultSmtpSecure,
                smtp_tls_reject_unauthorized: true,
                default_to: '',
                default_cc: '',
                default_bcc: '',
                signature: safeGlobal.defaultSignature || '',
                signature_html: safeGlobal.defaultSignatureHtml || '',
                preferences: {
                    ...svc.DEFAULT_USER_EMAIL_PREFERENCES,
                    saveToSent: Boolean(safeGlobal.defaultSaveToSent)
                },
                templates: {},
                contacts: [],
                globalSettings: safeGlobal
            };
        }

        const prefs = svc.normalizeUserEmailPreferences(safeJsonParse(row.preferences_json, {}));
        const templates = svc.normalizeUserEmailTemplates(safeJsonParse(row.templates_json, {}));
        const contacts = svc.normalizeUserEmailContacts(safeJsonParse(row.contacts_json, []));

        return {
            configured: true,
            id: row.id,
            account_label: row.account_label || '',
            is_primary: row.is_primary === 1 || row.is_primary === true,
            auth_type: row.auth_type || 'password',
            oauth_connected: Boolean(isMicrosoftOAuthAccount(row) && row.oauth_refresh_token),
            assigned_email: assignedEmail || String(row.email || '').trim().toLowerCase(),
            email: row.email || '',
            display_name: row.display_name || '',
            auth_username: row.auth_username || '',
            reply_to: row.reply_to || '',
            hasPassword: Boolean(row.password) || Boolean(isMicrosoftOAuthAccount(row) && row.oauth_refresh_token),
            imap_host: row.imap_host || safeGlobal.defaultImapHost,
            imap_port: Number(row.imap_port || safeGlobal.defaultImapPort),
            imap_secure: row.imap_secure !== 0 && row.imap_secure !== false,
            imap_tls_reject_unauthorized: row.imap_tls_reject_unauthorized !== 0 && row.imap_tls_reject_unauthorized !== false,
            smtp_host: row.smtp_host || safeGlobal.defaultSmtpHost,
            smtp_port: Number(row.smtp_port || safeGlobal.defaultSmtpPort),
            smtp_secure: row.smtp_secure !== 0 && row.smtp_secure !== false,
            smtp_tls_reject_unauthorized: row.smtp_tls_reject_unauthorized !== 0 && row.smtp_tls_reject_unauthorized !== false,
            default_to: row.default_to || '',
            default_cc: row.default_cc || '',
            default_bcc: row.default_bcc || '',
            signature: row.signature || '',
            signature_html: row.signature_html || '',
            preferences: prefs,
            templates,
            contacts,
            globalSettings: safeGlobal,
            updated_at: row.updated_at || null
        };
    };

    const buildConfigResponse = (accounts, selectedRow, globalSettings, ownerMeta = {}, msOAuthConfig = null) => {
        const list = Array.isArray(accounts) ? accounts : [];
        const publicAccounts = list.map((acc) => toPublicAccountDto(acc, globalSettings, ownerMeta));
        const selected = selectedRow || list[0] || null;
        const primaryDto = toPublicAccountDto(selected, globalSettings, ownerMeta);
        return {
            ...primaryDto,
            accounts: publicAccounts,
            activeAccountId: selected?.id || null,
            maxAccounts: MAX_USER_EMAIL_ACCOUNTS,
            canAddAccount: list.length < MAX_USER_EMAIL_ACCOUNTS,
            ...(msOAuthConfig ? {
                microsoftOAuth: {
                    configured: Boolean(msOAuthConfig.configured),
                    redirectUri: msOAuthConfig.redirectUri || ''
                }
            } : {})
        };
    };

    const withUserPrefs = (account) => {
        if (!account) return null;
        const prefs = svc.normalizeUserEmailPreferences(safeJsonParse(account.preferences_json, {}));
        return {
            ...account,
            sentFolder: prefs.sentFolder || '',
            trashFolder: prefs.trashFolder || '',
            _prefs: prefs
        };
    };

    const emitUserEmailUpdate = (req, userId, payload = {}) => {
        try {
            if (req.io && userId) {
                req.io.to(`user_${Number(userId)}`).emit('email_updated', {
                    ...payload,
                    timestamp: new Date().toISOString()
                });
            }
        } catch {
            // Best-effort real-time notification
        }
    };

    const saveSendHistory = async ({
        userId, username, fromEmail, toEmails, ccEmails, subject,
        entityType, entityId, attachmentsMeta, messageId, status, errorMessage
    }) => {
        const db = resolveDb();
        if (!db) return null;
        const id = randomUUID();
        try {
            await db.query(
                `INSERT INTO email_send_history
                 (id, userId, username, from_email, to_emails, cc_emails, subject,
                  entity_type, entity_id, attachments_meta, message_id, status, error_message)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    id,
                    userId || null,
                    username || null,
                    fromEmail || null,
                    Array.isArray(toEmails) ? toEmails.join(', ') : String(toEmails || ''),
                    Array.isArray(ccEmails) ? ccEmails.join(', ') : String(ccEmails || ''),
                    String(subject || '').slice(0, 255),
                    entityType || null,
                    entityId ? String(entityId).slice(0, 100) : null,
                    JSON.stringify(attachmentsMeta || []),
                    messageId || null,
                    status === 'FAILED' ? 'FAILED' : 'SENT',
                    errorMessage ? String(errorMessage).slice(0, 2000) : null
                ]
            );
            return id;
        } catch (err) {
            console.warn('[Email] Error guardando historial de envíos:', err.message);
            return null;
        }
    };

    const renderOAuthPopupHtml = (res, { ok, message, email = '', accountId = null, targetOrigin = null }) => {
        const nonce = crypto.randomBytes(16).toString('base64');
        const safeOrigin = sanitizePopupOrigin(targetOrigin);
        const payloadJson = JSON.stringify({
            type: 'sipe-email-oauth-result',
            provider: 'microsoft',
            ok: Boolean(ok),
            message: String(message || ''),
            email: String(email || ''),
            accountId: accountId || null
        }).replace(/</g, '\\u003c');

        res.setHeader('Content-Security-Policy', `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'`);
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Content-Type', 'text/html; charset=utf-8');

        const title = ok ? 'Cuenta Microsoft / Outlook conectada' : 'No se pudo conectar Outlook';
        const accent = ok ? '#10b981' : '#ef4444';
        return res.status(ok ? 200 : 400).send(`<!DOCTYPE html>
<html lang="es">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtmlText(title)}</title>
<style>body{font-family:system-ui,-apple-system,sans-serif;background:#0f172a;color:#e2e8f0;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:1rem}
.box{max-width:440px;width:100%;background:#1e293b;border:1px solid rgba(255,255,255,.12);border-top:4px solid ${accent};border-radius:12px;padding:1.25rem 1.5rem;text-align:center}
h2{margin:0 0 .5rem;font-size:1.05rem}p{margin:0 0 1rem;font-size:.86rem;color:#cbd5e1;line-height:1.45}
button{background:#2563eb;color:#fff;border:none;border-radius:8px;padding:.55rem 1.1rem;font-size:.84rem;cursor:pointer}</style>
</head>
<body><div class="box"><h2>${escapeHtmlText(title)}</h2><p>${escapeHtmlText(message)}</p><button id="closeBtn" type="button">Cerrar ventana</button></div>
<script nonce="${nonce}">
(function(){
  var data = ${payloadJson};
  var target = ${safeOrigin ? JSON.stringify(safeOrigin) : 'window.location.origin'};
  try { if (window.opener && !window.opener.closed) { window.opener.postMessage(data, target); } } catch (e) {}
  var btn = document.getElementById('closeBtn');
  if (btn) btn.addEventListener('click', function(){ window.close(); });
  if (data.ok) { setTimeout(function(){ window.close(); }, 900); }
})();
</script></body></html>`);
    };

    // 0. Callback OAuth2 de Microsoft / Outlook (autenticado por state firmado HMAC-SHA256; sin header Bearer)
    router.get('/oauth/microsoft/callback', async (req, res) => {
        const db = resolveDb();
        const rawState = String(req.query?.state || '');
        const state = msSvc.verifyOAuthState(rawState);
        const targetOrigin = state?.origin || null;

        if (req.query?.error) {
            const errDesc = String(req.query.error_description || req.query.error || 'Autorización cancelada.');
            return renderOAuthPopupHtml(res, {
                ok: false,
                message: `Microsoft canceló o rechazó la autorización: ${errDesc.slice(0, 220)}`,
                targetOrigin
            });
        }

        const code = String(req.query?.code || '').trim();
        if (!state || !state.userId || !code) {
            return renderOAuthPopupHtml(res, {
                ok: false,
                message: 'La sesión de autorización expiró o es inválida. Intenta conectar tu cuenta de Outlook nuevamente.',
                targetOrigin
            });
        }

        try {
            const oauthConfig = await loadMicrosoftOAuthConfig(req);
            if (!oauthConfig.configured) {
                return renderOAuthPopupHtml(res, {
                    ok: false,
                    message: 'La integración Microsoft / Outlook no está configurada en el servidor.',
                    targetOrigin
                });
            }

            const tokens = await msSvc.exchangeCodeForTokens({
                code,
                clientId: oauthConfig.clientId,
                clientSecret: oauthConfig.clientSecret,
                tenantId: oauthConfig.tenantId,
                redirectUri: oauthConfig.redirectUri
            });
            if (!tokens.refreshToken) {
                return renderOAuthPopupHtml(res, {
                    ok: false,
                    message: 'Microsoft no devolvió un token de renovación (offline_access). Verifica los permisos de la aplicación en Entra ID.',
                    targetOrigin
                });
            }

            const profile = await msSvc.fetchMicrosoftProfile(tokens.accessToken);
            const email = String(profile.email || '').trim().toLowerCase();
            if (!svc.isValidEmailAddress(email)) {
                return renderOAuthPopupHtml(res, {
                    ok: false,
                    message: 'No se pudo identificar una dirección de correo válida desde tu cuenta Microsoft.',
                    targetOrigin
                });
            }

            const actorId = Number(state.userId);

            // Validar unicidad frente a otros usuarios (anti-IDOR / anti-colisión)
            const [dupUsers] = await db.query(
                'SELECT id FROM users WHERE LOWER(email) = LOWER(?) AND id != ? LIMIT 3',
                [email, actorId]
            );
            if ((dupUsers || []).some((r) => Number(r.id) !== actorId)) {
                return renderOAuthPopupHtml(res, {
                    ok: false,
                    message: `El correo "${email}" ya está asignado a otro usuario en SIPE Admin.`,
                    targetOrigin
                });
            }
            const [dupAccounts] = await db.query(
                'SELECT userId FROM user_email_accounts WHERE LOWER(email) = LOWER(?) AND userId != ? LIMIT 3',
                [email, actorId]
            );
            if ((dupAccounts || []).some((r) => Number(r.userId) !== actorId)) {
                return renderOAuthPopupHtml(res, {
                    ok: false,
                    message: `El correo "${email}" ya está conectado en la bandeja de otro usuario.`,
                    targetOrigin
                });
            }

            const existingAccounts = await loadUserEmailAccounts(actorId);
            const sameEmailAccount = existingAccounts.find((a) => String(a.email || '').trim().toLowerCase() === email) || null;
            const requestedTarget = state.accountId
                ? (existingAccounts.find((a) => String(a.id) === String(state.accountId)) || null)
                : null;
            const targetExisting = sameEmailAccount || (state.mode === 'update' ? requestedTarget : null);

            if (!targetExisting && existingAccounts.length >= MAX_USER_EMAIL_ACCOUNTS) {
                return renderOAuthPopupHtml(res, {
                    ok: false,
                    message: `Ya alcanzaste el máximo de ${MAX_USER_EMAIL_ACCOUNTS} cuentas de correo configuradas. Desconecta una primero si deseas reemplazarla.`,
                    targetOrigin
                });
            }

            const accessTokenEnc = encryptConfigSecret(tokens.accessToken);
            const refreshTokenEnc = encryptConfigSecret(tokens.refreshToken);
            const accountLabel = svc.sanitizeHeaderValue(
                state.accountLabel || targetExisting?.account_label || 'Outlook',
                80
            );
            const displayName = svc.sanitizeHeaderValue(
                profile.displayName || targetExisting?.display_name || '',
                150
            );
            const effectiveIsPrimary = targetExisting
                ? ((targetExisting.is_primary === 1 || targetExisting.is_primary === true || existingAccounts.length === 1) ? 1 : 0)
                : (existingAccounts.length === 0 ? 1 : 0);

            let savedId = targetExisting?.id || randomUUID();
            if (targetExisting) {
                await db.query(
                    `UPDATE user_email_accounts
                     SET email = ?, account_label = ?, auth_type = 'microsoft_oauth', display_name = ?,
                         imap_host = 'outlook.office365.com', imap_port = 993, imap_secure = 1, imap_tls_reject_unauthorized = 1,
                         smtp_host = 'smtp.office365.com', smtp_port = 587, smtp_secure = 0, smtp_tls_reject_unauthorized = 1,
                         oauth_access_token = ?, oauth_refresh_token = ?, oauth_expires_at = ?, oauth_scope = ?
                     WHERE id = ? AND userId = ?`,
                    [
                        email, accountLabel || null, displayName || null,
                        accessTokenEnc, refreshTokenEnc, tokens.expiresAt, tokens.scope || null,
                        targetExisting.id, actorId
                    ]
                );
            } else {
                const defaultPrefs = JSON.stringify(svc.DEFAULT_USER_EMAIL_PREFERENCES);
                await db.query(
                    `INSERT INTO user_email_accounts
                     (id, userId, email, account_label, is_primary, auth_type, display_name, password,
                      oauth_access_token, oauth_refresh_token, oauth_expires_at, oauth_scope,
                      imap_host, imap_port, imap_secure, imap_tls_reject_unauthorized,
                      smtp_host, smtp_port, smtp_secure, smtp_tls_reject_unauthorized,
                      preferences_json, templates_json, contacts_json)
                     VALUES (?, ?, ?, ?, ?, 'microsoft_oauth', ?, '', ?, ?, ?, ?, 'outlook.office365.com', 993, 1, 1, 'smtp.office365.com', 587, 0, 1, ?, '{}', '[]')`,
                    [
                        savedId, actorId, email, accountLabel || null, effectiveIsPrimary, displayName || null,
                        accessTokenEnc, refreshTokenEnc, tokens.expiresAt, tokens.scope || null,
                        defaultPrefs
                    ]
                );
            }

            svc.clearAttachmentCache?.(actorId);
            emitUserEmailUpdate(req, actorId, { type: 'config_saved', accountId: savedId, email, auth_type: 'microsoft_oauth' });
            return renderOAuthPopupHtml(res, {
                ok: true,
                message: `La cuenta ${email} quedó conectada correctamente en SIPE Admin.`,
                email,
                accountId: savedId,
                targetOrigin
            });
        } catch (error) {
            return renderOAuthPopupHtml(res, {
                ok: false,
                message: error?.message || 'Error al finalizar la conexión con Microsoft / Outlook.',
                targetOrigin
            });
        }
    });

    // Todas las demás rutas requieren autenticación JWT válida
    router.use(authMiddleware);

    // 0b. Estado de integración Microsoft / Outlook OAuth2
    router.get('/oauth/microsoft/status', requireEmailPermission('view'), async (req, res) => {
        try {
            const cfg = await loadMicrosoftOAuthConfig(req);
            const canManageGlobal = hasEmailAccess(req.user, 'global');
            return res.json({
                configured: cfg.configured,
                source: cfg.source,
                tenantId: cfg.tenantId,
                redirectUri: cfg.redirectUri,
                ...(canManageGlobal ? {
                    clientId: cfg.clientId,
                    hasClientSecret: cfg.hasClientSecret
                } : {})
            });
        } catch (error) {
            return handleRouteError(res, error, 'Error al consultar estado de Microsoft OAuth');
        }
    });

    // 0c. Guardar credenciales de aplicación Microsoft Entra ID (solo administradores / manage_email_global)
    router.put('/oauth/microsoft/settings', requireEmailPermission('global'), async (req, res) => {
        const db = resolveDb();
        try {
            const body = req.body || {};
            const clientId = String(body.clientId || '').trim();
            const rawSecret = String(body.clientSecret || '').trim();
            const tenantId = msSvc.sanitizeTenantId(body.tenantId);
            const redirectUriRaw = String(body.redirectUri || '').trim();

            if (!clientId || clientId.length > 120 || !/^[a-z0-9._-]+$/i.test(clientId)) {
                return res.status(400).json({ message: 'Ingresa un Application (client) ID válido de Microsoft Entra ID.' });
            }
            if (redirectUriRaw && !/^https?:\/\/[a-z0-9.-]+(?::\d{1,5})?\/api\/email\/oauth\/microsoft\/callback$/i.test(redirectUriRaw)) {
                return res.status(400).json({ message: 'La URL de redirección debe terminar en /api/email/oauth/microsoft/callback.' });
            }

            const existing = await loadMicrosoftOAuthConfig(req);
            const finalSecret = rawSecret || existing.clientSecret;
            if (!finalSecret) {
                return res.status(400).json({ message: 'Ingresa el Client Secret generado en Microsoft Entra ID.' });
            }

            const payload = {
                clientId,
                clientSecretEnc: encryptConfigSecret(finalSecret),
                tenantId,
                redirectUri: redirectUriRaw || ''
            };

            await db.query(
                `INSERT INTO system_config (config_key, config_value, updated_by)
                 VALUES ('email_microsoft_oauth', ?, ?)
                 ON DUPLICATE KEY UPDATE config_value = VALUES(config_value), updated_by = VALUES(updated_by)`,
                [JSON.stringify(payload), req.user?.username || 'admin']
            );

            const updated = await loadMicrosoftOAuthConfig(req);
            return res.json({
                success: true,
                microsoftOAuth: {
                    configured: updated.configured,
                    source: updated.source,
                    clientId: updated.clientId,
                    hasClientSecret: updated.hasClientSecret,
                    tenantId: updated.tenantId,
                    redirectUri: updated.redirectUri
                }
            });
        } catch (error) {
            return handleRouteError(res, error, 'Error al guardar configuración de Microsoft / Outlook');
        }
    });

    // 0d. Iniciar flujo OAuth2 para conectar cuenta Outlook / Hotmail / Microsoft 365
    router.post('/oauth/microsoft/start', requireEmailPermission('manage'), async (req, res) => {
        try {
            const oauthConfig = await loadMicrosoftOAuthConfig(req);
            if (!oauthConfig.configured) {
                return res.status(400).json({
                    message: 'La conexión con Microsoft / Outlook aún no está configurada. Un administrador debe registrar Client ID y Client Secret en Configuración → Políticas Globales.'
                });
            }

            const body = req.body || {};
            const mode = String(body.mode || 'create').trim().toLowerCase() === 'update' ? 'update' : 'create';
            const existingAccounts = await loadUserEmailAccounts(req.user.id);
            const accountId = mode === 'update' ? (String(body.accountId || '').trim() || null) : null;

            if (accountId && !existingAccounts.some((a) => String(a.id) === accountId)) {
                return res.status(404).json({ message: 'La cuenta de correo a reconectar no pertenece a tu usuario.' });
            }
            if (mode === 'create' && existingAccounts.length >= MAX_USER_EMAIL_ACCOUNTS) {
                return res.status(400).json({
                    message: `Ya alcanzaste el límite máximo de ${MAX_USER_EMAIL_ACCOUNTS} cuentas de correo por usuario.`
                });
            }

            const state = msSvc.signOAuthState({
                userId: req.user.id,
                mode,
                accountId,
                accountLabel: svc.sanitizeHeaderValue(body.account_label || '', 80),
                origin: sanitizePopupOrigin(req.headers?.origin) || null
            });

            const authUrl = msSvc.buildMicrosoftAuthUrl({
                clientId: oauthConfig.clientId,
                tenantId: oauthConfig.tenantId,
                redirectUri: oauthConfig.redirectUri,
                state,
                loginHint: String(body.email || '').trim()
            });

            return res.json({ authUrl, redirectUri: oauthConfig.redirectUri });
        } catch (error) {
            return handleRouteError(res, error, 'Error al iniciar conexión con Microsoft / Outlook');
        }
    });

    // 1. Obtener configuración de correo propia del usuario (incluye lista de hasta 2 cuentas)
    router.get('/config', requireEmailPermission('view'), async (req, res) => {
        try {
            const [accounts, globalSettings, assignedEmail, msOAuth] = await Promise.all([
                loadUserEmailAccounts(req.user.id),
                loadEmailGlobalSettings(),
                loadUserAssignedEmail(req.user.id, req.user.email || null),
                loadMicrosoftOAuthConfig(req)
            ]);
            const requestedId = String(req.query.accountId || '').trim();
            let selected = accounts[0] || null;
            if (requestedId) {
                const match = accounts.find((a) => String(a.id) === requestedId);
                if (!match) {
                    return res.status(404).json({ message: 'La cuenta de correo seleccionada no existe o no pertenece a tu usuario.' });
                }
                selected = match;
            }
            return res.json(buildConfigResponse(accounts, selected, globalSettings, {
                id: req.user.id,
                username: req.user.username,
                nombre: req.user.nombre,
                assignedEmail
            }, msOAuth));
        } catch (error) {
            return handleRouteError(res, error, 'Error al consultar configuración de correo');
        }
    });

    // 1b. Listar todas las cuentas de correo configuradas del usuario (máximo 2)
    router.get('/accounts', requireEmailPermission('view'), async (req, res) => {
        try {
            const [accounts, globalSettings, assignedEmail] = await Promise.all([
                loadUserEmailAccounts(req.user.id),
                loadEmailGlobalSettings(),
                loadUserAssignedEmail(req.user.id, req.user.email || null)
            ]);
            const ownerMeta = {
                id: req.user.id,
                username: req.user.username,
                nombre: req.user.nombre,
                assignedEmail
            };
            return res.json({
                accounts: accounts.map((acc) => toPublicAccountDto(acc, globalSettings, ownerMeta)),
                activeAccountId: accounts[0]?.id || null,
                maxAccounts: MAX_USER_EMAIL_ACCOUNTS,
                canAddAccount: accounts.length < MAX_USER_EMAIL_ACCOUNTS,
                assigned_email: assignedEmail,
                globalSettings
            });
        } catch (error) {
            return handleRouteError(res, error, 'Error al consultar cuentas de correo');
        }
    });

    // 2. Guardar/actualizar configuración propia IMAP/SMTP, firma, preferencias, plantillas y contactos (hasta 2 cuentas)
    router.post('/config', requireEmailPermission('manage'), async (req, res) => {
        const db = resolveDb();
        const actor = req.user?.username || 'Sistema';
        const actorId = req.user?.id;
        const isAdminActor = isAdminUser(req.user);

        try {
            const body = req.body || {};
            const email = String(body.email || '').trim().toLowerCase();
            if (!svc.isValidEmailAddress(email)) {
                return res.status(400).json({ message: 'Ingresa una dirección de correo electrónico válida.' });
            }

            const existingAccounts = await loadUserEmailAccounts(actorId);
            const isCreateMode = String(body.mode || '').trim().toLowerCase() === 'create';
            const requestedAccountId = isCreateMode
                ? null
                : (String(body.accountId || body.id || '').trim() || null);

            let existing = null;
            if (requestedAccountId) {
                existing = existingAccounts.find((a) => String(a.id) === requestedAccountId) || null;
                if (!existing) {
                    return res.status(404).json({ message: 'La cuenta de correo que intentas editar no existe o no pertenece a tu usuario.' });
                }
            } else if (isCreateMode) {
                if (existingAccounts.length >= MAX_USER_EMAIL_ACCOUNTS) {
                    return res.status(400).json({
                        message: `Ya alcanzaste el límite máximo de ${MAX_USER_EMAIL_ACCOUNTS} cuentas de correo por usuario.`
                    });
                }
            } else {
                existing = existingAccounts[0] || null;
            }

            const isFirstAccount = existingAccounts.length === 0;
            const isEditingPrimary = Boolean(
                existing && (existing.is_primary === 1 || existing.is_primary === true || existingAccounts.length === 1)
            );
            const currentAssignedEmail = await loadUserAssignedEmail(actorId, req.user?.email || null);
            const anotherOwnAccountHoldsAssigned = Boolean(
                currentAssignedEmail && existingAccounts.some((a) => (
                    (!existing || String(a.id) !== String(existing.id))
                    && String(a.email || '').trim().toLowerCase() === currentAssignedEmail
                ))
            );

            // Solo restringe cambiar el correo principal asignado; permite agregar o editar libremente la 2da cuenta.
            if (
                currentAssignedEmail
                && currentAssignedEmail !== email
                && !isAdminActor
                && (isFirstAccount || (isEditingPrimary && !anotherOwnAccountHoldsAssigned))
            ) {
                return res.status(403).json({
                    message: `Tu cuenta principal tiene asignado el correo "${currentAssignedEmail}". Puedes agregar otro correo como segunda cuenta o pedir a un administrador cambiar el principal.`
                });
            }

            const duplicateOwnAccount = existingAccounts.some((a) => (
                (!existing || String(a.id) !== String(existing.id))
                && String(a.email || '').trim().toLowerCase() === email
            ));
            if (duplicateOwnAccount) {
                return res.status(409).json({ message: `El correo "${email}" ya está configurado en tu otra cuenta.` });
            }

            const [dupUsers] = await db.query(
                'SELECT id, username FROM users WHERE LOWER(email) = LOWER(?) AND id != ? LIMIT 5',
                [email, actorId]
            );
            if ((dupUsers || []).some((r) => Number(r.id) !== Number(actorId))) {
                return res.status(409).json({ message: `El correo "${email}" ya está asignado a otro usuario del sistema.` });
            }

            const [dupUsernames] = await db.query(
                'SELECT id, username FROM users WHERE LOWER(username) = LOWER(?) AND id != ? LIMIT 5',
                [email, actorId]
            );
            if ((dupUsernames || []).some((r) => Number(r.id) !== Number(actorId))) {
                return res.status(409).json({ message: `El correo "${email}" coincide con el nombre de usuario de otra cuenta del sistema.` });
            }

            const [dupAccounts] = await db.query(
                'SELECT userId, email FROM user_email_accounts WHERE LOWER(email) = LOWER(?) AND userId != ? LIMIT 5',
                [email, actorId]
            );
            if ((dupAccounts || []).some((r) => Number(r.userId) !== Number(actorId))) {
                return res.status(409).json({ message: `El correo "${email}" ya está vinculado a la bandeja de otro usuario.` });
            }

            const replyToRaw = String(body.reply_to || '').trim();
            if (replyToRaw && !svc.isValidEmailAddress(replyToRaw)) {
                return res.status(400).json({ message: 'La dirección "Responder a (Reply-To)" no es válida.' });
            }

            const isEditingMicrosoftOAuth = Boolean(existing && isMicrosoftOAuthAccount(existing));

            let imapHostVal = existing?.imap_host || 'outlook.office365.com';
            let smtpHostVal = existing?.smtp_host || 'smtp.office365.com';
            let imapPort = Number(existing?.imap_port || 993);
            let smtpPort = Number(existing?.smtp_port || 587);
            let imapSecure = existing?.imap_secure === 0 || existing?.imap_secure === false ? 0 : 1;
            let smtpSecure = existing?.smtp_secure === 0 || existing?.smtp_secure === false ? 0 : 1;
            let imapTlsReject = existing?.imap_tls_reject_unauthorized === 0 || existing?.imap_tls_reject_unauthorized === false ? 0 : 1;
            let smtpTlsReject = existing?.smtp_tls_reject_unauthorized === 0 || existing?.smtp_tls_reject_unauthorized === false ? 0 : 1;

            if (!isEditingMicrosoftOAuth) {
                const imapHostCheck = svc.validateMailHost(body.imap_host);
                if (!imapHostCheck.valid) return res.status(400).json({ message: `IMAP: ${imapHostCheck.error}` });
                const smtpHostCheck = svc.validateMailHost(body.smtp_host);
                if (!smtpHostCheck.valid) return res.status(400).json({ message: `SMTP: ${smtpHostCheck.error}` });
                imapHostVal = imapHostCheck.host;
                smtpHostVal = smtpHostCheck.host;
                imapPort = svc.validatePort(body.imap_port, 993, 'imap');
                smtpPort = svc.validatePort(body.smtp_port, 465, 'smtp');
                imapSecure = body.imap_secure === false || body.imap_secure === 0 || body.imap_secure === '0' ? 0 : 1;
                smtpSecure = body.smtp_secure === false || body.smtp_secure === 0 || body.smtp_secure === '0' ? 0 : 1;
                imapTlsReject = body.imap_tls_reject_unauthorized === false || body.imap_tls_reject_unauthorized === 0 || body.imap_tls_reject_unauthorized === '0' ? 0 : 1;
                smtpTlsReject = body.smtp_tls_reject_unauthorized === false || body.smtp_tls_reject_unauthorized === 0 || body.smtp_tls_reject_unauthorized === '0' ? 0 : 1;
            }

            const accountLabel = svc.sanitizeHeaderValue(body.account_label ?? existing?.account_label ?? '', 80);
            const displayName = svc.sanitizeHeaderValue(body.display_name || '', 150);
            const authUsername = svc.sanitizeHeaderValue(body.auth_username || '', 150);
            const replyTo = replyToRaw ? svc.sanitizeHeaderValue(replyToRaw, 150) : '';

            const defaultToCheck = svc.parseEmailList(body.default_to, { required: false, fieldLabel: 'Destinatarios por defecto' });
            if (!defaultToCheck.valid) return res.status(400).json({ message: defaultToCheck.error });
            const defaultCcCheck = svc.parseEmailList(body.default_cc, { required: false, fieldLabel: 'CC por defecto' });
            if (!defaultCcCheck.valid) return res.status(400).json({ message: defaultCcCheck.error });
            const defaultBccCheck = svc.parseEmailList(body.default_bcc, { required: false, fieldLabel: 'CCO por defecto' });
            if (!defaultBccCheck.valid) return res.status(400).json({ message: defaultBccCheck.error });

            const rawPassword = body.password !== undefined && body.password !== null ? String(body.password) : '';
            let passwordToStore = existing?.password || '';

            if (!isEditingMicrosoftOAuth) {
                if (!rawPassword && !existing?.password) {
                    return res.status(400).json({ message: 'La contraseña o contraseña de aplicación es obligatoria.' });
                }

                if (!rawPassword && existing && hasCredentialTargetChanged(existing, {
                    email, authUsername, imapHost: imapHostVal, smtpHost: smtpHostVal,
                    imapPort, smtpPort, imapSecure, smtpSecure, imapTlsReject, smtpTlsReject
                })) {
                    return res.status(400).json({
                        message: 'Por seguridad, debes volver a ingresar la contraseña al cambiar el correo, usuario, puerto, cifrado TLS o servidor IMAP/SMTP.'
                    });
                }

                passwordToStore = rawPassword ? svc.encryptPassword(rawPassword) : existing.password;
            }

            let signatureHtml = existing?.signature_html || '';
            if (body.signature_html !== undefined) {
                const rawSigHtml = String(body.signature_html || '');
                if (Buffer.byteLength(rawSigHtml, 'utf8') > MAX_SIGNATURE_HTML_BYTES) {
                    return res.status(400).json({ message: 'La firma HTML excede el tamaño máximo permitido de 100 KB.' });
                }
                signatureHtml = svc.sanitizeOutgoingEmailHtml(rawSigHtml);
            }
            const signature = body.signature !== undefined
                ? String(body.signature || '').slice(0, 2000)
                : (signatureHtml ? svc.stripHtmlToText(signatureHtml).slice(0, 2000) : (existing?.signature || ''));

            const preferencesJson = JSON.stringify(
                body.preferences !== undefined
                    ? svc.normalizeUserEmailPreferences(body.preferences)
                    : svc.normalizeUserEmailPreferences(safeJsonParse(existing?.preferences_json, {}))
            );
            const templatesJson = JSON.stringify(
                body.templates !== undefined
                    ? svc.normalizeUserEmailTemplates(body.templates)
                    : svc.normalizeUserEmailTemplates(safeJsonParse(existing?.templates_json, {}))
            );
            const contactsJson = JSON.stringify(
                body.contacts !== undefined
                    ? svc.normalizeUserEmailContacts(body.contacts)
                    : svc.normalizeUserEmailContacts(safeJsonParse(existing?.contacts_json, []))
            );

            let effectiveIsPrimary = 0;
            if (isFirstAccount) {
                effectiveIsPrimary = 1;
            } else if (existing) {
                if (existingAccounts.length === 1) {
                    effectiveIsPrimary = 1;
                } else if (body.is_primary === true || body.is_primary === 1 || body.is_primary === '1') {
                    effectiveIsPrimary = 1;
                } else {
                    effectiveIsPrimary = (existing.is_primary === 1 || existing.is_primary === true) ? 1 : 0;
                }
            } else {
                effectiveIsPrimary = (body.is_primary === true || body.is_primary === 1 || body.is_primary === '1') ? 1 : 0;
            }

            let savedAccountId = existing?.id || randomUUID();

            if (effectiveIsPrimary === 1 && existingAccounts.length > 0) {
                await db.query(
                    'UPDATE user_email_accounts SET is_primary = 0 WHERE userId = ? AND id != ?',
                    [actorId, savedAccountId]
                );
            }

            if (existing) {
                const emailToSave = isEditingMicrosoftOAuth ? existing.email : email;
                await db.query(
                    `UPDATE user_email_accounts
                     SET email = ?, account_label = ?, is_primary = ?, display_name = ?, auth_username = ?, reply_to = ?, password = ?,
                         imap_host = ?, imap_port = ?, imap_secure = ?, imap_tls_reject_unauthorized = ?,
                         smtp_host = ?, smtp_port = ?, smtp_secure = ?, smtp_tls_reject_unauthorized = ?,
                         default_to = ?, default_cc = ?, default_bcc = ?,
                         signature = ?, signature_html = ?,
                         preferences_json = ?, templates_json = ?, contacts_json = ?
                     WHERE id = ? AND userId = ?`,
                    [
                        emailToSave, accountLabel || null, effectiveIsPrimary, displayName || null, authUsername || null, replyTo || null, passwordToStore,
                        imapHostVal, imapPort, imapSecure, imapTlsReject,
                        smtpHostVal, smtpPort, smtpSecure, smtpTlsReject,
                        defaultToCheck.emails.join(', ').slice(0, 500) || null,
                        defaultCcCheck.emails.join(', ').slice(0, 500) || null,
                        defaultBccCheck.emails.join(', ').slice(0, 500) || null,
                        signature || null, signatureHtml || null,
                        preferencesJson, templatesJson, contactsJson,
                        existing.id, actorId
                    ]
                );
            } else {
                await db.query(
                    `INSERT INTO user_email_accounts
                     (id, userId, email, account_label, is_primary, display_name, auth_username, reply_to, password,
                      imap_host, imap_port, imap_secure, imap_tls_reject_unauthorized,
                      smtp_host, smtp_port, smtp_secure, smtp_tls_reject_unauthorized,
                      default_to, default_cc, default_bcc,
                      signature, signature_html,
                      preferences_json, templates_json, contacts_json)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                    [
                        savedAccountId, actorId, email, accountLabel || null, effectiveIsPrimary, displayName || null, authUsername || null, replyTo || null, passwordToStore,
                        imapHostVal, imapPort, imapSecure, imapTlsReject,
                        smtpHostVal, smtpPort, smtpSecure, smtpTlsReject,
                        defaultToCheck.emails.join(', ').slice(0, 500) || null,
                        defaultCcCheck.emails.join(', ').slice(0, 500) || null,
                        defaultBccCheck.emails.join(', ').slice(0, 500) || null,
                        signature || null, signatureHtml || null,
                        preferencesJson, templatesJson, contactsJson
                    ]
                );
            }

            if (effectiveIsPrimary === 1 && (isAdminActor || !currentAssignedEmail || currentAssignedEmail === email)) {
                try {
                    await db.query('UPDATE users SET email = ? WHERE id = ?', [email, actorId]);
                    invalidateUserAuthCache(actorId);
                } catch {
                    // Ignorar si mock de prueba no soporta UPDATE users
                }
            }

            svc.clearAttachmentCache?.(actorId);
            emitUserEmailUpdate(req, actorId, { type: 'config_saved', accountId: savedAccountId, email });

            const [allSaved, globalSettings, updatedAssignedEmail, msOAuth] = await Promise.all([
                loadUserEmailAccounts(actorId),
                loadEmailGlobalSettings(),
                loadUserAssignedEmail(actorId, currentAssignedEmail || email),
                loadMicrosoftOAuthConfig(req)
            ]);
            const savedRow = allSaved.find((a) => String(a.id) === String(savedAccountId)) || allSaved[0] || null;
            const configDto = buildConfigResponse(allSaved, savedRow, globalSettings, {
                id: actorId, username: actor, nombre: req.user.nombre, assignedEmail: updatedAssignedEmail || email
            }, msOAuth);
            return res.json({
                success: true,
                config: configDto,
                accounts: configDto.accounts,
                maxAccounts: MAX_USER_EMAIL_ACCOUNTS,
                canAddAccount: configDto.canAddAccount
            });
        } catch (error) {
            return handleRouteError(res, error, 'Error al guardar configuración de correo');
        }
    });

    // 2b. Establecer una de las cuentas del usuario como principal
    router.put('/accounts/:accountId/primary', requireEmailPermission('manage'), async (req, res) => {
        const db = resolveDb();
        try {
            const targetId = String(req.params.accountId || '').trim();
            const existingAccounts = await loadUserEmailAccounts(req.user.id);
            const target = existingAccounts.find((a) => String(a.id) === targetId);
            if (!target) {
                return res.status(404).json({ message: 'La cuenta de correo no existe o no pertenece a tu usuario.' });
            }
            await db.query('UPDATE user_email_accounts SET is_primary = 0 WHERE userId = ?', [req.user.id]);
            await db.query('UPDATE user_email_accounts SET is_primary = 1 WHERE id = ? AND userId = ?', [target.id, req.user.id]);
            emitUserEmailUpdate(req, req.user.id, { type: 'primary_changed', accountId: target.id, email: target.email });

            const [updatedAccounts, globalSettings, assignedEmail, msOAuth] = await Promise.all([
                loadUserEmailAccounts(req.user.id),
                loadEmailGlobalSettings(),
                loadUserAssignedEmail(req.user.id, req.user.email || null),
                loadMicrosoftOAuthConfig(req)
            ]);
            const primaryRow = updatedAccounts.find((a) => String(a.id) === String(target.id)) || updatedAccounts[0] || null;
            const configDto = buildConfigResponse(updatedAccounts, primaryRow, globalSettings, {
                id: req.user.id, username: req.user.username, nombre: req.user.nombre, assignedEmail
            }, msOAuth);
            return res.json({
                success: true,
                activeAccountId: primaryRow?.id || null,
                config: configDto,
                accounts: configDto.accounts
            });
        } catch (error) {
            return handleRouteError(res, error, 'Error al establecer cuenta principal');
        }
    });

    // 2c. Administrar lista de remitentes y dominios seguros / políticas de bloqueo de imágenes y adjuntos
    router.put('/trusted-senders', requireEmailPermission('edit'), async (req, res) => {
        const db = resolveDb();
        try {
            const body = req.body || {};
            const account = await loadUserEmailAccount(req.user.id, body.accountId || req.query.accountId);
            if (!account) {
                return res.status(400).json({ message: 'Configura tu cuenta de correo primero.' });
            }

            const currentPrefs = svc.normalizeUserEmailPreferences(safeJsonParse(account.preferences_json, {}));
            const action = String(body.action || 'set').trim().toLowerCase();
            let nextPrefs = {
                ...currentPrefs,
                trustedSenders: [...(currentPrefs.trustedSenders || [])],
                trustedDomains: [...(currentPrefs.trustedDomains || [])]
            };

            if (action === 'add_sender') {
                const rawEmail = String(body.email || '').trim().toLowerCase().replace(/^<|>$/g, '');
                if (!svc.isValidEmailAddress(rawEmail)) {
                    return res.status(400).json({ message: 'Ingresa una dirección de correo válida para agregar como remitente seguro.' });
                }
                if (!nextPrefs.trustedSenders.includes(rawEmail)) {
                    nextPrefs.trustedSenders.push(rawEmail);
                }
            } else if (action === 'remove_sender') {
                const rawEmail = String(body.email || '').trim().toLowerCase().replace(/^<|>$/g, '');
                nextPrefs.trustedSenders = nextPrefs.trustedSenders.filter((e) => e !== rawEmail);
            } else if (action === 'add_domain') {
                const rawDomain = String(body.domain || '').trim().toLowerCase().replace(/^@+/, '');
                if (svc.isPublicEmailDomain(rawDomain)) {
                    return res.status(400).json({
                        message: `Por seguridad no se permite confiar en todo el dominio público "@${rawDomain}". Agrega el correo específico del remitente.`
                    });
                }
                const normalized = svc.normalizeDomainList([rawDomain]);
                if (normalized.length === 0) {
                    return res.status(400).json({ message: 'Ingresa un dominio válido (ej. pumaenergy.com).' });
                }
                if (!nextPrefs.trustedDomains.includes(normalized[0])) {
                    nextPrefs.trustedDomains.push(normalized[0]);
                }
            } else if (action === 'remove_domain') {
                const rawDomain = String(body.domain || '').trim().toLowerCase().replace(/^@+/, '');
                nextPrefs.trustedDomains = nextPrefs.trustedDomains.filter((d) => d !== rawDomain);
            } else if (action === 'set') {
                if (body.blockUntrustedImages !== undefined) nextPrefs.blockUntrustedImages = Boolean(body.blockUntrustedImages);
                if (body.blockUntrustedAttachments !== undefined) nextPrefs.blockUntrustedAttachments = Boolean(body.blockUntrustedAttachments);
                if (body.trustInternalDomains !== undefined) nextPrefs.trustInternalDomains = Boolean(body.trustInternalDomains);
                if (body.trustSavedContacts !== undefined) nextPrefs.trustSavedContacts = Boolean(body.trustSavedContacts);
                if (body.trustedSenders !== undefined) nextPrefs.trustedSenders = body.trustedSenders;
                if (body.trustedDomains !== undefined) nextPrefs.trustedDomains = body.trustedDomains;
            } else {
                return res.status(400).json({ message: 'Acción de remitentes seguros no reconocida.' });
            }

            const finalPrefs = svc.normalizeUserEmailPreferences(nextPrefs);
            await db.query(
                'UPDATE user_email_accounts SET preferences_json = ? WHERE id = ? AND userId = ?',
                [JSON.stringify(finalPrefs), account.id, req.user.id]
            );
            emitUserEmailUpdate(req, req.user.id, { type: 'preferences_updated', accountId: account.id });

            return res.json({
                success: true,
                accountId: account.id,
                preferences: finalPrefs
            });
        } catch (error) {
            return handleRouteError(res, error, 'Error al actualizar remitentes seguros');
        }
    });

    const handleDeleteAccount = async (req, res) => {
        const db = resolveDb();
        try {
            const requestedId = String(req.params?.accountId || req.query?.accountId || req.body?.accountId || '').trim();
            const existingAccounts = await loadUserEmailAccounts(req.user.id);
            let target = null;
            if (requestedId) {
                target = existingAccounts.find((a) => String(a.id) === requestedId) || null;
                if (!target) {
                    return res.status(404).json({ message: 'La cuenta de correo no existe o no pertenece a tu usuario.' });
                }
                await db.query('DELETE FROM user_email_accounts WHERE id = ? AND userId = ?', [target.id, req.user.id]);
            } else if (existingAccounts.length > 0) {
                target = existingAccounts[0];
                await db.query('DELETE FROM user_email_accounts WHERE id = ? AND userId = ?', [target.id, req.user.id]);
            } else {
                await db.query('DELETE FROM user_email_accounts WHERE userId = ?', [req.user.id]);
            }

            // Si quedó otra cuenta y ninguna es principal, promoverla automáticamente
            const remaining = await loadUserEmailAccounts(req.user.id);
            if (remaining.length > 0 && !remaining.some((a) => a.is_primary === 1 || a.is_primary === true)) {
                await db.query('UPDATE user_email_accounts SET is_primary = 1 WHERE id = ? AND userId = ?', [remaining[0].id, req.user.id]);
            }

            svc.clearAttachmentCache?.(req.user.id);
            emitUserEmailUpdate(req, req.user.id, { type: 'config_deleted', accountId: target?.id || null });
            const [finalAccounts, globalSettings, assignedEmail, msOAuth] = await Promise.all([
                loadUserEmailAccounts(req.user.id),
                loadEmailGlobalSettings(),
                loadUserAssignedEmail(req.user.id, req.user.email || null),
                loadMicrosoftOAuthConfig(req)
            ]);
            const configDto = buildConfigResponse(finalAccounts, finalAccounts[0] || null, globalSettings, {
                id: req.user.id, username: req.user.username, nombre: req.user.nombre, assignedEmail
            }, msOAuth);
            return res.json({
                success: true,
                deletedAccountId: target?.id || null,
                remainingCount: finalAccounts.length,
                assigned_email: assignedEmail || '',
                config: configDto
            });
        } catch (error) {
            return handleRouteError(res, error, 'Error al desconectar cuenta de correo');
        }
    };

    // 3. Desconectar / eliminar cuenta propia (NO toca email_configs global)
    router.delete('/config', requireEmailPermission('manage'), handleDeleteAccount);
    router.delete('/accounts/:accountId', requireEmailPermission('manage'), handleDeleteAccount);

    const buildTestAccountFromBody = async (req) => {
        const body = req.body || {};
        const isCreateMode = String(body.mode || '').trim().toLowerCase() === 'create';
        const requestedAccountId = isCreateMode
            ? null
            : (String(body.accountId || body.id || '').trim() || null);
        const existing = isCreateMode
            ? null
            : await resolveUserEmailAccount(req.user.id, requestedAccountId);
        const email = String(body.email || existing?.email || '').trim().toLowerCase();
        if (!svc.isValidEmailAddress(email)) {
            const err = new Error('Ingresa una dirección de correo electrónico válida para probar.');
            err.statusCode = 400;
            throw err;
        }
        const imapHostCheck = svc.validateMailHost(body.imap_host || existing?.imap_host);
        if (!imapHostCheck.valid) { const err = new Error(`IMAP: ${imapHostCheck.error}`); err.statusCode = 400; throw err; }
        const smtpHostCheck = svc.validateMailHost(body.smtp_host || existing?.smtp_host);
        if (!smtpHostCheck.valid) { const err = new Error(`SMTP: ${smtpHostCheck.error}`); err.statusCode = 400; throw err; }

        const imapPort = svc.validatePort(body.imap_port ?? existing?.imap_port, 993, 'imap');
        const smtpPort = svc.validatePort(body.smtp_port ?? existing?.smtp_port, 465, 'smtp');
        const imapSecure = body.imap_secure !== undefined ? (body.imap_secure !== false && body.imap_secure !== 0) : (existing?.imap_secure !== 0);
        const smtpSecure = body.smtp_secure !== undefined ? (body.smtp_secure !== false && body.smtp_secure !== 0) : (existing?.smtp_secure !== 0);
        const imapTlsReject = body.imap_tls_reject_unauthorized !== undefined ? (body.imap_tls_reject_unauthorized !== false && body.imap_tls_reject_unauthorized !== 0) : (existing?.imap_tls_reject_unauthorized !== 0);
        const smtpTlsReject = body.smtp_tls_reject_unauthorized !== undefined ? (body.smtp_tls_reject_unauthorized !== false && body.smtp_tls_reject_unauthorized !== 0) : (existing?.smtp_tls_reject_unauthorized !== 0);
        const authUsername = svc.sanitizeHeaderValue(body.auth_username ?? existing?.auth_username ?? '', 150);
        const rawPassword = body.password !== undefined && body.password !== null ? String(body.password) : '';

        if (!rawPassword && !existing?.password) {
            const err = new Error('Ingresa la contraseña para probar la conexión.');
            err.statusCode = 400;
            throw err;
        }
        if (!rawPassword && existing && hasCredentialTargetChanged(existing, {
            email, authUsername, imapHost: imapHostCheck.host, smtpHost: smtpHostCheck.host,
            imapPort, smtpPort, imapSecure, smtpSecure, imapTlsReject, smtpTlsReject
        })) {
            const err = new Error('Por seguridad, reingresa la contraseña al probar con un servidor, puerto, TLS o correo diferente.');
            err.statusCode = 400;
            throw err;
        }

        return {
            email,
            display_name: svc.sanitizeHeaderValue(body.display_name ?? existing?.display_name ?? '', 150),
            auth_username: authUsername,
            imap_host: imapHostCheck.host,
            imap_port: imapPort,
            imap_secure: imapSecure,
            imap_tls_reject_unauthorized: imapTlsReject,
            smtp_host: smtpHostCheck.host,
            smtp_port: smtpPort,
            smtp_secure: smtpSecure,
            smtp_tls_reject_unauthorized: smtpTlsReject,
            password: existing?.password || '',
            ...(rawPassword ? { plainPassword: rawPassword } : {})
        };
    };

    // 4. Probar conexión IMAP/SMTP o Microsoft Graph OAuth2
    router.post('/test', emailTestLimiter, requireEmailPermission('manage'), async (req, res) => {
        try {
            const body = req.body || {};
            const isCreateMode = String(body.mode || '').trim().toLowerCase() === 'create';
            const reqAccId = isCreateMode ? null : (String(body.accountId || body.id || '').trim() || null);
            const existing = isCreateMode ? null : await resolveUserEmailAccount(req.user.id, reqAccId);
            if (existing && isMicrosoftOAuthAccount(existing)) {
                const msCtx = await buildMicrosoftCtx(req);
                const result = await msSvc.testEmailConnections(existing, msCtx);
                return res.json(result);
            }
            const testConfig = await buildTestAccountFromBody(req);
            const result = await svc.testEmailConnections(testConfig);
            return res.json(result);
        } catch (error) {
            return handleRouteError(res, error, 'Error al probar conexión de correo');
        }
    });

    // 5. Enviar correo de prueba
    router.post('/test-send', emailTestLimiter, requireEmailPermission('manage'), async (req, res) => {
        try {
            const body = req.body || {};
            const isCreateMode = String(body.mode || '').trim().toLowerCase() === 'create';
            const reqAccId = isCreateMode ? null : (String(body.accountId || body.id || '').trim() || null);
            const existing = isCreateMode ? null : await resolveUserEmailAccount(req.user.id, reqAccId);
            const globalSettings = await loadEmailGlobalSettings();

            if (existing && isMicrosoftOAuthAccount(existing)) {
                const targetTo = String(body.to || existing.email).trim();
                const msCtx = await buildMicrosoftCtx(req);
                const result = await msSvc.sendEmail(existing, {
                    to: targetTo,
                    subject: 'Prueba de conexión Outlook - SIPE Admin Correo',
                    html: `<div style="font-family: Arial, sans-serif; color: #1e293b;"><h3 style="margin:0 0 8px 0; color:#0f766e;">Conexión Microsoft / Outlook exitosa</h3><p>Este correo confirma que tu buzón <strong>${existing.email}</strong> está conectado correctamente en <strong>SIPE Admin</strong> mediante OAuth2.</p><p style="font-size:12px; color:#64748b;">Fecha: ${new Date().toLocaleString('es-SV')}</p></div>`,
                    saveToSent: false
                }, { policy: globalSettings }, msCtx);
                return res.json({ success: true, messageId: result.messageId, to: result.to });
            }

            const testConfig = await buildTestAccountFromBody(req);
            const targetTo = String(body.to || testConfig.email).trim();
            const result = await svc.sendEmail(testConfig, {
                to: targetTo,
                subject: 'Prueba de conexión - SIPE Admin Correo',
                html: `<div style="font-family: Arial, sans-serif; color: #1e293b;"><h3 style="margin:0 0 8px 0; color:#0f766e;">Conexión SMTP exitosa</h3><p>Este correo confirma que tu buzón <strong>${testConfig.email}</strong> está configurado correctamente en <strong>SIPE Admin</strong>.</p><p style="font-size:12px; color:#64748b;">Fecha: ${new Date().toLocaleString('es-SV')}</p></div>`,
                saveToSent: false
            }, { policy: globalSettings, skipSentAppend: true });
            return res.json({ success: true, messageId: result.messageId, to: result.to });
        } catch (error) {
            return handleRouteError(res, error, 'Error al enviar correo de prueba');
        }
    });

    // 6. Políticas globales (lectura autenticada, escritura solo admin / manage_email_global)
    router.get('/global-settings', requireEmailPermission('view'), async (_req, res) => {
        try {
            const settings = await loadEmailGlobalSettings();
            return res.json(settings);
        } catch (error) {
            return handleRouteError(res, error, 'Error al obtener políticas globales de correo');
        }
    });

    router.put('/global-settings', requireEmailPermission('global'), async (req, res) => {
        const db = resolveDb();
        try {
            const normalized = svc.normalizeEmailGlobalSettings(req.body || {});
            const imapCheck = svc.validateMailHost(normalized.defaultImapHost);
            if (!imapCheck.valid) return res.status(400).json({ message: `IMAP por defecto: ${imapCheck.error}` });
            const smtpCheck = svc.validateMailHost(normalized.defaultSmtpHost);
            if (!smtpCheck.valid) return res.status(400).json({ message: `SMTP por defecto: ${smtpCheck.error}` });
            normalized.defaultImapPort = svc.validatePort(normalized.defaultImapPort, 993, 'imap');
            normalized.defaultSmtpPort = svc.validatePort(normalized.defaultSmtpPort, 465, 'smtp');

            await db.query(
                `INSERT INTO system_config (config_key, config_value, updated_by)
                 VALUES ('email_global_settings', ?, ?)
                 ON DUPLICATE KEY UPDATE config_value = VALUES(config_value), updated_by = VALUES(updated_by)`,
                [JSON.stringify(normalized), req.user?.username || 'admin']
            );
            return res.json({ success: true, settings: normalized });
        } catch (error) {
            return handleRouteError(res, error, 'Error al guardar políticas globales de correo');
        }
    });

    // 7. Listar carpetas IMAP o Microsoft Graph
    router.get('/mailboxes', requireEmailPermission('view'), async (req, res) => {
        try {
            const account = await loadUserEmailAccount(req.user.id, req.query.accountId);
            if (!account) return res.status(400).json({ message: 'Configura tu cuenta de correo primero.' });
            const mailboxes = isMicrosoftOAuthAccount(account)
                ? await msSvc.fetchMailboxes(account, await buildMicrosoftCtx(req))
                : await svc.fetchMailboxes(withUserPrefs(account));
            return res.json({ accountId: account.id, email: account.email, mailboxes });
        } catch (error) {
            return handleRouteError(res, error, 'Error al listar carpetas del buzón');
        }
    });

    // 8. Listar mensajes paginados de una carpeta (enriquecidos con identificadores/flags de flujo)
    router.get('/messages', requireEmailPermission('view'), async (req, res) => {
        try {
            const account = await loadUserEmailAccount(req.user.id, req.query.accountId);
            if (!account) return res.status(400).json({ message: 'Configura tu cuenta de correo primero.' });
            const folder = String(req.query.folder || 'INBOX');
            const listOpts = {
                limit: req.query.limit,
                offset: req.query.offset,
                search: req.query.search,
                unreadOnly: req.query.unreadOnly === 'true' || req.query.unreadOnly === '1',
                flaggedOnly: req.query.flaggedOnly === 'true' || req.query.flaggedOnly === '1'
            };
            const page = isMicrosoftOAuthAccount(account)
                ? await msSvc.fetchFolderMessagesPage(account, folder, listOpts, await buildMicrosoftCtx(req))
                : await svc.fetchFolderMessagesPage(withUserPrefs(account), folder, listOpts);
            const rawMessages = Array.isArray(page?.messages) ? page.messages : [];
            const tagsMap = await loadWorkflowTagsForUids(resolveDb(), {
                userId: req.user.id,
                accountId: account.id,
                folder,
                uids: rawMessages.map((m) => m?.uid)
            });
            const enrichedMessages = rawMessages.map((m) => ({
                ...m,
                workflowTag: tagsMap.get(String(m?.uid ?? '')) || null
            }));
            return res.json({ ...page, messages: enrichedMessages, accountId: account.id, email: account.email });
        } catch (error) {
            return handleRouteError(res, error, 'Error al consultar correos');
        }
    });

    // 8b. Listar identificadores/flags de flujo del buzón y conteos por categoría
    router.get('/tags', requireEmailPermission('view'), async (req, res) => {
        const db = resolveDb();
        try {
            const account = await loadUserEmailAccount(req.user.id, req.query.accountId);
            if (!account) return res.status(400).json({ message: 'Configura tu cuenta de correo primero.' });
            const folder = String(req.query.folder || 'INBOX').trim().slice(0, 80) || 'INBOX';
            await ensureEmailTagsTable(db);

            const [rows] = await db.query(
                `SELECT message_uid, message_id, tag_key, note, subject_preview, from_preview, updated_at
                 FROM email_message_tags
                 WHERE userId = ? AND account_id = ? AND folder = ?
                 ORDER BY updated_at DESC
                 LIMIT 300`,
                [req.user.id, String(account.id), folder]
            );

            const counts = {};
            for (const t of EMAIL_WORKFLOW_TAGS) counts[t.key] = 0;
            const items = [];
            for (const r of (rows || [])) {
                const key = String(r.tag_key || '');
                if (!VALID_EMAIL_TAG_KEYS.has(key)) continue;
                counts[key] = (counts[key] || 0) + 1;
                items.push({
                    uid: String(r.message_uid),
                    message_id: r.message_id || null,
                    tag_key: key,
                    note: r.note ? String(r.note) : '',
                    subject_preview: r.subject_preview ? String(r.subject_preview) : '',
                    from_preview: r.from_preview ? String(r.from_preview) : '',
                    updated_at: r.updated_at || null
                });
            }

            return res.json({
                accountId: account.id,
                folder,
                catalog: EMAIL_WORKFLOW_TAGS,
                counts,
                totalTagged: items.length,
                items
            });
        } catch (error) {
            return handleRouteError(res, error, 'Error al consultar identificadores de correo');
        }
    });

    // 8c. Asignar o quitar identificador/flag en bloque a múltiples correos seleccionados
    router.post('/messages/bulk-tag', requireEmailPermission('edit'), async (req, res) => {
        const db = resolveDb();
        try {
            const account = await loadUserEmailAccount(req.user.id, req.body?.accountId || req.query.accountId);
            if (!account) return res.status(400).json({ message: 'Configura tu cuenta de correo primero.' });
            const folder = String(req.body?.folder || 'INBOX').trim().slice(0, 80) || 'INBOX';
            const rawUids = Array.isArray(req.body?.uids) ? req.body.uids : [];
            const uids = [...new Set(rawUids.map((u) => String(u ?? '').trim()).filter((u) => u && u.length <= 180))].slice(0, 100);
            if (uids.length === 0) {
                return res.status(400).json({ message: 'Selecciona al menos un correo para actualizar su identificador.' });
            }

            const rawTag = String(req.body?.tag_key ?? '').trim().toLowerCase();
            const isClear = !rawTag || rawTag === 'none' || rawTag === 'clear';
            if (!isClear && !VALID_EMAIL_TAG_KEYS.has(rawTag)) {
                return res.status(400).json({ message: 'Identificador de correo no válido.' });
            }

            await ensureEmailTagsTable(db);
            if (isClear) {
                const placeholders = uids.map(() => '?').join(',');
                await db.query(
                    `DELETE FROM email_message_tags
                     WHERE userId = ? AND account_id = ? AND folder = ? AND message_uid IN (${placeholders})`,
                    [req.user.id, String(account.id), folder, ...uids]
                );
                emitUserEmailUpdate(req, req.user.id, { type: 'tags_updated', accountId: account.id, folder });
                return res.json({ success: true, updatedCount: uids.length, tag_key: null, folder });
            }

            const safeNote = String(req.body?.note || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 160) || null;
            const previews = (req.body?.previews && typeof req.body.previews === 'object') ? req.body.previews : {};
            for (const uid of uids) {
                const p = previews[uid] || {};
                const subj = String(p.subject || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 200) || null;
                const from = String(p.from || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 150) || null;
                const msgId = p.messageId ? String(p.messageId).trim().slice(0, 255) : null;
                await db.query(
                    `INSERT INTO email_message_tags (userId, account_id, folder, message_uid, message_id, tag_key, note, subject_preview, from_preview)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                     ON DUPLICATE KEY UPDATE
                        tag_key = VALUES(tag_key),
                        note = COALESCE(VALUES(note), note),
                        message_id = COALESCE(VALUES(message_id), message_id),
                        subject_preview = COALESCE(VALUES(subject_preview), subject_preview),
                        from_preview = COALESCE(VALUES(from_preview), from_preview),
                        updated_at = CURRENT_TIMESTAMP`,
                    [req.user.id, String(account.id), folder, uid, msgId, rawTag, safeNote, subj, from]
                );
            }

            emitUserEmailUpdate(req, req.user.id, { type: 'tags_updated', accountId: account.id, folder });
            return res.json({ success: true, updatedCount: uids.length, tag_key: rawTag, note: safeNote || '', folder });
        } catch (error) {
            return handleRouteError(res, error, 'Error al actualizar identificadores en bloque');
        }
    });

    // 9. Acciones masivas
    router.post('/messages/bulk', async (req, res) => {
        if (!req.user) return res.status(401).json({ message: 'Usuario no autenticado' });
        const action = String(req.body?.action || '').trim().toLowerCase();
        const requiredPerm = action === 'delete' ? 'delete' : 'edit';
        if (!hasEmailAccess(req.user, requiredPerm)) {
            return res.status(403).json({ message: 'No tienes permiso para realizar esta acción masiva.' });
        }
        try {
            const account = await loadUserEmailAccount(req.user.id, req.body?.accountId || req.query.accountId);
            if (!account) return res.status(400).json({ message: 'Configura tu cuenta de correo primero.' });
            const folder = String(req.body?.folder || 'INBOX');
            const uids = req.body?.uids || [];
            const result = isMicrosoftOAuthAccount(account)
                ? await msSvc.bulkUpdateMessages(account, folder, uids, action, await buildMicrosoftCtx(req))
                : await svc.bulkUpdateMessages(withUserPrefs(account), folder, uids, action);
            if (action === 'delete' && Array.isArray(uids) && uids.length > 0) {
                try {
                    const db = resolveDb();
                    const cleanDel = uids.map((u) => String(u ?? '').trim()).filter(Boolean).slice(0, 100);
                    if (db && cleanDel.length > 0) {
                        await db.query(
                            `DELETE FROM email_message_tags WHERE userId = ? AND account_id = ? AND folder = ? AND message_uid IN (${cleanDel.map(() => '?').join(',')})`,
                            [req.user.id, String(account.id), String(folder).slice(0, 80), ...cleanDel]
                        );
                    }
                } catch {
                    // Best-effort
                }
            }
            emitUserEmailUpdate(req, req.user.id, { type: 'bulk_updated', accountId: account.id, action });
            return res.json(result);
        } catch (error) {
            return handleRouteError(res, error, 'Error al ejecutar acción masiva de correos');
        }
    });

    // 10. Leer detalle de un correo (con identificador/flag de flujo y protección de remitentes seguros)
    router.get('/messages/:uid', requireEmailPermission('view'), async (req, res) => {
        try {
            const account = await loadUserEmailAccount(req.user.id, req.query.accountId);
            if (!account) return res.status(400).json({ message: 'Configura tu cuenta de correo primero.' });
            const folder = String(req.query.folder || 'INBOX');
            const prefs = svc.normalizeUserEmailPreferences(safeJsonParse(account.preferences_json, {}));
            const contacts = safeJsonParse(account.contacts_json, []);
            const isOutgoingFolder = /(?:^|[/\\.])(sent|enviad|draft|borrador|outbox|salida)/i.test(folder)
                || Boolean(prefs.sentFolder && folder.toLowerCase() === prefs.sentFolder.toLowerCase());
            const allowUntrusted = req.query.allowUntrusted === 'true' || req.query.allowUntrusted === '1';

            const detailOpts = {
                markSeen: req.query.markSeen !== 'false',
                shouldIncludeAttachmentBytes: (fromAddress) => {
                    if (allowUntrusted) return true;
                    const trust = svc.evaluateSenderTrust({
                        senderEmail: fromAddress,
                        accountEmail: account.email,
                        preferences: prefs,
                        contacts,
                        isOutgoing: isOutgoingFolder
                    });
                    if (trust.trusted) return true;
                    return prefs.blockUntrustedAttachments === false && prefs.blockUntrustedImages === false;
                }
            };
            const detail = isMicrosoftOAuthAccount(account)
                ? await msSvc.getMessageDetails(account, folder, req.params.uid, detailOpts, await buildMicrosoftCtx(req))
                : await svc.getMessageDetails(withUserPrefs(account), folder, req.params.uid, detailOpts);
            if (!detail) return res.status(404).json({ message: 'Correo no encontrado.' });

            const senderTrust = svc.evaluateSenderTrust({
                senderEmail: detail.from?.[0]?.address || '',
                accountEmail: account.email,
                preferences: prefs,
                contacts,
                isOutgoing: isOutgoingFolder
            });

            let safeAttachments = Array.isArray(detail.attachments) ? detail.attachments : [];
            if (!senderTrust.trusted && !allowUntrusted && safeAttachments.length > 0) {
                safeAttachments = safeAttachments.map((att) => {
                    const isInlineImg = Boolean(att?.contentId && /^image\//i.test(String(att?.contentType || '')));
                    const shouldStrip = isInlineImg
                        ? prefs.blockUntrustedImages !== false
                        : prefs.blockUntrustedAttachments !== false;
                    if (!shouldStrip) return att;
                    return {
                        ...att,
                        hasInlineContent: false,
                        contentBase64: null,
                        blockedByPolicy: true
                    };
                });
            }

            const tagsMap = await loadWorkflowTagsForUids(resolveDb(), {
                userId: req.user.id,
                accountId: account.id,
                folder,
                uids: [detail.uid || req.params.uid]
            });
            const workflowTag = tagsMap.get(String(detail.uid || req.params.uid)) || null;
            return res.json({
                ...detail,
                attachments: safeAttachments,
                senderTrust,
                workflowTag,
                accountId: account.id,
                accountEmail: account.email
            });
        } catch (error) {
            return handleRouteError(res, error, 'Error al abrir correo');
        }
    });

    // 10b. Asignar, actualizar o quitar identificador/flag de flujo en un correo individual
    router.put('/messages/:uid/tag', requireEmailPermission('edit'), async (req, res) => {
        const db = resolveDb();
        try {
            const account = await loadUserEmailAccount(req.user.id, req.body?.accountId || req.query.accountId);
            if (!account) return res.status(400).json({ message: 'Configura tu cuenta de correo primero.' });
            const uid = String(req.params.uid || '').trim();
            if (!uid || uid.length > 180) {
                return res.status(400).json({ message: 'Identificador de mensaje inválido.' });
            }
            const folder = String(req.body?.folder || req.query.folder || 'INBOX').trim().slice(0, 80) || 'INBOX';
            const rawTag = String(req.body?.tag_key ?? '').trim().toLowerCase();
            const isClear = !rawTag || rawTag === 'none' || rawTag === 'clear';

            await ensureEmailTagsTable(db);
            if (isClear) {
                await db.query(
                    'DELETE FROM email_message_tags WHERE userId = ? AND account_id = ? AND folder = ? AND message_uid = ?',
                    [req.user.id, String(account.id), folder, uid]
                );
                emitUserEmailUpdate(req, req.user.id, { type: 'tags_updated', accountId: account.id, folder, uid });
                return res.json({ success: true, uid, folder, workflowTag: null });
            }

            if (!VALID_EMAIL_TAG_KEYS.has(rawTag)) {
                return res.status(400).json({ message: 'Identificador de correo no válido.' });
            }

            const safeNote = String(req.body?.note ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 160);
            const safeSubject = String(req.body?.subject_preview || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 200) || null;
            const safeFrom = String(req.body?.from_preview || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 150) || null;
            const safeMsgId = req.body?.message_id ? String(req.body.message_id).trim().slice(0, 255) : null;

            await db.query(
                `INSERT INTO email_message_tags (userId, account_id, folder, message_uid, message_id, tag_key, note, subject_preview, from_preview)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE
                    tag_key = VALUES(tag_key),
                    note = VALUES(note),
                    message_id = COALESCE(VALUES(message_id), message_id),
                    subject_preview = COALESCE(VALUES(subject_preview), subject_preview),
                    from_preview = COALESCE(VALUES(from_preview), from_preview),
                    updated_at = CURRENT_TIMESTAMP`,
                [req.user.id, String(account.id), folder, uid, safeMsgId, rawTag, safeNote || null, safeSubject, safeFrom]
            );

            const workflowTag = { tag_key: rawTag, note: safeNote, updated_at: new Date().toISOString() };
            emitUserEmailUpdate(req, req.user.id, { type: 'tags_updated', accountId: account.id, folder, uid, workflowTag });
            return res.json({ success: true, uid, folder, workflowTag });
        } catch (error) {
            return handleRouteError(res, error, 'Error al guardar identificador del correo');
        }
    });

    // 11. Descargar adjunto (con soporte de fragmentos offset/length)
    router.get('/messages/:uid/attachments/:index', requireEmailPermission('view'), async (req, res) => {
        try {
            const account = await loadUserEmailAccount(req.user.id, req.query.accountId);
            if (!account) return res.status(400).json({ message: 'Configura tu cuenta de correo primero.' });
            const folder = String(req.query.folder || 'INBOX');
            const att = isMicrosoftOAuthAccount(account)
                ? await msSvc.getMessageAttachment(account, folder, req.params.uid, req.params.index, await buildMicrosoftCtx(req))
                : await svc.getMessageAttachment(withUserPrefs(account), folder, req.params.uid, req.params.index);
            if (!att) return res.status(404).json({ message: 'Adjunto no encontrado.' });

            const total = att.content.length;
            const rawOffset = Number.parseInt(String(req.query.offset ?? '0'), 10);
            const offset = Number.isInteger(rawOffset) && rawOffset >= 0 ? Math.min(rawOffset, total) : 0;
            const rawLength = req.query.length !== undefined ? Number.parseInt(String(req.query.length), 10) : total;
            const length = Number.isInteger(rawLength) && rawLength > 0 ? Math.min(rawLength, total - offset) : (total - offset);
            const slice = att.content.subarray(offset, offset + length);

            const asciiName = String(att.filename || 'adjunto')
                .replace(/[^\x20-\x7E]/g, '_')
                .replace(/["\\;]/g, '_');
            res.setHeader('Content-Type', att.contentType || 'application/octet-stream');
            res.setHeader('Content-Disposition', `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(att.filename)}`);
            res.setHeader('X-Attachment-Total-Bytes', String(total));
            res.setHeader('X-Attachment-Filename', encodeURIComponent(att.filename));
            res.setHeader('X-Attachment-Content-Type', att.contentType || 'application/octet-stream');
            res.setHeader('Cache-Control', 'private, no-store');
            return res.status(200).send(slice);
        } catch (error) {
            return handleRouteError(res, error, 'Error al descargar adjunto');
        }
    });

    // 12. Actualizar banderas (leído/destacado)
    router.put('/messages/:uid/flags', requireEmailPermission('edit'), async (req, res) => {
        try {
            const account = await loadUserEmailAccount(req.user.id, req.body?.accountId || req.query.accountId);
            if (!account) return res.status(400).json({ message: 'Configura tu cuenta de correo primero.' });
            const folder = String(req.body?.folder || req.query.folder || 'INBOX');
            const flag = String(req.body?.flag || '\\Seen');
            const add = req.body?.add !== false;
            const result = isMicrosoftOAuthAccount(account)
                ? await msSvc.toggleMessageFlag(account, folder, req.params.uid, flag, add, await buildMicrosoftCtx(req))
                : await svc.toggleMessageFlag(withUserPrefs(account), folder, req.params.uid, flag, add);
            return res.json(result);
        } catch (error) {
            return handleRouteError(res, error, 'Error al actualizar estado del correo');
        }
    });

    // 13. Eliminar correo
    router.delete('/messages/:uid', requireEmailPermission('delete'), async (req, res) => {
        try {
            const account = await loadUserEmailAccount(req.user.id, req.query.accountId);
            if (!account) return res.status(400).json({ message: 'Configura tu cuenta de correo primero.' });
            const folder = String(req.query.folder || 'INBOX');
            const result = isMicrosoftOAuthAccount(account)
                ? await msSvc.deleteMessage(account, folder, req.params.uid, await buildMicrosoftCtx(req))
                : await svc.deleteMessage(withUserPrefs(account), folder, req.params.uid);
            try {
                const db = resolveDb();
                if (db) {
                    await db.query(
                        'DELETE FROM email_message_tags WHERE userId = ? AND account_id = ? AND folder = ? AND message_uid = ?',
                        [req.user.id, String(account.id), String(folder).slice(0, 80), String(req.params.uid).trim()]
                    );
                }
            } catch {
                // Best-effort
            }
            emitUserEmailUpdate(req, req.user.id, { type: 'message_deleted', accountId: account.id, uid: req.params.uid });
            return res.json(result);
        } catch (error) {
            return handleRouteError(res, error, 'Error al eliminar correo');
        }
    });

    // 14. Enviar correo
    router.post('/send', emailSendLimiter, requireEmailPermission('send'), async (req, res) => {
        const db = resolveDb();
        const actor = req.user?.username || 'Sistema';
        const actorId = req.user?.id;
        let account = null;
        try {
            account = await loadUserEmailAccount(actorId, req.body?.accountId || req.query.accountId);
            if (!account) return res.status(400).json({ message: 'Configura tu cuenta de correo antes de enviar.' });
            const globalSettings = await loadEmailGlobalSettings();
            const prefs = svc.normalizeUserEmailPreferences(safeJsonParse(account.preferences_json, {}));
            const body = req.body || {};

            const sendPayload = {
                to: body.to,
                cc: body.cc,
                bcc: body.bcc,
                replyTo: body.replyTo,
                subject: body.subject,
                html: body.html,
                text: body.text,
                attachments: body.attachments || [],
                saveToSent: body.saveToSent !== undefined ? Boolean(body.saveToSent) : Boolean(prefs.saveToSent)
            };
            const result = isMicrosoftOAuthAccount(account)
                ? await msSvc.sendEmail(account, sendPayload, { policy: globalSettings }, await buildMicrosoftCtx(req))
                : await svc.sendEmail(withUserPrefs(account), sendPayload, { policy: globalSettings });

            const historyId = await saveSendHistory({
                userId: actorId,
                username: actor,
                fromEmail: account.email,
                toEmails: result.to,
                ccEmails: result.cc,
                subject: result.subject,
                entityType: body.entityType || 'general',
                entityId: body.entityId || null,
                attachmentsMeta: result.attachmentsMeta,
                messageId: result.messageId,
                status: 'SENT'
            });

            // Autocaptura best-effort de destinatarios enviados (To / CC) en la libreta de contactos
            try {
                const sentRecipients = [...(result.to || []), ...(result.cc || [])]
                    .map((addr) => ({ email: addr, sentCount: 1, recvCount: 0, notes: 'Enviados' }));
                if (sentRecipients.length > 0 && typeof svc.mergeHarvestedContacts === 'function') {
                    const currentContacts = safeJsonParse(account.contacts_json, []) || [];
                    const merged = svc.mergeHarvestedContacts(currentContacts, sentRecipients, {
                        ownEmail: account.email
                    });
                    if (merged.addedCount > 0 || merged.updatedCount > 0) {
                        await db.query(
                            'UPDATE user_email_accounts SET contacts_json = ? WHERE id = ? AND userId = ?',
                            [JSON.stringify(merged.contacts), account.id, actorId]
                        );
                    }
                }
            } catch {
                // No interrumpir un envío ya confirmado si falla la autocaptura de contactos
            }

            emitUserEmailUpdate(req, actorId, { type: 'message_sent', accountId: account.id, fromEmail: account.email, messageId: result.messageId, historyId });
            return res.json({ ...result, accountId: account.id, fromEmail: account.email, historyId });
        } catch (error) {
            const isClientValidationError = Number.isInteger(error?.statusCode) && error.statusCode >= 400 && error.statusCode < 500;
            if (account && !isClientValidationError) {
                const body = req.body || {};
                const historyId = await saveSendHistory({
                    userId: actorId,
                    username: actor,
                    fromEmail: account.email,
                    toEmails: Array.isArray(body.to) ? body.to : String(body.to || ''),
                    ccEmails: Array.isArray(body.cc) ? body.cc : String(body.cc || ''),
                    subject: body.subject || '(Sin asunto)',
                    entityType: body.entityType || 'general',
                    entityId: body.entityId || null,
                    attachmentsMeta: [],
                    status: 'FAILED',
                    errorMessage: error.message
                });
                emitUserEmailUpdate(req, actorId, { type: 'send_failed', accountId: account.id, historyId, error: error.message });
            }
            return handleRouteError(res, error, 'Error al enviar correo');
        }
    });

    // 15. Historial de envíos propios (admins pueden ver ?scope=all; soporta filtro ?accountId=)
    router.get('/history', requireEmailPermission('view'), async (req, res) => {
        const db = resolveDb();
        try {
            const limit = Math.min(Math.max(Number.parseInt(String(req.query.limit || 50), 10) || 50, 1), 200);
            const isAll = req.query.scope === 'all' && isAdminUser(req.user);
            let rows = [];
            if (isAll) {
                [rows] = await db.query('SELECT * FROM email_send_history ORDER BY created_at DESC LIMIT ?', [limit]);
            } else if (req.query.accountId) {
                const account = await loadUserEmailAccount(req.user.id, req.query.accountId);
                [rows] = await db.query(
                    'SELECT * FROM email_send_history WHERE userId = ? AND LOWER(from_email) = LOWER(?) ORDER BY created_at DESC LIMIT ?',
                    [req.user.id, account.email, limit]
                );
            } else {
                [rows] = await db.query('SELECT * FROM email_send_history WHERE userId = ? ORDER BY created_at DESC LIMIT ?', [req.user.id, limit]);
            }

            const items = (rows || []).map((r) => ({
                ...r,
                attachments_meta: safeJsonParse(r.attachments_meta, [])
            }));
            return res.json({ history: items });
        } catch (error) {
            return handleRouteError(res, error, 'Error al consultar historial de envíos');
        }
    });

    // 16. Verificación ligera de correos nuevos / fallos recientes para notificaciones (soporta ?accountId=)
    router.get('/notifications/check', emailNotifyCheckLimiter, requireEmailPermission('view'), async (req, res) => {
        const db = resolveDb();
        try {
            const account = await loadUserEmailAccount(req.user.id, req.query.accountId);
            if (!account) {
                return res.json({ configured: false, inbox: null, failed: [] });
            }
            const prefs = svc.normalizeUserEmailPreferences(safeJsonParse(account.preferences_json, {}));
            const checkInbox = prefs.pushNotifyIncoming && req.query.checkInbox !== 'false';
            const checkFailed = prefs.pushNotifyFailed && req.query.checkFailed !== 'false';
            const sinceUid = Math.max(0, Number.parseInt(String(req.query.sinceUid || 0), 10) || 0);

            let inbox = null;
            if (checkInbox) {
                try {
                    inbox = isMicrosoftOAuthAccount(account)
                        ? await msSvc.checkNewInboxMessages(account, { sinceUid, maxMessages: 5 }, await buildMicrosoftCtx(req))
                        : await svc.checkNewInboxMessages(withUserPrefs(account), { sinceUid, maxMessages: 5 });
                } catch (imapErr) {
                    inbox = { error: imapErr.message, latestUid: sinceUid, unseen: 0, newMessages: [] };
                }
            }

            let failed = [];
            if (checkFailed && db) {
                const sinceDate = req.query.sinceFailedAt ? new Date(String(req.query.sinceFailedAt)) : new Date(Date.now() - 24 * 3600 * 1000);
                const validSince = Number.isNaN(sinceDate.getTime()) ? new Date(Date.now() - 24 * 3600 * 1000) : sinceDate;
                const [failedRows] = req.query.accountId
                    ? await db.query(
                        `SELECT id, from_email, to_emails, subject, error_message, created_at
                         FROM email_send_history
                         WHERE userId = ? AND LOWER(from_email) = LOWER(?) AND status = 'FAILED' AND created_at > ?
                         ORDER BY created_at DESC LIMIT 5`,
                        [req.user.id, account.email, validSince]
                    )
                    : await db.query(
                        `SELECT id, from_email, to_emails, subject, error_message, created_at
                         FROM email_send_history
                         WHERE userId = ? AND status = 'FAILED' AND created_at > ?
                         ORDER BY created_at DESC LIMIT 5`,
                        [req.user.id, validSince]
                    );
                failed = failedRows || [];
            }

            return res.json({
                configured: true,
                accountId: account.id,
                account_label: account.account_label || '',
                email: account.email,
                inbox,
                failed
            });
        } catch (error) {
            return handleRouteError(res, error, 'Error al verificar notificaciones de correo');
        }
    });

    // 17. Sincronizar contactos desde carpetas Enviados y Recibidos
    router.post('/contacts/sync', emailContactsSyncLimiter, requireEmailPermission('manage'), async (req, res) => {
        const db = resolveDb();
        try {
            const account = await loadUserEmailAccount(req.user.id, req.body?.accountId || req.query.accountId);
            if (!account) return res.status(400).json({ message: 'Configura tu cuenta de correo antes de sincronizar contactos.' });

            const existingContacts = safeJsonParse(account.contacts_json, []);
            const syncOpts = {
                sentLimit: req.body?.sentLimit,
                inboxLimit: req.body?.inboxLimit
            };
            const { harvested, stats } = isMicrosoftOAuthAccount(account)
                ? await msSvc.syncContactsFromMailbox(account, syncOpts, await buildMicrosoftCtx(req))
                : await svc.syncContactsFromMailbox(withUserPrefs(account), syncOpts);
            const merged = svc.mergeHarvestedContacts(existingContacts, harvested, { ownEmail: account.email });

            await db.query(
                'UPDATE user_email_accounts SET contacts_json = ? WHERE id = ? AND userId = ?',
                [JSON.stringify(merged.contacts), account.id, req.user.id]
            );
            emitUserEmailUpdate(req, req.user.id, { type: 'contacts_synced', accountId: account.id, totalCount: merged.totalCount });

            return res.json({
                success: true,
                accountId: account.id,
                contacts: merged.contacts,
                addedCount: merged.addedCount,
                updatedCount: merged.updatedCount,
                totalCount: merged.totalCount,
                priorityCount: merged.priorityCount,
                stats
            });
        } catch (error) {
            return handleRouteError(res, error, 'Error al sincronizar contactos desde el buzón');
        }
    });

    // 18. Copiloto IA (Gemini con fallback a sipe-nlu local)
    router.post('/ai/assist', requireEmailPermission('view'), async (req, res) => {
        try {
            const body = req.body || {};
            const mode = String(body.mode || '').trim().toLowerCase();
            if ((mode === 'draft' || mode === 'improve') && !hasEmailAccess(req.user, 'create')) {
                return res.status(403).json({ message: 'No tienes permiso para redactar correos con IA.' });
            }
            const result = await aiSvc.runEmailAiAssist({
                mode,
                prompt: body.prompt,
                tone: body.tone,
                subject: body.subject,
                body: body.body,
                from: body.from,
                to: body.to,
                userName: req.user?.nombre || req.user?.username || ''
            });
            return res.json({ success: true, ...result });
        } catch (error) {
            return handleRouteError(res, error, 'Error al procesar asistencia de IA para correo');
        }
    });

    return router;
}

const defaultRouter = createEmailRouter();
defaultRouter.createEmailRouter = createEmailRouter;
defaultRouter.hasCredentialTargetChanged = hasCredentialTargetChanged;
defaultRouter.hasEmailAccess = hasEmailAccess;
defaultRouter.MAX_USER_EMAIL_ACCOUNTS = MAX_USER_EMAIL_ACCOUNTS;
defaultRouter.EMAIL_WORKFLOW_TAGS = EMAIL_WORKFLOW_TAGS;
defaultRouter.VALID_EMAIL_TAG_KEYS = VALID_EMAIL_TAG_KEYS;

module.exports = defaultRouter;

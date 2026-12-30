const express = require('express');
const { randomUUID } = require('crypto');
const rateLimit = require('express-rate-limit');
const { ipKeyGenerator } = rateLimit;
const { getDb } = require('../db');
const { authenticateToken, isAdminUser, invalidateUserAuthCache } = require('../middleware/auth');
const defaultEmailService = require('../services/emailService');
const defaultEmailAiService = require('../services/emailAiService');
const { sendSafeError } = require('../utils/errorHandler');

const MAX_SIGNATURE_HTML_BYTES = 100 * 1024; // 100 KB
const MAX_USER_EMAIL_ACCOUNTS = 2;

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
    if (Number.isInteger(error?.statusCode) && error.statusCode >= 400 && error.statusCode < 500) {
        return res.status(error.statusCode).json({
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
    const authMiddleware = deps.authenticateToken || authenticateToken;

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
            assigned_email: assignedEmail || String(row.email || '').trim().toLowerCase(),
            email: row.email || '',
            display_name: row.display_name || '',
            auth_username: row.auth_username || '',
            reply_to: row.reply_to || '',
            hasPassword: Boolean(row.password),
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

    const buildConfigResponse = (accounts, selectedRow, globalSettings, ownerMeta = {}) => {
        const list = Array.isArray(accounts) ? accounts : [];
        const publicAccounts = list.map((acc) => toPublicAccountDto(acc, globalSettings, ownerMeta));
        const selected = selectedRow || list[0] || null;
        const primaryDto = toPublicAccountDto(selected, globalSettings, ownerMeta);
        return {
            ...primaryDto,
            accounts: publicAccounts,
            activeAccountId: selected?.id || null,
            maxAccounts: MAX_USER_EMAIL_ACCOUNTS,
            canAddAccount: list.length < MAX_USER_EMAIL_ACCOUNTS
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

    // Todas las rutas requieren autenticación JWT válida
    router.use(authMiddleware);

    // 1. Obtener configuración de correo propia del usuario (incluye lista de hasta 2 cuentas)
    router.get('/config', requireEmailPermission('view'), async (req, res) => {
        try {
            const [accounts, globalSettings, assignedEmail] = await Promise.all([
                loadUserEmailAccounts(req.user.id),
                loadEmailGlobalSettings(),
                loadUserAssignedEmail(req.user.id, req.user.email || null)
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
            }));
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

            const imapHostCheck = svc.validateMailHost(body.imap_host);
            if (!imapHostCheck.valid) return res.status(400).json({ message: `IMAP: ${imapHostCheck.error}` });
            const smtpHostCheck = svc.validateMailHost(body.smtp_host);
            if (!smtpHostCheck.valid) return res.status(400).json({ message: `SMTP: ${smtpHostCheck.error}` });

            const imapPort = svc.validatePort(body.imap_port, 993, 'imap');
            const smtpPort = svc.validatePort(body.smtp_port, 465, 'smtp');
            const imapSecure = body.imap_secure === false || body.imap_secure === 0 || body.imap_secure === '0' ? 0 : 1;
            const smtpSecure = body.smtp_secure === false || body.smtp_secure === 0 || body.smtp_secure === '0' ? 0 : 1;
            const imapTlsReject = body.imap_tls_reject_unauthorized === false || body.imap_tls_reject_unauthorized === 0 || body.imap_tls_reject_unauthorized === '0' ? 0 : 1;
            const smtpTlsReject = body.smtp_tls_reject_unauthorized === false || body.smtp_tls_reject_unauthorized === 0 || body.smtp_tls_reject_unauthorized === '0' ? 0 : 1;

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

            if (!rawPassword && !existing?.password) {
                return res.status(400).json({ message: 'La contraseña o contraseña de aplicación es obligatoria.' });
            }

            if (!rawPassword && existing && hasCredentialTargetChanged(existing, {
                email, authUsername, imapHost: imapHostCheck.host, smtpHost: smtpHostCheck.host,
                imapPort, smtpPort, imapSecure, smtpSecure, imapTlsReject, smtpTlsReject
            })) {
                return res.status(400).json({
                    message: 'Por seguridad, debes volver a ingresar la contraseña al cambiar el correo, usuario, puerto, cifrado TLS o servidor IMAP/SMTP.'
                });
            }

            const passwordToStore = rawPassword ? svc.encryptPassword(rawPassword) : existing.password;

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
                        email, accountLabel || null, effectiveIsPrimary, displayName || null, authUsername || null, replyTo || null, passwordToStore,
                        imapHostCheck.host, imapPort, imapSecure, imapTlsReject,
                        smtpHostCheck.host, smtpPort, smtpSecure, smtpTlsReject,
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
                        imapHostCheck.host, imapPort, imapSecure, imapTlsReject,
                        smtpHostCheck.host, smtpPort, smtpSecure, smtpTlsReject,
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

            const [allSaved, globalSettings, updatedAssignedEmail] = await Promise.all([
                loadUserEmailAccounts(actorId),
                loadEmailGlobalSettings(),
                loadUserAssignedEmail(actorId, currentAssignedEmail || email)
            ]);
            const savedRow = allSaved.find((a) => String(a.id) === String(savedAccountId)) || allSaved[0] || null;
            const configDto = buildConfigResponse(allSaved, savedRow, globalSettings, {
                id: actorId, username: actor, nombre: req.user.nombre, assignedEmail: updatedAssignedEmail || email
            });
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

            const [updatedAccounts, globalSettings, assignedEmail] = await Promise.all([
                loadUserEmailAccounts(req.user.id),
                loadEmailGlobalSettings(),
                loadUserAssignedEmail(req.user.id, req.user.email || null)
            ]);
            const primaryRow = updatedAccounts.find((a) => String(a.id) === String(target.id)) || updatedAccounts[0] || null;
            const configDto = buildConfigResponse(updatedAccounts, primaryRow, globalSettings, {
                id: req.user.id, username: req.user.username, nombre: req.user.nombre, assignedEmail
            });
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
            const [finalAccounts, globalSettings, assignedEmail] = await Promise.all([
                loadUserEmailAccounts(req.user.id),
                loadEmailGlobalSettings(),
                loadUserAssignedEmail(req.user.id, req.user.email || null)
            ]);
            const configDto = buildConfigResponse(finalAccounts, finalAccounts[0] || null, globalSettings, {
                id: req.user.id, username: req.user.username, nombre: req.user.nombre, assignedEmail
            });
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

    // 4. Probar conexión IMAP y SMTP en paralelo
    router.post('/test', emailTestLimiter, requireEmailPermission('manage'), async (req, res) => {
        try {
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
            const testConfig = await buildTestAccountFromBody(req);
            const targetTo = String(req.body?.to || testConfig.email).trim();
            const globalSettings = await loadEmailGlobalSettings();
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

    // 7. Listar carpetas IMAP
    router.get('/mailboxes', requireEmailPermission('view'), async (req, res) => {
        try {
            const account = await loadUserEmailAccount(req.user.id, req.query.accountId);
            if (!account) return res.status(400).json({ message: 'Configura tu cuenta de correo primero.' });
            const mailboxes = await svc.fetchMailboxes(withUserPrefs(account));
            return res.json({ accountId: account.id, email: account.email, mailboxes });
        } catch (error) {
            return handleRouteError(res, error, 'Error al listar carpetas del buzón');
        }
    });

    // 8. Listar mensajes paginados de una carpeta
    router.get('/messages', requireEmailPermission('view'), async (req, res) => {
        try {
            const account = await loadUserEmailAccount(req.user.id, req.query.accountId);
            if (!account) return res.status(400).json({ message: 'Configura tu cuenta de correo primero.' });
            const folder = String(req.query.folder || 'INBOX');
            const page = await svc.fetchFolderMessagesPage(withUserPrefs(account), folder, {
                limit: req.query.limit,
                offset: req.query.offset,
                search: req.query.search,
                unreadOnly: req.query.unreadOnly === 'true' || req.query.unreadOnly === '1',
                flaggedOnly: req.query.flaggedOnly === 'true' || req.query.flaggedOnly === '1'
            });
            return res.json({ ...page, accountId: account.id, email: account.email });
        } catch (error) {
            return handleRouteError(res, error, 'Error al consultar correos');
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
            const result = await svc.bulkUpdateMessages(
                withUserPrefs(account),
                String(req.body?.folder || 'INBOX'),
                req.body?.uids || [],
                action
            );
            emitUserEmailUpdate(req, req.user.id, { type: 'bulk_updated', accountId: account.id, action });
            return res.json(result);
        } catch (error) {
            return handleRouteError(res, error, 'Error al ejecutar acción masiva de correos');
        }
    });

    // 10. Leer detalle de un correo
    router.get('/messages/:uid', requireEmailPermission('view'), async (req, res) => {
        try {
            const account = await loadUserEmailAccount(req.user.id, req.query.accountId);
            if (!account) return res.status(400).json({ message: 'Configura tu cuenta de correo primero.' });
            const folder = String(req.query.folder || 'INBOX');
            const detail = await svc.getMessageDetails(withUserPrefs(account), folder, req.params.uid, {
                markSeen: req.query.markSeen !== 'false'
            });
            if (!detail) return res.status(404).json({ message: 'Correo no encontrado.' });
            return res.json({ ...detail, accountId: account.id, accountEmail: account.email });
        } catch (error) {
            return handleRouteError(res, error, 'Error al abrir correo');
        }
    });

    // 11. Descargar adjunto (con soporte de fragmentos offset/length)
    router.get('/messages/:uid/attachments/:index', requireEmailPermission('view'), async (req, res) => {
        try {
            const account = await loadUserEmailAccount(req.user.id, req.query.accountId);
            if (!account) return res.status(400).json({ message: 'Configura tu cuenta de correo primero.' });
            const folder = String(req.query.folder || 'INBOX');
            const att = await svc.getMessageAttachment(withUserPrefs(account), folder, req.params.uid, req.params.index);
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
            const result = await svc.toggleMessageFlag(
                withUserPrefs(account),
                String(req.body?.folder || req.query.folder || 'INBOX'),
                req.params.uid,
                String(req.body?.flag || '\\Seen'),
                req.body?.add !== false
            );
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
            const result = await svc.deleteMessage(
                withUserPrefs(account),
                String(req.query.folder || 'INBOX'),
                req.params.uid
            );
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

            const result = await svc.sendEmail(
                withUserPrefs(account),
                {
                    to: body.to,
                    cc: body.cc,
                    bcc: body.bcc,
                    replyTo: body.replyTo,
                    subject: body.subject,
                    html: body.html,
                    text: body.text,
                    attachments: body.attachments || [],
                    saveToSent: body.saveToSent !== undefined ? Boolean(body.saveToSent) : Boolean(prefs.saveToSent)
                },
                { policy: globalSettings }
            );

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
                    inbox = await svc.checkNewInboxMessages(withUserPrefs(account), { sinceUid, maxMessages: 5 });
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
            const { harvested, stats } = await svc.syncContactsFromMailbox(withUserPrefs(account), {
                sentLimit: req.body?.sentLimit,
                inboxLimit: req.body?.inboxLimit
            });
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

module.exports = defaultRouter;

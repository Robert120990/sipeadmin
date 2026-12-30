const crypto = require('crypto');
const { encryptConfigSecret, decryptConfigSecret } = require('../utils/secretCrypto');
const { JWT_SECRET } = require('../middleware/auth');
const emailService = require('./emailService');

const MICROSOFT_GRAPH_BASE = 'https://graph.microsoft.com/v1.0';
const MICROSOFT_AUTH_BASE = 'https://login.microsoftonline.com';
const MICROSOFT_DEFAULT_TENANT = 'common';
const MICROSOFT_GRAPH_SCOPES = [
    'openid',
    'profile',
    'email',
    'offline_access',
    'User.Read',
    'Mail.ReadWrite',
    'Mail.Send'
];

const OAUTH_STATE_TTL_MS = 15 * 60 * 1000; // 15 min
const TOKEN_REFRESH_BUFFER_MS = 5 * 60 * 1000; // 5 min
const GRAPH_TIMEOUT_MS = 15000;
const GRAPH_DIRECT_ATTACHMENTS_MAX_BYTES = Math.floor(2.8 * 1024 * 1024); // 2.8 MB directo, >2.8 MB usa uploadSession
const GRAPH_UPLOAD_CHUNK_BYTES = 3 * 1024 * 1024;
const MAX_INLINE_PREVIEW_BYTES = 3 * 1024 * 1024;
const MAX_TOTAL_INLINE_BYTES = Math.floor(2.5 * 1024 * 1024);

const ALLOWED_GRAPH_FLAGS = new Set(['\\Seen', '\\Flagged']);
const ALLOWED_GRAPH_BULK_ACTIONS = new Set(['mark_read', 'mark_unread', 'flag', 'unflag', 'delete']);

const WELL_KNOWN_SPECIAL_USE = [
    { wellKnown: 'inbox', specialUse: '\\Inbox', nameRe: /^(inbox|bandeja de entrada|entrada)$/i },
    { wellKnown: 'sentitems', specialUse: '\\Sent', nameRe: /^(sent items|sent|elementos enviados|enviados)$/i },
    { wellKnown: 'drafts', specialUse: '\\Drafts', nameRe: /^(drafts|borradores)$/i },
    { wellKnown: 'deleteditems', specialUse: '\\Trash', nameRe: /^(deleted items|trash|elementos eliminados|papelera)$/i },
    { wellKnown: 'junkemail', specialUse: '\\Junk', nameRe: /^(junk email|spam|correo no deseado)$/i },
    { wellKnown: 'archive', specialUse: '\\Archive', nameRe: /^(archive|archivo)$/i }
];

const getStateSigningSecret = () => String(JWT_SECRET || process.env.JWT_SECRET || 'sipe-oauth-fallback-key');

const base64UrlEncode = (input) => Buffer.from(input, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');

const base64UrlDecode = (str) => {
    const clean = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
    const pad = clean.length % 4 === 0 ? '' : '='.repeat(4 - (clean.length % 4));
    return Buffer.from(clean + pad, 'base64').toString('utf8');
};

function signOAuthState(payload = {}) {
    const now = Date.now();
    const body = {
        ...payload,
        iat: now,
        exp: now + OAUTH_STATE_TTL_MS,
        nonce: crypto.randomBytes(12).toString('hex')
    };
    const encoded = base64UrlEncode(JSON.stringify(body));
    const sig = crypto
        .createHmac('sha256', getStateSigningSecret())
        .update(encoded)
        .digest('base64')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/g, '');
    return `${encoded}.${sig}`;
}

function verifyOAuthState(rawState) {
    const token = String(rawState || '').trim();
    const dot = token.indexOf('.');
    if (dot <= 0 || dot >= token.length - 1) return null;
    const encoded = token.slice(0, dot);
    const sig = token.slice(dot + 1);
    const expectedSig = crypto
        .createHmac('sha256', getStateSigningSecret())
        .update(encoded)
        .digest('base64')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/g, '');

    const sigBuf = Buffer.from(sig, 'utf8');
    const expBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
        return null;
    }

    try {
        const parsed = JSON.parse(base64UrlDecode(encoded));
        if (!parsed || typeof parsed !== 'object') return null;
        if (!parsed.exp || Date.now() > Number(parsed.exp)) return null;
        return parsed;
    } catch {
        return null;
    }
}

function sanitizeTenantId(rawTenant) {
    const clean = String(rawTenant || '').trim();
    if (!clean) return MICROSOFT_DEFAULT_TENANT;
    if (/^(common|consumers|organizations|[0-9a-f-]{36}|[a-z0-9.-]+\.[a-z]{2,})$/i.test(clean)) {
        return clean;
    }
    return MICROSOFT_DEFAULT_TENANT;
}

function buildMicrosoftAuthUrl({ clientId, tenantId = MICROSOFT_DEFAULT_TENANT, redirectUri, state, loginHint = '' }) {
    const safeTenant = sanitizeTenantId(tenantId);
    const params = new URLSearchParams({
        client_id: String(clientId || '').trim(),
        response_type: 'code',
        redirect_uri: String(redirectUri || '').trim(),
        response_mode: 'query',
        scope: MICROSOFT_GRAPH_SCOPES.join(' '),
        state: String(state || ''),
        prompt: 'select_account'
    });
    if (loginHint && emailService.isValidEmailAddress(loginHint)) {
        params.set('login_hint', String(loginHint).trim().toLowerCase());
    }
    return `${MICROSOFT_AUTH_BASE}/${encodeURIComponent(safeTenant)}/oauth2/v2.0/authorize?${params.toString()}`;
}

const fetchWithTimeout = async (url, options = {}, deps = {}) => {
    const fetchImpl = deps.fetch || global.fetch;
    if (typeof fetchImpl !== 'function') {
        const err = new Error('Fetch HTTP no disponible en el entorno Node.js.');
        err.statusCode = 500;
        throw err;
    }
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), options.timeoutMs || GRAPH_TIMEOUT_MS) : null;
    try {
        const fetchOpts = { ...options };
        delete fetchOpts.timeoutMs;
        return await fetchImpl(url, {
            ...fetchOpts,
            ...(controller ? { signal: controller.signal } : {})
        });
    } catch (err) {
        if (err?.name === 'AbortError') {
            const timeoutErr = new Error('Tiempo de espera agotado al comunicar con Microsoft Outlook.');
            timeoutErr.statusCode = 504;
            throw timeoutErr;
        }
        throw err;
    } finally {
        if (timer) clearTimeout(timer);
    }
};

async function postMicrosoftTokenEndpoint({ tenantId = MICROSOFT_DEFAULT_TENANT, params }, deps = {}) {
    const safeTenant = sanitizeTenantId(tenantId);
    const url = `${MICROSOFT_AUTH_BASE}/${encodeURIComponent(safeTenant)}/oauth2/v2.0/token`;
    const body = new URLSearchParams(params).toString();
    const res = await fetchWithTimeout(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body
    }, deps);

    const rawText = await res.text();
    let json = null;
    try { json = JSON.parse(rawText); } catch { /* noop */ }

    if (!res.ok || !json?.access_token) {
        const desc = json?.error_description || json?.error || `HTTP ${res.status}`;
        const err = new Error(`Error al autenticar con Microsoft: ${String(desc).slice(0, 260)}`);
        err.statusCode = res.status >= 400 && res.status < 500 ? 401 : 502;
        err.oauthError = json?.error || null;
        throw err;
    }

    const expiresInSec = Math.max(60, Number.parseInt(String(json.expires_in || 3600), 10) || 3600);
    return {
        accessToken: String(json.access_token),
        refreshToken: json.refresh_token ? String(json.refresh_token) : '',
        expiresAt: new Date(Date.now() + expiresInSec * 1000),
        scope: String(json.scope || MICROSOFT_GRAPH_SCOPES.join(' ')).slice(0, 500)
    };
}

async function exchangeCodeForTokens({ code, clientId, clientSecret, tenantId = MICROSOFT_DEFAULT_TENANT, redirectUri }, deps = {}) {
    return postMicrosoftTokenEndpoint({
        tenantId,
        params: {
            client_id: String(clientId || '').trim(),
            client_secret: String(clientSecret || '').trim(),
            grant_type: 'authorization_code',
            code: String(code || '').trim(),
            redirect_uri: String(redirectUri || '').trim(),
            scope: MICROSOFT_GRAPH_SCOPES.join(' ')
        }
    }, deps);
}

async function refreshMicrosoftTokens({ refreshToken, clientId, clientSecret, tenantId = MICROSOFT_DEFAULT_TENANT }, deps = {}) {
    if (!refreshToken) {
        const err = new Error('Tu conexión de Outlook expiró. Reconecta tu cuenta con Microsoft en Configuración.');
        err.statusCode = 401;
        throw err;
    }
    const tokens = await postMicrosoftTokenEndpoint({
        tenantId,
        params: {
            client_id: String(clientId || '').trim(),
            client_secret: String(clientSecret || '').trim(),
            grant_type: 'refresh_token',
            refresh_token: String(refreshToken),
            scope: MICROSOFT_GRAPH_SCOPES.join(' ')
        }
    }, deps);
    return {
        ...tokens,
        refreshToken: tokens.refreshToken || String(refreshToken)
    };
}

async function fetchMicrosoftProfile(accessToken, deps = {}) {
    const res = await fetchWithTimeout(`${MICROSOFT_GRAPH_BASE}/me?$select=displayName,mail,userPrincipalName`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' }
    }, deps);
    const data = await res.json().catch(() => null);
    if (!res.ok || !data) {
        const err = new Error(data?.error?.message || 'No se pudo obtener el perfil de tu cuenta Microsoft.');
        err.statusCode = res.status === 401 ? 401 : 502;
        throw err;
    }
    const email = String(data.mail || data.userPrincipalName || '').trim().toLowerCase();
    return {
        email,
        displayName: emailService.sanitizeHeaderValue(data.displayName || '', 150)
    };
}

function safeDecryptToken(enc) {
    if (!enc) return '';
    try {
        return decryptConfigSecret(String(enc));
    } catch {
        return '';
    }
}

const inFlightTokenRefreshes = new Map();

async function ensureValidAccessToken(account, ctx = {}, { forceRefresh = false } = {}) {
    const oauthConfig = ctx.oauthConfig || {};
    const existingAccess = safeDecryptToken(account?.oauth_access_token);
    const existingRefresh = safeDecryptToken(account?.oauth_refresh_token);
    const expiresMs = account?.oauth_expires_at ? new Date(account.oauth_expires_at).getTime() : 0;

    if (!forceRefresh && existingAccess && expiresMs > (Date.now() + TOKEN_REFRESH_BUFFER_MS)) {
        return existingAccess;
    }

    if (!oauthConfig.clientId || !oauthConfig.clientSecret) {
        const err = new Error('La integración de Microsoft / Outlook no está configurada en el servidor. Pide a un administrador configurarla en Políticas Globales.');
        err.statusCode = 400;
        throw err;
    }

    const lockKey = String(account?.id || account?.email || 'default');
    if (inFlightTokenRefreshes.has(lockKey)) {
        return inFlightTokenRefreshes.get(lockKey);
    }

    const refreshPromise = (async () => {
        const refreshed = await refreshMicrosoftTokens({
            refreshToken: existingRefresh,
            clientId: oauthConfig.clientId,
            clientSecret: oauthConfig.clientSecret,
            tenantId: oauthConfig.tenantId || MICROSOFT_DEFAULT_TENANT
        }, ctx);

        const accessTokenEnc = encryptConfigSecret(refreshed.accessToken);
        const refreshTokenEnc = encryptConfigSecret(refreshed.refreshToken);

        account.oauth_access_token = accessTokenEnc;
        account.oauth_refresh_token = refreshTokenEnc;
        account.oauth_expires_at = refreshed.expiresAt;
        account.oauth_scope = refreshed.scope;

        if (typeof ctx.persistTokens === 'function') {
            await ctx.persistTokens({
                accountId: account.id,
                userId: account.userId,
                accessTokenEnc,
                refreshTokenEnc,
                expiresAt: refreshed.expiresAt,
                scope: refreshed.scope
            });
        }

        return refreshed.accessToken;
    })();

    inFlightTokenRefreshes.set(lockKey, refreshPromise);
    try {
        return await refreshPromise;
    } finally {
        if (inFlightTokenRefreshes.get(lockKey) === refreshPromise) {
            inFlightTokenRefreshes.delete(lockKey);
        }
    }
}

const mapGraphError = (status, json, fallbackMsg) => {
    const code = String(json?.error?.code || '').trim();
    const rawMsg = String(json?.error?.message || fallbackMsg || 'Error al comunicar con Microsoft Graph.');
    if (status === 401 || /InvalidAuthenticationToken|ExpiredAuthenticationToken/i.test(code)) {
        const err = new Error('Tu sesión de Microsoft / Outlook expiró. Reconecta la cuenta en Configuración.');
        err.statusCode = 401;
        return err;
    }
    if (status === 404 || /ErrorItemNotFound|ResourceNotFound/i.test(code)) {
        const err = new Error('Correo o carpeta no encontrada en Outlook.');
        err.statusCode = 404;
        return err;
    }
    if (/MailboxNotEnabledForRESTAPI|MailboxNotSupportedForRESTAPI/i.test(code)) {
        const err = new Error('Esta cuenta Microsoft no tiene buzón Outlook habilitado para API.');
        err.statusCode = 400;
        return err;
    }
    if (status === 403 || /ErrorAccessDenied/i.test(code)) {
        const err = new Error('Microsoft denegó el permiso para esta acción. Reconecta la cuenta aceptando los permisos de correo.');
        err.statusCode = 403;
        return err;
    }
    const err = new Error(rawMsg.slice(0, 300));
    err.statusCode = status >= 400 && status < 500 ? status : 502;
    return err;
};

async function graphRequest(account, pathOrUrl, options = {}, ctx = {}) {
    const url = pathOrUrl.startsWith('http://') || pathOrUrl.startsWith('https://')
        ? pathOrUrl
        : `${MICROSOFT_GRAPH_BASE}${pathOrUrl.startsWith('/') ? '' : '/'}${pathOrUrl}`;

    const execute = async (forceRefresh) => {
        const token = await ensureValidAccessToken(account, ctx, { forceRefresh });
        const headers = {
            Authorization: `Bearer ${token}`,
            Accept: 'application/json',
            ...(options.body && typeof options.body === 'string' && !options.headers?.['Content-Type']
                ? { 'Content-Type': 'application/json' }
                : {}),
            ...(options.headers || {})
        };
        return fetchWithTimeout(url, {
            method: options.method || 'GET',
            headers,
            body: options.body,
            timeoutMs: options.timeoutMs || GRAPH_TIMEOUT_MS
        }, ctx);
    };

    let res = await execute(false);
    if (res.status === 401) {
        res = await execute(true);
    }

    if (options.rawResponse) {
        if (!res.ok) {
            const errJson = await res.json().catch(() => null);
            throw mapGraphError(res.status, errJson, `Error HTTP ${res.status} en Microsoft Graph.`);
        }
        return res;
    }

    if (res.status === 204 || res.status === 202) {
        return null;
    }

    const text = await res.text();
    let json = null;
    if (text) {
        try { json = JSON.parse(text); } catch { /* noop */ }
    }
    if (!res.ok) {
        throw mapGraphError(res.status, json, `Error HTTP ${res.status} en Microsoft Graph.`);
    }
    return json;
}

const mapGraphRecipient = (r) => ({
    name: String(r?.emailAddress?.name || r?.emailAddress?.address || '').trim(),
    address: String(r?.emailAddress?.address || '').trim()
});

const mapGraphRecipientList = (list) => (Array.isArray(list) ? list : [])
    .map(mapGraphRecipient)
    .filter((entry) => Boolean(entry.address || entry.name));

const formatGraphMessageSummary = (m, idx = 0) => {
    const fromParty = m?.from ? mapGraphRecipient(m.from) : { name: 'Desconocido', address: '' };
    return {
        uid: String(m?.id || ''),
        seq: idx + 1,
        subject: m?.subject || '(Sin asunto)',
        from: fromParty.address || fromParty.name ? fromParty : { name: 'Desconocido', address: '' },
        to: mapGraphRecipientList(m?.toRecipients),
        cc: mapGraphRecipientList(m?.ccRecipients),
        bcc: mapGraphRecipientList(m?.bccRecipients),
        date: m?.receivedDateTime || m?.sentDateTime || new Date().toISOString(),
        isSeen: Boolean(m?.isRead),
        isFlagged: m?.flag?.flagStatus === 'flagged',
        isAnswered: false,
        hasAttachments: Boolean(m?.hasAttachments),
        size: 0
    };
};

const resolveGraphFolderSegment = (folder) => {
    const raw = String(folder || 'INBOX').trim();
    if (!raw || /^inbox$/i.test(raw)) return 'inbox';
    if (/^(sentitems|drafts|deleteditems|junkemail|archive)$/i.test(raw)) return raw.toLowerCase();
    return encodeURIComponent(raw);
};

async function fetchMailboxes(account, ctx = {}) {
    const [foldersData, wellKnownEntries] = await Promise.all([
        graphRequest(account, '/me/mailFolders?$top=50&$select=id,displayName,totalItemCount,unreadItemCount,childFolderCount', {}, ctx),
        Promise.all(
            WELL_KNOWN_SPECIAL_USE.map(async (wk) => {
                try {
                    const f = await graphRequest(account, `/me/mailFolders/${wk.wellKnown}?$select=id`, {}, ctx);
                    return [f?.id || '', wk];
                } catch {
                    return ['', wk];
                }
            })
        )
    ]);

    const wellKnownById = new Map(wellKnownEntries.filter(([id]) => Boolean(id)));
    const items = Array.isArray(foldersData?.value) ? foldersData.value : [];

    const mapped = items.map((f) => {
        const wkById = wellKnownById.get(f.id);
        const wkByName = !wkById
            ? WELL_KNOWN_SPECIAL_USE.find((wk) => wk.nameRe.test(String(f.displayName || '').trim()))
            : null;
        const wk = wkById || wkByName || null;
        const isInbox = wk?.specialUse === '\\Inbox';
        return {
            path: isInbox ? 'INBOX' : String(f.id),
            name: String(f.displayName || (isInbox ? 'INBOX' : f.id)),
            specialUse: wk?.specialUse || null,
            total: Number(f.totalItemCount || 0),
            unseen: Number(f.unreadItemCount || 0)
        };
    });

    const priority = { '\\Inbox': 0, '\\Sent': 1, '\\Drafts': 2, '\\Archive': 3, '\\Trash': 4, '\\Junk': 5 };
    mapped.sort((a, b) => {
        const pa = priority[a.specialUse] ?? 99;
        const pb = priority[b.specialUse] ?? 99;
        if (pa !== pb) return pa - pb;
        return a.name.localeCompare(b.name, 'es');
    });

    return mapped;
}

async function testEmailConnections(account, ctx = {}) {
    try {
        const mailboxes = await fetchMailboxes(account, ctx);
        return {
            success: true,
            provider: 'microsoft_oauth',
            imap: { ok: true, mailboxes: mailboxes.map((m) => m.name) },
            smtp: { ok: true }
        };
    } catch (error) {
        const msg = error?.message || 'Error al verificar la conexión con Microsoft / Outlook.';
        return {
            success: false,
            provider: 'microsoft_oauth',
            imap: { ok: false, mailboxes: [], error: msg },
            smtp: { ok: false, error: msg }
        };
    }
}

async function fetchFolderMessagesPage(account, folder = 'INBOX', options = {}, ctx = {}) {
    const safeLimit = Math.min(Math.max(Number.parseInt(options.limit, 10) || 25, 1), 50);
    const safeOffset = Math.max(Number.parseInt(options.offset, 10) || 0, 0);
    const cleanSearch = emailService.sanitizeHeaderValue(options.search || '', 120).trim();
    const unreadOnly = Boolean(options.unreadOnly);
    const flaggedOnly = Boolean(options.flaggedOnly);
    const folderSeg = resolveGraphFolderSegment(folder);
    const selectFields = 'id,subject,from,toRecipients,ccRecipients,bccRecipients,receivedDateTime,sentDateTime,isRead,flag,hasAttachments';

    if (cleanSearch) {
        const escapedSearch = cleanSearch.replace(/"/g, ' ');
        const params = new URLSearchParams({
            $select: selectFields,
            $search: `"${escapedSearch}"`,
            $top: '50'
        });
        const data = await graphRequest(
            account,
            `/me/mailFolders/${folderSeg}/messages?${params.toString()}`,
            { headers: { ConsistencyLevel: 'eventual' } },
            ctx
        );
        let list = (Array.isArray(data?.value) ? data.value : []).map((m, i) => formatGraphMessageSummary(m, i));
        if (unreadOnly) list = list.filter((m) => !m.isSeen);
        if (flaggedOnly) list = list.filter((m) => m.isFlagged);
        list.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
        const total = list.length;
        const paged = list.slice(safeOffset, safeOffset + safeLimit);
        return {
            messages: paged,
            total,
            hasMore: (safeOffset + paged.length) < total,
            nextOffset: safeOffset + paged.length,
            serverFiltered: true
        };
    }

    const filters = [];
    if (unreadOnly) filters.push('isRead eq false');
    if (flaggedOnly) filters.push("flag/flagStatus eq 'flagged'");

    const params = new URLSearchParams({
        $select: selectFields,
        $orderby: 'receivedDateTime desc',
        $top: String(safeLimit),
        $skip: String(safeOffset),
        $count: 'true'
    });
    if (filters.length > 0) {
        params.set('$filter', filters.join(' and '));
    }

    const data = await graphRequest(
        account,
        `/me/mailFolders/${folderSeg}/messages?${params.toString()}`,
        { headers: filters.length > 0 ? { ConsistencyLevel: 'eventual' } : {} },
        ctx
    );

    const messages = (Array.isArray(data?.value) ? data.value : []).map((m, i) => formatGraphMessageSummary(m, safeOffset + i));
    const odataCount = Number(data?.['@odata.count']);
    const total = Number.isFinite(odataCount) ? odataCount : (safeOffset + messages.length + (data?.['@odata.nextLink'] ? 1 : 0));
    const hasMore = Boolean(data?.['@odata.nextLink']) || (safeOffset + messages.length) < total;

    return {
        messages,
        total,
        hasMore,
        nextOffset: safeOffset + messages.length,
        serverFiltered: filters.length > 0
    };
}

async function getMessageDetails(account, folder = 'INBOX', uid, options = {}, ctx = {}) {
    void folder;
    const msgId = String(uid || '').trim();
    if (!msgId) {
        const err = new Error('Identificador de mensaje inválido.');
        err.statusCode = 400;
        throw err;
    }

    const selectFields = 'id,subject,from,replyTo,toRecipients,ccRecipients,bccRecipients,receivedDateTime,sentDateTime,isRead,flag,hasAttachments,body,bodyPreview';
    const msg = await graphRequest(account, `/me/messages/${encodeURIComponent(msgId)}?$select=${selectFields}`, {}, ctx);
    if (!msg) return null;

    const bodyType = String(msg?.body?.contentType || '').toLowerCase();
    const rawContent = String(msg?.body?.content || '');
    const html = bodyType === 'html' ? rawContent : '';
    const text = bodyType === 'html' ? emailService.stripHtmlToText(rawContent) : (rawContent || String(msg?.bodyPreview || ''));

    // Microsoft Graph marca hasAttachments=false si solo hay imágenes inline (cid:); consultar si hay adjuntos o cid:
    let attachments = [];
    if (msg.hasAttachments || /cid:/i.test(html)) {
        try {
            const fromAddress = msg.from ? mapGraphRecipient(msg.from).address : '';
            const includeBytes = typeof options.shouldIncludeAttachmentBytes === 'function'
                ? Boolean(options.shouldIncludeAttachmentBytes(fromAddress))
                : true;
            const attEndpoint = includeBytes
                ? `/me/messages/${encodeURIComponent(msgId)}/attachments?$top=50`
                : `/me/messages/${encodeURIComponent(msgId)}/attachments?$select=id,name,contentType,size,isInline,contentId&$top=50`;
            const attRes = await graphRequest(account, attEndpoint, {}, ctx);
            const rawAtts = (Array.isArray(attRes?.value) ? attRes.value : [])
                .filter((a) => !a['@odata.type'] || a['@odata.type'] === '#microsoft.graph.fileAttachment');

            const prepared = rawAtts.map((a, index) => {
                const safeName = emailService.sanitizeAttachmentFilename(a.name || `adjunto-${index + 1}`);
                const contentType = emailService.resolveAttachmentMimeType(safeName, a.contentType);
                const rawB64 = includeBytes ? String(a.contentBytes || '').replace(/\s+/g, '') : '';
                const byteSize = Number(a.size || (rawB64 ? Buffer.byteLength(rawB64, 'base64') : 0));
                const isInlineCidImage = Boolean((a.isInline || a.contentId) && /^image\//i.test(contentType));
                return {
                    index,
                    graphId: a.id,
                    filename: safeName,
                    contentType,
                    size: byteSize,
                    contentId: a.contentId || null,
                    rawB64,
                    isInlineCidImage
                };
            });

            let remainingBudget = MAX_TOTAL_INLINE_BYTES;
            const inlineAllowed = new Set();
            if (includeBytes) {
                const prioritized = [...prepared.filter((i) => i.isInlineCidImage), ...prepared.filter((i) => !i.isInlineCidImage)];
                for (const item of prioritized) {
                    if (item.rawB64 && item.size < MAX_INLINE_PREVIEW_BYTES && item.size <= remainingBudget) {
                        inlineAllowed.add(item.index);
                        remainingBudget -= item.size;
                    }
                }
            }

            attachments = prepared.map((item) => {
                const includeB64 = inlineAllowed.has(item.index);
                return {
                    index: item.index,
                    filename: item.filename,
                    contentType: item.contentType,
                    size: item.size,
                    contentId: item.contentId,
                    hasInlineContent: includeB64,
                    contentBase64: includeB64 ? item.rawB64 : null
                };
            });
        } catch {
            attachments = [];
        }
    }

    if (options.markSeen !== false && !msg.isRead) {
        graphRequest(account, `/me/messages/${encodeURIComponent(msgId)}`, {
            method: 'PATCH',
            body: JSON.stringify({ isRead: true })
        }, ctx).catch(() => {});
    }

    return {
        uid: String(msg.id),
        subject: msg.subject || '(Sin asunto)',
        from: msg.from ? [mapGraphRecipient(msg.from)] : [{ name: 'Desconocido', address: '' }],
        replyTo: mapGraphRecipientList(msg.replyTo),
        to: mapGraphRecipientList(msg.toRecipients),
        cc: mapGraphRecipientList(msg.ccRecipients),
        bcc: mapGraphRecipientList(msg.bccRecipients),
        date: msg.receivedDateTime || msg.sentDateTime || new Date().toISOString(),
        text,
        html,
        attachments
    };
}

async function getMessageAttachment(account, folder = 'INBOX', uid, attachmentIndex, ctx = {}) {
    void folder;
    const msgId = String(uid || '').trim();
    const cleanIdx = Number.parseInt(String(attachmentIndex), 10);
    if (!msgId || !Number.isInteger(cleanIdx) || cleanIdx < 0) {
        const err = new Error('Parámetros de adjunto inválidos.');
        err.statusCode = 400;
        throw err;
    }

    const attRes = await graphRequest(account, `/me/messages/${encodeURIComponent(msgId)}/attachments?$top=50`, {}, ctx);
    const fileAtts = (Array.isArray(attRes?.value) ? attRes.value : [])
        .filter((a) => !a['@odata.type'] || a['@odata.type'] === '#microsoft.graph.fileAttachment');
    if (cleanIdx >= fileAtts.length) return null;

    const target = fileAtts[cleanIdx];
    const safeName = emailService.sanitizeAttachmentFilename(target.name || `adjunto-${cleanIdx + 1}`);
    const contentType = emailService.resolveAttachmentMimeType(safeName, target.contentType);

    let buf;
    if (target.contentBytes) {
        buf = Buffer.from(String(target.contentBytes), 'base64');
    } else if (target.id) {
        const rawRes = await graphRequest(
            account,
            `/me/messages/${encodeURIComponent(msgId)}/attachments/${encodeURIComponent(target.id)}/$value`,
            { rawResponse: true },
            ctx
        );
        buf = Buffer.from(await rawRes.arrayBuffer());
    } else {
        return null;
    }

    return { filename: safeName, contentType, size: buf.length, content: buf };
}

async function toggleMessageFlag(account, folder = 'INBOX', uid, flag = '\\Seen', add = true, ctx = {}) {
    void folder;
    if (!ALLOWED_GRAPH_FLAGS.has(flag)) {
        const err = new Error(`Bandera no permitida: ${flag}`);
        err.statusCode = 400;
        throw err;
    }
    const msgId = String(uid || '').trim();
    if (!msgId) {
        const err = new Error('Identificador de mensaje inválido.');
        err.statusCode = 400;
        throw err;
    }
    const patchBody = flag === '\\Seen'
        ? { isRead: Boolean(add) }
        : { flag: { flagStatus: add ? 'flagged' : 'notFlagged' } };

    await graphRequest(account, `/me/messages/${encodeURIComponent(msgId)}`, {
        method: 'PATCH',
        body: JSON.stringify(patchBody)
    }, ctx);
    return { success: true };
}

async function deleteMessage(account, folder = 'INBOX', uid, ctx = {}) {
    const msgId = String(uid || '').trim();
    if (!msgId) {
        const err = new Error('Identificador de mensaje inválido.');
        err.statusCode = 400;
        throw err;
    }
    const isAlreadyTrash = /^(deleteditems|trash|papelera|elementos eliminados)$/i.test(String(folder || '').trim());
    if (isAlreadyTrash) {
        await graphRequest(account, `/me/messages/${encodeURIComponent(msgId)}`, { method: 'DELETE' }, ctx);
        return { success: true, movedToTrash: false };
    }
    await graphRequest(account, `/me/messages/${encodeURIComponent(msgId)}/move`, {
        method: 'POST',
        body: JSON.stringify({ destinationId: 'deleteditems' })
    }, ctx);
    return { success: true, movedToTrash: true };
}

async function bulkUpdateMessages(account, folder = 'INBOX', rawUids = [], action, ctx = {}) {
    const cleanAction = String(action || '').trim().toLowerCase();
    if (!ALLOWED_GRAPH_BULK_ACTIONS.has(cleanAction)) {
        const err = new Error(`Acción masiva no permitida: ${action}`);
        err.statusCode = 400;
        throw err;
    }
    const uids = Array.from(new Set(
        (Array.isArray(rawUids) ? rawUids : []).map((u) => String(u || '').trim()).filter(Boolean)
    )).slice(0, 50);
    if (uids.length === 0) {
        const err = new Error('Selecciona al menos un correo válido.');
        err.statusCode = 400;
        throw err;
    }

    const batchSize = 5;
    for (let i = 0; i < uids.length; i += batchSize) {
        const slice = uids.slice(i, i + batchSize);
        await Promise.all(slice.map((id) => {
            if (cleanAction === 'mark_read') return toggleMessageFlag(account, folder, id, '\\Seen', true, ctx);
            if (cleanAction === 'mark_unread') return toggleMessageFlag(account, folder, id, '\\Seen', false, ctx);
            if (cleanAction === 'flag') return toggleMessageFlag(account, folder, id, '\\Flagged', true, ctx);
            if (cleanAction === 'unflag') return toggleMessageFlag(account, folder, id, '\\Flagged', false, ctx);
            return deleteMessage(account, folder, id, ctx);
        }));
    }

    return {
        success: true,
        action: cleanAction,
        count: uids.length,
        uids,
        movedToTrash: cleanAction === 'delete' ? true : undefined
    };
}

const toGraphRecipients = (emails = []) => emails.map((addr) => ({
    emailAddress: { address: addr }
}));

async function uploadLargeGraphAttachment(account, draftId, att, ctx = {}) {
    const session = await graphRequest(
        account,
        `/me/messages/${encodeURIComponent(draftId)}/attachments/createUploadSession`,
        {
            method: 'POST',
            body: JSON.stringify({
                AttachmentItem: {
                    attachmentType: 'file',
                    name: att.name,
                    size: att.buffer.length,
                    contentType: att.contentType,
                    isInline: Boolean(att.isInline),
                    ...(att.contentId ? { contentId: att.contentId } : {})
                }
            })
        },
        ctx
    );
    const uploadUrl = session?.uploadUrl;
    if (!uploadUrl) {
        const err = new Error(`No se pudo iniciar la carga del adjunto "${att.name}" en Outlook.`);
        err.statusCode = 502;
        throw err;
    }

    const total = att.buffer.length;
    let offset = 0;
    while (offset < total) {
        const end = Math.min(offset + GRAPH_UPLOAD_CHUNK_BYTES, total);
        const chunk = att.buffer.subarray(offset, end);
        const res = await fetchWithTimeout(uploadUrl, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/octet-stream',
                'Content-Length': String(chunk.length),
                'Content-Range': `bytes ${offset}-${end - 1}/${total}`
            },
            body: chunk,
            timeoutMs: 30000
        }, ctx);
        if (!res.ok) {
            const err = new Error(`Error al subir el adjunto "${att.name}" a Outlook (HTTP ${res.status}).`);
            err.statusCode = 502;
            throw err;
        }
        offset = end;
    }
}

async function sendEmail(account, payload = {}, options = {}, ctx = {}) {
    const policy = emailService.normalizeEmailGlobalSettings(options.policy || {});
    const toCheck = emailService.parseEmailList(payload.to, { required: true, fieldLabel: 'Para' });
    if (!toCheck.valid) { const e = new Error(toCheck.error); e.statusCode = 400; throw e; }
    const ccCheck = emailService.parseEmailList(payload.cc, { required: false, fieldLabel: 'CC' });
    if (!ccCheck.valid) { const e = new Error(ccCheck.error); e.statusCode = 400; throw e; }
    const bccCheck = emailService.parseEmailList(payload.bcc, { required: false, fieldLabel: 'CCO' });
    if (!bccCheck.valid) { const e = new Error(bccCheck.error); e.statusCode = 400; throw e; }

    if (policy.allowedRecipientDomains.length > 0) {
        const allRecipients = [...toCheck.emails, ...ccCheck.emails, ...bccCheck.emails];
        const disallowed = allRecipients.find((addr) => {
            const domain = addr.slice(addr.lastIndexOf('@') + 1).toLowerCase();
            return !policy.allowedRecipientDomains.some((d) => domain === d || domain.endsWith(`.${d}`));
        });
        if (disallowed) {
            const e = new Error(`Dominio destinatario no permitido por políticas globales: ${disallowed}`);
            e.statusCode = 400;
            throw e;
        }
    }

    const subject = emailService.sanitizeHeaderValue(payload.subject || '', 255);
    if (!subject) {
        const e = new Error('El asunto del correo es obligatorio.');
        e.statusCode = 400;
        throw e;
    }

    const replyToRaw = String(payload.replyTo || account.reply_to || '').trim();
    if (replyToRaw && !emailService.isValidEmailAddress(replyToRaw)) {
        const e = new Error('La dirección Reply-To no es válida.');
        e.statusCode = 400;
        throw e;
    }

    const rawHtml = String(payload.html || '');
    if (Buffer.byteLength(rawHtml, 'utf8') > emailService.MAX_HTML_BODY_BYTES) {
        const e = new Error('El cuerpo HTML excede el tamaño máximo permitido de 2 MB.');
        e.statusCode = 400;
        throw e;
    }

    const extracted = emailService.extractInlineDataImages(rawHtml, {
        allowInlineImages: policy.allowInlineImages,
        maxTotalBytes: policy.maxAttachmentMb * 1024 * 1024
    });
    const cleanHtml = emailService.sanitizeOutgoingEmailHtml(extracted.html);
    const plainText = String(payload.text || emailService.stripHtmlToText(cleanHtml) || '').trim();

    const remainingBytes = Math.max(0, (policy.maxAttachmentMb * 1024 * 1024) - extracted.totalBytes);
    const attCheck = emailService.validateAttachments(payload.attachments || [], {
        maxCount: policy.maxAttachmentsCount,
        maxTotalBytes: remainingBytes
    });
    if (!attCheck.valid) {
        const e = new Error(attCheck.error);
        e.statusCode = 400;
        throw e;
    }

    const allGraphAtts = [
        ...extracted.inlineAttachments.map((img) => ({
            name: img.filename,
            contentType: img.contentType,
            buffer: img.content,
            isInline: true,
            contentId: img.cid
        })),
        ...attCheck.attachments.map((att) => ({
            name: att.filename,
            contentType: att.contentType,
            buffer: att.content,
            isInline: false,
            contentId: null
        }))
    ];

    const totalAttachmentBytes = allGraphAtts.reduce((sum, a) => sum + a.buffer.length, 0);
    const saveToSentItems = payload.saveToSent !== undefined
        ? Boolean(payload.saveToSent)
        : Boolean(policy.defaultSaveToSent);

    const message = {
        subject,
        body: {
            contentType: cleanHtml ? 'HTML' : 'Text',
            content: cleanHtml || plainText || ' '
        },
        toRecipients: toGraphRecipients(toCheck.emails),
        ...(ccCheck.emails.length > 0 ? { ccRecipients: toGraphRecipients(ccCheck.emails) } : {}),
        ...(bccCheck.emails.length > 0 ? { bccRecipients: toGraphRecipients(bccCheck.emails) } : {}),
        ...(replyToRaw ? { replyTo: toGraphRecipients([replyToRaw]) } : {})
    };

    const syntheticId = `<graph-${crypto.randomUUID()}@${String(account.email || 'outlook.com').split('@')[1] || 'outlook.com'}>`;

    if (totalAttachmentBytes <= GRAPH_DIRECT_ATTACHMENTS_MAX_BYTES) {
        if (allGraphAtts.length > 0) {
            message.attachments = allGraphAtts.map((a) => ({
                '@odata.type': '#microsoft.graph.fileAttachment',
                name: a.name,
                contentType: a.contentType,
                contentBytes: a.buffer.toString('base64'),
                isInline: a.isInline,
                ...(a.contentId ? { contentId: a.contentId } : {})
            }));
        }
        await graphRequest(account, '/me/sendMail', {
            method: 'POST',
            body: JSON.stringify({ message, saveToSentItems })
        }, ctx);
    } else {
        // Adjuntos > 2.8 MB: crear borrador + uploadSession + enviar
        const draft = await graphRequest(account, '/me/messages', {
            method: 'POST',
            body: JSON.stringify(message)
        }, ctx);
        const draftId = draft?.id;
        if (!draftId) {
            const e = new Error('No se pudo preparar el borrador en Outlook para enviar adjuntos grandes.');
            e.statusCode = 502;
            throw e;
        }
        for (const a of allGraphAtts) {
            if (a.buffer.length <= 2 * 1024 * 1024) {
                await graphRequest(account, `/me/messages/${encodeURIComponent(draftId)}/attachments`, {
                    method: 'POST',
                    body: JSON.stringify({
                        '@odata.type': '#microsoft.graph.fileAttachment',
                        name: a.name,
                        contentType: a.contentType,
                        contentBytes: a.buffer.toString('base64'),
                        isInline: a.isInline,
                        ...(a.contentId ? { contentId: a.contentId } : {})
                    })
                }, ctx);
            } else {
                await uploadLargeGraphAttachment(account, draftId, a, ctx);
            }
        }
        await graphRequest(account, `/me/messages/${encodeURIComponent(draftId)}/send`, { method: 'POST' }, ctx);
    }

    return {
        success: true,
        messageId: syntheticId,
        savedToSent: saveToSentItems,
        to: toCheck.emails,
        cc: ccCheck.emails,
        bcc: bccCheck.emails,
        subject,
        attachmentsMeta: attCheck.meta
    };
}

async function checkNewInboxMessages(account, options = {}, ctx = {}) {
    const rawSince = Number.parseInt(String(options.sinceUid ?? 0), 10);
    const sinceTs = Number.isInteger(rawSince) && rawSince > 0 ? rawSince : 0;
    const maxMessages = Math.min(Math.max(Number.parseInt(String(options.maxMessages ?? 5), 10) || 5, 1), 10);

    const [folderInfo, listData] = await Promise.all([
        graphRequest(account, '/me/mailFolders/inbox?$select=totalItemCount,unreadItemCount', {}, ctx),
        graphRequest(
            account,
            `/me/mailFolders/inbox/messages?$select=id,subject,from,receivedDateTime,isRead&$orderby=receivedDateTime desc&$top=${maxMessages}`,
            {},
            ctx
        )
    ]);

    const items = Array.isArray(listData?.value) ? listData.value : [];
    const total = Number(folderInfo?.totalItemCount || items.length || 0);
    const unseen = Number(folderInfo?.unreadItemCount || 0);

    if (items.length === 0) {
        return { initialized: sinceTs === 0, latestUid: sinceTs, unseen, total, newMessages: [] };
    }

    const newestTs = Math.max(sinceTs, ...items.map((m) => {
        const t = new Date(m.receivedDateTime || 0).getTime();
        return Number.isFinite(t) ? t : 0;
    }));

    if (sinceTs === 0) {
        return { initialized: true, latestUid: newestTs, unseen, total, newMessages: [] };
    }

    const newMessages = items
        .filter((m) => {
            const t = new Date(m.receivedDateTime || 0).getTime();
            return Number.isFinite(t) && t > sinceTs && !m.isRead;
        })
        .map((m, idx) => formatGraphMessageSummary(m, idx));

    return {
        initialized: false,
        latestUid: newestTs,
        unseen,
        total,
        newMessages
    };
}

async function syncContactsFromMailbox(account, options = {}, ctx = {}) {
    const sentLimit = Math.min(Math.max(Number.parseInt(options.sentLimit, 10) || 50, 5), 100);
    const inboxLimit = Math.min(Math.max(Number.parseInt(options.inboxLimit, 10) || 50, 5), 100);
    const selectFields = 'from,toRecipients,ccRecipients';

    const [sentRes, inboxRes] = await Promise.all([
        graphRequest(account, `/me/mailFolders/sentitems/messages?$select=${selectFields}&$orderby=sentDateTime desc&$top=${sentLimit}`, {}, ctx).catch(() => ({ value: [] })),
        graphRequest(account, `/me/mailFolders/inbox/messages?$select=${selectFields}&$orderby=receivedDateTime desc&$top=${inboxLimit}`, {}, ctx).catch(() => ({ value: [] }))
    ]);

    const agg = new Map();
    const record = (party, direction) => {
        const email = String(party?.emailAddress?.address || '').trim().toLowerCase();
        if (!email || !emailService.isValidEmailAddress(email)) return;
        const name = emailService.sanitizeHeaderValue(party?.emailAddress?.name || '', 120);
        const cur = agg.get(email) || { email, name: '', sentCount: 0, recvCount: 0 };
        if (!cur.name && name && name.toLowerCase() !== email) cur.name = name;
        if (direction === 'sent') cur.sentCount += 1;
        else cur.recvCount += 1;
        agg.set(email, cur);
    };

    const sentMsgs = Array.isArray(sentRes?.value) ? sentRes.value : [];
    for (const m of sentMsgs) {
        for (const r of (m.toRecipients || [])) record(r, 'sent');
        for (const r of (m.ccRecipients || [])) record(r, 'sent');
    }

    const inboxMsgs = Array.isArray(inboxRes?.value) ? inboxRes.value : [];
    for (const m of inboxMsgs) {
        if (m.from) record(m.from, 'recv');
        for (const r of (m.toRecipients || [])) record(r, 'recv');
        for (const r of (m.ccRecipients || [])) record(r, 'recv');
    }

    return {
        harvested: Array.from(agg.values()),
        stats: { sentScanned: sentMsgs.length, inboxScanned: inboxMsgs.length }
    };
}

module.exports = {
    MICROSOFT_GRAPH_SCOPES,
    MICROSOFT_DEFAULT_TENANT,
    signOAuthState,
    verifyOAuthState,
    sanitizeTenantId,
    buildMicrosoftAuthUrl,
    exchangeCodeForTokens,
    refreshMicrosoftTokens,
    fetchMicrosoftProfile,
    ensureValidAccessToken,
    fetchMailboxes,
    testEmailConnections,
    fetchFolderMessagesPage,
    getMessageDetails,
    getMessageAttachment,
    toggleMessageFlag,
    deleteMessage,
    bulkUpdateMessages,
    sendEmail,
    checkNewInboxMessages,
    syncContactsFromMailbox
};

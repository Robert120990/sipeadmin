const crypto = require('crypto');
const dns = require('dns');
const net = require('net');
const { ImapFlow } = require('imapflow');
const PostalMime = require('postal-mime');
const nodemailer = require('nodemailer');
const MailComposer = require('nodemailer/lib/mail-composer');
const { encryptConfigSecret, decryptConfigSecret } = require('../utils/secretCrypto');

const MAX_MESSAGE_BYTES = 50 * 1024 * 1024; // 50 MB
const MAX_ATTACHMENT_PREVIEW_BYTES = 3 * 1024 * 1024; // 3 MB por adjunto individual
const MAX_TOTAL_INLINE_ATTACHMENT_BYTES = Math.floor(2.5 * 1024 * 1024); // 2.5 MB acumulado raw para imágenes CID/inline
const ATTACHMENT_CACHE_TTL_MS = 90 * 1000;
const ATTACHMENT_CACHE_MAX_ENTRIES = 6;
const ATTACHMENT_CACHE_MAX_BYTES = 24 * 1024 * 1024;
const ATTACHMENT_CACHE_TOTAL_MAX_BYTES = 32 * 1024 * 1024;
const attachmentBufferCache = new Map();

const STANDARD_IMAP_PORTS = new Set([143, 993]);
const STANDARD_SMTP_PORTS = new Set([25, 465, 587, 2525]);
const STANDARD_MAIL_PORTS = new Set([25, 143, 465, 587, 993, 2525]);

const MIME_BY_EXTENSION = {
    '.pdf': 'application/pdf',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.doc': 'application/msword',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.xls': 'application/vnd.ms-excel',
    '.csv': 'text/csv',
    '.txt': 'text/plain',
    '.json': 'application/json',
    '.xml': 'application/xml',
    '.html': 'text/html',
    '.htm': 'text/html',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.bmp': 'image/bmp',
    '.svg': 'image/svg+xml',
    '.zip': 'application/zip',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.mp4': 'video/mp4',
    '.webm': 'video/webm'
};

const MAX_ATTACHMENTS_COUNT = 10;
const MAX_TOTAL_ATTACHMENTS_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_INLINE_IMAGES_COUNT = 15;
const MAX_HTML_BODY_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_USER_EMAIL_CONTACTS = 300;

const VALID_TEMPLATE_KEYS = ['general', 'bancos', 'pagos', 'pedidos', 'reporte'];
const ALLOWED_AUTO_REFRESH = new Set([0, 2, 5, 10]);
const ALLOWED_PUSH_INTERVALS = new Set([0, 0.5, 1, 2, 5, 10]);

const PRIORITY_CONTACT_DOMAINS = ['sipesv.com', 'andelsa.com.sv', 'somoscmi.com'];

const PUBLIC_EMAIL_DOMAINS = new Set([
    'gmail.com', 'googlemail.com',
    'outlook.com', 'outlook.es', 'hotmail.com', 'hotmail.es', 'live.com', 'live.com.mx', 'msn.com',
    'yahoo.com', 'yahoo.es', 'ymail.com',
    'icloud.com', 'me.com', 'mac.com',
    'proton.me', 'protonmail.com', 'pm.me',
    'aol.com', 'zoho.com', 'gmx.com', 'yandex.com', 'mail.com'
]);

const MAX_TRUSTED_SENDERS = 200;
const MAX_TRUSTED_DOMAINS = 100;

const DEFAULT_EMAIL_GLOBAL_SETTINGS = {
    defaultImapHost: 'box5644.bluehost.com',
    defaultImapPort: 993,
    defaultImapSecure: true,
    defaultSmtpHost: 'box5644.bluehost.com',
    defaultSmtpPort: 465,
    defaultSmtpSecure: true,
    maxAttachmentMb: 10,
    maxAttachmentsCount: 10,
    allowInlineImages: true,
    defaultSaveToSent: true,
    allowedRecipientDomains: [],
    defaultSignature: '',
    defaultSignatureHtml: ''
};

const DEFAULT_USER_EMAIL_PREFERENCES = {
    saveToSent: true,
    sentFolder: '',
    trashFolder: '',
    inboxLimit: 30,
    autoRefreshMinutes: 0,
    autoIncludeTable: false,
    pushNotifyIncoming: true,
    pushNotifyFailed: true,
    pushSoundEnabled: true,
    pushCheckIntervalMinutes: 1,
    blockUntrustedImages: true,
    blockUntrustedAttachments: true,
    trustInternalDomains: true,
    trustSavedContacts: true,
    trustedSenders: [],
    trustedDomains: []
};

const BLOCKED_EXTENSIONS = new Set([
    '.exe', '.bat', '.cmd', '.sh', '.ps1', '.js', '.mjs', '.cjs',
    '.msi', '.vbs', '.scr', '.com', '.pif', '.jar', '.hta',
    '.html', '.htm', '.svg', '.xhtml', '.lnk', '.iso', '.chm',
    '.dll', '.docm', '.xlsm', '.pptm', '.reg', '.wsf', '.wsh'
]);

const ALLOWED_IMAP_FLAGS = new Set(['\\Seen', '\\Flagged']);
const ALLOWED_BULK_ACTIONS = new Set(['mark_read', 'mark_unread', 'flag', 'unflag', 'delete']);
const EMAIL_REGEX = /^[^\s@<>(),;:"'[\]\\]+@[^\s@<>(),;:"'[\]\\]+\.[^\s@<>(),;:"'[\]\\]{2,}$/;

const IGNORED_CONTACT_TLDS = new Set(['cpm', 'con', 'cmo', 'erp', 'local', 'invalid', 'internal', 'localhost']);
const IGNORED_CONTACT_LOCAL_RE = /^(no[-_.]?reply|donot[-_.]?reply|mailer[-_.]?daemon|postmaster|bounces?|unsubscribe|catchall|daemon|notifications?|newsletter|marketing|auto[-_.]?reply|cpanel|wfbatch|root|webmaster|hostmaster|abuse|feedback|alertas?[-_.]?auto)/i;
const IGNORED_CONTACT_DOMAIN_RE = /(monday\.com|emsend\d*\.com|mktomail\.com|emailinboundprocessing\.com|freshdesk\.com|zendesk\.com|mailchimp\.com|sendgrid\.net|amazonses\.com|hubspot|onmicrosoft\.com|connectab2b\.com|b2bconnecta\.com|marketing-[a-z0-9-]+\.|unsubscribe-)/i;
const GENERIC_DISPLAY_NAME_RE = /^(microsoft\s+outlook|cpanel|mailer|undisclosed|unknown|correo|mail|info|admin|soporte)$/i;

/**
 * Elimina caracteres CR/LF y de control para evitar inyección de encabezados SMTP.
 */
function sanitizeHeaderValue(value, maxLen = 255) {
    return String(value ?? '')
        .replace(/[\r\n\0]+/g, ' ')
        .trim()
        .slice(0, maxLen);
}

/**
 * Sanitiza un nombre de archivo de adjunto (sin rutas ni caracteres de control).
 */
function sanitizeAttachmentFilename(name) {
    const base = String(name || 'adjunto')
        .replace(/[/\\]+/g, '_')
        .replace(/[\r\n\0<>:"|?*]+/g, '_')
        .replace(/\.\.+/g, '.')
        .trim();
    return (base || 'adjunto').slice(0, 180);
}

function resolveAttachmentMimeType(filename = '', rawMime = '') {
    const cleanMime = sanitizeHeaderValue(rawMime || '', 120).toLowerCase();
    if (cleanMime && cleanMime !== 'application/octet-stream' && cleanMime !== 'binary/octet-stream') {
        return cleanMime;
    }
    const lowerName = String(filename || '').toLowerCase();
    const dotIdx = lowerName.lastIndexOf('.');
    const ext = dotIdx >= 0 ? lowerName.slice(dotIdx) : '';
    return MIME_BY_EXTENSION[ext] || cleanMime || 'application/octet-stream';
}

function encryptPassword(plainText) {
    if (!plainText) return '';
    return encryptConfigSecret(String(plainText));
}

function decryptPassword(stored) {
    if (!stored) return '';
    try {
        return decryptConfigSecret(String(stored));
    } catch {
        const err = new Error('No se pudo descifrar la contraseña guardada. Vuelve a guardarla en configuración.');
        err.statusCode = 400;
        throw err;
    }
}

function clampInt(raw, min, max, fallback) {
    const n = Number.parseInt(String(raw ?? ''), 10);
    if (!Number.isInteger(n)) return fallback;
    return Math.min(Math.max(n, min), max);
}

function normalizeDomainList(raw) {
    const items = Array.isArray(raw) ? raw : String(raw ?? '').split(/[,;\s\n]+/);
    const seen = new Set();
    const out = [];
    for (const item of items) {
        const cleaned = String(item || '').trim().toLowerCase().replace(/^@+/, '');
        if (!cleaned) continue;
        if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i.test(cleaned)) {
            continue;
        }
        if (!seen.has(cleaned)) {
            seen.add(cleaned);
            out.push(cleaned);
        }
    }
    return out;
}

function stripHtmlToText(html) {
    let out = String(html ?? '');
    if (!out) return '';
    out = out
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/<(script|style|xml)[\s\S]*?<\/\1>/gi, '')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/(th|td)>/gi, '\t')
        .replace(/<\/tr>/gi, '\n')
        .replace(/<\/(p|div|h[1-6]|li|blockquote|table)>/gi, '\n')
        .replace(/<li[^>]*>/gi, '- ')
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;|&apos;/gi, "'")
        .replace(/&amp;/gi, '&')
        .replace(/\t+\n/g, '\n')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n');
    return out.trim();
}

const decodeHtmlEntitiesForCheck = (raw) => String(raw ?? '')
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex) => {
        const cp = Number.parseInt(hex, 16);
        return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#(\d+);?/g, (_, dec) => {
        const cp = Number.parseInt(dec, 10);
        return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    })
    .replace(/&colon;/gi, ':')
    .replace(/&tab;/gi, '\t')
    .replace(/&newline;/gi, '\n')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&amp;/gi, '&');

const escapeHtmlAttr = (val) => String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

const OUTGOING_ALLOWED_TAGS = new Set([
    'div', 'p', 'span', 'br', 'hr',
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'strong', 'b', 'em', 'i', 'u', 's', 'strike', 'del', 'ins', 'sub', 'sup', 'small', 'mark',
    'blockquote', 'pre', 'code',
    'ul', 'ol', 'li', 'dl', 'dt', 'dd',
    'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'colgroup', 'col', 'caption',
    'a', 'img', 'center', 'font'
]);

const OUTGOING_VOID_TAGS = new Set(['br', 'hr', 'img', 'col']);
const OUTGOING_DROP_CONTENT_TAGS = new Set([
    'script', 'style', 'iframe', 'object', 'embed', 'applet',
    'svg', 'math', 'xml', 'noembed', 'noscript', 'template',
    'title', 'xmp', 'plaintext', 'frame', 'frameset',
    'video', 'audio', 'source', 'animate', 'textarea', 'select'
]);
const OUTGOING_URI_ATTRS = new Set([
    'href', 'src', 'xlink:href', 'formaction', 'background',
    'poster', 'srcset', 'action', 'ping', 'dynsrc', 'lowsrc'
]);
const OUTGOING_GLOBAL_ATTRS = new Set(['style', 'align', 'valign', 'width', 'height', 'dir', 'lang', 'title']);
const OUTGOING_TAG_ATTRS = {
    a: new Set(['href', 'target', 'rel']),
    img: new Set(['src', 'alt', 'width', 'height', 'border']),
    table: new Set(['border', 'cellpadding', 'cellspacing', 'bgcolor', 'width', 'align']),
    thead: new Set(['align', 'valign', 'bgcolor']),
    tbody: new Set(['align', 'valign', 'bgcolor']),
    tfoot: new Set(['align', 'valign', 'bgcolor']),
    tr: new Set(['align', 'valign', 'bgcolor']),
    th: new Set(['colspan', 'rowspan', 'align', 'valign', 'width', 'height', 'bgcolor', 'scope']),
    td: new Set(['colspan', 'rowspan', 'align', 'valign', 'width', 'height', 'bgcolor', 'scope']),
    col: new Set(['span', 'width', 'align', 'valign']),
    colgroup: new Set(['span', 'width', 'align', 'valign']),
    font: new Set(['color', 'size', 'face'])
};
const OUTGOING_ALLOWED_CSS_PROPS = new Set([
    'color', 'background-color', 'background',
    'font', 'font-family', 'font-size', 'font-weight', 'font-style', 'font-variant',
    'line-height', 'letter-spacing', 'word-spacing',
    'text-align', 'text-decoration', 'text-decoration-line', 'text-decoration-color',
    'text-indent', 'text-transform', 'white-space', 'word-break', 'overflow-wrap', 'vertical-align',
    'margin', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
    'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
    'border', 'border-top', 'border-right', 'border-bottom', 'border-left',
    'border-color', 'border-width', 'border-style', 'border-radius', 'border-collapse', 'border-spacing',
    'width', 'min-width', 'max-width', 'height', 'min-height', 'max-height',
    'display', 'list-style', 'list-style-type', 'opacity', 'box-sizing', 'table-layout',
    'overflow', 'overflow-x', 'overflow-y'
]);
const SAFE_DISPLAY_VALUES = new Set([
    'block', 'inline', 'inline-block', 'table', 'table-row', 'table-cell',
    'table-header-group', 'table-row-group', 'table-footer-group',
    'flex', 'inline-flex', 'list-item', 'none'
]);
const SAFE_COLOR_VALUE_RE = /^(?:#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)|hsla?\([^()]{1,40}\)|[a-z]{3,24}|transparent)$/i;

const sanitizeOutgoingInlineStyle = (rawStyle) => {
    const decoded = decodeHtmlEntitiesForCheck(String(rawStyle || ''));
    if (!decoded.trim()) return '';
    const safeDecls = [];
    for (const part of decoded.split(';')) {
        const colonIdx = part.indexOf(':');
        if (colonIdx <= 0) continue;
        const prop = part.slice(0, colonIdx).trim().toLowerCase();
        const val = part.slice(colonIdx + 1).trim();
        if (!prop || !val || !OUTGOING_ALLOWED_CSS_PROPS.has(prop)) continue;
        if (/\\|\/\*|\*\/|@import|expression\s*\(|behavior\s*:|-moz-binding|javascript\s*:|vbscript\s*:|url\s*\(|data\s*:|var\s*\(|[<>{}]/i.test(val)) {
            continue;
        }
        if (prop === 'background' && !SAFE_COLOR_VALUE_RE.test(val)) continue;
        if (prop === 'display' && !SAFE_DISPLAY_VALUES.has(val.toLowerCase())) continue;
        safeDecls.push(`${prop}: ${val}`);
    }
    return safeDecls.join('; ');
};

const isSafeOutgoingUri = (rawVal, attrName) => {
    const decoded = decodeHtmlEntitiesForCheck(String(rawVal || '')).trim();
    if (!decoded) return false;
    const normalizedForScheme = Array.from(decoded)
        .filter((ch) => ch.charCodeAt(0) > 31 && ch !== ' ' && ch !== '\t')
        .join('')
        .toLowerCase();
    if (attrName === 'href') {
        return normalizedForScheme.startsWith('https:')
            || normalizedForScheme.startsWith('http:')
            || normalizedForScheme.startsWith('mailto:');
    }
    if (attrName === 'src') {
        if (normalizedForScheme.startsWith('https:') || normalizedForScheme.startsWith('http:') || normalizedForScheme.startsWith('cid:')) {
            return true;
        }
        return /^data:image\/(?:png|jpeg|jpg|gif|webp);base64,[a-z0-9+/=]+$/i.test(normalizedForScheme);
    }
    return false;
};

const parseTagAttributes = (src, startIdx) => {
    const attrs = [];
    let i = startIdx;
    const len = src.length;
    let selfClosing = false;
    let abortedAtLt = false;

    while (i < len) {
        while (i < len && (src[i] === ' ' || src[i] === '\t' || src[i] === '\r' || src[i] === '\n' || src[i] === '/')) {
            if (src[i] === '/' && src[i + 1] === '>') selfClosing = true;
            i += 1;
        }
        if (i >= len) break;
        if (src[i] === '>') { i += 1; break; }
        if (src[i] === '<') { abortedAtLt = true; break; }

        const nameStart = i;
        while (i < len && !/[\s=/>"'<]/.test(src[i])) i += 1;
        const rawName = src.slice(nameStart, i);
        if (!rawName) { i += 1; continue; }

        while (i < len && (src[i] === ' ' || src[i] === '\t' || src[i] === '\r' || src[i] === '\n')) i += 1;
        let value = '';
        if (i < len && src[i] === '=') {
            i += 1;
            while (i < len && (src[i] === ' ' || src[i] === '\t' || src[i] === '\r' || src[i] === '\n')) i += 1;
            if (i < len && (src[i] === '"' || src[i] === "'")) {
                const quote = src[i];
                i += 1;
                const valStart = i;
                while (i < len && src[i] !== quote) i += 1;
                value = src.slice(valStart, i);
                if (i < len && src[i] === quote) i += 1;
            } else {
                const valStart = i;
                while (i < len && !/[\s><]/.test(src[i])) i += 1;
                value = src.slice(valStart, i);
            }
        }
        attrs.push({ name: rawName.toLowerCase(), value });
    }
    return { attrs, nextIndex: i, selfClosing, abortedAtLt };
};

const runOutgoingHtmlSanitizerPass = (rawHtml) => {
    const src = String(rawHtml ?? '');
    const len = src.length;
    const out = [];
    const dropStack = [];
    let i = 0;

    while (i < len) {
        const lt = src.indexOf('<', i);
        if (lt === -1) {
            if (dropStack.length === 0) out.push(src.slice(i));
            break;
        }
        if (lt > i && dropStack.length === 0) out.push(src.slice(i, lt));

        if (src.startsWith('<!--', lt)) {
            const endComment = src.indexOf('-->', lt + 4);
            i = endComment === -1 ? len : endComment + 3;
            continue;
        }
        if (src[lt + 1] === '!' || src[lt + 1] === '?') {
            const gt = src.indexOf('>', lt + 2);
            i = gt === -1 ? len : gt + 1;
            continue;
        }
        if (src[lt + 1] === '/') {
            let p = lt + 2;
            while (p < len && /\s/.test(src[p])) p += 1;
            const nameStart = p;
            while (p < len && /[a-zA-Z0-9:-]/.test(src[p])) p += 1;
            const closeName = src.slice(nameStart, p).toLowerCase();
            const gt = src.indexOf('>', p);
            i = gt === -1 ? len : gt + 1;
            if (dropStack.length > 0) {
                const matchIdx = dropStack.lastIndexOf(closeName);
                if (matchIdx >= 0) dropStack.length = matchIdx;
                continue;
            }
            if (closeName && OUTGOING_ALLOWED_TAGS.has(closeName) && !OUTGOING_VOID_TAGS.has(closeName)) {
                out.push(`</${closeName}>`);
            }
            continue;
        }

        let p = lt + 1;
        const nameStart = p;
        while (p < len && /[a-zA-Z0-9:-]/.test(src[p])) p += 1;
        const tagName = src.slice(nameStart, p).toLowerCase();
        if (!tagName) {
            if (dropStack.length === 0) out.push('&lt;');
            i = lt + 1;
            continue;
        }

        const parsed = parseTagAttributes(src, p);
        if (parsed.abortedAtLt) {
            if (dropStack.length === 0) out.push('&lt;');
            i = lt + 1;
            continue;
        }
        i = parsed.nextIndex;

        if (dropStack.length > 0) {
            if (OUTGOING_DROP_CONTENT_TAGS.has(tagName) && !parsed.selfClosing && !OUTGOING_VOID_TAGS.has(tagName)) {
                dropStack.push(tagName);
            }
            continue;
        }
        if (OUTGOING_DROP_CONTENT_TAGS.has(tagName)) {
            if (!parsed.selfClosing && !OUTGOING_VOID_TAGS.has(tagName)) dropStack.push(tagName);
            continue;
        }
        if (!OUTGOING_ALLOWED_TAGS.has(tagName)) continue;

        const tagAllowedAttrs = OUTGOING_TAG_ATTRS[tagName];
        const emittedAttrs = [];
        const seenAttrNames = new Set();
        let hasHref = false;
        let hasTargetBlank = false;
        let hasRel = false;

        for (const attr of parsed.attrs) {
            const name = attr.name;
            if (!name || seenAttrNames.has(name) || name.startsWith('on')) continue;

            if (OUTGOING_URI_ATTRS.has(name)) {
                if (!tagAllowedAttrs?.has(name) || !isSafeOutgoingUri(attr.value, name)) continue;
                seenAttrNames.add(name);
                if (name === 'href') hasHref = true;
                emittedAttrs.push(`${name}="${escapeHtmlAttr(attr.value.trim())}"`);
                continue;
            }
            if (!OUTGOING_GLOBAL_ATTRS.has(name) && !tagAllowedAttrs?.has(name)) continue;

            if (name === 'style') {
                const cleanStyle = sanitizeOutgoingInlineStyle(attr.value);
                if (cleanStyle) {
                    seenAttrNames.add('style');
                    emittedAttrs.push(`style="${escapeHtmlAttr(cleanStyle)}"`);
                }
                continue;
            }
            if (name === 'target') {
                if (String(attr.value || '').trim().toLowerCase() === '_blank') {
                    seenAttrNames.add('target');
                    hasTargetBlank = true;
                    emittedAttrs.push('target="_blank"');
                }
                continue;
            }
            if (name === 'rel') {
                seenAttrNames.add('rel');
                hasRel = true;
                emittedAttrs.push('rel="noopener noreferrer"');
                continue;
            }
            seenAttrNames.add(name);
            emittedAttrs.push(`${name}="${escapeHtmlAttr(attr.value)}"`);
        }

        if (tagName === 'a' && hasHref && (hasTargetBlank || !hasRel) && !hasRel) {
            emittedAttrs.push('rel="noopener noreferrer"');
        }
        const attrStr = emittedAttrs.length > 0 ? ` ${emittedAttrs.join(' ')}` : '';
        out.push(`<${tagName}${attrStr}>`);
    }
    return out.join('').trim();
};

function sanitizeOutgoingEmailHtml(rawHtml) {
    if (!rawHtml) return '';
    let clean = String(rawHtml);
    let prev;
    let guard = 0;
    do {
        prev = clean;
        guard += 1;
        clean = runOutgoingHtmlSanitizerPass(clean);
    } while (clean !== prev && guard < 4);
    return clean;
}

function normalizeEmailGlobalSettings(raw = {}) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const defaultImapHost = sanitizeHeaderValue(src.defaultImapHost || DEFAULT_EMAIL_GLOBAL_SETTINGS.defaultImapHost, 150) || DEFAULT_EMAIL_GLOBAL_SETTINGS.defaultImapHost;
    const defaultSmtpHost = sanitizeHeaderValue(src.defaultSmtpHost || DEFAULT_EMAIL_GLOBAL_SETTINGS.defaultSmtpHost, 150) || DEFAULT_EMAIL_GLOBAL_SETTINGS.defaultSmtpHost;
    const defaultSignatureHtml = src.defaultSignatureHtml
        ? sanitizeOutgoingEmailHtml(String(src.defaultSignatureHtml)).slice(0, 10000)
        : '';
    const defaultSignature = String(src.defaultSignature || '').slice(0, 2000)
        || (defaultSignatureHtml ? stripHtmlToText(defaultSignatureHtml).slice(0, 2000) : '');

    return {
        defaultImapHost,
        defaultImapPort: clampInt(src.defaultImapPort, 1, 65535, DEFAULT_EMAIL_GLOBAL_SETTINGS.defaultImapPort),
        defaultImapSecure: src.defaultImapSecure !== false && src.defaultImapSecure !== 0 && src.defaultImapSecure !== '0',
        defaultSmtpHost,
        defaultSmtpPort: clampInt(src.defaultSmtpPort, 1, 65535, DEFAULT_EMAIL_GLOBAL_SETTINGS.defaultSmtpPort),
        defaultSmtpSecure: src.defaultSmtpSecure !== false && src.defaultSmtpSecure !== 0 && src.defaultSmtpSecure !== '0',
        maxAttachmentMb: clampInt(src.maxAttachmentMb, 1, 10, DEFAULT_EMAIL_GLOBAL_SETTINGS.maxAttachmentMb),
        maxAttachmentsCount: clampInt(src.maxAttachmentsCount, 1, 10, DEFAULT_EMAIL_GLOBAL_SETTINGS.maxAttachmentsCount),
        allowInlineImages: src.allowInlineImages !== false && src.allowInlineImages !== 0 && src.allowInlineImages !== '0',
        defaultSaveToSent: src.defaultSaveToSent !== false && src.defaultSaveToSent !== 0 && src.defaultSaveToSent !== '0',
        allowedRecipientDomains: normalizeDomainList(src.allowedRecipientDomains),
        defaultSignature,
        defaultSignatureHtml
    };
}

function normalizeTrustedSendersList(raw) {
    const items = Array.isArray(raw) ? raw : String(raw ?? '').split(/[,;\s\n]+/);
    const seen = new Set();
    const out = [];
    for (const item of items) {
        const cleaned = String(item || '').trim().toLowerCase().replace(/^<|>$/g, '');
        if (!cleaned || !EMAIL_REGEX.test(cleaned) || cleaned.length > 254) continue;
        if (!seen.has(cleaned)) {
            seen.add(cleaned);
            out.push(cleaned);
            if (out.length >= MAX_TRUSTED_SENDERS) break;
        }
    }
    return out;
}

function isPublicEmailDomain(rawDomain) {
    const clean = String(rawDomain || '').trim().toLowerCase().replace(/^@+/, '');
    return Boolean(clean && PUBLIC_EMAIL_DOMAINS.has(clean));
}

function extractEmailDomain(rawEmail) {
    const clean = String(rawEmail || '').trim().toLowerCase();
    const match = clean.match(/<([^<>@\s]+@[^<>@\s]+)>/);
    const addr = match ? match[1] : clean;
    const at = addr.lastIndexOf('@');
    if (at <= 0 || at === addr.length - 1) return '';
    return addr.slice(at + 1);
}

function normalizeEmailAddressValue(rawEmail) {
    if (rawEmail && typeof rawEmail === 'object') {
        return normalizeEmailAddressValue(rawEmail.address || rawEmail.email || '');
    }
    const clean = String(rawEmail || '').trim().toLowerCase();
    const match = clean.match(/<([^<>@\s]+@[^<>@\s]+)>/);
    const addr = (match ? match[1] : clean).trim();
    return EMAIL_REGEX.test(addr) ? addr : '';
}

function domainMatchesTarget(senderDomain, targetDomain) {
    if (!senderDomain || !targetDomain) return false;
    return senderDomain === targetDomain || senderDomain.endsWith(`.${targetDomain}`);
}

function evaluateSenderTrust({
    senderEmail = '',
    accountEmail = '',
    preferences = {},
    contacts = [],
    isOutgoing = false
} = {}) {
    const prefs = normalizeUserEmailPreferences(preferences);
    const normalizedSender = normalizeEmailAddressValue(senderEmail);
    const normalizedAccount = normalizeEmailAddressValue(accountEmail);
    const senderDomain = extractEmailDomain(normalizedSender);
    const accountDomain = extractEmailDomain(normalizedAccount);
    const isPublicDomain = isPublicEmailDomain(senderDomain);

    if (isOutgoing || (normalizedSender && normalizedAccount && normalizedSender === normalizedAccount)) {
        return {
            trusted: true,
            reason: 'own_account',
            reasonLabel: 'Tu propia cuenta / Enviados',
            senderEmail: normalizedSender,
            senderDomain,
            isPublicDomain
        };
    }

    if (!normalizedSender) {
        return {
            trusted: false,
            reason: 'unknown_sender',
            reasonLabel: 'Remitente no identificado',
            senderEmail: '',
            senderDomain: '',
            isPublicDomain: false
        };
    }

    if (prefs.trustedSenders.includes(normalizedSender)) {
        return {
            trusted: true,
            reason: 'trusted_sender',
            reasonLabel: 'Remitente seguro configurado',
            senderEmail: normalizedSender,
            senderDomain,
            isPublicDomain
        };
    }

    if (senderDomain && prefs.trustedDomains.some((d) => domainMatchesTarget(senderDomain, d))) {
        return {
            trusted: true,
            reason: 'trusted_domain',
            reasonLabel: 'Dominio seguro configurado',
            senderEmail: normalizedSender,
            senderDomain,
            isPublicDomain
        };
    }

    if (prefs.trustInternalDomains !== false && senderDomain) {
        const internalList = [...PRIORITY_CONTACT_DOMAINS];
        if (accountDomain && !isPublicEmailDomain(accountDomain) && !internalList.includes(accountDomain)) {
            internalList.push(accountDomain);
        }
        if (internalList.some((d) => domainMatchesTarget(senderDomain, d))) {
            return {
                trusted: true,
                reason: 'internal_domain',
                reasonLabel: 'Dominio corporativo confiable',
                senderEmail: normalizedSender,
                senderDomain,
                isPublicDomain
            };
        }
    }

    if (prefs.trustSavedContacts !== false && Array.isArray(contacts) && contacts.length > 0) {
        const inContacts = contacts.some((c) => normalizeEmailAddressValue(c?.email || c) === normalizedSender);
        if (inContacts) {
            return {
                trusted: true,
                reason: 'saved_contact',
                reasonLabel: 'Contacto guardado en tu libreta',
                senderEmail: normalizedSender,
                senderDomain,
                isPublicDomain
            };
        }
    }

    return {
        trusted: false,
        reason: 'untrusted',
        reasonLabel: 'Remitente externo no configurado como seguro',
        senderEmail: normalizedSender,
        senderDomain,
        isPublicDomain
    };
}

function normalizeUserEmailPreferences(raw = {}) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const parsedRefresh = Number.parseInt(String(src.autoRefreshMinutes ?? 0), 10);
    const parsedPushInterval = src.pushCheckIntervalMinutes === undefined || src.pushCheckIntervalMinutes === null
        ? DEFAULT_USER_EMAIL_PREFERENCES.pushCheckIntervalMinutes
        : Number(src.pushCheckIntervalMinutes);
    return {
        saveToSent: src.saveToSent !== false && src.saveToSent !== 0 && src.saveToSent !== '0',
        sentFolder: sanitizeHeaderValue(src.sentFolder || '', 120),
        trashFolder: sanitizeHeaderValue(src.trashFolder || '', 120),
        inboxLimit: clampInt(src.inboxLimit, 10, 50, DEFAULT_USER_EMAIL_PREFERENCES.inboxLimit),
        autoRefreshMinutes: ALLOWED_AUTO_REFRESH.has(parsedRefresh) ? parsedRefresh : 0,
        autoIncludeTable: Boolean(src.autoIncludeTable),
        pushNotifyIncoming: src.pushNotifyIncoming !== false && src.pushNotifyIncoming !== 0 && src.pushNotifyIncoming !== '0',
        pushNotifyFailed: src.pushNotifyFailed !== false && src.pushNotifyFailed !== 0 && src.pushNotifyFailed !== '0',
        pushSoundEnabled: src.pushSoundEnabled !== false && src.pushSoundEnabled !== 0 && src.pushSoundEnabled !== '0',
        pushCheckIntervalMinutes: ALLOWED_PUSH_INTERVALS.has(parsedPushInterval)
            ? parsedPushInterval
            : DEFAULT_USER_EMAIL_PREFERENCES.pushCheckIntervalMinutes,
        blockUntrustedImages: src.blockUntrustedImages !== false && src.blockUntrustedImages !== 0 && src.blockUntrustedImages !== '0',
        blockUntrustedAttachments: src.blockUntrustedAttachments !== false && src.blockUntrustedAttachments !== 0 && src.blockUntrustedAttachments !== '0',
        trustInternalDomains: src.trustInternalDomains !== false && src.trustInternalDomains !== 0 && src.trustInternalDomains !== '0',
        trustSavedContacts: src.trustSavedContacts !== false && src.trustSavedContacts !== 0 && src.trustSavedContacts !== '0',
        trustedSenders: normalizeTrustedSendersList(src.trustedSenders),
        trustedDomains: normalizeDomainList(src.trustedDomains).filter((d) => !isPublicEmailDomain(d)).slice(0, MAX_TRUSTED_DOMAINS)
    };
}

function normalizeUserEmailTemplates(raw = {}) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const result = {};
    for (const key of VALID_TEMPLATE_KEYS) {
        const entry = src[key];
        if (!entry || typeof entry !== 'object') continue;
        const formats = Array.isArray(entry.defaultFormats)
            ? entry.defaultFormats.map((f) => String(f || '').trim().toLowerCase()).filter((f) => ['pdf', 'xlsx', 'word', 'csv'].includes(f))
            : [];
        result[key] = {
            to: sanitizeHeaderValue(entry.to || '', 500),
            cc: sanitizeHeaderValue(entry.cc || '', 500),
            bcc: sanitizeHeaderValue(entry.bcc || '', 500),
            subject: sanitizeHeaderValue(entry.subject || '', 255),
            body: String(entry.body || '').slice(0, 8000),
            defaultFormats: Array.from(new Set(formats)),
            includeTable: typeof entry.includeTable === 'boolean' ? entry.includeTable : undefined
        };
    }
    return result;
}

function isValidEmailAddress(email) {
    return typeof email === 'string' && email.length <= 254 && EMAIL_REGEX.test(email.trim());
}

function isPriorityContactDomain(email, priorityDomains = PRIORITY_CONTACT_DOMAINS) {
    const clean = String(email || '').trim().toLowerCase();
    const at = clean.lastIndexOf('@');
    if (at <= 0) return false;
    const domain = clean.slice(at + 1);
    return (Array.isArray(priorityDomains) ? priorityDomains : PRIORITY_CONTACT_DOMAINS).some((d) => {
        const target = String(d || '').trim().toLowerCase();
        return target && (domain === target || domain.endsWith(`.${target}`));
    });
}

function shouldIgnoreHarvestedContact(rawEmail, ownEmail = '') {
    const email = String(rawEmail || '').trim().toLowerCase();
    if (!email || !isValidEmailAddress(email)) return true;
    if (ownEmail && email === String(ownEmail).trim().toLowerCase()) return true;
    if (/['"\s<>()[\]\\,;]/.test(email)) return true;
    const at = email.lastIndexOf('@');
    const local = email.slice(0, at);
    const domain = email.slice(at + 1);
    if (!local || !domain || !domain.includes('.')) return true;
    const tld = domain.slice(domain.lastIndexOf('.') + 1);
    if (IGNORED_CONTACT_TLDS.has(tld)) return true;
    if (local.length < 3 || /^\d+$/.test(local)) return true;
    if (IGNORED_CONTACT_LOCAL_RE.test(local)) return true;
    if (IGNORED_CONTACT_DOMAIN_RE.test(domain)) return true;
    if (local.length >= 28 && /[0-9a-f_-]{18,}/i.test(local)) return true;
    if (local.includes('=') || /^pulse_|_pulse_|^\d+_/.test(local)) return true;
    return false;
}

function inferContactCategory(rawEmail) {
    const email = String(rawEmail || '').trim().toLowerCase();
    const at = email.lastIndexOf('@');
    if (at <= 0) return 'Proveedor';
    const local = email.slice(0, at);
    const domain = email.slice(at + 1);
    if (domain === 'sipesv.com' || domain.endsWith('.sipesv.com')) {
        if (/^(facturacion|contabilidad|cobros|pagos)/i.test(local)) return 'Facturación';
        return 'SIPE';
    }
    if (domain === 'andelsa.com.sv') {
        return /^(facturacion|contabilidad)/i.test(local) ? 'Facturación' : 'Interno';
    }
    if (domain === 'somoscmi.com' || domain.endsWith('.somoscmi.com')) return 'CMI';
    if (/(mh\.gob\.sv|infile\.com|facturasdigital\.com|facturaelectronica\.uno)$/i.test(domain)) return 'Facturación';
    if (/(davivienda|agricola|bac|cuscatlan|promerica|hipotecario|azul)/i.test(domain)) return 'Bancos';
    if (/(pumaenergy|shell|uno|texaco)/i.test(domain)) return 'Combustible';
    if (/scyasoc\.com$/i.test(domain)) return 'Seguros';
    return 'Externo';
}

function formatFallbackContactName(rawEmail) {
    const email = String(rawEmail || '').trim().toLowerCase();
    const at = email.indexOf('@');
    if (at <= 0) return email;
    const local = email.slice(0, at);
    const domain = email.slice(at + 1);
    const knownSipeLabels = {
        almacenamiento: 'Cuarto Frío San Martín',
        contabilidad: 'Contabilidad SIPE',
        facturacion: 'Facturación SIPE',
        oficinacentral: 'Oficina Central SIPE',
        atencionalcliente: 'Atención al Cliente SIPE',
        info: 'Info SIPE',
        soporte: 'Soporte SIPE',
        pumaeldesvio: 'Puma El Desvío',
        pumasanmartin2: 'Puma San Martín 2',
        pumachalchuapa: 'Puma Chalchuapa',
        pumamiraflores: 'Puma Miraflores',
        pumacostadelsol: 'Puma Costa del Sol',
        shellchalchuapa: 'Shell Chalchuapa',
        shellpoliedro: 'Shell Poliedro',
        shell14avenida: 'Shell 14 Avenida',
        shellzurita: 'Shell Zurita'
    };
    if (domain === 'sipesv.com' && knownSipeLabels[local]) return knownSipeLabels[local];
    return local
        .replace(/[._-]+/g, ' ')
        .replace(/(\D)(\d+)$/, '$1 $2')
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ')
        .slice(0, 120) || email;
}

const levenshteinDistance = (a, b) => {
    const s = String(a || '');
    const t = String(b || '');
    if (s === t) return 0;
    if (!s.length) return t.length;
    if (!t.length) return s.length;
    const prev = Array.from({ length: t.length + 1 }, (_, i) => i);
    const curr = new Array(t.length + 1);
    for (let i = 1; i <= s.length; i += 1) {
        curr[0] = i;
        for (let j = 1; j <= t.length; j += 1) {
            const cost = s[i - 1] === t[j - 1] ? 0 : 1;
            curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
        }
        for (let j = 0; j <= t.length; j += 1) prev[j] = curr[j];
    }
    return prev[t.length];
};

function normalizeUserEmailContacts(raw = []) {
    if (!Array.isArray(raw)) return [];
    const seen = new Set();
    const out = [];
    for (const item of raw) {
        if (out.length >= MAX_USER_EMAIL_CONTACTS) break;
        if (!item || typeof item !== 'object') continue;
        const email = sanitizeHeaderValue(item.email || '', 254).trim();
        if (!isValidEmailAddress(email)) continue;
        const dedupKey = email.toLowerCase();
        if (seen.has(dedupKey)) continue;
        seen.add(dedupKey);
        out.push({
            id: sanitizeHeaderValue(item.id || crypto.randomUUID(), 64),
            name: sanitizeHeaderValue(item.name || email, 120),
            email,
            category: sanitizeHeaderValue(item.category || 'Externo', 40),
            notes: sanitizeHeaderValue(item.notes || '', 200)
        });
    }
    return out;
}

function mergeHarvestedContacts(existingContacts = [], harvested = [], options = {}) {
    const maxContacts = Math.min(MAX_USER_EMAIL_CONTACTS, Math.max(10, Number(options.maxContacts) || MAX_USER_EMAIL_CONTACTS));
    const priorityDomains = Array.isArray(options.priorityDomains) && options.priorityDomains.length > 0
        ? options.priorityDomains
        : PRIORITY_CONTACT_DOMAINS;

    const normalizedExisting = normalizeUserEmailContacts(existingContacts);
    const byEmail = new Map();
    const scoreMap = new Map();

    normalizedExisting.forEach((c, idx) => {
        const key = c.email.toLowerCase();
        byEmail.set(key, { ...c });
        scoreMap.set(key, {
            isPriority: isPriorityContactDomain(key, priorityDomains) ? 1 : 0,
            weight: 10000 - idx
        });
    });

    let addedCount = 0;
    let updatedCount = 0;

    for (const item of (Array.isArray(harvested) ? harvested : [])) {
        if (!item || !item.email) continue;
        const cleanEmail = sanitizeHeaderValue(item.email, 254).trim().toLowerCase();
        if (shouldIgnoreHarvestedContact(cleanEmail, options.ownEmail || '')) continue;

        const cleanName = sanitizeHeaderValue(item.name || '', 120).trim();
        const bestName = (cleanName && cleanName.toLowerCase() !== cleanEmail && !GENERIC_DISPLAY_NAME_RE.test(cleanName))
            ? cleanName
            : formatFallbackContactName(cleanEmail);
        const category = sanitizeHeaderValue(item.category || inferContactCategory(cleanEmail), 40);
        const notes = sanitizeHeaderValue(item.notes || '', 200);
        const freqWeight = (Number(item.sentCount) || 0) * 3 + (Number(item.recvCount) || 0);

        if (byEmail.has(cleanEmail)) {
            const curr = byEmail.get(cleanEmail);
            let changed = false;
            if ((!curr.name || curr.name.toLowerCase() === cleanEmail) && bestName && bestName.toLowerCase() !== cleanEmail) {
                curr.name = bestName;
                changed = true;
            }
            if (!curr.notes && notes) {
                curr.notes = notes;
                changed = true;
            }
            if (changed) updatedCount += 1;
            const prevScore = scoreMap.get(cleanEmail);
            if (prevScore) prevScore.weight = Math.max(prevScore.weight, freqWeight);
        } else {
            byEmail.set(cleanEmail, {
                id: crypto.randomUUID(),
                name: bestName,
                email: cleanEmail,
                category,
                notes
            });
            scoreMap.set(cleanEmail, {
                isPriority: isPriorityContactDomain(cleanEmail, priorityDomains) ? 1 : 0,
                weight: freqWeight
            });
            addedCount += 1;
        }
    }

    const sorted = Array.from(byEmail.values()).sort((a, b) => {
        const sa = scoreMap.get(a.email.toLowerCase()) || { isPriority: 0, weight: 0 };
        const sb = scoreMap.get(b.email.toLowerCase()) || { isPriority: 0, weight: 0 };
        if (sb.isPriority !== sa.isPriority) return sb.isPriority - sa.isPriority;
        if (sb.weight !== sa.weight) return sb.weight - sa.weight;
        return a.name.localeCompare(b.name, 'es');
    });

    const contacts = sorted.slice(0, maxContacts);
    return {
        contacts,
        addedCount,
        updatedCount,
        totalCount: contacts.length,
        priorityCount: contacts.filter((c) => isPriorityContactDomain(c.email, priorityDomains)).length
    };
}

const isPrivateOrReservedIpv4 = (ip) => {
    const octets = ip.split('.').map(Number);
    if (octets.length !== 4 || octets.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;
    const [a, b, c] = octets;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a === 198 && b === 51 && c === 100) return true;
    if (a === 203 && b === 0 && c === 113) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
};

const expandIpv6Groups = (rawIp) => {
    const lower = String(rawIp || '').toLowerCase().split('%')[0];
    if (!lower.includes(':')) return null;
    let normalized = lower;
    const lastColon = lower.lastIndexOf(':');
    const tail = lower.slice(lastColon + 1);
    if (tail.includes('.')) {
        const octets = tail.split('.').map(Number);
        if (octets.length !== 4 || octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
        normalized = `${lower.slice(0, lastColon + 1)}${((octets[0] << 8) | octets[1]).toString(16)}:${((octets[2] << 8) | octets[3]).toString(16)}`;
    }
    const halves = normalized.split('::');
    if (halves.length > 2) return null;
    const left = halves[0] ? halves[0].split(':') : [];
    const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
    const missing = halves.length === 2 ? (8 - (left.length + right.length)) : 0;
    if (missing < 0 || (halves.length === 1 && left.length !== 8)) return null;
    const full = [...left, ...Array(missing).fill('0'), ...right];
    if (full.length !== 8) return null;
    const nums = full.map((g) => (/^[0-9a-f]{1,4}$/.test(g) ? Number.parseInt(g, 16) : Number.NaN));
    return nums.some((n) => Number.isNaN(n)) ? null : nums;
};

const groupsToIpv4 = (hi, lo) => `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;

const isPrivateOrReservedIpv6 = (ip) => {
    const groups = expandIpv6Groups(ip);
    if (!groups) return true;
    if (groups.slice(0, 7).every((g) => g === 0) && (groups[7] === 0 || groups[7] === 1)) return true;
    if (groups.slice(0, 5).every((g) => g === 0) && groups[5] === 0xffff) {
        return isPrivateOrReservedIpv4(groupsToIpv4(groups[6], groups[7]));
    }
    if (groups.slice(0, 4).every((g) => g === 0) && groups[4] === 0xffff && groups[5] === 0) return true;
    if (groups.slice(0, 6).every((g) => g === 0) && (groups[6] !== 0 || groups[7] > 1)) {
        return isPrivateOrReservedIpv4(groupsToIpv4(groups[6], groups[7]));
    }
    if (groups[0] === 0x0064 && groups[1] === 0xff9b && groups.slice(2, 6).every((g) => g === 0)) {
        return isPrivateOrReservedIpv4(groupsToIpv4(groups[6], groups[7]));
    }
    if (groups[0] === 0x0064 && groups[1] === 0xff9b && groups[2] === 0x0001) return true;
    if (groups[0] === 0x2002) return isPrivateOrReservedIpv4(groupsToIpv4(groups[1], groups[2]));
    if (groups[0] === 0x0100 && groups[1] === 0 && groups[2] === 0 && groups[3] === 0) return true;
    if (groups[0] === 0x2001 && groups[1] === 0x0000) return true;
    if (groups[0] === 0x2001 && groups[1] === 0x0002 && groups[2] === 0x0000) return true;
    if (groups[0] === 0x2001 && ((groups[1] & 0xfff0) === 0x0010 || (groups[1] & 0xfff0) === 0x0020)) return true;
    const first = groups[0];
    if ((first & 0xfe00) === 0xfc00) return true;
    if ((first & 0xffc0) === 0xfe80 || (first & 0xffc0) === 0xfec0) return true;
    if ((first & 0xff00) === 0xff00) return true;
    if (groups[0] === 0x2001 && groups[1] === 0x0db8) return true;
    return false;
};

const isPrivateIp = (ip) => {
    const ipType = net.isIP(ip);
    if (ipType === 4) return isPrivateOrReservedIpv4(ip);
    if (ipType === 6) return isPrivateOrReservedIpv6(ip);
    return true;
};

function validateMailHost(rawHost) {
    const host = String(rawHost ?? '').trim();
    if (!host) return { valid: false, error: 'El servidor de correo (host) es obligatorio.' };
    if (host.length > 253) return { valid: false, error: 'El servidor de correo excede la longitud permitida.' };
    if (/[\s\r\n\0/\\@?#'"]/.test(host) || /^[a-z]+:\/\//i.test(host)) {
        return { valid: false, error: 'El servidor de correo debe ser un nombre de dominio o IP válida sin esquemas ni rutas.' };
    }
    const allowPrivate = process.env.ALLOW_PRIVATE_MAIL_HOST === 'true';
    const lower = host.toLowerCase();
    const ipType = net.isIP(host);
    if (!allowPrivate) {
        if (lower === 'localhost' || lower.endsWith('.localhost') || lower.endsWith('.local') || lower.endsWith('.internal')) {
            return { valid: false, error: 'No se permiten servidores de correo locales o internos.' };
        }
        if (ipType !== 0 && isPrivateIp(host)) {
            return { valid: false, error: 'No se permiten direcciones IP privadas, loopback o reservadas para correo.' };
        }
    }
    if (ipType === 0) {
        if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/i.test(host)) {
            return { valid: false, error: 'Formato de servidor de correo inválido.' };
        }
        const labels = lower.split('.');
        const isNumericOrHexLabel = (lbl) => /^(?:0x[0-9a-f]+|\d+)$/i.test(lbl);
        if (labels.every(isNumericOrHexLabel) || /^\d+$/.test(labels[labels.length - 1])) {
            return { valid: false, error: 'Formato de servidor de correo inválido (IP numérica u ofuscada no permitida).' };
        }
        if (!allowPrivate && labels.length < 2) {
            return { valid: false, error: 'El servidor de correo debe ser un nombre de dominio completo (FQDN) o una dirección IP pública.' };
        }
    }
    return { valid: true, host };
}

async function resolveSafeMailHostTarget(rawHost, deps = {}) {
    const syntax = validateMailHost(rawHost);
    if (!syntax.valid) {
        const err = new Error(syntax.error);
        err.statusCode = 400;
        throw err;
    }
    const allowPrivate = process.env.ALLOW_PRIVATE_MAIL_HOST === 'true';
    if (allowPrivate || net.isIP(syntax.host) !== 0) {
        return { host: syntax.host, pinnedIp: null };
    }
    const lookupFn = deps.lookup || ((h, opts) => dns.promises.lookup(h, opts));
    let addresses = [];
    try {
        addresses = await lookupFn(syntax.host, { all: true });
    } catch {
        const err = new Error(`No se pudo resolver el servidor de correo "${syntax.host}".`);
        err.statusCode = 400;
        throw err;
    }
    if (!Array.isArray(addresses) || addresses.length === 0) {
        const err = new Error(`El servidor de correo "${syntax.host}" no tiene registros DNS válidos.`);
        err.statusCode = 400;
        throw err;
    }
    for (const entry of addresses) {
        if (isPrivateIp(entry.address)) {
            const err = new Error(`El servidor "${syntax.host}" resuelve a una dirección IP interna no permitida.`);
            err.statusCode = 400;
            throw err;
        }
    }
    const preferredV4 = addresses.find((a) => net.isIP(a.address) === 4);
    return { host: syntax.host, pinnedIp: (preferredV4 || addresses[0])?.address || null };
}

function validatePort(rawPort, fallback, protocol = null) {
    if (rawPort === undefined || rawPort === null || rawPort === '') return fallback;
    const n = Number.parseInt(String(rawPort), 10);
    if (!Number.isInteger(n) || n < 1 || n > 65535) {
        const err = new Error(`Puerto inválido (${rawPort}). Debe estar entre 1 y 65535.`);
        err.statusCode = 400;
        throw err;
    }
    if (process.env.ALLOW_NONSTANDARD_MAIL_PORTS !== 'true') {
        const proto = String(protocol || '').toLowerCase();
        let allowed = STANDARD_MAIL_PORTS;
        if (proto === 'imap' || (!proto && (fallback === 993 || fallback === 143))) allowed = STANDARD_IMAP_PORTS;
        else if (proto === 'smtp' || (!proto && (fallback === 465 || fallback === 587 || fallback === 25 || fallback === 2525))) allowed = STANDARD_SMTP_PORTS;
        if (!allowed.has(n)) {
            const err = new Error(`Puerto no permitido (${n}). Usa un puerto estándar de correo (${Array.from(allowed).join(', ')}).`);
            err.statusCode = 400;
            throw err;
        }
    }
    return n;
}

function extractEmailsFromSegment(rawSegment) {
    const cleaned = sanitizeHeaderValue(rawSegment, 500);
    if (!cleaned) return [];
    if (cleaned.includes('<') && cleaned.includes('>')) {
        const bracketMatches = Array.from(cleaned.matchAll(/<([^<>]+)>/g))
            .map((m) => sanitizeHeaderValue(m[1], 254))
            .filter(Boolean);
        if (bracketMatches.length > 0) return bracketMatches;
    }
    if (/\s/.test(cleaned)) {
        const spaceTokens = cleaned.split(/\s+/).filter(Boolean);
        if (spaceTokens.length > 1 && spaceTokens.every((tok) => tok.includes('@'))) {
            return spaceTokens.map((tok) => sanitizeHeaderValue(tok, 254)).filter(Boolean);
        }
    }
    return [sanitizeHeaderValue(cleaned, 254)].filter(Boolean);
}

function parseEmailList(raw, { required = false, fieldLabel = 'destinatario' } = {}) {
    if (raw === undefined || raw === null || raw === '') {
        return required
            ? { valid: false, emails: [], error: `Debe indicar al menos un correo en "${fieldLabel}".` }
            : { valid: true, emails: [] };
    }
    const segments = Array.isArray(raw)
        ? raw.flatMap((entry) => String(entry ?? '').split(/[,;\r\n]+/))
        : String(raw).split(/[,;\r\n]+/);
    const parts = segments.flatMap(extractEmailsFromSegment);
    const seen = new Set();
    const clean = [];
    for (const addr of parts) {
        if (!addr) continue;
        if (!isValidEmailAddress(addr)) {
            return { valid: false, emails: [], error: `Correo inválido en "${fieldLabel}": ${addr}` };
        }
        const key = addr.toLowerCase();
        if (!seen.has(key)) {
            seen.add(key);
            clean.push(addr);
        }
    }
    if (required && clean.length === 0) {
        return { valid: false, emails: [], error: `Debe indicar al menos un correo válido en "${fieldLabel}".` };
    }
    return { valid: true, emails: clean };
}

function validateAttachments(rawAttachments = [], limits = {}) {
    const maxCount = Math.min(Number(limits.maxCount || MAX_ATTACHMENTS_COUNT), MAX_ATTACHMENTS_COUNT);
    const maxTotalBytes = Math.min(Number(limits.maxTotalBytes || MAX_TOTAL_ATTACHMENTS_BYTES), MAX_TOTAL_ATTACHMENTS_BYTES);
    if (!rawAttachments) return { valid: true, attachments: [], totalBytes: 0, meta: [] };
    if (!Array.isArray(rawAttachments)) return { valid: false, error: 'El formato de adjuntos es inválido.' };
    if (rawAttachments.length > maxCount) return { valid: false, error: `Máximo ${maxCount} archivos adjuntos por correo.` };

    const normalized = [];
    const meta = [];
    let totalBytes = 0;

    for (const att of rawAttachments) {
        if (!att || typeof att !== 'object') return { valid: false, error: 'Archivo adjunto inválido.' };
        const safeName = sanitizeAttachmentFilename(att.filename);
        const dotIdx = safeName.lastIndexOf('.');
        const ext = dotIdx >= 0 ? safeName.slice(dotIdx).toLowerCase() : '';
        if (BLOCKED_EXTENSIONS.has(ext)) {
            return { valid: false, error: `Tipo de archivo no permitido por seguridad: ${safeName}` };
        }
        const rawB64 = String(att.contentBase64 || '').replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
        if (!rawB64) return { valid: false, error: `El adjunto "${safeName}" está vacío.` };
        const buf = Buffer.from(rawB64, 'base64');
        if (buf.length === 0) return { valid: false, error: `El adjunto "${safeName}" no contiene datos válidos.` };
        totalBytes += buf.length;
        if (totalBytes > maxTotalBytes) {
            const limitMb = (maxTotalBytes / (1024 * 1024)).toFixed(0);
            return { valid: false, error: `El tamaño total de los adjuntos excede el límite máximo de ${limitMb} MB.` };
        }
        const rawContentType = sanitizeHeaderValue(att.contentType || 'application/octet-stream', 120);
        const strippedMime = rawContentType.replace(/;\s*charset\s*=\s*"?[a-z0-9_-]+"?$/i, '').trim().toLowerCase();
        if (att.contentType && !/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i.test(strippedMime)) {
            return { valid: false, error: `Tipo MIME inválido en el adjunto "${safeName}".` };
        }
        const isActiveMime = strippedMime === 'text/html' || strippedMime === 'application/xhtml+xml' || strippedMime === 'image/svg+xml';
        const contentType = (!strippedMime || isActiveMime) ? 'application/octet-stream' : strippedMime;
        normalized.push({ filename: safeName, content: buf, contentType });
        meta.push({ filename: safeName, contentType, size: buf.length });
    }
    return { valid: true, attachments: normalized, totalBytes, meta };
}

const resolveAccountPassword = (config) => {
    if (config.decryptedPassword) return String(config.decryptedPassword);
    if (config.plainPassword) return String(config.plainPassword);
    return decryptPassword(config.password);
};

const sanitizeMailConnectionError = (error, protocol = 'IMAP', hostHint = '') => {
    if (Number.isInteger(error?.statusCode) && error.statusCode >= 400 && error.statusCode < 500) {
        return error.message || `Error de configuración ${protocol}.`;
    }
    const raw = `${error?.code || ''} ${error?.responseCode || ''} ${error?.response || ''} ${error?.message || ''}`.toLowerCase();
    const isOutlookHost = /(outlook\.office365\.com|smtp\.office365\.com|smtp-mail\.outlook\.com|imap-mail\.outlook\.com)/i.test(String(hostHint || ''));
    if (
        isOutlookHost
        && (/5\.7\.139|basic authentication|authentication unsuccessful|login is disabled|logindisabled|authenticate failed|invalid login|eauth|535|auth|login failed|command failed/i.test(raw))
    ) {
        return 'Microsoft / Outlook deshabilitó el acceso con contraseña normal por IMAP/SMTP ("Login is disabled"). Conecta esta cuenta con Microsoft / Outlook (OAuth2) en Configuración.';
    }
    if (/login is disabled|logindisabled/i.test(raw)) {
        return `El servidor ${protocol} rechazó el inicio de sesión con contraseña normal ("Login is disabled"). Usa OAuth2 o habilita el acceso IMAP/SMTP en tu proveedor.`;
    }
    if (process.env.NODE_ENV !== 'production') {
        return error?.message || `No se pudo conectar al servidor ${protocol}.`;
    }
    if (/eauth|535|auth|credential|password|login/.test(raw)) {
        return `Credenciales rechazadas por el servidor ${protocol}. Verifica el usuario y la contraseña.`;
    }
    if (/etimedout|esockettimedout|timeout|timed out/.test(raw)) {
        return `Tiempo de espera agotado al conectar con el servidor ${protocol}. Verifica host y puerto.`;
    }
    if (/enotfound|eai_again|dns/.test(raw)) {
        return `No se encontró el servidor ${protocol}. Verifica el nombre del host.`;
    }
    if (/econnrefused|econnreset|ehostunreach|enetunreach/.test(raw)) {
        return `Conexión rechazada o interrumpida por el servidor ${protocol}. Verifica puerto y cifrado SSL/TLS.`;
    }
    if (/cert|tls|ssl|self_signed|unable_to_verify/.test(raw)) {
        return `Error de certificado TLS/SSL al conectar con ${protocol}. Verifica el cifrado SSL/TLS.`;
    }
    return `No se pudo establecer conexión con el servidor ${protocol}. Verifica host, puerto, cifrado y credenciales.`;
};

const createExposedMailError = (error, protocol = 'IMAP', hostHint = '', { preserveFailureStatus = false } = {}) => {
    if (Number.isInteger(error?.statusCode) && error.statusCode >= 400 && error.statusCode < 500) {
        return error;
    }
    const raw = `${error?.code || ''} ${error?.responseCode || ''} ${error?.response || ''} ${error?.message || ''}`.toLowerCase();
    const isAuthOrConfig = /5\.7\.139|basic authentication|authentication unsuccessful|login is disabled|logindisabled|authenticate failed|invalid login|eauth|535|auth|credential|password|login failed|command failed/i.test(raw);
    const wrapped = new Error(sanitizeMailConnectionError(error, protocol, hostHint));
    wrapped.statusCode = (!preserveFailureStatus && isAuthOrConfig) ? 400 : 502;
    wrapped.exposeToClient = true;
    return wrapped;
};

function createImapClient(config, deps = {}) {
    const pass = resolveAccountPassword(config);
    const port = validatePort(config.imap_port, 993, 'imap');
    const secure = config.imap_secure !== false && config.imap_secure !== 0 && config.imap_secure !== '0';
    const rejectUnauthorized = config.imap_tls_reject_unauthorized !== false && config.imap_tls_reject_unauthorized !== 0 && config.imap_tls_reject_unauthorized !== '0';
    const ClientClass = deps.ImapFlow || ImapFlow;
    const originalHost = String(config.imap_host || '').trim();
    const isHostDomain = Boolean(originalHost && net.isIP(originalHost) === 0);
    const shouldPinIp = Boolean(deps.pinnedIp && !deps.ImapFlow && isHostDomain);
    const tlsConfig = {
        ...(rejectUnauthorized ? {} : { rejectUnauthorized: false }),
        ...(shouldPinIp ? { servername: originalHost } : {})
    };
    const client = new ClientClass({
        host: shouldPinIp ? deps.pinnedIp : originalHost,
        ...(shouldPinIp ? { servername: originalHost } : {}),
        port,
        secure,
        ...(Object.keys(tlsConfig).length > 0 ? { tls: tlsConfig } : {}),
        auth: {
            user: String(config.auth_username || config.email || '').trim(),
            pass
        },
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 20000,
        logger: false
    });
    if (typeof client?.on === 'function') {
        client.on('error', (err) => {
            if (process.env.NODE_ENV !== 'test') {
                console.error('[IMAP Client Error]', err?.code || err?.message || 'socket error');
            }
        });
    }
    return client;
}

const createSafeImapClient = async (config, deps = {}) => {
    const { host, pinnedIp } = await resolveSafeMailHostTarget(config.imap_host, deps);
    return createImapClient({ ...config, imap_host: host }, { ...deps, pinnedIp });
};

function createSmtpTransport(config, deps = {}) {
    const pass = resolveAccountPassword(config);
    const port = validatePort(config.smtp_port, 465, 'smtp');
    const secure = config.smtp_secure !== false && config.smtp_secure !== 0 && config.smtp_secure !== '0';
    const rejectUnauthorized = config.smtp_tls_reject_unauthorized !== false && config.smtp_tls_reject_unauthorized !== 0 && config.smtp_tls_reject_unauthorized !== '0';
    const createTransport = deps.createTransport || nodemailer.createTransport;
    const originalHost = String(config.smtp_host || '').trim();
    const isHostDomain = Boolean(originalHost && net.isIP(originalHost) === 0);
    const shouldPinIp = Boolean(deps.pinnedIp && isHostDomain);
    const tlsConfig = {
        minVersion: 'TLSv1.2',
        ...(rejectUnauthorized ? {} : { rejectUnauthorized: false }),
        ...(isHostDomain ? { servername: originalHost } : {})
    };
    return createTransport({
        host: shouldPinIp ? deps.pinnedIp : originalHost,
        ...(isHostDomain ? { servername: originalHost } : {}),
        port,
        secure,
        ...(!secure && port === 587 ? { requireTLS: true } : {}),
        tls: tlsConfig,
        auth: {
            user: String(config.auth_username || config.email || '').trim(),
            pass
        },
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 20000
    });
}

async function testImapConnection(config, deps = {}) {
    let client;
    try {
        client = await createSafeImapClient(config, deps);
        await client.connect();
        const list = await client.list();
        return { ok: true, mailboxes: (list || []).map((m) => m.path) };
    } catch (error) {
        return { ok: false, mailboxes: [], error: sanitizeMailConnectionError(error, 'IMAP', config?.imap_host) };
    } finally {
        if (client) {
            try { await client.logout(); } catch { try { client.close?.(); } catch { /* noop */ } }
        }
    }
}

async function testSmtpConnection(config, deps = {}) {
    let transporter;
    try {
        const { host, pinnedIp } = await resolveSafeMailHostTarget(config.smtp_host, deps);
        transporter = createSmtpTransport({ ...config, smtp_host: host }, { ...deps, pinnedIp });
        await transporter.verify();
        return { ok: true };
    } catch (error) {
        return { ok: false, error: sanitizeMailConnectionError(error, 'SMTP', config?.smtp_host) };
    } finally {
        if (transporter && typeof transporter.close === 'function') {
            try { transporter.close(); } catch { /* noop */ }
        }
    }
}

async function testEmailConnections(config, deps = {}) {
    const [imap, smtp] = await Promise.all([
        testImapConnection(config, deps),
        testSmtpConnection(config, deps)
    ]);
    return { success: Boolean(imap.ok && smtp.ok), imap, smtp };
}

async function fetchMailboxes(config, deps = {}) {
    const client = await createSafeImapClient(config, deps);
    try {
        await client.connect();
        const list = await client.list({ statusQuery: { messages: true, unseen: true } });
        return (list || []).map((m) => ({
            path: m.path,
            name: m.name,
            specialUse: m.specialUse || null,
            total: Number(m.status?.messages || 0),
            unseen: Number(m.status?.unseen || 0)
        }));
    } catch (error) {
        throw createExposedMailError(error, 'IMAP', config?.imap_host);
    } finally {
        try { await client.logout(); } catch { try { client.close?.(); } catch { /* noop */ } }
    }
}

const bodyStructureHasAttachment = (node) => {
    if (!node || typeof node !== 'object') return false;
    if (String(node.disposition || '').toLowerCase() === 'attachment') return true;
    if (Array.isArray(node.childNodes)) return node.childNodes.some(bodyStructureHasAttachment);
    return false;
};

const mapEnvelopeAddressList = (list) => (list || [])
    .map((entry) => ({ name: entry?.name || entry?.address || '', address: entry?.address || '' }))
    .filter((entry) => Boolean(entry.address || entry.name));

const formatImapMessageSummary = (msg) => {
    const fromArr = msg.envelope?.from || [];
    return {
        uid: msg.uid,
        seq: msg.seq,
        subject: msg.envelope?.subject || '(Sin asunto)',
        from: { name: fromArr[0]?.name || fromArr[0]?.address || 'Desconocido', address: fromArr[0]?.address || '' },
        to: mapEnvelopeAddressList(msg.envelope?.to),
        cc: mapEnvelopeAddressList(msg.envelope?.cc),
        bcc: mapEnvelopeAddressList(msg.envelope?.bcc),
        date: msg.envelope?.date ? new Date(msg.envelope.date).toISOString() : new Date().toISOString(),
        isSeen: msg.flags ? msg.flags.has('\\Seen') : false,
        isFlagged: msg.flags ? msg.flags.has('\\Flagged') : false,
        isAnswered: msg.flags ? msg.flags.has('\\Answered') : false,
        hasAttachments: bodyStructureHasAttachment(msg.bodyStructure),
        size: Number(msg.size || 0)
    };
};

async function fetchFolderMessagesPage(config, folder = 'INBOX', options = {}, deps = {}) {
    const safeLimit = Math.min(Math.max(Number.parseInt(options.limit, 10) || 25, 1), 50);
    const safeOffset = Math.max(Number.parseInt(options.offset, 10) || 0, 0);
    const cleanSearch = sanitizeHeaderValue(options.search || '', 120).trim();
    const unreadOnly = Boolean(options.unreadOnly);
    const flaggedOnly = Boolean(options.flaggedOnly);
    const useServerFilter = Boolean(cleanSearch || unreadOnly || flaggedOnly);

    const client = await createSafeImapClient(config, deps);
    try {
        await client.connect();
        const lock = await client.getMailboxLock(String(folder || 'INBOX'));
        const messages = [];
        let total = 0;
        let hasMore = false;
        let nextOffset = safeOffset;
        try {
            const totalMessages = Number(client.mailbox?.exists || 0);
            if (totalMessages > 0) {
                if (useServerFilter && typeof client.search === 'function') {
                    const baseFlags = {
                        ...(unreadOnly ? { seen: false } : {}),
                        ...(flaggedOnly ? { flagged: true } : {})
                    };
                    let matchedUids = [];
                    if (cleanSearch) {
                        try {
                            matchedUids = await client.search({
                                ...baseFlags,
                                or: [
                                    { subject: cleanSearch },
                                    { from: cleanSearch },
                                    { to: cleanSearch },
                                    { body: cleanSearch }
                                ]
                            }, { uid: true });
                        } catch {
                            matchedUids = await client.search({ ...baseFlags, text: cleanSearch }, { uid: true });
                        }
                    } else {
                        matchedUids = await client.search(baseFlags, { uid: true });
                    }
                    const sortedDesc = Array.isArray(matchedUids) ? [...matchedUids].sort((a, b) => Number(b) - Number(a)) : [];
                    total = sortedDesc.length;
                    const pageUids = sortedDesc.slice(safeOffset, safeOffset + safeLimit);
                    hasMore = (safeOffset + pageUids.length) < total;
                    nextOffset = safeOffset + pageUids.length;
                    if (pageUids.length > 0) {
                        for await (const msg of client.fetch(pageUids, {
                            uid: true, envelope: true, flags: true, bodyStructure: true, size: true
                        }, { uid: true })) {
                            messages.push(formatImapMessageSummary(msg));
                        }
                        messages.sort((a, b) => Number(b.uid) - Number(a.uid));
                    }
                } else {
                    total = totalMessages;
                    const endSeq = totalMessages - safeOffset;
                    if (endSeq >= 1) {
                        const startSeq = Math.max(1, endSeq - safeLimit + 1);
                        for await (const msg of client.fetch(`${startSeq}:${endSeq}`, {
                            uid: true, envelope: true, flags: true, bodyStructure: true, size: true
                        })) {
                            messages.push(formatImapMessageSummary(msg));
                        }
                        messages.reverse();
                        hasMore = startSeq > 1;
                        nextOffset = safeOffset + messages.length;
                    }
                }
            }
        } finally {
            lock.release();
        }
        return { messages, total, hasMore, nextOffset, serverFiltered: useServerFilter };
    } catch (error) {
        throw createExposedMailError(error, 'IMAP', config?.imap_host);
    } finally {
        try { await client.logout(); } catch { try { client.close?.(); } catch { /* noop */ } }
    }
}

async function checkNewInboxMessages(config, options = {}, deps = {}) {
    const rawSince = Number.parseInt(String(options.sinceUid ?? 0), 10);
    const sinceUid = Number.isInteger(rawSince) && rawSince > 0 ? rawSince : 0;
    const maxMessages = Math.min(Math.max(Number.parseInt(String(options.maxMessages ?? 5), 10) || 5, 1), 10);
    const folder = String(options.folder || 'INBOX').trim() || 'INBOX';

    const client = await createSafeImapClient(config, deps);
    try {
        await client.connect();
        let unseen = null;
        if (typeof client.status === 'function') {
            try {
                const st = await client.status(folder, { unseen: true });
                if (st && typeof st.unseen === 'number') unseen = st.unseen;
            } catch { /* noop */ }
        }
        const lock = await client.getMailboxLock(folder);
        let total = 0;
        let latestUid = sinceUid;
        const newMessages = [];
        try {
            total = Number(client.mailbox?.exists || 0);
            const uidNext = Number(client.mailbox?.uidNext || 0);
            if (total === 0) {
                latestUid = Math.max(sinceUid, uidNext > 1 ? uidNext - 1 : 0);
                return { initialized: sinceUid === 0, latestUid, unseen: unseen ?? 0, total: 0, newMessages: [] };
            }
            if (sinceUid === 0) {
                if (uidNext > 1) latestUid = uidNext - 1;
                else {
                    for await (const msg of client.fetch(`${total}:${total}`, { uid: true })) {
                        const u = Number(msg?.uid || 0);
                        if (u > latestUid) latestUid = u;
                    }
                }
                return { initialized: true, latestUid, unseen: unseen ?? 0, total, newMessages: [] };
            }
            if (uidNext > 0 && uidNext <= sinceUid + 1) {
                return { initialized: false, latestUid: sinceUid, unseen: unseen ?? 0, total, newMessages: [] };
            }
            const collected = [];
            for await (const msg of client.fetch(`${sinceUid + 1}:*`, {
                uid: true, envelope: true, flags: true, bodyStructure: true, size: true
            }, { uid: true })) {
                const u = Number(msg?.uid || 0);
                if (u > latestUid) latestUid = u;
                if (u > sinceUid) collected.push(formatImapMessageSummary(msg));
            }
            collected.sort((a, b) => Number(b.uid) - Number(a.uid));
            for (const item of collected) {
                if (!item.isSeen && newMessages.length < maxMessages) newMessages.push(item);
            }
            if (uidNext > 1 && uidNext - 1 > latestUid) latestUid = uidNext - 1;
        } finally {
            lock.release();
        }
        return { initialized: false, latestUid, unseen: unseen ?? newMessages.length, total, newMessages };
    } finally {
        try { await client.logout(); } catch { try { client.close?.(); } catch { /* noop */ } }
    }
}

async function syncContactsFromMailbox(config, options = {}, deps = {}) {
    const ownEmail = String(config.email || '').trim().toLowerCase();
    const sentLimit = Math.min(Math.max(Number(options.sentLimit) || 400, 10), 2500);
    const inboxLimit = Math.min(Math.max(Number(options.inboxLimit) || 300, 10), 2000);
    const priorityDomains = Array.isArray(options.priorityDomains) && options.priorityDomains.length > 0
        ? options.priorityDomains
        : PRIORITY_CONTACT_DOMAINS;
    const deadlineMs = Math.min(Math.max(Number(options.deadlineMs) || 18000, 500), 25000);
    const deadlineAt = Date.now() + deadlineMs;
    const client = await createSafeImapClient(config, deps);
    const stats = { sentFolder: null, inboxFolder: 'INBOX', sentScanned: 0, inboxScanned: 0, timedOut: false };
    const contactsMap = new Map();

    const pickCleanName = (rawName, email) => {
        const cleaned = sanitizeHeaderValue(String(rawName || '').replace(/^["'\s]+|["'\s]+$/g, ''), 120).trim();
        if (!cleaned || cleaned.toLowerCase() === email.toLowerCase() || cleaned.includes('@') || GENERIC_DISPLAY_NAME_RE.test(cleaned)) {
            return '';
        }
        return cleaned;
    };

    const recordAddress = (addr, source, isFrom) => {
        const email = String(addr?.address || '').trim().toLowerCase();
        if (shouldIgnoreHarvestedContact(email, ownEmail)) return;
        const entry = contactsMap.get(email) || { email, nameFreq: new Map(), sentCount: 0, recvCount: 0, fromCount: 0 };
        const candidateName = pickCleanName(addr?.name, email);
        if (candidateName) entry.nameFreq.set(candidateName, (entry.nameFreq.get(candidateName) || 0) + (isFrom ? 3 : 1));
        if (source === 'sent') entry.sentCount += 1;
        else entry.recvCount += 1;
        if (isFrom && source === 'recv') entry.fromCount += 1;
        contactsMap.set(email, entry);
    };

    try {
        await client.connect();
        const mailboxes = await client.list();
        const customSent = String(options.sentFolder || config.sentFolder || '').trim();
        const sentBox = customSent
            || mailboxes.find((b) => b.specialUse === '\\Sent')?.path
            || mailboxes.find((b) => /^(inbox\.)?(sent|enviados|sent\s+items|sent\s+messages)$/i.test(String(b.path || '')))?.path
            || null;
        const inboxBox = mailboxes.find((b) => /^inbox$/i.test(String(b.path || '')))?.path || 'INBOX';
        stats.sentFolder = sentBox;
        stats.inboxFolder = inboxBox;

        const scanFolder = async (folderPath, source, recentLimit) => {
            if (!folderPath || Date.now() >= deadlineAt) return 0;
            const lock = await client.getMailboxLock(folderPath, { readOnly: true });
            try {
                const total = Number(client.mailbox?.exists || 0);
                if (total === 0) return 0;
                const startSeq = Math.max(1, total - recentLimit + 1);
                const seqs = [];
                for (let s = startSeq; s <= total; s += 1) seqs.push(s);
                let scanned = 0;
                for (let i = 0; i < seqs.length; i += 400) {
                    if (Date.now() >= deadlineAt) { stats.timedOut = true; break; }
                    for await (const msg of client.fetch(seqs.slice(i, i + 400), { envelope: true })) {
                        scanned += 1;
                        const env = msg.envelope || {};
                        for (const a of (env.from || [])) recordAddress(a, source, true);
                        for (const a of (env.replyTo || [])) recordAddress(a, source, true);
                        for (const a of (env.to || [])) recordAddress(a, source, false);
                        for (const a of (env.cc || [])) recordAddress(a, source, false);
                        for (const a of (env.bcc || [])) recordAddress(a, source, false);
                    }
                }
                return scanned;
            } finally {
                lock.release();
            }
        };

        if (sentBox) stats.sentScanned = await scanFolder(sentBox, 'sent', sentLimit);
        if (Date.now() < deadlineAt) stats.inboxScanned = await scanFolder(inboxBox, 'recv', inboxLimit);
    } finally {
        try { await client.logout(); } catch { try { client.close?.(); } catch { /* noop */ } }
    }

    const rawList = Array.from(contactsMap.values()).map((entry) => {
        let modalName = '';
        let bestScore = -1;
        for (const [candidate, freq] of entry.nameFreq.entries()) {
            if (freq > bestScore || (freq === bestScore && candidate.length > modalName.length)) {
                bestScore = freq;
                modalName = candidate;
            }
        }
        const at = entry.email.lastIndexOf('@');
        return {
            email: entry.email,
            local: entry.email.slice(0, at),
            domain: entry.email.slice(at + 1),
            modalName,
            sentCount: entry.sentCount,
            recvCount: entry.recvCount,
            fromCount: entry.fromCount,
            total: entry.sentCount + entry.recvCount
        };
    });

    const localSetByDomain = new Map();
    for (const item of rawList) {
        if (!localSetByDomain.has(item.domain)) localSetByDomain.set(item.domain, []);
        localSetByDomain.get(item.domain).push(item);
    }

    const harvested = rawList
        .filter((item) => {
            if (item.fromCount === 0 && item.modalName && /^[a-z0-9_-]+\.[a-z0-9_-]+$/i.test(item.modalName) && item.modalName.toLowerCase() !== item.local) {
                return false;
            }
            if (item.fromCount === 0 && !item.modalName) {
                const siblings = localSetByDomain.get(item.domain) || [];
                const hasTwin = siblings.some((o) => o.email !== item.email && o.total >= Math.max(item.total * 4, 15) && levenshteinDistance(item.local, o.local) <= 2);
                if (hasTwin) return false;
            }
            if (!isPriorityContactDomain(item.email, priorityDomains) && item.sentCount === 0 && item.recvCount < 2) {
                return false;
            }
            return true;
        })
        .map((item) => {
            const sources = [];
            if (item.sentCount > 0) sources.push('Enviados');
            if (item.recvCount > 0) sources.push('Recibidos');
            return {
                email: item.email,
                name: item.modalName || formatFallbackContactName(item.email),
                category: inferContactCategory(item.email),
                notes: `${sources.join(' / ')} · ${item.domain}`.slice(0, 200),
                sentCount: item.sentCount,
                recvCount: item.recvCount
            };
        });

    return {
        harvested,
        stats: {
            ...stats,
            extractedCount: harvested.length,
            priorityCount: harvested.filter((c) => isPriorityContactDomain(c.email, priorityDomains)).length
        }
    };
}

const computeAttachmentCacheTotalBytes = () => {
    let total = 0;
    for (const entry of attachmentBufferCache.values()) total += Number(entry?.size || entry?.content?.length || 0);
    return total;
};

const pruneAttachmentCache = () => {
    const now = Date.now();
    for (const [key, entry] of attachmentBufferCache.entries()) {
        if (!entry || entry.expiresAt <= now) attachmentBufferCache.delete(key);
    }
    while (attachmentBufferCache.size > ATTACHMENT_CACHE_MAX_ENTRIES || computeAttachmentCacheTotalBytes() > ATTACHMENT_CACHE_TOTAL_MAX_BYTES) {
        const oldestKey = attachmentBufferCache.keys().next().value;
        if (oldestKey === undefined) break;
        attachmentBufferCache.delete(oldestKey);
    }
};

const getAttachmentCacheOwnerKey = (config) => {
    if (!config) return 'anon';
    const uidPart = config.userId !== undefined && config.userId !== null && String(config.userId) !== ''
        ? String(config.userId)
        : '';
    const accPart = config.id
        ? String(config.id)
        : (config.email ? String(config.email).trim().toLowerCase() : '');
    if (uidPart && accPart) return `${uidPart}:${accPart}`;
    return uidPart || accPart || 'anon';
};

function clearAttachmentCache(ownerId = null, folder = null, uid = null) {
    if (ownerId === null && folder === null && uid === null) {
        const cleared = attachmentBufferCache.size;
        attachmentBufferCache.clear();
        return cleared;
    }
    const cleanOwner = ownerId !== null && ownerId !== undefined ? String(ownerId) : null;
    const cleanFolder = folder !== null && folder !== undefined ? String(folder) : null;
    const cleanUid = uid !== null && uid !== undefined ? String(Number.parseInt(String(uid), 10)) : null;
    let cleared = 0;
    for (const key of Array.from(attachmentBufferCache.keys())) {
        const parts = key.split('::');
        const keyOwner = parts[0] || '';
        const matchOwner = cleanOwner === null
            || keyOwner === cleanOwner
            || (!cleanOwner.includes(':') && keyOwner.startsWith(`${cleanOwner}:`));
        const matchFolder = cleanFolder === null || parts[1] === cleanFolder;
        const matchUid = cleanUid === null || parts[2] === cleanUid;
        if (matchOwner && matchFolder && matchUid) {
            attachmentBufferCache.delete(key);
            cleared += 1;
        }
    }
    return cleared;
}

async function parseRfc822Message(rawBuffer) {
    const parsed = await PostalMime.parse(rawBuffer);
    const prepared = (parsed.attachments || []).map((att, index) => {
        const attBuf = Buffer.isBuffer(att.content)
            ? att.content
            : (att.content instanceof ArrayBuffer
                ? Buffer.from(att.content)
                : (ArrayBuffer.isView(att.content)
                    ? Buffer.from(att.content.buffer, att.content.byteOffset, att.content.byteLength)
                    : Buffer.from(String(att.content || ''), 'utf8')));
        const safeName = sanitizeAttachmentFilename(att.filename || `adjunto-${index + 1}`);
        const resolvedMime = resolveAttachmentMimeType(safeName, att.mimeType);
        const isInlineCidImage = Boolean(att.contentId && /^image\//i.test(resolvedMime));
        return { index, attBuf, filename: safeName, contentType: resolvedMime, size: attBuf.length, contentId: att.contentId || null, isInlineCidImage };
    });

    let remainingInlineBudget = MAX_TOTAL_INLINE_ATTACHMENT_BYTES;
    const inlineAllowedIdx = new Set();
    const prioritizedOrder = [...prepared.filter((i) => i.isInlineCidImage), ...prepared.filter((i) => !i.isInlineCidImage)];
    for (const item of prioritizedOrder) {
        if (item.size < MAX_ATTACHMENT_PREVIEW_BYTES && item.size <= remainingInlineBudget) {
            inlineAllowedIdx.add(item.index);
            remainingInlineBudget -= item.size;
        }
    }

    const attachments = prepared.map((item) => {
        const inlineEligible = inlineAllowedIdx.has(item.index);
        return {
            index: item.index,
            filename: item.filename,
            contentType: item.contentType,
            size: item.size,
            contentId: item.contentId,
            hasInlineContent: inlineEligible,
            contentBase64: inlineEligible ? item.attBuf.toString('base64') : null
        };
    });

    return {
        subject: parsed.subject || '(Sin asunto)',
        from: parsed.from ? [{ name: parsed.from.name || parsed.from.address || 'Desconocido', address: parsed.from.address || '' }] : [{ name: 'Desconocido', address: '' }],
        replyTo: (parsed.replyTo || []).map((a) => ({ name: a.name || a.address || '', address: a.address || '' })),
        to: (parsed.to || []).map((a) => ({ name: a.name || a.address || '', address: a.address || '' })),
        cc: (parsed.cc || []).map((a) => ({ name: a.name || a.address || '', address: a.address || '' })),
        bcc: (parsed.bcc || []).map((a) => ({ name: a.name || a.address || '', address: a.address || '' })),
        date: parsed.date ? new Date(parsed.date).toISOString() : new Date().toISOString(),
        text: parsed.text || '',
        html: parsed.html || '',
        attachments
    };
}

async function getMessageDetails(config, folder = 'INBOX', uid, deps = {}) {
    const cleanUid = Number.parseInt(String(uid), 10);
    if (!Number.isInteger(cleanUid) || cleanUid <= 0) {
        const err = new Error('UID de mensaje inválido.');
        err.statusCode = 400;
        throw err;
    }
    const safeFolder = sanitizeHeaderValue(folder || 'INBOX', 200) || 'INBOX';
    const shouldMarkSeen = deps.markSeen !== false;
    const client = await createSafeImapClient(config, deps);
    try {
        await client.connect();
        const lock = await client.getMailboxLock(safeFolder);
        let parsedEmail = null;
        try {
            const download = await client.download(String(cleanUid), null, { uid: true });
            if (download?.content) {
                const chunks = [];
                let totalBytes = 0;
                for await (const chunk of download.content) {
                    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
                    totalBytes += buf.length;
                    if (totalBytes > MAX_MESSAGE_BYTES) {
                        try { download.content.destroy?.(); } catch { /* noop */ }
                        try { client.close?.(); } catch { /* noop */ }
                        const err = new Error('El mensaje excede el tamaño máximo permitido de 50 MB.');
                        err.statusCode = 413;
                        throw err;
                    }
                    chunks.push(buf);
                }
                const parsed = await parseRfc822Message(Buffer.concat(chunks));
                if (shouldMarkSeen) await client.messageFlagsAdd(String(cleanUid), ['\\Seen'], { uid: true }).catch(() => {});
                parsedEmail = { uid: cleanUid, ...parsed };
            }
        } finally {
            lock.release();
        }
        return parsedEmail;
    } catch (error) {
        throw createExposedMailError(error, 'IMAP', config?.imap_host);
    } finally {
        try { await client.logout(); } catch { try { client.close?.(); } catch { /* noop */ } }
    }
}

async function getMessageAttachment(config, folder = 'INBOX', uid, attachmentIndex, deps = {}) {
    const { host: safeImapHost, pinnedIp } = await resolveSafeMailHostTarget(config.imap_host, deps);
    const cleanUid = Number.parseInt(String(uid), 10);
    if (!Number.isInteger(cleanUid) || cleanUid <= 0) {
        const err = new Error('UID de mensaje inválido.');
        err.statusCode = 400;
        throw err;
    }
    const cleanIdx = Number.parseInt(String(attachmentIndex), 10);
    if (!Number.isInteger(cleanIdx) || cleanIdx < 0) {
        const err = new Error('Índice de archivo adjunto inválido.');
        err.statusCode = 400;
        throw err;
    }
    const useCache = (!deps.ImapFlow || deps.enableCache === true) && !deps.disableCache;
    const ownerId = getAttachmentCacheOwnerKey(config);
    const cacheKey = `${ownerId}::${String(folder || 'INBOX')}::${cleanUid}::${cleanIdx}`;
    if (useCache) {
        pruneAttachmentCache();
        const cached = attachmentBufferCache.get(cacheKey);
        if (cached && cached.expiresAt > Date.now()) {
            attachmentBufferCache.delete(cacheKey);
            attachmentBufferCache.set(cacheKey, cached);
            return { filename: cached.filename, contentType: cached.contentType, size: cached.size, content: cached.content };
        }
    }

    const client = createImapClient({ ...config, imap_host: safeImapHost }, { ...deps, pinnedIp });
    try {
        await client.connect();
        const lock = await client.getMailboxLock(sanitizeHeaderValue(folder || 'INBOX', 200) || 'INBOX');
        let targetAttachment = null;
        try {
            const download = await client.download(String(cleanUid), null, { uid: true });
            if (download?.content) {
                const chunks = [];
                let totalBytes = 0;
                for await (const chunk of download.content) {
                    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
                    totalBytes += buf.length;
                    if (totalBytes > MAX_MESSAGE_BYTES) {
                        const err = new Error('El mensaje excede el tamaño máximo permitido de 50 MB.');
                        err.statusCode = 413;
                        throw err;
                    }
                    chunks.push(buf);
                }
                const parsed = await PostalMime.parse(Buffer.concat(chunks));
                const rawList = parsed.attachments || [];
                if (cleanIdx >= rawList.length) return null;
                const att = rawList[cleanIdx];
                const attBuf = Buffer.isBuffer(att.content)
                    ? att.content
                    : (att.content instanceof ArrayBuffer
                        ? Buffer.from(att.content)
                        : (ArrayBuffer.isView(att.content)
                            ? Buffer.from(att.content.buffer, att.content.byteOffset, att.content.byteLength)
                            : Buffer.from(String(att.content || ''), 'utf8')));
                const safeName = sanitizeAttachmentFilename(att.filename || `adjunto-${cleanIdx + 1}`);
                const resolvedMime = resolveAttachmentMimeType(safeName, att.mimeType);
                targetAttachment = { filename: safeName, contentType: resolvedMime, size: attBuf.length, content: attBuf };
                if (useCache && attBuf.length <= ATTACHMENT_CACHE_MAX_BYTES) {
                    attachmentBufferCache.set(cacheKey, { ...targetAttachment, expiresAt: Date.now() + ATTACHMENT_CACHE_TTL_MS });
                    pruneAttachmentCache();
                }
            }
        } finally {
            lock.release();
        }
        return targetAttachment;
    } finally {
        try { await client.logout(); } catch { try { client.close?.(); } catch { /* noop */ } }
    }
}

async function toggleMessageFlag(config, folder = 'INBOX', uid, flag = '\\Seen', add = true, deps = {}) {
    if (!ALLOWED_IMAP_FLAGS.has(flag)) {
        const err = new Error(`Bandera IMAP no permitida: ${flag}`);
        err.statusCode = 400;
        throw err;
    }
    const cleanUid = Number.parseInt(String(uid), 10);
    if (!Number.isInteger(cleanUid) || cleanUid <= 0) {
        const err = new Error('UID de mensaje inválido.');
        err.statusCode = 400;
        throw err;
    }
    const client = await createSafeImapClient(config, deps);
    try {
        await client.connect();
        const lock = await client.getMailboxLock(String(folder || 'INBOX'));
        try {
            if (add) await client.messageFlagsAdd(String(cleanUid), [flag], { uid: true });
            else await client.messageFlagsRemove(String(cleanUid), [flag], { uid: true });
        } finally {
            lock.release();
        }
        return { success: true };
    } finally {
        try { await client.logout(); } catch { try { client.close?.(); } catch { /* noop */ } }
    }
}

async function deleteMessage(config, folder = 'INBOX', uid, deps = {}) {
    const cleanUid = Number.parseInt(String(uid), 10);
    if (!Number.isInteger(cleanUid) || cleanUid <= 0) {
        const err = new Error('UID de mensaje inválido.');
        err.statusCode = 400;
        throw err;
    }
    const client = await createSafeImapClient(config, deps);
    try {
        await client.connect();
        const sourceFolder = String(folder || 'INBOX');
        let trashPath = null;
        try {
            const list = await client.list();
            const customTrash = String(config.trashFolder || deps.trashFolder || '').trim();
            const customMatch = customTrash ? (list || []).find((m) => String(m.path || '').toLowerCase() === customTrash.toLowerCase()) : null;
            const trashBox = customMatch || (list || []).find((m) => m.specialUse === '\\Trash' || /^(inbox\.)?trash$/i.test(m.path) || /papelera|eliminados/i.test(m.name));
            if (trashBox && trashBox.path !== sourceFolder) trashPath = trashBox.path;
        } catch { trashPath = null; }
        const lock = await client.getMailboxLock(sourceFolder);
        try {
            if (trashPath && typeof client.messageMove === 'function') {
                await client.messageMove(String(cleanUid), trashPath, { uid: true });
            } else {
                await client.messageFlagsAdd(String(cleanUid), ['\\Deleted'], { uid: true });
                await client.messageDelete(String(cleanUid), { uid: true }).catch(() => {});
            }
        } finally {
            lock.release();
        }
        clearAttachmentCache(getAttachmentCacheOwnerKey(config), sourceFolder, cleanUid);
        return { success: true, movedToTrash: Boolean(trashPath) };
    } finally {
        try { await client.logout(); } catch { try { client.close?.(); } catch { /* noop */ } }
    }
}

async function bulkUpdateMessages(config, folder = 'INBOX', rawUids = [], action, deps = {}) {
    const cleanAction = String(action || '').trim().toLowerCase();
    if (!ALLOWED_BULK_ACTIONS.has(cleanAction)) {
        const err = new Error(`Acción masiva no permitida: ${action}`);
        err.statusCode = 400;
        throw err;
    }
    const uids = Array.from(new Set(
        (Array.isArray(rawUids) ? rawUids : []).map((u) => Number.parseInt(String(u), 10)).filter((n) => Number.isInteger(n) && n > 0)
    )).slice(0, 50);
    if (uids.length === 0) {
        const err = new Error('Selecciona al menos un correo válido.');
        err.statusCode = 400;
        throw err;
    }
    const client = await createSafeImapClient(config, deps);
    const sourceFolder = String(folder || 'INBOX');
    const uidRange = uids.join(',');
    try {
        await client.connect();
        let trashPath = null;
        if (cleanAction === 'delete') {
            try {
                const list = await client.list();
                const customTrash = String(config.trashFolder || deps.trashFolder || '').trim();
                const customMatch = customTrash ? (list || []).find((m) => String(m.path || '').toLowerCase() === customTrash.toLowerCase()) : null;
                const trashBox = customMatch || (list || []).find((m) => m.specialUse === '\\Trash' || /^(inbox\.)?trash$/i.test(m.path) || /papelera|eliminados/i.test(m.name));
                if (trashBox && trashBox.path !== sourceFolder) trashPath = trashBox.path;
            } catch { trashPath = null; }
        }
        const lock = await client.getMailboxLock(sourceFolder);
        try {
            if (cleanAction === 'mark_read') await client.messageFlagsAdd(uidRange, ['\\Seen'], { uid: true });
            else if (cleanAction === 'mark_unread') await client.messageFlagsRemove(uidRange, ['\\Seen'], { uid: true });
            else if (cleanAction === 'flag') await client.messageFlagsAdd(uidRange, ['\\Flagged'], { uid: true });
            else if (cleanAction === 'unflag') await client.messageFlagsRemove(uidRange, ['\\Flagged'], { uid: true });
            else if (cleanAction === 'delete') {
                if (trashPath && typeof client.messageMove === 'function') await client.messageMove(uidRange, trashPath, { uid: true });
                else {
                    await client.messageFlagsAdd(uidRange, ['\\Deleted'], { uid: true });
                    await client.messageDelete(uidRange, { uid: true }).catch(() => {});
                }
            }
        } finally {
            lock.release();
        }
        if (cleanAction === 'delete') {
            const ownerId = getAttachmentCacheOwnerKey(config);
            for (const uid of uids) clearAttachmentCache(ownerId, sourceFolder, uid);
        }
        return { success: true, action: cleanAction, count: uids.length, uids, movedToTrash: cleanAction === 'delete' ? Boolean(trashPath) : undefined };
    } finally {
        try { await client.logout(); } catch { try { client.close?.(); } catch { /* noop */ } }
    }
}

const tryAppendToSentFolder = async (config, rawMimeBuffer, deps = {}) => {
    if (!config.imap_host || !rawMimeBuffer) return false;
    const timeoutMs = Math.min(Math.max(Number(deps.sentAppendTimeoutMs) || 6000, 200), 15000);
    let client;
    let timerId = null;
    let timedOut = false;

    const appendWork = async () => {
        client = await createSafeImapClient(config, deps);
        await client.connect();
        if (timedOut) return false;
        const list = await client.list();
        if (timedOut) return false;
        const customSent = String(config.sentFolder || deps.sentFolder || '').trim();
        const customMatch = customSent ? (list || []).find((m) => String(m.path || '').toLowerCase() === customSent.toLowerCase()) : null;
        const sentBox = customMatch || (list || []).find((m) => m.specialUse === '\\Sent' || /^(inbox\.)?(sent|sent items|enviados)$/i.test(m.path));
        if (!sentBox || timedOut) return false;
        await client.append(sentBox.path, rawMimeBuffer, ['\\Seen']);
        return !timedOut;
    };

    const timeoutPromise = new Promise((resolve) => {
        timerId = setTimeout(() => {
            timedOut = true;
            try { client?.close?.(); } catch { /* noop */ }
            resolve(false);
        }, timeoutMs);
        timerId.unref?.();
    });

    try {
        return await Promise.race([appendWork().catch(() => false), timeoutPromise]);
    } catch {
        return false;
    } finally {
        if (timerId) clearTimeout(timerId);
        if (client) {
            if (timedOut) { try { client.close?.(); } catch { /* noop */ } }
            else { try { await client.logout(); } catch { try { client.close?.(); } catch { /* noop */ } } }
        }
    }
};

function extractInlineDataImages(rawHtml, { existingBytes = 0, maxTotalBytes = MAX_TOTAL_ATTACHMENTS_BYTES } = {}) {
    const source = String(rawHtml ?? '');
    if (!source || !source.includes('data:image/')) {
        return { html: source, inlineAttachments: [], inlineBytes: 0 };
    }
    const inlineAttachments = [];
    let inlineBytes = 0;
    const dataImgRegex = /\bsrc\s*=\s*(?:"data:image\/(png|jpeg|jpg|gif|webp);base64,([^"]+)"|'data:image\/(png|jpeg|jpg|gif|webp);base64,([^']+)')/gi;

    const html = source.replace(dataImgRegex, (_full, dType, dB64, sType, sB64) => {
        const rawType = String(dType || sType || 'png').toLowerCase();
        const normType = rawType === 'jpg' ? 'jpeg' : rawType;
        const ext = normType === 'jpeg' ? 'jpg' : normType;
        const b64 = String(dB64 || sB64 || '').replace(/\s+/g, '');

        if (inlineAttachments.length >= MAX_INLINE_IMAGES_COUNT) {
            const err = new Error(`Máximo ${MAX_INLINE_IMAGES_COUNT} imágenes incrustadas por correo.`);
            err.statusCode = 400;
            throw err;
        }
        if (!b64) {
            const err = new Error('Imagen incrustada vacía o inválida.');
            err.statusCode = 400;
            throw err;
        }
        const buf = Buffer.from(b64, 'base64');
        if (buf.length === 0) {
            const err = new Error('No se pudo decodificar una imagen incrustada.');
            err.statusCode = 400;
            throw err;
        }
        inlineBytes += buf.length;
        if (Number(existingBytes || 0) + inlineBytes > maxTotalBytes) {
            const err = new Error('El tamaño combinado de adjuntos e imágenes incrustadas excede el límite de 10 MB.');
            err.statusCode = 400;
            throw err;
        }
        const idx = inlineAttachments.length + 1;
        const cid = `inline-${idx}-${crypto.randomUUID().slice(0, 8)}@sipe.local`;
        inlineAttachments.push({ filename: `imagen-${idx}.${ext}`, content: buf, contentType: `image/${normType}`, cid, contentDisposition: 'inline' });
        return `src="cid:${cid}"`;
    });

    return { html, inlineAttachments, inlineBytes };
}

async function sendEmail(config, payload = {}, deps = {}) {
    const policy = deps.policy ? normalizeEmailGlobalSettings(deps.policy) : DEFAULT_EMAIL_GLOBAL_SETTINGS;
    const maxCount = Math.min(policy.maxAttachmentsCount, MAX_ATTACHMENTS_COUNT);
    const maxTotalBytes = Math.min(policy.maxAttachmentMb * 1024 * 1024, MAX_TOTAL_ATTACHMENTS_BYTES);

    const toCheck = parseEmailList(payload.to, { required: true, fieldLabel: 'Para' });
    if (!toCheck.valid) { const err = new Error(toCheck.error); err.statusCode = 400; throw err; }
    const ccCheck = parseEmailList(payload.cc, { required: false, fieldLabel: 'CC' });
    if (!ccCheck.valid) { const err = new Error(ccCheck.error); err.statusCode = 400; throw err; }
    const bccCheck = parseEmailList(payload.bcc, { required: false, fieldLabel: 'CCO' });
    if (!bccCheck.valid) { const err = new Error(bccCheck.error); err.statusCode = 400; throw err; }

    if (Array.isArray(policy.allowedRecipientDomains) && policy.allowedRecipientDomains.length > 0) {
        const allowedSet = new Set(policy.allowedRecipientDomains.map((d) => d.toLowerCase()));
        const disallowed = [...toCheck.emails, ...ccCheck.emails, ...bccCheck.emails].find((addr) => {
            const domain = addr.slice(addr.lastIndexOf('@') + 1).toLowerCase();
            return !allowedSet.has(domain);
        });
        if (disallowed) {
            const err = new Error(`Dominio de destinatario no permitido por política global: ${disallowed}`);
            err.statusCode = 400;
            throw err;
        }
    }

    const attCheck = validateAttachments(payload.attachments || [], { maxCount, maxTotalBytes });
    if (!attCheck.valid) { const err = new Error(attCheck.error); err.statusCode = 400; throw err; }

    const subject = sanitizeHeaderValue(payload.subject, 255);
    if (!subject) { const err = new Error('El asunto del correo es obligatorio.'); err.statusCode = 400; throw err; }

    let replyToHeader;
    const rawReplyTo = sanitizeHeaderValue(payload.replyTo || config.reply_to || '', 254);
    if (rawReplyTo) {
        if (!isValidEmailAddress(rawReplyTo)) { const err = new Error(`Correo Reply-To inválido: ${rawReplyTo}`); err.statusCode = 400; throw err; }
        replyToHeader = rawReplyTo;
    }

    let cleanHtml;
    let inlineAttachments = [];
    if (payload.html) {
        const sanitizedBeforeInline = sanitizeOutgoingEmailHtml(String(payload.html));
        if (!policy.allowInlineImages && /src\s*=\s*["']?data:image\//i.test(sanitizedBeforeInline)) {
            const err = new Error('Las imágenes incrustadas en el cuerpo están deshabilitadas por la política global de correo.');
            err.statusCode = 400;
            throw err;
        }
        const extracted = extractInlineDataImages(sanitizedBeforeInline, { existingBytes: attCheck.totalBytes, maxTotalBytes });
        inlineAttachments = extracted.inlineAttachments;
        cleanHtml = extracted.html;
        if (Buffer.byteLength(cleanHtml, 'utf8') > MAX_HTML_BODY_BYTES) {
            const err = new Error('El contenido HTML del correo excede el límite máximo de 2 MB.');
            err.statusCode = 400;
            throw err;
        }
    }

    const { host: safeSmtpHost, pinnedIp } = await resolveSafeMailHostTarget(config.smtp_host, deps);
    const cleanDisplayName = sanitizeHeaderValue(config.display_name || '', 120);
    const cleanFromEmail = sanitizeHeaderValue(config.email || '', 254);
    const fromHeader = cleanDisplayName ? { name: cleanDisplayName, address: cleanFromEmail } : cleanFromEmail;
    const textBody = String(payload.text || '') || stripHtmlToText(cleanHtml || '');

    const mailOptions = {
        from: fromHeader,
        to: toCheck.emails,
        ...(replyToHeader ? { replyTo: replyToHeader } : {}),
        ...(ccCheck.emails.length > 0 ? { cc: ccCheck.emails } : {}),
        ...(bccCheck.emails.length > 0 ? { bcc: bccCheck.emails } : {}),
        subject,
        text: textBody,
        ...(cleanHtml ? { html: cleanHtml } : {}),
        attachments: [...attCheck.attachments, ...inlineAttachments]
    };

    const transporter = createSmtpTransport({ ...config, smtp_host: safeSmtpHost }, { ...deps, pinnedIp });
    let info;
    try {
        info = await transporter.sendMail(mailOptions);
    } catch (error) {
        throw createExposedMailError(error, 'SMTP', config?.smtp_host, { preserveFailureStatus: true });
    } finally {
        if (typeof transporter.close === 'function') {
            try { transporter.close(); } catch { /* noop */ }
        }
    }

    let savedToSent = false;
    if (payload.saveToSent !== false && config.imap_host && !deps.skipSentAppend) {
        try {
            const sentBaseOptions = { ...mailOptions };
            delete sentBaseOptions.bcc;
            const sentComposerOptions = { ...sentBaseOptions, ...(info?.messageId ? { messageId: info.messageId } : {}) };
            const rawMime = await new MailComposer(sentComposerOptions).compile().build();
            savedToSent = await tryAppendToSentFolder(config, rawMime, deps);
        } catch {
            savedToSent = false;
        }
    }

    return {
        success: true,
        messageId: info?.messageId || null,
        accepted: info?.accepted || [],
        rejected: info?.rejected || [],
        savedToSent,
        to: toCheck.emails,
        cc: ccCheck.emails,
        subject,
        attachmentsMeta: attCheck.meta,
        inlineImagesCount: inlineAttachments.length
    };
}

module.exports = {
    DEFAULT_EMAIL_GLOBAL_SETTINGS,
    DEFAULT_USER_EMAIL_PREFERENCES,
    VALID_TEMPLATE_KEYS,
    PRIORITY_CONTACT_DOMAINS,
    PUBLIC_EMAIL_DOMAINS,
    MAX_TRUSTED_SENDERS,
    MAX_TRUSTED_DOMAINS,
    MAX_ATTACHMENTS_COUNT,
    MAX_TOTAL_ATTACHMENTS_BYTES,
    MAX_USER_EMAIL_CONTACTS,
    MAX_HTML_BODY_BYTES,
    sanitizeHeaderValue,
    sanitizeAttachmentFilename,
    resolveAttachmentMimeType,
    encryptPassword,
    decryptPassword,
    stripHtmlToText,
    sanitizeOutgoingEmailHtml,
    normalizeEmailGlobalSettings,
    normalizeUserEmailPreferences,
    normalizeTrustedSendersList,
    normalizeDomainList,
    isPublicEmailDomain,
    evaluateSenderTrust,
    normalizeUserEmailTemplates,
    normalizeUserEmailContacts,
    isValidEmailAddress,
    isPriorityContactDomain,
    shouldIgnoreHarvestedContact,
    inferContactCategory,
    formatFallbackContactName,
    mergeHarvestedContacts,
    validateMailHost,
    resolveSafeMailHostTarget,
    validatePort,
    sanitizeMailConnectionError,
    createExposedMailError,
    parseEmailList,
    validateAttachments,
    extractInlineDataImages,
    createImapClient,
    createSmtpTransport,
    testImapConnection,
    testSmtpConnection,
    testEmailConnections,
    fetchMailboxes,
    fetchFolderMessagesPage,
    checkNewInboxMessages,
    syncContactsFromMailbox,
    parseRfc822Message,
    getMessageDetails,
    getMessageAttachment,
    getAttachmentCacheOwnerKey,
    clearAttachmentCache,
    toggleMessageFlag,
    deleteMessage,
    bulkUpdateMessages,
    sendEmail
};

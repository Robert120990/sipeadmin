export const MAIL_PRESETS = [
    {
        id: 'cpanel',
        label: 'SIPE / Bluehost (cPanel)',
        imap_host: 'box5644.bluehost.com',
        imap_port: 993,
        imap_secure: true,
        smtp_host: 'box5644.bluehost.com',
        smtp_port: 465,
        smtp_secure: true
    },
    {
        id: 'gmail',
        label: 'Gmail',
        imap_host: 'imap.gmail.com',
        imap_port: 993,
        imap_secure: true,
        smtp_host: 'smtp.gmail.com',
        smtp_port: 465,
        smtp_secure: true
    },
    {
        id: 'outlook',
        label: 'Outlook / 365',
        imap_host: 'outlook.office365.com',
        imap_port: 993,
        imap_secure: true,
        smtp_host: 'smtp.office365.com',
        smtp_port: 587,
        smtp_secure: false
    },
    {
        id: 'zoho',
        label: 'Zoho Mail',
        imap_host: 'imap.zoho.com',
        imap_port: 993,
        imap_secure: true,
        smtp_host: 'smtp.zoho.com',
        smtp_port: 465,
        smtp_secure: true
    },
    {
        id: 'yahoo',
        label: 'Yahoo Mail',
        imap_host: 'imap.mail.yahoo.com',
        imap_port: 993,
        imap_secure: true,
        smtp_host: 'smtp.mail.yahoo.com',
        smtp_port: 465,
        smtp_secure: true
    },
    { id: 'custom', label: 'Personalizado' }
];

export const detectMailPreset = (imapHost, smtpHost) => {
    const found = MAIL_PRESETS.find(
        (p) => p.imap_host &&
            p.imap_host.toLowerCase() === String(imapHost || '').toLowerCase() &&
            p.smtp_host.toLowerCase() === String(smtpHost || '').toLowerCase()
    );
    return found ? found.id : 'custom';
};

export const CONTACT_CATEGORIES = ['SIPE', 'Interno', 'Bancos', 'Combustible', 'CMI', 'Facturación', 'Seguros', 'Proveedor', 'Externo'];
export const PRIORITY_CONTACT_DOMAINS = ['sipesv.com', 'andelsa.com.sv', 'somoscmi.com'];

export const isPriorityContactEmail = (email) => {
    const clean = String(email || '').trim().toLowerCase();
    const at = clean.lastIndexOf('@');
    if (at <= 0) return false;
    const domain = clean.slice(at + 1);
    return PRIORITY_CONTACT_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`));
};

export const DOCUMENT_TEMPLATE_DEFS = [
    {
        key: 'general',
        label: 'Correo General / Ejecutivo',
        variables: ['{{destinatario}}', '{{fecha}}', '{{usuario}}'],
        defaultSubject: 'Seguimiento - {{fecha}}',
        defaultBody: 'Estimado/a {{destinatario}},\n\nLe comparto la información solicitada correspondiente a la fecha {{fecha}}.\n\nQuedo atento a sus comentarios.\n\nSaludos cordiales.'
    },
    {
        key: 'bancos',
        label: 'Bancos y Conciliación',
        variables: ['{{cuenta}}', '{{periodo}}', '{{saldo}}'],
        defaultSubject: 'Consulta bancaria - {{cuenta}} ({{periodo}})',
        defaultBody: 'Estimados,\n\nSolicitamos confirmación respecto a los movimientos de la cuenta {{cuenta}} para el período {{periodo}}.\n\nSaludos cordiales.'
    },
    {
        key: 'pagos',
        label: 'Comprobante de Pago',
        variables: ['{{proveedor}}', '{{referencia}}', '{{monto}}', '{{fecha}}'],
        defaultSubject: 'Comprobante de pago - {{referencia}}',
        defaultBody: 'Estimados {{proveedor}},\n\nAdjuntamos comprobante de pago por {{monto}} con referencia {{referencia}}, aplicado el {{fecha}}.\n\nFavor confirmar de recibido.\n\nSaludos cordiales.'
    },
    {
        key: 'pedidos',
        label: 'Pedidos de Combustible',
        variables: ['{{estacion}}', '{{pedido}}', '{{fecha}}'],
        defaultSubject: 'Pedido de combustible {{pedido}} - {{estacion}}',
        defaultBody: 'Estimados,\n\nCompartimos detalle del pedido de combustible #{{pedido}} para la estación {{estacion}} con fecha {{fecha}}.\n\nSaludos cordiales.'
    },
    {
        key: 'reporte',
        label: 'Envío de Reporte Gerencial',
        variables: ['{{reporte}}', '{{periodo}}', '{{fecha}}'],
        defaultSubject: 'Reporte: {{reporte}} ({{periodo}})',
        defaultBody: 'Estimados,\n\nSe adjunta el reporte "{{reporte}}" correspondiente al período {{periodo}}.\n\nSaludos cordiales.'
    }
];

const CLIENT_EMAIL_REGEX = /^[^\s@<>(),;:"'[\]\\]+@[^\s@<>(),;:"'[\]\\]+\.[^\s@<>(),;:"'[\]\\]{2,}$/;

export const isValidClientEmail = (addr) => {
    const clean = String(addr || '').trim();
    return clean.length <= 254 && CLIENT_EMAIL_REGEX.test(clean);
};

export const splitRecipientTokens = (raw) => {
    if (raw === undefined || raw === null || raw === '') return { validEmails: [], invalidTokens: [] };
    const segments = Array.isArray(raw)
        ? raw.flatMap((item) => String(item ?? '').split(/[,;\r\n]+/))
        : String(raw).split(/[,;\r\n]+/);

    const candidates = [];
    for (const seg of segments) {
        const trimmed = seg.trim();
        if (!trimmed) continue;
        if (trimmed.includes('<') && trimmed.includes('>')) {
            const matches = Array.from(trimmed.matchAll(/<([^<>]+)>/g)).map((m) => m[1].trim()).filter(Boolean);
            if (matches.length > 0) { candidates.push(...matches); continue; }
        }
        if (/\s/.test(trimmed)) {
            const parts = trimmed.split(/\s+/).filter(Boolean);
            if (parts.length > 1 && parts.every((p) => p.includes('@'))) { candidates.push(...parts); continue; }
        }
        candidates.push(trimmed);
    }

    const seen = new Set();
    const validEmails = [];
    const invalidTokens = [];
    for (const cand of candidates) {
        if (isValidClientEmail(cand)) {
            const lower = cand.toLowerCase();
            if (!seen.has(lower)) { seen.add(lower); validEmails.push(cand); }
        } else {
            invalidTokens.push(cand);
        }
    }
    return { validEmails, invalidTokens };
};

export const mergeRecipientEmail = (currentValue, newEmail) => {
    const currentParsed = splitRecipientTokens(currentValue);
    const incomingParsed = splitRecipientTokens(newEmail);
    const seen = new Set(currentParsed.validEmails.map((e) => e.toLowerCase()));
    const merged = [...currentParsed.validEmails];
    for (const addr of incomingParsed.validEmails) {
        const lower = addr.toLowerCase();
        if (!seen.has(lower)) { seen.add(lower); merged.push(addr); }
    }
    return merged.join(', ');
};

const OUTGOING_FOLDER_PATTERN = /(^|[./\s_-])(sent|sent items|sent messages|sent mail|enviados|elementos enviados|correos enviados|drafts|borradores)($|[./\s_-])/i;

export const isOutgoingMailbox = (folderPath = '', mailboxes = [], sentFolderPref = '') => {
    const cleanFolder = String(folderPath || '').trim();
    if (!cleanFolder) return false;
    const lowerFolder = cleanFolder.toLowerCase();
    const cleanPref = String(sentFolderPref || '').trim().toLowerCase();
    if (cleanPref && lowerFolder === cleanPref) return true;
    const matchedBox = Array.isArray(mailboxes)
        ? mailboxes.find((mb) => String(mb?.path || '').trim().toLowerCase() === lowerFolder)
        : null;
    if (matchedBox?.specialUse === '\\Sent' || matchedBox?.specialUse === '\\Drafts') return true;
    if (OUTGOING_FOLDER_PATTERN.test(cleanFolder)) return true;
    if (matchedBox?.name && OUTGOING_FOLDER_PATTERN.test(String(matchedBox.name))) return true;
    return false;
};

export const formatEmailParty = (party) => {
    if (!party || typeof party !== 'object') return '';
    const name = String(party.name || '').trim();
    const address = String(party.address || '').trim();
    if (name && address && name.toLowerCase() !== address.toLowerCase()) return `${name} <${address}>`;
    return address || name || '';
};

export const formatMessageListSummary = (msg = {}, { isOutgoing = false, ownEmail = '' } = {}) => {
    const cleanOwn = String(ownEmail || '').trim().toLowerCase();
    const fromFormatted = formatEmailParty(msg.from) || 'Desconocido';
    const fromAddr = String(msg.from?.address || '').trim();
    const toList = Array.isArray(msg.to) ? msg.to.map(formatEmailParty).filter(Boolean) : [];
    const ccList = Array.isArray(msg.cc) ? msg.cc.map(formatEmailParty).filter(Boolean) : [];

    if (isOutgoing) {
        const primaryLabel = toList.length > 0 ? `Para: ${toList.join(', ')}` : (ccList.length > 0 ? `CC: ${ccList.join(', ')}` : 'Para: (Sin destinatario)');
        const secondaryLabel = toList.length > 0 && ccList.length > 0 ? `CC: ${ccList.join(', ')}` : '';
        return { primaryLabel, secondaryLabel, mailboxLabel: fromAddr || ownEmail || '' };
    }
    const isSentByMe = Boolean(cleanOwn && fromAddr.toLowerCase() === cleanOwn && toList.length > 0);
    return { primaryLabel: fromFormatted, secondaryLabel: isSentByMe ? `Para: ${toList.join(', ')}` : '', mailboxLabel: '' };
};

export const resolveReplyRecipients = (detail = {}, { ownEmail = '', replyAll = false } = {}) => {
    const cleanOwn = String(ownEmail || '').trim().toLowerCase();
    const fromAddr = String(detail?.from?.[0]?.address || '').trim();
    const replyToAddr = String(detail?.replyTo?.[0]?.address || '').trim();
    const isOwnSent = Boolean(cleanOwn && fromAddr.toLowerCase() === cleanOwn);
    const toAddrs = Array.isArray(detail?.to) ? detail.to.map((t) => String(t?.address || '').trim()).filter(Boolean) : [];
    const ccAddrs = Array.isArray(detail?.cc) ? detail.cc.map((c) => String(c?.address || '').trim()).filter(Boolean) : [];
    const primaryTo = (isOwnSent && toAddrs.length > 0) ? toAddrs.join(', ') : (replyToAddr || fromAddr || toAddrs.join(', '));
    if (!replyAll) return { to: primaryTo, cc: '' };
    const excluded = new Set(primaryTo.split(/[,;]+/).map((s) => s.trim().toLowerCase()).filter(Boolean));
    if (cleanOwn) excluded.add(cleanOwn);
    const extraCc = [];
    for (const addr of [...toAddrs, ...ccAddrs]) {
        const lower = addr.toLowerCase();
        if (!excluded.has(lower)) { excluded.add(lower); extraCc.push(addr); }
    }
    return { to: primaryTo, cc: extraCc.join(', ') };
};

const SAFE_CID_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/gif', 'image/webp', 'image/bmp']);

export const resolveInlineCidImages = (rawHtml, attachments = []) => {
    const html = String(rawHtml || '');
    if (!html || !/cid:/i.test(html) || !Array.isArray(attachments) || attachments.length === 0) return html;
    const cidMap = new Map();
    for (const att of attachments) {
        if (!att || !att.contentBase64) continue;
        const rawMime = String(att.contentType || '').split(';')[0].trim().toLowerCase();
        const mime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
        if (!SAFE_CID_IMAGE_MIMES.has(mime)) continue;
        const dataUri = `data:${mime};base64,${String(att.contentBase64).replace(/\s+/g, '')}`;
        if (att.contentId) {
            const cleanCid = String(att.contentId).trim().replace(/^<|>$/g, '').toLowerCase();
            if (cleanCid) {
                cidMap.set(cleanCid, dataUri);
                const atIdx = cleanCid.indexOf('@');
                if (atIdx > 0) cidMap.set(cleanCid.slice(0, atIdx), dataUri);
            }
        }
        if (att.filename) {
            const cleanName = String(att.filename).trim().toLowerCase();
            if (cleanName && !cidMap.has(cleanName)) cidMap.set(cleanName, dataUri);
        }
    }
    if (cidMap.size === 0) return html;
    return html.replace(/\bsrc\s*=\s*(?:"cid:([^"]+)"|'cid:([^']+)')/gi, (match, dCid, sCid) => {
        const rawRef = String(dCid ?? sCid ?? '').trim().replace(/^<|>$/g, '').toLowerCase();
        const resolved = cidMap.get(rawRef) || cidMap.get(rawRef.split('@')[0]);
        return resolved ? `src="${resolved}"` : match;
    });
};

export const formatBytes = (bytes = 0) => {
    const n = Number(bytes || 0);
    if (!Number.isFinite(n) || n <= 0) return '0 B';
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(2)} MB`;
};

export const MAX_USER_EMAIL_ACCOUNTS = 2;

export const isOutlookEmailDomain = (email = '') => {
    const clean = String(email || '').trim().toLowerCase();
    const at = clean.lastIndexOf('@');
    if (at <= 0) return false;
    const domain = clean.slice(at + 1);
    return /^(outlook|hotmail|live|msn)\.[a-z.]{2,}$/i.test(domain);
};

export const extractEmailAccounts = (config) => {
    if (!config || typeof config !== 'object') return [];
    if (Array.isArray(config.accounts) && config.accounts.length > 0) {
        return config.accounts;
    }
    return config.configured ? [config] : [];
};

export const resolveActiveEmailAccount = (config, selectedAccountId = null) => {
    const accounts = extractEmailAccounts(config);
    if (accounts.length === 0) return config || null;
    if (selectedAccountId) {
        const match = accounts.find((acc) => String(acc?.id) === String(selectedAccountId));
        if (match) return match;
    }
    return accounts.find((acc) => acc?.is_primary) || accounts[0];
};

export const formatEmailAccountShortLabel = (account) => {
    if (!account) return '';
    const label = String(account.account_label || '').trim();
    const email = String(account.email || '').trim();
    if (label && email) return `${label} · ${email}`;
    return email || label || 'Cuenta de correo';
};

const EMAIL_DRAFT_PREFIX = 'sipe_email_draft_v1_';

const draftStorageKey = (userId, accountId = '') => {
    const uidPart = userId || 'anon';
    const accPart = accountId ? `_${String(accountId).trim()}` : '';
    return `${EMAIL_DRAFT_PREFIX}${uidPart}${accPart}`;
};

export const loadEmailDraft = (userId, accountId = '') => {
    try {
        const raw = localStorage.getItem(draftStorageKey(userId, accountId));
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') return null;
        const hasContent = Boolean(parsed.to?.trim() || parsed.cc?.trim() || parsed.subject?.trim() || String(parsed.bodyHtml || '').replace(/<[^>]+>/g, '').trim());
        return hasContent ? parsed : null;
    } catch { return null; }
};

export const saveEmailDraft = (userId, draft, accountId = '') => {
    try {
        const key = draftStorageKey(userId, accountId);
        const hasContent = Boolean(draft?.to?.trim() || draft?.cc?.trim() || draft?.subject?.trim() || String(draft?.bodyHtml || '').replace(/<[^>]+>/g, '').trim());
        if (!hasContent) { localStorage.removeItem(key); return false; }
        localStorage.setItem(key, JSON.stringify({
            to: String(draft.to || '').slice(0, 1000),
            cc: String(draft.cc || '').slice(0, 1000),
            bcc: String(draft.bcc || '').slice(0, 1000),
            subject: String(draft.subject || '').slice(0, 300),
            bodyHtml: String(draft.bodyHtml || '').slice(0, 180000),
            updatedAt: new Date().toISOString()
        }));
        return true;
    } catch { return false; }
};

export const clearEmailDraft = (userId, accountId = '') => {
    try { localStorage.removeItem(draftStorageKey(userId, accountId)); } catch { /* noop */ }
};

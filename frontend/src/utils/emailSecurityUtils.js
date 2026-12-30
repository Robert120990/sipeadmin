export const INTERNAL_CORPORATE_DOMAINS = ['sipesv.com', 'andelsa.com.sv', 'somoscmi.com'];

export const PUBLIC_EMAIL_DOMAINS = new Set([
    'gmail.com', 'googlemail.com',
    'outlook.com', 'outlook.es', 'hotmail.com', 'hotmail.es', 'live.com', 'live.com.mx', 'msn.com',
    'yahoo.com', 'yahoo.es', 'ymail.com',
    'icloud.com', 'me.com', 'mac.com',
    'proton.me', 'protonmail.com', 'pm.me',
    'aol.com', 'zoho.com', 'gmx.com', 'yandex.com', 'mail.com'
]);

const EMAIL_RE = /^[^\s@<>(),;:"'[\]\\]+@[^\s@<>(),;:"'[\]\\]+\.[^\s@<>(),;:"'[\]\\]{2,}$/;
const DOMAIN_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

export const normalizeTrustedSender = (raw) => {
    if (raw && typeof raw === 'object') {
        return normalizeTrustedSender(raw.address || raw.email || '');
    }
    const clean = String(raw || '').trim().toLowerCase();
    const match = clean.match(/<([^<>@\s]+@[^<>@\s]+)>/);
    const addr = (match ? match[1] : clean).trim();
    return EMAIL_RE.test(addr) ? addr : '';
};

export const normalizeTrustedDomain = (raw) => {
    const clean = String(raw || '').trim().toLowerCase().replace(/^@+/, '');
    if (!clean || !DOMAIN_RE.test(clean)) return '';
    return clean;
};

export const extractEmailDomain = (rawEmail) => {
    const addr = normalizeTrustedSender(rawEmail);
    if (!addr) return '';
    const at = addr.lastIndexOf('@');
    return at > 0 ? addr.slice(at + 1) : '';
};

export const isPublicEmailDomain = (rawDomain) => {
    const clean = String(rawDomain || '').trim().toLowerCase().replace(/^@+/, '');
    return Boolean(clean && PUBLIC_EMAIL_DOMAINS.has(clean));
};

const domainMatchesTarget = (senderDomain, targetDomain) => {
    if (!senderDomain || !targetDomain) return false;
    return senderDomain === targetDomain || senderDomain.endsWith(`.${targetDomain}`);
};

export const evaluateSenderTrust = ({
    senderEmail = '',
    accountEmail = '',
    preferences = {},
    contacts = [],
    isOutgoing = false
} = {}) => {
    const prefs = preferences && typeof preferences === 'object' ? preferences : {};
    const normalizedSender = normalizeTrustedSender(senderEmail);
    const normalizedAccount = normalizeTrustedSender(accountEmail);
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

    const trustedSenders = Array.isArray(prefs.trustedSenders)
        ? prefs.trustedSenders.map((s) => normalizeTrustedSender(s)).filter(Boolean)
        : [];
    if (trustedSenders.includes(normalizedSender)) {
        return {
            trusted: true,
            reason: 'trusted_sender',
            reasonLabel: 'Remitente seguro configurado',
            senderEmail: normalizedSender,
            senderDomain,
            isPublicDomain
        };
    }

    const trustedDomains = Array.isArray(prefs.trustedDomains)
        ? prefs.trustedDomains.map((d) => normalizeTrustedDomain(d)).filter((d) => d && !isPublicEmailDomain(d))
        : [];
    if (senderDomain && trustedDomains.some((d) => domainMatchesTarget(senderDomain, d))) {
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
        const internalList = [...INTERNAL_CORPORATE_DOMAINS];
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
        const inContacts = contacts.some((c) => normalizeTrustedSender(c?.email || c) === normalizedSender);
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
};

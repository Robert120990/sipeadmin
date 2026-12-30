import { MAIL_PRESETS } from './emailSettingsUtils.js';

export const POST_UPDATE_EMAIL_PROMPT_KEY = 'sipe_post_update_email_prompt';
export const EMAIL_ONBOARDING_SNOOZE_MS = 24 * 60 * 60 * 1000; // 24 horas

const getOnboardingStorageKey = (userId) => `sipe_email_onboarding_v1:${userId || 'anon'}`;

export function markPostUpdateEmailPrompt() {
    try {
        if (typeof localStorage !== 'undefined') {
            localStorage.setItem(POST_UPDATE_EMAIL_PROMPT_KEY, '1');
        }
    } catch {
        // noop
    }
}

export function hasPostUpdateEmailPrompt() {
    try {
        return typeof localStorage !== 'undefined' && localStorage.getItem(POST_UPDATE_EMAIL_PROMPT_KEY) === '1';
    } catch {
        return false;
    }
}

export function clearPostUpdateEmailPrompt() {
    try {
        if (typeof localStorage !== 'undefined') {
            localStorage.removeItem(POST_UPDATE_EMAIL_PROMPT_KEY);
        }
    } catch {
        // noop
    }
}

export function loadEmailOnboardingState(userId) {
    try {
        if (typeof localStorage === 'undefined' || !userId) return {};
        const raw = localStorage.getItem(getOnboardingStorageKey(userId));
        if (!raw) return {};
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
        return {};
    }
}

export function saveEmailOnboardingState(userId, patch = {}) {
    try {
        if (typeof localStorage === 'undefined' || !userId) return {};
        const prev = loadEmailOnboardingState(userId);
        const next = { ...prev, ...patch };
        localStorage.setItem(getOnboardingStorageKey(userId), JSON.stringify(next));
        return next;
    } catch {
        return {};
    }
}

/**
 * Determina si se debe mostrar automáticamente el modal para configurar el correo
 * tras actualizar la aplicación o al ingresar a una nueva versión sin correo configurado.
 */
export function shouldPromptEmailOnboarding({
    configured = false,
    canConfigure = true,
    appVersion = '',
    postUpdateFlag = false,
    currentPath = '/dashboard',
    nowMs = Date.now(),
    state = {}
} = {}) {
    if (configured || !canConfigure) return false;
    if (String(currentPath || '').startsWith('/dashboard/correo')) return false;

    // Si el usuario acaba de aplicar una actualización en UpdateNotifier, siempre solicitar una vez.
    if (postUpdateFlag) return true;

    const cleanVersion = String(appVersion || '').trim();
    const safeState = state && typeof state === 'object' ? state : {};

    // Si el usuario omitió explícitamente en esta versión, esperar hasta la siguiente actualización.
    if (cleanVersion && safeState.dismissedVersion === cleanVersion) {
        return false;
    }

    // Si se actualizó a una versión nueva distinta a la última donde se le mostró el aviso, solicitar nuevamente.
    if (cleanVersion && safeState.lastPromptedVersion && safeState.lastPromptedVersion !== cleanVersion) {
        return true;
    }

    // Si pospuso con "Recordarme más tarde", respetar la ventana de espera (24h).
    const snoozeUntil = Number(safeState.snoozeUntil || 0);
    if (snoozeUntil > nowMs) {
        return false;
    }

    return true;
}

/**
 * Sugiere un preset de servidor IMAP/SMTP a partir del dominio del correo ingresado.
 */
export function detectPresetSuggestionByEmail(email) {
    const clean = String(email || '').trim().toLowerCase();
    const at = clean.lastIndexOf('@');
    if (at <= 0) return null;
    const domain = clean.slice(at + 1);
    if (!domain) return null;

    if (domain === 'gmail.com' || domain === 'googlemail.com') {
        return MAIL_PRESETS.find((p) => p.id === 'gmail') || null;
    }
    if (['outlook.com', 'hotmail.com', 'live.com', 'msn.com', 'outlook.es', 'hotmail.es'].includes(domain)) {
        return MAIL_PRESETS.find((p) => p.id === 'outlook') || null;
    }
    if (domain === 'zoho.com' || domain === 'zohomail.com') {
        return MAIL_PRESETS.find((p) => p.id === 'zoho') || null;
    }
    if (domain === 'yahoo.com' || domain === 'yahoo.es' || domain === 'ymail.com') {
        return MAIL_PRESETS.find((p) => p.id === 'yahoo') || null;
    }
    if (domain === 'sipesv.com' || domain === 'andelsa.com.sv') {
        return MAIL_PRESETS.find((p) => p.id === 'cpanel') || null;
    }
    return null;
}

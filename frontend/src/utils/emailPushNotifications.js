const PUSH_STATE_PREFIX = 'sipe_email_push_state_v1_';
const DESKTOP_ENABLED_KEY = 'sipe_desktop_notifications_enabled';
const DESKTOP_ICON_URL = '/icons/icon-192.png';
const MAX_TRACKED_IDS = 80;

const sanitizeText = (value, maxLen = 180) => String(value ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);

export const isPushNotificationSupported = () => (
    typeof window !== 'undefined' && typeof window.Notification !== 'undefined'
);

export const getNotificationPermission = () => {
    if (!isPushNotificationSupported()) return 'unsupported';
    try { return window.Notification.permission || 'default'; } catch { return 'unsupported'; }
};

export const getDesktopNotificationsEnabled = () => {
    try {
        const raw = localStorage.getItem(DESKTOP_ENABLED_KEY);
        if (raw === null) return true;
        return raw !== 'false' && raw !== '0';
    } catch { return true; }
};

export const setDesktopNotificationsEnabled = (enabled) => {
    const next = Boolean(enabled);
    try {
        localStorage.setItem(DESKTOP_ENABLED_KEY, next ? 'true' : 'false');
    } catch { /* noop */ }
    if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
        window.dispatchEvent(new CustomEvent('sipe:push-permission-changed', {
            detail: { permission: getNotificationPermission(), enabled: next }
        }));
    }
    return next;
};

export const requestPushNotificationPermission = async () => {
    if (!isPushNotificationSupported()) return { supported: false, permission: 'unsupported' };
    try {
        let resolved = window.Notification.permission || 'default';
        if (resolved !== 'granted' && resolved !== 'denied') {
            resolved = (await window.Notification.requestPermission()) || 'default';
        }
        if (resolved === 'granted') {
            setDesktopNotificationsEnabled(true);
        } else if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
            window.dispatchEvent(new CustomEvent('sipe:push-permission-changed', {
                detail: { permission: resolved }
            }));
        }
        return { supported: true, permission: resolved };
    } catch {
        return { supported: true, permission: getNotificationPermission() };
    }
};

const keyFor = (userId, email = '') => `${PUSH_STATE_PREFIX}${userId || 'anon'}_${String(email || '').trim().toLowerCase()}`;

export const loadEmailPushState = (userId, email = '') => {
    const empty = { lastSeenUid: 0, lastFailedCheckAt: '', notifiedUids: [], notifiedFailedIds: [], lastPollAt: 0 };
    try {
        const raw = localStorage.getItem(keyFor(userId, email));
        if (!raw) return empty;
        const parsed = JSON.parse(raw);
        return {
            lastSeenUid: Math.max(0, Number(parsed?.lastSeenUid || 0)),
            lastFailedCheckAt: String(parsed?.lastFailedCheckAt || ''),
            notifiedUids: Array.isArray(parsed?.notifiedUids) ? parsed.notifiedUids.slice(-MAX_TRACKED_IDS) : [],
            notifiedFailedIds: Array.isArray(parsed?.notifiedFailedIds) ? parsed.notifiedFailedIds.slice(-MAX_TRACKED_IDS) : [],
            lastPollAt: Number(parsed?.lastPollAt || 0)
        };
    } catch { return empty; }
};

export const saveEmailPushState = (userId, email = '', patch = {}) => {
    try {
        const prev = loadEmailPushState(userId, email);
        const next = {
            ...prev,
            ...patch,
            notifiedUids: Array.from(new Set(patch.notifiedUids ?? prev.notifiedUids)).slice(-MAX_TRACKED_IDS),
            notifiedFailedIds: Array.from(new Set(patch.notifiedFailedIds ?? prev.notifiedFailedIds)).slice(-MAX_TRACKED_IDS)
        };
        localStorage.setItem(keyFor(userId, email), JSON.stringify(next));
        return next;
    } catch { return null; }
};

export const playEmailNotificationSound = (kind = 'incoming') => {
    const AudioCtx = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;
    if (!AudioCtx) return false;
    try {
        const ctx = new AudioCtx();
        if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
            ctx.resume().catch?.(() => {});
        }
        const now = ctx.currentTime;
        const notes = kind === 'failed'
            ? [{ freq: 392, start: 0, dur: 0.14 }, { freq: 311, start: 0.16, dur: 0.2 }]
            : [{ freq: 659.25, start: 0, dur: 0.11 }, { freq: 880, start: 0.12, dur: 0.16 }];
        for (const n of notes) {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = kind === 'failed' ? 'triangle' : 'sine';
            osc.frequency.setValueAtTime(n.freq, now + n.start);
            gain.gain.setValueAtTime(0.001, now + n.start);
            gain.gain.exponentialRampToValueAtTime(0.07, now + n.start + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.dur);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now + n.start);
            osc.stop(now + n.start + n.dur + 0.02);
        }
        setTimeout(() => {
            try {
                if (ctx.state !== 'closed' && typeof ctx.close === 'function') {
                    ctx.close().catch?.(() => {});
                }
            } catch { /* noop */ }
        }, 650);
        return true;
    } catch { return false; }
};

export const updateUnreadDesktopBadge = (count = 0) => {
    const n = Math.max(0, Number.parseInt(String(count || 0), 10) || 0);
    if (typeof document !== 'undefined') {
        const cleanBase = String(document.title || 'SIPE Admin').replace(/^\(\d+\)\s*/, '').trim() || 'SIPE Admin';
        document.title = n > 0 ? `(${n}) ${cleanBase}` : cleanBase;
    }
    if (typeof navigator !== 'undefined') {
        try {
            if (n > 0 && typeof navigator.setAppBadge === 'function') {
                navigator.setAppBadge(n).catch?.(() => {});
            } else if (n === 0 && typeof navigator.clearAppBadge === 'function') {
                navigator.clearAppBadge().catch?.(() => {});
            }
        } catch { /* noop */ }
    }
};

export const showSystemPushNotification = async ({
    title,
    body,
    tag = 'sipe-email-push',
    data = { view: 'email', tab: 'inbox' },
    requireInteraction = false,
    renotify = true,
    playSound = false,
    soundKind = 'incoming',
    onClick
} = {}) => {
    if (!title) return { shown: false, reason: 'empty' };
    if (playSound) playEmailNotificationSound(soundKind);

    const perm = getNotificationPermission();
    if (perm !== 'granted') return { shown: false, reason: perm };

    const cleanTitle = sanitizeText(title, 120);
    const cleanBody = sanitizeText(body, 260);
    const desktopOptions = {
        body: cleanBody,
        icon: DESKTOP_ICON_URL,
        badge: DESKTOP_ICON_URL,
        tag: String(tag || '').trim() || 'sipe-email-push',
        renotify: Boolean(renotify),
        requireInteraction: Boolean(requireInteraction),
        silent: false,
        data
    };

    // 1. Entrega directa de escritorio (Windows/macOS/Linux Chrome, Edge, Firefox, Safari)
    if (typeof window !== 'undefined' && typeof window.Notification === 'function') {
        try {
            const notif = new window.Notification(cleanTitle, desktopOptions);
            notif.onclick = () => {
                try { window.focus?.(); } catch { /* noop */ }
                if (typeof onClick === 'function') onClick();
                try { notif.close?.(); } catch { /* noop */ }
            };
            return { shown: true, via: 'desktop-notification' };
        } catch {
            // Android Chrome / PWA móvil restringe constructor Notification -> respaldo con SW
        }
    }

    // 2. Respaldo mediante Service Worker (PWA / móviles)
    try {
        if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
            const reg = await navigator.serviceWorker.getRegistration();
            if (reg && typeof reg.showNotification === 'function') {
                await reg.showNotification(cleanTitle, desktopOptions);
                return { shown: true, via: 'service-worker' };
            }
        }
    } catch { /* noop */ }

    return { shown: false, reason: 'error' };
};

export const notifyEmailConfigUpdated = () => {
    if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
        window.dispatchEvent(new CustomEvent('sipe-email-config-updated'));
    }
};

export const triggerManualEmailPushCheck = () => {
    if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
        window.dispatchEvent(new CustomEvent('sipe-email-force-check'));
    }
};

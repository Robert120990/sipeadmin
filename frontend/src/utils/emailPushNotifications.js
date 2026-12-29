const PUSH_STATE_PREFIX = 'sipe_email_push_state_v1_';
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

export const requestPushNotificationPermission = async () => {
    if (!isPushNotificationSupported()) return { supported: false, permission: 'unsupported' };
    try {
        if (window.Notification.permission === 'granted' || window.Notification.permission === 'denied') {
            return { supported: true, permission: window.Notification.permission };
        }
        const permission = await window.Notification.requestPermission();
        return { supported: true, permission: permission || 'default' };
    } catch {
        return { supported: true, permission: getNotificationPermission() };
    }
};

const keyFor = (userId, email = '') => `${PUSH_STATE_PREFIX}${userId || 'anon'}_${String(email || '').trim().toLowerCase()}`;

export const loadEmailPushState = (userId, email = '') => {
    const empty = { lastSeenUid: 0, lastFailedCheckAt: '', notifiedUids: [], notifiedFailedIds: [] };
    try {
        const raw = localStorage.getItem(keyFor(userId, email));
        if (!raw) return empty;
        const parsed = JSON.parse(raw);
        return {
            lastSeenUid: Math.max(0, Number(parsed?.lastSeenUid || 0)),
            lastFailedCheckAt: String(parsed?.lastFailedCheckAt || ''),
            notifiedUids: Array.isArray(parsed?.notifiedUids) ? parsed.notifiedUids.slice(-MAX_TRACKED_IDS) : [],
            notifiedFailedIds: Array.isArray(parsed?.notifiedFailedIds) ? parsed.notifiedFailedIds.slice(-MAX_TRACKED_IDS) : []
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
        setTimeout(() => { try { ctx.close?.(); } catch { /* noop */ } }, 650);
        return true;
    } catch { return false; }
};

export const showSystemPushNotification = ({ title, body, tag = 'sipe-email-push', playSound = false, soundKind = 'incoming', onClick } = {}) => {
    if (!title) return false;
    if (playSound) playEmailNotificationSound(soundKind);
    if (getNotificationPermission() !== 'granted') return false;
    try {
        const notif = new window.Notification(sanitizeText(title, 120), {
            body: sanitizeText(body, 260),
            icon: '/icons/icon-192.png',
            tag
        });
        notif.onclick = () => {
            try { window.focus?.(); } catch { /* noop */ }
            if (typeof onClick === 'function') onClick();
            try { notif.close?.(); } catch { /* noop */ }
        };
        return true;
    } catch { return false; }
};

export const notifyEmailConfigUpdated = () => {
    if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
        window.dispatchEvent(new CustomEvent('sipe-email-config-updated'));
    }
};

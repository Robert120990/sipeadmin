import { useEffect, useRef } from 'react';
import api from '../../services/api';
import {
    getDesktopNotificationsEnabled,
    loadEmailPushState,
    playEmailNotificationSound,
    saveEmailPushState,
    showSystemPushNotification,
    updateUnreadDesktopBadge
} from '../../utils/emailPushNotifications';
import { extractEmailAccounts } from '../../utils/emailSettingsUtils';

const TARGET_ACCOUNT_SESSION_KEY = 'sipe_email_target_account_id';

const normalizeAccountPrefs = (acc) => {
    const p = acc?.preferences || {};
    return {
        pushNotifyIncoming: p.pushNotifyIncoming !== false,
        pushNotifyFailed: p.pushNotifyFailed !== false,
        pushSoundEnabled: p.pushSoundEnabled !== false,
        pushCheckIntervalMinutes: Number(p.pushCheckIntervalMinutes ?? 1)
    };
};

export default function EmailPushWatcher({ user, enabled = false, onOpenEmail }) {
    const timerRef = useRef(null);
    const accountsRef = useRef([]);
    const unseenByAccountRef = useRef({});
    const busyRef = useRef(false);
    const onOpenEmailRef = useRef(onOpenEmail);
    onOpenEmailRef.current = onOpenEmail;

    useEffect(() => {
        if (!enabled || !user?.id) {
            updateUnreadDesktopBadge(0);
            return undefined;
        }
        let cancelled = false;

        const openAccountInUi = (accountId) => {
            if (accountId) {
                try {
                    sessionStorage.setItem(TARGET_ACCOUNT_SESSION_KEY, String(accountId));
                } catch { /* noop */ }
                if (typeof CustomEvent === 'function') {
                    window.dispatchEvent(new CustomEvent('sipe-email-select-account', { detail: { accountId } }));
                }
            }
            onOpenEmailRef.current?.();
        };

        const checkSingleAccount = async (acc, { force = false, multiAccount = false } = {}) => {
            if (!acc || !acc.email || cancelled) return;
            const prefs = normalizeAccountPrefs(acc);
            if (!prefs.pushNotifyIncoming && !prefs.pushNotifyFailed && !force) return;

            const state = loadEmailPushState(user.id, acc.email);
            // Deduplicación ligera entre pestañas abiertas (12s), omitida en verificación manual
            if (!force && state.lastPollAt && (Date.now() - state.lastPollAt) < 12 * 1000) return;

            saveEmailPushState(user.id, acc.email, { lastPollAt: Date.now() });

            try {
                const { data } = await api.get('/email/notifications/check', {
                    params: {
                        accountId: acc.id || undefined,
                        sinceUid: state.lastSeenUid || 0,
                        sinceFailedAt: state.lastFailedCheckAt || undefined
                    }
                });
                if (!data?.configured || cancelled) return;

                const accountEmail = data.email || acc.email;
                const accountTag = acc.account_label || accountEmail;
                const freshState = loadEmailPushState(user.id, accountEmail);
                const desktopEnabled = getDesktopNotificationsEnabled();

                const inbox = data.inbox;
                if (inbox && !inbox.error) {
                    if (typeof inbox.unseen === 'number') {
                        unseenByAccountRef.current[acc.id || accountEmail] = inbox.unseen;
                        const totalUnseen = Object.values(unseenByAccountRef.current)
                            .reduce((sum, n) => sum + (Number.isFinite(n) ? n : 0), 0);
                        updateUnreadDesktopBadge(totalUnseen);
                    }
                    if (Number(inbox.latestUid || 0) > freshState.lastSeenUid) {
                        const fresh = Array.isArray(inbox.newMessages)
                            ? inbox.newMessages.filter((m) => !freshState.notifiedUids.includes(String(m.uid)))
                            : [];
                        if (!inbox.initialized && prefs.pushNotifyIncoming && fresh.length > 0) {
                            const first = fresh[0];
                            const accountPrefix = multiAccount ? `[${accountTag}] ` : '';
                            const title = fresh.length === 1
                                ? `${accountPrefix}Nuevo correo de ${first.from?.name || first.from?.address || 'Remitente'}`
                                : `${accountPrefix}${fresh.length} correos nuevos en ${accountEmail}`;
                            const body = first.subject || '(Sin asunto)';

                            if (desktopEnabled) {
                                showSystemPushNotification({
                                    title,
                                    body,
                                    tag: `sipe-email-in-${acc.id || accountEmail}-${first.uid}`,
                                    playSound: Boolean(prefs.pushSoundEnabled),
                                    soundKind: 'incoming',
                                    data: { view: 'email', tab: 'inbox', accountId: acc.id || null, uid: first.uid, url: '/dashboard/correo' },
                                    onClick: () => openAccountInUi(acc.id || null)
                                });
                            } else if (prefs.pushSoundEnabled) {
                                playEmailNotificationSound('incoming');
                            }

                            if (typeof CustomEvent === 'function') {
                                window.dispatchEvent(new CustomEvent('sipe-email-new-messages', {
                                    detail: { accountId: acc.id || null, email: accountEmail }
                                }));
                            }
                        }
                        saveEmailPushState(user.id, accountEmail, {
                            lastSeenUid: Number(inbox.latestUid || freshState.lastSeenUid),
                            notifiedUids: [...freshState.notifiedUids, ...fresh.map((m) => String(m.uid))],
                            lastPollAt: Date.now()
                        });
                    }
                }

                const failedList = Array.isArray(data.failed) ? data.failed : [];
                const freshFailed = failedList.filter((f) => !freshState.notifiedFailedIds.includes(String(f.id)));
                if (prefs.pushNotifyFailed && freshFailed.length > 0) {
                    const f = freshFailed[0];
                    const failTitle = multiAccount ? `Correo no enviado (${accountTag})` : 'Correo no enviado';
                    if (desktopEnabled) {
                        showSystemPushNotification({
                            title: failTitle,
                            body: `${f.to_emails}: ${f.subject || '(Sin asunto)'}`,
                            tag: `sipe-email-fail-${f.id}`,
                            requireInteraction: true,
                            playSound: Boolean(prefs.pushSoundEnabled),
                            soundKind: 'failed',
                            data: { view: 'email', tab: 'history', accountId: acc.id || null, historyId: f.id, url: '/dashboard/correo' },
                            onClick: () => openAccountInUi(acc.id || null)
                        });
                    } else if (prefs.pushSoundEnabled) {
                        playEmailNotificationSound('failed');
                    }
                    saveEmailPushState(user.id, accountEmail, {
                        lastFailedCheckAt: new Date().toISOString(),
                        notifiedFailedIds: [...freshState.notifiedFailedIds, ...freshFailed.map((x) => String(x.id))]
                    });
                }
            } catch {
                // Silent background poll
            }
        };

        const runCheck = async ({ force = false } = {}) => {
            if (cancelled || busyRef.current) return;
            if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
            const list = accountsRef.current;
            if (!Array.isArray(list) || list.length === 0) return;

            busyRef.current = true;
            try {
                const multiAccount = list.length > 1;
                for (const acc of list) {
                    if (cancelled) break;
                    await checkSingleAccount(acc, { force, multiAccount });
                }
            } finally {
                busyRef.current = false;
            }
        };

        const init = async () => {
            try {
                const { data } = await api.get('/email/config');
                if (cancelled) return;
                const accounts = extractEmailAccounts(data);
                accountsRef.current = accounts;
                unseenByAccountRef.current = {};

                if (accounts.length === 0) {
                    updateUnreadDesktopBadge(0);
                    return;
                }

                const activeIntervals = accounts
                    .map((acc) => normalizeAccountPrefs(acc))
                    .filter((p) => p.pushCheckIntervalMinutes > 0 && (p.pushNotifyIncoming || p.pushNotifyFailed))
                    .map((p) => p.pushCheckIntervalMinutes);

                if (activeIntervals.length === 0) return;

                const minIntervalMinutes = Math.min(...activeIntervals);
                const intervalMs = Math.max(60000, minIntervalMinutes * 60000);
                runCheck({ force: false });
                timerRef.current = setInterval(() => runCheck({ force: false }), intervalMs);
            } catch {
                // User may not have email configured
            }
        };

        init();
        const onCfgUpdate = () => {
            if (timerRef.current) clearInterval(timerRef.current);
            init();
        };
        const onForceCheck = () => runCheck({ force: true });
        const onSwMessage = (e) => {
            if (e?.data?.type === 'SIPE_NOTIFICATION_CLICK' && e?.data?.payload?.view === 'email') {
                openAccountInUi(e?.data?.payload?.accountId || null);
            }
        };

        window.addEventListener('sipe-email-config-updated', onCfgUpdate);
        window.addEventListener('sipe-email-force-check', onForceCheck);
        if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
            navigator.serviceWorker.addEventListener('message', onSwMessage);
        }

        return () => {
            cancelled = true;
            if (timerRef.current) clearInterval(timerRef.current);
            window.removeEventListener('sipe-email-config-updated', onCfgUpdate);
            window.removeEventListener('sipe-email-force-check', onForceCheck);
            if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
                navigator.serviceWorker.removeEventListener('message', onSwMessage);
            }
        };
    }, [enabled, user?.id]);

    return null;
}

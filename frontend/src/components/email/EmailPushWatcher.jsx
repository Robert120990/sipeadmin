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

export default function EmailPushWatcher({ user, enabled = false, onOpenEmail }) {
    const timerRef = useRef(null);
    const emailRef = useRef('');
    const prefsRef = useRef({
        pushNotifyIncoming: true,
        pushNotifyFailed: true,
        pushSoundEnabled: true,
        pushCheckIntervalMinutes: 1
    });
    const busyRef = useRef(false);
    const onOpenEmailRef = useRef(onOpenEmail);
    onOpenEmailRef.current = onOpenEmail;

    useEffect(() => {
        if (!enabled || !user?.id) {
            updateUnreadDesktopBadge(0);
            return undefined;
        }
        let cancelled = false;

        const runCheck = async ({ force = false } = {}) => {
            if (cancelled || busyRef.current) return;
            if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
            const prefs = prefsRef.current;
            if (!prefs.pushNotifyIncoming && !prefs.pushNotifyFailed && !force) return;

            const state = loadEmailPushState(user.id, emailRef.current);
            // Deduplicación ligera entre pestañas abiertas (12s), omitida en verificación manual
            if (!force && state.lastPollAt && (Date.now() - state.lastPollAt) < 12 * 1000) return;

            busyRef.current = true;
            saveEmailPushState(user.id, emailRef.current, { lastPollAt: Date.now() });

            try {
                const { data } = await api.get('/email/notifications/check', {
                    params: {
                        sinceUid: state.lastSeenUid || 0,
                        sinceFailedAt: state.lastFailedCheckAt || undefined
                    }
                });
                if (!data?.configured || cancelled) return;
                emailRef.current = data.email || emailRef.current;
                const freshState = loadEmailPushState(user.id, emailRef.current);
                const desktopEnabled = getDesktopNotificationsEnabled();

                const inbox = data.inbox;
                if (inbox && !inbox.error) {
                    if (typeof inbox.unseen === 'number') {
                        updateUnreadDesktopBadge(inbox.unseen);
                    }
                    if (Number(inbox.latestUid || 0) > freshState.lastSeenUid) {
                        const fresh = Array.isArray(inbox.newMessages)
                            ? inbox.newMessages.filter((m) => !freshState.notifiedUids.includes(String(m.uid)))
                            : [];
                        if (!inbox.initialized && prefs.pushNotifyIncoming && fresh.length > 0) {
                            const first = fresh[0];
                            const title = fresh.length === 1
                                ? `Nuevo correo de ${first.from?.name || first.from?.address || 'Remitente'}`
                                : `${fresh.length} correos nuevos en ${data.email}`;
                            const body = first.subject || '(Sin asunto)';

                            if (desktopEnabled) {
                                showSystemPushNotification({
                                    title,
                                    body,
                                    tag: `sipe-email-in-${first.uid}`,
                                    playSound: Boolean(prefs.pushSoundEnabled),
                                    soundKind: 'incoming',
                                    data: { view: 'email', tab: 'inbox', uid: first.uid, url: '/dashboard/correo' },
                                    onClick: () => onOpenEmailRef.current?.()
                                });
                            } else if (prefs.pushSoundEnabled) {
                                playEmailNotificationSound('incoming');
                            }

                            if (typeof CustomEvent === 'function') {
                                window.dispatchEvent(new CustomEvent('sipe-email-new-messages'));
                            }
                        }
                        saveEmailPushState(user.id, emailRef.current, {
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
                    if (desktopEnabled) {
                        showSystemPushNotification({
                            title: 'Correo no enviado',
                            body: `${f.to_emails}: ${f.subject || '(Sin asunto)'}`,
                            tag: `sipe-email-fail-${f.id}`,
                            requireInteraction: true,
                            playSound: Boolean(prefs.pushSoundEnabled),
                            soundKind: 'failed',
                            data: { view: 'email', tab: 'history', historyId: f.id, url: '/dashboard/correo' },
                            onClick: () => onOpenEmailRef.current?.()
                        });
                    } else if (prefs.pushSoundEnabled) {
                        playEmailNotificationSound('failed');
                    }
                    saveEmailPushState(user.id, emailRef.current, {
                        lastFailedCheckAt: new Date().toISOString(),
                        notifiedFailedIds: [...freshState.notifiedFailedIds, ...freshFailed.map((x) => String(x.id))]
                    });
                }
            } catch {
                // Silent background poll
            } finally {
                busyRef.current = false;
            }
        };

        const init = async () => {
            try {
                const { data } = await api.get('/email/config');
                if (cancelled || !data?.configured) return;
                emailRef.current = data.email || '';
                const p = data?.preferences || {};
                const mins = Number(p.pushCheckIntervalMinutes ?? 1);
                prefsRef.current = {
                    pushNotifyIncoming: p.pushNotifyIncoming !== false,
                    pushNotifyFailed: p.pushNotifyFailed !== false,
                    pushSoundEnabled: p.pushSoundEnabled !== false,
                    pushCheckIntervalMinutes: mins
                };
                if (mins <= 0 || (!prefsRef.current.pushNotifyIncoming && !prefsRef.current.pushNotifyFailed)) {
                    return;
                }
                const intervalMs = Math.max(60000, mins * 60000);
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
                onOpenEmailRef.current?.();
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

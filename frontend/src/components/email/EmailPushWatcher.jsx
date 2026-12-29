import { useEffect, useRef } from 'react';
import api from '../../services/api';
import {
    loadEmailPushState,
    saveEmailPushState,
    showSystemPushNotification
} from '../../utils/emailPushNotifications';

export default function EmailPushWatcher({ user, enabled = false, onOpenEmail }) {
    const timerRef = useRef(null);
    const emailRef = useRef('');
    const intervalRef = useRef(60000);
    const busyRef = useRef(false);
    const onOpenEmailRef = useRef(onOpenEmail);
    onOpenEmailRef.current = onOpenEmail;

    useEffect(() => {
        if (!enabled || !user?.id) return undefined;
        let cancelled = false;

        const runCheck = async () => {
            if (cancelled || busyRef.current || document.hidden) return;
            busyRef.current = true;
            try {
                const state = loadEmailPushState(user.id, emailRef.current);
                const { data } = await api.get('/email/notifications/check', {
                    params: {
                        sinceUid: state.lastSeenUid || 0,
                        sinceFailedAt: state.lastFailedCheckAt || undefined
                    }
                });
                if (!data?.configured || cancelled) return;
                emailRef.current = data.email || emailRef.current;

                const inbox = data.inbox;
                if (inbox && !inbox.error && Number(inbox.latestUid || 0) > state.lastSeenUid) {
                    const fresh = Array.isArray(inbox.newMessages)
                        ? inbox.newMessages.filter((m) => !state.notifiedUids.includes(String(m.uid)))
                        : [];
                    if (!inbox.initialized && fresh.length > 0) {
                        const first = fresh[0];
                        showSystemPushNotification({
                            title: fresh.length === 1
                                ? `Nuevo correo de ${first.from?.name || first.from?.address || 'Remitente'}`
                                : `${fresh.length} correos nuevos en ${data.email}`,
                            body: first.subject || '(Sin asunto)',
                            tag: `sipe-email-in-${first.uid}`,
                            playSound: true,
                            soundKind: 'incoming',
                            onClick: () => onOpenEmailRef.current?.()
                        });
                        if (typeof CustomEvent === 'function') {
                            window.dispatchEvent(new CustomEvent('sipe-email-new-messages'));
                        }
                    }
                    saveEmailPushState(user.id, emailRef.current, {
                        lastSeenUid: Number(inbox.latestUid || state.lastSeenUid),
                        notifiedUids: [...state.notifiedUids, ...fresh.map((m) => String(m.uid))]
                    });
                }

                const failedList = Array.isArray(data.failed) ? data.failed : [];
                const freshFailed = failedList.filter((f) => !state.notifiedFailedIds.includes(String(f.id)));
                if (freshFailed.length > 0) {
                    const f = freshFailed[0];
                    showSystemPushNotification({
                        title: 'Correo no enviado',
                        body: `${f.to_emails}: ${f.subject || '(Sin asunto)'}`,
                        tag: `sipe-email-fail-${f.id}`,
                        playSound: true,
                        soundKind: 'failed',
                        onClick: onOpenEmail
                    });
                    saveEmailPushState(user.id, emailRef.current, {
                        lastFailedCheckAt: new Date().toISOString(),
                        notifiedFailedIds: [...state.notifiedFailedIds, ...freshFailed.map((x) => String(x.id))]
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
                const mins = Number(data?.preferences?.pushCheckIntervalMinutes ?? 1);
                const notifyIncoming = data?.preferences?.pushNotifyIncoming !== false;
                const notifyFailed = data?.preferences?.pushNotifyFailed !== false;
                if (mins <= 0 || (!notifyIncoming && !notifyFailed)) return;
                intervalRef.current = Math.max(60000, mins * 60000);
                runCheck();
                timerRef.current = setInterval(runCheck, intervalRef.current);
            } catch {
                // User may not have email configured
            }
        };

        init();
        const onCfgUpdate = () => {
            if (timerRef.current) clearInterval(timerRef.current);
            init();
        };
        window.addEventListener('sipe-email-config-updated', onCfgUpdate);

        return () => {
            cancelled = true;
            if (timerRef.current) clearInterval(timerRef.current);
            window.removeEventListener('sipe-email-config-updated', onCfgUpdate);
        };
    }, [enabled, user?.id]);

    return null;
}

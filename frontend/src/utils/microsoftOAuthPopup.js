import api from '../services/api';

const OAUTH_POPUP_TIMEOUT_MS = 5 * 60 * 1000;

/**
 * Inicia el flujo OAuth2 de Microsoft / Outlook en una ventana emergente
 * y espera la confirmación vía postMessage desde /api/email/oauth/microsoft/callback.
 */
export async function launchMicrosoftEmailOAuth({
    mode = 'create',
    accountId = null,
    accountLabel = '',
    email = ''
} = {}) {
    const { data } = await api.post('/email/oauth/microsoft/start', {
        mode,
        accountId: accountId || undefined,
        account_label: accountLabel || undefined,
        email: email || undefined
    });

    if (!data?.authUrl) {
        throw new Error('El servidor no devolvió una URL de autorización de Microsoft.');
    }

    const width = 540;
    const height = 680;
    const left = Math.max(0, Math.round((window.screen.width - width) / 2));
    const top = Math.max(0, Math.round((window.screen.height - height) / 2));
    const popup = window.open(
        data.authUrl,
        'sipe_microsoft_email_oauth',
        `width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`
    );

    if (!popup) {
        throw new Error('El navegador bloqueó la ventana emergente de Microsoft. Permite ventanas emergentes para este sitio e intenta de nuevo.');
    }

    return new Promise((resolve, reject) => {
        let settled = false;
        let closePoll = null;
        let timeoutId = null;

        const cleanup = () => {
            window.removeEventListener('message', onMessage);
            if (closePoll) clearInterval(closePoll);
            if (timeoutId) clearTimeout(timeoutId);
        };

        const finishResolve = (val) => {
            if (settled) return;
            settled = true;
            cleanup();
            resolve(val);
        };

        const finishReject = (err) => {
            if (settled) return;
            settled = true;
            cleanup();
            reject(err);
        };

        const onMessage = (event) => {
            if (event.origin !== window.location.origin) return;
            const payload = event.data;
            if (!payload || payload.type !== 'sipe-email-oauth-result' || payload.provider !== 'microsoft') return;
            if (payload.ok) {
                finishResolve(payload);
            } else {
                finishReject(new Error(payload.message || 'No se pudo completar la conexión con Microsoft / Outlook.'));
            }
        };

        window.addEventListener('message', onMessage);

        closePoll = setInterval(() => {
            if (popup.closed) {
                finishReject(new Error('Ventana de autorización de Microsoft cerrada antes de finalizar.'));
            }
        }, 600);

        timeoutId = setTimeout(() => {
            try { popup.close(); } catch { /* noop */ }
            finishReject(new Error('Tiempo de espera agotado al autorizar con Microsoft / Outlook.'));
        }, OAUTH_POPUP_TIMEOUT_MS);
    });
}

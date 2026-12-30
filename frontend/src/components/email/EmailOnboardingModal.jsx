import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    Mail, KeyRound, Eye, EyeOff, CheckCircle2, AlertCircle, Loader2,
    Server, ChevronDown, ChevronUp, Save, Clock, Sparkles, ExternalLink
} from 'lucide-react';
import Modal from '../Modal';
import api from '../../services/api';
import { useToast } from '../Toast';
import { MAIL_PRESETS, detectMailPreset, isOutlookEmailDomain } from '../../utils/emailSettingsUtils';
import { notifyEmailConfigUpdated } from '../../utils/emailPushNotifications';
import { launchMicrosoftEmailOAuth } from '../../utils/microsoftOAuthPopup';
import {
    EMAIL_ONBOARDING_SNOOZE_MS,
    clearPostUpdateEmailPrompt,
    detectPresetSuggestionByEmail,
    hasPostUpdateEmailPrompt,
    loadEmailOnboardingState,
    saveEmailOnboardingState,
    shouldPromptEmailOnboarding
} from '../../utils/emailOnboardingUtils';

const canUserConfigureEmail = (user) => {
    if (!user) return false;
    if (Number(user.role_id) === 1) return true;
    const role = String(user.role || user.role_name || '').toLowerCase();
    if (/^(admin|administrator|administrador|super\s*admin)/.test(role)) return true;
    const perms = Array.isArray(user.permissions) ? user.permissions : [];
    return perms.includes('/dashboard/correo') || perms.includes('edit_email') || perms.includes('create_email');
};

export default function EmailOnboardingModal({
    user,
    enabled = false,
    appVersion = '',
    activePath = '/dashboard',
    onOpenEmail
}) {
    const { addToast } = useToast();
    const [open, setOpen] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [showAdvanced, setShowAdvanced] = useState(false);
    const [testing, setTesting] = useState(false);
    const [saving, setSaving] = useState(false);
    const [connectingMs, setConnectingMs] = useState(false);
    const [msOAuthConfigured, setMsOAuthConfigured] = useState(false);
    const [testResult, setTestResult] = useState(null);
    const [preset, setPreset] = useState('cpanel');
    const [form, setForm] = useState({
        email: '',
        display_name: '',
        auth_username: '',
        password: '',
        imap_host: 'box5644.bluehost.com',
        imap_port: 993,
        imap_secure: true,
        imap_tls_reject_unauthorized: true,
        smtp_host: 'box5644.bluehost.com',
        smtp_port: 465,
        smtp_secure: true,
        smtp_tls_reject_unauthorized: true
    });

    const checkedForKeyRef = useRef('');
    const activePathRef = useRef(activePath);
    activePathRef.current = activePath;
    const canConfigure = useMemo(() => canUserConfigureEmail(user), [user]);

    useEffect(() => {
        if (!enabled || !user?.id || !canConfigure) {
            setOpen(false);
            return undefined;
        }

        const checkKey = `${user.id}:${appVersion}`;
        const postUpdateFlag = hasPostUpdateEmailPrompt();
        if (!postUpdateFlag && checkedForKeyRef.current === checkKey) {
            return undefined;
        }

        let cancelled = false;
        const timer = setTimeout(async () => {
            try {
                const { data } = await api.get('/email/config');
                if (cancelled) return;
                checkedForKeyRef.current = checkKey;

                const hasConfiguredAccount = Boolean(data?.configured) || (Array.isArray(data?.accounts) && data.accounts.length > 0);
                if (hasConfiguredAccount) {
                    clearPostUpdateEmailPrompt();
                    setOpen(false);
                    return;
                }

                const state = loadEmailOnboardingState(user.id);
                const shouldShow = shouldPromptEmailOnboarding({
                    configured: Boolean(data?.configured),
                    canConfigure,
                    appVersion,
                    postUpdateFlag,
                    currentPath: activePathRef.current,
                    nowMs: Date.now(),
                    state
                });

                if (!shouldShow) return;

                const prefillEmail = String(data?.email || data?.assigned_email || user?.email || '').trim();
                const prefillName = String(data?.display_name || user?.nombre || '').trim();
                const suggestedByDomain = detectPresetSuggestionByEmail(prefillEmail);
                const useSuggested = suggestedByDomain && suggestedByDomain.id !== 'cpanel';
                const imapHost = useSuggested ? suggestedByDomain.imap_host : (data?.imap_host || 'box5644.bluehost.com');
                const imapPort = useSuggested ? suggestedByDomain.imap_port : Number(data?.imap_port || 993);
                const imapSecure = useSuggested ? suggestedByDomain.imap_secure : (data?.imap_secure !== false);
                const smtpHost = useSuggested ? suggestedByDomain.smtp_host : (data?.smtp_host || 'box5644.bluehost.com');
                const smtpPort = useSuggested ? suggestedByDomain.smtp_port : Number(data?.smtp_port || 465);
                const smtpSecure = useSuggested ? suggestedByDomain.smtp_secure : (data?.smtp_secure !== false);

                setForm({
                    email: prefillEmail,
                    display_name: prefillName,
                    auth_username: data?.auth_username || '',
                    password: '',
                    imap_host: imapHost,
                    imap_port: imapPort,
                    imap_secure: imapSecure,
                    imap_tls_reject_unauthorized: data?.imap_tls_reject_unauthorized !== false,
                    smtp_host: smtpHost,
                    smtp_port: smtpPort,
                    smtp_secure: smtpSecure,
                    smtp_tls_reject_unauthorized: data?.smtp_tls_reject_unauthorized !== false
                });
                setPreset(detectMailPreset(imapHost, smtpHost));
                setMsOAuthConfigured(Boolean(data?.microsoftOAuth?.configured));
                setShowAdvanced(Boolean(useSuggested));
                setTestResult(null);
                clearPostUpdateEmailPrompt();
                saveEmailOnboardingState(user.id, { lastPromptedVersion: appVersion });
                setOpen(true);
            } catch {
                // Silencioso: no bloquear el dashboard si /email/config no está disponible
            }
        }, postUpdateFlag ? 700 : 1500);

        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [enabled, user?.id, user?.email, user?.nombre, canConfigure, appVersion]);

    useEffect(() => {
        const onCfgUpdated = () => {
            setOpen(false);
            clearPostUpdateEmailPrompt();
        };
        window.addEventListener('sipe-email-config-updated', onCfgUpdated);
        return () => window.removeEventListener('sipe-email-config-updated', onCfgUpdated);
    }, []);

    const domainSuggestion = useMemo(() => {
        const suggested = detectPresetSuggestionByEmail(form.email);
        if (!suggested || !suggested.imap_host) return null;
        if (
            String(form.imap_host || '').toLowerCase() === suggested.imap_host.toLowerCase() &&
            String(form.smtp_host || '').toLowerCase() === suggested.smtp_host.toLowerCase()
        ) {
            return null;
        }
        return suggested;
    }, [form.email, form.imap_host, form.smtp_host]);

    const applyPreset = (presetId) => {
        setPreset(presetId);
        const found = MAIL_PRESETS.find((p) => p.id === presetId);
        if (found && found.imap_host) {
            setForm((prev) => ({
                ...prev,
                imap_host: found.imap_host,
                imap_port: found.imap_port,
                imap_secure: found.imap_secure,
                smtp_host: found.smtp_host,
                smtp_port: found.smtp_port,
                smtp_secure: found.smtp_secure
            }));
            setTestResult(null);
        }
    };

    const handleSnooze = () => {
        if (user?.id) {
            saveEmailOnboardingState(user.id, {
                lastPromptedVersion: appVersion,
                snoozeUntil: Date.now() + EMAIL_ONBOARDING_SNOOZE_MS
            });
        }
        setOpen(false);
    };

    const handleDismissVersion = () => {
        if (user?.id) {
            saveEmailOnboardingState(user.id, {
                lastPromptedVersion: appVersion,
                dismissedVersion: appVersion
            });
        }
        setOpen(false);
    };

    const handleTest = async () => {
        if (!form.email.trim()) {
            addToast('Ingresa tu correo electrónico antes de probar la conexión.', 'warning');
            return;
        }
        if (!form.password.trim()) {
            addToast('Ingresa tu contraseña de correo para probar la conexión.', 'warning');
            return;
        }
        setTesting(true);
        setTestResult(null);
        try {
            const { data } = await api.post('/email/test', form);
            setTestResult(data);
            addToast(
                data?.success ? 'Conexión IMAP y SMTP verificada correctamente.' : 'Verifica tu correo, contraseña o servidor IMAP/SMTP.',
                data?.success ? 'success' : 'warning'
            );
        } catch (err) {
            addToast(err?.response?.data?.message || 'No se pudo probar la conexión de correo.', 'error');
        } finally {
            setTesting(false);
        }
    };

    const isOutlookTarget = isOutlookEmailDomain(form.email) || preset === 'outlook';

    const handleConnectMicrosoft = async () => {
        setConnectingMs(true);
        try {
            await launchMicrosoftEmailOAuth({
                mode: 'create',
                accountLabel: 'Outlook',
                email: form.email.trim()
            });
            clearPostUpdateEmailPrompt();
            notifyEmailConfigUpdated();
            addToast('Correo Outlook / Microsoft conectado correctamente.', 'success');
            setOpen(false);
            onOpenEmail?.();
        } catch (err) {
            addToast(err?.response?.data?.message || err?.message || 'No se pudo conectar con Microsoft / Outlook.', 'error');
        } finally {
            setConnectingMs(false);
        }
    };

    const handleSave = async (e) => {
        if (e) e.preventDefault();
        if (!form.email.trim()) {
            addToast('El correo electrónico es obligatorio.', 'warning');
            return;
        }
        if (!form.password.trim()) {
            addToast('Ingresa la contraseña de tu correo electrónico.', 'warning');
            return;
        }
        setSaving(true);
        try {
            await api.post('/email/config', {
                ...form,
                email: form.email.trim(),
                display_name: form.display_name.trim()
            });
            clearPostUpdateEmailPrompt();
            notifyEmailConfigUpdated();
            addToast('Correo corporativo configurado correctamente.', 'success');
            setOpen(false);
            onOpenEmail?.();
        } catch (err) {
            addToast(err?.response?.data?.message || 'Error al guardar la configuración de correo.', 'error');
        } finally {
            setSaving(false);
        }
    };

    if (!open) return null;

    const inputStyle = { height: '36px', fontSize: '0.825rem', padding: '0 0.65rem', width: '100%' };
    const labelStyle = { fontSize: '0.76rem', fontWeight: 600, color: 'var(--text-secondary, #94a3b8)', display: 'block', marginBottom: '0.22rem' };
    const checkLabelStyle = { display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.8rem', userSelect: 'none', cursor: 'pointer' };

    return (
        <Modal
            open={open}
            onClose={handleSnooze}
            size="md"
            title={
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                    <Mail size={19} style={{ color: 'var(--primary)' }} />
                    <span>Configura tu Correo Corporativo</span>
                </span>
            }
            footer={
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', width: '100%' }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                        <button
                            type="button"
                            className="btn-secondary"
                            onClick={handleSnooze}
                            disabled={saving || testing}
                            style={{ height: '36px', fontSize: '0.78rem', padding: '0 0.75rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                        >
                            <Clock size={14} /> Más tarde
                        </button>
                        <button
                            type="button"
                            className="btn-secondary"
                            onClick={handleDismissVersion}
                            disabled={saving || testing}
                            style={{ height: '36px', fontSize: '0.76rem', padding: '0 0.7rem', opacity: 0.85 }}
                            title="No volver a preguntar hasta la próxima actualización"
                        >
                            Omitir por ahora
                        </button>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                        <button
                            type="button"
                            className="btn-secondary"
                            onClick={handleTest}
                            disabled={testing || saving}
                            style={{ height: '36px', fontSize: '0.8rem', padding: '0 0.85rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                        >
                            {testing ? <Loader2 size={14} className="spin" /> : <CheckCircle2 size={14} />}
                            Probar conexión
                        </button>
                        <button
                            type="button"
                            className="btn-primary"
                            onClick={handleSave}
                            disabled={saving || testing}
                            style={{ height: '36px', fontSize: '0.8rem', padding: '0 1rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                        >
                            {saving ? <Loader2 size={14} className="spin" /> : <Save size={14} />}
                            Guardar y abrir Mi Correo
                        </button>
                    </div>
                </div>
            }
        >
            <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                <div
                    className="card glass"
                    style={{
                        padding: '0.7rem 0.85rem',
                        borderLeft: '3px solid var(--primary)',
                        background: 'rgba(37, 99, 235, 0.08)',
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: '0.6rem'
                    }}
                >
                    <Sparkles size={17} style={{ color: 'var(--primary)', flexShrink: 0, marginTop: '2px' }} />
                    <div style={{ fontSize: '0.8rem', lineHeight: 1.4 }}>
                        <strong>¡Mi Correo Corporativo ya está habilitado para tu usuario!</strong>
                        <div style={{ color: 'var(--text-muted)', marginTop: '0.15rem', fontSize: '0.76rem' }}>
                            Ingresa tu correo y contraseña para recibir y enviar mensajes directamente desde SIPE Admin con notificaciones de escritorio. Luego podrás vincular hasta 2 cuentas en Configuración.
                        </div>
                    </div>
                </div>

                <div className="form-grid form-grid-2">
                    <div>
                        <label style={labelStyle}>Correo electrónico *</label>
                        <input
                            type="email"
                            required
                            value={form.email}
                            onChange={(e) => setForm((prev) => ({ ...prev, email: e.target.value }))}
                            placeholder="tu.nombre@sipesv.com"
                            style={inputStyle}
                            autoComplete="email"
                        />
                    </div>
                    <div>
                        <label style={labelStyle}>Nombre visible (Remitente)</label>
                        <input
                            type="text"
                            value={form.display_name}
                            onChange={(e) => setForm((prev) => ({ ...prev, display_name: e.target.value }))}
                            placeholder="Ej: Sandra Polanco - SIPE"
                            style={inputStyle}
                            autoComplete="name"
                        />
                    </div>
                    <div className="span-2">
                        <label style={labelStyle}>
                            <KeyRound size={12} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                            Contraseña de tu correo *
                        </label>
                        <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                            <input
                                type={showPassword ? 'text' : 'password'}
                                required
                                autoFocus={Boolean(form.email)}
                                value={form.password}
                                onChange={(e) => setForm((prev) => ({ ...prev, password: e.target.value }))}
                                placeholder="Ingresa la contraseña de tu buzón de correo"
                                style={{ ...inputStyle, paddingRight: '2.4rem' }}
                                autoComplete="current-password"
                            />
                            <button
                                type="button"
                                onClick={() => setShowPassword((v) => !v)}
                                aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                                style={{
                                    position: 'absolute',
                                    right: '0.45rem',
                                    background: 'none',
                                    border: 'none',
                                    color: 'var(--text-muted)',
                                    cursor: 'pointer',
                                    padding: '0.2rem',
                                    display: 'inline-flex',
                                    alignItems: 'center'
                                }}
                            >
                                {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                            </button>
                        </div>
                    </div>
                </div>

                {isOutlookTarget && (
                    <div
                        style={{
                            padding: '0.6rem 0.75rem',
                            borderRadius: '6px',
                            background: 'rgba(37, 99, 235, 0.1)',
                            border: '1px solid rgba(59, 130, 246, 0.35)',
                            fontSize: '0.76rem',
                            display: 'flex',
                            flexWrap: 'wrap',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '0.5rem'
                        }}
                    >
                        <span style={{ flex: '1 1 220px', lineHeight: 1.4 }}>
                            <strong>Correo Outlook / Hotmail / 365:</strong> Microsoft requiere autorización segura OAuth2 (bloquea contraseñas tradicionales por IMAP/SMTP).
                        </span>
                        {msOAuthConfigured ? (
                            <button
                                type="button"
                                className="btn-primary"
                                onClick={handleConnectMicrosoft}
                                disabled={connectingMs}
                                style={{ height: '32px', fontSize: '0.76rem', padding: '0 0.8rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                            >
                                {connectingMs ? <Loader2 size={13} className="spin" /> : <ExternalLink size={13} />}
                                Conectar con Microsoft
                            </button>
                        ) : (
                            <span style={{ fontSize: '0.73rem', opacity: 0.85 }}>
                                Actívalo en <strong>Mi Correo → Configuración → Políticas Globales</strong>.
                            </span>
                        )}
                    </div>
                )}

                {domainSuggestion && !isOutlookTarget && (
                    <div
                        style={{
                            padding: '0.5rem 0.7rem',
                            borderRadius: '6px',
                            background: 'rgba(245, 158, 11, 0.12)',
                            border: '1px solid rgba(245, 158, 11, 0.35)',
                            fontSize: '0.76rem',
                            display: 'flex',
                            flexWrap: 'wrap',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '0.5rem'
                        }}
                    >
                        <span>
                            Detectamos correo de <strong>{domainSuggestion.label}</strong>. ¿Deseas aplicar su servidor automáticamente?
                        </span>
                        <button
                            type="button"
                            className="btn-secondary"
                            onClick={() => applyPreset(domainSuggestion.id)}
                            style={{ height: '28px', fontSize: '0.73rem', padding: '0 0.65rem' }}
                        >
                            Usar {domainSuggestion.label}
                        </button>
                    </div>
                )}

                <div
                    style={{
                        padding: '0.5rem 0.7rem',
                        borderRadius: '6px',
                        border: '1px solid var(--border-color, rgba(255,255,255,0.1))',
                        background: 'var(--bg-secondary)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.65rem'
                    }}
                >
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                            <Server size={13} />
                            Servidor: <strong style={{ color: 'var(--text)' }}>{form.imap_host}</strong> (IMAP {form.imap_port} / SMTP {form.smtp_port})
                        </span>
                        <button
                            type="button"
                            onClick={() => setShowAdvanced((v) => !v)}
                            style={{
                                background: 'none',
                                border: 'none',
                                color: 'var(--primary)',
                                fontSize: '0.75rem',
                                fontWeight: 600,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.25rem',
                                padding: 0
                            }}
                        >
                            <span>{showAdvanced ? 'Ocultar servidor' : 'Cambiar servidor / proveedor'}</span>
                            {showAdvanced ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                        </button>
                    </div>

                    {showAdvanced && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem', paddingTop: '0.25rem' }}>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                                {MAIL_PRESETS.map((p) => (
                                    <button
                                        key={p.id}
                                        type="button"
                                        className={preset === p.id ? 'btn-primary' : 'btn-secondary'}
                                        onClick={() => applyPreset(p.id)}
                                        style={{ height: '28px', fontSize: '0.73rem', padding: '0 0.55rem' }}
                                    >
                                        {p.label}
                                    </button>
                                ))}
                            </div>

                            <div className="form-grid form-grid-3">
                                <div>
                                    <label style={labelStyle}>Servidor IMAP</label>
                                    <input
                                        type="text"
                                        value={form.imap_host}
                                        onChange={(e) => {
                                            const v = e.target.value;
                                            setForm((prev) => ({ ...prev, imap_host: v }));
                                            setPreset(detectMailPreset(v, form.smtp_host));
                                        }}
                                        style={inputStyle}
                                    />
                                </div>
                                <div>
                                    <label style={labelStyle}>Puerto IMAP</label>
                                    <input
                                        type="number"
                                        value={form.imap_port}
                                        onChange={(e) => setForm((prev) => ({ ...prev, imap_port: Number(e.target.value) }))}
                                        style={{ ...inputStyle, maxWidth: '120px' }}
                                    />
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', paddingTop: '1.1rem' }}>
                                    <label style={checkLabelStyle}>
                                        <input
                                            type="checkbox"
                                            checked={form.imap_secure}
                                            onChange={(e) => setForm((prev) => ({ ...prev, imap_secure: e.target.checked }))}
                                            style={{ width: '16px', height: '16px' }}
                                        />
                                        SSL / TLS
                                    </label>
                                </div>

                                <div>
                                    <label style={labelStyle}>Servidor SMTP</label>
                                    <input
                                        type="text"
                                        value={form.smtp_host}
                                        onChange={(e) => {
                                            const v = e.target.value;
                                            setForm((prev) => ({ ...prev, smtp_host: v }));
                                            setPreset(detectMailPreset(form.imap_host, v));
                                        }}
                                        style={inputStyle}
                                    />
                                </div>
                                <div>
                                    <label style={labelStyle}>Puerto SMTP</label>
                                    <input
                                        type="number"
                                        value={form.smtp_port}
                                        onChange={(e) => setForm((prev) => ({ ...prev, smtp_port: Number(e.target.value) }))}
                                        style={{ ...inputStyle, maxWidth: '120px' }}
                                    />
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', paddingTop: '1.1rem' }}>
                                    <label style={checkLabelStyle}>
                                        <input
                                            type="checkbox"
                                            checked={form.smtp_secure}
                                            onChange={(e) => setForm((prev) => ({ ...prev, smtp_secure: e.target.checked }))}
                                            style={{ width: '16px', height: '16px' }}
                                        />
                                        SSL / TLS
                                    </label>
                                </div>
                            </div>

                            <div>
                                <label style={labelStyle}>Usuario de autenticación (opcional, dejar vacío si es el mismo correo)</label>
                                <input
                                    type="text"
                                    value={form.auth_username}
                                    onChange={(e) => setForm((prev) => ({ ...prev, auth_username: e.target.value }))}
                                    placeholder="Igual al correo si queda vacío"
                                    style={inputStyle}
                                />
                            </div>
                        </div>
                    )}
                </div>

                {testResult && (
                    <div className="form-grid form-grid-2">
                        <div
                            className="card glass"
                            style={{
                                padding: '0.5rem 0.7rem',
                                fontSize: '0.76rem',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.4rem',
                                color: testResult.imap?.ok ? '#4ade80' : '#f87171'
                            }}
                        >
                            {testResult.imap?.ok ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
                            <span>IMAP: {testResult.imap?.ok ? `OK (${testResult.imap?.mailboxes?.length || 0} carpetas)` : (testResult.imap?.error || 'Error')}</span>
                        </div>
                        <div
                            className="card glass"
                            style={{
                                padding: '0.5rem 0.7rem',
                                fontSize: '0.76rem',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.4rem',
                                color: testResult.smtp?.ok ? '#4ade80' : '#f87171'
                            }}
                        >
                            {testResult.smtp?.ok ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
                            <span>SMTP: {testResult.smtp?.ok ? 'OK (autenticado)' : (testResult.smtp?.error || 'Error')}</span>
                        </div>
                    </div>
                )}
            </form>
        </Modal>
    );
}

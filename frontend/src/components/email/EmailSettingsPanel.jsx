import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    Server, KeyRound, CheckCircle2, AlertCircle, Loader2, Save, Trash2,
    Send, Users, RefreshCw, Plus, Shield, ShieldCheck, Lock, Bell, FileText, Edit3, Star, Mail, X,
    ExternalLink, Copy
} from 'lucide-react';
import RichEmailEditor from './RichEmailEditor';
import api from '../../services/api';
import { useToast } from '../Toast';
import { useConfirm } from '../ConfirmDialog';
import {
    CONTACT_CATEGORIES,
    detectMailPreset,
    DOCUMENT_TEMPLATE_DEFS,
    extractEmailAccounts,
    isOutlookEmailDomain,
    MAIL_PRESETS,
    MAX_USER_EMAIL_ACCOUNTS
} from '../../utils/emailSettingsUtils';
import { detectPresetSuggestionByEmail } from '../../utils/emailOnboardingUtils';
import {
    isPublicEmailDomain,
    normalizeTrustedDomain,
    normalizeTrustedSender
} from '../../utils/emailSecurityUtils';
import { launchMicrosoftEmailOAuth } from '../../utils/microsoftOAuthPopup';
import {
    getNotificationPermission,
    notifyEmailConfigUpdated,
    requestPushNotificationPermission,
    showSystemPushNotification
} from '../../utils/emailPushNotifications';

const isAdminOrGlobal = (user) => {
    if (!user) return false;
    if (Number(user.role_id) === 1) return true;
    const role = String(user.role || user.role_name || '').toLowerCase();
    if (/^(admin|administrator|administrador|super\s*admin)/.test(role)) return true;
    return Array.isArray(user.permissions) && user.permissions.includes('manage_email_global');
};

const createEmptyAccountForm = (globalSettings = {}, user = null, defaultEmail = '') => ({
    email: defaultEmail,
    account_label: '',
    display_name: user?.nombre || '',
    auth_username: '',
    reply_to: '',
    password: '',
    imap_host: globalSettings?.defaultImapHost || 'box5644.bluehost.com',
    imap_port: Number(globalSettings?.defaultImapPort || 993),
    imap_secure: globalSettings?.defaultImapSecure !== false,
    imap_tls_reject_unauthorized: true,
    smtp_host: globalSettings?.defaultSmtpHost || 'box5644.bluehost.com',
    smtp_port: Number(globalSettings?.defaultSmtpPort || 465),
    smtp_secure: globalSettings?.defaultSmtpSecure !== false,
    smtp_tls_reject_unauthorized: true,
    default_to: '',
    default_cc: '',
    default_bcc: '',
    signature_html: globalSettings?.defaultSignatureHtml || ''
});

const createDefaultPreferences = (globalSettings = {}) => ({
    saveToSent: globalSettings?.defaultSaveToSent !== false,
    sentFolder: '',
    trashFolder: '',
    inboxLimit: 30,
    autoRefreshMinutes: 0,
    pushNotifyIncoming: true,
    pushNotifyFailed: true,
    pushSoundEnabled: true,
    pushCheckIntervalMinutes: 1,
    blockUntrustedImages: true,
    blockUntrustedAttachments: true,
    trustInternalDomains: true,
    trustSavedContacts: true,
    trustedSenders: [],
    trustedDomains: []
});

export default function EmailSettingsPanel({
    config,
    user,
    selectedAccountId = null,
    initialAddAccount = false,
    initialTab = null,
    onCancelAddAccount,
    onSelectAccount,
    onSaved,
    onDeleted
}) {
    const { addToast } = useToast();
    const { confirm } = useConfirm();
    const canManageGlobal = isAdminOrGlobal(user);

    const accounts = useMemo(() => extractEmailAccounts(config), [config]);
    const maxAccounts = Number(config?.maxAccounts || MAX_USER_EMAIL_ACCOUNTS);
    const canAddMore = accounts.length < maxAccounts;
    const globalSettings = useMemo(() => config?.globalSettings || {}, [config?.globalSettings]);

    const [editingAccountId, setEditingAccountId] = useState(null);
    const [isAddingNew, setIsAddingNew] = useState(false);

    const [activeTab, setActiveTab] = useState(initialTab || 'account');
    const [newTrustedSender, setNewTrustedSender] = useState('');
    const [newTrustedDomain, setNewTrustedDomain] = useState('');
    const [saving, setSaving] = useState(false);
    const [settingPrimary, setSettingPrimary] = useState(false);
    const [testing, setTesting] = useState(false);
    const [testSending, setTestSending] = useState(false);
    const [syncingContacts, setSyncingContacts] = useState(false);
    const [testResult, setTestResult] = useState(null);

    const [preset, setPreset] = useState('cpanel');
    const [form, setForm] = useState(() => createEmptyAccountForm(globalSettings, user, config?.assigned_email || ''));
    const [preferences, setPreferences] = useState(() => createDefaultPreferences(globalSettings));
    const [templates, setTemplates] = useState({});
    const [contacts, setContacts] = useState([]);
    const [newContact, setNewContact] = useState({ name: '', email: '', category: 'SIPE', notes: '' });
    const [globalForm, setGlobalForm] = useState({
        defaultImapHost: 'box5644.bluehost.com',
        defaultImapPort: 993,
        defaultImapSecure: true,
        defaultSmtpHost: 'box5644.bluehost.com',
        defaultSmtpPort: 465,
        defaultSmtpSecure: true,
        maxAttachmentMb: 10,
        maxAttachmentsCount: 10,
        allowInlineImages: true,
        defaultSaveToSent: true,
        allowedRecipientDomains: '',
        defaultSignatureHtml: ''
    });
    const [notifPerm, setNotifPerm] = useState(() => getNotificationPermission());
    const [msOAuthStatus, setMsOAuthStatus] = useState({
        configured: Boolean(config?.microsoftOAuth?.configured),
        source: 'none',
        clientId: '',
        hasClientSecret: false,
        tenantId: 'common',
        redirectUri: config?.microsoftOAuth?.redirectUri || 'https://admin.sipesv.com/api/email/oauth/microsoft/callback'
    });
    const [msOAuthForm, setMsOAuthForm] = useState({
        clientId: '',
        clientSecret: '',
        tenantId: 'common',
        redirectUri: ''
    });
    const [connectingMs, setConnectingMs] = useState(false);
    const [savingMsOAuth, setSavingMsOAuth] = useState(false);

    const loadMicrosoftOAuthStatus = useCallback(async () => {
        try {
            const { data } = await api.get('/email/oauth/microsoft/status');
            if (!data) return;
            setMsOAuthStatus({
                configured: Boolean(data.configured),
                source: data.source || 'none',
                clientId: data.clientId || '',
                hasClientSecret: Boolean(data.hasClientSecret),
                tenantId: data.tenantId || 'common',
                redirectUri: data.redirectUri || 'https://admin.sipesv.com/api/email/oauth/microsoft/callback'
            });
            setMsOAuthForm((prev) => ({
                ...prev,
                clientId: data.clientId || prev.clientId || '',
                tenantId: data.tenantId || 'common',
                redirectUri: prev.redirectUri || ''
            }));
        } catch {
            // noop
        }
    }, []);

    useEffect(() => {
        loadMicrosoftOAuthStatus();
    }, [loadMicrosoftOAuthStatus]);

    useEffect(() => {
        const syncPerm = () => setNotifPerm(getNotificationPermission());
        window.addEventListener('sipe:push-permission-changed', syncPerm);
        window.addEventListener('focus', syncPerm);
        return () => {
            window.removeEventListener('sipe:push-permission-changed', syncPerm);
            window.removeEventListener('focus', syncPerm);
        };
    }, []);

    // Abrir modo "Agregar 2da cuenta" cuando se solicita desde fuera
    useEffect(() => {
        if (initialAddAccount && accounts.length > 0 && accounts.length < maxAccounts) {
            setIsAddingNew(true);
            setActiveTab('account');
            setTestResult(null);
        }
    }, [initialAddAccount, accounts.length, maxAccounts]);

    useEffect(() => {
        if (initialTab) {
            setActiveTab(initialTab);
        }
    }, [initialTab]);

    // Sincronizar cuenta seleccionada cuando cambie config o props
    useEffect(() => {
        if (isAddingNew && accounts.length >= maxAccounts) {
            setIsAddingNew(false);
            onCancelAddAccount?.();
        }
        if (accounts.length === 0) {
            setIsAddingNew(false);
            setEditingAccountId(null);
            return;
        }
        if (!isAddingNew) {
            const preferredId = selectedAccountId || editingAccountId;
            const exists = preferredId && accounts.some((a) => String(a.id) === String(preferredId));
            if (exists) {
                setEditingAccountId(preferredId);
            } else {
                const primary = accounts.find((a) => a.is_primary) || accounts[0];
                setEditingAccountId(primary?.id || null);
            }
        }
    }, [accounts, selectedAccountId, maxAccounts, isAddingNew, editingAccountId, onCancelAddAccount]);

    const currentAccount = useMemo(() => {
        if (isAddingNew) return null;
        if (accounts.length === 0) return null;
        return accounts.find((a) => String(a.id) === String(editingAccountId)) || accounts[0];
    }, [isAddingNew, accounts, editingAccountId]);

    useEffect(() => {
        if (config?.globalSettings) {
            setGlobalForm({
                defaultImapHost: config.globalSettings.defaultImapHost || 'box5644.bluehost.com',
                defaultImapPort: Number(config.globalSettings.defaultImapPort || 993),
                defaultImapSecure: config.globalSettings.defaultImapSecure !== false,
                defaultSmtpHost: config.globalSettings.defaultSmtpHost || 'box5644.bluehost.com',
                defaultSmtpPort: Number(config.globalSettings.defaultSmtpPort || 465),
                defaultSmtpSecure: config.globalSettings.defaultSmtpSecure !== false,
                maxAttachmentMb: Number(config.globalSettings.maxAttachmentMb || 10),
                maxAttachmentsCount: Number(config.globalSettings.maxAttachmentsCount || 10),
                allowInlineImages: config.globalSettings.allowInlineImages !== false,
                defaultSaveToSent: config.globalSettings.defaultSaveToSent !== false,
                allowedRecipientDomains: Array.isArray(config.globalSettings.allowedRecipientDomains)
                    ? config.globalSettings.allowedRecipientDomains.join(', ')
                    : '',
                defaultSignatureHtml: config.globalSettings.defaultSignatureHtml || ''
            });
        }
    }, [config?.globalSettings]);

    useEffect(() => {
        setTestResult(null);
        if (isAddingNew) {
            const blank = createEmptyAccountForm(globalSettings, user, '');
            setForm(blank);
            setPreset(detectMailPreset(blank.imap_host, blank.smtp_host));
            setPreferences(createDefaultPreferences(globalSettings));
            setTemplates({});
            setContacts([]);
            return;
        }
        const source = currentAccount || config;
        if (!source) return;
        const nextForm = {
            email: source.email || source.assigned_email || '',
            account_label: source.account_label || '',
            display_name: source.display_name || user?.nombre || '',
            auth_username: source.auth_username || '',
            reply_to: source.reply_to || '',
            password: '',
            imap_host: source.imap_host || globalSettings?.defaultImapHost || 'box5644.bluehost.com',
            imap_port: Number(source.imap_port || globalSettings?.defaultImapPort || 993),
            imap_secure: source.imap_secure !== false,
            imap_tls_reject_unauthorized: source.imap_tls_reject_unauthorized !== false,
            smtp_host: source.smtp_host || globalSettings?.defaultSmtpHost || 'box5644.bluehost.com',
            smtp_port: Number(source.smtp_port || globalSettings?.defaultSmtpPort || 465),
            smtp_secure: source.smtp_secure !== false,
            smtp_tls_reject_unauthorized: source.smtp_tls_reject_unauthorized !== false,
            default_to: source.default_to || '',
            default_cc: source.default_cc || '',
            default_bcc: source.default_bcc || '',
            signature_html: source.signature_html || ''
        };
        setForm(nextForm);
        setPreset(detectMailPreset(nextForm.imap_host, nextForm.smtp_host));
        setPreferences({
            saveToSent: source.preferences?.saveToSent !== false,
            sentFolder: source.preferences?.sentFolder || '',
            trashFolder: source.preferences?.trashFolder || '',
            inboxLimit: Number(source.preferences?.inboxLimit || 30),
            autoRefreshMinutes: Number(source.preferences?.autoRefreshMinutes || 0),
            pushNotifyIncoming: source.preferences?.pushNotifyIncoming !== false,
            pushNotifyFailed: source.preferences?.pushNotifyFailed !== false,
            pushSoundEnabled: source.preferences?.pushSoundEnabled !== false,
            pushCheckIntervalMinutes: Number(source.preferences?.pushCheckIntervalMinutes ?? 1),
            blockUntrustedImages: source.preferences?.blockUntrustedImages !== false,
            blockUntrustedAttachments: source.preferences?.blockUntrustedAttachments !== false,
            trustInternalDomains: source.preferences?.trustInternalDomains !== false,
            trustSavedContacts: source.preferences?.trustSavedContacts !== false,
            trustedSenders: Array.isArray(source.preferences?.trustedSenders) ? source.preferences.trustedSenders : [],
            trustedDomains: Array.isArray(source.preferences?.trustedDomains) ? source.preferences.trustedDomains : []
        });
        setTemplates(source.templates || {});
        setContacts(Array.isArray(source.contacts) ? source.contacts : []);
    }, [isAddingNew, currentAccount, config, globalSettings, user]);

    const domainSuggestion = useMemo(() => {
        const suggested = detectPresetSuggestionByEmail(form.email);
        if (!suggested || !suggested.imap_host) return null;
        if (
            String(form.imap_host || '').toLowerCase() === suggested.imap_host.toLowerCase()
            && String(form.smtp_host || '').toLowerCase() === suggested.smtp_host.toLowerCase()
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

    const handleStartAddAccount = () => {
        if (!canAddMore) {
            addToast(`Ya tienes el máximo de ${maxAccounts} cuentas configuradas.`, 'warning');
            return;
        }
        setIsAddingNew(true);
        setActiveTab('account');
        setTestResult(null);
    };

    const handleSelectExistingAccount = (accId) => {
        setIsAddingNew(false);
        setEditingAccountId(accId);
        setTestResult(null);
        onSelectAccount?.(accId);
    };

    const isCurrentMicrosoftOAuth = Boolean(!isAddingNew && currentAccount?.auth_type === 'microsoft_oauth');
    const showOutlookOAuthCard = isCurrentMicrosoftOAuth || preset === 'outlook' || isOutlookEmailDomain(form.email);

    const handleConnectMicrosoft = async () => {
        if (!msOAuthStatus.configured) {
            if (canManageGlobal) {
                setActiveTab('global');
                addToast('Configura primero Client ID y Client Secret de Microsoft en Políticas Globales.', 'warning');
            } else {
                addToast('Pide a un administrador activar Outlook / Microsoft 365 en Políticas Globales.', 'warning');
            }
            return;
        }
        setConnectingMs(true);
        try {
            const mode = isAddingNew || accounts.length === 0 ? 'create' : 'update';
            const res = await launchMicrosoftEmailOAuth({
                mode,
                accountId: mode === 'update' ? currentAccount?.id : null,
                accountLabel: form.account_label || 'Outlook',
                email: form.email || ''
            });
            const { data: freshConfig } = await api.get('/email/config', {
                params: res?.accountId ? { accountId: res.accountId } : undefined
            });
            setIsAddingNew(false);
            onCancelAddAccount?.();
            if (freshConfig?.activeAccountId) {
                setEditingAccountId(freshConfig.activeAccountId);
                onSelectAccount?.(freshConfig.activeAccountId);
            }
            notifyEmailConfigUpdated();
            addToast(`Cuenta Outlook "${res?.email || freshConfig?.email || ''}" conectada correctamente.`, 'success');
            onSaved?.(freshConfig);
        } catch (err) {
            addToast(err?.response?.data?.message || err?.message || 'No se pudo conectar con Microsoft / Outlook.', 'error');
        } finally {
            setConnectingMs(false);
        }
    };

    const handleSaveMicrosoftOAuthSettings = async () => {
        if (!msOAuthForm.clientId.trim()) {
            addToast('Ingresa el Application (client) ID de Microsoft Entra ID.', 'warning');
            return;
        }
        if (!msOAuthForm.clientSecret.trim() && !msOAuthStatus.hasClientSecret) {
            addToast('Ingresa el Client Secret generado en Microsoft Entra ID.', 'warning');
            return;
        }
        setSavingMsOAuth(true);
        try {
            const { data } = await api.put('/email/oauth/microsoft/settings', {
                clientId: msOAuthForm.clientId.trim(),
                clientSecret: msOAuthForm.clientSecret.trim() || undefined,
                tenantId: msOAuthForm.tenantId.trim() || 'common',
                redirectUri: msOAuthForm.redirectUri.trim() || undefined
            });
            setMsOAuthForm((prev) => ({ ...prev, clientSecret: '' }));
            if (data?.microsoftOAuth) {
                setMsOAuthStatus(data.microsoftOAuth);
            } else {
                await loadMicrosoftOAuthStatus();
            }
            addToast('Integración Microsoft / Outlook (OAuth2) activada correctamente.', 'success');
        } catch (err) {
            addToast(err?.response?.data?.message || 'Error al guardar credenciales de Microsoft.', 'error');
        } finally {
            setSavingMsOAuth(false);
        }
    };

    const handleCopyRedirectUri = async () => {
        try {
            await navigator.clipboard.writeText(msOAuthStatus.redirectUri);
            addToast('URL de redirección copiada al portapapeles.', 'success');
        } catch {
            addToast('Copia manualmente la URL de redirección mostrada.', 'warning');
        }
    };

    const handleSave = async () => {
        if (!form.email.trim()) {
            addToast('El correo electrónico es obligatorio.', 'warning');
            return;
        }
        if (!isCurrentMicrosoftOAuth && (isAddingNew || !currentAccount?.hasPassword) && !form.password.trim()) {
            addToast('Ingresa la contraseña de esta cuenta de correo.', 'warning');
            return;
        }
        setSaving(true);
        try {
            const payload = {
                ...form,
                mode: isAddingNew ? 'create' : 'update',
                accountId: isAddingNew ? undefined : currentAccount?.id,
                preferences,
                templates,
                contacts
            };
            const { data } = await api.post('/email/config', payload);
            setForm((prev) => ({ ...prev, password: '' }));
            setIsAddingNew(false);
            if (data?.config?.activeAccountId) {
                setEditingAccountId(data.config.activeAccountId);
                onSelectAccount?.(data.config.activeAccountId);
            }
            addToast(
                isAddingNew ? 'Segunda cuenta de correo agregada correctamente.' : 'Configuración de correo guardada correctamente.',
                'success'
            );
            notifyEmailConfigUpdated();
            onSaved?.(data.config);
        } catch (err) {
            addToast(err?.response?.data?.message || 'Error al guardar configuración.', 'error');
        } finally {
            setSaving(false);
        }
    };

    const handleSetPrimary = async () => {
        if (!currentAccount?.id || currentAccount.is_primary) return;
        setSettingPrimary(true);
        try {
            const { data } = await api.put(`/email/accounts/${encodeURIComponent(currentAccount.id)}/primary`);
            addToast(`"${currentAccount.email}" establecida como cuenta principal.`, 'success');
            notifyEmailConfigUpdated();
            if (data?.config) onSaved?.(data.config, { stayInSettings: true });
        } catch (err) {
            addToast(err?.response?.data?.message || 'No se pudo actualizar la cuenta principal.', 'error');
        } finally {
            setSettingPrimary(false);
        }
    };

    const handleTest = async () => {
        setTesting(true);
        setTestResult(null);
        try {
            const { data } = await api.post('/email/test', {
                ...form,
                mode: isAddingNew ? 'create' : 'update',
                accountId: isAddingNew ? undefined : currentAccount?.id
            });
            setTestResult(data);
            addToast(data?.success ? 'Conexión IMAP y SMTP verificada.' : 'Una o ambas conexiones fallaron.', data?.success ? 'success' : 'warning');
        } catch (err) {
            addToast(err?.response?.data?.message || 'Error al probar conexión.', 'error');
        } finally {
            setTesting(false);
        }
    };

    const handleTestSend = async () => {
        setTestSending(true);
        try {
            await api.post('/email/test-send', {
                ...form,
                mode: isAddingNew ? 'create' : 'update',
                accountId: isAddingNew ? undefined : currentAccount?.id,
                to: form.email
            });
            addToast(`Correo de prueba enviado a ${form.email}`, 'success');
        } catch (err) {
            addToast(err?.response?.data?.message || 'Error al enviar correo de prueba.', 'error');
        } finally {
            setTestSending(false);
        }
    };

    const handleDelete = async () => {
        if (!currentAccount?.id) return;
        const msg = accounts.length > 1
            ? `¿Deseas desconectar la cuenta "${currentAccount.email}"? Tu otra cuenta configurada seguirá funcionando normalmente.`
            : `¿Deseas desconectar tu cuenta "${currentAccount.email}"? Esto no afecta el SMTP global de alertas.`;
        if (!await confirm(msg, { variant: 'danger' })) return;
        try {
            const { data } = await api.delete(`/email/accounts/${encodeURIComponent(currentAccount.id)}`);
            addToast(`Cuenta "${currentAccount.email}" desconectada.`, 'success');
            notifyEmailConfigUpdated();
            onDeleted?.(data?.config || null);
        } catch (err) {
            addToast(err?.response?.data?.message || 'Error al desconectar cuenta.', 'error');
        }
    };

    const handleSyncContacts = async () => {
        if (!currentAccount?.id) return;
        setSyncingContacts(true);
        try {
            const { data } = await api.post('/email/contacts/sync', { accountId: currentAccount.id });
            const synced = data.contacts || [];
            setContacts(synced);
            if (config) {
                const updatedAccounts = accounts.map((acc) => (
                    String(acc.id) === String(currentAccount.id) ? { ...acc, contacts: synced } : acc
                ));
                onSaved?.({
                    ...config,
                    ...(String(config.id) === String(currentAccount.id) ? { contacts: synced } : {}),
                    accounts: updatedAccounts
                }, { stayInSettings: true });
            }
            notifyEmailConfigUpdated();
            addToast(`Contactos sincronizados: ${data.addedCount || 0} nuevos, ${data.totalCount || 0} totales.`, 'success');
        } catch (err) {
            addToast(err?.response?.data?.message || 'No se pudieron sincronizar contactos.', 'error');
        } finally {
            setSyncingContacts(false);
        }
    };

    const handleAddContact = () => {
        if (!newContact.email.trim()) {
            addToast('Ingresa el correo del contacto.', 'warning');
            return;
        }
        setContacts((prev) => [
            { id: `local-${Date.now()}`, name: newContact.name.trim() || newContact.email.trim(), email: newContact.email.trim(), category: newContact.category, notes: newContact.notes.trim() },
            ...prev.filter((c) => c.email.toLowerCase() !== newContact.email.trim().toLowerCase())
        ]);
        setNewContact({ name: '', email: '', category: 'SIPE', notes: '' });
    };

    const handleSaveGlobal = async () => {
        setSaving(true);
        try {
            const { data } = await api.put('/email/global-settings', {
                ...globalForm,
                allowedRecipientDomains: globalForm.allowedRecipientDomains
                    .split(/[,;\s]+/)
                    .map((s) => s.trim())
                    .filter(Boolean)
            });
            addToast('Políticas globales de correo actualizadas.', 'success');
            if (data?.settings && config) {
                onSaved?.({ ...config, globalSettings: data.settings }, { stayInSettings: true });
            }
        } catch (err) {
            addToast(err?.response?.data?.message || 'Error al guardar políticas globales.', 'error');
        } finally {
            setSaving(false);
        }
    };

    const handleRequestNotif = async () => {
        const current = getNotificationPermission();
        if (current === 'denied') {
            addToast('Las notificaciones están bloqueadas en el navegador. Habilítalas desde el candado de la barra de direcciones.', 'warning');
            return;
        }
        const res = await requestPushNotificationPermission();
        setNotifPerm(res.permission);
        if (res.permission === 'granted') {
            addToast('Notificaciones de escritorio habilitadas.', 'success');
            await showSystemPushNotification({
                title: 'Notificaciones de escritorio activas',
                body: 'Recibirás avisos de correos nuevos y alertas en tu escritorio.',
                tag: `sipe-email-settings-test-${Date.now()}`,
                playSound: preferences.pushSoundEnabled,
                soundKind: 'incoming'
            });
        } else {
            addToast(`Estado del permiso: ${res.permission}`, 'warning');
        }
    };

    const handleTestDesktopNotif = async () => {
        const res = await showSystemPushNotification({
            title: 'Prueba de notificación - SIPE Admin',
            body: 'Las notificaciones en escritorio están funcionando correctamente.',
            tag: `sipe-email-settings-test-${Date.now()}`,
            playSound: preferences.pushSoundEnabled,
            soundKind: 'incoming'
        });
        addToast(res?.shown ? 'Aviso de prueba enviado al escritorio.' : 'No se pudo mostrar la notificación.', res?.shown ? 'success' : 'warning');
    };

    const notifPermLabel = notifPerm === 'granted'
        ? 'Permitidas'
        : notifPerm === 'denied'
            ? 'Bloqueadas en navegador'
            : notifPerm === 'unsupported'
                ? 'No soportado'
                : 'Pendiente (activar)';

    const inputStyle = { height: '36px', fontSize: '0.825rem', padding: '0 0.65rem', width: '100%' };
    const selectStyle = { height: '36px', fontSize: '0.825rem', padding: '0 2.1rem 0 0.55rem', backgroundSize: '1.15rem', backgroundPosition: 'right 0.5rem center', width: '100%' };
    const labelStyle = { fontSize: '0.76rem', fontWeight: 600, color: 'var(--text-secondary, #94a3b8)', display: 'block', marginBottom: '0.2rem' };
    const checkLabelStyle = { display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.8rem', userSelect: 'none', cursor: 'pointer' };

    const handleAddTrustedSender = () => {
        const clean = normalizeTrustedSender(newTrustedSender);
        if (!clean) {
            addToast('Ingresa un correo electrónico válido (ej. facturacion@proveedor.com).', 'warning');
            return;
        }
        setPreferences((prev) => {
            const list = Array.isArray(prev.trustedSenders) ? prev.trustedSenders : [];
            if (list.includes(clean)) return prev;
            return { ...prev, trustedSenders: [...list, clean] };
        });
        setNewTrustedSender('');
    };

    const handleRemoveTrustedSender = (emailToRemove) => {
        setPreferences((prev) => ({
            ...prev,
            trustedSenders: (prev.trustedSenders || []).filter((e) => e !== emailToRemove)
        }));
    };

    const handleAddTrustedDomain = () => {
        const clean = normalizeTrustedDomain(newTrustedDomain);
        if (!clean) {
            addToast('Ingresa un dominio válido (ej. pumaenergy.com o infile.com.sv).', 'warning');
            return;
        }
        if (isPublicEmailDomain(clean)) {
            addToast(`Por seguridad no se recomienda confiar en todo el proveedor público "@${clean}". Agrégalo como remitente específico.`, 'warning');
            return;
        }
        setPreferences((prev) => {
            const list = Array.isArray(prev.trustedDomains) ? prev.trustedDomains : [];
            if (list.includes(clean)) return prev;
            return { ...prev, trustedDomains: [...list, clean] };
        });
        setNewTrustedDomain('');
    };

    const handleRemoveTrustedDomain = (domainToRemove) => {
        setPreferences((prev) => ({
            ...prev,
            trustedDomains: (prev.trustedDomains || []).filter((d) => d !== domainToRemove)
        }));
    };

    const tabs = [
        { id: 'account', label: 'Cuenta IMAP/SMTP', icon: Server },
        { id: 'signature', label: 'Firma HTML', icon: Edit3 },
        { id: 'prefs', label: 'Preferencias', icon: Bell },
        { id: 'security', label: 'Seguridad y Remitentes', icon: ShieldCheck },
        { id: 'templates', label: 'Plantillas', icon: FileText },
        { id: 'contacts', label: `Contactos (${contacts.length})`, icon: Users },
        ...(canManageGlobal ? [{ id: 'global', label: 'Políticas Globales', icon: Shield }] : [])
    ];

    const hasExistingPassword = Boolean(!isAddingNew && currentAccount?.hasPassword);

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            {/* Barra de gestión de hasta 2 cuentas */}
            <div
                className="card glass"
                style={{
                    padding: '0.65rem 0.85rem',
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.55rem'
                }}
            >
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.45rem' }}>
                    <span style={{ fontSize: '0.76rem', fontWeight: 600, opacity: 0.8, display: 'inline-flex', alignItems: 'center', gap: '0.3rem', marginRight: '0.15rem' }}>
                        <Mail size={14} /> Mis cuentas ({accounts.length}/{maxAccounts}):
                    </span>

                    {accounts.map((acc, idx) => {
                        const isSelected = !isAddingNew && String(currentAccount?.id) === String(acc.id);
                        return (
                            <button
                                key={acc.id || acc.email}
                                type="button"
                                className={isSelected ? 'btn-primary' : 'btn-secondary'}
                                onClick={() => handleSelectExistingAccount(acc.id)}
                                style={{
                                    height: '32px',
                                    fontSize: '0.76rem',
                                    padding: '0 0.7rem',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '0.35rem'
                                }}
                                title={`${acc.email}${acc.is_primary ? ' (Principal)' : ''}`}
                            >
                                {acc.is_primary && <Star size={12} fill="currentColor" />}
                                <span>{acc.account_label || acc.email || `Cuenta ${idx + 1}`}</span>
                                {acc.account_label && (
                                    <span style={{ opacity: 0.75, fontSize: '0.7rem' }}>({acc.email})</span>
                                )}
                            </button>
                        );
                    })}

                    {accounts.length === 0 && (
                        <span style={{ fontSize: '0.78rem', opacity: 0.75 }}>Configura tu primera cuenta de correo</span>
                    )}

                    {accounts.length > 0 && canAddMore && !isAddingNew && (
                        <button
                            type="button"
                            className="btn-secondary"
                            onClick={handleStartAddAccount}
                            style={{
                                height: '32px',
                                fontSize: '0.76rem',
                                padding: '0 0.75rem',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.3rem',
                                borderStyle: 'dashed'
                            }}
                        >
                            <Plus size={13} /> Agregar 2da cuenta
                        </button>
                    )}

                    {isAddingNew && (
                        <span className="badge badge-active" style={{ fontSize: '0.72rem', padding: '0.2rem 0.55rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                            Nueva 2da cuenta
                            <button
                                type="button"
                                onClick={() => { setIsAddingNew(false); setTestResult(null); onCancelAddAccount?.(); }}
                                style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', padding: 0, display: 'inline-flex' }}
                                title="Cancelar nueva cuenta"
                                aria-label="Cancelar nueva cuenta"
                            >
                                <X size={12} />
                            </button>
                        </span>
                    )}
                </div>

                {!isAddingNew && currentAccount && accounts.length > 1 && !currentAccount.is_primary && (
                    <button
                        type="button"
                        className="btn-secondary"
                        onClick={handleSetPrimary}
                        disabled={settingPrimary}
                        style={{ height: '30px', fontSize: '0.74rem', padding: '0 0.65rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                    >
                        {settingPrimary ? <Loader2 size={12} className="spin" /> : <Star size={12} />}
                        Establecer como principal
                    </button>
                )}
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', borderBottom: '1px solid var(--border-color, rgba(255,255,255,0.1))', paddingBottom: '0.5rem' }}>
                {tabs.map((t) => {
                    const Icon = t.icon;
                    const active = activeTab === t.id;
                    return (
                        <button
                            key={t.id}
                            type="button"
                            className={active ? 'btn-primary' : 'btn-secondary'}
                            onClick={() => setActiveTab(t.id)}
                            style={{ height: '32px', fontSize: '0.78rem', padding: '0 0.7rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                        >
                            <Icon size={13} /> {t.label}
                        </button>
                    );
                })}
            </div>

            {activeTab === 'account' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                    {isAddingNew && (
                        <div
                            className="card glass"
                            style={{
                                padding: '0.55rem 0.8rem',
                                fontSize: '0.78rem',
                                borderLeft: '3px solid var(--primary)',
                                background: 'rgba(37, 99, 235, 0.08)'
                            }}
                        >
                            Estás agregando tu <strong>2da cuenta de correo</strong>. Tendrá su propia bandeja, firma, contactos y notificaciones independientes.
                        </div>
                    )}

                    {!isCurrentMicrosoftOAuth && (
                        <div>
                            <label style={labelStyle}>Proveedor / Preconfiguración</label>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                                {MAIL_PRESETS.map((p) => (
                                    <button
                                        key={p.id}
                                        type="button"
                                        className={preset === p.id ? 'btn-primary' : 'btn-secondary'}
                                        onClick={() => applyPreset(p.id)}
                                        style={{ height: '30px', fontSize: '0.74rem', padding: '0 0.6rem' }}
                                    >
                                        {p.label}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    {showOutlookOAuthCard && (
                        <div
                            className="card glass"
                            style={{
                                padding: '0.75rem 0.9rem',
                                border: isCurrentMicrosoftOAuth
                                    ? '1px solid rgba(74, 222, 128, 0.35)'
                                    : '1px solid rgba(59, 130, 246, 0.4)',
                                background: isCurrentMicrosoftOAuth
                                    ? 'rgba(34, 197, 94, 0.08)'
                                    : 'rgba(37, 99, 235, 0.08)',
                                display: 'flex',
                                flexWrap: 'wrap',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: '0.65rem'
                            }}
                        >
                            <div style={{ flex: '1 1 280px', fontSize: '0.78rem', lineHeight: 1.45 }}>
                                {isCurrentMicrosoftOAuth ? (
                                    <>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontWeight: 600, color: '#4ade80' }}>
                                            <CheckCircle2 size={15} /> Conectado vía Microsoft / Outlook (OAuth2)
                                        </div>
                                        <div style={{ opacity: 0.85, marginTop: '0.15rem' }}>
                                            Tu buzón <strong>{currentAccount?.email}</strong> usa Microsoft Graph API con renovación automática de tokens (sin contraseña en texto plano).
                                        </div>
                                    </>
                                ) : (
                                    <>
                                        <div style={{ fontWeight: 600 }}>
                                            Conexión oficial para Outlook, Hotmail, Live y Microsoft 365
                                        </div>
                                        <div style={{ opacity: 0.82, marginTop: '0.15rem' }}>
                                            Microsoft deshabilitó el inicio de sesión con contraseña normal en Outlook/Hotmail. Conecta tu cuenta de forma segura con OAuth2 en un clic.
                                        </div>
                                    </>
                                )}
                            </div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                                {msOAuthStatus.configured ? (
                                    <button
                                        type="button"
                                        className="btn-primary"
                                        onClick={handleConnectMicrosoft}
                                        disabled={connectingMs}
                                        style={{ height: '36px', fontSize: '0.8rem', padding: '0 0.95rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                                    >
                                        {connectingMs ? <Loader2 size={14} className="spin" /> : <ExternalLink size={14} />}
                                        {connectingMs
                                            ? 'Esperando a Microsoft...'
                                            : (isCurrentMicrosoftOAuth ? 'Reconectar con Microsoft' : 'Conectar con Microsoft / Outlook')}
                                    </button>
                                ) : (
                                    canManageGlobal ? (
                                        <button
                                            type="button"
                                            className="btn-primary"
                                            onClick={() => setActiveTab('global')}
                                            style={{ height: '36px', fontSize: '0.78rem', padding: '0 0.9rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                                        >
                                            <Shield size={14} /> Activar Outlook en Políticas Globales
                                        </button>
                                    ) : (
                                        <span style={{ fontSize: '0.74rem', opacity: 0.8 }}>
                                            Solicita a un administrador activar Outlook en Políticas Globales.
                                        </span>
                                    )
                                )}
                            </div>
                        </div>
                    )}

                    <div className="form-grid form-grid-2">
                        <div>
                            <label style={labelStyle}>Correo electrónico *</label>
                            <input
                                type="email"
                                value={form.email}
                                disabled={isCurrentMicrosoftOAuth}
                                onChange={(e) => setForm({ ...form, email: e.target.value })}
                                placeholder={isAddingNew ? 'segundo.correo@outlook.com' : 'usuario@sipesv.com'}
                                style={{ ...inputStyle, ...(isCurrentMicrosoftOAuth ? { opacity: 0.75 } : {}) }}
                            />
                        </div>
                        <div>
                            <label style={labelStyle}>Etiqueta corta (opcional)</label>
                            <input
                                type="text"
                                value={form.account_label}
                                onChange={(e) => setForm({ ...form, account_label: e.target.value })}
                                placeholder={isAddingNew ? 'Ej: Outlook / Andelsa' : 'Ej: SIPE Principal'}
                                maxLength={80}
                                style={inputStyle}
                            />
                        </div>
                        <div>
                            <label style={labelStyle}>Nombre visible (Remitente)</label>
                            <input type="text" value={form.display_name} onChange={(e) => setForm({ ...form, display_name: e.target.value })} placeholder="Ej: Raúl Sosa - SIPE" style={inputStyle} />
                        </div>
                        {!isCurrentMicrosoftOAuth && (
                            <>
                                <div>
                                    <label style={labelStyle}>
                                        <KeyRound size={12} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                                        Contraseña {hasExistingPassword ? '(guardada cifrada)' : '*'}
                                    </label>
                                    <input
                                        type="password"
                                        value={form.password}
                                        onChange={(e) => setForm({ ...form, password: e.target.value })}
                                        placeholder={hasExistingPassword ? 'Dejar en blanco para conservar' : 'Contraseña o App Password'}
                                        style={inputStyle}
                                    />
                                </div>
                                <div>
                                    <label style={labelStyle}>Usuario de autenticación (opcional)</label>
                                    <input type="text" value={form.auth_username} onChange={(e) => setForm({ ...form, auth_username: e.target.value })} placeholder="Igual al correo si queda vacío" style={inputStyle} />
                                </div>
                            </>
                        )}
                        <div>
                            <label style={labelStyle}>Responder a (Reply-To, opcional)</label>
                            <input type="email" value={form.reply_to} onChange={(e) => setForm({ ...form, reply_to: e.target.value })} style={inputStyle} />
                        </div>
                    </div>

                    {!isCurrentMicrosoftOAuth && domainSuggestion && (
                        <div
                            className="card glass"
                            style={{
                                padding: '0.5rem 0.75rem',
                                fontSize: '0.78rem',
                                display: 'flex',
                                flexWrap: 'wrap',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: '0.5rem',
                                border: '1px solid rgba(59, 130, 246, 0.35)'
                            }}
                        >
                            <span>Detectamos un dominio de <strong>{domainSuggestion.label}</strong> ({domainSuggestion.imap_host}).</span>
                            <button
                                type="button"
                                className="btn-secondary"
                                onClick={() => applyPreset(domainSuggestion.id)}
                                style={{ height: '30px', fontSize: '0.74rem', padding: '0 0.65rem' }}
                            >
                                Aplicar {domainSuggestion.label}
                            </button>
                        </div>
                    )}

                    {!isCurrentMicrosoftOAuth && (
                        <div className="form-grid form-grid-3">
                            <div>
                                <label style={labelStyle}>Servidor IMAP (Entrante)</label>
                                <input type="text" value={form.imap_host} onChange={(e) => setForm({ ...form, imap_host: e.target.value })} style={inputStyle} />
                            </div>
                            <div>
                                <label style={labelStyle}>Puerto IMAP</label>
                                <input type="number" value={form.imap_port} onChange={(e) => setForm({ ...form, imap_port: Number(e.target.value) })} style={{ ...inputStyle, maxWidth: '130px' }} />
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', justifyContent: 'center' }}>
                                <label style={checkLabelStyle}><input type="checkbox" checked={form.imap_secure} onChange={(e) => setForm({ ...form, imap_secure: e.target.checked })} style={{ width: '16px', height: '16px' }} /> SSL / TLS</label>
                                <label style={checkLabelStyle}><input type="checkbox" checked={!form.imap_tls_reject_unauthorized} onChange={(e) => setForm({ ...form, imap_tls_reject_unauthorized: !e.target.checked })} style={{ width: '16px', height: '16px' }} /> Permitir certificado TLS autofirmado</label>
                            </div>

                            <div>
                                <label style={labelStyle}>Servidor SMTP (Saliente)</label>
                                <input type="text" value={form.smtp_host} onChange={(e) => setForm({ ...form, smtp_host: e.target.value })} style={inputStyle} />
                            </div>
                            <div>
                                <label style={labelStyle}>Puerto SMTP</label>
                                <input type="number" value={form.smtp_port} onChange={(e) => setForm({ ...form, smtp_port: Number(e.target.value) })} style={{ ...inputStyle, maxWidth: '130px' }} />
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', justifyContent: 'center' }}>
                                <label style={checkLabelStyle}><input type="checkbox" checked={form.smtp_secure} onChange={(e) => setForm({ ...form, smtp_secure: e.target.checked })} style={{ width: '16px', height: '16px' }} /> SSL / TLS</label>
                                <label style={checkLabelStyle}><input type="checkbox" checked={!form.smtp_tls_reject_unauthorized} onChange={(e) => setForm({ ...form, smtp_tls_reject_unauthorized: !e.target.checked })} style={{ width: '16px', height: '16px' }} /> Permitir certificado TLS autofirmado</label>
                            </div>
                        </div>
                    )}

                    <div className="form-grid form-grid-2">
                        <div>
                            <label style={labelStyle}>CC por defecto (opcional)</label>
                            <input type="text" value={form.default_cc} onChange={(e) => setForm({ ...form, default_cc: e.target.value })} placeholder="correo1@sipesv.com, correo2@..." style={inputStyle} />
                        </div>
                        <div>
                            <label style={labelStyle}>CCO por defecto (opcional)</label>
                            <input type="text" value={form.default_bcc} onChange={(e) => setForm({ ...form, default_bcc: e.target.value })} placeholder="archivo@sipesv.com" style={inputStyle} />
                        </div>
                    </div>

                    {testResult && (
                        <div className="form-grid form-grid-2">
                            <div className="card glass" style={{ padding: '0.55rem 0.75rem', fontSize: '0.78rem', display: 'flex', alignItems: 'center', gap: '0.45rem', color: testResult.imap?.ok ? '#4ade80' : '#f87171' }}>
                                {testResult.imap?.ok ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
                                IMAP: {testResult.imap?.ok ? `OK (${testResult.imap?.mailboxes?.length || 0} carpetas)` : (testResult.imap?.error || 'Error')}
                            </div>
                            <div className="card glass" style={{ padding: '0.55rem 0.75rem', fontSize: '0.78rem', display: 'flex', alignItems: 'center', gap: '0.45rem', color: testResult.smtp?.ok ? '#4ade80' : '#f87171' }}>
                                {testResult.smtp?.ok ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
                                SMTP: {testResult.smtp?.ok ? 'OK (autenticado)' : (testResult.smtp?.error || 'Error')}
                            </div>
                        </div>
                    )}

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
                        <button type="button" className="btn-secondary" onClick={handleTest} disabled={testing} style={{ height: '36px', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                            {testing ? <Loader2 size={14} className="spin" /> : <CheckCircle2 size={14} />} Probar IMAP/SMTP
                        </button>
                        <button type="button" className="btn-secondary" onClick={handleTestSend} disabled={testSending} style={{ height: '36px', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                            {testSending ? <Loader2 size={14} className="spin" /> : <Send size={14} />} Enviar correo prueba
                        </button>
                        {!isAddingNew && currentAccount?.id && (
                            <button type="button" className="btn-danger" onClick={handleDelete} style={{ height: '36px', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                                <Trash2 size={14} /> Desconectar esta cuenta
                            </button>
                        )}
                    </div>
                </div>
            )}

            {activeTab === 'signature' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-secondary, #94a3b8)' }}>
                        Esta firma HTML se inserta automáticamente al redactar nuevos correos desde <strong>{form.email || 'esta cuenta'}</strong>.
                    </p>
                    <RichEmailEditor
                        value={form.signature_html}
                        onChange={(html) => setForm((prev) => ({ ...prev, signature_html: html }))}
                        minHeight={180}
                        placeholder="Ej: Raúl Sosa · Gerencia SIPE · Tel: ..."
                    />
                </div>
            )}

            {activeTab === 'prefs' && (
                <div className="form-grid form-grid-2">
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                        <label style={checkLabelStyle}>
                            <input type="checkbox" checked={preferences.saveToSent} onChange={(e) => setPreferences({ ...preferences, saveToSent: e.target.checked })} style={{ width: '16px', height: '16px' }} />
                            Guardar copia en carpeta Enviados (IMAP)
                        </label>
                        <label style={checkLabelStyle}>
                            <input type="checkbox" checked={preferences.pushNotifyIncoming} onChange={(e) => setPreferences({ ...preferences, pushNotifyIncoming: e.target.checked })} style={{ width: '16px', height: '16px' }} />
                            Alertar correos nuevos en escritorio
                        </label>
                        <label style={checkLabelStyle}>
                            <input type="checkbox" checked={preferences.pushNotifyFailed} onChange={(e) => setPreferences({ ...preferences, pushNotifyFailed: e.target.checked })} style={{ width: '16px', height: '16px' }} />
                            Alertar fallos de envío SMTP
                        </label>
                        <label style={checkLabelStyle}>
                            <input type="checkbox" checked={preferences.pushSoundEnabled} onChange={(e) => setPreferences({ ...preferences, pushSoundEnabled: e.target.checked })} style={{ width: '16px', height: '16px' }} />
                            Reproducir sonido discreto en avisos
                        </label>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', alignItems: 'center' }}>
                            <button type="button" className="btn-secondary" onClick={handleRequestNotif} style={{ height: '34px', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                                <Bell size={14} /> Escritorio: {notifPermLabel}
                            </button>
                            {notifPerm === 'granted' && (
                                <button type="button" className="btn-secondary" onClick={handleTestDesktopNotif} style={{ height: '34px', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                                    Probar aviso escritorio
                                </button>
                            )}
                        </div>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                        <div>
                            <label style={labelStyle}>Correos por página</label>
                            <input type="number" min={10} max={50} value={preferences.inboxLimit} onChange={(e) => setPreferences({ ...preferences, inboxLimit: Number(e.target.value) })} style={{ ...inputStyle, maxWidth: '120px' }} />
                        </div>
                        <div>
                            <label style={labelStyle}>Carpeta Enviados personalizada (opcional)</label>
                            <input type="text" value={preferences.sentFolder} onChange={(e) => setPreferences({ ...preferences, sentFolder: e.target.value })} placeholder="Autodetectar" style={inputStyle} />
                        </div>
                        <div>
                            <label style={labelStyle}>Carpeta Papelera personalizada (opcional)</label>
                            <input type="text" value={preferences.trashFolder} onChange={(e) => setPreferences({ ...preferences, trashFolder: e.target.value })} placeholder="Autodetectar" style={inputStyle} />
                        </div>
                        <div>
                            <label style={labelStyle}>Revisión automática de alertas (min)</label>
                            <select value={preferences.pushCheckIntervalMinutes} onChange={(e) => setPreferences({ ...preferences, pushCheckIntervalMinutes: Number(e.target.value) })} style={{ ...selectStyle, maxWidth: '170px' }}>
                                <option value={0}>Desactivado</option>
                                <option value={1}>Cada 1 min</option>
                                <option value={2}>Cada 2 min</option>
                                <option value={5}>Cada 5 min</option>
                                <option value={10}>Cada 10 min</option>
                            </select>
                        </div>
                        <div>
                            <label style={labelStyle}>Auto-actualización de bandeja (min)</label>
                            <select value={preferences.autoRefreshMinutes} onChange={(e) => setPreferences({ ...preferences, autoRefreshMinutes: Number(e.target.value) })} style={{ ...selectStyle, maxWidth: '170px' }}>
                                <option value={0}>Desactivado</option>
                                <option value={2}>Cada 2 min</option>
                                <option value={5}>Cada 5 min</option>
                                <option value={10}>Cada 10 min</option>
                            </select>
                        </div>
                    </div>
                </div>
            )}

            {activeTab === 'security' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
                    <div
                        className="card glass"
                        style={{
                            padding: '0.65rem 0.85rem',
                            borderLeft: '3px solid #22c55e',
                            background: 'rgba(34, 197, 94, 0.08)',
                            fontSize: '0.78rem',
                            lineHeight: 1.45,
                            display: 'flex',
                            alignItems: 'flex-start',
                            gap: '0.5rem'
                        }}
                    >
                        <Lock size={15} color="#4ade80" style={{ flexShrink: 0, marginTop: '2px' }} />
                        <div>
                            <strong>Protección automática contra descargas y rastreadores:</strong> Por defecto no se cargan imágenes remotas/incrustadas ni se habilita la descarga directa de archivos de remitentes externos hasta que confíes en ellos o los autorices en el correo.
                        </div>
                    </div>

                    <div className="form-grid form-grid-2">
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                            <label style={checkLabelStyle}>
                                <input
                                    type="checkbox"
                                    checked={preferences.blockUntrustedImages}
                                    onChange={(e) => setPreferences({ ...preferences, blockUntrustedImages: e.target.checked })}
                                    style={{ width: '16px', height: '16px' }}
                                />
                                Bloquear imágenes externas e incrustadas de remitentes no seguros
                            </label>
                            <label style={checkLabelStyle}>
                                <input
                                    type="checkbox"
                                    checked={preferences.blockUntrustedAttachments}
                                    onChange={(e) => setPreferences({ ...preferences, blockUntrustedAttachments: e.target.checked })}
                                    style={{ width: '16px', height: '16px' }}
                                />
                                Bloquear descarga y vista previa directa de archivos de remitentes no seguros
                            </label>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                            <label style={checkLabelStyle}>
                                <input
                                    type="checkbox"
                                    checked={preferences.trustInternalDomains}
                                    onChange={(e) => setPreferences({ ...preferences, trustInternalDomains: e.target.checked })}
                                    style={{ width: '16px', height: '16px' }}
                                />
                                Confiar automáticamente en dominios corporativos (@sipesv.com, @andelsa.com.sv, @somoscmi.com)
                            </label>
                            <label style={checkLabelStyle}>
                                <input
                                    type="checkbox"
                                    checked={preferences.trustSavedContacts}
                                    onChange={(e) => setPreferences({ ...preferences, trustSavedContacts: e.target.checked })}
                                    style={{ width: '16px', height: '16px' }}
                                />
                                Confiar automáticamente en contactos guardados en mi libreta
                            </label>
                        </div>
                    </div>

                    <div className="form-grid form-grid-2">
                        <div className="card glass" style={{ padding: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                            <div>
                                <strong style={{ fontSize: '0.82rem' }}>Remitentes seguros ({(preferences.trustedSenders || []).length})</strong>
                                <div style={{ fontSize: '0.73rem', opacity: 0.75 }}>Correos exactos con permiso para mostrar imágenes y abrir adjuntos.</div>
                            </div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                                <input
                                    type="email"
                                    value={newTrustedSender}
                                    onChange={(e) => setNewTrustedSender(e.target.value)}
                                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddTrustedSender(); } }}
                                    placeholder="ej. facturacion@pumaenergy.com"
                                    style={{ ...inputStyle, flex: '1 1 180px' }}
                                />
                                <button
                                    type="button"
                                    className="btn-primary"
                                    onClick={handleAddTrustedSender}
                                    style={{ height: '36px', fontSize: '0.78rem', padding: '0 0.8rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                                >
                                    <Plus size={14} /> Agregar
                                </button>
                            </div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', maxHeight: '140px', overflowY: 'auto' }}>
                                {(preferences.trustedSenders || []).length === 0 && (
                                    <span style={{ fontSize: '0.75rem', opacity: 0.65 }}>Sin remitentes manuales agregados.</span>
                                )}
                                {(preferences.trustedSenders || []).map((sender) => (
                                    <span
                                        key={sender}
                                        className="badge"
                                        style={{
                                            fontSize: '0.73rem',
                                            padding: '0.2rem 0.45rem',
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            gap: '0.3rem',
                                            border: '1px solid rgba(74, 222, 128, 0.35)',
                                            background: 'rgba(34, 197, 94, 0.12)',
                                            color: '#bbf7d0'
                                        }}
                                    >
                                        {sender}
                                        <button
                                            type="button"
                                            onClick={() => handleRemoveTrustedSender(sender)}
                                            style={{ background: 'transparent', border: 'none', color: 'inherit', cursor: 'pointer', padding: 0, display: 'inline-flex' }}
                                            aria-label={`Quitar ${sender}`}
                                        >
                                            <X size={12} />
                                        </button>
                                    </span>
                                ))}
                            </div>
                        </div>

                        <div className="card glass" style={{ padding: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                            <div>
                                <strong style={{ fontSize: '0.82rem' }}>Dominios seguros ({(preferences.trustedDomains || []).length})</strong>
                                <div style={{ fontSize: '0.73rem', opacity: 0.75 }}>Dominios corporativos o proveedores confiables (no se permiten correos públicos como gmail/outlook).</div>
                            </div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                                <input
                                    type="text"
                                    value={newTrustedDomain}
                                    onChange={(e) => setNewTrustedDomain(e.target.value)}
                                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddTrustedDomain(); } }}
                                    placeholder="ej. pumaenergy.com, infile.com.sv"
                                    style={{ ...inputStyle, flex: '1 1 180px' }}
                                />
                                <button
                                    type="button"
                                    className="btn-primary"
                                    onClick={handleAddTrustedDomain}
                                    style={{ height: '36px', fontSize: '0.78rem', padding: '0 0.8rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                                >
                                    <Plus size={14} /> Agregar
                                </button>
                            </div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', maxHeight: '140px', overflowY: 'auto' }}>
                                {(preferences.trustedDomains || []).length === 0 && (
                                    <span style={{ fontSize: '0.75rem', opacity: 0.65 }}>Sin dominios manuales agregados.</span>
                                )}
                                {(preferences.trustedDomains || []).map((domain) => (
                                    <span
                                        key={domain}
                                        className="badge"
                                        style={{
                                            fontSize: '0.73rem',
                                            padding: '0.2rem 0.45rem',
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            gap: '0.3rem',
                                            border: '1px solid rgba(96, 165, 250, 0.35)',
                                            background: 'rgba(59, 130, 246, 0.14)',
                                            color: '#bfdbfe'
                                        }}
                                    >
                                        @{domain}
                                        <button
                                            type="button"
                                            onClick={() => handleRemoveTrustedDomain(domain)}
                                            style={{ background: 'transparent', border: 'none', color: 'inherit', cursor: 'pointer', padding: 0, display: 'inline-flex' }}
                                            aria-label={`Quitar @${domain}`}
                                        >
                                            <X size={12} />
                                        </button>
                                    </span>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {activeTab === 'templates' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    {DOCUMENT_TEMPLATE_DEFS.map((def) => {
                        const current = templates[def.key] || {};
                        return (
                            <div key={def.key} className="card glass" style={{ padding: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                                <strong style={{ fontSize: '0.84rem' }}>{def.label}</strong>
                                <div className="form-grid form-grid-2">
                                    <div>
                                        <label style={labelStyle}>Asunto</label>
                                        <input
                                            type="text"
                                            value={current.subject ?? def.defaultSubject}
                                            onChange={(e) => setTemplates({ ...templates, [def.key]: { ...current, subject: e.target.value } })}
                                            style={inputStyle}
                                        />
                                    </div>
                                    <div>
                                        <label style={labelStyle}>CC opcional</label>
                                        <input
                                            type="text"
                                            value={current.cc || ''}
                                            onChange={(e) => setTemplates({ ...templates, [def.key]: { ...current, cc: e.target.value } })}
                                            style={inputStyle}
                                        />
                                    </div>
                                </div>
                                <div>
                                    <label style={labelStyle}>Cuerpo (variables: {def.variables.join(', ')})</label>
                                    <textarea
                                        rows={3}
                                        value={current.body ?? def.defaultBody}
                                        onChange={(e) => setTemplates({ ...templates, [def.key]: { ...current, body: e.target.value } })}
                                        style={{ width: '100%', height: 'auto', minHeight: '84px', resize: 'vertical', fontSize: '0.8rem', padding: '0.45rem 0.6rem', lineHeight: 1.45 }}
                                    />
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {activeTab === 'contacts' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', alignItems: 'flex-end' }}>
                        <div style={{ flex: '1 1 160px' }}>
                            <label style={labelStyle}>Nombre</label>
                            <input type="text" value={newContact.name} onChange={(e) => setNewContact({ ...newContact, name: e.target.value })} placeholder="Ej: Contabilidad SIPE" style={inputStyle} />
                        </div>
                        <div style={{ flex: '1 1 190px' }}>
                            <label style={labelStyle}>Correo</label>
                            <input type="email" value={newContact.email} onChange={(e) => setNewContact({ ...newContact, email: e.target.value })} placeholder="correo@sipesv.com" style={inputStyle} />
                        </div>
                        <div style={{ width: '145px' }}>
                            <label style={labelStyle}>Categoría</label>
                            <select value={newContact.category} onChange={(e) => setNewContact({ ...newContact, category: e.target.value })} style={selectStyle}>
                                {CONTACT_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                            </select>
                        </div>
                        <button type="button" className="btn-primary" onClick={handleAddContact} style={{ height: '36px', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                            <Plus size={14} /> Agregar
                        </button>
                        {!isAddingNew && currentAccount?.id && (
                            <button type="button" className="btn-secondary" onClick={handleSyncContacts} disabled={syncingContacts} style={{ height: '36px', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                                {syncingContacts ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />} Sincronizar buzón
                            </button>
                        )}
                    </div>

                    <div className="card glass table-responsive" style={{ maxHeight: '280px', overflowY: 'auto' }}>
                        <table style={{ width: '100%', minWidth: '640px', borderCollapse: 'collapse' }}>
                            <thead>
                                <tr>
                                    <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textAlign: 'left', textTransform: 'uppercase' }}>Nombre</th>
                                    <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textAlign: 'left', textTransform: 'uppercase' }}>Correo</th>
                                    <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textAlign: 'left', textTransform: 'uppercase' }}>Categoría</th>
                                    <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textAlign: 'right', textTransform: 'uppercase' }}>Acción</th>
                                </tr>
                            </thead>
                            <tbody>
                                {contacts.length === 0 && (
                                    <tr><td colSpan={4} style={{ padding: '1rem', textAlign: 'center', fontSize: '0.8rem', opacity: 0.7 }}>Sin contactos guardados aún.</td></tr>
                                )}
                                {contacts.map((c) => (
                                    <tr key={c.id || c.email} style={{ borderTop: '1px solid var(--border-color, rgba(255,255,255,0.08))' }}>
                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem' }}>{c.name}</td>
                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem' }}>{c.email}</td>
                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.76rem' }}><span className="badge" style={{ fontSize: '0.7rem', padding: '0.12rem 0.4rem' }}>{c.category}</span></td>
                                        <td style={{ padding: '0.45rem 0.5rem', textAlign: 'right' }}>
                                            <button type="button" onClick={() => setContacts((prev) => prev.filter((x) => x.email !== c.email))} style={{ background: 'transparent', border: 'none', color: '#f87171', cursor: 'pointer' }} aria-label="Eliminar contacto">
                                                <Trash2 size={14} />
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {activeTab === 'global' && canManageGlobal && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    <div className="form-grid form-grid-2">
                        <div>
                            <label style={labelStyle}>Host IMAP por defecto</label>
                            <input type="text" value={globalForm.defaultImapHost} onChange={(e) => setGlobalForm({ ...globalForm, defaultImapHost: e.target.value })} style={inputStyle} />
                        </div>
                        <div>
                            <label style={labelStyle}>Host SMTP por defecto</label>
                            <input type="text" value={globalForm.defaultSmtpHost} onChange={(e) => setGlobalForm({ ...globalForm, defaultSmtpHost: e.target.value })} style={inputStyle} />
                        </div>
                        <div>
                            <label style={labelStyle}>Máximo adjuntos (MB total)</label>
                            <input type="number" min={1} max={10} value={globalForm.maxAttachmentMb} onChange={(e) => setGlobalForm({ ...globalForm, maxAttachmentMb: Number(e.target.value) })} style={{ ...inputStyle, maxWidth: '120px' }} />
                        </div>
                        <div>
                            <label style={labelStyle}>Máximo cantidad de adjuntos</label>
                            <input type="number" min={1} max={10} value={globalForm.maxAttachmentsCount} onChange={(e) => setGlobalForm({ ...globalForm, maxAttachmentsCount: Number(e.target.value) })} style={{ ...inputStyle, maxWidth: '120px' }} />
                        </div>
                        <div className="span-2">
                            <label style={labelStyle}>Dominios destinatarios permitidos (vacío = todos)</label>
                            <input type="text" value={globalForm.allowedRecipientDomains} onChange={(e) => setGlobalForm({ ...globalForm, allowedRecipientDomains: e.target.value })} placeholder="Ej: sipesv.com, andelsa.com.sv" style={inputStyle} />
                        </div>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem' }}>
                        <label style={checkLabelStyle}><input type="checkbox" checked={globalForm.allowInlineImages} onChange={(e) => setGlobalForm({ ...globalForm, allowInlineImages: e.target.checked })} style={{ width: '16px', height: '16px' }} /> Permitir imágenes inline</label>
                        <label style={checkLabelStyle}><input type="checkbox" checked={globalForm.defaultSaveToSent} onChange={(e) => setGlobalForm({ ...globalForm, defaultSaveToSent: e.target.checked })} style={{ width: '16px', height: '16px' }} /> Guardar en Enviados por defecto</label>
                    </div>
                    <div>
                        <label style={labelStyle}>Firma global por defecto (fallback)</label>
                        <RichEmailEditor value={globalForm.defaultSignatureHtml} onChange={(html) => setGlobalForm({ ...globalForm, defaultSignatureHtml: html })} minHeight={120} />
                    </div>
                    <div>
                        <button type="button" className="btn-primary" onClick={handleSaveGlobal} disabled={saving} style={{ height: '36px', fontSize: '0.82rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                            {saving ? <Loader2 size={14} className="spin" /> : <Save size={14} />} Guardar políticas globales
                        </button>
                    </div>

                    <div
                        className="card glass"
                        style={{
                            padding: '0.9rem 1rem',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '0.7rem',
                            border: '1px solid rgba(59, 130, 246, 0.3)'
                        }}
                    >
                        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                            <strong style={{ fontSize: '0.88rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                                <Mail size={15} /> Integración Outlook / Hotmail / Microsoft 365 (OAuth2)
                            </strong>
                            <span className={`badge ${msOAuthStatus.configured ? 'badge-active' : 'badge-inactive'}`} style={{ fontSize: '0.72rem', padding: '0.15rem 0.5rem' }}>
                                {msOAuthStatus.configured ? `Activa (${msOAuthStatus.source.toUpperCase()})` : 'Pendiente de configurar'}
                            </span>
                        </div>

                        <div style={{ fontSize: '0.77rem', opacity: 0.85, lineHeight: 1.5 }}>
                            Microsoft exige OAuth2 para cuentas <strong>@outlook.com, @hotmail.com, @live.com y Microsoft 365</strong>. Registra una app gratuita (sin tarjeta) en{' '}
                            <a href="https://portal.azure.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade" target="_blank" rel="noopener noreferrer" style={{ color: '#60a5fa' }}>
                                Microsoft Entra ID (App registrations)
                            </a>
                            : elige <em>&quot;Cuentas en cualquier directorio organizativo y cuentas personales de Microsoft&quot;</em>, agrega la URI Web de abajo y los permisos delegados de Microsoft Graph <code>User.Read</code>, <code>Mail.ReadWrite</code>, <code>Mail.Send</code> y <code>offline_access</code>.
                        </div>

                        <div>
                            <label style={labelStyle}>URI de redirección (Web) a registrar en Microsoft</label>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', alignItems: 'center' }}>
                                <input
                                    type="text"
                                    readOnly
                                    value={msOAuthStatus.redirectUri}
                                    style={{ ...inputStyle, flex: '1 1 280px', fontFamily: 'monospace', fontSize: '0.78rem' }}
                                />
                                <button type="button" className="btn-secondary" onClick={handleCopyRedirectUri} style={{ height: '36px', fontSize: '0.78rem', padding: '0 0.75rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                                    <Copy size={13} /> Copiar URI
                                </button>
                            </div>
                        </div>

                        <div className="form-grid form-grid-2">
                            <div>
                                <label style={labelStyle}>Application (client) ID *</label>
                                <input
                                    type="text"
                                    value={msOAuthForm.clientId}
                                    onChange={(e) => setMsOAuthForm({ ...msOAuthForm, clientId: e.target.value })}
                                    placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                                    style={inputStyle}
                                />
                            </div>
                            <div>
                                <label style={labelStyle}>
                                    Client Secret (Value) {msOAuthStatus.hasClientSecret ? '(guardado cifrado)' : '*'}
                                </label>
                                <input
                                    type="password"
                                    value={msOAuthForm.clientSecret}
                                    onChange={(e) => setMsOAuthForm({ ...msOAuthForm, clientSecret: e.target.value })}
                                    placeholder={msOAuthStatus.hasClientSecret ? 'Dejar vacío para conservar el actual' : 'Pegar Value del secreto'}
                                    style={inputStyle}
                                />
                            </div>
                            <div>
                                <label style={labelStyle}>Tenant ID (usar &quot;common&quot; para Outlook + 365)</label>
                                <input
                                    type="text"
                                    value={msOAuthForm.tenantId}
                                    onChange={(e) => setMsOAuthForm({ ...msOAuthForm, tenantId: e.target.value })}
                                    placeholder="common"
                                    style={inputStyle}
                                />
                            </div>
                            <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                                <button
                                    type="button"
                                    className="btn-primary"
                                    onClick={handleSaveMicrosoftOAuthSettings}
                                    disabled={savingMsOAuth}
                                    style={{ height: '36px', fontSize: '0.8rem', padding: '0 1rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                                >
                                    {savingMsOAuth ? <Loader2 size={14} className="spin" /> : <Save size={14} />}
                                    Guardar credenciales Microsoft
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {activeTab !== 'global' && (
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: '0.5rem', borderTop: '1px solid var(--border-color, rgba(255,255,255,0.1))', paddingTop: '0.65rem' }}>
                    {isAddingNew && (
                        <button
                            type="button"
                            className="btn-secondary"
                            onClick={() => { setIsAddingNew(false); setTestResult(null); onCancelAddAccount?.(); }}
                            disabled={saving}
                            style={{ height: '36px', padding: '0 1rem', fontSize: '0.825rem' }}
                        >
                            Cancelar
                        </button>
                    )}
                    <button type="button" className="btn-primary" onClick={handleSave} disabled={saving} style={{ height: '36px', padding: '0 1.25rem', fontSize: '0.825rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                        {saving ? <Loader2 size={15} className="spin" /> : <Save size={15} />}
                        {saving ? 'Guardando...' : (isAddingNew ? 'Guardar 2da cuenta' : 'Guardar configuración')}
                    </button>
                </div>
            )}
        </div>
    );
}

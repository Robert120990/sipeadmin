import React, { useEffect, useState } from 'react';
import {
    Server, KeyRound, CheckCircle2, AlertCircle, Loader2, Save, Trash2,
    Send, Users, RefreshCw, Plus, Shield, Bell, FileText, Edit3
} from 'lucide-react';
import RichEmailEditor from './RichEmailEditor';
import api from '../../services/api';
import { useToast } from '../Toast';
import { useConfirm } from '../ConfirmDialog';
import {
    CONTACT_CATEGORIES,
    detectMailPreset,
    DOCUMENT_TEMPLATE_DEFS,
    MAIL_PRESETS
} from '../../utils/emailSettingsUtils';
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

export default function EmailSettingsPanel({ config, user, onSaved, onDeleted }) {
    const { addToast } = useToast();
    const { confirm } = useConfirm();
    const canManageGlobal = isAdminOrGlobal(user);

    const [activeTab, setActiveTab] = useState('account');
    const [saving, setSaving] = useState(false);
    const [testing, setTesting] = useState(false);
    const [testSending, setTestSending] = useState(false);
    const [syncingContacts, setSyncingContacts] = useState(false);
    const [testResult, setTestResult] = useState(null);

    const [preset, setPreset] = useState('cpanel');
    const [form, setForm] = useState({
        email: '',
        display_name: '',
        auth_username: '',
        reply_to: '',
        password: '',
        imap_host: 'box5644.bluehost.com',
        imap_port: 993,
        imap_secure: true,
        imap_tls_reject_unauthorized: true,
        smtp_host: 'box5644.bluehost.com',
        smtp_port: 465,
        smtp_secure: true,
        smtp_tls_reject_unauthorized: true,
        default_to: '',
        default_cc: '',
        default_bcc: '',
        signature_html: ''
    });
    const [preferences, setPreferences] = useState({
        saveToSent: true,
        sentFolder: '',
        trashFolder: '',
        inboxLimit: 30,
        autoRefreshMinutes: 0,
        pushNotifyIncoming: true,
        pushNotifyFailed: true,
        pushSoundEnabled: true,
        pushCheckIntervalMinutes: 1
    });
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

    useEffect(() => {
        const syncPerm = () => setNotifPerm(getNotificationPermission());
        window.addEventListener('sipe:push-permission-changed', syncPerm);
        window.addEventListener('focus', syncPerm);
        return () => {
            window.removeEventListener('sipe:push-permission-changed', syncPerm);
            window.removeEventListener('focus', syncPerm);
        };
    }, []);

    useEffect(() => {
        if (!config) return;
        const nextForm = {
            email: config.email || config.assigned_email || '',
            display_name: config.display_name || user?.nombre || '',
            auth_username: config.auth_username || '',
            reply_to: config.reply_to || '',
            password: '',
            imap_host: config.imap_host || 'box5644.bluehost.com',
            imap_port: Number(config.imap_port || 993),
            imap_secure: config.imap_secure !== false,
            imap_tls_reject_unauthorized: config.imap_tls_reject_unauthorized !== false,
            smtp_host: config.smtp_host || 'box5644.bluehost.com',
            smtp_port: Number(config.smtp_port || 465),
            smtp_secure: config.smtp_secure !== false,
            smtp_tls_reject_unauthorized: config.smtp_tls_reject_unauthorized !== false,
            default_to: config.default_to || '',
            default_cc: config.default_cc || '',
            default_bcc: config.default_bcc || '',
            signature_html: config.signature_html || ''
        };
        setForm(nextForm);
        setPreset(detectMailPreset(nextForm.imap_host, nextForm.smtp_host));
        setPreferences({
            saveToSent: config.preferences?.saveToSent !== false,
            sentFolder: config.preferences?.sentFolder || '',
            trashFolder: config.preferences?.trashFolder || '',
            inboxLimit: Number(config.preferences?.inboxLimit || 30),
            autoRefreshMinutes: Number(config.preferences?.autoRefreshMinutes || 0),
            pushNotifyIncoming: config.preferences?.pushNotifyIncoming !== false,
            pushNotifyFailed: config.preferences?.pushNotifyFailed !== false,
            pushSoundEnabled: config.preferences?.pushSoundEnabled !== false,
            pushCheckIntervalMinutes: Number(config.preferences?.pushCheckIntervalMinutes ?? 1)
        });
        setTemplates(config.templates || {});
        setContacts(Array.isArray(config.contacts) ? config.contacts : []);
        if (config.globalSettings) {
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
    }, [config, user?.nombre]);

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
        }
    };

    const handleSave = async () => {
        if (!form.email.trim()) {
            addToast('El correo electrónico es obligatorio.', 'warning');
            return;
        }
        setSaving(true);
        try {
            const { data } = await api.post('/email/config', {
                ...form,
                preferences,
                templates,
                contacts
            });
            setForm((prev) => ({ ...prev, password: '' }));
            addToast('Configuración de correo guardada correctamente.', 'success');
            notifyEmailConfigUpdated();
            onSaved?.(data.config);
        } catch (err) {
            addToast(err?.response?.data?.message || 'Error al guardar configuración.', 'error');
        } finally {
            setSaving(false);
        }
    };

    const handleTest = async () => {
        setTesting(true);
        setTestResult(null);
        try {
            const { data } = await api.post('/email/test', form);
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
            await api.post('/email/test-send', { ...form, to: form.email });
            addToast(`Correo de prueba enviado a ${form.email}`, 'success');
        } catch (err) {
            addToast(err?.response?.data?.message || 'Error al enviar correo de prueba.', 'error');
        } finally {
            setTestSending(false);
        }
    };

    const handleDelete = async () => {
        if (!await confirm('¿Deseas desconectar tu cuenta personal de correo? Esto no afecta el SMTP global de alertas.', { variant: 'danger' })) return;
        try {
            await api.delete('/email/config');
            addToast('Cuenta de correo desconectada.', 'success');
            notifyEmailConfigUpdated();
            onDeleted?.();
        } catch (err) {
            addToast(err?.response?.data?.message || 'Error al desconectar cuenta.', 'error');
        }
    };

    const handleSyncContacts = async () => {
        setSyncingContacts(true);
        try {
            const { data } = await api.post('/email/contacts/sync', {});
            const synced = data.contacts || [];
            setContacts(synced);
            if (config) onSaved?.({ ...config, contacts: synced });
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
                onSaved?.({ ...config, globalSettings: data.settings });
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

    const tabs = [
        { id: 'account', label: 'Cuenta IMAP/SMTP', icon: Server },
        { id: 'signature', label: 'Firma HTML', icon: Edit3 },
        { id: 'prefs', label: 'Preferencias', icon: Bell },
        { id: 'templates', label: 'Plantillas', icon: FileText },
        { id: 'contacts', label: `Contactos (${contacts.length})`, icon: Users },
        ...(canManageGlobal ? [{ id: 'global', label: 'Políticas Globales', icon: Shield }] : [])
    ];

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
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

                    <div className="form-grid form-grid-2">
                        <div>
                            <label style={labelStyle}>Correo electrónico *</label>
                            <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="usuario@sipesv.com" style={inputStyle} />
                        </div>
                        <div>
                            <label style={labelStyle}>Nombre visible (Remitente)</label>
                            <input type="text" value={form.display_name} onChange={(e) => setForm({ ...form, display_name: e.target.value })} placeholder="Ej: Raúl Sosa - SIPE" style={inputStyle} />
                        </div>
                        <div>
                            <label style={labelStyle}>Usuario de autenticación (opcional)</label>
                            <input type="text" value={form.auth_username} onChange={(e) => setForm({ ...form, auth_username: e.target.value })} placeholder="Igual al correo si queda vacío" style={inputStyle} />
                        </div>
                        <div>
                            <label style={labelStyle}>
                                <KeyRound size={12} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                                Contraseña {config?.hasPassword ? '(guardada cifrada)' : '*'}
                            </label>
                            <input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder={config?.hasPassword ? 'Dejar en blanco para conservar' : 'Contraseña o App Password'} style={inputStyle} />
                        </div>
                    </div>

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

                    <div className="form-grid form-grid-2">
                        <div>
                            <label style={labelStyle}>Responder a (Reply-To, opcional)</label>
                            <input type="email" value={form.reply_to} onChange={(e) => setForm({ ...form, reply_to: e.target.value })} style={inputStyle} />
                        </div>
                        <div>
                            <label style={labelStyle}>CC por defecto (opcional)</label>
                            <input type="text" value={form.default_cc} onChange={(e) => setForm({ ...form, default_cc: e.target.value })} placeholder="correo1@sipesv.com, correo2@..." style={inputStyle} />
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
                        {config?.configured && (
                            <button type="button" className="btn-danger" onClick={handleDelete} style={{ height: '36px', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                                <Trash2 size={14} /> Desconectar cuenta
                            </button>
                        )}
                    </div>
                </div>
            )}

            {activeTab === 'signature' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-secondary, #94a3b8)' }}>
                        Esta firma HTML se inserta automáticamente al redactar nuevos correos desde tu cuenta.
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
                        {config?.configured && (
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
                </div>
            )}

            {activeTab !== 'global' && (
                <div style={{ display: 'flex', justifyContent: 'flex-end', borderTop: '1px solid var(--border-color, rgba(255,255,255,0.1))', paddingTop: '0.65rem' }}>
                    <button type="button" className="btn-primary" onClick={handleSave} disabled={saving} style={{ height: '36px', padding: '0 1.25rem', fontSize: '0.825rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                        {saving ? <Loader2 size={15} className="spin" /> : <Save size={15} />}
                        {saving ? 'Guardando...' : 'Guardar configuración'}
                    </button>
                </div>
            )}
        </div>
    );
}

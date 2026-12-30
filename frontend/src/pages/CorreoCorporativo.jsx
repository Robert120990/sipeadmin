import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    Mail, MailOpen, Send, Inbox, Star, Trash2, RefreshCw, Paperclip, Settings,
    Sparkles, Search, Reply, ReplyAll, Forward, Plus, Loader2, Download, Eye,
    Folder, History, CheckCircle2, AlertCircle, X, Bell, BellOff, CalendarClock, Flag,
    ShieldCheck, ShieldAlert, Lock, Unlock, ImageOff
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';
import { useToast } from '../components/Toast';
import { useConfirm } from '../components/ConfirmDialog';
import { getStoredUser } from '../utils/auth';
import ComposeEmailModal from '../components/email/ComposeEmailModal';
import EmailSettingsPanel from '../components/email/EmailSettingsPanel';
import EmailAttachmentPreviewModal from '../components/email/EmailAttachmentPreviewModal';
import {
    escapeHtml,
    MAX_EMAIL_ATTACHMENTS,
    MAX_EMAIL_TOTAL_BYTES,
    plainTextToHtml,
    sanitizeEmailHtmlForReading,
    sanitizeEmailHtmlWithDomPurify
} from '../utils/emailHtmlUtils';
import { evaluateSenderTrust } from '../utils/emailSecurityUtils';
import {
    extractEmailAccounts,
    formatBytes,
    formatMessageListSummary,
    isOutlookEmailDomain,
    isOutgoingMailbox,
    MAX_USER_EMAIL_ACCOUNTS,
    resolveActiveEmailAccount,
    resolveInlineCidImages,
    resolveReplyRecipients
} from '../utils/emailSettingsUtils';
import {
    fetchEmailAttachmentBytes,
    triggerBrowserDownload,
    uint8ArrayToBase64
} from '../utils/emailAttachmentPreviewUtils';
import {
    enqueueDteHandoff,
    isImageReceiptFile,
    isJsonDteFile,
    isPdfReceiptFile,
    pairDteFiles,
    uint8BytesToDataUrl
} from '../utils/dteHandoff';
import {
    EMAIL_WORKFLOW_TAGS,
    getEmailWorkflowTag
} from '../utils/emailWorkflowTags';
import {
    getNotificationPermission,
    requestPushNotificationPermission,
    showSystemPushNotification,
    triggerManualEmailPushCheck,
    updateUnreadDesktopBadge
} from '../utils/emailPushNotifications';

const ACTIVE_ACCOUNT_SESSION_KEY = 'sipe_email_active_account_id';
const TARGET_ACCOUNT_SESSION_KEY = 'sipe_email_target_account_id';

const formatShortDate = (iso) => {
    if (!iso) return '';
    try {
        const d = new Date(iso);
        const now = new Date();
        const sameDay = d.toDateString() === now.toDateString();
        return sameDay
            ? d.toLocaleTimeString('es-SV', { hour: '2-digit', minute: '2-digit' })
            : d.toLocaleDateString('es-SV', { day: '2-digit', month: '2-digit', year: '2-digit' });
    } catch { return ''; }
};

export default function CorreoCorporativo() {
    const navigate = useNavigate();
    const { addToast } = useToast();
    const { confirm } = useConfirm();
    const user = useMemo(() => getStoredUser(), []);
    const isAdmin = Number(user?.role_id) === 1 || /^(admin|administrator|administrador|super\s*admin)/i.test(String(user?.role || user?.role_name || ''));
    const userPerms = useMemo(() => (Array.isArray(user?.permissions) ? user.permissions : []), [user]);
    const hasCorreoRoute = userPerms.includes('/dashboard/correo');
    const canCreateEmail = isAdmin || hasCorreoRoute || userPerms.includes('create_email');
    const canEditEmail = isAdmin || hasCorreoRoute || userPerms.includes('edit_email') || userPerms.includes('create_email');
    const canDeleteEmail = isAdmin || hasCorreoRoute || userPerms.includes('delete_email') || userPerms.includes('edit_email');

    const [viewMode, setViewMode] = useState('mailbox'); // mailbox | history | settings
    const [settingsAddMode, setSettingsAddMode] = useState(false);
    const [settingsInitialTab, setSettingsInitialTab] = useState(null);
    const [unlockedImagesKeys, setUnlockedImagesKeys] = useState(() => new Set());
    const [unlockedAttachmentsKeys, setUnlockedAttachmentsKeys] = useState(() => new Set());
    const [savingTrust, setSavingTrust] = useState(false);
    const [config, setConfig] = useState(null);
    const [activeAccountId, setActiveAccountId] = useState(() => {
        try {
            const pendingTarget = sessionStorage.getItem(TARGET_ACCOUNT_SESSION_KEY);
            if (pendingTarget) {
                sessionStorage.removeItem(TARGET_ACCOUNT_SESSION_KEY);
                return pendingTarget;
            }
            return sessionStorage.getItem(ACTIVE_ACCOUNT_SESSION_KEY) || '';
        } catch {
            return '';
        }
    });
    const [loadingConfig, setLoadingConfig] = useState(true);
    const [pushPerm, setPushPerm] = useState(() => getNotificationPermission());
    const [hidePushBanner, setHidePushBanner] = useState(false);

    const [mailboxes, setMailboxes] = useState([]);
    const [activeFolder, setActiveFolder] = useState('INBOX');
    const [messages, setMessages] = useState([]);
    const [totalMessages, setTotalMessages] = useState(0);
    const [hasMore, setHasMore] = useState(false);
    const [loadingMessages, setLoadingMessages] = useState(false);

    const [searchInput, setSearchInput] = useState('');
    const [searchQuery, setSearchQuery] = useState('');
    const [unreadOnly, setUnreadOnly] = useState(false);
    const [flaggedOnly, setFlaggedOnly] = useState(false);
    const [tagFilter, setTagFilter] = useState('all'); // 'all' | 'any' | tag_key
    const [folderTags, setFolderTags] = useState({ counts: {}, totalTagged: 0, items: [] });
    const [quickTagPickerUid, setQuickTagPickerUid] = useState(null);
    const [detailTagNote, setDetailTagNote] = useState('');
    const [savingTag, setSavingTag] = useState(false);

    const [selectedUids, setSelectedUids] = useState([]);
    const [activeUid, setActiveUid] = useState(null);
    const [activeDetail, setActiveDetail] = useState(null);
    const [loadingDetail, setLoadingDetail] = useState(false);
    const [preparingForward, setPreparingForward] = useState(false);

    const listReqSeqRef = useRef(0);
    const detailReqSeqRef = useRef(0);

    // Copiloto IA en lectura
    const [aiSummary, setAiSummary] = useState(null);
    const [aiReplies, setAiReplies] = useState(null);
    const [aiReadingLoading, setAiReadingLoading] = useState(false);

    // Historial
    const [historyItems, setHistoryItems] = useState([]);
    const [historyScope, setHistoryScope] = useState('mine'); // mine | account | all
    const [loadingHistory, setLoadingHistory] = useState(false);

    // Modales
    const [composeOpen, setComposeOpen] = useState(false);
    const [composeInitial, setComposeInitial] = useState(null);
    const [previewAttachment, setPreviewAttachment] = useState(null);
    const [sendingToControlPagos, setSendingToControlPagos] = useState(false);

    const accounts = useMemo(() => extractEmailAccounts(config), [config]);
    const maxAccounts = Number(config?.maxAccounts || MAX_USER_EMAIL_ACCOUNTS);
    const activeAccount = useMemo(
        () => resolveActiveEmailAccount(config, activeAccountId),
        [config, activeAccountId]
    );
    const currentAccountId = activeAccount?.id || '';
    const isConfigured = accounts.length > 0 || Boolean(config?.configured);
    const needsMicrosoftOAuth = Boolean(
        activeAccount
        && activeAccount.auth_type !== 'microsoft_oauth'
        && (
            isOutlookEmailDomain(activeAccount.email)
            || /(outlook\.office365\.com|smtp\.office365\.com|imap-mail\.outlook\.com)/i.test(String(activeAccount.imap_host || ''))
        )
    );

    const persistActiveAccount = useCallback((nextId) => {
        setActiveAccountId(nextId || '');
        try {
            if (nextId) sessionStorage.setItem(ACTIVE_ACCOUNT_SESSION_KEY, String(nextId));
            else sessionStorage.removeItem(ACTIVE_ACCOUNT_SESSION_KEY);
        } catch { /* noop */ }
    }, []);

    const handleSwitchAccount = useCallback((nextId) => {
        if (!nextId || String(nextId) === String(currentAccountId)) return;
        listReqSeqRef.current += 1;
        detailReqSeqRef.current += 1;
        persistActiveAccount(nextId);
        setActiveFolder('INBOX');
        setMailboxes([]);
        setMessages([]);
        setTotalMessages(0);
        setHasMore(false);
        setSelectedUids([]);
        setActiveUid(null);
        setActiveDetail(null);
        setAiSummary(null);
        setAiReplies(null);
        setTagFilter('all');
        setFolderTags({ counts: {}, totalTagged: 0, items: [] });
        setQuickTagPickerUid(null);
        setSettingsAddMode(false);
        setUnlockedImagesKeys(new Set());
        setUnlockedAttachmentsKeys(new Set());
    }, [currentAccountId, persistActiveAccount]);

    const loadConfig = useCallback(async () => {
        setLoadingConfig(true);
        try {
            const { data } = await api.get('/email/config');
            setConfig(data);
            const accs = extractEmailAccounts(data);
            if (accs.length > 0) {
                setActiveAccountId((prev) => {
                    if (prev && accs.some((a) => String(a.id) === String(prev))) return prev;
                    const primary = accs.find((a) => a.is_primary) || accs[0];
                    const resolved = primary?.id || '';
                    try { if (resolved) sessionStorage.setItem(ACTIVE_ACCOUNT_SESSION_KEY, String(resolved)); } catch { /* noop */ }
                    return resolved;
                });
            } else {
                persistActiveAccount('');
                setViewMode(canEditEmail ? 'settings' : 'mailbox');
            }
        } catch (err) {
            addToast(err?.response?.data?.message || 'Error al cargar configuración de correo.', 'error');
        } finally {
            setLoadingConfig(false);
        }
    }, [addToast, canEditEmail, persistActiveAccount]);

    const syncBadgeFromMailboxes = useCallback((list = []) => {
        if (accounts.length > 1) return; // Con 2 cuentas el badge global suma ambas desde EmailPushWatcher
        const inboxBox = list.find((mb) => mb?.specialUse === '\\Inbox' || /^inbox$/i.test(String(mb?.path || '')));
        if (inboxBox && typeof inboxBox.unseen === 'number') {
            updateUnreadDesktopBadge(inboxBox.unseen);
        }
    }, [accounts.length]);

    const loadMailboxes = useCallback(async (accIdOverride = currentAccountId) => {
        if (!isConfigured) return;
        try {
            const { data } = await api.get('/email/mailboxes', {
                params: accIdOverride ? { accountId: accIdOverride } : undefined
            });
            const list = Array.isArray(data?.mailboxes) ? data.mailboxes : [];
            setMailboxes(list);
            syncBadgeFromMailboxes(list);
        } catch {
            // noop
        }
    }, [isConfigured, currentAccountId, syncBadgeFromMailboxes]);

    const adjustMailboxUnseen = useCallback((folderPath, delta) => {
        if (!folderPath || !delta) return;
        const targetLower = String(folderPath).toLowerCase();
        setMailboxes((prev) => {
            const next = prev.map((mb) => (
                String(mb?.path || '').toLowerCase() === targetLower
                    ? { ...mb, unseen: Math.max(0, Number(mb.unseen || 0) + delta) }
                    : mb
            ));
            syncBadgeFromMailboxes(next);
            return next;
        });
    }, [syncBadgeFromMailboxes]);

    const loadMessages = useCallback(async ({
        folder = activeFolder,
        offset = 0,
        append = false,
        search = searchQuery,
        unread = unreadOnly,
        flagged = flaggedOnly,
        accountId = currentAccountId
    } = {}) => {
        if (!isConfigured) return;
        const reqId = ++listReqSeqRef.current;
        setLoadingMessages(true);
        try {
            const limit = Number(activeAccount?.preferences?.inboxLimit || 30);
            const { data } = await api.get('/email/messages', {
                params: {
                    accountId: accountId || undefined,
                    folder,
                    offset,
                    limit,
                    search: search || undefined,
                    unreadOnly: unread ? 'true' : undefined,
                    flaggedOnly: flagged ? 'true' : undefined
                }
            });
            if (reqId !== listReqSeqRef.current) return;
            const list = Array.isArray(data?.messages) ? data.messages : [];
            setMessages((prev) => {
                if (!append) return list;
                const seen = new Set(prev.map((m) => m.uid));
                return [...prev, ...list.filter((m) => !seen.has(m.uid))];
            });
            setTotalMessages(Number(data?.total || 0));
            setHasMore(Boolean(data?.hasMore));
            if (!append) setSelectedUids([]);
        } catch (err) {
            if (reqId === listReqSeqRef.current) {
                addToast(err?.response?.data?.message || 'Error al consultar bandeja.', 'error');
            }
        } finally {
            if (reqId === listReqSeqRef.current) {
                setLoadingMessages(false);
            }
        }
    }, [isConfigured, activeFolder, searchQuery, unreadOnly, flaggedOnly, currentAccountId, activeAccount?.preferences?.inboxLimit, addToast]);

    const loadHistory = useCallback(async (scopeOverride) => {
        const scope = scopeOverride || historyScope;
        setLoadingHistory(true);
        try {
            const params = { limit: 80 };
            if (scope === 'all' && isAdmin) {
                params.scope = 'all';
            } else if (scope === 'account' && currentAccountId) {
                params.accountId = currentAccountId;
            }
            const { data } = await api.get('/email/history', { params });
            setHistoryItems(Array.isArray(data?.history) ? data.history : []);
        } catch (err) {
            addToast(err?.response?.data?.message || 'Error al consultar historial.', 'error');
        } finally {
            setLoadingHistory(false);
        }
    }, [addToast, historyScope, isAdmin, currentAccountId]);

    const loadFolderTags = useCallback(async (folder = activeFolder, accId = currentAccountId) => {
        if (!isConfigured || !accId) return;
        try {
            const { data } = await api.get('/email/tags', {
                params: { accountId: accId, folder }
            });
            setFolderTags({
                counts: data?.counts || {},
                totalTagged: Number(data?.totalTagged || 0),
                items: Array.isArray(data?.items) ? data.items : []
            });
        } catch {
            // Best-effort
        }
    }, [isConfigured, activeFolder, currentAccountId]);

    useEffect(() => {
        loadConfig();
    }, [loadConfig]);

    useEffect(() => {
        if (isConfigured && currentAccountId) {
            loadMailboxes(currentAccountId);
        } else if (isConfigured) {
            loadMailboxes('');
        }
    }, [isConfigured, currentAccountId, loadMailboxes]);

    useEffect(() => {
        if (isConfigured) {
            loadMessages({ folder: activeFolder, offset: 0, append: false, accountId: currentAccountId });
        }
    }, [isConfigured, currentAccountId, activeFolder, searchQuery, unreadOnly, flaggedOnly, loadMessages]);

    useEffect(() => {
        if (isConfigured && currentAccountId) {
            loadFolderTags(activeFolder, currentAccountId);
        }
    }, [isConfigured, currentAccountId, activeFolder, loadFolderTags]);

    useEffect(() => {
        if (viewMode === 'history' && isConfigured) loadHistory(historyScope);
    }, [viewMode, isConfigured, historyScope, currentAccountId, loadHistory]);

    useEffect(() => {
        const mins = Number(activeAccount?.preferences?.autoRefreshMinutes || 0);
        if (viewMode !== 'mailbox' || !isConfigured || mins <= 0) return undefined;
        const timer = setInterval(() => {
            loadMailboxes(currentAccountId);
            loadMessages({ folder: activeFolder, offset: 0, append: false, accountId: currentAccountId });
        }, mins * 60 * 1000);
        return () => clearInterval(timer);
    }, [viewMode, isConfigured, activeAccount?.preferences?.autoRefreshMinutes, currentAccountId, activeFolder, loadMailboxes, loadMessages]);

    useEffect(() => {
        const onNewMessages = (evt) => {
            if (!isConfigured) return;
            const targetAccId = evt?.detail?.accountId;
            if (!targetAccId || String(targetAccId) === String(currentAccountId)) {
                loadMailboxes(currentAccountId);
                if (viewMode === 'mailbox' && !searchQuery) {
                    loadMessages({ folder: activeFolder, offset: 0, append: false, accountId: currentAccountId });
                }
            }
        };
        const onSelectAccountEvent = (evt) => {
            const targetAccId = evt?.detail?.accountId;
            if (targetAccId && accounts.some((a) => String(a.id) === String(targetAccId))) {
                handleSwitchAccount(targetAccId);
                setViewMode('mailbox');
            }
        };
        window.addEventListener('sipe-email-new-messages', onNewMessages);
        window.addEventListener('sipe-email-select-account', onSelectAccountEvent);
        return () => {
            window.removeEventListener('sipe-email-new-messages', onNewMessages);
            window.removeEventListener('sipe-email-select-account', onSelectAccountEvent);
        };
    }, [isConfigured, viewMode, activeFolder, searchQuery, currentAccountId, accounts, loadMailboxes, loadMessages, handleSwitchAccount]);

    useEffect(() => {
        const syncPerm = () => setPushPerm(getNotificationPermission());
        window.addEventListener('sipe:push-permission-changed', syncPerm);
        window.addEventListener('focus', syncPerm);
        return () => {
            window.removeEventListener('sipe:push-permission-changed', syncPerm);
            window.removeEventListener('focus', syncPerm);
        };
    }, []);

    const handleDesktopNotificationsButton = async () => {
        const current = getNotificationPermission();
        setPushPerm(current);
        if (current === 'unsupported') {
            addToast('Este navegador no soporta notificaciones de escritorio.', 'warning');
            return;
        }
        if (current === 'denied') {
            addToast('Las notificaciones están bloqueadas en el navegador. Haz clic en el icono de candado/permisos en la barra de direcciones y habilita "Notificaciones".', 'warning');
            return;
        }
        if (current === 'granted') {
            const res = await showSystemPushNotification({
                title: 'Notificaciones de escritorio activas',
                body: 'Recibirás avisos cuando lleguen nuevos correos o falle un envío SMTP.',
                tag: `sipe-email-test-${Date.now()}`,
                playSound: activeAccount?.preferences?.pushSoundEnabled !== false,
                soundKind: 'incoming',
                data: { view: 'email', tab: 'inbox', url: '/dashboard/correo' }
            });
            triggerManualEmailPushCheck();
            if (res?.shown) {
                addToast('Aviso de prueba enviado al escritorio. Si no aparece, revisa "No molestar" en Windows.', 'success');
            } else {
                addToast('No se pudo mostrar la notificación de escritorio en este navegador.', 'warning');
            }
            return;
        }
        const res = await requestPushNotificationPermission();
        setPushPerm(res.permission);
        if (res.permission === 'granted') {
            setHidePushBanner(true);
            addToast('Notificaciones de escritorio activadas.', 'success');
            await showSystemPushNotification({
                title: 'Notificaciones activadas en SIPE Admin',
                body: 'Te avisaremos en tu escritorio cuando lleguen nuevos correos o alertas del sistema.',
                tag: 'sipe-email-enabled',
                playSound: true,
                soundKind: 'incoming',
                data: { view: 'email', tab: 'inbox', url: '/dashboard/correo' }
            });
            triggerManualEmailPushCheck();
        } else if (res.permission === 'denied') {
            addToast('Permiso denegado. Puedes activarlo desde el candado de la barra de direcciones.', 'warning');
        }
    };

    const handleOpenMessage = async (msg) => {
        const reqId = ++detailReqSeqRef.current;
        const folderAtClick = activeFolder;
        const accountAtClick = currentAccountId;
        setActiveUid(msg.uid);
        setActiveDetail(null);
        setAiSummary(null);
        setAiReplies(null);
        setLoadingDetail(true);
        try {
            const { data } = await api.get(`/email/messages/${encodeURIComponent(msg.uid)}`, {
                params: { folder: folderAtClick, accountId: accountAtClick || undefined }
            });
            if (reqId !== detailReqSeqRef.current) return;
            setActiveDetail(data);
            setDetailTagNote(data?.workflowTag?.note || '');
            const wasUnread = !msg.isSeen;
            setMessages((prev) => prev.map((m) => (m.uid === msg.uid ? { ...m, isSeen: true, workflowTag: data?.workflowTag ?? m.workflowTag ?? null } : m)));
            if (wasUnread) adjustMailboxUnseen(folderAtClick, -1);
        } catch (err) {
            if (reqId === detailReqSeqRef.current) {
                addToast(err?.response?.data?.message || 'No se pudo abrir el correo.', 'error');
            }
        } finally {
            if (reqId === detailReqSeqRef.current) {
                setLoadingDetail(false);
            }
        }
    };

    const handleToggleFlag = async (msg, flag, nextAdd) => {
        if (!canEditEmail) return;
        try {
            await api.put(`/email/messages/${encodeURIComponent(msg.uid)}/flags`, {
                accountId: currentAccountId || undefined,
                folder: activeFolder,
                flag,
                add: nextAdd
            });
            const prevSeen = Boolean(msg.isSeen);
            setMessages((prev) => prev.map((m) => {
                if (m.uid !== msg.uid) return m;
                return flag === '\\Seen' ? { ...m, isSeen: nextAdd } : { ...m, isFlagged: nextAdd };
            }));
            if (flag === '\\Seen' && prevSeen !== nextAdd) {
                adjustMailboxUnseen(activeFolder, nextAdd ? -1 : 1);
            }
        } catch (err) {
            addToast(err?.response?.data?.message || 'No se pudo actualizar el estado.', 'error');
        }
    };

    const handleSetWorkflowTag = useCallback(async (msgObj, nextTagKey, nextNote = undefined, { silent = false } = {}) => {
        if (!canEditEmail || !msgObj?.uid) return;
        const uidStr = String(msgObj.uid);
        const currentTag = msgObj.workflowTag?.tag_key || null;
        const resolvedTagKey = nextTagKey === null || nextTagKey === '' || nextTagKey === 'none'
            ? ''
            : String(nextTagKey);
        const effectiveNote = nextNote !== undefined
            ? String(nextNote || '')
            : (resolvedTagKey === currentTag ? (msgObj.workflowTag?.note || '') : (msgObj.workflowTag?.note || ''));
        const summary = formatMessageListSummary(msgObj, { isOutgoing: isOutgoingMailbox(activeFolder, mailboxes, activeAccount?.preferences?.sentFolder), ownEmail: activeAccount?.email });
        const fromPreview = summary?.primaryLabel
            || (Array.isArray(msgObj.from) && msgObj.from[0] ? (msgObj.from[0].name || msgObj.from[0].address || '') : '');

        setSavingTag(true);
        try {
            const { data } = await api.put(`/email/messages/${encodeURIComponent(uidStr)}/tag`, {
                accountId: currentAccountId || undefined,
                folder: activeFolder,
                tag_key: resolvedTagKey || null,
                note: effectiveNote,
                message_id: msgObj.messageId || null,
                subject_preview: msgObj.subject || '',
                from_preview: fromPreview
            });
            const nextTagObj = data?.workflowTag || null;
            setMessages((prev) => prev.map((m) => (String(m.uid) === uidStr ? { ...m, workflowTag: nextTagObj } : m)));
            setActiveDetail((prev) => (prev && String(prev.uid) === uidStr ? { ...prev, workflowTag: nextTagObj } : prev));
            if (activeUid && String(activeUid) === uidStr) {
                setDetailTagNote(nextTagObj?.note || '');
            }
            setQuickTagPickerUid(null);
            loadFolderTags(activeFolder, currentAccountId);
            if (!silent) {
                const meta = getEmailWorkflowTag(nextTagObj?.tag_key);
                addToast(
                    meta ? `Correo marcado como ${meta.emoji} ${meta.label}` : 'Identificador quitado del correo.',
                    'success'
                );
            }
        } catch (err) {
            if (!silent) {
                addToast(err?.response?.data?.message || 'No se pudo actualizar el identificador.', 'error');
            }
        } finally {
            setSavingTag(false);
        }
    }, [canEditEmail, activeFolder, mailboxes, activeAccount?.preferences?.sentFolder, activeAccount?.email, currentAccountId, activeUid, loadFolderTags, addToast]);

    const handleBulkTag = async (tagKey) => {
        if (!canEditEmail || selectedUids.length === 0) return;
        const previews = {};
        const outgoingNow = isOutgoingMailbox(activeFolder, mailboxes, activeAccount?.preferences?.sentFolder);
        for (const uid of selectedUids) {
            const m = messages.find((x) => String(x.uid) === String(uid));
            if (m) {
                const sum = formatMessageListSummary(m, { isOutgoing: outgoingNow, ownEmail: activeAccount?.email });
                previews[String(uid)] = {
                    subject: m.subject || '',
                    from: sum?.primaryLabel || '',
                    messageId: m.messageId || null
                };
            }
        }
        try {
            const isClear = !tagKey || tagKey === 'none';
            await api.post('/email/messages/bulk-tag', {
                accountId: currentAccountId || undefined,
                folder: activeFolder,
                uids: selectedUids,
                tag_key: isClear ? null : tagKey,
                previews
            });
            const selSet = new Set(selectedUids.map((u) => String(u)));
            const nextTagObj = isClear ? null : { tag_key: tagKey, note: '', updated_at: new Date().toISOString() };
            setMessages((prev) => prev.map((m) => (selSet.has(String(m.uid)) ? { ...m, workflowTag: nextTagObj } : m)));
            if (activeDetail && selSet.has(String(activeDetail.uid))) {
                setActiveDetail((prev) => (prev ? { ...prev, workflowTag: nextTagObj } : prev));
            }
            loadFolderTags(activeFolder, currentAccountId);
            const meta = getEmailWorkflowTag(tagKey);
            addToast(
                meta ? `${selectedUids.length} correo(s) marcados como ${meta.emoji} ${meta.label}` : `Identificador quitado de ${selectedUids.length} correo(s).`,
                'success'
            );
        } catch (err) {
            addToast(err?.response?.data?.message || 'No se pudieron actualizar los identificadores.', 'error');
        }
    };

    const handleDeleteMessage = async (uid) => {
        if (!canDeleteEmail) return;
        if (!await confirm('¿Mover este correo a la papelera?', { variant: 'danger' })) return;
        const target = messages.find((m) => m.uid === uid);
        try {
            await api.delete(`/email/messages/${encodeURIComponent(uid)}`, {
                params: { folder: activeFolder, accountId: currentAccountId || undefined }
            });
            setMessages((prev) => prev.filter((m) => m.uid !== uid));
            setSelectedUids((prev) => prev.filter((id) => id !== uid));
            if (target && !target.isSeen) adjustMailboxUnseen(activeFolder, -1);
            if (activeUid === uid) {
                detailReqSeqRef.current += 1;
                setActiveUid(null);
                setActiveDetail(null);
            }
            loadFolderTags(activeFolder, currentAccountId);
            addToast('Correo eliminado.', 'success');
        } catch (err) {
            addToast(err?.response?.data?.message || 'Error al eliminar correo.', 'error');
        }
    };

    const handleBulk = async (action) => {
        if (selectedUids.length === 0) return;
        if (action === 'delete' && !canDeleteEmail) return;
        if (action !== 'delete' && !canEditEmail) return;
        if (action === 'delete' && !await confirm(`¿Eliminar los ${selectedUids.length} correos seleccionados?`, { variant: 'danger' })) return;
        try {
            await api.post('/email/messages/bulk', {
                accountId: currentAccountId || undefined,
                folder: activeFolder,
                uids: selectedUids,
                action
            });
            addToast('Acción masiva aplicada.', 'success');
            loadMailboxes(currentAccountId);
            loadMessages({ folder: activeFolder, offset: 0, append: false, accountId: currentAccountId });
            if (action === 'delete') loadFolderTags(activeFolder, currentAccountId);
            if (action === 'delete' && selectedUids.includes(activeUid)) {
                detailReqSeqRef.current += 1;
                setActiveUid(null);
                setActiveDetail(null);
            }
        } catch (err) {
            addToast(err?.response?.data?.message || 'Error en acción masiva.', 'error');
        }
    };

    const isOutgoing = isOutgoingMailbox(activeFolder, mailboxes, activeAccount?.preferences?.sentFolder);

    const activeMsgSecurityKey = activeDetail
        ? `${currentAccountId}::${activeFolder}::${activeDetail.uid}`
        : '';

    const senderTrust = useMemo(() => {
        if (!activeDetail) {
            return { trusted: true, reason: 'none', reasonLabel: '', senderEmail: '', senderDomain: '', isPublicDomain: false };
        }
        return evaluateSenderTrust({
            senderEmail: activeDetail.from?.[0]?.address || '',
            accountEmail: activeAccount?.email || '',
            preferences: activeAccount?.preferences || {},
            contacts: activeAccount?.contacts || [],
            isOutgoing
        });
    }, [activeDetail, activeAccount?.email, activeAccount?.preferences, activeAccount?.contacts, isOutgoing]);

    const blockImagesPolicy = activeAccount?.preferences?.blockUntrustedImages !== false;
    const blockAttachmentsPolicy = activeAccount?.preferences?.blockUntrustedAttachments !== false;
    const imagesBlocked = Boolean(
        activeDetail && !senderTrust.trusted && blockImagesPolicy && !unlockedImagesKeys.has(activeMsgSecurityKey)
    );
    const attachmentsBlocked = Boolean(
        activeDetail && !senderTrust.trusted && blockAttachmentsPolicy && !unlockedAttachmentsKeys.has(activeMsgSecurityKey)
    );

    const applyUpdatedAccountPreferences = useCallback((targetAccountId, nextPrefs) => {
        if (!nextPrefs) return;
        setConfig((prev) => {
            if (!prev) return prev;
            const updatedAccounts = Array.isArray(prev.accounts)
                ? prev.accounts.map((acc) => (
                    String(acc.id) === String(targetAccountId)
                        ? { ...acc, preferences: nextPrefs }
                        : acc
                ))
                : prev.accounts;
            return {
                ...prev,
                ...(String(prev.id) === String(targetAccountId) ? { preferences: nextPrefs } : {}),
                ...(updatedAccounts ? { accounts: updatedAccounts } : {})
            };
        });
    }, []);

    const refreshActiveDetailContent = useCallback(async ({ allowUntrusted = false } = {}) => {
        if (!activeDetail?.uid) return;
        try {
            const { data } = await api.get(`/email/messages/${encodeURIComponent(activeDetail.uid)}`, {
                params: {
                    folder: activeFolder,
                    accountId: activeDetail.accountId || currentAccountId || undefined,
                    markSeen: 'false',
                    ...(allowUntrusted ? { allowUntrusted: 'true' } : {})
                }
            });
            if (data) {
                setActiveDetail((prev) => (prev && String(prev.uid) === String(data.uid) ? data : prev));
            }
        } catch {
            // Best-effort para hidratar imágenes CID tras desbloqueo
        }
    }, [activeDetail?.uid, activeDetail?.accountId, activeFolder, currentAccountId]);

    const handleAllowImagesOnce = async () => {
        if (!activeDetail || !activeMsgSecurityKey) return;
        setUnlockedImagesKeys((prev) => {
            const next = new Set(prev);
            next.add(activeMsgSecurityKey);
            return next;
        });
        const hasStrippedInline = (activeDetail.attachments || []).some(
            (a) => a?.contentId && (!a.contentBase64 || a.blockedByPolicy)
        );
        if (hasStrippedInline) {
            await refreshActiveDetailContent({ allowUntrusted: true });
        }
    };

    const handleAllowAttachmentsOnce = async () => {
        if (!activeDetail || !activeMsgSecurityKey) return;
        const senderLabel = senderTrust.senderEmail || 'remitente externo';
        const ok = await confirm(
            `Los archivos adjuntos de este correo provienen de un remitente no configurado como seguro (${senderLabel}). ¿Confirmas que confías en su contenido y deseas habilitar la vista previa y descarga solo para este mensaje?`,
            { variant: 'danger' }
        );
        if (!ok) return;
        setUnlockedAttachmentsKeys((prev) => {
            const next = new Set(prev);
            next.add(activeMsgSecurityKey);
            return next;
        });
        addToast('Descarga y vista previa de archivos habilitada solo para este correo.', 'warning');
    };

    const handleTrustSender = async (mode = 'sender') => {
        if (!canEditEmail || !activeDetail || savingTrust) return;
        const isDomain = mode === 'domain';
        if (isDomain && (!senderTrust.senderDomain || senderTrust.isPublicDomain)) return;
        if (!isDomain && !senderTrust.senderEmail) return;

        setSavingTrust(true);
        try {
            const payload = isDomain
                ? { accountId: currentAccountId || undefined, action: 'add_domain', domain: senderTrust.senderDomain }
                : { accountId: currentAccountId || undefined, action: 'add_sender', email: senderTrust.senderEmail };
            const { data } = await api.put('/email/trusted-senders', payload);
            if (data?.preferences) {
                applyUpdatedAccountPreferences(data.accountId || currentAccountId, data.preferences);
            }
            const hadBlocked = (activeDetail.attachments || []).some((a) => a?.blockedByPolicy || (a?.contentId && !a?.contentBase64));
            if (hadBlocked) {
                await refreshActiveDetailContent({ allowUntrusted: false });
            }
            addToast(
                isDomain
                    ? `Dominio @${senderTrust.senderDomain} agregado a tus dominios seguros.`
                    : `Remitente ${senderTrust.senderEmail} agregado a tus remitentes seguros.`,
                'success'
            );
        } catch (err) {
            addToast(err?.response?.data?.message || 'No se pudo agregar a remitentes seguros.', 'error');
        } finally {
            setSavingTrust(false);
        }
    };

    const confirmUntrustedAttachmentAction = async (actionLabel, fileLabel = '') => {
        if (!attachmentsBlocked) return true;
        const senderLabel = senderTrust.senderEmail || 'remitente externo';
        const targetText = fileLabel ? `"${fileLabel}"` : 'estos archivos adjuntos';
        return confirm(
            `El remitente (${senderLabel}) no está configurado como seguro. ¿Confirmas que confías en ${targetText} y deseas ${actionLabel}?`,
            { variant: 'danger' }
        );
    };

    const buildSafeQuotedHtml = (detail) => {
        const raw = detail?.html || plainTextToHtml(detail?.text || '');
        const shouldBlock = Boolean(activeDetail && detail?.uid === activeDetail.uid && imagesBlocked);
        const prepared = shouldBlock ? raw : resolveInlineCidImages(raw, detail?.attachments || []);
        return sanitizeEmailHtmlWithDomPurify(prepared, {
            blockExternalImages: shouldBlock,
            blockInlineImages: shouldBlock
        });
    };

    const handleReply = (replyAll = false, prefillText = '') => {
        if (!activeDetail || !canCreateEmail) return;
        const recipients = resolveReplyRecipients(activeDetail, { ownEmail: activeAccount?.email, replyAll });
        const subj = activeDetail.subject || '';
        const reSubj = /^re:\s*/i.test(subj) ? subj : `Re: ${subj}`;
        const origHtml = buildSafeQuotedHtml(activeDetail);
        const sigHtml = activeAccount?.signature_html || (activeAccount?.signature ? plainTextToHtml(`--\n${activeAccount.signature}`) : '');
        const prefillHtml = prefillText ? plainTextToHtml(prefillText) : '<p><br></p>';
        const quoted = `<br><blockquote style="border-left:2px solid #94a3b8;padding-left:10px;margin:10px 0;color:#64748b;">${origHtml}</blockquote>`;
        setComposeInitial({
            accountId: activeDetail.accountId || currentAccountId || undefined,
            modalTitle: replyAll ? 'Responder a todos' : 'Responder correo',
            to: recipients.to,
            cc: recipients.cc,
            subject: reSubj,
            bodyHtml: `${prefillHtml}${sigHtml ? `<div>${sigHtml}</div>` : ''}${quoted}`
        });
        setComposeOpen(true);
    };

    const handleForward = async () => {
        if (!activeDetail || !canCreateEmail) return;
        const detail = activeDetail;
        const subj = detail.subject || '';
        const fwdSubj = /^fwd?:\s*/i.test(subj) ? subj : `Fwd: ${subj}`;
        const origHtml = buildSafeQuotedHtml(detail);
        const sigHtml = activeAccount?.signature_html || (activeAccount?.signature ? plainTextToHtml(`--\n${activeAccount.signature}`) : '');
        const header = `<p style="color:#64748b;font-size:12px;">---------- Mensaje reenviado ----------<br>Asunto: ${escapeHtml(subj)}</p>`;

        const maxFiles = Math.min(Number(config?.globalSettings?.maxAttachmentsCount || MAX_EMAIL_ATTACHMENTS), MAX_EMAIL_ATTACHMENTS);
        const maxTotalBytes = Math.min(Number(config?.globalSettings?.maxAttachmentMb || 10) * 1024 * 1024, MAX_EMAIL_TOTAL_BYTES);
        const sourceAtts = (Array.isArray(detail.attachments) ? detail.attachments : []).filter((att) => !att.contentId);
        const forwardedAttachments = [];
        let skippedCount = 0;

        if (sourceAtts.length > 0 && attachmentsBlocked) {
            const allowFwdAtts = await confirmUntrustedAttachmentAction(
                `descargar e incluir ${sourceAtts.length} adjunto(s) al reenviar`,
                `${sourceAtts.length} archivo(s)`
            );
            if (!allowFwdAtts) return;
        }

        if (sourceAtts.length > 0) {
            setPreparingForward(true);
            try {
                let totalBytes = 0;
                for (let i = 0; i < sourceAtts.length; i += 1) {
                    const att = sourceAtts[i];
                    if (forwardedAttachments.length >= maxFiles) {
                        skippedCount += 1;
                        continue;
                    }
                    try {
                        const fetched = await fetchEmailAttachmentBytes({
                            folder: activeFolder,
                            uid: detail.uid,
                            accountId: detail.accountId || currentAccountId || null,
                            attachment: att,
                            attachmentIndex: Number.isInteger(Number(att.index)) ? Number(att.index) : i
                        });
                        if (totalBytes + fetched.bytes.byteLength > maxTotalBytes) {
                            skippedCount += 1;
                            continue;
                        }
                        totalBytes += fetched.bytes.byteLength;
                        forwardedAttachments.push({
                            filename: fetched.filename || att.filename,
                            contentType: fetched.contentType || att.contentType || 'application/octet-stream',
                            size: fetched.bytes.byteLength,
                            contentBase64: uint8ArrayToBase64(fetched.bytes)
                        });
                    } catch {
                        skippedCount += 1;
                    }
                }
                if (skippedCount > 0) {
                    addToast(`Se omitieron ${skippedCount} adjunto(s) por límite de tamaño o cantidad al reenviar.`, 'warning');
                }
            } finally {
                setPreparingForward(false);
            }
        }

        setComposeInitial({
            accountId: detail.accountId || currentAccountId || undefined,
            modalTitle: 'Reenviar correo',
            to: '',
            cc: '',
            subject: fwdSubj,
            bodyHtml: `<p><br></p>${sigHtml ? `<div>${sigHtml}</div>` : ''}${header}${origHtml}`,
            attachments: forwardedAttachments
        });
        setComposeOpen(true);
    };

    const handleAiRead = async (mode) => {
        if (!activeDetail) return;
        setAiReadingLoading(true);
        try {
            const { data } = await api.post('/email/ai/assist', {
                mode,
                subject: activeDetail.subject,
                from: activeDetail.from?.[0]?.address || '',
                to: (activeDetail.to || []).map((t) => t.address).join(', '),
                body: activeDetail.html || activeDetail.text || ''
            });
            if (mode === 'summarize') setAiSummary(data);
            else setAiReplies(data?.suggestions || []);
        } catch (err) {
            addToast(err?.response?.data?.message || 'Error al consultar Copiloto IA.', 'error');
        } finally {
            setAiReadingLoading(false);
        }
    };

    const handlePreviewAttachment = async (att, idx) => {
        if (attachmentsBlocked) {
            const ok = await confirmUntrustedAttachmentAction('abrir su vista previa', att?.filename || 'este archivo');
            if (!ok) return;
        }
        setPreviewAttachment({ att, idx });
    };

    const handleDownloadAttachment = async (att, idx) => {
        if (attachmentsBlocked) {
            const ok = await confirmUntrustedAttachmentAction('descargarlo en tu equipo', att?.filename || 'este archivo');
            if (!ok) return;
        }
        try {
            const data = await fetchEmailAttachmentBytes({
                folder: activeFolder,
                uid: activeDetail.uid,
                accountId: activeDetail.accountId || currentAccountId || null,
                attachment: att,
                attachmentIndex: idx
            });
            triggerBrowserDownload(data.bytes, data.filename, data.contentType);
        } catch (err) {
            addToast(err?.response?.data?.message || 'No se pudo descargar el adjunto.', 'error');
        }
    };

    const canAccessControlPagos = useMemo(() => {
        const role = String(user?.role || '').toLowerCase();
        if (role === 'admin' || role === 'administrador' || role === 'superadmin') return true;
        const perms = Array.isArray(user?.permissions) ? user.permissions : [];
        return perms.includes('/dashboard/operaciones/recordatorios')
            || perms.includes('manage_recordatorios')
            || perms.includes('view_recordatorios');
    }, [user]);

    const dteCompatibleAttachments = useMemo(() => {
        const list = Array.isArray(activeDetail?.attachments) ? activeDetail.attachments : [];
        return list
            .map((att, idx) => ({ att, idx }))
            .filter(({ att }) => !att?.contentId && (isJsonDteFile(att) || isPdfReceiptFile(att) || isImageReceiptFile(att)));
    }, [activeDetail]);

    const handleSendEmailDteToControlPagos = async () => {
        if (!activeDetail || dteCompatibleAttachments.length === 0 || sendingToControlPagos) return;
        if (attachmentsBlocked) {
            const ok = await confirmUntrustedAttachmentAction(
                'descargar los adjuntos DTE/PDF y enviarlos a Control de Pagos',
                `${dteCompatibleAttachments.length} archivo(s) DTE/PDF`
            );
            if (!ok) return;
        }
        setSendingToControlPagos(true);
        try {
            const downloaded = [];
            for (const { att, idx } of dteCompatibleAttachments.slice(0, 12)) {
                const data = await fetchEmailAttachmentBytes({
                    folder: activeFolder,
                    uid: activeDetail.uid,
                    accountId: activeDetail.accountId || currentAccountId || null,
                    attachment: att,
                    attachmentIndex: Number.isInteger(Number(att.index)) ? Number(att.index) : idx
                });
                const mime = data.contentType || att.contentType || 'application/octet-stream';
                if (isJsonDteFile({ filename: data.filename, contentType: mime })) {
                    downloaded.push({
                        filename: data.filename,
                        contentType: 'application/json',
                        bytes: data.bytes,
                        textContent: new TextDecoder('utf-8').decode(data.bytes),
                        size: data.bytes.length
                    });
                } else {
                    downloaded.push({
                        filename: data.filename,
                        nombre_original: data.filename,
                        contentType: mime,
                        mime_type: mime,
                        bytes: data.bytes,
                        data_url: uint8BytesToDataUrl(data.bytes, mime),
                        compressed_size: data.bytes.length,
                        size: data.bytes.length
                    });
                }
            }
            const pairs = pairDteFiles(downloaded);
            if (pairs.length === 0) {
                addToast('No se encontraron adjuntos DTE/PDF válidos para enviar.', 'warning');
                return;
            }
            enqueueDteHandoff({
                source: 'correo_corporativo',
                subject: activeDetail.subject || '',
                pairs
            });
            // Marcar automáticamente el correo como "En Programación" para trazabilidad en la bandeja
            if (canEditEmail && activeDetail?.uid) {
                const curKey = activeDetail.workflowTag?.tag_key || '';
                if (!curKey || curKey === 'pendiente_pago' || curKey === 'alerta') {
                    handleSetWorkflowTag(
                        activeDetail,
                        'en_programacion',
                        activeDetail.workflowTag?.note || 'Enviado a Control de Pagos',
                        { silent: true }
                    );
                }
            }
            addToast(`Enviando ${pairs.length} documento(s) a Control de Pagos...`, 'success');
            navigate('/dashboard/operaciones/recordatorios');
        } catch (err) {
            addToast(err?.response?.data?.message || err?.message || 'No se pudieron preparar los adjuntos del correo.', 'error');
        } finally {
            setSendingToControlPagos(false);
        }
    };

    const renderedDetail = useMemo(() => {
        if (!activeDetail) {
            return { html: '', blockedExternalImages: 0, blockedInlineImages: 0, totalBlockedImages: 0 };
        }
        const raw = activeDetail.html || plainTextToHtml(activeDetail.text || '');
        const sourceHtml = imagesBlocked ? raw : resolveInlineCidImages(raw, activeDetail.attachments || []);
        const sanitized = sanitizeEmailHtmlForReading(sourceHtml, {
            blockExternalImages: imagesBlocked,
            blockInlineImages: imagesBlocked
        });
        const serverStrippedInlineCount = imagesBlocked
            ? (Array.isArray(activeDetail.attachments)
                ? activeDetail.attachments.filter((a) => a?.contentId && (a?.blockedByPolicy || !a?.contentBase64)).length
                : 0)
            : 0;
        const blockedInlineImages = Math.max(sanitized.blockedInlineImages, serverStrippedInlineCount);
        return {
            html: sanitized.html,
            blockedExternalImages: sanitized.blockedExternalImages,
            blockedInlineImages,
            totalBlockedImages: sanitized.blockedExternalImages + blockedInlineImages
        };
    }, [activeDetail, imagesBlocked]);
    const renderedDetailHtml = renderedDetail.html;

    const activeInboxUnseen = useMemo(() => {
        const inboxBox = mailboxes.find((mb) => mb?.specialUse === '\\Inbox' || /^inbox$/i.test(String(mb?.path || '')));
        return Number(inboxBox?.unseen || 0);
    }, [mailboxes]);

    const folderTagByUid = useMemo(() => {
        const map = new Map();
        for (const it of (folderTags.items || [])) {
            map.set(String(it.uid), it);
        }
        return map;
    }, [folderTags.items]);

    // Lista visible de correos aplicando el filtro de identificadores (incluye correos antiguos etiquetados fuera de la 1a página)
    const visibleMessages = useMemo(() => {
        const hydrated = messages.map((m) => {
            if (m.workflowTag) return m;
            const hit = folderTagByUid.get(String(m.uid));
            return hit ? { ...m, workflowTag: { tag_key: hit.tag_key, note: hit.note || '', updated_at: hit.updated_at } } : m;
        });

        if (tagFilter === 'all') return hydrated;

        const matchTag = (tk) => Boolean(tk && (tagFilter === 'any' || tk === tagFilter));
        const byUid = new Map(hydrated.map((m) => [String(m.uid), m]));
        const result = [];
        const added = new Set();

        for (const m of hydrated) {
            if (matchTag(m.workflowTag?.tag_key)) {
                result.push(m);
                added.add(String(m.uid));
            }
        }

        // Agregar también correos etiquetados que están más allá de la página actual de IMAP/Graph
        for (const it of (folderTags.items || [])) {
            const uidStr = String(it.uid);
            if (!matchTag(it.tag_key) || added.has(uidStr)) continue;
            if (byUid.has(uidStr)) {
                result.push(byUid.get(uidStr));
            } else {
                result.push({
                    uid: it.uid,
                    subject: it.subject_preview || '(Correo etiquetado)',
                    from: [{ name: it.from_preview || '', address: '' }],
                    to: [],
                    date: it.updated_at,
                    isSeen: true,
                    isFlagged: false,
                    hasAttachments: false,
                    fromTagIndex: true,
                    workflowTag: { tag_key: it.tag_key, note: it.note || '', updated_at: it.updated_at }
                });
            }
            added.add(uidStr);
        }

        return result;
    }, [messages, folderTagByUid, folderTags.items, tagFilter]);

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div className="page-header" style={{ marginBottom: '0.25rem' }}>
                <div>
                    <h1 style={{ fontSize: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.5rem', margin: 0 }}>
                        <Mail size={22} /> Mi Correo Corporativo
                    </h1>
                    <p style={{ margin: '0.15rem 0 0 0', fontSize: '0.8rem', opacity: 0.75 }}>
                        {isConfigured
                            ? `Conectado como ${activeAccount?.email || config?.email}${accounts.length > 1 ? ` · ${accounts.length} cuentas activas` : ''} · ${activeAccount?.auth_type === 'microsoft_oauth' ? 'Microsoft / Outlook OAuth2' : 'IMAP/SMTP'} con Copiloto IA`
                            : 'Configura hasta 2 buzones personales (SIPE, Outlook/365, Gmail, etc.)'}
                    </p>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', alignItems: 'center' }}>
                    {isConfigured && (
                        <>
                            {canCreateEmail && (
                                <button
                                    type="button"
                                    className="btn-primary"
                                    onClick={() => { setComposeInitial(null); setComposeOpen(true); }}
                                    style={{ height: '36px', padding: '0 1rem', fontSize: '0.82rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                                >
                                    <Plus size={15} /> Redactar
                                </button>
                            )}
                            <button
                                type="button"
                                className={viewMode === 'mailbox' ? 'btn-primary' : 'btn-secondary'}
                                onClick={() => { setSettingsAddMode(false); setViewMode('mailbox'); }}
                                style={{ height: '36px', padding: '0 0.8rem', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                            >
                                <Inbox size={14} /> Bandeja
                            </button>
                            <button
                                type="button"
                                className={viewMode === 'history' ? 'btn-primary' : 'btn-secondary'}
                                onClick={() => { setSettingsAddMode(false); setViewMode('history'); }}
                                style={{ height: '36px', padding: '0 0.8rem', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                            >
                                <History size={14} /> Enviados
                            </button>
                        </>
                    )}
                    {isConfigured && pushPerm !== 'unsupported' && (
                        <button
                            type="button"
                            className="btn-secondary"
                            onClick={handleDesktopNotificationsButton}
                            style={{
                                height: '36px',
                                padding: '0 0.75rem',
                                fontSize: '0.78rem',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.35rem',
                                ...(pushPerm === 'granted' ? { color: '#4ade80' } : pushPerm === 'denied' ? { color: '#f87171' } : {})
                            }}
                            title={pushPerm === 'granted' ? 'Notificaciones de escritorio activas (clic para probar)' : 'Permitir notificaciones en escritorio'}
                        >
                            {pushPerm === 'denied' ? <BellOff size={14} /> : <Bell size={14} />}
                            {pushPerm === 'granted' ? 'Escritorio ON' : pushPerm === 'denied' ? 'Escritorio bloqueado' : 'Activar escritorio'}
                        </button>
                    )}
                    {canEditEmail && (
                        <button
                            type="button"
                            className={viewMode === 'settings' ? 'btn-primary' : 'btn-secondary'}
                            onClick={() => { setSettingsAddMode(false); setSettingsInitialTab(null); setViewMode('settings'); }}
                            style={{ height: '36px', padding: '0 0.8rem', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                        >
                            <Settings size={14} /> Configuración
                        </button>
                    )}
                    {isAdmin && (
                        <button
                            type="button"
                            className="btn-secondary"
                            onClick={() => navigate('/dashboard/settings/email')}
                            style={{ height: '36px', padding: '0 0.8rem', fontSize: '0.78rem' }}
                            title="Ir al SMTP global usado para alertas automáticas"
                        >
                            SMTP Alertas
                        </button>
                    )}
                </div>
            </div>

            {/* Selector rápido de cuentas (hasta 2 correos) */}
            {!loadingConfig && isConfigured && viewMode !== 'settings' && (
                <div
                    className="card glass"
                    style={{
                        padding: '0.55rem 0.85rem',
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.5rem'
                    }}
                >
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.45rem' }}>
                        <span style={{ fontSize: '0.76rem', fontWeight: 600, opacity: 0.75 }}>
                            Buzón ({accounts.length}/{maxAccounts}):
                        </span>
                        {accounts.map((acc) => {
                            const isSelected = String(acc.id) === String(currentAccountId);
                            return (
                                <button
                                    key={acc.id || acc.email}
                                    type="button"
                                    className={isSelected ? 'btn-primary' : 'btn-secondary'}
                                    onClick={() => handleSwitchAccount(acc.id)}
                                    style={{
                                        height: '32px',
                                        padding: '0 0.75rem',
                                        fontSize: '0.78rem',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '0.35rem'
                                    }}
                                    title={`${acc.email}${acc.is_primary ? ' (Principal)' : ''}`}
                                >
                                    {acc.is_primary && <Star size={12} fill="currentColor" />}
                                    <span>{acc.account_label || acc.email}</span>
                                    {acc.account_label && (
                                        <span style={{ opacity: 0.75, fontSize: '0.7rem' }}>({acc.email})</span>
                                    )}
                                    {isSelected && activeInboxUnseen > 0 && (
                                        <span
                                            className="badge"
                                            style={{
                                                fontSize: '0.68rem',
                                                padding: '0.05rem 0.4rem',
                                                background: 'rgba(255,255,255,0.2)',
                                                color: 'inherit'
                                            }}
                                        >
                                            {activeInboxUnseen}
                                        </span>
                                    )}
                                </button>
                            );
                        })}
                    </div>

                    {canEditEmail && accounts.length < maxAccounts && (
                        <button
                            type="button"
                            className="btn-secondary"
                            onClick={() => {
                                setSettingsAddMode(true);
                                setViewMode('settings');
                            }}
                            style={{
                                height: '32px',
                                padding: '0 0.75rem',
                                fontSize: '0.76rem',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.3rem',
                                borderStyle: 'dashed'
                            }}
                        >
                            <Plus size={13} /> Agregar 2° correo
                        </button>
                    )}
                </div>
            )}

            {!loadingConfig && isConfigured && pushPerm === 'default' && !hidePushBanner && (
                <div
                    className="card glass"
                    style={{
                        padding: '0.6rem 0.9rem',
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.6rem',
                        border: '1px solid rgba(59, 130, 246, 0.35)',
                        fontSize: '0.8rem'
                    }}
                >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <Bell size={16} color="#60a5fa" />
                        <span>Activa las notificaciones de escritorio para enterarte al instante de correos nuevos y alertas aunque estés en otra pestaña.</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <button
                            type="button"
                            className="btn-primary"
                            onClick={handleDesktopNotificationsButton}
                            style={{ height: '32px', padding: '0 0.85rem', fontSize: '0.78rem' }}
                        >
                            Permitir notificaciones en escritorio
                        </button>
                        <button
                            type="button"
                            className="btn-secondary"
                            onClick={() => setHidePushBanner(true)}
                            style={{ height: '32px', width: '32px', padding: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                            aria-label="Ocultar aviso"
                        >
                            <X size={14} />
                        </button>
                    </div>
                </div>
            )}

            {loadingConfig && (
                <div className="card glass" style={{ padding: '2rem', textAlign: 'center' }}>
                    <Loader2 size={20} className="spin" /> Cargando módulo de correo...
                </div>
            )}

            {!loadingConfig && viewMode === 'settings' && canEditEmail && (
                <div className="card glass" style={{ padding: '1rem 1.25rem' }}>
                    <EmailSettingsPanel
                        config={config}
                        user={user}
                        selectedAccountId={currentAccountId}
                        initialAddAccount={settingsAddMode}
                        initialTab={settingsInitialTab}
                        onCancelAddAccount={() => setSettingsAddMode(false)}
                        onSelectAccount={(accId) => {
                            setSettingsAddMode(false);
                            handleSwitchAccount(accId);
                        }}
                        onSaved={(savedCfg, opts = {}) => {
                            setConfig(savedCfg);
                            setSettingsAddMode(false);
                            if (savedCfg?.activeAccountId) {
                                persistActiveAccount(savedCfg.activeAccountId);
                            }
                            if (savedCfg?.configured && !opts.stayInSettings) {
                                setViewMode('mailbox');
                            }
                        }}
                        onDeleted={(nextCfg) => {
                            setSettingsAddMode(false);
                            if (nextCfg) {
                                setConfig(nextCfg);
                                persistActiveAccount(nextCfg.activeAccountId || '');
                                if (!nextCfg.configured) setViewMode('settings');
                            } else {
                                loadConfig();
                            }
                        }}
                    />
                </div>
            )}

            {!loadingConfig && viewMode === 'history' && isConfigured && (
                <div className="card glass table-responsive" style={{ padding: '0.85rem', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', alignItems: 'center' }}>
                        <button
                            type="button"
                            className={historyScope === 'mine' ? 'btn-primary' : 'btn-secondary'}
                            onClick={() => setHistoryScope('mine')}
                            style={{ height: '32px', fontSize: '0.78rem', padding: '0 0.75rem' }}
                        >
                            {accounts.length > 1 ? 'Todas mis cuentas' : 'Mis envíos'}
                        </button>
                        {accounts.length > 1 && (
                            <button
                                type="button"
                                className={historyScope === 'account' ? 'btn-primary' : 'btn-secondary'}
                                onClick={() => setHistoryScope('account')}
                                style={{ height: '32px', fontSize: '0.78rem', padding: '0 0.75rem' }}
                            >
                                Solo {activeAccount?.account_label || activeAccount?.email}
                            </button>
                        )}
                        {isAdmin && (
                            <button
                                type="button"
                                className={historyScope === 'all' ? 'btn-primary' : 'btn-secondary'}
                                onClick={() => setHistoryScope('all')}
                                style={{ height: '32px', fontSize: '0.78rem', padding: '0 0.75rem' }}
                            >
                                Todos los usuarios
                            </button>
                        )}
                    </div>
                    <table style={{ width: '100%', minWidth: '880px', borderCollapse: 'collapse' }}>
                        <thead>
                            <tr>
                                <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textAlign: 'left', textTransform: 'uppercase' }}>Fecha</th>
                                <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textAlign: 'left', textTransform: 'uppercase' }}>Estado</th>
                                <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textAlign: 'left', textTransform: 'uppercase' }}>Desde</th>
                                <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textAlign: 'left', textTransform: 'uppercase' }}>Para</th>
                                <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textAlign: 'left', textTransform: 'uppercase' }}>Asunto</th>
                                <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textAlign: 'left', textTransform: 'uppercase' }}>Adjuntos</th>
                            </tr>
                        </thead>
                        <tbody>
                            {loadingHistory && (
                                <tr><td colSpan={6} style={{ padding: '1.5rem', textAlign: 'center' }}><Loader2 size={16} className="spin" /> Cargando historial...</td></tr>
                            )}
                            {!loadingHistory && historyItems.length === 0 && (
                                <tr><td colSpan={6} style={{ padding: '1.5rem', textAlign: 'center', fontSize: '0.82rem', opacity: 0.7 }}>Aún no has enviado correos desde SIPE Admin.</td></tr>
                            )}
                            {!loadingHistory && historyItems.map((h) => (
                                <tr key={h.id} style={{ borderTop: '1px solid var(--border-color, rgba(255,255,255,0.08))' }}>
                                    <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.78rem', whiteSpace: 'nowrap' }}>{formatShortDate(h.created_at)}</td>
                                    <td style={{ padding: '0.45rem 0.5rem' }}>
                                        <span className={`badge ${h.status === 'SENT' ? 'badge-active' : 'badge-inactive'}`} style={{ fontSize: '0.72rem', padding: '0.15rem 0.45rem', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                                            {h.status === 'SENT' ? <CheckCircle2 size={11} /> : <AlertCircle size={11} />}
                                            {h.status === 'SENT' ? 'Enviado' : 'Fallido'}
                                        </span>
                                    </td>
                                    <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.78rem', opacity: 0.85 }}>{h.from_email || '-'}</td>
                                    <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem' }}>{h.to_emails}</td>
                                    <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem' }}>
                                        {h.subject}
                                        {h.error_message && <div style={{ fontSize: '0.72rem', color: '#f87171' }}>{h.error_message}</div>}
                                    </td>
                                    <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.76rem' }}>{Array.isArray(h.attachments_meta) ? h.attachments_meta.length : 0}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            {!loadingConfig && viewMode === 'mailbox' && isConfigured && (
                <>
                    {needsMicrosoftOAuth && (
                        <div
                            className="card glass"
                            style={{
                                padding: '0.7rem 0.95rem',
                                border: '1px solid rgba(251, 191, 36, 0.5)',
                                background: 'rgba(245, 158, 11, 0.12)',
                                display: 'flex',
                                flexWrap: 'wrap',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: '0.6rem',
                                fontSize: '0.8rem'
                            }}
                        >
                            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem', flex: '1 1 320px', lineHeight: 1.45 }}>
                                <AlertCircle size={17} color="#fbbf24" style={{ flexShrink: 0, marginTop: '2px' }} />
                                <div>
                                    <strong>Microsoft / Outlook deshabilitó el inicio de sesión con contraseña normal (<code>Login is disabled</code>).</strong>{' '}
                                    La cuenta <strong>{activeAccount?.email}</strong> fue guardada por IMAP/SMTP tradicional; para consultar y enviar correos, reconéctala con{' '}
                                    <strong>Microsoft / Outlook (OAuth2)</strong> en Configuración.
                                </div>
                            </div>
                            {canEditEmail && (
                                <button
                                    type="button"
                                    className="btn-primary"
                                    onClick={() => { setSettingsAddMode(false); setSettingsInitialTab('account'); setViewMode('settings'); }}
                                    style={{ height: '34px', fontSize: '0.78rem', padding: '0 0.85rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                                >
                                    <Settings size={14} /> Reconectar con Outlook (OAuth2)
                                </button>
                            )}
                        </div>
                    )}

                    <div className="card glass" style={{ padding: '0.75rem 1rem', display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
                        <select
                            value={activeFolder}
                            onChange={(e) => { setActiveFolder(e.target.value); setActiveUid(null); setActiveDetail(null); setTagFilter('all'); setQuickTagPickerUid(null); }}
                            style={{ width: 'auto', height: '36px', fontSize: '0.82rem', minWidth: '175px', padding: '0 2.1rem 0 0.55rem', backgroundSize: '1.15rem', backgroundPosition: 'right 0.5rem center' }}
                            aria-label="Carpeta IMAP"
                        >
                            {mailboxes.length === 0 && <option value="INBOX">INBOX</option>}
                            {mailboxes.map((mb) => (
                                <option key={mb.path} value={mb.path}>
                                    {mb.name} {mb.unseen > 0 ? `(${mb.unseen})` : ''}
                                </option>
                            ))}
                        </select>

                        <form
                            onSubmit={(e) => { e.preventDefault(); setSearchQuery(searchInput.trim()); }}
                            style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', flex: '1 1 240px', alignItems: 'center' }}
                        >
                            <div style={{ position: 'relative', flex: '1 1 180px' }}>
                                <Search size={14} style={{ position: 'absolute', left: '0.6rem', top: '50%', transform: 'translateY(-50%)', opacity: 0.55 }} />
                                <input
                                    type="text"
                                    value={searchInput}
                                    onChange={(e) => setSearchInput(e.target.value)}
                                    placeholder="Buscar por asunto, remitente o contenido..."
                                    style={{ width: '100%', height: '36px', fontSize: '0.82rem', padding: '0 0.6rem 0 2rem' }}
                                />
                            </div>
                            <button type="submit" className="btn-primary" style={{ height: '36px', padding: '0 1rem', fontSize: '0.8rem' }}>Buscar</button>
                            {searchQuery && (
                                <button type="button" className="btn-secondary" onClick={() => { setSearchInput(''); setSearchQuery(''); }} style={{ height: '36px', padding: '0 0.6rem' }} aria-label="Limpiar búsqueda">
                                    <X size={14} />
                                </button>
                            )}
                        </form>

                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem', cursor: 'pointer', userSelect: 'none' }}>
                            <input type="checkbox" checked={unreadOnly} onChange={(e) => setUnreadOnly(e.target.checked)} style={{ width: '16px', height: '16px' }} /> No leídos
                        </label>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem', cursor: 'pointer', userSelect: 'none' }}>
                            <input type="checkbox" checked={flaggedOnly} onChange={(e) => setFlaggedOnly(e.target.checked)} style={{ width: '16px', height: '16px' }} /> Destacados
                        </label>

                        <button
                            type="button"
                            className="btn-secondary"
                            onClick={() => {
                                loadMailboxes(currentAccountId);
                                loadMessages({ folder: activeFolder, offset: 0, append: false, accountId: currentAccountId });
                                loadFolderTags(activeFolder, currentAccountId);
                            }}
                            disabled={loadingMessages}
                            style={{ height: '36px', padding: '0 0.75rem', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                        >
                            <RefreshCw size={14} className={loadingMessages ? 'spin' : ''} /> Actualizar
                        </button>
                    </div>

                    {/* Barra compacta de filtros por Identificador / Flag de seguimiento */}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', alignItems: 'center' }}>
                        <button
                            type="button"
                            onClick={() => setTagFilter('all')}
                            style={{
                                height: '28px',
                                padding: '0 0.65rem',
                                borderRadius: '14px',
                                fontSize: '0.73rem',
                                fontWeight: 700,
                                cursor: 'pointer',
                                border: tagFilter === 'all' ? '1px solid var(--primary)' : '1px solid rgba(255,255,255,0.12)',
                                backgroundColor: tagFilter === 'all' ? 'rgba(99, 102, 241, 0.22)' : 'rgba(255,255,255,0.04)',
                                color: tagFilter === 'all' ? '#e0e7ff' : 'var(--text-muted)'
                            }}
                        >
                            Todos
                        </button>
                        {folderTags.totalTagged > 0 && (
                            <button
                                type="button"
                                onClick={() => setTagFilter((prev) => (prev === 'any' ? 'all' : 'any'))}
                                style={{
                                    height: '28px',
                                    padding: '0 0.65rem',
                                    borderRadius: '14px',
                                    fontSize: '0.73rem',
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '0.28rem',
                                    border: tagFilter === 'any' ? '1px solid #38bdf8' : '1px solid rgba(255,255,255,0.12)',
                                    backgroundColor: tagFilter === 'any' ? 'rgba(56, 189, 248, 0.2)' : 'rgba(255,255,255,0.04)',
                                    color: tagFilter === 'any' ? '#e0f2fe' : 'var(--text-muted)'
                                }}
                            >
                                <Flag size={11} /> Con flag ({folderTags.totalTagged})
                            </button>
                        )}
                        {EMAIL_WORKFLOW_TAGS.map((tag) => {
                            const cnt = Number(folderTags.counts?.[tag.key] || 0);
                            const active = tagFilter === tag.key;
                            return (
                                <button
                                    key={tag.key}
                                    type="button"
                                    onClick={() => setTagFilter((prev) => (prev === tag.key ? 'all' : tag.key))}
                                    title={tag.description}
                                    style={{
                                        height: '28px',
                                        padding: '0 0.62rem',
                                        borderRadius: '14px',
                                        fontSize: '0.73rem',
                                        fontWeight: 700,
                                        cursor: 'pointer',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '0.28rem',
                                        border: active ? `1px solid ${tag.color}` : `1px solid ${cnt > 0 ? tag.border : 'rgba(255,255,255,0.1)'}`,
                                        backgroundColor: active ? tag.bg : (cnt > 0 ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.02)'),
                                        color: active || cnt > 0 ? tag.textColor : 'var(--text-muted)',
                                        opacity: active || cnt > 0 ? 1 : 0.72
                                    }}
                                >
                                    <span>{tag.emoji}</span>
                                    <span>{tag.shortLabel}</span>
                                    {cnt > 0 && (
                                        <span style={{
                                            padding: '0 0.32rem',
                                            borderRadius: '10px',
                                            fontSize: '0.66rem',
                                            backgroundColor: tag.bg,
                                            color: tag.textColor
                                        }}>
                                            {cnt}
                                        </span>
                                    )}
                                </button>
                            );
                        })}
                    </div>

                    {selectedUids.length > 0 && (canEditEmail || canDeleteEmail) && (
                        <div className="card glass" style={{ padding: '0.5rem 0.85rem', display: 'flex', flexWrap: 'wrap', gap: '0.45rem', alignItems: 'center' }}>
                            <span style={{ fontSize: '0.8rem', fontWeight: 600 }}>{selectedUids.length} seleccionado(s):</span>
                            {canEditEmail && (
                                <>
                                    <button type="button" className="btn-secondary" onClick={() => handleBulk('mark_read')} style={{ height: '30px', fontSize: '0.76rem', padding: '0 0.65rem' }}>Marcar leído</button>
                                    <button type="button" className="btn-secondary" onClick={() => handleBulk('mark_unread')} style={{ height: '30px', fontSize: '0.76rem', padding: '0 0.65rem' }}>Marcar no leído</button>
                                    <button type="button" className="btn-secondary" onClick={() => handleBulk('flag')} style={{ height: '30px', fontSize: '0.76rem', padding: '0 0.65rem' }}>Destacar</button>
                                    <select
                                        value=""
                                        onChange={(e) => {
                                            const val = e.target.value;
                                            if (val) handleBulkTag(val);
                                        }}
                                        style={{ height: '30px', fontSize: '0.76rem', padding: '0 1.8rem 0 0.55rem', width: 'auto', minWidth: '155px' }}
                                        aria-label="Asignar identificador en bloque"
                                    >
                                        <option value="">🏷️ Asignar flag...</option>
                                        {EMAIL_WORKFLOW_TAGS.map((t) => (
                                            <option key={t.key} value={t.key}>{t.emoji} {t.label}</option>
                                        ))}
                                        <option value="none">✕ Quitar flag</option>
                                    </select>
                                </>
                            )}
                            {canDeleteEmail && (
                                <button type="button" className="btn-danger" onClick={() => handleBulk('delete')} style={{ height: '30px', fontSize: '0.76rem', padding: '0 0.65rem' }}>Eliminar</button>
                            )}
                        </div>
                    )}

                    <div className="form-grid form-grid-2" style={{ alignItems: 'start' }}>
                        <div className="card glass table-responsive" style={{ maxHeight: '68vh', overflowY: 'auto' }}>
                            <table style={{ width: '100%', minWidth: '420px', borderCollapse: 'collapse' }}>
                                <thead>
                                    <tr>
                                        <th style={{ padding: '0.45rem 0.5rem', width: '32px' }}>
                                            <input
                                                type="checkbox"
                                                checked={visibleMessages.length > 0 && selectedUids.length === visibleMessages.length}
                                                onChange={(e) => setSelectedUids(e.target.checked ? visibleMessages.map((m) => m.uid) : [])}
                                                style={{ width: '16px', height: '16px' }}
                                                aria-label="Seleccionar todos"
                                            />
                                        </th>
                                        <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textAlign: 'left', textTransform: 'uppercase' }}>
                                            <Folder size={12} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                                            {activeFolder} ({tagFilter === 'all' ? totalMessages : visibleMessages.length})
                                        </th>
                                        <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textAlign: 'right', textTransform: 'uppercase' }}>Fecha</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {loadingMessages && visibleMessages.length === 0 && (
                                        <tr><td colSpan={3} style={{ padding: '2rem', textAlign: 'center' }}><Loader2 size={18} className="spin" /> Cargando correos...</td></tr>
                                    )}
                                    {!loadingMessages && visibleMessages.length === 0 && (
                                        <tr><td colSpan={3} style={{ padding: '2rem', textAlign: 'center', fontSize: '0.82rem', opacity: 0.7 }}>
                                            {tagFilter !== 'all' ? 'No hay correos marcados con este identificador en esta carpeta.' : 'No hay correos en esta carpeta con los filtros actuales.'}
                                        </td></tr>
                                    )}
                                    {visibleMessages.map((msg) => {
                                        const summary = formatMessageListSummary(msg, { isOutgoing, ownEmail: activeAccount?.email });
                                        const isActive = activeUid === msg.uid;
                                        const tagMeta = getEmailWorkflowTag(msg.workflowTag?.tag_key);
                                        const tagNote = msg.workflowTag?.note || '';
                                        const pickerOpen = String(quickTagPickerUid) === String(msg.uid);
                                        return (
                                            <tr
                                                key={`${currentAccountId}-${msg.uid}`}
                                                onClick={() => handleOpenMessage(msg)}
                                                style={{
                                                    borderTop: '1px solid var(--border-color, rgba(255,255,255,0.08))',
                                                    borderLeft: tagMeta ? `3px solid ${tagMeta.color}` : '3px solid transparent',
                                                    cursor: 'pointer',
                                                    background: isActive ? 'rgba(99, 102, 241, 0.16)' : (!msg.isSeen ? 'rgba(56, 189, 248, 0.06)' : 'transparent'),
                                                    fontWeight: msg.isSeen ? 400 : 600
                                                }}
                                            >
                                                <td style={{ padding: '0.45rem 0.5rem' }} onClick={(e) => e.stopPropagation()}>
                                                    <input
                                                        type="checkbox"
                                                        checked={selectedUids.includes(msg.uid)}
                                                        onChange={(e) => setSelectedUids((prev) => (e.target.checked ? [...prev, msg.uid] : prev.filter((id) => id !== msg.uid)))}
                                                        style={{ width: '16px', height: '16px' }}
                                                    />
                                                </td>
                                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem' }}>
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                                                        <button
                                                            type="button"
                                                            onClick={(e) => { e.stopPropagation(); handleToggleFlag(msg, '\\Flagged', !msg.isFlagged); }}
                                                            style={{ background: 'transparent', border: 'none', padding: 0, cursor: 'pointer', color: msg.isFlagged ? '#facc15' : 'inherit', opacity: msg.isFlagged ? 1 : 0.35 }}
                                                            aria-label="Destacar correo"
                                                        >
                                                            <Star size={14} fill={msg.isFlagged ? '#facc15' : 'none'} />
                                                        </button>
                                                        {canEditEmail && (
                                                            <button
                                                                type="button"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    setQuickTagPickerUid((prev) => (String(prev) === String(msg.uid) ? null : String(msg.uid)));
                                                                }}
                                                                style={{
                                                                    background: 'transparent',
                                                                    border: 'none',
                                                                    padding: 0,
                                                                    cursor: 'pointer',
                                                                    color: tagMeta ? tagMeta.color : 'inherit',
                                                                    opacity: tagMeta ? 1 : 0.38,
                                                                    display: 'inline-flex',
                                                                    alignItems: 'center'
                                                                }}
                                                                title={tagMeta ? `Identificador: ${tagMeta.label}${tagNote ? ` — ${tagNote}` : ''} (clic para cambiar)` : 'Asignar identificador (Alerta, En Programación, etc.)'}
                                                                aria-label="Asignar identificador"
                                                            >
                                                                <Flag size={13} fill={tagMeta ? tagMeta.color : 'none'} />
                                                            </button>
                                                        )}
                                                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '220px' }}>{summary.primaryLabel}</span>
                                                        {msg.hasAttachments && <Paperclip size={12} style={{ opacity: 0.7 }} />}
                                                        {tagMeta && (
                                                            <span
                                                                title={tagNote ? `${tagMeta.label}: ${tagNote}` : tagMeta.label}
                                                                style={{
                                                                    display: 'inline-flex',
                                                                    alignItems: 'center',
                                                                    gap: '0.2rem',
                                                                    padding: '0.06rem 0.4rem',
                                                                    borderRadius: '10px',
                                                                    fontSize: '0.65rem',
                                                                    fontWeight: 700,
                                                                    backgroundColor: tagMeta.bg,
                                                                    border: `1px solid ${tagMeta.border}`,
                                                                    color: tagMeta.textColor,
                                                                    whiteSpace: 'nowrap'
                                                                }}
                                                            >
                                                                {tagMeta.emoji} {tagMeta.shortLabel}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div style={{ fontSize: '0.78rem', opacity: msg.isSeen ? 0.8 : 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '320px' }}>
                                                        {msg.subject}
                                                    </div>
                                                    {tagNote && (
                                                        <div style={{ fontSize: '0.68rem', color: tagMeta?.textColor || 'var(--text-muted)', opacity: 0.9, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '320px', marginTop: '0.1rem' }}>
                                                            📝 {tagNote}
                                                        </div>
                                                    )}
                                                    {pickerOpen && canEditEmail && (
                                                        <div
                                                            onClick={(e) => e.stopPropagation()}
                                                            style={{
                                                                display: 'flex',
                                                                flexWrap: 'wrap',
                                                                gap: '0.25rem',
                                                                marginTop: '0.35rem',
                                                                padding: '0.3rem 0.35rem',
                                                                borderRadius: '8px',
                                                                backgroundColor: 'rgba(15, 23, 42, 0.9)',
                                                                border: '1px solid rgba(255,255,255,0.14)'
                                                            }}
                                                        >
                                                            {EMAIL_WORKFLOW_TAGS.map((t) => {
                                                                const isCur = tagMeta?.key === t.key;
                                                                return (
                                                                    <button
                                                                        key={t.key}
                                                                        type="button"
                                                                        disabled={savingTag}
                                                                        onClick={() => handleSetWorkflowTag(msg, isCur ? null : t.key)}
                                                                        style={{
                                                                            padding: '0.14rem 0.42rem',
                                                                            borderRadius: '10px',
                                                                            fontSize: '0.66rem',
                                                                            fontWeight: 700,
                                                                            cursor: 'pointer',
                                                                            border: isCur ? `1px solid ${t.color}` : `1px solid ${t.border}`,
                                                                            backgroundColor: isCur ? t.bg : 'rgba(255,255,255,0.04)',
                                                                            color: t.textColor
                                                                        }}
                                                                    >
                                                                        {t.emoji} {t.shortLabel}
                                                                    </button>
                                                                );
                                                            })}
                                                            {tagMeta && (
                                                                <button
                                                                    type="button"
                                                                    disabled={savingTag}
                                                                    onClick={() => handleSetWorkflowTag(msg, null)}
                                                                    style={{
                                                                        padding: '0.14rem 0.42rem',
                                                                        borderRadius: '10px',
                                                                        fontSize: '0.66rem',
                                                                        fontWeight: 700,
                                                                        cursor: 'pointer',
                                                                        border: '1px solid rgba(255,255,255,0.2)',
                                                                        backgroundColor: 'rgba(255,255,255,0.06)',
                                                                        color: '#cbd5e1'
                                                                    }}
                                                                >
                                                                    ✕ Quitar
                                                                </button>
                                                            )}
                                                        </div>
                                                    )}
                                                </td>
                                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textAlign: 'right', whiteSpace: 'nowrap', opacity: 0.8 }}>
                                                    {formatShortDate(msg.date)}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                            {hasMore && tagFilter === 'all' && (
                                <div style={{ padding: '0.6rem', textAlign: 'center' }}>
                                    <button type="button" className="btn-secondary" disabled={loadingMessages} onClick={() => loadMessages({ folder: activeFolder, offset: messages.length, append: true, accountId: currentAccountId })} style={{ height: '32px', fontSize: '0.78rem', padding: '0 1rem' }}>
                                        Cargar más correos
                                    </button>
                                </div>
                            )}
                        </div>

                        <div className="card glass" style={{ padding: '0.9rem 1rem', minHeight: '360px', maxHeight: '68vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                            {!activeUid && (
                                <div style={{ margin: 'auto', textAlign: 'center', opacity: 0.6, padding: '2rem' }}>
                                    <MailOpen size={36} style={{ marginBottom: '0.5rem' }} />
                                    <p style={{ margin: 0, fontSize: '0.85rem' }}>Selecciona un correo para leerlo o resumirlo con IA.</p>
                                </div>
                            )}
                            {activeUid && loadingDetail && (
                                <div style={{ margin: 'auto', padding: '2rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                    <Loader2 size={18} className="spin" /> Cargando mensaje...
                                </div>
                            )}
                            {activeUid && !loadingDetail && activeDetail && (
                                <>
                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', alignItems: 'center', borderBottom: '1px solid var(--border-color, rgba(255,255,255,0.1))', paddingBottom: '0.55rem' }}>
                                        {canCreateEmail && (
                                            <>
                                                <button type="button" className="btn-secondary" onClick={() => handleReply(false)} style={{ height: '32px', fontSize: '0.76rem', padding: '0 0.65rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}><Reply size={13} /> Responder</button>
                                                <button type="button" className="btn-secondary" onClick={() => handleReply(true)} style={{ height: '32px', fontSize: '0.76rem', padding: '0 0.65rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}><ReplyAll size={13} /> Todos</button>
                                                <button type="button" className="btn-secondary" onClick={handleForward} disabled={preparingForward} style={{ height: '32px', fontSize: '0.76rem', padding: '0 0.65rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                                                    {preparingForward ? <Loader2 size={13} className="spin" /> : <Forward size={13} />} Reenviar
                                                </button>
                                            </>
                                        )}
                                        {canEditEmail && (() => {
                                            const listMsg = messages.find((m) => m.uid === activeDetail.uid);
                                            const currentlySeen = listMsg ? Boolean(listMsg.isSeen) : true;
                                            return (
                                                <button
                                                    type="button"
                                                    className="btn-secondary"
                                                    onClick={() => handleToggleFlag(listMsg || { uid: activeDetail.uid, isSeen: currentlySeen }, '\\Seen', !currentlySeen)}
                                                    style={{ height: '32px', fontSize: '0.76rem', padding: '0 0.65rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                                                >
                                                    {currentlySeen ? <Mail size={13} /> : <MailOpen size={13} />}
                                                    {currentlySeen ? 'Marcar no leído' : 'Marcar leído'}
                                                </button>
                                            );
                                        })()}
                                        <button type="button" className="btn-secondary" onClick={() => handleAiRead('summarize')} disabled={aiReadingLoading} style={{ height: '32px', fontSize: '0.76rem', padding: '0 0.65rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}><Sparkles size={13} /> Resumir IA</button>
                                        {canCreateEmail && (
                                            <button type="button" className="btn-secondary" onClick={() => handleAiRead('reply_suggestions')} disabled={aiReadingLoading} style={{ height: '32px', fontSize: '0.76rem', padding: '0 0.65rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}><Send size={13} /> Sugerir respuestas</button>
                                        )}
                                        {canDeleteEmail && (
                                            <button type="button" className="btn-danger" onClick={() => handleDeleteMessage(activeDetail.uid)} style={{ height: '32px', fontSize: '0.76rem', padding: '0 0.65rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem', marginLeft: 'auto' }}><Trash2 size={13} /></button>
                                        )}
                                    </div>

                                    {/* Barra de Identificador / Flag de seguimiento y nota rápida */}
                                    {canEditEmail && (() => {
                                        const activeTagMeta = getEmailWorkflowTag(activeDetail.workflowTag?.tag_key);
                                        return (
                                            <div style={{
                                                padding: '0.45rem 0.6rem',
                                                borderRadius: '8px',
                                                backgroundColor: activeTagMeta ? activeTagMeta.bg : 'rgba(255,255,255,0.03)',
                                                border: activeTagMeta ? `1px solid ${activeTagMeta.border}` : '1px solid rgba(255,255,255,0.09)',
                                                display: 'flex',
                                                flexDirection: 'column',
                                                gap: '0.4rem'
                                            }}>
                                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem', alignItems: 'center' }}>
                                                    <span style={{ fontSize: '0.7rem', fontWeight: 700, opacity: 0.8, display: 'inline-flex', alignItems: 'center', gap: '0.25rem', marginRight: '0.2rem' }}>
                                                        <Flag size={11} /> Flag:
                                                    </span>
                                                    {EMAIL_WORKFLOW_TAGS.map((t) => {
                                                        const isSel = activeTagMeta?.key === t.key;
                                                        return (
                                                            <button
                                                                key={t.key}
                                                                type="button"
                                                                disabled={savingTag}
                                                                onClick={() => handleSetWorkflowTag(activeDetail, isSel ? null : t.key, detailTagNote)}
                                                                title={t.description}
                                                                style={{
                                                                    padding: '0.16rem 0.5rem',
                                                                    borderRadius: '12px',
                                                                    fontSize: '0.7rem',
                                                                    fontWeight: 700,
                                                                    cursor: 'pointer',
                                                                    border: isSel ? `1px solid ${t.color}` : '1px solid rgba(255,255,255,0.14)',
                                                                    backgroundColor: isSel ? t.bg : 'rgba(15, 23, 42, 0.35)',
                                                                    color: isSel ? t.textColor : 'var(--text-muted)'
                                                                }}
                                                            >
                                                                {t.emoji} {t.label}
                                                            </button>
                                                        );
                                                    })}
                                                    {activeTagMeta && (
                                                        <button
                                                            type="button"
                                                            disabled={savingTag}
                                                            onClick={() => handleSetWorkflowTag(activeDetail, null, '')}
                                                            style={{
                                                                padding: '0.14rem 0.45rem',
                                                                borderRadius: '10px',
                                                                fontSize: '0.68rem',
                                                                cursor: 'pointer',
                                                                border: '1px solid rgba(255,255,255,0.18)',
                                                                backgroundColor: 'transparent',
                                                                color: 'var(--text-muted)'
                                                            }}
                                                            title="Quitar identificador"
                                                        >
                                                            ✕ Quitar
                                                        </button>
                                                    )}
                                                </div>
                                                {activeTagMeta && (
                                                    <form
                                                        onSubmit={(e) => {
                                                            e.preventDefault();
                                                            handleSetWorkflowTag(activeDetail, activeTagMeta.key, detailTagNote);
                                                        }}
                                                        style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', alignItems: 'center' }}
                                                    >
                                                        <input
                                                            type="text"
                                                            maxLength={160}
                                                            value={detailTagNote}
                                                            onChange={(e) => setDetailTagNote(e.target.value)}
                                                            placeholder="Nota breve (ej. Vence 04/01, enviado a Wendy, DTE#74520)..."
                                                            style={{ flex: '1 1 200px', height: '28px', fontSize: '0.74rem', padding: '0 0.5rem' }}
                                                        />
                                                        <button
                                                            type="submit"
                                                            disabled={savingTag}
                                                            className="btn-secondary"
                                                            style={{ height: '28px', fontSize: '0.72rem', padding: '0 0.65rem' }}
                                                        >
                                                            Guardar nota
                                                        </button>
                                                    </form>
                                                )}
                                            </div>
                                        );
                                    })()}

                                    <div>
                                        <h2 style={{ margin: '0 0 0.3rem 0', fontSize: '1.05rem' }}>{activeDetail.subject}</h2>
                                        <div style={{ fontSize: '0.78rem', opacity: 0.85 }}>
                                            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.4rem' }}>
                                                <span><strong>De:</strong> {(activeDetail.from || []).map((f) => `${f.name || ''} <${f.address}>`).join(', ')}</span>
                                                <span
                                                    title={senderTrust.reasonLabel}
                                                    style={{
                                                        display: 'inline-flex',
                                                        alignItems: 'center',
                                                        gap: '0.25rem',
                                                        padding: '0.1rem 0.45rem',
                                                        borderRadius: '10px',
                                                        fontSize: '0.68rem',
                                                        fontWeight: 700,
                                                        border: senderTrust.trusted
                                                            ? '1px solid rgba(74, 222, 128, 0.4)'
                                                            : '1px solid rgba(251, 191, 36, 0.45)',
                                                        backgroundColor: senderTrust.trusted
                                                            ? 'rgba(34, 197, 94, 0.14)'
                                                            : 'rgba(245, 158, 11, 0.14)',
                                                        color: senderTrust.trusted ? '#86efac' : '#fde68a'
                                                    }}
                                                >
                                                    {senderTrust.trusted ? <ShieldCheck size={11} /> : <ShieldAlert size={11} />}
                                                    {senderTrust.trusted ? 'Remitente seguro' : 'Externo no verificado'}
                                                </span>
                                                {canEditEmail && (
                                                    <button
                                                        type="button"
                                                        onClick={() => { setSettingsAddMode(false); setSettingsInitialTab('security'); setViewMode('settings'); }}
                                                        style={{
                                                            background: 'transparent',
                                                            border: 'none',
                                                            color: '#93c5fd',
                                                            fontSize: '0.7rem',
                                                            cursor: 'pointer',
                                                            padding: 0,
                                                            textDecoration: 'underline'
                                                        }}
                                                    >
                                                        Remitentes seguros
                                                    </button>
                                                )}
                                            </div>
                                            <div><strong>Para:</strong> {(activeDetail.to || []).map((t) => t.address).join(', ')}</div>
                                            {(activeDetail.cc || []).length > 0 && <div><strong>CC:</strong> {activeDetail.cc.map((c) => c.address).join(', ')}</div>}
                                            <div><strong>Fecha:</strong> {new Date(activeDetail.date).toLocaleString('es-SV')}</div>
                                        </div>
                                    </div>

                                    {!senderTrust.trusted && (
                                        (imagesBlocked && renderedDetail.totalBlockedImages > 0)
                                        || (attachmentsBlocked && Array.isArray(activeDetail.attachments) && activeDetail.attachments.length > 0)
                                    ) && (
                                        <div
                                            className="card glass"
                                            style={{
                                                padding: '0.6rem 0.75rem',
                                                border: '1px solid rgba(251, 191, 36, 0.48)',
                                                backgroundColor: 'rgba(245, 158, 11, 0.12)',
                                                display: 'flex',
                                                flexDirection: 'column',
                                                gap: '0.45rem',
                                                fontSize: '0.76rem'
                                            }}
                                        >
                                            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.45rem', color: '#fef3c7', lineHeight: 1.4 }}>
                                                <ShieldAlert size={15} color="#fbbf24" style={{ flexShrink: 0, marginTop: '1px' }} />
                                                <div>
                                                    <strong>Contenido protegido por seguridad:</strong>{' '}
                                                    {senderTrust.senderEmail ? `${senderTrust.senderEmail} no está en tu lista de remitentes seguros.` : 'Este remitente no está configurado como seguro.'}{' '}
                                                    {[
                                                        imagesBlocked && renderedDetail.totalBlockedImages > 0
                                                            ? `Se bloquearon ${renderedDetail.totalBlockedImages} imagen(es)`
                                                            : null,
                                                        attachmentsBlocked && Array.isArray(activeDetail.attachments) && activeDetail.attachments.length > 0
                                                            ? `se restringió la descarga de ${activeDetail.attachments.length} archivo(s)`
                                                            : null
                                                    ].filter(Boolean).join(' y ')}.
                                                </div>
                                            </div>
                                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', alignItems: 'center' }}>
                                                {imagesBlocked && renderedDetail.totalBlockedImages > 0 && (
                                                    <button
                                                        type="button"
                                                        className="btn-secondary"
                                                        onClick={handleAllowImagesOnce}
                                                        style={{ height: '28px', fontSize: '0.72rem', padding: '0 0.6rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                                                    >
                                                        <ImageOff size={12} /> Mostrar imágenes (esta vez)
                                                    </button>
                                                )}
                                                {attachmentsBlocked && Array.isArray(activeDetail.attachments) && activeDetail.attachments.length > 0 && (
                                                    <button
                                                        type="button"
                                                        className="btn-secondary"
                                                        onClick={handleAllowAttachmentsOnce}
                                                        style={{ height: '28px', fontSize: '0.72rem', padding: '0 0.6rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                                                    >
                                                        <Unlock size={12} /> Habilitar archivos (esta vez)
                                                    </button>
                                                )}
                                                {canEditEmail && senderTrust.senderEmail && (
                                                    <button
                                                        type="button"
                                                        className="btn-primary"
                                                        disabled={savingTrust}
                                                        onClick={() => handleTrustSender('sender')}
                                                        style={{ height: '28px', fontSize: '0.72rem', padding: '0 0.65rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                                                    >
                                                        {savingTrust ? <Loader2 size={12} className="spin" /> : <ShieldCheck size={12} />}
                                                        Confiar en {senderTrust.senderEmail}
                                                    </button>
                                                )}
                                                {canEditEmail && senderTrust.senderDomain && !senderTrust.isPublicDomain && (
                                                    <button
                                                        type="button"
                                                        className="btn-secondary"
                                                        disabled={savingTrust}
                                                        onClick={() => handleTrustSender('domain')}
                                                        style={{ height: '28px', fontSize: '0.72rem', padding: '0 0.6rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                                                    >
                                                        Confiar en @{senderTrust.senderDomain}
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    )}

                                    {aiReadingLoading && (
                                        <div className="card glass" style={{ padding: '0.6rem 0.75rem', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                                            <Loader2 size={14} className="spin" /> Analizando correo con IA...
                                        </div>
                                    )}

                                    {aiSummary && (
                                        <div className="card glass" style={{ padding: '0.7rem 0.85rem', border: '1px solid rgba(99,102,241,0.35)', fontSize: '0.8rem' }}>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                                                <strong><Sparkles size={13} style={{ verticalAlign: 'middle' }} /> Resumen Ejecutivo IA</strong>
                                                <span className="badge" style={{ fontSize: '0.68rem', textTransform: 'uppercase' }}>Urgencia: {aiSummary.urgency}</span>
                                            </div>
                                            <p style={{ margin: '0 0 0.35rem 0' }}>{aiSummary.summary}</p>
                                            {aiSummary.keyPoints?.length > 0 && (
                                                <ul style={{ margin: '0.25rem 0', paddingLeft: '1.2rem' }}>
                                                    {aiSummary.keyPoints.map((pt, i) => <li key={i}>{pt}</li>)}
                                                </ul>
                                            )}
                                            {aiSummary.actionItems?.length > 0 && (
                                                <div style={{ marginTop: '0.3rem' }}>
                                                    <strong>Acciones sugeridas:</strong> {aiSummary.actionItems.join(' · ')}
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    {aiReplies && aiReplies.length > 0 && (
                                        <div className="card glass" style={{ padding: '0.65rem 0.8rem', border: '1px solid rgba(34,197,94,0.3)', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                                            <strong style={{ fontSize: '0.78rem' }}>Respuestas sugeridas por IA (clic para redactar):</strong>
                                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                                                {aiReplies.map((s, idx) => (
                                                    <button
                                                        key={idx}
                                                        type="button"
                                                        className="btn-secondary"
                                                        onClick={() => handleReply(false, s.bodyText)}
                                                        style={{ fontSize: '0.76rem', padding: '0.35rem 0.65rem', textAlign: 'left' }}
                                                    >
                                                        {s.label}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {Array.isArray(activeDetail.attachments) && activeDetail.attachments.length > 0 && (
                                        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.35rem' }}>
                                            {activeDetail.attachments.map((att, idx) => (
                                                <div
                                                    key={`${att.filename}-${idx}`}
                                                    style={{
                                                        display: 'inline-flex',
                                                        alignItems: 'center',
                                                        gap: '0.35rem',
                                                        padding: '0.25rem 0.5rem',
                                                        borderRadius: '6px',
                                                        fontSize: '0.75rem',
                                                        border: attachmentsBlocked
                                                            ? '1px solid rgba(251, 191, 36, 0.45)'
                                                            : '1px solid var(--border-color, rgba(255,255,255,0.14))',
                                                        backgroundColor: attachmentsBlocked ? 'rgba(245, 158, 11, 0.08)' : 'transparent'
                                                    }}
                                                    title={attachmentsBlocked ? 'Archivo protegido: remitente no configurado como seguro (requiere confirmación)' : att.filename}
                                                >
                                                    {attachmentsBlocked ? <Lock size={12} color="#fbbf24" /> : <Paperclip size={12} />}
                                                    <span>{att.filename} ({formatBytes(att.size)})</span>
                                                    {attachmentsBlocked && (
                                                        <span style={{ fontSize: '0.66rem', color: '#fde68a', fontWeight: 700 }}>Bloqueado</span>
                                                    )}
                                                    <button type="button" onClick={() => handlePreviewAttachment(att, idx)} style={{ background: 'transparent', border: 'none', color: 'inherit', cursor: 'pointer', padding: 0 }} title={attachmentsBlocked ? 'Confirmar para vista previa' : 'Vista previa'}><Eye size={13} /></button>
                                                    <button type="button" onClick={() => handleDownloadAttachment(att, idx)} style={{ background: 'transparent', border: 'none', color: 'inherit', cursor: 'pointer', padding: 0 }} title={attachmentsBlocked ? 'Confirmar para descargar' : 'Descargar'}><Download size={13} /></button>
                                                </div>
                                            ))}
                                            {canAccessControlPagos && dteCompatibleAttachments.length > 0 && (
                                                <button
                                                    type="button"
                                                    disabled={sendingToControlPagos}
                                                    onClick={handleSendEmailDteToControlPagos}
                                                    style={{
                                                        display: 'inline-flex',
                                                        alignItems: 'center',
                                                        gap: '0.35rem',
                                                        padding: '0.28rem 0.65rem',
                                                        borderRadius: '7px',
                                                        fontSize: '0.74rem',
                                                        fontWeight: 700,
                                                        border: '1px solid rgba(99, 102, 241, 0.55)',
                                                        backgroundColor: 'rgba(99, 102, 241, 0.18)',
                                                        color: '#c7d2fe',
                                                        cursor: sendingToControlPagos ? 'wait' : 'pointer'
                                                    }}
                                                    title="Empareja automáticamente .json + .pdf del DTE y los abre en Control de Pagos"
                                                >
                                                    {sendingToControlPagos ? <Loader2 size={13} className="animate-spin" /> : <CalendarClock size={13} />}
                                                    {sendingToControlPagos ? 'Preparando...' : 'Enviar DTE a Control de Pagos'}
                                                </button>
                                            )}
                                        </div>
                                    )}

                                    <div
                                        className="email-reading-body"
                                        style={{
                                            background: '#ffffff',
                                            color: '#1e293b',
                                            padding: '0.85rem',
                                            borderRadius: '8px',
                                            overflowX: 'auto',
                                            fontSize: '0.85rem',
                                            lineHeight: 1.5
                                        }}
                                        dangerouslySetInnerHTML={{ __html: renderedDetailHtml }}
                                    />
                                </>
                            )}
                        </div>
                    </div>
                </>
            )}

            <ComposeEmailModal
                open={composeOpen}
                onClose={() => setComposeOpen(false)}
                config={activeAccount || config}
                accounts={accounts}
                activeAccountId={currentAccountId}
                user={user}
                initialData={composeInitial}
                onSent={(res) => {
                    if (viewMode === 'history') loadHistory();
                    else if (isOutgoing && (!res?.accountId || String(res.accountId) === String(currentAccountId))) {
                        loadMessages({ folder: activeFolder, offset: 0, append: false, accountId: currentAccountId });
                    }
                }}
            />

            <EmailAttachmentPreviewModal
                open={Boolean(previewAttachment)}
                onClose={() => setPreviewAttachment(null)}
                folder={activeFolder}
                uid={activeDetail?.uid}
                accountId={activeDetail?.accountId || currentAccountId || null}
                attachment={previewAttachment?.att}
                attachmentIndex={previewAttachment?.idx || 0}
            />
        </div>
    );
}

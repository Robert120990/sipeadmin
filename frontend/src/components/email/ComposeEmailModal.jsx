import React, { useEffect, useMemo, useState } from 'react';
import { Send, Sparkles, Wand2, Loader2, Save, Trash2, Mail } from 'lucide-react';
import Modal from '../Modal';
import EmailRecipientsInput from './EmailRecipientsInput';
import RichEmailEditor from './RichEmailEditor';
import EmailAttachmentsBox from './EmailAttachmentsBox';
import api from '../../services/api';
import { useToast } from '../Toast';
import { useConfirm } from '../ConfirmDialog';
import {
    estimateInlineDataImagesBytes,
    MAX_EMAIL_ATTACHMENTS,
    MAX_EMAIL_TOTAL_BYTES,
    plainTextToHtml,
    wrapEmailHtmlDocument
} from '../../utils/emailHtmlUtils';
import {
    clearEmailDraft,
    DOCUMENT_TEMPLATE_DEFS,
    extractEmailAccounts,
    formatEmailAccountShortLabel,
    loadEmailDraft,
    resolveActiveEmailAccount,
    saveEmailDraft
} from '../../utils/emailSettingsUtils';

const buildAccountSignatureHtml = (acc) => (
    acc?.signature_html || (acc?.signature ? plainTextToHtml(`--\n${acc.signature}`) : '')
);

export default function ComposeEmailModal({
    open,
    onClose,
    config = null,
    accounts = null,
    activeAccountId = null,
    user = null,
    initialData = null,
    onSent
}) {
    const { addToast } = useToast();
    const { confirm } = useConfirm();

    const accountList = useMemo(() => {
        if (Array.isArray(accounts) && accounts.length > 0) return accounts;
        return extractEmailAccounts(config);
    }, [accounts, config]);

    const [selectedAccountId, setSelectedAccountId] = useState('');
    const [to, setTo] = useState('');
    const [cc, setCc] = useState('');
    const [bcc, setBcc] = useState('');
    const [showCcBcc, setShowCcBcc] = useState(false);
    const [subject, setSubject] = useState('');
    const [bodyHtml, setBodyHtml] = useState('');
    const [attachments, setAttachments] = useState([]);
    const [saveToSent, setSaveToSent] = useState(true);
    const [sending, setSending] = useState(false);

    // Copiloto IA (Gemini)
    const [showAi, setShowAi] = useState(false);
    const [aiPrompt, setAiPrompt] = useState('');
    const [aiTone, setAiTone] = useState('ejecutivo');
    const [aiLoading, setAiLoading] = useState(false);

    const activeAccount = useMemo(() => {
        if (accountList.length > 0) {
            return accountList.find((acc) => String(acc.id) === String(selectedAccountId))
                || resolveActiveEmailAccount({ accounts: accountList }, activeAccountId)
                || accountList[0];
        }
        return config;
    }, [accountList, selectedAccountId, activeAccountId, config]);

    // Combina contactos de la cuenta activa primero y luego los de la otra cuenta sin duplicados
    const mergedContacts = useMemo(() => {
        const seen = new Set();
        const out = [];
        const ordered = [
            ...(Array.isArray(activeAccount?.contacts) ? activeAccount.contacts : []),
            ...accountList.flatMap((acc) => (Array.isArray(acc?.contacts) ? acc.contacts : []))
        ];
        for (const c of ordered) {
            const key = String(c?.email || '').trim().toLowerCase();
            if (!key || seen.has(key)) continue;
            seen.add(key);
            out.push(c);
        }
        return out;
    }, [activeAccount, accountList]);

    const userId = user?.id || user?.username || 'anon';
    const effectiveAccountId = activeAccount?.id || '';
    const globalSettings = activeAccount?.globalSettings || config?.globalSettings || {};
    const maxAttachments = Math.min(Number(globalSettings.maxAttachmentsCount || MAX_EMAIL_ATTACHMENTS), MAX_EMAIL_ATTACHMENTS);
    const maxTotalBytes = Math.min(Number(globalSettings.maxAttachmentMb || 10) * 1024 * 1024, MAX_EMAIL_TOTAL_BYTES);
    const allowInlineImages = globalSettings.allowInlineImages !== false;
    const inlineBytes = estimateInlineDataImagesBytes(bodyHtml);

    useEffect(() => {
        if (!open) return;
        const targetId = initialData?.accountId
            || activeAccountId
            || (accountList.find((a) => a.is_primary)?.id)
            || accountList[0]?.id
            || config?.id
            || '';
        setSelectedAccountId(targetId);

        const targetAcc = accountList.find((a) => String(a.id) === String(targetId)) || config;

        setShowAi(false);
        setAiPrompt('');
        setAttachments(Array.isArray(initialData?.attachments) ? initialData.attachments : []);
        setSaveToSent(targetAcc?.preferences?.saveToSent !== false);

        if (initialData) {
            setTo(initialData.to || '');
            setCc(initialData.cc || '');
            setBcc(initialData.bcc || '');
            setShowCcBcc(Boolean(initialData.cc || initialData.bcc));
            setSubject(initialData.subject || '');
            setBodyHtml(initialData.bodyHtml || '');
            return;
        }

        const draft = loadEmailDraft(userId, targetId) || (!targetId ? loadEmailDraft(userId) : null);
        if (draft) {
            setTo(draft.to || '');
            setCc(draft.cc || '');
            setBcc(draft.bcc || '');
            setShowCcBcc(Boolean(draft.cc || draft.bcc));
            setSubject(draft.subject || '');
            setBodyHtml(draft.bodyHtml || '');
            return;
        }

        setTo(targetAcc?.default_to || '');
        setCc(targetAcc?.default_cc || '');
        setBcc(targetAcc?.default_bcc || '');
        setShowCcBcc(Boolean(targetAcc?.default_cc || targetAcc?.default_bcc));
        setSubject('');
        const sigHtml = buildAccountSignatureHtml(targetAcc);
        setBodyHtml(sigHtml ? `<p><br></p><div>${sigHtml}</div>` : '');
    }, [open, initialData, activeAccountId, accountList, config, userId]);

    useEffect(() => {
        if (!open || initialData) return undefined;
        const timer = setTimeout(() => {
            saveEmailDraft(userId, { to, cc, bcc, subject, bodyHtml }, effectiveAccountId);
        }, 600);
        return () => clearTimeout(timer);
    }, [open, initialData, userId, effectiveAccountId, to, cc, bcc, subject, bodyHtml]);

    const handleSwitchSenderAccount = (nextId) => {
        const prevAcc = activeAccount;
        const nextAcc = accountList.find((acc) => String(acc.id) === String(nextId));
        setSelectedAccountId(nextId);
        if (!nextAcc) return;

        setSaveToSent(nextAcc?.preferences?.saveToSent !== false);
        const prevSig = buildAccountSignatureHtml(prevAcc);
        const nextSig = buildAccountSignatureHtml(nextAcc);
        setBodyHtml((prevHtml) => {
            if (prevSig && prevHtml.includes(prevSig)) {
                return prevHtml.replace(prevSig, nextSig || '');
            }
            const plain = String(prevHtml || '').replace(/<[^>]+>/g, '').trim();
            if (!plain && nextSig) {
                return `<p><br></p><div>${nextSig}</div>`;
            }
            return prevHtml;
        });
    };

    const handleApplyTemplate = (tplKey) => {
        if (!tplKey) return;
        const userTpl = activeAccount?.templates?.[tplKey];
        const def = DOCUMENT_TEMPLATE_DEFS.find((d) => d.key === tplKey);
        const tplSubject = userTpl?.subject || def?.defaultSubject || '';
        const tplBody = userTpl?.body || def?.defaultBody || '';
        if (tplSubject) setSubject(tplSubject);
        if (userTpl?.to) setTo(userTpl.to);
        if (userTpl?.cc) { setCc(userTpl.cc); setShowCcBcc(true); }
        const bodyParagraphs = tplBody
            .split(/\n{2,}/)
            .map((b) => `<p style="margin:0 0 10px 0;">${b.replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>')}</p>`)
            .join('');
        const sigHtml = buildAccountSignatureHtml(activeAccount);
        setBodyHtml(`${bodyParagraphs}${sigHtml ? `<div style="margin-top:12px;">${sigHtml}</div>` : ''}`);
        addToast(`Plantilla "${def?.label || tplKey}" aplicada.`, 'success');
    };

    const handleAiAssist = async (mode) => {
        if (mode === 'draft' && !aiPrompt.trim() && !subject.trim()) {
            addToast('Escribe qué deseas redactar en el campo del Copiloto IA.', 'warning');
            return;
        }
        setAiLoading(true);
        try {
            const { data } = await api.post('/email/ai/assist', {
                mode,
                prompt: aiPrompt,
                tone: aiTone,
                subject,
                body: bodyHtml,
                to
            });
            if (data?.subject) setSubject(data.subject);
            if (data?.bodyHtml) {
                const sigHtml = buildAccountSignatureHtml(activeAccount);
                setBodyHtml(sigHtml && !data.bodyHtml.includes(sigHtml.slice(0, 30))
                    ? `${data.bodyHtml}<div style="margin-top:12px;">${sigHtml}</div>`
                    : data.bodyHtml);
            }
            addToast(
                mode === 'draft' ? 'Borrador generado con IA.' : 'Redacción mejorada con IA.',
                'success'
            );
        } catch (err) {
            addToast(err?.response?.data?.message || 'No se pudo conectar con el asistente IA.', 'error');
        } finally {
            setAiLoading(false);
        }
    };

    const handleDiscardDraft = async () => {
        if (!await confirm('¿Descartar el borrador actual?', { variant: 'danger' })) return;
        clearEmailDraft(userId, effectiveAccountId);
        setTo('');
        setCc('');
        setBcc('');
        setSubject('');
        setBodyHtml('');
        setAttachments([]);
        onClose();
    };

    const handleSend = async (e) => {
        e?.preventDefault();
        if (!to.trim()) {
            addToast('Indica al menos un destinatario en "Para".', 'warning');
            return;
        }
        if (!subject.trim()) {
            addToast('El asunto del correo es obligatorio.', 'warning');
            return;
        }
        setSending(true);
        try {
            const { data } = await api.post('/email/send', {
                accountId: effectiveAccountId || undefined,
                to,
                cc: cc || undefined,
                bcc: bcc || undefined,
                subject,
                html: wrapEmailHtmlDocument(bodyHtml),
                attachments,
                saveToSent,
                entityType: initialData?.entityType || 'general'
            });
            if (!initialData) clearEmailDraft(userId, effectiveAccountId);
            addToast(data?.savedToSent ? 'Correo enviado y guardado en Enviados.' : 'Correo enviado correctamente.', 'success');
            onSent?.(data);
            onClose();
        } catch (err) {
            addToast(err?.response?.data?.message || 'Error al enviar correo.', 'error');
        } finally {
            setSending(false);
        }
    };

    return (
        <Modal
            open={open}
            onClose={onClose}
            size="xl"
            title={initialData?.modalTitle || 'Redactar Nuevo Correo'}
            footer={(
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', width: '100%' }}>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.8rem', cursor: 'pointer', userSelect: 'none' }}>
                        <input
                            type="checkbox"
                            checked={saveToSent}
                            onChange={(e) => setSaveToSent(e.target.checked)}
                            style={{ width: '16px', height: '16px' }}
                        />
                        Guardar copia en Enviados
                    </label>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                        <button type="button" className="btn-secondary" onClick={handleDiscardDraft} disabled={sending} style={{ height: '36px', display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.8rem' }}>
                            <Trash2 size={14} /> Descartar
                        </button>
                        <button type="button" className="btn-secondary" onClick={() => { saveEmailDraft(userId, { to, cc, bcc, subject, bodyHtml }, effectiveAccountId); addToast('Borrador guardado localmente.', 'success'); }} disabled={sending} style={{ height: '36px', display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.8rem' }}>
                            <Save size={14} /> Guardar borrador
                        </button>
                        <button type="button" className="btn-primary" onClick={handleSend} disabled={sending} style={{ height: '36px', display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.825rem', padding: '0 1.1rem' }}>
                            {sending ? <Loader2 size={15} className="spin" /> : <Send size={15} />}
                            {sending ? 'Enviando...' : 'Enviar'}
                        </button>
                    </div>
                </div>
            )}
        >
            <form onSubmit={handleSend} style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                {accountList.length > 1 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem' }}>
                        <label style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary, #94a3b8)', display: 'inline-flex', alignItems: 'center', gap: '0.3rem', whiteSpace: 'nowrap' }}>
                            <Mail size={13} /> Enviar desde:
                        </label>
                        <select
                            value={effectiveAccountId}
                            onChange={(e) => handleSwitchSenderAccount(e.target.value)}
                            disabled={sending}
                            style={{ flex: '1 1 260px', height: '34px', fontSize: '0.8rem', padding: '0 2rem 0 0.55rem', backgroundSize: '1.1rem', backgroundPosition: 'right 0.45rem center' }}
                            aria-label="Cuenta remitente"
                        >
                            {accountList.map((acc) => (
                                <option key={acc.id} value={acc.id}>
                                    {formatEmailAccountShortLabel(acc)}{acc.is_primary ? ' (Principal)' : ''}
                                </option>
                            ))}
                        </select>
                    </div>
                )}

                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.4rem' }}>
                        <select
                            defaultValue=""
                            onChange={(e) => { handleApplyTemplate(e.target.value); e.target.value = ''; }}
                            style={{ width: 'auto', minWidth: '175px', height: '32px', fontSize: '0.78rem', padding: '0 2rem 0 0.5rem', backgroundSize: '1.1rem', backgroundPosition: 'right 0.45rem center' }}
                            aria-label="Insertar plantilla"
                        >
                            <option value="">Insertar plantilla...</option>
                            {DOCUMENT_TEMPLATE_DEFS.map((t) => (
                                <option key={t.key} value={t.key}>{t.label}</option>
                            ))}
                        </select>
                        <button
                            type="button"
                            className="btn-secondary"
                            onClick={() => setShowCcBcc((v) => !v)}
                            style={{ height: '32px', fontSize: '0.76rem', padding: '0 0.65rem' }}
                        >
                            {showCcBcc ? 'Ocultar CC/CCO' : '+ CC / CCO'}
                        </button>
                    </div>

                    <button
                        type="button"
                        className={showAi ? 'btn-primary' : 'btn-secondary'}
                        onClick={() => setShowAi((v) => !v)}
                        style={{ height: '32px', fontSize: '0.78rem', padding: '0 0.75rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                    >
                        <Sparkles size={14} /> Copiloto IA
                    </button>
                </div>

                {showAi && (
                    <div className="card glass" style={{ padding: '0.7rem 0.85rem', border: '1px solid rgba(99, 102, 241, 0.35)', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', alignItems: 'center' }}>
                            <input
                                type="text"
                                value={aiPrompt}
                                onChange={(e) => setAiPrompt(e.target.value)}
                                placeholder="Ej: Solicitar confirmación de depósito $1,422.00 del 30/12 a Davivienda..."
                                style={{ flex: '1 1 240px', height: '34px', fontSize: '0.8rem', padding: '0 0.6rem' }}
                                disabled={aiLoading}
                            />
                            <select
                                value={aiTone}
                                onChange={(e) => setAiTone(e.target.value)}
                                style={{ width: 'auto', minWidth: '145px', height: '34px', fontSize: '0.78rem', padding: '0 2rem 0 0.5rem', backgroundSize: '1.1rem', backgroundPosition: 'right 0.45rem center' }}
                                disabled={aiLoading}
                            >
                                <option value="ejecutivo">Tono ejecutivo</option>
                                <option value="formal">Tono formal</option>
                                <option value="cordial">Tono cordial</option>
                                <option value="breve">Tono breve</option>
                            </select>
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                            <button
                                type="button"
                                className="btn-primary"
                                onClick={() => handleAiAssist('draft')}
                                disabled={aiLoading}
                                style={{ height: '32px', fontSize: '0.78rem', padding: '0 0.75rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                            >
                                {aiLoading ? <Loader2 size={13} className="spin" /> : <Sparkles size={13} />}
                                Redactar con IA
                            </button>
                            <button
                                type="button"
                                className="btn-secondary"
                                onClick={() => handleAiAssist('improve')}
                                disabled={aiLoading}
                                style={{ height: '32px', fontSize: '0.78rem', padding: '0 0.75rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                            >
                                <Wand2 size={13} /> Mejorar borrador actual
                            </button>
                        </div>
                    </div>
                )}

                <EmailRecipientsInput label="Para" value={to} onChange={setTo} contacts={mergedContacts} required disabled={sending} />

                {showCcBcc && (
                    <div className="form-grid form-grid-2">
                        <EmailRecipientsInput label="CC" value={cc} onChange={setCc} contacts={mergedContacts} disabled={sending} />
                        <EmailRecipientsInput label="CCO" value={bcc} onChange={setBcc} contacts={mergedContacts} disabled={sending} />
                    </div>
                )}

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                    <label style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary, #94a3b8)' }}>Asunto <span style={{ color: '#ef4444' }}>*</span></label>
                    <input
                        type="text"
                        value={subject}
                        onChange={(e) => setSubject(e.target.value)}
                        placeholder="Asunto del correo"
                        disabled={sending}
                        style={{ height: '36px', fontSize: '0.825rem', padding: '0 0.65rem', width: '100%' }}
                    />
                </div>

                <RichEmailEditor
                    value={bodyHtml}
                    onChange={setBodyHtml}
                    minHeight={220}
                    allowInlineImages={allowInlineImages}
                    disabled={sending}
                />

                <EmailAttachmentsBox
                    attachments={attachments}
                    onChange={setAttachments}
                    maxFiles={maxAttachments}
                    maxTotalBytes={maxTotalBytes}
                    reservedBytes={inlineBytes}
                    disabled={sending}
                />
            </form>
        </Modal>
    );
}

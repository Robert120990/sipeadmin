import React, { useEffect, useRef, useState } from 'react';
import {
    Bold, Italic, Underline, List, ListOrdered, AlignLeft, AlignCenter, AlignRight,
    Link2, Table, Image as ImageIcon, Undo, Redo
} from 'lucide-react';
import {
    buildEditableTableHtml,
    convertLegacyFontTagsToSpans,
    EMAIL_FONT_SIZES,
    MAX_INLINE_IMAGE_BYTES,
    normalizeEmailTableHtml,
    sanitizeEmailHtmlWithDomPurify,
    tsvTextToHtmlTable
} from '../../utils/emailHtmlUtils';
import { useToast } from '../Toast';

export default function RichEmailEditor({
    value = '',
    onChange,
    placeholder = 'Escribe tu mensaje aquí...',
    minHeight = 200,
    allowInlineImages = true,
    disabled = false
}) {
    const editorRef = useRef(null);
    const fileInputRef = useRef(null);
    const isInternalChange = useRef(false);
    const { addToast } = useToast();
    const [showLinkInput, setShowLinkInput] = useState(false);
    const [linkUrl, setLinkUrl] = useState('');

    useEffect(() => {
        const el = editorRef.current;
        if (!el) return;
        if (isInternalChange.current) {
            isInternalChange.current = false;
            return;
        }
        const incoming = String(value || '');
        if (el.innerHTML !== incoming) {
            el.innerHTML = sanitizeEmailHtmlWithDomPurify(incoming);
        }
    }, [value]);

    const emitChange = () => {
        const el = editorRef.current;
        if (!el || typeof onChange !== 'function') return;
        isInternalChange.current = true;
        onChange(convertLegacyFontTagsToSpans(el.innerHTML));
    };

    const exec = (cmd, arg = null) => {
        if (disabled) return;
        editorRef.current?.focus();
        try {
            document.execCommand(cmd, false, arg);
            emitChange();
        } catch {
            // noop
        }
    };

    const handleInsertTable = () => {
        if (disabled) return;
        exec('insertHTML', buildEditableTableHtml(3, 3));
    };

    const handleApplyLink = () => {
        const clean = String(linkUrl || '').trim();
        if (!clean || !/^(https?:\/\/|mailto:)/i.test(clean)) {
            addToast('Ingresa un enlace válido (https://, http:// o mailto:)', 'warning');
            return;
        }
        exec('createLink', clean);
        setLinkUrl('');
        setShowLinkInput(false);
    };

    const handleFontSize = (pxValue) => {
        if (disabled) return;
        const sizeMap = { '11px': '1', '12px': '2', '13px': '2', '14px': '3', '16px': '4', '18px': '5', '24px': '6' };
        editorRef.current?.focus();
        try {
            document.execCommand('fontSize', false, sizeMap[pxValue] || '3');
            if (editorRef.current) {
                const converted = convertLegacyFontTagsToSpans(editorRef.current.innerHTML, {
                    overrideSizeSeven: pxValue === '24px' ? '24px' : null
                });
                if (converted !== editorRef.current.innerHTML) {
                    editorRef.current.innerHTML = sanitizeEmailHtmlWithDomPurify(converted);
                }
            }
            emitChange();
        } catch {
            // noop
        }
    };

    const insertImageFile = (file) => {
        if (!allowInlineImages) {
            addToast('Las imágenes incrustadas están deshabilitadas por política global.', 'warning');
            return;
        }
        if (!/^image\/(png|jpeg|jpg|gif|webp)$/i.test(file.type)) {
            addToast('Solo se admiten imágenes PNG, JPG, GIF o WEBP.', 'warning');
            return;
        }
        if (file.size > MAX_INLINE_IMAGE_BYTES) {
            addToast('La imagen supera el límite de 5 MB.', 'warning');
            return;
        }
        const reader = new FileReader();
        reader.onload = () => {
            const dataUrl = String(reader.result || '');
            if (dataUrl.startsWith('data:image/')) {
                exec('insertHTML', `<img src="${dataUrl}" alt="Imagen" style="max-width: 100%; height: auto; border-radius: 4px;" />`);
            }
        };
        reader.readAsDataURL(file);
    };

    const handleImageSelected = (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        insertImageFile(file);
    };

    const handlePaste = (e) => {
        if (disabled) return;
        const cd = e.clipboardData;
        if (!cd) return;

        // 1. Imágenes pegadas desde portapapeles (capturas de pantalla)
        const pastedFiles = [];
        if (cd.items && cd.items.length > 0) {
            for (const item of cd.items) {
                if (item.kind === 'file') {
                    const f = item.getAsFile();
                    if (f && /^image\//i.test(f.type)) pastedFiles.push(f);
                }
            }
        }
        if (pastedFiles.length > 0) {
            e.preventDefault();
            pastedFiles.forEach((f) => insertImageFile(f));
            return;
        }

        // 2. HTML tabular (Word/Excel/navegador)
        const htmlData = cd.getData('text/html');
        if (htmlData && /<table\b/i.test(htmlData)) {
            e.preventDefault();
            const normalized = normalizeEmailTableHtml(htmlData);
            const clean = sanitizeEmailHtmlWithDomPurify(normalized);
            if (clean) exec('insertHTML', clean);
            return;
        }

        // 3. Texto tabular TSV (celdas copiadas de Excel / Google Sheets)
        const plainData = cd.getData('text/plain');
        if (plainData && plainData.includes('\t')) {
            const tableHtml = tsvTextToHtmlTable(plainData);
            if (tableHtml) {
                e.preventDefault();
                exec('insertHTML', tableHtml);
            }
        }
    };

    const toolBtnStyle = {
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: '28px',
        height: '28px',
        padding: 0,
        borderRadius: '6px',
        border: '1px solid var(--border-color, rgba(255,255,255,0.12))',
        background: 'transparent',
        color: 'var(--text-primary, inherit)',
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.5 : 1
    };

    return (
        <div
            style={{
                border: '1px solid var(--border-color, rgba(255,255,255,0.14))',
                borderRadius: '8px',
                overflow: 'hidden',
                background: 'var(--input-bg, rgba(15, 23, 42, 0.35))'
            }}
        >
            <div
                style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    gap: '0.25rem',
                    padding: '0.35rem 0.5rem',
                    borderBottom: '1px solid var(--border-color, rgba(255,255,255,0.1))',
                    background: 'var(--card-header-bg, rgba(255,255,255,0.03))'
                }}
            >
                <button type="button" style={toolBtnStyle} title="Negrita" onClick={() => exec('bold')} disabled={disabled}><Bold size={14} /></button>
                <button type="button" style={toolBtnStyle} title="Cursiva" onClick={() => exec('italic')} disabled={disabled}><Italic size={14} /></button>
                <button type="button" style={toolBtnStyle} title="Subrayado" onClick={() => exec('underline')} disabled={disabled}><Underline size={14} /></button>

                <select
                    aria-label="Tamaño de fuente"
                    disabled={disabled}
                    defaultValue="14px"
                    onChange={(e) => handleFontSize(e.target.value)}
                    style={{
                        width: 'auto',
                        height: '28px',
                        fontSize: '0.75rem',
                        padding: '0 1.8rem 0 0.45rem',
                        backgroundSize: '1rem',
                        backgroundPosition: 'right 0.35rem center',
                        borderRadius: '6px',
                        border: '1px solid var(--border-color, rgba(255,255,255,0.14))',
                        backgroundColor: 'var(--bg-secondary, rgba(15,23,42,0.8))',
                        color: 'var(--text-primary, inherit)'
                    }}
                >
                    {EMAIL_FONT_SIZES.map((s) => (
                        <option key={s.value} value={s.value}>{s.label}</option>
                    ))}
                </select>

                <button type="button" style={toolBtnStyle} title="Alinear izquierda" onClick={() => exec('justifyLeft')} disabled={disabled}><AlignLeft size={14} /></button>
                <button type="button" style={toolBtnStyle} title="Centrar" onClick={() => exec('justifyCenter')} disabled={disabled}><AlignCenter size={14} /></button>
                <button type="button" style={toolBtnStyle} title="Alinear derecha" onClick={() => exec('justifyRight')} disabled={disabled}><AlignRight size={14} /></button>
                <button type="button" style={toolBtnStyle} title="Lista con viñetas" onClick={() => exec('insertUnorderedList')} disabled={disabled}><List size={14} /></button>
                <button type="button" style={toolBtnStyle} title="Lista numerada" onClick={() => exec('insertOrderedList')} disabled={disabled}><ListOrdered size={14} /></button>
                <button type="button" style={toolBtnStyle} title="Insertar enlace" onClick={() => setShowLinkInput((v) => !v)} disabled={disabled}><Link2 size={14} /></button>
                <button type="button" style={toolBtnStyle} title="Insertar tabla 3x3" onClick={handleInsertTable} disabled={disabled}><Table size={14} /></button>
                {allowInlineImages && (
                    <>
                        <button type="button" style={toolBtnStyle} title="Insertar imagen" onClick={() => fileInputRef.current?.click()} disabled={disabled}>
                            <ImageIcon size={14} />
                        </button>
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept="image/png,image/jpeg,image/gif,image/webp"
                            onChange={handleImageSelected}
                            style={{ display: 'none' }}
                        />
                    </>
                )}
                <button type="button" style={toolBtnStyle} title="Deshacer" onClick={() => exec('undo')} disabled={disabled}><Undo size={14} /></button>
                <button type="button" style={toolBtnStyle} title="Rehacer" onClick={() => exec('redo')} disabled={disabled}><Redo size={14} /></button>
            </div>

            {showLinkInput && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', padding: '0.4rem 0.5rem', borderBottom: '1px solid var(--border-color, rgba(255,255,255,0.1))', alignItems: 'center' }}>
                    <input
                        type="url"
                        value={linkUrl}
                        onChange={(e) => setLinkUrl(e.target.value)}
                        placeholder="https://admin.sipesv.com o mailto:..."
                        style={{ flex: '1 1 180px', height: '30px', fontSize: '0.8rem', padding: '0 0.5rem' }}
                    />
                    <button type="button" className="btn-primary" style={{ height: '30px', padding: '0 0.7rem', fontSize: '0.78rem' }} onClick={handleApplyLink}>Aplicar</button>
                    <button type="button" className="btn-secondary" style={{ height: '30px', padding: '0 0.6rem', fontSize: '0.78rem' }} onClick={() => setShowLinkInput(false)}>Cancelar</button>
                </div>
            )}

            <div
                ref={editorRef}
                className="email-editor-surface"
                contentEditable={!disabled}
                suppressContentEditableWarning
                onInput={emitChange}
                onBlur={emitChange}
                onPaste={handlePaste}
                data-placeholder={placeholder}
                style={{
                    minHeight: `${minHeight}px`,
                    maxHeight: '420px',
                    overflowY: 'auto',
                    padding: '0.65rem 0.75rem',
                    fontSize: '0.85rem',
                    lineHeight: 1.5,
                    outline: 'none',
                    color: 'var(--text-primary, inherit)'
                }}
            />
        </div>
    );
}

import React, { useRef } from 'react';
import { Paperclip, X } from 'lucide-react';
import { validateClientFile, MAX_EMAIL_ATTACHMENTS, MAX_EMAIL_TOTAL_BYTES } from '../../utils/emailHtmlUtils';
import { formatBytes } from '../../utils/emailSettingsUtils';
import { useToast } from '../Toast';

export default function EmailAttachmentsBox({
    attachments = [],
    onChange,
    maxFiles = MAX_EMAIL_ATTACHMENTS,
    maxTotalBytes = MAX_EMAIL_TOTAL_BYTES,
    reservedBytes = 0,
    disabled = false
}) {
    const inputRef = useRef(null);
    const { addToast } = useToast();

    const totalBytes = attachments.reduce((acc, a) => acc + Number(a.size || 0), 0) + Number(reservedBytes || 0);

    const handleFiles = async (fileList) => {
        const files = Array.from(fileList || []);
        if (files.length === 0) return;

        const next = [...attachments];
        for (const file of files) {
            const check = validateClientFile(file, next, { maxFiles, maxTotalBytes, reservedBytes });
            if (!check.valid) {
                addToast(check.error, 'warning');
                continue;
            }
            const base64 = await new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => {
                    const result = String(reader.result || '');
                    const idx = result.indexOf(',');
                    resolve(idx >= 0 ? result.slice(idx + 1) : result);
                };
                reader.onerror = () => reject(new Error('No se pudo leer el archivo'));
                reader.readAsDataURL(file);
            });
            next.push({
                filename: file.name,
                contentType: file.type || 'application/octet-stream',
                size: file.size,
                contentBase64: base64
            });
        }
        onChange(next);
    };

    const removeAt = (idx) => {
        onChange(attachments.filter((_, i) => i !== idx));
    };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                <button
                    type="button"
                    className="btn-secondary"
                    disabled={disabled}
                    onClick={() => inputRef.current?.click()}
                    style={{ height: '34px', padding: '0 0.75rem', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                >
                    <Paperclip size={14} /> Adjuntar archivos
                </button>
                <span style={{ fontSize: '0.74rem', color: 'var(--text-secondary, #94a3b8)' }}>
                    {attachments.length}/{maxFiles} · {formatBytes(totalBytes)} / {formatBytes(maxTotalBytes)}
                </span>
                <input
                    ref={inputRef}
                    type="file"
                    multiple
                    disabled={disabled}
                    onChange={(e) => { handleFiles(e.target.files); e.target.value = ''; }}
                    style={{ display: 'none' }}
                />
            </div>

            {attachments.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                    {attachments.map((att, idx) => (
                        <div
                            key={`${att.filename}-${idx}`}
                            style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.35rem',
                                padding: '0.2rem 0.5rem',
                                borderRadius: '6px',
                                fontSize: '0.75rem',
                                border: '1px solid var(--border-color, rgba(255,255,255,0.14))',
                                background: 'rgba(255,255,255,0.04)'
                            }}
                        >
                            <Paperclip size={12} />
                            <span style={{ maxWidth: '180px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{att.filename}</span>
                            <span style={{ opacity: 0.65 }}>({formatBytes(att.size)})</span>
                            <button
                                type="button"
                                onClick={() => removeAt(idx)}
                                aria-label={`Quitar ${att.filename}`}
                                style={{ background: 'transparent', border: 'none', color: '#f87171', cursor: 'pointer', padding: 0, display: 'inline-flex' }}
                            >
                                <X size={13} />
                            </button>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

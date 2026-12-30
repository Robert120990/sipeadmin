import React, { useEffect, useState } from 'react';
import { Download, Loader2, AlertCircle, FileText } from 'lucide-react';
import Modal from '../Modal';
import {
    detectPreviewKind,
    fetchEmailAttachmentBytes,
    parseSpreadsheetPreview,
    triggerBrowserDownload
} from '../../utils/emailAttachmentPreviewUtils';
import { formatBytes } from '../../utils/emailSettingsUtils';

export default function EmailAttachmentPreviewModal({
    open,
    onClose,
    folder = 'INBOX',
    uid,
    accountId = null,
    attachment,
    attachmentIndex = 0
}) {
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [objectUrl, setObjectUrl] = useState('');
    const [textContent, setTextContent] = useState('');
    const [sheets, setSheets] = useState([]);
    const [activeSheetIdx, setActiveSheetIdx] = useState(0);
    const [fileData, setFileData] = useState(null);

    const kind = detectPreviewKind(attachment?.filename, attachment?.contentType);

    useEffect(() => {
        if (!open || !attachment) return undefined;
        const controller = new AbortController();
        let createdUrl = '';
        setLoading(true);
        setError('');
        setTextContent('');
        setSheets([]);
        setActiveSheetIdx(0);
        setObjectUrl('');
        setFileData(null);

        fetchEmailAttachmentBytes({ folder, uid, attachment, attachmentIndex, accountId, signal: controller.signal })
            .then(async (data) => {
                setFileData(data);
                if (kind === 'spreadsheet') {
                    const parsed = await parseSpreadsheetPreview(data.bytes, { maxPreviewRows: 300 });
                    setSheets(Array.isArray(parsed?.sheets) ? parsed.sheets : []);
                } else if (kind === 'text' || kind === 'json') {
                    const txt = new TextDecoder('utf-8', { fatal: false }).decode(data.bytes);
                    if (kind === 'json') {
                        try { setTextContent(JSON.stringify(JSON.parse(txt), null, 2)); } catch { setTextContent(txt); }
                    } else {
                        setTextContent(txt);
                    }
                } else if (['pdf', 'image', 'audio', 'video'].includes(kind)) {
                    const blob = new Blob([data.bytes], { type: data.contentType });
                    createdUrl = URL.createObjectURL(blob);
                    setObjectUrl(createdUrl);
                }
            })
            .catch((err) => {
                if (err?.name !== 'AbortError') setError(err?.message || 'No se pudo cargar la vista previa.');
            })
            .finally(() => setLoading(false));

        return () => {
            controller.abort();
            if (createdUrl) URL.revokeObjectURL(createdUrl);
        };
    }, [open, attachment, folder, uid, accountId, attachmentIndex, kind]);

    const handleDownload = () => {
        if (fileData) {
            triggerBrowserDownload(fileData.bytes, fileData.filename, fileData.contentType);
        }
    };

    return (
        <Modal
            open={open}
            onClose={onClose}
            size="xl"
            title={attachment ? `${attachment.filename} (${formatBytes(attachment.size)})` : 'Vista previa de adjunto'}
            footer={(
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', justifyContent: 'flex-end' }}>
                    <button type="button" className="btn-secondary" onClick={onClose}>Cerrar</button>
                    <button
                        type="button"
                        className="btn-primary"
                        disabled={!fileData}
                        onClick={handleDownload}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                    >
                        <Download size={15} /> Descargar archivo
                    </button>
                </div>
            )}
        >
            {loading && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', padding: '2.5rem' }}>
                    <Loader2 size={20} className="spin" /> Cargando archivo adjunto...
                </div>
            )}
            {!loading && error && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#f87171', padding: '1rem' }}>
                    <AlertCircle size={18} /> {error}
                </div>
            )}
            {!loading && !error && kind === 'pdf' && objectUrl && (
                <iframe src={objectUrl} title={attachment?.filename} style={{ width: '100%', height: '65vh', border: 'none', borderRadius: '6px', background: '#fff' }} />
            )}
            {!loading && !error && kind === 'image' && objectUrl && (
                <div style={{ display: 'flex', justifyContent: 'center', padding: '0.5rem' }}>
                    <img src={objectUrl} alt={attachment?.filename} style={{ maxWidth: '100%', maxHeight: '65vh', objectFit: 'contain', borderRadius: '6px' }} />
                </div>
            )}
            {!loading && !error && kind === 'spreadsheet' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                    {sheets.length > 1 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                            {sheets.map((sh, i) => (
                                <button
                                    key={sh.name}
                                    type="button"
                                    className={i === activeSheetIdx ? 'btn-primary' : 'btn-secondary'}
                                    onClick={() => setActiveSheetIdx(i)}
                                    style={{ height: '30px', fontSize: '0.76rem', padding: '0 0.65rem' }}
                                >
                                    {sh.name} ({sh.totalRows})
                                </button>
                            ))}
                        </div>
                    )}
                    {sheets[activeSheetIdx] ? (
                        <>
                            {sheets[activeSheetIdx].truncated && (
                                <div style={{ fontSize: '0.76rem', opacity: 0.8 }}>
                                    Mostrando las primeras 300 de {sheets[activeSheetIdx].totalRows} filas. Descarga el archivo para ver la hoja completa.
                                </div>
                            )}
                            <div className="table-responsive" style={{ maxHeight: '60vh', overflow: 'auto', border: '1px solid var(--border-color, rgba(255,255,255,0.12))', borderRadius: '6px' }}>
                                <table style={{ width: '100%', minWidth: '640px', borderCollapse: 'collapse', fontSize: '0.76rem' }}>
                                    <tbody>
                                        {sheets[activeSheetIdx].rows.map((row, rIdx) => (
                                            <tr
                                                key={rIdx}
                                                style={{
                                                    borderTop: rIdx > 0 ? '1px solid var(--border-color, rgba(255,255,255,0.08))' : 'none',
                                                    background: rIdx === 0 ? 'rgba(99, 102, 241, 0.14)' : 'transparent',
                                                    fontWeight: rIdx === 0 ? 600 : 400
                                                }}
                                            >
                                                {row.map((cell, cIdx) => (
                                                    <td
                                                        key={cIdx}
                                                        style={{
                                                            padding: '0.35rem 0.5rem',
                                                            whiteSpace: 'nowrap',
                                                            borderRight: '1px solid var(--border-color, rgba(255,255,255,0.06))'
                                                        }}
                                                    >
                                                        {cell}
                                                    </td>
                                                ))}
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </>
                    ) : (
                        <div style={{ padding: '1.5rem', textAlign: 'center', opacity: 0.7, fontSize: '0.82rem' }}>
                            La hoja de cálculo no contiene filas visibles.
                        </div>
                    )}
                </div>
            )}
            {!loading && !error && (kind === 'text' || kind === 'json') && (
                <pre style={{ margin: 0, padding: '0.85rem', maxHeight: '65vh', overflow: 'auto', fontSize: '0.78rem', background: 'rgba(0,0,0,0.25)', borderRadius: '6px', whiteSpace: 'pre-wrap' }}>
                    {textContent || '(Archivo vacío)'}
                </pre>
            )}
            {!loading && !error && kind === 'audio' && objectUrl && (
                <div style={{ padding: '1.5rem', textAlign: 'center' }}><audio controls src={objectUrl} style={{ width: '100%' }} /></div>
            )}
            {!loading && !error && kind === 'video' && objectUrl && (
                <div style={{ textAlign: 'center' }}><video controls src={objectUrl} style={{ maxWidth: '100%', maxHeight: '65vh' }} /></div>
            )}
            {!loading && !error && kind === 'binary' && (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.75rem', padding: '2rem', textAlign: 'center' }}>
                    <FileText size={36} style={{ opacity: 0.6 }} />
                    <p style={{ margin: 0, fontSize: '0.85rem' }}>Este tipo de archivo no tiene vista previa directa en el navegador. Puedes descargarlo para abrirlo localmente.</p>
                </div>
            )}
        </Modal>
    );
}

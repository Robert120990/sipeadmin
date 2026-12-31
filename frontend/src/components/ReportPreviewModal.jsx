import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { FileText, Download, Printer, ExternalLink, X, ChevronLeft, ChevronRight } from 'lucide-react';

/**
 * Reusable Report Preview Modal.
 * Displays generated PDFs with standard document viewer toolbar,
 * page navigation, download, print, and keyboard shortcuts.
 *
 * @param {Object} props
 * @param {boolean} props.isOpen - Controls modal visibility
 * @param {Function} props.onClose - Modal close handler
 * @param {string} props.title - Document title (e.g. "Impresión de Cheques")
 * @param {string} props.subtitle - Document subtitle (e.g. "Cuenta: BAC#... | 15 Cheques")
 * @param {string} [props.badge] - Category or format badge (e.g. "PROMERICA" or "LIBROS DE IVA")
 * @param {React.Component} [props.icon] - Icon component (default FileText)
 * @param {Blob|string} props.pdfSource - PDF Blob or direct Blob URL
 * @param {string} [props.fileName='documento.pdf'] - File name for download
 * @param {number} [props.totalPages=1] - Total number of pages
 * @param {string} [props.footerInfo] - Text shown in the footer left section
 * @param {Function} [props.onPrint] - Optional custom print handler
 * @param {Function} [props.onDownload] - Optional custom download handler
 */
export default function ReportPreviewModal({
    isOpen,
    onClose,
    title = 'Vista Previa de Reporte',
    subtitle = '',
    badge = '',
    icon: IconComponent = FileText,
    pdfSource = null,
    fileName = 'reporte.pdf',
    totalPages = 1,
    footerInfo = 'Formato contable estándar oficial - Presentación Carta sin firmas',
    onPrint = null,
    onDownload = null
}) {
    const [currentPage, setCurrentPage] = useState(1);
    const [blobUrl, setBlobUrl] = useState('');
    const iframeRef = useRef(null);

    // Generate or update Blob URL when pdfSource changes (only revoke URLs created internally)
    useEffect(() => {
        if (!isOpen || !pdfSource) {
            setBlobUrl('');
            return undefined;
        }

        let url = '';
        let createdLocally = false;
        if (typeof pdfSource === 'string') {
            url = pdfSource;
        } else if (pdfSource instanceof Blob) {
            url = URL.createObjectURL(pdfSource);
            createdLocally = true;
        }

        setBlobUrl(url);
        setCurrentPage(1);

        return () => {
            if (createdLocally && url && url.startsWith('blob:')) {
                URL.revokeObjectURL(url);
            }
        };
    }, [isOpen, pdfSource]);

    // Keyboard navigation (ESC to close, Left/Right to change page)
    useEffect(() => {
        if (!isOpen) return undefined;

        const handleKeyDown = (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
            } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                handlePrev();
            } else if (e.key === 'ArrowRight') {
                e.preventDefault();
                handleNext();
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        const prevCount = Number(document.body.dataset.modalLockCount || '0');
        document.body.dataset.modalLockCount = String(prevCount + 1);
        document.body.style.overflow = 'hidden';

        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            const curCount = Number(document.body.dataset.modalLockCount || '1');
            const nextCount = Math.max(0, curCount - 1);
            if (nextCount === 0) {
                delete document.body.dataset.modalLockCount;
                document.body.style.overflow = '';
            } else {
                document.body.dataset.modalLockCount = String(nextCount);
            }
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen, currentPage, totalPages]);

    if (!isOpen) return null;

    const handlePrev = () => {
        setCurrentPage((prev) => Math.max(1, prev - 1));
    };

    const handleNext = () => {
        setCurrentPage((prev) => Math.min(totalPages, prev + 1));
    };

    const handlePageInput = (e) => {
        const val = parseInt(e.target.value, 10);
        if (!isNaN(val) && val >= 1 && val <= totalPages) {
            setCurrentPage(val);
        }
    };

    const handleDownload = () => {
        if (onDownload) {
            onDownload();
            return;
        }
        if (!blobUrl) return;
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
    };

    const handlePrint = () => {
        if (onPrint) {
            onPrint();
            return;
        }
        if (iframeRef.current && iframeRef.current.contentWindow) {
            try {
                iframeRef.current.contentWindow.focus();
                iframeRef.current.contentWindow.print();
                return;
            } catch (e) {
                // Fallback to window.open
            }
        }
        if (blobUrl) {
            const printWin = window.open(blobUrl, '_blank');
            if (printWin) {
                try { printWin.opener = null; } catch { /* ignore */ }
                printWin.onload = () => printWin.print();
            }
        }
    };

    const handlePopout = () => {
        if (blobUrl) {
            window.open(blobUrl, '_blank', 'noopener,noreferrer');
        }
    };

    const iframeSrc = blobUrl ? `${blobUrl}#page=${currentPage}&toolbar=1` : '';

    const modalNode = (
        <div
            role="dialog"
            aria-modal="true"
            style={{
                position: 'fixed',
                inset: 0,
                backgroundColor: 'rgba(15, 23, 42, 0.75)',
                backdropFilter: 'blur(4px)',
                WebkitBackdropFilter: 'blur(4px)',
                zIndex: 9999,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '0.75rem',
                overflowY: 'auto'
            }}
            onClick={onClose}
        >
            <div
                style={{
                    backgroundColor: 'var(--card-bg)',
                    width: '95vw',
                    maxWidth: '1440px',
                    height: 'min(92vh, 92dvh)',
                    maxHeight: 'calc(100dvh - 1.5rem)',
                    margin: 'auto',
                    borderRadius: '14px',
                    boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
                    display: 'flex',
                    flexDirection: 'column',
                    overflow: 'hidden',
                    border: '1px solid var(--modal-border)'
                }}
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div
                    style={{
                        backgroundColor: 'var(--card-bg)',
                        borderBottom: '1px solid var(--border-color)',
                        padding: '0.65rem 1.25rem',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '1rem',
                        flexWrap: 'wrap'
                    }}
                >
                    {/* Left: Icon, Title, Badge, Subtitle */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
                        <div
                            style={{
                                width: '40px',
                                height: '40px',
                                borderRadius: '10px',
                                backgroundColor: 'var(--primary)',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                color: 'var(--primary-text, #ffffff)',
                                flexShrink: 0
                            }}
                        >
                            <IconComponent size={22} />
                        </div>
                        <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                                <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700, color: 'var(--text)', lineHeight: 1.2 }}>
                                    {title}
                                </h2>
                                {badge && (
                                    <span
                                        style={{
                                            backgroundColor: 'rgba(99, 102, 241, 0.15)',
                                            color: 'var(--primary)',
                                            padding: '0.15rem 0.55rem',
                                            borderRadius: '9999px',
                                            fontSize: '0.72rem',
                                            fontWeight: 700,
                                            letterSpacing: '0.03em',
                                            textTransform: 'uppercase'
                                        }}
                                    >
                                        {badge}
                                    </span>
                                )}
                            </div>
                            {subtitle && (
                                <p style={{ margin: '0.15rem 0 0 0', fontSize: '0.8rem', color: 'var(--text-muted)', lineHeight: 1.2 }}>
                                    {subtitle}
                                </p>
                            )}
                        </div>
                    </div>

                    {/* Center: Pagination Navigator */}
                    {totalPages > 0 && (
                        <div
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.35rem',
                                backgroundColor: 'var(--bg-secondary)',
                                border: '1px solid var(--border-color)',
                                borderRadius: '8px',
                                padding: '0.2rem 0.5rem'
                            }}
                        >
                            <button
                                type="button"
                                onClick={handlePrev}
                                disabled={currentPage <= 1}
                                title="Página anterior"
                                style={{
                                    background: 'none',
                                    border: 'none',
                                    cursor: currentPage <= 1 ? 'not-allowed' : 'pointer',
                                    padding: '0.25rem',
                                    display: 'flex',
                                    alignItems: 'center',
                                    color: currentPage <= 1 ? 'var(--text-muted)' : 'var(--text)',
                                    opacity: currentPage <= 1 ? 0.4 : 1,
                                    borderRadius: '4px'
                                }}
                            >
                                <ChevronLeft size={18} />
                            </button>
                            <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.04em' }}>
                                PÁG.
                            </span>
                            <input
                                type="number"
                                value={currentPage}
                                onChange={handlePageInput}
                                min={1}
                                max={totalPages}
                                style={{
                                    width: '42px',
                                    height: '26px',
                                    textAlign: 'center',
                                    border: '1px solid var(--border-color)',
                                    borderRadius: '4px',
                                    fontSize: '0.825rem',
                                    fontWeight: 600,
                                    padding: 0,
                                    backgroundColor: 'var(--card-bg)',
                                    color: 'var(--text)'
                                }}
                            />
                            <span style={{ fontSize: '0.825rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                                / {totalPages}
                            </span>
                            <button
                                type="button"
                                onClick={handleNext}
                                disabled={currentPage >= totalPages}
                                title="Página siguiente"
                                style={{
                                    background: 'none',
                                    border: 'none',
                                    cursor: currentPage >= totalPages ? 'not-allowed' : 'pointer',
                                    padding: '0.25rem',
                                    display: 'flex',
                                    alignItems: 'center',
                                    color: currentPage >= totalPages ? 'var(--text-muted)' : 'var(--text)',
                                    opacity: currentPage >= totalPages ? 0.4 : 1,
                                    borderRadius: '4px'
                                }}
                            >
                                <ChevronRight size={18} />
                            </button>
                        </div>
                    )}

                    {/* Right: Actions */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                        <button
                            type="button"
                            onClick={handleDownload}
                            title="Descargar documento PDF"
                            className="btn-secondary"
                            style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.4rem',
                                height: '34px',
                                padding: '0 0.85rem',
                                borderRadius: '8px',
                                fontSize: '0.825rem',
                                fontWeight: 600,
                                cursor: 'pointer'
                            }}
                        >
                            <Download size={15} />
                            Descargar PDF
                        </button>

                        <button
                            type="button"
                            onClick={handlePrint}
                            title="Imprimir documento"
                            className="btn-secondary"
                            style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.4rem',
                                height: '34px',
                                padding: '0 0.85rem',
                                borderRadius: '8px',
                                fontSize: '0.825rem',
                                fontWeight: 600,
                                cursor: 'pointer'
                            }}
                        >
                            <Printer size={15} />
                            Imprimir
                        </button>

                        <button
                            type="button"
                            onClick={handlePopout}
                            title="Abrir en pestaña nueva"
                            style={{
                                background: 'none',
                                border: 'none',
                                color: 'var(--text-muted)',
                                cursor: 'pointer',
                                padding: '0.4rem',
                                display: 'flex',
                                alignItems: 'center',
                                borderRadius: '6px'
                            }}
                        >
                            <ExternalLink size={18} />
                        </button>

                        <button
                            type="button"
                            onClick={onClose}
                            title="Cerrar vista previa"
                            style={{
                                background: 'none',
                                border: 'none',
                                color: 'var(--text-muted)',
                                cursor: 'pointer',
                                padding: '0.4rem',
                                display: 'flex',
                                alignItems: 'center',
                                borderRadius: '6px'
                            }}
                        >
                            <X size={20} />
                        </button>
                    </div>
                </div>

                {/* Body: Native PDF Viewer in Iframe */}
                <div style={{ flex: 1, position: 'relative', backgroundColor: '#525659', overflow: 'hidden' }}>
                    {blobUrl ? (
                        <iframe
                            ref={iframeRef}
                            src={iframeSrc}
                            style={{ width: '100%', height: '100%', border: 'none', display: 'block' }}
                            title={title}
                        />
                    ) : (
                        <div
                            style={{
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center',
                                justifyContent: 'center',
                                height: '100%',
                                color: 'var(--text-muted)'
                            }}
                        >
                            <FileText size={48} style={{ opacity: 0.5, marginBottom: '0.5rem' }} />
                            <p style={{ margin: 0, fontSize: '0.9rem' }}>Cargando vista previa del documento...</p>
                        </div>
                    )}
                </div>

                {/* Footer */}
                <div
                    style={{
                        backgroundColor: 'var(--card-bg)',
                        borderTop: '1px solid var(--border-color)',
                        padding: '0.55rem 1.25rem',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '1rem',
                        flexWrap: 'wrap'
                    }}
                >
                    <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                        {footerInfo}
                    </span>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                            <kbd style={{ padding: '0.1rem 0.35rem', backgroundColor: 'var(--bg-secondary)', border: '1px solid var(--border-color)', borderRadius: '4px', fontSize: '0.7rem', color: 'var(--text)' }}>←</kbd>
                            <kbd style={{ padding: '0.1rem 0.35rem', backgroundColor: 'var(--bg-secondary)', border: '1px solid var(--border-color)', borderRadius: '4px', fontSize: '0.7rem', color: 'var(--text)' }}>→</kbd>
                            <span>para cambiar página</span>
                        </span>

                        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                            <kbd style={{ padding: '0.1rem 0.35rem', backgroundColor: 'var(--bg-secondary)', border: '1px solid var(--border-color)', borderRadius: '4px', fontSize: '0.7rem', color: 'var(--text)' }}>ESC</kbd>
                            <span>para salir</span>
                        </span>

                        <button
                            type="button"
                            onClick={onClose}
                            className="btn-secondary"
                            style={{
                                padding: '0.35rem 0.95rem',
                                borderRadius: '6px',
                                fontSize: '0.825rem',
                                fontWeight: 600,
                                cursor: 'pointer'
                            }}
                        >
                            Cerrar
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );

    return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
}

import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
    Upload, Camera, Sparkles, Loader2, ArrowRightCircle, Search, FileText, X
} from 'lucide-react';
import Modal from './Modal';
import api from '../services/api';
import { useToast } from './Toast';
import { compressReceiptFile, formatBytes } from '../utils/receiptCompressor';
import { formatDateDMY } from '../utils/date';
import {
    isJsonDteFile,
    readFileAsUtf8Text,
    rankPendingMatchesForReceipt
} from '../utils/dteHandoff';

const mc = (val) => `$${Number(val || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const formatDateShort = (iso) => {
    if (!iso) return '—';
    return formatDateDMY(String(iso).slice(0, 10));
};

export default function AplicarComprobanteModal({
    open,
    onClose,
    recordatorios = [],
    initialSeed = null,
    onSelectTarget = null
}) {
    const { addToast } = useToast();
    const [analyzing, setAnalyzing] = useState(false);
    const [dragging, setDragging] = useState(false);
    const [analysis, setAnalysis] = useState(null);
    const [receiptItem, setReceiptItem] = useState(null);
    const [manualFilter, setManualFilter] = useState('');
    const [poolRows, setPoolRows] = useState([]);
    const [loadingPool, setLoadingPool] = useState(false);
    const fileInputRef = useRef(null);
    const cameraInputRef = useRef(null);
    const consumedSeedRef = useRef(null);

    // Cargar un universo amplio de pendientes recientes (+90/-60 días) para no perder coincidencias por filtros de fecha de la tabla
    const loadWidePendingPool = useCallback(async () => {
        setLoadingPool(true);
        try {
            const now = new Date();
            const from = new Date(now);
            from.setDate(from.getDate() - 60);
            const to = new Date(now);
            to.setDate(to.getDate() + 90);
            const res = await api.get('/operaciones/recordatorios', {
                params: {
                    desde: from.toISOString().slice(0, 10),
                    hasta: to.toISOString().slice(0, 10),
                    estado: 'P'
                }
            });
            setPoolRows(Array.isArray(res.data) ? res.data : []);
        } catch {
            setPoolRows(recordatorios || []);
        } finally {
            setLoadingPool(false);
        }
    }, [recordatorios]);

    useEffect(() => {
        if (!open) {
            consumedSeedRef.current = null;
            setAnalysis(null);
            setReceiptItem(null);
            setManualFilter('');
            return;
        }
        loadWidePendingPool();
        if (initialSeed && consumedSeedRef.current !== initialSeed) {
            consumedSeedRef.current = initialSeed;
            setAnalysis(initialSeed.analysis || null);
            setReceiptItem(initialSeed.attachment || null);
        }
    }, [open, initialSeed, loadWidePendingPool]);

    const mergedPendingRows = useMemo(() => {
        const byId = new Map();
        for (const r of [...(poolRows || []), ...(recordatorios || [])]) {
            if (r?.id) byId.set(Number(r.id), r);
        }
        return Array.from(byId.values());
    }, [poolRows, recordatorios]);

    const rankedMatches = useMemo(() => {
        if (!analysis) return [];
        return rankPendingMatchesForReceipt(analysis, mergedPendingRows);
    }, [analysis, mergedPendingRows]);

    const filteredExtraRows = useMemo(() => {
        const q = manualFilter.trim().toLowerCase();
        if (!q) return [];
        const rankedIds = new Set(rankedMatches.map((m) => Number(m.row.id)));
        return mergedPendingRows
            .filter((r) => {
                if (rankedIds.has(Number(r.id))) return false;
                const isCancel = r.estado_pago === 'CANCELADO' || (Number(r.abonos_count || 0) === 0 && r.estado === 'CANCELADO');
                if (isCancel) return false;
                const blob = `${r.id_recordatorio} ${r.ubicacion || ''} ${r.descripcion || ''} ${r.observacion || ''} ${Number(r.monto || 0).toFixed(2)}`.toLowerCase();
                return blob.includes(q);
            })
            .slice(0, 8);
    }, [manualFilter, mergedPendingRows, rankedMatches]);

    const analyzeFile = useCallback(async (file) => {
        if (!file) return;
        setAnalyzing(true);
        try {
            if (isJsonDteFile(file)) {
                const text = await readFileAsUtf8Text(file);
                const res = await api.post('/operaciones/recordatorios/analizar-dte-json', {
                    dte_json: text,
                    nombre_original: file.name
                });
                const an = res.data?.analisis;
                if (an) {
                    setAnalysis(an);
                    setReceiptItem(null);
                    addToast('JSON DTE leído correctamente. Selecciona la factura destino.', 'success');
                }
            } else {
                const comp = await compressReceiptFile(file);
                const recObj = {
                    ...comp,
                    tempId: `apply_${Date.now()}`,
                    nota: ''
                };
                setReceiptItem(recObj);
                const res = await api.post('/operaciones/recordatorios/analizar-comprobante', {
                    data_url: comp.data_url,
                    nombre_original: comp.nombre_original,
                    contexto: {}
                });
                const an = res.data?.analisis;
                if (an) {
                    setAnalysis(an);
                    if (an.nota_comprobante_sugerida) {
                        setReceiptItem((prev) => (prev ? { ...prev, nota: an.nota_comprobante_sugerida } : prev));
                    }
                    addToast('Comprobante analizado. Elige la factura pendiente para aplicar el abono.', 'success');
                }
            }
        } catch (err) {
            addToast(err?.response?.data?.message || err?.message || 'No se pudo analizar el comprobante.', 'warning');
        } finally {
            setAnalyzing(false);
        }
    }, [addToast]);

    // Ctrl+V dentro del modal
    useEffect(() => {
        if (!open) return undefined;
        const onPaste = (e) => {
            const items = e.clipboardData?.items;
            if (!items) return;
            for (const it of items) {
                if (it.kind === 'file') {
                    const f = it.getAsFile();
                    if (f) {
                        e.preventDefault();
                        analyzeFile(f);
                        break;
                    }
                }
            }
        };
        window.addEventListener('paste', onPaste);
        return () => window.removeEventListener('paste', onPaste);
    }, [open, analyzeFile]);

    const handleChooseRow = (row) => {
        if (typeof onSelectTarget === 'function') {
            onSelectTarget(row, {
                receipt: receiptItem,
                analysis
            });
        }
        onClose();
    };

    return (
        <Modal open={open} onClose={onClose} title="Aplicar Pago / Nota de Crédito por Comprobante" size="md">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
                <div
                    onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={(e) => {
                        e.preventDefault();
                        setDragging(false);
                        const f = e.dataTransfer?.files?.[0];
                        if (f) analyzeFile(f);
                    }}
                    style={{
                        padding: '0.7rem 0.85rem',
                        borderRadius: '9px',
                        border: dragging ? '2px dashed #34d399' : '1px dashed rgba(16, 185, 129, 0.45)',
                        backgroundColor: 'rgba(16, 185, 129, 0.06)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.45rem'
                    }}
                >
                    <span style={{ fontSize: '0.76rem', fontWeight: 800, color: '#6ee7b7', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                        <Sparkles size={13} /> Sube o pega (Ctrl + V) una Transferencia, Cheque, Voucher o Saldo a Favor (NC)
                    </span>
                    <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*,.pdf,.json"
                        style={{ display: 'none' }}
                        onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) analyzeFile(f);
                            e.target.value = '';
                        }}
                    />
                    <input
                        ref={cameraInputRef}
                        type="file"
                        accept="image/*"
                        capture="environment"
                        style={{ display: 'none' }}
                        onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) analyzeFile(f);
                            e.target.value = '';
                        }}
                    />
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                        <button
                            type="button"
                            className="btn-secondary"
                            disabled={analyzing}
                            onClick={() => fileInputRef.current?.click()}
                            style={{ flex: '1 1 140px', height: '34px', fontSize: '0.76rem', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.35rem' }}
                        >
                            <Upload size={13} /> Subir PDF / Imagen / JSON
                        </button>
                        <button
                            type="button"
                            className="btn-secondary"
                            disabled={analyzing}
                            onClick={() => cameraInputRef.current?.click()}
                            style={{ flex: '1 1 120px', height: '34px', fontSize: '0.76rem', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.35rem' }}
                        >
                            <Camera size={13} /> Tomar Foto
                        </button>
                    </div>

                    {receiptItem && (
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem', fontSize: '0.72rem', padding: '0.3rem 0.5rem', borderRadius: '6px', backgroundColor: 'rgba(15, 23, 42, 0.55)' }}>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                <FileText size={13} color="#38bdf8" /> {receiptItem.nombre_original} ({formatBytes(receiptItem.compressed_size)})
                            </span>
                            <button
                                type="button"
                                onClick={() => { setReceiptItem(null); setAnalysis(null); }}
                                style={{ background: 'none', border: 'none', color: '#f87171', cursor: 'pointer', padding: 0 }}
                                title="Quitar"
                            >
                                <X size={13} />
                            </button>
                        </div>
                    )}
                </div>

                {analyzing && (
                    <div style={{ padding: '0.5rem 0.7rem', borderRadius: '7px', backgroundColor: 'rgba(99, 102, 241, 0.14)', color: '#c7d2fe', fontSize: '0.76rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <Loader2 size={14} className="animate-spin" /> Leyendo comprobante y buscando facturas pendientes...
                    </div>
                )}

                {analysis && !analyzing && (
                    <div style={{
                        padding: '0.55rem 0.7rem',
                        borderRadius: '8px',
                        backgroundColor: analysis.es_nota_credito ? 'rgba(245, 158, 11, 0.12)' : 'rgba(56, 189, 248, 0.1)',
                        border: analysis.es_nota_credito ? '1px solid rgba(245, 158, 11, 0.4)' : '1px solid rgba(56, 189, 248, 0.35)',
                        fontSize: '0.73rem',
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: '0.4rem 0.7rem'
                    }}>
                        <span>Método: <strong>{analysis.metodo_pago}</strong></span>
                        {analysis.monto && <span>Monto: <strong style={{ color: '#34d399' }}>{mc(analysis.monto)}</strong></span>}
                        {analysis.fecha_pago && <span>Fecha: <strong>{formatDateShort(analysis.fecha_pago)}</strong></span>}
                        {analysis.dte_corto && <span>DTE: <strong style={{ color: '#fbbf24' }}>{analysis.dte_corto}</strong></span>}
                        {analysis.referencia_doc && <span>Ref: <strong>{analysis.referencia_doc}</strong></span>}
                        {analysis.ubicacion_sugerida && <span>Estación: <strong style={{ color: '#7dd3fc' }}>{analysis.ubicacion_sugerida}</strong></span>}
                    </div>
                )}

                {analysis && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.35rem' }}>
                            <strong style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                                {loadingPool ? 'Cargando facturas pendientes...' : `COINCIDENCIAS SUGERIDAS (${rankedMatches.length})`}
                            </strong>
                            <div style={{ position: 'relative', flex: '0 1 210px' }}>
                                <Search size={13} style={{ position: 'absolute', left: '0.5rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                                <input
                                    type="text"
                                    className="form-control"
                                    value={manualFilter}
                                    onChange={(e) => setManualFilter(e.target.value)}
                                    placeholder="Buscar otra factura..."
                                    style={{ height: '30px', fontSize: '0.74rem', paddingLeft: '1.65rem' }}
                                />
                            </div>
                        </div>

                        {rankedMatches.length === 0 && filteredExtraRows.length === 0 && !loadingPool && (
                            <div style={{ padding: '0.75rem', borderRadius: '8px', backgroundColor: 'rgba(255,255,255,0.04)', fontSize: '0.75rem', color: 'var(--text-muted)', textAlign: 'center' }}>
                                No se encontraron coincidencias automáticas exactas. Usa el buscador arriba para localizar la factura destino.
                            </div>
                        )}

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', maxHeight: '280px', overflowY: 'auto' }}>
                            {rankedMatches.map(({ row, reasons }) => (
                                <div
                                    key={row.id}
                                    style={{
                                        padding: '0.5rem 0.65rem',
                                        borderRadius: '8px',
                                        backgroundColor: 'rgba(15, 23, 42, 0.6)',
                                        border: '1px solid rgba(56, 189, 248, 0.35)',
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                        alignItems: 'center',
                                        flexWrap: 'wrap',
                                        gap: '0.45rem'
                                    }}
                                >
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.16rem', minWidth: 0, flex: '1 1 220px' }}>
                                        <div style={{ fontSize: '0.78rem', fontWeight: 700 }}>
                                            #{row.id_recordatorio} · {row.descripcion} <span style={{ color: '#7dd3fc' }}>({row.ubicacion})</span>
                                        </div>
                                        <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                                            <span>Vence: <strong style={{ color: '#fbbf24' }}>{formatDateShort(row.vence)}</strong></span>
                                            <span>Saldo: <strong style={{ color: '#f87171' }}>{mc(row.saldo_pendiente ?? row.monto)}</strong></span>
                                            {row.observacion && <span>Ref: {row.observacion}</span>}
                                        </div>
                                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.25rem' }}>
                                            {reasons.map((rs) => (
                                                <span key={rs} style={{ padding: '0.06rem 0.4rem', borderRadius: '8px', fontSize: '0.64rem', fontWeight: 700, backgroundColor: 'rgba(16, 185, 129, 0.2)', color: '#6ee7b7' }}>
                                                    {rs}
                                                </span>
                                            ))}
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        className="btn-primary"
                                        onClick={() => handleChooseRow(row)}
                                        style={{ height: '32px', padding: '0 0.7rem', fontSize: '0.74rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem', flexShrink: 0 }}
                                    >
                                        <ArrowRightCircle size={13} /> Aplicar aquí
                                    </button>
                                </div>
                            ))}

                            {filteredExtraRows.map((row) => (
                                <div
                                    key={row.id}
                                    style={{
                                        padding: '0.45rem 0.65rem',
                                        borderRadius: '8px',
                                        backgroundColor: 'rgba(255,255,255,0.03)',
                                        border: '1px solid rgba(255,255,255,0.1)',
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                        alignItems: 'center',
                                        flexWrap: 'wrap',
                                        gap: '0.4rem'
                                    }}
                                >
                                    <div style={{ fontSize: '0.75rem', flex: '1 1 200px' }}>
                                        <strong>#{row.id_recordatorio}</strong> · {row.descripcion} ({row.ubicacion}) · Saldo <strong>{mc(row.saldo_pendiente ?? row.monto)}</strong> · {row.observacion || '—'}
                                    </div>
                                    <button
                                        type="button"
                                        className="btn-secondary"
                                        onClick={() => handleChooseRow(row)}
                                        style={{ height: '30px', padding: '0 0.65rem', fontSize: '0.72rem', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}
                                    >
                                        <ArrowRightCircle size={12} /> Seleccionar
                                    </button>
                                </div>
                            ))}
                        </div>
                    </div>
                )}
            </div>
        </Modal>
    );
}

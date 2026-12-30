import React, { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import {
    Upload, Sparkles, CheckCircle, AlertTriangle, Trash2, Save,
    Loader2, FileJson, FileText, ArrowRightCircle, X
} from 'lucide-react';
import Modal from './Modal';
import api from '../services/api';
import { useToast } from './Toast';
import { useConfirm } from './ConfirmDialog';
import { compressReceiptFile, formatBytes } from '../utils/receiptCompressor';
import { todayStr, formatDateDMY } from '../utils/date';
import {
    pairDteFiles,
    readFileAsUtf8Text,
    uint8BytesToDataUrl,
    evaluateDueDateWarning
} from '../utils/dteHandoff';

const mc = (val) => `$${Number(val || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const formatDateShort = (iso) => {
    if (!iso) return '—';
    return formatDateDMY(String(iso).slice(0, 10));
};

const normalizeUbic = (s = '') => String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

export default function DteBatchImportModal({
    open,
    onClose,
    ubicaciones = [],
    initialPairs = null,
    onBatchSaved = null,
    onOpenDuplicate = null,
    onApplyCreditNote = null
}) {
    const { addToast } = useToast();
    const { confirm } = useConfirm();

    const [rows, setRows] = useState([]);
    const [dragging, setDragging] = useState(false);
    const [analyzing, setAnalyzing] = useState(false);
    const [progress, setProgress] = useState({ current: 0, total: 0, label: '' });
    const [saving, setSaving] = useState(false);
    const fileInputRef = useRef(null);
    const consumedInitialRef = useRef(null);

    const resolveUbicacionId = useCallback((an) => {
        if (!an) return '';
        if (an.id_ubicacion_sugerida) {
            const hit = ubicaciones.find((u) => Number(u.id) === Number(an.id_ubicacion_sugerida));
            if (hit) return String(hit.id);
        }
        if (an.ubicacion_sugerida) {
            const target = normalizeUbic(an.ubicacion_sugerida);
            const hit = ubicaciones.find((u) => normalizeUbic(u.descripcion) === target);
            if (hit) return String(hit.id);
        }
        return '';
    }, [ubicaciones]);

    const buildAttachmentFromEntry = useCallback(async (entry) => {
        if (!entry) return null;
        // Descriptor pre-descargado desde Mi Correo Corporativo
        if (entry.data_url) {
            return {
                data_url: entry.data_url,
                mime_type: entry.mime_type || 'application/pdf',
                nombre_original: entry.nombre_original || entry.filename || 'comprobante.pdf',
                ancho: entry.ancho || null,
                alto: entry.alto || null,
                compressed_size: entry.compressed_size || entry.size || 0
            };
        }
        if (entry.bytes instanceof Uint8Array) {
            const mime = entry.contentType || 'application/pdf';
            return {
                data_url: uint8BytesToDataUrl(entry.bytes, mime),
                mime_type: mime,
                nombre_original: entry.filename || entry.name || 'comprobante.pdf',
                ancho: null,
                alto: null,
                compressed_size: entry.bytes.length
            };
        }
        // File nativo del navegador
        const comp = await compressReceiptFile(entry);
        return {
            data_url: comp.data_url,
            mime_type: comp.mime_type,
            nombre_original: comp.nombre_original,
            ancho: comp.ancho || null,
            alto: comp.alto || null,
            compressed_size: comp.compressed_size || comp.original_size || 0
        };
    }, []);

    const processPairs = useCallback(async (pairs = []) => {
        if (!Array.isArray(pairs) || pairs.length === 0) return;

        const limited = pairs.slice(0, 25);
        if (pairs.length > 25) {
            addToast('Se procesarán los primeros 25 documentos del lote.', 'warning');
        }

        setAnalyzing(true);
        setProgress({ current: 0, total: limited.length, label: 'Preparando archivos...' });

        try {
            const prepared = [];
            for (let i = 0; i < limited.length; i += 1) {
                const p = limited[i];
                const tempId = `batch_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`;
                let dteJsonText = null;
                let attachment = null;
                let prepError = null;

                try {
                    if (p.jsonEntry) {
                        dteJsonText = await readFileAsUtf8Text(p.jsonEntry);
                    }
                    const mediaEntry = p.pdfEntry || p.imageEntry || null;
                    if (mediaEntry) {
                        attachment = await buildAttachmentFromEntry(mediaEntry);
                    }
                } catch (err) {
                    prepError = err?.message || 'Error leyendo archivo';
                }

                prepared.push({
                    tempId,
                    displayName: p.displayName,
                    hasJson: Boolean(dteJsonText),
                    hasMedia: Boolean(attachment),
                    dteJsonText,
                    attachment,
                    prepError
                });
            }

            // 1. Ruta ultra-rápida en 1 sola llamada HTTP para todos los JSON DTE oficiales (<50 ms total)
            const jsonBatch = prepared.filter((it) => !it.prepError && it.dteJsonText);
            const analysisByTempId = new Map();
            const errorByTempId = new Map();

            if (jsonBatch.length > 0) {
                setProgress({ current: 0, total: limited.length, label: `Leyendo ${jsonBatch.length} JSON DTE oficiales (instantáneo)...` });
                try {
                    const res = await api.post('/operaciones/recordatorios/analizar-dte-json', {
                        items: jsonBatch.map((it) => ({
                            dte_json: it.dteJsonText,
                            nombre_original: it.displayName
                        }))
                    });
                    const resList = res.data?.resultados || [];
                    resList.forEach((r, idx) => {
                        const item = jsonBatch[idx];
                        if (!item) return;
                        if (r.ok && r.analisis) analysisByTempId.set(item.tempId, r.analisis);
                        else errorByTempId.set(item.tempId, r.error || 'JSON DTE inválido');
                    });
                } catch (batchErr) {
                    const msg = batchErr?.response?.data?.message || 'No se pudo procesar el lote JSON DTE';
                    jsonBatch.forEach((it) => errorByTempId.set(it.tempId, msg));
                }
            }

            // 2. Ruta secuencial controlada para PDFs / imágenes sin JSON (evita ráfagas 429)
            const visionBatch = prepared.filter((it) => !it.prepError && !it.dteJsonText && it.attachment?.data_url);
            let doneCount = jsonBatch.length;
            for (let i = 0; i < visionBatch.length; i += 1) {
                const it = visionBatch[i];
                doneCount += 1;
                setProgress({ current: doneCount, total: limited.length, label: `Analizando con IA (${i + 1}/${visionBatch.length}): ${it.displayName}` });
                try {
                    const res = await api.post('/operaciones/recordatorios/analizar-comprobante', {
                        data_url: it.attachment.data_url,
                        nombre_original: it.displayName,
                        contexto: {}
                    });
                    if (res.data?.analisis) {
                        analysisByTempId.set(it.tempId, res.data.analisis);
                    } else {
                        errorByTempId.set(it.tempId, 'Sin campos detectados');
                    }
                } catch (err) {
                    errorByTempId.set(it.tempId, err?.response?.data?.message || 'No se pudo leer con IA');
                }
            }

            // 3. Armar filas editables + detectar duplicados dentro del propio lote (intra-batch)
            const seenDteInBatch = new Set();
            const newRows = prepared.map((it) => {
                if (it.prepError || errorByTempId.has(it.tempId)) {
                    return {
                        tempId: it.tempId,
                        selected: false,
                        status: 'error',
                        errorMsg: it.prepError || errorByTempId.get(it.tempId),
                        displayName: it.displayName,
                        sourceBadge: it.hasJson && it.hasMedia ? 'JSON+PDF' : (it.hasJson ? 'JSON' : 'PDF'),
                        attachment: it.attachment,
                        analisis: null,
                        descripcion: '',
                        id_ubicacion: '',
                        iniciar: todayStr(),
                        monto: '',
                        forma_pago: '',
                        nota: ''
                    };
                }

                const an = analysisByTempId.get(it.tempId);
                const dupKey = an?.dte_corto || an?.referencia_interna || null;
                const isIntraDup = Boolean(dupKey && seenDteInBatch.has(dupKey));
                if (dupKey) seenDteInBatch.add(dupKey);

                const hasDbDup = Array.isArray(an?.posibles_duplicados) && an.posibles_duplicados.length > 0;
                const isNc = Boolean(an?.es_nota_credito);
                const startDate = an?.es_factura_dte
                    ? (an.fecha_vencimiento || an.fecha_emision || todayStr())
                    : (an?.fecha_pago || todayStr());

                return {
                    tempId: it.tempId,
                    selected: !hasDbDup && !isIntraDup && !isNc,
                    status: 'ready',
                    savedId: null,
                    errorMsg: null,
                    isIntraDup,
                    displayName: it.displayName,
                    sourceBadge: it.hasJson && it.hasMedia ? 'JSON+PDF' : (it.hasJson ? 'JSON MH' : 'PDF IA'),
                    attachment: it.attachment,
                    analisis: an,
                    descripcion: String(an?.descripcion_sugerida || an?.beneficiario || an?.concepto || '').trim().slice(0, 30),
                    id_ubicacion: resolveUbicacionId(an),
                    iniciar: startDate,
                    monto: an?.monto ? Number(an.monto).toFixed(2) : '',
                    forma_pago: String(an?.observacion_sugerida || an?.dte_corto || an?.referencia_interna || an?.referencia_doc || '').trim().slice(0, 50),
                    nota: String(an?.nota_comprobante_sugerida || '').slice(0, 255)
                };
            });

            setRows((prev) => [...prev, ...newRows]);
            const readyCount = newRows.filter((r) => r.status === 'ready').length;
            const dupCount = newRows.filter((r) => (r.analisis?.posibles_duplicados?.length || 0) > 0 || r.isIntraDup).length;
            addToast(
                `${readyCount} documento(s) listo(s)${dupCount > 0 ? ` · ${dupCount} posible(s) duplicado(s) desmarcado(s)` : ''}`,
                dupCount > 0 ? 'warning' : 'success'
            );
        } finally {
            setAnalyzing(false);
            setProgress({ current: 0, total: 0, label: '' });
        }
    }, [addToast, buildAttachmentFromEntry, resolveUbicacionId]);

    useEffect(() => {
        if (!open) {
            consumedInitialRef.current = null;
            return;
        }
        if (Array.isArray(initialPairs) && initialPairs.length > 0 && consumedInitialRef.current !== initialPairs) {
            consumedInitialRef.current = initialPairs;
            setRows([]);
            processPairs(initialPairs);
        }
    }, [open, initialPairs, processPairs]);

    const handleFilesSelected = (fileList) => {
        const files = Array.from(fileList || []).filter(Boolean);
        if (files.length === 0) return;
        const pairs = pairDteFiles(files);
        if (pairs.length === 0) {
            addToast('Selecciona archivos .json (DTE MH), .pdf o imágenes válidas.', 'warning');
            return;
        }
        processPairs(pairs);
    };

    const updateRow = (tempId, patch) => {
        setRows((prev) => prev.map((r) => (r.tempId === tempId ? { ...r, ...patch } : r)));
    };

    const removeRow = (tempId) => {
        setRows((prev) => prev.filter((r) => r.tempId !== tempId));
    };

    const summary = useMemo(() => {
        const selectedRows = rows.filter((r) => r.selected && r.status === 'ready');
        const totalSelectedMonto = selectedRows.reduce((acc, r) => acc + (Number(r.monto) || 0), 0);
        const dupRows = rows.filter((r) => (r.analisis?.posibles_duplicados?.length || 0) > 0 || r.isIntraDup).length;
        const ncRows = rows.filter((r) => r.analisis?.es_nota_credito).length;
        const savedRows = rows.filter((r) => r.status === 'saved').length;
        return {
            selectedCount: selectedRows.length,
            totalSelectedMonto,
            dupRows,
            ncRows,
            savedRows
        };
    }, [rows]);

    const handleSaveBatch = async () => {
        const toSave = rows.filter((r) => r.selected && r.status === 'ready');
        if (toSave.length === 0) {
            addToast('Selecciona al menos una fila válida para guardar.', 'warning');
            return;
        }

        const invalid = toSave.find((r) => !String(r.descripcion || '').trim() || !r.id_ubicacion || !r.iniciar || !(Number(r.monto) > 0));
        if (invalid) {
            addToast(`Completa descripción, estación, fecha y monto en "${invalid.displayName}".`, 'warning');
            return;
        }

        const selectedDups = toSave.filter((r) => (r.analisis?.posibles_duplicados?.length || 0) > 0 || r.isIntraDup);
        if (selectedDups.length > 0) {
            const ok = await confirm(
                `Has marcado ${selectedDups.length} documento(s) con alerta de posible duplicado. ¿Deseas guardarlos de todas formas?`,
                { variant: 'danger' }
            );
            if (!ok) return;
        }

        setSaving(true);
        let okCount = 0;
        let failCount = 0;

        for (let i = 0; i < toSave.length; i += 1) {
            const r = toSave[i];
            updateRow(r.tempId, { status: 'saving', errorMsg: null });
            try {
                const an = r.analisis || {};
                const payload = {
                    descripcion: String(r.descripcion).trim().slice(0, 30),
                    id_ubicacion: r.id_ubicacion,
                    iniciar: r.iniciar,
                    activo: true,
                    monto: Number(r.monto),
                    repetir: 1,
                    repetir_desc: 'VEZ',
                    forma_pago: String(r.forma_pago || '').trim().slice(0, 50),
                    pagado: false,
                    comprobantes: r.attachment?.data_url ? [{
                        data_url: r.attachment.data_url,
                        nombre_original: r.attachment.nombre_original,
                        ancho: r.attachment.ancho || null,
                        alto: r.attachment.alto || null,
                        nota: r.nota || null
                    }] : [],
                    pago_detalle: {
                        tipo_operacion: 'CXP',
                        beneficiario: an.beneficiario || an.emisor_nombre || null,
                        referencia_doc: an.referencia_doc || an.dte_corto || null,
                        notas: r.nota || an.notas_sugeridas || null
                    }
                };
                const res = await api.post('/operaciones/recordatorios', payload);
                okCount += 1;
                updateRow(r.tempId, {
                    status: 'saved',
                    selected: false,
                    savedId: res.data?.recordatorio_id || null
                });
            } catch (err) {
                failCount += 1;
                updateRow(r.tempId, {
                    status: 'ready',
                    errorMsg: err?.response?.data?.message || 'Error al guardar'
                });
            }
        }

        setSaving(false);
        if (okCount > 0) {
            addToast(`${okCount} operación(es) guardada(s) correctamente${failCount > 0 ? ` (${failCount} con error)` : ''}.`, failCount > 0 ? 'warning' : 'success');
            if (typeof onBatchSaved === 'function') onBatchSaved();
        } else if (failCount > 0) {
            addToast(`No se pudieron guardar ${failCount} operación(es). Revisa los avisos en cada fila.`, 'error');
        }
    };

    const handleCloseModal = () => {
        if (analyzing || saving) return;
        setRows([]);
        onClose();
    };

    return (
        <Modal open={open} onClose={handleCloseModal} title="Importar Lote de DTEs (JSON MH / PDF)" size="xl">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                {/* Dropzone compacto */}
                <div
                    onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={(e) => {
                        e.preventDefault();
                        setDragging(false);
                        handleFilesSelected(e.dataTransfer?.files);
                    }}
                    style={{
                        padding: '0.75rem 1rem',
                        borderRadius: '10px',
                        border: dragging ? '2px dashed #38bdf8' : '1px dashed rgba(99, 102, 241, 0.45)',
                        backgroundColor: 'rgba(99, 102, 241, 0.07)',
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.65rem'
                    }}
                >
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.18rem', minWidth: 0, flex: '1 1 260px' }}>
                        <span style={{ fontSize: '0.8rem', fontWeight: 800, color: '#c7d2fe', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                            <Sparkles size={14} /> Arrastra o selecciona varios DTEs (.json + .pdf) a la vez
                        </span>
                        <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                            Si subes el par <strong>.json + .pdf</strong> del mismo DTE, se emparejan automáticamente: el JSON se lee en &lt;10 ms (100% exacto) y el PDF queda adjunto.
                        </span>
                    </div>
                    <input
                        ref={fileInputRef}
                        type="file"
                        multiple
                        accept=".json,.pdf,image/*"
                        style={{ display: 'none' }}
                        onChange={(e) => {
                            handleFilesSelected(e.target.files);
                            e.target.value = '';
                        }}
                    />
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                        <button
                            type="button"
                            className="btn-primary"
                            disabled={analyzing || saving}
                            onClick={() => fileInputRef.current?.click()}
                            style={{ height: '36px', padding: '0 0.95rem', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                        >
                            <Upload size={14} /> Agregar Archivos (.json / .pdf)
                        </button>
                        {rows.length > 0 && (
                            <button
                                type="button"
                                className="btn-secondary"
                                disabled={analyzing || saving}
                                onClick={() => setRows([])}
                                style={{ height: '36px', padding: '0 0.75rem', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                            >
                                <X size={14} /> Limpiar
                            </button>
                        )}
                    </div>
                </div>

                {analyzing && (
                    <div style={{
                        padding: '0.5rem 0.75rem',
                        borderRadius: '8px',
                        backgroundColor: 'rgba(56, 189, 248, 0.12)',
                        border: '1px solid rgba(56, 189, 248, 0.35)',
                        color: '#bae6fd',
                        fontSize: '0.78rem',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.5rem'
                    }}>
                        <Loader2 size={15} className="animate-spin" style={{ flexShrink: 0 }} />
                        <span>{progress.label || 'Analizando lote...'}</span>
                    </div>
                )}

                {rows.length > 0 && (
                    <div className="table-responsive" style={{ maxHeight: '430px', overflowY: 'auto', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.08)' }}>
                        <table className="data-table" style={{ width: '100%', minWidth: '1020px', borderCollapse: 'collapse' }}>
                            <thead style={{ position: 'sticky', top: 0, zIndex: 5, backgroundColor: '#1E232A' }}>
                                <tr>
                                    <th style={{ padding: '0.45rem 0.4rem', width: '36px', textAlign: 'center' }}>
                                        <input
                                            type="checkbox"
                                            style={{ width: '16px', height: '16px' }}
                                            checked={rows.some((r) => r.status === 'ready') && rows.filter((r) => r.status === 'ready').every((r) => r.selected)}
                                            onChange={(e) => {
                                                const chk = e.target.checked;
                                                setRows((prev) => prev.map((r) => (r.status === 'ready' ? { ...r, selected: chk } : r)));
                                            }}
                                            title="Seleccionar todos los listos"
                                        />
                                    </th>
                                    <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.72rem', textTransform: 'uppercase', width: '180px' }}>Archivo / Estado</th>
                                    <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.72rem', textTransform: 'uppercase', width: '170px' }}>Estación / Empresa</th>
                                    <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.72rem', textTransform: 'uppercase', width: '175px' }}>Descripción</th>
                                    <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.72rem', textTransform: 'uppercase', width: '132px' }}>Vence</th>
                                    <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.72rem', textTransform: 'uppercase', width: '112px' }}>Monto ($)</th>
                                    <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.72rem', textTransform: 'uppercase', width: '175px' }}>Observación / Ref</th>
                                    <th style={{ padding: '0.45rem 0.4rem', fontSize: '0.72rem', textTransform: 'uppercase', width: '56px', textAlign: 'center' }}>Acc.</th>
                                </tr>
                            </thead>
                            <tbody>
                                {rows.map((r) => {
                                    const an = r.analisis;
                                    const dups = an?.posibles_duplicados || [];
                                    const hasDup = dups.length > 0 || r.isIntraDup;
                                    const isNc = Boolean(an?.es_nota_credito);
                                    const dateWarn = evaluateDueDateWarning({
                                        iniciar: r.iniciar,
                                        fechaEmision: an?.fecha_emision,
                                        pagado: false,
                                        todayIso: todayStr()
                                    });
                                    const disabled = r.status === 'saved' || r.status === 'saving' || r.status === 'error';

                                    return (
                                        <tr
                                            key={r.tempId}
                                            style={{
                                                borderBottom: '1px solid rgba(255,255,255,0.06)',
                                                backgroundColor: r.status === 'saved'
                                                    ? 'rgba(16, 185, 129, 0.08)'
                                                    : hasDup
                                                        ? 'rgba(239, 68, 68, 0.07)'
                                                        : isNc
                                                            ? 'rgba(245, 158, 11, 0.07)'
                                                            : 'transparent'
                                            }}
                                        >
                                            <td style={{ padding: '0.4rem', textAlign: 'center' }}>
                                                {r.status === 'saved' ? (
                                                    <CheckCircle size={16} color="#34d399" />
                                                ) : r.status === 'saving' ? (
                                                    <Loader2 size={15} className="animate-spin" color="#818cf8" />
                                                ) : (
                                                    <input
                                                        type="checkbox"
                                                        style={{ width: '16px', height: '16px' }}
                                                        checked={Boolean(r.selected)}
                                                        disabled={r.status !== 'ready'}
                                                        onChange={(e) => updateRow(r.tempId, { selected: e.target.checked })}
                                                    />
                                                )}
                                            </td>
                                            <td style={{ padding: '0.4rem 0.5rem', fontSize: '0.74rem' }}>
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.28rem', fontWeight: 600 }} title={r.displayName}>
                                                        {r.sourceBadge.includes('JSON') ? <FileJson size={13} color="#34d399" /> : <FileText size={13} color="#f87171" />}
                                                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '140px' }}>{r.displayName}</span>
                                                    </div>
                                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.25rem' }}>
                                                        <span style={{ padding: '0.08rem 0.35rem', borderRadius: '8px', fontSize: '0.64rem', fontWeight: 700, backgroundColor: 'rgba(99, 102, 241, 0.18)', color: '#c7d2fe' }}>
                                                            {r.sourceBadge}
                                                        </span>
                                                        {r.attachment && (
                                                            <span style={{ fontSize: '0.64rem', color: 'var(--text-muted)' }}>
                                                                {formatBytes(r.attachment.compressed_size)}
                                                            </span>
                                                        )}
                                                        {r.status === 'saved' && (
                                                            <span style={{ padding: '0.08rem 0.35rem', borderRadius: '8px', fontSize: '0.64rem', fontWeight: 700, backgroundColor: 'rgba(16, 185, 129, 0.25)', color: '#6ee7b7' }}>
                                                                Guardado #{r.savedId}
                                                            </span>
                                                        )}
                                                    </div>
                                                    {hasDup && (
                                                        <div style={{ fontSize: '0.66rem', color: '#fca5a5', display: 'flex', flexWrap: 'wrap', gap: '0.25rem', alignItems: 'center' }}>
                                                            <AlertTriangle size={11} />
                                                            {dups.length > 0 ? (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => onOpenDuplicate && onOpenDuplicate(dups[0])}
                                                                    style={{ background: 'none', border: 'none', padding: 0, color: '#fca5a5', textDecoration: 'underline', cursor: 'pointer', fontSize: '0.66rem', fontWeight: 700 }}
                                                                >
                                                                    Duplicado #{dups[0].id_recordatorio}
                                                                </button>
                                                            ) : (
                                                                <span>Repetido en este lote</span>
                                                            )}
                                                        </div>
                                                    )}
                                                    {isNc && (
                                                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.25rem', alignItems: 'center', fontSize: '0.66rem', color: '#fde68a' }}>
                                                            <span>⚠️ Nota de Crédito</span>
                                                            {typeof onApplyCreditNote === 'function' && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => onApplyCreditNote({ analysis: an, attachment: r.attachment, displayName: r.displayName })}
                                                                    style={{ background: 'rgba(245, 158, 11, 0.22)', border: '1px solid rgba(245, 158, 11, 0.5)', color: '#fde68a', borderRadius: '6px', padding: '0.08rem 0.35rem', cursor: 'pointer', fontSize: '0.63rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '2px' }}
                                                                >
                                                                    <ArrowRightCircle size={10} /> Aplicar NC
                                                                </button>
                                                            )}
                                                        </div>
                                                    )}
                                                    {r.errorMsg && (
                                                        <span style={{ fontSize: '0.66rem', color: '#f87171' }}>{r.errorMsg}</span>
                                                    )}
                                                </div>
                                            </td>
                                            <td style={{ padding: '0.4rem 0.4rem' }}>
                                                <select
                                                    className="form-control"
                                                    disabled={disabled}
                                                    value={r.id_ubicacion}
                                                    onChange={(e) => updateRow(r.tempId, { id_ubicacion: e.target.value })}
                                                    style={{
                                                        height: '32px',
                                                        fontSize: '0.75rem',
                                                        padding: '0.15rem 0.35rem',
                                                        borderColor: an?.ubicacion_ambigua ? 'rgba(245, 158, 11, 0.7)' : undefined
                                                    }}
                                                >
                                                    <option value="">-- Estación --</option>
                                                    {ubicaciones.map((u) => <option key={u.id} value={u.id}>{u.descripcion}</option>)}
                                                </select>
                                                {an?.ubicacion_ambigua && (
                                                    <div style={{ fontSize: '0.62rem', color: '#fbbf24', marginTop: '0.15rem' }}>Confirmar estación</div>
                                                )}
                                            </td>
                                            <td style={{ padding: '0.4rem 0.4rem' }}>
                                                <input
                                                    type="text"
                                                    maxLength={30}
                                                    disabled={disabled}
                                                    className="form-control"
                                                    value={r.descripcion}
                                                    onChange={(e) => updateRow(r.tempId, { descripcion: e.target.value })}
                                                    style={{ height: '32px', fontSize: '0.76rem', padding: '0.15rem 0.4rem' }}
                                                />
                                            </td>
                                            <td style={{ padding: '0.4rem 0.4rem' }}>
                                                <input
                                                    type="date"
                                                    disabled={disabled}
                                                    className="form-control"
                                                    value={r.iniciar}
                                                    onChange={(e) => updateRow(r.tempId, { iniciar: e.target.value })}
                                                    style={{
                                                        height: '32px',
                                                        fontSize: '0.75rem',
                                                        padding: '0.15rem 0.35rem',
                                                        borderColor: dateWarn ? 'rgba(245, 158, 11, 0.7)' : undefined
                                                    }}
                                                />
                                                {an?.fecha_emision && (
                                                    <div style={{ fontSize: '0.62rem', color: dateWarn ? '#fbbf24' : 'var(--text-muted)', marginTop: '0.15rem' }}>
                                                        Em: {formatDateShort(an.fecha_emision)}
                                                    </div>
                                                )}
                                            </td>
                                            <td style={{ padding: '0.4rem 0.4rem' }}>
                                                <input
                                                    type="number"
                                                    step="0.01"
                                                    disabled={disabled}
                                                    className="form-control"
                                                    value={r.monto}
                                                    onChange={(e) => updateRow(r.tempId, { monto: e.target.value })}
                                                    style={{ height: '32px', fontSize: '0.76rem', padding: '0.15rem 0.4rem', fontWeight: 700, color: 'var(--primary)' }}
                                                />
                                            </td>
                                            <td style={{ padding: '0.4rem 0.4rem' }}>
                                                <input
                                                    type="text"
                                                    maxLength={50}
                                                    disabled={disabled}
                                                    className="form-control"
                                                    value={r.forma_pago}
                                                    onChange={(e) => updateRow(r.tempId, { forma_pago: e.target.value })}
                                                    style={{ height: '32px', fontSize: '0.75rem', padding: '0.15rem 0.4rem' }}
                                                />
                                            </td>
                                            <td style={{ padding: '0.4rem', textAlign: 'center' }}>
                                                <button
                                                    type="button"
                                                    disabled={r.status === 'saving'}
                                                    onClick={() => removeRow(r.tempId)}
                                                    title="Quitar fila"
                                                    style={{ background: 'none', border: 'none', color: '#f87171', cursor: 'pointer', padding: '0.2rem' }}
                                                >
                                                    <Trash2 size={14} />
                                                </button>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}

                {/* Pie de resumen y guardado */}
                <div style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '0.75rem',
                    borderTop: '1px solid var(--border)',
                    paddingTop: '0.75rem'
                }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                        <span>Seleccionados: <strong style={{ color: 'var(--text)' }}>{summary.selectedCount}</strong></span>
                        <span>Total a registrar: <strong style={{ color: '#34d399' }}>{mc(summary.totalSelectedMonto)}</strong></span>
                        {summary.dupRows > 0 && <span style={{ color: '#fca5a5' }}>Duplicados detectados: <strong>{summary.dupRows}</strong></span>}
                        {summary.ncRows > 0 && <span style={{ color: '#fde68a' }}>Notas de Crédito: <strong>{summary.ncRows}</strong></span>}
                        {summary.savedRows > 0 && <span style={{ color: '#6ee7b7' }}>Guardados: <strong>{summary.savedRows}</strong></span>}
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                        <button type="button" className="btn-secondary" disabled={analyzing || saving} onClick={handleCloseModal}>
                            Cerrar
                        </button>
                        <button
                            type="button"
                            className="btn-primary"
                            disabled={analyzing || saving || summary.selectedCount === 0}
                            onClick={handleSaveBatch}
                            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                        >
                            <Save size={15} /> {saving ? 'Guardando lote...' : `Guardar ${summary.selectedCount} Operación(es)`}
                        </button>
                    </div>
                </div>
            </div>
        </Modal>
    );
}

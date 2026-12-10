import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
    BookCheck,
    Calendar,
    CheckCircle2,
    AlertTriangle,
    FileSpreadsheet,
    FileText,
    History,
    RefreshCw,
    Loader2,
    Send
} from 'lucide-react';
import api from '../services/api';
import Modal from './Modal';
import ReportPreviewModal from './ReportPreviewModal';
import { useConfirm } from './ConfirmDialog';
import { useToast } from './Toast';
import { formatCuentaLabel, sortCuentas } from '../utils/cuentaUtils';
import { createPdfDocument, exportJsonToExcel } from '../utils/lazyExport';
import { moneyFmt } from '../utils/format';
import { todayStr, formatDateDMY } from '../utils/date';

function getCuentaId(c) {
    if (!c) return '';
    return String(c.id ?? c.corr ?? '');
}

function getDefaultMonthStart() {
    const today = todayStr();
    return `${today.slice(0, 7)}-01`;
}

export default function CierreContableModal({
    open,
    isOpen,
    onClose,
    cuentas: cuentasProp = null,
    initialCuentaId = '',
    initialFechaDesde = '',
    initialFechaHasta = '',
    onContabilizado = null,
    apiBasePath = '/bancos/cierre-contable'
}) {
    const activeOpen = Boolean(open !== undefined ? open : isOpen);
    const { confirm } = useConfirm();
    const { addToast } = useToast();

    const [activeTab, setActiveTab] = useState('preview');
    const [cuentasLocal, setCuentasLocal] = useState([]);
    const [loadingCuentas, setLoadingCuentas] = useState(false);

    const [cuentaId, setCuentaId] = useState('');
    const [fechaDesde, setFechaDesde] = useState(() => initialFechaDesde || getDefaultMonthStart());
    const [fechaHasta, setFechaHasta] = useState(() => initialFechaHasta || todayStr());
    const [numPartida, setNumPartida] = useState('');

    const [preview, setPreview] = useState(null);
    const [loadingPreview, setLoadingPreview] = useState(false);
    const [asignacionesCodCta, setAsignacionesCodCta] = useState({});
    const [saving, setSaving] = useState(false);

    const [historial, setHistorial] = useState([]);
    const [loadingHistorial, setLoadingHistorial] = useState(false);

    // ReportPreviewModal state
    const [showPdfPreview, setShowPdfPreview] = useState(false);
    const [pdfBlob, setPdfBlob] = useState(null);
    const [pdfTotalPages, setPdfTotalPages] = useState(1);
    const [pdfTitle, setPdfTitle] = useState('Pre-Partida Contable');
    const [pdfSubtitle, setPdfSubtitle] = useState('');
    const [pdfFileName, setPdfFileName] = useState('prepartida_contable.pdf');
    const [generatingPdf, setGeneratingPdf] = useState(false);

    const cuentasDisponibles = useMemo(() => {
        const raw = Array.isArray(cuentasProp) && cuentasProp.length > 0 ? cuentasProp : cuentasLocal;
        return sortCuentas(raw);
    }, [cuentasProp, cuentasLocal]);

    const selectedCuenta = useMemo(() => {
        return cuentasDisponibles.find((c) => getCuentaId(c) === String(cuentaId)) || null;
    }, [cuentasDisponibles, cuentaId]);

    // Cargar cuentas si no se proveyeron por props
    useEffect(() => {
        if (!activeOpen) return;
        if (Array.isArray(cuentasProp) && cuentasProp.length > 0) return;

        let cancelled = false;
        setLoadingCuentas(true);
        api.get('/bancos/cuentas')
            .then((res) => {
                if (cancelled) return;
                const list = Array.isArray(res?.data) ? res.data : (res?.data?.cuentas || []);
                setCuentasLocal(Array.isArray(list) ? list : []);
            })
            .catch((err) => {
                if (!cancelled) {
                    addToast(err?.response?.data?.message || 'Error al cargar cuentas bancarias', 'error');
                }
            })
            .finally(() => {
                if (!cancelled) setLoadingCuentas(false);
            });

        return () => {
            cancelled = true;
        };
    }, [activeOpen, cuentasProp, addToast]);

    // Inicializar filtros al abrir
    useEffect(() => {
        if (!activeOpen) return;
        setActiveTab('preview');
        setNumPartida('');
        setAsignacionesCodCta({});
        if (initialFechaDesde) setFechaDesde(initialFechaDesde);
        if (initialFechaHasta) setFechaHasta(initialFechaHasta);
        if (initialCuentaId) {
            setCuentaId(String(initialCuentaId));
        } else if (!cuentaId && cuentasDisponibles.length > 0) {
            setCuentaId(getCuentaId(cuentasDisponibles[0]));
        }
    }, [activeOpen, initialCuentaId, initialFechaDesde, initialFechaHasta, cuentasDisponibles, cuentaId]);

    const fetchPreview = useCallback(async () => {
        if (!activeOpen || !cuentaId || !fechaDesde || !fechaHasta) return;
        if (fechaDesde > fechaHasta) {
            addToast('La fecha inicial no puede ser mayor que la fecha final', 'warning');
            return;
        }
        setLoadingPreview(true);
        try {
            const res = await api.get(`${apiBasePath}/prepartidas`, {
                params: {
                    cuenta_bancaria_id: cuentaId,
                    fecha_desde: fechaDesde,
                    fecha_hasta: fechaHasta
                }
            });
            setPreview(res?.data || null);
            setAsignacionesCodCta({});
        } catch (err) {
            setPreview(null);
            addToast(err?.response?.data?.message || 'Error al generar vista previa de pre-partida', 'error');
        } finally {
            setLoadingPreview(false);
        }
    }, [activeOpen, apiBasePath, cuentaId, fechaDesde, fechaHasta, addToast]);

    const fetchHistorial = useCallback(async () => {
        if (!activeOpen) return;
        setLoadingHistorial(true);
        try {
            const params = { limit: 50 };
            if (cuentaId) params.cuenta_bancaria_id = cuentaId;
            const res = await api.get(`${apiBasePath}/historial`, { params });
            const items = Array.isArray(res?.data?.items) ? res.data.items : [];
            setHistorial(items);
        } catch (err) {
            addToast(err?.response?.data?.message || 'Error al cargar historial de pre-partidas', 'error');
        } finally {
            setLoadingHistorial(false);
        }
    }, [activeOpen, apiBasePath, cuentaId, addToast]);

    useEffect(() => {
        if (!activeOpen || !cuentaId) return;
        fetchPreview();
    }, [activeOpen, cuentaId, fetchPreview]);

    useEffect(() => {
        if (activeOpen && activeTab === 'historial') {
            fetchHistorial();
        }
    }, [activeOpen, activeTab, fetchHistorial]);

    // Líneas y estado efectivo considerando ediciones inline de cod_cta
    const effectiveState = useMemo(() => {
        if (!preview) {
            return {
                lineas: [],
                movimientos: [],
                movimientosSinCodCta: [],
                totalDebe: 0,
                totalHaber: 0,
                diferencia: 0,
                cuadra: false,
                cuentaSinCodCta: false,
                puedeContabilizar: false
            };
        }

        const effectiveMovimientos = (preview.movimientos || []).map((m) => {
            const override = asignacionesCodCta[m.key];
            const cleanOverride = typeof override === 'string' ? override.trim() : '';
            const effectiveCod = cleanOverride || m.cod_cta || '';
            return {
                ...m,
                cod_cta_efectivo: effectiveCod || null,
                cod_cta_origen_efectivo: cleanOverride ? 'manual' : m.cod_cta_origen,
                falta_cod_cta_efectivo: !effectiveCod
            };
        });

        const movMap = new Map(effectiveMovimientos.map((m) => [m.key, m]));

        const effectiveLineas = (preview.lineas || []).map((line) => {
            if (!line.editable_cod_cta) {
                return {
                    ...line,
                    cod_cta_efectivo: line.cod_cta || null,
                    falta_cod_cta_efectivo: !line.cod_cta
                };
            }
            const mov = movMap.get(line.key);
            const effCod = mov ? mov.cod_cta_efectivo : (line.cod_cta || null);
            return {
                ...line,
                cod_cta_efectivo: effCod,
                cod_cta_origen_efectivo: mov ? mov.cod_cta_origen_efectivo : line.cod_cta_origen,
                falta_cod_cta_efectivo: !effCod
            };
        });

        const missingList = effectiveMovimientos.filter((m) => m.falta_cod_cta_efectivo);
        const totalDebe = Number(preview.total_debe || 0);
        const totalHaber = Number(preview.total_haber || 0);
        const diferencia = Math.round((totalDebe - totalHaber) * 100) / 100;
        const cuadra = Math.abs(diferencia) < 0.01;
        const cuentaSinCodCta = Boolean(preview.cuenta_sin_cod_cta);
        const puedeContabilizar = (
            effectiveMovimientos.length > 0 &&
            cuadra &&
            missingList.length === 0 &&
            !cuentaSinCodCta
        );

        return {
            lineas: effectiveLineas,
            movimientos: effectiveMovimientos,
            movimientosSinCodCta: missingList,
            totalDebe,
            totalHaber,
            diferencia,
            cuadra,
            cuentaSinCodCta,
            puedeContabilizar
        };
    }, [preview, asignacionesCodCta]);

    const handleInlineCodCtaChange = (movKey, value) => {
        setAsignacionesCodCta((prev) => ({
            ...prev,
            [movKey]: value
        }));
    };

    const buildPayloadAsignaciones = () => {
        const result = {};
        for (const m of effectiveState.movimientos) {
            const manual = typeof asignacionesCodCta[m.key] === 'string' ? asignacionesCodCta[m.key].trim() : '';
            if (manual) {
                result[m.key] = manual;
            }
        }
        return result;
    };

    const handleContabilizar = async () => {
        if (saving || !effectiveState.puedeContabilizar || !preview) return;

        const cuentaLabel = preview.cuenta
            ? formatCuentaLabel(preview.cuenta)
            : (selectedCuenta ? formatCuentaLabel(selectedCuenta) : `Cuenta #${cuentaId}`);

        const ok = await confirm(
            `¿Confirmas contabilizar la pre-partida para ${cuentaLabel}?\n` +
            `Período: ${formatDateDMY(preview.fecha_desde)} al ${formatDateDMY(preview.fecha_hasta)}\n` +
            `Movimientos: ${effectiveState.movimientos.length} | Debe/Haber: ${moneyFmt(effectiveState.totalDebe)}`,
            {
                title: 'Contabilizar Lote de Pre-Partida',
                confirmText: 'Sí, Contabilizar',
                cancelText: 'Cancelar'
            }
        );
        if (!ok) return;

        setSaving(true);
        try {
            const payload = {
                cuenta_bancaria_id: Number(cuentaId),
                fecha_desde: preview.fecha_desde,
                fecha_hasta: preview.fecha_hasta,
                num_partida: numPartida.trim() || null,
                asignaciones_cod_cta: buildPayloadAsignaciones()
            };
            const res = await api.post(`${apiBasePath}/contabilizar`, payload);
            const partidaGenerada = res?.data?.prepartida?.num_partida || 'PRE-PARTIDA';
            addToast(`Lote contabilizado correctamente (${partidaGenerada})`, 'success');
            setNumPartida('');
            setAsignacionesCodCta({});
            await fetchPreview();
            if (activeTab === 'historial') {
                await fetchHistorial();
            }
            if (typeof onContabilizado === 'function') {
                onContabilizado(res?.data);
            }
        } catch (err) {
            addToast(err?.response?.data?.message || 'Error al contabilizar el lote', 'error');
        } finally {
            setSaving(false);
        }
    };

    const handleExportExcel = async (customData = null) => {
        const sourceLineas = customData?.lineas || effectiveState.lineas;
        const sourceCuenta = customData?.cuenta || preview?.cuenta;
        const sourceDesde = customData?.fecha_desde || preview?.fecha_desde || fechaDesde;
        const sourceHasta = customData?.fecha_hasta || preview?.fecha_hasta || fechaHasta;
        const sourcePartida = customData?.num_partida || numPartida.trim() || 'BORRADOR';

        if (!sourceLineas || sourceLineas.length === 0) {
            addToast('No hay líneas contables para exportar', 'warning');
            return;
        }

        try {
            const rows = sourceLineas.map((l) => ({
                Partida: sourcePartida,
                Linea: l.line_no,
                Fecha: formatDateDMY(l.fecha),
                Fecha_Aplicado: l.fecha_aplicado ? formatDateDMY(l.fecha_aplicado) : '',
                Origen: l.origen_tipo,
                Documento: l.documento || '',
                Concepto: l.concepto || '',
                Rol: l.rol,
                Cuenta_Contable: l.cod_cta_efectivo ?? l.cod_cta ?? 'SIN CUENTA',
                Debe: Number(l.debe || 0),
                Haber: Number(l.haber || 0)
            }));

            const totDebe = customData?.total_debe ?? effectiveState.totalDebe;
            const totHaber = customData?.total_haber ?? effectiveState.totalHaber;
            rows.push({
                Partida: sourcePartida,
                Linea: '',
                Fecha: '',
                Fecha_Aplicado: '',
                Origen: '',
                Documento: '',
                Concepto: 'TOTALES',
                Rol: '',
                Cuenta_Contable: '',
                Debe: Number(totDebe || 0),
                Haber: Number(totHaber || 0)
            });

            const numCta = (sourceCuenta?.numero || sourceCuenta?.numero_cuenta || cuentaId || 'cta').replace(/[^a-zA-Z0-9_-]/g, '');
            await exportJsonToExcel({
                rows,
                sheetName: 'PrePartida',
                fileName: `PrePartida_${numCta}_${sourceDesde}_${sourceHasta}.xlsx`
            });
            addToast('Pre-partida exportada a Excel', 'success');
        } catch (err) {
            addToast(err?.message || 'No se pudo generar el archivo Excel', 'error');
        }
    };

    const handlePreviewPdf = async (customData = null) => {
        const sourceLineas = customData?.lineas || effectiveState.lineas;
        const sourceCuenta = customData?.cuenta || preview?.cuenta;
        const sourceDesde = customData?.fecha_desde || preview?.fecha_desde || fechaDesde;
        const sourceHasta = customData?.fecha_hasta || preview?.fecha_hasta || fechaHasta;
        const sourcePartida = customData?.num_partida || numPartida.trim() || 'BORRADOR';
        const totDebe = Number(customData?.total_debe ?? effectiveState.totalDebe ?? 0);
        const totHaber = Number(customData?.total_haber ?? effectiveState.totalHaber ?? 0);

        if (!sourceLineas || sourceLineas.length === 0) {
            addToast('No hay líneas contables para previsualizar', 'warning');
            return;
        }

        setGeneratingPdf(true);
        try {
            const { doc, autoTable } = await createPdfDocument({
                orientation: 'portrait',
                unit: 'mm',
                format: 'letter'
            });

            const pageWidth = doc.internal.pageSize.getWidth();
            const pageHeight = doc.internal.pageSize.getHeight();
            const cuentaTitulo = sourceCuenta ? formatCuentaLabel(sourceCuenta) : `Cuenta #${cuentaId}`;

            doc.setFont('helvetica', 'bold');
            doc.setFontSize(13);
            doc.setTextColor(30, 41, 59);
            doc.text('PRE-PARTIDA CONTABLE DE CIERRE BANCARIO', 14, 16);

            doc.setFont('helvetica', 'normal');
            doc.setFontSize(9);
            doc.setTextColor(71, 85, 105);
            doc.text(`Cuenta Bancaria: ${cuentaTitulo}`, 14, 23);
            doc.text(`Cuenta Contable Banco: ${sourceCuenta?.cod_cta || 'SIN CONFIGURAR'}   |   Partida: ${sourcePartida}`, 14, 28);
            doc.text(`Período: ${formatDateDMY(sourceDesde)} al ${formatDateDMY(sourceHasta)}   |   Estado: ${Math.abs(totDebe - totHaber) < 0.01 ? 'CUADRADA' : 'DESCUADRADA'}`, 14, 33);

            doc.setDrawColor(203, 213, 225);
            doc.line(14, 36, pageWidth - 14, 36);

            autoTable(doc, {
                startY: 40,
                head: [['#', 'Fecha', 'Doc.', 'Concepto', 'Rol', 'Cta. Contable', 'Debe', 'Haber']],
                body: [
                    ...sourceLineas.map((l) => [
                        String(l.line_no || ''),
                        formatDateDMY(l.fecha),
                        l.documento || '-',
                        l.concepto || '-',
                        l.rol || '',
                        l.cod_cta_efectivo ?? l.cod_cta ?? 'PENDIENTE',
                        Number(l.debe || 0) > 0 ? moneyFmt(l.debe) : '-',
                        Number(l.haber || 0) > 0 ? moneyFmt(l.haber) : '-'
                    ]),
                    [
                        '',
                        '',
                        '',
                        'TOTALES',
                        '',
                        '',
                        moneyFmt(totDebe),
                        moneyFmt(totHaber)
                    ]
                ],
                theme: 'grid',
                styles: { fontSize: 7.5, cellPadding: 2, overflow: 'linebreak' },
                headStyles: { fillColor: [30, 41, 59], textColor: 255, fontStyle: 'bold', fontSize: 7.5 },
                columnStyles: {
                    0: { cellWidth: 9, halign: 'center' },
                    1: { cellWidth: 20 },
                    2: { cellWidth: 22 },
                    3: { cellWidth: 56 },
                    4: { cellWidth: 24 },
                    5: { cellWidth: 23 },
                    6: { cellWidth: 20, halign: 'right' },
                    7: { cellWidth: 20, halign: 'right' }
                },
                didParseCell(data) {
                    if (data.section === 'body' && data.row.index === sourceLineas.length) {
                        data.cell.styles.fontStyle = 'bold';
                        data.cell.styles.fillColor = [241, 245, 249];
                    }
                }
            });

            const totalPgs = doc.internal.getNumberOfPages();
            for (let i = 1; i <= totalPgs; i += 1) {
                doc.setPage(i);
                doc.setFontSize(8);
                doc.setTextColor(100, 116, 139);
                doc.text(`Página ${i} de ${totalPgs}`, pageWidth - 32, pageHeight - 10);
                doc.text('SIPE Admin — Formato Carta Oficial', 14, pageHeight - 10);
            }

            const blob = doc.output('blob');
            setPdfBlob(blob);
            setPdfTotalPages(totalPgs);
            setPdfTitle(`Pre-Partida Contable (${sourcePartida})`);
            setPdfSubtitle(`${cuentaTitulo} · ${formatDateDMY(sourceDesde)} al ${formatDateDMY(sourceHasta)}`);
            setPdfFileName(`PrePartida_${sourcePartida}_${sourceDesde}_${sourceHasta}.pdf`);
            setShowPdfPreview(true);
        } catch (err) {
            addToast(err?.message || 'Error al generar vista previa PDF', 'error');
        } finally {
            setGeneratingPdf(false);
        }
    };

    const handleExportHistorialItemPdf = (item) => {
        const detalle = item.detalle || {};
        handlePreviewPdf({
            num_partida: item.num_partida,
            cuenta: detalle.cuenta || {
                banco_nombre: item.banco_nombre,
                nombre: item.cuenta_nombre,
                numero: item.cuenta_numero,
                cod_cta: item.cuenta_cod_cta
            },
            fecha_desde: item.fecha_desde,
            fecha_hasta: item.fecha_hasta,
            total_debe: item.total_debe,
            total_haber: item.total_haber,
            lineas: Array.isArray(detalle.lineas) ? detalle.lineas : []
        });
    };

    const handleExportHistorialItemExcel = (item) => {
        const detalle = item.detalle || {};
        handleExportExcel({
            num_partida: item.num_partida,
            cuenta: detalle.cuenta || {
                banco_nombre: item.banco_nombre,
                nombre: item.cuenta_nombre,
                numero: item.cuenta_numero,
                cod_cta: item.cuenta_cod_cta
            },
            fecha_desde: item.fecha_desde,
            fecha_hasta: item.fecha_hasta,
            total_debe: item.total_debe,
            total_haber: item.total_haber,
            lineas: Array.isArray(detalle.lineas) ? detalle.lineas : []
        });
    };

    const hasMissingAccounts = effectiveState.cuentaSinCodCta || effectiveState.movimientosSinCodCta.length > 0;
    const badgeIsOk = effectiveState.cuadra && !hasMissingAccounts && effectiveState.movimientos.length > 0;

    return (
        <>
            <Modal
                open={activeOpen}
                onClose={onClose}
                size="xl"
                title={
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontSize: '1.1rem' }}>
                        <BookCheck size={20} style={{ color: 'var(--primary)' }} />
                        <span>Cierre Contable Asistido — Pre-Partidas Bancarias</span>
                    </span>
                }
                footer={
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', width: '100%', flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                            <button
                                type="button"
                                className="btn-secondary"
                                onClick={() => handleExportExcel()}
                                disabled={loadingPreview || effectiveState.lineas.length === 0}
                                style={{ height: '36px', padding: '0 0.9rem', fontSize: '0.825rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                            >
                                <FileSpreadsheet size={15} />
                                Exportar Excel
                            </button>
                            <button
                                type="button"
                                className="btn-secondary"
                                onClick={() => handlePreviewPdf()}
                                disabled={loadingPreview || generatingPdf || effectiveState.lineas.length === 0}
                                style={{ height: '36px', padding: '0 0.9rem', fontSize: '0.825rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                            >
                                {generatingPdf ? <Loader2 size={15} className="spin" /> : <FileText size={15} />}
                                Vista Previa PDF (Carta)
                            </button>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                            <button
                                type="button"
                                className="btn-secondary"
                                onClick={onClose}
                                style={{ height: '36px', padding: '0 1rem', fontSize: '0.825rem' }}
                            >
                                Cerrar
                            </button>
                            {activeTab === 'preview' && (
                                <button
                                    type="button"
                                    className="btn-primary"
                                    onClick={handleContabilizar}
                                    disabled={saving || loadingPreview || !effectiveState.puedeContabilizar}
                                    style={{ height: '36px', padding: '0 1.15rem', fontSize: '0.825rem', display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}
                                >
                                    {saving ? <Loader2 size={15} className="spin" /> : <Send size={15} />}
                                    Contabilizar Lote
                                </button>
                            )}
                        </div>
                    </div>
                }
            >
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                    {/* Pestañas superiores */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.6rem', flexWrap: 'wrap', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.6rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                            <button
                                type="button"
                                className={activeTab === 'preview' ? 'btn-primary' : 'btn-secondary'}
                                onClick={() => setActiveTab('preview')}
                                style={{ height: '34px', padding: '0 0.9rem', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                            >
                                <BookCheck size={14} />
                                Pre-Partida (Lote)
                            </button>
                            <button
                                type="button"
                                className={activeTab === 'historial' ? 'btn-primary' : 'btn-secondary'}
                                onClick={() => setActiveTab('historial')}
                                style={{ height: '34px', padding: '0 0.9rem', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                            >
                                <History size={14} />
                                Historial de Pre-Partidas
                            </button>
                        </div>

                        {activeTab === 'preview' && preview && (
                            <span
                                style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '0.35rem',
                                    padding: '0.25rem 0.65rem',
                                    borderRadius: '9999px',
                                    fontSize: '0.75rem',
                                    fontWeight: 700,
                                    backgroundColor: badgeIsOk
                                        ? 'rgba(34, 197, 94, 0.16)'
                                        : hasMissingAccounts || !effectiveState.cuadra
                                            ? 'rgba(245, 158, 11, 0.18)'
                                            : 'rgba(148, 163, 184, 0.18)',
                                    color: badgeIsOk
                                        ? '#22c55e'
                                        : hasMissingAccounts || !effectiveState.cuadra
                                            ? '#f59e0b'
                                            : 'var(--text-muted)',
                                    border: `1px solid ${badgeIsOk ? 'rgba(34, 197, 94, 0.35)' : hasMissingAccounts || !effectiveState.cuadra ? 'rgba(245, 158, 11, 0.4)' : 'var(--border-color)'}`
                                }}
                            >
                                {badgeIsOk ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
                                {badgeIsOk
                                    ? 'Cuadrada'
                                    : hasMissingAccounts
                                        ? 'Faltan cuentas contables'
                                        : effectiveState.movimientos.length === 0
                                            ? 'Sin movimientos pendientes'
                                            : 'Descuadrada'}
                            </span>
                        )}
                    </div>

                    {/* Filtros compactos */}
                    <div
                        className="card glass"
                        style={{
                            padding: '0.85rem 1rem',
                            display: 'flex',
                            alignItems: 'flex-end',
                            gap: '0.75rem',
                            flexWrap: 'wrap'
                        }}
                    >
                        <div style={{ flex: '1 1 260px', minWidth: '220px' }}>
                            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '0.25rem' }}>
                                Cuenta Bancaria
                            </label>
                            <select
                                value={cuentaId}
                                onChange={(e) => setCuentaId(e.target.value)}
                                disabled={loadingCuentas}
                                style={{ width: '100%', height: '36px', fontSize: '0.825rem' }}
                            >
                                {cuentasDisponibles.length === 0 && (
                                    <option value="">{loadingCuentas ? 'Cargando cuentas...' : 'Sin cuentas disponibles'}</option>
                                )}
                                {cuentasDisponibles.map((c) => {
                                    const id = getCuentaId(c);
                                    return (
                                        <option key={id} value={id}>
                                            {formatCuentaLabel(c)}
                                        </option>
                                    );
                                })}
                            </select>
                        </div>

                        <div style={{ width: '148px' }}>
                            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '0.25rem' }}>
                                Desde
                            </label>
                            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                                <Calendar size={14} style={{ position: 'absolute', left: '0.55rem', color: 'var(--text-muted)', pointerEvents: 'none' }} />
                                <input
                                    type="date"
                                    value={fechaDesde}
                                    onChange={(e) => setFechaDesde(e.target.value)}
                                    style={{ width: '100%', height: '36px', fontSize: '0.825rem', paddingLeft: '1.9rem' }}
                                />
                            </div>
                        </div>

                        <div style={{ width: '148px' }}>
                            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '0.25rem' }}>
                                Hasta
                            </label>
                            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                                <Calendar size={14} style={{ position: 'absolute', left: '0.55rem', color: 'var(--text-muted)', pointerEvents: 'none' }} />
                                <input
                                    type="date"
                                    value={fechaHasta}
                                    onChange={(e) => setFechaHasta(e.target.value)}
                                    style={{ width: '100%', height: '36px', fontSize: '0.825rem', paddingLeft: '1.9rem' }}
                                />
                            </div>
                        </div>

                        {activeTab === 'preview' && (
                            <div style={{ width: '180px' }}>
                                <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '0.25rem' }}>
                                    N° Partida (opcional)
                                </label>
                                <input
                                    type="text"
                                    value={numPartida}
                                    onChange={(e) => setNumPartida(e.target.value)}
                                    placeholder="Auto PP-YYYYMMDD-NNN"
                                    maxLength={50}
                                    style={{ width: '100%', height: '36px', fontSize: '0.825rem' }}
                                />
                            </div>
                        )}

                        <button
                            type="button"
                            className="btn-primary"
                            onClick={activeTab === 'preview' ? fetchPreview : fetchHistorial}
                            disabled={loadingPreview || loadingHistorial || !cuentaId}
                            style={{ height: '36px', padding: '0 1.1rem', fontSize: '0.825rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                        >
                            {(loadingPreview || loadingHistorial) ? <Loader2 size={15} className="spin" /> : <RefreshCw size={15} />}
                            {activeTab === 'preview' ? 'Calcular Pre-Partida' : 'Actualizar Historial'}
                        </button>
                    </div>

                    {activeTab === 'preview' ? (
                        <>
                            {/* Resumen numérico compacto */}
                            {preview && (
                                <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                                    <div className="card glass" style={{ flex: '1 1 160px', padding: '0.65rem 0.9rem' }}>
                                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Cta. Contable Banco</div>
                                        <div style={{ fontSize: '0.95rem', fontWeight: 700, color: preview.cuenta?.cod_cta ? 'var(--text)' : '#f59e0b' }}>
                                            {preview.cuenta?.cod_cta || 'SIN CONFIGURAR'}
                                        </div>
                                    </div>
                                    <div className="card glass" style={{ flex: '1 1 140px', padding: '0.65rem 0.9rem' }}>
                                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Movimientos</div>
                                        <div style={{ fontSize: '0.95rem', fontWeight: 700 }}>
                                            {effectiveState.movimientos.length} <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 500 }}>({effectiveState.lineas.length} líneas)</span>
                                        </div>
                                    </div>
                                    <div className="card glass" style={{ flex: '1 1 150px', padding: '0.65rem 0.9rem' }}>
                                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Total Debe</div>
                                        <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#22c55e' }}>{moneyFmt(effectiveState.totalDebe)}</div>
                                    </div>
                                    <div className="card glass" style={{ flex: '1 1 150px', padding: '0.65rem 0.9rem' }}>
                                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Total Haber</div>
                                        <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#60a5fa' }}>{moneyFmt(effectiveState.totalHaber)}</div>
                                    </div>
                                    <div className="card glass" style={{ flex: '1 1 150px', padding: '0.65rem 0.9rem' }}>
                                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Faltan Cuentas</div>
                                        <div style={{ fontSize: '0.95rem', fontWeight: 700, color: effectiveState.movimientosSinCodCta.length > 0 ? '#f59e0b' : '#22c55e' }}>
                                            {effectiveState.movimientosSinCodCta.length}
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* Aviso de cuenta bancaria sin cod_cta o movimientos sin cod_cta */}
                            {preview && (effectiveState.cuentaSinCodCta || effectiveState.movimientosSinCodCta.length > 0) && (
                                <div
                                    style={{
                                        padding: '0.6rem 0.9rem',
                                        borderRadius: '8px',
                                        backgroundColor: 'rgba(245, 158, 11, 0.12)',
                                        border: '1px solid rgba(245, 158, 11, 0.35)',
                                        color: '#fbbf24',
                                        fontSize: '0.8rem',
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: '0.5rem'
                                    }}
                                >
                                    <AlertTriangle size={16} style={{ flexShrink: 0 }} />
                                    <span>
                                        {effectiveState.cuentaSinCodCta
                                            ? 'La cuenta bancaria no tiene configurada su cuenta contable (cod_cta). '
                                            : ''}
                                        {effectiveState.movimientosSinCodCta.length > 0
                                            ? `Hay ${effectiveState.movimientosSinCodCta.length} movimiento(s) sin cuenta contable de contrapartida. Completa los campos resaltados en la tabla para habilitar la contabilización.`
                                            : ''}
                                    </span>
                                </div>
                            )}

                            {/* Tabla de líneas Debe / Haber */}
                            <div className="card glass table-responsive" style={{ maxHeight: '360px', overflowY: 'auto' }}>
                                <table style={{ width: '100%', minWidth: '820px', borderCollapse: 'collapse' }}>
                                    <thead>
                                        <tr style={{ borderBottom: '1px solid var(--border-color)' }}>
                                            <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'center', width: '42px' }}>#</th>
                                            <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'left', width: '92px' }}>Fecha</th>
                                            <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'left', width: '105px' }}>Documento</th>
                                            <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'left' }}>Concepto</th>
                                            <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'center', width: '112px' }}>Rol</th>
                                            <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'left', width: '185px' }}>Cta. Contable</th>
                                            <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'right', width: '105px' }}>Debe</th>
                                            <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'right', width: '105px' }}>Haber</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {loadingPreview ? (
                                            <tr>
                                                <td colSpan={8} style={{ padding: '1.5rem', textAlign: 'center', fontSize: '0.825rem', color: 'var(--text-muted)' }}>
                                                    Calculando líneas contables...
                                                </td>
                                            </tr>
                                        ) : effectiveState.lineas.length === 0 ? (
                                            <tr>
                                                <td colSpan={8} style={{ padding: '1.5rem', textAlign: 'center', fontSize: '0.825rem', color: 'var(--text-muted)' }}>
                                                    No existen movimientos conciliados sin contabilizar en este rango de fechas.
                                                </td>
                                            </tr>
                                        ) : (
                                            effectiveState.lineas.map((line) => {
                                                const isMissing = line.falta_cod_cta_efectivo;
                                                const inlineVal = line.editable_cod_cta
                                                    ? (asignacionesCodCta[line.key] ?? line.cod_cta ?? '')
                                                    : (line.cod_cta || '');

                                                return (
                                                    <tr
                                                        key={`${line.line_no}-${line.key}-${line.rol}`}
                                                        style={{
                                                            borderBottom: '1px solid var(--border-color)',
                                                            backgroundColor: isMissing ? 'rgba(245, 158, 11, 0.06)' : 'transparent'
                                                        }}
                                                    >
                                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                                                            {line.line_no}
                                                        </td>
                                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', whiteSpace: 'nowrap' }}>
                                                            {formatDateDMY(line.fecha)}
                                                        </td>
                                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', whiteSpace: 'nowrap' }}>
                                                            {line.documento || '-'}
                                                        </td>
                                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem' }}>
                                                            <div>{line.concepto || '-'}</div>
                                                            {line.sugerencia_fuente && (
                                                                <div style={{ fontSize: '0.7rem', color: '#60a5fa' }}>
                                                                    Sugerencia: {line.sugerencia_fuente}
                                                                </div>
                                                            )}
                                                        </td>
                                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'center' }}>
                                                            <span
                                                                style={{
                                                                    fontSize: '0.72rem',
                                                                    padding: '0.15rem 0.45rem',
                                                                    borderRadius: '9999px',
                                                                    fontWeight: 600,
                                                                    backgroundColor: line.rol === 'BANCO' ? 'rgba(59, 130, 246, 0.15)' : 'rgba(148, 163, 184, 0.16)',
                                                                    color: line.rol === 'BANCO' ? '#93c5fd' : 'var(--text)'
                                                                }}
                                                            >
                                                                {line.rol}
                                                            </span>
                                                        </td>
                                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem' }}>
                                                            {line.editable_cod_cta ? (
                                                                <input
                                                                    type="text"
                                                                    value={inlineVal}
                                                                    onChange={(e) => handleInlineCodCtaChange(line.key, e.target.value)}
                                                                    placeholder="Completar cod_cta..."
                                                                    maxLength={50}
                                                                    style={{
                                                                        width: '165px',
                                                                        height: '30px',
                                                                        fontSize: '0.8rem',
                                                                        padding: '0 0.5rem',
                                                                        border: isMissing ? '1px solid #f59e0b' : '1px solid var(--border-color)'
                                                                    }}
                                                                />
                                                            ) : (
                                                                <span style={{ fontWeight: 600, color: line.cod_cta ? 'var(--text)' : '#f59e0b' }}>
                                                                    {line.cod_cta || 'SIN CUENTA'}
                                                                </span>
                                                            )}
                                                        </td>
                                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', fontWeight: Number(line.debe) > 0 ? 600 : 400 }}>
                                                            {Number(line.debe) > 0 ? moneyFmt(line.debe) : '-'}
                                                        </td>
                                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', fontWeight: Number(line.haber) > 0 ? 600 : 400 }}>
                                                            {Number(line.haber) > 0 ? moneyFmt(line.haber) : '-'}
                                                        </td>
                                                    </tr>
                                                );
                                            })
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </>
                    ) : (
                        /* Historial de Pre-Partidas */
                        <div className="card glass table-responsive" style={{ maxHeight: '420px', overflowY: 'auto' }}>
                            <table style={{ width: '100%', minWidth: '820px', borderCollapse: 'collapse' }}>
                                <thead>
                                    <tr style={{ borderBottom: '1px solid var(--border-color)' }}>
                                        <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'left' }}>N° Partida</th>
                                        <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'left' }}>Cuenta</th>
                                        <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'left' }}>Período</th>
                                        <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'center' }}>Movs</th>
                                        <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'right' }}>Debe</th>
                                        <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'right' }}>Haber</th>
                                        <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'center' }}>Estado</th>
                                        <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'right' }}>Acciones</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {loadingHistorial ? (
                                        <tr>
                                            <td colSpan={8} style={{ padding: '1.5rem', textAlign: 'center', fontSize: '0.825rem', color: 'var(--text-muted)' }}>
                                                Cargando historial...
                                            </td>
                                        </tr>
                                    ) : historial.length === 0 ? (
                                        <tr>
                                            <td colSpan={8} style={{ padding: '1.5rem', textAlign: 'center', fontSize: '0.825rem', color: 'var(--text-muted)' }}>
                                                No hay pre-partidas contabilizadas registradas.
                                            </td>
                                        </tr>
                                    ) : (
                                        historial.map((h) => (
                                            <tr key={h.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', fontWeight: 700 }}>{h.num_partida}</td>
                                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem' }}>
                                                    {`[${h.banco_nombre || 'BANCO'}] ${h.cuenta_nombre || ''} - (${h.cuenta_numero || ''})`}
                                                </td>
                                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', whiteSpace: 'nowrap' }}>
                                                    {formatDateDMY(h.fecha_desde)} - {formatDateDMY(h.fecha_hasta)}
                                                </td>
                                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'center' }}>{h.total_movimientos}</td>
                                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right' }}>{moneyFmt(h.total_debe)}</td>
                                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right' }}>{moneyFmt(h.total_haber)}</td>
                                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'center' }}>
                                                    <span
                                                        style={{
                                                            fontSize: '0.72rem',
                                                            padding: '0.15rem 0.45rem',
                                                            borderRadius: '9999px',
                                                            fontWeight: 600,
                                                            backgroundColor: 'rgba(34, 197, 94, 0.16)',
                                                            color: '#22c55e'
                                                        }}
                                                    >
                                                        {h.estado}
                                                    </span>
                                                </td>
                                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', whiteSpace: 'nowrap' }}>
                                                    <button
                                                        type="button"
                                                        className="btn-secondary"
                                                        onClick={() => handleExportHistorialItemExcel(h)}
                                                        title="Exportar a Excel"
                                                        style={{ height: '28px', padding: '0 0.55rem', fontSize: '0.75rem', marginRight: '0.35rem' }}
                                                    >
                                                        <FileSpreadsheet size={13} />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="btn-secondary"
                                                        onClick={() => handleExportHistorialItemPdf(h)}
                                                        title="Vista Previa PDF"
                                                        style={{ height: '28px', padding: '0 0.55rem', fontSize: '0.75rem' }}
                                                    >
                                                        <FileText size={13} />
                                                    </button>
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            </Modal>

            <ReportPreviewModal
                isOpen={showPdfPreview}
                onClose={() => setShowPdfPreview(false)}
                title={pdfTitle}
                subtitle={pdfSubtitle}
                badge="CIERRE CONTABLE"
                icon={BookCheck}
                pdfSource={pdfBlob}
                fileName={pdfFileName}
                totalPages={pdfTotalPages}
                footerInfo="Pre-Partida Contable SIPE Admin — Formato Carta Oficial (215.9 x 279.4 mm)"
            />
        </>
    );
}

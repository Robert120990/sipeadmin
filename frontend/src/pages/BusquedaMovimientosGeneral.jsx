import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
    Search, FileSpreadsheet, Printer, RotateCcw, Paperclip,
    ChevronLeft, ChevronRight, CheckCircle2, Clock, Building2
} from 'lucide-react';
import api from '../services/api';
import { useToast } from '../components/Toast';
import ReportPreviewModal from '../components/ReportPreviewModal';
import ReceiptViewerModal from '../components/ReceiptViewerModal';
import { loadXlsx, loadJsPdf } from '../utils/lazyExport';
import { formatCuentaLabel, sortCuentas } from '../utils/cuentaUtils';
import { moneyFmt } from '../utils/format';
import { sanitizeSpreadsheetRows } from '../utils/exportSanitizer';

const TIPO_OPTIONS = [
    { value: 'TODOS', label: 'Todos los tipos' },
    { value: 'REMESA', label: 'Remesa' },
    { value: 'NOTA_CARGO', label: 'Nota de Cargo' },
    { value: 'NOTA_ABONO', label: 'Nota de Abono' },
    { value: 'CHEQUE', label: 'Cheque' },
    { value: 'TRANSFERENCIA', label: 'Transferencia' },
    { value: 'ABONOS', label: 'Solo Abonos (+)' },
    { value: 'CARGOS', label: 'Solo Cargos (-)' }
];

const ESTADO_OPTIONS = [
    { value: 'TODOS', label: 'Todos los estados' },
    { value: 'CONCILIADOS', label: 'Aplicados / Conciliados' },
    { value: 'EN_TRANSITO', label: 'En Tránsito' }
];

export default function BusquedaMovimientosGeneral() {
    const { addToast } = useToast();

    const [cuentas, setCuentas] = useState([]);
    const [loadingCuentas, setLoadingCuentas] = useState(true);

    // Filtros (estilo sistema antiguo ampliado)
    const [fechaExacta, setFechaExacta] = useState('');
    const [desde, setDesde] = useState('');
    const [hasta, setHasta] = useState('');
    const [concepto, setConcepto] = useState('');
    const [cuentaTexto, setCuentaTexto] = useState('');
    const [cuentaId, setCuentaId] = useState('');
    const [monto, setMonto] = useState('');
    const [referencia, setReferencia] = useState('');
    const [tipo, setTipo] = useState('TODOS');
    const [estado, setEstado] = useState('TODOS');
    const [page, setPage] = useState(1);
    const [limit, setLimit] = useState(150);

    // Resultados
    const [items, setItems] = useState([]);
    const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 150, totalPages: 1 });
    const [totals, setTotals] = useState({ total_registros: 0, total_cargos: 0, total_abonos: 0, total_monto: 0 });
    const [loading, setLoading] = useState(false);
    const [exporting, setExporting] = useState(false);

    // Comprobantes modal
    const [viewerOpen, setViewerOpen] = useState(false);
    const [viewerReceipts, setViewerReceipts] = useState([]);
    const [viewerTitle, setViewerTitle] = useState('Comprobantes del Movimiento');

    // Vista previa PDF Carta (ReportPreviewModal)
    const [showPreviewModal, setShowPreviewModal] = useState(false);
    const [previewPdfBlob, setPreviewPdfBlob] = useState(null);
    const [previewTotalPages, setPreviewTotalPages] = useState(1);
    const [previewSubtitle, setPreviewSubtitle] = useState('');

    const filtersRef = useRef({});
    filtersRef.current = { fechaExacta, desde, hasta, concepto, cuentaTexto, cuentaId, monto, referencia, tipo, estado, page, limit };

    const sortedCuentas = useMemo(() => sortCuentas(cuentas), [cuentas]);

    useEffect(() => {
        let cancelled = false;
        api.get('/bancos/cuentas')
            .then((res) => {
                if (!cancelled) setCuentas(Array.isArray(res.data) ? res.data : (res.data?.data || []));
            })
            .catch(() => {
                if (!cancelled) setCuentas([]);
            })
            .finally(() => {
                if (!cancelled) setLoadingCuentas(false);
            });
        return () => { cancelled = true; };
    }, []);

    const buildQueryParams = useCallback((overrides = {}) => {
        const cur = { ...filtersRef.current, ...overrides };
        const params = {
            tipo: cur.tipo || 'TODOS',
            estado: cur.estado || 'TODOS',
            page: cur.page || 1,
            limit: cur.limit || 150
        };
        if (cur.fechaExacta) {
            params.fecha = cur.fechaExacta;
        } else {
            if (cur.desde) params.desde = cur.desde;
            if (cur.hasta) params.hasta = cur.hasta;
        }
        if (String(cur.concepto || '').trim()) params.concepto = String(cur.concepto).trim();
        if (String(cur.cuentaTexto || '').trim()) params.cuenta = String(cur.cuentaTexto).trim();
        if (cur.cuentaId) params.cuenta_bancaria_id = cur.cuentaId;
        if (String(cur.monto || '').trim()) params.monto = String(cur.monto).trim();
        if (String(cur.referencia || '').trim()) params.referencia = String(cur.referencia).trim();
        if (overrides.export_all) params.export_all = 'true';
        return params;
    }, []);

    const runSearch = useCallback(async (overrides = {}) => {
        const cur = { ...filtersRef.current, ...overrides };
        if (!cur.fechaExacta && cur.desde && cur.hasta && cur.desde > cur.hasta) {
            addToast('La fecha "Desde" no puede ser mayor que "Hasta".', 'warning');
            return;
        }
        setLoading(true);
        try {
            const params = buildQueryParams(overrides);
            const res = await api.get('/bancos/movimientos/busqueda-general', { params });
            setItems(Array.isArray(res.data?.items) ? res.data.items : []);
            setPagination(res.data?.pagination || { total: 0, page: 1, limit: cur.limit || 150, totalPages: 1 });
            setTotals(res.data?.totals || { total_registros: 0, total_cargos: 0, total_abonos: 0, total_monto: 0 });
        } catch (err) {
            addToast(err.response?.data?.message || 'Error al buscar movimientos bancarios', 'error');
        } finally {
            setLoading(false);
        }
    }, [addToast, buildQueryParams]);

    useEffect(() => {
        runSearch({ page: 1 });
    }, [runSearch]);

    const handleSubmit = (e) => {
        e.preventDefault();
        setPage(1);
        runSearch({ page: 1 });
    };

    const handleReset = () => {
        setFechaExacta('');
        setDesde('');
        setHasta('');
        setConcepto('');
        setCuentaTexto('');
        setCuentaId('');
        setMonto('');
        setReferencia('');
        setTipo('TODOS');
        setEstado('TODOS');
        setPage(1);
        runSearch({
            fechaExacta: '',
            desde: '',
            hasta: '',
            concepto: '',
            cuentaTexto: '',
            cuentaId: '',
            monto: '',
            referencia: '',
            tipo: 'TODOS',
            estado: 'TODOS',
            page: 1
        });
    };

    const handleOpenReceipts = async (row) => {
        try {
            const res = await api.get(`/bancos/movimientos/${row.id}/comprobantes`);
            const list = Array.isArray(res.data) ? res.data : (res.data?.comprobantes || []);
            if (list.length > 0) {
                setViewerReceipts(list);
            } else if (row.comprobante_url) {
                setViewerReceipts([{ url: row.comprobante_url, nombre: row.referencia || `Movimiento #${row.id}` }]);
            } else {
                addToast('Este movimiento no tiene comprobantes adjuntos.', 'info');
                return;
            }
            setViewerTitle(`Comprobantes · ${row.concepto || row.referencia || `#${row.id}`}`);
            setViewerOpen(true);
        } catch {
            if (row.comprobante_url) {
                setViewerReceipts([{ url: row.comprobante_url, nombre: row.referencia || `Movimiento #${row.id}` }]);
                setViewerTitle(`Comprobantes · ${row.concepto || `#${row.id}`}`);
                setViewerOpen(true);
            } else {
                addToast('No se pudieron cargar los comprobantes.', 'error');
            }
        }
    };

    const handleExportExcel = async () => {
        if (exporting) return;
        setExporting(true);
        try {
            const res = await api.get('/bancos/movimientos/busqueda-general', {
                params: buildQueryParams({ export_all: true })
            });
            const exportItems = Array.isArray(res.data?.items) ? res.data.items : items;
            if (!exportItems.length) {
                addToast('No hay movimientos para exportar.', 'warning');
                return;
            }
            const XLSX = await loadXlsx();
            const rows = sanitizeSpreadsheetRows(exportItems.map((r) => ({
                Fecha: r.fecha || '',
                Tipo: r.tipo_movimiento || r.direccion,
                Banco: r.banco_nombre || '',
                Cuenta: r.numero_cuenta || '',
                'Nombre Cuenta': r.cuenta_nombre || '',
                Concepto: r.concepto || '',
                Referencia: r.referencia || '',
                Abono: r.abono || 0,
                Cargo: r.cargo || 0,
                Monto: r.monto || 0,
                Aplicada: r.fecha_aplicado || 'En tránsito'
            })));
            const ws = XLSX.utils.json_to_sheet(rows);
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, 'Movimientos');
            XLSX.writeFile(wb, `busqueda_movimientos_general_${new Date().toISOString().slice(0, 10)}.xlsx`);
            addToast(`Excel exportado (${exportItems.length} registros)`, 'success');
        } catch (err) {
            addToast(err.response?.data?.message || 'Error al exportar Excel', 'error');
        } finally {
            setExporting(false);
        }
    };

    const handlePreviewPdf = async () => {
        if (exporting) return;
        setExporting(true);
        try {
            const res = await api.get('/bancos/movimientos/busqueda-general', {
                params: buildQueryParams({ export_all: true })
            });
            const exportItems = Array.isArray(res.data?.items) ? res.data.items : items;
            const exportTotals = res.data?.totals || totals;
            if (!exportItems.length) {
                addToast('No hay movimientos para generar el PDF.', 'warning');
                return;
            }
            const { jsPDF, autoTable } = await loadJsPdf();
            const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'letter' });

            const filterSummary = [
                fechaExacta ? `Fecha: ${fechaExacta}` : (desde || hasta ? `Rango: ${desde || '...'} a ${hasta || '...'}` : 'Todas las fechas'),
                concepto ? `Concepto: ${concepto}` : null,
                cuentaTexto ? `Cuenta: ${cuentaTexto}` : null,
                monto ? `Monto: $${monto}` : null,
                tipo !== 'TODOS' ? `Tipo: ${tipo}` : null
            ].filter(Boolean).join(' · ');

            doc.setFontSize(13);
            doc.setFont('helvetica', 'bold');
            doc.text('SIPE ADMIN — BÚSQUEDA GENERAL DE MOVIMIENTOS BANCARIOS', 12, 13);
            doc.setFontSize(8.5);
            doc.setFont('helvetica', 'normal');
            doc.text(filterSummary, 12, 18.5);
            doc.text(
                `Registros: ${exportItems.length}  |  Abonos: ${moneyFmt(exportTotals.total_abonos)}  |  Cargos: ${moneyFmt(exportTotals.total_cargos)}`,
                12,
                23.5
            );

            autoTable(doc, {
                startY: 27,
                margin: { left: 10, right: 10, bottom: 12 },
                styles: { fontSize: 7.5, cellPadding: 1.8 },
                headStyles: { fillColor: [30, 64, 175], textColor: 255, fontStyle: 'bold' },
                head: [['FECHA', 'TIPO', 'CUENTA', 'CONCEPTO', 'REFERENCIA', 'MONTO', 'APLICADA']],
                body: exportItems.map((r) => [
                    r.fecha || '—',
                    r.tipo_movimiento || r.direccion,
                    `${r.numero_cuenta}${r.banco_nombre ? ` (${r.banco_nombre})` : ''}`,
                    r.concepto || '—',
                    r.referencia || '—',
                    `${r.direccion === 'CARGO' ? '-' : '+'}${moneyFmt(r.monto)}`,
                    r.fecha_aplicado || 'En tránsito'
                ]),
                columnStyles: {
                    0: { cellWidth: 20 },
                    1: { cellWidth: 24 },
                    2: { cellWidth: 46 },
                    3: { cellWidth: 96 },
                    4: { cellWidth: 28 },
                    5: { cellWidth: 24, halign: 'right' },
                    6: { cellWidth: 22 }
                }
            });

            const totalPages = doc.internal.getNumberOfPages();
            setPreviewPdfBlob(doc.output('blob'));
            setPreviewTotalPages(totalPages);
            setPreviewSubtitle(filterSummary);
            setShowPreviewModal(true);
        } catch (err) {
            addToast(err.response?.data?.message || 'Error al generar vista previa PDF', 'error');
        } finally {
            setExporting(false);
        }
    };

    const handlePageChange = (nextPage) => {
        if (nextPage < 1 || nextPage > pagination.totalPages || nextPage === page) return;
        setPage(nextPage);
        runSearch({ page: nextPage });
    };

    const netTotal = useMemo(() => Number(totals.total_abonos || 0) - Number(totals.total_cargos || 0), [totals]);

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {/* Header compacto */}
            <div className="page-header" style={{ marginBottom: '0.25rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                    <Search size={21} color="var(--primary)" />
                    <div>
                        <h1 style={{ fontSize: '1.2rem', margin: 0, lineHeight: 1.2 }}>Búsqueda General de Movimientos</h1>
                        <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                            Consulta unificada en todas las cuentas bancarias por fecha, concepto, cuenta, referencia o monto
                        </span>
                    </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                    <button
                        type="button"
                        onClick={handleExportExcel}
                        disabled={exporting || loading}
                        className="btn-secondary"
                        style={{ height: '36px', padding: '0 0.85rem', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                    >
                        <FileSpreadsheet size={15} color="#10b981" />
                        <span>Excel</span>
                    </button>
                    <button
                        type="button"
                        onClick={handlePreviewPdf}
                        disabled={exporting || loading}
                        className="btn-secondary"
                        style={{ height: '36px', padding: '0 0.85rem', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                    >
                        <Printer size={15} color="var(--primary)" />
                        <span>Vista Previa PDF</span>
                    </button>
                </div>
            </div>

            {/* Panel de Filtros Compacto */}
            <form onSubmit={handleSubmit} className="card glass" style={{ padding: '0.9rem 1.1rem', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: '0.55rem', flexWrap: 'wrap' }}>
                    <div style={{ width: '138px' }}>
                        <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.2rem', textTransform: 'uppercase' }}>
                            Fecha Exacta
                        </label>
                        <input
                            type="date"
                            value={fechaExacta}
                            onChange={(e) => {
                                setFechaExacta(e.target.value);
                                if (e.target.value) {
                                    setDesde('');
                                    setHasta('');
                                }
                            }}
                            style={{ width: '100%', height: '36px', fontSize: '0.82rem', padding: '0 0.5rem', borderRadius: '6px', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)' }}
                        />
                    </div>

                    <div style={{ flex: '2 1 210px', minWidth: '180px' }}>
                        <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.2rem', textTransform: 'uppercase' }}>
                            Concepto / Detalle
                        </label>
                        <input
                            type="text"
                            value={concepto}
                            onChange={(e) => setConcepto(e.target.value)}
                            placeholder="Ej. REMESA CLIENTE, TOMZA, PAGO..."
                            style={{ width: '100%', height: '36px', fontSize: '0.82rem', padding: '0 0.65rem', borderRadius: '6px', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)' }}
                        />
                    </div>

                    <div style={{ flex: '1 1 155px', minWidth: '135px' }}>
                        <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.2rem', textTransform: 'uppercase' }}>
                            Cuenta (texto / #)
                        </label>
                        <input
                            type="text"
                            value={cuentaTexto}
                            onChange={(e) => setCuentaTexto(e.target.value)}
                            placeholder="Número, nombre o banco"
                            style={{ width: '100%', height: '36px', fontSize: '0.82rem', padding: '0 0.6rem', borderRadius: '6px', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)' }}
                        />
                    </div>

                    <div style={{ width: '122px' }}>
                        <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.2rem', textTransform: 'uppercase' }}>
                            Monto ($)
                        </label>
                        <input
                            type="text"
                            inputMode="decimal"
                            value={monto}
                            onChange={(e) => setMonto(e.target.value)}
                            placeholder="Ej. 465.00"
                            style={{ width: '100%', height: '36px', fontSize: '0.82rem', padding: '0 0.55rem', textAlign: 'right', borderRadius: '6px', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)' }}
                        />
                    </div>

                    <div style={{ width: '128px' }}>
                        <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.2rem', textTransform: 'uppercase' }}>
                            Referencia
                        </label>
                        <input
                            type="text"
                            value={referencia}
                            onChange={(e) => setReferencia(e.target.value)}
                            placeholder="# Doc / Ref"
                            style={{ width: '100%', height: '36px', fontSize: '0.82rem', padding: '0 0.55rem', borderRadius: '6px', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)' }}
                        />
                    </div>

                    <div style={{ display: 'inline-flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                        <button
                            type="submit"
                            disabled={loading}
                            className="btn-primary"
                            style={{ height: '36px', padding: '0 1.15rem', fontSize: '0.82rem', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                        >
                            <Search size={14} />
                            <span>{loading ? 'Buscando...' : 'Realizar Búsqueda'}</span>
                        </button>
                        <button
                            type="button"
                            onClick={handleReset}
                            className="btn-secondary"
                            style={{ height: '36px', padding: '0 0.75rem', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                            title="Limpiar filtros"
                        >
                            <RotateCcw size={14} />
                            <span>Limpiar</span>
                        </button>
                    </div>
                </div>

                {/* Segunda fila opcional: Rango de fechas, Selector de Cuenta, Tipo y Estado */}
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: '0.55rem', flexWrap: 'wrap', paddingTop: '0.45rem', borderTop: '1px solid var(--border)' }}>
                    <div style={{ width: '136px' }}>
                        <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '0.15rem' }}>
                            Desde (rango)
                        </label>
                        <input
                            type="date"
                            value={desde}
                            onChange={(e) => {
                                setDesde(e.target.value);
                                if (e.target.value) setFechaExacta('');
                            }}
                            style={{ width: '100%', height: '34px', fontSize: '0.8rem', padding: '0 0.45rem', borderRadius: '6px', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)' }}
                        />
                    </div>

                    <div style={{ width: '136px' }}>
                        <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '0.15rem' }}>
                            Hasta (rango)
                        </label>
                        <input
                            type="date"
                            value={hasta}
                            onChange={(e) => {
                                setHasta(e.target.value);
                                if (e.target.value) setFechaExacta('');
                            }}
                            style={{ width: '100%', height: '34px', fontSize: '0.8rem', padding: '0 0.45rem', borderRadius: '6px', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)' }}
                        />
                    </div>

                    <div style={{ flex: '1 1 240px', minWidth: '200px' }}>
                        <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '0.15rem' }}>
                            Filtrar Cuenta Específica
                        </label>
                        <select
                            value={cuentaId}
                            disabled={loadingCuentas}
                            onChange={(e) => setCuentaId(e.target.value)}
                            style={{ width: '100%', height: '34px', fontSize: '0.8rem', padding: '0 0.5rem', borderRadius: '6px', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)' }}
                        >
                            <option value="">Todas las cuentas ({sortedCuentas.length})</option>
                            {sortedCuentas.map((c) => (
                                <option key={c.id} value={c.id}>
                                    {formatCuentaLabel(c)}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div style={{ width: '148px' }}>
                        <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '0.15rem' }}>
                            Tipo de Movimiento
                        </label>
                        <select
                            value={tipo}
                            onChange={(e) => setTipo(e.target.value)}
                            style={{ width: '100%', height: '34px', fontSize: '0.8rem', padding: '0 0.45rem', borderRadius: '6px', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)' }}
                        >
                            {TIPO_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>{opt.label}</option>
                            ))}
                        </select>
                    </div>

                    <div style={{ width: '150px' }}>
                        <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '0.15rem' }}>
                            Conciliación
                        </label>
                        <select
                            value={estado}
                            onChange={(e) => setEstado(e.target.value)}
                            style={{ width: '100%', height: '34px', fontSize: '0.8rem', padding: '0 0.45rem', borderRadius: '6px', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)' }}
                        >
                            {ESTADO_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>{opt.label}</option>
                            ))}
                        </select>
                    </div>
                </div>
            </form>

            {/* Resumen compacto */}
            <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
                <div className="card glass" style={{ flex: '1 1 160px', padding: '0.65rem 0.9rem' }}>
                    <div style={{ fontSize: '0.7rem', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: 700 }}>Movimientos Encontrados</div>
                    <div style={{ fontSize: '1.15rem', fontWeight: 700 }}>{totals.total_registros.toLocaleString('en-US')}</div>
                </div>
                <div className="card glass" style={{ flex: '1 1 160px', padding: '0.65rem 0.9rem' }}>
                    <div style={{ fontSize: '0.7rem', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: 700 }}>Total Abonos / Remesas</div>
                    <div style={{ fontSize: '1.15rem', fontWeight: 700, color: '#10b981' }}>{moneyFmt(totals.total_abonos)}</div>
                </div>
                <div className="card glass" style={{ flex: '1 1 160px', padding: '0.65rem 0.9rem' }}>
                    <div style={{ fontSize: '0.7rem', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: 700 }}>Total Cargos / Pagos</div>
                    <div style={{ fontSize: '1.15rem', fontWeight: 700, color: '#ef4444' }}>{moneyFmt(totals.total_cargos)}</div>
                </div>
                <div className="card glass" style={{ flex: '1 1 160px', padding: '0.65rem 0.9rem' }}>
                    <div style={{ fontSize: '0.7rem', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: 700 }}>Diferencia Neta</div>
                    <div style={{ fontSize: '1.15rem', fontWeight: 700, color: netTotal >= 0 ? 'var(--primary)' : '#f59e0b' }}>{moneyFmt(netTotal)}</div>
                </div>
            </div>

            {/* Tabla de resultados */}
            <div className="card glass table-responsive" style={{ padding: 0 }}>
                <table style={{ width: '100%', minWidth: '980px', borderCollapse: 'collapse' }}>
                    <thead>
                        <tr style={{ background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border)' }}>
                            <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'left', width: '94px' }}>Fecha</th>
                            <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'left', width: '115px' }}>Tipo</th>
                            <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'left', width: '215px' }}>Cuenta</th>
                            <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'left' }}>Concepto</th>
                            <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'left', width: '125px' }}>Referencia</th>
                            <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'right', width: '115px' }}>Monto</th>
                            <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'center', width: '108px' }}>Aplicada</th>
                            <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'center', width: '60px' }}>Doc.</th>
                        </tr>
                    </thead>
                    <tbody>
                        {loading ? (
                            <tr>
                                <td colSpan={8} style={{ padding: '2rem', textAlign: 'center', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                                    Buscando movimientos en todas las cuentas...
                                </td>
                            </tr>
                        ) : items.length === 0 ? (
                            <tr>
                                <td colSpan={8} style={{ padding: '2rem', textAlign: 'center', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                                    No se encontraron movimientos con los filtros seleccionados.
                                </td>
                            </tr>
                        ) : (
                            items.map((row) => {
                                const isCargo = row.direccion === 'CARGO';
                                return (
                                    <tr key={row.id} style={{ borderBottom: '1px solid var(--border)' }}>
                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', whiteSpace: 'nowrap' }}>{row.fecha || '—'}</td>
                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', whiteSpace: 'nowrap' }}>
                                            <span style={{
                                                fontSize: '0.72rem',
                                                padding: '0.15rem 0.45rem',
                                                borderRadius: '999px',
                                                fontWeight: 700,
                                                background: isCargo ? 'rgba(239, 68, 68, 0.14)' : 'rgba(16, 185, 129, 0.14)',
                                                color: isCargo ? '#ef4444' : '#10b981'
                                            }}>
                                                {row.tipo_movimiento}
                                            </span>
                                        </td>
                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem' }}>
                                            <div style={{ fontWeight: 700, fontFamily: 'monospace', fontSize: '0.78rem' }}>{row.numero_cuenta || '—'}</div>
                                            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                                                <Building2 size={11} style={{ flexShrink: 0 }} />
                                                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '185px' }} title={`${row.banco_nombre} - ${row.cuenta_nombre}`}>
                                                    {row.banco_nombre ? `[${row.banco_nombre}] ` : ''}{row.cuenta_nombre}
                                                </span>
                                            </div>
                                        </td>
                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', wordBreak: 'break-word' }}>
                                            {row.concepto || '—'}
                                        </td>
                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', fontFamily: 'monospace', whiteSpace: 'nowrap' }}>
                                            {row.referencia || '—'}
                                        </td>
                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', fontWeight: 700, whiteSpace: 'nowrap', color: isCargo ? '#ef4444' : '#10b981' }}>
                                            {isCargo ? '-' : '+'}{moneyFmt(row.monto)}
                                        </td>
                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'center', whiteSpace: 'nowrap' }}>
                                            {row.fecha_aplicado ? (
                                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', fontSize: '0.74rem', color: '#10b981', fontWeight: 600 }}>
                                                    <CheckCircle2 size={12} />
                                                    {row.fecha_aplicado}
                                                </span>
                                            ) : (
                                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', fontSize: '0.72rem', padding: '0.12rem 0.42rem', borderRadius: '999px', background: 'rgba(245,158,11,0.14)', color: '#d97706', fontWeight: 600 }}>
                                                    <Clock size={11} />
                                                    Tránsito
                                                </span>
                                            )}
                                        </td>
                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'center' }}>
                                            {row.comprobantes_count > 0 ? (
                                                <button
                                                    type="button"
                                                    onClick={() => handleOpenReceipts(row)}
                                                    className="icon-btn"
                                                    title={`Ver ${row.comprobantes_count} comprobante(s)`}
                                                    style={{ color: 'var(--primary)' }}
                                                >
                                                    <Paperclip size={14} />
                                                </button>
                                            ) : (
                                                <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>—</span>
                                            )}
                                        </td>
                                    </tr>
                                );
                            })
                        )}
                    </tbody>
                </table>
            </div>

            {/* Paginación */}
            {pagination.total > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', fontSize: '0.8rem' }}>
                    <span style={{ color: 'var(--text-muted)' }}>
                        Mostrando {items.length} de {pagination.total.toLocaleString('en-US')} registros (Página {pagination.page} de {pagination.totalPages})
                    </span>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                        <select
                            value={limit}
                            onChange={(e) => {
                                const nextLimit = Number(e.target.value) || 150;
                                setLimit(nextLimit);
                                setPage(1);
                                runSearch({ page: 1, limit: nextLimit });
                            }}
                            style={{ height: '32px', fontSize: '0.78rem', padding: '0 0.45rem', borderRadius: '6px', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)' }}
                        >
                            <option value={100}>100 / pág</option>
                            <option value={150}>150 / pág</option>
                            <option value={300}>300 / pág</option>
                            <option value={500}>500 / pág</option>
                        </select>
                        <button
                            type="button"
                            disabled={page <= 1 || loading}
                            onClick={() => handlePageChange(page - 1)}
                            className="btn-secondary"
                            style={{ height: '32px', padding: '0 0.6rem', display: 'inline-flex', alignItems: 'center' }}
                        >
                            <ChevronLeft size={14} />
                        </button>
                        <button
                            type="button"
                            disabled={page >= pagination.totalPages || loading}
                            onClick={() => handlePageChange(page + 1)}
                            className="btn-secondary"
                            style={{ height: '32px', padding: '0 0.6rem', display: 'inline-flex', alignItems: 'center' }}
                        >
                            <ChevronRight size={14} />
                        </button>
                    </div>
                </div>
            )}

            <ReceiptViewerModal
                open={viewerOpen}
                onClose={() => setViewerOpen(false)}
                comprobantes={viewerReceipts}
                initialIndex={0}
                title={viewerTitle}
            />

            <ReportPreviewModal
                isOpen={showPreviewModal}
                onClose={() => setShowPreviewModal(false)}
                pdfSource={previewPdfBlob}
                title="Búsqueda General de Movimientos Bancarios"
                subtitle={previewSubtitle}
                badge={`${totals.total_registros} registros`}
                totalPages={previewTotalPages}
                fileName={`busqueda_movimientos_general_${new Date().toISOString().slice(0, 10)}.pdf`}
            />
        </div>
    );
}

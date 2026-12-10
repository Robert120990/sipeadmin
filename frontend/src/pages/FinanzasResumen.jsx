import React, { useState } from 'react';
import { BarChart3, Landmark, DollarSign, Calendar, TrendingDown, Clock, AlertTriangle, FileSpreadsheet, Printer, CheckCircle2, RefreshCw } from 'lucide-react';
import { loadXlsx, loadJsPdf } from '../utils/lazyExport';
import { useToast } from '../components/Toast';
import api from '../services/api';
import { formatCurrency } from '../utils/loanCalculations';
import { todayStr } from '../utils/date';
import { useCachedApi, invalidateCachedApi } from '../hooks/useCachedApi';
import ReportPreviewModal from '../components/ReportPreviewModal';

export default function FinanzasResumen() {
    const { addToast } = useToast();

    // Report preview state
    const [previewModalOpen, setPreviewModalOpen] = useState(false);
    const [pdfSource, setPdfSource] = useState(null);
    const [totalPages, setTotalPages] = useState(1);
    const [previewFileName, setPreviewFileName] = useState('');

    const {
        data,
        loading,
        refetch: refetchResumen
    } = useCachedApi(
        'finanzas:resumen',
        async ({ signal }) => {
            const res = await api.get('/finanzas/resumen', { signal });
            return res.data;
        },
        {
            ttl: 60_000,
            onError: () => {
                addToast('Error al cargar resumen financiero', 'error');
            }
        }
    );

    const handleRefreshResumen = () => {
        invalidateCachedApi('finanzas:resumen');
        refetchResumen().catch(() => {});
    };

    // Export to Excel
    const exportToExcel = async () => {
        if (!data) return;
        const { XLSX } = await loadXlsx();
        const wsData = (data.prestamos_activos || []).map(p => ({
            'Préstamo': p.numero_prestamo,
            'Descripción': p.descripcion,
            'Empresa': p.empresa_nombre,
            'Banco': p.banco_nombre || 'N/A',
            'Cuota Periódica': p.cuota_efectiva || p.cuota_calculada,
            'Frecuencia': p.frecuencia_pago || 'mensual',
            'Saldo Actual': p.saldo_actual,
            'Monto Original': p.monto_original,
            'Último Pago': p.ultimo_pago ? p.ultimo_pago.split('T')[0] : 'Sin pagos'
        }));
        const ws = XLSX.utils.json_to_sheet(wsData);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Resumen_Deuda");
        XLSX.writeFile(wb, `Resumen_Finanzas_${todayStr()}.xlsx`);
        addToast('Archivo Excel descargado', 'success');
    };

    // Export to PDF con ReportPreviewModal
    const handlePreviewPDF = async () => {
        const prestamos = data?.prestamos_activos || [];
        if (!data || prestamos.length === 0) {
            addToast('No hay préstamos para exportar', 'warning');
            return;
        }

        const { jsPDF, autoTable } = await loadJsPdf();
        // Carta vertical completo (Letter portrait: 215.9 x 279.4 mm)
        const doc = new jsPDF({
            orientation: 'portrait',
            unit: 'mm',
            format: 'letter'
        });

        const pageWidth = doc.internal.pageSize.getWidth();
        const pageHeight = doc.internal.pageSize.getHeight();

        // Encabezado
        doc.setFontSize(14);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(30, 41, 59);
        doc.text('RESUMEN DE DEUDA Y COMPROMISOS FINANCIEROS', 14, 15);

        doc.setFontSize(8.5);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(100, 116, 139);
        doc.text(`Saldo Deudor Total: ${formatCurrency(data.kpi?.saldo_total_pendiente || 0)}  |  Generado: ${new Date().toLocaleDateString('es-SV')} ${new Date().toLocaleTimeString('es-SV')}`, 14, 21);

        const columns = ['Préstamo', 'Empresa', 'Banco', 'Cuota', 'Saldo Pendiente'];
        const rows = prestamos.map(p => [
            p.numero_prestamo,
            p.empresa_nombre,
            p.banco_nombre || 'N/A',
            formatCurrency(p.cuota_efectiva || p.cuota_calculada),
            formatCurrency(p.saldo_actual)
        ]);

        autoTable(doc, {
            head: [columns],
            body: rows,
            startY: 26,
            theme: 'striped',
            styles: { fontSize: 8.5, cellPadding: 2.5 },
            columnStyles: {
                0: { fontStyle: 'bold' },
                3: { halign: 'right' },
                4: { halign: 'right', fontStyle: 'bold' }
            },
            headStyles: { fillColor: [37, 99, 235], textColor: [255, 255, 255] },
            margin: { left: 14, right: 14, bottom: 15 }
        });

        const pagesCount = doc.internal.getNumberOfPages();
        for (let i = 1; i <= pagesCount; i++) {
            doc.setPage(i);
            doc.setFontSize(7.5);
            doc.setTextColor(148, 163, 184);
            doc.text(`Página ${i} de ${pagesCount}`, pageWidth - 14, pageHeight - 8, { align: 'right' });
            doc.text('SIPEOFI - Sistema de Información de Estaciones', 14, pageHeight - 8);
        }

        const blob = doc.output('blob');
        setPdfSource(blob);
        setTotalPages(pagesCount);
        setPreviewFileName(`Resumen_Finanzas_${todayStr()}.pdf`);
        setPreviewModalOpen(true);
    };

    if (loading) {
        return (
            <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                Cargando resumen financiero...
            </div>
        );
    }

    const kpi = data?.kpi || {};
    const tesoreria = data?.tesoreria || null;
    const proximosVencimientos = data?.proximos_vencimientos || [];
    const porEmpresa = data?.por_empresa || [];
    const porBanco = data?.por_banco || [];
    const prestamosActivos = data?.prestamos_activos || [];

    const totalSaldoEmpresas = porEmpresa.reduce((a, b) => a + (b.saldo_deudor || 0), 0) || 1;
    const totalSaldoBancos = porBanco.reduce((a, b) => a + (b.saldo_deudor || 0), 0) || 1;

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {/* Page Header */}
            <div className="page-header" style={{ marginBottom: '0.75rem' }}>
                <div>
                    <h1 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '1.25rem', margin: 0 }}>
                        <BarChart3 size={22} color="var(--primary)" /> Resumen y Vencimientos Financieros
                    </h1>
                    <p style={{ color: 'var(--text-muted)', fontSize: '0.8rem', margin: '0.2rem 0 0 0' }}>
                        Monitoreo consolidado de pasivos financieros, tesorería bancaria, vencimientos 30d y distribución por empresa y banco acreedor.
                    </p>
                </div>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <button onClick={handleRefreshResumen} className="btn-secondary" style={{ height: '36px', padding: '0 0.85rem', fontSize: '0.825rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                        <RefreshCw size={15} /> Actualizar
                    </button>
                    <button onClick={exportToExcel} disabled={prestamosActivos.length === 0} className="btn-secondary" style={{ height: '36px', padding: '0 1rem', fontSize: '0.825rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                        <FileSpreadsheet size={16} /> Excel
                    </button>
                    <button onClick={handlePreviewPDF} disabled={prestamosActivos.length === 0} className="btn-secondary" style={{ height: '36px', padding: '0 1rem', fontSize: '0.825rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                        <Printer size={16} /> Vista Previa / PDF
                    </button>
                </div>
            </div>

            {/* KPI Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem', marginBottom: '1.5rem' }}>
                <div className="card glass" style={{ padding: '1.25rem' }}>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '0.25rem' }}>Total Deuda Vigente</div>
                    <div style={{ fontSize: '1.4rem', fontWeight: 800, color: '#f87171' }}>{formatCurrency(kpi.saldo_total_pendiente)}</div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                        De {formatCurrency(kpi.total_monto_contratado)} contratados
                    </div>
                </div>

                <div className="card glass" style={{ padding: '1.25rem' }}>
                    <div style={{ fontSize: '0.8rem', color: 'var(--accent, #10b981)', textTransform: 'uppercase', marginBottom: '0.25rem' }}>Capital Ya Amortizado</div>
                    <div style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--accent, #10b981)' }}>{formatCurrency(kpi.total_capital_amortizado)}</div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                        {kpi.total_monto_contratado > 0 ? `${((kpi.total_capital_amortizado / kpi.total_monto_contratado) * 100).toFixed(1)}% del total` : '0%'}
                    </div>
                </div>

                <div className="card glass" style={{ padding: '1.25rem' }}>
                    <div style={{ fontSize: '0.8rem', color: 'var(--primary)', textTransform: 'uppercase', marginBottom: '0.25rem' }}>Flujo de Cuotas Mensual</div>
                    <div style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--primary)' }}>{formatCurrency(kpi.cuota_mensual_total)}</div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                        Compromiso corriente de pago
                    </div>
                </div>

                <div className="card glass" style={{ padding: '1.25rem' }}>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '0.25rem' }}>Estado de Préstamos</div>
                    <div style={{ fontSize: '1.3rem', fontWeight: 700 }}>
                        {kpi.prestamos_activos || 0} Activos / {kpi.prestamos_pagados || 0} Pagados
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                        {kpi.total_prestamos || 0} registrados en total
                    </div>
                </div>
            </div>

            {/* Middle Grid: Debt by Company & Debt by Bank */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', gap: '1.5rem', marginBottom: '1.5rem' }}>
                {/* By Company */}
                <div className="card glass" style={{ padding: '1.5rem' }}>
                    <h3 style={{ margin: '0 0 1rem 0', fontSize: '1.05rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <Landmark size={20} color="var(--primary)" /> Distribución de Deuda por Empresa
                    </h3>

                    {porEmpresa.length === 0 ? (
                        <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>No hay deuda activa registrada por empresa.</p>
                    ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                            {porEmpresa.map(emp => {
                                const pct = Math.round((emp.saldo_deudor / totalSaldoEmpresas) * 100);
                                return (
                                    <div key={emp.id}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.35rem', fontSize: '0.85rem' }}>
                                            <span style={{ fontWeight: 600 }}>{emp.empresa_nombre} ({emp.empresa_codigo})</span>
                                            <span style={{ fontWeight: 700, color: '#f87171' }}>{formatCurrency(emp.saldo_deudor)} ({pct}%)</span>
                                        </div>
                                        <div style={{ width: '100%', height: '8px', background: 'rgba(255,255,255,0.08)', borderRadius: '4px', overflow: 'hidden' }}>
                                            <div style={{ width: `${pct}%`, height: '100%', background: 'var(--primary)', borderRadius: '4px' }}></div>
                                        </div>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                                            <span>{emp.cantidad_prestamos} préstamo(s)</span>
                                            <span>Contratado: {formatCurrency(emp.monto_original)}</span>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>

                {/* By Bank */}
                <div className="card glass" style={{ padding: '1.5rem' }}>
                    <h3 style={{ margin: '0 0 1rem 0', fontSize: '1.05rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <DollarSign size={20} color="var(--accent, #10b981)" /> Exposición Crediticia por Banco Acreedor
                    </h3>

                    {porBanco.length === 0 ? (
                        <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>No hay deuda activa registrada por banco.</p>
                    ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                            {porBanco.map((b, idx) => {
                                const pct = Math.round((b.saldo_deudor / totalSaldoBancos) * 100);
                                return (
                                    <div key={idx}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.35rem', fontSize: '0.85rem' }}>
                                            <span style={{ fontWeight: 600 }}>{b.banco_nombre}</span>
                                            <span style={{ fontWeight: 700, color: '#f87171' }}>{formatCurrency(b.saldo_deudor)} ({pct}%)</span>
                                        </div>
                                        <div style={{ width: '100%', height: '8px', background: 'rgba(255,255,255,0.08)', borderRadius: '4px', overflow: 'hidden' }}>
                                            <div style={{ width: `${pct}%`, height: '100%', background: '#10b981', borderRadius: '4px' }}></div>
                                        </div>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                                            <span>{b.cantidad_prestamos} crédito(s)</span>
                                            <span>Contratado: {formatCurrency(b.monto_original)}</span>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            </div>

            {/* Active Loans & Commitments */}
            <div className="card glass table-responsive" style={{ padding: '1rem 1.25rem' }}>
                <h3 style={{ margin: '0 0 0.75rem 0', fontSize: '1rem' }}>
                    Detalle de Compromisos Crediticios Activos
                </h3>

                <table style={{ minWidth: '950px', width: '100%', fontSize: '0.8rem', borderCollapse: 'collapse' }}>
                    <thead>
                        <tr style={{ borderBottom: '1px solid var(--border)', textAlign: 'left', color: 'var(--text-muted)', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                            <th style={{ padding: '0.45rem 0.5rem' }}>N° Préstamo</th>
                            <th style={{ padding: '0.45rem 0.5rem' }}>Descripción</th>
                            <th style={{ padding: '0.45rem 0.5rem' }}>Empresa</th>
                            <th style={{ padding: '0.45rem 0.5rem' }}>Banco</th>
                            <th style={{ padding: '0.45rem 0.5rem' }}>Cuota Periódica</th>
                            <th style={{ padding: '0.45rem 0.5rem' }}>Saldo Restante</th>
                            <th style={{ padding: '0.45rem 0.5rem' }}>Último Pago Registrado</th>
                        </tr>
                    </thead>
                    <tbody>
                        {prestamosActivos.length === 0 ? (
                            <tr>
                                <td colSpan="7" style={{ padding: '1.25rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                                    No hay préstamos activos registrados.
                                </td>
                            </tr>
                        ) : (
                            prestamosActivos.map(p => (
                                <tr key={p.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                                    <td style={{ padding: '0.45rem 0.5rem', fontWeight: 700, color: 'var(--primary)' }}>{p.numero_prestamo}</td>
                                    <td style={{ padding: '0.45rem 0.5rem' }}>{p.descripcion}</td>
                                    <td style={{ padding: '0.45rem 0.5rem' }}>{p.empresa_nombre}</td>
                                    <td style={{ padding: '0.45rem 0.5rem' }}>{p.banco_nombre || 'Sin banco'}</td>
                                    <td style={{ padding: '0.45rem 0.5rem', fontWeight: 600 }}>
                                        {formatCurrency(p.cuota_efectiva || p.cuota_calculada)}
                                        <span style={{ display: 'block', fontSize: '0.7rem', color: 'var(--text-muted)', textTransform: 'capitalize' }}>
                                            {p.frecuencia_pago || 'mensual'}
                                        </span>
                                    </td>
                                    <td style={{ padding: '0.45rem 0.5rem', fontWeight: 700, color: '#f87171' }}>{formatCurrency(p.saldo_actual)}</td>
                                    <td style={{ padding: '0.45rem 0.5rem' }}>{p.ultimo_pago ? (p.ultimo_pago).split('T')[0] : 'Sin pagos aún'}</td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>

            {/* Tesorería Bancaria & Próximos Vencimientos 30 días */}
            {tesoreria && (
                <div className="card glass" style={{ padding: '1rem 1.25rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.75rem' }}>
                        <h3 style={{ margin: 0, fontSize: '1rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                            <Calendar size={18} color="var(--primary)" /> Cobertura Bancaria y Agenda de Vencimientos (30 días)
                        </h3>
                        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', fontSize: '0.78rem' }}>
                            <span>Liquidez Bancos: <strong style={{ color: (tesoreria.liquidez_bancos_usd || 0) < 0 ? '#ef4444' : '#10b981' }}>{formatCurrency(tesoreria.liquidez_bancos_usd || 0)}</strong></span>
                            <span>Cheques en Tránsito: <strong style={{ color: '#f59e0b' }}>{formatCurrency(tesoreria.cheques_en_transito_usd || 0)}</strong></span>
                            {(tesoreria.cheques_vencidos_180d_count || 0) > 0 && (
                                <span style={{ color: '#ef4444', fontWeight: 700 }}>
                                    ⚠ {tesoreria.cheques_vencidos_180d_count} cheque(s) &gt;180d ({formatCurrency(tesoreria.cheques_vencidos_180d_usd || 0)})
                                </span>
                            )}
                            {(tesoreria.reaperturas_pendientes || 0) > 0 && (
                                <span style={{ color: '#f59e0b', fontWeight: 600 }}>
                                    {tesoreria.reaperturas_pendientes} reapertura(s) pendiente(s)
                                </span>
                            )}
                        </div>
                    </div>

                    {proximosVencimientos.length === 0 ? (
                        <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                            No hay vencimientos programados en los próximos 30 días.
                        </p>
                    ) : (
                        <div className="table-responsive">
                            <table style={{ minWidth: '800px', width: '100%', fontSize: '0.8rem', borderCollapse: 'collapse' }}>
                                <thead>
                                    <tr style={{ borderBottom: '1px solid var(--border)', textAlign: 'left', color: 'var(--text-muted)', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                                        <th style={{ padding: '0.45rem 0.5rem' }}>Fecha</th>
                                        <th style={{ padding: '0.45rem 0.5rem' }}>Origen</th>
                                        <th style={{ padding: '0.45rem 0.5rem' }}>Empresa / Sede</th>
                                        <th style={{ padding: '0.45rem 0.5rem' }}>Descripción</th>
                                        <th style={{ padding: '0.45rem 0.5rem', textAlign: 'right' }}>Monto ($)</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {proximosVencimientos.map((v, idx) => (
                                        <tr key={idx} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                                            <td style={{ padding: '0.45rem 0.5rem', fontWeight: 600 }}>
                                                {v.fecha}
                                                {v.vencido && (
                                                    <span style={{ marginLeft: '0.4rem', fontSize: '0.68rem', color: '#ef4444', fontWeight: 700 }}>[VENCIDO]</span>
                                                )}
                                            </td>
                                            <td style={{ padding: '0.45rem 0.5rem' }}>
                                                <span style={{ fontSize: '0.72rem', padding: '0.15rem 0.45rem', borderRadius: '8px', background: 'rgba(99, 102, 241, 0.14)', color: 'var(--primary)', fontWeight: 600 }}>
                                                    {v.origen}
                                                </span>
                                            </td>
                                            <td style={{ padding: '0.45rem 0.5rem', color: 'var(--text-muted)' }}>{v.empresa}</td>
                                            <td style={{ padding: '0.45rem 0.5rem' }}>{v.descripcion}</td>
                                            <td style={{ padding: '0.45rem 0.5rem', textAlign: 'right', fontWeight: 700, color: '#f59e0b' }}>{formatCurrency(v.monto)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            )}

            {/* Modal de Vista Previa de Reporte */}
            <ReportPreviewModal
                isOpen={previewModalOpen}
                onClose={() => setPreviewModalOpen(false)}
                pdfSource={pdfSource}
                title="Resumen de Deuda y Compromisos Financieros"
                subtitle={`Total Deuda: ${formatCurrency(data?.kpi?.saldo_total_pendiente || 0)}`}
                badge="FINANZAS"
                totalPages={totalPages}
                fileName={previewFileName}
            />
        </div>
    );
}

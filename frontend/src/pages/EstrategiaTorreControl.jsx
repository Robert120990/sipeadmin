import React, { useState, useEffect } from 'react';
import { 
    Compass, Fuel, Landmark, AlertTriangle, TrendingUp, 
    Mail, RefreshCw, CheckCircle2, ArrowRight, 
    DollarSign, ShieldAlert, Sparkles, Clock, Copy,
    FileText, Sun, BellRing
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';
import { useToast } from '../components/Toast';
import { useConfirm } from '../components/ConfirmDialog';
import Modal from '../components/Modal';
import ReportPreviewModal from '../components/ReportPreviewModal';
import { formatDateDMY } from '../utils/date';
import EstrategiaNav from '../components/EstrategiaNav';

export default function EstrategiaTorreControl() {
    const { addToast } = useToast();
    const { confirm } = useConfirm();
    const navigate = useNavigate();

    const [flashData, setFlashData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [loadingAi, setLoadingAi] = useState(false);
    const [periodoVentas, setPeriodoVentas] = useState('ayer'); // 'ayer' | 'hoy'
    const [emailModalOpen, setEmailModalOpen] = useState(false);
    const [emailDestino, setEmailDestino] = useState('');
    const [sendingEmail, setSendingEmail] = useState(false);
    const [notifyingDiscrepancies, setNotifyingDiscrepancies] = useState(false);
    const [dossierOpen, setDossierOpen] = useState(false);
    const [dossierPdfSource, setDossierPdfSource] = useState(null);
    const [loadingDossier, setLoadingDossier] = useState(false);

    const fetchFlash = async (forceRefreshAi = false) => {
        setLoading(true);
        try {
            const res = await api.get('/inteligencia/flash-ejecutivo', {
                params: { skip_ai: 1 }
            });
            setFlashData(res.data);

            // Cargar diagnóstico IA en segundo plano sin bloquear el render operativo
            setLoadingAi(true);
            api.get('/inteligencia/flash-ejecutivo/diagnostico-ia', {
                params: forceRefreshAi ? { refresh: 1 } : {}
            }).then((aiRes) => {
                if (aiRes.data?.diagnostico_ia) {
                    setFlashData(prev => (prev ? {
                        ...prev,
                        diagnostico_ia: aiRes.data.diagnostico_ia,
                        diagnostico_ia_fuente: aiRes.data.diagnostico_ia_fuente
                    } : prev));
                }
            }).catch(() => {
                // Conservar diagnóstico fallback local si la IA no está disponible
            }).finally(() => {
                setLoadingAi(false);
            });
        } catch (error) {
            console.error('Error fetching flash ejecutivo:', error);
            addToast('Error al cargar la Torre de Control Ejecutiva', 'error');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchFlash(false);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const handleCopiarWhatsApp = () => {
        if (!flashData?.whatsapp_text) return;
        navigator.clipboard.writeText(flashData.whatsapp_text);
        addToast('¡Resumen copiado! Listo para pegar en WhatsApp o Telegram', 'success');
    };

    const handleOpenDossierPdf = async () => {
        setLoadingDossier(true);
        try {
            const res = await api.get('/inteligencia/dossier-ejecutivo-pdf', {
                responseType: 'blob'
            });
            const blob = res.data instanceof Blob ? res.data : new Blob([res.data], { type: 'application/pdf' });
            setDossierPdfSource(blob);
            setDossierOpen(true);
        } catch (error) {
            addToast(error.response?.data?.message || 'Error al generar el Dossier Ejecutivo PDF', 'error');
        } finally {
            setLoadingDossier(false);
        }
    };

    const handleNotificarDescuadres = async () => {
        const ok = await confirm(
            '¿Deseas ejecutar la auditoría y enviar alerta de descuadres de cortes y remesas pendientes por Telegram y notificaciones?'
        );
        if (!ok) return;
        setNotifyingDiscrepancies(true);
        try {
            const res = await api.post('/inteligencia/auditoria-cortes-remesas/notificar', {
                dias: 7,
                closeoutDays: 3
            });
            const sentCount = res.data?.result?.sent_count || 0;
            if (res.data?.result?.dispatched) {
                addToast(`Alerta enviada a ${sentCount} destinatario(s) autorizado(s)`, 'success');
            } else {
                addToast(res.data?.message || 'Sin alertas nuevas por notificar en este momento', 'info');
            }
        } catch (error) {
            addToast(error.response?.data?.message || 'Error al notificar descuadres', 'error');
        } finally {
            setNotifyingDiscrepancies(false);
        }
    };

    const handleEnviarEmail = async () => {
        setSendingEmail(true);
        try {
            await api.post('/inteligencia/enviar-flash-email', {
                destinatario: emailDestino.trim() || undefined
            });
            addToast('Flash ejecutivo enviado por correo exitosamente', 'success');
            setEmailModalOpen(false);
            setEmailDestino('');
        } catch (error) {
            const msg = error.response?.data?.message || 'Error al enviar por correo';
            addToast(msg, 'error');
        } finally {
            setSendingEmail(false);
        }
    };

    if (loading) {
        return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                <EstrategiaNav />
                <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                    <RefreshCw size={28} className="spin" style={{ marginBottom: '0.75rem', color: 'var(--primary)' }} />
                    <p style={{ margin: 0, fontSize: '0.9rem' }}>Cargando Torre de Control y Flash Ejecutivo...</p>
                </div>
            </div>
        );
    }

    if (!flashData) {
        return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                <EstrategiaNav />
                <div className="card glass" style={{ padding: '2.5rem 1.5rem', textAlign: 'center' }}>
                    <AlertTriangle size={32} color="#ef4444" style={{ marginBottom: '0.5rem' }} />
                    <h3 style={{ margin: '0 0 0.5rem 0', fontSize: '1.1rem' }}>No se pudo cargar la Torre de Control</h3>
                    <p style={{ color: 'var(--text-muted)', fontSize: '0.825rem', marginBottom: '1rem' }}>
                        No se obtuvieron datos del Flash Ejecutivo. Por favor verifique la conexión o intente nuevamente.
                    </p>
                    <button onClick={() => fetchFlash(false)} className="btn btn-primary" style={{ height: '36px', fontSize: '0.825rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem', margin: '0 auto' }}>
                        <RefreshCw size={15} /> Reintentar
                    </button>
                </div>
            </div>
        );
    }

    const kpi = flashData?.kpi || {};
    const tanquesCriticos = flashData?.tanques_criticos || [];
    const currentVentas = periodoVentas === 'ayer' ? (flashData?.ventas_ayer || {}) : (flashData?.ventas_hoy || {});
    const ventasEstaciones = currentVentas?.estaciones || [];
    const bancos = flashData?.bancos || [];
    const bancosResumen = flashData?.bancos_resumen || {};
    const compromisos = flashData?.compromisos_48h || [];
    const radar = flashData?.centinela_radar || {};
    const energiaAndelsa = flashData?.energia_andelsa || {};
    const fuenteAiLabel = flashData?.diagnostico_ia_fuente === 'gemini'
        ? 'Gemini IA'
        : (flashData?.diagnostico_ia_fuente === 'cache' ? 'Caché IA' : 'Local');

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', animation: 'fadeIn 0.3s ease-out' }}>
            <EstrategiaNav />
            {/* Page Header */}
            <div className="page-header" style={{ marginBottom: '0.75rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                    <div style={{ backgroundColor: 'rgba(99, 102, 241, 0.15)', padding: '0.45rem', borderRadius: '8px' }}>
                        <Compass size={22} color="var(--primary)" />
                    </div>
                    <div>
                        <h1 style={{ fontSize: '1.25rem', fontWeight: 'bold', margin: 0 }}>Torre de Control Ejecutiva</h1>
                        <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: 0 }}>
                            Centro de decisiones y flash matutino para directores • {formatDateDMY(flashData?.fecha) || flashData?.fecha_texto}
                        </p>
                    </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <button 
                        onClick={handleCopiarWhatsApp}
                        className="btn btn-secondary"
                        style={{ height: '36px', fontSize: '0.825rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                    >
                        <Copy size={16} /> Copiar Flash
                    </button>
                    <button 
                        onClick={handleOpenDossierPdf}
                        disabled={loadingDossier}
                        className="btn btn-secondary"
                        style={{ height: '36px', fontSize: '0.825rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                    >
                        <FileText size={16} /> {loadingDossier ? 'Generando...' : 'Dossier PDF'}
                    </button>
                    <button 
                        onClick={() => setEmailModalOpen(true)}
                        className="btn btn-secondary"
                        style={{ height: '36px', fontSize: '0.825rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                    >
                        <Mail size={16} /> Enviar Correo
                    </button>
                    <button 
                        onClick={() => fetchFlash(true)}
                        className="btn btn-primary"
                        style={{ height: '36px', fontSize: '0.825rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                    >
                        <RefreshCw size={15} /> Actualizar
                    </button>
                </div>
            </div>

            {/* Diagnóstico Directivo IA */}
            <div className="card glass" style={{ 
                padding: '0.85rem 1.15rem', 
                borderLeft: '4px solid var(--primary)', 
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '0.75rem',
                backgroundColor: 'rgba(99, 102, 241, 0.05)'
            }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flex: '1 1 280px' }}>
                    <Sparkles size={20} color="var(--primary)" style={{ flexShrink: 0 }} />
                    <div style={{ fontSize: '0.825rem', lineHeight: '1.45' }}>
                        <strong style={{ color: 'var(--primary)', marginRight: '0.4rem' }}>Diagnóstico Estratégico:</strong>
                        <span>{flashData?.diagnostico_ia}</span>
                    </div>
                </div>
                <span style={{
                    fontSize: '0.7rem',
                    fontWeight: 600,
                    padding: '0.15rem 0.5rem',
                    borderRadius: '999px',
                    backgroundColor: 'rgba(99, 102, 241, 0.14)',
                    color: 'var(--primary)',
                    whiteSpace: 'nowrap'
                }}>
                    {loadingAi ? 'Actualizando IA...' : fuenteAiLabel}
                </span>
            </div>

            {/* KPI Cards Grid */}
            <div style={{ 
                display: 'grid', 
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', 
                gap: '0.85rem' 
            }}>
                {/* Card 1: Ventas */}
                <div className="card glass" style={{ padding: '0.85rem 1rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                        <span style={{ fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-muted)', fontWeight: 600 }}>
                            {periodoVentas === 'ayer' ? 'Ventas Ayer' : 'Ventas Hoy'}
                        </span>
                        <div style={{ display: 'inline-flex', backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: '6px', padding: '2px', gap: '2px' }}>
                            <button
                                type="button"
                                onClick={() => setPeriodoVentas('ayer')}
                                style={{
                                    border: 'none',
                                    borderRadius: '4px',
                                    padding: '0.15rem 0.45rem',
                                    fontSize: '0.7rem',
                                    fontWeight: periodoVentas === 'ayer' ? 700 : 500,
                                    backgroundColor: periodoVentas === 'ayer' ? 'var(--primary)' : 'transparent',
                                    color: periodoVentas === 'ayer' ? '#fff' : 'var(--text-muted)',
                                    cursor: 'pointer'
                                }}
                            >
                                Ayer
                            </button>
                            <button
                                type="button"
                                onClick={() => setPeriodoVentas('hoy')}
                                style={{
                                    border: 'none',
                                    borderRadius: '4px',
                                    padding: '0.15rem 0.45rem',
                                    fontSize: '0.7rem',
                                    fontWeight: periodoVentas === 'hoy' ? 700 : 500,
                                    backgroundColor: periodoVentas === 'hoy' ? 'var(--primary)' : 'transparent',
                                    color: periodoVentas === 'hoy' ? '#fff' : 'var(--text-muted)',
                                    cursor: 'pointer'
                                }}
                            >
                                Hoy
                            </button>
                        </div>
                    </div>
                    <div style={{ fontSize: '1.4rem', fontWeight: 'bold', color: 'var(--text)' }}>
                        ${(currentVentas?.total_dolares || 0).toLocaleString()}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: '#3b82f6', marginTop: '0.2rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span>{(currentVentas?.total_galones || 0).toLocaleString()} galones {periodoVentas === 'hoy' ? 'cerrados' : 'despachados'}</span>
                    </div>
                </div>

                {/* Card 2: Liquidez en Bancos */}
                <div className="card glass" style={{ padding: '0.85rem 1rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                        <span style={{ fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-muted)', fontWeight: 600 }}>
                            Saldo en Bancos
                        </span>
                        <Landmark size={16} color="#10b981" />
                    </div>
                    <div style={{ fontSize: '1.4rem', fontWeight: 'bold', color: '#10b981' }}>
                        ${kpi.liquidez_bancos_usd?.toLocaleString() || 0}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                        Disponible ({flashData?.total_bancos_cuentas || bancos.length} cuentas activas)
                    </div>
                </div>

                {/* Card 3: Tanques en Riesgo */}
                <div className="card glass" style={{ padding: '0.85rem 1rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                        <span style={{ fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-muted)', fontWeight: 600 }}>
                            Tanques &lt;24h
                        </span>
                        <Fuel size={16} color={kpi.tanques_criticos_count > 0 ? '#ef4444' : '#10b981'} />
                    </div>
                    <div style={{ fontSize: '1.4rem', fontWeight: 'bold', color: kpi.tanques_criticos_count > 0 ? '#ef4444' : 'var(--text)' }}>
                        {kpi.tanques_criticos_count || 0}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: kpi.tanques_criticos_count > 0 ? '#ef4444' : '#10b981', marginTop: '0.2rem' }}>
                        {kpi.tanques_criticos_count > 0 ? 'Requieren pedido urgente' : 'Niveles óptimos'}
                    </div>
                </div>

                {/* Card 4: Compromisos 48h */}
                <div className="card glass" style={{ padding: '0.85rem 1rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                        <span style={{ fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-muted)', fontWeight: 600 }}>
                            Compromisos 48h
                        </span>
                        <Clock size={16} color="#f59e0b" />
                    </div>
                    <div style={{ fontSize: '1.4rem', fontWeight: 'bold', color: '#f59e0b' }}>
                        ${kpi.compromisos_48h_usd?.toLocaleString() || 0}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                        Deuda bancaria y pagos fijos
                    </div>
                </div>
            </div>

            {/* Alerta de Tanques Críticos si existen */}
            {tanquesCriticos.length > 0 && (
                <div className="card glass" style={{ 
                    padding: '0.85rem 1.15rem', 
                    borderLeft: '4px solid #ef4444', 
                    backgroundColor: 'rgba(239, 68, 68, 0.05)'
                }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <AlertTriangle size={18} color="#ef4444" />
                            <strong style={{ color: '#ef4444', fontSize: '0.85rem' }}>
                                ¡Atención Inmediata! {tanquesCriticos.length} tanque(s) con autonomía crítica de combustible:
                            </strong>
                        </div>
                        <button 
                            onClick={() => navigate('/dashboard/estrategia/combustible')}
                            className="btn btn-secondary"
                            style={{ height: '30px', fontSize: '0.75rem', padding: '0 0.8rem' }}
                        >
                            Ver Monitor de Tanques <ArrowRight size={13} />
                        </button>
                    </div>
                    <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', marginTop: '0.5rem' }}>
                        {tanquesCriticos.map((t, idx) => (
                            <span 
                                key={idx} 
                                style={{ 
                                    backgroundColor: 'rgba(239, 68, 68, 0.15)', 
                                    color: '#ef4444', 
                                    padding: '0.25rem 0.55rem', 
                                    borderRadius: '6px', 
                                    fontSize: '0.75rem',
                                    fontWeight: 'bold'
                                }}
                            >
                                {t.estacion} - {t.nombre_combustible}: {t.horas_restantes}h ({t.stock_actual} gal)
                            </span>
                        ))}
                    </div>
                </div>
            )}

            {/* Dos Columnas: Ventas de Ayer vs Posición de Liquidez */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))', gap: '1rem' }}>
                {/* Columna Izquierda: Ventas por Estación */}
                <div className="card glass" style={{ padding: '1rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                        <h3 style={{ fontSize: '0.95rem', fontWeight: 'bold', margin: 0, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                            <TrendingUp size={16} color="var(--primary)" /> 
                            {periodoVentas === 'ayer' ? 'Desglose de Ventas de Ayer' : 'Desglose de Ventas de Hoy'}
                        </h3>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <div style={{ display: 'inline-flex', backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: '6px', padding: '2px', gap: '2px' }}>
                                <button
                                    type="button"
                                    onClick={() => setPeriodoVentas('ayer')}
                                    style={{
                                        border: 'none',
                                        borderRadius: '4px',
                                        padding: '0.15rem 0.5rem',
                                        fontSize: '0.72rem',
                                        fontWeight: periodoVentas === 'ayer' ? 700 : 500,
                                        backgroundColor: periodoVentas === 'ayer' ? 'var(--primary)' : 'transparent',
                                        color: periodoVentas === 'ayer' ? '#fff' : 'var(--text-muted)',
                                        cursor: 'pointer'
                                    }}
                                >
                                    Ayer
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setPeriodoVentas('hoy')}
                                    style={{
                                        border: 'none',
                                        borderRadius: '4px',
                                        padding: '0.15rem 0.5rem',
                                        fontSize: '0.72rem',
                                        fontWeight: periodoVentas === 'hoy' ? 700 : 500,
                                        backgroundColor: periodoVentas === 'hoy' ? 'var(--primary)' : 'transparent',
                                        color: periodoVentas === 'hoy' ? '#fff' : 'var(--text-muted)',
                                        cursor: 'pointer'
                                    }}
                                >
                                    Hoy
                                </button>
                            </div>
                            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                                {formatDateDMY(currentVentas?.fecha) || currentVentas?.fecha_texto}
                            </span>
                        </div>
                    </div>

                    <div className="table-responsive">
                        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '350px' }}>
                            <thead>
                                <tr style={{ borderBottom: '1px solid var(--border-color)' }}>
                                    <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textAlign: 'left', color: 'var(--text-muted)' }}>ESTACIÓN</th>
                                    <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textAlign: 'right', color: 'var(--text-muted)' }}>GALONES</th>
                                    <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textAlign: 'right', color: 'var(--text-muted)' }}>VENTA ($)</th>
                                </tr>
                            </thead>
                            <tbody>
                                {ventasEstaciones.length === 0 ? (
                                    <tr>
                                        <td colSpan="3" style={{ padding: '1rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                                            {periodoVentas === 'ayer'
                                                ? 'No se registran turnos de venta finalizados para ayer.'
                                                : 'No se registran turnos de venta finalizados para hoy aún.'}
                                        </td>
                                    </tr>
                                ) : (
                                    ventasEstaciones.map((e, idx) => (
                                        <tr key={idx} style={{ borderBottom: '1px solid var(--border-color)', fontSize: '0.8rem' }}>
                                            <td style={{ padding: '0.45rem 0.5rem', fontWeight: 500 }}>{e.estacion}</td>
                                            <td style={{ padding: '0.45rem 0.5rem', textAlign: 'right' }}>{e.galones?.toLocaleString()}</td>
                                            <td style={{ padding: '0.45rem 0.5rem', textAlign: 'right', fontWeight: 'bold', color: 'var(--primary)' }}>
                                                ${e.venta_monto?.toLocaleString()}
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>

                {/* Columna Derecha: Posición Bancaria y Compromisos */}
                <div className="card glass" style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <h3 style={{ fontSize: '0.95rem', fontWeight: 'bold', margin: 0, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                            <Landmark size={16} color="#10b981" /> Saldos Disponibles en Bancos
                        </h3>
                        <button 
                            onClick={() => navigate('/dashboard/bancos/cuentas')}
                            style={{ background: 'none', border: 'none', color: 'var(--primary)', cursor: 'pointer', fontSize: '0.75rem', fontWeight: 600 }}
                        >
                            Ver Bancos &rarr;
                        </button>
                    </div>

                    <div 
                        className="table-responsive" 
                        style={{ 
                            maxHeight: '190px', 
                            overflowY: 'auto',
                            border: '1px solid var(--border-color)', 
                            borderRadius: '6px'
                        }}
                    >
                        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '320px' }}>
                            <thead style={{ position: 'sticky', top: 0, backgroundColor: 'var(--card-bg)', zIndex: 1 }}>
                                <tr style={{ borderBottom: '1px solid var(--border-color)' }}>
                                    <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textAlign: 'left', color: 'var(--text-muted)' }}>BANCO / CUENTA</th>
                                    <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textAlign: 'right', color: 'var(--text-muted)' }}>SALDO ($)</th>
                                </tr>
                            </thead>
                            <tbody>
                                {bancos.length === 0 ? (
                                    <tr>
                                        <td colSpan="2" style={{ padding: '1rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                                            No se cargaron saldos de cuentas bancarias.
                                        </td>
                                    </tr>
                                ) : (
                                    bancos.map((b, idx) => {
                                        const isOverdraft = Boolean(b.sobregiro || b.saldo < 0);
                                        return (
                                            <tr key={idx} style={{ borderBottom: '1px solid var(--border-color)', fontSize: '0.8rem' }}>
                                                <td style={{ padding: '0.45rem 0.5rem' }}>
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                                                        <strong style={{ color: 'var(--text)' }}>{b.banco}</strong>
                                                        {b.empresa && (
                                                            <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>({b.empresa})</span>
                                                        )}
                                                        {isOverdraft && (
                                                            <span style={{
                                                                fontSize: '0.66rem',
                                                                fontWeight: 700,
                                                                padding: '0.1rem 0.35rem',
                                                                borderRadius: '4px',
                                                                backgroundColor: 'rgba(239, 68, 68, 0.16)',
                                                                color: '#ef4444'
                                                            }}>
                                                                SOBREGIRO
                                                            </span>
                                                        )}
                                                    </div>
                                                    {b.cuenta && <span style={{ color: 'var(--text-muted)', fontSize: '0.72rem', display: 'block' }}>{b.cuenta}</span>}
                                                </td>
                                                <td style={{ padding: '0.45rem 0.5rem', textAlign: 'right', fontWeight: 'bold', color: isOverdraft ? '#ef4444' : (b.saldo < 5000 ? '#f59e0b' : '#10b981') }}>
                                                    ${b.saldo?.toLocaleString()}
                                                </td>
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>

                    {bancos.length > 0 && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                            <div style={{ 
                                display: 'flex', 
                                justifyContent: 'space-between', 
                                alignItems: 'center', 
                                padding: '0.45rem 0.6rem', 
                                backgroundColor: 'rgba(16, 185, 129, 0.08)', 
                                borderRadius: '6px', 
                                border: '1px solid rgba(16, 185, 129, 0.2)',
                                fontSize: '0.8rem', 
                                fontWeight: 'bold' 
                            }}>
                                <span>Total disponible ({bancos.length} cuentas):</span>
                                <span style={{ color: (kpi.liquidez_bancos_usd || 0) < 0 ? '#ef4444' : '#10b981' }}>
                                    ${kpi.liquidez_bancos_usd?.toLocaleString() || 0}
                                </span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', fontSize: '0.72rem', color: 'var(--text-muted)', padding: '0 0.2rem' }}>
                                <span>Chequera: <strong style={{ color: 'var(--text)' }}>${(bancosResumen.total_saldo_chequera ?? kpi.liquidez_bancos_usd ?? 0).toLocaleString()}</strong></span>
                                <span>Cheques en tránsito: <strong style={{ color: '#f59e0b' }}>${(bancosResumen.total_cheques_en_transito || 0).toLocaleString()}</strong></span>
                                {(bancosResumen.cuentas_sobregiro_count || 0) > 0 && (
                                    <span style={{ color: '#ef4444', fontWeight: 700 }}>{bancosResumen.cuentas_sobregiro_count} en sobregiro</span>
                                )}
                            </div>
                        </div>
                    )}

                    {/* Compromisos en 48h */}
                    {compromisos.length > 0 && (
                        <div style={{ marginTop: '0.25rem', borderTop: '1px solid var(--border-color)', paddingTop: '0.6rem' }}>
                            <div style={{ fontSize: '0.78rem', fontWeight: 'bold', color: '#f59e0b', marginBottom: '0.35rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                                <Clock size={14} /> Pagos Próximos (48 horas y vencidos):
                            </div>
                            <ul style={{ margin: 0, paddingLeft: '1.2rem', fontSize: '0.75rem', color: 'var(--text-muted)', maxHeight: '115px', overflowY: 'auto' }}>
                                {compromisos.map((c, idx) => (
                                    <li key={idx} style={{ marginBottom: '0.2rem' }}>
                                        {c.vencido && (
                                            <span style={{ color: '#ef4444', fontWeight: 700, marginRight: '0.3rem', fontSize: '0.68rem' }}>[VENCIDO]</span>
                                        )}
                                        <strong>{c.tipo}:</strong> {c.descripcion} — <span style={{ color: 'var(--text)', fontWeight: 600 }}>${c.monto?.toLocaleString()}</span> ({formatDateDMY(c.fecha)})
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                </div>
            </div>

            {/* Radar Centinela 360° & Pulso Solar / Andelsa */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))', gap: '0.85rem' }}>
                <div className="card glass" style={{ padding: '0.9rem 1rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.65rem' }}>
                        <h3 style={{ fontSize: '0.92rem', fontWeight: 700, margin: 0, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                            <ShieldAlert size={16} color="#ef4444" /> Radar Centinela 360°
                        </h3>
                        <button
                            type="button"
                            onClick={handleNotificarDescuadres}
                            disabled={notifyingDiscrepancies}
                            className="btn btn-secondary"
                            style={{ height: '30px', fontSize: '0.74rem', padding: '0 0.75rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                        >
                            <BellRing size={13} /> {notifyingDiscrepancies ? 'Enviando...' : 'Notificar Descuadres'}
                        </button>
                    </div>
                    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <button type="button" onClick={() => navigate('/dashboard/estrategia/combustible')} className="btn btn-secondary" style={{ height: '32px', fontSize: '0.75rem', padding: '0 0.65rem', borderColor: (radar.emergencias_tanques_count || 0) > 0 ? '#ef4444' : undefined, color: (radar.emergencias_tanques_count || 0) > 0 ? '#ef4444' : 'var(--text)' }}>
                            Tanques sin ruta: <strong>{radar.emergencias_tanques_count || 0}</strong>
                        </button>
                        <button type="button" onClick={() => navigate('/dashboard/bancos/cuentas')} className="btn btn-secondary" style={{ height: '32px', fontSize: '0.75rem', padding: '0 0.65rem', borderColor: (radar.cuentas_sobregiro_count || 0) > 0 ? '#ef4444' : undefined, color: (radar.cuentas_sobregiro_count || 0) > 0 ? '#ef4444' : 'var(--text)' }}>
                            Sobregiros bancarios: <strong>{radar.cuentas_sobregiro_count || 0}</strong>
                        </button>
                        <button type="button" onClick={() => navigate('/dashboard/estrategia/mermas')} className="btn btn-secondary" style={{ height: '32px', fontSize: '0.75rem', padding: '0 0.65rem', borderColor: ((radar.cortes_con_diferencia_count || 0) + (radar.remesas_sin_banco_count || 0)) > 0 ? '#f59e0b' : undefined }}>
                            Descuadres / Tránsito: <strong>{(radar.cortes_con_diferencia_count || 0) + (radar.remesas_sin_banco_count || 0)}</strong> (${(radar.dinero_en_transito_alerta_usd || 0).toLocaleString()})
                        </button>
                        <button type="button" onClick={() => navigate('/dashboard/estrategia/creditos')} className="btn btn-secondary" style={{ height: '32px', fontSize: '0.75rem', padding: '0 0.65rem', borderColor: (radar.flotas_mora_critica_count || 0) > 0 ? '#ef4444' : undefined }}>
                            Flotas mora crítica: <strong>{radar.flotas_mora_critica_count || 0}</strong> (${(radar.flotas_mora_usd || 0).toLocaleString()})
                        </button>
                    </div>
                </div>

                {(energiaAndelsa.solar_ahorro_mes_usd > 0 || energiaAndelsa.andelsa_disponible) && (
                    <div className="card glass" style={{ padding: '0.9rem 1rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '0.5rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                            <h3 style={{ fontSize: '0.92rem', fontWeight: 700, margin: 0, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                                <Sun size={16} color="#f59e0b" /> Energía Solar & Andelsa
                            </h3>
                            <button
                                type="button"
                                onClick={() => navigate('/dashboard/operaciones/energia-solar')}
                                style={{ background: 'none', border: 'none', color: 'var(--primary)', cursor: 'pointer', fontSize: '0.75rem', fontWeight: 600 }}
                            >
                                Ver Monitor &rarr;
                            </button>
                        </div>
                        <div style={{ display: 'flex', gap: '1.25rem', flexWrap: 'wrap', fontSize: '0.8rem' }}>
                            <div>
                                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Ahorro Solar Mes</div>
                                <strong style={{ color: '#10b981', fontSize: '1rem' }}>${(energiaAndelsa.solar_ahorro_mes_usd || 0).toLocaleString()}</strong>
                                <span style={{ display: 'block', fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                                    {(energiaAndelsa.solar_generacion_mes_kwh || 0).toLocaleString()} kWh generados
                                </span>
                            </div>
                            {energiaAndelsa.andelsa_disponible && (
                                <>
                                    <div>
                                        <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Andelsa Facturación</div>
                                        <strong style={{ color: 'var(--primary)', fontSize: '1rem' }}>${(energiaAndelsa.andelsa_facturacion_usd || 0).toLocaleString()}</strong>
                                    </div>
                                    <div>
                                        <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Andelsa CxC</div>
                                        <strong style={{ color: '#f59e0b', fontSize: '1rem' }}>${(energiaAndelsa.andelsa_cxc_usd || 0).toLocaleString()}</strong>
                                    </div>
                                </>
                            )}
                        </div>
                    </div>
                )}
            </div>

            {/* Accesos Directos a los Módulos de Decisión */}
            <div style={{ 
                display: 'grid', 
                gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', 
                gap: '0.75rem' 
            }}>
                <button 
                    onClick={() => navigate('/dashboard/estrategia/combustible')}
                    className="card glass"
                    style={{ padding: '0.85rem', textAlign: 'left', cursor: 'pointer', border: '1px solid var(--border-color)', transition: 'all 0.2s' }}
                >
                    <Fuel size={20} color="var(--primary)" style={{ marginBottom: '0.35rem' }} />
                    <div style={{ fontSize: '0.85rem', fontWeight: 'bold', color: 'var(--text)' }}>Autonomía & DGEHM</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Simulador de compras</div>
                </button>

                <button 
                    onClick={() => navigate('/dashboard/estrategia/flujo-caja')}
                    className="card glass"
                    style={{ padding: '0.85rem', textAlign: 'left', cursor: 'pointer', border: '1px solid var(--border-color)', transition: 'all 0.2s' }}
                >
                    <DollarSign size={20} color="#10b981" style={{ marginBottom: '0.35rem' }} />
                    <div style={{ fontSize: '0.85rem', fontWeight: 'bold', color: 'var(--text)' }}>Flujo Predictivo</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>30 / 60 días de caja</div>
                </button>

                <button 
                    onClick={() => navigate('/dashboard/estrategia/mermas')}
                    className="card glass"
                    style={{ padding: '0.85rem', textAlign: 'left', cursor: 'pointer', border: '1px solid var(--border-color)', transition: 'all 0.2s' }}
                >
                    <ShieldAlert size={20} color="#ef4444" style={{ marginBottom: '0.35rem' }} />
                    <div style={{ fontSize: '0.85rem', fontWeight: 'bold', color: 'var(--text)' }}>Auditoría Mermas</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Control de fugas en pista</div>
                </button>

                <button 
                    onClick={() => navigate('/dashboard/estrategia/rentabilidad')}
                    className="card glass"
                    style={{ padding: '0.85rem', textAlign: 'left', cursor: 'pointer', border: '1px solid var(--border-color)', transition: 'all 0.2s' }}
                >
                    <TrendingUp size={20} color="#8b5cf6" style={{ marginBottom: '0.35rem' }} />
                    <div style={{ fontSize: '0.85rem', fontWeight: 'bold', color: 'var(--text)' }}>P&L por Estación</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Margen neto por galón</div>
                </button>

                <button 
                    onClick={() => navigate('/dashboard/estrategia/creditos')}
                    className="card glass"
                    style={{ padding: '0.85rem', textAlign: 'left', cursor: 'pointer', border: '1px solid var(--border-color)', transition: 'all 0.2s' }}
                >
                    <CheckCircle2 size={20} color="#06b6d4" style={{ marginBottom: '0.35rem' }} />
                    <div style={{ fontSize: '0.85rem', fontWeight: 'bold', color: 'var(--text)' }}>Crédito y Flotas</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Scoring y bloqueo vales</div>
                </button>
            </div>

            {/* Modal para Enviar Flash por Email */}
            <Modal
                open={emailModalOpen}
                onClose={() => setEmailModalOpen(false)}
                title="Enviar Flash Ejecutivo por Correo"
                size="sm"
                footer={
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                        <button 
                            type="button" 
                            className="btn btn-secondary" 
                            onClick={() => setEmailModalOpen(false)}
                            style={{ height: '36px', fontSize: '0.825rem' }}
                        >
                            Cancelar
                        </button>
                        <button 
                            type="button" 
                            className="btn btn-primary" 
                            onClick={handleEnviarEmail}
                            disabled={sendingEmail}
                            style={{ height: '36px', fontSize: '0.825rem' }}
                        >
                            {sendingEmail ? 'Enviando...' : 'Enviar Ahora'}
                        </button>
                    </div>
                }
            >
                <div style={{ fontSize: '0.825rem', lineHeight: '1.45', color: 'var(--text-muted)', marginBottom: '0.75rem' }}>
                    El resumen ejecutivo matutino con indicadores clave de ventas, liquidez en bancos y tanques en riesgo será enviado vía SMTP.
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                    <label style={{ fontSize: '0.8rem', fontWeight: 600, display: 'block', marginBottom: '0.35rem' }}>
                        Correo Electrónico Destinatario (Opcional si usa el de oficina):
                    </label>
                    <input 
                        type="email"
                        className="form-control"
                        placeholder="ejemplo@empresa.com"
                        value={emailDestino}
                        onChange={(e) => setEmailDestino(e.target.value)}
                        style={{ height: '36px', fontSize: '0.825rem', width: '100%' }}
                    />
                </div>
            </Modal>

            {/* Vista Previa Dossier Ejecutivo Semanal PDF (Carta) */}
            <ReportPreviewModal
                isOpen={dossierOpen}
                onClose={() => setDossierOpen(false)}
                pdfSource={dossierPdfSource}
                title="Dossier Ejecutivo Semanal"
                subtitle={`Torre de Control • ${formatDateDMY(flashData?.fecha) || flashData?.fecha_texto}`}
                badge="ESTRATEGIA"
                fileName={`Dossier_Ejecutivo_SIPE_${flashData?.fecha || 'actual'}.pdf`}
            />
        </div>
    );
}

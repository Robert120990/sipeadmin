import React from 'react';
import Modal from '../Modal';

export default function PeriodosAuditoriaModal({
    open,
    onClose,
    periodosTab,
    setPeriodosTab,
    periodosList,
    solicitudesList,
    auditoriaList,
    loadingPeriodos,
    permFlags,
    submitting,
    resolucionComentarios,
    setResolucionComentarios,
    onOpenSolicitarReapertura,
    onReabrirDirecto,
    onResolverSolicitud,
    formatMoney,
    formatSvDateTime,
    reaperturaOpen,
    onCloseReapertura,
    reaperturaTargetPeriodo,
    reaperturaMotivo,
    setReaperturaMotivo,
    onSubmitReapertura
}) {
    return (
        <>
            {/* ── MODAL 6: PERÍODOS CERRADOS, SOLICITUDES DE REAPERTURA Y AUDITORÍA ── */}
            <Modal
                open={open}
                onClose={onClose}
                title="Períodos Cerrados, Reaperturas y Auditoría Bancaria"
                size="xl"
            >
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
                    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', borderBottom: '1px solid var(--border)', paddingBottom: '0.5rem' }}>
                        <button
                            type="button"
                            onClick={() => setPeriodosTab('PERIODOS')}
                            className={periodosTab === 'PERIODOS' ? 'btn-primary' : 'btn-secondary'}
                            style={{ height: '32px', padding: '0 0.85rem', fontSize: '0.78rem' }}
                        >
                            Períodos ({periodosList.length})
                        </button>
                        <button
                            type="button"
                            onClick={() => setPeriodosTab('SOLICITUDES')}
                            className={periodosTab === 'SOLICITUDES' ? 'btn-primary' : 'btn-secondary'}
                            style={{ height: '32px', padding: '0 0.85rem', fontSize: '0.78rem' }}
                        >
                            Solicitudes de Reapertura ({solicitudesList.filter(s => s.estado === 'PENDIENTE').length})
                        </button>
                        <button
                            type="button"
                            onClick={() => setPeriodosTab('AUDITORIA')}
                            className={periodosTab === 'AUDITORIA' ? 'btn-primary' : 'btn-secondary'}
                            style={{ height: '32px', padding: '0 0.85rem', fontSize: '0.78rem' }}
                        >
                            Auditoría Bancaria ({auditoriaList.length})
                        </button>
                    </div>

                    {loadingPeriodos ? (
                        <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>Cargando historial...</div>
                    ) : periodosTab === 'PERIODOS' ? (
                        <div className="table-responsive" style={{ maxHeight: '380px', overflowY: 'auto' }}>
                            <table style={{ minWidth: '820px', width: '100%', fontSize: '0.8rem' }}>
                                <thead>
                                    <tr style={{ borderBottom: '1px solid var(--border)', textTransform: 'uppercase', fontSize: '0.74rem' }}>
                                        <th style={{ padding: '0.45rem 0.5rem', textAlign: 'left' }}>Fecha Corte</th>
                                        <th style={{ padding: '0.45rem 0.5rem', textAlign: 'center' }}>Estado</th>
                                        <th style={{ padding: '0.45rem 0.5rem', textAlign: 'right' }}>Banco</th>
                                        <th style={{ padding: '0.45rem 0.5rem', textAlign: 'right' }}>Conciliado Libros</th>
                                        <th style={{ padding: '0.45rem 0.5rem', textAlign: 'right' }}>Dif.</th>
                                        <th style={{ padding: '0.45rem 0.5rem', textAlign: 'left' }}>Cerrado / Reabierto por</th>
                                        <th style={{ padding: '0.45rem 0.5rem', textAlign: 'center' }}>Acción</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {periodosList.length === 0 ? (
                                        <tr><td colSpan={7} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>No hay períodos cerrados registrados para esta cuenta.</td></tr>
                                    ) : periodosList.map(p => (
                                        <tr key={p.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                                            <td style={{ padding: '0.45rem 0.5rem', fontWeight: 700 }}>{p.fecha_corte_display || p.fecha_corte}</td>
                                            <td style={{ padding: '0.45rem 0.5rem', textAlign: 'center' }}>
                                                <span style={{
                                                    fontSize: '0.72rem',
                                                    padding: '0.15rem 0.45rem',
                                                    borderRadius: '4px',
                                                    fontWeight: 700,
                                                    background: p.estado === 'CERRADO' ? 'rgba(245,158,11,0.18)' : 'rgba(16,185,129,0.18)',
                                                    color: p.estado === 'CERRADO' ? '#fbbf24' : '#34d399'
                                                }}>
                                                    {p.estado}
                                                </span>
                                            </td>
                                            <td style={{ padding: '0.45rem 0.5rem', textAlign: 'right' }}>${formatMoney(p.saldo_banco)}</td>
                                            <td style={{ padding: '0.45rem 0.5rem', textAlign: 'right' }}>${formatMoney(p.saldo_conciliado_libros)}</td>
                                            <td style={{ padding: '0.45rem 0.5rem', textAlign: 'right', color: Math.abs(Number(p.diferencia)) < 0.01 ? '#10b981' : '#ef4444' }}>
                                                ${formatMoney(p.diferencia)}
                                            </td>
                                            <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                                                <div>Cierre: {p.cerrado_por_nombre || '-'}</div>
                                                {p.estado === 'REABIERTO' && <div>Reapertura: {p.reabierto_por_nombre || '-'}</div>}
                                            </td>
                                            <td style={{ padding: '0.45rem 0.5rem', textAlign: 'center' }}>
                                                {p.estado === 'CERRADO' && (
                                                    <div style={{ display: 'inline-flex', gap: '0.35rem', flexWrap: 'wrap', justifyContent: 'center' }}>
                                                        <button
                                                            type="button"
                                                            onClick={() => onOpenSolicitarReapertura(p)}
                                                            className="btn-secondary"
                                                            style={{ height: '26px', padding: '0 0.55rem', fontSize: '0.72rem' }}
                                                        >
                                                            Solicitar
                                                        </button>
                                                        {permFlags.can_approve_reapertura && (
                                                            <button
                                                                type="button"
                                                                disabled={submitting}
                                                                onClick={() => onReabrirDirecto(p)}
                                                                className="btn-primary"
                                                                style={{ height: '26px', padding: '0 0.55rem', fontSize: '0.72rem' }}
                                                            >
                                                                Reabrir Directo
                                                            </button>
                                                        )}
                                                    </div>
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    ) : periodosTab === 'SOLICITUDES' ? (
                        <div className="table-responsive" style={{ maxHeight: '380px', overflowY: 'auto' }}>
                            <table style={{ minWidth: '850px', width: '100%', fontSize: '0.8rem' }}>
                                <thead>
                                    <tr style={{ borderBottom: '1px solid var(--border)', textTransform: 'uppercase', fontSize: '0.74rem' }}>
                                        <th style={{ padding: '0.45rem 0.5rem', textAlign: 'left' }}>Cuenta / Corte</th>
                                        <th style={{ padding: '0.45rem 0.5rem', textAlign: 'left' }}>Solicitante</th>
                                        <th style={{ padding: '0.45rem 0.5rem', textAlign: 'left' }}>Motivo</th>
                                        <th style={{ padding: '0.45rem 0.5rem', textAlign: 'center' }}>Estado</th>
                                        <th style={{ padding: '0.45rem 0.5rem', textAlign: 'left' }}>Resolución</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {solicitudesList.length === 0 ? (
                                        <tr><td colSpan={5} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>No hay solicitudes de reapertura registradas.</td></tr>
                                    ) : solicitudesList.map(s => (
                                        <tr key={s.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                                            <td style={{ padding: '0.45rem 0.5rem' }}>
                                                <div style={{ fontWeight: 700 }}>{s.banco_nombre} · {s.cuenta_numero}</div>
                                                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Corte: {s.fecha_corte_display}</div>
                                            </td>
                                            <td style={{ padding: '0.45rem 0.5rem' }}>
                                                <div>{s.solicitado_por_nombre}</div>
                                                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{formatSvDateTime(s.solicitado_at)}</div>
                                            </td>
                                            <td style={{ padding: '0.45rem 0.5rem', maxWidth: '240px' }}>{s.motivo_solicitud}</td>
                                            <td style={{ padding: '0.45rem 0.5rem', textAlign: 'center' }}>
                                                <span style={{
                                                    fontSize: '0.72rem',
                                                    padding: '0.15rem 0.45rem',
                                                    borderRadius: '4px',
                                                    fontWeight: 700,
                                                    background: s.estado === 'PENDIENTE' ? 'rgba(245,158,11,0.18)' : (s.estado === 'APROBADA' ? 'rgba(16,185,129,0.18)' : 'rgba(239,68,68,0.18)'),
                                                    color: s.estado === 'PENDIENTE' ? '#fbbf24' : (s.estado === 'APROBADA' ? '#34d399' : '#f87171')
                                                }}>
                                                    {s.estado}
                                                </span>
                                            </td>
                                            <td style={{ padding: '0.45rem 0.5rem' }}>
                                                {s.estado === 'PENDIENTE' && permFlags.can_approve_reapertura ? (
                                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                                                        <input
                                                            type="text"
                                                            placeholder="Comentario de aprobación/rechazo..."
                                                            value={resolucionComentarios[s.id] || ''}
                                                            onChange={e => setResolucionComentarios(prev => ({ ...prev, [s.id]: e.target.value }))}
                                                            style={{ height: '28px', fontSize: '0.74rem' }}
                                                        />
                                                        <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                                                            <button
                                                                type="button"
                                                                disabled={submitting}
                                                                onClick={() => onResolverSolicitud(s, 'APROBAR')}
                                                                className="btn-primary"
                                                                style={{ height: '26px', padding: '0 0.6rem', fontSize: '0.72rem', background: '#10b981' }}
                                                            >
                                                                Aprobar
                                                            </button>
                                                            <button
                                                                type="button"
                                                                disabled={submitting}
                                                                onClick={() => onResolverSolicitud(s, 'RECHAZAR')}
                                                                className="btn-secondary"
                                                                style={{ height: '26px', padding: '0 0.6rem', fontSize: '0.72rem', color: '#ef4444' }}
                                                            >
                                                                Rechazar
                                                            </button>
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                                                        {s.resuelto_por_nombre ? `${s.resuelto_por_nombre} · ${s.comentario_resolucion || ''}` : 'Pendiente de aprobación'}
                                                    </div>
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    ) : (
                        <div className="table-responsive" style={{ maxHeight: '380px', overflowY: 'auto' }}>
                            <table style={{ minWidth: '850px', width: '100%', fontSize: '0.8rem' }}>
                                <thead>
                                    <tr style={{ borderBottom: '1px solid var(--border)', textTransform: 'uppercase', fontSize: '0.74rem' }}>
                                        <th style={{ padding: '0.45rem 0.5rem', textAlign: 'left' }}>Fecha/Hora</th>
                                        <th style={{ padding: '0.45rem 0.5rem', textAlign: 'left' }}>Usuario</th>
                                        <th style={{ padding: '0.45rem 0.5rem', textAlign: 'left' }}>Acción</th>
                                        <th style={{ padding: '0.45rem 0.5rem', textAlign: 'left' }}>Entidad / ID</th>
                                        <th style={{ padding: '0.45rem 0.5rem', textAlign: 'left' }}>Detalle / Motivo</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {auditoriaList.length === 0 ? (
                                        <tr><td colSpan={5} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>No hay eventos de auditoría registrados para esta cuenta.</td></tr>
                                    ) : auditoriaList.map(a => (
                                        <tr key={a.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                                            <td style={{ padding: '0.45rem 0.5rem', whiteSpace: 'nowrap' }}>{formatSvDateTime(a.created_at)}</td>
                                            <td style={{ padding: '0.45rem 0.5rem', fontWeight: 600 }}>{a.username || 'sistema'}</td>
                                            <td style={{ padding: '0.45rem 0.5rem' }}><code>{a.accion}</code></td>
                                            <td style={{ padding: '0.45rem 0.5rem' }}>{a.entidad} #{a.entidad_id || '-'}</td>
                                            <td style={{ padding: '0.45rem 0.5rem', maxWidth: '340px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={JSON.stringify({ motivo: a.motivo, before: a.before_json, after: a.after_json })}>
                                                {a.motivo || (a.after_json ? JSON.stringify(a.after_json).slice(0, 95) : JSON.stringify(a.before_json || {}).slice(0, 95))}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            </Modal>

            {/* ── MODAL 7: SOLICITAR REAPERTURA DE PERÍODO CERRADO ── */}
            <Modal
                open={reaperturaOpen}
                onClose={onCloseReapertura}
                title="Solicitar Reapertura de Período Cerrado"
                size="md"
            >
                <form onSubmit={onSubmitReapertura} style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
                    <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                        Solicita autorización para reabrir el corte cerrado al <strong>{reaperturaTargetPeriodo?.fecha_corte_display || reaperturaTargetPeriodo?.fecha_corte}</strong>. La solicitud será notificada al Administrador y usuarios designados.
                    </p>
                    <div>
                        <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', display: 'block', marginBottom: '0.25rem' }}>Motivo detallado de la reapertura *</label>
                        <textarea
                            rows={3}
                            required
                            minLength={10}
                            placeholder="Explique qué ajuste o documento requiere modificar en este período cerrado (mínimo 10 caracteres)..."
                            value={reaperturaMotivo}
                            onChange={e => setReaperturaMotivo(e.target.value)}
                            style={{ width: '100%', padding: '0.5rem', fontSize: '0.84rem' }}
                        />
                    </div>
                    <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                        <button type="button" onClick={onCloseReapertura} className="btn-secondary" style={{ flex: '1 1 120px' }} disabled={submitting}>
                            Cancelar
                        </button>
                        <button type="submit" className="btn-primary" style={{ flex: '2 1 160px' }} disabled={submitting}>
                            {submitting ? 'Enviando...' : 'Enviar Solicitud de Reapertura'}
                        </button>
                    </div>
                </form>
            </Modal>
        </>
    );
}

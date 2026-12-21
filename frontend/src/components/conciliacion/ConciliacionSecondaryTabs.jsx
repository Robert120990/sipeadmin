import React from 'react';
import { Paperclip, X, Sparkles, Link2, ArrowRightLeft, Plus, Lock, Unlink, Trash2 } from 'lucide-react';

export default function ConciliacionSecondaryTabs({
    activeTab,
    filteredSugerenciasCP,
    filteredSugerenciasEspejo,
    filteredTransferenciasVinculadas,
    filteredCruces,
    loadingCruces,
    resumen,
    submitting,
    canManageConciliacion = true,
    canDeleteMovimiento = false,
    onOpenReceiptLightbox,
    onVincularControlPago,
    onVincularEspejoExistente,
    onConciliarSingle,
    onDesconciliarCruce,
    onDeleteTransferencia,
    onNavigateNuevaTransferencia,
    onNavigateVerContraparte,
    formatMoney,
    formatCruceTipoLabel
}) {
    if (activeTab === 'CONTROL_PAGOS') {
        return (
            <div className="card glass table-responsive" style={{ padding: 0 }}>
                <table style={{ minWidth: '960px', width: '100%', fontSize: '0.8rem' }}>
                    <thead>
                        <tr style={{ borderBottom: '1px solid var(--border)' }}>
                            <th style={{ padding: '0.45rem 0.5rem', textAlign: 'left', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em' }}>Fecha Pago</th>
                            <th style={{ padding: '0.45rem 0.5rem', textAlign: 'left', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em' }}>Tipo / Método</th>
                            <th style={{ padding: '0.45rem 0.5rem', textAlign: 'left', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em' }}>Concepto / Ubicación</th>
                            <th style={{ padding: '0.45rem 0.5rem', textAlign: 'left', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em' }}>Ref. / Doc</th>
                            <th style={{ padding: '0.45rem 0.5rem', textAlign: 'right', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em' }}>Monto</th>
                            <th style={{ padding: '0.45rem 0.5rem', textAlign: 'left', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em' }}>Coincidencia Sugerida</th>
                            <th style={{ padding: '0.45rem 0.5rem', textAlign: 'center', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em' }}>Acciones</th>
                        </tr>
                    </thead>
                    <tbody>
                        {filteredSugerenciasCP.length === 0 ? (
                            <tr>
                                <td colSpan={7} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                                    No hay pagos bancarios pendientes de conciliar desde Control de Pagos para esta cuenta.
                                </td>
                            </tr>
                        ) : filteredSugerenciasCP.map(sug => (
                            <tr key={sug.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                                <td style={{ padding: '0.45rem 0.5rem', whiteSpace: 'nowrap' }}>{sug.fecha_pago_display || sug.fecha_pago}</td>
                                <td style={{ padding: '0.45rem 0.5rem', whiteSpace: 'nowrap' }}>
                                    <span style={{
                                        padding: '0.15rem 0.45rem',
                                        borderRadius: '5px',
                                        fontSize: '0.72rem',
                                        fontWeight: 700,
                                        backgroundColor: sug.tipo_operacion === 'CXC' ? 'rgba(16, 185, 129, 0.18)' : 'rgba(99, 102, 241, 0.18)',
                                        color: sug.tipo_operacion === 'CXC' ? '#34d399' : '#c7d2fe'
                                    }}>
                                        {sug.tipo_operacion} · {sug.metodo_pago}
                                    </span>
                                </td>
                                <td style={{ padding: '0.45rem 0.5rem' }}>
                                    <div style={{ fontWeight: 700 }}>{sug.descripcion_ref || 'Pago'}</div>
                                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                                        {sug.ubicacion || 'General'}
                                        {sug.beneficiario ? ` · A favor de: ${sug.beneficiario}` : ''}
                                        {sug.notas ? ` · ${sug.notas}` : ''}
                                        {(sug.comprobantes_count > 0 || sug.comprobante_url || sug.signed_url) && (
                                            <> · <button
                                                type="button"
                                                onClick={() => onOpenReceiptLightbox(sug, 0, 'Control de Pagos')}
                                                style={{ background: 'none', border: 'none', padding: 0, color: '#38bdf8', cursor: 'pointer', fontSize: '0.72rem', fontWeight: 600, textDecoration: 'underline', display: 'inline-flex', alignItems: 'center', gap: '3px' }}
                                            >
                                                <Paperclip size={11} /> Ver comprobante ({sug.comprobantes_count || sug.comprobantes?.length || 1})
                                            </button></>
                                        )}
                                    </div>
                                </td>
                                <td style={{ padding: '0.45rem 0.5rem' }}>{sug.referencia_doc || '—'}</td>
                                <td style={{ padding: '0.45rem 0.5rem', textAlign: 'right', fontWeight: 800, color: sug.tipo_operacion === 'CXC' ? '#34d399' : '#f87171', whiteSpace: 'nowrap' }}>
                                    {sug.tipo_operacion === 'CXC' ? '+' : '-'}${formatMoney(sug.monto)}
                                </td>
                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem' }}>
                                    {sug.suggested_match ? (
                                        <div style={{ color: '#6ee7b7' }}>
                                            <strong>{sug.suggested_match.origen_tipo} #{sug.suggested_match.documento || sug.suggested_match.id}</strong> · {sug.suggested_match.fecha_display}
                                            <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>{sug.suggested_match.concepto}</div>
                                        </div>
                                    ) : (
                                        <span style={{ color: 'var(--text-muted)' }}>Sin movimiento en chequera aún</span>
                                    )}
                                </td>
                                <td style={{ padding: '0.45rem 0.5rem', textAlign: 'center', whiteSpace: 'nowrap' }}>
                                    <div style={{ display: 'inline-flex', gap: '0.35rem', alignItems: 'center' }}>
                                        {sug.suggested_match ? (
                                            <button
                                                type="button"
                                                disabled={submitting}
                                                className="btn-primary"
                                                style={{ height: '28px', padding: '0 0.65rem', fontSize: '0.72rem' }}
                                                onClick={() => onVincularControlPago(sug, 'VINCULAR')}
                                            >
                                                Vincular y Conciliar
                                            </button>
                                        ) : (
                                            <button
                                                type="button"
                                                disabled={submitting}
                                                className="btn-primary"
                                                style={{ height: '28px', padding: '0 0.65rem', fontSize: '0.72rem' }}
                                                onClick={() => onVincularControlPago(sug, 'CREAR_Y_CONCILIAR')}
                                            >
                                                Crear Mov. y Conciliar
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            disabled={submitting}
                                            className="btn-secondary"
                                            style={{ height: '28px', padding: '0 0.5rem', fontSize: '0.72rem' }}
                                            onClick={() => onVincularControlPago(sug, 'DESCARTAR')}
                                            title="Descartar sugerencia"
                                        >
                                            <X size={13} />
                                        </button>
                                    </div>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        );
    }

    if (activeTab === 'TRANSFERENCIAS') {
        return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
                {filteredSugerenciasEspejo.length > 0 && (
                    <div className="card glass table-responsive" style={{ padding: 0, border: '1px solid rgba(139, 92, 246, 0.4)' }}>
                        <div style={{ padding: '0.65rem 1rem', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', background: 'rgba(139, 92, 246, 0.08)' }}>
                            <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#c4b5fd', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                                <Sparkles size={15} /> Posibles Transferencias Internas sin Vincular ({filteredSugerenciasEspejo.length})
                            </div>
                            <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                                Emparejadas automáticamente por monto exacto, dirección opuesta y ventana de fechas (±5 días)
                            </span>
                        </div>
                        <table style={{ minWidth: '940px', width: '100%', fontSize: '0.8rem' }}>
                            <thead>
                                <tr style={{ borderBottom: '1px solid var(--border)' }}>
                                    <th style={{ padding: '0.45rem 0.5rem', textAlign: 'left', fontSize: '0.74rem', textTransform: 'uppercase' }}>Mov. Cuenta Actual</th>
                                    <th style={{ padding: '0.45rem 0.5rem', textAlign: 'left', fontSize: '0.74rem', textTransform: 'uppercase' }}>Mov. Espejo Detectado (Otra Cuenta)</th>
                                    <th style={{ padding: '0.45rem 0.5rem', textAlign: 'left', fontSize: '0.74rem', textTransform: 'uppercase' }}>Motivo / Confianza</th>
                                    <th style={{ padding: '0.45rem 0.5rem', textAlign: 'right', fontSize: '0.74rem', textTransform: 'uppercase' }}>Monto</th>
                                    <th style={{ padding: '0.45rem 0.5rem', textAlign: 'center', fontSize: '0.74rem', textTransform: 'uppercase' }}>Acción</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filteredSugerenciasEspejo.map((sug, idx) => (
                                    <tr key={`${sug.movimiento_local_id}-${sug.movimiento_contraparte_id}-${idx}`} style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                                        <td style={{ padding: '0.45rem 0.5rem' }}>
                                            <div style={{ fontWeight: 700 }}>
                                                {sug.movimiento_local_direccion} · {sug.movimiento_local_fecha_display} · #{sug.movimiento_local_documento || sug.movimiento_local_id}
                                            </div>
                                            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{sug.movimiento_local_concepto}</div>
                                        </td>
                                        <td style={{ padding: '0.45rem 0.5rem' }}>
                                            <div style={{ fontWeight: 700, color: '#93c5fd' }}>
                                                {sug.contraparte_direccion} · {sug.banco_nombre} #{sug.numero_cuenta}
                                            </div>
                                            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                                                {sug.empresa_nombre} · {sug.contraparte_fecha_display} · #{sug.contraparte_documento || sug.movimiento_contraparte_id}
                                                {sug.intercompany && <span style={{ marginLeft: '6px', color: '#c4b5fd', fontWeight: 700 }}>(Inter-Empresa)</span>}
                                            </div>
                                        </td>
                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem' }}>
                                            <span style={{
                                                padding: '0.12rem 0.4rem',
                                                borderRadius: '4px',
                                                fontSize: '0.68rem',
                                                fontWeight: 700,
                                                background: sug.confianza === 'ALTA' ? 'rgba(16, 185, 129, 0.16)' : 'rgba(245, 158, 11, 0.16)',
                                                color: sug.confianza === 'ALTA' ? '#34d399' : '#fbbf24',
                                                marginRight: '6px'
                                            }}>
                                                {sug.confianza}
                                            </span>
                                            <span style={{ color: 'var(--text-muted)' }}>{sug.motivo}</span>
                                        </td>
                                        <td style={{ padding: '0.45rem 0.5rem', textAlign: 'right', fontWeight: 800 }}>
                                            ${formatMoney(sug.monto)}
                                        </td>
                                        <td style={{ padding: '0.45rem 0.5rem', textAlign: 'center' }}>
                                            <button
                                                type="button"
                                                disabled={submitting}
                                                onClick={() => onVincularEspejoExistente(sug)}
                                                className="btn-primary"
                                                style={{ height: '28px', padding: '0 0.7rem', fontSize: '0.72rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                                            >
                                                <Link2 size={13} /> Vincular Transferencia
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}

                <div className="card glass table-responsive" style={{ padding: 0 }}>
                    <div style={{ padding: '0.65rem 1rem', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                        <div style={{ fontSize: '0.82rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                            <ArrowRightLeft size={15} color="var(--primary)" /> Transferencias Internas Vinculadas ({filteredTransferenciasVinculadas.length})
                        </div>
                        <button
                            type="button"
                            onClick={onNavigateNuevaTransferencia}
                            className="btn-secondary"
                            style={{ height: '28px', padding: '0 0.7rem', fontSize: '0.74rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                        >
                            <Plus size={13} /> Nueva Transferencia
                        </button>
                    </div>
                    <table style={{ minWidth: '960px', width: '100%', fontSize: '0.8rem' }}>
                        <thead>
                            <tr style={{ borderBottom: '1px solid var(--border)' }}>
                                <th style={{ padding: '0.45rem 0.5rem', textAlign: 'left', fontSize: '0.74rem', textTransform: 'uppercase' }}>Correlativo / Ref</th>
                                <th style={{ padding: '0.45rem 0.5rem', textAlign: 'left', fontSize: '0.74rem', textTransform: 'uppercase' }}>Fecha</th>
                                <th style={{ padding: '0.45rem 0.5rem', textAlign: 'center', fontSize: '0.74rem', textTransform: 'uppercase' }}>Dir.</th>
                                <th style={{ padding: '0.45rem 0.5rem', textAlign: 'left', fontSize: '0.74rem', textTransform: 'uppercase' }}>Cuenta Contraparte</th>
                                <th style={{ padding: '0.45rem 0.5rem', textAlign: 'center', fontSize: '0.74rem', textTransform: 'uppercase' }}>Simetría</th>
                                <th style={{ padding: '0.45rem 0.5rem', textAlign: 'right', fontSize: '0.74rem', textTransform: 'uppercase' }}>Monto</th>
                                <th style={{ padding: '0.45rem 0.5rem', textAlign: 'center', fontSize: '0.74rem', textTransform: 'uppercase' }}>Acciones</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredTransferenciasVinculadas.length === 0 ? (
                                <tr>
                                    <td colSpan={7} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                                        No hay transferencias internas vinculadas en el rango seleccionado.
                                    </td>
                                </tr>
                            ) : filteredTransferenciasVinculadas.map(t => {
                                const isClosedTr = Boolean(
                                    resumen.periodo_cerrado_hasta && (
                                        (t.fecha_ymd && t.fecha_ymd <= resumen.periodo_cerrado_hasta) ||
                                        (t.fecha_aplicado_ymd && t.fecha_aplicado_ymd <= resumen.periodo_cerrado_hasta)
                                    )
                                );
                                const needsConcPerm = Boolean(t.conciliado || t.transfer_contraparte?.conciliado);
                                const canDeleteTr = Boolean(
                                    canDeleteMovimiento &&
                                    (!needsConcPerm || canManageConciliacion) &&
                                    !t.es_contabilizado &&
                                    !t.transfer_contraparte?.es_contabilizado &&
                                    !isClosedTr &&
                                    onDeleteTransferencia
                                );
                                return (
                                <tr key={`${t.transfer_group_id}-${t.id}`} style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                                    <td style={{ padding: '0.45rem 0.5rem', fontFamily: 'monospace', fontWeight: 700 }}>
                                        <div>{t.transfer_group_id}</div>
                                        {t.documento && t.documento !== t.transfer_group_id && (
                                            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Ref: {t.documento}</div>
                                        )}
                                    </td>
                                    <td style={{ padding: '0.45rem 0.5rem', whiteSpace: 'nowrap' }}>
                                        <div>{t.fecha_display}</div>
                                        {t.fecha_aplicado_display && (
                                            <div style={{ fontSize: '0.7rem', color: '#34d399' }}>Apl: {t.fecha_aplicado_display}</div>
                                        )}
                                    </td>
                                    <td style={{ padding: '0.45rem 0.5rem', textAlign: 'center' }}>
                                        <span style={{
                                            padding: '0.12rem 0.45rem',
                                            borderRadius: '4px',
                                            fontSize: '0.7rem',
                                            fontWeight: 700,
                                            background: t.direccion === 'CARGO' ? 'rgba(239, 68, 68, 0.16)' : 'rgba(16, 185, 129, 0.16)',
                                            color: t.direccion === 'CARGO' ? '#fca5a5' : '#6ee7b7'
                                        }}>
                                            {t.direccion === 'CARGO' ? 'SALIDA (CARGO)' : 'ENTRADA (ABONO)'}
                                        </span>
                                    </td>
                                    <td style={{ padding: '0.45rem 0.5rem' }}>
                                        {t.transfer_contraparte ? (
                                            <div>
                                                <div style={{ fontWeight: 600 }}>
                                                    {t.transfer_contraparte.banco_nombre} #{t.transfer_contraparte.numero_cuenta}
                                                </div>
                                                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                                                    {t.transfer_contraparte.empresa_nombre}
                                                    {t.transfer_contraparte.intercompany && <span style={{ marginLeft: '5px', color: '#c4b5fd', fontWeight: 700 }}>(Inter-Empresa)</span>}
                                                </div>
                                            </div>
                                        ) : <span style={{ color: 'var(--text-muted)' }}>Contraparte no disponible</span>}
                                    </td>
                                    <td style={{ padding: '0.45rem 0.5rem', textAlign: 'center', whiteSpace: 'nowrap' }}>
                                        <span style={{
                                            padding: '0.15rem 0.45rem',
                                            borderRadius: '4px',
                                            fontSize: '0.7rem',
                                            fontWeight: 700,
                                            background: t.simetrica ? 'rgba(16, 185, 129, 0.16)' : 'rgba(245, 158, 11, 0.16)',
                                            color: t.simetrica ? '#34d399' : '#fbbf24'
                                        }}>
                                            {t.estado_simetria === 'AMBAS_CONCILIADAS' ? '✓ Ambas Conciliadas'
                                                : t.estado_simetria === 'FALTA_ACTUAL' ? '⏳ Falta Conciliar Aquí'
                                                    : t.estado_simetria === 'FALTA_CONTRAPARTE' ? '◐ Falta Contraparte'
                                                        : '⏳ Ambas Pendientes'}
                                        </span>
                                        {t.transfer_contraparte?.conciliado && t.transfer_contraparte?.fecha_aplicado_display && (
                                            <div style={{ fontSize: '0.68rem', color: '#34d399', marginTop: '2px' }}>
                                                Contraparte apl: {t.transfer_contraparte.fecha_aplicado_display}
                                            </div>
                                        )}
                                        {t.estado_simetria === 'FALTA_CONTRAPARTE' && t.transfer_contraparte?.numero_cuenta && (
                                            <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                                                Pendiente en #{t.transfer_contraparte.numero_cuenta}
                                            </div>
                                        )}
                                    </td>
                                    <td style={{ padding: '0.45rem 0.5rem', textAlign: 'right', fontWeight: 800, color: t.direccion === 'CARGO' ? '#ef4444' : '#10b981' }}>
                                        ${formatMoney(t.monto)}
                                    </td>
                                    <td style={{ padding: '0.45rem 0.5rem', textAlign: 'center' }}>
                                        <div style={{ display: 'inline-flex', gap: '0.35rem', flexWrap: 'wrap', justifyContent: 'center' }}>
                                            {!t.conciliado && canManageConciliacion && (
                                                <button
                                                    type="button"
                                                    disabled={submitting}
                                                    onClick={() => onConciliarSingle({ ...t, origen_tipo: 'MOV' })}
                                                    className="btn-primary"
                                                    style={{ height: '26px', padding: '0 0.55rem', fontSize: '0.7rem', background: '#10b981' }}
                                                >
                                                    Conciliar Aquí
                                                </button>
                                            )}
                                            {t.transfer_contraparte && (
                                                <button
                                                    type="button"
                                                    onClick={() => onNavigateVerContraparte(t.transfer_contraparte)}
                                                    className="btn-secondary"
                                                    style={{ height: '26px', padding: '0 0.55rem', fontSize: '0.7rem' }}
                                                >
                                                    Ver Contraparte
                                                </button>
                                            )}
                                            {canDeleteTr && (
                                                <button
                                                    type="button"
                                                    disabled={submitting}
                                                    onClick={() => onDeleteTransferencia({ ...t, es_transferencia_interna: true, origen_tipo: 'MOV' })}
                                                    className="icon-btn"
                                                    title={needsConcPerm ? `Desconciliar y eliminar transferencia ${t.transfer_group_id} en ambas cuentas` : `Eliminar transferencia ${t.transfer_group_id} en ambas cuentas`}
                                                    style={{ padding: '4px', color: '#ef4444' }}
                                                >
                                                    <Trash2 size={14} />
                                                </button>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            </div>
        );
    }

    if (activeTab === 'CRUCES') {
        return (
            <div className="card glass table-responsive" style={{ padding: 0 }}>
                <table style={{ minWidth: '920px', width: '100%', fontSize: '0.8rem' }}>
                    <thead>
                        <tr style={{ borderBottom: '1px solid var(--border)' }}>
                            <th style={{ padding: '0.45rem 0.5rem', textAlign: 'left', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em' }}>Cruce</th>
                            <th style={{ padding: '0.45rem 0.5rem', textAlign: 'center', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em' }}>Tipo / Dir</th>
                            <th style={{ padding: '0.45rem 0.5rem', textAlign: 'center', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em' }}>Aplicado</th>
                            <th style={{ padding: '0.45rem 0.5rem', textAlign: 'left', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em' }}>Referencia / Concepto Banco</th>
                            <th style={{ padding: '0.45rem 0.5rem', textAlign: 'left', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em' }}>Partidas Vinculadas</th>
                            <th style={{ padding: '0.45rem 0.5rem', textAlign: 'right', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em' }}>Monto Total</th>
                            <th style={{ padding: '0.45rem 0.5rem', textAlign: 'center', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em' }}>Acciones</th>
                        </tr>
                    </thead>
                    <tbody>
                        {loadingCruces ? (
                            <tr>
                                <td colSpan={7} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                                    Cargando cruces agrupados...
                                </td>
                            </tr>
                        ) : filteredCruces.length === 0 ? (
                            <tr>
                                <td colSpan={7} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                                    No hay cruces agrupados activos para esta cuenta. Usa &ldquo;Cruce Agrupado&rdquo; en Pendientes o en el Importador de Extractos.
                                </td>
                            </tr>
                        ) : filteredCruces.map(c => {
                            const libroIts = (c.items || []).filter(i => i.lado === 'LIBRO');
                            const bancoIts = (c.items || []).filter(i => i.lado === 'BANCO');
                            const isClosedCruce = Boolean(resumen.periodo_cerrado_hasta && c.fecha_aplicado_ymd && c.fecha_aplicado_ymd <= resumen.periodo_cerrado_hasta);
                            return (
                                <tr key={c.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                                    <td style={{ padding: '0.45rem 0.5rem', fontWeight: 700, fontFamily: 'monospace' }}>#{c.id}</td>
                                    <td style={{ padding: '0.45rem 0.5rem', textAlign: 'center', whiteSpace: 'nowrap' }}>
                                        <span style={{
                                            padding: '0.15rem 0.45rem',
                                            borderRadius: '4px',
                                            fontSize: '0.72rem',
                                            fontWeight: 700,
                                            background: 'rgba(99, 102, 241, 0.18)',
                                            color: '#a5b4fc'
                                        }}>
                                            {formatCruceTipoLabel(c.tipo_cruce)} · {c.direccion}
                                        </span>
                                    </td>
                                    <td style={{ padding: '0.45rem 0.5rem', textAlign: 'center', color: '#10b981', whiteSpace: 'nowrap' }}>
                                        {c.fecha_aplicado_display || c.fecha_aplicado_ymd}
                                    </td>
                                    <td style={{ padding: '0.45rem 0.5rem' }}>
                                        <div style={{ fontWeight: 600 }}>{c.referencia_banco || 'Sin ref.'}</div>
                                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                                            {c.concepto_banco || c.notas || '-'}
                                        </div>
                                    </td>
                                    <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem' }}>
                                        <div>
                                            <strong style={{ color: '#93c5fd' }}>Libros ({libroIts.length}):</strong>{' '}
                                            {libroIts.map(it => `${it.origen_tipo}#${it.documento || it.entidad_id} ($${formatMoney(it.monto)})`).join(', ') || '-'}
                                        </div>
                                        <div style={{ color: 'var(--text-muted)' }}>
                                            <strong style={{ color: '#6ee7b7' }}>Banco ({bancoIts.length}):</strong>{' '}
                                            {bancoIts.map(it => `${it.origen_tipo}${it.documento ? `#${it.documento}` : ''} ($${formatMoney(it.monto)})`).join(', ') || '-'}
                                        </div>
                                    </td>
                                    <td style={{ padding: '0.45rem 0.5rem', textAlign: 'right', fontWeight: 800, whiteSpace: 'nowrap', color: c.direccion === 'CARGO' ? '#ef4444' : '#10b981' }}>
                                        ${formatMoney(c.monto_total)}
                                    </td>
                                    <td style={{ padding: '0.45rem 0.5rem', textAlign: 'center' }}>
                                        {isClosedCruce ? (
                                            <span title="Período cerrado" style={{ color: 'var(--text-muted)' }}><Lock size={14} /></span>
                                        ) : (
                                            <button
                                                type="button"
                                                disabled={submitting}
                                                onClick={() => onDesconciliarCruce(c.id)}
                                                className="btn-secondary"
                                                style={{ height: '28px', padding: '0 0.6rem', fontSize: '0.72rem', color: '#f87171', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                                            >
                                                <Unlink size={13} /> Desconciliar
                                            </button>
                                        )}
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        );
    }

    return null;
}

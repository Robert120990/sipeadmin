import React from 'react';
import { Paperclip } from 'lucide-react';
import Modal from '../Modal';
import { getTipoRemesaBadgeMeta } from '../../utils/tipoRemesaUtils';

export default function DocumentDetailModal({
    open,
    onClose,
    selectedItem,
    renderTipoBadge,
    formatMoney,
    getAgingBadgeMeta,
    formatCruceTipoLabel,
    onNavigateContraparte,
    onOpenComprobantes
}) {
    return (
        <Modal
            open={open}
            onClose={onClose}
            title={`Detalle de ${selectedItem?.origen_tipo === 'CK' ? 'Cheque' : 'Movimiento Bancario'}`}
            size="md"
        >
            {selectedItem && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem', fontSize: '0.88rem' }}>
                    <div className="form-grid form-grid-2">
                        <div>
                            <span style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>Tipo de Documento:</span>
                            <div style={{ fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap', marginTop: '0.15rem' }}>
                                {renderTipoBadge(selectedItem.tipo, selectedItem.tipo_remesa_descripcion)}
                                <span>
                                    {selectedItem.origen_tipo === 'CK'
                                        ? 'Cheque'
                                        : (selectedItem.tipo_remesa_descripcion || getTipoRemesaBadgeMeta(selectedItem.tipo).label)}
                                </span>
                            </div>
                        </div>
                        <div>
                            <span style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>Número Documento / Cheque:</span>
                            <div style={{ fontWeight: 'bold', fontFamily: 'monospace' }}>{selectedItem.documento || 'N/A'}</div>
                        </div>
                        <div>
                            <span style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>Fecha de Emisión:</span>
                            <div>{selectedItem.fecha_display || '-'}</div>
                        </div>
                        <div>
                            <span style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>Fecha Aplicado / Conciliado:</span>
                            <div style={{ color: selectedItem.fecha_aplicado ? '#10b981' : '#f59e0b', fontWeight: '600' }}>
                                {selectedItem.fecha_aplicado_display || 'Pendiente en Tránsito'}
                            </div>
                        </div>
                        <div>
                            <span style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>Monto:</span>
                            <div style={{ fontSize: '1.05rem', fontWeight: '800', color: 'var(--primary)' }}>
                                ${formatMoney(selectedItem.monto_display || selectedItem.monto)}
                            </div>
                        </div>
                        <div>
                            <span style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>Número de Partida / Cód. Cta:</span>
                            <div>{selectedItem.num_partida || 'Sin partida'}{selectedItem.cod_cta ? ` · Cta: ${selectedItem.cod_cta}` : ''}</div>
                        </div>
                    </div>

                    {selectedItem.origen_tipo === 'CK' && selectedItem.dias_circulacion !== undefined && selectedItem.dias_circulacion !== null && (
                        <div style={{
                            padding: '0.55rem 0.75rem',
                            borderRadius: 'var(--border-radius)',
                            background: getAgingBadgeMeta(selectedItem).bg,
                            border: `1px solid ${getAgingBadgeMeta(selectedItem).border}`,
                            color: getAgingBadgeMeta(selectedItem).color,
                            fontSize: '0.8rem',
                            fontWeight: 700,
                            display: 'flex',
                            justifyContent: 'space-between',
                            flexWrap: 'wrap',
                            gap: '0.5rem'
                        }}>
                            <span>Antigüedad en Circulación: {selectedItem.dias_circulacion} días</span>
                            <span>{selectedItem.label || getAgingBadgeMeta(selectedItem).text}</span>
                        </div>
                    )}

                    {selectedItem.cruce_id && (
                        <div style={{ padding: '0.5rem 0.75rem', borderRadius: 'var(--border-radius)', background: 'rgba(99, 102, 241, 0.14)', border: '1px solid rgba(99, 102, 241, 0.35)', fontSize: '0.8rem', color: '#a5b4fc' }}>
                            Vinculado al <strong>Cruce Agrupado #{selectedItem.cruce_id}</strong> ({formatCruceTipoLabel(selectedItem.cruce_tipo)})
                        </div>
                    )}

                    {selectedItem.es_transferencia_interna && (
                        <div style={{
                            padding: '0.65rem 0.85rem',
                            borderRadius: 'var(--border-radius)',
                            background: 'rgba(139, 92, 246, 0.12)',
                            border: '1px solid rgba(139, 92, 246, 0.35)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '0.45rem',
                            fontSize: '0.8rem'
                        }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.4rem', color: '#c4b5fd', fontWeight: 700 }}>
                                <span>⇄ Transferencia Interna · {selectedItem.transfer_group_id}</span>
                                {selectedItem.transfer_contraparte && (
                                    <span style={{ color: selectedItem.transfer_contraparte.conciliado ? '#34d399' : '#fbbf24' }}>
                                        {selectedItem.transfer_contraparte.conciliado
                                            ? `Contraparte Conciliada (${selectedItem.transfer_contraparte.fecha_aplicado_display || ''})`
                                            : 'Contraparte Pendiente en Tránsito'}
                                    </span>
                                )}
                            </div>
                            {selectedItem.transfer_contraparte ? (
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                                    <div>
                                        <div style={{ fontWeight: 600 }}>
                                            {selectedItem.transfer_contraparte.banco_nombre} #{selectedItem.transfer_contraparte.numero_cuenta} ({selectedItem.transfer_contraparte.cuenta_nombre})
                                        </div>
                                        <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                                            {selectedItem.transfer_contraparte.empresa_nombre} · {selectedItem.transfer_contraparte.direccion}
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => onNavigateContraparte?.(selectedItem.transfer_contraparte)}
                                        className="btn-secondary"
                                        style={{ height: '30px', padding: '0 0.7rem', fontSize: '0.75rem' }}
                                    >
                                        Ir a Conciliación Contraparte
                                    </button>
                                </div>
                            ) : (
                                <div style={{ color: 'var(--text-muted)', fontSize: '0.76rem' }}>
                                    No se encontró la contraparte activa para el grupo {selectedItem.transfer_group_id}.
                                </div>
                            )}
                        </div>
                    )}

                    {selectedItem.beneficiario && (
                        <div>
                            <span style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>Beneficiario:</span>
                            <div style={{ fontWeight: '600' }}>{selectedItem.beneficiario}</div>
                        </div>
                    )}

                    <div>
                        <span style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>Concepto / Descripción:</span>
                        <div style={{ background: 'rgba(255,255,255,0.05)', padding: '0.6rem', borderRadius: 'var(--border-radius)' }}>
                            {selectedItem.concepto || '-'}
                        </div>
                    </div>

                    {selectedItem.origen_tipo === 'MOV' && (selectedItem.comprobantes_count > 0 || selectedItem.comprobante_url || selectedItem.signed_url) && (
                        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                            <button
                                type="button"
                                onClick={onOpenComprobantes}
                                className="btn-primary"
                                style={{ height: '36px', display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.82rem' }}
                            >
                                <Paperclip size={15} /> Ver Comprobantes ({selectedItem.comprobantes_count || selectedItem.comprobantes?.length || 1})
                            </button>
                        </div>
                    )}
                </div>
            )}
        </Modal>
    );
}

import React from 'react';
import Modal from '../Modal';
import ConceptoAutocomplete from '../ConceptoAutocomplete';

export default function CruceAgrupadoModal({
    open,
    onClose,
    cruceBancoMode,
    setCruceBancoMode,
    cruceModalSummary,
    pendientes,
    cruceLibroKeys,
    setCruceLibroKeys,
    cruceBancoPendingKeys,
    setCruceBancoPendingKeys,
    cruceManualBanco,
    setCruceManualBanco,
    selectedCuentaId,
    currentCuenta,
    cuentaInfo,
    submitting,
    onSubmit,
    getRowDirection,
    formatMoney,
    formatCruceTipoLabel
}) {
    const activeEmpresaId = currentCuenta?.empresa_id || cuentaInfo?.empresa_id;
    const activeBancoCodigo = currentCuenta?.banco_codigo || cuentaInfo?.banco_codigo;

    return (
        <Modal
            open={open}
            onClose={onClose}
            title="Cruce Agrupado (N:1 / 1:N / N:M)"
            size="lg"
        >
            <form onSubmit={onSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', borderBottom: '1px solid var(--border)', paddingBottom: '0.5rem' }}>
                    <button
                        type="button"
                        onClick={() => setCruceBancoMode('EXTRACTO')}
                        className={cruceBancoMode === 'EXTRACTO' ? 'btn-primary' : 'btn-secondary'}
                        style={{ height: '32px', padding: '0 0.85rem', fontSize: '0.78rem' }}
                    >
                        Contra Movimiento del Banco (Extracto)
                    </button>
                    <button
                        type="button"
                        onClick={() => setCruceBancoMode('PENDIENTE')}
                        className={cruceBancoMode === 'PENDIENTE' ? 'btn-primary' : 'btn-secondary'}
                        style={{ height: '32px', padding: '0 0.85rem', fontSize: '0.78rem' }}
                    >
                        Contra Partidas Pendientes (Misma Dirección)
                    </button>
                </div>

                <div>
                    <div style={{ fontSize: '0.78rem', fontWeight: 700, marginBottom: '0.3rem', color: 'var(--text-muted)' }}>
                        1. Partidas en Libros Seleccionadas ({cruceModalSummary.libroItems.length}):
                    </div>
                    <div style={{ maxHeight: '170px', overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 'var(--border-radius)', padding: '0.5rem', display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                        {pendientes.map(p => {
                            const checked = cruceLibroKeys.has(p.key);
                            return (
                                <label key={p.key} style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.78rem', cursor: 'pointer', userSelect: 'none' }}>
                                    <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={() => {
                                            setCruceLibroKeys(prev => {
                                                const n = new Set(prev);
                                                if (n.has(p.key)) n.delete(p.key);
                                                else n.add(p.key);
                                                return n;
                                            });
                                        }}
                                        style={{ width: '16px', height: '16px' }}
                                    />
                                    <span>{p.fecha_display} · {getRowDirection(p)} · {p.origen_tipo}#{p.documento || p.id} · <strong>${formatMoney(p.monto_display || p.monto)}</strong> — {p.concepto}</span>
                                </label>
                            );
                        })}
                    </div>
                </div>

                {cruceBancoMode === 'EXTRACTO' ? (
                    <div className="form-grid form-grid-2" style={{ gap: '0.75rem' }}>
                        <div>
                            <label style={{ fontSize: '0.76rem', color: 'var(--text-muted)', display: 'block', marginBottom: '0.2rem' }}>Monto Banco ($)*:</label>
                            <input
                                type="number"
                                step="0.01"
                                required
                                value={cruceManualBanco.monto_banco}
                                onChange={e => setCruceManualBanco(prev => ({ ...prev, monto_banco: e.target.value }))}
                                style={{ width: '100%', height: '36px', fontWeight: 700, fontSize: '0.88rem' }}
                            />
                        </div>
                        <div>
                            <label style={{ fontSize: '0.76rem', color: 'var(--text-muted)', display: 'block', marginBottom: '0.2rem' }}>Fecha Aplicado*:</label>
                            <input
                                type="date"
                                required
                                value={cruceManualBanco.fecha_aplicado}
                                onChange={e => setCruceManualBanco(prev => ({ ...prev, fecha_aplicado: e.target.value }))}
                                style={{ width: '100%', height: '36px', fontSize: '0.825rem' }}
                            />
                        </div>
                        <div>
                            <label style={{ fontSize: '0.76rem', color: 'var(--text-muted)', display: 'block', marginBottom: '0.2rem' }}>Referencia / Doc. Banco:</label>
                            <input
                                type="text"
                                value={cruceManualBanco.referencia_banco}
                                onChange={e => setCruceManualBanco(prev => ({ ...prev, referencia_banco: e.target.value.toUpperCase() }))}
                                placeholder="Ej: LOTE-9001"
                                style={{ width: '100%', height: '36px', fontSize: '0.825rem' }}
                            />
                        </div>
                        <div>
                            <label style={{ fontSize: '0.76rem', color: 'var(--text-muted)', display: 'block', marginBottom: '0.2rem' }}>Concepto Banco / Notas:</label>
                            <ConceptoAutocomplete
                                value={cruceManualBanco.concepto_banco}
                                onChange={(val) => setCruceManualBanco(prev => ({ ...prev, concepto_banco: val }))}
                                onSelectMeta={(item) => {
                                    if (!item) return;
                                    setCruceManualBanco(prev => ({
                                        ...prev,
                                        ...(item.cod_cta && !String(prev.cod_cta || '').trim() ? { cod_cta: item.cod_cta } : {}),
                                        ...(item.tipo_remesa_id && !prev.tipo_remesa_id ? { tipo_remesa_id: item.tipo_remesa_id } : {})
                                    }));
                                }}
                                context={{
                                    cuenta_bancaria_id: selectedCuentaId || currentCuenta?.id,
                                    empresa_id: activeEmpresaId,
                                    banco_codigo: activeBancoCodigo,
                                    signo: cruceModalSummary.direccion || undefined,
                                    monto: cruceManualBanco.monto_banco !== '' && cruceManualBanco.monto_banco !== undefined ? Number(cruceManualBanco.monto_banco) : undefined,
                                    concepto_banco: cruceManualBanco.concepto_banco || undefined
                                }}
                                placeholder="Ej: Liquidación agrupada POS"
                            />
                        </div>
                    </div>
                ) : (
                    <div>
                        <div style={{ fontSize: '0.78rem', fontWeight: 700, marginBottom: '0.3rem', color: 'var(--text-muted)' }}>
                            2. Partidas Lado Banco ({cruceModalSummary.bancoItemsPayload.length}):
                        </div>
                        <div style={{ maxHeight: '150px', overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 'var(--border-radius)', padding: '0.5rem', display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                            {pendientes.filter(p => !cruceLibroKeys.has(p.key)).map(p => {
                                const checked = cruceBancoPendingKeys.has(p.key);
                                return (
                                    <label key={p.key} style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.78rem', cursor: 'pointer', userSelect: 'none' }}>
                                        <input
                                            type="checkbox"
                                            checked={checked}
                                            onChange={() => {
                                                setCruceBancoPendingKeys(prev => {
                                                    const n = new Set(prev);
                                                    if (n.has(p.key)) n.delete(p.key);
                                                    else n.add(p.key);
                                                    return n;
                                                });
                                            }}
                                            style={{ width: '16px', height: '16px' }}
                                        />
                                        <span>{p.fecha_display} · {getRowDirection(p)} · {p.origen_tipo}#{p.documento || p.id} · <strong>${formatMoney(p.monto_display || p.monto)}</strong> — {p.concepto}</span>
                                    </label>
                                );
                            })}
                        </div>
                    </div>
                )}

                <div className="card glass" style={{ padding: '0.7rem 0.9rem', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.65rem', fontSize: '0.8rem' }}>
                    <span>Suma Libros: <strong>${formatMoney(cruceModalSummary.sumLibro)}</strong></span>
                    <span>Suma Banco: <strong>${formatMoney(cruceModalSummary.sumBanco)}</strong></span>
                    <span style={{ color: Math.abs(cruceModalSummary.diff) <= 0.005 ? '#10b981' : '#f87171', fontWeight: 800 }}>
                        Diferencia: ${formatMoney(cruceModalSummary.diff)}
                    </span>
                    <span style={{ color: cruceModalSummary.sameDirection ? '#93c5fd' : '#f87171' }}>
                        {!cruceModalSummary.sameDirection
                            ? 'Las partidas deben ser todas CARGO o todas ABONO'
                            : (cruceModalSummary.tipoCruce ? `Tipo: ${formatCruceTipoLabel(cruceModalSummary.tipoCruce)} (${cruceModalSummary.direccion})` : 'Seleccione N:1, 1:N o N:M')}
                    </span>
                </div>

                <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                    <button type="button" onClick={onClose} className="btn-secondary" style={{ flex: '1 1 120px' }} disabled={submitting}>
                        Cancelar
                    </button>
                    <button type="submit" className="btn-primary" style={{ flex: '2 1 160px' }} disabled={!cruceModalSummary.isValid || submitting}>
                        {submitting ? 'Registrando Cruce...' : 'Confirmar Cruce Agrupado'}
                    </button>
                </div>
            </form>
        </Modal>
    );
}

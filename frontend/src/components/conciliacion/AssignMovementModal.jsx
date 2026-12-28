import React from 'react';
import { Plus, Link2, ArrowRightLeft, Check, Search, AlertTriangle } from 'lucide-react';
import Modal from '../Modal';
import ConceptoAutocomplete from '../ConceptoAutocomplete';
import { formatCuentaLabel, sortCuentas } from '../../utils/cuentaUtils';

export default function AssignMovementModal({
    open,
    onClose,
    assignTargetRow,
    assignTab,
    setAssignTab,
    pendientesCount,
    compatiblePendingCount = 0,
    assignFormData,
    setAssignFormData,
    opcionesTipoRemesa,
    isTransferRemesaCode,
    detectCounterpartAccountFromText,
    cuentas,
    empresas,
    selectedCuentaId,
    currentCuenta,
    cuentaInfo,
    todayStr,
    submitting,
    onSubmitCreate,
    linkSearchTerm,
    setLinkSearchTerm,
    filteredPendientesForLink,
    onLinkPending,
    renderTipoBadge,
    formatMoney
}) {
    const activeEmpresaId = currentCuenta?.empresa_id || cuentaInfo?.empresa_id;
    const activeBancoCodigo = currentCuenta?.banco_codigo || cuentaInfo?.banco_codigo;

    const cpAccountsFiltered = sortCuentas(
        cuentas.filter(c =>
            String(c.id) !== String(selectedCuentaId) &&
            (!assignFormData.empresa_contraparte_filter || String(c.empresa_codigo || c.empresa_id) === String(assignFormData.empresa_contraparte_filter))
        )
    );
    const selectedCpAcc = cuentas.find(c => String(c.id) === String(assignFormData.cuenta_contraparte_id));
    const currentAccObj = cuentas.find(c => String(c.id) === String(selectedCuentaId));
    const isIntercompany = Boolean(
        selectedCpAcc && currentAccObj &&
        Number(selectedCpAcc.empresa_id) !== Number(currentAccObj.empresa_id)
    );
    const isInterbank = Boolean(
        selectedCpAcc && currentAccObj && (
            (selectedCpAcc.banco_id && currentAccObj.banco_id && Number(selectedCpAcc.banco_id) !== Number(currentAccObj.banco_id)) ||
            (!selectedCpAcc.banco_id && selectedCpAcc.banco_nombre && currentAccObj.banco_nombre &&
                String(selectedCpAcc.banco_nombre).trim().toUpperCase() !== String(currentAccObj.banco_nombre).trim().toUpperCase())
        )
    );
    const originAcc = assignFormData.tipo === 'CARGO' ? currentAccObj : selectedCpAcc;
    const destAcc = assignFormData.tipo === 'CARGO' ? selectedCpAcc : currentAccObj;
    const mirrorDet = assignTargetRow?.transferencia_interna_detectada || null;
    const mirrorExpectedMonto = Number(mirrorDet?.movimiento_espejo_monto ?? assignTargetRow?.monto ?? 0);
    const mirrorExpectedDir = String(assignTargetRow?.tipo || '').toUpperCase();
    const hasValidEspejo = Boolean(
        assignFormData.movimiento_espejo_id &&
        mirrorDet?.tipo === 'ESPEJO_OTRA_CUENTA' &&
        mirrorDet?.cuenta_contraparte_id &&
        String(assignFormData.cuenta_contraparte_id) === String(mirrorDet.cuenta_contraparte_id) &&
        Math.abs(mirrorExpectedMonto - Number(assignFormData.monto || 0)) < 0.01 &&
        (!mirrorExpectedDir || String(assignFormData.tipo || '').toUpperCase() === mirrorExpectedDir)
    );

    const handleMainConceptoMeta = (item) => {
        if (!item) return;
        setAssignFormData(prev => {
            const next = { ...prev };
            if (item.cod_cta && !String(prev.cod_cta || '').trim()) {
                next.cod_cta = item.cod_cta;
            }
            if (!prev.tipo_remesa_id && (item.tipo_remesa_id || item.tipo_remesa_codigo)) {
                const matched = opcionesTipoRemesa.find(o =>
                    (item.tipo_remesa_id && String(o.id) === String(item.tipo_remesa_id)) ||
                    (item.tipo_remesa_codigo && String(o.codigo || o.id).toUpperCase() === String(item.tipo_remesa_codigo).toUpperCase())
                );
                if (matched) {
                    next.tipo_remesa_id = matched.id || null;
                    next.tipo_remesa_codigo = matched.codigo || matched.id;
                } else if (item.tipo_remesa_id) {
                    next.tipo_remesa_id = item.tipo_remesa_id;
                    if (item.tipo_remesa_codigo) next.tipo_remesa_codigo = item.tipo_remesa_codigo;
                }
            }
            return next;
        });
    };

    const handleContraparteConceptoMeta = (item) => {
        if (!item) return;
        setAssignFormData(prev => {
            const next = { ...prev };
            if (item.cod_cta && !String(prev.cod_cta_contraparte || '').trim()) {
                next.cod_cta_contraparte = item.cod_cta;
            }
            if (item.cod_cta && !String(prev.cod_cta || '').trim()) {
                next.cod_cta = item.cod_cta;
            }
            if (!prev.tipo_remesa_id && item.tipo_remesa_id) {
                next.tipo_remesa_id = item.tipo_remesa_id;
            }
            return next;
        });
    };

    return (
        <Modal
            open={open}
            onClose={onClose}
            title={assignTargetRow ? 'Asignar / Crear Movimiento en Conciliación' : 'Nuevo Movimiento Bancario'}
            size="lg"
        >
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                {assignTargetRow && (
                    <div style={{
                        background: 'rgba(37, 99, 235, 0.08)',
                        border: '1px solid rgba(37, 99, 235, 0.25)',
                        borderRadius: 'var(--border-radius)',
                        padding: '0.75rem 1rem',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.4rem',
                        fontSize: '0.84rem'
                    }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                            <div>
                                <span style={{ color: 'var(--text-muted)' }}>Fecha:</span> <strong>{assignTargetRow.fecha}</strong>
                                <span style={{ margin: '0 8px', opacity: 0.4 }}>|</span>
                                <span style={{ color: 'var(--text-muted)' }}>Documento:</span> <strong style={{ fontFamily: 'monospace' }}>{assignTargetRow.documento || 'Sin doc'}</strong>
                            </div>
                            <div style={{ fontSize: '1.05rem', fontWeight: '800', color: assignTargetRow.tipo === 'CARGO' ? '#ef4444' : '#10b981' }}>
                                ${formatMoney(assignTargetRow.monto)}
                            </div>
                        </div>
                        <div style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>
                            Descripción Extracto: <span style={{ color: 'var(--text)', fontWeight: '500' }}>{assignTargetRow.descripcion}</span>
                        </div>
                        {assignTargetRow.alerta_conciliado_similar && (
                            <div style={{
                                fontSize: '0.74rem',
                                color: '#fca5a5',
                                background: 'rgba(239, 68, 68, 0.12)',
                                border: '1px solid rgba(239, 68, 68, 0.38)',
                                borderRadius: '4px',
                                padding: '0.35rem 0.55rem',
                                lineHeight: 1.35
                            }}>
                                ⚠ Ya existe otro {assignTargetRow.tipo} de ${formatMoney(assignTargetRow.alerta_conciliado_similar.monto)} conciliado el {assignTargetRow.alerta_conciliado_similar.fecha_aplicado || assignTargetRow.alerta_conciliado_similar.fecha} (#{assignTargetRow.alerta_conciliado_similar.documento || assignTargetRow.alerta_conciliado_similar.id} · {String(assignTargetRow.alerta_conciliado_similar.concepto || '').slice(0, 42)}). Verifique antes de crear o conciliar.
                            </div>
                        )}
                    </div>
                )}

                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', borderBottom: '1px solid var(--border)', paddingBottom: '0.5rem' }}>
                    <button
                        type="button"
                        onClick={() => setAssignTab('CREAR')}
                        className={assignTab === 'CREAR' ? 'btn-primary' : 'btn-secondary'}
                        style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.4rem 1rem', fontSize: '0.82rem', fontWeight: '600' }}
                    >
                        <Plus size={15} /> Crear Nuevo Movimiento
                    </button>
                    {assignTargetRow && (
                        <button
                            type="button"
                            onClick={() => setAssignTab('VINCULAR')}
                            className={assignTab === 'VINCULAR' ? 'btn-primary' : 'btn-secondary'}
                            style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.4rem 1rem', fontSize: '0.82rem', fontWeight: '600' }}
                        >
                            <Link2 size={15} /> Vincular a Pendiente Existente ({compatiblePendingCount > 0 ? `${compatiblePendingCount} coinciden · ` : ''}{pendientesCount})
                        </button>
                    )}
                </div>

                {assignTab === 'CREAR' && (
                    <form onSubmit={onSubmitCreate} style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
                        <div>
                            <label style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: '0.3rem', display: 'block' }}>Tipo de Operación:</label>
                            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                                <button
                                    type="button"
                                    onClick={() => setAssignFormData(prev => ({
                                        ...prev,
                                        tipo: 'CARGO',
                                        usar_espejo_existente: (mirrorExpectedDir && mirrorExpectedDir !== 'CARGO') ? false : prev.usar_espejo_existente
                                    }))}
                                    className={assignFormData.tipo === 'CARGO' ? 'btn-primary' : 'btn-secondary'}
                                    style={{
                                        flex: '1 1 140px',
                                        height: '36px',
                                        background: assignFormData.tipo === 'CARGO' ? '#dc2626' : undefined,
                                        color: '#fff',
                                        fontWeight: '700',
                                        fontSize: '0.82rem'
                                    }}
                                >
                                    CARGO / Salida (Débito)
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setAssignFormData(prev => ({
                                        ...prev,
                                        tipo: 'ABONO',
                                        usar_espejo_existente: (mirrorExpectedDir && mirrorExpectedDir !== 'ABONO') ? false : prev.usar_espejo_existente
                                    }))}
                                    className={assignFormData.tipo === 'ABONO' ? 'btn-primary' : 'btn-secondary'}
                                    style={{
                                        flex: '1 1 140px',
                                        height: '36px',
                                        background: assignFormData.tipo === 'ABONO' ? '#10b981' : undefined,
                                        color: '#fff',
                                        fontWeight: '700',
                                        fontSize: '0.82rem'
                                    }}
                                >
                                    ABONO / Entrada (Crédito)
                                </button>
                            </div>
                        </div>

                        <div className="form-grid form-grid-2" style={{ gap: '0.75rem' }}>
                            <div>
                                <label style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: '0.25rem', display: 'block' }}>Tipo Documento / Remesa:</label>
                                <select
                                    value={assignFormData.tipo_remesa_codigo}
                                    onChange={e => {
                                        const cod = e.target.value;
                                        const tr = opcionesTipoRemesa.find(o => String(o.codigo || o.id) === String(cod));
                                        const isTr = isTransferRemesaCode(cod);
                                        setAssignFormData(prev => {
                                            let nextCpId = prev.cuenta_contraparte_id;
                                            if (isTr && !nextCpId) {
                                                const autoMatch = detectCounterpartAccountFromText(
                                                    prev.concepto || assignTargetRow?.descripcion || '',
                                                    cuentas,
                                                    selectedCuentaId
                                                );
                                                if (autoMatch?.id) nextCpId = String(autoMatch.id);
                                            }
                                            return {
                                                ...prev,
                                                tipo_remesa_codigo: cod,
                                                tipo_remesa_id: tr?.id || null,
                                                es_transferencia_interna: isTr,
                                                cuenta_contraparte_id: nextCpId
                                            };
                                        });
                                    }}
                                    style={{ width: '100%', height: '36px', borderRadius: 'var(--border-radius)', fontSize: '0.825rem' }}
                                >
                                    {opcionesTipoRemesa.map(tr => (
                                        <option key={tr.codigo || tr.id} value={tr.codigo || tr.id}>
                                            {tr.option_label || `${tr.codigo || tr.id} - ${tr.descripcion}`}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div>
                                <label style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: '0.25rem', display: 'block' }}>No. Documento / Cheque:</label>
                                <input
                                    type="text"
                                    value={assignFormData.documento}
                                    onChange={e => setAssignFormData({ ...assignFormData, documento: e.target.value.toUpperCase() })}
                                    placeholder="Ej: 4165523"
                                    style={{ width: '100%', height: '36px', textTransform: 'uppercase', fontFamily: 'monospace', fontSize: '0.825rem' }}
                                />
                            </div>

                            <div>
                                <label style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: '0.25rem', display: 'block' }}>Fecha Emisión:</label>
                                <input
                                    type="date"
                                    value={assignFormData.fecha}
                                    onChange={e => setAssignFormData({ ...assignFormData, fecha: e.target.value })}
                                    style={{ width: '100%', height: '36px', fontSize: '0.825rem' }}
                                    required
                                />
                            </div>

                            <div>
                                <label style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: '0.25rem', display: 'block' }}>Fecha Aplicado / Conciliación:</label>
                                <input
                                    type="date"
                                    value={assignFormData.fecha_aplicado}
                                    onChange={e => setAssignFormData({ ...assignFormData, fecha_aplicado: e.target.value })}
                                    disabled={!assignFormData.aplicar_inmediatamente}
                                    style={{ width: '100%', height: '36px', opacity: assignFormData.aplicar_inmediatamente ? 1 : 0.5, fontSize: '0.825rem' }}
                                    required={assignFormData.aplicar_inmediatamente}
                                />
                            </div>

                            <div>
                                <label style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: '0.25rem', display: 'block' }}>Código Cuenta Contable (opcional):</label>
                                <input
                                    type="text"
                                    value={assignFormData.cod_cta || ''}
                                    onChange={e => setAssignFormData({ ...assignFormData, cod_cta: e.target.value })}
                                    placeholder="Ej: 1102-01"
                                    style={{ width: '100%', height: '36px', fontSize: '0.825rem' }}
                                />
                            </div>

                            <div>
                                <label style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: '0.25rem', display: 'block' }}>No. Partida (opcional):</label>
                                <input
                                    type="text"
                                    value={assignFormData.num_partida || ''}
                                    onChange={e => setAssignFormData({ ...assignFormData, num_partida: e.target.value })}
                                    placeholder="Ej: P-2026-01"
                                    style={{ width: '100%', height: '36px', fontSize: '0.825rem' }}
                                />
                            </div>

                            <div className="span-2">
                                <label style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: '0.25rem', display: 'block' }}>Monto ($):</label>
                                <input
                                    type="number"
                                    step="0.01"
                                    value={assignFormData.monto}
                                    onChange={e => setAssignFormData({ ...assignFormData, monto: e.target.value })}
                                    placeholder="0.00"
                                    style={{ width: '100%', height: '38px', fontWeight: 'bold', fontSize: '1rem' }}
                                    required
                                />
                            </div>

                            <div className="span-2">
                                <label style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: '0.25rem', display: 'block' }}>Concepto / Descripción:</label>
                                <ConceptoAutocomplete
                                    value={assignFormData.concepto}
                                    onChange={(val) => setAssignFormData(prev => ({ ...prev, concepto: val }))}
                                    onSelectMeta={handleMainConceptoMeta}
                                    context={{
                                        cuenta_bancaria_id: selectedCuentaId || currentCuenta?.id,
                                        empresa_id: activeEmpresaId,
                                        banco_codigo: activeBancoCodigo,
                                        signo: assignFormData.tipo || 'CARGO',
                                        monto: assignFormData.monto !== '' && assignFormData.monto !== undefined ? Number(assignFormData.monto) : undefined,
                                        concepto_banco: assignTargetRow?.descripcion || undefined
                                    }}
                                    placeholder="Descripción del movimiento..."
                                    required
                                />
                            </div>
                        </div>

                        {isTransferRemesaCode(assignFormData.tipo_remesa_codigo) && (
                            <div style={{
                                padding: '0.75rem 0.9rem',
                                borderRadius: 'var(--border-radius)',
                                background: 'rgba(139, 92, 246, 0.08)',
                                border: '1px solid rgba(139, 92, 246, 0.35)',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '0.7rem'
                            }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.8rem', fontWeight: 700, color: '#ddd6fe', cursor: 'pointer', userSelect: 'none' }}>
                                        <input
                                            type="checkbox"
                                            checked={Boolean(assignFormData.es_transferencia_interna)}
                                            onChange={e => setAssignFormData(prev => ({ ...prev, es_transferencia_interna: e.target.checked }))}
                                            style={{ width: '16px', height: '16px', cursor: 'pointer' }}
                                        />
                                        <ArrowRightLeft size={14} color="#c4b5fd" />
                                        <span>Transferencia entre cuentas internas (vincular cuenta destino / origen)</span>
                                    </label>
                                    {assignFormData.es_transferencia_interna && isIntercompany && (
                                        <span style={{
                                            fontSize: '0.72rem',
                                            padding: '0.15rem 0.45rem',
                                            borderRadius: '4px',
                                            fontWeight: 700,
                                            background: 'rgba(59, 130, 246, 0.2)',
                                            color: '#93c5fd',
                                            border: '1px solid rgba(59, 130, 246, 0.4)'
                                        }}>
                                            Inter-Empresa
                                        </span>
                                    )}
                                </div>

                                {assignFormData.es_transferencia_interna && (
                                    <>
                                        <div style={{
                                            padding: '0.45rem 0.65rem',
                                            borderRadius: '6px',
                                            background: 'rgba(15, 23, 42, 0.45)',
                                            border: '1px solid rgba(255,255,255,0.08)',
                                            display: 'flex',
                                            flexWrap: 'wrap',
                                            alignItems: 'center',
                                            gap: '0.45rem 0.75rem',
                                            fontSize: '0.76rem'
                                        }}>
                                            <span style={{ color: '#f87171', fontWeight: 700 }}>
                                                Origen (Débito −): {originAcc ? `${originAcc.banco_nombre || ''} #${originAcc.numero}` : 'Seleccione cuenta origen'}
                                            </span>
                                            <span style={{ color: '#c4b5fd', fontWeight: 700 }}>→</span>
                                            <span style={{ color: '#34d399', fontWeight: 700 }}>
                                                Destino (Crédito +): {destAcc ? `${destAcc.banco_nombre || ''} #${destAcc.numero}` : 'Seleccione cuenta destino'}
                                            </span>
                                        </div>

                                        {hasValidEspejo && (
                                            <div style={{
                                                padding: '0.45rem 0.65rem',
                                                borderRadius: '6px',
                                                background: 'rgba(124, 58, 237, 0.14)',
                                                border: '1px solid rgba(167, 139, 250, 0.35)',
                                                display: 'flex',
                                                justifyContent: 'space-between',
                                                alignItems: 'center',
                                                flexWrap: 'wrap',
                                                gap: '0.5rem',
                                                fontSize: '0.75rem'
                                            }}>
                                                <span style={{ color: '#ede9fe' }}>
                                                    Se detectó movimiento espejo #{assignFormData.movimiento_espejo_id} (${formatMoney(mirrorExpectedMonto)} · {mirrorDet?.movimiento_espejo_fecha || ''}) en esta cuenta contraparte.
                                                </span>
                                                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer', userSelect: 'none', fontWeight: 600 }}>
                                                    <input
                                                        type="checkbox"
                                                        checked={Boolean(assignFormData.usar_espejo_existente)}
                                                        onChange={e => setAssignFormData(prev => ({ ...prev, usar_espejo_existente: e.target.checked }))}
                                                        style={{ width: '16px', height: '16px' }}
                                                    />
                                                    <span>Vincular con espejo existente</span>
                                                </label>
                                            </div>
                                        )}

                                        <div className="form-grid form-grid-2" style={{ gap: '0.7rem' }}>
                                            <div>
                                                <label style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginBottom: '0.2rem', display: 'block' }}>
                                                    Empresa {assignFormData.tipo === 'CARGO' ? 'Destino' : 'Origen'} (filtro):
                                                </label>
                                                <select
                                                    value={assignFormData.empresa_contraparte_filter || ''}
                                                    onChange={e => setAssignFormData(prev => ({ ...prev, empresa_contraparte_filter: e.target.value }))}
                                                    style={{ width: '100%', height: '36px', fontSize: '0.825rem' }}
                                                >
                                                    <option value="">Todas las empresas</option>
                                                    {empresas.map(emp => (
                                                        <option key={emp.id || emp.codigo} value={emp.codigo || emp.id}>
                                                            {emp.nombre}
                                                        </option>
                                                    ))}
                                                </select>
                                            </div>

                                            <div>
                                                <label style={{ fontSize: '0.76rem', color: assignFormData.tipo === 'CARGO' ? '#34d399' : '#f87171', fontWeight: 700, marginBottom: '0.2rem', display: 'block' }}>
                                                    {assignFormData.tipo === 'CARGO' ? 'Cuenta Destino (Acreditar +) *:' : 'Cuenta Origen (Debitar −) *:'}
                                                </label>
                                                <select
                                                    required
                                                    value={assignFormData.cuenta_contraparte_id || ''}
                                                    onChange={e => {
                                                        const nextCpId = e.target.value;
                                                        setAssignFormData(prev => {
                                                            const matchesMirrorAcc = Boolean(
                                                                mirrorDet?.tipo === 'ESPEJO_OTRA_CUENTA' &&
                                                                mirrorDet?.cuenta_contraparte_id &&
                                                                String(nextCpId) === String(mirrorDet.cuenta_contraparte_id)
                                                            );
                                                            return {
                                                                ...prev,
                                                                cuenta_contraparte_id: nextCpId,
                                                                usar_espejo_existente: matchesMirrorAcc ? prev.usar_espejo_existente : false
                                                            };
                                                        });
                                                    }}
                                                    style={{ width: '100%', height: '36px', fontSize: '0.825rem' }}
                                                >
                                                    <option value="">
                                                        {assignFormData.tipo === 'CARGO' ? 'Seleccione cuenta destino...' : 'Seleccione cuenta origen...'}
                                                    </option>
                                                    {cpAccountsFiltered.map(c => (
                                                        <option key={c.id} value={c.id}>
                                                            {formatCuentaLabel(c)}
                                                        </option>
                                                    ))}
                                                </select>
                                            </div>

                                            {!(assignFormData.usar_espejo_existente && hasValidEspejo) && (
                                                <>
                                                    <div>
                                                        <label style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginBottom: '0.2rem', display: 'block' }}>
                                                            Referencia Contraparte (opcional):
                                                        </label>
                                                        <input
                                                            type="text"
                                                            value={assignFormData.documento_contraparte || ''}
                                                            onChange={e => setAssignFormData(prev => ({ ...prev, documento_contraparte: e.target.value.toUpperCase() }))}
                                                            placeholder={assignFormData.documento ? `Por defecto: ${assignFormData.documento}` : 'Igual que Doc principal'}
                                                            style={{ width: '100%', height: '36px', fontFamily: 'monospace', textTransform: 'uppercase', fontSize: '0.825rem' }}
                                                        />
                                                    </div>

                                                    <div>
                                                        <label style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginBottom: '0.2rem', display: 'block' }}>
                                                            Correlativo Transferencia TFB (opcional):
                                                        </label>
                                                        <input
                                                            type="text"
                                                            value={assignFormData.codigo_transferencia || ''}
                                                            onChange={e => setAssignFormData(prev => ({ ...prev, codigo_transferencia: e.target.value.toUpperCase() }))}
                                                            placeholder="Automático (TFB...)"
                                                            style={{ width: '100%', height: '36px', fontFamily: 'monospace', textTransform: 'uppercase', fontSize: '0.825rem' }}
                                                        />
                                                    </div>

                                                    <div className="span-2">
                                                        <label style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginBottom: '0.2rem', display: 'block' }}>
                                                            Concepto en Cuenta {assignFormData.tipo === 'CARGO' ? 'Destino' : 'Origen'} (opcional):
                                                        </label>
                                                        <ConceptoAutocomplete
                                                            value={assignFormData.concepto_contraparte || ''}
                                                            onChange={(val) => setAssignFormData(prev => ({ ...prev, concepto_contraparte: val }))}
                                                            onSelectMeta={handleContraparteConceptoMeta}
                                                            context={{
                                                                cuenta_bancaria_id: selectedCpAcc?.id || assignFormData.cuenta_contraparte_id || selectedCuentaId,
                                                                empresa_id: selectedCpAcc?.empresa_id || activeEmpresaId,
                                                                banco_codigo: selectedCpAcc?.banco_codigo || activeBancoCodigo,
                                                                signo: assignFormData.tipo === 'CARGO' ? 'ABONO' : 'CARGO',
                                                                monto: assignFormData.monto !== '' && assignFormData.monto !== undefined ? Number(assignFormData.monto) : undefined,
                                                                concepto_banco: assignFormData.concepto || assignTargetRow?.descripcion || undefined
                                                            }}
                                                            placeholder={assignFormData.concepto ? `Por defecto: ${assignFormData.concepto}` : 'Igual que concepto principal'}
                                                        />
                                                    </div>
                                                </>
                                            )}
                                        </div>

                                        {!(assignFormData.usar_espejo_existente && hasValidEspejo) && (
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', paddingTop: '0.15rem' }}>
                                                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.75rem' }}>
                                                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', cursor: 'pointer', fontSize: '0.8rem', userSelect: 'none' }}>
                                                        <input
                                                            type="checkbox"
                                                            checked={Boolean(assignFormData.aplicar_contraparte)}
                                                            onChange={e => {
                                                                const checked = e.target.checked;
                                                                setAssignFormData(prev => ({
                                                                    ...prev,
                                                                    aplicar_contraparte: checked,
                                                                    fecha_aplicado_contraparte: checked
                                                                        ? (prev.fecha_aplicado_contraparte || prev.fecha_aplicado || prev.fecha || todayStr)
                                                                        : prev.fecha_aplicado_contraparte
                                                                }));
                                                            }}
                                                            style={{ width: '16px', height: '16px', cursor: 'pointer' }}
                                                        />
                                                        <span>Conciliar también en cuenta {assignFormData.tipo === 'CARGO' ? 'destino' : 'origen'}</span>
                                                    </label>
                                                    {assignFormData.aplicar_contraparte && (
                                                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                                                            <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>Fecha aplicado contraparte:</span>
                                                            <input
                                                                type="date"
                                                                min={assignFormData.fecha || undefined}
                                                                max={todayStr}
                                                                value={assignFormData.fecha_aplicado_contraparte || assignFormData.fecha_aplicado || assignFormData.fecha || todayStr}
                                                                onChange={e => setAssignFormData(prev => ({ ...prev, fecha_aplicado_contraparte: e.target.value }))}
                                                                style={{ width: '145px', height: '34px', fontSize: '0.8rem' }}
                                                                required
                                                            />
                                                        </div>
                                                    )}
                                                </div>
                                                {assignFormData.aplicar_contraparte && assignFormData.fecha_aplicado_contraparte && assignFormData.fecha && assignFormData.fecha_aplicado_contraparte < assignFormData.fecha && (
                                                    <div style={{
                                                        display: 'flex',
                                                        alignItems: 'flex-start',
                                                        gap: '0.45rem',
                                                        padding: '0.4rem 0.65rem',
                                                        borderRadius: 'var(--border-radius)',
                                                        background: 'rgba(245, 158, 11, 0.14)',
                                                        border: '1px solid rgba(245, 158, 11, 0.45)',
                                                        color: '#fbbf24',
                                                        fontSize: '0.73rem',
                                                        lineHeight: 1.35
                                                    }}>
                                                        <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: '1px' }} />
                                                        <span>
                                                            La fecha de aplicación de la contraparte no puede ser anterior a la fecha de la transferencia ({assignFormData.fecha}).
                                                        </span>
                                                    </div>
                                                )}
                                                {selectedCpAcc && isInterbank && assignFormData.aplicar_contraparte && (
                                                    <div style={{
                                                        display: 'flex',
                                                        alignItems: 'flex-start',
                                                        gap: '0.45rem',
                                                        padding: '0.45rem 0.65rem',
                                                        borderRadius: 'var(--border-radius)',
                                                        background: 'rgba(245, 158, 11, 0.14)',
                                                        border: '1px solid rgba(245, 158, 11, 0.45)',
                                                        color: '#fbbf24',
                                                        fontSize: '0.74rem',
                                                        lineHeight: 1.35
                                                    }}>
                                                        <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: '1px' }} />
                                                        <span>
                                                            Transferencia interbancaria ({originAcc?.banco_nombre || 'Origen'} → {destAcc?.banco_nombre || 'Destino'}): confirme que el movimiento ya aparece acreditado/debitado en el extracto de la contraparte (Transfer365/ACH puede liquidar en otra fecha).
                                                        </span>
                                                    </div>
                                                )}
                                                {selectedCpAcc && isInterbank && !assignFormData.aplicar_contraparte && (
                                                    <div style={{
                                                        padding: '0.4rem 0.65rem',
                                                        borderRadius: 'var(--border-radius)',
                                                        background: 'rgba(59, 130, 246, 0.08)',
                                                        border: '1px solid rgba(59, 130, 246, 0.28)',
                                                        color: '#93c5fd',
                                                        fontSize: '0.73rem',
                                                        lineHeight: 1.35
                                                    }}>
                                                        Transferencia interbancaria ({originAcc?.banco_nombre || 'Origen'} → {destAcc?.banco_nombre || 'Destino'}): por seguridad contable la contraparte quedará en tránsito hasta conciliar su extracto. Marque la casilla solo si ya confirmó que cayó en banco.
                                                    </div>
                                                )}
                                                {selectedCpAcc && !isInterbank && !assignFormData.aplicar_contraparte && (
                                                    <div style={{
                                                        padding: '0.4rem 0.65rem',
                                                        borderRadius: 'var(--border-radius)',
                                                        background: 'rgba(16, 185, 129, 0.08)',
                                                        border: '1px solid rgba(16, 185, 129, 0.28)',
                                                        color: '#6ee7b7',
                                                        fontSize: '0.73rem',
                                                        lineHeight: 1.35
                                                    }}>
                                                        Mismo banco ({currentAccObj?.banco_nombre || ''}): si el movimiento ya refleja en ambas cuentas, puede marcar la casilla para conciliar ambos lados de una vez.
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </>
                                )}
                            </div>
                        )}

                        <div style={{ background: 'rgba(255,255,255,0.03)', padding: '0.65rem', borderRadius: 'var(--border-radius)', border: '1px solid var(--border)' }}>
                            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', cursor: 'pointer', fontSize: '0.8rem', userSelect: 'none' }}>
                                <input
                                    type="checkbox"
                                    checked={assignFormData.aplicar_inmediatamente}
                                    onChange={e => setAssignFormData({ ...assignFormData, aplicar_inmediatamente: e.target.checked })}
                                    style={{ width: '16px', height: '16px', cursor: 'pointer' }}
                                />
                                <span style={{ fontWeight: '600' }}>
                                    Marcar como conciliado inmediatamente (asignar fecha aplicado)
                                </span>
                            </label>
                        </div>

                        <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', marginTop: '0.25rem' }}>
                            <button type="button" onClick={onClose} className="btn-secondary" style={{ flex: '1 1 120px' }} disabled={submitting}>
                                Cancelar
                            </button>
                            <button type="submit" disabled={submitting} className="btn-primary" style={{ flex: '2 1 160px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', fontWeight: '700' }}>
                                <Check size={16} />{' '}
                                {submitting
                                    ? 'Guardando...'
                                    : (isTransferRemesaCode(assignFormData.tipo_remesa_codigo) && assignFormData.es_transferencia_interna
                                        ? (assignFormData.aplicar_inmediatamente ? 'Crear y Conciliar Transferencia' : 'Crear Transferencia Interna')
                                        : (assignFormData.aplicar_inmediatamente ? 'Guardar y Conciliar' : 'Guardar Movimiento'))}
                            </button>
                        </div>
                    </form>
                )}

                {assignTab === 'VINCULAR' && (() => {
                    const targetMonto = Number(assignFormData.monto || 0);
                    const targetDir = String(assignFormData.tipo || 'CARGO').toUpperCase();
                    const hasAnyCompatiblePending = filteredPendientesForLink.some(p => {
                        const esCargo = p.origen_tipo === 'CK' || Number(p.cargo || 0) > 0;
                        const pDir = esCargo ? 'CARGO' : 'ABONO';
                        const pMonto = Number(p.monto_display || p.monto || 0);
                        return pDir === targetDir && Math.abs(pMonto - targetMonto) < 0.01;
                    });
                    return (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                            <div style={{ position: 'relative' }}>
                                <Search size={15} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                                <input
                                    type="text"
                                    placeholder="Filtrar pendientes por documento, concepto o monto..."
                                    value={linkSearchTerm}
                                    onChange={e => setLinkSearchTerm(e.target.value)}
                                    style={{ width: '100%', height: '36px', paddingLeft: '30px', fontSize: '0.825rem' }}
                                />
                            </div>

                            {!hasAnyCompatiblePending && (
                                <div style={{
                                    padding: '0.55rem 0.75rem',
                                    borderRadius: 'var(--border-radius)',
                                    background: 'rgba(245, 158, 11, 0.12)',
                                    border: '1px solid rgba(245, 158, 11, 0.35)',
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'center',
                                    flexWrap: 'wrap',
                                    gap: '0.5rem',
                                    fontSize: '0.76rem',
                                    color: '#fbbf24'
                                }}>
                                    {linkSearchTerm && compatiblePendingCount > 0 ? (
                                        <>
                                            <span>
                                                El filtro &ldquo;{linkSearchTerm}&rdquo; oculta <strong>{compatiblePendingCount}</strong> pendiente(s) compatible(s) por <strong>${formatMoney(targetMonto)}</strong> ({targetDir}).
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => setLinkSearchTerm('')}
                                                className="btn-primary"
                                                style={{ height: '28px', padding: '0 0.7rem', fontSize: '0.72rem', display: 'inline-flex', alignItems: 'center', gap: '4px', background: '#10b981' }}
                                            >
                                                Mostrar {compatiblePendingCount} compatible(s)
                                            </button>
                                        </>
                                    ) : (
                                        <>
                                            <span>
                                                No hay pendientes con el mismo monto (<strong>${formatMoney(targetMonto)}</strong>) y dirección (<strong>{targetDir}</strong>). Solo se permite vincular coincidencias exactas.
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => setAssignTab('CREAR')}
                                                className="btn-primary"
                                                style={{ height: '28px', padding: '0 0.7rem', fontSize: '0.72rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                                            >
                                                <Plus size={13} /> Crear Nuevo Movimiento
                                            </button>
                                        </>
                                    )}
                                </div>
                            )}

                            <div className="table-responsive" style={{ maxHeight: '280px', overflowY: 'auto' }}>
                                <table style={{ minWidth: '800px', width: '100%', fontSize: '0.8rem' }}>
                                    <thead>
                                        <tr style={{ borderBottom: '1px solid var(--border)', background: 'rgba(255,255,255,0.02)', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                                            <th style={{ padding: '0.45rem 0.5rem' }}>FECHA</th>
                                            <th style={{ padding: '0.45rem 0.5rem' }}>TIPO</th>
                                            <th style={{ padding: '0.45rem 0.5rem' }}>DOC</th>
                                            <th style={{ padding: '0.45rem 0.5rem' }}>CONCEPTO</th>
                                            <th style={{ padding: '0.45rem 0.5rem', textAlign: 'right' }}>MONTO</th>
                                            <th style={{ padding: '0.45rem 0.5rem', textAlign: 'center' }}>ACCIÓN</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {filteredPendientesForLink.length === 0 ? (
                                            <tr>
                                                <td colSpan={6} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                                                    No se encontraron documentos pendientes para vincular.
                                                </td>
                                            </tr>
                                        ) : (
                                            filteredPendientesForLink.map((p, idx) => {
                                                const esCargo = p.origen_tipo === 'CK' || Number(p.cargo || 0) > 0;
                                                const pDir = esCargo ? 'CARGO' : 'ABONO';
                                                const matchesDir = pDir === targetDir;
                                                const matchesMonto = Math.abs(Number(p.monto_display || p.monto || 0) - targetMonto) < 0.01;
                                                const canLink = matchesDir && matchesMonto;

                                                return (
                                                    <tr
                                                        key={p.key || idx}
                                                        style={{
                                                            borderBottom: '1px solid rgba(255,255,255,0.05)',
                                                            background: canLink ? 'rgba(16, 185, 129, 0.1)' : 'transparent',
                                                            opacity: canLink ? 1 : 0.65
                                                        }}
                                                    >
                                                        <td style={{ padding: '0.45rem 0.5rem' }}>{p.fecha_display}</td>
                                                        <td style={{ padding: '0.45rem 0.5rem', textAlign: 'center' }}>{renderTipoBadge(p.tipo)}</td>
                                                        <td style={{ padding: '0.45rem 0.5rem', fontFamily: 'monospace', fontWeight: 'bold' }}>{p.documento || '-'}</td>
                                                        <td style={{ padding: '0.45rem 0.5rem', maxWidth: '240px', overflow: 'hidden', textOverflow: 'ellipsis' }} title={p.concepto}>
                                                            {p.concepto}
                                                        </td>
                                                        <td style={{ padding: '0.45rem 0.5rem', textAlign: 'right', fontWeight: 'bold', color: esCargo ? '#ef4444' : '#10b981' }}>
                                                            ${formatMoney(p.monto_display || p.monto)}
                                                        </td>
                                                        <td style={{ padding: '0.45rem 0.5rem', textAlign: 'center' }}>
                                                            <button
                                                                type="button"
                                                                disabled={submitting || !canLink}
                                                                onClick={() => onLinkPending(p)}
                                                                className={canLink ? 'btn-primary' : 'btn-secondary'}
                                                                title={canLink ? 'Vincular y conciliar este pendiente' : (!matchesMonto ? 'Solo se permite vincular pendientes del mismo monto exacto' : 'Solo se permite vincular pendientes con la misma dirección (CARGO/ABONO)')}
                                                                style={{
                                                                    padding: '3px 8px',
                                                                    fontSize: '0.72rem',
                                                                    display: 'inline-flex',
                                                                    alignItems: 'center',
                                                                    gap: '3px',
                                                                    background: canLink ? '#10b981' : undefined,
                                                                    opacity: canLink ? 1 : 0.55,
                                                                    cursor: canLink ? 'pointer' : 'not-allowed'
                                                                }}
                                                            >
                                                                {canLink ? <><Check size={13} /> Vincular</> : (!matchesMonto ? 'Monto distinto' : 'Dir. opuesta')}
                                                            </button>
                                                        </td>
                                                    </tr>
                                                );
                                            })
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    );
                })()}
            </div>
        </Modal>
    );
}

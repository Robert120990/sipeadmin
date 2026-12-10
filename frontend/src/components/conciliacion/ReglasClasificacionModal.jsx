import React from 'react';
import { AlertCircle, Play, Check, Edit2, Trash2 } from 'lucide-react';
import Modal from '../Modal';
import ConceptoAutocomplete from '../ConceptoAutocomplete';
import { formatCuentaLabel, sortCuentas } from '../../utils/cuentaUtils';

export default function ReglasClasificacionModal({
    open,
    onClose,
    reglaErrorAlert,
    editingReglaId,
    reglaForm,
    setReglaForm,
    resetReglaForm,
    onSaveRegla,
    cuentas,
    currentCuenta,
    selectedCuentaId,
    tiposRemesas,
    testReglaDescripcion,
    setTestReglaDescripcion,
    testReglaTipo,
    setTestReglaTipo,
    testingRegla,
    onTestRegla,
    testReglaResult,
    submitting,
    reglasFilterCuenta,
    setReglasFilterCuenta,
    reglasFilterBanco,
    setReglasFilterBanco,
    loadingReglas,
    filteredReglas,
    onEditRegla,
    onDeleteRegla
}) {
    const reglaCuenta = cuentas.find(c => String(c.id) === String(reglaForm.cuenta_bancaria_id)) || currentCuenta;

    const handleConceptoMeta = (item) => {
        if (!item) return;
        setReglaForm(prev => {
            const next = { ...prev };
            if (item.cod_cta && !String(prev.cod_cta || '').trim()) {
                next.cod_cta = item.cod_cta;
            }
            if (!String(prev.tipo_remesa_id || '').trim() && (item.tipo_remesa_id || item.tipo_remesa_codigo)) {
                const matched = tiposRemesas.find(tr =>
                    (item.tipo_remesa_id && String(tr.id) === String(item.tipo_remesa_id)) ||
                    (item.tipo_remesa_codigo && String(tr.codigo || '').toUpperCase() === String(item.tipo_remesa_codigo).toUpperCase())
                );
                if (matched?.id) {
                    next.tipo_remesa_id = String(matched.id);
                } else if (item.tipo_remesa_id) {
                    next.tipo_remesa_id = String(item.tipo_remesa_id);
                }
            }
            return next;
        });
    };

    return (
        <Modal
            open={open}
            onClose={onClose}
            title="Reglas de Autoclasificación de Extractos (IA)"
            size="lg"
        >
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
                {reglaErrorAlert && (
                    <div style={{
                        padding: '0.6rem 0.85rem',
                        borderRadius: 'var(--border-radius)',
                        background: 'rgba(239, 68, 68, 0.14)',
                        border: '1px solid rgba(239, 68, 68, 0.4)',
                        color: '#fca5a5',
                        fontSize: '0.8rem',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.45rem'
                    }}>
                        <AlertCircle size={16} />
                        <span>{reglaErrorAlert}</span>
                    </div>
                )}

                {/* Formulario Crear / Editar Regla */}
                <form onSubmit={onSaveRegla} className="card glass" style={{ padding: '0.85rem 1rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                        <strong style={{ fontSize: '0.85rem' }}>
                            {editingReglaId ? `Editando Regla #${editingReglaId}` : 'Nueva Regla de Autoclasificación'}
                        </strong>
                        {editingReglaId && (
                            <button type="button" onClick={resetReglaForm} className="btn-secondary" style={{ height: '28px', padding: '0 0.65rem', fontSize: '0.74rem' }}>
                                + Nueva Regla
                            </button>
                        )}
                    </div>

                    <div className="form-grid form-grid-2" style={{ gap: '0.65rem' }}>
                        <div>
                            <label style={{ fontSize: '0.76rem', color: 'var(--text-muted)', display: 'block', marginBottom: '0.2rem' }}>Nombre de la Regla *:</label>
                            <input
                                type="text"
                                required
                                maxLength={120}
                                value={reglaForm.nombre}
                                onChange={e => setReglaForm(prev => ({ ...prev, nombre: e.target.value }))}
                                placeholder="Ej: Comisión Bancaria Mensual"
                                style={{ width: '100%', height: '36px', fontSize: '0.825rem' }}
                            />
                        </div>

                        <div>
                            <label style={{ fontSize: '0.76rem', color: 'var(--text-muted)', display: 'block', marginBottom: '0.2rem' }}>Patrón de Coincidencia *:</label>
                            <input
                                type="text"
                                required
                                maxLength={255}
                                value={reglaForm.patron}
                                onChange={e => setReglaForm(prev => ({ ...prev, patron: e.target.value }))}
                                placeholder="Ej: COMISION POS | ^REMESA\\s+\\d+"
                                style={{ width: '100%', height: '36px', fontFamily: 'monospace', fontSize: '0.825rem' }}
                            />
                        </div>

                        <div>
                            <label style={{ fontSize: '0.76rem', color: 'var(--text-muted)', display: 'block', marginBottom: '0.2rem' }}>Tipo de Match:</label>
                            <select
                                value={reglaForm.tipo_match}
                                onChange={e => setReglaForm(prev => ({ ...prev, tipo_match: e.target.value }))}
                                style={{ width: '100%', height: '36px', fontSize: '0.825rem' }}
                            >
                                <option value="CONTAINS">CONTAINS (Contiene texto)</option>
                                <option value="STARTS_WITH">STARTS_WITH (Comienza con)</option>
                                <option value="EXACT">EXACT (Coincidencia exacta)</option>
                                <option value="REGEX">REGEX (Expresión regular segura)</option>
                            </select>
                        </div>

                        <div>
                            <label style={{ fontSize: '0.76rem', color: 'var(--text-muted)', display: 'block', marginBottom: '0.2rem' }}>Aplica a Tipo Movimiento:</label>
                            <select
                                value={reglaForm.tipo_movimiento}
                                onChange={e => setReglaForm(prev => ({ ...prev, tipo_movimiento: e.target.value }))}
                                style={{ width: '100%', height: '36px', fontSize: '0.825rem' }}
                            >
                                <option value="AMBOS">AMBOS (Cargo y Abono)</option>
                                <option value="CARGO">CARGO (Solo salidas)</option>
                                <option value="ABONO">ABONO (Solo entradas)</option>
                            </select>
                        </div>

                        <div>
                            <label style={{ fontSize: '0.76rem', color: 'var(--text-muted)', display: 'block', marginBottom: '0.2rem' }}>Alcance Cuenta Bancaria (opcional):</label>
                            <select
                                value={reglaForm.cuenta_bancaria_id}
                                onChange={e => setReglaForm(prev => ({ ...prev, cuenta_bancaria_id: e.target.value }))}
                                style={{ width: '100%', height: '36px', fontSize: '0.825rem' }}
                            >
                                <option value="">-- Global / Por Banco --</option>
                                {sortCuentas(cuentas).map(c => (
                                    <option key={c.id} value={c.id}>
                                        {formatCuentaLabel(c)}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div>
                            <label style={{ fontSize: '0.76rem', color: 'var(--text-muted)', display: 'block', marginBottom: '0.2rem' }}>Alcance Banco Código (opcional):</label>
                            <input
                                type="text"
                                value={reglaForm.banco_codigo}
                                onChange={e => setReglaForm(prev => ({ ...prev, banco_codigo: e.target.value.toUpperCase() }))}
                                placeholder="Ej: PROMERICA, BAC, AGRICOLA"
                                style={{ width: '100%', height: '36px', textTransform: 'uppercase', fontSize: '0.825rem' }}
                            />
                        </div>

                        <div>
                            <label style={{ fontSize: '0.76rem', color: 'var(--text-muted)', display: 'block', marginBottom: '0.2rem' }}>Tipo Remesa Destino:</label>
                            <select
                                value={reglaForm.tipo_remesa_id}
                                onChange={e => setReglaForm(prev => ({ ...prev, tipo_remesa_id: e.target.value }))}
                                style={{ width: '100%', height: '36px', fontSize: '0.825rem' }}
                            >
                                <option value="">-- Sin asignar --</option>
                                {tiposRemesas.map(tr => (
                                    <option key={tr.id || tr.codigo} value={tr.id || ''}>
                                        {tr.codigo} - {tr.descripcion}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div>
                            <label style={{ fontSize: '0.76rem', color: 'var(--text-muted)', display: 'block', marginBottom: '0.2rem' }}>Código Cuenta Contable (`cod_cta`):</label>
                            <input
                                type="text"
                                value={reglaForm.cod_cta}
                                onChange={e => setReglaForm(prev => ({ ...prev, cod_cta: e.target.value }))}
                                placeholder="Ej: 5103-02"
                                style={{ width: '100%', height: '36px', fontSize: '0.825rem' }}
                            />
                        </div>

                        <div>
                            <label style={{ fontSize: '0.76rem', color: 'var(--text-muted)', display: 'block', marginBottom: '0.2rem' }}>Concepto Limpio Asignado:</label>
                            <ConceptoAutocomplete
                                value={reglaForm.concepto_limpio}
                                onChange={(val) => setReglaForm(prev => ({ ...prev, concepto_limpio: val }))}
                                onSelectMeta={handleConceptoMeta}
                                context={{
                                    cuenta_bancaria_id: reglaForm.cuenta_bancaria_id || selectedCuentaId || currentCuenta?.id,
                                    empresa_id: reglaCuenta?.empresa_id || currentCuenta?.empresa_id,
                                    banco_codigo: reglaForm.banco_codigo || reglaCuenta?.banco_codigo || currentCuenta?.banco_codigo,
                                    signo: reglaForm.tipo_movimiento !== 'AMBOS' ? reglaForm.tipo_movimiento : undefined,
                                    concepto_banco: reglaForm.patron || testReglaDescripcion || undefined
                                }}
                                placeholder="Ej: COMISION BANCARIA POS"
                            />
                        </div>

                        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-end', flexWrap: 'wrap' }}>
                            <div style={{ width: '115px' }}>
                                <label style={{ fontSize: '0.76rem', color: 'var(--text-muted)', display: 'block', marginBottom: '0.2rem' }}>Prioridad:</label>
                                <input
                                    type="number"
                                    min={0}
                                    max={99999}
                                    value={reglaForm.prioridad}
                                    onChange={e => setReglaForm(prev => ({ ...prev, prioridad: e.target.value }))}
                                    style={{ width: '100%', height: '36px', fontSize: '0.825rem' }}
                                />
                            </div>
                            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.8rem', cursor: 'pointer', userSelect: 'none', height: '36px' }}>
                                <input
                                    type="checkbox"
                                    checked={Boolean(reglaForm.activo)}
                                    onChange={e => setReglaForm(prev => ({ ...prev, activo: e.target.checked ? 1 : 0 }))}
                                    style={{ width: '16px', height: '16px' }}
                                />
                                <span>Activa</span>
                            </label>
                        </div>
                    </div>

                    {/* Probador en Vivo de Reglas */}
                    <div style={{ padding: '0.6rem 0.75rem', borderRadius: '6px', background: 'rgba(37, 99, 235, 0.08)', border: '1px solid rgba(37, 99, 235, 0.25)', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                        <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#93c5fd' }}>Probador en Vivo de Patrón / Regla:</div>
                        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                            <input
                                type="text"
                                value={testReglaDescripcion}
                                onChange={e => setTestReglaDescripcion(e.target.value)}
                                placeholder="Pega una descripción bancaria de prueba..."
                                style={{ flex: '2 1 200px', height: '34px', fontSize: '0.8rem' }}
                            />
                            <select
                                value={testReglaTipo}
                                onChange={e => setTestReglaTipo(e.target.value)}
                                style={{ width: '115px', height: '34px', fontSize: '0.8rem' }}
                            >
                                <option value="CARGO">CARGO</option>
                                <option value="ABONO">ABONO</option>
                            </select>
                            <button
                                type="button"
                                disabled={testingRegla}
                                onClick={onTestRegla}
                                className="btn-secondary"
                                style={{ height: '34px', padding: '0 0.85rem', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                            >
                                <Play size={13} /> {testingRegla ? 'Probando...' : 'Probar Regla'}
                            </button>
                        </div>
                        {testReglaResult && (
                            <div style={{ fontSize: '0.75rem', paddingTop: '0.2rem' }}>
                                {(testReglaResult.resultados || []).map((r, i) => (
                                    <div key={i} style={{ color: r.regla_aplicada ? '#34d399' : '#fbbf24' }}>
                                        {r.regla_aplicada
                                            ? `✓ Coincidió (${r.regla_aplicada.nombre}) → Remesa: ${r.tipo_remesa_codigo || '-'} | Concepto: ${r.concepto_limpio || '-'} | Cta: ${r.cod_cta || '-'}`
                                            : `Sin coincidencia (evaluadas ${testReglaResult.reglas_evaluadas || 0} regla(s))`}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <button type="button" onClick={resetReglaForm} className="btn-secondary" style={{ height: '36px', fontSize: '0.8rem' }} disabled={submitting}>
                            Limpiar
                        </button>
                        <button type="submit" className="btn-primary" style={{ height: '36px', fontSize: '0.82rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }} disabled={submitting}>
                            <Check size={15} /> {editingReglaId ? 'Actualizar Regla' : 'Guardar Regla'}
                        </button>
                    </div>
                </form>

                {/* Filtros de Lista de Reglas */}
                <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
                    <select
                        value={reglasFilterCuenta}
                        onChange={e => setReglasFilterCuenta(e.target.value)}
                        style={{ flex: '2 1 200px', height: '34px', fontSize: '0.8rem' }}
                    >
                        <option value="">Todas las Cuentas</option>
                        {sortCuentas(cuentas).map(c => (
                            <option key={c.id} value={c.id}>{formatCuentaLabel(c)}</option>
                        ))}
                    </select>
                    <input
                        type="text"
                        value={reglasFilterBanco}
                        onChange={e => setReglasFilterBanco(e.target.value)}
                        placeholder="Filtrar por banco código..."
                        style={{ flex: '1 1 140px', height: '34px', fontSize: '0.8rem' }}
                    />
                    {(reglasFilterCuenta || reglasFilterBanco) && (
                        <button
                            type="button"
                            onClick={() => { setReglasFilterCuenta(''); setReglasFilterBanco(''); }}
                            className="btn-secondary"
                            style={{ height: '34px', padding: '0 0.75rem', fontSize: '0.78rem' }}
                        >
                            Limpiar Filtros
                        </button>
                    )}
                </div>

                {/* Tabla de Reglas */}
                <div className="table-responsive" style={{ maxHeight: '260px', overflowY: 'auto' }}>
                    <table style={{ minWidth: '840px', width: '100%', fontSize: '0.8rem' }}>
                        <thead>
                            <tr style={{ borderBottom: '1px solid var(--border)', textTransform: 'uppercase', fontSize: '0.74rem' }}>
                                <th style={{ padding: '0.45rem 0.5rem', textAlign: 'left' }}>Regla / Alcance</th>
                                <th style={{ padding: '0.45rem 0.5rem', textAlign: 'left' }}>Patrón / Match</th>
                                <th style={{ padding: '0.45rem 0.5rem', textAlign: 'center' }}>Mov.</th>
                                <th style={{ padding: '0.45rem 0.5rem', textAlign: 'left' }}>Destino (Remesa / Concepto / Cta)</th>
                                <th style={{ padding: '0.45rem 0.5rem', textAlign: 'center' }}>Prior.</th>
                                <th style={{ padding: '0.45rem 0.5rem', textAlign: 'center' }}>Estado</th>
                                <th style={{ padding: '0.45rem 0.5rem', textAlign: 'center' }}>Acciones</th>
                            </tr>
                        </thead>
                        <tbody>
                            {loadingReglas ? (
                                <tr><td colSpan={7} style={{ textAlign: 'center', padding: '1.5rem', color: 'var(--text-muted)' }}>Cargando reglas...</td></tr>
                            ) : filteredReglas.length === 0 ? (
                                <tr><td colSpan={7} style={{ textAlign: 'center', padding: '1.5rem', color: 'var(--text-muted)' }}>No hay reglas registradas con este filtro.</td></tr>
                            ) : filteredReglas.map(r => (
                                <tr key={r.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                                    <td style={{ padding: '0.45rem 0.5rem' }}>
                                        <div style={{ fontWeight: 700 }}>{r.nombre}</div>
                                        <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                                            {r.cuenta_bancaria_id
                                                ? `Cuenta: ${r.cuenta_numero || r.cuenta_bancaria_id}`
                                                : (r.banco_codigo ? `Banco: ${r.banco_codigo}` : 'Global')}
                                        </div>
                                    </td>
                                    <td style={{ padding: '0.45rem 0.5rem' }}>
                                        <code style={{ fontSize: '0.74rem' }}>{r.patron}</code>
                                        <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>{r.tipo_match}</div>
                                    </td>
                                    <td style={{ padding: '0.45rem 0.5rem', textAlign: 'center' }}>{r.tipo_movimiento}</td>
                                    <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem' }}>
                                        <div>{r.tipo_remesa_codigo || '-'} · {r.concepto_limpio || '-'}</div>
                                        {r.cod_cta && <div style={{ color: 'var(--text-muted)' }}>Cta: {r.cod_cta}</div>}
                                    </td>
                                    <td style={{ padding: '0.45rem 0.5rem', textAlign: 'center', fontWeight: 700 }}>{r.prioridad}</td>
                                    <td style={{ padding: '0.45rem 0.5rem', textAlign: 'center' }}>
                                        <span style={{
                                            fontSize: '0.72rem',
                                            padding: '0.15rem 0.45rem',
                                            borderRadius: '4px',
                                            fontWeight: 700,
                                            background: r.activo ? 'rgba(16,185,129,0.18)' : 'rgba(239,68,68,0.18)',
                                            color: r.activo ? '#34d399' : '#f87171'
                                        }}>
                                            {r.activo ? 'ACTIVA' : 'INACTIVA'}
                                        </span>
                                    </td>
                                    <td style={{ padding: '0.45rem 0.5rem', textAlign: 'center' }}>
                                        <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                                            <button type="button" onClick={() => onEditRegla(r)} className="icon-btn" title="Editar regla" style={{ padding: '4px' }}>
                                                <Edit2 size={14} />
                                            </button>
                                            <button type="button" onClick={() => onDeleteRegla(r)} className="icon-btn" title="Eliminar regla" style={{ padding: '4px', color: '#ef4444' }}>
                                                <Trash2 size={14} />
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
        </Modal>
    );
}

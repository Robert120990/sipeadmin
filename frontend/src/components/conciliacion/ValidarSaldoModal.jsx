import React from 'react';
import { Check } from 'lucide-react';
import Modal from '../Modal';

export default function ValidarSaldoModal({
    open,
    onClose,
    cuentaInfo,
    hasta,
    saldoBancoActual,
    saldoChequeraActual,
    abonosEnTransito,
    cargosChequesEnTransito,
    saldoConciliadoLibros,
    diferenciaActual,
    esDiferenciaCero,
    notasValidacion,
    setNotasValidacion,
    permFlags,
    cerrarPeriodoCheck,
    setCerrarPeriodoCheck,
    confirmarConDiferencia,
    setConfirmarConDiferencia,
    submitting,
    onConfirm,
    formatMoney,
    formatSignedMoney
}) {
    return (
        <Modal
            open={open}
            onClose={onClose}
            title="Procesar y Guardar Validación de Saldo"
            size="md"
        >
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
                <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-muted)' }}>
                    Se recalculará y registrará en servidor la instantánea oficial para <strong>{cuentaInfo?.banco_nombre} - {cuentaInfo?.numero}</strong> al corte <strong>{hasta}</strong>.
                </p>

                <div className="card glass" style={{ padding: '0.85rem 1rem', display: 'flex', flexDirection: 'column', gap: '0.4rem', fontSize: '0.84rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span>Saldo Banco Real (Manual):</span>
                        <strong>{formatSignedMoney(saldoBancoActual)}</strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span>Saldo Chequera (CK):</span>
                        <span>{formatSignedMoney(saldoChequeraActual)}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)', fontSize: '0.78rem' }}>
                        <span>(−) Abonos en Tránsito:</span>
                        <span>{formatSignedMoney(abonosEnTransito)}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)', fontSize: '0.78rem' }}>
                        <span>(+) Cheques y Cargos en Tránsito:</span>
                        <span>{formatSignedMoney(cargosChequesEnTransito)}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--border)', paddingTop: '0.4rem' }}>
                        <span>Saldo Banco (Sistema / Conciliado):</span>
                        <strong>{formatSignedMoney(saldoConciliadoLibros)}</strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: esDiferenciaCero ? '#10b981' : '#ef4444', fontWeight: 'bold' }}>
                        <span>Diferencia (Real − Sistema):</span>
                        <span>{formatSignedMoney(diferenciaActual)}</span>
                    </div>
                </div>

                <div>
                    <label style={{ fontSize: '0.78rem', color: 'var(--text-muted)', display: 'block', marginBottom: '0.25rem' }}>Notas de Validación:</label>
                    <input
                        type="text"
                        value={notasValidacion}
                        onChange={e => setNotasValidacion(e.target.value)}
                        placeholder="Observaciones del cierre..."
                        style={{ width: '100%', height: '36px', fontSize: '0.825rem' }}
                    />
                </div>

                {permFlags.can_close_periodo && (
                    <div style={{ background: 'rgba(245, 158, 11, 0.08)', border: '1px solid rgba(245, 158, 11, 0.25)', padding: '0.7rem', borderRadius: 'var(--border-radius)', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.82rem', cursor: 'pointer', userSelect: 'none' }}>
                            <input
                                type="checkbox"
                                checked={cerrarPeriodoCheck}
                                onChange={e => setCerrarPeriodoCheck(e.target.checked)}
                                style={{ width: '16px', height: '16px', cursor: 'pointer' }}
                            />
                            <span><strong>Cerrar período de conciliación al {hasta}</strong> (bloquea cambios retroactivos sin autorización)</span>
                        </label>
                        {cerrarPeriodoCheck && !esDiferenciaCero && (
                            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.78rem', color: '#fbbf24', cursor: 'pointer', userSelect: 'none' }}>
                                <input
                                    type="checkbox"
                                    checked={confirmarConDiferencia}
                                    onChange={e => setConfirmarConDiferencia(e.target.checked)}
                                    style={{ width: '16px', height: '16px', cursor: 'pointer' }}
                                />
                                <span>Confirmo explícitamente cerrar este corte con una diferencia de ${formatMoney(diferenciaActual)}</span>
                            </label>
                        )}
                    </div>
                )}

                <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', marginTop: '0.25rem' }}>
                    <button onClick={onClose} className="btn-secondary" style={{ flex: '1 1 120px' }} disabled={submitting}>
                        Cancelar
                    </button>
                    <button onClick={onConfirm} disabled={submitting} className="btn-primary" style={{ flex: '2 1 160px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}>
                        <Check size={16} /> {submitting ? 'Guardando...' : (cerrarPeriodoCheck ? 'Validar y Cerrar Período' : 'Confirmar Validación')}
                    </button>
                </div>
            </div>
        </Modal>
    );
}

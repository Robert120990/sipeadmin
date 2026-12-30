import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Database, Search, RefreshCw, AlertTriangle, CheckCircle2, Calendar, Landmark } from 'lucide-react';
import Modal from '../Modal';
import api from '../../services/api';
import { useToast } from '../Toast';
import { formatCuentaLabel } from '../../utils/cuentaUtils';
import { formatLocalYMD } from '../../utils/date';

const getTodaySv = () => {
    try {
        return new Intl.DateTimeFormat('en-CA', {
            timeZone: 'America/El_Salvador',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
        }).format(new Date());
    } catch {
        return formatLocalYMD(new Date());
    }
};

const shiftDaysYmd = (ymd, deltaDays) => {
    const [y, m, d] = String(ymd || getTodaySv()).split('-').map(Number);
    const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays));
    return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
};

const formatDisplayDate = (ymd) => {
    if (!ymd) return '-';
    const parts = String(ymd).slice(0, 10).split('-');
    if (parts.length !== 3) return ymd;
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
};

const formatMoney = (val) => {
    const num = Number(val || 0);
    return `$${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

const formatBreakdown = (movCount, chkCount) => {
    const m = Number(movCount || 0);
    const c = Number(chkCount || 0);
    return `${m} mov. · ${c} cheque${c === 1 ? '' : 's'}`;
};

export default function SyncRrsMovementsModal({
    open,
    onClose,
    currentCuenta,
    defaultDesde,
    defaultHasta,
    onSynced
}) {
    const { addToast } = useToast();
    const [scope, setScope] = useState('account');
    const [desde, setDesde] = useState(defaultDesde || shiftDaysYmd(getTodaySv(), -30));
    const [hasta, setHasta] = useState(defaultHasta || getTodaySv());
    const [loading, setLoading] = useState(false);
    const [syncing, setSyncing] = useState(false);
    const [preview, setPreview] = useState(null);
    const [errorMsg, setErrorMsg] = useState('');
    const autoScannedRef = useRef(false);

    const runPreview = useCallback(async (overrideParams = {}) => {
        const activeScope = overrideParams.scope ?? scope;
        const activeDesde = overrideParams.desde ?? desde;
        const activeHasta = overrideParams.hasta ?? hasta;

        if (!activeDesde || !activeHasta) {
            setErrorMsg('Debe indicar ambas fechas (Desde y Hasta).');
            return;
        }
        if (activeScope === 'account' && !currentCuenta?.id) {
            setErrorMsg('Seleccione una cuenta bancaria o cambie a "Todas las cuentas activas".');
            return;
        }

        setLoading(true);
        setErrorMsg('');
        try {
            const { data } = await api.post('/bancos/conciliacion/sincronizar-rrs', {
                cuenta_id: activeScope === 'account' ? currentCuenta.id : null,
                scope: activeScope,
                desde: activeDesde,
                hasta: activeHasta,
                dry_run: true
            });
            setPreview(data);
        } catch (err) {
            const msg = err?.response?.data?.error || err?.response?.data?.message || 'No se pudo consultar la base de datos RRS.';
            setErrorMsg(msg);
            setPreview(null);
        } finally {
            setLoading(false);
        }
    }, [scope, desde, hasta, currentCuenta?.id]);

    useEffect(() => {
        if (!open) {
            autoScannedRef.current = false;
            return;
        }
        const initialScope = currentCuenta?.id ? 'account' : 'all';
        const initialDesde = defaultDesde || shiftDaysYmd(getTodaySv(), -30);
        const initialHasta = defaultHasta || getTodaySv();
        setScope(initialScope);
        setDesde(initialDesde);
        setHasta(initialHasta);
        setPreview(null);
        setErrorMsg('');

        if (!autoScannedRef.current) {
            autoScannedRef.current = true;
            runPreview({
                scope: initialScope,
                desde: initialDesde,
                hasta: initialHasta
            });
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    const applyQuickRange = (preset) => {
        const today = getTodaySv();
        let nextDesde = today;
        if (preset === '30d') {
            nextDesde = shiftDaysYmd(today, -30);
        } else if (preset === '90d') {
            nextDesde = shiftDaysYmd(today, -90);
        } else if (preset === 'year') {
            nextDesde = `${today.slice(0, 4)}-01-01`;
        }
        setDesde(nextDesde);
        setHasta(today);
        setPreview(null);
    };

    const handleConfirmSync = async () => {
        if (!preview || preview.missing_found === 0 || syncing) return;
        setSyncing(true);
        setErrorMsg('');
        try {
            const { data } = await api.post('/bancos/conciliacion/sincronizar-rrs', {
                cuenta_id: scope === 'account' ? currentCuenta?.id : null,
                scope,
                desde,
                hasta,
                dry_run: false
            });
            const totalSynced = Number(data?.synced_total ?? ((data?.inserted || 0) + (data?.updated || 0)));
            const movIns = Number(data?.movements?.inserted || 0);
            const chkIns = Number(data?.cheques?.inserted || 0);
            const updatedCount = Number(data?.updated || 0);
            if (totalSynced > 0) {
                const detail = updatedCount > 0
                    ? `${movIns} mov., ${chkIns} cheques nuevos, ${updatedCount} cheques actualizados`
                    : formatBreakdown(movIns, chkIns);
                addToast(
                    `Se sincronizaron ${totalSynced} registro(s) desde RRS (${detail}).`,
                    'success'
                );
            } else {
                addToast('No se insertaron ni actualizaron registros (ya existían o pertenecen a período cerrado).', 'warning');
            }
            if (typeof onSynced === 'function') {
                onSynced(data);
            }
            onClose();
        } catch (err) {
            const msg = err?.response?.data?.error || err?.response?.data?.message || 'Error al sincronizar registros desde RRS.';
            setErrorMsg(msg);
            addToast(msg, 'error');
        } finally {
            setSyncing(false);
        }
    };

    const missingCount = Number(preview?.missing_found || 0);
    const closedCount = Number(preview?.skipped_closed_period || 0);
    const remappedCount = Number(preview?.remapped_sign_type || 0);
    const hasBreakdown = Boolean(preview?.movements && preview?.cheques);
    const items = Array.isArray(preview?.items) ? preview.items : [];

    const footerContent = (
        <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', width: '100%' }}>
            <button
                type="button"
                className="btn-secondary"
                onClick={onClose}
                disabled={syncing}
                style={{ height: '36px', fontSize: '0.825rem', padding: '0 1rem' }}
            >
                Cerrar
            </button>
            <button
                type="button"
                className="btn-primary"
                onClick={handleConfirmSync}
                disabled={loading || syncing || !preview || missingCount === 0}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', height: '36px', fontSize: '0.825rem', padding: '0 1.15rem' }}
            >
                {syncing ? (
                    <>
                        <RefreshCw size={15} className="animate-spin" /> Sincronizando...
                    </>
                ) : (
                    <>
                        <Database size={15} /> Sincronizar {missingCount} registro{missingCount === 1 ? '' : 's'}
                    </>
                )}
            </button>
        </div>
    );

    const getBadgeColors = (item) => {
        if (item.origen_tipo === 'CK' || item.tipo_codigo === 'CK') {
            return { background: 'rgba(139, 92, 246, 0.16)', color: '#6d28d9' };
        }
        if (item.abono > 0) {
            return { background: 'rgba(16, 185, 129, 0.14)', color: '#047857' };
        }
        return { background: 'rgba(239, 68, 68, 0.14)', color: '#b91c1c' };
    };

    return (
        <Modal
            open={open}
            onClose={syncing ? () => {} : onClose}
            title="Sincronizar Movimientos y Cheques desde RRS"
            size="lg"
            footer={footerContent}
        >
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                {/* Alcance y filtros */}
                <div className="card glass" style={{ padding: '0.85rem 1rem', display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
                    <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
                        <label style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.4rem',
                            fontSize: '0.8rem',
                            cursor: currentCuenta?.id ? 'pointer' : 'not-allowed',
                            opacity: currentCuenta?.id ? 1 : 0.55
                        }}>
                            <input
                                type="radio"
                                name="rrs-sync-scope"
                                checked={scope === 'account'}
                                disabled={!currentCuenta?.id || loading || syncing}
                                onChange={() => { setScope('account'); setPreview(null); }}
                            />
                            <Landmark size={14} />
                            <span>Cuenta seleccionada</span>
                        </label>
                        <label style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.4rem',
                            fontSize: '0.8rem',
                            cursor: 'pointer'
                        }}>
                            <input
                                type="radio"
                                name="rrs-sync-scope"
                                checked={scope === 'all'}
                                disabled={loading || syncing}
                                onChange={() => { setScope('all'); setPreview(null); }}
                            />
                            <span>Todas las cuentas activas</span>
                        </label>
                    </div>

                    {scope === 'account' && currentCuenta && (
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', background: 'rgba(37, 99, 235, 0.06)', padding: '0.35rem 0.65rem', borderRadius: '6px' }}>
                            Cuenta activa: <strong style={{ color: 'var(--text-main)' }}>{formatCuentaLabel(currentCuenta)}</strong>
                        </div>
                    )}

                    <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
                        <div>
                            <label style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.74rem', color: 'var(--text-muted)', marginBottom: '0.2rem' }}>
                                <Calendar size={12} /> Desde
                            </label>
                            <input
                                type="date"
                                value={desde}
                                onChange={(e) => { setDesde(e.target.value); setPreview(null); }}
                                disabled={loading || syncing}
                                style={{ width: '140px', height: '36px', fontSize: '0.825rem', padding: '0 0.5rem', borderRadius: 'var(--border-radius)' }}
                            />
                        </div>
                        <div>
                            <label style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.74rem', color: 'var(--text-muted)', marginBottom: '0.2rem' }}>
                                <Calendar size={12} /> Hasta
                            </label>
                            <input
                                type="date"
                                value={hasta}
                                onChange={(e) => { setHasta(e.target.value); setPreview(null); }}
                                disabled={loading || syncing}
                                style={{ width: '140px', height: '36px', fontSize: '0.825rem', padding: '0 0.5rem', borderRadius: 'var(--border-radius)' }}
                            />
                        </div>
                        <button
                            type="button"
                            className="btn-primary"
                            onClick={() => runPreview()}
                            disabled={loading || syncing}
                            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', height: '36px', padding: '0 1rem', fontSize: '0.825rem' }}
                        >
                            {loading ? <RefreshCw size={14} className="animate-spin" /> : <Search size={14} />}
                            Buscar Faltantes
                        </button>
                    </div>

                    <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', alignItems: 'center' }}>
                        <span style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>Rango rápido:</span>
                        <button type="button" className="btn-secondary" onClick={() => applyQuickRange('30d')} disabled={loading || syncing} style={{ height: '28px', fontSize: '0.74rem', padding: '0 0.6rem' }}>
                            Últimos 30 días
                        </button>
                        <button type="button" className="btn-secondary" onClick={() => applyQuickRange('90d')} disabled={loading || syncing} style={{ height: '28px', fontSize: '0.74rem', padding: '0 0.6rem' }}>
                            Últimos 90 días
                        </button>
                        <button type="button" className="btn-secondary" onClick={() => applyQuickRange('year')} disabled={loading || syncing} style={{ height: '28px', fontSize: '0.74rem', padding: '0 0.6rem' }}>
                            Este año
                        </button>
                    </div>
                </div>

                {errorMsg && (
                    <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.5rem',
                        padding: '0.6rem 0.85rem',
                        borderRadius: '8px',
                        background: 'rgba(239, 68, 68, 0.1)',
                        color: '#dc2626',
                        fontSize: '0.8rem'
                    }}>
                        <AlertTriangle size={16} style={{ flexShrink: 0 }} />
                        <span>{errorMsg}</span>
                    </div>
                )}

                {preview && (
                    <>
                        {/* Resumen KPI */}
                        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
                            <div style={{ flex: '1 1 140px', padding: '0.55rem 0.75rem', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--bg-card)' }}>
                                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.03em' }}>Analizados en RRS</div>
                                <div style={{ fontSize: '1.1rem', fontWeight: 700 }}>{preview.scanned}</div>
                                {hasBreakdown && (
                                    <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                                        {formatBreakdown(preview.movements.scanned, preview.cheques.scanned)}
                                    </div>
                                )}
                            </div>
                            <div style={{ flex: '1 1 140px', padding: '0.55rem 0.75rem', borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--bg-card)' }}>
                                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.03em' }}>Ya registrados</div>
                                <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#059669' }}>{preview.skipped_existing}</div>
                                {hasBreakdown && (
                                    <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                                        {formatBreakdown(preview.movements.skipped_existing, preview.cheques.skipped_existing)}
                                    </div>
                                )}
                            </div>
                            <div style={{ flex: '1 1 140px', padding: '0.55rem 0.75rem', borderRadius: '8px', border: missingCount > 0 ? '1px solid rgba(37, 99, 235, 0.45)' : '1px solid var(--border-color)', background: missingCount > 0 ? 'rgba(37, 99, 235, 0.08)' : 'var(--bg-card)' }}>
                                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.03em' }}>Faltantes</div>
                                <div style={{ fontSize: '1.1rem', fontWeight: 700, color: missingCount > 0 ? 'var(--primary)' : 'var(--text-main)' }}>{missingCount}</div>
                                {hasBreakdown && (
                                    <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                                        {formatBreakdown(preview.movements.missing_found, preview.cheques.missing_found)}
                                        {Number(preview.cheques?.to_update_found || 0) > 0 && (
                                            <> ({preview.cheques.to_update_found} por actualizar)</>
                                        )}
                                    </div>
                                )}
                            </div>
                            <div style={{ flex: '1 1 140px', padding: '0.55rem 0.75rem', borderRadius: '8px', border: closedCount > 0 ? '1px solid rgba(245, 158, 11, 0.5)' : '1px solid var(--border-color)', background: closedCount > 0 ? 'rgba(245, 158, 11, 0.1)' : 'var(--bg-card)' }}>
                                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.03em' }}>Período cerrado</div>
                                <div style={{ fontSize: '1.1rem', fontWeight: 700, color: closedCount > 0 ? '#b45309' : 'var(--text-main)' }}>{closedCount}</div>
                                {hasBreakdown && closedCount > 0 && (
                                    <div style={{ fontSize: '0.7rem', color: '#92400e' }}>
                                        {formatBreakdown(preview.movements.skipped_closed_period, preview.cheques.skipped_closed_period)}
                                    </div>
                                )}
                            </div>
                        </div>

                        {closedCount > 0 && (
                            <div style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.5rem',
                                padding: '0.55rem 0.8rem',
                                borderRadius: '8px',
                                background: 'rgba(245, 158, 11, 0.12)',
                                color: '#92400e',
                                fontSize: '0.78rem'
                            }}>
                                <AlertTriangle size={15} style={{ flexShrink: 0 }} />
                                <span>
                                    Se omitirán automáticamente {closedCount} registro(s) cuya fecha pertenece a un período de conciliación cerrado.
                                </span>
                            </div>
                        )}

                        {remappedCount > 0 && (
                            <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                                Nota: {remappedCount} movimiento(s) histórico(s) con signo invertido en RRS serán reclasificados automáticamente (NC/NA) para respetar la integridad contable.
                            </div>
                        )}

                        {missingCount === 0 ? (
                            <div style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: '0.5rem',
                                padding: '1.5rem 1rem',
                                borderRadius: '8px',
                                border: '1px dashed var(--border-color)',
                                color: '#059669',
                                fontSize: '0.85rem'
                            }}>
                                <CheckCircle2 size={18} />
                                <span>No se encontraron movimientos ni cheques faltantes en RRS para este rango.</span>
                            </div>
                        ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                                {preview.items_truncated && (
                                    <div style={{ fontSize: '0.76rem', color: '#b45309' }}>
                                        Mostrando los primeros 500 de {missingCount} registros faltantes. Al sincronizar se importarán todos los {missingCount}.
                                    </div>
                                )}
                                <div className="table-responsive" style={{ maxHeight: '340px', overflowY: 'auto', border: '1px solid var(--border-color)', borderRadius: '8px' }}>
                                    <table style={{ width: '100%', minWidth: '760px', borderCollapse: 'collapse' }}>
                                        <thead style={{ position: 'sticky', top: 0, background: 'var(--bg-card)', zIndex: 1 }}>
                                            <tr>
                                                <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'left', borderBottom: '1px solid var(--border-color)' }}>Fecha</th>
                                                {scope === 'all' && (
                                                    <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'left', borderBottom: '1px solid var(--border-color)' }}>Cuenta</th>
                                                )}
                                                <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'center', borderBottom: '1px solid var(--border-color)' }}>Tipo</th>
                                                <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'left', borderBottom: '1px solid var(--border-color)' }}>Documento</th>
                                                <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'left', borderBottom: '1px solid var(--border-color)' }}>Concepto / Beneficiario</th>
                                                <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'right', borderBottom: '1px solid var(--border-color)' }}>Abono</th>
                                                <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'right', borderBottom: '1px solid var(--border-color)' }}>Cargo</th>
                                                <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'left', borderBottom: '1px solid var(--border-color)' }}>Aplicado</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {items.map((item, idx) => {
                                                const badgeStyle = getBadgeColors(item);
                                                const isCheque = item.origen_tipo === 'CK';
                                                return (
                                                    <tr key={`${item.origen_tipo || 'MOV'}-${item.cuenta_bancaria_id}-${item.llave || item.rrs_id || idx}`} style={{ borderBottom: '1px solid var(--border-color)' }}>
                                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', whiteSpace: 'nowrap' }}>{formatDisplayDate(item.fecha)}</td>
                                                        {scope === 'all' && (
                                                            <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.78rem', whiteSpace: 'nowrap' }} title={item.cuenta_label}>
                                                                {item.numero_cuenta}
                                                            </td>
                                                        )}
                                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.76rem', textAlign: 'center', whiteSpace: 'nowrap' }}>
                                                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                                                                <span style={{
                                                                    display: 'inline-block',
                                                                    padding: '0.15rem 0.45rem',
                                                                    borderRadius: '4px',
                                                                    fontSize: '0.72rem',
                                                                    fontWeight: 600,
                                                                    ...badgeStyle
                                                                }}>
                                                                    {item.tipo_codigo || '-'}
                                                                </span>
                                                                {isCheque && item.sync_action === 'UPDATE_RESERVED' && (
                                                                    <span
                                                                        title="Cheque reservado/no emitido en SIPE Admin ($0.00) que ya fue emitido en RRS"
                                                                        style={{ padding: '0.1rem 0.35rem', borderRadius: '4px', fontSize: '0.66rem', fontWeight: 700, background: 'rgba(14, 165, 233, 0.16)', color: '#0369a1' }}
                                                                    >
                                                                        ACTUALIZAR
                                                                    </span>
                                                                )}
                                                                {isCheque && item.cheque_anulado && (
                                                                    <span style={{ padding: '0.1rem 0.35rem', borderRadius: '4px', fontSize: '0.66rem', fontWeight: 700, background: 'rgba(239, 68, 68, 0.14)', color: '#b91c1c' }}>
                                                                        ANULADO
                                                                    </span>
                                                                )}
                                                                {isCheque && !item.cheque_anulado && item.fue_noemitido && (
                                                                    <span style={{ padding: '0.1rem 0.35rem', borderRadius: '4px', fontSize: '0.66rem', fontWeight: 700, background: 'rgba(100, 116, 139, 0.18)', color: '#475569' }}>
                                                                        NO EMITIDO
                                                                    </span>
                                                                )}
                                                                {isCheque && !item.cheque_anulado && !item.fue_noemitido && item.es_reservado && (
                                                                    <span style={{ padding: '0.1rem 0.35rem', borderRadius: '4px', fontSize: '0.66rem', fontWeight: 700, background: 'rgba(245, 158, 11, 0.18)', color: '#92400e' }}>
                                                                        RESERVADO
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </td>
                                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', whiteSpace: 'nowrap' }}>{item.documento || '-'}</td>
                                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', maxWidth: '300px' }} title={[item.beneficiario, item.concepto].filter(Boolean).join(' — ')}>
                                                            {isCheque && item.beneficiario ? (
                                                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.1rem' }}>
                                                                    <span style={{ fontWeight: 600, fontSize: '0.78rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.beneficiario}</span>
                                                                    <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.concepto || '-'}</span>
                                                                </div>
                                                            ) : (
                                                                <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.concepto || '-'}</div>
                                                            )}
                                                        </td>
                                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', whiteSpace: 'nowrap', color: item.abono > 0 ? '#047857' : 'var(--text-muted)', fontWeight: item.abono > 0 ? 600 : 400 }}>
                                                            {item.abono > 0 ? formatMoney(item.abono) : '-'}
                                                        </td>
                                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', whiteSpace: 'nowrap', color: item.cargo > 0 ? '#b91c1c' : 'var(--text-muted)', fontWeight: item.cargo > 0 ? 600 : 400 }}>
                                                            {item.cargo > 0 ? formatMoney(item.cargo) : '-'}
                                                        </td>
                                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', whiteSpace: 'nowrap' }}>{formatDisplayDate(item.fecha_aplicado)}</td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        )}
                    </>
                )}

                {loading && !preview && (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', padding: '1.5rem 1rem', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                        <RefreshCw size={16} className="animate-spin" />
                        <span>Consultando movimientos y cheques en RRS y comparando con SIPE Admin...</span>
                    </div>
                )}
            </div>
        </Modal>
    );
}

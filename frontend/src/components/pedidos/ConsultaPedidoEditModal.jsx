import React, { useState, useEffect, useMemo } from 'react';
import {
    Pencil,
    Save,
    RefreshCw,
    Lock,
    Truck,
    Fuel,
    CreditCard,
    Copy,
    Sparkles,
    ShieldAlert,
    ShieldCheck,
    FileEdit
} from 'lucide-react';
import Modal from '../Modal';
import api from '../../services/api';
import { useToast } from '../Toast';
import { OrderStatusBadge } from './ConsultaPedidoDetailModal';

const FUEL_ROWS = [
    { key: 'D', label: 'Diésel', color: '#d97706', qtyKey: 'p_diesel', costKey: 'costo_d' },
    { key: 'R', label: 'Regular', color: '#059669', qtyKey: 'p_regular', costKey: 'costo_r' },
    { key: 'S', label: 'Súper', color: '#dc2626', qtyKey: 'p_super', costKey: 'costo_s' },
    { key: 'I', label: 'Ion Diésel', color: '#7c3aed', qtyKey: 'p_ion', costKey: 'costo_i' }
];

const QUICK_REASONS = [
    'Reprogramación de fecha / N° de orden',
    'Recorte de galones en terminal',
    'Agregar forma de pago',
    'Ajuste de flete o pipa',
    'Corrección de costo / datos'
];

const PAYMENT_QUICK_CHIPS = [
    { label: '+ PROM#1897', token: ' - PROM#1897' },
    { label: '+ CHQ', token: ' - CHQ #' },
    { label: '+ TRANSF.', token: ' - TRANSF. ' },
    { label: '+ CRÉDITO', token: ' - CREDITO' }
];

function toYMD(raw) {
    if (!raw) return '';
    const str = String(raw).trim();
    const ymd = str.match(/^(\d{4}-\d{2}-\d{2})/);
    if (ymd) return ymd[1];
    const dmy = str.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
    const d = new Date(str);
    return !Number.isNaN(d.getTime()) ? d.toISOString().slice(0, 10) : '';
}

function fmtNum(val, dec = 2) {
    const n = parseFloat(val) || 0;
    return n.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });
}

function fmtMoney(val, dec = 2) {
    return `$${fmtNum(val, dec)}`;
}

function buildFallbackPolicy(order, isAdmin) {
    if (!order) {
        return {
            tier: 'FULL',
            restrictedToPaymentMeta: false,
            requiresReason: false,
            isShared: false,
            warnings: [],
            summary: '',
            editableFields: {
                fecha: true,
                numero: true,
                id_estacion: true,
                id_carrier_local: true,
                pipa: true,
                flete: true,
                gallons: true,
                costs: true,
                forma_pago: true,
                observacion: true
            }
        };
    }
    if (order.edit_policy && order.edit_policy.editableFields) {
        return order.edit_policy;
    }
    const estado = String(order.estado || 'PENDIENTE').trim().toUpperCase();
    const isShared = (parseFloat(order.compartido) || 0) > 0;
    if (estado === 'RECIBIDO') {
        return {
            tier: 'RECEIVED_META_ONLY',
            restrictedToPaymentMeta: true,
            requiresReason: true,
            isShared,
            warnings: ['Pedido ya descargado y contabilizado: galones, costos, estación, fecha y pagos bancarios están bloqueados.'],
            summary: 'Pedido RECIBIDO: solo se permite complementar Forma de Pago y Observación.',
            editableFields: {
                fecha: false,
                numero: false,
                id_estacion: false,
                id_carrier_local: false,
                pipa: false,
                flete: false,
                gallons: false,
                costs: false,
                forma_pago: true,
                observacion: true
            }
        };
    }
    if (estado === 'VISTO') {
        return {
            tier: 'VISTO_CONTROLLED',
            restrictedToPaymentMeta: false,
            requiresReason: true,
            isShared,
            warnings: ['Pedido en estado VISTO (sin descarga ni vínculos financieros). Puedes ajustar fecha, N° de orden (salvo viaje compartido), galones, costos/flete y forma de pago con motivo obligatorio; la estación queda protegida.'],
            summary: isAdmin
                ? 'Pedido VISTO (Admin): edición operativa habilitada con motivo obligatorio y registro en bitácora.'
                : 'Pedido VISTO: permite editar fecha, N° de orden, galones, costos, transporte/flete y forma de pago (requiere motivo del cambio).',
            editableFields: {
                fecha: true,
                numero: !isShared,
                id_estacion: Boolean(isAdmin) && !isShared,
                id_carrier_local: true,
                pipa: true,
                flete: true,
                gallons: true,
                costs: true,
                forma_pago: true,
                observacion: true
            }
        };
    }
    return {
        tier: 'FULL',
        restrictedToPaymentMeta: false,
        requiresReason: false,
        isShared,
        warnings: isShared ? ['Viaje compartido: N° de orden y estación permanecen bloqueados.'] : [],
        summary: 'Pedido PENDIENTE: edición operativa completa habilitada antes de la confirmación de pista.',
        editableFields: {
            fecha: true,
            numero: !isShared,
            id_estacion: !isShared,
            id_carrier_local: true,
            pipa: true,
            flete: true,
            gallons: true,
            costs: true,
            forma_pago: true,
            observacion: true
        }
    };
}

export default function ConsultaPedidoEditModal({
    open,
    order,
    stations = [],
    carriers = [],
    fletes = [],
    isAdmin = false,
    onClose,
    onSuccess
}) {
    const { addToast } = useToast();
    const [saving, setSaving] = useState(false);

    const [form, setForm] = useState({
        fecha: '',
        numero: '',
        id_estacion: '',
        id_carrier_local: '',
        pipa: 4000,
        flete: '0',
        forma_pago: '',
        observacion: '',
        motivo_cambio: '',
        p_diesel: '0',
        p_regular: '0',
        p_super: '0',
        p_ion: '0',
        costo_d: '0',
        costo_r: '0',
        costo_s: '0',
        costo_i: '0'
    });

    const policy = useMemo(() => buildFallbackPolicy(order, isAdmin), [order, isAdmin]);
    const ef = policy.editableFields;
    const isMetaOnly = Boolean(policy.restrictedToPaymentMeta);

    useEffect(() => {
        if (!open || !order) return;
        const carrierId = order.id_carrier_local || order.id_transportista || '';
        const pDiesel = parseFloat(order.p_diesel) || 0;
        const pRegular = parseFloat(order.p_regular) || 0;
        const pSuper = parseFloat(order.p_super) || 0;
        const pIon = parseFloat(order.p_ion) || 0;
        const sumGln = pDiesel + pRegular + pSuper + pIon;
        const inferredPipa = parseInt(order.pipa, 10) || (sumGln >= 8000 ? 8000 : 4000);

        setForm({
            fecha: toYMD(order.fecha),
            numero: String(order.numero || ''),
            id_estacion: String(order.id_estacion || ''),
            id_carrier_local: carrierId ? String(carrierId) : '',
            pipa: inferredPipa,
            flete: String(parseFloat(order.flete) || 0),
            forma_pago: String(order.forma_pago || ''),
            observacion: String(order.observacion || ''),
            motivo_cambio: '',
            p_diesel: String(pDiesel),
            p_regular: String(pRegular),
            p_super: String(pSuper),
            p_ion: String(pIon),
            costo_d: String(parseFloat(order.costo_d) || 0),
            costo_r: String(parseFloat(order.costo_r) || 0),
            costo_s: String(parseFloat(order.costo_s) || 0),
            costo_i: String(parseFloat(order.costo_i) || 0)
        });
    }, [open, order]);

    const suggestedFlete = useMemo(() => {
        if (!form.id_estacion || !form.id_carrier_local || !Array.isArray(fletes)) return null;
        const match = fletes.find(
            (f) =>
                String(f.id_estacion) === String(form.id_estacion) &&
                String(f.id_transportista) === String(form.id_carrier_local)
        );
        if (!match) return null;
        const rate = Number(form.pipa) >= 8000 ? parseFloat(match.pipa8000) : parseFloat(match.pipa4000);
        return Number.isFinite(rate) && rate >= 0 ? rate : null;
    }, [fletes, form.id_estacion, form.id_carrier_local, form.pipa]);

    const totals = useMemo(() => {
        const flete = parseFloat(form.flete) || 0;
        let totalGalones = 0;
        let totalEstimado = 0;
        const breakdown = {};

        FUEL_ROWS.forEach((f) => {
            const qty = Math.max(0, parseFloat(form[f.qtyKey]) || 0);
            const cost = Math.max(0, parseFloat(form[f.costKey]) || 0);
            const effCost = cost > 0 ? cost + flete : 0;
            const subtotal = qty * effCost;
            totalGalones += qty;
            totalEstimado += subtotal;
            breakdown[f.key] = { qty, cost, effCost, subtotal };
        });

        return { totalGalones, totalEstimado, flete, breakdown };
    }, [form]);

    const detectedChanges = useMemo(() => {
        if (!order) return [];
        const diffs = [];
        const addDiff = (key, label, before, after, structural = false) => {
            diffs.push({ key, label, before, after, structural });
        };

        if (String(form.forma_pago || '').trim() !== String(order.forma_pago || '').trim()) {
            addDiff('forma_pago', 'Forma de pago', order.forma_pago || '—', form.forma_pago.trim() || '—', false);
        }
        if (String(form.observacion || '').trim() !== String(order.observacion || '').trim()) {
            addDiff('observacion', 'Observación', order.observacion || '—', form.observacion.trim() || '—', false);
        }

        if (!isMetaOnly) {
            if (ef.fecha && form.fecha !== toYMD(order.fecha)) {
                addDiff('fecha', 'Fecha', toYMD(order.fecha), form.fecha, true);
            }
            if (ef.numero && form.numero.trim() !== String(order.numero || '').trim()) {
                addDiff('numero', 'N° Orden', order.numero || '—', form.numero.trim(), true);
            }
            if (ef.id_estacion && form.id_estacion !== String(order.id_estacion || '')) {
                addDiff('id_estacion', 'Estación', order.id_estacion, form.id_estacion, true);
            }
            FUEL_ROWS.forEach((f) => {
                const prevQty = parseFloat(order[f.qtyKey]) || 0;
                const nextQty = parseFloat(form[f.qtyKey]) || 0;
                if (Math.abs(nextQty - prevQty) > 0.0001) {
                    addDiff(f.qtyKey, `${f.label} (gln)`, fmtNum(prevQty, 2), fmtNum(nextQty, 2), true);
                }
                const prevCost = parseFloat(order[f.costKey]) || 0;
                const nextCost = parseFloat(form[f.costKey]) || 0;
                if (Math.abs(nextCost - prevCost) > 0.00001) {
                    addDiff(f.costKey, `Costo ${f.label}`, fmtMoney(prevCost, 4), fmtMoney(nextCost, 4), true);
                }
            });
            const prevFlete = parseFloat(order.flete) || 0;
            const nextFlete = parseFloat(form.flete) || 0;
            if (Math.abs(nextFlete - prevFlete) > 0.00001) {
                addDiff('flete', 'Flete', fmtMoney(prevFlete, 4), fmtMoney(nextFlete, 4), true);
            }
            const prevPipa = parseInt(order.pipa, 10) || 0;
            const nextPipa = parseInt(form.pipa, 10) || 0;
            if (prevPipa !== nextPipa) {
                addDiff('pipa', 'Pipa', `${prevPipa || '—'}`, `${nextPipa}`, false);
            }
            const prevCarrier = String(order.id_carrier_local || order.id_transportista || '');
            if (String(form.id_carrier_local || '') !== prevCarrier) {
                addDiff('id_carrier_local', 'Transportista', prevCarrier || '—', form.id_carrier_local || '—', false);
            }
        }
        return diffs;
    }, [order, form, isMetaOnly, ef.fecha, ef.numero, ef.id_estacion]);

    const hasStructuralChange = detectedChanges.some((d) => d.structural);
    const mustProvideReason = Boolean(policy.requiresReason) || hasStructuralChange;
    const effectiveReasonLen = Math.max(
        form.motivo_cambio.trim().length,
        form.observacion.trim() !== String(order?.observacion || '').trim() ? form.observacion.trim().length : 0
    );

    const handleField = (key, value) => {
        setForm((prev) => ({ ...prev, [key]: value }));
    };

    const handleAppendPaymentToken = (token) => {
        setForm((prev) => {
            const base = String(prev.forma_pago || '').trimEnd();
            const next = `${base}${token}`.slice(0, 200);
            return { ...prev, forma_pago: next };
        });
    };

    const handleSelectPipa = (nextPipa) => {
        if (!ef.pipa) return;
        setForm((prev) => {
            const next = { ...prev, pipa: nextPipa };
            const match = (fletes || []).find(
                (f) =>
                    String(f.id_estacion) === String(prev.id_estacion) &&
                    String(f.id_transportista) === String(prev.id_carrier_local)
            );
            if (match) {
                const rate = nextPipa >= 8000 ? parseFloat(match.pipa8000) : parseFloat(match.pipa4000);
                if (Number.isFinite(rate) && rate >= 0) {
                    next.flete = String(rate);
                }
            }
            return next;
        });
    };

    const handleApplySuggestedFlete = () => {
        if (suggestedFlete === null || !ef.flete) return;
        setForm((prev) => ({ ...prev, flete: String(suggestedFlete) }));
        addToast(`Tarifa de flete aplicada (${fmtMoney(suggestedFlete, 5)}/gln)`, 'info');
    };

    const handleCopyEstimatedTotal = async () => {
        const val = totals.totalEstimado.toFixed(2);
        try {
            await navigator.clipboard.writeText(val);
            addToast(`Total estimado $${val} copiado al portapapeles`, 'success');
        } catch (_) {
            addToast(`Total estimado: $${val}`, 'info');
        }
    };

    const handleSubmit = async (e) => {
        if (e) e.preventDefault();
        if (!order || saving) return;

        if (detectedChanges.length === 0) {
            addToast('No hay cambios pendientes para guardar', 'warning');
            return;
        }

        if (mustProvideReason && effectiveReasonLen < 5) {
            addToast('Indica brevemente el motivo de la modificación (mínimo 5 caracteres)', 'warning');
            return;
        }

        if (!isMetaOnly) {
            if (!form.numero.trim()) {
                addToast('El número de orden es obligatorio', 'warning');
                return;
            }
            if (!form.id_estacion) {
                addToast('Debe seleccionar una estación', 'warning');
                return;
            }
            if (totals.totalGalones <= 0) {
                addToast('El pedido debe tener al menos un combustible con galones mayores a 0', 'warning');
                return;
            }
            if (totals.totalGalones > 25000) {
                addToast('El total de galones supera el límite seguro de 25,000 gln por pedido', 'warning');
                return;
            }
        }

        try {
            setSaving(true);
            const payload = isMetaOnly
                ? {
                    expected_estado: order.estado,
                    forma_pago: form.forma_pago.trim(),
                    observacion: form.observacion.trim(),
                    motivo_cambio: form.motivo_cambio.trim()
                }
                : {
                    expected_estado: order.estado,
                    motivo_cambio: form.motivo_cambio.trim(),
                    ...(ef.fecha ? { fecha: form.fecha } : {}),
                    ...(ef.numero ? { numero: form.numero.trim() } : {}),
                    ...(ef.id_estacion ? { id_estacion: form.id_estacion } : {}),
                    id_carrier_local: form.id_carrier_local ? Number(form.id_carrier_local) : null,
                    id_transportista: form.id_carrier_local ? Number(form.id_carrier_local) : (Number(order.id_transportista) || 0),
                    pipa: Number(form.pipa) || 4000,
                    flete: parseFloat(form.flete) || 0,
                    forma_pago: form.forma_pago.trim(),
                    observacion: form.observacion.trim(),
                    p_diesel: parseFloat(form.p_diesel) || 0,
                    p_regular: parseFloat(form.p_regular) || 0,
                    p_super: parseFloat(form.p_super) || 0,
                    p_ion: parseFloat(form.p_ion) || 0,
                    costo_d: parseFloat(form.costo_d) || 0,
                    costo_r: parseFloat(form.costo_r) || 0,
                    costo_s: parseFloat(form.costo_s) || 0,
                    costo_i: parseFloat(form.costo_i) || 0
                };

            const res = await api.put(`/operaciones/consulta-pedidos/orders/${order.id}`, payload);
            addToast(res.data?.message || 'Pedido actualizado exitosamente', 'success');
            if (onSuccess) onSuccess(res.data?.data || null);
        } catch (err) {
            const status = err.response?.status;
            const msg = err.response?.data?.error || err.response?.data?.message || 'Error al actualizar el pedido';
            addToast(msg, status === 409 ? 'warning' : 'error');
            if (status === 409 && onSuccess) {
                onSuccess(null);
            }
        } finally {
            setSaving(false);
        }
    };

    if (!open || !order) return null;

    const inputStyle = {
        width: '100%',
        height: '36px',
        fontSize: '0.82rem',
        padding: '0 0.55rem',
        borderRadius: '6px',
        border: '1px solid var(--border)',
        background: 'var(--bg-color)',
        color: 'var(--text-color)'
    };

    const disabledInputStyle = {
        ...inputStyle,
        opacity: 0.62,
        cursor: 'not-allowed',
        background: 'var(--bg-secondary)'
    };

    const labelStyle = {
        display: 'flex',
        alignItems: 'center',
        gap: '0.28rem',
        fontSize: '0.73rem',
        fontWeight: 700,
        textTransform: 'uppercase',
        letterSpacing: '0.03em',
        color: 'var(--text-muted)',
        marginBottom: '0.28rem'
    };

    const bannerTone = isMetaOnly
        ? { bg: 'rgba(245, 158, 11, 0.12)', border: 'rgba(245, 158, 11, 0.4)', iconColor: '#d97706', Icon: ShieldAlert }
        : policy.tier === 'VISTO_CONTROLLED'
            ? { bg: 'rgba(14, 165, 233, 0.10)', border: 'rgba(14, 165, 233, 0.35)', iconColor: '#0284c7', Icon: ShieldAlert }
            : { bg: 'rgba(16, 185, 129, 0.10)', border: 'rgba(16, 185, 129, 0.32)', iconColor: '#059669', Icon: ShieldCheck };
    const BannerIcon = bannerTone.Icon;

    const footerContent = (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', flexWrap: 'wrap', gap: '0.5rem' }}>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                {detectedChanges.length === 0
                    ? 'Modifica al menos un campo habilitado para guardar.'
                    : `${detectedChanges.length} cambio(s) listo(s) · Se registrará respaldo en Bitácora.`}
            </span>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button
                    type="button"
                    onClick={onClose}
                    disabled={saving}
                    className="btn-secondary"
                    style={{ height: '36px', padding: '0 0.95rem', fontSize: '0.82rem' }}
                >
                    Cancelar
                </button>
                <button
                    type="button"
                    onClick={handleSubmit}
                    disabled={saving || detectedChanges.length === 0}
                    className="btn-primary"
                    style={{ height: '36px', padding: '0 1.1rem', fontSize: '0.82rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                >
                    {saving ? <RefreshCw size={14} className="spin" /> : <Save size={14} />}
                    <span>{saving ? 'Guardando...' : 'Guardar Cambios'}</span>
                </button>
            </div>
        </div>
    );

    return (
        <Modal
            open={open && !!order}
            onClose={saving ? () => {} : onClose}
            size="lg"
            title={
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <Pencil size={17} color="var(--primary)" />
                    <span>Editar Pedido #{order.numero || order.id}</span>
                    <OrderStatusBadge estado={order.estado} />
                </span>
            }
            footer={footerContent}
        >
            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                {/* Política de mitigación según estado y vínculos financieros */}
                <div style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    justifyContent: 'space-between',
                    gap: '0.6rem',
                    padding: '0.6rem 0.8rem',
                    borderRadius: '8px',
                    background: bannerTone.bg,
                    border: `1px solid ${bannerTone.border}`,
                    fontSize: '0.78rem',
                    color: 'var(--text-color)',
                    flexWrap: 'wrap'
                }}>
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem', flex: '1 1 320px' }}>
                        <BannerIcon size={16} color={bannerTone.iconColor} style={{ flexShrink: 0, marginTop: '0.1rem' }} />
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                            <strong>{policy.summary}</strong>
                            {Array.isArray(policy.warnings) && policy.warnings.length > 0 && (
                                <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                                    {policy.warnings.join(' · ')}
                                </span>
                            )}
                        </div>
                    </div>
                    <span style={{ fontFamily: 'monospace', fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        ID RRS #{order.id}
                    </span>
                </div>

                {/* Datos generales */}
                <div className="form-grid form-grid-3">
                    <div>
                        <label style={labelStyle}>
                            {!ef.fecha && <Lock size={11} color="#d97706" />}
                            <span>Fecha Pedido</span>
                        </label>
                        <input
                            type="date"
                            value={form.fecha}
                            onChange={(e) => handleField('fecha', e.target.value)}
                            disabled={!ef.fecha}
                            style={!ef.fecha ? disabledInputStyle : inputStyle}
                            required
                        />
                    </div>
                    <div>
                        <label style={labelStyle}>
                            {!ef.numero && <Lock size={11} color="#d97706" />}
                            <span>N° Orden</span>
                        </label>
                        <input
                            type="text"
                            maxLength={15}
                            value={form.numero}
                            onChange={(e) => handleField('numero', e.target.value)}
                            disabled={!ef.numero}
                            style={!ef.numero ? disabledInputStyle : inputStyle}
                            placeholder="Ej. 30256197"
                            required
                        />
                    </div>
                    <div>
                        <label style={labelStyle}>
                            {!ef.id_estacion && <Lock size={11} color="#d97706" />}
                            <span>Estación</span>
                        </label>
                        <select
                            value={form.id_estacion}
                            onChange={(e) => handleField('id_estacion', e.target.value)}
                            disabled={!ef.id_estacion}
                            style={!ef.id_estacion ? disabledInputStyle : inputStyle}
                            required
                        >
                            <option value="">Seleccione estación...</option>
                            {stations.map((s) => (
                                <option key={s.id_empresa} value={s.id_empresa}>
                                    {s.titulo} ({s.id_empresa})
                                </option>
                            ))}
                        </select>
                    </div>
                </div>

                {/* Transporte, pipa y flete */}
                <div className="form-grid form-grid-3">
                    <div>
                        <label style={labelStyle}>
                            {!ef.id_carrier_local && <Lock size={11} color="#d97706" />}
                            <Truck size={12} />
                            <span>Transportista</span>
                        </label>
                        <select
                            value={form.id_carrier_local}
                            onChange={(e) => handleField('id_carrier_local', e.target.value)}
                            disabled={!ef.id_carrier_local}
                            style={!ef.id_carrier_local ? disabledInputStyle : inputStyle}
                        >
                            <option value="">Sin asignar / Mantener</option>
                            {carriers.map((c) => (
                                <option key={c.id} value={String(c.id)}>
                                    {c.description}{c.code ? ` (${c.code})` : ''}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div>
                        <label style={labelStyle}>
                            {!ef.pipa && <Lock size={11} color="#d97706" />}
                            <span>Pipa / Capacidad</span>
                        </label>
                        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                            {[4000, 8000].map((cap) => {
                                const active = Number(form.pipa) === cap;
                                return (
                                    <button
                                        key={cap}
                                        type="button"
                                        disabled={!ef.pipa}
                                        onClick={() => handleSelectPipa(cap)}
                                        style={{
                                            flex: '1 1 70px',
                                            height: '36px',
                                            borderRadius: '6px',
                                            border: active ? '1px solid var(--primary)' : '1px solid var(--border)',
                                            background: active ? 'rgba(59, 130, 246, 0.16)' : 'var(--bg-color)',
                                            color: active ? 'var(--primary)' : 'var(--text-color)',
                                            fontWeight: active ? 700 : 500,
                                            fontSize: '0.8rem',
                                            cursor: !ef.pipa ? 'not-allowed' : 'pointer',
                                            opacity: !ef.pipa ? 0.62 : 1
                                        }}
                                    >
                                        {cap.toLocaleString('en-US')}
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.28rem', gap: '0.25rem' }}>
                            <label style={{ ...labelStyle, marginBottom: 0 }}>
                                {!ef.flete && <Lock size={11} color="#d97706" />}
                                <span>Flete ($/gln)</span>
                            </label>
                            {ef.flete && suggestedFlete !== null && Math.abs((parseFloat(form.flete) || 0) - suggestedFlete) > 0.00001 && (
                                <button
                                    type="button"
                                    onClick={handleApplySuggestedFlete}
                                    style={{
                                        border: 'none',
                                        background: 'rgba(16, 185, 129, 0.14)',
                                        color: '#059669',
                                        borderRadius: '4px',
                                        padding: '0.1rem 0.35rem',
                                        fontSize: '0.68rem',
                                        fontWeight: 700,
                                        cursor: 'pointer',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '0.2rem'
                                    }}
                                    title="Aplicar tarifa configurada en web_fletes"
                                >
                                    <Sparkles size={10} />
                                    {fmtMoney(suggestedFlete, 4)}
                                </button>
                            )}
                        </div>
                        <input
                            type="number"
                            step="0.00001"
                            min="0"
                            max="5"
                            value={form.flete}
                            onChange={(e) => handleField('flete', e.target.value)}
                            disabled={!ef.flete}
                            style={!ef.flete ? disabledInputStyle : { ...inputStyle, textAlign: 'right' }}
                        />
                    </div>
                </div>

                {/* Tabla de combustibles: cantidades (recortes) y costos */}
                <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem', flexWrap: 'wrap', gap: '0.35rem' }}>
                        <span style={{ ...labelStyle, marginBottom: 0 }}>
                            {!ef.gallons && <Lock size={12} color="#d97706" />}
                            <Fuel size={13} color="var(--primary)" />
                            <span>Cantidades Pedidas y Costos por Combustible</span>
                        </span>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                            Total: <strong style={{ color: 'var(--primary)' }}>{fmtNum(totals.totalGalones, 2)} gln</strong>
                        </span>
                    </div>

                    <div className="table-responsive" style={{ border: '1px solid var(--border)', borderRadius: '8px' }}>
                        <table style={{ width: '100%', minWidth: '560px', borderCollapse: 'collapse' }}>
                            <thead>
                                <tr style={{ background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border)' }}>
                                    <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.73rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'left' }}>Producto</th>
                                    <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.73rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'right', width: '130px' }}>Cantidad (Gln)</th>
                                    <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.73rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'right', width: '135px' }}>Costo ($/gln)</th>
                                    <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.73rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'right', width: '115px' }}>Costo + Flete</th>
                                    <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.73rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'right', width: '125px' }}>Subtotal Est.</th>
                                </tr>
                            </thead>
                            <tbody>
                                {FUEL_ROWS.map((fuel) => {
                                    const rowStats = totals.breakdown[fuel.key] || { effCost: 0, subtotal: 0 };
                                    return (
                                        <tr key={fuel.key} style={{ borderBottom: '1px solid var(--border)' }}>
                                            <td style={{ padding: '0.4rem 0.5rem', fontSize: '0.8rem', fontWeight: 700, color: fuel.color }}>
                                                {fuel.label}
                                            </td>
                                            <td style={{ padding: '0.35rem 0.5rem', textAlign: 'right' }}>
                                                <input
                                                    type="number"
                                                    step="0.01"
                                                    min="0"
                                                    max="25000"
                                                    value={form[fuel.qtyKey]}
                                                    onChange={(e) => handleField(fuel.qtyKey, e.target.value)}
                                                    disabled={!ef.gallons}
                                                    style={{
                                                        ...(!ef.gallons ? disabledInputStyle : inputStyle),
                                                        width: '115px',
                                                        height: '32px',
                                                        textAlign: 'right',
                                                        fontWeight: 700
                                                    }}
                                                />
                                            </td>
                                            <td style={{ padding: '0.35rem 0.5rem', textAlign: 'right' }}>
                                                <input
                                                    type="number"
                                                    step="0.00001"
                                                    min="0"
                                                    max="25"
                                                    value={form[fuel.costKey]}
                                                    onChange={(e) => handleField(fuel.costKey, e.target.value)}
                                                    disabled={!ef.costs}
                                                    style={{
                                                        ...(!ef.costs ? disabledInputStyle : inputStyle),
                                                        width: '120px',
                                                        height: '32px',
                                                        textAlign: 'right'
                                                    }}
                                                />
                                            </td>
                                            <td style={{ padding: '0.4rem 0.5rem', fontSize: '0.78rem', textAlign: 'right', color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                                                {rowStats.effCost > 0 ? fmtMoney(rowStats.effCost, 4) : '—'}
                                            </td>
                                            <td style={{ padding: '0.4rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', fontWeight: 700 }}>
                                                {rowStats.subtotal > 0 ? fmtMoney(rowStats.subtotal, 2) : '—'}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                            <tfoot>
                                <tr style={{ background: 'var(--bg-secondary)', borderTop: '2px solid var(--border)', fontWeight: 700 }}>
                                    <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.76rem', textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                                        Totales del Pedido
                                    </td>
                                    <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.82rem', textAlign: 'right', color: 'var(--primary)' }}>
                                        {fmtNum(totals.totalGalones, 2)} gln
                                    </td>
                                    <td colSpan={2} style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textAlign: 'right', color: 'var(--text-muted)' }}>
                                        Total Estimado (c/flete):
                                    </td>
                                    <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.84rem', textAlign: 'right', color: '#059669' }}>
                                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', justifyContent: 'flex-end' }}>
                                            <span>{fmtMoney(totals.totalEstimado, 2)}</span>
                                            <button
                                                type="button"
                                                onClick={handleCopyEstimatedTotal}
                                                className="icon-btn"
                                                style={{ width: '22px', height: '22px', padding: 0 }}
                                                title="Copiar monto estimado"
                                            >
                                                <Copy size={12} />
                                            </button>
                                        </span>
                                    </td>
                                </tr>
                            </tfoot>
                        </table>
                    </div>
                </div>

                {/* Forma de pago y observaciones */}
                <div className="form-grid form-grid-2">
                    <div>
                        <label style={labelStyle}>
                            <CreditCard size={12} />
                            <span>Forma de Pago / Referencia</span>
                        </label>
                        <input
                            type="text"
                            maxLength={200}
                            value={form.forma_pago}
                            onChange={(e) => handleField('forma_pago', e.target.value)}
                            style={inputStyle}
                            placeholder="Ej. SHELL CHALCHUAPA - $38,246.75 - PROM#1897"
                        />
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.28rem', marginTop: '0.3rem', alignItems: 'center' }}>
                            {PAYMENT_QUICK_CHIPS.map((chip) => (
                                <button
                                    key={chip.label}
                                    type="button"
                                    onClick={() => handleAppendPaymentToken(chip.token)}
                                    style={{
                                        border: '1px solid var(--border)',
                                        background: 'var(--bg-secondary)',
                                        color: 'var(--text-color)',
                                        borderRadius: '999px',
                                        padding: '0.1rem 0.45rem',
                                        fontSize: '0.68rem',
                                        fontWeight: 600,
                                        cursor: 'pointer'
                                    }}
                                    title="Agregar al final sin borrar lo existente"
                                >
                                    {chip.label}
                                </button>
                            ))}
                            <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginLeft: 'auto' }}>
                                {form.forma_pago.length}/200
                            </span>
                        </div>
                    </div>
                    <div>
                        <label style={labelStyle}>Observación / Nota de Recorte</label>
                        <input
                            type="text"
                            maxLength={200}
                            value={form.observacion}
                            onChange={(e) => handleField('observacion', e.target.value)}
                            style={inputStyle}
                            placeholder="Ej. Recorte de 1,000 gln Súper por disponibilidad..."
                        />
                        <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: '0.3rem' }}>
                            {form.observacion.length}/200 caracteres (visible en RRS).
                        </div>
                    </div>
                </div>

                {/* Motivo del cambio para Bitácora */}
                <div style={{
                    padding: '0.65rem 0.8rem',
                    borderRadius: '8px',
                    background: 'var(--bg-secondary)',
                    border: '1px solid var(--border)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.4rem'
                }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.3rem' }}>
                        <label style={{ ...labelStyle, marginBottom: 0 }}>
                            <FileEdit size={12} color="var(--primary)" />
                            <span>
                                Motivo de la Modificación {mustProvideReason ? '(Obligatorio)' : '(Opcional)'}
                            </span>
                        </label>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.28rem' }}>
                            {QUICK_REASONS.map((reasonText) => (
                                <button
                                    key={reasonText}
                                    type="button"
                                    onClick={() => handleField('motivo_cambio', reasonText)}
                                    style={{
                                        border: '1px solid var(--border)',
                                        background: form.motivo_cambio === reasonText ? 'rgba(59, 130, 246, 0.16)' : 'var(--bg-color)',
                                        color: form.motivo_cambio === reasonText ? 'var(--primary)' : 'var(--text-muted)',
                                        borderRadius: '999px',
                                        padding: '0.1rem 0.48rem',
                                        fontSize: '0.68rem',
                                        fontWeight: 600,
                                        cursor: 'pointer'
                                    }}
                                >
                                    {reasonText}
                                </button>
                            ))}
                        </div>
                    </div>
                    <input
                        type="text"
                        maxLength={250}
                        value={form.motivo_cambio}
                        onChange={(e) => handleField('motivo_cambio', e.target.value)}
                        style={inputStyle}
                        placeholder="Ej. Terminal recortó 1,000 gln Súper / Se agregó pago PROM#1897 para Chalchuapa..."
                    />
                </div>

                {/* Resumen de cambios antes de guardar */}
                {detectedChanges.length > 0 && (
                    <div style={{
                        padding: '0.55rem 0.75rem',
                        borderRadius: '8px',
                        background: 'rgba(59, 130, 246, 0.06)',
                        border: '1px solid rgba(59, 130, 246, 0.25)',
                        fontSize: '0.75rem'
                    }}>
                        <div style={{ fontWeight: 700, color: 'var(--primary)', marginBottom: '0.3rem', textTransform: 'uppercase', fontSize: '0.7rem' }}>
                            Resumen de cambios a registrar en Bitácora ({detectedChanges.length})
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                            {detectedChanges.map((c) => (
                                <span
                                    key={c.key}
                                    style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '0.25rem',
                                        padding: '0.16rem 0.48rem',
                                        borderRadius: '6px',
                                        background: 'var(--card-bg)',
                                        border: '1px solid var(--border)',
                                        fontSize: '0.72rem'
                                    }}
                                >
                                    <strong>{c.label}:</strong>
                                    <span style={{ color: 'var(--text-muted)', textDecoration: 'line-through' }}>{c.before}</span>
                                    <span>&rarr;</span>
                                    <span style={{ color: 'var(--primary)', fontWeight: 700 }}>{c.after}</span>
                                </span>
                            ))}
                        </div>
                    </div>
                )}
            </form>
        </Modal>
    );
}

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
    Sparkles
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

export default function ConsultaPedidoEditModal({
    open,
    order,
    stations = [],
    carriers = [],
    fletes = [],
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
        p_diesel: '0',
        p_regular: '0',
        p_super: '0',
        p_ion: '0',
        costo_d: '0',
        costo_r: '0',
        costo_s: '0',
        costo_i: '0'
    });

    const isReceived = String(order?.estado || '').trim().toUpperCase() === 'RECIBIDO';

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

    const handleField = (key, value) => {
        setForm((prev) => ({ ...prev, [key]: value }));
    };

    const handleSelectPipa = (nextPipa) => {
        if (isReceived) return;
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
        if (suggestedFlete === null || isReceived) return;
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

        if (!isReceived) {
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
        }

        try {
            setSaving(true);
            const payload = isReceived
                ? {
                    forma_pago: form.forma_pago.trim(),
                    observacion: form.observacion.trim()
                }
                : {
                    fecha: form.fecha,
                    numero: form.numero.trim(),
                    id_estacion: form.id_estacion,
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
            addToast(
                err.response?.data?.error || err.response?.data?.message || 'Error al actualizar el pedido',
                'error'
            );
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
        opacity: 0.65,
        cursor: 'not-allowed',
        background: 'var(--bg-secondary)'
    };

    const labelStyle = {
        display: 'block',
        fontSize: '0.73rem',
        fontWeight: 700,
        textTransform: 'uppercase',
        letterSpacing: '0.03em',
        color: 'var(--text-muted)',
        marginBottom: '0.28rem'
    };

    const footerContent = (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', flexWrap: 'wrap', gap: '0.5rem' }}>
            <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                {isReceived
                    ? 'Solo se actualizarán Forma de Pago y Observación en RRS.'
                    : 'Los cambios se guardan directo en RRS (y sincronizan el pedido origen si aplica).'}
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
                    disabled={saving}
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
            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
                {isReceived ? (
                    <div style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: '0.55rem',
                        padding: '0.6rem 0.8rem',
                        borderRadius: '8px',
                        background: 'rgba(245, 158, 11, 0.12)',
                        border: '1px solid rgba(245, 158, 11, 0.35)',
                        fontSize: '0.78rem',
                        color: 'var(--text-color)'
                    }}>
                        <Lock size={15} color="#d97706" style={{ flexShrink: 0, marginTop: '0.1rem' }} />
                        <span>
                            <strong>Pedido ya RECIBIDO:</strong> para proteger inventario y costos ya descargados, solo se permite modificar <strong>Forma de Pago / Referencia</strong> y <strong>Observación</strong>.
                        </span>
                    </div>
                ) : (
                    <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: '0.4rem',
                        padding: '0.5rem 0.75rem',
                        borderRadius: '8px',
                        background: 'var(--bg-secondary)',
                        border: '1px solid var(--border)',
                        fontSize: '0.78rem',
                        color: 'var(--text-muted)'
                    }}>
                        <span>
                            Ajusta recortes de galones, costos, transporte/flete o agrega formas de pago antes de recibir el pedido.
                        </span>
                        <span style={{ fontFamily: 'monospace', fontSize: '0.74rem' }}>ID RRS: #{order.id}</span>
                    </div>
                )}

                {/* Datos generales */}
                <div className="form-grid form-grid-3">
                    <div>
                        <label style={labelStyle}>Fecha Pedido</label>
                        <input
                            type="date"
                            value={form.fecha}
                            onChange={(e) => handleField('fecha', e.target.value)}
                            disabled={isReceived}
                            style={isReceived ? disabledInputStyle : inputStyle}
                            required
                        />
                    </div>
                    <div>
                        <label style={labelStyle}>N° Orden</label>
                        <input
                            type="text"
                            maxLength={15}
                            value={form.numero}
                            onChange={(e) => handleField('numero', e.target.value)}
                            disabled={isReceived}
                            style={isReceived ? disabledInputStyle : inputStyle}
                            placeholder="Ej. 102548"
                            required
                        />
                    </div>
                    <div>
                        <label style={labelStyle}>Estación</label>
                        <select
                            value={form.id_estacion}
                            onChange={(e) => handleField('id_estacion', e.target.value)}
                            disabled={isReceived}
                            style={isReceived ? disabledInputStyle : inputStyle}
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
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                                <Truck size={12} /> Transportista
                            </span>
                        </label>
                        <select
                            value={form.id_carrier_local}
                            onChange={(e) => handleField('id_carrier_local', e.target.value)}
                            disabled={isReceived}
                            style={isReceived ? disabledInputStyle : inputStyle}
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
                        <label style={labelStyle}>Pipa / Capacidad</label>
                        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                            {[4000, 8000].map((cap) => {
                                const active = Number(form.pipa) === cap;
                                return (
                                    <button
                                        key={cap}
                                        type="button"
                                        disabled={isReceived}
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
                                            cursor: isReceived ? 'not-allowed' : 'pointer',
                                            opacity: isReceived ? 0.65 : 1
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
                            <label style={{ ...labelStyle, marginBottom: 0 }}>Flete ($/gln)</label>
                            {!isReceived && suggestedFlete !== null && Math.abs((parseFloat(form.flete) || 0) - suggestedFlete) > 0.00001 && (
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
                            value={form.flete}
                            onChange={(e) => handleField('flete', e.target.value)}
                            disabled={isReceived}
                            style={isReceived ? disabledInputStyle : { ...inputStyle, textAlign: 'right' }}
                        />
                    </div>
                </div>

                {/* Tabla de combustibles: cantidades (recortes) y costos */}
                <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem', flexWrap: 'wrap', gap: '0.35rem' }}>
                        <span style={{ ...labelStyle, marginBottom: 0, display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                            <Fuel size={13} color="var(--primary)" /> Cantidades Pedidas y Costos por Combustible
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
                                                    value={form[fuel.qtyKey]}
                                                    onChange={(e) => handleField(fuel.qtyKey, e.target.value)}
                                                    disabled={isReceived}
                                                    style={{
                                                        ...(isReceived ? disabledInputStyle : inputStyle),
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
                                                    value={form[fuel.costKey]}
                                                    onChange={(e) => handleField(fuel.costKey, e.target.value)}
                                                    disabled={isReceived}
                                                    style={{
                                                        ...(isReceived ? disabledInputStyle : inputStyle),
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
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                                <CreditCard size={12} /> Forma de Pago / Referencia
                            </span>
                        </label>
                        <input
                            type="text"
                            maxLength={200}
                            value={form.forma_pago}
                            onChange={(e) => handleField('forma_pago', e.target.value)}
                            style={inputStyle}
                            placeholder="Ej. CHEQUE 12345 / TRANSF. BAC / CRÉDITO"
                        />
                        <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                            {form.forma_pago.length}/200 caracteres — ideal para agregar formas de pago (ej. Chalchuapa).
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
                        <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                            {form.observacion.length}/200 caracteres.
                        </div>
                    </div>
                </div>
            </form>
        </Modal>
    );
}

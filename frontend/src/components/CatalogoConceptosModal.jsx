import React, { useState, useEffect, useCallback } from 'react';
import { BookOpen, Search, Plus, Edit2, Trash2, Save, X, RotateCcw, Loader2 } from 'lucide-react';
import api from '../services/api';
import Modal from './Modal';
import { useConfirm } from './ConfirmDialog';
import { useToast } from './Toast';
import { invalidateConceptosCatalogCache } from '../utils/conceptosCatalogCache';

const TIPO_BADGE_META = {
    CARGO: { label: 'CARGO', bg: 'rgba(239, 68, 68, 0.16)', color: '#f87171', border: 'rgba(239, 68, 68, 0.35)' },
    ABONO: { label: 'ABONO', bg: 'rgba(34, 197, 94, 0.16)', color: '#4ade80', border: 'rgba(34, 197, 94, 0.35)' },
    AMBOS: { label: 'AMBOS', bg: 'rgba(59, 130, 246, 0.16)', color: '#93c5fd', border: 'rgba(59, 130, 246, 0.35)' }
};

const EMPTY_FORM = {
    codigo: '',
    descripcion: '',
    tipo_movimiento: 'AMBOS',
    cod_cta: '',
    palabras_clave: ''
};

export default function CatalogoConceptosModal({ open, isOpen, onClose, onChanged }) {
    const activeOpen = Boolean(open !== undefined ? open : isOpen);
    const { confirm } = useConfirm();
    const { addToast } = useToast();

    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [tipoFilter, setTipoFilter] = useState('');
    const [estadoFilter, setEstadoFilter] = useState('1');

    const [formOpen, setFormOpen] = useState(false);
    const [editingItem, setEditingItem] = useState(null);
    const [form, setForm] = useState(EMPTY_FORM);
    const [saving, setSaving] = useState(false);
    const [loadingNextCode, setLoadingNextCode] = useState(false);

    const fetchConceptos = useCallback(async () => {
        if (!activeOpen) return;
        setLoading(true);
        try {
            const params = { limit: 250 };
            if (searchQuery.trim()) params.q = searchQuery.trim();
            if (tipoFilter) params.tipo_movimiento = tipoFilter;
            if (estadoFilter !== 'all') params.activo = estadoFilter;

            const res = await api.get('/bancos/conceptos', { params });
            const list = res?.data?.conceptos || res?.data?.items || [];
            setItems(Array.isArray(list) ? list : []);
        } catch (err) {
            addToast(err?.response?.data?.message || 'Error al cargar el catálogo de conceptos', 'error');
        } finally {
            setLoading(false);
        }
    }, [activeOpen, searchQuery, tipoFilter, estadoFilter, addToast]);

    useEffect(() => {
        if (!activeOpen) {
            setFormOpen(false);
            setEditingItem(null);
            setForm(EMPTY_FORM);
            return undefined;
        }
        const timer = setTimeout(() => {
            fetchConceptos();
        }, 160);
        return () => clearTimeout(timer);
    }, [activeOpen, fetchConceptos]);

    const handleOpenNew = async () => {
        setEditingItem(null);
        setForm({ ...EMPTY_FORM });
        setFormOpen(true);
        setLoadingNextCode(true);
        try {
            const res = await api.get('/bancos/conceptos/siguiente-codigo');
            const nextCod = res?.data?.codigo || '';
            setForm((prev) => ({ ...prev, codigo: nextCod }));
        } catch {
            // El backend asigna correlativo automático si queda vacío
        } finally {
            setLoadingNextCode(false);
        }
    };

    const handleOpenEdit = (item) => {
        setEditingItem(item);
        setForm({
            codigo: item.codigo || '',
            descripcion: item.descripcion || '',
            tipo_movimiento: item.tipo_movimiento || 'AMBOS',
            cod_cta: item.cod_cta || '',
            palabras_clave: item.palabras_clave || ''
        });
        setFormOpen(true);
    };

    const handleCancelForm = () => {
        setFormOpen(false);
        setEditingItem(null);
        setForm(EMPTY_FORM);
    };

    const handleSave = async (e) => {
        e.preventDefault();
        if (saving) return;

        const desc = String(form.descripcion || '').trim().toUpperCase();
        if (!desc) {
            addToast('La descripción del concepto es requerida', 'warning');
            return;
        }

        const payload = {
            codigo: form.codigo ? String(form.codigo).trim().toUpperCase() : null,
            descripcion: desc,
            tipo_movimiento: form.tipo_movimiento || 'AMBOS',
            cod_cta: form.cod_cta ? String(form.cod_cta).trim() : null,
            palabras_clave: form.palabras_clave ? String(form.palabras_clave).trim().toUpperCase() : null
        };

        setSaving(true);
        try {
            if (editingItem) {
                await api.put(`/bancos/conceptos/${editingItem.id}`, payload);
                addToast('Concepto actualizado correctamente', 'success');
            } else {
                await api.post('/bancos/conceptos', payload);
                addToast('Concepto creado correctamente', 'success');
            }
            invalidateConceptosCatalogCache();
            onChanged?.();
            handleCancelForm();
            await fetchConceptos();
        } catch (err) {
            addToast(err?.response?.data?.message || 'Error al guardar el concepto', 'error');
        } finally {
            setSaving(false);
        }
    };

    const handleDeactivate = async (item) => {
        const ok = await confirm(
            `¿Estás seguro de desactivar el concepto "${item.codigo ? `${item.codigo} - ` : ''}${item.descripcion}"?`,
            { variant: 'danger', title: 'Desactivar Concepto', confirmText: 'Desactivar' }
        );
        if (!ok) return;

        try {
            await api.delete(`/bancos/conceptos/${item.id}`);
            addToast('Concepto desactivado del catálogo', 'success');
            invalidateConceptosCatalogCache();
            onChanged?.();
            await fetchConceptos();
        } catch (err) {
            addToast(err?.response?.data?.message || 'Error al desactivar el concepto', 'error');
        }
    };

    const handleReactivate = async (item) => {
        try {
            await api.put(`/bancos/conceptos/${item.id}`, { activo: true });
            addToast('Concepto reactivado', 'success');
            invalidateConceptosCatalogCache();
            onChanged?.();
            await fetchConceptos();
        } catch (err) {
            addToast(err?.response?.data?.message || 'Error al reactivar el concepto', 'error');
        }
    };

    return (
        <Modal
            open={activeOpen}
            onClose={onClose}
            size="lg"
            title={
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontSize: '1.1rem' }}>
                    <BookOpen size={20} color="var(--primary)" />
                    Catálogo de Conceptos Bancarios
                </span>
            }
        >
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                {/* Barra de búsqueda, filtro por tipo y botón Nuevo */}
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                    <div style={{ position: 'relative', flex: '1 1 220px', minWidth: '180px' }}>
                        <Search
                            size={15}
                            style={{
                                position: 'absolute',
                                left: '0.7rem',
                                top: '50%',
                                transform: 'translateY(-50%)',
                                color: 'var(--text-muted)'
                            }}
                        />
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Buscar por código, descripción o palabras clave..."
                            style={{ width: '100%', height: '36px', paddingLeft: '2.2rem', fontSize: '0.825rem' }}
                        />
                    </div>

                    <select
                        value={tipoFilter}
                        onChange={(e) => setTipoFilter(e.target.value)}
                        style={{ width: '130px', height: '36px', fontSize: '0.825rem' }}
                        aria-label="Filtrar por tipo de movimiento"
                    >
                        <option value="">Todos los tipos</option>
                        <option value="AMBOS">AMBOS</option>
                        <option value="CARGO">CARGO (-)</option>
                        <option value="ABONO">ABONO (+)</option>
                    </select>

                    <select
                        value={estadoFilter}
                        onChange={(e) => setEstadoFilter(e.target.value)}
                        style={{ width: '120px', height: '36px', fontSize: '0.825rem' }}
                        aria-label="Filtrar por estado"
                    >
                        <option value="1">Activos</option>
                        <option value="all">Todos</option>
                        <option value="0">Inactivos</option>
                    </select>

                    <button
                        type="button"
                        className="btn-primary"
                        onClick={handleOpenNew}
                        style={{
                            height: '36px',
                            padding: '0 0.95rem',
                            fontSize: '0.825rem',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.4rem'
                        }}
                    >
                        <Plus size={15} />
                        Nuevo Concepto
                    </button>
                </div>

                {/* Formulario inline compacto para crear / editar */}
                {formOpen && (
                    <form
                        onSubmit={handleSave}
                        className="card glass"
                        style={{
                            padding: '0.85rem 1rem',
                            border: '1px solid rgba(59, 130, 246, 0.35)',
                            background: 'rgba(59, 130, 246, 0.05)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '0.7rem'
                        }}
                    >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                            <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--primary)' }}>
                                {editingItem ? `Editar Concepto #${editingItem.codigo || editingItem.id}` : 'Nuevo Concepto en Catálogo'}
                            </span>
                            <button
                                type="button"
                                className="icon-btn"
                                onClick={handleCancelForm}
                                title="Cerrar formulario"
                                style={{ padding: '0.2rem' }}
                            >
                                <X size={16} />
                            </button>
                        </div>

                        <div className="form-grid form-grid-3" style={{ gap: '0.65rem' }}>
                            <div>
                                <label style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-muted)', marginBottom: '0.22rem' }}>
                                    Código {loadingNextCode ? '(cargando...)' : ''}
                                </label>
                                <input
                                    type="text"
                                    maxLength={20}
                                    value={form.codigo}
                                    onChange={(e) => setForm((prev) => ({ ...prev, codigo: e.target.value.toUpperCase() }))}
                                    placeholder="0598"
                                    style={{ width: '100%', height: '36px', fontSize: '0.825rem', textTransform: 'uppercase', fontFamily: 'monospace' }}
                                />
                            </div>

                            <div className="span-2">
                                <label style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-muted)', marginBottom: '0.22rem' }}>
                                    Descripción *
                                </label>
                                <input
                                    type="text"
                                    maxLength={255}
                                    required
                                    value={form.descripcion}
                                    onChange={(e) => setForm((prev) => ({ ...prev, descripcion: e.target.value.toUpperCase() }))}
                                    placeholder="Ej. PAGO PROVEEDOR / LIQUIDACION POS..."
                                    style={{ width: '100%', height: '36px', fontSize: '0.825rem', textTransform: 'uppercase' }}
                                />
                            </div>

                            <div>
                                <label style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-muted)', marginBottom: '0.22rem' }}>
                                    Tipo
                                </label>
                                <select
                                    value={form.tipo_movimiento}
                                    onChange={(e) => setForm((prev) => ({ ...prev, tipo_movimiento: e.target.value }))}
                                    style={{ width: '100%', height: '36px', fontSize: '0.825rem' }}
                                >
                                    <option value="AMBOS">AMBOS</option>
                                    <option value="CARGO">CARGO (-)</option>
                                    <option value="ABONO">ABONO (+)</option>
                                </select>
                            </div>

                            <div>
                                <label style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-muted)', marginBottom: '0.22rem' }}>
                                    Cod. Cta
                                </label>
                                <input
                                    type="text"
                                    maxLength={50}
                                    value={form.cod_cta}
                                    onChange={(e) => setForm((prev) => ({ ...prev, cod_cta: e.target.value }))}
                                    placeholder="1102-01"
                                    style={{ width: '100%', height: '36px', fontSize: '0.825rem', fontFamily: 'monospace' }}
                                />
                            </div>

                            <div>
                                <label style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-muted)', marginBottom: '0.22rem' }}>
                                    Palabras clave
                                </label>
                                <input
                                    type="text"
                                    maxLength={500}
                                    value={form.palabras_clave}
                                    onChange={(e) => setForm((prev) => ({ ...prev, palabras_clave: e.target.value.toUpperCase() }))}
                                    placeholder="POS, PROMERICA, LIQ..."
                                    style={{ width: '100%', height: '36px', fontSize: '0.825rem', textTransform: 'uppercase' }}
                                />
                            </div>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', flexWrap: 'wrap' }}>
                            <button
                                type="button"
                                className="btn-secondary"
                                onClick={handleCancelForm}
                                disabled={saving}
                                style={{ height: '36px', padding: '0 0.95rem', fontSize: '0.8rem' }}
                            >
                                Cancelar
                            </button>
                            <button
                                type="submit"
                                className="btn-primary"
                                disabled={saving}
                                style={{
                                    height: '36px',
                                    padding: '0 1rem',
                                    fontSize: '0.8rem',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '0.4rem'
                                }}
                            >
                                {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                                {editingItem ? 'Actualizar' : 'Guardar'}
                            </button>
                        </div>
                    </form>
                )}

                {/* Tabla compacta responsive */}
                <div className="table-responsive" style={{ maxHeight: '420px', overflowY: 'auto', border: '1px solid var(--border)', borderRadius: '8px' }}>
                    <table style={{ width: '100%', minWidth: '720px', borderCollapse: 'collapse', marginTop: 0 }}>
                        <thead>
                            <tr style={{ background: 'rgba(15, 23, 42, 0.45)' }}>
                                <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', width: '82px' }}>Código</th>
                                <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em' }}>Descripción</th>
                                <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', width: '92px' }}>Tipo</th>
                                <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', width: '125px' }}>Cuenta Contable</th>
                                <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', width: '70px', textAlign: 'right' }}>Usos</th>
                                <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', width: '96px', textAlign: 'right' }}>Acciones</th>
                            </tr>
                        </thead>
                        <tbody>
                            {loading ? (
                                <tr>
                                    <td colSpan={6} style={{ padding: '1.25rem', textAlign: 'center', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                        Cargando catálogo de conceptos...
                                    </td>
                                </tr>
                            ) : items.length === 0 ? (
                                <tr>
                                    <td colSpan={6} style={{ padding: '1.25rem', textAlign: 'center', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                        No se encontraron conceptos con los filtros actuales.
                                    </td>
                                </tr>
                            ) : (
                                items.map((c) => {
                                    const tMeta = TIPO_BADGE_META[c.tipo_movimiento] || TIPO_BADGE_META.AMBOS;
                                    const isInactive = Number(c.activo) === 0;
                                    return (
                                        <tr key={c.id} style={{ opacity: isInactive ? 0.6 : 1 }}>
                                            <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', fontFamily: 'monospace', fontWeight: 700 }}>
                                                {c.codigo || '—'}
                                            </td>
                                            <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem' }}>
                                                <div style={{ fontWeight: 600, color: 'var(--text)' }}>{c.descripcion}</div>
                                                {c.palabras_clave && (
                                                    <div style={{ fontSize: '0.71rem', color: 'var(--text-muted)' }}>
                                                        Claves: {c.palabras_clave}
                                                    </div>
                                                )}
                                            </td>
                                            <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem' }}>
                                                <span
                                                    style={{
                                                        display: 'inline-block',
                                                        fontSize: '0.72rem',
                                                        padding: '0.15rem 0.45rem',
                                                        borderRadius: '9999px',
                                                        fontWeight: 600,
                                                        background: tMeta.bg,
                                                        color: tMeta.color,
                                                        border: `1px solid ${tMeta.border}`
                                                    }}
                                                >
                                                    {tMeta.label}
                                                </span>
                                                {isInactive && (
                                                    <span
                                                        style={{
                                                            display: 'inline-block',
                                                            marginLeft: '0.25rem',
                                                            fontSize: '0.72rem',
                                                            padding: '0.15rem 0.45rem',
                                                            borderRadius: '9999px',
                                                            background: 'rgba(148, 163, 184, 0.16)',
                                                            color: 'var(--text-muted)'
                                                        }}
                                                    >
                                                        Inactivo
                                                    </span>
                                                )}
                                            </td>
                                            <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', fontFamily: 'monospace', color: c.cod_cta ? 'var(--text)' : 'var(--text-muted)' }}>
                                                {c.cod_cta || '—'}
                                            </td>
                                            <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', fontWeight: 600 }}>
                                                {Number(c.usos_count || 0)}
                                            </td>
                                            <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right' }}>
                                                <div style={{ display: 'inline-flex', gap: '0.25rem', alignItems: 'center' }}>
                                                    <button
                                                        type="button"
                                                        className="icon-btn"
                                                        onClick={() => handleOpenEdit(c)}
                                                        title="Editar concepto"
                                                        style={{ padding: '0.3rem' }}
                                                    >
                                                        <Edit2 size={14} />
                                                    </button>
                                                    {isInactive ? (
                                                        <button
                                                            type="button"
                                                            className="icon-btn"
                                                            onClick={() => handleReactivate(c)}
                                                            title="Reactivar concepto"
                                                            style={{ padding: '0.3rem', color: '#4ade80' }}
                                                        >
                                                            <RotateCcw size={14} />
                                                        </button>
                                                    ) : (
                                                        <button
                                                            type="button"
                                                            className="icon-btn danger"
                                                            onClick={() => handleDeactivate(c)}
                                                            title="Desactivar concepto"
                                                            style={{ padding: '0.3rem' }}
                                                        >
                                                            <Trash2 size={14} />
                                                        </button>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </Modal>
    );
}

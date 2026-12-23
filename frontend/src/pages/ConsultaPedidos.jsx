import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
    Fuel,
    Search,
    RefreshCw,
    Eye,
    X,
    FileText,
    Layers,
    PackageCheck,
    Landmark,
    ArrowLeftRight,
    Check,
    Filter,
    RotateCcw,
    ArrowUp,
    ArrowDown,
    ArrowUpDown,
    Pencil
} from 'lucide-react';
import api from '../services/api';
import { useToast } from '../components/Toast';
import { useConfirm } from '../components/ConfirmDialog';
import Modal from '../components/Modal';
import { formatDateDMY } from '../utils/date';
import { getStoredUser, USER_UPDATED_EVENT } from '../utils/auth';
import {
    EMPTY_COLUMN_FILTERS,
    filterAndSortOrders,
    computeOrdersSummary,
    countActiveColumnFilters
} from '../utils/consultaPedidosFilters';
import ConsultaPedidoDetailModal, { OrderStatusBadge } from '../components/pedidos/ConsultaPedidoDetailModal';
import ConsultaPedidoReceiveModal from '../components/pedidos/ConsultaPedidoReceiveModal';
import ConsultaPedidoEditModal from '../components/pedidos/ConsultaPedidoEditModal';

const formatNumber = (val, dec = 0) => {
    const num = parseFloat(val) || 0;
    return num.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });
};

const TABLE_COLUMNS = [
    { key: 'numero', label: 'PEDIDO #', align: 'left', width: '108px' },
    { key: 'estacion_nombre', label: 'ESTACIÓN', align: 'left', width: '175px' },
    { key: 'fecha', label: 'FECHA', align: 'left', width: '106px' },
    { key: 'estado', label: 'ESTADO', align: 'left', width: '112px' },
    { key: 'p_diesel', label: 'DIÉSEL', align: 'right', width: '88px' },
    { key: 'p_regular', label: 'REGULAR', align: 'right', width: '88px' },
    { key: 'p_super', label: 'SÚPER', align: 'right', width: '88px' },
    { key: 'p_ion', label: 'ION', align: 'right', width: '78px' },
    { key: 'total_galones', label: 'TOTAL GLN', align: 'right', width: '96px' },
    { key: 'forma_pago', label: 'FORMA DE PAGO / REF.', align: 'left' }
];

const NUMERIC_FILTER_HINT = 'Buscar galones (ej. 4000, >0, >=3000, <5000, 1000-5000, 0)';

export default function ConsultaPedidos() {
    const { addToast } = useToast();
    const { confirm } = useConfirm();

    const [stations, setStations] = useState([]);
    const [carriers, setCarriers] = useState([]);
    const [fletes, setFletes] = useState([]);
    const [stationFilter, setStationFilter] = useState('TODAS');
    const [statusFilter, setStatusFilter] = useState('PENDIENTE');
    const [searchTerm, setSearchTerm] = useState('');
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');

    // Column filters & sorting (ADM-0023)
    const [showColumnFilters, setShowColumnFilters] = useState(true);
    const [columnFilters, setColumnFilters] = useState(EMPTY_COLUMN_FILTERS);
    const [sortConfig, setSortConfig] = useState({ key: 'fecha', direction: 'desc' });

    const [orders, setOrders] = useState([]);
    const [summary, setSummary] = useState({
        totalOrders: 0,
        totalDiesel: 0,
        totalRegular: 0,
        totalSuper: 0,
        totalIon: 0,
        totalGallons: 0
    });
    const [loading, setLoading] = useState(true);
    const [markingSeen, setMarkingSeen] = useState(false);

    // Modals state
    const [selectedOrder, setSelectedOrder] = useState(null);
    const [editingOrder, setEditingOrder] = useState(null);
    const [confirmSeenOrder, setConfirmSeenOrder] = useState(null);
    const [selectMethodOrder, setSelectMethodOrder] = useState(null);
    const [receivingOrder, setReceivingOrder] = useState(null);
    const [receiveMethod, setReceiveMethod] = useState('CHEQUE');

    const [userVersion, setUserVersion] = useState(0);
    const [serverCapabilities, setServerCapabilities] = useState(null);

    useEffect(() => {
        const bump = () => setUserVersion((v) => v + 1);
        window.addEventListener('storage', bump);
        window.addEventListener(USER_UPDATED_EVENT, bump);
        return () => {
            window.removeEventListener('storage', bump);
            window.removeEventListener(USER_UPDATED_EVENT, bump);
        };
    }, []);

    const { localCanEdit, localIsAdmin } = useMemo(() => {
        const user = getStoredUser();
        if (!user) return { localCanEdit: false, localIsAdmin: false };
        const roleLabel = String(user.role || user.role_name || '').trim().toLowerCase();
        const admin =
            Number(user.role_id) === 1 ||
            ['administrator', 'administrador', 'admin', 'super admin', 'super administrador', 'superadmin'].includes(roleLabel);
        if (admin) {
            return { localCanEdit: true, localIsAdmin: true };
        }
        const perms = Array.isArray(user.permissions) ? user.permissions : [];
        return {
            localCanEdit: perms.includes('edit_consulta_pedidos') || perms.includes('manage_pedidos'),
            localIsAdmin: false
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [userVersion]);

    const canEditOrders = serverCapabilities ? Boolean(serverCapabilities.can_edit) : localCanEdit;
    const isAdminUser = serverCapabilities ? Boolean(serverCapabilities.is_admin) : localIsAdmin;

    // Load station list
    useEffect(() => {
        let cancelled = false;
        api.get('/operaciones/consulta-pedidos/stations')
            .then((res) => {
                if (!cancelled) setStations(res.data?.data || []);
            })
            .catch(() => {
                if (!cancelled) setStations([]);
            });
        return () => { cancelled = true; };
    }, []);

    // Load carriers & fletes catalog when user can edit orders (ADM-0034)
    useEffect(() => {
        if (!canEditOrders) return undefined;
        let cancelled = false;
        api.get('/operaciones/consulta-pedidos/carriers')
            .then((res) => {
                if (!cancelled) {
                    setCarriers(res.data?.carriers || res.data?.data || []);
                    setFletes(res.data?.fletes || []);
                }
            })
            .catch(() => {
                if (!cancelled) {
                    setCarriers([]);
                    setFletes([]);
                }
            });
        return () => { cancelled = true; };
    }, [canEditOrders]);

    // Fetch orders
    const fetchOrders = useCallback(async (isManual = false) => {
        try {
            setLoading(true);
            const params = {
                status: statusFilter,
                station_id: stationFilter !== 'TODAS' ? stationFilter : undefined,
                search: searchTerm.trim() || undefined,
                start_date: startDate || undefined,
                end_date: endDate || undefined
            };
            const res = await api.get('/operaciones/consulta-pedidos/orders', { params });
            setOrders(res.data?.data || []);
            if (res.data?.capabilities) {
                setServerCapabilities(res.data.capabilities);
            }
            setSummary(res.data?.summary || {
                totalOrders: 0,
                totalDiesel: 0,
                totalRegular: 0,
                totalSuper: 0,
                totalIon: 0,
                totalGallons: 0
            });
            if (isManual) {
                addToast('Pedidos actualizados desde RRS', 'success');
            }
        } catch (error) {
            addToast(error.response?.data?.message || error.response?.data?.error || 'Error al consultar pedidos en RRS', 'error');
        } finally {
            setLoading(false);
        }
    }, [statusFilter, stationFilter, searchTerm, startDate, endDate, addToast]);

    useEffect(() => {
        const timer = setTimeout(() => {
            fetchOrders(false);
        }, searchTerm ? 250 : 0);
        return () => clearTimeout(timer);
    }, [fetchOrders, searchTerm]);

    const handleConfirmSeen = async () => {
        if (!confirmSeenOrder || markingSeen) return;
        try {
            setMarkingSeen(true);
            const res = await api.patch(`/operaciones/consulta-pedidos/orders/${confirmSeenOrder.id}/seen`);
            addToast(res.data?.message || 'Pedido marcado como visto exitosamente', 'success');
            if (selectedOrder && selectedOrder.id === confirmSeenOrder.id) {
                setSelectedOrder((prev) => (prev ? { ...prev, estado: 'VISTO', edit_policy: null } : null));
            }
            setConfirmSeenOrder(null);
            fetchOrders(false);
        } catch (err) {
            addToast(err.response?.data?.error || 'Error al marcar pedido como visto', 'error');
        } finally {
            setMarkingSeen(false);
        }
    };

    const handleRevertSeen = async (order) => {
        if (!order || markingSeen) return;
        const ok = await confirm(
            `¿Devolver el pedido #${order.numero || order.id} (${order.estacion_nombre || order.id_estacion}) de VISTO a PENDIENTE?`
        );
        if (!ok) return;
        try {
            setMarkingSeen(true);
            const res = await api.patch(`/operaciones/consulta-pedidos/orders/${order.id}/unseen`);
            addToast(res.data?.message || 'Pedido devuelto a estado PENDIENTE', 'success');
            if (selectedOrder && selectedOrder.id === order.id) {
                setSelectedOrder((prev) => (prev ? { ...prev, estado: 'PENDIENTE', edit_policy: null } : null));
            }
            fetchOrders(false);
        } catch (err) {
            addToast(err.response?.data?.error || 'Error al devolver pedido a pendiente', 'error');
        } finally {
            setMarkingSeen(false);
        }
    };

    const handleInitiateReceive = (order) => {
        setSelectMethodOrder(order);
    };

    const handleSelectReceiveMethod = (method, order = selectMethodOrder) => {
        if (!order) return;
        setReceiveMethod(method);
        setReceivingOrder(order);
        setSelectMethodOrder(null);
    };

    const handleStatusTabChange = (nextStatus) => {
        setStatusFilter(nextStatus);
        // Evitar que un filtro de columna de estado incompatible deje vacía la nueva pestaña
        setColumnFilters((prev) => {
            if (!prev.estado) return prev;
            if (nextStatus === 'RECIBIDO' && prev.estado !== 'RECIBIDO') {
                return { ...prev, estado: '' };
            }
            if (nextStatus === 'PENDIENTE' && prev.estado === 'RECIBIDO') {
                return { ...prev, estado: '' };
            }
            return prev;
        });
    };

    const updateColumnFilter = useCallback((key, value) => {
        setColumnFilters((prev) => ({ ...prev, [key]: value }));
    }, []);

    const clearColumnFilters = useCallback(() => {
        setColumnFilters(EMPTY_COLUMN_FILTERS);
    }, []);

    const handleSort = useCallback((key) => {
        setSortConfig((prev) => {
            if (prev.key !== key) return { key, direction: 'asc' };
            return { key, direction: prev.direction === 'asc' ? 'desc' : 'asc' };
        });
    }, []);

    const renderSortIcon = (key) => {
        if (sortConfig.key !== key) {
            return <ArrowUpDown size={12} style={{ opacity: 0.45, flexShrink: 0 }} />;
        }
        return sortConfig.direction === 'asc'
            ? <ArrowUp size={12} style={{ color: 'var(--primary)', flexShrink: 0 }} />
            : <ArrowDown size={12} style={{ color: 'var(--primary)', flexShrink: 0 }} />;
    };

    const activeColumnFilterCount = useMemo(
        () => countActiveColumnFilters(columnFilters),
        [columnFilters]
    );

    const displayOrders = useMemo(
        () => filterAndSortOrders(orders, { columnFilters, sortConfig }),
        [orders, columnFilters, sortConfig]
    );

    const displaySummary = useMemo(
        () => (activeColumnFilterCount > 0 ? computeOrdersSummary(displayOrders) : summary),
        [activeColumnFilterCount, displayOrders, summary]
    );

    const uniqueStationsInTable = useMemo(() => {
        const names = new Set();
        orders.forEach((o) => {
            const label = String(o.estacion_nombre || o.id_estacion || '').trim();
            if (label) names.add(label);
        });
        const sorted = Array.from(names).sort((a, b) => a.localeCompare(b, 'es'));
        const brands = [];
        if (sorted.some((s) => s.toLowerCase().includes('puma'))) brands.push('Puma');
        if (sorted.some((s) => s.toLowerCase().includes('shell'))) brands.push('Shell');
        return [...brands, ...sorted];
    }, [orders]);

    const availableStatuses = useMemo(() => {
        const base = statusFilter === 'PENDIENTE'
            ? ['PENDIENTE', 'VISTO']
            : statusFilter === 'RECIBIDO'
                ? ['RECIBIDO']
                : ['PENDIENTE', 'VISTO', 'RECIBIDO'];
        const set = new Set(base);
        orders.forEach((o) => {
            const est = String(o.estado || '').trim().toUpperCase();
            if (est) set.add(est);
        });
        return Array.from(set);
    }, [orders, statusFilter]);

    const activeStationLabel = stationFilter === 'TODAS'
        ? 'Todas las estaciones'
        : (stations.find((s) => String(s.id_empresa) === String(stationFilter))?.titulo || `Estación ${stationFilter}`);

    const hasActiveFilters = Boolean(searchTerm || startDate || endDate || stationFilter !== 'TODAS' || activeColumnFilterCount > 0);

    const getColumnFilterStyle = (value, align = 'left') => {
        const active = String(value || '').trim() !== '';
        return {
            height: '28px',
            padding: '0 0.4rem',
            fontSize: '0.73rem',
            borderRadius: '6px',
            width: '100%',
            minWidth: 0,
            textAlign: align,
            borderColor: active ? 'var(--primary)' : undefined,
            boxShadow: active ? '0 0 0 1px rgba(37, 99, 235, 0.25)' : undefined
        };
    };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {/* Header */}
            <div className="page-header" style={{ marginBottom: '0.25rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                    <div style={{ padding: '0.45rem', borderRadius: '8px', background: 'rgba(37, 99, 235, 0.12)', color: 'var(--primary)', display: 'flex' }}>
                        <Fuel size={22} />
                    </div>
                    <div>
                        <h1 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 'bold' }}>Consulta de Pedidos</h1>
                        <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                            Monitoreo, confirmación y recepción de pedidos de combustible desde RRS
                        </p>
                    </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <div style={{ fontSize: '0.78rem', padding: '0.35rem 0.7rem', background: 'var(--bg-secondary)', border: '1px solid var(--border)', borderRadius: '8px', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                        <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#22c55e' }} />
                        <span>RRS: <strong>{activeStationLabel}</strong></span>
                    </div>

                    <button
                        type="button"
                        onClick={() => setShowColumnFilters((v) => !v)}
                        className="btn-secondary"
                        style={{
                            height: '36px',
                            padding: '0 0.85rem',
                            fontSize: '0.8rem',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.4rem',
                            borderColor: activeColumnFilterCount > 0 ? 'var(--primary)' : undefined
                        }}
                        title="Mostrar u ocultar búsqueda y filtros por columna"
                    >
                        <Filter size={14} />
                        <span>{showColumnFilters ? 'Ocultar Filtros' : 'Filtrar Columnas'}</span>
                        {activeColumnFilterCount > 0 && (
                            <span
                                style={{
                                    fontSize: '0.7rem',
                                    fontWeight: 'bold',
                                    padding: '0.05rem 0.42rem',
                                    borderRadius: '999px',
                                    background: 'var(--primary)',
                                    color: '#fff'
                                }}
                            >
                                {activeColumnFilterCount}
                            </span>
                        )}
                    </button>

                    <button
                        type="button"
                        onClick={() => fetchOrders(true)}
                        disabled={loading}
                        className="btn-primary"
                        style={{ height: '36px', padding: '0 1rem', fontSize: '0.825rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                        title="Refrescar lista"
                    >
                        <RefreshCw size={15} className={loading ? 'spin' : ''} />
                        <span>Actualizar</span>
                    </button>
                </div>
            </div>

            {/* KPI Cards */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
                <div className="card glass" style={{ flex: '1 1 160px', padding: '0.85rem 1rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.72rem', fontWeight: 'bold', textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                        <span>Pedidos {statusFilter === 'TODOS' ? '' : statusFilter.toLowerCase()}</span>
                        <Layers size={15} color="var(--primary)" />
                    </div>
                    <div style={{ fontSize: '1.35rem', fontWeight: 'bold', marginTop: '0.25rem' }}>{displaySummary.totalOrders}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        {activeColumnFilterCount > 0 ? `De ${orders.length} cargados (filtrado)` : 'En el listado actual'}
                    </div>
                </div>

                <div className="card glass" style={{ flex: '1 1 160px', padding: '0.85rem 1rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.72rem', fontWeight: 'bold', textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                        <span>Diésel</span>
                        <span style={{ width: '10px', height: '10px', borderRadius: '50%', background: '#d97706' }} />
                    </div>
                    <div style={{ fontSize: '1.25rem', fontWeight: 'bold', marginTop: '0.25rem', color: '#d97706' }}>
                        {formatNumber(displaySummary.totalDiesel)} <span style={{ fontSize: '0.75rem', fontWeight: 'normal', color: 'var(--text-muted)' }}>gln</span>
                    </div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Galones pedidos</div>
                </div>

                <div className="card glass" style={{ flex: '1 1 160px', padding: '0.85rem 1rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.72rem', fontWeight: 'bold', textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                        <span>Regular</span>
                        <span style={{ width: '10px', height: '10px', borderRadius: '50%', background: '#059669' }} />
                    </div>
                    <div style={{ fontSize: '1.25rem', fontWeight: 'bold', marginTop: '0.25rem', color: '#059669' }}>
                        {formatNumber(displaySummary.totalRegular)} <span style={{ fontSize: '0.75rem', fontWeight: 'normal', color: 'var(--text-muted)' }}>gln</span>
                    </div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Galones pedidos</div>
                </div>

                <div className="card glass" style={{ flex: '1 1 160px', padding: '0.85rem 1rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.72rem', fontWeight: 'bold', textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                        <span>Súper</span>
                        <span style={{ width: '10px', height: '10px', borderRadius: '50%', background: '#dc2626' }} />
                    </div>
                    <div style={{ fontSize: '1.25rem', fontWeight: 'bold', marginTop: '0.25rem', color: '#dc2626' }}>
                        {formatNumber(displaySummary.totalSuper)} <span style={{ fontSize: '0.75rem', fontWeight: 'normal', color: 'var(--text-muted)' }}>gln</span>
                    </div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Galones pedidos</div>
                </div>

                <div className="card glass" style={{ flex: '1 1 170px', padding: '0.85rem 1rem', borderColor: 'rgba(37, 99, 235, 0.35)', background: 'rgba(37, 99, 235, 0.06)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.72rem', fontWeight: 'bold', textTransform: 'uppercase', color: 'var(--primary)' }}>
                        <span>Total Galones</span>
                        <Fuel size={15} color="var(--primary)" />
                    </div>
                    <div style={{ fontSize: '1.25rem', fontWeight: 'bold', marginTop: '0.25rem', color: 'var(--primary)' }}>
                        {formatNumber(displaySummary.totalGallons)} <span style={{ fontSize: '0.75rem', fontWeight: 'normal' }}>gln</span>
                    </div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        {displaySummary.totalIon > 0 ? `Incluye ${formatNumber(displaySummary.totalIon)} gln Ion` : 'Suma de productos'}
                    </div>
                </div>
            </div>

            {/* Filter Toolbar */}
            <div className="card glass" style={{ padding: '0.85rem 1.15rem' }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', alignItems: 'center', justifyContent: 'space-between' }}>
                    {/* Status Tabs */}
                    <div style={{ display: 'inline-flex', padding: '3px', background: 'var(--bg-secondary)', border: '1px solid var(--border)', borderRadius: '8px', flexWrap: 'wrap', gap: '2px' }}>
                        {[
                            { value: 'PENDIENTE', label: 'Pendientes / Vistos' },
                            { value: 'RECIBIDO', label: 'Recibidos' },
                            { value: 'TODOS', label: 'Todos' }
                        ].map((tab) => {
                            const active = statusFilter === tab.value;
                            return (
                                <button
                                    key={tab.value}
                                    type="button"
                                    onClick={() => handleStatusTabChange(tab.value)}
                                    style={{
                                        height: '32px',
                                        padding: '0 0.75rem',
                                        fontSize: '0.78rem',
                                        fontWeight: 'bold',
                                        borderRadius: '6px',
                                        border: 'none',
                                        cursor: 'pointer',
                                        background: active ? 'var(--primary)' : 'transparent',
                                        color: active ? '#fff' : 'var(--text-muted)'
                                    }}
                                >
                                    {tab.label}
                                </button>
                            );
                        })}
                    </div>

                    {/* Station + Search + Dates */}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center', flex: '1 1 auto', justifyContent: 'flex-end' }}>
                        <select
                            value={stationFilter}
                            onChange={(e) => setStationFilter(e.target.value)}
                            style={{ height: '36px', fontSize: '0.825rem', minWidth: '185px', maxWidth: '240px', padding: '0 2rem 0 0.6rem' }}
                            title="Filtrar por estación en servidor RRS"
                        >
                            <option value="TODAS">Todas las estaciones</option>
                            {stations.map((st) => (
                                <option key={st.id_empresa} value={st.id_empresa}>
                                    {st.titulo} ({st.id_empresa})
                                </option>
                            ))}
                        </select>

                        <div style={{ position: 'relative', flex: '1 1 200px', maxWidth: '280px' }}>
                            <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', pointerEvents: 'none' }} />
                            <input
                                type="text"
                                placeholder="Buscar pedido, doc., referencia..."
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                style={{ height: '36px', fontSize: '0.825rem', width: '100%', padding: searchTerm ? '0 1.85rem 0 30px' : '0 0.6rem 0 30px' }}
                            />
                            {searchTerm && (
                                <button
                                    type="button"
                                    onClick={() => setSearchTerm('')}
                                    title="Limpiar búsqueda global"
                                    style={{ position: 'absolute', right: '8px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', display: 'flex', padding: 0 }}
                                >
                                    <X size={14} />
                                </button>
                            )}
                        </div>

                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                            <input
                                type="date"
                                value={startDate}
                                onChange={(e) => setStartDate(e.target.value)}
                                style={{ height: '36px', fontSize: '0.825rem', width: '135px', padding: '0 0.45rem' }}
                                title="Fecha desde"
                            />
                            <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>-</span>
                            <input
                                type="date"
                                value={endDate}
                                onChange={(e) => setEndDate(e.target.value)}
                                style={{ height: '36px', fontSize: '0.825rem', width: '135px', padding: '0 0.45rem' }}
                                title="Fecha hasta"
                            />
                            {hasActiveFilters && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setStationFilter('TODAS');
                                        setSearchTerm('');
                                        setStartDate('');
                                        setEndDate('');
                                        clearColumnFilters();
                                    }}
                                    className="btn-secondary"
                                    style={{ height: '36px', padding: '0 0.65rem', display: 'inline-flex', alignItems: 'center', gap: '0.25rem', fontSize: '0.78rem' }}
                                    title="Limpiar todos los filtros (barra superior y columnas)"
                                >
                                    <RotateCcw size={13} />
                                    <span>
                                        {activeColumnFilterCount > 0
                                            ? `Limpiar (${displayOrders.length}/${orders.length})`
                                            : 'Limpiar'}
                                    </span>
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {/* Orders Table */}
            <div className="card glass table-responsive" style={{ padding: 0 }}>
                <datalist id="consulta-pedidos-estaciones-list">
                    {uniqueStationsInTable.map((stName) => (
                        <option key={stName} value={stName} />
                    ))}
                </datalist>

                <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '1060px' }}>
                    <thead>
                        <tr style={{ background: 'var(--bg-secondary)', borderBottom: '2px solid var(--border)' }}>
                            {TABLE_COLUMNS.map((col) => {
                                const isSorted = sortConfig.key === col.key;
                                return (
                                    <th
                                        key={col.key}
                                        onClick={() => handleSort(col.key)}
                                        title={`Clic para ordenar por ${col.label} (${isSorted && sortConfig.direction === 'asc' ? 'Descendente' : 'Ascendente'})`}
                                        style={{
                                            padding: '0.45rem 0.5rem',
                                            textAlign: col.align,
                                            fontSize: '0.74rem',
                                            textTransform: 'uppercase',
                                            letterSpacing: '0.03em',
                                            width: col.width,
                                            cursor: 'pointer',
                                            userSelect: 'none',
                                            whiteSpace: 'nowrap',
                                            backgroundColor: isSorted ? 'rgba(37, 99, 235, 0.12)' : 'transparent',
                                            color: isSorted ? 'var(--primary)' : undefined,
                                            transition: 'background-color 0.15s ease'
                                        }}
                                    >
                                        <div
                                            style={{
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                                justifyContent: col.align === 'right' ? 'flex-end' : 'flex-start',
                                                gap: '0.28rem',
                                                width: col.align === 'right' ? '100%' : 'auto'
                                            }}
                                        >
                                            <span>{col.label}</span>
                                            {renderSortIcon(col.key)}
                                        </div>
                                    </th>
                                );
                            })}
                            <th style={{ padding: '0.45rem 0.5rem', textAlign: 'center', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', width: '118px', whiteSpace: 'nowrap' }}>
                                ACCIONES
                            </th>
                        </tr>

                        {showColumnFilters && (
                            <tr style={{ background: 'var(--bg-card)', borderBottom: '1px solid var(--border)' }}>
                                <th style={{ padding: '0.3rem 0.35rem' }}>
                                    <input
                                        type="text"
                                        style={getColumnFilterStyle(columnFilters.numero)}
                                        placeholder="# pedido..."
                                        value={columnFilters.numero}
                                        onChange={(e) => updateColumnFilter('numero', e.target.value)}
                                        title="Buscar por número de pedido, ID o documento"
                                    />
                                </th>
                                <th style={{ padding: '0.3rem 0.35rem' }}>
                                    <input
                                        type="text"
                                        list="consulta-pedidos-estaciones-list"
                                        style={getColumnFilterStyle(columnFilters.estacion)}
                                        placeholder="Estación / marca..."
                                        value={columnFilters.estacion}
                                        onChange={(e) => updateColumnFilter('estacion', e.target.value)}
                                        title="Filtrar por estación o marca (ej. Puma, Shell, Poliedro, 014)"
                                    />
                                </th>
                                <th style={{ padding: '0.3rem 0.35rem' }}>
                                    <input
                                        type="text"
                                        style={getColumnFilterStyle(columnFilters.fecha)}
                                        placeholder="dd/mm/aaaa"
                                        value={columnFilters.fecha}
                                        onChange={(e) => updateColumnFilter('fecha', e.target.value)}
                                        title="Buscar por fecha (ej. 03/12/2026, 03/12 o 2026-12)"
                                    />
                                </th>
                                <th style={{ padding: '0.3rem 0.35rem' }}>
                                    <select
                                        style={{ ...getColumnFilterStyle(columnFilters.estado), padding: '0 1.45rem 0 0.35rem' }}
                                        value={columnFilters.estado}
                                        onChange={(e) => updateColumnFilter('estado', e.target.value)}
                                        title="Filtrar por estado"
                                    >
                                        <option value="">Todos</option>
                                        {availableStatuses.map((estOpt) => (
                                            <option key={estOpt} value={estOpt}>{estOpt}</option>
                                        ))}
                                    </select>
                                </th>
                                <th style={{ padding: '0.3rem 0.35rem' }}>
                                    <input
                                        type="text"
                                        style={getColumnFilterStyle(columnFilters.p_diesel, 'right')}
                                        placeholder=">0, gln..."
                                        value={columnFilters.p_diesel}
                                        onChange={(e) => updateColumnFilter('p_diesel', e.target.value)}
                                        title={NUMERIC_FILTER_HINT}
                                    />
                                </th>
                                <th style={{ padding: '0.3rem 0.35rem' }}>
                                    <input
                                        type="text"
                                        style={getColumnFilterStyle(columnFilters.p_regular, 'right')}
                                        placeholder=">0, gln..."
                                        value={columnFilters.p_regular}
                                        onChange={(e) => updateColumnFilter('p_regular', e.target.value)}
                                        title={NUMERIC_FILTER_HINT}
                                    />
                                </th>
                                <th style={{ padding: '0.3rem 0.35rem' }}>
                                    <input
                                        type="text"
                                        style={getColumnFilterStyle(columnFilters.p_super, 'right')}
                                        placeholder=">0, gln..."
                                        value={columnFilters.p_super}
                                        onChange={(e) => updateColumnFilter('p_super', e.target.value)}
                                        title={NUMERIC_FILTER_HINT}
                                    />
                                </th>
                                <th style={{ padding: '0.3rem 0.35rem' }}>
                                    <input
                                        type="text"
                                        style={getColumnFilterStyle(columnFilters.p_ion, 'right')}
                                        placeholder=">0..."
                                        value={columnFilters.p_ion}
                                        onChange={(e) => updateColumnFilter('p_ion', e.target.value)}
                                        title={NUMERIC_FILTER_HINT}
                                    />
                                </th>
                                <th style={{ padding: '0.3rem 0.35rem' }}>
                                    <input
                                        type="text"
                                        style={getColumnFilterStyle(columnFilters.total_galones, 'right')}
                                        placeholder="Total..."
                                        value={columnFilters.total_galones}
                                        onChange={(e) => updateColumnFilter('total_galones', e.target.value)}
                                        title={NUMERIC_FILTER_HINT}
                                    />
                                </th>
                                <th style={{ padding: '0.3rem 0.35rem' }}>
                                    <input
                                        type="text"
                                        style={getColumnFilterStyle(columnFilters.forma_pago)}
                                        placeholder="Pago, monto, ref..."
                                        value={columnFilters.forma_pago}
                                        onChange={(e) => updateColumnFilter('forma_pago', e.target.value)}
                                        title="Buscar en forma de pago, monto (con o sin comas), documento, observación o NC"
                                    />
                                </th>
                                <th style={{ padding: '0.3rem 0.35rem', textAlign: 'center', fontSize: '0.71rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                                    <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.3rem' }}>
                                        <span>
                                            {activeColumnFilterCount > 0
                                                ? `${displayOrders.length}/${orders.length}`
                                                : `${displayOrders.length} reg.`}
                                        </span>
                                        {activeColumnFilterCount > 0 && (
                                            <button
                                                type="button"
                                                onClick={clearColumnFilters}
                                                className="icon-btn"
                                                style={{ width: '24px', height: '24px', padding: 0, color: '#f59e0b' }}
                                                title="Limpiar filtros de columna"
                                            >
                                                <RotateCcw size={12} />
                                            </button>
                                        )}
                                    </div>
                                </th>
                            </tr>
                        )}
                    </thead>
                    <tbody>
                        {loading ? (
                            <tr>
                                <td colSpan={11} style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                                    Cargando pedidos desde RRS...
                                </td>
                            </tr>
                        ) : displayOrders.length === 0 ? (
                            <tr>
                                <td colSpan={11} style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                                    {orders.length > 0 && activeColumnFilterCount > 0 ? (
                                        <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: '0.5rem' }}>
                                            <span>Ningún pedido coincide con los filtros de columna aplicados ({orders.length} cargados).</span>
                                            <button
                                                type="button"
                                                onClick={clearColumnFilters}
                                                className="btn-secondary"
                                                style={{ height: '30px', padding: '0 0.75rem', fontSize: '0.76rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                                            >
                                                <RotateCcw size={13} />
                                                <span>Limpiar filtros de columna</span>
                                            </button>
                                        </div>
                                    ) : statusFilter === 'PENDIENTE' ? (
                                        'No hay pedidos pendientes o vistos en este momento.'
                                    ) : (
                                        'No se encontraron resultados con los filtros aplicados.'
                                    )}
                                </td>
                            </tr>
                        ) : (
                            displayOrders.map((order) => {
                                const pDiesel = parseFloat(order.p_diesel) || 0;
                                const pRegular = parseFloat(order.p_regular) || 0;
                                const pSuper = parseFloat(order.p_super) || 0;
                                const pIon = parseFloat(order.p_ion) || 0;
                                const totalGln = parseFloat(order.total_galones) || 0;
                                const est = String(order.estado || '').toUpperCase();

                                return (
                                    <tr
                                        key={order.id}
                                        onDoubleClick={() => canEditOrders && setEditingOrder(order)}
                                        title={canEditOrders ? 'Doble clic para editar este pedido' : undefined}
                                        style={{ borderBottom: '1px solid var(--border)', cursor: canEditOrders ? 'pointer' : 'default' }}
                                    >
                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', fontWeight: 'bold', color: 'var(--primary)', whiteSpace: 'nowrap' }}>
                                            {order.numero || `#${order.id}`}
                                        </td>
                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', fontWeight: '600', whiteSpace: 'nowrap' }}>
                                            {order.estacion_nombre || order.id_estacion}
                                        </td>
                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                                            {formatDateDMY(order.fecha)}
                                        </td>
                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem' }}>
                                            <OrderStatusBadge estado={order.estado} />
                                        </td>
                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', fontWeight: pDiesel > 0 ? 'bold' : 'normal', color: pDiesel > 0 ? '#d97706' : 'var(--text-muted)' }}>
                                            {pDiesel > 0 ? formatNumber(pDiesel, 2) : '—'}
                                        </td>
                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', fontWeight: pRegular > 0 ? 'bold' : 'normal', color: pRegular > 0 ? '#059669' : 'var(--text-muted)' }}>
                                            {pRegular > 0 ? formatNumber(pRegular, 2) : '—'}
                                        </td>
                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', fontWeight: pSuper > 0 ? 'bold' : 'normal', color: pSuper > 0 ? '#dc2626' : 'var(--text-muted)' }}>
                                            {pSuper > 0 ? formatNumber(pSuper, 2) : '—'}
                                        </td>
                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', fontWeight: pIon > 0 ? 'bold' : 'normal', color: pIon > 0 ? '#7c3aed' : 'var(--text-muted)' }}>
                                            {pIon > 0 ? formatNumber(pIon, 2) : '—'}
                                        </td>
                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', fontWeight: 'bold', color: 'var(--primary)' }}>
                                            {formatNumber(totalGln, 2)}
                                        </td>
                                        <td
                                            style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', maxWidth: '220px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--text-muted)' }}
                                            title={order.forma_pago || ''}
                                        >
                                            {order.forma_pago || '—'}
                                        </td>
                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'center', whiteSpace: 'nowrap' }}>
                                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', justifyContent: 'center' }}>
                                                {est === 'PENDIENTE' && (
                                                    <button
                                                        type="button"
                                                        onClick={() => setConfirmSeenOrder(order)}
                                                        className="btn-secondary"
                                                        style={{ padding: '0.2rem 0.5rem', fontSize: '0.72rem', display: 'inline-flex', alignItems: 'center', gap: '0.25rem', color: '#0284c7', borderColor: 'rgba(14, 165, 233, 0.4)' }}
                                                        title="Marcar pedido como visto"
                                                    >
                                                        <Eye size={13} />
                                                        <span>Visto</span>
                                                    </button>
                                                )}

                                                {est === 'VISTO' && (
                                                    <button
                                                        type="button"
                                                        onClick={() => handleInitiateReceive(order)}
                                                        className="btn-primary"
                                                        style={{ padding: '0.2rem 0.55rem', fontSize: '0.72rem', display: 'inline-flex', alignItems: 'center', gap: '0.25rem', background: '#059669' }}
                                                        title="Recibir pedido y registrar descarga"
                                                    >
                                                        <PackageCheck size={13} />
                                                        <span>Recibir</span>
                                                    </button>
                                                )}

                                                {est === 'VISTO' && canEditOrders && !order.edit_policy?.hasFinancialLinks && (
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            handleRevertSeen(order);
                                                        }}
                                                        disabled={markingSeen}
                                                        className="icon-btn"
                                                        title="Devolver pedido de VISTO a PENDIENTE"
                                                        style={{ padding: '4px', color: '#f59e0b' }}
                                                    >
                                                        <RotateCcw size={13} />
                                                    </button>
                                                )}

                                                {canEditOrders && (() => {
                                                    const isMetaOnly = est === 'RECIBIDO' || Boolean(order.edit_policy?.restrictedToPaymentMeta);
                                                    const editTitle = order.edit_policy?.summary || (
                                                        est === 'RECIBIDO'
                                                            ? 'Pedido RECIBIDO: solo permite complementar forma de pago y observación'
                                                            : est === 'VISTO'
                                                                ? 'Pedido VISTO: permite editar fecha, N° de orden, galones, costos/flete y forma de pago'
                                                                : 'Editar pedido ingresado (recortes, transporte, costos o forma de pago)'
                                                    );
                                                    return (
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                setEditingOrder(order);
                                                            }}
                                                            className="btn-secondary"
                                                            style={{
                                                                padding: '0.2rem 0.5rem',
                                                                fontSize: '0.72rem',
                                                                display: 'inline-flex',
                                                                alignItems: 'center',
                                                                gap: '0.25rem',
                                                                color: isMetaOnly ? '#b45309' : 'var(--primary)',
                                                                borderColor: isMetaOnly ? 'rgba(245, 158, 11, 0.45)' : 'rgba(59, 130, 246, 0.4)'
                                                            }}
                                                            title={editTitle}
                                                        >
                                                            <Pencil size={12} />
                                                            <span>{isMetaOnly ? 'Pago/Obs.' : 'Editar'}</span>
                                                        </button>
                                                    );
                                                })()}

                                                <button
                                                    type="button"
                                                    onClick={() => setSelectedOrder(order)}
                                                    className="icon-btn"
                                                    title="Ver detalle del pedido"
                                                >
                                                    <FileText size={15} />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })
                        )}
                    </tbody>
                    {!loading && displayOrders.length > 0 && (
                        <tfoot>
                            <tr style={{ background: 'var(--bg-secondary)', borderTop: '2px solid var(--border)', fontWeight: 'bold' }}>
                                <td colSpan={4} style={{ padding: '0.45rem 0.5rem', fontSize: '0.76rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                                    Totales {activeColumnFilterCount > 0 ? `filtrados (${displayOrders.length} de ${orders.length})` : `(${displayOrders.length} pedidos)`}
                                </td>
                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', color: '#d97706' }}>
                                    {displaySummary.totalDiesel > 0 ? formatNumber(displaySummary.totalDiesel, 2) : '—'}
                                </td>
                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', color: '#059669' }}>
                                    {displaySummary.totalRegular > 0 ? formatNumber(displaySummary.totalRegular, 2) : '—'}
                                </td>
                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', color: '#dc2626' }}>
                                    {displaySummary.totalSuper > 0 ? formatNumber(displaySummary.totalSuper, 2) : '—'}
                                </td>
                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', color: '#7c3aed' }}>
                                    {displaySummary.totalIon > 0 ? formatNumber(displaySummary.totalIon, 2) : '—'}
                                </td>
                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.82rem', textAlign: 'right', color: 'var(--primary)' }}>
                                    {formatNumber(displaySummary.totalGallons, 2)}
                                </td>
                                <td colSpan={2} style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', color: 'var(--text-muted)', textAlign: 'right' }}>
                                    gln totales
                                </td>
                            </tr>
                        </tfoot>
                    )}
                </table>
            </div>

            {/* Modal: Confirmar Marcar como Visto */}
            <Modal
                open={!!confirmSeenOrder}
                onClose={() => setConfirmSeenOrder(null)}
                size="sm"
                title={
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                        <Eye size={18} color="#0284c7" />
                        <span>¿Marcar Pedido como Visto?</span>
                    </span>
                }
                footer={
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', width: '100%' }}>
                        <button type="button" onClick={() => setConfirmSeenOrder(null)} disabled={markingSeen} className="btn-secondary">
                            Cancelar
                        </button>
                        <button
                            type="button"
                            onClick={handleConfirmSeen}
                            disabled={markingSeen}
                            className="btn-primary"
                            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                        >
                            {markingSeen ? <RefreshCw size={14} className="spin" /> : <Check size={14} />}
                            <span>Confirmar Visto</span>
                        </button>
                    </div>
                }
            >
                {confirmSeenOrder && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', fontSize: '0.84rem' }}>
                        <div style={{ fontWeight: 'bold' }}>
                            Pedido #{confirmSeenOrder.numero || confirmSeenOrder.id} · {confirmSeenOrder.estacion_nombre || confirmSeenOrder.id_estacion}
                        </div>
                        <p style={{ margin: 0, padding: '0.75rem', background: 'var(--bg-secondary)', borderRadius: '8px', border: '1px solid var(--border)', lineHeight: 1.5, color: 'var(--text-muted)' }}>
                            El estado del pedido cambiará a <strong style={{ color: '#0284c7' }}>VISTO</strong> para indicar que la estación tiene conocimiento del pedido y se encuentra lista para recibir la descarga.
                        </p>
                    </div>
                )}
            </Modal>

            {/* Modal: Selector de Método de Pago al Recibir */}
            <Modal
                open={!!selectMethodOrder}
                onClose={() => setSelectMethodOrder(null)}
                size="md"
                title={
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                        <PackageCheck size={18} color="var(--primary)" />
                        <span>Recibir Pedido #{selectMethodOrder?.numero || selectMethodOrder?.id}</span>
                    </span>
                }
                footer={
                    <div style={{ display: 'flex', justifyContent: 'flex-end', width: '100%' }}>
                        <button type="button" onClick={() => setSelectMethodOrder(null)} className="btn-secondary">
                            Cancelar
                        </button>
                    </div>
                }
            >
                {selectMethodOrder && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                        <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                            Seleccione el método de pago para registrar la descarga en <strong>{selectMethodOrder.estacion_nombre || selectMethodOrder.id_estacion}</strong>:
                        </div>

                        <div className="form-grid form-grid-2">
                            <button
                                type="button"
                                onClick={() => handleSelectReceiveMethod('CHEQUE')}
                                className="card glass"
                                style={{ textAlign: 'left', padding: '1rem', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: '0.5rem', border: '1px solid var(--border)' }}
                            >
                                <div style={{ width: '36px', height: '36px', borderRadius: '8px', background: 'rgba(37, 99, 235, 0.12)', color: 'var(--primary)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                    <Landmark size={18} />
                                </div>
                                <div style={{ fontWeight: 'bold', fontSize: '0.92rem' }}>Pago con Cheque(s)</div>
                                <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', lineHeight: 1.4 }}>
                                    Registro de uno o más cheques bancarios con verificación de vouchers, descuento de cupones y notas de crédito.
                                </div>
                                <div style={{ fontSize: '0.76rem', fontWeight: 'bold', color: 'var(--primary)' }}>Continuar &rarr;</div>
                            </button>

                            <button
                                type="button"
                                onClick={() => handleSelectReceiveMethod('TRANSFERENCIA')}
                                className="card glass"
                                style={{ textAlign: 'left', padding: '1rem', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: '0.5rem', border: '1px solid var(--border)' }}
                            >
                                <div style={{ width: '36px', height: '36px', borderRadius: '8px', background: 'rgba(16, 185, 129, 0.12)', color: '#059669', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                    <ArrowLeftRight size={18} />
                                </div>
                                <div style={{ fontWeight: 'bold', fontSize: '0.92rem' }}>Pago por Transferencia</div>
                                <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', lineHeight: 1.4 }}>
                                    Registro directo a cuenta bancaria con número de referencia, fecha de pago y registro en movimientos bancarios.
                                </div>
                                <div style={{ fontSize: '0.76rem', fontWeight: 'bold', color: '#059669' }}>Continuar &rarr;</div>
                            </button>
                        </div>
                    </div>
                )}
            </Modal>

            {/* Modal: Recibir Pedido */}
            <ConsultaPedidoReceiveModal
                open={!!receivingOrder}
                order={receivingOrder}
                initialMethod={receiveMethod}
                onClose={() => setReceivingOrder(null)}
                onSuccess={() => {
                    setReceivingOrder(null);
                    setSelectedOrder(null);
                    fetchOrders(false);
                }}
            />

            {/* Modal: Detalle del Pedido */}
            <ConsultaPedidoDetailModal
                open={!!selectedOrder}
                order={selectedOrder}
                onClose={() => setSelectedOrder(null)}
                onMarkSeen={(ord) => {
                    setSelectedOrder(null);
                    setConfirmSeenOrder(ord);
                }}
                onReceive={(ord) => {
                    setSelectedOrder(null);
                    handleInitiateReceive(ord);
                }}
                onEdit={canEditOrders ? (ord) => {
                    setSelectedOrder(null);
                    setEditingOrder(ord);
                } : undefined}
            />

            {/* Modal: Editar Pedido Ingresado (ADM-0034) */}
            <ConsultaPedidoEditModal
                open={!!editingOrder}
                order={editingOrder}
                stations={stations}
                carriers={carriers}
                fletes={fletes}
                isAdmin={isAdminUser}
                onClose={() => setEditingOrder(null)}
                onSuccess={() => {
                    setEditingOrder(null);
                    setSelectedOrder(null);
                    fetchOrders(false);
                }}
            />
        </div>
    );
}

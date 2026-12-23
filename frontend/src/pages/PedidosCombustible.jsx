import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
    Truck, CheckCircle, XCircle, RefreshCw, AlertTriangle, ExternalLink,
    CreditCard, DollarSign, FileText, CheckCircle2, Clock, Scale, Eye,
    TrendingUp, TrendingDown, Layers, ChevronRight, ChevronDown, Calendar, Filter, Sliders, CheckSquare, Plus,
    Activity, ShieldCheck, Key, Copy, Lock, EyeOff, Save, ArrowUp, ArrowDown, ArrowUpDown
} from 'lucide-react';
import { useToast } from '../components/Toast';
import { useConfirm } from '../components/ConfirmDialog';
import Modal from '../components/Modal';
import ColorIcon from '../components/ColorIcon';
import api from '../services/api';
import { socket } from '../services/socket';
import { todayStr } from '../utils/date';
import { formatCuentaLabel, sortCuentas } from '../utils/cuentaUtils';
import { formatDurationDays, roundDurationDays, projectDurationEndDate } from '../utils/pedidoDurationUtils';
import {
    FUEL_META,
    deriveDefaultFuelPrices,
    suggestOptimalTanker,
    calculateCompartmentSuggestion
} from '../utils/pedidoSuggestionUtils';
import PlanificadorPipasPanel from '../components/pedidos/PlanificadorPipasPanel';

export default function PedidosCombustible() {
    const { addToast } = useToast();
    const { confirm } = useConfirm();

    const fmtDateArray = (dStr) => {
        if (!dStr) return '';
        if (dStr.includes('T')) dStr = dStr.split('T')[0];
        const parts = dStr.split('-');
        if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
        return dStr;
    };

    const fmtDateTime = (dStr, horaStr = null, fechaStr = null) => {
        if (!dStr) return 'Hoy (Activo)';
        try {
            // Si el backend ya nos envía la hora formateada exacta en zona horaria El Salvador:
            if (horaStr) {
                const f = fechaStr || fmtDateArray(dStr);
                return `${f} • ${horaStr}`;
            }

            let d;
            if (dStr instanceof Date) {
                d = dStr;
            } else if (typeof dStr === 'string') {
                const trimmed = dStr.trim();
                const dateOnlyMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
                if (dateOnlyMatch) {
                    return `${dateOnlyMatch[3]}/${dateOnlyMatch[2]}/${dateOnlyMatch[1]}`;
                }
                if (trimmed.includes(' ') && !trimmed.includes('T')) {
                    d = new Date(trimmed.replace(' ', 'T'));
                } else {
                    d = new Date(trimmed);
                }
            } else {
                d = new Date(dStr);
            }

            if (isNaN(d.getTime())) return fmtDateArray(dStr);

            const day = String(d.getDate()).padStart(2, '0');
            const month = String(d.getMonth() + 1).padStart(2, '0');
            const year = d.getFullYear();

            let hours = d.getHours();
            const minutes = String(d.getMinutes()).padStart(2, '0');
            const ampm = hours >= 12 ? 'PM' : 'AM';
            hours = hours % 12;
            hours = hours ? hours : 12;

            return `${day}/${month}/${year} • ${hours}:${minutes} ${ampm}`;
        } catch (e) {
            return fmtDateArray(dStr);
        }
    };

    const numFmt = (val) => new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(val || 0);
    const numFmt4 = (val) => new Intl.NumberFormat('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 4 }).format(val || 0);
    const pctFmt = (val) => new Intl.NumberFormat('en-US', { style: 'percent', minimumFractionDigits: 2 }).format(val || 0);

    // Active Tab Navigation
    const [activeTab, setActiveTab] = useState('portal'); // Default to portal as requested

    // Master Data
    const [estaciones, setEstaciones] = useState([]);
    const [transportistas, setTransportistas] = useState([]);
    const [pipas, setPipas] = useState([]);
    const [cuentasBancarias, setCuentasBancarias] = useState([]);
    const [fechaServidor, setFechaServidor] = useState(null);

    // Operational Programados Data
    const [selectedEstacion, setSelectedEstacion] = useState('');
    const [fechaConsulta, setFechaConsulta] = useState('');
    const [turnoConsulta, setTurnoConsulta] = useState(null);
    const [datosMeta, setDatosMeta] = useState({ fechaHoraLabel: '', horaDatos: '', fechaCierreLabel: '', fechaHoraCierre: '' });
    const [isLoading, setIsLoading] = useState(false);
    const [fechaPedido, setFechaPedido] = useState('');
    const [previsualizar, setPrevisualizar] = useState(true);
    const [selectedTransporte, setSelectedTransporte] = useState('');
    const [selectedPipa, setSelectedPipa] = useState('');
    const [pedidoTemp, setPedidoTemp] = useState({ id: null });
    const [comp, setComp] = useState({ D: { val: '' }, R: { val: '' }, S: { val: '' }, I: { val: '' } });
    // Shared delivery trip states (multiparada entre 2 estaciones)
    const [esCompartido, setEsCompartido] = useState(false);
    const [selectedEstacion2, setSelectedEstacion2] = useState('');
    const [comp2, setComp2] = useState({ D: { val: '' }, R: { val: '' }, S: { val: '' }, I: { val: '' } });
    const [inventario, setInventario] = useState([]);
    const [promedios, setPromedios] = useState({ D: 0, R: 0, S: 0, I: 0 });
    const [programados, setProgramados] = useState([]);

    // Secondary Station (Multiparada) operational data
    const [inventario2, setInventario2] = useState([]);
    const [fechaConsulta2, setFechaConsulta2] = useState('');
    const [turnoConsulta2, setTurnoConsulta2] = useState(null);
    const [datosMeta2, setDatosMeta2] = useState({ fechaHoraLabel: '', horaDatos: '', fechaCierreLabel: '', fechaHoraCierre: '' });
    const [promedios2, setPromedios2] = useState({ D: 0, R: 0, S: 0, I: 0 });
    const [programados2, setProgramados2] = useState([]);
    const [isLoading2, setIsLoading2] = useState(false);
    const [resumenViewMode, setResumenViewMode] = useState('ambas'); // 'ambas' | 'estacion1' | 'estacion2'
    const [programadosTab, setProgramadosTab] = useState('estacion1'); // 'estacion1' | 'estacion2'

    // Sugerencia Inteligente por Compartimientos, Precios y Monto Total (ADM-0037)
    const [suggestPrices, setSuggestPrices] = useState({ D: '', R: '', S: '', I: '' });
    const [suggestMaxBudget, setSuggestMaxBudget] = useState('');
    const [avoidOverflow, setAvoidOverflow] = useState(true);
    const [showSuggestConfig, setShowSuggestConfig] = useState(false);
    const [suggestActive, setSuggestActive] = useState(false);
    const [lastSuggestionPlan, setLastSuggestionPlan] = useState(null);
    const pricesTouchedRef = useRef(false);

    // Portal Orders State & Pagination (10 por defecto para no sobrecargar)
    const [portalOrders, setPortalOrders] = useState([]);
    const [portalLimit, setPortalLimit] = useState(10);
    const [portalTotal, setPortalTotal] = useState(0);
    const [hasMorePortal, setHasMorePortal] = useState(false);
    const [isLoadingMorePortal, setIsLoadingMorePortal] = useState(false);
    const portalSentinelRef = useRef(null);
    const [portalResumen, setPortalResumen] = useState({
        saldo_disponible: 633,
        limite_credito: 2000,
        porcentaje_disponible: 32,
        cuenta_nombre: 'corina sosah',
        cuenta_numero: '3409396',
        ultima_sincronizacion: null
    });
    const [preciosCombustible, setPreciosCombustible] = useState([]);
    const [isSyncingPortal, setIsSyncingPortal] = useState(false);
    const [isPortalLoading, setIsPortalLoading] = useState(true);
    const [syncingOrderNum, setSyncingOrderNum] = useState(null);

    // Portal Filters & Column Sorting
    const [filterEstacion, setFilterEstacion] = useState('');
    const [filterEstado, setFilterEstado] = useState('');
    const [filterTipo, setFilterTipo] = useState('');
    const [filterEstadoPago, setFilterEstadoPago] = useState('');
    const [filterSearch, setFilterSearch] = useState('');
    const [portalSort, setPortalSort] = useState({ key: 'fecha_pedido', direction: 'desc' });
    const [conciliacionSort, setConciliacionSort] = useState({ key: 'fecha_pago', direction: 'desc' });
    const [inlineSavingOrderNum, setInlineSavingOrderNum] = useState(null);

    const handlePortalSort = (key) => {
        setPortalSort(prev => ({
            key,
            direction: prev.key === key && prev.direction === 'asc' ? 'desc' : 'asc'
        }));
    };

    const handleConciliacionSort = (key) => {
        setConciliacionSort(prev => ({
            key,
            direction: prev.key === key && prev.direction === 'asc' ? 'desc' : 'asc'
        }));
    };

    const renderSortIndicator = (cfg, key) => {
        if (cfg.key !== key) return <ArrowUpDown size={12} style={{ opacity: 0.4, flexShrink: 0 }} />;
        return cfg.direction === 'asc'
            ? <ArrowUp size={12} style={{ color: 'var(--primary)', flexShrink: 0 }} />
            : <ArrowDown size={12} style={{ color: 'var(--primary)', flexShrink: 0 }} />;
    };

    const sortOrderList = (list, cfg) => {
        const { key, direction } = cfg;
        if (!key) return list;
        const dir = direction === 'desc' ? -1 : 1;
        return [...list].sort((a, b) => {
            if (key === 'monto_total' || key === 'monto_pagado') {
                const va = Number(a[key] || a.monto_total || 0);
                const vb = Number(b[key] || b.monto_total || 0);
                return (va - vb) * dir;
            }
            if (key === 'fecha_pedido' || key === 'fecha_pago') {
                const da = String(a[key] || a.fecha_pedido || '').slice(0, 10);
                const db = String(b[key] || b.fecha_pedido || '').slice(0, 10);
                return da.localeCompare(db) * dir;
            }
            const sa = String(a[key] || '');
            const sb = String(b[key] || '');
            return sa.localeCompare(sb, 'es', { numeric: true, sensitivity: 'base' }) * dir;
        });
    };

    const sortedPortalOrders = useMemo(() => sortOrderList(portalOrders, portalSort), [portalOrders, portalSort]);
    const sortedConciliacionOrders = useMemo(() => {
        const subset = portalOrders.filter(o => o.estado_pago === 'PAGADO' || o.estado_pago === 'PARCIAL' || o.listo_conciliacion);
        return sortOrderList(subset, conciliacionSort);
    }, [portalOrders, conciliacionSort]);

    const handleInlinePortalMetodoPago = async (order, nextTipoPago, nextCuentaId = undefined) => {
        if (!order?.numero_orden) return;
        setInlineSavingOrderNum(order.numero_orden);
        try {
            const payload = {
                tipo_pago: nextTipoPago !== undefined ? nextTipoPago : (order.tipo_pago || 'Transferencia'),
                cuenta_bancaria_id: nextCuentaId !== undefined ? nextCuentaId : order.cuenta_bancaria_id
            };
            const res = await api.patch(`/operaciones/portal/metodo-pago/${order.numero_orden}`, payload);
            if (res.data?.success) {
                const matchedCta = cuentasBancarias.find(c => String(c.corr || c.id) === String(payload.cuenta_bancaria_id));
                setPortalOrders(prev => prev.map(item => {
                    if (item.numero_orden !== order.numero_orden) return item;
                    return {
                        ...item,
                        tipo_pago: payload.tipo_pago,
                        cuenta_bancaria_id: payload.cuenta_bancaria_id,
                        ...(matchedCta ? {
                            banco_nombre: matchedCta.banco_nombre || matchedCta.banco || item.banco_nombre,
                            cuenta_nombre: matchedCta.nombre || item.cuenta_nombre,
                            cuenta_numero: matchedCta.numero || item.cuenta_numero
                        } : {})
                    };
                }));
                addToast(`Método de pago actualizado (#${order.numero_orden})`, 'success');
            }
        } catch (e) {
            addToast(e.response?.data?.message || 'Error al actualizar método de pago', 'error');
        } finally {
            setInlineSavingOrderNum(null);
        }
    };

    // Modals
    const [showConfirmModal, setShowConfirmModal] = useState(false);
    const [confirmData, setConfirmData] = useState({
        numero_pedido: '', forma_pago: '', costo_d: 0, costo_r: 0, costo_s: 0, costo_i: 0
    });

    const [showVincularPagoModal, setShowVincularPagoModal] = useState(false);
    const [pagoForm, setPagoForm] = useState({
        numero_orden: '',
        monto_total: 0,
        estacion_nombre: '',
        cuenta_bancaria_id: '',
        tipo_pago: 'Transferencia',
        referencia_pago: '',
        fecha_pago: todayStr(),
        monto_pagado: 0,
        observaciones: '',
        alistar_conciliacion: true,
        es_conciliado: 0
    });

    const [showAjustarCostosModal, setShowAjustarCostosModal] = useState(false);
    const [costosForm, setCostosForm] = useState({
        numero_orden: '',
        estacion_nombre: '',
        costo_diesel: 0,
        costo_regular: 0,
        costo_super: 0,
        costo_ion: 0,
        galones_diesel: 0,
        galones_regular: 0,
        galones_super: 0,
        galones_ion: 0,
        monto_total: 0
    });

    const [showDetalleModal, setShowDetalleModal] = useState(false);
    const [selectedOrderDetalle, setSelectedOrderDetalle] = useState(null);
    const [promedioDetalleModal, setPromedioDetalleModal] = useState(null);

    // Modal de Histórico de Inventarios de Tanques (ADM-0036)
    const [inventarioHistorialModal, setInventarioHistorialModal] = useState(null);
    const [invHistDias, setInvHistDias] = useState(15);
    const [invHistDesde, setInvHistDesde] = useState('');
    const [invHistHasta, setInvHistHasta] = useState('');
    const [invHistViewMode, setInvHistViewMode] = useState('dia'); // 'dia' | 'turno'
    const [invHistExpandedDays, setInvHistExpandedDays] = useState({});
    const [invHistData, setInvHistData] = useState(null);
    const [invHistLoading, setInvHistLoading] = useState(false);

    const fetchInventarioHistorial = async (stationId, params = {}) => {
        if (!stationId) return;
        setInvHistLoading(true);
        try {
            const query = {};
            if (params.desde) query.desde = params.desde;
            if (params.hasta) query.hasta = params.hasta;
            if (params.dias) query.dias = params.dias;
            const res = await api.get(`/operaciones/pedidos/historial-inventario/${stationId}`, { params: query });
            const payload = res.data || { dias: [] };
            setInvHistData(payload);
            if (payload.desde) setInvHistDesde(payload.desde);
            if (payload.hasta) setInvHistHasta(payload.hasta);
        } catch (err) {
            addToast(err.response?.data?.message || 'Error al consultar historial de inventarios', 'error');
            setInvHistData({ dias: [] });
        } finally {
            setInvHistLoading(false);
        }
    };

    const openInventarioHistorial = (stationId, stationTitle) => {
        if (!stationId) return;
        const hastaDefault = fechaServidor || todayStr();
        setInventarioHistorialModal({ stationId, stationTitle });
        setInvHistDias(15);
        setInvHistViewMode('dia');
        setInvHistExpandedDays({});
        setInvHistData(null);
        fetchInventarioHistorial(stationId, { hasta: hastaDefault, dias: 15 });
    };

    const toggleInvHistDay = (fecha) => {
        setInvHistExpandedDays(prev => ({ ...prev, [fecha]: !prev[fecha] }));
    };

    // Diagnóstico Portal Puma
    const [showDiagnosticoModal, setShowDiagnosticoModal] = useState(false);
    const [diagnosticoData, setDiagnosticoData] = useState(null);
    const [isLoadingDiagnostico, setIsLoadingDiagnostico] = useState(false);
    const [twoFactorCode, setTwoFactorCode] = useState('');
    const [isSubmittingCode, setIsSubmittingCode] = useState(false);

    // Credenciales Portal Puma / Energy Latam
    const [portalCredsData, setPortalCredsData] = useState(null);
    const [inputPortalUser, setInputPortalUser] = useState('');
    const [inputPortalPass, setInputPortalPass] = useState('');
    const [showPortalPass, setShowPortalPass] = useState(false);
    const [isSavingCreds, setIsSavingCreds] = useState(false);

    const [showNuevoPrecioModal, setShowNuevoPrecioModal] = useState(false);
    const [precioForm, setPrecioForm] = useState({
        periodo_inicio: '',
        periodo_fin: '',
        precio_diesel: 3.68,
        precio_regular: 3.85,
        precio_super: 4.18,
        precio_ion: 3.78,
        variacion_diesel: 0,
        variacion_regular: 0,
        variacion_super: 0,
        variacion_ion: 0,
        fuente: 'Portal Energy-Latam / DGEHM',
        aplicar_a_pedidos_pendientes: true
    });

    // 1. Initial Load Master Data, Portal Orders, Accounts & Prices
    const fetchPortalOrders = async (reset = true, customLimit = null) => {
        const activeLimit = customLimit !== null ? customLimit : portalLimit;
        if (reset) {
            setIsPortalLoading(true);
        } else {
            if (isLoadingMorePortal || !hasMorePortal) return;
            setIsLoadingMorePortal(true);
        }

        try {
            const offset = reset ? 0 : portalOrders.length;
            const params = {
                limit: activeLimit,
                offset: offset
            };
            if (filterEstacion) params.estacion = filterEstacion;
            if (filterEstado) params.estado = filterEstado;
            if (filterTipo) params.tipo_producto = filterTipo;
            if (filterEstadoPago) params.estado_pago = filterEstadoPago;
            if (filterSearch) params.search = filterSearch;

            const res = await api.get('/operaciones/portal/pedidos', { params });
            const items = Array.isArray(res.data) ? res.data : (res.data?.data || []);
            const total = res.data?.total !== undefined ? res.data.total : items.length;
            const hasMore = res.data?.hasMore !== undefined ? res.data.hasMore : false;

            if (reset) {
                setPortalOrders(items);
            } else {
                setPortalOrders(prev => {
                    const existingKeys = new Set(prev.map(p => String(p.numero_orden || p.id)));
                    const filtered = items.filter(p => !existingKeys.has(String(p.numero_orden || p.id)));
                    return [...prev, ...filtered];
                });
            }
            setPortalTotal(total);
            setHasMorePortal(hasMore);
        } catch (e) {
            console.error('Error fetching portal orders:', e);
            addToast('Error al consultar pedidos del portal: ' + (e.response?.data?.message || e.message), 'error');
        } finally {
            if (reset) {
                setIsPortalLoading(false);
            } else {
                setIsLoadingMorePortal(false);
            }
        }
    };

    const fetchPortalResumen = async () => {
        try {
            const res = await api.get('/operaciones/portal/resumen-cuenta');
            if (res.data) setPortalResumen(res.data);
        } catch (e) {
            console.error('Error fetching portal resumen:', e);
        }
    };

    const fetchPreciosCombustible = async () => {
        try {
            const res = await api.get('/operaciones/portal/precios-combustible');
            setPreciosCombustible(res.data || []);
        } catch (e) {
            console.error('Error fetching precios combustible:', e);
        }
    };

    const fetchCuentas = async () => {
        try {
            const res = await api.get('/bancos/cuentas');
            const sorted = sortCuentas(res.data || []);
            setCuentasBancarias(sorted);
        } catch (e) {
            console.error('Error fetching bank accounts:', e);
        }
    };

    useEffect(() => {
        const fetchMaster = async () => {
            try {
                const resCon = await api.get('/operaciones/estaciones');
                setEstaciones(resCon.data || []);

                const resT = await api.get('/carriers');
                setTransportistas(resT.data || []);

                const resP = await api.get('/tankers');
                setPipas(resP.data || []);

                let fechaHoy = todayStr();
                const addDay = (str) => {
                    const [y, m, d] = str.split('-').map(Number);
                    const dt = new Date(y, m - 1, d + 1);
                    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
                };

                try {
                    const resFecha = await api.get('/operaciones/fecha-servidor-global');
                    const fa = resFecha.data?.fecha_ayer;
                    const fp = resFecha.data?.fecha_actual;
                    if (fp || fa) {
                        const serverToday = fp || fa;
                        setFechaServidor(serverToday);
                        setFechaConsulta(fa || serverToday);
                        setFechaPedido(serverToday);
                    } else {
                        setFechaServidor(fechaHoy);
                        setFechaConsulta(fechaHoy);
                        setFechaPedido(addDay(fechaHoy));
                    }
                } catch (e) {
                    setFechaServidor(fechaHoy);
                    setFechaConsulta(fechaHoy);
                    setFechaPedido(addDay(fechaHoy));
                }
            } catch (e) {
                addToast("Error cargando catálogos maestros", "error");
            }
        };

        fetchMaster();
        fetchPortalOrders();
        fetchPortalResumen();
        fetchPreciosCombustible();
        fetchCuentas();

        // Socket listeners for real-time synchronization
        const handlePortalUpdate = () => {
            fetchPortalOrders();
            fetchPortalResumen();
        };

        const handlePreciosUpdate = () => {
            fetchPreciosCombustible();
            fetchPortalOrders();
        };

        const handleVisibilityChange = () => {
            if (document.visibilityState === 'visible') {
                fetchPortalOrders();
                fetchPortalResumen();
            }
        };

        // Refresco periódico en segundo plano cada 60 segundos
        const autoRefreshInterval = setInterval(() => {
            fetchPortalResumen();
            fetchPortalOrders();
        }, 60000);

        socket.on('portal_pedidos_updated', handlePortalUpdate);
        socket.on('combustible_precios_updated', handlePreciosUpdate);
        socket.on('carriers_updated', fetchMaster);
        socket.on('tankers_updated', fetchMaster);
        document.addEventListener('visibilitychange', handleVisibilityChange);

        return () => {
            clearInterval(autoRefreshInterval);
            socket.off('portal_pedidos_updated', handlePortalUpdate);
            socket.off('combustible_precios_updated', handlePreciosUpdate);
            socket.off('carriers_updated', fetchMaster);
            socket.off('tankers_updated', fetchMaster);
            document.removeEventListener('visibilitychange', handleVisibilityChange);
        };
    }, []);

    // Trigger filters change
    useEffect(() => {
        fetchPortalOrders(true);
    }, [filterEstacion, filterEstado, filterTipo, filterEstadoPago, filterSearch]);

    // Scroll progresivo / Infinite Scroll para el portal Puma Energy-Latam
    useEffect(() => {
        if (!portalSentinelRef.current || !hasMorePortal || isLoadingMorePortal || isPortalLoading) return;

        const observer = new IntersectionObserver((entries) => {
            const first = entries[0];
            if (first.isIntersecting && hasMorePortal && !isLoadingMorePortal && !isPortalLoading) {
                fetchPortalOrders(false);
            }
        }, {
            root: null,
            rootMargin: '120px',
            threshold: 0.1
        });

        const currentSentinel = portalSentinelRef.current;
        observer.observe(currentSentinel);
        return () => {
            if (currentSentinel) observer.unobserve(currentSentinel);
            observer.disconnect();
        };
    }, [hasMorePortal, isLoadingMorePortal, isPortalLoading, portalOrders.length, portalLimit]);

    // Live sync from portal button
    const handleSyncPortal = async () => {
        setIsSyncingPortal(true);
        addToast(`Sincronizando hasta ${portalLimit === 'all' ? 50 : portalLimit} transacciones con Portal Puma en segundo plano...`, 'info');
        try {
            const res = await api.post('/operaciones/portal/sincronizar', { limit: portalLimit });
            if (res.data?.success) {
                addToast(res.data.message || 'Sincronización completada con éxito', 'success');
            } else {
                addToast(res.data?.message || 'Sincronización completada con advertencias', 'warning');
            }
            fetchPortalOrders(true);
            fetchPortalResumen();
        } catch (e) {
            addToast(e.response?.data?.message || 'Error al conectar con el sincronizador del portal', 'error');
            fetchPortalResumen();
        } finally {
            setIsSyncingPortal(false);
        }
    };

    // Sync individual order
    const handleSyncSingleOrder = async (orderNum) => {
        setSyncingOrderNum(orderNum);
        addToast(`Actualizando orden #${orderNum} desde el portal...`, 'info');
        try {
            const res = await api.post(`/operaciones/portal/actualizar-pedido/${orderNum}`);
            if (res.data?.success) {
                addToast(`Orden #${orderNum} actualizada`, 'success');
            } else {
                addToast(res.data?.message || 'Error actualizando orden', 'warning');
            }
            fetchPortalOrders();
            fetchPortalResumen();
        } catch (e) {
            addToast('Error al actualizar la orden', 'error');
        } finally {
            setSyncingOrderNum(null);
        }
    };

    // Diagnóstico y Credenciales Portal Puma
    const fetchPortalCreds = async () => {
        try {
            const res = await api.get('/operaciones/portal/credenciales');
            if (res.data?.success) {
                setPortalCredsData(res.data);
                if (res.data.user && !inputPortalUser) {
                    setInputPortalUser(res.data.user);
                }
            }
        } catch (e) {
            console.warn('Error al obtener credenciales de portal:', e);
        }
    };

    const handleSavePortalCreds = async (e) => {
        if (e && e.preventDefault) e.preventDefault();
        if (!inputPortalUser.trim()) {
            return addToast('El usuario o correo electrónico del portal es obligatorio', 'warning');
        }
        if (!inputPortalPass.trim()) {
            return addToast('La contraseña del portal es obligatoria', 'warning');
        }
        setIsSavingCreds(true);
        try {
            const res = await api.post('/operaciones/portal/credenciales', {
                user: inputPortalUser.trim(),
                password: inputPortalPass.trim()
            });
            if (res.data?.success) {
                addToast('Credenciales guardadas exitosamente en el servidor', 'success');
                setInputPortalPass('');
                fetchPortalCreds();
                fetchDiagnostico();
            } else {
                addToast(res.data?.error || 'No se pudieron guardar las credenciales', 'error');
            }
        } catch (e) {
            addToast('Error al guardar credenciales: ' + (e.response?.data?.error || e.message), 'error');
        } finally {
            setIsSavingCreds(false);
        }
    };

    const fetchDiagnostico = async () => {
        setIsLoadingDiagnostico(true);
        try {
            const res = await api.get('/operaciones/portal/diagnostico');
            setDiagnosticoData(res.data);
        } catch (e) {
            addToast('Error al diagnosticar portal: ' + (e.response?.data?.message || e.message), 'error');
        } finally {
            setIsLoadingDiagnostico(false);
        }
    };

    const handleOpenDiagnosticoPortal = () => {
        setShowDiagnosticoModal(true);
        fetchPortalCreds();
        fetchDiagnostico();
    };

    const handleSubmit2FACode = async (e) => {
        if (e && e.preventDefault) e.preventDefault();
        if (!twoFactorCode || twoFactorCode.trim().length === 0) {
            return addToast('Ingrese el código de verificación recibido por correo', 'warning');
        }
        setIsSubmittingCode(true);
        try {
            const res = await api.post('/operaciones/portal/verificar-codigo', { code: twoFactorCode.trim() });
            if (res.data?.success) {
                addToast(res.data.message || 'Código verificado con éxito', 'success');
                setTwoFactorCode('');
                fetchDiagnostico();
                fetchPortalOrders(true);
                fetchPortalResumen();
            } else {
                addToast(res.data?.message || 'Error al verificar código', 'error');
            }
        } catch (e) {
            addToast('Error al enviar código: ' + (e.response?.data?.message || e.message), 'error');
        } finally {
            setIsSubmittingCode(false);
        }
    };

    // Modal: Vincular Pago & Conciliación
    const openVincularPago = (order) => {
        const montoRestante = Number(order.factura_saldo_pendiente || order.monto_total || 0);
        setPagoForm({
            numero_orden: order.numero_orden,
            monto_total: Number(order.monto_total || 0),
            estacion_nombre: order.estacion_nombre,
            cuenta_bancaria_id: order.cuenta_bancaria_id || (cuentasBancarias[0]?.corr || ''),
            tipo_pago: order.tipo_pago || 'Transferencia',
            referencia_pago: order.referencia_pago || order.factura_numero || order.numero_orden,
            fecha_pago: order.fecha_pago ? order.fecha_pago.split('T')[0] : todayStr(),
            monto_pagado: order.monto_pagado > 0 ? Number(order.monto_pagado) : montoRestante,
            observaciones: order.observaciones_pago || '',
            alistar_conciliacion: true,
            es_conciliado: order.es_conciliado || 0,
            movimiento_bancario_id: order.movimiento_bancario_id || null
        });
        setShowVincularPagoModal(true);
    };

    const handleGuardarPago = async () => {
        if (!pagoForm.cuenta_bancaria_id) return addToast('Seleccione una cuenta bancaria', 'warning');
        if (!pagoForm.fecha_pago) return addToast('Seleccione la fecha de pago', 'warning');
        if (!pagoForm.monto_pagado || Number(pagoForm.monto_pagado) <= 0) return addToast('Ingrese un monto válido', 'warning');

        try {
            const res = await api.post('/operaciones/portal/vincular-pago', pagoForm);
            if (res.data?.success) {
                addToast('Pago vinculado y alistado para conciliación bancaria exitosamente', 'success');
                setShowVincularPagoModal(false);
                fetchPortalOrders();
            }
        } catch (e) {
            addToast(e.response?.data?.message || 'Error al vincular pago', 'error');
        }
    };

    const handleDesvincularPago = async (orderNum) => {
        if (!await confirm(`¿Está seguro de desvincular el pago de la orden #${orderNum}? Esto eliminará el movimiento bancario pendiente de conciliar.`, { variant: 'danger' })) return;
        try {
            const res = await api.post('/operaciones/portal/desvincular-pago', { numero_orden: orderNum });
            if (res.data?.success) {
                addToast('Pago desvinculado del pedido', 'success');
                setShowVincularPagoModal(false);
                fetchPortalOrders();
            }
        } catch (e) {
            addToast(e.response?.data?.message || 'Error al desvincular pago', 'error');
        }
    };

    // Modal: Ajustar Costos Quincenales
    const openAjustarCostos = (order) => {
        setCostosForm({
            numero_orden: order.numero_orden,
            estacion_nombre: order.estacion_nombre,
            costo_diesel: Number(order.costo_diesel || 0),
            costo_regular: Number(order.costo_regular || 0),
            costo_super: Number(order.costo_super || 0),
            costo_ion: Number(order.costo_ion || 0),
            galones_diesel: Number(order.galones_diesel || 0),
            galones_regular: Number(order.galones_regular || 0),
            galones_super: Number(order.galones_super || 0),
            galones_ion: Number(order.galones_ion || 0),
            monto_total: Number(order.monto_total || 0),
            tipo_producto: order.tipo_producto
        });
        setShowAjustarCostosModal(true);
    };

    const nuevoTotalCalculado = useMemo(() => {
        if (costosForm.tipo_producto !== 'Bulk') return costosForm.monto_total;
        const total = (Number(costosForm.galones_diesel || 0) * Number(costosForm.costo_diesel || 0)) +
                      (Number(costosForm.galones_regular || 0) * Number(costosForm.costo_regular || 0)) +
                      (Number(costosForm.galones_super || 0) * Number(costosForm.costo_super || 0)) +
                      (Number(costosForm.galones_ion || 0) * Number(costosForm.costo_ion || 0));
        return total > 0 ? total : costosForm.monto_total;
    }, [costosForm]);

    const handleGuardarCostos = async () => {
        try {
            const res = await api.post('/operaciones/portal/ajustar-costos-pedido', {
                numero_orden: costosForm.numero_orden,
                costo_diesel: costosForm.costo_diesel,
                costo_regular: costosForm.costo_regular,
                costo_super: costosForm.costo_super,
                costo_ion: costosForm.costo_ion
            });
            if (res.data?.success) {
                addToast('Costos de combustible actualizados para el pedido', 'success');
                setShowAjustarCostosModal(false);
                fetchPortalOrders();
            }
        } catch (e) {
            addToast(e.response?.data?.message || 'Error ajustando costos', 'error');
        }
    };

    // Modal: Ver Detalle de Orden
    const openDetalle = (order) => {
        let items = [];
        try {
            items = typeof order.items_json === 'string' ? JSON.parse(order.items_json) : (order.items_json || []);
        } catch (e) {
            items = [];
        }
        setSelectedOrderDetalle({ ...order, parsedItems: items });
        setShowDetalleModal(true);
    };

    // Modal: Guardar Precios Quincenales
    const handleGuardarPreciosQuincena = async () => {
        if (!precioForm.periodo_inicio || !precioForm.periodo_fin) {
            return addToast('Seleccione el rango de fechas de la quincena', 'warning');
        }
        try {
            const res = await api.post('/operaciones/portal/guardar-precios-combustible', precioForm);
            if (res.data?.success) {
                addToast('Precios quincenales guardados exitosamente', 'success');
                setShowNuevoPrecioModal(false);
                fetchPreciosCombustible();
                fetchPortalOrders();
            }
        } catch (e) {
            addToast(e.response?.data?.message || 'Error guardando precios', 'error');
        }
    };

    // Operational Tank Forecast Calculations (Tab 1)
    const pipasWithCap = useMemo(() => pipas.map(p => {
        let comps = [];
        try { comps = typeof p.compartments === 'string' ? JSON.parse(p.compartments) : p.compartments; } catch(e){}
        const totalCap = (comps || []).reduce((acc, curr) => {
            if (curr.separations) {
                return acc + curr.separations.reduce((sSum, s) => sSum + Number(s.capacity || 0), 0);
            }
            return acc + Number(curr.capacity || 0);
        }, 0);
        return { ...p, totalCapacity: totalCap, parsedCompartments: comps };
    }), [pipas]);

    const totalEstacion1 = Number(comp.D.val || 0) + Number(comp.R.val || 0) + Number(comp.S.val || 0) + Number(comp.I.val || 0);
    const totalEstacion2 = esCompartido ? (Number(comp2.D.val || 0) + Number(comp2.R.val || 0) + Number(comp2.S.val || 0) + Number(comp2.I.val || 0)) : 0;
    const totalPipa = totalEstacion1 + totalEstacion2;

    const recommendedPipa = useMemo(() => {
        if (totalPipa <= 0) return null;
        let best = pipasWithCap.find(p => p.totalCapacity === totalPipa);
        if (best) return best;
        const valid = pipasWithCap.filter(p => p.totalCapacity >= totalPipa);
        if (valid.length > 0) {
            valid.sort((a,b) => a.totalCapacity - b.totalCapacity);
            return valid[0];
        }
        if (pipasWithCap.length > 0) {
            const sorted = [...pipasWithCap].sort((a,b) => b.totalCapacity - a.totalCapacity);
            return sorted[0];
        }
        return null;
    }, [totalPipa, pipasWithCap]);

    const getSelectedPipaData = () => {
        if (!selectedPipa) return null;
        return pipasWithCap.find(p => String(p.id) === String(selectedPipa)) || null;
    };

    const renderCompartments = () => {
        if (!selectedPipa) return null;
        const pData = getSelectedPipaData();
        if (!pData) return null;
        const comps = pData.parsedCompartments || [];
        if (!comps.length) {
            return (
                <div style={{ padding: '0.4rem 0.6rem', marginBottom: '0.5rem', background: 'rgba(234,179,8,0.08)', border: '1px solid rgba(234,179,8,0.25)', borderRadius: '4px', fontSize: '0.72rem', color: '#eab308' }}>
                    ℹ️ Esta pipa no tiene calibraciones/compartimientos configurados en el catálogo.
                </div>
            );
        }

        const planForThisPipa = (lastSuggestionPlan && String(lastSuggestionPlan.tanker?.id) === String(selectedPipa))
            ? lastSuggestionPlan
            : null;
        const planByCompNum = new Map(
            (planForThisPipa?.compartmentPlan || []).map((cp) => [Number(cp.compNumber), cp])
        );

        return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', marginBottom: '0.65rem', padding: '0.55rem 0.65rem', background: 'var(--hover-bg, rgba(255,255,255,0.04))', borderRadius: '6px', border: '1px solid var(--border)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', flexWrap: 'wrap', gap: '0.25rem' }}>
                    <span style={{ fontSize: '0.72rem', fontWeight: 'bold', color: 'var(--primary)', letterSpacing: '0.02em' }}>
                        CALIBRACIONES PIPA ({comps.length} {comps.length === 1 ? 'compartimiento' : 'compartimientos'}):
                    </span>
                    <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        Capacidad Total: <b style={{ color: 'var(--text-color)' }}>{numFmt(pData.totalCapacity)} Gal</b>
                    </span>
                </div>
                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', width: '100%' }}>
                    {comps.map((c, i) => {
                        const cCap = c.separations && Array.isArray(c.separations) && c.separations.length > 0 
                            ? c.separations.reduce((acc, s) => acc + Number(s.capacity || 0), 0) 
                            : Number(c.capacity || 0);
                        const cNum = Number(c.number || c.compartment_number || (i + 1));
                        const compPlan = planByCompNum.get(cNum);
                        const assignedSlots = compPlan?.assignments || [];

                        return (
                            <div 
                                key={cNum} 
                                style={{ 
                                    border: '1px solid var(--border)', 
                                    background: 'var(--bg-active)', 
                                    padding: '0.32rem 0.5rem', 
                                    borderRadius: '5px', 
                                    fontSize: '0.72rem', 
                                    display: 'flex', 
                                    flexDirection: 'column', 
                                    gap: '0.22rem',
                                    minWidth: '82px',
                                    flex: '1 1 88px'
                                }}
                            >
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', borderBottom: '1px solid var(--border)', paddingBottom: '0.15rem' }}>
                                    <span style={{ color: 'var(--text-muted)', fontWeight: 'bold' }}>C{cNum}</span>
                                    <b style={{ color: 'var(--text-color)' }}>{numFmt(cCap)}</b>
                                </div>
                                {assignedSlots.length > 0 ? (
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.18rem' }}>
                                        {assignedSlots.map((asgn, si) => {
                                            const meta = asgn.fuel ? FUEL_META[asgn.fuel] : null;
                                            return (
                                                <div
                                                    key={asgn.slotId || si}
                                                    title={meta
                                                        ? `C${cNum}${assignedSlots.length > 1 ? ` Sep ${asgn.sepNumber}` : ''}: ${meta.label} (${numFmt(asgn.capacity)} Gal${asgn.cost > 0 ? ` · $${numFmt(asgn.cost)}` : ''})`
                                                        : `Sin asignar (${numFmt(asgn.capacity)} Gal)`}
                                                    style={{
                                                        display: 'flex',
                                                        alignItems: 'center',
                                                        justifyContent: 'space-between',
                                                        gap: '0.25rem',
                                                        padding: '0.12rem 0.3rem',
                                                        borderRadius: '3px',
                                                        fontSize: '0.64rem',
                                                        fontWeight: 700,
                                                        background: meta ? meta.bg : 'var(--bg-secondary, rgba(148,163,184,0.12))',
                                                        color: meta ? meta.color : 'var(--text-muted)',
                                                        border: `1px solid ${meta ? meta.border : 'var(--border)'}`
                                                    }}
                                                >
                                                    <span>
                                                        {esCompartido && asgn.stationKey ? `${asgn.stationKey}·` : ''}
                                                        {meta ? meta.short : 'VACÍO'}
                                                    </span>
                                                    <span>{Math.round(asgn.capacity).toLocaleString('en-US')}</span>
                                                </div>
                                            );
                                        })}
                                    </div>
                                ) : (
                                    c.separations && Array.isArray(c.separations) && c.separations.length > 1 && (
                                        <div style={{ display: 'flex', gap: '0.2rem', flexWrap: 'wrap', justifyContent: 'center' }}>
                                            {c.separations.map((s, si) => (
                                                <span 
                                                    key={si} 
                                                    title={`Separación ${si + 1}: ${numFmt(s.capacity)} Gal`} 
                                                    style={{ 
                                                        fontSize: '0.62rem', 
                                                        background: 'var(--bg-secondary, rgba(255,255,255,0.06))', 
                                                        padding: '1px 3px', 
                                                        borderRadius: '2px', 
                                                        color: 'var(--text-muted)' 
                                                    }}
                                                >
                                                    {numFmt(s.capacity)}
                                                </span>
                                            ))}
                                        </div>
                                    )
                                )}
                            </div>
                        );
                    })}
                </div>
                {planForThisPipa?.warningMessage && (
                    <div style={{ fontSize: '0.68rem', color: 'var(--warning, #d97706)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.3rem', marginTop: '0.1rem' }}>
                        <AlertTriangle size={12} style={{ flexShrink: 0 }} />
                        <span>{planForThisPipa.warningMessage}</span>
                    </div>
                )}
            </div>
        );
    };

    const RenderPipaRecommendation = () => {
        if (totalPipa <= 0 || !recommendedPipa) return null;
        
        const isCurrentOk = selectedPipa && Number(selectedPipa) === recommendedPipa.id;
        return (
            <div style={{ marginTop: '0.5rem', marginBottom: '0.5rem', padding: '0.45rem 0.65rem', borderRadius: '4px', fontSize: '0.75rem', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '0.5rem',
                background: isCurrentOk ? 'rgba(16,185,129,0.1)' : 'rgba(239,68,68,0.1)',
                color: isCurrentOk ? '#10b981' : '#ef4444', border: `1px solid ${isCurrentOk ? '#10b981' : '#ef4444'}`
            }}>
                {isCurrentOk ? (
                    <>✓ La Pipa seleccionada cubre dinámicamente tu solicitud.</>
                ) : (
                    <>⚠️ Sugerencia de Eficiencia: Selecciona la Pipa [{recommendedPipa.code}] (Capacidad Fija: {numFmt(recommendedPipa.totalCapacity)} Gal)</>
                )}
            </div>
        );
    };

    const loadPedidoToForm = (row) => {
        setPedidoTemp({ 
            id: row.id_pedido,
            id_estacion_compartida: row.id_estacion_compartida,
            id_pedido_compartido: row.id_pedido_compartido,
            nombre_estacion_compartida: row.nombre_estacion_compartida
        });
        setFechaPedido(row.fecha ? row.fecha.split('T')[0] : '');
        setSelectedTransporte(row.id_transportista || '');
        setSelectedPipa(row.id_calibracion_diesel || '');
        setComp({
            D: { val: row.diesel || 0 },
            R: { val: row.regular || 0 },
            S: { val: row.super || 0 },
            I: { val: row.iondiesel || 0 }
        });
        if (row.id_estacion_compartida) {
            setEsCompartido(true);
            setSelectedEstacion2(row.id_estacion_compartida);
            setComp2({
                D: { val: row.diesel_compartido || 0 },
                R: { val: row.regular_compartido || 0 },
                S: { val: row.super_compartido || 0 },
                I: { val: row.iondiesel_compartido || 0 }
            });
        } else {
            setEsCompartido(false);
            setSelectedEstacion2('');
            setComp2({ D: { val: '' }, R: { val: '' }, S: { val: '' }, I: { val: '' } });
        }
        setPrevisualizar(false);
    };

    const fetchOperationalData = async (est, baseDate = fechaServidor || fechaConsulta, options = {}) => {
        const { forceFreshServerDate = false, showSuccessToast = false } = options || {};
        if (!est) return;
        let queryDate = baseDate || todayStr();
        setIsLoading(true);
        try {
            if (forceFreshServerDate) {
                try {
                    const resSrv = await api.get('/operaciones/fecha-servidor-global');
                    const freshDate = resSrv.data?.fecha_actual ? String(resSrv.data.fecha_actual).split('T')[0] : null;
                    if (freshDate) {
                        queryDate = freshDate;
                        setFechaServidor(freshDate);
                    }
                } catch (_) {
                    // Continuar con fecha actual conocida
                }
            }
            const resT = await api.get(`/operaciones/pedidos/datos-tanque/${est}/${queryDate}`);
            setInventario(resT.data.inventario || []);
            setTurnoConsulta(resT.data?.turno || null);
            setDatosMeta({
                fechaHoraLabel: resT.data?.fecha_hora_label || '',
                horaDatos: resT.data?.hora_datos || '',
                fechaCierreLabel: resT.data?.fecha_hora_cierre_label || '',
                fechaHoraCierre: resT.data?.fecha_hora_cierre || resT.data?.fecha_hora_datos || ''
            });
            const effectiveDate = resT.data?.fecha ? String(resT.data.fecha).split('T')[0] : queryDate;
            if (effectiveDate) {
                setFechaConsulta(effectiveDate);
            }

            const [resP, resProg] = await Promise.all([
                api.get(`/operaciones/pedidos/promedios/${est}/${effectiveDate}`),
                api.get(`/operaciones/pedidos/programados/${est}/${effectiveDate}`)
            ]);
            setPromedios(resP.data || { D: 0, R: 0, S: 0, I: 0 });
            setProgramados(resProg.data || []);
            if (showSuccessToast) {
                addToast('Datos operacionales actualizados', 'success');
            }
        } catch (error) {
            addToast("Error al obtener datos operativos", "error");
        } finally {
            setIsLoading(false);
        }
    };

    useEffect(() => {
        if (selectedEstacion && fechaServidor) {
            fetchOperationalData(selectedEstacion, fechaServidor);
        } else if (!selectedEstacion) {
            setInventario([]);
            setTurnoConsulta(null);
            setDatosMeta({ fechaHoraLabel: '', horaDatos: '', fechaCierreLabel: '', fechaHoraCierre: '' });
            if (fechaServidor) setFechaConsulta(fechaServidor);
            setPromedios({ D: 0, R: 0, S: 0, I: 0 });
            setProgramados([]);
        }
    }, [selectedEstacion, fechaServidor]);

    const matrix = useMemo(() => {
        const sumProg = { D: 0, R: 0, S: 0, I: 0 };
        programados.forEach(p => {
            sumProg.D += Number(p.diesel || 0);
            sumProg.R += Number(p.regular || 0);
            sumProg.S += Number(p.super || 0);
            sumProg.I += Number(p.iondiesel || 0);
        });

        const getInvObj = (tipo) => {
            const items = inventario.filter(i => i.tipo_combustible === tipo);
            if (!items.length) return { capacidad: 0, reserva: 0, lectura: 0 };
            return items.reduce((acc, curr) => ({
                capacidad: acc.capacidad + Number(curr.capacidad || 0),
                reserva: acc.reserva + Number(curr.reserva || 0),
                lectura: acc.lectura + Number(curr.lectura || 0)
            }), { capacidad: 0, reserva: 0, lectura: 0 });
        };

        const buildCol = (tipo) => {
            const tk = getInvObj(tipo);
            const cap = Number(tk.capacidad);
            const res = Number(tk.reserva);
            const invActual = Number(tk.lectura);
            const prom = Number(promedios[tipo] || 0);

            let prog = sumProg[tipo];
            if (previsualizar) prog += Number(comp[tipo].val);

            let durDias = 0;
            if (prom > 0) durDias = Math.max(0, (invActual + prog - res) / prom);

            const proj = projectDurationEndDate({
                baseDate: fechaConsulta,
                duracionDias: durDias,
                turno: turnoConsulta,
                fechaHoraCierre: datosMeta.fechaHoraCierre || datosMeta.horaDatos,
                todayDate: fechaServidor
            });
            const durDiasRedondeados = proj.durDiasRedondeados;
            const fechaDur = proj.endDate;
            const nomDia = proj.dayName;

            let nivel = 0;
            if (cap > 0) nivel = (invActual + prog) / cap;

            return {
                capacidad: cap, reserva: res, inventario: invActual, promedio: prom, programado: prog,
                duracionDias: durDias, duracionDiasRedondeados: durDiasRedondeados, duracionFecha: fechaDur, duracionDiaNom: nomDia,
                duracionInicioFecha: proj.startDate, duracionDiaCerrado: proj.dayCompleted, nivelTanque: nivel
            };
        };

        return { D: buildCol('D'), R: buildCol('R'), S: buildCol('S'), I: buildCol('I'), meta: promedios?.meta || null };
    }, [inventario, promedios, programados, previsualizar, comp, fechaConsulta, turnoConsulta, datosMeta, fechaServidor]);

    const fetchOperationalData2 = async (est, baseDate = fechaServidor || fechaConsulta, options = {}) => {
        const { showSuccessToast = false } = options || {};
        if (!est || !baseDate) {
            setInventario2([]);
            setFechaConsulta2('');
            setTurnoConsulta2(null);
            setDatosMeta2({ fechaHoraLabel: '', horaDatos: '', fechaCierreLabel: '', fechaHoraCierre: '' });
            setPromedios2({ D: 0, R: 0, S: 0, I: 0 });
            setProgramados2([]);
            return;
        }
        setIsLoading2(true);
        try {
            const resT = await api.get(`/operaciones/pedidos/datos-tanque/${est}/${baseDate}`);
            setInventario2(resT.data.inventario || []);
            setTurnoConsulta2(resT.data?.turno || null);
            setDatosMeta2({
                fechaHoraLabel: resT.data?.fecha_hora_label || '',
                horaDatos: resT.data?.hora_datos || '',
                fechaCierreLabel: resT.data?.fecha_hora_cierre_label || '',
                fechaHoraCierre: resT.data?.fecha_hora_cierre || resT.data?.fecha_hora_datos || ''
            });
            const effectiveDate = resT.data?.fecha ? String(resT.data.fecha).split('T')[0] : baseDate;
            setFechaConsulta2(effectiveDate);

            const [resP, resProg] = await Promise.all([
                api.get(`/operaciones/pedidos/promedios/${est}/${effectiveDate}`),
                api.get(`/operaciones/pedidos/programados/${est}/${effectiveDate}`)
            ]);
            setPromedios2(resP.data || { D: 0, R: 0, S: 0, I: 0 });
            setProgramados2(resProg.data || []);
            if (showSuccessToast) {
                addToast('Datos operacionales de estación compañera actualizados', 'success');
            }
        } catch (error) {
            console.error("Error al obtener datos operativos de estación secundaria:", error);
            if (showSuccessToast) {
                addToast('Error al actualizar estación compañera', 'error');
            }
        } finally {
            setIsLoading2(false);
        }
    };

    useEffect(() => {
        if (esCompartido && selectedEstacion2 && fechaServidor) {
            fetchOperationalData2(selectedEstacion2, fechaServidor);
        } else {
            setInventario2([]);
            setFechaConsulta2('');
            setTurnoConsulta2(null);
            setDatosMeta2({ fechaHoraLabel: '', horaDatos: '', fechaCierreLabel: '', fechaHoraCierre: '' });
            setPromedios2({ D: 0, R: 0, S: 0, I: 0 });
            setProgramados2([]);
        }
    }, [esCompartido, selectedEstacion2, fechaServidor]);

    const matrix2 = useMemo(() => {
        if (!esCompartido || !selectedEstacion2) return null;

        const sumProg = { D: 0, R: 0, S: 0, I: 0 };
        programados2.forEach(p => {
            sumProg.D += Number(p.diesel || 0);
            sumProg.R += Number(p.regular || 0);
            sumProg.S += Number(p.super || 0);
            sumProg.I += Number(p.iondiesel || 0);
        });

        const getInvObj = (tipo) => {
            const items = inventario2.filter(i => i.tipo_combustible === tipo);
            if (!items.length) return { capacidad: 0, reserva: 0, lectura: 0 };
            return items.reduce((acc, curr) => ({
                capacidad: acc.capacidad + Number(curr.capacidad || 0),
                reserva: acc.reserva + Number(curr.reserva || 0),
                lectura: acc.lectura + Number(curr.lectura || 0)
            }), { capacidad: 0, reserva: 0, lectura: 0 });
        };

        const refDate2 = fechaConsulta2 || fechaConsulta;

        const buildCol = (tipo) => {
            const tk = getInvObj(tipo);
            const cap = Number(tk.capacidad);
            const res = Number(tk.reserva);
            const invActual = Number(tk.lectura);
            const prom = Number(promedios2[tipo] || 0);

            let prog = sumProg[tipo];
            if (previsualizar) prog += Number(comp2[tipo].val || 0);

            let durDias = 0;
            if (prom > 0) durDias = Math.max(0, (invActual + prog - res) / prom);

            const proj = projectDurationEndDate({
                baseDate: refDate2,
                duracionDias: durDias,
                turno: turnoConsulta2,
                fechaHoraCierre: datosMeta2.fechaHoraCierre || datosMeta2.horaDatos,
                todayDate: fechaServidor
            });
            const durDiasRedondeados = proj.durDiasRedondeados;
            const fechaDur = proj.endDate;
            const nomDia = proj.dayName;

            let nivel = 0;
            if (cap > 0) nivel = (invActual + prog) / cap;

            return {
                capacidad: cap, reserva: res, inventario: invActual, promedio: prom, programado: prog,
                duracionDias: durDias, duracionDiasRedondeados: durDiasRedondeados, duracionFecha: fechaDur, duracionDiaNom: nomDia,
                duracionInicioFecha: proj.startDate, duracionDiaCerrado: proj.dayCompleted, nivelTanque: nivel
            };
        };

        return { D: buildCol('D'), R: buildCol('R'), S: buildCol('S'), I: buildCol('I'), meta: promedios2?.meta || null };
    }, [esCompartido, selectedEstacion2, inventario2, comp2, previsualizar, promedios2, programados2, fechaConsulta2, fechaConsulta, turnoConsulta2, datosMeta2, fechaServidor]);

    // Helpers de semáforo y estilización visual para la tabla operacional
    const getDuracionBadge = (dias, cap) => {
        if (!cap || dias <= 0) {
            return { bg: 'var(--bg-active, rgba(0,0,0,0.05))', color: 'var(--text-muted)', border: '1px solid var(--border)' };
        }
        if (dias < 2.0) {
            return { bg: 'rgba(239, 68, 68, 0.16)', color: '#b91c1c', border: '1px solid rgba(239, 68, 68, 0.5)' }; // Crítico (< 2d)
        }
        if (dias < 4.0) {
            return { bg: 'rgba(245, 158, 11, 0.18)', color: '#b45309', border: '1px solid rgba(245, 158, 11, 0.5)' }; // Alerta (2-4d)
        }
        return { bg: 'rgba(16, 185, 129, 0.16)', color: '#047857', border: '1px solid rgba(16, 185, 129, 0.5)' }; // Óptimo (> 4d)
    };

    const getNivelBadge = (nivel, cap) => {
        if (!cap || nivel <= 0) {
            return { bg: 'transparent', color: 'var(--text-muted)', border: 'none', label: null };
        }
        if (nivel > 1.0) {
            return { bg: 'rgba(239, 68, 68, 0.2)', color: '#b91c1c', border: '1px solid rgba(239, 68, 68, 0.6)', label: '¡Exceso!' }; // Sobrellenado
        }
        if (nivel >= 0.70) {
            return { bg: 'rgba(16, 185, 129, 0.16)', color: '#047857', border: '1px solid rgba(16, 185, 129, 0.4)', label: null }; // Óptimo
        }
        if (nivel >= 0.35) {
            return { bg: 'rgba(14, 165, 233, 0.16)', color: '#0284c7', border: '1px solid rgba(14, 165, 233, 0.4)', label: null }; // Normal
        }
        if (nivel >= 0.15) {
            return { bg: 'rgba(245, 158, 11, 0.18)', color: '#b45309', border: '1px solid rgba(245, 158, 11, 0.5)', label: 'Bajo' }; // Bajo
        }
        return { bg: 'rgba(239, 68, 68, 0.18)', color: '#b91c1c', border: '1px solid rgba(239, 68, 68, 0.6)', label: 'Crítico' }; // Crítico
    };

    const renderOperationalTable = (stationTitle, matrixData, isSecondary = false, loading = false, showLegend = true, metaInfo = null) => {
        if (!matrixData && !loading) return null;
        const themeColor = isSecondary ? '#0284c7' : 'var(--primary)';
        const headerBg = isSecondary ? 'rgba(14, 165, 233, 0.12)' : 'rgba(37,99,235,0.08)';
        const borderTheme = isSecondary ? 'rgba(14, 165, 233, 0.4)' : 'var(--border)';

        const shiftDateFmt = metaInfo?.fecha ? fmtDateArray(metaInfo.fecha) : '';
        const labelDatePart = metaInfo?.fechaHoraLabel ? String(metaInfo.fechaHoraLabel).split('•')[0].trim() : '';
        const labelDiffersFromShift = Boolean(shiftDateFmt && labelDatePart && shiftDateFmt !== labelDatePart);
        const dataTimestampText = metaInfo?.fechaHoraLabel
            ? (labelDiffersFromShift
                ? `${shiftDateFmt}${metaInfo.turno ? ` (T${metaInfo.turno})` : ''} · Act. ${metaInfo.fechaHoraLabel}`
                : `${metaInfo.fechaHoraLabel}${metaInfo.turno ? ` (T${metaInfo.turno})` : ''}`)
            : (shiftDateFmt
                ? `${shiftDateFmt}${metaInfo.turno ? ` (T${metaInfo.turno})` : ''}`
                : '');
        const timestampTooltip = metaInfo?.fechaCierreLabel && metaInfo.fechaCierreLabel !== metaInfo.fechaHoraLabel
            ? `Últ. actualización de datos: ${metaInfo.fechaHoraLabel} | Cierre de turno${metaInfo.turno ? ` T${metaInfo.turno}` : ''}: ${metaInfo.fechaCierreLabel}`
            : (dataTimestampText ? `Última fecha y hora registrada de estos datos: ${dataTimestampText}` : 'Sin fecha de cierre registrada');

        return (
            <div className="card glass table-responsive" style={{ padding: 0, border: `1px solid ${borderTheme}` }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: headerBg, padding: '0.45rem 0.75rem', borderBottom: '1px solid var(--border)', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <h3 style={{ margin: 0, fontSize: '0.85rem', color: themeColor, fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                        <span>{isSecondary ? '🤝' : '🏢'}</span>
                        <span>RESUMEN DE DATOS OPERACIONALES:</span>
                        <span style={{ color: 'var(--text-color, var(--text))' }}>{stationTitle}</span>
                        {dataTimestampText && (
                            <span
                                title={timestampTooltip}
                                style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '0.3rem',
                                    fontSize: '0.72rem',
                                    fontWeight: 600,
                                    padding: '0.15rem 0.5rem',
                                    borderRadius: '999px',
                                    background: 'rgba(16, 185, 129, 0.14)',
                                    border: '1px solid rgba(16, 185, 129, 0.35)',
                                    color: '#10b981',
                                    whiteSpace: 'nowrap'
                                }}
                            >
                                <Clock size={12} />
                                {dataTimestampText}
                            </span>
                        )}
                        {isSecondary && (
                            <span style={{ fontSize: '0.65rem', padding: '0.1rem 0.4rem', borderRadius: '4px', background: 'rgba(14, 165, 233, 0.2)', color: '#0284c7', fontWeight: 'bold' }}>
                                ESTACIÓN 2 (COMPAÑERA)
                            </span>
                        )}
                        {!isSecondary && esCompartido && selectedEstacion2 && (
                            <span style={{ fontSize: '0.65rem', padding: '0.1rem 0.4rem', borderRadius: '4px', background: 'rgba(37, 99, 235, 0.2)', color: 'var(--primary)', fontWeight: 'bold' }}>
                                ESTACIÓN 1 (ACTUAL)
                            </span>
                        )}
                    </h3>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                        {metaInfo?.onOpenInventarioHistorial && (
                            <button
                                type="button"
                                onClick={metaInfo.onOpenInventarioHistorial}
                                disabled={loading || metaInfo.canRefresh === false}
                                title="Consultar inventario del día anterior y días atrás (cierre diario y por turno)"
                                style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '0.35rem',
                                    height: '28px',
                                    padding: '0 0.65rem',
                                    borderRadius: '6px',
                                    border: '1px solid rgba(2, 132, 199, 0.45)',
                                    background: 'rgba(14, 165, 233, 0.14)',
                                    color: '#0284c7',
                                    fontSize: '0.74rem',
                                    fontWeight: 700,
                                    cursor: (loading || metaInfo.canRefresh === false) ? 'not-allowed' : 'pointer',
                                    opacity: (loading || metaInfo.canRefresh === false) ? 0.6 : 1,
                                    whiteSpace: 'nowrap'
                                }}
                            >
                                <Calendar size={13} />
                                <span>Histórico</span>
                            </button>
                        )}
                        {metaInfo?.onRefresh && (
                            <button
                                type="button"
                                onClick={metaInfo.onRefresh}
                                disabled={loading || metaInfo.canRefresh === false}
                                title="Volver a consultar los últimos datos de tanques, promedios y pedidos de esta estación"
                                style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '0.35rem',
                                    height: '28px',
                                    padding: '0 0.65rem',
                                    borderRadius: '6px',
                                    border: `1px solid ${isSecondary ? 'rgba(14, 165, 233, 0.45)' : 'rgba(16, 185, 129, 0.45)'}`,
                                    background: isSecondary ? 'rgba(14, 165, 233, 0.14)' : 'rgba(16, 185, 129, 0.14)',
                                    color: isSecondary ? '#38bdf8' : '#10b981',
                                    fontSize: '0.74rem',
                                    fontWeight: 700,
                                    cursor: (loading || metaInfo.canRefresh === false) ? 'not-allowed' : 'pointer',
                                    opacity: (loading || metaInfo.canRefresh === false) ? 0.6 : 1,
                                    whiteSpace: 'nowrap'
                                }}
                            >
                                <RefreshCw
                                    size={13}
                                    style={{ animation: loading ? 'spin 1s linear infinite' : 'none' }}
                                />
                                <span>{loading ? 'Actualizando...' : 'Actualizar'}</span>
                            </button>
                        )}
                    </div>
                </div>
                {matrixData ? (
                    <table style={{ width: '100%', fontSize: '0.75rem', borderCollapse: 'collapse', minWidth: '500px' }}>
                        <thead>
                            <tr style={{ background: 'var(--bg-color)', borderBottom: '2px solid var(--border)' }}>
                                <th style={{ padding: '0.5rem 0.65rem', textAlign: 'left', fontWeight: 'bold', color: 'var(--text-color, var(--text))' }}>MÉTRICA</th>
                                <th style={{ padding: '0.5rem 0.65rem', textAlign: 'right', borderLeft: '2px solid rgba(245,158,11,0.5)', color: '#d97706', fontWeight: 'bold' }}>
                                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                                        <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#d97706' }}></span>
                                        DIESEL
                                    </span>
                                </th>
                                <th style={{ padding: '0.5rem 0.65rem', textAlign: 'right', borderLeft: '2px solid rgba(16,185,129,0.5)', color: '#059669', fontWeight: 'bold' }}>
                                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                                        <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#059669' }}></span>
                                        REGULAR
                                    </span>
                                </th>
                                <th style={{ padding: '0.5rem 0.65rem', textAlign: 'right', borderLeft: '2px solid rgba(239,68,68,0.5)', color: '#dc2626', fontWeight: 'bold' }}>
                                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                                        <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#dc2626' }}></span>
                                        SUPER
                                    </span>
                                </th>
                                <th style={{ padding: '0.5rem 0.65rem', textAlign: 'right', borderLeft: '2px solid rgba(139,92,246,0.5)', color: '#7c3aed', fontWeight: 'bold' }}>
                                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                                        <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#7c3aed' }}></span>
                                        ION
                                    </span>
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {/* CAPACIDAD */}
                            <tr style={{ background: 'rgba(255,255,255,0.01)' }}>
                                <td style={{ padding: '0.45rem 0.65rem', fontWeight: 'bold', borderBottom: '1px solid var(--border)', color: 'var(--text-muted)' }}>
                                    CAPACIDAD
                                </td>
                                <td style={{ textAlign: 'right', padding: '0.45rem 0.65rem', borderBottom: '1px solid var(--border)', borderLeft: '2px solid rgba(245,158,11,0.3)', fontWeight: '600', color: 'var(--text-color, var(--text))' }}>{numFmt(matrixData.D.capacidad)}</td>
                                <td style={{ textAlign: 'right', padding: '0.45rem 0.65rem', borderBottom: '1px solid var(--border)', borderLeft: '2px solid rgba(16,185,129,0.3)', fontWeight: '600', color: 'var(--text-color, var(--text))' }}>{numFmt(matrixData.R.capacidad)}</td>
                                <td style={{ textAlign: 'right', padding: '0.45rem 0.65rem', borderBottom: '1px solid var(--border)', borderLeft: '2px solid rgba(239,68,68,0.3)', fontWeight: '600', color: 'var(--text-color, var(--text))' }}>{numFmt(matrixData.S.capacidad)}</td>
                                <td style={{ textAlign: 'right', padding: '0.45rem 0.65rem', borderBottom: '1px solid var(--border)', borderLeft: '2px solid rgba(139,92,246,0.3)', fontWeight: '600', color: 'var(--text-color, var(--text))' }}>{numFmt(matrixData.I.capacidad)}</td>
                            </tr>
                            {/* INVENTARIO */}
                            <tr style={{ background: 'rgba(56,189,248,0.08)' }}>
                                <td style={{ padding: '0.45rem 0.65rem', fontWeight: 'bold', borderBottom: '1px solid var(--border)', color: '#0284c7' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                                        <span>INVENTARIO</span>
                                        {metaInfo?.onOpenInventarioHistorial && metaInfo?.canRefresh !== false && (
                                            <button
                                                type="button"
                                                onClick={metaInfo.onOpenInventarioHistorial}
                                                title="Corroborar inventario del día anterior y días atrás"
                                                style={{
                                                    fontSize: '0.62rem',
                                                    fontWeight: 'bold',
                                                    padding: '0.1rem 0.38rem',
                                                    borderRadius: '4px',
                                                    border: '1px solid rgba(2, 132, 199, 0.4)',
                                                    background: 'rgba(14, 165, 233, 0.14)',
                                                    color: '#0284c7',
                                                    cursor: 'pointer',
                                                    display: 'inline-flex',
                                                    alignItems: 'center',
                                                    gap: '0.2rem'
                                                }}
                                            >
                                                <Calendar size={10} />
                                                <span>Ver días atrás</span>
                                            </button>
                                        )}
                                    </div>
                                </td>
                                <td style={{ textAlign: 'right', padding: '0.45rem 0.65rem', borderBottom: '1px solid var(--border)', borderLeft: '2px solid rgba(245,158,11,0.3)', fontWeight: 'bold', color: 'var(--text-color, var(--text))' }}>{numFmt(matrixData.D.inventario)}</td>
                                <td style={{ textAlign: 'right', padding: '0.45rem 0.65rem', borderBottom: '1px solid var(--border)', borderLeft: '2px solid rgba(16,185,129,0.3)', fontWeight: 'bold', color: 'var(--text-color, var(--text))' }}>{numFmt(matrixData.R.inventario)}</td>
                                <td style={{ textAlign: 'right', padding: '0.45rem 0.65rem', borderBottom: '1px solid var(--border)', borderLeft: '2px solid rgba(239,68,68,0.3)', fontWeight: 'bold', color: 'var(--text-color, var(--text))' }}>{numFmt(matrixData.S.inventario)}</td>
                                <td style={{ textAlign: 'right', padding: '0.45rem 0.65rem', borderBottom: '1px solid var(--border)', borderLeft: '2px solid rgba(139,92,246,0.3)', fontWeight: 'bold', color: 'var(--text-color, var(--text))' }}>{numFmt(matrixData.I.inventario)}</td>
                            </tr>
                            {/* FUERA DE VENTA (RESERVA) */}
                            <tr style={{ background: 'rgba(239,68,68,0.06)' }}>
                                <td style={{ padding: '0.45rem 0.65rem', fontWeight: 'bold', borderBottom: '1px solid var(--border)', color: '#dc2626' }}>
                                    FUERA DE VENTA
                                </td>
                                <td style={{ textAlign: 'right', padding: '0.45rem 0.65rem', borderBottom: '1px solid var(--border)', borderLeft: '2px solid rgba(245,158,11,0.3)', color: 'var(--text-color, var(--text))', fontWeight: '600' }}>{numFmt(matrixData.D.reserva)}</td>
                                <td style={{ textAlign: 'right', padding: '0.45rem 0.65rem', borderBottom: '1px solid var(--border)', borderLeft: '2px solid rgba(16,185,129,0.3)', color: 'var(--text-color, var(--text))', fontWeight: '600' }}>{numFmt(matrixData.R.reserva)}</td>
                                <td style={{ textAlign: 'right', padding: '0.45rem 0.65rem', borderBottom: '1px solid var(--border)', borderLeft: '2px solid rgba(239,68,68,0.3)', color: 'var(--text-color, var(--text))', fontWeight: '600' }}>{numFmt(matrixData.S.reserva)}</td>
                                <td style={{ textAlign: 'right', padding: '0.45rem 0.65rem', borderBottom: '1px solid var(--border)', borderLeft: '2px solid rgba(139,92,246,0.3)', color: 'var(--text-color, var(--text))', fontWeight: '600' }}>{numFmt(matrixData.I.reserva)}</td>
                            </tr>
                            {/* VENTA PROMEDIO */}
                            <tr style={{ background: 'rgba(168,85,247,0.06)' }}>
                                <td style={{ padding: '0.45rem 0.65rem', fontWeight: 'bold', borderBottom: '1px solid var(--border)', color: '#7c3aed' }}
                                    title={matrixData.meta ? `Promedio diario sobre ${matrixData.meta.dias_activos} días completos (${fmtDateArray(matrixData.meta.fecha_desde)} al ${fmtDateArray(matrixData.meta.fecha_hasta)})` : 'Promedio diario de los últimos 7 días completos'}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                                        <span>VENTA PROMEDIO</span>
                                        {matrixData.meta?.desglose_diario?.length > 0 && (
                                            <button
                                                type="button"
                                                onClick={() => setPromedioDetalleModal({ stationTitle, matrixData })}
                                                style={{
                                                    fontSize: '0.62rem',
                                                    fontWeight: 'bold',
                                                    padding: '0.1rem 0.35rem',
                                                    borderRadius: '4px',
                                                    border: '1px solid rgba(124, 58, 237, 0.35)',
                                                    background: 'rgba(124, 58, 237, 0.1)',
                                                    color: '#7c3aed',
                                                    cursor: 'pointer'
                                                }}
                                            >
                                                Ver suma
                                            </button>
                                        )}
                                    </div>
                                    {matrixData.meta?.fecha_desde && matrixData.meta?.fecha_hasta && (
                                        <div style={{ fontSize: '0.64rem', fontWeight: 'normal', color: 'var(--text-muted)' }}>
                                            {matrixData.meta.dias_activos}d: {fmtDateArray(matrixData.meta.fecha_desde).slice(0, 5)}–{fmtDateArray(matrixData.meta.fecha_hasta).slice(0, 5)}
                                        </div>
                                    )}
                                </td>
                                <td style={{ textAlign: 'right', padding: '0.45rem 0.65rem', borderBottom: '1px solid var(--border)', borderLeft: '2px solid rgba(245,158,11,0.3)', color: 'var(--text-color, var(--text))', fontWeight: '600' }}>{numFmt(matrixData.D.promedio)}</td>
                                <td style={{ textAlign: 'right', padding: '0.45rem 0.65rem', borderBottom: '1px solid var(--border)', borderLeft: '2px solid rgba(16,185,129,0.3)', color: 'var(--text-color, var(--text))', fontWeight: '600' }}>{numFmt(matrixData.R.promedio)}</td>
                                <td style={{ textAlign: 'right', padding: '0.45rem 0.65rem', borderBottom: '1px solid var(--border)', borderLeft: '2px solid rgba(239,68,68,0.3)', color: 'var(--text-color, var(--text))', fontWeight: '600' }}>{numFmt(matrixData.S.promedio)}</td>
                                <td style={{ textAlign: 'right', padding: '0.45rem 0.65rem', borderBottom: '1px solid var(--border)', borderLeft: '2px solid rgba(139,92,246,0.3)', color: 'var(--text-color, var(--text))', fontWeight: '600' }}>{numFmt(matrixData.I.promedio)}</td>
                            </tr>
                            {/* PROGRAMADOS */}
                            <tr style={{ background: isSecondary ? 'rgba(14,165,233,0.09)' : 'rgba(37,99,235,0.09)' }}>
                                <td style={{ padding: '0.45rem 0.65rem', fontWeight: 'bold', borderBottom: '1px solid var(--border)', color: themeColor }}>
                                    PROGRAMADOS
                                </td>
                                <td style={{ textAlign: 'right', padding: '0.45rem 0.65rem', fontWeight: 'bold', borderBottom: '1px solid var(--border)', borderLeft: '2px solid rgba(245,158,11,0.3)', color: themeColor }}>{numFmt(matrixData.D.programado)}</td>
                                <td style={{ textAlign: 'right', padding: '0.45rem 0.65rem', fontWeight: 'bold', borderBottom: '1px solid var(--border)', borderLeft: '2px solid rgba(16,185,129,0.3)', color: themeColor }}>{numFmt(matrixData.R.programado)}</td>
                                <td style={{ textAlign: 'right', padding: '0.45rem 0.65rem', fontWeight: 'bold', borderBottom: '1px solid var(--border)', borderLeft: '2px solid rgba(239,68,68,0.3)', color: themeColor }}>{numFmt(matrixData.S.programado)}</td>
                                <td style={{ textAlign: 'right', padding: '0.45rem 0.65rem', fontWeight: 'bold', borderBottom: '1px solid var(--border)', borderLeft: '2px solid rgba(139,92,246,0.3)', color: themeColor }}>{numFmt(matrixData.I.programado)}</td>
                            </tr>
                            {/* DURACION EN DIAS CON SEMAFORO */}
                            <tr style={{ background: 'var(--hover-bg, rgba(0,0,0,0.03))' }}>
                                <td style={{ padding: '0.45rem 0.65rem', fontWeight: 'bold', borderBottom: '1px solid var(--border)', color: 'var(--text-color, var(--text))' }}>
                                    DURACION EN DIAS
                                </td>
                                {['D', 'R', 'S', 'I'].map(t => {
                                    const m = matrixData[t];
                                    const borderLeft = t === 'D' ? '2px solid rgba(245,158,11,0.3)' : t === 'R' ? '2px solid rgba(16,185,129,0.3)' : t === 'S' ? '2px solid rgba(239,68,68,0.3)' : '2px solid rgba(139,92,246,0.3)';
                                    const badge = getDuracionBadge(m.duracionDias, m.capacidad);
                                    return (
                                        <td key={t} style={{ textAlign: 'center', padding: '0.45rem 0.65rem', borderBottom: '1px solid var(--border)', borderLeft }}>
                                            <div
                                                title={m.duracionDias > 0 ? `Duración exacta: ${m.duracionDias.toFixed(2)} días (visible: ${formatDurationDays(m.duracionDias)}) → Proyección aplicada: ${m.duracionDiasRedondeados ?? roundDurationDays(m.duracionDias)} día(s) (>= 0.6 sube al día siguiente)` : undefined}
                                                style={{
                                                display: 'inline-flex',
                                                justifyContent: 'center',
                                                alignItems: 'center',
                                                gap: '0.25rem',
                                                minWidth: '85px',
                                                padding: '0.2rem 0.45rem',
                                                background: badge.bg,
                                                borderRadius: '5px',
                                                border: badge.border,
                                                fontWeight: 'bold',
                                                fontSize: '0.85rem',
                                                color: badge.color
                                            }}>
                                                {formatDurationDays(m.duracionDias)}
                                                {m.duracionDias > 0 && (
                                                    <span style={{ fontSize: '0.7rem', opacity: 0.78, fontWeight: 600 }}>
                                                        ({m.duracionDiasRedondeados ?? roundDurationDays(m.duracionDias)}d)
                                                    </span>
                                                )}
                                            </div>
                                        </td>
                                    );
                                })}
                            </tr>
                            {/* DURACION EN FECHA */}
                            <tr>
                                <td style={{ padding: '0.45rem 0.65rem', fontWeight: 'bold', borderBottom: '1px solid var(--border)', color: 'var(--text-color, var(--text))' }}>
                                    DURACION EN FECHA
                                </td>
                                {['D', 'R', 'S', 'I'].map(t => {
                                    const m = matrixData[t];
                                    const borderLeft = t === 'D' ? '2px solid rgba(245,158,11,0.3)' : t === 'R' ? '2px solid rgba(16,185,129,0.3)' : t === 'S' ? '2px solid rgba(239,68,68,0.3)' : '2px solid rgba(139,92,246,0.3)';
                                    const hasVal = m.duracionDias > 0 && m.duracionFecha;
                                    const badge = getDuracionBadge(m.duracionDias, m.capacidad);
                                    const fechaTooltip = hasVal
                                        ? `Cubre ${m.duracionDiasRedondeados ?? roundDurationDays(m.duracionDias)} día(s): del ${fmtDateArray(m.duracionInicioFecha)} al ${fmtDateArray(m.duracionFecha)} (${m.duracionDiaCerrado ? 'a partir del día siguiente al cierre' : 'incluye el día en curso'})`
                                        : undefined;
                                    return (
                                        <td key={t} style={{ textAlign: 'center', padding: '0.45rem 0.65rem', borderBottom: '1px solid var(--border)', borderLeft }}>
                                            <div title={fechaTooltip} style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', alignItems: 'center' }}>
                                                <div style={{
                                                    minWidth: '85px',
                                                    minHeight: '24px',
                                                    padding: '0.2rem 0.35rem',
                                                    background: 'var(--bg-active, rgba(0,0,0,0.04))',
                                                    borderRadius: '4px',
                                                    border: '1px solid var(--border)',
                                                    fontSize: '0.75rem',
                                                    fontWeight: 'bold',
                                                    color: hasVal ? 'var(--text-color, var(--text))' : 'transparent',
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    justifyContent: 'center'
                                                }}>
                                                    {hasVal ? fmtDateArray(m.duracionFecha) : '\u00A0'}
                                                </div>
                                                <div style={{
                                                    minWidth: '85px',
                                                    minHeight: '22px',
                                                    padding: '0.15rem 0.35rem',
                                                    background: hasVal ? badge.bg : 'var(--bg-active, rgba(0,0,0,0.04))',
                                                    borderRadius: '4px',
                                                    border: hasVal ? badge.border : '1px solid var(--border)',
                                                    fontSize: '0.7rem',
                                                    fontWeight: 'bold',
                                                    color: hasVal ? badge.color : 'transparent',
                                                    letterSpacing: '0.03em',
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    justifyContent: 'center'
                                                }}>
                                                    {hasVal ? m.duracionDiaNom : '\u00A0'}
                                                </div>
                                            </div>
                                        </td>
                                    );
                                })}
                            </tr>
                            {/* NIVEL TANQUE */}
                            <tr style={{ background: 'rgba(255,255,255,0.02)' }}>
                                <td style={{ padding: '0.45rem 0.65rem', fontWeight: 'bold', borderBottom: '1px solid var(--border)', color: 'var(--text-color, var(--text))' }}>
                                    NIVEL TANQUE
                                </td>
                                {['D', 'R', 'S', 'I'].map(t => {
                                    const m = matrixData[t];
                                    const borderLeft = t === 'D' ? '2px solid rgba(245,158,11,0.3)' : t === 'R' ? '2px solid rgba(16,185,129,0.3)' : t === 'S' ? '2px solid rgba(239,68,68,0.3)' : '2px solid rgba(139,92,246,0.3)';
                                    const nBadge = getNivelBadge(m.nivelTanque, m.capacidad);
                                    return (
                                        <td key={t} style={{ textAlign: 'center', padding: '0.45rem 0.65rem', borderBottom: '1px solid var(--border)', borderLeft }}>
                                            <div style={{
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                gap: '0.35rem',
                                                minWidth: '85px',
                                                padding: '0.2rem 0.45rem',
                                                borderRadius: '5px',
                                                background: nBadge.bg,
                                                border: nBadge.border,
                                                color: nBadge.color,
                                                fontWeight: 'bold',
                                                fontSize: '0.8rem'
                                            }}>
                                                <span>{pctFmt(m.nivelTanque)}</span>
                                                {nBadge.label && (
                                                    <span style={{
                                                        fontSize: '0.62rem',
                                                        padding: '0.05rem 0.35rem',
                                                        borderRadius: '3px',
                                                        background: nBadge.label === 'Bajo' ? '#d97706' : '#dc2626',
                                                        color: '#fff',
                                                        fontWeight: 'bold'
                                                    }}>
                                                        {nBadge.label}
                                                    </span>
                                                )}
                                            </div>
                                        </td>
                                    );
                                })}
                            </tr>
                        </tbody>
                    </table>
                ) : (
                    <div style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                        No hay datos operativos disponibles para esta estación.
                    </div>
                )}
                {/* Mini Leyenda Operacional */}
                {showLegend && (
                    <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.75rem',
                        padding: '0.35rem 0.75rem',
                        fontSize: '0.7rem',
                        borderTop: '1px solid var(--border)',
                        background: 'var(--hover-bg, rgba(0,0,0,0.04))',
                        flexWrap: 'wrap'
                    }}>
                        <span style={{ color: 'var(--text-muted)', fontWeight: 'bold' }}>SEMÁFORO DÍAS:</span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', color: '#b91c1c', fontWeight: '600' }}>
                                <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: '#dc2626' }}></span>
                                &lt; 2 días (Crítico)
                            </span>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', color: '#b45309', fontWeight: '600' }}>
                                <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: '#d97706' }}></span>
                                2 - 4 días (Alerta)
                            </span>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', color: '#047857', fontWeight: '600' }}>
                                <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: '#059669' }}></span>
                                &gt; 4 días (Óptimo)
                            </span>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', color: '#b91c1c', fontWeight: '600' }}>
                                <span style={{ width: '7px', height: '7px', borderRadius: '2px', background: '#dc2626' }}></span>
                                &gt; 100% Nivel (Sobrellenado)
                            </span>
                        </div>
                    </div>
                )}
            </div>
        );
    };

    const limpiarFormulario = () => {
        setFechaPedido('');
        setSelectedTransporte('');
        setSelectedPipa('');
        setComp({ D: { val: '' }, R: { val: '' }, S: { val: '' }, I: { val: '' } });
        setEsCompartido(false);
        setSelectedEstacion2('');
        setComp2({ D: { val: '' }, R: { val: '' }, S: { val: '' }, I: { val: '' } });
        setPrevisualizar(true);
        setPedidoTemp({ id: null });
        setSuggestActive(false);
        setLastSuggestionPlan(null);
    };

    // Pre-poblar precios sugeridos desde últimos pedidos/quincena si el usuario no los editó manualmente
    const loadDefaultSuggestPrices = () => {
        const stationTitle = estaciones.find((e) => e.id_empresa === selectedEstacion)?.titulo || '';
        const derived = deriveDefaultFuelPrices({ preciosCombustible, portalOrders, stationTitle });
        setSuggestPrices({
            D: derived.D > 0 ? String(derived.D) : '',
            R: derived.R > 0 ? String(derived.R) : '',
            S: derived.S > 0 ? String(derived.S) : '',
            I: derived.I > 0 ? String(derived.I) : ''
        });
    };

    useEffect(() => {
        if (pricesTouchedRef.current) return;
        if (preciosCombustible.length > 0 || portalOrders.length > 0) {
            loadDefaultSuggestPrices();
        }
    }, [preciosCombustible, portalOrders, selectedEstacion]);

    // Costo total estimado en dólares del pedido actual (E1 + E2 si multiparada)
    const estimatedPipaCost = useMemo(() => {
        const pD = Number(suggestPrices.D || 0) || 0;
        const pR = Number(suggestPrices.R || 0) || 0;
        const pS = Number(suggestPrices.S || 0) || 0;
        const pI = Number(suggestPrices.I || 0) || 0;
        const gD = Number(comp.D.val || 0) + (esCompartido ? Number(comp2.D.val || 0) : 0);
        const gR = Number(comp.R.val || 0) + (esCompartido ? Number(comp2.R.val || 0) : 0);
        const gS = Number(comp.S.val || 0) + (esCompartido ? Number(comp2.S.val || 0) : 0);
        const gI = Number(comp.I.val || 0) + (esCompartido ? Number(comp2.I.val || 0) : 0);
        return Math.round(((gD * pD) + (gR * pR) + (gS * pS) + (gI * pI)) * 100) / 100;
    }, [suggestPrices, comp, comp2, esCompartido]);

    // Recupera matriz limpia (sin contar borrador en inputs cuando previsualizar=true)
    const buildBaselineMatrix = (mat, draftComp) => {
        if (!mat) return null;
        if (!previsualizar) return mat;
        const base = {};
        ['D', 'R', 'S', 'I'].forEach((type) => {
            const col = mat[type];
            if (!col) return;
            const draftVal = Number(draftComp?.[type]?.val || 0);
            base[type] = {
                ...col,
                programado: Math.max(0, Number(col.programado || 0) - draftVal)
            };
        });
        return base;
    };

    const lastRecalcKeyRef = useRef('');

    const runSuggestionForTanker = (targetPipaObj, { showToast = true } = {}) => {
        if (targetPipaObj?.id) {
            lastRecalcKeyRef.current = `${targetPipaObj.id}::${selectedEstacion}::${esCompartido}::${selectedEstacion2}`;
        }
        const baseE1 = buildBaselineMatrix(matrix, comp);
        const baseE2 = (esCompartido && selectedEstacion2) ? buildBaselineMatrix(matrix2, comp2) : null;
        if (!baseE1) {
            if (showToast) addToast('Faltan datos operacionales de la estación', 'error');
            return;
        }

        const result = calculateCompartmentSuggestion({
            tanker: targetPipaObj,
            matrixE1: baseE1,
            matrixE2: baseE2,
            esCompartido: Boolean(esCompartido && selectedEstacion2 && baseE2),
            pricesByFuel: suggestPrices,
            maxBudget: suggestMaxBudget,
            avoidOverflow
        });

        if (!result.ok) {
            setLastSuggestionPlan(result);
            if (showToast) {
                addToast(result.warningMessage || result.error || 'No fue posible asignar compartimientos con los límites actuales.', 'warning');
            }
            return;
        }

        setComp({
            D: { val: result.allocE1.D || '' },
            R: { val: result.allocE1.R || '' },
            S: { val: result.allocE1.S || '' },
            I: { val: result.allocE1.I || '' }
        });
        if (esCompartido && selectedEstacion2) {
            setComp2({
                D: { val: result.allocE2.D || '' },
                R: { val: result.allocE2.R || '' },
                S: { val: result.allocE2.S || '' },
                I: { val: result.allocE2.I || '' }
            });
        }
        setLastSuggestionPlan(result);
        setSuggestActive(true);

        if (showToast) {
            const costText = result.totalCost > 0 ? ` · Est. $${numFmt(result.totalCost)}` : '';
            addToast(`Sugerencia ordenada: Pipa [${targetPipaObj.code}] · ${numFmt(result.totalGallons)} Gal${costText}`, 'success');
        }
    };

    const autoSuggestPedido = ({ forceAutoPickTanker = false } = {}) => {
        if (!matrix || !pipasWithCap.length) {
            return addToast('Faltan datos maestros de pipas o matriz operacional', 'error');
        }

        const currentSelectedPipa = (!forceAutoPickTanker && selectedPipa)
            ? pipasWithCap.find((p) => String(p.id) === String(selectedPipa))
            : null;

        if (!selectedTransporte && !currentSelectedPipa) {
            return addToast('Por favor seleccione un Transportista o una Pipa primero', 'warning');
        }

        let targetPipa = currentSelectedPipa;
        if (!targetPipa) {
            const carrierPipas = pipasWithCap.filter((p) => p.carrier_id === Number(selectedTransporte));
            if (!carrierPipas.length) {
                return addToast('Este transportista no tiene pipas registradas', 'error');
            }
            const baseE1 = buildBaselineMatrix(matrix, comp);
            const activeTypes = ['D', 'R', 'S', 'I'].filter((t) => baseE1?.[t]?.capacidad > 0);
            const totalHeadroomE1 = activeTypes.reduce(
                (acc, t) => acc + Math.max(0, baseE1[t].capacidad - baseE1[t].inventario - baseE1[t].programado),
                0
            );
            const activePriceVals = activeTypes.map((t) => Number(suggestPrices[t] || 0)).filter((v) => v > 0);
            const avgUnitPrice = activePriceVals.length > 0
                ? activePriceVals.reduce((a, b) => a + b, 0) / activePriceVals.length
                : 0;

            targetPipa = suggestOptimalTanker({
                pipas: carrierPipas,
                totalNeededGal: totalHeadroomE1,
                maxBudget: suggestMaxBudget,
                avgUnitPrice
            });
            if (targetPipa) {
                setSelectedPipa(targetPipa.id);
            }
        }

        if (!targetPipa) {
            return addToast('No se encontró una pipa disponible para calcular la sugerencia.', 'warning');
        }

        setShowSuggestConfig(true);
        runSuggestionForTanker(targetPipa, { showToast: true });
    };

    // Recalcular automáticamente cuando el usuario cambie de Pipa con Sugerencia IA activa (ADM-0037)
    useEffect(() => {
        if (!suggestActive || !selectedPipa || !pipasWithCap.length) return;
        const key = `${selectedPipa}::${selectedEstacion}::${esCompartido}::${selectedEstacion2}`;
        if (lastRecalcKeyRef.current === key) return;
        const pipaObj = pipasWithCap.find((p) => String(p.id) === String(selectedPipa));
        if (!pipaObj) return;
        lastRecalcKeyRef.current = key;
        runSuggestionForTanker(pipaObj, { showToast: false });
    }, [selectedPipa, suggestActive, pipasWithCap, selectedEstacion, esCompartido, selectedEstacion2]);

    const handleLoadPlannedTripIntoForm = (trip) => {
        if (!trip) return;
        setSuggestActive(false);
        setEsCompartido(false);
        setSelectedEstacion2('');
        setComp2({ D: { val: '' }, R: { val: '' }, S: { val: '' }, I: { val: '' } });
        setPedidoTemp({ id: null });
        setSelectedEstacion(String(trip.stationId));
        setFechaPedido(trip.deliveryDate || fechaServidor || todayStr());
        if (trip.tanker?.carrier_id) {
            setSelectedTransporte(String(trip.tanker.carrier_id));
        }
        if (trip.tanker?.id) {
            setSelectedPipa(String(trip.tanker.id));
        }
        setComp({
            D: { val: trip.alloc?.D || '' },
            R: { val: trip.alloc?.R || '' },
            S: { val: trip.alloc?.S || '' },
            I: { val: trip.alloc?.I || '' }
        });
        setLastSuggestionPlan({
            ok: true,
            tanker: trip.tanker,
            tankerCapacity: trip.tanker?.totalCapacity || trip.totalGallons,
            totalGallons: trip.totalGallons,
            totalCost: trip.estimatedCost,
            allocE1: trip.alloc,
            allocE2: { D: 0, R: 0, S: 0, I: 0 },
            compartmentPlan: trip.compartmentPlan || []
        });
        setPrevisualizar(true);
        setActiveTab('programados');
        addToast(
            `Viaje cargado: ${trip.stationName} (${trip.deliveryLabelDM} · ${numFmt(trip.totalGallons)} gln · Pipa ${trip.tanker?.code || ''})`,
            'success'
        );
    };

    const parseNum = (val) => {
        const n = Number(val);
        return isNaN(n) ? 0 : n;
    };

    const handleGuardarPedido = async () => {
        if (!fechaPedido || !selectedTransporte || !selectedEstacion) return addToast('Faltan campos obligatorios', 'error');
        if (esCompartido && !selectedEstacion2) {
            return addToast('Debe seleccionar la estación con la cual se comparte el viaje', 'warning');
        }
        if (esCompartido && selectedEstacion === selectedEstacion2) {
            return addToast('La estación compañera debe ser diferente a la estación actual', 'warning');
        }

        const d1 = parseNum(comp.D.val);
        const r1 = parseNum(comp.R.val);
        const s1 = parseNum(comp.S.val);
        const i1 = parseNum(comp.I.val);
        const d2 = esCompartido ? parseNum(comp2.D.val) : 0;
        const r2 = esCompartido ? parseNum(comp2.R.val) : 0;
        const s2 = esCompartido ? parseNum(comp2.S.val) : 0;
        const i2 = esCompartido ? parseNum(comp2.I.val) : 0;

        if ((d1 + r1 + s1 + i1 + d2 + r2 + s2 + i2) <= 0) {
            return addToast('Debe ingresar al menos un galonaje a pedir', 'warning');
        }

        const partnerStation = esCompartido ? selectedEstacion2 : null;
        try {
            const res = await api.post('/operaciones/pedidos/agregar', {
                id_pedido: pedidoTemp.id,
                id_estacion: selectedEstacion,
                fecha: fechaPedido,
                id_transportista: selectedTransporte,
                diesel: d1,
                regular: r1,
                super: s1,
                iondiesel: i1,
                id_calibracion_diesel: selectedPipa || null,
                id_calibracion_regular: null,
                id_calibracion_super: null,
                id_calibracion_ion: null,
                es_compartido: esCompartido,
                id_estacion_compartida: esCompartido ? selectedEstacion2 : null,
                diesel_compartido: d2,
                regular_compartido: r2,
                super_compartido: s2,
                iondiesel_compartido: i2
            });
            addToast(res.data?.message || 'Pedido Guardado', 'success');
            limpiarFormulario();
            fetchOperationalData(selectedEstacion);
            if (partnerStation) {
                fetchOperationalData2(partnerStation);
            }
        } catch (e) {
            addToast(e.response?.data?.message || "Error agregando pedido", "error");
        }
    };

    const handleEliminarPedido = async (id) => {
        if (!await confirm("¿Anular Pedido?", { variant: 'danger' })) return;
        try {
            await api.delete(`/operaciones/pedidos/anular/${id}`);
            addToast("Pedido Anulado", "success");
            fetchOperationalData(selectedEstacion);
        } catch (e) {
            addToast(e.response?.data?.message || "Error al anular", "error");
        }
    };

    const executeConfirmTransaction = async () => {
        if (!confirmData.numero_pedido) return addToast('Ingrese el número de pedido', 'warning');
        try {
            await api.post('/operaciones/pedidos/confirmar', {
                id_pedido: pedidoTemp.id,
                numero: confirmData.numero_pedido,
                id_estacion: selectedEstacion,
                forma_pago: confirmData.forma_pago,
                costo_d: confirmData.costo_d, costo_r: confirmData.costo_r,
                costo_s: confirmData.costo_s, costo_i: confirmData.costo_i
            });
            addToast("Pedido Confirmado Exitosamente", "success");
            setShowConfirmModal(false);
            setConfirmData({ numero_pedido: '', forma_pago: '', costo_d: 0, costo_r: 0, costo_s: 0, costo_i: 0 });
            fetchOperationalData(selectedEstacion);
        } catch (e) {
            addToast(e.response?.data?.message || "Error en confirmación", "error");
        }
    };

    const renderEstadoBadge = (estado, razon) => {
        const est = (estado || '').toUpperCase();
        if (est === 'RETENIDO') {
            return (
                <span className="badge" title={razon || 'Retenido'} style={{ background: '#ef4444', color: '#fff', display: 'inline-flex', alignItems: 'center', gap: '0.25rem', padding: '0.2rem 0.5rem', borderRadius: '4px', fontSize: '0.72rem', fontWeight: 'bold' }}>
                    <AlertTriangle size={12} /> RETENIDO
                </span>
            );
        }
        if (est === 'LIBERADO') {
            return (
                <span className="badge" title={razon || 'Liberado'} style={{ background: '#10b981', color: '#fff', display: 'inline-flex', alignItems: 'center', gap: '0.25rem', padding: '0.2rem 0.5rem', borderRadius: '4px', fontSize: '0.72rem', fontWeight: 'bold' }}>
                    <CheckCircle size={12} /> LIBERADO
                </span>
            );
        }
        if (est === 'FACTURADO') {
            return (
                <span className="badge" title={razon || 'Facturado'} style={{ background: '#2563eb', color: '#fff', display: 'inline-flex', alignItems: 'center', gap: '0.25rem', padding: '0.2rem 0.5rem', borderRadius: '4px', fontSize: '0.72rem', fontWeight: 'bold' }}>
                    <FileText size={12} /> FACTURADO
                </span>
            );
        }
        return (
            <span className="badge" title={razon || estado} style={{ background: '#f59e0b', color: '#fff', padding: '0.2rem 0.5rem', borderRadius: '4px', fontSize: '0.72rem', fontWeight: 'bold' }}>
                {estado || 'EN PROCESO'}
            </span>
        );
    };

    const renderPagoBadge = (estadoPago, esConciliado) => {
        const ep = (estadoPago || '').toUpperCase();
        if (esConciliado) {
            return (
                <span className="badge" style={{ background: '#059669', color: '#fff', display: 'inline-flex', alignItems: 'center', gap: '0.25rem', padding: '0.2rem 0.5rem', borderRadius: '4px', fontSize: '0.72rem', fontWeight: 'bold' }}>
                    <CheckCircle2 size={12} /> CONCILIADO
                </span>
            );
        }
        if (ep === 'PAGADO') {
            return (
                <span className="badge" style={{ background: '#0284c7', color: '#fff', display: 'inline-flex', alignItems: 'center', gap: '0.25rem', padding: '0.2rem 0.5rem', borderRadius: '4px', fontSize: '0.72rem', fontWeight: 'bold' }}>
                    <CreditCard size={12} /> PAGADO
                </span>
            );
        }
        if (ep === 'PARCIAL') {
            return (
                <span className="badge" style={{ background: '#d97706', color: '#fff', padding: '0.2rem 0.5rem', borderRadius: '4px', fontSize: '0.72rem', fontWeight: 'bold' }}>
                    PARCIAL
                </span>
            );
        }
        return (
            <span className="badge" style={{ background: 'rgba(239,68,68,0.15)', color: '#ef4444', border: '1px solid rgba(239,68,68,0.3)', padding: '0.2rem 0.5rem', borderRadius: '4px', fontSize: '0.72rem', fontWeight: 'bold' }}>
                PENDIENTE
            </span>
        );
    };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {/* Header Principal */}
            <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.5rem' }}>
                <div>
                    <h1 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '1.25rem', margin: 0, fontWeight: 'bold' }}>
                        <ColorIcon icon="fuel" size={26} /> Operaciones: Pedidos de Combustible
                    </h1>
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                        Gestión de pedidos programados por estación, integración en vivo con portal de mayorista, costos quincenales y conciliación bancaria
                    </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                    <button
                        onClick={handleSyncPortal}
                        disabled={isSyncingPortal}
                        className="btn-primary"
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.825rem', height: '36px', padding: '0 1rem', fontWeight: 'bold', background: '#2563eb' }}
                        title="Sincronizar pedidos, estados y precios con portal Energy-Latam"
                    >
                        <RefreshCw size={15} className={isSyncingPortal ? 'spin' : ''} />
                        {isSyncingPortal ? 'Sincronizando Portal...' : 'Actualizar Portal'}
                    </button>
                </div>
            </div>

            {/* Account Status / KPI Banner */}
            <div className="card glass pedidos-kpi-grid" style={{ padding: '0.85rem 1rem', borderLeft: '4px solid var(--primary)' }}>
                <div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 'bold', textTransform: 'uppercase' }}>Cuenta Portal Puma</div>
                    <div style={{ fontSize: '0.95rem', fontWeight: 'bold', color: 'var(--text)' }}>{portalResumen.cuenta_nombre || 'RAUL SOSA CASTELLANOS'}</div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>ID #{portalResumen.cuenta_numero || '3409396'}</div>
                </div>

                <div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 'bold', textTransform: 'uppercase' }}>Fondos Disponibles</div>
                    <div style={{ fontSize: '1.2rem', fontWeight: 'bold', color: '#10b981' }}>${numFmt(portalResumen.saldo_disponible)}</div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{portalResumen.porcentaje_disponible || 32}% línea libre</div>
                </div>

                <div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 'bold', textTransform: 'uppercase' }}>Límite de Crédito</div>
                    <div style={{ fontSize: '1.2rem', fontWeight: 'bold', color: 'var(--primary)' }}>${numFmt(portalResumen.limite_credito)}</div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Condición: 30 Días Crédito</div>
                </div>

                <div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 'bold', textTransform: 'uppercase' }}>Última Sincronización</div>
                    <div style={{ fontSize: '0.85rem', fontWeight: 'bold', color: 'var(--text)', display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                        <Clock size={14} color="var(--primary)" />
                        <span>{portalResumen.ultima_sincronizacion ? fmtDateTime(portalResumen.ultima_sincronizacion, portalResumen.ultima_sincronizacion_hora, portalResumen.ultima_sincronizacion_fecha) : 'Hoy (Activo)'}</span>
                    </div>
                    <div style={{ fontSize: '0.7rem', color: '#10b981', display: 'flex', alignItems: 'center', gap: '0.35rem', marginTop: '2px' }} title="Sincronización automática continua activa">
                        <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#10b981', display: 'inline-block' }}></span>
                        Sincronización automática activa
                    </div>
                </div>
            </div>

            {/* Navigation Tabs */}
            <div className="pedidos-tabs-bar">
                <button
                    onClick={() => setActiveTab('portal')}
                    className="pedidos-tab-btn"
                    style={{
                        background: activeTab === 'portal' ? 'var(--primary)' : 'transparent',
                        color: activeTab === 'portal' ? '#fff' : 'var(--text-muted)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.45rem'
                    }}
                >
                    <ColorIcon icon="fluent-color:globe-24" size={17} /> Portal Puma ({portalOrders.length}{portalTotal > portalOrders.length ? `/${portalTotal}` : ''})
                </button>

                <button
                    onClick={() => setActiveTab('programados')}
                    className="pedidos-tab-btn"
                    style={{
                        background: activeTab === 'programados' ? 'var(--primary)' : 'transparent',
                        color: activeTab === 'programados' ? '#fff' : 'var(--text-muted)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.45rem'
                    }}
                >
                    <ColorIcon icon="tanker" size={17} /> Pedidos Programados & Despacho
                </button>

                <button
                    onClick={() => setActiveTab('planificador')}
                    className="pedidos-tab-btn"
                    style={{
                        background: activeTab === 'planificador' ? 'var(--primary)' : 'transparent',
                        color: activeTab === 'planificador' ? '#fff' : 'var(--text-muted)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.45rem'
                    }}
                >
                    <ColorIcon icon="sparkles" size={17} /> Planificador IA (Semana / Mes)
                </button>

                <button
                    onClick={() => setActiveTab('precios')}
                    className="pedidos-tab-btn"
                    style={{
                        background: activeTab === 'precios' ? 'var(--primary)' : 'transparent',
                        color: activeTab === 'precios' ? '#fff' : 'var(--text-muted)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.45rem'
                    }}
                >
                    <ColorIcon icon="fluent-emoji-flat:label" size={17} /> Precios Quincenales
                </button>

                <button
                    onClick={() => setActiveTab('conciliacion')}
                    className="pedidos-tab-btn"
                    style={{
                        background: activeTab === 'conciliacion' ? 'var(--primary)' : 'transparent',
                        color: activeTab === 'conciliacion' ? '#fff' : 'var(--text-muted)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.45rem'
                    }}
                >
                    <ColorIcon icon="bank" size={17} /> Pagos & Conciliación
                </button>
            </div>

            {/* TAB 1: PORTAL ENERGY-LATAM ORDERS */}
            {activeTab === 'portal' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                    {/* Filters Toolbar */}
                    <div className="card glass pedidos-filter-toolbar" style={{ padding: '0.85rem 1rem', display: 'flex', gap: '0.65rem', alignItems: 'center', flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', minWidth: '150px', flex: '1 1 200px' }}>
                            <label style={{ fontSize: '0.75rem', fontWeight: 'bold' }}>Estación:</label>
                            <select
                                value={filterEstacion}
                                onChange={e => setFilterEstacion(e.target.value)}
                                style={{ flex: 1, height: '36px', fontSize: '0.8rem', padding: '0 0.5rem', borderRadius: '4px', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)' }}
                            >
                                <option value="">-- Todas las Estaciones --</option>
                                {estaciones.map(e => (
                                    <option key={e.id_empresa} value={e.id_empresa || e.titulo}>{e.titulo}</option>
                                ))}
                            </select>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', minWidth: '120px', flex: '1 1 120px' }}>
                            <label style={{ fontSize: '0.75rem', fontWeight: 'bold' }}>Estado:</label>
                            <select
                                value={filterEstado}
                                onChange={e => setFilterEstado(e.target.value)}
                                style={{ flex: 1, height: '36px', fontSize: '0.8rem', padding: '0 0.5rem', borderRadius: '4px', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)' }}
                            >
                                <option value="">Todos</option>
                                <option value="RETENIDO">RETENIDO</option>
                                <option value="LIBERADO">LIBERADO</option>
                                <option value="FACTURADO">FACTURADO</option>
                                <option value="EN_PROCESO">EN PROCESO</option>
                                <option value="CANCELADO">CANCELADO</option>
                            </select>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', minWidth: '120px', flex: '1 1 120px' }}>
                            <label style={{ fontSize: '0.75rem', fontWeight: 'bold' }}>Tipo:</label>
                            <select
                                value={filterTipo}
                                onChange={e => setFilterTipo(e.target.value)}
                                style={{ flex: 1, height: '36px', fontSize: '0.8rem', padding: '0 0.5rem', borderRadius: '4px', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)' }}
                            >
                                <option value="">Todos</option>
                                <option value="Bulk">Bulk (Combustible)</option>
                                <option value="Packaged">Packaged (Lubricantes)</option>
                            </select>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', minWidth: '120px', flex: '1 1 120px' }}>
                            <label style={{ fontSize: '0.75rem', fontWeight: 'bold' }}>Pago:</label>
                            <select
                                value={filterEstadoPago}
                                onChange={e => setFilterEstadoPago(e.target.value)}
                                style={{ flex: 1, height: '36px', fontSize: '0.8rem', padding: '0 0.5rem', borderRadius: '4px', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)' }}
                            >
                                <option value="">Todos</option>
                                <option value="PENDIENTE">PENDIENTE</option>
                                <option value="PAGADO">PAGADO</option>
                                <option value="CONCILIADO">CONCILIADO</option>
                            </select>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', minWidth: '180px', flex: '2 1 220px' }}>
                            <input
                                type="text"
                                placeholder="Buscar por # orden, factura, estación..."
                                value={filterSearch}
                                onChange={e => setFilterSearch(e.target.value)}
                                style={{ width: '100%', height: '36px', fontSize: '0.8rem', padding: '0 0.75rem', borderRadius: '4px', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)' }}
                            />
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', minWidth: '130px', flex: '1 1 130px' }}>
                            <label style={{ fontSize: '0.75rem', fontWeight: 'bold' }}>Mostrar:</label>
                            <select
                                value={portalLimit}
                                onChange={e => {
                                    const val = e.target.value === 'all' ? 'all' : Number(e.target.value);
                                    setPortalLimit(val);
                                    fetchPortalOrders(true, val);
                                }}
                                style={{ flex: 1, height: '36px', fontSize: '0.8rem', padding: '0 0.5rem', borderRadius: '4px', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)' }}
                                title="Límite inicial de pedidos a consultar para evitar sobrecarga del sistema"
                            >
                                <option value={10}>10 pedidos</option>
                                <option value={20}>20 pedidos</option>
                                <option value={50}>50 pedidos</option>
                                <option value="all">Todos</option>
                            </select>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', flex: '1 1 auto', justifyContent: 'flex-end' }}>
                            {(filterEstacion || filterEstado || filterTipo || filterEstadoPago || filterSearch) && (
                                <button
                                    onClick={() => {
                                        setFilterEstacion('');
                                        setFilterEstado('');
                                        setFilterTipo('');
                                        setFilterEstadoPago('');
                                        setFilterSearch('');
                                    }}
                                    className="btn-secondary"
                                    style={{ height: '36px', padding: '0 0.75rem', fontSize: '0.75rem', flex: '1 1 auto' }}
                                >
                                    Limpiar
                                </button>
                            )}

                            <button
                                onClick={handleOpenDiagnosticoPortal}
                                className="btn-secondary"
                                style={{ height: '36px', padding: '0 0.85rem', fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.35rem', flex: '1 1 auto', justifyContent: 'center' }}
                                title="Diagnóstico de conexión y estado del Portal Puma Energy-Latam"
                            >
                                <Activity size={13} />
                                Diagnóstico Portal
                            </button>

                            <button
                                onClick={handleSyncPortal}
                                disabled={isSyncingPortal}
                                className="btn-primary"
                                style={{ height: '36px', padding: '0 0.85rem', fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.35rem', flex: '1 1 auto', justifyContent: 'center' }}
                                title="Conectar y sincronizar con el portal Puma Energy-Latam"
                            >
                                <RefreshCw size={13} className={isSyncingPortal ? 'spin' : ''} />
                                {isSyncingPortal ? 'Sincronizando...' : 'Sincronizar Puma'}
                            </button>
                        </div>
                    </div>

                    {/* Orders Table */}
                    <div className="card glass table-responsive" style={{ padding: 0 }}>
                        <table style={{ width: '100%', fontSize: '0.8rem', borderCollapse: 'collapse', minWidth: '1100px' }}>
                            <thead>
                                <tr style={{ background: 'var(--bg-color)', borderBottom: '2px solid var(--border)' }}>
                                    {[
                                        { key: 'numero_orden', label: 'ORDEN PORTAL', align: 'left' },
                                        { key: 'fecha_pedido', label: 'FECHA SOLICITUD', align: 'left' },
                                        { key: 'estacion_nombre', label: 'ESTACIÓN DESTINO', align: 'left' },
                                        { key: 'tipo_producto', label: 'PRODUCTO / COSTOS', align: 'left' },
                                        { key: 'monto_total', label: 'TOTAL ($)', align: 'right' },
                                        { key: 'estado', label: 'ESTADO PORTAL', align: 'center' },
                                        { key: 'razon_estado', label: 'RAZÓN DEL ESTADO', align: 'left' },
                                        { key: 'estado_pago', label: 'PAGO & MÉTODO', align: 'center' }
                                    ].map(col => (
                                        <th
                                            key={col.key}
                                            onClick={() => handlePortalSort(col.key)}
                                            title={`Ordenar por ${col.label}`}
                                            style={{
                                                padding: '0.5rem 0.6rem',
                                                textAlign: col.align,
                                                fontSize: '0.74rem',
                                                textTransform: 'uppercase',
                                                letterSpacing: '0.03em',
                                                cursor: 'pointer',
                                                userSelect: 'none'
                                            }}
                                        >
                                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                                                <span>{col.label}</span>
                                                {renderSortIndicator(portalSort, col.key)}
                                            </div>
                                        </th>
                                    ))}
                                    <th style={{ padding: '0.5rem 0.6rem', textAlign: 'center', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em' }}>ACCIONES</th>
                                </tr>
                            </thead>
                            <tbody>
                                {sortedPortalOrders.map(o => (
                                    <tr key={o.id || o.numero_orden} style={{ borderBottom: '1px solid var(--border)' }}>
                                        {/* Orden # */}
                                        <td style={{ padding: '0.5rem 0.6rem' }}>
                                            <div style={{ fontWeight: 'bold', color: 'var(--primary)', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                                                #{o.numero_orden}
                                            </div>
                                            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                                                {o.tipo_producto || 'Bulk'} • {o.tipo_entrega || 'Ex-Rack'}
                                            </div>
                                            {o.factura_numero && (
                                                <div style={{ fontSize: '0.68rem', color: '#2563eb', fontWeight: 'bold' }}>
                                                    Fac: {o.factura_numero}
                                                </div>
                                            )}
                                        </td>

                                        {/* Fecha */}
                                        <td style={{ padding: '0.5rem 0.6rem', whiteSpace: 'nowrap' }}>
                                            <div style={{ fontWeight: 'bold' }}>{fmtDateArray(o.fecha_pedido)}</div>
                                            {o.fecha_solicitada && (
                                                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                                                    Entrega: {fmtDateArray(o.fecha_solicitada)}
                                                </div>
                                            )}
                                        </td>

                                        {/* Estacion */}
                                        <td style={{ padding: '0.5rem 0.6rem' }}>
                                            <span style={{ fontWeight: 'bold' }}>{o.estacion_nombre}</span>
                                            {o.id_estacion && (
                                                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', display: 'block' }}>
                                                    Estación #{o.id_estacion}
                                                </span>
                                            )}
                                        </td>

                                        {/* Producto / Costos */}
                                        <td style={{ padding: '0.5rem 0.6rem' }}>
                                            {o.tipo_producto === 'Bulk' || (o.galones_diesel > 0 || o.galones_regular > 0 || o.galones_super > 0 || o.galones_ion > 0) ? (
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem', fontSize: '0.72rem' }}>
                                                    {o.galones_diesel > 0 && <span><b>Diesel:</b> {numFmt(o.galones_diesel)} gal @ ${numFmt4(o.costo_diesel)}</span>}
                                                    {o.galones_regular > 0 && <span><b>Regular:</b> {numFmt(o.galones_regular)} gal @ ${numFmt4(o.costo_regular)}</span>}
                                                    {o.galones_super > 0 && <span><b>Super:</b> {numFmt(o.galones_super)} gal @ ${numFmt4(o.costo_super)}</span>}
                                                    {o.galones_ion > 0 && <span><b>IonDiesel:</b> {numFmt(o.galones_ion)} gal @ ${numFmt4(o.costo_ion)}</span>}
                                                    {o.costo_diesel > 0 && (!o.galones_diesel && !o.galones_regular) && (
                                                        <span style={{ color: 'var(--text-muted)' }}>Costos: D ${numFmt4(o.costo_diesel)} | R ${numFmt4(o.costo_regular)} | S ${numFmt4(o.costo_super)}</span>
                                                    )}
                                                </div>
                                            ) : (
                                                <div style={{ fontSize: '0.72rem' }}>
                                                    <span style={{ fontWeight: 'bold' }}>Lubricantes / Packaged</span>
                                                    <button onClick={() => openDetalle(o)} style={{ background: 'none', border: 'none', color: 'var(--primary)', cursor: 'pointer', padding: 0, marginLeft: '0.3rem', textDecoration: 'underline' }}>
                                                        ver items
                                                    </button>
                                                </div>
                                            )}
                                        </td>

                                        {/* Total */}
                                        <td style={{ padding: '0.5rem 0.6rem', textAlign: 'right', fontWeight: 'bold', fontSize: '0.85rem' }}>
                                            ${numFmt(o.monto_total)}
                                            {o.factura_saldo_pendiente > 0 && (
                                                <div style={{ fontSize: '0.68rem', color: '#ef4444' }}>
                                                    Saldo: ${numFmt(o.factura_saldo_pendiente)}
                                                </div>
                                            )}
                                        </td>

                                        {/* Estado Portal */}
                                        <td style={{ padding: '0.5rem 0.6rem', textAlign: 'center' }}>
                                            {renderEstadoBadge(o.estado, o.razon_estado)}
                                        </td>

                                        {/* Razón Estado */}
                                        <td style={{ padding: '0.5rem 0.6rem', maxWidth: '240px' }}>
                                            <div style={{ fontSize: '0.72rem', color: o.estado === 'RETENIDO' ? '#ef4444' : 'var(--text-muted)', fontWeight: o.estado === 'RETENIDO' ? 'bold' : 'normal' }}>
                                                {o.razon_estado || (o.estado === 'RETENIDO' ? 'Retenido por verificación de límite de crédito' : 'Procesado conforme')}
                                            </div>
                                        </td>

                                        {/* Pago & Conciliación */}
                                        <td style={{ padding: '0.5rem 0.6rem', textAlign: 'center' }}>
                                            {renderPagoBadge(o.estado_pago, o.es_conciliado)}
                                            <div style={{ marginTop: '0.25rem', display: 'flex', flexDirection: 'column', gap: '0.2rem', alignItems: 'center' }}>
                                                <select
                                                    value={o.tipo_pago || 'Transferencia'}
                                                    disabled={inlineSavingOrderNum === o.numero_orden}
                                                    onChange={e => handleInlinePortalMetodoPago(o, e.target.value)}
                                                    title="Cambiar método de pago en esta misma pantalla"
                                                    style={{
                                                        height: '24px',
                                                        fontSize: '0.68rem',
                                                        padding: '0 0.35rem',
                                                        borderRadius: '4px',
                                                        border: '1px solid var(--border)',
                                                        background: 'var(--bg-color)',
                                                        color: 'var(--text-color)',
                                                        cursor: 'pointer'
                                                    }}
                                                >
                                                    <option value="Transferencia">Transferencia</option>
                                                    <option value="Cheque">Cheque</option>
                                                    <option value="Efectivo">Efectivo</option>
                                                    <option value="Tarjeta">Tarjeta</option>
                                                    <option value="Crédito Directo">Crédito Directo</option>
                                                </select>
                                                {o.cuenta_numero && (
                                                    <div style={{ fontSize: '0.66rem', color: 'var(--text-muted)' }}>
                                                        {o.banco_nombre} ({o.cuenta_numero})
                                                    </div>
                                                )}
                                            </div>
                                        </td>

                                        {/* Acciones */}
                                        <td style={{ padding: '0.5rem 0.6rem', textAlign: 'center' }}>
                                            <div style={{ display: 'inline-flex', gap: '0.3rem', alignItems: 'center' }}>
                                                <button
                                                    onClick={() => handleSyncSingleOrder(o.numero_orden)}
                                                    disabled={syncingOrderNum === o.numero_orden}
                                                    className="btn-secondary"
                                                    style={{ padding: '3px 7px', fontSize: '0.7rem' }}
                                                    title="Actualizar estado de esta orden desde el portal"
                                                >
                                                    <RefreshCw size={12} className={syncingOrderNum === o.numero_orden ? 'spin' : ''} />
                                                </button>

                                                <button
                                                    onClick={() => openVincularPago(o)}
                                                    className="btn-primary"
                                                    style={{ padding: '3px 8px', fontSize: '0.7rem', display: 'inline-flex', alignItems: 'center', gap: '0.25rem', background: o.estado_pago === 'PAGADO' ? '#059669' : '#2563eb' }}
                                                    title="Vincular pago a cuenta bancaria y alistar para conciliación"
                                                >
                                                    <CreditCard size={12} /> {o.estado_pago === 'PAGADO' ? 'Pago' : 'Pagar'}
                                                </button>

                                                <button
                                                    onClick={() => openAjustarCostos(o)}
                                                    className="btn-secondary"
                                                    style={{ padding: '3px 7px', fontSize: '0.7rem' }}
                                                    title="Ajustar costos de combustible de la quincena"
                                                >
                                                    <Sliders size={12} />
                                                </button>

                                                <button
                                                    onClick={() => openDetalle(o)}
                                                    className="btn-secondary"
                                                    style={{ padding: '3px 7px', fontSize: '0.7rem' }}
                                                    title="Ver detalle completo de la orden"
                                                >
                                                    <Eye size={12} />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}

                                {isPortalLoading ? (
                                    <tr>
                                        <td colSpan="9" style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--text-muted)' }}>
                                            <div className="spinner" style={{ width: '24px', height: '24px', border: '3px solid var(--primary)', borderRightColor: 'transparent', borderRadius: '50%', animation: 'spin 1s linear infinite', margin: '0 auto 0.75rem auto' }}></div>
                                            Cargando pedidos del portal...
                                        </td>
                                    </tr>
                                ) : portalOrders.length === 0 ? (
                                    <tr>
                                        <td colSpan="9" style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                                            No se encontraron pedidos en el portal con los filtros aplicados.
                                            <div style={{ marginTop: '0.5rem' }}>
                                                <button onClick={handleSyncPortal} className="btn-primary" style={{ fontSize: '0.75rem', padding: '0.35rem 0.75rem' }}>
                                                    Sincronizar ahora con el portal
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ) : null}

                                {/* Sentinel invisible para activación de scroll progresivo */}
                                <tr ref={portalSentinelRef} style={{ height: '1px' }}>
                                    <td colSpan="9" style={{ padding: 0, border: 'none', height: '1px' }} />
                                </tr>
                            </tbody>
                        </table>

                        {/* Barra inferior de estado y control progresivo de transacciones */}
                        {portalOrders.length > 0 && (
                            <div style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                padding: '0.65rem 1rem',
                                background: 'var(--card-bg, rgba(255,255,255,0.02))',
                                borderTop: '1px solid var(--border)',
                                fontSize: '0.78rem',
                                color: 'var(--text-muted)',
                                flexWrap: 'wrap',
                                gap: '0.5rem'
                            }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                                    <span>Mostrando <strong style={{ color: 'var(--text)' }}>{portalOrders.length}</strong> de <strong style={{ color: 'var(--text)' }}>{portalTotal}</strong> transacciones</span>
                                    {portalLimit !== 'all' && portalOrders.length < portalTotal && (
                                        <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', background: 'rgba(0,0,0,0.1)', padding: '2px 6px', borderRadius: '4px' }}>
                                            Consultando de {portalLimit} en {portalLimit} al desplazarse hacia abajo
                                        </span>
                                    )}
                                </div>

                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                                    {isLoadingMorePortal && (
                                        <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', color: 'var(--primary)', fontWeight: 'bold' }}>
                                            <div className="spinner" style={{ width: '14px', height: '14px', border: '2px solid var(--primary)', borderRightColor: 'transparent', borderRadius: '50%', animation: 'spin 1s linear infinite' }}></div>
                                            Consultando más transacciones...
                                        </span>
                                    )}

                                    {hasMorePortal && !isLoadingMorePortal && (
                                        <button
                                            onClick={() => fetchPortalOrders(false)}
                                            className="btn-secondary"
                                            style={{
                                                height: '32px',
                                                fontSize: '0.75rem',
                                                padding: '0 0.85rem',
                                                display: 'flex',
                                                alignItems: 'center',
                                                gap: '0.35rem'
                                            }}
                                        >
                                            <RefreshCw size={12} /> Cargar {portalLimit === 'all' ? 'restantes' : `${portalLimit} más`}
                                        </button>
                                    )}

                                    {!hasMorePortal && (
                                        <span style={{ color: '#10b981', display: 'flex', alignItems: 'center', gap: '0.3rem', fontWeight: '500' }}>
                                            <CheckCircle size={14} /> Todas las transacciones disponibles han sido consultadas
                                        </span>
                                    )}
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* TAB 2B: PLANIFICADOR IA SEMANAL / MENSUAL DE PIPAS */}
            {activeTab === 'planificador' && (
                <PlanificadorPipasPanel
                    pipasWithCap={pipasWithCap}
                    transportistas={transportistas}
                    portalOrders={portalOrders}
                    preciosCombustible={preciosCombustible}
                    initialStation="TODAS"
                    onLoadTripIntoForm={handleLoadPlannedTripIntoForm}
                    onTripScheduled={(trip) => {
                        if (selectedEstacion && String(selectedEstacion) === String(trip?.stationId)) {
                            fetchOperationalData(selectedEstacion);
                        }
                    }}
                />
            )}

            {/* TAB 2: PEDIDOS PROGRAMADOS & DESPACHO (MATRIZ EXISTENTE) */}
            {activeTab === 'programados' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                    {/* Top Toolbar */}
                    <div className="card glass" style={{ padding: '0.75rem 1rem', display: 'flex', gap: '1rem', alignItems: 'center', flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flex: 1, minWidth: '220px' }}>
                            <label style={{ fontSize: '0.8rem', fontWeight: 'bold' }}>ESTACION</label>
                            <select value={selectedEstacion} onChange={e => { setSelectedEstacion(e.target.value); limpiarFormulario(); }} disabled={isLoading}
                                style={{ padding: '0.4rem', borderRadius: '4px', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)', width: '100%', height: '36px' }}>
                                <option value="" style={{ background: '#1e293b', color: 'white' }}>-- Seleccione Estación --</option>
                                {estaciones.map(e => <option key={e.id_empresa} value={e.id_empresa} style={{ background: '#1e293b', color: 'white' }}>{e.titulo}</option>)}
                            </select>
                        </div>

                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                            <div
                                title={datosMeta.fechaCierreLabel && datosMeta.fechaCierreLabel !== datosMeta.fechaHoraLabel
                                    ? `Últ. actualización: ${datosMeta.fechaHoraLabel} | Cierre de turno: ${datosMeta.fechaCierreLabel}`
                                    : 'Fecha y hora de los últimos datos operacionales cargados'}
                                style={{
                                    background: 'var(--primary)',
                                    color: 'white',
                                    padding: '0.4rem 0.9rem',
                                    borderRadius: '4px',
                                    fontSize: '0.8rem',
                                    fontWeight: 'bold',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '0.4rem',
                                    height: '36px'
                                }}
                            >
                                <Clock size={14} />
                                <span>
                                    {(() => {
                                        const shiftFmt = fmtDateArray(fechaConsulta);
                                        const lblDate = datosMeta.fechaHoraLabel ? String(datosMeta.fechaHoraLabel).split('•')[0].trim() : '';
                                        const turnoTag = turnoConsulta ? ` (T${turnoConsulta})` : '';
                                        if (datosMeta.fechaHoraLabel && shiftFmt && lblDate && shiftFmt !== lblDate) {
                                            return `DATOS AL DIA: ${shiftFmt}${turnoTag} · Act. ${datosMeta.fechaHoraLabel}`;
                                        }
                                        return `DATOS AL DIA: ${datosMeta.fechaHoraLabel || shiftFmt}${turnoTag}`;
                                    })()}
                                </span>
                            </div>
                            <button
                                type="button"
                                onClick={() => {
                                    if (selectedEstacion) {
                                        fetchOperationalData(selectedEstacion, fechaServidor || todayStr(), { forceFreshServerDate: true, showSuccessToast: true });
                                    }
                                    if (esCompartido && selectedEstacion2) {
                                        fetchOperationalData2(selectedEstacion2, fechaServidor || todayStr(), { showSuccessToast: false });
                                    }
                                }}
                                disabled={isLoading || !selectedEstacion}
                                className="btn-secondary"
                                title="Actualizar datos operacionales de la estación"
                                style={{
                                    height: '36px',
                                    padding: '0 0.85rem',
                                    fontSize: '0.8rem',
                                    fontWeight: 600,
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '0.4rem',
                                    cursor: (isLoading || !selectedEstacion) ? 'not-allowed' : 'pointer'
                                }}
                            >
                                <RefreshCw size={14} style={{ animation: isLoading ? 'spin 1s linear infinite' : 'none' }} />
                                <span>{isLoading ? 'Actualizando...' : 'Actualizar'}</span>
                            </button>
                        </div>

                        {isLoading && <span style={{ color: 'var(--primary)', fontSize: '0.85rem', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <div className="spinner" style={{ width: '16px', height: '16px', border: '2px solid var(--primary)', borderRightColor: 'transparent', borderRadius: '50%', animation: 'spin 1s linear infinite' }}></div>
                            Sincronizando Módulos...
                        </span>}
                    </div>

                    <div className="pedidos-grid" style={{ opacity: isLoading ? 0.5 : 1 }}>
                        {/* Formulario */}
                        <div className="card glass" style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', padding: '1rem' }}>
                            <h3 style={{ margin: 0, fontSize: '0.9rem', color: 'var(--primary)', textAlign: 'center', borderBottom: '1px solid var(--primary)', paddingBottom: '0.5rem' }}>
                                OPERACIONES PARA AGREGAR PEDIDO
                            </h3>

                            <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', margin: '0.35rem 0', flexWrap: 'wrap' }}>
                                <button
                                    type="button"
                                    onClick={() => autoSuggestPedido({ forceAutoPickTanker: false })}
                                    className="btn-success"
                                    style={{
                                        flex: '1 1 180px',
                                        height: '36px',
                                        padding: '0 0.75rem',
                                        fontWeight: 'bold',
                                        fontSize: '0.82rem',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        gap: '0.45rem',
                                        backgroundColor: '#10b981',
                                        color: '#fff'
                                    }}
                                    title={selectedPipa ? 'Calcular distribución ordenada para la pipa seleccionada' : 'Elegir pipa óptima y distribuir por compartimientos'}
                                >
                                    <ColorIcon icon="sparkles" size={17} />
                                    <span>{selectedPipa ? 'Sugerir Pipa Actual (IA)' : 'Sugerir Pedido (IA)'}</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setShowSuggestConfig((prev) => !prev)}
                                    className="btn-secondary"
                                    title="Configurar precio por producto y monto máximo de pipa ($)"
                                    style={{
                                        height: '36px',
                                        padding: '0 0.65rem',
                                        fontSize: '0.76rem',
                                        fontWeight: 600,
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '0.35rem',
                                        borderColor: showSuggestConfig ? 'var(--primary)' : 'var(--border)',
                                        color: showSuggestConfig ? 'var(--primary)' : 'var(--text-color)'
                                    }}
                                >
                                    <Sliders size={14} />
                                    <span>Precios / Tope $</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setActiveTab('planificador')}
                                    className="btn-secondary"
                                    title="Proyectar cronograma completo de pipas para 1 semana, quincena o 1 mes"
                                    style={{
                                        height: '36px',
                                        padding: '0 0.65rem',
                                        fontSize: '0.76rem',
                                        fontWeight: 600,
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '0.35rem',
                                        borderColor: 'rgba(16, 185, 129, 0.45)',
                                        color: '#059669'
                                    }}
                                >
                                    <Calendar size={14} />
                                    <span>Plan 7d / 30d</span>
                                </button>
                            </div>

                            {showSuggestConfig && (
                                <div style={{
                                    padding: '0.6rem 0.7rem',
                                    borderRadius: '6px',
                                    border: '1px solid rgba(16, 185, 129, 0.35)',
                                    background: 'var(--hover-bg, rgba(16, 185, 129, 0.05))',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: '0.5rem',
                                    marginBottom: '0.35rem'
                                }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                                        <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#10b981', letterSpacing: '0.02em' }}>
                                            PARÁMETROS DE SUGERENCIA IA ($ Y COMPARTIMIENTOS)
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                pricesTouchedRef.current = false;
                                                loadDefaultSuggestPrices();
                                                addToast('Precios recientes cargados', 'info');
                                            }}
                                            style={{
                                                background: 'none',
                                                border: 'none',
                                                color: 'var(--primary)',
                                                fontSize: '0.7rem',
                                                fontWeight: 600,
                                                cursor: 'pointer',
                                                textDecoration: 'underline'
                                            }}
                                        >
                                            Cargar últimos precios
                                        </button>
                                    </div>

                                    <div className="form-grid form-grid-2" style={{ gap: '0.45rem' }}>
                                        <div>
                                            <label style={{ display: 'block', fontSize: '0.68rem', fontWeight: 700, color: '#d97706', marginBottom: '0.15rem' }}>
                                                PRECIO DIESEL ($/gal)
                                            </label>
                                            <input
                                                type="number"
                                                min="0"
                                                step="0.0001"
                                                placeholder="0.0000"
                                                value={suggestPrices.D}
                                                onChange={(e) => {
                                                    pricesTouchedRef.current = true;
                                                    setSuggestPrices((prev) => ({ ...prev, D: e.target.value }));
                                                }}
                                                onWheel={(e) => e.target.blur()}
                                                style={{ width: '100%', height: '34px', padding: '0 0.5rem', textAlign: 'right', fontSize: '0.8rem', borderRadius: '4px', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)' }}
                                            />
                                        </div>
                                        <div>
                                            <label style={{ display: 'block', fontSize: '0.68rem', fontWeight: 700, color: '#059669', marginBottom: '0.15rem' }}>
                                                PRECIO REGULAR ($/gal)
                                            </label>
                                            <input
                                                type="number"
                                                min="0"
                                                step="0.0001"
                                                placeholder="0.0000"
                                                value={suggestPrices.R}
                                                onChange={(e) => {
                                                    pricesTouchedRef.current = true;
                                                    setSuggestPrices((prev) => ({ ...prev, R: e.target.value }));
                                                }}
                                                onWheel={(e) => e.target.blur()}
                                                style={{ width: '100%', height: '34px', padding: '0 0.5rem', textAlign: 'right', fontSize: '0.8rem', borderRadius: '4px', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)' }}
                                            />
                                        </div>
                                        <div>
                                            <label style={{ display: 'block', fontSize: '0.68rem', fontWeight: 700, color: '#dc2626', marginBottom: '0.15rem' }}>
                                                PRECIO SUPER ($/gal)
                                            </label>
                                            <input
                                                type="number"
                                                min="0"
                                                step="0.0001"
                                                placeholder="0.0000"
                                                value={suggestPrices.S}
                                                onChange={(e) => {
                                                    pricesTouchedRef.current = true;
                                                    setSuggestPrices((prev) => ({ ...prev, S: e.target.value }));
                                                }}
                                                onWheel={(e) => e.target.blur()}
                                                style={{ width: '100%', height: '34px', padding: '0 0.5rem', textAlign: 'right', fontSize: '0.8rem', borderRadius: '4px', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)' }}
                                            />
                                        </div>
                                        <div>
                                            <label style={{ display: 'block', fontSize: '0.68rem', fontWeight: 700, color: '#7c3aed', marginBottom: '0.15rem' }}>
                                                PRECIO ION ($/gal)
                                            </label>
                                            <input
                                                type="number"
                                                min="0"
                                                step="0.0001"
                                                placeholder="0.0000"
                                                value={suggestPrices.I}
                                                onChange={(e) => {
                                                    pricesTouchedRef.current = true;
                                                    setSuggestPrices((prev) => ({ ...prev, I: e.target.value }));
                                                }}
                                                onWheel={(e) => e.target.blur()}
                                                style={{ width: '100%', height: '34px', padding: '0 0.5rem', textAlign: 'right', fontSize: '0.8rem', borderRadius: '4px', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)' }}
                                            />
                                        </div>
                                    </div>

                                    <div style={{ display: 'flex', alignItems: 'flex-end', gap: '0.5rem', flexWrap: 'wrap' }}>
                                        <div style={{ flex: '1 1 130px', minWidth: '120px' }}>
                                            <label style={{ display: 'block', fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.15rem' }}>
                                                MONTO MÁX. PIPA ($)
                                            </label>
                                            <input
                                                type="number"
                                                min="0"
                                                step="100"
                                                placeholder="Sin tope ($)"
                                                value={suggestMaxBudget}
                                                onChange={(e) => setSuggestMaxBudget(e.target.value)}
                                                onWheel={(e) => e.target.blur()}
                                                style={{ width: '100%', height: '34px', padding: '0 0.5rem', textAlign: 'right', fontSize: '0.82rem', fontWeight: 'bold', borderRadius: '4px', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--primary)' }}
                                            />
                                        </div>
                                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.75rem', cursor: 'pointer', userSelect: 'none', height: '34px' }}>
                                            <input
                                                type="checkbox"
                                                checked={avoidOverflow}
                                                onChange={(e) => setAvoidOverflow(e.target.checked)}
                                                style={{ width: '16px', height: '16px' }}
                                            />
                                            <span>Evitar &gt;100% tanque</span>
                                        </label>
                                    </div>

                                    <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                                        <button
                                            type="button"
                                            onClick={() => autoSuggestPedido({ forceAutoPickTanker: false })}
                                            className="btn-primary"
                                            style={{ flex: '1 1 140px', height: '34px', fontSize: '0.76rem', fontWeight: 700, padding: '0 0.75rem' }}
                                        >
                                            Recalcular con Pipa Seleccionada
                                        </button>
                                        {selectedPipa && (
                                            <button
                                                type="button"
                                                onClick={() => autoSuggestPedido({ forceAutoPickTanker: true })}
                                                className="btn-secondary"
                                                style={{ height: '34px', fontSize: '0.74rem', padding: '0 0.65rem' }}
                                                title="Elegir automáticamente otra pipa según necesidad y presupuesto"
                                            >
                                                Auto-elegir Pipa
                                            </button>
                                        )}
                                    </div>
                                </div>
                            )}

                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.5rem', flexWrap: 'wrap' }}>
                                <span style={{ fontSize: '0.75rem', fontWeight: 'bold', width: '80px' }}>FECHA</span>
                                <input type="date" value={fechaPedido} onChange={e => setFechaPedido(e.target.value)} style={{ flex: '1 1 140px', minWidth: '130px', padding: '0.35rem', fontSize: '0.75rem', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)', borderRadius: '4px', height: '36px' }} />
                                <label style={{ fontSize: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem', cursor: 'pointer', whiteSpace: 'nowrap' }}>
                                    <input type="checkbox" checked={previsualizar} onChange={e => setPrevisualizar(e.target.checked)} style={{ width: '16px', height: '16px' }} /> PREVISUALIZAR
                                </label>
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                                <span style={{ fontSize: '0.75rem', fontWeight: 'bold', width: '80px' }}>TRANSPORTE</span>
                                <select value={selectedTransporte} onChange={e => {setSelectedTransporte(e.target.value); setSelectedPipa('');}} style={{ flex: '1 1 180px', minWidth: '160px', padding: '0.35rem', fontSize: '0.75rem', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)', borderRadius: '4px', height: '36px' }}>
                                    <option value="" style={{ background: '#1e293b', color: 'white' }}>-- Seleccione --</option>
                                    {transportistas.map(t => <option key={t.id} value={t.id} style={{ background: '#1e293b', color: 'white' }}>[{t.code}] {t.description}</option>)}
                                </select>
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem', flexWrap: 'wrap' }}>
                                <span style={{ fontSize: '0.75rem', fontWeight: 'bold', width: '80px' }}>PIPA</span>
                                <select
                                    value={selectedPipa}
                                    onChange={e => {
                                        const val = e.target.value;
                                        setSelectedPipa(val);
                                        if (!val) {
                                            setLastSuggestionPlan(null);
                                            setSuggestActive(false);
                                        }
                                    }}
                                    style={{ flex: '1 1 180px', minWidth: '160px', padding: '0.35rem', fontSize: '0.75rem', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)', borderRadius: '4px', height: '36px' }}
                                    disabled={!selectedTransporte}
                                >
                                    <option value="" style={{ background: '#1e293b', color: 'white' }}>-- Seleccione Pipa --</option>
                                    {pipas.filter(p => !selectedTransporte || p.carrier_id === Number(selectedTransporte)).map(p => (
                                        <option key={p.id} value={p.id} style={{ background: '#1e293b', color: 'white' }}>{p.code}</option>
                                    ))}
                                </select>
                            </div>

                            {renderCompartments()}

                            {/* Opción Viaje Compartido / Multiparada */}
                            <div style={{
                                padding: '0.5rem 0.65rem',
                                background: esCompartido ? 'rgba(59, 130, 246, 0.08)' : 'rgba(255, 255, 255, 0.02)',
                                border: `1px solid ${esCompartido ? 'rgba(59, 130, 246, 0.35)' : 'var(--border)'}`,
                                borderRadius: '6px',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '0.45rem',
                                marginBottom: '0.5rem'
                            }}>
                                <label style={{ fontSize: '0.78rem', fontWeight: 'bold', display: 'inline-flex', alignItems: 'center', gap: '0.45rem', cursor: 'pointer', userSelect: 'none', color: esCompartido ? '#38bdf8' : 'var(--text-color)' }}>
                                    <input
                                        type="checkbox"
                                        checked={esCompartido}
                                        onChange={e => setEsCompartido(e.target.checked)}
                                        style={{ width: '16px', height: '16px', accentColor: 'var(--primary)' }}
                                    />
                                    <span>🤝 ¿Compartir viaje con otra estación? (Multiparada)</span>
                                </label>

                                {esCompartido && (
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', marginTop: '0.2rem' }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                                            <span style={{ fontSize: '0.73rem', fontWeight: 'bold', width: '90px', color: 'var(--text-muted)' }}>ESTACIÓN 2:</span>
                                            <select
                                                value={selectedEstacion2}
                                                onChange={e => setSelectedEstacion2(e.target.value)}
                                                style={{ flex: '1 1 180px', minWidth: '160px', padding: '0.35rem', fontSize: '0.75rem', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)', borderRadius: '4px', height: '36px' }}
                                            >
                                                <option value="" style={{ background: '#1e293b', color: 'white' }}>-- Seleccione Estación Compañera --</option>
                                                {estaciones.filter(e => e.id_empresa !== selectedEstacion).map(e => (
                                                    <option key={e.id_empresa} value={e.id_empresa} style={{ background: '#1e293b', color: 'white' }}>
                                                        {e.titulo}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* Inputs por Combustible */}
                            {!esCompartido ? (
                                <>
                                    <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', width: '100%', borderBottom: '1px solid var(--border)', paddingBottom: '0.25rem', flexWrap: 'wrap' }}>
                                        <span style={{ fontSize: '0.75rem', fontWeight: 'bold', width: '80px', color: '#d97706' }}>DIESEL</span>
                                        <input type="number" min="0" step="1" value={comp.D.val || ''} onChange={e => setComp({...comp, D: {val: e.target.value}})} onWheel={e => e.target.blur()}
                                            style={{ flex: '1 1 120px', minWidth: '100px', textAlign: 'right', padding: '0.35rem', fontSize: '0.85rem', background: 'var(--bg-color)', border: '1px solid var(--border)', borderRadius: '4px', color: 'var(--text-color)', height: '36px' }} />
                                    </div>
                                    <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', width: '100%', borderBottom: '1px solid var(--border)', paddingBottom: '0.25rem', flexWrap: 'wrap' }}>
                                        <span style={{ fontSize: '0.75rem', fontWeight: 'bold', width: '80px', color: '#059669' }}>REGULAR</span>
                                        <input type="number" min="0" step="1" value={comp.R.val || ''} onChange={e => setComp({...comp, R: {val: e.target.value}})} onWheel={e => e.target.blur()}
                                            style={{ flex: '1 1 120px', minWidth: '100px', textAlign: 'right', padding: '0.35rem', fontSize: '0.85rem', background: 'var(--bg-color)', border: '1px solid var(--border)', borderRadius: '4px', color: 'var(--text-color)', height: '36px' }} />
                                    </div>
                                    <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', width: '100%', borderBottom: '1px solid var(--border)', paddingBottom: '0.25rem', flexWrap: 'wrap' }}>
                                        <span style={{ fontSize: '0.75rem', fontWeight: 'bold', width: '80px', color: '#dc2626' }}>SUPER</span>
                                        <input type="number" min="0" step="1" value={comp.S.val || ''} onChange={e => setComp({...comp, S: {val: e.target.value}})} onWheel={e => e.target.blur()}
                                            style={{ flex: '1 1 120px', minWidth: '100px', textAlign: 'right', padding: '0.35rem', fontSize: '0.85rem', background: 'var(--bg-color)', border: '1px solid var(--border)', borderRadius: '4px', color: 'var(--text-color)', height: '36px' }} />
                                    </div>
                                    <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', width: '100%', borderBottom: '1px solid var(--border)', paddingBottom: '0.25rem', flexWrap: 'wrap' }}>
                                        <span style={{ fontSize: '0.75rem', fontWeight: 'bold', width: '80px', color: '#7c3aed' }}>IONDIESEL</span>
                                        <input type="number" min="0" step="1" value={comp.I.val || ''} onChange={e => setComp({...comp, I: {val: e.target.value}})} onWheel={e => e.target.blur()}
                                            style={{ flex: '1 1 120px', minWidth: '100px', textAlign: 'right', padding: '0.35rem', fontSize: '0.85rem', background: 'var(--bg-color)', border: '1px solid var(--border)', borderRadius: '4px', color: 'var(--text-color)', height: '36px' }} />
                                    </div>
                                </>
                            ) : (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', background: 'var(--bg-active)', padding: '0.5rem', borderRadius: '6px', border: '1px solid var(--border)' }}>
                                    <div style={{ display: 'grid', gridTemplateColumns: '70px 1fr 1fr', gap: '0.4rem', alignItems: 'center', borderBottom: '1px solid var(--border)', paddingBottom: '0.35rem', fontSize: '0.7rem', fontWeight: 'bold', color: 'var(--text-muted)' }}>
                                        <span>PRODUCTO</span>
                                        <span style={{ textAlign: 'center', color: 'var(--primary)' }} title={estaciones.find(e => e.id_empresa === selectedEstacion)?.titulo || 'Estación 1'}>
                                            E1: {estaciones.find(e => e.id_empresa === selectedEstacion)?.titulo ? (estaciones.find(e => e.id_empresa === selectedEstacion).titulo.length > 9 ? estaciones.find(e => e.id_empresa === selectedEstacion).titulo.slice(0, 9) + '..' : estaciones.find(e => e.id_empresa === selectedEstacion).titulo) : 'Actual'}
                                        </span>
                                        <span style={{ textAlign: 'center', color: '#0284c7' }} title={estaciones.find(e => e.id_empresa === selectedEstacion2)?.titulo || 'Estación 2'}>
                                            E2: {estaciones.find(e => e.id_empresa === selectedEstacion2)?.titulo ? (estaciones.find(e => e.id_empresa === selectedEstacion2).titulo.length > 9 ? estaciones.find(e => e.id_empresa === selectedEstacion2).titulo.slice(0, 9) + '..' : estaciones.find(e => e.id_empresa === selectedEstacion2).titulo) : 'Compañera'}
                                        </span>
                                    </div>

                                    {/* DIESEL */}
                                    <div style={{ display: 'grid', gridTemplateColumns: '70px 1fr 1fr', gap: '0.4rem', alignItems: 'center' }}>
                                        <span style={{ fontSize: '0.72rem', fontWeight: 'bold', color: '#d97706' }}>DIESEL</span>
                                        <input type="number" min="0" step="1" placeholder="E1" value={comp.D.val || ''} onChange={e => setComp({...comp, D: {val: e.target.value}})} onWheel={e => e.target.blur()}
                                            style={{ textAlign: 'right', padding: '0.3rem', fontSize: '0.8rem', background: 'var(--bg-color)', border: '1px solid var(--border)', borderRadius: '4px', color: 'var(--text-color)', height: '34px' }} />
                                        <input type="number" min="0" step="1" placeholder="E2" value={comp2.D.val || ''} onChange={e => setComp2({...comp2, D: {val: e.target.value}})} onWheel={e => e.target.blur()}
                                            style={{ textAlign: 'right', padding: '0.3rem', fontSize: '0.8rem', background: 'rgba(59,130,246,0.06)', border: '1px solid rgba(59,130,246,0.35)', borderRadius: '4px', color: 'var(--text-color)', height: '34px' }} />
                                    </div>

                                    {/* REGULAR */}
                                    <div style={{ display: 'grid', gridTemplateColumns: '70px 1fr 1fr', gap: '0.4rem', alignItems: 'center' }}>
                                        <span style={{ fontSize: '0.72rem', fontWeight: 'bold', color: '#059669' }}>REGULAR</span>
                                        <input type="number" min="0" step="1" placeholder="E1" value={comp.R.val || ''} onChange={e => setComp({...comp, R: {val: e.target.value}})} onWheel={e => e.target.blur()}
                                            style={{ textAlign: 'right', padding: '0.3rem', fontSize: '0.8rem', background: 'var(--bg-color)', border: '1px solid var(--border)', borderRadius: '4px', color: 'var(--text-color)', height: '34px' }} />
                                        <input type="number" min="0" step="1" placeholder="E2" value={comp2.R.val || ''} onChange={e => setComp2({...comp2, R: {val: e.target.value}})} onWheel={e => e.target.blur()}
                                            style={{ textAlign: 'right', padding: '0.3rem', fontSize: '0.8rem', background: 'rgba(59,130,246,0.06)', border: '1px solid rgba(59,130,246,0.35)', borderRadius: '4px', color: 'var(--text-color)', height: '34px' }} />
                                    </div>

                                    {/* SUPER */}
                                    <div style={{ display: 'grid', gridTemplateColumns: '70px 1fr 1fr', gap: '0.4rem', alignItems: 'center' }}>
                                        <span style={{ fontSize: '0.72rem', fontWeight: 'bold', color: '#dc2626' }}>SUPER</span>
                                        <input type="number" min="0" step="1" placeholder="E1" value={comp.S.val || ''} onChange={e => setComp({...comp, S: {val: e.target.value}})} onWheel={e => e.target.blur()}
                                            style={{ textAlign: 'right', padding: '0.3rem', fontSize: '0.8rem', background: 'var(--bg-color)', border: '1px solid var(--border)', borderRadius: '4px', color: 'var(--text-color)', height: '34px' }} />
                                        <input type="number" min="0" step="1" placeholder="E2" value={comp2.S.val || ''} onChange={e => setComp2({...comp2, S: {val: e.target.value}})} onWheel={e => e.target.blur()}
                                            style={{ textAlign: 'right', padding: '0.3rem', fontSize: '0.8rem', background: 'rgba(59,130,246,0.06)', border: '1px solid rgba(59,130,246,0.35)', borderRadius: '4px', color: 'var(--text-color)', height: '34px' }} />
                                    </div>

                                    {/* IONDIESEL */}
                                    <div style={{ display: 'grid', gridTemplateColumns: '70px 1fr 1fr', gap: '0.4rem', alignItems: 'center' }}>
                                        <span style={{ fontSize: '0.72rem', fontWeight: 'bold', color: '#7c3aed' }}>IONDIESEL</span>
                                        <input type="number" min="0" step="1" placeholder="E1" value={comp.I.val || ''} onChange={e => setComp({...comp, I: {val: e.target.value}})} onWheel={e => e.target.blur()}
                                            style={{ textAlign: 'right', padding: '0.3rem', fontSize: '0.8rem', background: 'var(--bg-color)', border: '1px solid var(--border)', borderRadius: '4px', color: 'var(--text-color)', height: '34px' }} />
                                        <input type="number" min="0" step="1" placeholder="E2" value={comp2.I.val || ''} onChange={e => setComp2({...comp2, I: {val: e.target.value}})} onWheel={e => e.target.blur()}
                                            style={{ textAlign: 'right', padding: '0.3rem', fontSize: '0.8rem', background: 'rgba(59,130,246,0.06)', border: '1px solid rgba(59,130,246,0.35)', borderRadius: '4px', color: 'var(--text-color)', height: '34px' }} />
                                    </div>

                                    {/* Resumen de Subtotales por Estación */}
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.72rem', borderTop: '1px solid var(--border)', paddingTop: '0.35rem', color: 'var(--text-muted)', flexWrap: 'wrap', gap: '0.3rem' }}>
                                        <span>Subtotal E1: <b style={{ color: 'var(--text-color)' }}>{numFmt(totalEstacion1)} Gal</b></span>
                                        <span>Subtotal E2: <b style={{ color: '#0284c7' }}>{numFmt(totalEstacion2)} Gal</b></span>
                                    </div>
                                </div>
                            )}

                            <RenderPipaRecommendation />

                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', marginTop: '0.5rem', borderTop: '2px solid var(--border)', paddingTop: '0.75rem' }}>
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                                    <div>
                                        <div style={{ fontSize: '0.85rem', fontWeight: 'bold' }}>TOTAL PIPA</div>
                                        {esCompartido && (
                                            <div style={{ fontSize: '0.68rem', color: '#0284c7' }}>
                                                (E1: {numFmt(totalEstacion1)} + E2: {numFmt(totalEstacion2)})
                                            </div>
                                        )}
                                    </div>
                                    <input type="text" readOnly value={numFmt(totalPipa)} style={{ flex: '1 1 120px', maxWidth: '160px', textAlign: 'right', padding: '0.35rem', fontSize: '1rem', fontWeight: 'bold', background: 'var(--bg-active)', color: 'var(--primary)', border: '1px solid var(--border)', borderRadius: '4px', height: '36px' }} />
                                </div>
                                {estimatedPipaCost > 0 && (
                                    <div style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'space-between',
                                        gap: '0.5rem',
                                        flexWrap: 'wrap',
                                        padding: '0.35rem 0.6rem',
                                        borderRadius: '5px',
                                        fontSize: '0.76rem',
                                        fontWeight: 700,
                                        background: (Number(suggestMaxBudget || 0) > 0 && estimatedPipaCost > Number(suggestMaxBudget) + 0.01)
                                            ? 'rgba(239, 68, 68, 0.12)'
                                            : 'rgba(16, 185, 129, 0.12)',
                                        color: (Number(suggestMaxBudget || 0) > 0 && estimatedPipaCost > Number(suggestMaxBudget) + 0.01)
                                            ? '#ef4444'
                                            : '#10b981',
                                        border: `1px solid ${(Number(suggestMaxBudget || 0) > 0 && estimatedPipaCost > Number(suggestMaxBudget) + 0.01) ? 'rgba(239, 68, 68, 0.35)' : 'rgba(16, 185, 129, 0.35)'}`
                                    }}>
                                        <span>ESTIMADO PIPA ($):</span>
                                        <span>
                                            ${numFmt(estimatedPipaCost)}
                                            {Number(suggestMaxBudget || 0) > 0 && ` / Tope $${numFmt(Number(suggestMaxBudget))}`}
                                        </span>
                                    </div>
                                )}
                                <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end', width: '100%', flexWrap: 'wrap' }}>
                                    <button className="btn-primary" onClick={handleGuardarPedido} style={{ fontSize: '0.75rem', padding: '0.45rem 0.85rem', flex: '1 1 auto' }}>
                                        {pedidoTemp.id ? (esCompartido ? 'ACTUALIZAR VIAJE COMPARTIDO' : 'ACTUALIZAR PEDIDO') : (esCompartido ? 'AGREGAR VIAJE COMPARTIDO' : 'AGREGAR PEDIDO')}
                                    </button>
                                    <button className="btn-secondary" onClick={limpiarFormulario} style={{ fontSize: '0.75rem', padding: '0.45rem 0.85rem', flex: '1 1 auto' }}>
                                        CANCELAR
                                    </button>
                                </div>
                            </div>
                        </div>

                        {/* Columna Derecha: Resumen Operacional + Pedidos Programados */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', minWidth: 0 }}>
                            {/* Selector de Vista Operacional Multiparada */}
                            {esCompartido && selectedEstacion2 && (
                                <div style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    gap: '0.5rem',
                                    padding: '0.45rem 0.75rem',
                                    borderRadius: '6px',
                                    background: 'rgba(59, 130, 246, 0.08)',
                                    border: '1px solid rgba(59, 130, 246, 0.25)',
                                    flexWrap: 'wrap'
                                }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.75rem', fontWeight: 'bold', color: '#0284c7' }}>
                                        <span>🤝 VISTA MULTIPARADA:</span>
                                        <span style={{ color: 'var(--text-muted)', fontWeight: 'normal' }}>
                                            Monitoreo simultáneo de datos operacionales
                                        </span>
                                    </div>
                                    <div style={{ display: 'inline-flex', gap: '0.25rem', background: 'var(--bg-color)', padding: '2px', borderRadius: '5px', border: '1px solid var(--border)' }}>
                                        <button
                                            type="button"
                                            onClick={() => setResumenViewMode('ambas')}
                                            style={{
                                                padding: '0.25rem 0.6rem',
                                                fontSize: '0.72rem',
                                                fontWeight: 'bold',
                                                borderRadius: '4px',
                                                border: 'none',
                                                cursor: 'pointer',
                                                background: resumenViewMode === 'ambas' ? 'var(--primary)' : 'transparent',
                                                color: resumenViewMode === 'ambas' ? '#fff' : 'var(--text-muted)'
                                            }}
                                        >
                                            👁️ Ver Ambas
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setResumenViewMode('estacion1')}
                                            style={{
                                                padding: '0.25rem 0.6rem',
                                                fontSize: '0.72rem',
                                                fontWeight: 'bold',
                                                borderRadius: '4px',
                                                border: 'none',
                                                cursor: 'pointer',
                                                background: resumenViewMode === 'estacion1' ? 'var(--primary)' : 'transparent',
                                                color: resumenViewMode === 'estacion1' ? '#fff' : 'var(--text-muted)'
                                            }}
                                        >
                                            🏢 E1 ({estaciones.find(e => e.id_empresa === selectedEstacion)?.titulo?.slice(0, 10) || 'Actual'})
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setResumenViewMode('estacion2')}
                                            style={{
                                                padding: '0.25rem 0.6rem',
                                                fontSize: '0.72rem',
                                                fontWeight: 'bold',
                                                borderRadius: '4px',
                                                border: 'none',
                                                cursor: 'pointer',
                                                background: resumenViewMode === 'estacion2' ? '#0ea5e9' : 'transparent',
                                                color: resumenViewMode === 'estacion2' ? '#fff' : 'var(--text-muted)'
                                            }}
                                        >
                                            🤝 E2 ({estaciones.find(e => e.id_empresa === selectedEstacion2)?.titulo?.slice(0, 10) || 'Compañera'})
                                        </button>
                                    </div>
                                </div>
                            )}

                            {/* Tabla Operacional Estación 1 */}
                            {(resumenViewMode === 'ambas' || resumenViewMode === 'estacion1' || !esCompartido || !selectedEstacion2) && (
                                renderOperationalTable(
                                    estaciones.find(e => e.id_empresa === selectedEstacion)?.titulo || 'Seleccione Estación',
                                    matrix,
                                    false,
                                    isLoading,
                                    !esCompartido || !selectedEstacion2 || resumenViewMode !== 'ambas',
                                    {
                                        fecha: fechaConsulta,
                                        turno: turnoConsulta,
                                        fechaHoraLabel: datosMeta.fechaHoraLabel,
                                        fechaCierreLabel: datosMeta.fechaCierreLabel,
                                        canRefresh: Boolean(selectedEstacion),
                                        onRefresh: () => fetchOperationalData(selectedEstacion, fechaServidor || todayStr(), { forceFreshServerDate: true, showSuccessToast: true }),
                                        onOpenInventarioHistorial: () => openInventarioHistorial(
                                            selectedEstacion,
                                            estaciones.find(e => e.id_empresa === selectedEstacion)?.titulo || `Estación ${selectedEstacion}`
                                        )
                                    }
                                )
                            )}

                            {/* Tabla Operacional Estación 2 (Compañera) */}
                            {esCompartido && selectedEstacion2 && (resumenViewMode === 'ambas' || resumenViewMode === 'estacion2') && (
                                renderOperationalTable(
                                    estaciones.find(e => e.id_empresa === selectedEstacion2)?.titulo || 'Estación Compañera',
                                    matrix2,
                                    true,
                                    isLoading2,
                                    true,
                                    {
                                        fecha: fechaConsulta2,
                                        turno: turnoConsulta2,
                                        fechaHoraLabel: datosMeta2.fechaHoraLabel,
                                        fechaCierreLabel: datosMeta2.fechaCierreLabel,
                                        canRefresh: Boolean(selectedEstacion2),
                                        onRefresh: () => fetchOperationalData2(selectedEstacion2, fechaServidor || fechaConsulta || todayStr(), { showSuccessToast: true }),
                                        onOpenInventarioHistorial: () => openInventarioHistorial(
                                            selectedEstacion2,
                                            estaciones.find(e => e.id_empresa === selectedEstacion2)?.titulo || `Estación ${selectedEstacion2}`
                                        )
                                    }
                                )
                            )}

                            {/* Tabla de Programados */}
                            <div className="card glass table-responsive" style={{ padding: 0 }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--bg-active)', padding: '0.45rem 0.85rem', borderBottom: '1px solid var(--border)', flexWrap: 'wrap', gap: '0.4rem' }}>
                                    <h3 style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text)', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                                        <span>PEDIDOS PROGRAMADOS:</span>
                                        <span style={{ color: (esCompartido && selectedEstacion2 && programadosTab === 'estacion2') ? '#0284c7' : 'var(--primary)' }}>
                                            {(esCompartido && selectedEstacion2 && programadosTab === 'estacion2') 
                                                ? (estaciones.find(e => e.id_empresa === selectedEstacion2)?.titulo || 'Estación 2') 
                                                : (estaciones.find(e => e.id_empresa === selectedEstacion)?.titulo || 'Estación 1')}
                                        </span>
                                        <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                                            ({((esCompartido && selectedEstacion2 && programadosTab === 'estacion2') ? programados2 : programados).length})
                                        </span>
                                    </h3>
                                    {esCompartido && selectedEstacion2 && (
                                        <div style={{ display: 'inline-flex', gap: '0.2rem', background: 'var(--bg-color)', padding: '2px', borderRadius: '4px', border: '1px solid var(--border)' }}>
                                            <button
                                                type="button"
                                                onClick={() => setProgramadosTab('estacion1')}
                                                style={{
                                                    padding: '0.2rem 0.5rem',
                                                    fontSize: '0.7rem',
                                                    fontWeight: 'bold',
                                                    borderRadius: '3px',
                                                    border: 'none',
                                                    cursor: 'pointer',
                                                    background: programadosTab === 'estacion1' ? 'var(--primary)' : 'transparent',
                                                    color: programadosTab === 'estacion1' ? '#fff' : 'var(--text-muted)'
                                                }}
                                            >
                                                🏢 E1 ({programados.length})
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setProgramadosTab('estacion2')}
                                                style={{
                                                    padding: '0.2rem 0.5rem',
                                                    fontSize: '0.7rem',
                                                    fontWeight: 'bold',
                                                    borderRadius: '3px',
                                                    border: 'none',
                                                    cursor: 'pointer',
                                                    background: programadosTab === 'estacion2' ? '#0ea5e9' : 'transparent',
                                                    color: programadosTab === 'estacion2' ? '#fff' : 'var(--text-muted)'
                                                }}
                                            >
                                                🤝 E2 ({programados2.length})
                                            </button>
                                        </div>
                                    )}
                                </div>
                                <table style={{ width: '100%', fontSize: '0.75rem', borderCollapse: 'collapse', minWidth: '500px' }}>
                                    <thead>
                                        <tr style={{ borderBottom: '2px solid var(--border)', background: 'var(--bg-color)' }}>
                                            <th style={{ textAlign: 'left', padding: '0.45rem 0.5rem' }}>FECHA</th>
                                            <th style={{ textAlign: 'left', padding: '0.45rem 0.5rem' }}>ORDEN_T</th>
                                            <th style={{ textAlign: 'right', padding: '0.45rem 0.5rem' }}>DIESEL</th>
                                            <th style={{ textAlign: 'right', padding: '0.45rem 0.5rem' }}>REGULAR</th>
                                            <th style={{ textAlign: 'right', padding: '0.45rem 0.5rem' }}>SUPER</th>
                                            <th style={{ textAlign: 'right', padding: '0.45rem 0.5rem' }}>ION</th>
                                            <th style={{ textAlign: 'center', padding: '0.45rem 0.5rem' }}>ACCION</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {((esCompartido && selectedEstacion2 && programadosTab === 'estacion2') ? programados2 : programados).map(p => (
                                            <tr 
                                                key={p.id_pedido} 
                                                style={{ borderBottom: '1px solid var(--border)', cursor: 'pointer' }}
                                                onDoubleClick={() => loadPedidoToForm(p)}
                                                title="Doble clic para editar / cargar en el formulario"
                                            >
                                                <td style={{ padding: '0.45rem 0.5rem', whiteSpace: 'nowrap' }}>{fmtDateArray(p.fecha)}</td>
                                                <td style={{ padding: '0.45rem 0.5rem', color: 'var(--primary)', fontWeight: 'bold' }}>
                                                    <div>{p.numero || p.id_pedido}</div>
                                                    {p.nombre_estacion_compartida && (
                                                        <span style={{ fontSize: '0.66rem', padding: '0.1rem 0.35rem', background: 'rgba(59, 130, 246, 0.15)', color: '#0284c7', borderRadius: '4px', border: '1px solid rgba(59, 130, 246, 0.3)', display: 'inline-flex', alignItems: 'center', gap: '0.2rem', marginTop: '0.15rem' }} title={`Viaje compartido con ${p.nombre_estacion_compartida}`}>
                                                            🤝 {p.nombre_estacion_compartida}
                                                        </span>
                                                    )}
                                                </td>
                                                <td style={{ padding: '0.45rem 0.5rem', textAlign: 'right' }}>{numFmt(p.diesel)}</td>
                                                <td style={{ padding: '0.45rem 0.5rem', textAlign: 'right' }}>{numFmt(p.regular)}</td>
                                                <td style={{ padding: '0.45rem 0.5rem', textAlign: 'right' }}>{numFmt(p.super)}</td>
                                                <td style={{ padding: '0.45rem 0.5rem', textAlign: 'right' }}>{numFmt(p.iondiesel)}</td>
                                                <td style={{ padding: '0.45rem 0.5rem', textAlign: 'center' }}>
                                                    <div style={{ display: 'inline-flex', gap: '0.35rem', justifyContent: 'center' }}>
                                                        <button onClick={() => { setPedidoTemp({ id: p.id_pedido, nombre_estacion_compartida: p.nombre_estacion_compartida }); setShowConfirmModal(true); }} className="btn-primary" style={{ padding: '3px 8px', fontSize: '0.68rem' }}>CONFIRMAR</button>
                                                        <button onClick={() => handleEliminarPedido(p.id_pedido)} className="btn-secondary" style={{ padding: '3px 8px', fontSize: '0.68rem', color: '#ef4444' }}>ANULAR</button>
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                        {((esCompartido && selectedEstacion2 && programadosTab === 'estacion2') ? programados2 : programados).length === 0 && (
                                            <tr><td colSpan="7" style={{ textAlign: 'center', padding: '1.5rem', color: 'var(--text-muted)' }}>No hay pedidos programados para la estación y fecha seleccionada.</td></tr>
                                        )}
                                    </tbody>
                                    {(() => {
                                        const activeProgramados = (esCompartido && selectedEstacion2 && programadosTab === 'estacion2') ? programados2 : programados;
                                        if (activeProgramados.length === 0) return null;
                                        const tot = activeProgramados.reduce((acc, p) => ({
                                            D: acc.D + Number(p.diesel || 0),
                                            R: acc.R + Number(p.regular || 0),
                                            S: acc.S + Number(p.super || 0),
                                            I: acc.I + Number(p.iondiesel || 0)
                                        }), { D: 0, R: 0, S: 0, I: 0 });
                                        return (
                                            <tfoot>
                                                <tr style={{ background: 'rgba(37,99,235,0.05)', borderTop: '2px solid var(--border)', fontWeight: 'bold' }}>
                                                    <td colSpan="2" style={{ padding: '0.45rem 0.5rem', color: (esCompartido && selectedEstacion2 && programadosTab === 'estacion2') ? '#0284c7' : 'var(--primary)' }}>TOTAL PROGRAMADO</td>
                                                    <td style={{ textAlign: 'right', padding: '0.45rem 0.5rem' }}>{numFmt(tot.D)}</td>
                                                    <td style={{ textAlign: 'right', padding: '0.45rem 0.5rem' }}>{numFmt(tot.R)}</td>
                                                    <td style={{ textAlign: 'right', padding: '0.45rem 0.5rem' }}>{numFmt(tot.S)}</td>
                                                    <td style={{ textAlign: 'right', padding: '0.45rem 0.5rem' }}>{numFmt(tot.I)}</td>
                                                    <td></td>
                                                </tr>
                                            </tfoot>
                                        );
                                    })()}
                                </table>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* TAB 3: CONTROL QUINCENAL DE PRECIOS DE COMBUSTIBLE */}
            {activeTab === 'precios' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                    <div className="card glass" style={{ padding: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
                        <div>
                            <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                                <Sliders size={18} color="var(--primary)" /> Precios y Costos Oficiales por Quincena
                            </h3>
                            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                                Los precios de combustibles cambian usualmente cada 15 días (alzas y bajas de referencia mayorista). Puede registrar la nueva quincena y sincronizar los pedidos pendientes.
                            </span>
                        </div>

                        <button
                            onClick={() => {
                                const today = new Date();
                                const dStr = todayStr();
                                setPrecioForm({
                                    periodo_inicio: dStr,
                                    periodo_fin: dStr,
                                    precio_diesel: preciosCombustible[0]?.precio_diesel || 3.68,
                                    precio_regular: preciosCombustible[0]?.precio_regular || 3.85,
                                    precio_super: preciosCombustible[0]?.precio_super || 4.18,
                                    precio_ion: preciosCombustible[0]?.precio_ion || 3.78,
                                    variacion_diesel: 0,
                                    variacion_regular: 0,
                                    variacion_super: 0,
                                    variacion_ion: 0,
                                    fuente: 'Ajuste Quincenal Mayorista',
                                    aplicar_a_pedidos_pendientes: true
                                });
                                setShowNuevoPrecioModal(true);
                            }}
                            className="btn-primary"
                            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem', height: '36px', padding: '0 1rem' }}
                        >
                            <Plus size={16} /> Registrar Nueva Quincena
                        </button>
                    </div>

                    <div className="card glass table-responsive" style={{ padding: 0 }}>
                        <table style={{ width: '100%', fontSize: '0.8rem', borderCollapse: 'collapse', minWidth: '800px' }}>
                            <thead>
                                <tr style={{ background: 'var(--bg-color)', borderBottom: '2px solid var(--border)' }}>
                                    <th style={{ padding: '0.5rem 0.75rem', textAlign: 'left', fontSize: '0.74rem', textTransform: 'uppercase' }}>PERÍODO QUINCENAL</th>
                                    <th style={{ padding: '0.5rem 0.75rem', textAlign: 'right', fontSize: '0.74rem', textTransform: 'uppercase' }}>DIESEL ($/GAL)</th>
                                    <th style={{ padding: '0.5rem 0.75rem', textAlign: 'right', fontSize: '0.74rem', textTransform: 'uppercase' }}>REGULAR ($/GAL)</th>
                                    <th style={{ padding: '0.5rem 0.75rem', textAlign: 'right', fontSize: '0.74rem', textTransform: 'uppercase' }}>SUPER ($/GAL)</th>
                                    <th style={{ padding: '0.5rem 0.75rem', textAlign: 'right', fontSize: '0.74rem', textTransform: 'uppercase' }}>ION DIESEL ($/GAL)</th>
                                    <th style={{ padding: '0.5rem 0.75rem', textAlign: 'left', fontSize: '0.74rem', textTransform: 'uppercase' }}>FUENTE</th>
                                    <th style={{ padding: '0.5rem 0.75rem', textAlign: 'center', fontSize: '0.74rem', textTransform: 'uppercase' }}>ESTADO</th>
                                </tr>
                            </thead>
                            <tbody>
                                {preciosCombustible.map((p, idx) => (
                                    <tr key={p.id || idx} style={{ borderBottom: '1px solid var(--border)' }}>
                                        <td style={{ padding: '0.5rem 0.75rem', fontWeight: 'bold' }}>
                                            {fmtDateArray(p.periodo_inicio)} al {fmtDateArray(p.periodo_fin)}
                                        </td>
                                        <td style={{ padding: '0.5rem 0.75rem', textAlign: 'right', fontWeight: 'bold' }}>
                                            ${numFmt4(p.precio_diesel)}
                                            {p.variacion_diesel !== 0 && (
                                                <span style={{ fontSize: '0.68rem', display: 'block', color: p.variacion_diesel > 0 ? '#ef4444' : '#10b981' }}>
                                                    {p.variacion_diesel > 0 ? `+${numFmt4(p.variacion_diesel)}` : numFmt4(p.variacion_diesel)}
                                                </span>
                                            )}
                                        </td>
                                        <td style={{ padding: '0.5rem 0.75rem', textAlign: 'right', fontWeight: 'bold' }}>
                                            ${numFmt4(p.precio_regular)}
                                            {p.variacion_regular !== 0 && (
                                                <span style={{ fontSize: '0.68rem', display: 'block', color: p.variacion_regular > 0 ? '#ef4444' : '#10b981' }}>
                                                    {p.variacion_regular > 0 ? `+${numFmt4(p.variacion_regular)}` : numFmt4(p.variacion_regular)}
                                                </span>
                                            )}
                                        </td>
                                        <td style={{ padding: '0.5rem 0.75rem', textAlign: 'right', fontWeight: 'bold' }}>
                                            ${numFmt4(p.precio_super)}
                                            {p.variacion_super !== 0 && (
                                                <span style={{ fontSize: '0.68rem', display: 'block', color: p.variacion_super > 0 ? '#ef4444' : '#10b981' }}>
                                                    {p.variacion_super > 0 ? `+${numFmt4(p.variacion_super)}` : numFmt4(p.variacion_super)}
                                                </span>
                                            )}
                                        </td>
                                        <td style={{ padding: '0.5rem 0.75rem', textAlign: 'right', fontWeight: 'bold' }}>
                                            ${numFmt4(p.precio_ion)}
                                        </td>
                                        <td style={{ padding: '0.5rem 0.75rem', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                                            {p.fuente || 'Oficial'}
                                        </td>
                                        <td style={{ padding: '0.5rem 0.75rem', textAlign: 'center' }}>
                                            {p.activo ? (
                                                <span className="badge" style={{ background: '#10b981', color: '#fff', padding: '0.2rem 0.45rem', borderRadius: '4px', fontSize: '0.72rem', fontWeight: 'bold' }}>
                                                    VIGENTE
                                                </span>
                                            ) : (
                                                <span className="badge" style={{ background: 'var(--border)', color: 'var(--text-muted)', padding: '0.2rem 0.45rem', borderRadius: '4px', fontSize: '0.72rem' }}>
                                                    HISTÓRICO
                                                </span>
                                            )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {/* TAB 4: CONTROL DE PAGOS Y CONCILIACION BANCARIA */}
            {activeTab === 'conciliacion' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                    <div className="card glass" style={{ padding: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
                        <div>
                            <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                                <Scale size={18} color="var(--primary)" /> Control de Pagos de Combustible y Conciliación Bancaria
                            </h3>
                            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                                Todos los pedidos pagados que han sido alistados para la Conciliación Bancaria generan automáticamente su débito en la cuenta bancaria seleccionada.
                            </span>
                        </div>
                    </div>

                    <div className="card glass table-responsive" style={{ padding: 0 }}>
                        <table style={{ width: '100%', fontSize: '0.8rem', borderCollapse: 'collapse', minWidth: '1040px' }}>
                            <thead>
                                <tr style={{ background: 'var(--bg-color)', borderBottom: '2px solid var(--border)' }}>
                                    {[
                                        { key: 'numero_orden', label: 'ORDEN PORTAL', align: 'left' },
                                        { key: 'estacion_nombre', label: 'ESTACIÓN', align: 'left' },
                                        { key: 'tipo_pago', label: 'MÉTODO DE PAGO', align: 'left' },
                                        { key: 'banco_nombre', label: 'CUENTA BANCARIA', align: 'left' },
                                        { key: 'referencia_pago', label: 'DOC / REFERENCIA', align: 'left' },
                                        { key: 'fecha_pago', label: 'FECHA PAGO', align: 'left' },
                                        { key: 'monto_pagado', label: 'MONTO PAGADO', align: 'right' },
                                        { key: 'es_conciliado', label: 'ESTADO CONCILIACIÓN', align: 'center' }
                                    ].map(col => (
                                        <th
                                            key={col.key}
                                            onClick={() => handleConciliacionSort(col.key)}
                                            title={`Ordenar por ${col.label}`}
                                            style={{
                                                padding: '0.5rem 0.65rem',
                                                textAlign: col.align,
                                                fontSize: '0.74rem',
                                                textTransform: 'uppercase',
                                                cursor: 'pointer',
                                                userSelect: 'none'
                                            }}
                                        >
                                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                                                <span>{col.label}</span>
                                                {renderSortIndicator(conciliacionSort, col.key)}
                                            </div>
                                        </th>
                                    ))}
                                    <th style={{ padding: '0.5rem 0.65rem', textAlign: 'center', fontSize: '0.74rem', textTransform: 'uppercase' }}>ACCIONES</th>
                                </tr>
                            </thead>
                            <tbody>
                                {sortedConciliacionOrders.map(o => (
                                    <tr key={o.id || o.numero_orden} style={{ borderBottom: '1px solid var(--border)' }}>
                                        <td style={{ padding: '0.5rem 0.65rem', fontWeight: 'bold', color: 'var(--primary)' }}>
                                            #{o.numero_orden}
                                            {o.factura_numero && <div style={{ fontSize: '0.7rem', color: '#2563eb' }}>Fac: {o.factura_numero}</div>}
                                        </td>
                                        <td style={{ padding: '0.5rem 0.65rem' }}>{o.estacion_nombre}</td>
                                        <td style={{ padding: '0.5rem 0.65rem' }}>
                                            <select
                                                value={o.tipo_pago || 'Transferencia'}
                                                disabled={inlineSavingOrderNum === o.numero_orden}
                                                onChange={e => handleInlinePortalMetodoPago(o, e.target.value, o.cuenta_bancaria_id)}
                                                title="Editar método de pago directamente en esta pantalla"
                                                style={{
                                                    height: '30px',
                                                    fontSize: '0.75rem',
                                                    padding: '0 0.45rem',
                                                    borderRadius: '6px',
                                                    border: '1px solid var(--border)',
                                                    background: 'var(--bg-color)',
                                                    color: 'var(--text-color)',
                                                    cursor: 'pointer',
                                                    fontWeight: 600
                                                }}
                                            >
                                                <option value="Transferencia">Transferencia</option>
                                                <option value="Cheque">Cheque</option>
                                                <option value="Efectivo">Efectivo</option>
                                                <option value="Tarjeta">Tarjeta</option>
                                                <option value="Crédito Directo">Crédito Directo</option>
                                            </select>
                                        </td>
                                        <td style={{ padding: '0.5rem 0.65rem', fontSize: '0.75rem' }}>
                                            <select
                                                value={o.cuenta_bancaria_id || ''}
                                                disabled={inlineSavingOrderNum === o.numero_orden || Boolean(o.es_conciliado)}
                                                onChange={e => handleInlinePortalMetodoPago(o, o.tipo_pago || 'Transferencia', e.target.value)}
                                                title={o.es_conciliado ? 'Movimiento ya conciliado en banco' : 'Cambiar cuenta bancaria asignada'}
                                                style={{
                                                    height: '30px',
                                                    fontSize: '0.73rem',
                                                    padding: '0 0.45rem',
                                                    borderRadius: '6px',
                                                    border: '1px solid var(--border)',
                                                    background: 'var(--bg-color)',
                                                    color: 'var(--text-color)',
                                                    maxWidth: '245px',
                                                    width: '100%',
                                                    cursor: o.es_conciliado ? 'not-allowed' : 'pointer'
                                                }}
                                            >
                                                <option value="">-- Sin cuenta asignada --</option>
                                                {cuentasBancarias.map(c => (
                                                    <option key={c.corr || c.id} value={c.corr || c.id}>
                                                        {formatCuentaLabel(c)}
                                                    </option>
                                                ))}
                                            </select>
                                        </td>
                                        <td style={{ padding: '0.5rem 0.65rem', fontWeight: 'bold' }}>{o.referencia_pago || o.mov_documento || '-'}</td>
                                        <td style={{ padding: '0.5rem 0.65rem' }}>{fmtDateArray(o.fecha_pago)}</td>
                                        <td style={{ padding: '0.5rem 0.65rem', textAlign: 'right', fontWeight: 'bold', color: '#10b981' }}>
                                            ${numFmt(o.monto_pagado || o.monto_total)}
                                        </td>
                                        <td style={{ padding: '0.5rem 0.65rem', textAlign: 'center' }}>
                                            {o.es_conciliado ? (
                                                <span className="badge" style={{ background: '#059669', color: '#fff', display: 'inline-flex', alignItems: 'center', gap: '0.25rem', padding: '0.2rem 0.5rem', borderRadius: '4px', fontSize: '0.72rem', fontWeight: 'bold' }}>
                                                    <CheckCircle2 size={12} /> CONCILIADO ({fmtDateArray(o.mov_fecha_aplicado)})
                                                </span>
                                            ) : (
                                                <span className="badge" style={{ background: '#f59e0b', color: '#fff', display: 'inline-flex', alignItems: 'center', gap: '0.25rem', padding: '0.2rem 0.5rem', borderRadius: '4px', fontSize: '0.72rem', fontWeight: 'bold' }}>
                                                    <Clock size={12} /> LISTO EN BANCO (PENDIENTE MATCH)
                                                </span>
                                            )}
                                        </td>
                                        <td style={{ padding: '0.5rem 0.65rem', textAlign: 'center' }}>
                                            <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                                                <button
                                                    onClick={() => openVincularPago(o)}
                                                    className="btn-secondary"
                                                    style={{ padding: '3px 8px', fontSize: '0.7rem' }}
                                                >
                                                    Editar Pago
                                                </button>
                                                {!o.es_conciliado && (
                                                    <button
                                                        onClick={() => handleDesvincularPago(o.numero_orden)}
                                                        className="btn-secondary"
                                                        style={{ padding: '3px 8px', fontSize: '0.7rem', color: '#ef4444' }}
                                                    >
                                                        Desvincular
                                                    </button>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                ))}

                                {sortedConciliacionOrders.length === 0 && (
                                    <tr>
                                        <td colSpan="9" style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                                            No hay pagos registrados para órdenes de combustible. Puede vincular un pago desde la pestaña de Órdenes del Portal.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {/* MODAL 1: VINCULAR PAGO & CONCILIACIÓN BANCARIA */}
            <Modal open={showVincularPagoModal} onClose={() => setShowVincularPagoModal(false)} title={`Vincular Pago - Orden #${pagoForm.numero_orden}`}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                    <div style={{ padding: '0.75rem', background: 'rgba(37,99,235,0.08)', borderRadius: '6px', borderLeft: '4px solid #2563eb', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Estación: <b>{pagoForm.estacion_nombre}</b></div>
                            <div style={{ fontSize: '0.85rem', fontWeight: 'bold' }}>Monto de la Orden: ${numFmt(pagoForm.monto_total)}</div>
                        </div>
                        {pagoForm.es_conciliado ? (
                            <span className="badge" style={{ background: '#059669', color: '#fff', padding: '0.25rem 0.5rem', borderRadius: '4px', fontSize: '0.75rem', fontWeight: 'bold' }}>
                                ✓ CONCILIADO EN BANCO
                            </span>
                        ) : null}
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                        <label style={{ fontSize: '0.8rem', fontWeight: 'bold' }}>Cuenta Bancaria (Obligatorio)</label>
                        <select
                            value={pagoForm.cuenta_bancaria_id}
                            onChange={e => setPagoForm({ ...pagoForm, cuenta_bancaria_id: e.target.value })}
                            style={{ padding: '0.5rem', borderRadius: '4px', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)', height: '38px', fontSize: '0.825rem' }}
                        >
                            <option value="">-- Seleccione Cuenta Bancaria --</option>
                            {cuentasBancarias.map(c => (
                                <option key={c.corr || c.id} value={c.corr || c.id}>
                                    {formatCuentaLabel(c)}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div className="form-grid form-grid-2" style={{ gap: '0.75rem' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                            <label style={{ fontSize: '0.8rem', fontWeight: 'bold' }}>Tipo de Pago</label>
                            <select
                                value={pagoForm.tipo_pago}
                                onChange={e => setPagoForm({ ...pagoForm, tipo_pago: e.target.value })}
                                style={{ padding: '0.45rem', borderRadius: '4px', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)', height: '38px', fontSize: '0.825rem' }}
                            >
                                <option value="Transferencia">Transferencia Bancaria (TR)</option>
                                <option value="Cheque">Cheque (CH)</option>
                                <option value="Cargo en Cuenta">Cargo en Cuenta / Débito (NC)</option>
                            </select>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                            <label style={{ fontSize: '0.8rem', fontWeight: 'bold' }}>Referencia / # Documento</label>
                            <input
                                type="text"
                                placeholder="Ej: TR-89218 o # Factura"
                                value={pagoForm.referencia_pago}
                                onChange={e => setPagoForm({ ...pagoForm, referencia_pago: e.target.value })}
                                style={{ padding: '0.45rem', borderRadius: '4px', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)', height: '38px', fontSize: '0.825rem' }}
                            />
                        </div>
                    </div>

                    <div className="form-grid form-grid-2" style={{ gap: '0.75rem' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                            <label style={{ fontSize: '0.8rem', fontWeight: 'bold' }}>Fecha de Pago</label>
                            <input
                                type="date"
                                value={pagoForm.fecha_pago}
                                onChange={e => setPagoForm({ ...pagoForm, fecha_pago: e.target.value })}
                                style={{ padding: '0.45rem', borderRadius: '4px', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)', height: '38px', fontSize: '0.825rem' }}
                            />
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                            <label style={{ fontSize: '0.8rem', fontWeight: 'bold' }}>Monto a Pagar ($)</label>
                            <input
                                type="number"
                                step="0.01"
                                value={pagoForm.monto_pagado}
                                onChange={e => setPagoForm({ ...pagoForm, monto_pagado: e.target.value })}
                                style={{ padding: '0.45rem', borderRadius: '4px', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)', height: '38px', fontSize: '0.825rem', textAlign: 'right', fontWeight: 'bold' }}
                            />
                        </div>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                        <label style={{ fontSize: '0.8rem', fontWeight: 'bold' }}>Observaciones</label>
                        <input
                            type="text"
                            placeholder="Comentario o nota de pago..."
                            value={pagoForm.observaciones}
                            onChange={e => setPagoForm({ ...pagoForm, observaciones: e.target.value })}
                            style={{ padding: '0.45rem', borderRadius: '4px', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)', height: '38px', fontSize: '0.825rem' }}
                        />
                    </div>

                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.8rem', cursor: 'pointer', padding: '0.5rem', background: 'var(--bg-active)', borderRadius: '4px' }}>
                        <input
                            type="checkbox"
                            checked={pagoForm.alistar_conciliacion}
                            onChange={e => setPagoForm({ ...pagoForm, alistar_conciliacion: e.target.checked })}
                            style={{ width: '16px', height: '16px' }}
                        />
                        <span><b>Alistar para Conciliación Bancaria:</b> Genera el movimiento bancario oficial (débito/salida) para conciliar con el extracto bancario.</span>
                    </label>

                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.5rem', flexWrap: 'wrap' }}>
                        <button className="btn-secondary" onClick={() => setShowVincularPagoModal(false)} style={{ flex: '1 1 auto' }}>Cancelar</button>
                        <button className="btn-primary" onClick={handleGuardarPago} style={{ flex: '1 1 auto' }}>Guardar y Vincular Pago</button>
                    </div>
                </div>
            </Modal>

            {/* MODAL 2: AJUSTAR COSTOS QUINCENALES DEL PEDIDO */}
            <Modal open={showAjustarCostosModal} onClose={() => setShowAjustarCostosModal(false)} title={`Ajustar Costos de Combustible - Orden #${costosForm.numero_orden}`}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                        Si el combustible varió de precio en la quincena respecto al costo predeterminado, ingrese los nuevos costos unitarios para recalcular los importes del pedido:
                    </div>

                    <div className="form-grid form-grid-2" style={{ gap: '0.75rem' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                            <label style={{ fontSize: '0.75rem', fontWeight: 'bold' }}>Costo Diesel ($/Gal)</label>
                            <input
                                type="number"
                                step="0.0001"
                                value={costosForm.costo_diesel}
                                onChange={e => setCostosForm({ ...costosForm, costo_diesel: e.target.value })}
                                style={{ padding: '0.4rem', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)', borderRadius: '4px', height: '36px' }}
                            />
                            {costosForm.galones_diesel > 0 && <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Volumen: {numFmt(costosForm.galones_diesel)} gal</span>}
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                            <label style={{ fontSize: '0.75rem', fontWeight: 'bold' }}>Costo Regular ($/Gal)</label>
                            <input
                                type="number"
                                step="0.0001"
                                value={costosForm.costo_regular}
                                onChange={e => setCostosForm({ ...costosForm, costo_regular: e.target.value })}
                                style={{ padding: '0.4rem', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)', borderRadius: '4px', height: '36px' }}
                            />
                            {costosForm.galones_regular > 0 && <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Volumen: {numFmt(costosForm.galones_regular)} gal</span>}
                        </div>
                    </div>

                    <div className="form-grid form-grid-2" style={{ gap: '0.75rem' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                            <label style={{ fontSize: '0.75rem', fontWeight: 'bold' }}>Costo Super ($/Gal)</label>
                            <input
                                type="number"
                                step="0.0001"
                                value={costosForm.costo_super}
                                onChange={e => setCostosForm({ ...costosForm, costo_super: e.target.value })}
                                style={{ padding: '0.4rem', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)', borderRadius: '4px', height: '36px' }}
                            />
                            {costosForm.galones_super > 0 && <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Volumen: {numFmt(costosForm.galones_super)} gal</span>}
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                            <label style={{ fontSize: '0.75rem', fontWeight: 'bold' }}>Costo IonDiesel ($/Gal)</label>
                            <input
                                type="number"
                                step="0.0001"
                                value={costosForm.costo_ion}
                                onChange={e => setCostosForm({ ...costosForm, costo_ion: e.target.value })}
                                style={{ padding: '0.4rem', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)', borderRadius: '4px', height: '36px' }}
                            />
                            {costosForm.galones_ion > 0 && <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Volumen: {numFmt(costosForm.galones_ion)} gal</span>}
                        </div>
                    </div>

                    <div style={{ padding: '0.75rem', background: 'rgba(16,185,129,0.08)', borderRadius: '6px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', border: '1px solid rgba(16,185,129,0.3)' }}>
                        <span style={{ fontSize: '0.85rem', fontWeight: 'bold' }}>Nuevo Total Recalculado:</span>
                        <span style={{ fontSize: '1.15rem', fontWeight: 'bold', color: '#10b981' }}>${numFmt(nuevoTotalCalculado)}</span>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.5rem', flexWrap: 'wrap' }}>
                        <button className="btn-secondary" onClick={() => setShowAjustarCostosModal(false)} style={{ flex: '1 1 auto' }}>Cancelar</button>
                        <button className="btn-primary" onClick={handleGuardarCostos} style={{ flex: '1 1 auto' }}>Aplicar Nuevos Costos</button>
                    </div>
                </div>
            </Modal>

            {/* MODAL 3: REGISTRAR NUEVA QUINCENA DE PRECIOS */}
            <Modal open={showNuevoPrecioModal} onClose={() => setShowNuevoPrecioModal(false)} title="Registrar Ajuste Quincenal de Combustible">
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                    <div className="form-grid form-grid-2" style={{ gap: '0.75rem' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                            <label style={{ fontSize: '0.75rem', fontWeight: 'bold' }}>Desde (Inicio Quincena)</label>
                            <input
                                type="date"
                                value={precioForm.periodo_inicio}
                                onChange={e => setPrecioForm({ ...precioForm, periodo_inicio: e.target.value })}
                                style={{ padding: '0.4rem', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)', borderRadius: '4px', height: '36px' }}
                            />
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                            <label style={{ fontSize: '0.75rem', fontWeight: 'bold' }}>Hasta (Fin Quincena)</label>
                            <input
                                type="date"
                                value={precioForm.periodo_fin}
                                onChange={e => setPrecioForm({ ...precioForm, periodo_fin: e.target.value })}
                                style={{ padding: '0.4rem', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)', borderRadius: '4px', height: '36px' }}
                            />
                        </div>
                    </div>

                    <div className="form-grid form-grid-2" style={{ gap: '0.75rem' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                            <label style={{ fontSize: '0.75rem', fontWeight: 'bold' }}>Precio Diesel ($/Gal)</label>
                            <input
                                type="number"
                                step="0.0001"
                                value={precioForm.precio_diesel}
                                onChange={e => setPrecioForm({ ...precioForm, precio_diesel: e.target.value })}
                                style={{ padding: '0.4rem', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)', borderRadius: '4px', height: '36px' }}
                            />
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                            <label style={{ fontSize: '0.75rem', fontWeight: 'bold' }}>Precio Regular ($/Gal)</label>
                            <input
                                type="number"
                                step="0.0001"
                                value={precioForm.precio_regular}
                                onChange={e => setPrecioForm({ ...precioForm, precio_regular: e.target.value })}
                                style={{ padding: '0.4rem', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)', borderRadius: '4px', height: '36px' }}
                            />
                        </div>
                    </div>

                    <div className="form-grid form-grid-2" style={{ gap: '0.75rem' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                            <label style={{ fontSize: '0.75rem', fontWeight: 'bold' }}>Precio Super ($/Gal)</label>
                            <input
                                type="number"
                                step="0.0001"
                                value={precioForm.precio_super}
                                onChange={e => setPrecioForm({ ...precioForm, precio_super: e.target.value })}
                                style={{ padding: '0.4rem', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)', borderRadius: '4px', height: '36px' }}
                            />
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                            <label style={{ fontSize: '0.75rem', fontWeight: 'bold' }}>Precio IonDiesel ($/Gal)</label>
                            <input
                                type="number"
                                step="0.0001"
                                value={precioForm.precio_ion}
                                onChange={e => setPrecioForm({ ...precioForm, precio_ion: e.target.value })}
                                style={{ padding: '0.4rem', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)', borderRadius: '4px', height: '36px' }}
                            />
                        </div>
                    </div>

                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.8rem', cursor: 'pointer', padding: '0.5rem', background: 'var(--bg-active)', borderRadius: '4px' }}>
                        <input
                            type="checkbox"
                            checked={precioForm.aplicar_a_pedidos_pendientes}
                            onChange={e => setPrecioForm({ ...precioForm, aplicar_a_pedidos_pendientes: e.target.checked })}
                            style={{ width: '16px', height: '16px' }}
                        />
                        <span>Actualizar automáticamente los pedidos pendientes con estos nuevos precios quincenales.</span>
                    </label>

                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.5rem', flexWrap: 'wrap' }}>
                        <button className="btn-secondary" onClick={() => setShowNuevoPrecioModal(false)} style={{ flex: '1 1 auto' }}>Cancelar</button>
                        <button className="btn-primary" onClick={handleGuardarPreciosQuincena} style={{ flex: '1 1 auto' }}>Guardar Precios</button>
                    </div>
                </div>
            </Modal>

            {/* MODAL 4: DETALLE COMPLETO DE ORDEN */}
            <Modal open={showDetalleModal} onClose={() => setShowDetalleModal(false)} title={`Detalle de Orden #${selectedOrderDetalle?.numero_orden || ''}`}>
                {selectedOrderDetalle && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 160px), 1fr))', gap: '0.75rem', padding: '0.75rem', background: 'var(--bg-active)', borderRadius: '6px' }}>
                            <div>
                                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Estación Destino</span>
                                <div style={{ fontSize: '0.85rem', fontWeight: 'bold' }}>{selectedOrderDetalle.estacion_nombre}</div>
                            </div>
                            <div>
                                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Fecha Pedido</span>
                                <div style={{ fontSize: '0.85rem', fontWeight: 'bold' }}>{fmtDateArray(selectedOrderDetalle.fecha_pedido)}</div>
                            </div>
                            <div>
                                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Estado</span>
                                <div>{renderEstadoBadge(selectedOrderDetalle.estado, selectedOrderDetalle.razon_estado)}</div>
                            </div>
                            <div>
                                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Monto Total</span>
                                <div style={{ fontSize: '1rem', fontWeight: 'bold', color: 'var(--primary)' }}>${numFmt(selectedOrderDetalle.monto_total)}</div>
                            </div>
                        </div>

                        {selectedOrderDetalle.razon_estado && (
                            <div style={{ padding: '0.65rem 0.85rem', background: 'rgba(239,68,68,0.08)', borderRadius: '6px', borderLeft: '4px solid #ef4444' }}>
                                <div style={{ fontSize: '0.7rem', fontWeight: 'bold', color: '#ef4444' }}>Motivo / Razón del Estado en Portal:</div>
                                <div style={{ fontSize: '0.825rem', color: 'var(--text)' }}>{selectedOrderDetalle.razon_estado}</div>
                            </div>
                        )}

                        <h4 style={{ margin: '0.5rem 0 0.25rem 0', fontSize: '0.85rem' }}>Desglose de Ítems / Productos</h4>
                        <div className="table-responsive" style={{ maxHeight: '250px', overflowY: 'auto' }}>
                            <table style={{ width: '100%', fontSize: '0.75rem', borderCollapse: 'collapse' }}>
                                <thead>
                                    <tr style={{ background: 'var(--bg-color)', borderBottom: '2px solid var(--border)' }}>
                                        <th style={{ padding: '0.4rem', textAlign: 'left' }}>PRODUCTO</th>
                                        <th style={{ padding: '0.4rem', textAlign: 'right' }}>CANTIDAD</th>
                                        <th style={{ padding: '0.4rem', textAlign: 'right' }}>PRECIO UNIT.</th>
                                        <th style={{ padding: '0.4rem', textAlign: 'right' }}>IMPUESTO</th>
                                        <th style={{ padding: '0.4rem', textAlign: 'right' }}>TOTAL</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {(selectedOrderDetalle.parsedItems || []).map((it, idx) => (
                                        <tr key={idx} style={{ borderBottom: '1px solid var(--border)' }}>
                                            <td style={{ padding: '0.4rem' }}>{it.productName || it.productCode || 'Ítem'}</td>
                                            <td style={{ padding: '0.4rem', textAlign: 'right' }}>{numFmt(it.quantity || it.invoicedQuantity)}</td>
                                            <td style={{ padding: '0.4rem', textAlign: 'right' }}>${numFmt4(it.pricePerUnit)}</td>
                                            <td style={{ padding: '0.4rem', textAlign: 'right' }}>${numFmt(it.totalTaxPerItem || it.totalTax)}</td>
                                            <td style={{ padding: '0.4rem', textAlign: 'right', fontWeight: 'bold' }}>${numFmt(it.totalPrice || it.totalAmountItem)}</td>
                                        </tr>
                                    ))}
                                    {(!selectedOrderDetalle.parsedItems || selectedOrderDetalle.parsedItems.length === 0) && (
                                        <tr>
                                            <td colSpan="5" style={{ padding: '1rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                                                Sin desglose individual de ítems (Orden a granel de combustible).
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.5rem', flexWrap: 'wrap' }}>
                            <button className="btn-secondary" onClick={() => setShowDetalleModal(false)} style={{ flex: '1 1 auto' }}>Cerrar</button>
                        </div>
                    </div>
                )}
            </Modal>

            {/* MODAL 5: CONFIRMAR PEDIDO PROGRAMADO LOCAL */}
            <Modal open={showConfirmModal} onClose={() => setShowConfirmModal(false)} title="Confirmar Transacción">
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                    {pedidoTemp.nombre_estacion_compartida && (
                        <div style={{ padding: '0.6rem 0.8rem', background: 'rgba(59, 130, 246, 0.12)', border: '1px solid rgba(59, 130, 246, 0.35)', borderRadius: '6px', fontSize: '0.78rem', color: '#60a5fa', display: 'flex', alignItems: 'flex-start', gap: '0.5rem' }}>
                            <span style={{ fontSize: '1rem', lineHeight: 1 }}>🤝</span>
                            <div>
                                <b style={{ color: '#93c5fd' }}>Viaje Compartido / Multiparada:</b>
                                <div style={{ marginTop: '0.2rem' }}>
                                    Al confirmar con este número de pedido Puma, se confirmará automáticamente tanto la entrega de esta estación como la de <b>{pedidoTemp.nombre_estacion_compartida}</b>.
                                </div>
                            </div>
                        </div>
                    )}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                        <label style={{ fontSize: '0.8rem', fontWeight: 'bold' }}>NÚMERO DE PEDIDO</label>
                        <input type="text" placeholder="Ingrese número de pedido" value={confirmData.numero_pedido} onChange={e=>setConfirmData({...confirmData, numero_pedido: e.target.value})} style={{ padding: '0.5rem', background: 'var(--bg-color)', color: 'var(--text-color)', border: '1px solid var(--border)', borderRadius: '4px', height: '36px' }} />
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                        <label style={{ fontSize: '0.8rem', fontWeight: 'bold' }}>FORMA DE PAGO</label>
                        <input type="text" placeholder="Ej. CREDITO, EFECTIVO, CHEQUE..." value={confirmData.forma_pago} onChange={e=>setConfirmData({...confirmData, forma_pago: e.target.value})} style={{ padding: '0.5rem', background: 'var(--bg-color)', color: 'var(--text-color)', border: '1px solid var(--border)', borderRadius: '4px', height: '36px' }} />
                    </div>
                    <div className="form-grid form-grid-2">
                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                            <label style={{ fontSize: '0.7rem' }}>Costo D</label>
                            <input type="number" step="0.01" value={confirmData.costo_d} onChange={e=>setConfirmData({...confirmData, costo_d: e.target.value})} onWheel={e => e.target.blur()} style={{ padding:'0.35rem', background: 'var(--bg-color)', color: 'var(--text-color)', border: '1px solid var(--border)', borderRadius: '4px', height: '36px' }}/>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                            <label style={{ fontSize: '0.7rem' }}>Costo R</label>
                            <input type="number" step="0.01" value={confirmData.costo_r} onChange={e=>setConfirmData({...confirmData, costo_r: e.target.value})} onWheel={e => e.target.blur()} style={{ padding:'0.35rem', background: 'var(--bg-color)', color: 'var(--text-color)', border: '1px solid var(--border)', borderRadius: '4px', height: '36px' }}/>
                        </div>
                    </div>
                    <div className="form-grid form-grid-2">
                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                            <label style={{ fontSize: '0.7rem' }}>Costo S</label>
                            <input type="number" step="0.01" value={confirmData.costo_s} onChange={e=>setConfirmData({...confirmData, costo_s: e.target.value})} onWheel={e => e.target.blur()} style={{ padding:'0.35rem', background: 'var(--bg-color)', color: 'var(--text-color)', border: '1px solid var(--border)', borderRadius: '4px', height: '36px' }}/>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                            <label style={{ fontSize: '0.7rem' }}>Costo Ion</label>
                            <input type="number" step="0.01" value={confirmData.costo_i} onChange={e=>setConfirmData({...confirmData, costo_i: e.target.value})} onWheel={e => e.target.blur()} style={{ padding:'0.35rem', background: 'var(--bg-color)', color: 'var(--text-color)', border: '1px solid var(--border)', borderRadius: '4px', height: '36px' }}/>
                        </div>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '1rem', flexWrap: 'wrap' }}>
                        <button className="btn-secondary" onClick={() => setShowConfirmModal(false)} style={{ flex: '1 1 auto' }}>Cancelar</button>
                        <button className="btn-primary" onClick={executeConfirmTransaction} style={{ flex: '1 1 auto' }}>Aplicar Confirmación</button>
                    </div>
                </div>
            </Modal>

            {/* MODAL 6: DIAGNÓSTICO PORTAL PUMA / SALESFORCE */}
            <Modal
                isOpen={showDiagnosticoModal}
                onClose={() => setShowDiagnosticoModal(false)}
                title="Diagnóstico y Credenciales — Portal Puma Energy-Latam"
                size="lg"
                footer={
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', flexWrap: 'wrap', gap: '0.5rem' }}>
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                            VPS IP: <code>5.252.55.29</code> • Usuario: <code>{portalCredsData?.user || inputPortalUser || 'corina.sosah@sipesv.com'}</code>
                        </div>
                        <div style={{ display: 'flex', gap: '0.5rem' }}>
                            <button
                                type="button"
                                className="btn-secondary"
                                onClick={() => setShowDiagnosticoModal(false)}
                                style={{ height: '36px', padding: '0 1rem', fontSize: '0.8rem' }}
                            >
                                Cerrar
                            </button>
                            <button
                                type="button"
                                className="btn-primary"
                                onClick={fetchDiagnostico}
                                disabled={isLoadingDiagnostico}
                                style={{ height: '36px', padding: '0 1rem', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}
                            >
                                <RefreshCw size={14} className={isLoadingDiagnostico ? 'spin' : ''} />
                                Probar Conexión Ahora
                            </button>
                        </div>
                    </div>
                }
            >
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', padding: '0.25rem 0' }}>
                    {/* Tarjeta de Gestión de Credenciales del Portal */}
                    <div className="card glass" style={{
                        padding: '1rem',
                        borderLeft: portalCredsData?.configured ? '4px solid #10b981' : '4px solid #f59e0b',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.75rem',
                        background: 'rgba(0,0,0,0.02)'
                    }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                                <Lock size={16} color={portalCredsData?.configured ? '#10b981' : '#f59e0b'} />
                                <span style={{ fontWeight: 'bold', fontSize: '0.875rem' }}>
                                    Credenciales de Acceso a Salesforce / Puma Energy
                                </span>
                            </div>
                            <span className={`badge ${portalCredsData?.configured ? 'badge-success' : 'badge-warning'}`} style={{ fontSize: '0.72rem', padding: '0.2rem 0.5rem' }}>
                                {portalCredsData?.configured
                                    ? (portalCredsData.source === 'database' ? 'Configurada en BD' : 'Configurada en Servidor')
                                    : 'Pendiente de Configurar'}
                            </span>
                        </div>
                        <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)', lineHeight: '1.4' }}>
                            Ingrese el usuario y contraseña del portal Puma Energy-Latam para sincronizar pedidos en vivo. Se guardan directamente en el servidor sin necesidad de acceder por consola SSH.
                        </p>
                        <form onSubmit={handleSavePortalCreds} style={{ display: 'flex', gap: '0.6rem', alignItems: 'flex-end', flexWrap: 'wrap' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', flex: '1 1 210px' }}>
                                <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600 }}>Usuario / Correo:</label>
                                <input
                                    type="text"
                                    placeholder="corina.sosah@sipesv.com"
                                    value={inputPortalUser}
                                    onChange={e => setInputPortalUser(e.target.value)}
                                    style={{ height: '36px', padding: '0 0.75rem', fontSize: '0.825rem', borderRadius: '4px', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)' }}
                                />
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', flex: '1 1 210px' }}>
                                <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600 }}>Contraseña:</label>
                                <div style={{ display: 'flex', position: 'relative' }}>
                                    <input
                                        type={showPortalPass ? 'text' : 'password'}
                                        placeholder={portalCredsData?.hasPassword ? '•••••••••••• (dejar vacío para mantener)' : 'Ingrese contraseña'}
                                        value={inputPortalPass}
                                        onChange={e => setInputPortalPass(e.target.value)}
                                        style={{ height: '36px', padding: '0 2.2rem 0 0.75rem', fontSize: '0.825rem', borderRadius: '4px', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)', width: '100%' }}
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowPortalPass(!showPortalPass)}
                                        style={{ position: 'absolute', right: '6px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: '4px' }}
                                        title={showPortalPass ? 'Ocultar contraseña' : 'Ver contraseña'}
                                    >
                                        {showPortalPass ? <EyeOff size={15} /> : <Eye size={15} />}
                                    </button>
                                </div>
                            </div>
                            <button
                                type="submit"
                                className="btn-primary"
                                disabled={isSavingCreds || !inputPortalUser.trim() || !inputPortalPass.trim()}
                                style={{ height: '36px', padding: '0 1rem', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '0.35rem', whiteSpace: 'nowrap' }}
                            >
                                {isSavingCreds ? <RefreshCw size={13} className="spin" /> : <Save size={14} />}
                                Guardar Credenciales
                            </button>
                        </form>
                    </div>

                    {isLoadingDiagnostico ? (
                        <div style={{ padding: '2.5rem 1rem', textAlign: 'center', color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.75rem' }}>
                            <RefreshCw size={28} className="spin" color="var(--primary, #3b82f6)" />
                            <span style={{ fontSize: '0.9rem' }}>Verificando conexión en vivo con el portal de Puma...</span>
                        </div>
                    ) : diagnosticoData ? (
                        <>
                            {/* Estado General */}
                            {(() => {
                                const isConnected = diagnosticoData.status === 'CONECTADO' || diagnosticoData.status === 'CONNECTED';
                                const is2FA = diagnosticoData.status === 'REQUIRES_2FA' || diagnosticoData.requires2FA;
                                const isConfig = diagnosticoData.status === 'CONFIG_REQUIRED';
                                const isInvalid = diagnosticoData.status === 'INVALID_CREDENTIALS';
                                const isBlocked = diagnosticoData.status === 'IP_BLOCKED';

                                return (
                                    <div style={{
                                        padding: '1rem',
                                        borderRadius: '6px',
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: '0.75rem',
                                        background: isConnected
                                            ? 'rgba(34, 197, 94, 0.12)'
                                            : (is2FA || isConfig)
                                            ? 'rgba(245, 158, 11, 0.12)'
                                            : 'rgba(239, 68, 68, 0.12)',
                                        border: `1px solid ${isConnected ? '#22c55e' : (is2FA || isConfig) ? '#f59e0b' : '#ef4444'}`
                                    }}>
                                        {isConnected ? (
                                            <CheckCircle size={24} color="#22c55e" style={{ flexShrink: 0 }} />
                                        ) : is2FA ? (
                                            <Key size={24} color="#f59e0b" style={{ flexShrink: 0 }} />
                                        ) : isConfig ? (
                                            <Lock size={24} color="#f59e0b" style={{ flexShrink: 0 }} />
                                        ) : (
                                            <AlertTriangle size={24} color="#ef4444" style={{ flexShrink: 0 }} />
                                        )}
                                        <div>
                                            <div style={{ fontWeight: 'bold', fontSize: '0.95rem' }}>
                                                {isConnected && '¡Conexión Exitosa y Sesión Activa!'}
                                                {is2FA && 'Autenticación en Dos Pasos (2FA) Requerida'}
                                                {isConfig && 'Credenciales de Acceso Requeridas'}
                                                {isInvalid && 'Credenciales de Acceso Incorrectas'}
                                                {isBlocked && 'Acceso Bloqueado por Política de IP en Salesforce'}
                                                {diagnosticoData.status === 'ERROR' && 'No se pudo conectar con el portal'}
                                                {diagnosticoData.status === 'LOGIN_PENDING' && 'Inicio de Sesión en Proceso'}
                                            </div>
                                            <div style={{ fontSize: '0.825rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                                                {diagnosticoData.message}
                                            </div>
                                        </div>
                                    </div>
                                );
                            })()}

                            {/* Formulario 2FA si se requiere */}
                            {diagnosticoData.requires2FA && (
                                <div className="card glass" style={{ padding: '1rem', borderLeft: '4px solid #f59e0b', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                                    <h4 style={{ margin: 0, fontSize: '0.875rem', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                                        <Key size={16} color="#f59e0b" /> Introducir Código de Verificación OTP
                                    </h4>
                                    <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                        Salesforce envió un código de 5 o 6 dígitos al correo de la cuenta (<b>{portalCredsData?.user || inputPortalUser || 'corina.sosah@sipesv.com'}</b>). Ingréselo aquí para completar el inicio de sesión:
                                    </p>
                                    <form onSubmit={handleSubmit2FACode} style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                                        <input
                                            type="text"
                                            placeholder="Código de verificación (ej. 123456)"
                                            value={twoFactorCode}
                                            onChange={e => setTwoFactorCode(e.target.value)}
                                            style={{ height: '36px', padding: '0 0.75rem', fontSize: '0.85rem', width: '240px', borderRadius: '4px', border: '1px solid var(--border)', background: 'var(--bg-color)', color: 'var(--text-color)' }}
                                            autoFocus
                                        />
                                        <button
                                            type="submit"
                                            className="btn-primary"
                                            disabled={isSubmittingCode || !twoFactorCode.trim()}
                                            style={{ height: '36px', padding: '0 1rem', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}
                                        >
                                            {isSubmittingCode ? <RefreshCw size={13} className="spin" /> : null}
                                            Verificar Código
                                        </button>
                                    </form>
                                </div>
                            )}

                            {/* Dependencias del Servidor Linux VPS si hay error de librerías */}
                            {(diagnosticoData.status === 'ERROR' || String(diagnosticoData.message || '').includes('libatk') || String(diagnosticoData.message || '').includes('librerías')) && (
                                <div className="card glass" style={{ padding: '0.85rem 1rem', borderLeft: '4px solid #ef4444', display: 'flex', flexDirection: 'column', gap: '0.5rem', background: 'rgba(239, 68, 68, 0.05)' }}>
                                    <div style={{ fontSize: '0.825rem', fontWeight: 'bold', color: '#ef4444', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                                        <AlertTriangle size={15} /> Librerías del Sistema Linux Requeridas en el VPS
                                    </div>
                                    <div style={{ fontSize: '0.8rem', color: 'var(--text-color)', lineHeight: '1.4' }}>
                                        En servidores Linux mínimos, el navegador Chrome requiere dependencias del sistema. Para instalarlas de una sola vez, ejecute por terminal SSH en el VPS:
                                        <div style={{ marginTop: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem', background: 'rgba(0,0,0,0.25)', padding: '0.5rem 0.75rem', borderRadius: '4px', overflowX: 'auto' }}>
                                            <code style={{ fontSize: '0.75rem', color: '#10b981', whiteSpace: 'nowrap', flex: 1 }}>
                                                sudo apt-get install -y libasound2t64 libatk1.0-0t64 libatk-bridge2.0-0t64 libcups2t64 libdrm2 libxkbcommon0 libxcomposite1 libxdamage1 libxrandr2 libgbm1 libpango-1.0-0 libcairo2
                                            </code>
                                            <button
                                                type="button"
                                                className="btn-secondary"
                                                onClick={() => {
                                                    navigator.clipboard.writeText('sudo apt-get install -y libasound2t64 libatk1.0-0t64 libatk-bridge2.0-0t64 libcups2t64 libdrm2 libxkbcommon0 libxcomposite1 libxdamage1 libxrandr2 libgbm1 libpango-1.0-0 libcairo2');
                                                    addToast('Comando copiado al portapapeles', 'info');
                                                }}
                                                style={{ height: '28px', padding: '0 0.5rem', fontSize: '0.72rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }}
                                            >
                                                <Copy size={12} /> Copiar
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* Información para Usuarios del Portal Puma */}
                            <div className="card glass" style={{ padding: '0.85rem 1rem', display: 'flex', flexDirection: 'column', gap: '0.45rem', background: 'rgba(59, 130, 246, 0.05)', borderLeft: '4px solid #3b82f6' }}>
                                <div style={{ fontSize: '0.825rem', fontWeight: 'bold', color: 'var(--text-color)' }}>
                                    Autenticación Directa como Usuario del Portal (Sin requerir permisos de administrador)
                                </div>
                                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', lineHeight: '1.4' }}>
                                    Como usuario del portal de clientes (<b>corina.sosah@sipesv.com</b>), <b>no necesita ningún acceso técnico de administrador en Puma o Salesforce</b>:
                                    <ol style={{ margin: '0.35rem 0 0 1.2rem', padding: 0 }}>
                                        <li>Ingrese la contraseña con la que ingresa Corina en <code>customerportal.energy-latam.com</code> en la sección de arriba y pulse <b>Guardar Credenciales</b>.</li>
                                        <li>Haga clic en <b>Probar Conexión Ahora</b> para que el servidor inicie sesión.</li>
                                        <li>Si Puma solicita verificación por correo, recibirá un código de 6 dígitos en <code>corina.sosah@sipesv.com</code>. Ingréselo en el recuadro superior y pulse <b>Verificar Código</b>.</li>
                                        <li>La sesión quedará guardada de forma persistente en el servidor para sincronizar todos los pedidos y precios automáticamente.</li>
                                    </ol>
                                </div>
                            </div>

                            {/* Mini Captura del Navegador del Servidor */}
                            {(diagnosticoData.screenshot || diagnosticoData.screenshotBase64) && (
                                <div className="card glass" style={{ padding: '0.75rem 1rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                                    <div style={{ fontSize: '0.78rem', fontWeight: 'bold', color: 'var(--text-muted)' }}>
                                        Captura en vivo del navegador en el VPS:
                                    </div>
                                    <div style={{ maxHeight: '240px', overflowY: 'auto', border: '1px solid var(--border)', borderRadius: '4px', background: '#000' }}>
                                        <img
                                            src={(diagnosticoData.screenshot || diagnosticoData.screenshotBase64).startsWith('data:')
                                                ? (diagnosticoData.screenshot || diagnosticoData.screenshotBase64)
                                                : `data:image/png;base64,${diagnosticoData.screenshot || diagnosticoData.screenshotBase64}`}
                                            alt="Captura de pantalla de portal Puma"
                                            style={{ width: '100%', height: 'auto', display: 'block' }}
                                        />
                                    </div>
                                </div>
                            )}
                        </>
                    ) : null}
                </div>
            </Modal>

            <Modal
                isOpen={Boolean(promedioDetalleModal)}
                onClose={() => setPromedioDetalleModal(null)}
                title={`Desglose de Venta Promedio — ${promedioDetalleModal?.stationTitle || ''}`}
                size="md"
                footer={
                    <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => setPromedioDetalleModal(null)}
                        style={{ height: '36px', padding: '0 1rem', fontSize: '0.8rem' }}
                    >
                        Cerrar
                    </button>
                }
            >
                {promedioDetalleModal?.matrixData?.meta && (() => {
                    const meta = promedioDetalleModal.matrixData.meta;
                    const days = Array.isArray(meta.desglose_diario) ? meta.desglose_diario : [];
                    const tot = meta.totales_ventana || {};
                    const md = promedioDetalleModal.matrixData;
                    return (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', fontSize: '0.8rem' }}>
                            <div style={{ padding: '0.65rem 0.85rem', borderRadius: '6px', background: 'rgba(124, 58, 237, 0.08)', border: '1px solid rgba(124, 58, 237, 0.25)' }}>
                                <div>
                                    <b>Ventana evaluada:</b> {fmtDateArray(meta.fecha_desde)} al {fmtDateArray(meta.fecha_hasta)} ({meta.dias_activos} días completos cerrados).
                                </div>
                                <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                                    Suma los galones vendidos de todas las pistolas/grados asociados a cada tanque (incluyendo Diesel Auto, Full y Especial/Master), netos de calibraciones y excluyendo el día en curso.
                                </div>
                            </div>
                            <div className="table-responsive">
                                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.76rem', minWidth: '420px' }}>
                                    <thead>
                                        <tr style={{ background: 'var(--bg-color)', borderBottom: '2px solid var(--border)' }}>
                                            <th style={{ padding: '0.45rem 0.5rem', textAlign: 'left' }}>FECHA</th>
                                            <th style={{ padding: '0.45rem 0.5rem', textAlign: 'right', color: '#d97706' }}>DIESEL</th>
                                            <th style={{ padding: '0.45rem 0.5rem', textAlign: 'right', color: '#059669' }}>REGULAR</th>
                                            <th style={{ padding: '0.45rem 0.5rem', textAlign: 'right', color: '#dc2626' }}>SUPER</th>
                                            <th style={{ padding: '0.45rem 0.5rem', textAlign: 'right', color: '#7c3aed' }}>ION</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {days.map(row => (
                                            <tr key={row.fecha} style={{ borderBottom: '1px solid var(--border)' }}>
                                                <td style={{ padding: '0.4rem 0.5rem', fontWeight: 600 }}>{fmtDateArray(row.fecha)}</td>
                                                <td style={{ padding: '0.4rem 0.5rem', textAlign: 'right' }}>{numFmt(row.D)}</td>
                                                <td style={{ padding: '0.4rem 0.5rem', textAlign: 'right' }}>{numFmt(row.R)}</td>
                                                <td style={{ padding: '0.4rem 0.5rem', textAlign: 'right' }}>{numFmt(row.S)}</td>
                                                <td style={{ padding: '0.4rem 0.5rem', textAlign: 'right' }}>{numFmt(row.I)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                    <tfoot>
                                        <tr style={{ background: 'rgba(0,0,0,0.03)', borderTop: '2px solid var(--border)', fontWeight: 'bold' }}>
                                            <td style={{ padding: '0.45rem 0.5rem' }}>Total ({meta.dias_activos} días)</td>
                                            <td style={{ padding: '0.45rem 0.5rem', textAlign: 'right' }}>{numFmt(tot.D)}</td>
                                            <td style={{ padding: '0.45rem 0.5rem', textAlign: 'right' }}>{numFmt(tot.R)}</td>
                                            <td style={{ padding: '0.45rem 0.5rem', textAlign: 'right' }}>{numFmt(tot.S)}</td>
                                            <td style={{ padding: '0.45rem 0.5rem', textAlign: 'right' }}>{numFmt(tot.I)}</td>
                                        </tr>
                                        <tr style={{ background: 'rgba(124, 58, 237, 0.08)', fontWeight: 'bold', color: '#7c3aed' }}>
                                            <td style={{ padding: '0.45rem 0.5rem' }}>Promedio Diario (÷ {meta.dias_activos})</td>
                                            <td style={{ padding: '0.45rem 0.5rem', textAlign: 'right' }}>{numFmt(md.D?.promedio)}</td>
                                            <td style={{ padding: '0.45rem 0.5rem', textAlign: 'right' }}>{numFmt(md.R?.promedio)}</td>
                                            <td style={{ padding: '0.45rem 0.5rem', textAlign: 'right' }}>{numFmt(md.S?.promedio)}</td>
                                            <td style={{ padding: '0.45rem 0.5rem', textAlign: 'right' }}>{numFmt(md.I?.promedio)}</td>
                                        </tr>
                                    </tfoot>
                                </table>
                            </div>
                        </div>
                    );
                })()}
            </Modal>

            {/* Modal: Histórico de Inventarios de Tanques (ADM-0036) */}
            <Modal
                isOpen={Boolean(inventarioHistorialModal)}
                onClose={() => setInventarioHistorialModal(null)}
                title={
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                        <Calendar size={18} color="#0284c7" />
                        <span>Histórico de Inventarios — {inventarioHistorialModal?.stationTitle || ''}</span>
                    </span>
                }
                size="xl"
                footer={
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', flexWrap: 'wrap', gap: '0.5rem' }}>
                        <span style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                            {invHistData?.fuente === 'saas'
                                ? 'Fuente: Cierres de turno (lectura final de tanque por día/turno)'
                                : invHistData?.fuente === 'external'
                                    ? 'Fuente: Lecturas de tanque RRS (último turno del día)'
                                    : 'Consulte cualquier rango de hasta 90 días'}
                        </span>
                        <button
                            type="button"
                            className="btn-secondary"
                            onClick={() => setInventarioHistorialModal(null)}
                            style={{ height: '36px', padding: '0 1rem', fontSize: '0.8rem' }}
                        >
                            Cerrar
                        </button>
                    </div>
                }
            >
                {inventarioHistorialModal && (() => {
                    const diasList = Array.isArray(invHistData?.dias) ? invHistData.dias : [];
                    const ultimoDia = diasList[0] || null;
                    const diaAnterior = diasList[1] || null;
                    const fuelDefs = [
                        { key: 'D', label: 'Diésel', color: '#d97706' },
                        { key: 'R', label: 'Regular', color: '#059669' },
                        { key: 'S', label: 'Súper', color: '#dc2626' },
                        { key: 'I', label: 'Ion', color: '#7c3aed' }
                    ];
                    const hasIonAny = diasList.some(d => (Number(d.inventario?.I) || 0) > 0 || (Number(d.recarga?.I) || 0) > 0);
                    const shiftRows = diasList.flatMap(d => (d.turnos || []).slice().reverse().map(t => ({ ...t, dayFecha: d.fecha })));

                    return (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', fontSize: '0.8rem' }}>
                            {/* Barra compacta de rango y vista */}
                            <div
                                className="card glass"
                                style={{
                                    padding: '0.7rem 0.9rem',
                                    display: 'flex',
                                    flexWrap: 'wrap',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    gap: '0.6rem'
                                }}
                            >
                                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                                    {[7, 15, 30, 60].map((dNum) => {
                                        const active = invHistDias === dNum;
                                        return (
                                            <button
                                                key={dNum}
                                                type="button"
                                                disabled={invHistLoading}
                                                onClick={() => {
                                                    setInvHistDias(dNum);
                                                    fetchInventarioHistorial(inventarioHistorialModal.stationId, {
                                                        hasta: fechaServidor || todayStr(),
                                                        dias: dNum
                                                    });
                                                }}
                                                style={{
                                                    height: '32px',
                                                    padding: '0 0.65rem',
                                                    borderRadius: '6px',
                                                    fontSize: '0.76rem',
                                                    fontWeight: 'bold',
                                                    cursor: 'pointer',
                                                    border: active ? '1px solid var(--primary)' : '1px solid var(--border)',
                                                    background: active ? 'var(--primary)' : 'var(--bg-secondary)',
                                                    color: active ? '#fff' : 'var(--text-color, var(--text))'
                                                }}
                                            >
                                                {dNum} días
                                            </button>
                                        );
                                    })}
                                </div>

                                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                                    <input
                                        type="date"
                                        value={invHistDesde}
                                        onChange={(e) => setInvHistDesde(e.target.value)}
                                        style={{ height: '34px', width: '130px', fontSize: '0.78rem', padding: '0 0.45rem' }}
                                        title="Fecha desde"
                                    />
                                    <span style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>a</span>
                                    <input
                                        type="date"
                                        value={invHistHasta}
                                        onChange={(e) => setInvHistHasta(e.target.value)}
                                        style={{ height: '34px', width: '130px', fontSize: '0.78rem', padding: '0 0.45rem' }}
                                        title="Fecha hasta"
                                    />
                                    <button
                                        type="button"
                                        className="btn-primary"
                                        disabled={invHistLoading || !invHistDesde || !invHistHasta}
                                        onClick={() => {
                                            setInvHistDias(0);
                                            fetchInventarioHistorial(inventarioHistorialModal.stationId, {
                                                desde: invHistDesde,
                                                hasta: invHistHasta
                                            });
                                        }}
                                        style={{ height: '34px', padding: '0 0.85rem', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                                    >
                                        <RefreshCw size={13} className={invHistLoading ? 'spin' : ''} />
                                        <span>Consultar</span>
                                    </button>
                                </div>

                                <div style={{ display: 'inline-flex', padding: '2px', background: 'var(--bg-secondary)', border: '1px solid var(--border)', borderRadius: '6px', gap: '2px' }}>
                                    {[
                                        { id: 'dia', label: 'Por día (cierre)' },
                                        { id: 'turno', label: 'Por turno (T1–T3)' }
                                    ].map(mode => (
                                        <button
                                            key={mode.id}
                                            type="button"
                                            onClick={() => setInvHistViewMode(mode.id)}
                                            style={{
                                                height: '28px',
                                                padding: '0 0.65rem',
                                                fontSize: '0.74rem',
                                                fontWeight: 700,
                                                border: 'none',
                                                borderRadius: '5px',
                                                cursor: 'pointer',
                                                background: invHistViewMode === mode.id ? '#0284c7' : 'transparent',
                                                color: invHistViewMode === mode.id ? '#fff' : 'var(--text-muted)'
                                            }}
                                        >
                                            {mode.label}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Tarjetas rápidas: Cierre más reciente vs Día anterior */}
                            {!invHistLoading && ultimoDia && (
                                <div className="form-grid form-grid-2" style={{ gap: '0.65rem' }}>
                                    {[
                                        { title: 'Último cierre registrado', row: ultimoDia, accent: '#0284c7', bg: 'rgba(14, 165, 233, 0.08)', border: 'rgba(14, 165, 233, 0.35)' },
                                        ...(diaAnterior ? [{ title: 'Día anterior', row: diaAnterior, accent: '#7c3aed', bg: 'rgba(124, 58, 237, 0.08)', border: 'rgba(124, 58, 237, 0.35)' }] : [])
                                    ].map(card => (
                                        <div
                                            key={card.title}
                                            style={{
                                                padding: '0.65rem 0.85rem',
                                                borderRadius: '8px',
                                                background: card.bg,
                                                border: `1px solid ${card.border}`,
                                                display: 'flex',
                                                flexDirection: 'column',
                                                gap: '0.35rem'
                                            }}
                                        >
                                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.3rem' }}>
                                                <span style={{ fontSize: '0.73rem', fontWeight: 'bold', textTransform: 'uppercase', color: card.accent }}>
                                                    {card.title}: {fmtDateArray(card.row.fecha)}
                                                </span>
                                                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                                                    Turno T{card.row.ultimo_turno}{card.row.hora_datos ? ` • ${card.row.hora_datos}` : ''}
                                                </span>
                                            </div>
                                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.7rem', fontSize: '0.78rem' }}>
                                                {fuelDefs.filter(f => f.key !== 'I' || hasIonAny).map(f => (
                                                    <div key={f.key} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                                                        <span style={{ color: f.color, fontWeight: 'bold' }}>{f.label}:</span>
                                                        <strong style={{ color: 'var(--text-color, var(--text))' }}>{numFmt(card.row.inventario?.[f.key])}</strong>
                                                    </div>
                                                ))}
                                                <div style={{ marginLeft: 'auto', fontWeight: 'bold', color: card.accent }}>
                                                    Total: {numFmt(card.row.total_galones)} gln
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}

                            {/* Tabla histórica */}
                            <div className="table-responsive" style={{ maxHeight: '420px', overflowY: 'auto', border: '1px solid var(--border)', borderRadius: '8px' }}>
                                {invHistLoading ? (
                                    <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                                        Cargando historial de inventarios...
                                    </div>
                                ) : diasList.length === 0 ? (
                                    <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                                        No se encontraron lecturas de inventario cerradas en el rango seleccionado ({fmtDateArray(invHistDesde)} al {fmtDateArray(invHistHasta)}).
                                    </div>
                                ) : invHistViewMode === 'dia' ? (
                                    <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '760px' }}>
                                        <thead>
                                            <tr style={{ background: 'var(--bg-secondary)', borderBottom: '2px solid var(--border)' }}>
                                                <th style={{ padding: '0.45rem 0.5rem', textAlign: 'left', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em' }}>FECHA</th>
                                                <th style={{ padding: '0.45rem 0.5rem', textAlign: 'left', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em' }}>CIERRE</th>
                                                <th style={{ padding: '0.45rem 0.5rem', textAlign: 'right', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', color: '#d97706' }}>DIESEL</th>
                                                <th style={{ padding: '0.45rem 0.5rem', textAlign: 'right', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', color: '#059669' }}>REGULAR</th>
                                                <th style={{ padding: '0.45rem 0.5rem', textAlign: 'right', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', color: '#dc2626' }}>SUPER</th>
                                                <th style={{ padding: '0.45rem 0.5rem', textAlign: 'right', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', color: '#7c3aed' }}>ION</th>
                                                <th style={{ padding: '0.45rem 0.5rem', textAlign: 'right', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', color: 'var(--primary)' }}>TOTAL GLN</th>
                                                <th style={{ padding: '0.45rem 0.5rem', textAlign: 'left', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em' }}>RECARGAS DEL DÍA</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {diasList.map((day, idx) => {
                                                const isExpanded = Boolean(invHistExpandedDays[day.fecha]);
                                                const isYesterdayRow = idx === 1;
                                                const recargasBadges = fuelDefs
                                                    .filter(f => (Number(day.recarga?.[f.key]) || 0) > 0)
                                                    .map(f => ({ ...f, val: Number(day.recarga[f.key]) }));
                                                return (
                                                    <React.Fragment key={day.fecha}>
                                                        <tr
                                                            onClick={() => toggleInvHistDay(day.fecha)}
                                                            style={{
                                                                borderBottom: '1px solid var(--border)',
                                                                cursor: 'pointer',
                                                                background: isYesterdayRow ? 'rgba(124, 58, 237, 0.05)' : (idx === 0 ? 'rgba(14, 165, 233, 0.06)' : 'transparent')
                                                            }}
                                                            title="Clic para desplegar el detalle por turno (T1, T2, T3)"
                                                        >
                                                            <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', fontWeight: 700, whiteSpace: 'nowrap' }}>
                                                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                                                                    {isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                                                                    <span>{fmtDateArray(day.fecha)}</span>
                                                                    {idx === 0 && (
                                                                        <span style={{ fontSize: '0.65rem', padding: '0.1rem 0.35rem', borderRadius: '4px', background: 'rgba(14, 165, 233, 0.16)', color: '#0284c7', fontWeight: 'bold' }}>
                                                                            Último
                                                                        </span>
                                                                    )}
                                                                    {isYesterdayRow && (
                                                                        <span style={{ fontSize: '0.65rem', padding: '0.1rem 0.35rem', borderRadius: '4px', background: 'rgba(124, 58, 237, 0.16)', color: '#7c3aed', fontWeight: 'bold' }}>
                                                                            Día ant.
                                                                        </span>
                                                                    )}
                                                                </span>
                                                            </td>
                                                            <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.76rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                                                                <strong style={{ color: 'var(--text-color, var(--text))' }}>T{day.ultimo_turno}</strong>
                                                                {day.hora_datos ? ` · ${day.hora_datos}` : ''}
                                                                <span style={{ marginLeft: '0.3rem', opacity: 0.7 }}>({day.turnos_count}t)</span>
                                                            </td>
                                                            <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', fontWeight: 'bold' }}>{numFmt(day.inventario?.D)}</td>
                                                            <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', fontWeight: 'bold' }}>{numFmt(day.inventario?.R)}</td>
                                                            <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', fontWeight: 'bold' }}>{numFmt(day.inventario?.S)}</td>
                                                            <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', fontWeight: (Number(day.inventario?.I) || 0) > 0 ? 'bold' : 'normal', color: (Number(day.inventario?.I) || 0) > 0 ? 'var(--text-color, var(--text))' : 'var(--text-muted)' }}>
                                                                {(Number(day.inventario?.I) || 0) > 0 ? numFmt(day.inventario?.I) : '—'}
                                                            </td>
                                                            <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', fontWeight: 'bold', color: 'var(--primary)' }}>
                                                                {numFmt(day.total_galones)}
                                                            </td>
                                                            <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem' }}>
                                                                {recargasBadges.length > 0 ? (
                                                                    <div style={{ display: 'inline-flex', flexWrap: 'wrap', gap: '0.25rem' }}>
                                                                        {recargasBadges.map(rb => (
                                                                            <span
                                                                                key={rb.key}
                                                                                style={{
                                                                                    padding: '0.1rem 0.35rem',
                                                                                    borderRadius: '4px',
                                                                                    fontSize: '0.68rem',
                                                                                    fontWeight: 'bold',
                                                                                    background: 'rgba(16, 185, 129, 0.14)',
                                                                                    color: '#059669',
                                                                                    border: '1px solid rgba(16, 185, 129, 0.35)'
                                                                                }}
                                                                            >
                                                                                +{numFmt(rb.val, 0)} {rb.key}
                                                                            </span>
                                                                        ))}
                                                                    </div>
                                                                ) : (
                                                                    <span style={{ color: 'var(--text-muted)' }}>—</span>
                                                                )}
                                                            </td>
                                                        </tr>
                                                        {isExpanded && (day.turnos || []).map(sh => {
                                                            const shRecs = fuelDefs.filter(f => (Number(sh.recarga?.[f.key]) || 0) > 0);
                                                            return (
                                                                <tr key={`${day.fecha}-T${sh.turno}`} style={{ background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border)', fontSize: '0.75rem' }}>
                                                                    <td style={{ padding: '0.35rem 0.5rem 0.35rem 1.75rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                                                                        Turno {sh.turno}
                                                                    </td>
                                                                    <td style={{ padding: '0.35rem 0.5rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                                                                        {sh.hora_datos || '—'}
                                                                    </td>
                                                                    {['D', 'R', 'S', 'I'].map(fk => (
                                                                        <td key={fk} style={{ padding: '0.35rem 0.5rem', textAlign: 'right' }}>
                                                                            <div style={{ fontWeight: 600 }}>{numFmt(sh.inventario?.[fk])}</div>
                                                                            <div style={{ fontSize: '0.66rem', color: 'var(--text-muted)' }}>
                                                                                Ini: {numFmt(sh.inicial?.[fk], 0)}
                                                                                {(Number(sh.consumo?.[fk]) || 0) > 0 ? ` · -${numFmt(sh.consumo[fk], 0)}` : ''}
                                                                            </div>
                                                                        </td>
                                                                    ))}
                                                                    <td style={{ padding: '0.35rem 0.5rem', textAlign: 'right', fontWeight: 600, color: 'var(--primary)' }}>
                                                                        {numFmt(sh.total_galones)}
                                                                    </td>
                                                                    <td style={{ padding: '0.35rem 0.5rem', fontSize: '0.7rem' }}>
                                                                        {shRecs.length > 0
                                                                            ? shRecs.map(f => `+${numFmt(sh.recarga[f.key], 0)} ${f.key}`).join(' · ')
                                                                            : '—'}
                                                                    </td>
                                                                </tr>
                                                            );
                                                        })}
                                                    </React.Fragment>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                ) : (
                                    <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '820px' }}>
                                        <thead>
                                            <tr style={{ background: 'var(--bg-secondary)', borderBottom: '2px solid var(--border)' }}>
                                                <th style={{ padding: '0.45rem 0.5rem', textAlign: 'left', fontSize: '0.74rem', textTransform: 'uppercase' }}>FECHA</th>
                                                <th style={{ padding: '0.45rem 0.5rem', textAlign: 'left', fontSize: '0.74rem', textTransform: 'uppercase' }}>TURNO / HORA</th>
                                                <th style={{ padding: '0.45rem 0.5rem', textAlign: 'right', fontSize: '0.74rem', textTransform: 'uppercase', color: '#d97706' }}>DIESEL</th>
                                                <th style={{ padding: '0.45rem 0.5rem', textAlign: 'right', fontSize: '0.74rem', textTransform: 'uppercase', color: '#059669' }}>REGULAR</th>
                                                <th style={{ padding: '0.45rem 0.5rem', textAlign: 'right', fontSize: '0.74rem', textTransform: 'uppercase', color: '#dc2626' }}>SUPER</th>
                                                <th style={{ padding: '0.45rem 0.5rem', textAlign: 'right', fontSize: '0.74rem', textTransform: 'uppercase', color: '#7c3aed' }}>ION</th>
                                                <th style={{ padding: '0.45rem 0.5rem', textAlign: 'right', fontSize: '0.74rem', textTransform: 'uppercase', color: 'var(--primary)' }}>TOTAL GLN</th>
                                                <th style={{ padding: '0.45rem 0.5rem', textAlign: 'left', fontSize: '0.74rem', textTransform: 'uppercase' }}>RECARGA</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {shiftRows.map(sh => {
                                                const shRecs = fuelDefs.filter(f => (Number(sh.recarga?.[f.key]) || 0) > 0);
                                                return (
                                                    <tr key={`${sh.dayFecha}-shift-${sh.turno}`} style={{ borderBottom: '1px solid var(--border)' }}>
                                                        <td style={{ padding: '0.4rem 0.5rem', fontSize: '0.78rem', fontWeight: 600, whiteSpace: 'nowrap' }}>
                                                            {fmtDateArray(sh.dayFecha)}
                                                        </td>
                                                        <td style={{ padding: '0.4rem 0.5rem', fontSize: '0.76rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                                                            <strong style={{ color: 'var(--text-color, var(--text))' }}>T{sh.turno}</strong>
                                                            {sh.hora_datos ? ` · ${sh.hora_datos}` : ''}
                                                        </td>
                                                        {['D', 'R', 'S', 'I'].map(fk => (
                                                            <td key={fk} style={{ padding: '0.4rem 0.5rem', textAlign: 'right', fontSize: '0.78rem' }}>
                                                                <div style={{ fontWeight: 'bold' }}>{numFmt(sh.inventario?.[fk])}</div>
                                                                <div style={{ fontSize: '0.66rem', color: 'var(--text-muted)' }}>
                                                                    Ini {numFmt(sh.inicial?.[fk], 0)} · -{numFmt(sh.consumo?.[fk], 0)}
                                                                </div>
                                                            </td>
                                                        ))}
                                                        <td style={{ padding: '0.4rem 0.5rem', textAlign: 'right', fontSize: '0.78rem', fontWeight: 'bold', color: 'var(--primary)' }}>
                                                            {numFmt(sh.total_galones)}
                                                        </td>
                                                        <td style={{ padding: '0.4rem 0.5rem', fontSize: '0.72rem', color: '#059669', fontWeight: 600 }}>
                                                            {shRecs.length > 0 ? shRecs.map(f => `+${numFmt(sh.recarga[f.key], 0)} ${f.key}`).join(' · ') : '—'}
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                )}
                            </div>
                        </div>
                    );
                })()}
            </Modal>
        </div>
    );
}

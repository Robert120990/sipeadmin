import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
    Calendar,
    RefreshCw,
    Download,
    Printer,
    Truck,
    DollarSign,
    Fuel,
    Clock,
    AlertTriangle,
    CheckCircle2,
    PlusCircle,
    ArrowUpRight,
    ListChecks,
    BarChart3,
    Sparkles,
    Sliders,
    LayoutGrid,
    Pencil,
    Building2,
    RotateCcw,
    Trash2
} from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../Toast';
import { useConfirm } from '../ConfirmDialog';
import { useViewport } from '../../hooks/useViewport';
import ReportPreviewModal from '../ReportPreviewModal';
import PlanificadorVisualMatrix from './PlanificadorVisualMatrix';
import PlanificadorTripEditorModal from './PlanificadorTripEditorModal';
import { loadXlsx, createPdfDocument } from '../../utils/lazyExport';
import { sanitizeSpreadsheetRows } from '../../utils/exportSanitizer';
import { FUEL_META } from '../../utils/pedidoSuggestionUtils';
import { simulateFuelOrderPlan, buildStationWeekMatrix, getDateInfo } from '../../utils/pedidoPlannerUtils';

const HORIZON_OPTIONS = [
    { days: 7, label: '1 Semana (7 días)' },
    { days: 14, label: 'Quincena (14 días)' },
    { days: 30, label: '1 Mes (30 días)' }
];

const BUFFER_OPTIONS = [
    { val: 0.5, label: '0.5 días (Ajustado)' },
    { val: 1.0, label: '1.0 día' },
    { val: 1.2, label: '1.2 días (Recomendado)' },
    { val: 1.5, label: '1.5 días (Seguro)' },
    { val: 2.0, label: '2.0 días (Holgado)' }
];

const LEAD_OPTIONS = [
    { val: 0, label: 'Mismo día (0d)' },
    { val: 1, label: '1 día antes' },
    { val: 2, label: '2 días antes' }
];

const fmtNum = (v, dec = 0) =>
    (Number(v) || 0).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });

const fmtMoney = (v) =>
    `$${(Number(v) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function UrgencyBadge({ urgency, label }) {
    const styles = {
        HOY: { bg: 'rgba(239, 68, 68, 0.16)', color: '#dc2626', border: '1px solid rgba(239, 68, 68, 0.4)' },
        'MAÑANA': { bg: 'rgba(245, 158, 11, 0.16)', color: '#d97706', border: '1px solid rgba(245, 158, 11, 0.4)' },
        ESTA_SEMANA: { bg: 'rgba(37, 99, 235, 0.14)', color: '#2563eb', border: '1px solid rgba(37, 99, 235, 0.35)' },
        PROXIMO: { bg: 'rgba(100, 116, 139, 0.14)', color: 'var(--text-muted)', border: '1px solid var(--border)' }
    };
    const cfg = styles[urgency] || styles.PROXIMO;
    return (
        <span
            style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.25rem',
                fontSize: '0.72rem',
                fontWeight: 700,
                padding: '0.15rem 0.45rem',
                borderRadius: '999px',
                background: cfg.bg,
                color: cfg.color,
                border: cfg.border,
                whiteSpace: 'nowrap'
            }}
        >
            {urgency === 'HOY' && <AlertTriangle size={11} />}
            <span>{label}</span>
        </span>
    );
}

export default function PlanificadorPipasPanel({
    pipasWithCap = [],
    transportistas = [],
    portalOrders = [],
    preciosCombustible = [],
    initialStation = '',
    onLoadTripIntoForm,
    onTripScheduled
}) {
    const { addToast } = useToast();
    const { confirm } = useConfirm();
    const { isMobile } = useViewport();

    const [loading, setLoading] = useState(true);
    const [snapshot, setSnapshot] = useState(null);
    const [schedulingTripId, setSchedulingTripId] = useState(null);

    // Parámetros de planificación
    const [horizonDays, setHorizonDays] = useState(7);
    const [stationFilter, setStationFilter] = useState(initialStation || 'TODAS');
    const [preferredCarrierId, setPreferredCarrierId] = useState('');
    const [preferredTankerId, setPreferredTankerId] = useState('');
    const [safetyBufferDays, setSafetyBufferDays] = useState(1.2);
    const [leadTimeDays, setLeadTimeDays] = useState(1);
    const [maxBudgetPerTrip, setMaxBudgetPerTrip] = useState('');
    const [demandMultiplierPct, setDemandMultiplierPct] = useState('0');
    const [useWeekdaySeasonality, setUseWeekdaySeasonality] = useState(true);
    const [noSundayDeliveries, setNoSundayDeliveries] = useState(false);
    const [avoidOverflow, setAvoidOverflow] = useState(true);
    const [showAdvanced, setShowAdvanced] = useState(false);
    const [viewMode, setViewMode] = useState('visual'); // 'visual' | 'lista' | 'calendario' | 'resumen'
    const [selectedDayYmd, setSelectedDayYmd] = useState('');

    // Escenario persistente: ajustes de estación + pedidos directos a cliente
    const [scenarioItems, setScenarioItems] = useState([]);
    const [knownClientNames, setKnownClientNames] = useState([]);
    const [savingScenario, setSavingScenario] = useState(false);

    // Modal unificado de inspección / edición / creación
    const [tripModal, setTripModal] = useState({
        open: false,
        mode: 'inspect',
        trip: null,
        createDefaults: null
    });

    // Vista previa PDF Carta (ReportPreviewModal)
    const [previewOpen, setPreviewOpen] = useState(false);
    const [previewBlob, setPreviewBlob] = useState(null);
    const [previewPages, setPreviewPages] = useState(1);
    const [exportingPdf, setExportingPdf] = useState(false);
    const [exportingXlsx, setExportingXlsx] = useState(false);

    const fetchScenarioAdjustments = useCallback(async () => {
        try {
            const res = await api.get('/operaciones/planificador/ajustes');
            setScenarioItems(Array.isArray(res.data?.items) ? res.data.items : []);
            setKnownClientNames(Array.isArray(res.data?.clientNames) ? res.data.clientNames : []);
        } catch {
            // Fallo no bloqueante: mantiene la simulación base disponible
        }
    }, []);

    const fetchConsolidatedSnapshot = useCallback(async (showToast = false) => {
        setLoading(true);
        try {
            const [res] = await Promise.all([
                api.get('/operaciones/pedidos-programados/consolidado'),
                fetchScenarioAdjustments()
            ]);
            setSnapshot(res.data || null);
            if (showToast) {
                addToast('Inventarios y consumos de las estaciones actualizados', 'success');
            }
        } catch (err) {
            addToast(
                err.response?.data?.message || err.response?.data?.error || 'Error al cargar datos consolidados para el planificador',
                'error'
            );
        } finally {
            setLoading(false);
        }
    }, [addToast, fetchScenarioAdjustments]);

    useEffect(() => {
        fetchConsolidatedSnapshot(false);
    }, [fetchConsolidatedSnapshot]);

    const stationOverrides = useMemo(
        () => scenarioItems.filter((it) => it.item_type === 'station_override'),
        [scenarioItems]
    );
    const directClientOrders = useMemo(
        () => scenarioItems.filter((it) => it.item_type === 'direct_client'),
        [scenarioItems]
    );

    useEffect(() => {
        if (stationFilter === 'CLIENTES' && directClientOrders.length === 0) {
            setStationFilter('TODAS');
        }
    }, [stationFilter, directClientOrders.length]);

    const filteredPipasForSelect = useMemo(() => {
        if (!preferredCarrierId) return pipasWithCap;
        return pipasWithCap.filter((p) => String(p.carrier_id) === String(preferredCarrierId));
    }, [pipasWithCap, preferredCarrierId]);

    const plan = useMemo(() => {
        if (!snapshot || !Array.isArray(snapshot.estaciones) || snapshot.estaciones.length === 0) {
            return null;
        }
        return simulateFuelOrderPlan({
            stationsData: snapshot.estaciones,
            startDate: snapshot.fecha_actual,
            horizonDays,
            stationFilter,
            pipas: pipasWithCap,
            carriers: transportistas,
            portalOrders,
            preciosCombustible,
            preferredCarrierId,
            preferredTankerId,
            safetyBufferDays,
            leadTimeDays,
            useWeekdaySeasonality,
            noSundayDeliveries,
            avoidOverflow,
            maxBudgetPerTrip: Number(maxBudgetPerTrip) || 0,
            demandMultiplierPct: Number(demandMultiplierPct) || 0,
            stationOverrides,
            directClientOrders
        });
    }, [
        snapshot,
        horizonDays,
        stationFilter,
        pipasWithCap,
        transportistas,
        portalOrders,
        preciosCombustible,
        preferredCarrierId,
        preferredTankerId,
        safetyBufferDays,
        leadTimeDays,
        useWeekdaySeasonality,
        noSundayDeliveries,
        avoidOverflow,
        maxBudgetPerTrip,
        demandMultiplierPct,
        stationOverrides,
        directClientOrders
    ]);

    // Alinear grilla de calendario de Lunes a Domingo
    const calendarGridCells = useMemo(() => {
        if (!plan?.calendarDays?.length) return [];
        const firstDow = plan.calendarDays[0].dow; // 0=Dom, 1=Lun...6=Sab
        const leadingBlanks = firstDow === 0 ? 6 : firstDow - 1;
        const cells = [];
        for (let i = 0; i < leadingBlanks; i++) {
            cells.push({ empty: true, key: `blank-start-${i}` });
        }
        plan.calendarDays.forEach((d) => cells.push({ empty: false, key: d.ymd, day: d }));
        while (cells.length % 7 !== 0) {
            cells.push({ empty: true, key: `blank-end-${cells.length}` });
        }
        return cells;
    }, [plan]);

    const selectedDayBucket = useMemo(() => {
        if (!plan?.calendarDays?.length || !selectedDayYmd) return null;
        return plan.calendarDays.find((d) => d.ymd === selectedDayYmd) || null;
    }, [plan, selectedDayYmd]);

    const closeTripModal = useCallback(() => {
        setTripModal({ open: false, mode: 'inspect', trip: null, createDefaults: null });
    }, []);

    const openInspectTrip = useCallback((trip) => {
        setTripModal({ open: true, mode: 'inspect', trip, createDefaults: null });
    }, []);

    const openEditTrip = useCallback((trip) => {
        setTripModal({ open: true, mode: 'edit', trip, createDefaults: null });
    }, []);

    const openCreateTrip = useCallback((defaults = {}) => {
        setTripModal({
            open: true,
            mode: 'create',
            trip: null,
            createDefaults: {
                itemType: defaults.itemType || 'direct_client',
                stationId: defaults.stationId || '',
                clientName: defaults.clientName || '',
                brand: defaults.brand || 'OTRA',
                deliveryDate: defaults.deliveryDate || plan?.startDate || ''
            }
        });
    }, [plan?.startDate]);

    const handleSaveScenarioItem = useCallback(async (payload, existingId = null) => {
        setSavingScenario(true);
        try {
            if (existingId) {
                await api.put(`/operaciones/planificador/ajustes/${existingId}`, payload);
            } else {
                await api.post('/operaciones/planificador/ajustes', payload);
            }
            await fetchScenarioAdjustments();
            closeTripModal();
            addToast(
                payload.item_type === 'direct_client'
                    ? (existingId ? 'Pedido directo actualizado (sin afectar estaciones)' : 'Pedido directo a cliente agregado')
                    : 'Ajuste aplicado y proyección recalculada',
                'success'
            );
        } catch (err) {
            addToast(err.response?.data?.message || 'Error al guardar ajuste del planificador', 'error');
        } finally {
            setSavingScenario(false);
        }
    }, [addToast, closeTripModal, fetchScenarioAdjustments]);

    const handleDeleteScenarioItem = useCallback(async (id, tripObj = null) => {
        if (!id) return;
        setSavingScenario(true);
        try {
            await api.delete(`/operaciones/planificador/ajustes/${id}`);
            await fetchScenarioAdjustments();
            closeTripModal();
            addToast(
                tripObj?.isDirectClient
                    ? 'Pedido directo eliminado del plan'
                    : 'Ajuste eliminado y proyección recalculada',
                'success'
            );
        } catch (err) {
            addToast(err.response?.data?.message || 'Error al eliminar ajuste', 'error');
        } finally {
            setSavingScenario(false);
        }
    }, [addToast, closeTripModal, fetchScenarioAdjustments]);

    const handleRestoreAiTrip = useCallback(async (trip) => {
        if (!trip?.overrideId) return;
        setSavingScenario(true);
        try {
            await api.delete(`/operaciones/planificador/ajustes/${trip.overrideId}`);
            await fetchScenarioAdjustments();
            closeTripModal();
            addToast('Viaje restaurado a la sugerencia automática IA', 'success');
        } catch (err) {
            addToast(err.response?.data?.message || 'Error al restaurar sugerencia IA', 'error');
        } finally {
            setSavingScenario(false);
        }
    }, [addToast, closeTripModal, fetchScenarioAdjustments]);

    const handleRestoreSkippedDay = useCallback(async (skipOverrideId) => {
        if (!skipOverrideId) return;
        setSavingScenario(true);
        try {
            await api.delete(`/operaciones/planificador/ajustes/${skipOverrideId}`);
            await fetchScenarioAdjustments();
            addToast('Día restaurado a la simulación automática IA', 'success');
        } catch (err) {
            addToast(err.response?.data?.message || 'Error al restaurar el día omitido', 'error');
        } finally {
            setSavingScenario(false);
        }
    }, [addToast, fetchScenarioAdjustments]);

    const handleSkipAiTrip = useCallback(async (trip) => {
        if (!trip || trip.isDirectClient) return;
        setSavingScenario(true);
        try {
            await api.post('/operaciones/planificador/ajustes', {
                item_type: 'station_override',
                action_type: 'skip',
                station_id: String(trip.stationId),
                delivery_date: trip.deliveryDate,
                original_date: trip.deliveryDate,
                notes: 'Viaje IA omitido manualmente'
            });
            await fetchScenarioAdjustments();
            closeTripModal();
            addToast(`Viaje de ${trip.stationName} (${trip.deliveryLabelDM}) omitido; días siguientes recalculados`, 'success');
        } catch (err) {
            addToast(err.response?.data?.message || 'Error al omitir viaje', 'error');
        } finally {
            setSavingScenario(false);
        }
    }, [addToast, closeTripModal, fetchScenarioAdjustments]);

    const handleClearScenario = useCallback(async (scope = 'all') => {
        const msg = scope === 'station_overrides'
            ? '¿Restablecer todas las ediciones/omisiones de estaciones a las sugerencias originales de la IA?'
            : '¿Limpiar todos los ajustes y pedidos directos a cliente del escenario actual?';
        if (!await confirm(msg, { variant: 'danger' })) return;
        setSavingScenario(true);
        try {
            await api.delete(`/operaciones/planificador/ajustes?scope=${scope}`);
            await fetchScenarioAdjustments();
            if (scope === 'all' && stationFilter === 'CLIENTES') {
                setStationFilter('TODAS');
            }
            addToast(
                scope === 'station_overrides'
                    ? 'Sugerencias de estaciones restablecidas a la IA'
                    : 'Escenario del planificador limpiado',
                'success'
            );
        } catch (err) {
            addToast(err.response?.data?.message || 'Error al limpiar escenario', 'error');
        } finally {
            setSavingScenario(false);
        }
    }, [addToast, confirm, fetchScenarioAdjustments, stationFilter]);

    const handleScheduleDirect = async (trip) => {
        if (!trip || trip.isDirectClient || schedulingTripId) return false;
        const carrierId = trip.tanker?.carrier_id || transportistas[0]?.id;
        if (!carrierId) {
            addToast('No se identificó un transportista válido para programar este pedido', 'warning');
            return false;
        }
        const ok = await confirm(
            `¿Programar pedido sugerido para ${trip.stationName} el ${trip.deliveryLabelDMY} (${fmtNum(trip.totalGallons)} gln · Pipa ${trip.tanker.code})?`
        );
        if (!ok) return false;

        setSchedulingTripId(trip.id);
        try {
            const res = await api.post('/operaciones/pedidos/agregar', {
                id_pedido: null,
                id_estacion: trip.stationId,
                fecha: trip.deliveryDate,
                id_transportista: carrierId,
                diesel: trip.alloc.D || 0,
                regular: trip.alloc.R || 0,
                super: trip.alloc.S || 0,
                iondiesel: trip.alloc.I || 0,
                id_calibracion_diesel: trip.tanker.id || null,
                id_calibracion_regular: null,
                id_calibracion_super: null,
                id_calibracion_ion: null,
                es_compartido: false
            });
            if (trip.overrideId) {
                try {
                    await api.delete(`/operaciones/planificador/ajustes/${trip.overrideId}`);
                } catch {
                    // No interrumpir si ya fue eliminado
                }
            }
            addToast(res.data?.message || `Pedido programado para ${trip.stationName} (${trip.deliveryLabelDM})`, 'success');
            await fetchConsolidatedSnapshot(false);
            if (onTripScheduled) onTripScheduled(trip);
            return true;
        } catch (err) {
            addToast(err.response?.data?.message || 'Error al programar el pedido sugerido', 'error');
            return false;
        } finally {
            setSchedulingTripId(null);
        }
    };

    const handleExportExcel = async () => {
        if (!plan || exportingXlsx) return;
        setExportingXlsx(true);
        try {
            const { XLSX } = await loadXlsx();
            const wb = XLSX.utils.book_new();

            const tripsRows = sanitizeSpreadsheetRows(
                plan.trips.map((t, idx) => ({
                    '#': idx + 1,
                    'Tipo': t.isDirectClient ? 'Directo Cliente' : t.isEdited ? 'Estación Editada' : t.isManual ? 'Estación Manual' : 'Estación IA',
                    'Pedir El': `${t.orderDayShort} ${t.orderLabelDMY}`,
                    'Descarga': `${t.deliveryDayShort} ${t.deliveryLabelDMY}`,
                    'Urgencia': t.urgency,
                    'Semana': `Semana ${t.weekIndex}`,
                    'Estación / Cliente': t.stationName,
                    'Pipa': t.tanker.code,
                    'Transportista': t.tanker.carrier_name,
                    'Uso Pipa %': t.utilizationPct,
                    'Diésel (Gln)': t.alloc.D,
                    'Regular (Gln)': t.alloc.R,
                    'Súper (Gln)': t.alloc.S,
                    'Ion Diésel (Gln)': t.alloc.I,
                    'Total (Gln)': t.totalGallons,
                    'Costo Estimado ($)': t.estimatedCost,
                    'Detonante': t.isDirectClient ? 'Despacho Directo' : `${t.triggerFuelLabel} (${t.daysBeforeTrip}d)`,
                    'Compartimientos': t.compartmentSummary
                }))
            );

            const weeklyRows = sanitizeSpreadsheetRows(
                plan.weeklySummary.map((w) => ({
                    'Semana': w.weekLabel,
                    'Rango': `${w.startLabel} - ${w.endLabel}`,
                    'Pipas Sugeridas': w.tripCount,
                    'Ya Programadas': w.existingCount,
                    'Diésel (Gln)': w.gallonsByFuel.D,
                    'Regular (Gln)': w.gallonsByFuel.R,
                    'Súper (Gln)': w.gallonsByFuel.S,
                    'Ion (Gln)': w.gallonsByFuel.I,
                    'Total Galones': w.totalGallons,
                    'Inversión Estimada ($)': w.totalCost
                }))
            );

            const stationRows = sanitizeSpreadsheetRows([
                ...plan.stationSummaries.map((s) => ({
                    'Tipo': 'Estación',
                    'Estación / Cliente': s.stationName,
                    'Pipas Sugeridas': s.tripCount,
                    'Ya Programadas': s.existingCount,
                    'Próximo Pedido': s.nextOrderLabel,
                    'Diésel (Gln)': s.gallonsByFuel.D,
                    'Regular (Gln)': s.gallonsByFuel.R,
                    'Súper (Gln)': s.gallonsByFuel.S,
                    'Ion (Gln)': s.gallonsByFuel.I,
                    'Total Galones': s.totalGallons,
                    'Inversión Estimada ($)': s.totalCost
                })),
                ...(plan.clientSummaries || []).map((c) => ({
                    'Tipo': 'Directo Cliente',
                    'Estación / Cliente': c.stationName,
                    'Pipas Sugeridas': c.tripCount,
                    'Ya Programadas': 0,
                    'Próximo Pedido': c.nextOrderLabel,
                    'Diésel (Gln)': c.gallonsByFuel.D,
                    'Regular (Gln)': c.gallonsByFuel.R,
                    'Súper (Gln)': c.gallonsByFuel.S,
                    'Ion (Gln)': c.gallonsByFuel.I,
                    'Total Galones': c.totalGallons,
                    'Inversión Estimada ($)': c.totalCost
                }))
            ]);

            XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(tripsRows.length ? tripsRows : [{ Mensaje: 'Sin pipas requeridas en el horizonte' }]), 'Cronograma Pipas');
            XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(weeklyRows), 'Flujo Semanal');
            XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(stationRows), 'Por Estacion');

            XLSX.writeFile(wb, `planificador_pipas_${horizonDays}d_${plan.startDate}.xlsx`);
            addToast('Planificación exportada a Excel', 'success');
        } catch (err) {
            addToast('Error al exportar a Excel', 'error');
        } finally {
            setExportingXlsx(false);
        }
    };

    const handlePreviewPdf = async () => {
        if (!plan || exportingPdf) return;
        setExportingPdf(true);
        try {
            const { doc, autoTable } = await createPdfDocument({ orientation: 'landscape', format: 'letter' });
            const startInfo = getDateInfo(plan.startDate);
            const endInfo = getDateInfo(plan.endDate);

            doc.setFontSize(14);
            doc.setTextColor(25, 45, 85);
            doc.text(`Planificador IA de Pipas de Combustible (${horizonDays} días)`, 14, 15);

            doc.setFontSize(9);
            doc.setTextColor(90, 100, 115);
            doc.text(
                `Período: ${startInfo.labelDMY} al ${endInfo.labelDMY}  |  Estaciones: ${stationFilter === 'TODAS' ? 'Todas las estaciones' : stationFilter === 'CLIENTES' ? 'Solo Clientes Directos' : (plan.stationSummaries[0]?.stationName || stationFilter)}  |  Colchón: ${safetyBufferDays}d  |  Anticipación pedido: ${leadTimeDays}d`,
                14,
                21
            );

            doc.setFontSize(9.5);
            doc.setTextColor(20, 20, 20);
            doc.text(
                `Pipas sugeridas: ${plan.totals.totalTrips} (Hoy: ${plan.totals.urgentTodayCount})   |   Ya programadas: ${plan.totals.existingOrdersCount}   |   Galones: ${fmtNum(plan.totals.totalGallons)} gln   |   Inversión estimada: ${fmtMoney(plan.totals.totalCost)}`,
                14,
                27
            );

            const visualMatrix = buildStationWeekMatrix(plan);
            if (visualMatrix.rows.length > 0 && visualMatrix.weeks.length > 0) {
                autoTable(doc, {
                    startY: 31,
                    head: [[
                        'Estación',
                        ...visualMatrix.weeks.map((w) => `${w.weekLabel}\n(${w.startLabel} - ${w.endLabel})`),
                        `Total (${horizonDays}d)`
                    ]],
                    body: visualMatrix.rows.map((r) => [
                        r.stationName,
                        ...r.cellsByWeek.map((c) => {
                            const lines = [];
                            c.existing.forEach((ex) => {
                                lines.push(`[Prog] ${ex.fecha.slice(5).split('-').reverse().join('/')} ${fmtNum(ex.totalGallons)}g`);
                            });
                            c.trips.forEach((t) => {
                                lines.push(`${t.deliveryDayShort} ${t.deliveryLabelDM}: ${fmtNum(t.totalGallons)}g (${t.tanker.code})`);
                            });
                            return lines.length ? lines.join('\n') : '—';
                        }),
                        `${r.tripCount}p · ${fmtNum(r.totalGallons)}g\n${fmtMoney(r.totalCost)}`
                    ]),
                    styles: { fontSize: 7.2, cellPadding: 2, valign: 'top' },
                    headStyles: { fillColor: [30, 58, 138], textColor: 255, fontStyle: 'bold' },
                    margin: { left: 14, right: 14 }
                });
            }

            const afterMatrixY = (doc.lastAutoTable?.finalY || 31) + 6;
            autoTable(doc, {
                startY: afterMatrixY,
                head: [['Semana', 'Rango', 'Pipas', 'Prog.', 'Diésel', 'Regular', 'Súper', 'Ion', 'Total Gln', 'Inversión Est.']],
                body: plan.weeklySummary.map((w) => [
                    w.weekLabel,
                    `${w.startLabel} - ${w.endLabel}`,
                    String(w.tripCount),
                    String(w.existingCount),
                    fmtNum(w.gallonsByFuel.D),
                    fmtNum(w.gallonsByFuel.R),
                    fmtNum(w.gallonsByFuel.S),
                    fmtNum(w.gallonsByFuel.I),
                    fmtNum(w.totalGallons),
                    fmtMoney(w.totalCost)
                ]),
                styles: { fontSize: 8, cellPadding: 2 },
                headStyles: { fillColor: [37, 99, 235], textColor: 255, fontStyle: 'bold' },
                margin: { left: 14, right: 14 }
            });

            const afterWeeklyY = (doc.lastAutoTable?.finalY || 55) + 6;
            autoTable(doc, {
                startY: afterWeeklyY,
                head: [['Pedir El', 'Descarga', 'Tipo', 'Estación / Cliente', 'Pipa', 'Diésel', 'Regular', 'Súper', 'Ion', 'Total Gln', 'Est. $', 'Detonante']],
                body: plan.trips.length
                    ? plan.trips.map((t) => [
                        `${t.orderDayShort} ${t.orderLabelDM}`,
                        `${t.deliveryDayShort} ${t.deliveryLabelDM}`,
                        t.isDirectClient ? 'Directo' : t.isEdited ? 'Editada' : t.isManual ? 'Manual' : 'IA',
                        t.stationName,
                        `${t.tanker.code} (${t.utilizationPct}%)`,
                        t.alloc.D > 0 ? fmtNum(t.alloc.D) : '—',
                        t.alloc.R > 0 ? fmtNum(t.alloc.R) : '—',
                        t.alloc.S > 0 ? fmtNum(t.alloc.S) : '—',
                        t.alloc.I > 0 ? fmtNum(t.alloc.I) : '—',
                        fmtNum(t.totalGallons),
                        fmtMoney(t.estimatedCost),
                        t.isDirectClient ? 'Despacho Directo' : `${t.triggerFuelLabel} (${t.daysBeforeTrip}d)`
                    ])
                    : [['—', '—', '—', 'Todas las estaciones están cubiertas con inventario y pedidos actuales', '', '', '', '', '', '', '', '']],
                styles: { fontSize: 7.2, cellPadding: 1.7 },
                headStyles: { fillColor: [16, 185, 129], textColor: 255, fontStyle: 'bold' },
                columnStyles: {
                    5: { halign: 'right' },
                    6: { halign: 'right' },
                    7: { halign: 'right' },
                    8: { halign: 'right' },
                    9: { halign: 'right', fontStyle: 'bold' },
                    10: { halign: 'right', fontStyle: 'bold' }
                },
                margin: { left: 14, right: 14 }
            });

            const totalPages = doc.internal.getNumberOfPages();
            for (let p = 1; p <= totalPages; p++) {
                doc.setPage(p);
                doc.setFontSize(7.5);
                doc.setTextColor(130);
                doc.text(`SIPE Admin · Planificador IA de Pipas · Página ${p} de ${totalPages}`, 14, doc.internal.pageSize.getHeight() - 8);
            }

            const blob = doc.output('blob');
            setPreviewBlob(blob);
            setPreviewPages(totalPages);
            setPreviewOpen(true);
        } catch (err) {
            addToast('Error al generar vista previa PDF', 'error');
        } finally {
            setExportingPdf(false);
        }
    };

    const stationsList = snapshot?.estaciones || [];
    const inputStyle = {
        height: '36px',
        fontSize: '0.82rem',
        padding: '0 0.55rem',
        borderRadius: '6px',
        border: '1px solid var(--border)',
        background: 'var(--bg-color)',
        color: 'var(--text-color)'
    };

    const allAlerts = useMemo(() => {
        if (!plan?.calendarDays) return [];
        return plan.calendarDays.flatMap((d) => d.alerts || []);
    }, [plan]);

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {/* Barra principal de configuración de horizonte y estación */}
            <div className="card glass" style={{ padding: '0.9rem 1.15rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <Sparkles size={18} color="#10b981" />
                        <strong style={{ fontSize: '0.95rem' }}>Planificador IA de Pipas (Horizonte Semanal / Mensual)</strong>
                        {snapshot?.fecha_actual && (
                            <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)', background: 'var(--bg-secondary)', padding: '0.15rem 0.5rem', borderRadius: '999px', border: '1px solid var(--border)' }}>
                                Base: {getDateInfo(snapshot.fecha_actual).labelDMY}
                            </span>
                        )}
                    </div>

                    {/* Botones de horizonte 7 / 14 / 30 días */}
                    <div style={{ display: 'inline-flex', padding: '3px', background: 'var(--bg-secondary)', border: '1px solid var(--border)', borderRadius: '8px', flexWrap: 'wrap', gap: '2px' }}>
                        {HORIZON_OPTIONS.map((opt) => {
                            const active = horizonDays === opt.days;
                            return (
                                <button
                                    key={opt.days}
                                    type="button"
                                    onClick={() => setHorizonDays(opt.days)}
                                    style={{
                                        height: '30px',
                                        padding: '0 0.75rem',
                                        fontSize: '0.78rem',
                                        fontWeight: 700,
                                        borderRadius: '6px',
                                        border: 'none',
                                        cursor: 'pointer',
                                        background: active ? 'var(--primary)' : 'transparent',
                                        color: active ? '#fff' : 'var(--text-muted)'
                                    }}
                                >
                                    {opt.label}
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* Filtros y controles compactos */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.55rem', alignItems: 'flex-end' }}>
                    <div style={{ flex: '1 1 200px', maxWidth: isMobile ? '100%' : '250px' }}>
                        <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.2rem', textTransform: 'uppercase' }}>
                            Estación
                        </label>
                        <select
                            value={stationFilter}
                            onChange={(e) => setStationFilter(e.target.value)}
                            style={{ ...inputStyle, width: '100%' }}
                        >
                            <option value="TODAS">Todas las estaciones ({stationsList.length})</option>
                            {directClientOrders.length > 0 && (
                                <option value="CLIENTES">Solo Clientes Directos ({directClientOrders.length})</option>
                            )}
                            {stationsList.map((st) => (
                                <option key={st.id_empresa} value={st.id_empresa}>
                                    {st.estacion} ({st.id_empresa})
                                </option>
                            ))}
                        </select>
                    </div>

                    <div style={{ flex: isMobile ? '1 1 130px' : '0 0 175px' }}>
                        <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.2rem', textTransform: 'uppercase' }}>
                            Colchón Seguridad
                        </label>
                        <select
                            value={safetyBufferDays}
                            onChange={(e) => setSafetyBufferDays(Number(e.target.value))}
                            style={{ ...inputStyle, width: '100%' }}
                            title="Días de inventario mínimo sobre reserva antes de disparar un pedido"
                        >
                            {BUFFER_OPTIONS.map((b) => (
                                <option key={b.val} value={b.val}>{b.label}</option>
                            ))}
                        </select>
                    </div>

                    <div style={{ flex: isMobile ? '1 1 130px' : '0 0 145px' }}>
                        <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.2rem', textTransform: 'uppercase' }}>
                            Anticipación Pedido
                        </label>
                        <select
                            value={leadTimeDays}
                            onChange={(e) => setLeadTimeDays(Number(e.target.value))}
                            style={{ ...inputStyle, width: '100%' }}
                            title="Cuántos días antes de la descarga se coloca la orden en el portal"
                        >
                            {LEAD_OPTIONS.map((l) => (
                                <option key={l.val} value={l.val}>{l.label}</option>
                            ))}
                        </select>
                    </div>

                    <div style={{ flex: isMobile ? '1 1 130px' : '0 0 130px' }}>
                        <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.2rem', textTransform: 'uppercase' }}>
                            Tope $ / Pipa
                        </label>
                        <input
                            type="number"
                            min="0"
                            step="500"
                            placeholder="Sin límite"
                            value={maxBudgetPerTrip}
                            onChange={(e) => setMaxBudgetPerTrip(e.target.value)}
                            style={{ ...inputStyle, width: '100%', textAlign: 'right' }}
                        />
                    </div>

                    <div style={{ display: 'inline-flex', gap: '0.4rem', flexWrap: 'wrap', marginLeft: isMobile ? 0 : 'auto', width: isMobile ? '100%' : 'auto' }}>
                        <button
                            type="button"
                            onClick={() => openCreateTrip({ itemType: 'direct_client' })}
                            className="btn-primary"
                            style={{ height: '36px', padding: '0 0.78rem', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '0.32rem', background: '#7c3aed' }}
                            title="Agregar despacho directo a cliente (no afecta inventario ni promedio de estaciones)"
                        >
                            <Building2 size={14} />
                            <span>+ Pedido Cliente</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => openCreateTrip({ itemType: 'station_override', stationId: stationFilter !== 'TODAS' && stationFilter !== 'CLIENTES' ? stationFilter : '' })}
                            className="btn-secondary"
                            style={{ height: '36px', padding: '0 0.72rem', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                            title="Agregar pedido manual para una estación y recalcular"
                        >
                            <PlusCircle size={14} />
                            <span>+ Pedido Estación</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setShowAdvanced((v) => !v)}
                            className="btn-secondary"
                            style={{ height: '36px', padding: '0 0.75rem', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem', borderColor: showAdvanced ? 'var(--primary)' : undefined, color: showAdvanced ? 'var(--primary)' : undefined }}
                        >
                            <Sliders size={14} />
                            <span>Ajustes IA</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => fetchConsolidatedSnapshot(true)}
                            disabled={loading}
                            className="btn-secondary"
                            style={{ height: '36px', padding: '0 0.75rem', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                        >
                            <RefreshCw size={14} className={loading ? 'spin' : ''} />
                            <span>Actualizar</span>
                        </button>
                        <button
                            type="button"
                            onClick={handleExportExcel}
                            disabled={!plan || exportingXlsx}
                            className="btn-secondary"
                            style={{ height: '36px', padding: '0 0.75rem', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem', color: '#059669' }}
                        >
                            <Download size={14} />
                            <span>Excel</span>
                        </button>
                        <button
                            type="button"
                            onClick={handlePreviewPdf}
                            disabled={!plan || exportingPdf}
                            className="btn-primary"
                            style={{ height: '36px', padding: '0 0.85rem', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                        >
                            <Printer size={14} />
                            <span>{exportingPdf ? 'Generando...' : 'Imprimir / PDF'}</span>
                        </button>
                    </div>
                </div>

                {/* Panel colapsable de ajustes avanzados */}
                {showAdvanced && (
                    <div style={{
                        padding: '0.65rem 0.85rem',
                        borderRadius: '8px',
                        background: 'var(--bg-secondary)',
                        border: '1px solid var(--border)',
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: '0.75rem',
                        alignItems: 'center'
                    }}>
                        <div style={{ flex: isMobile ? '1 1 140px' : '0 0 190px' }}>
                            <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.18rem', textTransform: 'uppercase' }}>
                                Transportista Preferido
                            </label>
                            <select
                                value={preferredCarrierId}
                                onChange={(e) => {
                                    setPreferredCarrierId(e.target.value);
                                    setPreferredTankerId('');
                                }}
                                style={{ ...inputStyle, height: '34px', width: '100%' }}
                            >
                                <option value="">Automático (Todos)</option>
                                {transportistas.map((t) => (
                                    <option key={t.id} value={t.id}>{t.description || t.code}</option>
                                ))}
                            </select>
                        </div>

                        <div style={{ flex: isMobile ? '1 1 140px' : '0 0 185px' }}>
                            <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.18rem', textTransform: 'uppercase' }}>
                                Pipa Fija (Opcional)
                            </label>
                            <select
                                value={preferredTankerId}
                                onChange={(e) => setPreferredTankerId(e.target.value)}
                                style={{ ...inputStyle, height: '34px', width: '100%' }}
                            >
                                <option value="">Automática óptima (IA)</option>
                                {filteredPipasForSelect.map((p) => (
                                    <option key={p.id} value={p.id}>
                                        {p.code} ({fmtNum(p.totalCapacity)} gln)
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div style={{ flex: isMobile ? '1 1 130px' : '0 0 130px' }}>
                            <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.18rem', textTransform: 'uppercase' }}>
                                Escenario Demanda
                            </label>
                            <select
                                value={demandMultiplierPct}
                                onChange={(e) => setDemandMultiplierPct(e.target.value)}
                                style={{ ...inputStyle, height: '34px', width: '100%' }}
                            >
                                <option value="-20">-20% (Baja)</option>
                                <option value="-10">-10% (Moderada)</option>
                                <option value="0">0% (Normal)</option>
                                <option value="10">+10% (Alta)</option>
                                <option value="20">+20% (Feriado/Pico)</option>
                                <option value="30">+30% (Extremo)</option>
                            </select>
                        </div>

                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.85rem', alignItems: 'center', paddingTop: '0.6rem' }}>
                            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.8rem', userSelect: 'none', cursor: 'pointer' }}>
                                <input
                                    type="checkbox"
                                    checked={useWeekdaySeasonality}
                                    onChange={(e) => setUseWeekdaySeasonality(e.target.checked)}
                                    style={{ width: '16px', height: '16px' }}
                                />
                                <span>Estacionalidad Lun–Dom</span>
                            </label>
                            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.8rem', userSelect: 'none', cursor: 'pointer' }}>
                                <input
                                    type="checkbox"
                                    checked={noSundayDeliveries}
                                    onChange={(e) => setNoSundayDeliveries(e.target.checked)}
                                    style={{ width: '16px', height: '16px' }}
                                />
                                <span>Evitar descargas en Domingo</span>
                            </label>
                            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.8rem', userSelect: 'none', cursor: 'pointer' }}>
                                <input
                                    type="checkbox"
                                    checked={avoidOverflow}
                                    onChange={(e) => setAvoidOverflow(e.target.checked)}
                                    style={{ width: '16px', height: '16px' }}
                                />
                                <span>Evitar sobrellenado (&le;100%)</span>
                            </label>
                        </div>
                    </div>
                )}
            </div>

            {/* Barra de estado del escenario cuando hay ediciones o pedidos directos a cliente */}
            {(stationOverrides.length > 0 || directClientOrders.length > 0) && (
                <div style={{
                    padding: '0.5rem 0.85rem',
                    borderRadius: '8px',
                    background: 'rgba(124, 58, 237, 0.08)',
                    border: '1px solid rgba(124, 58, 237, 0.28)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '0.5rem',
                    fontSize: '0.76rem'
                }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <strong style={{ color: '#7c3aed' }}>Escenario activo:</strong>
                        {stationOverrides.length > 0 && (
                            <span style={{ padding: '0.1rem 0.45rem', borderRadius: '999px', background: 'rgba(13, 148, 136, 0.14)', color: '#0d9488', fontWeight: 700 }}>
                                {stationOverrides.length} ajuste{stationOverrides.length === 1 ? '' : 's'} de estación
                            </span>
                        )}
                        {directClientOrders.length > 0 && (
                            <span style={{ padding: '0.1rem 0.45rem', borderRadius: '999px', background: 'rgba(124, 58, 237, 0.16)', color: '#7c3aed', fontWeight: 700 }}>
                                {directClientOrders.length} directo{directClientOrders.length === 1 ? '' : 's'} a cliente (no afecta promedio de estación)
                            </span>
                        )}
                        {plan?.totals?.outsideHorizonClientOrdersCount > 0 && (
                            <span style={{ color: 'var(--text-muted)' }}>
                                ({plan.totals.outsideHorizonClientOrdersCount} fuera del horizonte de {horizonDays}d)
                            </span>
                        )}
                    </div>
                    <div style={{ display: 'inline-flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                        {stationOverrides.length > 0 && (
                            <button
                                type="button"
                                disabled={savingScenario}
                                onClick={() => handleClearScenario('station_overrides')}
                                className="btn-secondary"
                                style={{ height: '28px', padding: '0 0.6rem', fontSize: '0.72rem', display: 'inline-flex', alignItems: 'center', gap: '0.25rem', color: '#0d9488' }}
                            >
                                <RotateCcw size={12} />
                                <span>Restablecer ediciones IA</span>
                            </button>
                        )}
                        <button
                            type="button"
                            disabled={savingScenario}
                            onClick={() => handleClearScenario('all')}
                            className="btn-secondary"
                            style={{ height: '28px', padding: '0 0.6rem', fontSize: '0.72rem', display: 'inline-flex', alignItems: 'center', gap: '0.25rem', color: '#dc2626', borderColor: 'rgba(220,38,38,0.3)' }}
                        >
                            <Trash2 size={12} />
                            <span>Limpiar escenario</span>
                        </button>
                    </div>
                </div>
            )}

            {loading && !plan ? (
                <div className="card glass" style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                    Simulando inventarios, consumos y compartimientos de pipas para los próximos {horizonDays} días...
                </div>
            ) : !plan ? (
                <div className="card glass" style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                    No se encontraron datos de estaciones para simular. Presione Actualizar para reintentar.
                </div>
            ) : (
                <>
                    {/* KPIs de Resumen Ejecutivo */}
                    <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
                        <div className="card glass" style={{ flex: '1 1 165px', padding: '0.75rem 0.95rem', borderLeft: '3px solid var(--primary)' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                                <span>Pipas a Pedir ({horizonDays}d)</span>
                                <Truck size={14} color="var(--primary)" />
                            </div>
                            <div style={{ fontSize: '1.35rem', fontWeight: 800, marginTop: '0.2rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                                <span>{plan.totals.totalTrips}</span>
                                {plan.totals.urgentTodayCount > 0 && (
                                    <UrgencyBadge urgency="HOY" label={`${plan.totals.urgentTodayCount} hoy`} />
                                )}
                            </div>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                                {plan.totals.existingOrdersCount} ya programadas en RRS
                                {plan.totals.directClientTripsCount > 0 && (
                                    <span style={{ color: '#7c3aed', fontWeight: 700 }}>
                                        {' · '}incl. {plan.totals.directClientTripsCount} dir. cliente
                                    </span>
                                )}
                            </div>
                        </div>

                        <div className="card glass" style={{ flex: '1 1 175px', padding: '0.75rem 0.95rem', borderLeft: '3px solid #10b981' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                                <span>Inversión Estimada</span>
                                <DollarSign size={14} color="#10b981" />
                            </div>
                            <div style={{ fontSize: '1.25rem', fontWeight: 800, marginTop: '0.2rem', color: '#10b981' }}>
                                {fmtMoney(plan.totals.totalCost)}
                            </div>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                                Prom. {fmtMoney(plan.totals.avgWeeklyCost)} / semana
                            </div>
                        </div>

                        <div className="card glass" style={{ flex: '1 1 175px', padding: '0.75rem 0.95rem', borderLeft: '3px solid #f59e0b' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                                <span>Galones Proyectados</span>
                                <Fuel size={14} color="#f59e0b" />
                            </div>
                            <div style={{ fontSize: '1.25rem', fontWeight: 800, marginTop: '0.2rem' }}>
                                {fmtNum(plan.totals.totalGallons)} <span style={{ fontSize: '0.75rem', fontWeight: 500, color: 'var(--text-muted)' }}>gln</span>
                            </div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                                D:{fmtNum(plan.totals.totalDiesel)} · R:{fmtNum(plan.totals.totalRegular)} · S:{fmtNum(plan.totals.totalSuper)}
                            </div>
                        </div>

                        <div className="card glass" style={{ flex: '1 1 185px', padding: '0.75rem 0.95rem', borderLeft: '3px solid #6366f1' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                                <span>Próximo Pedido</span>
                                <Clock size={14} color="#6366f1" />
                            </div>
                            <div style={{ fontSize: '1.05rem', fontWeight: 800, marginTop: '0.25rem', color: 'var(--text-color)' }}>
                                {plan.totals.nextTrip
                                    ? `${plan.totals.nextTrip.orderDayShort} ${plan.totals.nextTrip.orderLabelDM}`
                                    : 'Sin pedidos urgentes'}
                            </div>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {plan.totals.nextTrip
                                    ? `${plan.totals.nextTrip.stationName} (${plan.totals.nextTrip.tanker.code})`
                                    : 'Red cubierta en el periodo'}
                            </div>
                        </div>

                        <div className="card glass" style={{ flex: '1 1 140px', padding: '0.75rem 0.95rem' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                                <span>Ritmo Semanal</span>
                                <BarChart3 size={14} color="var(--primary)" />
                            </div>
                            <div style={{ fontSize: '1.25rem', fontWeight: 800, marginTop: '0.2rem' }}>
                                {plan.totals.avgTripsPerWeek.toFixed(1)}
                            </div>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                                pipas / semana
                            </div>
                        </div>
                    </div>

                    {/* Alertas de simulación si el presupuesto o espacio bloqueó alguna pipa */}
                    {allAlerts.length > 0 && (
                        <div style={{
                            padding: '0.6rem 0.85rem',
                            borderRadius: '8px',
                            background: 'rgba(245, 158, 11, 0.12)',
                            border: '1px solid rgba(245, 158, 11, 0.35)',
                            fontSize: '0.78rem',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '0.25rem'
                        }}>
                            <strong style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', color: '#d97706' }}>
                                <AlertTriangle size={14} /> Avisos de la Simulación ({allAlerts.length})
                            </strong>
                            {allAlerts.slice(0, 4).map((msg, i) => (
                                <span key={i} style={{ color: 'var(--text-color)' }}>• {msg}</span>
                            ))}
                        </div>
                    )}

                    {/* Selector de sub-vista */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                        <div style={{ display: 'inline-flex', padding: '3px', background: 'var(--bg-secondary)', border: '1px solid var(--border)', borderRadius: '8px', flexWrap: 'wrap', gap: '2px' }}>
                            {[
                                { id: 'visual', label: 'Tablero Visual (Estaciones)', Icon: LayoutGrid },
                                { id: 'lista', label: `Cronograma (${plan.trips.length})`, Icon: ListChecks },
                                { id: 'calendario', label: 'Calendario', Icon: Calendar },
                                { id: 'resumen', label: 'Flujo Semanal', Icon: BarChart3 }
                            ].map((tab) => {
                                const active = viewMode === tab.id;
                                const TabIcon = tab.Icon;
                                return (
                                    <button
                                        key={tab.id}
                                        type="button"
                                        onClick={() => setViewMode(tab.id)}
                                        style={{
                                            height: '32px',
                                            padding: '0 0.8rem',
                                            fontSize: '0.78rem',
                                            fontWeight: 700,
                                            borderRadius: '6px',
                                            border: 'none',
                                            cursor: 'pointer',
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            gap: '0.35rem',
                                            background: active ? 'var(--primary)' : 'transparent',
                                            color: active ? '#fff' : 'var(--text-muted)'
                                        }}
                                    >
                                        <TabIcon size={14} />
                                        <span>{tab.label}</span>
                                    </button>
                                );
                            })}
                        </div>

                        <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                            {getDateInfo(plan.startDate).labelDMY} &rarr; {getDateInfo(plan.endDate).labelDMY}
                            {useWeekdaySeasonality ? ' · Con estacionalidad Lun–Dom' : ' · Promedio diario fijo'}
                        </span>
                    </div>

                    {/* VISTA 0 (DEFAULT): TABLERO VISUAL ORDENADO POR ESTACIÓN × SEMANA / DÍA */}
                    {viewMode === 'visual' && (
                        <PlanificadorVisualMatrix
                            plan={plan}
                            onInspectTrip={openInspectTrip}
                            onQuickAddOnCell={(cellInfo) => openCreateTrip({
                                itemType: cellInfo.isDirectClient ? 'direct_client' : 'station_override',
                                stationId: cellInfo.isDirectClient ? '' : cellInfo.stationId,
                                clientName: cellInfo.isDirectClient ? cellInfo.clientName : '',
                                brand: cellInfo.brand || 'OTRA',
                                deliveryDate: cellInfo.deliveryDate
                            })}
                            onRestoreSkippedDay={handleRestoreSkippedDay}
                        />
                    )}

                    {/* VISTA 1: CRONOGRAMA OPERATIVO DE PIPAS */}
                    {viewMode === 'lista' && (
                        <div className="card glass table-responsive" style={{ padding: 0 }}>
                            <table style={{ width: '100%', minWidth: '1040px', borderCollapse: 'collapse' }}>
                                <thead>
                                    <tr style={{ background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border)' }}>
                                        <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'left', width: '126px' }}>Pedir El</th>
                                        <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'left', width: '115px' }}>Descarga</th>
                                        <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'left', width: '170px' }}>Estación</th>
                                        <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'left', width: '185px' }}>Pipa / Compartimientos</th>
                                        <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'right', width: '78px' }}>Diésel</th>
                                        <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'right', width: '78px' }}>Regular</th>
                                        <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'right', width: '78px' }}>Súper</th>
                                        <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'right', width: '68px' }}>Ion</th>
                                        <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'right', width: '86px' }}>Total Gln</th>
                                        <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'right', width: '102px' }}>Costo Est.</th>
                                        <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'left', width: '122px' }}>Detonante</th>
                                        <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'center', width: '155px' }}>Acciones</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {plan.trips.length === 0 ? (
                                        <tr>
                                            <td colSpan={12} style={{ padding: '1.75rem', textAlign: 'center', color: '#059669', fontSize: '0.84rem' }}>
                                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontWeight: 600 }}>
                                                    <CheckCircle2 size={16} /> Todas las estaciones seleccionadas están cubiertas durante los próximos {horizonDays} días con el inventario y pedidos actuales.
                                                </span>
                                            </td>
                                        </tr>
                                    ) : (
                                        plan.trips.map((trip) => {
                                            const trigMeta = FUEL_META[trip.triggerFuel];
                                            const isBusy = schedulingTripId === trip.id;
                                            return (
                                                <tr key={trip.id} style={{ borderBottom: '1px solid var(--border)' }}>
                                                    <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', whiteSpace: 'nowrap' }}>
                                                        <UrgencyBadge
                                                            urgency={trip.urgency}
                                                            label={`${trip.orderDayShort} ${trip.orderLabelDM}${trip.urgency === 'HOY' ? ' (HOY)' : ''}`}
                                                        />
                                                    </td>
                                                    <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', whiteSpace: 'nowrap' }}>
                                                        <div style={{ fontWeight: 600 }}>{trip.deliveryDayShort} {trip.deliveryLabelDM}</div>
                                                        <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>Sem. {trip.weekIndex}</div>
                                                    </td>
                                                    <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', fontWeight: 700, whiteSpace: 'nowrap' }}>
                                                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', color: trip.isDirectClient ? '#7c3aed' : undefined }}>
                                                            {trip.isDirectClient && <Building2 size={12} />}
                                                            <span>{trip.stationName}</span>
                                                        </span>
                                                        {trip.isEdited && !trip.isDirectClient && (
                                                            <span style={{ marginLeft: '0.35rem', fontSize: '0.65rem', fontWeight: 700, padding: '0.08rem 0.35rem', borderRadius: '999px', background: 'rgba(13,148,136,0.14)', color: '#0d9488' }}>
                                                                Editado
                                                            </span>
                                                        )}
                                                        {trip.isManual && !trip.isDirectClient && (
                                                            <span style={{ marginLeft: '0.35rem', fontSize: '0.65rem', fontWeight: 700, padding: '0.08rem 0.35rem', borderRadius: '999px', background: 'rgba(217,119,6,0.14)', color: '#d97706' }}>
                                                                Manual
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.78rem' }}>
                                                        <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                                                            <span>{trip.tanker.code}</span>
                                                            <span style={{ fontSize: '0.68rem', color: trip.utilizationPct >= 85 ? '#059669' : '#d97706', fontWeight: 700 }}>
                                                                ({trip.utilizationPct}%)
                                                            </span>
                                                        </div>
                                                        <div
                                                            style={{ fontSize: '0.68rem', color: 'var(--text-muted)', maxWidth: '185px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                                                            title={trip.compartmentSummary}
                                                        >
                                                            {trip.compartmentSummary}
                                                        </div>
                                                    </td>
                                                    <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', fontWeight: trip.alloc.D > 0 ? 700 : 400, color: trip.alloc.D > 0 ? '#d97706' : 'var(--text-muted)' }}>
                                                        {trip.alloc.D > 0 ? fmtNum(trip.alloc.D) : '—'}
                                                    </td>
                                                    <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', fontWeight: trip.alloc.R > 0 ? 700 : 400, color: trip.alloc.R > 0 ? '#059669' : 'var(--text-muted)' }}>
                                                        {trip.alloc.R > 0 ? fmtNum(trip.alloc.R) : '—'}
                                                    </td>
                                                    <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', fontWeight: trip.alloc.S > 0 ? 700 : 400, color: trip.alloc.S > 0 ? '#dc2626' : 'var(--text-muted)' }}>
                                                        {trip.alloc.S > 0 ? fmtNum(trip.alloc.S) : '—'}
                                                    </td>
                                                    <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', fontWeight: trip.alloc.I > 0 ? 700 : 400, color: trip.alloc.I > 0 ? '#7c3aed' : 'var(--text-muted)' }}>
                                                        {trip.alloc.I > 0 ? fmtNum(trip.alloc.I) : '—'}
                                                    </td>
                                                    <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', fontWeight: 800, color: 'var(--primary)' }}>
                                                        {fmtNum(trip.totalGallons)}
                                                    </td>
                                                    <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', fontWeight: 700, color: '#059669', whiteSpace: 'nowrap' }}>
                                                        {trip.estimatedCost > 0 ? fmtMoney(trip.estimatedCost) : '—'}
                                                    </td>
                                                    <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.75rem', whiteSpace: 'nowrap' }}>
                                                        {trip.isDirectClient ? (
                                                            <span style={{
                                                                display: 'inline-flex',
                                                                alignItems: 'center',
                                                                gap: '0.22rem',
                                                                padding: '0.12rem 0.4rem',
                                                                borderRadius: '4px',
                                                                fontWeight: 700,
                                                                fontSize: '0.7rem',
                                                                background: 'rgba(124, 58, 237, 0.14)',
                                                                color: '#7c3aed'
                                                            }}>
                                                                <Building2 size={11} /> Directo
                                                            </span>
                                                        ) : (
                                                            <span style={{
                                                                display: 'inline-flex',
                                                                alignItems: 'center',
                                                                gap: '0.22rem',
                                                                padding: '0.12rem 0.4rem',
                                                                borderRadius: '4px',
                                                                fontWeight: 700,
                                                                fontSize: '0.7rem',
                                                                background: trigMeta?.bg || 'var(--bg-secondary)',
                                                                color: trigMeta?.color || 'var(--text-color)'
                                                            }}>
                                                                {trigMeta?.short || trip.triggerFuel} &le; {trip.daysBeforeTrip}d
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td style={{ padding: '0.45rem 0.5rem', textAlign: 'center', whiteSpace: 'nowrap' }}>
                                                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                                                            <button
                                                                type="button"
                                                                onClick={() => openEditTrip(trip)}
                                                                className="btn-secondary"
                                                                style={{ padding: '0.2rem 0.45rem', fontSize: '0.72rem', display: 'inline-flex', alignItems: 'center', gap: '0.22rem', color: trip.isDirectClient ? '#7c3aed' : 'var(--primary)' }}
                                                                title="Editar este pedido y recalcular el plan"
                                                            >
                                                                <Pencil size={12} />
                                                                <span>Editar</span>
                                                            </button>
                                                            {trip.isDirectClient ? (
                                                                <button
                                                                    type="button"
                                                                    disabled={savingScenario}
                                                                    onClick={async () => {
                                                                        if (!await confirm(`¿Eliminar el pedido directo para ${trip.clientName} (${trip.deliveryLabelDM})?`, { variant: 'danger' })) return;
                                                                        handleDeleteScenarioItem(trip.clientOrderId, trip);
                                                                    }}
                                                                    className="btn-secondary"
                                                                    style={{ padding: '0.2rem 0.45rem', fontSize: '0.72rem', display: 'inline-flex', alignItems: 'center', gap: '0.22rem', color: '#dc2626' }}
                                                                    title="Eliminar pedido directo"
                                                                >
                                                                    <Trash2 size={12} />
                                                                </button>
                                                            ) : (
                                                                <>
                                                                    {onLoadTripIntoForm && (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => onLoadTripIntoForm(trip)}
                                                                            className="btn-secondary"
                                                                            style={{ padding: '0.2rem 0.45rem', fontSize: '0.72rem', display: 'inline-flex', alignItems: 'center', gap: '0.22rem' }}
                                                                            title="Cargar en formulario de Pedidos Programados para revisar o ajustar"
                                                                        >
                                                                            <ArrowUpRight size={12} />
                                                                            <span>Cargar</span>
                                                                        </button>
                                                                    )}
                                                                    <button
                                                                        type="button"
                                                                        disabled={isBusy}
                                                                        onClick={() => handleScheduleDirect(trip)}
                                                                        className="btn-primary"
                                                                        style={{ padding: '0.2rem 0.5rem', fontSize: '0.72rem', display: 'inline-flex', alignItems: 'center', gap: '0.22rem', background: '#059669' }}
                                                                        title="Programar directamente este pedido en RRS"
                                                                    >
                                                                        {isBusy ? <RefreshCw size={12} className="spin" /> : <PlusCircle size={12} />}
                                                                        <span>Programar</span>
                                                                    </button>
                                                                </>
                                                            )}
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })
                                    )}
                                </tbody>
                                {plan.trips.length > 0 && (
                                    <tfoot>
                                        <tr style={{ background: 'var(--bg-secondary)', borderTop: '2px solid var(--border)', fontWeight: 700 }}>
                                            <td colSpan={4} style={{ padding: '0.45rem 0.5rem', fontSize: '0.76rem', textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                                                Total Planificado ({plan.totals.totalTrips} pipas en {horizonDays} días)
                                            </td>
                                            <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', color: '#d97706' }}>{fmtNum(plan.totals.totalDiesel)}</td>
                                            <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', color: '#059669' }}>{fmtNum(plan.totals.totalRegular)}</td>
                                            <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', color: '#dc2626' }}>{fmtNum(plan.totals.totalSuper)}</td>
                                            <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', color: '#7c3aed' }}>{fmtNum(plan.totals.totalIon)}</td>
                                            <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.82rem', textAlign: 'right', color: 'var(--primary)' }}>{fmtNum(plan.totals.totalGallons)}</td>
                                            <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.82rem', textAlign: 'right', color: '#059669' }}>{fmtMoney(plan.totals.totalCost)}</td>
                                            <td colSpan={2} style={{ padding: '0.45rem 0.5rem', fontSize: '0.72rem', textAlign: 'right', color: 'var(--text-muted)' }}>
                                                {plan.totals.avgTripsPerWeek.toFixed(1)} pipas/sem
                                            </td>
                                        </tr>
                                    </tfoot>
                                )}
                            </table>
                        </div>
                    )}

                    {/* VISTA 2: CALENDARIO VISUAL SEMANA / MES */}
                    {viewMode === 'calendario' && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                            <div className="card glass table-responsive" style={{ padding: '0.85rem' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.6rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                                    <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', fontSize: '0.74rem' }}>
                                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                                            <span style={{ width: '10px', height: '10px', borderRadius: '3px', background: '#2563eb' }} /> Descarga sugerida IA
                                        </span>
                                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                                            <span style={{ width: '10px', height: '10px', borderRadius: '3px', background: '#10b981' }} /> Ya programada en RRS
                                        </span>
                                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                                            <span style={{ width: '10px', height: '10px', borderRadius: '3px', background: '#ef4444' }} /> Pedir hoy (urgente)
                                        </span>
                                    </div>
                                    <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                                        Haz clic en cualquier día para ver el detalle o programar sus pipas
                                    </span>
                                </div>

                                <table style={{ width: '100%', minWidth: '860px', borderCollapse: 'separate', borderSpacing: '4px' }}>
                                    <thead>
                                        <tr>
                                            {['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'].map((dName) => (
                                                <th key={dName} style={{ padding: '0.35rem', fontSize: '0.72rem', textTransform: 'uppercase', color: 'var(--text-muted)', textAlign: 'center', background: 'var(--bg-secondary)', borderRadius: '6px' }}>
                                                    {dName}
                                                </th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {Array.from({ length: Math.ceil(calendarGridCells.length / 7) }, (_, rowIdx) => (
                                            <tr key={rowIdx}>
                                                {calendarGridCells.slice(rowIdx * 7, rowIdx * 7 + 7).map((cell) => {
                                                    if (cell.empty) {
                                                        return (
                                                            <td key={cell.key} style={{ background: 'transparent', minHeight: '95px', width: '14.28%' }} />
                                                        );
                                                    }
                                                    const d = cell.day;
                                                    const isSelected = selectedDayYmd === d.ymd;
                                                    const isToday = d.ymd === plan.startDate;
                                                    const hasUrgent = d.trips.some((t) => t.urgency === 'HOY') || (isToday && d.orderReminders.length > 0);
                                                    return (
                                                        <td
                                                            key={cell.key}
                                                            onClick={() => setSelectedDayYmd(isSelected ? '' : d.ymd)}
                                                            style={{
                                                                verticalAlign: 'top',
                                                                padding: '0.4rem',
                                                                width: '14.28%',
                                                                minHeight: '96px',
                                                                borderRadius: '7px',
                                                                cursor: 'pointer',
                                                                background: isSelected ? 'rgba(37, 99, 235, 0.12)' : 'var(--bg-color)',
                                                                border: isSelected
                                                                    ? '1.5px solid var(--primary)'
                                                                    : isToday
                                                                        ? '1.5px solid rgba(16, 185, 129, 0.65)'
                                                                        : '1px solid var(--border)'
                                                            }}
                                                        >
                                                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.3rem' }}>
                                                                <span style={{ fontSize: '0.76rem', fontWeight: 800, color: isToday ? '#10b981' : 'var(--text-color)' }}>
                                                                    {d.labelDM}{isToday ? ' · Hoy' : ''}
                                                                </span>
                                                                {d.trips.length > 0 && (
                                                                    <span style={{ fontSize: '0.66rem', fontWeight: 700, padding: '0.06rem 0.35rem', borderRadius: '999px', background: hasUrgent ? 'rgba(239,68,68,0.16)' : 'rgba(37,99,235,0.14)', color: hasUrgent ? '#dc2626' : '#2563eb' }}>
                                                                        {d.trips.length}p
                                                                    </span>
                                                                )}
                                                            </div>

                                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                                                                {d.existingOrders.map((ex, i) => (
                                                                    <div
                                                                        key={`ex-${i}`}
                                                                        style={{
                                                                            fontSize: '0.67rem',
                                                                            padding: '0.14rem 0.3rem',
                                                                            borderRadius: '4px',
                                                                            background: 'rgba(16, 185, 129, 0.14)',
                                                                            color: '#059669',
                                                                            fontWeight: 700,
                                                                            overflow: 'hidden',
                                                                            textOverflow: 'ellipsis',
                                                                            whiteSpace: 'nowrap'
                                                                        }}
                                                                        title={`Ya programado: ${ex.stationName} · ${fmtNum(ex.totalGallons)} gln`}
                                                                    >
                                                                        ✓ {ex.stationName.replace(/^(Puma|Shell)\s+/i, '')} ({fmtNum(ex.totalGallons)})
                                                                    </div>
                                                                ))}
                                                                {d.trips.map((t) => (
                                                                    <div
                                                                        key={t.id}
                                                                        style={{
                                                                            fontSize: '0.67rem',
                                                                            padding: '0.14rem 0.3rem',
                                                                            borderRadius: '4px',
                                                                            background: t.isDirectClient
                                                                                ? 'rgba(124, 58, 237, 0.16)'
                                                                                : t.isEdited
                                                                                    ? 'rgba(13, 148, 136, 0.16)'
                                                                                    : t.urgency === 'HOY'
                                                                                        ? 'rgba(239, 68, 68, 0.14)'
                                                                                        : 'rgba(37, 99, 235, 0.14)',
                                                                            color: t.isDirectClient
                                                                                ? '#7c3aed'
                                                                                : t.isEdited
                                                                                    ? '#0d9488'
                                                                                    : t.urgency === 'HOY'
                                                                                        ? '#dc2626'
                                                                                        : '#2563eb',
                                                                            fontWeight: 700,
                                                                            overflow: 'hidden',
                                                                            textOverflow: 'ellipsis',
                                                                            whiteSpace: 'nowrap'
                                                                        }}
                                                                        title={`${t.isDirectClient ? 'Directo Cliente' : 'Sugerido IA'}: ${t.stationName} · ${t.tanker.code} · ${fmtNum(t.totalGallons)} gln · ${fmtMoney(t.estimatedCost)}`}
                                                                    >
                                                                        {t.isDirectClient ? '🏢' : '⛽'} {t.stationName.replace(/^(Puma|Shell|Cliente:)\s+/i, '')} · {fmtNum(t.totalGallons)}
                                                                    </div>
                                                                ))}
                                                                {d.trips.length === 0 && d.existingOrders.length === 0 && (
                                                                    <div style={{ fontSize: '0.66rem', color: 'var(--text-muted)', opacity: 0.6 }}>Sin descargas</div>
                                                                )}
                                                            </div>

                                                            {d.totalCost > 0 && (
                                                                <div style={{ marginTop: '0.3rem', paddingTop: '0.2rem', borderTop: '1px dashed var(--border)', fontSize: '0.66rem', fontWeight: 700, color: '#059669', textAlign: 'right' }}>
                                                                    {fmtMoney(d.totalCost)}
                                                                </div>
                                                            )}
                                                        </td>
                                                    );
                                                })}
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>

                            {selectedDayBucket && (
                                <div className="card glass" style={{ padding: '0.85rem 1rem', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                                        <strong style={{ fontSize: '0.88rem' }}>
                                            Detalle del {selectedDayBucket.dayFull} {selectedDayBucket.labelDMY}
                                        </strong>
                                        <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                                            {selectedDayBucket.trips.length} descarga(s) sugerida(s) · {selectedDayBucket.orderReminders.length} orden(es) por colocar ese día · {fmtMoney(selectedDayBucket.totalCost)}
                                        </span>
                                    </div>

                                    {selectedDayBucket.trips.length === 0 && selectedDayBucket.existingOrders.length === 0 ? (
                                        <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                            No hay descargas proyectadas ni programadas para esta fecha.
                                        </div>
                                    ) : (
                                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem' }}>
                                            {selectedDayBucket.trips.map((trip) => (
                                                <div key={trip.id} style={{ flex: '1 1 280px', padding: '0.65rem 0.8rem', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg-secondary)', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
                                                        <strong style={{ fontSize: '0.82rem' }}>{trip.stationName}</strong>
                                                        <UrgencyBadge urgency={trip.urgency} label={`Pedir ${trip.orderDayShort} ${trip.orderLabelDM}`} />
                                                    </div>
                                                    <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                                                        Pipa <strong>{trip.tanker.code}</strong> ({trip.utilizationPct}%) · <strong>{fmtNum(trip.totalGallons)} gln</strong> · <strong style={{ color: '#059669' }}>{fmtMoney(trip.estimatedCost)}</strong>
                                                    </div>
                                                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{trip.compartmentSummary}</div>
                                                    <div style={{ display: 'flex', gap: '0.4rem', marginTop: '0.2rem', flexWrap: 'wrap' }}>
                                                        <button
                                                            type="button"
                                                            onClick={() => openEditTrip(trip)}
                                                            className="btn-secondary"
                                                            style={{ height: '30px', padding: '0 0.65rem', fontSize: '0.74rem', display: 'inline-flex', alignItems: 'center', gap: '0.25rem', color: trip.isDirectClient ? '#7c3aed' : 'var(--primary)' }}
                                                        >
                                                            <Pencil size={12} />
                                                            <span>Editar</span>
                                                        </button>
                                                        {trip.isDirectClient ? (
                                                            <button
                                                                type="button"
                                                                disabled={savingScenario}
                                                                onClick={async () => {
                                                                    if (!await confirm(`¿Eliminar el pedido directo para ${trip.clientName} (${trip.deliveryLabelDM})?`, { variant: 'danger' })) return;
                                                                    handleDeleteScenarioItem(trip.clientOrderId, trip);
                                                                }}
                                                                className="btn-secondary"
                                                                style={{ height: '30px', padding: '0 0.65rem', fontSize: '0.74rem', color: '#dc2626' }}
                                                            >
                                                                Eliminar
                                                            </button>
                                                        ) : (
                                                            <>
                                                                {onLoadTripIntoForm && (
                                                                    <button type="button" onClick={() => onLoadTripIntoForm(trip)} className="btn-secondary" style={{ height: '30px', padding: '0 0.65rem', fontSize: '0.74rem' }}>
                                                                        Cargar en Formulario
                                                                    </button>
                                                                )}
                                                                <button
                                                                    type="button"
                                                                    disabled={schedulingTripId === trip.id}
                                                                    onClick={() => handleScheduleDirect(trip)}
                                                                    className="btn-primary"
                                                                    style={{ height: '30px', padding: '0 0.7rem', fontSize: '0.74rem', background: '#059669' }}
                                                                >
                                                                    Programar Directo
                                                                </button>
                                                            </>
                                                        )}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    )}

                    {/* VISTA 3: FLUJO SEMANAL Y RESUMEN POR ESTACIÓN */}
                    {viewMode === 'resumen' && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
                            {/* Tabla de flujo semanal */}
                            <div className="card glass table-responsive" style={{ padding: 0 }}>
                                <div style={{ padding: '0.65rem 0.9rem', borderBottom: '1px solid var(--border)', fontWeight: 700, fontSize: '0.82rem' }}>
                                    Flujo Semanal Proyectado (Pipas, Galones e Inversión $)
                                </div>
                                <table style={{ width: '100%', minWidth: '820px', borderCollapse: 'collapse' }}>
                                    <thead>
                                        <tr style={{ background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border)' }}>
                                            <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', textAlign: 'left' }}>Semana</th>
                                            <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', textAlign: 'left' }}>Rango de Fechas</th>
                                            <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', textAlign: 'center' }}>Pipas Sugeridas</th>
                                            <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', textAlign: 'center' }}>Ya Programadas</th>
                                            <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', textAlign: 'right' }}>Diésel</th>
                                            <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', textAlign: 'right' }}>Regular</th>
                                            <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', textAlign: 'right' }}>Súper</th>
                                            <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', textAlign: 'right' }}>Ion</th>
                                            <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', textAlign: 'right' }}>Total Gln</th>
                                            <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', textAlign: 'right' }}>Inversión Est.</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {plan.weeklySummary.map((w) => (
                                            <tr key={w.weekIndex} style={{ borderBottom: '1px solid var(--border)' }}>
                                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', fontWeight: 700 }}>{w.weekLabel}</td>
                                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', color: 'var(--text-muted)' }}>{w.startLabel} &rarr; {w.endLabel}</td>
                                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'center', fontWeight: 800, color: 'var(--primary)' }}>{w.tripCount}</td>
                                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'center', color: '#059669', fontWeight: 600 }}>{w.existingCount}</td>
                                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', color: '#d97706' }}>{fmtNum(w.gallonsByFuel.D)}</td>
                                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', color: '#059669' }}>{fmtNum(w.gallonsByFuel.R)}</td>
                                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', color: '#dc2626' }}>{fmtNum(w.gallonsByFuel.S)}</td>
                                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', color: '#7c3aed' }}>{fmtNum(w.gallonsByFuel.I)}</td>
                                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', fontWeight: 700 }}>{fmtNum(w.totalGallons)}</td>
                                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', fontWeight: 800, color: '#059669' }}>{fmtMoney(w.totalCost)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>

                            {/* Resumen por estación con línea de salud de inventario */}
                            <div className="card glass table-responsive" style={{ padding: 0 }}>
                                <div style={{ padding: '0.65rem 0.9rem', borderBottom: '1px solid var(--border)', fontWeight: 700, fontSize: '0.82rem' }}>
                                    Demanda Proyectada y Cobertura Día a Día por Estación
                                </div>
                                <table style={{ width: '100%', minWidth: '880px', borderCollapse: 'collapse' }}>
                                    <thead>
                                        <tr style={{ background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border)' }}>
                                            <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', textAlign: 'left', width: '185px' }}>Estación</th>
                                            <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', textAlign: 'center', width: '80px' }}>Pipas</th>
                                            <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', textAlign: 'left', width: '115px' }}>Próx. Pedido</th>
                                            <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', textAlign: 'right', width: '100px' }}>Total Gln</th>
                                            <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', textAlign: 'right', width: '115px' }}>Inversión Est.</th>
                                            <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', textAlign: 'left' }}>Salud de Inventario ({horizonDays}d)</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {plan.stationSummaries.map((st) => (
                                            <tr key={st.stationId} style={{ borderBottom: '1px solid var(--border)' }}>
                                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', fontWeight: 700 }}>
                                                    {st.stationName}
                                                    <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 400 }}>
                                                        {st.existingCount > 0 ? `${st.existingCount} ya programado(s)` : 'Sin pedidos pendientes'}
                                                    </div>
                                                </td>
                                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.82rem', textAlign: 'center', fontWeight: 800, color: 'var(--primary)' }}>
                                                    {st.tripCount}
                                                </td>
                                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.78rem', fontWeight: 600 }}>
                                                    {st.nextOrderLabel}
                                                </td>
                                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', fontWeight: 700 }}>
                                                    {fmtNum(st.totalGallons)}
                                                </td>
                                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', fontWeight: 700, color: '#059669' }}>
                                                    {fmtMoney(st.totalCost)}
                                                </td>
                                                <td style={{ padding: '0.45rem 0.5rem' }}>
                                                    <div style={{ display: 'flex', gap: '2px', alignItems: 'center', flexWrap: 'nowrap' }}>
                                                        {st.dailyTimeline.map((dt) => {
                                                            const bg = dt.plannedTripsCount > 0
                                                                ? '#2563eb'
                                                                : dt.existingOrdersCount > 0
                                                                    ? '#10b981'
                                                                    : (dt.minDays !== null && dt.minDays < 0.7)
                                                                        ? '#ef4444'
                                                                        : (dt.minDays !== null && dt.minDays < 1.5)
                                                                            ? '#f59e0b'
                                                                            : 'rgba(16, 185, 129, 0.38)';
                                                            return (
                                                                <span
                                                                    key={dt.date}
                                                                    title={`${dt.dayShort} ${dt.labelDM} · Mín. cobertura: ${dt.minDays ?? '—'}d${dt.plannedTripsCount > 0 ? ` · ${dt.plannedTripsCount} pipa(s) IA` : ''}${dt.existingOrdersCount > 0 ? ` · ${dt.existingOrdersCount} ya prog.` : ''}`}
                                                                    style={{
                                                                        flex: '1 1 6px',
                                                                        height: '16px',
                                                                        minWidth: '5px',
                                                                        maxWidth: '22px',
                                                                        borderRadius: '3px',
                                                                        background: bg,
                                                                        display: 'inline-block'
                                                                    }}
                                                                />
                                                            );
                                                        })}
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                        {(plan.clientSummaries || []).map((cl) => (
                                            <tr key={cl.stationId} style={{ borderBottom: '1px solid var(--border)', background: 'rgba(124, 58, 237, 0.04)' }}>
                                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', fontWeight: 700, color: '#7c3aed' }}>
                                                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                                                        <Building2 size={13} />
                                                        <span>{cl.stationName}</span>
                                                    </span>
                                                </td>
                                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.82rem', textAlign: 'center', fontWeight: 800, color: '#7c3aed' }}>
                                                    {cl.tripCount}
                                                </td>
                                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.78rem', fontWeight: 600 }}>
                                                    {cl.nextOrderLabel}
                                                </td>
                                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', fontWeight: 700 }}>
                                                    {fmtNum(cl.totalGallons)}
                                                </td>
                                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', fontWeight: 700, color: '#059669' }}>
                                                    {fmtMoney(cl.totalCost)}
                                                </td>
                                                <td style={{ padding: '0.45rem 0.5rem' }}>
                                                    <span style={{ fontSize: '0.7rem', fontWeight: 700, padding: '0.12rem 0.45rem', borderRadius: '999px', background: 'rgba(124, 58, 237, 0.14)', color: '#7c3aed' }}>
                                                        Directo · No afecta promedio de estación
                                                    </span>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}
                </>
            )}

            <PlanificadorTripEditorModal
                open={tripModal.open}
                mode={tripModal.mode}
                trip={tripModal.trip}
                createDefaults={tripModal.createDefaults}
                plan={plan}
                stationsList={stationsList}
                pipasWithCap={pipasWithCap}
                transportistas={transportistas}
                portalOrders={portalOrders}
                preciosCombustible={preciosCombustible}
                leadTimeDays={leadTimeDays}
                knownClientNames={knownClientNames}
                saving={savingScenario}
                schedulingTripId={schedulingTripId}
                onClose={closeTripModal}
                onSaveStationOverride={handleSaveScenarioItem}
                onSaveDirectClient={handleSaveScenarioItem}
                onDeleteItem={handleDeleteScenarioItem}
                onRestoreAiTrip={handleRestoreAiTrip}
                onSkipAiTrip={handleSkipAiTrip}
                onLoadTripIntoForm={onLoadTripIntoForm}
                onScheduleDirect={handleScheduleDirect}
            />

            <ReportPreviewModal
                isOpen={previewOpen}
                onClose={() => setPreviewOpen(false)}
                pdfSource={previewBlob}
                title={`Planificador IA de Pipas (${horizonDays} días)`}
                subtitle={plan ? `${getDateInfo(plan.startDate).labelDMY} al ${getDateInfo(plan.endDate).labelDMY}` : ''}
                badge={plan ? `${plan.totals.totalTrips} pipas` : ''}
                totalPages={previewPages}
                fileName={`planificador_pipas_${horizonDays}d_${plan?.startDate || ''}.pdf`}
            />
        </div>
    );
}

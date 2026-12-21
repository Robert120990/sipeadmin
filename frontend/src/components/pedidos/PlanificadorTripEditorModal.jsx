import React, { useState, useEffect, useMemo } from 'react';
import {
    Truck,
    Fuel,
    Calendar,
    AlertTriangle,
    CheckCircle2,
    ArrowUpRight,
    PlusCircle,
    RefreshCw,
    Pencil,
    Trash2,
    RotateCcw,
    Sparkles,
    Building2,
    Save,
    Ban
} from 'lucide-react';
import Modal from '../Modal';
import { useConfirm } from '../ConfirmDialog';
import {
    FUEL_META,
    extractTankerSlots,
    calculateCompartmentSuggestion,
    deriveDefaultFuelPrices
} from '../../utils/pedidoSuggestionUtils';
import {
    buildManualCompartmentPlan,
    getDateInfo,
    shiftYMD
} from '../../utils/pedidoPlannerUtils';

const FUEL_KEYS = ['D', 'R', 'S', 'I'];

const fmtNum = (v, dec = 0) =>
    (Number(v) || 0).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });

const fmtMoney = (v) =>
    `$${(Number(v) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const toPos = (v) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : 0;
};

function compartmentPlanToSlotMap(compartmentPlan = []) {
    const map = {};
    if (!Array.isArray(compartmentPlan)) return map;
    compartmentPlan.forEach((cp) => {
        (cp.assignments || []).forEach((a) => {
            if (a.slotId) {
                map[a.slotId] = a.fuel || '';
            }
        });
    });
    return map;
}

export default function PlanificadorTripEditorModal({
    open,
    mode = 'inspect',
    trip = null,
    createDefaults = null,
    plan = null,
    stationsList = [],
    pipasWithCap = [],
    transportistas = [],
    portalOrders = [],
    preciosCombustible = [],
    leadTimeDays = 1,
    knownClientNames = [],
    saving = false,
    schedulingTripId = null,
    onClose,
    onSaveStationOverride,
    onSaveDirectClient,
    onDeleteItem,
    onRestoreAiTrip,
    onSkipAiTrip,
    onLoadTripIntoForm,
    onScheduleDirect
}) {
    const { confirm } = useConfirm();
    const [activeMode, setActiveMode] = useState(mode);

    // Estado del formulario (edición / creación)
    const [itemType, setItemType] = useState('station_override');
    const [stationId, setStationId] = useState('');
    const [clientName, setClientName] = useState('');
    const [brand, setBrand] = useState('OTRA');
    const [deliveryDate, setDeliveryDate] = useState('');
    const [tankerId, setTankerId] = useState('');
    const [carrierId, setCarrierId] = useState('');
    const [alloc, setAlloc] = useState({ D: '', R: '', S: '', I: '' });
    const [slotFuelMap, setSlotFuelMap] = useState({});
    const [compCustomGallons, setCompCustomGallons] = useState(false);
    const [customCost, setCustomCost] = useState('');
    const [notes, setNotes] = useState('');
    const [formError, setFormError] = useState('');

    // Inicializar estado cada vez que se abre o cambia de viaje/modo
    useEffect(() => {
        if (!open) return;
        setActiveMode(mode);
        setFormError('');

        if (mode === 'create') {
            const type = createDefaults?.itemType === 'direct_client' ? 'direct_client' : 'station_override';
            setItemType(type);
            setStationId(
                type === 'station_override'
                    ? String(createDefaults?.stationId || stationsList[0]?.id_empresa || '')
                    : ''
            );
            setClientName(type === 'direct_client' ? String(createDefaults?.clientName || '') : '');
            setBrand(createDefaults?.brand || 'OTRA');
            setDeliveryDate(createDefaults?.deliveryDate || plan?.startDate || '');
            setTankerId('');
            setCarrierId('');
            setAlloc({ D: '', R: '', S: '', I: '' });
            setSlotFuelMap({});
            setCompCustomGallons(false);
            setCustomCost('');
            setNotes('');
            return;
        }

        if (trip) {
            setItemType(trip.isDirectClient ? 'direct_client' : 'station_override');
            setStationId(trip.isDirectClient ? '' : String(trip.stationId || ''));
            setClientName(trip.isDirectClient ? String(trip.clientName || '') : '');
            setBrand(trip.brand || 'OTRA');
            setDeliveryDate(trip.deliveryDate || plan?.startDate || '');
            setTankerId(trip.tanker?.id ? String(trip.tanker.id) : '');
            setCarrierId(trip.tanker?.carrier_id ? String(trip.tanker.carrier_id) : '');
            setAlloc({
                D: toPos(trip.alloc?.D) > 0 ? String(trip.alloc.D) : '',
                R: toPos(trip.alloc?.R) > 0 ? String(trip.alloc.R) : '',
                S: toPos(trip.alloc?.S) > 0 ? String(trip.alloc.S) : '',
                I: toPos(trip.alloc?.I) > 0 ? String(trip.alloc.I) : ''
            });
            setSlotFuelMap(compartmentPlanToSlotMap(trip.compartmentPlan));
            const hasAssignedSlots = Array.isArray(trip.compartmentPlan)
                && trip.compartmentPlan.some((cp) => (cp.assignments || []).some((a) => Boolean(a.fuel)));
            setCompCustomGallons(Boolean(trip.tanker?.id && !hasAssignedSlots && toPos(trip.totalGallons) > 0));
            setCustomCost(trip.isDirectClient && trip.customCost ? String(trip.customCost) : '');
            setNotes(trip.notes || '');
        }
    }, [open, mode, trip, createDefaults, plan?.startDate, stationsList]);

    const selectedTanker = useMemo(() => {
        if (!tankerId) return null;
        return pipasWithCap.find((p) => String(p.id) === String(tankerId)) || null;
    }, [pipasWithCap, tankerId]);

    const tankerSlots = useMemo(() => extractTankerSlots(selectedTanker), [selectedTanker]);

    const groupedSlots = useMemo(() => {
        const groups = new Map();
        tankerSlots.forEach((slot) => {
            if (!groups.has(slot.compNumber)) {
                groups.set(slot.compNumber, { compNumber: slot.compNumber, totalCapacity: 0, slots: [] });
            }
            const g = groups.get(slot.compNumber);
            g.totalCapacity += slot.capacity;
            g.slots.push(slot);
        });
        return Array.from(groups.values()).sort((a, b) => a.compNumber - b.compNumber);
    }, [tankerSlots]);

    const activePrices = useMemo(() => {
        if (itemType === 'station_override' && stationId) {
            const stSum = plan?.stationSummaries?.find((s) => String(s.stationId) === String(stationId));
            if (stSum?.pricesByFuel) return stSum.pricesByFuel;
            const stRaw = stationsList.find((s) => String(s.id_empresa) === String(stationId));
            return deriveDefaultFuelPrices({
                preciosCombustible,
                portalOrders,
                stationTitle: stRaw?.estacion || ''
            });
        }
        return deriveDefaultFuelPrices({
            preciosCombustible,
            portalOrders,
            stationTitle: brand && brand !== 'OTRA' ? brand : ''
        });
    }, [itemType, stationId, brand, plan?.stationSummaries, stationsList, preciosCombustible, portalOrders]);

    const liveAllocNum = useMemo(() => ({
        D: toPos(alloc.D),
        R: toPos(alloc.R),
        S: toPos(alloc.S),
        I: toPos(alloc.I)
    }), [alloc]);

    const liveTotalGallons = liveAllocNum.D + liveAllocNum.R + liveAllocNum.S + liveAllocNum.I;

    const liveAutoCost = useMemo(() => (
        Math.round((
            (liveAllocNum.D * toPos(activePrices.D)) +
            (liveAllocNum.R * toPos(activePrices.R)) +
            (liveAllocNum.S * toPos(activePrices.S)) +
            (liveAllocNum.I * toPos(activePrices.I))
        ) * 100) / 100
    ), [liveAllocNum, activePrices]);

    const liveUtilPct = selectedTanker && toPos(selectedTanker.totalCapacity) > 0
        ? Math.round((liveTotalGallons / toPos(selectedTanker.totalCapacity)) * 100)
        : null;

    const computedOrderInfo = useMemo(() => {
        if (!deliveryDate) return null;
        const cleanStart = plan?.startDate || deliveryDate;
        const rawOrder = shiftYMD(deliveryDate, -Math.max(0, parseInt(leadTimeDays, 10) || 0));
        const effOrder = rawOrder < cleanStart ? cleanStart : rawOrder;
        return getDateInfo(effOrder);
    }, [deliveryDate, leadTimeDays, plan?.startDate]);

    const handleTankerChange = (newTankerId) => {
        setTankerId(newTankerId);
        const found = pipasWithCap.find((p) => String(p.id) === String(newTankerId));
        if (found) {
            if (found.carrier_id) setCarrierId(String(found.carrier_id));
            const newSlots = extractTankerSlots(found);
            const clearedMap = {};
            newSlots.forEach((s) => { clearedMap[s.slotId] = ''; });
            setSlotFuelMap(clearedMap);
            setCompCustomGallons(true);
        } else {
            setSlotFuelMap({});
            setCompCustomGallons(false);
        }
    };

    const handleSlotFuelChange = (slotId, fuelVal) => {
        const nextMap = { ...slotFuelMap, [slotId]: fuelVal };
        setSlotFuelMap(nextMap);
        setCompCustomGallons(false);
        if (selectedTanker) {
            const built = buildManualCompartmentPlan(selectedTanker, nextMap, activePrices);
            setAlloc({
                D: built.alloc.D > 0 ? String(built.alloc.D) : '',
                R: built.alloc.R > 0 ? String(built.alloc.R) : '',
                S: built.alloc.S > 0 ? String(built.alloc.S) : '',
                I: built.alloc.I > 0 ? String(built.alloc.I) : ''
            });
        }
    };

    const handleManualGallonChange = (fuelKey, val) => {
        setAlloc((prev) => ({ ...prev, [fuelKey]: val }));
        if (selectedTanker) {
            setCompCustomGallons(true);
        }
    };

    const handleAutoSuggestCompartments = () => {
        if (!selectedTanker || itemType !== 'station_override' || !stationId) return;
        const stSum = plan?.stationSummaries?.find((s) => String(s.stationId) === String(stationId));
        const meta = stSum?.stationMeta;
        if (!meta) {
            setFormError('No se encontraron datos de tanques de esta estación para calcular Auto IA.');
            return;
        }
        const dayEntry = (stSum.dailyTimeline || []).find((d) => d.date === deliveryDate);
        const projectedStart = dayEntry?.stockAfterExisting || dayEntry?.startStocks || meta.initialStock || {};
        const matrixE1 = {};
        FUEL_KEYS.forEach((f) => {
            if (toPos(meta.capacity?.[f]) > 0) {
                matrixE1[f] = {
                    capacidad: toPos(meta.capacity[f]),
                    inventario: toPos(projectedStart[f]),
                    programado: 0,
                    reserva: toPos(meta.reserve?.[f]),
                    promedio: toPos(meta.avgDaily?.[f])
                };
            }
        });
        const suggested = calculateCompartmentSuggestion({
            tanker: selectedTanker,
            matrixE1,
            pricesByFuel: activePrices,
            avoidOverflow: true
        });
        if (!suggested.ok || suggested.totalGallons <= 0) {
            setFormError(suggested.error || suggested.warningMessage || 'No fue posible sugerir compartimientos para esta fecha.');
            return;
        }
        setFormError('');
        setSlotFuelMap(compartmentPlanToSlotMap(suggested.compartmentPlan));
        setCompCustomGallons(false);
        setAlloc({
            D: toPos(suggested.allocE1?.D) > 0 ? String(suggested.allocE1.D) : '',
            R: toPos(suggested.allocE1?.R) > 0 ? String(suggested.allocE1.R) : '',
            S: toPos(suggested.allocE1?.S) > 0 ? String(suggested.allocE1.S) : '',
            I: toPos(suggested.allocE1?.I) > 0 ? String(suggested.allocE1.I) : ''
        });
    };

    const handleClearSlots = () => {
        const cleared = {};
        tankerSlots.forEach((s) => { cleared[s.slotId] = ''; });
        setSlotFuelMap(cleared);
        setAlloc({ D: '', R: '', S: '', I: '' });
        setCompCustomGallons(false);
    };

    const handleSave = async () => {
        setFormError('');
        if (!deliveryDate) {
            setFormError('Seleccione una fecha de descarga válida.');
            return;
        }
        if (liveTotalGallons <= 0) {
            setFormError('Ingrese al menos un combustible con galones mayores a 0.');
            return;
        }

        const hasAnyAssignedSlot = Object.values(slotFuelMap).some(Boolean);
        const compartmentPlan = (selectedTanker && !compCustomGallons && hasAnyAssignedSlot)
            ? buildManualCompartmentPlan(selectedTanker, slotFuelMap, activePrices).compartmentPlan
            : null;

        if (itemType === 'direct_client') {
            const cleanClient = clientName.trim();
            if (!cleanClient) {
                setFormError('Ingrese el nombre del cliente o destino.');
                return;
            }
            const payload = {
                item_type: 'direct_client',
                action_type: 'upsert',
                client_name: cleanClient,
                brand,
                delivery_date: deliveryDate,
                tanker_id: tankerId ? Number(tankerId) : null,
                carrier_id: carrierId ? Number(carrierId) : null,
                diesel: liveAllocNum.D,
                regular: liveAllocNum.R,
                super_gln: liveAllocNum.S,
                iondiesel: liveAllocNum.I,
                custom_cost: customCost !== '' && toPos(customCost) > 0 ? toPos(customCost) : null,
                compartment_plan: compartmentPlan,
                notes: notes.trim() || null
            };
            const existingId = activeMode === 'edit' && trip?.clientOrderId ? trip.clientOrderId : null;
            if (onSaveDirectClient) {
                await onSaveDirectClient(payload, existingId);
            }
            return;
        }

        if (!stationId) {
            setFormError('Seleccione una estación.');
            return;
        }

        // Conservar la fecha original del viaje IA si se está editando/moviendo un viaje sugerido
        const originalDate = activeMode === 'edit' && trip && !trip.isDirectClient
            ? (trip.overrideId ? (trip.originalDate || null) : trip.deliveryDate)
            : null;

        const payload = {
            item_type: 'station_override',
            action_type: 'upsert',
            station_id: String(stationId),
            delivery_date: deliveryDate,
            original_date: originalDate,
            tanker_id: tankerId ? Number(tankerId) : null,
            carrier_id: carrierId ? Number(carrierId) : null,
            diesel: liveAllocNum.D,
            regular: liveAllocNum.R,
            super_gln: liveAllocNum.S,
            iondiesel: liveAllocNum.I,
            compartment_plan: compartmentPlan,
            notes: notes.trim() || null
        };
        const existingId = activeMode === 'edit' && trip?.overrideId ? trip.overrideId : null;
        if (onSaveStationOverride) {
            await onSaveStationOverride(payload, existingId);
        }
    };

    const handleDeleteCurrent = async () => {
        if (!trip || !onDeleteItem) return;
        const label = trip.isDirectClient
            ? `el pedido directo para ${trip.clientName} (${trip.deliveryLabelDM})`
            : `el pedido manual de ${trip.stationName} (${trip.deliveryLabelDM})`;
        if (!await confirm(`¿Eliminar ${label}?`, { variant: 'danger' })) return;
        const id = trip.isDirectClient ? trip.clientOrderId : trip.overrideId;
        await onDeleteItem(id, trip);
    };

    const handleSkipCurrentAi = async () => {
        if (!trip || !onSkipAiTrip) return;
        if (!await confirm(`¿Omitir el viaje sugerido para ${trip.stationName} el ${trip.deliveryLabelDM}? El plan recalculará los días siguientes.`)) return;
        await onSkipAiTrip(trip);
    };

    const handleRestoreCurrentAi = async () => {
        if (!trip || !onRestoreAiTrip) return;
        await onRestoreAiTrip(trip);
    };

    const inputStyle = {
        height: '36px',
        fontSize: '0.82rem',
        padding: '0 0.55rem',
        borderRadius: '6px',
        border: '1px solid var(--border)',
        background: 'var(--bg-color)',
        color: 'var(--text-color)',
        width: '100%'
    };

    const labelStyle = {
        display: 'block',
        fontSize: '0.71rem',
        fontWeight: 700,
        color: 'var(--text-muted)',
        textTransform: 'uppercase',
        marginBottom: '0.2rem'
    };

    // Título dinámico del modal
    const modalTitle = (() => {
        if (activeMode === 'create') {
            return (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                    {itemType === 'direct_client'
                        ? <Building2 size={17} color="#7c3aed" />
                        : <Truck size={17} color="var(--primary)" />}
                    <span>{itemType === 'direct_client' ? 'Nuevo Pedido Directo a Cliente' : 'Agregar Pedido a Estación'}</span>
                </span>
            );
        }
        if (!trip) return '';
        return (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                {trip.isDirectClient
                    ? <Building2 size={17} color="#7c3aed" />
                    : <Truck size={17} color={trip.isEdited || trip.isManual ? '#0d9488' : 'var(--primary)'} />}
                <span>{trip.stationName}</span>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                    · {trip.deliveryDayFull} {trip.deliveryLabelDMY}
                </span>
                {trip.isDirectClient && (
                    <span style={{ fontSize: '0.67rem', fontWeight: 700, padding: '0.1rem 0.4rem', borderRadius: '999px', background: 'rgba(124, 58, 237, 0.16)', color: '#7c3aed' }}>
                        Directo Cliente
                    </span>
                )}
                {!trip.isDirectClient && trip.isEdited && (
                    <span style={{ fontSize: '0.67rem', fontWeight: 700, padding: '0.1rem 0.4rem', borderRadius: '999px', background: 'rgba(13, 148, 136, 0.16)', color: '#0d9488' }}>
                        Editado
                    </span>
                )}
                {!trip.isDirectClient && trip.isManual && (
                    <span style={{ fontSize: '0.67rem', fontWeight: 700, padding: '0.1rem 0.4rem', borderRadius: '999px', background: 'rgba(217, 119, 6, 0.16)', color: '#d97706' }}>
                        Manual
                    </span>
                )}
            </span>
        );
    })();

    // Footer dinámico del modal
    const modalFooter = (() => {
        if (activeMode === 'inspect' && trip) {
            return (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <div style={{ display: 'inline-flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                        <button type="button" onClick={onClose} className="btn-secondary" style={{ height: '36px' }}>
                            Cerrar
                        </button>
                        {!trip.isDirectClient && trip.isEdited && onRestoreAiTrip && (
                            <button
                                type="button"
                                disabled={saving}
                                onClick={handleRestoreCurrentAi}
                                className="btn-secondary"
                                style={{ height: '36px', display: 'inline-flex', alignItems: 'center', gap: '0.3rem', color: '#0d9488' }}
                            >
                                <RotateCcw size={13} />
                                <span>Restaurar IA</span>
                            </button>
                        )}
                        {(trip.isDirectClient || trip.isManual) && onDeleteItem && (
                            <button
                                type="button"
                                disabled={saving}
                                onClick={handleDeleteCurrent}
                                className="btn-secondary"
                                style={{ height: '36px', display: 'inline-flex', alignItems: 'center', gap: '0.3rem', color: '#dc2626', borderColor: 'rgba(220,38,38,0.35)' }}
                            >
                                <Trash2 size={13} />
                                <span>Eliminar</span>
                            </button>
                        )}
                    </div>

                    <div style={{ display: 'inline-flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                        <button
                            type="button"
                            onClick={() => setActiveMode('edit')}
                            className="btn-secondary"
                            style={{ height: '36px', display: 'inline-flex', alignItems: 'center', gap: '0.3rem', color: trip.isDirectClient ? '#7c3aed' : 'var(--primary)', borderColor: trip.isDirectClient ? 'rgba(124,58,237,0.45)' : 'var(--primary)' }}
                        >
                            <Pencil size={13} />
                            <span>Editar</span>
                        </button>
                        {!trip.isDirectClient && onLoadTripIntoForm && (
                            <button
                                type="button"
                                onClick={() => {
                                    const t = trip;
                                    onClose();
                                    onLoadTripIntoForm(t);
                                }}
                                className="btn-secondary"
                                style={{ height: '36px', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                            >
                                <ArrowUpRight size={14} />
                                <span>Cargar en Formulario</span>
                            </button>
                        )}
                        {!trip.isDirectClient && onScheduleDirect && (
                            <button
                                type="button"
                                disabled={schedulingTripId === trip.id}
                                onClick={async () => {
                                    const t = trip;
                                    const ok = await onScheduleDirect(t);
                                    if (ok) onClose();
                                }}
                                className="btn-primary"
                                style={{ height: '36px', background: '#059669', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                            >
                                {schedulingTripId === trip.id ? <RefreshCw size={14} className="spin" /> : <PlusCircle size={14} />}
                                <span>Programar Directo en RRS</span>
                            </button>
                        )}
                    </div>
                </div>
            );
        }

        // Modo edición o creación
        return (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', flexWrap: 'wrap', gap: '0.5rem' }}>
                <div style={{ display: 'inline-flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                    <button
                        type="button"
                        onClick={() => (activeMode === 'edit' && mode === 'inspect' ? setActiveMode('inspect') : onClose())}
                        className="btn-secondary"
                        style={{ height: '36px' }}
                    >
                        Cancelar
                    </button>
                    {activeMode === 'edit' && trip && !trip.isDirectClient && !trip.overrideId && onSkipAiTrip && (
                        <button
                            type="button"
                            disabled={saving}
                            onClick={handleSkipCurrentAi}
                            className="btn-secondary"
                            style={{ height: '36px', display: 'inline-flex', alignItems: 'center', gap: '0.3rem', color: '#d97706', borderColor: 'rgba(217,119,6,0.4)' }}
                        >
                            <Ban size={13} />
                            <span>Omitir viaje</span>
                        </button>
                    )}
                    {activeMode === 'edit' && trip && !trip.isDirectClient && trip.isEdited && onRestoreAiTrip && (
                        <button
                            type="button"
                            disabled={saving}
                            onClick={handleRestoreCurrentAi}
                            className="btn-secondary"
                            style={{ height: '36px', display: 'inline-flex', alignItems: 'center', gap: '0.3rem', color: '#0d9488' }}
                        >
                            <RotateCcw size={13} />
                            <span>Restaurar IA</span>
                        </button>
                    )}
                    {activeMode === 'edit' && trip && (trip.isDirectClient || trip.isManual) && onDeleteItem && (
                        <button
                            type="button"
                            disabled={saving}
                            onClick={handleDeleteCurrent}
                            className="btn-secondary"
                            style={{ height: '36px', display: 'inline-flex', alignItems: 'center', gap: '0.3rem', color: '#dc2626', borderColor: 'rgba(220,38,38,0.35)' }}
                        >
                            <Trash2 size={13} />
                            <span>Eliminar</span>
                        </button>
                    )}
                </div>

                <button
                    type="button"
                    disabled={saving}
                    onClick={handleSave}
                    className="btn-primary"
                    style={{
                        height: '36px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.35rem',
                        background: itemType === 'direct_client' ? '#7c3aed' : '#059669'
                    }}
                >
                    {saving ? <RefreshCw size={14} className="spin" /> : <Save size={14} />}
                    <span>
                        {itemType === 'direct_client' ? 'Guardar Pedido Cliente' : 'Aplicar y Recalcular'}
                    </span>
                </button>
            </div>
        );
    })();

    return (
        <Modal
            open={open}
            onClose={onClose}
            size="md"
            title={modalTitle}
            footer={modalFooter}
        >
            {activeMode === 'inspect' && trip && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem', fontSize: '0.82rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', padding: '0.6rem 0.75rem', borderRadius: '8px', background: 'var(--bg-secondary)', border: '1px solid var(--border)' }}>
                        <div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>Pedir en Portal El</div>
                            <strong style={{ color: trip.urgency === 'HOY' ? '#dc2626' : 'var(--primary)' }}>
                                <Calendar size={12} style={{ verticalAlign: '-1px', marginRight: '4px' }} />
                                {trip.orderDayShort} {trip.orderLabelDMY} ({trip.urgency})
                            </strong>
                        </div>
                        <div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                                {trip.isDirectClient ? 'Pipa / Modalidad' : 'Pipa Sugerida'}
                            </div>
                            <strong>{trip.tanker.code}</strong> ({trip.utilizationPct}% · {trip.tanker.carrier_name})
                        </div>
                        <div style={{ textAlign: 'right' }}>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>Costo Estimado</div>
                            <strong style={{ color: '#059669', fontSize: '0.95rem' }}>{fmtMoney(trip.estimatedCost)}</strong>
                        </div>
                    </div>

                    {trip.isDirectClient ? (
                        <div style={{
                            display: 'flex',
                            alignItems: 'flex-start',
                            gap: '0.45rem',
                            fontSize: '0.76rem',
                            padding: '0.5rem 0.65rem',
                            borderRadius: '6px',
                            background: 'rgba(124, 58, 237, 0.10)',
                            border: '1px solid rgba(124, 58, 237, 0.3)',
                            color: '#7c3aed'
                        }}>
                            <Building2 size={14} style={{ flexShrink: 0, marginTop: '1px' }} />
                            <span>
                                <strong>Despacho directo a cliente:</strong> no afecta el inventario ni el promedio de ventas de ninguna estación. Solo suma pipas, galones e inversión ($) al plan.
                            </span>
                        </div>
                    ) : (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                            {trip.urgency === 'HOY' ? <AlertTriangle size={14} color="#dc2626" /> : <CheckCircle2 size={14} color="#10b981" />}
                            <span>
                                {trip.isEdited && trip.originalDate
                                    ? <>Editado manualmente (origen IA: <strong>{getDateInfo(trip.originalDate).labelDMY}</strong>). El plan recalculó automáticamente los días siguientes.</>
                                    : trip.isManual
                                        ? <>Pedido manual agregado al escenario. El plan recalculó automáticamente los días siguientes.</>
                                        : <>Detonante: <strong>{trip.triggerFuelLabel}</strong> proyecta bajar a <strong>{trip.daysBeforeTrip} días</strong> sobre reserva.</>}
                            </span>
                        </div>
                    )}

                    {trip.notes && (
                        <div style={{ fontSize: '0.76rem', padding: '0.45rem 0.6rem', borderRadius: '6px', background: 'var(--bg-secondary)', border: '1px solid var(--border)', color: 'var(--text-color)' }}>
                            <strong>Nota:</strong> {trip.notes}
                        </div>
                    )}

                    {/* Galones por combustible */}
                    <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                        {FUEL_KEYS.map((f) => {
                            const qty = Number(trip.alloc?.[f] || 0);
                            if (qty <= 0) return null;
                            const meta = FUEL_META[f];
                            return (
                                <div key={f} style={{ flex: '1 1 100px', padding: '0.45rem 0.6rem', borderRadius: '6px', background: meta.bg, border: `1px solid ${meta.border}` }}>
                                    <div style={{ fontSize: '0.68rem', fontWeight: 700, color: meta.color }}>{meta.label}</div>
                                    <div style={{ fontSize: '0.95rem', fontWeight: 800, color: 'var(--text-color)' }}>{fmtNum(qty)} gln</div>
                                </div>
                            );
                        })}
                    </div>

                    {/* Distribución visual por compartimientos C1..CN */}
                    {Array.isArray(trip.compartmentPlan) && trip.compartmentPlan.length > 0 && (
                        <div>
                            <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: '0.35rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                                <Fuel size={12} color="var(--primary)" /> Distribución por Compartimientos ({fmtNum(trip.totalGallons)} gln)
                            </div>
                            <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                                {trip.compartmentPlan.map((cp) => (
                                    <div key={cp.compNumber} style={{ flex: '1 1 82px', padding: '0.35rem 0.45rem', borderRadius: '6px', border: '1px solid var(--border)', background: 'var(--bg-secondary)', fontSize: '0.72rem' }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: '0.15rem', marginBottom: '0.2rem' }}>
                                            <span style={{ color: 'var(--text-muted)', fontWeight: 700 }}>C{cp.compNumber}</span>
                                            <strong>{fmtNum(cp.totalCapacity)}</strong>
                                        </div>
                                        {(cp.assignments || []).map((asgn, i) => {
                                            const meta = asgn.fuel ? FUEL_META[asgn.fuel] : null;
                                            return (
                                                <div key={asgn.slotId || i} style={{
                                                    display: 'flex',
                                                    justifyContent: 'space-between',
                                                    padding: '0.1rem 0.28rem',
                                                    borderRadius: '4px',
                                                    marginTop: '0.15rem',
                                                    fontSize: '0.66rem',
                                                    fontWeight: 700,
                                                    background: meta ? meta.bg : 'transparent',
                                                    color: meta ? meta.color : 'var(--text-muted)'
                                                }}>
                                                    <span>{meta ? meta.short : 'Vacío'}</span>
                                                    <span>{fmtNum(asgn.capacity)}</span>
                                                </div>
                                            );
                                        })}
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            )}

            {(activeMode === 'edit' || activeMode === 'create') && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', fontSize: '0.82rem' }}>
                    {/* Selector de tipo cuando se crea un nuevo pedido */}
                    {activeMode === 'create' && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                            <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', padding: '3px', background: 'var(--bg-secondary)', border: '1px solid var(--border)', borderRadius: '8px' }}>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setItemType('direct_client');
                                        setFormError('');
                                    }}
                                    style={{
                                        flex: '1 1 180px',
                                        height: '32px',
                                        fontSize: '0.76rem',
                                        fontWeight: 700,
                                        borderRadius: '6px',
                                        border: 'none',
                                        cursor: 'pointer',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        gap: '0.35rem',
                                        background: itemType === 'direct_client' ? '#7c3aed' : 'transparent',
                                        color: itemType === 'direct_client' ? '#fff' : 'var(--text-muted)'
                                    }}
                                >
                                    <Building2 size={14} />
                                    <span>Pedido Directo a Cliente</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setItemType('station_override');
                                        if (!stationId && stationsList[0]?.id_empresa) {
                                            setStationId(String(stationsList[0].id_empresa));
                                        }
                                        setFormError('');
                                    }}
                                    style={{
                                        flex: '1 1 180px',
                                        height: '32px',
                                        fontSize: '0.76rem',
                                        fontWeight: 700,
                                        borderRadius: '6px',
                                        border: 'none',
                                        cursor: 'pointer',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        gap: '0.35rem',
                                        background: itemType === 'station_override' ? 'var(--primary)' : 'transparent',
                                        color: itemType === 'station_override' ? '#fff' : 'var(--text-muted)'
                                    }}
                                >
                                    <Fuel size={14} />
                                    <span>Pedido a Estación</span>
                                </button>
                            </div>

                            <div style={{
                                fontSize: '0.74rem',
                                padding: '0.45rem 0.65rem',
                                borderRadius: '6px',
                                background: itemType === 'direct_client' ? 'rgba(124, 58, 237, 0.09)' : 'rgba(37, 99, 235, 0.08)',
                                border: itemType === 'direct_client' ? '1px solid rgba(124, 58, 237, 0.28)' : '1px solid rgba(37, 99, 235, 0.25)',
                                color: itemType === 'direct_client' ? '#7c3aed' : 'var(--primary)'
                            }}>
                                {itemType === 'direct_client'
                                    ? 'Se despacha directo al cliente: suma pipas, galones e inversión ($) al plan, sin afectar el inventario ni el promedio de ventas de ninguna estación.'
                                    : 'Se suma al inventario proyectado de la estación en esa fecha y recalcula automáticamente las siguientes pipas.'}
                            </div>
                        </div>
                    )}

                    {/* Campos principales en .form-grid .form-grid-2 */}
                    <div className="form-grid form-grid-2" style={{ gap: '0.6rem' }}>
                        {itemType === 'direct_client' ? (
                            <>
                                <div>
                                    <label style={labelStyle}>Cliente / Destino *</label>
                                    <input
                                        type="text"
                                        list="planificador-known-clients"
                                        value={clientName}
                                        onChange={(e) => setClientName(e.target.value)}
                                        placeholder="Ej. Constructora Alfa"
                                        maxLength={150}
                                        style={inputStyle}
                                    />
                                    <datalist id="planificador-known-clients">
                                        {knownClientNames.map((cn) => (
                                            <option key={cn} value={cn} />
                                        ))}
                                    </datalist>
                                </div>
                                <div>
                                    <label style={labelStyle}>Marca / Origen</label>
                                    <select value={brand} onChange={(e) => setBrand(e.target.value)} style={inputStyle}>
                                        <option value="PUMA">PUMA</option>
                                        <option value="SHELL">SHELL</option>
                                        <option value="OTRA">OTRA / Directo</option>
                                    </select>
                                </div>
                            </>
                        ) : (
                            <div className="span-2">
                                <label style={labelStyle}>Estación *</label>
                                <select
                                    value={stationId}
                                    disabled={activeMode === 'edit'}
                                    onChange={(e) => setStationId(e.target.value)}
                                    style={{ ...inputStyle, opacity: activeMode === 'edit' ? 0.75 : 1 }}
                                >
                                    <option value="">Seleccionar estación...</option>
                                    {stationsList.map((st) => (
                                        <option key={st.id_empresa} value={st.id_empresa}>
                                            {st.estacion} ({st.id_empresa})
                                        </option>
                                    ))}
                                </select>
                            </div>
                        )}

                        <div>
                            <label style={labelStyle}>Fecha de Descarga *</label>
                            <input
                                type="date"
                                min={plan?.startDate || undefined}
                                value={deliveryDate}
                                onChange={(e) => setDeliveryDate(e.target.value)}
                                style={inputStyle}
                            />
                            {computedOrderInfo && (
                                <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: '0.18rem' }}>
                                    Pedir en portal: <strong>{computedOrderInfo.dayShort} {computedOrderInfo.labelDMY}</strong>
                                </div>
                            )}
                        </div>

                        <div>
                            <label style={labelStyle}>Pipa / Cisterna</label>
                            <select
                                value={tankerId}
                                onChange={(e) => handleTankerChange(e.target.value)}
                                style={inputStyle}
                            >
                                <option value="">Sin pipa fija / Manual</option>
                                {pipasWithCap.map((p) => (
                                    <option key={p.id} value={p.id}>
                                        {p.code} ({fmtNum(p.totalCapacity)} gln)
                                    </option>
                                ))}
                            </select>
                        </div>
                    </div>

                    {/* Galones por combustible */}
                    <div style={{ padding: '0.6rem 0.75rem', borderRadius: '8px', background: 'var(--bg-secondary)', border: '1px solid var(--border)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.4rem', marginBottom: '0.45rem' }}>
                            <span style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                                Galones por Combustible
                            </span>
                            <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                                Total: <strong style={{ color: 'var(--text-color)' }}>{fmtNum(liveTotalGallons)} gln</strong>
                                {liveUtilPct !== null && (
                                    <> · <strong style={{ color: liveUtilPct > 100 ? '#dc2626' : '#059669' }}>{liveUtilPct}% pipa</strong></>
                                )}
                                {' · '}
                                <strong style={{ color: '#059669' }}>{fmtMoney(itemType === 'direct_client' && toPos(customCost) > 0 ? toPos(customCost) : liveAutoCost)}</strong>
                            </span>
                        </div>

                        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                            {FUEL_KEYS.map((f) => {
                                const meta = FUEL_META[f];
                                return (
                                    <div key={f} style={{ flex: '1 1 105px', maxWidth: '128px' }}>
                                        <label style={{ display: 'block', fontSize: '0.68rem', fontWeight: 800, color: meta.color, marginBottom: '0.18rem' }}>
                                            {meta.label}
                                        </label>
                                        <input
                                            type="number"
                                            min="0"
                                            step="100"
                                            placeholder="0"
                                            value={alloc[f]}
                                            onChange={(e) => handleManualGallonChange(f, e.target.value)}
                                            style={{
                                                ...inputStyle,
                                                textAlign: 'right',
                                                borderColor: toPos(alloc[f]) > 0 ? meta.border : 'var(--border)'
                                            }}
                                        />
                                    </div>
                                );
                            })}
                        </div>
                        {selectedTanker && liveUtilPct !== null && liveUtilPct > 100 && (
                            <div style={{
                                marginTop: '0.45rem',
                                padding: '0.35rem 0.55rem',
                                borderRadius: '6px',
                                background: 'rgba(245, 158, 11, 0.14)',
                                border: '1px solid rgba(245, 158, 11, 0.4)',
                                color: '#b45309',
                                fontSize: '0.72rem',
                                fontWeight: 600
                            }}>
                                ⚠️ La carga ({fmtNum(liveTotalGallons)} gln) excede la capacidad de {selectedTanker.code} ({fmtNum(selectedTanker.totalCapacity)} gln).
                            </div>
                        )}
                    </div>

                    {/* Compartimientos interactivos cuando hay pipa seleccionada */}
                    {groupedSlots.length > 0 && (
                        <div style={{ padding: '0.6rem 0.75rem', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg-color)' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.4rem', marginBottom: '0.45rem' }}>
                                <span style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                                    <Fuel size={12} color="var(--primary)" /> Compartimientos C1..C{groupedSlots.length}
                                    {compCustomGallons && (
                                        <span style={{ fontSize: '0.66rem', color: '#d97706', textTransform: 'none', fontWeight: 600 }}>
                                            (Galonaje personalizado)
                                        </span>
                                    )}
                                </span>
                                <div style={{ display: 'inline-flex', gap: '0.3rem', flexWrap: 'wrap' }}>
                                    {itemType === 'station_override' && stationId && (
                                        <button
                                            type="button"
                                            onClick={handleAutoSuggestCompartments}
                                            className="btn-secondary"
                                            style={{ height: '26px', padding: '0 0.5rem', fontSize: '0.7rem', display: 'inline-flex', alignItems: 'center', gap: '0.25rem', color: '#059669' }}
                                        >
                                            <Sparkles size={11} />
                                            <span>Auto IA</span>
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        onClick={handleClearSlots}
                                        className="btn-secondary"
                                        style={{ height: '26px', padding: '0 0.5rem', fontSize: '0.7rem' }}
                                    >
                                        Vaciar
                                    </button>
                                </div>
                            </div>

                            <div style={{ display: 'flex', gap: '0.38rem', flexWrap: 'wrap' }}>
                                {groupedSlots.map((cp) => (
                                    <div key={cp.compNumber} style={{ flex: '1 1 92px', padding: '0.35rem 0.45rem', borderRadius: '6px', border: '1px solid var(--border)', background: 'var(--bg-secondary)', fontSize: '0.72rem' }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.22rem', borderBottom: '1px solid var(--border)', paddingBottom: '0.12rem' }}>
                                            <span style={{ fontWeight: 700, color: 'var(--text-muted)' }}>C{cp.compNumber}</span>
                                            <strong>{fmtNum(cp.totalCapacity)}</strong>
                                        </div>
                                        {cp.slots.map((slot) => {
                                            const val = slotFuelMap[slot.slotId] || '';
                                            const meta = val ? FUEL_META[val] : null;
                                            return (
                                                <div key={slot.slotId} style={{ marginTop: '0.2rem' }}>
                                                    {cp.slots.length > 1 && (
                                                        <div style={{ fontSize: '0.62rem', color: 'var(--text-muted)', marginBottom: '0.1rem' }}>
                                                            S{slot.sepNumber} · {fmtNum(slot.capacity)} gln
                                                        </div>
                                                    )}
                                                    <select
                                                        value={val}
                                                        onChange={(e) => handleSlotFuelChange(slot.slotId, e.target.value)}
                                                        style={{
                                                            width: '100%',
                                                            height: '26px',
                                                            fontSize: '0.7rem',
                                                            fontWeight: 700,
                                                            borderRadius: '4px',
                                                            border: `1px solid ${meta ? meta.border : 'var(--border)'}`,
                                                            background: meta ? meta.bg : 'var(--bg-color)',
                                                            color: meta ? meta.color : 'var(--text-muted)',
                                                            padding: '0 0.25rem'
                                                        }}
                                                    >
                                                        <option value="">Vacío</option>
                                                        {FUEL_KEYS.map((fk) => (
                                                            <option key={fk} value={fk}>{FUEL_META[fk].short}</option>
                                                        ))}
                                                    </select>
                                                </div>
                                            );
                                        })}
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Costo personalizado (clientes directos) y Nota */}
                    <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
                        {itemType === 'direct_client' && (
                            <div style={{ width: '140px' }}>
                                <label style={labelStyle}>Costo ($) Opcional</label>
                                <input
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    value={customCost}
                                    onChange={(e) => setCustomCost(e.target.value)}
                                    placeholder={liveAutoCost > 0 ? `Auto: ${fmtNum(liveAutoCost, 0)}` : 'Automático'}
                                    style={{ ...inputStyle, textAlign: 'right' }}
                                />
                            </div>
                        )}
                        <div style={{ flex: '1 1 200px' }}>
                            <label style={labelStyle}>Nota / Referencia</label>
                            <input
                                type="text"
                                value={notes}
                                onChange={(e) => setNotes(e.target.value)}
                                maxLength={255}
                                placeholder={itemType === 'direct_client' ? 'Ej. Entrega directa obra carretera' : 'Ej. Refuerzo fin de semana'}
                                style={inputStyle}
                            />
                        </div>
                    </div>

                    {formError && (
                        <div style={{
                            padding: '0.45rem 0.65rem',
                            borderRadius: '6px',
                            background: 'rgba(239, 68, 68, 0.12)',
                            border: '1px solid rgba(239, 68, 68, 0.35)',
                            color: '#dc2626',
                            fontSize: '0.76rem',
                            fontWeight: 600
                        }}>
                            {formError}
                        </div>
                    )}
                </div>
            )}
        </Modal>
    );
}

import React, { useState, useMemo, useEffect } from 'react';
import {
    LayoutGrid,
    Columns,
    PhoneCall,
    Pencil,
    Building2,
    RotateCcw,
    Plus
} from 'lucide-react';
import { buildStationWeekMatrix } from '../../utils/pedidoPlannerUtils';
import { useViewport } from '../../hooks/useViewport';

const fmtNum = (v, dec = 0) =>
    (Number(v) || 0).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });

const fmtK = (v) => {
    const n = Number(v) || 0;
    if (n >= 1000) {
        const k = n / 1000;
        return `${Number.isInteger(k) ? k : k.toFixed(1)}k`;
    }
    return String(Math.round(n));
};

const fmtMoney = (v) =>
    `$${(Number(v) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const fmtMoneyShort = (v) => {
    const n = Number(v) || 0;
    if (n >= 1000) return `$${(n / 1000).toFixed(1)}k`;
    return `$${Math.round(n)}`;
};

function BrandDot({ brand }) {
    const color = brand === 'PUMA' ? '#059669' : brand === 'SHELL' ? '#eab308' : '#64748b';
    return (
        <span
            title={brand}
            style={{
                width: '8px',
                height: '8px',
                borderRadius: '50%',
                background: color,
                display: 'inline-block',
                flexShrink: 0
            }}
        />
    );
}

function FuelMixBar({ alloc = {}, total = 0 }) {
    const sum = Number(total) || (Number(alloc.D || 0) + Number(alloc.R || 0) + Number(alloc.S || 0) + Number(alloc.I || 0));
    if (sum <= 0) return null;
    const items = [
        { k: 'D', v: Number(alloc.D || 0), color: '#d97706' },
        { k: 'R', v: Number(alloc.R || 0), color: '#059669' },
        { k: 'S', v: Number(alloc.S || 0), color: '#dc2626' },
        { k: 'I', v: Number(alloc.I || 0), color: '#7c3aed' }
    ].filter((x) => x.v > 0);

    return (
        <div
            style={{
                display: 'flex',
                width: '100%',
                height: '4px',
                borderRadius: '999px',
                overflow: 'hidden',
                background: 'rgba(148,163,184,0.2)',
                marginTop: '3px'
            }}
        >
            {items.map((x) => (
                <span
                    key={x.k}
                    style={{
                        width: `${(x.v / sum) * 100}%`,
                        background: x.color,
                        display: 'block'
                    }}
                />
            ))}
        </div>
    );
}

function getTripTone(trip) {
    if (trip.isDirectClient) {
        return { bg: 'rgba(124, 58, 237, 0.12)', border: 'rgba(124, 58, 237, 0.48)', accent: '#7c3aed' };
    }
    if (trip.isEdited) {
        return { bg: 'rgba(13, 148, 136, 0.12)', border: 'rgba(13, 148, 136, 0.5)', accent: '#0d9488' };
    }
    if (trip.isManual) {
        return { bg: 'rgba(217, 119, 6, 0.12)', border: 'rgba(217, 119, 6, 0.48)', accent: '#d97706' };
    }
    if (trip.urgency === 'HOY') {
        return { bg: 'rgba(239, 68, 68, 0.10)', border: 'rgba(239, 68, 68, 0.45)', accent: '#dc2626' };
    }
    if (trip.urgency === 'MAÑANA') {
        return { bg: 'rgba(245, 158, 11, 0.10)', border: 'rgba(245, 158, 11, 0.45)', accent: '#d97706' };
    }
    return { bg: 'rgba(37, 99, 235, 0.08)', border: 'rgba(37, 99, 235, 0.32)', accent: '#2563eb' };
}

export default function PlanificadorVisualMatrix({
    plan,
    onInspectTrip,
    onQuickAddOnCell,
    onRestoreSkippedDay
}) {
    const { isMobile } = useViewport();
    const matrix = useMemo(() => buildStationWeekMatrix(plan), [plan]);

    // En 7 días mostrar por defecto Matriz Día × Estación; en 14/30 días mostrar Matriz Semana × Estación
    const [layoutMode, setLayoutMode] = useState(() => (plan?.horizonDays > 7 ? 'semanas' : 'dias'));
    const [selectedWeekFilter, setSelectedWeekFilter] = useState('TODAS'); // 'TODAS' | weekIndex

    const firstClientIndex = useMemo(
        () => matrix.rows.findIndex((r) => r.isDirectClient),
        [matrix.rows]
    );

    useEffect(() => {
        if (!plan) return;
        setLayoutMode(plan.horizonDays > 7 ? 'semanas' : 'dias');
        setSelectedWeekFilter('TODAS');
    }, [plan?.horizonDays]);

    const visibleDays = useMemo(() => {
        if (!plan?.calendarDays) return [];
        if (selectedWeekFilter === 'TODAS') return plan.calendarDays;
        return plan.calendarDays.filter((d) => String(d.weekIndex) === String(selectedWeekFilter));
    }, [plan, selectedWeekFilter]);

    const visibleWeekGroups = useMemo(() => {
        if (!matrix.weeks.length) return [];
        if (selectedWeekFilter === 'TODAS') return matrix.weeks;
        return matrix.weeks.filter((w) => String(w.weekIndex) === String(selectedWeekFilter));
    }, [matrix.weeks, selectedWeekFilter]);

    if (!plan || !matrix.rows.length) {
        return null;
    }

    const stickyColStyle = isMobile
        ? {
            background: 'var(--card-bg, var(--bg-color))',
            borderRight: '2px solid var(--border)'
        }
        : {
            position: 'sticky',
            left: 0,
            zIndex: 2,
            background: 'var(--card-bg, var(--bg-color))',
            borderRight: '2px solid var(--border)'
        };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {/* Sub-barra de control visual: Agrupado por Semanas vs Día a Día + Leyenda */}
            <div className="card glass" style={{ padding: '0.65rem 0.9rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <div style={{ display: 'inline-flex', flexWrap: 'wrap', padding: '2px', background: 'var(--bg-secondary)', border: '1px solid var(--border)', borderRadius: '7px', gap: '2px' }}>
                        <button
                            type="button"
                            onClick={() => setLayoutMode('semanas')}
                            style={{
                                height: '28px',
                                padding: '0 0.65rem',
                                fontSize: '0.74rem',
                                fontWeight: 700,
                                borderRadius: '5px',
                                border: 'none',
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.3rem',
                                background: layoutMode === 'semanas' ? 'var(--primary)' : 'transparent',
                                color: layoutMode === 'semanas' ? '#fff' : 'var(--text-muted)'
                            }}
                        >
                            <LayoutGrid size={13} />
                            <span>Estaciones × Semanas</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setLayoutMode('dias')}
                            style={{
                                height: '28px',
                                padding: '0 0.65rem',
                                fontSize: '0.74rem',
                                fontWeight: 700,
                                borderRadius: '5px',
                                border: 'none',
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.3rem',
                                background: layoutMode === 'dias' ? 'var(--primary)' : 'transparent',
                                color: layoutMode === 'dias' ? '#fff' : 'var(--text-muted)'
                            }}
                        >
                            <Columns size={13} />
                            <span>Estaciones × Días</span>
                        </button>
                    </div>

                    {layoutMode === 'dias' && matrix.weeks.length > 1 && (
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', flexWrap: 'wrap' }}>
                            <button
                                type="button"
                                onClick={() => setSelectedWeekFilter('TODAS')}
                                style={{
                                    height: '26px',
                                    padding: '0 0.55rem',
                                    fontSize: '0.72rem',
                                    fontWeight: 700,
                                    borderRadius: '999px',
                                    border: selectedWeekFilter === 'TODAS' ? '1px solid var(--primary)' : '1px solid var(--border)',
                                    background: selectedWeekFilter === 'TODAS' ? 'rgba(37, 99, 235, 0.14)' : 'var(--bg-color)',
                                    color: selectedWeekFilter === 'TODAS' ? 'var(--primary)' : 'var(--text-muted)',
                                    cursor: 'pointer'
                                }}
                            >
                                Todo ({plan.horizonDays}d)
                            </button>
                            {matrix.weeks.map((w) => {
                                const active = String(selectedWeekFilter) === String(w.weekIndex);
                                return (
                                    <button
                                        key={w.weekIndex}
                                        type="button"
                                        onClick={() => setSelectedWeekFilter(String(w.weekIndex))}
                                        style={{
                                            height: '26px',
                                            padding: '0 0.55rem',
                                            fontSize: '0.72rem',
                                            fontWeight: 700,
                                            borderRadius: '999px',
                                            border: active ? '1px solid var(--primary)' : '1px solid var(--border)',
                                            background: active ? 'rgba(37, 99, 235, 0.14)' : 'var(--bg-color)',
                                            color: active ? 'var(--primary)' : 'var(--text-muted)',
                                            cursor: 'pointer'
                                        }}
                                        title={`${w.startLabel} - ${w.endLabel}`}
                                    >
                                        Sem {w.weekIndex} ({w.tripCount})
                                    </button>
                                );
                            })}
                        </div>
                    )}
                </div>

                {/* Leyenda compacta */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', fontSize: '0.72rem', color: 'var(--text-muted)', alignItems: 'center' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                        <span style={{ width: '9px', height: '9px', borderRadius: '3px', background: '#10b981' }} /> Ya programada
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                        <span style={{ width: '9px', height: '9px', borderRadius: '3px', background: '#ef4444' }} /> Pedir hoy
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                        <span style={{ width: '9px', height: '9px', borderRadius: '3px', background: '#2563eb' }} /> Sugerida IA
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                        <span style={{ width: '9px', height: '9px', borderRadius: '3px', background: '#0d9488' }} /> Editada / Manual
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                        <span style={{ width: '9px', height: '9px', borderRadius: '3px', background: '#7c3aed' }} /> Directo Cliente
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                        <span style={{ width: '8px', height: '4px', borderRadius: '2px', background: '#d97706' }} />D
                        <span style={{ width: '8px', height: '4px', borderRadius: '2px', background: '#059669' }} />R
                        <span style={{ width: '8px', height: '4px', borderRadius: '2px', background: '#dc2626' }} />S
                        <span style={{ width: '8px', height: '4px', borderRadius: '2px', background: '#7c3aed' }} />I
                    </span>
                </div>
            </div>

            {/* MODO A: MATRIZ ESTACIÓN × SEMANAS (Vista ejecutiva semanal / mensual ultra ordenada) */}
            {layoutMode === 'semanas' && (
                <div className="card glass table-responsive" style={{ padding: 0 }}>
                    <table style={{ width: '100%', minWidth: `${Math.max(820, 210 + matrix.weeks.length * 190 + 135)}px`, borderCollapse: 'collapse' }}>
                        <thead>
                            <tr style={{ background: 'var(--bg-secondary)', borderBottom: '2px solid var(--border)' }}>
                                <th style={{ ...stickyColStyle, background: 'var(--bg-secondary)', padding: '0.5rem 0.65rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'left', width: '200px' }}>
                                    Estación ({matrix.rows.length})
                                </th>
                                {matrix.weeks.map((w) => (
                                    <th key={w.weekIndex} style={{ padding: '0.45rem 0.55rem', fontSize: '0.74rem', textAlign: 'left', borderRight: '1px solid var(--border)', minWidth: '185px' }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.35rem' }}>
                                            <span style={{ textTransform: 'uppercase', fontWeight: 800, color: 'var(--primary)' }}>{w.weekLabel}</span>
                                            <span style={{ fontSize: '0.7rem', fontWeight: 700, padding: '0.08rem 0.4rem', borderRadius: '999px', background: 'rgba(37, 99, 235, 0.12)', color: 'var(--primary)' }}>
                                                {w.tripCount}p
                                            </span>
                                        </div>
                                        <div style={{ fontSize: '0.7rem', fontWeight: 500, color: 'var(--text-muted)', marginTop: '0.1rem', display: 'flex', justifyContent: 'space-between' }}>
                                            <span>{w.startLabel} – {w.endLabel}</span>
                                            <span style={{ color: '#059669', fontWeight: 700 }}>{fmtMoneyShort(w.totalCost)}</span>
                                        </div>
                                    </th>
                                ))}
                                <th style={{ padding: '0.5rem 0.6rem', fontSize: '0.74rem', textTransform: 'uppercase', textAlign: 'right', width: '130px', background: 'rgba(37, 99, 235, 0.06)' }}>
                                    Total ({plan.horizonDays}d)
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {matrix.rows.map((row, rowIdx) => (
                                <React.Fragment key={row.stationId}>
                                    {rowIdx === firstClientIndex && firstClientIndex > 0 && (
                                        <tr>
                                            <td
                                                colSpan={matrix.weeks.length + 2}
                                                style={{
                                                    padding: '0.28rem 0.65rem',
                                                    fontSize: '0.7rem',
                                                    fontWeight: 700,
                                                    textTransform: 'uppercase',
                                                    letterSpacing: '0.03em',
                                                    color: '#7c3aed',
                                                    background: 'rgba(124, 58, 237, 0.08)',
                                                    borderTop: '2px solid rgba(124, 58, 237, 0.3)',
                                                    borderBottom: '1px solid rgba(124, 58, 237, 0.25)'
                                                }}
                                            >
                                                Despachos Directos a Clientes · No afectan inventario ni promedio de estaciones
                                            </td>
                                        </tr>
                                    )}
                                    <tr style={{ borderBottom: '1px solid var(--border)', background: row.isDirectClient ? 'rgba(124, 58, 237, 0.03)' : undefined }}>
                                        <td style={{ ...stickyColStyle, padding: '0.5rem 0.65rem', verticalAlign: 'top' }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontWeight: 800, fontSize: '0.82rem' }}>
                                                {row.isDirectClient
                                                    ? <Building2 size={13} color="#7c3aed" style={{ flexShrink: 0 }} />
                                                    : <BrandDot brand={row.brand} />}
                                                <span style={{ color: row.isDirectClient ? '#7c3aed' : undefined }}>{row.stationName}</span>
                                            </div>
                                            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                                                {row.isDirectClient ? (
                                                    <span>Directo · Próx.: <strong>{row.nextOrderLabel}</strong></span>
                                                ) : (
                                                    <>Próx.: <strong>{row.nextOrderLabel}</strong></>
                                                )}
                                            </div>
                                            {!row.isDirectClient && row.existingCount > 0 && (
                                                <div style={{ fontSize: '0.68rem', color: '#059669', fontWeight: 600, marginTop: '0.1rem' }}>
                                                    ✓ {row.existingCount} ya programada(s)
                                                </div>
                                            )}
                                        </td>

                                        {row.cellsByWeek.map((cell) => (
                                            <td key={cell.weekIndex} style={{ padding: '0.45rem 0.5rem', verticalAlign: 'top', borderRight: '1px solid var(--border)' }}>
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.32rem' }}>
                                                    {cell.existing.map((ex, i) => (
                                                        <div
                                                            key={`ex-${i}`}
                                                            style={{
                                                                padding: '0.28rem 0.42rem',
                                                                borderRadius: '6px',
                                                                background: 'rgba(16, 185, 129, 0.12)',
                                                                border: '1px solid rgba(16, 185, 129, 0.35)',
                                                                fontSize: '0.72rem'
                                                            }}
                                                            title={`Ya programado en RRS (${ex.fecha}) · D:${fmtNum(ex.D)} R:${fmtNum(ex.R)} S:${fmtNum(ex.S)}`}
                                                        >
                                                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontWeight: 700, color: '#059669' }}>
                                                                <span>✓ {ex.fecha.slice(5).split('-').reverse().join('/')} · Prog.</span>
                                                                <span>{fmtK(ex.totalGallons)}g</span>
                                                            </div>
                                                            <FuelMixBar alloc={ex} total={ex.totalGallons} />
                                                        </div>
                                                    ))}

                                                    {cell.trips.map((trip) => {
                                                        const isUrgent = !trip.isDirectClient && !trip.isEdited && !trip.isManual && trip.urgency === 'HOY';
                                                        const tone = getTripTone(trip);
                                                        return (
                                                            <button
                                                                key={trip.id}
                                                                type="button"
                                                                onClick={() => onInspectTrip && onInspectTrip(trip)}
                                                                style={{
                                                                    width: '100%',
                                                                    textAlign: 'left',
                                                                    padding: '0.32rem 0.45rem',
                                                                    borderRadius: '6px',
                                                                    background: tone.bg,
                                                                    border: `1px solid ${tone.border}`,
                                                                    cursor: 'pointer',
                                                                    color: 'var(--text-color)'
                                                                }}
                                                                title={`Clic para inspeccionar o editar · ${trip.compartmentSummary || fmtNum(trip.totalGallons) + ' gln'}`}
                                                            >
                                                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.25rem', fontSize: '0.73rem', fontWeight: 800 }}>
                                                                    <span style={{ color: tone.accent, display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}>
                                                                        {trip.isDirectClient && <Building2 size={10} />}
                                                                        {(trip.isEdited || trip.isManual) && !trip.isDirectClient && <Pencil size={9} />}
                                                                        <span>{trip.deliveryDayShort} {trip.deliveryLabelDM}</span>
                                                                    </span>
                                                                    <span>{fmtK(trip.totalGallons)}g</span>
                                                                </div>
                                                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.67rem', color: 'var(--text-muted)', marginTop: '0.1rem' }}>
                                                                    <span>{trip.tanker.code}</span>
                                                                    <span style={{ color: '#059669', fontWeight: 700 }}>{fmtMoneyShort(trip.estimatedCost)}</span>
                                                                </div>
                                                                <div style={{ fontSize: '0.65rem', color: isUrgent ? '#dc2626' : 'var(--text-muted)', fontWeight: isUrgent ? 700 : 500, marginTop: '0.08rem' }}>
                                                                    Pedir: {trip.orderDayShort} {trip.orderLabelDM}{isUrgent ? ' (HOY)' : ''}
                                                                </div>
                                                                <FuelMixBar alloc={trip.alloc} total={trip.totalGallons} />
                                                            </button>
                                                        );
                                                    })}

                                                    {cell.trips.length === 0 && cell.existing.length === 0 && (
                                                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', opacity: 0.65, padding: '0.35rem 0', textAlign: 'center' }}>
                                                            {row.isDirectClient ? '—' : '— Cubierta —'}
                                                        </div>
                                                    )}

                                                    {(cell.trips.length > 1 || (cell.trips.length > 0 && cell.totalCost > 0)) && (
                                                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.67rem', color: 'var(--text-muted)', borderTop: '1px dashed var(--border)', paddingTop: '0.2rem', marginTop: '0.1rem' }}>
                                                            <span>{cell.tripCount} pipa{cell.tripCount === 1 ? '' : 's'}</span>
                                                            <strong style={{ color: '#059669' }}>{fmtMoney(cell.totalCost)}</strong>
                                                        </div>
                                                    )}
                                                </div>
                                            </td>
                                        ))}

                                        <td style={{ padding: '0.5rem 0.6rem', verticalAlign: 'top', textAlign: 'right', background: row.isDirectClient ? 'rgba(124, 58, 237, 0.06)' : 'rgba(37, 99, 235, 0.04)' }}>
                                            <div style={{ fontSize: '0.84rem', fontWeight: 800, color: row.isDirectClient ? '#7c3aed' : 'var(--primary)' }}>
                                                {row.tripCount} pipa{row.tripCount === 1 ? '' : 's'}
                                            </div>
                                            <div style={{ fontSize: '0.75rem', fontWeight: 700, marginTop: '0.12rem' }}>
                                                {fmtNum(row.totalGallons)} gln
                                            </div>
                                            <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#059669', marginTop: '0.12rem' }}>
                                                {fmtMoney(row.totalCost)}
                                            </div>
                                        </td>
                                    </tr>
                                </React.Fragment>
                            ))}
                        </tbody>
                        <tfoot>
                            <tr style={{ background: 'var(--bg-secondary)', borderTop: '2px solid var(--border)', fontWeight: 700 }}>
                                <td style={{ ...stickyColStyle, background: 'var(--bg-secondary)', padding: '0.5rem 0.65rem', fontSize: '0.74rem', textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                                    Total Red ({matrix.rows.length} est.)
                                </td>
                                {matrix.weeks.map((w) => (
                                    <td key={w.weekIndex} style={{ padding: '0.45rem 0.55rem', borderRight: '1px solid var(--border)', fontSize: '0.76rem' }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                            <span style={{ color: 'var(--primary)', fontWeight: 800 }}>{w.tripCount} pipas</span>
                                            <span>{fmtNum(w.totalGallons)} gln</span>
                                        </div>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.1rem', fontSize: '0.74rem' }}>
                                            <span style={{ color: '#059669', fontSize: '0.69rem' }}>{w.existingCount > 0 ? `+${w.existingCount} prog.` : ''}</span>
                                            <strong style={{ color: '#059669' }}>{fmtMoney(w.totalCost)}</strong>
                                        </div>
                                    </td>
                                ))}
                                <td style={{ padding: '0.5rem 0.6rem', textAlign: 'right', fontSize: '0.78rem', background: 'rgba(37, 99, 235, 0.08)' }}>
                                    <div style={{ color: 'var(--primary)', fontWeight: 800 }}>{plan.totals.totalTrips} pipas</div>
                                    <div>{fmtNum(plan.totals.totalGallons)} gln</div>
                                    <div style={{ color: '#059669', fontWeight: 800 }}>{fmtMoney(plan.totals.totalCost)}</div>
                                </td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            )}

            {/* MODO B: MATRIZ ESTACIÓN × DÍAS (Tablero Gantt diario agrupado por semanas) */}
            {layoutMode === 'dias' && (
                <div className="card glass table-responsive" style={{ padding: 0 }}>
                    <table style={{ width: '100%', minWidth: `${Math.max(840, 195 + visibleDays.length * 98 + 110)}px`, borderCollapse: 'collapse' }}>
                        <thead>
                            {/* Fila superior: agrupación por semana */}
                            <tr style={{ background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border)' }}>
                                <th rowSpan={2} style={{ ...stickyColStyle, background: 'var(--bg-secondary)', padding: '0.45rem 0.6rem', fontSize: '0.74rem', textTransform: 'uppercase', textAlign: 'left', width: '190px' }}>
                                    Estación
                                </th>
                                {visibleWeekGroups.map((w) => (
                                    <th
                                        key={w.weekIndex}
                                        colSpan={w.days.length}
                                        style={{
                                            padding: '0.3rem 0.45rem',
                                            fontSize: '0.71rem',
                                            textTransform: 'uppercase',
                                            textAlign: 'center',
                                            color: 'var(--primary)',
                                            borderRight: '2px solid var(--border)',
                                            background: 'rgba(37, 99, 235, 0.06)'
                                        }}
                                    >
                                        {w.weekLabel} ({w.startLabel} – {w.endLabel}) · {w.tripCount} pipas · {fmtMoneyShort(w.totalCost)}
                                    </th>
                                ))}
                                <th rowSpan={2} style={{ padding: '0.45rem 0.5rem', fontSize: '0.72rem', textTransform: 'uppercase', textAlign: 'right', width: '108px', background: 'rgba(37, 99, 235, 0.06)' }}>
                                    Total
                                </th>
                            </tr>
                            {/* Fila de días */}
                            <tr style={{ background: 'var(--bg-secondary)', borderBottom: '2px solid var(--border)' }}>
                                {visibleDays.map((d, idx) => {
                                    const isToday = d.ymd === plan.startDate;
                                    const isSun = d.dow === 0;
                                    const nextDiffWeek = visibleDays[idx + 1] && visibleDays[idx + 1].weekIndex !== d.weekIndex;
                                    return (
                                        <th
                                            key={d.ymd}
                                            style={{
                                                padding: '0.35rem 0.25rem',
                                                fontSize: '0.7rem',
                                                textAlign: 'center',
                                                width: '96px',
                                                color: isToday ? '#10b981' : isSun ? '#f59e0b' : 'var(--text-muted)',
                                                borderRight: nextDiffWeek ? '2px solid var(--border)' : '1px solid var(--border)',
                                                background: isToday ? 'rgba(16, 185, 129, 0.08)' : undefined
                                            }}
                                        >
                                            <div style={{ fontWeight: 800 }}>{d.dayShort}</div>
                                            <div style={{ fontSize: '0.68rem', fontWeight: 600 }}>{d.labelDM}</div>
                                        </th>
                                    );
                                })}
                            </tr>
                        </thead>
                        <tbody>
                            {matrix.rows.map((row, rowIdx) => (
                                <React.Fragment key={row.stationId}>
                                    {rowIdx === firstClientIndex && firstClientIndex > 0 && (
                                        <tr>
                                            <td
                                                colSpan={visibleDays.length + 2}
                                                style={{
                                                    padding: '0.26rem 0.6rem',
                                                    fontSize: '0.69rem',
                                                    fontWeight: 700,
                                                    textTransform: 'uppercase',
                                                    letterSpacing: '0.03em',
                                                    color: '#7c3aed',
                                                    background: 'rgba(124, 58, 237, 0.08)',
                                                    borderTop: '2px solid rgba(124, 58, 237, 0.3)',
                                                    borderBottom: '1px solid rgba(124, 58, 237, 0.25)'
                                                }}
                                            >
                                                Despachos Directos a Clientes · No afectan inventario ni promedio de estaciones
                                            </td>
                                        </tr>
                                    )}
                                    <tr style={{ borderBottom: '1px solid var(--border)', background: row.isDirectClient ? 'rgba(124, 58, 237, 0.03)' : undefined }}>
                                        <td style={{ ...stickyColStyle, padding: '0.45rem 0.6rem', verticalAlign: 'middle' }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontWeight: 700, fontSize: '0.79rem', whiteSpace: 'nowrap' }}>
                                                {row.isDirectClient
                                                    ? <Building2 size={12} color="#7c3aed" style={{ flexShrink: 0 }} />
                                                    : <BrandDot brand={row.brand} />}
                                                <span style={{ color: row.isDirectClient ? '#7c3aed' : undefined }}>{row.stationName}</span>
                                            </div>
                                            <div style={{ fontSize: '0.67rem', color: 'var(--text-muted)' }}>
                                                {row.tripCount}p · {fmtMoneyShort(row.totalCost)}
                                            </div>
                                        </td>

                                        {visibleDays.map((d, idx) => {
                                            const cell = row.cellsByDay[d.ymd];
                                            const isToday = d.ymd === plan.startDate;
                                            const nextDiffWeek = visibleDays[idx + 1] && visibleDays[idx + 1].weekIndex !== d.weekIndex;
                                            const minDays = cell?.timeline?.minDays;
                                            const isSkipped = Boolean(cell?.timeline?.isSkipped);
                                            const skipOverrideId = cell?.timeline?.skipOverrideId;
                                            const hasOrderReminder = (cell?.orderReminders || []).length > 0 && (cell?.trips || []).length === 0;
                                            const isEmptyCell = !(cell?.trips?.length) && !(cell?.existing?.length) && !hasOrderReminder && !isSkipped;

                                            return (
                                                <td
                                                    key={d.ymd}
                                                    style={{
                                                        padding: '0.3rem 0.25rem',
                                                        verticalAlign: 'middle',
                                                        textAlign: 'center',
                                                        borderRight: nextDiffWeek ? '2px solid var(--border)' : '1px solid var(--border)',
                                                        background: isToday ? 'rgba(16, 185, 129, 0.04)' : undefined
                                                    }}
                                                >
                                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.22rem', alignItems: 'stretch' }}>
                                                        {(cell?.existing || []).map((ex, i) => (
                                                            <div
                                                                key={`ex-${i}`}
                                                                style={{
                                                                    padding: '0.18rem 0.25rem',
                                                                    borderRadius: '5px',
                                                                    background: 'rgba(16, 185, 129, 0.16)',
                                                                    border: '1px solid rgba(16, 185, 129, 0.45)',
                                                                    color: '#059669',
                                                                    fontSize: '0.68rem',
                                                                    fontWeight: 800
                                                                }}
                                                                title={`Ya programado: ${fmtNum(ex.totalGallons)} gln (D:${fmtNum(ex.D)} R:${fmtNum(ex.R)} S:${fmtNum(ex.S)})`}
                                                            >
                                                                ✓ {fmtK(ex.totalGallons)}g
                                                                <FuelMixBar alloc={ex} total={ex.totalGallons} />
                                                            </div>
                                                        ))}

                                                        {(cell?.trips || []).map((trip) => {
                                                            const tone = getTripTone(trip);
                                                            return (
                                                                <button
                                                                    key={trip.id}
                                                                    type="button"
                                                                    onClick={() => onInspectTrip && onInspectTrip(trip)}
                                                                    style={{
                                                                        padding: '0.2rem 0.25rem',
                                                                        borderRadius: '5px',
                                                                        background: tone.bg,
                                                                        border: `1px solid ${tone.border}`,
                                                                        color: tone.accent,
                                                                        fontSize: '0.69rem',
                                                                        fontWeight: 800,
                                                                        cursor: 'pointer'
                                                                    }}
                                                                    title={`${trip.isDirectClient ? 'Directo Cliente' : trip.isEdited ? 'Editado' : trip.isManual ? 'Manual' : 'Descarga IA'}: ${trip.tanker.code} · ${fmtNum(trip.totalGallons)} gln · ${fmtMoney(trip.estimatedCost)} · Clic para editar`}
                                                                >
                                                                    <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.18rem' }}>
                                                                        {trip.isDirectClient
                                                                            ? <Building2 size={10} />
                                                                            : (trip.isEdited || trip.isManual)
                                                                                ? <Pencil size={9} />
                                                                                : <span>⛽</span>}
                                                                        <span>{fmtK(trip.totalGallons)}g</span>
                                                                    </div>
                                                                    <div style={{ fontSize: '0.62rem', fontWeight: 600, opacity: 0.9 }}>{fmtMoneyShort(trip.estimatedCost)}</div>
                                                                    <FuelMixBar alloc={trip.alloc} total={trip.totalGallons} />
                                                                </button>
                                                            );
                                                        })}

                                                        {isSkipped && !(cell?.trips?.length) && (
                                                            <button
                                                                type="button"
                                                                onClick={() => onRestoreSkippedDay && skipOverrideId && onRestoreSkippedDay(skipOverrideId)}
                                                                style={{
                                                                    padding: '0.14rem 0.22rem',
                                                                    borderRadius: '4px',
                                                                    border: '1px dashed rgba(100, 116, 139, 0.55)',
                                                                    background: 'rgba(100, 116, 139, 0.08)',
                                                                    color: 'var(--text-muted)',
                                                                    fontSize: '0.62rem',
                                                                    fontWeight: 700,
                                                                    cursor: 'pointer',
                                                                    display: 'inline-flex',
                                                                    alignItems: 'center',
                                                                    justifyContent: 'center',
                                                                    gap: '0.18rem'
                                                                }}
                                                                title="Viaje IA omitido. Clic para restaurar sugerencia automática."
                                                            >
                                                                <span>Omitida</span>
                                                                <RotateCcw size={9} />
                                                            </button>
                                                        )}

                                                        {hasOrderReminder && (
                                                            <button
                                                                type="button"
                                                                onClick={() => onInspectTrip && onInspectTrip(cell.orderReminders[0])}
                                                                style={{
                                                                    padding: '0.12rem 0.22rem',
                                                                    borderRadius: '4px',
                                                                    border: cell.orderReminders[0].isDirectClient
                                                                        ? '1px dashed rgba(124, 58, 237, 0.55)'
                                                                        : '1px dashed rgba(245, 158, 11, 0.65)',
                                                                    background: cell.orderReminders[0].isDirectClient
                                                                        ? 'rgba(124, 58, 237, 0.09)'
                                                                        : 'rgba(245, 158, 11, 0.10)',
                                                                    color: cell.orderReminders[0].isDirectClient ? '#7c3aed' : '#d97706',
                                                                    fontSize: '0.63rem',
                                                                    fontWeight: 700,
                                                                    cursor: 'pointer',
                                                                    display: 'inline-flex',
                                                                    alignItems: 'center',
                                                                    justifyContent: 'center',
                                                                    gap: '0.18rem'
                                                                }}
                                                                title={`Recordatorio: colocar orden este día para descarga el ${cell.orderReminders[0].deliveryDayShort} ${cell.orderReminders[0].deliveryLabelDM}`}
                                                            >
                                                                <PhoneCall size={9} />
                                                                <span>Pedir</span>
                                                            </button>
                                                        )}

                                                        {isEmptyCell && (
                                                            <button
                                                                type="button"
                                                                onClick={() => onQuickAddOnCell && onQuickAddOnCell({
                                                                    isDirectClient: row.isDirectClient,
                                                                    stationId: row.stationId,
                                                                    clientName: row.clientName,
                                                                    brand: row.brand,
                                                                    deliveryDate: d.ymd
                                                                })}
                                                                style={{
                                                                    border: 'none',
                                                                    background: 'transparent',
                                                                    padding: '0.18rem 0.15rem',
                                                                    borderRadius: '4px',
                                                                    cursor: onQuickAddOnCell ? 'pointer' : 'default',
                                                                    fontSize: '0.67rem',
                                                                    fontWeight: 600,
                                                                    color: minDays !== null && minDays < 0.8
                                                                        ? '#dc2626'
                                                                        : minDays !== null && minDays < 1.5
                                                                            ? '#d97706'
                                                                            : 'var(--text-muted)',
                                                                    opacity: row.isDirectClient ? 0.35 : (minDays !== null && minDays < 1.5 ? 0.95 : 0.55)
                                                                }}
                                                                title={row.isDirectClient
                                                                    ? `Clic para agregar otro despacho a ${row.clientName} el ${d.labelDM}`
                                                                    : `Cobertura mínima: ${minDays ?? '—'}d · Clic para agregar pedido en esta fecha`}
                                                            >
                                                                {row.isDirectClient ? <Plus size={11} /> : (minDays !== null ? `${minDays.toFixed(1)}d` : '—')}
                                                            </button>
                                                        )}
                                                    </div>
                                                </td>
                                            );
                                        })}

                                        <td style={{ padding: '0.4rem 0.5rem', textAlign: 'right', fontSize: '0.74rem', background: row.isDirectClient ? 'rgba(124, 58, 237, 0.06)' : 'rgba(37, 99, 235, 0.04)' }}>
                                            <div style={{ fontWeight: 800, color: row.isDirectClient ? '#7c3aed' : 'var(--primary)' }}>{row.tripCount}p</div>
                                            <div style={{ fontSize: '0.69rem', color: '#059669', fontWeight: 700 }}>{fmtMoneyShort(row.totalCost)}</div>
                                        </td>
                                    </tr>
                                </React.Fragment>
                            ))}
                        </tbody>
                        <tfoot>
                            <tr style={{ background: 'var(--bg-secondary)', borderTop: '2px solid var(--border)', fontWeight: 700 }}>
                                <td style={{ ...stickyColStyle, background: 'var(--bg-secondary)', padding: '0.45rem 0.6rem', fontSize: '0.72rem', textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                                    Total Diario
                                </td>
                                {visibleDays.map((d, idx) => {
                                    const dt = matrix.dailyTotals.find((x) => x.date === d.ymd);
                                    const nextDiffWeek = visibleDays[idx + 1] && visibleDays[idx + 1].weekIndex !== d.weekIndex;
                                    return (
                                        <td
                                            key={d.ymd}
                                            style={{
                                                padding: '0.35rem 0.2rem',
                                                textAlign: 'center',
                                                fontSize: '0.69rem',
                                                borderRight: nextDiffWeek ? '2px solid var(--border)' : '1px solid var(--border)'
                                            }}
                                        >
                                            {dt && (dt.tripCount > 0 || dt.existingCount > 0) ? (
                                                <>
                                                    <div style={{ fontWeight: 800, color: dt.tripCount > 0 ? 'var(--primary)' : '#059669' }}>
                                                        {dt.tripCount > 0 ? `${dt.tripCount}p` : ''}{dt.existingCount > 0 ? ` ✓${dt.existingCount}` : ''}
                                                    </div>
                                                    {dt.totalCost > 0 && (
                                                        <div style={{ fontSize: '0.64rem', color: '#059669', fontWeight: 700 }}>{fmtMoneyShort(dt.totalCost)}</div>
                                                    )}
                                                </>
                                            ) : (
                                                <span style={{ color: 'var(--text-muted)', opacity: 0.4 }}>0</span>
                                            )}
                                        </td>
                                    );
                                })}
                                <td style={{ padding: '0.4rem 0.5rem', textAlign: 'right', fontSize: '0.75rem', background: 'rgba(37, 99, 235, 0.08)' }}>
                                    <div style={{ color: 'var(--primary)', fontWeight: 800 }}>{plan.totals.totalTrips}p</div>
                                    <div style={{ color: '#059669', fontWeight: 800 }}>{fmtMoneyShort(plan.totals.totalCost)}</div>
                                </td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            )}

        </div>
    );
}

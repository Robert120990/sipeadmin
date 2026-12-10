import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { Sparkles, Plus, Loader2 } from 'lucide-react';
import api from '../services/api';
import { useToast } from './Toast';
import {
    filterAndRankLocalConcepts,
    findHighlightRanges,
    normalizeConceptText
} from '../utils/conceptoRanking';
import {
    getSnapshotConceptosCatalog,
    loadConceptosCatalog,
    subscribeConceptosCatalog,
    upsertConceptoInCache
} from '../utils/conceptosCatalogCache';

const SOURCE_BADGE_STYLES = {
    regla_ia: {
        label: 'Regla IA',
        bg: 'rgba(139, 92, 246, 0.16)',
        color: '#c4b5fd',
        border: 'rgba(139, 92, 246, 0.35)'
    },
    catalogo: {
        label: 'Catálogo',
        bg: 'rgba(59, 130, 246, 0.15)',
        color: '#93c5fd',
        border: 'rgba(59, 130, 246, 0.35)'
    },
    historico_cuenta: {
        label: 'Histórico cuenta',
        bg: 'rgba(16, 185, 129, 0.15)',
        color: '#6ee7b7',
        border: 'rgba(16, 185, 129, 0.35)'
    },
    historico_global: {
        label: 'Histórico',
        bg: 'rgba(245, 158, 11, 0.14)',
        color: '#fcd34d',
        border: 'rgba(245, 158, 11, 0.32)'
    }
};

function parsePositiveInt(val) {
    if (val === null || val === undefined || val === '') return undefined;
    const str = String(val).trim();
    if (!/^\d+$/.test(str)) return undefined;
    const n = parseInt(str, 10);
    return Number.isInteger(n) && n > 0 ? n : undefined;
}

function normalizeSignoParam(signo) {
    if (!signo) return undefined;
    const upper = String(signo).trim().toUpperCase();
    if (upper === 'CARGO' || upper === 'ABONO') return upper;
    return undefined;
}

function buildSourceBadge(item) {
    const style = SOURCE_BADGE_STYLES[item.fuente] || SOURCE_BADGE_STYLES.catalogo;
    let label = style.label;
    if (item.fuente === 'catalogo' && item.codigo) {
        label = `Catálogo ${item.codigo}`;
    } else if (!item.fuente && item.codigo) {
        label = `Catálogo ${item.codigo}`;
    }
    const hasScore = Number.isFinite(Number(item.score)) && Number(item.score) > 0;
    return {
        ...style,
        text: hasScore ? `${label} · ${Math.round(Number(item.score))}%` : label
    };
}

function HighlightedText({ text, query }) {
    const raw = String(text ?? '');
    const ranges = useMemo(() => findHighlightRanges(raw, query), [raw, query]);
    if (!ranges.length) return <>{raw}</>;

    const parts = [];
    let cursor = 0;
    for (let i = 0; i < ranges.length; i++) {
        const { start, end } = ranges[i];
        if (start > cursor) {
            parts.push(<span key={`t-${i}-${cursor}`}>{raw.slice(cursor, start)}</span>);
        }
        parts.push(
            <mark
                key={`m-${i}-${start}`}
                style={{
                    backgroundColor: 'rgba(59, 130, 246, 0.28)',
                    color: 'inherit',
                    borderRadius: '2px',
                    padding: '0 1px',
                    fontWeight: 700
                }}
            >
                {raw.slice(start, end)}
            </mark>
        );
        cursor = end;
    }
    if (cursor < raw.length) {
        parts.push(<span key={`t-end-${cursor}`}>{raw.slice(cursor)}</span>);
    }
    return <>{parts}</>;
}

export default function ConceptoAutocomplete({
    value = '',
    onChange,
    onSelectMeta,
    context = {},
    placeholder = 'Descripción del concepto...',
    disabled = false,
    required = false,
    allowQuickCreate = true,
    uppercase = true,
    inputStyle = {},
    wrapperStyle = {},
    className = '',
    id,
    name,
    maxLength = 255,
    onFocus,
    onBlur,
    onKeyDown
}) {
    const { addToast } = useToast();
    const containerRef = useRef(null);
    const inputRef = useRef(null);
    const listboxIdRef = useRef(`concepto-listbox-${Math.random().toString(36).slice(2, 9)}`);
    const navigatedByKeyboardRef = useRef(false);
    const remoteAbortRef = useRef(null);

    const [isOpen, setIsOpen] = useState(false);
    const [activeIndex, setActiveIndex] = useState(-1);
    const [catalogItems, setCatalogItems] = useState(() => getSnapshotConceptosCatalog() || []);
    const [remoteSuggestions, setRemoteSuggestions] = useState([]);
    const [loadingRemote, setLoadingRemote] = useState(false);
    const [creatingQuick, setCreatingQuick] = useState(false);

    // Cargar catálogo base una sola vez (compartido en caché de módulo)
    useEffect(() => {
        let mounted = true;
        const snapshot = getSnapshotConceptosCatalog();
        if (snapshot) {
            setCatalogItems(snapshot);
        } else {
            loadConceptosCatalog().then((items) => {
                if (mounted && Array.isArray(items)) {
                    setCatalogItems(items);
                }
            });
        }

        const unsub = subscribeConceptosCatalog((nextItems) => {
            if (!mounted) return;
            if (Array.isArray(nextItems)) {
                setCatalogItems(nextItems);
            } else {
                loadConceptosCatalog({ force: true }).then((reloaded) => {
                    if (mounted && Array.isArray(reloaded)) setCatalogItems(reloaded);
                });
            }
        });

        return () => {
            mounted = false;
            unsub();
        };
    }, []);

    // Cerrar al hacer click fuera
    useEffect(() => {
        if (!isOpen) return undefined;
        const handleOutside = (e) => {
            if (containerRef.current && !containerRef.current.contains(e.target)) {
                setIsOpen(false);
                setActiveIndex(-1);
                navigatedByKeyboardRef.current = false;
            }
        };
        document.addEventListener('mousedown', handleOutside);
        return () => document.removeEventListener('mousedown', handleOutside);
    }, [isOpen]);

    const ctxCuentaId = parsePositiveInt(context?.cuenta_bancaria_id);
    const ctxEmpresaId = parsePositiveInt(context?.empresa_id);
    const ctxBancoCodigo = context?.banco_codigo ? String(context.banco_codigo).trim().toUpperCase() : undefined;
    const ctxSigno = normalizeSignoParam(context?.signo);
    const ctxMonto = (context?.monto !== undefined && context?.monto !== null && context?.monto !== '' && Number.isFinite(Number(context.monto)))
        ? Number(context.monto)
        : undefined;
    const ctxConceptoBanco = context?.concepto_banco ? String(context.concepto_banco).trim() : undefined;

    // Consulta predictiva contextual al backend con debounce de 140 ms
    useEffect(() => {
        if (!isOpen || disabled) return undefined;

        const timer = setTimeout(async () => {
            if (remoteAbortRef.current) {
                remoteAbortRef.current.abort();
            }
            const controller = new AbortController();
            remoteAbortRef.current = controller;

            const params = { limit: 10 };
            const qTrim = String(value || '').trim();
            if (qTrim) params.q = qTrim;
            if (ctxCuentaId) params.cuenta_bancaria_id = ctxCuentaId;
            if (ctxEmpresaId) params.empresa_id = ctxEmpresaId;
            if (ctxBancoCodigo) params.banco_codigo = ctxBancoCodigo;
            if (ctxSigno) params.signo = ctxSigno;
            if (ctxMonto !== undefined) params.monto = ctxMonto;
            if (ctxConceptoBanco) params.concepto_banco = ctxConceptoBanco;

            setLoadingRemote(true);
            try {
                const res = await api.get('/bancos/conceptos/sugerir', {
                    params,
                    signal: controller.signal
                });
                const list = res?.data?.sugerencias || res?.data?.items || [];
                if (!controller.signal.aborted) {
                    setRemoteSuggestions(Array.isArray(list) ? list : []);
                }
            } catch (err) {
                if (err?.name !== 'CanceledError' && err?.name !== 'AbortError') {
                    // Fallo silencioso: el autocompletado local sigue operativo sin interrumpir
                }
            } finally {
                if (!controller.signal.aborted) {
                    setLoadingRemote(false);
                }
            }
        }, 140);

        return () => {
            clearTimeout(timer);
        };
    }, [isOpen, disabled, value, ctxCuentaId, ctxEmpresaId, ctxBancoCodigo, ctxSigno, ctxMonto, ctxConceptoBanco]);

    useEffect(() => {
        return () => {
            if (remoteAbortRef.current) {
                remoteAbortRef.current.abort();
            }
        };
    }, []);

    // Filtrado y ranking local instantáneo (0 ms)
    const localMatches = useMemo(() => {
        const compatible = ctxSigno
            ? catalogItems.filter((c) => !c.tipo_movimiento || c.tipo_movimiento === 'AMBOS' || c.tipo_movimiento === ctxSigno)
            : catalogItems;
        const pool = compatible.length > 0 ? compatible : catalogItems;
        return filterAndRankLocalConcepts(pool, value || '', {
            limit: 12,
            minScore: 1,
            getText: (item) => item?.descripcion || ''
        });
    }, [catalogItems, value, ctxSigno]);

    // Índice rápido de catálogo local por id/descripción normalizada para enriquecer campos (ej. tipo_remesa_codigo)
    const catalogByKey = useMemo(() => {
        const map = new Map();
        for (const c of catalogItems) {
            if (c?.id) map.set(`id:${c.id}`, c);
            const norm = normalizeConceptText(c?.descripcion);
            if (norm) map.set(`desc:${norm}`, c);
        }
        return map;
    }, [catalogItems]);

    // Combinar sugerencias contextuales del backend + coincidencias locales instantáneas sin duplicados
    const mergedSuggestions = useMemo(() => {
        const seen = new Set();
        const combined = [];

        for (const rem of remoteSuggestions) {
            if (!rem || !rem.descripcion) continue;
            const norm = normalizeConceptText(rem.descripcion);
            if (!norm || seen.has(norm)) continue;
            seen.add(norm);

            const catMatch = (rem.id && catalogByKey.get(`id:${rem.id}`)) || catalogByKey.get(`desc:${norm}`);
            combined.push({
                ...catMatch,
                ...rem,
                tipo_remesa_codigo: rem.tipo_remesa_codigo || catMatch?.tipo_remesa_codigo || null
            });
        }

        for (const loc of localMatches) {
            if (!loc || !loc.descripcion) continue;
            const norm = normalizeConceptText(loc.descripcion);
            if (!norm || seen.has(norm)) continue;
            seen.add(norm);
            combined.push({
                ...loc,
                fuente: loc.fuente || 'catalogo'
            });
        }

        return combined.slice(0, 12);
    }, [remoteSuggestions, localMatches, catalogByKey]);

    const trimmedValue = String(value || '').trim();
    const showQuickCreate = useMemo(() => {
        if (!allowQuickCreate || disabled || trimmedValue.length < 2) return false;
        const normInput = normalizeConceptText(trimmedValue);
        if (!normInput) return false;
        const existsInSuggestions = mergedSuggestions.some(
            (s) => normalizeConceptText(s.descripcion) === normInput
        );
        const existsInCatalog = catalogByKey.has(`desc:${normInput}`);
        return !existsInSuggestions && !existsInCatalog;
    }, [allowQuickCreate, disabled, trimmedValue, mergedSuggestions, catalogByKey]);

    const totalOptions = mergedSuggestions.length + (showQuickCreate ? 1 : 0);

    const handleSelectItem = useCallback((item) => {
        if (!item) return;
        const nextText = uppercase ? String(item.descripcion || '').toUpperCase() : String(item.descripcion || '');
        onChange?.(nextText);
        onSelectMeta?.({
            id: item.id || null,
            codigo: item.codigo || null,
            descripcion: nextText,
            cod_cta: item.cod_cta || null,
            tipo_remesa_id: item.tipo_remesa_id || null,
            tipo_remesa_codigo: item.tipo_remesa_codigo || null,
            tipo_movimiento: item.tipo_movimiento || 'AMBOS',
            fuente: item.fuente || null,
            score: item.score ?? null
        });

        setIsOpen(false);
        setActiveIndex(-1);
        navigatedByKeyboardRef.current = false;

        // Registrar uso en background sin bloquear la UI
        api.post('/bancos/conceptos/registrar-uso', {
            id: item.id || undefined,
            descripcion: item.descripcion,
            cod_cta: item.cod_cta || undefined,
            tipo_remesa_id: item.tipo_remesa_id || undefined,
            banco_codigo: ctxBancoCodigo || item.banco_codigo || undefined,
            empresa_id: ctxEmpresaId || item.empresa_id || undefined,
            tipo_movimiento: item.tipo_movimiento || ctxSigno || 'AMBOS'
        }).catch(() => {});
    }, [onChange, onSelectMeta, uppercase, ctxBancoCodigo, ctxEmpresaId, ctxSigno]);

    const handleQuickCreate = useCallback(async () => {
        if (creatingQuick || !trimmedValue) return;
        const payloadDesc = uppercase ? trimmedValue.toUpperCase() : trimmedValue;
        setCreatingQuick(true);
        try {
            const res = await api.post('/bancos/conceptos', {
                descripcion: payloadDesc,
                tipo_movimiento: ctxSigno || 'AMBOS',
                ...(ctxEmpresaId ? { empresa_id: ctxEmpresaId } : {}),
                ...(ctxBancoCodigo ? { banco_codigo: ctxBancoCodigo } : {})
            });
            const created = res?.data?.concepto;
            if (created) {
                upsertConceptoInCache(created);
                const finalText = uppercase ? String(created.descripcion || payloadDesc).toUpperCase() : String(created.descripcion || payloadDesc);
                onChange?.(finalText);
                onSelectMeta?.({
                    id: created.id || null,
                    codigo: created.codigo || null,
                    descripcion: finalText,
                    cod_cta: created.cod_cta || null,
                    tipo_remesa_id: created.tipo_remesa_id || null,
                    tipo_remesa_codigo: created.tipo_remesa_codigo || null,
                    tipo_movimiento: created.tipo_movimiento || ctxSigno || 'AMBOS'
                });
            }
            addToast(`Concepto "${payloadDesc}" guardado en el catálogo`, 'success');
            setIsOpen(false);
            setActiveIndex(-1);
            navigatedByKeyboardRef.current = false;
        } catch (err) {
            addToast(err?.response?.data?.message || 'No se pudo guardar el concepto en el catálogo', 'error');
        } finally {
            setCreatingQuick(false);
        }
    }, [creatingQuick, trimmedValue, uppercase, ctxSigno, ctxEmpresaId, ctxBancoCodigo, onChange, onSelectMeta, addToast]);

    const handleInputChange = (e) => {
        const raw = e.target.value;
        const nextVal = uppercase ? raw.toUpperCase() : raw;
        onChange?.(nextVal);
        setIsOpen(true);
        setActiveIndex(-1);
        navigatedByKeyboardRef.current = false;
    };

    const handleInputFocus = (e) => {
        if (!disabled) {
            setIsOpen(true);
        }
        onFocus?.(e);
    };

    const handleInputBlur = (e) => {
        onBlur?.(e);
    };

    const handleInputKeyDown = (e) => {
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (!isOpen) {
                setIsOpen(true);
                setActiveIndex(totalOptions > 0 ? 0 : -1);
            } else if (totalOptions > 0) {
                setActiveIndex((prev) => (prev + 1) % totalOptions);
            }
            navigatedByKeyboardRef.current = true;
            return;
        }

        if (e.key === 'ArrowUp') {
            if (!isOpen) {
                setIsOpen(true);
                setActiveIndex(totalOptions > 0 ? totalOptions - 1 : -1);
                navigatedByKeyboardRef.current = true;
                e.preventDefault();
                return;
            }
            if (totalOptions > 0) {
                e.preventDefault();
                setActiveIndex((prev) => (prev <= 0 ? totalOptions - 1 : prev - 1));
                navigatedByKeyboardRef.current = true;
            }
            return;
        }

        if (e.key === 'Enter' && isOpen && activeIndex >= 0 && activeIndex < totalOptions) {
            e.preventDefault();
            if (activeIndex < mergedSuggestions.length) {
                handleSelectItem(mergedSuggestions[activeIndex]);
            } else if (showQuickCreate) {
                handleQuickCreate();
            }
            return;
        }

        if (e.key === 'Tab') {
            if (isOpen && navigatedByKeyboardRef.current && activeIndex >= 0 && activeIndex < mergedSuggestions.length) {
                handleSelectItem(mergedSuggestions[activeIndex]);
            } else {
                setIsOpen(false);
                setActiveIndex(-1);
                navigatedByKeyboardRef.current = false;
            }
            onKeyDown?.(e);
            return;
        }

        if (e.key === 'Escape' && isOpen) {
            e.preventDefault();
            e.stopPropagation();
            if (e.nativeEvent && typeof e.nativeEvent.stopImmediatePropagation === 'function') {
                e.nativeEvent.stopImmediatePropagation();
            }
            setIsOpen(false);
            setActiveIndex(-1);
            navigatedByKeyboardRef.current = false;
            return;
        }

        onKeyDown?.(e);
    };

    const shouldRenderDropdown = isOpen && !disabled && (mergedSuggestions.length > 0 || showQuickCreate || loadingRemote);

    return (
        <div
            ref={containerRef}
            style={{ position: 'relative', width: '100%', ...wrapperStyle }}
        >
            <input
                ref={inputRef}
                id={id}
                name={name}
                type="text"
                role="combobox"
                aria-expanded={shouldRenderDropdown}
                aria-controls={listboxIdRef.current}
                aria-autocomplete="list"
                autoComplete="off"
                className={className}
                placeholder={placeholder}
                value={value ?? ''}
                onChange={handleInputChange}
                onFocus={handleInputFocus}
                onBlur={handleInputBlur}
                onKeyDown={handleInputKeyDown}
                disabled={disabled}
                required={required}
                maxLength={maxLength}
                style={{
                    width: '100%',
                    height: '36px',
                    fontSize: '0.825rem',
                    paddingRight: loadingRemote ? '2rem' : undefined,
                    ...(uppercase ? { textTransform: 'uppercase' } : {}),
                    ...inputStyle
                }}
            />

            {loadingRemote && isOpen && !disabled && (
                <Loader2
                    size={13}
                    className="animate-spin"
                    style={{
                        position: 'absolute',
                        right: '0.6rem',
                        top: '50%',
                        transform: 'translateY(-50%)',
                        color: 'var(--text-muted)',
                        pointerEvents: 'none'
                    }}
                />
            )}

            {shouldRenderDropdown && (
                <div
                    id={listboxIdRef.current}
                    role="listbox"
                    style={{
                        position: 'absolute',
                        top: 'calc(100% + 4px)',
                        left: 0,
                        right: 0,
                        zIndex: 10020,
                        background: 'var(--card-bg)',
                        border: '1px solid var(--border)',
                        borderRadius: '8px',
                        boxShadow: '0 14px 32px -6px rgba(0, 0, 0, 0.45)',
                        maxHeight: '268px',
                        overflowY: 'auto',
                        padding: '0.3rem'
                    }}
                >
                    {mergedSuggestions.length === 0 && loadingRemote && (
                        <div style={{
                            padding: '0.5rem 0.65rem',
                            fontSize: '0.76rem',
                            color: 'var(--text-muted)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.4rem'
                        }}>
                            <Sparkles size={13} color="var(--primary)" />
                            <span>Buscando sugerencias inteligentes...</span>
                        </div>
                    )}

                    {mergedSuggestions.map((item, idx) => {
                        const isActive = idx === activeIndex;
                        const badge = buildSourceBadge(item);
                        return (
                            <div
                                key={`${item.id || 'h'}-${item.codigo || idx}-${item.descripcion}`}
                                role="option"
                                aria-selected={isActive}
                                onMouseDown={(e) => {
                                    e.preventDefault();
                                    handleSelectItem(item);
                                }}
                                onMouseEnter={() => {
                                    setActiveIndex(idx);
                                    navigatedByKeyboardRef.current = false;
                                }}
                                style={{
                                    padding: '0.42rem 0.6rem',
                                    borderRadius: '6px',
                                    cursor: 'pointer',
                                    background: isActive ? 'rgba(59, 130, 246, 0.16)' : 'transparent',
                                    border: isActive ? '1px solid rgba(59, 130, 246, 0.35)' : '1px solid transparent',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: '0.2rem',
                                    marginBottom: '2px'
                                }}
                            >
                                <div style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    gap: '0.45rem',
                                    flexWrap: 'wrap'
                                }}>
                                    <span style={{
                                        fontSize: '0.8rem',
                                        fontWeight: 600,
                                        color: 'var(--text)',
                                        lineHeight: 1.25,
                                        flex: '1 1 180px',
                                        wordBreak: 'break-word'
                                    }}>
                                        <HighlightedText text={item.descripcion} query={value} />
                                    </span>

                                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', flexShrink: 0, flexWrap: 'wrap' }}>
                                        {item.cod_cta && (
                                            <span style={{
                                                fontSize: '0.69rem',
                                                fontWeight: 600,
                                                padding: '0.1rem 0.4rem',
                                                borderRadius: '4px',
                                                background: 'rgba(148, 163, 184, 0.14)',
                                                color: 'var(--text-muted)',
                                                border: '1px solid var(--border)',
                                                fontFamily: 'monospace'
                                            }}>
                                                Cta: {item.cod_cta}
                                            </span>
                                        )}
                                        <span style={{
                                            fontSize: '0.69rem',
                                            fontWeight: 600,
                                            padding: '0.1rem 0.42rem',
                                            borderRadius: '9999px',
                                            background: badge.bg,
                                            color: badge.color,
                                            border: `1px solid ${badge.border}`
                                        }}>
                                            {badge.text}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        );
                    })}

                    {showQuickCreate && (
                        <div
                            role="option"
                            aria-selected={activeIndex === mergedSuggestions.length}
                            onMouseDown={(e) => {
                                e.preventDefault();
                                handleQuickCreate();
                            }}
                            onMouseEnter={() => {
                                setActiveIndex(mergedSuggestions.length);
                                navigatedByKeyboardRef.current = false;
                            }}
                            style={{
                                marginTop: mergedSuggestions.length > 0 ? '0.25rem' : 0,
                                padding: '0.45rem 0.6rem',
                                borderTop: mergedSuggestions.length > 0 ? '1px solid var(--border)' : 'none',
                                borderRadius: '6px',
                                cursor: creatingQuick ? 'wait' : 'pointer',
                                background: activeIndex === mergedSuggestions.length ? 'rgba(34, 197, 94, 0.15)' : 'rgba(34, 197, 94, 0.06)',
                                color: '#4ade80',
                                fontSize: '0.78rem',
                                fontWeight: 600,
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.4rem'
                            }}
                        >
                            {creatingQuick ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
                            <span>
                                Guardar &quot;{uppercase ? trimmedValue.toUpperCase() : trimmedValue}&quot; en Catálogo de Conceptos
                            </span>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}

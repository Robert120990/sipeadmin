import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Scale, Search, CheckSquare, Square, RefreshCw, UploadCloud,
    FileSpreadsheet, Eye, Edit2, CheckCircle2,
    AlertCircle, ArrowRightLeft, Sparkles, Filter, X, ShieldAlert,
    Calendar, Building2, Landmark, Check, Clock, Plus, Link2, Printer,
    Lock, Unlock, History, AlertTriangle, ShieldCheck,
    Paperclip, Sliders, Trash2, FileText, Layers, Unlink, Undo2, BookOpen, BookCheck, Database
} from 'lucide-react';
import { loadXlsx, loadJsPdf } from '../utils/lazyExport';
import api from '../services/api';
import { socket } from '../services/socket';
import { useToast } from '../components/Toast';
import { useConfirm } from '../components/ConfirmDialog';
import Modal from '../components/Modal';
import ReportPreviewModal from '../components/ReportPreviewModal';
import ReceiptViewerModal from '../components/ReceiptViewerModal';
import ConceptoAutocomplete from '../components/ConceptoAutocomplete';
import CatalogoConceptosModal from '../components/CatalogoConceptosModal';
import CierreContableModal from '../components/CierreContableModal';
import DocumentDetailModal from '../components/conciliacion/DocumentDetailModal';
import ValidarSaldoModal from '../components/conciliacion/ValidarSaldoModal';
import AssignMovementModal from '../components/conciliacion/AssignMovementModal';
import PeriodosAuditoriaModal from '../components/conciliacion/PeriodosAuditoriaModal';
import ReglasClasificacionModal from '../components/conciliacion/ReglasClasificacionModal';
import CruceAgrupadoModal from '../components/conciliacion/CruceAgrupadoModal';
import SyncRrsMovementsModal from '../components/conciliacion/SyncRrsMovementsModal';
import ConciliacionSecondaryTabs from '../components/conciliacion/ConciliacionSecondaryTabs';
import { formatCuentaLabel, sortCuentas } from '../utils/cuentaUtils';
import {
    BANCOS_NAV_TARGETS,
    resolveInitialBancosContext,
    subscribeBancosNavTarget,
    navigateToBancosTarget,
    saveBancosSelection,
    findMatchingCuenta
} from '../utils/bancosNavStorage';
import { getStoredUser } from '../utils/auth';
import { formatLocalYMD } from '../utils/date';
import {
    getTipoRemesaBadgeMeta,
    getTipoRemesaDirection,
    buildCanonicalTipoRemesaOptions
} from '../utils/tipoRemesaUtils';
import { sanitizeSpreadsheetRows } from '../utils/exportSanitizer';
import { useViewport } from '../hooks/useViewport';

const SV_TZ = 'America/El_Salvador';

const getTodayStr = () => {
    try {
        return new Intl.DateTimeFormat('en-CA', {
            timeZone: SV_TZ,
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
        }).format(new Date());
    } catch {
        const d = new Date();
        return formatLocalYMD(d);
    }
};

const shiftSvYmd = (ymd, deltaDays) => {
    const [y, m, d] = String(ymd || getTodayStr()).split('-').map(Number);
    const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + Number(deltaDays || 0)));
    return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
};

const makeIdempotencyKey = () => (
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `idem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
);

const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;

const parseMoneyInput = (raw) => {
    if (raw === null || raw === undefined || raw === '') return 0;
    const cleaned = String(raw).trim().replace(/[$,\s]/g, '');
    const num = Number(cleaned);
    return Number.isFinite(num) ? round2(num) : 0;
};

const formatMoney = (val) => Number(val || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const formatSignedMoney = (val) => {
    const n = Number(val || 0);
    return n < 0 ? `-$${formatMoney(Math.abs(n))}` : `$${formatMoney(n)}`;
};

const formatSvDateTime = (val) => {
    if (!val) return '';
    const d = new Date(val);
    if (isNaN(d.getTime())) return String(val);
    return d.toLocaleString('es-SV', {
        timeZone: 'America/El_Salvador',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false
    });
};

const formatYmdToDisplay = (ymd) => {
    if (!ymd || typeof ymd !== 'string') return '';
    const parts = ymd.split('-');
    if (parts.length !== 3) return ymd;
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
};

const isPendingPostCutoff = (item) => Boolean(item && (item.fecha_aplicado || item.fecha_aplicado_ymd));

const getAgingBadgeMeta = (item) => {
    if (item?.caduco || item?.aging_bucket === '>180' || item?.bucket === '>180') {
        return { bg: 'rgba(239, 68, 68, 0.16)', color: '#f87171', border: 'rgba(239, 68, 68, 0.4)', text: '>180d CADUCO' };
    }
    if (item?.por_caducar) {
        return { bg: 'rgba(249, 115, 22, 0.16)', color: '#fb923c', border: 'rgba(249, 115, 22, 0.4)', text: 'POR CADUCAR' };
    }
    const bucket = item?.aging_bucket || item?.bucket || '0-30';
    if (bucket === '91-180') {
        return { bg: 'rgba(245, 158, 11, 0.14)', color: '#fbbf24', border: 'rgba(245, 158, 11, 0.35)', text: '91-180d' };
    }
    if (bucket === '31-90') {
        return { bg: 'rgba(59, 130, 246, 0.14)', color: '#60a5fa', border: 'rgba(59, 130, 246, 0.35)', text: '31-90d' };
    }
    return { bg: 'rgba(16, 185, 129, 0.14)', color: '#34d399', border: 'rgba(16, 185, 129, 0.35)', text: '0-30d' };
};

const getRowDirection = (row) => (row?.origen_tipo === 'CK' || Number(row?.cargo || 0) > 0 ? 'CARGO' : 'ABONO');

const formatCruceTipoLabel = (tipo) => {
    if (tipo === 'N_A_1') return 'N:1';
    if (tipo === '1_A_N') return '1:N';
    if (tipo === 'N_A_M') return 'N:M';
    return tipo || 'CRUCE';
};

const isTransferRemesaCode = (cod) => ['TR', 'TRANSFERENCIA', '04'].includes(String(cod || '').trim().toUpperCase());

const detectCounterpartAccountFromText = (text, allCuentas = [], currentCuentaId = null) => {
    const upper = String(text || '').trim().toUpperCase();
    if (!upper || !Array.isArray(allCuentas) || allCuentas.length === 0) return null;

    const others = allCuentas.filter(c => c && String(c.id) !== String(currentCuentaId || ''));
    if (others.length === 0) return null;

    const digitsOnly = upper.replace(/\D+/g, '');
    const last6Counts = new Map();
    const last4Map = new Map();
    for (const c of others) {
        const d = String(c.numero || '').replace(/\D+/g, '');
        if (d.length >= 6) {
            const l6 = d.slice(-6);
            last6Counts.set(l6, (last6Counts.get(l6) || 0) + 1);
        }
        if (d.length >= 4) {
            const l4 = d.slice(-4);
            if (!last4Map.has(l4)) last4Map.set(l4, []);
            last4Map.get(l4).push(c);
        }
    }

    if (digitsOnly.length >= 6) {
        for (const c of others) {
            const d = String(c.numero || '').replace(/\D+/g, '');
            if (d.length >= 6 && digitsOnly.includes(d)) return c;
        }
        for (const c of others) {
            const d = String(c.numero || '').replace(/\D+/g, '');
            if (d.length >= 6) {
                const l6 = d.slice(-6);
                if (last6Counts.get(l6) === 1 && digitsOnly.includes(l6)) return c;
            }
        }
    }

    const pairMatch = upper.match(/(?:^|\b(?:DE|DESDE)\s+|#|\b)(\d{4})\s*(?:A|PARA|HACIA|->|\/)\s*#?(\d{4})\b/);
    if (pairMatch) {
        for (const tok of [pairMatch[1], pairMatch[2]]) {
            const hits = last4Map.get(tok) || [];
            if (hits.length === 1) return hits[0];
        }
    }

    for (const m of upper.matchAll(/#(\d{4})\b/g)) {
        const hits = last4Map.get(m[1]) || [];
        if (hits.length === 1) return hits[0];
    }

    return null;
};

const readFileAsDataUrl = (file, forcePdfMime = false) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (ev) => {
        let dataUrl = String(ev.target?.result || '');
        if (forcePdfMime) {
            if (dataUrl.startsWith('data:application/octet-stream;base64,')) {
                dataUrl = dataUrl.replace(/^data:application\/octet-stream;base64,/, 'data:application/pdf;base64,');
            } else if (dataUrl.startsWith('data:;base64,')) {
                dataUrl = dataUrl.replace(/^data:;base64,/, 'data:application/pdf;base64,');
            }
        }
        resolve(dataUrl);
    };
    reader.onerror = () => reject(new Error(`No se pudo leer el archivo "${file?.name || ''}"`));
    reader.readAsDataURL(file);
});

export default function ConciliacionBancaria() {
    const navigate = useNavigate();
    const { isMobile } = useViewport();
    const { addToast } = useToast();
    const { confirm } = useConfirm();

    const user = getStoredUser();
    const isAdmin = Number(user?.role_id) === 1 || /^(admin|administrator|administrador|super\s*admin)/i.test(String(user?.role || user?.role_name || ''));
    const [permFlags, setPermFlags] = useState({
        can_manage_conciliacion: isAdmin || Boolean(user?.permissions?.includes('manage_conciliacion_bancaria') || user?.permissions?.includes('/dashboard/bancos/conciliacion')),
        can_edit_monto: isAdmin || Boolean(user?.permissions?.includes('edit_monto_conciliacion')),
        can_close_periodo: isAdmin || Boolean(user?.permissions?.includes('close_conciliacion_periodo') || user?.permissions?.includes('manage_conciliacion_bancaria') || user?.permissions?.includes('/dashboard/bancos/conciliacion')),
        can_approve_reapertura: isAdmin || Boolean(user?.permissions?.includes('approve_reapertura_conciliacion')),
        can_manage_reglas: isAdmin || Boolean(user?.permissions?.includes('manage_conciliacion_reglas') || user?.permissions?.includes('manage_conciliacion_bancaria') || user?.permissions?.includes('/dashboard/bancos/conciliacion')),
        can_delete_movimiento: isAdmin || Boolean(user?.permissions?.includes('manage_movimientos') || user?.permissions?.includes('/dashboard/bancos/movimientos'))
    });

    // Catálogos y Filtros
    const [empresas, setEmpresas] = useState([]);
    const [cuentas, setCuentas] = useState([]);
    const [tiposRemesas, setTiposRemesas] = useState([]);
    const [selectedEmpresa, setSelectedEmpresa] = useState('');
    const [selectedCuentaId, setSelectedCuentaId] = useState('');

    // Fechas y Selector de Periodo
    const [periodoPreset, setPeriodoPreset] = useState('este_mes');
    const todayStr = getTodayStr();
    const [ty, tm] = todayStr.split('-');
    const firstDay = `${ty}-${tm}-01`;
    const [desde, setDesde] = useState(firstDay);
    const [hasta, setHasta] = useState(todayStr);

    const handlePeriodoPresetChange = (preset) => {
        setPeriodoPreset(preset);
        const svToday = getTodayStr();
        const [y, m] = svToday.split('-').map(Number);
        const pad = (n) => String(n).padStart(2, '0');

        if (preset === 'hoy') {
            setDesde(svToday);
            setHasta(svToday);
        } else if (preset === 'ayer') {
            const yStr = shiftSvYmd(svToday, -1);
            setDesde(yStr);
            setHasta(yStr);
        } else if (preset === 'este_mes') {
            setDesde(`${y}-${pad(m)}-01`);
            setHasta(svToday);
        } else if (preset === 'mes_anterior') {
            const prevLast = new Date(Date.UTC(y, m - 1, 0));
            const py = prevLast.getUTCFullYear();
            const pm = pad(prevLast.getUTCMonth() + 1);
            const pd = pad(prevLast.getUTCDate());
            setDesde(`${py}-${pm}-01`);
            setHasta(`${py}-${pm}-${pd}`);
        } else if (preset === 'ultimos_30_dias') {
            setDesde(shiftSvYmd(svToday, -30));
            setHasta(svToday);
        } else if (preset === 'ultimos_3_meses') {
            const d3 = new Date(Date.UTC(y, m - 4, Number(svToday.split('-')[2])));
            setDesde(`${d3.getUTCFullYear()}-${pad(d3.getUTCMonth() + 1)}-${pad(d3.getUTCDate())}`);
            setHasta(svToday);
        } else if (preset === 'anio_actual') {
            setDesde(`${y}-01-01`);
            setHasta(svToday);
        }
    };

    const handleAdjustHastaToToday = () => {
        const svToday = getTodayStr();
        setHasta(svToday);
        if (desde && desde > svToday) {
            setDesde(svToday);
            setPeriodoPreset('hoy');
        } else if (desde === `${svToday.slice(0, 7)}-01`) {
            setPeriodoPreset('este_mes');
        } else {
            setPeriodoPreset('custom');
        }
    };

    // Estado principal
    const [loading, setLoading] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [cuentaInfo, setCuentaInfo] = useState(null);
    const [movimientosConciliados, setMovimientosConciliados] = useState([]);
    const [pendientes, setPendientes] = useState([]);
    const [sugerenciasControlPagos, setSugerenciasControlPagos] = useState([]);
    const [periodosRecientes, setPeriodosRecientes] = useState([]);
    const [solicitudesPendientes, setSolicitudesPendientes] = useState([]);
    const [resumen, setResumen] = useState({
        saldo_banco: 0,
        saldo_chequera: 0,
        saldo_conciliado_libros: 0,
        abonos_en_transito: 0,
        cargos_en_transito: 0,
        cheques_en_transito: 0,
        cargos_cheques_en_transito: 0,
        saldo_inicial: 0,
        fecha_saldo_inicial: null,
        cheques_reservados_count: 0,
        cheques_reservados_monto: 0,
        diferencia: 0,
        diferencia_vs_chequera: 0,
        periodo_cerrado_hasta: null,
        ultima_validacion: null
    });

    // Saldo en Banco editable con protección contra sobreescritura por Socket.io
    const [saldoBancoManual, setSaldoBancoManual] = useState('');
    const [isSaldoManualDirty, setIsSaldoManualDirty] = useState(false);
    const isSaldoManualDirtyRef = useRef(false);
    const requestSeqRef = useRef(0);
    const actionLockRef = useRef(false);
    const abortCtrlRef = useRef(null);
    const cuentasRef = useRef([]);

    // Tabs: 'MOVIMIENTOS' | 'PENDIENTES' | 'CRUCES' | 'TRANSFERENCIAS' | 'CONTROL_PAGOS'
    const [activeTab, setActiveTab] = useState('MOVIMIENTOS');
    const [searchTerm, setSearchTerm] = useState('');
    const [onlyInternalTransfers, setOnlyInternalTransfers] = useState(false);

    // Identificación de Transferencias Internas
    const [transferenciasInternas, setTransferenciasInternas] = useState({
        vinculadas: [],
        sugerencias_espejo: [],
        total_vinculadas: 0,
        total_asimetricas: 0,
        total_sugerencias_espejo: 0
    });

    // R3.3: Antigüedad de cheques en circulación
    const [agingResumen, setAgingResumen] = useState(null);
    const [agingFilter, setAgingFilter] = useState('TODOS');

    // R4.2: Cruces Agrupados (N:1 / 1:N / N:M)
    const [crucesActivos, setCrucesActivos] = useState([]);
    const [loadingCruces, setLoadingCruces] = useState(false);
    const [showCruceModal, setShowCruceModal] = useState(false);
    const [cruceBancoMode, setCruceBancoMode] = useState('EXTRACTO'); // 'EXTRACTO' | 'PENDIENTE'
    const [cruceLibroKeys, setCruceLibroKeys] = useState(new Set());
    const [cruceBancoPendingKeys, setCruceBancoPendingKeys] = useState(new Set());
    const [cruceManualBanco, setCruceManualBanco] = useState({
        referencia_banco: '',
        concepto_banco: '',
        monto_banco: '',
        fecha_aplicado: todayStr,
        notas: ''
    });

    // R5.3 + R6.1: Lightbox de comprobantes
    const [viewerOpen, setViewerOpen] = useState(false);
    const [viewerItems, setViewerItems] = useState([]);
    const [viewerIdx, setViewerIdx] = useState(0);
    const [viewerTitle, setViewerTitle] = useState('Visualizador de Comprobantes');

    // Selección múltiple para aplicar en pendientes
    const [selectedPendingKeys, setSelectedPendingKeys] = useState(new Set());
    const [fechaAplicadoInput, setFechaAplicadoInput] = useState(todayStr);

    // Modales
    const [showImportModal, setShowImportModal] = useState(false);
    const [showDetailModal, setShowDetailModal] = useState(false);
    const [showEditModal, setShowEditModal] = useState(false);
    const [showValidationModal, setShowValidationModal] = useState(false);
    const [showAssignModal, setShowAssignModal] = useState(false);
    const [showPeriodosModal, setShowPeriodosModal] = useState(false);
    const [showReaperturaModal, setShowReaperturaModal] = useState(false);
    const [showReglasModal, setShowReglasModal] = useState(false);
    const [showCatalogoConceptos, setShowCatalogoConceptos] = useState(false);
    const [showCierreContable, setShowCierreContable] = useState(false);
    const [showSyncRrsModal, setShowSyncRrsModal] = useState(false);
    const [quickTransferModal, setQuickTransferModal] = useState(null);

    // R4.2: Reglas de Autoclasificación
    const [reglasList, setReglasList] = useState([]);
    const [loadingReglas, setLoadingReglas] = useState(false);
    const [reglasFilterCuenta, setReglasFilterCuenta] = useState('');
    const [reglasFilterBanco, setReglasFilterBanco] = useState('');
    const [editingReglaId, setEditingReglaId] = useState(null);
    const [reglaForm, setReglaForm] = useState({
        nombre: '',
        banco_codigo: '',
        cuenta_bancaria_id: '',
        patron: '',
        tipo_match: 'CONTAINS',
        tipo_movimiento: 'AMBOS',
        tipo_remesa_id: '',
        concepto_limpio: '',
        cod_cta: '',
        prioridad: 100,
        activo: 1
    });
    const [reglaErrorAlert, setReglaErrorAlert] = useState('');
    const [testReglaDescripcion, setTestReglaDescripcion] = useState('');
    const [testReglaTipo, setTestReglaTipo] = useState('CARGO');
    const [testReglaResult, setTestReglaResult] = useState(null);
    const [testingRegla, setTestingRegla] = useState(false);

    // Cierre de período en validación
    const [cerrarPeriodoCheck, setCerrarPeriodoCheck] = useState(false);
    const [confirmarConDiferencia, setConfirmarConDiferencia] = useState(false);
    const [notasValidacion, setNotasValidacion] = useState('');

    // Modal Períodos, Reaperturas y Auditoría
    const [periodosTab, setPeriodosTab] = useState('PERIODOS'); // 'PERIODOS' | 'SOLICITUDES' | 'AUDITORIA'
    const [periodosList, setPeriodosList] = useState([]);
    const [solicitudesList, setSolicitudesList] = useState([]);
    const [auditoriaList, setAuditoriaList] = useState([]);
    const [loadingPeriodos, setLoadingPeriodos] = useState(false);
    const [reaperturaTargetPeriodo, setReaperturaTargetPeriodo] = useState(null);
    const [reaperturaMotivo, setReaperturaMotivo] = useState('');
    const [resolucionComentarios, setResolucionComentarios] = useState({});

    // ReportPreviewModal state
    const [showPdfPreview, setShowPdfPreview] = useState(false);
    const [previewPdfBlob, setPreviewPdfBlob] = useState(null);
    const [previewTotalPages, setPreviewTotalPages] = useState(1);
    const [previewTitle, setPreviewTitle] = useState('Conciliación Bancaria');
    const [previewSubtitle, setPreviewSubtitle] = useState('');
    const [previewFileName, setPreviewFileName] = useState('Conciliacion.pdf');

    // Item seleccionado para detalle/edición
    const [selectedItem, setSelectedItem] = useState(null);
    const [editFormData, setEditFormData] = useState({
        documento: '',
        concepto: '',
        fecha: '',
        fecha_aplicado: '',
        originalFechaAplicado: '',
        monto: 0,
        tipo_remesa_id: '',
        tipo_remesa_codigo: '',
        tipo: 'ABONO',
        originalTipo: 'ABONO',
        num_partida: '',
        cod_cta: '',
        version: undefined
    });

    // Estado para Importador de Extractos (Texto/Excel/CSV + Gemini PDF/Imagen Multimodal)
    const [importBank, setImportBank] = useState('AUTO');
    const [importMode, setImportMode] = useState('TEXT'); // 'TEXT' | 'AI_MEDIA'
    const [importFiles, setImportFiles] = useState([]); // [{ nombre_original, mime_type, data_url, sizeBytes }]
    const [importRawText, setImportRawText] = useState('');
    const [importFileName, setImportFileName] = useState('');
    const [parsedExtract, setParsedExtract] = useState(null);
    const [isParsing, setIsParsing] = useState(false);
    const [selectedExtractIndices, setSelectedExtractIndices] = useState(new Set());
    const [showDiscardedRows, setShowDiscardedRows] = useState(false);
    const [showImportCruceBuilder, setShowImportCruceBuilder] = useState(false);
    const [importCruceExtractIndices, setImportCruceExtractIndices] = useState(new Set());
    const [importCruceLibroKeys, setImportCruceLibroKeys] = useState(new Set());
    const [appliedSugerenciaIdxs, setAppliedSugerenciaIdxs] = useState(new Set());

    // Estado para Asignación / Creación desde Extracto o Manual
    const [assignTargetRow, setAssignTargetRow] = useState(null);
    const [assignTargetIndex, setAssignTargetIndex] = useState(null);
    const [assignTab, setAssignTab] = useState('CREAR'); // 'CREAR' | 'VINCULAR'
    const [assignFormData, setAssignFormData] = useState({
        tipo: 'CARGO',
        tipo_remesa_id: null,
        tipo_remesa_codigo: 'NC',
        fecha: todayStr,
        fecha_aplicado: todayStr,
        documento: '',
        concepto: '',
        cod_cta: '',
        num_partida: '',
        monto: 0,
        aplicar_inmediatamente: true,
        es_transferencia_interna: false,
        empresa_contraparte_filter: '',
        cuenta_contraparte_id: '',
        movimiento_espejo_id: '',
        usar_espejo_existente: false,
        documento_contraparte: '',
        codigo_transferencia: '',
        concepto_contraparte: '',
        cod_cta_contraparte: '',
        num_partida_contraparte: '',
        aplicar_contraparte: false,
        fecha_aplicado_contraparte: todayStr
    });
    const [linkSearchTerm, setLinkSearchTerm] = useState('');

    // Cargar catálogos iniciales + contexto de navegación (R5.4)
    useEffect(() => {
        const fetchCatalogos = async () => {
            try {
                const res = await api.get('/bancos/conciliacion/catalogos');
                const loadedEmpresas = res.data.empresas || [];
                const loadedCuentas = res.data.cuentas || [];
                cuentasRef.current = loadedCuentas;
                setEmpresas(loadedEmpresas);
                setCuentas(loadedCuentas);
                setTiposRemesas(res.data.tipos_remesas || []);
                if (res.data.permissions) {
                    setPermFlags(prev => ({ ...prev, ...res.data.permissions }));
                }
                if (loadedCuentas.length > 0) {
                    const initialCtx = resolveInitialBancosContext(BANCOS_NAV_TARGETS.conciliacion);
                    const matched = findMatchingCuenta(loadedCuentas, initialCtx);
                    if (matched) {
                        setSelectedEmpresa(String(matched.empresa_codigo || ''));
                        setSelectedCuentaId(String(matched.id));
                    } else if (initialCtx?.empresaId) {
                        const empMatch = loadedEmpresas.find(e =>
                            String(e.codigo) === String(initialCtx.empresaId) ||
                            String(e.id) === String(initialCtx.empresaId)
                        );
                        const empCode = empMatch ? String(empMatch.codigo) : String(initialCtx.empresaId);
                        const firstOfEmp = loadedCuentas.find(c =>
                            String(c.empresa_codigo) === empCode ||
                            String(c.empresa_id) === String(initialCtx.empresaId)
                        );
                        if (firstOfEmp) {
                            setSelectedEmpresa(String(firstOfEmp.empresa_codigo || ''));
                            setSelectedCuentaId(String(firstOfEmp.id));
                        } else {
                            setSelectedCuentaId(String(loadedCuentas[0].id));
                            setSelectedEmpresa(String(loadedCuentas[0].empresa_codigo || ''));
                        }
                    } else {
                        setSelectedCuentaId(String(loadedCuentas[0].id));
                        setSelectedEmpresa(String(loadedCuentas[0].empresa_codigo || ''));
                    }
                }
            } catch (err) {
                console.error(err);
                addToast('Error al cargar catálogos de bancos', 'error');
            }
        };
        fetchCatalogos();

        const unsubscribe = subscribeBancosNavTarget(BANCOS_NAV_TARGETS.conciliacion, (detail) => {
            const list = cuentasRef.current;
            const match = findMatchingCuenta(list, detail);
            isSaldoManualDirtyRef.current = false;
            setAgingFilter('TODOS');
            if (match) {
                setSelectedEmpresa(String(match.empresa_codigo || ''));
                setSelectedCuentaId(String(match.id));
            } else if (detail?.empresaId) {
                const firstOfEmp = list.find(c =>
                    String(c.empresa_codigo) === String(detail.empresaId) ||
                    String(c.empresa_id) === String(detail.empresaId)
                );
                if (firstOfEmp) {
                    setSelectedEmpresa(String(firstOfEmp.empresa_codigo || ''));
                    setSelectedCuentaId(String(firstOfEmp.id));
                }
            }
        });

        return unsubscribe;
    }, [addToast]);

    const cuentasFiltradas = useMemo(() => {
        if (!selectedEmpresa) return cuentas;
        return cuentas.filter(c => String(c.empresa_codigo) === String(selectedEmpresa));
    }, [cuentas, selectedEmpresa]);

    const currentCuenta = useMemo(() => {
        return cuentas.find(c => String(c.id) === String(selectedCuentaId));
    }, [cuentas, selectedCuentaId]);

    const tiposRemesasCuenta = useMemo(() => {
        const empresaId = currentCuenta?.empresa_id;
        let pool = tiposRemesas;

        if (empresaId && tiposRemesas.some(tr => String(tr.empresa_id) === String(empresaId))) {
            pool = tiposRemesas.filter(tr => String(tr.empresa_id) === String(empresaId));
        }

        const seen = new Set();
        const deduplicated = [];
        for (const tr of pool) {
            const cod = String(tr.codigo || tr.id || '').trim();
            if (!cod || seen.has(cod.toUpperCase())) continue;
            seen.add(cod.toUpperCase());
            deduplicated.push({ ...tr, codigo: tr.codigo || tr.id });
        }
        return deduplicated;
    }, [tiposRemesas, currentCuenta]);

    const opcionesTipoRemesa = useMemo(() => {
        const isCargo = assignFormData.tipo === 'CARGO';
        const isDebit = (tr) => {
            const cod = String(tr.codigo || tr.id || '').toUpperCase().trim();
            const desc = String(tr.descripcion || '').toUpperCase();
            if (cod === 'NC' || cod === 'CH' || cod === '02') return true;
            if (desc.includes('CARGO') || desc.includes('CHEQUE') || desc.includes('DEBITO') || desc.includes('RETIRO') || desc.includes('SALIDA') || desc.includes('PAGO') || desc.includes('GASTO')) return true;
            if (cod === 'TR' || cod === '04' || desc.includes('TRANSFER') || desc.includes('TRASLADO')) return true;
            return false;
        };
        const isCredit = (tr) => {
            const cod = String(tr.codigo || tr.id || '').toUpperCase().trim();
            const desc = String(tr.descripcion || '').toUpperCase();
            if (cod === 'RM' || cod === 'NA' || cod === '01' || cod === '03') return true;
            if (desc.includes('ABONO') || desc.includes('REMESA') || desc.includes('CREDITO') || desc.includes('DEPOSITO') || desc.includes('ENTRADA') || desc.includes('INGRESO')) return true;
            if (cod === 'TR' || cod === '04' || desc.includes('TRANSFER') || desc.includes('TRASLADO')) return true;
            return false;
        };

        let result = tiposRemesasCuenta.filter(tr => isCargo ? isDebit(tr) : isCredit(tr));
        if (result.length === 0) result = tiposRemesasCuenta;
        if (result.length === 0) {
            return isCargo
                ? [{ codigo: 'NC', descripcion: 'NOTA DE CARGO', option_label: '[NC] NOTA DE CARGO' }, { codigo: 'CH', descripcion: 'CHEQUE COBRADO', option_label: '[CH] CHEQUE COBRADO' }]
                : [{ codigo: 'RM', descripcion: 'REMESA DIARIA', option_label: '[RM] REMESA DIARIA' }, { codigo: 'NA', descripcion: 'NOTA DE ABONO', option_label: '[NA] NOTA DE ABONO' }];
        }
        return buildCanonicalTipoRemesaOptions(result, null, assignFormData.tipo_remesa_codigo);
    }, [tiposRemesasCuenta, assignFormData.tipo, assignFormData.tipo_remesa_codigo]);

    useEffect(() => {
        if (showAssignModal && opcionesTipoRemesa.length > 0) {
            const exists = opcionesTipoRemesa.some(o => String(o.codigo || o.id) === String(assignFormData.tipo_remesa_codigo));
            if (!exists) {
                setAssignFormData(prev => ({
                    ...prev,
                    tipo_remesa_codigo: opcionesTipoRemesa[0].codigo || opcionesTipoRemesa[0].id,
                    tipo_remesa_id: opcionesTipoRemesa[0].id || null
                }));
            }
        }
    }, [showAssignModal, opcionesTipoRemesa, assignFormData.tipo_remesa_codigo]);

    useEffect(() => {
        if (cuentasFiltradas.length > 0) {
            const exists = cuentasFiltradas.some(c => String(c.id) === String(selectedCuentaId));
            if (!exists) {
                isSaldoManualDirtyRef.current = false;
                setIsSaldoManualDirty(false);
                setSelectedCuentaId(String(cuentasFiltradas[0].id));
            }
        } else if (cuentas.length > 0 && selectedEmpresa) {
            setSelectedCuentaId('');
            setCuentaInfo(null);
            setMovimientosConciliados([]);
            setPendientes([]);
            setAgingResumen(null);
            setCrucesActivos([]);
        }
    }, [cuentasFiltradas, selectedCuentaId, cuentas.length, selectedEmpresa]);

    // Cargar datos de conciliación con AbortController + requestSeq para evitar race conditions
    const fetchData = useCallback(async ({ preserveSelection = false } = {}) => {
        if (!selectedCuentaId) return;
        const reqSeq = ++requestSeqRef.current;
        if (abortCtrlRef.current) {
            abortCtrlRef.current.abort();
        }
        const controller = new AbortController();
        abortCtrlRef.current = controller;

        setLoading(true);
        try {
            const res = await api.get('/bancos/conciliacion/data', {
                params: {
                    cuenta_id: selectedCuentaId,
                    desde: desde || undefined,
                    hasta: hasta || undefined
                },
                signal: controller.signal
            });
            if (reqSeq !== requestSeqRef.current) return;

            setCuentaInfo(res.data.cuenta || null);
            setMovimientosConciliados(res.data.movimientos_conciliados || []);
            const nextPendientes = res.data.pendientes || [];
            setPendientes(nextPendientes);
            setSugerenciasControlPagos(res.data.sugerencias_control_pagos || []);
            setPeriodosRecientes(res.data.periodos_recientes || []);
            setSolicitudesPendientes(res.data.solicitudes_reapertura_pendientes || []);
            setAgingResumen(res.data.aging_resumen || res.data.aging_cheques || res.data.resumen?.aging_resumen || null);
            setCrucesActivos(res.data.cruces_activos || []);
            setTransferenciasInternas(res.data.transferencias_internas || {
                vinculadas: [],
                sugerencias_espejo: [],
                total_vinculadas: 0,
                total_asimetricas: 0,
                total_sugerencias_espejo: 0
            });

            const nextResumen = res.data.resumen || {};
            setResumen(nextResumen);
            if (!isSaldoManualDirtyRef.current) {
                setSaldoBancoManual(nextResumen?.saldo_banco !== undefined ? String(nextResumen.saldo_banco) : '0');
            }

            if (preserveSelection) {
                const validKeys = new Set(nextPendientes.filter(p => !isPendingPostCutoff(p)).map(p => p.key));
                setSelectedPendingKeys(prev => new Set([...prev].filter(k => validKeys.has(k))));
            } else {
                setSelectedPendingKeys(new Set());
            }
        } catch (err) {
            if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') return;
            console.error('Error al consultar conciliación:', err);
            const msg = err.response?.data?.message || 'Error al consultar conciliación bancaria';
            addToast(msg, 'error');
        } finally {
            if (reqSeq === requestSeqRef.current) {
                setLoading(false);
            }
        }
    }, [selectedCuentaId, desde, hasta, addToast]);

    useEffect(() => {
        isSaldoManualDirtyRef.current = false;
        setIsSaldoManualDirty(false);
        setAgingFilter('TODOS');
        setOnlyInternalTransfers(false);
        setQuickTransferModal(null);
    }, [selectedCuentaId]);

    useEffect(() => {
        fetchData({ preserveSelection: false });
    }, [selectedCuentaId, desde, hasta, fetchData]);

    // Escuchar eventos en tiempo real de Socket.io filtrados por cuenta y preservando trabajo en curso
    useEffect(() => {
        const handleUpdate = (payload) => {
            if (payload?.cuenta_bancaria_id && String(payload.cuenta_bancaria_id) !== String(selectedCuentaId)) {
                return;
            }
            fetchData({ preserveSelection: true });
        };
        socket.on('conciliacion_updated', handleUpdate);
        return () => {
            socket.off('conciliacion_updated', handleUpdate);
        };
    }, [fetchData, selectedCuentaId]);

    const handleEmpresaChange = (e) => {
        const empCode = e.target.value;
        isSaldoManualDirtyRef.current = false;
        setIsSaldoManualDirty(false);
        setAgingFilter('TODOS');
        setSelectedEmpresa(empCode);
        const filtered = cuentas.filter(c => !empCode || String(c.empresa_codigo) === String(empCode));
        const nextAcc = filtered.length > 0 ? filtered[0] : null;
        if (nextAcc) {
            setSelectedCuentaId(String(nextAcc.id));
        } else {
            setSelectedCuentaId('');
        }
        saveBancosSelection({
            empresaId: empCode,
            cuentaId: nextAcc?.id || '',
            numeroCuenta: nextAcc?.numero || ''
        });
    };

    const openReceiptLightbox = (rowOrSug, startIdx = 0, labelPrefix = 'Comprobantes') => {
        const list = Array.isArray(rowOrSug?.comprobantes) && rowOrSug.comprobantes.length > 0
            ? rowOrSug.comprobantes
            : (rowOrSug?.signed_url || rowOrSug?.comprobante_url
                ? [{
                    nombre_original: rowOrSug.documento || rowOrSug.referencia_doc || 'Comprobante',
                    archivo_url: rowOrSug.signed_url || rowOrSug.comprobante_url,
                    signed_url: rowOrSug.signed_url || rowOrSug.comprobante_url
                }]
                : []);
        if (list.length === 0) return;
        setViewerItems(list);
        setViewerIdx(startIdx);
        setViewerTitle(`${labelPrefix} · ${rowOrSug.documento || rowOrSug.referencia_doc || rowOrSug.descripcion_ref || ''}`);
        setViewerOpen(true);
    };

    const matchesMontoQuery = (montoVal, rawQuery) => {
        const qTrim = String(rawQuery || '').trim().toLowerCase();
        if (!qTrim) return false;
        const num = Number(montoVal || 0);
        if (!Number.isFinite(num)) return false;
        const qClean = qTrim.replace(/[$,\s]/g, '');
        return (
            (Boolean(qClean) && (String(num).includes(qClean) || num.toFixed(2).includes(qClean))) ||
            formatMoney(num).toLowerCase().includes(qTrim)
        );
    };

    const filteredMovimientos = useMemo(() => {
        let base = movimientosConciliados;
        if (onlyInternalTransfers) {
            base = base.filter(item => Boolean(item.es_transferencia_interna));
        }
        if (!searchTerm) return base;
        const q = searchTerm.toLowerCase();
        return base.filter(item =>
            String(item.documento || '').toLowerCase().includes(q) ||
            String(item.concepto || '').toLowerCase().includes(q) ||
            String(item.beneficiario || '').toLowerCase().includes(q) ||
            String(item.tipo || '').toLowerCase().includes(q) ||
            String(item.transfer_group_id || '').toLowerCase().includes(q) ||
            String(item.transfer_contraparte?.numero_cuenta || '').toLowerCase().includes(q) ||
            String(item.transfer_contraparte?.banco_nombre || '').toLowerCase().includes(q) ||
            String(item.transfer_contraparte?.empresa_nombre || '').toLowerCase().includes(q) ||
            String(item.fecha_display || '').includes(q) ||
            String(item.fecha_aplicado_display || '').includes(q) ||
            matchesMontoQuery(item.monto_display ?? item.monto, q)
        );
    }, [movimientosConciliados, onlyInternalTransfers, searchTerm]);

    const filteredPendientes = useMemo(() => {
        let base = pendientes;
        if (onlyInternalTransfers) {
            base = base.filter(item => Boolean(item.es_transferencia_interna));
        }
        if (agingFilter === 'POR_CADUCAR') {
            base = base.filter(item => item.origen_tipo === 'CK' && Boolean(item.por_caducar));
        } else if (agingFilter !== 'TODOS') {
            base = base.filter(item => item.origen_tipo === 'CK' && (item.aging_bucket || item.bucket) === agingFilter);
        }
        if (!searchTerm) return base;
        const q = searchTerm.toLowerCase();
        return base.filter(item =>
            String(item.documento || '').toLowerCase().includes(q) ||
            String(item.concepto || '').toLowerCase().includes(q) ||
            String(item.beneficiario || '').toLowerCase().includes(q) ||
            String(item.tipo || '').toLowerCase().includes(q) ||
            String(item.transfer_group_id || '').toLowerCase().includes(q) ||
            String(item.transfer_contraparte?.numero_cuenta || '').toLowerCase().includes(q) ||
            String(item.transfer_contraparte?.banco_nombre || '').toLowerCase().includes(q) ||
            String(item.transfer_contraparte?.empresa_nombre || '').toLowerCase().includes(q) ||
            String(item.fecha_display || '').includes(q) ||
            matchesMontoQuery(item.monto_display ?? item.monto, q)
        );
    }, [pendientes, onlyInternalTransfers, agingFilter, searchTerm]);

    const selectableFilteredPendientes = useMemo(() => (
        filteredPendientes.filter(p => !isPendingPostCutoff(p))
    ), [filteredPendientes]);

    const filteredTransferenciasVinculadas = useMemo(() => {
        const list = transferenciasInternas?.vinculadas || [];
        if (!searchTerm) return list;
        const q = searchTerm.toLowerCase();
        return list.filter(t =>
            String(t.transfer_group_id || '').toLowerCase().includes(q) ||
            String(t.documento || '').toLowerCase().includes(q) ||
            String(t.concepto || '').toLowerCase().includes(q) ||
            String(t.transfer_contraparte?.numero_cuenta || '').toLowerCase().includes(q) ||
            String(t.transfer_contraparte?.banco_nombre || '').toLowerCase().includes(q) ||
            String(t.transfer_contraparte?.empresa_nombre || '').toLowerCase().includes(q) ||
            String(t.monto || '').includes(q)
        );
    }, [transferenciasInternas, searchTerm]);

    const filteredSugerenciasEspejo = useMemo(() => {
        const list = transferenciasInternas?.sugerencias_espejo || [];
        if (!searchTerm) return list;
        const q = searchTerm.toLowerCase();
        return list.filter(s =>
            String(s.movimiento_local_documento || '').toLowerCase().includes(q) ||
            String(s.movimiento_local_concepto || '').toLowerCase().includes(q) ||
            String(s.numero_cuenta || '').toLowerCase().includes(q) ||
            String(s.banco_nombre || '').toLowerCase().includes(q) ||
            String(s.empresa_nombre || '').toLowerCase().includes(q) ||
            String(s.monto || '').includes(q)
        );
    }, [transferenciasInternas, searchTerm]);

    const filteredSugerenciasCP = useMemo(() => {
        if (!searchTerm) return sugerenciasControlPagos;
        const q = searchTerm.toLowerCase();
        return sugerenciasControlPagos.filter(item =>
            String(item.descripcion_ref || '').toLowerCase().includes(q) ||
            String(item.ubicacion || '').toLowerCase().includes(q) ||
            String(item.referencia_doc || '').toLowerCase().includes(q) ||
            String(item.metodo_pago || '').toLowerCase().includes(q) ||
            String(item.notas || '').toLowerCase().includes(q) ||
            String(item.monto || '').includes(q)
        );
    }, [sugerenciasControlPagos, searchTerm]);

    const filteredCruces = useMemo(() => {
        if (!searchTerm) return crucesActivos;
        const q = searchTerm.toLowerCase();
        return crucesActivos.filter(c =>
            String(c.id || '').includes(q) ||
            String(c.referencia_banco || '').toLowerCase().includes(q) ||
            String(c.concepto_banco || '').toLowerCase().includes(q) ||
            String(c.notas || '').toLowerCase().includes(q) ||
            String(c.tipo_cruce || '').toLowerCase().includes(q) ||
            (c.items || []).some(it =>
                String(it.documento || '').toLowerCase().includes(q) ||
                String(it.concepto || '').toLowerCase().includes(q)
            )
        );
    }, [crucesActivos, searchTerm]);

    // Cargar detalles del modal Períodos & Reaperturas & Auditoría
    const loadPeriodosYAuditoria = useCallback(async () => {
        if (!selectedCuentaId) return;
        setLoadingPeriodos(true);
        try {
            const [perRes, audRes] = await Promise.all([
                api.get('/bancos/conciliacion/periodos', {
                    params: {
                        cuenta_id: selectedCuentaId,
                        all: permFlags.can_approve_reapertura ? '1' : undefined
                    }
                }),
                api.get('/bancos/conciliacion/auditoria', {
                    params: { cuenta_id: selectedCuentaId, limit: 80 }
                })
            ]);
            setPeriodosList(perRes.data?.periodos || []);
            setSolicitudesList(perRes.data?.solicitudes || []);
            setAuditoriaList(audRes.data?.items || []);
        } catch (err) {
            addToast(err.response?.data?.message || 'Error al cargar historial de períodos y auditoría', 'error');
        } finally {
            setLoadingPeriodos(false);
        }
    }, [selectedCuentaId, permFlags.can_approve_reapertura, addToast]);

    const handleOpenPeriodosModal = (initialTab = 'PERIODOS') => {
        setPeriodosTab(initialTab);
        setShowPeriodosModal(true);
        loadPeriodosYAuditoria();
    };

    const handleOpenSolicitarReapertura = (periodo = null) => {
        const target = periodo || periodosRecientes.find(p => p.estado === 'CERRADO') || null;
        if (!target) {
            addToast('No hay período cerrado para solicitar reapertura.', 'info');
            return;
        }
        setReaperturaTargetPeriodo(target);
        setReaperturaMotivo('');
        setShowReaperturaModal(true);
    };

    const handleEnviarSolicitudReapertura = async (e) => {
        e.preventDefault();
        if (submitting || !reaperturaTargetPeriodo) return;
        if (reaperturaMotivo.trim().length < 10) {
            addToast('Indique un motivo de al menos 10 caracteres.', 'warning');
            return;
        }
        setSubmitting(true);
        try {
            const res = await api.post(`/bancos/conciliacion/periodos/${reaperturaTargetPeriodo.id}/solicitar-reapertura`, {
                motivo: reaperturaMotivo.trim()
            });
            addToast(res.data?.message || 'Solicitud enviada', 'success');
            setShowReaperturaModal(false);
            fetchData({ preserveSelection: true });
            if (showPeriodosModal) loadPeriodosYAuditoria();
        } catch (err) {
            addToast(err.response?.data?.message || 'Error al enviar solicitud de reapertura', 'error');
        } finally {
            setSubmitting(false);
        }
    };

    const handleResolverSolicitud = async (sol, decision) => {
        if (submitting) return;
        const comentario = String(resolucionComentarios[sol.id] || '').trim();
        if (decision === 'RECHAZAR' && comentario.length < 5) {
            addToast('Ingrese un comentario breve explicando el rechazo.', 'warning');
            return;
        }
        const ok = await confirm(
            decision === 'APROBAR'
                ? `¿Autorizar la reapertura del período cerrado al ${sol.fecha_corte_display}?`
                : `¿Rechazar la solicitud de reapertura para el corte ${sol.fecha_corte_display}?`,
            { variant: decision === 'RECHAZAR' ? 'danger' : undefined }
        );
        if (!ok) return;

        setSubmitting(true);
        try {
            const res = await api.post(`/bancos/conciliacion/reaperturas/${sol.id}/resolver`, {
                decision,
                comentario
            });
            addToast(res.data?.message || 'Solicitud procesada', 'success');
            fetchData({ preserveSelection: true });
            loadPeriodosYAuditoria();
        } catch (err) {
            addToast(err.response?.data?.message || 'Error al resolver solicitud', 'error');
        } finally {
            setSubmitting(false);
        }
    };

    const handleReabrirDirecto = async (periodo) => {
        if (submitting) return;
        const ok = await confirm(`¿Reabrir directamente el período cerrado al ${periodo.fecha_corte_display || periodo.fecha_corte}?`);
        if (!ok) return;

        const motivo = String(resolucionComentarios[`p_${periodo.id}`] || 'Reapertura directa autorizada por administración').trim();
        setSubmitting(true);
        try {
            const res = await api.post(`/bancos/conciliacion/periodos/${periodo.id}/reabrir-directo`, { motivo });
            addToast(res.data?.message || 'Período reabierto', 'success');
            fetchData({ preserveSelection: true });
            loadPeriodosYAuditoria();
        } catch (err) {
            addToast(err.response?.data?.message || 'Error al reabrir período', 'error');
        } finally {
            setSubmitting(false);
        }
    };

    const handleVincularControlPago = async (sug, accion) => {
        if (submitting) return;
        if (accion === 'DESCARTAR') {
            const ok = await confirm(`¿Ocultar el pago "${sug.descripcion_ref}" ($${formatMoney(sug.monto)}) de sugerencias de conciliación?`, { variant: 'danger' });
            if (!ok) return;
        } else if (accion === 'CREAR_Y_CONCILIAR') {
            const ok = await confirm(`¿Crear el movimiento bancario por $${formatMoney(sug.monto)} ("${sug.descripcion_ref}") y marcarlo conciliado?`);
            if (!ok) return;
        }
        setSubmitting(true);
        try {
            const res = await api.post('/bancos/conciliacion/vincular-control-pago', {
                abono_id: sug.id,
                accion,
                movimiento_bancario_id: sug.suggested_match?.id || null,
                origen_tipo: sug.suggested_match?.origen_tipo || 'MOV',
                fecha_aplicado: fechaAplicadoInput || todayStr
            });
            addToast(res.data?.message || 'Actualizado', 'success');
            fetchData({ preserveSelection: true });
        } catch (err) {
            addToast(err.response?.data?.message || 'Error al procesar sugerencia de Control de Pagos', 'error');
        } finally {
            setSubmitting(false);
        }
    };

    const handleTogglePending = (key) => {
        const target = pendientes.find(p => p.key === key);
        if (target && isPendingPostCutoff(target)) {
            addToast(
                `Ya conciliado en fecha posterior al corte (${target.fecha_aplicado_display || formatYmdToDisplay(target.fecha_aplicado_ymd)}). Desconcilie primero si desea re-aplicar.`,
                'warning'
            );
            return;
        }
        const next = new Set(selectedPendingKeys);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        setSelectedPendingKeys(next);
    };

    const handleSelectAllPending = () => {
        if (!permFlags.can_manage_conciliacion || selectableFilteredPendientes.length === 0) return;
        const allSelectableChosen = selectableFilteredPendientes.every(p => selectedPendingKeys.has(p.key));
        if (allSelectableChosen) {
            setSelectedPendingKeys(new Set());
        } else {
            setSelectedPendingKeys(new Set(selectableFilteredPendientes.map(p => p.key)));
        }
    };

    const handleConciliarSeleccionados = async () => {
        if (actionLockRef.current || submitting || !permFlags.can_manage_conciliacion) return;
        if (selectedPendingKeys.size === 0) {
            addToast('Selecciona al menos un documento pendiente', 'warning');
            return;
        }

        const chosenRows = pendientes.filter(p => selectedPendingKeys.has(p.key));
        const postCutoffSkipped = chosenRows.filter(p => isPendingPostCutoff(p));
        const itemsToApply = chosenRows
            .filter(p => !isPendingPostCutoff(p))
            .map(p => ({ id: p.id, origen_tipo: p.origen_tipo }));

        if (itemsToApply.length === 0) {
            setSelectedPendingKeys(new Set());
            addToast(
                'Los documentos seleccionados ya fueron conciliados en una fecha posterior al corte y no pueden re-aplicarse.',
                'warning'
            );
            return;
        }
        if (postCutoffSkipped.length > 0) {
            addToast(
                `Se omitieron ${postCutoffSkipped.length} documento(s) ya conciliado(s) en fecha posterior al corte.`,
                'warning'
            );
        }

        actionLockRef.current = true;
        setSubmitting(true);
        try {
            const res = await api.post('/bancos/conciliacion/aplicar', {
                cuenta_bancaria_id: selectedCuentaId,
                items: itemsToApply,
                fecha_aplicado: fechaAplicadoInput,
                accion: 'CONCILIAR'
            }, {
                headers: { 'X-Idempotency-Key': makeIdempotencyKey() }
            });
            addToast(res.data.message || 'Documentos conciliados con éxito', 'success');
            setSelectedPendingKeys(new Set());
            fetchData({ preserveSelection: false });
        } catch (err) {
            addToast(err.response?.data?.message || 'Error al conciliar documentos', 'error');
        } finally {
            actionLockRef.current = false;
            setSubmitting(false);
        }
    };

    const handleConciliarSingle = async (row) => {
        if (submitting) return;
        setSubmitting(true);
        try {
            const res = await api.post('/bancos/conciliacion/aplicar', {
                cuenta_bancaria_id: selectedCuentaId,
                items: [{ id: row.id, origen_tipo: row.origen_tipo }],
                fecha_aplicado: fechaAplicadoInput || todayStr,
                accion: 'CONCILIAR'
            }, {
                headers: { 'X-Idempotency-Key': makeIdempotencyKey() }
            });
            addToast(res.data?.message || 'Documento conciliado', 'success');
            fetchData({ preserveSelection: true });
        } catch (err) {
            addToast(err.response?.data?.message || 'Error al conciliar documento', 'error');
        } finally {
            setSubmitting(false);
        }
    };

    const handleConciliarTransferenciaPendiente = async (row, { preferCounterpartyDate = false } = {}) => {
        if (actionLockRef.current || submitting || !row) return;
        const cp = row.transfer_contraparte || null;
        let targetDate = preferCounterpartyDate
            ? (cp?.fecha_aplicado_ymd || fechaAplicadoInput || row.fecha_ymd || todayStr)
            : (fechaAplicadoInput || cp?.fecha_aplicado_ymd || row.fecha_ymd || todayStr);

        if (row.fecha_ymd && targetDate < row.fecha_ymd) {
            if (!resumen.periodo_cerrado_hasta || row.fecha_ymd > resumen.periodo_cerrado_hasta) {
                targetDate = row.fecha_ymd;
            }
        }

        if (resumen.periodo_cerrado_hasta && targetDate <= resumen.periodo_cerrado_hasta) {
            const fallbackDate = fechaAplicadoInput || todayStr;
            if (preferCounterpartyDate && fallbackDate && fallbackDate > resumen.periodo_cerrado_hasta && (!row.fecha_ymd || fallbackDate >= row.fecha_ymd)) {
                targetDate = fallbackDate;
            } else {
                addToast(
                    `Período cerrado hasta ${formatYmdToDisplay(resumen.periodo_cerrado_hasta)}. Cambia la Fecha Aplicado o solicita reapertura.`,
                    'warning'
                );
                return;
            }
        }

        const dirLabel = (row.direccion === 'CARGO' || Number(row.cargo || 0) > 0) ? 'CARGO (−)' : 'ABONO (+)';
        const montoVal = Number(row.monto_display ?? row.monto ?? Math.max(Number(row.cargo || 0), Number(row.abono || 0)));
        const cpInfo = cp
            ? `${cp.banco_nombre || ''} #${cp.numero_cuenta || ''}${cp.conciliado ? ` (aplicada el ${cp.fecha_aplicado_display || 'sí'})` : ' (pendiente)'}`
            : 'contraparte';
        const isInterbank = Boolean(
            cp && (
                cp.interbank ||
                (cp.banco_id && currentCuenta?.banco_id && Number(cp.banco_id) !== Number(currentCuenta.banco_id)) ||
                (!cp.banco_id && cp.banco_nombre && currentCuenta?.banco_nombre &&
                    String(cp.banco_nombre).trim().toUpperCase() !== String(currentCuenta.banco_nombre).trim().toUpperCase())
            )
        );
        const interbankNote = isInterbank
            ? '\n\nNota interbancaria: confirma que este movimiento ya aparece reflejado en el extracto real de esta cuenta.'
            : '';

        const ok = await confirm(
            `¿Aplicar la transferencia ${row.transfer_group_id || row.documento || ''} (${dirLabel} $${formatMoney(montoVal)}) con fecha de aplicación ${formatYmdToDisplay(targetDate)}?\nContraparte: ${cpInfo}.${interbankNote}`
        );
        if (!ok || actionLockRef.current) return;

        actionLockRef.current = true;
        setSubmitting(true);
        try {
            const res = await api.post('/bancos/conciliacion/aplicar', {
                cuenta_bancaria_id: selectedCuentaId,
                items: [{ id: row.id, origen_tipo: 'MOV' }],
                fecha_aplicado: targetDate,
                accion: 'CONCILIAR'
            }, {
                headers: { 'X-Idempotency-Key': makeIdempotencyKey() }
            });
            addToast(res.data?.message || `Transferencia ${row.transfer_group_id || ''} conciliada`, 'success');
            fetchData({ preserveSelection: true });
        } catch (err) {
            addToast(err.response?.data?.message || 'Error al conciliar transferencia interna', 'error');
        } finally {
            actionLockRef.current = false;
            setSubmitting(false);
        }
    };

    const handleDesconciliarCruce = async (cruceId) => {
        if (submitting || !cruceId) return;
        const ok = await confirm(
            `¿Desconciliar el Cruce Agrupado #${cruceId}? Todos los documentos vinculados volverán a quedar pendientes.`,
            { variant: 'danger' }
        );
        if (!ok) return;

        setSubmitting(true);
        try {
            const res = await api.post(`/bancos/conciliacion/cruces/${cruceId}/desconciliar`, {}, {
                headers: { 'X-Idempotency-Key': makeIdempotencyKey() }
            });
            addToast(res.data?.message || `Cruce #${cruceId} desconciliado`, 'success');
            fetchData({ preserveSelection: true });
        } catch (err) {
            addToast(err.response?.data?.message || 'Error al desconciliar cruce agrupado', 'error');
        } finally {
            setSubmitting(false);
        }
    };

    const handleDesconciliar = async (item) => {
        if (submitting) return;
        if (item.cruce_id) {
            await handleDesconciliarCruce(item.cruce_id);
            return;
        }
        const ok = await confirm(
            `¿Desconciliar el documento "${item.documento || item.concepto}"? Volverá a la pestaña de Pendientes (desde allí podrás editarlo o eliminarlo si corresponde).`,
            { variant: 'danger' }
        );
        if (!ok) return;

        setSubmitting(true);
        try {
            const res = await api.post('/bancos/conciliacion/aplicar', {
                cuenta_bancaria_id: selectedCuentaId,
                items: [{ id: item.id, origen_tipo: item.origen_tipo }],
                accion: 'DESCONCILIAR'
            }, {
                headers: { 'X-Idempotency-Key': makeIdempotencyKey() }
            });
            addToast(res.data.message || 'Documento desconciliado', 'success');
            fetchData({ preserveSelection: true });
        } catch (err) {
            addToast(err.response?.data?.message || 'Error al desconciliar', 'error');
        } finally {
            setSubmitting(false);
        }
    };

    const handleDeleteMovement = async (item) => {
        if (submitting || !item || item.origen_tipo !== 'MOV') return;
        const isTransfer = Boolean(item.es_transferencia_interna && item.transfer_group_id);

        if (isTransfer) {
            const anyConciliado = Boolean(
                item.fecha_aplicado ||
                item.fecha_aplicado_ymd ||
                item.conciliado ||
                item.transfer_contraparte?.conciliado
            );
            const cpLabel = item.transfer_contraparte?.numero_cuenta
                ? ` (${item.transfer_contraparte.banco_nombre || ''} #${item.transfer_contraparte.numero_cuenta})`.trim()
                : '';
            const montoStr = formatMoney(item.monto_display || item.monto || 0);
            const msg = anyConciliado
                ? `Esta transferencia interna ${item.transfer_group_id} por $${montoStr}${cpLabel} tiene movimientos conciliados. ¿Deseas desconciliarla y eliminarla en ambas cuentas?`
                : `¿Estás seguro de eliminar la transferencia interna ${item.transfer_group_id} por $${montoStr}${cpLabel}? Esta acción dará de baja ambos lados en las dos cuentas.`;
            const ok = await confirm(msg, { variant: 'danger' });
            if (!ok) return;

            setSubmitting(true);
            try {
                const res = await api.delete(`/bancos/transferencias/${encodeURIComponent(item.transfer_group_id)}`, {
                    data: {
                        motivo: anyConciliado
                            ? 'Desconciliada y eliminada desde Conciliación Bancaria'
                            : 'Eliminada desde Conciliación Bancaria',
                        desconciliar_y_eliminar: anyConciliado
                    }
                });
                if (item.key) {
                    setSelectedPendingKeys(prev => {
                        if (!prev.has(item.key)) return prev;
                        const next = new Set(prev);
                        next.delete(item.key);
                        return next;
                    });
                }
                addToast(res.data?.message || `Transferencia ${item.transfer_group_id} eliminada correctamente`, 'success');
                fetchData({ preserveSelection: true });
            } catch (err) {
                addToast(err.response?.data?.message || 'Error al eliminar la transferencia interna', 'error');
            } finally {
                setSubmitting(false);
            }
            return;
        }

        if (item.cruce_id) {
            addToast(`Este movimiento pertenece al Cruce Agrupado #${item.cruce_id}. Desconcilie el cruce primero desde la pestaña Cruces.`, 'warning');
            return;
        }

        const isReconciled = Boolean(item.fecha_aplicado || item.fecha_aplicado_ymd);
        const appliedDateLabel = item.fecha_aplicado_display || formatYmdToDisplay(item.fecha_aplicado_ymd) || '';
        const montoStr = formatMoney(item.monto_display || item.monto || 0);
        const confirmMsg = isReconciled
            ? `Este movimiento ya está conciliado${appliedDateLabel ? ` (aplicado el ${appliedDateLabel})` : ''}. ¿Deseas desconciliarlo y eliminar "${item.documento || item.concepto}" por $${montoStr} directamente del libro bancario?`
            : `¿Estás seguro de eliminar el movimiento pendiente "${item.documento || item.concepto}" por $${montoStr}? Esta acción lo dará de baja del libro bancario.`;
        const ok = await confirm(confirmMsg, { variant: 'danger' });
        if (!ok) return;

        setSubmitting(true);
        try {
            const res = await api.delete(`/bancos/movimientos/${item.id}`, {
                data: {
                    motivo: isReconciled
                        ? 'Desconciliado y eliminado desde Conciliación Bancaria (Conciliados)'
                        : 'Eliminado desde Conciliación Bancaria (Pendientes)',
                    desconciliar_y_eliminar: isReconciled
                }
            });
            if (item.key) {
                setSelectedPendingKeys(prev => {
                    if (!prev.has(item.key)) return prev;
                    const next = new Set(prev);
                    next.delete(item.key);
                    return next;
                });
            }
            addToast(res.data?.message || 'Movimiento eliminado correctamente', 'success');
            fetchData({ preserveSelection: true });
        } catch (err) {
            addToast(err.response?.data?.message || 'Error al eliminar el movimiento', 'error');
        } finally {
            setSubmitting(false);
        }
    };

    // R4.2: Cargar y refrescar Cruces Activos
    const refreshCrucesActivos = useCallback(async () => {
        if (!selectedCuentaId) return;
        setLoadingCruces(true);
        try {
            const res = await api.get('/bancos/conciliacion/cruces', {
                params: { cuenta_id: selectedCuentaId, estado: 'ACTIVO' }
            });
            setCrucesActivos(res.data?.cruces || []);
        } catch (err) {
            addToast(err.response?.data?.message || 'Error al cargar cruces agrupados', 'error');
        } finally {
            setLoadingCruces(false);
        }
    }, [selectedCuentaId, addToast]);

    // R4.2: Reglas de Autoclasificación
    const fetchReglas = useCallback(async () => {
        setLoadingReglas(true);
        try {
            const res = await api.get('/bancos/conciliacion/reglas');
            setReglasList(res.data?.reglas || []);
        } catch (err) {
            addToast(err.response?.data?.message || 'Error al cargar reglas de autoclasificación', 'error');
        } finally {
            setLoadingReglas(false);
        }
    }, [addToast]);

    useEffect(() => {
        const handleReglasUpdate = () => {
            if (showReglasModal) fetchReglas();
        };
        socket.on('conciliacion_reglas_updated', handleReglasUpdate);
        return () => {
            socket.off('conciliacion_reglas_updated', handleReglasUpdate);
        };
    }, [showReglasModal, fetchReglas]);

    const resetReglaForm = () => {
        setEditingReglaId(null);
        setReglaErrorAlert('');
        setReglaForm({
            nombre: '',
            banco_codigo: currentCuenta?.banco_codigo || '',
            cuenta_bancaria_id: selectedCuentaId ? String(selectedCuentaId) : '',
            patron: '',
            tipo_match: 'CONTAINS',
            tipo_movimiento: 'AMBOS',
            tipo_remesa_id: '',
            concepto_limpio: '',
            cod_cta: '',
            prioridad: 100,
            activo: 1
        });
    };

    const handleOpenReglasModal = () => {
        resetReglaForm();
        setTestReglaResult(null);
        setShowReglasModal(true);
        fetchReglas();
    };

    const handleEditRegla = (regla) => {
        setEditingReglaId(regla.id);
        setReglaErrorAlert('');
        setReglaForm({
            nombre: regla.nombre || '',
            banco_codigo: regla.banco_codigo || '',
            cuenta_bancaria_id: regla.cuenta_bancaria_id ? String(regla.cuenta_bancaria_id) : '',
            patron: regla.patron || '',
            tipo_match: regla.tipo_match || 'CONTAINS',
            tipo_movimiento: regla.tipo_movimiento || 'AMBOS',
            tipo_remesa_id: regla.tipo_remesa_id ? String(regla.tipo_remesa_id) : '',
            concepto_limpio: regla.concepto_limpio || '',
            cod_cta: regla.cod_cta || '',
            prioridad: regla.prioridad ?? 100,
            activo: regla.activo ? 1 : 0
        });
    };

    const handleSaveRegla = async (e) => {
        e.preventDefault();
        if (submitting) return;
        setReglaErrorAlert('');
        setSubmitting(true);
        try {
            const payload = {
                nombre: reglaForm.nombre.trim(),
                banco_codigo: reglaForm.banco_codigo ? reglaForm.banco_codigo.trim().toUpperCase() : null,
                cuenta_bancaria_id: reglaForm.cuenta_bancaria_id ? Number(reglaForm.cuenta_bancaria_id) : null,
                patron: reglaForm.patron.trim(),
                tipo_match: reglaForm.tipo_match,
                tipo_movimiento: reglaForm.tipo_movimiento,
                tipo_remesa_id: reglaForm.tipo_remesa_id ? Number(reglaForm.tipo_remesa_id) : null,
                concepto_limpio: reglaForm.concepto_limpio ? reglaForm.concepto_limpio.trim().toUpperCase() : null,
                cod_cta: reglaForm.cod_cta ? reglaForm.cod_cta.trim() : null,
                prioridad: Number(reglaForm.prioridad ?? 100),
                activo: reglaForm.activo ? 1 : 0
            };
            if (editingReglaId) {
                const res = await api.put(`/bancos/conciliacion/reglas/${editingReglaId}`, payload);
                addToast(res.data?.message || 'Regla actualizada', 'success');
            } else {
                const res = await api.post('/bancos/conciliacion/reglas', payload);
                addToast(res.data?.message || 'Regla creada', 'success');
            }
            resetReglaForm();
            fetchReglas();
        } catch (err) {
            const msg = err.response?.data?.message || 'Error al guardar regla de autoclasificación';
            setReglaErrorAlert(msg);
            addToast(msg, 'error');
        } finally {
            setSubmitting(false);
        }
    };

    const handleDeleteRegla = async (regla) => {
        if (submitting) return;
        const ok = await confirm(
            `¿Estás seguro de eliminar la regla "${regla.nombre}"?`,
            { variant: 'danger' }
        );
        if (!ok) return;
        setSubmitting(true);
        try {
            const res = await api.delete(`/bancos/conciliacion/reglas/${regla.id}`);
            addToast(res.data?.message || 'Regla eliminada', 'success');
            if (editingReglaId === regla.id) resetReglaForm();
            fetchReglas();
        } catch (err) {
            addToast(err.response?.data?.message || 'Error al eliminar regla', 'error');
        } finally {
            setSubmitting(false);
        }
    };

    const handleTestRegla = async () => {
        if (!testReglaDescripcion.trim()) {
            addToast('Ingresa una descripción de ejemplo para probar la regla', 'warning');
            return;
        }
        setTestingRegla(true);
        setReglaErrorAlert('');
        try {
            const payload = {
                descripcion: testReglaDescripcion.trim(),
                tipo: testReglaTipo,
                cuenta_bancaria_id: reglaForm.cuenta_bancaria_id ? Number(reglaForm.cuenta_bancaria_id) : (selectedCuentaId ? Number(selectedCuentaId) : null),
                banco_codigo: reglaForm.banco_codigo ? reglaForm.banco_codigo.trim().toUpperCase() : null
            };
            if (reglaForm.patron.trim()) {
                payload.patron = reglaForm.patron.trim();
                payload.tipo_match = reglaForm.tipo_match;
                payload.tipo_movimiento = reglaForm.tipo_movimiento;
                payload.tipo_remesa_id = reglaForm.tipo_remesa_id ? Number(reglaForm.tipo_remesa_id) : null;
                payload.concepto_limpio = reglaForm.concepto_limpio ? reglaForm.concepto_limpio.trim().toUpperCase() : null;
                payload.cod_cta = reglaForm.cod_cta ? reglaForm.cod_cta.trim() : null;
                payload.nombre = reglaForm.nombre || 'Regla en prueba';
            }
            const res = await api.post('/bancos/conciliacion/reglas/probar', payload);
            setTestReglaResult(res.data);
        } catch (err) {
            const msg = err.response?.data?.message || 'Error al probar patrón de regla';
            setReglaErrorAlert(msg);
            setTestReglaResult(null);
            addToast(msg, 'error');
        } finally {
            setTestingRegla(false);
        }
    };

    const filteredReglas = useMemo(() => {
        return reglasList.filter(r => {
            if (reglasFilterCuenta && String(r.cuenta_bancaria_id || '') !== String(reglasFilterCuenta)) return false;
            if (reglasFilterBanco && String(r.banco_codigo || '').toUpperCase() !== String(reglasFilterBanco).toUpperCase()) return false;
            return true;
        });
    }, [reglasList, reglasFilterCuenta, reglasFilterBanco]);

    const handleGuardarValidacion = async () => {
        if (submitting) return;
        const montoNum = parseMoneyInput(saldoBancoManual);
        if (cerrarPeriodoCheck && !esDiferenciaCero && !confirmarConDiferencia) {
            addToast('Confirme explícitamente que desea cerrar el período con diferencia.', 'warning');
            return;
        }

        setSubmitting(true);
        try {
            const res = await api.post('/bancos/conciliacion/validar-saldo', {
                cuenta_bancaria_id: selectedCuentaId,
                monto_banco: montoNum,
                fecha_corte: hasta,
                hasta,
                notas: notasValidacion || `Validación conciliación al ${hasta}`,
                cerrar_periodo: cerrarPeriodoCheck,
                confirmar_con_diferencia: confirmarConDiferencia
            });
            addToast(res.data?.message || 'Validación de saldo registrada correctamente', 'success');
            isSaldoManualDirtyRef.current = false;
            setIsSaldoManualDirty(false);
            setShowValidationModal(false);
            setCerrarPeriodoCheck(false);
            setConfirmarConDiferencia(false);
            setNotasValidacion('');
            fetchData({ preserveSelection: true });
        } catch (err) {
            addToast(err.response?.data?.message || 'Error al guardar validación de saldo', 'error');
        } finally {
            setSubmitting(false);
        }
    };

    // Parsear Extracto Bancario (Texto/Excel/CSV o PDF/Imágenes con Gemini Multimodal)
    const handleParseExtracto = async () => {
        if (importMode === 'AI_MEDIA') {
            if (importFiles.length === 0) {
                addToast('Adjunta un PDF o hasta 10 imágenes del estado de cuenta', 'warning');
                return;
            }
            if (!selectedCuentaId) {
                addToast('Selecciona una cuenta bancaria', 'warning');
                return;
            }
            setIsParsing(true);
            try {
                const res = await api.post('/bancos/conciliacion/parse-extracto-pdf', {
                    cuenta_id: selectedCuentaId,
                    banco_formato: importBank,
                    archivo_nombre: importFileName || importFiles[0]?.nombre_original || 'extracto',
                    files: importFiles.map(f => ({
                        data_url: f.data_url,
                        nombre_original: f.nombre_original,
                        mime_type: f.mime_type
                    }))
                });
                const txList = res.data.transacciones || [];
                setParsedExtract(res.data);
                setShowDiscardedRows(false);
                setShowImportCruceBuilder(false);
                setImportCruceExtractIndices(new Set());
                setImportCruceLibroKeys(new Set());
                setAppliedSugerenciaIdxs(new Set());
                if (txList.length > 0) {
                    const autoIdx = txList
                        .map((t, i) => (
                            !t.es_duplicado_probable &&
                            t.matchType !== 'ALERTA_DIFERENCIA_MONTO' &&
                            t.matchType !== 'COINCIDENCIAS_MULTIPLES' &&
                            !(t.match && !t.auto_conciliable) &&
                            !t.alerta_conciliado_similar
                                ? i
                                : -1
                        ))
                        .filter(i => i >= 0);
                    setSelectedExtractIndices(new Set(autoIdx));
                } else {
                    setSelectedExtractIndices(new Set());
                }
                addToast(`IA procesó ${res.data.total_procesadas || txList.length} transacciones (${res.data.paginas_procesadas || importFiles.length} pág.)`, 'success');
            } catch (err) {
                addToast(err.response?.data?.message || 'Error al analizar PDF/imágenes con Gemini IA', 'error');
            } finally {
                setIsParsing(false);
            }
            return;
        }

        if (!importRawText.trim()) {
            addToast('Ingresa o pega los datos del estado de cuenta, o carga un Excel/CSV/PDF/imagen', 'warning');
            return;
        }
        setIsParsing(true);
        try {
            const res = await api.post('/bancos/conciliacion/parse-extracto', {
                cuenta_id: selectedCuentaId,
                raw_data: importRawText,
                banco_formato: importBank
            });
            const txList = res.data.transacciones || [];
            setParsedExtract(res.data);
            setShowDiscardedRows(false);
            setShowImportCruceBuilder(false);
            setImportCruceExtractIndices(new Set());
            setImportCruceLibroKeys(new Set());
            setAppliedSugerenciaIdxs(new Set());
            if (txList.length > 0) {
                const autoIdx = txList
                    .map((t, i) => (
                        !t.es_duplicado_probable &&
                        t.matchType !== 'ALERTA_DIFERENCIA_MONTO' &&
                        t.matchType !== 'COINCIDENCIAS_MULTIPLES' &&
                        !(t.match && !t.auto_conciliable) &&
                        !t.alerta_conciliado_similar
                            ? i
                            : -1
                    ))
                    .filter(i => i >= 0);
                setSelectedExtractIndices(new Set(autoIdx));
            } else {
                setSelectedExtractIndices(new Set());
            }
            addToast(`Se procesaron ${res.data.total_procesadas || txList.length} transacciones del extracto`, 'success');
        } catch (err) {
            addToast(err.response?.data?.message || 'Error al procesar extracto bancario', 'error');
        } finally {
            setIsParsing(false);
        }
    };

    const handleToggleSelectExtract = (idx) => {
        const next = new Set(selectedExtractIndices);
        if (next.has(idx)) next.delete(idx);
        else next.add(idx);
        setSelectedExtractIndices(next);
    };

    const handleSelectAllExtract = () => {
        if (!parsedExtract || !parsedExtract.transacciones) return;
        const selectable = parsedExtract.transacciones
            .map((t, i) => (
                !t.procesado &&
                !t.es_duplicado_probable &&
                t.matchType !== 'ALERTA_DIFERENCIA_MONTO' &&
                !(t.matchType === 'COINCIDENCIAS_MULTIPLES' && !t.match) &&
                t.matchType !== 'SUGERIDO_MONTO_UNICO' &&
                !t.alerta_conciliado_similar
                    ? i
                    : -1
            ))
            .filter(i => i >= 0);
        if (selectable.length > 0 && selectable.every(i => selectedExtractIndices.has(i))) {
            setSelectedExtractIndices(new Set());
        } else {
            setSelectedExtractIndices(new Set(selectable));
        }
    };

    const handleSelectCandidateMatch = (idx, candidateKey) => {
        if (!parsedExtract?.transacciones?.[idx]) return;
        const current = parsedExtract.transacciones[idx];
        if (current.procesado || current.es_duplicado_probable) return;

        if (!candidateKey) {
            setParsedExtract(prev => {
                if (!prev?.transacciones?.[idx]) return prev;
                const nextTx = [...prev.transacciones];
                nextTx[idx] = {
                    ...nextTx[idx],
                    match: null,
                    matchType: Array.isArray(nextTx[idx].candidatos_match) && nextTx[idx].candidatos_match.length >= 2
                        ? 'COINCIDENCIAS_MULTIPLES'
                        : 'NINGUNO',
                    auto_conciliable: false
                };
                return { ...prev, transacciones: nextTx };
            });
            setSelectedExtractIndices(prev => {
                const next = new Set(prev);
                next.delete(idx);
                return next;
            });
            return;
        }

        const cand = (current.candidatos_match || []).find(
            c => `${c.origen_tipo}_${c.id}` === candidateKey
        );
        if (!cand) return;

        const alreadyClaimedIdx = parsedExtract.transacciones.findIndex((other, i) =>
            i !== idx &&
            other?.match &&
            !other.es_duplicado_probable &&
            other.matchType !== 'ALERTA_DIFERENCIA_MONTO' &&
            `${other.match.origen_tipo}_${other.match.id}` === candidateKey
        );
        if (alreadyClaimedIdx >= 0) {
            addToast(`Ese pendiente (#${cand.documento || cand.id}) ya está asignado a la fila #${alreadyClaimedIdx + 1} del extracto.`, 'warning');
            return;
        }

        setParsedExtract(prev => {
            if (!prev?.transacciones?.[idx]) return prev;
            const nextTx = [...prev.transacciones];
            nextTx[idx] = {
                ...nextTx[idx],
                match: {
                    id: cand.id,
                    origen_tipo: cand.origen_tipo,
                    documento: cand.documento,
                    concepto: cand.concepto,
                    beneficiario: cand.beneficiario || '',
                    monto: Number(cand.monto || 0),
                    fecha: cand.fecha || '',
                    fecha_ymd: cand.fecha_ymd || null,
                    ya_conciliado: false,
                    ...(cand.transfer_group_id ? { transfer_group_id: cand.transfer_group_id } : {})
                },
                matchType: 'SELECCIONADO_MANUAL',
                auto_conciliable: false
            };
            return { ...prev, transacciones: nextTx };
        });
        setSelectedExtractIndices(prev => {
            const next = new Set(prev);
            next.add(idx);
            return next;
        });
    };

    const updateExtractRowClassification = (idx, patch) => {
        setParsedExtract(prev => {
            if (!prev?.transacciones) return prev;
            const nextTx = [...prev.transacciones];
            const current = nextTx[idx];
            if (!current) return prev;
            const updated = { ...current, ...patch };
            if (Object.prototype.hasOwnProperty.call(patch, 'concepto_limpio')) {
                updated.conceptoSugerido = patch.concepto_limpio;
            }
            nextTx[idx] = updated;
            return { ...prev, transacciones: nextTx };
        });
    };

    const handleRemoveImportFile = (removeIdx) => {
        setImportFiles(prev => {
            const next = prev.filter((_, i) => i !== removeIdx);
            if (next.length === 0) {
                setImportMode('TEXT');
                setImportFileName('');
            } else {
                setImportFileName(next.map(f => f.nombre_original).join(', '));
            }
            return next;
        });
    };

    // Lectura segura de Excel/CSV + PDF/Imágenes para Gemini Multimodal
    const handleFileUpload = async (e) => {
        const files = Array.from(e.target.files || []);
        e.target.value = '';
        if (files.length === 0) return;

        const isPdfFile = (f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name || '');
        const isImgFile = (f) => ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(f.type) || /\.(png|jpe?g|webp)$/i.test(f.name || '');
        const isSheetFile = (f) => /\.(xlsx|xls|csv)$/i.test(f.name || '');

        const first = files[0];
        if (isPdfFile(first)) {
            if (files.length > 1) {
                addToast('Solo puede adjuntar 1 archivo PDF por análisis', 'warning');
                return;
            }
            if (first.size > 15 * 1024 * 1024) {
                addToast('El archivo PDF excede el límite máximo de 15 MB', 'error');
                return;
            }
            try {
                const dataUrl = await readFileAsDataUrl(first, true);
                setImportMode('AI_MEDIA');
                setImportFiles([{
                    nombre_original: first.name,
                    mime_type: 'application/pdf',
                    data_url: dataUrl,
                    sizeBytes: first.size
                }]);
                setImportFileName(first.name);
                setImportRawText('');
                addToast(`PDF listo para Gemini IA: ${first.name}`, 'info');
            } catch (err) {
                addToast(err.message || 'Error al leer PDF', 'error');
            }
            return;
        }

        if (files.every(isImgFile)) {
            if (files.length > 10) {
                addToast('Máximo 10 imágenes por análisis multimodal', 'warning');
                return;
            }
            const oversized = files.find(f => f.size > 10 * 1024 * 1024);
            if (oversized) {
                addToast(`La imagen "${oversized.name}" excede el límite de 10 MB`, 'error');
                return;
            }
            try {
                const loaded = await Promise.all(files.map(async (f) => {
                    const mime = f.type === 'image/jpg' ? 'image/jpeg' : (f.type || 'image/png');
                    const dataUrl = await readFileAsDataUrl(f, false);
                    return {
                        nombre_original: f.name,
                        mime_type: mime,
                        data_url: dataUrl,
                        sizeBytes: f.size
                    };
                }));
                setImportMode('AI_MEDIA');
                setImportFiles(loaded);
                setImportFileName(loaded.map(f => f.nombre_original).join(', '));
                setImportRawText('');
                addToast(`${loaded.length} imagen(es) lista(s) para análisis con Gemini IA`, 'info');
            } catch (err) {
                addToast(err.message || 'Error al leer imágenes', 'error');
            }
            return;
        }

        if (files.some(isSheetFile)) {
            if (files.length > 1) {
                addToast('Seleccione un único archivo Excel/CSV, o bien PDF/imágenes por separado.', 'warning');
                return;
            }
            try {
                setImportMode('TEXT');
                setImportFiles([]);
                setImportFileName(first.name);
                const buf = await first.arrayBuffer();
                const { XLSX } = await loadXlsx();
                const wb = XLSX.read(buf, { type: 'array', cellDates: true });
                const firstSheetName = wb.SheetNames[0];
                const ws = wb.Sheets[firstSheetName];
                const data = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, dateNF: 'dd/mm/yyyy', defval: '' });

                const text = data.map(row => row.map(c => String(c ?? '').replace(/\t/g, ' ')).join('\t')).join('\n');
                setImportRawText(text);
                addToast(`Archivo cargado: ${first.name} (${data.length} filas)`, 'info');
            } catch (err) {
                console.error(err);
                addToast('Error al leer archivo Excel/CSV', 'error');
            }
            return;
        }

        addToast('Formato no soportado. Use Excel (.xlsx/.xls/.csv), PDF (<=15MB) o imágenes PNG/JPG/WEBP (máx. 10).', 'warning');
    };

    const handleRequestCloseImportModal = async () => {
        const hasPendingWork = parsedExtract?.transacciones?.some(t => !t.procesado && !t.es_duplicado_probable);
        if (hasPendingWork) {
            const ok = await confirm('Hay transacciones analizadas del extracto sin procesar. ¿Seguro que desea cerrar y descartar la previsualización?', { variant: 'danger' });
            if (!ok) return;
        }
        setShowImportModal(false);
        setParsedExtract(null);
        setImportFiles([]);
        setImportMode('TEXT');
        setImportCruceExtractIndices(new Set());
        setImportCruceLibroKeys(new Set());
        setAppliedSugerenciaIdxs(new Set());
    };

    // Conciliar automáticamente todas las coincidencias exactas/confirmadas del extracto
    const isMatchReadyForBulkApply = (t, idx) => Boolean(
        t.match &&
        t.match.id &&
        !t.procesado &&
        !t.es_duplicado_probable &&
        t.matchType !== 'ALERTA_DIFERENCIA_MONTO' &&
        (t.auto_conciliable || t.matchType === 'SELECCIONADO_MANUAL' || selectedExtractIndices.has(idx))
    );

    const isRowPendingConfirmation = (t, idx) => Boolean(
        t &&
        !t.procesado &&
        !t.es_duplicado_probable &&
        t.matchType !== 'ALERTA_DIFERENCIA_MONTO' &&
        (
            (t.matchType === 'COINCIDENCIAS_MULTIPLES' && !t.match) ||
            (t.matchType === 'SUGERIDO_MONTO_UNICO' && !selectedExtractIndices.has(idx)) ||
            (!t.match && Boolean(t.alerta_conciliado_similar) && !selectedExtractIndices.has(idx))
        )
    );

    const handleConciliarMatchesExtracto = async () => {
        if (submitting || !parsedExtract || !parsedExtract.transacciones) return;
        const matchEntries = parsedExtract.transacciones
            .map((t, idx) => ({ t, idx }))
            .filter(({ t, idx }) => isMatchReadyForBulkApply(t, idx));
        const matches = matchEntries.map(({ t }) => ({
            id: t.match.id,
            origen_tipo: t.match.origen_tipo,
            fecha_aplicado: t.fecha_ymd || fechaAplicadoInput || todayStr
        }));

        if (matches.length === 0) {
            addToast('No hay coincidencias exactas o confirmadas pendientes para conciliar. Seleccione o confirme las sugerencias pendientes primero.', 'warning');
            return;
        }

        const uniqueMatchKeys = new Set(matches.map(m => `${m.origen_tipo}_${m.id}`));
        if (uniqueMatchKeys.size !== matches.length) {
            addToast('Dos o más filas del extracto apuntan al mismo documento pendiente. Ajuste la selección para mantener cruce 1-a-1.', 'warning');
            return;
        }

        const suggestedSelectedCount = matchEntries.filter(
            ({ t }) => t.matchType === 'SUGERIDO_MONTO_UNICO'
        ).length;
        const confirmMsg = suggestedSelectedCount > 0
            ? `¿Deseas conciliar las ${matches.length} coincidencias confirmadas usando la fecha real de cada transacción del extracto? (Incluye ${suggestedSelectedCount} sugerencia(s) marcada(s) manualmente; confirme que las fechas correspondan).`
            : `¿Deseas conciliar automáticamente las ${matches.length} coincidencias exactas/confirmadas usando la fecha real de cada transacción del extracto?`;
        const ok = await confirm(confirmMsg);
        if (!ok) return;

        setSubmitting(true);
        try {
            const res = await api.post('/bancos/conciliacion/aplicar', {
                cuenta_bancaria_id: selectedCuentaId,
                items: matches,
                fecha_aplicado: fechaAplicadoInput || todayStr,
                accion: 'CONCILIAR'
            }, {
                headers: { 'X-Idempotency-Key': makeIdempotencyKey() }
            });
            const processedIdxSet = new Set(matchEntries.map(({ idx }) => idx));
            const updatedTx = parsedExtract.transacciones.map((rowTx, i) => (
                processedIdxSet.has(i) ? { ...rowTx, procesado: true } : rowTx
            ));
            const remainingPending = updatedTx.filter(t => !t.procesado && !t.es_duplicado_probable);
            if (remainingPending.length > 0) {
                setParsedExtract({ ...parsedExtract, transacciones: updatedTx });
                setSelectedExtractIndices(prev => new Set([...prev].filter(i => !processedIdxSet.has(i))));
                addToast(`Se conciliaron ${matches.length} coincidencia(s). Quedan ${remainingPending.length} fila(s) pendientes de seleccionar/confirmar la transacción correcta.`, 'info');
                fetchData({ preserveSelection: true });
            } else {
                addToast(res.data.message || 'Coincidencias conciliadas exitosamente', 'success');
                setShowImportModal(false);
                setParsedExtract(null);
                setImportRawText('');
                setImportFiles([]);
                setImportMode('TEXT');
                setSelectedExtractIndices(new Set());
                fetchData({ preserveSelection: false });
            }
        } catch (err) {
            addToast(err.response?.data?.message || 'Error al conciliar coincidencias', 'error');
        } finally {
            setSubmitting(false);
        }
    };

    // Vincular espejo existente en Transferencias Internas (tab TRANSFERENCIAS)
    const handleVincularEspejoExistente = async (sug) => {
        if (submitting || !sug) return;
        const ok = await confirm(
            `¿Vincular el movimiento local ($${formatMoney(sug.monto)}) con el movimiento espejo #${sug.movimiento_contraparte_id} en ${sug.banco_nombre} #${sug.numero_cuenta} (${sug.empresa_nombre})?`
        );
        if (!ok) return;

        setSubmitting(true);
        try {
            const res = await api.post('/bancos/conciliacion/vincular-transferencia-interna', {
                modo: 'VINCULAR_EXISTENTES',
                cuenta_bancaria_id: Number(selectedCuentaId),
                movimiento_id: sug.movimiento_local_id,
                movimiento_contraparte_id: sug.movimiento_contraparte_id
            }, {
                headers: { 'X-Idempotency-Key': makeIdempotencyKey() }
            });
            addToast(res.data?.message || 'Transferencia interna vinculada', 'success');
            fetchData({ preserveSelection: true });
        } catch (err) {
            addToast(err.response?.data?.message || 'Error al vincular transferencia interna', 'error');
        } finally {
            setSubmitting(false);
        }
    };

    // Conciliar y vincular desde fila de extracto bancario con espejo detectado en otra cuenta
    const handleConciliarYCrearEspejoDesdeExtracto = async (t, index) => {
        const det = t?.transferencia_interna_detectada;
        if (submitting || !det || !det.movimiento_espejo_id) return;
        setSubmitting(true);
        try {
            const res = await api.post('/bancos/conciliacion/vincular-transferencia-interna', {
                modo: 'CREAR_Y_VINCULAR_ESPEJO',
                cuenta_bancaria_id: Number(selectedCuentaId),
                movimiento_contraparte_id: det.movimiento_espejo_id,
                direccion_actual: t.tipo || undefined,
                fecha: t.fecha_ymd || todayStr,
                fecha_aplicado: t.fecha_ymd || fechaAplicadoInput || todayStr,
                documento: t.documento || '',
                concepto: t.concepto_limpio || t.descripcion || '',
                monto: Number(t.monto || 0),
                cod_cta: t.cod_cta || '',
                num_partida: t.num_partida || '',
                aplicar_inmediatamente: true
            }, {
                headers: { 'X-Idempotency-Key': makeIdempotencyKey() }
            });
            addToast(res.data?.message || 'Movimiento conciliado y vinculado con su espejo', 'success');
            if (parsedExtract) {
                const updatedTx = [...parsedExtract.transacciones];
                updatedTx[index] = {
                    ...updatedTx[index],
                    procesado: true,
                    transferencia_interna_detectada: {
                        ...det,
                        tipo: 'VINCULADA',
                        transfer_group_id: res.data?.transfer_group_id || det.transfer_group_id
                    }
                };
                setParsedExtract({ ...parsedExtract, transacciones: updatedTx });
                setSelectedExtractIndices(prev => {
                    const next = new Set(prev);
                    next.delete(index);
                    return next;
                });
            }
            fetchData({ preserveSelection: true });
        } catch (err) {
            addToast(err.response?.data?.message || 'Error al vincular y conciliar espejo interno', 'error');
        } finally {
            setSubmitting(false);
        }
    };

    // Crear par de transferencia completo desde extracto bancario (permite elegir aplicación en contraparte)
    const handleCrearParTransferenciaDesdeExtracto = (t, index) => {
        const det = t?.transferencia_interna_detectada;
        if (submitting || !det || !det.cuenta_contraparte_id) return;
        const cpAcc = cuentas.find(c => String(c.id) === String(det.cuenta_contraparte_id)) || null;
        const isInterbank = Boolean(
            (cpAcc?.banco_id && currentCuenta?.banco_id && Number(cpAcc.banco_id) !== Number(currentCuenta.banco_id)) ||
            (!cpAcc?.banco_id && (det.banco_nombre || cpAcc?.banco_nombre) && currentCuenta?.banco_nombre &&
                String(det.banco_nombre || cpAcc?.banco_nombre).trim().toUpperCase() !== String(currentCuenta.banco_nombre).trim().toUpperCase())
        );
        const baseDate = t.fecha_ymd || fechaAplicadoInput || todayStr;
        setQuickTransferModal({
            row: t,
            index,
            det,
            cpAcc,
            isInterbank,
            aplicarContraparte: false,
            fechaAplicadoActual: baseDate,
            fechaAplicadoContraparte: baseDate
        });
    };

    const handleConfirmQuickTransfer = async () => {
        if (actionLockRef.current || submitting || !quickTransferModal) return;
        const { row: t, index, det, aplicarContraparte, fechaAplicadoActual, fechaAplicadoContraparte } = quickTransferModal;
        if (!fechaAplicadoActual) {
            addToast('Indica la fecha de aplicación para la cuenta actual', 'warning');
            return;
        }
        if (t.fecha_ymd && fechaAplicadoActual < t.fecha_ymd) {
            addToast(`La fecha de aplicación no puede ser anterior a la fecha del movimiento (${formatYmdToDisplay(t.fecha_ymd)})`, 'warning');
            return;
        }
        if (resumen.periodo_cerrado_hasta && fechaAplicadoActual <= resumen.periodo_cerrado_hasta) {
            addToast(`Período cerrado hasta ${formatYmdToDisplay(resumen.periodo_cerrado_hasta)}. Elige una fecha abierta o solicita reapertura.`, 'warning');
            return;
        }
        if (aplicarContraparte) {
            if (!fechaAplicadoContraparte) {
                addToast('Indica la fecha de aplicación para la cuenta contraparte', 'warning');
                return;
            }
            if (t.fecha_ymd && fechaAplicadoContraparte < t.fecha_ymd) {
                addToast(`La fecha de aplicación en contraparte no puede ser anterior a la fecha del movimiento (${formatYmdToDisplay(t.fecha_ymd)})`, 'warning');
                return;
            }
        }

        actionLockRef.current = true;
        setSubmitting(true);
        try {
            const res = await api.post('/bancos/conciliacion/vincular-transferencia-interna', {
                modo: 'CREAR_PAR_COMPLETO',
                cuenta_bancaria_id: Number(selectedCuentaId),
                cuenta_contraparte_id: det.cuenta_contraparte_id,
                direccion_actual: t.tipo,
                fecha: t.fecha_ymd || todayStr,
                fecha_aplicado: fechaAplicadoActual,
                fecha_aplicado_contraparte: aplicarContraparte ? fechaAplicadoContraparte : null,
                documento: t.documento || '',
                concepto: t.concepto_limpio || t.descripcion || '',
                monto: Number(t.monto || 0),
                cod_cta: t.cod_cta || '',
                num_partida: t.num_partida || '',
                aplicar_inmediatamente: true,
                aplicar_contraparte: Boolean(aplicarContraparte)
            }, {
                headers: { 'X-Idempotency-Key': makeIdempotencyKey() }
            });
            addToast(res.data?.message || 'Transferencia interna creada y aplicada', 'success');
            if (parsedExtract) {
                const updatedTx = [...parsedExtract.transacciones];
                updatedTx[index] = {
                    ...updatedTx[index],
                    procesado: true,
                    transferencia_interna_detectada: {
                        ...det,
                        tipo: 'VINCULADA',
                        transfer_group_id: res.data?.transfer_group_id
                    }
                };
                setParsedExtract({ ...parsedExtract, transacciones: updatedTx });
                setSelectedExtractIndices(prev => {
                    const next = new Set(prev);
                    next.delete(index);
                    return next;
                });
            }
            setQuickTransferModal(null);
            fetchData({ preserveSelection: true });
        } catch (err) {
            addToast(err.response?.data?.message || 'Error al crear transferencia interna desde extracto', 'error');
        } finally {
            actionLockRef.current = false;
            setSubmitting(false);
        }
    };

    const handleConciliarSingleMatch = async (t, index) => {
        if (submitting || !t.match || t.es_duplicado_probable) return;
        if (t.alerta_conciliado_similar || t.matchType === 'SUGERIDO_MONTO_UNICO') {
            const targetLabel = `${t.match.origen_tipo === 'CK' ? 'Cheque' : 'Mov'} #${t.match.documento || t.match.id} (${t.match.fecha || 'sin fecha'} · $${formatMoney(t.match.monto ?? t.monto)} · ${String(t.match.concepto || '').slice(0, 60)})`;
            const alertDetail = t.alerta_conciliado_similar
                ? `\n\nAtención: ya existe otro ${t.tipo} de $${formatMoney(t.alerta_conciliado_similar.monto)} conciliado el ${t.alerta_conciliado_similar.fecha_aplicado || t.alerta_conciliado_similar.fecha} (#${t.alerta_conciliado_similar.documento || t.alerta_conciliado_similar.id} · ${String(t.alerta_conciliado_similar.concepto || '').slice(0, 45)}).`
                : '';
            const ok = await confirm(`¿Confirmas que la transacción correcta a conciliar es:\n${targetLabel}?${alertDetail}`);
            if (!ok) return;
        }
        setSubmitting(true);
        try {
            const res = await api.post('/bancos/conciliacion/aplicar', {
                cuenta_bancaria_id: selectedCuentaId,
                items: [{
                    id: t.match.id,
                    origen_tipo: t.match.origen_tipo,
                    fecha_aplicado: t.fecha_ymd || fechaAplicadoInput || todayStr
                }],
                fecha_aplicado: t.fecha_ymd || fechaAplicadoInput || todayStr,
                accion: 'CONCILIAR'
            }, {
                headers: { 'X-Idempotency-Key': makeIdempotencyKey() }
            });
            addToast(res.data.message || 'Coincidencia conciliada exitosamente', 'success');
            if (parsedExtract) {
                const updatedTx = [...parsedExtract.transacciones];
                updatedTx[index] = { ...updatedTx[index], procesado: true };
                setParsedExtract({ ...parsedExtract, transacciones: updatedTx });
                setSelectedExtractIndices(prev => {
                    const next = new Set(prev);
                    next.delete(index);
                    return next;
                });
            }
            fetchData({ preserveSelection: true });
        } catch (err) {
            addToast(err.response?.data?.message || 'Error al conciliar coincidencia', 'error');
        } finally {
            setSubmitting(false);
        }
    };

    // R4.2: Aplicar sugerencia de Cruce Agrupado (N:1 / 1:N) desde Extracto
    const handleApplySugerenciaCruce = async (sug, sugIdx) => {
        if (submitting || !sug) return;
        setSubmitting(true);
        try {
            const rawBancoItems = sug.banco_items || [];
            const bancoItems = rawBancoItems.map(b => ({
                origen_tipo: b.origen_tipo || 'EXTRACTO',
                documento: b.documento || null,
                fecha: b.fecha || null,
                fecha_ymd: b.fecha_ymd || null,
                concepto: b.concepto || b.descripcion || null,
                descripcion: b.descripcion || b.concepto || null,
                monto: Number(b.monto || 0)
            }));
            const res = await api.post('/bancos/conciliacion/cruces', {
                cuenta_bancaria_id: Number(selectedCuentaId),
                tipo_cruce: sug.tipo_cruce,
                direccion: sug.direccion,
                fecha_aplicado: sug.fecha_sugerida || fechaAplicadoInput || todayStr,
                libro_items: sug.libro_items || [],
                banco_items: bancoItems,
                referencia_banco: bancoItems[0]?.documento || null,
                concepto_banco: bancoItems[0]?.concepto || bancoItems[0]?.descripcion || null,
                notas: sug.nota_sugerida || 'Cruce agrupado sugerido desde extracto'
            }, {
                headers: { 'X-Idempotency-Key': makeIdempotencyKey() }
            });
            addToast(res.data?.message || 'Cruce agrupado aplicado exitosamente', 'success');
            setAppliedSugerenciaIdxs(prev => new Set([...prev, sugIdx]));

            // Marcar filas de extracto consumidas 1-a-1 (preservando fila_origen) y quitarlas de selección masiva
            if (parsedExtract?.transacciones) {
                const txList = parsedExtract.transacciones;
                const consumedRows = new Set();
                for (const b of rawBancoItems) {
                    let matchIdx = -1;
                    if (b.fila_origen !== undefined && b.fila_origen !== null) {
                        matchIdx = txList.findIndex((t, idx) =>
                            !consumedRows.has(idx) &&
                            !t.procesado &&
                            t.fila_origen !== undefined &&
                            t.fila_origen !== null &&
                            t.fila_origen === b.fila_origen
                        );
                    }
                    if (matchIdx === -1) {
                        matchIdx = txList.findIndex((t, idx) =>
                            !consumedRows.has(idx) &&
                            !t.procesado &&
                            Math.abs(Number(t.monto || 0) - Number(b.monto || 0)) < 0.01 &&
                            String(t.documento || '') === String(b.documento || '') &&
                            String(t.fecha_ymd || t.fecha || '') === String(b.fecha_ymd || b.fecha || '')
                        );
                    }
                    if (matchIdx !== -1) {
                        consumedRows.add(matchIdx);
                    }
                }
                const updatedTx = txList.map((t, idx) => (
                    consumedRows.has(idx) ? { ...t, procesado: true } : t
                ));
                setParsedExtract({ ...parsedExtract, transacciones: updatedTx });
                setSelectedExtractIndices(prev => new Set([...prev].filter(i => !consumedRows.has(i))));
            }
            fetchData({ preserveSelection: true });
        } catch (err) {
            addToast(err.response?.data?.message || 'Error al aplicar cruce agrupado sugerido', 'error');
        } finally {
            setSubmitting(false);
        }
    };

    // R4.2: Constructor manual de Cruce Agrupado dentro del Import Modal (EXTRACTO <-> PENDIENTES LIBRO)
    const importCruceSummary = useMemo(() => {
        const txList = parsedExtract?.transacciones || [];
        const selectedBank = [...importCruceExtractIndices]
            .map(i => ({ ...txList[i], _idx: i }))
            .filter(t => t && !t.procesado);
        const selectedLibro = pendientes.filter(p => importCruceLibroKeys.has(p.key));
        const sumBanco = round2(selectedBank.reduce((s, t) => s + Number(t.monto || 0), 0));
        const sumLibro = round2(selectedLibro.reduce((s, p) => s + Number(p.monto_display || p.monto || 0), 0));
        const diff = round2(sumBanco - sumLibro);
        const dirs = new Set([
            ...selectedBank.map(t => t.tipo),
            ...selectedLibro.map(p => getRowDirection(p))
        ]);
        let tipoCruce = null;
        if (selectedLibro.length >= 2 && selectedBank.length === 1) tipoCruce = 'N_A_1';
        else if (selectedLibro.length === 1 && selectedBank.length >= 2) tipoCruce = '1_A_N';
        else if (selectedLibro.length >= 2 && selectedBank.length >= 2) tipoCruce = 'N_A_M';
        return {
            selectedBank,
            selectedLibro,
            sumBanco,
            sumLibro,
            diff,
            sameDirection: dirs.size <= 1,
            direccion: [...dirs][0] || 'CARGO',
            tipoCruce,
            isValid: Boolean(tipoCruce) && dirs.size === 1 && Math.abs(diff) <= 0.005
        };
    }, [parsedExtract, importCruceExtractIndices, importCruceLibroKeys, pendientes]);

    const handleCreateManualImportCruce = async () => {
        if (submitting || !importCruceSummary.isValid) return;
        setSubmitting(true);
        try {
            const consumedIdxs = new Set(importCruceSummary.selectedBank.map(b => b._idx));
            const res = await api.post('/bancos/conciliacion/cruces', {
                cuenta_bancaria_id: Number(selectedCuentaId),
                tipo_cruce: importCruceSummary.tipoCruce,
                direccion: importCruceSummary.direccion,
                fecha_aplicado: importCruceSummary.selectedBank[0]?.fecha_ymd || fechaAplicadoInput || todayStr,
                libro_items: importCruceSummary.selectedLibro.map(p => ({ id: p.id, origen_tipo: p.origen_tipo })),
                banco_items: importCruceSummary.selectedBank.map(b => ({
                    origen_tipo: 'EXTRACTO',
                    documento: b.documento || null,
                    fecha: b.fecha || null,
                    fecha_ymd: b.fecha_ymd || null,
                    concepto: b.concepto_limpio || b.conceptoSugerido || b.descripcion || null,
                    descripcion: b.descripcion || null,
                    monto: Number(b.monto || 0)
                })),
                referencia_banco: importCruceSummary.selectedBank[0]?.documento || null,
                concepto_banco: importCruceSummary.selectedBank[0]?.descripcion || null,
                notas: 'Cruce agrupado manual desde importador de extracto'
            }, {
                headers: { 'X-Idempotency-Key': makeIdempotencyKey() }
            });
            addToast(res.data?.message || 'Cruce agrupado creado exitosamente', 'success');
            if (parsedExtract?.transacciones) {
                const updatedTx = parsedExtract.transacciones.map((t, idx) => (
                    consumedIdxs.has(idx) ? { ...t, procesado: true } : t
                ));
                setParsedExtract({ ...parsedExtract, transacciones: updatedTx });
            }
            setSelectedExtractIndices(prev => new Set([...prev].filter(i => !consumedIdxs.has(i))));
            setImportCruceExtractIndices(new Set());
            setImportCruceLibroKeys(new Set());
            fetchData({ preserveSelection: true });
        } catch (err) {
            addToast(err.response?.data?.message || 'Error al crear cruce agrupado', 'error');
        } finally {
            setSubmitting(false);
        }
    };

    // R4.2: Constructor de Cruce Agrupado desde workspace PENDIENTES
    const handleOpenCruceModal = () => {
        const validSelKeys = new Set(
            pendientes
                .filter(p => selectedPendingKeys.has(p.key) && !isPendingPostCutoff(p))
                .map(p => p.key)
        );
        setCruceLibroKeys(validSelKeys);
        setCruceBancoPendingKeys(new Set());
        setCruceBancoMode('EXTRACTO');
        const selItems = pendientes.filter(p => validSelKeys.has(p.key));
        const totalSel = round2(selItems.reduce((s, p) => s + Number(p.monto_display || p.monto || 0), 0));
        setCruceManualBanco({
            referencia_banco: '',
            concepto_banco: '',
            monto_banco: totalSel > 0 ? String(totalSel) : '',
            fecha_aplicado: fechaAplicadoInput || todayStr,
            notas: ''
        });
        setShowCruceModal(true);
    };

    const cruceModalSummary = useMemo(() => {
        const libroItems = pendientes.filter(p => cruceLibroKeys.has(p.key));
        const sumLibro = round2(libroItems.reduce((s, p) => s + Number(p.monto_display || p.monto || 0), 0));
        const dirsLibro = new Set(libroItems.map(p => getRowDirection(p)));
        let bancoItemsPayload = [];
        let sumBanco = 0;
        let allDirs = new Set(dirsLibro);
        if (cruceBancoMode === 'EXTRACTO') {
            const m = parseMoneyInput(cruceManualBanco.monto_banco);
            sumBanco = m;
            if (m > 0) {
                bancoItemsPayload = [{
                    origen_tipo: 'EXTRACTO',
                    documento: cruceManualBanco.referencia_banco.trim() || null,
                    fecha_ymd: cruceManualBanco.fecha_aplicado || todayStr,
                    concepto: cruceManualBanco.concepto_banco.trim() || 'MOVIMIENTO BANCARIO EXTRACTO',
                    monto: m
                }];
            }
        } else {
            const bancoPend = pendientes.filter(p => !isPendingPostCutoff(p) && cruceBancoPendingKeys.has(p.key) && !cruceLibroKeys.has(p.key));
            sumBanco = round2(bancoPend.reduce((s, p) => s + Number(p.monto_display || p.monto || 0), 0));
            bancoPend.forEach(p => allDirs.add(getRowDirection(p)));
            bancoItemsPayload = bancoPend.map(p => ({ id: p.id, origen_tipo: p.origen_tipo }));
        }
        let tipoCruce = null;
        if (libroItems.length >= 2 && bancoItemsPayload.length === 1) tipoCruce = 'N_A_1';
        else if (libroItems.length === 1 && bancoItemsPayload.length >= 2) tipoCruce = '1_A_N';
        else if (libroItems.length >= 2 && bancoItemsPayload.length >= 2) tipoCruce = 'N_A_M';
        const diff = round2(sumBanco - sumLibro);
        return {
            libroItems,
            bancoItemsPayload,
            sumLibro,
            sumBanco,
            diff,
            sameDirection: allDirs.size === 1,
            direccion: [...allDirs][0] || 'CARGO',
            tipoCruce,
            isValid: Boolean(tipoCruce) && allDirs.size === 1 && Math.abs(diff) <= 0.005
        };
    }, [pendientes, cruceLibroKeys, cruceBancoPendingKeys, cruceBancoMode, cruceManualBanco]);

    const handleSubmitCruceModal = async (e) => {
        e.preventDefault();
        if (submitting || !cruceModalSummary.isValid) return;
        setSubmitting(true);
        try {
            const res = await api.post('/bancos/conciliacion/cruces', {
                cuenta_bancaria_id: Number(selectedCuentaId),
                tipo_cruce: cruceModalSummary.tipoCruce,
                direccion: cruceModalSummary.direccion,
                fecha_aplicado: cruceManualBanco.fecha_aplicado || fechaAplicadoInput || todayStr,
                libro_items: cruceModalSummary.libroItems.map(p => ({ id: p.id, origen_tipo: p.origen_tipo })),
                banco_items: cruceModalSummary.bancoItemsPayload,
                referencia_banco: cruceManualBanco.referencia_banco.trim() || null,
                concepto_banco: cruceManualBanco.concepto_banco.trim() || null,
                notas: cruceManualBanco.notas.trim() || null
            }, {
                headers: { 'X-Idempotency-Key': makeIdempotencyKey() }
            });
            addToast(res.data?.message || 'Cruce agrupado registrado exitosamente', 'success');
            setShowCruceModal(false);
            setSelectedPendingKeys(new Set());
            fetchData({ preserveSelection: false });
        } catch (err) {
            addToast(err.response?.data?.message || 'Error al registrar cruce agrupado', 'error');
        } finally {
            setSubmitting(false);
        }
    };

    const handleOpenAssignModal = (row, index, overrides = null) => {
        setAssignTargetRow(row);
        setAssignTargetIndex(index !== undefined ? index : null);

        let ymdFecha = row?.fecha_ymd || todayStr;
        if (!row?.fecha_ymd && row?.fecha) {
            if (/^\d{4}-\d{2}-\d{2}$/.test(row.fecha)) {
                ymdFecha = row.fecha;
            } else if (row.fecha.includes('/')) {
                const parts = row.fecha.split('/');
                if (parts.length === 3) {
                    const d = parts[0].padStart(2, '0');
                    const m = parts[1].padStart(2, '0');
                    const y = parts[2].length === 2 ? `20${parts[2]}` : parts[2];
                    ymdFecha = `${y}-${m}-${d}`;
                }
            }
        }

        const effectiveTipo = overrides?.tipo || row?.tipo || 'CARGO';
        const rowMontoNum = Number(row?.monto || 0);
        const unconciliatedPendientes = pendientes.filter(p => !isPendingPostCutoff(p));
        const hasCompatiblePending = Boolean(row) && (
            (Array.isArray(row.candidatos_match) && row.candidatos_match.length > 0) ||
            unconciliatedPendientes.some(p => {
                const pDir = (p.origen_tipo === 'CK' || Number(p.cargo || 0) > 0) ? 'CARGO' : 'ABONO';
                const pMonto = Number(p.monto_display ?? p.monto ?? 0);
                return pDir === effectiveTipo && Math.abs(pMonto - rowMontoNum) < 0.01;
            })
        );
        const initialTab = overrides?.initialTab
            ? overrides.initialTab
            : (overrides?.es_transferencia_interna
                ? 'CREAR'
                : (row && (row.matchType === 'COINCIDENCIAS_MULTIPLES' || (!row.match && hasCompatiblePending))
                    ? 'VINCULAR'
                    : 'CREAR'));
        setAssignTab(initialTab);
        const isCargo = effectiveTipo === 'CARGO';
        const matchingOptions = tiposRemesasCuenta.filter(tr => {
            const cod = String(tr.codigo || tr.id || '').toUpperCase().trim();
            const desc = String(tr.descripcion || '').toUpperCase();
            if (isCargo) {
                return cod === 'NC' || cod === 'CH' || cod === '02' || desc.includes('CARGO') || desc.includes('CHEQUE') || desc.includes('DEBITO') || desc.includes('TRANSFER') || desc.includes('TRASLADO') || cod === 'TR' || cod === '04';
            }
            return cod === 'RM' || cod === 'NA' || cod === '01' || cod === '03' || desc.includes('ABONO') || desc.includes('REMESA') || desc.includes('CREDITO') || desc.includes('TRANSFER') || desc.includes('TRASLADO') || cod === 'TR' || cod === '04';
        });
        const fallbackCod = isCargo
            ? (matchingOptions.some(o => (o.codigo || o.id) === 'NC') ? 'NC' : (matchingOptions[0]?.codigo || matchingOptions[0]?.id || 'NC'))
            : (matchingOptions.some(o => (o.codigo || o.id) === 'RM') ? 'RM' : (matchingOptions[0]?.codigo || matchingOptions[0]?.id || 'RM'));
        const chosenCod = overrides?.tipo_remesa_codigo || row?.tipo_remesa_codigo || fallbackCod;
        const matchedRemesa = tiposRemesasCuenta.find(tr =>
            (overrides?.tipo_remesa_id && String(tr.id) === String(overrides.tipo_remesa_id)) ||
            (row?.tipo_remesa_id && String(tr.id) === String(row.tipo_remesa_id)) ||
            String(tr.codigo || tr.id || '').toUpperCase() === String(chosenCod).toUpperCase()
        );

        const baseConcepto = row?.concepto_limpio || row?.conceptoSugerido || row?.descripcion || '';
        const det = row?.transferencia_interna_detectada || null;
        const skipSuggestedEspejo = overrides?.usar_espejo_existente === false;
        const detectedFromText = detectCounterpartAccountFromText(baseConcepto, cuentas, selectedCuentaId);
        const suggestedCounterpartId = skipSuggestedEspejo
            ? (detectedFromText?.id ? String(detectedFromText.id) : (det?.tipo === 'NUMERO_CUENTA_INTERNA' && det?.cuenta_contraparte_id ? String(det.cuenta_contraparte_id) : ''))
            : (det?.cuenta_contraparte_id
                ? String(det.cuenta_contraparte_id)
                : (detectedFromText?.id ? String(detectedFromText.id) : ''));
        const hasEspejoId = !skipSuggestedEspejo && det?.tipo === 'ESPEJO_OTRA_CUENTA' && det?.movimiento_espejo_id;
        const isTransferSelected = overrides?.es_transferencia_interna !== undefined
            ? Boolean(overrides.es_transferencia_interna)
            : (isTransferRemesaCode(chosenCod) || Boolean(det?.cuenta_contraparte_id));
        const finalCod = overrides?.tipo_remesa_codigo
            ? overrides.tipo_remesa_codigo
            : (isTransferSelected && !isTransferRemesaCode(chosenCod)
                ? (matchingOptions.find(o => isTransferRemesaCode(o.codigo || o.id))?.codigo || chosenCod)
                : chosenCod);
        const finalRemesaMatch = tiposRemesasCuenta.find(tr =>
            String(tr.codigo || tr.id || '').toUpperCase() === String(finalCod).toUpperCase()
        ) || matchedRemesa;

        setAssignFormData({
            tipo: effectiveTipo,
            tipo_remesa_id: overrides?.tipo_remesa_id !== undefined ? overrides.tipo_remesa_id : (finalRemesaMatch?.id || row?.tipo_remesa_id || null),
            tipo_remesa_codigo: finalCod,
            fecha: ymdFecha,
            fecha_aplicado: ymdFecha || todayStr,
            documento: row?.documento || '',
            concepto: baseConcepto,
            cod_cta: row?.cod_cta || '',
            num_partida: row?.num_partida || '',
            monto: Number(row?.monto || 0),
            aplicar_inmediatamente: true,
            es_transferencia_interna: Boolean(isTransferSelected),
            empresa_contraparte_filter: '',
            cuenta_contraparte_id: suggestedCounterpartId,
            movimiento_espejo_id: hasEspejoId ? String(det.movimiento_espejo_id) : '',
            usar_espejo_existente: Boolean(hasEspejoId),
            documento_contraparte: '',
            codigo_transferencia: '',
            concepto_contraparte: '',
            cod_cta_contraparte: '',
            num_partida_contraparte: '',
            aplicar_contraparte: false,
            fecha_aplicado_contraparte: ymdFecha || todayStr
        });
        const rawRowDoc = String(row?.documento || '').trim();
        const docMatchesAnyPending = Boolean(rawRowDoc) && unconciliatedPendientes.some(p =>
            String(p.documento || '').toLowerCase().includes(rawRowDoc.toLowerCase()) ||
            String(p.concepto || '').toLowerCase().includes(rawRowDoc.toLowerCase())
        );
        setLinkSearchTerm(docMatchesAnyPending ? rawRowDoc : '');
        setShowAssignModal(true);
    };

    const handleOpenManualCreate = () => {
        setAssignTargetRow(null);
        setAssignTargetIndex(null);
        setAssignTab('CREAR');

        const cargoOptions = tiposRemesasCuenta.filter(tr => {
            const cod = String(tr.codigo || tr.id || '').toUpperCase().trim();
            const desc = String(tr.descripcion || '').toUpperCase();
            return cod === 'NC' || cod === 'CH' || cod === '02' || desc.includes('CARGO') || desc.includes('CHEQUE') || desc.includes('DEBITO') || desc.includes('TRANSFER') || desc.includes('TRASLADO') || cod === 'TR' || cod === '04';
        });
        const initialOption = cargoOptions.find(o => (o.codigo || o.id) === 'NC') || cargoOptions[0];
        const initialCod = initialOption?.codigo || initialOption?.id || 'NC';

        setAssignFormData({
            tipo: 'CARGO',
            tipo_remesa_id: initialOption?.id || null,
            tipo_remesa_codigo: initialCod,
            fecha: todayStr,
            fecha_aplicado: todayStr,
            documento: '',
            concepto: '',
            cod_cta: '',
            num_partida: '',
            monto: '',
            aplicar_inmediatamente: true,
            es_transferencia_interna: false,
            empresa_contraparte_filter: '',
            cuenta_contraparte_id: '',
            movimiento_espejo_id: '',
            usar_espejo_existente: false,
            documento_contraparte: '',
            codigo_transferencia: '',
            concepto_contraparte: '',
            cod_cta_contraparte: '',
            num_partida_contraparte: '',
            aplicar_contraparte: false,
            fecha_aplicado_contraparte: todayStr
        });
        setLinkSearchTerm('');
        setShowAssignModal(true);
    };

    const handleSaveAssignCreate = async (e) => {
        e?.preventDefault();
        if (submitting) return;
        if (!selectedCuentaId) {
            addToast('Selecciona una cuenta bancaria', 'warning');
            return;
        }
        if (Number(assignFormData.monto) <= 0) {
            addToast('El monto debe ser mayor a 0', 'warning');
            return;
        }

        const isInternalTransfer = isTransferRemesaCode(assignFormData.tipo_remesa_codigo) && Boolean(assignFormData.es_transferencia_interna);
        if (isInternalTransfer) {
            if (!assignFormData.cuenta_contraparte_id) {
                addToast(
                    assignFormData.tipo === 'CARGO'
                        ? 'Selecciona la cuenta destino para la transferencia interna'
                        : 'Selecciona la cuenta origen para la transferencia interna',
                    'warning'
                );
                return;
            }
            if (String(assignFormData.cuenta_contraparte_id) === String(selectedCuentaId)) {
                addToast('La cuenta origen y la cuenta destino no pueden ser la misma', 'warning');
                return;
            }
        }

        setSubmitting(true);
        try {
            let res;
            if (isInternalTransfer) {
                const detMirror = assignTargetRow?.transferencia_interna_detectada;
                const mirrorMontoVal = Number(detMirror?.movimiento_espejo_monto ?? assignTargetRow?.monto ?? 0);
                const useMirror = Boolean(
                    assignFormData.usar_espejo_existente &&
                    assignFormData.movimiento_espejo_id &&
                    detMirror?.tipo === 'ESPEJO_OTRA_CUENTA' &&
                    String(assignFormData.cuenta_contraparte_id) === String(detMirror?.cuenta_contraparte_id || '') &&
                    Math.abs(mirrorMontoVal - Number(assignFormData.monto || 0)) < 0.01 &&
                    (!assignTargetRow?.tipo || String(assignFormData.tipo || '').toUpperCase() === String(assignTargetRow.tipo).toUpperCase())
                );
                const payload = useMirror
                    ? {
                        modo: 'CREAR_Y_VINCULAR_ESPEJO',
                        cuenta_bancaria_id: Number(selectedCuentaId),
                        movimiento_contraparte_id: Number(assignFormData.movimiento_espejo_id),
                        direccion_actual: assignFormData.tipo,
                        fecha: assignFormData.fecha,
                        fecha_aplicado: assignFormData.aplicar_inmediatamente ? (assignFormData.fecha_aplicado || assignFormData.fecha || todayStr) : null,
                        documento: assignFormData.documento || '',
                        concepto: assignFormData.concepto || '',
                        monto: Number(assignFormData.monto),
                        cod_cta: assignFormData.cod_cta || null,
                        num_partida: assignFormData.num_partida || null,
                        aplicar_inmediatamente: Boolean(assignFormData.aplicar_inmediatamente)
                    }
                    : {
                        modo: 'CREAR_PAR_COMPLETO',
                        cuenta_bancaria_id: Number(selectedCuentaId),
                        cuenta_contraparte_id: Number(assignFormData.cuenta_contraparte_id),
                        direccion_actual: assignFormData.tipo,
                        fecha: assignFormData.fecha,
                        fecha_aplicado: assignFormData.aplicar_inmediatamente ? (assignFormData.fecha_aplicado || assignFormData.fecha || todayStr) : null,
                        fecha_aplicado_contraparte: assignFormData.aplicar_contraparte
                            ? (assignFormData.fecha_aplicado_contraparte || assignFormData.fecha_aplicado || assignFormData.fecha || todayStr)
                            : null,
                        documento: assignFormData.documento || '',
                        documento_contraparte: assignFormData.documento_contraparte || '',
                        codigo_transferencia: assignFormData.codigo_transferencia || '',
                        concepto: assignFormData.concepto || '',
                        concepto_contraparte: assignFormData.concepto_contraparte || '',
                        monto: Number(assignFormData.monto),
                        cod_cta: assignFormData.cod_cta || null,
                        cod_cta_contraparte: assignFormData.cod_cta_contraparte || undefined,
                        num_partida: assignFormData.num_partida || null,
                        num_partida_contraparte: assignFormData.num_partida_contraparte || undefined,
                        aplicar_inmediatamente: Boolean(assignFormData.aplicar_inmediatamente),
                        aplicar_contraparte: Boolean(assignFormData.aplicar_contraparte)
                    };
                res = await api.post('/bancos/conciliacion/vincular-transferencia-interna', payload, {
                    headers: { 'X-Idempotency-Key': makeIdempotencyKey() }
                });
                addToast(res.data?.message || 'Transferencia interna registrada exitosamente', 'success');
            } else {
                res = await api.post('/bancos/conciliacion/crear-y-aplicar', {
                    cuenta_bancaria_id: selectedCuentaId,
                    ...assignFormData,
                    concepto_limpio: assignFormData.concepto || null,
                    tipo_remesa_id: assignFormData.tipo_remesa_id || null,
                    cod_cta: assignFormData.cod_cta || null,
                    num_partida: assignFormData.num_partida || null
                }, {
                    headers: { 'X-Idempotency-Key': makeIdempotencyKey() }
                });
                addToast(res.data.message || 'Movimiento procesado y guardado', 'success');
            }

            if (parsedExtract && assignTargetIndex !== null) {
                const updatedTx = [...parsedExtract.transacciones];
                const cpAcc = isInternalTransfer
                    ? cuentas.find(c => String(c.id) === String(assignFormData.cuenta_contraparte_id))
                    : null;
                const localCreatedId = isInternalTransfer
                    ? (res.data?.movimiento_id || (assignFormData.tipo === 'CARGO' ? res.data?.debit_id : res.data?.credit_id))
                    : res.data.id;
                updatedTx[assignTargetIndex] = {
                    ...updatedTx[assignTargetIndex],
                    procesado: true,
                    concepto_limpio: assignFormData.concepto,
                    tipo_remesa_id: assignFormData.tipo_remesa_id || null,
                    tipo_remesa_codigo: assignFormData.tipo_remesa_codigo,
                    cod_cta: assignFormData.cod_cta || null,
                    num_partida: assignFormData.num_partida || null,
                    ...(isInternalTransfer ? {
                        transferencia_interna_detectada: {
                            tipo: 'VINCULADA',
                            transfer_group_id: res.data?.transfer_group_id || null,
                            cuenta_contraparte_id: cpAcc ? Number(cpAcc.id) : Number(assignFormData.cuenta_contraparte_id),
                            banco_nombre: cpAcc?.banco_nombre || '',
                            numero_cuenta: cpAcc?.numero || '',
                            empresa_nombre: cpAcc?.empresa_nombre || '',
                            motivo: `Vinculada (${res.data?.transfer_group_id || 'TFB'}) con ${cpAcc?.banco_nombre || ''} #${cpAcc?.numero || ''}`.trim()
                        }
                    } : {}),
                    match: {
                        id: localCreatedId,
                        origen_tipo: 'MOV',
                        documento: assignFormData.documento,
                        concepto: assignFormData.concepto,
                        monto: assignFormData.monto,
                        fecha: assignFormData.fecha
                    }
                };
                setParsedExtract({ ...parsedExtract, transacciones: updatedTx });
                setSelectedExtractIndices(prev => {
                    const next = new Set(prev);
                    next.delete(assignTargetIndex);
                    return next;
                });
            }

            setShowAssignModal(false);
            fetchData({ preserveSelection: true });
        } catch (err) {
            addToast(err.response?.data?.message || 'Error al registrar movimiento', 'error');
        } finally {
            setSubmitting(false);
        }
    };

    const handleSaveAssignLink = async (pendingItem) => {
        if (submitting) return;
        if (!pendingItem) {
            addToast('Selecciona un documento pendiente para vincular', 'warning');
            return;
        }
        const pendingDir = (pendingItem.origen_tipo === 'CK' || Number(pendingItem.cargo || 0) > 0) ? 'CARGO' : 'ABONO';
        const targetDir = String(assignFormData.tipo || 'CARGO').toUpperCase();
        if (pendingDir !== targetDir) {
            addToast('La dirección (CARGO/ABONO) del pendiente no coincide con el movimiento a vincular.', 'warning');
            return;
        }
        const pendingMonto = Number(pendingItem.monto_display || pendingItem.monto || 0);
        const targetMonto = Number(assignFormData.monto || 0);
        if (Math.abs(pendingMonto - targetMonto) >= 0.01) {
            addToast(`Los montos no coinciden ($${formatMoney(targetMonto)} vs $${formatMoney(pendingMonto)}). Solo se permite vincular pendientes del mismo monto exacto.`, 'warning');
            return;
        }
        setSubmitting(true);
        try {
            const res = await api.post('/bancos/conciliacion/aplicar', {
                cuenta_bancaria_id: selectedCuentaId,
                items: [{
                    id: pendingItem.id,
                    origen_tipo: pendingItem.origen_tipo,
                    fecha_aplicado: assignFormData.fecha_aplicado || assignFormData.fecha || todayStr
                }],
                fecha_aplicado: assignFormData.fecha_aplicado || assignFormData.fecha || todayStr,
                accion: 'CONCILIAR'
            }, {
                headers: { 'X-Idempotency-Key': makeIdempotencyKey() }
            });
            addToast(res.data.message || 'Documento vinculado y conciliado exitosamente', 'success');

            if (parsedExtract && assignTargetIndex !== null) {
                const linkedKey = `${pendingItem.origen_tipo}_${pendingItem.id}`;
                const clearedIndices = [];
                const updatedTx = parsedExtract.transacciones.map((txRow, i) => {
                    if (i === assignTargetIndex) {
                        return {
                            ...txRow,
                            procesado: true,
                            matchType: 'SELECCIONADO_MANUAL',
                            match: {
                                id: pendingItem.id,
                                origen_tipo: pendingItem.origen_tipo,
                                documento: pendingItem.documento,
                                concepto: pendingItem.concepto,
                                beneficiario: pendingItem.beneficiario,
                                monto: Number(pendingItem.monto_display ?? pendingItem.monto ?? 0),
                                fecha: pendingItem.fecha_display
                            }
                        };
                    }
                    if (!txRow.procesado && txRow.match && `${txRow.match.origen_tipo}_${txRow.match.id}` === linkedKey) {
                        clearedIndices.push(i);
                        return {
                            ...txRow,
                            match: null,
                            matchType: Array.isArray(txRow.candidatos_match) && txRow.candidatos_match.length >= 2
                                ? 'COINCIDENCIAS_MULTIPLES'
                                : 'NINGUNO'
                        };
                    }
                    return txRow;
                });
                setParsedExtract({ ...parsedExtract, transacciones: updatedTx });
                setSelectedExtractIndices(prev => {
                    const next = new Set(prev);
                    next.delete(assignTargetIndex);
                    clearedIndices.forEach(ci => next.delete(ci));
                    return next;
                });
            }

            setShowAssignModal(false);
            fetchData({ preserveSelection: true });
        } catch (err) {
            addToast(err.response?.data?.message || 'Error al vincular documento', 'error');
        } finally {
            setSubmitting(false);
        }
    };

    // Procesar masivamente en UNA SOLA transacción atómica (coincidencias + nuevos)
    const handleBulkCreateAndApplyExtract = async () => {
        if (submitting || !parsedExtract || !parsedExtract.transacciones) return;
        const selectedItems = parsedExtract.transacciones
            .map((t, idx) => ({ ...t, originalIndex: idx }))
            .filter(t => selectedExtractIndices.has(t.originalIndex) && !t.procesado && !t.es_duplicado_probable);

        if (selectedItems.length === 0) {
            addToast('Selecciona al menos un movimiento válido del extracto para procesar', 'warning');
            return;
        }

        const withMatch = selectedItems.filter(t => t.match && t.matchType !== 'ALERTA_DIFERENCIA_MONTO');
        const withUnresolvedMulti = selectedItems.filter(t => t.matchType === 'COINCIDENCIAS_MULTIPLES' && !t.match);
        const withoutMatch = selectedItems.filter(t => !t.match && t.matchType !== 'COINCIDENCIAS_MULTIPLES');
        const withDiffAlert = selectedItems.filter(t => t.matchType === 'ALERTA_DIFERENCIA_MONTO');

        if (withDiffAlert.length > 0) {
            addToast(`Hay ${withDiffAlert.length} fila(s) con alerta de diferencia de monto. Revíselas con "Asignar" antes de procesar el lote.`, 'warning');
            return;
        }
        if (withUnresolvedMulti.length > 0) {
            addToast(`Hay ${withUnresolvedMulti.length} fila(s) con múltiples coincidencias pendientes sin seleccionar. Elija el pendiente correspondiente en la fila antes de procesar.`, 'warning');
            return;
        }
        const matchKeysSet = new Set(withMatch.map(t => `${t.match.origen_tipo}_${t.match.id}`));
        if (matchKeysSet.size !== withMatch.length) {
            addToast('Dos o más filas seleccionadas apuntan al mismo documento pendiente. Ajuste la selección para mantener cruce 1-a-1.', 'warning');
            return;
        }

        const newTransfersUnilateral = withoutMatch.filter(t => isTransferRemesaCode(t.tipo_remesa_codigo));
        if (newTransfersUnilateral.length > 0) {
            addToast(
                `Hay ${newTransfersUnilateral.length} transferencia(s) nueva(s) sin vincular. Use "Crear Transf.", "Nueva Transf." o "Destino / Ref" en cada una para registrar ambas cuentas (origen y destino).`,
                'warning'
            );
            return;
        }

        const manualConfirmItems = selectedItems.filter(
            t => t.matchType === 'SUGERIDO_MONTO_UNICO' || Boolean(t.alerta_conciliado_similar)
        );
        const manualConfirmNote = manualConfirmItems.length > 0
            ? ` Atención: incluye ${manualConfirmItems.length} fila(s) marcada(s) manualmente con sugerencia o alerta de conciliado similar.`
            : '';
        const ok = await confirm(
            `¿Deseas procesar atómicamente ${selectedItems.length} movimientos seleccionados? ` +
            `(${withMatch.length} coincidencias existentes y ${withoutMatch.length} nuevos a crear)${manualConfirmNote}`
        );
        if (!ok) return;

        setSubmitting(true);
        try {
            const res = await api.post('/bancos/conciliacion/crear-masivo-y-aplicar', {
                cuenta_bancaria_id: selectedCuentaId,
                fecha_aplicado_general: fechaAplicadoInput || todayStr,
                aplicar_inmediatamente: true,
                omitir_duplicados: true,
                file_hash: parsedExtract.file_hash,
                archivo_nombre: importFileName || null,
                banco_formato: parsedExtract.banco_formato || importBank,
                saldo_final_extracto: parsedExtract.resumen_extracto?.balance_chain?.saldo_final_extracto ?? null,
                coincidencias_a_aplicar: withMatch.map(t => ({
                    id: t.match.id,
                    origen_tipo: t.match.origen_tipo,
                    fecha_aplicado: t.fecha_ymd || fechaAplicadoInput || todayStr
                })),
                items: withoutMatch.map(t => ({
                    ...t,
                    tipo_remesa_id: t.tipo_remesa_id || null,
                    tipo_remesa_codigo: t.tipo_remesa_codigo || (t.tipo === 'CARGO' ? 'NC' : 'RM'),
                    cod_cta: t.cod_cta || null,
                    num_partida: t.num_partida || null,
                    concepto_limpio: t.concepto_limpio || t.conceptoSugerido || t.descripcion || '',
                    fecha_aplicado: t.fecha_ymd || fechaAplicadoInput || todayStr
                }))
            }, {
                headers: { 'X-Idempotency-Key': makeIdempotencyKey() }
            });

            const processedIdxSet = new Set(selectedItems.map(t => t.originalIndex));
            const updatedTx = parsedExtract.transacciones.map((rowTx, i) => (
                processedIdxSet.has(i) ? { ...rowTx, procesado: true } : rowTx
            ));
            const remainingPending = updatedTx.filter(t => !t.procesado && !t.es_duplicado_probable);
            if (remainingPending.length > 0) {
                setParsedExtract({ ...parsedExtract, transacciones: updatedTx });
                setSelectedExtractIndices(prev => new Set([...prev].filter(i => !processedIdxSet.has(i))));
                addToast(`Se procesaron ${selectedItems.length} movimiento(s). Quedan ${remainingPending.length} fila(s) pendientes de seleccionar/confirmar la transacción correcta.`, 'info');
                fetchData({ preserveSelection: true });
            } else {
                addToast(res.data?.message || `Se procesaron ${selectedItems.length} movimientos exitosamente`, 'success');
                setShowImportModal(false);
                setParsedExtract(null);
                setImportRawText('');
                setImportFileName('');
                setImportFiles([]);
                setImportMode('TEXT');
                setSelectedExtractIndices(new Set());
                setImportCruceExtractIndices(new Set());
                setImportCruceLibroKeys(new Set());
                setAppliedSugerenciaIdxs(new Set());
                fetchData({ preserveSelection: false });
            }
        } catch (err) {
            addToast(err.response?.data?.message || 'Error al procesar movimientos seleccionados', 'error');
        } finally {
            setSubmitting(false);
        }
    };

    const linkablePendientes = useMemo(() => {
        const blockedKeys = new Set();
        for (const m of movimientosConciliados) {
            if (m?.id && m?.origen_tipo) {
                blockedKeys.add(`${m.origen_tipo}_${m.id}`);
            }
        }
        if (Array.isArray(parsedExtract?.transacciones)) {
            for (const rowTx of parsedExtract.transacciones) {
                if (rowTx?.procesado && rowTx?.match?.id && rowTx?.match?.origen_tipo && !rowTx.es_duplicado_probable) {
                    blockedKeys.add(`${rowTx.match.origen_tipo}_${rowTx.match.id}`);
                }
            }
        }
        const list = [];
        const seenKeys = new Set();
        for (const p of pendientes) {
            if (isPendingPostCutoff(p)) continue;
            const key = p.key || `${p.origen_tipo}_${p.id}`;
            if (seenKeys.has(key) || blockedKeys.has(key)) continue;
            seenKeys.add(key);
            list.push(p);
        }
        // Incorporar candidatos del backend que puedan estar fuera del filtro de corte "Hasta" de la vista principal
        const extraCandidates = [];
        if (Array.isArray(assignTargetRow?.candidatos_match)) {
            extraCandidates.push(...assignTargetRow.candidatos_match);
        }
        if (assignTargetRow?.match && !assignTargetRow.match.ya_conciliado && assignTargetRow.match.id) {
            extraCandidates.push(assignTargetRow.match);
        }
        const rowDir = String(assignTargetRow?.tipo || assignFormData.tipo || 'CARGO').toUpperCase();
        for (const cand of extraCandidates) {
            if (!cand?.id || !cand?.origen_tipo) continue;
            const key = `${cand.origen_tipo}_${cand.id}`;
            if (seenKeys.has(key) || blockedKeys.has(key)) continue;
            seenKeys.add(key);
            const isCargo = cand.origen_tipo === 'CK' || rowDir === 'CARGO';
            const montoNum = Number(cand.monto || 0);
            list.push({
                id: cand.id,
                key,
                origen_tipo: cand.origen_tipo,
                tipo: cand.origen_tipo === 'CK' ? 'CH' : (isCargo ? 'NC' : 'RM'),
                documento: cand.documento || '',
                concepto: cand.concepto || '',
                beneficiario: cand.beneficiario || '',
                fecha_display: cand.fecha || '',
                fecha_ymd: cand.fecha_ymd || '',
                monto: montoNum,
                monto_display: montoNum,
                cargo: isCargo ? montoNum : 0,
                abono: isCargo ? 0 : montoNum
            });
        }
        return list;
    }, [pendientes, assignTargetRow, assignFormData.tipo, parsedExtract, movimientosConciliados]);

    const compatiblePendientesCountForLink = useMemo(() => {
        const targetMonto = Number(assignFormData.monto || 0);
        const targetDir = String(assignFormData.tipo || 'CARGO').toUpperCase();
        return linkablePendientes.filter(p => {
            const pDir = (p.origen_tipo === 'CK' || Number(p.cargo || 0) > 0) ? 'CARGO' : 'ABONO';
            const pMonto = Number(p.monto_display ?? p.monto ?? 0);
            return pDir === targetDir && Math.abs(pMonto - targetMonto) < 0.01;
        }).length;
    }, [linkablePendientes, assignFormData.monto, assignFormData.tipo]);

    const filteredPendientesForLink = useMemo(() => {
        const targetMonto = Number(assignFormData.monto || 0);
        const targetDir = String(assignFormData.tipo || 'CARGO').toUpperCase();
        const targetYmd = assignFormData.fecha || '';
        const targetMs = targetYmd ? new Date(`${targetYmd}T12:00:00Z`).getTime() : NaN;
        const base = !linkSearchTerm
            ? [...linkablePendientes]
            : linkablePendientes.filter(p => {
                const q = linkSearchTerm.toLowerCase();
                return String(p.documento || '').toLowerCase().includes(q) ||
                    String(p.concepto || '').toLowerCase().includes(q) ||
                    String(p.beneficiario || '').toLowerCase().includes(q) ||
                    String(p.fecha_display || '').includes(q) ||
                    matchesMontoQuery(p.monto_display ?? p.monto, q);
            });
        return base.sort((a, b) => {
            const aDir = (a.origen_tipo === 'CK' || Number(a.cargo || 0) > 0) ? 'CARGO' : 'ABONO';
            const bDir = (b.origen_tipo === 'CK' || Number(b.cargo || 0) > 0) ? 'CARGO' : 'ABONO';
            const aExact = aDir === targetDir && Math.abs(Number(a.monto_display ?? a.monto ?? 0) - targetMonto) < 0.01 ? 1 : 0;
            const bExact = bDir === targetDir && Math.abs(Number(b.monto_display ?? b.monto ?? 0) - targetMonto) < 0.01 ? 1 : 0;
            if (bExact !== aExact) return bExact - aExact;
            if (aExact === 1 && Number.isFinite(targetMs)) {
                const aYmd = a.fecha_ymd || '';
                const bYmd = b.fecha_ymd || '';
                const aDiff = aYmd ? Math.abs(new Date(`${aYmd}T12:00:00Z`).getTime() - targetMs) : Number.MAX_SAFE_INTEGER;
                const bDiff = bYmd ? Math.abs(new Date(`${bYmd}T12:00:00Z`).getTime() - targetMs) : Number.MAX_SAFE_INTEGER;
                if (aDiff !== bDiff) return aDiff - bDiff;
                const aBefore = aYmd && aYmd <= targetYmd ? 0 : 1;
                const bBefore = bYmd && bYmd <= targetYmd ? 0 : 1;
                if (aBefore !== bBefore) return aBefore - bBefore;
            }
            return 0;
        });
    }, [linkablePendientes, linkSearchTerm, assignFormData.monto, assignFormData.tipo, assignFormData.fecha]);

    const editTipoRemesaOptions = useMemo(() => {
        if (!selectedItem || selectedItem.origen_tipo === 'CK') return [];
        const baseList = tiposRemesasCuenta.length > 0
            ? tiposRemesasCuenta
            : [
                { id: '', codigo: 'RM', descripcion: 'REMESA DIARIA' },
                { id: '', codigo: 'NA', descripcion: 'NOTA DE ABONO' },
                { id: '', codigo: 'NC', descripcion: 'NOTA DE CARGO' },
                { id: '', codigo: 'TR', descripcion: 'TRANSFERENCIA' }
            ];
        return buildCanonicalTipoRemesaOptions(
            baseList,
            editFormData.tipo_remesa_id || selectedItem.tipo_remesa_id,
            editFormData.tipo_remesa_codigo || selectedItem.tipo
        );
    }, [tiposRemesasCuenta, selectedItem, editFormData.tipo_remesa_id, editFormData.tipo_remesa_codigo]);

    const handleOpenEdit = (item) => {
        setSelectedItem(item);
        const itemDirection = getRowDirection(item);
        const itemCod = String(item.tipo || '').trim().toUpperCase();
        const matchedTr = tiposRemesasCuenta.find(tr =>
            (item.tipo_remesa_id && String(tr.id) === String(item.tipo_remesa_id)) ||
            (itemCod && String(tr.codigo || '').trim().toUpperCase() === itemCod)
        );
        const initialFechaAplicado = item.fecha_aplicado_ymd || (item.fecha_aplicado ? String(item.fecha_aplicado).split('T')[0] : '');
        setEditFormData({
            documento: item.documento || '',
            concepto: item.concepto || '',
            fecha: item.fecha_ymd || (item.fecha ? String(item.fecha).split('T')[0] : ''),
            fecha_aplicado: initialFechaAplicado,
            originalFechaAplicado: initialFechaAplicado,
            monto: item.monto_display || item.monto || 0,
            tipo_remesa_id: item.tipo_remesa_id ? String(item.tipo_remesa_id) : (matchedTr?.id ? String(matchedTr.id) : ''),
            tipo_remesa_codigo: matchedTr?.codigo || itemCod || (itemDirection === 'CARGO' ? 'NC' : 'RM'),
            tipo: itemDirection,
            originalTipo: itemDirection,
            num_partida: item.num_partida || '',
            cod_cta: item.cod_cta || '',
            version: item.version
        });
        setShowEditModal(true);
    };

    const handleSaveEdit = async (e) => {
        e.preventDefault();
        if (submitting || !selectedItem) return;
        const isMov = selectedItem.origen_tipo !== 'CK';
        const directionChanged = isMov && editFormData.tipo !== editFormData.originalTipo;
        if (directionChanged && !permFlags.can_edit_monto) {
            addToast('No tienes autorización para cambiar la dirección (Cargo/Abono) de un movimiento.', 'error');
            return;
        }
        setSubmitting(true);
        try {
            const payload = {
                documento: editFormData.documento,
                concepto: editFormData.concepto,
                fecha: editFormData.fecha,
                num_partida: editFormData.num_partida,
                version: editFormData.version,
                origen_tipo: selectedItem.origen_tipo
            };
            if (!selectedItem.cruce_id && editFormData.fecha_aplicado !== editFormData.originalFechaAplicado) {
                payload.fecha_aplicado = editFormData.fecha_aplicado ? editFormData.fecha_aplicado : null;
            }
            if (isMov) {
                payload.tipo_remesa_id = editFormData.tipo_remesa_id ? Number(editFormData.tipo_remesa_id) : null;
                payload.tipo_remesa_codigo = editFormData.tipo_remesa_codigo || null;
                payload.tipo = editFormData.tipo;
                payload.cod_cta = editFormData.cod_cta;
            }
            if (permFlags.can_edit_monto) {
                payload.monto = editFormData.monto;
            }
            await api.put(`/bancos/conciliacion/movimiento/${selectedItem.id}`, payload);
            addToast('Registro actualizado exitosamente', 'success');
            setShowEditModal(false);
            fetchData({ preserveSelection: true });
        } catch (err) {
            addToast(err.response?.data?.message || 'Error al actualizar', 'error');
        } finally {
            setSubmitting(false);
        }
    };

    const downloadExcelSheet = async (rows, sheetName, fileName) => {
        const { XLSX } = await loadXlsx();
        const ws = XLSX.utils.json_to_sheet(sanitizeSpreadsheetRows(rows));
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, sheetName);
        XLSX.writeFile(wb, fileName);
        addToast('Archivo Excel descargado', 'success');
    };

    const exportToExcel = async () => {
        const cuentaNom = cuentaInfo ? `${cuentaInfo.banco_nombre}_${cuentaInfo.numero}` : 'Conciliacion';
        if (activeTab === 'CONTROL_PAGOS') {
            if (filteredSugerenciasCP.length === 0) return;
            const formatted = filteredSugerenciasCP.map(s => ({
                'Fecha Pago': s.fecha_pago_display || s.fecha_pago || '',
                'Tipo': s.tipo_operacion || '',
                'Método': s.metodo_pago || '',
                'Descripción': s.descripcion_ref || '',
                'Ubicación': s.ubicacion || '',
                'Beneficiario': s.beneficiario || '',
                'Referencia': s.referencia_doc || '',
                'Monto': Number(s.monto || 0)
            }));
            await downloadExcelSheet(formatted, 'CONTROL_PAGOS', `Conciliacion_ControlPagos_${cuentaNom}_${hasta}.xlsx`);
            return;
        }

        if (activeTab === 'TRANSFERENCIAS') {
            if (filteredTransferenciasVinculadas.length === 0) return;
            const formatted = filteredTransferenciasVinculadas.map(t => ({
                'Correlativo': t.transfer_group_id || '',
                'Fecha': t.fecha_display || '',
                'Dirección': t.direccion || '',
                'Documento': t.documento || '',
                'Concepto': t.concepto || '',
                'Cuenta Contraparte': t.transfer_contraparte ? `${t.transfer_contraparte.banco_nombre} #${t.transfer_contraparte.numero_cuenta} (${t.transfer_contraparte.empresa_nombre})` : '',
                'Tipo': t.transfer_contraparte?.intercompany ? 'Inter-Empresa' : 'Misma Empresa',
                'Simetría': t.estado_simetria || '',
                'Monto': Number(t.monto || 0)
            }));
            await downloadExcelSheet(formatted, 'TRANSFERENCIAS', `Conciliacion_Transferencias_${cuentaNom}_${hasta}.xlsx`);
            return;
        }

        if (activeTab === 'CRUCES') {
            if (filteredCruces.length === 0) return;
            const formatted = filteredCruces.map(c => ({
                'Cruce #': c.id,
                'Tipo': formatCruceTipoLabel(c.tipo_cruce),
                'Dirección': c.direccion || '',
                'Fecha Aplicado': c.fecha_aplicado_display || c.fecha_aplicado_ymd || '',
                'Referencia Banco': c.referencia_banco || '',
                'Concepto Banco': c.concepto_banco || '',
                'Monto Total': Number(c.monto_total || 0),
                'Notas': c.notas || ''
            }));
            await downloadExcelSheet(formatted, 'CRUCES', `Conciliacion_Cruces_${cuentaNom}_${hasta}.xlsx`);
            return;
        }

        const dataToExport = activeTab === 'MOVIMIENTOS' ? filteredMovimientos : filteredPendientes;
        if (dataToExport.length === 0) return;

        const formatted = dataToExport.map(r => {
            const esCargo = r.origen_tipo === 'CK' || Number(r.cargo || 0) > 0;
            const amt = Number(r.monto_display || 0);
            return {
                'Fecha': r.fecha_display || '',
                'Tipo': r.tipo || '',
                'Documento': r.documento || '',
                'Concepto': r.concepto || '',
                'Beneficiario': r.beneficiario || '',
                'Cargo ($)': esCargo ? amt : 0,
                'Abono ($)': !esCargo ? amt : 0,
                'Fecha Aplicado': r.fecha_aplicado_display || (activeTab === 'MOVIMIENTOS' ? 'Sí' : 'Pendiente')
            };
        });

        await downloadExcelSheet(formatted, activeTab, `Conciliacion_${cuentaNom}_${hasta}.xlsx`);
    };

    const exportToPDF = async () => {
        const cuentaNom = cuentaInfo ? `${cuentaInfo.banco_nombre}_${cuentaInfo.numero}` : 'Conciliacion';
        const { jsPDF, autoTable } = await loadJsPdf();
        const doc = new jsPDF({
            orientation: 'landscape',
            unit: 'mm',
            format: 'letter'
        });

        if (activeTab === 'CONTROL_PAGOS') {
            if (filteredSugerenciasCP.length === 0) return;
            const title = 'Conciliación Bancaria - Sugerencias de Control de Pagos';
            doc.setFontSize(14);
            doc.text(title, 14, 15);
            doc.setFontSize(9);
            const sub = `Cuenta: ${cuentaInfo?.banco_nombre || ''} - ${cuentaInfo?.numero || ''} | Corte: ${hasta}`;
            doc.text(sub, 14, 22);

            const totalCP = filteredSugerenciasCP.reduce((acc, s) => acc + Number(s.monto || 0), 0);
            autoTable(doc, {
                head: [['FECHA PAGO', 'TIPO / MÉTODO', 'DESCRIPCIÓN', 'BENEFICIARIO', 'REFERENCIA', 'MONTO ($)']],
                body: filteredSugerenciasCP.map(s => [
                    s.fecha_pago_display || s.fecha_pago || '',
                    `${s.tipo_operacion || ''} · ${s.metodo_pago || ''}`,
                    s.descripcion_ref || '',
                    s.beneficiario || '-',
                    s.referencia_doc || '-',
                    `$${formatMoney(s.monto)}`
                ]),
                startY: 28,
                theme: 'striped',
                styles: { fontSize: 8, cellPadding: 2 },
                headStyles: { fillColor: [37, 99, 235], textColor: [255, 255, 255] },
                foot: [[
                    { content: `TOTAL (${filteredSugerenciasCP.length} registros):`, colSpan: 5, styles: { halign: 'right', fontStyle: 'bold' } },
                    { content: `$${formatMoney(totalCP)}`, styles: { halign: 'right', fontStyle: 'bold' } }
                ]],
                didDrawPage: (data) => {
                    const pageCount = doc.internal.getNumberOfPages();
                    doc.setFontSize(8);
                    doc.setTextColor(148, 163, 184);
                    doc.text(`Página ${data.pageNumber} de ${pageCount}`, doc.internal.pageSize.width - 14, doc.internal.pageSize.height - 8, { align: 'right' });
                    doc.text('SIPE Admin - Reporte de Conciliación Bancaria', 14, doc.internal.pageSize.height - 8);
                }
            });
            setPreviewPdfBlob(doc.output('blob'));
            setPreviewTotalPages(doc.internal.getNumberOfPages());
            setPreviewTitle(title);
            setPreviewSubtitle(sub);
            setPreviewFileName(`Conciliacion_ControlPagos_${cuentaNom}_${hasta}.pdf`);
            setShowPdfPreview(true);
            return;
        }

        if (activeTab === 'TRANSFERENCIAS') {
            if (filteredTransferenciasVinculadas.length === 0) return;
            const title = 'Conciliación Bancaria - Transferencias Internas';
            doc.setFontSize(14);
            doc.text(title, 14, 15);
            doc.setFontSize(9);
            const sub = `Cuenta: ${cuentaInfo?.banco_nombre || ''} - ${cuentaInfo?.numero || ''} | Corte: ${hasta}`;
            doc.text(sub, 14, 22);

            const totalTransf = filteredTransferenciasVinculadas.reduce((acc, t) => acc + Number(t.monto || 0), 0);
            autoTable(doc, {
                head: [['CORRELATIVO', 'FECHA', 'DIR', 'CONTRAPARTE', 'SIMETRÍA', 'MONTO ($)']],
                body: filteredTransferenciasVinculadas.map(t => [
                    t.transfer_group_id || '',
                    t.fecha_display || '',
                    t.direccion || '',
                    t.transfer_contraparte ? `${t.transfer_contraparte.banco_nombre} #${t.transfer_contraparte.numero_cuenta} (${t.transfer_contraparte.empresa_nombre})` : '-',
                    t.estado_simetria || '',
                    `$${formatMoney(t.monto)}`
                ]),
                startY: 28,
                theme: 'striped',
                styles: { fontSize: 8, cellPadding: 2 },
                headStyles: { fillColor: [37, 99, 235], textColor: [255, 255, 255] },
                foot: [[
                    { content: `TOTAL (${filteredTransferenciasVinculadas.length} transferencias):`, colSpan: 5, styles: { halign: 'right', fontStyle: 'bold' } },
                    { content: `$${formatMoney(totalTransf)}`, styles: { halign: 'right', fontStyle: 'bold' } }
                ]],
                didDrawPage: (data) => {
                    const pageCount = doc.internal.getNumberOfPages();
                    doc.setFontSize(8);
                    doc.setTextColor(148, 163, 184);
                    doc.text(`Página ${data.pageNumber} de ${pageCount}`, doc.internal.pageSize.width - 14, doc.internal.pageSize.height - 8, { align: 'right' });
                    doc.text('SIPE Admin - Reporte de Conciliación Bancaria', 14, doc.internal.pageSize.height - 8);
                }
            });
            setPreviewPdfBlob(doc.output('blob'));
            setPreviewTotalPages(doc.internal.getNumberOfPages());
            setPreviewTitle(title);
            setPreviewSubtitle(sub);
            setPreviewFileName(`Conciliacion_Transferencias_${cuentaNom}_${hasta}.pdf`);
            setShowPdfPreview(true);
            return;
        }

        if (activeTab === 'CRUCES') {
            if (filteredCruces.length === 0) return;
            const title = 'Conciliación Bancaria - Cruces Agrupados Activos';
            doc.setFontSize(14);
            doc.text(title, 14, 15);
            doc.setFontSize(9);
            const sub = `Cuenta: ${cuentaInfo?.banco_nombre || ''} - ${cuentaInfo?.numero || ''} | Corte: ${hasta}`;
            doc.text(sub, 14, 22);

            const totalCruces = filteredCruces.reduce((acc, c) => acc + Number(c.monto_total || 0), 0);
            autoTable(doc, {
                head: [['CRUCE #', 'TIPO', 'DIR', 'APLICADO', 'REF. BANCO', 'CONCEPTO / NOTAS', 'MONTO ($)']],
                body: filteredCruces.map(c => [
                    `#${c.id}`,
                    formatCruceTipoLabel(c.tipo_cruce),
                    c.direccion || '',
                    c.fecha_aplicado_display || c.fecha_aplicado_ymd || '',
                    c.referencia_banco || '-',
                    c.concepto_banco || c.notas || '-',
                    `$${formatMoney(c.monto_total)}`
                ]),
                startY: 28,
                theme: 'striped',
                styles: { fontSize: 8, cellPadding: 2 },
                headStyles: { fillColor: [37, 99, 235], textColor: [255, 255, 255] },
                foot: [[
                    { content: `TOTAL (${filteredCruces.length} cruces):`, colSpan: 6, styles: { halign: 'right', fontStyle: 'bold' } },
                    { content: `$${formatMoney(totalCruces)}`, styles: { halign: 'right', fontStyle: 'bold' } }
                ]],
                didDrawPage: (data) => {
                    const pageCount = doc.internal.getNumberOfPages();
                    doc.setFontSize(8);
                    doc.setTextColor(148, 163, 184);
                    doc.text(`Página ${data.pageNumber} de ${pageCount}`, doc.internal.pageSize.width - 14, doc.internal.pageSize.height - 8, { align: 'right' });
                    doc.text('SIPE Admin - Reporte de Conciliación Bancaria', 14, doc.internal.pageSize.height - 8);
                }
            });
            setPreviewPdfBlob(doc.output('blob'));
            setPreviewTotalPages(doc.internal.getNumberOfPages());
            setPreviewTitle(title);
            setPreviewSubtitle(sub);
            setPreviewFileName(`Conciliacion_Cruces_${cuentaNom}_${hasta}.pdf`);
            setShowPdfPreview(true);
            return;
        }

        const dataToExport = activeTab === 'MOVIMIENTOS' ? filteredMovimientos : filteredPendientes;
        if (dataToExport.length === 0) return;

        const title = `Conciliación Bancaria - ${activeTab === 'MOVIMIENTOS' ? 'Movimientos Aplicados' : 'Documentos Pendientes en Tránsito'}`;
        doc.setFontSize(14);
        doc.text(title, 14, 15);

        doc.setFontSize(9);
        const sub = `Cuenta: ${cuentaInfo?.banco_nombre || ''} - ${cuentaInfo?.numero || ''} | Periodo: ${desde} al ${hasta} | Saldo Chequera: $${formatMoney(resumen.saldo_chequera)} | Saldo Conciliado: $${formatMoney(resumen.saldo_conciliado_libros)}`;
        doc.text(sub, 14, 22);

        const tableColumn = ['FECHA', 'TIPO', 'DOCUMENTO', 'CONCEPTO', 'BENEFICIARIO', 'CARGO ($)', 'ABONO ($)', 'APLICADO'];
        let totalCargos = 0;
        let totalAbonos = 0;

        const tableRows = dataToExport.map(r => {
            const esCargo = r.origen_tipo === 'CK' || Number(r.cargo || 0) > 0;
            const amt = Number(r.monto_display || 0);
            if (esCargo) totalCargos += amt;
            else totalAbonos += amt;
            return [
                r.fecha_display || '',
                r.tipo || '',
                r.documento || '',
                r.concepto || '',
                r.beneficiario || '',
                esCargo ? `$${formatMoney(amt)}` : '-',
                !esCargo ? `$${formatMoney(amt)}` : '-',
                r.fecha_aplicado_display || '-'
            ];
        });
        const neto = totalAbonos - totalCargos;

        autoTable(doc, {
            head: [tableColumn],
            body: tableRows,
            startY: 28,
            theme: 'striped',
            styles: { fontSize: 7.5, cellPadding: 2 },
            headStyles: { fillColor: [37, 99, 235], textColor: [255, 255, 255] },
            alternateRowStyles: { fillColor: [248, 250, 252] },
            columnStyles: {
                0: { cellWidth: 21 },
                1: { cellWidth: 14, halign: 'center' },
                2: { cellWidth: 26 },
                3: { cellWidth: 'auto' },
                4: { cellWidth: 40 },
                5: { cellWidth: 24, halign: 'right' },
                6: { cellWidth: 24, halign: 'right' },
                7: { cellWidth: 22, halign: 'center' }
            },
            foot: [
                [
                    { content: `TOTALES (${dataToExport.length} registros):`, colSpan: 5, styles: { halign: 'right', fontStyle: 'bold' } },
                    { content: `$${formatMoney(totalCargos)}`, styles: { halign: 'right', fontStyle: 'bold', textColor: [220, 38, 38] } },
                    { content: `$${formatMoney(totalAbonos)}`, styles: { halign: 'right', fontStyle: 'bold', textColor: [16, 185, 129] } },
                    { content: `Neto: $${formatMoney(neto)}`, styles: { halign: 'center', fontStyle: 'bold' } }
                ]
            ],
            footStyles: {
                fillColor: [241, 245, 249],
                textColor: [15, 23, 42],
                fontSize: 8
            },
            didDrawPage: (data) => {
                const pageCount = doc.internal.getNumberOfPages();
                doc.setFontSize(8);
                doc.setTextColor(148, 163, 184);
                doc.text(`Página ${data.pageNumber} de ${pageCount}`, doc.internal.pageSize.width - 14, doc.internal.pageSize.height - 8, { align: 'right' });
                doc.text('SIPE Admin - Reporte de Conciliación Bancaria', 14, doc.internal.pageSize.height - 8);
            }
        });

        const blob = doc.output('blob');
        const totalPages = doc.internal.getNumberOfPages();
        const fileName = `Conciliacion_${activeTab}_${cuentaNom}_${hasta}.pdf`;
        setPreviewPdfBlob(blob);
        setPreviewTotalPages(totalPages);
        setPreviewTitle(title);
        setPreviewSubtitle(sub);
        setPreviewFileName(fileName);
        setShowPdfPreview(true);
    };

    const renderTipoBadge = (tipo, descripcion = '') => {
        const meta = getTipoRemesaBadgeMeta(tipo, descripcion);

        return (
            <span
                title={meta.label}
                style={{
                    color: meta.color,
                    background: meta.bg,
                    padding: '2px 8px',
                    borderRadius: '4px',
                    fontWeight: '600',
                    fontSize: '0.72rem',
                    display: 'inline-block'
                }}
            >
                {meta.code}
            </span>
        );
    };

    // Cálculos dinámicos de conciliación con la ecuación oficial:
    // Saldo Conciliado = Saldo Chequera - Abonos en Tránsito + Cargos/Cheques en Tránsito
    const saldoBancoActual = parseMoneyInput(saldoBancoManual);
    const saldoChequeraActual = Number(resumen.saldo_chequera || 0);
    const saldoConciliadoLibros = Number(resumen.saldo_conciliado_libros ?? saldoChequeraActual);
    const abonosEnTransito = Number(resumen.abonos_en_transito || 0);
    const cargosChequesEnTransito = Number(resumen.cargos_cheques_en_transito || 0);
    const diferenciaActual = Number((saldoBancoActual - saldoConciliadoLibros).toFixed(2));
    const esDiferenciaCero = Math.abs(diferenciaActual) < 0.009;
    const isRangeClosed = Boolean(resumen.periodo_cerrado_hasta && hasta && hasta <= resumen.periodo_cerrado_hasta);
    const isFutureHasta = Boolean(hasta && hasta > todayStr);

    const pendingTransfersCpApplied = useMemo(() => (
        (pendientes || []).filter(p =>
            Boolean(p.es_transferencia_interna && !p.fecha_aplicado && !p.fecha_aplicado_ymd && p.transfer_contraparte?.conciliado)
        )
    ), [pendientes]);

    const pendingTransfersCpAppliedMonto = useMemo(() => (
        pendingTransfersCpApplied.reduce((acc, p) => acc + Number(p.monto_display || p.monto || 0), 0)
    ), [pendingTransfersCpApplied]);

    const posfechadosInfo = useMemo(() => {
        if (!isFutureHasta) {
            return { totalCount: 0, chequesCount: 0, chequesMonto: 0, movsCount: 0, movsMonto: 0 };
        }
        const srv = resumen?.posfechados_resumen;
        if (srv && srv.corte_futuro && srv.fecha_hasta === hasta) {
            return {
                totalCount: Number(srv.total_count || 0),
                chequesCount: Number(srv.cheques_count || 0),
                chequesMonto: Number(srv.cheques_monto || 0),
                movsCount: Number(srv.movimientos_count || 0),
                movsMonto: Number(srv.movimientos_monto || 0)
            };
        }
        const localPost = (pendientes || []).filter(p => p.fecha_ymd && p.fecha_ymd > todayStr);
        const localChq = localPost.filter(p => p.origen_tipo === 'CK');
        const localMov = localPost.filter(p => p.origen_tipo === 'MOV');
        return {
            totalCount: localPost.length,
            chequesCount: localChq.length,
            chequesMonto: localChq.reduce((acc, c) => acc + Number(c.monto_display || c.monto || 0), 0),
            movsCount: localMov.length,
            movsMonto: localMov.reduce((acc, m) => acc + Number(m.monto_display || m.monto || 0), 0)
        };
    }, [isFutureHasta, resumen, hasta, pendientes, todayStr]);

    const seleccionPendientePreview = useMemo(() => {
        if (!selectedPendingKeys.size) {
            return {
                deltaAbonos: 0,
                deltaCargos: 0,
                saldoSistemaProyectado: saldoConciliadoLibros,
                diferenciaProyectada: diferenciaActual,
                esCuadradoProyectado: esDiferenciaCero
            };
        }
        let deltaAbonos = 0;
        let deltaCargos = 0;
        for (const item of pendientes) {
            if (!selectedPendingKeys.has(item.key)) continue;
            if (item.origen_tipo === 'CK') {
                deltaCargos += Number(item.monto_display || item.monto || 0);
            } else if (Number(item.abono || 0) > 0) {
                deltaAbonos += Number(item.abono || 0);
            } else if (Number(item.cargo || 0) > 0) {
                deltaCargos += Number(item.cargo || 0);
            }
        }
        const saldoSistemaProyectado = round2(saldoConciliadoLibros + deltaAbonos - deltaCargos);
        const diferenciaProyectada = round2(saldoBancoActual - saldoSistemaProyectado);
        return {
            deltaAbonos: round2(deltaAbonos),
            deltaCargos: round2(deltaCargos),
            saldoSistemaProyectado,
            diferenciaProyectada,
            esCuadradoProyectado: Math.abs(diferenciaProyectada) < 0.009
        };
    }, [pendientes, selectedPendingKeys, saldoConciliadoLibros, saldoBancoActual, diferenciaActual, esDiferenciaCero]);

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>

            {/* 1. Header */}
            <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.25rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                    <div style={{ padding: '0.45rem', background: 'rgba(37, 99, 235, 0.1)', borderRadius: '8px', color: 'var(--primary)' }}>
                        <Scale size={22} />
                    </div>
                    <div>
                        <h1 style={{ margin: 0, fontSize: '1.25rem' }}>Conciliación Bancaria</h1>
                        <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                            Conciliación de cuentas, partidas en tránsito, cierres de período y cruce de extractos.
                        </p>
                    </div>
                </div>

                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                    <button
                        type="button"
                        onClick={() => setShowCatalogoConceptos(true)}
                        className="btn-secondary"
                        style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', height: '36px', fontSize: '0.825rem' }}
                        title="Administrar catálogo maestro de conceptos bancarios"
                    >
                        <BookOpen size={15} /> Catálogo Conceptos
                    </button>
                    <button
                        type="button"
                        onClick={() => setShowCierreContable(true)}
                        className="btn-secondary"
                        style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', height: '36px', fontSize: '0.825rem' }}
                        title="Generar y contabilizar pre-partidas de movimientos conciliados"
                    >
                        <BookCheck size={15} /> Pre-Partidas Contables
                    </button>
                    <button
                        onClick={handleOpenManualCreate}
                        className="btn-secondary"
                        style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', height: '36px', fontSize: '0.825rem' }}
                    >
                        <Plus size={15} /> Nuevo Movimiento
                    </button>
                    <button
                        type="button"
                        onClick={() => navigateToBancosTarget(navigate, 'transferencias', currentCuenta ? {
                            empresaId: currentCuenta.empresa_codigo || currentCuenta.empresa_id,
                            cuentaId: currentCuenta.id,
                            numeroCuenta: currentCuenta.numero
                        } : {})}
                        className="btn-secondary"
                        style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', height: '36px', fontSize: '0.825rem' }}
                        title="Abrir pantalla de Transferencias Internas entre cuentas"
                    >
                        <ArrowRightLeft size={15} /> Transferencia Interna
                    </button>
                    {permFlags.can_manage_conciliacion && (
                        <button
                            type="button"
                            onClick={() => setShowSyncRrsModal(true)}
                            className="btn-secondary"
                            style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', height: '36px', fontSize: '0.825rem' }}
                            title="Buscar e importar movimientos bancarios y cheques faltantes desde la base de datos RRS"
                        >
                            <Database size={15} /> Sincronizar RRS
                        </button>
                    )}
                    <button
                        onClick={() => setShowImportModal(true)}
                        className="btn-primary"
                        style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', height: '36px', fontSize: '0.825rem' }}
                    >
                        <UploadCloud size={16} /> Importar Extracto
                    </button>
                    {permFlags.can_manage_reglas && (
                        <button
                            type="button"
                            onClick={handleOpenReglasModal}
                            className="btn-secondary"
                            style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', height: '36px', fontSize: '0.825rem' }}
                            title="Reglas automáticas de clasificación para extractos bancarios"
                        >
                            <Sliders size={15} /> Reglas IA
                        </button>
                    )}
                    <button
                        onClick={() => handleOpenPeriodosModal(solicitudesPendientes.length > 0 ? 'SOLICITUDES' : 'PERIODOS')}
                        className="btn-secondary"
                        style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', height: '36px', fontSize: '0.825rem', position: 'relative' }}
                        title="Cierres de período, solicitudes de reapertura y auditoría bancaria"
                    >
                        <History size={15} /> Períodos y Auditoría
                        {solicitudesPendientes.length > 0 && (
                            <span style={{
                                background: '#f59e0b',
                                color: '#0f172a',
                                borderRadius: '999px',
                                fontSize: '0.7rem',
                                fontWeight: 800,
                                padding: '0.05rem 0.4rem'
                            }}>
                                {solicitudesPendientes.length}
                            </span>
                        )}
                    </button>
                    <button
                        onClick={exportToExcel}
                        className="btn-secondary"
                        title="Exportar a Excel"
                        style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', height: '36px', fontSize: '0.825rem' }}
                    >
                        <FileSpreadsheet size={15} /> Excel
                    </button>
                    <button
                        onClick={exportToPDF}
                        className="btn-secondary"
                        title="Vista previa e impresión en tamaño Carta"
                        style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', height: '36px', fontSize: '0.825rem' }}
                    >
                        <Printer size={15} /> Vista Previa / PDF
                    </button>
                    <button
                        onClick={() => fetchData({ preserveSelection: true })}
                        disabled={loading}
                        className="btn-secondary"
                        title="Recargar datos"
                        style={{ height: '36px', padding: '0 0.65rem' }}
                    >
                        <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
                    </button>
                </div>
            </div>

            {/* 2. Barra de Filtros de Cuenta y Periodo */}
            <div className="card glass" style={{ padding: '1rem 1.25rem' }}>
                <div style={{ display: 'flex', gap: '0.85rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
                    <div style={{ flex: '1 1 190px', minWidth: 0 }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: '0.3rem' }}>
                            <Building2 size={14} /> Contribuyente / Empresa:
                        </label>
                        <select
                            value={selectedEmpresa}
                            onChange={handleEmpresaChange}
                            style={{ width: '100%', height: '36px', borderRadius: 'var(--border-radius)', padding: '0 0.5rem', fontSize: '0.825rem' }}
                        >
                            <option value="">-- Todas las Empresas --</option>
                            {empresas.map(e => (
                                <option key={e.codigo || e.id} value={e.codigo}>{e.nombre}</option>
                            ))}
                        </select>
                    </div>

                    <div style={{ flex: '2 1 240px', minWidth: 0 }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: '0.3rem' }}>
                            <Landmark size={14} /> Cuenta Bancaria:
                        </label>
                        <select
                            value={selectedCuentaId}
                            onChange={(e) => {
                                const val = e.target.value;
                                isSaldoManualDirtyRef.current = false;
                                setIsSaldoManualDirty(false);
                                setAgingFilter('TODOS');
                                setSelectedCuentaId(val);
                                const acc = cuentas.find(c => String(c.id) === String(val));
                                saveBancosSelection({
                                    empresaId: acc?.empresa_codigo || selectedEmpresa,
                                    cuentaId: val,
                                    numeroCuenta: acc?.numero || ''
                                });
                            }}
                            style={{ width: '100%', height: '36px', borderRadius: 'var(--border-radius)', padding: '0 0.5rem', fontWeight: '500', fontSize: '0.825rem' }}
                        >
                            {sortCuentas(cuentasFiltradas).map(c => (
                                <option key={c.id} value={c.id}>
                                    {formatCuentaLabel(c)}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div style={{ flex: '1 1 150px', minWidth: 0 }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: '0.3rem' }}>
                            <Clock size={14} /> Periodo:
                        </label>
                        <select
                            value={periodoPreset}
                            onChange={(e) => handlePeriodoPresetChange(e.target.value)}
                            style={{ width: '100%', height: '36px', borderRadius: 'var(--border-radius)', padding: '0 0.5rem', fontWeight: '500', fontSize: '0.825rem' }}
                        >
                            <option value="este_mes">Este Mes (Actual)</option>
                            <option value="ultimos_30_dias">Últimos 30 Días</option>
                            <option value="ultimos_3_meses">Últimos 3 Meses</option>
                            <option value="mes_anterior">Mes Anterior</option>
                            <option value="hoy">Hoy</option>
                            <option value="ayer">Ayer</option>
                            <option value="anio_actual">Año Actual</option>
                            <option value="custom">Personalizado</option>
                        </select>
                    </div>

                    <div style={{ flex: '1 1 130px', maxWidth: '150px' }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: '0.3rem' }}>
                            <Calendar size={14} /> Desde:
                        </label>
                        <input
                            type="date"
                            value={desde}
                            onChange={e => { setDesde(e.target.value); setPeriodoPreset('custom'); }}
                            style={{ width: '100%', height: '36px', fontSize: '0.825rem' }}
                        />
                    </div>

                    <div style={{ flex: '1 1 130px', maxWidth: '150px' }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: '0.3rem' }}>
                            <Calendar size={14} /> Hasta:
                        </label>
                        <input
                            type="date"
                            value={hasta}
                            onChange={e => { setHasta(e.target.value); setPeriodoPreset('custom'); }}
                            title={isFutureHasta ? 'Fecha de corte posterior a hoy (incluye documentos posfechados)' : undefined}
                            style={{
                                width: '100%',
                                height: '36px',
                                fontSize: '0.825rem',
                                borderColor: isFutureHasta ? 'rgba(245, 158, 11, 0.75)' : undefined
                            }}
                        />
                    </div>

                    <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                        <button
                            onClick={() => fetchData({ preserveSelection: true })}
                            className="btn-primary"
                            style={{ height: '36px', padding: '0 1.25rem', display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.825rem' }}
                        >
                            <Filter size={15} /> Filtrar
                        </button>
                    </div>
                </div>
            </div>

            {/* 3. Banner Superior: ÚLTIMA VALIDACIÓN + ESTADO DE PERÍODO CERRADO */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <div style={{
                    background: esDiferenciaCero && resumen.ultima_validacion
                        ? 'linear-gradient(90deg, #059669 0%, #047857 100%)'
                        : 'linear-gradient(90deg, #dc2626 0%, #b91c1c 100%)',
                    color: '#ffffff',
                    padding: '0.55rem 1.15rem',
                    borderRadius: 'var(--border-radius)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '0.5rem',
                    boxShadow: '0 4px 12px rgba(0, 0, 0, 0.2)',
                    fontWeight: '700',
                    letterSpacing: '0.3px'
                }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.88rem' }}>
                        {esDiferenciaCero && resumen.ultima_validacion ? <ShieldCheck size={18} /> : <AlertCircle size={18} />}
                        <span>
                            {resumen.ultima_validacion ? (
                                <>ÚLTIMA VALIDACIÓN: {formatSvDateTime(resumen.ultima_validacion.fecha_validacion)}</>
                            ) : (
                                'ÚLTIMA VALIDACIÓN: SIN REGISTRO PREVIO'
                            )}
                        </span>
                    </div>
                    <div style={{ fontSize: '0.95rem', background: 'rgba(0,0,0,0.25)', padding: '0.18rem 0.75rem', borderRadius: '4px' }}>
                        BANCO VALIDADO: {resumen.ultima_validacion ? `$${formatMoney(resumen.ultima_validacion.monto_banco)}` : '$0.00'}
                    </div>
                </div>

                {resumen.periodo_cerrado_hasta && (
                    <div style={{
                        background: isRangeClosed ? 'rgba(245, 158, 11, 0.14)' : 'rgba(59, 130, 246, 0.1)',
                        border: `1px solid ${isRangeClosed ? 'rgba(245, 158, 11, 0.45)' : 'rgba(59, 130, 246, 0.3)'}`,
                        padding: '0.55rem 1rem',
                        borderRadius: 'var(--border-radius)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '0.5rem',
                        fontSize: '0.82rem'
                    }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: isRangeClosed ? '#fbbf24' : '#93c5fd' }}>
                            <Lock size={15} />
                            <span>
                                <strong>Período Cerrado hasta {resumen.periodo_cerrado_hasta}</strong>.
                                {isRangeClosed
                                    ? ' Las modificaciones, conciliaciones o eliminaciones con fecha igual o anterior están bloqueadas.'
                                    : ' Los movimientos posteriores a esa fecha están abiertos para conciliación.'}
                            </span>
                        </div>
                        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                            <button
                                type="button"
                                onClick={() => handleOpenSolicitarReapertura(null)}
                                className="btn-secondary"
                                style={{ height: '30px', padding: '0 0.75rem', fontSize: '0.76rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                            >
                                <Unlock size={13} /> Solicitar Reapertura
                            </button>
                            {permFlags.can_approve_reapertura && (
                                <button
                                    type="button"
                                    onClick={() => handleOpenPeriodosModal('PERIODOS')}
                                    className="btn-primary"
                                    style={{ height: '30px', padding: '0 0.75rem', fontSize: '0.76rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                                >
                                    <ShieldCheck size={13} /> Gestionar / Reabrir
                                </button>
                            )}
                        </div>
                    </div>
                )}

                {isFutureHasta && (
                    <div style={{
                        background: 'rgba(245, 158, 11, 0.12)',
                        border: '1px solid rgba(245, 158, 11, 0.45)',
                        padding: '0.55rem 1rem',
                        borderRadius: 'var(--border-radius)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '0.5rem',
                        fontSize: '0.8rem'
                    }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#fbbf24', flex: '1 1 260px', minWidth: 0 }}>
                            <AlertTriangle size={15} style={{ flexShrink: 0 }} />
                            <span>
                                <strong>Fecha de corte futura ({formatYmdToDisplay(hasta)}):</strong>{' '}
                                {posfechadosInfo.totalCount > 0 ? (
                                    <>
                                        incluye{' '}
                                        {posfechadosInfo.chequesCount > 0 && (
                                            <strong>{posfechadosInfo.chequesCount} ch. posfechado(s) (${formatMoney(posfechadosInfo.chequesMonto)})</strong>
                                        )}
                                        {posfechadosInfo.chequesCount > 0 && posfechadosInfo.movsCount > 0 ? ' y ' : ''}
                                        {posfechadosInfo.movsCount > 0 && (
                                            <strong>{posfechadosInfo.movsCount} mov. posfechado(s) (${formatMoney(posfechadosInfo.movsMonto)})</strong>
                                        )}
                                        , que inflan <em>Saldo Chequera</em> y <em>Pendientes</em> (se netean en <em>Saldo Banco Sistema</em>).
                                    </>
                                ) : (
                                    <>puede incluir documentos emitidos después de hoy ({formatYmdToDisplay(todayStr)}) en <em>Saldo Chequera</em> y <em>Pendientes</em>.</>
                                )}
                            </span>
                        </div>
                        <button
                            type="button"
                            onClick={handleAdjustHastaToToday}
                            className="btn-secondary"
                            style={{
                                height: '28px',
                                padding: '0 0.7rem',
                                fontSize: '0.75rem',
                                borderColor: 'rgba(245, 158, 11, 0.6)',
                                color: '#fbbf24',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.35rem',
                                whiteSpace: 'nowrap'
                            }}
                        >
                            <Calendar size={13} /> Ajustar a hoy ({formatYmdToDisplay(todayStr)})
                        </button>
                    </div>
                )}
            </div>

            {/* 3.5 Barra Fija (Sticky) y Flujo Guiado en 3 Bloques (R5.6) */}
            <div className="card glass" style={{
                position: isMobile ? 'static' : 'sticky',
                top: isMobile ? undefined : '0px',
                zIndex: 25,
                padding: '0.7rem 1rem',
                background: 'var(--card-bg)',
                backdropFilter: 'blur(12px)',
                border: '1px solid rgba(59, 130, 246, 0.35)',
                boxShadow: '0 8px 24px rgba(0, 0, 0, 0.32)',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.55rem'
            }}>
                <div className="form-grid form-grid-3" style={{ gap: '0.65rem', alignItems: 'stretch' }}>
                    {/* Bloque 1: Saldo Banco (Extracto) */}
                    <div style={{
                        minWidth: 0,
                        padding: '0.6rem 0.75rem',
                        borderRadius: 'var(--border-radius)',
                        background: 'rgba(59, 130, 246, 0.06)',
                        border: '1px solid rgba(59, 130, 246, 0.28)',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        gap: '0.4rem'
                    }}>
                        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.35rem' }}>
                            <span style={{ fontSize: '0.74rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.03em', color: '#93c5fd' }}>
                                1. Saldo Banco (Extracto)
                            </span>
                            {isSaldoManualDirty && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        isSaldoManualDirtyRef.current = false;
                                        setIsSaldoManualDirty(false);
                                        setSaldoBancoManual(resumen?.saldo_banco !== undefined ? String(resumen.saldo_banco) : '0');
                                    }}
                                    title="Restaurar al último saldo validado en servidor"
                                    style={{ background: 'none', border: 'none', padding: 0, color: '#93c5fd', cursor: 'pointer', fontSize: '0.68rem', textDecoration: 'underline', minHeight: 'auto' }}
                                >
                                    Restaurar
                                </button>
                            )}
                        </div>

                        <div>
                            <label
                                htmlFor="saldo-banco-real-manual"
                                style={{ display: 'block', fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.03em', color: 'var(--text-muted)', marginBottom: '0.2rem' }}
                            >
                                *SALDO BANCO REAL (MANUAL)
                            </label>
                            <div style={{ position: 'relative' }}>
                                <span style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', fontWeight: 700, fontSize: '0.9rem', color: 'var(--text-muted)' }}>$</span>
                                <input
                                    id="saldo-banco-real-manual"
                                    type="text"
                                    inputMode="decimal"
                                    value={saldoBancoManual}
                                    onChange={e => {
                                        isSaldoManualDirtyRef.current = true;
                                        setIsSaldoManualDirty(true);
                                        setSaldoBancoManual(e.target.value);
                                    }}
                                    placeholder="0.00"
                                    title="Digite manualmente el saldo real visible en su banca en línea o estado de cuenta"
                                    style={{
                                        width: '100%',
                                        height: '36px',
                                        paddingLeft: '22px',
                                        paddingRight: '0.65rem',
                                        fontWeight: '700',
                                        fontSize: '0.95rem',
                                        textAlign: 'right',
                                        background: 'rgba(0,0,0,0.3)',
                                        border: '2px solid rgba(59, 130, 246, 0.55)'
                                    }}
                                />
                            </div>
                        </div>

                        <div
                            style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.35rem', fontSize: '0.74rem', color: 'var(--text-muted)', borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: '0.35rem' }}
                            title="Saldo en Chequera (Libros): incluye movimientos y cheques emitidos aún en tránsito"
                        >
                            <span style={{ fontWeight: 700 }}>SALDO CHEQUERA (CK)</span>
                            <strong style={{ color: 'var(--text)', fontSize: '0.84rem' }}>{formatSignedMoney(saldoChequeraActual)}</strong>
                        </div>
                        {Number(resumen.saldo_inicial || 0) !== 0 && (
                            <div style={{ fontSize: '0.7rem', color: '#93c5fd' }}>
                                Saldo Inicial: <strong>{formatSignedMoney(resumen.saldo_inicial)}</strong>
                                {resumen.fecha_saldo_inicial ? ` (desde ${resumen.fecha_saldo_inicial})` : ''}
                            </div>
                        )}
                    </div>

                    {/* Bloque 2: Partidas en Tránsito */}
                    <div style={{
                        minWidth: 0,
                        padding: '0.6rem 0.75rem',
                        borderRadius: 'var(--border-radius)',
                        background: 'rgba(245, 158, 11, 0.05)',
                        border: '1px solid var(--border)',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        gap: '0.4rem'
                    }}>
                        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.35rem' }}>
                            <span style={{ fontSize: '0.74rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.03em', color: '#fbbf24' }}>
                                2. Partidas en Tránsito
                            </span>
                            <span style={{ fontSize: '0.7rem', fontWeight: 700, padding: '0.1rem 0.45rem', borderRadius: '999px', background: 'rgba(245, 158, 11, 0.14)', color: '#fbbf24' }}>
                                {pendientes.length} pend.
                            </span>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.76rem' }}>
                            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.35rem' }}>
                                <span style={{ color: 'var(--text-muted)' }}>(−) Abonos en Tránsito</span>
                                <strong style={{ color: '#10b981' }}>{formatSignedMoney(abonosEnTransito)}</strong>
                            </div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.35rem' }}>
                                <span style={{ color: 'var(--text-muted)' }}>(+) Cheques/Cargos en Tránsito</span>
                                <strong style={{ color: '#f59e0b' }}>{formatSignedMoney(cargosChequesEnTransito)}</strong>
                            </div>
                        </div>

                        <div
                            style={{
                                display: 'flex',
                                flexWrap: 'wrap',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                gap: '0.35rem',
                                padding: '0.35rem 0.55rem',
                                borderRadius: 'var(--border-radius)',
                                background: 'rgba(255,255,255,0.03)',
                                border: '1px solid var(--border)'
                            }}
                            title="Saldo Banco según Sistema (Aplicado) = Saldo Chequera (CK) − Abonos en Tránsito + Cheques/Cargos en Tránsito"
                        >
                            <span style={{ fontSize: '0.71rem', fontWeight: 800, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                                SALDO BANCO (SISTEMA)
                            </span>
                            <strong style={{ fontSize: '0.9rem', color: 'var(--text)' }}>
                                {formatSignedMoney(saldoConciliadoLibros)}
                            </strong>
                        </div>

                        {Number(resumen.cheques_reservados_count || 0) > 0 && (
                            <div style={{ fontSize: '0.7rem', color: '#fbbf24', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.25rem' }}>
                                <AlertTriangle size={12} />
                                <span>{resumen.cheques_reservados_count} ch. reservado(s) excluidos ({formatSignedMoney(resumen.cheques_reservados_monto)})</span>
                            </div>
                        )}
                    </div>

                    {/* Bloque 3: Diferencia ($0.00) */}
                    <div style={{
                        minWidth: 0,
                        padding: '0.6rem 0.75rem',
                        borderRadius: 'var(--border-radius)',
                        background: esDiferenciaCero ? 'rgba(16, 185, 129, 0.08)' : 'rgba(239, 68, 68, 0.08)',
                        border: `1px solid ${esDiferenciaCero ? 'rgba(16, 185, 129, 0.45)' : 'rgba(239, 68, 68, 0.45)'}`,
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        gap: '0.45rem'
                    }}>
                        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.35rem' }}>
                            <span style={{ fontSize: '0.74rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.03em', color: esDiferenciaCero ? '#34d399' : '#f87171' }}>
                                3. Diferencia ($0.00)
                            </span>
                            <span style={{
                                fontSize: '0.68rem',
                                fontWeight: 700,
                                padding: '0.1rem 0.45rem',
                                borderRadius: '999px',
                                background: esDiferenciaCero ? 'rgba(16, 185, 129, 0.18)' : 'rgba(239, 68, 68, 0.18)',
                                color: esDiferenciaCero ? '#34d399' : '#f87171'
                            }}>
                                {esDiferenciaCero ? 'Cuadrado' : 'Por cuadrar'}
                            </span>
                        </div>

                        <div style={{
                            minHeight: '36px',
                            padding: '0.25rem 0.7rem',
                            display: 'flex',
                            flexWrap: 'wrap',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '0.4rem',
                            fontWeight: '800',
                            fontSize: '0.98rem',
                            background: esDiferenciaCero ? 'rgba(16, 185, 129, 0.12)' : 'rgba(239, 68, 68, 0.12)',
                            border: `2px solid ${esDiferenciaCero ? '#10b981' : '#ef4444'}`,
                            color: esDiferenciaCero ? '#10b981' : '#ef4444',
                            borderRadius: 'var(--border-radius)'
                        }}>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.72rem', fontWeight: 800 }}>
                                {esDiferenciaCero ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
                                DIF (REAL − SISTEMA)
                            </span>
                            <span>{formatSignedMoney(diferenciaActual)}</span>
                        </div>

                        <button
                            type="button"
                            onClick={() => {
                                setCerrarPeriodoCheck(false);
                                setConfirmarConDiferencia(false);
                                setNotasValidacion(`Validación conciliación al ${hasta}`);
                                setShowValidationModal(true);
                            }}
                            className="btn-primary"
                            style={{
                                width: '100%',
                                height: '36px',
                                padding: '0 1rem',
                                fontWeight: '700',
                                fontSize: '0.82rem',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: '0.4rem',
                                background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)'
                            }}
                        >
                            <CheckSquare size={15} /> PROCESAR Y GUARDAR
                        </button>
                    </div>
                </div>

                {/* Vista previa en tiempo real al seleccionar pendientes */}
                {activeTab === 'PENDIENTES' && selectedPendingKeys.size > 0 && (
                    <div style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.45rem',
                        padding: '0.32rem 0.65rem',
                        borderRadius: '6px',
                        fontSize: '0.75rem',
                        background: seleccionPendientePreview.esCuadradoProyectado ? 'rgba(16, 185, 129, 0.16)' : 'rgba(59, 130, 246, 0.14)',
                        border: `1px solid ${seleccionPendientePreview.esCuadradoProyectado ? 'rgba(16, 185, 129, 0.45)' : 'rgba(59, 130, 246, 0.35)'}`,
                        color: seleccionPendientePreview.esCuadradoProyectado ? '#6ee7b7' : '#bfdbfe',
                        fontWeight: 600
                    }}>
                        <span>
                            Al conciliar {selectedPendingKeys.size} selec.: Sistema <strong>{formatSignedMoney(seleccionPendientePreview.saldoSistemaProyectado)}</strong> · Dif <strong>{formatSignedMoney(seleccionPendientePreview.diferenciaProyectada)}</strong>
                        </span>
                    </div>
                )}

                {isFutureHasta && (
                    <div style={{
                        background: 'rgba(245, 158, 11, 0.12)',
                        border: '1px solid rgba(245, 158, 11, 0.45)',
                        padding: '0.55rem 1rem',
                        borderRadius: 'var(--border-radius)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '0.5rem',
                        fontSize: '0.8rem'
                    }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#fbbf24', flex: '1 1 260px', minWidth: 0 }}>
                            <AlertTriangle size={15} style={{ flexShrink: 0 }} />
                            <span>
                                <strong>Fecha de corte futura ({formatYmdToDisplay(hasta)}):</strong>{' '}
                                {posfechadosInfo.totalCount > 0 ? (
                                    <>
                                        incluye{' '}
                                        {posfechadosInfo.chequesCount > 0 && (
                                            <strong>{posfechadosInfo.chequesCount} ch. posfechado(s) (${formatMoney(posfechadosInfo.chequesMonto)})</strong>
                                        )}
                                        {posfechadosInfo.chequesCount > 0 && posfechadosInfo.movsCount > 0 ? ' y ' : ''}
                                        {posfechadosInfo.movsCount > 0 && (
                                            <strong>{posfechadosInfo.movsCount} mov. posfechado(s) (${formatMoney(posfechadosInfo.movsMonto)})</strong>
                                        )}
                                        , que inflan <em>Saldo Chequera</em> y <em>Pendientes</em> (se netean en <em>Saldo Banco Sistema</em>).
                                    </>
                                ) : (
                                    <>puede incluir documentos emitidos después de hoy ({formatYmdToDisplay(todayStr)}) en <em>Saldo Chequera</em> y <em>Pendientes</em>.</>
                                )}
                            </span>
                        </div>
                        <button
                            type="button"
                            onClick={handleAdjustHastaToToday}
                            className="btn-secondary"
                            style={{
                                height: '28px',
                                padding: '0 0.7rem',
                                fontSize: '0.75rem',
                                borderColor: 'rgba(245, 158, 11, 0.6)',
                                color: '#fbbf24',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.35rem',
                                whiteSpace: 'nowrap'
                            }}
                        >
                            <Calendar size={13} /> Ajustar a hoy ({formatYmdToDisplay(todayStr)})
                        </button>
                    </div>
                )}
            </div>

            {/* 3.8 Aviso Prioritario: Transferencias Internas con Contraparte ya Aplicada */}
            {pendingTransfersCpApplied.length > 0 && (
                <div style={{
                    background: 'rgba(139, 92, 246, 0.12)',
                    border: '1px solid rgba(139, 92, 246, 0.45)',
                    padding: '0.55rem 1rem',
                    borderRadius: 'var(--border-radius)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '0.6rem',
                    fontSize: '0.8rem'
                }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#ddd6fe', flex: '1 1 280px', minWidth: 0 }}>
                        <ArrowRightLeft size={15} style={{ color: '#c4b5fd', flexShrink: 0 }} />
                        <span>
                            <strong>{pendingTransfersCpApplied.length} transferencia(s) interna(s)</strong> por{' '}
                            <strong>${formatMoney(pendingTransfersCpAppliedMonto)}</strong> ya{' '}
                            {pendingTransfersCpApplied.length === 1 ? 'está aplicada' : 'están aplicadas'} en la cuenta contraparte, pero{' '}
                            {pendingTransfersCpApplied.length === 1 ? 'sigue en tránsito' : 'siguen en tránsito'} aquí.
                            {pendingTransfersCpApplied.length === 1 && pendingTransfersCpApplied[0].transfer_contraparte && (
                                <span style={{ color: '#c4b5fd', marginLeft: '0.35rem' }}>
                                    ({pendingTransfersCpApplied[0].transfer_group_id} ·{' '}
                                    {Number(pendingTransfersCpApplied[0].cargo) > 0 ? 'hacia' : 'desde'}{' '}
                                    {pendingTransfersCpApplied[0].transfer_contraparte.banco_nombre} #{pendingTransfersCpApplied[0].transfer_contraparte.numero_cuenta}, apl.{' '}
                                    {pendingTransfersCpApplied[0].transfer_contraparte.fecha_aplicado_display || 'sí'})
                                </span>
                            )}
                        </span>
                    </div>
                    <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', alignItems: 'center' }}>
                        <button
                            type="button"
                            onClick={() => { setActiveTab('PENDIENTES'); setOnlyInternalTransfers(true); }}
                            className="btn-secondary"
                            style={{ height: '28px', padding: '0 0.7rem', fontSize: '0.74rem', borderColor: 'rgba(139, 92, 246, 0.55)', color: '#ddd6fe' }}
                        >
                            Ver en Pendientes
                        </button>
                        {pendingTransfersCpApplied.length === 1 && permFlags.can_manage_conciliacion ? (
                            <button
                                type="button"
                                disabled={submitting}
                                onClick={() => handleConciliarTransferenciaPendiente(pendingTransfersCpApplied[0], { preferCounterpartyDate: true })}
                                className="btn-primary"
                                style={{ height: '28px', padding: '0 0.75rem', fontSize: '0.74rem', background: '#10b981', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                            >
                                <Check size={13} /> Aplicar aquí (${formatMoney(pendingTransfersCpApplied[0].monto_display || pendingTransfersCpApplied[0].monto)})
                            </button>
                        ) : pendingTransfersCpApplied.length > 1 ? (
                            <button
                                type="button"
                                onClick={() => setActiveTab('TRANSFERENCIAS')}
                                className="btn-primary"
                                style={{ height: '28px', padding: '0 0.75rem', fontSize: '0.74rem', background: '#7c3aed' }}
                            >
                                Ver en Transferencias
                            </button>
                        ) : null}
                    </div>
                </div>
            )}

            {/* 4. Selector de Pestañas & Búsqueda */}
            <div className="card glass" style={{ padding: '0.75rem 1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <button
                        onClick={() => { setActiveTab('MOVIMIENTOS'); setSelectedPendingKeys(new Set()); }}
                        className={activeTab === 'MOVIMIENTOS' ? 'btn-primary' : 'btn-secondary'}
                        style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', height: '36px', padding: '0 1rem', fontWeight: '600', fontSize: '0.82rem' }}
                    >
                        <CheckCircle2 size={15} /> MOVIMIENTOS ({filteredMovimientos.length})
                    </button>

                    <button
                        onClick={() => { setActiveTab('PENDIENTES'); }}
                        className={activeTab === 'PENDIENTES' ? 'btn-primary' : 'btn-secondary'}
                        style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', height: '36px', padding: '0 1rem', fontWeight: '600', fontSize: '0.82rem' }}
                    >
                        <ArrowRightLeft size={15} /> PENDIENTES ({filteredPendientes.length})
                    </button>

                    <button
                        onClick={() => { setActiveTab('CRUCES'); setSelectedPendingKeys(new Set()); refreshCrucesActivos(); }}
                        className={activeTab === 'CRUCES' ? 'btn-primary' : 'btn-secondary'}
                        style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', height: '36px', padding: '0 1rem', fontWeight: '600', fontSize: '0.82rem' }}
                        title="Cruces agrupados N:1, 1:N y N:M activos"
                    >
                        <Layers size={15} /> CRUCES ({crucesActivos.length})
                    </button>

                    <button
                        onClick={() => { setActiveTab('TRANSFERENCIAS'); setSelectedPendingKeys(new Set()); }}
                        className={activeTab === 'TRANSFERENCIAS' ? 'btn-primary' : 'btn-secondary'}
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.45rem',
                            height: '36px',
                            padding: '0 1rem',
                            fontWeight: '600',
                            fontSize: '0.82rem',
                            borderColor: (transferenciasInternas.total_sugerencias_espejo > 0 || transferenciasInternas.total_asimetricas > 0) && activeTab !== 'TRANSFERENCIAS'
                                ? 'rgba(139, 92, 246, 0.55)'
                                : undefined
                        }}
                        title="Transferencias internas vinculadas y espejos detectados entre cuentas de las empresas"
                    >
                        <ArrowRightLeft size={15} /> TRANSFERENCIAS ({(transferenciasInternas.vinculadas?.length || 0) + (transferenciasInternas.sugerencias_espejo?.length || 0)})
                    </button>

                    <button
                        onClick={() => { setActiveTab('CONTROL_PAGOS'); setSelectedPendingKeys(new Set()); }}
                        className={activeTab === 'CONTROL_PAGOS' ? 'btn-primary' : 'btn-secondary'}
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.45rem',
                            height: '36px',
                            padding: '0 1rem',
                            fontWeight: '600',
                            fontSize: '0.82rem',
                            borderColor: filteredSugerenciasCP.length > 0 && activeTab !== 'CONTROL_PAGOS' ? 'rgba(56, 189, 248, 0.5)' : undefined
                        }}
                        title="Pagos bancarios registrados en Control de Pagos listos para conciliar"
                    >
                        <Check size={15} /> CONTROL PAGOS ({filteredSugerenciasCP.length})
                    </button>
                </div>

                <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap', flex: '1 1 240px', minWidth: 0, justifyContent: 'flex-end' }}>
                    {(activeTab === 'MOVIMIENTOS' || activeTab === 'PENDIENTES') && (
                        <button
                            type="button"
                            onClick={() => setOnlyInternalTransfers(prev => !prev)}
                            className={onlyInternalTransfers ? 'btn-primary' : 'btn-secondary'}
                            style={{
                                height: '36px',
                                padding: '0 0.75rem',
                                fontSize: '0.78rem',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.35rem',
                                borderColor: onlyInternalTransfers ? undefined : 'rgba(139, 92, 246, 0.35)'
                            }}
                            title="Filtrar solo movimientos identificados como transferencias internas"
                        >
                            <ArrowRightLeft size={14} /> Solo Transf. Internas
                        </button>
                    )}
                    <div style={{ position: 'relative', flex: '1 1 200px', minWidth: '180px', maxWidth: '100%' }}>
                        <Search size={15} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                        <input
                            type="text"
                            placeholder="Buscar en la tabla..."
                            value={searchTerm}
                            onChange={e => setSearchTerm(e.target.value)}
                            style={{ width: '100%', height: '36px', paddingLeft: '30px', fontSize: '0.825rem' }}
                        />
                        {searchTerm && (
                            <button onClick={() => setSearchTerm('')} style={{ position: 'absolute', right: '8px', top: '50%', transform: 'translateY(-50%)', background: 'none', color: 'var(--text-muted)' }}>
                                <X size={14} />
                            </button>
                        )}
                    </div>

                    {activeTab === 'PENDIENTES' && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', background: 'rgba(255,255,255,0.05)', padding: '0.2rem 0.5rem', borderRadius: 'var(--border-radius)', border: '1px solid var(--border)' }}>
                            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>Fecha Aplicado:</span>
                            <input
                                type="date"
                                value={fechaAplicadoInput}
                                onChange={e => setFechaAplicadoInput(e.target.value)}
                                style={{ height: '32px', fontSize: '0.82rem', width: '138px' }}
                            />
                            <button
                                onClick={handleConciliarSeleccionados}
                                disabled={selectedPendingKeys.size === 0 || submitting || !permFlags.can_manage_conciliacion}
                                className="btn-primary"
                                style={{ height: '32px', padding: '0 0.8rem', fontSize: '0.78rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}
                            >
                                <Check size={14} /> {submitting ? 'Procesando...' : `CONCILIAR (${selectedPendingKeys.size})`}
                            </button>
                            <button
                                type="button"
                                onClick={handleOpenCruceModal}
                                disabled={pendientes.length === 0 || submitting}
                                className="btn-secondary"
                                style={{ height: '32px', padding: '0 0.75rem', fontSize: '0.78rem', display: 'flex', alignItems: 'center', gap: '0.3rem', borderColor: selectedPendingKeys.size >= 1 ? 'rgba(99, 102, 241, 0.5)' : undefined }}
                                title="Agrupar múltiples pendientes contra 1 movimiento bancario o viceversa (N:1 / 1:N / N:M)"
                            >
                                <Layers size={14} /> Cruce Agrupado
                            </button>
                        </div>
                    )}
                </div>
            </div>

            {/* R3.3 Barra de Antigüedad de Cheques en Tránsito (solo en PENDIENTES) */}
            {activeTab === 'PENDIENTES' && (agingResumen?.total_cheques || 0) > 0 && (
                <div className="card glass" style={{ padding: '0.65rem 1rem', display: 'flex', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.78rem', flexWrap: 'wrap' }}>
                        <Clock size={15} style={{ color: '#f59e0b' }} />
                        <span style={{ fontWeight: 700 }}>Antigüedad Cheques en Tránsito:</span>
                        <span style={{ color: 'var(--text-muted)' }}>
                            <strong>{agingResumen.total_cheques}</strong> ch. · <strong style={{ color: 'var(--text)' }}>${formatMoney(agingResumen.total_monto)}</strong>
                        </span>
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', alignItems: 'center' }}>
                        <button
                            type="button"
                            onClick={() => setAgingFilter('TODOS')}
                            className={agingFilter === 'TODOS' ? 'btn-primary' : 'btn-secondary'}
                            style={{ height: '28px', padding: '0 0.65rem', fontSize: '0.74rem' }}
                        >
                            Todos ({pendientes.length})
                        </button>
                        {(agingResumen.buckets_list || []).map(b => (
                            <button
                                key={b.bucket}
                                type="button"
                                onClick={() => setAgingFilter(prev => (prev === b.bucket ? 'TODOS' : b.bucket))}
                                className={agingFilter === b.bucket ? 'btn-primary' : 'btn-secondary'}
                                style={{ height: '28px', padding: '0 0.65rem', fontSize: '0.74rem' }}
                            >
                                {b.bucket === '>180' ? '>180d Caducos' : `${b.bucket}d`} ({b.count} · ${formatMoney(b.total_monto)})
                            </button>
                        ))}
                        {Number(agingResumen.por_caducar_count || 0) > 0 && (
                            <button
                                type="button"
                                onClick={() => setAgingFilter(prev => (prev === 'POR_CADUCAR' ? 'TODOS' : 'POR_CADUCAR'))}
                                className={agingFilter === 'POR_CADUCAR' ? 'btn-primary' : 'btn-secondary'}
                                style={{
                                    height: '28px',
                                    padding: '0 0.65rem',
                                    fontSize: '0.74rem',
                                    borderColor: 'rgba(249, 115, 22, 0.5)',
                                    color: agingFilter === 'POR_CADUCAR' ? '#fff' : '#fb923c'
                                }}
                            >
                                Por caducar 150-180d ({agingResumen.por_caducar_count} · ${formatMoney(agingResumen.por_caducar_monto)})
                            </button>
                        )}
                    </div>
                </div>
            )}

            {/* 5. Tabla de Datos */}
            {['CONTROL_PAGOS', 'TRANSFERENCIAS', 'CRUCES'].includes(activeTab) ? (
                <ConciliacionSecondaryTabs
                    activeTab={activeTab}
                    filteredSugerenciasCP={filteredSugerenciasCP}
                    filteredSugerenciasEspejo={filteredSugerenciasEspejo}
                    filteredTransferenciasVinculadas={filteredTransferenciasVinculadas}
                    filteredCruces={filteredCruces}
                    loadingCruces={loadingCruces}
                    resumen={resumen}
                    submitting={submitting}
                    canManageConciliacion={permFlags.can_manage_conciliacion}
                    canDeleteMovimiento={permFlags.can_delete_movimiento}
                    onOpenReceiptLightbox={openReceiptLightbox}
                    onVincularControlPago={handleVincularControlPago}
                    onVincularEspejoExistente={handleVincularEspejoExistente}
                    onConciliarSingle={(t) => handleConciliarTransferenciaPendiente(t, { preferCounterpartyDate: true })}
                    onDesconciliarCruce={handleDesconciliarCruce}
                    onDeleteTransferencia={handleDeleteMovement}
                    onNavigateNuevaTransferencia={() => navigateToBancosTarget(navigate, 'transferencias', currentCuenta ? {
                        empresaId: currentCuenta.empresa_codigo || currentCuenta.empresa_id,
                        cuentaId: currentCuenta.id,
                        numeroCuenta: currentCuenta.numero
                    } : {})}
                    onNavigateVerContraparte={(cp) => navigateToBancosTarget(navigate, 'conciliacion', {
                        empresaId: cp.empresa_codigo || cp.empresa_id,
                        cuentaId: cp.cuenta_bancaria_id,
                        numeroCuenta: cp.numero_cuenta
                    })}
                    formatMoney={formatMoney}
                    formatCruceTipoLabel={formatCruceTipoLabel}
                />
            ) : (
                <div className="card glass table-responsive" style={{ padding: 0 }}>
                    <table style={{ minWidth: '950px', width: '100%', whiteSpace: 'nowrap', fontSize: '0.8rem' }}>
                        <thead>
                            <tr style={{ borderBottom: '1px solid var(--border)' }}>
                                {activeTab === 'PENDIENTES' && (
                                    <th style={{ width: '40px', textAlign: 'center', padding: '0.45rem 0.5rem' }}>
                                        <button
                                            onClick={handleSelectAllPending}
                                            disabled={!permFlags.can_manage_conciliacion || selectableFilteredPendientes.length === 0}
                                            style={{
                                                background: 'none',
                                                color: 'var(--primary)',
                                                padding: 0,
                                                opacity: (!permFlags.can_manage_conciliacion || selectableFilteredPendientes.length === 0) ? 0.35 : 1,
                                                cursor: (!permFlags.can_manage_conciliacion || selectableFilteredPendientes.length === 0) ? 'not-allowed' : 'pointer'
                                            }}
                                            title="Seleccionar / Deseleccionar todos los pendientes conciliables (omite post-corte)"
                                        >
                                            {selectableFilteredPendientes.length > 0 && selectableFilteredPendientes.every(p => selectedPendingKeys.has(p.key)) ? (
                                                <CheckSquare size={16} />
                                            ) : (
                                                <Square size={16} />
                                            )}
                                        </button>
                                    </th>
                                )}
                                <th style={{ padding: '0.45rem 0.5rem', textAlign: 'left', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em' }}>FECHA</th>
                                <th style={{ padding: '0.45rem 0.5rem', textAlign: 'center', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em' }}>TIPO</th>
                                <th style={{ padding: '0.45rem 0.5rem', textAlign: 'left', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em' }}>DOCUMENTO</th>
                                <th style={{ padding: '0.45rem 0.5rem', textAlign: 'left', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em' }}>CONCEPTO</th>
                                <th style={{ padding: '0.45rem 0.5rem', textAlign: 'left', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em' }}>BENEFICIARIO</th>
                                <th style={{ padding: '0.45rem 0.5rem', textAlign: 'right', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em' }}>MONTO</th>
                                {activeTab === 'MOVIMIENTOS' && (
                                    <th style={{ padding: '0.45rem 0.5rem', textAlign: 'center', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em' }}>APLICADO</th>
                                )}
                                <th style={{ padding: '0.45rem 0.5rem', textAlign: 'center', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em' }}>ACCIONES</th>
                            </tr>
                        </thead>
                        <tbody>
                            {loading ? (
                                <tr>
                                    <td colSpan={8} style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--text-muted)' }}>
                                        <RefreshCw size={22} className="animate-spin" style={{ margin: '0 auto 0.5rem' }} />
                                        Cargando registros de conciliación...
                                    </td>
                                </tr>
                            ) : (activeTab === 'MOVIMIENTOS' ? filteredMovimientos : filteredPendientes).length === 0 ? (
                                <tr>
                                    <td colSpan={8} style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--text-muted)' }}>
                                        No se encontraron {activeTab === 'MOVIMIENTOS' ? 'movimientos conciliados' : 'documentos pendientes'} en el periodo seleccionado.
                                    </td>
                                </tr>
                            ) : (
                                (activeTab === 'MOVIMIENTOS' ? filteredMovimientos : filteredPendientes).map((row, idx) => {
                                    const isSelected = selectedPendingKeys.has(row.key);
                                    const isRowClosed = Boolean(
                                        resumen.periodo_cerrado_hasta &&
                                        (row.cruce_id
                                            ? (row.fecha_aplicado_ymd && row.fecha_aplicado_ymd <= resumen.periodo_cerrado_hasta)
                                            : ((row.fecha_aplicado_ymd && row.fecha_aplicado_ymd <= resumen.periodo_cerrado_hasta) ||
                                               (row.fecha_ymd && row.fecha_ymd <= resumen.periodo_cerrado_hasta && activeTab === 'MOVIMIENTOS')))
                                    );
                                    const agingMeta = activeTab === 'PENDIENTES' && row.origen_tipo === 'CK' && row.dias_circulacion !== undefined && row.dias_circulacion !== null
                                        ? getAgingBadgeMeta(row)
                                        : null;
                                    const isAppliedAfterCutoff = activeTab === 'PENDIENTES' && isPendingPostCutoff(row);
                                    const isPendingTransferCpApplied = activeTab === 'PENDIENTES' && !isAppliedAfterCutoff && Boolean(row.es_transferencia_interna && row.transfer_contraparte?.conciliado);
                                    const isPostDatedRow = activeTab === 'PENDIENTES' && Boolean(row.fecha_ymd && row.fecha_ymd > todayStr);
                                    const hasReceipt = row.origen_tipo === 'MOV' && (row.comprobantes_count > 0 || row.comprobante_url || row.signed_url);

                                    return (
                                        <tr
                                            key={row.key || idx}
                                            style={{
                                                borderBottom: '1px solid rgba(255,255,255,0.05)',
                                                background: isSelected
                                                    ? 'rgba(37, 99, 235, 0.1)'
                                                    : (isPendingTransferCpApplied ? 'rgba(139, 92, 246, 0.09)' : 'transparent'),
                                                transition: 'background 0.15s'
                                            }}
                                        >
                                            {activeTab === 'PENDIENTES' && (
                                                <td style={{ textAlign: 'center', padding: '0.45rem 0.5rem' }}>
                                                    <button
                                                        onClick={() => handleTogglePending(row.key)}
                                                        disabled={isAppliedAfterCutoff || !permFlags.can_manage_conciliacion}
                                                        title={isAppliedAfterCutoff
                                                            ? `Ya conciliado el ${row.fecha_aplicado_display || formatYmdToDisplay(row.fecha_aplicado_ymd)} (posterior al corte); no se puede re-aplicar`
                                                            : (!permFlags.can_manage_conciliacion ? 'Sin permiso para conciliar' : 'Seleccionar documento')}
                                                        style={{
                                                            background: 'none',
                                                            color: isSelected ? 'var(--primary)' : 'var(--text-muted)',
                                                            padding: 0,
                                                            opacity: (isAppliedAfterCutoff || !permFlags.can_manage_conciliacion) ? 0.3 : 1,
                                                            cursor: (isAppliedAfterCutoff || !permFlags.can_manage_conciliacion) ? 'not-allowed' : 'pointer'
                                                        }}
                                                    >
                                                        {isSelected ? <CheckSquare size={16} /> : <Square size={16} />}
                                                    </button>
                                                </td>
                                            )}
                                            <td style={{ padding: '0.45rem 0.5rem', fontWeight: '500' }}>
                                                <div>{row.fecha_display || '-'}</div>
                                                {isPostDatedRow && (
                                                    <span style={{
                                                        display: 'inline-block',
                                                        marginTop: '2px',
                                                        fontSize: '0.65rem',
                                                        fontWeight: 700,
                                                        padding: '0.08rem 0.35rem',
                                                        borderRadius: '4px',
                                                        background: 'rgba(245, 158, 11, 0.16)',
                                                        color: '#fbbf24',
                                                        border: '1px solid rgba(245, 158, 11, 0.4)'
                                                    }}>
                                                        Posfechado
                                                    </span>
                                                )}
                                            </td>
                                            <td style={{ padding: '0.45rem 0.5rem', textAlign: 'center' }}>
                                                {renderTipoBadge(row.tipo, row.tipo_remesa_descripcion)}
                                            </td>
                                            <td style={{ padding: '0.45rem 0.5rem', fontFamily: 'monospace', fontWeight: '600' }}>
                                                <div>{row.documento || '-'}</div>
                                                {isAppliedAfterCutoff && (
                                                    <span style={{
                                                        display: 'inline-block',
                                                        marginTop: '2px',
                                                        fontFamily: 'inherit',
                                                        fontSize: '0.66rem',
                                                        fontWeight: 700,
                                                        padding: '0.08rem 0.35rem',
                                                        borderRadius: '4px',
                                                        background: 'rgba(59, 130, 246, 0.14)',
                                                        color: '#93c5fd',
                                                        border: '1px solid rgba(59, 130, 246, 0.35)'
                                                    }}>
                                                        Apl. posterior ({row.fecha_aplicado_display || formatYmdToDisplay(row.fecha_aplicado_ymd)})
                                                    </span>
                                                )}
                                                {row.es_transferencia_interna && (
                                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '3px', marginTop: '2px', fontFamily: 'inherit' }}>
                                                        <span style={{
                                                            fontSize: '0.67rem',
                                                            fontWeight: 700,
                                                            padding: '0.1rem 0.35rem',
                                                            borderRadius: '4px',
                                                            background: 'rgba(139, 92, 246, 0.18)',
                                                            color: '#c4b5fd',
                                                            border: '1px solid rgba(139, 92, 246, 0.35)'
                                                        }}>
                                                            ⇄ {row.transfer_contraparte?.intercompany ? 'Inter-Empresa' : 'Transf. Interna'}
                                                        </span>
                                                        {row.transfer_contraparte && (
                                                            <span style={{
                                                                fontSize: '0.66rem',
                                                                fontWeight: isPendingTransferCpApplied ? 700 : 600,
                                                                padding: '0.1rem 0.35rem',
                                                                borderRadius: '4px',
                                                                background: isPendingTransferCpApplied
                                                                    ? 'rgba(245, 158, 11, 0.18)'
                                                                    : (row.transfer_contraparte.conciliado ? 'rgba(16, 185, 129, 0.14)' : 'rgba(245, 158, 11, 0.14)'),
                                                                color: isPendingTransferCpApplied
                                                                    ? '#fbbf24'
                                                                    : (row.transfer_contraparte.conciliado ? '#34d399' : '#fbbf24'),
                                                                border: isPendingTransferCpApplied ? '1px solid rgba(245, 158, 11, 0.45)' : 'none'
                                                            }}>
                                                                {Number(row.cargo) > 0 ? '→' : '←'} {row.transfer_contraparte.banco_nombre} #{row.transfer_contraparte.numero_cuenta}{' '}
                                                                {isPendingTransferCpApplied
                                                                    ? `(Apl. ${row.transfer_contraparte.fecha_aplicado_display || 'Sí'} · Pendiente aquí)`
                                                                    : `(${row.transfer_contraparte.conciliado ? 'Conc.' : 'Pend.'})`}
                                                            </span>
                                                        )}
                                                    </div>
                                                )}
                                                {agingMeta && (
                                                    <span style={{
                                                        display: 'inline-block',
                                                        marginTop: '2px',
                                                        fontFamily: 'inherit',
                                                        fontSize: '0.68rem',
                                                        fontWeight: 700,
                                                        padding: '0.1rem 0.35rem',
                                                        borderRadius: '4px',
                                                        background: agingMeta.bg,
                                                        color: agingMeta.color,
                                                        border: `1px solid ${agingMeta.border}`
                                                    }}>
                                                        {row.dias_circulacion}d · {agingMeta.text}
                                                    </span>
                                                )}
                                                {activeTab === 'MOVIMIENTOS' && row.cruce_id && (
                                                    <span style={{
                                                        display: 'inline-block',
                                                        marginTop: '2px',
                                                        fontFamily: 'inherit',
                                                        fontSize: '0.68rem',
                                                        fontWeight: 700,
                                                        padding: '0.1rem 0.35rem',
                                                        borderRadius: '4px',
                                                        background: 'rgba(99, 102, 241, 0.16)',
                                                        color: '#a5b4fc',
                                                        border: '1px solid rgba(99, 102, 241, 0.35)'
                                                    }}>
                                                        Cruce #{row.cruce_id} ({formatCruceTipoLabel(row.cruce_tipo)})
                                                    </span>
                                                )}
                                            </td>
                                            <td style={{ padding: '0.45rem 0.5rem', maxWidth: '300px', overflow: 'hidden', textOverflow: 'ellipsis' }} title={row.concepto}>
                                                {row.concepto || '-'}
                                            </td>
                                            <td style={{ padding: '0.45rem 0.5rem', maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis', color: 'var(--text-muted)' }} title={row.beneficiario}>
                                                {row.beneficiario || '-'}
                                            </td>
                                            <td style={{ padding: '0.45rem 0.5rem', textAlign: 'right', fontWeight: '700', color: row.origen_tipo === 'CK' || Number(row.cargo) > 0 ? '#ef4444' : '#10b981' }}>
                                                ${formatMoney(row.monto_display)}
                                            </td>
                                            {activeTab === 'MOVIMIENTOS' && (
                                                <td style={{ padding: '0.45rem 0.5rem', textAlign: 'center', color: '#10b981', fontWeight: '500' }}>
                                                    {row.fecha_aplicado_display || '-'}
                                                </td>
                                            )}
                                            <td style={{ padding: '0.45rem 0.5rem', textAlign: 'center' }}>
                                                <div style={{ display: 'flex', gap: '0.35rem', justifyContent: 'center', alignItems: 'center' }}>
                                                    <button
                                                        onClick={() => { setSelectedItem(row); setShowDetailModal(true); }}
                                                        className="icon-btn"
                                                        title="Ver detalle del documento"
                                                        style={{ padding: '4px' }}
                                                    >
                                                        <Eye size={15} />
                                                    </button>
                                                    {hasReceipt && (
                                                        <button
                                                            type="button"
                                                            onClick={() => openReceiptLightbox(row, 0, 'Movimiento Bancario')}
                                                            className="icon-btn"
                                                            title={`Ver comprobante(s) (${row.comprobantes_count || row.comprobantes?.length || 1})`}
                                                            style={{ padding: '4px', color: '#38bdf8', display: 'inline-flex', alignItems: 'center', gap: '2px', fontSize: '0.72rem' }}
                                                        >
                                                            <Paperclip size={14} />
                                                            <span>{row.comprobantes_count || row.comprobantes?.length || 1}</span>
                                                        </button>
                                                    )}
                                                    {!row.es_contabilizado && !isRowClosed ? (
                                                        <button
                                                            onClick={() => handleOpenEdit(row)}
                                                            className="icon-btn"
                                                            title="Editar documento, concepto o fechas"
                                                            style={{ padding: '4px' }}
                                                        >
                                                            <Edit2 size={15} />
                                                        </button>
                                                    ) : (
                                                        <span title={row.es_contabilizado ? 'Contabilizado' : 'Período cerrado'} style={{ color: 'var(--text-muted)', padding: '4px' }}>
                                                            <Lock size={14} />
                                                        </span>
                                                    )}
                                                    {activeTab === 'MOVIMIENTOS' ? (
                                                        <>
                                                            {!isRowClosed && (
                                                                <button
                                                                    onClick={() => handleDesconciliar(row)}
                                                                    disabled={submitting}
                                                                    className="icon-btn"
                                                                    title={row.cruce_id ? `Desconciliar Cruce Agrupado #${row.cruce_id} (devuelve a Pendientes)` : 'Desconciliar (devuelve a Pendientes; no elimina el movimiento)'}
                                                                    style={{ padding: '4px', color: '#f59e0b' }}
                                                                >
                                                                    {row.cruce_id ? <Unlink size={15} /> : <Undo2 size={15} />}
                                                                </button>
                                                            )}
                                                            {permFlags.can_delete_movimiento && permFlags.can_manage_conciliacion && row.origen_tipo === 'MOV' && !row.es_contabilizado && !row.transfer_contraparte?.es_contabilizado && !isRowClosed && !row.cruce_id && (
                                                                <button
                                                                    onClick={() => handleDeleteMovement(row)}
                                                                    disabled={submitting}
                                                                    className="icon-btn"
                                                                    title={row.es_transferencia_interna ? 'Desconciliar y eliminar transferencia interna en ambas cuentas' : 'Desconciliar y eliminar movimiento directamente'}
                                                                    style={{ padding: '4px', color: '#ef4444' }}
                                                                >
                                                                    <Trash2 size={15} />
                                                                </button>
                                                            )}
                                                        </>
                                                    ) : (
                                                        <>
                                                            {isAppliedAfterCutoff ? (
                                                                <span
                                                                    title={`Ya conciliado en fecha posterior al corte (${row.fecha_aplicado_display || formatYmdToDisplay(row.fecha_aplicado_ymd)})`}
                                                                    style={{ fontSize: '0.69rem', color: '#93c5fd', fontWeight: 600, padding: '0 4px' }}
                                                                >
                                                                    Post-corte
                                                                </span>
                                                            ) : permFlags.can_manage_conciliacion && isPendingTransferCpApplied ? (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleConciliarTransferenciaPendiente(row, { preferCounterpartyDate: false })}
                                                                    disabled={submitting}
                                                                    className="btn-primary"
                                                                    title="Aplicar esta transferencia en la cuenta actual"
                                                                    style={{
                                                                        height: '26px',
                                                                        padding: '0 0.5rem',
                                                                        fontSize: '0.7rem',
                                                                        background: '#10b981',
                                                                        display: 'inline-flex',
                                                                        alignItems: 'center',
                                                                        gap: '3px',
                                                                        whiteSpace: 'nowrap'
                                                                    }}
                                                                >
                                                                    <Check size={12} /> Aplicar
                                                                </button>
                                                            ) : permFlags.can_manage_conciliacion ? (
                                                                <button
                                                                    onClick={() => handleConciliarSingle(row)}
                                                                    disabled={submitting}
                                                                    className="icon-btn"
                                                                    title="Conciliar individualmente"
                                                                    style={{ padding: '4px', color: '#10b981' }}
                                                                >
                                                                    <Check size={15} />
                                                                </button>
                                                            ) : null}
                                                            {permFlags.can_delete_movimiento && !isAppliedAfterCutoff && row.origen_tipo === 'MOV' && !row.es_contabilizado && !row.transfer_contraparte?.es_contabilizado && !isRowClosed && !row.cruce_id && (!row.transfer_contraparte?.conciliado || permFlags.can_manage_conciliacion) && (
                                                                <button
                                                                    onClick={() => handleDeleteMovement(row)}
                                                                    disabled={submitting}
                                                                    className="icon-btn"
                                                                    title={row.es_transferencia_interna
                                                                        ? (row.transfer_contraparte?.conciliado
                                                                            ? 'Desconciliar contraparte y eliminar transferencia interna en ambas cuentas'
                                                                            : 'Eliminar transferencia interna en ambas cuentas')
                                                                        : 'Eliminar movimiento pendiente'}
                                                                    style={{ padding: '4px', color: '#ef4444' }}
                                                                >
                                                                    <Trash2 size={15} />
                                                                </button>
                                                            )}
                                                        </>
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
            )}

            {/* ── MODAL 1: IMPORTADOR DE EXTRACTO BANCARIO MULTIBANCO ── */}
            <Modal
                open={showImportModal}
                onClose={handleRequestCloseImportModal}
                title="Importar Extracto Bancario Multibanco (Excel / CSV / PDF / Imágenes IA)"
                size="xl"
                footer={(
                    <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
                        <div>
                            {parsedExtract && (() => {
                                const needConfirmCount = parsedExtract.transacciones.filter((t, i) => isRowPendingConfirmation(t, i)).length;
                                const readyMatchesCount = parsedExtract.transacciones.filter((t, i) => isMatchReadyForBulkApply(t, i)).length;
                                return (
                                    <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                        Total: <strong>{parsedExtract.total_procesadas}</strong> |{' '}
                                        Coincidencias: <strong style={{ color: '#10b981' }}>{readyMatchesCount}</strong> |{' '}
                                        {needConfirmCount > 0 && (
                                            <>Pendientes de confirmar: <strong style={{ color: '#fbbf24' }}>{needConfirmCount}</strong> |{' '}</>
                                        )}
                                        Duplicados: <strong style={{ color: '#f59e0b' }}>{parsedExtract.resumen_extracto?.duplicados_probables || 0}</strong> |{' '}
                                        Seleccionados: <strong>{selectedExtractIndices.size}</strong>
                                    </span>
                                );
                            })()}
                        </div>
                        <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
                            <button onClick={handleRequestCloseImportModal} className="btn-secondary" disabled={submitting}>
                                Cerrar
                            </button>
                            {parsedExtract && parsedExtract.transacciones && (() => {
                                const readyMatchesCount = parsedExtract.transacciones.filter((t, i) => isMatchReadyForBulkApply(t, i)).length;
                                return (
                                    <>
                                        {selectedExtractIndices.size > 0 && (
                                            <button
                                                onClick={handleBulkCreateAndApplyExtract}
                                                disabled={submitting}
                                                className="btn-primary"
                                                style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)' }}
                                            >
                                                <Plus size={15} /> {submitting ? 'Procesando lote...' : `Procesar Seleccionados (${selectedExtractIndices.size})`}
                                            </button>
                                        )}
                                        {readyMatchesCount > 0 && (
                                            <button
                                                onClick={handleConciliarMatchesExtracto}
                                                disabled={submitting}
                                                className="btn-primary"
                                                style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', background: '#10b981' }}
                                            >
                                                <Sparkles size={15} /> Conciliar Coincidencias ({readyMatchesCount})
                                            </button>
                                        )}
                                    </>
                                );
                            })()}
                        </div>
                    </div>
                )}
            >
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                    <div style={{ display: 'flex', gap: '0.85rem', flexWrap: 'wrap', alignItems: 'center', background: 'rgba(255,255,255,0.03)', padding: '0.85rem', borderRadius: 'var(--border-radius)' }}>
                        <div style={{ flex: '1 1 190px', minWidth: 0 }}>
                            <label style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: '0.25rem', display: 'block' }}>Formato del Banco:</label>
                            <select
                                value={importBank}
                                onChange={e => setImportBank(e.target.value)}
                                style={{ width: '100%', height: '36px', fontSize: '0.825rem' }}
                            >
                                <option value="AUTO">-- Auto Detección Inteligente --</option>
                                <option value="PROMERICA">Banco Promerica</option>
                                <option value="BAC">BAC Credomatic</option>
                                <option value="DAVIVIENDA">Banco Davivienda</option>
                                <option value="HIPOTECARIO">Banco Hipotecario</option>
                                <option value="CUSCATLAN">Banco Cuscatlán</option>
                                <option value="AGRICOLA">Banco Agrícola</option>
                                <option value="ATLANTIDA">Banco Atlántida</option>
                                <option value="ABANK">Banco Abank / Constelación</option>
                            </select>
                        </div>

                        <div style={{ flex: '2 1 240px', minWidth: 0 }}>
                            <label style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: '0.25rem', display: 'block' }}>
                                Cargar Excel/CSV o PDF (≤15MB) / Imágenes IA (1-10, ≤10MB c/u):
                            </label>
                            <input
                                type="file"
                                accept=".xlsx,.xls,.csv,.pdf,image/png,image/jpeg,image/webp"
                                multiple
                                onChange={handleFileUpload}
                                style={{ width: '100%', fontSize: '0.8rem' }}
                            />
                        </div>

                        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignSelf: 'flex-end' }}>
                            {permFlags.can_manage_reglas && (
                                <button
                                    type="button"
                                    onClick={handleOpenReglasModal}
                                    className="btn-secondary"
                                    style={{ height: '36px', display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.8rem' }}
                                >
                                    <Sliders size={14} /> Reglas IA
                                </button>
                            )}
                            <button
                                onClick={handleParseExtracto}
                                disabled={isParsing || (importMode === 'AI_MEDIA' ? importFiles.length === 0 : !importRawText.trim())}
                                className="btn-primary"
                                style={{ height: '36px', display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.825rem' }}
                            >
                                {isParsing ? <RefreshCw size={15} className="animate-spin" /> : <Sparkles size={15} />}
                                {isParsing
                                    ? (importMode === 'AI_MEDIA' ? 'Analizando con Gemini IA...' : 'Analizando...')
                                    : (importMode === 'AI_MEDIA' ? 'Analizar PDF/Imágenes con IA' : 'Analizar Extracto')}
                            </button>
                        </div>
                    </div>

                    {importMode === 'AI_MEDIA' && importFiles.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', padding: '0.6rem 0.75rem', borderRadius: 'var(--border-radius)', background: 'rgba(139, 92, 246, 0.1)', border: '1px solid rgba(139, 92, 246, 0.3)', alignItems: 'center' }}>
                            <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#c4b5fd', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                                <FileText size={14} /> Archivos IA ({importFiles.length}):
                            </span>
                            {importFiles.map((f, idx) => (
                                <span key={idx} style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '0.35rem',
                                    padding: '0.2rem 0.5rem',
                                    borderRadius: '999px',
                                    fontSize: '0.74rem',
                                    background: 'rgba(0,0,0,0.25)',
                                    border: '1px solid rgba(255,255,255,0.12)'
                                }}>
                                    <span>{f.nombre_original}</span>
                                    <span style={{ color: 'var(--text-muted)', fontSize: '0.68rem' }}>
                                        ({(Number(f.sizeBytes || 0) / (1024 * 1024)).toFixed(2)} MB)
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => handleRemoveImportFile(idx)}
                                        style={{ background: 'none', border: 'none', padding: 0, color: '#f87171', cursor: 'pointer', display: 'inline-flex' }}
                                        title="Quitar archivo"
                                    >
                                        <X size={13} />
                                    </button>
                                </span>
                            ))}
                        </div>
                    )}

                    <div>
                        <label style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: '0.25rem', display: 'block' }}>
                            O pega directamente aquí las filas copiadas de tu Excel o Banca en Línea:
                        </label>
                        <textarea
                            rows={3}
                            placeholder="Pega aquí las filas copiadas (Ctrl+V)... Ejemplo: 28/08/2026   10004567   REMESA CUENTA CORRIENTE SERSAPROSA   $250.00"
                            value={importRawText}
                            onChange={e => {
                                setImportRawText(e.target.value);
                                if (e.target.value.trim() && importMode === 'AI_MEDIA') {
                                    setImportMode('TEXT');
                                    setImportFiles([]);
                                }
                            }}
                            style={{ width: '100%', fontFamily: 'monospace', fontSize: '0.78rem', padding: '0.5rem' }}
                        />
                    </div>

                    {parsedExtract && parsedExtract.transacciones && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                            {/* Diagnóstico del extracto + metadata IA/Reglas */}
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.55rem', padding: '0.65rem 0.85rem', borderRadius: 'var(--border-radius)', background: 'rgba(37, 99, 235, 0.08)', border: '1px solid rgba(37, 99, 235, 0.25)', fontSize: '0.76rem', alignItems: 'center' }}>
                                {parsedExtract.origen_parser && (
                                    <span style={{ padding: '0.12rem 0.45rem', borderRadius: '4px', background: 'rgba(139, 92, 246, 0.2)', color: '#c4b5fd', fontWeight: 700 }}>
                                        {parsedExtract.origen_parser}
                                    </span>
                                )}
                                {parsedExtract.banco_detectado && (
                                    <span>Banco: <strong>{parsedExtract.banco_detectado}</strong></span>
                                )}
                                {parsedExtract.moneda && (
                                    <span>Moneda: <strong>{parsedExtract.moneda}</strong></span>
                                )}
                                {parsedExtract.model_used && (
                                    <span style={{ color: 'var(--text-muted)' }}>Modelo: <strong>{parsedExtract.model_used}</strong></span>
                                )}
                                {parsedExtract.paginas_procesadas !== undefined && parsedExtract.paginas_procesadas !== null && (
                                    <span>Páginas: <strong>{parsedExtract.paginas_procesadas}</strong></span>
                                )}
                                {Number(parsedExtract.reglas_aplicadas_count || 0) > 0 && (
                                    <span style={{ padding: '0.12rem 0.45rem', borderRadius: '4px', background: 'rgba(16, 185, 129, 0.18)', color: '#34d399', fontWeight: 700 }}>
                                        Reglas IA aplicadas: {parsedExtract.reglas_aplicadas_count}
                                    </span>
                                )}
                                {Number(parsedExtract.resumen_extracto?.transferencias_internas_detectadas || 0) > 0 && (
                                    <span style={{ padding: '0.12rem 0.45rem', borderRadius: '4px', background: 'rgba(139, 92, 246, 0.2)', color: '#c4b5fd', fontWeight: 700 }}>
                                        ⇄ Transf. Internas: {parsedExtract.resumen_extracto.transferencias_internas_detectadas}
                                    </span>
                                )}
                                {(() => {
                                    const needConfirmPillCount = parsedExtract.transacciones.filter((t, i) => isRowPendingConfirmation(t, i)).length;
                                    return needConfirmPillCount > 0 ? (
                                        <span style={{ padding: '0.12rem 0.45rem', borderRadius: '4px', background: 'rgba(245, 158, 11, 0.2)', color: '#fbbf24', fontWeight: 700 }}>
                                            {needConfirmPillCount} pendiente(s) de confirmar
                                        </span>
                                    ) : null;
                                })()}
                                <span>Cargos Extracto: <strong style={{ color: '#ef4444' }}>${formatMoney(parsedExtract.resumen_extracto?.total_cargos)}</strong></span>
                                <span>·</span>
                                <span>Abonos Extracto: <strong style={{ color: '#10b981' }}>${formatMoney(parsedExtract.resumen_extracto?.total_abonos)}</strong></span>
                                {parsedExtract.resumen_extracto?.balance_chain?.verificada && (
                                    <>
                                        <span>·</span>
                                        <span style={{ color: parsedExtract.resumen_extracto.balance_chain.inconsistencias > 0 ? '#f59e0b' : '#34d399' }}>
                                            Cadena de saldos ({parsedExtract.resumen_extracto.balance_chain.orden}): {parsedExtract.resumen_extracto.balance_chain.inconsistencias === 0 ? 'Verificada ✓' : `${parsedExtract.resumen_extracto.balance_chain.inconsistencias} alerta(s)`}
                                            {parsedExtract.resumen_extracto.balance_chain.saldo_final_extracto !== null && ` · Saldo final: $${formatMoney(parsedExtract.resumen_extracto.balance_chain.saldo_final_extracto)}`}
                                        </span>
                                    </>
                                )}
                                {parsedExtract.extracto_ya_importado && (
                                    <span style={{ color: '#fbbf24', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                                        <AlertTriangle size={14} /> Este archivo ya fue importado anteriormente ({formatSvDateTime(parsedExtract.extracto_ya_importado.created_at)})
                                    </span>
                                )}
                                <div style={{ marginLeft: 'auto', display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                                    <button
                                        type="button"
                                        onClick={() => setShowImportCruceBuilder(v => !v)}
                                        className="btn-secondary"
                                        style={{ height: '24px', padding: '0 0.55rem', fontSize: '0.72rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                                    >
                                        <Layers size={12} /> {showImportCruceBuilder ? 'Ocultar Cruce Manual' : 'Cruce Agrupado Manual (N:1 / 1:N)'}
                                    </button>
                                    {parsedExtract.filas_descartadas?.length > 0 && (
                                        <button
                                            type="button"
                                            onClick={() => setShowDiscardedRows(v => !v)}
                                            className="btn-secondary"
                                            style={{ height: '24px', padding: '0 0.5rem', fontSize: '0.72rem' }}
                                        >
                                            {showDiscardedRows ? 'Ocultar' : 'Ver'} {parsedExtract.filas_descartadas.length} fila(s) omitida(s)
                                        </button>
                                    )}
                                </div>
                            </div>

                            {/* Sugerencias automáticas de cruces agrupados (N:1 / 1:N) */}
                            {Array.isArray(parsedExtract.sugerencias_cruces_agrupados) && parsedExtract.sugerencias_cruces_agrupados.length > 0 && (
                                <div style={{ padding: '0.65rem 0.85rem', borderRadius: 'var(--border-radius)', background: 'rgba(99, 102, 241, 0.1)', border: '1px solid rgba(99, 102, 241, 0.35)', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                                    <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#a5b4fc', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                                        <Layers size={14} /> Sugerencias de Cruce Agrupado Detectadas ({parsedExtract.sugerencias_cruces_agrupados.length})
                                    </div>
                                    {parsedExtract.sugerencias_cruces_agrupados.map((sug, sIdx) => {
                                        const applied = appliedSugerenciaIdxs.has(sIdx);
                                        return (
                                            <div key={sIdx} style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', padding: '0.45rem 0.6rem', borderRadius: '6px', background: 'rgba(0,0,0,0.2)', fontSize: '0.75rem' }}>
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                                    <div>
                                                        <strong>{formatCruceTipoLabel(sug.tipo_cruce)} · {sug.direccion}</strong> · Monto: <strong>${formatMoney(sug.monto_total)}</strong>
                                                    </div>
                                                    <div style={{ color: 'var(--text-muted)', fontSize: '0.72rem' }}>
                                                        {sug.nota_sugerida || `${(sug.libro_items || []).length} partida(s) libros ↔ ${(sug.banco_items || []).length} fila(s) banco`}
                                                    </div>
                                                </div>
                                                {applied ? (
                                                    <span style={{ color: '#10b981', fontWeight: 700 }}>✓ Aplicado</span>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        disabled={submitting}
                                                        onClick={() => handleApplySugerenciaCruce(sug, sIdx)}
                                                        className="btn-primary"
                                                        style={{ height: '28px', padding: '0 0.7rem', fontSize: '0.74rem', background: '#10b981' }}
                                                    >
                                                        Aplicar Sugerencia
                                                    </button>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            )}

                            {/* Constructor Manual de Cruce Agrupado dentro del Importador */}
                            {showImportCruceBuilder && (
                                <div style={{ padding: '0.75rem', borderRadius: 'var(--border-radius)', background: 'rgba(16, 185, 129, 0.06)', border: '1px solid rgba(16, 185, 129, 0.3)', display: 'flex', flexDirection: 'column', gap: '0.6rem', fontSize: '0.76rem' }}>
                                    <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                                        <strong style={{ color: '#6ee7b7' }}>Constructor Manual de Cruce Agrupado (Extracto ↔ Pendientes Libros)</strong>
                                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', alignItems: 'center' }}>
                                            <span>Banco ({importCruceSummary.selectedBank.length}): <strong>${formatMoney(importCruceSummary.sumBanco)}</strong></span>
                                            <span>Libros ({importCruceSummary.selectedLibro.length}): <strong>${formatMoney(importCruceSummary.sumLibro)}</strong></span>
                                            <span style={{ color: Math.abs(importCruceSummary.diff) <= 0.005 ? '#10b981' : '#f87171', fontWeight: 700 }}>
                                                Dif: ${formatMoney(importCruceSummary.diff)}
                                            </span>
                                            <button
                                                type="button"
                                                disabled={!importCruceSummary.isValid || submitting}
                                                onClick={handleCreateManualImportCruce}
                                                className="btn-primary"
                                                style={{ height: '28px', padding: '0 0.75rem', fontSize: '0.74rem' }}
                                            >
                                                {importCruceSummary.tipoCruce ? `Crear Cruce ${formatCruceTipoLabel(importCruceSummary.tipoCruce)}` : 'Seleccione N:1 / 1:N / N:M'}
                                            </button>
                                        </div>
                                    </div>
                                    <div className="form-grid form-grid-2" style={{ gap: '0.65rem' }}>
                                        <div style={{ maxHeight: '150px', overflowY: 'auto', border: '1px solid var(--border)', borderRadius: '6px', padding: '0.4rem' }}>
                                            <div style={{ fontWeight: 700, marginBottom: '0.25rem', color: 'var(--text-muted)' }}>1. Filas del Extracto (sin procesar):</div>
                                            {parsedExtract.transacciones.map((t, idx) => {
                                                if (t.procesado || t.es_duplicado_probable) return null;
                                                const checked = importCruceExtractIndices.has(idx);
                                                return (
                                                    <label key={idx} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.2rem 0', cursor: 'pointer', fontSize: '0.74rem' }}>
                                                        <input
                                                            type="checkbox"
                                                            checked={checked}
                                                            onChange={() => {
                                                                setImportCruceExtractIndices(prev => {
                                                                    const n = new Set(prev);
                                                                    if (n.has(idx)) n.delete(idx);
                                                                    else n.add(idx);
                                                                    return n;
                                                                });
                                                            }}
                                                            style={{ width: '16px', height: '16px' }}
                                                        />
                                                        <span>{t.fecha} · {t.tipo} · {t.documento || 'S/D'} · <strong>${formatMoney(t.monto)}</strong> — {String(t.descripcion || '').slice(0, 35)}</span>
                                                    </label>
                                                );
                                            })}
                                        </div>
                                        <div style={{ maxHeight: '150px', overflowY: 'auto', border: '1px solid var(--border)', borderRadius: '6px', padding: '0.4rem' }}>
                                            <div style={{ fontWeight: 700, marginBottom: '0.25rem', color: 'var(--text-muted)' }}>2. Partidas Pendientes en Libros:</div>
                                            {pendientes.filter(p => !isPendingPostCutoff(p)).map(p => {
                                                const checked = importCruceLibroKeys.has(p.key);
                                                return (
                                                    <label key={p.key} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.2rem 0', cursor: 'pointer', fontSize: '0.74rem' }}>
                                                        <input
                                                            type="checkbox"
                                                            checked={checked}
                                                            onChange={() => {
                                                                setImportCruceLibroKeys(prev => {
                                                                    const n = new Set(prev);
                                                                    if (n.has(p.key)) n.delete(p.key);
                                                                    else n.add(p.key);
                                                                    return n;
                                                                });
                                                            }}
                                                            style={{ width: '16px', height: '16px' }}
                                                        />
                                                        <span>{p.fecha_display} · {getRowDirection(p)} · {p.origen_tipo}#{p.documento || p.id} · <strong>${formatMoney(p.monto_display || p.monto)}</strong></span>
                                                    </label>
                                                );
                                            })}
                                        </div>
                                    </div>
                                </div>
                            )}

                            {showDiscardedRows && parsedExtract.filas_descartadas?.length > 0 && (
                                <div style={{ maxHeight: '110px', overflowY: 'auto', padding: '0.5rem 0.75rem', borderRadius: '6px', background: 'rgba(245, 158, 11, 0.08)', border: '1px solid rgba(245, 158, 11, 0.25)', fontSize: '0.72rem' }}>
                                    {parsedExtract.filas_descartadas.map((fd, idx) => (
                                        <div key={idx}>Fila {fd.fila}: <strong>{fd.motivo}</strong> — {fd.contenido}</div>
                                    ))}
                                </div>
                            )}

                            {(() => {
                                const needConfirmCount = parsedExtract.transacciones.filter((t, i) => isRowPendingConfirmation(t, i)).length;
                                if (needConfirmCount === 0) return null;
                                return (
                                    <div style={{
                                        padding: '0.65rem 0.85rem',
                                        borderRadius: 'var(--border-radius)',
                                        background: 'rgba(245, 158, 11, 0.12)',
                                        border: '1px solid rgba(245, 158, 11, 0.45)',
                                        display: 'flex',
                                        alignItems: 'flex-start',
                                        gap: '0.6rem',
                                        flexWrap: 'wrap',
                                        fontSize: '0.78rem'
                                    }}>
                                        <AlertTriangle size={16} color="#fbbf24" style={{ flexShrink: 0, marginTop: '2px' }} />
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                            <strong style={{ color: '#fde68a' }}>
                                                Acción requerida: {needConfirmCount} transacción(es) pendiente(s) de confirmar
                                            </strong>
                                            <span style={{ color: 'var(--text-muted)', fontSize: '0.74rem' }}>
                                                Quedan como pendientes (sin conciliar ni crear) hasta que seleccione y confirme la transacción correcta en cada fila.
                                            </span>
                                        </div>
                                    </div>
                                );
                            })()}

                            <div className="table-responsive" style={{ maxHeight: '340px', overflowY: 'auto' }}>
                                <table style={{ minWidth: '1000px', width: '100%', fontSize: '0.8rem' }}>
                                    <thead>
                                        <tr style={{ borderBottom: '1px solid var(--border)', background: 'rgba(255,255,255,0.02)', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                                            <th style={{ width: '36px', textAlign: 'center', padding: '0.45rem 0.5rem' }}>
                                                <button
                                                    type="button"
                                                    onClick={handleSelectAllExtract}
                                                    style={{ background: 'none', color: 'var(--primary)', padding: 0 }}
                                                    title="Seleccionar / Deseleccionar todos"
                                                >
                                                    <CheckSquare size={15} />
                                                </button>
                                            </th>
                                            <th style={{ padding: '0.45rem 0.5rem' }}>FECHA</th>
                                            <th style={{ padding: '0.45rem 0.5rem' }}>DOC</th>
                                            <th style={{ padding: '0.45rem 0.5rem' }}>DESCRIPCIÓN / AUTOCLASIFICACIÓN</th>
                                            <th style={{ padding: '0.45rem 0.5rem', textAlign: 'right' }}>MONTO</th>
                                            <th style={{ padding: '0.45rem 0.5rem', textAlign: 'center' }}>TIPO</th>
                                            <th style={{ padding: '0.45rem 0.5rem' }}>ESTADO DE CRUCE</th>
                                            <th style={{ padding: '0.45rem 0.5rem', textAlign: 'center' }}>ACCIÓN</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {(() => {
                                            const claimedMatchKeyOwner = new Map();
                                            parsedExtract.transacciones.forEach((rowTx, rowIdx) => {
                                                if (rowTx?.match && !rowTx.es_duplicado_probable && rowTx.matchType !== 'ALERTA_DIFERENCIA_MONTO') {
                                                    claimedMatchKeyOwner.set(`${rowTx.match.origen_tipo}_${rowTx.match.id}`, rowIdx);
                                                }
                                            });
                                            return parsedExtract.transacciones.map((t, idx) => {
                                                const hasMatch = Boolean(t.match);
                                                const isSelected = selectedExtractIndices.has(idx);
                                                const isDup = Boolean(t.es_duplicado_probable);
                                                const isDiffAlert = t.matchType === 'ALERTA_DIFERENCIA_MONTO';
                                                const hasMultipleCandidates = Array.isArray(t.candidatos_match) && t.candidatos_match.length >= 2;
                                                const isMultiUnresolved = t.matchType === 'COINCIDENCIAS_MULTIPLES' && !hasMatch;
                                                const needsConfirmRow = isRowPendingConfirmation(t, idx);
                                                const canInlineEdit = !t.procesado && !hasMatch && !isDup && !isMultiUnresolved;
                                                const selectedCandidateKey = hasMatch && !isDup && !isDiffAlert
                                                    ? `${t.match.origen_tipo}_${t.match.id}`
                                                    : '';

                                                return (
                                                    <tr
                                                        key={idx}
                                                        style={{
                                                            borderBottom: '1px solid rgba(255,255,255,0.05)',
                                                            background: t.procesado
                                                                ? 'rgba(16, 185, 129, 0.12)'
                                                                : isDup
                                                                    ? 'rgba(245, 158, 11, 0.08)'
                                                                    : isDiffAlert
                                                                        ? 'rgba(239, 68, 68, 0.08)'
                                                                        : needsConfirmRow
                                                                            ? 'rgba(245, 158, 11, 0.1)'
                                                                            : hasMatch
                                                                                ? 'rgba(16, 185, 129, 0.06)'
                                                                                : isSelected
                                                                                    ? 'rgba(37, 99, 235, 0.05)'
                                                                                    : 'transparent'
                                                        }}
                                                    >
                                                        <td style={{ textAlign: 'center', padding: '0.45rem 0.5rem' }}>
                                                            <button
                                                                type="button"
                                                                disabled={t.procesado || isDup || isMultiUnresolved}
                                                                title={isMultiUnresolved ? 'Seleccione primero una coincidencia en esta fila o use "Nuevo" para crear un movimiento nuevo' : undefined}
                                                                onClick={() => handleToggleSelectExtract(idx)}
                                                                style={{ background: 'none', color: isSelected ? 'var(--primary)' : 'var(--text-muted)', padding: 0, opacity: (t.procesado || isDup || isMultiUnresolved) ? 0.35 : 1 }}
                                                            >
                                                                {isSelected ? <CheckSquare size={15} /> : <Square size={15} />}
                                                            </button>
                                                        </td>
                                                    <td style={{ padding: '0.45rem 0.5rem', whiteSpace: 'nowrap' }}>{t.fecha}</td>
                                                    <td style={{ padding: '0.45rem 0.5rem', fontFamily: 'monospace', fontWeight: '600' }}>{t.documento || '-'}</td>
                                                    <td style={{ padding: '0.45rem 0.5rem', maxWidth: '330px' }} title={t.descripcion}>
                                                        <div style={{ fontWeight: '500', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.descripcion}</div>
                                                        {t.regla_aplicada && (
                                                            <div style={{ fontSize: '0.7rem', color: '#34d399', fontWeight: 700, marginTop: '2px' }}>
                                                                Regla IA: {t.regla_aplicada.nombre}
                                                            </div>
                                                        )}
                                                        {canInlineEdit ? (
                                                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem', marginTop: '4px' }}>
                                                                <ConceptoAutocomplete
                                                                    value={t.concepto_limpio ?? t.conceptoSugerido ?? ''}
                                                                    onChange={(val) => updateExtractRowClassification(idx, { concepto_limpio: val })}
                                                                    onSelectMeta={(item) => {
                                                                        if (!item) return;
                                                                        const patch = {};
                                                                        if (item.cod_cta && !String(t.cod_cta || '').trim()) {
                                                                            patch.cod_cta = item.cod_cta;
                                                                        }
                                                                        if (!t.tipo_remesa_id && (item.tipo_remesa_id || item.tipo_remesa_codigo)) {
                                                                            const matchedTr = tiposRemesasCuenta.find(r =>
                                                                                (item.tipo_remesa_id && String(r.id) === String(item.tipo_remesa_id)) ||
                                                                                (item.tipo_remesa_codigo && String(r.codigo || r.id).toUpperCase() === String(item.tipo_remesa_codigo).toUpperCase())
                                                                            );
                                                                            if (matchedTr) {
                                                                                patch.tipo_remesa_id = matchedTr.id || null;
                                                                                patch.tipo_remesa_codigo = matchedTr.codigo || matchedTr.id;
                                                                            } else if (item.tipo_remesa_id) {
                                                                                patch.tipo_remesa_id = item.tipo_remesa_id;
                                                                                if (item.tipo_remesa_codigo) patch.tipo_remesa_codigo = item.tipo_remesa_codigo;
                                                                            }
                                                                        }
                                                                        if (Object.keys(patch).length > 0) {
                                                                            updateExtractRowClassification(idx, patch);
                                                                        }
                                                                    }}
                                                                    context={{
                                                                        cuenta_bancaria_id: selectedCuentaId || currentCuenta?.id,
                                                                        empresa_id: currentCuenta?.empresa_id || cuentaInfo?.empresa_id,
                                                                        banco_codigo: currentCuenta?.banco_codigo || cuentaInfo?.banco_codigo,
                                                                        signo: t.tipo === 'ABONO' ? 'ABONO' : 'CARGO',
                                                                        monto: t.monto !== undefined && t.monto !== null ? Number(t.monto) : undefined,
                                                                        concepto_banco: t.descripcion || undefined
                                                                    }}
                                                                    placeholder="Concepto limpio..."
                                                                    wrapperStyle={{ flex: '2 1 140px', width: 'auto', minWidth: '140px' }}
                                                                    inputStyle={{ height: '26px', fontSize: '0.72rem', padding: '0 0.4rem' }}
                                                                />
                                                                <input
                                                                    type="text"
                                                                    value={t.cod_cta || ''}
                                                                    placeholder="Cód. Cta"
                                                                    onChange={e => updateExtractRowClassification(idx, { cod_cta: e.target.value })}
                                                                    style={{ width: '80px', height: '26px', fontSize: '0.72rem', padding: '0 0.4rem' }}
                                                                />
                                                                <input
                                                                    type="text"
                                                                    value={t.num_partida || ''}
                                                                    placeholder="Partida"
                                                                    onChange={e => updateExtractRowClassification(idx, { num_partida: e.target.value })}
                                                                    style={{ width: '75px', height: '26px', fontSize: '0.72rem', padding: '0 0.4rem' }}
                                                                />
                                                            </div>
                                                        ) : (
                                                            <>
                                                                {(t.concepto_limpio || (t.conceptoSugerido && t.conceptoSugerido !== t.descripcion)) && (
                                                                    <div style={{ fontSize: '0.72rem', color: 'var(--primary)', opacity: 0.9 }}>
                                                                        ↳ {t.concepto_limpio || t.conceptoSugerido}
                                                                    </div>
                                                                )}
                                                                {(t.cod_cta || t.num_partida) && (
                                                                    <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                                                                        {t.cod_cta ? `Cta: ${t.cod_cta}` : ''}
                                                                        {t.cod_cta && t.num_partida ? ' · ' : ''}
                                                                        {t.num_partida ? `Partida: ${t.num_partida}` : ''}
                                                                    </div>
                                                                )}
                                                            </>
                                                        )}
                                                    </td>
                                                    <td style={{ padding: '0.45rem 0.5rem', textAlign: 'right', fontWeight: 'bold', color: t.tipo === 'CARGO' ? '#ef4444' : '#10b981', whiteSpace: 'nowrap' }}>
                                                        ${formatMoney(t.monto)}
                                                    </td>
                                                    <td style={{ padding: '0.45rem 0.5rem', textAlign: 'center' }}>
                                                        {canInlineEdit && tiposRemesasCuenta.length > 0 ? (
                                                            <select
                                                                value={t.tipo_remesa_codigo || (t.tipo === 'CARGO' ? 'NC' : 'RM')}
                                                                onChange={e => {
                                                                    const cod = e.target.value;
                                                                    const tr = tiposRemesasCuenta.find(r => String(r.codigo || r.id) === String(cod));
                                                                    const nextPatch = {
                                                                        tipo_remesa_codigo: cod,
                                                                        tipo_remesa_id: tr?.id || null
                                                                    };
                                                                    updateExtractRowClassification(idx, nextPatch);
                                                                    if (isTransferRemesaCode(cod)) {
                                                                        handleOpenAssignModal({ ...t, ...nextPatch }, idx, {
                                                                            ...nextPatch,
                                                                            es_transferencia_interna: true
                                                                        });
                                                                    }
                                                                }}
                                                                style={{ height: '26px', fontSize: '0.72rem', padding: '0 0.35rem', width: '78px' }}
                                                            >
                                                                {tiposRemesasCuenta.map(tr => (
                                                                    <option key={tr.codigo || tr.id} value={tr.codigo || tr.id}>
                                                                        {tr.codigo || tr.id}
                                                                    </option>
                                                                ))}
                                                            </select>
                                                        ) : (
                                                            renderTipoBadge(t.tipo_remesa_codigo || (t.tipo === 'CARGO' ? 'NC' : 'RM'))
                                                        )}
                                                    </td>
                                                    <td style={{ padding: '0.45rem 0.5rem' }}>
                                                        {t.procesado ? (
                                                            <span style={{ color: '#10b981', fontWeight: '600', display: 'flex', alignItems: 'center', gap: '0.2rem' }}>
                                                                <CheckCircle2 size={14} /> Conciliado en esta sesión
                                                            </span>
                                                        ) : isDup ? (
                                                            <span style={{ color: '#fbbf24', fontWeight: '600', display: 'flex', alignItems: 'center', gap: '0.2rem' }}>
                                                                <AlertTriangle size={14} /> Ya conciliado previamente ({t.match?.origen_tipo} #{t.match?.documento || t.match?.id})
                                                            </span>
                                                        ) : isDiffAlert ? (
                                                            <span style={{ color: '#ef4444', fontWeight: '600', display: 'flex', alignItems: 'center', gap: '0.2rem' }}>
                                                                <AlertCircle size={14} /> Doc coincide pero difiere por ${formatMoney(t.diferencia_monto)}
                                                            </span>
                                                        ) : isMultiUnresolved ? (
                                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                                                                    <span style={{
                                                                        fontSize: '0.68rem',
                                                                        fontWeight: 700,
                                                                        padding: '0.12rem 0.4rem',
                                                                        borderRadius: '4px',
                                                                        background: 'rgba(245, 158, 11, 0.22)',
                                                                        color: '#fde68a',
                                                                        border: '1px solid rgba(245, 158, 11, 0.45)',
                                                                        display: 'inline-flex',
                                                                        alignItems: 'center',
                                                                        gap: '3px'
                                                                    }}>
                                                                        <AlertTriangle size={11} /> PENDIENTE DE CONFIRMAR
                                                                    </span>
                                                                    <span style={{ color: '#fbbf24', fontWeight: 600, fontSize: '0.72rem' }}>
                                                                        · {t.candidatos_total || t.candidatos_match.length} coincidencias (${formatMoney(t.monto)})
                                                                    </span>
                                                                </div>
                                                                <select
                                                                    aria-label="Seleccionar pendiente coincidente"
                                                                    value=""
                                                                    onChange={e => handleSelectCandidateMatch(idx, e.target.value)}
                                                                    style={{ height: '28px', fontSize: '0.72rem', padding: '0 0.4rem', width: '100%', maxWidth: '310px', borderColor: 'rgba(245, 158, 11, 0.55)' }}
                                                                >
                                                                    <option value="">-- Elegir pendiente a conciliar ({t.candidatos_match.length}) --</option>
                                                                    {t.candidatos_match.map((cand) => {
                                                                        const cKey = `${cand.origen_tipo}_${cand.id}`;
                                                                        const ownerIdx = claimedMatchKeyOwner.get(cKey);
                                                                        const takenByOther = ownerIdx !== undefined && ownerIdx !== idx;
                                                                        const diffTag = cand.diff_dias === 0 ? 'mismo día' : (Number.isFinite(cand.diff_dias) && cand.diff_dias < 999 ? `±${cand.diff_dias}d` : '');
                                                                        const descShort = String(cand.concepto || cand.beneficiario || '').slice(0, 32);
                                                                        return (
                                                                            <option key={cKey} value={cKey} disabled={takenByOther}>
                                                                                {cand.fecha} · #{cand.documento || cand.id} · {descShort}{diffTag ? ` (${diffTag})` : ''}{takenByOther ? ' [Ya asignado]' : ''}
                                                                            </option>
                                                                        );
                                                                    })}
                                                                </select>
                                                                <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                                                                    Seleccione la transacción correcta para habilitar la conciliación.
                                                                </span>
                                                                {t.alerta_conciliado_similar && (
                                                                    <div style={{
                                                                        fontSize: '0.69rem',
                                                                        color: '#fca5a5',
                                                                        background: 'rgba(239, 68, 68, 0.1)',
                                                                        border: '1px solid rgba(239, 68, 68, 0.35)',
                                                                        borderRadius: '4px',
                                                                        padding: '0.25rem 0.45rem',
                                                                        lineHeight: 1.35
                                                                    }}>
                                                                        ⚠ Ya existe otro {t.tipo} de ${formatMoney(t.alerta_conciliado_similar.monto)} conciliado el {t.alerta_conciliado_similar.fecha_aplicado || t.alerta_conciliado_similar.fecha} (#{t.alerta_conciliado_similar.documento || t.alerta_conciliado_similar.id} · {String(t.alerta_conciliado_similar.concepto || '').slice(0, 34)}). Verifique que no esté ya conciliado antes de confirmar.
                                                                    </div>
                                                                )}
                                                            </div>
                                                        ) : hasMatch ? (
                                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                                                                {t.matchType === 'SUGERIDO_MONTO_UNICO' && !isSelected ? (
                                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                                                                        <span style={{
                                                                            fontSize: '0.68rem',
                                                                            fontWeight: 700,
                                                                            padding: '0.12rem 0.4rem',
                                                                            borderRadius: '4px',
                                                                            background: 'rgba(245, 158, 11, 0.22)',
                                                                            color: '#fde68a',
                                                                            border: '1px solid rgba(245, 158, 11, 0.45)',
                                                                            display: 'inline-flex',
                                                                            alignItems: 'center',
                                                                            gap: '3px'
                                                                        }}>
                                                                            <AlertTriangle size={11} /> PENDIENTE DE CONFIRMAR (Sugerencia)
                                                                        </span>
                                                                        <span style={{ color: '#fbbf24', fontWeight: 600, fontSize: '0.73rem' }}>
                                                                            {t.match.origen_tipo === 'CK' ? 'Cheque' : 'Mov'} #{t.match.documento || t.match.id}
                                                                        </span>
                                                                    </div>
                                                                ) : (
                                                                    <span style={{ color: t.matchType === 'SUGERIDO_MONTO_UNICO' ? '#fbbf24' : '#10b981', fontWeight: '600', display: 'flex', alignItems: 'center', gap: '0.2rem' }}>
                                                                        {t.matchType === 'SUGERIDO_MONTO_UNICO' ? <AlertTriangle size={14} /> : <CheckCircle2 size={14} />}
                                                                        {t.matchType === 'SELECCIONADO_MANUAL'
                                                                            ? 'Confirmado'
                                                                            : (t.matchType === 'SUGERIDO_MONTO_UNICO' ? 'Sugerido (marcado para confirmar)' : `Cruce (${t.matchType})`)}: {t.match.origen_tipo === 'CK' ? 'Cheque' : 'Mov'} #{t.match.documento || t.match.id}
                                                                    </span>
                                                                )}
                                                                {(t.match.fecha || t.match.concepto) && (
                                                                    <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                                                                        {t.match.fecha}{t.match.fecha && t.match.concepto ? ' · ' : ''}{String(t.match.concepto || '').slice(0, 42)}
                                                                    </span>
                                                                )}
                                                                {t.alerta_conciliado_similar && (
                                                                    <div style={{
                                                                        fontSize: '0.69rem',
                                                                        color: '#fca5a5',
                                                                        background: 'rgba(239, 68, 68, 0.1)',
                                                                        border: '1px solid rgba(239, 68, 68, 0.35)',
                                                                        borderRadius: '4px',
                                                                        padding: '0.25rem 0.45rem',
                                                                        lineHeight: 1.35
                                                                    }}>
                                                                        ⚠ Ya existe otro {t.tipo} de ${formatMoney(t.alerta_conciliado_similar.monto)} conciliado el {t.alerta_conciliado_similar.fecha_aplicado || t.alerta_conciliado_similar.fecha} (#{t.alerta_conciliado_similar.documento || t.alerta_conciliado_similar.id} · {String(t.alerta_conciliado_similar.concepto || '').slice(0, 34)}). Verifique que no esté ya conciliado antes de confirmar.
                                                                    </div>
                                                                )}
                                                                {hasMultipleCandidates && (
                                                                    <select
                                                                        aria-label="Cambiar pendiente coincidente"
                                                                        value={selectedCandidateKey}
                                                                        onChange={e => handleSelectCandidateMatch(idx, e.target.value)}
                                                                        style={{ height: '26px', fontSize: '0.71rem', padding: '0 0.35rem', width: '100%', maxWidth: '310px', marginTop: '2px' }}
                                                                    >
                                                                        <option value="">-- Quitar selección --</option>
                                                                        {t.candidatos_match.map((cand) => {
                                                                            const cKey = `${cand.origen_tipo}_${cand.id}`;
                                                                            const ownerIdx = claimedMatchKeyOwner.get(cKey);
                                                                            const takenByOther = ownerIdx !== undefined && ownerIdx !== idx;
                                                                            const diffTag = cand.diff_dias === 0 ? 'mismo día' : (Number.isFinite(cand.diff_dias) && cand.diff_dias < 999 ? `±${cand.diff_dias}d` : '');
                                                                            const descShort = String(cand.concepto || cand.beneficiario || '').slice(0, 32);
                                                                            return (
                                                                                <option key={cKey} value={cKey} disabled={takenByOther}>
                                                                                    {cand.fecha} · #{cand.documento || cand.id} · {descShort}{diffTag ? ` (${diffTag})` : ''}{takenByOther ? ' [Ya asignado]' : ''}
                                                                                </option>
                                                                            );
                                                                        })}
                                                                    </select>
                                                                )}
                                                            </div>
                                                        ) : t.alerta_conciliado_similar ? (
                                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                                                                <span style={{
                                                                    fontSize: '0.68rem',
                                                                    fontWeight: 700,
                                                                    padding: '0.12rem 0.4rem',
                                                                    borderRadius: '4px',
                                                                    background: 'rgba(245, 158, 11, 0.22)',
                                                                    color: '#fde68a',
                                                                    border: '1px solid rgba(245, 158, 11, 0.45)',
                                                                    display: 'inline-flex',
                                                                    alignItems: 'center',
                                                                    gap: '3px',
                                                                    width: 'fit-content'
                                                                }}>
                                                                    <AlertTriangle size={11} /> PENDIENTE DE CONFIRMAR (Posible duplicado)
                                                                </span>
                                                                <div style={{
                                                                    fontSize: '0.69rem',
                                                                    color: '#fca5a5',
                                                                    background: 'rgba(239, 68, 68, 0.1)',
                                                                    border: '1px solid rgba(239, 68, 68, 0.35)',
                                                                    borderRadius: '4px',
                                                                    padding: '0.25rem 0.45rem',
                                                                    lineHeight: 1.35
                                                                }}>
                                                                    ⚠ Ya existe otro {t.tipo} de ${formatMoney(t.alerta_conciliado_similar.monto)} conciliado el {t.alerta_conciliado_similar.fecha_aplicado || t.alerta_conciliado_similar.fecha} (#{t.alerta_conciliado_similar.documento || t.alerta_conciliado_similar.id} · {String(t.alerta_conciliado_similar.concepto || '').slice(0, 34)}). Verifique antes de crear uno nuevo.
                                                                </div>
                                                            </div>
                                                        ) : (
                                                            <span style={{ color: 'var(--text-muted)' }}>Nuevo (sin coincidencia)</span>
                                                        )}
                                                        {t.transferencia_interna_detectada && (
                                                            <div style={{ marginTop: '3px', fontSize: '0.7rem', color: '#c4b5fd', fontWeight: 600 }}>
                                                                ⇄ {t.transferencia_interna_detectada.tipo === 'VINCULADA'
                                                                    ? 'Transf. Interna Vinculada'
                                                                    : t.transferencia_interna_detectada.tipo === 'ESPEJO_OTRA_CUENTA'
                                                                        ? 'Espejo en otra cuenta interna'
                                                                        : 'Cuenta interna detectada'}:{' '}
                                                                <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}>
                                                                    {t.transferencia_interna_detectada.motivo}
                                                                </span>
                                                            </div>
                                                        )}
                                                    </td>
                                                    <td style={{ padding: '0.45rem 0.5rem', textAlign: 'center' }}>
                                                        {t.procesado ? (
                                                            <span style={{ color: '#10b981', fontWeight: '700', fontSize: '0.78rem' }}>✓ Listo</span>
                                                        ) : isDup ? (
                                                            <span style={{ color: '#fbbf24', fontSize: '0.72rem' }}>Omitido</span>
                                                        ) : isMultiUnresolved ? (
                                                            <div style={{ display: 'flex', gap: '4px', justifyContent: 'center', flexWrap: 'wrap' }}>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleOpenAssignModal(t, idx, { initialTab: 'VINCULAR' })}
                                                                    className="btn-primary"
                                                                    style={{ padding: '4px 8px', fontSize: '0.72rem', background: '#10b981', display: 'inline-flex', alignItems: 'center', gap: '3px' }}
                                                                    title="Ver y vincular a uno de los pendientes coincidentes"
                                                                >
                                                                    <Link2 size={12} /> Vincular
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleOpenAssignModal(t, idx, { initialTab: 'CREAR' })}
                                                                    className="btn-secondary"
                                                                    style={{ padding: '4px 8px', fontSize: '0.72rem', display: 'inline-flex', alignItems: 'center', gap: '3px' }}
                                                                    title="Crear como movimiento nuevo en lugar de vincular"
                                                                >
                                                                    <Plus size={12} /> Nuevo
                                                                </button>
                                                            </div>
                                                        ) : hasMatch && !isDiffAlert ? (
                                                            <div style={{ display: 'flex', gap: '4px', justifyContent: 'center' }}>
                                                                <button
                                                                    type="button"
                                                                    disabled={submitting}
                                                                    onClick={() => handleConciliarSingleMatch(t, idx)}
                                                                    className="btn-primary"
                                                                    style={{ padding: '3px 8px', fontSize: '0.72rem', background: (!t.auto_conciliable && t.matchType !== 'SELECCIONADO_MANUAL') ? '#d97706' : '#10b981', display: 'flex', alignItems: 'center', gap: '3px' }}
                                                                    title={(!t.auto_conciliable && t.matchType !== 'SELECCIONADO_MANUAL') ? 'Confirmar que esta es la transacción correcta y conciliar' : 'Conciliar coincidencia encontrada'}
                                                                >
                                                                    <Check size={13} /> {(!t.auto_conciliable && t.matchType !== 'SELECCIONADO_MANUAL') ? 'Confirmar' : 'Conciliar'}
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleOpenAssignModal(t, idx, { initialTab: 'VINCULAR' })}
                                                                    className="btn-secondary"
                                                                    style={{ padding: '3px 6px', fontSize: '0.72rem' }}
                                                                    title="Cambiar asignación o crear nuevo"
                                                                >
                                                                    <Edit2 size={13} />
                                                                </button>
                                                            </div>
                                                        ) : (
                                                            <div style={{ display: 'flex', gap: '4px', justifyContent: 'center', flexWrap: 'wrap' }}>
                                                                {permFlags.can_manage_conciliacion && t.transferencia_interna_detectada?.tipo === 'ESPEJO_OTRA_CUENTA' && (
                                                                    <>
                                                                        <button
                                                                            type="button"
                                                                            disabled={submitting}
                                                                            onClick={() => handleConciliarYCrearEspejoDesdeExtracto(t, idx)}
                                                                            className="btn-primary"
                                                                            style={{ padding: '4px 8px', fontSize: '0.71rem', background: '#7c3aed', display: 'inline-flex', alignItems: 'center', gap: '3px' }}
                                                                            title="Crear en esta cuenta, conciliar y vincular con movimiento espejo de la otra cuenta"
                                                                        >
                                                                            <Link2 size={12} /> Vincular y Conciliar
                                                                        </button>
                                                                        <button
                                                                            type="button"
                                                                            disabled={submitting}
                                                                            onClick={() => handleOpenAssignModal(t, idx, { es_transferencia_interna: true, usar_espejo_existente: false })}
                                                                            className="btn-secondary"
                                                                            style={{ padding: '4px 8px', fontSize: '0.71rem', borderColor: 'rgba(139, 92, 246, 0.5)', color: '#c4b5fd', display: 'inline-flex', alignItems: 'center', gap: '3px' }}
                                                                            title="Ignorar el espejo sugerido y crear una nueva transferencia bilateral en ambas cuentas"
                                                                        >
                                                                            <ArrowRightLeft size={12} /> Nueva Transf.
                                                                        </button>
                                                                    </>
                                                                )}
                                                                {permFlags.can_manage_conciliacion && t.transferencia_interna_detectada?.tipo === 'NUMERO_CUENTA_INTERNA' && (
                                                                    <button
                                                                        type="button"
                                                                        disabled={submitting}
                                                                        onClick={() => handleCrearParTransferenciaDesdeExtracto(t, idx)}
                                                                        className="btn-secondary"
                                                                        style={{ padding: '4px 8px', fontSize: '0.71rem', borderColor: 'rgba(139, 92, 246, 0.5)', color: '#c4b5fd', display: 'inline-flex', alignItems: 'center', gap: '3px' }}
                                                                        title="Crear transferencia interna en ambas cuentas (permite elegir si aplicar también en contraparte)"
                                                                    >
                                                                        <ArrowRightLeft size={12} /> Crear Transf.
                                                                    </button>
                                                                )}
                                                                {isTransferRemesaCode(t.tipo_remesa_codigo) && t.transferencia_interna_detectada?.tipo !== 'ESPEJO_OTRA_CUENTA' && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => handleOpenAssignModal(t, idx, { es_transferencia_interna: true })}
                                                                        className="btn-secondary"
                                                                        style={{ padding: '4px 8px', fontSize: '0.71rem', borderColor: 'rgba(139, 92, 246, 0.55)', color: '#c4b5fd', display: 'inline-flex', alignItems: 'center', gap: '3px' }}
                                                                        title="Configurar cuenta destino/origen, referencia y detalles de transferencia"
                                                                    >
                                                                        <ArrowRightLeft size={12} /> Destino / Ref
                                                                    </button>
                                                                )}
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleOpenAssignModal(t, idx)}
                                                                    className="btn-primary"
                                                                    style={{ padding: '4px 10px', fontSize: '0.72rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                                                                >
                                                                    <Plus size={13} /> Asignar
                                                                </button>
                                                            </div>
                                                        )}
                                                    </td>
                                                </tr>
                                            );
                                            });
                                        })()}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}
                </div>
            </Modal>

            {/* ── MODAL 2: VISOR DE DETALLE DE DOCUMENTO ── */}
            <DocumentDetailModal
                open={showDetailModal}
                onClose={() => setShowDetailModal(false)}
                selectedItem={selectedItem}
                renderTipoBadge={renderTipoBadge}
                formatMoney={formatMoney}
                getAgingBadgeMeta={getAgingBadgeMeta}
                formatCruceTipoLabel={formatCruceTipoLabel}
                onNavigateContraparte={(cp) => {
                    setShowDetailModal(false);
                    navigateToBancosTarget(navigate, 'conciliacion', {
                        empresaId: cp.empresa_codigo || cp.empresa_id,
                        cuentaId: cp.cuenta_bancaria_id,
                        numeroCuenta: cp.numero_cuenta
                    });
                }}
                onOpenComprobantes={() => openReceiptLightbox(selectedItem, 0, 'Movimiento Bancario')}
            />

            {/* ── MODAL 3: EDICIÓN DE MOVIMIENTO / CHEQUE ── */}
            <Modal
                open={showEditModal}
                onClose={() => setShowEditModal(false)}
                title={selectedItem?.origen_tipo === 'CK' ? 'Editar Cheque en Conciliación' : 'Editar Movimiento en Conciliación'}
                size="md"
            >
                <form onSubmit={handleSaveEdit} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                    {selectedItem?.origen_tipo !== 'CK' && (() => {
                        const isInternalTransfer = Boolean(selectedItem?.es_transferencia_interna || selectedItem?.transfer_group_id);
                        const selectedOption = editTipoRemesaOptions.find(o =>
                            (editFormData.tipo_remesa_id && String(o.id) === String(editFormData.tipo_remesa_id)) ||
                            String(o.codigo || '').trim().toUpperCase() === String(editFormData.tipo_remesa_codigo || '').trim().toUpperCase()
                        );
                        const resolvedOptDir = selectedOption
                            ? getTipoRemesaDirection(selectedOption.codigo, selectedOption.descripcion)
                            : getTipoRemesaDirection(editFormData.tipo_remesa_codigo);
                        const isNeutralType = resolvedOptDir === 'NEUTRAL';
                        const directionChanged = editFormData.tipo !== editFormData.originalTipo;
                        const montoPreview = parseMoneyInput(editFormData.monto);

                        return (
                            <>
                                <div>
                                    <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '0.25rem', display: 'block' }}>
                                        Tipo de Movimiento (Remesa / Nota Cargo / Nota Abono):
                                    </label>
                                    <select
                                        disabled={isInternalTransfer}
                                        value={
                                            editFormData.tipo_remesa_id
                                                ? String(editFormData.tipo_remesa_id)
                                                : `COD:${String(editFormData.tipo_remesa_codigo || '').toUpperCase()}`
                                        }
                                        onChange={e => {
                                            const rawVal = e.target.value;
                                            const matched = editTipoRemesaOptions.find(o =>
                                                (o.id && String(o.id) === rawVal) ||
                                                `COD:${String(o.codigo || '').toUpperCase()}` === rawVal
                                            );
                                            const nextCod = matched?.codigo ? String(matched.codigo).trim().toUpperCase() : '';
                                            const optDir = getTipoRemesaDirection(nextCod, matched?.descripcion || '');
                                            const nextTipo = optDir === 'ABONO'
                                                ? 'ABONO'
                                                : (optDir === 'CARGO' ? 'CARGO' : editFormData.tipo);
                                            setEditFormData(prev => ({
                                                ...prev,
                                                tipo_remesa_id: matched?.id ? String(matched.id) : '',
                                                tipo_remesa_codigo: nextCod,
                                                tipo: nextTipo
                                            }));
                                        }}
                                        style={{ width: '100%', height: '38px', fontSize: '0.825rem', opacity: isInternalTransfer ? 0.65 : 1 }}
                                    >
                                        {editTipoRemesaOptions.map(tr => (
                                            <option
                                                key={tr.id ? String(tr.id) : `COD:${tr.codigo_upper}`}
                                                value={tr.id ? String(tr.id) : `COD:${tr.codigo_upper}`}
                                            >
                                                {tr.option_label}
                                            </option>
                                        ))}
                                    </select>
                                    {isInternalTransfer && (
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', marginTop: '0.25rem' }}>
                                            <div style={{ fontSize: '0.73rem', color: '#c4b5fd' }}>
                                                Este registro pertenece a una transferencia interna vinculada; el tipo no puede cambiarse aquí para mantener la simetría contable.
                                            </div>
                                            {selectedItem?.transfer_contraparte && !selectedItem.fecha_aplicado && selectedItem.transfer_contraparte.conciliado && (
                                                <div style={{
                                                    fontSize: '0.73rem',
                                                    color: '#fbbf24',
                                                    background: 'rgba(245, 158, 11, 0.14)',
                                                    border: '1px solid rgba(245, 158, 11, 0.4)',
                                                    borderRadius: '6px',
                                                    padding: '0.4rem 0.6rem'
                                                }}>
                                                    La contraparte ({selectedItem.transfer_contraparte.banco_nombre} #{selectedItem.transfer_contraparte.numero_cuenta}) ya fue aplicada el <strong>{selectedItem.transfer_contraparte.fecha_aplicado_display || 'sí'}</strong>, pero este movimiento sigue pendiente de conciliar aquí.
                                                </div>
                                            )}
                                            {selectedItem?.transfer_contraparte && selectedItem.fecha_aplicado && !selectedItem.transfer_contraparte.conciliado && (
                                                <div style={{
                                                    fontSize: '0.73rem',
                                                    color: '#93c5fd',
                                                    background: 'rgba(59, 130, 246, 0.1)',
                                                    border: '1px solid rgba(59, 130, 246, 0.3)',
                                                    borderRadius: '6px',
                                                    padding: '0.4rem 0.6rem'
                                                }}>
                                                    La contraparte ({selectedItem.transfer_contraparte.banco_nombre} #{selectedItem.transfer_contraparte.numero_cuenta}) aún está pendiente de conciliar en su cuenta.
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>

                                <div style={{
                                    padding: '0.55rem 0.75rem',
                                    borderRadius: '6px',
                                    background: editFormData.tipo === 'CARGO' ? 'rgba(239, 68, 68, 0.1)' : 'rgba(16, 185, 129, 0.1)',
                                    border: `1px solid ${editFormData.tipo === 'CARGO' ? 'rgba(239, 68, 68, 0.32)' : 'rgba(16, 185, 129, 0.32)'}`,
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: '0.35rem',
                                    fontSize: '0.78rem'
                                }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.4rem' }}>
                                        <span style={{ fontWeight: 700, color: editFormData.tipo === 'CARGO' ? '#fca5a5' : '#6ee7b7' }}>
                                            {editFormData.tipo === 'CARGO'
                                                ? '↓ CARGO (−) — Resta del saldo disponible'
                                                : '↑ ABONO (+) — Suma al saldo disponible'}
                                        </span>
                                        {isNeutralType && !isInternalTransfer && (
                                            <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                                                <button
                                                    type="button"
                                                    disabled={!permFlags.can_edit_monto && editFormData.originalTipo !== 'CARGO'}
                                                    onClick={() => setEditFormData(prev => ({ ...prev, tipo: 'CARGO' }))}
                                                    style={{
                                                        height: '26px',
                                                        padding: '0 0.55rem',
                                                        fontSize: '0.72rem',
                                                        borderRadius: '4px',
                                                        cursor: 'pointer',
                                                        border: editFormData.tipo === 'CARGO' ? '1px solid #ef4444' : '1px solid var(--border)',
                                                        background: editFormData.tipo === 'CARGO' ? 'rgba(239,68,68,0.22)' : 'transparent',
                                                        color: editFormData.tipo === 'CARGO' ? '#fca5a5' : 'var(--text-muted)'
                                                    }}
                                                >
                                                    Cargo (−)
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={!permFlags.can_edit_monto && editFormData.originalTipo !== 'ABONO'}
                                                    onClick={() => setEditFormData(prev => ({ ...prev, tipo: 'ABONO' }))}
                                                    style={{
                                                        height: '26px',
                                                        padding: '0 0.55rem',
                                                        fontSize: '0.72rem',
                                                        borderRadius: '4px',
                                                        cursor: 'pointer',
                                                        border: editFormData.tipo === 'ABONO' ? '1px solid #10b981' : '1px solid var(--border)',
                                                        background: editFormData.tipo === 'ABONO' ? 'rgba(16,185,129,0.22)' : 'transparent',
                                                        color: editFormData.tipo === 'ABONO' ? '#6ee7b7' : 'var(--text-muted)'
                                                    }}
                                                >
                                                    Abono (+)
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                    {directionChanged && (
                                        <div style={{ fontSize: '0.74rem', color: permFlags.can_edit_monto ? '#fbbf24' : '#f87171', fontWeight: 600 }}>
                                            {permFlags.can_edit_monto
                                                ? `⚠ Cambio de signo (${editFormData.originalTipo} → ${editFormData.tipo}): impacto neto de ${editFormData.tipo === 'ABONO' ? '+' : '-'}$${formatMoney(montoPreview * 2)} en el saldo.`
                                                : '⛔ No tienes el permiso edit_monto_conciliacion para cambiar la dirección (Cargo/Abono) de este movimiento.'}
                                        </div>
                                    )}
                                </div>
                            </>
                        );
                    })()}

                    <div>
                        <label style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: '0.25rem', display: 'block' }}>Documento / Cheque:</label>
                        <input
                            type="text"
                            value={editFormData.documento}
                            onChange={e => setEditFormData({ ...editFormData, documento: e.target.value.toUpperCase() })}
                            style={{ width: '100%', height: '38px', textTransform: 'uppercase' }}
                        />
                    </div>

                    <div>
                        <label style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: '0.25rem', display: 'block' }}>Concepto:</label>
                        <ConceptoAutocomplete
                            value={editFormData.concepto}
                            onChange={(val) => setEditFormData(prev => ({ ...prev, concepto: val }))}
                            onSelectMeta={(item) => {
                                if (!item || selectedItem?.origen_tipo === 'CK') return;
                                setEditFormData(prev => {
                                    const next = { ...prev };
                                    if (item.cod_cta && !String(prev.cod_cta || '').trim()) {
                                        next.cod_cta = item.cod_cta;
                                    }
                                    const isInternalTransfer = Boolean(selectedItem?.es_transferencia_interna || selectedItem?.transfer_group_id);
                                    if (!isInternalTransfer && !String(prev.tipo_remesa_id || '').trim() && (item.tipo_remesa_id || item.tipo_remesa_codigo)) {
                                        const matched = editTipoRemesaOptions.find(o =>
                                            (item.tipo_remesa_id && String(o.id) === String(item.tipo_remesa_id)) ||
                                            (item.tipo_remesa_codigo && String(o.codigo || '').trim().toUpperCase() === String(item.tipo_remesa_codigo).trim().toUpperCase())
                                        );
                                        if (matched) {
                                            const nextCod = matched.codigo ? String(matched.codigo).trim().toUpperCase() : '';
                                            const optDir = getTipoRemesaDirection(nextCod, matched.descripcion || '');
                                            const canFlipDir = permFlags.can_edit_monto || optDir === prev.originalTipo || optDir === 'NEUTRAL';
                                            if (canFlipDir) {
                                                next.tipo_remesa_id = matched.id ? String(matched.id) : '';
                                                next.tipo_remesa_codigo = nextCod;
                                                if (optDir === 'ABONO' || optDir === 'CARGO') {
                                                    next.tipo = optDir;
                                                }
                                            }
                                        }
                                    }
                                    return next;
                                });
                            }}
                            context={{
                                cuenta_bancaria_id: selectedCuentaId || currentCuenta?.id,
                                empresa_id: currentCuenta?.empresa_id || cuentaInfo?.empresa_id,
                                banco_codigo: currentCuenta?.banco_codigo || cuentaInfo?.banco_codigo,
                                signo: selectedItem?.origen_tipo === 'CK' ? 'CARGO' : (editFormData.tipo || 'ABONO'),
                                monto: editFormData.monto !== undefined && editFormData.monto !== '' ? Number(editFormData.monto) : undefined,
                                concepto_banco: selectedItem?.concepto || undefined
                            }}
                            inputStyle={{ height: '38px' }}
                            required
                        />
                    </div>

                    <div className="form-grid form-grid-2">
                        <div>
                            <label style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: '0.25rem', display: 'block' }}>Fecha de Ingreso:</label>
                            <input
                                type="date"
                                value={editFormData.fecha}
                                onChange={e => setEditFormData({ ...editFormData, fecha: e.target.value })}
                                style={{ width: '100%', height: '38px' }}
                            />
                        </div>

                        {(() => {
                            const isBlockedByCruce = Boolean(selectedItem?.cruce_id);
                            const isBlockedCheckState = selectedItem?.origen_tipo === 'CK' && Boolean(selectedItem?.cheque_anulado || selectedItem?.es_reservado || selectedItem?.fue_noemitido);
                            const disableFechaAplicado = isBlockedByCruce || isBlockedCheckState;
                            return (
                                <div>
                                    <label style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: '0.25rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.35rem' }}>
                                        <span>Fecha de Conciliación / Aplicación:</span>
                                        {!disableFechaAplicado && editFormData.fecha_aplicado && (
                                            <button
                                                type="button"
                                                onClick={() => setEditFormData(prev => ({ ...prev, fecha_aplicado: '' }))}
                                                style={{
                                                    background: 'transparent',
                                                    border: 'none',
                                                    color: '#f59e0b',
                                                    fontSize: '0.72rem',
                                                    fontWeight: 600,
                                                    cursor: 'pointer',
                                                    padding: 0
                                                }}
                                            >
                                                Limpiar
                                            </button>
                                        )}
                                    </label>
                                    <input
                                        type="date"
                                        disabled={disableFechaAplicado}
                                        value={editFormData.fecha_aplicado}
                                        onChange={e => setEditFormData({ ...editFormData, fecha_aplicado: e.target.value })}
                                        style={{
                                            width: '100%',
                                            height: '38px',
                                            opacity: disableFechaAplicado ? 0.6 : 1
                                        }}
                                    />
                                    <div style={{ fontSize: '0.7rem', color: isBlockedByCruce ? '#fbbf24' : (!editFormData.fecha_aplicado && editFormData.originalFechaAplicado ? '#f59e0b' : 'var(--text-muted)'), marginTop: '0.2rem' }}>
                                        {isBlockedByCruce
                                            ? `Cruce agrupado #${selectedItem.cruce_id}: desconcilie el cruce para cambiarla.`
                                            : isBlockedCheckState
                                                ? 'No aplica para cheques anulados, reservados o no emitidos.'
                                                : (!editFormData.fecha_aplicado && editFormData.originalFechaAplicado
                                                    ? 'Al guardar vacío pasará a Pendientes (en tránsito).'
                                                    : 'Vacío = Pendiente (en tránsito).')}
                                    </div>
                                </div>
                            );
                        })()}
                    </div>

                    <div className="form-grid form-grid-2">
                        <div>
                            <label style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: '0.25rem', display: 'flex', justifyContent: 'space-between' }}>
                                <span>Monto ($):</span>
                                {!permFlags.can_edit_monto && (
                                    <span style={{ color: '#ef4444', fontSize: '0.74rem', display: 'flex', alignItems: 'center', gap: '0.2rem' }}>
                                        <ShieldAlert size={12} /> Requiere autorización
                                    </span>
                                )}
                            </label>
                            <input
                                type="number"
                                step="0.01"
                                disabled={!permFlags.can_edit_monto}
                                value={editFormData.monto}
                                onChange={e => setEditFormData({ ...editFormData, monto: e.target.value })}
                                style={{
                                    width: '100%',
                                    height: '38px',
                                    opacity: permFlags.can_edit_monto ? 1 : 0.6
                                }}
                            />
                        </div>

                        <div>
                            <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '0.25rem', display: 'block' }}>No. Partida (opcional):</label>
                            <input
                                type="text"
                                value={editFormData.num_partida}
                                onChange={e => setEditFormData({ ...editFormData, num_partida: e.target.value })}
                                placeholder="Ej: PD-120"
                                style={{ width: '100%', height: '38px', fontSize: '0.825rem' }}
                            />
                        </div>
                    </div>

                    {selectedItem?.origen_tipo !== 'CK' && (
                        <div>
                            <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '0.25rem', display: 'block' }}>Cód. Cuenta Contable (opcional):</label>
                            <input
                                type="text"
                                value={editFormData.cod_cta}
                                onChange={e => setEditFormData({ ...editFormData, cod_cta: e.target.value })}
                                placeholder="Ej: 1101-01"
                                style={{ width: '100%', height: '36px', fontSize: '0.825rem' }}
                            />
                        </div>
                    )}

                    {!permFlags.can_edit_monto && (
                        <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                            Solo el monto o el cambio de signo requiere el permiso <code>edit_monto_conciliacion</code>; tipo dentro del mismo signo, documento, concepto, fechas y partida sí pueden guardarse.
                        </div>
                    )}

                    <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', marginTop: '0.25rem' }}>
                        <button type="button" onClick={() => setShowEditModal(false)} className="btn-secondary" style={{ flex: '1 1 120px' }} disabled={submitting}>
                            Cancelar
                        </button>
                        <button
                            type="submit"
                            className="btn-primary"
                            style={{ flex: '2 1 160px' }}
                            disabled={submitting || (selectedItem?.origen_tipo !== 'CK' && editFormData.tipo !== editFormData.originalTipo && !permFlags.can_edit_monto)}
                        >
                            {submitting ? 'Guardando...' : 'Guardar Cambios'}
                        </button>
                    </div>
                </form>
            </Modal>

            {/* ── MODAL 4: CONFIRMAR Y GUARDAR VALIDACIÓN / CIERRE DE PERÍODO ── */}
            <ValidarSaldoModal
                open={showValidationModal}
                onClose={() => setShowValidationModal(false)}
                cuentaInfo={cuentaInfo}
                hasta={hasta}
                saldoBancoActual={saldoBancoActual}
                saldoChequeraActual={saldoChequeraActual}
                abonosEnTransito={abonosEnTransito}
                cargosChequesEnTransito={cargosChequesEnTransito}
                saldoConciliadoLibros={saldoConciliadoLibros}
                diferenciaActual={diferenciaActual}
                esDiferenciaCero={esDiferenciaCero}
                notasValidacion={notasValidacion}
                setNotasValidacion={setNotasValidacion}
                permFlags={permFlags}
                cerrarPeriodoCheck={cerrarPeriodoCheck}
                setCerrarPeriodoCheck={setCerrarPeriodoCheck}
                confirmarConDiferencia={confirmarConDiferencia}
                setConfirmarConDiferencia={setConfirmarConDiferencia}
                submitting={submitting}
                onConfirm={handleGuardarValidacion}
                formatMoney={formatMoney}
                formatSignedMoney={formatSignedMoney}
            />

            {/* ── MODAL 5: ASIGNAR / CREAR MOVIMIENTO EN CONCILIACIÓN (+) ── */}
            <AssignMovementModal
                open={showAssignModal}
                onClose={() => setShowAssignModal(false)}
                assignTargetRow={assignTargetRow}
                assignTab={assignTab}
                setAssignTab={setAssignTab}
                pendientesCount={linkablePendientes.length}
                compatiblePendingCount={compatiblePendientesCountForLink}
                assignFormData={assignFormData}
                setAssignFormData={setAssignFormData}
                opcionesTipoRemesa={opcionesTipoRemesa}
                isTransferRemesaCode={isTransferRemesaCode}
                detectCounterpartAccountFromText={detectCounterpartAccountFromText}
                cuentas={cuentas}
                empresas={empresas}
                selectedCuentaId={selectedCuentaId}
                currentCuenta={currentCuenta}
                cuentaInfo={cuentaInfo}
                todayStr={todayStr}
                submitting={submitting}
                onSubmitCreate={handleSaveAssignCreate}
                linkSearchTerm={linkSearchTerm}
                setLinkSearchTerm={setLinkSearchTerm}
                filteredPendientesForLink={filteredPendientesForLink}
                onLinkPending={handleSaveAssignLink}
                renderTipoBadge={renderTipoBadge}
                formatMoney={formatMoney}
            />

            {/* ── MODAL 5.1: CREAR TRANSFERENCIA RÁPIDA DESDE EXTRACTO (CON OPCIÓN CONTRAPARTE) ── */}
            <Modal
                open={Boolean(quickTransferModal)}
                onClose={() => !submitting && setQuickTransferModal(null)}
                title="Crear Transferencia Interna desde Extracto"
                size="md"
                footer={quickTransferModal ? (
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', flexWrap: 'wrap', width: '100%' }}>
                        <button
                            type="button"
                            onClick={() => setQuickTransferModal(null)}
                            className="btn-secondary"
                            disabled={submitting}
                            style={{ height: '36px', fontSize: '0.82rem' }}
                        >
                            Cancelar
                        </button>
                        <button
                            type="button"
                            disabled={submitting}
                            onClick={() => {
                                const { row, index } = quickTransferModal;
                                setQuickTransferModal(null);
                                handleOpenAssignModal(row, index, { es_transferencia_interna: true });
                            }}
                            className="btn-secondary"
                            style={{ height: '36px', fontSize: '0.82rem', borderColor: 'rgba(139, 92, 246, 0.5)', color: '#c4b5fd' }}
                        >
                            Configurar detalles...
                        </button>
                        <button
                            type="button"
                            disabled={
                                submitting ||
                                Boolean(resumen.periodo_cerrado_hasta && quickTransferModal.fechaAplicadoActual && quickTransferModal.fechaAplicadoActual <= resumen.periodo_cerrado_hasta)
                            }
                            onClick={handleConfirmQuickTransfer}
                            className="btn-primary"
                            style={{ height: '36px', fontSize: '0.82rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                        >
                            <Check size={15} /> {submitting ? 'Creando...' : 'Confirmar y Crear'}
                        </button>
                    </div>
                ) : null}
            >
                {quickTransferModal && (() => {
                    const { row, det, isInterbank, aplicarContraparte, fechaAplicadoActual, fechaAplicadoContraparte } = quickTransferModal;
                    const cpLabel = det.tipo === 'NUMERO_CUENTA_INTERNA' || det.banco_nombre
                        ? `${det.banco_nombre || ''} #${det.numero_cuenta || ''} (${det.empresa_nombre || 'Contraparte'})`.trim()
                        : 'Cuenta contraparte';
                    const isSalidaActual = row.tipo === 'CARGO';
                    return (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', fontSize: '0.825rem' }}>
                            <div style={{
                                padding: '0.7rem 0.9rem',
                                borderRadius: 'var(--border-radius)',
                                background: 'rgba(139, 92, 246, 0.1)',
                                border: '1px solid rgba(139, 92, 246, 0.35)',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '0.35rem'
                            }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.4rem' }}>
                                    <span style={{ fontWeight: 700, color: '#ddd6fe' }}>
                                        {isSalidaActual ? 'SALIDA (CARGO) → ENTRADA (ABONO)' : 'ENTRADA (ABONO) ← SALIDA (CARGO)'}
                                    </span>
                                    <strong style={{ fontSize: '0.95rem', color: isSalidaActual ? '#fca5a5' : '#6ee7b7' }}>
                                        ${formatMoney(row.monto)}
                                    </strong>
                                </div>
                                <div style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>
                                    <strong>Cuenta actual (se aplicará):</strong> {currentCuenta?.banco_nombre || ''} #{currentCuenta?.numero || ''} · Ref: <strong>{row.documento || 'Auto'}</strong>
                                </div>
                                <div style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>
                                    <strong>Cuenta contraparte:</strong> {cpLabel}
                                </div>
                                <div style={{ color: 'var(--text-muted)', fontSize: '0.76rem' }}>
                                    <strong>Concepto:</strong> {row.concepto_limpio || row.descripcion || '-'}
                                </div>
                            </div>

                            <div className="form-grid form-grid-2" style={{ gap: '0.75rem' }}>
                                <div>
                                    <label style={{ fontSize: '0.76rem', color: 'var(--text-muted)', display: 'block', marginBottom: '0.2rem' }}>
                                        Fecha aplicado cuenta actual:
                                    </label>
                                    <input
                                        type="date"
                                        min={row.fecha_ymd || undefined}
                                        max={todayStr}
                                        value={fechaAplicadoActual}
                                        onChange={e => setQuickTransferModal(prev => prev ? { ...prev, fechaAplicadoActual: e.target.value } : prev)}
                                        style={{ width: '100%', height: '36px', fontSize: '0.82rem' }}
                                    />
                                </div>
                                {aplicarContraparte && (
                                    <div>
                                        <label style={{ fontSize: '0.76rem', color: 'var(--text-muted)', display: 'block', marginBottom: '0.2rem' }}>
                                            Fecha aplicado contraparte:
                                        </label>
                                        <input
                                            type="date"
                                            min={row.fecha_ymd || undefined}
                                            max={todayStr}
                                            value={fechaAplicadoContraparte}
                                            onChange={e => setQuickTransferModal(prev => prev ? { ...prev, fechaAplicadoContraparte: e.target.value } : prev)}
                                            style={{ width: '100%', height: '36px', fontSize: '0.82rem' }}
                                        />
                                    </div>
                                )}
                            </div>
                            {resumen.periodo_cerrado_hasta && fechaAplicadoActual && fechaAplicadoActual <= resumen.periodo_cerrado_hasta && (
                                <div style={{
                                    display: 'flex',
                                    alignItems: 'flex-start',
                                    gap: '0.45rem',
                                    padding: '0.45rem 0.65rem',
                                    borderRadius: 'var(--border-radius)',
                                    background: 'rgba(245, 158, 11, 0.14)',
                                    border: '1px solid rgba(245, 158, 11, 0.45)',
                                    color: '#fbbf24',
                                    fontSize: '0.74rem'
                                }}>
                                    <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: '1px' }} />
                                    <span>
                                        Período cerrado hasta {formatYmdToDisplay(resumen.periodo_cerrado_hasta)} en esta cuenta. Elige una fecha posterior o solicita reapertura.
                                    </span>
                                </div>
                            )}

                            <div style={{
                                padding: '0.65rem 0.85rem',
                                borderRadius: 'var(--border-radius)',
                                background: 'rgba(255,255,255,0.03)',
                                border: '1px solid var(--border)',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '0.45rem'
                            }}>
                                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', cursor: 'pointer', fontSize: '0.8rem', userSelect: 'none' }}>
                                    <input
                                        type="checkbox"
                                        checked={Boolean(aplicarContraparte)}
                                        onChange={e => {
                                            const checked = e.target.checked;
                                            setQuickTransferModal(prev => prev ? {
                                                ...prev,
                                                aplicarContraparte: checked,
                                                fechaAplicadoContraparte: checked ? (prev.fechaAplicadoActual || prev.row?.fecha_ymd || todayStr) : prev.fechaAplicadoContraparte
                                            } : prev);
                                        }}
                                        style={{ width: '16px', height: '16px', cursor: 'pointer' }}
                                    />
                                    <span style={{ fontWeight: 600 }}>
                                        Conciliar también en cuenta {isSalidaActual ? 'destino' : 'origen'}
                                    </span>
                                </label>
                                {isInterbank && aplicarContraparte && (
                                    <div style={{
                                        display: 'flex',
                                        alignItems: 'flex-start',
                                        gap: '0.45rem',
                                        padding: '0.45rem 0.65rem',
                                        borderRadius: 'var(--border-radius)',
                                        background: 'rgba(245, 158, 11, 0.14)',
                                        border: '1px solid rgba(245, 158, 11, 0.45)',
                                        color: '#fbbf24',
                                        fontSize: '0.74rem'
                                    }}>
                                        <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: '1px' }} />
                                        <span>
                                            Transferencia interbancaria ({currentCuenta?.banco_nombre || 'Origen'} ↔ {det.banco_nombre || 'Contraparte'}): confirme que ya aparece en el extracto de la contraparte antes de aplicarla.
                                        </span>
                                    </div>
                                )}
                                {isInterbank && !aplicarContraparte && (
                                    <div style={{ fontSize: '0.73rem', color: '#93c5fd' }}>
                                        Transferencia interbancaria: por defecto quedará en tránsito en la contraparte hasta conciliar su extracto. Marque la casilla solo si ya confirmó que liquidó en banco.
                                    </div>
                                )}
                                {!isInterbank && !aplicarContraparte && (
                                    <div style={{ fontSize: '0.73rem', color: '#6ee7b7' }}>
                                        Mismo banco ({currentCuenta?.banco_nombre || ''}): si el movimiento ya refleja en ambas cuentas, puede marcar la casilla para aplicar ambos lados de una vez.
                                    </div>
                                )}
                            </div>
                        </div>
                    );
                })()}
            </Modal>

            {/* ── MODAL 6 + 7: PERÍODOS CERRADOS, SOLICITUDES DE REAPERTURA Y AUDITORÍA ── */}
            <PeriodosAuditoriaModal
                open={showPeriodosModal}
                onClose={() => setShowPeriodosModal(false)}
                periodosTab={periodosTab}
                setPeriodosTab={setPeriodosTab}
                periodosList={periodosList}
                solicitudesList={solicitudesList}
                auditoriaList={auditoriaList}
                loadingPeriodos={loadingPeriodos}
                permFlags={permFlags}
                submitting={submitting}
                resolucionComentarios={resolucionComentarios}
                setResolucionComentarios={setResolucionComentarios}
                onOpenSolicitarReapertura={handleOpenSolicitarReapertura}
                onReabrirDirecto={handleReabrirDirecto}
                onResolverSolicitud={handleResolverSolicitud}
                formatMoney={formatMoney}
                formatSvDateTime={formatSvDateTime}
                reaperturaOpen={showReaperturaModal && Boolean(reaperturaTargetPeriodo)}
                onCloseReapertura={() => setShowReaperturaModal(false)}
                reaperturaTargetPeriodo={reaperturaTargetPeriodo}
                reaperturaMotivo={reaperturaMotivo}
                setReaperturaMotivo={setReaperturaMotivo}
                onSubmitReapertura={handleEnviarSolicitudReapertura}
            />

            {/* ── MODAL 8: GESTOR DE REGLAS DE AUTOCLASIFICACIÓN IA ── */}
            <ReglasClasificacionModal
                open={showReglasModal}
                onClose={() => setShowReglasModal(false)}
                reglaErrorAlert={reglaErrorAlert}
                editingReglaId={editingReglaId}
                reglaForm={reglaForm}
                setReglaForm={setReglaForm}
                resetReglaForm={resetReglaForm}
                onSaveRegla={handleSaveRegla}
                cuentas={cuentas}
                currentCuenta={currentCuenta}
                selectedCuentaId={selectedCuentaId}
                tiposRemesas={tiposRemesas}
                testReglaDescripcion={testReglaDescripcion}
                setTestReglaDescripcion={setTestReglaDescripcion}
                testReglaTipo={testReglaTipo}
                setTestReglaTipo={setTestReglaTipo}
                testingRegla={testingRegla}
                onTestRegla={handleTestRegla}
                testReglaResult={testReglaResult}
                submitting={submitting}
                reglasFilterCuenta={reglasFilterCuenta}
                setReglasFilterCuenta={setReglasFilterCuenta}
                reglasFilterBanco={reglasFilterBanco}
                setReglasFilterBanco={setReglasFilterBanco}
                loadingReglas={loadingReglas}
                filteredReglas={filteredReglas}
                onEditRegla={handleEditRegla}
                onDeleteRegla={handleDeleteRegla}
            />

            {/* ── MODAL 9: CRUCE AGRUPADO (N:1 / 1:N / N:M) DESDE PENDIENTES ── */}
            <CruceAgrupadoModal
                open={showCruceModal}
                onClose={() => setShowCruceModal(false)}
                cruceBancoMode={cruceBancoMode}
                setCruceBancoMode={setCruceBancoMode}
                cruceModalSummary={cruceModalSummary}
                pendientes={pendientes}
                cruceLibroKeys={cruceLibroKeys}
                setCruceLibroKeys={setCruceLibroKeys}
                cruceBancoPendingKeys={cruceBancoPendingKeys}
                setCruceBancoPendingKeys={setCruceBancoPendingKeys}
                cruceManualBanco={cruceManualBanco}
                setCruceManualBanco={setCruceManualBanco}
                selectedCuentaId={selectedCuentaId}
                currentCuenta={currentCuenta}
                cuentaInfo={cuentaInfo}
                submitting={submitting}
                onSubmit={handleSubmitCruceModal}
                getRowDirection={getRowDirection}
                formatMoney={formatMoney}
                formatCruceTipoLabel={formatCruceTipoLabel}
            />

            <ReceiptViewerModal
                open={viewerOpen}
                onClose={() => setViewerOpen(false)}
                comprobantes={viewerItems}
                initialIndex={viewerIdx}
                title={viewerTitle}
            />

            <ReportPreviewModal
                isOpen={showPdfPreview}
                onClose={() => setShowPdfPreview(false)}
                pdfSource={previewPdfBlob}
                title={previewTitle}
                subtitle={previewSubtitle}
                badge={activeTab === 'MOVIMIENTOS' ? 'CONCILIADOS' : (activeTab === 'CONTROL_PAGOS' ? 'CONTROL PAGOS' : (activeTab === 'CRUCES' ? 'CRUCES' : 'PENDIENTES'))}
                totalPages={previewTotalPages}
                fileName={previewFileName}
            />

            <CatalogoConceptosModal
                open={showCatalogoConceptos}
                onClose={() => setShowCatalogoConceptos(false)}
            />

            <CierreContableModal
                open={showCierreContable}
                onClose={() => setShowCierreContable(false)}
                cuentas={cuentas}
                initialCuentaId={selectedCuentaId}
                initialFechaDesde={desde}
                initialFechaHasta={hasta}
                onContabilizado={() => fetchData({ preserveSelection: true })}
            />

            <SyncRrsMovementsModal
                open={showSyncRrsModal}
                onClose={() => setShowSyncRrsModal(false)}
                currentCuenta={currentCuenta}
                defaultDesde={desde}
                defaultHasta={hasta}
                onSynced={() => fetchData({ preserveSelection: true })}
            />
        </div>
    );
}

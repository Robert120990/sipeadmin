import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    AlertCircle,
    ArrowDownCircle,
    ArrowUpCircle,
    Download,
    Eye,
    FileSpreadsheet,
    FileText,
    Loader2,
    RefreshCw,
    Search,
    Wallet
} from 'lucide-react';
import { loadXlsx, loadJsPdf } from '../utils/lazyExport';
import api from '../services/api';
import { useToast } from '../components/Toast';
import Modal from '../components/Modal';
import ReportPreviewModal from '../components/ReportPreviewModal';
import { formatDateDMY, todayStr } from '../utils/date';
import { sanitizeSpreadsheetRows } from '../utils/exportSanitizer';

/**
 * Formats a numeric value as USD currency cleanly.
 */
function formatCurrency(value) {
    const num = Number(value || 0);
    const safeNum = Number.isFinite(num) ? num : 0;
    const sign = safeNum < 0 ? '-' : '';
    const absStr = Math.abs(safeNum).toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
    return `${sign}$${absStr}`;
}

/**
 * Resolves badge colors for an advance customer status.
 */
function getStatusBadgeStyle(status) {
    if (status === 'SOBREGIRADO') {
        return { bg: 'rgba(239, 68, 68, 0.14)', color: '#ef4444' };
    }
    if (status === 'AGOTADO') {
        return { bg: 'rgba(148, 163, 184, 0.18)', color: 'var(--text-muted)' };
    }
    return { bg: 'rgba(16, 185, 129, 0.14)', color: '#10b981' };
}

export default function EstadoAnticipos() {
    const { addToast } = useToast();

    // Catalog & filter state
    const [catalogLoading, setCatalogLoading] = useState(true);
    const [companies, setCompanies] = useState([]);
    const [branches, setBranches] = useState([]);
    const [selectedCompanyId, setSelectedCompanyId] = useState('');
    const [selectedBranchId, setSelectedBranchId] = useState('all');
    const [cutoffDate, setCutoffDate] = useState(todayStr);
    const [statusFilter, setStatusFilter] = useState('all');
    const [searchTerm, setSearchTerm] = useState('');

    // Table & sorting state
    const [loading, setLoading] = useState(false);
    const [reportData, setReportData] = useState(null);
    const [sortKey, setSortKey] = useState('available_balance');
    const [sortDir, setSortDir] = useState('desc');

    // Customer movements modal state
    const [modalOpen, setModalOpen] = useState(false);
    const [selectedCustomer, setSelectedCustomer] = useState(null);
    const [movementsLoading, setMovementsLoading] = useState(false);
    const [movementsData, setMovementsData] = useState(null);
    const [movementTypeFilter, setMovementTypeFilter] = useState('ALL');
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    const [movementSearch, setMovementSearch] = useState('');

    // PDF preview modal state
    const [previewState, setPreviewState] = useState({
        isOpen: false,
        title: '',
        subtitle: '',
        badge: '',
        fileName: 'estado_anticipos.pdf',
        pdfSource: null
    });

    const companyBranches = useMemo(() => {
        if (!selectedCompanyId) return [];
        return branches.filter((b) => String(b.company_id) === String(selectedCompanyId));
    }, [branches, selectedCompanyId]);

    const fetchBalancesReport = useCallback(
        async ({ companyId, branchId, cutoff, status, search } = {}) => {
            const targetCompany = companyId ?? selectedCompanyId;
            if (!targetCompany) return;

            setLoading(true);
            try {
                const params = {
                    company_id: targetCompany,
                    branch_id: branchId ?? selectedBranchId,
                    fecha_corte: cutoff ?? cutoffDate,
                    estado: status ?? statusFilter
                };
                const trimmedSearch = String(search ?? searchTerm).trim();
                if (trimmedSearch) {
                    params.search = trimmedSearch;
                }

                const { data } = await api.get('/consultas/anticipos/saldos', { params });
                setReportData(data);
            } catch (error) {
                console.error('Error fetching advance balances:', error);
                addToast(
                    error.response?.data?.message || 'Error al consultar saldos de anticipos en Nova SIPE',
                    'error'
                );
            } finally {
                setLoading(false);
            }
        },
        [selectedCompanyId, selectedBranchId, cutoffDate, statusFilter, searchTerm, addToast]
    );

    const fetchCatalogs = useCallback(async () => {
        setCatalogLoading(true);
        try {
            const { data } = await api.get('/consultas/anticipos/catalogos');
            const companyList = Array.isArray(data?.companies) ? data.companies : [];
            const branchList = Array.isArray(data?.branches) ? data.branches : [];
            const defaultCutoff = data?.default_cutoff_date || todayStr();

            setCompanies(companyList);
            setBranches(branchList);
            setCutoffDate(defaultCutoff);

            if (companyList.length > 0) {
                const firstCompanyId = String(companyList[0].id);
                setSelectedCompanyId(firstCompanyId);
                setSelectedBranchId('all');
                await fetchBalancesReport({
                    companyId: firstCompanyId,
                    branchId: 'all',
                    cutoff: defaultCutoff,
                    status: 'all',
                    search: ''
                });
            }
        } catch (error) {
            console.error('Error fetching advance catalogs:', error);
            addToast(
                error.response?.data?.message || 'No se pudo conectar con los catálogos de Nova SIPE',
                'error'
            );
        } finally {
            setCatalogLoading(false);
        }
    }, [addToast, fetchBalancesReport]);

    useEffect(() => {
        fetchCatalogs();
        // Run initial load once on mount
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const handleCompanyChange = (newCompanyId) => {
        setSelectedCompanyId(newCompanyId);
        setSelectedBranchId('all');
        if (newCompanyId) {
            fetchBalancesReport({
                companyId: newCompanyId,
                branchId: 'all',
                cutoff: cutoffDate,
                status: statusFilter,
                search: searchTerm
            });
        }
    };

    const handleBranchChange = (newBranchId) => {
        setSelectedBranchId(newBranchId);
        if (selectedCompanyId) {
            fetchBalancesReport({
                companyId: selectedCompanyId,
                branchId: newBranchId,
                cutoff: cutoffDate,
                status: statusFilter,
                search: searchTerm
            });
        }
    };

    const handleSearchSubmit = (e) => {
        e.preventDefault();
        fetchBalancesReport();
    };

    const handleSort = (key) => {
        if (sortKey === key) {
            setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
        } else {
            setSortKey(key);
            setSortDir(key === 'customer_name' || key === 'status' ? 'asc' : 'desc');
        }
    };

    const sortedCustomers = useMemo(() => {
        const rows = Array.isArray(reportData?.customers) ? [...reportData.customers] : [];
        const factor = sortDir === 'asc' ? 1 : -1;
        rows.sort((a, b) => {
            if (sortKey === 'customer_name' || sortKey === 'status' || sortKey === 'last_activity_date') {
                return String(a[sortKey] || '').localeCompare(String(b[sortKey] || ''), 'es') * factor;
            }
            const valA = Number(a[sortKey] || 0);
            const valB = Number(b[sortKey] || 0);
            if (valA !== valB) return (valA - valB) * factor;
            return String(a.customer_name || '').localeCompare(String(b.customer_name || ''), 'es');
        });
        return rows;
    }, [reportData, sortKey, sortDir]);

    const fetchCustomerMovements = useCallback(
        async (customerId, fromVal = '', toVal = '') => {
            if (!customerId || !selectedCompanyId) return;
            setMovementsLoading(true);
            try {
                const params = {
                    company_id: selectedCompanyId,
                    branch_id: selectedBranchId
                };
                if (fromVal) params.desde = fromVal;
                if (toVal) params.hasta = toVal;

                const { data } = await api.get(`/consultas/anticipos/cliente/${customerId}/movimientos`, { params });
                setMovementsData(data);
            } catch (error) {
                console.error('Error fetching customer advance movements:', error);
                addToast(
                    error.response?.data?.message || 'Error al cargar historial de anticipos y consumos',
                    'error'
                );
            } finally {
                setMovementsLoading(false);
            }
        },
        [selectedCompanyId, selectedBranchId, addToast]
    );

    const openCustomerModal = (customerRow) => {
        setSelectedCustomer(customerRow);
        setModalOpen(true);
        setMovementsData(null);
        setMovementTypeFilter('ALL');
        setStartDate('');
        setEndDate(cutoffDate || '');
        setMovementSearch('');
        fetchCustomerMovements(customerRow.customer_id, '', cutoffDate || '');
    };

    const closeCustomerModal = () => {
        setModalOpen(false);
        setSelectedCustomer(null);
        setMovementsData(null);
    };

    const filteredMovements = useMemo(() => {
        const rows = Array.isArray(movementsData?.movements) ? movementsData.movements : [];
        const q = movementSearch.trim().toLowerCase();

        return rows.filter((m) => {
            if (movementTypeFilter !== 'ALL' && m.movement_type !== 'SALDO_ANTERIOR') {
                if (m.movement_type !== movementTypeFilter) return false;
            }
            if (q) {
                const haystack = [
                    m.document_number,
                    m.doc_type,
                    m.detail,
                    m.payment_details,
                    m.vehicle_plate,
                    m.notes,
                    m.branch_name
                ]
                    .filter(Boolean)
                    .join(' ')
                    .toLowerCase();
                if (!haystack.includes(q)) return false;
            }
            return true;
        });
    }, [movementsData, movementTypeFilter, movementSearch]);

    const handlePreviewBalancesPdf = async () => {
        if (!reportData || sortedCustomers.length === 0) {
            addToast('No hay clientes con anticipos para previsualizar', 'warning');
            return;
        }

        const { jsPDF, autoTable } = await loadJsPdf();
        const doc = new jsPDF({
            orientation: 'landscape',
            unit: 'mm',
            format: 'letter'
        });
        const pageWidth = doc.internal.pageSize.getWidth();
        const pageHeight = doc.internal.pageSize.getHeight();
        const companyName = reportData.company?.razon_social || 'Empresa';
        const branchName = reportData.branch?.nombre || 'Todas las sucursales';
        const sum = reportData.summary || {};

        doc.setFontSize(13);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(15, 23, 42);
        doc.text('ESTADO DE SALDOS ANTICIPADOS', pageWidth / 2, 13, { align: 'center' });

        doc.setFontSize(8.5);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(71, 85, 105);
        doc.text(`Empresa: ${companyName}`, 12, 20);
        doc.text(`Sucursal: ${branchName}`, 12, 25);
        doc.text(`Fecha de corte: ${formatDateDMY(reportData.cutoff_date)}`, pageWidth - 12, 20, { align: 'right' });
        doc.text(
            `Clientes: ${sum.total_customers || 0} | Saldo Disponible: ${formatCurrency(sum.total_available)}`,
            pageWidth - 12,
            25,
            { align: 'right' }
        );

        const tableBody = sortedCustomers.map((c, idx) => [
            idx + 1,
            c.customer_name,
            c.tax_id || '-',
            c.status,
            `${c.advances_count} / ${c.consumptions_count}`,
            c.last_activity_date ? formatDateDMY(c.last_activity_date) : '—',
            formatCurrency(c.total_advanced),
            formatCurrency(c.total_consumed),
            `${Number(c.consumption_pct || 0).toFixed(1)}%`,
            formatCurrency(c.available_balance)
        ]);

        tableBody.push([
            '',
            'TOTAL GENERAL',
            '',
            '',
            `${sum.total_advances_count || 0} / ${sum.total_consumptions_count || 0}`,
            '',
            formatCurrency(sum.total_advanced),
            formatCurrency(sum.total_consumed),
            '',
            formatCurrency(sum.total_available)
        ]);

        autoTable(doc, {
            head: [[
                '#',
                'Cliente',
                'NIT / DUI',
                'Estado',
                'Ant. / Desp.',
                'Últ. Mov.',
                'Anticipado (+)',
                'Consumido (-)',
                '% Uso',
                'Saldo Disponible'
            ]],
            body: tableBody,
            startY: 29,
            theme: 'striped',
            styles: { fontSize: 7.4, cellPadding: 1.8, overflow: 'linebreak' },
            headStyles: { fillColor: [30, 64, 175], textColor: [255, 255, 255], fontStyle: 'bold' },
            columnStyles: {
                0: { cellWidth: 9, halign: 'center' },
                1: { cellWidth: 68 },
                2: { cellWidth: 29 },
                3: { cellWidth: 22, halign: 'center' },
                4: { cellWidth: 20, halign: 'center' },
                5: { cellWidth: 21, halign: 'center' },
                6: { cellWidth: 25, halign: 'right' },
                7: { cellWidth: 25, halign: 'right' },
                8: { cellWidth: 14, halign: 'right' },
                9: { cellWidth: 26, halign: 'right', fontStyle: 'bold' }
            },
            didParseCell: (data) => {
                if (data.row.index === tableBody.length - 1) {
                    data.cell.styles.fontStyle = 'bold';
                    data.cell.styles.fillColor = [226, 232, 240];
                }
            },
            margin: { left: 10, right: 10, bottom: 14 },
            didDrawPage: (data) => {
                const totalPages = doc.internal.getNumberOfPages();
                doc.setFontSize(7.5);
                doc.setTextColor(100, 116, 139);
                doc.text('SIPE Admin · Anticipos Nova SIPE (Solo Lectura)', 10, pageHeight - 7);
                doc.text(`Página ${data.pageNumber} de ${totalPages}`, pageWidth - 10, pageHeight - 7, { align: 'right' });
            }
        });

        setPreviewState({
            isOpen: true,
            title: 'Estado de Saldos Anticipados',
            subtitle: `${companyName} · ${branchName} · Corte ${formatDateDMY(reportData.cutoff_date)}`,
            badge: 'NOVA SIPE ANTICIPOS',
            fileName: `Estado_Anticipos_${reportData.cutoff_date || cutoffDate}.pdf`,
            pdfSource: doc.output('blob')
        });
    };

    const handleExportBalancesExcel = async () => {
        if (!reportData || sortedCustomers.length === 0) {
            addToast('No hay clientes con anticipos para exportar', 'warning');
            return;
        }
        const { XLSX } = await loadXlsx();
        const sum = reportData.summary || {};
        const rows = sortedCustomers.map((c) => ({
            Cliente: c.customer_name,
            'Nombre Comercial': c.trade_name || '',
            'NIT / DUI': c.tax_id || '',
            NRC: c.nrc || '',
            Sucursal: (c.branches || []).join(', '),
            Estado: c.status,
            'Cant. Anticipos': Number(c.advances_count || 0),
            'Cant. Despachos': Number(c.consumptions_count || 0),
            'Última Actividad': c.last_activity_date ? formatDateDMY(c.last_activity_date) : '',
            'Total Anticipado (+)': Number(c.total_advanced || 0),
            'Total Consumido (-)': Number(c.total_consumed || 0),
            '% Uso': Number(c.consumption_pct || 0),
            'Saldo Disponible': Number(c.available_balance || 0)
        }));
        rows.push({
            Cliente: 'TOTAL GENERAL',
            'Nombre Comercial': '',
            'NIT / DUI': '',
            NRC: '',
            Sucursal: '',
            Estado: '',
            'Cant. Anticipos': Number(sum.total_advances_count || 0),
            'Cant. Despachos': Number(sum.total_consumptions_count || 0),
            'Última Actividad': '',
            'Total Anticipado (+)': Number(sum.total_advanced || 0),
            'Total Consumido (-)': Number(sum.total_consumed || 0),
            '% Uso': '',
            'Saldo Disponible': Number(sum.total_available || 0)
        });

        const ws = XLSX.utils.json_to_sheet(sanitizeSpreadsheetRows(rows));
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Estado Anticipos');
        XLSX.writeFile(wb, `Estado_Anticipos_${reportData.cutoff_date || cutoffDate}.xlsx`);
        addToast('Archivo Excel descargado', 'success');
    };

    const handlePreviewMovementsPdf = async () => {
        if (!movementsData || !selectedCustomer) return;

        const { jsPDF, autoTable } = await loadJsPdf();
        const doc = new jsPDF({
            orientation: 'portrait',
            unit: 'mm',
            format: 'letter'
        });
        const pageWidth = doc.internal.pageSize.getWidth();
        const pageHeight = doc.internal.pageSize.getHeight();
        const customer = movementsData.customer || {};
        const sum = movementsData.summary || {};
        const companyName = movementsData.company?.razon_social || reportData?.company?.razon_social || 'Empresa';
        const branchName = movementsData.branch?.nombre || 'Todas las sucursales';

        doc.setFontSize(12.5);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(15, 23, 42);
        doc.text('ESTADO DE CUENTA DE ANTICIPOS — DEPÓSITOS Y CONSUMOS', pageWidth / 2, 13, { align: 'center' });

        doc.setFontSize(8.2);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(71, 85, 105);
        doc.text(`Empresa: ${companyName} | Sucursal: ${branchName}`, 12, 20);
        doc.text(`Cliente: ${customer.nombre || selectedCustomer.customer_name}`, 12, 25);
        doc.text(`NIT/DUI: ${customer.tax_id || '-'} | NRC: ${customer.nrc || '-'}`, 12, 30);
        doc.text(
            `Período: ${startDate ? formatDateDMY(startDate) : 'Inicio'} al ${endDate ? formatDateDMY(endDate) : formatDateDMY(cutoffDate)}`,
            pageWidth - 12,
            20,
            { align: 'right' }
        );
        doc.text(
            `Anticipado: ${formatCurrency(sum.total_deposited)} | Consumido: ${formatCurrency(sum.total_consumed)}`,
            pageWidth - 12,
            25,
            { align: 'right' }
        );
        doc.setFont('helvetica', 'bold');
        doc.text(`Saldo Disponible: ${formatCurrency(sum.closing_balance)}`, pageWidth - 12, 30, { align: 'right' });

        const rows = filteredMovements.map((m) => {
            const detailParts = [m.detail];
            if (m.payment_details && m.payment_details !== m.detail) detailParts.push(m.payment_details);
            if (m.quantity) detailParts.push(`Cant: ${Number(m.quantity).toFixed(2)}`);
            if (m.vehicle_plate) detailParts.push(`Placa: ${m.vehicle_plate}`);
            if (m.mileage) detailParts.push(`Km: ${m.mileage}`);
            if (m.notes && m.notes !== m.detail) detailParts.push(m.notes);

            return [
                formatDateDMY(m.date),
                m.movement_type === 'SALDO_ANTERIOR' ? 'SALDO ANT.' : m.movement_type,
                `${m.doc_type || ''}\n${m.document_number || ''}`.trim(),
                detailParts.filter(Boolean).join(' · '),
                m.deposit > 0 ? formatCurrency(m.deposit) : '-',
                m.consumption > 0 ? formatCurrency(m.consumption) : '-',
                formatCurrency(m.running_balance)
            ];
        });

        autoTable(doc, {
            head: [['Fecha', 'Tipo', 'Documento / Recibo', 'Detalle (Pago / Producto / Placa)', 'Anticipo (+)', 'Consumo (-)', 'Saldo']],
            body: rows,
            startY: 35,
            theme: 'striped',
            styles: { fontSize: 7.2, cellPadding: 1.7, overflow: 'linebreak' },
            headStyles: { fillColor: [30, 64, 175], textColor: [255, 255, 255], fontStyle: 'bold' },
            columnStyles: {
                0: { cellWidth: 19 },
                1: { cellWidth: 18, halign: 'center' },
                2: { cellWidth: 32 },
                3: { cellWidth: 61 },
                4: { cellWidth: 21, halign: 'right' },
                5: { cellWidth: 21, halign: 'right' },
                6: { cellWidth: 22, halign: 'right', fontStyle: 'bold' }
            },
            margin: { left: 11, right: 11, bottom: 14 },
            didDrawPage: (data) => {
                const totalPages = doc.internal.getNumberOfPages();
                doc.setFontSize(7.5);
                doc.setTextColor(100, 116, 139);
                doc.text('SIPE Admin · Estado de Anticipos Nova SIPE', 11, pageHeight - 7);
                doc.text(`Página ${data.pageNumber} de ${totalPages}`, pageWidth - 11, pageHeight - 7, { align: 'right' });
            }
        });

        const safeName = (customer.nombre || 'Cliente').replace(/[^a-zA-Z0-9_-]/g, '_');
        setPreviewState({
            isOpen: true,
            title: `Anticipos y Consumos — ${customer.nombre || selectedCustomer.customer_name}`,
            subtitle: `${companyName} · ${branchName}`,
            badge: 'ESTADO DE ANTICIPOS',
            fileName: `Movimientos_Anticipos_${safeName}.pdf`,
            pdfSource: doc.output('blob')
        });
    };

    const handleExportMovementsExcel = async () => {
        if (!movementsData || filteredMovements.length === 0) {
            addToast('No hay movimientos para exportar', 'warning');
            return;
        }
        const { XLSX } = await loadXlsx();
        const customer = movementsData.customer || {};
        const rows = filteredMovements.map((m) => ({
            Fecha: formatDateDMY(m.date),
            Tipo: m.movement_type === 'SALDO_ANTERIOR' ? 'SALDO ANTERIOR' : m.movement_type,
            'Tipo Doc.': m.doc_type || '',
            'Documento / Recibo': m.document_number || '',
            Sucursal: m.branch_name || '',
            Detalle: m.detail || '',
            'Forma de Pago': m.payment_details || '',
            Cantidad: m.quantity !== null && m.quantity !== undefined ? Number(m.quantity) : '',
            Placa: m.vehicle_plate || '',
            Kilometraje: m.mileage || '',
            'Anticipo (+)': Number(m.deposit || 0),
            'Consumo (-)': Number(m.consumption || 0),
            'Saldo Disponible': Number(m.running_balance || 0)
        }));

        const ws = XLSX.utils.json_to_sheet(sanitizeSpreadsheetRows(rows));
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Anticipos y Consumos');
        const safeName = (customer.nombre || 'Cliente').replace(/[^a-zA-Z0-9_-]/g, '_');
        XLSX.writeFile(wb, `Movimientos_Anticipos_${safeName}.xlsx`);
        addToast('Movimientos exportados a Excel', 'success');
    };

    const summary = reportData?.summary || {
        total_advanced: 0,
        total_consumed: 0,
        total_available: 0,
        total_customers: 0,
        customers_with_balance: 0,
        customers_exhausted: 0,
        customers_overdrawn: 0,
        total_advances_count: 0,
        total_consumptions_count: 0
    };

    const sortIndicator = (key) => (sortKey === key ? (sortDir === 'asc' ? ' ▲' : ' ▼') : '');

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', animation: 'fadeIn 0.25s ease-out' }}>
            {/* Header */}
            <div className="page-header" style={{ marginBottom: '0.75rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                    <div
                        style={{
                            backgroundColor: 'rgba(16, 185, 129, 0.14)',
                            padding: '0.45rem',
                            borderRadius: '8px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center'
                        }}
                    >
                        <Wallet size={22} color="#10b981" />
                    </div>
                    <div>
                        <h1 style={{ fontSize: '1.22rem', fontWeight: 700, margin: 0 }}>
                            Estado de Saldos Anticipados
                        </h1>
                        <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: 0 }}>
                            Depósitos anticipados y consumos en pista (Nova SIPE) · Doble clic en un cliente para ver su historial
                        </p>
                    </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <button
                        type="button"
                        onClick={handlePreviewBalancesPdf}
                        disabled={loading || sortedCustomers.length === 0}
                        className="btn btn-secondary"
                        style={{ height: '36px', padding: '0 0.9rem', fontSize: '0.825rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                    >
                        <FileText size={15} /> Vista Previa PDF
                    </button>
                    <button
                        type="button"
                        onClick={handleExportBalancesExcel}
                        disabled={loading || sortedCustomers.length === 0}
                        className="btn btn-secondary"
                        style={{ height: '36px', padding: '0 0.9rem', fontSize: '0.825rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                    >
                        <FileSpreadsheet size={15} /> Exportar Excel
                    </button>
                    <button
                        type="button"
                        onClick={() => fetchBalancesReport()}
                        disabled={loading || !selectedCompanyId}
                        className="btn btn-primary"
                        style={{ height: '36px', padding: '0 1rem', fontSize: '0.825rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                    >
                        <RefreshCw size={15} className={loading ? 'spin' : ''} /> Actualizar
                    </button>
                </div>
            </div>

            {/* Filter Card */}
            <form
                onSubmit={handleSearchSubmit}
                className="card glass"
                style={{ padding: '1rem 1.25rem' }}
            >
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: '0.75rem', flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', minWidth: '210px', flex: '1 1 210px' }}>
                        <label style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                            Empresa (Nova SIPE)
                        </label>
                        <select
                            className="form-control"
                            value={selectedCompanyId}
                            onChange={(e) => handleCompanyChange(e.target.value)}
                            disabled={catalogLoading}
                            style={{ height: '36px', fontSize: '0.825rem' }}
                        >
                            {companies.length === 0 && <option value="">Sin empresas disponibles</option>}
                            {companies.map((c) => (
                                <option key={c.id} value={String(c.id)}>
                                    {c.razon_social} {c.nombre_comercial ? `(${c.nombre_comercial})` : ''}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', minWidth: '185px', flex: '1 1 185px' }}>
                        <label style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                            Sucursal
                        </label>
                        <select
                            className="form-control"
                            value={selectedBranchId}
                            onChange={(e) => handleBranchChange(e.target.value)}
                            disabled={catalogLoading || !selectedCompanyId}
                            style={{ height: '36px', fontSize: '0.825rem' }}
                        >
                            <option value="all">Todas las sucursales</option>
                            {companyBranches.map((b) => (
                                <option key={b.id} value={String(b.id)}>
                                    {b.nombre}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', width: '145px' }}>
                        <label style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                            Fecha de Corte
                        </label>
                        <input
                            type="date"
                            className="form-control"
                            value={cutoffDate}
                            onChange={(e) => setCutoffDate(e.target.value)}
                            style={{ height: '36px', fontSize: '0.825rem', width: '145px' }}
                        />
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', width: '175px' }}>
                        <label style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                            Estado del Saldo
                        </label>
                        <select
                            className="form-control"
                            value={statusFilter}
                            onChange={(e) => setStatusFilter(e.target.value)}
                            style={{ height: '36px', fontSize: '0.825rem' }}
                        >
                            <option value="all">Todos los clientes</option>
                            <option value="available">Con saldo disponible</option>
                            <option value="exhausted">Agotados ($0.00)</option>
                            <option value="overdrawn">Sobregirados (&lt; $0.00)</option>
                        </select>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', minWidth: '200px', flex: '1 1 200px' }}>
                        <label style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                            Buscar Cliente
                        </label>
                        <div style={{ position: 'relative' }}>
                            <Search size={14} style={{ position: 'absolute', left: '10px', top: '11px', color: 'var(--text-muted)' }} />
                            <input
                                type="text"
                                className="form-control"
                                placeholder="Nombre, NIT/DUI o NRC..."
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                style={{ height: '36px', fontSize: '0.825rem', paddingLeft: '30px', width: '100%' }}
                            />
                        </div>
                    </div>

                    <button
                        type="submit"
                        disabled={loading || !selectedCompanyId}
                        className="btn btn-primary"
                        style={{ height: '36px', padding: '0 1.25rem', fontSize: '0.825rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                    >
                        <Search size={14} /> Consultar
                    </button>
                </div>
            </form>

            {/* KPI Summary Cards */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
                <div className="card glass" style={{ flex: '1 1 190px', padding: '0.75rem 1rem', borderLeft: '4px solid #10b981' }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                        Saldo Disponible Total
                    </div>
                    <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#10b981', marginTop: '0.15rem' }}>
                        {formatCurrency(summary.total_available)}
                    </div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                        {summary.customers_with_balance} clientes con saldo a favor
                    </div>
                </div>

                <div className="card glass" style={{ flex: '1 1 180px', padding: '0.75rem 1rem', borderLeft: '4px solid var(--primary)' }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                        Total Anticipado (+)
                    </div>
                    <div style={{ fontSize: '1.2rem', fontWeight: 700, marginTop: '0.15rem' }}>
                        {formatCurrency(summary.total_advanced)}
                    </div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                        {summary.total_advances_count} recibos de anticipo
                    </div>
                </div>

                <div className="card glass" style={{ flex: '1 1 180px', padding: '0.75rem 1rem', borderLeft: '4px solid #f59e0b' }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                        Total Consumido (-)
                    </div>
                    <div style={{ fontSize: '1.2rem', fontWeight: 700, color: '#f59e0b', marginTop: '0.15rem' }}>
                        {formatCurrency(summary.total_consumed)}
                    </div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                        {summary.total_consumptions_count} despachos en pista
                    </div>
                </div>

                <div className="card glass" style={{ flex: '1 1 180px', padding: '0.75rem 1rem', borderLeft: `4px solid ${summary.customers_overdrawn > 0 ? '#ef4444' : '#64748b'}` }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                        Cobertura de Clientes
                    </div>
                    <div style={{ fontSize: '1.2rem', fontWeight: 700, marginTop: '0.15rem' }}>
                        {summary.total_customers} Clientes
                    </div>
                    <div style={{ fontSize: '0.74rem', color: summary.customers_overdrawn > 0 ? '#ef4444' : 'var(--text-muted)' }}>
                        {summary.customers_exhausted} agotados · {summary.customers_overdrawn} sobregirados
                    </div>
                </div>
            </div>

            {/* Balances Table */}
            <div className="card glass table-responsive" style={{ padding: '0.75rem' }}>
                {loading || catalogLoading ? (
                    <div style={{ padding: '2.5rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.6rem', color: 'var(--text-muted)' }}>
                        <Loader2 size={20} className="spin" />
                        <span>Consultando anticipos y consumos en Nova SIPE...</span>
                    </div>
                ) : sortedCustomers.length === 0 ? (
                    <div style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                        No se encontraron clientes con anticipos para los filtros seleccionados.
                    </div>
                ) : (
                    <table style={{ width: '100%', minWidth: '960px', borderCollapse: 'collapse' }}>
                        <thead>
                            <tr style={{ borderBottom: '1px solid var(--border)' }}>
                                <th
                                    onClick={() => handleSort('customer_name')}
                                    style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'left', cursor: 'pointer' }}
                                >
                                    Cliente{sortIndicator('customer_name')}
                                </th>
                                <th
                                    onClick={() => handleSort('status')}
                                    style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'center', cursor: 'pointer', width: '110px' }}
                                >
                                    Estado{sortIndicator('status')}
                                </th>
                                <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'center', width: '95px' }}>
                                    Ant. / Desp.
                                </th>
                                <th
                                    onClick={() => handleSort('last_activity_date')}
                                    style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'center', cursor: 'pointer', width: '100px' }}
                                >
                                    Últ. Mov.{sortIndicator('last_activity_date')}
                                </th>
                                <th
                                    onClick={() => handleSort('total_advanced')}
                                    style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'right', cursor: 'pointer', width: '120px' }}
                                >
                                    Anticipado (+){sortIndicator('total_advanced')}
                                </th>
                                <th
                                    onClick={() => handleSort('total_consumed')}
                                    style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'right', cursor: 'pointer', width: '120px' }}
                                >
                                    Consumido (-){sortIndicator('total_consumed')}
                                </th>
                                <th
                                    onClick={() => handleSort('consumption_pct')}
                                    style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'right', cursor: 'pointer', width: '75px' }}
                                >
                                    % Uso{sortIndicator('consumption_pct')}
                                </th>
                                <th
                                    onClick={() => handleSort('available_balance')}
                                    style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'right', cursor: 'pointer', width: '130px' }}
                                >
                                    Saldo Disp.{sortIndicator('available_balance')}
                                </th>
                                <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'center', width: '80px' }}>
                                    Detalle
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {sortedCustomers.map((row) => {
                                const badge = getStatusBadgeStyle(row.status);
                                return (
                                    <tr
                                        key={row.customer_id}
                                        onDoubleClick={() => openCustomerModal(row)}
                                        title="Doble clic para ver anticipos y despachos del cliente"
                                        style={{
                                            borderBottom: '1px solid var(--border)',
                                            cursor: 'pointer',
                                            transition: 'background-color 0.15s ease'
                                        }}
                                        onMouseEnter={(e) => {
                                            e.currentTarget.style.backgroundColor = 'rgba(16, 185, 129, 0.06)';
                                        }}
                                        onMouseLeave={(e) => {
                                            e.currentTarget.style.backgroundColor = 'transparent';
                                        }}
                                    >
                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem' }}>
                                            <div style={{ fontWeight: 600 }}>{row.customer_name}</div>
                                            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                                                NIT/DUI: {row.tax_id} · NRC: {row.nrc}
                                                {selectedBranchId === 'all' && row.branches?.length > 0 ? ` · ${row.branches.join(', ')}` : ''}
                                            </div>
                                        </td>
                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'center' }}>
                                            <span
                                                style={{
                                                    display: 'inline-block',
                                                    fontSize: '0.72rem',
                                                    fontWeight: 700,
                                                    padding: '0.15rem 0.45rem',
                                                    borderRadius: '999px',
                                                    backgroundColor: badge.bg,
                                                    color: badge.color
                                                }}
                                            >
                                                {row.status}
                                            </span>
                                        </td>
                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'center' }}>
                                            {row.advances_count} / {row.consumptions_count}
                                        </td>
                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'center', whiteSpace: 'nowrap' }}>
                                            {row.last_activity_date ? formatDateDMY(row.last_activity_date) : '—'}
                                        </td>
                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                                            {formatCurrency(row.total_advanced)}
                                        </td>
                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: row.total_consumed > 0 ? '#f59e0b' : 'var(--text-muted)' }}>
                                            {formatCurrency(row.total_consumed)}
                                        </td>
                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                                            {Number(row.consumption_pct || 0).toFixed(1)}%
                                        </td>
                                        <td
                                            style={{
                                                padding: '0.45rem 0.5rem',
                                                fontSize: '0.8rem',
                                                textAlign: 'right',
                                                fontVariantNumeric: 'tabular-nums',
                                                fontWeight: 700,
                                                color: row.available_balance < 0 ? '#ef4444' : row.available_balance > 0 ? '#10b981' : 'var(--text-muted)'
                                            }}
                                        >
                                            {formatCurrency(row.available_balance)}
                                        </td>
                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'center' }}>
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    openCustomerModal(row);
                                                }}
                                                className="btn btn-secondary"
                                                title="Ver depósitos y despachos"
                                                style={{ height: '28px', padding: '0 0.55rem', fontSize: '0.74rem', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}
                                            >
                                                <Eye size={13} /> Ver
                                            </button>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                        <tfoot>
                            <tr style={{ borderTop: '2px solid var(--border)', fontWeight: 700, backgroundColor: 'rgba(148, 163, 184, 0.08)' }}>
                                <td style={{ padding: '0.5rem', fontSize: '0.8rem' }}>
                                    TOTAL GENERAL ({summary.total_customers} clientes)
                                </td>
                                <td style={{ padding: '0.5rem', fontSize: '0.8rem', textAlign: 'center' }}>—</td>
                                <td style={{ padding: '0.5rem', fontSize: '0.8rem', textAlign: 'center' }}>
                                    {summary.total_advances_count} / {summary.total_consumptions_count}
                                </td>
                                <td style={{ padding: '0.5rem', fontSize: '0.8rem', textAlign: 'center' }}>—</td>
                                <td style={{ padding: '0.5rem', fontSize: '0.8rem', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                                    {formatCurrency(summary.total_advanced)}
                                </td>
                                <td style={{ padding: '0.5rem', fontSize: '0.8rem', textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: '#f59e0b' }}>
                                    {formatCurrency(summary.total_consumed)}
                                </td>
                                <td style={{ padding: '0.5rem', fontSize: '0.8rem', textAlign: 'right' }}>—</td>
                                <td style={{ padding: '0.5rem', fontSize: '0.82rem', textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: '#10b981' }}>
                                    {formatCurrency(summary.total_available)}
                                </td>
                                <td style={{ padding: '0.5rem' }} />
                            </tr>
                        </tfoot>
                    </table>
                )}
            </div>

            {/* Customer Movements Modal (Anticipos y Despachos) */}
            <Modal
                open={modalOpen}
                onClose={closeCustomerModal}
                title={selectedCustomer ? `Anticipos y Consumos — ${selectedCustomer.customer_name}` : 'Anticipos y Consumos'}
                size="xl"
            >
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                    {/* Customer metadata strip */}
                    <div
                        style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            gap: '0.75rem',
                            padding: '0.65rem 0.85rem',
                            borderRadius: '8px',
                            backgroundColor: 'rgba(148, 163, 184, 0.08)',
                            border: '1px solid var(--border)',
                            fontSize: '0.78rem'
                        }}
                    >
                        <span><strong>NIT/DUI:</strong> {movementsData?.customer?.tax_id || selectedCustomer?.tax_id || '-'}</span>
                        <span><strong>NRC:</strong> {movementsData?.customer?.nrc || selectedCustomer?.nrc || '-'}</span>
                        <span><strong>Teléfono:</strong> {movementsData?.customer?.telefono || selectedCustomer?.phone || '-'}</span>
                        <span><strong>Sucursal:</strong> {movementsData?.branch?.nombre || 'Todas las sucursales'}</span>
                    </div>

                    {/* Modal KPI Summary */}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
                        <div className="card glass" style={{ flex: '1 1 170px', padding: '0.65rem 0.9rem' }}>
                            <div style={{ fontSize: '0.72rem', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: 700 }}>
                                Total Anticipado (+)
                            </div>
                            <div style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--primary)' }}>
                                {formatCurrency(movementsData?.summary?.total_deposited || 0)}
                            </div>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                                {movementsData?.summary?.advances_count || 0} recibos de anticipo
                            </div>
                        </div>

                        <div className="card glass" style={{ flex: '1 1 170px', padding: '0.65rem 0.9rem' }}>
                            <div style={{ fontSize: '0.72rem', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: 700 }}>
                                Total Consumido (-)
                            </div>
                            <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#f59e0b' }}>
                                {formatCurrency(movementsData?.summary?.total_consumed || 0)}
                            </div>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                                {movementsData?.summary?.dispatches_count || 0} despachos en pista
                            </div>
                        </div>

                        <div className="card glass" style={{ flex: '1 1 170px', padding: '0.65rem 0.9rem' }}>
                            <div style={{ fontSize: '0.72rem', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: 700 }}>
                                Saldo Disponible
                            </div>
                            <div
                                style={{
                                    fontSize: '1.1rem',
                                    fontWeight: 700,
                                    color: (movementsData?.summary?.closing_balance ?? 0) < 0 ? '#ef4444' : '#10b981'
                                }}
                            >
                                {formatCurrency(movementsData?.summary?.closing_balance ?? selectedCustomer?.available_balance ?? 0)}
                            </div>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                                Saldo al corte general: {formatCurrency(selectedCustomer?.available_balance || 0)}
                            </div>
                        </div>
                    </div>

                    {/* Modal Filters & Export Toolbar */}
                    <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: '0.6rem', flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'flex-end', gap: '0.5rem', flexWrap: 'wrap' }}>
                            <div style={{ display: 'inline-flex', gap: '0.25rem' }}>
                                {[
                                    { id: 'ALL', label: 'Todos' },
                                    { id: 'ANTICIPO', label: 'Anticipos' },
                                    { id: 'DESPACHO', label: 'Despachos' }
                                ].map((tab) => (
                                    <button
                                        key={tab.id}
                                        type="button"
                                        onClick={() => setMovementTypeFilter(tab.id)}
                                        className={movementTypeFilter === tab.id ? 'btn btn-primary' : 'btn btn-secondary'}
                                        style={{ height: '36px', padding: '0 0.75rem', fontSize: '0.8rem' }}
                                    >
                                        {tab.label}
                                    </button>
                                ))}
                            </div>

                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem', width: '135px' }}>
                                <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600 }}>Desde</label>
                                <input
                                    type="date"
                                    className="form-control"
                                    value={startDate}
                                    onChange={(e) => setStartDate(e.target.value)}
                                    style={{ height: '36px', fontSize: '0.8rem', width: '135px' }}
                                />
                            </div>

                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem', width: '135px' }}>
                                <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600 }}>Hasta</label>
                                <input
                                    type="date"
                                    className="form-control"
                                    value={endDate}
                                    onChange={(e) => setEndDate(e.target.value)}
                                    style={{ height: '36px', fontSize: '0.8rem', width: '135px' }}
                                />
                            </div>

                            <button
                                type="button"
                                onClick={() => selectedCustomer && fetchCustomerMovements(selectedCustomer.customer_id, startDate, endDate)}
                                disabled={movementsLoading}
                                className="btn btn-primary"
                                style={{ height: '36px', padding: '0 0.9rem', fontSize: '0.8rem' }}
                            >
                                Filtrar
                            </button>

                            <input
                                type="text"
                                className="form-control"
                                placeholder="Buscar doc, placa, ref..."
                                value={movementSearch}
                                onChange={(e) => setMovementSearch(e.target.value)}
                                style={{ height: '36px', fontSize: '0.8rem', width: '185px' }}
                            />
                        </div>

                        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                            <button
                                type="button"
                                onClick={handlePreviewMovementsPdf}
                                disabled={movementsLoading || filteredMovements.length === 0}
                                className="btn btn-secondary"
                                style={{ height: '36px', padding: '0 0.8rem', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                            >
                                <FileText size={14} /> PDF
                            </button>
                            <button
                                type="button"
                                onClick={handleExportMovementsExcel}
                                disabled={movementsLoading || filteredMovements.length === 0}
                                className="btn btn-secondary"
                                style={{ height: '36px', padding: '0 0.8rem', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                            >
                                <Download size={14} /> Excel
                            </button>
                        </div>
                    </div>

                    {/* Movements Ledger Table */}
                    <div className="table-responsive" style={{ maxHeight: '52vh', overflowY: 'auto', border: '1px solid var(--border)', borderRadius: '8px' }}>
                        {movementsLoading ? (
                            <div style={{ padding: '2rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', color: 'var(--text-muted)' }}>
                                <Loader2 size={18} className="spin" />
                                <span>Cargando historial de anticipos y consumos...</span>
                            </div>
                        ) : filteredMovements.length === 0 ? (
                            <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.82rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.45rem' }}>
                                <AlertCircle size={16} />
                                <span>No hay movimientos registrados para este criterio.</span>
                            </div>
                        ) : (
                            <table style={{ width: '100%', minWidth: '860px', borderCollapse: 'collapse' }}>
                                <thead>
                                    <tr style={{ borderBottom: '1px solid var(--border)', backgroundColor: 'var(--card-bg)', position: 'sticky', top: 0 }}>
                                        <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'left', width: '92px' }}>
                                            Fecha
                                        </th>
                                        <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'center', width: '100px' }}>
                                            Tipo
                                        </th>
                                        <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'left', width: '175px' }}>
                                            Documento / Recibo
                                        </th>
                                        <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'left' }}>
                                            Detalle (Forma de Pago / Producto / Placa)
                                        </th>
                                        <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'right', width: '105px' }}>
                                            Anticipo (+)
                                        </th>
                                        <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'right', width: '105px' }}>
                                            Consumo (-)
                                        </th>
                                        <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'right', width: '110px' }}>
                                            Saldo
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredMovements.map((m) => {
                                        const isAdvance = m.movement_type === 'ANTICIPO';
                                        const isDispatch = m.movement_type === 'DESPACHO';
                                        return (
                                            <tr key={m.id} style={{ borderBottom: '1px solid var(--border)' }}>
                                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', whiteSpace: 'nowrap' }}>
                                                    {formatDateDMY(m.date)}
                                                </td>
                                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'center' }}>
                                                    <span
                                                        style={{
                                                            display: 'inline-flex',
                                                            alignItems: 'center',
                                                            gap: '0.25rem',
                                                            fontSize: '0.72rem',
                                                            fontWeight: 700,
                                                            padding: '0.15rem 0.45rem',
                                                            borderRadius: '999px',
                                                            backgroundColor: isAdvance
                                                                ? 'rgba(16, 185, 129, 0.14)'
                                                                : isDispatch
                                                                  ? 'rgba(245, 158, 11, 0.14)'
                                                                  : 'rgba(148, 163, 184, 0.18)',
                                                            color: isAdvance ? '#10b981' : isDispatch ? '#f59e0b' : 'var(--text)'
                                                        }}
                                                    >
                                                        {isAdvance && <ArrowDownCircle size={12} />}
                                                        {isDispatch && <ArrowUpCircle size={12} />}
                                                        {m.movement_type === 'SALDO_ANTERIOR' ? 'SALDO ANT.' : m.movement_type}
                                                    </span>
                                                </td>
                                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem' }}>
                                                    <div style={{ fontWeight: 600 }}>{m.document_number}</div>
                                                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                                                        {m.doc_type}{m.branch_name ? ` · ${m.branch_name}` : ''}
                                                    </div>
                                                </td>
                                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem' }}>
                                                    <div>{m.detail}</div>
                                                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                                                        {m.payment_details && m.payment_details !== m.detail && (
                                                            <span>{m.payment_details}</span>
                                                        )}
                                                        {m.quantity !== null && m.quantity !== undefined && (
                                                            <span>Cant: {Number(m.quantity).toFixed(2)}</span>
                                                        )}
                                                        {m.vehicle_plate && <span>Placa: {m.vehicle_plate}</span>}
                                                        {m.mileage && <span>Km: {m.mileage}</span>}
                                                        {m.notes && m.notes !== m.detail && <span>{m.notes}</span>}
                                                    </div>
                                                </td>
                                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: m.deposit > 0 ? '#10b981' : 'var(--text-muted)' }}>
                                                    {m.deposit > 0 ? formatCurrency(m.deposit) : '—'}
                                                </td>
                                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: m.consumption > 0 ? '#f59e0b' : 'var(--text-muted)' }}>
                                                    {m.consumption > 0 ? formatCurrency(m.consumption) : '—'}
                                                </td>
                                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: 700, color: m.running_balance < 0 ? '#ef4444' : 'var(--text)' }}>
                                                    {formatCurrency(m.running_balance)}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        )}
                    </div>
                </div>
            </Modal>

            {/* Shared PDF Preview Modal */}
            <ReportPreviewModal
                isOpen={previewState.isOpen}
                onClose={() => setPreviewState((prev) => ({ ...prev, isOpen: false, pdfSource: null }))}
                title={previewState.title}
                subtitle={previewState.subtitle}
                badge={previewState.badge}
                fileName={previewState.fileName}
                pdfSource={previewState.pdfSource}
            />
        </div>
    );
}

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    AlertCircle,
    ArrowDownCircle,
    ArrowUpCircle,
    Building2,
    Download,
    Eye,
    FileSpreadsheet,
    FileText,
    Loader2,
    RefreshCw,
    Search,
    Users
} from 'lucide-react';
import { loadXlsx, loadJsPdf } from '../utils/lazyExport';
import api from '../services/api';
import { useToast } from '../components/Toast';
import Modal from '../components/Modal';
import ReportPreviewModal from '../components/ReportPreviewModal';
import { formatDateDMY, todayStr } from '../utils/date';
import { sanitizeSpreadsheetRows } from '../utils/exportSanitizer';

/**
 * Formats a numeric value as USD currency for UI, Excel headers, and PDF reports.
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
 * Maps internal Nova SIPE CXC mode keys to user-friendly Spanish labels.
 */
function formatCxcModeLabel(mode) {
    if (mode === 'vales_only') return 'Vales / Créditos de Pista';
    if (mode === 'hybrid') return 'Híbrido (DTE + Créditos de Pista)';
    return 'Solo DTE Facturados';
}

export default function EstadoCxc() {
    const { addToast } = useToast();

    // Catalog & filter state
    const [catalogLoading, setCatalogLoading] = useState(true);
    const [companies, setCompanies] = useState([]);
    const [branches, setBranches] = useState([]);
    const [selectedCompanyId, setSelectedCompanyId] = useState('');
    const [selectedBranchId, setSelectedBranchId] = useState('all');
    const [cutoffDate, setCutoffDate] = useState(todayStr);
    const [agingRange, setAgingRange] = useState('all');
    const [searchTerm, setSearchTerm] = useState('');

    // Balances table & sorting state
    const [loading, setLoading] = useState(false);
    const [reportData, setReportData] = useState(null);
    const [sortKey, setSortKey] = useState('total_balance');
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

    // PDF preview state
    const [previewState, setPreviewState] = useState({
        isOpen: false,
        title: '',
        subtitle: '',
        badge: '',
        fileName: 'reporte_cxc.pdf',
        pdfSource: null
    });

    const companyBranches = useMemo(() => {
        if (!selectedCompanyId) return [];
        return branches.filter((b) => String(b.company_id) === String(selectedCompanyId));
    }, [branches, selectedCompanyId]);

    const fetchBalancesReport = useCallback(
        async ({ companyId, branchId, cutoff, range, search } = {}) => {
            const targetCompany = companyId ?? selectedCompanyId;
            if (!targetCompany) return;

            setLoading(true);
            try {
                const params = {
                    company_id: targetCompany,
                    branch_id: branchId ?? selectedBranchId,
                    fecha_corte: cutoff ?? cutoffDate,
                    rango: range ?? agingRange
                };
                const trimmedSearch = String(search ?? searchTerm).trim();
                if (trimmedSearch) {
                    params.search = trimmedSearch;
                }

                const { data } = await api.get('/consultas/cxc/saldos', { params });
                setReportData(data);
            } catch (error) {
                console.error('Error fetching CXC balances:', error);
                addToast(
                    error.response?.data?.message || 'Error al consultar saldos de CXC en Nova SIPE',
                    'error'
                );
            } finally {
                setLoading(false);
            }
        },
        [selectedCompanyId, selectedBranchId, cutoffDate, agingRange, searchTerm, addToast]
    );

    const fetchCatalogs = useCallback(async () => {
        setCatalogLoading(true);
        try {
            const { data } = await api.get('/consultas/cxc/catalogos');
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
                    range: 'all',
                    search: ''
                });
            }
        } catch (error) {
            console.error('Error fetching CXC catalogs:', error);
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
        // Run initial catalog load once on mount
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
                range: agingRange,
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
                range: agingRange,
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
            setSortDir(key === 'customer_name' ? 'asc' : 'desc');
        }
    };

    const sortedCustomers = useMemo(() => {
        const rows = Array.isArray(reportData?.customers) ? [...reportData.customers] : [];
        const factor = sortDir === 'asc' ? 1 : -1;
        rows.sort((a, b) => {
            if (sortKey === 'customer_name') {
                return String(a.customer_name || '').localeCompare(String(b.customer_name || ''), 'es') * factor;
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

                const { data } = await api.get(`/consultas/cxc/cliente/${customerId}/movimientos`, { params });
                setMovementsData(data);
            } catch (error) {
                console.error('Error fetching customer movements:', error);
                addToast(
                    error.response?.data?.message || 'Error al cargar despachos y abonos del cliente',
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
                    m.product_description,
                    m.vehicle_plate,
                    m.payment_method,
                    m.reference,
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

    const handlePreviewAgingPdf = async () => {
        if (!reportData || sortedCustomers.length === 0) {
            addToast('No hay clientes con saldo para previsualizar', 'warning');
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
        doc.text('ESTADO DE CUENTAS POR COBRAR — ANTIGÜEDAD DE SALDOS', pageWidth / 2, 13, { align: 'center' });

        doc.setFontSize(8.5);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(71, 85, 105);
        doc.text(`Empresa: ${companyName}`, 12, 20);
        doc.text(`Sucursal: ${branchName}`, 12, 25);
        doc.text(`Fecha de corte: ${formatDateDMY(reportData.cutoff_date)}`, pageWidth - 12, 20, { align: 'right' });
        doc.text(`Clientes: ${sum.total_customers || 0} | Saldo Total: ${formatCurrency(sum.total_balance)}`, pageWidth - 12, 25, { align: 'right' });

        const tableBody = sortedCustomers.map((c, idx) => [
            idx + 1,
            c.customer_name,
            c.tax_id || '-',
            c.pending_docs_count,
            `${c.max_age_days || 0} d`,
            formatCurrency(c.bucket_0_30),
            formatCurrency(c.bucket_31_60),
            formatCurrency(c.bucket_61_90),
            formatCurrency(c.bucket_over_90),
            formatCurrency(c.total_balance)
        ]);

        tableBody.push([
            '',
            'TOTAL GENERAL',
            '',
            sum.total_pending_docs || 0,
            '',
            formatCurrency(sum.bucket_0_30),
            formatCurrency(sum.bucket_31_60),
            formatCurrency(sum.bucket_61_90),
            formatCurrency(sum.bucket_over_90),
            formatCurrency(sum.total_balance)
        ]);

        autoTable(doc, {
            head: [[
                '#',
                'Cliente',
                'NIT / DUI',
                'Docs',
                'Mora Máx.',
                '0 - 30 días',
                '31 - 60 días',
                '61 - 90 días',
                'Más de 90 días',
                'Saldo Total'
            ]],
            body: tableBody,
            startY: 29,
            theme: 'striped',
            styles: { fontSize: 7.4, cellPadding: 1.8, overflow: 'linebreak' },
            headStyles: { fillColor: [30, 64, 175], textColor: [255, 255, 255], fontStyle: 'bold' },
            columnStyles: {
                0: { cellWidth: 9, halign: 'center' },
                1: { cellWidth: 66 },
                2: { cellWidth: 30 },
                3: { cellWidth: 12, halign: 'center' },
                4: { cellWidth: 18, halign: 'center' },
                5: { cellWidth: 23, halign: 'right' },
                6: { cellWidth: 23, halign: 'right' },
                7: { cellWidth: 23, halign: 'right' },
                8: { cellWidth: 24, halign: 'right' },
                9: { cellWidth: 27, halign: 'right', fontStyle: 'bold' }
            },
            didParseCell: (data) => {
                if (data.row.index === tableBody.length - 1) {
                    data.cell.styles.fontStyle = 'bold';
                    data.cell.styles.fillColor = [226, 232, 240];
                }
            },
            margin: { left: 12, right: 12, bottom: 14 },
            didDrawPage: (data) => {
                const totalPages = doc.internal.getNumberOfPages();
                doc.setFontSize(7.5);
                doc.setTextColor(100, 116, 139);
                doc.text('SIPE Admin · Conexión Nova SIPE (Solo Lectura)', 12, pageHeight - 7);
                doc.text(`Página ${data.pageNumber} de ${totalPages}`, pageWidth - 12, pageHeight - 7, { align: 'right' });
            }
        });

        const pdfBlob = doc.output('blob');
        setPreviewState({
            isOpen: true,
            title: 'Estado de Cuentas por Cobrar (CXC)',
            subtitle: `${companyName} · ${branchName} · Corte ${formatDateDMY(reportData.cutoff_date)}`,
            badge: 'NOVA SIPE CXC',
            fileName: `Estado_CXC_${reportData.cutoff_date || cutoffDate}.pdf`,
            pdfSource: pdfBlob
        });
    };

    const handleExportAgingExcel = async () => {
        if (!reportData || sortedCustomers.length === 0) {
            addToast('No hay clientes con saldo para exportar', 'warning');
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
            'Docs Pendientes': Number(c.pending_docs_count || 0),
            'Mora Máxima (días)': Number(c.max_age_days || 0),
            '0 - 30 días': Number(c.bucket_0_30 || 0),
            '31 - 60 días': Number(c.bucket_31_60 || 0),
            '61 - 90 días': Number(c.bucket_61_90 || 0),
            'Más de 90 días': Number(c.bucket_over_90 || 0),
            'Saldo Total': Number(c.total_balance || 0)
        }));
        rows.push({
            Cliente: 'TOTAL GENERAL',
            'Nombre Comercial': '',
            'NIT / DUI': '',
            NRC: '',
            Sucursal: '',
            'Docs Pendientes': Number(sum.total_pending_docs || 0),
            'Mora Máxima (días)': '',
            '0 - 30 días': Number(sum.bucket_0_30 || 0),
            '31 - 60 días': Number(sum.bucket_31_60 || 0),
            '61 - 90 días': Number(sum.bucket_61_90 || 0),
            'Más de 90 días': Number(sum.bucket_over_90 || 0),
            'Saldo Total': Number(sum.total_balance || 0)
        });

        const ws = XLSX.utils.json_to_sheet(sanitizeSpreadsheetRows(rows));
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Antigüedad CXC');
        XLSX.writeFile(wb, `Estado_CXC_${reportData.cutoff_date || cutoffDate}.xlsx`);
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
        doc.text('ESTADO DE CUENTA — DESPACHOS Y ABONOS (CXC)', pageWidth / 2, 13, { align: 'center' });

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
        doc.text(`Total Despachos: ${formatCurrency(sum.total_charges)} | Total Abonos: ${formatCurrency(sum.total_payments)}`, pageWidth - 12, 25, { align: 'right' });
        doc.setFont('helvetica', 'bold');
        doc.text(`Saldo Final: ${formatCurrency(sum.closing_balance)}`, pageWidth - 12, 30, { align: 'right' });

        const rows = filteredMovements.map((m) => {
            const detailParts = [m.product_description];
            if (m.quantity) detailParts.push(`Cant: ${Number(m.quantity).toFixed(2)}`);
            if (m.vehicle_plate) detailParts.push(`Placa: ${m.vehicle_plate}`);
            if (m.payment_method) detailParts.push(`Método: ${m.payment_method}`);
            if (m.reference) detailParts.push(`Ref: ${m.reference}`);
            if (m.notes) detailParts.push(m.notes);

            return [
                formatDateDMY(m.date),
                m.movement_type === 'SALDO_ANTERIOR' ? 'SALDO ANT.' : m.movement_type,
                `${m.doc_type || ''}\n${m.document_number || ''}`.trim(),
                detailParts.filter(Boolean).join(' · '),
                m.charge > 0 ? formatCurrency(m.charge) : '-',
                m.payment > 0 ? formatCurrency(m.payment) : '-',
                formatCurrency(m.running_balance)
            ];
        });

        autoTable(doc, {
            head: [['Fecha', 'Mov.', 'Documento / Recibo', 'Detalle (Despacho / Forma de Pago)', 'Despacho (+)', 'Abono (-)', 'Saldo']],
            body: rows,
            startY: 35,
            theme: 'striped',
            styles: { fontSize: 7.2, cellPadding: 1.7, overflow: 'linebreak' },
            headStyles: { fillColor: [15, 118, 110], textColor: [255, 255, 255], fontStyle: 'bold' },
            columnStyles: {
                0: { cellWidth: 19 },
                1: { cellWidth: 18, halign: 'center' },
                2: { cellWidth: 34 },
                3: { cellWidth: 59 },
                4: { cellWidth: 21, halign: 'right' },
                5: { cellWidth: 21, halign: 'right' },
                6: { cellWidth: 22, halign: 'right', fontStyle: 'bold' }
            },
            margin: { left: 11, right: 11, bottom: 14 },
            didDrawPage: (data) => {
                const totalPages = doc.internal.getNumberOfPages();
                doc.setFontSize(7.5);
                doc.setTextColor(100, 116, 139);
                doc.text('SIPE Admin · Movimientos CXC Nova SIPE', 11, pageHeight - 7);
                doc.text(`Página ${data.pageNumber} de ${totalPages}`, pageWidth - 11, pageHeight - 7, { align: 'right' });
            }
        });

        const safeName = (customer.nombre || 'Cliente').replace(/[^a-zA-Z0-9_-]/g, '_');
        setPreviewState({
            isOpen: true,
            title: `Movimientos CXC — ${customer.nombre || selectedCustomer.customer_name}`,
            subtitle: `${companyName} · ${branchName}`,
            badge: 'ESTADO DE CUENTA',
            fileName: `Movimientos_CXC_${safeName}.pdf`,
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
            Movimiento: m.movement_type === 'SALDO_ANTERIOR' ? 'SALDO ANTERIOR' : m.movement_type,
            'Tipo Documento': m.doc_type || '',
            'Documento / Recibo': m.document_number || '',
            Sucursal: m.branch_name || '',
            Detalle: m.product_description || '',
            Cantidad: m.quantity !== null && m.quantity !== undefined ? Number(m.quantity) : '',
            Placa: m.vehicle_plate || '',
            Kilometraje: m.mileage || '',
            'Método Pago': m.payment_method || '',
            Referencia: m.reference || '',
            'Despacho (+)': Number(m.charge || 0),
            'Abono (-)': Number(m.payment || 0),
            'Saldo Corrido': Number(m.running_balance || 0)
        }));

        const ws = XLSX.utils.json_to_sheet(sanitizeSpreadsheetRows(rows));
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Despachos y Abonos');
        const safeName = (customer.nombre || 'Cliente').replace(/[^a-zA-Z0-9_-]/g, '_');
        XLSX.writeFile(wb, `Movimientos_CXC_${safeName}.xlsx`);
        addToast('Movimientos exportados a Excel', 'success');
    };

    const summary = reportData?.summary || {
        total_balance: 0,
        bucket_0_30: 0,
        bucket_31_60: 0,
        bucket_61_90: 0,
        bucket_over_90: 0,
        total_customers: 0,
        total_pending_docs: 0,
        customers_over_90: 0
    };

    const sortIndicator = (key) => (sortKey === key ? (sortDir === 'asc' ? ' ▲' : ' ▼') : '');

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', animation: 'fadeIn 0.25s ease-out' }}>
            {/* Header */}
            <div className="page-header" style={{ marginBottom: '0.75rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                    <div
                        style={{
                            backgroundColor: 'rgba(37, 99, 235, 0.14)',
                            padding: '0.45rem',
                            borderRadius: '8px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center'
                        }}
                    >
                        <Users size={22} color="var(--primary)" />
                    </div>
                    <div>
                        <h1 style={{ fontSize: '1.22rem', fontWeight: 700, margin: 0 }}>
                            Estado de Cuentas por Cobrar (CXC)
                        </h1>
                        <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: 0 }}>
                            Antigüedad de saldos en Nova SIPE (30, 60, 90+ días) · Doble clic en un cliente para ver despachos y abonos
                        </p>
                    </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <button
                        type="button"
                        onClick={handlePreviewAgingPdf}
                        disabled={loading || sortedCustomers.length === 0}
                        className="btn btn-secondary"
                        style={{ height: '36px', padding: '0 0.9rem', fontSize: '0.825rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                    >
                        <FileText size={15} /> Vista Previa PDF
                    </button>
                    <button
                        type="button"
                        onClick={handleExportAgingExcel}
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

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', width: '165px' }}>
                        <label style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                            Rango Antigüedad
                        </label>
                        <select
                            className="form-control"
                            value={agingRange}
                            onChange={(e) => setAgingRange(e.target.value)}
                            style={{ height: '36px', fontSize: '0.825rem' }}
                        >
                            <option value="all">Todos los saldos</option>
                            <option value="0_30">0 - 30 días</option>
                            <option value="31_60">31 - 60 días</option>
                            <option value="61_90">61 - 90 días</option>
                            <option value="over_90">Más de 90 días</option>
                            <option value="overdue_30">Vencido (&gt; 30 días)</option>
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

                {Array.isArray(reportData?.branch_configs) && reportData.branch_configs.length > 0 && (
                    <div style={{ marginTop: '0.65rem', display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                        <Building2 size={13} />
                        <span>Fuente activa por sucursal:</span>
                        {reportData.branch_configs.map((cfg) => (
                            <span
                                key={cfg.branch_id}
                                style={{
                                    padding: '0.12rem 0.45rem',
                                    borderRadius: '999px',
                                    backgroundColor: 'rgba(59, 130, 246, 0.1)',
                                    border: '1px solid rgba(59, 130, 246, 0.25)',
                                    color: 'var(--text)'
                                }}
                            >
                                <strong>{cfg.branch_name}:</strong> {formatCxcModeLabel(cfg.mode)}
                                {cfg.desdeFecha ? ` (desde ${formatDateDMY(cfg.desdeFecha)})` : ''}
                            </span>
                        ))}
                    </div>
                )}
            </form>

            {/* KPI Summary Cards */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
                <div className="card glass" style={{ flex: '1 1 180px', padding: '0.75rem 1rem', borderLeft: '4px solid var(--primary)' }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                        Saldo Total CXC
                    </div>
                    <div style={{ fontSize: '1.25rem', fontWeight: 700, marginTop: '0.15rem' }}>
                        {formatCurrency(summary.total_balance)}
                    </div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                        {summary.total_customers} clientes · {summary.total_pending_docs} docs pendientes
                    </div>
                </div>

                <div className="card glass" style={{ flex: '1 1 160px', padding: '0.75rem 1rem', borderLeft: '4px solid #10b981' }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                        0 - 30 Días (Corriente)
                    </div>
                    <div style={{ fontSize: '1.2rem', fontWeight: 700, color: '#10b981', marginTop: '0.15rem' }}>
                        {formatCurrency(summary.bucket_0_30)}
                    </div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                        {summary.total_balance > 0 ? `${((summary.bucket_0_30 / summary.total_balance) * 100).toFixed(1)}% de cartera` : '0.0%'}
                    </div>
                </div>

                <div className="card glass" style={{ flex: '1 1 160px', padding: '0.75rem 1rem', borderLeft: '4px solid #f59e0b' }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                        31 - 60 Días
                    </div>
                    <div style={{ fontSize: '1.2rem', fontWeight: 700, color: '#f59e0b', marginTop: '0.15rem' }}>
                        {formatCurrency(summary.bucket_31_60)}
                    </div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                        {summary.total_balance > 0 ? `${((summary.bucket_31_60 / summary.total_balance) * 100).toFixed(1)}% de cartera` : '0.0%'}
                    </div>
                </div>

                <div className="card glass" style={{ flex: '1 1 160px', padding: '0.75rem 1rem', borderLeft: '4px solid #f97316' }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                        61 - 90 Días
                    </div>
                    <div style={{ fontSize: '1.2rem', fontWeight: 700, color: '#f97316', marginTop: '0.15rem' }}>
                        {formatCurrency(summary.bucket_61_90)}
                    </div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                        {summary.total_balance > 0 ? `${((summary.bucket_61_90 / summary.total_balance) * 100).toFixed(1)}% de cartera` : '0.0%'}
                    </div>
                </div>

                <div className="card glass" style={{ flex: '1 1 165px', padding: '0.75rem 1rem', borderLeft: '4px solid #ef4444' }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                        Más de 90 Días
                    </div>
                    <div style={{ fontSize: '1.2rem', fontWeight: 700, color: summary.bucket_over_90 > 0 ? '#ef4444' : 'var(--text)', marginTop: '0.15rem' }}>
                        {formatCurrency(summary.bucket_over_90)}
                    </div>
                    <div style={{ fontSize: '0.74rem', color: summary.customers_over_90 > 0 ? '#ef4444' : 'var(--text-muted)' }}>
                        {summary.customers_over_90} clientes críticos (&gt;90d)
                    </div>
                </div>
            </div>

            {/* Customers Aging Table */}
            <div className="card glass table-responsive" style={{ padding: '0.75rem' }}>
                {loading || catalogLoading ? (
                    <div style={{ padding: '2.5rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.6rem', color: 'var(--text-muted)' }}>
                        <Loader2 size={20} className="spin" />
                        <span>Consultando antigüedad de saldos en Nova SIPE...</span>
                    </div>
                ) : sortedCustomers.length === 0 ? (
                    <div style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                        No se encontraron clientes con saldo pendiente para los filtros seleccionados.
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
                                    onClick={() => handleSort('pending_docs_count')}
                                    style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'center', cursor: 'pointer', width: '70px' }}
                                >
                                    Docs{sortIndicator('pending_docs_count')}
                                </th>
                                <th
                                    onClick={() => handleSort('max_age_days')}
                                    style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'center', cursor: 'pointer', width: '90px' }}
                                >
                                    Mora Máx.{sortIndicator('max_age_days')}
                                </th>
                                <th
                                    onClick={() => handleSort('bucket_0_30')}
                                    style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'right', cursor: 'pointer', width: '115px' }}
                                >
                                    0 - 30 días{sortIndicator('bucket_0_30')}
                                </th>
                                <th
                                    onClick={() => handleSort('bucket_31_60')}
                                    style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'right', cursor: 'pointer', width: '115px' }}
                                >
                                    31 - 60 días{sortIndicator('bucket_31_60')}
                                </th>
                                <th
                                    onClick={() => handleSort('bucket_61_90')}
                                    style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'right', cursor: 'pointer', width: '115px' }}
                                >
                                    61 - 90 días{sortIndicator('bucket_61_90')}
                                </th>
                                <th
                                    onClick={() => handleSort('bucket_over_90')}
                                    style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'right', cursor: 'pointer', width: '115px' }}
                                >
                                    +90 días{sortIndicator('bucket_over_90')}
                                </th>
                                <th
                                    onClick={() => handleSort('total_balance')}
                                    style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'right', cursor: 'pointer', width: '125px' }}
                                >
                                    Saldo Total{sortIndicator('total_balance')}
                                </th>
                                <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'center', width: '80px' }}>
                                    Detalle
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {sortedCustomers.map((row) => {
                                const badgeBg =
                                    row.max_age_days > 90
                                        ? 'rgba(239, 68, 68, 0.14)'
                                        : row.max_age_days > 60
                                          ? 'rgba(249, 115, 22, 0.14)'
                                          : row.max_age_days > 30
                                            ? 'rgba(245, 158, 11, 0.14)'
                                            : 'rgba(16, 185, 129, 0.14)';
                                const badgeColor =
                                    row.max_age_days > 90
                                        ? '#ef4444'
                                        : row.max_age_days > 60
                                          ? '#f97316'
                                          : row.max_age_days > 30
                                            ? '#f59e0b'
                                            : '#10b981';

                                return (
                                    <tr
                                        key={row.customer_id}
                                        onDoubleClick={() => openCustomerModal(row)}
                                        title="Doble clic para ver despachos y abonos del cliente"
                                        style={{
                                            borderBottom: '1px solid var(--border)',
                                            cursor: 'pointer',
                                            transition: 'background-color 0.15s ease'
                                        }}
                                        onMouseEnter={(e) => {
                                            e.currentTarget.style.backgroundColor = 'rgba(59, 130, 246, 0.06)';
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
                                            {row.pending_docs_count}
                                        </td>
                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'center' }}>
                                            <span
                                                style={{
                                                    display: 'inline-block',
                                                    fontSize: '0.72rem',
                                                    fontWeight: 700,
                                                    padding: '0.15rem 0.45rem',
                                                    borderRadius: '999px',
                                                    backgroundColor: badgeBg,
                                                    color: badgeColor
                                                }}
                                            >
                                                {row.max_age_days} d
                                            </span>
                                        </td>
                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                                            {row.bucket_0_30 > 0 ? formatCurrency(row.bucket_0_30) : '—'}
                                        </td>
                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: row.bucket_31_60 > 0 ? '#f59e0b' : 'var(--text-muted)' }}>
                                            {row.bucket_31_60 > 0 ? formatCurrency(row.bucket_31_60) : '—'}
                                        </td>
                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: row.bucket_61_90 > 0 ? '#f97316' : 'var(--text-muted)' }}>
                                            {row.bucket_61_90 > 0 ? formatCurrency(row.bucket_61_90) : '—'}
                                        </td>
                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: row.bucket_over_90 > 0 ? 700 : 400, color: row.bucket_over_90 > 0 ? '#ef4444' : 'var(--text-muted)' }}>
                                            {row.bucket_over_90 > 0 ? formatCurrency(row.bucket_over_90) : '—'}
                                        </td>
                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: 700 }}>
                                            {formatCurrency(row.total_balance)}
                                        </td>
                                        <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'center' }}>
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    openCustomerModal(row);
                                                }}
                                                className="btn btn-secondary"
                                                title="Ver despachos y abonos"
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
                                <td style={{ padding: '0.5rem', fontSize: '0.8rem', textAlign: 'center' }}>
                                    {summary.total_pending_docs}
                                </td>
                                <td style={{ padding: '0.5rem', fontSize: '0.8rem', textAlign: 'center' }}>—</td>
                                <td style={{ padding: '0.5rem', fontSize: '0.8rem', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                                    {formatCurrency(summary.bucket_0_30)}
                                </td>
                                <td style={{ padding: '0.5rem', fontSize: '0.8rem', textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: '#f59e0b' }}>
                                    {formatCurrency(summary.bucket_31_60)}
                                </td>
                                <td style={{ padding: '0.5rem', fontSize: '0.8rem', textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: '#f97316' }}>
                                    {formatCurrency(summary.bucket_61_90)}
                                </td>
                                <td style={{ padding: '0.5rem', fontSize: '0.8rem', textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: '#ef4444' }}>
                                    {formatCurrency(summary.bucket_over_90)}
                                </td>
                                <td style={{ padding: '0.5rem', fontSize: '0.82rem', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                                    {formatCurrency(summary.total_balance)}
                                </td>
                                <td style={{ padding: '0.5rem' }} />
                            </tr>
                        </tfoot>
                    </table>
                )}
            </div>

            {/* Customer Movements Modal (Despachos y Abonos) */}
            <Modal
                open={modalOpen}
                onClose={closeCustomerModal}
                title={selectedCustomer ? `Movimientos CXC — ${selectedCustomer.customer_name}` : 'Movimientos CXC'}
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
                        <span><strong>Días Crédito:</strong> {movementsData?.customer?.dias_credito ?? selectedCustomer?.credit_days ?? 0}</span>
                        <span><strong>Sucursal:</strong> {movementsData?.branch?.nombre || 'Todas las sucursales'}</span>
                    </div>

                    {/* Modal KPI Summary */}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
                        <div className="card glass" style={{ flex: '1 1 170px', padding: '0.65rem 0.9rem' }}>
                            <div style={{ fontSize: '0.72rem', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: 700 }}>
                                Total Despachos (+)
                            </div>
                            <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#ef4444' }}>
                                {formatCurrency(movementsData?.summary?.total_charges || 0)}
                            </div>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                                {movementsData?.summary?.dispatches_count || 0} despachos
                            </div>
                        </div>

                        <div className="card glass" style={{ flex: '1 1 170px', padding: '0.65rem 0.9rem' }}>
                            <div style={{ fontSize: '0.72rem', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: 700 }}>
                                Total Abonos (-)
                            </div>
                            <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#10b981' }}>
                                {formatCurrency(movementsData?.summary?.total_payments || 0)}
                            </div>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                                {movementsData?.summary?.payments_count || 0} recibos de abono
                            </div>
                        </div>

                        <div className="card glass" style={{ flex: '1 1 170px', padding: '0.65rem 0.9rem' }}>
                            <div style={{ fontSize: '0.72rem', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: 700 }}>
                                Saldo Actual del Período
                            </div>
                            <div style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--primary)' }}>
                                {formatCurrency(movementsData?.summary?.closing_balance ?? selectedCustomer?.total_balance ?? 0)}
                            </div>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                                Saldo corte general: {formatCurrency(selectedCustomer?.total_balance || 0)}
                            </div>
                        </div>
                    </div>

                    {/* Modal Filters & Export Toolbar */}
                    <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: '0.6rem', flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'flex-end', gap: '0.5rem', flexWrap: 'wrap' }}>
                            <div style={{ display: 'inline-flex', gap: '0.25rem' }}>
                                {[
                                    { id: 'ALL', label: 'Todos' },
                                    { id: 'DESPACHO', label: 'Despachos' },
                                    { id: 'ABONO', label: 'Abonos' }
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
                                <span>Cargando historial de despachos y abonos...</span>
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
                                        <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'center', width: '98px' }}>
                                            Tipo
                                        </th>
                                        <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'left', width: '190px' }}>
                                            Documento / Recibo
                                        </th>
                                        <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'left' }}>
                                            Detalle (Producto, Placa, Método)
                                        </th>
                                        <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'right', width: '105px' }}>
                                            Despacho (+)
                                        </th>
                                        <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'right', width: '105px' }}>
                                            Abono (-)
                                        </th>
                                        <th style={{ padding: '0.45rem 0.5rem', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: 'right', width: '110px' }}>
                                            Saldo
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredMovements.map((m) => {
                                        const isDispatch = m.movement_type === 'DESPACHO';
                                        const isPayment = m.movement_type === 'ABONO';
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
                                                            backgroundColor: isDispatch
                                                                ? 'rgba(239, 68, 68, 0.12)'
                                                                : isPayment
                                                                  ? 'rgba(16, 185, 129, 0.14)'
                                                                  : 'rgba(148, 163, 184, 0.18)',
                                                            color: isDispatch ? '#ef4444' : isPayment ? '#10b981' : 'var(--text)'
                                                        }}
                                                    >
                                                        {isDispatch && <ArrowUpCircle size={12} />}
                                                        {isPayment && <ArrowDownCircle size={12} />}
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
                                                    <div>{m.product_description}</div>
                                                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                                                        {m.quantity !== null && m.quantity !== undefined && (
                                                            <span>Cant: {Number(m.quantity).toFixed(2)}</span>
                                                        )}
                                                        {m.vehicle_plate && <span>Placa: {m.vehicle_plate}</span>}
                                                        {m.mileage && <span>Km: {m.mileage}</span>}
                                                        {m.payment_method && <span>Método: {m.payment_method}</span>}
                                                        {m.reference && <span>Ref: {m.reference}</span>}
                                                        {m.applied_docs_count > 1 && <span>({m.applied_docs_count} docs aplicados)</span>}
                                                        {isDispatch && m.pending_amount > 0.001 && (
                                                            <span style={{ color: '#f59e0b', fontWeight: 600 }}>
                                                                Pendiente: {formatCurrency(m.pending_amount)}
                                                            </span>
                                                        )}
                                                    </div>
                                                </td>
                                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: m.charge > 0 ? '#ef4444' : 'var(--text-muted)' }}>
                                                    {m.charge > 0 ? formatCurrency(m.charge) : '—'}
                                                </td>
                                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: m.payment > 0 ? '#10b981' : 'var(--text-muted)' }}>
                                                    {m.payment > 0 ? formatCurrency(m.payment) : '—'}
                                                </td>
                                                <td style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: 700 }}>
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

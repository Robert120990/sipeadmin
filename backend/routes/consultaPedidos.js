const express = require('express');
const router = express.Router();
const { getDb, getExternalDb } = require('../db');
const { authenticateToken, requirePermission, isAdminUser } = require('../middleware/auth');
const { logAction } = require('../middleware/bitacora');
const { sendSafeError } = require('../utils/errorHandler');
const {
    validateVoucherInSipeAdmin,
    validateReceiveBankPreconditions,
    syncOrderTransferToSipeAdmin,
    syncOrderChequesToSipeAdmin,
    emitConsultaPedidosBankUpdates,
    getOrderVouchersFromSipeAdmin,
    getOrderTransferFromSipeAdmin
} = require('../services/consultaPedidosBankSyncService');

const consultaPedidosPerms = [
    '/dashboard/operaciones/consulta-pedidos',
    '/dashboard/operaciones/pedidos',
    'manage_pedidos'
];

const editConsultaPedidosPerms = [
    'edit_consulta_pedidos',
    'manage_pedidos'
];

function hasConsultaPedidosEditPermission(user) {
    if (!user) return false;
    if (isAdminUser(user)) return true;
    const perms = Array.isArray(user.permissions) ? user.permissions : [];
    return editConsultaPedidosPerms.some((p) => perms.includes(p));
}

const OFFICIAL_STATIONS = [
    { id_empresa: '002', titulo: 'Puma Miraflores' },
    { id_empresa: '006', titulo: 'Shell Chalchuapa' },
    { id_empresa: '008', titulo: 'Puma Costa del Sol' },
    { id_empresa: '014', titulo: 'Puma La Loma (San Martín)' },
    { id_empresa: '015', titulo: 'Shell 14 Avenida' },
    { id_empresa: '016', titulo: 'Shell Poliedro' }
];

/**
 * Resolves a clean station display name from an external RRS station code or title.
 * @param {string|number} id
 * @param {string} fallbackTitle
 * @returns {string}
 */
function resolveStationName(id, fallbackTitle = '') {
    const strId = String(id || '').trim();
    const matched = OFFICIAL_STATIONS.find((s) => s.id_empresa === strId);
    if (matched) return matched.titulo;

    const upper = String(fallbackTitle || '').toUpperCase();
    if (upper.includes('POLIEDRO')) return 'Shell Poliedro';
    if (upper.includes('14 AVENIDA') || upper.includes('ZURITA')) return 'Shell 14 Avenida';
    if (upper.includes('SAN MARTIN') || upper.includes('SAN MARTÍN') || upper.includes('LA LOMA')) {
        return 'Puma La Loma (San Martín)';
    }
    if (upper.includes('COSTA')) return 'Puma Costa del Sol';
    if (upper.includes('CHALCHUAPA')) return 'Shell Chalchuapa';
    if (upper.includes('MIRAFLORES')) return 'Puma Miraflores';

    return String(fallbackTitle || '').trim() || (strId ? `Estación ${strId}` : 'Estación');
}

/**
 * Converts YYYY-MM-DD to DD/MM/YYYY for legacy RRS voucher/transfer/discharge fields.
 * @param {string} rawDate
 * @returns {string}
 */
function formatDateToDDMMYYYY(rawDate) {
    const trimmed = String(rawDate || '').trim();
    if (!trimmed) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
        const [y, m, d] = trimmed.split('-');
        return `${d}/${m}/${y}`;
    }
    return trimmed;
}

/**
 * Extracts YYYY-MM-DD safely from string or Date for combustibles_costos.
 * @param {string|Date} rawDate
 * @returns {string}
 */
function formatOrderDateYMD(rawDate) {
    if (!rawDate) return new Date().toISOString().slice(0, 10);
    if (rawDate instanceof Date && !isNaN(rawDate.getTime())) {
        return rawDate.toISOString().slice(0, 10);
    }
    const str = String(rawDate).trim();
    const ymdMatch = str.match(/^(\d{4}-\d{2}-\d{2})/);
    if (ymdMatch) return ymdMatch[1];
    const dmyMatch = str.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (dmyMatch) return `${dmyMatch[3]}-${dmyMatch[2]}-${dmyMatch[1]}`;
    try {
        const parsed = new Date(str);
        if (!isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
    } catch (_) {
        /* fallback below */
    }
    return new Date().toISOString().slice(0, 10);
}

/**
 * Maps rows adding total_galones and computes KPI totals across fuels.
 * @param {Array<Object>} rows
 * @returns {{ formattedRows: Array<Object>, summary: Object }}
 */
function buildOrdersSummary(rows = []) {
    let totalDiesel = 0;
    let totalRegular = 0;
    let totalSuper = 0;
    let totalIon = 0;

    const formattedRows = (rows || []).map((r) => {
        const pDiesel = parseFloat(r.p_diesel) || 0;
        const pRegular = parseFloat(r.p_regular) || 0;
        const pSuper = parseFloat(r.p_super) || 0;
        const pIon = parseFloat(r.p_ion) || 0;
        const totalGln = pDiesel + pRegular + pSuper + pIon;

        totalDiesel += pDiesel;
        totalRegular += pRegular;
        totalSuper += pSuper;
        totalIon += pIon;

        return {
            ...r,
            total_galones: totalGln
        };
    });

    const totalGallons = totalDiesel + totalRegular + totalSuper + totalIon;

    return {
        formattedRows,
        summary: {
            totalOrders: formattedRows.length,
            totalDiesel,
            totalRegular,
            totalSuper,
            totalIon,
            totalGallons
        }
    };
}

/**
 * Validates and normalizes the payload required to receive an order in RRS web_pedidos.
 * @param {Object} body
 * @param {Object} order
 * @returns {{ valid: boolean, error?: string, parsed?: Object }}
 */
function validateReceivePayload(body = {}, order = {}) {
    const metodoPago = String(body.metodo_pago || 'CHEQUE').trim().toUpperCase();
    const doc = String(body.documento || '').trim();
    const fechaDescargaRaw = String(body.fecha_descarga || '').trim();

    if (!doc) {
        return { valid: false, error: 'El número de documento es obligatorio.' };
    }
    if (!fechaDescargaRaw) {
        return { valid: false, error: 'La fecha de descarga es obligatoria.' };
    }
    if (String(order.estado || '').trim().toUpperCase() !== 'VISTO') {
        return {
            valid: false,
            error: 'Solo se puede recibir el pedido si su estado es VISTO. Debe marcarlo como visto antes de recibirlo.'
        };
    }

    const rDiesel = body.r_diesel !== undefined && body.r_diesel !== '' ? (parseFloat(body.r_diesel) || 0) : (parseFloat(order.p_diesel) || 0);
    const rRegular = body.r_regular !== undefined && body.r_regular !== '' ? (parseFloat(body.r_regular) || 0) : (parseFloat(order.p_regular) || 0);
    const rSuper = body.r_super !== undefined && body.r_super !== '' ? (parseFloat(body.r_super) || 0) : (parseFloat(order.p_super) || 0);
    const rIon = body.r_ion !== undefined && body.r_ion !== '' ? (parseFloat(body.r_ion) || 0) : (parseFloat(order.p_ion) || 0);

    const costoD = body.costo_d !== undefined && body.costo_d !== '' ? (parseFloat(body.costo_d) || 0) : (parseFloat(order.costo_d) || 0);
    const costoR = body.costo_r !== undefined && body.costo_r !== '' ? (parseFloat(body.costo_r) || 0) : (parseFloat(order.costo_r) || 0);
    const costoS = body.costo_s !== undefined && body.costo_s !== '' ? (parseFloat(body.costo_s) || 0) : (parseFloat(order.costo_s) || 0);
    const costoI = body.costo_i !== undefined && body.costo_i !== '' ? (parseFloat(body.costo_i) || 0) : (parseFloat(order.costo_i) || 0);
    const flete = body.flete !== undefined && body.flete !== '' ? (parseFloat(body.flete) || 0) : (parseFloat(order.flete) || 0);

    if (rDiesel <= 0 && rRegular <= 0 && rSuper <= 0 && rIon <= 0) {
        return { valid: false, error: 'Debe registrar la descarga de galones de al menos un producto.' };
    }
    if (rDiesel > 0 && costoD <= 0) {
        return { valid: false, error: 'Debe ingresar el costo por galón para Diésel.' };
    }
    if (rRegular > 0 && costoR <= 0) {
        return { valid: false, error: 'Debe ingresar el costo por galón para Regular.' };
    }
    if (rSuper > 0 && costoS <= 0) {
        return { valid: false, error: 'Debe ingresar el costo por galón para Súper.' };
    }
    if (rIon > 0 && costoI <= 0) {
        return { valid: false, error: 'Debe ingresar el costo por galón para Ion Diésel.' };
    }

    const numeroCuenta = String(body.numero_cuenta || '').trim();
    const referencia = String(body.referencia || '').trim().slice(0, 10);
    const montoTransfer = parseFloat(body.monto) || 0;

    if (metodoPago === 'TRANSFERENCIA') {
        if (!numeroCuenta) {
            return { valid: false, error: 'Falta Cuenta Bancaria.' };
        }
        if (!referencia) {
            return { valid: false, error: 'Falta Num. Referencia de la transferencia.' };
        }
        if (montoTransfer <= 0) {
            return { valid: false, error: 'Monto Incorrecto.' };
        }
    }

    return {
        valid: true,
        parsed: {
            metodoPago,
            doc,
            formattedFechaDescarga: formatDateToDDMMYYYY(fechaDescargaRaw),
            formattedFechaPago: formatDateToDDMMYYYY(body.fecha_pago || fechaDescargaRaw),
            observacion: String(body.observacion || '').trim(),
            ncrNumero: String(body.ncr_numero || '').trim(),
            ncrMonto: parseFloat(body.ncr_monto) || 0,
            cuponesMonto: parseFloat(body.cupones) || 0,
            rDiesel,
            rRegular,
            rSuper,
            rIon,
            costoD,
            costoR,
            costoS,
            costoI,
            flete,
            cheques: Array.isArray(body.cheques) ? body.cheques : [],
            numeroCuenta,
            referencia,
            montoTransfer,
            concepto: String(body.concepto || '').trim()
        }
    };
}

/**
 * Parses a numeric field safely for order editing.
 */
function parseOrderFloat(raw, fallback = 0) {
    if (raw === undefined || raw === null || raw === '') return fallback;
    const num = Number(raw);
    return Number.isFinite(num) ? num : NaN;
}

const MAX_ORDER_GALLONS = 25000;
const MAX_UNIT_COST = 25;
const MAX_FREIGHT_RATE = 5;

/**
 * Extracts RRS system-generated cheque/transfer tokens inside forma_pago so edits on
 * RECIBIDO/linked orders cannot accidentally delete financial payment references.
 */
function extractProtectedPaymentTokens(formaPago = '') {
    const text = String(formaPago || '');
    const tokens = [];
    const chequeMatches = text.match(/#\d{3,6}CH#\d+(?:\([^)]*\))?/gi) || [];
    const transferMatches = text.match(/\*\*TRANSF\.[^*]+\*\*/gi) || [];
    chequeMatches.forEach((m) => tokens.push(m));
    transferMatches.forEach((m) => tokens.push(m));
    return tokens;
}

/**
 * Evaluates the exact editing policy (what can be modified and when) for a web_pedidos row.
 * Mitigates inventory, accounting cost, cheque/bank-transfer, and shared-trip corruption risks.
 * @param {Object} order
 * @param {{ isAdmin?: boolean, links?: { vouchers?: number, movimientos?: number, costos?: number } }} options
 */
function evaluateOrderEditPolicy(order = {}, options = {}) {
    const isAdmin = Boolean(options.isAdmin);
    const links = {
        vouchers: Number(options.links?.vouchers || 0),
        movimientos: Number(options.links?.movimientos || 0),
        costos: Number(options.links?.costos || 0)
    };
    const hasFinancialLinks = links.vouchers > 0 || links.movimientos > 0 || links.costos > 0;
    const estado = String(order.estado || 'PENDIENTE').trim().toUpperCase();
    const isShared = (parseFloat(order.compartido) || 0) > 0;
    const warnings = [];

    if (estado === 'RECIBIDO') {
        warnings.push('Pedido ya descargado y contabilizado: galones, costos, estación, fecha y pagos bancarios están bloqueados.');
        return {
            tier: 'RECEIVED_META_ONLY',
            estado,
            isShared,
            hasFinancialLinks: true,
            links,
            restrictedToPaymentMeta: true,
            requiresReason: true,
            editableFields: {
                fecha: false,
                numero: false,
                id_estacion: false,
                id_carrier_local: false,
                pipa: false,
                flete: false,
                gallons: false,
                costs: false,
                forma_pago: true,
                observacion: true
            },
            warnings,
            summary: 'Pedido RECIBIDO: solo se permite complementar Forma de Pago (sin borrar referencias de cheques/transferencias) y Observación.'
        };
    }

    if (hasFinancialLinks) {
        const parts = [];
        if (links.vouchers > 0) parts.push(`${links.vouchers} voucher(s)/cheque(s)`);
        if (links.movimientos > 0) parts.push(`${links.movimientos} movimiento(s) bancario(s)`);
        if (links.costos > 0) parts.push(`${links.costos} registro(s) en combustibles_costos`);
        warnings.push(`Vínculos financieros detectados en RRS (${parts.join(', ')}): galones, costos, estación y fecha bloqueados automáticamente.`);
        return {
            tier: 'LINKED_META_ONLY',
            estado,
            isShared,
            hasFinancialLinks: true,
            links,
            restrictedToPaymentMeta: true,
            requiresReason: true,
            editableFields: {
                fecha: false,
                numero: false,
                id_estacion: false,
                id_carrier_local: false,
                pipa: false,
                flete: false,
                gallons: false,
                costs: false,
                forma_pago: true,
                observacion: true
            },
            warnings,
            summary: 'Pedido con vínculos financieros/costos en RRS: solo se permite editar Forma de Pago y Observación.'
        };
    }

    if (isShared) {
        warnings.push('Viaje compartido (compartido > 0): N° de orden y estación permanecen bloqueados para proteger la entrega vinculada.');
    }

    if (estado === 'VISTO') {
        warnings.push('Pedido en estado VISTO (sin descarga ni vínculos financieros). Puedes ajustar fecha, N° de orden (salvo viaje compartido), galones, costos/flete y forma de pago con motivo obligatorio; la estación queda protegida.');
        return {
            tier: 'VISTO_CONTROLLED',
            estado,
            isShared,
            hasFinancialLinks: false,
            links,
            restrictedToPaymentMeta: false,
            requiresReason: true,
            editableFields: {
                fecha: true,
                numero: !isShared,
                id_estacion: isAdmin && !isShared,
                id_carrier_local: true,
                pipa: true,
                flete: true,
                gallons: true,
                costs: true,
                forma_pago: true,
                observacion: true
            },
            warnings,
            summary: isAdmin
                ? 'Pedido VISTO (Admin): edición operativa habilitada con motivo obligatorio y registro en bitácora.'
                : 'Pedido VISTO: permite editar fecha, N° de orden, galones, costos, transporte/flete y forma de pago (requiere motivo del cambio).'
        };
    }

    return {
        tier: 'FULL',
        estado,
        isShared,
        hasFinancialLinks: false,
        links,
        restrictedToPaymentMeta: false,
        requiresReason: false,
        editableFields: {
            fecha: true,
            numero: !isShared,
            id_estacion: !isShared,
            id_carrier_local: true,
            pipa: true,
            flete: true,
            gallons: true,
            costs: true,
            forma_pago: true,
            observacion: true
        },
        warnings,
        summary: 'Pedido PENDIENTE: edición operativa completa habilitada antes de la confirmación de pista.'
    };
}

/**
 * Fetches financial/cost links for one or more order IDs in RRS safely.
 */
async function loadOrderFinancialLinks(queryRunner, orderIds = []) {
    const cleanIds = [...new Set((orderIds || []).map((id) => parseInt(id, 10)).filter((id) => Number.isFinite(id) && id > 0))];
    const map = new Map();
    cleanIds.forEach((id) => map.set(id, { vouchers: 0, movimientos: 0, costos: 0 }));
    if (!cleanIds.length || !queryRunner) return map;

    const placeholders = cleanIds.map(() => '?').join(',');
    const [voucherRows, movRows, costRows] = await Promise.all([
        queryRunner.query(
            `SELECT id_origen AS order_id, COUNT(*) AS cnt
             FROM vouchers
             WHERE id_origen IN (${placeholders}) AND es_reservado = 0 AND valor > 0
             GROUP BY id_origen`,
            cleanIds
        ).catch(() => [[]]),
        queryRunner.query(
            `SELECT centro_costo AS order_id, COUNT(*) AS cnt
             FROM movimientos_bancarios
             WHERE centro_costo IN (${placeholders})
             GROUP BY centro_costo`,
            cleanIds
        ).catch(() => [[]]),
        queryRunner.query(
            `SELECT id_origen AS order_id, COUNT(*) AS cnt
             FROM combustibles_costos
             WHERE id_origen IN (${placeholders})
             GROUP BY id_origen`,
            cleanIds
        ).catch(() => [[]])
    ]);

    (voucherRows[0] || []).forEach((r) => {
        const entry = map.get(Number(r.order_id));
        if (entry) entry.vouchers = Number(r.cnt || 0);
    });
    (movRows[0] || []).forEach((r) => {
        const entry = map.get(Number(r.order_id));
        if (entry) entry.movimientos = Number(r.cnt || 0);
    });
    (costRows[0] || []).forEach((r) => {
        const entry = map.get(Number(r.order_id));
        if (entry) entry.costos = Number(r.cnt || 0);
    });

    return map;
}

/**
 * Computes field-level before/after diff for audit logging and no-op detection.
 */
function computeOrderChanges(existingOrder = {}, parsed = {}, restrictedToPaymentMeta = false) {
    const changes = {};
    const recordIfChanged = (key, before, after, numeric = false) => {
        if (numeric) {
            const b = Number(before || 0);
            const a = Number(after || 0);
            if (Math.abs(a - b) > 0.00001) {
                changes[key] = { before: b, after: a };
            }
        } else {
            const b = String(before ?? '').trim();
            const a = String(after ?? '').trim();
            if (b !== a) {
                changes[key] = { before: b, after: a };
            }
        }
    };

    recordIfChanged('forma_pago', existingOrder.forma_pago, parsed.forma_pago, false);
    recordIfChanged('observacion', existingOrder.observacion, parsed.observacion, false);

    if (!restrictedToPaymentMeta) {
        recordIfChanged('fecha', formatOrderDateYMD(existingOrder.fecha), parsed.fecha, false);
        recordIfChanged('numero', existingOrder.numero, parsed.numero, false);
        recordIfChanged('id_estacion', existingOrder.id_estacion, parsed.id_estacion, false);
        recordIfChanged('p_diesel', existingOrder.p_diesel, parsed.p_diesel, true);
        recordIfChanged('p_regular', existingOrder.p_regular, parsed.p_regular, true);
        recordIfChanged('p_super', existingOrder.p_super, parsed.p_super, true);
        recordIfChanged('p_ion', existingOrder.p_ion, parsed.p_ion, true);
        recordIfChanged('costo_d', existingOrder.costo_d, parsed.costo_d, true);
        recordIfChanged('costo_r', existingOrder.costo_r, parsed.costo_r, true);
        recordIfChanged('costo_s', existingOrder.costo_s, parsed.costo_s, true);
        recordIfChanged('costo_i', existingOrder.costo_i, parsed.costo_i, true);
        recordIfChanged('flete', existingOrder.flete, parsed.flete, true);
        recordIfChanged('pipa', existingOrder.pipa, parsed.pipa, true);
        const prevCarrier = existingOrder.id_carrier_local !== undefined && existingOrder.id_carrier_local !== null
            ? Number(existingOrder.id_carrier_local)
            : 0;
        const nextCarrier = parsed.id_carrier_local !== undefined && parsed.id_carrier_local !== null
            ? Number(parsed.id_carrier_local)
            : 0;
        if (prevCarrier !== nextCarrier) {
            changes.id_carrier_local = { before: prevCarrier || null, after: nextCarrier || null };
        }
    }

    return changes;
}

/**
 * Validates and normalizes the payload for editing an entered fuel order in web_pedidos (ADM-0034).
 * Applies full state, financial-link, shared-trip, optimistic-lock, sanity-bound, and audit-reason mitigations.
 * @param {Object} body
 * @param {Object} existingOrder
 * @param {{ isAdmin?: boolean, links?: { vouchers?: number, movimientos?: number, costos?: number } }} options
 * @returns {{ valid: boolean, statusCode?: number, error?: string, restrictedToPaymentMeta?: boolean, policy?: Object, changes?: Object, reason?: string, parsed?: Object }}
 */
function validateEditOrderPayload(body = {}, existingOrder = {}, options = {}) {
    const estadoActual = String(existingOrder.estado || 'PENDIENTE').trim().toUpperCase();
    const expectedEstado = body.expected_estado !== undefined && body.expected_estado !== null && String(body.expected_estado).trim() !== ''
        ? String(body.expected_estado).trim().toUpperCase()
        : null;

    if (expectedEstado && expectedEstado !== estadoActual) {
        return {
            valid: false,
            statusCode: 409,
            error: `El estado del pedido cambió de ${expectedEstado} a ${estadoActual} mientras lo editabas. Recarga la lista para aplicar las reglas del estado actual.`
        };
    }

    const policy = evaluateOrderEditPolicy(existingOrder, options);
    const { editableFields, restrictedToPaymentMeta } = policy;

    const existingFormaPago = String(existingOrder.forma_pago || '').trim();
    const existingObs = String(existingOrder.observacion || '').trim();
    const formaPagoRaw = body.forma_pago !== undefined ? body.forma_pago : existingOrder.forma_pago;
    const observacionRaw = body.observacion !== undefined ? body.observacion : existingOrder.observacion;
    const formaPago = String(formaPagoRaw || '').trim();
    const observacion = String(observacionRaw || '').trim();
    const motivoRaw = String(body.motivo_cambio || '').trim();
    const effectiveReason = motivoRaw || (observacion && observacion !== existingObs ? observacion : '');

    if (formaPago.length > 200) {
        return { valid: false, statusCode: 400, error: 'La forma de pago no puede superar los 200 caracteres.' };
    }
    if (observacion.length > 200) {
        return { valid: false, statusCode: 400, error: 'La observación no puede superar los 200 caracteres.' };
    }
    if (motivoRaw.length > 250) {
        return { valid: false, statusCode: 400, error: 'El motivo del cambio no puede superar los 250 caracteres.' };
    }

    // Helper: detect forbidden attempts against locked fields in current tier
    const existingFecha = formatOrderDateYMD(existingOrder.fecha);
    const attemptedLocked = [];
    if (!editableFields.fecha && body.fecha !== undefined && String(body.fecha).trim() !== '' && formatOrderDateYMD(body.fecha) !== existingFecha) {
        attemptedLocked.push('fecha');
    }
    if (!editableFields.numero && body.numero !== undefined && String(body.numero).trim() !== String(existingOrder.numero || '').trim()) {
        attemptedLocked.push('número de orden');
    }
    if (!editableFields.id_estacion && body.id_estacion !== undefined && String(body.id_estacion).trim() !== String(existingOrder.id_estacion || '').trim()) {
        attemptedLocked.push('estación');
    }

    const lockedNumericMap = [
        ['p_diesel', 'Diésel', editableFields.gallons],
        ['p_regular', 'Regular', editableFields.gallons],
        ['p_super', 'Súper', editableFields.gallons],
        ['p_ion', 'Ion Diésel', editableFields.gallons],
        ['costo_d', 'costo Diésel', editableFields.costs],
        ['costo_r', 'costo Regular', editableFields.costs],
        ['costo_s', 'costo Súper', editableFields.costs],
        ['costo_i', 'costo Ion', editableFields.costs],
        ['flete', 'flete', editableFields.flete],
        ['pipa', 'pipa', editableFields.pipa]
    ];
    for (const [field, label, allowed] of lockedNumericMap) {
        if (!allowed && body[field] !== undefined && body[field] !== '') {
            const nextVal = Number(body[field]);
            const prevVal = Number(existingOrder[field] || 0);
            if (!Number.isFinite(nextVal) || Math.abs(nextVal - prevVal) > 0.00001) {
                attemptedLocked.push(label);
            }
        }
    }

    if (attemptedLocked.length > 0) {
        let contextMsg = `Este pedido (${estadoActual}) no permite modificar: ${attemptedLocked.join(', ')}.`;
        if (policy.tier === 'RECEIVED_META_ONLY') {
            contextMsg = `Este pedido ya está RECIBIDO; solo se permite actualizar Forma de Pago y Observación (bloqueado: ${attemptedLocked.join(', ')}).`;
        } else if (policy.tier === 'LINKED_META_ONLY') {
            contextMsg = `Este pedido ya tiene vínculos financieros/costos en RRS; solo se permite actualizar Forma de Pago y Observación (bloqueado: ${attemptedLocked.join(', ')}).`;
        } else if (policy.tier === 'VISTO_CONTROLLED') {
            contextMsg = `El pedido ya está en estado VISTO; no se puede cambiar ${attemptedLocked.join(', ')} (solo Admin puede reasignar estación y en viajes compartidos el N° de orden queda protegido).`;
        } else if (policy.isShared) {
            contextMsg = `Este pedido pertenece a un viaje compartido; no se puede cambiar ${attemptedLocked.join(', ')}.`;
        }
        return {
            valid: false,
            statusCode: 400,
            restrictedToPaymentMeta,
            policy,
            error: contextMsg
        };
    }

    if (restrictedToPaymentMeta) {
        // Anti-wipe guard on RECIBIDO / linked orders
        if (existingFormaPago && !formaPago) {
            return {
                valid: false,
                statusCode: 400,
                restrictedToPaymentMeta: true,
                policy,
                error: 'No puedes dejar vacía la Forma de Pago en un pedido RECIBIDO o con vínculos financieros; únicamente puedes complementarla.'
            };
        }
        if (!options.isAdmin) {
            const protectedTokens = extractProtectedPaymentTokens(existingFormaPago);
            const missingTokens = protectedTokens.filter((tok) => !formaPago.includes(tok));
            if (missingTokens.length > 0) {
                return {
                    valid: false,
                    statusCode: 400,
                    restrictedToPaymentMeta: true,
                    policy,
                    error: `No puedes eliminar las referencias bancarias/cheques ya registrados (${missingTokens.join(', ')}). Agrega el nuevo detalle sin borrar las referencias existentes.`
                };
            }
        }

        const parsed = { forma_pago: formaPago, observacion };
        const changes = computeOrderChanges(existingOrder, parsed, true);
        if (Object.keys(changes).length === 0) {
            return {
                valid: false,
                statusCode: 400,
                restrictedToPaymentMeta: true,
                policy,
                error: 'No se detectaron cambios en Forma de Pago ni en Observación.'
            };
        }
        if (policy.requiresReason && effectiveReason.length < 5) {
            return {
                valid: false,
                statusCode: 400,
                restrictedToPaymentMeta: true,
                policy,
                error: 'Debes indicar un motivo de modificación (mínimo 5 caracteres) para editar un pedido RECIBIDO o con vínculos financieros.'
            };
        }

        return {
            valid: true,
            restrictedToPaymentMeta: true,
            policy,
            changes,
            reason: effectiveReason,
            parsed
        };
    }

    const fechaRaw = editableFields.fecha && body.fecha !== undefined && String(body.fecha).trim() !== ''
        ? String(body.fecha).trim()
        : existingFecha;
    const fecha = /^\d{4}-\d{2}-\d{2}$/.test(fechaRaw)
        ? fechaRaw
        : (/^\d{2}\/\d{2}\/\d{4}$/.test(fechaRaw) ? formatOrderDateYMD(fechaRaw) : '');
    if (!fecha || isNaN(Date.parse(`${fecha}T00:00:00Z`))) {
        return { valid: false, statusCode: 400, error: 'La fecha del pedido es inválida (use formato YYYY-MM-DD).' };
    }

    const numero = editableFields.numero && body.numero !== undefined
        ? String(body.numero).trim()
        : String(existingOrder.numero || '').trim();
    if (!numero) {
        return { valid: false, statusCode: 400, error: 'El número de orden del pedido es obligatorio.' };
    }
    if (numero.length > 15) {
        return { valid: false, statusCode: 400, error: 'El número de orden no puede superar los 15 caracteres.' };
    }

    const idEstacion = editableFields.id_estacion && body.id_estacion !== undefined
        ? String(body.id_estacion).trim()
        : String(existingOrder.id_estacion || '').trim();
    if (!idEstacion) {
        return { valid: false, statusCode: 400, error: 'Debe seleccionar una estación válida.' };
    }
    if (idEstacion.length > 3) {
        return { valid: false, statusCode: 400, error: 'El código de estación es inválido.' };
    }

    const pDiesel = parseOrderFloat(body.p_diesel, parseFloat(existingOrder.p_diesel) || 0);
    const pRegular = parseOrderFloat(body.p_regular, parseFloat(existingOrder.p_regular) || 0);
    const pSuper = parseOrderFloat(body.p_super, parseFloat(existingOrder.p_super) || 0);
    const pIon = parseOrderFloat(body.p_ion, parseFloat(existingOrder.p_ion) || 0);

    if ([pDiesel, pRegular, pSuper, pIon].some((v) => Number.isNaN(v) || v < 0)) {
        return { valid: false, statusCode: 400, error: 'Las cantidades de combustible deben ser números mayores o iguales a 0.' };
    }

    const totalGalones = pDiesel + pRegular + pSuper + pIon;
    if (totalGalones <= 0) {
        return { valid: false, statusCode: 400, error: 'El pedido debe incluir al menos un combustible con galones mayores a 0.' };
    }
    if (totalGalones > MAX_ORDER_GALLONS) {
        return { valid: false, statusCode: 400, error: `El total de galones (${totalGalones.toLocaleString('en-US')}) excede el límite seguro de ${MAX_ORDER_GALLONS.toLocaleString('en-US')} gln por pedido.` };
    }

    const costoD = parseOrderFloat(body.costo_d, parseFloat(existingOrder.costo_d) || 0);
    const costoR = parseOrderFloat(body.costo_r, parseFloat(existingOrder.costo_r) || 0);
    const costoS = parseOrderFloat(body.costo_s, parseFloat(existingOrder.costo_s) || 0);
    const costoI = parseOrderFloat(body.costo_i, parseFloat(existingOrder.costo_i) || 0);
    const flete = parseOrderFloat(body.flete, parseFloat(existingOrder.flete) || 0);
    const compartido = parseOrderFloat(body.compartido, parseFloat(existingOrder.compartido) || 0);

    if ([costoD, costoR, costoS, costoI, flete, compartido].some((v) => Number.isNaN(v) || v < 0)) {
        return { valid: false, statusCode: 400, error: 'Los costos, flete y compartido deben ser valores numéricos mayores o iguales a 0.' };
    }
    if ([costoD, costoR, costoS, costoI].some((v) => v > MAX_UNIT_COST)) {
        return { valid: false, statusCode: 400, error: `El costo unitario por galón no puede superar $${MAX_UNIT_COST.toFixed(2)}.` };
    }
    if (flete > MAX_FREIGHT_RATE) {
        return { valid: false, statusCode: 400, error: `El flete por galón no puede superar $${MAX_FREIGHT_RATE.toFixed(2)}.` };
    }

    // Prevent zeroing out an active product's cost accidentally when it previously had a cost
    const costRetentionChecks = [
        ['Diésel', pDiesel, costoD, parseFloat(existingOrder.costo_d) || 0],
        ['Regular', pRegular, costoR, parseFloat(existingOrder.costo_r) || 0],
        ['Súper', pSuper, costoS, parseFloat(existingOrder.costo_s) || 0],
        ['Ion Diésel', pIon, costoI, parseFloat(existingOrder.costo_i) || 0]
    ];
    for (const [label, qty, nextCost, prevCost] of costRetentionChecks) {
        if (qty > 0 && prevCost > 0 && nextCost <= 0) {
            return {
                valid: false,
                statusCode: 400,
                error: `No puedes dejar el costo de ${label} en $0.00 mientras mantenga galones pedidos.`
            };
        }
    }

    const rawPipa = body.pipa !== undefined && body.pipa !== ''
        ? parseInt(body.pipa, 10)
        : (parseInt(existingOrder.pipa, 10) || (totalGalones >= 8000 ? 8000 : 4000));
    if (!Number.isFinite(rawPipa) || rawPipa < 0) {
        return { valid: false, statusCode: 400, error: 'La capacidad de pipa es inválida.' };
    }

    let idCarrierLocal = existingOrder.id_carrier_local !== undefined ? existingOrder.id_carrier_local : null;
    if (body.id_carrier_local !== undefined) {
        if (body.id_carrier_local === null || body.id_carrier_local === '' || Number(body.id_carrier_local) === 0) {
            idCarrierLocal = null;
        } else {
            const parsedCarrier = parseInt(body.id_carrier_local, 10);
            if (!Number.isFinite(parsedCarrier) || parsedCarrier < 0) {
                return { valid: false, statusCode: 400, error: 'El transportista seleccionado es inválido.' };
            }
            idCarrierLocal = parsedCarrier;
        }
    }

    let idTransportista = parseInt(existingOrder.id_transportista, 10) || 0;
    if (body.id_transportista !== undefined && body.id_transportista !== '' && body.id_transportista !== null) {
        const parsedTrans = parseInt(body.id_transportista, 10);
        if (!Number.isFinite(parsedTrans) || parsedTrans < 0) {
            return { valid: false, statusCode: 400, error: 'El identificador de transportista es inválido.' };
        }
        idTransportista = parsedTrans;
    } else if (idCarrierLocal) {
        idTransportista = idCarrierLocal;
    }

    const parsed = {
        fecha,
        numero,
        id_estacion: idEstacion,
        forma_pago: formaPago,
        observacion,
        p_diesel: Math.round(pDiesel * 100) / 100,
        p_regular: Math.round(pRegular * 100) / 100,
        p_super: Math.round(pSuper * 100) / 100,
        p_ion: Math.round(pIon * 100) / 100,
        costo_d: Math.round(costoD * 100000) / 100000,
        costo_r: Math.round(costoR * 100000) / 100000,
        costo_s: Math.round(costoS * 100000) / 100000,
        costo_i: Math.round(costoI * 100000) / 100000,
        flete: Math.round(flete * 100000) / 100000,
        pipa: rawPipa,
        id_carrier_local: idCarrierLocal,
        id_transportista: idTransportista,
        compartido: Math.round(compartido * 100) / 100,
        total_galones: Math.round(totalGalones * 100) / 100
    };

    const changes = computeOrderChanges(existingOrder, parsed, false);
    if (Object.keys(changes).length === 0) {
        return {
            valid: false,
            statusCode: 400,
            restrictedToPaymentMeta: false,
            policy,
            error: 'No se detectaron cambios para guardar.'
        };
    }

    const structuralKeys = ['p_diesel', 'p_regular', 'p_super', 'p_ion', 'costo_d', 'costo_r', 'costo_s', 'costo_i', 'flete', 'id_estacion', 'numero', 'fecha'];
    const touchedStructural = structuralKeys.some((k) => Boolean(changes[k]));
    const mustHaveReason = policy.requiresReason || touchedStructural;
    if (mustHaveReason && effectiveReason.length < 5) {
        return {
            valid: false,
            statusCode: 400,
            restrictedToPaymentMeta: false,
            policy,
            error: 'Debes indicar el motivo de la modificación (mínimo 5 caracteres) al ajustar galones, costos, estación/orden o pedidos en estado VISTO.'
        };
    }

    return {
        valid: true,
        restrictedToPaymentMeta: false,
        policy,
        changes,
        reason: effectiveReason,
        parsed
    };
}

/**
 * Helper to fetch local carriers catalog safely (graceful fallback if unavailable in isolated tests).
 */
async function loadCarriersList() {
    try {
        const db = getDb();
        if (!db) return [];
        const [rows] = await db.query('SELECT id, code, description FROM carriers ORDER BY id ASC');
        return rows || [];
    } catch (_) {
        return [];
    }
}

/**
 * Helper to fetch clean station dictionary from externalDb merged with OFFICIAL_STATIONS.
 */
async function loadStationsList(externalDb) {
    let rows = [];
    try {
        const [dbRows] = await externalDb.query(
            "SELECT id_empresa, titulo FROM web_consolidado WHERE grupo = 'ESTACION' AND id_empresa != '004' ORDER BY orden"
        );
        rows = (dbRows || []).map((r) => ({
            id_empresa: String(r.id_empresa),
            titulo: resolveStationName(r.id_empresa, r.titulo)
        }));
    } catch (_) {
        rows = [];
    }

    const existingIds = new Set(rows.map((r) => r.id_empresa));
    OFFICIAL_STATIONS.forEach((st) => {
        if (!existingIds.has(st.id_empresa)) {
            rows.push({ id_empresa: st.id_empresa, titulo: st.titulo });
            existingIds.add(st.id_empresa);
        }
    });

    return rows;
}

// 1. GET /stations
router.get('/stations', authenticateToken, requirePermission(consultaPedidosPerms), async (req, res) => {
    try {
        const externalDb = await getExternalDb();
        const stations = await loadStationsList(externalDb);
        res.json({ data: stations });
    } catch (error) {
        sendSafeError(res, error, 'Error al consultar estaciones');
    }
});

// 1b. GET /carriers — Catálogo de transportistas locales y tarifas de fletes RRS (ADM-0034)
router.get('/carriers', authenticateToken, requirePermission(consultaPedidosPerms), async (req, res) => {
    try {
        const [carriers, fletes] = await Promise.all([
            loadCarriersList(),
            (async () => {
                try {
                    const externalDb = await getExternalDb();
                    const [rows] = await externalDb.query(
                        'SELECT id_estacion, id_transportista, pipa4000, pipa8000 FROM web_fletes'
                    );
                    return rows || [];
                } catch (_) {
                    return [];
                }
            })()
        ]);
        res.json({ data: carriers, carriers, fletes });
    } catch (error) {
        sendSafeError(res, error, 'Error al consultar transportistas y fletes');
    }
});

// 2. GET /orders
router.get('/orders', authenticateToken, requirePermission(consultaPedidosPerms), async (req, res) => {
    try {
        const externalDb = await getExternalDb();
        const [stations, carriers] = await Promise.all([
            loadStationsList(externalDb),
            loadCarriersList()
        ]);
        const stationNameMap = Object.fromEntries(stations.map((s) => [String(s.id_empresa), s.titulo]));
        const carrierNameMap = Object.fromEntries(carriers.map((c) => [Number(c.id), c.description]));

        const stationId = String(req.query.station_id || '').trim();
        const status = String(req.query.status || 'PENDIENTE').trim().toUpperCase();
        const search = String(req.query.search || '').trim();
        const startDate = String(req.query.start_date || '').trim() || null;
        const endDate = String(req.query.end_date || '').trim() || null;

        let query = `
            SELECT
                id,
                fecha,
                numero,
                id_estacion,
                forma_pago,
                p_diesel,
                p_regular,
                p_super,
                p_ion,
                r_diesel,
                r_regular,
                r_super,
                r_ion,
                documento,
                observacion,
                estado,
                cupones,
                pago,
                fecha_descarga,
                costo_d,
                costo_s,
                costo_r,
                costo_i,
                flete,
                id_transportista,
                id_carrier_local,
                id_tanker_local,
                pipa,
                id_origen,
                compartido,
                ncr_numero,
                ncr_monto
            FROM web_pedidos
            WHERE 1=1
        `;
        const params = [];

        if (stationId && stationId.toUpperCase() !== 'TODAS') {
            query += ' AND id_estacion = ?';
            params.push(stationId);
        } else {
            query += " AND id_estacion != '004'";
        }

        if (status === 'PENDIENTE' || status === 'PENDIENTES') {
            query += " AND estado IN ('PENDIENTE', 'VISTO')";
        } else if (status === 'SOLO_PENDIENTE') {
            query += " AND estado = 'PENDIENTE'";
        } else if (status && status !== 'TODOS') {
            query += ' AND estado = ?';
            params.push(status);
        }

        if (startDate) {
            query += ' AND fecha >= ?';
            params.push(startDate);
        }

        if (endDate) {
            query += ' AND fecha <= ?';
            params.push(endDate);
        }

        if (search) {
            query += ' AND (numero LIKE ? OR forma_pago LIKE ? OR documento LIKE ? OR observacion LIKE ? OR ncr_numero LIKE ?)';
            params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
        }

        query += ' ORDER BY fecha DESC, id DESC';

        if ((status === 'RECIBIDO' || status === 'TODOS') && !startDate && !endDate && !search) {
            query += ' LIMIT 500';
        }

        const [rows] = await externalDb.query(query, params);
        const { formattedRows, summary } = buildOrdersSummary(rows || []);
        const isAdmin = isAdminUser(req.user);
        const canEdit = hasConsultaPedidosEditPermission(req.user);

        // Detectar en bloque si algún pedido PENDIENTE/VISTO ya tiene vínculos financieros/costos en RRS
        const nonReceivedIds = formattedRows
            .filter((r) => String(r.estado || '').trim().toUpperCase() !== 'RECIBIDO')
            .map((r) => r.id)
            .slice(0, 200);
        const linksMap = await loadOrderFinancialLinks(externalDb, nonReceivedIds);

        const enrichedRows = formattedRows.map((r) => {
            const carrierId = Number(r.id_carrier_local || r.id_transportista || 0);
            const links = linksMap.get(Number(r.id)) || { vouchers: 0, movimientos: 0, costos: 0 };
            return {
                ...r,
                estacion_nombre: stationNameMap[String(r.id_estacion)] || resolveStationName(r.id_estacion),
                carrier_nombre: carrierNameMap[carrierId] || null,
                edit_policy: evaluateOrderEditPolicy(r, { isAdmin, links })
            };
        });

        res.json({
            data: enrichedRows,
            total: enrichedRows.length,
            summary,
            capabilities: {
                can_edit: canEdit,
                is_admin: isAdmin
            }
        });
    } catch (error) {
        sendSafeError(res, error, 'Error al consultar pedidos en RRS');
    }
});

// 2b. PUT /orders/:id — Edición controlada y mitigada de pedidos ingresados en web_pedidos (ADM-0034)
router.put('/orders/:id', authenticateToken, requirePermission(editConsultaPedidosPerms), async (req, res) => {
    let conn = null;
    try {
        const orderId = parseInt(req.params.id, 10);
        if (!Number.isFinite(orderId) || orderId <= 0) {
            return res.status(400).json({ error: 'Identificador de pedido inválido.' });
        }

        const externalDb = await getExternalDb();
        conn = await externalDb.getConnection();
        await conn.beginTransaction();

        const [rows] = await conn.query('SELECT * FROM web_pedidos WHERE id = ? FOR UPDATE', [orderId]);
        if (!rows.length) {
            await conn.rollback();
            return res.status(404).json({ error: 'Pedido no encontrado en RRS.' });
        }

        const existingOrder = rows[0];
        const isAdmin = isAdminUser(req.user);
        const linksMap = await loadOrderFinancialLinks(conn, [orderId]);
        const links = linksMap.get(orderId) || { vouchers: 0, movimientos: 0, costos: 0 };

        const validation = validateEditOrderPayload(req.body, existingOrder, { isAdmin, links });
        if (!validation.valid) {
            await conn.rollback();
            return res.status(validation.statusCode || 400).json({ error: validation.error, edit_policy: validation.policy || null });
        }

        const { parsed, restrictedToPaymentMeta, policy, changes, reason } = validation;

        // Prevenir duplicado de N° de orden + estación cuando se modifica numero o id_estacion
        if (!restrictedToPaymentMeta && (changes.numero || changes.id_estacion)) {
            const [dupRows] = await conn.query(
                `SELECT id, estado FROM web_pedidos
                 WHERE numero = ? AND id_estacion = ? AND id != ?
                 LIMIT 1`,
                [parsed.numero, parsed.id_estacion, orderId]
            );
            if (dupRows.length > 0) {
                await conn.rollback();
                return res.status(409).json({
                    error: `Ya existe otro pedido (#${dupRows[0].id}, estado ${dupRows[0].estado}) con el N° de orden ${parsed.numero} para esa estación.`
                });
            }
        }

        if (restrictedToPaymentMeta) {
            await conn.query(
                `UPDATE web_pedidos
                 SET forma_pago = ?, observacion = ?
                 WHERE id = ?`,
                [parsed.forma_pago, parsed.observacion, orderId]
            );
        } else {
            await conn.query(
                `UPDATE web_pedidos
                 SET fecha = ?,
                     numero = ?,
                     id_estacion = ?,
                     forma_pago = ?,
                     observacion = ?,
                     p_diesel = ?,
                     p_regular = ?,
                     p_super = ?,
                     p_ion = ?,
                     costo_d = ?,
                     costo_r = ?,
                     costo_s = ?,
                     costo_i = ?,
                     flete = ?,
                     pipa = ?,
                     id_carrier_local = ?,
                     id_transportista = ?,
                     compartido = ?
                 WHERE id = ?`,
                [
                    parsed.fecha,
                    parsed.numero,
                    parsed.id_estacion,
                    parsed.forma_pago,
                    parsed.observacion,
                    parsed.p_diesel,
                    parsed.p_regular,
                    parsed.p_super,
                    parsed.p_ion,
                    parsed.costo_d,
                    parsed.costo_r,
                    parsed.costo_s,
                    parsed.costo_i,
                    parsed.flete,
                    parsed.pipa,
                    parsed.id_carrier_local,
                    parsed.id_transportista,
                    parsed.compartido,
                    orderId
                ]
            );

            // Sincronizar pedido temporal origen solo si existe y NO es viaje compartido
            const origenId = parseInt(existingOrder.id_origen, 10) || 0;
            if (origenId > 0 && !policy.isShared) {
                try {
                    await conn.query(
                        `UPDATE web_pedidos_temp
                         SET fecha = ?,
                             numero = ?,
                             id_estacion = ?,
                             diesel = ?,
                             regular = ?,
                             super = ?,
                             iondiesel = ?,
                             id_carrier_local = ?
                         WHERE id = ?`,
                        [
                            parsed.fecha,
                            parsed.numero,
                            parsed.id_estacion,
                            parsed.p_diesel,
                            parsed.p_regular,
                            parsed.p_super,
                            parsed.p_ion,
                            parsed.id_carrier_local,
                            origenId
                        ]
                    );
                } catch (_) {
                    // web_pedidos_temp sync is best-effort
                }
            }
        }

        const [updatedRows] = await conn.query('SELECT * FROM web_pedidos WHERE id = ?', [orderId]);
        await conn.commit();

        // Registrar auditoría estructurada ANTES vs DESPUÉS en bitacora_logs
        try {
            const localDb = getDb();
            if (localDb) {
                logAction(
                    localDb,
                    req,
                    'UPDATE',
                    'operaciones.consulta-pedidos.edit',
                    String(orderId),
                    JSON.stringify({
                        pedido_id: orderId,
                        numero: updatedRows[0]?.numero || existingOrder.numero,
                        estado: existingOrder.estado,
                        policy_tier: policy.tier,
                        motivo_cambio: reason || null,
                        cambios: changes
                    })
                );
            }
        } catch (_) {
            // Audit log write must never fail a committed response
        }

        const updated = updatedRows[0] || { ...existingOrder, ...parsed };
        const [stations, carriers] = await Promise.all([
            loadStationsList(externalDb),
            loadCarriersList()
        ]);
        const stationNameMap = Object.fromEntries(stations.map((s) => [String(s.id_empresa), s.titulo]));
        const carrierNameMap = Object.fromEntries(carriers.map((c) => [Number(c.id), c.description]));
        const carrierId = Number(updated.id_carrier_local || updated.id_transportista || 0);
        const totalGalones =
            (parseFloat(updated.p_diesel) || 0) +
            (parseFloat(updated.p_regular) || 0) +
            (parseFloat(updated.p_super) || 0) +
            (parseFloat(updated.p_ion) || 0);

        res.json({
            success: true,
            restrictedToPaymentMeta: Boolean(restrictedToPaymentMeta),
            policy_tier: policy.tier,
            changes,
            message: restrictedToPaymentMeta
                ? `Forma de pago y observación del pedido #${updated.numero || orderId} actualizadas exitosamente.`
                : `Pedido #${updated.numero || orderId} actualizado exitosamente.`,
            data: {
                ...updated,
                total_galones: totalGalones,
                estacion_nombre: stationNameMap[String(updated.id_estacion)] || resolveStationName(updated.id_estacion),
                carrier_nombre: carrierNameMap[carrierId] || null,
                edit_policy: evaluateOrderEditPolicy(updated, { isAdmin, links })
            }
        });
    } catch (error) {
        if (conn) {
            try { await conn.rollback(); } catch (_) { /* ignore */ }
        }
        sendSafeError(res, error, 'Error al actualizar el pedido');
    } finally {
        if (conn) {
            conn.release();
        }
    }
});

// 3. PATCH /orders/:id/seen
router.patch('/orders/:id/seen', authenticateToken, requirePermission(consultaPedidosPerms), async (req, res) => {
    try {
        const { id } = req.params;
        const externalDb = await getExternalDb();

        const [orders] = await externalDb.query(
            'SELECT id, numero, estado FROM web_pedidos WHERE id = ?',
            [id]
        );

        if (!orders.length) {
            return res.status(404).json({ error: 'Pedido no encontrado.' });
        }

        const order = orders[0];
        if (String(order.estado || '').toUpperCase() === 'RECIBIDO') {
            return res.status(400).json({ error: 'El pedido ya fue recibido y no puede cambiarse a visto.' });
        }

        await externalDb.query(
            "UPDATE web_pedidos SET estado = 'VISTO' WHERE id = ?",
            [id]
        );

        res.json({
            success: true,
            message: `Pedido #${order.numero || id} marcado como visto exitosamente.`
        });
    } catch (error) {
        sendSafeError(res, error, 'Error al marcar pedido como visto');
    }
});

// 3b. PATCH /orders/:id/unseen — Revertir pedido de VISTO a PENDIENTE si no tiene vínculos financieros (ADM-0041)
router.patch('/orders/:id/unseen', authenticateToken, requirePermission(editConsultaPedidosPerms), async (req, res) => {
    let conn = null;
    try {
        const orderId = parseInt(req.params.id, 10);
        if (!Number.isFinite(orderId) || orderId <= 0) {
            return res.status(400).json({ error: 'Identificador de pedido inválido.' });
        }

        const externalDb = await getExternalDb();
        conn = await externalDb.getConnection();
        await conn.beginTransaction();

        const [orders] = await conn.query(
            'SELECT * FROM web_pedidos WHERE id = ? FOR UPDATE',
            [orderId]
        );
        if (!orders.length) {
            await conn.rollback();
            return res.status(404).json({ error: 'Pedido no encontrado.' });
        }

        const order = orders[0];
        const estadoActual = String(order.estado || '').trim().toUpperCase();
        if (estadoActual === 'RECIBIDO') {
            await conn.rollback();
            return res.status(400).json({ error: 'El pedido ya fue recibido y no puede devolverse a PENDIENTE.' });
        }
        if (estadoActual !== 'VISTO') {
            await conn.rollback();
            return res.status(400).json({ error: 'Solo los pedidos en estado VISTO pueden devolverse a PENDIENTE.' });
        }

        const linksMap = await loadOrderFinancialLinks(conn, [orderId]);
        const links = linksMap.get(orderId) || { vouchers: 0, movimientos: 0, costos: 0 };
        if (links.vouchers > 0 || links.movimientos > 0 || links.costos > 0) {
            await conn.rollback();
            return res.status(409).json({
                error: 'No se puede devolver a PENDIENTE porque el pedido ya tiene vínculos financieros o costos registrados en RRS.'
            });
        }

        await conn.query(
            "UPDATE web_pedidos SET estado = 'PENDIENTE' WHERE id = ?",
            [orderId]
        );
        await conn.commit();

        try {
            const localDb = getDb();
            if (localDb) {
                logAction(
                    localDb,
                    req,
                    'UPDATE',
                    'operaciones.consulta-pedidos.orders.unseen',
                    String(orderId),
                    JSON.stringify({
                        pedido_id: orderId,
                        numero: order.numero,
                        id_estacion: order.id_estacion,
                        estado_anterior: 'VISTO',
                        estado_nuevo: 'PENDIENTE'
                    })
                );
            }
        } catch (_) {
            // Audit log write must never fail a committed response
        }

        res.json({
            success: true,
            message: `Pedido #${order.numero || orderId} devuelto a estado PENDIENTE exitosamente.`
        });
    } catch (error) {
        if (conn) {
            try { await conn.rollback(); } catch (_) { /* ignore */ }
        }
        sendSafeError(res, error, 'Error al devolver pedido a pendiente');
    } finally {
        if (conn) {
            conn.release();
        }
    }
});

// 4. GET /banks
router.get('/banks', authenticateToken, requirePermission(consultaPedidosPerms), async (req, res) => {
    try {
        const externalDb = await getExternalDb();
        const [rows] = await externalDb.query(
            `SELECT id, MIN(REPLACE(descripcion, 'A - ', '')) AS descripcion
             FROM bancos
             GROUP BY id
             ORDER BY descripcion`
        );
        res.json({ data: rows || [] });
    } catch (error) {
        sendSafeError(res, error, 'Error al consultar bancos');
    }
});

// 5. GET /bank-accounts
router.get('/bank-accounts', authenticateToken, requirePermission(consultaPedidosPerms), async (req, res) => {
    try {
        const externalDb = await getExternalDb();
        const bankId = String(req.query?.bank_id || '').trim() || null;

        let query = `
            SELECT a.numero, a.id_empresa, a.cod_banco, a.nombre,
                   TRIM(REPLACE(COALESCE(b.descripcion, ''), 'A - ', '')) AS banco_nombre,
                   CONCAT(COALESCE(b.descripcion, ''), ' - ', a.numero, ' - ', a.nombre) AS descri,
                   CONCAT('(', a.numero, ') ', a.nombre) AS display_name
            FROM cuentas_bancarias a
            LEFT JOIN bancos b ON a.cod_banco = b.id AND a.id_empresa = b.id_empresa
            WHERE a.activa = 'S'
        `;
        const params = [];

        if (bankId) {
            query += ' AND a.cod_banco = ?';
            params.push(bankId);
        }

        query += ' ORDER BY a.orden, a.nombre';

        const [rows] = await externalDb.query(query, params);
        res.json({ data: rows || [] });
    } catch (error) {
        sendSafeError(res, error, 'Error al consultar cuentas bancarias');
    }
});

// 6. GET /vouchers/validate
router.get('/vouchers/validate', authenticateToken, requirePermission(consultaPedidosPerms), async (req, res) => {
    try {
        const account = String(req.query.account || '').trim();
        const cheque = String(req.query.cheque || '').trim();

        if (!account || !cheque) {
            return res.status(400).json({ error: 'Cuenta y número de cheque son requeridos.' });
        }

        // 1. Validar primero en db_sipe_admin.cheques (cheques creados/reservados en SIPE Admin Web)
        try {
            const localDb = getDb();
            if (localDb) {
                const localCheck = await validateVoucherInSipeAdmin(localDb, { account, cheque });
                if (localCheck.annulled) {
                    return res.json({ exists: false, message: localCheck.message });
                }
                if (localCheck.exists) {
                    return res.json({ exists: true, source: 'sipe_admin', voucher: localCheck.voucher });
                }
            }
        } catch (localErr) {
            console.warn('[ConsultaPedidos] Fallback a RRS al validar cheque en db_sipe_admin:', localErr.message);
        }

        // 2. Fallback a db_system_rrs.vouchers
        const externalDb = await getExternalDb();
        const [rows] = await externalDb.query(
            `SELECT numero_cuenta, cheque, valor, concepto, es_reservado, id_origen
             FROM vouchers
             WHERE numero_cuenta = ? AND cheque = ?`,
            [account, cheque]
        );

        if (!rows.length) {
            return res.json({ exists: false, message: 'Cheque no encontrado.' });
        }

        res.json({ exists: true, source: 'rrs', voucher: rows[0] });
    } catch (error) {
        sendSafeError(res, error, 'Error al validar cheque');
    }
});

// 7. GET /orders/:id/vouchers
router.get('/orders/:id/vouchers', authenticateToken, requirePermission(consultaPedidosPerms), async (req, res) => {
    try {
        const { id } = req.params;
        const externalDb = await getExternalDb();

        const [rows] = await externalDb.query(
            `SELECT v.numero_cuenta, v.concepto, v.cheque, v.valor, v.llave, v.id_empresa, c.nombre AS nombre_cuenta
             FROM vouchers v
             LEFT JOIN cuentas_bancarias c ON c.numero = v.numero_cuenta
             WHERE v.id_origen = ?`,
            [id]
        );

        if (rows && rows.length > 0) {
            return res.json({ data: rows });
        }

        const localRows = await getOrderVouchersFromSipeAdmin(getDb(), id);
        res.json({ data: localRows || [] });
    } catch (error) {
        sendSafeError(res, error, 'Error al consultar vouchers del pedido');
    }
});

// 8. GET /orders/:id/transfer
router.get('/orders/:id/transfer', authenticateToken, requirePermission(consultaPedidosPerms), async (req, res) => {
    try {
        const { id } = req.params;
        const externalDb = await getExternalDb();

        const [rows] = await externalDb.query(
            `SELECT m.*, CONCAT(COALESCE(b.descripcion, ''), ' - ', c.numero, ' - ', c.nombre) AS descri_cuenta
             FROM movimientos_bancarios m
             LEFT JOIN cuentas_bancarias c ON c.numero = m.numero_cuenta
             LEFT JOIN bancos b ON b.id = c.cod_banco AND b.id_empresa = c.id_empresa
             WHERE m.centro_costo = ?
             LIMIT 1`,
            [id]
        );

        if (rows && rows[0]) {
            return res.json({ data: rows[0] });
        }

        const localTransfer = await getOrderTransferFromSipeAdmin(getDb(), id);
        res.json({ data: localTransfer || null });
    } catch (error) {
        sendSafeError(res, error, 'Error al consultar transferencia del pedido');
    }
});

// 9. PATCH /orders/:id/receive
router.patch('/orders/:id/receive', authenticateToken, requirePermission(consultaPedidosPerms), async (req, res) => {
    let conn = null;
    try {
        const { id } = req.params;
        const externalDb = await getExternalDb();
        conn = await externalDb.getConnection();
        await conn.beginTransaction();

        const [orders] = await conn.query(
            `SELECT id, numero, estado, fecha, id_estacion, forma_pago,
                    p_diesel, p_regular, p_super, p_ion,
                    costo_d, costo_s, costo_r, costo_i, flete
             FROM web_pedidos WHERE id = ?`,
            [id]
        );

        if (!orders.length) {
            await conn.rollback();
            return res.status(404).json({ error: 'Pedido no encontrado.' });
        }

        const order = orders[0];
        const validation = validateReceivePayload(req.body, order);
        if (!validation.valid) {
            await conn.rollback();
            return res.status(400).json({ error: validation.error });
        }

        const {
            metodoPago,
            doc,
            formattedFechaDescarga,
            formattedFechaPago,
            observacion,
            ncrNumero,
            ncrMonto,
            cuponesMonto: rawCuponesMonto,
            rDiesel,
            rRegular,
            rSuper,
            rIon,
            costoD,
            costoR,
            costoS,
            costoI,
            flete,
            cheques,
            numeroCuenta,
            referencia,
            montoTransfer,
            concepto
        } = validation.parsed;

        // Pre-validar integridad bancaria en db_sipe_admin (período cerrado, duplicados, contabilizado, anulados)
        // ANTES de escribir en RRS para mantener atomicidad entre ambas bases
        const localDb = getDb();
        if (localDb) {
            const precheck = await validateReceiveBankPreconditions(localDb, {
                orderId: id,
                metodoPago,
                numeroCuenta,
                referencia,
                montoTransfer,
                fechaPago: formattedFechaPago,
                fechaDescarga: formattedFechaDescarga,
                cheques
            });
            if (!precheck.ok) {
                await conn.rollback();
                return res.status(precheck.statusCode || 400).json({ error: precheck.error });
            }
        }

        // Capturar vouchers previos en RRS antes de liberarlos para sincronizar exactamente en db_sipe_admin
        const [previousRrsVouchers] = await conn.query(
            'SELECT numero_cuenta, cheque, llave FROM vouchers WHERE id_origen = ?',
            [id]
        );

        let cPago = '';
        let pagoTotal = 0;
        let cuponesMonto = 0;
        let finalObs = observacion;
        let transferSyncPayload = null;
        const rrsVoucherMetaMap = new Map();

        if (metodoPago === 'TRANSFERENCIA') {
            const [dup] = await conn.query(
                'SELECT COUNT(*) AS total FROM movimientos_bancarios WHERE numero_cuenta = ? AND documento = ? AND centro_costo != ?',
                [numeroCuenta, referencia, id]
            );
            if ((dup[0]?.total || 0) > 0) {
                await conn.rollback();
                return res.status(400).json({ error: 'Transferencia Repetida. Ya existe un movimiento bancario con esa cuenta y referencia.' });
            }

            const [ctaRows] = await conn.query(
                'SELECT id_empresa FROM cuentas_bancarias WHERE numero = ? LIMIT 1',
                [numeroCuenta]
            );
            const cIdEmpresa = ctaRows[0]?.id_empresa || 'E-1';

            const [corrRows] = await conn.query(
                `SELECT COALESCE(MAX(CAST(SUBSTRING(llave, 4) AS UNSIGNED)), 0) + 1 AS next_corr
                 FROM movimientos_bancarios WHERE llave LIKE 'MVB%' FOR UPDATE`
            );
            const nextCorr = corrRows[0]?.next_corr || 1;
            const cLlave = 'MVB' + String(nextCorr).padStart(17, '0');
            const cConcepto = concepto || `PAGO DE PIPA CCF# ${doc}`;

            transferSyncPayload = {
                orderId: id,
                numeroCuenta,
                referencia,
                monto: montoTransfer,
                fechaPago: formattedFechaPago,
                concepto: cConcepto,
                rrsLlave: cLlave,
                previousRrsVouchers
            };

            await conn.query('DELETE FROM movimientos_bancarios WHERE centro_costo = ?', [id]);

            await conn.query(
                `INSERT INTO movimientos_bancarios (
                    id_empresa, llave, cod_remesa, documento, numero_cuenta, concepto,
                    cargo, abono, fecha_aplicado, fecha, monto, es_contabilizado,
                    cod_destino, tipo_destino, id_rubro, num_partida, centro_costo
                 ) VALUES (
                    ?, ?, '02', ?, ?, ?,
                    0.0, ?, ?, ?, ?, 'N',
                    '', '', '', '', ?
                 )`,
                [
                    cIdEmpresa,
                    cLlave,
                    referencia,
                    numeroCuenta,
                    cConcepto,
                    montoTransfer,
                    formattedFechaPago,
                    formattedFechaPago,
                    montoTransfer,
                    id
                ]
            );

            await conn.query(
                `UPDATE vouchers SET
                    es_reservado = 1,
                    concepto = '***** CHEQUE NO EMITIDO *****',
                    valor = 0.0,
                    fecha = ''
                 WHERE id_origen = ?`,
                [id]
            );

            const ctaLast4 = numeroCuenta.length >= 4 ? numeroCuenta.slice(-4) : numeroCuenta;
            const montoFmt = montoTransfer.toLocaleString('es-SV', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
            const autoObs = `${String(order.forma_pago || '').trim()}**TRANSF. #${ctaLast4} - $${montoFmt}**`;
            finalObs = observacion || autoObs;
            cPago = finalObs;
            pagoTotal = montoTransfer;
            cuponesMonto = 0;
        } else {
            cuponesMonto = rawCuponesMonto;
            const originalFormaPago = String(order.forma_pago || '').trim();
            if (originalFormaPago === 'CREDITO') {
                cPago = cheques.length > 0 ? '(CRD) PAGO: ' : originalFormaPago;
            } else {
                cPago = originalFormaPago;
            }

            await conn.query(
                `UPDATE vouchers SET
                    es_reservado = 1,
                    concepto = '***** CHEQUE NO EMITIDO *****',
                    valor = 0.0,
                    fecha = ''
                 WHERE id_origen = ?`,
                [id]
            );

            await conn.query('DELETE FROM movimientos_bancarios WHERE centro_costo = ?', [id]);

            let totalCheques = 0;
            for (const chq of cheques) {
                const numCta = String(chq.numero_cuenta || '').trim();
                const numCheque = String(chq.cheque || '').trim();
                const valor = parseFloat(chq.valor) || 0;
                const cConcepto = String(chq.concepto || '').trim() || `PAGO DE PIPA CCF# ${doc}`;

                if (!numCta || !numCheque || valor <= 0) continue;

                totalCheques += valor;

                const [metaRows] = await conn.query(
                    'SELECT llave, a_nombre, es_pago_contado FROM vouchers WHERE numero_cuenta = ? AND cheque = ? LIMIT 1',
                    [numCta, numCheque]
                );
                if (metaRows && metaRows[0]) {
                    rrsVoucherMetaMap.set(`${numCta}|${numCheque}`, metaRows[0]);
                }

                await conn.query(
                    `UPDATE vouchers SET
                        es_reservado = 0,
                        concepto = ?,
                        valor = ?,
                        fecha = ?,
                        id_origen = ?
                     WHERE numero_cuenta = ? AND cheque = ?`,
                    [cConcepto, valor, formattedFechaDescarga, id, numCta, numCheque]
                );

                const ctaLast4 = numCta.length >= 4 ? numCta.slice(-4) : numCta;
                const valorFmt = valor.toLocaleString('es-SV', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
                cPago += `#${ctaLast4}CH#${numCheque}(${valorFmt})-`;
            }

            pagoTotal = totalCheques + cuponesMonto + ncrMonto;
            finalObs = observacion;
        }

        await conn.query(
            `UPDATE web_pedidos SET
                documento = ?,
                observacion = ?,
                r_diesel = ?,
                r_regular = ?,
                r_super = ?,
                r_ion = ?,
                costo_d = ?,
                costo_r = ?,
                costo_s = ?,
                costo_i = ?,
                flete = ?,
                estado = 'RECIBIDO',
                fecha_descarga = ?,
                forma_pago = ?,
                cupones = ?,
                pago = ?,
                ncr_numero = ?,
                ncr_monto = ?
             WHERE id = ?`,
            [
                doc,
                finalObs,
                rDiesel,
                rRegular,
                rSuper,
                rIon,
                costoD,
                costoR,
                costoS,
                costoI,
                flete,
                formattedFechaDescarga,
                cPago,
                cuponesMonto,
                pagoTotal,
                ncrNumero,
                ncrMonto,
                id
            ]
        );

        await conn.query('DELETE FROM combustibles_costos WHERE id_origen = ?', [id]);
        const orderDate = formatOrderDateYMD(order.fecha);

        const costInserts = [
            { code: 'DIESEL', ordered: parseFloat(order.p_diesel) || 0, received: rDiesel, cost: costoD },
            { code: 'REGULAR', ordered: parseFloat(order.p_regular) || 0, received: rRegular, cost: costoR },
            { code: 'SUPER', ordered: parseFloat(order.p_super) || 0, received: rSuper, cost: costoS },
            { code: 'IONDIESEL', ordered: parseFloat(order.p_ion) || 0, received: rIon, cost: costoI }
        ];

        for (const item of costInserts) {
            if ((item.ordered > 0 || item.received > 0) && item.cost > 0) {
                const effectiveCost = item.cost + flete;
                await conn.query(
                    `INSERT INTO combustibles_costos (id_empresa, cod_producto, costo, fecha, pedido, id_origen)
                     VALUES (?, ?, ?, ?, ?, ?)`,
                    [order.id_estacion, item.code, effectiveCost, orderDate, order.numero, id]
                );
            }
        }

        // Sincronizar hacia db_sipe_admin ANTES del commit en RRS (sin emitir eventos Socket.io aún)
        // para que si falla SIPE Admin, RRS haga rollback limpio y solo se notifique tras ambos commits
        let sipeAdminSync = null;
        if (localDb) {
            if (metodoPago === 'TRANSFERENCIA') {
                sipeAdminSync = await syncOrderTransferToSipeAdmin({
                    io: null,
                    user: req.user || null,
                    ipAddress: req.ip || null,
                    ...transferSyncPayload
                });
            } else {
                sipeAdminSync = await syncOrderChequesToSipeAdmin({
                    io: null,
                    user: req.user || null,
                    ipAddress: req.ip || null,
                    orderId: id,
                    fechaDescarga: formattedFechaDescarga,
                    documento: doc,
                    cheques,
                    previousRrsVouchers,
                    rrsVoucherMetaMap
                });
            }
        }

        await conn.commit();

        if (sipeAdminSync && req.io) {
            emitConsultaPedidosBankUpdates(req.io, sipeAdminSync);
        }

        res.json({
            success: true,
            message: `Pedido #${order.numero || id} recibido exitosamente mediante ${metodoPago === 'TRANSFERENCIA' ? 'Transferencia Bancaria' : 'Cheque'}.`,
            data: {
                id,
                estado: 'RECIBIDO',
                metodo_pago: metodoPago,
                fecha_descarga: formattedFechaDescarga,
                documento: doc,
                observacion: finalObs,
                ncr_numero: ncrNumero,
                ncr_monto: ncrMonto,
                cupones: cuponesMonto,
                pago: pagoTotal,
                forma_pago: cPago,
                r_diesel: rDiesel,
                r_regular: rRegular,
                r_super: rSuper,
                r_ion: rIon,
                costo_d: costoD,
                costo_r: costoR,
                costo_s: costoS,
                costo_i: costoI,
                flete,
                sipe_admin_synced: Boolean(sipeAdminSync),
                sipe_admin_sync: sipeAdminSync
            }
        });
    } catch (error) {
        if (conn) {
            try { await conn.rollback(); } catch (_) { /* ignore */ }
        }
        sendSafeError(res, error, 'Error al recibir el pedido');
    } finally {
        if (conn) {
            conn.release();
        }
    }
});

router.formatDateToDDMMYYYY = formatDateToDDMMYYYY;
router.formatOrderDateYMD = formatOrderDateYMD;
router.buildOrdersSummary = buildOrdersSummary;
router.validateReceivePayload = validateReceivePayload;
router.evaluateOrderEditPolicy = evaluateOrderEditPolicy;
router.extractProtectedPaymentTokens = extractProtectedPaymentTokens;
router.computeOrderChanges = computeOrderChanges;
router.validateEditOrderPayload = validateEditOrderPayload;
router.hasConsultaPedidosEditPermission = hasConsultaPedidosEditPermission;
router.resolveStationName = resolveStationName;

module.exports = router;

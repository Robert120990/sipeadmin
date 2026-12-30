/**
 * Utilidades compartidas para el flujo DTE / Comprobantes entre Mi Correo Corporativo y Control de Pagos:
 * - Cola en memoria para transferir adjuntos (PDF/JSON/Imágenes) entre pestañas sin límites de sessionStorage
 * - Emparejamiento automático .json + .pdf del mismo DTE (por UUID de generación o nombre base)
 * - Motor determinista de puntuación para emparejar comprobantes bancarios y Saldos a Favor con facturas pendientes
 */

const UUID_RE = /[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}/i;

let pendingHandoffPayload = null;

export function enqueueDteHandoff(payload) {
    pendingHandoffPayload = {
        ...payload,
        enqueuedAt: Date.now()
    };
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('sipe:dte-handoff', { detail: pendingHandoffPayload }));
    }
}

export function consumeDteHandoff() {
    const out = pendingHandoffPayload;
    pendingHandoffPayload = null;
    return out;
}

export function peekDteHandoff() {
    return pendingHandoffPayload;
}

const normalizeKeyText = (val = '') => String(val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9#./\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export function extractPairKeyFromFileName(fileName = '') {
    const clean = String(fileName || '').trim();
    const uuidMatch = clean.match(UUID_RE);
    if (uuidMatch) return `UUID:${uuidMatch[0].toUpperCase()}`;
    const stem = clean.replace(/\.[^.]+$/, '').replace(/\s*\(\d+\)\s*$/, '').trim();
    return `STEM:${normalizeKeyText(stem) || clean.toUpperCase()}`;
}

export function isJsonDteFile(file) {
    const name = String(file?.name || file?.nombre_original || file?.filename || '').toLowerCase();
    const type = String(file?.type || file?.mime_type || file?.contentType || '').toLowerCase();
    return name.endsWith('.json') || type === 'application/json' || type === 'text/json';
}

export function isPdfReceiptFile(file) {
    const name = String(file?.name || file?.nombre_original || file?.filename || '').toLowerCase();
    const type = String(file?.type || file?.mime_type || file?.contentType || '').toLowerCase();
    return name.endsWith('.pdf') || type === 'application/pdf';
}

export function isImageReceiptFile(file) {
    const name = String(file?.name || file?.nombre_original || file?.filename || '').toLowerCase();
    const type = String(file?.type || file?.mime_type || file?.contentType || '').toLowerCase();
    return type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp)$/i.test(name);
}

/**
 * Empareja automáticamente archivos .json + .pdf del mismo DTE (por UUID o nombre base),
 * preservando imágenes y PDFs/JSONs individuales sin duplicarlos.
 * Acepta tanto File nativos del navegador como descriptores ya descargados desde Correo Corporativo.
 */
export function pairDteFiles(rawEntries = []) {
    const groups = new Map();
    const order = [];

    for (let idx = 0; idx < rawEntries.length; idx += 1) {
        const entry = rawEntries[idx];
        if (!entry) continue;
        const name = entry.name || entry.nombre_original || entry.filename || `archivo_${idx + 1}`;
        const isJson = isJsonDteFile(entry);
        const isPdf = isPdfReceiptFile(entry);
        const isImg = isImageReceiptFile(entry);
        if (!isJson && !isPdf && !isImg) continue;

        const baseKey = extractPairKeyFromFileName(name);
        let groupKey = baseKey;
        const existing = groups.get(groupKey);
        if (existing) {
            const slotOccupied = (isJson && existing.jsonEntry)
                || (isPdf && existing.pdfEntry)
                || (isImg && existing.imageEntry);
            if (slotOccupied) {
                groupKey = `${baseKey}#${idx}`;
            }
        }

        if (!groups.has(groupKey)) {
            groups.set(groupKey, {
                pairKey: groupKey,
                displayName: name,
                jsonEntry: null,
                pdfEntry: null,
                imageEntry: null
            });
            order.push(groupKey);
        }

        const g = groups.get(groupKey);
        if (isJson) {
            g.jsonEntry = entry;
            if (!g.pdfEntry && !g.imageEntry) g.displayName = name;
        } else if (isPdf) {
            g.pdfEntry = entry;
            g.displayName = name;
        } else if (isImg) {
            g.imageEntry = entry;
            if (!g.pdfEntry) g.displayName = name;
        }
    }

    return order.map((k) => groups.get(k));
}

export function readFileAsUtf8Text(file) {
    if (typeof file?.textContent === 'string') return Promise.resolve(file.textContent);
    if (file?.bytes instanceof Uint8Array) {
        return Promise.resolve(new TextDecoder('utf-8').decode(file.bytes));
    }
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (ev) => resolve(String(ev.target?.result || ''));
        reader.onerror = () => reject(new Error(`No se pudo leer el JSON "${file?.name || 'archivo'}"`));
        reader.readAsText(file, 'utf-8');
    });
}

export function uint8BytesToDataUrl(bytes, mimeType = 'application/pdf') {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
    const chunkSize = 0x8000;
    let binary = '';
    for (let i = 0; i < u8.length; i += chunkSize) {
        binary += String.fromCharCode.apply(null, u8.subarray(i, i + chunkSize));
    }
    return `data:${mimeType};base64,${btoa(binary)}`;
}

/**
 * Calcula un ranking de facturas/recordatorios pendientes que mejor coinciden con un comprobante
 * bancario (Transfer365, cheque, voucher) o una Nota de Crédito / Saldo a Favor.
 */
export function rankPendingMatchesForReceipt(analysis = null, pendingRows = []) {
    if (!analysis || !Array.isArray(pendingRows) || pendingRows.length === 0) return [];

    const amount = Number(analysis.monto || 0);
    const dteShort = normalizeKeyText(analysis.dte_corto || '');
    const dteDigits = dteShort.replace(/[^0-9]/g, '');
    const internalRef = normalizeKeyText(analysis.referencia_interna || '');
    const targetUbic = normalizeKeyText(analysis.ubicacion_sugerida || '');
    const isCreditNote = Boolean(analysis.es_nota_credito || analysis.metodo_pago === 'NOTA_CREDITO');
    const isFuelSignal = Boolean(
        analysis.es_proveedor_combustible
        || /PUMA|SHELL|PIPA|PEDIDO|COMBUSTIBLE|FRANQUICIA/i.test(`${analysis.emisor_nombre || ''} ${analysis.beneficiario || ''} ${analysis.concepto || ''} ${analysis.archivo_analizado || ''}`)
    );

    const stopWords = new Set(['DE', 'DEL', 'LA', 'LAS', 'EL', 'LOS', 'PAGO', 'PARA', 'POR', 'CON', 'SA', 'CV', 'SV', 'DTE', 'FACTURA', 'TRANSFERENCIA']);
    const queryTokens = normalizeKeyText(`${analysis.beneficiario || ''} ${analysis.emisor_nombre || ''} ${analysis.concepto || ''} ${analysis.descripcion_sugerida || ''}`)
        .split(/\s+/)
        .filter((t) => t.length >= 4 && !stopWords.has(t));

    const scored = [];
    for (const row of pendingRows) {
        const isCanceled = row.estado_pago === 'CANCELADO' || (Number(row.abonos_count || 0) === 0 && row.estado === 'CANCELADO');
        if (isCanceled) continue;

        const saldo = Number(row.saldo_pendiente ?? row.monto ?? 0);
        const total = Number(row.monto || 0);
        if (saldo <= 0.005) continue;

        const rowObs = normalizeKeyText(row.observacion || '');
        const rowDesc = normalizeKeyText(row.descripcion || '');
        const rowUbic = normalizeKeyText(row.ubicacion || '');
        const rowBlob = `${rowObs} ${rowDesc}`;

        let score = 0;
        const reasons = [];

        // 1. Coincidencia exacta de DTE# (ej. DTE#73637 en transferencia PIPA LA LOMA DTE#73637)
        if (dteDigits) {
            const dteRe = new RegExp(`(?:DTE\\s*[#:\\-]?\\s*|0+|^|[^A-Z0-9])${dteDigits}(?:$|[^A-Z0-9])`, 'i');
            if (dteRe.test(rowObs) || dteRe.test(rowDesc)) {
                score += 100;
                reasons.push(`Coincide ${analysis.dte_corto || `DTE#${dteDigits}`}`);
            }
        }

        // 2. Coincidencia exacta de RAS / PUM
        if (internalRef && internalRef.length >= 5 && rowBlob.includes(internalRef)) {
            score += 95;
            reasons.push(`Coincide ${internalRef}`);
        }

        // 3. Coincidencia exacta de monto o saldo pendiente
        const exactSaldo = amount > 0 && Math.abs(saldo - amount) <= 0.1;
        const exactTotal = amount > 0 && Math.abs(total - amount) <= 0.1;
        if (exactSaldo) {
            score += 55;
            reasons.push('Saldo exacto');
        } else if (exactTotal) {
            score += 48;
            reasons.push('Monto total exacto');
        } else if (isCreditNote && amount > 0 && amount < saldo) {
            // En Notas de Crédito / Saldos a Favor el monto suele ser menor al saldo del PEDIDO
            score += 15;
            reasons.push('Aplica como abono parcial NC');
        }

        // 4. Misma estación / ubicación
        if (targetUbic && rowUbic && (rowUbic === targetUbic || rowUbic.includes(targetUbic) || targetUbic.includes(rowUbic))) {
            score += 32;
            reasons.push(`Misma estación (${row.ubicacion})`);
        }

        // 5. Señal de pedido/franquicia combustible
        if (isFuelSignal && /\b(PEDIDO|FRANQUICIA|FLETE)\b/.test(rowDesc)) {
            score += 18;
            if (!reasons.some((r) => r.includes('DTE#'))) reasons.push('Pedido combustible');
        }

        // 6. Coincidencia de palabras clave proveedor/concepto
        if (queryTokens.length > 0) {
            const hits = queryTokens.filter((tk) => rowBlob.includes(tk));
            if (hits.length > 0) {
                score += Math.min(28, hits.length * 14);
                reasons.push(`Coincide "${hits[0]}"`);
            }
        }

        if (score >= 30) {
            scored.push({
                row,
                score,
                reasons: [...new Set(reasons)].slice(0, 3)
            });
        }
    }

    return scored
        .sort((a, b) => b.score - a.score || String(a.row.vence || '').localeCompare(String(b.row.vence || '')))
        .slice(0, 8);
}

/**
 * Evalúa si la fecha de vencimiento de una operación pendiente podría ser un error de digitación
 * (anterior a la emisión del DTE o más de 15 días en el pasado).
 */
export function evaluateDueDateWarning({ iniciar, fechaEmision = null, pagado = false, todayIso = '' } = {}) {
    const start = String(iniciar || '').trim().slice(0, 10);
    if (!start || pagado || !/^\d{4}-\d{2}-\d{2}$/.test(start)) return null;

    const em = String(fechaEmision || '').trim().slice(0, 10);
    if (em && /^\d{4}-\d{2}-\d{2}$/.test(em) && start < em) {
        return {
            severity: 'error',
            code: 'before_emission',
            message: `La fecha de vencimiento (${start.split('-').reverse().join('/')}) es anterior a la emisión del DTE (${em.split('-').reverse().join('/')}). Verifica mes y año.`
        };
    }

    const refToday = todayIso && /^\d{4}-\d{2}-\d{2}$/.test(todayIso)
        ? todayIso
        : new Date().toISOString().slice(0, 10);
    const msStart = Date.UTC(Number(start.slice(0, 4)), Number(start.slice(5, 7)) - 1, Number(start.slice(8, 10)));
    const msToday = Date.UTC(Number(refToday.slice(0, 4)), Number(refToday.slice(5, 7)) - 1, Number(refToday.slice(8, 10)));
    const diffDays = Math.round((msToday - msStart) / 86400000);
    if (diffDays > 15) {
        return {
            severity: 'warning',
            code: 'far_in_past',
            daysAgo: diffDays,
            message: `Fecha de vencimiento hace ${diffDays} días. Verifica que el mes y año sean correctos antes de guardar.`
        };
    }
    return null;
}

const zlib = require('zlib');

const MAX_PDF_STREAMS = 45;
const MAX_DECOMPRESSED_TOTAL_BYTES = 2 * 1024 * 1024; // 2 MB cap anti-zip-bomb

// Contribuyentes propios de SIPE / grupo empresarial (nunca deben usarse como "descripción del pago")
const OWN_TAXPAYER_PATTERNS = [
    /\bINVERSIONES\s+LIL\b/i,
    /\bINV\.?\s*LIL\b/i,
    /\bCORINA\s+MARGARITA\s+MENDEZ\b/i,
    /\bCORINA\s+DE\s+SOSA\b/i,
    /\bCORINA\s+MARGARITA\s+SOSA\s+DE\s+HERNANDEZ\b/i,
    /\bRAUL\s+RAFAEL\s+SOSA\b/i,
    /\bRAUL\s+SOSA\b/i,
    /\bANDELSA\b/i,
    /\bINVERSIONES\s+CMR\b/i,
    /\bBIG\s+FIVE\s+O\b/i
];

// Proveedores mayoristas de combustible en El Salvador
const FUEL_SUPPLIER_RE = /\b(PUMA\s+EL\s+SALVADOR|PUMA\s+ENERGY|PUMA\s+S\.?\s*A|UNO\s+EL\s+SALVADOR|PETROLERA\s+UNO|SHELL\s+EL\s+SALVADOR|TEXACO\s+CARIBBEAN|CHEVRON\s+CARIBBEAN|ALBA\s+PETROLEOS|DISTRIBUIDORA\s+DE\s+COMBUSTIBLES)\b/i;
const PUMA_SUPPLIER_RE = /\b(PUMA\s+EL\s+SALVADOR|PUMA\s+ENERGY|PUMA\s+S\.?\s*A)\b/i;

// Indicadores de combustible / pedido / flete vs franquicia / nota de crédito
const FUEL_PRODUCT_RE = /\b(DIESEL|GASOLINA|SUPER|REGULAR|ION\s*DIESEL|COMBUSTIBLE|GALON(?:ES)?|PIPA|CISTERNA|FLETE\s+DE?\s*COMBUSTIBLE|TRANSPORTE\s+DE\s+COMBUSTIBLE|CARGA\s+DE\s+COMBUSTIBLE)\b/i;
const NON_FUEL_PUMA_PRODUCT_RE = /\b(CARR(?:O|ITO)S?\s+PROMOCIONAL(?:ES)?|PROMOCIONAL(?:ES)?|MERCHANDISING|PUBLICIDAD|UNIFORME(?:S)?|GORRA(?:S)?|CAMISA(?:S)?|LUBRICANTE(?:S)?|ACEITE(?:S)?\s+DE\s+MOTOR|ADITIVO(?:S)?|REPUESTO(?:S)?|EQUIPO(?:S)?|MANTENIMIENTO|MATERIAL\s+POP|ARTICULO(?:S)?\s+PROMOCIONAL(?:ES)?|TIENDA|CONVENIENCIA|ALQUILER|ARRENDAMIENTO|SEGURO|CAPACITACION)\b/i;
const FRANCHISE_RE = /\b(FRANQUICIA|REGALIA(?:S)?|ROYALTY|ROYALTIES|CANON\s+DE\s+MARCA|DERECHO\s+DE\s+MARCA|FEE\s+MENSUAL|ARRENDAMIENTO\s+DE\s+ESTACION|USO\s+DE\s+MARCA|RENTA\s+DE\s+ESTACION)\b/i;
const CREDIT_NOTE_RE = /\b(NOTA\s+DE\s+CREDITO|SALDO\s+A\s+FAVOR|DESCUENTO\s+COMERCIAL|AJUSTES?\s+A\s+CLIENTES|OTROS\s+AJUSTES|CREDIT\s+MEMO|DTE-05-)\b/i;

// Catálogo maestro de reglas para resolver la estación/ubicación en web_rc_ubicaciones
const STATION_RESOLUTION_RULES = [
    {
        ubicacionKey: 'SHELL 14 AVENIDA',
        matchUbicacion: (u) => u.includes('14 AVENIDA') || u.includes('ZURITA'),
        portalCodes: ['015'],
        directPatterns: [
            /\b14\s*(?:A\.?\s*)?(?:AV\.?|AVENIDA)\b/i,
            /\bSHELL\s*14\b/i,
            /\bZURITA\b/i,
            /\b14\s+AVENIDA\s+NORTE\b/i,
            /\b805\b.*\bSAN\s+SALVADOR\b/i
        ]
    },
    {
        ubicacionKey: 'ENERGY GAS COSTA DEL SOL',
        matchUbicacion: (u) => u.includes('COSTA DEL SOL') || u.includes('ENERGY GAS'),
        portalCodes: ['008'],
        directPatterns: [
            /\bCOSTA\s+DEL\s+SOL\b/i,
            /\bENERGY\s*GAS\b/i,
            /\bLA\s+HERRADURA\b/i,
            /\bSAN\s+LUIS\s+LA\s+HERRADURA\b/i,
            /\bPUMA\s+COSTA\b/i,
            /\bCDS\b/i
        ]
    },
    {
        ubicacionKey: 'ESTACION MIRAFLORES',
        matchUbicacion: (u) => u.includes('MIRAFLORES'),
        portalCodes: ['002'],
        directPatterns: [
            /\bMIRAFLORES\b/i,
            /\bPUMA\s+MIRAFLORES\b/i,
            /\bSAN\s+PEDRO\s+MASAHUAT\b/i,
            /\bMASAHUAT\b/i,
            /\bKM\.?\s*41(?:\.?7)?\b/i,
            /\bAUTOP(?:ISTA)?\.?\s*(?:A\s+)?ZACATECOLUCA\b/i
        ]
    },
    {
        ubicacionKey: 'ESTACION SAN MARTIN',
        matchUbicacion: (u) => u.includes('SAN MARTIN') || u.includes('LOMA'),
        portalCodes: ['014'],
        directPatterns: [
            /\bLA\s+LOMA\b/i,
            /\bPUMA\s+LA\s+LOMA\b/i,
            /\bSAN\s+MARTIN\b/i,
            /\bPUMA\s+SAN\s+MARTIN\b/i,
            /\bALMACENADORA\s+LIL\b/i,
            /\bCA\s*-?\s*0?1\b.*\bKM\.?\s*1[89]\b/i,
            /\bKM\.?\s*19(?:\.\d+)?\b.*\bPANAMERICANA\b/i,
            /\bPANAMERICANA\b.*\bKM\.?\s*19\b/i
        ]
    },
    {
        ubicacionKey: 'ESTACION DESVIO',
        matchUbicacion: (u) => u.includes('DESVIO'),
        portalCodes: ['004', '016'],
        directPatterns: [
            /\bPOLIEDRO\b/i,
            /\bSHELL\s+(?:EL\s+)?POLIEDRO\b/i,
            /\b(?:EL\s+)?DESVIO\b/i,
            /\bDESVIO\s+A?\s*(?:LOURDES|OPICO)\b/i,
            /\bSAN\s+JUAN\s+OPICO\b/i,
            /\bLOURDES\b/i,
            /\bKM\.?\s*22(?:\s*1\/2|\.5)?\b/i
        ]
    },
    {
        ubicacionKey: 'ESTACION CHALCHUAPA',
        matchUbicacion: (u) => u.includes('CHALCHUAPA') || u.includes('CHALCHUPA'),
        portalCodes: ['006'],
        directPatterns: [
            /\bCHALCHUAPA\b/i,
            /\bCHALCHUPA\b/i,
            /\bSHELL\s+CHALCHUAPA\b/i,
            /\bPUMA\s+CHALCHUAPA\b/i,
            /\bKM\.?\s*7[34](?:\.\d+)?\b/i
        ]
    },
    {
        ubicacionKey: 'SUPER EL PEDREGAL',
        matchUbicacion: (u) => u.includes('PEDREGAL') || u.includes('SUPER'),
        portalCodes: [],
        directPatterns: [
            /\bSUPER\s+EL\s+PEDREGAL\b/i,
            /\bSUPERMERCADO\s+EL\s+PEDREGAL\b/i,
            /\bZONA\s+FRANCA\s+EL\s+PEDREGAL\b/i,
            /\bCANTON\s+EL\s+PEDREGAL\b/i
        ]
    },
    {
        ubicacionKey: 'ANDELSA',
        matchUbicacion: (u) => u.includes('ANDELSA'),
        portalCodes: [],
        directPatterns: [
            /\bANDELSA\b/i,
            /\bKM\.?\s*38\.?5\b/i,
            /\bANTIGUA\s+CARRETERA\s+A\s+ZACATECOLUCA\b/i
        ]
    },
    {
        ubicacionKey: 'OFICINA CENTRAL',
        matchUbicacion: (u) => u.includes('OFICINA CENTRAL'),
        portalCodes: [],
        directPatterns: [
            /\bOFICINA\s+CENTRAL\b/i
        ]
    }
];

// Reglas por NIT / NRC / Razón social del receptor (fallback cuando el DTE no menciona la estación)
const TAXPAYER_FALLBACK_RULES = [
    {
        label: 'ANDELSA, S.A. DE C.V.',
        nits: ['06140705131021'],
        nrcs: ['2247450'],
        nameRe: /\bANDELSA\b/i,
        primaryUbicacion: 'ANDELSA',
        alternatives: ['ANDELSA'],
        ambiguous: false
    },
    {
        label: 'Corina Margarita Sosa de Hernandez',
        nits: ['06143012871071'],
        nrcs: ['2177189'],
        nameRe: /\bCORINA\s+MARGARITA\s+SOSA\s+DE\s+HERNANDEZ\b/i,
        primaryUbicacion: 'ESTACION DESVIO',
        alternatives: ['ESTACION DESVIO'],
        ambiguous: false
    },
    {
        label: 'Inversiones Lil, S.A. de C.V.',
        nits: ['06142701141033'],
        nrcs: ['2303606'],
        nameRe: /\b(?:INVERSIONES\s+LIL|INV\.?\s*LIL)\b/i,
        primaryUbicacion: 'ESTACION SAN MARTIN',
        alternatives: ['ESTACION SAN MARTIN', 'SHELL 14 AVENIDA', 'ESTACION DESVIO'],
        ambiguous: true
    },
    {
        label: 'Corina Margarita Mendez de Sosa',
        nits: ['06142506670028'],
        nrcs: ['1032763'],
        nameRe: /\b(?:CORINA\s+MARGARITA\s+MENDEZ|CORINA\s+DE\s+SOSA)\b/i,
        primaryUbicacion: 'ESTACION MIRAFLORES',
        alternatives: ['ESTACION MIRAFLORES', 'ENERGY GAS COSTA DEL SOL'],
        ambiguous: true
    },
    {
        label: 'Raul Rafael Sosa Castellanos',
        nits: ['06141402680043'],
        nrcs: ['1553230'],
        nameRe: /\bRAUL\s+RAFAEL\s+SOSA\b/i,
        primaryUbicacion: 'ESTACION CHALCHUAPA',
        alternatives: ['ESTACION CHALCHUAPA', 'SUPER EL PEDREGAL', 'OFICINA CENTRAL'],
        ambiguous: true
    }
];

function normalizeText(val = '') {
    return String(val || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toUpperCase()
        .replace(/[^A-Z0-9#./\s-]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function digitsOnly(val = '') {
    return String(val || '').replace(/\D/g, '');
}

function formatIsoToDMY(isoDate) {
    const m = String(isoDate || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return null;
    return `${m[3]}/${m[2]}/${m[1]}`;
}

function addDaysToIsoDate(isoDate, days) {
    const m = String(isoDate || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const nDays = Number.parseInt(String(days), 10);
    if (!m || !Number.isInteger(nDays)) return null;
    const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
    if (Number.isNaN(dt.getTime())) return null;
    dt.setUTCDate(dt.getUTCDate() + nDays);
    return dt.toISOString().slice(0, 10);
}

function isOwnTaxpayerName(raw = '') {
    const clean = normalizeText(raw);
    if (!clean) return false;
    return OWN_TAXPAYER_PATTERNS.some((re) => re.test(clean));
}

function cleanCompanyLegalSuffix(raw = '') {
    return String(raw || '')
        .replace(/,?\s*SOCIEDAD\s+ANONIMA\s+DE\s+CAPITAL\s+VARIABLE\.?/gi, '')
        .replace(/,?\s*SOCIEDAD\s+ANONIMA(?:\s+DE\s+CA[A-Z]*)?\.?/gi, '')
        .replace(/,?\s*S\.?\s*EN\s*C\.?\s*(?:DE\s*C\.?\s*V\.?)?/gi, '')
        .replace(/,?\s*S\.?\s*A\.?\s*DE\s*C\.?\s*V\.?/gi, '')
        .replace(/,?\s*DE\s*R\.?\s*L\.?(?:\s*DE\s*C\.?\s*V\.?)?/gi, '')
        .replace(/,?\s*LTDA\.?\s*(?:DE\s*C\.?\s*V\.?)?/gi, '')
        .replace(/,?\s*S\.?\s*A\.?\b/gi, '')
        .replace(/,?\s*DE\s*C\.?\s*V\.?\b/gi, '')
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/[,-]+$/, '')
        .trim();
}

/**
 * Extrae el correlativo compacto DTE#<numero> desde un Número de Control MH
 * (ej. "DTE-03-M001P001-000000000074520" -> "DTE#74520").
 */
function extractCompactDteRef(raw = '') {
    const text = String(raw || '').trim();
    if (!text) return null;

    const fullCtrl = text.match(/\bDTE-\d{2}-[A-Z0-9]{4,12}-0*(\d{1,15})\b/i);
    if (fullCtrl) {
        const num = fullCtrl[1].replace(/^0+/, '') || '0';
        return {
            fullControl: fullCtrl[0].toUpperCase(),
            shortRef: `DTE#${num}`,
            correlativo: num,
            tipoDte: fullCtrl[0].slice(4, 6)
        };
    }

    const shortMatch = text.match(/\bDTE\s*[-#:]?\s*0*(\d{1,10})\b/i);
    if (shortMatch) {
        const num = shortMatch[1].replace(/^0+/, '') || '0';
        return {
            fullControl: null,
            shortRef: `DTE#${num}`,
            correlativo: num,
            tipoDte: null
        };
    }

    return null;
}

/**
 * Extrae el código de factura/crédito interno de Puma Energy (RAS-R7218230, PUM-C70006429, SAL-755343, etc.).
 */
function extractPumaInternalRef(raw = '') {
    const text = String(raw || '').trim();
    if (!text) return null;
    const m = text.match(/\b((?:RAS|PUM|SAL)-[A-Z0-9]{4,18})\b/i);
    return m ? m[1].toUpperCase() : null;
}

/**
 * Extrae código de generación UUID estándar de DTE El Salvador.
 */
function extractDteUuid(raw = '') {
    const m = String(raw || '').match(/\b([0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12})\b/i);
    return m ? m[1].toUpperCase() : null;
}

/**
 * Extrae señales deterministas desde streams de texto de un PDF digital (sin dependencias externas).
 * Protegido contra PDFs corruptos o zip-bombs.
 */
function extractPdfTextHints(buffer, nombreOriginal = '') {
    const result = {
        textSample: '',
        dteControl: null,
        dteShort: null,
        dteUuid: extractDteUuid(nombreOriginal),
        pumaRef: extractPumaInternalRef(nombreOriginal),
        nits: [],
        nrcs: [],
        hasPumaSignal: /PUMA/i.test(String(nombreOriginal || '')),
        hasDteSignal: /DTE/i.test(String(nombreOriginal || '')) || Boolean(extractDteUuid(nombreOriginal))
    };

    if (!Buffer.isBuffer(buffer) || buffer.length < 16 || buffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
        return result;
    }

    const collected = [];
    let totalBytes = 0;
    const latin = buffer.toString('latin1');

    // Extraer fragmentos ASCII legibles en el PDF sin comprimir (metadatos / objetos planos)
    const rawMatches = latin.match(/(?:DTE-\d{2}-[A-Z0-9]{4,12}-\d{6,15}|(?:RAS|PUM|SAL)-[A-Z0-9]{4,18}|[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12})/gi) || [];
    if (rawMatches.length > 0) collected.push(rawMatches.join(' '));

    // Descomprimir streams FlateDecode de forma acotada para leer texto real del DTE
    let searchPos = 0;
    let streamCount = 0;
    while (streamCount < MAX_PDF_STREAMS && totalBytes < MAX_DECOMPRESSED_TOTAL_BYTES) {
        const sIdx = buffer.indexOf('stream', searchPos, 'ascii');
        if (sIdx === -1) break;
        const eIdx = buffer.indexOf('endstream', sIdx + 6, 'ascii');
        if (eIdx === -1) break;
        searchPos = eIdx + 9;
        streamCount += 1;

        let dataStart = sIdx + 6;
        if (buffer[dataStart] === 0x0d && buffer[dataStart + 1] === 0x0a) dataStart += 2;
        else if (buffer[dataStart] === 0x0a || buffer[dataStart] === 0x0d) dataStart += 1;

        let dataEnd = eIdx;
        while (dataEnd > dataStart && (buffer[dataEnd - 1] === 0x0a || buffer[dataEnd - 1] === 0x0d)) {
            dataEnd -= 1;
        }
        if (dataEnd <= dataStart || (dataEnd - dataStart) > 512 * 1024) continue;

        const slice = buffer.subarray(dataStart, dataEnd);
        let decodedBuf = null;
        try {
            decodedBuf = zlib.inflateSync(slice, { maxOutputLength: 256 * 1024 });
        } catch {
            try {
                decodedBuf = zlib.inflateRawSync(slice, { maxOutputLength: 256 * 1024 });
            } catch {
                decodedBuf = null;
            }
        }
        if (!decodedBuf || decodedBuf.length === 0) continue;
        totalBytes += decodedBuf.length;

        const chunkText = decodedBuf.toString('latin1');
        // Extraer literales PDF entre paréntesis (...) dentro de operadores de texto
        const litParts = [];
        const litRe = /\(([^()\\]{1,200}(?:\\.[^()\\]{0,200})*)\)/g;
        let m;
        while ((m = litRe.exec(chunkText)) !== null) {
            const unesc = m[1]
                .replace(/\\n/g, ' ')
                .replace(/\\r/g, ' ')
                .replace(/\\t/g, ' ')
                .replace(/\\([()\\])/g, '$1');
            if (/[\x20-\x7E\xA0-\xFF]/.test(unesc)) {
                litParts.push(unesc);
            }
        }
        if (litParts.length > 0) {
            collected.push(litParts.join(' '));
        }
    }

    const combined = collected.join(' ').replace(/\s+/g, ' ').trim();
    result.textSample = combined.slice(0, 12000);

    const dteParsed = extractCompactDteRef(combined);
    if (dteParsed) {
        result.dteControl = dteParsed.fullControl;
        result.dteShort = dteParsed.shortRef;
        result.hasDteSignal = true;
    }
    const uuid = extractDteUuid(combined);
    if (uuid) {
        result.dteUuid = uuid;
        result.hasDteSignal = true;
    }
    const pumaRef = extractPumaInternalRef(combined);
    if (pumaRef) {
        result.pumaRef = pumaRef;
        result.hasPumaSignal = true;
    }
    if (PUMA_SUPPLIER_RE.test(combined)) {
        result.hasPumaSignal = true;
    }

    const nitMatches = combined.match(/\b\d{4}-\d{6}-\d{3}-\d\b/g) || [];
    const nitPlainMatches = combined.match(/\b0614\d{10}\b/g) || [];
    result.nits = Array.from(new Set([...nitMatches, ...nitPlainMatches].map(digitsOnly))).slice(0, 6);

    const nrcMatches = combined.match(/\b\d{5,7}-\d\b/g) || [];
    result.nrcs = Array.from(new Set(nrcMatches.map(digitsOnly))).slice(0, 6);

    return result;
}

/**
 * Resuelve el registro exacto de web_rc_ubicaciones a partir de:
 * 1) Coincidencia en portal_pedidos (máxima precisión para Puma/Shell)
 * 2) Identidad del contribuyente receptor (evitando que direcciones del emisor secuestren otra empresa)
 *    - Si el contribuyente opera 1 sola empresa/estación (ej. ANDELSA), se asigna de forma unívoca
 *    - Si opera varias estaciones (ej. Inversiones Lil, Corina Mendez de Sosa), se busca Ship-To/dirección/concepto/PDF/archivo SOLO dentro de sus estaciones
 * 3) Estación / Ship-To / Dirección / Concepto / PDF / nombre de archivo (cuando no se identificó contribuyente)
 */
function resolveUbicacionFromDte({
    ubicaciones = [],
    portalPedidoMatch = null,
    estacionEntrega = '',
    receptorDireccion = '',
    receptorNombre = '',
    receptorNit = '',
    receptorNrc = '',
    concepto = '',
    observaciones = '',
    pdfTextSample = '',
    nombreOriginal = '',
    pdfNits = [],
    pdfNrcs = []
} = {}) {
    const list = Array.isArray(ubicaciones) ? ubicaciones : [];
    const findUbic = (targetKey) => {
        const keyNorm = normalizeText(targetKey);
        const rule = STATION_RESOLUTION_RULES.find((r) => normalizeText(r.ubicacionKey) === keyNorm);
        const match = list.find((u) => {
            const descNorm = normalizeText(u.descripcion || '');
            if (descNorm === keyNorm) return true;
            return rule ? rule.matchUbicacion(descNorm) : descNorm.includes(keyNorm);
        });
        return match ? { id: Number(match.id), descripcion: String(match.descripcion) } : null;
    };

    const searchRulesInBlobs = (blobs, allowedKeys = null) => {
        const allowedSet = Array.isArray(allowedKeys) && allowedKeys.length > 0
            ? new Set(allowedKeys.map((k) => normalizeText(k)))
            : null;
        const candidateRules = allowedSet
            ? STATION_RESOLUTION_RULES.filter((r) => allowedSet.has(normalizeText(r.ubicacionKey)))
            : STATION_RESOLUTION_RULES;

        for (const blob of blobs) {
            if (!blob.text) continue;
            for (const rule of candidateRules) {
                if (rule.directPatterns.some((re) => re.test(blob.text))) {
                    const matched = findUbic(rule.ubicacionKey);
                    if (matched) {
                        return { matched, label: blob.label };
                    }
                }
            }
        }
        return null;
    };

    // 1. Prioridad máxima: coincidencia exacta en portal_pedidos
    if (portalPedidoMatch) {
        const stCode = String(portalPedidoMatch.id_estacion || '').trim();
        const stName = normalizeText(portalPedidoMatch.estacion_nombre || '');
        const ruleByPortal = STATION_RESOLUTION_RULES.find(
            (r) => (stCode && r.portalCodes.includes(stCode)) || r.directPatterns.some((re) => re.test(stName))
        );
        if (ruleByPortal) {
            const matched = findUbic(ruleByPortal.ubicacionKey);
            if (matched) {
                return {
                    id_ubicacion: matched.id,
                    ubicacion: matched.descripcion,
                    reason: `Vinculado con Portal de Pedidos (#${portalPedidoMatch.numero_orden || portalPedidoMatch.factura_numero || 'Puma'} · ${portalPedidoMatch.estacion_nombre})`,
                    ambiguous: false,
                    alternatives: []
                };
            }
        }
    }

    const explicitDeliveryBlobs = [
        { label: 'estación/entrega en DTE', text: normalizeText(`${estacionEntrega} ${receptorDireccion}`) }
    ].filter((b) => Boolean(b.text));

    const allSearchBlobs = [
        ...explicitDeliveryBlobs,
        { label: 'detalle/concepto del DTE', text: normalizeText(`${concepto} ${observaciones}`) },
        { label: 'nombre del archivo', text: normalizeText(nombreOriginal) },
        { label: 'texto del PDF', text: normalizeText(pdfTextSample) }
    ].filter((b) => Boolean(b.text));

    // 2. Identificar contribuyente receptor (priorizando datos explícitos del receptor sobre NITs/NRCs crudos del PDF)
    const cleanRecName = normalizeText(receptorNombre);
    const recNit = digitsOnly(receptorNit);
    const recNrc = digitsOnly(receptorNrc);

    const findTaxpayer = (nitsSet, nrcsSet, nameStr) => {
        for (const tp of TAXPAYER_FALLBACK_RULES) {
            const hitNit = tp.nits.some((n) => nitsSet.has(n));
            const hitNrc = tp.nrcs.some((n) => nrcsSet.has(n));
            const hitName = Boolean(nameStr && tp.nameRe.test(nameStr));
            if (hitNit || hitNrc || hitName) return tp;
        }
        return null;
    };

    let matchedTaxpayer = findTaxpayer(
        new Set(recNit ? [recNit] : []),
        new Set(recNrc ? [recNrc] : []),
        cleanRecName
    );
    if (!matchedTaxpayer) {
        matchedTaxpayer = findTaxpayer(
            new Set((Array.isArray(pdfNits) ? pdfNits.map(digitsOnly) : []).filter(Boolean)),
            new Set((Array.isArray(pdfNrcs) ? pdfNrcs.map(digitsOnly) : []).filter(Boolean)),
            ''
        );
    }

    if (matchedTaxpayer) {
        // Si el contribuyente tiene una sola empresa/ubicación (ej. ANDELSA, Corina Sosa de Hernandez),
        // solo permitir override si estacionEntrega explícita nombra otra estación (nunca por dirección del emisor en pdfTextSample).
        if (!matchedTaxpayer.ambiguous) {
            const explicitOnly = searchRulesInBlobs(
                [{ label: 'estación/entrega en DTE', text: normalizeText(estacionEntrega) }].filter((b) => Boolean(b.text))
            );
            if (explicitOnly) {
                return {
                    id_ubicacion: explicitOnly.matched.id,
                    ubicacion: explicitOnly.matched.descripcion,
                    reason: `Detectado por ${explicitOnly.label} (${explicitOnly.matched.descripcion})`,
                    ambiguous: false,
                    alternatives: []
                };
            }
            const primary = findUbic(matchedTaxpayer.primaryUbicacion);
            if (primary) {
                return {
                    id_ubicacion: primary.id,
                    ubicacion: primary.descripcion,
                    reason: `Detectado por contribuyente ${matchedTaxpayer.label}`,
                    ambiguous: false,
                    alternatives: []
                };
            }
        } else {
            // Contribuyente con varias estaciones: desambiguar buscando SOLO entre sus estaciones propias
            const scopedHit = searchRulesInBlobs(allSearchBlobs, matchedTaxpayer.alternatives);
            if (scopedHit) {
                return {
                    id_ubicacion: scopedHit.matched.id,
                    ubicacion: scopedHit.matched.descripcion,
                    reason: `Detectado por ${scopedHit.label} (${scopedHit.matched.descripcion} · ${matchedTaxpayer.label})`,
                    ambiguous: false,
                    alternatives: []
                };
            }

            // Si estacionEntrega explícita menciona una estación específica no listada en el fallback, respetarla
            const explicitDeliveryHit = searchRulesInBlobs(
                [{ label: 'estación/entrega en DTE', text: normalizeText(estacionEntrega) }].filter((b) => Boolean(b.text))
            );
            if (explicitDeliveryHit) {
                return {
                    id_ubicacion: explicitDeliveryHit.matched.id,
                    ubicacion: explicitDeliveryHit.matched.descripcion,
                    reason: `Detectado por ${explicitDeliveryHit.label} (${explicitDeliveryHit.matched.descripcion})`,
                    ambiguous: false,
                    alternatives: []
                };
            }

            const primary = findUbic(matchedTaxpayer.primaryUbicacion);
            const alternatives = matchedTaxpayer.alternatives.map(findUbic).filter(Boolean);
            if (primary) {
                return {
                    id_ubicacion: primary.id,
                    ubicacion: primary.descripcion,
                    reason: `Contribuyente ${matchedTaxpayer.label} (opera varias estaciones; verifica si corresponde a ${primary.descripcion})`,
                    ambiguous: alternatives.length > 1,
                    alternatives
                };
            }
        }
    }

    // 3. Sin contribuyente identificado: buscar en todos los blobs disponibles
    const openHit = searchRulesInBlobs(allSearchBlobs);
    if (openHit) {
        return {
            id_ubicacion: openHit.matched.id,
            ubicacion: openHit.matched.descripcion,
            reason: `Detectado por ${openHit.label} (${openHit.matched.descripcion})`,
            ambiguous: false,
            alternatives: []
        };
    }

    return {
        id_ubicacion: null,
        ubicacion: null,
        reason: null,
        ambiguous: false,
        alternatives: []
    };
}

/**
 * Convierte un JSON oficial DTE del Ministerio de Hacienda de El Salvador (01, 03, 05, 06, 14, etc.)
 * en el objeto estructurado rawAnalysis de forma 100% determinista (<5 ms, $0 en IA, 0 errores OCR).
 */
function parseElSalvadorDteJson(jsonInput, nombreOriginal = '') {
    let doc = null;
    if (jsonInput && typeof jsonInput === 'object' && !Buffer.isBuffer(jsonInput)) {
        doc = jsonInput;
    } else {
        const rawText = Buffer.isBuffer(jsonInput)
            ? jsonInput.toString('utf8')
            : String(jsonInput || '');
        const cleanText = rawText.replace(/^\uFEFF/, '').trim();
        if (!cleanText || cleanText.length > 5 * 1024 * 1024) {
            throw new Error('El archivo JSON DTE está vacío o supera el tamaño permitido (5 MB).');
        }
        try {
            doc = JSON.parse(cleanText);
        } catch {
            throw new Error('El archivo JSON no tiene un formato válido.');
        }
    }

    if (!doc || typeof doc !== 'object') {
        throw new Error('Estructura JSON DTE inválida.');
    }

    // Soportar wrappers comunes (ej. { dteJson: {...} } o { documento: {...} } o JSON raíz MH)
    const root = (doc.identificacion && typeof doc.identificacion === 'object')
        ? doc
        : (doc.dteJson && typeof doc.dteJson === 'object' && doc.dteJson.identificacion)
            ? doc.dteJson
            : (doc.documento && typeof doc.documento === 'object' && doc.documento.identificacion)
                ? doc.documento
                : doc;

    const ident = root.identificacion || {};
    const emisor = root.emisor || {};
    const receptor = root.receptor || root.sujetoExcluido || {};
    const resumen = root.resumen || {};
    const extension = root.extension || {};
    const apendice = Array.isArray(root.apendice) ? root.apendice : [];
    const cuerpo = Array.isArray(root.cuerpoDocumento) ? root.cuerpoDocumento : [];

    if (!ident.numeroControl && !ident.codigoGeneracion && !emisor.nombre && !resumen.totalPagar && !resumen.montoTotalOperacion) {
        throw new Error('El JSON proporcionado no corresponde a un Documento Tributario Electrónico (DTE) de Hacienda El Salvador.');
    }

    const tipoDte = String(ident.tipoDte || '').padStart(2, '0').slice(-2);
    const tipoDocLabels = {
        '01': 'Factura / DTE',
        '03': 'Comprobante de Crédito Fiscal',
        '04': 'Nota de Remisión',
        '05': 'Nota de Crédito',
        '06': 'Nota de Débito',
        '07': 'Comprobante de Retención',
        '11': 'Factura de Exportación',
        '14': 'Factura de Sujeto Excluido'
    };

    const pickNum = (...vals) => {
        for (const v of vals) {
            const n = Number(v);
            if (Number.isFinite(n) && n > 0) return Math.round(n * 100) / 100;
        }
        return null;
    };

    const montoUsd = pickNum(
        resumen.totalPagar,
        resumen.montoTotalOperacion,
        resumen.totalGravada,
        resumen.subTotalVentas,
        resumen.totalCompra
    );

    const emisorNombre = String(emisor.nombre || emisor.nombreComercial || '').trim();
    const receptorNombre = String(receptor.nombre || receptor.nombreComercial || '').trim();
    const receptorNit = String(receptor.nit || receptor.numDocumento || '').trim();
    const receptorNrc = String(receptor.nrc || '').trim();
    const receptorDir = typeof receptor.direccion === 'string'
        ? receptor.direccion.trim()
        : String(receptor.direccion?.complemento || '').trim();

    // Extraer plazo en días desde resumen.pagos (estándar MH: 01=Días, 02=Meses, 03=Años)
    let plazoDias = null;
    const condOp = Number(resumen.condicionOperacion || 0);
    const pagosArr = Array.isArray(resumen.pagos) ? resumen.pagos : [];
    for (const p of pagosArr) {
        const periodo = Number.parseInt(String(p?.periodo ?? ''), 10);
        const plazoCode = String(p?.plazo || '').trim();
        if (Number.isInteger(periodo) && periodo > 0) {
            if (plazoCode === '01') plazoDias = periodo;
            else if (plazoCode === '02') plazoDias = periodo * 30;
            else if (plazoCode === '03') plazoDias = periodo * 365;
            else if (!plazoCode && condOp === 2) plazoDias = periodo;
            if (plazoDias) break;
        }
    }
    if (plazoDias === null && condOp === 1) {
        plazoDias = 0; // Contado explícito
    }

    // Extraer pistas valiosas de apendice, extension y documentosRelacionados (RAS/PUM/SAL, estación entrega, vencimiento, orden)
    let referenciaInterna = null;
    let numeroOrden = null;
    let estacionEntrega = '';
    let fechaVencimiento = '';
    const extraNotes = [];

    const scanKv = (campo, etiqueta, valor) => {
        const val = String(valor ?? '').trim();
        if (!val) return;
        const keyNorm = normalizeText(`${campo || ''} ${etiqueta || ''}`);
        const pumaRefHit = extractPumaInternalRef(val);
        if (pumaRefHit && !referenciaInterna) referenciaInterna = pumaRefHit;

        if (!fechaVencimiento && /VENCIM|DUE\s*DATE|FECHA\s*LIMITE|PAGO\s*LIMITE|EXPI/.test(keyNorm)) {
            fechaVencimiento = val;
        }
        if (!numeroOrden && /\b(ORDEN|PEDIDO|ORDER|PO\b|OC\b)/.test(keyNorm)) {
            const ordMatch = val.match(/\b(\d{5,12})\b/);
            if (ordMatch) numeroOrden = ordMatch[1];
        }
        if (/(ESTACION|SUCURSAL|ENTREGA|SHIP|DESTINO|PUNTO|PLANTA|DIRECCION\s*DE\s*ENTREGA|CLIENTE\s*ENTREGA)/.test(keyNorm)) {
            estacionEntrega = `${estacionEntrega} ${val}`.trim();
        }
        if (/(REFERENCIA|FACTURA\s*INTERNA|DOC\s*INTERNO|OBSERVA|COMENT)/.test(keyNorm)) {
            extraNotes.push(val);
        }
    };

    for (const item of apendice) {
        if (item && typeof item === 'object') {
            scanKv(item.campo, item.etiqueta, item.valor);
        }
    }
    if (extension && typeof extension === 'object') {
        scanKv('extension_obs', 'observaciones', extension.observaciones);
        scanKv('extension_nombRecibe', 'entrega', extension.nombRecibe);
        scanKv('extension_placa', 'placa', extension.placaVehiculo);
    }
    if (receptor.nombreComercial && normalizeText(receptor.nombreComercial) !== normalizeText(receptorNombre)) {
        estacionEntrega = `${estacionEntrega} ${receptor.nombreComercial}`.trim();
    }

    // Construir resumen de líneas del cuerpoDocumento
    const descList = [];
    for (const line of cuerpo.slice(0, 8)) {
        const d = String(line?.descripcion || '').replace(/\s+/g, ' ').trim();
        if (d) {
            if (!referenciaInterna) {
                const hit = extractPumaInternalRef(d);
                if (hit) referenciaInterna = hit;
            }
            descList.push(d);
        }
    }
    const productosResumen = descList.join(' · ').slice(0, 220);

    // Concepto conciso para DTE general (primer ítem significativo)
    const firstItemDesc = descList[0] ? descList[0].slice(0, 120) : '';
    const observaciones = [
        ...extraNotes,
        condOp === 1 ? 'CONTADO' : (condOp === 2 ? `CRÉDITO${plazoDias ? ` ${plazoDias} DÍAS` : ''}` : '')
    ].filter(Boolean).join(' · ').slice(0, 200);

    return {
        es_factura_dte: true,
        fuente_extraccion: 'dte_json_mh',
        tipo_dte_codigo: tipoDte,
        tipo_documento: tipoDocLabels[tipoDte] || 'Factura / DTE',
        metodo_pago: tipoDte === '05' ? 'NOTA_CREDITO' : (tipoDte === '04' ? 'REMISION' : 'TRANSFERENCIA'),
        monto_usd: montoUsd,
        fecha: String(ident.fecEmi || '').trim(),
        fecha_emision: String(ident.fecEmi || '').trim(),
        fecha_vencimiento: fechaVencimiento,
        plazo_dias: plazoDias,
        emisor_nombre: emisorNombre,
        receptor_nombre: receptorNombre,
        receptor_nit: receptorNit,
        receptor_nrc: receptorNrc,
        receptor_direccion: receptorDir,
        estacion_entrega: estacionEntrega.slice(0, 120),
        numero_control_dte: String(ident.numeroControl || '').trim(),
        codigo_generacion_dte: String(ident.codigoGeneracion || '').trim() || extractDteUuid(nombreOriginal) || '',
        referencia_interna: referenciaInterna || '',
        numero_orden: numeroOrden || '',
        productos_resumen: productosResumen,
        beneficiario: emisorNombre,
        pagador: receptorNombre,
        referencia: String(ident.numeroControl || referenciaInterna || ident.codigoGeneracion || '').trim(),
        concepto: firstItemDesc || productosResumen,
        confianza: 'alta',
        observaciones
    };
}

/**
 * Aplica todas las reglas deterministas de negocio SIPE (Puma Energy, Shell, DTEs generales)
 * sobre la extracción IA (o JSON DTE oficial MH) + pistas del PDF + Portal Pedidos + catálogo de ubicaciones y conceptos.
 */
function enrichDteAnalysis({
    rawAnalysis = {},
    baseMatched = {},
    pdfHints = null,
    nombreOriginal = '',
    ubicaciones = [],
    portalPedidoMatch = null,
    catalogoConceptos = [],
    posiblesDuplicados = [],
    sanitizeIsoDate
} = {}) {
    const safeIso = typeof sanitizeIsoDate === 'function'
        ? sanitizeIsoDate
        : (v) => {
            const m = String(v || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
            return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
        };

    const cleanStr = (v, max = 160) => String(v || '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

    const rawEmisor = cleanStr(rawAnalysis.emisor_nombre || rawAnalysis.proveedor || rawAnalysis.beneficiario, 140);
    const rawReceptor = cleanStr(rawAnalysis.receptor_nombre || rawAnalysis.cliente || rawAnalysis.pagador, 140);
    const receptorNit = cleanStr(rawAnalysis.receptor_nit, 30);
    const receptorNrc = cleanStr(rawAnalysis.receptor_nrc, 25);
    const receptorDireccion = cleanStr(rawAnalysis.receptor_direccion || rawAnalysis.direccion_entrega, 220);
    const estacionEntrega = cleanStr(rawAnalysis.estacion_entrega || rawAnalysis.sucursal_entrega || rawAnalysis.ship_to, 120);
    const productosResumen = cleanStr(rawAnalysis.productos_resumen || rawAnalysis.concepto, 220);
    const numeroOrden = cleanStr(rawAnalysis.numero_orden || portalPedidoMatch?.numero_orden, 40);
    const tipoDteCodigo = cleanStr(rawAnalysis.tipo_dte_codigo, 10);

    // Extraer y consolidar Número de Control DTE + Referencia interna (RAS/PUM/SAL)
    const refSources = [
        rawAnalysis.numero_control_dte,
        rawAnalysis.referencia,
        rawAnalysis.numero_documento,
        baseMatched.referencia_doc,
        pdfHints?.dteControl,
        pdfHints?.dteShort,
        nombreOriginal
    ].filter(Boolean).join(' ');

    const dteParsed = extractCompactDteRef(refSources);
    const dteControlCompleto = dteParsed?.fullControl || pdfHints?.dteControl || cleanStr(rawAnalysis.numero_control_dte, 60) || null;
    const dteCorto = dteParsed?.shortRef || pdfHints?.dteShort || null;
    const codigoGeneracion = extractDteUuid(rawAnalysis.codigo_generacion_dte || '') || pdfHints?.dteUuid || extractDteUuid(nombreOriginal) || null;

    const internalRefSources = [
        rawAnalysis.referencia_interna,
        rawAnalysis.referencia,
        rawAnalysis.numero_documento,
        baseMatched.referencia_doc,
        portalPedidoMatch?.factura_numero,
        pdfHints?.pumaRef,
        nombreOriginal
    ].filter(Boolean).join(' ');
    const referenciaInterna = extractPumaInternalRef(internalRefSources)
        || (cleanStr(rawAnalysis.referencia_interna, 40) || null);

    // Determinar si el documento es una factura/DTE vs un comprobante de transferencia bancaria
    const tipoDocNorm = normalizeText(`${rawAnalysis.tipo_documento || ''} ${baseMatched.tipo_documento || ''}`);
    const isExplicitDteDoc = rawAnalysis.es_factura_dte === true
        || /\b(FACTURA|DTE|CREDITO\s+FISCAL|CCF|SUJETO\s+EXCLUIDO|COMPROBANTE\s+DE\s+CREDITO\s+FISCAL|NOTA\s+DE\s+CREDITO\s+ELECTRONICA)\b/.test(tipoDocNorm);
    const isBankTransferReceipt = !isExplicitDteDoc
        && /\b(TRANSFERENCIA|TRANSFER365|CHEQUE|VOUCHER|DEPOSITO|REMESA|NOTA\s+DE\s+CARGO|RECIBO\s+EFECTIVO|TARJETA)\b/.test(tipoDocNorm);

    const esFacturaDte = !isBankTransferReceipt && Boolean(
        isExplicitDteDoc
        || dteControlCompleto
        || codigoGeneracion
        || (pdfHints?.hasDteSignal && !isBankTransferReceipt)
    );

    // Si es un DTE y la IA colocó nuestro propio contribuyente en beneficiario sin emisor_nombre, reasignarlo al receptor
    const receptorNombre = rawReceptor || (esFacturaDte && isOwnTaxpayerName(rawAnalysis.beneficiario) ? cleanStr(rawAnalysis.beneficiario, 140) : '');
    const emisorNombre = (esFacturaDte && !rawAnalysis.emisor_nombre && isOwnTaxpayerName(rawEmisor)) ? '' : rawEmisor;

    const combinedSignalText = normalizeText([
        emisorNombre,
        rawAnalysis.beneficiario,
        productosResumen,
        rawAnalysis.concepto,
        rawAnalysis.observaciones,
        referenciaInterna,
        nombreOriginal,
        pdfHints?.textSample
    ].filter(Boolean).join(' '));

    const rawTipoDte = String(tipoDteCodigo || dteParsed?.tipoDte || '').trim();
    const resolvedTipoDte = rawTipoDte ? rawTipoDte.padStart(2, '0').slice(-2) : '';
    const hasExplicitNonCreditDteCode = Boolean(
        resolvedTipoDte && ['01', '03', '04', '06', '07', '11', '14'].includes(resolvedTipoDte)
    );
    const isExplicitNonCreditDocType = Boolean(
        /\b(COMPROBANTE\s+DE\s+CREDITO\s+FISCAL|CREDITO\s+FISCAL|CCF|FACTURA\s+DE\s+CONSUMIDOR|FACTURA\s+DE\s+EXPORTACION|FACTURA\s+DE\s+SUJETO\s+EXCLUIDO|NOTA\s+DE\s+DEBITO)\b/i.test(tipoDocNorm)
        && !/\bNOTA\s+DE\s+CREDITO\b/i.test(tipoDocNorm)
    );

    // Regla oficial Hacienda El Salvador:
    // - DTE-05 siempre es Nota de Crédito.
    // - DTE-01 / DTE-03 (CCF) / DTE-06 / DTE-14 son documentos por pagar, NUNCA Nota de Crédito
    //   (Puma también usa prefijo SAL- para facturas de ventas generales como Carritos Promocionales o lubricantes).
    // - Solo cuando NO hay código DTE de factura/CCF explícito se evalúa CREDIT_NOTE_RE / metodo_pago.
    const esNotaCredito = resolvedTipoDte === '05'
        ? true
        : (hasExplicitNonCreditDteCode || isExplicitNonCreditDocType)
            ? false
            : Boolean(baseMatched.metodo_pago === 'NOTA_CREDITO' || CREDIT_NOTE_RE.test(combinedSignalText));

    const isPumaSupplier = Boolean(
        PUMA_SUPPLIER_RE.test(normalizeText(emisorNombre || rawAnalysis.beneficiario || ''))
        || pdfHints?.hasPumaSignal
        || Boolean(extractPumaInternalRef(internalRefSources))
        || Boolean(portalPedidoMatch)
    );

    const isFuelSupplier = Boolean(
        isPumaSupplier
        || FUEL_SUPPLIER_RE.test(normalizeText(emisorNombre || rawAnalysis.beneficiario || ''))
    );

    const hasFuelProductSignal = FUEL_PRODUCT_RE.test(combinedSignalText);
    const hasNonFuelProductSignal = NON_FUEL_PUMA_PRODUCT_RE.test(combinedSignalText);
    const isRasFuelRef = /^RAS-/i.test(String(referenciaInterna || ''));

    const isFranchiseDte = Boolean(esFacturaDte && isFuelSupplier && !esNotaCredito && FRANCHISE_RE.test(combinedSignalText));
    const isFuelOrderDte = Boolean(
        esFacturaDte
        && isFuelSupplier
        && !esNotaCredito
        && !isFranchiseDte
        && (
            Boolean(portalPedidoMatch)
            || hasFuelProductSignal
            || (isRasFuelRef && !hasNonFuelProductSignal)
        )
    );

    // Fechas: emisión vs vencimiento (respetando plazo_dias y regla Puma 5d / 15d)
    const fechaEmision = safeIso(rawAnalysis.fecha_emision)
        || (portalPedidoMatch?.factura_fecha_emision ? safeIso(String(portalPedidoMatch.factura_fecha_emision).slice(0, 10)) : null)
        || (esFacturaDte ? safeIso(rawAnalysis.fecha) : null)
        || baseMatched.fecha_pago
        || null;

    let plazoDias = Number.parseInt(String(rawAnalysis.plazo_dias ?? ''), 10);
    if (!Number.isInteger(plazoDias) || plazoDias < 0 || plazoDias > 365) {
        const plazoTextMatch = combinedSignalText.match(/\b(?:CREDITO|PLAZO|NETO|NET|VENCE\s+EN)\s*(?:DE\s+)?(\d{1,3})\s*(?:DIAS?|DAYS?)\b/i);
        plazoDias = plazoTextMatch ? Number.parseInt(plazoTextMatch[1], 10) : null;
    }

    let fechaVencimiento = safeIso(rawAnalysis.fecha_vencimiento);
    let vencimientoFuente = fechaVencimiento ? 'documento' : null;

    // Validar que fecha_vencimiento del documento no sea anterior a fecha_emision (error OCR)
    if (fechaVencimiento && fechaEmision && fechaVencimiento < fechaEmision) {
        fechaVencimiento = null;
        vencimientoFuente = null;
    }

    // Si Gemini copió fecha_emision en fecha_vencimiento en un documento a crédito (Puma/franquicia/plazo>0/portal)
    // y el documento no dice explícitamente CONTADO, descartar la copia para resolver el vencimiento real.
    const isExplicitCashTerm = /\b(CONTADO|PAGO\s+INMEDIATO|AL\s+CONTADO|CASH)\b/i.test(combinedSignalText) || plazoDias === 0;
    if (
        fechaVencimiento
        && fechaEmision
        && fechaVencimiento === fechaEmision
        && !isExplicitCashTerm
        && (
            (isFuelOrderDte && isPumaSupplier)
            || (isFranchiseDte && isPumaSupplier)
            || (Number.isInteger(plazoDias) && plazoDias > 0)
            || Boolean(portalPedidoMatch?.factura_fecha_vencimiento && String(portalPedidoMatch.factura_fecha_vencimiento).slice(0, 10) > fechaEmision)
        )
    ) {
        fechaVencimiento = null;
        vencimientoFuente = null;
    }

    if (!fechaVencimiento && portalPedidoMatch?.factura_fecha_vencimiento) {
        const portalDue = safeIso(String(portalPedidoMatch.factura_fecha_vencimiento).slice(0, 10));
        if (portalDue && (!fechaEmision || portalDue >= fechaEmision)) {
            fechaVencimiento = portalDue;
            vencimientoFuente = 'portal_pedidos';
        }
    }

    if (!fechaVencimiento && fechaEmision && Number.isInteger(plazoDias) && plazoDias > 0) {
        fechaVencimiento = addDaysToIsoDate(fechaEmision, plazoDias);
        vencimientoFuente = 'plazo_dias';
    }

    if (!fechaVencimiento && fechaEmision && isFuelOrderDte && isPumaSupplier) {
        fechaVencimiento = addDaysToIsoDate(fechaEmision, 5);
        plazoDias = plazoDias || 5;
        vencimientoFuente = 'regla_puma_5d';
    } else if (!fechaVencimiento && fechaEmision && isFranchiseDte && isPumaSupplier) {
        fechaVencimiento = addDaysToIsoDate(fechaEmision, 15);
        plazoDias = plazoDias || 15;
        vencimientoFuente = 'regla_puma_15d';
    }

    if (!fechaVencimiento) {
        fechaVencimiento = fechaEmision || baseMatched.fecha_pago || null;
        vencimientoFuente = fechaVencimiento ? 'fecha_emision' : null;
    }

    // Descripción estandarizada (máximo 30 caracteres para web_rc_recordatorios.descripcion)
    const emisionDMY = formatIsoToDMY(fechaEmision);
    let descripcionSugerida = '';
    const descripcionOpciones = [];
    const pushDescOpt = (val) => {
        const clean = String(val || '').replace(/\s+/g, ' ').trim().slice(0, 30);
        if (clean && !isOwnTaxpayerName(clean) && !descripcionOpciones.some((x) => normalizeText(x) === normalizeText(clean))) {
            descripcionOpciones.push(clean);
        }
    };

    if (isFuelOrderDte) {
        descripcionSugerida = emisionDMY ? `PEDIDO ${emisionDMY}` : 'PEDIDO COMBUSTIBLE';
        pushDescOpt(descripcionSugerida);
        if (emisionDMY && /FLETE|TRANSPORTE/i.test(combinedSignalText)) {
            pushDescOpt(`FLETE ${emisionDMY}`);
        }
    } else if (isFranchiseDte) {
        descripcionSugerida = emisionDMY ? `FRANQUICIA ${emisionDMY}` : 'PAGO DE FRANQUICIA';
        pushDescOpt(descripcionSugerida);
        pushDescOpt('PAGO DE FRANQUICIA');
    } else if (esNotaCredito && isFuelSupplier) {
        descripcionSugerida = emisionDMY ? `NC PUMA ${emisionDMY}` : 'NC PUMA SALDO A FAVOR';
        pushDescOpt(descripcionSugerida);
    } else if (esNotaCredito) {
        const cleanVendorNc = cleanCompanyLegalSuffix(emisorNombre).toUpperCase().slice(0, 26);
        descripcionSugerida = cleanVendorNc && !isOwnTaxpayerName(cleanVendorNc)
            ? `NC ${cleanVendorNc}`.slice(0, 30)
            : (emisionDMY ? `NOTA CREDITO ${emisionDMY}` : 'NOTA DE CREDITO');
        pushDescOpt(descripcionSugerida);
    } else if (esFacturaDte) {
        // DTE general (no combustible): evitar poner el nombre de nuestro contribuyente; usar proveedor o concepto limpio
        const cleanVendor = cleanCompanyLegalSuffix(emisorNombre);
        const cleanConcept = cleanStr(rawAnalysis.concepto || productosResumen, 30).toUpperCase();
        const vendorUpper = cleanVendor ? cleanVendor.toUpperCase().slice(0, 30) : '';
        const isGenericDteConcept = /^(FACTURA|DTE\b|CCF\b|COMPROBANTE\s+DE\s+CREDITO|CREDITO\s+FISCAL|VENTA\s+DE\s+BIENES|PAGO\s+DE\s+FACTURA|CONSUMO\s+GENERAL)/i.test(cleanConcept);

        // Buscar coincidencia en catalogo_conceptos por palabras clave
        const catalogMatches = [];
        if (Array.isArray(catalogoConceptos) && catalogoConceptos.length > 0) {
            const haystack = normalizeText(`${emisorNombre} ${productosResumen} ${rawAnalysis.concepto || ''}`);
            for (const c of catalogoConceptos) {
                const desc = String(c.descripcion || '').trim();
                if (!desc || desc.length > 30) continue;
                const tokens = normalizeText(desc).split(/\s+/).filter((t) => t.length >= 4 && !['PAGO', 'COMPRA', 'SERVICIO', 'VENTA'].includes(t));
                if (tokens.length > 0 && tokens.every((tk) => haystack.includes(tk))) {
                    catalogMatches.push(desc.toUpperCase());
                }
            }
        }

        if (cleanConcept && !isOwnTaxpayerName(cleanConcept) && cleanConcept.length >= 4 && !isGenericDteConcept) {
            descripcionSugerida = cleanConcept;
        } else if (vendorUpper && !isOwnTaxpayerName(vendorUpper)) {
            descripcionSugerida = vendorUpper;
        } else if (catalogMatches.length > 0) {
            descripcionSugerida = catalogMatches[0];
        }

        pushDescOpt(descripcionSugerida);
        pushDescOpt(vendorUpper);
        if (!isGenericDteConcept) pushDescOpt(cleanConcept);
        catalogMatches.slice(0, 2).forEach(pushDescOpt);
    } else {
        // Comprobante de pago (transferencia / cheque / recibo)
        const nonOwnBenef = baseMatched.beneficiario && !isOwnTaxpayerName(baseMatched.beneficiario)
            ? cleanCompanyLegalSuffix(baseMatched.beneficiario).toUpperCase().slice(0, 30)
            : '';
        descripcionSugerida = nonOwnBenef || cleanStr(baseMatched.concepto || '', 30);
        pushDescOpt(descripcionSugerida);
        pushDescOpt(cleanStr(baseMatched.concepto || '', 30));
    }

    // Observación / Referencia estandarizada (máx 50 chars para web_rc_recordatorios.forma_pago)
    const observacionOpciones = [];
    const pushObsOpt = (val) => {
        const clean = String(val || '').replace(/\s+/g, ' ').trim().slice(0, 50);
        if (clean && !observacionOpciones.some((x) => normalizeText(x) === normalizeText(clean))) {
            observacionOpciones.push(clean);
        }
    };

    let observacionSugerida = null;
    if (esFacturaDte) {
        if (dteCorto && referenciaInterna && normalizeText(dteCorto) !== normalizeText(referenciaInterna)) {
            // Formato consistente siempre: DTE#<correlativo> primero + RAS/PUM segundo
            observacionSugerida = `${dteCorto} · ${referenciaInterna}`.slice(0, 50);
            pushObsOpt(observacionSugerida);
            pushObsOpt(dteCorto);
            pushObsOpt(referenciaInterna);
        } else if (dteCorto) {
            observacionSugerida = dteCorto;
            pushObsOpt(dteCorto);
        } else if (referenciaInterna) {
            observacionSugerida = referenciaInterna;
            pushObsOpt(referenciaInterna);
        } else if (baseMatched.referencia_doc) {
            observacionSugerida = String(baseMatched.referencia_doc).trim().slice(0, 50);
            pushObsOpt(observacionSugerida);
        }
    } else {
        // Comprobante bancario / transferencia: priorizar referencia bancaria y ofrecer DTE# como chip opcional si venía en el concepto
        if (baseMatched.referencia_doc) {
            observacionSugerida = String(baseMatched.referencia_doc).trim().slice(0, 50);
            pushObsOpt(observacionSugerida);
        }
        if (dteCorto) {
            if (!observacionSugerida) observacionSugerida = dteCorto;
            pushObsOpt(dteCorto);
        }
        if (referenciaInterna) {
            if (!observacionSugerida) observacionSugerida = referenciaInterna;
            pushObsOpt(referenciaInterna);
        }
    }

    // Resolver estación / ubicación en web_rc_ubicaciones
    const ubicacionRes = resolveUbicacionFromDte({
        ubicaciones,
        portalPedidoMatch,
        estacionEntrega,
        receptorDireccion,
        receptorNombre,
        receptorNit,
        receptorNrc,
        concepto: `${rawAnalysis.concepto || ''} ${productosResumen}`,
        observaciones: rawAnalysis.observaciones || '',
        pdfTextSample: pdfHints?.textSample || '',
        nombreOriginal,
        pdfNits: pdfHints?.nits || [],
        pdfNrcs: pdfHints?.nrcs || []
    });

    // Categoría de documento para badges en UI
    let categoriaDocumento = 'COMPROBANTE_PAGO';
    if (esNotaCredito) categoriaDocumento = 'NOTA_CREDITO';
    else if (isFuelOrderDte) categoriaDocumento = 'PEDIDO_COMBUSTIBLE';
    else if (isFranchiseDte) categoriaDocumento = 'FRANQUICIA';
    else if (esFacturaDte) categoriaDocumento = 'FACTURA_DTE';

    // Nota breve sugerida para el archivo PDF adjunto
    let notaComprobanteSugerida = null;
    if (esFacturaDte) {
        const compNotaParts = [];
        if (dteCorto) compNotaParts.push(dteCorto);
        if (referenciaInterna) compNotaParts.push(referenciaInterna);
        if (emisorNombre && !isOwnTaxpayerName(emisorNombre)) {
            compNotaParts.push(cleanCompanyLegalSuffix(emisorNombre).slice(0, 45));
        }
        notaComprobanteSugerida = compNotaParts.join(' · ').slice(0, 200) || null;
    } else {
        notaComprobanteSugerida = (baseMatched.notas_sugeridas || baseMatched.concepto || '').trim().slice(0, 200) || null;
    }

    // Para facturas/DTE sin banco emisor de pago, evitar mostrar el contribuyente receptor como "beneficiario"
    const cleanBeneficiario = (esFacturaDte && emisorNombre && !isOwnTaxpayerName(emisorNombre))
        ? emisorNombre
        : (baseMatched.beneficiario || emisorNombre || null);

    // En DTEs, referencia_doc estandarizada a DTE#<num>; en transferencias bancarias preservar la referencia bancaria
    const cleanRefDoc = esFacturaDte
        ? (dteCorto || referenciaInterna || baseMatched.referencia_doc || null)
        : (baseMatched.referencia_doc || dteCorto || referenciaInterna || null);

    // Congruencia de método de pago y cuentas bancarias:
    // - En Notas de Crédito / Saldo a Favor siempre forzar NOTA_CREDITO sin cuenta bancaria ni tarjeta.
    // - En Facturas/CCF impagas nunca clasificar como TARJETA_CREDITO por "Crédito Fiscal" ni como NOTA_CREDITO si es DTE-01/03.
    const rawMetodoNorm = (esFacturaDte && !esNotaCredito && (
        (baseMatched.metodo_pago === 'TARJETA_CREDITO' && !rawAnalysis.tarjeta_ultimos4)
        || baseMatched.metodo_pago === 'NOTA_CREDITO'
    ))
        ? 'TRANSFERENCIA'
        : baseMatched.metodo_pago;
    const finalMetodoPago = esNotaCredito ? 'NOTA_CREDITO' : rawMetodoNorm;
    const clearBankFields = esFacturaDte || esNotaCredito;
    const finalFechaPago = baseMatched.fecha_pago || (esNotaCredito || esFacturaDte ? fechaEmision : null) || null;
    const finalNotasSugeridas = esFacturaDte && !esNotaCredito
        ? (notaComprobanteSugerida || (cleanBeneficiario ? `Factura de ${cleanBeneficiario}` : baseMatched.notas_sugeridas))
        : baseMatched.notas_sugeridas;

    return {
        ...baseMatched,
        metodo_pago: finalMetodoPago,
        fecha_pago: finalFechaPago,
        cuenta_bancaria_id: clearBankFields ? null : baseMatched.cuenta_bancaria_id,
        cuenta_label: clearBankFields ? null : baseMatched.cuenta_label,
        cuenta_match_reason: clearBankFields ? null : baseMatched.cuenta_match_reason,
        tarjeta_ref: clearBankFields ? null : baseMatched.tarjeta_ref,
        notas_sugeridas: finalNotasSugeridas || null,
        beneficiario: cleanBeneficiario,
        referencia_doc: cleanRefDoc,
        es_factura_dte: esFacturaDte,
        es_nota_credito: esNotaCredito,
        es_proveedor_combustible: isFuelSupplier,
        categoria_documento: categoriaDocumento,
        emisor_nombre: emisorNombre || null,
        receptor_nombre: receptorNombre || null,
        receptor_nit: receptorNit || null,
        receptor_nrc: receptorNrc || null,
        receptor_direccion: receptorDireccion || null,
        estacion_entrega: estacionEntrega || null,
        fecha_emision: fechaEmision,
        fecha_vencimiento: fechaVencimiento,
        plazo_dias: Number.isInteger(plazoDias) && plazoDias > 0 ? plazoDias : null,
        vencimiento_fuente: vencimientoFuente,
        numero_control_dte: dteControlCompleto,
        dte_corto: dteCorto,
        codigo_generacion_dte: codigoGeneracion,
        referencia_interna: referenciaInterna,
        numero_orden: numeroOrden || null,
        productos_resumen: productosResumen || null,
        descripcion_sugerida: descripcionSugerida || null,
        descripcion_opciones: descripcionOpciones.slice(0, 4),
        observacion_sugerida: observacionSugerida,
        observacion_opciones: observacionOpciones.slice(0, 4),
        id_ubicacion_sugerida: ubicacionRes.id_ubicacion,
        ubicacion_sugerida: ubicacionRes.ubicacion,
        ubicacion_match_reason: ubicacionRes.reason,
        ubicacion_ambigua: ubicacionRes.ambiguous,
        ubicacion_alternativas: ubicacionRes.alternatives,
        nota_comprobante_sugerida: notaComprobanteSugerida,
        fuente_extraccion: rawAnalysis.fuente_extraccion || 'gemini_vision',
        portal_pedido_match: portalPedidoMatch || null,
        posibles_duplicados: Array.isArray(posiblesDuplicados) ? posiblesDuplicados : []
    };
}

module.exports = {
    extractCompactDteRef,
    extractPumaInternalRef,
    extractDteUuid,
    extractPdfTextHints,
    parseElSalvadorDteJson,
    formatIsoToDMY,
    addDaysToIsoDate,
    isOwnTaxpayerName,
    cleanCompanyLegalSuffix,
    resolveUbicacionFromDte,
    enrichDteAnalysis
};

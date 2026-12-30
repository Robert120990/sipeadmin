const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const {
    PAYMENT_METHODS,
    normalizeMetodoPago,
    normalizeTipoOperacion,
    computePaymentBalance,
    buildLegacyFormaPagoSummary,
    extractDescriptionKeywords,
    matchHistoricalFormaPago,
    parseReceiptDataUrl,
    readSavedReceiptAsBuffer,
    saveReceiptBase64,
    deleteReceiptFile,
    sanitizeIsoDate,
    matchExtractedReceiptToCatalog,
    findPortalPedidoForDte,
    findPossibleDuplicateRecordatorios,
    analyzePaymentReceiptWithAI,
    PAGOS_UPLOADS_DIR
} = require('../services/recordatoriosPagosService');
const {
    extractCompactDteRef,
    extractPumaInternalRef,
    extractPdfTextHints,
    parseElSalvadorDteJson,
    isOwnTaxpayerName,
    enrichDteAnalysis
} = require('../utils/dteDocumentAnalyzer');

describe('Control de Pagos Avanzado: Abonos Parciales, Sugerencias Inteligentes y Comprobantes', () => {
    describe('1. Catálogo y Normalización de Métodos de Pago y Tipo de Operación', () => {
        it('debe incluir todos los tipos de pago requeridos (Transferencia, Tarjeta, Efectivo, NC, Remisión, Cheque, etc.)', () => {
            const ids = PAYMENT_METHODS.map(m => m.id);
            for (const reqId of [
                'TRANSFERENCIA', 'CHEQUE', 'TARJETA_CREDITO', 'TARJETA_DEBITO',
                'EFECTIVO', 'NOTA_CREDITO', 'REMISION', 'DEBITO_AUTOMATICO', 'DEPOSITO', 'COMPENSACION'
            ]) {
                assert.ok(ids.includes(reqId), `Falta el método de pago ${reqId}`);
            }
        });

        it('debe normalizar variantes en español hacia los códigos oficiales', () => {
            assert.equal(normalizeMetodoPago('Tarjeta de Crédito'), 'TARJETA_CREDITO');
            assert.equal(normalizeMetodoPago('TC DAVI #8833'), 'TARJETA_CREDITO');
            assert.equal(normalizeMetodoPago('Tarjeta de Débito'), 'TARJETA_DEBITO');
            assert.equal(normalizeMetodoPago('Nota de Crédito'), 'NOTA_CREDITO');
            assert.equal(normalizeMetodoPago('Remisión'), 'REMISION');
            assert.equal(normalizeMetodoPago('Caja Chica Efectivo'), 'EFECTIVO');
            assert.equal(normalizeMetodoPago('Cheque #402'), 'CHEQUE');
        });

        it('debe usar CXP por defecto y aceptar CXC y GASTO', () => {
            assert.equal(normalizeTipoOperacion(''), 'CXP');
            assert.equal(normalizeTipoOperacion('cxc'), 'CXC');
            assert.equal(normalizeTipoOperacion('GASTO'), 'GASTO');
            assert.equal(normalizeTipoOperacion('DESCONOCIDO'), 'CXP');
        });
    });

    describe('2. Cálculo de Saldos Parciales y Múltiples Abonos', () => {
        it('debe mantener PENDIENTE y legacy P cuando un trabajo lleva 50% de anticipo', () => {
            const bal = computePaymentBalance(1000, [
                { monto: 500, fecha_pago: '2026-11-20', metodo_pago: 'TRANSFERENCIA' }
            ], 'P');

            assert.equal(bal.monto_total, 1000);
            assert.equal(bal.monto_pagado, 500);
            assert.equal(bal.saldo_pendiente, 500);
            assert.equal(bal.porcentaje_pagado, 50);
            assert.equal(bal.estado_pago, 'PARCIAL');
            assert.equal(bal.legacy_estado, 'P');
            assert.equal(bal.abonos_count, 1);
        });

        it('debe pasar a CANCELADO y legacy C al completar 100% con múltiples abonos combinados', () => {
            const bal = computePaymentBalance(1250.50, [
                { monto: 500.00, fecha_pago: '2026-11-10', metodo_pago: 'TRANSFERENCIA' },
                { monto: 350.50, fecha_pago: '2026-11-15', metodo_pago: 'TARJETA_CREDITO' },
                { monto: 400.00, fecha_pago: '2026-11-20', metodo_pago: 'EFECTIVO' }
            ], 'P');

            assert.equal(bal.monto_pagado, 1250.50);
            assert.equal(bal.saldo_pendiente, 0);
            assert.equal(bal.porcentaje_pagado, 100);
            assert.equal(bal.estado_pago, 'CANCELADO');
            assert.equal(bal.legacy_estado, 'C');
            assert.equal(bal.ultima_fecha_pago, '2026-11-20');
        });

        it('debe preservar registros legacy CANCELADO sin abonos registrados', () => {
            const bal = computePaymentBalance(800, [], 'C');
            assert.equal(bal.estado_pago, 'CANCELADO');
            assert.equal(bal.monto_pagado, 800);
            assert.equal(bal.saldo_pendiente, 0);
        });

        it('debe construir resúmenes <= 50 caracteres para web_rc_recordatorios_vencimientos.forma_pago', () => {
            const abonos = [
                { metodo_pago: 'TRANSFERENCIA', cuenta_label: '[BAC] ANDELSA - CTA CTE - (201002367)' },
                { metodo_pago: 'NOTA_CREDITO', referencia_doc: 'NC-001' }
            ];
            const bal = computePaymentBalance(1000, [{ monto: 500, fecha_pago: '2026-11-20' }], 'P');
            const summary = buildLegacyFormaPagoSummary(abonos, bal);
            assert.ok(summary.length <= 50, `Resumen excede 50 chars: ${summary}`);
            assert.ok(summary.includes('PARC 50%'));
            assert.ok(summary.includes('TRANSF+NC'));
        });
    });

    describe('3. Motor de Sugerencias Inteligentes por Historial Real', () => {
        const mockCuentas = [
            { raw_id: 541, banco_nombre: 'PROMERICA', nombre: 'PISTA #1900 MIRAFLORES', numero: '10000033001900', empresa_nombre: 'INVERSIONES RRS' },
            { raw_id: 545, banco_nombre: 'AMERICA CENTRAL', nombre: 'BAC CORINA DE SOSA #4360', numero: '201034360', empresa_nombre: 'PERSONAL' },
            { raw_id: 601, banco_nombre: 'DAVIVIENDA', nombre: 'ANDELSA CTA CTE', numero: '002510128744', empresa_nombre: 'ANDELSA S.A. DE C.V.' }
        ];

        it('debe extraer palabras clave útiles filtrando conectores y números', () => {
            const kws = extractDescriptionKeywords('DTE 1385 PROMOTORA COMERCIAL DE PAGO');
            assert.ok(kws.includes('PROMOTORA'));
            assert.ok(kws.includes('COMERCIAL'));
            assert.ok(!kws.includes('DTE'));
            assert.ok(!kws.includes('PAGO'));
        });

        it('debe vincular códigos históricos (PROM#1900, DAVI ANDELSA, TC DAVI #8833) a cuentas y tarjetas reales', () => {
            const m1 = matchHistoricalFormaPago('PROM#1900', mockCuentas);
            assert.equal(m1.cuenta_bancaria_id, 541);
            assert.equal(m1.metodo_pago, 'TRANSFERENCIA');

            const m2 = matchHistoricalFormaPago('DAVI ANDELSA', mockCuentas);
            assert.equal(m2.cuenta_bancaria_id, 601);

            const m3 = matchHistoricalFormaPago('TC DAVI #8833', mockCuentas);
            assert.equal(m3.metodo_pago, 'TARJETA_CREDITO');
            assert.equal(m3.tarjeta_ref, 'TC DAVI #8833');
        });
    });

    describe('4. Almacenamiento Seguro y Validación de Comprobantes (WebP y PDF)', () => {
        it('debe guardar y eliminar correctamente un archivo WebP y un PDF válidos', () => {
            // Cabecera mínima válida RIFF....WEBP
            const fakeWebp = Buffer.from([
                0x52, 0x49, 0x46, 0x46, 0x10, 0x00, 0x00, 0x00,
                0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20
            ]);
            const webpRes = saveReceiptBase64({
                dataUrl: `data:image/webp;base64,${fakeWebp.toString('base64')}`,
                nombreOriginal: 'voucher_bac.webp',
                vencimientoId: 999999
            });
            assert.ok(webpRes.archivo_url.startsWith('/api/uploads/pagos/pago_999999_'));
            assert.equal(webpRes.mime_type, 'image/webp');
            const webpPath = path.join(PAGOS_UPLOADS_DIR, path.basename(webpRes.archivo_url));
            assert.ok(fs.existsSync(webpPath));
            deleteReceiptFile(webpRes.archivo_url);
            assert.ok(!fs.existsSync(webpPath));

            const fakePdf = Buffer.from('%PDF-1.4\n%EOF\n', 'ascii');
            const pdfRes = saveReceiptBase64({
                dataUrl: `data:application/pdf;base64,${fakePdf.toString('base64')}`,
                nombreOriginal: 'dte_factura.pdf',
                vencimientoId: 999999
            });
            assert.equal(pdfRes.mime_type, 'application/pdf');
            const pdfPath = path.join(PAGOS_UPLOADS_DIR, path.basename(pdfRes.archivo_url));
            assert.ok(fs.existsSync(pdfPath));
            deleteReceiptFile(pdfRes.archivo_url);
            assert.ok(!fs.existsSync(pdfPath));
        });

        it('debe rechazar comprobantes con firma falsa o tipo no soportado', () => {
            assert.throws(() => {
                saveReceiptBase64({
                    dataUrl: 'data:application/pdf;base64,' + Buffer.from('NOT_A_PDF').toString('base64'),
                    nombreOriginal: 'malicioso.pdf',
                    vencimientoId: 1
                });
            }, /firma válida/i);

            assert.throws(() => {
                saveReceiptBase64({
                    dataUrl: 'data:text/html;base64,' + Buffer.from('<script>alert(1)</script>').toString('base64'),
                    nombreOriginal: 'bad.html',
                    vencimientoId: 1
                });
            }, /no soportado/i);
        });
    });

    describe('5. Lectura Inteligente OCR (Cuenta, Monto, Beneficiario y Autocompletado)', () => {
        const mockAdminCuentas = [
            { raw_id: 541, banco_nombre: 'PROMERICA', nombre: 'PISTA #1900 MIRAFLORES', numero: '10000033001900', empresa_nombre: 'INVERSIONES RRS' },
            { raw_id: 583, banco_nombre: 'DAVIVIENDA', nombre: 'DAVIVIENDA AHORRO - SOSA CASTELLANOS', numero: '015541116587', empresa_nombre: 'ANDELSA S.A DE C.V' },
            { raw_id: 584, banco_nombre: 'DAVIVIENDA', nombre: 'BANCO DAVIVIENDA INV LIL', numero: '15510057325', empresa_nombre: 'INVERSIONES LIL' },
            { raw_id: 594, banco_nombre: 'AMERICA CENTRAL', nombre: 'ANDELSA - BAC CTA CTE', numero: '201002367', empresa_nombre: 'ANDELSA S.A DE C.V' }
        ];

        it('debe normalizar fechas ISO y DD/MM/YYYY y descartar inválidas', () => {
            assert.equal(sanitizeIsoDate('2026-11-20'), '2026-11-20');
            assert.equal(sanitizeIsoDate('20/11/2026'), '2026-11-20');
            assert.equal(sanitizeIsoDate('05-03-26'), '2026-03-05');
            assert.equal(sanitizeIsoDate('99/99/2026'), null);
            assert.equal(sanitizeIsoDate('texto invalido'), null);
        });

        it('debe emparejar cuenta bancaria por últimos 4 dígitos, leer beneficiario y detectar abono parcial 50%', () => {
            const matched = matchExtractedReceiptToCatalog({
                tipo_documento: 'Transferencia Bancaria',
                metodo_pago: 'TRANSFERENCIA',
                monto_usd: '$500.00',
                fecha: '20/11/2026',
                banco_origen: 'Davivienda',
                cuenta_origen: '****6587',
                beneficiario: 'PROMOTORA COMERCIAL S.A. DE C.V.',
                referencia: 'TRF-20261120-8841',
                concepto: 'Anticipo mantenimiento eléctrico'
            }, mockAdminCuentas, {
                ubicacion: 'ANDELSA',
                tipo_operacion: 'CXP',
                monto_total: 1000,
                saldo_pendiente: 1000
            });

            assert.equal(matched.metodo_pago, 'TRANSFERENCIA');
            assert.equal(matched.cuenta_bancaria_id, 583);
            assert.equal(matched.monto, 500);
            assert.equal(matched.fecha_pago, '2026-11-20');
            assert.equal(matched.beneficiario, 'PROMOTORA COMERCIAL S.A. DE C.V.');
            assert.equal(matched.referencia_doc, 'TRF-20261120-8841');
            assert.ok(matched.notas_sugeridas.includes('Abono parcial 50%'));
            assert.ok(matched.notas_sugeridas.includes('PROMOTORA COMERCIAL'));
        });

        it('debe emparejar por banco + contexto de ubicación cuando el comprobante no trae número de cuenta', () => {
            const matched = matchExtractedReceiptToCatalog({
                tipo_documento: 'Transferencia Bancaria',
                metodo_pago: 'TRANSFERENCIA',
                monto_usd: 250,
                fecha: '2026-11-20',
                banco_origen: 'Davivienda',
                beneficiario: 'PROVEEDOR INDUSTRIAL'
            }, mockAdminCuentas, {
                ubicacion: 'ANDELSA',
                tipo_operacion: 'CXP',
                monto_total: 250,
                saldo_pendiente: 250
            });

            assert.equal(matched.cuenta_bancaria_id, 583);
            assert.ok(matched.cuenta_match_reason.includes('ANDELSA'));
        });

        it('debe emparejar la cuenta BAC ANDELSA (201002367 / id 594) por número o por banco BAC + contexto ANDELSA', () => {
            const byNumber = matchExtractedReceiptToCatalog({
                tipo_documento: 'Transferencia Bancaria',
                metodo_pago: 'TRANSFERENCIA',
                monto_usd: 15800,
                fecha: '2026-11-20',
                banco_origen: 'BAC',
                cuenta_origen: '201002367',
                beneficiario: 'INVERSIONES AVICOLAS DE HONDUR'
            }, mockAdminCuentas, {
                ubicacion: 'ANDELSA',
                tipo_operacion: 'CXP',
                monto_total: 33300,
                saldo_pendiente: 15800
            });

            assert.equal(byNumber.cuenta_bancaria_id, 594);
            assert.ok(byNumber.cuenta_label.includes('201002367'));

            const byContext = matchExtractedReceiptToCatalog({
                tipo_documento: 'Transferencia Bancaria',
                metodo_pago: 'TRANSFERENCIA',
                monto_usd: 15800,
                fecha: '2026-11-20',
                banco_origen: 'BAC',
                beneficiario: 'INVERSIONES AVICOLAS DE HONDUR'
            }, mockAdminCuentas, {
                ubicacion: 'ANDELSA',
                tipo_operacion: 'CXP',
                monto_total: 33300,
                saldo_pendiente: 15800
            });

            assert.equal(byContext.cuenta_bancaria_id, 594);
        });

        it('debe clasificar correctamente vouchers de Tarjeta de Crédito y Notas de Crédito', () => {
            const tc = matchExtractedReceiptToCatalog({
                tipo_documento: 'Voucher Tarjeta Crédito',
                metodo_pago: 'TARJETA_CREDITO',
                monto_usd: 145.75,
                banco_origen: 'Davivienda',
                tarjeta_ultimos4: 'VISA 0038',
                beneficiario: 'FERRETERIA FREUND',
                referencia: 'AUTH-904412'
            }, mockAdminCuentas, { tipo_operacion: 'CXP' });

            assert.equal(tc.metodo_pago, 'TARJETA_CREDITO');
            assert.equal(tc.tarjeta_ref, 'TC DAVIVIENDA #0038');
            assert.equal(tc.cuenta_bancaria_id, null);

            const nc = matchExtractedReceiptToCatalog({
                tipo_documento: 'Nota de Crédito',
                metodo_pago: 'NOTA_CREDITO',
                monto_usd: 80,
                beneficiario: 'DISTRIBUIDORA SHELL',
                referencia: 'NC-000145'
            }, mockAdminCuentas, { tipo_operacion: 'CXP' });

            assert.equal(nc.metodo_pago, 'NOTA_CREDITO');
            assert.equal(nc.cuenta_bancaria_id, null);
        });
    });

    describe('6. Validaciones de Seguridad (Path Traversal, Rate Limit y Saneamiento)', () => {
        it('debe bloquear intentos de path traversal y extensiones peligrosas en readSavedReceiptAsBuffer', () => {
            assert.throws(() => readSavedReceiptAsBuffer('/api/uploads/pagos/../../.env'), /no encontrado|inválido|fuera|soportada/i);
            assert.throws(() => readSavedReceiptAsBuffer('/etc/passwd'), /inválida/i);
            assert.throws(() => readSavedReceiptAsBuffer('/api/uploads/pagos/shell.js'), /soportada|no encontrado/i);
            assert.throws(() => parseReceiptDataUrl('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='), /no soportado/i);
        });

        it('debe proteger el endpoint OCR con aiLimiter y soportar payloads de hasta 20MB en server.js', () => {
            const serverSrc = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
            assert.ok(serverSrc.includes("'/api/operaciones/recordatorios'"), 'Falta registrar /api/operaciones/recordatorios en largePayloadPrefixes');
            assert.ok(serverSrc.includes("app.use('/api/operaciones/recordatorios/analizar-comprobante', aiLimiter)"), 'Falta aiLimiter en analizar-comprobante');
        });
    });

    describe('7. ADM-0045: Extracción Inteligente de DTEs Puma, Generales, Portal Pedidos y Duplicados', () => {
        const mockUbicaciones = [
            { id: 1, descripcion: 'OFICINA CENTRAL' },
            { id: 2, descripcion: 'ESTACION CHALCHUAPA' },
            { id: 3, descripcion: 'ESTACION MIRAFLORES' },
            { id: 4, descripcion: 'ESTACION SAN MARTIN' },
            { id: 5, descripcion: 'ESTACION DESVIO' },
            { id: 6, descripcion: 'PERSONAL' },
            { id: 7, descripcion: 'SUPER EL PEDREGAL' },
            { id: 8, descripcion: 'ENERGY GAS COSTA DEL SOL' },
            { id: 9, descripcion: 'SHELL 14 AVENIDA' },
            { id: 10, descripcion: 'ANDELSA' }
        ];

        it('debe resolver un DTE de pedido PUMA con descripción PEDIDO DD/MM/YYYY, vencimiento +5d, estación y referencia DTE# · RAS', () => {
            const raw = {
                es_factura_dte: true,
                tipo_dte_codigo: '03',
                tipo_documento: 'Comprobante de Crédito Fiscal',
                metodo_pago: 'TRANSFERENCIA',
                monto_usd: 37024.36,
                fecha_emision: '2026-12-30',
                fecha_vencimiento: '',
                emisor_nombre: 'PUMA EL SALVADOR, S.A. DE C.V.',
                receptor_nombre: 'INVERSIONES LIL, S.A. DE C.V.',
                receptor_nit: '0614-270114-103-3',
                estacion_entrega: 'PUMA LA LOMA SAN MARTIN KM 19',
                numero_control_dte: 'DTE-03-M001P001-000000000074520',
                codigo_generacion_dte: '81105111-1BA6-4A63-AD48-963B795F9180',
                referencia_interna: 'RAS-R7218230',
                productos_resumen: 'Gasolina Super y Diesel Ultra Bajo Azufre'
            };
            const baseMatched = matchExtractedReceiptToCatalog(raw, [], {});
            const enriched = enrichDteAnalysis({
                rawAnalysis: raw,
                baseMatched,
                ubicaciones: mockUbicaciones,
                sanitizeIsoDate
            });

            assert.equal(enriched.es_factura_dte, true);
            assert.equal(enriched.categoria_documento, 'PEDIDO_COMBUSTIBLE');
            assert.equal(enriched.descripcion_sugerida, 'PEDIDO 30/12/2026');
            assert.equal(isOwnTaxpayerName(enriched.descripcion_sugerida), false);
            assert.equal(enriched.fecha_emision, '2026-12-30');
            assert.equal(enriched.fecha_vencimiento, '2027-01-04');
            assert.equal(enriched.vencimiento_fuente, 'regla_puma_5d');
            assert.equal(enriched.id_ubicacion_sugerida, 4);
            assert.equal(enriched.ubicacion_sugerida, 'ESTACION SAN MARTIN');
            assert.equal(enriched.ubicacion_ambigua, false);
            assert.equal(enriched.dte_corto, 'DTE#74520');
            assert.equal(enriched.referencia_interna, 'RAS-R7218230');
            assert.equal(enriched.observacion_sugerida, 'DTE#74520 · RAS-R7218230');
            assert.deepEqual(enriched.observacion_opciones, ['DTE#74520 · RAS-R7218230', 'DTE#74520', 'RAS-R7218230']);
            assert.ok(enriched.nota_comprobante_sugerida.includes('DTE#74520'));
            assert.ok(enriched.nota_comprobante_sugerida.includes('RAS-R7218230'));
        });

        it('debe priorizar fecha_vencimiento explícita del DTE y descartar fechas corruptas anteriores a emisión', () => {
            const rawExplicit = {
                es_factura_dte: true,
                emisor_nombre: 'PUMA EL SALVADOR, S.A. DE C.V.',
                fecha_emision: '2026-12-30',
                fecha_vencimiento: '06/01/2027',
                numero_control_dte: 'DTE-03-M001P001-000000000074521',
                productos_resumen: 'Diesel'
            };
            const resExplicit = enrichDteAnalysis({
                rawAnalysis: rawExplicit,
                baseMatched: matchExtractedReceiptToCatalog(rawExplicit, [], {}),
                ubicaciones: mockUbicaciones,
                sanitizeIsoDate
            });
            assert.equal(resExplicit.fecha_vencimiento, '2027-01-06');
            assert.equal(resExplicit.vencimiento_fuente, 'documento');

            const rawCorrupt = { ...rawExplicit, fecha_vencimiento: '2026-12-01' };
            const resCorrupt = enrichDteAnalysis({
                rawAnalysis: rawCorrupt,
                baseMatched: matchExtractedReceiptToCatalog(rawCorrupt, [], {}),
                ubicaciones: mockUbicaciones,
                sanitizeIsoDate
            });
            assert.equal(resCorrupt.fecha_vencimiento, '2027-01-04');
            assert.equal(resCorrupt.vencimiento_fuente, 'regla_puma_5d');
        });

        it('debe clasificar correctamente DTE de Franquicia (+15d) y Nota de Crédito DTE-05', () => {
            const rawFranq = {
                es_factura_dte: true,
                emisor_nombre: 'PUMA EL SALVADOR, S.A. DE C.V.',
                receptor_nombre: 'INVERSIONES LIL, S.A. DE C.V.',
                estacion_entrega: 'SHELL 14 AVENIDA ZURITA',
                fecha_emision: '2026-12-15',
                numero_control_dte: 'DTE-03-M001P001-000000000068694',
                productos_resumen: 'Canon de franquicia mensual noviembre'
            };
            const resFranq = enrichDteAnalysis({
                rawAnalysis: rawFranq,
                baseMatched: matchExtractedReceiptToCatalog(rawFranq, [], {}),
                ubicaciones: mockUbicaciones,
                sanitizeIsoDate
            });
            assert.equal(resFranq.categoria_documento, 'FRANQUICIA');
            assert.equal(resFranq.descripcion_sugerida, 'FRANQUICIA 15/12/2026');
            assert.equal(resFranq.fecha_vencimiento, '2026-12-30');
            assert.equal(resFranq.vencimiento_fuente, 'regla_puma_15d');
            assert.equal(resFranq.id_ubicacion_sugerida, 9);

            const rawNc = {
                es_factura_dte: true,
                tipo_dte_codigo: '05',
                tipo_documento: 'Nota de Crédito',
                emisor_nombre: 'PUMA EL SALVADOR, S.A. DE C.V.',
                fecha_emision: '2026-12-28',
                numero_control_dte: 'DTE-05-M001P001-000000000009112',
                productos_resumen: 'Descuento comercial saldo a favor'
            };
            const resNc = enrichDteAnalysis({
                rawAnalysis: rawNc,
                baseMatched: matchExtractedReceiptToCatalog(rawNc, [], {}),
                ubicaciones: mockUbicaciones,
                sanitizeIsoDate
            });
            assert.equal(resNc.es_nota_credito, true);
            assert.equal(resNc.categoria_documento, 'NOTA_CREDITO');
        });

        it('debe manejar DTEs generales sin colocar nuestro contribuyente en descripción y aplicando plazo_dias y NIT', () => {
            const rawGen = {
                es_factura_dte: true,
                tipo_documento: 'Comprobante de Crédito Fiscal',
                emisor_nombre: 'AES CLESA Y CIA, S.A. DE C.V.',
                receptor_nombre: 'ANDELSA, S.A. DE C.V.',
                receptor_nit: '0614-070513-102-1',
                fecha_emision: '2026-12-20',
                plazo_dias: 30,
                numero_control_dte: 'DTE-03-M001P001-000000000000056',
                concepto: 'ENERGIA ELECTRICA PLANTA'
            };
            const resGen = enrichDteAnalysis({
                rawAnalysis: rawGen,
                baseMatched: matchExtractedReceiptToCatalog(rawGen, [], {}),
                ubicaciones: mockUbicaciones,
                catalogoConceptos: [{ id: 1, descripcion: 'ENERGIA ELECTRICA' }],
                sanitizeIsoDate
            });

            assert.equal(resGen.categoria_documento, 'FACTURA_DTE');
            assert.equal(isOwnTaxpayerName(resGen.descripcion_sugerida), false);
            assert.equal(resGen.descripcion_sugerida, 'ENERGIA ELECTRICA PLANTA');
            assert.equal(resGen.id_ubicacion_sugerida, 10);
            assert.equal(resGen.ubicacion_sugerida, 'ANDELSA');
            assert.equal(resGen.ubicacion_ambigua, false);
            assert.equal(resGen.fecha_vencimiento, '2027-01-19');
            assert.equal(resGen.vencimiento_fuente, 'plazo_dias');
            assert.equal(resGen.observacion_sugerida, 'DTE#56');
        });

        it('debe ofrecer alternativas cuando el contribuyente comparte estaciones y desambiguar con Portal de Pedidos', () => {
            const rawShared = {
                es_factura_dte: true,
                emisor_nombre: 'PUMA EL SALVADOR, S.A. DE C.V.',
                receptor_nombre: 'CORINA MARGARITA MENDEZ DE SOSA',
                receptor_nit: '0614-250667-002-8',
                fecha_emision: '2026-12-28',
                numero_control_dte: 'DTE-03-M001P001-000000000073379',
                referencia_interna: 'RAS-R7209353',
                productos_resumen: 'Gasolina Regular y Diesel'
            };

            const resAmbig = enrichDteAnalysis({
                rawAnalysis: rawShared,
                baseMatched: matchExtractedReceiptToCatalog(rawShared, [], {}),
                ubicaciones: mockUbicaciones,
                sanitizeIsoDate
            });
            assert.equal(resAmbig.ubicacion_ambigua, true);
            assert.deepEqual(resAmbig.ubicacion_alternativas.map((a) => a.id), [3, 8]);

            const resPortal = enrichDteAnalysis({
                rawAnalysis: rawShared,
                baseMatched: matchExtractedReceiptToCatalog(rawShared, [], {}),
                ubicaciones: mockUbicaciones,
                portalPedidoMatch: {
                    id: 107694,
                    numero_orden: '30244326',
                    id_estacion: '002',
                    estacion_nombre: 'PUMA MIRAFLORES',
                    factura_numero: 'RAS-R7209353',
                    factura_fecha_vencimiento: '2027-01-02',
                    galones_total: 8500
                },
                sanitizeIsoDate
            });
            assert.equal(resPortal.ubicacion_ambigua, false);
            assert.equal(resPortal.id_ubicacion_sugerida, 3);
            assert.equal(resPortal.ubicacion_sugerida, 'ESTACION MIRAFLORES');
            assert.equal(resPortal.fecha_vencimiento, '2027-01-02');
            assert.equal(resPortal.vencimiento_fuente, 'portal_pedidos');
        });

        it('no debe reclasificar una Transferencia bancaria (Transfer365) como Factura DTE aunque el concepto cite DTE#73637', () => {
            const rawTrf = {
                es_factura_dte: false,
                tipo_documento: 'Transferencia Bancaria',
                metodo_pago: 'TRANSFERENCIA',
                monto_usd: 27822.07,
                fecha: '29/12/2026',
                banco_origen: 'Promerica',
                cuenta_origen: '10000046000186',
                beneficiario: 'PUMA EL SALVADOR',
                pagador: 'INVERSIONES LIL, S.A. DE C.V.',
                referencia: '14968916',
                concepto: 'PIPA LA LOMA DTE#73637'
            };
            const base = matchExtractedReceiptToCatalog(rawTrf, [], {});
            const enriched = enrichDteAnalysis({
                rawAnalysis: rawTrf,
                baseMatched: base,
                ubicaciones: mockUbicaciones,
                sanitizeIsoDate
            });
            assert.equal(enriched.es_factura_dte, false);
            assert.equal(enriched.categoria_documento, 'COMPROBANTE_PAGO');
            assert.equal(enriched.referencia_doc, '14968916');
            assert.equal(enriched.fecha_pago, '2026-12-29');
            assert.equal(enriched.id_ubicacion_sugerida, 4);
        });

        it('debe extraer pistas deterministas desde un PDF comprimido FlateDecode y detectar duplicados sin falsos positivos', async () => {
            const streamBody = 'BT /F1 10 Tf (PUMA EL SALVADOR S.A. DE C.V.) Tj (DTE-03-M001P001-000000000074520) Tj (RAS-R7218230) Tj (NIT 0614-270114-103-3) Tj (81105111-1BA6-4A63-AD48-963B795F9180) Tj ET';
            const compressed = zlib.deflateSync(Buffer.from(streamBody, 'latin1'));
            const syntheticPdf = Buffer.concat([
                Buffer.from('%PDF-1.4\n1 0 obj\n<< /Filter /FlateDecode >>\nstream\n', 'latin1'),
                compressed,
                Buffer.from('\nendstream\nendobj\n%%EOF\n', 'latin1')
            ]);

            const hints = extractPdfTextHints(syntheticPdf, '81105111-1BA6-4A63-AD48-963B795F9180.pdf');
            assert.equal(hints.dteShort, 'DTE#74520');
            assert.equal(hints.pumaRef, 'RAS-R7218230');
            assert.equal(hints.dteUuid, '81105111-1BA6-4A63-AD48-963B795F9180');
            assert.ok(hints.nits.includes('06142701141033'));
            assert.equal(hints.hasPumaSignal, true);
            assert.equal(extractCompactDteRef('DTE-03-M001P001-000000000074520').shortRef, 'DTE#74520');
            assert.equal(extractPumaInternalRef('Factura RAS-R7218230 emitida'), 'RAS-R7218230');

            // Mock portal_pedidos lookup
            const mockDb = {
                query: async () => [[{
                    id: 107694,
                    numero_orden: '30244326',
                    id_estacion: '014',
                    estacion_nombre: 'PUMA LA LOMA',
                    galones_diesel: 4500,
                    galones_regular: 2000,
                    galones_super: 2000,
                    galones_ion: 0,
                    factura_numero: 'RAS-R7218230',
                    factura_monto: 37024.36,
                    factura_fecha_emision: '2026-12-30',
                    factura_fecha_vencimiento: '2027-01-04'
                }]]
            };
            const portalMatch = await findPortalPedidoForDte(mockDb, { referenciaInterna: 'RAS-R7218230' });
            assert.equal(portalMatch.numero_orden, '30244326');
            assert.equal(portalMatch.galones_total, 8500);

            // Mock duplicate lookup: must match DTE#74520 exact and NOT DTE#745200
            const mockExtDb = {
                query: async (sql) => {
                    if (sql.includes('LIKE')) {
                        return [[
                            { id_recordatorio: 14820, descripcion: 'PEDIDO 30/12/2026', ubicacion: 'ESTACION SAN MARTIN', iniciar: '2027-01-04', monto: 37024.36, forma_pago: 'DTE#74520 · RAS-R7218230', estado: 'P' },
                            { id_recordatorio: 14821, descripcion: 'PEDIDO 31/12/2026', ubicacion: 'ESTACION SAN MARTIN', iniciar: '2027-01-05', monto: 12000.00, forma_pago: 'DTE#745200', estado: 'P' }
                        ]];
                    }
                    return [[]];
                }
            };
            const dups = await findPossibleDuplicateRecordatorios(mockExtDb, {
                dteCorto: 'DTE#74520',
                referenciaInterna: null,
                monto: 37024.36,
                idUbicacion: 4,
                fechaReferencia: '2027-01-04'
            });
            assert.equal(dups.length, 1);
            assert.equal(dups[0].id_recordatorio, 14820);
        });

        it('debe mitigar casos borde reales: emisor en otra ciudad, fecha_vencimiento duplicada de emisión, Saldo a Favor NC y duplicados legacy vs correlativos cortos', async () => {
            // 1. DTE facturado a ANDELSA por proveedor ubicado en Lourdes -> NO debe confundir dirección del emisor con ESTACION DESVIO
            const rawAndelsa = {
                es_factura_dte: true,
                tipo_documento: 'Comprobante de Crédito Fiscal',
                emisor_nombre: 'INFILE, SOCIEDAD ANONIMA DE CAPITAL VARIABLE',
                receptor_nombre: 'ANDELSA, S.A. DE C.V.',
                receptor_nit: '0614-070513-102-1',
                banco_origen: 'Banco Agrícola',
                cuenta_origen: '005030484213',
                fecha_emision: '2026-12-28',
                numero_control_dte: 'DTE-03-M001P001-000000000004106',
                concepto: 'COMPROBANTE DE CREDITO FISCAL'
            };
            const resAndelsa = enrichDteAnalysis({
                rawAnalysis: rawAndelsa,
                baseMatched: matchExtractedReceiptToCatalog(rawAndelsa, [
                    { raw_id: 99, banco_nombre: 'AGRICOLA', nombre: 'ANDELSA AGRICOLA', numero: '005030484213', empresa_nombre: 'ANDELSA' }
                ], {}),
                pdfHints: { textSample: 'EMISOR UBICADO EN LOURDES COLON KM 22.5 ... RECEPTOR ANDELSA' },
                ubicaciones: mockUbicaciones,
                sanitizeIsoDate
            });
            assert.equal(resAndelsa.id_ubicacion_sugerida, 10, 'ANDELSA no debe ser secuestrado por la ciudad del emisor (Lourdes)');
            assert.equal(resAndelsa.descripcion_sugerida, 'INFILE', 'Debe limpiar sufijo legal sin truncar ni usar texto genérico CCF');
            assert.equal(resAndelsa.cuenta_bancaria_id, null, 'DTE impago no debe arrastrar cuenta bancaria del pie del PDF');
            assert.equal(resAndelsa.metodo_pago, 'TRANSFERENCIA', 'Comprobante de Crédito Fiscal nunca debe clasificarse como TARJETA_CREDITO');

            // 2. DTE Puma donde Gemini copió fecha_emision en fecha_vencimiento -> debe aplicar regla +5d
            const rawSameDay = {
                es_factura_dte: true,
                emisor_nombre: 'PUMA EL SALVADOR, S.A. DE C.V.',
                receptor_nombre: 'INVERSIONES LIL, S.A. DE C.V.',
                estacion_entrega: 'PUMA LA LOMA',
                fecha_emision: '2026-12-30',
                fecha_vencimiento: '2026-12-30',
                numero_control_dte: 'DTE-03-M001P001-000000000074520',
                referencia_interna: 'RAS-R7218230',
                productos_resumen: 'Diesel'
            };
            const resSameDay = enrichDteAnalysis({
                rawAnalysis: rawSameDay,
                baseMatched: matchExtractedReceiptToCatalog(rawSameDay, [], {}),
                ubicaciones: mockUbicaciones,
                sanitizeIsoDate
            });
            assert.equal(resSameDay.fecha_vencimiento, '2027-01-04');
            assert.equal(resSameDay.vencimiento_fuente, 'regla_puma_5d');

            // 3. Saldo a Favor / Otros ajustes a clientes (nombre de archivo indica CDS = Costa del Sol) -> fuerza metodo_pago NOTA_CREDITO
            const rawSaldo = {
                es_factura_dte: true,
                tipo_documento: 'Factura / DTE',
                metodo_pago: 'TRANSFERENCIA',
                emisor_nombre: 'PUMA EL SALVADOR, S.A. DE C.V.',
                receptor_nombre: 'CORINA MARGARITA MENDEZ DE SOSA',
                receptor_nit: '0614-250667-002-8',
                fecha_emision: '2026-12-24',
                referencia_interna: 'SAL-755343',
                productos_resumen: 'Otros ajustes a clientes'
            };
            const resSaldo = enrichDteAnalysis({
                rawAnalysis: rawSaldo,
                baseMatched: matchExtractedReceiptToCatalog(rawSaldo, [], {}),
                nombreOriginal: 'SALDO A FAVOR DICIEMBRE 2026 - 3409084 - CDS.pdf',
                ubicaciones: mockUbicaciones,
                sanitizeIsoDate
            });
            assert.equal(resSaldo.es_nota_credito, true);
            assert.equal(resSaldo.metodo_pago, 'NOTA_CREDITO');
            assert.equal(resSaldo.cuenta_bancaria_id, null);
            assert.equal(resSaldo.fecha_pago, '2026-12-24');
            assert.equal(resSaldo.id_ubicacion_sugerida, 8, 'Debe detectar ENERGY GAS COSTA DEL SOL por pista CDS en nombre del archivo');
            assert.equal(resSaldo.ubicacion_ambigua, false);
            assert.equal(resSaldo.referencia_interna, 'SAL-755343');

            // 4. Duplicados: detectar formato legacy de 31 chars (DTE-03-...0000056) y evitar falso positivo en correlativo corto DTE#161 de distinto proveedor/monto
            const mockExtDbEdge = {
                query: async (sql) => {
                    if (sql.includes('LIKE')) {
                        return [[
                            { id_recordatorio: 14498, descripcion: 'GESTION DE IMPORTACION', ubicacion: 'ANDELSA', iniciar: '2026-12-30', monto: 188.59, forma_pago: 'DTE-03-M001P001-000000000000056', estado: 'P' },
                            { id_recordatorio: 14480, descripcion: 'GORRAS -OSCAR ORTIZ', ubicacion: 'ESTACION MIRAFLORES', iniciar: '2026-12-29', monto: 83.90, forma_pago: 'DTE#161', estado: 'P' }
                        ]];
                    }
                    return [[]];
                }
            };
            const legacyDup = await findPossibleDuplicateRecordatorios(mockExtDbEdge, {
                dteCorto: 'DTE#56',
                dteControlCompleto: 'DTE-03-M001P001-000000000000056',
                descripcion: 'GESTION DE IMPORTACION',
                monto: 188.59
            });
            assert.equal(legacyDup.length, 1);
            assert.equal(legacyDup[0].id_recordatorio, 14498);

            const noFalsePos = await findPossibleDuplicateRecordatorios(mockExtDbEdge, {
                dteCorto: 'DTE#161',
                descripcion: 'MANTENIMIENTO DE AIRES',
                monto: 268.80
            });
            assert.equal(noFalsePos.length, 0, 'DTE#161 de distinto proveedor y monto no debe marcar falso duplicado');

            // 5. ADM-0046: DTE Puma Carritos Promocionales (CCF DTE-03 con referencia SAL-7406458) NO debe detectarse como Nota de Crédito ni Pedido de Combustible
            const rawCarritos = {
                es_factura_dte: true,
                tipo_dte_codigo: '03',
                tipo_documento: 'Comprobante de Crédito Fiscal',
                metodo_pago: 'NOTA_CREDITO', // incluso si IA se confundiera por el prefijo SAL-
                monto_usd: 1240.01,
                fecha_emision: '2026-12-30',
                fecha_vencimiento: '2027-01-14',
                emisor_nombre: 'Puma El Salvador, S.A. de C.V.',
                receptor_nombre: 'Raul Rafael Sosa Castellanos',
                receptor_nit: '0614-140268-004-3',
                estacion_entrega: 'ESTACION CHALCHUAPA',
                numero_control_dte: 'DTE-03-M001P001-000000000074608',
                referencia_interna: 'SAL-7406458',
                productos_resumen: 'CARRITOS PROMOCIONALES',
                concepto: 'CARRITOS PROMOCIONALES'
            };
            const resCarritos = enrichDteAnalysis({
                rawAnalysis: rawCarritos,
                baseMatched: matchExtractedReceiptToCatalog(rawCarritos, [], {}),
                nombreOriginal: 'CARRITOS PROMOCIONALES DTE#74608.pdf',
                pdfHints: { textSample: 'COMPROBANTE DE CREDITO FISCAL DTE-03-M001P001-000000000074608 SAL-7406458 CARRITOS PROMOCIONALES DESCUENTO COMERCIAL $0.00' },
                ubicaciones: mockUbicaciones,
                sanitizeIsoDate
            });
            assert.equal(resCarritos.es_nota_credito, false, 'DTE-03 Puma con SAL- nunca debe clasificarse como Nota de Crédito');
            assert.equal(resCarritos.categoria_documento, 'FACTURA_DTE', 'Carritos promocionales no debe clasificarse como PEDIDO_COMBUSTIBLE ni NOTA_CREDITO');
            assert.equal(resCarritos.metodo_pago, 'TRANSFERENCIA');
            assert.equal(resCarritos.descripcion_sugerida, 'CARRITOS PROMOCIONALES');
            assert.equal(resCarritos.observacion_sugerida, 'DTE#74608 · SAL-7406458');
            assert.equal(resCarritos.fecha_vencimiento, '2027-01-14');
            assert.equal(resCarritos.id_ubicacion_sugerida, 2);

            // 5b. Incluso sin prefijo DTE-03- extraído, SAL-7406458 con Carritos Promocionales NO es Nota de Crédito
            const rawCarritosNoCode = {
                es_factura_dte: true,
                tipo_documento: 'Factura / DTE',
                metodo_pago: 'TRANSFERENCIA',
                monto_usd: 1240.01,
                fecha_emision: '2026-12-30',
                fecha_vencimiento: '2027-01-14',
                emisor_nombre: 'Puma El Salvador, S.A. de C.V.',
                estacion_entrega: 'ESTACION CHALCHUAPA',
                referencia: 'DTE#74608',
                referencia_interna: 'SAL-7406458',
                concepto: 'CARRITOS PROMOCIONALES'
            };
            const resCarritosNoCode = enrichDteAnalysis({
                rawAnalysis: rawCarritosNoCode,
                baseMatched: matchExtractedReceiptToCatalog(rawCarritosNoCode, [], {}),
                nombreOriginal: 'CARRITOS PROMOCIONALES DTE#74608.pdf',
                ubicaciones: mockUbicaciones,
                sanitizeIsoDate
            });
            assert.equal(resCarritosNoCode.es_nota_credito, false);
            assert.equal(resCarritosNoCode.categoria_documento, 'FACTURA_DTE');
            assert.equal(resCarritosNoCode.descripcion_sugerida, 'CARRITOS PROMOCIONALES');
        });

        it('debe reflejar en ControlRecordatorios.jsx los campos y alertas de ADM-0045', () => {
            const uiSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', 'pages', 'ControlRecordatorios.jsx'), 'utf8');
            for (const token of [
                'an.descripcion_sugerida',
                'an.id_ubicacion_sugerida',
                'an.fecha_vencimiento',
                'an.observacion_sugerida',
                'observacion_opciones',
                'descripcion_opciones',
                'posibles_duplicados',
                'portal_pedido_match',
                'ubicacion_alternativas',
                'es_nota_credito',
                'DteBatchImportModal',
                'AplicarComprobanteModal',
                'evaluateDueDateWarning',
                'openDuplicateRecordatorio',
                'sipe:dte-handoff'
            ]) {
                assert.ok(uiSrc.includes(token), `Falta soporte UI para ${token} en ControlRecordatorios.jsx`);
            }
        });
    });

    describe('8. Lector Nativo JSON DTE MH (<10ms, $0 IA), Carga Masiva, Correo Corporativo y Auto-Aplicación', () => {
        const mockUbicaciones = [
            { id: 1, descripcion: 'OFICINA CENTRAL' },
            { id: 2, descripcion: 'ESTACION CHALCHUAPA' },
            { id: 3, descripcion: 'ESTACION MIRAFLORES' },
            { id: 4, descripcion: 'ESTACION SAN MARTIN' },
            { id: 5, descripcion: 'ESTACION DESVIO' },
            { id: 6, descripcion: 'PERSONAL' },
            { id: 7, descripcion: 'SUPER EL PEDREGAL' },
            { id: 8, descripcion: 'ENERGY GAS COSTA DEL SOL' },
            { id: 9, descripcion: 'SHELL 14 AVENIDA' },
            { id: 10, descripcion: 'ANDELSA' }
        ];

        it('debe parsear un JSON DTE oficial de Puma Energy sin usar Gemini y extraer monto, plazo, estación, DTE# y RAS', async () => {
            const pumaJson = {
                identificacion: {
                    version: 3,
                    tipoDte: '03',
                    numeroControl: 'DTE-03-M001P001-000000000074520',
                    codigoGeneracion: '81105111-1BA6-4A63-AD48-963B795F9180',
                    fecEmi: '2026-12-30'
                },
                emisor: {
                    nit: '06141205951011',
                    nombre: 'PUMA EL SALVADOR, S.A. DE C.V.'
                },
                receptor: {
                    nit: '06142701141033',
                    nrc: '2303606',
                    nombre: 'INVERSIONES LIL, S.A. DE C.V.',
                    direccion: { complemento: 'CARRETERA PANAMERICANA KM 19 SAN MARTIN' }
                },
                cuerpoDocumento: [
                    { numItem: 1, descripcion: 'GASOLINA SUPER', cantidad: 4500 },
                    { numItem: 2, descripcion: 'DIESEL ULTRA BAJO AZUFRE', cantidad: 4000 }
                ],
                resumen: {
                    totalPagar: 37024.36,
                    condicionOperacion: 2,
                    pagos: [{ codigo: '05', montoPago: 37024.36, plazo: '01', periodo: 5 }]
                },
                apendice: [
                    { campo: 'factura_interna', etiqueta: 'Referencia', valor: 'RAS-R7218230' },
                    { campo: 'entrega', etiqueta: 'Estacion Entrega', valor: 'PUMA LA LOMA' },
                    { campo: 'orden', etiqueta: 'Numero Orden', valor: '30244999' }
                ]
            };

            const rawParsed = parseElSalvadorDteJson(pumaJson, '81105111-1BA6-4A63-AD48-963B795F9180.json');
            assert.equal(rawParsed.fuente_extraccion, 'dte_json_mh');
            assert.equal(rawParsed.plazo_dias, 5);
            assert.equal(rawParsed.referencia_interna, 'RAS-R7218230');
            assert.equal(rawParsed.numero_orden, '30244999');

            // analyzePaymentReceiptWithAI debe resolver JSON sin requerir Gemini API
            const full = await analyzePaymentReceiptWithAI({
                dteJson: JSON.stringify(pumaJson),
                nombreOriginal: '81105111-1BA6-4A63-AD48-963B795F9180.json',
                db: null,
                externalDb: null,
                ubicaciones: mockUbicaciones
            });
            assert.equal(full.fuente_extraccion, 'dte_json_mh');
            assert.equal(full.es_factura_dte, true);
            assert.equal(full.categoria_documento, 'PEDIDO_COMBUSTIBLE');
            assert.equal(full.descripcion_sugerida, 'PEDIDO 30/12/2026');
            assert.equal(full.monto, 37024.36);
            assert.equal(full.fecha_emision, '2026-12-30');
            assert.equal(full.fecha_vencimiento, '2027-01-04');
            assert.equal(full.id_ubicacion_sugerida, 4);
            assert.equal(full.observacion_sugerida, 'DTE#74520 · RAS-R7218230');
            assert.equal(full.cuenta_bancaria_id, null);
        });

        it('debe parsear JSON DTE-05 (Nota de Crédito) y DTE general con plazo en meses y rechazar JSONs no-DTE', async () => {
            const ncJson = {
                identificacion: { tipoDte: '05', numeroControl: 'DTE-05-M001P001-000000000009112', fecEmi: '2026-12-28' },
                emisor: { nombre: 'PUMA EL SALVADOR, S.A. DE C.V.' },
                receptor: { nit: '06142506670028', nombre: 'CORINA MARGARITA MENDEZ DE SOSA' },
                cuerpoDocumento: [{ descripcion: 'Otros ajustes a clientes' }],
                resumen: { totalPagar: 5092.30, condicionOperacion: 1 },
                apendice: [{ campo: 'ref', etiqueta: 'Referencia', valor: 'SAL-755343' }]
            };
            const resNc = await analyzePaymentReceiptWithAI({
                dteJson: ncJson,
                nombreOriginal: 'SALDO A FAVOR - CDS.json',
                ubicaciones: mockUbicaciones
            });
            assert.equal(resNc.es_nota_credito, true);
            assert.equal(resNc.metodo_pago, 'NOTA_CREDITO');
            assert.equal(resNc.id_ubicacion_sugerida, 8);
            assert.equal(resNc.referencia_interna, 'SAL-755343');

            const genJson = {
                identificacion: { tipoDte: '03', numeroControl: 'DTE-03-M001P001-000000000000056', fecEmi: '2026-12-01' },
                emisor: { nombre: 'SERVICIOS ADUANALES S.A. DE C.V.' },
                receptor: { nit: '06140705131021', nombre: 'ANDELSA, S.A. DE C.V.' },
                cuerpoDocumento: [{ descripcion: 'GESTION DE IMPORTACION' }],
                resumen: { totalPagar: 188.59, condicionOperacion: 2, pagos: [{ plazo: '02', periodo: 1 }] }
            };
            const resGen = await analyzePaymentReceiptWithAI({
                dteJson: genJson,
                nombreOriginal: 'andelsa_56.json',
                ubicaciones: mockUbicaciones
            });
            assert.equal(resGen.id_ubicacion_sugerida, 10);
            assert.equal(resGen.fecha_vencimiento, '2026-12-31');
            assert.equal(resGen.observacion_sugerida, 'DTE#56');

            assert.throws(() => parseElSalvadorDteJson('{"hello":"world"}'), /No corresponde|DTE/i);
            assert.throws(() => parseElSalvadorDteJson('{invalid json'), /formato válido/i);
        });

        it('debe verificar contratos del endpoint analizar-dte-json, CorreoCorporativo, ControlPagosModal y modales nuevos', () => {
            const opsSrc = fs.readFileSync(path.join(__dirname, '..', 'routes', 'operaciones.js'), 'utf8');
            assert.ok(opsSrc.includes("'/operaciones/recordatorios/analizar-dte-json'"));

            const mailSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', 'pages', 'CorreoCorporativo.jsx'), 'utf8');
            assert.ok(mailSrc.includes('enqueueDteHandoff'));
            assert.ok(mailSrc.includes('Enviar DTE a Control de Pagos'));

            const modalSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', 'components', 'ControlPagosModal.jsx'), 'utf8');
            assert.ok(modalSrc.includes('initialPreloadedReceipt'));

            const batchSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', 'components', 'DteBatchImportModal.jsx'), 'utf8');
            assert.ok(batchSrc.includes('/operaciones/recordatorios/analizar-dte-json'));
            assert.ok(batchSrc.includes('table-responsive'));

            const applySrc = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', 'components', 'AplicarComprobanteModal.jsx'), 'utf8');
            assert.ok(applySrc.includes('rankPendingMatchesForReceipt'));
        });
    });
});

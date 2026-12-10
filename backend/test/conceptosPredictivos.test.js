const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
    normalizeConceptText,
    computeSimilarityScore,
    suggestConcepts,
    getNextCodigo,
    listConceptos,
    createConcepto,
    updateConcepto,
    deactivateConcepto,
    registerConceptoUse
} = require('../services/conceptosPredictivosService');

const conceptosRouter = require('../routes/conceptos');

function createCatalogMockPool(initial = {}) {
    const state = {
        catalogo_conceptos: (initial.catalogo_conceptos || []).map((r, i) => ({
            id: r.id || i + 1,
            codigo: r.codigo || String(i + 1).padStart(4, '0'),
            descripcion: r.descripcion,
            descripcion_norm: r.descripcion_norm || normalizeConceptText(r.descripcion),
            empresa_id: r.empresa_id ?? null,
            banco_codigo: r.banco_codigo ?? null,
            tipo_movimiento: r.tipo_movimiento || 'AMBOS',
            tipo_remesa_id: r.tipo_remesa_id ?? null,
            cod_cta: r.cod_cta ?? null,
            palabras_clave: r.palabras_clave ?? null,
            usos_count: Number(r.usos_count || 0),
            ultimo_uso_at: r.ultimo_uso_at || null,
            activo: r.activo !== undefined ? Number(r.activo) : 1,
            created_by: r.created_by ?? null
        })),
        reglas: [...(initial.reglas || [])],
        movimientos_cuenta: [...(initial.movimientos_cuenta || [])],
        movimientos_global: [...(initial.movimientos_global || [])],
        cheques: [...(initial.cheques || [])],
        cuentas_bancarias: [...(initial.cuentas_bancarias || [])],
        queries: []
    };
    let nextId = state.catalogo_conceptos.reduce((m, r) => Math.max(m, Number(r.id || 0)), 0) + 1;

    const pool = {
        state,
        async query(sql, params = []) {
            state.queries.push({ sql, params });
            const upper = sql.replace(/\s+/g, ' ').trim().toUpperCase();

            if (upper.includes('FROM CUENTAS_BANCARIAS')) {
                const ctaId = Number(params[0]);
                const cta = state.cuentas_bancarias.find(c => Number(c.id) === ctaId);
                return [cta ? [cta] : []];
            }

            if (upper.includes('MAX(CAST(CODIGO AS UNSIGNED))')) {
                const nums = state.catalogo_conceptos
                    .map(c => String(c.codigo || '').trim())
                    .filter(c => /^\d+$/.test(c))
                    .map(c => parseInt(c, 10));
                const maxCod = nums.length > 0 ? Math.max(...nums) : null;
                return [[{ max_cod: maxCod, raw_max: maxCod ? String(maxCod).padStart(4, '0') : null }]];
            }

            if (upper.startsWith('SELECT ID, CODIGO, DESCRIPCION, DESCRIPCION_NORM') && upper.includes('FROM CATALOGO_CONCEPTOS')) {
                return [state.catalogo_conceptos.filter(c => Number(c.activo) === 1)];
            }

            if (upper.includes('FROM CONCILIACION_REGLAS_CLASIFICACION')) {
                return [state.reglas.filter(r => Number(r.activo ?? 1) === 1)];
            }

            if (upper.includes('FROM MOVIMIENTOS_BANCARIOS') && upper.includes('WHERE CUENTA_BANCARIA_ID = ?')) {
                const ctaId = Number(params[0]);
                return [state.movimientos_cuenta.filter(m => !m.cuenta_bancaria_id || Number(m.cuenta_bancaria_id) === ctaId)];
            }

            if (upper.includes('FROM MOVIMIENTOS_BANCARIOS')) {
                return [state.movimientos_global];
            }

            if (upper.includes('FROM CHEQUES')) {
                return [state.cheques];
            }

            if (upper.startsWith('SELECT COUNT(*) AS TOTAL FROM CATALOGO_CONCEPTOS')) {
                return [[{ total: state.catalogo_conceptos.length }]];
            }

            if (upper.startsWith('SELECT C.*') && upper.includes('FROM CATALOGO_CONCEPTOS')) {
                return [state.catalogo_conceptos.map(c => ({ ...c, empresa_nombre: null, tipo_remesa_codigo: null, tipo_remesa_descripcion: null }))];
            }

            if (upper === 'SELECT * FROM CATALOGO_CONCEPTOS WHERE ID = ? LIMIT 1') {
                const found = state.catalogo_conceptos.find(c => Number(c.id) === Number(params[0]));
                return [found ? [found] : []];
            }

            if (upper === 'SELECT * FROM CATALOGO_CONCEPTOS WHERE DESCRIPCION_NORM = ? LIMIT 1') {
                const found = state.catalogo_conceptos.find(c => c.descripcion_norm === params[0]);
                return [found ? [found] : []];
            }

            if (upper.startsWith('SELECT ID, CODIGO, DESCRIPCION FROM CATALOGO_CONCEPTOS WHERE (CODIGO = ? OR DESCRIPCION_NORM = ?) AND ID <> ?')) {
                const [cod, norm, excludeId] = params;
                const found = state.catalogo_conceptos.find(
                    c => Number(c.id) !== Number(excludeId) && (c.codigo === cod || c.descripcion_norm === norm)
                );
                return [found ? [found] : []];
            }

            if (upper.startsWith('SELECT ID, CODIGO, DESCRIPCION FROM CATALOGO_CONCEPTOS WHERE CODIGO = ? OR DESCRIPCION_NORM = ?')) {
                const [cod, norm] = params;
                const found = state.catalogo_conceptos.find(c => c.codigo === cod || c.descripcion_norm === norm);
                return [found ? [found] : []];
            }

            if (upper.startsWith('INSERT INTO CATALOGO_CONCEPTOS')) {
                const hasInitialUse = upper.includes('NOW()');
                const [
                    codigo,
                    descripcion,
                    descripcion_norm,
                    empresa_id,
                    banco_codigo,
                    tipo_movimiento,
                    tipo_remesa_id,
                    cod_cta,
                    palabras_clave_or_activo
                ] = params;

                const row = {
                    id: nextId++,
                    codigo,
                    descripcion,
                    descripcion_norm,
                    empresa_id,
                    banco_codigo,
                    tipo_movimiento,
                    tipo_remesa_id,
                    cod_cta,
                    palabras_clave: hasInitialUse ? null : palabras_clave_or_activo,
                    usos_count: hasInitialUse ? 1 : 0,
                    ultimo_uso_at: hasInitialUse ? new Date().toISOString() : null,
                    activo: hasInitialUse ? 1 : Number(params[9] ?? 1),
                    created_by: hasInitialUse ? (params[8] ?? null) : (params[10] ?? null)
                };
                state.catalogo_conceptos.push(row);
                return [{ insertId: row.id }];
            }

            if (upper.startsWith('UPDATE CATALOGO_CONCEPTOS SET USOS_COUNT')) {
                const [codCta, tipoRemesaId, id] = params;
                const found = state.catalogo_conceptos.find(c => Number(c.id) === Number(id));
                if (found) {
                    found.usos_count = Number(found.usos_count || 0) + 1;
                    found.ultimo_uso_at = new Date().toISOString();
                    found.activo = 1;
                    if (!found.cod_cta && codCta) found.cod_cta = codCta;
                    if (!found.tipo_remesa_id && tipoRemesaId) found.tipo_remesa_id = tipoRemesaId;
                }
                return [{ affectedRows: found ? 1 : 0 }];
            }

            if (upper.startsWith('UPDATE CATALOGO_CONCEPTOS SET ACTIVO = 0 WHERE ID = ?')) {
                const found = state.catalogo_conceptos.find(c => Number(c.id) === Number(params[0]));
                if (found) found.activo = 0;
                return [{ affectedRows: found ? 1 : 0 }];
            }

            if (upper.startsWith('UPDATE CATALOGO_CONCEPTOS SET CODIGO = ?')) {
                const [codigo, descripcion, descripcion_norm, empresa_id, banco_codigo, tipo_movimiento, tipo_remesa_id, cod_cta, palabras_clave, activo, id] = params;
                const found = state.catalogo_conceptos.find(c => Number(c.id) === Number(id));
                if (found) {
                    Object.assign(found, {
                        codigo,
                        descripcion,
                        descripcion_norm,
                        empresa_id,
                        banco_codigo,
                        tipo_movimiento,
                        tipo_remesa_id,
                        cod_cta,
                        palabras_clave,
                        activo
                    });
                }
                return [{ affectedRows: found ? 1 : 0 }];
            }

            throw new Error(`Unexpected SQL in mock pool: ${sql}`);
        }
    };

    return pool;
}

describe('Motor Predictivo de Conceptos Bancarios', () => {
    it('expone un router Express válido', () => {
        assert.equal(typeof conceptosRouter, 'function');
        assert.ok(Array.isArray(conceptosRouter.stack));
        assert.ok(conceptosRouter.stack.length >= 6);
    });

    it('normaliza textos quitando tildes, puntuación y colapsando espacios', () => {
        assert.equal(normalizeConceptText('  Liquidación Prómerica - Desvío  '), 'LIQUIDACION PROMERICA DESVIO');
        assert.equal(normalizeConceptText('Pago de Préstamo #01/2026'), 'PAGO DE PRESTAMO 01 2026');
        assert.equal(normalizeConceptText(null), '');
    });

    it('tolera typos comunes con Levenshtein (promerika, versatek, afilado)', () => {
        const sProm = computeSimilarityScore('PROMERIKA', 'LIQUIDACION PROMERICA', '');
        const sVers = computeSimilarityScore('VERSATEK', 'LIQUIDACION VERSATEC', '');
        const sAfil = computeSimilarityScore('AFILADO', 'COMISION AFILIADO BAC', '');
        const sUnrel = computeSimilarityScore('PROMERIKA', 'COMPRA DE CHEQUERA', '');

        assert.ok(sProm >= 65, `Se esperaba score alto para promerika, obtenido ${sProm}`);
        assert.ok(sVers >= 65, `Se esperaba score alto para versatek, obtenido ${sVers}`);
        assert.ok(sAfil >= 60, `Se esperaba score alto para afilado, obtenido ${sAfil}`);
        assert.ok(sUnrel < 30, `Se esperaba score bajo para concepto no relacionado, obtenido ${sUnrel}`);
    });

    it('rankea contextualmente por extracto bancario (Versatec Miraflores, AFP Crecer, Promerica Desvío)', async () => {
        const pool = createCatalogMockPool({
            catalogo_conceptos: [
                {
                    id: 1,
                    codigo: '0570',
                    descripcion: 'LIQUIDACION VERSATEC MIRAFLORES',
                    tipo_movimiento: 'ABONO',
                    cod_cta: '110201',
                    tipo_remesa_id: 10,
                    palabras_clave: 'POS FLOTA VERSATEC MIRAFLORES',
                    usos_count: 15
                },
                {
                    id: 2,
                    codigo: '0571',
                    descripcion: 'LIQUIDACION VERSATEC DESVIO',
                    tipo_movimiento: 'ABONO',
                    cod_cta: '110202',
                    tipo_remesa_id: 10,
                    palabras_clave: 'POS FLOTA VERSATEC DESVIO',
                    usos_count: 25
                },
                {
                    id: 3,
                    codigo: '0574',
                    descripcion: 'LIQUIDACION PROMERICA DESVIO',
                    tipo_movimiento: 'ABONO',
                    banco_codigo: 'PROMERICA',
                    cod_cta: '110203',
                    tipo_remesa_id: 10,
                    palabras_clave: 'ABONO POS PROMERICA DESVIO',
                    usos_count: 12
                },
                {
                    id: 4,
                    codigo: '0575',
                    descripcion: 'LIQUIDACION PROMERICA MIRAFLORES',
                    tipo_movimiento: 'ABONO',
                    banco_codigo: 'PROMERICA',
                    cod_cta: '110204',
                    tipo_remesa_id: 10,
                    palabras_clave: 'ABONO POS PROMERICA MIRAFLORES',
                    usos_count: 20
                },
                {
                    id: 5,
                    codigo: '0583',
                    descripcion: 'AFP CRECER',
                    tipo_movimiento: 'CARGO',
                    cod_cta: '210401',
                    tipo_remesa_id: 12,
                    palabras_clave: 'PLANILLA AFP CRECER PAGO',
                    usos_count: 30
                },
                {
                    id: 6,
                    codigo: '0584',
                    descripcion: 'PAGO DE PRESTAMO',
                    tipo_movimiento: 'CARGO',
                    cod_cta: '220101',
                    tipo_remesa_id: 12,
                    usos_count: 50
                }
            ]
        });

        const resVersatec = await suggestConcepts(pool, {
            q: '',
            concepto_banco: 'LIQ POS VERSATEC MIRAFLORES',
            signo: 'ABONO',
            limit: 5
        });
        assert.ok(resVersatec.length > 0);
        assert.equal(resVersatec[0].codigo, '0570');
        assert.equal(resVersatec[0].descripcion, 'LIQUIDACION VERSATEC MIRAFLORES');
        assert.match(resVersatec[0].motivo, /extracto/i);

        const resAfp = await suggestConcepts(pool, {
            q: '',
            concepto_banco: 'PAGO AFP CRECER',
            signo: 'CARGO',
            limit: 5
        });
        assert.ok(resAfp.length > 0);
        assert.equal(resAfp[0].codigo, '0583');
        assert.equal(resAfp[0].descripcion, 'AFP CRECER');

        const resPromerica = await suggestConcepts(pool, {
            q: '',
            concepto_banco: 'ABONO PROMERICA DESVIO',
            banco_codigo: 'PROMERICA',
            signo: 'ABONO',
            limit: 5
        });
        assert.ok(resPromerica.length > 0);
        assert.equal(resPromerica[0].codigo, '0574');
        assert.equal(resPromerica[0].descripcion, 'LIQUIDACION PROMERICA DESVIO');

        // Búsqueda con typo sobre el catálogo
        const resTypo = await suggestConcepts(pool, { q: 'promerika', limit: 5 });
        assert.ok(resTypo.length > 0);
        assert.ok(resTypo[0].descripcion.includes('PROMERICA'));
    });

    it('aplica boost por regla IA y deduplica priorizando regla_ia > catalogo > historico_cuenta > historico_global', async () => {
        const pool = createCatalogMockPool({
            catalogo_conceptos: [
                {
                    id: 10,
                    codigo: '0572',
                    descripcion: 'LIQUIDACION PROMERICA CHALCHUAPA',
                    tipo_movimiento: 'ABONO',
                    cod_cta: '110205',
                    tipo_remesa_id: 10,
                    usos_count: 8
                },
                {
                    id: 11,
                    codigo: '0590',
                    descripcion: 'COMISION BANCARIA MENSUAL',
                    tipo_movimiento: 'CARGO',
                    cod_cta: '510101',
                    usos_count: 3
                }
            ],
            reglas: [
                {
                    id: 77,
                    banco_codigo: 'PROMERICA',
                    nombre: 'Regla Liquidación Chalchuapa',
                    patron: 'LIQ POS CHALCHUAPA',
                    tipo_match: 'CONTAINS',
                    tipo_movimiento: 'ABONO',
                    signo: 'ABONO',
                    tipo_remesa_id: 10,
                    concepto_limpio: 'LIQUIDACION PROMERICA CHALCHUAPA',
                    cod_cta: '110205',
                    prioridad: 10,
                    activo: 1
                }
            ],
            movimientos_cuenta: [
                {
                    cuenta_bancaria_id: 5,
                    concepto: 'LIQUIDACION PROMERICA CHALCHUAPA',
                    cod_cta: '110205',
                    tipo_remesa_id: 10,
                    freq: 14,
                    ultima_fecha: new Date().toISOString()
                },
                {
                    cuenta_bancaria_id: 5,
                    concepto: 'TRANSFERENCIA ENTRE CUENTAS',
                    cod_cta: '110999',
                    tipo_remesa_id: 11,
                    freq: 9,
                    ultima_fecha: new Date().toISOString()
                }
            ],
            movimientos_global: [
                {
                    concepto: 'LIQUIDACION PROMERICA CHALCHUAPA',
                    cod_cta: '110205',
                    tipo_remesa_id: 10,
                    freq: 40,
                    ultima_fecha: new Date().toISOString()
                },
                {
                    concepto: 'TRANSFERENCIA ENTRE CUENTAS',
                    cod_cta: '110999',
                    tipo_remesa_id: 11,
                    freq: 30,
                    ultima_fecha: new Date().toISOString()
                }
            ]
        });

        const results = await suggestConcepts(pool, {
            q: '',
            cuenta_bancaria_id: 5,
            banco_codigo: 'PROMERICA',
            signo: 'ABONO',
            concepto_banco: 'CR LIQ POS CHALCHUAPA 9981',
            limit: 10
        });

        const chalchuapaMatches = results.filter(
            r => r.descripcion_norm === 'LIQUIDACION PROMERICA CHALCHUAPA'
        );
        assert.equal(chalchuapaMatches.length, 1, 'Debe deduplicar por descripcion_norm');
        assert.equal(chalchuapaMatches[0].fuente, 'regla_ia');
        assert.equal(chalchuapaMatches[0].codigo, '0572', 'Debe conservar codigo del catálogo al deduplicar');
        assert.equal(chalchuapaMatches[0].cod_cta, '110205');
        assert.equal(chalchuapaMatches[0].tipo_remesa_id, 10);
        assert.ok(chalchuapaMatches[0].score >= 86);
        assert.match(chalchuapaMatches[0].motivo, /Regla IA/);

        const resultsEmptySearch = await suggestConcepts(pool, {
            q: '',
            cuenta_bancaria_id: 5,
            limit: 10
        });
        const transferMatch = resultsEmptySearch.find(r => r.descripcion_norm === 'TRANSFERENCIA ENTRE CUENTAS');
        assert.ok(transferMatch);
        assert.equal(transferMatch.fuente, 'historico_cuenta', 'historico_cuenta debe vencer a historico_global');
    });

    it('calcula getNextCodigo secuencial con padding de 4 dígitos', async () => {
        const emptyPool = createCatalogMockPool({ catalogo_conceptos: [] });
        assert.equal(await getNextCodigo(emptyPool), '0001');

        const seededPool = createCatalogMockPool({
            catalogo_conceptos: [
                { id: 1, codigo: '0597', descripcion: 'CONCEPTO PREVIO' },
                { id: 2, codigo: 'ABC-1', descripcion: 'NO NUMERICO' }
            ]
        });
        assert.equal(await getNextCodigo(seededPool), '0598');
    });

    it('soporta CRUD completo y registerConceptoUse (incremento y auto-aprendizaje)', async () => {
        const pool = createCatalogMockPool({
            catalogo_conceptos: [
                { id: 1, codigo: '0597', descripcion: 'PAGO DE VIGILANCIA', usos_count: 2 }
            ]
        });

        const listRes = await listConceptos(pool, {});
        assert.equal(listRes.items.length, 1);

        const created = await createConcepto(pool, {
            descripcion: 'Pago de Máquinas YVR',
            tipo_movimiento: 'cargo',
            cod_cta: '510200',
            palabras_clave: 'yvr, maquinas'
        }, 99);
        assert.equal(created.codigo, '0598');
        assert.equal(created.descripcion, 'PAGO DE MÁQUINAS YVR');
        assert.equal(created.descripcion_norm, 'PAGO DE MAQUINAS YVR');
        assert.equal(created.tipo_movimiento, 'CARGO');

        await assert.rejects(
            () => createConcepto(pool, { descripcion: 'pago de maquinas yvr' }, 99),
            /Ya existe un concepto equivalente/
        );

        const updated = await updateConcepto(pool, created.id, {
            cod_cta: '510299',
            palabras_clave: 'YVR ACTUALIZADO'
        });
        assert.equal(updated.after.cod_cta, '510299');

        const incRes = await registerConceptoUse(pool, {
            id: created.id,
            cod_cta: '510299'
        });
        assert.equal(incRes.action, 'incremented');
        assert.equal(incRes.concepto.usos_count, 1);

        const autoRes = await registerConceptoUse(pool, {
            descripcion: 'Liquidación App Puma Pris',
            tipo_movimiento: 'ABONO',
            cod_cta: '110300',
            userId: 99
        });
        assert.equal(autoRes.action, 'created');
        assert.equal(autoRes.concepto.codigo, '0599');
        assert.equal(autoRes.concepto.usos_count, 1);

        const deactRes = await deactivateConcepto(pool, created.id);
        assert.equal(deactRes.after.activo, 0);
    });
});

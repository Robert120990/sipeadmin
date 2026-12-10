const express = require('express');
const router = express.Router();
const dbModule = require('../../db');
const { authenticateToken, requirePermission } = require('../../middleware/auth');
const { sendSafeError } = require('../../utils/errorHandler');
const { getElSalvadorTodayYMD } = require('../../utils/dateSv');
const {
    round2,
    parseStrictPositiveAmount,
    parseStrictDBDate,
    isDateInClosedPeriod,
    recordBankAudit,
    beginIdempotentRequest,
    saveIdempotentResponse,
    emitBankUpdate
} = require('../../services/bancosIntegrityService');
const {
    toDisplayDate,
    withRetry,
    conciliacionViewPerms,
    conciliacionManagePerms,
    isNoSuchTableError,
    getIdempotencyKey,
    cleanupPendingIdempotency
} = require('./conciliacionShared');

// ── Cruces Agrupados N-a-1 / 1-a-N / N-a-M (R4.2) ───────────────────────────
router.get('/cruces', authenticateToken, requirePermission(conciliacionViewPerms), async (req, res) => {
    const cuentaFilter = req.query.cuenta_id || req.query.cuenta_bancaria_id
        ? parseInt(req.query.cuenta_id || req.query.cuenta_bancaria_id, 10)
        : null;
    const estadoFilter = req.query.estado ? String(req.query.estado).trim().toUpperCase() : null;
    const limit = Math.min(1000, Math.max(1, parseInt(req.query.limit, 10) || 200));

    try {
        const db = dbModule.getDb();
        let cruces = [];
        let items = [];
        try {
            const whereParts = [];
            const queryParams = [];
            if (Number.isInteger(cuentaFilter) && cuentaFilter > 0) {
                whereParts.push('cuenta_bancaria_id = ?');
                queryParams.push(cuentaFilter);
            }
            if (estadoFilter && estadoFilter !== 'TODOS') {
                whereParts.push('estado = ?');
                queryParams.push(estadoFilter);
            }
            const whereSql = whereParts.length > 0 ? `WHERE ${whereParts.join(' AND ')} ` : '';
            queryParams.push(limit);

            const [cRows] = await withRetry(() => db.query(
                `SELECT * FROM conciliacion_cruces ${whereSql}ORDER BY fecha_aplicado DESC, id DESC LIMIT ?`,
                queryParams
            ));
            cruces = cRows || [];

            if (Number.isInteger(cuentaFilter) && cuentaFilter > 0) {
                cruces = cruces.filter((c) => Number(c.cuenta_bancaria_id) === cuentaFilter);
            }
            if (estadoFilter && estadoFilter !== 'TODOS') {
                cruces = cruces.filter((c) => String(c.estado || '').toUpperCase() === estadoFilter);
            }
            if (cruces.length > limit) {
                cruces = cruces.slice(0, limit);
            }

            const cruceIds = [...new Set(cruces.map((c) => Number(c.id)).filter((id) => Number.isInteger(id) && id > 0))];
            if (cruceIds.length > 0) {
                const CHUNK_SIZE = 200;
                for (let i = 0; i < cruceIds.length; i += CHUNK_SIZE) {
                    const chunk = cruceIds.slice(i, i + CHUNK_SIZE);
                    const [iRows] = await withRetry(() => db.query(
                        `SELECT * FROM conciliacion_cruce_items WHERE cruce_id IN (${chunk.map(() => '?').join(',')}) ORDER BY id ASC`,
                        chunk
                    ));
                    if (iRows && iRows.length > 0) {
                        items.push(...iRows);
                    }
                }
            }
        } catch (errCruces) {
            if (!isNoSuchTableError(errCruces)) throw errCruces;
        }

        const itemsByCruce = new Map();
        for (const it of items) {
            const cid = Number(it.cruce_id);
            if (!itemsByCruce.has(cid)) itemsByCruce.set(cid, []);
            itemsByCruce.get(cid).push({
                ...it,
                monto: Number(it.monto || 0),
                fecha_ymd: parseStrictDBDate(it.fecha),
                fecha_display: toDisplayDate(it.fecha)
            });
        }

        const enriched = cruces.map((c) => ({
            ...c,
            id: Number(c.id),
            cuenta_bancaria_id: Number(c.cuenta_bancaria_id),
            monto_total: Number(c.monto_total || 0),
            fecha_aplicado_ymd: parseStrictDBDate(c.fecha_aplicado),
            fecha_aplicado_display: toDisplayDate(c.fecha_aplicado),
            items: itemsByCruce.get(Number(c.id)) || []
        }));

        res.json({ cruces: enriched, total: enriched.length });
    } catch (error) {
        sendSafeError(res, error, 'Error al consultar cruces agrupados');
    }
});

router.post('/cruces', authenticateToken, requirePermission(conciliacionManagePerms), async (req, res) => {
    const body = req.body || {};
    const cuentaId = parseInt(body.cuenta_bancaria_id || body.cuenta_id, 10);
    if (!Number.isInteger(cuentaId) || cuentaId <= 0) {
        return res.status(400).json({ message: 'Debe especificar una cuenta bancaria válida.' });
    }

    const tipoCruce = String(body.tipo_cruce || 'N_A_1').trim().toUpperCase();
    if (!['N_A_1', '1_A_N', 'N_A_M'].includes(tipoCruce)) {
        return res.status(400).json({ message: 'tipo_cruce inválido (use N_A_1, 1_A_N o N_A_M).' });
    }

    const explicitDireccion = body.direccion ? String(body.direccion).trim().toUpperCase() : null;
    if (explicitDireccion && explicitDireccion !== 'CARGO' && explicitDireccion !== 'ABONO') {
        return res.status(400).json({ message: 'direccion inválida (use CARGO o ABONO).' });
    }

    const dbFechaAplicado = parseStrictDBDate(body.fecha_aplicado || getElSalvadorTodayYMD());
    if (!dbFechaAplicado) {
        return res.status(400).json({ message: 'La fecha de aplicación del cruce no es válida.' });
    }

    const rawLibro = Array.isArray(body.libro_items)
        ? body.libro_items
        : (Array.isArray(body.libros_items) ? body.libros_items : []);
    let rawBanco = Array.isArray(body.banco_items) ? body.banco_items.slice() : [];

    if (tipoCruce === 'N_A_1' && rawBanco.length === 0 && (body.monto_banco !== undefined || body.referencia_banco)) {
        rawBanco = [{
            origen_tipo: 'EXTRACTO',
            documento: body.referencia_banco || null,
            fecha: dbFechaAplicado,
            concepto: body.concepto_banco || body.notas || 'MOVIMIENTO BANCARIO AGRUPADO',
            monto: body.monto_banco
        }];
    }

    if (rawLibro.length === 0 || rawBanco.length === 0) {
        return res.status(400).json({ message: 'Debe seleccionar elementos en libros y en banco para crear el cruce.' });
    }

    if (tipoCruce === 'N_A_1' && (rawLibro.length < 2 || rawBanco.length !== 1)) {
        return res.status(400).json({ message: 'Un cruce N_A_1 requiere al menos 2 registros en libros y exactamente 1 movimiento bancario.' });
    }
    if (tipoCruce === '1_A_N' && (rawLibro.length !== 1 || rawBanco.length < 2)) {
        return res.status(400).json({ message: 'Un cruce 1_A_N requiere exactamente 1 registro en libros y al menos 2 movimientos bancarios.' });
    }

    const libroItems = [];
    const seenEntityKeys = new Set();
    for (const raw of rawLibro) {
        const id = parseInt(raw?.id, 10);
        const origenTipo = String(raw?.origen_tipo || raw?.tipo || '').trim().toUpperCase();
        if (!Number.isInteger(id) || id <= 0 || (origenTipo !== 'MOV' && origenTipo !== 'CK')) {
            return res.status(400).json({ message: 'Todos los elementos de libro_items deben tener id válido y origen_tipo MOV o CK.' });
        }
        const key = `${origenTipo}_${id}`;
        if (seenEntityKeys.has(key)) {
            return res.status(400).json({ message: `Elemento duplicado en libro_items (${origenTipo} #${id}).` });
        }
        seenEntityKeys.add(key);
        libroItems.push({ id, origen_tipo: origenTipo });
    }

    const bancoItems = [];
    for (const raw of rawBanco) {
        const origenTipo = String(raw?.origen_tipo || (raw?.id ? '' : 'EXTRACTO')).trim().toUpperCase();
        const rawId = raw?.id !== undefined && raw?.id !== null ? parseInt(raw.id, 10) : null;
        if ((origenTipo === 'MOV' || origenTipo === 'CK') && Number.isInteger(rawId) && rawId > 0) {
            const key = `${origenTipo}_${rawId}`;
            if (seenEntityKeys.has(key)) {
                return res.status(400).json({ message: `Elemento duplicado entre lados del cruce (${origenTipo} #${rawId}).` });
            }
            seenEntityKeys.add(key);
            bancoItems.push({ isDbEntity: true, id: rawId, origen_tipo: origenTipo });
        } else {
            const montoNum = parseStrictPositiveAmount(raw?.monto);
            if (montoNum === null) {
                return res.status(400).json({ message: 'Todos los elementos de extracto en banco_items deben tener un monto mayor a $0.00.' });
            }
            const fechaItem = raw?.fecha_ymd || raw?.fecha ? parseStrictDBDate(raw.fecha_ymd || raw.fecha) : dbFechaAplicado;
            if (!fechaItem) {
                return res.status(400).json({ message: 'Fecha inválida en banco_items.' });
            }
            bancoItems.push({
                isDbEntity: false,
                origen_tipo: 'EXTRACTO',
                documento: raw?.documento ? String(raw.documento).trim().slice(0, 100) : null,
                fecha: fechaItem,
                concepto: String(raw?.concepto || raw?.descripcion || body.concepto_banco || 'EXTRACTO BANCARIO').trim().toUpperCase().slice(0, 255),
                monto: montoNum
            });
        }
    }

    const idempotencyKey = getIdempotencyKey(req);

    try {
        const txResult = await dbModule.withTransaction(async (conn) => {
            if (idempotencyKey) {
                const idem = await beginIdempotentRequest(conn, {
                    key: idempotencyKey,
                    scope: 'conciliacion_cruces_create',
                    userId: req.user?.id,
                    payload: { cuentaId, tipoCruce, explicitDireccion, dbFechaAplicado, libroItems, bancoItems }
                });
                if (idem.replayed) return { replayed: true, statusCode: idem.statusCode, body: idem.responseBody };
                if (idem.conflict) return { conflict: true };
            }

            const abortTx = async (errorStatus, errorBody) => {
                await cleanupPendingIdempotency(conn, idempotencyKey, 'conciliacion_cruces_create');
                return { errorStatus, errorBody };
            };

            const [[cuenta]] = await conn.query(
                'SELECT id, activa FROM cuentas_bancarias WHERE id = ? LIMIT 1',
                [cuentaId]
            );
            if (!cuenta) {
                return abortTx(404, { message: 'Cuenta bancaria no encontrada.' });
            }
            if (!cuenta.activa) {
                return abortTx(409, { message: 'La cuenta bancaria se encuentra inactiva.' });
            }

            const dbEntitiesAll = [
                ...libroItems.map((x) => ({ ...x, lado: 'LIBRO' })),
                ...bancoItems.filter((x) => x.isDbEntity).map((x) => ({ ...x, lado: 'BANCO' }))
            ];
            const movIds = dbEntitiesAll.filter((x) => x.origen_tipo === 'MOV').map((x) => x.id);
            const chkIds = dbEntitiesAll.filter((x) => x.origen_tipo === 'CK').map((x) => x.id);

            const movMap = new Map();
            if (movIds.length > 0) {
                const [rows] = await conn.query(
                    `SELECT id, cuenta_bancaria_id, fecha, fecha_aplicado, documento, concepto, monto, cargo, abono, deleted_at
                     FROM movimientos_bancarios WHERE id IN (${movIds.map(() => '?').join(',')}) FOR UPDATE`,
                    movIds
                );
                if ((rows || []).length !== movIds.length) {
                    return abortTx(404, { message: 'Uno o más movimientos bancarios del cruce no existen.' });
                }
                for (const m of rows) {
                    if (m.deleted_at) {
                        return abortTx(409, { message: `El movimiento #${m.id} fue eliminado.` });
                    }
                    if (Number(m.cuenta_bancaria_id) !== cuentaId) {
                        return abortTx(409, { message: `El movimiento #${m.id} no pertenece a la cuenta seleccionada.` });
                    }
                    if (m.fecha_aplicado) {
                        return abortTx(409, { message: `El movimiento #${m.id} ya se encuentra conciliado.` });
                    }
                    movMap.set(Number(m.id), m);
                }
            }

            const chkMap = new Map();
            if (chkIds.length > 0) {
                const [rows] = await conn.query(
                    `SELECT id, cuenta_bancaria_id, fecha, fecha_aplicado, cheque, concepto, valor, cheque_anulado, fue_noemitido, es_reservado, deleted_at
                     FROM cheques WHERE id IN (${chkIds.map(() => '?').join(',')}) FOR UPDATE`,
                    chkIds
                );
                if ((rows || []).length !== chkIds.length) {
                    return abortTx(404, { message: 'Uno o más cheques del cruce no existen.' });
                }
                for (const ch of rows) {
                    if (ch.deleted_at || ch.cheque_anulado || ch.fue_noemitido || ch.es_reservado) {
                        return abortTx(409, { message: `El cheque #${ch.cheque || ch.id} está anulado, reservado, eliminado o no emitido.` });
                    }
                    if (Number(ch.cuenta_bancaria_id) !== cuentaId) {
                        return abortTx(409, { message: `El cheque #${ch.cheque || ch.id} no pertenece a la cuenta seleccionada.` });
                    }
                    if (ch.fecha_aplicado) {
                        return abortTx(409, { message: `El cheque #${ch.cheque || ch.id} ya se encuentra conciliado.` });
                    }
                    chkMap.set(Number(ch.id), ch);
                }
            }

            // Verificar que ningún item esté ya en otro cruce ACTIVO
            const [activeCruces] = await conn.query(
                "SELECT id, cuenta_bancaria_id, estado FROM conciliacion_cruces WHERE cuenta_bancaria_id = ? AND estado = 'ACTIVO'",
                [cuentaId]
            );
            const activeIds = (activeCruces || [])
                .filter((c) => Number(c.cuenta_bancaria_id) === cuentaId && String(c.estado || '').toUpperCase() === 'ACTIVO')
                .map((c) => Number(c.id));
            if (activeIds.length > 0) {
                const [activeItems] = await conn.query(
                    `SELECT id, cruce_id, origen_tipo, entidad_id FROM conciliacion_cruce_items WHERE cruce_id IN (${activeIds.map(() => '?').join(',')})`,
                    activeIds
                );
                const activeIdSet = new Set(activeIds);
                for (const ci of (activeItems || [])) {
                    if (!activeIdSet.has(Number(ci.cruce_id))) continue;
                    const hit = dbEntitiesAll.find((e) => e.origen_tipo === ci.origen_tipo && Number(e.id) === Number(ci.entidad_id));
                    if (hit) {
                        return abortTx(409, {
                            message: `El documento ${hit.origen_tipo} #${hit.id} ya pertenece al cruce activo #${ci.cruce_id}.`,
                            cruce_id: Number(ci.cruce_id)
                        });
                    }
                }
            }

            // Verificar dirección consistente y sumar totales exactos
            const resolveEntityMeta = (item) => {
                if (item.origen_tipo === 'CK') {
                    const ch = chkMap.get(item.id);
                    return {
                        dir: 'CARGO',
                        monto: round2(ch.valor),
                        documento: String(ch.cheque || ''),
                        fecha: parseStrictDBDate(ch.fecha),
                        concepto: String(ch.concepto || '').slice(0, 255)
                    };
                }
                const m = movMap.get(item.id);
                const dir = Number(m.cargo || 0) > 0 ? 'CARGO' : 'ABONO';
                return {
                    dir,
                    monto: round2(m.monto || m.cargo || m.abono || 0),
                    documento: String(m.documento || ''),
                    fecha: parseStrictDBDate(m.fecha),
                    concepto: String(m.concepto || '').slice(0, 255)
                };
            };

            const firstLibroMeta = resolveEntityMeta(libroItems[0]);
            const resolvedDireccion = explicitDireccion || firstLibroMeta.dir;

            const itemsToInsert = [];

            let sumLibro = 0;
            for (const li of libroItems) {
                const meta = resolveEntityMeta(li);
                if (meta.dir !== resolvedDireccion) {
                    return abortTx(400, {
                        message: `Dirección incompatible: se esperaba ${resolvedDireccion} pero ${li.origen_tipo} #${li.id} es ${meta.dir}.`
                    });
                }
                sumLibro = round2(sumLibro + meta.monto);
                itemsToInsert.push({
                    lado: 'LIBRO',
                    origen_tipo: li.origen_tipo,
                    entidad_id: li.id,
                    documento: meta.documento,
                    fecha: meta.fecha,
                    concepto: meta.concepto,
                    monto: meta.monto
                });
            }

            let sumBanco = 0;
            for (const bi of bancoItems) {
                if (bi.isDbEntity) {
                    const meta = resolveEntityMeta(bi);
                    if (meta.dir !== resolvedDireccion) {
                        return abortTx(400, {
                            message: `Dirección incompatible en banco_items: se esperaba ${resolvedDireccion} pero ${bi.origen_tipo} #${bi.id} es ${meta.dir}.`
                        });
                    }
                    sumBanco = round2(sumBanco + meta.monto);
                    itemsToInsert.push({
                        lado: 'BANCO',
                        origen_tipo: bi.origen_tipo,
                        entidad_id: bi.id,
                        documento: meta.documento,
                        fecha: meta.fecha,
                        concepto: meta.concepto,
                        monto: meta.monto
                    });
                } else {
                    sumBanco = round2(sumBanco + bi.monto);
                    itemsToInsert.push({
                        lado: 'BANCO',
                        origen_tipo: 'EXTRACTO',
                        entidad_id: null,
                        documento: bi.documento,
                        fecha: bi.fecha,
                        concepto: bi.concepto,
                        monto: bi.monto
                    });
                }
            }

            const delta = round2(sumLibro - sumBanco);
            if (Math.abs(delta) > 0.005) {
                return abortTx(400, {
                    message: `Los montos del cruce agrupado no cuadran: Libros $${sumLibro.toFixed(2)} vs Banco $${sumBanco.toFixed(2)} (diferencia $${delta.toFixed(2)}).`,
                    sum_libro: sumLibro,
                    sum_banco: sumBanco,
                    delta
                });
            }

            // Verificar período cerrado únicamente contra la fecha de aplicación del cruce
            const lockCheck = await isDateInClosedPeriod(conn, cuentaId, [dbFechaAplicado]);
            if (lockCheck.closed) {
                return abortTx(423, {
                    message: `Período cerrado hasta ${toDisplayDate(lockCheck.lockedDate)}. Solicite reapertura para aplicar cruces en fecha ${toDisplayDate(lockCheck.offendingDate)}.`,
                    locked_until: lockCheck.lockedDate,
                    periodo_id: lockCheck.periodo?.id
                });
            }

            const firstBanco = itemsToInsert.find((x) => x.lado === 'BANCO');
            const refBanco = body.referencia_banco
                ? String(body.referencia_banco).trim().slice(0, 120)
                : (firstBanco?.documento ? String(firstBanco.documento).slice(0, 120) : null);
            const concBanco = body.concepto_banco
                ? String(body.concepto_banco).trim().slice(0, 255)
                : (firstBanco?.concepto ? String(firstBanco.concepto).slice(0, 255) : null);
            const notas = body.notas ? String(body.notas).trim().slice(0, 255) : null;
            const importacionId = body.importacion_id ? parseInt(body.importacion_id, 10) || null : null;

            const [cruceRes] = await conn.query(
                `INSERT INTO conciliacion_cruces
                    (cuenta_bancaria_id, tipo_cruce, direccion, monto_total, fecha_aplicado, estado,
                     importacion_id, referencia_banco, concepto_banco, notas, created_by)
                 VALUES (?, ?, ?, ?, ?, 'ACTIVO', ?, ?, ?, ?, ?)`,
                [
                    cuentaId,
                    tipoCruce,
                    resolvedDireccion,
                    sumLibro,
                    dbFechaAplicado,
                    importacionId,
                    refBanco,
                    concBanco,
                    notas,
                    req.user?.id || null
                ]
            );
            const cruceId = cruceRes.insertId;

            for (const it of itemsToInsert) {
                await conn.query(
                    `INSERT INTO conciliacion_cruce_items
                        (cruce_id, lado, origen_tipo, entidad_id, documento, fecha, concepto, monto)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                    [
                        cruceId,
                        it.lado,
                        it.origen_tipo,
                        it.entidad_id,
                        it.documento,
                        it.fecha,
                        it.concepto,
                        it.monto
                    ]
                );
            }

            if (movIds.length > 0) {
                for (const mid of movIds) {
                    await conn.query(
                        'UPDATE movimientos_bancarios SET fecha_aplicado = ?, conciliado_by = ?, conciliado_at = NOW(), version = version + 1 WHERE id = ? AND deleted_at IS NULL',
                        [dbFechaAplicado, req.user?.id || null, mid]
                    );
                }
            }
            if (chkIds.length > 0) {
                for (const cid of chkIds) {
                    await conn.query(
                        'UPDATE cheques SET fecha_aplicado = ?, conciliado_by = ?, conciliado_at = NOW(), version = version + 1 WHERE id = ? AND deleted_at IS NULL',
                        [dbFechaAplicado, req.user?.id || null, cid]
                    );
                }
            }

            const [[cruceRow]] = await conn.query('SELECT * FROM conciliacion_cruces WHERE id = ?', [cruceId]);

            await recordBankAudit(conn, {
                cuentaBancariaId: cuentaId,
                entidad: 'conciliacion_cruces',
                entidadId: cruceId,
                accion: 'CREAR_CRUCE_AGRUPADO',
                user: req.user,
                ipAddress: req.ip,
                after: {
                    cruce_id: cruceId,
                    tipo_cruce: tipoCruce,
                    direccion: resolvedDireccion,
                    monto_total: sumLibro,
                    fecha_aplicado: dbFechaAplicado,
                    items: itemsToInsert
                }
            });

            const respBody = {
                id: cruceId,
                message: `Cruce agrupado ${tipoCruce} registrado por $${sumLibro.toFixed(2)}.`,
                cruce: cruceRow || {
                    id: cruceId,
                    cuenta_bancaria_id: cuentaId,
                    tipo_cruce: tipoCruce,
                    direccion: resolvedDireccion,
                    monto_total: sumLibro,
                    fecha_aplicado: dbFechaAplicado,
                    estado: 'ACTIVO'
                },
                items: itemsToInsert
            };

            if (idempotencyKey) {
                await saveIdempotentResponse(conn, {
                    key: idempotencyKey,
                    scope: 'conciliacion_cruces_create',
                    statusCode: 201,
                    responseBody: respBody
                });
            }

            return { statusCode: 201, body: respBody, cuentaId };
        });

        if (txResult.conflict) {
            return res.status(409).json({ message: 'Solicitud duplicada en proceso. Espere unos segundos.' });
        }
        if (txResult.replayed) {
            return res.status(txResult.statusCode).json(txResult.body);
        }
        if (txResult.errorStatus) {
            return res.status(txResult.errorStatus).json(txResult.errorBody);
        }

        emitBankUpdate(req.io, 'conciliacion_updated', {
            cuenta_bancaria_id: txResult.cuentaId,
            accion: 'CRUCE_AGRUPADO',
            cruce_id: txResult.body.id,
            actor_user_id: req.user?.id || null
        });

        res.status(201).json(txResult.body);
    } catch (error) {
        sendSafeError(res, error, 'Error al registrar cruce agrupado');
    }
});

async function handleDesconciliarCruce(req, res) {
    const cruceId = parseInt(req.params.id, 10);
    if (!Number.isInteger(cruceId) || cruceId <= 0) {
        return res.status(400).json({ message: 'ID de cruce inválido.' });
    }

    try {
        const txResult = await dbModule.withTransaction(async (conn) => {
            const [[cruce]] = await conn.query(
                'SELECT * FROM conciliacion_cruces WHERE id = ? FOR UPDATE',
                [cruceId]
            );
            if (!cruce) {
                return { errorStatus: 404, errorBody: { message: 'Cruce agrupado no encontrado.' } };
            }
            if (String(cruce.estado || '').toUpperCase() !== 'ACTIVO') {
                return { errorStatus: 409, errorBody: { message: 'El cruce ya fue desconciliado previamente.' } };
            }

            const [items] = await conn.query(
                'SELECT * FROM conciliacion_cruce_items WHERE cruce_id = ?',
                [cruceId]
            );

            const datesToVerify = [parseStrictDBDate(cruce.fecha_aplicado)].filter(Boolean);

            const lockCheck = await isDateInClosedPeriod(conn, cruce.cuenta_bancaria_id, datesToVerify);
            if (lockCheck.closed) {
                return {
                    errorStatus: 423,
                    errorBody: {
                        message: `Período cerrado hasta ${toDisplayDate(lockCheck.lockedDate)}. Solicite reapertura para desconciliar este cruce.`,
                        locked_until: lockCheck.lockedDate,
                        periodo_id: lockCheck.periodo?.id
                    }
                };
            }

            await conn.query(
                `UPDATE conciliacion_cruces
                 SET estado = 'DESCONCILIADO', desconciliado_by = ?, desconciliado_at = NOW()
                 WHERE id = ?`,
                [req.user?.id || null, cruceId]
            );

            const movIds = [...new Set((items || []).filter((i) => i.origen_tipo === 'MOV' && i.entidad_id).map((i) => Number(i.entidad_id)))];
            const chkIds = [...new Set((items || []).filter((i) => i.origen_tipo === 'CK' && i.entidad_id).map((i) => Number(i.entidad_id)))];

            if (movIds.length > 0) {
                await conn.query(
                    `UPDATE movimientos_bancarios
                     SET fecha_aplicado = NULL, conciliado_by = NULL, conciliado_at = NULL, version = version + 1
                     WHERE id IN (${movIds.map(() => '?').join(',')}) AND deleted_at IS NULL`,
                    movIds
                );
                try {
                    await conn.query(
                        `UPDATE recordatorios_pagos_abonos
                         SET estado_conciliacion = 'PENDIENTE', movimiento_bancario_id = NULL
                         WHERE movimiento_bancario_id IN (${movIds.map(() => '?').join(',')}) AND estado_conciliacion = 'CONCILIADO'`,
                        movIds
                    );
                } catch (_) { /* tabla opcional */ }
            }

            if (chkIds.length > 0) {
                await conn.query(
                    `UPDATE cheques
                     SET fecha_aplicado = NULL, conciliado_by = NULL, conciliado_at = NULL, version = version + 1
                     WHERE id IN (${chkIds.map(() => '?').join(',')}) AND deleted_at IS NULL`,
                    chkIds
                );
                try {
                    await conn.query(
                        `UPDATE recordatorios_pagos_abonos
                         SET estado_conciliacion = 'PENDIENTE', cheque_id = NULL
                         WHERE cheque_id IN (${chkIds.map(() => '?').join(',')}) AND estado_conciliacion = 'CONCILIADO'`,
                        chkIds
                    );
                } catch (_) { /* tabla opcional */ }
            }

            await recordBankAudit(conn, {
                cuentaBancariaId: cruce.cuenta_bancaria_id,
                entidad: 'conciliacion_cruces',
                entidadId: cruceId,
                accion: 'DESCONCILIAR_CRUCE',
                user: req.user,
                ipAddress: req.ip,
                before: { estado: cruce.estado, fecha_aplicado: parseStrictDBDate(cruce.fecha_aplicado), movIds, chkIds },
                after: { estado: 'DESCONCILIADO' }
            });

            return {
                id: cruceId,
                cuentaId: cruce.cuenta_bancaria_id,
                movIds,
                chkIds
            };
        });

        if (txResult.errorStatus) {
            return res.status(txResult.errorStatus).json(txResult.errorBody);
        }

        emitBankUpdate(req.io, 'conciliacion_updated', {
            cuenta_bancaria_id: txResult.cuentaId,
            accion: 'DESCONCILIAR_CRUCE',
            cruce_id: cruceId,
            actor_user_id: req.user?.id || null
        });

        res.json({
            message: 'Cruce agrupado desconciliado y documentos revertidos a pendientes.',
            id: cruceId,
            estado: 'DESCONCILIADO'
        });
    } catch (error) {
        sendSafeError(res, error, 'Error al desconciliar cruce agrupado');
    }
}

router.post('/cruces/:id/desconciliar', authenticateToken, requirePermission(conciliacionManagePerms), handleDesconciliarCruce);
router.delete('/cruces/:id', authenticateToken, requirePermission(conciliacionManagePerms), handleDesconciliarCruce);

module.exports = router;

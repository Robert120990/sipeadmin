const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const EventEmitter = require('events');
const jwt = require('jsonwebtoken');

const {
    ENC_PREFIX,
    encryptConfigSecret,
    decryptConfigSecret,
    isEncryptedSecret
} = require('../utils/secretCrypto');

const {
    signUploadUrl,
    verifySignedUploadUrl
} = require('../utils/uploadSigner');

const authMiddleware = require('../middleware/auth');
const webExplorerRouter = require('../routes/webExplorer');
const remoteBrowserBridge = require('../services/remoteBrowserBridge');

// =========================================================================
// 1. Cifrado AES-256-GCM de secretos de configuración (secretCrypto)
// =========================================================================

test('secretCrypto: cifra con AES-256-GCM, es idempotente y mantiene retrocompatibilidad con texto plano', () => {
    const plain = 'Smtp$ecret#2026!';
    const enc1 = encryptConfigSecret(plain);
    const enc2 = encryptConfigSecret(plain);

    assert.ok(enc1.startsWith(ENC_PREFIX), 'Debe iniciar con prefijo enc:v1:');
    assert.ok(isEncryptedSecret(enc1));
    assert.notEqual(enc1, plain);
    assert.notEqual(enc1, enc2, 'Cada cifrado debe usar un IV aleatorio distinto');

    assert.equal(decryptConfigSecret(enc1), plain);
    assert.equal(decryptConfigSecret(enc2), plain);

    // Idempotencia
    assert.equal(encryptConfigSecret(enc1), enc1);

    // Retrocompatibilidad con contraseñas históricas en texto plano
    assert.equal(isEncryptedSecret('legacy_plaintext_pwd'), false);
    assert.equal(decryptConfigSecret('legacy_plaintext_pwd'), 'legacy_plaintext_pwd');

    // Valores vacíos o nulos
    assert.equal(encryptConfigSecret(''), '');
    assert.equal(encryptConfigSecret(null), null);
    assert.equal(decryptConfigSecret(''), '');
    assert.equal(decryptConfigSecret(null), null);

    // Detección de manipulación del auth tag
    const tampered = `${enc1.slice(0, -2)}${enc1.endsWith('aa') ? 'bb' : 'aa'}`;
    assert.throws(() => decryptConfigSecret(tampered));
});

// =========================================================================
// 2. Separación de dominio de clave en uploadSigner
// =========================================================================

test('uploadSigner: firma con subclave derivada y rechaza firmas creadas directamente con JWT_SECRET crudo', () => {
    const cleanPath = '/api/uploads/bancos/comprobante_prueba.pdf';
    const signed = signUploadUrl(cleanPath, 300);
    const parsed = new URL(`https://admin.sipesv.com${signed}`);
    const exp = parsed.searchParams.get('exp');
    const sig = parsed.searchParams.get('sig');

    assert.equal(verifySignedUploadUrl(cleanPath, exp, sig), true);

    // Firma creada con JWT_SECRET crudo (sin derivación de dominio) debe fallar
    const rawJwtSig = crypto
        .createHmac('sha256', authMiddleware.JWT_SECRET)
        .update(`${cleanPath}:${exp}`)
        .digest('hex');

    assert.notEqual(sig, rawJwtSig);
    assert.equal(verifySignedUploadUrl(cleanPath, exp, rawJwtSig), false);
});

// =========================================================================
// 3. JWT HS256 pinning y fail-closed en producción (auth.js)
// =========================================================================

test('auth: rechaza JWT con algoritmo distinto a HS256 (HS512 y alg=none)', () => {
    const hs512Token = jwt.sign({ id: 1, username: 'admin' }, authMiddleware.JWT_SECRET, { algorithm: 'HS512' });
    const headerNone = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const payloadNone = Buffer.from(JSON.stringify({ id: 1, username: 'admin' })).toString('base64url');
    const unsignedToken = `${headerNone}.${payloadNone}.`;

    for (const badToken of [hs512Token, unsignedToken]) {
        let statusCode = null;
        let nextCalled = false;
        const req = { headers: { authorization: `Bearer ${badToken}` } };
        const res = {
            status(code) {
                statusCode = code;
                return { json() {} };
            }
        };
        authMiddleware.authenticateToken(req, res, () => { nextCalled = true; });
        assert.equal(nextCalled, false);
        assert.equal(statusCode, 401);
    }
});

test('auth: resolveLiveUserAuthState falla cerrado (503) en NODE_ENV=production si la BD lanza error', async () => {
    const dbPath = require.resolve('../db');
    const origDb = require.cache[dbPath];
    const origNodeEnv = process.env.NODE_ENV;

    try {
        authMiddleware.invalidateUserAuthCache(9991);
        require.cache[dbPath] = {
            id: dbPath,
            filename: dbPath,
            loaded: true,
            exports: {
                getDbIfReady: () => ({
                    async query() {
                        throw new Error('ECONNREFUSED simulated DB outage');
                    }
                })
            }
        };

        process.env.NODE_ENV = 'production';
        const prodResult = await authMiddleware.resolveLiveUserAuthState({
            id: 9991,
            username: 'test_prod',
            status: 'active',
            tv: 1
        });
        assert.equal(prodResult.ok, false);
        assert.equal(prodResult.statusCode, 503);

        process.env.NODE_ENV = 'test';
        const nonProdResult = await authMiddleware.resolveLiveUserAuthState({
            id: 9991,
            username: 'test_prod',
            status: 'active',
            tv: 1
        });
        assert.equal(nonProdResult.ok, true);
    } finally {
        process.env.NODE_ENV = origNodeEnv;
        authMiddleware.invalidateUserAuthCache(9991);
        if (origDb) require.cache[dbPath] = origDb;
        else delete require.cache[dbPath];
    }
});

// =========================================================================
// 4. OCR Telegram: verifyReceiptInBankMovements usa documento + deleted_at IS NULL
// =========================================================================

test('telegramGeminiService: verifyReceiptInBankMovements consulta m.documento y m.deleted_at IS NULL (nunca m.referencia)', async () => {
    const dbPath = require.resolve('../db');
    const svcPath = require.resolve('../services/telegramGeminiService');
    const origDb = require.cache[dbPath];
    const origSvc = require.cache[svcPath];

    const executedSqls = [];
    try {
        require.cache[dbPath] = {
            id: dbPath,
            filename: dbPath,
            loaded: true,
            exports: {
                getDb: () => ({
                    async query(sql) {
                        executedSqls.push(String(sql));
                        return [[{ id: 77, documento: 'REF-9910', abono: 125.50, cuenta_nombre: 'BAC' }]];
                    }
                })
            }
        };
        delete require.cache[svcPath];
        const svc = require('../services/telegramGeminiService');

        const result = await svc.verifyReceiptInBankMovements({
            monto_usd: 125.50,
            referencia: 'REF-9910',
            fecha: '2026-12-25'
        });

        assert.equal(result.checked, true);
        assert.equal(result.found, true);
        assert.equal(result.movement.id, 77);
        assert.equal(executedSqls.length, 1);
        assert.match(executedSqls[0], /m\.deleted_at IS NULL/i);
        assert.match(executedSqls[0], /m\.documento/i);
        assert.doesNotMatch(executedSqls[0], /\bm\.referencia\b/i);
    } finally {
        if (origDb) require.cache[dbPath] = origDb;
        else delete require.cache[dbPath];
        if (origSvc) require.cache[svcPath] = origSvc;
        else delete require.cache[svcPath];
    }
});

// =========================================================================
// 5. Finanzas DELETE /pagos/:pagoId: bloqueo conciliado/contabilizado y soft-delete
// =========================================================================

function findRouteHandler(router, method, routePath) {
    const layer = router.stack.find((l) => l.route && l.route.path === routePath && l.route.methods[method]);
    assert.ok(layer, `No se encontró la ruta ${method.toUpperCase()} ${routePath}`);
    return layer.route.stack[layer.route.stack.length - 1].handle;
}

test('finanzas DELETE /pagos/:pagoId bloquea conciliados (409), contabilizados (409) y usa soft-delete + Socket.io si está libre', async () => {
    const dbPath = require.resolve('../db');
    const authPath = require.resolve('../middleware/auth');
    const finanzasPath = require.resolve('../routes/finanzas');
    const origDb = require.cache[dbPath];
    const origAuth = require.cache[authPath];
    const origFinanzas = require.cache[finanzasPath];

    let movRow = null;
    const executedQueries = [];

    const mockConn = {
        async query(sql, params = []) {
            const norm = String(sql).replace(/\s+/g, ' ').trim();
            executedQueries.push({ sql: norm, params });

            if (norm.includes('SELECT * FROM prestamos_pagos WHERE id = ? FOR UPDATE')) {
                return [[{ id: 42, prestamo_id: 10, fecha_pago: '2026-12-20', movimiento_bancario_id: 501 }]];
            }
            if (norm.includes('FROM movimientos_bancarios') && norm.includes('WHERE id = ? AND deleted_at IS NULL')) {
                return [movRow ? [movRow] : []];
            }
            if (norm.includes('FROM conciliacion_periodos')) {
                return [[]];
            }
            if (norm.startsWith('UPDATE movimientos_bancarios SET deleted_at = NOW()')) {
                return [{ affectedRows: 1 }];
            }
            if (norm.startsWith('INSERT INTO bancos_auditoria')) {
                return [{ insertId: 1 }];
            }
            if (norm.startsWith('DELETE FROM prestamos_pagos WHERE id = ?')) {
                return [{ affectedRows: 1 }];
            }
            if (norm.includes('SELECT monto_original FROM prestamos WHERE id = ? FOR UPDATE')) {
                return [[{ monto_original: 10000 }]];
            }
            if (norm.includes('SELECT id, monto_capital FROM prestamos_pagos WHERE prestamo_id = ?')) {
                return [[]];
            }
            if (norm.startsWith('UPDATE prestamos SET estado = ?')) {
                return [{ affectedRows: 1 }];
            }
            return [[]];
        }
    };

    try {
        require.cache[dbPath] = {
            id: dbPath,
            filename: dbPath,
            loaded: true,
            exports: {
                getDb: () => mockConn,
                withTransaction: async (fn) => fn(mockConn)
            }
        };
        require.cache[authPath] = {
            id: authPath,
            filename: authPath,
            loaded: true,
            exports: {
                ...authMiddleware,
                authenticateToken: (_req, _res, next) => next(),
                requirePermission: () => (_req, _res, next) => next()
            }
        };
        delete require.cache[finanzasPath];
        const finanzasRouter = require('../routes/finanzas');
        const deleteHandler = findRouteHandler(finanzasRouter, 'delete', '/pagos/:pagoId');

        const invokeDelete = async (emittedEvents) => {
            let statusCode = 200;
            let body = null;
            const req = {
                params: { pagoId: '42' },
                user: { id: 7, username: 'admin' },
                ip: '127.0.0.1',
                io: {
                    emit(event, payload) {
                        emittedEvents.push({ event, payload });
                    }
                }
            };
            const res = {
                status(code) {
                    statusCode = code;
                    return { json(data) { body = data; } };
                },
                json(data) {
                    body = data;
                }
            };
            await deleteHandler(req, res);
            return { statusCode, body };
        };

        // Caso A: movimiento ya conciliado -> 409
        movRow = { id: 501, cuenta_bancaria_id: 9, fecha: '2026-12-20', fecha_aplicado: '2026-12-21', es_contabilizado: 0, num_partida: null };
        const resConciliado = await invokeDelete([]);
        assert.equal(resConciliado.statusCode, 409);
        assert.match(resConciliado.body.message, /conciliado/i);

        // Caso B: movimiento ya contabilizado -> 409
        movRow = { id: 501, cuenta_bancaria_id: 9, fecha: '2026-12-20', fecha_aplicado: null, es_contabilizado: 1, num_partida: 'P-100' };
        const resContabilizado = await invokeDelete([]);
        assert.equal(resContabilizado.statusCode, 409);
        assert.match(resContabilizado.body.message, /contabilizado/i);

        // Caso C: movimiento libre -> soft-delete (nunca hard DELETE) + eventos Socket.io
        executedQueries.length = 0;
        const emittedEvents = [];
        movRow = { id: 501, cuenta_bancaria_id: 9, fecha: '2026-12-20', fecha_aplicado: null, es_contabilizado: 0, num_partida: null };
        const resOk = await invokeDelete(emittedEvents);
        assert.equal(resOk.statusCode, 200);

        assert.equal(
            executedQueries.some((q) => q.sql.startsWith('DELETE FROM movimientos_bancarios')),
            false,
            'Nunca debe hacer hard DELETE en movimientos_bancarios'
        );
        assert.equal(
            executedQueries.some((q) => q.sql.startsWith('UPDATE movimientos_bancarios SET deleted_at = NOW()')),
            true,
            'Debe hacer soft-delete con deleted_at = NOW()'
        );
        assert.ok(emittedEvents.some((e) => e.event === 'movimientos_updated'));
        assert.ok(emittedEvents.some((e) => e.event === 'conciliacion_updated'));
    } finally {
        if (origDb) require.cache[dbPath] = origDb;
        else delete require.cache[dbPath];
        if (origAuth) require.cache[authPath] = origAuth;
        else delete require.cache[authPath];
        if (origFinanzas) require.cache[finanzasPath] = origFinanzas;
        else delete require.cache[finanzasPath];
    }
});

// =========================================================================
// 6. Web Explorer: assertPublicHostDns (anti-rebinding) y cuotas por usuario
// =========================================================================

test('webExplorer: assertPublicHostDns devuelve IP pública fijada y bloquea IPs privadas', async () => {
    const pinned = await webExplorerRouter.assertPublicHostDns('example.com', async () => [
        { address: '93.184.216.34', family: 4 }
    ]);
    assert.deepEqual(pinned, { address: '93.184.216.34', family: 4 });

    await assert.rejects(
        () => webExplorerRouter.assertPublicHostDns('evil.example.com', async () => [
            { address: '93.184.216.34', family: 4 },
            { address: '169.254.169.254', family: 4 }
        ]),
        (err) => err.status === 403
    );
});

test('webExplorer: persistCapturedFileOnServer rechaza con 413 al superar cuota de archivos o de bytes por usuario', async () => {
    const mkPool = (fileCount, totalBytes) => ({
        async query(sql) {
            if (String(sql).includes('CREATE TABLE')) return [{}];
            if (String(sql).includes('COUNT(*) AS file_count')) {
                return [[{ file_count: fileCount, total_bytes: totalBytes }]];
            }
            return [{}];
        }
    });

    await assert.rejects(
        () => webExplorerRouter.persistCapturedFileOnServer({
            pool: mkPool(webExplorerRouter.MAX_CAPTURES_PER_USER, 1024),
            user: { id: 55, username: 'tester' },
            buffer: Buffer.from('pdf-content'),
            filename: 'doc.pdf',
            mimeType: 'application/pdf'
        }),
        (err) => err.status === 413
    );

    await assert.rejects(
        () => webExplorerRouter.persistCapturedFileOnServer({
            pool: mkPool(2, webExplorerRouter.MAX_STORAGE_BYTES_PER_USER - 4),
            user: { id: 55, username: 'tester' },
            buffer: Buffer.from('1234567890'),
            filename: 'doc.pdf',
            mimeType: 'application/pdf'
        }),
        (err) => err.status === 413
    );
});

// =========================================================================
// 7. Remote Browser Bridge: validación SSRF en start/navigate y límites por rol
// =========================================================================

test('remoteBrowserBridge: valida URLs en remote_browser:start y remote_browser:navigate y calcula límite de pestañas', () => {
    const origUrl = process.env.REMOTE_BROWSER_URL;
    const origKey = process.env.REMOTE_BROWSER_API_KEY;
    try {
        process.env.REMOTE_BROWSER_URL = 'http://127.0.0.1:49999';
        process.env.REMOTE_BROWSER_API_KEY = 'test-key';

        assert.equal(remoteBrowserBridge.getMaxTabsForUser({ id: 2, role: 'Asistente' }), 2);
        assert.equal(remoteBrowserBridge.getMaxTabsForUser({ id: 1, role: 'Administrator' }), 4);

        const fakeSocket = new EventEmitter();
        fakeSocket.id = 'sock-test-1';
        fakeSocket.user = { id: 88, role: 'Asistente' };
        const emitted = [];
        fakeSocket.emit = function (ev, data) {
            if (ev.startsWith('remote_browser:')) {
                emitted.push({ ev, data });
                return true;
            }
            return EventEmitter.prototype.emit.call(this, ev, data);
        };

        remoteBrowserBridge.registerRemoteBrowserSocketEvents(fakeSocket);

        // SSRF bloqueado en start
        EventEmitter.prototype.emit.call(fakeSocket, 'remote_browser:start', {
            tabId: 't1',
            url: 'http://169.254.169.254/latest/meta-data/'
        });
        assert.equal(emitted.length, 1);
        assert.equal(emitted[0].ev, 'remote_browser:error');
        assert.equal(remoteBrowserBridge.getActiveRemoteTabCount(88), 0);

        // SSRF bloqueado en navigate
        EventEmitter.prototype.emit.call(fakeSocket, 'remote_browser:navigate', {
            tabId: 't1',
            url: 'http://127.0.0.1:5001/api/health'
        });
        assert.equal(emitted.length, 2);
        assert.equal(emitted[1].ev, 'remote_browser:error');
    } finally {
        if (origUrl === undefined) delete process.env.REMOTE_BROWSER_URL;
        else process.env.REMOTE_BROWSER_URL = origUrl;
        if (origKey === undefined) delete process.env.REMOTE_BROWSER_API_KEY;
        else process.env.REMOTE_BROWSER_API_KEY = origKey;
    }
});

// =========================================================================
// 8. Regresión estática: CSP sin unsafe-eval/unsafe-inline y filtros deleted_at
// =========================================================================

test('hardening estático: server.js sin unsafe-inline/unsafe-eval en scriptSrc y conceptosPredictivosService filtra deleted_at', () => {
    const serverSrc = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
    const scriptSrcLine = serverSrc.split('\n').find((l) => l.includes('scriptSrc:'));
    assert.ok(scriptSrcLine, 'Debe existir directiva scriptSrc en Helmet CSP');
    assert.doesNotMatch(scriptSrcLine, /unsafe-inline|unsafe-eval/);
    assert.match(serverSrc, /algorithms:\s*\[\s*'HS256'\s*\]/);
    assert.match(serverSrc, /webExplorerCaptureLimiter/);

    const predSrc = fs.readFileSync(path.join(__dirname, '..', 'services', 'conceptosPredictivosService.js'), 'utf8');
    const deletedAtMatches = predSrc.match(/deleted_at IS NULL/g) || [];
    assert.ok(deletedAtMatches.length >= 4, 'Las 4 consultas de predicción deben filtrar deleted_at IS NULL');
});

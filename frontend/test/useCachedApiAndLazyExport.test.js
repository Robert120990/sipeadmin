import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sanitizeSpreadsheetRows, sanitizeSpreadsheetCell } from '../src/utils/exportSanitizer.js';
import { exportJsonToExcel } from '../src/utils/lazyExport.js';
import {
    readCacheEntry,
    resolveCacheKeyTransitionState,
    detachSubscriberFromEntry,
    prepareForcedRefetch,
    isAbortError,
    resolveFetchErrorAction
} from '../src/hooks/useCachedApi.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

describe('exportSanitizer & lazyExport (CWE-1236)', () => {
    it('sanitizeSpreadsheetCell y sanitizeSpreadsheetRows neutralizan =, +, -, @ y \\t sin mutar el arreglo original', () => {
        const input = [
            {
                formulaEq: '=CMD|"/C calc"!A0',
                formulaPlus: '+1+1',
                formulaMinus: '-2+3',
                formulaAt: '@SUM(A1:A2)',
                formulaTab: '\t=1+1',
                leadingSpaceFormula: '  =HYPERLINK("http://evil")',
                benign: 'Estación San Martín',
                amount: 125.5,
                active: true,
                empty: null
            }
        ];
        const snapshot = structuredClone(input);
        const sanitized = sanitizeSpreadsheetRows(input);

        assert.deepEqual(input, snapshot);
        assert.equal(sanitized[0].formulaEq, '\'=CMD|"/C calc"!A0');
        assert.equal(sanitized[0].formulaPlus, '\'+1+1');
        assert.equal(sanitized[0].formulaMinus, '\'-2+3');
        assert.equal(sanitized[0].formulaAt, '\'@SUM(A1:A2)');
        assert.equal(sanitized[0].formulaTab, '\'\t=1+1');
        assert.equal(sanitized[0].leadingSpaceFormula, '\'  =HYPERLINK("http://evil")');
        assert.equal(sanitized[0].benign, 'Estación San Martín');
        assert.equal(sanitized[0].amount, 125.5);
        assert.equal(sanitized[0].active, true);
        assert.equal(sanitized[0].empty, null);
        assert.equal(sanitizeSpreadsheetCell('=1+1'), '\'=1+1');
    });

    it('exportJsonToExcel importa y aplica sanitizeSpreadsheetRows por defecto (sanitize = true)', async () => {
        const lazyExportSource = fs.readFileSync(
            path.resolve(__dirname, '../src/utils/lazyExport.js'),
            'utf8'
        );
        assert.match(lazyExportSource, /import\s*\{\s*sanitizeSpreadsheetRows\s*\}\s*from\s*['"]\.\/exportSanitizer(\.js)?['"]/);
        assert.match(lazyExportSource, /const\s+cleanRows\s*=\s*sanitize\s*\?\s*sanitizeSpreadsheetRows\(rows\)\s*:\s*rows/);

        let capturedRows = null;
        let appendedSheetName = null;
        let writtenFileName = null;
        const mockXlsx = {
            utils: {
                json_to_sheet(rows) {
                    capturedRows = rows;
                    return { '!ref': 'A1:B2' };
                },
                book_new() {
                    return { SheetNames: [], Sheets: {} };
                },
                book_append_sheet(_wb, _ws, name) {
                    appendedSheetName = name;
                }
            },
            writeFile(_wb, fileName) {
                writtenFileName = fileName;
            }
        };

        const rawRows = [
            { cliente: '=HYPERLINK("https://example.com")', saldo: 100 },
            { cliente: '+SUM(1,2)', saldo: -50 },
            { cliente: '@IMPORTXML()', saldo: 0 },
            { cliente: '\t-CMD', saldo: 10 }
        ];

        await exportJsonToExcel({
            rows: rawRows,
            sheetName: 'Cartera_Muy_Larga_Para_Exceder_31_Caracteres',
            fileName: 'reporte.xlsx',
            _xlsx: mockXlsx
        });

        assert.equal(appendedSheetName.length, 31);
        assert.equal(writtenFileName, 'reporte.xlsx');
        assert.equal(capturedRows[0].cliente, '\'=HYPERLINK("https://example.com")');
        assert.equal(capturedRows[1].cliente, '\'+SUM(1,2)');
        assert.equal(capturedRows[2].cliente, '\'@IMPORTXML()');
        assert.equal(capturedRows[3].cliente, '\'\t-CMD');
        assert.equal(capturedRows[1].saldo, -50);

        await exportJsonToExcel({
            rows: rawRows,
            sanitize: false,
            _xlsx: mockXlsx
        });
        assert.equal(capturedRows[0].cliente, '=HYPERLINK("https://example.com")');
    });
});

describe('useCachedApi state helpers (cacheKey reset & AbortError / shared subscribers)', () => {
    it('resolveCacheKeyTransitionState resetea data a initialData cuando cambia cacheKey sin caché válida', () => {
        const cacheMap = new Map([
            ['key-a', { data: { total: 999 }, expiresAt: 20_000 }],
            ['key-expired', { data: { total: 555 }, expiresAt: 5_000 }]
        ]);

        const stateA = resolveCacheKeyTransitionState({
            cacheKey: 'key-a',
            enabled: true,
            initialData: { total: 0 },
            cacheMap,
            now: 10_000
        });
        assert.deepEqual(stateA, {
            data: { total: 999 },
            error: null,
            isFromCache: true,
            loading: false
        });

        // Cambiar a key-b (sin caché) debe resetear data a initialData y marcar loading: true
        const stateB = resolveCacheKeyTransitionState({
            cacheKey: 'key-b',
            enabled: true,
            initialData: { total: 0 },
            cacheMap,
            now: 10_000
        });
        assert.deepEqual(stateB, {
            data: { total: 0 },
            error: null,
            isFromCache: false,
            loading: true
        });

        // Cambiar a clave expirada también resetea y limpia la entrada expirada
        const stateExpired = resolveCacheKeyTransitionState({
            cacheKey: 'key-expired',
            enabled: true,
            initialData: null,
            cacheMap,
            now: 10_000
        });
        assert.deepEqual(stateExpired, {
            data: null,
            error: null,
            isFromCache: false,
            loading: true
        });
        assert.equal(readCacheEntry('key-expired', cacheMap, 10_000), null);
        assert.equal(cacheMap.has('key-expired'), false);

        // Cambiar a cacheKey falsy resetea data y loading: false
        const stateEmpty = resolveCacheKeyTransitionState({
            cacheKey: '',
            enabled: true,
            initialData: [],
            cacheMap,
            now: 10_000
        });
        assert.deepEqual(stateEmpty, {
            data: [],
            error: null,
            isFromCache: false,
            loading: false
        });
    });

    it('prepareForcedRefetch no aborta el controller compartido mientras exista otro suscriptor vivo', () => {
        const cacheMap = new Map([['shared:key', { data: 'cached', expiresAt: 99_999 }]]);
        const inFlightMap = new Map();
        const versionsMap = new Map();

        let aborted = false;
        const controller = { abort: () => { aborted = true; } };
        const entry = { promise: Promise.resolve('ok'), controller, subscribers: new Set() };
        const token1 = { key: 'shared:key', entry, cancelled: false };
        const token2 = { key: 'shared:key', entry, cancelled: false };
        entry.subscribers.add(token1);
        entry.subscribers.add(token2);
        inFlightMap.set('shared:key', entry);

        // Suscriptor 1 hace force refetch -> token1 se desacopla, pero token2 sigue vivo
        prepareForcedRefetch('shared:key', token1, cacheMap, inFlightMap, versionsMap);

        assert.equal(token1.cancelled, true);
        assert.equal(token2.cancelled, false);
        assert.equal(aborted, false, 'No debe abortar mientras token2 siga suscrito');
        assert.equal(inFlightMap.has('shared:key'), false);
        assert.equal(cacheMap.has('shared:key'), false);
        assert.equal(versionsMap.get('shared:key'), 1);

        // Cuando el último suscriptor se retira, sí aborta
        detachSubscriberFromEntry(token2, inFlightMap);
        assert.equal(aborted, true);
    });

    it('resolveFetchErrorAction libera loading en AbortError/ERR_CANCELED cuando no hay un fetch reemplazo activo', () => {
        const abortErr = Object.assign(new Error('The operation was aborted'), { name: 'AbortError' });
        const axiosCancelErr = Object.assign(new Error('canceled'), { code: 'ERR_CANCELED' });

        assert.equal(isAbortError(abortErr), true);
        assert.equal(isAbortError(axiosCancelErr), true);
        assert.equal(isAbortError(new Error('Network Error')), false);

        const activeToken = { cancelled: false };
        // Caso 1: Aborto externo o de otro suscriptor con este token aún activo -> loading debe pasar a false
        const actionAbort = resolveFetchErrorAction({
            err: axiosCancelErr,
            isMounted: true,
            token: activeToken,
            activeToken
        });
        assert.deepEqual(actionAbort, {
            shouldUpdateState: true,
            isAbort: true,
            shouldSetLoadingFalse: true,
            shouldSetError: false
        });

        // Caso 2: Ya hay un nuevo fetch activo reemplazando al token anterior -> no pisa loading del nuevo
        const newerToken = { cancelled: false };
        const actionReplaced = resolveFetchErrorAction({
            err: abortErr,
            isMounted: true,
            token: activeToken,
            activeToken: newerToken
        });
        assert.deepEqual(actionReplaced, {
            shouldUpdateState: false,
            isAbort: true
        });

        // Caso 3: Error real de red -> establece error y apaga loading
        const networkErr = new Error('500 Server Error');
        const actionRealError = resolveFetchErrorAction({
            err: networkErr,
            isMounted: true,
            token: activeToken,
            activeToken
        });
        assert.deepEqual(actionRealError, {
            shouldUpdateState: true,
            isAbort: false,
            shouldSetLoadingFalse: true,
            shouldSetError: true
        });
    });
});

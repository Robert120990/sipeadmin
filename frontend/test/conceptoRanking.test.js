import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    normalizeConceptText,
    scoreConceptMatch,
    filterAndRankLocalConcepts,
    findHighlightRanges
} from '../src/utils/conceptoRanking.js';

describe('conceptoRanking', () => {
    describe('normalizeConceptText', () => {
        it('normalizes accents, casing, and repeated whitespace', () => {
            assert.equal(normalizeConceptText('  Pago   de Energía Eléctrica '), 'pago de energia electrica');
            assert.equal(normalizeConceptText('COMISIÓN BANCARIA ÚNICA'), 'comision bancaria unica');
            assert.equal(normalizeConceptText('Año 2026 — Cañón'), 'ano 2026 — canon');
        });

        it('handles null, undefined, and numbers safely', () => {
            assert.equal(normalizeConceptText(null), '');
            assert.equal(normalizeConceptText(undefined), '');
            assert.equal(normalizeConceptText(12345), '12345');
        });
    });

    describe('scoreConceptMatch', () => {
        it('ranks exact > prefix > word start > substring > secondary > non-match', () => {
            const exact = scoreConceptMatch('Combustible', 'combustible');
            const prefix = scoreConceptMatch('Combustible Diesel', 'combustible');
            const wordStart = scoreConceptMatch('Compra de Combustible', 'combustible');
            const substring = scoreConceptMatch('Supercombustible', 'combustible');
            const secondary = scoreConceptMatch(
                { concepto: 'Factura Puma', categoria: 'Combustible' },
                'combustible'
            );
            const noMatch = scoreConceptMatch('Papelería de oficina', 'combustible');

            assert.ok(exact > prefix);
            assert.ok(prefix > wordStart);
            assert.ok(wordStart > substring);
            assert.ok(substring > secondary);
            assert.ok(secondary > 0);
            assert.equal(noMatch, 0);
        });

        it('supports multi-token queries in non-contiguous order', () => {
            const score = scoreConceptMatch('Pago mensual energía eléctrica oficina', 'energia pago');
            assert.ok(score > 0);
        });
    });

    describe('filterAndRankLocalConcepts', () => {
        const items = [
            { id: 1, concepto: 'Pago de agua potable', uso_count: 5 },
            { id: 2, concepto: 'Pago de energía eléctrica', uso_count: 20 },
            { id: 3, concepto: 'Energía', uso_count: 2 },
            { id: 4, concepto: 'Mantenimiento eléctrico de planta', uso_count: 1 },
            { id: 5, concepto: 'Alquiler de local', uso_count: 10 }
        ];

        it('filters and sorts matches by relevance', () => {
            const ranked = filterAndRankLocalConcepts(items, 'energía');
            assert.equal(ranked.length, 2);
            assert.equal(ranked[0].id, 3); // exact match
            assert.equal(ranked[1].id, 2); // word start match
        });

        it('respects limit and handles empty query', () => {
            const limited = filterAndRankLocalConcepts(items, '', { limit: 3 });
            assert.equal(limited.length, 3);
            assert.equal(limited[0].id, 2); // highest uso_count when query is empty
        });

        it('supports custom getText extractor and invalid array inputs', () => {
            assert.deepEqual(filterAndRankLocalConcepts(null, 'test'), []);
            const custom = filterAndRankLocalConcepts(
                [{ title: 'Factura Diesel' }, { title: 'Recibo Agua' }],
                'diesel',
                { getText: (x) => x.title }
            );
            assert.deepEqual(custom, [{ title: 'Factura Diesel' }]);
        });
    });

    describe('findHighlightRanges', () => {
        it('returns original character ranges ignoring accents and case', () => {
            const text = 'Pago de Energía Eléctrica';
            const ranges = findHighlightRanges(text, 'energia');
            assert.deepEqual(ranges, [{ start: 8, end: 15 }]);
            assert.equal(text.slice(ranges[0].start, ranges[0].end), 'Energía');
        });

        it('falls back to unique token ranges and merges overlaps', () => {
            const text = 'Compra de combustible y lubricante';
            const ranges = findHighlightRanges(text, 'lubricante compra');
            assert.deepEqual(ranges, [
                { start: 0, end: 6 },
                { start: 24, end: 34 }
            ]);
        });

        it('returns empty array when query or text is empty or does not match', () => {
            assert.deepEqual(findHighlightRanges('Pago', ''), []);
            assert.deepEqual(findHighlightRanges('', 'pago'), []);
            assert.deepEqual(findHighlightRanges('Alquiler', 'combustible'), []);
        });
    });
});

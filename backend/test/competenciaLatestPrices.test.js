const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const {
    normStationKey,
    hasValidCompetenciaPrice,
    mergeLatestCompetenciaRows,
    mergeSnapshotPreservingPrevious
} = require('../services/competenciaPricesService');

describe('Precios de Competencia — Últimos Reportados y Búsqueda Tolerante', () => {
    it('mergeLatestCompetenciaRows respalda estaciones ausentes o en cero desde su último reporte en historial', () => {
        const monitoredRows = [
            { id_estacion: '002', titulo: 'PUMA MIRAFLORES', competencia: 'PUMA MIRAFLORES', es_propia: 1 },
            { id_estacion: '002', titulo: 'PUMA MIRAFLORES', competencia: 'TEXACO ANDALUCÍA', es_propia: 0 },
            { id_estacion: '008', titulo: 'ENERGY GAS COSTA DEL SOL', competencia: 'PUMA COSTA DEL SOL', es_propia: 1 },
            { id_estacion: '008', titulo: 'ENERGY GAS COSTA DEL SOL', competencia: 'ESTACIÓN SIN REPORTES', es_propia: 0 }
        ];

        const snapshotRows = [
            {
                estacion: 'PUMA MIRAFLORES',
                modificacion: '12/12/2026 07:00:00 a.m.',
                super_a: 4.99,
                regular_a: 4.65,
                diesel_a: 4.71,
                super_c: 0,
                regular_c: 0,
                diesel_c: 0
            },
            {
                // Fila existente en cero en snapshot actual -> debe rescatar historial válido
                estacion: 'PUMA COSTA DEL SOL',
                modificacion: '12/12/2026 07:00:00 a.m.',
                super_a: 0,
                regular_a: 0,
                diesel_a: 0,
                super_c: 0,
                regular_c: 0,
                diesel_c: 0
            }
        ];

        const latestHistoryRows = [
            {
                estacion: 'TEXACO ANDALUCIA',
                modificacion: '08/12/2026 06:46:00 a.m.',
                fecha_registro: '2026-12-08',
                super_a: 4.97,
                regular_a: 4.64,
                diesel_a: 4.70,
                super_c: 0,
                regular_c: 0,
                diesel_c: 0
            },
            {
                estacion: 'PUMA COSTA DEL SOL',
                modificacion: '10/12/2026 08:15:00 a.m.',
                fecha_registro: '2026-12-10',
                super_a: 5.02,
                regular_a: 4.69,
                diesel_a: 4.75,
                super_c: 0,
                regular_c: 0,
                diesel_c: 0
            }
        ];

        const merged = mergeLatestCompetenciaRows({
            monitoredRows,
            snapshotRows,
            latestHistoryRows
        });

        assert.equal(merged.length, 3);

        const andalucia = merged.find((r) => normStationKey(r.estacion) === 'TEXACO ANDALUCIA');
        assert.ok(andalucia, 'TEXACO ANDALUCÍA debe aparecer en Precios Actuales desde su último reporte en historial');
        assert.equal(andalucia.fuente_precio, 'historial');
        assert.equal(andalucia.fecha_ultimo_reporte, '2026-12-08');
        assert.equal(andalucia.super_a, 4.97);
        assert.equal(andalucia.regular_a, 4.64);
        assert.equal(andalucia.diesel_a, 4.70);

        const miraflores = merged.find((r) => r.estacion === 'PUMA MIRAFLORES');
        assert.equal(miraflores.fuente_precio, 'actual');
        assert.equal(miraflores.super_a, 4.99);

        const costa = merged.find((r) => r.estacion === 'PUMA COSTA DEL SOL');
        assert.equal(costa.fuente_precio, 'historial');
        assert.equal(costa.super_a, 5.02);
        assert.equal(costa.fecha_ultimo_reporte, '2026-12-10');

        assert.equal(hasValidCompetenciaPrice({ super_a: 0, diesel_a: 0 }), false);
        assert.equal(hasValidCompetenciaPrice({ regular_c: 4.6 }), true);
    });

    it('mergeSnapshotPreservingPrevious evita perder estaciones omitidas cuando entra una sincronización o CSV parcial', () => {
        const mappedStations = [
            { competencia: 'PUMA MIRAFLORES' },
            { competencia: 'TEXACO ANDALUCÍA' },
            { competencia: 'UNO LOURDES' }
        ];

        const incomingRows = [
            {
                estacion: 'PUMA MIRAFLORES',
                modificacion: '12/12/2026 08:30:00 a.m.',
                super_a: 5.01,
                regular_a: 4.66,
                diesel_a: 4.72
            }
        ];

        const existingSnapshotRows = [
            {
                estacion: 'TEXACO ANDALUCÍA',
                modificacion: '08/12/2026 06:46:00 a.m.',
                super_a: 4.97,
                regular_a: 4.64,
                diesel_a: 4.70
            }
        ];

        const latestHistoryRows = [
            {
                estacion: 'UNO LOURDES',
                modificacion: '07/12/2026 09:10:00 a.m.',
                super_a: 4.95,
                regular_a: 4.61,
                diesel_a: 4.68
            }
        ];

        const preserved = mergeSnapshotPreservingPrevious({
            incomingRows,
            mappedStations,
            existingSnapshotRows,
            latestHistoryRows
        });

        assert.equal(preserved.length, 3);
        const byEst = new Map(preserved.map((r) => [normStationKey(r.estacion), r]));
        assert.equal(byEst.get('PUMA MIRAFLORES').super_a, 5.01);
        assert.equal(byEst.get('TEXACO ANDALUCIA').super_a, 4.97);
        assert.equal(byEst.get('UNO LOURDES').super_a, 4.95);
    });

    it('matchesCompetenciaSearch encuentra estaciones sin acentos y tolera errores de 1 letra en términos largos ("andalucia" / "andalucio")', async () => {
        const modUrl = pathToFileURL(path.resolve(__dirname, '../../frontend/src/utils/competenciaSearchUtils.js')).href;
        const { normalizeSearchText, matchesCompetenciaSearch, formatSvDateTimeLabel } = await import(modUrl);

        assert.equal(normalizeSearchText('TEXACO ANDALUCÍA'), 'texaco andalucia');
        assert.equal(matchesCompetenciaSearch('andalucia', 'PUMA MIRAFLORES', 'TEXACO ANDALUCÍA'), true);
        assert.equal(matchesCompetenciaSearch('andalucio', 'PUMA MIRAFLORES', 'TEXACO ANDALUCÍA'), true);
        assert.equal(matchesCompetenciaSearch('miraflores andalucia', 'PUMA MIRAFLORES', 'TEXACO ANDALUCÍA'), true);
        assert.equal(matchesCompetenciaSearch('san martin', 'PUMA SAN MARTIN II', 'PUMA SAN MARTÍN'), true);
        assert.equal(matchesCompetenciaSearch('desvio', 'PUMA EL DESVÍO', 'PUMA EL DESVIO'), true);
        assert.equal(matchesCompetenciaSearch('chalchuapa', 'PUMA MIRAFLORES', 'TEXACO ANDALUCÍA'), false);
        assert.equal(matchesCompetenciaSearch('andaluxiaxyz', 'PUMA MIRAFLORES', 'TEXACO ANDALUCÍA'), false);

        assert.equal(formatSvDateTimeLabel('2026-12-12 08:30:15'), '12/12/2026, 08:30 a. m.');
        assert.equal(formatSvDateTimeLabel('2026-12-12 14:05:00'), '12/12/2026, 02:05 p. m.');
        assert.equal(formatSvDateTimeLabel('2026-12-12 00:10:00'), '12/12/2026, 12:10 a. m.');
        assert.equal(formatSvDateTimeLabel(''), '');
    });
});

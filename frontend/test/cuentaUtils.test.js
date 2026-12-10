import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { formatCuentaLabel, sortCuentas } from '../src/utils/cuentaUtils.js';

describe('cuentaUtils', () => {
    describe('formatCuentaLabel', () => {
        it('formats standard account fields as [banco] nombre - (numero)', () => {
            const label = formatCuentaLabel({
                banco_nombre: '  Agrícola ',
                nombre: ' Cuenta Operativa ',
                numero: ' 001-2345-6 '
            });
            assert.equal(label, '[Agrícola] Cuenta Operativa - (001-2345-6)');
        });

        it('supports fallback field names and missing bank name', () => {
            assert.equal(
                formatCuentaLabel({
                    banco: 'BAC',
                    cuenta_nombre: 'Planilla',
                    numero_cuenta: '998877'
                }),
                '[BAC] Planilla - (998877)'
            );
            assert.equal(
                formatCuentaLabel({ nombre: 'Caja Chica', numero: '01' }),
                '[BANCO] Caja Chica - (01)'
            );
            assert.equal(formatCuentaLabel(null), '');
        });
    });

    describe('sortCuentas', () => {
        it('sorts by bank ASC then account number ASC with numeric collation without mutating input', () => {
            const input = [
                { id: 1, banco_nombre: 'Davivienda', numero: '10' },
                { id: 2, banco_nombre: 'Agrícola', numero: '10' },
                { id: 3, banco_nombre: 'Agrícola', numero: '2' },
                { id: 4, banco: 'BAC', numero_cuenta: '005' }
            ];
            const snapshot = [...input];
            const sorted = sortCuentas(input);

            assert.deepEqual(input, snapshot);
            assert.deepEqual(sorted.map((c) => c.id), [3, 2, 4, 1]);
        });

        it('returns empty array for non-array inputs', () => {
            assert.deepEqual(sortCuentas(null), []);
            assert.deepEqual(sortCuentas(undefined), []);
        });
    });
});

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    calculateDisbursementCommission,
    calculatePMT,
    calculatePV,
    calculatePeriodInsurance,
    calculatePeriodSavings,
    generateAmortizationSchedule,
    calculateRemainingPayoffFromBalance
} from '../src/utils/loanCalculations.js';
import {
    calculateNPV,
    calculateIRR,
    calculatePayback,
    calculateDiscountedPayback,
    calculateROI,
    calculateBCRatio,
    generateSensitivityScenarios,
    calculateTCO
} from '../src/utils/investmentCalculations.js';

describe('loanCalculations', () => {
    it('calculates disbursement commissions correctly', () => {
        assert.equal(calculateDisbursementCommission('none', 5, 10000), 0);
        assert.equal(calculateDisbursementCommission('percent', 2.5, 10000), 250);
        assert.equal(calculateDisbursementCommission('fixed', 175.5, 10000), 175.5);
        assert.equal(calculateDisbursementCommission('percent', 2, 0), 0);
    });

    it('calculates PMT and PV consistently', () => {
        assert.equal(calculatePMT(12000, 0, 12, 'mensual'), 1000);
        const pmt = calculatePMT(10000, 12, 12, 'mensual');
        assert.equal(pmt, 888.49);

        const pv = calculatePV(pmt, 12, 12, 'mensual');
        assert.ok(Math.abs(pv - 10000) < 0.1);

        assert.equal(calculatePMT(-100, 10, 12), 0);
        assert.equal(calculatePV(0, 10, 12), 0);
    });

    it('calculates insurance and savings per period', () => {
        assert.equal(calculatePeriodInsurance('fixed', 15, 5000, 10000, 12), 15);
        assert.equal(calculatePeriodInsurance('percent_balance', 1.2, 10000, 10000, 12), 10);
        assert.equal(calculatePeriodInsurance('percent_original', 1.2, 5000, 10000, 12), 10);
        assert.equal(calculatePeriodSavings('fixed', 20, 500), 20);
        assert.equal(calculatePeriodSavings('percent_payment', 5, 500), 25);
    });

    it('generates amortization schedule and reflects extra payment savings', () => {
        const result = generateAmortizationSchedule({
            principal: 10000,
            annualRate: 12,
            termMonths: 12,
            frequency: 'mensual',
            startDate: '2026-01-15',
            extraPaymentMonthly: 200,
            insuranceType: 'fixed',
            insuranceValue: 10,
            savingsType: 'fixed',
            savingsValue: 15,
            commissionType: 'percent',
            commissionValue: 2
        });

        assert.equal(result.originalSchedule.length, 12);
        assert.equal(result.originalSchedule.at(-1).balance, 0);
        assert.ok(result.schedule.length < result.originalSchedule.length);
        assert.equal(result.schedule.at(-1).balance, 0);
        assert.ok(result.summary.periodsSaved > 0);
        assert.ok(result.summary.interestSaved > 0);
        assert.equal(result.summary.disbursementCommission, 200);
        assert.equal(result.summary.netDisbursedAmount, 9800);
    });

    it('calculates remaining payoff and guards against non-amortizing payment', () => {
        const payoff = calculateRemainingPayoffFromBalance(5000, 500, 12, 'mensual', 0);
        assert.ok(payoff.remainingPeriods > 0 && payoff.remainingPeriods <= 12);
        assert.ok(payoff.totalInterestRemaining > 0);

        const infinite = calculateRemainingPayoffFromBalance(10000, 50, 12, 'mensual', 0);
        assert.equal(infinite.remainingPeriods, Infinity);
    });
});

describe('investmentCalculations', () => {
    it('computes NPV, IRR, ROI, and B/C ratio accurately', () => {
        const flows = [4000, 4000, 4000];
        const npv = calculateNPV(0.10, 10000, flows, 0);
        // 4000 * (1/1.1 + 1/1.21 + 1/1.331) - 10000 = -52.592...
        assert.ok(Math.abs(npv - (-52.59)) < 0.05);

        const npvPositive = calculateNPV(0.10, 10000, [5000, 5000, 5000], 1000);
        assert.ok(npvPositive > 0);

        const irr = calculateIRR(10000, [5000, 5000, 5000]);
        assert.ok(irr !== null && Math.abs(irr - 23.38) < 0.2);
        assert.equal(calculateIRR(10000, [-100, 0]), null);

        assert.equal(calculateROI(10000, [4000, 4000, 5000]), 30);
        assert.ok(calculateBCRatio(0.10, 10000, [5000, 5000, 5000]) > 1);
    });

    it('computes simple and discounted payback periods', () => {
        const pb = calculatePayback(10000, [4000, 4000, 4000]);
        assert.equal(pb.recuperado, true);
        assert.equal(pb.anios, 2);
        assert.equal(pb.meses, 6);

        const unrecovered = calculatePayback(10000, [2000, 2000]);
        assert.equal(unrecovered.recuperado, false);

        const dpb = calculateDiscountedPayback(0.10, 10000, [5000, 5000, 5000]);
        assert.equal(dpb.recuperado, true);
        assert.ok(dpb.totalAnios > 2 && dpb.totalAnios < 3);
    });

    it('generates sensitivity scenarios ordered pesimista < base < optimista', () => {
        const scenarios = generateSensitivityScenarios({
            inversion_inicial: 10000,
            tasa_descuento: 10,
            flujos: [5000, 5000, 5000],
            valor_residual: 1000
        });

        assert.ok(scenarios.pesimista.npv < scenarios.base.npv);
        assert.ok(scenarios.base.npv < scenarios.optimista.npv);
        assert.equal(scenarios.base.esViable, true);
    });

    it('evaluates TCO replace vs repair recommendation', () => {
        const replaceBetter = calculateTCO({
            aniosProyeccion: 5,
            costoEquipoNuevo: 10000,
            mantenimientoAnualNuevo: 400,
            garantiaAnios: 2,
            valorRescateNuevo: 2000,
            costoReparacionActual: 3000,
            mantenimientoAnualActual: 2500,
            inflacionMantenimiento: 15,
            valorVentaActual: 1500
        });
        assert.equal(replaceBetter.convieneSustituir, true);
        assert.ok(replaceBetter.tcoNuevo < replaceBetter.tcoActual);

        const keepBetter = calculateTCO({
            aniosProyeccion: 3,
            costoEquipoNuevo: 25000,
            mantenimientoAnualNuevo: 1000,
            garantiaAnios: 1,
            valorRescateNuevo: 3000,
            costoReparacionActual: 500,
            mantenimientoAnualActual: 800,
            inflacionMantenimiento: 5,
            valorVentaActual: 1000
        });
        assert.equal(keepBetter.convieneSustituir, false);
        assert.ok(keepBetter.tcoActual < keepBetter.tcoNuevo);
    });
});

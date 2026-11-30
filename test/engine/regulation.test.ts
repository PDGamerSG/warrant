import { describe, expect, it } from 'vitest';
import { MODELED_CASES, impactSpeedLimit, closingSpeed } from '../../src/engine/regulation';

describe('R152 M1 car-to-car case matrix', () => {
  it('models exactly ten cases', () => {
    expect(MODELED_CASES).toHaveLength(10);
    expect(new Set(MODELED_CASES.map((c) => c.id)).size).toBe(10);
  });

  it('uses 42 km/h, not 40, for the stationary running-order middle case', () => {
    const ro = MODELED_CASES.filter((c) => c.scenario === 'stationary-car' && c.load === 'running-order');
    expect(ro.map((c) => c.subjectSpeed.nominal)).toEqual([20, 42, 60]);
    const mm = MODELED_CASES.filter((c) => c.scenario === 'stationary-car' && c.load === 'max-mass');
    expect(mm.map((c) => c.subjectSpeed.nominal)).toEqual([20, 40, 60]);
  });

  it('runs the moving-target cases at 30 and 60 km/h against a 20 km/h target', () => {
    const moving = MODELED_CASES.filter((c) => c.scenario === 'moving-car');
    expect(moving).toHaveLength(4);
    for (const c of moving) {
      expect([30, 60]).toContain(c.subjectSpeed.nominal);
      expect(c.targetSpeed).toEqual({ nominal: 20, plus: 0, minus: 2 });
    }
  });

  it('applies +2/-0 at 20 and 30 km/h and +0/-2 at higher speeds', () => {
    for (const c of MODELED_CASES) {
      const s = c.subjectSpeed;
      if (s.nominal <= 30) expect([s.plus, s.minus]).toEqual([2, 0]);
      else expect([s.plus, s.minus]).toEqual([0, 2]);
    }
  });

  it('requires every check on every case', () => {
    for (const c of MODELED_CASES) {
      expect(c.checks).toEqual(['impact-speed', 'warning-timing', 'warning-modes', 'braking-demand', 'activation']);
    }
  });
});

describe('impact-speed limit (R152 5.2.1.4)', () => {
  it('is zero up to 40 km/h closing speed at both loads', () => {
    for (const v of [10, 15, 20, 25, 30, 35, 40]) {
      expect(impactSpeedLimit(v, 'max-mass')).toBe(0);
      expect(impactSpeedLimit(v, 'running-order')).toBe(0);
    }
  });

  it('is 10 at maximum mass and 0 in running order at 42 km/h', () => {
    expect(impactSpeedLimit(42, 'max-mass')).toBe(10);
    expect(impactSpeedLimit(42, 'running-order')).toBe(0);
  });

  it('reads the next higher row between listed speeds', () => {
    expect(impactSpeedLimit(41, 'max-mass')).toBe(10);
    expect(impactSpeedLimit(40.5, 'running-order')).toBe(0);
    expect(impactSpeedLimit(58, 'max-mass')).toBe(35);
    expect(impactSpeedLimit(8, 'max-mass')).toBe(0);
  });

  it('has the listed limits from 45 to 60 km/h', () => {
    expect(impactSpeedLimit(45, 'max-mass')).toBe(15);
    expect(impactSpeedLimit(50, 'running-order')).toBe(25);
    expect(impactSpeedLimit(55, 'max-mass')).toBe(30);
    expect(impactSpeedLimit(60, 'running-order')).toBe(35);
  });

  it('has no limit above the table', () => {
    expect(impactSpeedLimit(61, 'max-mass')).toBeNull();
  });
});

describe('closing speed', () => {
  it('is the subject speed for a stationary target', () => {
    expect(closingSpeed(41.2, null)).toBeCloseTo(41.2);
    expect(closingSpeed(41.2, 0)).toBeCloseTo(41.2);
  });

  it('subtracts the target speed for a moving target', () => {
    expect(closingSpeed(59, 19)).toBe(40);
  });
});

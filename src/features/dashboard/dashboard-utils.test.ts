import { describe, expect, it } from 'vitest';
import { addDaysISO } from '../../lib/format';
import {
  buildChartTimeLayout,
  computeFoldedXTickIndices,
  FOLD_RUN_WIDTH_DAYS,
  IDLE_FOLD_THRESHOLD_DAYS,
  nearestChartIndexForUnit,
  type CumulativePoint,
} from './dashboard-utils';

function makePoints(deltas: number[], startDate = '2026-10-01'): CumulativePoint[] {
  let value = 0;
  return deltas.map((delta, index) => {
    value += delta;
    return { date: addDaysISO(startDate, index), value, delta };
  });
}

describe('cumulative chart idle-run folding (pure functions)', () => {
  it('folds only runs at the >= 10 day threshold (9 idle days stay expanded)', () => {
    expect(IDLE_FOLD_THRESHOLD_DAYS).toBe(10);
    expect(FOLD_RUN_WIDTH_DAYS).toBe(2.5);

    const nine = buildChartTimeLayout(makePoints([...Array(9).fill(0), 100]));
    expect(nine.isFlat).toBe(false);
    expect(nine.foldableRuns).toEqual([]);
    expect(nine.foldableDays).toBe(0);
    expect(nine.foldRuns).toEqual([]);
    expect(nine.isFolded).toBe(false);
    expect(nine.totalUnits).toBe(9);
    expect(nine.units).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);

    const ten = buildChartTimeLayout(makePoints([...Array(10).fill(0), 100]));
    expect(ten.isFlat).toBe(false);
    expect(ten.foldableRuns).toHaveLength(1);
    expect(ten.foldableRuns[0]).toMatchObject({
      startIndex: 0,
      endIndex: 9,
      startDate: '2026-10-01',
      endDate: '2026-10-10',
      days: 10,
    });
    expect(ten.isFolded).toBe(true);
    expect(ten.foldRuns).toHaveLength(1);
    expect(ten.foldRuns[0]).toMatchObject({
      startIndex: 0,
      endIndex: 9,
      days: 10,
    });
    expect(ten.foldRuns[0].startUnit).toBe(0);
    expect(ten.foldRuns[0].endUnit).toBeCloseTo(2.5, 6);
    expect(ten.foldRuns[0].widthUnits).toBeCloseTo(2.5, 6);
    expect(ten.units[10]).toBeCloseTo(3.5, 6);
    expect(ten.totalUnits).toBeCloseTo(3.5, 6);
    expect(ten.foldedDays).toBe(10);
  });

  it('supports leading, middle and trailing folded runs with independent runs', () => {
    // 12 idle (leading), active, 10 idle (middle), active, 11 idle (trailing)
    const points = makePoints([
      ...Array(12).fill(0),
      100,
      ...Array(10).fill(0),
      200,
      ...Array(11).fill(0),
    ]);
    expect(points).toHaveLength(35);

    const layout = buildChartTimeLayout(points);
    expect(layout.isFlat).toBe(false);
    expect(layout.foldableRuns.map((r) => [r.startIndex, r.endIndex, r.days])).toEqual([
      [0, 11, 12],
      [13, 22, 10],
      [24, 34, 11],
    ]);
    expect(layout.foldRuns.map((r) => r.days)).toEqual([12, 10, 11]);
    expect(layout.foldRuns).toHaveLength(3);
    expect(layout.foldedDays).toBe(33);
    for (const run of layout.foldRuns) {
      expect(run.widthUnits).toBeCloseTo(2.5, 6);
      expect(run.endUnit - run.startUnit).toBeCloseTo(2.5, 6);
      expect(run.startDate).toBeTruthy();
      expect(run.endDate).toBeTruthy();
    }
    // Units stay strictly increasing across the whole domain.
    for (let i = 1; i < layout.units.length; i += 1) {
      expect(layout.units[i]).toBeGreaterThan(layout.units[i - 1]);
    }
    expect(layout.totalUnits).toBeCloseTo(layout.units[34], 6);
    expect(layout.isFolded).toBe(true);

    // foldIdle:false keeps the same foldable runs but leaves the timeline expanded.
    const expanded = buildChartTimeLayout(points, { foldIdle: false });
    expect(expanded.foldRuns).toEqual([]);
    expect(expanded.foldableRuns.map((r) => r.days)).toEqual([12, 10, 11]);
    expect(expanded.foldableDays).toBe(33);
    expect(expanded.foldedDays).toBe(0);
    expect(expanded.isFolded).toBe(false);
    expect(expanded.units).toEqual(Array.from({ length: 35 }, (_, i) => i));
    expect(expanded.totalUnits).toBe(34);
  });

  it('does not fold a 9-day middle gap or short gaps', () => {
    const noMiddle = buildChartTimeLayout(makePoints([100, ...Array(9).fill(0), 200]));
    expect(noMiddle.foldableRuns).toEqual([]);
    expect(noMiddle.foldRuns).toEqual([]);
    expect(noMiddle.isFolded).toBe(false);
    expect(noMiddle.totalUnits).toBe(10);
    expect(noMiddle.units).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('handles empty, single/two-point and all-flat series', () => {
    const empty = buildChartTimeLayout([]);
    expect(empty).toMatchObject({
      isFlat: false,
      isFolded: false,
      units: [],
      totalUnits: 0,
      foldRuns: [],
      foldableRuns: [],
      foldedDays: 0,
      foldableDays: 0,
      totalIdleDays: 0,
    });

    const one = buildChartTimeLayout([{ date: '2026-10-01', value: 100, delta: 100 }]);
    expect(one.isFlat).toBe(false);
    expect(one.isFolded).toBe(false);
    expect(one.units).toEqual([0]);
    expect(one.totalUnits).toBe(0);

    const oneFlat = buildChartTimeLayout([{ date: '2026-10-01', value: 0, delta: 0 }]);
    expect(oneFlat.isFlat).toBe(true);
    expect(oneFlat.isFolded).toBe(false);
    expect(oneFlat.foldRuns).toEqual([]);
    expect(oneFlat.totalUnits).toBe(0);

    const two = buildChartTimeLayout(makePoints([0, 100]));
    expect(two.isFolded).toBe(false);
    expect(two.units).toEqual([0, 1]);
    expect(two.totalUnits).toBe(1);

    const twoFlat = buildChartTimeLayout(makePoints([0, 0]));
    expect(twoFlat.isFlat).toBe(true);
    expect(twoFlat.isFolded).toBe(false);
    expect(twoFlat.foldRuns).toEqual([]);
    expect(twoFlat.units).toEqual([0, 1]);
    expect(twoFlat.totalIdleDays).toBe(2);

    // 83-day scenario: 77 idle days + 6 active days folds only the leading run.
    const long = buildChartTimeLayout(
      makePoints([...Array(77).fill(0), 100, 200, 300, 400, 500, 600]),
    );
    expect(long.isFlat).toBe(false);
    expect(long.isFolded).toBe(true);
    expect(long.foldRuns).toHaveLength(1);
    expect(long.foldRuns[0]).toMatchObject({ startIndex: 0, endIndex: 76, days: 77 });
    expect(long.foldedDays).toBe(77);
    expect(long.units[0]).toBe(0);
    expect(long.units[76]).toBeCloseTo(2.5, 6);
    expect(long.units[77]).toBeCloseTo(3.5, 6);
    expect(long.units[82]).toBeCloseTo(8.5, 6);
    expect(long.totalUnits).toBeCloseTo(8.5, 6);

    // All-flat 83 days: plain units, no fold runs, isFlat wins.
    const flat = buildChartTimeLayout(makePoints(Array(83).fill(0)));
    expect(flat.isFlat).toBe(true);
    expect(flat.isFolded).toBe(false);
    expect(flat.foldRuns).toEqual([]);
    expect(flat.foldedDays).toBe(0);
    expect(flat.foldableRuns).toEqual([]);
    expect(flat.totalIdleDays).toBe(83);
    expect(flat.units).toEqual(Array.from({ length: 83 }, (_, i) => i));
    expect(flat.totalUnits).toBe(82);
  });

  it('supports custom minIdleDays and foldedWidthDays options', () => {
    const points = makePoints([...Array(6).fill(0), 100]);
    const notFolded = buildChartTimeLayout(points);
    expect(notFolded.isFolded).toBe(false);
    const folded = buildChartTimeLayout(points, { minIdleDays: 6, foldedWidthDays: 4 });
    expect(folded.foldRuns).toHaveLength(1);
    expect(folded.foldRuns[0].days).toBe(6);
    expect(folded.foldRuns[0].widthUnits).toBeCloseTo(4, 6);
    expect(folded.units[6]).toBeCloseTo(5, 6);
  });

  it('nearestChartIndexForUnit maps units to nearest real calendar day (fold-safe)', () => {
    expect(nearestChartIndexForUnit([], 0)).toBe(0);
    expect(nearestChartIndexForUnit([0], 5)).toBe(0);
    expect(nearestChartIndexForUnit([0, 1], Number.NaN)).toBe(0);
    expect(nearestChartIndexForUnit([0, 1], Number.POSITIVE_INFINITY)).toBe(0);
    const plain = [0, 1, 2, 3];
    expect(nearestChartIndexForUnit(plain, -1)).toBe(0);
    expect(nearestChartIndexForUnit(plain, 0.4)).toBe(0);
    expect(nearestChartIndexForUnit(plain, 0.5)).toBe(0); // tie picks earlier index
    expect(nearestChartIndexForUnit(plain, 0.6)).toBe(1);
    expect(nearestChartIndexForUnit(plain, 1.4)).toBe(1);
    expect(nearestChartIndexForUnit(plain, 1.6)).toBe(2);
    expect(nearestChartIndexForUnit(plain, 99)).toBe(3);

    // Folded 77-idle + 6-active layout: midpoint of the 2.5-unit fold maps to an interior day.
    const layout = buildChartTimeLayout(
      makePoints([...Array(77).fill(0), 100, 200, 300, 400, 500, 600]),
    );
    expect(nearestChartIndexForUnit(layout.units, 1.25)).toBe(38);
    expect(nearestChartIndexForUnit(layout.units, 1.25)).toBeGreaterThanOrEqual(0);
    expect(nearestChartIndexForUnit(layout.units, 1.25)).toBeLessThanOrEqual(76);
    expect(nearestChartIndexForUnit(layout.units, 3.0)).toBe(76);
    expect(nearestChartIndexForUnit(layout.units, 3.5)).toBe(77);
    expect(nearestChartIndexForUnit(layout.units, 8.5)).toBe(82);
    expect(nearestChartIndexForUnit(layout.units, 999)).toBe(82);
    expect(nearestChartIndexForUnit(layout.units, -999)).toBe(0);
  });

  it('computeFoldedXTickIndices skips folded interiors and keeps first/last with min gap', () => {
    expect(computeFoldedXTickIndices(buildChartTimeLayout([]), 600)).toEqual([]);
    expect(
      computeFoldedXTickIndices(buildChartTimeLayout([{ date: '2026-10-01', value: 0, delta: 0 }]), 600),
    ).toEqual([0]);

    const folded = buildChartTimeLayout(
      makePoints([...Array(77).fill(0), 100, 200, 300, 400, 500, 600]),
    );
    const plotW = 646;
    const ticks = computeFoldedXTickIndices(folded, plotW, { maxTicks: 8, minGapPx: 52 });
    expect(ticks.length).toBeGreaterThanOrEqual(2);
    expect(ticks.length).toBeLessThanOrEqual(8);
    expect(ticks[0]).toBe(0);
    expect(ticks[ticks.length - 1]).toBe(82);
    expect(ticks).toEqual([...ticks].sort((a, b) => a - b));
    // No tick strictly inside the leading folded run (interior 1..75).
    for (const tick of ticks) {
      expect(tick === 0 || tick >= 76, `tick ${tick} must be first or boundary/active`).toBe(true);
    }
    const xOf = (index: number) => (folded.units[index] / folded.totalUnits) * plotW;
    for (let i = 1; i < ticks.length; i += 1) {
      expect(xOf(ticks[i]) - xOf(ticks[i - 1])).toBeGreaterThanOrEqual(52 - 0.02);
    }

    // Expanded timeline can tick interior days as well.
    const expanded = buildChartTimeLayout(
      makePoints([...Array(77).fill(0), 100, 200, 300, 400, 500, 600]),
      { foldIdle: false },
    );
    const expandedTicks = computeFoldedXTickIndices(expanded, plotW, { maxTicks: 8, minGapPx: 52 });
    expect(expandedTicks[0]).toBe(0);
    expect(expandedTicks[expandedTicks.length - 1]).toBe(82);
    expect(expandedTicks.length).toBeLessThanOrEqual(8);
    for (let i = 1; i < expandedTicks.length; i += 1) {
      const x = (idx: number) => (idx / 82) * plotW;
      expect(x(expandedTicks[i]) - x(expandedTicks[i - 1])).toBeGreaterThanOrEqual(52 - 2);
    }
    expect(expandedTicks.some((t) => t > 0 && t < 76)).toBe(true);
  });
});

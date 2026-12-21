import { describe, expect, it } from 'vitest';
import { formatRoi, roiPercent } from './format';

describe('cash ROI formatting', () => {
  it('returns null / em dash when there is no positive cost base', () => {
    expect(roiPercent(50000, 0)).toBeNull();
    expect(roiPercent(50000, -100)).toBeNull();
    expect(formatRoi(50000, 0)).toBe('—');
    expect(formatRoi(-50000, 0)).toBe('—');
  });

  it('formats break-even as 0.0% without a sign', () => {
    expect(formatRoi(0, 72000)).toBe('0.0%');
    expect(formatRoi(10, 72000)).toBe('0.0%'); // rounds to zero
    expect(formatRoi(-10, 72000)).toBe('0.0%'); // avoids −0.0%
  });

  it('formats positive and negative ROI with explicit signs and no clamping', () => {
    expect(formatRoi(36000, 72000)).toBe('+50.0%');
    expect(formatRoi(-72000, 72000)).toBe('−100.0%');
    expect(formatRoi(252000, 72000)).toBe('+350.0%');
    expect(formatRoi(1, 3)).toBe('+33.3%');
    expect(formatRoi(2, 3)).toBe('+66.7%');
    expect(formatRoi(12345, 10000, 2)).toBe('+123.45%');
  });
});

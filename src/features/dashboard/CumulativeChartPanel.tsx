import {
  useEffect,
  useId,
  useMemo,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { LineChart } from 'lucide-react';
import {
  Badge,
  EmptyState,
  Panel,
  SegmentedControl,
  type SegmentedOption,
} from '@/components/ui';
import { cn, formatDateCN, formatDateDot, formatDateShort } from '@/lib/format';
import { useDisplayCurrency } from '@/lib/currency';
import type { DashboardResponse } from '@/lib/types';
import {
  buildChartTimeLayout,
  buildDashboardChartData,
  computeChartYAxis,
  computeFoldedXTickIndices,
  formatAxisMoney,
  moneyTone,
  nearestChartIndexForUnit,
  signedMoney,
  toneTextClass,
  type ChartFoldRun,
  type ChartTimeLayout,
  type CumulativePoint,
  type CumulativeSeriesKey,
} from './dashboard-utils';

interface SeriesMeta {
  label: string;
  color: string;
  description: string;
}

const SERIES_META: Record<CumulativeSeriesKey, SeriesMeta> = {
  cash: {
    label: '现金累计',
    color: '#74B88E',
    description: '实际到账出金 − 已支付成本，按发生日期累计',
  },
  pre: {
    label: '交易累计 · 分成前',
    color: '#89A8CC',
    description: '平仓盈亏 + 佣金 + 其他调整 + 手工收益，未按分成缩减',
  },
  post: {
    label: '交易累计 · 分成后',
    color: '#ECE9E2',
    description: '每账户每日按当日分成比例折算后的交易净收益累计',
  },
};

/**
 * Fritsch-Carlson monotone cubic Hermite spline.
 * Stays strictly flat on flat runs (zero overshoot) while gliding smoothly
 * across value transitions — eliminating jagged 90s polyline corners.
 */
function buildMonotoneSplinePath(coords: ReadonlyArray<{ x: number; y: number }>): string {
  const len = coords.length;
  if (len === 0) return '';
  if (len === 1) return `M${coords[0].x.toFixed(2)} ${coords[0].y.toFixed(2)}`;
  if (len === 2) {
    return `M${coords[0].x.toFixed(2)} ${coords[0].y.toFixed(2)} L${coords[1].x.toFixed(2)} ${coords[1].y.toFixed(2)}`;
  }

  const dx: number[] = [];
  const dy: number[] = [];
  const slopes: number[] = [];
  for (let i = 0; i < len - 1; i += 1) {
    const dxi = coords[i + 1].x - coords[i].x;
    const dyi = coords[i + 1].y - coords[i].y;
    dx.push(dxi);
    dy.push(dyi);
    slopes.push(dxi === 0 ? 0 : dyi / dxi);
  }

  const tangents: number[] = new Array(len).fill(0);
  tangents[0] = slopes[0];
  tangents[len - 1] = slopes[len - 2];

  for (let i = 1; i < len - 1; i += 1) {
    const m0 = slopes[i - 1];
    const m1 = slopes[i];
    if (m0 === 0 || m1 === 0 || m0 * m1 < 0) {
      tangents[i] = 0;
    } else {
      const w0 = dx[i - 1] + 2 * dx[i];
      const w1 = 2 * dx[i - 1] + dx[i];
      tangents[i] = (w0 + w1) / (w0 / m0 + w1 / m1);
    }
  }

  // Clamp endpoints to prevent overshoot on steep leading/trailing steps
  for (let i = 0; i < len - 1; i += 1) {
    const m = slopes[i];
    if (m === 0) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
    } else {
      const a = tangents[i] / m;
      const b = tangents[i + 1] / m;
      const h = Math.hypot(a, b);
      if (h > 3) {
        const t = 3 / h;
        tangents[i] = t * a * m;
        tangents[i + 1] = t * b * m;
      }
    }
  }

  let d = `M${coords[0].x.toFixed(2)} ${coords[0].y.toFixed(2)}`;
  for (let i = 0; i < len - 1; i += 1) {
    const p0 = coords[i];
    const p1 = coords[i + 1];
    const segDx = dx[i] / 3;
    const cp1x = p0.x + segDx;
    const cp1y = p0.y + tangents[i] * segDx;
    const cp2x = p1.x - segDx;
    const cp2y = p1.y - tangents[i + 1] * segDx;
    d += ` C${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`;
  }
  return d;
}

const SERIES_OPTIONS: ReadonlyArray<SegmentedOption<CumulativeSeriesKey>> = [
  {
    value: 'cash',
    label: '现金累计',
    icon: (
      <span
        className="h-1.5 w-1.5 rounded-full"
        style={{ backgroundColor: SERIES_META.cash.color }}
        aria-hidden="true"
      />
    ),
  },
  {
    value: 'pre',
    label: '交易累计 · 分成前',
    icon: (
      <span
        className="h-1.5 w-1.5 rounded-full"
        style={{ backgroundColor: SERIES_META.pre.color }}
        aria-hidden="true"
      />
    ),
  },
  {
    value: 'post',
    label: '交易累计 · 分成后',
    icon: (
      <span
        className="h-1.5 w-1.5 rounded-full"
        style={{ backgroundColor: SERIES_META.post.color }}
        aria-hidden="true"
      />
    ),
  },
];

function useElementWidth(): [(node: HTMLDivElement | null) => void, number] {
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    if (!node) return;
    const update = () => setWidth(Math.round(node.getBoundingClientRect().width));
    update();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update);
      return () => window.removeEventListener('resize', update);
    }
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, [node]);

  return [setNode, width];
}

function estimateLabelTextWidth(text: string): number {
  let width = 0;
  for (const char of Array.from(text)) {
    if (char === ' ') width += 3;
    else if (char === '≈') width += 11;
    else if (char.charCodeAt(0) > 0x2e80) width += 11;
    else width += 6.6;
  }
  return width;
}

interface FoldBandRender {
  run: ChartFoldRun;
  xStart: number;
  xEnd: number;
  bandWidth: number;
  centerX: number;
  mode: 'full' | 'two-line' | 'rotated';
  fullText: string;
  line1: string;
  line2: string;
  fullPillW: number;
  twoPillW: number;
  rotatedH: number;
  labelX: number;
  labelY: number;
}

const FOLD_LABEL_PILL_W = 16;

interface CumulativeLineChartProps {
  dates: string[];
  points: CumulativePoint[];
  comparePoints?: CumulativePoint[] | null;
  compareLabel?: string;
  compareColor?: string;
  color: string;
  seriesLabel: string;
  layout: ChartTimeLayout;
  onActiveChange?: (index: number | null) => void;
}

const TOOLTIP_WIDTH = 204;

function CumulativeLineChart({
  dates,
  points,
  comparePoints,
  compareLabel,
  compareColor = '#89A8CC',
  color,
  seriesLabel,
  layout,
  onActiveChange,
}: CumulativeLineChartProps) {
  const [setNode, measuredWidth] = useElementWidth();
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const gradientId = `cum-gradient-${safeId}`;
  const glowFilterId = `cum-glow-${safeId}`;

  const n = points.length;
  const hasCompare = Boolean(comparePoints && comparePoints.length === n && n > 1);
  const chartWidth = measuredWidth > 0 ? measuredWidth : 640;
  const height = chartWidth < 420 ? 220 : 256;
  const isFlat = layout.isFlat;

  useEffect(() => {
    setHoverIndex((prev) => {
      if (prev == null) return null;
      return Math.max(0, Math.min(n - 1, prev));
    });
  }, [n]);

  useEffect(() => {
    onActiveChange?.(hoverIndex);
  }, [hoverIndex, onActiveChange]);

  const values = hasCompare && comparePoints
    ? [...points.map((p) => p.value), ...comparePoints.map((p) => p.value)]
    : points.map((p) => p.value);
  const axis = computeChartYAxis(values);

  const left = 56;
  const right = 18;
  const top = 18;
  const bottom = 28;
  const plotW = Math.max(20, chartWidth - left - right);
  const plotH = Math.max(20, height - top - bottom);

  const xFor = (index: number) => {
    if (n <= 1) return left + plotW / 2;
    if (isFlat || layout.totalUnits <= 0) {
      return left + (index / Math.max(1, n - 1)) * plotW;
    }
    return left + ((layout.units[index] ?? 0) / layout.totalUnits) * plotW;
  };
  const yFor = (value: number) =>
    top + ((axis.max - value) / (axis.max - axis.min)) * plotH;

  const zeroY = yFor(0);
  const coords = points.map((point, index) => ({ x: xFor(index), y: yFor(point.value) }));
  const linePath = buildMonotoneSplinePath(coords);
  const areaPath =
    n > 1
      ? `${linePath} L${coords[n - 1].x.toFixed(2)} ${zeroY.toFixed(2)} L${coords[0].x.toFixed(2)} ${zeroY.toFixed(2)} Z`
      : '';

  const compareCoords =
    hasCompare && comparePoints
      ? comparePoints.map((point, index) => ({ x: xFor(index), y: yFor(point.value) }))
      : [];
  const compareLinePath = hasCompare ? buildMonotoneSplinePath(compareCoords) : '';
  const gapPolygonPoints =
    hasCompare && compareCoords.length === coords.length
      ? [
          ...compareCoords.map((c) => `${c.x.toFixed(2)},${c.y.toFixed(2)}`),
          ...[...coords].reverse().map((c) => `${c.x.toFixed(2)},${c.y.toFixed(2)}`),
        ].join(' ')
      : '';

  const foldBands: FoldBandRender[] = isFlat
    ? []
    : layout.foldRuns.map((run) => {
        const xStart = xFor(run.startIndex);
        const xEnd = xFor(run.endIndex);
        const bandWidth = Math.max(0, xEnd - xStart);
        const centerX = (xStart + xEnd) / 2;
        const fullText = `≈ ${run.days} 天无变动`;
        const line1 = `≈ ${run.days} 天`;
        const line2 = '无变动';
        const fullPillW = estimateLabelTextWidth(fullText) + 14;
        const twoPillW = Math.max(estimateLabelTextWidth(line1), estimateLabelTextWidth(line2)) + 14;
        const rotatedH = estimateLabelTextWidth(fullText) + 12;
        const mode: FoldBandRender['mode'] =
          bandWidth >= fullPillW + 2
            ? 'full'
            : bandWidth >= twoPillW + 2
              ? 'two-line'
              : 'rotated';
        const labelX =
          mode === 'full'
            ? Math.max(left + fullPillW / 2 + 2, Math.min(left + plotW - fullPillW / 2 - 2, centerX))
            : mode === 'two-line'
              ? Math.max(left + twoPillW / 2 + 2, Math.min(left + plotW - twoPillW / 2 - 2, centerX))
              : Math.max(
                  left + FOLD_LABEL_PILL_W / 2 + 2,
                  Math.min(left + plotW - FOLD_LABEL_PILL_W / 2 - 2, centerX),
                );

        // The cumulative curve is flat inside an idle run. Keep the label on
        // the free top/bottom rail, or beside the line if both rails cross it.
        const bandValue = points[run.startIndex]?.value ?? 0;
        const bandY = yFor(bandValue);
        const blockH = mode === 'full' ? 18 : mode === 'two-line' ? 32 : rotatedH;
        const inset = 8;
        const placeLabelY = (): number => {
          if (bandY >= top + inset + blockH + 8) return top + inset + blockH / 2;
          if (bandY <= top + plotH - inset - blockH - 8) return top + plotH - inset - blockH / 2;
          const aboveY = bandY - 8 - blockH / 2;
          const belowY = bandY + 8 + blockH / 2;
          const aboveFits = aboveY - blockH / 2 >= top + 2;
          const belowFits = belowY + blockH / 2 <= top + plotH - 2;
          if (aboveFits && !belowFits) return aboveY;
          if (belowFits && !aboveFits) return belowY;
          return bandY - top >= top + plotH - bandY
            ? Math.max(top + 2 + blockH / 2, aboveY)
            : Math.min(top + plotH - 2 - blockH / 2, belowY);
        };
        const labelY = placeLabelY();
        return {
          run,
          xStart,
          xEnd,
          bandWidth,
          centerX,
          mode,
          fullText,
          line1,
          line2,
          fullPillW,
          twoPillW,
          rotatedH,
          labelX,
          labelY,
        };
      });

  const foldBoundaryXs = Array.from(
    new Set(
      foldBands.flatMap((band) => {
        const xs: number[] = [];
        if (band.run.startIndex > 0) xs.push(Number(band.xStart.toFixed(2)));
        if (band.run.endIndex < n - 1) xs.push(Number(band.xEnd.toFixed(2)));
        return xs;
      }),
    ),
  );

  const activeIndex = hoverIndex != null && hoverIndex >= 0 && hoverIndex < n ? hoverIndex : null;
  const activePoint = activeIndex != null ? points[activeIndex] : null;
  const activeFoldRun =
    activeIndex != null && !isFlat
      ? layout.foldRuns.find((run) => activeIndex >= run.startIndex && activeIndex <= run.endIndex) ?? null
      : null;
  const activeX = activeIndex != null ? xFor(activeIndex) : 0;
  const activeY = activePoint ? yFor(activePoint.value) : 0;

  const tooltipLeft = Math.max(
    8,
    Math.min(Math.max(8, chartWidth - TOOLTIP_WIDTH - 8), activeX - TOOLTIP_WIDTH / 2),
  );
  const tooltipHeightEstimate = activeFoldRun ? 118 : 88;
  const tooltipTop = isFlat
    ? 8
    : Math.max(
        4,
        Math.min(
          height - tooltipHeightEstimate - 4,
          activeY < height / 2 ? activeY + 12 : activeY - tooltipHeightEstimate,
        ),
      );

  const firstDate = dates[0] ?? '';
  const lastDate = dates[dates.length - 1] ?? '';
  const lastValue = points[n - 1]?.value ?? 0;
  const baseSummary = `${seriesLabel}，${formatDateCN(firstDate)}至${formatDateCN(lastDate)}，共 ${n} 个自然日。期末累计 ${signedMoney(lastValue)}，区间变动 ${signedMoney(lastValue)}。`;
  const timelineNote = isFlat
    ? '所选区间该口径无变动。使用左右方向键逐日查看数值。'
    : layout.isFolded
      ? `已折叠 ${layout.foldedDays} 天无变动（${layout.foldRuns.length} 段），横轴为压缩后的时间轴；使用左右方向键逐日查看数值。`
      : layout.foldableDays > 0
        ? '完整时间轴未折叠；使用左右方向键逐日查看数值。'
        : '使用左右方向键逐日查看数值。';
  const ariaLabel = `累计走势图：${baseSummary}${timelineNote}`;
  const chartState = isFlat
    ? 'flat'
    : layout.isFolded
      ? 'folded'
      : layout.foldableDays > 0
        ? 'full'
        : 'continuous';

  const clampIndex = (index: number) => Math.max(0, Math.min(n - 1, index));

  const handlePointer = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (n === 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const localX = ((event.clientX - rect.left) / rect.width) * chartWidth;

    if (isFlat) {
      const ratio = n <= 1 ? 0 : Math.max(0, Math.min(1, localX / Math.max(1, chartWidth)));
      setHoverIndex(clampIndex(Math.round(ratio * (n - 1))));
      return;
    }

    if (localX < left - 12 || localX > left + plotW + 12) {
      setHoverIndex(null);
      return;
    }
    const ratio = n <= 1 ? 0 : Math.max(0, Math.min(1, (localX - left) / plotW));
    const targetUnit = ratio * layout.totalUnits;
    setHoverIndex(nearestChartIndexForUnit(layout.units, targetUnit));
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (n === 0) return;
    const last = n - 1;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      setHoverIndex(clampIndex(hoverIndex == null ? last - 1 : hoverIndex - 1));
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      setHoverIndex(clampIndex(hoverIndex == null ? last : hoverIndex + 1));
    } else if (event.key === 'Home') {
      event.preventDefault();
      setHoverIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setHoverIndex(last);
    } else if (event.key === 'Escape') {
      setHoverIndex(null);
    }
  };

  const xTicks = isFlat
    ? []
    : computeFoldedXTickIndices(layout, plotW, {
        maxTicks: chartWidth < 420 ? 4 : chartWidth < 760 ? 6 : 8,
        minGapPx: 52,
      });

  const liveAnnouncement = activePoint
    ? `${formatDateCN(activePoint.date)}，${seriesLabel} ${signedMoney(activePoint.value)}，当日变动 ${
        activePoint.delta === 0 ? '无' : signedMoney(activePoint.delta)
      }${
        activeFoldRun
          ? `，位于折叠段 ${formatDateDot(activeFoldRun.startDate)} 至 ${formatDateDot(activeFoldRun.endDate)}，共 ${activeFoldRun.days} 天无变动`
          : ''
      }${isFlat ? '，所选区间该口径无变动' : ''}`
    : '';

  return (
    <div
      ref={setNode}
      role="group"
      tabIndex={0}
      data-testid="cumulative-chart"
      data-chart-state={chartState}
      aria-label={ariaLabel}
      className={cn('relative mt-4 rounded-md', isFlat && 'flex flex-1 flex-col')}
      onPointerMove={handlePointer}
      onPointerDown={handlePointer}
      onPointerLeave={() => setHoverIndex(null)}
      onFocus={() => {
        if (hoverIndex == null) setHoverIndex(n - 1);
      }}
      onBlur={() => setHoverIndex(null)}
      onKeyDown={handleKeyDown}
    >
      {isFlat ? (
        <div className="flex min-h-[200px] flex-1 flex-col items-center justify-center gap-2.5 rounded-md border border-dashed border-line bg-surface-2/15 px-4 py-8 text-center sm:min-h-[220px]">
          <svg width="112" height="12" viewBox="0 0 112 12" fill="none" aria-hidden="true" focusable="false">
            <line
              x1="2"
              y1="6"
              x2="110"
              y2="6"
              stroke="var(--ink-3)"
              strokeOpacity="0.65"
              strokeWidth="1.5"
              strokeDasharray="4 5"
              strokeLinecap="round"
            />
          </svg>
          <div className="text-xs font-medium text-ink-2">所选区间该口径无变动</div>
          <div className="text-[11px] leading-relaxed text-ink-3">
            「{seriesLabel}」全区间累计均保持不变。
          </div>
        </div>
      ) : (
        <svg
          width={chartWidth}
          height={height}
          viewBox={`0 0 ${chartWidth} ${height}`}
          className="instrument-dots block max-w-full rounded-[5px]"
          aria-hidden="true"
          focusable="false"
        >
          <defs>
            <linearGradient
              id={gradientId}
              x1="0"
              y1={top}
              x2="0"
              y2={top + plotH}
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor={color} stopOpacity="0.22" />
              <stop offset="58%" stopColor={color} stopOpacity="0.06" />
              <stop offset="100%" stopColor={color} stopOpacity="0" />
            </linearGradient>
            <filter id={glowFilterId} x="-10%" y="-20%" width="120%" height="140%">
              <feDropShadow dx="0" dy="0" stdDeviation="2.4" floodColor={color} floodOpacity="0.32" />
            </filter>
          </defs>

          {/* Folded idle-run bands (behind grid / curve) */}
          {foldBands.map((band) => (
            <rect
              key={`fold-fill-${band.run.startDate}-${band.run.endDate}`}
              data-testid="chart-fold-band"
              data-fold-start={band.run.startDate}
              data-fold-end={band.run.endDate}
              data-fold-days={band.run.days}
              x={band.xStart}
              y={top}
              width={Math.max(1, band.bandWidth)}
              height={plotH}
              rx={2}
              fill="rgba(255,255,255,0.024)"
            />
          ))}

          {axis.ticks.map((tick) => {
            const y = yFor(tick);
            const isZero = tick === 0;
            return (
              <g key={tick}>
                <line
                  x1={left}
                  x2={left + plotW}
                  y1={y}
                  y2={y}
                  stroke={isZero ? 'rgba(255,255,255,0.17)' : 'rgba(255,255,255,0.06)'}
                  strokeWidth={1}
                  shapeRendering="crispEdges"
                />
                <text
                  x={left - 8}
                  y={y}
                  textAnchor="end"
                  dominantBaseline="middle"
                  data-testid="cumulative-axis-tick"
                  data-axis-zero={isZero ? 'true' : undefined}
                  fontSize={11}
                  fill={isZero ? 'var(--ink-2)' : 'var(--ink-3)'}
                  fontFamily="var(--font-mono)"
                >
                  {formatAxisMoney(tick)}
                </text>
              </g>
            );
          })}

          {/* Dashed fold boundaries with light break slashes */}
          {foldBoundaryXs.map((boundaryX) => (
            <g key={`fold-edge-${boundaryX}`} aria-hidden="true">
              <line
                x1={boundaryX}
                x2={boundaryX}
                y1={top}
                y2={top + plotH}
                stroke="rgba(255,255,255,0.16)"
                strokeWidth={1}
                strokeDasharray="2 4"
                shapeRendering="crispEdges"
              />
              <line
                x1={boundaryX - 3}
                y1={top + 3}
                x2={boundaryX + 3}
                y2={top + 9}
                stroke="rgba(255,255,255,0.34)"
                strokeWidth={1.2}
                strokeLinecap="round"
              />
              <line
                x1={boundaryX - 3}
                y1={top + plotH - 9}
                x2={boundaryX + 3}
                y2={top + plotH - 3}
                stroke="rgba(255,255,255,0.34)"
                strokeWidth={1.2}
                strokeLinecap="round"
              />
            </g>
          ))}

          {xTicks.map((index) => {
            const x = xFor(index);
            const anchor =
              n <= 1
                ? 'middle'
                : index === 0
                  ? 'start'
                  : index === n - 1
                    ? 'end'
                    : x - left < 20
                      ? 'start'
                      : left + plotW - x < 20
                        ? 'end'
                        : 'middle';
            return (
              <text
                key={index}
                x={x}
                y={height - 8}
                textAnchor={anchor}
                fontSize={11}
                fill="var(--ink-3)"
                fontFamily="var(--font-mono)"
                data-testid="cumulative-x-tick"
                data-x-date={dates[index] ?? ''}
              >
                {dates[index]?.slice(5).replace('-', '/')}
              </text>
            );
          })}

          {areaPath && <path d={areaPath} fill={`url(#${gradientId})`} />}
          {gapPolygonPoints && (
            <polygon
              data-testid="chart-split-gap"
              points={gapPolygonPoints}
              fill="rgba(245, 243, 238, 0.045)"
            />
          )}
          {compareLinePath && (
            <path
              data-testid="chart-compare-line"
              d={compareLinePath}
              fill="none"
              stroke={compareColor}
              strokeOpacity={0.58}
              strokeWidth={1.4}
              strokeDasharray="3 3"
              strokeLinecap="round"
            />
          )}
          {n > 1 && (
            <path
              d={linePath}
              fill="none"
              stroke={color}
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              filter={`url(#${glowFilterId})`}
            />
          )}

          {n > 0 && (
            <g>
              <circle
                cx={xFor(n - 1)}
                cy={yFor(points[n - 1].value)}
                r={8.5}
                fill={color}
                fillOpacity={0.14}
              />
              <circle
                cx={xFor(n - 1)}
                cy={yFor(points[n - 1].value)}
                r={n === 1 ? 4.5 : 3.4}
                fill="var(--surface-1)"
                stroke={color}
                strokeWidth={2}
              />
            </g>
          )}

          {/* Folded band labels */}
          {foldBands.map((band) => (
            <g
              key={`fold-label-${band.run.startDate}-${band.run.endDate}`}
              data-testid="chart-fold-label-group"
              pointerEvents="none"
            >
              {band.mode === 'full' && (
                <>
                  <rect
                    x={band.labelX - band.fullPillW / 2}
                    y={band.labelY - 9}
                    width={band.fullPillW}
                    height={18}
                    rx={4}
                    fill="var(--surface-1)"
                    fillOpacity={0.88}
                    stroke="rgba(255,255,255,0.08)"
                    strokeWidth={0.75}
                  />
                  <text
                    data-testid="chart-fold-label"
                    x={band.labelX}
                    y={band.labelY}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fontSize={11}
                    fill="var(--ink-3)"
                    fontFamily="var(--font-sans)"
                  >
                    {band.fullText}
                  </text>
                </>
              )}
              {band.mode === 'two-line' && (
                <>
                  <rect
                    x={band.labelX - band.twoPillW / 2}
                    y={band.labelY - 16}
                    width={band.twoPillW}
                    height={32}
                    rx={4}
                    fill="var(--surface-1)"
                    fillOpacity={0.88}
                    stroke="rgba(255,255,255,0.08)"
                    strokeWidth={0.75}
                  />
                  <text
                    data-testid="chart-fold-label"
                    x={band.labelX}
                    y={band.labelY}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fontSize={11}
                    fill="var(--ink-3)"
                    fontFamily="var(--font-sans)"
                  >
                    <tspan x={band.labelX} y={band.labelY - 6.5}>
                      {band.line1}
                    </tspan>
                    <tspan x={band.labelX} y={band.labelY + 6.5}>
                      {band.line2}
                    </tspan>
                  </text>
                </>
              )}
              {band.mode === 'rotated' && (
                <>
                  <rect
                    x={band.labelX - FOLD_LABEL_PILL_W / 2}
                    y={band.labelY - band.rotatedH / 2}
                    width={FOLD_LABEL_PILL_W}
                    height={band.rotatedH}
                    rx={4}
                    fill="var(--surface-1)"
                    fillOpacity={0.88}
                    stroke="rgba(255,255,255,0.08)"
                    strokeWidth={0.75}
                  />
                  <text
                    data-testid="chart-fold-label"
                    x={band.labelX}
                    y={band.labelY}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fontSize={11}
                    fill="var(--ink-3)"
                    fontFamily="var(--font-sans)"
                    transform={`rotate(-90 ${band.labelX} ${band.labelY})`}
                  >
                    {band.fullText}
                  </text>
                </>
              )}
            </g>
          ))}

          {activePoint && activeIndex != null && (
            <g>
              <line
                x1={activeX}
                x2={activeX}
                y1={top}
                y2={top + plotH}
                stroke="rgba(245,243,238,0.28)"
                strokeWidth={1}
              />
              {hasCompare && comparePoints && comparePoints[activeIndex] && (
                <circle
                  cx={activeX}
                  cy={yFor(comparePoints[activeIndex].value)}
                  r={3.2}
                  fill="var(--surface-1)"
                  stroke={compareColor}
                  strokeWidth={1.6}
                />
              )}
              <circle cx={activeX} cy={activeY} r={10} fill={color} fillOpacity={0.16} />
              <circle cx={activeX} cy={activeY} r={4.5} fill="var(--surface-1)" stroke={color} strokeWidth={2} />
              <circle cx={activeX} cy={activeY} r={1.8} fill={color} />
            </g>
          )}
        </svg>
      )}

      {activePoint && activeIndex != null && (
        <div
          role="tooltip"
          className="pointer-events-none absolute z-10 w-[204px] rounded-[6px] border border-line-strong bg-surface-2/95 px-3 py-2.5 shadow-2xl backdrop-blur-md"
          style={{ left: tooltipLeft, top: tooltipTop }}
        >
          <div className="text-[11px] leading-none text-ink-3">{formatDateCN(activePoint.date)}</div>
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 truncate text-[11px] text-ink-2">
              <span
                className="h-1.5 w-1.5 shrink-0 rounded-full"
                style={{ backgroundColor: color }}
                aria-hidden="true"
              />
              {seriesLabel}
            </span>
          </div>
          {activeFoldRun && (
            <div
              data-testid="chart-tooltip-fold"
              className="mt-1 text-[11px] leading-snug text-ink-3"
            >
              折叠段 {formatDateShort(activeFoldRun.startDate)}–{formatDateShort(activeFoldRun.endDate)} ·
              ≈ {activeFoldRun.days} 天无变动
            </div>
          )}
          <div className="mt-1 font-mono text-[14px] font-medium text-ink tabular-nums">
            {signedMoney(activePoint.value)}
          </div>
          <div className="mt-1 flex items-center justify-between gap-2 text-[11px]">
            <span className="text-ink-3">当日变动</span>
            <span className={cn('font-mono tabular-nums', toneTextClass(activePoint.delta, 'text-ink-3'))}>
              {activePoint.delta === 0 ? '无变动' : signedMoney(activePoint.delta)}
            </span>
          </div>
          {hasCompare && comparePoints && comparePoints[activeIndex] && (
            <div className="mt-1.5 border-t border-line pt-1.5 text-[11px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-ink-3">{compareLabel ?? '分成前'}</span>
                <span className="font-mono text-ink-2 tabular-nums">
                  {signedMoney(comparePoints[activeIndex].value)}
                </span>
              </div>
              <div className="mt-0.5 flex items-center justify-between gap-2">
                <span className="text-ink-3">累计分成差</span>
                <span className="font-mono text-ink-3 tabular-nums">
                  {signedMoney(activePoint.value - comparePoints[activeIndex].value)}
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      <p className="sr-only" aria-live="polite">
        {liveAnnouncement}
      </p>
    </div>
  );
}

export interface CumulativeChartPanelProps {
  data: DashboardResponse;
  from: string | null;
  to: string | null;
  className?: string;
}

export function CumulativeChartPanel({ data, from, to, className }: CumulativeChartPanelProps) {
  useDisplayCurrency();
  const [selectedSeries, setSelectedSeries] = useState<CumulativeSeriesKey | null>(null);
  const [showComparePre, setShowComparePre] = useState(true);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const chart = useMemo(() => buildDashboardChartData(data, from, to), [data, from, to]);

  // Until cash flows exist, a flat zero cash line hides the trading result;
  // show post-split trading P&L by default whenever there is trading activity.
  const defaultSeries = useMemo<CumulativeSeriesKey>(() => {
    const hasCashFlowActivity = data.cashFlows.some(
      (row) => row.netCents !== 0 || row.costsCents !== 0 || row.payoutsCents !== 0,
    );
    if (hasCashFlowActivity) return 'cash';
    if (data.dailyPnl.length > 0) return 'post';
    return 'cash';
  }, [data]);

  const seriesKey = selectedSeries ?? defaultSeries;
  const meta = SERIES_META[seriesKey];
  const series = chart.series[seriesKey];
  const preSeries = chart.series.pre;
  const canComparePre =
    seriesKey === 'post' &&
    preSeries.points.length === series.points.length &&
    series.points.length > 1;
  const activePoint =
    activeIndex != null && activeIndex >= 0 && activeIndex < series.points.length
      ? series.points[activeIndex]
      : null;
  const activeComparePoint =
    canComparePre && showComparePre && activeIndex != null
      ? preSeries.points[activeIndex] ?? null
      : null;
  const displayValue = activePoint ? activePoint.value : series.finalValue;
  const tone = moneyTone(displayValue);
  const hasChart = chart.hasData && series.points.length > 0;
  const firstDate = chart.dates[0] ?? '';
  const lastDate = chart.dates[chart.dates.length - 1] ?? '';
  const seriesValues = series.points.map((point) => point.value);
  const highValue = seriesValues.length > 0 ? Math.max(...seriesValues) : 0;
  const lowValue = seriesValues.length > 0 ? Math.min(...seriesValues) : 0;

  const viewKey = `${seriesKey}|${from ?? 'all'}|${to ?? 'all'}|${firstDate}|${lastDate}`;
  const [timelineMode, setTimelineMode] = useState<{ key: string; showFull: boolean }>({
    key: viewKey,
    showFull: false,
  });
  // Reset to auto-folding whenever the series or date range changes. This
  // render-time adjustment avoids a stale "full" value resurfacing when a
  // previously viewed series/range is selected again.
  if (timelineMode.key !== viewKey) {
    setTimelineMode({ key: viewKey, showFull: false });
  }
  const showFullTimeline = timelineMode.key === viewKey && timelineMode.showFull;
  const setShowFullTimeline = (showFull: boolean) => setTimelineMode({ key: viewKey, showFull });

  const layout = useMemo(
    () => buildChartTimeLayout(series.points, { foldIdle: !showFullTimeline }),
    [series.points, showFullTimeline],
  );

  const hasFoldToggle = !layout.isFlat && layout.foldableRuns.length > 0;
  const foldSummaryText = layout.isFlat
    ? null
    : layout.isFolded
      ? `已折叠 ${layout.foldedDays} 天无变动`
      : hasFoldToggle
        ? '未折叠'
        : null;

  return (
    <Panel
      title="累计走势"
      subtitle={
        layout.isFolded ? '非等距时间轴 · 按当前区间累计' : '连续日历轴 · 按当前区间累计'
      }
      actions={
        <div className="max-w-full overflow-x-auto">
          <SegmentedControl<CumulativeSeriesKey>
            ariaLabel="累计走势口径"
            value={seriesKey}
            onChange={setSelectedSeries}
            options={SERIES_OPTIONS}
            size="sm"
          />
        </div>
      }
      className={cn('h-full overflow-hidden', layout.isFlat && 'flex flex-col', className)}
      bodyClassName={layout.isFlat ? 'flex flex-1 flex-col' : undefined}
    >
      {!hasChart ? (
        <EmptyState
          compact
          icon={<LineChart className="h-4 w-4" aria-hidden="true" />}
          title="所选区间暂无走势数据"
          description="调整日期范围，或导入 Tradovate 流水 / 记录成本与出金后，这里会生成连续累计曲线。"
        />
      ) : (
        <>
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
            <div className="min-w-0">
              <div
                data-testid="chart-series-label"
                className="micro-label inline-flex items-center gap-1.5"
                style={{ color: meta.color }}
              >
                <span
                  className="h-1.5 w-1.5 shrink-0 rounded-full"
                  style={{ backgroundColor: meta.color }}
                  aria-hidden="true"
                />
                {activePoint
                  ? `${formatDateDot(activePoint.date)} · ${meta.label}`
                  : `期末累计 · ${meta.label}`}
              </div>
              <div className="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <div
                  data-testid="chart-final-value"
                  className="font-mono text-[28px] leading-none font-light tracking-[-0.03em] text-ink tabular-nums sm:text-[34px]"
                >
                  {signedMoney(displayValue)}
                </div>
                {activePoint && (
                  <span
                    data-testid="chart-live-delta"
                    className={cn(
                      'font-mono text-xs tabular-nums',
                      toneTextClass(activePoint.delta, 'text-ink-3'),
                    )}
                  >
                    当日 {activePoint.delta === 0 ? '无变动' : signedMoney(activePoint.delta)}
                  </span>
                )}
                {activeComparePoint && (
                  <span className="font-mono text-xs text-ink-3 tabular-nums">
                    分成前 {signedMoney(activeComparePoint.value)}
                  </span>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {canComparePre && (
                <button
                  type="button"
                  data-testid="chart-compare-pre-toggle"
                  aria-pressed={showComparePre}
                  onClick={() => setShowComparePre((prev) => !prev)}
                  className={cn(
                    'inline-flex h-6 cursor-pointer items-center gap-1.5 rounded-[5px] border px-2 text-[11px] font-medium transition-terminal',
                    showComparePre
                      ? 'border-info-line bg-info-soft text-info'
                      : 'border-line bg-surface-2/60 text-ink-3 hover:text-ink-2',
                  )}
                >
                  <span
                    aria-hidden="true"
                    className="inline-block w-3 border-t border-dashed border-current"
                  />
                  叠加分成前
                </button>
              )}
              <Badge tone={tone} dot size="sm">
                {tone === 'profit' ? '累计为正' : tone === 'loss' ? '累计为负' : '累计持平'}
              </Badge>
            </div>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-3">
            <span>{meta.description}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              图表区间 {firstDate ? formatDateDot(firstDate) : '—'} – {lastDate ? formatDateDot(lastDate) : '—'}
            </span>
            {seriesKey !== 'cash' && data.summary.hasEstimatedDays && (
              <Badge tone="warning" size="sm">
                含估算日
              </Badge>
            )}
          </div>

          <CumulativeLineChart
            key={seriesKey}
            dates={chart.dates}
            points={series.points}
            comparePoints={canComparePre && showComparePre ? preSeries.points : null}
            compareLabel="分成前累计"
            compareColor={SERIES_META.pre.color}
            color={meta.color}
            seriesLabel={meta.label}
            layout={layout}
            onActiveChange={setActiveIndex}
          />

          <div className="mt-2.5 border-t border-line pt-2.5 text-[11px] text-ink-3">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <span className="inline-flex items-center gap-1.5">
                {!layout.isFlat && (
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: meta.color }}
                    aria-hidden="true"
                  />
                )}
                {layout.isFlat ? '虚线：零值基准' : `实线：${meta.label} · 阴影：相对零线`}
              </span>
              <span className="font-mono tabular-nums">
                {chart.dates.length} 个自然日{foldSummaryText ? ` · ${foldSummaryText}` : ''}
              </span>
            </div>

            {(!layout.isFlat || hasFoldToggle) && (
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                {!layout.isFlat ? (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <span>
                      区间高点{' '}
                      <span className="font-mono text-ink-2 tabular-nums">{signedMoney(highValue)}</span>
                    </span>
                    <span>
                      区间低点{' '}
                      <span className="font-mono text-ink-2 tabular-nums">{signedMoney(lowValue)}</span>
                    </span>
                  </div>
                ) : (
                  <span />
                )}
                {hasFoldToggle && (
                  <span
                    data-testid="chart-fold-controls"
                    role="group"
                    aria-label="时间轴折叠"
                    className="inline-flex items-center gap-1.5"
                  >
                    <button
                      type="button"
                      data-testid="chart-fold-toggle"
                      aria-pressed={!showFullTimeline}
                      onClick={() => setShowFullTimeline(false)}
                      className={cn(
                        'cursor-pointer rounded-[3px] p-0 text-[11px] leading-4 transition-terminal hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                        !showFullTimeline
                          ? 'font-medium text-accent underline decoration-accent/45 underline-offset-[3px]'
                          : 'text-ink-3',
                      )}
                    >
                      折叠无变动
                    </button>
                    <span className="text-ink-3" aria-hidden="true">
                      /
                    </span>
                    <button
                      type="button"
                      data-testid="chart-full-timeline-toggle"
                      aria-pressed={showFullTimeline}
                      onClick={() => setShowFullTimeline(true)}
                      className={cn(
                        'cursor-pointer rounded-[3px] p-0 text-[11px] leading-4 transition-terminal hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                        showFullTimeline
                          ? 'font-medium text-accent underline decoration-accent/45 underline-offset-[3px]'
                          : 'text-ink-3',
                      )}
                    >
                      完整时间轴
                    </button>
                  </span>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </Panel>
  );
}

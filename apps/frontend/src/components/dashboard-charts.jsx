import { useMemo } from "react";

const COMPLIANCE_TIER_COLORS = {
  COMPLIANT: "#15803d",
  AT_RISK: "#b45309",
  NON_COMPLIANT: "#b91c1c"
};

const ROLE_COLORS = {
  RN: "#1d4ed8",
  EN: "#0f766e",
  PCW: "#d97706",
  AGENCY: "#64748b",
  OTHER: "#94a3b8"
};

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function toFiniteNumber(value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return 0;
  }

  return parsed;
}

function formatDateTick(dateString) {
  const parsed = Date.parse(`${dateString}T00:00:00`);
  if (Number.isNaN(parsed)) {
    return dateString;
  }

  return new Date(parsed).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric"
  });
}

function formatPercentage(value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return "-";
  }

  return `${parsed.toFixed(1)}%`;
}

function formatMinutes(value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return "-";
  }

  return `${Math.round(parsed).toLocaleString()} min`;
}

function polarToCartesian(cx, cy, radius, angleDegrees) {
  const angleRadians = ((angleDegrees - 90) * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(angleRadians),
    y: cy + radius * Math.sin(angleRadians)
  };
}

function buildDonutSlicePath({ cx, cy, innerRadius, outerRadius, startAngle, endAngle }) {
  const outerStart = polarToCartesian(cx, cy, outerRadius, endAngle);
  const outerEnd = polarToCartesian(cx, cy, outerRadius, startAngle);
  const innerStart = polarToCartesian(cx, cy, innerRadius, endAngle);
  const innerEnd = polarToCartesian(cx, cy, innerRadius, startAngle);
  const largeArcFlag = endAngle - startAngle > 180 ? 1 : 0;

  return [
    `M ${outerStart.x} ${outerStart.y}`,
    `A ${outerRadius} ${outerRadius} 0 ${largeArcFlag} 0 ${outerEnd.x} ${outerEnd.y}`,
    `L ${innerEnd.x} ${innerEnd.y}`,
    `A ${innerRadius} ${innerRadius} 0 ${largeArcFlag} 1 ${innerStart.x} ${innerStart.y}`,
    "Z"
  ].join(" ");
}

function getXLabelIndexes(pointCount) {
  if (pointCount <= 0) {
    return [];
  }

  const indexes = new Set([0, pointCount - 1]);
  const step = pointCount <= 7 ? 1 : Math.ceil(pointCount / 5);
  for (let index = step; index < pointCount - 1; index += step) {
    indexes.add(index);
  }

  return Array.from(indexes).sort((a, b) => a - b);
}

function ComplianceLegend() {
  return (
    <div className="chart-legend" aria-label="Compliance legend">
      <span className="chart-legend-item">
        <span
          className="chart-legend-swatch"
          style={{ backgroundColor: COMPLIANCE_TIER_COLORS.COMPLIANT }}
          aria-hidden="true"
        />
        Compliant
      </span>
      <span className="chart-legend-item">
        <span
          className="chart-legend-swatch"
          style={{ backgroundColor: COMPLIANCE_TIER_COLORS.AT_RISK }}
          aria-hidden="true"
        />
        At Risk
      </span>
      <span className="chart-legend-item">
        <span
          className="chart-legend-swatch"
          style={{ backgroundColor: COMPLIANCE_TIER_COLORS.NON_COMPLIANT }}
          aria-hidden="true"
        />
        Non-Compliant
      </span>
      <span className="chart-legend-item chart-legend-line chart-legend-line-target">100% Target</span>
      <span className="chart-legend-item chart-legend-line chart-legend-line-warning">85% Watch</span>
    </div>
  );
}

function buildDonutSegments(items) {
  const total = items.reduce((sum, item) => sum + item.value, 0);
  if (total <= 0) {
    return {
      total: 0,
      items: []
    };
  }

  let angleCursor = 0;
  const segments = items
    .filter((item) => item.value > 0)
    .map((item) => {
      const portion = item.value / total;
      const startAngle = angleCursor;
      const endAngle = angleCursor + portion * 360;
      angleCursor = endAngle;

      return {
        ...item,
        portion,
        startAngle,
        endAngle
      };
    });

  return {
    total,
    items: segments
  };
}

function DonutBreakdownChart({
  items = [],
  centerLabel = "Total",
  centerValue,
  valueFormatter = (value) => String(value),
  ariaLabel = "Donut chart",
  emptyStateLabel = "No breakdown data available."
}) {
  const segments = useMemo(() => {
    if (!Array.isArray(items) || items.length === 0) {
      return { total: 0, items: [] };
    }

    const normalized = items.map((item) => ({
      ...item,
      value: toFiniteNumber(item.value),
      color: item.color || "#1e63e9"
    }));

    return buildDonutSegments(normalized);
  }, [items]);

  if (!segments.items.length) {
    return <p className="empty-state">{emptyStateLabel}</p>;
  }

  const cx = 130;
  const cy = 120;
  const innerRadius = 54;
  const outerRadius = 92;
  const centerValueText =
    centerValue !== undefined
      ? typeof centerValue === "number"
        ? valueFormatter(centerValue)
        : centerValue
      : valueFormatter(segments.total);

  return (
    <div className="donut-layout">
      <div className="chart-shell donut-shell">
        <svg className="chart-svg donut-svg" viewBox="0 0 260 240" role="img" aria-label={ariaLabel}>
          {segments.items.length === 1 && (
            <circle
              cx={cx}
              cy={cy}
              r={(innerRadius + outerRadius) / 2}
              fill="none"
              stroke={segments.items[0].color}
              strokeWidth={outerRadius - innerRadius}
            />
          )}

          {segments.items.length > 1 &&
            segments.items.map((item) => (
              <path
                key={item.key}
                d={buildDonutSlicePath({
                  cx,
                  cy,
                  innerRadius,
                  outerRadius,
                  startAngle: item.startAngle,
                  endAngle: item.endAngle
                })}
                fill={item.color}
              >
                <title>{`${item.label}: ${valueFormatter(item.value)} (${(item.portion * 100).toFixed(1)}%)`}</title>
              </path>
            ))}

          <circle cx={cx} cy={cy} r={innerRadius - 1} fill="#ffffff" />
          <text x={cx} y={cy - 4} textAnchor="middle" className="chart-center-label">
            {centerLabel}
          </text>
          <text x={cx} y={cy + 18} textAnchor="middle" className="chart-center-value">
            {centerValueText}
          </text>
        </svg>
      </div>

      <div className="chart-legend chart-legend-vertical" aria-label="Donut breakdown legend">
        {segments.items.map((item) => (
          <span key={item.key} className="chart-legend-item">
            <span className="chart-legend-swatch" style={{ backgroundColor: item.color }} aria-hidden="true" />
            {item.label}: {valueFormatter(item.value)}
          </span>
        ))}
      </div>
    </div>
  );
}

export function ComplianceTrendChart({ points = [] }) {
  const chartData = useMemo(() => {
    if (!Array.isArray(points) || points.length === 0) {
      return null;
    }

    const width = 820;
    const height = 300;
    const margin = { top: 18, right: 14, bottom: 38, left: 46 };
    const chartWidth = width - margin.left - margin.right;
    const chartHeight = height - margin.top - margin.bottom;
    const maxRaw = Math.max(
      105,
      ...points.map((point) => toFiniteNumber(point.compliancePercentage)),
      100
    );
    const maxY = Math.ceil(maxRaw / 5) * 5;
    const minY = 0;
    const denominator = maxY - minY || 1;
    const xStep = points.length > 1 ? chartWidth / (points.length - 1) : 0;

    const mappedPoints = points.map((point, index) => {
      const value = clamp(toFiniteNumber(point.compliancePercentage), minY, maxY);
      const x = margin.left + index * xStep;
      const y = margin.top + ((maxY - value) / denominator) * chartHeight;

      return {
        ...point,
        x,
        y,
        value,
        color: COMPLIANCE_TIER_COLORS[point.complianceTier] || COMPLIANCE_TIER_COLORS.NON_COMPLIANT
      };
    });

    const linePath = mappedPoints
      .map((point, index) => `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`)
      .join(" ");
    const areaPath = [
      linePath,
      `L ${mappedPoints.at(-1).x} ${height - margin.bottom}`,
      `L ${mappedPoints[0].x} ${height - margin.bottom}`,
      "Z"
    ].join(" ");

    function toY(value) {
      const clampedValue = clamp(value, minY, maxY);
      return margin.top + ((maxY - clampedValue) / denominator) * chartHeight;
    }

    return {
      width,
      height,
      margin,
      maxY,
      mappedPoints,
      linePath,
      areaPath,
      threshold100Y: toY(100),
      threshold85Y: toY(85),
      yTicks: [0, 50, 85, 100].filter((tick, index, list) => tick <= maxY && list.indexOf(tick) === index),
      xLabelIndexes: getXLabelIndexes(points.length)
    };
  }, [points]);

  if (!chartData) {
    return <p className="empty-state">No trend data available.</p>;
  }

  return (
    <div className="chart-shell">
      <svg
        className="chart-svg"
        viewBox={`0 0 ${chartData.width} ${chartData.height}`}
        role="img"
        aria-label="14 day compliance trend"
      >
        <defs>
          <linearGradient id="complianceAreaGradient" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#60a5fa" stopOpacity="0.4" />
            <stop offset="100%" stopColor="#60a5fa" stopOpacity="0.04" />
          </linearGradient>
        </defs>

        {chartData.yTicks.map((tick) => {
          const y =
            chartData.margin.top +
            ((chartData.maxY - tick) / (chartData.maxY || 1)) *
              (chartData.height - chartData.margin.top - chartData.margin.bottom);
          return (
            <g key={tick}>
              <line
                x1={chartData.margin.left}
                x2={chartData.width - chartData.margin.right}
                y1={y}
                y2={y}
                stroke="#d9e2ec"
                strokeWidth="1"
              />
              <text x={chartData.margin.left - 8} y={y + 4} textAnchor="end" className="chart-axis-label">
                {tick}%
              </text>
            </g>
          );
        })}

        <line
          x1={chartData.margin.left}
          x2={chartData.width - chartData.margin.right}
          y1={chartData.threshold100Y}
          y2={chartData.threshold100Y}
          stroke="#14532d"
          strokeWidth="1.5"
          strokeDasharray="6 4"
        />
        <line
          x1={chartData.margin.left}
          x2={chartData.width - chartData.margin.right}
          y1={chartData.threshold85Y}
          y2={chartData.threshold85Y}
          stroke="#9a3412"
          strokeWidth="1.5"
          strokeDasharray="4 4"
        />

        <path d={chartData.areaPath} fill="url(#complianceAreaGradient)" />
        <path d={chartData.linePath} fill="none" stroke="#1d4ed8" strokeWidth="2.5" />

        {chartData.mappedPoints.map((point) => (
          <circle key={point.date} cx={point.x} cy={point.y} r="4.8" fill={point.color} stroke="#ffffff" strokeWidth="2">
            <title>{`${point.date}: ${formatPercentage(point.compliancePercentage)} (${point.complianceTier.replace("_", " ")})`}</title>
          </circle>
        ))}

        {chartData.xLabelIndexes.map((index) => {
          const point = chartData.mappedPoints[index];
          return (
            <text key={point.date} x={point.x} y={chartData.height - 12} textAnchor="middle" className="chart-axis-label">
              {formatDateTick(point.date)}
            </text>
          );
        })}
      </svg>
      <ComplianceLegend />
    </div>
  );
}

export function StaffBreakdownDonutChart({ staffBreakdown }) {
  const items = useMemo(() => {
    return [
      { key: "RN", label: "RN", value: toFiniteNumber(staffBreakdown?.RN), color: ROLE_COLORS.RN },
      { key: "EN", label: "EN", value: toFiniteNumber(staffBreakdown?.EN), color: ROLE_COLORS.EN },
      { key: "PCW", label: "PCW", value: toFiniteNumber(staffBreakdown?.PCW), color: ROLE_COLORS.PCW }
    ];
  }, [staffBreakdown]);

  return (
    <DonutBreakdownChart
      items={items}
      centerLabel="Total"
      valueFormatter={formatMinutes}
      ariaLabel="Staff minutes breakdown donut"
      emptyStateLabel="No staff breakdown data available."
    />
  );
}

export function RoleDistributionDonutChart({
  breakdown,
  totalLabel = "Total",
  valueFormatter = (value) => String(value),
  ariaLabel = "Role distribution donut",
  emptyStateLabel = "No role distribution data available.",
  centerValue
}) {
  const items = useMemo(() => {
    const baseItems = [
      { key: "RN", label: "RN", value: toFiniteNumber(breakdown?.RN), color: ROLE_COLORS.RN },
      { key: "EN", label: "EN", value: toFiniteNumber(breakdown?.EN), color: ROLE_COLORS.EN },
      { key: "PCW", label: "PCW", value: toFiniteNumber(breakdown?.PCW), color: ROLE_COLORS.PCW }
    ];
    const agencyValue = toFiniteNumber(breakdown?.Agency);
    const otherValue = toFiniteNumber(breakdown?.Other);

    if (agencyValue > 0) {
      baseItems.push({ key: "Agency", label: "Agency", value: agencyValue, color: ROLE_COLORS.AGENCY });
    }

    if (otherValue > 0) {
      baseItems.push({ key: "Other", label: "Other", value: otherValue, color: ROLE_COLORS.OTHER });
    }

    return baseItems;
  }, [breakdown]);

  return (
    <DonutBreakdownChart
      items={items}
      centerLabel={totalLabel}
      centerValue={centerValue}
      valueFormatter={valueFormatter}
      ariaLabel={ariaLabel}
      emptyStateLabel={emptyStateLabel}
    />
  );
}

export function ForecastProgressDonutChart({ projectedCompliancePercentage }) {
  const rawValue = Number(projectedCompliancePercentage);
  if (!Number.isFinite(rawValue)) {
    return <p className="empty-state">No forecast progress data available.</p>;
  }

  const projected = clamp(rawValue, 0, 100);
  const gap = Math.max(0, 100 - projected);
  const items = [
    {
      key: "projected",
      label: "Projected compliance",
      value: projected,
      color: COMPLIANCE_TIER_COLORS.COMPLIANT
    },
    {
      key: "gap",
      label: "Remaining gap",
      value: gap,
      color: COMPLIANCE_TIER_COLORS.AT_RISK
    }
  ];

  return (
    <DonutBreakdownChart
      items={items}
      centerLabel="Projected"
      centerValue={formatPercentage(projected)}
      valueFormatter={formatPercentage}
      ariaLabel="Forecast compliance progress donut"
      emptyStateLabel="No forecast progress data available."
    />
  );
}

export function DailyMinutesBarChart({ points = [] }) {
  const chartData = useMemo(() => {
    if (!Array.isArray(points) || points.length === 0) {
      return null;
    }

    const width = 820;
    const height = 260;
    const margin = { top: 18, right: 14, bottom: 40, left: 54 };
    const chartWidth = width - margin.left - margin.right;
    const chartHeight = height - margin.top - margin.bottom;
    const maxValue = Math.max(
      ...points.map((point) => toFiniteNumber(point.totalCareMinutes)),
      ...points.map((point) => toFiniteNumber(point.dailyTotalTarget))
    );
    const maxY = Math.max(1000, Math.ceil(maxValue / 500) * 500);
    const slotWidth = chartWidth / points.length;
    const barWidth = Math.max(4, slotWidth * 0.62);
    const targetValue = toFiniteNumber(points.at(-1)?.dailyTotalTarget);
    const xLabelIndexes = getXLabelIndexes(points.length);

    function toY(value) {
      const v = clamp(toFiniteNumber(value), 0, maxY);
      return margin.top + (1 - v / maxY) * chartHeight;
    }

    return {
      width,
      height,
      margin,
      maxY,
      barWidth,
      targetY: toY(targetValue),
      targetValue,
      xLabelIndexes,
      bars: points.map((point, index) => {
        const value = toFiniteNumber(point.totalCareMinutes);
        const barHeight = (value / maxY) * chartHeight;
        const x = margin.left + index * slotWidth + (slotWidth - barWidth) / 2;
        const y = margin.top + chartHeight - barHeight;

        return {
          ...point,
          x,
          y,
          barHeight,
          color: COMPLIANCE_TIER_COLORS[point.complianceTier] || "#3b82f6"
        };
      })
    };
  }, [points]);

  if (!chartData) {
    return <p className="empty-state">No daily minutes data available.</p>;
  }

  return (
    <div className="chart-shell">
      <svg className="chart-svg" viewBox={`0 0 ${chartData.width} ${chartData.height}`} role="img" aria-label="14 day total minutes bar chart">
        <line
          x1={chartData.margin.left}
          x2={chartData.width - chartData.margin.right}
          y1={chartData.targetY}
          y2={chartData.targetY}
          stroke="#0f172a"
          strokeWidth="1.5"
          strokeDasharray="6 4"
        />
        <text x={chartData.margin.left} y={chartData.targetY - 6} textAnchor="start" className="chart-axis-label">
          Target {formatMinutes(chartData.targetValue)}
        </text>

        {chartData.bars.map((bar) => (
          <g key={bar.date}>
            <rect x={bar.x} y={bar.y} width={chartData.barWidth} height={bar.barHeight} rx="4" fill={bar.color}>
              <title>{`${bar.date}: ${formatMinutes(bar.totalCareMinutes)} (${formatPercentage(bar.compliancePercentage)})`}</title>
            </rect>
          </g>
        ))}

        {chartData.xLabelIndexes.map((index) => {
          const bar = chartData.bars[index];
          return (
            <text
              key={bar.date}
              x={bar.x + chartData.barWidth / 2}
              y={chartData.height - 10}
              textAnchor="middle"
              className="chart-axis-label"
            >
              {formatDateTick(bar.date)}
            </text>
          );
        })}
      </svg>
      <div className="chart-legend" aria-label="Daily minutes legend">
        <span className="chart-legend-item chart-legend-line chart-legend-line-neutral">Daily target</span>
        <span className="chart-legend-item">
          <span className="chart-legend-swatch" style={{ backgroundColor: COMPLIANCE_TIER_COLORS.COMPLIANT }} aria-hidden="true" />
          Compliant days
        </span>
        <span className="chart-legend-item">
          <span className="chart-legend-swatch" style={{ backgroundColor: COMPLIANCE_TIER_COLORS.AT_RISK }} aria-hidden="true" />
          At-risk days
        </span>
        <span className="chart-legend-item">
          <span className="chart-legend-swatch" style={{ backgroundColor: COMPLIANCE_TIER_COLORS.NON_COMPLIANT }} aria-hidden="true" />
          Non-compliant days
        </span>
      </div>
    </div>
  );
}

"use client";

import { cn } from "@/lib/format";

export function ProgressBar({
  value,
  tone = "accent",
  className,
}: {
  value: number;
  tone?: "accent" | "success" | "warning" | "danger";
  className?: string;
}) {
  const width = Math.max(0, Math.min(100, value));
  const color =
    tone === "success"
      ? "bg-emerald-400"
      : tone === "warning"
        ? "bg-amber-400"
        : tone === "danger"
          ? "bg-red-400"
          : "bg-[#7aa7ff]";
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-white/[0.07]", className)}>
      <div className={cn("h-full rounded-full transition-[width] duration-500", color)} style={{ width: `${width}%` }} />
    </div>
  );
}

export function Ring({
  value,
  size = 84,
  stroke = 7,
  label,
  tone = "accent",
}: {
  value: number;
  size?: number;
  stroke?: number;
  label?: string;
  tone?: "accent" | "success" | "warning" | "danger";
}) {
  const clamped = Math.max(0, Math.min(100, value));
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;
  const color =
    tone === "success" ? "#4ade9f" : tone === "warning" ? "#f5c26b" : tone === "danger" ? "#f59090" : "#7aa7ff";
  return (
    <div className="inline-flex flex-col items-center gap-2">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth={stroke} />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            style={{ transition: "stroke-dashoffset 600ms ease" }}
          />
        </svg>
        <span className="absolute inset-0 grid place-items-center text-sm font-semibold tracking-[-0.03em] text-[var(--app-text)]">
          {Math.round(clamped)}%
        </span>
      </div>
      {label && <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--app-faint)]">{label}</span>}
    </div>
  );
}

export type BarDatum = { label: string; value: number; secondary?: number };

export function BarChart({
  data,
  height = 180,
  formatValue = (value: number) => String(value),
  showSecondary = false,
}: {
  data: BarDatum[];
  height?: number;
  formatValue?: (value: number) => string;
  showSecondary?: boolean;
}) {
  const max = Math.max(1, ...data.map((item) => item.value));
  if (data.length === 0) {
    return <p className="py-10 text-center text-xs text-[var(--app-faint)]">No data to chart yet.</p>;
  }
  return (
    <div className="w-full">
      <div className="flex items-end gap-2 sm:gap-3" style={{ height }}>
        {data.map((item, index) => {
          const pct = (item.value / max) * 100;
          return (
            <div key={`${item.label}-${index}`} className="group flex h-full min-w-0 flex-1 flex-col justify-end">
              <span className="mb-1.5 text-center text-[10px] font-medium text-[var(--app-muted)] opacity-0 transition group-hover:opacity-100">
                {formatValue(item.value)}
              </span>
              <div
                className="relative mx-auto w-full max-w-[42px] overflow-hidden rounded-t-md bg-gradient-to-t from-[#3b82f6]/40 to-[#8fb6ff] transition-all duration-500 group-hover:from-[#3b82f6]/60 group-hover:to-white"
                style={{ height: `${Math.max(3, pct)}%` }}
                title={`${item.label}: ${formatValue(item.value)}`}
              >
                {showSecondary && item.secondary !== undefined && (
                  <div
                    className="absolute bottom-0 left-0 right-0 bg-emerald-400/60"
                    style={{ height: `${Math.min(100, (item.secondary / Math.max(1, item.value)) * 100)}%` }}
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex gap-2 sm:gap-3">
        {data.map((item, index) => (
          <span key={`${item.label}-${index}`} className="min-w-0 flex-1 truncate text-center text-[10px] text-[var(--app-faint)]">
            {item.label}
          </span>
        ))}
      </div>
    </div>
  );
}

export function LineChart({
  points,
  height = 180,
  max,
  formatValue = (value: number) => String(value),
}: {
  points: Array<{ label: string; value: number }>;
  height?: number;
  max?: number;
  formatValue?: (value: number) => string;
}) {
  if (points.length === 0) {
    return <p className="py-10 text-center text-xs text-[var(--app-faint)]">No trend data yet.</p>;
  }
  const width = 560;
  const padX = 28;
  const padY = 18;
  const top = max ?? Math.max(1, ...points.map((point) => point.value)) * 1.1;
  const stepX = points.length > 1 ? (width - padX * 2) / (points.length - 1) : 0;
  const coords = points.map((point, index) => ({
    x: padX + index * stepX,
    y: height - padY - (point.value / top) * (height - padY * 2),
  }));
  const path = coords.map((coord, index) => `${index === 0 ? "M" : "L"} ${coord.x.toFixed(1)} ${coord.y.toFixed(1)}`).join(" ");
  const area = `${path} L ${coords[coords.length - 1].x.toFixed(1)} ${height - padY} L ${coords[0].x.toFixed(1)} ${height - padY} Z`;

  return (
    <div className="w-full">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" preserveAspectRatio="none" role="img" aria-label="Trend chart">
        <defs>
          <linearGradient id="lineFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#7aa7ff" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#7aa7ff" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map((ratio) => (
          <line
            key={ratio}
            x1={padX}
            x2={width - padX}
            y1={padY + ratio * (height - padY * 2)}
            y2={padY + ratio * (height - padY * 2)}
            stroke="rgba(163,184,214,0.1)"
            strokeDasharray="3 5"
          />
        ))}
        <path d={area} fill="url(#lineFill)" />
        <path d={path} fill="none" stroke="#8fb6ff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        {coords.map((coord, index) => (
          <g key={index}>
            <circle cx={coord.x} cy={coord.y} r="3" fill="#0e1628" stroke="#a9c6ff" strokeWidth="1.8">
              <title>{`${points[index].label}: ${formatValue(points[index].value)}`}</title>
            </circle>
          </g>
        ))}
      </svg>
      <div className="mt-1 flex justify-between gap-2 px-2">
        {points.map((point, index) => (
          <span key={`${point.label}-${index}`} className={cn("text-[10px] text-[var(--app-faint)]", points.length > 8 && index % 2 !== 0 && "hidden sm:inline")}>
            {point.label}
          </span>
        ))}
      </div>
    </div>
  );
}

export function DonutChart({
  segments,
  size = 140,
  centerValue,
  centerLabel,
}: {
  segments: Array<{ label: string; value: number; color: string }>;
  size?: number;
  centerValue?: string;
  centerLabel?: string;
}) {
  const total = segments.reduce((sum, item) => sum + item.value, 0);
  const stroke = 14;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="flex flex-wrap items-center gap-5">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth={stroke} />
          {total > 0 &&
            segments.map((segment) => {
              const length = (segment.value / total) * circumference;
              const circle = (
                <circle
                  key={segment.label}
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  fill="none"
                  stroke={segment.color}
                  strokeWidth={stroke}
                  strokeDasharray={`${length} ${circumference - length}`}
                  strokeDashoffset={-offset}
                />
              );
              offset += length;
              return circle;
            })}
        </svg>
        {(centerValue || centerLabel) && (
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-lg font-semibold tracking-[-0.03em] text-[var(--app-text)]">{centerValue}</span>
            <span className="text-[10px] uppercase tracking-[0.1em] text-[var(--app-faint)]">{centerLabel}</span>
          </div>
        )}
      </div>
      <ul className="space-y-2 text-xs">
        {segments.map((segment) => (
          <li key={segment.label} className="flex items-center gap-2 text-[var(--app-muted)]">
            <span className="h-2 w-2 rounded-full" style={{ background: segment.color }} />
            <span>{segment.label}</span>
            <span className="ml-auto pl-4 font-medium text-[var(--app-text)]">{segment.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

"use client";

import type { CognitiveState, DifficultyAdjustment } from "@/lib/cognitiveState";

interface Props {
  state: CognitiveState;
  recommendation: DifficultyAdjustment;
  isWarm: boolean;
}

export default function CognitiveDashboard({ state, recommendation, isWarm }: Props) {
  const recMeta: Record<DifficultyAdjustment, { label: string; color: string; bg: string }> = {
    increase: { label: "↑ Increase difficulty", color: "#4ade80", bg: "rgba(74,222,128,0.08)" },
    hold:     { label: "→ Hold difficulty",     color: "rgba(255,255,255,0.5)", bg: "rgba(255,255,255,0.04)" },
    decrease: { label: "↓ Ease difficulty",     color: "#fb923c", bg: "rgba(251,146,60,0.08)" },
    break:    { label: "⏸ Suggest a break",     color: "#f87171", bg: "rgba(248,113,113,0.08)" },
  };

  const rec = recMeta[recommendation];

  return (
    <div style={styles.panel}>
      <div style={styles.header}>
        <span style={styles.headerLabel}>COGNITIVE STATE</span>
        {!isWarm && <span style={styles.warmingBadge}>warming up…</span>}
      </div>

      {/* Three axes */}
      <div style={styles.axes}>
        <Gauge
          label="Focus"
          value={state.focus}
          description="attention quality"
          lowColor="#f87171"
          highColor="#4ade80"
          invert={false}
        />
        <Gauge
          label="Fatigue"
          value={state.fatigue}
          description="session wear"
          lowColor="#4ade80"
          highColor="#f87171"
          invert={true}
        />
        <Gauge
          label="Overload"
          value={state.overload}
          description="difficulty pressure"
          lowColor="#4ade80"
          highColor="#f87171"
          invert={true}
        />
      </div>

      {/* Composite bar */}
      <div style={styles.compositeRow}>
        <span style={styles.compositeLabel}>Cognitive load</span>
        <div style={styles.compositeTrack}>
          <div
            style={{
              ...styles.compositeFill,
              width: `${state.composite}%`,
              background: loadColor(state.composite),
              transition: "width 0.8s ease, background 0.8s ease",
            }}
          />
        </div>
        <span style={styles.compositeValue}>{state.composite}</span>
      </div>

      {/* Recommendation */}
      <div
        style={{
          ...styles.recBox,
          borderColor: rec.color,
          background: rec.bg,
          color: rec.color,
          opacity: isWarm ? 1 : 0.4,
          transition: "opacity 0.5s",
        }}
      >
        {rec.label}
      </div>

      {/* Signal breakdown */}
      <details style={styles.details}>
        <summary style={styles.summary}>Raw signals</summary>
        <div style={styles.signalGrid}>
          {Object.entries(state.signals).map(([k, v]) => (
            <div key={k} style={styles.signalRow}>
              <span style={styles.signalKey}>{camel(k)}</span>
              <span style={styles.signalVal}>{fmt(k, v)}</span>
            </div>
          ))}
        </div>
      </details>
    </div>
  );
}

// ── Gauge component ───────────────────────────────────────────────────────────

function Gauge({
  label,
  value,
  description,
  lowColor,
  highColor,
  invert,
}: {
  label: string;
  value: number;
  description: string;
  lowColor: string;
  highColor: string;
  invert: boolean;
}) {
  // Arc parameters
  const r = 28;
  const cx = 36;
  const cy = 36;
  const stroke = 5;
  const circumference = Math.PI * r; // half circle
  const progress = invert ? value / 100 : value / 100;
  const dashOffset = circumference * (1 - progress);

  const color = interpolateColor(lowColor, highColor, value / 100);

  return (
    <div style={styles.gauge}>
      <svg width="72" height="44" viewBox="0 0 72 44" style={{ overflow: "visible" }}>
        {/* Track */}
        <path
          d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth={stroke}
          strokeLinecap="round"
        />
        {/* Fill */}
        <path
          d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          style={{ transition: "stroke-dashoffset 0.8s ease, stroke 0.8s ease" }}
        />
        {/* Value */}
        <text
          x={cx}
          y={cy - 4}
          textAnchor="middle"
          dominantBaseline="auto"
          style={{
            fontSize: 14,
            fontWeight: 400,
            fill: color,
            fontFamily: '"DM Mono", monospace',
            transition: "fill 0.8s ease",
          }}
        >
          {value}
        </text>
      </svg>
      <div style={styles.gaugeLabel}>{label}</div>
      <div style={styles.gaugeDesc}>{description}</div>
    </div>
  );
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function loadColor(v: number): string {
  if (v < 35) return "#4ade80";
  if (v < 60) return "#facc15";
  if (v < 80) return "#fb923c";
  return "#f87171";
}

function interpolateColor(a: string, b: string, t: number): string {
  // Only handles hex-like "#rrggbb" or rgba shortcuts we know
  const parse = (c: string) => {
    const n = parseInt(c.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const ca = parse(a);
  const cb = parse(b);
  const r = Math.round(ca[0] + (cb[0] - ca[0]) * t);
  const g = Math.round(ca[1] + (cb[1] - ca[1]) * t);
  const bl = Math.round(ca[2] + (cb[2] - ca[2]) * t);
  return `rgb(${r},${g},${bl})`;
}

function camel(s: string): string {
  return s.replace(/([A-Z])/g, " $1").toLowerCase();
}

function fmt(key: string, v: number): string {
  if (key.includes("Ms")) return `${v.toLocaleString()}ms`;
  if (key.includes("Minutes")) return `${v}min`;
  if (key.includes("Rate") || key.includes("Frequency") || key.includes("Slowdown") || key.includes("Trend") || key.includes("Spread"))
    return v.toFixed(2);
  return String(v);
}

// ── Styles ────────────────────────────────────────────────────────────────────

const styles: Record<string, React.CSSProperties> = {
  panel: {
    width: 220,
    flexShrink: 0,
    background: "rgba(255,255,255,0.02)",
    border: "0.5px solid rgba(255,255,255,0.07)",
    borderRadius: 12,
    padding: "16px 16px 12px",
    display: "flex",
    flexDirection: "column",
    gap: 16,
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },
  headerLabel: {
    fontSize: 9,
    letterSpacing: "0.14em",
    color: "rgba(255,255,255,0.3)",
  },
  warmingBadge: {
    fontSize: 9,
    color: "rgba(255,200,50,0.5)",
    letterSpacing: "0.05em",
  },
  axes: {
    display: "flex",
    justifyContent: "space-between",
    gap: 4,
  },
  gauge: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: 2,
    flex: 1,
  },
  gaugeLabel: {
    fontSize: 11,
    color: "rgba(255,255,255,0.6)",
    fontWeight: 500,
  },
  gaugeDesc: {
    fontSize: 9,
    color: "rgba(255,255,255,0.2)",
    textAlign: "center",
  },
  compositeRow: {
    display: "flex",
    alignItems: "center",
    gap: 8,
  },
  compositeLabel: {
    fontSize: 10,
    color: "rgba(255,255,255,0.3)",
    whiteSpace: "nowrap",
    flex: "0 0 auto",
    width: 76,
  },
  compositeTrack: {
    flex: 1,
    height: 4,
    background: "rgba(255,255,255,0.07)",
    borderRadius: 2,
    overflow: "hidden",
  },
  compositeFill: {
    height: "100%",
    borderRadius: 2,
  },
  compositeValue: {
    fontSize: 10,
    color: "rgba(255,255,255,0.3)",
    width: 20,
    textAlign: "right",
  },
  recBox: {
    fontSize: 11,
    fontWeight: 500,
    padding: "8px 12px",
    borderRadius: 8,
    border: "0.5px solid",
    textAlign: "center",
    letterSpacing: "0.02em",
  },
  details: {
    borderTop: "0.5px solid rgba(255,255,255,0.06)",
    paddingTop: 8,
  },
  summary: {
    fontSize: 10,
    color: "rgba(255,255,255,0.25)",
    cursor: "pointer",
    letterSpacing: "0.05em",
    userSelect: "none",
  },
  signalGrid: {
    display: "flex",
    flexDirection: "column",
    gap: 4,
    marginTop: 8,
  },
  signalRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "baseline",
  },
  signalKey: {
    fontSize: 9,
    color: "rgba(255,255,255,0.2)",
    flex: 1,
  },
  signalVal: {
    fontSize: 9,
    color: "rgba(255,255,255,0.4)",
    fontFamily: '"DM Mono", monospace',
    textAlign: "right",
  },
};

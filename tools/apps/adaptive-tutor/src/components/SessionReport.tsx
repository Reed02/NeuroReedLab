"use client";

import type { SessionSummary } from "@/types/session";

interface Props {
  summary: SessionSummary;
  onRestart: () => void;
  getEvents: () => unknown[];
}

export default function SessionReport({ summary, onRestart, getEvents }: Props) {
  const fmtMs = (ms: number) => {
    if (ms < 1000) return `${Math.round(ms)}ms`;
    return `${(ms / 1000).toFixed(1)}s`;
  };

  const fmtDuration = (ms: number) => {
    const totalSec = Math.round(ms / 1000);
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${m}m ${s}s`;
  };

  const accuracy =
    summary.problemsAttempted > 0
      ? Math.round((summary.problemsSolved / summary.problemsAttempted) * 100)
      : 0;

  const metrics = [
    {
      label: "Duration",
      value: fmtDuration(summary.durationMs),
      note: "total session time",
    },
    {
      label: "Solved",
      value: `${summary.problemsSolved} / ${summary.problemsAttempted}`,
      note: `${accuracy}% accuracy`,
    },
    {
      label: "Avg time/problem",
      value: fmtMs(summary.avgTimePerProblemMs),
      note: "time to correct answer",
    },
    {
      label: "Avg edits/problem",
      value: summary.avgEditsPerProblem.toFixed(1),
      note: "deletions per problem",
    },
    {
      label: "Avg pauses/problem",
      value: summary.avgPausesPerProblem.toFixed(1),
      note: ">2s thinking pauses",
    },
    {
      label: "Longest pause",
      value: fmtMs(summary.longestPauseMs),
      note: "max hesitation",
    },
    {
      label: "Total events",
      value: summary.totalEvents.toString(),
      note: "recorded this session",
    },
  ];

  return (
    <div style={styles.wrap}>
      <div style={styles.badge}>SESSION COMPLETE</div>
      <h1 style={styles.title}>Summary</h1>
      <p style={styles.id}>
        Session ID: <code style={styles.code}>{summary.sessionId}</code>
      </p>

      <div style={styles.grid}>
        {metrics.map((m) => (
          <div key={m.label} style={styles.card}>
            <div style={styles.cardLabel}>{m.label}</div>
            <div style={styles.cardValue}>{m.value}</div>
            <div style={styles.cardNote}>{m.note}</div>
          </div>
        ))}
      </div>

      <div style={styles.dataNote}>
        This session is gone once you leave the page. Export it if you want to
        keep the raw events.
      </div>

      <div style={styles.actions}>
        <button onClick={onRestart} style={styles.restartBtn}>
          New session
        </button>
        <button
          onClick={() => {
            const raw = JSON.stringify(getEvents(), null, 2);
            const blob = new Blob([raw], { type: "application/json" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = `session_${summary.sessionId}.json`;
            a.click();
            URL.revokeObjectURL(url);
          }}
          style={styles.exportBtn}
        >
          Export JSON ↓
        </button>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  wrap: {
    maxWidth: 640,
    width: "100%",
  },
  badge: {
    fontSize: 11,
    letterSpacing: "0.15em",
    color: "rgba(255,255,255,0.3)",
    marginBottom: 16,
  },
  title: {
    fontSize: 40,
    fontWeight: 300,
    fontFamily: '"DM Serif Display", Georgia, serif',
    color: "#fff",
    margin: "0 0 8px",
  },
  id: {
    fontSize: 12,
    color: "rgba(255,255,255,0.25)",
    margin: "0 0 32px",
  },
  code: {
    fontFamily: '"DM Mono", "Fira Code", monospace',
    color: "rgba(99,120,255,0.8)",
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))",
    gap: 12,
    marginBottom: 28,
  },
  card: {
    background: "rgba(255,255,255,0.03)",
    border: "0.5px solid rgba(255,255,255,0.07)",
    borderRadius: 10,
    padding: "16px 18px",
  },
  cardLabel: {
    fontSize: 10,
    letterSpacing: "0.1em",
    color: "rgba(255,255,255,0.3)",
    textTransform: "uppercase",
    marginBottom: 6,
  },
  cardValue: {
    fontSize: 24,
    fontWeight: 300,
    color: "#fff",
    letterSpacing: "-0.02em",
    marginBottom: 4,
  },
  cardNote: {
    fontSize: 11,
    color: "rgba(255,255,255,0.25)",
  },
  dataNote: {
    fontSize: 12,
    color: "rgba(255,255,255,0.2)",
    marginBottom: 28,
    lineHeight: 1.6,
    padding: "12px 16px",
    border: "0.5px solid rgba(255,255,255,0.06)",
    borderRadius: 8,
    background: "rgba(255,255,255,0.01)",
  },
  actions: {
    display: "flex",
    gap: 12,
  },
  restartBtn: {
    background: "#fff",
    color: "#0a0a0f",
    border: "none",
    borderRadius: 8,
    padding: "12px 32px",
    fontSize: 14,
    fontWeight: 500,
    cursor: "pointer",
    fontFamily: '"DM Mono", "Fira Code", monospace',
  },
  exportBtn: {
    background: "transparent",
    border: "0.5px solid rgba(255,255,255,0.15)",
    color: "rgba(255,255,255,0.5)",
    borderRadius: 8,
    padding: "12px 24px",
    fontSize: 14,
    cursor: "pointer",
    fontFamily: '"DM Mono", "Fira Code", monospace',
  },
};

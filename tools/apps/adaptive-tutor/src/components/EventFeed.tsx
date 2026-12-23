"use client";

interface EventFeedProps {
  events: string[];
}

export default function EventFeed({ events }: EventFeedProps) {
  const colorFor = (label: string): string => {
    if (label.includes("correct")) return "#4ade80";
    if (label.includes("wrong")) return "#f87171";
    if (label.includes("edit")) return "#fb923c";
    if (label.includes("hint")) return "#facc15";
    if (label.includes("pause")) return "#a78bfa";
    if (label.includes("session")) return "rgba(255,255,255,0.6)";
    if (label.includes("problem_shown")) return "#60a5fa";
    if (label.includes("focus") || label.includes("blur"))
      return "rgba(255,255,255,0.3)";
    return "rgba(255,255,255,0.4)";
  };

  return (
    <div style={styles.panel}>
      <div style={styles.header}>
        <span style={styles.headerLabel}>LIVE EVENT LOG</span>
        <span style={styles.headerCount}>{events.length} recent</span>
      </div>
      <div style={styles.feed}>
        {events.length === 0 && (
          <div style={styles.empty}>Events will appear here…</div>
        )}
        {events.map((e, i) => (
          <div
            key={`${e}-${i}`}
            style={{
              ...styles.eventRow,
              color: colorFor(e),
              opacity: 1 - i * 0.065,
              fontSize: i === 0 ? 12 : 11,
            }}
          >
            <span style={styles.dot}>▸</span>
            {e}
          </div>
        ))}
      </div>
      <div style={styles.footer}>
        Kept in this tab only
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  panel: {
    width: 220,
    flexShrink: 0,
    background: "rgba(255,255,255,0.02)",
    border: "0.5px solid rgba(255,255,255,0.07)",
    borderRadius: 12,
    overflow: "hidden",
    display: "flex",
    flexDirection: "column",
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "10px 14px",
    borderBottom: "0.5px solid rgba(255,255,255,0.07)",
  },
  headerLabel: {
    fontSize: 9,
    letterSpacing: "0.14em",
    color: "rgba(255,255,255,0.3)",
  },
  headerCount: {
    fontSize: 10,
    color: "rgba(255,255,255,0.2)",
  },
  feed: {
    flex: 1,
    padding: "12px 14px",
    display: "flex",
    flexDirection: "column",
    gap: 8,
    minHeight: 300,
  },
  empty: {
    fontSize: 11,
    color: "rgba(255,255,255,0.15)",
    fontStyle: "italic",
  },
  eventRow: {
    display: "flex",
    alignItems: "flex-start",
    gap: 6,
    fontFamily: '"DM Mono", "Fira Code", monospace',
    lineHeight: 1.4,
    transition: "opacity 0.3s",
  },
  dot: {
    fontSize: 8,
    marginTop: 2,
    flexShrink: 0,
    opacity: 0.6,
  },
  footer: {
    padding: "8px 14px",
    borderTop: "0.5px solid rgba(255,255,255,0.05)",
    fontSize: 9,
    color: "rgba(255,255,255,0.15)",
    letterSpacing: "0.05em",
  },
};

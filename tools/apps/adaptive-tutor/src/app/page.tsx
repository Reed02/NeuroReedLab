"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { SessionLogger } from "@/lib/logger";
import { getProblem, checkAnswer } from "@/lib/problems";
import type { Problem } from "@/types/session";
import type { SessionSummary } from "@/types/session";
import { useCognitiveState } from "@/hooks/useCognitiveState";
import { nextLevel, cognitiveState } from "@/lib/cognitiveState";
import EventFeed from "@/components/EventFeed";
import SessionReport from "@/components/SessionReport";
import CognitiveDashboard from "@/components/CognitiveDashboard";

type Phase = "idle" | "session" | "done";

export default function SessionShell() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [problem, setProblem] = useState<Problem | null>(null);
  const [answer, setAnswer] = useState("");
  const [feedback, setFeedback] = useState<"correct" | "wrong" | null>(null);
  const [hintVisible, setHintVisible] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [problemElapsed, setProblemElapsed] = useState(0);
  const [solvedCount, setSolvedCount] = useState(0);
  const [attemptCount, setAttemptCount] = useState(0);
  const [summary, setSummary] = useState<SessionSummary | null>(null);
  const [recentEvents, setRecentEvents] = useState<string[]>([]);
  const [activeLogger, setActiveLogger] = useState<SessionLogger | null>(null);

  const [note, setNote] = useState("Starting at level 2.");
  const levelRef = useRef(2);
  const seenRef = useRef<string[]>([]);
  const triesRef = useRef({ wrong: 0, hint: false });
  const busyRef = useRef(false);

  const loggerRef = useRef<SessionLogger | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const problemTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // ── Cognitive state (live, polls every 1.5s) ───────────────────────────
  const { state: cogState, recommendation, isWarm } = useCognitiveState(activeLogger);

  // ── Timer ticks ────────────────────────────────────────────────────────

  const startTimers = useCallback(() => {
    timerRef.current = setInterval(() => {
      setElapsed((e) => e + 1);
    }, 1000);
    problemTimerRef.current = setInterval(() => {
      setProblemElapsed((e) => e + 1);
    }, 1000);
  }, []);

  const stopTimers = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (problemTimerRef.current) clearInterval(problemTimerRef.current);
  }, []);

  // ── Event feed helper ──────────────────────────────────────────────────

  const pushEvent = useCallback((label: string) => {
    setRecentEvents((prev) => [label, ...prev].slice(0, 12));
  }, []);

  // ── Start session ──────────────────────────────────────────────────────

  const startSession = useCallback(() => {
    const logger = new SessionLogger();
    loggerRef.current = logger;
    setActiveLogger(logger);
    setPhase("session");
    setElapsed(0);
    setSolvedCount(0);
    setAttemptCount(0);
    levelRef.current = 2;
    triesRef.current = { wrong: 0, hint: false };
    busyRef.current = false;
    setNote("Starting at level 2.");
    setRecentEvents([]);
    pushEvent("session_start");
    startTimers();

    const first = getProblem(2);
    setProblem(first);
    setProblemElapsed(0);
    setAnswer("");
    setFeedback(null);
    setHintVisible(false);
    logger.problemShown(first.id, first.question, first.difficulty);
    pushEvent(`problem_shown [${first.topic} lv${first.difficulty}]`);
    seenRef.current = [first.id];
    setTimeout(() => inputRef.current?.focus(), 50);
  }, [startTimers, pushEvent]);

  // ── Next problem ───────────────────────────────────────────────────────

  const nextProblem = useCallback(
    (solved: boolean) => {
      const logger = loggerRef.current;
      if (!logger) return;
      const change = nextLevel(levelRef.current, cognitiveState(logger.getEvents()), {
        solved,
        wrongTries: triesRef.current.wrong,
        usedHint: triesRef.current.hint,
      });
      if (change.level !== levelRef.current) {
        pushEvent(`level ${levelRef.current} → ${change.level}`);
      }
      levelRef.current = change.level;
      setNote(change.reason);
      triesRef.current = { wrong: 0, hint: false };
      busyRef.current = false;

      const next = getProblem(change.level, seenRef.current);
      seenRef.current = [...seenRef.current, next.id];
      setProblem(next);
      setProblemElapsed(0);
      setAnswer("");
      setFeedback(null);
      setHintVisible(false);
      logger.problemShown(next.id, next.question, next.difficulty);
      pushEvent(`problem_shown [${next.topic} lv${next.difficulty}]`);
      setTimeout(() => inputRef.current?.focus(), 50);
    },
    [pushEvent]
  );

  // ── Submit answer ──────────────────────────────────────────────────────

  const handleSubmit = useCallback(() => {
    if (busyRef.current || !problem || !loggerRef.current || answer.trim() === "") return;

    const correct = checkAnswer(answer, problem.answer);
    setAttemptCount((c) => c + 1);
    loggerRef.current.answerSubmitted(answer, correct);

    if (correct) {
      setFeedback("correct");
      setSolvedCount((c) => c + 1);
      pushEvent("answer_correct ✓");
      busyRef.current = true;
      setTimeout(() => nextProblem(true), 900);
    } else {
      setFeedback("wrong");
      triesRef.current.wrong++;
      pushEvent("answer_wrong ✗");
      setTimeout(() => setFeedback(null), 1200);
    }
  }, [problem, answer, nextProblem, pushEvent]);

  // ── Keystroke tracking ─────────────────────────────────────────────────

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "Enter") {
        handleSubmit();
        return;
      }
      const isDelete = e.key === "Backspace" || e.key === "Delete";
      loggerRef.current?.keystroke(
        e.key,
        (e.target as HTMLInputElement).value.length,
        isDelete
      );
      if (isDelete) {
        pushEvent("answer_edit (delete)");
      }
    },
    [handleSubmit, pushEvent]
  );

  // ── Hint ───────────────────────────────────────────────────────────────

  const requestHint = useCallback(() => {
    setHintVisible(true);
    triesRef.current.hint = true;
    loggerRef.current?.hintRequested();
    pushEvent("hint_requested");
  }, [pushEvent]);

  // ── End session ────────────────────────────────────────────────────────

  const endSession = useCallback(() => {
    busyRef.current = true;
    stopTimers();
    const s = loggerRef.current?.endSession() ?? null;
    setSummary(s);
    setPhase("done");
    pushEvent("session_end");
  }, [stopTimers, pushEvent]);

  // ── Cleanup ────────────────────────────────────────────────────────────

  useEffect(() => {
    return () => stopTimers();
  }, [stopTimers]);

  // ── Format helpers ─────────────────────────────────────────────────────

  const fmtTime = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${m}:${sec.toString().padStart(2, "0")}`;
  };

  // ── Difficulty dots ────────────────────────────────────────────────────

  const DifficultyDots = ({ level }: { level: number }) => (
    <div style={{ display: "flex", gap: 4 }}>
      {[1, 2, 3, 4, 5].map((i) => (
        <div
          key={i}
          style={{
            width: 6,
            height: 6,
            borderRadius: "50%",
            background:
              i <= level
                ? level <= 2
                  ? "#4ade80"
                  : level <= 3
                  ? "#facc15"
                  : "#f87171"
                : "rgba(255,255,255,0.15)",
            transition: "background 0.3s",
          }}
        />
      ))}
    </div>
  );

  // ══════════════════════════════════════════════════════════════════════
  // RENDER
  // ══════════════════════════════════════════════════════════════════════

  return (
    <div style={styles.root}>
      {/* ── IDLE SCREEN ─────────────────────────────────────────────── */}
      {phase === "idle" && (
        <div style={styles.idleScreen}>
          <div style={styles.idleBadge}>ADAPTIVE TUTOR · PROTOTYPE</div>
          <h1 style={styles.idleTitle}>Math Session</h1>
          <p style={styles.idleSubtitle}>
            Solve math problems at your own pace. The tutor watches your timing,
            pauses and mistakes, guesses how you are doing, and changes the
            difficulty to match. Everything stays in this browser tab.
          </p>
          <div style={styles.idleFeatures}>
            {[
              "Gets harder when you are doing well",
              "Eases off when you struggle",
              "Tells you why it changed",
              "The scores are a guess, not a measurement",
            ].map((f) => (
              <div key={f} style={styles.idleFeatureItem}>
                <span style={styles.idleFeatureDot}>◆</span> {f}
              </div>
            ))}
          </div>
          <button onClick={startSession} style={styles.startBtn}>
            Start session
          </button>
        </div>
      )}

      {/* ── SESSION SCREEN ───────────────────────────────────────────── */}
      {phase === "session" && problem && (
        <div style={styles.sessionLayout}>
          {/* Left: problem area */}
          <div style={styles.problemArea}>
            {/* Header bar */}
            <div style={styles.headerBar}>
              <div style={styles.headerLeft}>
                <span style={styles.timerLabel}>Session</span>
                <span style={styles.timerValue}>{fmtTime(elapsed)}</span>
              </div>
              <div style={styles.headerCenter}>
                <span style={styles.solvedBadge}>
                  {solvedCount} solved · {attemptCount} attempts
                </span>
              </div>
              <div style={styles.headerRight}>
                <button onClick={endSession} style={styles.endBtn}>
                  End session
                </button>
              </div>
            </div>

            {/* Problem card */}
            <div
              style={{
                ...styles.problemCard,
                borderColor:
                  feedback === "correct"
                    ? "#4ade80"
                    : feedback === "wrong"
                    ? "#f87171"
                    : "rgba(255,255,255,0.08)",
                transition: "border-color 0.2s",
              }}
            >
              {/* Topic + difficulty */}
              <div style={styles.problemMeta}>
                <span style={styles.topicBadge}>{problem.topic}</span>
                <DifficultyDots level={problem.difficulty} />
                <span style={styles.problemTimer}>{fmtTime(problemElapsed)}</span>
              </div>

              {/* Question */}
              <div style={styles.questionText}>{problem.question}</div>

              {/* Answer input */}
              <div style={styles.inputRow}>
                <input
                  ref={inputRef}
                  value={answer}
                  onChange={(e) => setAnswer(e.target.value)}
                  onKeyDown={handleKeyDown}
                  onFocus={() => {
                    loggerRef.current?.inputFocused();
                    pushEvent("answer_focus");
                  }}
                  onBlur={() => {
                    loggerRef.current?.inputBlurred();
                    pushEvent("answer_blur");
                  }}
                  placeholder="Your answer…"
                  aria-label="Your answer"
                  style={{
                    ...styles.answerInput,
                    borderColor:
                      feedback === "correct"
                        ? "#4ade80"
                        : feedback === "wrong"
                        ? "#f87171"
                        : "rgba(255,255,255,0.2)",
                  }}
                  autoComplete="off"
                  spellCheck={false}
                />
                <button onClick={handleSubmit} style={styles.submitBtn}>
                  Submit
                </button>
              </div>

              {/* Feedback line */}
              <div style={styles.feedbackLine}>
                {feedback === "correct" && (
                  <span style={{ color: "#4ade80" }}>
                    ✓ Correct — next problem loading…
                  </span>
                )}
                {feedback === "wrong" && (
                  <span style={{ color: "#f87171" }}>
                    ✗ Not quite — try again
                  </span>
                )}
                {feedback === null && (
                  <span style={{ color: "transparent" }}>–</span>
                )}
              </div>

              {/* Hint */}
              <div style={styles.hintArea}>
                {hintVisible ? (
                  <div style={styles.hintBox}>
                    <span style={styles.hintLabel}>Hint</span>
                    {problem.hint}
                  </div>
                ) : (
                  <button onClick={requestHint} style={styles.hintBtn}>
                    Show hint
                  </button>
                )}
              </div>
            </div>

            <div style={{ textAlign: "center", marginTop: 14, fontSize: 13, color: "rgba(255,255,255,0.6)" }} aria-live="polite">
              Level {problem.difficulty}. {note}
            </div>

            {/* Skip link */}
            <div style={{ textAlign: "center", marginTop: 12 }}>
              <button
                onClick={() => { if (!busyRef.current) nextProblem(false); }}
                style={styles.skipBtn}
              >
                Skip this problem →
              </button>
            </div>
          </div>

          {/* Right: cognitive dashboard + event feed */}
          <div style={{ display: "flex", flexDirection: "column", gap: 12, width: 220, flexShrink: 0 }}>
            <CognitiveDashboard
              state={cogState}
              recommendation={recommendation}
              isWarm={isWarm}
            />
            <EventFeed events={recentEvents} />
          </div>
        </div>
      )}

      {/* ── DONE SCREEN ──────────────────────────────────────────────── */}
      {phase === "done" && summary && (
        <SessionReport
          getEvents={() => loggerRef.current?.getEvents() ?? []}
          summary={summary}
          onRestart={() => {
            setSummary(null);
            setPhase("idle");
          }}
        />
      )}
    </div>
  );
}

// ══ Styles ════════════════════════════════════════════════════════════════

const styles: Record<string, React.CSSProperties> = {
  root: {
    minHeight: "100vh",
    background: "#0a0a0f",
    color: "#e8e6df",
    fontFamily: '"DM Mono", "Fira Code", "Courier New", monospace',
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "24px",
    boxSizing: "border-box",
  },

  // ── Idle ────────────────────────────────────────────────────────────────
  idleScreen: {
    maxWidth: 520,
    width: "100%",
    textAlign: "center",
  },
  idleBadge: {
    display: "inline-block",
    fontSize: 11,
    letterSpacing: "0.15em",
    color: "rgba(255,255,255,0.35)",
    border: "0.5px solid rgba(255,255,255,0.12)",
    padding: "4px 12px",
    borderRadius: 4,
    marginBottom: 32,
  },
  idleTitle: {
    fontSize: 48,
    fontWeight: 300,
    letterSpacing: "-0.02em",
    margin: "0 0 16px",
    fontFamily: '"DM Serif Display", Georgia, serif',
    color: "#fff",
  },
  idleSubtitle: {
    fontSize: 14,
    lineHeight: 1.7,
    color: "rgba(255,255,255,0.5)",
    margin: "0 0 32px",
  },
  idleFeatures: {
    display: "flex",
    flexDirection: "column",
    gap: 8,
    marginBottom: 40,
    textAlign: "left",
  },
  idleFeatureItem: {
    fontSize: 13,
    color: "rgba(255,255,255,0.45)",
    padding: "8px 16px",
    border: "0.5px solid rgba(255,255,255,0.07)",
    borderRadius: 6,
    background: "rgba(255,255,255,0.02)",
  },
  idleFeatureDot: {
    color: "rgba(99,120,255,0.8)",
    marginRight: 8,
    fontSize: 10,
  },
  startBtn: {
    padding: "14px 48px",
    background: "#fff",
    color: "#0a0a0f",
    border: "none",
    borderRadius: 8,
    fontSize: 15,
    fontWeight: 500,
    cursor: "pointer",
    fontFamily: "inherit",
    letterSpacing: "0.02em",
  },

  // ── Session ─────────────────────────────────────────────────────────────
  sessionLayout: {
    display: "flex",
    flexWrap: "wrap",
    gap: 24,
    width: "100%",
    maxWidth: 960,
    alignItems: "flex-start",
  },
  problemArea: {
    flex: "1 1 320px",
    minWidth: 0,
  },
  headerBar: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 20,
    padding: "10px 0",
    borderBottom: "0.5px solid rgba(255,255,255,0.08)",
  },
  headerLeft: {
    display: "flex",
    alignItems: "baseline",
    gap: 8,
  },
  timerLabel: {
    fontSize: 11,
    color: "rgba(255,255,255,0.3)",
    letterSpacing: "0.1em",
    textTransform: "uppercase",
  },
  timerValue: {
    fontSize: 20,
    fontWeight: 300,
    color: "#fff",
    letterSpacing: "0.05em",
  },
  headerCenter: {
  },
  solvedBadge: {
    fontSize: 12,
    color: "rgba(255,255,255,0.35)",
  },
  headerRight: {},
  endBtn: {
    background: "transparent",
    border: "0.5px solid rgba(255,255,255,0.15)",
    color: "rgba(255,255,255,0.5)",
    padding: "6px 14px",
    borderRadius: 6,
    fontSize: 12,
    cursor: "pointer",
    fontFamily: "inherit",
  },

  problemCard: {
    background: "rgba(255,255,255,0.03)",
    border: "0.5px solid rgba(255,255,255,0.08)",
    borderRadius: 16,
    padding: "32px 36px",
  },
  problemMeta: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    marginBottom: 24,
  },
  topicBadge: {
    fontSize: 11,
    letterSpacing: "0.1em",
    color: "rgba(99,120,255,0.9)",
    background: "rgba(99,120,255,0.08)",
    padding: "3px 10px",
    borderRadius: 4,
    textTransform: "uppercase",
  },
  problemTimer: {
    marginLeft: "auto",
    fontSize: 12,
    color: "rgba(255,255,255,0.25)",
    letterSpacing: "0.05em",
  },
  questionText: {
    fontSize: 22,
    fontWeight: 300,
    lineHeight: 1.5,
    color: "#fff",
    marginBottom: 28,
    fontFamily: '"DM Serif Display", Georgia, serif',
    letterSpacing: "-0.01em",
  },
  inputRow: {
    display: "flex",
    gap: 12,
    marginBottom: 12,
  },
  answerInput: {
    flex: 1,
    background: "rgba(255,255,255,0.05)",
    border: "0.5px solid rgba(255,255,255,0.2)",
    borderRadius: 8,
    padding: "12px 16px",
    fontSize: 16,
    color: "#fff",
    outline: "none",
    fontFamily: "inherit",
    transition: "border-color 0.2s",
  },
  submitBtn: {
    background: "#fff",
    color: "#0a0a0f",
    border: "none",
    borderRadius: 8,
    padding: "12px 24px",
    fontSize: 14,
    fontWeight: 500,
    cursor: "pointer",
    fontFamily: "inherit",
    flexShrink: 0,
  },
  feedbackLine: {
    fontSize: 13,
    minHeight: 20,
    marginBottom: 20,
  },
  hintArea: {
    marginTop: 4,
  },
  hintBtn: {
    background: "transparent",
    border: "0.5px solid rgba(255,255,255,0.1)",
    color: "rgba(255,255,255,0.35)",
    padding: "7px 16px",
    borderRadius: 6,
    fontSize: 12,
    cursor: "pointer",
    fontFamily: "inherit",
  },
  hintBox: {
    background: "rgba(255,200,50,0.05)",
    border: "0.5px solid rgba(255,200,50,0.2)",
    borderRadius: 8,
    padding: "12px 16px",
    fontSize: 13,
    color: "rgba(255,200,100,0.85)",
    lineHeight: 1.6,
  },
  hintLabel: {
    display: "block",
    fontSize: 10,
    letterSpacing: "0.12em",
    color: "rgba(255,200,50,0.5)",
    marginBottom: 4,
    textTransform: "uppercase",
  },
  skipBtn: {
    background: "transparent",
    border: "none",
    color: "rgba(255,255,255,0.5)",
    fontSize: 12,
    cursor: "pointer",
    fontFamily: "inherit",
  },
};

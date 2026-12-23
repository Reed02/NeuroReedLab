import type { SessionEvent } from "@/types/session";

// ─── Output type ────────────────────────────────────────────────────────────

export interface CognitiveState {
  focus: number;      // 0–100  (100 = sharp, 0 = scattered/distracted)
  fatigue: number;    // 0–100  (100 = exhausted, 0 = fresh)
  overload: number;   // 0–100  (100 = overwhelmed, 0 = comfortable)
  composite: number;  // 0–100  weighted difficulty recommendation
  signals: SignalBreakdown;
}

export interface SignalBreakdown {
  // Focus signals
  responseTimeSpread: number; // spread of response times (std dev / mean)
  pauseRate: number;          // pauses per minute
  pauseDurationAvgMs: number;

  // Fatigue signals
  elapsedMinutes: number;
  errorRateTrend: number;     // -1 (improving) to +1 (worsening)
  keystrokeSlowdown: number;  // 0–1, how much slower vs session start

  // Overload signals
  consecutiveWrong: number;
  editFrequency: number;      // edits per keystroke (0–1)
  hintRate: number;           // hints per problem
}

// ─── Configuration ──────────────────────────────────────────────────────────

export interface ScoringConfig {
  windowMs: number;           // how far back to look, in ms
  recentAnswers: number;      // how many recent answers to look at
  focusWeight: number;        // weight for composite score
  fatigueWeight: number;
  overloadWeight: number;
}

export const DEFAULT_CONFIG: ScoringConfig = {
  windowMs: 180_000,
  recentAnswers: 10,
  focusWeight: 0.35,
  fatigueWeight: 0.30,
  overloadWeight: 0.35,
};

// ─── Helpers ────────────────────────────────────────────────────────────────

function clamp(v: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, v));
}

function mean(arr: number[]): number {
  if (arr.length === 0) return 0;
  return arr.reduce((s, v) => s + v, 0) / arr.length;
}

function variance(arr: number[]): number {
  if (arr.length < 2) return 0;
  const m = mean(arr);
  return mean(arr.map((v) => (v - m) ** 2));
}

// Linear trend slope via least-squares (returns + if increasing, - if decreasing)
function trendSlope(arr: number[]): number {
  const n = arr.length;
  if (n < 2) return 0;
  const xs = arr.map((_, i) => i);
  const mx = mean(xs);
  const my = mean(arr);
  const num = xs.reduce((s, x, i) => s + (x - mx) * (arr[i] - my), 0);
  const den = xs.reduce((s, x) => s + (x - mx) ** 2, 0);
  return den === 0 ? 0 : num / den;
}

// ─── Main scoring function ───────────────────────────────────────────────────

export function cognitiveState(
  events: SessionEvent[],
  config: ScoringConfig = DEFAULT_CONFIG
): CognitiveState {
  if (events.length < 3) {
    // Not enough data yet, so return a neutral baseline
    return neutralState();
  }

  const sessionStartMs = events[0].timestamp;
  const nowMs = events[events.length - 1].timestamp;
  const elapsedMinutes = (nowMs - sessionStartMs) / 60_000;

  // Look at the last few minutes. Rates divide by the length of this window,
  // not by the whole session. Dividing by the session made the pause rate
  // drift toward zero the longer someone worked.
  const windowStart = Math.max(sessionStartMs, nowMs - config.windowMs);
  const window = events.filter((e) => e.timestamp >= windowStart);
  const windowMinutes = Math.max((nowMs - windowStart) / 60_000, 0.25);

  // ── Collect raw signal data ───────────────────────────────────────────────

  // Response times: ms between problem_shown and answer_correct/wrong
  const responseTimes: number[] = [];
  let lastProblemShownMs: number | null = null;
  for (const e of events) {
    if (e.type === "problem_shown") {
      lastProblemShownMs = e.timestamp;
    } else if (
      (e.type === "answer_correct" || e.type === "answer_wrong") &&
      lastProblemShownMs !== null
    ) {
      responseTimes.push(e.timestamp - lastProblemShownMs);
      lastProblemShownMs = null;
    }
  }

  // Pauses
  const pauseEvents = window.filter((e) => e.type === "pause_end");
  const pauseDurations = pauseEvents.map(
    (e) => (e.payload.pauseDurationMs as number) ?? 0
  );
  const pauseRate = pauseEvents.length / windowMinutes;
  const recentTimes = responseTimes.slice(-config.recentAnswers);
  const responseTimeSpread =
    recentTimes.length >= 3 ? Math.sqrt(variance(recentTimes)) / mean(recentTimes) : 0;
  const pauseDurationAvgMs = mean(pauseDurations);

  // Keystroke timing — early vs late window
  const keystrokes = window.filter(
    (e) => e.type === "keystroke" || e.type === "answer_edit"
  );
  const allKeystrokes = events.filter(
    (e) => e.type === "keystroke" || e.type === "answer_edit"
  );
  const keystrokeSlowdown = computeKeystrokeSlowdown(allKeystrokes);

  // Edits vs total keystrokes
  const editCount = window.filter((e) => e.type === "answer_edit").length;
  const totalKeystrokes = keystrokes.length;
  const editFrequency =
    totalKeystrokes > 0 ? editCount / totalKeystrokes : 0;

  // Error trend: correct=0, wrong=1 over last submissions
  const submissions = events
    .filter((e) => e.type === "answer_correct" || e.type === "answer_wrong")
    .slice(-config.recentAnswers)
    .map((e) => (e.type === "answer_wrong" ? 1 : 0));
  const errorRateTrend = clamp(trendSlope(submissions) * 10, -1, 1);

  // Consecutive wrong answers (streak at the end of the session so far)
  let consecutiveWrong = 0;
  for (let i = events.length - 1; i >= 0; i--) {
    const t = events[i].type;
    if (t === "answer_wrong") consecutiveWrong++;
    else if (t === "answer_correct") break;
  }

  // Share of the last six answers that were wrong. A streak alone resets to
  // zero after one right answer, which hid how much someone was struggling.
  const recentWrongRate = submissions.length ? mean(submissions.slice(-6)) : 0;

  // Hint rate
  const problemsShown = window.filter((e) => e.type === "problem_shown").length;
  const hintsUsed = window.filter((e) => e.type === "hint_requested").length;
  const hintRate = problemsShown > 0 ? hintsUsed / problemsShown : 0;

  // ── Score each axis (0–100) ───────────────────────────────────────────────

  const focus = scoreFocus({
    responseTimeSpread,
    pauseRate,
    pauseDurationAvgMs,
    editFrequency,
  });

  const fatigue = scoreFatigue({
    elapsedMinutes,
    errorRateTrend,
    keystrokeSlowdown,
    pauseRate,
  });

  const overload = scoreOverload({
    consecutiveWrong,
    recentWrongRate,
    editFrequency,
    hintRate,
    errorRateTrend,
  });

  // ── Composite: weighted penalty score → difficulty pressure ───────────────
  // Higher composite = more stressed = lower difficulty recommended
  const composite = clamp(
    focus * config.focusWeight +
      fatigue * config.fatigueWeight +
      overload * config.overloadWeight
  );

  return {
    focus: Math.round(100 - focus), // invert: high focus score = low scatter
    fatigue: Math.round(fatigue),
    overload: Math.round(overload),
    composite: Math.round(composite),
    signals: {
      responseTimeSpread: parseFloat(responseTimeSpread.toFixed(2)),
      pauseRate: parseFloat(pauseRate.toFixed(2)),
      pauseDurationAvgMs: Math.round(pauseDurationAvgMs),
      elapsedMinutes: parseFloat(elapsedMinutes.toFixed(1)),
      errorRateTrend: parseFloat(errorRateTrend.toFixed(2)),
      keystrokeSlowdown: parseFloat(keystrokeSlowdown.toFixed(2)),
      consecutiveWrong,
      editFrequency: parseFloat(editFrequency.toFixed(2)),
      hintRate: parseFloat(hintRate.toFixed(2)),
    },
  };
}

// ─── Axis scorers ────────────────────────────────────────────────────────────

function scoreFocus({
  responseTimeSpread,
  pauseRate,
  pauseDurationAvgMs,
  editFrequency,
}: {
  responseTimeSpread: number;
  pauseRate: number;
  pauseDurationAvgMs: number;
  editFrequency: number;
}): number {
  // Variance in response times: high variance = scattered attention
  // Spread is relative to the average, so slow careful work is not punished.
  const variancePenalty = clamp(responseTimeSpread * 100);

  // Frequent short pauses = distraction; infrequent long pauses = thinking (ok)
  // >4 pauses/min with short durations = bad
  const pausePenalty = clamp(pauseRate * 12);

  // High edit frequency = chaotic input
  const editPenalty = clamp(editFrequency * 120);

  return clamp(variancePenalty * 0.45 + pausePenalty * 0.35 + editPenalty * 0.20);
}

function scoreFatigue({
  elapsedMinutes,
  errorRateTrend,
  keystrokeSlowdown,
  pauseRate,
}: {
  elapsedMinutes: number;
  errorRateTrend: number;
  keystrokeSlowdown: number;
  pauseRate: number;
}): number {
  // Time-based fatigue: starts at 0, reaches ~60 at 30 min, ~100 at 60 min
  const timePenalty = clamp((elapsedMinutes / 60) * 100);

  // Worsening error rate = fatigue signal
  const errorPenalty = clamp(errorRateTrend * 50 + 25); // centres at 25

  // Slower keystrokes over time
  const slowdownPenalty = clamp(keystrokeSlowdown * 100);

  // Increasing pause rate = tiredness
  const pausePenalty = clamp(pauseRate * 8);

  return clamp(
    timePenalty * 0.35 +
    errorPenalty * 0.30 +
    slowdownPenalty * 0.20 +
    pausePenalty * 0.15
  );
}

function scoreOverload({
  consecutiveWrong,
  recentWrongRate,
  editFrequency,
  hintRate,
  errorRateTrend,
}: {
  consecutiveWrong: number;
  recentWrongRate: number;
  editFrequency: number;
  hintRate: number;
  errorRateTrend: number;
}): number {
  // Consecutive wrong answers is the strongest overload signal
  // 0=0, 2=50, 4+=100
  const wrongPenalty = clamp(Math.max(consecutiveWrong * 25, recentWrongRate * 100));

  // High edit rate = confused, rewriting answers repeatedly
  const editPenalty = clamp(editFrequency * 100);

  // Asking for hints = struggling
  const hintPenalty = clamp(hintRate * 80);

  // Rising error trend
  const trendPenalty = clamp(errorRateTrend * 40 + 20);

  return clamp(
    wrongPenalty * 0.55 +
    editPenalty * 0.15 +
    hintPenalty * 0.20 +
    trendPenalty * 0.10
  );
}

// ─── Keystroke slowdown ──────────────────────────────────────────────────────

function computeKeystrokeSlowdown(
  keystrokes: SessionEvent[]
): number {
  if (keystrokes.length < 10) return 0;

  // Compare the start of the session with the most recent typing
  const third = Math.min(60, Math.floor(keystrokes.length / 3));
  const early = keystrokes.slice(0, third);
  const late = keystrokes.slice(-third);

  const intervals = (evts: SessionEvent[]) =>
    evts
      .slice(1)
      .map((e, i) => e.timestamp - evts[i].timestamp)
      .filter((d) => d < 5000); // ignore pauses >5s

  const earlyMean = mean(intervals(early));
  const lateMean = mean(intervals(late));

  if (earlyMean === 0) return 0;
  // slowdown ratio: 0 = same speed, 1 = twice as slow
  return clamp((lateMean - earlyMean) / earlyMean, 0, 1);
}

// ─── Neutral baseline (insufficient data) ───────────────────────────────────

function neutralState(): CognitiveState {
  return {
    focus: 80,
    fatigue: 5,
    overload: 5,
    composite: 20,
    signals: {
      responseTimeSpread: 0,
      pauseRate: 0,
      pauseDurationAvgMs: 0,
      elapsedMinutes: 0,
      errorRateTrend: 0,
      keystrokeSlowdown: 0,
      consecutiveWrong: 0,
      editFrequency: 0,
      hintRate: 0,
    },
  };
}

// ─── Recommendation helper ───────────────────────────────────────────────────

export type DifficultyAdjustment = "increase" | "hold" | "decrease" | "break";

export function recommendAdjustment(state: CognitiveState): DifficultyAdjustment {
  if (state.fatigue > 75 || state.overload > 80) return "break";
  if (state.overload > 40 || state.composite > 60) return "decrease";
  if (state.focus > 70 && state.fatigue < 40 && state.overload < 30) return "increase";
  return "hold";
}

// ─── Picking the next level ──────────────────────────────────────────────────

export interface LastProblem {
  solved: boolean;
  wrongTries: number;
  usedHint: boolean;
}

export interface LevelChange {
  level: number;
  reason: string;
}

/** Decides the next difficulty (1 to 5) from the score and the last problem. */
export function nextLevel(
  level: number,
  state: CognitiveState,
  last: LastProblem
): LevelChange {
  const rec = recommendAdjustment(state);
  const down = Math.max(1, level - 1);
  const up = Math.min(5, level + 1);

  if (!last.solved) return { level: down, reason: "You skipped that one, so here is an easier one." };
  if (last.wrongTries >= 2) return { level: down, reason: "That one took a few tries, so I eased off." };
  if (rec === "break") return { level: down, reason: "You look tired. A short break might help." };
  if (rec === "decrease") return { level: down, reason: "Your load looks high, so I eased off." };
  if (last.wrongTries === 0 && !last.usedHint && rec === "increase") {
    return up === level
      ? { level, reason: "Right on the first try. You are at the top level." }
      : { level: up, reason: "Right on the first try, so this one is harder." };
  }
  return { level, reason: "Staying at this level." };
}

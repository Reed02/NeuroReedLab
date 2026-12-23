import type { EventType, SessionEvent, ProblemAttempt, SessionSummary } from "@/types/session";

// ─── Unique ID helper ──────────────────────────────────────────────────────

function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

// ─── Logger class ──────────────────────────────────────────────────────────

export class SessionLogger {
  readonly sessionId: string;
  private startTime: number;
  private events: SessionEvent[] = [];

  private currentProblemId: string | null = null;
  private problemStartTime: number | null = null;
  private pauseStartTime: number | null = null;
  private pauseTimer: ReturnType<typeof setTimeout> | null = null;

  // Per-problem tracking
  private attempts: Map<string, ProblemAttempt> = new Map();

  // Pause threshold in ms before we record a "pause_start"
  static PAUSE_THRESHOLD_MS = 2000;

  constructor() {
    this.sessionId = uid();
    this.startTime = Date.now();
    this.log("session_start", {});
  }

  // ── Core log method ──────────────────────────────────────────────────────

  private log(type: EventType, payload: Record<string, unknown>): SessionEvent {
    const now = Date.now();
    const event: SessionEvent = {
      id: uid(),
      sessionId: this.sessionId,
      problemId: this.currentProblemId,
      type,
      timestamp: now,
      elapsedMs: now - this.startTime,
      timeOnProblemMs:
        this.problemStartTime != null ? now - this.problemStartTime : 0,
      payload,
    };
    this.events.push(event);

    return event;
  }

  // ── Public API ───────────────────────────────────────────────────────────

  problemShown(problemId: string, question: string, difficulty: number): void {
    this.currentProblemId = problemId;
    this.problemStartTime = Date.now();

    // Init attempt tracker
    this.attempts.set(problemId, {
      problemId,
      startTime: Date.now(),
      endTime: null,
      solved: false,
      attempts: 0,
      edits: 0,
      pauses: 0,
      longestPauseMs: 0,
      timeToSolveMs: null,
      hintUsed: false,
      keystrokes: 0,
    });

    this.log("problem_shown", { question, difficulty });
  }

  inputFocused(): void {
    this.log("answer_focus", {});
    this.armPauseTimer();
  }

  inputBlurred(): void {
    this.log("answer_blur", {});
    this.disarmPauseTimer();
  }

  keystroke(key: string, valueLength: number, isDelete: boolean): void {

    // End any active pause
    if (this.pauseStartTime != null) {
      const pauseDuration = Date.now() - this.pauseStartTime;
      this.log("pause_end", { pauseDurationMs: pauseDuration });
      this.recordPause(pauseDuration);
      this.pauseStartTime = null;
    }
    this.resetPauseTimer();

    if (isDelete) {
      this.log("answer_edit", { valueLength });
      if (this.currentProblemId) {
        const a = this.attempts.get(this.currentProblemId);
        if (a) a.edits++;
      }
    } else {
      this.log("keystroke", { valueLength });
    }

    if (this.currentProblemId) {
      const a = this.attempts.get(this.currentProblemId);
      if (a) a.keystrokes++;
    }
  }

  answerSubmitted(value: string, correct: boolean): void {
    this.disarmPauseTimer();

    const attempt = this.attempts.get(this.currentProblemId ?? "");
    if (attempt) attempt.attempts++;

    this.log("answer_submit", { valueLength: value.length, correct });

    if (correct) {
      this.log("answer_correct", {});
      if (attempt) {
        attempt.solved = true;
        attempt.endTime = Date.now();
        attempt.timeToSolveMs = attempt.endTime - attempt.startTime;
      }
    } else {
      this.log("answer_wrong", { attempt: attempt?.attempts });
    }
  }

  hintRequested(): void {
    this.log("hint_requested", {});
    if (this.currentProblemId) {
      const a = this.attempts.get(this.currentProblemId);
      if (a) a.hintUsed = true;
    }
  }

  breakTaken(): void {
    this.disarmPauseTimer();
    this.log("break_taken", {});
  }

  endSession(): SessionSummary {
    this.disarmPauseTimer();
    this.log("session_end", {});

    const endTime = Date.now();
    const attempts = Array.from(this.attempts.values());
    const solved = attempts.filter((a) => a.solved);
    const allPauses = this.events
      .filter((e) => e.type === "pause_end")
      .map((e) => (e.payload.pauseDurationMs as number) ?? 0);

    const summary: SessionSummary = {
      sessionId: this.sessionId,
      startTime: this.startTime,
      endTime,
      durationMs: endTime - this.startTime,
      problemsAttempted: attempts.length,
      problemsSolved: solved.length,
      totalEvents: this.events.length,
      avgTimePerProblemMs:
        attempts.length > 0
          ? attempts.reduce((s, a) => s + (a.timeToSolveMs ?? 0), 0) /
            attempts.length
          : 0,
      avgEditsPerProblem:
        attempts.length > 0
          ? attempts.reduce((s, a) => s + a.edits, 0) / attempts.length
          : 0,
      avgPausesPerProblem:
        attempts.length > 0
          ? attempts.reduce((s, a) => s + a.pauses, 0) / attempts.length
          : 0,
      longestPauseMs: allPauses.length > 0 ? Math.max(...allPauses) : 0,
    };

    return summary;
  }

  // ── Pause detection ──────────────────────────────────────────────────────

  private armPauseTimer(): void {
    this.disarmPauseTimer();
    this.pauseTimer = setTimeout(() => {
      this.pauseStartTime = Date.now();
      this.log("pause_start", {});
    }, SessionLogger.PAUSE_THRESHOLD_MS);
  }

  private resetPauseTimer(): void {
    this.armPauseTimer();
  }

  private disarmPauseTimer(): void {
    this.pauseStartTime = null;
    if (this.pauseTimer != null) {
      clearTimeout(this.pauseTimer);
      this.pauseTimer = null;
    }
  }

  private recordPause(durationMs: number): void {
    if (!this.currentProblemId) return;
    const a = this.attempts.get(this.currentProblemId);
    if (!a) return;
    a.pauses++;
    if (durationMs > a.longestPauseMs) a.longestPauseMs = durationMs;
  }

  // ── Accessors ────────────────────────────────────────────────────────────

  getEvents(): SessionEvent[] {
    return [...this.events];
  }

  getAttempt(problemId: string): ProblemAttempt | undefined {
    return this.attempts.get(problemId);
  }

  getCurrentProblemId(): string | null {
    return this.currentProblemId;
  }

  getElapsedMs(): number {
    return Date.now() - this.startTime;
  }
}

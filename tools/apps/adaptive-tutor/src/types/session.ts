// ─── Event types ───────────────────────────────────────────────────────────

export type EventType =
  | "session_start"
  | "session_end"
  | "problem_shown"
  | "answer_focus"       // input focused
  | "answer_blur"        // input blurred
  | "keystroke"          // each keypress
  | "answer_edit"        // deletion / correction
  | "answer_submit"
  | "answer_correct"
  | "answer_wrong"
  | "hint_requested"
  | "pause_start"        // no input for >2s
  | "pause_end"
  | "break_taken";

export interface SessionEvent {
  id: string;
  sessionId: string;
  problemId: string | null;
  type: EventType;
  timestamp: number;        // epoch ms
  elapsedMs: number;        // ms since session start
  timeOnProblemMs: number;  // ms since this problem was shown
  payload: Record<string, unknown>;
}

// ─── Problem ───────────────────────────────────────────────────────────────

export interface Problem {
  id: string;
  topic: string;
  difficulty: 1 | 2 | 3 | 4 | 5;  // 1=easiest
  question: string;
  answer: string;          // string so we can do flexible matching
  hint: string;
}

// ─── Session ───────────────────────────────────────────────────────────────

export interface SessionSummary {
  sessionId: string;
  startTime: number;
  endTime: number | null;
  durationMs: number;
  problemsAttempted: number;
  problemsSolved: number;
  totalEvents: number;
  avgTimePerProblemMs: number;
  avgEditsPerProblem: number;
  avgPausesPerProblem: number;
  longestPauseMs: number;
}

export interface Session {
  id: string;
  startTime: number;
  endTime: number | null;
  events: SessionEvent[];
  summary: SessionSummary | null;
}

// ─── Per-problem stats ─────────────────────────────────────────────────────

export interface ProblemAttempt {
  problemId: string;
  startTime: number;
  endTime: number | null;
  solved: boolean;
  attempts: number;
  edits: number;
  pauses: number;
  longestPauseMs: number;
  timeToSolveMs: number | null;
  hintUsed: boolean;
  keystrokes: number;
}

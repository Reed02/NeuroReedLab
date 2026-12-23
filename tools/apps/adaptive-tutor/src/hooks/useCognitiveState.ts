"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { cognitiveState, recommendAdjustment } from "@/lib/cognitiveState";
import type { CognitiveState, DifficultyAdjustment } from "@/lib/cognitiveState";
import type { SessionLogger } from "@/lib/logger";

export interface UseCognitiveStateResult {
  state: CognitiveState;
  recommendation: DifficultyAdjustment;
  isWarm: boolean; // true once we have enough events to trust the score
}

const POLL_INTERVAL_MS = 1500; // recalculate every 1.5s
const WARM_THRESHOLD = 10;     // need at least this many events

export function useCognitiveState(
  logger: SessionLogger | null
): UseCognitiveStateResult {
  const [state, setState] = useState<CognitiveState>({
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
  });
  const [isWarm, setIsWarm] = useState(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const tick = useCallback(() => {
    if (!logger) return;
    const events = logger.getEvents();
    if (events.length < WARM_THRESHOLD) return;
    setIsWarm(true);
    const newState = cognitiveState(events);
    setState(newState);
  }, [logger]);

  useEffect(() => {
    if (!logger) return;
    tick(); // immediate first calculation
    intervalRef.current = setInterval(tick, POLL_INTERVAL_MS);
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [logger, tick]);

  const recommendation = recommendAdjustment(state);

  return { state, recommendation, isWarm };
}

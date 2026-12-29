import { CheckCircle2, Crosshair, Pause } from "lucide-react";
import type { TimerTickItem } from "../types";
import { formatClock } from "../utils/format";

interface FloatingTimerPillProps {
  timer: TimerTickItem | null;
  runningCount: number;
  visible: boolean;
  onPause: (id: number) => void;
  onComplete: (id: number) => void;
  onOpenFocus: (id: number) => void;
}

export function FloatingTimerPill({
  timer,
  runningCount,
  visible,
  onPause,
  onComplete,
  onOpenFocus,
}: FloatingTimerPillProps) {
  if (!timer || !visible) return null;

  const totalSecs = Math.max(1, timer.durationMinutes * 60);
  const pct = Math.min(100, Math.max(0, (timer.elapsedSeconds / totalSecs) * 100));
  const warnActive =
    timer.warnBeforeMinutes > 0 &&
    timer.durationMinutes > timer.warnBeforeMinutes &&
    timer.remainingSeconds > 0 &&
    timer.remainingSeconds <= timer.warnBeforeMinutes * 60;

  return (
    <div
      className="fixed bottom-5 right-5 z-40 group"
      title={`${timer.title} — ${formatClock(timer.remainingSeconds)} left`}
    >
      <div
        className={`rounded-2xl border backdrop-blur-md shadow-2xl transition-all duration-200 overflow-hidden ${
          warnActive
            ? "border-amber-500/50 bg-[#1c1710]/95"
            : "border-emerald-500/45 bg-[#0e1920]/95"
        }`}
      >
        {/* Compact visible row (always shows live countdown + dot) */}
        <div
          onClick={() => onOpenFocus(timer.id)}
          className="px-3.5 py-2.5 flex items-center gap-2.5 cursor-pointer"
        >
          <span
            className={`w-2.5 h-2.5 rounded-full animate-pulse shrink-0 ${
              warnActive ? "bg-amber-400" : "bg-emerald-400"
            }`}
          />
          <span className="text-sm font-extrabold text-white tabular-nums tracking-tight">
            {formatClock(timer.remainingSeconds)}
          </span>
          <span className="text-xs font-semibold text-slate-300 max-w-[140px] truncate hidden sm:inline">
            {timer.title}
          </span>
          {runningCount > 1 && (
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-white/10 text-emerald-300 tabular-nums">
              +{runningCount - 1}
            </span>
          )}
        </div>

        {/* Expanded detail tray revealed on hover */}
        <div className="max-h-0 opacity-0 group-hover:max-h-32 group-hover:opacity-100 transition-all duration-200 px-3.5 overflow-hidden">
          <div className="pb-3 pt-0.5 space-y-2 border-t border-white/10 min-w-[230px]">
            <p className="text-xs font-bold text-white pt-1.5 truncate">
              {timer.title}
            </p>
            <div className="w-full h-1.5 rounded-full bg-white/15 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  warnActive ? "bg-amber-400" : "bg-emerald-400"
                }`}
                style={{ width: `${pct}%` }}
              />
            </div>
            <div className="flex items-center gap-1.5">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onPause(timer.id);
                }}
                className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg text-[11px] font-bold bg-white/12 hover:bg-white/20 text-white cursor-pointer"
              >
                <Pause className="w-3 h-3" />
                Pause
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onComplete(timer.id);
                }}
                className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
              >
                <CheckCircle2 className="w-3 h-3" />
                Done
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenFocus(timer.id);
                }}
                className="p-1.5 rounded-lg bg-white/12 hover:bg-white/20 text-white cursor-pointer"
                title="Open Focus Mode"
              >
                <Crosshair className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

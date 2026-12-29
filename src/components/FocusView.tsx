import {
  Bell,
  CheckCircle2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { Task, TimerTickItem } from "../types";
import {
  formatClock,
  formatDurationMinutes,
  formatDurationSeconds,
} from "../utils/format";

interface FocusViewProps {
  tasks: Task[];
  liveTicks: Record<number, TimerTickItem>;
  focusedTaskId: number | null;
  onSelectTask: (id: number) => void;
  onStart: (id: number) => void;
  onPause: (id: number) => void;
  onComplete: (id: number) => void;
  onReset: (id: number) => void;
  onExtend: (id: number, mins: number) => void;
  onOpenCreate: () => void;
}

export function FocusView({
  tasks,
  liveTicks,
  focusedTaskId,
  onSelectTask,
  onStart,
  onPause,
  onComplete,
  onReset,
  onExtend,
  onOpenCreate,
}: FocusViewProps) {
  const merged = tasks.map((t) => {
    const tick = liveTicks[t.id];
    if (!tick || t.status !== "running") return t;
    return {
      ...t,
      elapsedSeconds: tick.elapsedSeconds,
      remainingSeconds: tick.remainingSeconds,
      status: tick.status,
      warnSent: tick.warnSent,
    };
  });

  const activeTask =
    merged.find((t) => t.id === focusedTaskId) ||
    merged.find((t) => t.status === "running") ||
    merged.find((t) => t.status === "overdue") ||
    merged.find((t) => t.status !== "completed") ||
    merged[0] ||
    null;

  if (!activeTask) {
    return (
      <div className="h-full flex items-center justify-center p-8">
        <div className="app-surface rounded-3xl p-10 max-w-md text-center space-y-4">
          <h2 className="text-xl font-bold">No Active Task to Focus On</h2>
          <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
            Create a task with a custom hours &amp; minutes timer to enter distraction-free
            Focus Mode.
          </p>
          <button
            onClick={onOpenCreate}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-500 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Create Timed Task
          </button>
        </div>
      </div>
    );
  }

  const totalSecs = Math.max(1, activeTask.durationMinutes * 60);
  const progress = Math.min(1, Math.max(0, activeTask.elapsedSeconds / totalSecs));
  const radius = 128;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);

  const isRunning = activeTask.status === "running";
  const isDone = activeTask.status === "completed";
  const isOverdue = activeTask.status === "overdue";
  const isWarn =
    !isOverdue &&
    !isDone &&
    activeTask.warnBeforeMinutes > 0 &&
    activeTask.durationMinutes > activeTask.warnBeforeMinutes &&
    activeTask.remainingSeconds <= activeTask.warnBeforeMinutes * 60;

  const strokeColor = isDone
    ? "#38bdf8"
    : isOverdue
    ? "#f43f5e"
    : isWarn
    ? "#f59e0b"
    : isRunning
    ? "#10b981"
    : "#6366f1";

  return (
    <div className="h-full overflow-y-auto flex flex-col items-center justify-center px-6 py-8">
      <div className="w-full max-w-2xl flex flex-col items-center gap-7">
        {/* Task Switcher */}
        <div className="w-full flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
              Focus Session
            </span>
          </div>
          <select
            value={activeTask.id}
            onChange={(e) => onSelectTask(Number(e.target.value))}
            className="app-input px-3.5 py-2 rounded-xl text-xs font-semibold max-w-xs"
          >
            {merged.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title} ({formatClock(t.remainingSeconds)})
              </option>
            ))}
          </select>
        </div>

        {/* Radial Timer Ring */}
        <div className="relative flex items-center justify-center">
          <svg
            width="310"
            height="310"
            viewBox="0 0 310 310"
            className="-rotate-90 drop-shadow-xl"
          >
            <circle
              cx="155"
              cy="155"
              r={radius}
              fill="none"
              stroke="rgba(148, 163, 184, 0.14)"
              strokeWidth="16"
            />
            <circle
              cx="155"
              cy="155"
              r={radius}
              fill="none"
              stroke={strokeColor}
              strokeWidth="16"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              style={{ transition: "stroke-dashoffset 0.6s linear, stroke 0.3s ease" }}
            />
          </svg>

          <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-10">
            <span
              className="text-[11px] font-bold uppercase tracking-widest mb-1.5"
              style={{ color: strokeColor }}
            >
              {isDone
                ? "Completed"
                : isOverdue
                ? "Time Is Up"
                : isWarn
                ? `${activeTask.warnBeforeMinutes}m Warning`
                : isRunning
                ? "Focusing"
                : "Paused / Ready"}
            </span>
            <span className="text-[44px] font-extrabold tabular-nums tracking-tight leading-none">
              {formatClock(activeTask.remainingSeconds)}
            </span>
            <span className="text-xs mt-2 tabular-nums" style={{ color: "var(--text-muted)" }}>
              {formatDurationSeconds(activeTask.elapsedSeconds)} /{" "}
              {formatDurationMinutes(activeTask.durationMinutes)}
            </span>
          </div>
        </div>

        {/* Task Details */}
        <div className="text-center space-y-2 max-w-lg">
          <h2 className="text-2xl font-extrabold tracking-tight">
            {activeTask.title}
          </h2>
          {activeTask.description && (
            <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
              {activeTask.description}
            </p>
          )}
          <div
            className="flex flex-wrap items-center justify-center gap-4 pt-1 text-xs"
            style={{ color: "var(--text-muted)" }}
          >
            <span className="flex items-center gap-1.5">
              <Bell className="w-3.5 h-3.5 text-amber-400" />
              {activeTask.warnBeforeMinutes > 0
                ? `${activeTask.warnBeforeMinutes}m pre-alert ${
                    activeTask.warnSent ? "(triggered)" : "armed"
                  }`
                : "Pre-alert off"}
            </span>
            <span className="flex items-center gap-1.5">
              {activeTask.soundEnabled ? (
                <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <VolumeX className="w-3.5 h-3.5 text-slate-500" />
              )}
              {activeTask.soundEnabled
                ? "Alarm rings even if OS notifications are off"
                : "Sound muted"}
            </span>
          </div>
        </div>

        {/* Controls */}
        <div className="flex flex-wrap items-center justify-center gap-3">
          {!isDone &&
            (isRunning ? (
              <button
                onClick={() => onPause(activeTask.id)}
                className="flex items-center gap-2 px-7 py-3.5 rounded-2xl text-sm font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 active:scale-[0.98] transition shadow-lg shadow-amber-500/20 cursor-pointer"
              >
                <Pause className="w-5 h-5" />
                Pause Timer
              </button>
            ) : (
              <button
                onClick={() => onStart(activeTask.id)}
                className="flex items-center gap-2 px-7 py-3.5 rounded-2xl text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-500 active:scale-[0.98] transition shadow-lg shadow-indigo-600/30 cursor-pointer"
              >
                <Play className="w-5 h-5" />
                {activeTask.status === "paused" ? "Resume Timer" : "Start Timer"}
              </button>
            ))}

          {!isDone && (
            <button
              onClick={() => onComplete(activeTask.id)}
              className="flex items-center gap-2 px-6 py-3.5 rounded-2xl text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] transition shadow-lg shadow-emerald-600/25 cursor-pointer"
            >
              <CheckCircle2 className="w-5 h-5" />
              Mark Completed
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => onExtend(activeTask.id, 5)}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-500/15 hover:bg-slate-500/25 transition cursor-pointer"
          >
            +5 min
          </button>
          <button
            onClick={() => onExtend(activeTask.id, 10)}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-500/15 hover:bg-slate-500/25 transition cursor-pointer"
          >
            +10 min
          </button>
          <button
            onClick={() => onExtend(activeTask.id, 15)}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-500/15 hover:bg-slate-500/25 transition cursor-pointer"
          >
            +15 min
          </button>
          <button
            onClick={() => onReset(activeTask.id)}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-slate-500/15 hover:bg-slate-500/25 transition cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
        </div>
      </div>
    </div>
  );
}

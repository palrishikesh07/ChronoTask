import {
  AlarmClock,
  BellRing,
  CheckCircle2,
  PlusCircle,
  VolumeX,
  X,
} from "lucide-react";
import type { TimerAlertPayload } from "../types";
import { formatClock } from "../utils/format";

interface AlertOverlayProps {
  alert: TimerAlertPayload | null;
  onMarkCompleted: (taskId: number) => void;
  onSnooze: (taskId: number, minutes: number) => void;
  onDismiss: () => void;
}

export function AlertOverlay({
  alert,
  onMarkCompleted,
  onSnooze,
  onDismiss,
}: AlertOverlayProps) {
  if (!alert) return null;

  const isCompleted = alert.alertType === "completed";
  const isTest = alert.taskId < 0;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <div
        className={`app-surface animate-in w-full max-w-md rounded-3xl overflow-hidden border shadow-2xl ${
          isCompleted ? "border-rose-500/55" : "border-amber-500/55"
        }`}
      >
        <div
          className={`px-6 py-5 flex items-start justify-between gap-3 ${
            isCompleted
              ? "bg-gradient-to-r from-rose-500/20 via-amber-500/10 to-transparent"
              : "bg-gradient-to-r from-amber-500/25 via-yellow-500/12 to-transparent"
          }`}
        >
          <div className="flex items-center gap-3.5">
            <div
              className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
                isCompleted
                  ? "bg-rose-600 text-white alarm-pulse"
                  : "bg-amber-400 text-[#18130c]"
              }`}
            >
              {isCompleted ? (
                <AlarmClock className="w-6 h-6" />
              ) : (
                <BellRing className="w-6 h-6" />
              )}
            </div>
            <div>
              <p
                className={`text-[11px] font-bold uppercase tracking-widest ${
                  isCompleted ? "text-rose-500" : "text-amber-600"
                }`}
                style={isCompleted ? undefined : { color: "var(--accent-ink)" }}
              >
                {isCompleted
                  ? "Task Timer Completed"
                  : `${Math.max(1, Math.ceil(alert.remainingSeconds / 60))}-Minute Warning Alert`}
              </p>
              <h3 className="text-lg font-extrabold leading-tight mt-0.5">
                {alert.taskTitle}
              </h3>
            </div>
          </div>

          <button
            onClick={onDismiss}
            className="p-1.5 rounded-lg hover:bg-stone-500/15 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 pb-6 pt-3 space-y-4">
          <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            {alert.message}
          </p>

          <div className="app-elevated flex items-center justify-between px-4 py-3 rounded-2xl">
            <div>
              <p className="text-[11px] uppercase tracking-wider font-semibold" style={{ color: "var(--text-muted)" }}>
                {isCompleted ? "Scheduled Duration" : "Time Remaining"}
              </p>
              <p className="text-2xl font-extrabold tabular-nums">
                {isCompleted
                  ? `${alert.durationMinutes} min`
                  : formatClock(alert.remainingSeconds)}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                Category
              </p>
              <p className="text-xs font-bold" style={{ color: "var(--accent-ink)" }}>
                {alert.category}
              </p>
              {alert.soundEnabled && (
                <p className="text-[10px] font-semibold text-emerald-500 mt-0.5">
                  In-app alarm active
                </p>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <button
              onClick={() => {
                if (!isTest) onMarkCompleted(alert.taskId);
                onDismiss();
              }}
              className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl font-bold text-sm text-white bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] transition shadow-lg shadow-emerald-600/25 cursor-pointer"
            >
              <CheckCircle2 className="w-5 h-5" />
              Mark as Completed
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => {
                  if (!isTest) onSnooze(alert.taskId, 5);
                  onDismiss();
                }}
                className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs font-bold bg-stone-500/15 hover:bg-stone-500/25 transition cursor-pointer"
              >
                <PlusCircle className="w-4 h-4" style={{ color: "var(--accent-ink)" }} />
                Snooze +5 min
              </button>
              <button
                onClick={() => {
                  if (!isTest) onSnooze(alert.taskId, 10);
                  onDismiss();
                }}
                className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs font-bold bg-stone-500/15 hover:bg-stone-500/25 transition cursor-pointer"
              >
                <PlusCircle className="w-4 h-4 text-[var(--accent-ink)]" />
                Extend +10 min
              </button>
            </div>

            <button
              onClick={onDismiss}
              className="w-full flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-medium hover:bg-stone-500/12 transition cursor-pointer"
              style={{ color: "var(--text-secondary)" }}
            >
              <VolumeX className="w-3.5 h-3.5" />
              Silence Alarm &amp; Dismiss
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

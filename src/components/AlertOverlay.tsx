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
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm">
      <div
        className={`animate-in w-full max-w-md rounded-3xl overflow-hidden border shadow-2xl ${
          isCompleted
            ? "border-rose-500/50 bg-[#151221]"
            : "border-amber-500/50 bg-[#171622]"
        }`}
      >
        <div
          className={`px-6 py-5 flex items-start justify-between gap-3 ${
            isCompleted
              ? "bg-gradient-to-r from-rose-500/20 via-orange-500/15 to-transparent"
              : "bg-gradient-to-r from-amber-500/20 via-yellow-500/10 to-transparent"
          }`}
        >
          <div className="flex items-center gap-3.5">
            <div
              className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
                isCompleted
                  ? "bg-rose-500 text-white alarm-pulse"
                  : "bg-amber-500 text-slate-950"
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
                  isCompleted ? "text-rose-400" : "text-amber-400"
                }`}
              >
                {isCompleted
                  ? "Task Timer Completed"
                  : `${Math.max(1, Math.ceil(alert.remainingSeconds / 60))}-Minute Warning Alert`}
              </p>
              <h3 className="text-lg font-bold text-white leading-tight mt-0.5">
                {alert.taskTitle}
              </h3>
            </div>
          </div>

          <button
            onClick={onDismiss}
            className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 pb-6 pt-3 space-y-4">
          <p className="text-sm text-slate-300 leading-relaxed">
            {alert.message}
          </p>

          <div className="flex items-center justify-between px-4 py-3 rounded-2xl bg-white/5 border border-white/10">
            <div>
              <p className="text-[11px] text-slate-400 uppercase tracking-wider font-semibold">
                {isCompleted ? "Scheduled Duration" : "Time Remaining"}
              </p>
              <p className="text-2xl font-extrabold text-white tabular-nums">
                {isCompleted
                  ? `${alert.durationMinutes} min`
                  : formatClock(alert.remainingSeconds)}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[11px] text-slate-400">Category</p>
              <p className="text-xs font-semibold text-indigo-300">
                {alert.category}
              </p>
              {alert.soundEnabled && (
                <p className="text-[10px] text-emerald-400 mt-0.5">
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
                className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs font-semibold text-white bg-white/10 hover:bg-white/15 transition cursor-pointer"
              >
                <PlusCircle className="w-4 h-4 text-indigo-400" />
                Snooze +5 min
              </button>
              <button
                onClick={() => {
                  if (!isTest) onSnooze(alert.taskId, 10);
                  onDismiss();
                }}
                className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs font-semibold text-white bg-white/10 hover:bg-white/15 transition cursor-pointer"
              >
                <PlusCircle className="w-4 h-4 text-amber-400" />
                Extend +10 min
              </button>
            </div>

            <button
              onClick={onDismiss}
              className="w-full flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-white hover:bg-white/5 transition cursor-pointer"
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

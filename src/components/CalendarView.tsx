import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
} from "lucide-react";
import { api } from "../services/api";
import type { DailyStat, Task } from "../types";
import {
  formatDurationSeconds,
  formatFullDate,
  statusMeta,
  todayLocalStr,
} from "../utils/format";

interface CalendarViewProps {
  selectedDay: string;
  onJumpToDay: (day: string) => void;
  refreshToken: number;
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function CalendarView({
  selectedDay,
  onJumpToDay,
  refreshToken,
}: CalendarViewProps) {
  const initialDate = new Date(selectedDay + "T00:00:00");
  const [year, setYear] = useState(initialDate.getFullYear());
  const [month, setMonth] = useState(initialDate.getMonth() + 1); // 1..12
  const [monthStats, setMonthStats] = useState<DailyStat[]>([]);
  const [inspectDay, setInspectDay] = useState(selectedDay);
  const [dayTasks, setDayTasks] = useState<Task[]>([]);

  useEffect(() => {
    api.listMonthStats(year, month).then(setMonthStats).catch(() => {});
  }, [year, month, refreshToken]);

  useEffect(() => {
    api.listTasksByDay(inspectDay).then(setDayTasks).catch(() => {});
  }, [inspectDay, refreshToken]);

  const statsMap = useMemo(() => {
    const m: Record<string, DailyStat> = {};
    monthStats.forEach((s) => {
      m[s.statDay] = s;
    });
    return m;
  }, [monthStats]);

  const gridCells = useMemo(() => {
    const first = new Date(year, month - 1, 1);
    const daysInMonth = new Date(year, month, 0).getDate();
    // Monday=0 .. Sunday=6
    const offset = (first.getDay() + 6) % 7;
    const cells: (string | null)[] = [];
    for (let i = 0; i < offset; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push(
        `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`
      );
    }
    return cells;
  }, [year, month]);

  const monthTitle = new Date(year, month - 1, 1).toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });

  const shiftMonth = (delta: number) => {
    const dt = new Date(year, month - 1 + delta, 1);
    setYear(dt.getFullYear());
    setMonth(dt.getMonth() + 1);
  };

  const today = todayLocalStr();

  return (
    <div className="h-full overflow-y-auto px-6 py-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-extrabold tracking-tight">
            Day-Wise History
          </h2>
          <p className="text-sm mt-0.5" style={{ color: "var(--text-secondary)" }}>
            Browse every indexed SQLite day bucket and inspect task outcomes
          </p>
        </div>

        <div className="app-elevated flex items-center gap-1 p-1 rounded-xl">
          <button
            onClick={() => shiftMonth(-1)}
            className="p-2 rounded-lg hover:bg-slate-500/15 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="px-3 text-sm font-bold min-w-[140px] text-center">
            {monthTitle}
          </span>
          <button
            onClick={() => shiftMonth(1)}
            className="p-2 rounded-lg hover:bg-slate-500/15 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        {/* Month Grid */}
        <div className="xl:col-span-2 app-surface rounded-2xl p-5">
          <div className="grid grid-cols-7 gap-2 mb-2">
            {WEEKDAYS.map((w) => (
              <div
                key={w}
                className="text-center text-[11px] font-bold uppercase tracking-wider py-1"
                style={{ color: "var(--text-muted)" }}
              >
                {w}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-2">
            {gridCells.map((day, i) => {
              if (!day) {
                return <div key={`empty-${i}`} className="h-24 rounded-xl" />;
              }
              const stat = statsMap[day];
              const isSelected = day === inspectDay;
              const isToday = day === today;
              const ratio =
                stat && stat.totalTasks > 0
                  ? Math.round((stat.completedTasks / stat.totalTasks) * 100)
                  : 0;
              const dayNum = Number(day.slice(-2));

              const bgTone = !stat
                ? "bg-slate-500/5"
                : ratio === 100
                ? "bg-emerald-500/18"
                : ratio >= 50
                ? "bg-indigo-500/16"
                : stat.overdueTasks > 0
                ? "bg-rose-500/14"
                : "bg-amber-500/14";

              return (
                <button
                  key={day}
                  onClick={() => setInspectDay(day)}
                  className={`h-24 rounded-xl p-2.5 flex flex-col justify-between text-left border transition cursor-pointer ${bgTone} ${
                    isSelected
                      ? "border-indigo-500 ring-2 ring-indigo-500/30"
                      : isToday
                      ? "border-emerald-400/60"
                      : "border-transparent hover:border-slate-500/30"
                  }`}
                >
                  <div className="flex items-center justify-between w-full">
                    <span
                      className={`text-xs font-bold tabular-nums ${
                        isToday
                          ? "px-1.5 py-0.5 rounded-md bg-emerald-500 text-white"
                          : ""
                      }`}
                    >
                      {dayNum}
                    </span>
                    {stat && stat.totalTasks > 0 && (
                      <span className="text-[10px] font-bold tabular-nums text-emerald-400">
                        {stat.completedTasks}/{stat.totalTasks}
                      </span>
                    )}
                  </div>

                  {stat && stat.totalTasks > 0 ? (
                    <div className="space-y-1">
                      <p className="text-[10px] font-semibold tabular-nums" style={{ color: "var(--text-secondary)" }}>
                        {formatDurationSeconds(stat.actualSeconds)}
                      </p>
                      <div className="w-full h-1.5 rounded-full bg-black/20 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            ratio === 100
                              ? "bg-emerald-400"
                              : stat.overdueTasks > 0
                              ? "bg-rose-400"
                              : "bg-indigo-400"
                          }`}
                          style={{ width: `${ratio}%` }}
                        />
                      </div>
                    </div>
                  ) : (
                    <span className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                      —
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected Day Inspector */}
        <div className="app-surface rounded-2xl p-5 flex flex-col max-h-[640px]">
          <div className="flex items-center justify-between gap-2 pb-4 border-b" style={{ borderColor: "var(--border-subtle)" }}>
            <div>
              <h3 className="text-base font-bold">
                {formatFullDate(inspectDay)}
              </h3>
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                {dayTasks.length} task{dayTasks.length === 1 ? "" : "s"} recorded
              </p>
            </div>
            <button
              onClick={() => onJumpToDay(inspectDay)}
              className="flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer"
            >
              Open
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto pt-4 space-y-2.5">
            {dayTasks.length === 0 ? (
              <div className="text-center py-10">
                <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                  No tasks logged on this day.
                </p>
                <button
                  onClick={() => onJumpToDay(inspectDay)}
                  className="mt-3 px-3.5 py-2 rounded-xl text-xs font-semibold bg-indigo-500/15 text-indigo-400 hover:bg-indigo-500/25 cursor-pointer"
                >
                  Schedule a Task for This Day
                </button>
              </div>
            ) : (
              dayTasks.map((t) => {
                const sm = statusMeta(t.status);
                return (
                  <div key={t.id} className="app-elevated rounded-xl p-3 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-bold leading-snug">{t.title}</p>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[9px] font-bold border shrink-0 ${sm.cls}`}
                      >
                        {sm.label}
                      </span>
                    </div>
                    <div
                      className="flex items-center justify-between text-[11px]"
                      style={{ color: "var(--text-muted)" }}
                    >
                      <span>{t.category}</span>
                      <span className="flex items-center gap-1 tabular-nums">
                        {t.status === "completed" ? (
                          <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <Clock className="w-3 h-3" />
                        )}
                        {formatDurationSeconds(t.elapsedSeconds)} / {t.durationMinutes}m
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

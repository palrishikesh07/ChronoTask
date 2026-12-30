import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Layers,
  X,
} from "lucide-react";
import { api } from "../services/api";
import type { CopyTodosResult, DailyTodo, TodoDayCount } from "../types";
import {
  formatDurationMinutes,
  formatFullDate,
  formatTime12h,
  shiftDay,
  timeToMinutes,
  todayLocalStr,
} from "../utils/format";

interface CopyTodosModalProps {
  open: boolean;
  onClose: () => void;
  onCopied: (result: CopyTodosResult, sourceDay: string, targetDay: string) => void;
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function CopyTodosModal({
  open,
  onClose,
  onCopied,
}: CopyTodosModalProps) {
  // Always copy TO Today (Today's date is excluded/disabled on the calendar)
  const today = useMemo(() => todayLocalStr(), [open]);
  const [sourceDay, setSourceDay] = useState(() => shiftDay(todayLocalStr(), -1));
  const [calYear, setCalYear] = useState(() =>
    Number(shiftDay(todayLocalStr(), -1).slice(0, 4))
  );
  const [calMonth, setCalMonth] = useState(() =>
    Number(shiftDay(todayLocalStr(), -1).slice(5, 7))
  );
  const [monthCounts, setMonthCounts] = useState<TodoDayCount[]>([]);
  const [todayTodos, setTodayTodos] = useState<DailyTodo[]>([]);
  const [sourceTodos, setSourceTodos] = useState<DailyTodo[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [overwriteOverlapping, setOverwriteOverlapping] = useState(true);
  const [loadingSource, setLoadingSource] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reset to Yesterday and load fresh Today todos every time the modal opens
  useEffect(() => {
    if (!open) return;
    const prev = shiftDay(today, -1);
    setSourceDay(prev);
    setCalYear(Number(prev.slice(0, 4)));
    setCalMonth(Number(prev.slice(5, 7)));
    setOverwriteOverlapping(true);
    setError(null);
    api
      .listTodosByDay(today)
      .then(setTodayTodos)
      .catch(() => setTodayTodos([]));
  }, [open, today]);

  // Escape key closes modal
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // Load month day counts for calendar badges
  useEffect(() => {
    if (!open) return;
    api
      .listTodoMonthCounts(calYear, calMonth)
      .then(setMonthCounts)
      .catch(() => setMonthCounts([]));
  }, [open, calYear, calMonth]);

  // Load source day todos whenever sourceDay changes
  useEffect(() => {
    if (!open || !sourceDay || sourceDay === today) {
      setSourceTodos([]);
      setSelectedIds(new Set());
      return;
    }
    setLoadingSource(true);
    setError(null);
    api
      .listTodosByDay(sourceDay)
      .then((rows) => {
        setSourceTodos(rows);
        // Select ALL source todos by default
        setSelectedIds(new Set(rows.map((r) => r.id)));
      })
      .catch((err) => {
        setError(`Could not load to-dos: ${String(err)}`);
        setSourceTodos([]);
        setSelectedIds(new Set());
      })
      .finally(() => setLoadingSource(false));
  }, [open, sourceDay, today]);

  const countsMap = useMemo(() => {
    const m: Record<string, TodoDayCount> = {};
    monthCounts.forEach((c) => {
      m[c.todoDay] = c;
    });
    return m;
  }, [monthCounts]);

  const gridCells = useMemo(() => {
    const first = new Date(calYear, calMonth - 1, 1);
    const daysInMonth = new Date(calYear, calMonth, 0).getDate();
    const offset = (first.getDay() + 6) % 7;
    const cells: (string | null)[] = [];
    for (let i = 0; i < offset; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push(
        `${calYear}-${String(calMonth).padStart(2, "0")}-${String(d).padStart(2, "0")}`
      );
    }
    return cells;
  }, [calYear, calMonth]);

  // Map each source todo id -> overlapping items currently on Today
  const conflictMap = useMemo(() => {
    const map: Record<number, DailyTodo[]> = {};
    sourceTodos.forEach((src) => {
      const ss = timeToMinutes(src.startTime);
      const se = timeToMinutes(src.endTime);
      const hits = todayTodos.filter((tgt) => {
        const ts = timeToMinutes(tgt.startTime);
        const te = timeToMinutes(tgt.endTime);
        return ss < te && se > ts;
      });
      if (hits.length > 0) map[src.id] = hits;
    });
    return map;
  }, [sourceTodos, todayTodos]);

  const willOverwriteIds = useMemo(() => {
    const ids = new Set<number>();
    selectedIds.forEach((sid) => {
      (conflictMap[sid] || []).forEach((t) => ids.add(t.id));
    });
    return ids;
  }, [selectedIds, conflictMap]);

  if (!open) return null;

  const monthTitle = new Date(calYear, calMonth - 1, 1).toLocaleDateString(
    undefined,
    { month: "long", year: "numeric" }
  );

  const shiftMonth = (delta: number) => {
    const dt = new Date(calYear, calMonth - 1 + delta, 1);
    setCalYear(dt.getFullYear());
    setCalMonth(dt.getMonth() + 1);
  };

  const pickDay = (day: string) => {
    if (day === today) return; // Exclude Today
    setSourceDay(day);
    setCalYear(Number(day.slice(0, 4)));
    setCalMonth(Number(day.slice(5, 7)));
  };

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allSelected =
    sourceTodos.length > 0 && selectedIds.size === sourceTodos.length;

  const handleCopy = async () => {
    if (sourceDay === today) {
      setError("Please pick a day other than Today.");
      return;
    }
    if (selectedIds.size === 0) {
      setError("Select at least one to-do item to copy to Today.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const result = await api.copyTodosFromDay({
        sourceDay,
        targetDay: today,
        todoIds: Array.from(selectedIds),
        overwriteOverlapping,
      });
      onCopied(result, sourceDay, today);
      onClose();
    } catch (err) {
      setError(`Copy failed: ${String(err)}`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="app-surface animate-in w-full max-w-4xl rounded-2xl overflow-hidden max-h-[90vh] flex flex-col border border-amber-500/35 shadow-2xl">
        {/* Header */}
        <div
          className="px-6 py-4 flex items-center justify-between border-b shrink-0"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-400 text-[#18130c] font-bold flex items-center justify-center shadow-md shadow-amber-500/25">
              <Copy className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold">
                Copy To-Dos to Today ({today})
              </h2>
              <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                Select any date <strong className="text-[var(--accent-ink)]">except Today</strong> — all copied items start <strong>uncompleted</strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-stone-500/15 cursor-pointer"
            title="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 min-h-0">
          {/* Left: Interactive Calendar Picker */}
          <div className="lg:col-span-5 space-y-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { label: "Yesterday", delta: -1 },
                { label: "2 Days Ago", delta: -2 },
                { label: "Last Week", delta: -7 },
              ].map((q) => {
                const d = shiftDay(today, q.delta);
                const active = sourceDay === d;
                return (
                  <button
                    key={q.label}
                    type="button"
                    onClick={() => pickDay(d)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                      active
                        ? "bg-amber-400 text-[#18130c] font-bold shadow-sm"
                        : "bg-stone-500/15 hover:bg-stone-500/25"
                    }`}
                  >
                    {q.label}
                  </button>
                );
              })}
            </div>

            <div className="app-elevated rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  className="p-1.5 rounded-lg hover:bg-stone-500/15 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-sm font-bold">{monthTitle}</span>
                <button
                  type="button"
                  onClick={() => shiftMonth(1)}
                  className="p-1.5 rounded-lg hover:bg-stone-500/15 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-7 gap-1">
                {WEEKDAYS.map((w) => (
                  <div
                    key={w}
                    className="text-center text-[10px] font-bold uppercase py-1"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {w}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1">
                {gridCells.map((day, idx) => {
                  if (!day) return <div key={`empty-${idx}`} className="h-10" />;
                  const countInfo = countsMap[day];
                  const isSource = day === sourceDay;
                  const isTodayCell = day === today;
                  const num = Number(day.slice(-2));
                  const hasTodos = !!countInfo && countInfo.total > 0;

                  return (
                    <button
                      key={day}
                      type="button"
                      disabled={isTodayCell}
                      onClick={() => pickDay(day)}
                      title={
                        isTodayCell
                          ? "Today (destination — cannot copy from itself)"
                          : hasTodos
                          ? `${countInfo.total} to-do(s) on ${day}`
                          : `No to-dos on ${day}`
                      }
                      className={`h-10 rounded-xl flex flex-col items-center justify-center text-xs font-bold tabular-nums transition border ${
                        isTodayCell
                          ? "opacity-40 cursor-not-allowed border-dashed border-rose-500/50 bg-rose-500/10"
                          : isSource
                          ? "bg-amber-400 text-[#18130c] font-bold border-amber-500 shadow-md shadow-amber-500/30 cursor-pointer"
                          : hasTodos
                          ? "bg-emerald-500/20 border-emerald-500/50 hover:bg-emerald-500/30 cursor-pointer"
                          : "border-transparent hover:bg-stone-500/15 cursor-pointer"
                      }`}
                    >
                      <span className="leading-none">{num}</span>
                      {isTodayCell ? (
                        <span className="text-[8px] leading-none mt-0.5 font-extrabold uppercase text-rose-500">
                          Today
                        </span>
                      ) : hasTodos ? (
                        <span
                          className={`text-[9px] leading-none mt-0.5 font-extrabold ${
                            isSource ? "text-amber-950" : "text-emerald-500"
                          }`}
                        >
                          {countInfo.total}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>

              <div
                className="flex items-center justify-between text-[10px] pt-2 border-t"
                style={{
                  borderColor: "var(--border-subtle)",
                  color: "var(--text-muted)",
                }}
              >
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded bg-emerald-500/30 border border-emerald-500/60" />
                  Has to-dos (count shown)
                </span>
                <span className="flex items-center gap-1 text-rose-500">
                  <Calendar className="w-3 h-3" />
                  Today excluded
                </span>
              </div>
            </div>
          </div>

          {/* Right: Source Day To-Do Preview */}
          <div className="lg:col-span-7 flex flex-col space-y-3 min-h-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold">
                  From: {formatFullDate(sourceDay)}
                </h3>
                <p className="text-[11px]" style={{ color: "var(--text-secondary)" }}>
                  {sourceTodos.length} to-do{sourceTodos.length === 1 ? "" : "s"} found ·{" "}
                  <strong>{selectedIds.size} selected</strong> to copy to Today
                </p>
              </div>
              {sourceTodos.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setSelectedIds(
                      allSelected
                        ? new Set()
                        : new Set(sourceTodos.map((t) => t.id))
                    )
                  }
                  className="px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-500/15 text-amber-600 hover:bg-amber-500/25 cursor-pointer"
                >
                  {allSelected ? "Deselect All" : "Select All"}
                </button>
              )}
            </div>

            {error && (
              <div className="px-3.5 py-2.5 rounded-xl text-xs font-semibold bg-rose-500/15 border border-rose-500/40 text-rose-500">
                {error}
              </div>
            )}

            <div className="flex-1 overflow-y-auto space-y-2 pr-1 max-h-[290px]">
              {loadingSource ? (
                <div
                  className="h-36 flex items-center justify-center text-xs"
                  style={{ color: "var(--text-muted)" }}
                >
                  Loading to-dos for {sourceDay}...
                </div>
              ) : sourceTodos.length === 0 ? (
                <div className="app-elevated rounded-2xl p-8 text-center space-y-2">
                  <Calendar
                    className="w-7 h-7 mx-auto opacity-50"
                    style={{ color: "var(--text-muted)" }}
                  />
                  <p className="text-xs font-bold">
                    No to-dos saved on {sourceDay}
                  </p>
                  <p
                    className="text-[11px]"
                    style={{ color: "var(--text-muted)" }}
                  >
                    Pick a green highlighted day on the calendar to copy its to-dos into Today.
                  </p>
                </div>
              ) : (
                sourceTodos.map((todo) => {
                  const checked = selectedIds.has(todo.id);
                  const conflicts = conflictMap[todo.id] || [];
                  const hasConflict = conflicts.length > 0;

                  return (
                    <div
                      key={todo.id}
                      onClick={() => toggleSelect(todo.id)}
                      className={`app-elevated rounded-xl p-3 border transition cursor-pointer flex items-start gap-3 ${
                        checked
                          ? hasConflict
                            ? "border-amber-500/50 bg-amber-500/10"
                            : "border-amber-500/55 bg-amber-500/10"
                          : "border-transparent opacity-60 hover:opacity-90"
                      }`}
                    >
                      <div
                        className={`mt-0.5 w-5 h-5 rounded-md flex items-center justify-center shrink-0 border transition ${
                          checked
                            ? "bg-amber-400 border-amber-500 text-[#18130c]"
                            : "border-stone-500/50"
                        }`}
                      >
                        {checked && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-bold truncate">
                            {todo.title}
                          </span>
                          <span className="text-[11px] font-bold tabular-nums shrink-0" style={{ color: "var(--accent)" }}>
                            {formatTime12h(todo.startTime)} –{" "}
                            {formatTime12h(todo.endTime)} ·{" "}
                            {formatDurationMinutes(todo.durationMinutes)}
                          </span>
                        </div>
                        <p
                          className="text-[11px] mt-0.5"
                          style={{ color: "var(--text-secondary)" }}
                        >
                          {todo.category} · {todo.priority}
                          {todo.notes ? ` · ${todo.notes}` : ""}
                          {todo.isCompleted && (
                            <span className="ml-1.5 text-emerald-500 font-semibold">
                              (will copy as uncompleted)
                            </span>
                          )}
                        </p>
                        {hasConflict && (
                          <div className="mt-1.5 flex items-center gap-1.5 text-[10px] font-semibold text-[var(--accent-ink)]">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              Overlaps Today:&nbsp;
                              {conflicts
                                .map(
                                  (c) =>
                                    `"${c.title}" (${formatTime12h(
                                      c.startTime
                                    )}–${formatTime12h(c.endTime)})`
                                )
                                .join(", ")}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Overlap Resolution Toggle */}
            <label
              className={`rounded-2xl p-3.5 border flex items-start gap-3 cursor-pointer transition ${
                overwriteOverlapping
                  ? "border-amber-500/45 bg-amber-500/10"
                  : "app-elevated"
              }`}
            >
              <input
                type="checkbox"
                checked={overwriteOverlapping}
                onChange={(e) => setOverwriteOverlapping(e.target.checked)}
                className="w-4 h-4 mt-0.5 accent-amber-500"
              />
              <div className="flex-1 min-w-0">
                <p className="text-xs font-bold flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
                  Overwrite overlapping items on Today
                </p>
                <p
                  className="text-[11px] mt-0.5"
                  style={{ color: "var(--text-secondary)" }}
                >
                  {overwriteOverlapping
                    ? willOverwriteIds.size > 0
                      ? `${willOverwriteIds.size} overlapping block${
                          willOverwriteIds.size === 1 ? "" : "s"
                        } on Today will be replaced.`
                      : "No overlapping conflicts with Today — items will be added cleanly."
                    : "Keep all existing blocks on Today and allow overlapping times."}
                </p>
              </div>
            </label>
          </div>
        </div>

        {/* Footer — Always visible high-contrast action button */}
        <div
          className="px-6 py-4 flex flex-wrap items-center justify-between gap-3 border-t shrink-0"
          style={{
            background: "var(--bg-elevated)",
            borderColor: "var(--border-strong)",
          }}
        >
          <p className="text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
            Copies title, notes, times, category &amp; priority as{" "}
            <strong className="text-emerald-500">uncompleted</strong>.
          </p>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl text-xs font-bold bg-stone-500/18 hover:bg-stone-500/28 transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={submitting || selectedIds.size === 0 || sourceDay === today}
              onClick={handleCopy}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-xs font-extrabold text-white bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed transition shadow-lg shadow-emerald-600/30 cursor-pointer"
            >
              <Copy className="w-4 h-4" />
              {submitting
                ? "Copying..."
                : `Copy ${selectedIds.size} To-Do${
                    selectedIds.size === 1 ? "" : "s"
                  } to Today${
                    overwriteOverlapping && willOverwriteIds.size > 0
                      ? ` (Replace ${willOverwriteIds.size})`
                      : ""
                  }`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

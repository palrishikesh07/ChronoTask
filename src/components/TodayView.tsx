import { useMemo, useState } from "react";
import {
  ArrowRight,
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Crosshair,
  Edit3,
  Flame,
  ListChecks,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { Category, DailyTodo, Task, TaskStatus, TimerTickItem } from "../types";
import {
  currentTimeMinutes,
  formatClock,
  formatDayHeading,
  formatDurationMinutes,
  formatDurationSeconds,
  formatFullDate,
  formatTime12h,
  priorityMeta,
  shiftDay,
  statusMeta,
  timeToMinutes,
  todayLocalStr,
} from "../utils/format";

interface TodayViewProps {
  selectedDay: string;
  onChangeDay: (day: string) => void;
  tasks: Task[];
  todos: DailyTodo[];
  categories: Category[];
  liveTicks: Record<number, TimerTickItem>;
  onOpenCreate: () => void;
  onEditTask: (task: Task) => void;
  onStart: (id: number) => void;
  onPause: (id: number) => void;
  onComplete: (id: number) => void;
  onReset: (id: number) => void;
  onExtend: (id: number, mins: number) => void;
  onDelete: (id: number) => void;
  onOpenFocus: (id?: number) => void;
  onOpenTodos: () => void;
  onToggleTodo: (id: number) => void;
  onStartTimerFromTodo: (todoId: number) => void;
  searchInputRef?: React.RefObject<HTMLInputElement | null>;
}

const STATUS_FILTERS: { id: "all" | TaskStatus; label: string }[] = [
  { id: "all", label: "All" },
  { id: "running", label: "Running" },
  { id: "overdue", label: "Time Up" },
  { id: "pending", label: "Pending" },
  { id: "paused", label: "Paused" },
  { id: "completed", label: "Completed" },
];

export function TodayView({
  selectedDay,
  onChangeDay,
  tasks,
  todos,
  categories,
  liveTicks,
  onOpenCreate,
  onEditTask,
  onStart,
  onPause,
  onComplete,
  onReset,
  onExtend,
  onDelete,
  onOpenFocus,
  onOpenTodos,
  onToggleTodo,
  onStartTimerFromTodo,
  searchInputRef,
}: TodayViewProps) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | TaskStatus>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");

  const catColors = useMemo(() => {
    const map: Record<string, string> = {};
    categories.forEach((c) => {
      map[c.name] = c.color;
    });
    return map;
  }, [categories]);

  const mergedTasks = useMemo(() => {
    return tasks.map((t) => {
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
  }, [tasks, liveTicks]);

  const statusCounts = useMemo(() => {
    const counts: Record<"all" | TaskStatus, number> = {
      all: mergedTasks.length,
      running: 0,
      overdue: 0,
      pending: 0,
      paused: 0,
      completed: 0,
      cancelled: 0,
    };
    mergedTasks.forEach((t) => {
      counts[t.status] = (counts[t.status] || 0) + 1;
    });
    return counts;
  }, [mergedTasks]);

  const stats = useMemo(() => {
    const total = mergedTasks.length;
    const completed = statusCounts.completed;
    const running = statusCounts.running;
    const overdue = statusCounts.overdue;
    const plannedMins = mergedTasks.reduce((s, t) => s + t.durationMinutes, 0);
    const loggedSecs = mergedTasks.reduce((s, t) => s + t.elapsedSeconds, 0);
    const rate = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { total, completed, running, overdue, plannedMins, loggedSecs, rate };
  }, [mergedTasks, statusCounts]);

  const featuredTask = useMemo(() => {
    return (
      mergedTasks.find((t) => t.status === "running") ||
      mergedTasks.find((t) => t.status === "overdue") ||
      null
    );
  }, [mergedTasks]);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return mergedTasks.filter((t) => {
      if (statusFilter !== "all" && t.status !== statusFilter) return false;
      if (categoryFilter !== "all" && t.category !== categoryFilter) return false;
      if (
        q &&
        !t.title.toLowerCase().includes(q) &&
        !t.description.toLowerCase().includes(q) &&
        !t.category.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [mergedTasks, statusFilter, categoryFilter, search]);

  const isToday = selectedDay === todayLocalStr();

  return (
    <div className="h-full overflow-y-auto px-6 py-6 space-y-6">
      {/* Top Day Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h2 className="text-2xl font-extrabold tracking-tight">
              {formatDayHeading(selectedDay)}
            </h2>
            {!isToday && (
              <button
                onClick={() => onChangeDay(todayLocalStr())}
                className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-amber-500/15 text-[var(--accent-ink)] hover:bg-amber-500/25 transition cursor-pointer"
              >
                Jump to Today
              </button>
            )}
          </div>
          <p className="text-sm mt-0.5" style={{ color: "var(--text-secondary)" }}>
            {formatFullDate(selectedDay)} · Day-wise local SQLite workspace
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="app-elevated flex items-center rounded-xl p-1 gap-0.5">
            <button
              onClick={() => onChangeDay(shiftDay(selectedDay, -1))}
              className="p-1.5 rounded-lg hover:bg-stone-500/15 transition cursor-pointer"
              title="Previous day"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="relative flex items-center px-2">
              <Calendar className="w-3.5 h-3.5 mr-1.5 text-[var(--accent-ink)]" />
              <input
                type="date"
                value={selectedDay}
                onChange={(e) => e.target.value && onChangeDay(e.target.value)}
                className="bg-transparent text-xs font-semibold outline-none cursor-pointer tabular-nums"
              />
            </div>
            <button
              onClick={() => onChangeDay(shiftDay(selectedDay, 1))}
              className="p-1.5 rounded-lg hover:bg-stone-500/15 transition cursor-pointer"
              title="Next day"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            onClick={onOpenCreate}
            className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold btn-brand active:scale-[0.98] transition shadow-md shadow-amber-500/25 cursor-pointer"
          >
            <Plus className="w-4 h-4" strokeWidth={2.5} />
            Add Task
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="app-surface rounded-2xl p-4">
          <p className="text-xs font-medium" style={{ color: "var(--text-muted)" }}>
            Total Tasks
          </p>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold tabular-nums">
              {stats.total}
            </span>
            <span className="text-xs font-semibold text-emerald-500 flex items-center gap-1">
              {stats.running > 0 ? (
                <>
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  {stats.running} running
                </>
              ) : stats.overdue > 0 ? (
                <span className="text-rose-500">{stats.overdue} time up</span>
              ) : (
                "All idle"
              )}
            </span>
          </div>
        </div>

        <div className="app-surface rounded-2xl p-4">
          <p className="text-xs font-medium" style={{ color: "var(--text-muted)" }}>
            Completed
          </p>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold tabular-nums text-emerald-500">
              {stats.completed}
              <span className="text-sm font-semibold ml-1" style={{ color: "var(--text-muted)" }}>
                / {stats.total}
              </span>
            </span>
            <span className="text-xs font-bold tabular-nums text-emerald-500">
              {stats.rate}%
            </span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-stone-500/15 mt-2.5 overflow-hidden">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all duration-500"
              style={{ width: `${stats.rate}%` }}
            />
          </div>
        </div>

        <div className="app-surface rounded-2xl p-4">
          <p className="text-xs font-medium" style={{ color: "var(--text-muted)" }}>
            Planned Time
          </p>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold tabular-nums">
              {formatDurationMinutes(stats.plannedMins)}
            </span>
            <Clock className="w-4 h-4 text-[var(--accent-ink)]" />
          </div>
        </div>

        <div className="app-surface rounded-2xl p-4">
          <p className="text-xs font-medium" style={{ color: "var(--text-muted)" }}>
            Focus Logged
          </p>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-extrabold tabular-nums text-emerald-500">
              {formatDurationSeconds(stats.loggedSecs)}
            </span>
            <Flame className="w-4 h-4 text-[var(--accent-ink)]" />
          </div>
        </div>
      </div>

      {/* Compact Whole-Day To-Do Schedule Preview on Home */}
      <div className="app-surface rounded-2xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <ListChecks className="w-4 h-4 text-[var(--accent-ink)]" />
            <h3 className="text-sm font-bold">
              {formatDayHeading(selectedDay)}&apos;s Whole-Day To-Do Schedule
            </h3>
            {todos.length > 0 && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-[var(--accent-ink)] tabular-nums">
                {todos.filter((t) => t.isCompleted).length}/{todos.length} done
              </span>
            )}
          </div>
          <button
            onClick={onOpenTodos}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-ink)] hover:text-[var(--accent-ink)] transition cursor-pointer"
          >
            {todos.length === 0 ? "Plan Whole Day" : "Manage All"}
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {todos.length === 0 ? (
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            No time-blocked to-dos scheduled for {formatDayHeading(selectedDay)}.
            Open <strong>Daily To-Do</strong> below <strong>New Task</strong> to plan
            your day with start &amp; end times.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
            {todos.slice(0, 6).map((td) => {
              const nowM = currentTimeMinutes();
              const isNow =
                isToday &&
                !td.isCompleted &&
                nowM >= timeToMinutes(td.startTime) &&
                nowM < timeToMinutes(td.endTime);
              return (
                <div
                  key={td.id}
                  className={`app-elevated rounded-xl px-3 py-2.5 flex items-center gap-2.5 border ${
                    isNow
                      ? "border-emerald-500/45 bg-emerald-500/8"
                      : "border-transparent"
                  }`}
                >
                  <button
                    onClick={() => onToggleTodo(td.id)}
                    className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 transition cursor-pointer ${
                      td.isCompleted
                        ? "bg-emerald-500 text-white"
                        : "border-2 border-stone-500/40 hover:border-emerald-400"
                    }`}
                  >
                    {td.isCompleted && <Check className="w-3 h-3" strokeWidth={3} />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <p
                      className={`text-xs font-bold truncate ${
                        td.isCompleted ? "line-through opacity-55" : ""
                      }`}
                    >
                      {td.title}
                    </p>
                    <p
                      className="text-[10px] tabular-nums"
                      style={{ color: isNow ? "#34d399" : "var(--text-muted)" }}
                    >
                      {formatTime12h(td.startTime)} – {formatTime12h(td.endTime)}
                      {isNow ? " · NOW" : ""}
                    </p>
                  </div>
                  {!td.isCompleted && (
                    <button
                      onClick={() => onStartTimerFromTodo(td.id)}
                      className="p-1.5 rounded-lg bg-emerald-500/15 text-emerald-500 hover:bg-emerald-500/25 shrink-0 cursor-pointer"
                      title="Start countdown timer"
                    >
                      <Play className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Featured Active / Overdue Timer Banner */}
      {featuredTask && (() => {
        const totalSecs = Math.max(1, featuredTask.durationMinutes * 60);
        const pct = Math.min(100, (featuredTask.elapsedSeconds / totalSecs) * 100);
        const isOverdue = featuredTask.status === "overdue";
        const isWarn =
          !isOverdue &&
          featuredTask.warnBeforeMinutes > 0 &&
          featuredTask.durationMinutes > featuredTask.warnBeforeMinutes &&
          featuredTask.remainingSeconds <= featuredTask.warnBeforeMinutes * 60;

        return (
          <div
            className={`rounded-2xl p-5 border flex flex-wrap items-center justify-between gap-4 ${
              isOverdue
                ? "border-rose-500/45 bg-gradient-to-r from-rose-500/15 via-rose-500/8 to-transparent"
                : isWarn
                ? "border-amber-500/45 bg-gradient-to-r from-amber-500/15 via-amber-500/8 to-transparent"
                : "border-emerald-500/35 bg-gradient-to-r from-emerald-500/12 via-amber-500/8 to-transparent"
            }`}
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 mb-1">
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider ${
                    isOverdue
                      ? "bg-rose-500/20 text-rose-500"
                      : isWarn
                      ? "bg-amber-500/20 text-[var(--accent-ink)]"
                      : "bg-emerald-500/20 text-emerald-500"
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full animate-pulse ${
                      isOverdue
                        ? "bg-rose-400"
                        : isWarn
                        ? "bg-amber-400"
                        : "bg-emerald-400"
                    }`}
                  />
                  {isOverdue
                    ? "Timer Finished — Action Needed"
                    : isWarn
                    ? `${featuredTask.warnBeforeMinutes}m Warning Zone`
                    : "Active Focus Timer"}
                </span>
                <span className="text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
                  {featuredTask.category}
                </span>
              </div>
              <h3 className="text-lg font-bold truncate">{featuredTask.title}</h3>
              <div className="w-full max-w-md h-2 rounded-full bg-stone-500/20 mt-3 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    isOverdue
                      ? "bg-rose-500"
                      : isWarn
                      ? "bg-amber-400"
                      : "bg-emerald-400"
                  }`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="text-right mr-1">
                <p className="text-[11px] font-medium" style={{ color: "var(--text-muted)" }}>
                  {isOverdue ? "Completed Duration" : "Time Remaining"}
                </p>
                <p className="text-3xl font-extrabold tabular-nums tracking-tight">
                  {isOverdue
                    ? "00:00:00"
                    : formatClock(featuredTask.remainingSeconds)}
                </p>
              </div>

              <div className="flex items-center gap-2">
                {!isOverdue && (
                  <button
                    onClick={() => onPause(featuredTask.id)}
                    className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-bold bg-stone-500/18 hover:bg-stone-500/28 transition cursor-pointer"
                  >
                    <Pause className="w-4 h-4" />
                    Pause
                  </button>
                )}
                <button
                  onClick={() => onExtend(featuredTask.id, 10)}
                  className="px-3 py-2.5 rounded-xl text-xs font-bold bg-amber-500/18 text-[var(--accent-ink)] hover:bg-amber-500/28 transition cursor-pointer"
                >
                  +10m
                </button>
                <button
                  onClick={() => onOpenFocus(featuredTask.id)}
                  className="p-2.5 rounded-xl bg-stone-500/15 hover:bg-stone-500/25 transition cursor-pointer"
                  title="Open Focus Mode"
                >
                  <Crosshair className="w-4 h-4" />
                </button>
                <button
                  onClick={() => onComplete(featuredTask.id)}
                  className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 transition shadow-md shadow-emerald-600/25 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Mark Completed
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Filters Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {STATUS_FILTERS.map((f) => {
            const active = statusFilter === f.id;
            const count = statusCounts[f.id] ?? 0;
            return (
              <button
                key={f.id}
                onClick={() => setStatusFilter(f.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                  active
                    ? "bg-amber-400 text-[#18130c] font-bold"
                    : "bg-stone-500/12 hover:bg-stone-500/20"
                }`}
                style={active ? undefined : { color: "var(--text-secondary)" }}
              >
                <span>{f.label}</span>
                <span
                  className={`px-1.5 py-0.2 rounded-md text-[10px] font-bold tabular-nums ${
                    active ? "bg-white/20 text-white" : "bg-stone-500/20"
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="app-input px-3 py-1.5 rounded-xl text-xs font-semibold"
          >
            <option value="all">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>

          <div className="relative">
            <Search
              className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2"
              style={{ color: "var(--text-muted)" }}
            />
            <input
              ref={searchInputRef}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tasks... (Ctrl+K)"
              className="app-input pl-8 pr-3 py-1.5 rounded-xl text-xs w-44 sm:w-52"
            />
          </div>
        </div>
      </div>

      {/* Task List */}
      {filteredTasks.length === 0 ? (
        <div className="app-surface rounded-3xl p-12 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-500/12 text-[var(--accent-ink)] flex items-center justify-center">
            <Clock className="w-7 h-7" />
          </div>
          <div>
            <h3 className="text-base font-bold">
              {mergedTasks.length === 0
                ? `No tasks scheduled for ${formatDayHeading(selectedDay)}`
                : "No tasks match your filters"}
            </h3>
            <p className="text-xs mt-1 max-w-sm mx-auto" style={{ color: "var(--text-muted)" }}>
              Create a task with hours &amp; minutes timing. You&apos;ll receive an alert
              10 minutes before completion and an alarm ring when done — even if OS
              notifications are off.
            </p>
          </div>
          {mergedTasks.length === 0 ? (
            <button
              onClick={onOpenCreate}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold btn-brand transition shadow-md shadow-amber-500/25 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Create Your First Task
            </button>
          ) : (
            <button
              onClick={() => {
                setStatusFilter("all");
                setCategoryFilter("all");
                setSearch("");
              }}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold text-[var(--accent-ink)] bg-amber-500/15 hover:bg-amber-500/25 transition cursor-pointer"
            >
              Show All Tasks ({mergedTasks.length})
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2.5 pb-6">
          {filteredTasks.map((task) => {
            const pMeta = priorityMeta(task.priority);
            const sMeta = statusMeta(task.status);
            const catColor = catColors[task.category] || "#f59e0b";
            const totalSecs = Math.max(1, task.durationMinutes * 60);
            const progress = Math.min(100, (task.elapsedSeconds / totalSecs) * 100);
            const isRunning = task.status === "running";
            const isDone = task.status === "completed";
            const isOverdue = task.status === "overdue";

            return (
              <div
                key={task.id}
                className={`app-surface rounded-2xl p-4 transition border ${
                  isRunning
                    ? "border-emerald-500/40"
                    : isOverdue
                    ? "border-rose-500/40"
                    : "hover:border-amber-500/35"
                }`}
              >
                <div className="flex flex-wrap items-center gap-3 min-w-0">
                  {/* Quick Complete Checkbox */}
                  <button
                    onClick={() =>
                      isDone ? onReset(task.id) : onComplete(task.id)
                    }
                    title={isDone ? "Reopen task" : "Mark as completed"}
                    className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition cursor-pointer ${
                      isDone
                        ? "bg-emerald-500 text-white"
                        : "border-2 border-stone-500/40 hover:border-emerald-400"
                    }`}
                  >
                    {isDone && <CheckCircle2 className="w-4 h-4" />}
                  </button>

                  {/* Main Task Info */}
                  <div className="flex-1 min-w-[180px]">
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <span
                        className={`text-sm font-bold ${
                          isDone ? "line-through opacity-55" : ""
                        }`}
                      >
                        {task.title}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${sMeta.cls}`}
                      >
                        {sMeta.label}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${pMeta.cls}`}
                      >
                        {pMeta.label}
                      </span>
                    </div>

                    {task.description && (
                      <p
                        className="text-xs line-clamp-1 mb-1.5"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        {task.description}
                      </p>
                    )}

                    <div
                      className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]"
                      style={{ color: "var(--text-muted)" }}
                    >
                      <span className="flex items-center gap-1.5 font-medium">
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ background: catColor }}
                        />
                        {task.category}
                      </span>
                      <span className="flex items-center gap-1 tabular-nums">
                        <Clock className="w-3 h-3" />
                        {formatDurationMinutes(task.durationMinutes)}
                      </span>
                      <span className="flex items-center gap-1 tabular-nums">
                        <Bell className="w-3 h-3 text-[var(--accent-ink)]" />
                        {task.warnBeforeMinutes > 0
                          ? `${task.warnBeforeMinutes}m warning`
                          : "No pre-warn"}
                      </span>
                      <span className="flex items-center gap-1">
                        {task.soundEnabled ? (
                          <Volume2 className="w-3 h-3 text-emerald-500" />
                        ) : (
                          <VolumeX className="w-3 h-3 text-stone-500" />
                        )}
                        {task.soundEnabled ? "Ring On" : "Muted"}
                      </span>
                    </div>
                  </div>

                  {/* Countdown Readout */}
                  <div className="text-right min-w-[100px]">
                    <p
                      className={`text-lg font-extrabold tabular-nums tracking-tight ${
                        isRunning
                          ? "text-emerald-500"
                          : isOverdue
                          ? "text-rose-500"
                          : isDone
                          ? "text-emerald-500"
                          : ""
                      }`}
                    >
                      {formatClock(task.remainingSeconds)}
                    </p>
                    <p
                      className="text-[10px] tabular-nums"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {formatDurationSeconds(task.elapsedSeconds)} elapsed
                    </p>
                  </div>

                  {/* Controls */}
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {!isDone && (
                      isRunning ? (
                        <button
                          onClick={() => onPause(task.id)}
                          className="flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold bg-amber-500/18 text-[var(--accent-ink)] hover:bg-amber-500/28 transition cursor-pointer"
                          title="Pause timer"
                        >
                          <Pause className="w-3.5 h-3.5" />
                          Pause
                        </button>
                      ) : (
                        <button
                          onClick={() => onStart(task.id)}
                          className="flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-500/18 text-emerald-500 hover:bg-emerald-500/28 transition cursor-pointer"
                          title="Start / resume timer"
                        >
                          <Play className="w-3.5 h-3.5" />
                          {task.status === "paused" ? "Resume" : "Start"}
                        </button>
                      )
                    )}

                    {!isDone && (
                      <button
                        onClick={() => onExtend(task.id, 10)}
                        className="px-2.5 py-2 rounded-xl text-[11px] font-bold bg-amber-500/12 text-[var(--accent-ink)] hover:bg-amber-500/25 transition cursor-pointer"
                        title="Add 10 minutes"
                      >
                        +10m
                      </button>
                    )}

                    <button
                      onClick={() => onOpenFocus(task.id)}
                      className="p-2 rounded-xl bg-stone-500/12 hover:bg-stone-500/22 transition cursor-pointer"
                      title="Focus mode"
                    >
                      <Crosshair className="w-3.5 h-3.5" />
                    </button>

                    <button
                      onClick={() => onEditTask(task)}
                      className="p-2 rounded-xl bg-stone-500/12 hover:bg-stone-500/22 transition cursor-pointer"
                      title="Edit task"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>

                    <button
                      onClick={() => onReset(task.id)}
                      className="p-2 rounded-xl bg-stone-500/12 hover:bg-stone-500/22 transition cursor-pointer"
                      title="Reset timer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>

                    <button
                      onClick={() => onDelete(task.id)}
                      className="p-2 rounded-xl bg-rose-500/10 text-rose-500 hover:bg-rose-500/22 transition cursor-pointer"
                      title="Delete task"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="w-full h-1.5 rounded-full bg-stone-500/12 mt-3 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      isDone
                        ? "bg-emerald-500"
                        : isOverdue
                        ? "bg-rose-500"
                        : isRunning
                        ? "bg-emerald-400"
                        : "bg-amber-500"
                    }`}
                    style={{ width: `${isDone ? 100 : progress}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

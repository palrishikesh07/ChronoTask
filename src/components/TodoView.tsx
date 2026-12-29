import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  ListChecks,
  Play,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import type {
  Category,
  CreateTodoInput,
  DailyTodo,
  TaskPriority,
  UpdateTodoInput,
} from "../types";
import {
  currentTimeMinutes,
  formatDayHeading,
  formatDurationMinutes,
  formatFullDate,
  formatTime12h,
  minutesToTime,
  priorityMeta,
  shiftDay,
  timeToMinutes,
  todayLocalStr,
} from "../utils/format";

interface TodoViewProps {
  selectedDay: string;
  onChangeDay: (day: string) => void;
  todos: DailyTodo[];
  categories: Category[];
  onCreateTodo: (input: CreateTodoInput) => Promise<void>;
  onUpdateTodo: (input: UpdateTodoInput) => Promise<void>;
  onToggleTodo: (id: number) => Promise<void>;
  onDeleteTodo: (id: number) => Promise<void>;
  onStartTimerFromTodo: (todoId: number) => Promise<void>;
}

const PRIORITIES: { id: TaskPriority; label: string }[] = [
  { id: "low", label: "Low" },
  { id: "medium", label: "Medium" },
  { id: "high", label: "High" },
  { id: "urgent", label: "Urgent" },
];

export function TodoView({
  selectedDay,
  onChangeDay,
  todos,
  categories,
  onCreateTodo,
  onUpdateTodo,
  onToggleTodo,
  onDeleteTodo,
  onStartTimerFromTodo,
}: TodoViewProps) {
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("10:00");
  const [category, setCategory] = useState(categories[0]?.name || "Work");
  const [priority, setPriority] = useState<TaskPriority>("medium");
  const [showNotes, setShowNotes] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState<"all" | "remaining" | "completed">("all");
  const [nowMins, setNowMins] = useState(currentTimeMinutes());

  // Inline edit modal state
  const [editing, setEditing] = useState<DailyTodo | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editStart, setEditStart] = useState("09:00");
  const [editEnd, setEditEnd] = useState("10:00");
  const [editCat, setEditCat] = useState("Work");
  const [editPri, setEditPri] = useState<TaskPriority>("medium");
  const [editError, setEditError] = useState<string | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNowMins(currentTimeMinutes()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  // Smart default start/end time: continue right after the last scheduled block
  useEffect(() => {
    if (todos.length > 0) {
      const last = todos[todos.length - 1];
      const nextStart = Math.min(22 * 60 + 30, timeToMinutes(last.endTime));
      const nextEnd = Math.min(23 * 60 + 55, nextStart + 60);
      if (nextEnd > nextStart) {
        setStartTime(minutesToTime(nextStart));
        setEndTime(minutesToTime(nextEnd));
      }
    } else if (selectedDay === todayLocalStr()) {
      const rounded = Math.ceil(currentTimeMinutes() / 30) * 30;
      const startM = Math.min(22 * 60 + 30, rounded);
      setStartTime(minutesToTime(startM));
      setEndTime(minutesToTime(Math.min(23 * 60 + 55, startM + 60)));
    } else {
      setStartTime("09:00");
      setEndTime("10:00");
    }
  }, [todos.length, selectedDay]);

  const catColors = useMemo(() => {
    const m: Record<string, string> = {};
    categories.forEach((c) => {
      m[c.name] = c.color;
    });
    return m;
  }, [categories]);

  // Detect overlapping time blocks on the same day
  const overlappingIds = useMemo(() => {
    const ids = new Set<number>();
    for (let i = 0; i < todos.length; i++) {
      const aStart = timeToMinutes(todos[i].startTime);
      const aEnd = timeToMinutes(todos[i].endTime);
      for (let j = i + 1; j < todos.length; j++) {
        const bStart = timeToMinutes(todos[j].startTime);
        const bEnd = timeToMinutes(todos[j].endTime);
        if (bStart < aEnd && bEnd > aStart) {
          ids.add(todos[i].id);
          ids.add(todos[j].id);
        }
      }
    }
    return ids;
  }, [todos]);

  const stats = useMemo(() => {
    const total = todos.length;
    const completed = todos.filter((t) => t.isCompleted).length;
    const remaining = total - completed;
    const totalMins = todos.reduce((s, t) => s + t.durationMinutes, 0);
    const doneMins = todos
      .filter((t) => t.isCompleted)
      .reduce((s, t) => s + t.durationMinutes, 0);
    const rate = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { total, completed, remaining, totalMins, doneMins, rate };
  }, [todos]);

  const filtered = useMemo(() => {
    return todos.filter((t) => {
      if (filter === "remaining") return !t.isCompleted;
      if (filter === "completed") return t.isCompleted;
      return true;
    });
  }, [todos, filter]);

  const draftDuration = timeToMinutes(endTime) - timeToMinutes(startTime);
  const isToday = selectedDay === todayLocalStr();

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError("Enter a title for this to-do item.");
      return;
    }
    if (draftDuration <= 0) {
      setError("End time must be after start time.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onCreateTodo({
        title: title.trim(),
        notes: notes.trim() || undefined,
        todoDay: selectedDay,
        startTime,
        endTime,
        category,
        priority,
      });
      setTitle("");
      setNotes("");
      setShowNotes(false);
    } catch (err) {
      setError(String(err));
    } finally {
      setSaving(false);
    }
  };

  const openEdit = (t: DailyTodo) => {
    setEditing(t);
    setEditTitle(t.title);
    setEditNotes(t.notes);
    setEditStart(t.startTime);
    setEditEnd(t.endTime);
    setEditCat(t.category);
    setEditPri(t.priority);
    setEditError(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    if (!editTitle.trim()) {
      setEditError("Title is required.");
      return;
    }
    if (timeToMinutes(editEnd) <= timeToMinutes(editStart)) {
      setEditError("End time must be after start time.");
      return;
    }
    try {
      await onUpdateTodo({
        id: editing.id,
        title: editTitle.trim(),
        notes: editNotes.trim(),
        startTime: editStart,
        endTime: editEnd,
        category: editCat,
        priority: editPri,
      });
      setEditing(null);
    } catch (err) {
      setEditError(String(err));
    }
  };

  return (
    <div className="h-full overflow-y-auto px-6 py-6 space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h2 className="text-2xl font-extrabold tracking-tight">
              Daily To-Do · {formatDayHeading(selectedDay)}
            </h2>
            {!isToday && (
              <button
                onClick={() => onChangeDay(todayLocalStr())}
                className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-indigo-500/15 text-indigo-400 hover:bg-indigo-500/25 transition cursor-pointer"
              >
                Jump to Today
              </button>
            )}
          </div>
          <p className="text-sm mt-0.5" style={{ color: "var(--text-secondary)" }}>
            {formatFullDate(selectedDay)} · Plan your whole day with start &amp; end times
          </p>
        </div>

        <div className="app-elevated flex items-center rounded-xl p-1 gap-0.5">
          <button
            onClick={() => onChangeDay(shiftDay(selectedDay, -1))}
            className="p-1.5 rounded-lg hover:bg-slate-500/15 transition cursor-pointer"
            title="Previous day"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="relative flex items-center px-2">
            <Calendar className="w-3.5 h-3.5 mr-1.5 text-indigo-400" />
            <input
              type="date"
              value={selectedDay}
              onChange={(e) => e.target.value && onChangeDay(e.target.value)}
              className="bg-transparent text-xs font-semibold outline-none cursor-pointer tabular-nums"
            />
          </div>
          <button
            onClick={() => onChangeDay(shiftDay(selectedDay, 1))}
            className="p-1.5 rounded-lg hover:bg-slate-500/15 transition cursor-pointer"
            title="Next day"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="app-surface rounded-2xl p-4">
          <p className="text-xs font-medium" style={{ color: "var(--text-muted)" }}>
            Scheduled Blocks
          </p>
          <div className="flex items-baseline justify-between mt-1.5">
            <span className="text-2xl font-extrabold tabular-nums">
              {stats.total}
            </span>
            <ListChecks className="w-4 h-4 text-indigo-400" />
          </div>
        </div>

        <div className="app-surface rounded-2xl p-4">
          <p className="text-xs font-medium" style={{ color: "var(--text-muted)" }}>
            Completed
          </p>
          <div className="flex items-baseline justify-between mt-1.5">
            <span className="text-2xl font-extrabold tabular-nums text-emerald-400">
              {stats.completed}
              <span className="text-sm font-semibold ml-1" style={{ color: "var(--text-muted)" }}>
                / {stats.total}
              </span>
            </span>
            <span className="text-xs font-bold tabular-nums text-emerald-400">
              {stats.rate}%
            </span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-slate-500/15 mt-2 overflow-hidden">
            <div
              className="h-full rounded-full bg-emerald-400 transition-all duration-300"
              style={{ width: `${stats.rate}%` }}
            />
          </div>
        </div>

        <div className="app-surface rounded-2xl p-4">
          <p className="text-xs font-medium" style={{ color: "var(--text-muted)" }}>
            Total Planned Day
          </p>
          <div className="flex items-baseline justify-between mt-1.5">
            <span className="text-2xl font-extrabold tabular-nums">
              {formatDurationMinutes(stats.totalMins)}
            </span>
            <Clock className="w-4 h-4 text-sky-400" />
          </div>
        </div>

        <div className="app-surface rounded-2xl p-4">
          <p className="text-xs font-medium" style={{ color: "var(--text-muted)" }}>
            Time Remaining
          </p>
          <div className="flex items-baseline justify-between mt-1.5">
            <span className="text-2xl font-extrabold tabular-nums text-amber-400">
              {formatDurationMinutes(Math.max(0, stats.totalMins - stats.doneMins))}
            </span>
            {overlappingIds.size > 0 && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-400">
                <AlertTriangle className="w-3.5 h-3.5" />
                Overlap
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Quick Add Whole-Day To-Do Card */}
      <form
        onSubmit={handleAdd}
        className="app-surface rounded-2xl p-4 space-y-3 border border-indigo-500/25"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-indigo-400 flex items-center gap-1.5">
            <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />
            Add Whole-Day To-Do Block
          </span>
          <span
            className={`text-xs font-semibold tabular-nums ${
              draftDuration > 0 ? "text-emerald-400" : "text-rose-400"
            }`}
          >
            {draftDuration > 0
              ? `Duration: ${formatDurationMinutes(draftDuration)}`
              : "End time must be after start"}
          </span>
        </div>

        {error && (
          <div className="px-3 py-2 rounded-xl text-xs font-medium bg-rose-500/15 border border-rose-500/30 text-rose-400">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5">
          <div className="lg:col-span-4">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Morning standup, Code feature..."
              className="app-input w-full px-3.5 py-2.5 rounded-xl text-sm font-medium"
            />
          </div>

          <div className="lg:col-span-2 flex items-center gap-1.5">
            <span className="text-[10px] font-bold uppercase shrink-0" style={{ color: "var(--text-muted)" }}>
              From
            </span>
            <input
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="app-input w-full px-2.5 py-2.5 rounded-xl text-xs font-bold tabular-nums"
            />
          </div>

          <div className="lg:col-span-2 flex items-center gap-1.5">
            <span className="text-[10px] font-bold uppercase shrink-0" style={{ color: "var(--text-muted)" }}>
              To
            </span>
            <input
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="app-input w-full px-2.5 py-2.5 rounded-xl text-xs font-bold tabular-nums"
            />
          </div>

          <div className="lg:col-span-2 flex items-center gap-1.5">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="app-input w-full px-2.5 py-2.5 rounded-xl text-xs font-semibold"
            >
              {categories.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2 flex items-center gap-1.5">
            <button
              type="submit"
              disabled={saving}
              className="w-full h-full flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 transition shadow-md shadow-indigo-600/20 cursor-pointer"
            >
              <Plus className="w-4 h-4" strokeWidth={2.5} />
              Add To-Do
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {PRIORITIES.map((p) => {
              const active = priority === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPriority(p.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                    active
                      ? "bg-indigo-500/25 text-indigo-300 border border-indigo-500/40"
                      : "bg-slate-500/10 hover:bg-slate-500/20 border border-transparent"
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setShowNotes((v) => !v)}
              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-indigo-400 hover:bg-indigo-500/10 transition cursor-pointer"
            >
              {showNotes ? "Hide Notes" : "+ Notes"}
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            {[
              { label: "30m", mins: 30 },
              { label: "1h", mins: 60 },
              { label: "1h 30m", mins: 90 },
              { label: "2h", mins: 120 },
            ].map((chip) => (
              <button
                key={chip.label}
                type="button"
                onClick={() =>
                  setEndTime(
                    minutesToTime(
                      Math.min(23 * 60 + 59, timeToMinutes(startTime) + chip.mins)
                    )
                  )
                }
                className="px-2 py-1 rounded-lg text-[10px] font-bold bg-slate-500/12 hover:bg-slate-500/22 transition cursor-pointer"
              >
                +{chip.label}
              </button>
            ))}
          </div>
        </div>

        {showNotes && (
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional checklist or notes for this time block..."
            className="app-input w-full px-3.5 py-2 rounded-xl text-xs"
          />
        )}
      </form>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {[
            { id: "all", label: "All", count: stats.total },
            { id: "remaining", label: "Remaining", count: stats.remaining },
            { id: "completed", label: "Completed", count: stats.completed },
          ].map((f) => {
            const active = filter === f.id;
            return (
              <button
                key={f.id}
                onClick={() => setFilter(f.id as typeof filter)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                  active
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-500/12 hover:bg-slate-500/20"
                }`}
                style={active ? undefined : { color: "var(--text-secondary)" }}
              >
                <span>{f.label}</span>
                <span
                  className={`px-1.5 rounded-md text-[10px] font-bold tabular-nums ${
                    active ? "bg-white/20 text-white" : "bg-slate-500/20"
                  }`}
                >
                  {f.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Whole-Day Chronological Timeline List */}
      {filtered.length === 0 ? (
        <div className="app-surface rounded-3xl p-12 text-center space-y-3">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-indigo-500/12 text-indigo-400 flex items-center justify-center">
            <ListChecks className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold">
            {todos.length === 0
              ? `No whole-day to-dos for ${formatDayHeading(selectedDay)}`
              : "No to-dos match this filter"}
          </h3>
          <p className="text-xs max-w-sm mx-auto" style={{ color: "var(--text-muted)" }}>
            Use the quick bar above to map out your whole day with start and end
            times. Click the play icon on any item to launch a live countdown timer
            with 10-minute alerts.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5 pb-10">
          {filtered.map((todo) => {
            const catColor = catColors[todo.category] || "#6366f1";
            const pMeta = priorityMeta(todo.priority);
            const sM = timeToMinutes(todo.startTime);
            const eM = timeToMinutes(todo.endTime);
            const isNow = isToday && !todo.isCompleted && nowMins >= sM && nowMins < eM;
            const isPassed = isToday && !todo.isCompleted && nowMins >= eM;
            const isOverlap = overlappingIds.has(todo.id);

            return (
              <div
                key={todo.id}
                className={`app-surface rounded-2xl p-4 border transition flex flex-wrap items-center gap-4 ${
                  isNow
                    ? "border-emerald-500/50 bg-gradient-to-r from-emerald-500/10 to-transparent"
                    : todo.isCompleted
                    ? "opacity-75"
                    : isOverlap
                    ? "border-amber-500/40"
                    : "hover:border-indigo-500/30"
                }`}
              >
                {/* Time Slot Column */}
                <div className="w-[104px] shrink-0 text-right pr-3 border-r" style={{ borderColor: "var(--border-subtle)" }}>
                  <p
                    className={`text-xs font-extrabold tabular-nums ${
                      isNow ? "text-emerald-400" : ""
                    }`}
                  >
                    {formatTime12h(todo.startTime)}
                  </p>
                  <p
                    className="text-[11px] tabular-nums"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {formatTime12h(todo.endTime)}
                  </p>
                  <span className="inline-block mt-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-500/15 tabular-nums">
                    {formatDurationMinutes(todo.durationMinutes)}
                  </span>
                </div>

                {/* Done Checkbox */}
                <button
                  onClick={() => onToggleTodo(todo.id)}
                  title={todo.isCompleted ? "Mark incomplete" : "Mark completed"}
                  className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition cursor-pointer ${
                    todo.isCompleted
                      ? "bg-emerald-500 text-white"
                      : "border-2 border-slate-500/40 hover:border-emerald-400"
                  }`}
                >
                  {todo.isCompleted && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
                </button>

                {/* Content */}
                <div className="flex-1 min-w-[180px]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`text-sm font-bold ${
                        todo.isCompleted ? "line-through opacity-60" : ""
                      }`}
                    >
                      {todo.title}
                    </span>
                    {isNow && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-400">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                        Happening Now
                      </span>
                    )}
                    {isPassed && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/15 text-rose-400">
                        Past Slot
                      </span>
                    )}
                    {isOverlap && !todo.isCompleted && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-400">
                        <AlertTriangle className="w-3 h-3" />
                        Overlap
                      </span>
                    )}
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${pMeta.cls}`}
                    >
                      {pMeta.label}
                    </span>
                  </div>

                  {todo.notes && (
                    <p
                      className="text-xs mt-1 line-clamp-2"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {todo.notes}
                    </p>
                  )}

                  <div
                    className="flex flex-wrap items-center gap-3 mt-1.5 text-[11px]"
                    style={{ color: "var(--text-muted)" }}
                  >
                    <span className="flex items-center gap-1.5 font-medium">
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ background: catColor }}
                      />
                      {todo.category}
                    </span>
                    {todo.linkedTaskId && (
                      <span className="text-indigo-400 font-semibold">
                        Linked to Timer
                      </span>
                    )}
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-1.5 shrink-0">
                  {!todo.isCompleted && (
                    <button
                      onClick={() => onStartTimerFromTodo(todo.id)}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-500/18 text-emerald-400 hover:bg-emerald-500/28 transition cursor-pointer"
                      title="Start live countdown timer for this block"
                    >
                      <Play className="w-3.5 h-3.5" />
                      {todo.linkedTaskId ? "Resume Timer" : "Start Timer"}
                    </button>
                  )}

                  <button
                    onClick={() => openEdit(todo)}
                    className="p-2 rounded-xl bg-slate-500/12 hover:bg-slate-500/22 transition cursor-pointer"
                    title="Edit to-do"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>

                  <button
                    onClick={() => onDeleteTodo(todo.id)}
                    className="p-2 rounded-xl bg-rose-500/10 text-rose-400 hover:bg-rose-500/22 transition cursor-pointer"
                    title="Delete to-do"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Edit Modal */}
      {editing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditing(null);
          }}
        >
          <form
            onSubmit={handleSaveEdit}
            className="app-surface animate-in w-full max-w-md rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-indigo-400" />
                Edit To-Do Block
              </h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-1.5 rounded-lg hover:bg-slate-500/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {editError && (
              <div className="px-3 py-2 rounded-xl text-xs bg-rose-500/15 border border-rose-500/30 text-rose-400">
                {editError}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold mb-1" style={{ color: "var(--text-secondary)" }}>
                Title
              </label>
              <input
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="app-input w-full px-3 py-2 rounded-xl text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1" style={{ color: "var(--text-secondary)" }}>
                  Start Time
                </label>
                <input
                  type="time"
                  value={editStart}
                  onChange={(e) => setEditStart(e.target.value)}
                  className="app-input w-full px-3 py-2 rounded-xl text-sm font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1" style={{ color: "var(--text-secondary)" }}>
                  End Time
                </label>
                <input
                  type="time"
                  value={editEnd}
                  onChange={(e) => setEditEnd(e.target.value)}
                  className="app-input w-full px-3 py-2 rounded-xl text-sm font-bold tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1" style={{ color: "var(--text-secondary)" }}>
                  Category
                </label>
                <select
                  value={editCat}
                  onChange={(e) => setEditCat(e.target.value)}
                  className="app-input w-full px-3 py-2 rounded-xl text-xs font-semibold"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1" style={{ color: "var(--text-secondary)" }}>
                  Priority
                </label>
                <select
                  value={editPri}
                  onChange={(e) => setEditPri(e.target.value as TaskPriority)}
                  className="app-input w-full px-3 py-2 rounded-xl text-xs font-semibold"
                >
                  {PRIORITIES.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1" style={{ color: "var(--text-secondary)" }}>
                Notes
              </label>
              <textarea
                rows={2}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                className="app-input w-full px-3 py-2 rounded-xl text-xs resize-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-500/15 hover:bg-slate-500/25 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-500 cursor-pointer"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

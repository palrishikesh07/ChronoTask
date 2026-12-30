import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Edit3,
  ListChecks,
  Play,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import type {
  Category,
  CopyTodosResult,
  CreateTodoInput,
  DailyTodo,
  TaskPriority,
  UpdateTodoInput,
} from "../types";
import { CopyTodosModal } from "./CopyTodosModal";
import { TimeSelect12h } from "./TimeSelect12h";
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
  onTodosCopied: (result: CopyTodosResult, sourceDay: string, targetDay: string) => void;
  onMarkAllCompleted: (completed: boolean) => Promise<void>;
  onClearCompleted: () => Promise<void>;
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
  onTodosCopied,
  onMarkAllCompleted,
  onClearCompleted,
}: TodoViewProps) {
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [startTime, setStartTime] = useState(() =>
    minutesToTime(currentTimeMinutes())
  );
  const [endTime, setEndTime] = useState(() =>
    minutesToTime(Math.min(23 * 60 + 59, currentTimeMinutes() + 60))
  );
  const [category, setCategory] = useState(categories[0]?.name || "Work");
  const [priority, setPriority] = useState<TaskPriority>("medium");
  const [showNotes, setShowNotes] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState<"all" | "remaining" | "completed">("all");
  const [search, setSearch] = useState("");
  const [copyModalOpen, setCopyModalOpen] = useState(false);
  const [copyBanner, setCopyBanner] = useState<string | null>(null);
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

  // Smart default start/end time:
  // - If tasks exist on this day, follow the latest task's end time.
  // - Otherwise, if Today, default to the exact current local time (+1h end).
  // - Otherwise (empty past/future day), default to 09:00 AM – 10:00 AM.
  useEffect(() => {
    if (todos.length > 0) {
      const latestEnd = Math.max(
        ...todos.map((t) => timeToMinutes(t.endTime))
      );
      const nextStart = latestEnd >= 23 * 60 + 58 ? 23 * 60 : latestEnd;
      const nextEnd = Math.min(23 * 60 + 59, nextStart + 60);
      if (nextEnd > nextStart) {
        setStartTime(minutesToTime(nextStart));
        setEndTime(minutesToTime(nextEnd));
      }
    } else if (selectedDay === todayLocalStr()) {
      const nowM = currentTimeMinutes();
      const startM = nowM >= 23 * 60 + 58 ? 23 * 60 : nowM;
      setStartTime(minutesToTime(startM));
      setEndTime(minutesToTime(Math.min(23 * 60 + 59, startM + 60)));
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
    const q = search.trim().toLowerCase();
    return todos.filter((t) => {
      if (filter === "remaining" && t.isCompleted) return false;
      if (filter === "completed" && !t.isCompleted) return false;
      if (
        q &&
        !t.title.toLowerCase().includes(q) &&
        !t.notes.toLowerCase().includes(q) &&
        !t.category.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [todos, filter, search]);

  useEffect(() => {
    if (!editing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setEditing(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editing]);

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
      const createdEnd = endTime;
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
      // Immediately chain next block to follow the newly created task's end time
      const nextStartM = timeToMinutes(createdEnd);
      const clampedStart = nextStartM >= 23 * 60 + 58 ? 23 * 60 : nextStartM;
      setStartTime(minutesToTime(clampedStart));
      setEndTime(minutesToTime(Math.min(23 * 60 + 59, clampedStart + 60)));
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
                className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-amber-500/15 text-[var(--accent-ink)] hover:bg-amber-500/25 transition cursor-pointer"
              >
                Jump to Today
              </button>
            )}
          </div>
          <p className="text-sm mt-0.5" style={{ color: "var(--text-secondary)" }}>
            {formatFullDate(selectedDay)} · Plan your whole day with start &amp; end times
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setCopyModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-extrabold btn-brand active:scale-[0.98] transition shadow-md shadow-amber-500/30 cursor-pointer"
          >
            <Copy className="w-4 h-4" strokeWidth={2.3} />
            Copy from Day
          </button>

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
        </div>
      </div>

      {/* Inline Success Banner after Copy from Day */}
      {copyBanner && (
        <div
          role="status"
          className="animate-in rounded-2xl px-4 py-3 border border-emerald-500/45 bg-emerald-500/15 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 text-xs font-bold text-emerald-500">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{copyBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setCopyBanner(null)}
            className="p-1 rounded-lg hover:bg-emerald-500/20 cursor-pointer"
            title="Dismiss"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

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
            <ListChecks className="w-4 h-4 text-[var(--accent-ink)]" />
          </div>
        </div>

        <div className="app-surface rounded-2xl p-4">
          <p className="text-xs font-medium" style={{ color: "var(--text-muted)" }}>
            Completed
          </p>
          <div className="flex items-baseline justify-between mt-1.5">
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
          <div className="w-full h-1.5 rounded-full bg-stone-500/15 mt-2 overflow-hidden">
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
              {Math.floor(stats.totalMins / 60)}h {stats.totalMins % 60}m
            </span>
            <Clock className="w-4 h-4 text-emerald-500" />
          </div>
          <p className="text-[11px] font-semibold tabular-nums mt-1" style={{ color: "var(--text-secondary)" }}>
            {stats.totalMins} min total
          </p>
        </div>

        <div className="app-surface rounded-2xl p-4">
          <p className="text-xs font-medium" style={{ color: "var(--text-muted)" }}>
            Time Remaining
          </p>
          {(() => {
            const remMins = Math.max(0, stats.totalMins - stats.doneMins);
            return (
              <>
                <div className="flex items-baseline justify-between mt-1.5">
                  <span className="text-2xl font-extrabold tabular-nums text-[var(--accent-ink)]">
                    {Math.floor(remMins / 60)}h {remMins % 60}m
                  </span>
                  {overlappingIds.size > 0 && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[var(--accent-ink)]">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Overlap
                    </span>
                  )}
                </div>
                <p className="text-[11px] font-semibold tabular-nums mt-1" style={{ color: "var(--text-secondary)" }}>
                  {remMins} min remaining
                </p>
              </>
            );
          })()}
        </div>
      </div>

      {/* Quick Add Whole-Day To-Do Card */}
      <form
        onSubmit={handleAdd}
        className="app-surface rounded-2xl p-4 space-y-3 border border-amber-500/30"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-[var(--accent-ink)] flex items-center gap-1.5">
            <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />
            Add Whole-Day To-Do Block
          </span>
          <span
            className={`text-xs font-semibold tabular-nums ${
              draftDuration > 0 ? "text-emerald-500" : "text-rose-500"
            }`}
          >
            {draftDuration > 0
              ? `Duration: ${Math.floor(draftDuration / 60)}h ${draftDuration % 60}m (${draftDuration} min)`
              : "End time must be after start"}
          </span>
        </div>

        {error && (
          <div className="px-3 py-2 rounded-xl text-xs font-medium bg-rose-500/15 border border-rose-500/30 text-rose-500">
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[220px] flex flex-col gap-1">
            <span
              className="text-[10px] font-bold uppercase tracking-wider"
              style={{ color: "var(--text-muted)" }}
            >
              To-Do Title
            </span>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Morning standup, Code feature..."
              className="app-input w-full px-3.5 py-2.5 rounded-xl text-sm font-medium"
            />
          </div>

          <div className="shrink-0">
            <TimeSelect12h
              label="From Time"
              value={startTime}
              onChange={(nextStart) => {
                setStartTime(nextStart);
                // Keep end time strictly after start if start moves past end
                const sM = timeToMinutes(nextStart);
                if (timeToMinutes(endTime) <= sM) {
                  setEndTime(minutesToTime(Math.min(23 * 60 + 59, sM + 60)));
                }
              }}
            />
          </div>

          <div className="shrink-0">
            <TimeSelect12h
              label="To Time"
              value={endTime}
              onChange={setEndTime}
            />
          </div>

          <div className="w-[138px] shrink-0 flex flex-col gap-1">
            <span
              className="text-[10px] font-bold uppercase tracking-wider"
              style={{ color: "var(--text-muted)" }}
            >
              Category
            </span>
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

          <div className="shrink-0">
            <button
              type="submit"
              disabled={saving}
              className="flex items-center justify-center gap-1.5 py-2.5 px-5 rounded-xl text-xs font-bold btn-brand disabled:opacity-60 transition shadow-md shadow-amber-500/20 cursor-pointer"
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
                      ? "bg-amber-500/25 text-[var(--accent-ink)] border border-amber-500/45"
                      : "bg-stone-500/10 hover:bg-stone-500/20 border border-transparent"
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setShowNotes((v) => !v)}
              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-[var(--accent-ink)] hover:bg-amber-500/10 transition cursor-pointer"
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
                className="px-2 py-1 rounded-lg text-[10px] font-bold bg-stone-500/12 hover:bg-stone-500/22 transition cursor-pointer"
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

      {/* Visual 24-Hour Day Coverage Bar */}
      {todos.length > 0 && (
        <div className="app-surface rounded-2xl px-4 py-3 space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-bold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
              Day Timeline Coverage
            </span>
            <span className="tabular-nums font-semibold" style={{ color: "var(--text-secondary)" }}>
              {formatTime12h(todos[0].startTime)} → {formatTime12h(todos[todos.length - 1].endTime)}
            </span>
          </div>
          <div className="relative h-5 rounded-lg bg-stone-500/12 overflow-hidden">
            {todos.map((t) => {
              const leftPct = (timeToMinutes(t.startTime) / 1440) * 100;
              const widthPct = Math.max(0.8, (t.durationMinutes / 1440) * 100);
              const color = catColors[t.category] || "#f59e0b";
              return (
                <div
                  key={t.id}
                  onClick={() => openEdit(t)}
                  title={`${t.title} (${formatTime12h(t.startTime)} – ${formatTime12h(t.endTime)})`}
                  className={`absolute top-1 bottom-1 rounded-md cursor-pointer transition hover:brightness-125 ${
                    t.isCompleted ? "opacity-45" : "opacity-95"
                  }`}
                  style={{
                    left: `${leftPct}%`,
                    width: `${widthPct}%`,
                    background: color,
                  }}
                />
              );
            })}
            {isToday && (
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.9)]"
                style={{ left: `${(nowMins / 1440) * 100}%` }}
                title="Current time"
              />
            )}
          </div>
          <div className="flex justify-between text-[10px] tabular-nums" style={{ color: "var(--text-muted)" }}>
            <span>12 AM</span>
            <span>6 AM</span>
            <span>12 PM</span>
            <span>6 PM</span>
            <span>12 AM</span>
          </div>
        </div>
      )}

      {/* Filter Tabs, Search & Bulk Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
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
                    ? "bg-amber-400 text-[#18130c] font-bold"
                    : "bg-stone-500/12 hover:bg-stone-500/20"
                }`}
                style={active ? undefined : { color: "var(--text-secondary)" }}
              >
                <span>{f.label}</span>
                <span
                  className={`px-1.5 rounded-md text-[10px] font-bold tabular-nums ${
                    active ? "bg-white/20 text-white" : "bg-stone-500/20"
                  }`}
                >
                  {f.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {todos.length > 0 && (
            <>
              <div className="relative">
                <Search
                  className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2"
                  style={{ color: "var(--text-muted)" }}
                />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter to-dos..."
                  className="app-input pl-8 pr-3 py-1.5 rounded-xl text-xs w-40"
                />
              </div>
              {stats.remaining > 0 && (
                <button
                  type="button"
                  onClick={() => onMarkAllCompleted(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold bg-emerald-500/12 text-emerald-500 hover:bg-emerald-500/22 transition cursor-pointer"
                  title="Mark all today's to-dos completed"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  All Done
                </button>
              )}
              {stats.completed > 0 && (
                <button
                  type="button"
                  onClick={() => onClearCompleted()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold bg-rose-500/10 text-rose-500 hover:bg-rose-500/20 transition cursor-pointer"
                  title="Remove completed to-dos for this day"
                >
                  <Trash2 className="w-3 h-3" />
                  Clear Done
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Whole-Day Chronological Timeline List */}
      {filtered.length === 0 ? (
        <div className="app-surface rounded-3xl p-12 text-center space-y-3">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-500/12 text-[var(--accent-ink)] flex items-center justify-center">
            <ListChecks className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold">
            {todos.length === 0
              ? `No whole-day to-dos for ${formatDayHeading(selectedDay)}`
              : "No to-dos match this filter"}
          </h3>
          <p className="text-xs max-w-sm mx-auto" style={{ color: "var(--text-muted)" }}>
            Use the quick bar above to map out your whole day with start and end
            times — or copy a previous day&apos;s schedule in one click.
          </p>
          {todos.length === 0 && (
            <button
              type="button"
              onClick={() => setCopyModalOpen(true)}
              className="mt-1 inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold btn-brand transition shadow-md shadow-amber-500/25 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              Copy from Previous Day
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2.5 pb-10">
          {filtered.map((todo) => {
            const catColor = catColors[todo.category] || "#f59e0b";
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
                    : "hover:border-amber-500/35"
                }`}
              >
                {/* Time Slot Column */}
                <div className="w-[104px] shrink-0 text-right pr-3 border-r" style={{ borderColor: "var(--border-subtle)" }}>
                  <p
                    className={`text-xs font-extrabold tabular-nums ${
                      isNow ? "text-emerald-500" : ""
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
                  <span className="inline-block mt-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-stone-500/15 tabular-nums">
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
                      : "border-2 border-stone-500/40 hover:border-emerald-400"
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
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-500">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                        Happening Now
                      </span>
                    )}
                    {isPassed && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/15 text-rose-500">
                        Past Slot
                      </span>
                    )}
                    {isOverlap && !todo.isCompleted && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-[var(--accent-ink)]">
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
                      <span className="text-[var(--accent-ink)] font-semibold">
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
                      className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-500/18 text-emerald-500 hover:bg-emerald-500/28 transition cursor-pointer"
                      title="Start live countdown timer for this block"
                    >
                      <Play className="w-3.5 h-3.5" />
                      {todo.linkedTaskId ? "Resume Timer" : "Start Timer"}
                    </button>
                  )}

                  <button
                    onClick={() => openEdit(todo)}
                    className="p-2 rounded-xl bg-stone-500/12 hover:bg-stone-500/22 transition cursor-pointer"
                    title="Edit to-do"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>

                  <button
                    onClick={() => onDeleteTodo(todo.id)}
                    className="p-2 rounded-xl bg-rose-500/10 text-rose-500 hover:bg-rose-500/22 transition cursor-pointer"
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

      <CopyTodosModal
        open={copyModalOpen}
        onClose={() => setCopyModalOpen(false)}
        onCopied={(result, sourceDay, targetDay) => {
          const replaceNote =
            result.overwrittenCount > 0
              ? ` (${result.overwrittenCount} overlapping replaced)`
              : "";
          setCopyBanner(
            `Successfully copied ${result.copiedCount} to-do${
              result.copiedCount === 1 ? "" : "s"
            } from ${sourceDay} to Today${replaceNote}. All copied items are uncompleted.`
          );
          onTodosCopied(result, sourceDay, targetDay);
        }}
      />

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
                <CheckCircle2 className="w-4 h-4 text-[var(--accent-ink)]" />
                Edit To-Do Block
              </h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-1.5 rounded-lg hover:bg-stone-500/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {editError && (
              <div className="px-3 py-2 rounded-xl text-xs bg-rose-500/15 border border-rose-500/30 text-rose-500">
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <TimeSelect12h
                label="Start Time"
                value={editStart}
                onChange={(nextStart) => {
                  setEditStart(nextStart);
                  const sM = timeToMinutes(nextStart);
                  if (timeToMinutes(editEnd) <= sM) {
                    setEditEnd(minutesToTime(Math.min(23 * 60 + 59, sM + 60)));
                  }
                }}
              />
              <TimeSelect12h
                label="End Time"
                value={editEnd}
                onChange={setEditEnd}
              />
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
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-stone-500/15 hover:bg-stone-500/25 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl text-xs font-bold btn-brand cursor-pointer"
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

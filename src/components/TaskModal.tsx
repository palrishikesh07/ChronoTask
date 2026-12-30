import { useEffect, useState } from "react";
import {
  Bell,
  Clock,
  Play,
  Volume2,
  X,
} from "lucide-react";
import type {
  AppSettings,
  Category,
  CreateTaskInput,
  Task,
  TaskPriority,
  UpdateTaskInput,
} from "../types";
import { formatDurationMinutes } from "../utils/format";

interface TaskModalProps {
  open: boolean;
  onClose: () => void;
  selectedDay: string;
  categories: Category[];
  settings: AppSettings;
  editingTask: Task | null;
  onCreate: (input: CreateTaskInput) => Promise<void>;
  onUpdate: (input: UpdateTaskInput) => Promise<void>;
}

const PRESETS = [
  { label: "15m", h: 0, m: 15 },
  { label: "25m", h: 0, m: 25 },
  { label: "30m", h: 0, m: 30 },
  { label: "45m", h: 0, m: 45 },
  { label: "1h", h: 1, m: 0 },
  { label: "1h 30m", h: 1, m: 30 },
  { label: "2h", h: 2, m: 0 },
  { label: "3h", h: 3, m: 0 },
];

const PRIORITIES: { id: TaskPriority; label: string; color: string }[] = [
  { id: "low", label: "Low", color: "text-stone-500 border-stone-500/30" },
  { id: "medium", label: "Medium", color: "text-[var(--accent-ink)] border-amber-500/45" },
  { id: "high", label: "High", color: "text-[var(--accent-ink)] border-amber-500/40" },
  { id: "urgent", label: "Urgent", color: "text-rose-500 border-rose-500/40" },
];

export function TaskModal({
  open,
  onClose,
  selectedDay,
  categories,
  settings,
  editingTask,
  onCreate,
  onUpdate,
}: TaskModalProps) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("Work");
  const [priority, setPriority] = useState<TaskPriority>("medium");
  const [taskDay, setTaskDay] = useState(selectedDay);
  const [hours, setHours] = useState(settings.defaultHours);
  const [minutes, setMinutes] = useState(settings.defaultMinutes);
  const [warnBefore, setWarnBefore] = useState(settings.warningMinutesDefault);
  const [autoStart, setAutoStart] = useState(settings.autoStartOnCreate);
  const [soundEnabled, setSoundEnabled] = useState(settings.soundEnabled);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingTask) {
      setTitle(editingTask.title);
      setDescription(editingTask.description);
      setCategory(editingTask.category);
      setPriority(editingTask.priority);
      setTaskDay(editingTask.taskDay);
      setHours(Math.floor(editingTask.durationMinutes / 60));
      setMinutes(editingTask.durationMinutes % 60);
      setWarnBefore(editingTask.warnBeforeMinutes);
      setAutoStart(false);
      setSoundEnabled(editingTask.soundEnabled);
    } else {
      setTitle("");
      setDescription("");
      setCategory(categories[0]?.name || "Work");
      setPriority("medium");
      setTaskDay(selectedDay);
      setHours(settings.defaultHours);
      setMinutes(settings.defaultMinutes);
      setWarnBefore(settings.warningMinutesDefault);
      setAutoStart(settings.autoStartOnCreate);
      setSoundEnabled(settings.soundEnabled);
    }
  }, [open, editingTask, selectedDay, settings, categories]);

  if (!open) return null;

  const totalMinutes = Math.max(0, hours * 60 + minutes);
  const finishPreview = new Date(Date.now() + totalMinutes * 60_000);
  const warnPreview =
    warnBefore > 0 && totalMinutes > warnBefore
      ? new Date(Date.now() + (totalMinutes - warnBefore) * 60_000)
      : null;

  const fmtTime = (dt: Date) =>
    dt.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError("Please enter a task title.");
      return;
    }
    if (totalMinutes <= 0) {
      setError("Please set a timer duration of at least 1 minute.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (editingTask) {
        await onUpdate({
          id: editingTask.id,
          title: title.trim(),
          description: description.trim(),
          category,
          priority,
          taskDay,
          hours,
          minutes,
          warnBeforeMinutes: warnBefore,
          soundEnabled,
        });
      } else {
        await onCreate({
          title: title.trim(),
          description: description.trim(),
          category,
          priority,
          taskDay,
          hours,
          minutes,
          warnBeforeMinutes: warnBefore,
          autoStart,
          soundEnabled,
        });
      }
      onClose();
    } catch (err) {
      setError(String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="app-surface animate-in w-full max-w-xl rounded-2xl overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header */}
        <div
          className="px-6 py-4 flex items-center justify-between border-b"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-amber-500/15 text-[var(--accent-ink)] flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold">
                {editingTask ? "Edit Task & Timer" : "Create Task with Timer"}
              </h2>
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                Stored day-wise in local SQLite ({taskDay})
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-stone-500/15 transition cursor-pointer"
            style={{ color: "var(--text-secondary)" }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form */}
        <form
          onSubmit={handleSubmit}
          className="p-6 space-y-5 overflow-y-auto flex-1"
        >
          {error && (
            <div className="px-3.5 py-2.5 rounded-xl text-xs font-medium bg-rose-500/15 border border-rose-500/30 text-rose-500">
              {error}
            </div>
          )}

          {/* Title & Description */}
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold mb-1.5" style={{ color: "var(--text-secondary)" }}>
                Task Title *
              </label>
              <input
                autoFocus
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Build Q1 Analytics Report"
                className="app-input w-full px-3.5 py-2.5 rounded-xl text-sm font-medium"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1.5" style={{ color: "var(--text-secondary)" }}>
                Notes (optional)
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Key deliverables, links, or checklist notes..."
                className="app-input w-full px-3.5 py-2 rounded-xl text-sm resize-none"
              />
            </div>
          </div>

          {/* Timing from Hours & Minutes */}
          <div className="app-elevated rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[var(--accent-ink)]">
                Timer Duration (Hours &amp; Minutes)
              </span>
              <span className="text-xs font-semibold tabular-nums" style={{ color: "var(--text-secondary)" }}>
                Total: {formatDurationMinutes(totalMinutes)}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium mb-1" style={{ color: "var(--text-muted)" }}>
                  Hours
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setHours((h) => Math.max(0, h - 1))}
                    className="w-9 h-10 rounded-lg bg-stone-500/15 hover:bg-stone-500/25 font-bold cursor-pointer"
                  >
                    −
                  </button>
                  <input
                    type="number"
                    min={0}
                    max={72}
                    value={hours}
                    onChange={(e) =>
                      setHours(Math.max(0, Math.min(72, Number(e.target.value) || 0)))
                    }
                    className="app-input flex-1 h-10 rounded-lg text-center text-lg font-bold tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() => setHours((h) => Math.min(72, h + 1))}
                    className="w-9 h-10 rounded-lg bg-stone-500/15 hover:bg-stone-500/25 font-bold cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium mb-1" style={{ color: "var(--text-muted)" }}>
                  Minutes
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setMinutes((m) => Math.max(0, m - 5))}
                    className="w-9 h-10 rounded-lg bg-stone-500/15 hover:bg-stone-500/25 font-bold cursor-pointer"
                  >
                    −
                  </button>
                  <input
                    type="number"
                    min={0}
                    max={59}
                    value={minutes}
                    onChange={(e) =>
                      setMinutes(Math.max(0, Math.min(59, Number(e.target.value) || 0)))
                    }
                    className="app-input flex-1 h-10 rounded-lg text-center text-lg font-bold tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() => setMinutes((m) => Math.min(59, m + 5))}
                    className="w-9 h-10 rounded-lg bg-stone-500/15 hover:bg-stone-500/25 font-bold cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>

            {/* Quick Presets */}
            <div className="flex flex-wrap gap-1.5 pt-1">
              {PRESETS.map((p) => {
                const active = hours === p.h && minutes === p.m;
                return (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => {
                      setHours(p.h);
                      setMinutes(p.m);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      active
                        ? "bg-amber-400 text-[#18130c] font-bold"
                        : "bg-stone-500/12 hover:bg-stone-500/22"
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>

            {/* Live alert preview */}
            {totalMinutes > 0 && (
              <div
                className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-2 border-t text-[11px]"
                style={{
                  borderColor: "var(--border-subtle)",
                  color: "var(--text-secondary)",
                }}
              >
                <span className="flex items-center gap-1.5">
                  <Bell className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
                  {warnPreview ? (
                    <>
                      {warnBefore}m warning at{" "}
                      <strong className="text-[var(--accent-ink)] tabular-nums">
                        {fmtTime(warnPreview)}
                      </strong>
                    </>
                  ) : warnBefore === 0 ? (
                    "Pre-warning disabled"
                  ) : (
                    `Duration ≤ ${warnBefore}m (completion alarm only)`
                  )}
                </span>
                <span className="flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-emerald-500" />
                  Completes at{" "}
                  <strong className="text-emerald-500 tabular-nums">
                    {fmtTime(finishPreview)}
                  </strong>
                </span>
              </div>
            )}
          </div>

          {/* Day, Warning Minutes, Priority */}
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1.5" style={{ color: "var(--text-secondary)" }}>
                Day Bucket
              </label>
              <input
                type="date"
                value={taskDay}
                onChange={(e) => setTaskDay(e.target.value)}
                className="app-input w-full px-3 py-2 rounded-xl text-xs font-medium"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1.5" style={{ color: "var(--text-secondary)" }}>
                Warn Before (min)
              </label>
              <input
                type="number"
                min={0}
                max={120}
                value={warnBefore}
                onChange={(e) =>
                  setWarnBefore(Math.max(0, Math.min(120, Number(e.target.value) || 0)))
                }
                className="app-input w-full px-3 py-2 rounded-xl text-xs font-semibold tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1.5" style={{ color: "var(--text-secondary)" }}>
                Priority
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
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

          {/* Category */}
          <div>
            <label className="block text-xs font-semibold mb-2" style={{ color: "var(--text-secondary)" }}>
              Category
            </label>
            <div className="flex flex-wrap gap-2">
              {categories.map((cat) => {
                const active = category === cat.name;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategory(cat.name)}
                    className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                      active
                        ? "border-amber-500 bg-amber-500/15 text-[var(--accent-ink)]"
                        : "border-transparent bg-stone-500/12 hover:bg-stone-500/20"
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ background: cat.color }}
                    />
                    {cat.name}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Toggles */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {!editingTask && (
              <label className="app-elevated flex items-center gap-3 p-3 rounded-xl cursor-pointer hover:border-amber-500/45 transition">
                <input
                  type="checkbox"
                  checked={autoStart}
                  onChange={(e) => setAutoStart(e.target.checked)}
                  className="w-4 h-4 accent-amber-500"
                />
                <div className="min-w-0">
                  <p className="text-xs font-semibold flex items-center gap-1.5">
                    <Play className="w-3.5 h-3.5 text-emerald-500" />
                    Start timer on create
                  </p>
                  <p className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                    Begin countdown immediately
                  </p>
                </div>
              </label>
            )}

            <label className="app-elevated flex items-center gap-3 p-3 rounded-xl cursor-pointer hover:border-amber-500/45 transition">
              <input
                type="checkbox"
                checked={soundEnabled}
                onChange={(e) => setSoundEnabled(e.target.checked)}
                className="w-4 h-4 accent-amber-500"
              />
              <div className="min-w-0">
                <p className="text-xs font-semibold flex items-center gap-1.5">
                  <Volume2 className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
                  Ring alarm sound
                </p>
                <p className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                  Plays even if OS notifications are off
                </p>
              </div>
            </label>
          </div>

          {/* Footer actions */}
          <div
            className="flex items-center justify-end gap-2.5 pt-3 border-t"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-stone-500/12 hover:bg-stone-500/20 transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-xl text-xs font-bold btn-brand disabled:opacity-60 transition shadow-md shadow-amber-500/25 cursor-pointer"
            >
              {saving
                ? "Saving..."
                : editingTask
                ? "Save Changes"
                : autoStart
                ? "Create & Start Timer"
                : "Create Task"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

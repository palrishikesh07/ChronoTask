export function todayLocalStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function parseLocalDate(day: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function formatLocalDateStr(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function shiftDay(day: string, delta: number): string {
  const dt = parseLocalDate(day);
  dt.setDate(dt.getDate() + delta);
  return formatLocalDateStr(dt);
}

export function formatDayHeading(day: string): string {
  const today = todayLocalStr();
  if (day === today) return "Today";
  if (day === shiftDay(today, -1)) return "Yesterday";
  if (day === shiftDay(today, 1)) return "Tomorrow";
  const dt = parseLocalDate(day);
  return dt.toLocaleDateString(undefined, {
    weekday: "long",
    month: "short",
    day: "numeric",
  });
}

export function formatFullDate(day: string): string {
  const dt = parseLocalDate(day);
  return dt.toLocaleDateString(undefined, {
    weekday: "short",
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function formatShortDay(day: string): string {
  const dt = parseLocalDate(day);
  return dt.toLocaleDateString(undefined, { weekday: "short" });
}

export function formatDayNumber(day: string): string {
  const dt = parseLocalDate(day);
  return String(dt.getDate());
}

export function formatClock(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function formatDurationMinutes(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function formatDurationSeconds(seconds: number): string {
  const sec = Math.max(0, Math.floor(seconds));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h === 0 && m === 0) return `${sec}s`;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function formatTimeAgo(iso: string): string {
  const dt = new Date(iso);
  const diff = Math.floor((Date.now() - dt.getTime()) / 1000);
  if (diff < 60) return "Just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return dt.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatHourLabel(seconds: number): string {
  return (seconds / 3600).toFixed(1) + "h";
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

export function minutesToTime(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function formatTime12h(hhmm: string): string {
  const [hRaw, mRaw] = hhmm.split(":").map(Number);
  if (Number.isNaN(hRaw) || Number.isNaN(mRaw)) return hhmm;
  const suffix = hRaw >= 12 ? "PM" : "AM";
  const h12 = hRaw % 12 === 0 ? 12 : hRaw % 12;
  return `${String(h12).padStart(2, "0")}:${String(mRaw).padStart(2, "0")} ${suffix}`;
}

export function currentTimeMinutes(): number {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
}

export function priorityMeta(priority: string) {
  switch (priority) {
    case "urgent":
      return {
        label: "Urgent",
        cls: "bg-rose-500/15 text-rose-500 border-rose-500/35",
        dot: "bg-rose-500",
      };
    case "high":
      return {
        label: "High",
        cls: "bg-amber-500/18 text-amber-600 border-amber-500/40",
        dot: "bg-amber-500",
      };
    case "low":
      return {
        label: "Low",
        cls: "bg-stone-500/15 text-stone-500 border-stone-500/30",
        dot: "bg-stone-400",
      };
    default:
      return {
        label: "Medium",
        cls: "bg-yellow-500/16 text-amber-600 border-yellow-500/35",
        dot: "bg-amber-500",
      };
  }
}

export function statusMeta(status: string) {
  switch (status) {
    case "running":
      return {
        label: "Running",
        cls: "bg-emerald-500/15 text-emerald-500 border-emerald-500/35",
      };
    case "paused":
      return {
        label: "Paused",
        cls: "bg-amber-500/18 text-amber-600 border-amber-500/40",
      };
    case "completed":
      return {
        label: "Completed",
        cls: "bg-emerald-500/12 text-emerald-600 border-emerald-500/30",
      };
    case "overdue":
      return {
        label: "Time Up",
        cls: "bg-rose-500/15 text-rose-500 border-rose-500/35",
      };
    default:
      return {
        label: "Pending",
        cls: "bg-stone-500/15 text-stone-500 border-stone-500/30",
      };
  }
}

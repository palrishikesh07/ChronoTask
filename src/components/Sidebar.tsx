import {
  Bell,
  CalendarDays,
  CheckCircle2,
  Clock,
  Crosshair,
  ListChecks,
  ListTodo,
  Pause,
  PieChart,
  Plus,
  Settings,
  VolumeX,
} from "lucide-react";
import type { NavTab, TimerTickItem } from "../types";
import { formatClock } from "../utils/format";

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenCreate: () => void;
  unreadAlerts: number;
  remainingTodos: number;
  primaryTimer: TimerTickItem | null;
  runningCount: number;
  alarmRinging: boolean;
  onStopAlarm: () => void;
  onPauseTimer: (id: number) => void;
  onCompleteTimer: (id: number) => void;
}

const NAV_ITEMS: { id: NavTab; label: string; icon: typeof ListTodo }[] = [
  { id: "todo", label: "Daily To-Do", icon: ListChecks },
  { id: "today", label: "Tasks & Days", icon: ListTodo },
  { id: "focus", label: "Focus Timer", icon: Crosshair },
  { id: "calendar", label: "Day History", icon: CalendarDays },
  { id: "reports", label: "Reports", icon: PieChart },
  { id: "alerts", label: "Alerts", icon: Bell },
  { id: "settings", label: "Settings", icon: Settings },
];

export function Sidebar({
  activeTab,
  onSelectTab,
  onOpenCreate,
  unreadAlerts,
  remainingTodos,
  primaryTimer,
  runningCount,
  alarmRinging,
  onStopAlarm,
  onPauseTimer,
  onCompleteTimer,
}: SidebarProps) {
  const totalSecs = primaryTimer ? primaryTimer.durationMinutes * 60 : 1;
  const pct = primaryTimer
    ? Math.min(100, Math.max(0, (primaryTimer.elapsedSeconds / totalSecs) * 100))
    : 0;
  const warnActive =
    primaryTimer &&
    primaryTimer.warnBeforeMinutes > 0 &&
    primaryTimer.durationMinutes > primaryTimer.warnBeforeMinutes &&
    primaryTimer.remainingSeconds > 0 &&
    primaryTimer.remainingSeconds <= primaryTimer.warnBeforeMinutes * 60;

  return (
    <aside
      className="w-[244px] shrink-0 flex flex-col border-r"
      style={{
        background: "var(--bg-sidebar)",
        borderColor: "var(--border-subtle)",
      }}
    >
      {/* Brand Header */}
      <div className="px-4 pt-5 pb-4 flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-emerald-400 flex items-center justify-center shadow-lg shadow-indigo-500/25 shrink-0">
          <Clock className="w-5 h-5 text-white" strokeWidth={2.4} />
        </div>
        <div className="min-w-0">
          <h1 className="text-[15px] font-bold tracking-tight leading-tight">
            ChronoTask
          </h1>
          <p
            className="text-[11px] truncate"
            style={{ color: "var(--text-muted)" }}
          >
            SQLite · Offline-First
          </p>
        </div>
      </div>

      {/* Quick Create Button */}
      <div className="px-3 mb-4">
        <button
          onClick={onOpenCreate}
          className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl font-semibold text-sm text-white bg-indigo-600 hover:bg-indigo-500 active:scale-[0.98] transition shadow-md shadow-indigo-600/25 cursor-pointer"
        >
          <Plus className="w-4 h-4" strokeWidth={2.5} />
          <span>New Task</span>
          <kbd className="ml-auto text-[10px] font-medium px-1.5 py-0.5 rounded bg-white/15 text-indigo-100">
            Ctrl+N
          </kbd>
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onSelectTab(item.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition cursor-pointer ${
                active
                  ? "bg-indigo-500/15 text-indigo-400"
                  : "hover:bg-slate-500/10"
              }`}
              style={active ? undefined : { color: "var(--text-secondary)" }}
            >
              <Icon className="w-[18px] h-[18px] shrink-0" />
              <span className="truncate">{item.label}</span>
              {item.id === "todo" && remainingTodos > 0 && (
                <span className="ml-auto px-2 py-0.5 text-[11px] font-bold rounded-full bg-indigo-500/20 text-indigo-300 tabular-nums">
                  {remainingTodos}
                </span>
              )}
              {item.id === "alerts" && unreadAlerts > 0 && (
                <span className="ml-auto px-2 py-0.5 text-[11px] font-bold rounded-full bg-rose-500 text-white tabular-nums">
                  {unreadAlerts > 99 ? "99+" : unreadAlerts}
                </span>
              )}
              {item.id === "focus" && runningCount > 0 && (
                <span className="ml-auto flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  {runningCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Stop Alarm Pill */}
      {alarmRinging && (
        <div className="px-3 mb-2">
          <button
            onClick={onStopAlarm}
            className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-500 alarm-pulse cursor-pointer"
          >
            <VolumeX className="w-4 h-4" />
            Silence Active Alarm
          </button>
        </div>
      )}

      {/* Compact Active Timer Dock */}
      {primaryTimer && (
        <div className="p-3">
          <div
            className={`rounded-2xl p-3 border transition ${
              warnActive
                ? "border-amber-500/40 bg-amber-500/10"
                : "border-emerald-500/30 bg-emerald-500/8"
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-1">
              <span
                className={`text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5 ${
                  warnActive ? "text-amber-400" : "text-emerald-400"
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full animate-pulse ${
                    warnActive ? "bg-amber-400" : "bg-emerald-400"
                  }`}
                />
                {warnActive ? "Ending Soon" : "Active Timer"}
              </span>
              <button
                onClick={() => onSelectTab("focus")}
                className="text-[10px] font-medium hover:underline cursor-pointer"
                style={{ color: "var(--text-secondary)" }}
              >
                Expand
              </button>
            </div>
            <p className="text-xs font-semibold truncate mb-1.5">
              {primaryTimer.title}
            </p>
            <p className="text-xl font-bold tabular-nums tracking-tight mb-2">
              {formatClock(primaryTimer.remainingSeconds)}
            </p>
            <div className="w-full h-1.5 rounded-full bg-slate-500/20 overflow-hidden mb-2.5">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  warnActive ? "bg-amber-400" : "bg-emerald-400"
                }`}
                style={{ width: `${pct}%` }}
              />
            </div>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => onPauseTimer(primaryTimer.id)}
                className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg text-[11px] font-semibold bg-slate-500/15 hover:bg-slate-500/25 transition cursor-pointer"
              >
                <Pause className="w-3.5 h-3.5" />
                Pause
              </button>
              <button
                onClick={() => onCompleteTimer(primaryTimer.id)}
                className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}

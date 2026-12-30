import { useMemo, useState } from "react";
import {
  AlarmClock,
  Bell,
  BellRing,
  CheckCheck,
  CheckCircle2,
  Trash2,
} from "lucide-react";
import type { NotificationEntry } from "../types";
import { formatTimeAgo } from "../utils/format";

interface AlertsViewProps {
  notifications: NotificationEntry[];
  onMarkAllRead: () => void;
  onMarkRead: (id: number) => void;
  onClearAll: () => void;
  onCompleteTask: (taskId: number) => void;
}

export function AlertsView({
  notifications,
  onMarkAllRead,
  onMarkRead,
  onClearAll,
  onCompleteTask,
}: AlertsViewProps) {
  const [filter, setFilter] = useState<"all" | "unread" | "warning_10m" | "completed">("all");

  const filtered = useMemo(() => {
    return notifications.filter((n) => {
      if (filter === "unread") return !n.isRead;
      if (filter === "warning_10m") return n.notifType === "warning_10m";
      if (filter === "completed") return n.notifType === "completed";
      return true;
    });
  }, [notifications, filter]);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <div className="h-full overflow-y-auto px-6 py-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-extrabold tracking-tight">
            Alerts &amp; Notification Log
          </h2>
          <p className="text-sm mt-0.5" style={{ color: "var(--text-secondary)" }}>
            History of 10-minute warnings, completion alarms, and quick actions
          </p>
        </div>

        <div className="flex items-center gap-2">
          {unreadCount > 0 && (
            <button
              onClick={onMarkAllRead}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-amber-500/15 text-[var(--accent-ink)] hover:bg-amber-500/25 transition cursor-pointer"
            >
              <CheckCheck className="w-4 h-4" />
              Mark All Read
            </button>
          )}
          {notifications.length > 0 && (
            <button
              onClick={onClearAll}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-rose-500/12 text-rose-500 hover:bg-rose-500/22 transition cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear Log
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: "all", label: `All (${notifications.length})` },
          { id: "unread", label: `Unread (${unreadCount})` },
          { id: "warning_10m", label: "10m Warnings" },
          { id: "completed", label: "Completions" },
        ].map((f) => {
          const active = filter === f.id;
          return (
            <button
              key={f.id}
              onClick={() => setFilter(f.id as typeof filter)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                active
                  ? "bg-amber-400 text-[#18130c] font-bold"
                  : "bg-stone-500/12 hover:bg-stone-500/20"
              }`}
            >
              {f.label}
            </button>
          );
        })}
      </div>

      {/* List */}
      {filtered.length === 0 ? (
        <div className="app-surface rounded-3xl p-12 text-center space-y-3">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-500/12 text-[var(--accent-ink)] flex items-center justify-center">
            <Bell className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold">All Caught Up</h3>
          <p className="text-xs max-w-sm mx-auto" style={{ color: "var(--text-muted)" }}>
            Whenever a task hits its 10-minute warning or finishes its timer, it will
            appear here with one-click Mark Completed actions.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5 pb-6">
          {filtered.map((n) => {
            const isDoneAlert = n.notifType === "completed";
            return (
              <div
                key={n.id}
                onClick={() => !n.isRead && onMarkRead(n.id)}
                className={`app-surface rounded-2xl p-4 flex flex-wrap items-center gap-4 border transition cursor-pointer ${
                  !n.isRead
                    ? isDoneAlert
                      ? "border-rose-500/40"
                      : "border-amber-500/40"
                    : "opacity-80"
                }`}
              >
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    isDoneAlert
                      ? "bg-rose-500/15 text-rose-500"
                      : "bg-amber-500/15 text-[var(--accent-ink)]"
                  }`}
                >
                  {isDoneAlert ? (
                    <AlarmClock className="w-5 h-5" />
                  ) : (
                    <BellRing className="w-5 h-5" />
                  )}
                </div>

                <div className="flex-1 min-w-[200px]">
                  <div className="flex items-center gap-2">
                    {!n.isRead && (
                      <span
                        className={`w-2 h-2 rounded-full ${
                          isDoneAlert ? "bg-rose-400" : "bg-amber-400"
                        }`}
                      />
                    )}
                    <h4 className="text-sm font-bold">{n.taskTitle}</h4>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        isDoneAlert
                          ? "bg-rose-500/15 text-rose-500"
                          : "bg-amber-500/15 text-[var(--accent-ink)]"
                      }`}
                    >
                      {isDoneAlert ? "Completed Alarm" : "10m Warning"}
                    </span>
                  </div>
                  <p className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
                    {n.message}
                  </p>
                  <p className="text-[11px] mt-1" style={{ color: "var(--text-muted)" }}>
                    {n.notifDay} · {formatTimeAgo(n.createdAt)}
                    {n.actionTaken && (
                      <span className="ml-2 text-emerald-500 font-semibold capitalize">
                        · {n.actionTaken}
                      </span>
                    )}
                  </p>
                </div>

                {n.taskId && !n.actionTaken && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onCompleteTask(n.taskId!);
                    }}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 transition cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    Mark Completed
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

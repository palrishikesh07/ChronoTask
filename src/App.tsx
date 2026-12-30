import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, X } from "lucide-react";
import { AlertOverlay } from "./components/AlertOverlay";
import { AlertsView } from "./components/AlertsView";
import { CalendarView } from "./components/CalendarView";
import { FloatingTimerPill } from "./components/FloatingTimerPill";
import { FocusView } from "./components/FocusView";
import { ReportsView } from "./components/ReportsView";
import { SettingsView } from "./components/SettingsView";
import { Sidebar } from "./components/Sidebar";
import { TaskModal } from "./components/TaskModal";
import { TodayView } from "./components/TodayView";
import { TodoView } from "./components/TodoView";
import { api } from "./services/api";
import type {
  AppSettings,
  Category,
  CopyTodosResult,
  CreateTaskInput,
  CreateTodoInput,
  DailyTodo,
  NavTab,
  NotificationEntry,
  Task,
  TimerAlertPayload,
  TimerTickItem,
  UpdateTaskInput,
  UpdateTodoInput,
} from "./types";
import { playWebAlarm, stopWebAlarm } from "./utils/audio";
import { todayLocalStr } from "./utils/format";

const DEFAULT_SETTINGS: AppSettings = {
  warningMinutesDefault: 10,
  soundEnabled: true,
  alarmRingtone: "chime",
  alarmVolume: 0.85,
  repeatCompletionAlarm: true,
  systemNotificationsEnabled: true,
  bringToFrontOnAlert: true,
  minimizeToTray: true,
  theme: "dark",
  autoStartOnCreate: true,
  defaultHours: 0,
  defaultMinutes: 30,
};

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>("today");
  const [selectedDay, setSelectedDay] = useState<string>(todayLocalStr());
  const [tasks, setTasks] = useState<Task[]>([]);
  const [todos, setTodos] = useState<DailyTodo[]>([]);
  const [runningTasks, setRunningTasks] = useState<Task[]>([]);
  const [liveTicks, setLiveTicks] = useState<Record<number, TimerTickItem>>({});
  const [categories, setCategories] = useState<Category[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [notifications, setNotifications] = useState<NotificationEntry[]>([]);
  const [unreadAlerts, setUnreadAlerts] = useState(0);
  const [activeAlert, setActiveAlert] = useState<TimerAlertPayload | null>(null);
  const [alarmRinging, setAlarmRinging] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [focusedTaskId, setFocusedTaskId] = useState<number | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);
  const [toast, setToast] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4200);
  }, []);

  // Theme application
  useEffect(() => {
    const root = document.documentElement;
    const apply = (mode: AppSettings["theme"]) => {
      if (mode === "light") {
        root.classList.add("light");
        root.classList.remove("dark");
      } else if (mode === "dark") {
        root.classList.remove("light");
        root.classList.add("dark");
      } else {
        const prefersDark = window.matchMedia(
          "(prefers-color-scheme: dark)"
        ).matches;
        root.classList.toggle("light", !prefersDark);
        root.classList.toggle("dark", prefersDark);
      }
    };
    apply(settings.theme);
  }, [settings.theme]);

  const loadDayTasks = useCallback(async (day: string) => {
    try {
      const [list, todoList] = await Promise.all([
        api.listTasksByDay(day),
        api.listTodosByDay(day),
      ]);
      setTasks(list);
      setTodos(todoList);
    } catch (err) {
      console.error("Failed loading tasks/todos:", err);
    }
  }, []);

  const loadMeta = useCallback(async () => {
    try {
      const [cats, cfg, notifs, unread, running] = await Promise.all([
        api.listCategories(),
        api.getSettings(),
        api.listNotifications(120),
        api.unreadNotificationCount(),
        api.listRunningTasks(),
      ]);
      setCategories(cats);
      setSettings(cfg);
      setNotifications(notifs);
      setUnreadAlerts(unread);
      setRunningTasks(running);
    } catch (err) {
      console.error("Failed loading metadata:", err);
    }
  }, []);

  // Initial load
  useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    loadDayTasks(selectedDay);
  }, [selectedDay, loadDayTasks, refreshToken]);

  const removeLiveTick = useCallback((id: number) => {
    setLiveTicks((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, []);

  const syncRunningTasks = useCallback(async () => {
    try {
      const running = await api.listRunningTasks();
      setRunningTasks(running);
      const activeIds = new Set(running.map((r) => r.id));
      setLiveTicks((prev) => {
        let changed = false;
        const next: Record<number, TimerTickItem> = {};
        for (const [key, val] of Object.entries(prev)) {
          const id = Number(key);
          if (activeIds.has(id) && val.status === "running") {
            next[id] = val;
          } else {
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    } catch (err) {
      console.error("Failed syncing running tasks:", err);
    }
  }, []);

  const applyTaskPatch = useCallback((updated: Task) => {
    setTasks((prev) => {
      const exists = prev.some((t) => t.id === updated.id);
      if (!exists) return prev;
      return prev.map((t) => (t.id === updated.id ? updated : t));
    });
    setRunningTasks((prev) => {
      const filtered = prev.filter((r) => r.id !== updated.id);
      return updated.status === "running" ? [...filtered, updated] : filtered;
    });
    if (updated.status !== "running") {
      setLiveTicks((prev) => {
        if (!(updated.id in prev)) return prev;
        const next = { ...prev };
        delete next[updated.id];
        return next;
      });
    } else {
      setLiveTicks((prev) => ({
        ...prev,
        [updated.id]: {
          id: updated.id,
          title: updated.title,
          taskDay: updated.taskDay,
          status: updated.status,
          durationMinutes: updated.durationMinutes,
          elapsedSeconds: updated.elapsedSeconds,
          remainingSeconds: updated.remainingSeconds,
          warnBeforeMinutes: updated.warnBeforeMinutes,
          warnSent: updated.warnSent,
          priority: updated.priority,
          category: updated.category,
        },
      }));
    }
  }, []);

  // Listen to backend Tauri events
  useEffect(() => {
    const unlisteners: (() => void)[] = [];

    api
      .onTimerTick((ticks) => {
        const map: Record<number, TimerTickItem> = {};
        ticks.forEach((t) => {
          if (t.status === "running") {
            map[t.id] = t;
          }
        });
        setLiveTicks(map);
      })
      .then((u) => unlisteners.push(u));

    api
      .onTimerAlert((alert) => {
        setActiveAlert(alert);
        setRefreshToken((n) => n + 1);
        syncRunningTasks();
        api.listNotifications(120).then(setNotifications).catch(() => {});
        api.unreadNotificationCount().then(setUnreadAlerts).catch(() => {});
        if (alert.soundEnabled) {
          setAlarmRinging(true);
          // Dual-layer Web Audio alarm (backs up native rodio audio even if OS notifications are off)
          playWebAlarm(alert.ringtone, alert.volume, alert.repeat);
        }
      })
      .then((u) => unlisteners.push(u));

    api
      .onTasksChanged(() => {
        setRefreshToken((n) => n + 1);
        syncRunningTasks();
        api.listNotifications(120).then(setNotifications).catch(() => {});
        api.unreadNotificationCount().then(setUnreadAlerts).catch(() => {});
      })
      .then((u) => unlisteners.push(u));

    api
      .onTodosChanged(() => {
        setRefreshToken((n) => n + 1);
      })
      .then((u) => unlisteners.push(u));

    return () => {
      unlisteners.forEach((u) => u());
    };
  }, [syncRunningTasks]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "n") {
        e.preventDefault();
        setEditingTask(null);
        setModalOpen(true);
      } else if (mod && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setActiveTab("today");
        setTimeout(() => searchInputRef.current?.focus(), 40);
      } else if (e.key === "Escape") {
        setModalOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleStopAlarm = useCallback(() => {
    stopWebAlarm();
    setAlarmRinging(false);
    api.stopAlarm().catch(() => {});
  }, []);

  const handleCreateTask = async (input: CreateTaskInput) => {
    await api.createTask(input);
    if (input.taskDay && input.taskDay !== selectedDay) {
      setSelectedDay(input.taskDay);
    }
    setRefreshToken((n) => n + 1);
    showToast(
      input.autoStart
        ? `Task "${input.title}" created & timer started.`
        : `Task "${input.title}" saved to ${input.taskDay || selectedDay}.`
    );
  };

  const handleUpdateTask = async (input: UpdateTaskInput) => {
    await api.updateTask(input);
    setRefreshToken((n) => n + 1);
    showToast("Task updated.");
  };

  const handleStart = async (id: number) => {
    const updated = await api.startTask(id);
    applyTaskPatch(updated);
    setRefreshToken((n) => n + 1);
  };

  const handlePause = async (id: number) => {
    const updated = await api.pauseTask(id);
    applyTaskPatch(updated);
    setRefreshToken((n) => n + 1);
  };

  const handleComplete = async (id: number) => {
    handleStopAlarm();
    const updated = await api.completeTask(id);
    applyTaskPatch(updated);
    setRefreshToken((n) => n + 1);
    showToast("Task marked as completed!");
  };

  const handleReset = async (id: number) => {
    handleStopAlarm();
    const updated = await api.resetTask(id);
    applyTaskPatch(updated);
    setRefreshToken((n) => n + 1);
  };

  const handleExtend = async (id: number, mins: number) => {
    handleStopAlarm();
    const updated = await api.extendTask(id, mins, true);
    applyTaskPatch(updated);
    setRefreshToken((n) => n + 1);
    showToast(`Added +${mins} minutes to timer.`);
  };

  const handleDelete = async (id: number) => {
    handleStopAlarm();
    removeLiveTick(id);
    await api.deleteTask(id);
    setTasks((prev) => prev.filter((t) => t.id !== id));
    setRunningTasks((prev) => prev.filter((r) => r.id !== id));
    setRefreshToken((n) => n + 1);
    showToast("Task deleted.");
  };

  const handleSaveSettings = async (next: AppSettings) => {
    const saved = await api.updateSettings(next);
    setSettings(saved);
  };

  const handleCategoriesChange = async () => {
    const cats = await api.listCategories();
    setCategories(cats);
  };

  const handleMarkAllRead = async () => {
    await api.markNotificationsRead();
    const [notifs, unread] = await Promise.all([
      api.listNotifications(120),
      api.unreadNotificationCount(),
    ]);
    setNotifications(notifs);
    setUnreadAlerts(unread);
  };

  const handleMarkRead = async (id: number) => {
    await api.markNotificationsRead(id);
    const [notifs, unread] = await Promise.all([
      api.listNotifications(120),
      api.unreadNotificationCount(),
    ]);
    setNotifications(notifs);
    setUnreadAlerts(unread);
  };

  const handleClearAlerts = async () => {
    await api.clearNotifications();
    setNotifications([]);
    setUnreadAlerts(0);
  };

  const handleCreateTodo = async (input: CreateTodoInput) => {
    const created = await api.createTodo(input);
    setTodos((prev) =>
      [...prev, created].sort((a, b) => a.startTime.localeCompare(b.startTime))
    );
    showToast(`Added "${created.title}" (${created.startTime}–${created.endTime}).`);
  };

  const handleUpdateTodo = async (input: UpdateTodoInput) => {
    const updated = await api.updateTodo(input);
    setTodos((prev) =>
      prev
        .map((t) => (t.id === updated.id ? updated : t))
        .sort((a, b) => a.startTime.localeCompare(b.startTime))
    );
    showToast("To-do block updated.");
  };

  const handleToggleTodo = async (id: number) => {
    const updated = await api.toggleTodo(id);
    setTodos((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
  };

  const handleDeleteTodo = async (id: number) => {
    await api.deleteTodo(id);
    setTodos((prev) => prev.filter((t) => t.id !== id));
    showToast("To-do removed.");
  };

  const handleStartTimerFromTodo = async (todoId: number) => {
    const task = await api.startTimerFromTodo(todoId);
    applyTaskPatch(task);
    setFocusedTaskId(task.id);
    setRefreshToken((n) => n + 1);
    showToast(`Started timer for "${task.title}".`);
  };

  const handleTodosCopied = (
    result: CopyTodosResult,
    sourceDay: string,
    targetDay: string
  ) => {
    setSelectedDay(targetDay);
    setTodos(result.todos);
    setRefreshToken((n) => n + 1);
    const replaceNote =
      result.overwrittenCount > 0
        ? ` (${result.overwrittenCount} overlapping replaced)`
        : "";
    showToast(
      `Successfully copied ${result.copiedCount} to-do${
        result.copiedCount === 1 ? "" : "s"
      } from ${sourceDay} to Today${replaceNote}.`
    );
  };

  const handleMarkAllTodos = async (completed: boolean) => {
    const updated = await api.setAllTodosCompleted(selectedDay, completed);
    setTodos(updated);
    showToast(
      completed ? "All to-dos marked completed!" : "All to-dos reopened."
    );
  };

  const handleClearCompletedTodos = async () => {
    const deleted = await api.clearCompletedTodos(selectedDay);
    setTodos((prev) => prev.filter((t) => !t.isCompleted));
    showToast(`Removed ${deleted} completed to-do${deleted === 1 ? "" : "s"}.`);
  };

  // Compute primary running timer for sidebar dock strictly from real runningTasks
  const primaryRunning = runningTasks.find((r) => r.status === "running") || null;
  const primaryTimer: TimerTickItem | null = primaryRunning
    ? (() => {
        const tick = liveTicks[primaryRunning.id];
        if (tick && tick.status === "running") return tick;
        return {
          id: primaryRunning.id,
          title: primaryRunning.title,
          taskDay: primaryRunning.taskDay,
          status: primaryRunning.status,
          durationMinutes: primaryRunning.durationMinutes,
          elapsedSeconds: primaryRunning.elapsedSeconds,
          remainingSeconds: primaryRunning.remainingSeconds,
          warnBeforeMinutes: primaryRunning.warnBeforeMinutes,
          warnSent: primaryRunning.warnSent,
          priority: primaryRunning.priority,
          category: primaryRunning.category,
        };
      })()
    : null;

  const combinedFocusTasks = [
    ...tasks,
    ...runningTasks.filter((r) => !tasks.some((t) => t.id === r.id)),
  ];

  return (
    <div className="h-screen w-screen flex overflow-hidden">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenCreate={() => {
          setEditingTask(null);
          setModalOpen(true);
        }}
        unreadAlerts={unreadAlerts}
        remainingTodos={todos.filter((t) => !t.isCompleted).length}
        primaryTimer={primaryTimer}
        runningCount={runningTasks.filter((r) => r.status === "running").length}
        alarmRinging={alarmRinging}
        onStopAlarm={handleStopAlarm}
        onPauseTimer={handlePause}
        onCompleteTimer={handleComplete}
      />

      <main className="flex-1 min-w-0 h-full overflow-hidden relative">
        {activeTab === "todo" && (
          <TodoView
            selectedDay={selectedDay}
            onChangeDay={setSelectedDay}
            todos={todos}
            categories={categories}
            onCreateTodo={handleCreateTodo}
            onUpdateTodo={handleUpdateTodo}
            onToggleTodo={handleToggleTodo}
            onDeleteTodo={handleDeleteTodo}
            onStartTimerFromTodo={handleStartTimerFromTodo}
            onTodosCopied={handleTodosCopied}
            onMarkAllCompleted={handleMarkAllTodos}
            onClearCompleted={handleClearCompletedTodos}
          />
        )}

        {activeTab === "today" && (
          <TodayView
            selectedDay={selectedDay}
            onChangeDay={setSelectedDay}
            tasks={tasks}
            todos={todos}
            categories={categories}
            liveTicks={liveTicks}
            onOpenCreate={() => {
              setEditingTask(null);
              setModalOpen(true);
            }}
            onEditTask={(t) => {
              setEditingTask(t);
              setModalOpen(true);
            }}
            onStart={handleStart}
            onPause={handlePause}
            onComplete={handleComplete}
            onReset={handleReset}
            onExtend={handleExtend}
            onDelete={handleDelete}
            onOpenFocus={(id) => {
              if (id) setFocusedTaskId(id);
              setActiveTab("focus");
            }}
            onOpenTodos={() => setActiveTab("todo")}
            onToggleTodo={handleToggleTodo}
            onStartTimerFromTodo={handleStartTimerFromTodo}
            searchInputRef={searchInputRef}
          />
        )}

        {activeTab === "focus" && (
          <FocusView
            tasks={combinedFocusTasks}
            liveTicks={liveTicks}
            focusedTaskId={focusedTaskId}
            onSelectTask={setFocusedTaskId}
            onStart={handleStart}
            onPause={handlePause}
            onComplete={handleComplete}
            onReset={handleReset}
            onExtend={handleExtend}
            onOpenCreate={() => {
              setEditingTask(null);
              setModalOpen(true);
            }}
          />
        )}

        {activeTab === "calendar" && (
          <CalendarView
            selectedDay={selectedDay}
            onJumpToDay={(day) => {
              setSelectedDay(day);
              setActiveTab("today");
            }}
            refreshToken={refreshToken}
          />
        )}

        {activeTab === "reports" && (
          <ReportsView refreshToken={refreshToken} onNotify={showToast} />
        )}

        {activeTab === "alerts" && (
          <AlertsView
            notifications={notifications}
            onMarkAllRead={handleMarkAllRead}
            onMarkRead={handleMarkRead}
            onClearAll={handleClearAlerts}
            onCompleteTask={handleComplete}
          />
        )}

        {activeTab === "settings" && (
          <SettingsView
            settings={settings}
            categories={categories}
            onSaveSettings={handleSaveSettings}
            onCategoriesChange={handleCategoriesChange}
            onNotify={showToast}
          />
        )}

        {/* Floating Hover Mini Timer Pill on secondary views */}
        <FloatingTimerPill
          timer={primaryTimer}
          runningCount={runningTasks.filter((r) => r.status === "running").length}
          visible={activeTab !== "focus" && activeTab !== "today"}
          onPause={handlePause}
          onComplete={handleComplete}
          onOpenFocus={(id) => {
            setFocusedTaskId(id);
            setActiveTab("focus");
          }}
        />

        {/* Toast Notification */}
        {toast && (
          <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[60] animate-in flex items-center gap-2.5 px-4 py-3 rounded-2xl bg-[#1c1915] border border-amber-500/45 text-[#f7f3ea] text-xs font-semibold shadow-2xl max-w-md">
            <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="truncate">{toast}</span>
            <button
              onClick={() => setToast(null)}
              className="ml-1 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </main>

      <TaskModal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingTask(null);
        }}
        selectedDay={selectedDay}
        categories={categories}
        settings={settings}
        editingTask={editingTask}
        onCreate={handleCreateTask}
        onUpdate={handleUpdateTask}
      />

      <AlertOverlay
        alert={activeAlert}
        onMarkCompleted={handleComplete}
        onSnooze={(id, mins) => handleExtend(id, mins)}
        onDismiss={() => {
          handleStopAlarm();
          setActiveAlert(null);
        }}
      />
    </div>
  );
}

export default App;

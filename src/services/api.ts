import { invoke } from "@tauri-apps/api/core";
import { listen, UnlistenFn } from "@tauri-apps/api/event";
import {
  isPermissionGranted,
  requestPermission,
} from "@tauri-apps/plugin-notification";
import type {
  AppSettings,
  Category,
  CopyTodosInput,
  CopyTodosResult,
  CreateTaskInput,
  CreateTodoInput,
  DailyReport,
  DailyStat,
  DailyTodo,
  DbInfo,
  ExportResult,
  ImportResult,
  NotificationEntry,
  PeriodReport,
  Task,
  TimerAlertPayload,
  TimerTickItem,
  TodoDayCount,
  UpdateTaskInput,
  UpdateTodoInput,
} from "../types";

export const api = {
  // Tasks
  listTasksByDay: (day: string) =>
    invoke<Task[]>("list_tasks_by_day", { day }),
  listRunningTasks: () => invoke<Task[]>("list_running_tasks"),
  createTask: (input: CreateTaskInput) =>
    invoke<Task>("create_task", { input }),
  updateTask: (input: UpdateTaskInput) =>
    invoke<Task>("update_task", { input }),
  deleteTask: (id: number) => invoke<void>("delete_task", { id }),

  // Timer actions
  startTask: (id: number) => invoke<Task>("start_task", { id }),
  pauseTask: (id: number) => invoke<Task>("pause_task", { id }),
  completeTask: (id: number) => invoke<Task>("complete_task", { id }),
  resetTask: (id: number) => invoke<Task>("reset_task", { id }),
  extendTask: (id: number, extraMinutes: number, resume = true) =>
    invoke<Task>("extend_task", { id, extraMinutes, resume }),

  // Alarm & test alerts
  stopAlarm: () => invoke<void>("stop_alarm"),
  playTestAlarm: (ringtone: string, volume: number) =>
    invoke<void>("play_test_alarm", { ringtone, volume }),
  sendTestAlert: (alertType: "warning_10m" | "completed") =>
    invoke<void>("send_test_alert", { alertType }),

  // Reports
  getDailyReport: (day: string) =>
    invoke<DailyReport>("get_daily_report", { day }),
  getWeeklyReport: (referenceDay: string) =>
    invoke<PeriodReport>("get_weekly_report", { referenceDay }),
  getMonthlyReport: (year: number, month: number) =>
    invoke<PeriodReport>("get_monthly_report", { year, month }),
  listMonthStats: (year: number, month: number) =>
    invoke<DailyStat[]>("list_month_stats", { year, month }),

  // Categories
  listCategories: () => invoke<Category[]>("list_categories"),
  createCategory: (name: string, color: string) =>
    invoke<Category>("create_category", { name, color }),
  deleteCategory: (id: number) => invoke<void>("delete_category", { id }),

  // Notifications inbox
  listNotifications: (limit = 100) =>
    invoke<NotificationEntry[]>("list_notifications", { limit }),
  unreadNotificationCount: () => invoke<number>("unread_notification_count"),
  markNotificationsRead: (id?: number) =>
    invoke<void>("mark_notifications_read", { id: id ?? null }),
  clearNotifications: () => invoke<void>("clear_notifications"),

  // Settings & DB
  getSettings: () => invoke<AppSettings>("get_settings"),
  updateSettings: (settings: AppSettings) =>
    invoke<AppSettings>("update_settings", { settings }),
  getDbInfo: () => invoke<DbInfo>("get_db_info"),
  optimizeDb: () => invoke<void>("optimize_db"),
  exportReport: (
    format: "csv" | "json",
    startDay: string,
    endDay: string,
    label: string
  ) =>
    invoke<ExportResult>("export_report", {
      format,
      startDay,
      endDay,
      label,
    }),
  exportFullBackup: () => invoke<ExportResult>("export_full_backup"),
  exportSqliteBackup: () => invoke<ExportResult>("export_sqlite_backup"),
  importSqliteBackup: (data: number[]) =>
    invoke<ImportResult>("import_sqlite_backup", { data }),

  // Daily Whole-Day To-Dos
  listTodosByDay: (day: string) =>
    invoke<DailyTodo[]>("list_todos_by_day", { day }),
  createTodo: (input: CreateTodoInput) =>
    invoke<DailyTodo>("create_todo", { input }),
  updateTodo: (input: UpdateTodoInput) =>
    invoke<DailyTodo>("update_todo", { input }),
  toggleTodo: (id: number) => invoke<DailyTodo>("toggle_todo", { id }),
  deleteTodo: (id: number) => invoke<void>("delete_todo", { id }),
  startTimerFromTodo: (todoId: number) =>
    invoke<Task>("start_timer_from_todo", { todoId }),
  listTodoMonthCounts: (year: number, month: number) =>
    invoke<TodoDayCount[]>("list_todo_month_counts", { year, month }),
  copyTodosFromDay: (input: CopyTodosInput) =>
    invoke<CopyTodosResult>("copy_todos_from_day", { input }),
  setAllTodosCompleted: (day: string, completed: boolean) =>
    invoke<DailyTodo[]>("set_all_todos_completed", { day, completed }),
  clearCompletedTodos: (day: string) =>
    invoke<number>("clear_completed_todos", { day }),

  // OS notification permissions
  checkNotificationPermission: async (): Promise<boolean> => {
    try {
      return await isPermissionGranted();
    } catch {
      return false;
    }
  },
  requestNotificationPermission: async (): Promise<boolean> => {
    try {
      const status = await requestPermission();
      return status === "granted";
    } catch {
      return false;
    }
  },

  // Events
  onTimerTick: (cb: (ticks: TimerTickItem[]) => void): Promise<UnlistenFn> =>
    listen<TimerTickItem[]>("timer:tick", (e) => cb(e.payload)),
  onTimerAlert: (cb: (alert: TimerAlertPayload) => void): Promise<UnlistenFn> =>
    listen<TimerAlertPayload>("timer:alert", (e) => cb(e.payload)),
  onTasksChanged: (cb: () => void): Promise<UnlistenFn> =>
    listen("tasks:changed", () => cb()),
  onTodosChanged: (cb: () => void): Promise<UnlistenFn> =>
    listen("todos:changed", () => cb()),
};

export type TaskStatus =
  | "pending"
  | "running"
  | "paused"
  | "completed"
  | "overdue"
  | "cancelled";

export type TaskPriority = "low" | "medium" | "high" | "urgent";

export type RingtoneId = "chime" | "bell" | "digital" | "gong" | "urgent";

export type ThemeMode = "dark" | "light" | "system";

export type NavTab =
  | "todo"
  | "today"
  | "focus"
  | "calendar"
  | "reports"
  | "alerts"
  | "settings";

export interface Task {
  id: number;
  title: string;
  description: string;
  category: string;
  priority: TaskPriority;
  taskDay: string;
  durationMinutes: number;
  elapsedSeconds: number;
  remainingSeconds: number;
  status: TaskStatus;
  scheduledStart: string | null;
  startedAt: string | null;
  targetEndAt: string | null;
  completedAt: string | null;
  warnBeforeMinutes: number;
  warnSent: boolean;
  completeNotified: boolean;
  autoStart: boolean;
  soundEnabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateTaskInput {
  title: string;
  description?: string;
  category?: string;
  priority?: TaskPriority;
  taskDay?: string;
  hours: number;
  minutes: number;
  scheduledStart?: string | null;
  warnBeforeMinutes?: number;
  autoStart?: boolean;
  soundEnabled?: boolean;
}

export interface UpdateTaskInput {
  id: number;
  title?: string;
  description?: string;
  category?: string;
  priority?: TaskPriority;
  taskDay?: string;
  hours?: number;
  minutes?: number;
  warnBeforeMinutes?: number;
  soundEnabled?: boolean;
}

export interface Category {
  id: number;
  name: string;
  color: string;
  isDefault: boolean;
}

export interface DailyStat {
  statDay: string;
  totalTasks: number;
  completedTasks: number;
  overdueTasks: number;
  plannedMinutes: number;
  actualSeconds: number;
  onTimeCompleted: number;
}

export interface CategoryBreakdown {
  category: string;
  color: string;
  taskCount: number;
  completedCount: number;
  plannedMinutes: number;
  actualSeconds: number;
}

export interface DailyReport {
  day: string;
  summary: DailyStat;
  completionRate: number;
  onTimeRate: number;
  currentStreak: number;
  categories: CategoryBreakdown[];
  tasks: Task[];
}

export interface PeriodReport {
  periodType: "weekly" | "monthly";
  label: string;
  startDay: string;
  endDay: string;
  totalTasks: number;
  completedTasks: number;
  overdueTasks: number;
  pendingTasks: number;
  plannedMinutes: number;
  actualSeconds: number;
  onTimeCompleted: number;
  completionRate: number;
  onTimeRate: number;
  avgDailyMinutes: number;
  bestDay: string | null;
  bestDayCompleted: number;
  currentStreak: number;
  dailyBreakdown: DailyStat[];
  categories: CategoryBreakdown[];
  topTasks: Task[];
}

export interface NotificationEntry {
  id: number;
  taskId: number | null;
  taskTitle: string;
  notifDay: string;
  notifType: string;
  message: string;
  isRead: boolean;
  actionTaken: string | null;
  createdAt: string;
}

export interface AppSettings {
  warningMinutesDefault: number;
  soundEnabled: boolean;
  alarmRingtone: RingtoneId;
  alarmVolume: number;
  repeatCompletionAlarm: boolean;
  systemNotificationsEnabled: boolean;
  bringToFrontOnAlert: boolean;
  minimizeToTray: boolean;
  theme: ThemeMode;
  autoStartOnCreate: boolean;
  defaultHours: number;
  defaultMinutes: number;
}

export interface DbInfo {
  dbPath: string;
  fileSizeBytes: number;
  totalTasks: number;
  totalDays: number;
  totalSessions: number;
  totalNotifications: number;
  oldestDay: string | null;
  newestDay: string | null;
}

export interface TimerTickItem {
  id: number;
  title: string;
  taskDay: string;
  status: TaskStatus;
  durationMinutes: number;
  elapsedSeconds: number;
  remainingSeconds: number;
  warnBeforeMinutes: number;
  warnSent: boolean;
  priority: TaskPriority;
  category: string;
}

export interface TimerAlertPayload {
  alertId: string;
  taskId: number;
  taskTitle: string;
  taskDay: string;
  category: string;
  priority: TaskPriority;
  alertType: "warning_10m" | "completed";
  message: string;
  remainingSeconds: number;
  durationMinutes: number;
  ringtone: string;
  volume: number;
  repeat: boolean;
  soundEnabled: boolean;
  createdAt: string;
}

export interface ExportResult {
  filePath: string;
  format: string;
  bytes: number;
}

export interface DailyTodo {
  id: number;
  title: string;
  notes: string;
  todoDay: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  category: string;
  priority: TaskPriority;
  isCompleted: boolean;
  completedAt: string | null;
  linkedTaskId: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateTodoInput {
  title: string;
  notes?: string;
  todoDay?: string;
  startTime: string;
  endTime: string;
  category?: string;
  priority?: TaskPriority;
}

export interface UpdateTodoInput {
  id: number;
  title?: string;
  notes?: string;
  todoDay?: string;
  startTime?: string;
  endTime?: string;
  category?: string;
  priority?: TaskPriority;
  isCompleted?: boolean;
}

export interface TodoDayCount {
  todoDay: string;
  total: number;
  completed: number;
}

export interface CopyTodosInput {
  sourceDay: string;
  targetDay: string;
  todoIds?: number[] | null;
  overwriteOverlapping: boolean;
}

export interface CopyTodosResult {
  copiedCount: number;
  overwrittenCount: number;
  todos: DailyTodo[];
}

export interface ImportResult {
  tasksCount: number;
  todosCount: number;
  safetyBackupPath: string;
}

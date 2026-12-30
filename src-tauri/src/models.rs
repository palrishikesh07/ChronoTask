use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Task {
    pub id: i64,
    pub title: String,
    pub description: String,
    pub category: String,
    pub priority: String,
    pub task_day: String,
    pub duration_minutes: i64,
    pub elapsed_seconds: i64,
    pub remaining_seconds: i64,
    pub status: String,
    pub scheduled_start: Option<String>,
    pub started_at: Option<String>,
    pub target_end_at: Option<String>,
    pub completed_at: Option<String>,
    pub warn_before_minutes: i64,
    pub warn_sent: bool,
    pub complete_notified: bool,
    pub auto_start: bool,
    pub sound_enabled: bool,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateTaskInput {
    pub title: String,
    pub description: Option<String>,
    pub category: Option<String>,
    pub priority: Option<String>,
    pub task_day: Option<String>,
    pub hours: i64,
    pub minutes: i64,
    pub scheduled_start: Option<String>,
    pub warn_before_minutes: Option<i64>,
    pub auto_start: Option<bool>,
    pub sound_enabled: Option<bool>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateTaskInput {
    pub id: i64,
    pub title: Option<String>,
    pub description: Option<String>,
    pub category: Option<String>,
    pub priority: Option<String>,
    pub task_day: Option<String>,
    pub hours: Option<i64>,
    pub minutes: Option<i64>,
    pub warn_before_minutes: Option<i64>,
    pub sound_enabled: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Category {
    pub id: i64,
    pub name: String,
    pub color: String,
    pub is_default: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DailyStat {
    pub stat_day: String,
    pub total_tasks: i64,
    pub completed_tasks: i64,
    pub overdue_tasks: i64,
    pub planned_minutes: i64,
    pub actual_seconds: i64,
    pub on_time_completed: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CategoryBreakdown {
    pub category: String,
    pub color: String,
    pub task_count: i64,
    pub completed_count: i64,
    pub planned_minutes: i64,
    pub actual_seconds: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DailyReport {
    pub day: String,
    pub summary: DailyStat,
    pub completion_rate: f64,
    pub on_time_rate: f64,
    pub current_streak: i64,
    pub categories: Vec<CategoryBreakdown>,
    pub tasks: Vec<Task>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PeriodReport {
    pub period_type: String,
    pub label: String,
    pub start_day: String,
    pub end_day: String,
    pub total_tasks: i64,
    pub completed_tasks: i64,
    pub overdue_tasks: i64,
    pub pending_tasks: i64,
    pub planned_minutes: i64,
    pub actual_seconds: i64,
    pub on_time_completed: i64,
    pub completion_rate: f64,
    pub on_time_rate: f64,
    pub avg_daily_minutes: f64,
    pub best_day: Option<String>,
    pub best_day_completed: i64,
    pub current_streak: i64,
    pub daily_breakdown: Vec<DailyStat>,
    pub categories: Vec<CategoryBreakdown>,
    pub top_tasks: Vec<Task>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NotificationEntry {
    pub id: i64,
    pub task_id: Option<i64>,
    pub task_title: String,
    pub notif_day: String,
    pub notif_type: String,
    pub message: String,
    pub is_read: bool,
    pub action_taken: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub warning_minutes_default: i64,
    pub sound_enabled: bool,
    pub alarm_ringtone: String,
    pub alarm_volume: f32,
    pub repeat_completion_alarm: bool,
    pub system_notifications_enabled: bool,
    pub bring_to_front_on_alert: bool,
    pub minimize_to_tray: bool,
    pub theme: String,
    pub auto_start_on_create: bool,
    pub default_hours: i64,
    pub default_minutes: i64,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            warning_minutes_default: 10,
            sound_enabled: true,
            alarm_ringtone: "chime".to_string(),
            alarm_volume: 0.85,
            repeat_completion_alarm: true,
            system_notifications_enabled: true,
            bring_to_front_on_alert: true,
            minimize_to_tray: true,
            theme: "dark".to_string(),
            auto_start_on_create: true,
            default_hours: 0,
            default_minutes: 30,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DbInfo {
    pub db_path: String,
    pub file_size_bytes: u64,
    pub total_tasks: i64,
    pub total_days: i64,
    pub total_sessions: i64,
    pub total_notifications: i64,
    pub oldest_day: Option<String>,
    pub newest_day: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TimerTickItem {
    pub id: i64,
    pub title: String,
    pub task_day: String,
    pub status: String,
    pub duration_minutes: i64,
    pub elapsed_seconds: i64,
    pub remaining_seconds: i64,
    pub warn_before_minutes: i64,
    pub warn_sent: bool,
    pub priority: String,
    pub category: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TimerAlertPayload {
    pub alert_id: String,
    pub task_id: i64,
    pub task_title: String,
    pub task_day: String,
    pub category: String,
    pub priority: String,
    pub alert_type: String,
    pub message: String,
    pub remaining_seconds: i64,
    pub duration_minutes: i64,
    pub ringtone: String,
    pub volume: f32,
    pub repeat: bool,
    pub sound_enabled: bool,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportResult {
    pub file_path: String,
    pub format: String,
    pub bytes: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DailyTodo {
    pub id: i64,
    pub title: String,
    pub notes: String,
    pub todo_day: String,
    pub start_time: String,
    pub end_time: String,
    pub duration_minutes: i64,
    pub category: String,
    pub priority: String,
    pub is_completed: bool,
    pub completed_at: Option<String>,
    pub linked_task_id: Option<i64>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateTodoInput {
    pub title: String,
    pub notes: Option<String>,
    pub todo_day: Option<String>,
    pub start_time: String,
    pub end_time: String,
    pub category: Option<String>,
    pub priority: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateTodoInput {
    pub id: i64,
    pub title: Option<String>,
    pub notes: Option<String>,
    pub todo_day: Option<String>,
    pub start_time: Option<String>,
    pub end_time: Option<String>,
    pub category: Option<String>,
    pub priority: Option<String>,
    pub is_completed: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TodoDayCount {
    pub todo_day: String,
    pub total: i64,
    pub completed: i64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CopyTodosInput {
    pub source_day: String,
    pub target_day: String,
    pub todo_ids: Option<Vec<i64>>,
    pub overwrite_overlapping: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CopyTodosResult {
    pub copied_count: i64,
    pub overwritten_count: i64,
    pub todos: Vec<DailyTodo>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportResult {
    pub tasks_count: i64,
    pub todos_count: i64,
    pub safety_backup_path: String,
}

use crate::audio::AlarmController;
use crate::db::{now_utc_str, today_local_str, Database};
use crate::models::{
    AppSettings, Category, CopyTodosInput, CopyTodosResult, CreateTaskInput, CreateTodoInput,
    DailyReport, DailyStat, DailyTodo, DbInfo, ExportResult, ImportResult, NotificationEntry,
    PeriodReport, Task, TimerAlertPayload, TodoDayCount, UpdateTaskInput, UpdateTodoInput,
};
use chrono::{DateTime, Local};
use std::fs;
use tauri::{AppHandle, Emitter, State};
use tauri_plugin_notification::NotificationExt;

pub struct AppState {
    pub db: Database,
    pub alarm: AlarmController,
}

#[tauri::command]
pub fn list_tasks_by_day(state: State<'_, AppState>, day: String) -> Result<Vec<Task>, String> {
    state.db.list_tasks_by_day(&day).map_err(Into::into)
}

#[tauri::command]
pub fn list_running_tasks(state: State<'_, AppState>) -> Result<Vec<Task>, String> {
    state.db.list_running_tasks().map_err(Into::into)
}

#[tauri::command]
pub fn create_task(
    app: AppHandle,
    state: State<'_, AppState>,
    input: CreateTaskInput,
) -> Result<Task, String> {
    let task = state.db.create_task(input).map_err(String::from)?;
    let _ = app.emit("tasks:changed", ());
    Ok(task)
}

#[tauri::command]
pub fn update_task(
    app: AppHandle,
    state: State<'_, AppState>,
    input: UpdateTaskInput,
) -> Result<Task, String> {
    let task = state.db.update_task(input).map_err(String::from)?;
    let _ = app.emit("tasks:changed", ());
    Ok(task)
}

#[tauri::command]
pub fn delete_task(
    app: AppHandle,
    state: State<'_, AppState>,
    id: i64,
) -> Result<(), String> {
    state.alarm.stop();
    state.db.delete_task(id).map_err(String::from)?;
    let _ = app.emit("tasks:changed", ());
    Ok(())
}

#[tauri::command]
pub fn start_task(
    app: AppHandle,
    state: State<'_, AppState>,
    id: i64,
) -> Result<Task, String> {
    let task = state.db.start_task(id).map_err(String::from)?;
    let _ = app.emit("tasks:changed", ());
    Ok(task)
}

#[tauri::command]
pub fn pause_task(
    app: AppHandle,
    state: State<'_, AppState>,
    id: i64,
) -> Result<Task, String> {
    let task = state.db.pause_task(id).map_err(String::from)?;
    let _ = app.emit("tasks:changed", ());
    Ok(task)
}

#[tauri::command]
pub fn complete_task(
    app: AppHandle,
    state: State<'_, AppState>,
    id: i64,
) -> Result<Task, String> {
    state.alarm.stop();
    let task = state.db.complete_task(id).map_err(String::from)?;
    let _ = app.emit("tasks:changed", ());
    Ok(task)
}

#[tauri::command]
pub fn reset_task(
    app: AppHandle,
    state: State<'_, AppState>,
    id: i64,
) -> Result<Task, String> {
    state.alarm.stop();
    let task = state.db.reset_task(id).map_err(String::from)?;
    let _ = app.emit("tasks:changed", ());
    Ok(task)
}

#[tauri::command]
pub fn extend_task(
    app: AppHandle,
    state: State<'_, AppState>,
    id: i64,
    extra_minutes: i64,
    resume: bool,
) -> Result<Task, String> {
    state.alarm.stop();
    let task = state
        .db
        .extend_task(id, extra_minutes, resume)
        .map_err(String::from)?;
    let _ = app.emit("tasks:changed", ());
    Ok(task)
}

#[tauri::command]
pub fn stop_alarm(state: State<'_, AppState>) {
    state.alarm.stop();
}

#[tauri::command]
pub fn play_test_alarm(
    state: State<'_, AppState>,
    ringtone: String,
    volume: f32,
) {
    state.alarm.play(&ringtone, volume, false);
}

#[tauri::command]
pub fn send_test_alert(
    app: AppHandle,
    state: State<'_, AppState>,
    alert_type: String,
) -> Result<(), String> {
    let settings = state.db.get_settings().map_err(String::from)?;
    let is_warn = alert_type == "warning_10m";
    let tone = if is_warn {
        "warning".to_string()
    } else {
        settings.alarm_ringtone.clone()
    };
    let msg = if is_warn {
        "Test 10-minute warning! Sound rings even if OS notifications are turned off.".to_string()
    } else {
        "Test task completion alarm! You can mark completed or snooze right from this alert."
            .to_string()
    };

    if settings.sound_enabled {
        state.alarm.play(&tone, settings.alarm_volume, false);
    }

    if settings.system_notifications_enabled {
        let title = if is_warn {
            "ChronoTask — Test 10m Warning"
        } else {
            "ChronoTask — Test Completion Alarm"
        };
        let _ = app.notification().builder().title(title).body(&msg).show();
    }

    let payload = TimerAlertPayload {
        alert_id: format!("test-{}", Local::now().timestamp_millis()),
        task_id: -1,
        task_title: if is_warn {
            "Sample Deep Work Task".to_string()
        } else {
            "Sample Completed Task".to_string()
        },
        task_day: today_local_str(),
        category: "Deep Focus".to_string(),
        priority: "high".to_string(),
        alert_type,
        message: msg,
        remaining_seconds: if is_warn { 600 } else { 0 },
        duration_minutes: 60,
        ringtone: tone,
        volume: settings.alarm_volume,
        repeat: false,
        sound_enabled: settings.sound_enabled,
        created_at: now_utc_str(),
    };

    let _ = app.emit("timer:alert", &payload);
    Ok(())
}

#[tauri::command]
pub fn get_daily_report(state: State<'_, AppState>, day: String) -> Result<DailyReport, String> {
    state.db.get_daily_report(&day).map_err(Into::into)
}

#[tauri::command]
pub fn get_weekly_report(
    state: State<'_, AppState>,
    reference_day: String,
) -> Result<PeriodReport, String> {
    state
        .db
        .get_weekly_report(&reference_day)
        .map_err(Into::into)
}

#[tauri::command]
pub fn get_monthly_report(
    state: State<'_, AppState>,
    year: i32,
    month: u32,
) -> Result<PeriodReport, String> {
    state.db.get_monthly_report(year, month).map_err(Into::into)
}

#[tauri::command]
pub fn list_month_stats(
    state: State<'_, AppState>,
    year: i32,
    month: u32,
) -> Result<Vec<DailyStat>, String> {
    state.db.list_month_stats(year, month).map_err(Into::into)
}

#[tauri::command]
pub fn list_categories(state: State<'_, AppState>) -> Result<Vec<Category>, String> {
    state.db.list_categories().map_err(Into::into)
}

#[tauri::command]
pub fn create_category(
    state: State<'_, AppState>,
    name: String,
    color: String,
) -> Result<Category, String> {
    state.db.create_category(name, color).map_err(Into::into)
}

#[tauri::command]
pub fn delete_category(state: State<'_, AppState>, id: i64) -> Result<(), String> {
    state.db.delete_category(id).map_err(Into::into)
}

#[tauri::command]
pub fn list_notifications(
    state: State<'_, AppState>,
    limit: Option<i64>,
) -> Result<Vec<NotificationEntry>, String> {
    state
        .db
        .list_notifications(limit.unwrap_or(100))
        .map_err(Into::into)
}

#[tauri::command]
pub fn unread_notification_count(state: State<'_, AppState>) -> Result<i64, String> {
    state.db.unread_notification_count().map_err(Into::into)
}

#[tauri::command]
pub fn mark_notifications_read(
    state: State<'_, AppState>,
    id: Option<i64>,
) -> Result<(), String> {
    state.db.mark_notifications_read(id).map_err(Into::into)
}

#[tauri::command]
pub fn clear_notifications(state: State<'_, AppState>) -> Result<(), String> {
    state.db.clear_notifications().map_err(Into::into)
}

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> Result<AppSettings, String> {
    state.db.get_settings().map_err(Into::into)
}

#[tauri::command]
pub fn update_settings(
    state: State<'_, AppState>,
    settings: AppSettings,
) -> Result<AppSettings, String> {
    state.db.update_settings(settings).map_err(Into::into)
}

#[tauri::command]
pub fn get_db_info(state: State<'_, AppState>) -> Result<DbInfo, String> {
    state.db.get_db_info().map_err(Into::into)
}

#[tauri::command]
pub fn optimize_db(state: State<'_, AppState>) -> Result<(), String> {
    state.db.optimize_db().map_err(Into::into)
}

fn csv_escape(s: &str) -> String {
    if s.contains(',') || s.contains('"') || s.contains('\n') || s.contains('\r') {
        format!("\"{}\"", s.replace('"', "\"\""))
    } else {
        s.to_string()
    }
}

fn local_filename_stamp() -> String {
    Local::now().format("%Y-%m-%d_%H-%M-%S").to_string()
}

fn to_local_readable(rfc3339: &str) -> String {
    DateTime::parse_from_rfc3339(rfc3339)
        .map(|dt| dt.with_timezone(&Local).format("%Y-%m-%d %H:%M:%S %:z").to_string())
        .unwrap_or_else(|_| rfc3339.to_string())
}

fn to_local_opt(opt: &Option<String>) -> Option<String> {
    opt.as_deref().map(|s| {
        DateTime::parse_from_rfc3339(s)
            .map(|dt| dt.with_timezone(&Local).to_rfc3339())
            .unwrap_or_else(|_| s.to_string())
    })
}

fn to_local_rfc3339(s: &str) -> String {
    DateTime::parse_from_rfc3339(s)
        .map(|dt| dt.with_timezone(&Local).to_rfc3339())
        .unwrap_or_else(|_| s.to_string())
}

#[tauri::command]
pub fn export_report(
    state: State<'_, AppState>,
    format: String,
    start_day: String,
    end_day: String,
    label: String,
) -> Result<ExportResult, String> {
    let base_dir = dirs::download_dir()
        .or_else(dirs::document_dir)
        .or_else(dirs::home_dir)
        .ok_or_else(|| "Could not determine Downloads directory".to_string())?;
    fs::create_dir_all(&base_dir).map_err(|e| e.to_string())?;

    let safe_label: String = label
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '_' })
        .collect();
    let now_local = Local::now();
    let stamp = local_filename_stamp();
    let exported_local_readable = now_local.format("%Y-%m-%d %H:%M:%S %:z").to_string();

    let (ext, content) = if format == "json" {
        let mut tasks = state
            .db
            .list_tasks_range(&start_day, &end_day)
            .map_err(String::from)?;
        for t in &mut tasks {
            t.started_at = to_local_opt(&t.started_at);
            t.target_end_at = to_local_opt(&t.target_end_at);
            t.completed_at = to_local_opt(&t.completed_at);
            t.created_at = to_local_rfc3339(&t.created_at);
            t.updated_at = to_local_rfc3339(&t.updated_at);
        }
        let json = serde_json::to_string_pretty(&serde_json::json!({
            "app": "ChronoTask",
            "period": label,
            "startDay": start_day,
            "endDay": end_day,
            "exportedAt": now_local.to_rfc3339(),
            "exportedAtLocal": exported_local_readable,
            "timezoneOffset": now_local.format("%:z").to_string(),
            "tasks": tasks,
        }))
        .map_err(|e| e.to_string())?;
        ("json", json)
    } else {
        let tasks = state
            .db
            .list_tasks_range(&start_day, &end_day)
            .map_err(String::from)?;
        let mut out = String::from(
            "Day,Title,Category,Priority,Status,PlannedMinutes,ElapsedMinutes,WarnBeforeMin,CompletedAtLocal,ExportedAtLocal\n",
        );
        for t in tasks {
            let elapsed_min = (t.elapsed_seconds as f64) / 60.0;
            let completed_local = t
                .completed_at
                .as_deref()
                .map(to_local_readable)
                .unwrap_or_default();
            out.push_str(&format!(
                "{},{},{},{},{},{},{:.1},{},{},{}\n",
                csv_escape(&t.task_day),
                csv_escape(&t.title),
                csv_escape(&t.category),
                csv_escape(&t.priority),
                csv_escape(&t.status),
                t.duration_minutes,
                elapsed_min,
                t.warn_before_minutes,
                csv_escape(&completed_local),
                csv_escape(&exported_local_readable),
            ));
        }
        ("csv", out)
    };

    let filename = format!("ChronoTask_{}_{}.{}", safe_label, stamp, ext);
    let path = base_dir.join(filename);
    let bytes = content.len();
    fs::write(&path, content).map_err(|e| e.to_string())?;

    Ok(ExportResult {
        file_path: path.to_string_lossy().to_string(),
        format: ext.to_string(),
        bytes,
    })
}

#[tauri::command]
pub fn export_full_backup(state: State<'_, AppState>) -> Result<ExportResult, String> {
    let base_dir = dirs::download_dir()
        .or_else(dirs::document_dir)
        .or_else(dirs::home_dir)
        .ok_or_else(|| "Could not determine Downloads directory".to_string())?;
    fs::create_dir_all(&base_dir).map_err(|e| e.to_string())?;

    let content = state.db.export_all_json().map_err(String::from)?;
    let stamp = local_filename_stamp();
    let path = base_dir.join(format!("ChronoTask_Backup_{}.json", stamp));
    let bytes = content.len();
    fs::write(&path, content).map_err(|e| e.to_string())?;

    Ok(ExportResult {
        file_path: path.to_string_lossy().to_string(),
        format: "json".to_string(),
        bytes,
    })
}

#[tauri::command]
pub fn list_todos_by_day(state: State<'_, AppState>, day: String) -> Result<Vec<DailyTodo>, String> {
    state.db.list_todos_by_day(&day).map_err(Into::into)
}

#[tauri::command]
pub fn create_todo(
    app: AppHandle,
    state: State<'_, AppState>,
    input: CreateTodoInput,
) -> Result<DailyTodo, String> {
    let todo = state.db.create_todo(input).map_err(String::from)?;
    let _ = app.emit("todos:changed", ());
    Ok(todo)
}

#[tauri::command]
pub fn update_todo(
    app: AppHandle,
    state: State<'_, AppState>,
    input: UpdateTodoInput,
) -> Result<DailyTodo, String> {
    let todo = state.db.update_todo(input).map_err(String::from)?;
    let _ = app.emit("todos:changed", ());
    Ok(todo)
}

#[tauri::command]
pub fn toggle_todo(
    app: AppHandle,
    state: State<'_, AppState>,
    id: i64,
) -> Result<DailyTodo, String> {
    let todo = state.db.toggle_todo(id).map_err(String::from)?;
    let _ = app.emit("todos:changed", ());
    Ok(todo)
}

#[tauri::command]
pub fn delete_todo(
    app: AppHandle,
    state: State<'_, AppState>,
    id: i64,
) -> Result<(), String> {
    state.db.delete_todo(id).map_err(String::from)?;
    let _ = app.emit("todos:changed", ());
    Ok(())
}

#[tauri::command]
pub fn start_timer_from_todo(
    app: AppHandle,
    state: State<'_, AppState>,
    todo_id: i64,
) -> Result<Task, String> {
    let task = state.db.start_timer_from_todo(todo_id).map_err(String::from)?;
    let _ = app.emit("tasks:changed", ());
    let _ = app.emit("todos:changed", ());
    Ok(task)
}

#[tauri::command]
pub fn list_todo_month_counts(
    state: State<'_, AppState>,
    year: i32,
    month: u32,
) -> Result<Vec<TodoDayCount>, String> {
    state
        .db
        .list_todo_month_counts(year, month)
        .map_err(Into::into)
}

#[tauri::command]
pub fn copy_todos_from_day(
    app: AppHandle,
    state: State<'_, AppState>,
    input: CopyTodosInput,
) -> Result<CopyTodosResult, String> {
    let result = state.db.copy_todos_from_day(input).map_err(String::from)?;
    let _ = app.emit("todos:changed", ());
    Ok(result)
}

#[tauri::command]
pub fn set_all_todos_completed(
    app: AppHandle,
    state: State<'_, AppState>,
    day: String,
    completed: bool,
) -> Result<Vec<DailyTodo>, String> {
    let rows = state
        .db
        .set_all_todos_completed(&day, completed)
        .map_err(String::from)?;
    let _ = app.emit("todos:changed", ());
    Ok(rows)
}

#[tauri::command]
pub fn clear_completed_todos(
    app: AppHandle,
    state: State<'_, AppState>,
    day: String,
) -> Result<i64, String> {
    let deleted = state
        .db
        .clear_completed_todos(&day)
        .map_err(String::from)?;
    let _ = app.emit("todos:changed", ());
    Ok(deleted)
}

#[tauri::command]
pub fn export_sqlite_backup(state: State<'_, AppState>) -> Result<ExportResult, String> {
    let base_dir = dirs::download_dir()
        .or_else(dirs::document_dir)
        .or_else(dirs::home_dir)
        .ok_or_else(|| "Could not determine Downloads directory".to_string())?;
    fs::create_dir_all(&base_dir).map_err(|e| e.to_string())?;

    let stamp = local_filename_stamp();
    let path = base_dir.join(format!("ChronoTask_Backup_{}.db", stamp));
    let bytes = state.db.export_sqlite_backup(&path).map_err(String::from)?;

    Ok(ExportResult {
        file_path: path.to_string_lossy().to_string(),
        format: "db".to_string(),
        bytes,
    })
}

#[tauri::command]
pub fn import_sqlite_backup(
    app: AppHandle,
    state: State<'_, AppState>,
    data: Vec<u8>,
) -> Result<ImportResult, String> {
    state.alarm.stop();
    let res = state.db.import_sqlite_backup(&data).map_err(String::from)?;
    let _ = app.emit("tasks:changed", ());
    let _ = app.emit("todos:changed", ());
    Ok(res)
}

use crate::models::{
    AppSettings, Category, CategoryBreakdown, CopyTodosInput, CopyTodosResult, CreateTaskInput,
    CreateTodoInput, DailyReport, DailyStat, DailyTodo, DbInfo, ImportResult, NotificationEntry,
    PeriodReport, Task, TodoDayCount, UpdateTaskInput, UpdateTodoInput,
};
use chrono::{DateTime, Datelike, Duration, Local, NaiveDate, Utc};
use rusqlite::{params, Connection, OptionalExtension, Row};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use thiserror::Error;

#[derive(Error, Debug)]
pub enum DbError {
    #[error("Database error: {0}")]
    Sql(#[from] rusqlite::Error),
    #[error("IO error: {0}")]
    Io(#[from] std::io::Error),
    #[error("Serialization error: {0}")]
    Serde(#[from] serde_json::Error),
    #[error("Validation error: {0}")]
    Validation(String),
    #[error("Task not found: {0}")]
    NotFound(i64),
    #[error("Lock error")]
    Lock,
}

impl From<DbError> for String {
    fn from(err: DbError) -> Self {
        err.to_string()
    }
}

#[derive(Clone)]
pub struct Database {
    conn: Arc<Mutex<Connection>>,
    pub path: PathBuf,
}

pub fn today_local_str() -> String {
    Local::now().format("%Y-%m-%d").to_string()
}

pub fn now_utc_str() -> String {
    Utc::now().to_rfc3339()
}

fn parse_rfc3339(s: &str) -> Option<DateTime<Utc>> {
    DateTime::parse_from_rfc3339(s)
        .ok()
        .map(|dt| dt.with_timezone(&Utc))
}

fn map_todo_row(row: &Row<'_>) -> rusqlite::Result<DailyTodo> {
    Ok(DailyTodo {
        id: row.get(0)?,
        title: row.get(1)?,
        notes: row.get(2)?,
        todo_day: row.get(3)?,
        start_time: row.get(4)?,
        end_time: row.get(5)?,
        duration_minutes: row.get(6)?,
        category: row.get(7)?,
        priority: row.get(8)?,
        is_completed: row.get::<_, i64>(9)? != 0,
        completed_at: row.get(10)?,
        linked_task_id: row.get(11)?,
        created_at: row.get(12)?,
        updated_at: row.get(13)?,
    })
}

const TODO_SELECT: &str = "
    SELECT id, title, notes, todo_day, start_time, end_time,
           duration_minutes, category, priority, is_completed,
           completed_at, linked_task_id, created_at, updated_at
    FROM daily_todos
";

fn parse_hhmm(value: &str) -> Result<(i64, String), DbError> {
    let trimmed = value.trim();
    let parts: Vec<&str> = trimmed.split(':').collect();
    if parts.len() != 2 {
        return Err(DbError::Validation(
            "Invalid time format (expected HH:MM)".into(),
        ));
    }
    let h: i64 = parts[0]
        .parse()
        .map_err(|_| DbError::Validation("Invalid hour in time".into()))?;
    let m: i64 = parts[1]
        .parse()
        .map_err(|_| DbError::Validation("Invalid minute in time".into()))?;
    if !(0..=23).contains(&h) || !(0..=59).contains(&m) {
        return Err(DbError::Validation(
            "Time must be between 00:00 and 23:59".into(),
        ));
    }
    Ok((h * 60 + m, format!("{:02}:{:02}", h, m)))
}

fn map_task_row(row: &Row<'_>) -> rusqlite::Result<Task> {
    Ok(Task {
        id: row.get(0)?,
        title: row.get(1)?,
        description: row.get(2)?,
        category: row.get(3)?,
        priority: row.get(4)?,
        task_day: row.get(5)?,
        duration_minutes: row.get(6)?,
        elapsed_seconds: row.get(7)?,
        remaining_seconds: row.get(8)?,
        status: row.get(9)?,
        scheduled_start: row.get(10)?,
        started_at: row.get(11)?,
        target_end_at: row.get(12)?,
        completed_at: row.get(13)?,
        warn_before_minutes: row.get(14)?,
        warn_sent: row.get::<_, i64>(15)? != 0,
        complete_notified: row.get::<_, i64>(16)? != 0,
        auto_start: row.get::<_, i64>(17)? != 0,
        sound_enabled: row.get::<_, i64>(18)? != 0,
        created_at: row.get(19)?,
        updated_at: row.get(20)?,
    })
}

const TASK_SELECT: &str = "
    SELECT id, title, description, category, priority, task_day,
           duration_minutes, elapsed_seconds, remaining_seconds, status,
           scheduled_start, started_at, target_end_at, completed_at,
           warn_before_minutes, warn_sent, complete_notified, auto_start,
           sound_enabled, created_at, updated_at
    FROM tasks
";

impl Database {
    pub fn open(path: PathBuf) -> Result<Self, DbError> {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)?;
        }
        let conn = Connection::open(&path)?;
        conn.execute_batch(
            "
            PRAGMA journal_mode = WAL;
            PRAGMA synchronous = NORMAL;
            PRAGMA foreign_keys = ON;
            PRAGMA busy_timeout = 5000;
            PRAGMA temp_store = MEMORY;
            ",
        )?;

        let db = Self {
            conn: Arc::new(Mutex::new(conn)),
            path,
        };
        db.init_schema()?;
        Ok(db)
    }

    fn init_schema(&self) -> Result<(), DbError> {
        let conn = self.conn.lock().map_err(|_| DbError::Lock)?;
        conn.execute_batch(
            "
            CREATE TABLE IF NOT EXISTS tasks (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                category TEXT NOT NULL DEFAULT 'Work',
                priority TEXT NOT NULL DEFAULT 'medium',
                task_day TEXT NOT NULL,
                duration_minutes INTEGER NOT NULL,
                elapsed_seconds INTEGER NOT NULL DEFAULT 0,
                remaining_seconds INTEGER NOT NULL,
                status TEXT NOT NULL DEFAULT 'pending',
                scheduled_start TEXT,
                started_at TEXT,
                target_end_at TEXT,
                completed_at TEXT,
                warn_before_minutes INTEGER NOT NULL DEFAULT 10,
                warn_sent INTEGER NOT NULL DEFAULT 0,
                complete_notified INTEGER NOT NULL DEFAULT 0,
                auto_start INTEGER NOT NULL DEFAULT 0,
                sound_enabled INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            -- Day-wise indexes for scaling smoothly to large historical datasets
            CREATE INDEX IF NOT EXISTS idx_tasks_day_status ON tasks(task_day, status);
            CREATE INDEX IF NOT EXISTS idx_tasks_day ON tasks(task_day);
            CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
            CREATE INDEX IF NOT EXISTS idx_tasks_category_day ON tasks(category, task_day);

            CREATE TABLE IF NOT EXISTS timer_sessions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                task_id INTEGER NOT NULL,
                session_day TEXT NOT NULL,
                started_at TEXT NOT NULL,
                ended_at TEXT,
                duration_seconds INTEGER NOT NULL DEFAULT 0,
                session_type TEXT NOT NULL DEFAULT 'focus',
                FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_sessions_day ON timer_sessions(session_day);
            CREATE INDEX IF NOT EXISTS idx_sessions_task ON timer_sessions(task_id);

            -- Materialized day-wise rollup table for instant weekly/monthly reports
            CREATE TABLE IF NOT EXISTS daily_stats (
                stat_day TEXT PRIMARY KEY,
                total_tasks INTEGER NOT NULL DEFAULT 0,
                completed_tasks INTEGER NOT NULL DEFAULT 0,
                overdue_tasks INTEGER NOT NULL DEFAULT 0,
                planned_minutes INTEGER NOT NULL DEFAULT 0,
                actual_seconds INTEGER NOT NULL DEFAULT 0,
                on_time_completed INTEGER NOT NULL DEFAULT 0,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS notifications_log (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                task_id INTEGER,
                task_title TEXT NOT NULL,
                notif_day TEXT NOT NULL,
                notif_type TEXT NOT NULL,
                message TEXT NOT NULL,
                is_read INTEGER NOT NULL DEFAULT 0,
                action_taken TEXT,
                created_at TEXT NOT NULL,
                FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE SET NULL
            );

            CREATE INDEX IF NOT EXISTS idx_notifs_day ON notifications_log(notif_day);
            CREATE INDEX IF NOT EXISTS idx_notifs_unread ON notifications_log(is_read);

            CREATE TABLE IF NOT EXISTS categories (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL UNIQUE,
                color TEXT NOT NULL,
                is_default INTEGER NOT NULL DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS daily_todos (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                notes TEXT NOT NULL DEFAULT '',
                todo_day TEXT NOT NULL,
                start_time TEXT NOT NULL,
                end_time TEXT NOT NULL,
                duration_minutes INTEGER NOT NULL,
                category TEXT NOT NULL DEFAULT 'Work',
                priority TEXT NOT NULL DEFAULT 'medium',
                is_completed INTEGER NOT NULL DEFAULT 0,
                completed_at TEXT,
                linked_task_id INTEGER,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_todos_day_time ON daily_todos(todo_day, start_time, end_time);
            ",
        )?;

        // Seed default categories once
        let count: i64 = conn.query_row("SELECT COUNT(*) FROM categories", [], |r| r.get(0))?;
        if count == 0 {
            let defaults = [
                ("Work", "#6366f1"),
                ("Deep Focus", "#8b5cf6"),
                ("Personal", "#10b981"),
                ("Study", "#0ea5e9"),
                ("Meeting", "#f59e0b"),
                ("Health", "#ec4899"),
            ];
            for (name, color) in defaults {
                conn.execute(
                    "INSERT OR IGNORE INTO categories (name, color, is_default) VALUES (?1, ?2, 1)",
                    params![name, color],
                )?;
            }
        }

        // Seed default settings if absent
        let settings_exists: i64 = conn.query_row(
            "SELECT COUNT(*) FROM settings WHERE key = 'app_settings'",
            [],
            |r| r.get(0),
        )?;
        if settings_exists == 0 {
            let default_json = serde_json::to_string(&AppSettings::default())?;
            conn.execute(
                "INSERT INTO settings (key, value) VALUES ('app_settings', ?1)",
                params![default_json],
            )?;
        }

        Ok(())
    }

    pub fn recompute_daily_stat_inner(conn: &Connection, day: &str) -> Result<(), DbError> {
        let row: (i64, i64, i64, i64, i64, i64) = conn.query_row(
            "
            SELECT
                COUNT(*),
                COALESCE(SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END), 0),
                COALESCE(SUM(CASE WHEN status = 'overdue' THEN 1 ELSE 0 END), 0),
                COALESCE(SUM(duration_minutes), 0),
                COALESCE(SUM(elapsed_seconds), 0),
                COALESCE(SUM(CASE WHEN status = 'completed' AND elapsed_seconds <= duration_minutes * 60 + 60 THEN 1 ELSE 0 END), 0)
            FROM tasks
            WHERE task_day = ?1 AND status != 'cancelled'
            ",
            params![day],
            |r| {
                Ok((
                    r.get(0)?,
                    r.get(1)?,
                    r.get(2)?,
                    r.get(3)?,
                    r.get(4)?,
                    r.get(5)?,
                ))
            },
        )?;

        if row.0 == 0 {
            conn.execute("DELETE FROM daily_stats WHERE stat_day = ?1", params![day])?;
        } else {
            let now = now_utc_str();
            conn.execute(
                "
                INSERT INTO daily_stats (
                    stat_day, total_tasks, completed_tasks, overdue_tasks,
                    planned_minutes, actual_seconds, on_time_completed, updated_at
                )
                VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
                ON CONFLICT(stat_day) DO UPDATE SET
                    total_tasks = excluded.total_tasks,
                    completed_tasks = excluded.completed_tasks,
                    overdue_tasks = excluded.overdue_tasks,
                    planned_minutes = excluded.planned_minutes,
                    actual_seconds = excluded.actual_seconds,
                    on_time_completed = excluded.on_time_completed,
                    updated_at = excluded.updated_at
                ",
                params![day, row.0, row.1, row.2, row.3, row.4, row.5, now],
            )?;
        }
        Ok(())
    }

    pub fn get_settings(&self) -> Result<AppSettings, DbError> {
        let conn = self.conn.lock().map_err(|_| DbError::Lock)?;
        let val: Option<String> = conn
            .query_row(
                "SELECT value FROM settings WHERE key = 'app_settings'",
                [],
                |r| r.get(0),
            )
            .optional()?;
        if let Some(json) = val {
            Ok(serde_json::from_str(&json).unwrap_or_default())
        } else {
            Ok(AppSettings::default())
        }
    }

    pub fn update_settings(&self, settings: AppSettings) -> Result<AppSettings, DbError> {
        let conn = self.conn.lock().map_err(|_| DbError::Lock)?;
        let json = serde_json::to_string(&settings)?;
        conn.execute(
            "INSERT INTO settings (key, value) VALUES ('app_settings', ?1)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![json],
        )?;
        Ok(settings)
    }

    pub fn list_categories(&self) -> Result<Vec<Category>, DbError> {
        let conn = self.conn.lock().map_err(|_| DbError::Lock)?;
        let mut stmt =
            conn.prepare("SELECT id, name, color, is_default FROM categories ORDER BY id ASC")?;
        let rows = stmt
            .query_map([], |r| {
                Ok(Category {
                    id: r.get(0)?,
                    name: r.get(1)?,
                    color: r.get(2)?,
                    is_default: r.get::<_, i64>(3)? != 0,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    pub fn create_category(&self, name: String, color: String) -> Result<Category, DbError> {
        let clean_name = name.trim().to_string();
        if clean_name.is_empty() {
            return Err(DbError::Validation("Category name cannot be empty".into()));
        }
        let conn = self.conn.lock().map_err(|_| DbError::Lock)?;
        conn.execute(
            "INSERT INTO categories (name, color, is_default) VALUES (?1, ?2, 0)",
            params![clean_name, color],
        )?;
        let id = conn.last_insert_rowid();
        Ok(Category {
            id,
            name: clean_name,
            color,
            is_default: false,
        })
    }

    pub fn delete_category(&self, id: i64) -> Result<(), DbError> {
        let conn = self.conn.lock().map_err(|_| DbError::Lock)?;
        conn.execute(
            "DELETE FROM categories WHERE id = ?1 AND is_default = 0",
            params![id],
        )?;
        Ok(())
    }

    pub fn create_task(&self, input: CreateTaskInput) -> Result<Task, DbError> {
        let title = input.title.trim().to_string();
        if title.is_empty() {
            return Err(DbError::Validation("Task title is required".into()));
        }
        let hours = input.hours.clamp(0, 72);
        let minutes = input.minutes.clamp(0, 59);
        let total_minutes = hours * 60 + minutes;
        if total_minutes <= 0 {
            return Err(DbError::Validation(
                "Task duration must be at least 1 minute".into(),
            ));
        }

        let settings = self.get_settings()?;
        let task_day = input
            .task_day
            .filter(|d| !d.trim().is_empty())
            .unwrap_or_else(today_local_str);
        // Validate date format
        NaiveDate::parse_from_str(&task_day, "%Y-%m-%d")
            .map_err(|_| DbError::Validation("Invalid task day format (expected YYYY-MM-DD)".into()))?;

        let category = input
            .category
            .filter(|c| !c.trim().is_empty())
            .unwrap_or_else(|| "Work".to_string());
        let priority = input
            .priority
            .filter(|p| matches!(p.as_str(), "low" | "medium" | "high" | "urgent"))
            .unwrap_or_else(|| "medium".to_string());
        let warn_before = input
            .warn_before_minutes
            .unwrap_or(settings.warning_minutes_default)
            .clamp(0, 180);
        let auto_start = input.auto_start.unwrap_or(settings.auto_start_on_create);
        let sound_enabled = input.sound_enabled.unwrap_or(settings.sound_enabled);
        let description = input.description.unwrap_or_default().trim().to_string();

        let total_seconds = total_minutes * 60;
        let now_dt = Utc::now();
        let now = now_dt.to_rfc3339();

        let (status, started_at, target_end_at, warn_sent) = if auto_start {
            let end_dt = now_dt + Duration::seconds(total_seconds);
            // Only skip 10m warning if total duration is already <= warn_before (avoid immediate warning on creation)
            let pre_warned = if warn_before == 0 || total_seconds <= warn_before * 60 {
                1
            } else {
                0
            };
            (
                "running",
                Some(now.clone()),
                Some(end_dt.to_rfc3339()),
                pre_warned,
            )
        } else {
            let pre_warned = if warn_before == 0 || total_seconds <= warn_before * 60 {
                1
            } else {
                0
            };
            ("pending", None, None, pre_warned)
        };

        let conn = self.conn.lock().map_err(|_| DbError::Lock)?;
        conn.execute(
            "
            INSERT INTO tasks (
                title, description, category, priority, task_day,
                duration_minutes, elapsed_seconds, remaining_seconds, status,
                scheduled_start, started_at, target_end_at, completed_at,
                warn_before_minutes, warn_sent, complete_notified, auto_start,
                sound_enabled, created_at, updated_at
            ) VALUES (
                ?1, ?2, ?3, ?4, ?5,
                ?6, 0, ?7, ?8,
                ?9, ?10, ?11, NULL,
                ?12, ?13, 0, ?14,
                ?15, ?16, ?16
            )
            ",
            params![
                title,
                description,
                category,
                priority,
                task_day,
                total_minutes,
                total_seconds,
                status,
                input.scheduled_start,
                started_at,
                target_end_at,
                warn_before,
                warn_sent,
                if auto_start { 1 } else { 0 },
                if sound_enabled { 1 } else { 0 },
                now
            ],
        )?;

        let id = conn.last_insert_rowid();

        if auto_start {
            conn.execute(
                "INSERT INTO timer_sessions (task_id, session_day, started_at, session_type)
                 VALUES (?1, ?2, ?3, 'focus')",
                params![id, today_local_str(), now],
            )?;
        }

        Self::recompute_daily_stat_inner(&conn, &task_day)?;
        let task = conn.query_row(
            &format!("{TASK_SELECT} WHERE id = ?1"),
            params![id],
            map_task_row,
        )?;
        Ok(task)
    }

    pub fn update_task(&self, input: UpdateTaskInput) -> Result<Task, DbError> {
        let conn = self.conn.lock().map_err(|_| DbError::Lock)?;
        let existing: Task = conn
            .query_row(
                &format!("{TASK_SELECT} WHERE id = ?1"),
                params![input.id],
                map_task_row,
            )
            .optional()?
            .ok_or(DbError::NotFound(input.id))?;

        let title = input
            .title
            .map(|t| t.trim().to_string())
            .filter(|t| !t.is_empty())
            .unwrap_or(existing.title);
        let description = input
            .description
            .map(|d| d.trim().to_string())
            .unwrap_or(existing.description);
        let category = input.category.unwrap_or(existing.category);
        let priority = input
            .priority
            .filter(|p| matches!(p.as_str(), "low" | "medium" | "high" | "urgent"))
            .unwrap_or(existing.priority);
        let new_day = input.task_day.unwrap_or_else(|| existing.task_day.clone());
        let warn_before = input
            .warn_before_minutes
            .map(|w| w.clamp(0, 180))
            .unwrap_or(existing.warn_before_minutes);
        let sound_enabled = input.sound_enabled.unwrap_or(existing.sound_enabled);

        let duration_minutes = if input.hours.is_some() || input.minutes.is_some() {
            let h = input
                .hours
                .unwrap_or(existing.duration_minutes / 60)
                .clamp(0, 72);
            let m = input
                .minutes
                .unwrap_or(existing.duration_minutes % 60)
                .clamp(0, 59);
            let total = h * 60 + m;
            if total <= 0 {
                return Err(DbError::Validation(
                    "Duration must be at least 1 minute".into(),
                ));
            }
            total
        } else {
            existing.duration_minutes
        };

        let new_total_seconds = duration_minutes * 60;
        let remaining_seconds = (new_total_seconds - existing.elapsed_seconds).max(0);
        let now_dt = Utc::now();
        let target_end_at = if existing.status == "running" {
            Some((now_dt + Duration::seconds(remaining_seconds)).to_rfc3339())
        } else {
            existing.target_end_at.clone()
        };

        let warn_sent = if warn_before == 0 || new_total_seconds <= warn_before * 60 {
            1
        } else if remaining_seconds > warn_before * 60 {
            0
        } else if existing.warn_sent {
            1
        } else {
            0
        };

        let now = now_dt.to_rfc3339();
        conn.execute(
            "
            UPDATE tasks SET
                title = ?1, description = ?2, category = ?3, priority = ?4,
                task_day = ?5, duration_minutes = ?6, remaining_seconds = ?7,
                target_end_at = ?8, warn_before_minutes = ?9, warn_sent = ?10,
                sound_enabled = ?11, updated_at = ?12
            WHERE id = ?13
            ",
            params![
                title,
                description,
                category,
                priority,
                new_day,
                duration_minutes,
                remaining_seconds,
                target_end_at,
                warn_before,
                warn_sent,
                if sound_enabled { 1 } else { 0 },
                now,
                input.id
            ],
        )?;

        if existing.task_day != new_day {
            Self::recompute_daily_stat_inner(&conn, &existing.task_day)?;
        }
        Self::recompute_daily_stat_inner(&conn, &new_day)?;

        let task = conn.query_row(
            &format!("{TASK_SELECT} WHERE id = ?1"),
            params![input.id],
            map_task_row,
        )?;
        Ok(task)
    }

    pub fn delete_task(&self, id: i64) -> Result<(), DbError> {
        let conn = self.conn.lock().map_err(|_| DbError::Lock)?;
        let day: Option<String> = conn
            .query_row("SELECT task_day FROM tasks WHERE id = ?1", params![id], |r| {
                r.get(0)
            })
            .optional()?;
        conn.execute("DELETE FROM tasks WHERE id = ?1", params![id])?;
        if let Some(d) = day {
            Self::recompute_daily_stat_inner(&conn, &d)?;
        }
        Ok(())
    }

    pub fn list_tasks_by_day(&self, day: &str) -> Result<Vec<Task>, DbError> {
        let conn = self.conn.lock().map_err(|_| DbError::Lock)?;
        let mut stmt = conn.prepare(&format!(
            "{TASK_SELECT}
             WHERE task_day = ?1
             ORDER BY
                CASE status
                    WHEN 'running' THEN 0
                    WHEN 'overdue' THEN 1
                    WHEN 'paused' THEN 2
                    WHEN 'pending' THEN 3
                    WHEN 'completed' THEN 4
                    ELSE 5
                END,
                CASE priority
                    WHEN 'urgent' THEN 0
                    WHEN 'high' THEN 1
                    WHEN 'medium' THEN 2
                    ELSE 3
                END,
                id DESC"
        ))?;
        let rows = stmt
            .query_map(params![day], map_task_row)?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    pub fn list_running_tasks(&self) -> Result<Vec<Task>, DbError> {
        let conn = self.conn.lock().map_err(|_| DbError::Lock)?;
        let mut stmt = conn.prepare(&format!(
            "{TASK_SELECT} WHERE status = 'running' ORDER BY id ASC"
        ))?;
        let rows = stmt
            .query_map([], map_task_row)?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    pub fn start_task(&self, id: i64) -> Result<Task, DbError> {
        let conn = self.conn.lock().map_err(|_| DbError::Lock)?;
        let task: Task = conn
            .query_row(
                &format!("{TASK_SELECT} WHERE id = ?1"),
                params![id],
                map_task_row,
            )
            .optional()?
            .ok_or(DbError::NotFound(id))?;

        if task.status == "running" {
            return Ok(task);
        }

        let now_dt = Utc::now();
        let now = now_dt.to_rfc3339();
        let rem = if task.remaining_seconds > 0 {
            task.remaining_seconds
        } else {
            task.duration_minutes * 60
        };
        let elapsed = if task.remaining_seconds > 0 {
            task.elapsed_seconds
        } else {
            0
        };
        let end_at = (now_dt + Duration::seconds(rem)).to_rfc3339();
        let warn_sent = if task.warn_before_minutes == 0
            || task.duration_minutes * 60 <= task.warn_before_minutes * 60
        {
            1
        } else if rem > task.warn_before_minutes * 60 {
            0
        } else if task.warn_sent {
            1
        } else {
            0
        };

        conn.execute(
            "
            UPDATE tasks SET
                status = 'running',
                started_at = ?1,
                target_end_at = ?2,
                elapsed_seconds = ?3,
                remaining_seconds = ?4,
                completed_at = NULL,
                warn_sent = ?5,
                complete_notified = 0,
                updated_at = ?1
            WHERE id = ?6
            ",
            params![now, end_at, elapsed, rem, warn_sent, id],
        )?;

        conn.execute(
            "INSERT INTO timer_sessions (task_id, session_day, started_at, session_type)
             VALUES (?1, ?2, ?3, 'focus')",
            params![id, today_local_str(), now],
        )?;

        Self::recompute_daily_stat_inner(&conn, &task.task_day)?;
        let updated = conn.query_row(
            &format!("{TASK_SELECT} WHERE id = ?1"),
            params![id],
            map_task_row,
        )?;
        Ok(updated)
    }

    fn close_open_sessions(conn: &Connection, task_id: i64, now_dt: DateTime<Utc>) -> Result<(), DbError> {
        let now_str = now_dt.to_rfc3339();
        let mut stmt = conn.prepare(
            "SELECT id, started_at FROM timer_sessions WHERE task_id = ?1 AND ended_at IS NULL",
        )?;
        let open: Vec<(i64, String)> = stmt
            .query_map(params![task_id], |r| Ok((r.get(0)?, r.get(1)?)))?
            .collect::<Result<Vec<_>, _>>()?;
        drop(stmt);

        for (sid, started_str) in open {
            let dur = parse_rfc3339(&started_str)
                .map(|s| (now_dt - s).num_seconds().max(0))
                .unwrap_or(0);
            conn.execute(
                "UPDATE timer_sessions SET ended_at = ?1, duration_seconds = ?2 WHERE id = ?3",
                params![now_str, dur, sid],
            )?;
        }
        Ok(())
    }

    pub fn pause_task(&self, id: i64) -> Result<Task, DbError> {
        let conn = self.conn.lock().map_err(|_| DbError::Lock)?;
        let task: Task = conn
            .query_row(
                &format!("{TASK_SELECT} WHERE id = ?1"),
                params![id],
                map_task_row,
            )
            .optional()?
            .ok_or(DbError::NotFound(id))?;

        let now_dt = Utc::now();
        let now = now_dt.to_rfc3339();
        let (elapsed, remaining) = Self::compute_live_times(&task, now_dt);

        Self::close_open_sessions(&conn, id, now_dt)?;

        conn.execute(
            "
            UPDATE tasks SET
                status = 'paused',
                elapsed_seconds = ?1,
                remaining_seconds = ?2,
                target_end_at = NULL,
                updated_at = ?3
            WHERE id = ?4
            ",
            params![elapsed, remaining, now, id],
        )?;

        Self::recompute_daily_stat_inner(&conn, &task.task_day)?;
        let updated = conn.query_row(
            &format!("{TASK_SELECT} WHERE id = ?1"),
            params![id],
            map_task_row,
        )?;
        Ok(updated)
    }

    pub fn complete_task(&self, id: i64) -> Result<Task, DbError> {
        let conn = self.conn.lock().map_err(|_| DbError::Lock)?;
        let task: Task = conn
            .query_row(
                &format!("{TASK_SELECT} WHERE id = ?1"),
                params![id],
                map_task_row,
            )
            .optional()?
            .ok_or(DbError::NotFound(id))?;

        let now_dt = Utc::now();
        let now = now_dt.to_rfc3339();
        let (elapsed, remaining) = if task.status == "running" {
            Self::compute_live_times(&task, now_dt)
        } else {
            (task.elapsed_seconds, task.remaining_seconds)
        };

        Self::close_open_sessions(&conn, id, now_dt)?;

        conn.execute(
            "
            UPDATE tasks SET
                status = 'completed',
                elapsed_seconds = ?1,
                remaining_seconds = ?2,
                target_end_at = NULL,
                completed_at = ?3,
                updated_at = ?3
            WHERE id = ?4
            ",
            params![elapsed, remaining, now, id],
        )?;

        // Mark related notifications as actioned/read
        conn.execute(
            "UPDATE notifications_log SET is_read = 1, action_taken = 'completed'
             WHERE task_id = ?1 AND action_taken IS NULL",
            params![id],
        )?;

        Self::recompute_daily_stat_inner(&conn, &task.task_day)?;
        let updated = conn.query_row(
            &format!("{TASK_SELECT} WHERE id = ?1"),
            params![id],
            map_task_row,
        )?;
        Ok(updated)
    }

    pub fn reset_task(&self, id: i64) -> Result<Task, DbError> {
        let conn = self.conn.lock().map_err(|_| DbError::Lock)?;
        let task: Task = conn
            .query_row(
                &format!("{TASK_SELECT} WHERE id = ?1"),
                params![id],
                map_task_row,
            )
            .optional()?
            .ok_or(DbError::NotFound(id))?;

        let now_dt = Utc::now();
        let now = now_dt.to_rfc3339();
        Self::close_open_sessions(&conn, id, now_dt)?;

        let total_seconds = task.duration_minutes * 60;
        let warn_sent = if task.warn_before_minutes == 0
            || total_seconds <= task.warn_before_minutes * 60
        {
            1
        } else {
            0
        };

        conn.execute(
            "
            UPDATE tasks SET
                status = 'pending',
                elapsed_seconds = 0,
                remaining_seconds = ?1,
                started_at = NULL,
                target_end_at = NULL,
                completed_at = NULL,
                warn_sent = ?2,
                complete_notified = 0,
                updated_at = ?3
            WHERE id = ?4
            ",
            params![total_seconds, warn_sent, now, id],
        )?;

        Self::recompute_daily_stat_inner(&conn, &task.task_day)?;
        let updated = conn.query_row(
            &format!("{TASK_SELECT} WHERE id = ?1"),
            params![id],
            map_task_row,
        )?;
        Ok(updated)
    }

    pub fn extend_task(&self, id: i64, extra_minutes: i64, resume: bool) -> Result<Task, DbError> {
        let extra_mins = extra_minutes.clamp(1, 240);
        let extra_secs = extra_mins * 60;
        let conn = self.conn.lock().map_err(|_| DbError::Lock)?;
        let task: Task = conn
            .query_row(
                &format!("{TASK_SELECT} WHERE id = ?1"),
                params![id],
                map_task_row,
            )
            .optional()?
            .ok_or(DbError::NotFound(id))?;

        let now_dt = Utc::now();
        let now = now_dt.to_rfc3339();
        let (elapsed, current_rem) = if task.status == "running" {
            Self::compute_live_times(&task, now_dt)
        } else {
            (task.elapsed_seconds, task.remaining_seconds)
        };

        let new_duration_minutes = task.duration_minutes + extra_mins;
        let new_remaining = current_rem + extra_secs;
        let should_run = resume || task.status == "running";
        let new_status = if should_run { "running" } else { "paused" };
        let new_target = if should_run {
            Some((now_dt + Duration::seconds(new_remaining)).to_rfc3339())
        } else {
            None
        };

        let warn_sent = if task.warn_before_minutes > 0
            && new_remaining > task.warn_before_minutes * 60
        {
            0
        } else {
            1
        };

        conn.execute(
            "
            UPDATE tasks SET
                duration_minutes = ?1,
                elapsed_seconds = ?2,
                remaining_seconds = ?3,
                status = ?4,
                target_end_at = ?5,
                warn_sent = ?6,
                complete_notified = 0,
                completed_at = NULL,
                updated_at = ?7
            WHERE id = ?8
            ",
            params![
                new_duration_minutes,
                elapsed,
                new_remaining,
                new_status,
                new_target,
                warn_sent,
                now,
                id
            ],
        )?;

        if should_run && task.status != "running" {
            conn.execute(
                "INSERT INTO timer_sessions (task_id, session_day, started_at, session_type)
                 VALUES (?1, ?2, ?3, 'overtime')",
                params![id, today_local_str(), now],
            )?;
        }

        conn.execute(
            "UPDATE notifications_log SET action_taken = 'snoozed', is_read = 1
             WHERE task_id = ?1 AND action_taken IS NULL AND notif_type = 'completed'",
            params![id],
        )?;

        Self::recompute_daily_stat_inner(&conn, &task.task_day)?;
        let updated = conn.query_row(
            &format!("{TASK_SELECT} WHERE id = ?1"),
            params![id],
            map_task_row,
        )?;
        Ok(updated)
    }

    pub fn compute_live_times(task: &Task, now_dt: DateTime<Utc>) -> (i64, i64) {
        let total_secs = task.duration_minutes * 60;
        if let Some(ref end_str) = task.target_end_at {
            if let Some(end_dt) = parse_rfc3339(end_str) {
                let rem = (end_dt - now_dt).num_seconds().max(0);
                let elapsed = (total_secs - rem).max(task.elapsed_seconds);
                return (elapsed, rem);
            }
        }
        (task.elapsed_seconds, task.remaining_seconds)
    }

    pub fn persist_tick(
        &self,
        id: i64,
        elapsed: i64,
        remaining: i64,
        new_status: Option<&str>,
        warn_sent: Option<bool>,
        complete_notified: Option<bool>,
        task_day: &str,
    ) -> Result<(), DbError> {
        let conn = self.conn.lock().map_err(|_| DbError::Lock)?;
        let now_dt = Utc::now();
        let now = now_dt.to_rfc3339();

        if let Some(status) = new_status {
            if status == "overdue" {
                Self::close_open_sessions(&conn, id, now_dt)?;
            }
            conn.execute(
                "UPDATE tasks SET elapsed_seconds = ?1, remaining_seconds = ?2, status = ?3,
                 target_end_at = CASE WHEN ?3 = 'overdue' THEN NULL ELSE target_end_at END,
                 updated_at = ?4 WHERE id = ?5",
                params![elapsed, remaining, status, now, id],
            )?;
            Self::recompute_daily_stat_inner(&conn, task_day)?;
        } else {
            conn.execute(
                "UPDATE tasks SET elapsed_seconds = ?1, remaining_seconds = ?2, updated_at = ?3 WHERE id = ?4",
                params![elapsed, remaining, now, id],
            )?;
        }

        if let Some(ws) = warn_sent {
            conn.execute(
                "UPDATE tasks SET warn_sent = ?1 WHERE id = ?2",
                params![if ws { 1 } else { 0 }, id],
            )?;
        }
        if let Some(cn) = complete_notified {
            conn.execute(
                "UPDATE tasks SET complete_notified = ?1 WHERE id = ?2",
                params![if cn { 1 } else { 0 }, id],
            )?;
        }
        Ok(())
    }

    pub fn add_notification(
        &self,
        task_id: Option<i64>,
        task_title: &str,
        notif_day: &str,
        notif_type: &str,
        message: &str,
    ) -> Result<NotificationEntry, DbError> {
        let conn = self.conn.lock().map_err(|_| DbError::Lock)?;
        let now = now_utc_str();
        conn.execute(
            "INSERT INTO notifications_log (task_id, task_title, notif_day, notif_type, message, is_read, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, 0, ?6)",
            params![task_id, task_title, notif_day, notif_type, message, now],
        )?;
        let id = conn.last_insert_rowid();
        Ok(NotificationEntry {
            id,
            task_id,
            task_title: task_title.to_string(),
            notif_day: notif_day.to_string(),
            notif_type: notif_type.to_string(),
            message: message.to_string(),
            is_read: false,
            action_taken: None,
            created_at: now,
        })
    }

    pub fn list_notifications(&self, limit: i64) -> Result<Vec<NotificationEntry>, DbError> {
        let conn = self.conn.lock().map_err(|_| DbError::Lock)?;
        let mut stmt = conn.prepare(
            "SELECT id, task_id, task_title, notif_day, notif_type, message, is_read, action_taken, created_at
             FROM notifications_log
             ORDER BY id DESC
             LIMIT ?1",
        )?;
        let rows = stmt
            .query_map(params![limit.clamp(10, 500)], |r| {
                Ok(NotificationEntry {
                    id: r.get(0)?,
                    task_id: r.get(1)?,
                    task_title: r.get(2)?,
                    notif_day: r.get(3)?,
                    notif_type: r.get(4)?,
                    message: r.get(5)?,
                    is_read: r.get::<_, i64>(6)? != 0,
                    action_taken: r.get(7)?,
                    created_at: r.get(8)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    pub fn mark_notifications_read(&self, id: Option<i64>) -> Result<(), DbError> {
        let conn = self.conn.lock().map_err(|_| DbError::Lock)?;
        if let Some(nid) = id {
            conn.execute(
                "UPDATE notifications_log SET is_read = 1 WHERE id = ?1",
                params![nid],
            )?;
        } else {
            conn.execute("UPDATE notifications_log SET is_read = 1", [])?;
        }
        Ok(())
    }

    pub fn clear_notifications(&self) -> Result<(), DbError> {
        let conn = self.conn.lock().map_err(|_| DbError::Lock)?;
        conn.execute("DELETE FROM notifications_log", [])?;
        Ok(())
    }

    pub fn unread_notification_count(&self) -> Result<i64, DbError> {
        let conn = self.conn.lock().map_err(|_| DbError::Lock)?;
        let c: i64 = conn.query_row(
            "SELECT COUNT(*) FROM notifications_log WHERE is_read = 0",
            [],
            |r| r.get(0),
        )?;
        Ok(c)
    }

    fn category_color_map(conn: &Connection) -> Result<HashMap<String, String>, DbError> {
        let mut stmt = conn.prepare("SELECT name, color FROM categories")?;
        let mut map = HashMap::new();
        let rows = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
        for r in rows {
            let (n, c) = r?;
            map.insert(n, c);
        }
        Ok(map)
    }

    fn compute_streak_inner(conn: &Connection) -> Result<i64, DbError> {
        let mut stmt = conn.prepare(
            "SELECT stat_day FROM daily_stats WHERE completed_tasks > 0 ORDER BY stat_day DESC LIMIT 366",
        )?;
        let days: Vec<String> = stmt
            .query_map([], |r| r.get(0))?
            .collect::<Result<Vec<_>, _>>()?;
        if days.is_empty() {
            return Ok(0);
        }

        let today = Local::now().date_naive();
        let yesterday = today - Duration::days(1);
        let parsed: Vec<NaiveDate> = days
            .iter()
            .filter_map(|s| NaiveDate::parse_from_str(s, "%Y-%m-%d").ok())
            .collect();
        if parsed.is_empty() {
            return Ok(0);
        }

        let mut expected = if parsed[0] == today {
            today
        } else if parsed[0] == yesterday {
            yesterday
        } else {
            return Ok(0);
        };

        let mut streak = 0i64;
        for d in parsed {
            if d == expected {
                streak += 1;
                expected -= Duration::days(1);
            } else if d < expected {
                break;
            }
        }
        Ok(streak)
    }

    fn query_category_breakdown(
        conn: &Connection,
        start_day: &str,
        end_day: &str,
    ) -> Result<Vec<CategoryBreakdown>, DbError> {
        let colors = Self::category_color_map(conn)?;
        let mut stmt = conn.prepare(
            "
            SELECT
                category,
                COUNT(*),
                COALESCE(SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END), 0),
                COALESCE(SUM(duration_minutes), 0),
                COALESCE(SUM(elapsed_seconds), 0)
            FROM tasks
            WHERE task_day BETWEEN ?1 AND ?2 AND status != 'cancelled'
            GROUP BY category
            ORDER BY SUM(elapsed_seconds) DESC, COUNT(*) DESC
            ",
        )?;
        let rows = stmt
            .query_map(params![start_day, end_day], |r| {
                let name: String = r.get(0)?;
                let color = colors
                    .get(&name)
                    .cloned()
                    .unwrap_or_else(|| "#64748b".to_string());
                Ok(CategoryBreakdown {
                    category: name,
                    color,
                    task_count: r.get(1)?,
                    completed_count: r.get(2)?,
                    planned_minutes: r.get(3)?,
                    actual_seconds: r.get(4)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    pub fn get_daily_report(&self, day: &str) -> Result<DailyReport, DbError> {
        let conn = self.conn.lock().map_err(|_| DbError::Lock)?;
        Self::recompute_daily_stat_inner(&conn, day)?;

        let summary = conn
            .query_row(
                "SELECT stat_day, total_tasks, completed_tasks, overdue_tasks,
                        planned_minutes, actual_seconds, on_time_completed
                 FROM daily_stats WHERE stat_day = ?1",
                params![day],
                |r| {
                    Ok(DailyStat {
                        stat_day: r.get(0)?,
                        total_tasks: r.get(1)?,
                        completed_tasks: r.get(2)?,
                        overdue_tasks: r.get(3)?,
                        planned_minutes: r.get(4)?,
                        actual_seconds: r.get(5)?,
                        on_time_completed: r.get(6)?,
                    })
                },
            )
            .optional()?
            .unwrap_or(DailyStat {
                stat_day: day.to_string(),
                total_tasks: 0,
                completed_tasks: 0,
                overdue_tasks: 0,
                planned_minutes: 0,
                actual_seconds: 0,
                on_time_completed: 0,
            });

        let completion_rate = if summary.total_tasks > 0 {
            (summary.completed_tasks as f64 / summary.total_tasks as f64) * 100.0
        } else {
            0.0
        };
        let on_time_rate = if summary.completed_tasks > 0 {
            (summary.on_time_completed as f64 / summary.completed_tasks as f64) * 100.0
        } else {
            0.0
        };
        let current_streak = Self::compute_streak_inner(&conn)?;
        let categories = Self::query_category_breakdown(&conn, day, day)?;

        let mut stmt = conn.prepare(&format!(
            "{TASK_SELECT} WHERE task_day = ?1 ORDER BY elapsed_seconds DESC, id DESC"
        ))?;
        let tasks = stmt
            .query_map(params![day], map_task_row)?
            .collect::<Result<Vec<_>, _>>()?;

        Ok(DailyReport {
            day: day.to_string(),
            summary,
            completion_rate,
            on_time_rate,
            current_streak,
            categories,
            tasks,
        })
    }

    pub fn get_weekly_report(&self, reference_day: &str) -> Result<PeriodReport, DbError> {
        let ref_date = NaiveDate::parse_from_str(reference_day, "%Y-%m-%d")
            .unwrap_or_else(|_| Local::now().date_naive());
        let days_from_mon = ref_date.weekday().num_days_from_monday() as i64;
        let start = ref_date - Duration::days(days_from_mon);
        let end = start + Duration::days(6);
        let label = format!("{} – {}", start.format("%b %d"), end.format("%b %d, %Y"));
        self.build_period_report("weekly", label, start, end)
    }

    pub fn get_monthly_report(&self, year: i32, month: u32) -> Result<PeriodReport, DbError> {
        let start = NaiveDate::from_ymd_opt(year, month, 1)
            .ok_or_else(|| DbError::Validation("Invalid month".into()))?;
        let next_month = if month == 12 {
            NaiveDate::from_ymd_opt(year + 1, 1, 1)
        } else {
            NaiveDate::from_ymd_opt(year, month + 1, 1)
        }
        .ok_or_else(|| DbError::Validation("Invalid month".into()))?;
        let end = next_month - Duration::days(1);
        let label = start.format("%B %Y").to_string();
        self.build_period_report("monthly", label, start, end)
    }

    fn build_period_report(
        &self,
        period_type: &str,
        label: String,
        start: NaiveDate,
        end: NaiveDate,
    ) -> Result<PeriodReport, DbError> {
        let start_str = start.format("%Y-%m-%d").to_string();
        let end_str = end.format("%Y-%m-%d").to_string();
        let conn = self.conn.lock().map_err(|_| DbError::Lock)?;

        let mut stmt = conn.prepare(
            "SELECT stat_day, total_tasks, completed_tasks, overdue_tasks,
                    planned_minutes, actual_seconds, on_time_completed
             FROM daily_stats
             WHERE stat_day BETWEEN ?1 AND ?2
             ORDER BY stat_day ASC",
        )?;
        let stats_map: HashMap<String, DailyStat> = stmt
            .query_map(params![start_str, end_str], |r| {
                let st = DailyStat {
                    stat_day: r.get(0)?,
                    total_tasks: r.get(1)?,
                    completed_tasks: r.get(2)?,
                    overdue_tasks: r.get(3)?,
                    planned_minutes: r.get(4)?,
                    actual_seconds: r.get(5)?,
                    on_time_completed: r.get(6)?,
                };
                Ok((st.stat_day.clone(), st))
            })?
            .collect::<Result<HashMap<_, _>, _>>()?;

        let mut daily_breakdown = Vec::new();
        let mut cursor = start;
        let mut total_tasks = 0i64;
        let mut completed_tasks = 0i64;
        let mut overdue_tasks = 0i64;
        let mut planned_minutes = 0i64;
        let mut actual_seconds = 0i64;
        let mut on_time_completed = 0i64;
        let mut best_day: Option<String> = None;
        let mut best_day_completed = 0i64;
        let mut active_days = 0i64;

        while cursor <= end {
            let ds = cursor.format("%Y-%m-%d").to_string();
            let entry = stats_map.get(&ds).cloned().unwrap_or(DailyStat {
                stat_day: ds.clone(),
                total_tasks: 0,
                completed_tasks: 0,
                overdue_tasks: 0,
                planned_minutes: 0,
                actual_seconds: 0,
                on_time_completed: 0,
            });
            total_tasks += entry.total_tasks;
            completed_tasks += entry.completed_tasks;
            overdue_tasks += entry.overdue_tasks;
            planned_minutes += entry.planned_minutes;
            actual_seconds += entry.actual_seconds;
            on_time_completed += entry.on_time_completed;
            if entry.total_tasks > 0 || entry.actual_seconds > 0 {
                active_days += 1;
            }
            if entry.completed_tasks > best_day_completed {
                best_day_completed = entry.completed_tasks;
                best_day = Some(ds.clone());
            }
            daily_breakdown.push(entry);
            cursor += Duration::days(1);
        }

        let pending_tasks = (total_tasks - completed_tasks - overdue_tasks).max(0);
        let completion_rate = if total_tasks > 0 {
            (completed_tasks as f64 / total_tasks as f64) * 100.0
        } else {
            0.0
        };
        let on_time_rate = if completed_tasks > 0 {
            (on_time_completed as f64 / completed_tasks as f64) * 100.0
        } else {
            0.0
        };
        let denom = if active_days > 0 {
            active_days as f64
        } else {
            daily_breakdown.len().max(1) as f64
        };
        let avg_daily_minutes = (actual_seconds as f64 / 60.0) / denom;
        let current_streak = Self::compute_streak_inner(&conn)?;
        let categories = Self::query_category_breakdown(&conn, &start_str, &end_str)?;

        let mut top_stmt = conn.prepare(&format!(
            "{TASK_SELECT}
             WHERE task_day BETWEEN ?1 AND ?2 AND status != 'cancelled'
             ORDER BY elapsed_seconds DESC, duration_minutes DESC
             LIMIT 12"
        ))?;
        let top_tasks = top_stmt
            .query_map(params![start_str, end_str], map_task_row)?
            .collect::<Result<Vec<_>, _>>()?;

        Ok(PeriodReport {
            period_type: period_type.to_string(),
            label,
            start_day: start_str,
            end_day: end_str,
            total_tasks,
            completed_tasks,
            overdue_tasks,
            pending_tasks,
            planned_minutes,
            actual_seconds,
            on_time_completed,
            completion_rate,
            on_time_rate,
            avg_daily_minutes,
            best_day,
            best_day_completed,
            current_streak,
            daily_breakdown,
            categories,
            top_tasks,
        })
    }

    pub fn list_month_stats(&self, year: i32, month: u32) -> Result<Vec<DailyStat>, DbError> {
        let start = NaiveDate::from_ymd_opt(year, month, 1)
            .ok_or_else(|| DbError::Validation("Invalid month".into()))?;
        let next_month = if month == 12 {
            NaiveDate::from_ymd_opt(year + 1, 1, 1)
        } else {
            NaiveDate::from_ymd_opt(year, month + 1, 1)
        }
        .ok_or_else(|| DbError::Validation("Invalid month".into()))?;
        let end = next_month - Duration::days(1);
        let conn = self.conn.lock().map_err(|_| DbError::Lock)?;
        let mut stmt = conn.prepare(
            "SELECT stat_day, total_tasks, completed_tasks, overdue_tasks,
                    planned_minutes, actual_seconds, on_time_completed
             FROM daily_stats
             WHERE stat_day BETWEEN ?1 AND ?2
             ORDER BY stat_day ASC",
        )?;
        let rows = stmt
            .query_map(
                params![start.format("%Y-%m-%d").to_string(), end.format("%Y-%m-%d").to_string()],
                |r| {
                    Ok(DailyStat {
                        stat_day: r.get(0)?,
                        total_tasks: r.get(1)?,
                        completed_tasks: r.get(2)?,
                        overdue_tasks: r.get(3)?,
                        planned_minutes: r.get(4)?,
                        actual_seconds: r.get(5)?,
                        on_time_completed: r.get(6)?,
                    })
                },
            )?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    pub fn get_db_info(&self) -> Result<DbInfo, DbError> {
        let conn = self.conn.lock().map_err(|_| DbError::Lock)?;
        let total_tasks: i64 = conn.query_row("SELECT COUNT(*) FROM tasks", [], |r| r.get(0))?;
        let total_days: i64 =
            conn.query_row("SELECT COUNT(DISTINCT task_day) FROM tasks", [], |r| {
                r.get(0)
            })?;
        let total_sessions: i64 =
            conn.query_row("SELECT COUNT(*) FROM timer_sessions", [], |r| r.get(0))?;
        let total_notifications: i64 =
            conn.query_row("SELECT COUNT(*) FROM notifications_log", [], |r| r.get(0))?;
        let oldest_day: Option<String> = conn
            .query_row("SELECT MIN(task_day) FROM tasks", [], |r| r.get(0))
            .optional()?
            .flatten();
        let newest_day: Option<String> = conn
            .query_row("SELECT MAX(task_day) FROM tasks", [], |r| r.get(0))
            .optional()?
            .flatten();
        let file_size_bytes = fs::metadata(&self.path).map(|m| m.len()).unwrap_or(0);

        Ok(DbInfo {
            db_path: self.path.to_string_lossy().to_string(),
            file_size_bytes,
            total_tasks,
            total_days,
            total_sessions,
            total_notifications,
            oldest_day,
            newest_day,
        })
    }

    pub fn optimize_db(&self) -> Result<(), DbError> {
        let conn = self.conn.lock().map_err(|_| DbError::Lock)?;
        conn.execute_batch("PRAGMA optimize; VACUUM;")?;
        Ok(())
    }

    pub fn list_tasks_range(&self, start_day: &str, end_day: &str) -> Result<Vec<Task>, DbError> {
        let conn = self.conn.lock().map_err(|_| DbError::Lock)?;
        let mut stmt = conn.prepare(&format!(
            "{TASK_SELECT} WHERE task_day BETWEEN ?1 AND ?2 ORDER BY task_day ASC, id ASC"
        ))?;
        let rows = stmt
            .query_map(params![start_day, end_day], map_task_row)?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    pub fn export_all_json(&self) -> Result<String, DbError> {
        let conn = self.conn.lock().map_err(|_| DbError::Lock)?;
        let mut stmt = conn.prepare(&format!("{TASK_SELECT} ORDER BY task_day DESC, id DESC"))?;
        let mut tasks = stmt
            .query_map([], map_task_row)?
            .collect::<Result<Vec<_>, _>>()?;
        for t in &mut tasks {
            t.started_at = t.started_at.as_deref().map(|s| {
                DateTime::parse_from_rfc3339(s)
                    .map(|dt| dt.with_timezone(&Local).to_rfc3339())
                    .unwrap_or_else(|_| s.to_string())
            });
            t.target_end_at = t.target_end_at.as_deref().map(|s| {
                DateTime::parse_from_rfc3339(s)
                    .map(|dt| dt.with_timezone(&Local).to_rfc3339())
                    .unwrap_or_else(|_| s.to_string())
            });
            t.completed_at = t.completed_at.as_deref().map(|s| {
                DateTime::parse_from_rfc3339(s)
                    .map(|dt| dt.with_timezone(&Local).to_rfc3339())
                    .unwrap_or_else(|_| s.to_string())
            });
            t.created_at = DateTime::parse_from_rfc3339(&t.created_at)
                .map(|dt| dt.with_timezone(&Local).to_rfc3339())
                .unwrap_or_else(|_| t.created_at.clone());
            t.updated_at = DateTime::parse_from_rfc3339(&t.updated_at)
                .map(|dt| dt.with_timezone(&Local).to_rfc3339())
                .unwrap_or_else(|_| t.updated_at.clone());
        }
        let mut dstmt = conn.prepare(
            "SELECT stat_day, total_tasks, completed_tasks, overdue_tasks, planned_minutes, actual_seconds, on_time_completed
             FROM daily_stats ORDER BY stat_day DESC",
        )?;
        let daily_stats = dstmt
            .query_map([], |r| {
                Ok(DailyStat {
                    stat_day: r.get(0)?,
                    total_tasks: r.get(1)?,
                    completed_tasks: r.get(2)?,
                    overdue_tasks: r.get(3)?,
                    planned_minutes: r.get(4)?,
                    actual_seconds: r.get(5)?,
                    on_time_completed: r.get(6)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;

        let mut tstmt = conn.prepare(&format!(
            "{TODO_SELECT} ORDER BY todo_day DESC, start_time ASC, id ASC"
        ))?;
        let mut daily_todos = tstmt
            .query_map([], map_todo_row)?
            .collect::<Result<Vec<_>, _>>()?;
        for td in &mut daily_todos {
            td.completed_at = td.completed_at.as_deref().map(|s| {
                DateTime::parse_from_rfc3339(s)
                    .map(|dt| dt.with_timezone(&Local).to_rfc3339())
                    .unwrap_or_else(|_| s.to_string())
            });
            td.created_at = DateTime::parse_from_rfc3339(&td.created_at)
                .map(|dt| dt.with_timezone(&Local).to_rfc3339())
                .unwrap_or_else(|_| td.created_at.clone());
            td.updated_at = DateTime::parse_from_rfc3339(&td.updated_at)
                .map(|dt| dt.with_timezone(&Local).to_rfc3339())
                .unwrap_or_else(|_| td.updated_at.clone());
        }

        let now_local = Local::now();
        let payload = serde_json::json!({
            "app": "ChronoTask",
            "exportedAt": now_local.to_rfc3339(),
            "exportedAtLocal": now_local.format("%Y-%m-%d %H:%M:%S %:z").to_string(),
            "timezoneOffset": now_local.format("%:z").to_string(),
            "tasksCount": tasks.len(),
            "dailyTodosCount": daily_todos.len(),
            "dailyStats": daily_stats,
            "tasks": tasks,
            "dailyTodos": daily_todos,
        });
        Ok(serde_json::to_string_pretty(&payload)?)
    }

    pub fn list_todos_by_day(&self, day: &str) -> Result<Vec<DailyTodo>, DbError> {
        let conn = self.conn.lock().map_err(|_| DbError::Lock)?;
        let mut stmt = conn.prepare(&format!(
            "{TODO_SELECT} WHERE todo_day = ?1 ORDER BY start_time ASC, end_time ASC, id ASC"
        ))?;
        let rows = stmt
            .query_map(params![day], map_todo_row)?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    pub fn create_todo(&self, input: CreateTodoInput) -> Result<DailyTodo, DbError> {
        let title = input.title.trim().to_string();
        if title.is_empty() {
            return Err(DbError::Validation("To-Do title is required".into()));
        }
        let (start_mins, start_time) = parse_hhmm(&input.start_time)?;
        let (end_mins, end_time) = parse_hhmm(&input.end_time)?;
        if end_mins <= start_mins {
            return Err(DbError::Validation(
                "End time must be after start time".into(),
            ));
        }
        let duration_minutes = end_mins - start_mins;
        let todo_day = input
            .todo_day
            .filter(|d| !d.trim().is_empty())
            .unwrap_or_else(today_local_str);
        NaiveDate::parse_from_str(&todo_day, "%Y-%m-%d")
            .map_err(|_| DbError::Validation("Invalid day format (expected YYYY-MM-DD)".into()))?;

        let category = input
            .category
            .filter(|c| !c.trim().is_empty())
            .unwrap_or_else(|| "Work".to_string());
        let priority = input
            .priority
            .filter(|p| matches!(p.as_str(), "low" | "medium" | "high" | "urgent"))
            .unwrap_or_else(|| "medium".to_string());
        let notes = input.notes.unwrap_or_default().trim().to_string();
        let now = now_utc_str();

        let conn = self.conn.lock().map_err(|_| DbError::Lock)?;
        conn.execute(
            "
            INSERT INTO daily_todos (
                title, notes, todo_day, start_time, end_time,
                duration_minutes, category, priority, is_completed,
                completed_at, linked_task_id, created_at, updated_at
            ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 0, NULL, NULL, ?9, ?9)
            ",
            params![
                title,
                notes,
                todo_day,
                start_time,
                end_time,
                duration_minutes,
                category,
                priority,
                now
            ],
        )?;
        let id = conn.last_insert_rowid();
        let todo = conn.query_row(
            &format!("{TODO_SELECT} WHERE id = ?1"),
            params![id],
            map_todo_row,
        )?;
        Ok(todo)
    }

    pub fn update_todo(&self, input: UpdateTodoInput) -> Result<DailyTodo, DbError> {
        let conn = self.conn.lock().map_err(|_| DbError::Lock)?;
        let existing: DailyTodo = conn
            .query_row(
                &format!("{TODO_SELECT} WHERE id = ?1"),
                params![input.id],
                map_todo_row,
            )
            .optional()?
            .ok_or(DbError::NotFound(input.id))?;

        let title = input
            .title
            .map(|t| t.trim().to_string())
            .filter(|t| !t.is_empty())
            .unwrap_or(existing.title);
        let notes = input
            .notes
            .map(|n| n.trim().to_string())
            .unwrap_or(existing.notes);
        let todo_day = input.todo_day.unwrap_or(existing.todo_day);
        NaiveDate::parse_from_str(&todo_day, "%Y-%m-%d")
            .map_err(|_| DbError::Validation("Invalid day format (expected YYYY-MM-DD)".into()))?;

        let start_raw = input.start_time.unwrap_or(existing.start_time);
        let end_raw = input.end_time.unwrap_or(existing.end_time);
        let (start_mins, start_time) = parse_hhmm(&start_raw)?;
        let (end_mins, end_time) = parse_hhmm(&end_raw)?;
        if end_mins <= start_mins {
            return Err(DbError::Validation(
                "End time must be after start time".into(),
            ));
        }
        let duration_minutes = end_mins - start_mins;
        let category = input.category.unwrap_or(existing.category);
        let priority = input
            .priority
            .filter(|p| matches!(p.as_str(), "low" | "medium" | "high" | "urgent"))
            .unwrap_or(existing.priority);

        let now = now_utc_str();
        let is_completed = input.is_completed.unwrap_or(existing.is_completed);
        let completed_at = if is_completed {
            existing.completed_at.or_else(|| Some(now.clone()))
        } else {
            None
        };

        conn.execute(
            "
            UPDATE daily_todos SET
                title = ?1, notes = ?2, todo_day = ?3, start_time = ?4, end_time = ?5,
                duration_minutes = ?6, category = ?7, priority = ?8,
                is_completed = ?9, completed_at = ?10, updated_at = ?11
            WHERE id = ?12
            ",
            params![
                title,
                notes,
                todo_day,
                start_time,
                end_time,
                duration_minutes,
                category,
                priority,
                if is_completed { 1 } else { 0 },
                completed_at,
                now,
                input.id
            ],
        )?;

        let updated = conn.query_row(
            &format!("{TODO_SELECT} WHERE id = ?1"),
            params![input.id],
            map_todo_row,
        )?;
        Ok(updated)
    }

    pub fn toggle_todo(&self, id: i64) -> Result<DailyTodo, DbError> {
        let conn = self.conn.lock().map_err(|_| DbError::Lock)?;
        let existing: DailyTodo = conn
            .query_row(
                &format!("{TODO_SELECT} WHERE id = ?1"),
                params![id],
                map_todo_row,
            )
            .optional()?
            .ok_or(DbError::NotFound(id))?;
        let next = !existing.is_completed;
        let now = now_utc_str();
        let completed_at: Option<String> = if next { Some(now.clone()) } else { None };
        conn.execute(
            "UPDATE daily_todos SET is_completed = ?1, completed_at = ?2, updated_at = ?3 WHERE id = ?4",
            params![if next { 1 } else { 0 }, completed_at, now, id],
        )?;
        let updated = conn.query_row(
            &format!("{TODO_SELECT} WHERE id = ?1"),
            params![id],
            map_todo_row,
        )?;
        Ok(updated)
    }

    pub fn delete_todo(&self, id: i64) -> Result<(), DbError> {
        let conn = self.conn.lock().map_err(|_| DbError::Lock)?;
        conn.execute("DELETE FROM daily_todos WHERE id = ?1", params![id])?;
        Ok(())
    }

    pub fn start_timer_from_todo(&self, todo_id: i64) -> Result<Task, DbError> {
        let todo = {
            let conn = self.conn.lock().map_err(|_| DbError::Lock)?;
            conn.query_row(
                &format!("{TODO_SELECT} WHERE id = ?1"),
                params![todo_id],
                map_todo_row,
            )
            .optional()?
            .ok_or(DbError::NotFound(todo_id))?
        };

        // If already linked to an existing task, just start/resume it
        if let Some(tid) = todo.linked_task_id {
            if let Ok(task) = self.start_task(tid) {
                return Ok(task);
            }
        }

        let hours = todo.duration_minutes / 60;
        let minutes = todo.duration_minutes % 60;
        let scheduled = format!("{}T{}:00", todo.todo_day, todo.start_time);
        let task = self.create_task(CreateTaskInput {
            title: todo.title.clone(),
            description: if todo.notes.is_empty() {
                Some(format!("Scheduled: {} – {}", todo.start_time, todo.end_time))
            } else {
                Some(todo.notes.clone())
            },
            category: Some(todo.category.clone()),
            priority: Some(todo.priority.clone()),
            task_day: Some(todo.todo_day.clone()),
            hours,
            minutes,
            scheduled_start: Some(scheduled),
            warn_before_minutes: None,
            auto_start: Some(true),
            sound_enabled: None,
        })?;

        let conn = self.conn.lock().map_err(|_| DbError::Lock)?;
        conn.execute(
            "UPDATE daily_todos SET linked_task_id = ?1, updated_at = ?2 WHERE id = ?3",
            params![task.id, now_utc_str(), todo_id],
        )?;
        Ok(task)
    }

    pub fn list_todo_month_counts(&self, year: i32, month: u32) -> Result<Vec<TodoDayCount>, DbError> {
        let start = NaiveDate::from_ymd_opt(year, month, 1)
            .ok_or_else(|| DbError::Validation("Invalid month".into()))?;
        let next_month = if month == 12 {
            NaiveDate::from_ymd_opt(year + 1, 1, 1)
        } else {
            NaiveDate::from_ymd_opt(year, month + 1, 1)
        }
        .ok_or_else(|| DbError::Validation("Invalid month".into()))?;
        let end = next_month - Duration::days(1);

        let conn = self.conn.lock().map_err(|_| DbError::Lock)?;
        let mut stmt = conn.prepare(
            "
            SELECT todo_day,
                   COUNT(*),
                   COALESCE(SUM(CASE WHEN is_completed != 0 THEN 1 ELSE 0 END), 0)
            FROM daily_todos
            WHERE todo_day BETWEEN ?1 AND ?2
            GROUP BY todo_day
            ORDER BY todo_day ASC
            ",
        )?;
        let rows = stmt
            .query_map(
                params![
                    start.format("%Y-%m-%d").to_string(),
                    end.format("%Y-%m-%d").to_string()
                ],
                |r| {
                    Ok(TodoDayCount {
                        todo_day: r.get(0)?,
                        total: r.get(1)?,
                        completed: r.get(2)?,
                    })
                },
            )?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    pub fn copy_todos_from_day(&self, input: CopyTodosInput) -> Result<CopyTodosResult, DbError> {
        NaiveDate::parse_from_str(&input.source_day, "%Y-%m-%d")
            .map_err(|_| DbError::Validation("Invalid source day format".into()))?;
        NaiveDate::parse_from_str(&input.target_day, "%Y-%m-%d")
            .map_err(|_| DbError::Validation("Invalid target day format".into()))?;
        if input.source_day == input.target_day {
            return Err(DbError::Validation(
                "Source day and target day must be different".into(),
            ));
        }

        let conn = self.conn.lock().map_err(|_| DbError::Lock)?;
        let tx = conn.unchecked_transaction()?;

        let mut stmt = tx.prepare(&format!(
            "{TODO_SELECT} WHERE todo_day = ?1 ORDER BY start_time ASC, end_time ASC, id ASC"
        ))?;
        let all_source: Vec<DailyTodo> = stmt
            .query_map(params![input.source_day], map_todo_row)?
            .collect::<Result<Vec<_>, _>>()?;
        drop(stmt);

        let selected: Vec<DailyTodo> = if let Some(ref ids) = input.todo_ids {
            all_source
                .into_iter()
                .filter(|t| ids.contains(&t.id))
                .collect()
        } else {
            all_source
        };

        if selected.is_empty() {
            return Err(DbError::Validation(
                "Select at least one to-do to copy".into(),
            ));
        }

        let mut overwritten_count: i64 = 0;
        if input.overwrite_overlapping {
            let mut t_stmt = tx.prepare(&format!(
                "{TODO_SELECT} WHERE todo_day = ?1 ORDER BY start_time ASC, id ASC"
            ))?;
            let existing_target: Vec<DailyTodo> = t_stmt
                .query_map(params![input.target_day], map_todo_row)?
                .collect::<Result<Vec<_>, _>>()?;
            drop(t_stmt);

            let src_ranges: Vec<(i64, i64)> = selected
                .iter()
                .filter_map(|s| {
                    let (st, _) = parse_hhmm(&s.start_time).ok()?;
                    let (en, _) = parse_hhmm(&s.end_time).ok()?;
                    Some((st, en))
                })
                .collect();

            for target in existing_target {
                if let (Ok((ts, _)), Ok((te, _))) =
                    (parse_hhmm(&target.start_time), parse_hhmm(&target.end_time))
                {
                    let overlaps = src_ranges.iter().any(|(ss, se)| *ss < te && *se > ts);
                    if overlaps {
                        tx.execute("DELETE FROM daily_todos WHERE id = ?1", params![target.id])?;
                        overwritten_count += 1;
                    }
                }
            }
        }

        let now = now_utc_str();
        let mut copied_count: i64 = 0;
        for src in &selected {
            tx.execute(
                "
                INSERT INTO daily_todos (
                    title, notes, todo_day, start_time, end_time,
                    duration_minutes, category, priority, is_completed,
                    completed_at, linked_task_id, created_at, updated_at
                ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 0, NULL, NULL, ?9, ?9)
                ",
                params![
                    src.title,
                    src.notes,
                    input.target_day,
                    src.start_time,
                    src.end_time,
                    src.duration_minutes,
                    src.category,
                    src.priority,
                    now
                ],
            )?;
            copied_count += 1;
        }

        let mut out_stmt = tx.prepare(&format!(
            "{TODO_SELECT} WHERE todo_day = ?1 ORDER BY start_time ASC, end_time ASC, id ASC"
        ))?;
        let todos: Vec<DailyTodo> = out_stmt
            .query_map(params![input.target_day], map_todo_row)?
            .collect::<Result<Vec<_>, _>>()?;
        drop(out_stmt);

        tx.commit()?;
        Ok(CopyTodosResult {
            copied_count,
            overwritten_count,
            todos,
        })
    }

    pub fn set_all_todos_completed(&self, day: &str, completed: bool) -> Result<Vec<DailyTodo>, DbError> {
        let conn = self.conn.lock().map_err(|_| DbError::Lock)?;
        let now = now_utc_str();
        let completed_at: Option<String> = if completed { Some(now.clone()) } else { None };
        conn.execute(
            "UPDATE daily_todos SET is_completed = ?1, completed_at = ?2, updated_at = ?3 WHERE todo_day = ?4",
            params![if completed { 1 } else { 0 }, completed_at, now, day],
        )?;
        let mut stmt = conn.prepare(&format!(
            "{TODO_SELECT} WHERE todo_day = ?1 ORDER BY start_time ASC, end_time ASC, id ASC"
        ))?;
        let rows = stmt
            .query_map(params![day], map_todo_row)?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    pub fn clear_completed_todos(&self, day: &str) -> Result<i64, DbError> {
        let conn = self.conn.lock().map_err(|_| DbError::Lock)?;
        let deleted = conn.execute(
            "DELETE FROM daily_todos WHERE todo_day = ?1 AND is_completed != 0",
            params![day],
        )?;
        Ok(deleted as i64)
    }

    pub fn export_sqlite_backup(&self, dest: &PathBuf) -> Result<usize, DbError> {
        if dest.exists() {
            let _ = fs::remove_file(dest);
        }
        if let Some(parent) = dest.parent() {
            fs::create_dir_all(parent)?;
        }
        let escaped = dest.to_string_lossy().replace('\'', "''");
        let conn = self.conn.lock().map_err(|_| DbError::Lock)?;
        conn.execute_batch(&format!("VACUUM INTO '{escaped}';"))?;
        let bytes = fs::metadata(dest).map(|m| m.len() as usize).unwrap_or(0);
        Ok(bytes)
    }

    pub fn import_sqlite_backup(&self, data: &[u8]) -> Result<ImportResult, DbError> {
        if data.len() < 100 || &data[..16] != b"SQLite format 3\0" {
            return Err(DbError::Validation(
                "Selected file is not a valid SQLite (.db) database.".into(),
            ));
        }

        let parent = self
            .path
            .parent()
            .map(PathBuf::from)
            .unwrap_or_else(|| PathBuf::from("."));
        fs::create_dir_all(&parent)?;
        let temp_path = parent.join("chronotask.import.tmp");
        let safety_path = parent.join("chronotask.pre-restore.db");

        fs::write(&temp_path, data)?;

        // Validate integrity and schema before touching the live DB
        let validation_res: Result<(i64, i64), DbError> = (|| {
            let check_conn = Connection::open_with_flags(
                &temp_path,
                rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY,
            )?;
            let integrity: String =
                check_conn.query_row("PRAGMA quick_check;", [], |r| r.get(0))?;
            if integrity.to_lowercase() != "ok" {
                return Err(DbError::Validation(format!(
                    "Backup failed integrity check: {integrity}"
                )));
            }
            let has_tasks: i64 = check_conn.query_row(
                "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='tasks'",
                [],
                |r| r.get(0),
            )?;
            if has_tasks == 0 {
                return Err(DbError::Validation(
                    "This SQLite file does not contain ChronoTask data (missing 'tasks' table)."
                        .into(),
                ));
            }
            let tasks_count: i64 =
                check_conn.query_row("SELECT COUNT(*) FROM tasks", [], |r| r.get(0))?;
            let has_todos: i64 = check_conn.query_row(
                "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='daily_todos'",
                [],
                |r| r.get(0),
            )?;
            let todos_count: i64 = if has_todos > 0 {
                check_conn.query_row("SELECT COUNT(*) FROM daily_todos", [], |r| r.get(0))?
            } else {
                0
            };
            Ok((tasks_count, todos_count))
        })();

        let (tasks_count, todos_count) = match validation_res {
            Ok(counts) => counts,
            Err(e) => {
                let _ = fs::remove_file(&temp_path);
                return Err(e);
            }
        };

        // Swap connection cleanly inside the mutex (works on Windows/macOS/Linux without file locks)
        {
            let mut conn = self.conn.lock().map_err(|_| DbError::Lock)?;

            // Save a safety copy of the current live DB first
            if safety_path.exists() {
                let _ = fs::remove_file(&safety_path);
            }
            let escaped_safety = safety_path.to_string_lossy().replace('\'', "''");
            let _ = conn.execute_batch(&format!("VACUUM INTO '{escaped_safety}';"));

            // Replace active handle with an in-memory connection so the OS releases the DB file handle
            let placeholder = Connection::open_in_memory()?;
            let old = std::mem::replace(&mut *conn, placeholder);
            drop(old);

            // Clean old WAL / SHM sidecar files before replacing DB file
            let wal_path = PathBuf::from(format!("{}-wal", self.path.to_string_lossy()));
            let shm_path = PathBuf::from(format!("{}-shm", self.path.to_string_lossy()));
            let _ = fs::remove_file(&wal_path);
            let _ = fs::remove_file(&shm_path);

            fs::copy(&temp_path, &self.path)?;
            let _ = fs::remove_file(&temp_path);

            // Reopen the restored database with WAL & standard pragmas
            let fresh = Connection::open(&self.path)?;
            fresh.execute_batch(
                "
                PRAGMA journal_mode = WAL;
                PRAGMA synchronous = NORMAL;
                PRAGMA foreign_keys = ON;
                PRAGMA busy_timeout = 5000;
                PRAGMA temp_store = MEMORY;
                ",
            )?;
            *conn = fresh;
        }

        // Run schema initialization so older backups seamlessly gain any newer tables (e.g. daily_todos)
        self.init_schema()?;

        Ok(ImportResult {
            tasks_count,
            todos_count,
            safety_backup_path: safety_path.to_string_lossy().to_string(),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_db(name: &str) -> Database {
        let mut p = std::env::temp_dir();
        p.push(format!("chronotask_test_{}_{}.db", name, Utc::now().timestamp_nanos_opt().unwrap_or(0)));
        Database::open(p).expect("open temp db")
    }

    #[test]
    fn task_lifecycle_and_day_wise_reports() {
        let db = temp_db("lifecycle");
        let day = today_local_str();

        // Create a 1h 30m task with auto-start and 10m warning
        let task = db
            .create_task(CreateTaskInput {
                title: "Deep Architecture Work".into(),
                description: Some("Draft spec".into()),
                category: Some("Deep Focus".into()),
                priority: Some("high".into()),
                task_day: Some(day.clone()),
                hours: 1,
                minutes: 30,
                scheduled_start: None,
                warn_before_minutes: Some(10),
                auto_start: Some(true),
                sound_enabled: Some(true),
            })
            .expect("create task");

        assert_eq!(task.duration_minutes, 90);
        assert_eq!(task.remaining_seconds, 5400);
        assert_eq!(task.status, "running");
        assert!(!task.warn_sent);
        assert_eq!(task.warn_before_minutes, 10);

        // Pause and resume must persist exact status and remain resumable
        let paused = db.pause_task(task.id).expect("pause");
        assert_eq!(paused.status, "paused");
        assert!(paused.target_end_at.is_none());
        assert!(db.list_running_tasks().expect("list running").is_empty());

        let resumed = db.start_task(task.id).expect("resume");
        assert_eq!(resumed.status, "running");
        assert!(resumed.target_end_at.is_some());
        assert_eq!(db.list_running_tasks().expect("list running").len(), 1);

        // Extend by 15 minutes
        let extended = db.extend_task(task.id, 15, true).expect("extend");
        assert_eq!(extended.duration_minutes, 105);
        assert!(extended.remaining_seconds >= 6295);

        // Mark completed
        let done = db.complete_task(task.id).expect("complete");
        assert_eq!(done.status, "completed");
        assert!(done.completed_at.is_some());

        // Verify daily, weekly, monthly reports aggregate cleanly
        let daily = db.get_daily_report(&day).expect("daily report");
        assert_eq!(daily.summary.total_tasks, 1);
        assert_eq!(daily.summary.completed_tasks, 1);
        assert!((daily.completion_rate - 100.0).abs() < 0.01);
        assert_eq!(daily.current_streak, 1);

        let weekly = db.get_weekly_report(&day).expect("weekly report");
        assert_eq!(weekly.completed_tasks, 1);
        assert_eq!(weekly.daily_breakdown.len(), 7);

        let today_dt = Local::now().date_naive();
        let monthly = db
            .get_monthly_report(today_dt.year(), today_dt.month())
            .expect("monthly report");
        assert_eq!(monthly.completed_tasks, 1);
        assert!(monthly.daily_breakdown.len() >= 28);

        let _ = fs::remove_file(&db.path);
    }

    #[test]
    fn daily_todo_schedule_and_timer_link() {
        let db = temp_db("todos");
        let day = today_local_str();

        // Reject invalid end <= start
        let bad = db.create_todo(CreateTodoInput {
            title: "Invalid block".into(),
            notes: None,
            todo_day: Some(day.clone()),
            start_time: "14:00".into(),
            end_time: "13:00".into(),
            category: None,
            priority: None,
        });
        assert!(bad.is_err());

        // Create afternoon todo first, then morning todo -> should sort chronologically
        let t2 = db
            .create_todo(CreateTodoInput {
                title: "Client Review".into(),
                notes: Some("Demo sprint".into()),
                todo_day: Some(day.clone()),
                start_time: "14:00".into(),
                end_time: "15:30".into(),
                category: Some("Meeting".into()),
                priority: Some("high".into()),
            })
            .expect("create afternoon todo");
        let t1 = db
            .create_todo(CreateTodoInput {
                title: "Morning Planning".into(),
                notes: None,
                todo_day: Some(day.clone()),
                start_time: "09:00".into(),
                end_time: "10:00".into(),
                category: Some("Work".into()),
                priority: Some("medium".into()),
            })
            .expect("create morning todo");

        assert_eq!(t1.duration_minutes, 60);
        assert_eq!(t2.duration_minutes, 90);

        let list = db.list_todos_by_day(&day).expect("list todos");
        assert_eq!(list.len(), 2);
        assert_eq!(list[0].start_time, "09:00");
        assert_eq!(list[1].start_time, "14:00");

        let toggled = db.toggle_todo(t1.id).expect("toggle todo");
        assert!(toggled.is_completed);
        assert!(toggled.completed_at.is_some());

        let linked_task = db.start_timer_from_todo(t2.id).expect("start timer from todo");
        assert_eq!(linked_task.duration_minutes, 90);
        assert_eq!(linked_task.status, "running");

        let _ = fs::remove_file(&db.path);
    }

    #[test]
    fn copy_todos_overwrites_only_overlapping() {
        let db = temp_db("copy_todos");
        let yesterday = (Local::now().date_naive() - Duration::days(1))
            .format("%Y-%m-%d")
            .to_string();
        let today = today_local_str();

        // Source day (yesterday): 09:00-10:00, 10:00-11:30, 15:00-16:00
        let y1 = db
            .create_todo(CreateTodoInput {
                title: "Standup".into(),
                notes: None,
                todo_day: Some(yesterday.clone()),
                start_time: "09:00".into(),
                end_time: "10:00".into(),
                category: Some("Meeting".into()),
                priority: Some("high".into()),
            })
            .expect("y1");
        db.toggle_todo(y1.id).expect("mark y1 completed");

        db.create_todo(CreateTodoInput {
            title: "Deep Work".into(),
            notes: Some("API refactor".into()),
            todo_day: Some(yesterday.clone()),
            start_time: "10:00".into(),
            end_time: "11:30".into(),
            category: Some("Deep Focus".into()),
            priority: Some("high".into()),
        })
        .expect("y2");

        db.create_todo(CreateTodoInput {
            title: "Wrap Up".into(),
            notes: None,
            todo_day: Some(yesterday.clone()),
            start_time: "15:00".into(),
            end_time: "16:00".into(),
            category: Some("Work".into()),
            priority: Some("low".into()),
        })
        .expect("y3");

        // Target day (today): 09:30-10:30 (overlaps y1 and y2!), 12:00-13:00 (does NOT overlap!)
        db.create_todo(CreateTodoInput {
            title: "Old Morning Slot".into(),
            notes: None,
            todo_day: Some(today.clone()),
            start_time: "09:30".into(),
            end_time: "10:30".into(),
            category: Some("Work".into()),
            priority: Some("medium".into()),
        })
        .expect("today overlap");

        db.create_todo(CreateTodoInput {
            title: "Lunch Break".into(),
            notes: None,
            todo_day: Some(today.clone()),
            start_time: "12:00".into(),
            end_time: "13:00".into(),
            category: Some("Personal".into()),
            priority: Some("low".into()),
        })
        .expect("today safe");

        // Copy all from yesterday with overwrite_overlapping = true
        let res = db
            .copy_todos_from_day(CopyTodosInput {
                source_day: yesterday.clone(),
                target_day: today.clone(),
                todo_ids: None,
                overwrite_overlapping: true,
            })
            .expect("copy todos");

        assert_eq!(res.copied_count, 3);
        assert_eq!(res.overwritten_count, 1);
        assert_eq!(res.todos.len(), 4);
        assert!(!res.todos.iter().any(|t| t.title == "Old Morning Slot"));
        assert!(res.todos.iter().any(|t| t.title == "Lunch Break"));
        // Copied items must start fresh (uncompleted)
        assert!(res.todos.iter().all(|t| !t.is_completed));

        // Verify month counts include both days
        let today_dt = Local::now().date_naive();
        let counts = db
            .list_todo_month_counts(today_dt.year(), today_dt.month())
            .expect("counts");
        assert!(counts.iter().any(|c| c.todo_day == today && c.total == 4));

        // Mark all done and clear completed
        let all_done = db.set_all_todos_completed(&today, true).expect("mark all");
        assert!(all_done.iter().all(|t| t.is_completed));
        let cleared = db.clear_completed_todos(&today).expect("clear completed");
        assert_eq!(cleared, 4);
        assert!(db.list_todos_by_day(&today).expect("empty").is_empty());

        let _ = fs::remove_file(&db.path);
    }

    #[test]
    fn export_and_import_sqlite_backup_roundtrip() {
        let db = temp_db("backup_src");
        let day = today_local_str();

        db.create_task(CreateTaskInput {
            title: "Portable Task".into(),
            description: None,
            category: Some("Work".into()),
            priority: Some("high".into()),
            task_day: Some(day.clone()),
            hours: 1,
            minutes: 15,
            scheduled_start: None,
            warn_before_minutes: Some(10),
            auto_start: Some(false),
            sound_enabled: Some(true),
        })
        .expect("create task");
        db.create_todo(CreateTodoInput {
            title: "Portable Todo".into(),
            notes: Some("Keep after restore".into()),
            todo_day: Some(day.clone()),
            start_time: "10:00".into(),
            end_time: "11:00".into(),
            category: Some("Work".into()),
            priority: Some("medium".into()),
        })
        .expect("create todo");

        let backup_path = db.path.with_extension("export.db");
        let bytes_written = db.export_sqlite_backup(&backup_path).expect("export db");
        assert!(bytes_written > 1000);
        let raw_bytes = fs::read(&backup_path).expect("read backup");

        // Restore into a completely fresh DB simulating another device
        let db2 = temp_db("backup_dst");
        let res = db2.import_sqlite_backup(&raw_bytes).expect("import db");
        assert_eq!(res.tasks_count, 1);
        assert_eq!(res.todos_count, 1);

        let restored_tasks = db2.list_tasks_by_day(&day).expect("restored tasks");
        assert_eq!(restored_tasks[0].title, "Portable Task");
        let restored_todos = db2.list_todos_by_day(&day).expect("restored todos");
        assert_eq!(restored_todos[0].title, "Portable Todo");

        // Invalid bytes must be rejected cleanly
        assert!(db2.import_sqlite_backup(b"not a sqlite file").is_err());

        let _ = fs::remove_file(&backup_path);
        let _ = fs::remove_file(&res.safety_backup_path);
        let _ = fs::remove_file(&db.path);
        let _ = fs::remove_file(&db2.path);
    }
}

use crate::audio::AlarmController;
use crate::db::{now_utc_str, today_local_str, Database};
use crate::models::{TimerAlertPayload, TimerTickItem};
use chrono::Utc;
use std::thread;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, UserAttentionType};
use tauri_plugin_notification::NotificationExt;

pub fn spawn_timer_engine(app: AppHandle, db: Database, alarm: AlarmController) {
    thread::spawn(move || {
        let mut tick_counter: u64 = 0;
        let mut had_running = false;

        loop {
            thread::sleep(Duration::from_secs(1));
            tick_counter = tick_counter.wrapping_add(1);

            let running = match db.list_running_tasks() {
                Ok(list) => list,
                Err(e) => {
                    eprintln!("[ChronoTask Engine] DB error: {e}");
                    continue;
                }
            };

            if running.is_empty() {
                if had_running {
                    had_running = false;
                    let empty: Vec<TimerTickItem> = Vec::new();
                    let _ = app.emit("timer:tick", &empty);
                    if let Some(tray) = app.tray_by_id("chronotask-tray") {
                        let _ = tray.set_tooltip(Some("ChronoTask — No active timer"));
                        let _ = tray.set_title(None::<&str>);
                    }
                    if let Some(win) = app.get_webview_window("main") {
                        let _ = win.set_title("ChronoTask — Task & Timer Manager");
                    }
                }
                // Periodically keep tray tooltip clean when idle
                if tick_counter % 5 == 0 {
                    if let Some(tray) = app.tray_by_id("chronotask-tray") {
                        let _ = tray.set_tooltip(Some("ChronoTask — No active timer"));
                    }
                }
                continue;
            }
            had_running = true;

            let settings = db.get_settings().unwrap_or_default();
            let now_dt = Utc::now();
            let mut ticks: Vec<TimerTickItem> = Vec::with_capacity(running.len());
            let should_checkpoint = tick_counter % 5 == 0;

            for task in running {
                let (elapsed, remaining) = Database::compute_live_times(&task, now_dt);

                let mut current_status = task.status.clone();
                let mut warn_sent = task.warn_sent;

                // 1) Check 10-minute (or custom warn_before_minutes) warning BEFORE completion
                let warn_threshold = task.warn_before_minutes * 60;
                if warn_threshold > 0
                    && !warn_sent
                    && remaining > 0
                    && remaining <= warn_threshold
                {
                    warn_sent = true;
                    let mins_left = (remaining + 59) / 60;
                    let msg = format!(
                        "\"{}\" has about {} min remaining! Get ready to wrap up or mark completed.",
                        task.title, mins_left
                    );

                    let _ = db.persist_tick(
                        task.id,
                        elapsed,
                        remaining,
                        None,
                        Some(true),
                        None,
                        &task.task_day,
                    );

                    let _ = db.add_notification(
                        Some(task.id),
                        &task.title,
                        &today_local_str(),
                        "warning_10m",
                        &msg,
                    );

                    let sound_on = task.sound_enabled && settings.sound_enabled;
                    let payload = TimerAlertPayload {
                        alert_id: format!("warn-{}-{}", task.id, now_dt.timestamp()),
                        task_id: task.id,
                        task_title: task.title.clone(),
                        task_day: task.task_day.clone(),
                        category: task.category.clone(),
                        priority: task.priority.clone(),
                        alert_type: "warning_10m".to_string(),
                        message: msg.clone(),
                        remaining_seconds: remaining,
                        duration_minutes: task.duration_minutes,
                        ringtone: "warning".to_string(),
                        volume: settings.alarm_volume,
                        repeat: false,
                        sound_enabled: sound_on,
                        created_at: now_utc_str(),
                    };

                    // Play native OS audio even if system notifications are OFF
                    if sound_on {
                        alarm.play("warning", settings.alarm_volume, false);
                    }

                    // Send OS notification if enabled
                    if settings.system_notifications_enabled {
                        let _ = app
                            .notification()
                            .builder()
                            .title(format!("ChronoTask — {} min left", mins_left))
                            .body(&msg)
                            .show();
                    }

                    // Request taskbar/dock attention
                    if let Some(win) = app.get_webview_window("main") {
                        let _ = win.request_user_attention(Some(UserAttentionType::Informational));
                    }

                    let _ = app.emit("timer:alert", &payload);
                }

                // 2) Check task timer completion
                if remaining <= 0 && !task.complete_notified {
                    current_status = "overdue".to_string();
                    let msg = format!(
                        "Time is up for \"{}\"! Mark it completed or add extra time.",
                        task.title
                    );

                    let _ = db.persist_tick(
                        task.id,
                        elapsed,
                        0,
                        Some("overdue"),
                        Some(true),
                        Some(true),
                        &task.task_day,
                    );

                    let _ = db.add_notification(
                        Some(task.id),
                        &task.title,
                        &today_local_str(),
                        "completed",
                        &msg,
                    );

                    let sound_on = task.sound_enabled && settings.sound_enabled;
                    let payload = TimerAlertPayload {
                        alert_id: format!("done-{}-{}", task.id, now_dt.timestamp()),
                        task_id: task.id,
                        task_title: task.title.clone(),
                        task_day: task.task_day.clone(),
                        category: task.category.clone(),
                        priority: task.priority.clone(),
                        alert_type: "completed".to_string(),
                        message: msg.clone(),
                        remaining_seconds: 0,
                        duration_minutes: task.duration_minutes,
                        ringtone: settings.alarm_ringtone.clone(),
                        volume: settings.alarm_volume,
                        repeat: settings.repeat_completion_alarm,
                        sound_enabled: sound_on,
                        created_at: now_utc_str(),
                    };

                    // Play native alarm sound even if system notifications are OFF
                    if sound_on {
                        alarm.play(
                            &settings.alarm_ringtone,
                            settings.alarm_volume,
                            settings.repeat_completion_alarm,
                        );
                    }

                    // Send OS notification if enabled
                    if settings.system_notifications_enabled {
                        let _ = app
                            .notification()
                            .builder()
                            .title("ChronoTask — Timer Completed!")
                            .body(&msg)
                            .show();
                    }

                    // Bring window forward so user sees "Mark Completed" immediately
                    if let Some(win) = app.get_webview_window("main") {
                        if settings.bring_to_front_on_alert {
                            let _ = win.show();
                            let _ = win.unminimize();
                            let _ = win.set_focus();
                        }
                        let _ = win.request_user_attention(Some(UserAttentionType::Critical));
                    }

                    let _ = app.emit("timer:alert", &payload);
                    let _ = app.emit("tasks:changed", ());
                } else if should_checkpoint {
                    let _ = db.persist_tick(
                        task.id,
                        elapsed,
                        remaining,
                        None,
                        None,
                        None,
                        &task.task_day,
                    );
                }

                ticks.push(TimerTickItem {
                    id: task.id,
                    title: task.title,
                    task_day: task.task_day,
                    status: current_status,
                    duration_minutes: task.duration_minutes,
                    elapsed_seconds: elapsed,
                    remaining_seconds: remaining,
                    warn_before_minutes: task.warn_before_minutes,
                    warn_sent,
                    priority: task.priority,
                    category: task.category,
                });
            }

            // Update tray hover tooltip, menu bar title, and OS window title with active timer(s)
            let active_ticks: Vec<&TimerTickItem> =
                ticks.iter().filter(|t| t.status == "running").collect();
            if let Some(primary) = active_ticks.first() {
                let h = primary.remaining_seconds / 3600;
                let m = (primary.remaining_seconds % 3600) / 60;
                let s = primary.remaining_seconds % 60;
                let clock = if h > 0 {
                    format!("{:02}:{:02}:{:02}", h, m, s)
                } else {
                    format!("{:02}:{:02}", m, s)
                };
                let full_clock = format!("{:02}:{:02}:{:02}", h, m, s);

                if let Some(tray) = app.tray_by_id("chronotask-tray") {
                    let tip_lines: Vec<String> = active_ticks
                        .iter()
                        .take(5)
                        .map(|t| {
                            let th = t.remaining_seconds / 3600;
                            let tm = (t.remaining_seconds % 3600) / 60;
                            let ts = t.remaining_seconds % 60;
                            format!("{} — {:02}:{:02}:{:02} left", t.title, th, tm, ts)
                        })
                        .collect();
                    let tip = format!("ChronoTask\n{}", tip_lines.join("\n"));
                    let _ = tray.set_tooltip(Some(&tip));
                    // Displays countdown beside icon on macOS & supported Linux trays
                    let _ = tray.set_title(Some(&format!(" {}", clock)));
                }

                // Taskbar / Alt+Tab / Window hover shows live time + task name on all OSes
                if let Some(win) = app.get_webview_window("main") {
                    let suffix = if active_ticks.len() > 1 {
                        format!(" (+{})", active_ticks.len() - 1)
                    } else {
                        String::new()
                    };
                    let _ = win.set_title(&format!(
                        "{} · {}{} — ChronoTask",
                        full_clock, primary.title, suffix
                    ));
                }
            } else {
                if let Some(tray) = app.tray_by_id("chronotask-tray") {
                    let _ = tray.set_tooltip(Some("ChronoTask — No active timer"));
                    let _ = tray.set_title(None::<&str>);
                }
                if let Some(win) = app.get_webview_window("main") {
                    let _ = win.set_title("ChronoTask — Task & Timer Manager");
                }
            }

            let _ = app.emit("timer:tick", &ticks);
        }
    });
}

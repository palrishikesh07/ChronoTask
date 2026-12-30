mod audio;
mod commands;
mod db;
mod models;
mod timer_engine;

use audio::AlarmController;
use commands::AppState;
use db::Database;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Manager, WindowEvent};

fn show_main_window(app: &tauri::AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.show();
        let _ = win.unminimize();
        let _ = win.set_focus();
        println!("[ChronoTask] Window restored from system tray.");
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            // Resolve cross-platform OS app data dir (~/.local/share, %APPDATA%, ~/Library/Application Support)
            let data_dir = app
                .path()
                .app_data_dir()
                .or_else(|_| dirs::data_local_dir().ok_or("No data dir"))
                .expect("Failed to resolve cross-platform app data directory");
            let db_path = data_dir.join("chronotask.db");

            let database = Database::open(db_path).expect("Failed to initialize SQLite database");
            let alarm = AlarmController::new();

            // Manage shared state
            app.manage(AppState {
                db: database.clone(),
                alarm: alarm.clone(),
            });

            // Build cross-platform System Tray
            let show_item = MenuItem::with_id(app, "show", "Open ChronoTask", true, None::<&str>)?;
            let pause_active_item =
                MenuItem::with_id(app, "pause_active", "Pause Active Timer", true, None::<&str>)?;
            let complete_active_item =
                MenuItem::with_id(app, "complete_active", "Mark Active Completed", true, None::<&str>)?;
            let stop_alarm_item =
                MenuItem::with_id(app, "stop_alarm", "Silence Alarm", true, None::<&str>)?;
            let sep = PredefinedMenuItem::separator(app)?;
            let quit_item = MenuItem::with_id(app, "quit", "Quit ChronoTask", true, None::<&str>)?;
            let menu = Menu::with_items(
                app,
                &[
                    &show_item,
                    &pause_active_item,
                    &complete_active_item,
                    &stop_alarm_item,
                    &sep,
                    &quit_item,
                ],
            )?;

            let mut tray_builder = TrayIconBuilder::with_id("chronotask-tray")
                .tooltip("ChronoTask — Ready")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => show_main_window(app),
                    "pause_active" => {
                        if let Some(state) = app.try_state::<AppState>() {
                            if let Ok(running) = state.db.list_running_tasks() {
                                if let Some(first) = running.first() {
                                    let _ = state.db.pause_task(first.id);
                                    let _ = tauri::Emitter::emit(app, "tasks:changed", ());
                                }
                            }
                        }
                    }
                    "complete_active" => {
                        if let Some(state) = app.try_state::<AppState>() {
                            state.alarm.stop();
                            if let Ok(running) = state.db.list_running_tasks() {
                                if let Some(first) = running.first() {
                                    let _ = state.db.complete_task(first.id);
                                    let _ = tauri::Emitter::emit(app, "tasks:changed", ());
                                }
                            }
                        }
                    }
                    "stop_alarm" => {
                        if let Some(state) = app.try_state::<AppState>() {
                            state.alarm.stop();
                        }
                    }
                    "quit" => {
                        println!("[ChronoTask] Quit requested from system tray — exiting.");
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_main_window(tray.app_handle());
                    }
                });

            // Embed yellow-gold brand icons directly so Cargo tracks icon changes on all platforms
            let tray_icon =
                tauri::image::Image::from_bytes(include_bytes!("../icons/128x128.png")).ok();
            let window_icon =
                tauri::image::Image::from_bytes(include_bytes!("../icons/icon.png")).ok();

            if let Some(icon) = tray_icon.or_else(|| app.default_window_icon().cloned()) {
                tray_builder = tray_builder.icon(icon);
            }
            let _ = tray_builder.build(app);

            // Handle minimize-to-tray on close & ensure window icon is set on all platforms
            let app_handle = app.handle().clone();
            if let Some(win) = app.get_webview_window("main") {
                if let Some(icon) = window_icon.or_else(|| app.default_window_icon().cloned()) {
                    let _ = win.set_icon(icon);
                }
                win.on_window_event(move |event| {
                    if let WindowEvent::CloseRequested { api, .. } = event {
                        let minimize = app_handle
                            .try_state::<AppState>()
                            .and_then(|s| s.db.get_settings().ok())
                            .map(|cfg| cfg.minimize_to_tray)
                            .unwrap_or(true);
                        if minimize {
                            api.prevent_close();
                            if let Some(w) = app_handle.get_webview_window("main") {
                                let _ = w.hide();
                            }
                            println!(
                                "[ChronoTask] Window hidden to system tray (timers keep running). Use tray menu 'Quit ChronoTask' to exit, or disable 'Minimize to System Tray on Close' in Settings."
                            );
                        } else {
                            println!("[ChronoTask] Window closed — exiting application.");
                            if let Some(state) = app_handle.try_state::<AppState>() {
                                state.alarm.stop();
                            }
                            app_handle.exit(0);
                        }
                    }
                });
            }

            // Spawn background timer engine thread (runs even when window is hidden/minimized)
            timer_engine::spawn_timer_engine(app.handle().clone(), database, alarm);

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::list_tasks_by_day,
            commands::list_running_tasks,
            commands::create_task,
            commands::update_task,
            commands::delete_task,
            commands::start_task,
            commands::pause_task,
            commands::complete_task,
            commands::reset_task,
            commands::extend_task,
            commands::stop_alarm,
            commands::play_test_alarm,
            commands::send_test_alert,
            commands::get_daily_report,
            commands::get_weekly_report,
            commands::get_monthly_report,
            commands::list_month_stats,
            commands::list_categories,
            commands::create_category,
            commands::delete_category,
            commands::list_notifications,
            commands::unread_notification_count,
            commands::mark_notifications_read,
            commands::clear_notifications,
            commands::get_settings,
            commands::update_settings,
            commands::get_db_info,
            commands::optimize_db,
            commands::export_report,
            commands::export_full_backup,
            commands::list_todos_by_day,
            commands::create_todo,
            commands::update_todo,
            commands::toggle_todo,
            commands::delete_todo,
            commands::start_timer_from_todo,
            commands::list_todo_month_counts,
            commands::copy_todos_from_day,
            commands::set_all_todos_completed,
            commands::clear_completed_todos,
            commands::export_sqlite_backup,
            commands::import_sqlite_backup,
        ])
        .run(tauri::generate_context!())
        .expect("error while running ChronoTask");
}

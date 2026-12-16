mod backup;
mod db;
mod syncfs;
mod updater;

use serde::Serialize;
use std::sync::Mutex;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

pub const DEFAULT_HOTKEY: &str = "Ctrl+Alt+Space";

struct HasTray(bool);

/// Закрытие главного окна: в трей или выход (meta `close_to_tray`, Настройки).
/// По умолчанию: Windows — в трей (напоминания), Linux — выход: трей «создаётся» и без хоста
/// в панели (niri, DMS), и спрятанное окно потом не вернуть.
fn close_to_tray(app: &AppHandle) -> bool {
    if !app.state::<HasTray>().0 {
        return false;
    }
    let v = app.state::<db::Store>().0.lock().ok().and_then(|c| db::meta(&c, "close_to_tray"));
    match v.as_deref() {
        Some("1") => true,
        Some("0") => false,
        _ => cfg!(windows),
    }
}

/// Окно быстрой записи создаётся скрытым при старте: показать готовое окно быстрее, чем создать.
fn show_capture(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("capture") {
        let _ = w.set_size(tauri::LogicalSize::new(560.0, 120.0));
        let _ = w.center();
        let _ = w.show();
        let _ = w.set_focus();
        let _ = w.emit("capture:open", ());
    }
}

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

fn register_hotkey(app: &AppHandle, hk: &str) -> Result<(), String> {
    let sc: Shortcut = hk.parse().map_err(|e| format!("не понял сочетание «{hk}»: {e}"))?;
    let gs = app.global_shortcut();
    gs.unregister_all().map_err(|e| e.to_string())?;
    gs.on_shortcut(sc, |app, _sc, ev| {
        if ev.state == ShortcutState::Pressed {
            show_capture(app);
        }
    })
    .map_err(|e| format!("сочетание «{hk}» занято или недоступно: {e}"))
}

#[tauri::command]
fn set_hotkey(app: AppHandle, hotkey: String) -> Result<(), String> {
    register_hotkey(&app, &hotkey)
}

#[tauri::command]
fn hide_capture(app: AppHandle) {
    if let Some(w) = app.get_webview_window("capture") {
        let _ = w.hide();
    }
}

#[derive(Serialize)]
struct Platform {
    os: &'static str,
    wayland: bool,
    exe: String,
    /// обновляться умеет установка NSIS (Windows) и AppImage; .deb и сборка install-local — нет
    updatable: bool,
}

#[tauri::command]
fn platform() -> Platform {
    Platform {
        os: std::env::consts::OS,
        wayland: std::env::var_os("WAYLAND_DISPLAY").is_some(),
        exe: std::env::current_exe().map(|p| p.display().to_string()).unwrap_or_default(),
        updatable: cfg!(windows) || std::env::var_os("APPIMAGE").is_some(),
    }
}

fn wants_capture(args: &[String]) -> bool {
    args.iter().any(|a| a == "--capture")
}

/// Трей (SPEC §10): «Новая запись», «Что-то мешает» (Проблема), «Вечерняя проверка», «Открыть», «Выйти».
fn tray(app: &tauri::App) -> tauri::Result<()> {
    let capture = MenuItem::with_id(app, "capture", "Новая запись", true, None::<&str>)?;
    let problem = MenuItem::with_id(app, "problem", "Что-то мешает", true, None::<&str>)?;
    let evening = MenuItem::with_id(app, "evening", "Вечерняя проверка", true, None::<&str>)?;
    let open = MenuItem::with_id(app, "open", "Открыть Grove", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Выйти", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(app, &[&capture, &problem, &evening, &open, &sep, &quit])?;
    TrayIconBuilder::with_id("main")
        .icon(app.default_window_icon().cloned().ok_or(tauri::Error::InvalidIcon(std::io::Error::other("нет иконки")))?)
        .tooltip("Grove")
        .menu(&menu)
        .show_menu_on_left_click(true)
        .on_menu_event(|app, ev| match ev.id.as_ref() {
            "capture" => show_capture(app),
            "evening" => {
                show_main(app);
                let _ = app.emit_to("main", "open-evening", ());
            }
            "problem" => {
                show_main(app);
                let _ = app.emit_to("main", "open-problem", ());
            }
            "open" => show_main(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .build(app)?;
    Ok(())
}

pub fn run() {
    tauri::Builder::default()
        // Второй запуск передаёт аргументы первому: `grove --capture` открывает окно записи
        // (так горячая клавиша работает и в Wayland, где приложению общие сочетания недоступны).
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            if wants_capture(&args) {
                show_capture(app)
            } else {
                show_main(app)
            }
        }))
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(updater::Pending(Mutex::new(None)))
        .plugin(tauri_plugin_autostart::init(tauri_plugin_autostart::MacosLauncher::LaunchAgent, Some(vec!["--hidden"])))
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            let conn = db::open(&dir.join("grove.db"))?;
            let hotkey = db::meta(&conn, "hotkey").unwrap_or_else(|| DEFAULT_HOTKEY.to_string());
            // Windows: своя полоса окна (TitleBar.tsx) вместо системной, пока в Настройках не выбрана «Системная».
            #[cfg(windows)]
            if db::meta(&conn, "titlebar").as_deref() != Some("native") {
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.set_decorations(false);
                }
            }
            app.manage(db::Store(Mutex::new(conn)));

            WebviewWindowBuilder::new(app, "capture", WebviewUrl::App("capture.html".into()))
                .title("Grove — запись")
                .inner_size(560.0, 120.0)
                // min = max: Wayland-композиторы (niri) иначе открывают плавающее окно своего размера.
                .min_inner_size(560.0, 120.0)
                .max_inner_size(560.0, 120.0)
                .resizable(false)
                .decorations(false)
                .always_on_top(true)
                .skip_taskbar(true)
                .visible(false)
                .theme(Some(tauri::Theme::Dark))
                .background_color(tauri::window::Color(0x17, 0x1a, 0x18, 0xff))
                .center()
                .build()?;

            // Без трея (нет хоста в панели) закрытое окно не вернуть, кроме повторного запуска — это допустимо:
            // второй запуск покажет окно через single-instance.
            let has_tray = tray(app).map_err(|e| eprintln!("трей: {e}")).is_ok();
            app.manage(HasTray(has_tray));
            // Автозапуск стартует свёрнутым в трей (§10).
            if has_tray && std::env::args().any(|a| a == "--hidden") {
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.hide();
                }
            }

            if let Err(e) = register_hotkey(app.handle(), &hotkey) {
                eprintln!("горячая клавиша: {e}");
            }
            if wants_capture(&std::env::args().collect::<Vec<_>>()) {
                show_capture(app.handle());
            }
            Ok(())
        })
        .on_window_event(|w, ev| {
            // Закрыли главное окно: в трей (напоминания продолжают работать) или выход — по настройке.
            if w.label() == "main" {
                if let WindowEvent::CloseRequested { api, .. } = ev {
                    if close_to_tray(w.app_handle()) {
                        api.prevent_close();
                        let _ = w.hide();
                    } else {
                        w.app_handle().exit(0);
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![db::db_select, db::db_batch, set_hotkey, hide_capture, platform, syncfs::sync_list, syncfs::sync_read_from, syncfs::sync_append, syncfs::sync_check, backup::db_backup, backup::save_export, updater::update_check, updater::update_install])
        .run(tauri::generate_context!())
        .expect("не удалось запустить Grove");
}

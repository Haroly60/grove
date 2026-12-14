mod db;

use serde::Serialize;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

pub const DEFAULT_HOTKEY: &str = "Ctrl+Alt+Space";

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
}

#[tauri::command]
fn platform() -> Platform {
    Platform {
        os: std::env::consts::OS,
        wayland: std::env::var_os("WAYLAND_DISPLAY").is_some(),
        exe: std::env::current_exe().map(|p| p.display().to_string()).unwrap_or_default(),
    }
}

fn wants_capture(args: &[String]) -> bool {
    args.iter().any(|a| a == "--capture")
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
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            let conn = db::open(&dir.join("grove.db"))?;
            let hotkey = db::meta(&conn, "hotkey").unwrap_or_else(|| DEFAULT_HOTKEY.to_string());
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

            if let Err(e) = register_hotkey(app.handle(), &hotkey) {
                eprintln!("горячая клавиша: {e}");
            }
            if wants_capture(&std::env::args().collect::<Vec<_>>()) {
                show_capture(app.handle());
            }
            Ok(())
        })
        .on_window_event(|w, ev| {
            // Пока нет трея (M2): закрыли главное окно — выходим, а не висим со скрытым окном записи.
            if w.label() == "main" {
                if let WindowEvent::CloseRequested { .. } = ev {
                    w.app_handle().exit(0);
                }
            }
        })
        .invoke_handler(tauri::generate_handler![db::db_select, db::db_batch, set_hotkey, hide_capture, platform])
        .run(tauri::generate_context!())
        .expect("не удалось запустить Grove");
}

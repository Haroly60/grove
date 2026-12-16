//! Обновления (SPEC §16.4, M17): сеть — только по нажатию «Проверить обновления».
//! Каналы: стабильный — последний релиз по тегу v*; тестовый — пререлиз `nightly` (каждый коммит в main).
use serde::Serialize;
use std::sync::Mutex;
use tauri::{AppHandle, Manager};
use tauri_plugin_updater::{Update, UpdaterExt};

const STABLE: &str = "https://github.com/Haroly60/grove/releases/latest/download/latest.json";
const TEST: &str = "https://github.com/Haroly60/grove/releases/download/nightly/latest.json";

/// Найденное обновление ждёт «Обновить и перезапустить».
pub struct Pending(pub Mutex<Option<Update>>);

#[derive(Serialize)]
pub struct Found {
    version: String,
    notes: Option<String>,
}

fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}

#[tauri::command]
pub async fn update_check(app: AppHandle, channel: String) -> Result<Option<Found>, String> {
    let url = if channel == "test" { TEST } else { STABLE };
    let up = app.updater_builder().endpoints(vec![url.parse().map_err(err)?]).map_err(err)?.build().map_err(err)?;
    // Нет latest.json в канале (404): у стабильного так, пока не вышел первый выпуск с обновлятором — это не ошибка.
    let found = match up.check().await {
        Err(tauri_plugin_updater::Error::ReleaseNotFound) => return Err("NO_RELEASE".into()),
        r => r.map_err(err)?,
    };
    let out = found.as_ref().map(|u| Found { version: u.version.clone(), notes: u.body.clone() });
    *app.state::<Pending>().0.lock().map_err(err)? = found;
    Ok(out)
}

#[tauri::command]
pub async fn update_install(app: AppHandle) -> Result<(), String> {
    let u = app.state::<Pending>().0.lock().map_err(err)?.take().ok_or("Сначала проверь обновления")?;
    before_update(&app, &u.version)?;
    u.download_and_install(|_, _| {}, || {}).await.map_err(err)?;
    app.restart();
}

/// Копия базы прямо перед установкой: `backups/grove-before-<версия>.db`, держится одна (последняя).
fn before_update(app: &AppHandle, version: &str) -> Result<(), String> {
    let dir = crate::backup::backups_dir(app)?;
    std::fs::create_dir_all(&dir).map_err(err)?;
    for e in std::fs::read_dir(&dir).map_err(err)?.flatten() {
        if e.file_name().to_string_lossy().starts_with("grove-before-") {
            let _ = std::fs::remove_file(e.path());
        }
    }
    let safe: String = version.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '.' || *c == '-').collect();
    let file = dir.join(format!("grove-before-{safe}.db"));
    let store = app.state::<crate::db::Store>();
    let conn = store.0.lock().map_err(|_| "база недоступна")?;
    conn.execute("VACUUM INTO ?1", [file.to_string_lossy().as_ref()]).map_err(|e| format!("Копия базы перед обновлением не сделана: {e}"))?;
    Ok(())
}

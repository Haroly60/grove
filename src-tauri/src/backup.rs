//! Резервные копии базы (раз в день, последние 7) и сохранение экспорта. День считает TS (граница дня — 4:00).
use rusqlite::Connection;
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

use crate::db::Store;

pub const KEEP: usize = 7;

#[derive(Serialize)]
pub struct BackupInfo {
    dir: String,
    count: usize,
    last: Option<String>,
}

fn valid_day(day: &str) -> bool {
    day.len() == 10 && day.chars().enumerate().all(|(i, c)| if i == 4 || i == 7 { c == '-' } else { c.is_ascii_digit() })
}

fn copies(dir: &Path) -> Vec<String> {
    let mut v: Vec<String> = fs::read_dir(dir)
        .map(|it| it.filter_map(|e| e.ok()).filter_map(|e| e.file_name().into_string().ok()).collect())
        .unwrap_or_default();
    v.retain(|n| n.starts_with("grove-") && n.ends_with(".db") && valid_day(&n[6..n.len() - 3]));
    v.sort();
    v
}

/// Копия за день (если её ещё нет) через VACUUM INTO — целостный снимок без остановки записи; старые сверх KEEP удаляются.
pub fn backup(conn: &Connection, dir: &Path, day: &str) -> Result<BackupInfo, String> {
    if !valid_day(day) {
        return Err(format!("неверный день: {day}"));
    }
    fs::create_dir_all(dir).map_err(|e| format!("Не создать {}: {e}", dir.display()))?;
    let file = dir.join(format!("grove-{day}.db"));
    if !file.exists() {
        let tmp = dir.join(format!("grove-{day}.db.part"));
        let _ = fs::remove_file(&tmp);
        conn.execute("VACUUM INTO ?1", [tmp.to_string_lossy().as_ref()]).map_err(|e| format!("Копия не сделана: {e}"))?;
        fs::rename(&tmp, &file).map_err(|e| format!("Копия не сделана: {e}"))?;
    }
    let mut all = copies(dir);
    while all.len() > KEEP {
        let _ = fs::remove_file(dir.join(all.remove(0)));
    }
    Ok(BackupInfo { dir: dir.to_string_lossy().into_owned(), count: all.len(), last: all.last().map(|n| n[6..16].to_string()) })
}

pub(crate) fn backups_dir(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().app_data_dir().map_err(|e| e.to_string())?.join("backups"))
}

#[tauri::command]
pub fn db_backup(app: AppHandle, store: tauri::State<Store>, day: String) -> Result<BackupInfo, String> {
    let dir = backups_dir(&app)?;
    let conn = store.0.lock().map_err(|_| "база недоступна")?;
    backup(&conn, &dir, &day)
}

/// Файл экспорта — в «Загрузки» (нет такой папки — в домашнюю). Возвращает полный путь.
#[tauri::command]
pub fn save_export(app: AppHandle, name: String, text: String) -> Result<String, String> {
    if name.is_empty() || name.contains(['/', '\\']) || name.starts_with('.') {
        return Err("неверное имя файла".into());
    }
    let dir = app.path().download_dir().or_else(|_| app.path().home_dir()).map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = dir.join(&name);
    fs::write(&path, text.as_bytes()).map_err(|e| format!("Не записать {}: {e}", path.display()))?;
    Ok(path.to_string_lossy().into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn daily_copy_keeps_seven_and_is_readable() {
        let dir = std::env::temp_dir().join(format!("grove-backup-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch("CREATE TABLE t (a TEXT); INSERT INTO t VALUES ('Сон');").unwrap();
        for d in 1..=9 {
            let info = backup(&conn, &dir, &format!("2026-12-{d:02}")).unwrap();
            assert_eq!(info.count, d.min(KEEP));
        }
        // Повтор в тот же день не делает новую копию.
        assert_eq!(backup(&conn, &dir, "2026-12-09").unwrap().last.as_deref(), Some("2026-12-09"));
        let names = copies(&dir);
        assert_eq!(names.first().unwrap(), "grove-2026-12-03.db");
        assert_eq!(names.len(), KEEP);
        let copy = Connection::open(dir.join("grove-2026-12-09.db")).unwrap();
        let a: String = copy.query_row("SELECT a FROM t", [], |r| r.get(0)).unwrap();
        assert_eq!(a, "Сон");
        assert!(backup(&conn, &dir, "../evil").is_err());
        drop(copy); // Windows не даёт удалить открытый файл
        let _ = fs::remove_dir_all(dir);
    }
}

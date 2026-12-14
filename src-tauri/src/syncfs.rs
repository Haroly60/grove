//! Файлы папки синхронизации (SPEC §8). Логика — в TS (`src/db/sync.ts`); здесь только доступ к файлам.
use std::fs::{self, OpenOptions};
use std::io::{Read, Seek, SeekFrom, Write};
use std::path::Path;

fn err(e: std::io::Error, what: &str, path: &Path) -> String {
    format!("{what} {}: {e}", path.display())
}

/// Имена в папке; нет папки — пустой список.
#[tauri::command]
pub fn sync_list(dir: String) -> Vec<String> {
    fs::read_dir(&dir)
        .map(|it| it.filter_map(|e| e.ok()).filter_map(|e| e.file_name().into_string().ok()).collect())
        .unwrap_or_default()
}

/// Байты файла от смещения (сырые: обрезку по строкам делает TS).
#[tauri::command]
pub fn sync_read_from(path: String, offset: u64) -> Result<tauri::ipc::Response, String> {
    let p = Path::new(&path);
    let mut f = fs::File::open(p).map_err(|e| err(e, "Не открыть", p))?;
    let len = f.metadata().map_err(|e| err(e, "Не прочитать", p))?.len();
    let mut buf = Vec::new();
    if len > offset {
        f.seek(SeekFrom::Start(offset)).map_err(|e| err(e, "Не прочитать", p))?;
        f.read_to_end(&mut buf).map_err(|e| err(e, "Не прочитать", p))?;
    }
    Ok(tauri::ipc::Response::new(buf))
}

/// Дописать строки в свой файл месяца (UTF-8), создав папки.
#[tauri::command]
pub fn sync_append(path: String, text: String) -> Result<(), String> {
    let p = Path::new(&path);
    if let Some(dir) = p.parent() {
        fs::create_dir_all(dir).map_err(|e| err(e, "Не создать папку", dir))?;
    }
    let mut f = OpenOptions::new().create(true).append(true).open(p).map_err(|e| err(e, "Не открыть", p))?;
    f.write_all(text.as_bytes()).map_err(|e| err(e, "Не записать", p))?;
    f.sync_data().map_err(|e| err(e, "Не записать", p))
}

/// Папка есть и в неё можно писать.
#[tauri::command]
pub fn sync_check(dir: String) -> Result<(), String> {
    let p = Path::new(&dir);
    if !p.is_dir() {
        return Err(format!("Папки {} нет", p.display()));
    }
    let probe = p.join(".grove-write-test");
    fs::write(&probe, b"").map_err(|e| err(e, "Нельзя писать в", p))?;
    let _ = fs::remove_file(probe);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn append_and_read_from_offset() {
        let dir = std::env::temp_dir().join(format!("grove-syncfs-{}", std::process::id()));
        let file = dir.join("a").join("2026-12.jsonl");
        let path = file.to_string_lossy().to_string();
        sync_append(path.clone(), "один\n".into()).unwrap();
        sync_append(path.clone(), "два\n".into()).unwrap();
        assert_eq!(sync_list(dir.join("a").to_string_lossy().to_string()), vec!["2026-12.jsonl".to_string()]);
        assert!(sync_check(dir.to_string_lossy().to_string()).is_ok());
        assert!(sync_check(dir.join("нет").to_string_lossy().to_string()).is_err());
        let mut f = fs::File::open(&file).unwrap();
        f.seek(SeekFrom::Start("один\n".len() as u64)).unwrap();
        let mut s = String::new();
        f.read_to_string(&mut s).unwrap();
        assert_eq!(s, "два\n");
        fs::remove_dir_all(dir).unwrap();
    }
}

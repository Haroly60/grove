// Тонкий доступ к SQLite: одно соединение, пакет выражений = одна транзакция.
// Вся логика (миграции, op-log, HLC) — в TypeScript (src/db, src/core).
use rusqlite::types::{Value as Sql, ValueRef};
use rusqlite::Connection;
use serde::Deserialize;
use serde_json::{Map, Number, Value};
use std::path::Path;
use std::sync::Mutex;

pub struct Store(pub Mutex<Connection>);

#[derive(Deserialize)]
pub struct Stmt {
    sql: String,
    #[serde(default)]
    params: Vec<Value>,
}

pub fn open(path: &Path) -> rusqlite::Result<Connection> {
    let conn = Connection::open(path)?;
    conn.execute_batch(
        "PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;",
    )?;
    Ok(conn)
}

pub fn meta(conn: &Connection, key: &str) -> Option<String> {
    // До первой миграции таблицы meta нет — это не ошибка.
    conn.query_row("SELECT value FROM meta WHERE key = ?1", [key], |r| r.get(0)).ok()
}

fn to_sql(v: &Value) -> Result<Sql, String> {
    Ok(match v {
        Value::Null => Sql::Null,
        Value::Bool(b) => Sql::Integer(*b as i64),
        Value::Number(n) => match n.as_i64() {
            Some(i) => Sql::Integer(i),
            None => Sql::Real(n.as_f64().ok_or("число вне диапазона")?),
        },
        Value::String(s) => Sql::Text(s.clone()),
        _ => return Err("параметр SQL должен быть строкой, числом или null".into()),
    })
}

fn from_sql(v: ValueRef) -> Value {
    match v {
        ValueRef::Null => Value::Null,
        ValueRef::Integer(i) => Value::from(i),
        ValueRef::Real(f) => Number::from_f64(f).map(Value::Number).unwrap_or(Value::Null),
        ValueRef::Text(t) => Value::String(String::from_utf8_lossy(t).into_owned()),
        ValueRef::Blob(_) => Value::Null,
    }
}

fn params(p: &[Value]) -> Result<Vec<Sql>, String> {
    p.iter().map(to_sql).collect()
}

pub fn select(conn: &Connection, sql: &str, p: &[Value]) -> Result<Vec<Map<String, Value>>, String> {
    let mut st = conn.prepare(sql).map_err(|e| e.to_string())?;
    let names: Vec<String> = st.column_names().iter().map(|s| s.to_string()).collect();
    let mut rows = st
        .query(rusqlite::params_from_iter(params(p)?))
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    while let Some(row) = rows.next().map_err(|e| e.to_string())? {
        let mut m = Map::new();
        for (i, n) in names.iter().enumerate() {
            m.insert(n.clone(), from_sql(row.get_ref(i).map_err(|e| e.to_string())?));
        }
        out.push(m);
    }
    Ok(out)
}

pub fn batch(conn: &mut Connection, stmts: &[Stmt]) -> Result<(), String> {
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    for s in stmts {
        tx.execute(&s.sql, rusqlite::params_from_iter(params(&s.params)?))
            .map_err(|e| e.to_string())?;
    }
    tx.commit().map_err(|e| e.to_string()) // без commit транзакция откатывается при drop
}

#[tauri::command]
pub fn db_select(
    store: tauri::State<Store>,
    sql: String,
    params: Vec<Value>,
) -> Result<Vec<Map<String, Value>>, String> {
    let conn = store.0.lock().map_err(|_| "база недоступна")?;
    select(&conn, &sql, &params)
}

#[tauri::command]
pub fn db_batch(store: tauri::State<Store>, stmts: Vec<Stmt>) -> Result<(), String> {
    let mut conn = store.0.lock().map_err(|_| "база недоступна")?;
    batch(&mut conn, &stmts)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn batch_is_atomic() {
        let mut c = Connection::open_in_memory().unwrap();
        c.execute_batch("CREATE TABLE t (a TEXT NOT NULL)").unwrap();
        let bad: Vec<Stmt> = serde_json::from_value(json!([
            {"sql": "INSERT INTO t VALUES (?)", "params": ["x"]},
            {"sql": "INSERT INTO t VALUES (?)", "params": [null]}
        ]))
        .unwrap();
        assert!(batch(&mut c, &bad).is_err());
        assert!(select(&c, "SELECT * FROM t", &[]).unwrap().is_empty());
        let ok: Vec<Stmt> = serde_json::from_value(json!([{"sql": "INSERT INTO t VALUES (?)", "params": ["Сон"]}])).unwrap();
        batch(&mut c, &ok).unwrap();
        assert_eq!(select(&c, "SELECT a FROM t", &[]).unwrap()[0]["a"], json!("Сон"));
    }
}

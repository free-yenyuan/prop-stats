#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use propstats_core::{db::open_db, dispatch};
use std::sync::Mutex;
use tauri::{Manager, State};

struct AppState {
    db: Mutex<propstats_core::rusqlite::Connection>,
}

#[tauri::command]
fn ping() -> String {
    "pong".to_string()
}

#[tauri::command]
fn api_dispatch(
    command: String,
    args: serde_json::Value,
    state: State<'_, AppState>,
) -> Result<serde_json::Value, String> {
    let mut conn = state
        .db
        .lock()
        .map_err(|_| "数据库状态异常，请重试".to_string())?;
    dispatch(&mut conn, &command, &args)
}

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let data_dir = app
                .path()
                .app_data_dir()
                .map_err(|e| std::io::Error::new(std::io::ErrorKind::Other, e.to_string()))?;
            std::fs::create_dir_all(&data_dir)?;
            let db_path = data_dir.join("propstats.db");
            let db_path_str = db_path.to_string_lossy().to_string();
            let conn = open_db(&db_path_str)
                .map_err(|e| std::io::Error::new(std::io::ErrorKind::Other, e))?;
            app.manage(AppState { db: Mutex::new(conn) });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![ping, api_dispatch])
        .run(tauri::generate_context!())
        .expect("error while running PropStats");
}

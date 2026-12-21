//! PropStats local HTTP API server.
//!
//! Run: `cargo run -p propstats-server -- --port 8787 --db ./data/propstats.db`
//! Binds 127.0.0.1 only. Supports POST /api/:command, GET /healthz, OPTIONS.

use propstats_core::db::open_db;
use propstats_core::dispatch;
use propstats_core::rusqlite::Connection;
use serde_json::{json, Value};
use std::env;
use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::thread;

struct Config {
    port: u16,
    db_path: String,
    reset: bool,
}

fn usage() -> &'static str {
    "PropStats API server\n\nUsage: propstats-server [--port 8787] [--db <path>] [--reset]\n\nEnv: PROPSTATS_DB overrides default DB path when --db is omitted.\nDefault DB: ./propstats.db (use :memory: for an ephemeral DB)."
}

fn parse_args() -> Result<Config, String> {
    let mut port: u16 = 8787;
    let mut db_path: Option<String> = env::var("PROPSTATS_DB").ok().filter(|s| !s.trim().is_empty());
    let mut reset = false;
    let mut it = env::args().skip(1);
    while let Some(arg) = it.next() {
        match arg.as_str() {
            "--port" => {
                let v = it.next().ok_or_else(|| "--port 需要一个端口号".to_string())?;
                port = v
                    .parse()
                    .map_err(|_| format!("无效端口号：{v}"))?;
            }
            "--db" => {
                let v = it.next().ok_or_else(|| "--db 需要一个数据库路径".to_string())?;
                db_path = Some(v);
            }
            "--reset" => reset = true,
            "--help" | "-h" => {
                println!("{}", usage());
                std::process::exit(0);
            }
            other => {
                return Err(format!("未知参数：{other}\n{}", usage()));
            }
        }
    }
    Ok(Config {
        port,
        db_path: db_path.unwrap_or_else(|| "propstats.db".to_string()),
        reset,
    })
}

fn wipe_db(path: &str) -> Result<(), String> {
    if path == ":memory:" {
        return Ok(());
    }
    for suffix in ["", "-wal", "-shm"] {
        let p = format!("{path}{suffix}");
        if Path::new(&p).exists() {
            fs::remove_file(&p).map_err(|e| format!("无法重置数据库 {p}：{e}"))?;
        }
    }
    if let Some(parent) = Path::new(path).parent() {
        if !parent.as_os_str().is_empty() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("无法创建数据库目录 {}：{e}", parent.display()))?;
        }
    }
    Ok(())
}

fn status_text(status: u16) -> &'static str {
    match status {
        200 => "OK",
        204 => "No Content",
        400 => "Bad Request",
        404 => "Not Found",
        405 => "Method Not Allowed",
        500 => "Internal Server Error",
        _ => "OK",
    }
}

fn write_json(stream: &mut TcpStream, status: u16, body: &Value) -> std::io::Result<()> {
    let payload = serde_json::to_string(body).unwrap_or_else(|_| "{\"error\":\"序列化失败\"}".to_string());
    let bytes = payload.as_bytes();
    let head = format!(
        "HTTP/1.1 {status} {}\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: {}\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Allow-Methods: GET, POST, OPTIONS\r\nAccess-Control-Allow-Headers: Content-Type\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n",
        status_text(status),
        bytes.len()
    );
    stream.write_all(head.as_bytes())?;
    stream.write_all(bytes)?;
    stream.flush()
}

fn write_empty(stream: &mut TcpStream, status: u16) -> std::io::Result<()> {
    let head = format!(
        "HTTP/1.1 {status} {}\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Allow-Methods: GET, POST, OPTIONS\r\nAccess-Control-Allow-Headers: Content-Type\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
        status_text(status)
    );
    stream.write_all(head.as_bytes())?;
    stream.flush()
}

fn handle_client(mut stream: TcpStream, db: Arc<Mutex<Connection>>) {
    let _ = stream.set_read_timeout(Some(std::time::Duration::from_secs(30)));
    let _ = stream.set_write_timeout(Some(std::time::Duration::from_secs(30)));
    let mut reader = match stream.try_clone() {
        Ok(s) => BufReader::new(s),
        Err(_) => return,
    };
    let mut request_line = String::new();
    if reader.read_line(&mut request_line).unwrap_or(0) == 0 {
        return;
    }
    let parts: Vec<&str> = request_line.trim().split_whitespace().collect();
    if parts.len() < 2 {
        let _ = write_json(&mut stream, 400, &json!({"error": "无效的 HTTP 请求"}));
        return;
    }
    let method = parts[0].to_uppercase();
    let target = parts[1];
    let path = target.split('?').next().unwrap_or(target).to_string();

    let mut content_length: usize = 0;
    loop {
        let mut line = String::new();
        match reader.read_line(&mut line) {
            Ok(0) => break,
            Ok(_) => {
                let trimmed = line.trim_end_matches(['\r', '\n']);
                if trimmed.is_empty() {
                    break;
                }
                if let Some((k, v)) = trimmed.split_once(':') {
                    if k.trim().eq_ignore_ascii_case("content-length") {
                        content_length = v.trim().parse().unwrap_or(0);
                    }
                }
                if line.len() > 65536 {
                    let _ = write_json(&mut stream, 400, &json!({"error": "请求头过大"}));
                    return;
                }
            }
            Err(_) => return,
        }
    }
    let mut body = vec![0u8; content_length];
    if content_length > 0 {
        if reader.read_exact(&mut body).is_err() {
            let _ = write_json(&mut stream, 400, &json!({"error": "读取请求体失败"}));
            return;
        }
    }

    if method == "OPTIONS" {
        let _ = write_empty(&mut stream, 204);
        return;
    }
    if method == "GET" && path == "/healthz" {
        let _ = write_json(&mut stream, 200, &json!({"ok": true, "service": "propstats"}));
        return;
    }
    if method != "POST" || !path.starts_with("/api/") {
        let _ = write_json(&mut stream, 404, &json!({"error": "未找到接口"}));
        return;
    }
    let command = path.trim_start_matches("/api/").trim_matches('/');
    if command.is_empty() {
        let _ = write_json(&mut stream, 400, &json!({"error": "缺少命令名称"}));
        return;
    }
    let body_text = match String::from_utf8(body) {
        Ok(s) => s,
        Err(_) => {
            let _ = write_json(&mut stream, 400, &json!({"error": "请求体不是有效的 UTF-8"}));
            return;
        }
    };
    let args: Value = if body_text.trim().is_empty() {
        json!({})
    } else {
        match serde_json::from_str::<Value>(&body_text) {
            Ok(v) => {
                if v.is_object() || v.is_null() {
                    v
                } else {
                    let _ = write_json(&mut stream, 400, &json!({"error": "请求体必须是 JSON 对象"}));
                    return;
                }
            }
            Err(e) => {
                let _ = write_json(
                    &mut stream,
                    400,
                    &json!({"error": format!("请求体不是有效的 JSON：{e}")}),
                );
                return;
            }
        }
    };
    let result = {
        let mut conn = match db.lock() {
            Ok(c) => c,
            Err(_) => {
                let _ = write_json(&mut stream, 500, &json!({"error": "数据库状态异常，请重试"}));
                return;
            }
        };
        dispatch(&mut conn, command, &args)
    };
    match result {
        Ok(value) => {
            let _ = write_json(&mut stream, 200, &value);
        }
        Err(err) => {
            let _ = write_json(&mut stream, 400, &json!({"error": err}));
        }
    }
}

fn main() {
    let cfg = match parse_args() {
        Ok(c) => c,
        Err(e) => {
            eprintln!("{e}");
            std::process::exit(2);
        }
    };
    if cfg.reset {
        if let Err(e) = wipe_db(&cfg.db_path) {
            eprintln!("{e}");
            std::process::exit(1);
        }
    }
    let conn = match open_db(&cfg.db_path) {
        Ok(c) => c,
        Err(e) => {
            eprintln!("{e}");
            std::process::exit(1);
        }
    };
    let listener = match TcpListener::bind(("127.0.0.1", cfg.port)) {
        Ok(l) => l,
        Err(e) => {
            eprintln!("无法监听 127.0.0.1:{}：{e}", cfg.port);
            std::process::exit(1);
        }
    };
    let actual_port = listener.local_addr().map(|a| a.port()).unwrap_or(cfg.port);
    println!(
        "PropStats API server listening on http://127.0.0.1:{actual_port} (db: {})",
        cfg.db_path
    );
    let _ = std::io::stdout().flush();
    let db = Arc::new(Mutex::new(conn));
    for incoming in listener.incoming() {
        match incoming {
            Ok(stream) => {
                let db = Arc::clone(&db);
                thread::spawn(move || handle_client(stream, db));
            }
            Err(e) => {
                eprintln!("连接失败：{e}");
            }
        }
    }
}

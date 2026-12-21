//! PropStats core library.
//!
//! One dispatcher (`dispatch`) is shared by the Tauri app and the local HTTP
//! server. All money is integer cents; split rates are basis points.

pub mod commands;
pub mod csv;
pub mod db;
pub mod import;
pub mod metrics;
pub mod models;
pub mod seed;
pub mod util;

pub use commands::dispatch;
pub use rusqlite;

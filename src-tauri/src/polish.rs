use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_sql::DbInstances;
use tauri_plugin_updater::UpdaterExt;

use crate::{Link, check_health, pool, reminders::fire_reminders, text};

// ==========================================
// AUTOSTART & NOTIFICATIONS
// ==========================================

#[tauri::command]
pub fn set_autostart(app: AppHandle, enabled: bool) -> Result<(), String> {
    let auto = app.autolaunch();
    if auto.is_enabled().map_err(|e| e.to_string())? == enabled {
        return Ok(());
    }
    let result = if enabled { auto.enable() } else { auto.disable() };
    result.map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_autostart(app: AppHandle) -> Result<bool, String> {
    app.autolaunch().is_enabled().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn send_notification(app: AppHandle, title: String, body: String) -> Result<(), String> {
    app.notification().builder().title(title).body(body).show().map_err(|e| e.to_string())
}

// ==========================================
// HEALTH CHECKS & BACKGROUND TASKS
// ==========================================

#[tauri::command]
pub async fn get_broken_links(db: State<'_, DbInstances>) -> Result<Vec<Link>, String> {
    sqlx::query_as("SELECT * FROM links WHERE status = 'broken' AND is_archived = 0 ORDER BY last_checked_at DESC")
        .fetch_all(&pool(&db).await?).await.map_err(text)
}

async fn weekly_health(app: &AppHandle) -> Result<(), String> {
    let p = pool(&app.state::<DbInstances>()).await?;
    let (stale,): (bool,) = sqlx::query_as("SELECT julianday(value) < julianday('now', '-7 days') FROM app_settings WHERE key = 'health_last_run'")
        .fetch_one(&p).await.map_err(text)?;
    if !stale {
        return Ok(());
    }
    let probe = reqwest::Client::new().head("https://example.com").timeout(Duration::from_secs(10));
    if probe.send().await.is_err() {
        return Ok(());
    }
    let links: Vec<(i64, String)> = sqlx::query_as("SELECT id, url FROM links WHERE status != 'broken'")
        .fetch_all(&p).await.map_err(text)?;
    let mut broken = 0;
    for (id, url) in links {
        if check_health(&p, id, &url).await.is_ok_and(|l| l.status == "broken") {
            broken += 1;
        }
    }
    sqlx::query("UPDATE app_settings SET value = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE key = 'health_last_run'")
        .execute(&p).await.map_err(text)?;
    app.emit("links-changed", ()).map_err(|e| e.to_string())?;
    if broken > 0 {
        send_notification(app.clone(), "Broken links found".into(), format!("Newly broken: {broken}"))?;
    }
    Ok(())
}

pub fn start(app: AppHandle) {
    let handle = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_secs(5)).await;
        loop {
            if let Err(error) = fire_reminders(&handle).await {
                eprintln!("reminder check failed: {error}");
            }
            tokio::time::sleep(Duration::from_secs(60)).await;
        }
    });
    tauri::async_runtime::spawn(async move {
        loop {
            if let Err(error) = weekly_health(&app).await {
                eprintln!("health check failed: {error}");
            }
            tokio::time::sleep(Duration::from_secs(24 * 60 * 60)).await;
        }
    });
}

// ==========================================
// UPDATER LOGIC
// ==========================================

#[derive(Serialize)]
pub struct UpdateInfo {
    pub version: String,
    pub notes: String,
}

#[tauri::command]
pub async fn check_for_updates(app: AppHandle) -> Result<Option<UpdateInfo>, String> {
    eprintln!("Checking for updates...");
    let updater = app.updater_builder().build().map_err(|e| e.to_string())?;
    
    match updater.check().await {
        Ok(Some(update)) => {
            eprintln!("Update available: {}", update.version);
            Ok(Some(UpdateInfo {
                version: update.version,
                notes: update.body.unwrap_or_else(|| "No release notes provided.".to_string()),
            }))
        }
        Ok(None) => {
            eprintln!("No update available.");
            Ok(None)
        }
        Err(e) => Err(format!("Failed to check for updates: {}", e)),
    }
}

#[tauri::command]
pub async fn install_update(app: AppHandle) -> Result<(), String> {
    eprintln!("Starting update installation...");
    let updater = app.updater_builder().build().map_err(|e| e.to_string())?;
    
    let update = updater.check().await
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "No update found to install.".to_string())?;

    let downloaded = Arc::new(AtomicUsize::new(0));
    let total = Arc::new(AtomicUsize::new(0));

    update.download_and_install(
        {
            let downloaded = downloaded.clone();
            let total = total.clone();
            let app = app.clone();
            move |chunk_length, content_length| {
                downloaded.fetch_add(chunk_length, Ordering::Relaxed);
                if let Some(len) = content_length {
                    total.store(len as usize, Ordering::Relaxed);
                }
                let d = downloaded.load(Ordering::Relaxed);
                let t = total.load(Ordering::Relaxed);
                let percent = if t > 0 { (d as f64 / t as f64) * 100.0 } else { 0.0 };
                let _ = app.emit("updater-progress", percent);
            }
        },
        {
            let app = app.clone();
            move || {
                let _ = app.emit("updater-progress", 100.0);
            }
        },
    ).await.map_err(|e| e.to_string())?;

    eprintln!("Update installed successfully.");
    Ok(())
}

#[tauri::command]
pub fn restart_app(app: AppHandle) {
    let _ = app.restart();
}
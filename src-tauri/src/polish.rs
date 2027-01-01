use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_sql::DbInstances;
use tauri_plugin_updater::{Update, UpdaterExt};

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

/// The update found by the last check, and (Windows only) its downloaded installer.
#[derive(Default)]
pub struct UpdateState {
    found: Mutex<Option<Update>>,
    ready: Mutex<Option<Arc<(Update, Vec<u8>)>>>,
}

#[derive(Serialize)]
pub struct UpdateInfo {
    pub version: String,
    pub notes: String,
}

#[tauri::command]
pub async fn check_for_updates(app: AppHandle, state: State<'_, UpdateState>) -> Result<Option<UpdateInfo>, String> {
    let update = app.updater().map_err(text_of)?.check().await
        .map_err(|e| format!("Failed to check for updates: {e}"))?;
    let info = update.as_ref().map(|u| UpdateInfo {
        version: u.version.clone(),
        notes: u.body.clone().unwrap_or_default(),
    });
    *state.found.lock().map_err(text_of)? = update;
    Ok(info)
}

/// Downloads the found update and, except on Windows, installs it.
/// Returns true when installation is deferred until `restart_app`.
#[tauri::command]
pub async fn install_update(app: AppHandle, state: State<'_, UpdateState>) -> Result<bool, String> {
    let update = state.found.lock().map_err(text_of)?.clone()
        .ok_or("No update found. Check for updates again.")?;

    let mut downloaded = 0u64;
    let mut last = None;
    let progress_app = app.clone();
    let bytes = update.download(
        move |chunk, total| {
            downloaded += chunk as u64;
            let percent = total.filter(|t| *t > 0).map(|t| (downloaded.saturating_mul(100) / t).min(100));
            if percent != last {
                last = percent;
                if let Err(error) = progress_app.emit("updater-progress", percent) {
                    eprintln!("couldn't report update progress: {error}");
                }
            }
        },
        || {},
    ).await.map_err(text_of)?;
    app.emit("updater-progress", Some(100u64)).map_err(text_of)?;

    // The Windows installer closes the app, so it only runs once the user asks to restart.
    if cfg!(windows) {
        *state.ready.lock().map_err(text_of)? = Some(Arc::new((update, bytes)));
        return Ok(true);
    }

    app.emit("updater-installing", ()).map_err(text_of)?;
    tauri::async_runtime::spawn_blocking(move || update.install(bytes))
        .await.map_err(text_of)?.map_err(text_of)?;
    Ok(false)
}

#[tauri::command]
pub async fn restart_app(app: AppHandle, state: State<'_, UpdateState>) -> Result<(), String> {
    let ready = state.ready.lock().map_err(text_of)?.clone();
    if let Some(ready) = ready {
        // On Windows this launches the installer and exits the process.
        tauri::async_runtime::spawn_blocking(move || ready.0.install(&ready.1))
            .await.map_err(text_of)?.map_err(text_of)?;
    }
    app.restart()
}

fn text_of(error: impl std::fmt::Display) -> String {
    error.to_string()
}

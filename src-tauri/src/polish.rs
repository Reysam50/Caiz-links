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
    // Development builds must never replace themselves with a release.
    if !cfg!(debug_assertions) {
        tauri::async_runtime::spawn(auto_update(app.clone()));
    }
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

const STATUS_EVENT: &str = "updater-status";
const READY_EVENT: &str = "update-ready";
const LAST_CHECKED: &str = "update_last_checked";
const RESTART_MARKER: &str = "show-after-restart";

#[derive(Clone, Serialize)]
#[serde(tag = "status", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum UpdateStatus {
    Downloading { version: String, percent: Option<u64> },
    Installing { version: String },
    Ready { version: String, install_on_restart: bool },
}

#[derive(Default)]
pub struct UpdateState {
    /// Found by the last manual check.
    found: Mutex<Option<Update>>,
    status: Mutex<Option<UpdateStatus>>,
    /// A downloaded installer that has to wait for the user to restart.
    staged: Mutex<Option<Arc<(Update, Vec<u8>)>>>,
    /// Only one download at a time, manual or automatic.
    lock: tokio::sync::Mutex<()>,
}

#[derive(Serialize)]
pub struct UpdateInfo {
    pub version: String,
    pub notes: String,
}

/// Windows closes the app to install, and a .deb install asks for a password.
/// Neither can happen silently, so both wait for the restart button.
fn install_waits_for_restart() -> bool {
    cfg!(windows) || (cfg!(target_os = "linux") && std::env::var_os("APPIMAGE").is_none())
}

fn current_status(app: &AppHandle) -> Result<Option<UpdateStatus>, String> {
    Ok(app.state::<UpdateState>().status.lock().map_err(text_of)?.clone())
}

fn set_status(app: &AppHandle, status: Option<UpdateStatus>) {
    match app.state::<UpdateState>().status.lock() {
        Ok(mut current) => *current = status.clone(),
        Err(error) => eprintln!("couldn't store update status: {error}"),
    }
    if let Err(error) = app.emit(STATUS_EVENT, status) {
        eprintln!("couldn't report update status: {error}");
    }
}

async fn record_check(app: &AppHandle) -> Result<(), String> {
    let p = pool(&app.state::<DbInstances>()).await?;
    sqlx::query(
        "INSERT INTO app_settings (key, value) VALUES ($1, strftime('%Y-%m-%dT%H:%M:%SZ','now'))
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    )
    .bind(LAST_CHECKED)
    .execute(&p)
    .await
    .map(|_| ())
    .map_err(text)
}

async fn check_is_due(app: &AppHandle) -> Result<bool, String> {
    let p = pool(&app.state::<DbInstances>()).await?;
    let (recent,): (bool,) = sqlx::query_as(
        "SELECT EXISTS(SELECT 1 FROM app_settings WHERE key = $1
         AND julianday(value) BETWEEN julianday('now', '-60 minutes') AND julianday('now'))",
    )
    .bind(LAST_CHECKED)
    .fetch_one(&p)
    .await
    .map_err(text)?;
    Ok(!recent)
}

async fn check(app: &AppHandle) -> Result<Option<Update>, String> {
    if let Err(error) = record_check(app).await {
        eprintln!("couldn't record the update check: {error}");
    }
    app.updater().map_err(text_of)?.check().await
        .map_err(|e| format!("Failed to check for updates: {e}"))
}

/// Downloads an update and installs it if that can be done without interrupting.
async fn stage(app: &AppHandle, update: Update) -> Result<(), String> {
    let state = app.state::<UpdateState>();
    let _guard = state.lock.lock().await;
    if matches!(current_status(app)?, Some(UpdateStatus::Ready { .. })) {
        return Ok(());
    }
    let version = update.version.clone();
    let result = download_and_install(app, update).await;
    match result {
        Ok(install_on_restart) => {
            set_status(app, Some(UpdateStatus::Ready { version: version.clone(), install_on_restart }));
            app.emit(READY_EVENT, version).map_err(text_of)
        }
        Err(error) => {
            set_status(app, None);
            Err(error)
        }
    }
}

async fn download_and_install(app: &AppHandle, update: Update) -> Result<bool, String> {
    let version = update.version.clone();
    set_status(app, Some(UpdateStatus::Downloading { version: version.clone(), percent: Some(0) }));

    let mut downloaded = 0u64;
    let mut last = Some(0);
    let progress_app = app.clone();
    let progress_version = version.clone();
    let bytes = update.download(
        move |chunk, total| {
            downloaded += chunk as u64;
            let percent = total.filter(|t| *t > 0).map(|t| (downloaded.saturating_mul(100) / t).min(100));
            if percent != last {
                last = percent;
                set_status(&progress_app, Some(UpdateStatus::Downloading { version: progress_version.clone(), percent }));
            }
        },
        || {},
    ).await.map_err(text_of)?;

    if install_waits_for_restart() {
        let state = app.state::<UpdateState>();
        *state.staged.lock().map_err(text_of)? = Some(Arc::new((update, bytes)));
        return Ok(true);
    }

    set_status(app, Some(UpdateStatus::Installing { version }));
    tauri::async_runtime::spawn_blocking(move || update.install(bytes))
        .await.map_err(text_of)?.map_err(text_of)?;
    Ok(false)
}

/// Looks for an update once an hour. The time is stored, so restarts don't add checks.
async fn auto_update(app: AppHandle) {
    tokio::time::sleep(Duration::from_secs(10)).await;
    loop {
        if let Err(error) = auto_update_once(&app).await {
            eprintln!("automatic update failed: {error}");
        }
        // Wakes often so that time spent asleep is noticed soon after.
        tokio::time::sleep(Duration::from_secs(5 * 60)).await;
    }
}

async fn auto_update_once(app: &AppHandle) -> Result<(), String> {
    if current_status(app)?.is_some() || !check_is_due(app).await? {
        return Ok(());
    }
    match check(app).await? {
        Some(update) => stage(app, update).await,
        None => Ok(()),
    }
}

#[tauri::command]
pub async fn check_for_updates(app: AppHandle, state: State<'_, UpdateState>) -> Result<Option<UpdateInfo>, String> {
    let update = check(&app).await?;
    let info = update.as_ref().map(|u| UpdateInfo {
        version: u.version.clone(),
        notes: u.body.clone().unwrap_or_default(),
    });
    *state.found.lock().map_err(text_of)? = update;
    Ok(info)
}

#[tauri::command]
pub async fn install_update(app: AppHandle, state: State<'_, UpdateState>) -> Result<(), String> {
    let update = state.found.lock().map_err(text_of)?.clone()
        .ok_or("No update found. Check for updates again.")?;
    stage(&app, update).await
}

#[tauri::command]
pub fn get_update_status(app: AppHandle) -> Result<Option<UpdateStatus>, String> {
    current_status(&app)
}

fn marker_path(app: &AppHandle) -> Result<std::path::PathBuf, String> {
    Ok(app.path().app_local_data_dir().map_err(text_of)?.join(RESTART_MARKER))
}

/// Makes the next launch show its window, even if it reuses `--autostart`.
/// The user's "Launch on Startup" setting is not touched.
#[tauri::command]
pub fn prepare_restart(app: AppHandle) -> Result<(), String> {
    let path = marker_path(&app)?;
    if let Some(folder) = path.parent() {
        std::fs::create_dir_all(folder).map_err(text_of)?;
    }
    std::fs::write(path, []).map_err(text_of)
}

/// True once after `prepare_restart`.
pub fn take_restart_marker(app: &AppHandle) -> bool {
    marker_path(app).is_ok_and(|path| std::fs::remove_file(path).is_ok())
}

#[tauri::command]
pub async fn restart_app(app: AppHandle, state: State<'_, UpdateState>) -> Result<(), String> {
    let staged = state.staged.lock().map_err(text_of)?.clone();
    if let Some(staged) = staged {
        // On Windows this launches the installer and exits the process.
        let installed = tauri::async_runtime::spawn_blocking(move || staged.0.install(&staged.1))
            .await.map_err(text_of)
            .and_then(|result| result.map_err(text_of));
        if let Err(error) = installed {
            take_restart_marker(&app);
            return Err(error);
        }
    }
    app.restart()
}

fn text_of(error: impl std::fmt::Display) -> String {
    error.to_string()
}

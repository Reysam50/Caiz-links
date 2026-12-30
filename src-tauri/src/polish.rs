use std::time::Duration;

use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_sql::DbInstances;

use crate::{Link, check_health, pool, text};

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

#[tauri::command]
pub async fn get_broken_links(db: State<'_, DbInstances>) -> Result<Vec<Link>, String> {
    sqlx::query_as("SELECT * FROM links WHERE status = 'broken' AND is_archived = 0 ORDER BY last_checked_at DESC")
        .fetch_all(&pool(&db).await?).await.map_err(text)
}

#[tauri::command]
pub async fn update_link_reminder(db: State<'_, DbInstances>, id: i64, reminder_at: Option<String>) -> Result<Link, String> {
    // strftime normalises the value so that string comparison with "now" is safe.
    sqlx::query_as("UPDATE links SET reminder_at = strftime('%Y-%m-%dT%H:%M:%fZ', $1) WHERE id = $2 RETURNING *")
        .bind(reminder_at).bind(id)
        .fetch_one(&pool(&db).await?).await.map_err(text)
}

async fn fire_reminders(app: &AppHandle) -> Result<(), String> {
    let p = pool(&app.state::<DbInstances>()).await?;
    // Claim and clear in one statement, so a reminder can't fire twice.
    let due: Vec<Link> = sqlx::query_as("UPDATE links SET reminder_at = NULL WHERE reminder_at <= strftime('%Y-%m-%dT%H:%M:%fZ','now') RETURNING *")
        .fetch_all(&p).await.map_err(text)?;
    for link in due {
        let title = link.custom_title.clone().unwrap_or_else(|| link.title.clone());
        let body = if title.is_empty() { link.url.clone() } else { title };
        app.emit("reminder-due", &link).map_err(|e| e.to_string())?;
        send_notification(app.clone(), "Read later".into(), body)?;
    }
    Ok(())
}

async fn weekly_health(app: &AppHandle) -> Result<(), String> {
    let p = pool(&app.state::<DbInstances>()).await?;
    let (stale,): (bool,) = sqlx::query_as("SELECT julianday(value) < julianday('now', '-7 days') FROM app_settings WHERE key = 'health_last_run'")
        .fetch_one(&p).await.map_err(text)?;
    if !stale {
        return Ok(());
    }
    // When offline, every link would look broken. Try again next time.
    let probe = reqwest::Client::new().head("https://example.com").timeout(Duration::from_secs(10));
    if probe.send().await.is_err() {
        return Ok(());
    }
    let links: Vec<(i64, String)> = sqlx::query_as("SELECT id, url FROM links WHERE status != 'broken'")
        .fetch_all(&p).await.map_err(text)?;
    let mut broken = 0;
    for (id, url) in links {
        // A link deleted or invalid mid-run is skipped.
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
        // Give the window time to start listening.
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

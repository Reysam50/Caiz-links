use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_sql::DbInstances;

use crate::{Link, pool, polish::send_notification, text};

#[derive(Debug, Serialize, sqlx::FromRow)]
pub struct Reminder {
    id: i64,
    link_id: i64,
    remind_at: String,
    fired: bool,
    created_at: String,
}

/// All reminders for one link, soonest first.
#[tauri::command]
pub async fn get_reminders(db: State<'_, DbInstances>, link_id: i64) -> Result<Vec<Reminder>, String> {
    sqlx::query_as("SELECT * FROM reminders WHERE link_id = $1 ORDER BY remind_at, id")
        .bind(link_id).fetch_all(&pool(&db).await?).await.map_err(text)
}

/// Pending reminders for every link, for the badges on the cards.
#[tauri::command]
pub async fn get_upcoming_reminders(db: State<'_, DbInstances>) -> Result<Vec<Reminder>, String> {
    sqlx::query_as("SELECT * FROM reminders WHERE fired = 0 ORDER BY remind_at, id")
        .fetch_all(&pool(&db).await?).await.map_err(text)
}

#[tauri::command]
pub async fn add_reminder(db: State<'_, DbInstances>, link_id: i64, remind_at: String) -> Result<Reminder, String> {
    let p = pool(&db).await?;
    // strftime normalises the value so that string comparison with "now" is safe.
    let (normalised,): (Option<String>,) = sqlx::query_as("SELECT strftime('%Y-%m-%dT%H:%M:%fZ', $1)")
        .bind(remind_at).fetch_one(&p).await.map_err(text)?;
    let normalised = normalised.ok_or("That reminder date isn't valid")?;
    sqlx::query_as(
        "INSERT INTO reminders (link_id, remind_at, created_at)
         SELECT id, $1, strftime('%Y-%m-%dT%H:%M:%fZ','now') FROM links WHERE id = $2
         RETURNING *",
    )
    .bind(normalised).bind(link_id)
    .fetch_optional(&p).await.map_err(text)?
    .ok_or_else(|| "That link no longer exists".into())
}

#[tauri::command]
pub async fn delete_reminder(db: State<'_, DbInstances>, id: i64) -> Result<(), String> {
    sqlx::query("DELETE FROM reminders WHERE id = $1")
        .bind(id).execute(&pool(&db).await?).await.map(|_| ()).map_err(text)
}

pub async fn fire_reminders(app: &AppHandle) -> Result<(), String> {
    let p = pool(&app.state::<DbInstances>()).await?;
    // Claim in one statement, so a reminder can't fire twice.
    let due: Vec<(i64,)> = sqlx::query_as(
        "UPDATE reminders SET fired = 1
         WHERE fired = 0 AND remind_at <= strftime('%Y-%m-%dT%H:%M:%fZ','now')
         RETURNING link_id",
    )
    .fetch_all(&p).await.map_err(text)?;

    // Every row is already claimed, so one failure must not drop the rest.
    for (link_id,) in due {
        let link: Option<Link> = match sqlx::query_as("SELECT * FROM links WHERE id = $1")
            .bind(link_id).fetch_optional(&p).await
        {
            Ok(link) => link,
            Err(error) => {
                eprintln!("couldn't load reminded link: {error}");
                continue;
            }
        };
        let Some(link) = link else { continue };
        let title = link.custom_title.as_deref().filter(|t| !t.is_empty()).unwrap_or(&link.title);
        let body = if title.is_empty() { link.url.clone() } else { title.to_owned() };
        if let Err(error) = app.emit("reminder-due", &link) {
            eprintln!("couldn't announce reminder: {error}");
        }
        if let Err(error) = send_notification(app.clone(), "Read later".into(), body) {
            eprintln!("couldn't show reminder notification: {error}");
        }
    }
    Ok(())
}

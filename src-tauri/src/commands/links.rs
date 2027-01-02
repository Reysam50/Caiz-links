use std::path::{Component, Path};

use serde::{Deserialize, Serialize};
use sqlx::{Pool, Sqlite};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_sql::DbInstances;

use crate::extras::{is_web, normalize_url};
use crate::{metadata, pool, text, uploads};

const NOT_FOUND: &str = "That link no longer exists";

#[derive(Debug, Serialize, Deserialize, sqlx::FromRow)]
pub struct Link {
    pub id: i64,
    pub url: String,
    pub title: String,
    pub description: String,
    pub created_at: String,
    pub image_path: Option<String>,
    pub favicon: Option<String>,
    pub notes: String,
    pub is_favorite: bool,
    pub is_pinned: bool,
    pub is_archived: bool,
    pub last_visited_at: Option<String>,
    pub visited_count: i64,
    pub status: String,
    pub last_checked_at: Option<String>,
    pub http_status: Option<i64>,
    pub collection_id: Option<i64>,
    pub custom_title: Option<String>,
    pub custom_description: Option<String>,
    pub custom_image: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct SaveOutcome {
    saved: bool,
    offline: bool,
}

#[derive(Serialize, sqlx::FromRow)]
pub struct Stats {
    links: i64,
    collections: i64,
    tags: i64,
    pinned: i64,
    archived: i64,
    favourites: i64,
    visited: i64,
}

pub(crate) async fn select_links(pool: &Pool<Sqlite>) -> Result<Vec<Link>, sqlx::Error> {
    sqlx::query_as("SELECT * FROM links ORDER BY created_at DESC, id DESC")
        .fetch_all(pool)
        .await
}

pub(crate) async fn insert_link(
    pool: &Pool<Sqlite>,
    url: &str,
    title: &str,
    description: &str,
    image_path: Option<&str>,
) -> Result<bool, sqlx::Error> {
    let result = sqlx::query(
        "INSERT INTO links (url, title, description, image_path, created_at)
         VALUES ($1, $2, $3, $4, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
         ON CONFLICT(url) DO NOTHING",
    )
    .bind(url)
    .bind(title)
    .bind(description)
    .bind(image_path)
    .execute(pool)
    .await?;

    Ok(result.rows_affected() == 1)
}

pub(crate) async fn link_exists(pool: &Pool<Sqlite>, url: &str) -> Result<bool, sqlx::Error> {
    // Older rows were stored as typed, so both sides are normalized.
    let target = normalize_url(url);
    let rows: Vec<(String,)> = sqlx::query_as("SELECT url FROM links")
        .fetch_all(pool)
        .await?;
    Ok(rows.iter().any(|(stored,)| normalize_url(stored) == target))
}

pub(crate) fn is_screenshot_path(path: &Path) -> bool {
    path.starts_with("screenshots")
        && path.extension().is_some_and(|extension| extension == "png")
        && path
            .components()
            .all(|part| matches!(part, Component::Normal(_)))
}

pub(crate) fn remove_screenshot(data_dir: &Path, relative: &str) {
    if !is_screenshot_path(Path::new(relative)) {
        return;
    }
    match std::fs::remove_file(data_dir.join(relative)) {
        Err(error) if error.kind() != std::io::ErrorKind::NotFound => {
            eprintln!("couldn't delete screenshot: {error}");
        }
        _ => {}
    }
}

#[tauri::command]
pub async fn save_link(
    app: AppHandle,
    db: State<'_, DbInstances>,
    url: String,
) -> Result<SaveOutcome, String> {
    let url = normalize_url(&url);
    if !is_web(&url) {
        return Err("Only web links can be saved".into());
    }

    let pool = pool(&db).await?;
    if link_exists(&pool, &url).await.map_err(text)? {
        return Ok(SaveOutcome {
            saved: false,
            offline: false,
        });
    }

    let data_dir = app
        .path()
        .app_local_data_dir()
        .map_err(|error| error.to_string())?;
    let fetched =
        metadata::fetch_or_fallback(url.clone(), data_dir.to_string_lossy().into_owned()).await;
    let image_path = Some(fetched.image_path.as_str()).filter(|path| !path.is_empty());

    let inserted = insert_link(&pool, &url, &fetched.title, &fetched.description, image_path).await;

    if !matches!(inserted, Ok(true))
        && let Some(path) = image_path
    {
        remove_screenshot(&data_dir, path);
    }

    Ok(SaveOutcome {
        saved: inserted.map_err(text)?,
        offline: fetched.offline,
    })
}

#[tauri::command]
pub async fn get_links(db: State<'_, DbInstances>) -> Result<Vec<Link>, String> {
    select_links(&pool(&db).await?).await.map_err(text)
}

#[tauri::command]
pub async fn delete_link(
    app: AppHandle,
    db: State<'_, DbInstances>,
    id: i64,
    image_path: Option<String>,
) -> Result<(), String> {
    let pool = pool(&db).await?;
    let custom: Option<(Option<String>,)> =
        sqlx::query_as("SELECT custom_image FROM links WHERE id = $1")
            .bind(id)
            .fetch_optional(&pool)
            .await
            .map_err(text)?;

    // All or nothing: returning early drops the transaction, which rolls it back.
    let mut tx = pool.begin().await.map_err(text)?;
    // SQLite can reuse a deleted id, so leftover reminders would attach to a new link.
    sqlx::query("DELETE FROM reminders WHERE link_id = $1")
        .bind(id)
        .execute(&mut *tx)
        .await
        .map_err(text)?;
    sqlx::query("DELETE FROM link_tags WHERE link_id = $1")
        .bind(id)
        .execute(&mut *tx)
        .await
        .map_err(text)?;
    sqlx::query("DELETE FROM links WHERE id = $1")
        .bind(id)
        .execute(&mut *tx)
        .await
        .map_err(text)?;
    tx.commit().await.map_err(text)?;

    uploads::remove_if_unused(&app, &pool, custom.and_then(|row| row.0).as_deref()).await;

    if let Some(relative) = image_path {
        match app.path().app_local_data_dir() {
            Ok(dir) => remove_screenshot(&dir, &relative),
            Err(error) => eprintln!("no app data directory: {error}"),
        }
    }
    Ok(())
}

/// Turns an engine error into something a person can act on.
fn friendly_fetch_error(error: &str, url: &str) -> String {
    // The engine quotes the address, whose own text must not decide the category.
    let detail = error.replace(url, "").to_lowercase();
    let has = |needles: &[&str]| needles.iter().any(|needle| detail.contains(needle));
    let message = if error.starts_with("TIMEOUT:") || has(&["timed out", "readiness"]) {
        "The page took too long to load. Try again later."
    } else if has(&["403", "429", "blocked"]) {
        "The site is blocking automated access."
    } else if has(&["dns", "resolve", "connection"]) {
        "Couldn't reach that site. Check the URL."
    } else {
        "Couldn't refresh the link."
    };
    message.into()
}

#[tauri::command]
pub async fn refresh_link_metadata(
    app: AppHandle,
    db: State<'_, DbInstances>,
    id: i64,
    url: String,
) -> Result<Link, String> {
    let pool = pool(&db).await?;
    // `url` must match the stored text exactly, so it is not normalized for this lookup.
    let row: Option<(Option<String>,)> =
        sqlx::query_as("SELECT image_path FROM links WHERE id = $1 AND url = $2")
            .bind(id)
            .bind(&url)
            .fetch_optional(&pool)
            .await
            .map_err(text)?;
    let previous_image = row.ok_or(NOT_FOUND)?.0;

    let target = normalize_url(&url);
    if !is_web(&target) {
        return Err("Only web links can be refreshed".into());
    }
    let data_dir = app
        .path()
        .app_local_data_dir()
        .map_err(|error| error.to_string())?;
    let (title, description, image_path) =
        metadata::fetch_metadata(&target, &data_dir.to_string_lossy())
            .await
            .inspect_err(|error| eprintln!("refresh failed: {error}"))
            .map_err(|error| friendly_fetch_error(&error, &target))?;

    let updated: Result<Option<Link>, sqlx::Error> = sqlx::query_as(
        "UPDATE links
         SET title = COALESCE(NULLIF($1, ''), title),
             description = COALESCE(NULLIF($2, ''), description),
             image_path = $3
         WHERE id = $4
         RETURNING *",
    )
    .bind(&title)
    .bind(&description)
    .bind(&image_path)
    .bind(id)
    .fetch_optional(&pool)
    .await;

    match updated {
        Ok(Some(link)) => {
            if let Some(old) = previous_image.filter(|old| old != &image_path) {
                remove_screenshot(&data_dir, &old);
            }
            Ok(link)
        }
        other => {
            if previous_image.as_ref() != Some(&image_path) {
                remove_screenshot(&data_dir, &image_path);
            }
            Err(other.map_or_else(text, |_| NOT_FOUND.into()))
        }
    }
}

fn optional(value: Option<String>) -> Option<String> {
    value
        .map(|inner| inner.trim().to_owned())
        .filter(|inner| !inner.is_empty())
}

#[tauri::command]
pub async fn update_link(
    app: AppHandle,
    db: State<'_, DbInstances>,
    id: i64,
    custom_title: Option<String>,
    custom_description: Option<String>,
    custom_image: Option<String>,
    notes: String,
) -> Result<Link, String> {
    // Uploaded files are relative paths; anything else is treated as a web address.
    let image = optional(custom_image).map(|value| {
        if uploads::is_upload_path(&value) {
            value
        } else {
            normalize_url(&value)
        }
    });
    if image
        .as_deref()
        .is_some_and(|value| !uploads::is_upload_path(value) && !is_web(value))
    {
        return Err("Image URL must start with http:// or https://".into());
    }
    let pool = pool(&db).await?;
    let previous: Option<(Option<String>,)> =
        sqlx::query_as("SELECT custom_image FROM links WHERE id = $1")
            .bind(id)
            .fetch_optional(&pool)
            .await
            .map_err(text)?;
    let link: Link = sqlx::query_as(
        "UPDATE links SET custom_title = $1, custom_description = $2, custom_image = $3, notes = $4
         WHERE id = $5 RETURNING *",
    )
    .bind(optional(custom_title))
    .bind(optional(custom_description))
    .bind(&image)
    .bind(notes)
    .bind(id)
    .fetch_one(&pool)
    .await
    .map_err(text)?;
    if let Some(old) = previous
        .and_then(|row| row.0)
        .filter(|old| Some(old) != image.as_ref())
    {
        uploads::remove_if_unused(&app, &pool, Some(&old)).await;
    }
    Ok(link)
}

#[tauri::command]
pub async fn update_link_url(
    db: State<'_, DbInstances>,
    id: i64,
    url: String,
) -> Result<Link, String> {
    const TAKEN: &str = "Another link already uses that address";
    let url = normalize_url(&url);
    if !is_web(&url) {
        return Err("Enter a full web address, such as https://example.com".into());
    }
    let pool = pool(&db).await?;
    let others: Vec<(String,)> = sqlx::query_as("SELECT url FROM links WHERE id != $1")
        .bind(id)
        .fetch_all(&pool)
        .await
        .map_err(text)?;
    if others.iter().any(|(other,)| normalize_url(other) == url) {
        return Err(TAKEN.into());
    }
    // The health result described the old address, so it is cleared.
    sqlx::query_as(
        "UPDATE links SET url = $1, status = 'unchecked', http_status = NULL, last_checked_at = NULL
         WHERE id = $2 RETURNING *",
    )
    .bind(&url)
    .bind(id)
    .fetch_optional(&pool)
    .await
    // The UNIQUE constraint still covers a save that lands between the two queries.
    .map_err(|error| {
        if error
            .as_database_error()
            .is_some_and(|database| database.is_unique_violation())
        {
            TAKEN.into()
        } else {
            error.to_string()
        }
    })?
    .ok_or_else(|| NOT_FOUND.into())
}

async fn flip(db: State<'_, DbInstances>, id: i64, sql: &'static str) -> Result<bool, String> {
    let row: Option<(bool,)> = sqlx::query_as(sql)
        .bind(id)
        .fetch_optional(&pool(&db).await?)
        .await
        .map_err(text)?;
    row.map(|(value,)| value).ok_or_else(|| NOT_FOUND.into())
}

#[tauri::command]
pub async fn toggle_favorite(db: State<'_, DbInstances>, id: i64) -> Result<bool, String> {
    flip(db, id, "UPDATE links SET is_favorite = NOT is_favorite WHERE id = $1 RETURNING is_favorite").await
}

#[tauri::command]
pub async fn toggle_pinned(db: State<'_, DbInstances>, id: i64) -> Result<bool, String> {
    flip(db, id, "UPDATE links SET is_pinned = NOT is_pinned WHERE id = $1 RETURNING is_pinned").await
}

#[tauri::command]
pub async fn toggle_archived(db: State<'_, DbInstances>, id: i64) -> Result<bool, String> {
    flip(db, id, "UPDATE links SET is_archived = NOT is_archived WHERE id = $1 RETURNING is_archived").await
}

#[tauri::command]
pub async fn check_link_health(
    db: State<'_, DbInstances>,
    id: i64,
    url: String,
) -> Result<Link, String> {
    check_health(&pool(&db).await?, id, &url).await
}

pub(crate) async fn check_health(pool: &Pool<Sqlite>, id: i64, url: &str) -> Result<Link, String> {
    // The request uses the normalized form; the row is still matched on its stored text.
    let target = normalize_url(url);
    if !is_web(&target) {
        return Err("Only web links can be checked".into());
    }
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(10))
        .redirect(reqwest::redirect::Policy::none())
        .user_agent("Mozilla/5.0 (compatible; Caiz-links)")
        .build()
        .map_err(|error| error.to_string())?;
    let mut response = client.head(&target).send().await;
    if matches!(&response, Ok(r) if matches!(r.status().as_u16(), 405 | 501)) {
        response = client.get(&target).send().await;
    }
    let code = response.ok().map(|r| i64::from(r.status().as_u16()));
    let status = match code {
        Some(200..=299) => "working",
        Some(300..=399) => "redirected",
        _ => "broken",
    };
    sqlx::query_as(
        "UPDATE links SET status = $1, http_status = $2,
         last_checked_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id = $3 AND url = $4 RETURNING *",
    )
    .bind(status)
    .bind(code)
    .bind(id)
    .bind(url)
    .fetch_one(pool)
    .await
    .map_err(text)
}

#[tauri::command]
pub async fn record_visit(db: State<'_, DbInstances>, id: i64) -> Result<(), String> {
    sqlx::query(
        "UPDATE links SET visited_count = visited_count + 1,
         last_visited_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = $1",
    )
    .bind(id)
    .execute(&pool(&db).await?)
    .await
    .map(|_| ())
    .map_err(text)
}

#[tauri::command]
pub async fn get_stats(db: State<'_, DbInstances>) -> Result<Stats, String> {
    sqlx::query_as(
        "SELECT
           (SELECT COUNT(*) FROM links WHERE is_archived = 0) AS links,
           (SELECT COUNT(*) FROM collections) AS collections,
           (SELECT COUNT(*) FROM tags) AS tags,
           (SELECT COUNT(*) FROM links WHERE is_pinned = 1 AND is_archived = 0) AS pinned,
           (SELECT COUNT(*) FROM links WHERE is_archived = 1) AS archived,
           (SELECT COUNT(*) FROM links WHERE is_favorite = 1 AND is_archived = 0) AS favourites,
           (SELECT COUNT(*) FROM links WHERE last_visited_at IS NOT NULL AND is_archived = 0) AS visited",
    )
    .fetch_one(&pool(&db).await?)
    .await
    .map_err(text)
}

#[tauri::command]
pub async fn move_link_to_collection(
    db: State<'_, DbInstances>,
    link_id: i64,
    collection_id: Option<i64>,
) -> Result<(), String> {
    sqlx::query("UPDATE links SET collection_id = $1 WHERE id = $2")
        .bind(collection_id)
        .bind(link_id)
        .execute(&pool(&db).await?)
        .await
        .map(|_| ())
        .map_err(text)
}

/// The ids as a JSON array, read back in SQL with `json_each`. The statements stay
/// fixed text and there is no limit on how many links can be selected.
pub(crate) fn id_list(ids: &[i64]) -> Result<String, String> {
    serde_json::to_string(ids).map_err(|error| error.to_string())
}

/// Runs one statement over the selected links, all or nothing.
async fn update_many(
    db: State<'_, DbInstances>,
    sql: &'static str,
    ids: &[i64],
) -> Result<(), String> {
    let list = id_list(ids)?;
    let mut tx = pool(&db).await?.begin().await.map_err(text)?;
    sqlx::query(sql)
        .bind(list)
        .execute(&mut *tx)
        .await
        .map_err(text)?;
    tx.commit().await.map_err(text)
}

#[tauri::command]
pub async fn batch_delete(
    app: AppHandle,
    db: State<'_, DbInstances>,
    ids: Vec<i64>,
) -> Result<(), String> {
    let list = id_list(&ids)?;
    let pool = pool(&db).await?;
    let mut tx = pool.begin().await.map_err(text)?;
    sqlx::query("DELETE FROM reminders WHERE link_id IN (SELECT value FROM json_each($1))")
        .bind(&list)
        .execute(&mut *tx)
        .await
        .map_err(text)?;
    sqlx::query("DELETE FROM link_tags WHERE link_id IN (SELECT value FROM json_each($1))")
        .bind(&list)
        .execute(&mut *tx)
        .await
        .map_err(text)?;
    let files: Vec<(Option<String>, Option<String>)> = sqlx::query_as(
        "DELETE FROM links WHERE id IN (SELECT value FROM json_each($1))
         RETURNING image_path, custom_image",
    )
    .bind(&list)
    .fetch_all(&mut *tx)
    .await
    .map_err(text)?;
    tx.commit().await.map_err(text)?;

    // Files go only after the rows are gone for good.
    let data_dir = app
        .path()
        .app_local_data_dir()
        .inspect_err(|error| eprintln!("no app data directory: {error}"))
        .ok();
    for (image_path, custom_image) in files {
        uploads::remove_if_unused(&app, &pool, custom_image.as_deref()).await;
        if let (Some(dir), Some(relative)) = (&data_dir, image_path) {
            remove_screenshot(dir, &relative);
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn batch_toggle_favorite(
    db: State<'_, DbInstances>,
    ids: Vec<i64>,
) -> Result<(), String> {
    update_many(db, "UPDATE links SET is_favorite = NOT is_favorite WHERE id IN (SELECT value FROM json_each($1))", &ids).await
}

#[tauri::command]
pub async fn batch_toggle_pinned(db: State<'_, DbInstances>, ids: Vec<i64>) -> Result<(), String> {
    update_many(db, "UPDATE links SET is_pinned = NOT is_pinned WHERE id IN (SELECT value FROM json_each($1))", &ids).await
}

#[tauri::command]
pub async fn batch_toggle_archived(
    db: State<'_, DbInstances>,
    ids: Vec<i64>,
) -> Result<(), String> {
    update_many(db, "UPDATE links SET is_archived = NOT is_archived WHERE id IN (SELECT value FROM json_each($1))", &ids).await
}

#[tauri::command]
pub async fn batch_move_to_collection(
    db: State<'_, DbInstances>,
    ids: Vec<i64>,
    collection_id: Option<i64>,
) -> Result<(), String> {
    let list = id_list(&ids)?;
    let mut tx = pool(&db).await?.begin().await.map_err(text)?;
    sqlx::query("UPDATE links SET collection_id = $1 WHERE id IN (SELECT value FROM json_each($2))")
        .bind(collection_id)
        .bind(list)
        .execute(&mut *tx)
        .await
        .map_err(text)?;
    tx.commit().await.map_err(text)
}

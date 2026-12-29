mod browser_setup;
mod metadata;

use std::path::{Component, Path};

use serde::{Deserialize, Serialize};
use sqlx::{Pool, Sqlite};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_sql::{DbInstances, DbPool, Migration, MigrationKind};

/// Must match `plugins.sql.preload` in tauri.conf.json.
const DB_URL: &str = "sqlite:caiz-links.db";

#[derive(Debug, Serialize, Deserialize)]
pub struct Link {
    pub id: i64,
    pub url: String,
    pub title: String,
    pub description: String,
    pub created_at: String,
    pub image_path: Option<String>,
}

async fn select_links(pool: &Pool<Sqlite>) -> Result<Vec<Link>, sqlx::Error> {
    let rows: Vec<(i64, String, String, String, String, Option<String>)> = sqlx::query_as(
        "SELECT id, url, COALESCE(title, ''), COALESCE(description, ''), created_at, image_path
         FROM links
         ORDER BY created_at DESC, id DESC",
    )
    .fetch_all(pool)
    .await?;

    Ok(rows
        .into_iter()
        .map(
            |(id, url, title, description, created_at, image_path)| Link {
                id,
                url,
                title,
                description,
                created_at,
                image_path,
            },
        )
        .collect())
}

/// Returns `false` when the URL is already in the library.
async fn insert_link(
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

async fn link_exists(pool: &Pool<Sqlite>, url: &str) -> Result<bool, sqlx::Error> {
    let row: Option<(i64,)> = sqlx::query_as("SELECT id FROM links WHERE url = $1")
        .bind(url)
        .fetch_optional(pool)
        .await?;
    Ok(row.is_some())
}

#[derive(Debug, Serialize)]
struct SaveOutcome {
    /// False when the URL was already in the library.
    saved: bool,
    /// True when the link was saved without using the screenshot feature.
    offline: bool,
}

const DB_NOT_LOADED: &str = "Database is not loaded. Check plugins.sql.preload in tauri.conf.json";

/// Deletes a screenshot, ignoring anything outside `screenshots/`.
fn remove_screenshot(data_dir: &Path, relative: &str) {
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
async fn save_link(
    app: AppHandle,
    instances: State<'_, DbInstances>,
    url: String,
) -> Result<SaveOutcome, String> {
    if !url.starts_with("http://") && !url.starts_with("https://") {
        return Err("Only web links can be saved".into());
    }

    // Skip loading the page for duplicates. The block releases the lock
    // so it isn't held while the page loads.
    {
        let instances = instances.0.read().await;
        // Only the SQLite driver is enabled, so `DbPool` has a single variant.
        let DbPool::Sqlite(pool) = instances.get(DB_URL).ok_or(DB_NOT_LOADED)?;
        if link_exists(pool, &url)
            .await
            .map_err(|error| error.to_string())?
        {
            return Ok(SaveOutcome {
                saved: false,
                offline: false,
            });
        }
    }

    let data_dir = app
        .path()
        .app_local_data_dir()
        .map_err(|error| error.to_string())?;
    let fetched =
        metadata::fetch_or_fallback(url.clone(), data_dir.to_string_lossy().into_owned()).await;
    let image_path = Some(fetched.image_path.as_str()).filter(|path| !path.is_empty());

    let instances = instances.0.read().await;
    let DbPool::Sqlite(pool) = instances.get(DB_URL).ok_or(DB_NOT_LOADED)?;
    let inserted = insert_link(pool, &url, &fetched.title, &fetched.description, image_path).await;

    // Don't leave an orphaned file if the row wasn't written.
    if !matches!(inserted, Ok(true))
        && let Some(path) = image_path
    {
        remove_screenshot(&data_dir, path);
    }

    Ok(SaveOutcome {
        saved: inserted.map_err(|error| error.to_string())?,
        offline: fetched.offline,
    })
}

#[tauri::command]
async fn refresh_link_metadata(
    app: AppHandle,
    instances: State<'_, DbInstances>,
    id: i64,
    url: String,
) -> Result<Link, String> {
    // Only refresh a URL that really belongs to this row.
    let previous_image: Option<String> = {
        let instances = instances.0.read().await;
        let DbPool::Sqlite(pool) = instances.get(DB_URL).ok_or(DB_NOT_LOADED)?;
        let row: Option<(Option<String>,)> =
            sqlx::query_as("SELECT image_path FROM links WHERE id = $1 AND url = $2")
                .bind(id)
                .bind(&url)
                .fetch_optional(pool)
                .await
                .map_err(|error| error.to_string())?;
        row.ok_or("That link no longer exists")?.0
    };

    let data_dir = app
        .path()
        .app_local_data_dir()
        .map_err(|error| error.to_string())?;
    // No fallback here: a failed refresh must leave the saved data untouched.
    let (title, description, image_path) =
        metadata::fetch_metadata(&url, &data_dir.to_string_lossy())
            .await
            .inspect_err(|error| eprintln!("refresh failed: {error}"))?;

    let updated: Result<Option<(String, String, String)>, String> = async {
        let instances = instances.0.read().await;
        let DbPool::Sqlite(pool) = instances.get(DB_URL).ok_or(DB_NOT_LOADED)?;
        sqlx::query_as(
            "UPDATE links
             SET title = COALESCE(NULLIF($1, ''), title),
                 description = COALESCE(NULLIF($2, ''), description),
                 image_path = $3
             WHERE id = $4
             RETURNING COALESCE(title, ''), COALESCE(description, ''), created_at",
        )
        .bind(&title)
        .bind(&description)
        .bind(&image_path)
        .bind(id)
        .fetch_optional(pool)
        .await
        .map_err(|error| error.to_string())
    }
    .await;

    match updated {
        Ok(Some((title, description, created_at))) => {
            if let Some(old) = previous_image {
                remove_screenshot(&data_dir, &old);
            }
            Ok(Link {
                id,
                url,
                title,
                description,
                created_at,
                image_path: Some(image_path),
            })
        }
        other => {
            remove_screenshot(&data_dir, &image_path);
            Err(other
                .err()
                .unwrap_or_else(|| "That link no longer exists".into()))
        }
    }
}

#[tauri::command]
async fn get_links(instances: State<'_, DbInstances>) -> Result<Vec<Link>, String> {
    let instances = instances.0.read().await;
    let DbPool::Sqlite(pool) = instances
        .get(DB_URL)
        .ok_or("Database is not loaded. Check plugins.sql.preload in tauri.conf.json")?;

    select_links(pool).await.map_err(|error| error.to_string())
}

/// True only for a plain relative path inside `screenshots/`, so a bad value
/// from the webview can't delete anything else.
fn is_screenshot_path(path: &Path) -> bool {
    path.starts_with("screenshots")
        && path.extension().is_some_and(|extension| extension == "png")
        && path
            .components()
            .all(|part| matches!(part, Component::Normal(_)))
}

#[tauri::command]
async fn delete_link(
    app: AppHandle,
    instances: State<'_, DbInstances>,
    id: i64,
    image_path: Option<String>,
) -> Result<(), String> {
    {
        let instances = instances.0.read().await;
        let DbPool::Sqlite(pool) = instances
            .get(DB_URL)
            .ok_or("Database is not loaded. Check plugins.sql.preload in tauri.conf.json")?;
        sqlx::query("DELETE FROM links WHERE id = $1")
            .bind(id)
            .execute(pool)
            .await
            .map_err(|error| error.to_string())?;
    }

    // The link is already gone, so file cleanup problems are only logged.
    if let Some(relative) = image_path {
        match app.path().app_local_data_dir() {
            Ok(dir) => remove_screenshot(&dir, &relative),
            Err(error) => eprintln!("no app data directory: {error}"),
        }
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let migrations = vec![
        Migration {
            version: 1,
            description: "create links table",
            sql: "CREATE TABLE IF NOT EXISTS links (
            id INTEGER PRIMARY KEY,
            url TEXT NOT NULL UNIQUE,
            title TEXT NOT NULL DEFAULT '',
            description TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL
        );",
            kind: MigrationKind::Up,
        },
        Migration {
            version: 2,
            description: "add link image path",
            sql: "ALTER TABLE links ADD COLUMN image_path TEXT;",
            kind: MigrationKind::Up,
        },
    ];

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(
            tauri_plugin_sql::Builder::new()
                .add_migrations(DB_URL, migrations)
                .build(),
        )
        .manage(browser_setup::DownloadState::default())
        .invoke_handler(tauri::generate_handler![
            save_link,
            get_links,
            delete_link,
            refresh_link_metadata,
            browser_setup::check_browser,
            browser_setup::download_browser,
            browser_setup::cancel_browser_download
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

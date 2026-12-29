mod browser_setup;
mod metadata;

use std::path::{Component, Path};

use serde::{Deserialize, Serialize};
use sqlx::{Pool, Sqlite};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_sql::{DbInstances, DbPool, Migration, MigrationKind};

/// Must match `plugins.sql.preload` in tauri.conf.json.
const DB_URL: &str = "sqlite:caiz-links.db";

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

async fn select_links(pool: &Pool<Sqlite>) -> Result<Vec<Link>, sqlx::Error> {
    sqlx::query_as("SELECT * FROM links ORDER BY created_at DESC, id DESC")
        .fetch_all(pool)
        .await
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

    let updated: Result<Option<Link>, String> = async {
        let instances = instances.0.read().await;
        let DbPool::Sqlite(pool) = instances.get(DB_URL).ok_or(DB_NOT_LOADED)?;
        sqlx::query_as(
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
        .fetch_optional(pool)
        .await
        .map_err(|error| error.to_string())
    }
    .await;

    match updated {
        Ok(Some(link)) => {
            if let Some(old) = previous_image {
                remove_screenshot(&data_dir, &old);
            }
            Ok(link)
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
        // No foreign keys exist, so tag links are removed here.
        sqlx::query("DELETE FROM link_tags WHERE link_id = $1")
            .bind(id)
            .execute(pool)
            .await
            .map_err(|error| error.to_string())?;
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

#[derive(Serialize, sqlx::FromRow)]
struct Stats {
    links: i64,
    collections: i64,
    tags: i64,
    pinned: i64,
    archived: i64,
    favourites: i64,
    visited: i64,
}

#[tauri::command]
async fn get_stats(instances: State<'_, DbInstances>) -> Result<Stats, String> {
    let instances = instances.0.read().await;
    let DbPool::Sqlite(pool) = instances.get(DB_URL).ok_or(DB_NOT_LOADED)?;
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
    .fetch_one(pool)
    .await
    .map_err(|error| error.to_string())
}

#[tauri::command]
async fn record_visit(instances: State<'_, DbInstances>, id: i64) -> Result<(), String> {
    let instances = instances.0.read().await;
    let DbPool::Sqlite(pool) = instances.get(DB_URL).ok_or(DB_NOT_LOADED)?;
    sqlx::query(
        "UPDATE links SET visited_count = visited_count + 1,
         last_visited_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = $1",
    )
    .bind(id)
    .execute(pool)
    .await
    .map(|_| ())
    .map_err(|error| error.to_string())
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
        Migration {
            version: 3,
            description: "add organisation schema",
            sql: "
                ALTER TABLE links ADD COLUMN favicon TEXT;
                ALTER TABLE links ADD COLUMN notes TEXT NOT NULL DEFAULT '';
                ALTER TABLE links ADD COLUMN is_favorite INTEGER NOT NULL DEFAULT 0;
                ALTER TABLE links ADD COLUMN is_pinned INTEGER NOT NULL DEFAULT 0;
                ALTER TABLE links ADD COLUMN is_archived INTEGER NOT NULL DEFAULT 0;
                ALTER TABLE links ADD COLUMN last_visited_at TEXT;
                ALTER TABLE links ADD COLUMN visited_count INTEGER NOT NULL DEFAULT 0;
                ALTER TABLE links ADD COLUMN status TEXT NOT NULL DEFAULT 'unchecked';
                ALTER TABLE links ADD COLUMN last_checked_at TEXT;
                ALTER TABLE links ADD COLUMN http_status INTEGER;
                ALTER TABLE links ADD COLUMN collection_id INTEGER;
                ALTER TABLE links ADD COLUMN custom_title TEXT;
                ALTER TABLE links ADD COLUMN custom_description TEXT;
                ALTER TABLE links ADD COLUMN custom_image TEXT;
                CREATE TABLE collections (id INTEGER PRIMARY KEY, name TEXT NOT NULL, parent_id INTEGER,
                    color TEXT, icon TEXT, sort_order INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
                CREATE TABLE tags (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, color TEXT,
                    created_at TEXT NOT NULL);
                CREATE TABLE link_tags (link_id INTEGER NOT NULL, tag_id INTEGER NOT NULL,
                    PRIMARY KEY (link_id, tag_id));
                CREATE TABLE smart_collections (id INTEGER PRIMARY KEY, name TEXT NOT NULL,
                    rules TEXT NOT NULL, created_at TEXT NOT NULL);
            ",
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
            get_stats,
            record_visit,
            refresh_link_metadata,
            browser_setup::check_browser,
            browser_setup::download_browser,
            browser_setup::cancel_browser_download
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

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
        .map(|(id, url, title, description, created_at, image_path)| Link {
            id,
            url,
            title,
            description,
            created_at,
            image_path,
        })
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

#[tauri::command]
async fn save_link(
    app: AppHandle,
    instances: State<'_, DbInstances>,
    url: String,
    title: String,
    description: String,
) -> Result<bool, String> {
    if !url.starts_with("http://") && !url.starts_with("https://") {
        return Err("Only web links can be saved".into());
    }

    // Skip launching Chrome for duplicates. The block releases the lock
    // so it isn't held while the page loads.
    {
        let instances = instances.0.read().await;
        // Only the SQLite driver is enabled, so `DbPool` has a single variant.
        let DbPool::Sqlite(pool) = instances
            .get(DB_URL)
            .ok_or("Database is not loaded. Check plugins.sql.preload in tauri.conf.json")?;
        if link_exists(pool, &url).await.map_err(|error| error.to_string())? {
            return Ok(false);
        }
    }

    // Without a data directory, still save the link, just without metadata.
    let (title, fetched_description, image_path) = match app.path().app_local_data_dir() {
        Ok(dir) => {
            metadata::fetch_or_fallback(url.clone(), title, dir.to_string_lossy().into_owned())
                .await
        }
        Err(error) => {
            eprintln!("no app data directory: {error}");
            (title, String::new(), String::new())
        }
    };
    let description = if fetched_description.is_empty() {
        description
    } else {
        fetched_description
    };
    let image_path = Some(image_path.as_str()).filter(|path| !path.is_empty());

    let instances = instances.0.read().await;
    let DbPool::Sqlite(pool) = instances
        .get(DB_URL)
        .ok_or("Database is not loaded. Check plugins.sql.preload in tauri.conf.json")?;

    insert_link(pool, &url, &title, &description, image_path)
        .await
        .map_err(|error| error.to_string())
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
        && path.components().all(|part| matches!(part, Component::Normal(_)))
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
    let Some(relative) = image_path.filter(|path| is_screenshot_path(Path::new(path))) else {
        return Ok(());
    };
    match app.path().app_local_data_dir() {
        Ok(dir) => match std::fs::remove_file(dir.join(relative)) {
            Err(error) if error.kind() != std::io::ErrorKind::NotFound => {
                eprintln!("couldn't delete screenshot: {error}");
            }
            _ => {}
        },
        Err(error) => eprintln!("no app data directory: {error}"),
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let migrations = vec![Migration {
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
    }];

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(
            tauri_plugin_sql::Builder::new()
                .add_migrations(DB_URL, migrations)
                .build(),
        )
        .invoke_handler(tauri::generate_handler![save_link, get_links, delete_link])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

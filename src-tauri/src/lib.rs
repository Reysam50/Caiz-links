use serde::{Deserialize, Serialize};
use sqlx::{Pool, Sqlite};
use tauri::State;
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
}

async fn select_links(pool: &Pool<Sqlite>) -> Result<Vec<Link>, sqlx::Error> {
    let rows: Vec<(i64, String, String, String, String)> = sqlx::query_as(
        "SELECT id, url, COALESCE(title, ''), COALESCE(description, ''), created_at
         FROM links
         ORDER BY created_at DESC, id DESC",
    )
    .fetch_all(pool)
    .await?;

    Ok(rows
        .into_iter()
        .map(|(id, url, title, description, created_at)| Link {
            id,
            url,
            title,
            description,
            created_at,
        })
        .collect())
}

/// Returns `false` when the URL is already in the library.
async fn insert_link(
    pool: &Pool<Sqlite>,
    url: &str,
    title: &str,
    description: &str,
) -> Result<bool, sqlx::Error> {
    let result = sqlx::query(
        "INSERT INTO links (url, title, description, created_at)
         VALUES ($1, $2, $3, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
         ON CONFLICT(url) DO NOTHING",
    )
    .bind(url)
    .bind(title)
    .bind(description)
    .execute(pool)
    .await?;

    Ok(result.rows_affected() == 1)
}

#[tauri::command]
async fn save_link(
    instances: State<'_, DbInstances>,
    url: String,
    title: String,
    description: String,
) -> Result<bool, String> {
    if !url.starts_with("http://") && !url.starts_with("https://") {
        return Err("Only web links can be saved".into());
    }

    let instances = instances.0.read().await;
    // Only the SQLite driver is enabled, so `DbPool` has a single variant.
    let DbPool::Sqlite(pool) = instances
        .get(DB_URL)
        .ok_or("Database is not loaded. Check plugins.sql.preload in tauri.conf.json")?;

    insert_link(pool, &url, &title, &description)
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
    }];

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(
            tauri_plugin_sql::Builder::new()
                .add_migrations(DB_URL, migrations)
                .build(),
        )
        .invoke_handler(tauri::generate_handler![save_link, get_links])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

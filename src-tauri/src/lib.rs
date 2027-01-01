mod browser_setup;
mod extras;
mod metadata;
mod polish;
mod reminders;
mod uploads;

use std::path::{Component, Path};

use serde::{Deserialize, Serialize};
use sqlx::{Pool, Sqlite};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_sql::{DbInstances, DbPool, Migration, MigrationKind};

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
    // Older rows were stored as typed, so both sides are normalized.
    let target = extras::normalize_url(url);
    let rows: Vec<(String,)> = sqlx::query_as("SELECT url FROM links")
        .fetch_all(pool)
        .await?;
    Ok(rows.iter().any(|(stored,)| extras::normalize_url(stored) == target))
}

#[derive(Debug, Serialize)]
struct SaveOutcome {
    saved: bool,
    offline: bool,
}

const DB_NOT_LOADED: &str = "Database is not loaded. Check plugins.sql.preload in tauri.conf.json";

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
    let url = extras::normalize_url(&url);
    if !url.starts_with("http://") && !url.starts_with("https://") {
        return Err("Only web links can be saved".into());
    }

    {
        let instances = instances.0.read().await;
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
        let DbPool::Sqlite(pool) = instances.get(DB_URL).ok_or(DB_NOT_LOADED)?;
        let custom: Option<(Option<String>,)> =
            sqlx::query_as("SELECT custom_image FROM links WHERE id = $1")
                .bind(id)
                .fetch_optional(pool)
                .await
                .map_err(|error| error.to_string())?;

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

        uploads::remove_if_unused(&app, pool, custom.and_then(|row| row.0).as_deref()).await;
    }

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

#[derive(Serialize, Deserialize, sqlx::FromRow)]
struct Collection { id: i64, name: String, parent_id: Option<i64>, color: Option<String>, icon: Option<String>, sort_order: i64, created_at: String }
#[derive(Serialize, Deserialize, sqlx::FromRow)]
struct Tag { id: i64, name: String, color: Option<String>, created_at: String }

async fn pool(db: &State<'_, DbInstances>) -> Result<Pool<Sqlite>, String> {
    let db = db.0.read().await;
    let DbPool::Sqlite(pool) = db.get(DB_URL).ok_or(DB_NOT_LOADED)?;
    Ok(pool.clone())
}
fn text(e: sqlx::Error) -> String {
    if e.as_database_error().is_some_and(|d| d.is_unique_violation()) { "A tag with that name already exists".into() } else { e.to_string() }
}
fn clean(name: &str) -> Result<&str, String> {
    Some(name.trim()).filter(|n| !n.is_empty()).ok_or_else(|| "Name is required".into())
}
async fn all_collections(p: &Pool<Sqlite>) -> Result<Vec<Collection>, String> {
    sqlx::query_as("SELECT * FROM collections ORDER BY sort_order, name").fetch_all(p).await.map_err(text)
}
fn subtree(all: &[Collection], root: i64) -> Vec<i64> {
    let mut ids = vec![root];
    let mut i = 0;
    while i < ids.len() {
        for c in all {
            if c.parent_id == Some(ids[i]) && !ids.contains(&c.id) { ids.push(c.id); }
        }
        i += 1;
    }
    ids
}
#[tauri::command]
async fn get_collections(db: State<'_, DbInstances>) -> Result<Vec<Collection>, String> {
    all_collections(&pool(&db).await?).await
}
#[tauri::command]
async fn create_collection(db: State<'_, DbInstances>, name: String, parent_id: Option<i64>, color: Option<String>, icon: Option<String>) -> Result<Collection, String> {
    sqlx::query_as("INSERT INTO collections (name, parent_id, color, icon, created_at) VALUES ($1, $2, $3, $4, strftime('%Y-%m-%dT%H:%M:%fZ','now')) RETURNING *")
        .bind(clean(&name)?).bind(parent_id).bind(color).bind(icon)
        .fetch_one(&pool(&db).await?).await.map_err(text)
}
#[tauri::command]
async fn update_collection(db: State<'_, DbInstances>, id: i64, name: String, parent_id: Option<i64>, color: Option<String>, icon: Option<String>) -> Result<Collection, String> {
    let p = pool(&db).await?;
    if parent_id == Some(id) {
        return Err("A collection can't be its own parent".into());
    }
    if let Some(parent) = parent_id && subtree(&all_collections(&p).await?, id).contains(&parent) {
        return Err("A collection can't move inside its own sub-collection".into());
    }
    sqlx::query_as("UPDATE collections SET name = $1, parent_id = $2, color = $3, icon = $4 WHERE id = $5 RETURNING *")
        .bind(clean(&name)?).bind(parent_id).bind(color).bind(icon).bind(id)
        .fetch_one(&p).await.map_err(text)
}
#[tauri::command]
async fn delete_collection(db: State<'_, DbInstances>, id: i64) -> Result<(), String> {
    let p = pool(&db).await?;
    let ids = subtree(&all_collections(&p).await?, id);
    let mut tx = p.begin().await.map_err(text)?;
    for id in ids {
        sqlx::query("UPDATE links SET collection_id = NULL WHERE collection_id = $1").bind(id).execute(&mut *tx).await.map_err(text)?;
        sqlx::query("DELETE FROM collections WHERE id = $1").bind(id).execute(&mut *tx).await.map_err(text)?;
    }
    tx.commit().await.map_err(text)
}
#[tauri::command]
async fn get_tags(db: State<'_, DbInstances>) -> Result<Vec<Tag>, String> {
    sqlx::query_as("SELECT * FROM tags ORDER BY name").fetch_all(&pool(&db).await?).await.map_err(text)
}
#[tauri::command]
async fn create_tag(db: State<'_, DbInstances>, name: String, color: Option<String>) -> Result<Tag, String> {
    sqlx::query_as("INSERT INTO tags (name, color, created_at) VALUES ($1, $2, strftime('%Y-%m-%dT%H:%M:%fZ','now')) RETURNING *")
        .bind(clean(&name)?).bind(color).fetch_one(&pool(&db).await?).await.map_err(text)
}
#[tauri::command]
async fn update_tag(db: State<'_, DbInstances>, id: i64, name: String, color: Option<String>) -> Result<Tag, String> {
    sqlx::query_as("UPDATE tags SET name = $1, color = $2 WHERE id = $3 RETURNING *")
        .bind(clean(&name)?).bind(color).bind(id).fetch_one(&pool(&db).await?).await.map_err(text)
}
#[tauri::command]
async fn delete_tag(db: State<'_, DbInstances>, id: i64) -> Result<(), String> {
    let mut tx = pool(&db).await?.begin().await.map_err(text)?;
    sqlx::query("DELETE FROM link_tags WHERE tag_id = $1").bind(id).execute(&mut *tx).await.map_err(text)?;
    sqlx::query("DELETE FROM tags WHERE id = $1").bind(id).execute(&mut *tx).await.map_err(text)?;
    tx.commit().await.map_err(text)
}
#[tauri::command]
async fn get_link_tags(db: State<'_, DbInstances>, link_id: i64) -> Result<Vec<Tag>, String> {
    sqlx::query_as("SELECT t.* FROM tags t JOIN link_tags lt ON lt.tag_id = t.id WHERE lt.link_id = $1 ORDER BY t.name")
        .bind(link_id).fetch_all(&pool(&db).await?).await.map_err(text)
}
#[tauri::command]
async fn get_all_link_tags(db: State<'_, DbInstances>) -> Result<Vec<(i64, i64)>, String> {
    sqlx::query_as("SELECT lt.link_id, lt.tag_id FROM link_tags lt JOIN tags t ON t.id = lt.tag_id ORDER BY t.name")
        .fetch_all(&pool(&db).await?).await.map_err(text)
}
#[tauri::command]
async fn assign_tags_to_link(db: State<'_, DbInstances>, link_id: i64, tag_ids: Vec<i64>) -> Result<(), String> {
    let mut tx = pool(&db).await?.begin().await.map_err(text)?;
    sqlx::query("DELETE FROM link_tags WHERE link_id = $1").bind(link_id).execute(&mut *tx).await.map_err(text)?;
    for tag in tag_ids {
        sqlx::query("INSERT OR IGNORE INTO link_tags (link_id, tag_id) VALUES ($1, $2)").bind(link_id).bind(tag).execute(&mut *tx).await.map_err(text)?;
    }
    tx.commit().await.map_err(text)
}
#[tauri::command]
async fn move_link_to_collection(db: State<'_, DbInstances>, link_id: i64, collection_id: Option<i64>) -> Result<(), String> {
    sqlx::query("UPDATE links SET collection_id = $1 WHERE id = $2").bind(collection_id).bind(link_id)
        .execute(&pool(&db).await?).await.map(|_| ()).map_err(text)
}

fn optional(value: Option<String>) -> Option<String> {
    value.map(|v| v.trim().to_owned()).filter(|v| !v.is_empty())
}
fn is_web(url: &str) -> bool {
    url.starts_with("http://") || url.starts_with("https://")
}
#[tauri::command]
async fn update_link(app: AppHandle, db: State<'_, DbInstances>, id: i64, custom_title: Option<String>, custom_description: Option<String>, custom_image: Option<String>, notes: String) -> Result<Link, String> {
    let image = optional(custom_image);
    if image.as_deref().is_some_and(|value| !is_web(value) && !uploads::is_upload_path(value)) {
        return Err("Image URL must start with http:// or https://".into());
    }
    let p = pool(&db).await?;
    let previous: Option<(Option<String>,)> = sqlx::query_as("SELECT custom_image FROM links WHERE id = $1")
        .bind(id).fetch_optional(&p).await.map_err(text)?;
    let link: Link = sqlx::query_as("UPDATE links SET custom_title = $1, custom_description = $2, custom_image = $3, notes = $4 WHERE id = $5 RETURNING *")
        .bind(optional(custom_title)).bind(optional(custom_description)).bind(&image).bind(notes).bind(id)
        .fetch_one(&p).await.map_err(text)?;
    if let Some(old) = previous.and_then(|row| row.0).filter(|old| Some(old) != image.as_ref()) {
        uploads::remove_if_unused(&app, &p, Some(&old)).await;
    }
    Ok(link)
}
#[tauri::command]
async fn update_link_url(db: State<'_, DbInstances>, id: i64, url: String) -> Result<Link, String> {
    let url = url.trim();
    if !extras::is_web(url) {
        return Err("Enter a full web address that starts with http:// or https://".into());
    }
    let p = pool(&db).await?;
    const TAKEN: &str = "Another link already uses that address";
    // The edited address is stored as typed; normalizing is only for the comparison.
    let others: Vec<(String,)> = sqlx::query_as("SELECT url FROM links WHERE id != $1")
        .bind(id).fetch_all(&p).await.map_err(text)?;
    let target = extras::normalize_url(url);
    if others.iter().any(|(other,)| extras::normalize_url(other) == target) {
        return Err(TAKEN.into());
    }
    // The health result described the old address, so it is cleared.
    sqlx::query_as("UPDATE links SET url = $1, status = 'unchecked', http_status = NULL, last_checked_at = NULL WHERE id = $2 RETURNING *")
        .bind(url).bind(id)
        .fetch_optional(&p).await
        // The UNIQUE constraint still covers a save that lands between the two queries.
        .map_err(|e| if e.as_database_error().is_some_and(|d| d.is_unique_violation()) { TAKEN.into() } else { e.to_string() })?
        .ok_or_else(|| "That link no longer exists".into())
}
async fn flip(db: State<'_, DbInstances>, id: i64, sql: &'static str) -> Result<bool, String> {
    let (value,): (bool,) = sqlx::query_as(sql).bind(id).fetch_one(&pool(&db).await?).await.map_err(text)?;
    Ok(value)
}
#[tauri::command]
async fn toggle_favorite(db: State<'_, DbInstances>, id: i64) -> Result<bool, String> {
    flip(db, id, "UPDATE links SET is_favorite = NOT is_favorite WHERE id = $1 RETURNING is_favorite").await
}
#[tauri::command]
async fn toggle_pinned(db: State<'_, DbInstances>, id: i64) -> Result<bool, String> {
    flip(db, id, "UPDATE links SET is_pinned = NOT is_pinned WHERE id = $1 RETURNING is_pinned").await
}
#[tauri::command]
async fn toggle_archived(db: State<'_, DbInstances>, id: i64) -> Result<bool, String> {
    flip(db, id, "UPDATE links SET is_archived = NOT is_archived WHERE id = $1 RETURNING is_archived").await
}
#[tauri::command]
async fn check_link_health(db: State<'_, DbInstances>, id: i64, url: String) -> Result<Link, String> {
    check_health(&pool(&db).await?, id, &url).await
}

async fn check_health(p: &Pool<Sqlite>, id: i64, url: &str) -> Result<Link, String> {
    if !is_web(url) {
        return Err("Only web links can be checked".into());
    }
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(10))
        .redirect(reqwest::redirect::Policy::none())
        .user_agent("Mozilla/5.0 (compatible; Caiz-links)")
        .build()
        .map_err(|error| error.to_string())?;
    let mut response = client.head(url).send().await;
    if matches!(&response, Ok(r) if matches!(r.status().as_u16(), 405 | 501)) {
        response = client.get(url).send().await;
    }
    let code = response.ok().map(|r| i64::from(r.status().as_u16()));
    let status = match code {
        Some(200..=299) => "working",
        Some(300..=399) => "redirected",
        _ => "broken",
    };
    sqlx::query_as("UPDATE links SET status = $1, http_status = $2, last_checked_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = $3 AND url = $4 RETURNING *")
        .bind(status).bind(code).bind(id).bind(url)
        .fetch_one(p).await.map_err(text)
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
        Migration {
            version: 4,
            description: "add reminders and app settings",
            sql: "
                ALTER TABLE links ADD COLUMN reminder_at TEXT;
                CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
                INSERT OR IGNORE INTO app_settings (key, value) VALUES ('health_last_run', '1970-01-01T00:00:00Z');
            ",
            kind: MigrationKind::Up,
        },
        Migration {
            version: 5,
            description: "move reminders to their own table",
            // links.reminder_at stays in place but is no longer read.
            sql: "
                CREATE TABLE reminders (id INTEGER PRIMARY KEY, link_id INTEGER NOT NULL, remind_at TEXT NOT NULL, fired INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
                INSERT INTO reminders (link_id, remind_at, created_at) SELECT id, reminder_at, strftime('%Y-%m-%dT%H:%M:%fZ','now') FROM links WHERE reminder_at IS NOT NULL;
            ",
            kind: MigrationKind::Up,
        },
    ];

    tauri::Builder::default()
        // Must be the first plugin. A second launch runs this here, then exits by itself.
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            if !args.iter().any(|arg| arg == "--autostart") {
                extras::show(app);
            }
        }))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_autostart::init(tauri_plugin_autostart::MacosLauncher::LaunchAgent, Some(vec!["--autostart"])))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(
            tauri_plugin_sql::Builder::new()
                .add_migrations(DB_URL, migrations)
                .build(),
        )
        .manage(browser_setup::DownloadState::default())
        .manage(extras::Prefs::default())
        .manage(polish::UpdateState::default())
        .setup(|app| {
            extras::tray(app)?;
            extras::watch_clipboard(app.handle().clone());
            // The window starts hidden (tauri.conf.json), so a login launch never flashes.
            let restarted = polish::take_restart_marker(app.handle());
            let autostarted = std::env::args().any(|arg| arg == "--autostart");
            if (restarted || !autostarted)
                && let Some(window) = app.get_webview_window("main")
            {
                window.show()?;
            }
            polish::start(app.handle().clone());

            Ok(())
        })
        .on_window_event(extras::on_close)
        .invoke_handler(tauri::generate_handler![
            save_link,
            get_links,
            delete_link,
            get_stats,
            record_visit,
            get_collections,
            create_collection,
            update_collection,
            delete_collection,
            get_tags,
            create_tag,
            update_tag,
            delete_tag,
            get_link_tags,
            get_all_link_tags,
            update_link,
            toggle_favorite,
            toggle_pinned,
            toggle_archived,
            check_link_health,
            polish::set_autostart,
            polish::get_autostart,
            polish::send_notification,
            polish::get_broken_links,
            polish::check_for_updates,
            polish::install_update,  
            polish::restart_app,
            polish::prepare_restart,
            polish::get_update_status,
            reminders::get_reminders,
            reminders::get_upcoming_reminders,
            reminders::add_reminder,
            reminders::delete_reminder,
            update_link_url,
            uploads::save_upload_image,
            extras::update_smart_collection,
            extras::export_links,
            extras::save_export,
            extras::import_links,
            extras::get_smart_collections,
            extras::create_smart_collection,
            extras::delete_smart_collection,
            extras::check_clipboard,
            extras::set_desktop_prefs,
            assign_tags_to_link,
            move_link_to_collection,
            refresh_link_metadata,
            browser_setup::check_browser,
            browser_setup::download_browser,
            browser_setup::cancel_browser_download
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
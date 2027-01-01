use std::collections::{BTreeSet, HashMap, HashSet};
use std::fs::File;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use serde::{Deserialize, Serialize};
use sqlx::{Pool, Sqlite, Transaction};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_sql::DbInstances;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

use crate::commands::links::{Link, is_screenshot_path, select_links};
use crate::commands::organize::{Collection, SmartCollection, Tag};
use crate::extras::{is_web, normalize_url};
use crate::{pool, text, uploads};

const FORMAT_VERSION: u32 = 1;
const DATA_FILE: &str = "data.json";
const IMAGE_PREFIX: &str = "images/";
const TEMP_FOLDER: &str = "caiz-links-backup";
/// Upper bounds on unpacked sizes, so a damaged or hostile archive can't fill the disk or memory.
const MAX_DATA_BYTES: u64 = 128 * 1024 * 1024;
const MAX_IMAGE_BYTES: u64 = 64 * 1024 * 1024;

#[derive(Serialize, Deserialize, sqlx::FromRow)]
struct LinkTag {
    link_id: i64,
    tag_id: i64,
}

#[derive(Serialize, Deserialize, sqlx::FromRow)]
struct BackupReminder {
    link_id: i64,
    remind_at: String,
    fired: bool,
    created_at: String,
}

#[derive(Serialize, Deserialize)]
struct BackupData {
    version: u32,
    links: Vec<Link>,
    collections: Vec<Collection>,
    tags: Vec<Tag>,
    link_tags: Vec<LinkTag>,
    smart_collections: Vec<SmartCollection>,
    reminders: Vec<BackupReminder>,
}

#[derive(Debug, Default, Serialize)]
pub struct RestoreStats {
    added: u32,
    skipped: u32,
}

fn fail(error: impl std::fmt::Display) -> String {
    error.to_string()
}

fn stamp() -> Result<u128, String> {
    UNIX_EPOCH
        .elapsed()
        .map(|elapsed| elapsed.as_millis())
        .map_err(fail)
}

fn temp_folder(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().temp_dir().map_err(fail)?.join(TEMP_FOLDER))
}

/// True only for the two kinds of file the app itself writes.
fn is_image_path(relative: &str) -> bool {
    is_screenshot_path(Path::new(relative)) || uploads::is_upload_path(relative)
}

async fn read_library(pool: &Pool<Sqlite>) -> Result<BackupData, String> {
    // One transaction, so every table is read from the same moment.
    let mut tx = pool.begin().await.map_err(text)?;
    let links = sqlx::query_as("SELECT * FROM links ORDER BY id")
        .fetch_all(&mut *tx)
        .await
        .map_err(text)?;
    let collections = sqlx::query_as("SELECT * FROM collections ORDER BY id")
        .fetch_all(&mut *tx)
        .await
        .map_err(text)?;
    let tags = sqlx::query_as("SELECT * FROM tags ORDER BY id")
        .fetch_all(&mut *tx)
        .await
        .map_err(text)?;
    let link_tags = sqlx::query_as("SELECT link_id, tag_id FROM link_tags")
        .fetch_all(&mut *tx)
        .await
        .map_err(text)?;
    let smart_collections = sqlx::query_as("SELECT * FROM smart_collections ORDER BY id")
        .fetch_all(&mut *tx)
        .await
        .map_err(text)?;
    let reminders =
        sqlx::query_as("SELECT link_id, remind_at, fired, created_at FROM reminders ORDER BY id")
            .fetch_all(&mut *tx)
            .await
            .map_err(text)?;
    tx.commit().await.map_err(text)?;
    Ok(BackupData {
        version: FORMAT_VERSION,
        links,
        collections,
        tags,
        link_tags,
        smart_collections,
        reminders,
    })
}

fn write_archive(data: &BackupData, data_dir: &Path, target: &Path) -> Result<(), String> {
    let mut archive = ZipWriter::new(File::create(target).map_err(fail)?);
    let compressed = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
    // Screenshots and uploads are already compressed formats.
    let stored = SimpleFileOptions::default().compression_method(CompressionMethod::Stored);

    archive.start_file(DATA_FILE, compressed).map_err(fail)?;
    archive
        .write_all(&serde_json::to_vec_pretty(data).map_err(fail)?)
        .map_err(fail)?;

    let images: BTreeSet<&str> = data
        .links
        .iter()
        .flat_map(|link| [link.image_path.as_deref(), link.custom_image.as_deref()])
        .flatten()
        .filter(|relative| is_image_path(relative))
        .collect();
    for relative in images {
        let mut file = match File::open(data_dir.join(relative)) {
            Ok(file) => file,
            // A screenshot that was removed by hand shouldn't block the whole backup.
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => continue,
            Err(error) => return Err(format!("Couldn't read {relative}: {error}")),
        };
        let name = format!("{IMAGE_PREFIX}{}", relative.replace('\\', "/"));
        archive.start_file(name, stored).map_err(fail)?;
        std::io::copy(&mut file, &mut archive).map_err(fail)?;
    }
    archive.finish().map_err(fail)?;
    Ok(())
}

/// Reads `data.json` and unpacks the images it refers to into `staging`.
/// Entries are looked up by validated name, so nothing can be written outside `staging`.
fn unpack_archive(source: &Path, staging: &Path) -> Result<BackupData, String> {
    let file = File::open(source).map_err(|e| format!("Couldn't open the backup: {e}"))?;
    let mut archive =
        ZipArchive::new(file).map_err(|_| "That file isn't a valid ZIP backup".to_owned())?;

    let mut json = Vec::new();
    archive
        .by_name(DATA_FILE)
        .map_err(|_| "That ZIP file isn't a Caiz-links backup".to_owned())?
        .take(MAX_DATA_BYTES + 1)
        .read_to_end(&mut json)
        .map_err(fail)?;
    if json.len() as u64 > MAX_DATA_BYTES {
        return Err("The backup's data file is too large".into());
    }
    let data: BackupData =
        serde_json::from_slice(&json).map_err(|e| format!("The backup is damaged: {e}"))?;
    if data.version > FORMAT_VERSION {
        return Err("This backup was made by a newer version of Caiz-links".into());
    }

    let images: BTreeSet<&str> = data
        .links
        .iter()
        .flat_map(|link| [link.image_path.as_deref(), link.custom_image.as_deref()])
        .flatten()
        .filter(|relative| is_image_path(relative))
        .collect();
    for relative in images {
        let name = format!("{IMAGE_PREFIX}{}", relative.replace('\\', "/"));
        let entry = match archive.by_name(&name) {
            Ok(entry) => entry,
            Err(zip::result::ZipError::FileNotFound) => continue,
            Err(error) => return Err(fail(error)),
        };
        let target = staging.join(relative);
        if let Some(parent) = target.parent() {
            std::fs::create_dir_all(parent).map_err(fail)?;
        }
        let mut output = File::create(&target).map_err(fail)?;
        let copied = std::io::copy(&mut entry.take(MAX_IMAGE_BYTES + 1), &mut output).map_err(fail)?;
        if copied > MAX_IMAGE_BYTES {
            return Err("An image in the backup is too large".into());
        }
    }
    Ok(data)
}

/// Copies one staged image into the app's data folder without overwriting anything.
/// Returns the relative path to store, or `None` when the backup didn't contain the file.
fn restore_image(
    relative: &str,
    staging: &Path,
    data_dir: &Path,
    created: &mut Vec<PathBuf>,
) -> Result<Option<String>, String> {
    let source = staging.join(relative);
    if !is_image_path(relative) || !source.is_file() {
        return Ok(None);
    }
    let bytes = std::fs::read(&source).map_err(fail)?;
    let original = Path::new(relative);
    let stem = original.file_stem().and_then(|s| s.to_str()).unwrap_or("image");
    let extension = original.extension().and_then(|s| s.to_str()).unwrap_or("png");
    let mut candidate = relative.to_owned();

    for attempt in 1..100 {
        if !is_image_path(&candidate) {
            break;
        }
        let target = data_dir.join(&candidate);
        if !target.exists() {
            if let Some(parent) = target.parent() {
                std::fs::create_dir_all(parent).map_err(fail)?;
            }
            created.push(target.clone());
            std::fs::write(&target, &bytes).map_err(fail)?;
            return Ok(Some(candidate));
        }
        if std::fs::read(&target).map_err(fail)? == bytes {
            return Ok(Some(candidate));
        }
        // Same name, different picture: keep both.
        candidate = original
            .with_file_name(format!("{stem}-{attempt}.{extension}"))
            .to_string_lossy()
            .replace('\\', "/");
    }
    Ok(None)
}

/// Inserts collections parents-first and returns old id -> new id.
async fn restore_collections(
    tx: &mut Transaction<'_, Sqlite>,
    collections: &[Collection],
) -> Result<HashMap<i64, i64>, String> {
    let mut existing: Vec<Collection> = sqlx::query_as("SELECT * FROM collections")
        .fetch_all(&mut **tx)
        .await
        .map_err(text)?;
    let in_backup: HashSet<i64> = collections.iter().map(|c| c.id).collect();
    let mut ids = HashMap::new();
    let mut pending: Vec<&Collection> = collections.iter().collect();

    while !pending.is_empty() {
        let (mut ready, mut waiting): (Vec<&Collection>, Vec<&Collection>) =
            pending.into_iter().partition(|c| {
                c.parent_id
                    .is_none_or(|parent| !in_backup.contains(&parent) || ids.contains_key(&parent))
            });
        // Only a parent loop can stall; those collections are restored at the top level.
        if ready.is_empty() {
            std::mem::swap(&mut ready, &mut waiting);
        }
        for collection in ready {
            let parent = collection.parent_id.and_then(|p| ids.get(&p).copied());
            let matched = existing
                .iter()
                .position(|e| e.name == collection.name && e.parent_id == parent);
            let id = match matched {
                Some(index) => existing.swap_remove(index).id,
                None => {
                    // The old id is kept when free, so saved rules that point at it still work.
                    let (id,): (i64,) = sqlx::query_as(
                        "INSERT INTO collections (id, name, parent_id, color, icon, sort_order, created_at)
                         VALUES ((SELECT CASE WHEN EXISTS (SELECT 1 FROM collections WHERE id = $1) THEN NULL ELSE $1 END),
                                 $2, $3, $4, $5, $6, $7)
                         RETURNING id",
                    )
                    .bind(collection.id)
                    .bind(&collection.name)
                    .bind(parent)
                    .bind(&collection.color)
                    .bind(&collection.icon)
                    .bind(collection.sort_order)
                    .bind(&collection.created_at)
                    .fetch_one(&mut **tx)
                    .await
                    .map_err(text)?;
                    id
                }
            };
            ids.insert(collection.id, id);
        }
        pending = waiting;
    }
    Ok(ids)
}

async fn restore_rows(
    tx: &mut Transaction<'_, Sqlite>,
    data: &BackupData,
    staging: &Path,
    data_dir: &Path,
    created: &mut Vec<PathBuf>,
) -> Result<RestoreStats, String> {
    let collection_ids = restore_collections(tx, &data.collections).await?;

    let mut tag_ids = HashMap::new();
    for tag in &data.tags {
        let name = tag.name.trim();
        if name.is_empty() {
            continue;
        }
        let (id,): (i64,) = sqlx::query_as(
            "INSERT INTO tags (id, name, color, created_at)
             VALUES ((SELECT CASE WHEN EXISTS (SELECT 1 FROM tags WHERE id = $1) THEN NULL ELSE $1 END),
                     $2, $3, $4)
             ON CONFLICT(name) DO UPDATE SET color = COALESCE(excluded.color, tags.color)
             RETURNING id",
        )
        .bind(tag.id)
        .bind(name)
        .bind(&tag.color)
        .bind(&tag.created_at)
        .fetch_one(&mut **tx)
        .await
        .map_err(text)?;
        tag_ids.insert(tag.id, id);
    }

    for smart in &data.smart_collections {
        sqlx::query(
            "INSERT INTO smart_collections (id, name, rules, created_at)
             SELECT CASE WHEN EXISTS (SELECT 1 FROM smart_collections WHERE id = $1) THEN NULL ELSE $1 END,
                    $2, $3, $4
             WHERE NOT EXISTS (SELECT 1 FROM smart_collections WHERE name = $2 AND rules = $3)",
        )
        .bind(smart.id)
        .bind(&smart.name)
        .bind(&smart.rules)
        .bind(&smart.created_at)
        .execute(&mut **tx)
        .await
        .map_err(text)?;
    }

    let stored: Vec<(String,)> = sqlx::query_as("SELECT url FROM links")
        .fetch_all(&mut **tx)
        .await
        .map_err(text)?;
    let mut known: HashSet<String> = stored.iter().map(|(url,)| normalize_url(url)).collect();
    let mut link_ids = HashMap::new();
    let mut stats = RestoreStats::default();

    for link in &data.links {
        let url = normalize_url(&link.url);
        if !is_web(&url) || !known.insert(url.clone()) {
            stats.skipped += 1;
            continue;
        }
        let image_path = match link.image_path.as_deref() {
            Some(relative) => restore_image(relative, staging, data_dir, created)?,
            None => None,
        };
        let custom_image = match link.custom_image.as_deref() {
            Some(value) if uploads::is_upload_path(value) => {
                restore_image(value, staging, data_dir, created)?
            }
            Some(value) => Some(normalize_url(value)).filter(|web| is_web(web)),
            None => None,
        };
        let collection_id = link
            .collection_id
            .and_then(|old| collection_ids.get(&old).copied());
        let row: Option<(i64,)> = sqlx::query_as(
            "INSERT INTO links (url, title, description, created_at, image_path, favicon, notes,
                 is_favorite, is_pinned, is_archived, last_visited_at, visited_count, status,
                 last_checked_at, http_status, collection_id, custom_title, custom_description,
                 custom_image)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
             ON CONFLICT(url) DO NOTHING RETURNING id",
        )
        .bind(&url)
        .bind(&link.title)
        .bind(&link.description)
        .bind(&link.created_at)
        .bind(image_path)
        .bind(&link.favicon)
        .bind(&link.notes)
        .bind(link.is_favorite)
        .bind(link.is_pinned)
        .bind(link.is_archived)
        .bind(&link.last_visited_at)
        .bind(link.visited_count)
        .bind(&link.status)
        .bind(&link.last_checked_at)
        .bind(link.http_status)
        .bind(collection_id)
        .bind(&link.custom_title)
        .bind(&link.custom_description)
        .bind(custom_image)
        .fetch_optional(&mut **tx)
        .await
        .map_err(text)?;
        match row {
            Some((id,)) => {
                link_ids.insert(link.id, id);
                stats.added += 1;
            }
            None => stats.skipped += 1,
        }
    }

    // Tags and reminders follow only the links that were actually added.
    for pair in &data.link_tags {
        if let (Some(link), Some(tag)) = (link_ids.get(&pair.link_id), tag_ids.get(&pair.tag_id)) {
            sqlx::query("INSERT OR IGNORE INTO link_tags (link_id, tag_id) VALUES ($1, $2)")
                .bind(*link)
                .bind(*tag)
                .execute(&mut **tx)
                .await
                .map_err(text)?;
        }
    }
    for reminder in &data.reminders {
        if let Some(link) = link_ids.get(&reminder.link_id) {
            sqlx::query(
                "INSERT INTO reminders (link_id, remind_at, fired, created_at) VALUES ($1, $2, $3, $4)",
            )
            .bind(*link)
            .bind(&reminder.remind_at)
            .bind(reminder.fired)
            .bind(&reminder.created_at)
            .execute(&mut **tx)
            .await
            .map_err(text)?;
        }
    }
    Ok(stats)
}

/// All rows go in or none do; copied images are removed again if anything fails.
async fn restore_library(
    pool: &Pool<Sqlite>,
    data: &BackupData,
    staging: &Path,
    data_dir: &Path,
) -> Result<RestoreStats, String> {
    let mut created = Vec::new();
    let result = async {
        // IMMEDIATE takes the write lock up front, so the import can't lose it halfway.
        let mut tx = pool.begin_with("BEGIN IMMEDIATE").await.map_err(text)?;
        // Returning early drops the transaction, which rolls it back.
        let stats = restore_rows(&mut tx, data, staging, data_dir, &mut created).await?;
        tx.commit().await.map_err(text)?;
        Ok::<_, String>(stats)
    }
    .await;

    if result.is_err() {
        for path in created {
            if let Err(error) = std::fs::remove_file(&path)
                && error.kind() != std::io::ErrorKind::NotFound
            {
                eprintln!("couldn't clean up {}: {error}", path.display());
            }
        }
    }
    result
}

/// Writes a ZIP backup to a temporary folder and returns its absolute path.
#[tauri::command]
pub async fn export_backup(app: AppHandle, db: State<'_, DbInstances>) -> Result<String, String> {
    let data = read_library(&pool(&db).await?).await?;
    let data_dir = app.path().app_local_data_dir().map_err(fail)?;
    let folder = temp_folder(&app)?;
    let target = folder.join(format!("caiz-links-backup-{}.zip", stamp()?));

    tauri::async_runtime::spawn_blocking(move || {
        std::fs::create_dir_all(&folder).map_err(fail)?;
        if let Err(error) = write_archive(&data, &data_dir, &target) {
            let _ = std::fs::remove_file(&target);
            return Err(error);
        }
        Ok(target.display().to_string())
    })
    .await
    .map_err(fail)?
}

/// Moves a temporary backup to `destination`, or discards it when there is none.
#[tauri::command]
pub async fn finish_backup(
    app: AppHandle,
    source: String,
    destination: Option<String>,
) -> Result<Option<String>, String> {
    let source = PathBuf::from(source);
    // Only files this module created may be moved or deleted.
    if source.parent() != Some(temp_folder(&app)?.as_path()) {
        return Err("That isn't a temporary backup file".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let Some(destination) = destination else {
            std::fs::remove_file(&source).map_err(fail)?;
            return Ok(None);
        };
        // Copy, not rename: the destination may be on another drive. The partial file
        // keeps an existing backup intact if the copy fails.
        let partial = PathBuf::from(format!("{destination}.part"));
        let moved = std::fs::copy(&source, &partial)
            .and_then(|_| std::fs::rename(&partial, &destination));
        if let Err(error) = moved {
            let _ = std::fs::remove_file(&partial);
            let _ = std::fs::remove_file(&source);
            return Err(format!("Couldn't save the backup: {error}"));
        }
        if let Err(error) = std::fs::remove_file(&source) {
            eprintln!("couldn't remove the temporary backup: {error}");
        }
        Ok(Some(destination))
    })
    .await
    .map_err(fail)?
}

/// Merges a ZIP backup into the library. Links already saved are skipped.
#[tauri::command]
pub async fn import_backup(
    app: AppHandle,
    db: State<'_, DbInstances>,
    path: String,
) -> Result<RestoreStats, String> {
    let pool = pool(&db).await?;
    let data_dir = app.path().app_local_data_dir().map_err(fail)?;
    let staging = app
        .path()
        .temp_dir()
        .map_err(fail)?
        .join(format!("caiz-links-restore-{}", stamp()?));

    let unpack_to = staging.clone();
    let unpacked = tauri::async_runtime::spawn_blocking(move || {
        unpack_archive(Path::new(&path), &unpack_to)
    })
    .await
    .map_err(fail);

    let result = match unpacked {
        Ok(Ok(data)) => restore_library(&pool, &data, &staging, &data_dir).await,
        Ok(Err(error)) | Err(error) => Err(error),
    };
    if let Err(error) = std::fs::remove_dir_all(&staging)
        && error.kind() != std::io::ErrorKind::NotFound
    {
        eprintln!("couldn't remove the restore folder: {error}");
    }
    result
}

// Plain JSON, CSV and browser-bookmark files, moved here from extras.rs.

#[derive(Serialize, Deserialize, Default)]
#[serde(default)]
pub struct Item {
    url: String, title: String, description: String, notes: String, created_at: String,
    custom_title: Option<String>, custom_description: Option<String>, custom_image: Option<String>,
    is_favorite: bool, is_pinned: bool, is_archived: bool,
    tags: Vec<String>, collection: Option<String>,
}

#[derive(Serialize)]
pub struct ImportStats { added: u32, skipped: u32 }

#[tauri::command]
pub async fn export_links(db: State<'_, DbInstances>, format: String) -> Result<String, String> {
    let p = pool(&db).await?;
    let links: Vec<Link> = select_links(&p).await.map_err(text)?;
    if format == "csv" {
        let mut out = csv::Writer::from_writer(Vec::new());
        out.write_record(["url", "title", "description", "notes", "created_at"]).map_err(|e| e.to_string())?;
        for l in &links {
            out.write_record([&l.url, &l.title, &l.description, &l.notes, &l.created_at]).map_err(|e| e.to_string())?;
        }
        return String::from_utf8(out.into_inner().map_err(|e| e.to_string())?).map_err(|e| e.to_string());
    }
    let mut items = Vec::new();
    for l in links {
        let tags: Vec<(String,)> = sqlx::query_as("SELECT t.name FROM tags t JOIN link_tags lt ON lt.tag_id = t.id WHERE lt.link_id = $1")
            .bind(l.id).fetch_all(&p).await.map_err(text)?;
        let collection: Option<(String,)> = sqlx::query_as("SELECT name FROM collections WHERE id = $1")
            .bind(l.collection_id).fetch_optional(&p).await.map_err(text)?;
        items.push(Item {
            url: l.url, title: l.title, description: l.description, notes: l.notes, created_at: l.created_at,
            custom_title: l.custom_title, custom_description: l.custom_description, custom_image: l.custom_image,
            is_favorite: l.is_favorite, is_pinned: l.is_pinned, is_archived: l.is_archived,
            tags: tags.into_iter().map(|t| t.0).collect(), collection: collection.map(|c| c.0),
        });
    }
    serde_json::to_string_pretty(&items).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn save_export(app: AppHandle, format: String, content: String) -> Result<String, String> {
    let extension = if format == "csv" { "csv" } else { "json" };
    let stamp = std::time::UNIX_EPOCH.elapsed().map_err(|e| e.to_string())?.as_secs();
    let path = app.path().download_dir().map_err(|e| e.to_string())?.join(format!("caiz-links-{stamp}.{extension}"));
    std::fs::write(&path, content).map_err(|e| e.to_string())?;
    Ok(path.display().to_string())
}

fn parse(format: &str, content: &str) -> Result<Vec<Item>, String> {
    let content = content.trim_start_matches('\u{feff}');
    match format {
        "json" => serde_json::from_str(content).map_err(|e| format!("Invalid JSON: {e}")),
        "csv" => csv::Reader::from_reader(content.as_bytes()).deserialize().collect::<Result<_, _>>().map_err(|e| format!("Invalid CSV: {e}")),
        "html" => {
            let anchor = scraper::Selector::parse("a[href]").map_err(|e| e.to_string())?;
            Ok(scraper::Html::parse_document(content).select(&anchor).map(|a| Item {
                url: a.value().attr("href").unwrap_or_default().into(),
                title: a.text().collect::<String>().trim().into(),
                ..Item::default()
            }).collect())
        }
        _ => Err("Unsupported format".into()),
    }
}

#[tauri::command]
pub async fn import_links(db: State<'_, DbInstances>, format: String, content: String) -> Result<ImportStats, String> {
    let items = parse(&format, &content)?;
    let mut tx = pool(&db).await?.begin().await.map_err(text)?;
    let mut stats = ImportStats { added: 0, skipped: 0 };
    let stored: Vec<(String,)> = sqlx::query_as("SELECT url FROM links").fetch_all(&mut *tx).await.map_err(text)?;
    let mut known: HashSet<String> = stored.iter().map(|(url,)| normalize_url(url)).collect();
    for mut item in items {
        item.url = normalize_url(&item.url);
        if !is_web(&item.url) || !known.insert(item.url.clone()) { stats.skipped += 1; continue; }
        let row: Option<(i64,)> = sqlx::query_as(
            "INSERT INTO links (url, title, description, notes, created_at, custom_title, custom_description, custom_image, is_favorite, is_pinned, is_archived)
             VALUES ($1, $2, $3, $4, COALESCE(NULLIF($5, ''), strftime('%Y-%m-%dT%H:%M:%fZ','now')), $6, $7, $8, $9, $10, $11)
             ON CONFLICT(url) DO NOTHING RETURNING id")
            .bind(&item.url).bind(&item.title).bind(&item.description).bind(&item.notes).bind(&item.created_at)
            .bind(&item.custom_title).bind(&item.custom_description).bind(&item.custom_image)
            .bind(item.is_favorite).bind(item.is_pinned).bind(item.is_archived)
            .fetch_optional(&mut *tx).await.map_err(text)?;
        let Some((id,)) = row else { stats.skipped += 1; continue; };
        stats.added += 1;
        for tag in item.tags.iter().map(|t| t.trim()).filter(|t| !t.is_empty()) {
            sqlx::query("INSERT OR IGNORE INTO tags (name, created_at) VALUES ($1, strftime('%Y-%m-%dT%H:%M:%fZ','now'))")
                .bind(tag).execute(&mut *tx).await.map_err(text)?;
            sqlx::query("INSERT OR IGNORE INTO link_tags (link_id, tag_id) SELECT $1, id FROM tags WHERE name = $2")
                .bind(id).bind(tag).execute(&mut *tx).await.map_err(text)?;
        }
        if let Some(name) = item.collection.as_deref().map(str::trim).filter(|n| !n.is_empty()) {
            sqlx::query("INSERT INTO collections (name, created_at) SELECT $1, strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE NOT EXISTS (SELECT 1 FROM collections WHERE name = $1)")
                .bind(name).execute(&mut *tx).await.map_err(text)?;
            sqlx::query("UPDATE links SET collection_id = (SELECT id FROM collections WHERE name = $1 LIMIT 1) WHERE id = $2")
                .bind(name).bind(id).execute(&mut *tx).await.map_err(text)?;
        }
    }
    tx.commit().await.map_err(text)?;
    Ok(stats)
}

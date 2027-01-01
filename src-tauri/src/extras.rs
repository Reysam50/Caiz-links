use std::collections::HashSet;
use std::sync::atomic::{AtomicBool, Ordering::Relaxed};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_sql::{DbInstances, DbPool};

use crate::{Link, link_exists, pool, text};

#[derive(Default)]
pub struct Prefs { minimize: AtomicBool, clipboard: AtomicBool }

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
    let links: Vec<Link> = crate::select_links(&p).await.map_err(text)?;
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

#[derive(Serialize, sqlx::FromRow)]
pub struct SmartCollection { id: i64, name: String, rules: String, created_at: String }

#[tauri::command]
pub async fn get_smart_collections(db: State<'_, DbInstances>) -> Result<Vec<SmartCollection>, String> {
    sqlx::query_as("SELECT * FROM smart_collections ORDER BY name").fetch_all(&pool(&db).await?).await.map_err(text)
}
#[tauri::command]
pub async fn create_smart_collection(db: State<'_, DbInstances>, name: String, rules_json: String) -> Result<SmartCollection, String> {
    if name.trim().is_empty() { return Err("Name is required".into()); }
    serde_json::from_str::<serde_json::Value>(&rules_json).map_err(|e| e.to_string())?;
    sqlx::query_as("INSERT INTO smart_collections (name, rules, created_at) VALUES ($1, $2, strftime('%Y-%m-%dT%H:%M:%fZ','now')) RETURNING *")
        .bind(name.trim()).bind(rules_json).fetch_one(&pool(&db).await?).await.map_err(text)
}
#[tauri::command]
pub async fn update_smart_collection(db: State<'_, DbInstances>, id: i64, name: String, rules_json: String) -> Result<SmartCollection, String> {
    if name.trim().is_empty() { return Err("Name is required".into()); }
    serde_json::from_str::<serde_json::Value>(&rules_json).map_err(|e| e.to_string())?;
    sqlx::query_as("UPDATE smart_collections SET name = $1, rules = $2 WHERE id = $3 RETURNING *")
        .bind(name.trim()).bind(rules_json).bind(id).fetch_one(&pool(&db).await?).await.map_err(text)
}
#[tauri::command]
pub async fn delete_smart_collection(db: State<'_, DbInstances>, id: i64) -> Result<(), String> {
    sqlx::query("DELETE FROM smart_collections WHERE id = $1").bind(id).execute(&pool(&db).await?).await.map(|_| ()).map_err(text)
}

pub fn is_web(value: &str) -> bool {
    !value.contains(char::is_whitespace)
        && reqwest::Url::parse(value).is_ok_and(|u| matches!(u.scheme(), "http" | "https") && u.host_str().is_some())
}
/// The one canonical form of a web address, used wherever links enter the library.
/// Anything that isn't a web address comes back trimmed and otherwise unchanged,
/// so callers still validate the result with `is_web`.
pub fn normalize_url(url: &str) -> String {
    let trimmed = url.trim();
    if trimmed.is_empty() || trimmed.contains(char::is_whitespace) {
        return trimmed.to_owned();
    }
    let has_scheme = trimmed.split_once("://").is_some_and(|(scheme, _)| {
        scheme.chars().all(|c| c.is_ascii_alphanumeric() || "+-.".contains(c))
    });
    let candidate = if has_scheme {
        trimmed.to_owned()
    } else {
        // "mailto:x" is another scheme; "localhost:3000" is a host and port.
        let head = trimmed.split(['/', '?', '#']).next().unwrap_or_default();
        if head.split_once(':').is_some_and(|(_, port)| port.is_empty() || !port.chars().all(|c| c.is_ascii_digit())) {
            return trimmed.to_owned();
        }
        format!("https://{}", trimmed.trim_start_matches('/'))
    };
    // Parsing lowercases the scheme and host and drops default ports.
    let Ok(parsed) = reqwest::Url::parse(&candidate) else { return trimmed.to_owned() };
    let Some(host) = parsed.host_str().filter(|_| matches!(parsed.scheme(), "http" | "https")) else {
        return trimmed.to_owned();
    };
    let host = host.strip_prefix("www.").filter(|rest| rest.contains('.')).unwrap_or(host);

    let mut out = format!("{}://", parsed.scheme());
    if !parsed.username().is_empty() {
        out.push_str(parsed.username());
        if let Some(password) = parsed.password() {
            out.push(':');
            out.push_str(password);
        }
        out.push('@');
    }
    out.push_str(host);
    if let Some(port) = parsed.port() {
        out.push_str(&format!(":{port}"));
    }
    out.push_str(parsed.path().trim_end_matches('/'));
    if let Some(query) = parsed.query() {
        out.push('?');
        out.push_str(query);
    }
    if let Some(fragment) = parsed.fragment() {
        out.push('#');
        out.push_str(fragment);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::normalize_url;

    #[test]
    fn normalizes_web_addresses() {
        assert_eq!(normalize_url("  WWW.Example.com/ "), "https://example.com");
        assert_eq!(normalize_url("HTTP://www.Example.com/Path/?q=1"), "http://example.com/Path?q=1");
        assert_eq!(normalize_url("localhost:3000/"), "https://localhost:3000");
        assert_eq!(normalize_url("mailto:a@example.com"), "mailto:a@example.com");
    }
}

fn read_clipboard() -> Result<Option<String>, String> {
    let value = arboard::Clipboard::new().and_then(|mut c| c.get_text());
    match value {
        Ok(v) => Ok(Some(v.trim()).filter(|v| is_web(v)).map(normalize_url)),
        Err(arboard::Error::ContentNotAvailable) => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}
#[tauri::command]
pub fn check_clipboard() -> Result<Option<String>, String> { read_clipboard() }

pub fn watch_clipboard(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        // None until the first read, so text copied before monitoring began is ignored.
        let mut seen: Option<Option<String>> = None;
        loop {
            tokio::time::sleep(std::time::Duration::from_secs(3)).await;
            if !app.state::<Prefs>().clipboard.load(Relaxed) { seen = None; continue; }
            let Ok(Ok(current)) = tauri::async_runtime::spawn_blocking(read_clipboard).await else { continue };
            let Some(previous) = seen.replace(current.clone()) else { continue };
            if current == previous { continue; }
            let Some(url) = current else { continue };
            let instances = app.state::<DbInstances>();
            let instances = instances.0.read().await;
            let Some(DbPool::Sqlite(p)) = instances.get(crate::DB_URL) else { continue };
            if matches!(link_exists(p, &url).await, Ok(false)) {
                let _ = app.emit("clipboard-url-detected", &url);
                
                // Extract just the domain (e.g., "github.com") so the OS doesn't make it a clickable link
                let domain = reqwest::Url::parse(&url)
                    .ok()
                    .and_then(|u| u.host_str().map(String::from))
                    .unwrap_or_else(|| "website".to_string());

                if let Err(error) = app.notification().builder()
                    .title("Save to CaizLink?")
                    .body(&format!("New link copied from {}", domain))
                    .show() {
                    eprintln!("couldn't show clipboard notification: {error}");
                }
            }
        }
    });
}

pub(crate) fn show(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}
fn quick_add(app: &AppHandle) {
    show(app);
    let _ = app.emit("quick-add", ());
}

pub fn tray(app: &tauri::App) -> tauri::Result<()> {
    use tauri::menu::{Menu, MenuItem};
    let menu = Menu::with_items(app, &[
        &MenuItem::with_id(app, "toggle", "Show/Hide", true, None::<&str>)?,
        &MenuItem::with_id(app, "add", "Quick Add", true, None::<&str>)?,
        &MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?,
    ])?;
    let mut tray = tauri::tray::TrayIconBuilder::new().menu(&menu).on_menu_event(|app, event| match event.id().as_ref() {
        "toggle" => match app.get_webview_window("main") {
            Some(w) if w.is_visible().unwrap_or(false) => { let _ = w.hide(); }
            _ => show(app),
        },
        "add" => quick_add(app),
        "quit" => app.exit(0),
        _ => {}
    });
    if let Some(icon) = app.default_window_icon() { tray = tray.icon(icon.clone()); }
    tray.build(app)?;
    Ok(())
}

pub fn on_close(window: &tauri::Window, event: &tauri::WindowEvent) {
    if let tauri::WindowEvent::CloseRequested { api, .. } = event
        && window.state::<Prefs>().minimize.load(Relaxed)
    {
        api.prevent_close();
        let _ = window.hide();
    }
}

#[tauri::command]
pub fn set_desktop_prefs(prefs: State<'_, Prefs>, minimize_to_tray: bool, clipboard: bool) -> Result<(), String> {
    prefs.minimize.store(minimize_to_tray, Relaxed);
    prefs.clipboard.store(clipboard, Relaxed);
    Ok(())
}
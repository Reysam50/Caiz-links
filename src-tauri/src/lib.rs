mod browser_setup;
mod commands;
mod extras;
mod metadata;
mod polish;
mod reminders;
mod uploads;

use sqlx::{Pool, Sqlite};
use tauri::{Manager, State};
use tauri_plugin_sql::{DbInstances, DbPool, Migration, MigrationKind};

// Shared names stay reachable as `crate::...` for the modules that already use them.
#[allow(unused_imports)]
pub(crate) use commands::links::{
    Link, check_health, insert_link, is_screenshot_path, link_exists, remove_screenshot,
    select_links,
};
#[allow(unused_imports)]
pub(crate) use commands::organize::{Collection, Tag, all_collections, subtree};
#[allow(unused_imports)]
pub(crate) use extras::{is_web, normalize_url};

pub(crate) const DB_URL: &str = "sqlite:caiz-links.db";
pub(crate) const DB_NOT_LOADED: &str =
    "Database is not loaded. Check plugins.sql.preload in tauri.conf.json";

pub(crate) async fn pool(db: &State<'_, DbInstances>) -> Result<Pool<Sqlite>, String> {
    let db = db.0.read().await;
    let DbPool::Sqlite(pool) = db.get(DB_URL).ok_or(DB_NOT_LOADED)?;
    Ok(pool.clone())
}

pub(crate) fn text(error: sqlx::Error) -> String {
    if error
        .as_database_error()
        .is_some_and(|database| database.is_unique_violation())
    {
        "A tag with that name already exists".into()
    } else {
        error.to_string()
    }
}

pub(crate) fn clean(name: &str) -> Result<&str, String> {
    Some(name.trim())
        .filter(|trimmed| !trimmed.is_empty())
        .ok_or_else(|| "Name is required".into())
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
        .plugin(tauri_plugin_dialog::init())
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
            commands::links::save_link,
            commands::links::get_links,
            commands::links::delete_link,
            commands::links::refresh_link_metadata,
            commands::links::update_link,
            commands::links::update_link_url,
            commands::links::check_link_health,
            commands::links::toggle_favorite,
            commands::links::toggle_pinned,
            commands::links::toggle_archived,
            commands::links::record_visit,
            commands::links::get_stats,
            commands::links::move_link_to_collection,
            commands::links::batch_delete,
            commands::links::batch_toggle_favorite,
            commands::links::batch_toggle_pinned,
            commands::links::batch_toggle_archived,
            commands::links::batch_move_to_collection,
            commands::organize::get_collections,
            commands::organize::create_collection,
            commands::organize::update_collection,
            commands::organize::delete_collection,
            commands::organize::get_tags,
            commands::organize::create_tag,
            commands::organize::update_tag,
            commands::organize::delete_tag,
            commands::organize::get_link_tags,
            commands::organize::get_all_link_tags,
            commands::organize::assign_tags_to_link,
            commands::organize::batch_assign_tags_to_link,
            commands::organize::get_smart_collections,
            commands::organize::create_smart_collection,
            commands::organize::update_smart_collection,
            commands::organize::delete_smart_collection,
            commands::settings::set_desktop_prefs,
            commands::backup::export_backup,
            commands::backup::finish_backup,
            commands::backup::import_backup,
            commands::backup::export_links,
            commands::backup::save_export,
            commands::backup::import_links,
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
            uploads::save_upload_image,
            extras::check_clipboard,
            browser_setup::check_browser,
            browser_setup::download_browser,
            browser_setup::cancel_browser_download,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

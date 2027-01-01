use std::sync::atomic::{AtomicBool, Ordering::Relaxed};

use tauri::{AppHandle, Emitter, Manager, };
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_sql::{DbInstances, DbPool};

use crate::link_exists;

#[derive(Default)]
pub struct Prefs { minimize: AtomicBool, clipboard: AtomicBool }

impl Prefs {
    pub(crate) fn set(&self, minimize_to_tray: bool, clipboard: bool) {
        self.minimize.store(minimize_to_tray, Relaxed);
        self.clipboard.store(clipboard, Relaxed);
    }
}

pub fn is_web(value: &str) -> bool {
    !value.contains(char::is_whitespace)
        && reqwest::Url::parse(value).is_ok_and(|u| matches!(u.scheme(), "http" | "https") && u.host_str().is_some())
}
/// Light cleanup for links entering the library: trims, adds `https://` when there
/// is no scheme, and lowercases the scheme and host. Everything else is left as typed.
/// Callers still validate the result with `is_web`.
pub fn normalize_url(url: &str) -> String {
    let trimmed = url.trim();
    if trimmed.is_empty() || trimmed.contains(char::is_whitespace) {
        return trimmed.to_owned();
    }
    let explicit = trimmed.split_once("://").filter(|(scheme, _)| {
        !scheme.is_empty() && scheme.chars().all(|c| c.is_ascii_alphanumeric() || "+-.".contains(c))
    });
    let (scheme, rest) = match explicit {
        Some(parts) => parts,
        None => {
            // "mailto:x" is another scheme; "localhost:3000" is a host and port.
            let head = trimmed.split(['/', '?', '#']).next().unwrap_or_default();
            if head.split_once(':').is_some_and(|(_, port)| port.is_empty() || !port.chars().all(|c| c.is_ascii_digit())) {
                return trimmed.to_owned();
            }
            ("https", trimmed)
        }
    };
    let (authority, tail) = rest.split_at(rest.find(['/', '?', '#']).unwrap_or(rest.len()));
    // A user name or password before "@" is case-sensitive.
    let host_start = authority.rfind('@').map_or(0, |at| at + 1);
    let (user, host) = authority.split_at(host_start);
    format!("{}://{user}{}{tail}", scheme.to_ascii_lowercase(), host.to_lowercase())
}

#[cfg(test)]
mod tests {
    use super::normalize_url;

    #[test]
    fn lowercases_only_the_scheme_and_host() {
        assert_eq!(normalize_url("  HTTPS://WWW.Example.com/Path/?Q=A "), "https://www.example.com/Path/?Q=A");
        assert_eq!(normalize_url("github.com"), "https://github.com");
        assert_eq!(normalize_url("https://github.com/"), "https://github.com/");
        assert_eq!(normalize_url("localhost:3000/"), "https://localhost:3000/");
        assert_eq!(normalize_url("mailto:a@Example.com"), "mailto:a@Example.com");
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

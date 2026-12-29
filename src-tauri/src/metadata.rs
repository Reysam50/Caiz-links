//! Local page metadata and screenshots via the user's installed Chrome/Chromium.

use std::collections::hash_map::DefaultHasher;
use std::fs;
use std::hash::{Hash, Hasher};
use std::path::PathBuf;
use std::time::Duration;

use headless_chrome::protocol::cdp::Page::CaptureScreenshotFormatOption;
use headless_chrome::{Browser, LaunchOptions, Tab};

const TIMEOUT: Duration = Duration::from_secs(15);

/// Returns `(title, description, relative_image_path)`. Blocking.
pub fn fetch_local_metadata(
    url: &str,
    app_data_dir: &str,
) -> Result<(String, String, String), String> {
    if !(url.starts_with("http://") || url.starts_with("https://")) {
        return Err("only http and https URLs can be fetched".into());
    }

    let options = LaunchOptions::default_builder()
        .headless(true)
        .window_size(Some((1280, 720)))
        // The crate ignores certificate errors unless told otherwise.
        .ignore_certificate_errors(false)
        .idle_browser_timeout(TIMEOUT * 2)
        .build()
        .map_err(|e| e.to_string())?;

    // Dropping `browser` at the end of this function closes Chrome.
    let browser = Browser::new(options).map_err(|e| e.to_string())?;
    let tab = browser.new_tab().map_err(|e| e.to_string())?;
    tab.set_default_timeout(TIMEOUT);
    tab.navigate_to(url)
        .and_then(|t| t.wait_until_navigated())
        .map_err(|e| e.to_string())?;

    let title = evaluate_string(&tab, "document.title")?;
    let description = evaluate_string(
        &tab,
        "document.querySelector('meta[name=\"description\" i]')?.content ?? ''",
    )?;
    let png = tab
        .capture_screenshot(CaptureScreenshotFormatOption::Png, None, None, true)
        .map_err(|e| e.to_string())?;

    let mut hasher = DefaultHasher::new();
    url.hash(&mut hasher);
    let relative = format!("screenshots/{:016x}.png", hasher.finish());
    let target = PathBuf::from(app_data_dir).join(&relative);
    fs::create_dir_all(PathBuf::from(app_data_dir).join("screenshots"))
        .map_err(|e| e.to_string())?;
    fs::write(target, png).map_err(|e| e.to_string())?;

    Ok((title, description, relative))
}

fn evaluate_string(tab: &Tab, script: &str) -> Result<String, String> {
    let result = tab.evaluate(script, false).map_err(|e| e.to_string())?;
    Ok(result
        .value
        .and_then(|v| v.as_str().map(|s| s.trim().to_owned()))
        .unwrap_or_default())
}

/// Never fails: on any error or panic, keeps `fallback_title` and no image.
pub async fn fetch_or_fallback(
    url: String,
    fallback_title: String,
    app_data_dir: String,
) -> (String, String, String) {
    let task = tokio::task::spawn_blocking(move || fetch_local_metadata(&url, &app_data_dir));
    let error = match task.await {
        Ok(Ok((title, description, image))) => {
            let title = if title.is_empty() { fallback_title } else { title };
            return (title, description, image);
        }
        Ok(Err(error)) => error,
        Err(error) => error.to_string(),
    };
    eprintln!("metadata fetch failed: {error}");
    (fallback_title, String::new(), String::new())
}

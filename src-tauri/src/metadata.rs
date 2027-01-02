//! Page titles, descriptions and preview images.
//!
//! The primary path runs the downloaded Moli engine as a child process. The
//! fallback is a plain HTTP request that reads the page's meta tags.

use std::collections::hash_map::DefaultHasher;
use std::fs;
use std::hash::{Hash, Hasher};
use std::io::Cursor;
use std::path::Path;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use reqwest::Url;
use scraper::{Html, Selector};

use crate::browser_setup::{check_browser_exists, engine_command, get_browser_path};

const PAGE_TIMEOUT_MS: &str = "15000";
/// Hard limit per engine process, above the engine's own page timeout.
const PROCESS_TIMEOUT: Duration = Duration::from_secs(25);
const HTTP_TIMEOUT: Duration = Duration::from_secs(10);
const MAX_HTML_BYTES: usize = 2 * 1024 * 1024;
const MAX_IMAGE_BYTES: usize = 8 * 1024 * 1024;

#[derive(Default)]
struct PageMeta {
    title: String,
    description: String,
    og_image: Option<String>,
}

pub struct Fetched {
    pub title: String,
    pub description: String,
    /// Relative to the app data directory. Empty when there is no image.
    pub image_path: String,
    /// True when the engine couldn't be used.
    pub offline: bool,
}

fn is_web_url(url: &str) -> bool {
    url.starts_with("http://") || url.starts_with("https://")
}

/// Returns `(title, description, relative_image_path)` using the engine.
pub async fn fetch_metadata(
    url: &str,
    app_data_dir: &str,
) -> Result<(String, String, String), String> {
    if !is_web_url(url) {
        return Err("Only web links can be fetched".into());
    }
    let data_dir = Path::new(app_data_dir);
    if !check_browser_exists(data_dir) {
        return Err("Screenshot feature is not installed".into());
    }
    let binary = get_browser_path(data_dir);

    // The engine writes one kind of output per run.
    let (html, png) = tokio::try_join!(
        run_engine(&binary, "html", url),
        run_engine(&binary, "screenshot", url),
    )?;
    if !png.starts_with(b"\x89PNG") {
        return Err("No screenshot was produced".into());
    }

    let meta = parse_page(&String::from_utf8_lossy(&html));
    let relative = save_screenshot(url, data_dir, &png)?;
    Ok((meta.title, meta.description, relative))
}

async fn run_engine(binary: &Path, dump: &str, url: &str) -> Result<Vec<u8>, String> {
    let mut command = engine_command(binary);
    command.args([
        "fetch",
        "--lazy", // lay out the page only when the screenshot needs it
        "--image",
        "--font",
        "--fail",
        "--block-host-file-access",
        "--viewport",
        "1280x720",
        "--wait",
        "networkidle",
        "--timeout-ms",
        PAGE_TIMEOUT_MS,
        "--dump",
        dump,
        "--",
        url,
    ]);
    let output = tokio::time::timeout(PROCESS_TIMEOUT, command.output())
        .await
        .map_err(|_| "TIMEOUT: The page took too long to load".to_string())?
        .map_err(|error| error.to_string())?;
    if !output.status.success() {
        let error = String::from_utf8_lossy(&output.stderr).trim().to_owned();
        // The engine's own page timeout is marked like the process limit above.
        return Err(if error.contains("timed out") {
            format!("TIMEOUT: {error}")
        } else {
            error
        });
    }
    Ok(output.stdout)
}

/// A new name on every capture, so the webview never shows a cached image.
fn save_screenshot(url: &str, data_dir: &Path, png: &[u8]) -> Result<String, String> {
    let mut hasher = DefaultHasher::new();
    url.hash(&mut hasher);
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |elapsed| elapsed.as_millis());
    let relative = format!("screenshots/{:016x}-{stamp}.png", hasher.finish());

    fs::create_dir_all(data_dir.join("screenshots")).map_err(|error| error.to_string())?;
    fs::write(data_dir.join(&relative), png).map_err(|error| error.to_string())?;
    Ok(relative)
}

fn parse_page(html: &str) -> PageMeta {
    let document = Html::parse_document(html);
    let first = |css: &str, attribute: Option<&str>| -> Option<String> {
        let selector = Selector::parse(css).ok()?;
        let element = document.select(&selector).next()?;
        let raw = match attribute {
            Some(name) => element.value().attr(name)?.to_owned(),
            None => element.text().collect(),
        };
        let text = raw.split_whitespace().collect::<Vec<_>>().join(" ");
        (!text.is_empty()).then_some(text)
    };

    PageMeta {
        title: first("head > title", None)
            .or_else(|| first(r#"meta[property="og:title"]"#, Some("content")))
            .unwrap_or_default(),
        description: first(r#"meta[name="description" i]"#, Some("content"))
            .or_else(|| first(r#"meta[property="og:description"]"#, Some("content")))
            .unwrap_or_default(),
        og_image: first(r#"meta[property="og:image"]"#, Some("content")),
    }
}

/// Never fails. Falls back to a plain request, then to the host name alone.
pub async fn fetch_or_fallback(url: String, app_data_dir: String) -> Fetched {
    let host = Url::parse(&url)
        .ok()
        .and_then(|parsed| parsed.host_str().map(str::to_owned))
        .unwrap_or_else(|| url.clone());
    let fallback_title = host.clone();

    // A separate task turns a panic into an error instead of a crash.
    let task = tokio::spawn(async move {
        match fetch_metadata(&url, &app_data_dir).await {
            Ok((title, description, image_path)) => Ok(Fetched {
                title,
                description,
                image_path,
                offline: false,
            }),
            Err(error) => {
                eprintln!("screenshot fetch failed: {error}");
                fetch_basic(&url, Path::new(&app_data_dir)).await
            }
        }
    });

    let mut fetched = match task.await {
        Ok(Ok(fetched)) => fetched,
        other => {
            if let Ok(Err(error)) = other {
                eprintln!("basic fetch failed: {error}");
            }
            Fetched {
                title: String::new(),
                description: String::new(),
                image_path: String::new(),
                offline: true,
            }
        }
    };
    if fetched.title.is_empty() {
        fetched.title = fallback_title;
    }
    fetched
}

async fn fetch_basic(url: &str, data_dir: &Path) -> Result<Fetched, String> {
    let client = reqwest::Client::builder()
        .timeout(HTTP_TIMEOUT)
        .user_agent(concat!("Caiz-links/", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(|error| error.to_string())?;
    let (final_url, html) = download_capped(&client, url, MAX_HTML_BYTES).await?;
    let meta = parse_page(&String::from_utf8_lossy(&html));

    let mut image_path = String::new();
    if let Some(image_url) = meta
        .og_image
        .and_then(|source| final_url.join(&source).ok())
    {
        match save_preview_image(&client, url, image_url.as_str(), data_dir).await {
            Ok(path) => image_path = path,
            Err(error) => eprintln!("preview image skipped: {error}"),
        }
    }

    Ok(Fetched {
        title: meta.title,
        description: meta.description,
        image_path,
        offline: true,
    })
}

/// Reads at most `limit` bytes. Also returns the URL after redirects.
async fn download_capped(
    client: &reqwest::Client,
    url: &str,
    limit: usize,
) -> Result<(Url, Vec<u8>), String> {
    let mut response = client
        .get(url)
        .send()
        .await
        .and_then(|response| response.error_for_status())
        .map_err(|error| error.to_string())?;
    let final_url = response.url().clone();
    let mut body = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|error| error.to_string())? {
        let room = limit - body.len();
        body.extend_from_slice(&chunk[..chunk.len().min(room)]);
        if body.len() == limit {
            break;
        }
    }
    Ok((final_url, body))
}

/// Saves the page's `og:image` as a PNG.
async fn save_preview_image(
    client: &reqwest::Client,
    page_url: &str,
    image_url: &str,
    data_dir: &Path,
) -> Result<String, String> {
    if !is_web_url(image_url) {
        return Err("not a web image".into());
    }
    let (_, bytes) = download_capped(client, image_url, MAX_IMAGE_BYTES).await?;
    let png = tokio::task::spawn_blocking(move || to_png(&bytes))
        .await
        .map_err(|error| error.to_string())??;
    save_screenshot(page_url, data_dir, &png)
}

fn to_png(bytes: &[u8]) -> Result<Vec<u8>, String> {
    let mut reader = image::ImageReader::new(Cursor::new(bytes))
        .with_guessed_format()
        .map_err(|error| error.to_string())?;
    // Refuses images that would decode to an enormous size.
    let mut limits = image::Limits::default();
    limits.max_image_width = Some(8000);
    limits.max_image_height = Some(8000);
    limits.max_alloc = Some(128 * 1024 * 1024);
    reader.limits(limits);

    let picture = reader.decode().map_err(|error| error.to_string())?;
    let mut png = Cursor::new(Vec::new());
    picture
        .thumbnail(1280, 1280)
        .write_to(&mut png, image::ImageFormat::Png)
        .map_err(|error| error.to_string())?;
    Ok(png.into_inner())
}

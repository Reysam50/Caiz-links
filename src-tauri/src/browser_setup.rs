//! One-time download of the Moli engine used for page titles and screenshots.

use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use sha2::{Digest, Sha256};
use tauri::{AppHandle, Emitter, Manager, State};

/// Pinned on purpose: the download is executed, so every file is checked
/// against a known SHA-256. To upgrade, change the version and all hashes.
const VERSION: &str = "v1.1.32";
const RELEASES: &str = "https://github.com/lexmount/moli/releases/download";
const PROGRESS_EVENT: &str = "download-progress";
const BINARY_NAME: &str = if cfg!(windows) { "moli.exe" } else { "moli" };

struct Asset {
    target: &'static str,
    sha256: &'static str,
}

fn asset() -> Option<Asset> {
    let (target, sha256) = match (std::env::consts::OS, std::env::consts::ARCH) {
        ("linux", "x86_64") => (
            "x86_64-unknown-linux-gnu",
            "9f9327ad9214b6846e7a038a7411fbc9a3691388a8c177ae70e15677c19d556e",
        ),
        ("linux", "aarch64") => (
            "aarch64-unknown-linux-gnu",
            "cb0a51db7e1e3e3b44fd6038781bc7aca2e4467489cbe962c4621fb71cc3a2b3",
        ),
        ("macos", "x86_64") => (
            "x86_64-apple-darwin",
            "1e933912b8ed110d528c34ca10728b43655b0d91e30c77fb832ae72a441555e6",
        ),
        ("macos", "aarch64") => (
            "aarch64-apple-darwin",
            "51b31ebe18f98258e221f3c8c62161ff87b5767222dadc8e413aeb748803cd35",
        ),
        ("windows", "x86_64") => (
            "x86_64-pc-windows-msvc",
            "b37dde10353bfb82915f268f65a7ee9abf13bd65e0babd4967b4a07d051fdf5a",
        ),
        ("windows", "aarch64") => (
            "aarch64-pc-windows-msvc",
            "22fd07260ae660e05890c25c9864d362dc0307cb7eb309fcba7018764c63dcea",
        ),
        _ => return None,
    };
    Some(Asset { target, sha256 })
}

#[derive(Default)]
pub struct DownloadState {
    /// Only one download may write to disk at a time.
    lock: tokio::sync::Mutex<()>,
    cancelled: AtomicBool,
}

fn engine_root(app_data_dir: &Path) -> PathBuf {
    app_data_dir.join("browsers").join("moli")
}

pub fn get_browser_path(app_data_dir: &Path) -> PathBuf {
    engine_root(app_data_dir).join(VERSION).join(BINARY_NAME)
}

pub fn check_browser_exists(app_data_dir: &Path) -> bool {
    get_browser_path(app_data_dir).is_file()
}

/// Downloads, verifies, unpacks and test-runs the engine.
pub async fn download_browser_binary(
    app: &AppHandle,
    cancelled: &AtomicBool,
) -> Result<(), String> {
    let data_dir = app.path().app_local_data_dir().map_err(to_string)?;
    if check_browser_exists(&data_dir) {
        return Ok(());
    }
    let asset = asset().ok_or("This computer isn't supported")?;
    let root = engine_root(&data_dir);
    let version_dir = root.join(VERSION);
    fs::create_dir_all(&version_dir).map_err(to_string)?;

    let archive = version_dir.join("download.part");
    // Keeps the extension, which Windows needs in order to run the file.
    let staged = version_dir.join(format!("staged-{BINARY_NAME}"));
    let result = install(
        app,
        cancelled,
        &asset,
        &archive,
        &staged,
        &get_browser_path(&data_dir),
    )
    .await;

    let _ = fs::remove_file(&archive);
    let _ = fs::remove_file(&staged);
    if result.is_ok() {
        remove_old_versions(&root);
        let _ = app.emit(PROGRESS_EVENT, 100u8);
    }
    result
}

async fn install(
    app: &AppHandle,
    cancelled: &AtomicBool,
    asset: &Asset,
    archive: &Path,
    staged: &Path,
    target: &Path,
) -> Result<(), String> {
    let extension = if cfg!(windows) { "zip" } else { "tar.gz" };
    let url = format!("{RELEASES}/{VERSION}/moli-{}.{extension}", asset.target);
    let client = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(15))
        .read_timeout(Duration::from_secs(30))
        .build()
        .map_err(to_string)?;
    let mut response = client
        .get(url)
        .send()
        .await
        .and_then(|response| response.error_for_status())
        .map_err(to_string)?;

    let total = response.content_length().filter(|&bytes| bytes > 0);
    let mut file = fs::File::create(archive).map_err(to_string)?;
    let mut hasher = Sha256::new();
    let mut received = 0u64;
    let mut last_percent = 0u8;
    let _ = app.emit(PROGRESS_EVENT, last_percent);

    while let Some(chunk) = response.chunk().await.map_err(to_string)? {
        if cancelled.load(Ordering::Relaxed) {
            return Err("Download cancelled".into());
        }
        file.write_all(&chunk).map_err(to_string)?;
        hasher.update(&chunk);
        received += chunk.len() as u64;
        if let Some(total) = total {
            // 100 is reserved for "installed and working".
            let percent = (received.saturating_mul(100) / total).min(99) as u8;
            if percent != last_percent {
                last_percent = percent;
                let _ = app.emit(PROGRESS_EVENT, percent);
            }
        }
    }
    drop(file);

    let digest: String = hasher
        .finalize()
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect();
    if digest != asset.sha256 {
        return Err("The downloaded file failed its integrity check".into());
    }

    let (from, to) = (archive.to_path_buf(), staged.to_path_buf());
    tokio::task::spawn_blocking(move || extract_binary(&from, &to))
        .await
        .map_err(to_string)??;
    verify_runs(staged).await?;
    fs::rename(staged, target).map_err(to_string)
}

/// Writes only the engine executable to `target`.
#[cfg(windows)]
fn extract_binary(archive: &Path, target: &Path) -> Result<(), String> {
    let file = fs::File::open(archive).map_err(to_string)?;
    let mut zip = zip::ZipArchive::new(file).map_err(to_string)?;
    for index in 0..zip.len() {
        let mut entry = zip.by_index(index).map_err(to_string)?;
        let is_binary = Path::new(entry.name().map_err(to_string)?.as_ref())
            .file_name()
            .is_some_and(|name| name == BINARY_NAME);
        if is_binary {
            let mut output = fs::File::create(target).map_err(to_string)?;
            io::copy(&mut entry, &mut output).map_err(to_string)?;
            return Ok(());
        }
    }
    Err("The download is missing a required file".into())
}

/// Writes only the engine executable to `target` and marks it executable.
#[cfg(unix)]
fn extract_binary(archive: &Path, target: &Path) -> Result<(), String> {
    use std::os::unix::fs::PermissionsExt;

    let file = fs::File::open(archive).map_err(to_string)?;
    let mut tar = tar::Archive::new(flate2::read::GzDecoder::new(file));
    for entry in tar.entries().map_err(to_string)? {
        let mut entry = entry.map_err(to_string)?;
        let is_binary = entry
            .path()
            .map_err(to_string)?
            .file_name()
            .is_some_and(|name| name == BINARY_NAME);
        if is_binary {
            let mut output = fs::File::create(target).map_err(to_string)?;
            io::copy(&mut entry, &mut output).map_err(to_string)?;
            return fs::set_permissions(target, fs::Permissions::from_mode(0o755))
                .map_err(to_string);
        }
    }
    Err("The download is missing a required file".into())
}

/// Catches missing system libraries now instead of on every saved link.
async fn verify_runs(binary: &Path) -> Result<(), String> {
    let mut command = engine_command(binary);
    command.arg("--version");
    match tokio::time::timeout(Duration::from_secs(30), command.output()).await {
        Ok(Ok(output)) if output.status.success() => Ok(()),
        Ok(Ok(output)) => Err(String::from_utf8_lossy(&output.stderr).into_owned()),
        Ok(Err(error)) => Err(error.to_string()),
        Err(_) => Err("The downloaded feature didn't respond".into()),
    }
}

/// A command that is killed if dropped and never flashes a console window.
pub fn engine_command(binary: &Path) -> tokio::process::Command {
    let mut command = tokio::process::Command::new(binary);
    command
        .kill_on_drop(true)
        .stdin(std::process::Stdio::null());
    #[cfg(windows)]
    command.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    command
}

fn remove_old_versions(root: &Path) {
    let Ok(entries) = fs::read_dir(root) else {
        return;
    };
    for entry in entries.flatten() {
        if entry.file_name() != VERSION {
            let _ = fs::remove_dir_all(entry.path());
        }
    }
}

fn to_string(error: impl std::fmt::Display) -> String {
    error.to_string()
}

#[tauri::command]
pub fn check_browser(app: AppHandle) -> Result<bool, String> {
    let data_dir = app.path().app_local_data_dir().map_err(to_string)?;
    Ok(check_browser_exists(&data_dir))
}

#[tauri::command]
pub async fn download_browser(
    app: AppHandle,
    state: State<'_, DownloadState>,
) -> Result<(), String> {
    state.cancelled.store(false, Ordering::Relaxed);
    let _guard = state.lock.lock().await;
    download_browser_binary(&app, &state.cancelled)
        .await
        .inspect_err(|error| eprintln!("feature download failed: {error}"))
}

#[tauri::command]
pub fn cancel_browser_download(state: State<'_, DownloadState>) {
    state.cancelled.store(true, Ordering::Relaxed);
}

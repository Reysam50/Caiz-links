use std::path::{Component, Path};

use image::ImageFormat;
use sha2::{Digest, Sha256};
use sqlx::{Pool, Sqlite};
use tauri::{AppHandle, Manager};

const MAX_BYTES: usize = 10 * 1024 * 1024;

/// A relative path inside `uploads/`, with no `..` or root components.
pub fn is_upload_path(value: &str) -> bool {
    let path = Path::new(value);
    path.starts_with("uploads")
        && path.file_name().is_some()
        && path.components().all(|part| matches!(part, Component::Normal(_)))
}

/// Writes the image under its content hash and returns the relative path.
#[tauri::command]
pub async fn save_upload_image(app: AppHandle, bytes: Vec<u8>, filename: String) -> Result<String, String> {
    if bytes.len() > MAX_BYTES {
        return Err("Images must be 10 MB or smaller".into());
    }
    // The extension comes from the content, not from the name the file arrived with.
    let extension = match image::guess_format(&bytes) {
        Ok(ImageFormat::Png) => "png",
        Ok(ImageFormat::Jpeg) => "jpg",
        Ok(ImageFormat::Gif) => "gif",
        Ok(ImageFormat::WebP) => "webp",
        _ => return Err(format!("{filename} isn't a PNG, JPEG, GIF or WebP image")),
    };
    let hash: String = Sha256::digest(&bytes).iter().map(|byte| format!("{byte:02x}")).collect();
    let relative = format!("uploads/{hash}.{extension}");

    let data_dir = app.path().app_local_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(data_dir.join("uploads")).map_err(|e| e.to_string())?;
    std::fs::write(data_dir.join(&relative), bytes).map_err(|e| e.to_string())?;
    Ok(relative)
}

/// Deletes an uploaded file once no link points at it. Identical images share one file.
pub async fn remove_if_unused(app: &AppHandle, pool: &Pool<Sqlite>, image: Option<&str>) {
    let Some(relative) = image.filter(|value| is_upload_path(value)) else { return };
    let used: Result<(bool,), _> = sqlx::query_as("SELECT EXISTS(SELECT 1 FROM links WHERE custom_image = $1)")
        .bind(relative).fetch_one(pool).await;
    if !matches!(used, Ok((false,))) {
        return;
    }
    let Ok(data_dir) = app.path().app_local_data_dir() else { return };
    match std::fs::remove_file(data_dir.join(relative)) {
        Err(error) if error.kind() != std::io::ErrorKind::NotFound => {
            eprintln!("couldn't delete upload: {error}");
        }
        _ => {}
    }
}

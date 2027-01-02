use serde::{Deserialize, Serialize};
use sqlx::{Pool, Sqlite};
use tauri::State;
use tauri_plugin_sql::DbInstances;

use crate::{clean, pool, text};

#[derive(Serialize, Deserialize, sqlx::FromRow)]
pub struct Collection {
    pub id: i64,
    pub name: String,
    pub parent_id: Option<i64>,
    pub color: Option<String>,
    pub icon: Option<String>,
    pub sort_order: i64,
    pub created_at: String,
}

#[derive(Serialize, Deserialize, sqlx::FromRow)]
pub struct Tag {
    pub id: i64,
    pub name: String,
    pub color: Option<String>,
    pub created_at: String,
}

pub(crate) async fn all_collections(p: &Pool<Sqlite>) -> Result<Vec<Collection>, String> {
    sqlx::query_as("SELECT * FROM collections ORDER BY sort_order, name").fetch_all(p).await.map_err(text)
}
pub(crate) fn subtree(all: &[Collection], root: i64) -> Vec<i64> {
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
pub async fn get_collections(db: State<'_, DbInstances>) -> Result<Vec<Collection>, String> {
    all_collections(&pool(&db).await?).await
}
#[tauri::command]
pub async fn create_collection(db: State<'_, DbInstances>, name: String, parent_id: Option<i64>, color: Option<String>, icon: Option<String>) -> Result<Collection, String> {
    sqlx::query_as("INSERT INTO collections (name, parent_id, color, icon, created_at) VALUES ($1, $2, $3, $4, strftime('%Y-%m-%dT%H:%M:%fZ','now')) RETURNING *")
        .bind(clean(&name)?).bind(parent_id).bind(color).bind(icon)
        .fetch_one(&pool(&db).await?).await.map_err(text)
}
#[tauri::command]
pub async fn update_collection(db: State<'_, DbInstances>, id: i64, name: String, parent_id: Option<i64>, color: Option<String>, icon: Option<String>) -> Result<Collection, String> {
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
pub async fn delete_collection(db: State<'_, DbInstances>, id: i64) -> Result<(), String> {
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
pub async fn get_tags(db: State<'_, DbInstances>) -> Result<Vec<Tag>, String> {
    sqlx::query_as("SELECT * FROM tags ORDER BY name").fetch_all(&pool(&db).await?).await.map_err(text)
}
#[tauri::command]
pub async fn create_tag(db: State<'_, DbInstances>, name: String, color: Option<String>) -> Result<Tag, String> {
    sqlx::query_as("INSERT INTO tags (name, color, created_at) VALUES ($1, $2, strftime('%Y-%m-%dT%H:%M:%fZ','now')) RETURNING *")
        .bind(clean(&name)?).bind(color).fetch_one(&pool(&db).await?).await.map_err(text)
}
#[tauri::command]
pub async fn update_tag(db: State<'_, DbInstances>, id: i64, name: String, color: Option<String>) -> Result<Tag, String> {
    sqlx::query_as("UPDATE tags SET name = $1, color = $2 WHERE id = $3 RETURNING *")
        .bind(clean(&name)?).bind(color).bind(id).fetch_one(&pool(&db).await?).await.map_err(text)
}
#[tauri::command]
pub async fn delete_tag(db: State<'_, DbInstances>, id: i64) -> Result<(), String> {
    let mut tx = pool(&db).await?.begin().await.map_err(text)?;
    sqlx::query("DELETE FROM link_tags WHERE tag_id = $1").bind(id).execute(&mut *tx).await.map_err(text)?;
    sqlx::query("DELETE FROM tags WHERE id = $1").bind(id).execute(&mut *tx).await.map_err(text)?;
    tx.commit().await.map_err(text)
}
#[tauri::command]
pub async fn get_link_tags(db: State<'_, DbInstances>, link_id: i64) -> Result<Vec<Tag>, String> {
    sqlx::query_as("SELECT t.* FROM tags t JOIN link_tags lt ON lt.tag_id = t.id WHERE lt.link_id = $1 ORDER BY t.name")
        .bind(link_id).fetch_all(&pool(&db).await?).await.map_err(text)
}
#[tauri::command]
pub async fn get_all_link_tags(db: State<'_, DbInstances>) -> Result<Vec<(i64, i64)>, String> {
    sqlx::query_as("SELECT lt.link_id, lt.tag_id FROM link_tags lt JOIN tags t ON t.id = lt.tag_id ORDER BY t.name")
        .fetch_all(&pool(&db).await?).await.map_err(text)
}
#[tauri::command]
pub async fn assign_tags_to_link(db: State<'_, DbInstances>, link_id: i64, tag_ids: Vec<i64>) -> Result<(), String> {
    let mut tx = pool(&db).await?.begin().await.map_err(text)?;
    sqlx::query("DELETE FROM link_tags WHERE link_id = $1").bind(link_id).execute(&mut *tx).await.map_err(text)?;
    for tag in tag_ids {
        sqlx::query("INSERT OR IGNORE INTO link_tags (link_id, tag_id) VALUES ($1, $2)").bind(link_id).bind(tag).execute(&mut *tx).await.map_err(text)?;
    }
    tx.commit().await.map_err(text)
}
/// Replaces the tags on every listed link, in one transaction.
#[tauri::command]
pub async fn batch_assign_tags_to_link(db: State<'_, DbInstances>, ids: Vec<i64>, tag_ids: Vec<i64>) -> Result<(), String> {
    let mut tx = pool(&db).await?.begin().await.map_err(text)?;
    for id in ids {
        sqlx::query("DELETE FROM link_tags WHERE link_id = $1").bind(id).execute(&mut *tx).await.map_err(text)?;
        for tag in &tag_ids {
            // Selecting from `links` skips an id that no longer exists.
            sqlx::query("INSERT OR IGNORE INTO link_tags (link_id, tag_id) SELECT id, $1 FROM links WHERE id = $2")
                .bind(tag).bind(id).execute(&mut *tx).await.map_err(text)?;
        }
    }
    tx.commit().await.map_err(text)
}
#[derive(Serialize, Deserialize, sqlx::FromRow)]
pub struct SmartCollection {
    pub id: i64,
    pub name: String,
    pub rules: String,
    pub created_at: String,
}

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

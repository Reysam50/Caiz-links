import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";





export interface SaveOutcome {
  /** False when the URL was already in the library. */
  saved: boolean;
  /** True when the link was saved without using the screenshot feature. */
  offline: boolean;
}

/** Saves a link through the Rust `save_link` command. */
export function saveLinkToDb(url: string): Promise<SaveOutcome> {
  return invoke<SaveOutcome>("save_link", { url });
}

export interface Stats {
  links: number;
  collections: number;
  tags: number;
  pinned: number;
  archived: number;
  favourites: number;
  visited: number;
}

export function getStatsFromDb(): Promise<Stats> {
  return invoke<Stats>("get_stats");
}

export function recordVisitInDb(id: number): Promise<void> {
  return invoke<void>("record_visit", { id });
}

export interface Link {
  id: number;
  url: string;
  title: string;
  description: string;
  created_at: string;
  /** Relative to AppLocalData; null or empty when there is no screenshot. */
  image_path: string | null;
  favicon: string | null;
  notes: string;
  is_favorite: boolean;
  is_pinned: boolean;
  is_archived: boolean;
  last_visited_at: string | null;
  visited_count: number;
  status: "unchecked" | "working" | "broken" | "redirected";
  last_checked_at: string | null;
  http_status: number | null;
  collection_id: number | null;
  custom_title: string | null;
  custom_description: string | null;
  /** An http(s) URL, or an uploaded file's path relative to AppLocalData. */
  custom_image: string | null;
}

/** Returns all saved links, newest first. */
export function getLinksFromDb(): Promise<Link[]> {
  return invoke<Link[]>("get_links");
}

/** Removes a link and its screenshot file, if it has one. */
export function deleteLinkFromDb(id: number, image_path: string | null): Promise<void> {
  // Tauri maps camelCase keys to the command's snake_case parameters.
  return invoke<void>("delete_link", { id, imagePath: image_path });
}

/** Fetches the title, description and screenshot again. */
export function refreshLinkInDb(id: number, url: string): Promise<Link> {
  return invoke<Link>("refresh_link_metadata", { id, url });
}

export interface Collection { id: number; name: string; parent_id: number | null; color: string | null; icon: string | null; sort_order: number; created_at: string }
export interface Tag { id: number; name: string; color: string | null; created_at: string }
export interface CollectionInput { name: string; parentId: number | null; color: string | null; icon: string | null }

export const getCollectionsFromDb = () => invoke<Collection[]>("get_collections");
export const createCollection = (input: CollectionInput) => invoke<Collection>("create_collection", { ...input });
export const updateCollection = (id: number, input: CollectionInput) => invoke<Collection>("update_collection", { id, ...input });
export const deleteCollection = (id: number) => invoke<void>("delete_collection", { id });
export const getTagsFromDb = () => invoke<Tag[]>("get_tags");
export const createTag = (name: string, color: string | null) => invoke<Tag>("create_tag", { name, color });
export const updateTag = (id: number, name: string, color: string | null) => invoke<Tag>("update_tag", { id, name, color });
export const deleteTag = (id: number) => invoke<void>("delete_tag", { id });
export const getLinkTagsFromDb = (linkId: number) => invoke<Tag[]>("get_link_tags", { linkId });
export const assignTagsToLink = (linkId: number, tagIds: number[]) => invoke<void>("assign_tags_to_link", { linkId, tagIds });
export const moveLinkToCollection = (linkId: number, collectionId: number | null) => invoke<void>("move_link_to_collection", { linkId, collectionId });
export const batchDelete = (ids: number[]) => invoke<void>("batch_delete", { ids });
export const batchToggleFavorite = (ids: number[]) => invoke<void>("batch_toggle_favorite", { ids });
export const batchTogglePinned = (ids: number[]) => invoke<void>("batch_toggle_pinned", { ids });
export const batchToggleArchived = (ids: number[]) => invoke<void>("batch_toggle_archived", { ids });
export const batchMoveToCollection = (ids: number[], collectionId: number | null) =>
  invoke<void>("batch_move_to_collection", { ids, collectionId });
/** Replaces the tags on every listed link. */
export const batchAssignTagsToLink = (ids: number[], tagIds: number[]) =>
  invoke<void>("batch_assign_tags_to_link", { ids, tagIds });
/** All [linkId, tagId] pairs, ordered by tag name. */
export const getAllLinkTagsFromDb = () => invoke<[number, number][]>("get_all_link_tags");

export const updateLink = (id: number, custom_title: string | null, custom_description: string | null, custom_image: string | null, notes: string) =>
  invoke<Link>("update_link", { id, customTitle: custom_title, customDescription: custom_description, customImage: custom_image, notes });
export const toggleFavorite = (id: number) => invoke<boolean>("toggle_favorite", { id });
export const togglePinned = (id: number) => invoke<boolean>("toggle_pinned", { id });
export const toggleArchived = (id: number) => invoke<boolean>("toggle_archived", { id });
export const checkLinkHealth = (id: number, url: string) => invoke<Link>("check_link_health", { id, url });

export type FileFormat = "json" | "csv" | "html";
export interface ImportStats { added: number; skipped: number }
export interface SmartCollection { id: number; name: string; rules: string; created_at: string }
export const exportLinks = (format: "json" | "csv") => invoke<string>("export_links", { format });
export const saveExport = (format: "json" | "csv", content: string) => invoke<string>("save_export", { format, content });
export const importLinks = (format: FileFormat, content: string) => invoke<ImportStats>("import_links", { format, content });
export const getSmartCollections = () => invoke<SmartCollection[]>("get_smart_collections");
export const createSmartCollection = (name: string, rulesJson: string) => invoke<SmartCollection>("create_smart_collection", { name, rulesJson });
export const deleteSmartCollection = (id: number) => invoke<void>("delete_smart_collection", { id });
export interface RestoreStats { added: number; skipped: number }
/** Writes a ZIP backup to a temporary folder and returns its path. */
export const exportBackup = () => invoke<string>("export_backup");
/** Moves a temporary backup to `destination`; null discards it. */
export const finishBackup = (source: string, destination: string | null) =>
  invoke<string | null>("finish_backup", { source, destination });
export const importBackup = (path: string) => invoke<RestoreStats>("import_backup", { path });
export const onClipboardDetected = (handler: (url: string) => void): Promise<UnlistenFn> =>
  listen<string>("clipboard-url-detected", (event) => handler(event.payload));

export const setAutostart = (enabled: boolean) => invoke<void>("set_autostart", { enabled });
export const getAutostart = () => invoke<boolean>("get_autostart");
export const getBrokenLinks = () => invoke<Link[]>("get_broken_links");
export interface Reminder { id: number; link_id: number; remind_at: string; fired: boolean; created_at: string }
export const getReminders = (linkId: number) => invoke<Reminder[]>("get_reminders", { linkId });
export const getUpcomingReminders = () => invoke<Reminder[]>("get_upcoming_reminders");
export const addReminder = (linkId: number, remindAt: string) => invoke<Reminder>("add_reminder", { linkId, remindAt });
export const deleteReminder = (id: number) => invoke<void>("delete_reminder", { id });
export const updateLinkUrl = (id: number, url: string) => invoke<Link>("update_link_url", { id, url });
export const saveUploadImage = (bytes: number[], filename: string) => invoke<string>("save_upload_image", { bytes, filename });
export const updateSmartCollection = (id: number, name: string, rulesJson: string) =>
  invoke<SmartCollection>("update_smart_collection", { id, name, rulesJson });
export const onReminderDue = (handler: (link: Link) => void): Promise<UnlistenFn> =>
  listen<Link>("reminder-due", (event) => handler(event.payload));

export interface UpdateInfo { version: string; notes: string }

export type UpdateStatus =
  | { status: "downloading"; version: string; percent: number | null }
  | { status: "installing"; version: string }
  | { status: "ready"; version: string; installOnRestart: boolean };

export const checkForUpdates = () => invoke<UpdateInfo | null>("check_for_updates");
export const installUpdate = () => invoke<void>("install_update");
export const getUpdateStatus = () => invoke<UpdateStatus | null>("get_update_status");
export const prepareRestart = () => invoke<void>("prepare_restart");
export const restartApp = () => invoke<void>("restart_app");
/** Receives null when a download or install fails. */
export const onUpdateStatus = (handler: (status: UpdateStatus | null) => void): Promise<UnlistenFn> =>
  listen<UpdateStatus | null>("updater-status", (event) => handler(event.payload));
export const onUpdateReady = (handler: (version: string) => void): Promise<UnlistenFn> =>
  listen<string>("update-ready", (event) => handler(event.payload));
export const sendSystemNotification = (title: string, body: string) =>
  invoke<void>("send_notification", { title, body });

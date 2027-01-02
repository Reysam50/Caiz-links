# 🛠️ Caiz-links Developer & Maintenance Guide

This guide documents the architecture, development workflow, release process, and troubleshooting steps for **Caiz-links**. Keep this file updated as the project evolves.

---

## 📦 1. Prerequisites

Ensure you have the following installed on your development machine:

- **Node.js**: v20.x or higher (LTS recommended)
- **Rust**: Latest stable (`rustup update`)
- **OS-Specific Dependencies**:
  - **Linux (Ubuntu/Debian)**: `sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev`
  - **Windows**: WebView2 (usually pre-installed), C++ Build Tools (via Visual Studio Installer).
  - **macOS**: Xcode Command Line Tools (`xcode-select --install`).

---

## 💻 2. Local Development Workflow

### Initial Setup

~~~bash
# Install frontend dependencies
npm install

# Install Rust dependencies (runs automatically on build, but good to know)
cd src-tauri && cargo fetch
~~~

### Running the App

~~~bash
# Start Vite dev server + Tauri dev environment
npm run tauri dev
~~~

### Building Locally

~~~bash
# Build for your current OS (outputs to src-tauri/target/release/bundle/)
npm run tauri build
~~~

---

## 🏗️ 3. Architecture Overview

### Frontend (`/src`)

- **State Management**: Zustand (`orgStore.ts` for data, `uiStore.ts` for UI preferences with `persist` middleware).
- **Optimistic UI**: Toggles (favorite, pin, archive) update the Zustand store immediately, call the Rust command, and revert + toast on failure.
- **Styling**: Tailwind CSS v4 + shadcn/ui primitives. Strict use of semantic tokens (`bg-card`, `text-foreground`).

### Backend (`/src-tauri/src`)

The Rust backend is modularized to prevent `lib.rs` bloat:

- `commands/links.rs`: Link CRUD, health checks, toggles, stats.
- `commands/organize.rs`: Collections, tags, smart collections, and their assignments.
- `commands/backup.rs`: Full ZIP backup/restore logic (handles image extraction, ID remapping, and transaction rollbacks).
- `commands/settings.rs`: Autostart, notifications, desktop prefs.
- `extras.rs`: Clipboard watcher, tray icon, URL normalization (`normalize_url`), and legacy JSON/CSV import/export.
- `polish.rs`: Background tasks (1-hour auto-updater, weekly health checks, restart marker logic).

---

## 🚀 4. Cross-Platform Release Process (GitHub Actions)

We use GitHub Actions to build for Windows, Linux, and macOS simultaneously without needing the hardware.

### Step 1: Configure GitHub Secrets

Go to your repository → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**. Add:

1. `TAURI_SIGNING_PRIVATE_KEY`: The entire contents of your `private.key` file.
2. `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`: The password used when the key was generated (leave blank if none).

### Step 2: Bump Versions

Update the version in **both** files to match (e.g., `1.0.2`):

- `package.json` (`"version": "1.0.2"`)
- `src-tauri/tauri.conf.json` (`"version": "1.0.2"`)

### Step 3: Commit and Tag

~~~bash
git add package.json src-tauri/tauri.conf.json
git commit -m "chore: bump version to 1.0.2"
git tag v1.0.2
git push origin main
git push origin v1.0.2  # CRITICAL: This triggers the GitHub Action
~~~

### Step 4: Monitor the Build

1. Go to the **Actions** tab in your GitHub repository.
2. Click on the running **"Release Caiz Links"** workflow.
3. Wait for all platforms (macOS, Ubuntu, Windows) to show green checkmarks.
4. Go to the **Releases** tab. A **Draft Release** will be created with all `.msi`, `.exe`, `.deb`, `.AppImage`, `.dmg`, `latest.json`, and `.sig` files attached.
5. Review the draft, add release notes, and click **Publish**.

---

## 🔧 5. Troubleshooting

### ❌ "Failed to resolve import @tauri-apps/plugin-..."

**Cause**: `package.json` was updated, but `node_modules` wasn't synced, or Vite cache is stale.
**Fix**:

~~~bash
# Nuclear reset (Linux/macOS)
rm -rf node_modules package-lock.json
npm install
npm run tauri dev
~~~

### ❌ "No actions in the GitHub Actions tab"

**Cause**: The workflow file wasn't committed, or the tag wasn't pushed.
**Fix**:

1. Verify `.github/workflows/release.yml` exists and is committed.
2. Ensure you pushed the tag: `git push origin v1.0.2`.
3. If the tag already exists on an old commit, force-update it:

   ~~~bash
   git tag -f v1.0.2
   git push origin v1.0.2 --force
   ~~~

### ❌ "Release only contains .zip and .sig files, no installers"

**Cause**: The build failed on one or more platforms (e.g., missing Linux dependencies or Rust compilation error), so only partial artifacts were uploaded before the job crashed.
**Fix**: Open the failed GitHub Action job, read the logs, fix the underlying code/dependency issue, bump the version, and trigger a new release.

### ❌ "Database is locked" during ZIP restore

**Cause**: The app is trying to write while another process holds the lock.
**Fix**: The `backup.rs` module already uses `BEGIN IMMEDIATE` to acquire the write lock upfront. If this still happens, ensure no other instance of the app is running.

---

## 🤖 6. AI Coding Workflow Rules ("Anti-Slop")

When working with the external Coding AI, **always** follow this workflow to maintain a clean context window and prevent broken code:

1. **Never ask for full implementation immediately**. Always ask for an **Analysis and Plan** first.
2. **Provide surgical context**. Only zip and upload the files the AI needs to modify, not the entire project.
3. **Enforce strict rules in every prompt**:
   - No placeholders (`// ... rest of code`).
   - No `any` types in TypeScript.
   - Proper Rust `Result<T, E>` error handling (no `.unwrap()`).
   - Use semantic Tailwind tokens (`bg-card`, `text-foreground`).
   - Output **FULL file contents**, not snippets.
4. **Review before applying**. Always paste the AI's output back to the Tech Lead for a line-by-line review before merging it into the codebase.

---

## 🔐 7. Security Notes

- **Never commit `private.key`** to the repository. It is `.gitignore`d for a reason.
- The `private.key` password should be strong. If compromised, generate a new key pair and ship an update signed with the old key to rotate it securely.
- The GitHub Actions workflow uses `GITHUB_TOKEN` with `contents: write` permissions, which is scoped only to the current repository.

---

*Last Updated: January 2025*

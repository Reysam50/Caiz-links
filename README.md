# CaizLink 📎

**The privacy-first, visual bookmark manager for power users.**

CaizLink is a cross-platform desktop application that lets you save, organize, and search your links with zero latency and 100% privacy. Built for those who are tired of slow, cloud-dependent SaaS bookmark managers.

![CaizLink Dashboard](./assets/image1.png)
![CaizLink Dashboard](./assets/image2.png)
![CaizLink Dashboard](./assets/image3.png)
![CaizLink Dashboard](./assets/image4.png)
![CaizLink Dashboard](./assets/image5.png)
![CaizLink Dashboard](./assets/image6.png)
![CaizLink Dashboard](./assets/image7.png)
![CaizLink Dashboard](./assets/image8.png)

## ✨ Key Features

- **🔒 Local-First & Private:** Your database lives on your machine. We never see your data.
- **⚡ Blazing Fast:** Built with Tauri and Rust. Opens instantly, searches in milliseconds.
- **📸 Visual Previews:** Automatically captures screenshots and metadata for every link.
- **🧠 Smart Collections:** Create dynamic folders based on rules (e.g., "All broken links", "Links tagged 'Design'").
- **📝 Markdown Notes:** Write detailed notes for your links with full Markdown support.
- **🔔 Reminders:** Set "Read Later" reminders with native OS notifications.
- **🔗 Drag, Drop & Paste:** Save links by dragging from your browser, dropping files, or just copying a URL to your clipboard.
- **🌐 Offline Capable:** Access your entire library without an internet connection.

## 🛠️ Tech Stack

- **Core:** [Tauri v2](https://tauri.app/) (Rust)
- **Frontend:** React 19, TypeScript, Vite
- **Styling:** Tailwind CSS, shadcn/ui, Framer Motion
- **Database:** SQLite (via `tauri-plugin-sql`)
- **Search:** Fuse.js (Fuzzy search)
- **Rendering:** Moli (Local headless browser for screenshots)

## 📥 Download

Go to the [Releases page](https://github.com/your-username/caiz-links/releases) to download the latest version for your OS:
- **Windows:** `.msi` or `.exe`
- **macOS:** `.dmg`
- **Linux:** `.deb` or `.AppImage`

## 💻 Development

Want to run CaizLink locally or contribute?

### Prerequisites
- Node.js (v18+)
- Rust (latest stable)
- System dependencies for Tauri (See [Tauri Docs](https://tauri.app/v1/guides/getting-started/prerequisites))

### Setup
```bash
# Clone the repo
git clone https://github.com/your-username/caiz-links.git
cd caiz-links

# Install frontend dependencies
npm install

# Run in development mode
npm run tauri dev

# Build for production
npm run tauri build

# CaizLink User Guide 📖

Welcome to CaizLink! This guide will walk you through everything you need to know to master your link library.

## 🚀 Getting Started

### First Launch
When you open CaizLink for the first time, you will see a progress bar saying **"Downloading additional features..."**. 
CaizLink downloads a lightweight, local browser engine (Moli) to your machine. This allows the app to take high-quality screenshots of websites without sending your data to a third-party API. This only happens once!

### The Dashboard
Your home base. Here you can see:
- **Stats:** Total links, collections, tags, and pinned items.
- **Recent Links:** A quick view of what you just saved.
- **Favourites:** Your most important links, always one click away.

---

## ➕ Adding Links

CaizLink gives you four ways to save a link:

1. **Quick Add (Keyboard Shortcut):** Press `Ctrl + K` (or `Cmd + K` on Mac) anywhere in the app to open the Quick Add dialog. Paste a URL and hit Enter.
2. **Drag and Drop:** Simply drag a link or URL from your web browser and drop it anywhere onto the CaizLink window.
3. **Clipboard Detection:** If you copy a URL while CaizLink is running, a notification will pop up asking if you want to save it.
4. **The "+ New Link" Button:** Located at the top of the sidebar.

---

## 📂 Organizing Your Library

### Collections (Folders)
Collections are static folders. You can nest them inside each other to create a hierarchy.
- **Create:** Click the `+` button next to the "Collections" header in the sidebar.
- **Customize:** Choose an icon and a color to make them easy to spot.
- **Move Links:** Hover over a link card and click the **Folder icon** to move it to a collection.

### Smart Collections
Smart Collections are dynamic. They automatically gather links based on rules you set.
- **Example:** Create a Smart Collection with the rule `Status` `is` `Broken` to automatically see all dead links.
- **Create:** Click "Smart Collections" in the sidebar, then use the form to define your rule.

### Tags
Tags are flexible labels. A link can have multiple tags.
- **Add Tags:** Hover over a link card and click the **Tag icon**.
- **Filter:** Click any tag in the sidebar to instantly filter your library.

---

## ✏️ Managing Links

### Editing a Link
Hover over any link card and click the **Pencil icon** to open the Edit Dialog. Here you can:
- **Change the URL:** Update the link address (CaizLink will offer to re-fetch the screenshot).
- **Customize Details:** Override the auto-fetched Title, Description, or Image URL.
- **Upload a Screenshot:** Click "Upload screenshot" to use a local image file instead of the web screenshot.
- **Markdown Notes:** Write detailed notes about *why* you saved the link. Toggle "Notes Preview" to see the rendered Markdown.
- **Set Reminders:** Add multiple "Read Later" dates. CaizLink will send you a native OS notification when the time comes.

### Link Health
CaizLink automatically checks your links every 7 days to see if they are still alive.
- **Green Dot:** Working.
- **Yellow Dot:** Redirected.
- **Red Dot:** Broken.
- **View Broken Links:** Click "Broken Links" in the sidebar to clean up your library.

---

## 🔍 Search and Views

### Fuzzy Search
Use the search bar at the top left. CaizLink uses fuzzy search, meaning if you type "gthub", it will still find "GitHub". It searches titles, URLs, descriptions, tags, and notes.

### View Modes
Toggle between three ways to view your links using the icons in the top right of the Dashboard or Library:
- **Grid View:** Large visual cards with screenshots.
- **List View:** Compact rows with small thumbnails.
- **Compact View:** Minimal text-only list for dense information.

---

## ⚙️ Settings & Desktop Integration

Click the **Settings** gear at the bottom of the sidebar.

- **Minimize to Tray:** When enabled, closing the window just hides it in your system tray (near your clock).
- **Launch on Startup:** Automatically open CaizLink when you turn on your computer.
- **Import/Export:** 
  - **Import:** Drag and drop a `.json`, `.csv`, or browser bookmarks `.html` file to import your old links.
  - **Export:** Download your entire library as JSON or CSV for backup.

---

## ⌨️ Keyboard Shortcuts

| Action | Windows / Linux | macOS |
| :--- | :--- | :--- |
| **Quick Add Link** | `Ctrl + K` | `Cmd + K` |
| **Search** | Click search bar | Click search bar |
| **Open Link** | `Enter` or `Click` | `Enter` or `Click` |

---

*Need help? Found a bug? Please open an issue on our [GitHub Repository](https://github.com/your-username/caiz-links/issues).*
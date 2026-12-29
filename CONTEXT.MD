# Project Context: Caiz-links (Desktop Link Manager)

## 1. Project Overview
Caiz-links is a premium, cross-platform desktop application for managing, categorizing, and searching bookmarks/links. It must feel like a native, high-end macOS/Windows app (think Raycast, Arc Browser, or Notion). It is currently being developed on Ubuntu but must compile and run flawlessly on Windows.

## 2. Tech Stack
- **Core:** Tauri v2 (Rust backend)
- **Frontend:** React 18+, TypeScript, Vite
- **Styling:** Tailwind CSS v4, shadcn/ui (Radix UI primitives)
- **Animations:** Framer Motion (for micro-interactions)
- **Icons:** Lucide React
- **Database:** SQLite (via `@tauri-apps/plugin-sql`)
- **State Management:** Zustand (for global UI state), React Query (for data fetching/caching)

## 3. Core Features (MVP)
- **Link Ingestion:** Paste a URL, and the app automatically fetches metadata (title, description, favicon, OG image).
- **Organization:** Folders, Collections, and Tags.
- **Search:** Instant, fuzzy search across all links, tags, and metadata.
- **Quick Add:** A global shortcut to open a "Quick Add" window from anywhere in the OS.

## 4. Design System & UI/UX Rules (CRITICAL)
*To prevent "AI Slop", the AI must strictly adhere to these design rules:*
- **No Generic Gradients:** Do not use default blue/purple gradients. Use a sophisticated, muted palette (e.g., Zinc/Slate for dark mode, Off-white/Stone for light mode) with a single, vibrant accent color (e.g., Emerald or Indigo).
- **Typography:** Use `Inter` for UI and `JetBrains Mono` for URLs/code. Strict typographic hierarchy.
- **Spacing & Layout:** Use a 4px/8px grid system. Generous whitespace. No cramped UI.
- **Components:** NEVER write custom HTML for buttons, inputs, or modals. ALWAYS use `shadcn/ui` components.
- **Micro-interactions:** Every state change (hover, click, modal open) must have a subtle, 150ms-300ms Framer Motion animation. No abrupt jumps.
- **Empty States:** Never show a blank screen. Always design beautiful, illustrative empty states.

## 5. Architecture & Folder Structure
- `/src-tauri`: Rust backend, database logic, OS-level integrations.
- `/src`: React frontend.
  - `/components`: Reusable UI components (strictly shadcn/ui based).
  - `/features`: Feature-specific logic (e.g., `/features/link-ingestion`, `/features/search`).
  - `/hooks`: Custom React hooks.
  - `/lib`: Utilities, database wrappers, API clients.
  - `/stores`: Zustand stores.
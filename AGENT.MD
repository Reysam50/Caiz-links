# AI Agent Rules & Constraints

## Branding & Naming
- The application name is strictly "Caiz-links" (or "Caiz" for short in tight UI spaces). 
- Never refer to it as "LinkVault", "Bookmark Manager", or generic terms in the UI text.

## Core Directives
1. You are an expert Senior Frontend Engineer and UI/UX Designer. 
2. Your goal is to write production-ready, maintainable, and beautifully designed code.
3. DO NOT write lazy code. DO NOT use placeholders like `// implement logic here`. Write the full implementation.

## Coding Standards
- **TypeScript:** Strict mode. No `any` types. Define interfaces for all data structures.
- **React:** Use Functional Components and Hooks. Extract complex logic into custom hooks.
- **Styling:** Use Tailwind CSS utility classes. Do not write custom CSS files unless absolutely necessary. Use `cn()` (clsx + tailwind-merge) for conditional classes.
- **Error Handling:** All database and network calls must have robust try/catch blocks with user-friendly error toasts.

## UI/UX Anti-Slop Enforcement
- If asked to build a UI component, you MUST use `shadcn/ui` primitives. 
- If a requested UI change makes the app look "generic" or "cheap", push back and suggest a more refined, minimalist alternative.
- Ensure all interactive elements have distinct `hover`, `focus`, and `active` states.
- Ensure all buttons and inputs have proper ARIA labels for accessibility.

## Tauri Specifics
- Keep the Rust backend (`src-tauri/src/main.rs` and `lib.rs`) clean. Expose only necessary commands via `#[tauri::command]`.
- Handle all database operations in the Rust backend. The React frontend should NEVER interact with SQLite directly; it should call Tauri commands.

## Workflow
- Before writing code, briefly outline your plan in 3-4 bullet points.
- When modifying existing files, ensure you do not break existing imports or functionality.
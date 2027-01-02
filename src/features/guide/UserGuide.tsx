import { openUrl } from "@tauri-apps/plugin-opener";
import { toast } from "sonner";
import { BookOpen, Folder, Link2, Search, Settings, Sparkles, Star, MousePointer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useUiStore } from "@/stores/uiStore";

const Section = ({ id, icon: Icon, title, children }: { id: string; icon: React.ElementType; title: string; children: React.ReactNode }) => (
  <section id={id} className="scroll-mt-6 space-y-4">
    <h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight text-foreground">
      <Icon className="size-5 text-primary" aria-hidden="true" />
      {title}
    </h2>
    <div className="space-y-3 text-sm leading-relaxed text-muted-foreground">
      {children}
    </div>
  </section>
);

const Kbd = ({ children }: { children: React.ReactNode }) => (
  <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">{children}</kbd>
);

const NEW_ISSUE_URL = "https://github.com/Reysam50/Caiz-links/issues/new";

const openIssue = async () => {
  try {
    await openUrl(NEW_ISSUE_URL);
  } catch (error) {
    console.error("Failed to open the issue page", error);
    toast.error("Couldn't open the issue page.");
  }
};

export function UserGuide() {
  const setView = useUiStore((s) => s.setView);

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="mb-6 flex items-center justify-between border-b pb-4">
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-foreground">
          <BookOpen className="size-6 text-primary" aria-hidden="true" />
          CaizLink User Guide
        </h1>
        <Button variant="outline" size="sm" onClick={() => setView("dashboard")}>Back to Dashboard</Button>
      </div>

      <div className="mx-auto w-full max-w-3xl space-y-10 pb-12">
        <p className="text-base text-muted-foreground">
          Welcome to CaizLink! This guide will walk you through everything you need to know to master your link library.
        </p>

        <Section id="getting-started" icon={Sparkles} title="Getting Started">
          <p>When you open CaizLink for the first time, you may see a progress bar saying <strong>"Downloading additional features..."</strong>. CaizLink is downloading a lightweight, local browser engine to your machine. This allows the app to take high-quality screenshots of websites without sending your data to a third-party API. This only happens once!</p>
          <p>The <strong>Dashboard</strong> is your home base. Here you can see your total links, collections, tags, and a quick view of your most recent and favourite links.</p>
        </Section>

        <Section id="adding-links" icon={Link2} title="Adding Links">
          <p>CaizLink gives you four ways to save a link:</p>
          <ul className="ml-6 list-disc space-y-2">
            <li><strong>Quick Add (Keyboard Shortcut):</strong> Press <Kbd>Ctrl</Kbd> + <Kbd>K</Kbd> (or <Kbd>Cmd</Kbd> + <Kbd>K</Kbd> on Mac) anywhere in the app to open the Quick Add dialog. Paste a URL and hit Enter.</li>
            <li><strong>Drag and Drop:</strong> Simply drag a link or URL from your web browser and drop it anywhere onto the CaizLink window.</li>
            <li><strong>Clipboard Detection:</strong> If you copy a URL while CaizLink is running, a notification will pop up asking if you want to save it.</li>
            <li><strong>The "+ New Link" Button:</strong> Located at the top of the sidebar.</li>
          </ul>
          <p className="text-xs italic">Note: Saving a link takes a few seconds as CaizLink captures the screenshot and metadata in the background. You can continue using the app while it saves.</p>
        </Section>

        <Section id="organizing" icon={Folder} title="Organizing Your Library">
          <h3 className="font-semibold text-foreground">Collections (Folders)</h3>
          <p>Collections are static folders. You can nest them inside each other to create a hierarchy. Click the <strong>+</strong> button next to the "Collections" header in the sidebar to create one. Hover over a link card and click the <strong>Folder icon</strong> to move it.</p>
          <p className="text-xs italic">Tip: Opening a parent collection shows links from all its sub-collections automatically.</p>
          
          <h3 className="mt-4 font-semibold text-foreground">Smart Collections</h3>
          <p>Smart Collections are dynamic. They automatically gather links based on rules you set. For example, create a Smart Collection with the rule <strong>Status is Broken</strong> to automatically see all dead links.</p>

          <h3 className="mt-4 font-semibold text-foreground">Tags</h3>
          <p>Tags are flexible labels. A link can have multiple tags. Hover over a link card and click the <strong>Tag icon</strong> to assign them. Click any tag in the sidebar to instantly filter your library.</p>
        </Section>

        <Section id="bulk-selection" icon={MousePointer} title="Bulk Selection Mode">
          <p>Need to organize multiple links at once? Use <strong>Bulk Selection Mode</strong> to tag, move, archive, or delete several links in one action.</p>
          
          <h3 className="font-semibold text-foreground">How to Activate</h3>
          <ul className="ml-6 list-disc space-y-1">
            <li><strong>Long Press:</strong> Press and hold any link card for about 1 second. A checkbox will appear and the selection toolbar will slide up from the bottom.</li>
            <li><strong>Keyboard:</strong> Press <Kbd>Escape</Kbd> at any time to exit selection mode.</li>
          </ul>

          <h3 className="mt-4 font-semibold text-foreground">How to Use</h3>
          <ul className="ml-6 list-disc space-y-1">
            <li><strong>Select/Deselect:</strong> Once in selection mode, click any link to toggle its selection. The checkbox appears in the top-left corner.</li>
            <li><strong>Tag:</strong> Click the <strong>Tag</strong> button to apply tags to all selected links. The dialog starts with tags that all selected links already share.</li>
            <li><strong>Move to Collection:</strong> Click <strong>Move to Collection</strong> to relocate all selected links at once.</li>
            <li><strong>Archive/Restore:</strong> Click <strong>Archive</strong> to hide links from your main view. If all selected links are archived, the button changes to <strong>Restore</strong>.</li>
            <li><strong>Delete:</strong> Click <strong>Delete</strong> to permanently remove all selected links. A confirmation dialog will appear.</li>
            <li><strong>Clear Selection:</strong> Click the <strong>X</strong> button on the toolbar, or press <Kbd>Escape</Kbd>, to exit selection mode.</li>
          </ul>

          <p className="text-xs italic">Note: While in selection mode, clicking a link selects it instead of opening it. The action buttons (edit, health check, etc.) are temporarily hidden.</p>
        </Section>

        <Section id="managing" icon={Settings} title="Managing Links">
          <p>Hover over any link card to reveal the action buttons:</p>
          <ul className="ml-6 list-disc space-y-2">
            <li><strong>Edit (Pencil):</strong> Open the Edit Dialog to change the URL, customize details, upload a screenshot, write Markdown notes, or set reminders.</li>
            <li><strong>Health Check (Activity):</strong> Manually check if the link is still working. Shows a green, yellow, or red status.</li>
            <li><strong>Refresh (Circular Arrow):</strong> Re-fetch the screenshot and metadata from the website.</li>
            <li><strong>Copy (Copy Icon):</strong> Copy the link URL to your clipboard instantly.</li>
            <li><strong>Organize (Folder/Tag):</strong> Move to a collection or assign tags.</li>
            <li><strong>Delete (Trash):</strong> Remove the link. You'll have 8 seconds to undo.</li>
          </ul>

          <h3 className="mt-4 font-semibold text-foreground">Edit Dialog Features</h3>
          <ul className="ml-6 list-disc space-y-1">
            <li><strong>Change the URL:</strong> Update the link address (CaizLink will offer to re-fetch the screenshot).</li>
            <li><strong>Customize Details:</strong> Override the auto-fetched Title, Description, or Image URL.</li>
            <li><strong>Upload a Screenshot:</strong> Click "Upload screenshot" to use a local image file instead of the web screenshot.</li>
            <li><strong>Markdown Notes:</strong> Write detailed notes about why you saved the link. Toggle "Notes Preview" to see the rendered Markdown.</li>
            <li><strong>Set Reminders:</strong> Add multiple "Read Later" dates. CaizLink will send you a native OS notification when the time comes.</li>
          </ul>

          <h3 className="mt-4 font-semibold text-foreground">Friendly Error Messages</h3>
          <p>When CaizLink can't refresh a link, you'll see clear, actionable messages instead of technical errors:</p>
          <ul className="ml-6 list-disc space-y-1">
            <li><strong>"The page took too long to load"</strong> - The site is slow or unresponsive. Try again later.</li>
            <li><strong>"The site is blocking automated access"</strong> - The website blocks bots (common with Cloudflare-protected sites).</li>
            <li><strong>"Couldn't reach that site"</strong> - DNS or connection issue. Check the URL.</li>
          </ul>
        </Section>

        <Section id="health" icon={Star} title="Link Health">
          <p>CaizLink automatically checks your links every 7 days to see if they are still alive.</p>
          <ul className="ml-6 list-disc space-y-1">
            <li><strong>Green Dot:</strong> Working.</li>
            <li><strong>Yellow Dot:</strong> Redirected.</li>
            <li><strong>Red Dot:</strong> Broken.</li>
          </ul>
          <p>Click <strong>"Broken Links"</strong> in the sidebar to clean up your library.</p>
        </Section>

        <Section id="search-views" icon={Search} title="Search and Views">
          <p>Use the search bar at the top left. CaizLink uses <strong>fuzzy search</strong>, meaning if you type "gthub", it will still find "GitHub". It searches titles, URLs, descriptions, tags, and notes.</p>
          <p>Toggle between three ways to view your links using the icons in the top right of the Dashboard or Library:</p>
          <ul className="ml-6 list-disc space-y-1">
            <li><strong>Grid View:</strong> Large visual cards with screenshots.</li>
            <li><strong>List View:</strong> Compact rows with small thumbnails.</li>
            <li><strong>Compact View:</strong> Minimal text-only list for dense information.</li>
          </ul>
          <p className="text-xs italic">Your view preference is saved automatically and restored when you reopen the app.</p>
        </Section>

        <Section id="settings" icon={Settings} title="Settings & Desktop Integration">
          <p>Click the <strong>Settings</strong> gear at the bottom of the sidebar.</p>
          <ul className="ml-6 list-disc space-y-2">
            <li><strong>Minimize to Tray:</strong> When enabled, closing the window just hides it in your system tray (near your clock).</li>
            <li><strong>Launch on Startup:</strong> Automatically open CaizLink when you turn on your computer. The app starts hidden in the tray.</li>
            <li><strong>Software Updates:</strong> CaizLink checks for updates every hour. When an update is ready, you'll see a notification offering to restart.</li>
            <li><strong>Import/Export:</strong> 
              <ul className="ml-4 list-disc space-y-1 mt-1">
                <li><strong>Full Backup:</strong> Creates a ZIP file with all your links, collections, tags, smart collections, reminders, and images.</li>
                <li><strong>Restore:</strong> Import a ZIP backup. Existing links are skipped; new ones are added.</li>
                <li><strong>Quick Export:</strong> Export links as JSON or CSV for use in other apps.</li>
                <li><strong>Quick Import:</strong> Drag and drop a <code className="rounded bg-muted px-1">.json</code>, <code className="rounded bg-muted px-1">.csv</code>, or browser bookmarks <code className="rounded bg-muted px-1">.html</code> file.</li>
              </ul>
            </li>
          </ul>
        </Section>

        <div className="rounded-xl border border-border bg-muted/50 p-6 text-center">
          <h3 className="mb-2 text-lg font-semibold text-foreground">Need more help?</h3>
          <p className="mb-4 text-sm text-muted-foreground">Found a bug or have a feature request? Let us know on GitHub.</p>
          <Button variant="outline" onClick={() => void openIssue()} aria-label="Open an Issue on GitHub" className="focus-visible:ring-2 focus-visible:ring-ring">
            Open an Issue
          </Button>
        </div>
      </div>
    </div>
  );
}
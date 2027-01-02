import { openUrl } from "@tauri-apps/plugin-opener";
import { toast } from "sonner";
import { BookOpen, Folder, Link2, Search, Settings, Sparkles, Star } from "lucide-react";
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
          
          <h3 className="mt-4 font-semibold text-foreground">Smart Collections</h3>
          <p>Smart Collections are dynamic. They automatically gather links based on rules you set. For example, create a Smart Collection with the rule <strong>Status is Broken</strong> to automatically see all dead links.</p>

          <h3 className="mt-4 font-semibold text-foreground">Tags</h3>
          <p>Tags are flexible labels. A link can have multiple tags. Hover over a link card and click the <strong>Tag icon</strong> to assign them. Click any tag in the sidebar to instantly filter your library.</p>
        </Section>

        <Section id="managing" icon={Settings} title="Managing Links">
          <p>Hover over any link card and click the <strong>Pencil icon</strong> to open the Edit Dialog. Here you can:</p>
          <ul className="ml-6 list-disc space-y-2">
            <li><strong>Change the URL:</strong> Update the link address (CaizLink will offer to re-fetch the screenshot).</li>
            <li><strong>Customize Details:</strong> Override the auto-fetched Title, Description, or Image URL.</li>
            <li><strong>Upload a Screenshot:</strong> Click "Upload screenshot" to use a local image file instead of the web screenshot.</li>
            <li><strong>Markdown Notes:</strong> Write detailed notes about why you saved the link. Toggle "Notes Preview" to see the rendered Markdown.</li>
            <li><strong>Set Reminders:</strong> Add multiple "Read Later" dates. CaizLink will send you a native OS notification when the time comes.</li>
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
        </Section>

        <Section id="settings" icon={Settings} title="Settings & Desktop Integration">
          <p>Click the <strong>Settings</strong> gear at the bottom of the sidebar.</p>
          <ul className="ml-6 list-disc space-y-2">
            <li><strong>Minimize to Tray:</strong> When enabled, closing the window just hides it in your system tray (near your clock).</li>
            <li><strong>Launch on Startup:</strong> Automatically open CaizLink when you turn on your computer.</li>
            <li><strong>Import/Export:</strong> Drag and drop a <code className="rounded bg-muted px-1">.json</code>, <code className="rounded bg-muted px-1">.csv</code>, or browser bookmarks <code className="rounded bg-muted px-1">.html</code> file to import your old links. You can also export your entire library for backup.</li>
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
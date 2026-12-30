import { openUrl } from "@tauri-apps/plugin-opener";
import Markdown from "react-markdown";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

/** `preview` is for cards: clamped to three lines, with nothing clickable. */
export function Notes({ text, preview = false }: { text: string; preview?: boolean }) {
  return (
    <div
      className={cn(
        "break-words",
        preview
          ? "line-clamp-3 text-xs text-muted-foreground [&_*]:inline"
          : "space-y-2 [&_a]:text-primary [&_a]:underline [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_h1]:text-lg [&_h1]:font-semibold [&_h2]:font-semibold [&_ol]:list-decimal [&_ol]:pl-5 [&_pre]:overflow-x-auto [&_ul]:list-disc [&_ul]:pl-5",
      )}
    >
      <Markdown
        disallowedElements={["img"]}
        components={{
          a: ({ href, children }) =>
            preview ? <span>{children}</span> : (
              <a
                href={href}
                className="focus-visible:ring-2 focus-visible:ring-ring"
                onClick={(event) => {
                  event.preventDefault();
                  if (href) openUrl(href).catch(() => toast.error("Couldn't open the link."));
                }}
              >
                {children}
              </a>
            ),
        }}
      >
        {text}
      </Markdown>
    </div>
  );
}

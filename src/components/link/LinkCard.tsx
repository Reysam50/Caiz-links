import { convertFileSrc } from "@tauri-apps/api/core";
import { appLocalDataDir, join } from "@tauri-apps/api/path";
import { openUrl } from "@tauri-apps/plugin-opener";
import { motion, useReducedMotion } from "framer-motion";
import { ExternalLink, Link2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import type { Link } from "@/lib/db";

interface LinkCardProps {
  link: Link;
}

export function LinkCard({ link }: LinkCardProps) {
  const reduceMotion = useReducedMotion();
  const title = link.title || link.url;

  const [imageSrc, setImageSrc] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setImageSrc(null);
    const path = link.image_path;
    if (!path) return;
    void (async () => {
      try {
        const src = convertFileSrc(await join(await appLocalDataDir(), path));
        if (!cancelled) setImageSrc(src);
      } catch (error) {
        console.error("Failed to resolve screenshot path", error);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [link.image_path]);

  const handleOpen = async () => {
    try {
      await openUrl(link.url);
    } catch (error) {
      console.error("Failed to open link", error);
      toast.error("Couldn't open the link in your browser.");
    }
  };

  return (
    <motion.li
      initial={reduceMotion ? false : { opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, ease: "easeOut" }}
      className="flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card text-card-foreground transition-colors duration-200 focus-within:bg-muted/50 hover:bg-muted/50"
    >
      <div className="flex aspect-video items-center justify-center border-b bg-gradient-to-br from-muted to-card">
        {imageSrc ? (
          <img
            src={imageSrc}
            alt=""
            loading="lazy"
            onError={() => setImageSrc(null)}
            className="h-full w-full object-cover object-top"
          />
        ) : (
          <Link2 className="size-6 text-muted-foreground" aria-hidden="true" />
        )}
      </div>
      <div className="flex items-start gap-3 p-4">
      <div className="min-w-0 flex-1 space-y-1">
        <h2 className="truncate text-sm font-bold">{title}</h2>
        <p className="truncate font-mono text-xs text-muted-foreground" title={link.url}>
          {link.url}
        </p>
        {link.description && (
          <p className="line-clamp-2 text-sm text-muted-foreground">{link.description}</p>
        )}
      </div>
      <Button
        variant="ghost"
        size="icon"
        onClick={handleOpen}
        aria-label={`Open ${title} in your browser`}
      >
        <ExternalLink className="size-4" aria-hidden="true" />
      </Button>
      </div>
    </motion.li>
  );
}

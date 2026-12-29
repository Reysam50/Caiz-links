import { openUrl } from "@tauri-apps/plugin-opener";
import { motion, useReducedMotion } from "framer-motion";
import { ExternalLink } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import type { Link } from "@/lib/db";

interface LinkCardProps {
  link: Link;
}

export function LinkCard({ link }: LinkCardProps) {
  const reduceMotion = useReducedMotion();
  const title = link.title || link.url;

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
      className="flex min-w-0 items-start gap-3 rounded-xl border bg-card p-4 text-card-foreground transition-colors duration-200 focus-within:bg-muted/50 hover:bg-muted/50"
    >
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
    </motion.li>
  );
}

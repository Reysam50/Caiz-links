import { useEffect, useState } from "react";
import { useLinkImage } from "@/hooks/use-link-image";
import type { Link } from "@/lib/db";

export const displayTitle = (link: Link) => link.custom_title || link.title || link.url;
export const displayDescription = (link: Link) => link.custom_description || link.description;

/** The custom image if it loads, otherwise the screenshot. */
export function useDisplayImage(link: Link) {
  const [screenshot, setScreenshot] = useLinkImage(link.image_path);
  const [failed, setFailed] = useState<string | null>(null);

  // Reset failed state when custom_image changes so users can retry.
  useEffect(() => {
    setFailed(null);
  }, [link.custom_image]);

  const custom = link.custom_image !== failed ? link.custom_image : null;
  const onError = () => (custom ? setFailed(custom) : setScreenshot(null));
  return [custom || screenshot, onError] as const;
}
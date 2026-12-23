import { useEffect } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Download, ExternalLink, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiUrl } from "@/lib/api";
import { canPreviewMime, type DriveFileItem } from "@/lib/drive/types";

/** Media viewer: a light panel over a dark overlay. */
export function FilePreviewModal({
  file,
  onClose,
}: {
  file: DriveFileItem | null;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!file) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [file, onClose]);

  if (!file || typeof document === "undefined") return null;

  const previewUrl = `${apiUrl(file.url)}${file.url.includes("?") ? "&" : "?"}inline=1`;
  const mime = file.mimeType;

  return createPortal(
    <AnimatePresence>
      {file ? (
        <motion.div
          key={file.id}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[200] flex items-center justify-center bg-black/80 p-4"
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label={`Preview ${file.originalName}`}
        >
          <motion.div
            initial={{ scale: 0.96, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.96, opacity: 0 }}
            className="flex h-[min(90vh,820px)] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-hop-ink/10 bg-hop-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-hop-ink/10 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-hop-ink">{file.originalName}</p>
                <p className="text-xs text-hop-slate">{file.fullName ?? "Team upload"}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {file.webViewLink ? (
                  <a href={file.webViewLink} target="_blank" rel="noreferrer">
                    <Button size="sm" variant="outline" className="gap-1.5">
                      <ExternalLink className="h-3.5 w-3.5" />
                      Drive
                    </Button>
                  </a>
                ) : null}
                <a href={apiUrl(file.url)} download={file.originalName}>
                  <Button size="sm" variant="outline" className="gap-1.5">
                    <Download className="h-3.5 w-3.5" />
                    Download
                  </Button>
                </a>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg p-2 text-hop-slate transition-colors hover:bg-hop-paper hover:text-hop-ink"
                  aria-label="Close preview"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-hop-paper p-4">
              {mime.startsWith("image/") ? (
                <img
                  src={previewUrl}
                  alt={file.originalName}
                  className="mx-auto max-h-full max-w-full object-contain"
                  style={{ maxHeight: "calc(min(90vh, 820px) - 4.5rem)" }}
                />
              ) : mime.startsWith("video/") ? (
                <video
                  src={previewUrl}
                  controls
                  className="max-h-full max-w-full rounded-lg"
                  style={{ maxHeight: "calc(min(90vh, 820px) - 4.5rem)" }}
                />
              ) : mime === "application/pdf" || canPreviewMime(mime) ? (
                <iframe
                  title={file.originalName}
                  src={previewUrl}
                  className="h-full min-h-[50vh] w-full rounded-lg bg-hop-white"
                />
              ) : (
                <p className="text-sm text-hop-slate">Preview not available for this file type.</p>
              )}
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}

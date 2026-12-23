import {
  Archive,
  Download,
  ExternalLink,
  FileText,
  Film,
  Folder,
  Image as ImageIcon,
  Paperclip,
  Trash2,
} from "lucide-react";
import { apiUrl } from "@/lib/api";
import {
  fileExtension,
  fileKindFromMime,
  formatFileSize,
  type FileKind,
  type LibraryFile,
  type LibraryFolder,
} from "@/lib/files/types";
import { cn } from "@/lib/utils";

export const FILE_FILTER_TABS: { key: FileKind; label: string }[] = [
  { key: "all", label: "All" },
  { key: "images", label: "Images" },
  { key: "videos", label: "Videos" },
  { key: "docs", label: "Docs" },
];

/** Neutral chips: media in forest-mint, everything else in paper. */
export function FileTypeIcon({ file, className }: { file: LibraryFile; className?: string }) {
  const kind = fileKindFromMime(file.mimeType);
  const Icon =
    kind === "image"
      ? ImageIcon
      : kind === "video"
        ? Film
        : kind === "doc"
          ? FileText
          : kind === "archive"
            ? Archive
            : Paperclip;
  const tint = kind === "image" || kind === "video" ? "bg-hop-mint/30 text-hop-forest" : "bg-hop-paper text-hop-slate";

  return (
    <div className={cn("flex h-12 w-12 shrink-0 items-center justify-center rounded-xl", tint, className)}>
      <Icon className="h-6 w-6" aria-hidden />
    </div>
  );
}

export function FolderCard({ folder, onClick }: { folder: LibraryFolder; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex h-full w-full flex-col items-start rounded-xl border border-hop-ink/10 bg-hop-white p-4 text-left transition-colors hover:border-hop-forest/25 hover:bg-hop-paper"
    >
      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-hop-paper text-hop-slate transition-colors group-hover:bg-hop-mint/30 group-hover:text-hop-forest">
        <Folder className="h-5 w-5" aria-hidden />
      </div>
      <p className="mt-3 line-clamp-1 text-sm font-semibold text-hop-ink">{folder.name}</p>
      {folder.clientName ? (
        <p className="mt-0.5 line-clamp-1 text-xs text-hop-slate">{folder.clientName}</p>
      ) : null}
      <p className="mt-2 text-xs text-hop-slate">
        {folder.fileCount} file{folder.fileCount === 1 ? "" : "s"}
      </p>
    </button>
  );
}

/**
 * The one file card used by the Files library, project files and the task Files tab.
 * Optional handlers add preview / open-source / delete without a different card design.
 */
export function FileCard({
  file,
  onPreview,
  onOpenSource,
  onDelete,
}: {
  file: LibraryFile;
  onPreview?: () => void;
  onOpenSource?: () => void;
  onDelete?: () => void;
}) {
  const ext = fileExtension(file.originalName);
  const kind = fileKindFromMime(file.mimeType);
  const href = apiUrl(file.url);
  const thumb = kind === "image" ? file.thumbnailUrl : null;

  const head = (
    <>
      <div className="flex items-start justify-between gap-2">
        {thumb ? (
          <img src={thumb} alt="" loading="lazy" className="h-12 w-12 shrink-0 rounded-xl object-cover" />
        ) : (
          <FileTypeIcon file={file} />
        )}
        <span className="rounded-md border border-hop-ink/12 px-1.5 py-0.5 text-xs font-medium text-hop-slate">
          {ext}
        </span>
      </div>
      <p className="mt-3 line-clamp-2 text-sm font-medium text-hop-ink" title={file.originalName}>
        {file.originalName}
      </p>
      <p className="mt-1 text-xs text-hop-slate">
        {formatFileSize(file.sizeBytes)}
        {file.uploadedByName ? ` · ${file.uploadedByName}` : ""}
      </p>
      {file.taskTitle ? (
        <p className="mt-2 line-clamp-1 text-xs text-hop-forest">Task · {file.taskTitle}</p>
      ) : file.source === "library" || file.projectName === "General" ? (
        <p className="mt-2 line-clamp-1 text-xs text-hop-slate">General</p>
      ) : file.projectName ? (
        <p className="mt-2 line-clamp-1 text-xs text-hop-slate">Project · {file.projectName}</p>
      ) : null}
    </>
  );

  return (
    <article className="flex flex-col rounded-xl border border-hop-ink/10 bg-hop-white p-4 transition-colors hover:border-hop-forest/25">
      {onPreview ? (
        <button
          type="button"
          onClick={onPreview}
          aria-label={`Preview ${file.originalName}`}
          className="block w-full rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-hop-forest/40"
        >
          {head}
        </button>
      ) : (
        <div>{head}</div>
      )}
      <div className="mt-4 flex items-center gap-2">
        <a
          href={href}
          download={file.originalName}
          className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border border-hop-ink/15 bg-hop-white text-xs font-medium text-hop-ink transition-colors hover:bg-hop-paper"
        >
          <Download className="h-3.5 w-3.5" aria-hidden />
          Download
        </a>
        {file.externalUrl ? (
          <a
            href={file.externalUrl}
            target="_blank"
            rel="noreferrer"
            aria-label={`Open ${file.originalName} in Drive`}
            title="Open in Drive"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-hop-ink/15 bg-hop-white text-hop-slate transition-colors hover:bg-hop-paper hover:text-hop-forest"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden />
          </a>
        ) : null}
        {onOpenSource ? (
          <button
            type="button"
            onClick={onOpenSource}
            aria-label={file.taskId ? "Open task" : "Open project"}
            title={file.taskId ? "Open task" : "Open project"}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-hop-ink/15 bg-hop-white text-hop-slate transition-colors hover:bg-hop-paper hover:text-hop-forest"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden />
          </button>
        ) : null}
        {onDelete ? (
          <button
            type="button"
            onClick={onDelete}
            aria-label={`Delete ${file.originalName}`}
            title="Delete"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-hop-ink/15 bg-hop-white text-hop-slate transition-colors hover:bg-rose-50 hover:text-rose-700"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden />
          </button>
        ) : null}
      </div>
    </article>
  );
}

import type { DriveFileItem } from "@/lib/drive/types";

export type FileKind = "all" | "images" | "videos" | "docs";

export type LibraryFile = {
  id: string;
  source: "task" | "project" | "library";
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  url: string;
  createdAt: string;
  uploadedByName: string | null;
  taskId: string | null;
  taskTitle: string | null;
  projectId: string | null;
  projectName: string | null;
  clientName: string | null;
  /** Optional image thumbnail (Drive files). */
  thumbnailUrl?: string | null;
  /** Optional link to open the file in Google Drive. */
  externalUrl?: string | null;
};

export type LibraryFolder = {
  id: string;
  name: string;
  clientName: string | null;
  fileCount: number;
};

export type FilesLibraryPayload = {
  folders: LibraryFolder[];
  /** Task folders inside the requested project folder. */
  taskFolders?: LibraryFolder[];
  files: LibraryFile[];
  total: number;
};

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

export function fileKindFromMime(mime: string): "image" | "video" | "doc" | "archive" | "other" {
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  if (
    mime.includes("pdf") ||
    mime.includes("document") ||
    mime.includes("word") ||
    mime.includes("sheet") ||
    mime.startsWith("text/")
  ) {
    return "doc";
  }
  if (mime.includes("zip") || mime.includes("compressed")) return "archive";
  return "other";
}

/** Lower-case extension for display ("pdf"); "file" when there is none. */
export function fileExtension(name: string): string {
  const parts = name.split(".");
  return parts.length > 1 ? (parts.pop()?.toLowerCase() ?? "file") : "file";
}

/** Adapt a Drive task file to the card shape used by the Files library. */
export function driveToLibraryFile(file: DriveFileItem): LibraryFile {
  return {
    id: file.id,
    source: "task",
    originalName: file.originalName ?? file.fileName ?? "File",
    mimeType: file.mimeType,
    sizeBytes: file.sizeBytes,
    url: file.url,
    createdAt: String(file.createdAt),
    uploadedByName: file.fullName ?? null,
    taskId: file.taskId ?? null,
    taskTitle: null,
    projectId: file.projectId ?? null,
    projectName: null,
    clientName: null,
    thumbnailUrl: file.thumbnailLink ?? null,
    externalUrl: file.webViewLink ?? null,
  };
}

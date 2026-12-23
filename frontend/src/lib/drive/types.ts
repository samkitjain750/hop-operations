export type DriveFileItem = {
  id: string;
  projectId?: string | null;
  taskId?: string | null;
  userId?: string;
  fileName: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  url: string;
  webViewLink?: string | null;
  downloadLink?: string | null;
  thumbnailLink?: string | null;
  googleFileId?: string;
  isDrive?: boolean;
  fullName?: string | null;
  createdAt: string | Date;
};

export function canPreviewMime(mimeType: string) {
  return (
    mimeType.startsWith("image/") ||
    mimeType.startsWith("video/") ||
    mimeType === "application/pdf" ||
    mimeType.includes("document") ||
    mimeType.includes("spreadsheet") ||
    mimeType.includes("presentation")
  );
}

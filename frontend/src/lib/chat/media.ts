import { apiUrl } from "@/lib/api";

export type ChatAttachment = {
  id: string;
  fileName: string;
  storagePath: string;
  mimeType: string;
  sizeBytes?: number;
  googleFileId?: string | null;
  fileUrl?: string | null;
};

export function chatAttachmentUrl(attachment: ChatAttachment | string) {
  if (typeof attachment === "object") {
    if (attachment.fileUrl) return attachment.fileUrl;
    if (attachment.googleFileId) {
      return `https://drive.google.com/file/d/${attachment.googleFileId}/view`;
    }
    return apiUrl(`/uploads/chat/${attachment.storagePath}`);
  }
  return apiUrl(`/uploads/chat/${attachment}`);
}

export function formatFileSize(bytes?: number) {
  if (bytes == null || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function attachmentKind(mimeType: string, messageType?: string): "image" | "gif" | "video" | "audio" | "pdf" | "file" {
  if (messageType === "VOICE" || mimeType.startsWith("audio/")) return "audio";
  if (mimeType === "image/gif") return "gif";
  if (mimeType.startsWith("image/")) return "image";
  if (mimeType.startsWith("video/")) return "video";
  if (mimeType === "application/pdf") return "pdf";
  return "file";
}

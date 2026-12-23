import { create } from "zustand";
import { apiJson } from "@/lib/api";
import type { DriveFileItem } from "@/lib/drive/types";
import { toast } from "sonner";

type DriveState = {
  enabled: boolean | null;
  uploadReady: boolean | null;
  uploadIssue: string | null;
  oauthConfigured: boolean | null;
  oauthConnected: boolean | null;
  needsOAuthConnect: boolean | null;
  loading: boolean;
  uploading: boolean;
  files: DriveFileItem[];
  folderUrl: string | null;
  previewFile: DriveFileItem | null;
  setPreviewFile: (file: DriveFileItem | null) => void;
  checkStatus: () => Promise<boolean>;
  browseTask: (taskId: string) => Promise<void>;
  uploadTaskFiles: (taskId: string, files: File[]) => Promise<void>;
  deleteFile: (fileId: string, ctx?: { taskId?: string }) => Promise<boolean>;
};

export const useDriveStore = create<DriveState>((set, get) => ({
  enabled: null,
  uploadReady: null,
  uploadIssue: null,
  oauthConfigured: null,
  oauthConnected: null,
  needsOAuthConnect: null,
  loading: false,
  uploading: false,
  files: [],
  folderUrl: null,
  previewFile: null,

  setPreviewFile: (previewFile) => set({ previewFile }),

  async checkStatus() {
    const { body } = await apiJson<{
      enabled: boolean;
      uploadReady?: boolean;
      uploadIssue?: string | null;
      oauthConfigured?: boolean;
      oauthConnected?: boolean;
      needsOAuthConnect?: boolean;
    }>("/api/drive/status");
    const enabled = Boolean(body.data?.enabled);
    const uploadReady = Boolean(body.data?.uploadReady);
    set({
      enabled,
      uploadReady,
      uploadIssue: body.data?.uploadIssue ?? null,
      oauthConfigured: body.data?.oauthConfigured ?? null,
      oauthConnected: body.data?.oauthConnected ?? null,
      needsOAuthConnect: body.data?.needsOAuthConnect ?? null,
    });
    return enabled && uploadReady;
  },

  async browseTask(taskId) {
    set({ loading: true });
    const { body } = await apiJson<{ files: DriveFileItem[]; folderId: string | null; folderUrl: string | null }>(
      `/api/drive/tasks/${taskId}`,
    );
    const files = (body.data?.files ?? []).map((f) => ({
      ...f,
      originalName: f.originalName ?? f.fileName,
      createdAt: f.createdAt,
    }));
    set({ files, folderUrl: body.data?.folderUrl ?? null, loading: false });
  },

  async uploadTaskFiles(taskId, files) {
    set({ uploading: true });
    const form = new FormData();
    files.forEach((f) => form.append("files", f));
    const { body, ok } = await apiJson<{ files?: unknown[] }>(
      `/api/drive/tasks/${taskId}/upload`,
      { method: "POST", body: form, credentials: "include" },
    );
    set({ uploading: false });
    if (ok) toast.success("Files uploaded to Google Drive");
    else toast.error(body.message ?? "Upload failed");
    await get().browseTask(taskId);
  },

  async deleteFile(fileId, ctx) {
    const { body, ok } = await apiJson<{ deleted?: boolean }>(`/api/drive/files/${fileId}`, {
      method: "DELETE",
      credentials: "include",
    });
    if (ok) {
      toast.success("File deleted");
      if (ctx?.taskId) await get().browseTask(ctx.taskId);
      return true;
    }
    toast.error(body.message ?? "Failed to delete file");
    return false;
  },
}));

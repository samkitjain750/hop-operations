import { useEffect, useMemo, useState, type DragEvent } from "react";
import { ExternalLink, Search, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ConfirmDeleteDialog } from "@/components/shared/confirm-delete-dialog";
import { FileLibrary } from "@/components/files/file-library";
import { FilePreviewModal } from "@/components/drive/file-preview-modal";
import { EmptyPanel } from "@/components/workspace/list-states";
import { useDriveStore } from "@/lib/state/drive-store";
import type { DriveFileItem } from "@/lib/drive/types";
import { driveToLibraryFile } from "@/lib/files/types";
import { apiUrl } from "@/lib/api";
import { cn } from "@/lib/utils";

type DriveExplorerProps = {
  taskId: string;
  canUpload?: boolean;
  legacyFiles?: DriveFileItem[];
  onRefresh?: () => void;
  onUploadLegacy?: (files: File[]) => Promise<void>;
};

/** Task Files tab: one Upload button, one dropzone, the same file cards as the Files library. */
export function DriveExplorer({
  taskId,
  canUpload = true,
  legacyFiles = [],
  onRefresh,
  onUploadLegacy,
}: DriveExplorerProps) {
  const drive = useDriveStore();
  const [search, setSearch] = useState("");
  const [dragging, setDragging] = useState(false);
  const [fileToDelete, setFileToDelete] = useState<DriveFileItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    void drive.checkStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!drive.enabled) return;
    void drive.browseTask(taskId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drive.enabled, taskId]);

  const canUseDriveUpload = Boolean(canUpload && drive.enabled && drive.uploadReady);
  const canUseLegacyUpload = Boolean(canUpload && onUploadLegacy && !canUseDriveUpload);
  const showUpload = canUseDriveUpload || canUseLegacyUpload;

  const files = useMemo(() => {
    const useDriveFiles = Boolean(drive.enabled && drive.uploadReady && drive.files.length > 0);
    const source: DriveFileItem[] = useDriveFiles
      ? drive.files
      : legacyFiles.map((f) => ({
          ...f,
          originalName: f.originalName ?? (f as { fileName?: string }).fileName ?? "File",
        }));
    const q = search.trim().toLowerCase();
    const filtered = q ? source.filter((f) => f.originalName.toLowerCase().includes(q)) : source;
    return [...filtered].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [drive.enabled, drive.uploadReady, drive.files, legacyFiles, search]);

  const byId = useMemo(() => new Map(files.map((f) => [f.id, f])), [files]);
  const libraryFiles = useMemo(() => files.map(driveToLibraryFile), [files]);

  async function handleUpload(list: File[]) {
    if (!list.length || !showUpload) return;
    if (canUseDriveUpload) await drive.uploadTaskFiles(taskId, list);
    else if (onUploadLegacy) await onUploadLegacy(list);
    onRefresh?.();
  }

  async function confirmDelete() {
    if (!fileToDelete) return;
    setDeleting(true);
    try {
      const deleted = await drive.deleteFile(fileToDelete.id, { taskId });
      if (deleted) {
        setFileToDelete(null);
        onRefresh?.();
      }
    } finally {
      setDeleting(false);
    }
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    if (!showUpload) return;
    e.preventDefault();
    setDragging(false);
    void handleUpload([...e.dataTransfer.files]);
  }

  return (
    <div
      className={cn(
        "space-y-4 rounded-xl border border-dashed p-3 transition-colors",
        dragging ? "border-hop-forest bg-hop-mint/15" : "border-transparent",
      )}
      onDragOver={(e) => {
        if (!showUpload) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={onDrop}
    >
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[180px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-hop-slate" aria-hidden />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search files…"
            aria-label="Search files"
            className="pl-9"
          />
        </div>
        {drive.folderUrl ? (
          <a href={drive.folderUrl} target="_blank" rel="noreferrer">
            <Button size="sm" variant="outline" className="gap-1.5">
              <ExternalLink className="h-3.5 w-3.5" />
              Open in Drive
            </Button>
          </a>
        ) : null}
        {showUpload ? (
          <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md bg-hop-forest px-2.5 text-[0.8rem] font-medium text-white transition-colors focus-within:ring-2 focus-within:ring-hop-forest/40 hover:bg-hop-forest/90 has-disabled:cursor-not-allowed has-disabled:opacity-50">
            <Upload className="h-3.5 w-3.5" aria-hidden />
            {drive.uploading ? "Uploading…" : "Upload"}
            <input
              type="file"
              multiple
              className="sr-only"
              disabled={drive.uploading}
              onChange={(e) => {
                void handleUpload([...(e.target.files ?? [])]);
                e.target.value = "";
              }}
            />
          </label>
        ) : null}
      </div>

      {drive.needsOAuthConnect ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hop-press/30 bg-hop-press/10 px-4 py-3">
          <p className="text-sm text-[#9a4a12]">Connect Google Drive to upload files.</p>
          <a
            href={apiUrl("/api/drive/oauth/connect")}
            className="inline-flex items-center rounded-lg bg-hop-forest px-3 py-1.5 text-xs font-medium text-white hover:bg-hop-forest/90"
          >
            Connect
          </a>
        </div>
      ) : drive.enabled && !drive.uploadReady && drive.uploadIssue ? (
        <div className="rounded-xl border border-hop-press/30 bg-hop-press/10 px-4 py-3 text-sm text-[#9a4a12]">
          {drive.uploadIssue}
        </div>
      ) : null}

      <FileLibrary
        loading={drive.loading && files.length === 0}
        files={libraryFiles}
        empty={
          <EmptyPanel
            icon={<Upload />}
            title={search.trim() ? "No files match your search" : "No files yet"}
            description={
              search.trim()
                ? "Try a different name."
                : showUpload
                  ? "Drop files here or use Upload."
                  : "Files added to this task will appear here."
            }
          />
        }
        onPreviewFile={(file) => {
          const original = byId.get(file.id);
          if (original) drive.setPreviewFile(original);
        }}
        onDeleteFile={canUpload ? (file) => setFileToDelete(byId.get(file.id) ?? null) : undefined}
      />

      <FilePreviewModal file={drive.previewFile} onClose={() => drive.setPreviewFile(null)} />

      <ConfirmDeleteDialog
        open={fileToDelete != null}
        onOpenChange={(open) => !open && !deleting && setFileToDelete(null)}
        title="Delete file?"
        description={fileToDelete ? `"${fileToDelete.originalName}" will be removed permanently.` : ""}
        confirming={deleting}
        onConfirm={confirmDelete}
      />
    </div>
  );
}

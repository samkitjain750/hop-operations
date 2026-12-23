import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Search, Upload } from "lucide-react";
import { apiJson } from "@/lib/api";
import type { FileKind, FilesLibraryPayload, LibraryFile, LibraryFolder } from "@/lib/files/types";
import { PageHeader, PageShell } from "@/components/layout/page-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FILE_FILTER_TABS } from "@/components/files/library-cards";
import { FileLibrary } from "@/components/files/file-library";
import { UploadToTaskDialog } from "@/components/files/upload-to-task-dialog";
import { FilterTabs } from "@/components/workspace/filter-tabs";

export default function FilesFolderPage() {
  const navigate = useNavigate();
  const { folderId: rawFolderId, taskId: rawTaskId } = useParams<{ folderId: string; taskId?: string }>();
  const folderId = rawFolderId ? decodeURIComponent(rawFolderId) : "all";
  const taskId = rawTaskId ? decodeURIComponent(rawTaskId) : null;

  const [loading, setLoading] = useState(true);
  const [folders, setFolders] = useState<LibraryFolder[]>([]);
  const [taskFolders, setTaskFolders] = useState<LibraryFolder[]>([]);
  const [files, setFiles] = useState<LibraryFile[]>([]);
  const [kind, setKind] = useState<FileKind>("all");
  const [search, setSearch] = useState("");
  const [uploadOpen, setUploadOpen] = useState(false);

  const loadLibrary = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ type: kind });
      if (folderId !== "all") params.set("folder", folderId);
      if (search.trim()) params.set("q", search.trim());
      if (taskId) params.set("task", taskId);
      else if (folderId !== "all" && kind === "all" && !search.trim()) params.set("view", "folder");
      const { ok, body } = await apiJson<FilesLibraryPayload>(`/api/files?${params}`, {
        credentials: "include",
        cache: "no-store",
      });
      if (ok && body.data) {
        setFolders(body.data.folders);
        setTaskFolders(body.data.taskFolders ?? []);
        setFiles(body.data.files);
      }
    } finally {
      setLoading(false);
    }
  }, [folderId, taskId, kind, search]);

  useEffect(() => {
    void loadLibrary();
  }, [loadLibrary]);

  const projectName =
    folderId === "all"
      ? "All files"
      : folders.find((f) => f.id === folderId)?.name ?? "Folder";
  const taskName = taskId ? (files.find((f) => f.taskTitle)?.taskTitle ?? "Task") : null;
  const folderName = taskName ?? projectName;
  const showingFolderView = !taskId && folderId !== "all" && kind === "all" && !search.trim();

  function openSource(file: LibraryFile) {
    if (file.taskId) {
      navigate(`/tasks/${file.taskId}`);
      return;
    }
    if (file.projectId) {
      navigate(`/projects/${file.projectId}`);
    }
  }

  return (
    <PageShell width="wide">
      <PageHeader
        title={folderName}
        description={taskId ? `${projectName} / ${folderName}` : undefined}
        back={
          <Button
            variant="ghost"
            size="sm"
            onClick={() => navigate(taskId ? `/files/${encodeURIComponent(folderId)}` : "/files")}
            className="gap-1.5 text-hop-slate"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {taskId ? projectName : "Folders"}
          </Button>
        }
        action={
          <Button size="sm" onClick={() => setUploadOpen(true)} className="gap-1.5">
            <Upload className="h-3.5 w-3.5" />
            Upload
          </Button>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative max-w-md flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-hop-slate" aria-hidden />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search files…"
            aria-label="Search files"
            className="h-10 rounded-xl pl-9"
          />
        </div>
        <FilterTabs ariaLabel="Filter files by type" tabs={FILE_FILTER_TABS} value={kind} onChange={setKind} />
      </div>

      <FileLibrary
        loading={loading}
        taskFolders={showingFolderView ? taskFolders : []}
        files={files}
        emptyTitle={taskId ? "No files in this task folder" : "No files in this folder"}
        emptyDescription={kind !== "all" || search.trim() ? "Try a different search or file type." : undefined}
        onOpenTaskFolder={(folder) =>
          navigate(`/files/${encodeURIComponent(folderId)}/${encodeURIComponent(folder.id)}`)
        }
        onOpenFileSource={openSource}
      />

      <UploadToTaskDialog
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        onUploaded={() => void loadLibrary()}
      />
    </PageShell>
  );
}

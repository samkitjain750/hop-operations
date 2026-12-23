import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ExternalLink, Upload } from "lucide-react";
import { apiJson } from "@/lib/api";
import type { FilesLibraryPayload, LibraryFile, LibraryFolder } from "@/lib/files/types";
import { Button } from "@/components/ui/button";
import { FileLibrary } from "@/components/files/file-library";
import { UploadToTaskDialog } from "@/components/files/upload-to-task-dialog";

/** Project files, organised as Project → Task folders (same library as the Files page). */
export function ProjectFilesPanel({ projectId }: { projectId: string }) {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [taskFolders, setTaskFolders] = useState<LibraryFolder[]>([]);
  const [files, setFiles] = useState<LibraryFile[]>([]);
  const [uploadOpen, setUploadOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ type: "all", folder: projectId, view: "folder" });
      const { ok, body } = await apiJson<FilesLibraryPayload>(`/api/files?${params}`, {
        credentials: "include",
        cache: "no-store",
      });
      if (ok && body.data) {
        setTaskFolders(body.data.taskFolders ?? []);
        setFiles(body.data.files);
      }
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-hop-slate">Files are saved in Drive as Project / Task.</p>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => navigate(`/files/${encodeURIComponent(projectId)}`)}>
            <ExternalLink className="h-3.5 w-3.5" />
            Open in Files
          </Button>
          <Button size="sm" className="gap-1.5" onClick={() => setUploadOpen(true)}>
            <Upload className="h-3.5 w-3.5" />
            Upload
          </Button>
        </div>
      </div>

      <FileLibrary
        loading={loading}
        taskFolders={taskFolders}
        files={files}
        emptyTitle="No files yet"
        emptyDescription="Upload a file to a task to create its folder."
        onOpenTaskFolder={(folder) =>
          navigate(`/files/${encodeURIComponent(projectId)}/${encodeURIComponent(folder.id)}`)
        }
        onOpenFileSource={(file) => navigate(file.taskId ? `/tasks/${file.taskId}` : `/projects/${projectId}`)}
      />

      <UploadToTaskDialog open={uploadOpen} onOpenChange={setUploadOpen} onUploaded={() => void load()} />
    </div>
  );
}

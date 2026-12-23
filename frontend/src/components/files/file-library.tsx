import type { ReactNode } from "react";
import { Paperclip } from "lucide-react";
import type { LibraryFile, LibraryFolder } from "@/lib/files/types";
import { CardGridSkeleton, EmptyPanel } from "@/components/workspace/list-states";
import { FileCard, FolderCard } from "@/components/files/library-cards";
import { cn } from "@/lib/utils";

const GRID = "grid gap-3 sm:grid-cols-2 xl:grid-cols-3";

/**
 * The shared Files library body: task folders section + files section.
 * Used by the Files folder page, the project Files tab and the task Files tab.
 */
export function FileLibrary({
  loading,
  taskFolders = [],
  files,
  onOpenTaskFolder,
  onOpenFileSource,
  onPreviewFile,
  onDeleteFile,
  emptyTitle = "No files yet",
  emptyDescription,
  empty,
  className,
}: {
  loading: boolean;
  taskFolders?: LibraryFolder[];
  files: LibraryFile[];
  onOpenTaskFolder?: (folder: LibraryFolder) => void;
  onOpenFileSource?: (file: LibraryFile) => void;
  onPreviewFile?: (file: LibraryFile) => void;
  onDeleteFile?: (file: LibraryFile) => void;
  emptyTitle?: string;
  emptyDescription?: string;
  /** Replaces the default empty panel. */
  empty?: ReactNode;
  className?: string;
}) {
  if (loading) return <CardGridSkeleton count={6} className={GRID} itemClassName="h-44" />;

  if (taskFolders.length === 0 && files.length === 0) {
    return (
      <>
        {empty ?? (
          <EmptyPanel icon={<Paperclip />} title={emptyTitle} description={emptyDescription} className={className} />
        )}
      </>
    );
  }

  return (
    <div className={cn("space-y-6", className)}>
      {taskFolders.length > 0 ? (
        <section className="space-y-3" aria-label="Task folders">
          <h2 className="text-sm font-semibold text-hop-ink">Task folders</h2>
          <div className={GRID}>
            {taskFolders.map((folder) => (
              <FolderCard key={folder.id} folder={folder} onClick={() => onOpenTaskFolder?.(folder)} />
            ))}
          </div>
        </section>
      ) : null}
      {files.length > 0 ? (
        <section className="space-y-3" aria-label="Files">
          {taskFolders.length > 0 ? <h2 className="text-sm font-semibold text-hop-ink">Files</h2> : null}
          <div className={GRID}>
            {files.map((file) => (
              <FileCard
                key={`${file.source}-${file.id}`}
                file={file}
                onPreview={onPreviewFile ? () => onPreviewFile(file) : undefined}
                onOpenSource={onOpenFileSource ? () => onOpenFileSource(file) : undefined}
                onDelete={onDeleteFile ? () => onDeleteFile(file) : undefined}
              />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

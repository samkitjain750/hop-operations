import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Folder, Search, Upload } from "lucide-react";
import { apiJson } from "@/lib/api";
import type { FilesLibraryPayload, LibraryFolder } from "@/lib/files/types";
import { PageHeader, PageShell } from "@/components/layout/page-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FolderCard } from "@/components/files/library-cards";
import { UploadToTaskDialog } from "@/components/files/upload-to-task-dialog";
import { CardGridSkeleton, EmptyPanel } from "@/components/workspace/list-states";

const GRID = "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4";

export default function FilesPage() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [folders, setFolders] = useState<LibraryFolder[]>([]);
  const [search, setSearch] = useState("");
  const [uploadOpen, setUploadOpen] = useState(false);

  const loadFolders = useCallback(async () => {
    setLoading(true);
    try {
      const { ok, body } = await apiJson<FilesLibraryPayload>("/api/files?type=all", {
        credentials: "include",
        cache: "no-store",
      });
      if (ok && body.data) {
        setFolders(body.data.folders);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFolders();
  }, [loadFolders]);

  const allFolders = useMemo(() => folders.filter((f) => f.id !== "all"), [folders]);
  const visibleFolders = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return allFolders;
    return allFolders.filter(
      (f) =>
        f.name.toLowerCase().includes(q) ||
        (f.clientName?.toLowerCase().includes(q) ?? false),
    );
  }, [allFolders, search]);

  return (
    <PageShell width="wide">
      <PageHeader
        title="Files"
        action={
          <Button size="sm" onClick={() => setUploadOpen(true)} className="gap-1.5">
            <Upload className="h-3.5 w-3.5" />
            Upload
          </Button>
        }
      />

      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-hop-slate" aria-hidden />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search folders…"
          aria-label="Search folders"
          className="h-10 rounded-xl pl-9"
        />
      </div>

      <section className="space-y-3" aria-label="Folders">
        <h2 className="text-sm font-semibold text-hop-ink">Folders</h2>
        {loading && !folders.length ? (
          <CardGridSkeleton count={4} className={GRID} itemClassName="h-28" />
        ) : visibleFolders.length === 0 ? (
          <EmptyPanel
            icon={<Folder />}
            title={allFolders.length === 0 ? "No folders yet" : "No folders match your search"}
            description={
              allFolders.length === 0
                ? "Folders appear here once files are uploaded to a project or task."
                : "Try a different name or client."
            }
            action={
              allFolders.length > 0 ? (
                <Button variant="outline" size="sm" onClick={() => setSearch("")}>
                  Clear search
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className={GRID}>
            {visibleFolders.map((folder) => (
              <FolderCard
                key={folder.id}
                folder={folder}
                onClick={() => navigate(`/files/${encodeURIComponent(folder.id)}`)}
              />
            ))}
          </div>
        )}
      </section>

      <UploadToTaskDialog
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        onUploaded={() => void loadFolders()}
      />
    </PageShell>
  );
}

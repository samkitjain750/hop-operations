import { useEffect, useState } from "react";
import { Upload } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { toast } from "sonner";

type Destination = "general" | "task";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUploaded?: () => void;
};

export function UploadToTaskDialog({ open, onOpenChange, onUploaded }: Props) {
  const [destination, setDestination] = useState<Destination>("general");
  const [tasks, setTasks] = useState<Array<{ id: string; title: string }>>([]);
  const [uploadTaskId, setUploadTaskId] = useState("");
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!open) return;
    void (async () => {
      const res = await apiFetch("/api/tasks", { credentials: "include", cache: "no-store" });
      const body = await res.json();
      if (body.success) {
        setTasks(
          (body.data as Array<{ id: string; title: string }>).map((t) => ({
            id: t.id,
            title: t.title,
          })),
        );
      }
    })();
  }, [open]);

  async function handleUpload(filesList: FileList | null) {
    if (!filesList?.length) {
      toast.error("Choose at least one file");
      return;
    }
    if (destination === "task" && !uploadTaskId) {
      toast.error("Pick a task first");
      return;
    }

    setUploading(true);
    try {
      for (const file of Array.from(filesList)) {
        const form = new FormData();
        form.set("file", file);
        const url =
          destination === "general" ? "/api/files" : `/api/tasks/${uploadTaskId}/attachments`;
        const res = await apiFetch(url, {
          method: "POST",
          body: form,
          credentials: "include",
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.message ?? "Upload failed");
        }
      }
      toast.success(destination === "general" ? "Saved to General" : "Files uploaded");
      setUploadTaskId("");
      setDestination("general");
      onOpenChange(false);
      onUploaded?.();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  const canChooseFiles = destination === "general" || Boolean(uploadTaskId);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) {
          setUploadTaskId("");
          setDestination("general");
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Upload files</DialogTitle>
          <DialogDescription>General docs, or attach to a task. Task files are saved in Drive as Project / Task.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Where</Label>
            <div className="grid h-10 grid-cols-2 gap-1 rounded-lg border border-hop-ink/10 bg-hop-paper p-1">
              <button
                type="button"
                className={cn(
                  "box-border flex h-full w-full items-center justify-center rounded-md border text-xs font-medium leading-none transition",
                  destination === "general"
                    ? "border-hop-forest/30 bg-hop-white text-hop-forest"
                    : "border-transparent text-hop-slate hover:text-hop-ink",
                )}
                onClick={() => setDestination("general")}
              >
                General
              </button>
              <button
                type="button"
                className={cn(
                  "box-border flex h-full w-full items-center justify-center rounded-md border text-xs font-medium leading-none transition",
                  destination === "task"
                    ? "border-hop-forest/30 bg-hop-white text-hop-forest"
                    : "border-transparent text-hop-slate hover:text-hop-ink",
                )}
                onClick={() => setDestination("task")}
              >
                Task
              </button>
            </div>
          </div>

          {destination === "task" ? (
            <div className="space-y-2">
              <Label htmlFor="upload-task-search">Task</Label>
              <Command className="overflow-hidden rounded-lg border border-hop-ink/10 bg-hop-white">
                <CommandInput id="upload-task-search" placeholder="Type to find a task…" />
                <CommandList className="max-h-44">
                  <CommandEmpty>No matching tasks</CommandEmpty>
                  <CommandGroup>
                    {tasks.map((t) => (
                      <CommandItem
                        key={t.id}
                        value={t.title}
                        data-checked={uploadTaskId === t.id || undefined}
                        onSelect={() => setUploadTaskId(t.id)}
                        className={cn(
                          "rounded-md",
                          uploadTaskId === t.id && "bg-hop-mint/30 text-hop-forest",
                        )}
                      >
                        <span className="truncate">{t.title}</span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </CommandList>
              </Command>
              {uploadTaskId ? (
                <p className="truncate text-xs text-hop-forest">
                  Selected · {tasks.find((t) => t.id === uploadTaskId)?.title ?? "Task"}
                </p>
              ) : (
                <p className="text-xs text-hop-slate">Type a name, then pick a task</p>
              )}
            </div>
          ) : null}

          <label
            className={cn(
              "flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-8 transition",
              canChooseFiles
                ? "cursor-pointer border-hop-ink/20 bg-hop-paper hover:border-hop-forest/40"
                : "cursor-not-allowed border-hop-ink/10 bg-hop-paper opacity-60",
            )}
          >
            <Upload className="mb-2 h-7 w-7 text-hop-slate" />
            <span className="text-sm text-hop-slate">Choose files (max 12 MB each)</span>
            <input
              type="file"
              multiple
              className="hidden"
              disabled={uploading || !canChooseFiles}
              onChange={(e) => void handleUpload(e.target.files)}
            />
          </label>
        </div>
      </DialogContent>
    </Dialog>
  );
}

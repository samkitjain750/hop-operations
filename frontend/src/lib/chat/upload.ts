import { apiUrl, type ApiBody } from "@/lib/api";

export function uploadChatFile(
  file: File,
  conversationId: string,
  onProgress?: (percent: number) => void,
  options?: { threadRootId?: string | null },
): Promise<ApiBody<unknown>> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const fd = new FormData();
    fd.append("file", file);
    fd.append("conversationId", conversationId);
    if (options?.threadRootId) fd.append("threadRootId", options.threadRootId);

    xhr.upload.addEventListener("progress", (e) => {
      if (e.lengthComputable && onProgress) {
        onProgress(Math.min(100, Math.round((e.loaded / e.total) * 100)));
      }
    });

    xhr.addEventListener("load", () => {
      try {
        const body = JSON.parse(xhr.responseText) as ApiBody<unknown>;
        if (xhr.status >= 200 && xhr.status < 300) resolve(body);
        else reject(new Error(body.message ?? `Upload failed (${xhr.status})`));
      } catch {
        reject(new Error("Invalid upload response"));
      }
    });

    xhr.addEventListener("error", () => reject(new Error("Upload failed")));
    xhr.addEventListener("abort", () => reject(new Error("Upload cancelled")));

    xhr.open("POST", apiUrl("/api/chat/messages/upload"));
    xhr.withCredentials = true;
    xhr.send(fd);
  });
}

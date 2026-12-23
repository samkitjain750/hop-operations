import { getChatSocket } from "@/lib/chat/socket";
import { useProjectWorkspaceStore } from "@/lib/state/project-workspace-store";

let boundProjectId: string | null = null;

export function bindProjectWorkspaceSocket(projectId: string) {
  const socket = getChatSocket();
  if (boundProjectId && boundProjectId !== projectId) {
    socket.emit("project:leave", boundProjectId);
  }
  boundProjectId = projectId;
  socket.emit("project:join", projectId);

  const onRefresh = () => void useProjectWorkspaceStore.getState().refresh();
  const onPresence = (payload: { onlineUserIds?: string[] }) => {
    if (!payload.onlineUserIds) return;
    const ws = useProjectWorkspaceStore.getState().workspace;
    if (ws) {
      useProjectWorkspaceStore.setState({
        workspace: { ...ws, onlineUserIds: payload.onlineUserIds },
      });
    }
  };
  const onTyping = (payload: { userId: string; typing: boolean }) => {
    const store = useProjectWorkspaceStore.getState();
    const ids = new Set(store.typingUserIds);
    if (payload.typing) ids.add(payload.userId);
    else ids.delete(payload.userId);
    store.setTypingUserIds([...ids]);
  };

  socket.off("project:activity");
  socket.off("project:comment");
  socket.off("project:attachment");
  socket.off("project:presence");
  socket.off("project:typing");
  socket.on("project:activity", onRefresh);
  socket.on("project:comment", onRefresh);
  socket.on("project:attachment", onRefresh);
  socket.on("project:presence", onPresence);
  socket.on("project:typing", onTyping);

  return () => {
    socket.emit("project:leave", projectId);
    socket.off("project:activity", onRefresh);
    socket.off("project:comment", onRefresh);
    socket.off("project:attachment", onRefresh);
    socket.off("project:presence", onPresence);
    socket.off("project:typing", onTyping);
    if (boundProjectId === projectId) boundProjectId = null;
  };
}

export function emitProjectTyping(projectId: string, typing: boolean) {
  getChatSocket().emit(typing ? "project:typing:start" : "project:typing:stop", { projectId });
}

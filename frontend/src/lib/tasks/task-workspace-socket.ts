import { getChatSocket } from "@/lib/chat/socket";
import { useTaskWorkspaceStore } from "@/lib/state/task-workspace-store";

let boundTaskId: string | null = null;

export function bindTaskWorkspaceSocket(taskId: string) {
  const socket = getChatSocket();
  if (boundTaskId && boundTaskId !== taskId) {
    socket.emit("task:leave", boundTaskId);
  }
  boundTaskId = taskId;
  socket.emit("task:join", taskId);

  const onUpdated = () => void useTaskWorkspaceStore.getState().refresh();
  const onActivity = () => void useTaskWorkspaceStore.getState().refresh();
  const onComment = () => void useTaskWorkspaceStore.getState().refresh();
  const onPresence = (payload: { onlineUserIds?: string[] }) => {
    if (payload.onlineUserIds) {
      useTaskWorkspaceStore.setState({ workspace: useTaskWorkspaceStore.getState().workspace
        ? { ...useTaskWorkspaceStore.getState().workspace!, onlineUserIds: payload.onlineUserIds }
        : null });
    }
  };
  const onTyping = (payload: { userId: string; typing: boolean }) => {
    const store = useTaskWorkspaceStore.getState();
    const ids = new Set(store.typingUserIds);
    if (payload.typing) ids.add(payload.userId);
    else ids.delete(payload.userId);
    store.setTypingUserIds([...ids]);
  };

  socket.off("task:updated");
  socket.off("task:activity");
  socket.off("task:comment");
  socket.off("task:presence");
  socket.off("task:typing");
  socket.on("task:updated", onUpdated);
  socket.on("task:activity", onActivity);
  socket.on("task:comment", onComment);
  socket.on("task:presence", onPresence);
  socket.on("task:typing", onTyping);

  return () => {
    socket.emit("task:leave", taskId);
    socket.off("task:updated", onUpdated);
    socket.off("task:activity", onActivity);
    socket.off("task:comment", onComment);
    socket.off("task:presence", onPresence);
    socket.off("task:typing", onTyping);
    if (boundTaskId === taskId) boundTaskId = null;
  };
}

export function emitTaskTyping(taskId: string, typing: boolean) {
  getChatSocket().emit(typing ? "task:typing:start" : "task:typing:stop", { taskId });
}

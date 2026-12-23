import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { WorkspaceSkeleton } from "@/components/workspace/list-states";
import { apiFetch } from "@/lib/api";
import { PageShell } from "@/components/layout/page-shell";
import { TaskWorkspaceSurface } from "@/components/tasks/task-workspace-surface";
import { useTaskWorkspaceStore } from "@/lib/state/task-workspace-store";

export default function TaskWorkspacePage() {
  const { taskId } = useParams<{ taskId: string }>();
  const navigate = useNavigate();
  const [projects, setProjects] = useState<Array<{ id: string; name: string }>>([]);
  const loading = useTaskWorkspaceStore((s) => s.loading);
  const workspace = useTaskWorkspaceStore((s) => s.workspace);
  const setWorkspaceEmployees = useTaskWorkspaceStore((s) => s.setEmployees);
  const setWorkspaceMyUserId = useTaskWorkspaceStore((s) => s.setMyUserId);
  const setWorkspaceMyUserRole = useTaskWorkspaceStore((s) => s.setMyUserRole);
  const setWorkspaceMyAvatarUrl = useTaskWorkspaceStore((s) => s.setMyAvatarUrl);
  const setWorkspaceMyFullName = useTaskWorkspaceStore((s) => s.setMyFullName);
  const openTask = useTaskWorkspaceStore((s) => s.openTask);
  const refreshWorkspace = useTaskWorkspaceStore((s) => s.refresh);
  const closeTask = useTaskWorkspaceStore((s) => s.closeTask);

  useEffect(() => {
    if (!taskId) {
      navigate("/tasks", { replace: true });
      return;
    }
    void openTask(taskId);
    return () => closeTask();
  }, [taskId, openTask, closeTask, navigate]);

  useEffect(() => {
    void (async () => {
      const [usersRes, projectsRes, meRes] = await Promise.all([
        apiFetch("/api/users", { credentials: "include", cache: "no-store" }),
        apiFetch("/api/projects", { credentials: "include", cache: "no-store" }),
        apiFetch("/api/auth/me", { credentials: "include", cache: "no-store" }),
      ]);
      const usersBody = await usersRes.json();
      const projectsBody = await projectsRes.json();
      const meBody = await meRes.json();
      if (usersBody.success) {
        setWorkspaceEmployees(
          (usersBody.data as Array<{ id: string; fullName: string; role: string; avatarUrl?: string | null }>)
            .filter((u) => u.role === "EMPLOYEE")
            .map((u) => ({ id: u.id, fullName: u.fullName, avatarUrl: u.avatarUrl ?? null })),
        );
      }
      if (projectsBody.success) {
        setProjects(
          (projectsBody.data as Array<{ id: string; name: string }>).map((p) => ({
            id: p.id,
            name: p.name,
          })),
        );
      }
      if (meBody.success) {
        setWorkspaceMyUserId(meBody.data.id as string);
        setWorkspaceMyUserRole((meBody.data.role as "ADMIN" | "EMPLOYEE") ?? "EMPLOYEE");
        setWorkspaceMyAvatarUrl(meBody.data.avatarUrl ? String(meBody.data.avatarUrl) : null);
        setWorkspaceMyFullName(String(meBody.data.fullName ?? ""));
      }
    })();
  }, [setWorkspaceEmployees, setWorkspaceMyUserId, setWorkspaceMyUserRole, setWorkspaceMyAvatarUrl, setWorkspaceMyFullName]);

  if (!taskId) return null;

  if (loading && !workspace) {
    return (
      <PageShell width="wide">
        <WorkspaceSkeleton />
      </PageShell>
    );
  }

  return (
    <PageShell width="wide" fillViewport className="pb-0">
      <TaskWorkspaceSurface
        projects={projects}
        onClose={() => navigate("/tasks")}
        onTaskUpdated={() => void refreshWorkspace()}
      />
    </PageShell>
  );
}

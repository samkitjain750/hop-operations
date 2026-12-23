import { useEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { WorkspaceSkeleton } from "@/components/workspace/list-states";
import { apiFetch } from "@/lib/api";
import { PageShell } from "@/components/layout/page-shell";
import { ProjectWorkspaceSurface } from "@/components/projects/project-workspace-surface";
import { TaskCreateModal } from "@/components/tasks/task-create-modal";
import { useProjectWorkspaceStore } from "@/lib/state/project-workspace-store";
import { useTaskCreateStore } from "@/lib/state/task-create-store";

export default function ProjectWorkspacePage() {
  const { projectId } = useParams<{ projectId: string }>();
  const navigate = useNavigate();
  const loading = useProjectWorkspaceStore((s) => s.loading);
  const workspace = useProjectWorkspaceStore((s) => s.workspace);
  const openProject = useProjectWorkspaceStore((s) => s.openProject);
  const closeProject = useProjectWorkspaceStore((s) => s.closeProject);
  const setEmployees = useProjectWorkspaceStore((s) => s.setEmployees);
  const refresh = useProjectWorkspaceStore((s) => s.refresh);

  useEffect(() => {
    if (!projectId) {
      navigate("/projects", { replace: true });
      return;
    }
    void openProject(projectId);
    return () => closeProject();
  }, [projectId, openProject, closeProject, navigate]);

  useEffect(() => {
    void apiFetch("/api/auth/me", { credentials: "include", cache: "no-store" })
      .then((r) => r.json())
      .then((body) => {
        if (body.success && body.data?.id) {
          useTaskCreateStore.getState().setMyUserId(body.data.id as string);
        }
      });
  }, []);

  useEffect(() => {
    void apiFetch("/api/users", { credentials: "include", cache: "no-store" })
      .then((r) => r.json())
      .then((body) => {
        if (body.success) {
          const employeeUsers = (body.data as Array<{ id: string; fullName: string; role: string }>).filter(
            (u) => u.role === "EMPLOYEE",
          );
          const opts = employeeUsers.map((u) => ({ id: u.id, fullName: u.fullName }));
          setEmployees(opts);
          useTaskCreateStore.getState().setEmployees(opts);
        }
      });
  }, [setEmployees]);

  if (!projectId) return null;

  if (loading && !workspace) {
    return (
      <PageShell width="wide">
        <WorkspaceSkeleton />
      </PageShell>
    );
  }

  return (
    <PageShell width="wide" fillViewport className="pb-0">
      <ProjectWorkspaceSurface onClose={() => navigate("/projects")} />
      <TaskCreateModal
        onCreated={() => {
          void refresh();
        }}
      />
    </PageShell>
  );
}

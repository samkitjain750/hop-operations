import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { Filter, FolderKanban, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { PageShell, PageHeader } from "@/components/layout/page-shell";
import { ProjectCreateModal } from "@/components/projects/project-create-modal";
import { ProjectCardGrid } from "@/components/projects/project-card-grid";
import type { ProjectCardItem } from "@/components/projects/project-card";
import { Field } from "@/components/workspace/field";
import { FilterTabs } from "@/components/workspace/filter-tabs";
import { CardGridSkeleton, EmptyPanel } from "@/components/workspace/list-states";
import { useProjectCreateStore } from "@/lib/state/project-create-store";
import { STATUS_OPTIONS, type ProjectStatus } from "@/lib/projects/workspace-types";
import { hop } from "@/lib/design-tokens";

type User = { id: string; fullName: string; role: "ADMIN" | "EMPLOYEE" };
type TabKey = ProjectStatus | "ALL_PROJECTS";

function normalizeStatus(status: string): ProjectStatus {
  if (status === "TODO") return "PLANNING";
  if (status === "IN_PROGRESS") return "ACTIVE";
  if (status === "CANCELLED") return "ARCHIVED";
  if (["PLANNING", "ACTIVE", "REVIEW", "COMPLETED", "ARCHIVED"].includes(status)) return status as ProjectStatus;
  return "PLANNING";
}

export default function ProjectsPage() {
  const navigate = useNavigate();
  const [projects, setProjects] = useState<ProjectCardItem[]>([]);
  const [loading, setLoading] = useState(true);
  const openCreate = useProjectCreateStore((s) => s.setOpen);
  const setCreateEmployees = useProjectCreateStore((s) => s.setEmployees);
  const setCreateTasks = useProjectCreateStore((s) => s.setAvailableTasks);
  const setCreateMyUserId = useProjectCreateStore((s) => s.setMyUserId);
  const [activeStatusTab, setActiveStatusTab] = useState<TabKey>("ALL_PROJECTS");
  const [searchFilter, setSearchFilter] = useState("");
  const [clientFilter, setClientFilter] = useState("");
  const [deadlineFrom, setDeadlineFrom] = useState("");
  const [deadlineTo, setDeadlineTo] = useState("");
  const [isFiltersOpen, setIsFiltersOpen] = useState(false);

  const [searchParams, setSearchParams] = useSearchParams();

  // Opened from the command palette via /projects?new=1.
  useEffect(() => {
    if (searchParams.get("new") !== "1") return;
    openCreate(true);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("new");
        return next;
      },
      { replace: true },
    );
  }, [searchParams, openCreate, setSearchParams]);

  async function loadData() {
    try {
      const [projectsRes, usersRes, meRes, tasksRes] = await Promise.all([
        apiFetch("/api/projects", { credentials: "include", cache: "no-store" }),
        apiFetch("/api/users", { credentials: "include", cache: "no-store" }),
        apiFetch("/api/auth/me", { credentials: "include", cache: "no-store" }),
        apiFetch("/api/tasks", { credentials: "include", cache: "no-store" }),
      ]);
      const projectsBody = await projectsRes.json();
      const usersBody = await usersRes.json();
      const meBody = await meRes.json();
      const tasksBody = await tasksRes.json();

      const names: Record<string, string> = {};
      if (usersBody.success) {
        for (const user of usersBody.data as User[]) names[user.id] = user.fullName;
        const employeeUsers = (usersBody.data as User[]).filter((user) => user.role === "EMPLOYEE");
        setCreateEmployees(employeeUsers.map((u) => ({ id: u.id, fullName: u.fullName })));
      }
      if (projectsBody.success) {
        const rows = (projectsBody.data as Array<Record<string, unknown>>).map((p) => {
          const rawMembers = Array.isArray(p.members)
            ? (p.members as Array<{ employee?: { userId?: string } }>)
            : [];
          const members = rawMembers
            .map((member) => {
              const id = member.employee?.userId ? String(member.employee.userId) : "";
              if (!id) return null;
              return { id, fullName: names[id] ?? "Member" };
            })
            .filter((member): member is { id: string; fullName: string } => member != null);
          return {
            id: String(p.id),
            name: String(p.name),
            clientName: p.clientName != null ? String(p.clientName) : null,
            endDate: p.endDate != null ? String(p.endDate) : null,
            uiStatus: normalizeStatus(String(p.uiStatus ?? p.status ?? "PLANNING")),
            priority: String(p.priority ?? "MEDIUM"),
            taskCount: Number(p.taskCount ?? 0),
            memberCount: Number(p.memberCount ?? members.length),
            members,
          };
        });
        setProjects(rows);
      } else {
        toast.error(projectsBody.message ?? "Unable to load projects");
      }
      if (tasksBody.success) {
        setCreateTasks(
          (tasksBody.data as Array<{ id: string; title: string; status: string; projectId?: string | null }>).map((t) => ({
            id: t.id,
            title: t.title,
            status: t.status,
            projectId: t.projectId,
          })),
        );
      }
      if (meBody.success) setCreateMyUserId(meBody.data.id as string);
    } catch {
      toast.error("Unable to load projects");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function openProjectWorkspace(projectId: string) {
    navigate(`/projects/${projectId}`);
  }

  const filteredProjects = useMemo(
    () =>
      projects.filter((project) => {
        if (activeStatusTab !== "ALL_PROJECTS" && project.uiStatus !== activeStatusTab) return false;
        if (searchFilter.trim() && !project.name.toLowerCase().includes(searchFilter.trim().toLowerCase())) return false;
        if (clientFilter.trim() && !(project.clientName ?? "").toLowerCase().includes(clientFilter.trim().toLowerCase())) return false;
        if (deadlineFrom && (!project.endDate || new Date(project.endDate) < new Date(deadlineFrom))) return false;
        if (deadlineTo) {
          const end = new Date(deadlineTo);
          end.setHours(23, 59, 59, 999);
          if (!project.endDate || new Date(project.endDate) > end) return false;
        }
        return true;
      }),
    [projects, activeStatusTab, searchFilter, clientFilter, deadlineFrom, deadlineTo],
  );

  const hasActiveFilters =
    activeStatusTab !== "ALL_PROJECTS" ||
    searchFilter.trim() !== "" ||
    clientFilter.trim() !== "" ||
    deadlineFrom !== "" ||
    deadlineTo !== "";

  function clearFilters() {
    setSearchFilter("");
    setActiveStatusTab("ALL_PROJECTS");
    setClientFilter("");
    setDeadlineFrom("");
    setDeadlineTo("");
  }

  const tabs: Array<{ key: TabKey; label: string; count: number }> = [
    { key: "ALL_PROJECTS", label: "All projects", count: projects.length },
    ...STATUS_OPTIONS.map((s) => ({
      key: s.value as TabKey,
      label: s.label,
      count: projects.filter((p) => p.uiStatus === s.value).length,
    })),
  ];

  const description = loading
    ? undefined
    : hasActiveFilters
      ? `${filteredProjects.length} of ${projects.length} project${projects.length === 1 ? "" : "s"}`
      : `${projects.length} project${projects.length === 1 ? "" : "s"}`;

  return (
    <PageShell width="wide" className="space-y-5 pb-8">
      <PageHeader
        title="Projects"
        description={description}
        className="flex-nowrap items-start"
        action={
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" aria-label="Filters" aria-expanded={isFiltersOpen} onClick={() => setIsFiltersOpen((v) => !v)}>
              <Filter className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Filters</span>
            </Button>
            <Button size="sm" onClick={() => openCreate(true)}>
              Create project
            </Button>
          </div>
        }
      />

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-hop-slate" aria-hidden />
        <Input
          value={searchFilter}
          onChange={(e) => setSearchFilter(e.target.value)}
          placeholder="Search projects…"
          aria-label="Search projects"
          className="h-10 rounded-xl pl-9"
        />
      </div>


      <FilterTabs ariaLabel="Filter projects by status" tabs={tabs} value={activeStatusTab} onChange={setActiveStatusTab} />

      {isFiltersOpen ? (
        <div className="grid gap-3 rounded-xl border border-hop-ink/10 bg-hop-white p-4 lg:grid-cols-3">
          <Field label="Client" htmlFor="projects-filter-client">
            <Input
              id="projects-filter-client"
              value={clientFilter}
              onChange={(e) => setClientFilter(e.target.value)}
              placeholder="Filter by client"
              className={hop.input}
            />
          </Field>
          <Field label="Deadline from" htmlFor="projects-filter-from">
            <Input id="projects-filter-from" type="date" value={deadlineFrom} onChange={(e) => setDeadlineFrom(e.target.value)} className={hop.input} />
          </Field>
          <Field label="Deadline to" htmlFor="projects-filter-to">
            <Input id="projects-filter-to" type="date" value={deadlineTo} onChange={(e) => setDeadlineTo(e.target.value)} className={hop.input} />
          </Field>
          <div className="lg:col-span-3">
            <Button variant="outline" size="sm" onClick={clearFilters} disabled={!hasActiveFilters}>
              Clear filters
            </Button>
          </div>
        </div>
      ) : null}

      {loading ? (
        <CardGridSkeleton />
      ) : projects.length === 0 ? (
        <EmptyPanel
          icon={<FolderKanban />}
          title="No projects yet"
          description="Create a project to group tasks, files and people."
          action={<Button size="sm" onClick={() => openCreate(true)}>Create project</Button>}
        />
      ) : filteredProjects.length === 0 ? (
        <EmptyPanel
          icon={<Search />}
          title="No projects match these filters"
          description="Try a different search or clear the filters."
          action={<Button variant="outline" size="sm" onClick={clearFilters}>Clear filters</Button>}
        />
      ) : (
        <ProjectCardGrid projects={filteredProjects} onOpen={openProjectWorkspace} />
      )}

      <ProjectCreateModal
        onCreated={(projectId) => {
          toast.success("Project created");
          void loadData();
          if (projectId) navigate(`/projects/${projectId}`);
        }}
      />
    </PageShell>
  );
}

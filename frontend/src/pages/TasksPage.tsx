import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { Filter, ListChecks, Search, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { TaskCardGrid } from "@/components/tasks/task-card-grid";
import type { Subtask } from "@/components/tasks/task-subtasks-panel";
import { TaskCreateModal } from "@/components/tasks/task-create-modal";
import { useTaskCreateStore } from "@/lib/state/task-create-store";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ConfirmDeleteDialog } from "@/components/shared/confirm-delete-dialog";
import { PageShell, PageHeader } from "@/components/layout/page-shell";
import { Field } from "@/components/workspace/field";
import { FilterTabs } from "@/components/workspace/filter-tabs";
import { CardGridSkeleton, EmptyPanel } from "@/components/workspace/list-states";
import { hop, PRIORITY_LABEL, type TaskPriority } from "@/lib/design-tokens";
import { PRINT_STAGE_LABEL, PRINT_STAGE_ORDER, type TaskStatus } from "@/lib/print-stages";
import { dueLabel } from "@/lib/ui-helpers";

type TabKey = "ALL_TASKS" | TaskStatus;
type DueFilter = "overdue" | "today";

type Task = {
  id: string;
  title: string;
  description?: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  timeTakenMinutes?: number;
  dueDate?: string | null;
  estimatedHours?: number | null;
  assignee?: { id?: string; fullName?: string | null } | null;
  project?: { id?: string; name?: string | null } | null;
  subtasks?: Subtask[];
  commentCount?: number;
  attachmentCount?: number;
  collaboratorCount?: number;
  createdAt: string;
};

type User = { id: string; fullName: string; role: "ADMIN" | "EMPLOYEE" };

type SortOption = "NEWEST" | "DEADLINE_ASC" | "TIME_DESC";

const DUE_CHIP_LABEL: Record<DueFilter, string> = {
  overdue: "Overdue",
  today: "Due today",
};

export default function TasksPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TabKey>(() => {
    const value = searchParams.get("status");
    return value && (PRINT_STAGE_ORDER as readonly string[]).includes(value) ? (value as TabKey) : "ALL_TASKS";
  });
  const [searchFilter, setSearchFilter] = useState(() => searchParams.get("q") ?? "");
  const [priorityFilter, setPriorityFilter] = useState<TaskPriority | "ALL">(() => {
    const value = searchParams.get("priority");
    return value && value in PRIORITY_LABEL ? (value as TaskPriority) : "ALL";
  });
  const [assigneeFilter, setAssigneeFilter] = useState(() => searchParams.get("assignee") ?? "ALL");
  const [projectFilter, setProjectFilter] = useState(() => searchParams.get("project") ?? "ALL");
  const [deadlineFrom, setDeadlineFrom] = useState(() => searchParams.get("from") ?? "");
  const [deadlineTo, setDeadlineTo] = useState(() => searchParams.get("to") ?? "");
  const [sortBy, setSortBy] = useState<SortOption>(() => {
    const value = searchParams.get("sort");
    return value === "DEADLINE_ASC" || value === "TIME_DESC" ? value : "NEWEST";
  });
  const openTaskCreate = useTaskCreateStore((s) => s.setOpen);
  const setCreateEmployees = useTaskCreateStore((s) => s.setEmployees);
  const setCreateProjects = useTaskCreateStore((s) => s.setProjects);
  const setCreateMyUserId = useTaskCreateStore((s) => s.setMyUserId);
  const [isFiltersOpen, setIsFiltersOpen] = useState(false);
  const [taskToDelete, setTaskToDelete] = useState<{ id: string; title: string } | null>(null);
  const [deletingTask, setDeletingTask] = useState(false);

  const dueParam = searchParams.get("due");
  const dueFilter: DueFilter | null = dueParam === "overdue" || dueParam === "today" ? dueParam : null;

  // Keep the filters in the URL so a view can be bookmarked or shared. `due` is managed separately.
  useEffect(() => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        const entries: Array<[string, string | null]> = [
          ["status", activeTab !== "ALL_TASKS" ? activeTab : null],
          ["q", searchFilter.trim() || null],
          ["priority", priorityFilter !== "ALL" ? priorityFilter : null],
          ["assignee", assigneeFilter !== "ALL" ? assigneeFilter : null],
          ["project", projectFilter !== "ALL" ? projectFilter : null],
          ["from", deadlineFrom || null],
          ["to", deadlineTo || null],
          ["sort", sortBy !== "NEWEST" ? sortBy : null],
        ];
        for (const [key, value] of entries) {
          if (value) next.set(key, value);
          else next.delete(key);
        }
        return next.toString() === prev.toString() ? prev : next;
      },
      { replace: true },
    );
  }, [activeTab, searchFilter, priorityFilter, assigneeFilter, projectFilter, deadlineFrom, deadlineTo, sortBy, setSearchParams]);

  // Opened from the command palette via /tasks?new=1.
  useEffect(() => {
    if (searchParams.get("new") !== "1") return;
    openTaskCreate(true);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("new");
        return next;
      },
      { replace: true },
    );
  }, [searchParams, openTaskCreate, setSearchParams]);

  async function loadData() {
    try {
      const [tasksRes, usersRes, projectsRes, meRes] = await Promise.all([
        apiFetch("/api/tasks", { credentials: "include", cache: "no-store" }),
        apiFetch("/api/users", { credentials: "include", cache: "no-store" }),
        apiFetch("/api/projects", { credentials: "include", cache: "no-store" }),
        apiFetch("/api/auth/me", { credentials: "include", cache: "no-store" }),
      ]);
      const tasksBody = await tasksRes.json();
      const usersBody = await usersRes.json();
      const projectsBody = await projectsRes.json();
      const meBody = await meRes.json();

      if (tasksBody.success) setTasks(tasksBody.data as Task[]);
      else toast.error(tasksBody.message ?? "Unable to load tasks");
      if (usersBody.success) {
        const employeeUsers = (usersBody.data as User[]).filter((user) => user.role === "EMPLOYEE");
        setCreateEmployees(employeeUsers.map((u) => ({ id: u.id, fullName: u.fullName })));
      }
      if (projectsBody.success) {
        setCreateProjects(
          (projectsBody.data as Array<{ id: string; name: string }>).map((p) => ({ id: p.id, name: p.name })),
        );
      }
      if (meBody.success) setCreateMyUserId(meBody.data.id as string);
    } catch {
      toast.error("Unable to load tasks");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const legacyId = searchParams.get("taskId");
    if (legacyId) {
      navigate(`/tasks/${legacyId}`, { replace: true });
    }
  }, [searchParams, navigate]);

  function openTaskWorkspace(taskId: string) {
    navigate(`/tasks/${taskId}`);
  }

  function setDueFilter(next: DueFilter | null) {
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev);
        if (next) params.set("due", next);
        else params.delete("due");
        return params;
      },
      { replace: true },
    );
  }

  async function confirmDeleteTask() {
    if (!taskToDelete) return;
    setDeletingTask(true);
    try {
      const response = await apiFetch(`/api/tasks?id=${taskToDelete.id}`, {
        method: "DELETE",
        credentials: "include",
      });
      const body = await response.json();
      if (!response.ok || !body.success) {
        toast.error(body.message ?? "Unable to delete task");
        return;
      }
      setTaskToDelete(null);
      toast.success("Task deleted");
      await loadData();
    } finally {
      setDeletingTask(false);
    }
  }

  // Pill counts follow the due filter, so "Overdue" shows how many overdue tasks sit in each status.
  const dueScopedTasks = useMemo(
    () =>
      dueFilter
        ? tasks.filter((task) => task.status !== "DONE" && dueLabel(task.dueDate).state === dueFilter)
        : tasks,
    [tasks, dueFilter],
  );

  const statusCounts = useMemo(() => {
    const counts: Record<TabKey, number> = {
      ALL_TASKS: dueScopedTasks.length,
      TODO: 0,
      IN_PROGRESS: 0,
      REVIEW: 0,
      DONE: 0,
    };
    for (const task of dueScopedTasks) counts[task.status]++;
    return counts;
  }, [dueScopedTasks]);

  const filteredTasks = useMemo(() => {
    let rows = [...tasks];
    if (activeTab !== "ALL_TASKS") rows = rows.filter((task) => task.status === activeTab);
    if (dueFilter) {
      rows = rows.filter((task) => task.status !== "DONE" && dueLabel(task.dueDate).state === dueFilter);
    }
    if (searchFilter.trim()) {
      const q = searchFilter.trim().toLowerCase();
      rows = rows.filter(
        (task) =>
          task.title.toLowerCase().includes(q) ||
          (task.project?.name ?? "").toLowerCase().includes(q) ||
          (task.assignee?.fullName ?? "").toLowerCase().includes(q),
      );
    }
    if (priorityFilter !== "ALL") rows = rows.filter((task) => task.priority === priorityFilter);
    if (assigneeFilter !== "ALL") rows = rows.filter((task) => (task.assignee?.fullName ?? "Unassigned") === assigneeFilter);
    if (projectFilter !== "ALL") rows = rows.filter((task) => (task.project?.name ?? "No project") === projectFilter);
    if (deadlineFrom) rows = rows.filter((task) => task.dueDate && new Date(task.dueDate) >= new Date(deadlineFrom));
    if (deadlineTo) {
      const end = new Date(deadlineTo);
      end.setHours(23, 59, 59, 999);
      rows = rows.filter((task) => task.dueDate && new Date(task.dueDate) <= end);
    }

    rows.sort((a, b) => {
      if (sortBy === "DEADLINE_ASC") {
        const aDue = a.dueDate ? new Date(a.dueDate).getTime() : Infinity;
        const bDue = b.dueDate ? new Date(b.dueDate).getTime() : Infinity;
        return aDue - bDue;
      }
      if (sortBy === "TIME_DESC") return (b.timeTakenMinutes ?? 0) - (a.timeTakenMinutes ?? 0);
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

    return rows;
  }, [tasks, activeTab, dueFilter, priorityFilter, assigneeFilter, projectFilter, deadlineFrom, deadlineTo, searchFilter, sortBy]);

  const assigneeNames = useMemo(() => Array.from(new Set(tasks.map((task) => task.assignee?.fullName ?? "Unassigned"))), [tasks]);
  const projectNames = useMemo(() => Array.from(new Set(tasks.map((task) => task.project?.name ?? "No project"))), [tasks]);

  const hasActiveFilters =
    activeTab !== "ALL_TASKS" ||
    dueFilter != null ||
    searchFilter.trim() !== "" ||
    priorityFilter !== "ALL" ||
    assigneeFilter !== "ALL" ||
    projectFilter !== "ALL" ||
    deadlineFrom !== "" ||
    deadlineTo !== "";

  function clearFilters() {
    setSearchFilter("");
    setActiveTab("ALL_TASKS");
    setPriorityFilter("ALL");
    setAssigneeFilter("ALL");
    setProjectFilter("ALL");
    setDeadlineFrom("");
    setDeadlineTo("");
    setSortBy("NEWEST");
    if (dueFilter) setDueFilter(null);
  }

  const tabs: Array<{ key: TabKey; label: string; count: number }> = [
    { key: "ALL_TASKS", label: "All tasks", count: statusCounts.ALL_TASKS },
    ...PRINT_STAGE_ORDER.map((status) => ({
      key: status as TabKey,
      label: PRINT_STAGE_LABEL[status],
      count: statusCounts[status],
    })),
  ];

  const description = loading
    ? undefined
    : hasActiveFilters
      ? `${filteredTasks.length} of ${tasks.length} task${tasks.length === 1 ? "" : "s"}`
      : `${tasks.length} task${tasks.length === 1 ? "" : "s"}`;

  return (
    <PageShell width="wide" className="space-y-5 pb-8">
      <PageHeader
        title="Tasks"
        description={description}
        className="flex-nowrap items-start"
        action={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              aria-label="Filters"
              aria-expanded={isFiltersOpen}
              onClick={() => setIsFiltersOpen((value) => !value)}
            >
              <Filter className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Filters</span>
            </Button>
            <Button size="sm" onClick={() => openTaskCreate(true)}>
              Create task
            </Button>
          </div>
        }
      />

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-hop-slate" aria-hidden />
        <Input
          value={searchFilter}
          onChange={(event) => setSearchFilter(event.target.value)}
          placeholder="Search tasks…"
          aria-label="Search tasks"
          className="h-10 rounded-xl pl-9"
        />
      </div>


      <div className="flex flex-wrap items-center gap-2">
        <FilterTabs ariaLabel="Filter tasks by status" tabs={tabs} value={activeTab} onChange={setActiveTab} />
        {dueFilter ? (
          <span className="inline-flex h-8 max-lg:h-10 items-center gap-1 rounded-full border border-hop-press/40 bg-hop-press/10 pl-3 pr-1 text-sm font-medium text-[#9a4a12]">
            {DUE_CHIP_LABEL[dueFilter]}
            <button
              type="button"
              onClick={() => setDueFilter(null)}
              aria-label={`Remove ${DUE_CHIP_LABEL[dueFilter]} filter`}
              className="inline-flex h-6 w-6 max-lg:h-8 max-lg:w-8 items-center justify-center rounded-full hover:bg-hop-press/20"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </span>
        ) : null}
      </div>

      {isFiltersOpen ? (
        <div className="grid gap-3 rounded-xl border border-hop-ink/10 bg-hop-white p-4 lg:grid-cols-3">
          <Field label="Project" htmlFor="tasks-filter-project">
            <select
              id="tasks-filter-project"
              value={projectFilter}
              onChange={(event) => setProjectFilter(event.target.value)}
              className={`${hop.select} w-full`}
            >
              <option value="ALL">All projects</option>
              {projectNames.map((name) => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>
          </Field>
          <Field label="Assignee" htmlFor="tasks-filter-assignee">
            <select
              id="tasks-filter-assignee"
              value={assigneeFilter}
              onChange={(event) => setAssigneeFilter(event.target.value)}
              className={`${hop.select} w-full`}
            >
              <option value="ALL">All assignees</option>
              {assigneeNames.map((name) => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>
          </Field>
          <Field label="Priority" htmlFor="tasks-filter-priority">
            <select
              id="tasks-filter-priority"
              value={priorityFilter}
              onChange={(event) => setPriorityFilter(event.target.value as TaskPriority | "ALL")}
              className={`${hop.select} w-full`}
            >
              <option value="ALL">All priorities</option>
              {(Object.keys(PRIORITY_LABEL) as TaskPriority[]).map((p) => (
                <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>
              ))}
            </select>
          </Field>
          <Field label="Due from" htmlFor="tasks-filter-from">
            <Input id="tasks-filter-from" type="date" value={deadlineFrom} onChange={(event) => setDeadlineFrom(event.target.value)} className={hop.input} />
          </Field>
          <Field label="Due to" htmlFor="tasks-filter-to">
            <Input id="tasks-filter-to" type="date" value={deadlineTo} onChange={(event) => setDeadlineTo(event.target.value)} className={hop.input} />
          </Field>
          <Field label="Sort by" htmlFor="tasks-filter-sort">
            <select
              id="tasks-filter-sort"
              value={sortBy}
              onChange={(event) => setSortBy(event.target.value as SortOption)}
              className={`${hop.select} w-full`}
            >
              <option value="NEWEST">Newest</option>
              <option value="DEADLINE_ASC">Deadline</option>
              <option value="TIME_DESC">Most time logged</option>
            </select>
          </Field>
          <div className="lg:col-span-3">
            <Button variant="outline" size="sm" onClick={clearFilters} disabled={!hasActiveFilters && sortBy === "NEWEST"}>
              Clear filters
            </Button>
          </div>
        </div>
      ) : null}

      {loading ? (
        <CardGridSkeleton />
      ) : tasks.length === 0 ? (
        <EmptyPanel
          icon={<ListChecks />}
          title="No tasks yet"
          description="Create the first task to start tracking work."
          action={<Button size="sm" onClick={() => openTaskCreate(true)}>Create task</Button>}
        />
      ) : filteredTasks.length === 0 ? (
        <EmptyPanel
          icon={<Search />}
          title="No tasks match these filters"
          description="Try a different search or clear the filters."
          action={<Button variant="outline" size="sm" onClick={clearFilters}>Clear filters</Button>}
        />
      ) : (
        <TaskCardGrid
          tasks={filteredTasks}
          onOpen={openTaskWorkspace}
          onDelete={(t) => setTaskToDelete({ id: t.id, title: t.title })}
        />
      )}

      <TaskCreateModal
        onCreated={() => {
          toast.success("Task created");
          void loadData();
        }}
        onOpenWorkspace={openTaskWorkspace}
      />

      <ConfirmDeleteDialog
        open={taskToDelete != null}
        onOpenChange={(open) => !open && !deletingTask && setTaskToDelete(null)}
        title="Delete task?"
        description={
          taskToDelete
            ? `"${taskToDelete.title}" and all its subtasks will be removed permanently. This cannot be undone.`
            : ""
        }
        confirming={deletingTask}
        onConfirm={confirmDeleteTask}
      />
    </PageShell>
  );
}

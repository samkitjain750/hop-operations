import { ProjectCard, type ProjectCardItem } from "@/components/projects/project-card";

export function ProjectCardGrid({
  projects,
  onOpen,
}: {
  projects: ProjectCardItem[];
  onOpen: (id: string) => void;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {projects.map((project) => (
        <ProjectCard key={project.id} project={project} onOpen={onOpen} />
      ))}
    </div>
  );
}

import { TaskCard, type TaskCardTask } from "@/components/tasks/task-card";

type TaskCardGridProps = {
  tasks: TaskCardTask[];
  onOpen: (taskId: string) => void;
  onDelete?: (task: TaskCardTask) => void;
};

export function TaskCardGrid({ tasks, onOpen, onDelete }: TaskCardGridProps) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {tasks.map((task) => (
        <TaskCard key={task.id} task={task} onOpen={onOpen} onDelete={onDelete} />
      ))}
    </div>
  );
}

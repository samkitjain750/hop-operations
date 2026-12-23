export type UserRole = "ADMIN" | "EMPLOYEE";

export type DashboardMetric = {
  label: string;
  value: string;
  delta: string;
  trend: "up" | "down";
};

export type RevenuePoint = {
  month: string;
  revenue: number;
  expenses: number;
};

export type KanbanTask = {
  id: string;
  title: string;
  priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  assignee: string;
  dueDate: string;
};

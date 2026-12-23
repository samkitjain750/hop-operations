import { mapProject, mapUser } from "@/lib/db/rows.js";

export type UserRecord = ReturnType<typeof mapUser>;
export type UserWithEmployee = UserRecord & {
  employee?: { phone: string | null; department: string | null; designation: string | null } | null;
};

export type ProjectRecord = ReturnType<typeof mapProject>;
export type ProjectWithRelations = ProjectRecord & {
  tasks?: Record<string, unknown>[];
  members?: { employeeId: string; employee: { userId: string } }[];
};

import type { PoolConnection } from "mysql2/promise";
import { transaction } from "@/lib/db/connection.js";
import { users } from "@/lib/db/users.js";
import { employees } from "@/lib/db/employees.js";
import { tasks } from "@/lib/db/tasks.js";
import { taskSubtasks } from "@/lib/db/taskSubtasks.js";
import { projects } from "@/lib/db/projects.js";
import { attendance } from "@/lib/db/attendance.js";
import { notifications } from "@/lib/db/notifications.js";
import { finance } from "@/lib/db/finance.js";
import { partners } from "@/lib/db/partners.js";
import { activityLogs } from "@/lib/db/activityLogs.js";
import { pushSubscriptions } from "@/lib/db/pushSubscriptions.js";
import { emailVerificationCodes } from "@/lib/db/emailVerificationCodes.js";
import { leaves } from "@/lib/db/leaves.js";
import { notificationPreferences } from "@/lib/db/notificationPreferences.js";
import { chatMessages } from "@/lib/db/chatMessages.js";
import { chatMessageReceipts } from "@/lib/db/chatMessageReceipts.js";
import { chatMessageStars } from "@/lib/db/chatMessageStars.js";
import { conversations } from "@/lib/db/conversations.js";
import { chatStatuses } from "@/lib/db/chatStatuses.js";
import { taskChatLinks } from "@/lib/db/taskChatLinks.js";
import { chatModerationLogs } from "@/lib/db/chatModerationLogs.js";

function bindRepo<T extends object>(repo: T, conn: PoolConnection): T {
  return new Proxy(repo, {
    get(target, prop) {
      const value = target[prop as keyof T];
      if (typeof value !== "function") return value;
      return (...args: unknown[]) => (value as (...a: unknown[]) => unknown).apply(target, [...args, conn]);
    },
  }) as T;
}

type DbClient = {
  user: typeof users;
  employee: typeof employees;
  task: typeof tasks;
  taskSubtask: typeof taskSubtasks;
  project: typeof projects;
  attendance: typeof attendance;
  notification: typeof notifications;
  finance: typeof finance;
  partner: typeof partners;
  activityLog: typeof activityLogs;
  pushSubscription: typeof pushSubscriptions;
  emailVerificationCode: typeof emailVerificationCodes;
  leave: typeof leaves;
  notificationPreference: typeof notificationPreferences;
  chatMessage: typeof chatMessages;
  chatMessageReceipt: typeof chatMessageReceipts;
  chatMessageStar: typeof chatMessageStars;
  conversation: typeof conversations;
  chatStatus: typeof chatStatuses;
  taskChatLink: typeof taskChatLinks;
  chatModerationLog: typeof chatModerationLogs;
  $transaction: <T>(fn: (tx: DbClient) => Promise<T>) => Promise<T>;
};

export const db: DbClient = {
  user: users,
  employee: employees,
  task: tasks,
  taskSubtask: taskSubtasks,
  project: projects,
  attendance,
  notification: notifications,
  finance,
  partner: partners,
  activityLog: activityLogs,
  pushSubscription: pushSubscriptions,
  emailVerificationCode: emailVerificationCodes,
  leave: leaves,
  notificationPreference: notificationPreferences,
  chatMessage: chatMessages,
  chatMessageReceipt: chatMessageReceipts,
  chatMessageStar: chatMessageStars,
  conversation: conversations,
  chatStatus: chatStatuses,
  taskChatLink: taskChatLinks,
  chatModerationLog: chatModerationLogs,

  async $transaction<T>(fn: (tx: DbClient) => Promise<T>) {
    return transaction(async (conn) => {
      const tx: DbClient = {
        user: bindRepo(users, conn),
        employee: bindRepo(employees, conn),
        task: bindRepo(tasks, conn),
        taskSubtask: bindRepo(taskSubtasks, conn),
        project: bindRepo(projects, conn),
        attendance: bindRepo(attendance, conn),
        notification: bindRepo(notifications, conn),
        finance: bindRepo(finance, conn),
        partner: bindRepo(partners, conn),
        activityLog: bindRepo(activityLogs, conn),
        pushSubscription: bindRepo(pushSubscriptions, conn),
        emailVerificationCode: bindRepo(emailVerificationCodes, conn),
        leave: bindRepo(leaves, conn),
        notificationPreference: bindRepo(notificationPreferences, conn),
        chatMessage: bindRepo(chatMessages, conn),
        chatMessageReceipt: bindRepo(chatMessageReceipts, conn),
        chatMessageStar: bindRepo(chatMessageStars, conn),
        conversation: bindRepo(conversations, conn),
        chatStatus: bindRepo(chatStatuses, conn),
        taskChatLink: bindRepo(taskChatLinks, conn),
        chatModerationLog: bindRepo(chatModerationLogs, conn),
        $transaction: db.$transaction,
      };
      return fn(tx);
    });
  },
};

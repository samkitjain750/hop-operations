import {
  BriefcaseBusiness,
  CalendarCheck2,
  ChartSpline,
  FileChartLine,
  FolderOpen,
  Home,
  Inbox,
  MessageCircle,
  Settings,
  SquareKanban,
  UserCircle2,
  Users,
  type LucideIcon,
} from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon };

export const workItems: NavItem[] = [
  { href: "/dashboard", label: "Home", icon: Home },
  { href: "/tasks", label: "Tasks", icon: SquareKanban },
  { href: "/projects", label: "Projects", icon: BriefcaseBusiness },
  { href: "/chat", label: "Chat", icon: MessageCircle },
  { href: "/inbox", label: "Inbox", icon: Inbox },
];

export const moreItems: NavItem[] = [
  { href: "/files", label: "Files", icon: FolderOpen },
  { href: "/attendance", label: "Attendance", icon: CalendarCheck2 },
  { href: "/profile", label: "Profile", icon: UserCircle2 },
];

export const adminItems: NavItem[] = [
  { href: "/employees", label: "Employees", icon: Users },
  { href: "/finance", label: "Finance", icon: ChartSpline },
  { href: "/reports", label: "Reports", icon: FileChartLine },
  { href: "/settings", label: "Settings", icon: Settings },
];

export type NavGroup = { label: string; items: NavItem[] };

/** Single source of truth for navigation: sidebar, mobile nav and command palette all derive from this. */
export function navGroupsForRole(role: "ADMIN" | "EMPLOYEE"): NavGroup[] {
  const groups: NavGroup[] = [
    { label: "Work", items: workItems },
    { label: "More", items: moreItems },
  ];
  if (role === "ADMIN") groups.push({ label: "Admin", items: adminItems });
  return groups;
}

export function pathMatches(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

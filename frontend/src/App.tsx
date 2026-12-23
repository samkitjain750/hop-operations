import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { ProtectedRoute } from "@/routes/ProtectedRoute";
import { AdminRoute } from "@/routes/AdminRoute";
import { DashboardLayout } from "@/layouts/DashboardLayout";
import { LoadingState } from "@/components/shared/page-states";

const LoginPage = lazy(() => import("@/pages/LoginPage"));
const SignupPage = lazy(() => import("@/pages/SignupPage"));
const ForgotPasswordPage = lazy(() => import("@/pages/ForgotPasswordPage"));
const DashboardPage = lazy(() => import("@/pages/DashboardPage"));
const EmployeesPage = lazy(() => import("@/pages/EmployeesPage"));
const TasksPage = lazy(() => import("@/pages/TasksPage"));
const TaskWorkspacePage = lazy(() => import("@/pages/TaskWorkspacePage"));
const ProjectsPage = lazy(() => import("@/pages/ProjectsPage"));
const ProjectWorkspacePage = lazy(() => import("@/pages/ProjectWorkspacePage"));
const FilesPage = lazy(() => import("@/pages/FilesPage"));
const FilesFolderPage = lazy(() => import("@/pages/FilesFolderPage"));
const FinancePage = lazy(() => import("@/pages/FinancePage"));
const InboxPage = lazy(() => import("@/pages/InboxPage"));
const ChatInboxRedirect = lazy(() => import("@/pages/ChatInboxRedirect"));
const AttendancePage = lazy(() => import("@/pages/AttendancePage"));
const AttendanceHistoryPage = lazy(() => import("@/pages/AttendanceHistoryPage"));
const ProfilePage = lazy(() => import("@/pages/ProfilePage"));
const SettingsPage = lazy(() => import("@/pages/SettingsPage"));
const ReportsPage = lazy(() => import("@/pages/ReportsPage"));
/** Relative path keeps Vite’s dev module URL stable for this large lazy chunk. */
const ChatPage = lazy(() => import("./pages/ChatPage"));

function PageFallback() {
  return <LoadingState className="min-h-[40vh]" />;
}

export default function App() {
  return (
    <Suspense fallback={<PageFallback />}>
      <Routes>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<SignupPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route element={<ProtectedRoute />}>
          <Route element={<DashboardLayout />}>
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/tasks" element={<TasksPage />} />
            <Route path="/tasks/:taskId" element={<TaskWorkspacePage />} />
            <Route path="/projects" element={<ProjectsPage />} />
            <Route path="/projects/:projectId" element={<ProjectWorkspacePage />} />
            <Route path="/files" element={<FilesPage />} />
            <Route path="/files/:folderId" element={<FilesFolderPage />} />
            <Route path="/files/:folderId/:taskId" element={<FilesFolderPage />} />
            <Route path="/chat" element={<ChatPage />} />
            <Route path="/inbox" element={<InboxPage />} />
            <Route path="/notifications" element={<ChatInboxRedirect />} />
            <Route path="/activity" element={<ChatInboxRedirect />} />
            <Route path="/attendance" element={<AttendancePage />} />
            <Route path="/attendance/history" element={<AttendanceHistoryPage />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route element={<AdminRoute />}>
              <Route path="/employees" element={<EmployeesPage />} />
              <Route path="/finance" element={<FinancePage />} />
              <Route path="/reports" element={<ReportsPage />} />
              <Route path="/settings" element={<SettingsPage />} />
            </Route>
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </Suspense>
  );
}

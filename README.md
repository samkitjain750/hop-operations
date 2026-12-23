# HOP Operations — Print Studio Operations Platform

> Internal operations platform for a print studio: tasks, projects, team chat, files, attendance, employees, finance and reports in one place.

HOP Operations is an internal ERP-style web app for running day-to-day print-studio operations. Employees and admins sign in, manage tasks and projects, chat with the team, share files, track attendance and leave, and review finance and reports.

## Key features

- **Tasks and projects** with dedicated task and project workspaces, attachments and real-time updates over Socket.IO.
- **Team chat** with file sharing.
- **Inbox and notifications:** in-app notifications, email notifications and web push notifications, with notification preferences.
- **Files library**, with optional Google Drive integration.
- **Attendance and leave** tracking with history.
- **Admin area:** employees, finance, reports and settings (admin role only).
- **Authentication:** email + password with a 6-digit email verification code for login, signup and password reset; JWT in httpOnly cookies.
- **Dashboard** overview and global search.
- **Tests:** Playwright end-to-end smoke tests and accessibility checks (axe).

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 18, TypeScript, Vite, Tailwind CSS 4, React Router, Socket.IO client |
| Backend | Node.js, Express, Socket.IO, mysql2, Nodemailer, web-push, googleapis |
| Database | MySQL |
| Testing | Playwright, axe-core |

## Project structure

```
frontend/   React SPA (pages, layouts, components, state)
backend/    Express API + Socket.IO, database schema, migrate/seed scripts
e2e/        Playwright tests
scripts/    Check script
```

## Local setup

```bash
# 1. Install dependencies
npm install

# 2. Configure environment
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
#    set DATABASE_URL, JWT_SECRET, SMTP settings and SEED_ADMIN_PASSWORD

# 3. Create tables and the admin user
npm run db:setup

# 4. Start API (:3023) and UI (:3022)
npm run dev
```

Production notes: [DEPLOY.md](DEPLOY.md)

## Author

Built by **Samkit Jain**.

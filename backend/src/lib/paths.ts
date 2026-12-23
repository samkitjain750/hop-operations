import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Always resolves to the `backend/` package root whether code runs from
 * `src/` (tsx) or `dist/` (node).
 */
export const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

export const uploadsRoot = path.join(backendRoot, "uploads");
export const publicRoot = path.join(backendRoot, "public");
export const databaseRoot = path.join(backendRoot, "database");

export const uploadDirs = {
  chat: path.join(uploadsRoot, "chat"),
  profile: path.join(uploadsRoot, "profile"),
  tasks: path.join(uploadsRoot, "tasks"),
  projects: path.join(uploadsRoot, "projects"),
  library: path.join(uploadsRoot, "library"),
} as const;

export const oauthTokenPath = path.join(backendRoot, ".google-drive-oauth.json");

import path from "node:path";
import express from "express";
import cookieParser from "cookie-parser";
import cors from "cors";
import { apiRouter } from "@/routes/index.js";
import { getPublicErrorMessage } from "@/lib/errors.js";
import { getSession } from "@/lib/session.js";
import { db } from "@/lib/db.js";
import { publicRoot, uploadDirs } from "@/lib/paths.js";

export const app = express();

const frontendOrigin = process.env.FRONTEND_URL ?? "http://localhost:3022";

app.use(
  cors({
    origin: frontendOrigin,
    credentials: true,
  }),
);
app.use(cookieParser());
app.use(express.json({ limit: "2mb" }));
app.use("/api", apiRouter);

/** Chat uploads require a signed-in active user (no public static). */
app.use("/uploads/chat", async (req, res, next) => {
  const session = getSession(req);
  if (!session) {
    res.status(401).json({ success: false, message: "Unauthorized" });
    return;
  }
  try {
    const user = await db.user.findUnique({
      where: { id: session.sub },
      select: { isActive: true },
    });
    if (!user?.isActive) {
      res.status(401).json({ success: false, message: "Unauthorized" });
      return;
    }
  } catch {
    res.status(401).json({ success: false, message: "Unauthorized" });
    return;
  }
  next();
});
app.use(
  "/uploads/chat",
  express.static(uploadDirs.chat, {
    fallthrough: false,
    setHeaders(res) {
      res.setHeader("Cache-Control", "private, max-age=3600");
      res.setHeader("X-Content-Type-Options", "nosniff");
    },
  }),
);

app.use("/push-sw.js", express.static(path.join(publicRoot, "push-sw.js")));
app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (res.headersSent) return;
  const status = error && typeof error === "object" && "status" in error ? Number((error as { status: number }).status) : 500;
  res.status(status >= 400 && status < 600 ? status : 500).json({
    success: false,
    message: getPublicErrorMessage(error),
  });
});

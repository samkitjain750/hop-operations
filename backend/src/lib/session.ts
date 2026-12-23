import type { Request, Response } from "express";
import { verifyJwt, signJwt, type JwtPayload } from "@/lib/auth/jwt.js";
import { getSessionMaxAgeMs } from "@/lib/auth/session-config.js";

export const AUTH_COOKIE = "cmp_session";

export function getSession(req: Request) {
  const token = req.cookies?.[AUTH_COOKIE];
  if (!token || typeof token !== "string") {
    return null;
  }

  try {
    return verifyJwt(token);
  } catch {
    return null;
  }
}

export function withAuthCookie(res: Response, token: string) {
  res.cookie(AUTH_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: getSessionMaxAgeMs(),
  });
  return res;
}

/** Re-issue JWT + cookie so active users stay signed in (sliding session). */
export function refreshAuthCookie(res: Response, session: JwtPayload) {
  const token = signJwt({
    sub: session.sub,
    email: session.email,
    role: session.role,
  });
  return withAuthCookie(res, token);
}

export function clearAuthCookie(res: Response) {
  res.cookie(AUTH_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return res;
}

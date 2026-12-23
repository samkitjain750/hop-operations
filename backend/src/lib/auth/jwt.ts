import jwt from "jsonwebtoken";
import type { UserRole } from "@/types/index.js";
import { getSessionJwtExpiresIn } from "@/lib/auth/session-config.js";

export type JwtPayload = {
  sub: string;
  email: string;
  role: UserRole;
};

function resolveJwtSecret() {
  const secret = process.env.JWT_SECRET?.trim();
  if (secret && secret !== "dev-secret-change-me" && secret.length >= 16) {
    return secret;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("JWT_SECRET must be set to a strong value in production");
  }
  if (!secret) {
    console.warn("[auth] JWT_SECRET missing — using insecure dev fallback");
  }
  return secret && secret.length > 0 ? secret : "dev-secret-change-me";
}

const JWT_SECRET = resolveJwtSecret();

export function signJwt(payload: JwtPayload) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: getSessionJwtExpiresIn() });
}

export function verifyJwt(token: string): JwtPayload {
  return jwt.verify(token, JWT_SECRET) as JwtPayload;
}

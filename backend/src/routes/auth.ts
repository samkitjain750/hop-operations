import { Router } from "express";
import { db } from "@/lib/db.js";
import { ok, fail } from "@/lib/api.js";
import { comparePassword, hashPassword } from "@/lib/auth/password.js";
import { signJwt } from "@/lib/auth/jwt.js";
import { withAuthCookie, clearAuthCookie, getSession, refreshAuthCookie } from "@/lib/session.js";
import { requireAuth } from "@/lib/guards.js";
import {
  loginSchema,
  signupSchema,
  sendCodeSchema,
  resetPasswordSchema,
} from "@/lib/validations/auth.js";
import { getPublicErrorMessage, isDatabaseError } from "@/lib/errors.js";
import {
  issueVerificationCode,
  verifyCode,
  VerificationError,
  type VerificationPurpose,
} from "@/lib/auth/verification-code.js";
import { isEmailConfigured, isUndeliverableDevEmail, shouldExposeCodeInConsole } from "@/lib/email.js";
import { getAvatarUrl } from "@/lib/avatar.js";
import { loginRateLimit, sendCodeRateLimit, signupRateLimit } from "@/lib/auth/rate-limit.js";
import { isSignupAllowed } from "@/lib/auth/signup-policy.js";

export const authRouter = Router();

const AUTH_FAIL = "Email or password is wrong";

const purposeMap: Record<string, VerificationPurpose> = {
  login: "LOGIN",
  signup: "SIGNUP",
  reset_password: "RESET_PASSWORD",
};

authRouter.post("/send-code", sendCodeRateLimit, async (req, res) => {
  try {
    const parsed = sendCodeSchema.safeParse(req.body);
    if (!parsed.success) {
      return fail(res, parsed.error.issues[0]?.message ?? "Invalid payload");
    }

    const email = parsed.data.email.toLowerCase();
    const purpose = purposeMap[parsed.data.purpose];
    const user = await db.user.findUnique({ where: { email } });

    if (purpose === "SIGNUP") {
      const policy = isSignupAllowed(email);
      if (!policy.ok) return fail(res, policy.message, 403);
    }

    if ((purpose === "LOGIN" || purpose === "RESET_PASSWORD") && !user) {
      // Same shape as success to avoid email enumeration
      return ok(res, { sent: true, expiresInSec: 600 });
    }
    if (user && !user.isActive && purpose === "LOGIN") {
      return fail(res, "This account has been deactivated", 403);
    }

    // Signup with an existing email → send a login code instead of blocking
    const effectivePurpose = purpose === "SIGNUP" && user ? "LOGIN" : purpose;
    const result = await issueVerificationCode(email, effectivePurpose);
    const devMode =
      result.devMode ||
      !isEmailConfigured() ||
      isUndeliverableDevEmail(email) ||
      shouldExposeCodeInConsole(email);

    return ok(res, {
      sent: true,
      expiresInSec: result.expiresInSec,
      devMode,
      ...(purpose === "SIGNUP" && user
        ? {
            existingAccount: true,
            message: "An account with this email already exists. We sent a sign-in code instead.",
          }
        : {}),
    });
  } catch (error) {
    if (error instanceof VerificationError) {
      return fail(res, error.message, error.status);
    }
    const status = isDatabaseError(error) ? 503 : 500;
    return fail(res, getPublicErrorMessage(error), status);
  }
});

authRouter.post("/login", loginRateLimit, async (req, res) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return fail(res, parsed.error.issues[0]?.message ?? "Invalid payload");
    }

    const email = parsed.data.email.toLowerCase();

    const user = await db.user.findUnique({ where: { email } });
    if (!user || !user.passwordHash) return fail(res, AUTH_FAIL, 401);
    if (!user.isActive) return fail(res, "This account has been deactivated", 403);

    const valid = await comparePassword(parsed.data.password, user.passwordHash);
    if (!valid) return fail(res, AUTH_FAIL, 401);

    const token = signJwt({ sub: user.id, email: user.email, role: user.role });
    withAuthCookie(res, token);
    return ok(res, { id: user.id, email: user.email, role: user.role });
  } catch (error) {
    if (error instanceof VerificationError) {
      return fail(res, error.message, error.status);
    }
    const status = isDatabaseError(error) ? 503 : 500;
    return fail(res, getPublicErrorMessage(error), status);
  }
});

authRouter.post("/signup", signupRateLimit, async (req, res) => {
  try {
    const parsed = signupSchema.safeParse(req.body);
    if (!parsed.success) {
      return fail(res, parsed.error.issues[0]?.message ?? "Invalid payload");
    }

    const email = parsed.data.email.toLowerCase();
    const policy = isSignupAllowed(email);
    if (!policy.ok) return fail(res, policy.message, 403);

    await verifyCode(email, "SIGNUP", parsed.data.code);

    const existing = await db.user.findUnique({ where: { email } });
    if (existing) return fail(res, "Unable to create account", 409);

    const passwordHash = await hashPassword(parsed.data.password);
    const user = await db.$transaction(async (tx) => {
      const createdUser = await tx.user.create({
        data: {
          email,
          fullName: parsed.data.fullName,
          passwordHash,
          role: "EMPLOYEE",
        },
      });

      await tx.employee.create({
        data: {
          userId: createdUser.id,
          joiningDate: new Date(),
        },
      });

      return createdUser;
    });

    await db.conversation.ensureTeamMember(user.id);

    const token = signJwt({ sub: user.id, email: user.email, role: user.role });
    withAuthCookie(res, token);
    return ok(res, { id: user.id, email: user.email, role: user.role });
  } catch (error) {
    if (error instanceof VerificationError) {
      return fail(res, error.message, error.status);
    }
    const status = isDatabaseError(error) ? 503 : 500;
    return fail(res, getPublicErrorMessage(error), status);
  }
});

authRouter.post("/reset-password", async (req, res) => {
  try {
    const parsed = resetPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      return fail(res, parsed.error.issues[0]?.message ?? "Invalid payload");
    }

    const email = parsed.data.email.toLowerCase();
    await verifyCode(email, "RESET_PASSWORD", parsed.data.code);

    const user = await db.user.findUnique({ where: { email } });
    if (!user) return fail(res, "No account found for this email", 404);

    const passwordHash = await hashPassword(parsed.data.newPassword);
    await db.user.update({
      where: { id: user.id },
      data: { passwordHash },
    });

    return ok(res, { reset: true });
  } catch (error) {
    if (error instanceof VerificationError) {
      return fail(res, error.message, error.status);
    }
    const status = isDatabaseError(error) ? 503 : 500;
    return fail(res, getPublicErrorMessage(error), status);
  }
});

authRouter.post("/logout", (_req, res) => {
  clearAuthCookie(res);
  return res.json({ success: true });
});

authRouter.get("/me", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;

  const user = await db.user.findUnique({
    where: { id: auth.session.sub },
    select: { id: true, email: true, fullName: true, role: true, isActive: true, avatarPath: true },
  });
  if (!user) return fail(res, "Unauthorized", 401);

  return ok(res, {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    isActive: user.isActive,
    avatarUrl: getAvatarUrl(user.avatarPath),
  });
});

authRouter.post("/change-password", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;

  const currentPassword = String(req.body?.currentPassword ?? "");
  const newPassword = String(req.body?.newPassword ?? "");
  if (!currentPassword || newPassword.length < 8) {
    return fail(res, "New password must be at least 8 characters");
  }

  const user = await db.user.findUnique({ where: { id: auth.session.sub } });
  if (!user?.passwordHash) return fail(res, "Unable to update password", 400);

  const valid = await comparePassword(currentPassword, user.passwordHash);
  if (!valid) return fail(res, "Current password is incorrect", 401);

  const passwordHash = await hashPassword(newPassword);
  await db.user.update({
    where: { id: user.id },
    data: { passwordHash },
  });

  return ok(res, { updated: true });
});

authRouter.get("/session", (req, res) => {
  const session = getSession(req);
  if (!session) return fail(res, "Unauthorized", 401);
  refreshAuthCookie(res, session);
  return ok(res, session);
});

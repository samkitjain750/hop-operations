import { z } from "zod";

const verificationCode = z
  .string()
  .trim()
  .length(6, "Verification code must be 6 digits")
  .regex(/^\d{6}$/, "Verification code must be 6 digits");

export const signupSchema = z.object({
  fullName: z.string().trim().min(2, "Full name must be at least 2 characters"),
  email: z.string().trim().email("Please enter a valid email address"),
  password: z.string().min(6, "Password must be at least 6 characters"),
  code: verificationCode,
});

export const loginSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

export const sendCodeSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address"),
  purpose: z.enum(["login", "signup", "reset_password"]),
});

export const resetPasswordSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address"),
  code: verificationCode,
  newPassword: z.string().min(8, "Password must be at least 8 characters"),
});

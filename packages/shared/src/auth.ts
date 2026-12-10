import { z } from 'zod';

// Doit rester aligné sur l'enum Role du schéma Prisma.
export const roleSchema = z.enum(['OWNER', 'COLLABORATOR']);
export type Role = z.infer<typeof roleSchema>;

const emailSchema = z.string().trim().toLowerCase().email().max(254);
const passwordSchema = z.string().min(8).max(128);
const nameSchema = z.string().trim().min(1).max(120);

export const loginSchema = z.object({ email: emailSchema, password: z.string().min(1).max(128) });
export type LoginInput = z.infer<typeof loginSchema>;

export const registerSchema = z.object({
  organizationName: nameSchema,
  siret: z.string().regex(/^\d{14}$/).optional(),
  name: nameSchema,
  email: emailSchema,
  password: passwordSchema,
});
export type RegisterInput = z.infer<typeof registerSchema>;

/** Le patron invite par email ; l'invité choisit lui-même son nom et son mot de passe à l'acceptation. */
export const createInvitationSchema = z.object({ email: emailSchema, role: roleSchema });
export type CreateInvitationInput = z.infer<typeof createInvitationSchema>;

export const acceptInvitationSchema = z.object({ name: nameSchema, password: passwordSchema });
export type AcceptInvitationInput = z.infer<typeof acceptInvitationSchema>;

export const forgotPasswordSchema = z.object({ email: emailSchema });
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z.object({ token: z.string().min(1).max(128), newPassword: passwordSchema });
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export const verifyEmailSchema = z.object({ token: z.string().min(1).max(128) });
export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;

export const updateMemberRoleSchema = z.object({ role: roleSchema });
export type UpdateMemberRoleInput = z.infer<typeof updateMemberRoleSchema>;

export const authUserSchema = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string(),
  role: roleSchema,
  organizationId: z.string(),
  // Date côté API, chaîne ISO une fois sérialisée : le front ne teste que null / non null.
  emailVerifiedAt: z.date().nullable(),
});
export type AuthUser = z.infer<typeof authUserSchema>;

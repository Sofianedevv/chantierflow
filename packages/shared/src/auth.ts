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

export const createCollaboratorSchema = z.object({ name: nameSchema, email: emailSchema, password: passwordSchema });
export type CreateCollaboratorInput = z.infer<typeof createCollaboratorSchema>;

export const authUserSchema = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string(),
  role: roleSchema,
  organizationId: z.string(),
});
export type AuthUser = z.infer<typeof authUserSchema>;

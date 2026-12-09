import { Prisma } from '../generated/prisma/client.js';

/** Violation d'une contrainte d'unicité (email, SIRET…). */
export const isUniqueViolation = (e: unknown): boolean =>
  e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';

export const SESSION_COOKIE = 'access_token';
export const SESSION_TTL_SECONDS = 8 * 60 * 60;
/** Plafond des démos visiteurs actives : POST /auth/demo est public, il ne doit pas pouvoir remplir la base. */
export const MAX_ACTIVE_DEMOS = 500;
/** Démos par IP : de quoi relancer quelques fois, pas de quoi saturer MAX_ACTIVE_DEMOS seul. */
export const DEMO_THROTTLE = { limit: 5, ttl: 60 * 60 * 1000 };
export const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000;
export const EMAIL_VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;

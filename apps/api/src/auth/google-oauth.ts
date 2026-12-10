/** OpenID Connect Google, flux « authorization code » côté serveur (https://developers.google.com/identity/openid-connect/openid-connect). */
export const GOOGLE_STATE_COOKIE = 'google_oauth_state';
export const GOOGLE_STATE_TTL_SECONDS = 10 * 60;

export type GoogleProfile = { sub: string; email: string; name: string; givenName?: string; picture?: string };

/** Lu à chaque appel : sans clés, la connexion Google est simplement désactivée. */
export const googleEnabled = () => Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

// Passe par le proxy /api du front : le cookie de session est posé sur l'origine du site.
const callbackUrl = () => process.env.GOOGLE_CALLBACK_URL || `${process.env.WEB_URL ?? 'http://localhost:3000'}/api/auth/google/callback`;

export function googleAuthUrl(state: string): string {
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: callbackUrl(),
    response_type: 'code',
    scope: 'openid email profile',
    state,
    prompt: 'select_account',
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

/** Échange le code contre l'ID token et en extrait un profil à l'email vérifié ; lève une erreur sinon. */
export async function fetchGoogleProfile(code: string): Promise<GoogleProfile> {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: callbackUrl(),
      grant_type: 'authorization_code',
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Échange du code Google : HTTP ${res.status}`);
  const { id_token } = (await res.json()) as { id_token?: string };
  // Reçu directement de Google en HTTPS avec notre secret : la signature n'a pas à être revérifiée (OIDC Core 3.1.3.7), les claims si.
  const claims = JSON.parse(Buffer.from(id_token?.split('.')[1] ?? '', 'base64url').toString()) as Record<string, unknown>;
  const valid =
    ['https://accounts.google.com', 'accounts.google.com'].includes(claims.iss as string) &&
    claims.aud === process.env.GOOGLE_CLIENT_ID &&
    (claims.exp as number) * 1000 > Date.now() &&
    claims.email_verified === true &&
    typeof claims.sub === 'string' &&
    typeof claims.email === 'string';
  if (!valid) throw new Error('ID token Google invalide ou email non vérifié');
  const email = (claims.email as string).toLowerCase();
  return {
    sub: claims.sub as string,
    email,
    name: (claims.name as string | undefined) || email.split('@')[0],
    givenName: claims.given_name as string | undefined,
    picture: claims.picture as string | undefined,
  };
}

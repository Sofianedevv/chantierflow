import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import type { AuthUser } from '@chantierflow/shared';

export const tokenOf = (url: string) => url.split('/invitation/')[1];

/** Invite `email` depuis la session `owner` puis accepte l'invitation : renvoie la session du nouveau membre. */
export async function inviteMember(app: INestApplication<App>, owner: ReturnType<typeof request.agent>, email: string, role: AuthUser['role'] = 'COLLABORATOR') {
  const { url } = (await owner.post('/team/invitations').send({ email, role }).expect(201)).body as { url: string };
  const agent = request.agent(app.getHttpServer());
  const res = await agent.post(`/auth/invitations/${tokenOf(url)}/accept`).send({ name: 'Compagnon', password: 'motdepasse-e2e' }).expect(201);
  return { agent, user: res.body as AuthUser };
}

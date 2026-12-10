import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  it('/health (GET)', () => {
    return request(app.getHttpServer())
      .get('/health')
      .expect(200)
      .expect({ status: 'ok' });
  });

  // Rewrite /api du front : Host est celui de l'API, seule l'origine WEB_URL est acceptée sans Sec-Fetch-Site.
  it('trusts the front origin for state-changing requests behind the /api rewrite', async () => {
    const web = new URL(process.env.WEB_URL ?? 'http://localhost:3000').origin;
    await request(app.getHttpServer()).post('/auth/login').set('Origin', web).send({}).expect(400);
    await request(app.getHttpServer()).post('/auth/login').set('Origin', 'https://evil.example').send({}).expect(403);
  });

  afterEach(async () => {
    await app.close();
  });
});

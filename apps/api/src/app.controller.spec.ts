import { Test, TestingModule } from '@nestjs/testing';
import { healthSchema } from '@chantierflow/shared';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';

describe('AppController', () => {
  let appController: AppController;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [AppService],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  it('returns a health payload matching the shared schema', () => {
    expect(healthSchema.parse(appController.getHealth())).toEqual({ status: 'ok' });
  });
});

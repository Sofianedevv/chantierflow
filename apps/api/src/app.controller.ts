import { Controller, Get } from '@nestjs/common';
import type { Health } from '@chantierflow/shared';
import { AppService } from './app.service.js';
import { Public } from './auth/auth.decorators.js';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Public()
  @Get('health')
  getHealth(): Health {
    return this.appService.getHealth();
  }
}

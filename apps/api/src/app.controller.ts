import { Controller, Get } from '@nestjs/common';
import type { Health } from '@chantierflow/shared';
import { AppService } from './app.service.js';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get('health')
  getHealth(): Health {
    return this.appService.getHealth();
  }
}

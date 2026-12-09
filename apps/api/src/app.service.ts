import { Injectable } from '@nestjs/common';
import type { Health } from '@chantierflow/shared';

@Injectable()
export class AppService {
  getHealth(): Health {
    return { status: 'ok' };
  }
}

import { Injectable } from '@nestjs/common';
import type { Health } from '@telio/shared';

@Injectable()
export class AppService {
  getHealth(): Health {
    return { status: 'ok' };
  }
}

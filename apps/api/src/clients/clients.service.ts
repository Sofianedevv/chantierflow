import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class ClientsService {
  constructor(private readonly prisma: PrismaService) {}

  list(organizationId: string) {
    return this.prisma.client.findMany({
      where: { organizationId },
      select: { id: true, name: true, email: true, phone: true, address: true },
      orderBy: { name: 'asc' },
    });
  }
}

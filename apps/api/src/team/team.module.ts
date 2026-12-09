import { Module } from '@nestjs/common';
import { MailService } from '../common/mail/mail.service.js';
import { TeamController } from './team.controller.js';
import { TeamService } from './team.service.js';

@Module({ controllers: [TeamController], providers: [TeamService, MailService] })
export class TeamModule {}

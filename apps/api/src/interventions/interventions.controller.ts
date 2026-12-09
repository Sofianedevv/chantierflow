import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import {
  addInterventionNoteSchema,
  addInterventionPhotoSchema,
  type AddInterventionNoteInput,
  type AddInterventionPhotoInput,
  type AuthUser,
} from '@chantierflow/shared';
import { CurrentUser } from '../auth/auth.decorators.js';
import { InterventionsService } from './interventions.service.js';

/** Chantiers : ouverts aux OWNER et aux COLLABORATOR. */
@Controller('interventions')
export class InterventionsController {
  constructor(private readonly interventions: InterventionsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.interventions.list(user.organizationId);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.interventions.get(user.organizationId, id);
  }

  @Post(':id/notes')
  addNote(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body({ schema: addInterventionNoteSchema }) body: AddInterventionNoteInput) {
    return this.interventions.addNote(user.organizationId, id, body.text);
  }

  @Post(':id/photos')
  addPhoto(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body({ schema: addInterventionPhotoSchema }) body: AddInterventionPhotoInput) {
    return this.interventions.addPhoto(user.organizationId, id, body);
  }
}

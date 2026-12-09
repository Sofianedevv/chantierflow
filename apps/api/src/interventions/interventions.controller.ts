import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import {
  addInterventionNoteSchema,
  addInterventionPhotoSchema,
  requestPhotoUploadSchema,
  signReceptionSchema,
  updateInterventionStatusSchema,
  type AddInterventionNoteInput,
  type AddInterventionPhotoInput,
  type AuthUser,
  type RequestPhotoUploadInput,
  type SignReceptionInput,
  type UpdateInterventionStatusInput,
} from '@chantierflow/shared';
import { CurrentUser } from '../auth/auth.decorators.js';
import { InterventionsService } from './interventions.service.js';

/** Chantiers : ouverts aux OWNER et aux COLLABORATOR (montants masqués pour ces derniers). */
@Controller('interventions')
export class InterventionsController {
  constructor(private readonly interventions: InterventionsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.interventions.list(user.organizationId, user.role);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.interventions.get(user.organizationId, id, user.role);
  }

  @Patch(':id/status')
  updateStatus(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body({ schema: updateInterventionStatusSchema }) body: UpdateInterventionStatusInput) {
    return this.interventions.updateStatus(user.organizationId, id, body.status, user.role);
  }

  @Post(':id/notes')
  addNote(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body({ schema: addInterventionNoteSchema }) body: AddInterventionNoteInput) {
    return this.interventions.addNote(user.organizationId, id, body.text, user);
  }

  @Post(':id/photos/upload-url')
  requestPhotoUpload(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body({ schema: requestPhotoUploadSchema }) body: RequestPhotoUploadInput) {
    return this.interventions.requestPhotoUpload(user.organizationId, id, body);
  }

  @Post(':id/photos')
  addPhoto(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body({ schema: addInterventionPhotoSchema }) body: AddInterventionPhotoInput) {
    return this.interventions.addPhoto(user.organizationId, id, body, user.role);
  }

  @Delete(':id/photos/:photoId')
  deletePhoto(@CurrentUser() user: AuthUser, @Param('id') id: string, @Param('photoId') photoId: string) {
    return this.interventions.deletePhoto(user.organizationId, id, photoId, user.role);
  }

  @Post(':id/reception')
  signReception(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body({ schema: signReceptionSchema }) body: SignReceptionInput) {
    return this.interventions.signReception(user.organizationId, id, body, user);
  }

  @Get(':id/reception/pdf')
  receptionPdf(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.interventions.receptionPdf(user.organizationId, id);
  }
}

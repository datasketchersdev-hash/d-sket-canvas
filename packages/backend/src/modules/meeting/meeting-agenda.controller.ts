import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { MeetingAgendaService } from './meeting-agenda.service';

@UseGuards(JwtAuthGuard)
@Controller('meeting/:sessionId/agenda-diagram')
export class MeetingAgendaController {
  constructor(private readonly agendas: MeetingAgendaService) {}

  @Get()
  read(@Param('sessionId', ParseUUIDPipe) sessionId: string, @CurrentUser('id') userId: string) {
    return this.agendas.get(sessionId, userId);
  }

  @Post()
  @HttpCode(200)
  generate(@Param('sessionId', ParseUUIDPipe) sessionId: string, @CurrentUser('id') userId: string) {
    return this.agendas.generate(sessionId, userId);
  }
}

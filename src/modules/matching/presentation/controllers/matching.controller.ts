import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUserId } from '../../../../common/auth/index.js';
import { SessionGuard } from '../../../accounts/presentation/guards/session.guard.js';
import {
  ListProfilesResponseDto,
  PublicProfileResponseDto,
} from '../../../profiles/application/dto/public-profile-response.dto.js';
import {
  CreateInterestDto,
  InterestResponseDto,
  ListInterestsQueryDto,
  ListMatchesQueryDto,
  ListRoommatesQueryDto,
  MatchListResponseDto,
  MatchResponseDto,
  PendingInterestListResponseDto,
} from '../../application/dto/matching.dto.js';
import { MatchingService } from '../../application/services/matching.service.js';

@ApiTags('matching')
@Controller()
@UseGuards(SessionGuard)
export class MatchingController {
  constructor(private readonly matchingService: MatchingService) {}

  @Get('roommates')
  @ApiOperation({
    summary: 'Buscar roomies',
    description:
      'Perfiles descubribles con filtros de ciudad, zona, presupuesto, edad, ' +
      'hábitos, horario y fecha de mudanza. Respeta privacidad, bloqueos y ' +
      'descartes. No ordena por compatibilidad (módulo fuera de alcance).',
  })
  @ApiOkResponse({ type: ListProfilesResponseDto })
  listRoommates(
    @CurrentUserId() userId: string,
    @Query() query: ListRoommatesQueryDto,
  ): Promise<ListProfilesResponseDto> {
    return this.matchingService.listRoommates(userId, query);
  }

  @Get('roommates/:userId')
  @ApiOperation({
    summary: 'Ver perfil encontrado',
    description:
      'Proyección pública del candidato aplicando privacidad y bloqueos.',
  })
  @ApiOkResponse({ type: PublicProfileResponseDto })
  @ApiNotFoundResponse({ description: 'Perfil no descubrible.' })
  getRoommate(
    @CurrentUserId() userId: string,
    @Param('userId', new ParseUUIDPipe()) targetUserId: string,
  ): Promise<PublicProfileResponseDto> {
    return this.matchingService.getRoommate(userId, targetUserId);
  }

  @Post('interests')
  @ApiOperation({
    summary: 'Enviar interés o descartar perfil',
    description:
      'Interés mutuo crea un match, su conversación y notificaciones en una ' +
      'transacción. Requiere identidad verificada. Límite: 20 intereses/día; ' +
      'los descartes no lo consumen.',
  })
  @ApiCreatedResponse({ type: InterestResponseDto })
  @ApiBadRequestResponse({ description: 'Límite diario o par inválido.' })
  @ApiForbiddenResponse({ description: 'Identidad no verificada o bloqueo.' })
  @ApiNotFoundResponse({ description: 'Destinatario no elegible.' })
  setInterest(
    @CurrentUserId() userId: string,
    @Body() dto: CreateInterestDto,
  ): Promise<InterestResponseDto> {
    return this.matchingService.setInterest(userId, dto);
  }

  @Get('interests/received')
  @ApiOperation({ summary: 'Lista intereses pendientes recibidos' })
  listReceivedInterests(
    @CurrentUserId() userId: string,
    @Query() query: ListInterestsQueryDto,
  ): Promise<PendingInterestListResponseDto> {
    return this.matchingService.listReceivedInterests(userId, query);
  }

  @Get('interests/sent')
  @ApiOperation({ summary: 'Lista intereses pendientes enviados' })
  listSentInterests(
    @CurrentUserId() userId: string,
    @Query() query: ListInterestsQueryDto,
  ): Promise<PendingInterestListResponseDto> {
    return this.matchingService.listSentInterests(userId, query);
  }

  @Delete('interests/:targetUserId')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Revertir descarte',
    description: 'Elimina únicamente un descarte propio.',
  })
  @ApiBadRequestResponse({ description: 'No existe un descarte propio.' })
  revertDismiss(
    @CurrentUserId() userId: string,
    @Param('targetUserId', new ParseUUIDPipe()) targetUserId: string,
  ): Promise<void> {
    return this.matchingService.revertDismiss(userId, targetUserId);
  }

  @Get('matches')
  @ApiOperation({
    summary: 'Listar matches',
    description: 'Matches activos o deshechos del usuario, paginados por cursor.',
  })
  @ApiOkResponse({ type: MatchListResponseDto })
  listMatches(
    @CurrentUserId() userId: string,
    @Query() query: ListMatchesQueryDto,
  ): Promise<MatchListResponseDto> {
    return this.matchingService.listMatches(userId, query);
  }

  @Get('matches/:matchId')
  @ApiOperation({ summary: 'Consultar match' })
  @ApiOkResponse({ type: MatchResponseDto })
  @ApiForbiddenResponse({ description: 'No es participante del match.' })
  @ApiNotFoundResponse({ description: 'Match no encontrado.' })
  getMatch(
    @CurrentUserId() userId: string,
    @Param('matchId', new ParseUUIDPipe()) matchId: string,
  ): Promise<MatchResponseDto> {
    return this.matchingService.getMatch(userId, matchId);
  }

  @Post('matches/:matchId/unmatch')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Deshacer match',
    description:
      'Marca el match como `unmatched`, registra quién lo deshizo y cierra la ' +
      'conversación en la misma transacción. Sin reactivación en el MVP.',
  })
  @ApiOkResponse({ type: MatchResponseDto })
  @ApiForbiddenResponse({ description: 'No es participante del match.' })
  @ApiNotFoundResponse({ description: 'Match no encontrado.' })
  @ApiConflictResponse({ description: 'El match ya estaba deshecho.' })
  unmatch(
    @CurrentUserId() userId: string,
    @Param('matchId', new ParseUUIDPipe()) matchId: string,
  ): Promise<MatchResponseDto> {
    return this.matchingService.unmatch(userId, matchId);
  }
}

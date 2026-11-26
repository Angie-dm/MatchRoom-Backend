import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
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
  BlockedUsersResponseDto,
  BlockResponseDto,
  CreateReportDto,
  ReportResponseDto,
  SafetyGuideDto,
} from '../../application/dto/safety.dto.js';
import { SafetyService } from '../../application/services/safety.service.js';

@ApiTags('safety')
@Controller()
@UseGuards(SessionGuard)
export class SafetyController {
  constructor(private readonly safetyService: SafetyService) {}

  @Post('users/:userId/block')
  @ApiOperation({
    summary: 'Bloquear usuario',
    description:
      'El bloqueo es recíproco para búsqueda, intereses y chat. Cierra las ' +
      'conversaciones compartidas y deshace los matches activos.',
  })
  @ApiOkResponse({ type: BlockResponseDto })
  @ApiBadRequestResponse({ description: 'No se puede bloquear a sí mismo.' })
  @ApiNotFoundResponse({ description: 'Usuario no encontrado.' })
  blockUser(
    @CurrentUserId() userId: string,
    @Param('userId', new ParseUUIDPipe()) targetUserId: string,
  ): Promise<BlockResponseDto> {
    return this.safetyService.blockUser(userId, targetUserId);
  }

  @Get('users/me/blocks')
  @ApiOperation({ summary: 'Listar usuarios bloqueados' })
  @ApiOkResponse({ type: BlockedUsersResponseDto })
  listBlocks(
    @CurrentUserId() userId: string,
  ): Promise<BlockedUsersResponseDto> {
    return this.safetyService.listBlocks(userId);
  }

  @Delete('users/:userId/block')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Desbloquear usuario',
    description: 'Elimina únicamente el bloqueo creado por el usuario actual.',
  })
  @ApiNotFoundResponse({ description: 'Bloqueo no encontrado.' })
  unblockUser(
    @CurrentUserId() userId: string,
    @Param('userId', new ParseUUIDPipe()) targetUserId: string,
  ): Promise<void> {
    return this.safetyService.unblockUser(userId, targetUserId);
  }

  @Post('reports')
  @ApiOperation({
    summary: 'Reportar usuario, propiedad o mensaje',
    description:
      'Un reporte apunta a exactamente un objetivo. La evidencia debe ser ' +
      'una imagen propia de tipo `report_evidence`. El reporte es una señal, ' +
      'no una sanción automática.',
  })
  @ApiCreatedResponse({ type: ReportResponseDto })
  @ApiBadRequestResponse({ description: 'Objetivo inválido o múltiple.' })
  @ApiForbiddenResponse({ description: 'Evidencia no autorizada.' })
  @ApiNotFoundResponse({ description: 'Objetivo no encontrado.' })
  createReport(
    @CurrentUserId() userId: string,
    @Body() dto: CreateReportDto,
  ): Promise<ReportResponseDto> {
    return this.safetyService.createReport(userId, dto);
  }

  @Get('content/safety-guides')
  @ApiOperation({
    summary: 'Consejos de seguridad',
    description:
      'Contenido estático del MVP sobre contacto, visitas y anticipos.',
  })
  @ApiOkResponse({ type: SafetyGuideDto, isArray: true })
  getSafetyGuides(): readonly SafetyGuideDto[] {
    return this.safetyService.getSafetyGuides();
  }
}

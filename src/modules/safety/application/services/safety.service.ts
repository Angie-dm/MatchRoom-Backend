import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, type Repository } from 'typeorm';
import { ChatService } from '../../../chat/application/services/chat.service.js';
import { MatchingService } from '../../../matching/application/services/matching.service.js';
import { Report, UserBlock } from '../../domain/entities/index.js';
import type {
  BlockedUsersResponseDto,
  BlockResponseDto,
  CreateReportDto,
  ReportResponseDto,
  SafetyGuideDto,
} from '../dto/safety.dto.js';

interface BlockedUserRow {
  user_id: string;
  first_name: string | null;
  last_name: string | null;
  photo_asset_id: string | null;
  created_at: Date;
  status: string;
}

const SAFETY_GUIDES: readonly SafetyGuideDto[] = [
  {
    title: 'Antes de conocer a alguien',
    sections: [
      {
        title: 'Contacto inicial',
        items: [
          'Conversa primero por la app y mantén ahí el historial de la charla.',
          'No compartas documentos, contraseñas ni datos bancarios por chat.',
          'Desconfía de presión para salir de la app de inmediato.',
        ],
      },
      {
        title: 'Visitas al inmueble',
        items: [
          'Visita en horario de luz y, si es posible, acompañado.',
          'Confirma la identidad del arrendador y la propiedad antes de pagar.',
          'No entregues llaves, efectivo ni depósitos a desconocidos.',
        ],
      },
    ],
  },
  {
    title: 'Pagos y anticipos',
    sections: [
      {
        title: 'Señales y rentas',
        items: [
          'Nunca envíes un anticipo sin contrato y comprobante.',
          'Prefiere métodos de pago rastreables a nombre del arrendador.',
          'Verifica que el anuncio, el contrato y el cobro correspondan a la misma persona.',
        ],
      },
      {
        title: 'Si algo sale mal',
        items: [
          'Reporta el perfil, anuncio o mensaje sospechoso desde la app.',
          'Bloquea a la otra persona para evitar nuevo contacto.',
          'Anota fecha, hora y comprobantes; contacta a las autoridades si hay riesgo.',
        ],
      },
    ],
  },
];

/**
 * Safety bounded context: blocking and reports. Reports are signals only; this
 * service never applies automatic sanctions.
 */
@Injectable()
export class SafetyService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectRepository(Report) private readonly reports: Repository<Report>,
    @InjectRepository(UserBlock) private readonly blocks: Repository<UserBlock>,
    private readonly matching: MatchingService,
    private readonly chat: ChatService,
  ) {}

  async blockUser(
    userId: string,
    targetUserId: string,
  ): Promise<BlockResponseDto> {
    if (userId === targetUserId) {
      throw new BadRequestException('You cannot block yourself');
    }

    const blockedAt = await this.dataSource.transaction(async (manager) => {
      const targets = await manager.query<Array<{ id: string; status: string }>>(
        'SELECT id::text AS id, status FROM users WHERE id = $1 FOR UPDATE',
        [targetUserId],
      );
      if (!targets[0] || targets[0].status !== 'active') {
        throw new NotFoundException('User not found');
      }

      const inserted = await manager.query<Array<{ created_at: Date }>>(
        `
          INSERT INTO user_blocks (blocker_id, blocked_id, created_at)
          VALUES ($1, $2, now())
          ON CONFLICT (blocker_id, blocked_id) DO NOTHING
          RETURNING created_at
        `,
        [userId, targetUserId],
      );

      if (inserted.length === 0) {
        const existing = await manager.query<Array<{ created_at: Date }>>(
          `SELECT created_at FROM user_blocks
           WHERE blocker_id = $1 AND blocked_id = $2`,
          [userId, targetUserId],
        );
        return existing[0]?.created_at ?? new Date();
      }

      // A block removes every signal and connection with the other account,
      // in both directions, and closes their conversations.
      await manager.query(
        `DELETE FROM user_interests
         WHERE (from_user_id = $1 AND to_user_id = $2)
            OR (from_user_id = $2 AND to_user_id = $1)`,
        [userId, targetUserId],
      );
      await this.matching.unmatchBetweenUsers(
        userId,
        userId,
        targetUserId,
        manager,
      );
      await this.chat.closeBetweenUsers(
        userId,
        targetUserId,
        'blocked',
        manager,
      );

      return inserted[0].created_at;
    });

    return {
      blockedUserId: targetUserId,
      blockedAt: blockedAt.toISOString(),
    };
  }

  async listBlocks(userId: string): Promise<BlockedUsersResponseDto> {
    const rows = await this.dataSource.query<BlockedUserRow[]>(
      `
        SELECT
          u.id::text AS user_id,
          p.first_name,
          p.last_name,
          p.photo_asset_id::text AS photo_asset_id,
          b.created_at,
          u.status
        FROM user_blocks b
        JOIN users u ON u.id = b.blocked_id
        LEFT JOIN profiles p ON p.user_id = u.id
        WHERE b.blocker_id = $1
        ORDER BY b.created_at DESC
      `,
      [userId],
    );

    return {
      data: rows.map((row) => ({
        userId: row.user_id,
        firstName: row.first_name,
        lastName: row.last_name,
        photoAssetId: row.photo_asset_id,
        blockedAt: row.created_at.toISOString(),
      })),
    };
  }

  async unblockUser(userId: string, targetUserId: string): Promise<void> {
    const deleted = await this.blocks.delete({
      blockerId: userId,
      blockedId: targetUserId,
    });

    if (deleted.affected === 0) {
      throw new NotFoundException('Block not found');
    }
  }

  async createReport(
    userId: string,
    input: CreateReportDto,
  ): Promise<ReportResponseDto> {
    const targets = [
      input.targetUserId,
      input.targetPropertyId,
      input.targetMessageId,
    ].filter((value): value is string => Boolean(value));

    if (targets.length !== 1) {
      throw new BadRequestException('A report must have exactly one target');
    }

    await this.validateTarget(userId, input);
    if (input.evidenceAssetId) {
      await this.validateEvidence(userId, input.evidenceAssetId);
    }

    const report = this.reports.create({
      reporterId: userId,
      targetType: input.targetType,
      targetUserId: input.targetUserId ?? null,
      targetPropertyId: input.targetPropertyId ?? null,
      targetMessageId: input.targetMessageId ?? null,
      reason: input.reason,
      comment: input.comment?.trim() || null,
      evidenceAssetId: input.evidenceAssetId ?? null,
      status: 'open',
      resolvedAt: null,
    });
    const saved = await this.reports.save(report);

    return {
      id: saved.id,
      targetType: saved.targetType,
      reason: saved.reason,
      status: saved.status,
      createdAt: saved.createdAt.toISOString(),
    };
  }

  getSafetyGuides(): readonly SafetyGuideDto[] {
    return SAFETY_GUIDES;
  }

  private async validateTarget(
    userId: string,
    input: CreateReportDto,
  ): Promise<void> {
    if (
      (input.targetType === 'user' && !input.targetUserId) ||
      (input.targetType === 'property' && !input.targetPropertyId) ||
      (input.targetType === 'message' && !input.targetMessageId)
    ) {
      throw new BadRequestException(
        'targetType and the provided target id must match',
      );
    }

    if (input.targetType === 'user' && input.targetUserId) {
      if (input.targetUserId === userId) {
        throw new BadRequestException('You cannot report yourself');
      }
      const rows = await this.dataSource.query<Array<{ id: string }>>(
        'SELECT id::text AS id FROM users WHERE id = $1 AND status = $2',
        [input.targetUserId, 'active'],
      );
      if (rows.length === 0) {
        throw new NotFoundException('Target user not found');
      }
      return;
    }

    if (input.targetType === 'property' && input.targetPropertyId) {
      const rows = await this.dataSource.query<Array<{ id: string }>>(
        `SELECT id::text AS id FROM properties
         WHERE id = $1 AND deleted_at IS NULL`,
        [input.targetPropertyId],
      );
      if (rows.length === 0) {
        throw new NotFoundException('Target property not found');
      }
      return;
    }

    if (input.targetType === 'message' && input.targetMessageId) {
      const rows = await this.dataSource.query<
        Array<{ sender_id: string; participant: boolean }>
      >(
        `
          SELECT m.sender_id::text AS sender_id,
                 EXISTS (
                   SELECT 1 FROM conversation_participants cp
                   WHERE cp.conversation_id = m.conversation_id
                     AND cp.user_id = $2
                 ) AS participant
          FROM messages m
          WHERE m.id = $1
        `,
        [input.targetMessageId, userId],
      );
      const message = rows[0];

      if (!message || !message.participant) {
        throw new NotFoundException('Target message not found');
      }
      if (message.sender_id === userId) {
        throw new BadRequestException('You cannot report your own message');
      }
    }
  }

  private async validateEvidence(
    userId: string,
    evidenceAssetId: string,
  ): Promise<void> {
    const rows = await this.dataSource.query<Array<{ id: string }>>(
      `SELECT id::text AS id FROM media_assets
       WHERE id = $1
         AND owner_user_id = $2
         AND kind = 'report_evidence'
         AND deleted_at IS NULL`,
      [evidenceAssetId, userId],
    );

    if (rows.length === 0) {
      throw new ForbiddenException(
        'evidenceAssetId must reference your own report evidence image',
      );
    }
  }
}

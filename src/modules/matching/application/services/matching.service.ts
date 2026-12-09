import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { isUUID } from 'class-validator';
import { DataSource, type EntityManager } from 'typeorm';
import {
  decodeCursor,
  encodeCursor,
} from '../../../../common/pagination/cursor.js';
import { ChatService } from '../../../chat/application/services/chat.service.js';
import { Notification } from '../../../notifications/domain/entities/index.js';
import { NotificationsService } from '../../../notifications/application/services/notifications.service.js';
import {
  ListProfilesResponseDto,
  PublicProfileResponseDto,
} from '../../../profiles/application/dto/public-profile-response.dto.js';
import { PublicProfilesService } from '../../../profiles/application/services/public-profiles.service.js';
import { MediaAssetsService } from '../../../media/application/services/media-assets.service.js';
import type {
  CreateInterestDto,
  InterestResponseDto,
  ListInterestsQueryDto,
  ListMatchesQueryDto,
  ListRoommatesQueryDto,
  MatchListResponseDto,
  MatchResponseDto,
  PendingInterestListResponseDto,
} from '../dto/matching.dto.js';

/**
 * The document leaves the exact value open; 20/day is enough for an MVP and is
 * applied only to `interested` actions (never to dismissals).
 */
const DAILY_INTEREST_LIMIT = 20;
// Keep eligibility consistent with PublicProfilesService. The normal
// onboarding reaches 67% when optional phone, photo and amenities are absent.
const MINIMUM_DISCOVERY_COMPLETENESS = 67;

interface MatchRow {
  id: string;
  status: 'active' | 'unmatched';
  matched_at: Date;
  unmatched_at: Date | null;
  user_a_id: string;
  user_b_id: string;
  other_user_id: string;
  first_name: string | null;
  last_name: string | null;
  photo_asset_id: string | null;
  conversation_id: string | null;
}

interface InterestRow {
  action: 'interested' | 'dismissed';
}

interface PendingInterestRow {
  user_id: string;
  interested_at: Date;
}

interface CountRow {
  count: string;
}

function normalizePair(
  userAId: string,
  userBId: string,
): [string, string] {
  return userAId < userBId ? [userAId, userBId] : [userBId, userAId];
}

/**
 * Matching bounded context. Discovery is delegated to ProfilesModule so the
 * privacy/discoverability predicate has a single implementation.
 */
@Injectable()
export class MatchingService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly profiles: PublicProfilesService,
    private readonly mediaAssets: MediaAssetsService,
    private readonly chat: ChatService,
    private readonly notifications: NotificationsService,
  ) {}

  listRoommates(
    userId: string,
    query: ListRoommatesQueryDto,
  ): Promise<ListProfilesResponseDto> {
    return this.profiles.listProfiles(userId, query);
  }

  async getRoommate(
    userId: string,
    targetUserId: string,
  ): Promise<PublicProfileResponseDto> {
    if (!isUUID(targetUserId)) {
      throw new BadRequestException('Invalid userId');
    }
    try {
      return await this.profiles.getPublicProfile(userId, targetUserId);
    } catch (error) {
      if (!(error instanceof NotFoundException)) {
        throw error;
      }

      // A profile may be absent from discovery after its owner changes a
      // search setting or when a historic interest predates legal-consent
      // storage. A pending interest or active match is an already-authorized
      // relationship, so resolve it through the relation-aware projection.
      // That projection still verifies active accounts, blocks and restrictive
      // verified-only visibility before returning any public data.
      return this.profiles.getPublicProfileForInterest(userId, targetUserId);
    }
  }

  listReceivedInterests(
    userId: string,
    query: ListInterestsQueryDto,
  ): Promise<PendingInterestListResponseDto> {
    return this.listPendingInterests(userId, 'received', query.limit);
  }

  listSentInterests(
    userId: string,
    query: ListInterestsQueryDto,
  ): Promise<PendingInterestListResponseDto> {
    return this.listPendingInterests(userId, 'sent', query.limit);
  }

  async setInterest(
    userId: string,
    input: CreateInterestDto,
  ): Promise<InterestResponseDto> {
    const targetUserId = input.targetUserId;

    if (userId === targetUserId) {
      throw new BadRequestException('You cannot send an interest to yourself');
    }
    await this.assertVerifiedUser(userId);
    await this.assertEligibleTarget(targetUserId);

    if (await this.isBlocked(userId, targetUserId)) {
      throw new ForbiddenException(
        'A block prevents interest between these users',
      );
    }

    const startOfUtcDay = new Date();
    startOfUtcDay.setUTCHours(0, 0, 0, 0);

    const outcome = await this.dataSource.transaction(async (manager) => {
      const [existing] = await manager.query<InterestRow[]>(
        `SELECT action FROM user_interests
         WHERE from_user_id = $1 AND to_user_id = $2`,
        [userId, targetUserId],
      );

      const dailyCount = await this.countDailyInterests(
        manager,
        userId,
        startOfUtcDay,
      );
      const isNewInterest =
        input.action === 'interested' && existing?.action !== 'interested';

      if (isNewInterest) {
        if (dailyCount >= DAILY_INTEREST_LIMIT) {
          throw new BadRequestException(
            `Daily interest limit reached (${DAILY_INTEREST_LIMIT})`,
          );
        }
      }
      // Repeated requests for an existing interest are idempotent: they do
      // not consume a second daily slot.
      const dailyRemaining = Math.max(
        0,
        DAILY_INTEREST_LIMIT - dailyCount - (isNewInterest ? 1 : 0),
      );

      await manager.query(
        `
          INSERT INTO user_interests (
            from_user_id, to_user_id, action, created_at, updated_at
          )
          VALUES ($1, $2, $3, now(), now())
          ON CONFLICT (from_user_id, to_user_id)
          DO UPDATE SET action = EXCLUDED.action, updated_at = now()
        `,
        [userId, targetUserId, input.action],
      );

      if (input.action !== 'interested') {
        return {
          action: input.action,
          matched: false,
          matchId: null,
          conversationId: null,
          dailyRemaining,
          pushRecipients: [],
        };
      }

      const [reverse] = await manager.query<InterestRow[]>(
        `SELECT action FROM user_interests
         WHERE from_user_id = $1 AND to_user_id = $2`,
        [targetUserId, userId],
      );

      if (reverse?.action !== 'interested') {
        if (isNewInterest) {
          await this.createInterestNotification(manager, targetUserId, userId);
        }
        return {
          action: input.action,
          matched: false,
          matchId: null,
          conversationId: null,
          dailyRemaining,
          pushRecipients: [],
        };
      }

      const [userAId, userBId] = normalizePair(userId, targetUserId);
      const inserted = await manager.query<Array<{ id: string }>>(
        `
          INSERT INTO matches (user_a_id, user_b_id, status, matched_at)
          VALUES ($1, $2, 'active', now())
          ON CONFLICT (user_a_id, user_b_id) DO NOTHING
          RETURNING id::text AS id
        `,
        [userAId, userBId],
      );

      let matchId: string | null = null;
      let matched = false;

      if (inserted.length > 0) {
        matchId = inserted[0].id;
        matched = true;

        await this.chat.createRoommateConversation(
          matchId,
          userAId,
          userBId,
          manager,
        );

        const notifications: Notification[] = [];
        const pushRecipients: string[] = [];
        if (await this.isInAppNotificationEnabled(manager, userAId, 'new_match')) {
          notifications.push(manager.getRepository(Notification).create({ userId: userAId, kind: 'new_match', data: { matchId, otherUserId: userBId } }));
          pushRecipients.push(userAId);
        }
        if (await this.isInAppNotificationEnabled(manager, userBId, 'new_match')) {
          notifications.push(manager.getRepository(Notification).create({ userId: userBId, kind: 'new_match', data: { matchId, otherUserId: userAId } }));
          pushRecipients.push(userBId);
        }
        if (notifications.length) await manager.getRepository(Notification).save(notifications);
        return { action: input.action, matched, matchId, conversationId: await this.findConversationId(manager, matchId), dailyRemaining, pushRecipients };
      } else {
        const [existingMatch] = await manager.query<
          Array<{ id: string; status: 'active' | 'unmatched' }>
        >(
          `SELECT id::text AS id, status FROM matches
           WHERE user_a_id = $1 AND user_b_id = $2`,
          [userAId, userBId],
        );

        if (existingMatch?.status === 'active') {
          matchId = existingMatch.id;
          matched = true;
          await this.chat.createRoommateConversation(
            matchId,
            userAId,
            userBId,
            manager,
          );
        }
      }

      const conversationId = matchId
        ? await this.findConversationId(manager, matchId)
        : null;

      return {
        action: input.action,
        matched,
        matchId,
        conversationId,
        dailyRemaining,
        pushRecipients: [],
      };
    });
    for (const recipientId of outcome.pushRecipients) {
      void this.notifications.sendFcm(recipientId, { title: '¡Nuevo match!', body: 'Una persona también quiere conectar contigo.', path: outcome.conversationId ? `/mensajes/${outcome.conversationId}` : '/explorar', tag: `match-${outcome.matchId}` });
    }
    const { pushRecipients: _pushRecipients, ...response } = outcome;
    return response;
  }

  async revertDismiss(userId: string, targetUserId: string): Promise<void> {
    if (userId === targetUserId) {
      throw new BadRequestException('Invalid target user');
    }

    const deleted = await this.dataSource.query<Array<{ id: string }>>(
      `DELETE FROM user_interests
       WHERE from_user_id = $1 AND to_user_id = $2 AND action = 'dismissed'
       RETURNING id::text AS id`,
      [userId, targetUserId],
    );

    if (deleted.length === 0) {
      throw new BadRequestException(
        'Only one of your own dismissed profiles can be reverted',
      );
    }
  }

  async listMatches(
    userId: string,
    query: ListMatchesQueryDto,
  ): Promise<MatchListResponseDto> {
    const cursor = this.readMatchCursor(query.cursor);
    const rows = await this.dataSource.query<MatchRow[]>(
      `
        SELECT
          m.id::text AS id,
          m.status,
          m.matched_at,
          m.unmatched_at,
          m.user_a_id::text AS user_a_id,
          m.user_b_id::text AS user_b_id,
          CASE WHEN m.user_a_id = $1 THEN m.user_b_id ELSE m.user_a_id END
            AS other_user_id,
          p.first_name,
          p.last_name,
          CASE WHEN COALESCE(ps.show_photo, true) THEN p.photo_asset_id::text
               ELSE NULL END AS photo_asset_id,
          c.id::text AS conversation_id
        FROM matches m
        LEFT JOIN profiles p
          ON p.user_id = CASE WHEN m.user_a_id = $1 THEN m.user_b_id
                              ELSE m.user_a_id END
        LEFT JOIN privacy_settings ps ON ps.user_id = p.user_id
        LEFT JOIN conversations c ON c.match_id = m.id
        WHERE (m.user_a_id = $1 OR m.user_b_id = $1)
          AND m.status = $2
          AND (
            $3::timestamptz IS NULL
            OR m.matched_at < $3::timestamptz
            OR (m.matched_at = $3::timestamptz AND m.id::text < $4)
          )
        ORDER BY m.matched_at DESC, m.id DESC
        LIMIT $5
      `,
      [
        userId,
        query.status,
        cursor?.matchedAt ?? null,
        cursor?.id ?? null,
        query.limit + 1,
      ],
    );

    const hasMore = rows.length > query.limit;
    const page = hasMore ? rows.slice(0, query.limit) : rows;
    const last = page.at(-1);

    const photoUrls = await this.mediaAssets.getApprovedProfilePhotoUrls(
      page.map((row) => row.photo_asset_id).filter((id): id is string => id !== null),
    );
    return {
      data: page.map((row) => this.toMatchDto(row, photoUrls)),
      nextCursor:
        hasMore && last
          ? encodeCursor({ m: last.matched_at.toISOString(), i: last.id })
          : null,
    };
  }

  async getMatch(userId: string, matchId: string): Promise<MatchResponseDto> {
    const row = await this.findMatchRow(matchId, userId);
    if (!row) {
      throw new NotFoundException('Match not found');
    }
    this.assertParticipant(userId, row);
    const photoUrls = await this.mediaAssets.getApprovedProfilePhotoUrls(
      row.photo_asset_id ? [row.photo_asset_id] : [],
    );
    return this.toMatchDto(row, photoUrls);
  }

  async unmatch(userId: string, matchId: string): Promise<MatchResponseDto> {
    await this.dataSource.transaction(async (manager) => {
      const rows = await manager.query<MatchRow[]>(
        'SELECT * FROM matches WHERE id = $1 FOR UPDATE',
        [matchId],
      );
      const match = rows[0];

      if (!match) {
        throw new NotFoundException('Match not found');
      }
      this.assertParticipant(userId, match);

      const updated = await manager.query<Array<{ id: string }>>(
        `
          UPDATE matches
          SET status = 'unmatched', unmatched_by = $2, unmatched_at = now()
          WHERE id = $1 AND status = 'active'
          RETURNING id::text AS id
        `,
        [matchId, userId],
      );

      if (updated.length > 0) {
        await this.chat.closeForMatch(matchId, 'unmatched', manager);
      }
    });

    return this.getMatch(userId, matchId);
  }

  /**
   * Hook used by SafetyModule when a block is created. The conversation is
   * closed with `blocked` by the caller so the reason stays accurate.
   */
  async unmatchBetweenUsers(
    actorId: string,
    firstUserId: string,
    secondUserId: string,
    manager?: EntityManager,
  ): Promise<string[]> {
    const [userAId, userBId] = normalizePair(firstUserId, secondUserId);
    const run = async (entityManager: EntityManager): Promise<string[]> => {
      const rows = await entityManager.query<Array<{ id: string }>>(
        `
          UPDATE matches
          SET status = 'unmatched', unmatched_by = $3, unmatched_at = now()
          WHERE user_a_id = $1 AND user_b_id = $2 AND status = 'active'
          RETURNING id::text AS id
        `,
        [userAId, userBId, actorId],
      );
      return rows.map((row) => row.id);
    };

    return manager ? run(manager) : this.dataSource.transaction(run);
  }

  private async countDailyInterests(
    manager: EntityManager,
    userId: string,
    since: Date,
  ): Promise<number> {
    const [row] = await manager.query<CountRow[]>(
      `SELECT COUNT(*)::text AS count
       FROM user_interests
       WHERE from_user_id = $1 AND action = 'interested' AND created_at >= $2`,
      [userId, since],
    );
    return Number(row?.count ?? 0);
  }

  private async listPendingInterests(
    userId: string,
    direction: 'received' | 'sent',
    limit: number,
  ): Promise<PendingInterestListResponseDto> {
    const sourceColumn = direction === 'received' ? 'from_user_id' : 'to_user_id';
    const ownerColumn = direction === 'received' ? 'to_user_id' : 'from_user_id';
    const rows = await this.dataSource.query<PendingInterestRow[]>(
      `SELECT ui.${sourceColumn}::text AS user_id, ui.updated_at AS interested_at
       FROM user_interests ui
       WHERE ui.${ownerColumn} = $1
         AND ui.action = 'interested'
         AND NOT EXISTS (
           SELECT 1 FROM matches m
           WHERE m.status = 'active'
             AND ((m.user_a_id = ui.from_user_id AND m.user_b_id = ui.to_user_id)
               OR (m.user_a_id = ui.to_user_id AND m.user_b_id = ui.from_user_id))
         )
         AND NOT EXISTS (
           SELECT 1 FROM user_blocks b
           WHERE (b.blocker_id = $1 AND b.blocked_id = ui.${sourceColumn})
              OR (b.blocker_id = ui.${sourceColumn} AND b.blocked_id = $1)
         )
       ORDER BY ui.updated_at DESC
       LIMIT $2`,
      [userId, limit],
    );

    const data = await Promise.all(
      rows.map(async (row) => {
        try {
          return {
            // A pending interest is an explicit relationship. Using the
            // discovery projection here used to hide valid historic interests
            // when a sender had not yet stored its search-consent record.
            profile: await this.profiles.getPublicProfileForInterest(
              userId,
              row.user_id,
            ),
            interestedAt: row.interested_at.toISOString(),
          };
        } catch (error) {
          if (error instanceof NotFoundException) return null;
          throw error;
        }
      }),
    );
    return { data: data.filter((item) => item !== null) };
  }

  private async createInterestNotification(
    manager: EntityManager,
    recipientId: string,
    actorId: string,
  ): Promise<void> {
    if (!(await this.isInAppNotificationEnabled(manager, recipientId, 'new_match'))) {
      return;
    }
    const [actor] = await manager.query<
      Array<{ first_name: string | null; last_name: string | null }>
    >(
      `SELECT first_name, last_name FROM profiles WHERE user_id = $1`,
      [actorId],
    );
    const data = {
      event: 'interest_received',
      actorUserId: actorId,
      actorFirstName: actor?.first_name ?? null,
      actorLastName: actor?.last_name ?? null,
    };
    await manager.query(
      `INSERT INTO notifications (user_id, kind, data)
       SELECT $1, 'new_match', $2::jsonb
       WHERE NOT EXISTS (
         SELECT 1 FROM notifications n
         WHERE n.user_id = $1
           AND n.kind = 'new_match'
           AND n.data @> $2::jsonb
       )`,
      [recipientId, JSON.stringify(data)],
    );
  }

  private async isInAppNotificationEnabled(
    manager: EntityManager,
    userId: string,
    kind: 'new_match' | 'new_message',
  ): Promise<boolean> {
    const [row] = await manager.query<Array<{ enabled: boolean }>>(
      `SELECT enabled FROM notification_preferences
       WHERE user_id = $1 AND notification_kind = $2 AND channel = 'in_app'`,
      [userId, kind],
    );
    return row?.enabled ?? true;
  }

  private async findConversationId(
    manager: EntityManager,
    matchId: string,
  ): Promise<string | null> {
    const rows = await manager.query<Array<{ id: string }>>(
      'SELECT id::text AS id FROM conversations WHERE match_id = $1',
      [matchId],
    );
    return rows[0]?.id ?? null;
  }

  private async findMatchRow(
    matchId: string,
    requesterId: string,
  ): Promise<MatchRow | undefined> {
    if (!isUUID(matchId)) {
      throw new BadRequestException('Invalid matchId');
    }

    const rows = await this.dataSource.query<MatchRow[]>(
      `
        SELECT
          m.id::text AS id,
          m.status,
          m.matched_at,
          m.unmatched_at,
          m.user_a_id::text AS user_a_id,
          m.user_b_id::text AS user_b_id,
          CASE WHEN m.user_a_id = $2 THEN m.user_b_id ELSE m.user_a_id END
            AS other_user_id,
          p.first_name,
          p.last_name,
          CASE WHEN COALESCE(ps.show_photo, true) THEN p.photo_asset_id::text
               ELSE NULL END AS photo_asset_id,
          c.id::text AS conversation_id
        FROM matches m
        LEFT JOIN profiles p
          ON p.user_id = CASE WHEN m.user_a_id = $2 THEN m.user_b_id
                              ELSE m.user_a_id END
        LEFT JOIN privacy_settings ps ON ps.user_id = p.user_id
        LEFT JOIN conversations c ON c.match_id = m.id
        WHERE m.id = $1
      `,
      [matchId, requesterId],
    );

    return rows[0];
  }

  private assertParticipant(userId: string, match: MatchRow): void {
    if (userId !== match.user_a_id && userId !== match.user_b_id) {
      throw new ForbiddenException('You are not a participant of this match');
    }
  }

  private toMatchDto(row: MatchRow, photoUrls: Map<string, string>): MatchResponseDto {
    return {
      id: row.id,
      status: row.status,
      matchedAt: row.matched_at.toISOString(),
      unmatchedAt: row.unmatched_at?.toISOString() ?? null,
      otherUser: {
        userId: row.other_user_id,
        firstName: row.first_name,
        lastName: row.last_name,
        photoAssetId: row.photo_asset_id,
        photoViewUrl: row.photo_asset_id ? photoUrls.get(row.photo_asset_id) ?? null : null,
      },
      conversationId: row.conversation_id,
    };
  }

  private readMatchCursor(
    rawCursor: string | undefined,
  ): { matchedAt: string; id: string } | undefined {
    const payload = decodeCursor(rawCursor);
    if (!payload) return undefined;

    if (
      typeof payload.m !== 'string' ||
      typeof payload.i !== 'string' ||
      !isUUID(payload.i) ||
      Number.isNaN(Date.parse(payload.m))
    ) {
      throw new BadRequestException('Invalid pagination cursor');
    }

    return { matchedAt: payload.m, id: payload.i };
  }

  private async isBlocked(
    firstUserId: string,
    secondUserId: string,
  ): Promise<boolean> {
    const rows = await this.dataSource.query<Array<{ blocked: boolean }>>(
      `SELECT EXISTS (
         SELECT 1 FROM user_blocks
         WHERE (blocker_id = $1 AND blocked_id = $2)
            OR (blocker_id = $2 AND blocked_id = $1)
       ) AS blocked`,
      [firstUserId, secondUserId],
    );
    return rows[0]?.blocked ?? false;
  }

  private async assertVerifiedUser(userId: string): Promise<void> {
    const rows = await this.dataSource.query<
      Array<{
        status: string;
        email_verified_at: Date | null;
      }>
    >(
      `SELECT status, email_verified_at
       FROM users WHERE id = $1`,
      [userId],
    );
    const user = rows[0];

    if (
      !user ||
      user.status !== 'active' ||
      !user.email_verified_at
    ) {
      throw new ForbiddenException(
        'An active account with a verified email is required',
      );
    }
  }

  private async assertEligibleTarget(targetUserId: string): Promise<void> {
    const rows = await this.dataSource.query<
      Array<{ status: string; completeness_pct: number | null }>
    >(
      `SELECT u.status, p.completeness_pct
       FROM users u
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE u.id = $1`,
      [targetUserId],
    );
    const target = rows[0];

    if (
      !target ||
      target.status !== 'active' ||
      (target.completeness_pct ?? 0) < MINIMUM_DISCOVERY_COMPLETENESS
    ) {
      throw new NotFoundException('User is not available for matching');
    }
  }
}

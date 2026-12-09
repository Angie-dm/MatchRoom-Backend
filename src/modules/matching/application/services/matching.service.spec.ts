import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { MatchingService } from './matching.service.js';

const requesterId = '11111111-1111-4111-8111-111111111111';
const targetUserId = '22222222-2222-4222-8222-222222222222';

describe('MatchingService.getRoommate', () => {
  it('uses the same target user id for an authorized pending interest', async () => {
    const connectedProfile = { userId: targetUserId, firstName: 'Ana' };
    const profiles = {
      getPublicProfile: vi
        .fn()
        .mockRejectedValue(new NotFoundException('Profile not found')),
      getPublicProfileForInterest: vi.fn().mockResolvedValue(connectedProfile),
    };
    const service = new MatchingService({} as never, profiles as never, {} as never);

    await expect(service.getRoommate(requesterId, targetUserId)).resolves.toEqual(
      connectedProfile,
    );
    expect(profiles.getPublicProfile).toHaveBeenCalledWith(
      requesterId,
      targetUserId,
    );
    expect(profiles.getPublicProfileForInterest).toHaveBeenCalledWith(
      requesterId,
      targetUserId,
    );
  });

  it('does not bypass an unexpected profile-service error', async () => {
    const profiles = {
      getPublicProfile: vi.fn().mockRejectedValue(new Error('database offline')),
      getPublicProfileForInterest: vi.fn(),
    };
    const service = new MatchingService({} as never, profiles as never, {} as never);

    await expect(service.getRoommate(requesterId, targetUserId)).rejects.toThrow(
      'database offline',
    );
    expect(profiles.getPublicProfileForInterest).not.toHaveBeenCalled();
  });
});

describe('MatchingService verification requirement', () => {
  it('allows a verified-email account without identity verification to show interest', async () => {
    const dataSource = {
      query: vi.fn().mockResolvedValue([
        { status: 'active', email_verified_at: new Date() },
      ]),
    };
    const service = new MatchingService(dataSource as never, {} as never, {} as never);

    await expect((service as any).assertVerifiedUser(requesterId)).resolves.toBeUndefined();
    expect(dataSource.query).toHaveBeenCalledWith(
      expect.stringContaining('SELECT status, email_verified_at'),
      [requesterId],
    );
  });

  it('rejects an account whose email is not verified', async () => {
    const dataSource = {
      query: vi.fn().mockResolvedValue([
        { status: 'active', email_verified_at: null },
      ]),
    };
    const service = new MatchingService(dataSource as never, {} as never, {} as never);

    await expect((service as any).assertVerifiedUser(requesterId)).rejects.toThrow(
      'An active account with a verified email is required',
    );
  });
});

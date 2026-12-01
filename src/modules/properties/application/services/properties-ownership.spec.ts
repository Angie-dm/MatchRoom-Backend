import { ForbiddenException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { PropertiesService } from './properties.service.js';

describe('PropertiesService ownership boundary', () => {
  const assertOwner = (property: { landlordId: string }, userId: string) =>
    (PropertiesService.prototype as unknown as {
      assertOwner: (item: { landlordId: string }, ownerId: string) => void;
    }).assertOwner(property, userId);

  it('rejects an update attempt by a user other than the landlord', () => {
    expect(() => assertOwner({ landlordId: 'owner-a' }, 'user-b')).toThrow(
      ForbiddenException,
    );
  });

  it('rejects a delete attempt by a user other than the landlord', () => {
    expect(() => assertOwner({ landlordId: 'owner-a' }, 'user-b')).toThrow(
      'You do not own this property',
    );
  });

  it('allows the property owner to pass the ownership boundary', () => {
    expect(() => assertOwner({ landlordId: 'owner-a' }, 'owner-a')).not.toThrow();
  });
});

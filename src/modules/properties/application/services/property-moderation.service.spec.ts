import { describe, expect, it } from 'vitest';
import type { Property } from '../../domain/entities/property.entity.js';
import { PropertyModerationService } from './property-moderation.service.js';

function property(overrides: Partial<Property> = {}): Property {
  return {
    id: 'listing-1', landlordId: 'landlord-1', title: 'Habitación luminosa cerca del transporte',
    description: 'Habitación tranquila y luminosa, cerca de transporte y servicios para compartir un hogar respetuoso.',
    propertyType: 'room', cityId: 'city-1', zoneId: 'zone-1', rentAmount: '6500.00',
    availableFrom: '2026-12-01', locationPublic: { latitude: 19.432, longitude: -99.133 },
    deletedAt: null,
    ...overrides,
  } as Property;
}

function service() {
  const chain = { where: () => chain, andWhere: () => chain, getExists: async () => false };
  const repository = { createQueryBuilder: () => chain };
  const query = { getCity: async () => ({ id: 'city-1', isActive: true }), getZone: async () => ({ id: 'zone-1', cityId: 'city-1', isActive: true }) };
  return new PropertyModerationService(repository as never, query as never);
}

describe('PropertyModerationService', () => {
  it('aprueba datos completos y conserva las advertencias separadas', async () => {
    const result = await service().review(property());
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
  });

  it('devuelve errores de campo para texto repetitivo y coordenadas inválidas', async () => {
    const result = await service().review(property({ description: 'aaaaaa aaaaaa aaaaaa aaaaaa aaaaaa aaaaaa', locationPublic: { latitude: 91, longitude: -99 } }));
    expect(result.errors.map((issue) => issue.field)).toContain('description');
    expect(result.errors.map((issue) => issue.field)).toContain('locationPublic');
  });
});

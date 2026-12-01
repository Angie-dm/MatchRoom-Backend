import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Property } from '../../domain/entities/property.entity.js';
import { PropertyQueryService } from './property-query.service.js';

export interface ModerationIssue {
  field: string;
  message: string;
}

export interface PropertyModerationResult {
  errors: ModerationIssue[];
  warnings: ModerationIssue[];
}

const OFFENSIVE_TERMS = /\b(?:idiota|pendej[oa]|put[ao])\b/i;
const SUSPICIOUS_LINK = /(?:https?:\/\/|www\.)\S+/i;

@Injectable()
export class PropertyModerationService {
  constructor(
    @InjectRepository(Property)
    private readonly propertyRepository: Repository<Property>,
    private readonly queryService: PropertyQueryService,
  ) {}

  async review(property: Property): Promise<PropertyModerationResult> {
    const errors: ModerationIssue[] = [];
    const warnings: ModerationIssue[] = [];
    const title = property.title?.trim() ?? '';
    const description = property.description?.trim() ?? '';

    if (!title) errors.push({ field: 'title', message: 'El título es obligatorio.' });
    if (title.length > 120) errors.push({ field: 'title', message: 'El título no puede superar 120 caracteres.' });
    if (description.length < 30) errors.push({ field: 'description', message: 'Agrega una descripción más informativa de al menos 30 caracteres.' });
    if (this.hasExcessiveRepetition(`${title} ${description}`)) errors.push({ field: 'description', message: 'El texto contiene demasiados caracteres o palabras repetidas.' });
    if (OFFENSIVE_TERMS.test(`${title} ${description}`)) errors.push({ field: 'description', message: 'El anuncio contiene lenguaje inapropiado.' });
    if (SUSPICIOUS_LINK.test(`${title} ${description}`)) warnings.push({ field: 'description', message: 'El anuncio contiene un enlace; se mostrará como advertencia y no confirma su seguridad.' });
    if (!property.rentAmount || Number(property.rentAmount) <= 0) errors.push({ field: 'rentAmount', message: 'El precio mensual debe ser mayor que cero.' });
    if (property.propertyType !== 'room' && property.propertyType !== 'apartment') errors.push({ field: 'propertyType', message: 'Selecciona un tipo de alojamiento válido.' });
    if (!this.isValidDateOnly(property.availableFrom)) errors.push({ field: 'availableFrom', message: 'Indica una fecha de disponibilidad válida.' });
    if (!property.cityId) errors.push({ field: 'cityId', message: 'Selecciona una ciudad.' });
    if (!property.zoneId) errors.push({ field: 'zoneId', message: 'Selecciona una zona.' });

    if (property.cityId && property.zoneId) {
      const [city, zone] = await Promise.all([this.queryService.getCity(property.cityId), this.queryService.getZone(property.zoneId)]);
      if (!city?.isActive) errors.push({ field: 'cityId', message: 'La ciudad seleccionada ya no está disponible.' });
      if (!zone?.isActive || zone.cityId !== property.cityId) errors.push({ field: 'zoneId', message: 'La zona no corresponde a la ciudad seleccionada.' });
    }

    const location = property.locationPublic;
    if (!location || !this.isValidPoint(location.latitude, location.longitude)) errors.push({ field: 'locationPublic', message: 'Selecciona una ubicación pública válida en el mapa.' });

    if (title && property.cityId && property.zoneId && property.rentAmount) {
      const duplicate = await this.propertyRepository.createQueryBuilder('p')
        .where('p.id <> :id', { id: property.id })
        .andWhere('p.landlordId = :landlordId', { landlordId: property.landlordId })
        .andWhere('p.deletedAt IS NULL')
        .andWhere('LOWER(TRIM(p.title)) = LOWER(TRIM(:title))', { title })
        .andWhere('p.cityId = :cityId', { cityId: property.cityId })
        .andWhere('p.zoneId = :zoneId', { zoneId: property.zoneId })
        .andWhere('p.rentAmount = :rentAmount', { rentAmount: property.rentAmount })
        .getExists();
      if (duplicate) warnings.push({ field: 'title', message: 'Encontramos otro anuncio tuyo con título, ubicación y precio similares.' });
    }

    return { errors, warnings };
  }

  private isValidPoint(latitude: number, longitude: number): boolean {
    return Number.isFinite(latitude) && Number.isFinite(longitude) && latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180;
  }

  private isValidDateOnly(value: string | null): boolean {
    if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  }

  private hasExcessiveRepetition(text: string): boolean {
    const compact = text.replace(/\s+/g, ' ').trim();
    if (/(.)\1{5,}/i.test(compact)) return true;
    const words = compact.toLocaleLowerCase('es-MX').match(/[\p{L}\p{N}]+/gu) ?? [];
    if (words.length < 6) return false;
    const counts = new Map<string, number>();
    words.forEach((word) => counts.set(word, (counts.get(word) ?? 0) + 1));
    return [...counts.values()].some((count) => count >= 5);
  }
}

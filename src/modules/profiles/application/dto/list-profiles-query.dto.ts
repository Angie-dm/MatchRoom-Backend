import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import type { LookingFor, WorkSchedule } from '../../domain/entities/index.js';

const LOOKING_FOR_VALUES: LookingFor[] = ['roommate', 'housing', 'both'];
const WORK_SCHEDULE_VALUES: WorkSchedule[] = [
  'morning',
  'afternoon',
  'night',
  'remote',
  'flexible',
];

function toBoolean(value: unknown): unknown {
  if (value === true || value === 'true') return true;
  if (value === false || value === 'false') return false;
  return value;
}

function toUuidArray(value: unknown): unknown {
  if (value === undefined || value === null || value === '') return undefined;
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') return value.split(',').filter(Boolean);
  return value;
}

export class ListProfilesQueryDto {
  @ApiPropertyOptional({
    enum: LOOKING_FOR_VALUES,
    description:
      'Filtra por lo que busca el perfil. `roommate` incluye `roommate` y ' +
      '`both`; `housing` incluye `housing` y `both`; `both` (u omitido) no ' +
      'restringe el tipo de búsqueda.',
  })
  @IsOptional()
  @IsIn(LOOKING_FOR_VALUES)
  lookingFor?: LookingFor;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  cityId?: string;

  @ApiPropertyOptional({
    type: [String],
    format: 'uuid',
    description: 'Zonas de interés; separadas por coma en la query string.',
  })
  @IsOptional()
  @Transform(({ value }) => toUuidArray(value))
  @IsArray()
  @IsUUID(undefined, { each: true })
  zoneIds?: string[];

  @ApiPropertyOptional({ description: 'Presupuesto mínimo del candidato.' })
  @IsOptional()
  @Type(() => Number)
  @Min(0)
  budgetMin?: number;

  @ApiPropertyOptional({ description: 'Presupuesto máximo del candidato.' })
  @IsOptional()
  @Type(() => Number)
  @Min(0)
  budgetMax?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 120 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(120)
  minAge?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 120 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(120)
  maxAge?: number;

  @ApiPropertyOptional({ description: 'Filtra por hábito de fumar.' })
  @IsOptional()
  @Transform(({ value }) => toBoolean(value))
  @IsBoolean()
  smokes?: boolean;

  @ApiPropertyOptional({ description: 'Filtra por tenencia de mascotas.' })
  @IsOptional()
  @Transform(({ value }) => toBoolean(value))
  @IsBoolean()
  hasPets?: boolean;

  @ApiPropertyOptional({ enum: WORK_SCHEDULE_VALUES })
  @IsOptional()
  @IsIn(WORK_SCHEDULE_VALUES)
  workSchedule?: WorkSchedule;

  @ApiPropertyOptional({
    format: 'date',
    description: 'El candidato debe mudarse en o antes de esta fecha.',
  })
  @IsOptional()
  @IsDateString()
  moveInDate?: string;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit: number = 20;

  @ApiPropertyOptional({
    description: 'Cursor opaco devuelto en `nextCursor` por la página anterior.',
  })
  @IsOptional()
  @IsString()
  cursor?: string;
}

export { LOOKING_FOR_VALUES, WORK_SCHEDULE_VALUES };

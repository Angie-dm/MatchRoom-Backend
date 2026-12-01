import { BadRequestException, Injectable, PayloadTooLargeException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createWorker } from 'tesseract.js';
import { Repository } from 'typeorm';
import { Profile } from '../../../profiles/domain/entities/profile.entity.js';
import type { IdentityAnalysisResponseDto } from '../dto/identity-analysis.dto.js';

const MAX_IMAGE_BYTES = 6 * 1024 * 1024;
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const INE_TERMS = [/instituto\s+nacional\s+electoral/i, /credencial\s+para\s+votar/i, /ine\b/i];
export type UploadedIdentityImage = { mimetype: string; size: number; buffer: Buffer };

@Injectable()
export class IdentityAnalysisService {
  constructor(@InjectRepository(Profile) private readonly profiles: Repository<Profile>) {}

  async analyze(userId: string, front: UploadedIdentityImage, back: UploadedIdentityImage): Promise<IdentityAnalysisResponseDto> {
    this.assertImage(front); this.assertImage(back);
    const profile = await this.profiles.findOneBy({ userId });
    if (!profile) throw new BadRequestException('Profile is required before identity analysis');

    const worker = await createWorker(['spa', 'eng']);
    try {
      const [frontResult, backResult] = await Promise.all([
        worker.recognize(front.buffer),
        worker.recognize(back.buffer),
      ]);
      const text = `${frontResult.data.text}\n${backResult.data.text}`.replace(/\s+/g, ' ').trim();
      const documentLegible = text.length >= 30;
      const documentCompatible = INE_TERMS.some((term) => term.test(text));
      const normalized = normalize(text);
      const names = [profile.firstName, profile.lastName].filter((value): value is string => Boolean(value)).map(normalize);
      const nameMatches = names.length ? names.every((name) => normalized.includes(name)) : null;
      const dates = [...text.matchAll(/\b(\d{2})[/-](\d{2})[/-](\d{4})\b/g)].map((match) => `${match[3]}-${match[2]}-${match[1]}`);
      const birthDateMatches = profile.birthDate ? dates.includes(profile.birthDate) : null;
      const adult = profile.birthDate ? isAdult(profile.birthDate) : null;
      const expirationDetected = /vigencia|expira|\b20\d{2}\b/i.test(text);
      return {
        documentLegible, documentCompatible, nameMatches, birthDateMatches, adult, expirationDetected,
        requiresManualReview: true,
        message: documentLegible
          ? 'El análisis OCR terminó. No verifica autenticidad ni identidad; una revisión manual autorizada sigue siendo necesaria.'
          : 'No fue posible leer suficientemente las imágenes. Intenta con mejor iluminación y enfoque.',
      };
    } finally {
      await worker.terminate();
    }
  }

  private assertImage(file: UploadedIdentityImage | undefined): asserts file is UploadedIdentityImage {
    if (!file) throw new BadRequestException('Se requieren imágenes frontal y posterior.');
    if (!IMAGE_TYPES.has(file.mimetype)) throw new BadRequestException('Solo se permiten imágenes JPEG, PNG o WebP.');
    if (!file.buffer?.length) throw new BadRequestException('La imagen está vacía.');
    if (file.size > MAX_IMAGE_BYTES) throw new PayloadTooLargeException('Cada imagen debe pesar como máximo 6 MB.');
  }
}

function normalize(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}
function isAdult(value: string): boolean {
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return false;
  const today = new Date();
  let age = today.getFullYear() - year;
  if (today.getMonth() + 1 < month || (today.getMonth() + 1 === month && today.getDate() < day)) age -= 1;
  return age >= 18;
}

import { BadRequestException, Injectable, Logger, PayloadTooLargeException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import sharp from 'sharp';
import { createWorker, PSM } from 'tesseract.js';
import { Repository } from 'typeorm';
import { Profile } from '../../../profiles/domain/entities/profile.entity.js';
import type { IdentityAnalysisResponseDto } from '../dto/identity-analysis.dto.js';
import { allDocumentChecksPass, analyzeIdentityText, birthDateMatchesProfile, calculateAge, factsAgree, isDocumentValid, nameMatchesProfile } from './identity-analysis.rules.js';

const MAX_IMAGE_BYTES = 6 * 1024 * 1024;
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
type Side = 'front' | 'back';
type PreparedImage = { buffer: Buffer; width: number; height: number };
type Recognition = { text: string; confidence: number; regions: string[] };
export type UploadedIdentityImage = { mimetype: string; size: number; buffer: Buffer };

@Injectable()
export class IdentityAnalysisService {
  private readonly logger = new Logger(IdentityAnalysisService.name);

  constructor(@InjectRepository(Profile) private readonly profiles: Repository<Profile>) {}

  async analyze(userId: string, front: UploadedIdentityImage, back: UploadedIdentityImage): Promise<IdentityAnalysisResponseDto> {
    this.assertImage(front); this.assertImage(back);
    const profile = await this.profiles.findOneBy({ userId });
    if (!profile) throw new BadRequestException('Completa tu perfil antes de analizar tu identificación.');
    if (!profile.firstName || !profile.lastName) throw new BadRequestException('Completa tu nombre y apellidos en el perfil antes de continuar.');

    const startedAt = performance.now();
    const worker = await createWorker(['spa', 'eng']);
    try {
      const preparedFront = await this.prepareImage(front.buffer);
      const preparedBack = await this.prepareImage(back.buffer);
      const frontOcr = await this.recognizeDocument(worker, preparedFront, 'front');
      const backOcr = await this.recognizeDocument(worker, preparedBack, 'back');
      this.logDiagnostics(frontOcr, backOcr);
      const frontFacts = analyzeIdentityText(frontOcr.text);
      const backFacts = analyzeIdentityText(backOcr.text);
      const nameComparisons = [
        nameMatchesProfile(frontFacts.nameTokens, profile.firstName, profile.lastName),
        nameMatchesProfile(backFacts.nameTokens, profile.firstName, profile.lastName),
      ].filter((value): value is boolean => value !== null);
      const nameMatches = nameComparisons.includes(true) ? true : nameComparisons.length ? false : null;
      const birthDate = frontFacts.birthDate ?? backFacts.birthDate;
      const validityDate = frontFacts.validityDate ?? backFacts.validityDate;
      const profileBirthDateMatches = birthDateMatchesProfile(birthDate, profile.birthDate);
      const dataConsistent = factsAgree(frontFacts, backFacts);
      const age = birthDate ? calculateAge(birthDate) : null;
      const adult = age === null ? null : age >= 18;
      const documentValid = validityDate ? isDocumentValid(validityDate) : null;
      const documentLegible = frontFacts.legible && backFacts.legible;
      const documentCompatible = frontFacts.compatible && backFacts.compatible;
      const ageCheckPassed = allDocumentChecksPass({
        documentLegible, documentCompatible, nameMatches,
        birthDateMatchesProfile: profileBirthDateMatches, birthDate, adult, documentValid, dataConsistent,
      });
      if (ageCheckPassed && validityDate) {
        profile.documentValidationStatus = 'valid';
        profile.documentValidationExpiresOn = validityDate;
        await this.profiles.save(profile);
      }
      const processingMs = Math.round(performance.now() - startedAt);
      this.logger.log('Identity OCR completed in ' + processingMs + ' ms');
      return {
        documentLegible, documentCompatible, nameMatches, birthDateMatchesProfile: profileBirthDateMatches,
        birthDateDetected: Boolean(birthDate), adult, documentValid, dataConsistent, ageCheckPassed,
        documentValidationValid: ageCheckPassed, processingMs, requiresManualReview: true,
        message: this.message({ documentLegible, documentCompatible, nameMatches, profileBirthDateMatches, birthDate, adult, documentValid, dataConsistent, ageCheckPassed }),
      };
    } finally {
      await worker.terminate();
    }
  }

  private async prepareImage(image: Buffer): Promise<PreparedImage> {
    // Every derivative is in memory only. Sharp honors EXIF orientation and
    // improves shadowed, noisy and low-contrast mobile photographs.
    const buffer = await sharp(image, { limitInputPixels: 32_000_000 })
      .rotate()
      .flatten({ background: '#ffffff' })
      .grayscale()
      .normalise()
      .clahe({ width: 8, height: 8, maxSlope: 3 })
      .median(3)
      .sharpen({ sigma: 1.1, m1: 1, m2: 2 })
      .resize({ width: 2600, height: 1800, fit: 'inside', withoutEnlargement: false })
      .png({ compressionLevel: 9 })
      .toBuffer();
    const metadata = await sharp(buffer).metadata();
    if (!metadata.width || !metadata.height) throw new BadRequestException('No fue posible preparar la imagen de la identificación.');
    return { buffer, width: metadata.width, height: metadata.height };
  }

  private async recognizeDocument(worker: Awaited<ReturnType<typeof createWorker>>, image: PreparedImage, side: Side): Promise<Recognition> {
    const full = await this.read(worker, image.buffer, PSM.SPARSE_TEXT);
    if (side === 'front') {
      const name = await this.readRegion(worker, image, { x: 0.24, y: 0.14, width: 0.73, height: 0.34 }, PSM.SPARSE_TEXT);
      const birth = await this.readRegion(worker, image, { x: 0.20, y: 0.34, width: 0.76, height: 0.22 }, PSM.SINGLE_BLOCK);
      const validity = await this.readRegion(worker, image, { x: 0.20, y: 0.52, width: 0.76, height: 0.22 }, PSM.SINGLE_BLOCK);
      return {
        text: [full.data.text, 'APELLIDO PATERNO APELLIDO MATERNO NOMBRE(S)', name.data.text, 'FECHA DE NACIMIENTO', birth.data.text, 'VIGENCIA', validity.data.text].join('\n'),
        confidence: average([full.data.confidence, name.data.confidence, birth.data.confidence, validity.data.confidence]),
        regions: ['full', 'name', 'birth', 'validity'],
      };
    }
    // TD1 is in the lower rear strip and needs a restrictive alphabet.
    const mrz = await this.readRegion(worker, image, { x: 0.02, y: 0.61, width: 0.96, height: 0.36 }, PSM.SINGLE_BLOCK, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<');
    return {
      text: full.data.text + '\n' + mrz.data.text,
      confidence: average([full.data.confidence, mrz.data.confidence]),
      regions: ['full', 'mrz'],
    };
  }

  private async read(worker: Awaited<ReturnType<typeof createWorker>>, buffer: Buffer, psm: PSM) {
    await worker.setParameters({ tessedit_pageseg_mode: psm, preserve_interword_spaces: '1', user_defined_dpi: '300', tessedit_char_whitelist: '' });
    return worker.recognize(buffer, { rotateAuto: false }, { text: true, blocks: true, imageGrey: true, imageBinary: true });
  }

  private async readRegion(worker: Awaited<ReturnType<typeof createWorker>>, image: PreparedImage, region: { x: number; y: number; width: number; height: number }, psm: PSM, whitelist?: string) {
    await worker.setParameters({
      tessedit_pageseg_mode: psm, preserve_interword_spaces: '1', user_defined_dpi: '300',
      tessedit_char_whitelist: whitelist ?? '',
    });
    const rectangle = {
      left: Math.round(image.width * region.x), top: Math.round(image.height * region.y),
      width: Math.max(1, Math.round(image.width * region.width)), height: Math.max(1, Math.round(image.height * region.height)),
    };
    return worker.recognize(image.buffer, { rectangle, rotateAuto: false }, { text: true, blocks: true });
  }

  private logDiagnostics(front: Recognition, back: Recognition): void {
    // No OCR text, identity data, filenames, tokens or user ids are logged.
    this.logger.debug(
      'Identity OCR diagnostics front(confidence=' + Math.round(front.confidence) + ',regions=' + front.regions.join(',') +
      ') back(confidence=' + Math.round(back.confidence) + ',regions=' + back.regions.join(',') + ')',
    );
  }

  private message(result: { documentLegible: boolean; documentCompatible: boolean; nameMatches: boolean | null; profileBirthDateMatches: boolean | null; birthDate: string | null; adult: boolean | null; documentValid: boolean | null; dataConsistent: boolean | null; ageCheckPassed: boolean }): string {
    if (!result.documentLegible) return 'No fue posible leer ambas imágenes. Intenta con mejor iluminación, enfoque y sin reflejos.';
    if (!result.documentCompatible) return 'Las dos imágenes deben corresponder a una credencial INE legible.';
    if (result.nameMatches === null) return 'No fue posible extraer los nombres completos de la identificación.';
    if (result.nameMatches === false) return 'El nombre de la identificación no coincide con el nombre y apellidos del perfil.';
    if (!result.birthDate) return 'No fue posible extraer la fecha de nacimiento. No podemos comprobar la mayoría de edad.';
    if (result.profileBirthDateMatches === null) return 'No fue posible comparar la fecha de nacimiento de tu perfil con la de tu identificación.';
    if (result.profileBirthDateMatches === false) return 'La fecha de nacimiento de tu perfil no coincide con la de tu identificación. Revisa tus datos personales.';
    if (result.adult === false) return 'Match Room es exclusivamente para mayores de 18 años.';
    if (result.documentValid === null) return 'No fue posible extraer la vigencia impresa de la identificación.';
    if (result.documentValid === false) return 'La identificación indica una fecha de vigencia vencida.';
    if (result.dataConsistent === null) return 'No fue posible comparar datos suficientes entre el frente y el reverso.';
    if (result.dataConsistent === false) return 'Los datos extraídos del frente y reverso no coinciden.';
    if (result.ageCheckPassed) return 'Mayoría de edad comprobada mediante OCR. Este resultado no certifica la autenticidad de la INE.';
    return 'No fue posible validar la información suficiente de la identificación.';
  }

  private assertImage(file: UploadedIdentityImage | undefined): asserts file is UploadedIdentityImage {
    if (!file) throw new BadRequestException('Se requieren imágenes frontal y posterior.');
    if (!IMAGE_TYPES.has(file.mimetype)) throw new BadRequestException('Solo se permiten imágenes JPEG, PNG o WebP.');
    if (!file.buffer?.length) throw new BadRequestException('La imagen está vacía.');
    if (file.size > MAX_IMAGE_BYTES) throw new PayloadTooLargeException('Cada imagen debe pesar como máximo 6 MB.');
  }
}

function average(values: number[]): number {
  return values.length ? values.reduce((total, value) => total + value, 0) / values.length : 0;
}

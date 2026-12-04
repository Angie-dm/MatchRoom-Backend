import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import sharp from 'sharp';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { Profile } from '../../../profiles/domain/entities/profile.entity.js';
import { SessionGuard } from '../../../accounts/presentation/guards/session.guard.js';
import { IdentityAnalysisService } from '../../application/services/identity-analysis.service.js';
import { IdentityAnalysisController } from './identity-analysis.controller.js';

const USER_ID = '00000000-0000-4000-8000-000000000001';

async function syntheticImage(shade = 255): Promise<Buffer> {
  // Self-authored PNGs exercise the same accepted format and full-image path
  // as production uploads, without containing an identity document.
  return sharp({
    create: { width: 800, height: 500, channels: 3, background: { r: shade, g: shade, b: shade } },
  }).png().toBuffer();
}

async function lowContrastImage(): Promise<Buffer> {
  // A second complete in-memory raster exercises Tesseract's grayscale/binary
  // preprocessing path without retaining a document or OCR text fixture.
  return syntheticImage(236);
}

async function tiltedNoisyImage(): Promise<Buffer> {
  const width = 560;
  const height = 360;
  const pixels = Buffer.alloc(width * height * 3, 225);
  // Sparse noise is enough to exercise denoising without creating thousands
  // of glyph-like components that make OCR impractically slow.
  for (let index = 0; index < pixels.length; index += 7_500) {
    pixels[index] = 202;
    pixels[index + 1] = 202;
    pixels[index + 2] = 202;
  }
  return sharp(pixels, { raw: { width, height, channels: 3 } })
    .rotate(3, { background: '#ededed' })
    .resize({ width: 980, height: 720, fit: 'inside' })
    .png()
    .toBuffer();
}

async function syntheticCredential(side: 'front' | 'back'): Promise<Buffer> {
  const contents = side === 'front'
    ? ['INSTITUTO NACIONAL ELECTORAL', 'CREDENCIAL PARA VOTAR', 'APELLIDO PATERNO', 'LOPEZ', 'APELLIDO MATERNO', 'GARCIA', 'NOMBRE(S)', 'ANA MARIA', 'FECHA DE NACIMIENTO: 01/12/2000', 'VIGENCIA 2023-2033']
    : ['INSTITUTO NACIONAL ELECTORAL', 'IDMEX123456789<<<<<<<<<<<<<<<', '0012016F3312315MEX<<<<<<<<<<<', 'LOPEZ<GARCIA<<ANA<MARIA<<<<<<'];
  const rows = contents.map((line, index) => '<text x="70" y="' + (120 + index * 105) + '" font-size="58" font-family="Arial" fill="black">' + line.replace(/</g, '&lt;') + '</text>').join('');
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1200"><rect width="100%" height="100%" fill="white"/>' + rows + '</svg>';
  return sharp(Buffer.from(svg)).png().toBuffer();
}

describe('POST /identity-analysis/me', () => {
  it('accepts both complete multipart image buffers and returns an OCR result', async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [IdentityAnalysisController],
      providers: [
        IdentityAnalysisService,
        { provide: getRepositoryToken(Profile), useValue: { findOneBy: async () => ({ userId: USER_ID, firstName: 'Ana María', lastName: 'López García' }) } },
      ],
    }).overrideGuard(SessionGuard).useValue({
      canActivate(context: { switchToHttp(): { getRequest(): { authenticatedUserId?: string } } }) {
        context.switchToHttp().getRequest().authenticatedUserId = USER_ID;
        return true;
      },
    }).compile();
    const app: INestApplication = moduleRef.createNestApplication();
    await app.init();
    const startedAt = performance.now();
    try {
      const response = await request(app.getHttpServer())
        .post('/identity-analysis/me')
        .attach('images', await syntheticImage(), { filename: 'front.png', contentType: 'image/png' })
        .attach('images', await syntheticImage(), { filename: 'back.png', contentType: 'image/png' })
        .expect(201);
      const elapsedMs = Math.round(performance.now() - startedAt);
      expect(response.body).toMatchObject({ documentLegible: false, ageCheckPassed: false });
      expect(response.body.processingMs).toEqual(expect.any(Number));
      expect(elapsedMs).toBeLessThan(120_000);
    } finally {
      await app.close();
    }
  }, 120_000);

  it('processes low-contrast complete image buffers without persisting them', async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [IdentityAnalysisController],
      providers: [
        IdentityAnalysisService,
        { provide: getRepositoryToken(Profile), useValue: { findOneBy: async () => ({ userId: USER_ID, firstName: 'Ana María', lastName: 'López García' }) } },
      ],
    }).overrideGuard(SessionGuard).useValue({
      canActivate(context: { switchToHttp(): { getRequest(): { authenticatedUserId?: string } } }) {
        context.switchToHttp().getRequest().authenticatedUserId = USER_ID;
        return true;
      },
    }).compile();
    const app: INestApplication = moduleRef.createNestApplication();
    await app.init();
    try {
      const response = await request(app.getHttpServer())
        .post('/identity-analysis/me')
        .attach('images', await lowContrastImage(), { filename: 'front.png', contentType: 'image/png' })
        .attach('images', await lowContrastImage(), { filename: 'back.png', contentType: 'image/png' })
        .expect(201);
      expect(response.body).toMatchObject({ documentLegible: false, ageCheckPassed: false });
    } finally {
      await app.close();
    }
  }, 120_000);

  it('processes complete tilted and noisy PNG buffers in memory', async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [IdentityAnalysisController],
      providers: [
        IdentityAnalysisService,
        { provide: getRepositoryToken(Profile), useValue: { findOneBy: async () => ({ userId: USER_ID, firstName: 'Ana María', lastName: 'López García' }) } },
      ],
    }).overrideGuard(SessionGuard).useValue({
      canActivate(context: { switchToHttp(): { getRequest(): { authenticatedUserId?: string } } }) {
        context.switchToHttp().getRequest().authenticatedUserId = USER_ID;
        return true;
      },
    }).compile();
    const app: INestApplication = moduleRef.createNestApplication();
    await app.init();
    try {
      const response = await request(app.getHttpServer())
        .post('/identity-analysis/me')
        .attach('images', await tiltedNoisyImage(), { filename: 'front.png', contentType: 'image/png' })
        .attach('images', await tiltedNoisyImage(), { filename: 'back.png', contentType: 'image/png' })
        .expect(201);
      expect(response.body.processingMs).toEqual(expect.any(Number));
      expect(response.body.documentValidationValid).toBe(false);
    } finally {
      await app.close();
    }
  }, 120_000);

  it('extracts synthetic front and TD1 data through the full optical pipeline', async () => {
    const profile = { userId: USER_ID, firstName: 'Ana Maria', lastName: 'Lopez Garcia', birthDate: '2000-12-01' };
    const repository = { findOneBy: async () => profile, save: async () => profile };
    const moduleRef = await Test.createTestingModule({
      controllers: [IdentityAnalysisController],
      providers: [IdentityAnalysisService, { provide: getRepositoryToken(Profile), useValue: repository }],
    }).overrideGuard(SessionGuard).useValue({
      canActivate(context: { switchToHttp(): { getRequest(): { authenticatedUserId?: string } } }) {
        context.switchToHttp().getRequest().authenticatedUserId = USER_ID;
        return true;
      },
    }).compile();
    const app: INestApplication = moduleRef.createNestApplication();
    await app.init();
    try {
      const response = await request(app.getHttpServer())
        .post('/identity-analysis/me')
        .attach('images', await syntheticCredential('front'), { filename: 'front.png', contentType: 'image/png' })
        .attach('images', await syntheticCredential('back'), { filename: 'back.png', contentType: 'image/png' })
        .expect(201);
      expect(response.body).toMatchObject({
        birthDateDetected: true,
        birthDateMatchesProfile: true,
        adult: true,
        documentValid: true,
        dataConsistent: true,
      });
    } finally {
      await app.close();
    }
  }, 120_000);
});

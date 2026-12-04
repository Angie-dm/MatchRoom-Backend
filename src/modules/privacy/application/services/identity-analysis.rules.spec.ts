import { describe, expect, it } from 'vitest';
import { allDocumentChecksPass, analyzeIdentityText, birthDateMatchesProfile, calculateAge, factsAgree, isDocumentValid, nameMatchesProfile } from './identity-analysis.rules.js';

describe('identity OCR rules', () => {
  const today = new Date(2026, 11, 1);
  const front = `
INSTITUTO NACIONAL ELECTORAL
CREDENCIAL PARA VOTAR
APELLIDO PATERNO
LÓPEZ
APELLIDO MATERNO
GARCÍA
NOMBRE(S)
ANA MARÍA
FECHA DE NACIMIENTO: 01 / 12 / 2000
VIGENCIA   2023 — 2033`;
  const back = `
INSTITUTO NACIONAL ELECTORAL
IDMEX123456789<<<<<<<<<<<<<<<
0012016F3312315MEX<<<<<<<<<<<
LOPEZ<GARCIA<<ANA<MARIA<<<<<<`;

  it('matches Mexican INE surnames before names against profile fields', () => {
    const facts = analyzeIdentityText(front);
    expect(facts.nameTokens).toEqual(expect.arrayContaining(['lopez', 'garcia', 'ana', 'maria']));
    expect(nameMatchesProfile(facts.nameTokens, 'Ana María', 'López García')).toBe(true);
  });

  it('extracts a validity range despite spaces and typographic dashes', () => {
    expect(analyzeIdentityText(front).validityDate).toBe('2033-12-31');
  });

  it('reads TD1-style MRZ names, date of birth and expiry', () => {
    const facts = analyzeIdentityText(back);
    expect(facts).toMatchObject({ mrzDetected: true, birthDate: '2000-12-01', validityDate: '2033-12-31' });
    expect(nameMatchesProfile(facts.nameTokens, 'Ana Maria', 'Lopez Garcia')).toBe(true);
  });

  it('rejects an MRZ whose date control digits do not validate', () => {
    const invalidMrz = back.replace('0012016', '0012011');
    expect(analyzeIdentityText(invalidMrz).mrzDetected).toBe(false);
  });

  it('distinguishes a profile birth-date contradiction from unavailable OCR data', () => {
    expect(birthDateMatchesProfile('2000-12-01', '2000-12-01')).toBe(true);
    expect(birthDateMatchesProfile('2000-12-01', '2001-12-01')).toBe(false);
    expect(birthDateMatchesProfile(null, '2000-12-01')).toBeNull();
  });

  it('does not approve an adult document when the profile birth date differs', () => {
    expect(allDocumentChecksPass({
      documentLegible: true,
      documentCompatible: true,
      nameMatches: true,
      birthDateMatchesProfile: false,
      birthDate: '2000-12-01',
      adult: true,
      documentValid: true,
      dataConsistent: true,
    })).toBe(false);
  });

  it('marks available front and MRZ data as consistent without exposing them', () => {
    expect(factsAgree(analyzeIdentityText(front), analyzeIdentityText(back))).toBe(true);
  });

  it('distinguishes unavailable fields from a true contradiction', () => {
    expect(nameMatchesProfile(null, 'Ana', 'López')).toBeNull();
    expect(factsAgree(analyzeIdentityText('INE texto legible pero sin campos compartidos suficientes'), analyzeIdentityText('INE otro texto legible sin campos compartidos suficientes'))).toBeNull();
    const conflicting = back.replace('0012016', '0101011');
    expect(factsAgree(analyzeIdentityText(front), analyzeIdentityText(conflicting))).toBe(false);
  });

  it('calculates exact adulthood and document expiration', () => {
    expect(calculateAge('2008-12-01', today)).toBe(18);
    expect(calculateAge('2008-12-02', today)).toBe(17);
    expect(isDocumentValid('2026-11-30', today)).toBe(false);
    expect(isDocumentValid('2026-12-01', today)).toBe(true);
  });
});

export type IdentityDocumentFacts = {
  legible: boolean;
  compatible: boolean;
  nameTokens: string[] | null;
  birthDate: string | null;
  validityDate: string | null;
  mrzDetected: boolean;
};

type MrzFacts = Pick<IdentityDocumentFacts, 'nameTokens' | 'birthDate' | 'validityDate'>;

const INE_TERMS = [/instituto\s+nacional\s+electoral/i, /credencial\s+para\s+votar/i, /\bINE\b/i];
const DATE = /\b(0[1-9]|[12]\d|3[01])\s*[-/–—−.]\s*(0[1-9]|1[0-2])\s*[-/–—−.]\s*((?:19|20)\d{2})\b/g;
const BIRTH_LABEL = /(?:fecha\s+de\s+nacimiento|\bnacimiento\b|\bnac(?:\.|\b))/i;
const VALIDITY_LABEL = /(?:vigencia|vigente\s+hasta|expira(?:ci[oó]n)?|vence)/i;
const NAME_LABELS = [/apellido\s+paterno/i, /apellido\s+materno/i, /nombre\s*\(?s?\)?/i];

export function analyzeIdentityText(text: string): IdentityDocumentFacts {
  const normalizedText = normalize(text);
  const mrz = parseMrz(text);
  const frontName = extractFrontNameTokens(text);
  return {
    legible: normalizedText.length >= 30,
    compatible: INE_TERMS.some((term) => term.test(text)) || mrz !== null,
    nameTokens: frontName ?? mrz?.nameTokens ?? null,
    birthDate: labelledDate(text, BIRTH_LABEL) ?? mrz?.birthDate ?? null,
    validityDate: labelledValidity(text) ?? mrz?.validityDate ?? null,
    mrzDetected: mrz !== null,
  };
}

export function nameMatchesProfile(documentTokens: string[] | null, firstName: string | null, lastName: string | null): boolean | null {
  if (!documentTokens) return null;
  const profileTokens = tokenize([firstName, lastName].filter(Boolean).join(' '));
  return profileTokens.length ? sameTokenSet(documentTokens, profileTokens) : null;
}

export function birthDateMatchesProfile(documentBirthDate: string | null, profileBirthDate: string | Date | null | undefined): boolean | null {
  if (!documentBirthDate || !profileBirthDate) return null;
  const profileValue = profileBirthDate instanceof Date ? profileBirthDate.toISOString().slice(0, 10) : String(profileBirthDate).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(profileValue) ? documentBirthDate === profileValue : null;
}

export function factsAgree(front: IdentityDocumentFacts, back: IdentityDocumentFacts): boolean | null {
  const comparisons: boolean[] = [];
  const names = comparableNames(front.nameTokens, back.nameTokens);
  if (names !== null) comparisons.push(names);
  if (front.birthDate && back.birthDate) comparisons.push(front.birthDate === back.birthDate);
  if (front.validityDate && back.validityDate) comparisons.push(front.validityDate === back.validityDate);
  return comparisons.length ? comparisons.every(Boolean) : null;
}

export function calculateAge(birthDate: string, today = new Date()): number | null {
  const date = parseDate(birthDate);
  if (!date) return null;
  let age = today.getFullYear() - date.getFullYear();
  if (today.getMonth() < date.getMonth() || (today.getMonth() === date.getMonth() && today.getDate() < date.getDate())) age -= 1;
  return age;
}

export function isDocumentValid(validityDate: string, today = new Date()): boolean | null {
  const date = parseDate(validityDate);
  return date ? date.getTime() >= startOfDay(today).getTime() : null;
}

export function allDocumentChecksPass(checks: {
  documentLegible: boolean;
  documentCompatible: boolean;
  nameMatches: boolean | null;
  birthDateMatchesProfile: boolean | null;
  birthDate: string | null;
  adult: boolean | null;
  documentValid: boolean | null;
  dataConsistent: boolean | null;
}): boolean {
  return checks.documentLegible
    && checks.documentCompatible
    && checks.nameMatches === true
    && checks.birthDateMatchesProfile === true
    && Boolean(checks.birthDate)
    && checks.adult === true
    && checks.documentValid === true
    && checks.dataConsistent === true;
}

function extractFrontNameTokens(text: string): string[] | null {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const values: string[] = [];
  for (const label of NAME_LABELS) {
    const index = lines.findIndex((line) => label.test(line));
    if (index < 0) continue;
    const inline = lines[index].replace(label, '').replace(/^\s*[:.-]?\s*/, '');
    const following = lines.slice(index + 1).find(isNameValue);
    const value = inline || following;
    if (value) values.push(value);
  }
  const tokens = tokenize(values.join(' '));
  return tokens.length ? tokens : null;
}

function isNameValue(line: string): boolean {
  if (NAME_LABELS.some((label) => label.test(line)) || BIRTH_LABEL.test(line) || VALIDITY_LABEL.test(line)) return false;
  return /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ' -]{2,}$/.test(line);
}

function parseMrz(text: string): MrzFacts | null {
  const lines = text.split(/\r?\n/).map(cleanMrzLine).filter((line) => line.length >= 20);
  for (let index = 0; index <= lines.length - 3; index += 1) {
    const [one, two, three] = lines.slice(index, index + 3);
    if (!/^(?:I|ID)[<A-Z0-9]*MEX/.test(one) || !three.includes('<<')) continue;
    const birthValue = numericMrz(two.slice(0, 6));
    const birthCheck = numericMrz(two.slice(6, 7));
    const expiryValue = numericMrz(two.slice(8, 14));
    const expiryCheck = numericMrz(two.slice(14, 15));
    if (!birthValue || !birthCheck || !expiryValue || !expiryCheck || !hasValidCheckDigit(birthValue, birthCheck) || !hasValidCheckDigit(expiryValue, expiryCheck)) continue;
    const birthDate = mrzDate(birthValue, true);
    const validityDate = mrzDate(expiryValue, false);
    if (!birthDate || !validityDate) continue;
    const nameTokens = tokenize(three.split('<<').join(' ').replace(/</g, ' '));
    return { nameTokens: nameTokens.length ? nameTokens : null, birthDate, validityDate };
  }
  return null;
}

function labelledDate(text: string, label: RegExp): string | null {
  const match = label.exec(text);
  if (!match) return null;
  const date = DATE.exec(text.slice(match.index, match.index + 120));
  DATE.lastIndex = 0;
  return date ? toIso(date[1], date[2], date[3]) : null;
}

function labelledValidity(text: string): string | null {
  const label = VALIDITY_LABEL.exec(text);
  if (!label) return null;
  const window = text.slice(label.index, label.index + 120);
  const fullDate = labelledDate(window, VALIDITY_LABEL);
  if (fullDate) return fullDate;
  const range = /(20\d{2})\s*[-–—−]\s*(20\d{2})/.exec(window);
  if (range) return `${range[2]}-12-31`;
  const years = [...window.matchAll(/\b(20\d{2})\b/g)].map((match) => Number(match[1]));
  return years.length ? `${years.at(-1)}-12-31` : null;
}

function numericMrz(value: string): string | null {
  const normalized = value.toUpperCase().replace(/[OI]/g, (character) => character === 'O' ? '0' : '1');
  return /^\d+$/.test(normalized) ? normalized : null;
}
function hasValidCheckDigit(value: string, check: string): boolean {
  const weights = [7, 3, 1];
  const total = value.split('').reduce((sum, character, index) => sum + Number(character) * weights[index % weights.length], 0);
  return total % 10 === Number(check);
}
function mrzDate(value: string, birth: boolean): string | null {
  if (!/^\d{6}$/.test(value)) return null;
  const year = Number(value.slice(0, 2));
  const month = Number(value.slice(2, 4));
  const day = Number(value.slice(4, 6));
  const current = new Date().getFullYear() % 100;
  const fullYear = birth ? (year > current ? 1900 + year : 2000 + year) : 2000 + year;
  const date = new Date(fullYear, month - 1, day);
  return date.getFullYear() === fullYear && date.getMonth() === month - 1 && date.getDate() === day ? `${fullYear}-${value.slice(2, 4)}-${value.slice(4, 6)}` : null;
}
function cleanMrzLine(value: string): string { return value.toUpperCase().replace(/[«‹]/g, '<').replace(/\s+/g, '').replace(/[^A-Z0-9<]/g, ''); }
function comparableNames(first: string[] | null, second: string[] | null): boolean | null {
  if (!first || !second) return null;
  if (sameTokenSet(first, second)) return true;
  return first.some((token) => second.includes(token)) ? null : false;
}
function sameTokenSet(first: string[], second: string[]): boolean {
  const firstSet = new Set(first);
  const secondSet = new Set(second);
  return firstSet.size === secondSet.size && [...firstSet].every((token) => secondSet.has(token));
}
function tokenize(value: string): string[] { return normalize(value).split(/[^a-z0-9]+/).filter((token) => token.length > 1); }
function parseDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return date.getFullYear() === Number(match[1]) && date.getMonth() === Number(match[2]) - 1 && date.getDate() === Number(match[3]) ? date : null;
}
function startOfDay(value: Date): Date { return new Date(value.getFullYear(), value.getMonth(), value.getDate()); }
function toIso(day: string, month: string, year: string): string { return `${year}-${month}-${day}`; }
function normalize(value: string): string { return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }

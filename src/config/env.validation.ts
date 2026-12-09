/**
 * Environment contract for the whole application.
 *
 * This file contains no credentials, hosts or ports. Real values live only in
 * `.env` (local) or in the process environment (CI / production).
 */
export type NodeEnvironment = 'development' | 'test' | 'production';

export interface Environment {
  NODE_ENV: NodeEnvironment;
  PORT: number;
  CORS_ORIGIN: string;

  DB_HOST: string;
  DB_PORT: number;
  DB_USERNAME: string;
  DB_PASSWORD: string;
  DB_DATABASE: string;
  DB_SSL: boolean;
  DB_LOGGING: boolean;
  DB_MIGRATIONS_RUN: boolean;
  SESSION_COOKIE_NAME: string;
  SESSION_COOKIE_SAME_SITE: 'lax' | 'strict' | 'none';
  SESSION_COOKIE_SECURE: boolean;
  SESSION_TTL_HOURS: number;
  GOOGLE_CLIENT_ID: string | null;

  APP_PUBLIC_URL: string;
  MAIL_FROM: string | null;
  SMTP_HOST: string | null;
  SMTP_PORT: number | null;
  SMTP_SECURE: boolean;
  SMTP_USER: string | null;
  SMTP_PASSWORD: string | null;
  FIREBASE_PROJECT_ID: string | null;
  CLOUDINARY_CLOUD_NAME: string | null;
  CLOUDINARY_API_KEY: string | null;
  CLOUDINARY_API_SECRET: string | null;
  DIDIT_API_KEY: string | null;
  DIDIT_WORKFLOW_ID: string | null;
  DIDIT_API_URL: string;
  DIDIT_MODE: 'sandbox' | 'live';
}

function required(
  config: Record<string, unknown>,
  name: keyof Environment,
): string {
  const value = config[name];
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value.trim();
}

function toPort(
  config: Record<string, unknown>,
  name: 'PORT' | 'DB_PORT',
): number {
  const raw = required(config, name);
  const port = Number(raw);

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`${name} must be an integer between 1 and 65535`);
  }
  return port;
}

function toBoolean(
  config: Record<string, unknown>,
  name: 'DB_SSL' | 'DB_LOGGING' | 'DB_MIGRATIONS_RUN',
): boolean {
  const raw = required(config, name).toLowerCase();
  if (raw !== 'true' && raw !== 'false') {
    throw new Error(`${name} must be either "true" or "false"`);
  }
  return raw === 'true';
}

function toNodeEnvironment(config: Record<string, unknown>): NodeEnvironment {
  const value = required(config, 'NODE_ENV');
  if (!['development', 'test', 'production'].includes(value)) {
    throw new Error('NODE_ENV must be development, test or production');
  }
  return value as NodeEnvironment;
}

function optional(config: Record<string, unknown>, name: keyof Environment | 'SMTP_PASS'): string | null {
  const value = config[name];
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

function toCorsOrigins(config: Record<string, unknown>): string {
  const origins = required(config, 'CORS_ORIGIN')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (!origins.length || origins.includes('*')) {
    throw new Error('CORS_ORIGIN must contain one or more explicit origins, never "*"');
  }

  for (const origin of origins) {
    let parsed: URL;
    try {
      parsed = new URL(origin);
    } catch {
      throw new Error(`CORS_ORIGIN contains an invalid origin: ${origin}`);
    }
    if (parsed.origin !== origin) {
      throw new Error(`CORS_ORIGIN must use canonical origins without paths: ${origin}`);
    }
  }
  return origins.join(',');
}

function toPublicUrl(config: Record<string, unknown>): string {
  const raw = optional(config, 'APP_PUBLIC_URL') ?? 'http://localhost:5173';
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error('APP_PUBLIC_URL must be a valid absolute URL');
  }
  return parsed.origin;
}

function toOptionalPort(
  config: Record<string, unknown>,
  name: 'SMTP_PORT',
  fallback: number | null,
): number | null {
  const raw = optional(config, name);
  if (!raw) return fallback;
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`${name} must be an integer between 1 and 65535`);
  }
  return port;
}

function toOptionalBoolean(
  config: Record<string, unknown>,
  name: 'SMTP_SECURE',
  fallback: boolean,
): boolean {
  const raw = optional(config, name);
  if (!raw) return fallback;
  const value = raw.toLowerCase();
  if (value !== 'true' && value !== 'false') {
    throw new Error(`${name} must be either "true" or "false"`);
  }
  return value === 'true';
}

function toSameSite(
  config: Record<string, unknown>,
): 'lax' | 'strict' | 'none' {
  const raw = (optional(config, 'SESSION_COOKIE_SAME_SITE') ?? 'lax').toLowerCase();
  if (raw !== 'lax' && raw !== 'strict' && raw !== 'none') {
    throw new Error('SESSION_COOKIE_SAME_SITE must be lax, strict or none');
  }
  return raw;
}

function toBooleanWithFallback(
  config: Record<string, unknown>,
  name: 'SESSION_COOKIE_SECURE',
  fallback: boolean,
): boolean {
  const raw = optional(config, name);
  if (!raw) return fallback;
  const value = raw.toLowerCase();
  if (value !== 'true' && value !== 'false') {
    throw new Error(`${name} must be either "true" or "false"`);
  }
  return value === 'true';
}

function toPositiveInteger(config: Record<string, unknown>, name: 'SESSION_TTL_HOURS', fallback: number): number {
  const raw = optional(config, name);
  const value = raw ? Number(raw) : fallback;
  if (!Number.isInteger(value) || value < 1 || value > 24 * 90) throw new Error(`${name} must be an integer between 1 and ${24 * 90}`);
  return value;
}

function toDiditMode(config: Record<string, unknown>): 'sandbox' | 'live' {
  const value = (optional(config, 'DIDIT_MODE') ?? 'sandbox').toLowerCase();
  if (value !== 'sandbox' && value !== 'live') throw new Error('DIDIT_MODE must be sandbox or live');
  return value;
}

function toDiditApiUrl(config: Record<string, unknown>): string {
  const value = optional(config, 'DIDIT_API_URL') ?? 'https://verification.didit.me';
  let parsed: URL;
  try { parsed = new URL(value); } catch { throw new Error('DIDIT_API_URL must be a valid absolute URL'); }
  if (parsed.protocol !== 'https:') throw new Error('DIDIT_API_URL must use HTTPS');
  return parsed.origin;
}

/**
 * Validates and types the raw environment. It fails fast so the application
 * never starts with a partial or invalid configuration.
 */
export function validateEnvironment(
  config: Record<string, unknown>,
): Environment {
  return {
    NODE_ENV: toNodeEnvironment(config),
    PORT: toPort(config, 'PORT'),
    CORS_ORIGIN: toCorsOrigins(config),

    DB_HOST: required(config, 'DB_HOST'),
    DB_PORT: toPort(config, 'DB_PORT'),
    DB_USERNAME: required(config, 'DB_USERNAME'),
    DB_PASSWORD: required(config, 'DB_PASSWORD'),
    DB_DATABASE: required(config, 'DB_DATABASE'),
    DB_SSL: toBoolean(config, 'DB_SSL'),
    DB_LOGGING: toBoolean(config, 'DB_LOGGING'),
    DB_MIGRATIONS_RUN: toBoolean(config, 'DB_MIGRATIONS_RUN'),
    SESSION_COOKIE_NAME: optional(config, 'SESSION_COOKIE_NAME') ?? 'matchroom_session',
    SESSION_COOKIE_SAME_SITE: toSameSite(config),
    SESSION_COOKIE_SECURE: toBooleanWithFallback(
      config,
      'SESSION_COOKIE_SECURE',
      required(config, 'NODE_ENV') === 'production',
    ),
    SESSION_TTL_HOURS: toPositiveInteger(config, 'SESSION_TTL_HOURS', 168),
    GOOGLE_CLIENT_ID: optional(config, 'GOOGLE_CLIENT_ID'),

    APP_PUBLIC_URL: toPublicUrl(config),
    MAIL_FROM: optional(config, 'MAIL_FROM'),
    SMTP_HOST: optional(config, 'SMTP_HOST'),
    SMTP_PORT: toOptionalPort(config, 'SMTP_PORT', null),
    SMTP_SECURE: toOptionalBoolean(config, 'SMTP_SECURE', false),
    SMTP_USER: optional(config, 'SMTP_USER'),
    // Brevo documents its SMTP secret as SMTP_PASS. Keep SMTP_PASSWORD for
    // existing deployments, but prefer the explicit Brevo-compatible name.
    SMTP_PASSWORD: optional(config, 'SMTP_PASS') ?? optional(config, 'SMTP_PASSWORD'),
    FIREBASE_PROJECT_ID: optional(config, 'FIREBASE_PROJECT_ID'),
    CLOUDINARY_CLOUD_NAME: optional(config, 'CLOUDINARY_CLOUD_NAME'),
    CLOUDINARY_API_KEY: optional(config, 'CLOUDINARY_API_KEY'),
    CLOUDINARY_API_SECRET: optional(config, 'CLOUDINARY_API_SECRET'),
    DIDIT_API_KEY: optional(config, 'DIDIT_API_KEY'),
    DIDIT_WORKFLOW_ID: optional(config, 'DIDIT_WORKFLOW_ID'),
    DIDIT_API_URL: toDiditApiUrl(config),
    DIDIT_MODE: toDiditMode(config),
  };
}

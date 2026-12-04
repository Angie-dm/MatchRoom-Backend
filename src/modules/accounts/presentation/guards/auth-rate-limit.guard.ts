import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { AUTH_RATE_LIMIT } from './rate-limit.decorator.js';

@Injectable()
export class AuthRateLimitGuard implements CanActivate {
  private readonly buckets = new Map<string, { count: number; resetAt: number }>();
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const options = this.reflector.getAllAndOverride<{ limit: number; windowMs: number }>(AUTH_RATE_LIMIT, [context.getHandler(), context.getClass()]);
    if (!options) return true;
    const request = context.switchToHttp().getRequest<Request & { authenticatedUserId?: string }>();
    // Authenticated endpoints must be limited per account. Otherwise every
    // local user (and operational tests) shares one IP bucket.
    const subject = request.authenticatedUserId ?? request.ip ?? request.socket.remoteAddress ?? 'unknown';
    const key = `${context.getHandler().name}:${subject}`;
    const now = Date.now(); const existing = this.buckets.get(key);
    const bucket = !existing || existing.resetAt <= now ? { count: 0, resetAt: now + options.windowMs } : existing;
    bucket.count += 1; this.buckets.set(key, bucket);
    if (bucket.count > options.limit) {
      const retryAfterSeconds = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      context.switchToHttp().getResponse<Response>().setHeader('Retry-After', String(retryAfterSeconds));
      throw new HttpException(
        { message: 'Has realizado demasiados intentos. Inténtalo nuevamente más tarde.', retryAfterSeconds },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return true;
  }
}

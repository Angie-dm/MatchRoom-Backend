import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { WsException } from '@nestjs/websockets';
import type { Socket } from 'socket.io';
import { AuthService } from '../../../accounts/application/services/auth.service.js';

interface ChatSocketData {
  userId?: string;
}

/**
 * Authenticates WebSocket connections with the same opaque session cookie used
 * by HTTP. The user id lives in `socket.data` and is re-verified on every
 * operation that touches a conversation.
 */
@Injectable()
export class ChatSessionGuard implements CanActivate {
  constructor(private readonly authService: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const client = context.switchToWs().getClient<Socket>();
    const cookie = client.handshake.headers.cookie;
    const token = this.readCookie(cookie);
    const user = token
      ? await this.authService.getUserFromSession(token)
      : undefined;

    if (!user) {
      throw new WsException('Authentication is required');
    }

    (client.data as ChatSocketData).userId = user.id;
    return true;
  }

  private readCookie(header?: string): string | undefined {
    if (!header) return undefined;

    const prefix = `${this.authService.cookieName}=`;
    return header
      .split(';')
      .map((value) => value.trim())
      .find((value) => value.startsWith(prefix))
      ?.slice(prefix.length);
  }
}

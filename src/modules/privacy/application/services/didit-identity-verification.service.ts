import { BadGatewayException, BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { env } from '../../../../config/env.js';
import { User } from '../../../accounts/domain/entities/user.entity.js';
import { IdentityVerification, type VerificationStatus } from '../../domain/entities/identity-verification.entity.js';

type DiditSession = { session_id?: string; url?: string; vendor_data?: string; status?: string };
type DiditDecision = { session_id?: string; session_url?: string; vendor_data?: string; status?: string };

export type DiditIdentityStatus = {
  status: User['identityStatus'];
  verified: boolean;
  mode: 'sandbox' | 'live';
  verificationUrl: string | null;
};

@Injectable()
export class DiditIdentityVerificationService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(IdentityVerification) private readonly verifications: Repository<IdentityVerification>,
  ) {}

  async createSession(userId: string): Promise<DiditIdentityStatus> {
    this.assertConfigured();
    const user = await this.users.findOneBy({ id: userId });
    if (!user) throw new BadRequestException('No encontramos la cuenta.');
    if (user.identityStatus === 'verified' && user.identityVerifiedAt) return this.toStatus(user, null);

    const current = await this.activeVerification(userId);
    if (current?.providerReference) {
      return this.refresh(userId, current);
    }

    const response = await this.didit('/v3/session/', {
      method: 'POST',
      body: JSON.stringify({
        workflow_id: env.DIDIT_WORKFLOW_ID,
        vendor_data: this.vendorData(userId),
        callback: `${env.APP_PUBLIC_URL}/perfil?didit=return`,
        callback_method: 'redirect',
        language: 'es',
      }),
    }) as DiditSession;

    if (!response.session_id || !response.url || response.vendor_data !== this.vendorData(userId)) {
      throw new BadGatewayException('Didit devolvió una sesión de verificación inválida.');
    }

    const attemptNumber = (await this.verifications.count({ where: { userId } })) + 1;
    const verification = this.verifications.create({
      userId,
      provider: 'didit',
      providerReference: response.session_id,
      status: 'in_progress',
      attemptNumber,
      rejectionCode: null,
      completedAt: null,
    });
    await this.verifications.save(verification);
    user.identityStatus = 'in_progress';
    user.identityVerifiedAt = null;
    await this.users.save(user);
    return { status: 'in_progress', verified: false, mode: env.DIDIT_MODE, verificationUrl: response.url };
  }

  async status(userId: string): Promise<DiditIdentityStatus> {
    const user = await this.users.findOneBy({ id: userId });
    if (!user) throw new BadRequestException('No encontramos la cuenta.');
    const current = await this.activeVerification(userId);
    return current ? this.refresh(userId, current) : this.toStatus(user, null);
  }

  private async refresh(userId: string, verification: IdentityVerification): Promise<DiditIdentityStatus> {
    const user = await this.users.findOneByOrFail({ id: userId });
    if (!verification.providerReference) return this.toStatus(user, null);
    const decision = await this.didit(`/v3/session/${encodeURIComponent(verification.providerReference)}/decision/`) as DiditDecision;
    if (decision.session_id !== verification.providerReference || decision.vendor_data !== this.vendorData(userId)) {
      throw new BadGatewayException('Didit devolvió una decisión que no corresponde a esta cuenta.');
    }
    const status = String(decision.status ?? '').toLowerCase().replaceAll(' ', '_');
    if (status === 'approved') {
      // Sandbox decisions are deliberately never an official identity attestation.
      const nextStatus: VerificationStatus = env.DIDIT_MODE === 'live' ? 'verified' : 'manual_review';
      verification.status = nextStatus;
      verification.completedAt = new Date();
      verification.rejectionCode = env.DIDIT_MODE === 'live' ? null : 'sandbox_result';
      user.identityStatus = nextStatus;
      user.identityVerifiedAt = env.DIDIT_MODE === 'live' ? new Date() : null;
      await Promise.all([this.verifications.save(verification), this.users.save(user)]);
    } else if (status === 'declined' || status === 'rejected') {
      verification.status = 'rejected'; verification.completedAt = new Date(); verification.rejectionCode = 'didit_declined';
      user.identityStatus = 'rejected'; user.identityVerifiedAt = null;
      await Promise.all([this.verifications.save(verification), this.users.save(user)]);
    } else if (status === 'in_review') {
      verification.status = 'manual_review'; user.identityStatus = 'manual_review';
      await Promise.all([this.verifications.save(verification), this.users.save(user)]);
    }
    return this.toStatus(user, typeof decision.session_url === 'string' ? decision.session_url : null);
  }

  private async activeVerification(userId: string): Promise<IdentityVerification | null> {
    return this.verifications.findOne({
      where: { userId, status: 'in_progress' },
      select: ['id', 'userId', 'provider', 'providerReference', 'status', 'attemptNumber', 'rejectionCode', 'completedAt'],
    });
  }

  private async didit(path: string, init: RequestInit = {}): Promise<unknown> {
    this.assertConfigured();
    let response: Response;
    try {
      response = await fetch(`${env.DIDIT_API_URL}${path}`, {
        ...init,
        headers: { accept: 'application/json', 'content-type': 'application/json', 'x-api-key': env.DIDIT_API_KEY! },
      });
    } catch { throw new ServiceUnavailableException('No fue posible conectar con Didit.'); }
    if (!response.ok) throw new BadGatewayException(`Didit rechazó la solicitud (${response.status}).`);
    return response.json();
  }

  private assertConfigured(): void {
    if (!env.DIDIT_API_KEY || !env.DIDIT_WORKFLOW_ID) throw new ServiceUnavailableException('La verificación de identidad no está configurada.');
  }
  private vendorData(userId: string): string { return `matchroom-user:${userId}`; }
  private toStatus(user: User, verificationUrl: string | null): DiditIdentityStatus {
    return { status: user.identityStatus, verified: user.identityStatus === 'verified' && Boolean(user.identityVerifiedAt), mode: env.DIDIT_MODE, verificationUrl };
  }
}

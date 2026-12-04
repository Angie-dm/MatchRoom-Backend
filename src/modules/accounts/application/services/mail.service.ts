import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../../../../config/env.js';

/**
 * Email delivery for the accounts module.
 *
 * When SMTP is configured it uses nodemailer. Without SMTP it logs the message
 * (including the one-time link) in development/test so the flows can be
 * exercised locally, and fails with 503 in production instead of pretending
 * the email was sent.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: Transporter | null = this.createTransporter();

  /**
   * Opens an SMTP connection and authenticates without sending an email.
   * Kept public for operational checks; it never returns credentials.
   */
  async verifyConnection(): Promise<void> {
    if (!this.transporter) {
      throw new ServiceUnavailableException(
        'Email delivery is not configured (set SMTP_HOST, MAIL_FROM and credentials)',
      );
    }
    await this.transporter.verify();
    this.logger.log('SMTP connection and authentication verified');
  }

  async sendVerificationEmail(to: string, token: string): Promise<void> {
    const link = `${env.APP_PUBLIC_URL}/verificar-correo?token=${encodeURIComponent(token)}`;
    const greeting = to.split('@')[0] || 'hola';
    await this.send({
      to,
      subject: 'Verifica tu correo en Match Room',
      text: [
        `Hola ${greeting},`,
        '',
        'Verifica tu correo electrónico para activar tu cuenta de Match Room.',
        'Este enlace vence en 24 horas y sólo puede usarse una vez:',
        link,
        '',
        'Si no solicitaste este registro, puedes ignorar este correo de forma segura.',
        '',
        'Match Room',
      ].join('\n'),
      html: this.verificationHtml(link, greeting),
    });
  }

  async sendPasswordResetEmail(to: string, token: string): Promise<void> {
    const link = `${env.APP_PUBLIC_URL}/restablecer-contrasena?token=${encodeURIComponent(token)}`;
    await this.send({
      to,
      subject: 'Restablece tu contraseña de Match Room',
      text: [
        'Recibimos una solicitud para restablecer tu contraseña.',
        '',
        'Abre este enlace para crear una nueva (vence en 1 hora):',
        link,
        '',
        'Si no solicitaste el cambio, ignora este mensaje.',
      ].join('\n'),
    });
  }

  private async send(message: {
    to: string;
    subject: string;
    text: string;
    html?: string;
  }): Promise<void> {
    if (!this.transporter) {
      if (env.NODE_ENV === 'production') {
        throw new ServiceUnavailableException(
          'Email delivery is not configured (set SMTP_HOST, MAIL_FROM and credentials)',
        );
      }
      this.logger.log(
        `Correo no enviado (SMTP sin configurar). Para: ${message.to} | ${message.subject}\n${message.text}`,
      );
      return;
    }

    const result = await this.transporter.sendMail({
      from: env.MAIL_FROM ?? undefined,
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html,
    });
    this.logger.log(
      `SMTP accepted message ${result.messageId} (${result.accepted?.length ?? 0} recipient(s))`,
    );
  }

  private createTransporter(): Transporter | null {
    if (!env.SMTP_HOST || !env.MAIL_FROM) return null;
    return nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT ?? 587,
      secure: env.SMTP_SECURE,
      // Brevo's port 587 is STARTTLS, not implicit TLS. Requiring the upgrade
      // prevents credentials from being sent if the server cannot negotiate TLS.
      requireTLS: !env.SMTP_SECURE,
      tls: { minVersion: 'TLSv1.2' },
      auth:
        env.SMTP_USER && env.SMTP_PASSWORD
          ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD }
          : undefined,
    });
  }

  private verificationHtml(link: string, greeting: string): string {
    const safeLink = escapeHtml(link);
    const safeGreeting = escapeHtml(greeting);
    return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Verifica tu correo electrónico</title></head>
<body style="margin:0;background:#f7f5ff;font-family:Arial,sans-serif;color:#241b35">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px"><tr><td align="center">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border-radius:20px;overflow:hidden">
      <tr><td style="background:#6d28d9;padding:28px 32px;color:#ffffff;font-size:24px;font-weight:700">Match Room</td></tr>
      <tr><td style="padding:32px"><p style="margin:0 0 16px;font-size:16px">Hola ${safeGreeting},</p>
        <h1 style="margin:0 0 16px;font-size:26px;line-height:1.25;color:#2e1065">Verifica tu correo electrónico</h1>
        <p style="margin:0 0 24px;line-height:1.6">Confirma tu correo para activar tu cuenta y comenzar a usar Match Room.</p>
        <p style="margin:0 0 24px"><a href="${safeLink}" style="display:inline-block;background:#6d28d9;color:#ffffff;text-decoration:none;font-weight:700;padding:14px 22px;border-radius:10px">Verificar mi correo electrónico</a></p>
        <p style="margin:0 0 8px;line-height:1.6">Si el botón no funciona, copia y pega este enlace en tu navegador:</p>
        <p style="margin:0 0 24px;word-break:break-all"><a href="${safeLink}" style="color:#6d28d9">${safeLink}</a></p>
        <p style="margin:0 0 16px;line-height:1.6">Este enlace vence en 24 horas y sólo puede utilizarse una vez.</p>
        <p style="margin:0;line-height:1.6;color:#6b7280">Si no solicitaste el registro, ignora este correo. No se realizará ningún cambio en tu cuenta.</p>
      </td></tr>
      <tr><td style="padding:20px 32px;background:#f5f3ff;color:#6b7280;font-size:12px">© Match Room · Encuentra tu espacio, comparte tu hogar.</td></tr>
    </table>
  </td></tr></table>
</body></html>`;
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>'"]/g, (character) => (
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[character] ?? character
  ));
}

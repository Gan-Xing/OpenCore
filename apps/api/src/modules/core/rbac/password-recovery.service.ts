import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createApiErrorBody } from '@opencore/common';
import { PrismaService } from '@opencore/database';
import {
  hashSecurityPasswordAsync,
  verifyLoginPassword,
} from '@opencore/security';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { createTransactionalSmtpSender } from '../../integration/integration/integration.delivery-adapter';
import type { ConfirmPasswordRecoveryDto } from './rbac.dto';

const lifetimeMs = 15 * 60_000;
const resendDelayMs = 60_000;
const selectAccount = {
  id: true,
  username: true,
  passwordHash: true,
  enabled: true,
};

@Injectable()
export class PasswordRecoveryService {
  private readonly logger = new Logger(PasswordRecoveryService.name);

  constructor(private readonly prisma: PrismaService) {}

  async request(input: string) {
    const email = normalizeEmail(input);
    const send = recoverySender();
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: selectAccount,
    });
    if (!user?.enabled) return { accepted: true };

    const code = randomBytes(18).toString('base64url');
    const digest = recoveryDigest(email, user.passwordHash, code);
    const expiresAt = new Date(Date.now() + lifetimeMs);
    const issued = await this.prisma.user.updateMany({
      where: {
        id: user.id,
        email,
        passwordHash: user.passwordHash,
        enabled: true,
        OR: [
          { passwordResetExpiresAt: null },
          {
            passwordResetExpiresAt: {
              lte: new Date(expiresAt.getTime() - resendDelayMs),
            },
          },
        ],
      },
      data: { passwordResetDigest: digest, passwordResetExpiresAt: expiresAt },
    });

    if (issued.count === 1) {
      // Do not expose account existence through SMTP response time or errors.
      void send({
        to: email,
        subject: 'OpenCore · 重置密码 / Reset password',
        text: `密码重置码 / Password reset code\n\n${code}\n\n15 分钟内有效，请勿转发。如非本人申请，请忽略此邮件。\nValid for 15 minutes. Do not share this code. Ignore this email if you did not request it.`,
      }).catch(() => {
        this.logger.error(
          'Password recovery delivery failed. Check the SMTP settings.',
        );
      });
    }
    return { accepted: true };
  }

  async confirm(body: ConfirmPasswordRecoveryDto) {
    const email = normalizeEmail(body?.email);
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    if (!/^[\w-]{24}$/u.test(code)) throw invalidCode();
    const password = body.newPassword;
    if (
      typeof password !== 'string' ||
      password.length < 8 ||
      password.length > 128 ||
      password.trim() !== password
    ) {
      throw new BadRequestException(
        createApiErrorBody({
          code: 'AUTH_RECOVERY_PASSWORD_INVALID',
          message:
            'Enter 8 to 128 characters without leading or trailing spaces.',
        }),
      );
    }
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: {
        ...selectAccount,
        passwordResetDigest: true,
        passwordResetExpiresAt: true,
      },
    });
    if (
      !user?.enabled ||
      !user.passwordResetDigest ||
      !user.passwordResetExpiresAt ||
      user.passwordResetExpiresAt <= new Date()
    )
      throw invalidCode();
    const digest = recoveryDigest(email, user.passwordHash, code);
    const expected = Buffer.from(user.passwordResetDigest);
    const supplied = Buffer.from(digest);
    if (
      expected.length !== supplied.length ||
      !timingSafeEqual(expected, supplied)
    )
      throw invalidCode();
    // Reject invalid codes before running either expensive password operation.
    if ((await verifyLoginPassword(password, user.passwordHash)).valid) {
      throw new BadRequestException(
        createApiErrorBody({
          code: 'SYSTEM_USER_PASSWORD_UNCHANGED',
          message: 'New password must be different from the old password.',
        }),
      );
    }
    const passwordHash = await hashSecurityPasswordAsync(password);

    await this.prisma.$transaction(async (tx) => {
      // The conditional write consumes the code exactly once, including parallel submissions.
      const updated = await tx.user.updateMany({
        where: {
          id: user.id,
          email,
          enabled: true,
          passwordHash: user.passwordHash,
          passwordResetDigest: digest,
          passwordResetExpiresAt: { gt: new Date() },
        },
        data: {
          passwordHash,
          passwordResetDigest: null,
          passwordResetExpiresAt: null,
          forcePasswordChange: false,
        },
      });
      if (updated.count !== 1) throw invalidCode();
      await tx.onlineUserSession.updateMany({
        where: { username: user.username, revokedAt: null },
        data: {
          revokedAt: new Date(),
          revokedBy: user.username,
          revokedReason: 'Password recovery',
        },
      });
      await tx.loginLockout.deleteMany({ where: { username: user.username } });
    });
    return { accepted: true };
  }
}

function recoveryDigest(email: string, passwordHash: string, code: string) {
  return createHash('sha256')
    .update(JSON.stringify([email, passwordHash, code]))
    .digest('hex');
}

function normalizeEmail(value: string) {
  const email = typeof value === 'string' ? value.trim() : '';
  if (
    email.length > 254 ||
    !/^[^\s@<>,;:"]+@[^\s@<>,;:"]+\.[^\s@<>,;:"]+$/u.test(email)
  ) {
    throw new BadRequestException(
      createApiErrorBody({
        code: 'SYSTEM_USER_EMAIL_INVALID',
        message: 'Enter a valid email address.',
      }),
    );
  }
  return email;
}

function invalidCode() {
  return new BadRequestException(
    createApiErrorBody({
      code: 'AUTH_RECOVERY_CODE_INVALID',
      message: 'The code is invalid or has expired.',
    }),
  );
}

function recoverySender() {
  const host = process.env.OPENCORE_RECOVERY_SMTP_HOST?.trim();
  const from = process.env.OPENCORE_RECOVERY_SMTP_FROM?.trim();
  const tlsMode = process.env.OPENCORE_RECOVERY_SMTP_TLS || 'starttls-required';
  const loopback = host === '127.0.0.1' || host === 'localhost';
  try {
    if (
      !host ||
      !from ||
      !(
        tlsMode === 'implicit-tls' ||
        tlsMode === 'starttls-required' ||
        (loopback && tlsMode === 'plain')
      )
    )
      throw new Error('Missing or invalid SMTP settings');
    return createTransactionalSmtpSender(
      {
        host,
        from,
        tlsMode,
        port: process.env.OPENCORE_RECOVERY_SMTP_PORT || undefined,
        username: process.env.OPENCORE_RECOVERY_SMTP_USERNAME,
      },
      process.env.OPENCORE_RECOVERY_SMTP_PASSWORD,
    );
  } catch {
    throw new ServiceUnavailableException(
      createApiErrorBody({
        code: 'AUTH_RECOVERY_UNAVAILABLE',
        message:
          'Email recovery is not configured. Contact your administrator.',
      }),
    );
  }
}

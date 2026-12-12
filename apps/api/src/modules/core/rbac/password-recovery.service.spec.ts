import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { PrismaService } from '@opencore/database';
import { hashSecurityPassword } from '@opencore/security';
import { PasswordRecoveryService } from './password-recovery.service';
import { createTransactionalSmtpSender } from '../../integration/integration/integration.delivery-adapter';

jest.mock('../../integration/integration/integration.delivery-adapter', () => ({
  createTransactionalSmtpSender: jest.fn(),
}));

function setup() {
  const send = jest.fn().mockResolvedValue(undefined);
  jest.mocked(createTransactionalSmtpSender).mockReturnValue(send);
  const account = {
    id: 'test-id',
    username: 'test-user',
    email: 'person@example.test',
    enabled: true,
    passwordHash: hashSecurityPassword('old-password'),
  };
  const user = {
    findUnique: jest.fn().mockResolvedValue(account),
    updateMany: jest.fn().mockResolvedValue({ count: 1 }),
  };
  const tx = {
    user,
    loginLockout: { deleteMany: jest.fn() },
    onlineUserSession: { updateMany: jest.fn() },
  };
  const prisma = {
    user,
    $transaction: jest.fn().mockImplementation((fn) => fn(tx)),
  };
  const service = new PasswordRecoveryService(
    prisma as unknown as PrismaService,
  );
  return { account, send, service, ...tx };
}

describe('password recovery', () => {
  const originalEnv = process.env;
  beforeEach(() => {
    process.env = {
      ...originalEnv,
      OPENCORE_RECOVERY_SMTP_HOST: '127.0.0.1',
      OPENCORE_RECOVERY_SMTP_TLS: 'plain',
      OPENCORE_RECOVERY_SMTP_FROM: 'support@example.test',
    };
  });
  afterEach(() => {
    process.env = originalEnv;
    jest.clearAllMocks();
  });

  it('rejects unconfigured recovery uniformly, even for unknown accounts', async () => {
    const { service, user, account } = setup();
    delete process.env.OPENCORE_RECOVERY_SMTP_HOST;
    await expect(service.request(account.email)).rejects.toThrow(
      ServiceUnavailableException,
    );
    expect(user.findUnique).not.toHaveBeenCalled();
  });

  it('does not allow cleartext transport to an external SMTP server', async () => {
    const { service, account } = setup();
    process.env.OPENCORE_RECOVERY_SMTP_HOST = 'smtp.example.test';
    await expect(service.request(account.email)).rejects.toThrow(
      ServiceUnavailableException,
    );
  });

  it('returns the same response for unavailable, throttled and valid accounts', async () => {
    const { service, send, user, account } = setup();
    user.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ ...account, enabled: false });
    user.updateMany.mockResolvedValueOnce({ count: 0 });
    for (let i = 0; i < 4; i++) {
      await expect(service.request(account.email)).resolves.toEqual({
        accepted: true,
      });
    }
    expect(send).toHaveBeenCalledTimes(1);
    expect(user.updateMany).toHaveBeenCalledTimes(2);
    const { text, to } = send.mock.calls[0][0];
    const code = text.match(/[\w-]{24}/u)?.[0];
    expect(code).toHaveLength(24);
    expect(to).toBe(account.email);
    expect(JSON.stringify(user.updateMany.mock.calls)).not.toContain(code);
  });

  it('requires a single successful conditional update before revoking sessions', async () => {
    const { service, send, user, account, onlineUserSession, loginLockout } =
      setup();
    await service.request(account.email);
    user.findUnique.mockResolvedValue({
      ...account,
      ...user.updateMany.mock.calls[0][0].data,
    });
    user.updateMany.mockClear();
    const input = {
      email: account.email,
      code: send.mock.calls[0][0].text.match(/[\w-]{24}/u)[0],
      newPassword: 'new-password',
    };
    await expect(
      service.confirm({ ...input, newPassword: 'old-password' }),
    ).rejects.toThrow(BadRequestException);
    expect(user.updateMany).not.toHaveBeenCalled();
    user.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(service.confirm(input)).rejects.toThrow(BadRequestException);
    expect(onlineUserSession.updateMany).not.toHaveBeenCalled();
    await expect(service.confirm(input)).resolves.toEqual({ accepted: true });
    expect(user.updateMany).toHaveBeenLastCalledWith({
      where: expect.objectContaining({
        id: account.id,
        enabled: true,
        passwordHash: account.passwordHash,
        email: account.email,
        passwordResetDigest: expect.any(String),
        passwordResetExpiresAt: { gt: expect.any(Date) },
      }),
      data: expect.objectContaining({
        passwordResetDigest: null,
        passwordResetExpiresAt: null,
        forcePasswordChange: false,
      }),
    });
    expect(onlineUserSession.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { username: account.username, revokedAt: null },
      }),
    );
    expect(loginLockout.deleteMany).toHaveBeenCalledWith({
      where: { username: account.username },
    });
  });

  it('validates the mailbox, code and new password before processing', async () => {
    const { service, account, user } = setup();
    await expect(service.request('a@b.org,other@b.org')).rejects.toThrow(
      BadRequestException,
    );
    await expect(
      service.confirm({
        email: account.email,
        code: '123',
        newPassword: 'new-password',
      }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.confirm({
        email: account.email,
        code: 'a'.repeat(24),
        newPassword: '123',
      }),
    ).rejects.toThrow(BadRequestException);
    expect(user.findUnique).not.toHaveBeenCalled();
  });
});

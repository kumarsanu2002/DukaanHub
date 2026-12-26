import crypto from 'node:crypto';
import type { Role, User } from '@prisma/client';
import { env } from '../config/env';
import { AppError } from '../lib/errors';
import { hashPassword, verifyPassword } from '../lib/password';
import { prisma } from '../lib/prisma';
import { generateRefreshToken, hashToken, signAccessToken } from '../lib/tokens';
import { recordAudit } from './audit.service';
import { emailService } from './email.service';
import type { LoginInput, RegisterInput, UpdateProfileInput } from '../validators/auth.schema';

export type PublicUser = {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  avatarUrl: string | null;
  roles: Role[];
  emailVerifiedAt: Date | null;
  createdAt: Date;
};

export type SessionTokens = {
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
};

type SessionContext = { ip?: string; userAgent?: string };

const userWithRoles = { roles: { select: { role: true } } } as const;

function toPublicUser(user: User & { roles: { role: Role }[] }): PublicUser {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    phone: user.phone,
    avatarUrl: user.avatarUrl,
    roles: user.roles.map((entry) => entry.role),
    emailVerifiedAt: user.emailVerifiedAt,
    createdAt: user.createdAt,
  };
}

const DAY_MS = 24 * 60 * 60 * 1000;

function webUrl(path: string) {
  return `${env.PUBLIC_WEB_URL.replace(/\/+$/, '')}${path}`;
}

async function issueAccountToken(userId: string, type: 'EMAIL_VERIFY' | 'PASSWORD_RESET', ttlMs: number) {
  const raw = crypto.randomBytes(32).toString('hex');
  await prisma.accountToken.deleteMany({ where: { userId, type, usedAt: null } });
  await prisma.accountToken.create({
    data: { userId, type, tokenHash: hashToken(raw), expiresAt: new Date(Date.now() + ttlMs) },
  });
  return raw;
}

async function consumeAccountToken(raw: string, type: 'EMAIL_VERIFY' | 'PASSWORD_RESET') {
  const stored = await prisma.accountToken.findUnique({ where: { tokenHash: hashToken(raw) } });
  if (!stored || stored.type !== type || stored.usedAt || stored.expiresAt.getTime() <= Date.now()) {
    throw AppError.badRequest('This link is not valid or has expired');
  }
  const claimed = await prisma.accountToken.updateMany({ where: { id: stored.id, usedAt: null }, data: { usedAt: new Date() } });
  if (claimed.count === 0) throw AppError.badRequest('This link is not valid or has expired');
  return stored.userId;
}

async function sendVerificationMail(userId: string) {
  const user = await prisma.user.findFirst({ where: { id: userId, deletedAt: null }, select: { id: true, email: true, fullName: true } });
  if (!user) throw AppError.notFound('User not found');
  const raw = await issueAccountToken(user.id, 'EMAIL_VERIFY', DAY_MS);
  await emailService.sendSafe({
    to: user.email,
    subject: 'Verify your DukaanHub email address',
    text: `Hi ${user.fullName},\n\nConfirm your email address with this link:\n${webUrl(`/verify-email?token=${raw}`)}\n\nThe link works for 24 hours. If you did not create a DukaanHub account, ignore this email.`,
  });
  return raw;
}

async function createSession(userId: string, roles: Role[], context: SessionContext): Promise<SessionTokens> {
  const { token, hash } = generateRefreshToken();
  const refreshExpiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);

  await prisma.refreshToken.create({
    data: {
      userId,
      tokenHash: hash,
      expiresAt: refreshExpiresAt,
      createdByIp: context.ip,
      userAgent: context.userAgent?.slice(0, 300),
    },
  });

  return {
    accessToken: signAccessToken(userId, roles),
    refreshToken: token,
    refreshExpiresAt,
  };
}

export const authService = {
  async register(input: RegisterInput, context: SessionContext) {
    const existing = await prisma.user.findUnique({ where: { email: input.email }, select: { id: true } });
    if (existing) throw AppError.conflict('An account with this email already exists');

    if (input.phone) {
      const phoneTaken = await prisma.user.findUnique({ where: { phone: input.phone }, select: { id: true } });
      if (phoneTaken) throw AppError.conflict('An account with this phone number already exists');
    }

    const roles: Role[] = input.accountType === 'SHOP_OWNER' ? ['CUSTOMER', 'SHOP_OWNER'] : ['CUSTOMER'];
    const passwordHash = await hashPassword(input.password);

    const user = await prisma.user.create({
      data: {
        email: input.email,
        phone: input.phone,
        fullName: input.fullName,
        passwordHash,
        roles: { create: roles.map((role) => ({ role })) },
        cart: { create: {} },
      },
      include: userWithRoles,
    });

    await recordAudit({
      actorId: user.id,
      action: 'auth.register',
      entityType: 'User',
      entityId: user.id,
      metadata: { accountType: input.accountType },
      ip: context.ip,
      userAgent: context.userAgent,
    });

    await sendVerificationMail(user.id);

    const tokens = await createSession(user.id, roles, context);
    return { user: toPublicUser(user), tokens };
  },

  async login(input: LoginInput, context: SessionContext) {
    const user = await prisma.user.findUnique({ where: { email: input.email }, include: userWithRoles });
    // Constant-ish response: same error for unknown email and wrong password.
    const passwordOk = user ? await verifyPassword(input.password, user.passwordHash) : false;
    if (!user || !passwordOk || !user.isActive || user.deletedAt) {
      throw AppError.unauthorized('Email or password is not correct');
    }

    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    await recordAudit({
      actorId: user.id,
      action: 'auth.login',
      entityType: 'User',
      entityId: user.id,
      ip: context.ip,
      userAgent: context.userAgent,
    });

    const tokens = await createSession(
      user.id,
      user.roles.map((entry) => entry.role),
      context,
    );
    return { user: toPublicUser(user), tokens };
  },

  /** Rotates a refresh token. Reuse of a revoked token revokes the whole family. */
  async refresh(rawToken: string | undefined, context: SessionContext) {
    if (!rawToken) throw AppError.unauthorized('Missing refresh token');
    const tokenHash = hashToken(rawToken);
    const stored = await prisma.refreshToken.findUnique({ where: { tokenHash } });
    if (!stored) throw AppError.unauthorized('Refresh token is not valid');

    if (stored.revokedAt) {
      await prisma.refreshToken.updateMany({
        where: { userId: stored.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw AppError.unauthorized('Refresh token already used. Please sign in again.');
    }
    if (stored.expiresAt.getTime() <= Date.now()) throw AppError.unauthorized('Session expired. Please sign in again.');

    const user = await prisma.user.findFirst({
      where: { id: stored.userId, isActive: true, deletedAt: null },
      include: userWithRoles,
    });
    if (!user) throw AppError.unauthorized('Account is not active');

    const roles = user.roles.map((entry) => entry.role);
    const next = generateRefreshToken();
    const refreshExpiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);

    await prisma.$transaction([
      prisma.refreshToken.update({
        where: { id: stored.id },
        data: { revokedAt: new Date(), replacedByHash: next.hash },
      }),
      prisma.refreshToken.create({
        data: {
          userId: user.id,
          tokenHash: next.hash,
          expiresAt: refreshExpiresAt,
          createdByIp: context.ip,
          userAgent: context.userAgent?.slice(0, 300),
        },
      }),
    ]);

    return {
      user: toPublicUser(user),
      tokens: {
        accessToken: signAccessToken(user.id, roles),
        refreshToken: next.token,
        refreshExpiresAt,
      },
    };
  },

  async logout(rawToken: string | undefined) {
    if (!rawToken) return;
    await prisma.refreshToken.updateMany({
      where: { tokenHash: hashToken(rawToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  },

  async logoutAll(userId: string) {
    await prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
  },

  async me(userId: string) {
    const user = await prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      include: { ...userWithRoles, ownedShops: { select: { id: true, name: true, slug: true, status: true } } },
    });
    if (!user) throw AppError.notFound('User not found');
    return { ...toPublicUser(user), shops: user.ownedShops };
  },

  async sendVerificationEmail(userId: string) {
    const user = await prisma.user.findFirst({ where: { id: userId, deletedAt: null }, select: { emailVerifiedAt: true } });
    if (!user) throw AppError.notFound('User not found');
    if (user.emailVerifiedAt) return { sent: false, alreadyVerified: true };
    await sendVerificationMail(userId);
    return { sent: true, alreadyVerified: false };
  },

  async verifyEmail(rawToken: string) {
    const userId = await consumeAccountToken(rawToken, 'EMAIL_VERIFY');
    const user = await prisma.user.findFirst({ where: { id: userId, deletedAt: null }, include: userWithRoles });
    if (!user) throw AppError.notFound('User not found');
    if (!user.emailVerifiedAt) {
      await prisma.user.update({ where: { id: user.id }, data: { emailVerifiedAt: new Date() } });
    }
    await recordAudit({ actorId: user.id, action: 'auth.email.verify', entityType: 'User', entityId: user.id });
    return { verified: true, email: user.email };
  },

  /** Always answers the same way, so the form cannot reveal which emails exist. */
  async forgotPassword(email: string) {
    const user = await prisma.user.findFirst({ where: { email, isActive: true, deletedAt: null }, select: { id: true, email: true, fullName: true } });
    if (user) {
      const raw = await issueAccountToken(user.id, 'PASSWORD_RESET', 60 * 60 * 1000);
      await emailService.sendSafe({
        to: user.email,
        subject: 'Reset your DukaanHub password',
        text: `Hi ${user.fullName},\n\nUse this link to choose a new password:\n${webUrl(`/reset-password?token=${raw}`)}\n\nThe link works for 1 hour. If you did not ask for this, ignore this email; your password stays the same.`,
      });
    }
    return { sent: true };
  },

  async resetPassword(rawToken: string, password: string) {
    const userId = await consumeAccountToken(rawToken, 'PASSWORD_RESET');
    const passwordHash = await hashPassword(password);
    await prisma.$transaction([
      prisma.user.update({ where: { id: userId }, data: { passwordHash } }),
      prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
    await recordAudit({ actorId: userId, action: 'auth.password.reset', entityType: 'User', entityId: userId });
    return { reset: true };
  },

  async updateProfile(userId: string, input: UpdateProfileInput) {
    if (input.phone) {
      const taken = await prisma.user.findFirst({
        where: { phone: input.phone, NOT: { id: userId } },
        select: { id: true },
      });
      if (taken) throw AppError.conflict('This phone number is already in use');
    }
    const user = await prisma.user.update({
      where: { id: userId },
      data: {
        ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.avatarUrl !== undefined ? { avatarUrl: input.avatarUrl } : {}),
      },
      include: userWithRoles,
    });
    return toPublicUser(user);
  },
};

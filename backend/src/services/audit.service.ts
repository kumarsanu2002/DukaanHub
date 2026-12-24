import { prisma } from '../lib/prisma';
import { logger } from '../lib/logger';
import type { Prisma } from '@prisma/client';

type AuditInput = {
  actorId?: string | null;
  shopId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Prisma.InputJsonValue;
  ip?: string;
  userAgent?: string;
};

/** Records sensitive actions. Failures never break the business action. */
export async function recordAudit(input: AuditInput): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        actorId: input.actorId ?? null,
        shopId: input.shopId ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        metadata: input.metadata,
        ip: input.ip,
        userAgent: input.userAgent?.slice(0, 300),
      },
    });
  } catch (error) {
    logger.error('Failed to write audit log', {
      action: input.action,
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

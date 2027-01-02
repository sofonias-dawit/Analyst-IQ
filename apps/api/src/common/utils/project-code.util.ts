import type { PrismaService } from '../prisma/prisma.service';

/**
 * Atomically allocates the next per-project human-readable code (e.g., BR-001, RULE-004, FND-002).
 * Single shared helper eliminating duplication across extraction, requirements, and gap scanning.
 */
export async function nextProjectCode(
  prisma: PrismaService,
  projectId: string,
  prefix: string,
): Promise<string> {
  const counter = await prisma.projectCounter.upsert({
    where: { projectId_entityType: { projectId, entityType: prefix } },
    update: { nextNumber: { increment: 1 } },
    create: { projectId, entityType: prefix, nextNumber: 2 },
  });
  const seq = counter.nextNumber - 1;
  return `${prefix}-${String(seq).padStart(3, '0')}`;
}

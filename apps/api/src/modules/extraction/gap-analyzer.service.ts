import { Injectable } from '@nestjs/common';
import { RequirementStatus } from '@analystiq/shared';
import type { AuthenticatedUser } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../common/prisma/prisma.service';
import { jaccardSimilarity } from '../requirements/requirements.service';

export interface CandidateFinding {
  findingType: 'CONTRADICTION' | 'DUPLICATE' | 'UNDEFINED_ACTOR' | 'UNSUPPORTED_REQ';
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  title: string;
  description: string;
  suggestedClarification: string;
  relatedRequirementIds: string[];
}

function extractNumbers(text: string): number[] {
  const matches = text.match(/\b\d[\d,]*(?:\.\d+)?\b/g) ?? [];
  return matches
    .map((m) => Number(m.replace(/,/g, '')))
    .filter((n) => Number.isFinite(n) && n >= 100);
}

/**
 * Pure heuristic gap/conflict detector (fully testable without a DB).
 * Always labels results as potential findings for human review.
 */
export function detectGapAndConflictCandidates(
  requirements: Array<{
    id: string;
    code: string;
    title: string;
    description: string;
    actorId: string | null;
    origin: string;
    sourceCount: number;
  }>,
): CandidateFinding[] {
  const findings: CandidateFinding[] = [];

  for (const r of requirements) {
    if (!r.actorId) {
      findings.push({
        findingType: 'UNDEFINED_ACTOR',
        severity: 'MEDIUM',
        title: `Missing responsible actor on ${r.code}`,
        description: `"${r.title}" has no assigned business actor or department owner.`,
        suggestedClarification: `Which role or department is accountable for ${r.code}?`,
        relatedRequirementIds: [r.id],
      });
    }

    if (r.origin === 'MANUAL' && r.sourceCount === 0) {
      findings.push({
        findingType: 'UNSUPPORTED_REQ',
        severity: 'LOW',
        title: `No supporting source document for ${r.code}`,
        description: `"${r.title}" was added manually without a linked source document citation.`,
        suggestedClarification: `Attach a policy reference or confirm management sign-off for ${r.code}.`,
        relatedRequirementIds: [r.id],
      });
    }
  }

  for (let i = 0; i < requirements.length; i += 1) {
    for (let j = i + 1; j < requirements.length; j += 1) {
      const a = requirements[i];
      const b = requirements[j];
      const textA = `${a.title} ${a.description}`;
      const textB = `${b.title} ${b.description}`;
      const sim = jaccardSimilarity(textA, textB);

      if (sim >= 0.72) {
        findings.push({
          findingType: 'DUPLICATE',
          severity: 'MEDIUM',
          title: `Potential duplicate: ${a.code} & ${b.code}`,
          description: `"${a.title}" and "${b.title}" share ${Math.round(sim * 100)}% lexical overlap.`,
          suggestedClarification: `Confirm whether ${a.code} and ${b.code} should be merged.`,
          relatedRequirementIds: [a.id, b.id],
        });
        continue;
      }

      // Detect potential numeric threshold contradiction on related requirements (e.g., 25,000 vs 50,000 ETB).
      if (sim >= 0.35) {
        const numsA = extractNumbers(textA);
        const numsB = extractNumbers(textB);
        if (numsA.length > 0 && numsB.length > 0) {
          const overlap = numsA.some((n) => numsB.includes(n));
          if (!overlap) {
            findings.push({
              findingType: 'CONTRADICTION',
              severity: 'HIGH',
              title: `Potential conflicting threshold: ${a.code} vs ${b.code}`,
              description: `${a.code} references [${numsA.join(', ')}] while related requirement ${b.code} references [${numsB.join(', ')}]. Please verify which value reflects current approved policy.`,
              suggestedClarification: `Confirm the authoritative threshold between ${a.code} and ${b.code}.`,
              relatedRequirementIds: [a.id, b.id],
            });
          }
        }
      }
    }
  }

  return findings;
}

@Injectable()
export class GapAnalyzerService {
  constructor(private readonly prisma: PrismaService) {}

  async runScan(user: AuthenticatedUser, projectId: string) {
    const reqs = await this.prisma.requirement.findMany({
      where: { projectId, status: { not: RequirementStatus.REJECTED } },
      orderBy: { code: 'asc' },
      include: { _count: { select: { sources: true } } },
    });

    const candidates = detectGapAndConflictCandidates(
      reqs.map((r) => ({
        id: r.id,
        code: r.code,
        title: r.title,
        description: r.description,
        actorId: r.actorId,
        origin: r.origin,
        sourceCount: r._count.sources,
      })),
    );

    const existing = await this.prisma.analysisFinding.findMany({
      where: { projectId },
      select: { findingType: true, relatedRequirementIds: true },
    });
    const seen = new Set(
      existing.map((f) => `${f.findingType}:${[...f.relatedRequirementIds].sort().join('|')}`),
    );

    const created: Array<{ id: string; code: string; findingType: string }> = [];

    for (const c of candidates) {
      const key = `${c.findingType}:${[...c.relatedRequirementIds].sort().join('|')}`;
      if (seen.has(key)) continue;

      const counter = await this.prisma.projectCounter.upsert({
        where: { projectId_entityType: { projectId, entityType: 'FND' } },
        update: { nextNumber: { increment: 1 } },
        create: { projectId, entityType: 'FND', nextNumber: 2 },
      });
      const seq = counter.nextNumber === 2 ? 1 : counter.nextNumber - 1;
      const code = `FND-${String(seq).padStart(3, '0')}`;

      const row = await this.prisma.analysisFinding.create({
        data: {
          projectId,
          code,
          findingType: c.findingType,
          severity: c.severity,
          title: c.title,
          description: c.description,
          suggestedClarification: c.suggestedClarification,
          status: 'OPEN',
          relatedRequirementIds: c.relatedRequirementIds,
        },
      });
      seen.add(key);
      created.push({ id: row.id, code: row.code, findingType: row.findingType });
    }

    await this.prisma.activityLog.create({
      data: {
        projectId,
        actorId: user.id,
        action: 'GAP_CONFLICT_SCAN_COMPLETED',
        entityType: 'PROJECT',
        entityId: projectId,
        metadata: { requirementsScanned: reqs.length, newFindings: created.length },
      },
    });

    return {
      scannedCount: reqs.length,
      candidateCount: candidates.length,
      createdCount: created.length,
      findings: created,
    };
  }
}

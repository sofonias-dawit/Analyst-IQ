import { detectGapAndConflictCandidates } from './gap-analyzer.service';

describe('GapAnalyzerService heuristics', () => {
  it('flags conflicting numeric approval thresholds on related requirements', () => {
    const findings = detectGapAndConflictCandidates([
      {
        id: 'r1',
        code: 'BR-001',
        title: 'Finance Director approval threshold',
        description: 'Purchase requisitions exceeding 25,000 ETB require Finance Director approval.',
        actorId: 'a1',
        origin: 'AI_EXTRACTED',
        sourceCount: 1,
      },
      {
        id: 'r2',
        code: 'BR-002',
        title: 'Finance Director approval rule',
        description: 'Purchase requisitions above 50,000 ETB require Finance Director approval before ordering.',
        actorId: 'a1',
        origin: 'AI_EXTRACTED',
        sourceCount: 1,
      },
    ]);

    const contradiction = findings.find((f) => f.findingType === 'CONTRADICTION');
    expect(contradiction).toBeDefined();
    expect(contradiction?.severity).toBe('HIGH');
    expect(contradiction?.description).toContain('25000');
    expect(contradiction?.description).toContain('50000');
  });

  it('flags undefined actor and unsupported manual requirements', () => {
    const findings = detectGapAndConflictCandidates([
      {
        id: 'r3',
        code: 'BR-003',
        title: 'Manual inventory write-off rule',
        description: 'Write-offs require documented sign-off.',
        actorId: null,
        origin: 'MANUAL',
        sourceCount: 0,
      },
    ]);

    expect(findings.map((f) => f.findingType)).toEqual(
      expect.arrayContaining(['UNDEFINED_ACTOR', 'UNSUPPORTED_REQ']),
    );
  });
});

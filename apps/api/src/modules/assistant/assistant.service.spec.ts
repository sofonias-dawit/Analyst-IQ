import { selectGroundedContext } from './assistant.service';

describe('AssistantService grounded retrieval', () => {
  const pool = [
    {
      text: 'RULE-001 Purchase requisitions exceeding 50,000 ETB require Finance Director approval',
      citation: {
        type: 'BUSINESS_RULE' as const,
        code: 'RULE-001',
        title: 'Business Rule RULE-001',
        sourceLabel: 'Page 4',
        excerpt: 'Purchase requisitions exceeding 50,000 ETB require Finance Director approval.',
      },
    },
    {
      text: 'ACT-002 Department Manager reviews submitted purchase requests',
      citation: {
        type: 'ACTOR' as const,
        code: 'ACT-002',
        title: 'Department Manager (ROLE)',
        sourceLabel: 'Project Actors',
        excerpt: 'Reviews submitted purchase requests.',
      },
    },
  ];

  it('retrieves cited evidence matching approval question', () => {
    const res = selectGroundedContext('What are the approval procedures for purchase requisitions?', pool);
    expect(res.length).toBeGreaterThan(0);
    expect(res[0].code).toBe('RULE-001');
  });

  it('returns empty citations when topic is unsupported (refusal gate)', () => {
    const res = selectGroundedContext('What is the company maternity leave travel policy in Mars?', pool);
    expect(res).toEqual([]);
  });
});

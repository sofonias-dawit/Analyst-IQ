import { buildProcessGraph } from './diagrams.service';

describe('buildProcessGraph', () => {
  it('generates start, activity, approval decision, exception branch, and end nodes', () => {
    const graph = buildProcessGraph({
      requirements: [
        { code: 'BR-001', title: 'Submit PR', actorName: 'Requesting Department' },
        { code: 'BR-002', title: 'Manager Review', actorName: 'Department Manager' },
      ],
      rules: [
        {
          code: 'RULE-001',
          statement: 'Exceeding 50,000 ETB requires Finance Director approval.',
          approvalThreshold: '50,000 ETB',
        },
      ],
    });

    expect(graph.nodes.some((n) => n.type === 'start')).toBe(true);
    expect(graph.nodes.some((n) => n.type === 'decision')).toBe(true);
    expect(graph.nodes.some((n) => n.type === 'approval')).toBe(true);
    expect(graph.nodes.some((n) => n.type === 'exception')).toBe(true);
    expect(graph.nodes.some((n) => n.type === 'end')).toBe(true);
    expect(graph.edges.some((e) => e.label === 'Yes')).toBe(true);
    expect(graph.edges.some((e) => e.label === 'Approved')).toBe(true);
  });
});

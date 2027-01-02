import type { BrsDocumentContent } from '@analystiq/shared';
import { escapeHtml, renderBrsHtml } from './brs-html';
import { exportBrsToDocx } from './docx-exporter';
import { exportBrsToPdf } from './pdf-exporter';

const sampleBrs: BrsDocumentContent = {
  projectName: 'Procurement Digitization',
  targetErp: 'ODOO',
  generatedAt: '2027-01-02T05:35:00.000Z',
  versionNumber: 1,
  sections: [
    { number: 1, key: 'introduction', title: 'Introduction', body: 'Sample BRS introduction.' },
    { number: 6, key: 'business_actors', title: 'Business Actors', body: 'Actors involved.' },
    { number: 8, key: 'business_requirements', title: 'Business Requirements', body: 'Approved requirements only.' },
    { number: 9, key: 'business_rules', title: 'Business Rules', body: 'Validated rules.' },
    { number: 13, key: 'outstanding_questions', title: 'Outstanding Questions', body: 'Pending clarifications.' },
    { number: 14, key: 'traceability', title: 'Requirement Traceability', body: 'Trace matrix.' },
  ],
  actors: [
    {
      code: 'ACT-001',
      name: 'Finance Director',
      actorType: 'ROLE',
      responsibilities: 'Approves requisitions above 50,000 ETB.',
    },
  ],
  processes: [],
  businessRequirements: [
    {
      code: 'BR-001',
      title: 'Finance Director approval threshold',
      description: 'Requisitions exceeding 50,000 ETB require Finance Director approval.',
      priority: 'CRITICAL',
      requirementType: 'BUSINESS',
      groundingType: 'EXPLICIT',
      actorName: 'Finance Director',
      processName: 'Purchase Requisition',
      sourceDocument: 'Procurement Manual',
      sourceRefLabel: 'Page 4',
      quote: 'exceeding 50,000 ETB require Finance Director approval',
    },
  ],
  businessRules: [
    {
      code: 'RULE-001',
      statement: 'Requisitions exceeding 50,000 ETB require Finance Director approval.',
      conditionText: 'Amount > 50,000 ETB',
      approvalThreshold: '50,000 ETB',
      sourceRefLabel: 'Page 4',
    },
  ],
  outstandingQuestions: [
    {
      code: 'Q-001',
      title: 'Rejection handling',
      question: 'What happens when the Finance Director rejects a requisition?',
      severity: 'HIGH',
    },
  ],
};

describe('BRS Exporters', () => {
  it('escapes HTML/script XSS in rendered BRS HTML', () => {
    expect(escapeHtml('<script>alert(1)</script>')).toBe('&lt;script&gt;alert(1)&lt;/script&gt;');
    const html = renderBrsHtml('BRS <script>x</script>', sampleBrs);
    expect(html).not.toContain('<script>');
    expect(html).toContain('BR-001');
  });

  it('exports a valid DOCX archive starting with PK ZIP signature', async () => {
    const buffer = await exportBrsToDocx('Procurement BRS', sampleBrs, 'DRAFT');
    expect(buffer.length).toBeGreaterThan(2000);
    expect(buffer.subarray(0, 4)).toEqual(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
  });

  it('exports a valid PDF binary starting with %PDF- signature', async () => {
    const buffer = await exportBrsToPdf('Procurement BRS', sampleBrs, 'DRAFT');
    expect(buffer.length).toBeGreaterThan(1000);
    expect(buffer.subarray(0, 5).toString('utf8')).toBe('%PDF-');
  });
});

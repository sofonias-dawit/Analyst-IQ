import {
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import type { BrsDocumentContent } from '@analystiq/shared';

function headerCell(text: string): TableCell {
  return new TableCell({
    shading: { type: ShadingType.CLEAR, color: 'auto', fill: '0F172A' },
    children: [
      new Paragraph({
        children: [new TextRun({ text, bold: true, color: 'FFFFFF', size: 18 })],
      }),
    ],
  });
}

function bodyCell(text: string, bold = false): TableCell {
  return new TableCell({
    children: [
      new Paragraph({
        children: [new TextRun({ text, bold, size: 18, color: '0F172A' })],
      }),
    ],
  });
}

function buildTable(headers: string[], rows: string[][]): Table {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
      left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
      right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
      insideHorizontal: { style: BorderStyle.SINGLE, size: 2, color: 'E2E8F0' },
      insideVertical: { style: BorderStyle.SINGLE, size: 2, color: 'E2E8F0' },
    },
    rows: [
      new TableRow({
        tableHeader: true,
        children: headers.map((h) => headerCell(h)),
      }),
      ...rows.map(
        (cols) =>
          new TableRow({
            children: cols.map((val, idx) => bodyCell(val, idx === 0)),
          }),
      ),
    ],
  });
}

/**
 * Generates a professionally styled Microsoft Word (.docx) BRS artifact
 * with cover block, headers/footers, page numbers, and traceability tables.
 */
export async function exportBrsToDocx(
  title: string,
  brs: BrsDocumentContent,
  status: 'DRAFT' | 'FINALIZED',
): Promise<Buffer> {
  const children: Array<Paragraph | Table> = [
    new Paragraph({
      children: [new TextRun({ text: 'ANALYSTIQ · BUSINESS REQUIREMENTS SPECIFICATION', bold: true, color: '2563EB', size: 18 })],
      spacing: { after: 120 },
    }),
    new Paragraph({
      text: title,
      heading: HeadingLevel.TITLE,
      spacing: { after: 200 },
    }),
    buildTable(
      ['Field', 'Value'],
      [
        ['Project', brs.projectName],
        ['Target ERP', brs.targetErp],
        ['Document Version', `v${brs.versionNumber}`],
        ['Review Status', status],
        ['Approved Requirements', String(brs.businessRequirements.length)],
        ['Open Clarifications', String(brs.outstandingQuestions.length)],
        ['Generated On', new Date(brs.generatedAt).toISOString()],
      ],
    ),
    new Paragraph({ text: '', spacing: { after: 240 } }),
  ];

  for (const sec of brs.sections) {
    children.push(
      new Paragraph({
        text: `${sec.number}. ${sec.title}`,
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 260, after: 120 },
      }),
      new Paragraph({
        children: [new TextRun({ text: sec.body, size: 20, color: '1E293B' })],
        spacing: { after: 140 },
      }),
    );

    if (sec.key === 'business_actors' && brs.actors.length > 0) {
      children.push(
        buildTable(
          ['ID', 'Actor', 'Type', 'Responsibilities'],
          brs.actors.map((a) => [a.code, a.name, a.actorType, a.responsibilities ?? '—']),
        ),
      );
    } else if (sec.key === 'business_processes' && brs.processes.length > 0) {
      children.push(
        buildTable(
          ['ID', 'Process', 'Description'],
          brs.processes.map((p) => [p.code, p.name, p.description ?? '—']),
        ),
      );
    } else if (sec.key === 'business_requirements' && brs.businessRequirements.length > 0) {
      children.push(
        buildTable(
          ['ID', 'Title', 'Description', 'Priority', 'Source'],
          brs.businessRequirements.map((r) => [
            r.code,
            r.title,
            r.description,
            r.priority,
            `${r.sourceDocument} (${r.sourceRefLabel})`,
          ]),
        ),
      );
    } else if (sec.key === 'business_rules' && brs.businessRules.length > 0) {
      children.push(
        buildTable(
          ['ID', 'Business Rule', 'Threshold', 'Source'],
          brs.businessRules.map((r) => [
            r.code,
            r.statement,
            r.approvalThreshold ?? '—',
            r.sourceRefLabel,
          ]),
        ),
      );
    } else if (sec.key === 'outstanding_questions' && brs.outstandingQuestions.length > 0) {
      children.push(
        buildTable(
          ['ID', 'Topic', 'Question', 'Severity'],
          brs.outstandingQuestions.map((q) => [q.code, q.title, q.question, q.severity]),
        ),
      );
    } else if (sec.key === 'traceability' && brs.businessRequirements.length > 0) {
      children.push(
        buildTable(
          ['Req ID', 'Title', 'Source Document', 'Reference', 'Grounding'],
          brs.businessRequirements.map((r) => [
            r.code,
            r.title,
            r.sourceDocument,
            r.sourceRefLabel,
            r.groundingType,
          ]),
        ),
      );
    }
  }

  const doc = new Document({
    creator: 'AnalystIQ',
    title,
    sections: [
      {
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                children: [
                  new TextRun({
                    text: `${title} — ${brs.projectName} (${status})`,
                    size: 16,
                    color: '64748B',
                  }),
                ],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                children: [
                  new TextRun({ text: 'Generated by AnalystIQ · Page ', size: 16, color: '64748B' }),
                  new TextRun({ children: [PageNumber.CURRENT], size: 16, color: '64748B' }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });

  return Buffer.from(await Packer.toBuffer(doc));
}

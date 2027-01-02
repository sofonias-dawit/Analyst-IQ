import PDFDocument from 'pdfkit';
import type { BrsDocumentContent } from '@analystiq/shared';

/**
 * Generates a valid, styled PDF binary for a 14-section BRS artifact using pure-JS pdfkit.
 * Zero headless browser download required; readable in all standard PDF viewers.
 */
export async function exportBrsToPdf(
  title: string,
  brs: BrsDocumentContent,
  status: 'DRAFT' | 'FINALIZED',
): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 48,
      bufferPages: true,
      info: {
        Title: title,
        Author: 'AnalystIQ',
        Subject: `BRS for ${brs.projectName}`,
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Header band
    doc.rect(48, 42, doc.page.width - 96, 4).fill('#2563EB');
    doc.moveDown(0.8);
    doc.fillColor('#2563EB').fontSize(9).font('Helvetica-Bold').text('ANALYSTIQ · BUSINESS REQUIREMENTS SPECIFICATION');
    doc.moveDown(0.3);
    doc.fillColor('#0F172A').fontSize(20).font('Helvetica-Bold').text(title);
    doc.moveDown(0.3);
    doc
      .fillColor('#475569')
      .fontSize(9)
      .font('Helvetica')
      .text(
        `Project: ${brs.projectName}  |  Target ERP: ${brs.targetErp}  |  Version: v${brs.versionNumber}  |  Status: ${status}`,
      );
    doc.text(
      `Approved Requirements: ${brs.businessRequirements.length}  |  Open Clarifications: ${brs.outstandingQuestions.length}  |  Generated: ${new Date(brs.generatedAt).toISOString()}`,
    );
    doc.moveDown(1.2);

    for (const sec of brs.sections) {
      if (doc.y > doc.page.height - 120) {
        doc.addPage();
      }

      doc.fillColor('#0F172A').fontSize(13).font('Helvetica-Bold').text(`${sec.number}. ${sec.title}`);
      doc.moveTo(48, doc.y + 2).lineTo(doc.page.width - 48, doc.y + 2).strokeColor('#CBD5E1').lineWidth(0.5).stroke();
      doc.moveDown(0.4);
      doc.fillColor('#1E293B').fontSize(9.5).font('Helvetica').text(sec.body, { lineGap: 2 });
      doc.moveDown(0.4);

      if (sec.key === 'business_actors' && brs.actors.length > 0) {
        for (const a of brs.actors) {
          doc.fontSize(9).font('Helvetica-Bold').fillColor('#0F172A').text(`${a.code} — ${a.name} (${a.actorType})`);
          if (a.responsibilities) {
            doc.font('Helvetica').fillColor('#475569').text(`  ${a.responsibilities}`);
          }
          doc.moveDown(0.2);
        }
      } else if (sec.key === 'business_processes' && brs.processes.length > 0) {
        for (const p of brs.processes) {
          doc.fontSize(9).font('Helvetica-Bold').fillColor('#0F172A').text(`${p.code} — ${p.name}`);
          if (p.description) {
            doc.font('Helvetica').fillColor('#475569').text(`  ${p.description}`);
          }
          doc.moveDown(0.2);
        }
      } else if (sec.key === 'business_requirements' && brs.businessRequirements.length > 0) {
        for (const r of brs.businessRequirements) {
          if (doc.y > doc.page.height - 90) doc.addPage();
          doc
            .fontSize(9.5)
            .font('Helvetica-Bold')
            .fillColor('#0F172A')
            .text(`${r.code} · ${r.title}  [${r.priority} · ${r.groundingType}]`);
          doc.fontSize(9).font('Helvetica').fillColor('#1E293B').text(`  ${r.description}`);
          doc
            .fontSize(8)
            .fillColor('#2563EB')
            .text(`  Source: ${r.sourceDocument} (${r.sourceRefLabel})`);
          doc.moveDown(0.35);
        }
      } else if (sec.key === 'business_rules' && brs.businessRules.length > 0) {
        for (const r of brs.businessRules) {
          doc.fontSize(9).font('Helvetica-Bold').fillColor('#0F172A').text(`${r.code}${r.approvalThreshold ? ` [Threshold: ${r.approvalThreshold}]` : ''}`);
          doc.font('Helvetica').fillColor('#1E293B').text(`  ${r.statement}`);
          doc.fontSize(8).fillColor('#475569').text(`  Source: ${r.sourceRefLabel}`);
          doc.moveDown(0.25);
        }
      } else if (sec.key === 'outstanding_questions' && brs.outstandingQuestions.length > 0) {
        for (const q of brs.outstandingQuestions) {
          doc.fontSize(9).font('Helvetica-Bold').fillColor('#B45309').text(`${q.code} — ${q.title} [${q.severity}]`);
          doc.font('Helvetica').fillColor('#1E293B').text(`  ${q.question}`);
          doc.moveDown(0.25);
        }
      } else if (sec.key === 'traceability' && brs.businessRequirements.length > 0) {
        for (const r of brs.businessRequirements) {
          doc
            .fontSize(8.5)
            .font('Helvetica')
            .fillColor('#0F172A')
            .text(`${r.code} → ${r.sourceDocument} (${r.sourceRefLabel}) [${r.groundingType}]`);
        }
      }

      doc.moveDown(0.6);
    }

    // Add page footers across all buffered pages
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i += 1) {
      doc.switchToPage(i);
      doc
        .fontSize(8)
        .fillColor('#64748B')
        .text(
          `AnalystIQ · ${brs.projectName} · Page ${i + 1} of ${range.count}`,
          48,
          doc.page.height - 32,
          { align: 'center', width: doc.page.width - 96 },
        );
    }

    doc.end();
  });
}

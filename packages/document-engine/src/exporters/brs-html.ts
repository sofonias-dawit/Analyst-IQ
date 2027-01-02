import type { BrsDocumentContent } from '@analystiq/shared';

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Renders a print-ready, XSS-safe HTML representation of a 14-section BRS
 * (can also be fed into headless Chromium for future Ethiopic/Amharic PDF shaping).
 */
export function renderBrsHtml(title: string, brs: BrsDocumentContent): string {
  const sectionsHtml = brs.sections
    .map((sec) => {
      const narrative = `<p>${escapeHtml(sec.body).replace(/\n/g, '<br/>')}</p>`;
      let extra = '';

      if (sec.key === 'business_actors' && brs.actors.length > 0) {
        extra = `<table><thead><tr><th>ID</th><th>Actor</th><th>Type</th><th>Responsibilities</th></tr></thead><tbody>${brs.actors
          .map(
            (a) =>
              `<tr><td class="mono">${escapeHtml(a.code)}</td><td>${escapeHtml(a.name)}</td><td>${escapeHtml(a.actorType)}</td><td>${escapeHtml(a.responsibilities ?? '—')}</td></tr>`,
          )
          .join('')}</tbody></table>`;
      } else if (sec.key === 'business_processes' && brs.processes.length > 0) {
        extra = `<table><thead><tr><th>ID</th><th>Process</th><th>Description</th></tr></thead><tbody>${brs.processes
          .map(
            (p) =>
              `<tr><td class="mono">${escapeHtml(p.code)}</td><td>${escapeHtml(p.name)}</td><td>${escapeHtml(p.description ?? '—')}</td></tr>`,
          )
          .join('')}</tbody></table>`;
      } else if (sec.key === 'business_requirements' && brs.businessRequirements.length > 0) {
        extra = `<table><thead><tr><th>ID</th><th>Title & Description</th><th>Priority</th><th>Grounding</th><th>Source</th></tr></thead><tbody>${brs.businessRequirements
          .map(
            (r) =>
              `<tr><td class="mono">${escapeHtml(r.code)}</td><td><strong>${escapeHtml(r.title)}</strong><br/>${escapeHtml(r.description)}</td><td>${escapeHtml(r.priority)}</td><td>${escapeHtml(r.groundingType)}</td><td class="mono">${escapeHtml(r.sourceDocument)}<br/>${escapeHtml(r.sourceRefLabel)}</td></tr>`,
          )
          .join('')}</tbody></table>`;
      } else if (sec.key === 'business_rules' && brs.businessRules.length > 0) {
        extra = `<table><thead><tr><th>ID</th><th>Rule Statement</th><th>Threshold</th><th>Source</th></tr></thead><tbody>${brs.businessRules
          .map(
            (r) =>
              `<tr><td class="mono">${escapeHtml(r.code)}</td><td>${escapeHtml(r.statement)}</td><td>${escapeHtml(r.approvalThreshold ?? '—')}</td><td class="mono">${escapeHtml(r.sourceRefLabel)}</td></tr>`,
          )
          .join('')}</tbody></table>`;
      } else if (sec.key === 'outstanding_questions' && brs.outstandingQuestions.length > 0) {
        extra = `<table><thead><tr><th>ID</th><th>Topic</th><th>Question</th><th>Severity</th></tr></thead><tbody>${brs.outstandingQuestions
          .map(
            (q) =>
              `<tr><td class="mono">${escapeHtml(q.code)}</td><td>${escapeHtml(q.title)}</td><td>${escapeHtml(q.question)}</td><td>${escapeHtml(q.severity)}</td></tr>`,
          )
          .join('')}</tbody></table>`;
      } else if (sec.key === 'traceability' && brs.businessRequirements.length > 0) {
        extra = `<table><thead><tr><th>Req ID</th><th>Title</th><th>Source Document</th><th>Reference</th><th>Grounding</th></tr></thead><tbody>${brs.businessRequirements
          .map(
            (r) =>
              `<tr><td class="mono">${escapeHtml(r.code)}</td><td>${escapeHtml(r.title)}</td><td>${escapeHtml(r.sourceDocument)}</td><td class="mono">${escapeHtml(r.sourceRefLabel)}</td><td>${escapeHtml(r.groundingType)}</td></tr>`,
          )
          .join('')}</tbody></table>`;
      }

      return `<section><h2>${sec.number}. ${escapeHtml(sec.title)}</h2>${narrative}${extra}</section>`;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>
  body { font-family: Inter, Segoe UI, Arial, sans-serif; color: #0F172A; margin: 36px; line-height: 1.5; font-size: 11pt; }
  header.cover { border-bottom: 3px solid #2563EB; padding-bottom: 16px; margin-bottom: 24px; }
  header.cover h1 { margin: 0; font-size: 20pt; color: #0F172A; }
  header.cover .meta { margin-top: 8px; color: #475569; font-size: 9.5pt; }
  h2 { color: #0F172A; border-bottom: 1px solid #CBD5E1; padding-bottom: 4px; margin-top: 22px; font-size: 13pt; }
  table { width: 100%; border-collapse: collapse; margin: 10px 0 16px; font-size: 9pt; }
  th, td { border: 1px solid #CBD5E1; padding: 6px 8px; text-align: left; vertical-align: top; }
  th { background: #0F172A; color: #FFFFFF; font-weight: 600; }
  tr:nth-child(even) td { background: #F8FAFC; }
  .mono { font-family: "JetBrains Mono", Consolas, monospace; font-size: 8.5pt; }
</style>
</head>
<body>
<header class="cover">
  <h1>${escapeHtml(title)}</h1>
  <div class="meta">Project: ${escapeHtml(brs.projectName)} · Target ERP: ${escapeHtml(brs.targetErp)} · Version v${brs.versionNumber} · Generated: ${escapeHtml(new Date(brs.generatedAt).toLocaleString())}</div>
</header>
${sectionsHtml}
</body>
</html>`;
}

import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  RequirementStatus,
  type BrsDocumentContent,
  type GenerateArtifactInput,
  type GeneratedArtifactDetail,
  type GeneratedArtifactSummary,
  type RtmRow,
  type RtmSummary,
  type SourceReference,
  type SrsDocumentContent,
  type SrsSystemRequirementRow,
  type TestCaseRow,
  type TestCasesDocumentContent,
  type UpdateArtifactInput,
  type UserStoriesDocumentContent,
  type UserStoryRow,
} from '@analystiq/shared';
import {
  exportBrsToDocx,
  exportBrsToPdf,
  exportStructuredToDocx,
  exportStructuredToPdf,
  sanitizeDownloadFilename,
  type StructuredExportPayload,
} from '@analystiq/document-engine';
import type { AuthenticatedUser } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../common/prisma/prisma.service';

function extractThresholdNumber(text: string): number | null {
  const match = text.match(/(\d[\d,]*\.?\d*)\s*(?:etb|usd|eur|birr|\$)?/i);
  if (!match) return null;
  const num = Number(match[1].replace(/,/g, ''));
  return Number.isFinite(num) && num > 0 ? num : null;
}

@Injectable()
export class ArtifactsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(projectId: string): Promise<{ data: GeneratedArtifactSummary[] }> {
    const rows = await this.prisma.generatedArtifact.findMany({
      where: { projectId },
      orderBy: [{ createdAt: 'desc' }],
      include: {
        generatedBy: { select: { fullName: true } },
        finalizedBy: { select: { fullName: true } },
      },
    });
    return { data: rows.map((r) => this.mapSummary(r)) };
  }

  async getById(projectId: string, artifactId: string): Promise<GeneratedArtifactDetail> {
    const row = await this.prisma.generatedArtifact.findFirst({
      where: { id: artifactId, projectId },
      include: {
        generatedBy: { select: { fullName: true } },
        finalizedBy: { select: { fullName: true } },
      },
    });
    if (!row) {
      throw new NotFoundException({ error: 'ARTIFACT_NOT_FOUND', message: 'Generated document not found.' });
    }
    return {
      ...this.mapSummary(row),
      contentJson: row.contentJson as Record<string, unknown>,
    };
  }

  async generate(
    user: AuthenticatedUser,
    projectId: string,
    input: GenerateArtifactInput,
  ): Promise<GeneratedArtifactDetail> {
    switch (input.artifactType) {
      case 'SRS':
        return this.generateSrs(user, projectId, input);
      case 'USER_STORIES':
        return this.generateUserStories(user, projectId, input);
      case 'TEST_CASES':
        return this.generateTestCases(user, projectId, input);
      case 'BRS':
      default:
        return this.generateBrs(user, projectId, input);
    }
  }

  /**
   * Compiles a 14-section draft BRS strictly from APPROVED requirements (RULE-02).
   */
  async generateBrs(
    user: AuthenticatedUser,
    projectId: string,
    input: GenerateArtifactInput,
  ): Promise<GeneratedArtifactDetail> {
    const { project, approvedReqs, actors, processes, rules, openQuestions } =
      await this.loadApprovedInputs(projectId);

    const existingCount = await this.prisma.generatedArtifact.count({
      where: { projectId, artifactType: 'BRS' },
    });
    const versionNumber = existingCount + 1;
    const generatedAt = new Date().toISOString();
    const title = input.title ?? `${project.name} — Business Requirements Specification (v${versionNumber})`;

    const content: BrsDocumentContent = {
      projectName: project.name,
      targetErp: project.targetErp,
      generatedAt,
      versionNumber,
      sections: [
        { number: 1, key: 'introduction', title: 'Introduction', body: `This BRS consolidates analyst-approved business requirements, actors, processes, and business rules for ${project.name}. Target ERP: ${project.targetErp}.` },
        { number: 2, key: 'purpose', title: 'Purpose', body: 'To establish an auditable, traceable baseline prior to system specification, ERP configuration, development, and acceptance testing.' },
        { number: 3, key: 'scope', title: 'Scope', body: input.scopeSummary || project.description || `Covers approved business processes, actors, rules, and requirements within ${project.name}.` },
        { number: 4, key: 'business_objectives', title: 'Business Objectives', body: (input.objectives?.length ? input.objectives : ['Standardize and digitize documented operational workflows.', 'Enforce approval controls and business rules consistently.', 'Maintain end-to-end traceability from policy documents to ERP implementation.']).map((o, i) => `${i + 1}. ${o}`).join('\n') },
        { number: 5, key: 'stakeholders', title: 'Stakeholders', body: actors.length > 0 ? `Key stakeholders: ${actors.map((a) => a.name).join(', ')}.` : 'Stakeholders to be confirmed during review.' },
        { number: 6, key: 'business_actors', title: 'Business Actors', body: `${actors.length} business actor(s) identified from project documents.` },
        { number: 7, key: 'business_processes', title: 'Business Processes', body: `${processes.length} business process(es) documented within scope.` },
        { number: 8, key: 'business_requirements', title: 'Business Requirements', body: approvedReqs.length > 0 ? `Contains strictly ${approvedReqs.length} human-approved requirement(s). Draft and Rejected items are excluded.` : 'No approved requirements yet.' },
        { number: 9, key: 'business_rules', title: 'Business Rules', body: `${rules.length} business rule(s) extracted with source references.` },
        { number: 10, key: 'assumptions', title: 'Assumptions', body: (input.assumptions?.length ? input.assumptions : ['Uploaded manuals reflect current approved company policy.', 'Department owners will resolve open clarifications prior to final sign-off.']).map((a, i) => `${i + 1}. ${a}`).join('\n') },
        { number: 11, key: 'constraints', title: 'Constraints', body: (input.constraints?.length ? input.constraints : [`Target ERP platform: ${project.targetErp}.`, 'No unapproved AI requirement may be treated as confirmed company policy.']).map((c, i) => `${i + 1}. ${c}`).join('\n') },
        { number: 12, key: 'dependencies', title: 'Dependencies', body: (input.dependencies?.length ? input.dependencies : ['Stakeholder review and sign-off on open clarification questions.']).map((d, i) => `${i + 1}. ${d}`).join('\n') },
        { number: 13, key: 'outstanding_questions', title: 'Outstanding Questions', body: openQuestions.length > 0 ? `${openQuestions.length} open clarification question(s) require stakeholder input. These are NOT confirmed requirements.` : 'No open clarification questions remain.' },
        { number: 14, key: 'traceability', title: 'Requirement Traceability', body: 'Maps every approved requirement back to its originating document and page/section anchor.' },
      ],
      actors: actors.map((a) => ({ code: a.code, name: a.name, actorType: a.actorType, responsibilities: a.responsibilities })),
      processes: processes.map((p) => ({ code: p.code, name: p.name, description: p.description })),
      businessRequirements: approvedReqs.map((r) => {
        const src = r.sources[0];
        const ref = src?.sourceRef as unknown as SourceReference | undefined;
        return {
          code: r.code,
          title: r.title,
          description: r.description,
          priority: r.priority,
          requirementType: r.requirementType,
          groundingType: r.groundingType,
          actorName: r.actor?.name ?? null,
          processName: r.process?.name ?? null,
          sourceDocument: src?.document.title ?? 'Manual Entry',
          sourceRefLabel: ref?.label ?? 'Analyst Input',
          quote: src?.quote ?? null,
        };
      }),
      businessRules: rules.map((r) => {
        const ref = r.sourceRef as unknown as SourceReference | null;
        return {
          code: r.code,
          statement: r.statement,
          conditionText: r.conditionText,
          approvalThreshold: r.approvalThreshold,
          sourceRefLabel: ref?.label ?? 'Document',
        };
      }),
      outstandingQuestions: openQuestions.map((q) => ({ code: q.code, title: q.title, question: q.description, severity: q.severity })),
    };

    return this.persistArtifact(user, projectId, 'BRS', title, versionNumber, content, approvedReqs.map((r) => r.id));
  }

  /**
   * Derives a 12-section draft SRS strictly linked to approved Business Requirements.
   */
  async generateSrs(
    user: AuthenticatedUser,
    projectId: string,
    input: GenerateArtifactInput,
  ): Promise<GeneratedArtifactDetail> {
    const { project, approvedReqs, actors, rules } = await this.loadApprovedInputs(projectId);
    const existingCount = await this.prisma.generatedArtifact.count({
      where: { projectId, artifactType: 'SRS' },
    });
    const versionNumber = existingCount + 1;
    const generatedAt = new Date().toISOString();
    const title = input.title ?? `${project.name} — System Requirements Specification (v${versionNumber})`;

    const systemRequirements: SrsSystemRequirementRow[] = approvedReqs.map((r, idx) => {
      const cat: SrsSystemRequirementRow['category'] =
        r.requirementType === 'NON_FUNCTIONAL'
          ? 'NON_FUNCTIONAL'
          : r.requirementType === 'DATA'
            ? 'DATA'
            : r.requirementType === 'INTEGRATION'
              ? 'INTEGRATION'
              : r.requirementType === 'VALIDATION'
                ? 'VALIDATION'
                : 'FUNCTIONAL';
      return {
        code: `SR-${String(idx + 1).padStart(3, '0')}`,
        parentBrCode: r.code,
        title: `System support: ${r.title}`,
        description: `The system shall enforce and record: ${r.description}`,
        category: cat,
        priority: r.priority,
        acceptanceCriteria: `Given an authorized user performs "${r.title}", the system enforces all linked business rules, logs the action, and prevents unauthorized bypass.`,
      };
    });

    const content: SrsDocumentContent = {
      projectName: project.name,
      targetErp: project.targetErp,
      generatedAt,
      versionNumber,
      sections: [
        { number: 1, key: 'system_overview', title: 'System Overview', body: `System specification translating approved business requirements for ${project.name} into verifiable ${project.targetErp} system behaviors.` },
        { number: 2, key: 'system_scope', title: 'System Scope', body: `Covers ${systemRequirements.length} system requirement(s) derived from approved business requirements.` },
        { number: 3, key: 'functional_requirements', title: 'Functional Requirements', body: 'All functional requirements maintain an explicit parent Business Requirement link (parentBrCode).' },
        { number: 4, key: 'non_functional_requirements', title: 'Non-Functional Requirements', body: 'Role-based access control, full audit logging, data isolation, and responsive performance apply across all workflows.' },
        { number: 5, key: 'roles_permissions', title: 'User Roles & Permissions', body: `${actors.length} role(s)/department(s) mapped to authorized ERP actions.` },
        { number: 6, key: 'business_rules', title: 'Business Rules', body: `${rules.length} business rule(s) enforced server-side.` },
        { number: 7, key: 'system_workflows', title: 'System Workflows', body: 'Workflow transitions follow documented submission, review, threshold approval, and exception paths.' },
        { number: 8, key: 'validation_rules', title: 'Validation Rules', body: 'Mandatory inputs, approval thresholds, and state transitions are validated server-side before committing transactions.' },
        { number: 9, key: 'data_requirements', title: 'Data Requirements', body: 'Retains document references, timestamps, actor IDs, approval decisions, and status histories.' },
        { number: 10, key: 'integration_requirements', title: 'Integration Requirements', body: `Target ERP integration (${project.targetErp}) must use least-privilege, read-only connectors during validation stages.` },
        { number: 11, key: 'traceability', title: 'Requirement Traceability', body: 'Every SR maps directly to its parent approved BR code.' },
        { number: 12, key: 'acceptance_criteria', title: 'Acceptance Criteria', body: 'Each system requirement includes measurable verification criteria for QA sign-off.' },
      ],
      systemRequirements,
      rolesAndPermissions: actors.map((a) => ({
        role: `${a.name} (${a.actorType})`,
        responsibilities: a.responsibilities ?? 'Permissions to be finalized during ERP configuration.',
      })),
      businessRules: rules.map((r) => ({
        code: r.code,
        statement: r.statement,
        approvalThreshold: r.approvalThreshold,
      })),
    };

    return this.persistArtifact(user, projectId, 'SRS', title, versionNumber, content, approvedReqs.map((r) => r.id));
  }

  /**
   * Derives testable User Stories & Acceptance Criteria from approved requirements.
   */
  async generateUserStories(
    user: AuthenticatedUser,
    projectId: string,
    input: GenerateArtifactInput,
  ): Promise<GeneratedArtifactDetail> {
    const { project, approvedReqs } = await this.loadApprovedInputs(projectId);
    const existingCount = await this.prisma.generatedArtifact.count({
      where: { projectId, artifactType: 'USER_STORIES' },
    });
    const versionNumber = existingCount + 1;
    const generatedAt = new Date().toISOString();
    const title = input.title ?? `${project.name} — User Stories & Acceptance Criteria (v${versionNumber})`;

    const stories: UserStoryRow[] = approvedReqs.map((r, idx) => {
      const actorLabel = r.actor?.name ?? 'Authorized Business User';
      return {
        code: `US-${String(idx + 1).padStart(3, '0')}`,
        title: r.title,
        asA: actorLabel,
        iWant: r.title.charAt(0).toLowerCase() + r.title.slice(1),
        soThat: `the requirement "${r.code}" is satisfied consistently with full auditability.`,
        relatedRequirementCode: r.code,
        priority: r.priority,
        acceptanceCriteria: [
          `Given ${actorLabel} is authenticated and authorized in the system, when the workflow for "${r.title}" is executed with valid data, then the transaction is saved and traceable to ${r.code}.`,
          `Given an unauthorized user attempts this action, when they submit the request, then access is denied and no state change occurs.`,
          `Given required approvals or fields are missing, when submission is attempted, then the system rejects it with a clear validation message.`,
        ],
      };
    });

    const content: UserStoriesDocumentContent = {
      projectName: project.name,
      targetErp: project.targetErp,
      generatedAt,
      versionNumber,
      stories,
    };

    return this.persistArtifact(user, projectId, 'USER_STORIES', title, versionNumber, content, approvedReqs.map((r) => r.id));
  }

  /**
   * Derives POSITIVE, NEGATIVE, and BOUNDARY functional test cases from approved requirements.
   */
  async generateTestCases(
    user: AuthenticatedUser,
    projectId: string,
    input: GenerateArtifactInput,
  ): Promise<GeneratedArtifactDetail> {
    const { project, approvedReqs } = await this.loadApprovedInputs(projectId);
    const existingCount = await this.prisma.generatedArtifact.count({
      where: { projectId, artifactType: 'TEST_CASES' },
    });
    const versionNumber = existingCount + 1;
    const generatedAt = new Date().toISOString();
    const title = input.title ?? `${project.name} — Functional Test Cases (v${versionNumber})`;

    const testCases: TestCaseRow[] = [];
    let counter = 1;
    const nextTc = () => `TC-${String(counter++).padStart(3, '0')}`;

    for (const r of approvedReqs) {
      const actor = r.actor?.name ?? 'Authorized User';
      // Positive scenario
      testCases.push({
        code: nextTc(),
        scenario: `[Positive] ${r.title}`,
        scenarioType: 'POSITIVE',
        relatedRequirementCode: r.code,
        preconditions: `${actor} is logged in with required project/ERP permissions.`,
        steps: [
          `Navigate to the module covering "${r.title}".`,
          'Enter valid required inputs matching business rules.',
          'Submit the record and verify status transition.',
        ],
        testData: 'Valid synthetic record satisfying all mandatory rules.',
        expectedResult: `Record is accepted, persisted, and traceable to ${r.code}.`,
        actualResult: '',
        status: 'NOT_RUN',
      });

      // Negative scenario
      testCases.push({
        code: nextTc(),
        scenario: `[Negative] Reject unauthorized or incomplete submission — ${r.title}`,
        scenarioType: 'NEGATIVE',
        relatedRequirementCode: r.code,
        preconditions: 'User lacks required approval role OR omits mandatory fields.',
        steps: [
          `Attempt to execute "${r.title}" without authorization or required approval.`,
          'Verify system response and database state.',
        ],
        testData: 'Missing mandatory field or unauthorized user session.',
        expectedResult: 'System blocks the action with an explicit validation/authorization error.',
        actualResult: '',
        status: 'NOT_RUN',
      });

      // Boundary scenario when numeric approval threshold is detected (e.g., 50,000 ETB)
      const threshold = extractThresholdNumber(`${r.title} ${r.description}`);
      if (threshold !== null) {
        testCases.push({
          code: nextTc(),
          scenario: `[Boundary] Threshold enforcement around ${threshold.toLocaleString()} — ${r.title}`,
          scenarioType: 'BOUNDARY',
          relatedRequirementCode: r.code,
          preconditions: 'Threshold approval rule is active.',
          steps: [
            `Submit record at exactly ${threshold.toLocaleString()} (at threshold).`,
            `Submit record at ${(threshold + 1).toLocaleString()} (above threshold).`,
            'Verify higher-level approval is strictly required only when threshold is exceeded.',
          ],
          testData: `Amounts: ${(threshold - 1).toLocaleString()}, ${threshold.toLocaleString()}, ${(threshold + 1).toLocaleString()}`,
          expectedResult: `Amounts exceeding ${threshold.toLocaleString()} are blocked from processing until required approval is completed.`,
          actualResult: '',
          status: 'NOT_RUN',
        });
      }
    }

    const content: TestCasesDocumentContent = {
      projectName: project.name,
      targetErp: project.targetErp,
      generatedAt,
      versionNumber,
      testCases,
    };

    return this.persistArtifact(user, projectId, 'TEST_CASES', title, versionNumber, content, approvedReqs.map((r) => r.id));
  }

  /**
   * Computes live Requirements Traceability Matrix across Documents → Approved BRs → SRS → Stories → Tests.
   */
  async getRtm(projectId: string): Promise<RtmSummary> {
    const [approvedReqs, latestSrs, latestStories, latestTests] = await Promise.all([
      this.prisma.requirement.findMany({
        where: { projectId, status: RequirementStatus.APPROVED },
        orderBy: { code: 'asc' },
        include: { sources: { include: { document: { select: { title: true } } }, take: 1 } },
      }),
      this.prisma.generatedArtifact.findFirst({
        where: { projectId, artifactType: 'SRS' },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.generatedArtifact.findFirst({
        where: { projectId, artifactType: 'USER_STORIES' },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.generatedArtifact.findFirst({
        where: { projectId, artifactType: 'TEST_CASES' },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const srsItems = ((latestSrs?.contentJson as Partial<SrsDocumentContent> | null)?.systemRequirements) ?? [];
    const storyItems = ((latestStories?.contentJson as Partial<UserStoriesDocumentContent> | null)?.stories) ?? [];
    const testItems = ((latestTests?.contentJson as Partial<TestCasesDocumentContent> | null)?.testCases) ?? [];

    const rows: RtmRow[] = approvedReqs.map((r) => {
      const src = r.sources[0];
      const ref = src?.sourceRef as unknown as SourceReference | undefined;
      const srsCodes = srsItems.filter((s) => s.parentBrCode === r.code).map((s) => s.code);
      const userStoryCodes = storyItems.filter((s) => s.relatedRequirementCode === r.code).map((s) => s.code);
      const testCaseCodes = testItems.filter((t) => t.relatedRequirementCode === r.code).map((t) => t.code);

      return {
        requirementId: r.id,
        code: r.code,
        title: r.title,
        status: r.status,
        groundingType: r.groundingType,
        sourceDocument: src?.document.title ?? 'Manual Entry',
        sourceRefLabel: ref?.label ?? 'Analyst Input',
        srsCodes,
        userStoryCodes,
        testCaseCodes,
        fullyCovered: srsCodes.length > 0 && userStoryCodes.length > 0 && testCaseCodes.length > 0,
      };
    });

    const total = rows.length;
    const coveredBySrs = rows.filter((r) => r.srsCodes.length > 0).length;
    const coveredByStories = rows.filter((r) => r.userStoryCodes.length > 0).length;
    const coveredByTests = rows.filter((r) => r.testCaseCodes.length > 0).length;

    return {
      totalApprovedRequirements: total,
      coveredBySrs,
      coveredByStories,
      coveredByTests,
      srsCoveragePercent: total > 0 ? Math.round((coveredBySrs / total) * 100) : 0,
      storyCoveragePercent: total > 0 ? Math.round((coveredByStories / total) * 100) : 0,
      testCoveragePercent: total > 0 ? Math.round((coveredByTests / total) * 100) : 0,
      rows,
    };
  }

  async update(
    user: AuthenticatedUser,
    projectId: string,
    artifactId: string,
    input: UpdateArtifactInput,
  ): Promise<GeneratedArtifactDetail> {
    const existing = await this.prisma.generatedArtifact.findFirst({
      where: { id: artifactId, projectId },
    });
    if (!existing) throw new NotFoundException('Generated document not found.');
    if (existing.version !== input.version) {
      throw new ConflictException({
        error: 'VERSION_CONFLICT',
        message: 'Document was updated by another user. Refresh and try again.',
      });
    }

    const currentContent = existing.contentJson as Record<string, unknown>;
    const nextContent = input.sections
      ? { ...currentContent, sections: input.sections }
      : currentContent;

    const finalizing = input.status === 'FINALIZED' && existing.status !== 'FINALIZED';

    await this.prisma.generatedArtifact.update({
      where: { id: artifactId },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        contentJson: nextContent as object,
        ...(finalizing ? { finalizedById: user.id, finalizedAt: new Date() } : {}),
        version: { increment: 1 },
      },
    });

    if (finalizing) {
      await this.prisma.activityLog.create({
        data: {
          projectId,
          actorId: user.id,
          action: `${existing.artifactType}_FINALIZED`,
          entityType: 'ARTIFACT',
          entityId: artifactId,
        },
      });
    }

    return this.getById(projectId, artifactId);
  }

  async exportArtifact(projectId: string, artifactId: string, format: string) {
    const artifact = await this.getById(projectId, artifactId);
    const baseName = sanitizeDownloadFilename(artifact.title).replace(/\s+/g, '_');

    if (format !== 'docx' && format !== 'pdf') {
      throw new BadRequestException({
        error: 'UNSUPPORTED_EXPORT_FORMAT',
        message: 'Supported export formats are "pdf" and "docx".',
      });
    }

    const mimeType =
      format === 'docx'
        ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        : 'application/pdf';

    if (artifact.artifactType === 'BRS') {
      const brs = artifact.contentJson as unknown as BrsDocumentContent;
      const buffer =
        format === 'docx'
          ? await exportBrsToDocx(artifact.title, brs, artifact.status)
          : await exportBrsToPdf(artifact.title, brs, artifact.status);
      return { filename: `${baseName}.${format}`, mimeType, buffer };
    }

    const payload = this.buildStructuredPayload(artifact);
    const buffer =
      format === 'docx'
        ? await exportStructuredToDocx(payload)
        : await exportStructuredToPdf(payload);

    return { filename: `${baseName}.${format}`, mimeType, buffer };
  }

  private buildStructuredPayload(artifact: GeneratedArtifactDetail): StructuredExportPayload {
    if (artifact.artifactType === 'SRS') {
      const srs = artifact.contentJson as unknown as SrsDocumentContent;
      return {
        title: artifact.title,
        subtitle: 'ANALYSTIQ · SYSTEM REQUIREMENTS SPECIFICATION',
        metadata: [
          ['Project', srs.projectName],
          ['Target ERP', srs.targetErp],
          ['Version', `v${srs.versionNumber}`],
          ['Status', artifact.status],
          ['System Requirements', String(srs.systemRequirements.length)],
        ],
        blocks: [
          ...srs.sections.map((s) => ({
            heading: `${s.number}. ${s.title}`,
            body: s.body,
            ...(s.key === 'functional_requirements'
              ? {
                  headers: ['SR ID', 'Parent BR', 'Title', 'Category', 'Priority', 'Acceptance Criteria'],
                  rows: srs.systemRequirements.map((r) => [
                    r.code,
                    r.parentBrCode,
                    r.title,
                    r.category,
                    r.priority,
                    r.acceptanceCriteria,
                  ]),
                }
              : {}),
            ...(s.key === 'roles_permissions' && srs.rolesAndPermissions.length > 0
              ? {
                  headers: ['Role', 'Responsibilities'],
                  rows: srs.rolesAndPermissions.map((rp) => [rp.role, rp.responsibilities]),
                }
              : {}),
          })),
        ],
      };
    }

    if (artifact.artifactType === 'USER_STORIES') {
      const doc = artifact.contentJson as unknown as UserStoriesDocumentContent;
      return {
        title: artifact.title,
        subtitle: 'ANALYSTIQ · USER STORIES & ACCEPTANCE CRITERIA',
        metadata: [
          ['Project', doc.projectName],
          ['Target ERP', doc.targetErp],
          ['Version', `v${doc.versionNumber}`],
          ['Stories', String(doc.stories.length)],
        ],
        blocks: doc.stories.map((s) => ({
          heading: `${s.code} — ${s.title} (${s.relatedRequirementCode})`,
          body: `As a ${s.asA}, I want to ${s.iWant}, so that ${s.soThat}`,
          headers: ['#', 'Acceptance Criterion'],
          rows: s.acceptanceCriteria.map((ac, i) => [`AC-${i + 1}`, ac]),
        })),
      };
    }

    const tcDoc = artifact.contentJson as unknown as TestCasesDocumentContent;
    return {
      title: artifact.title,
      subtitle: 'ANALYSTIQ · FUNCTIONAL TEST CASES',
      metadata: [
        ['Project', tcDoc.projectName],
        ['Target ERP', tcDoc.targetErp],
        ['Version', `v${tcDoc.versionNumber}`],
        ['Test Cases', String(tcDoc.testCases.length)],
      ],
      blocks: [
        {
          heading: 'Functional Test Suite',
          headers: ['TC ID', 'Type', 'Req ID', 'Scenario', 'Test Data', 'Expected Result'],
          rows: tcDoc.testCases.map((tc) => [
            tc.code,
            tc.scenarioType,
            tc.relatedRequirementCode,
            tc.scenario,
            tc.testData,
            tc.expectedResult,
          ]),
        },
      ],
    };
  }

  private async loadApprovedInputs(projectId: string) {
    const project = await this.prisma.project.findUnique({ where: { id: projectId } });
    if (!project) {
      throw new NotFoundException({ error: 'PROJECT_NOT_FOUND', message: 'Project not found.' });
    }
    const [approvedReqs, actors, processes, rules, openQuestions] = await Promise.all([
      this.prisma.requirement.findMany({
        where: { projectId, status: RequirementStatus.APPROVED },
        orderBy: { code: 'asc' },
        include: {
          actor: { select: { name: true } },
          process: { select: { name: true } },
          sources: { include: { document: { select: { title: true } } }, take: 1 },
        },
      }),
      this.prisma.businessActor.findMany({ where: { projectId }, orderBy: { code: 'asc' } }),
      this.prisma.businessProcess.findMany({ where: { projectId }, orderBy: { code: 'asc' } }),
      this.prisma.businessRule.findMany({ where: { projectId }, orderBy: { code: 'asc' } }),
      this.prisma.analysisFinding.findMany({
        where: { projectId, findingType: 'CLARIFICATION_QUESTION', status: 'OPEN' },
        orderBy: { code: 'asc' },
      }),
    ]);
    return { project, approvedReqs, actors, processes, rules, openQuestions };
  }

  private async persistArtifact(
    user: AuthenticatedUser,
    projectId: string,
    artifactType: 'BRS' | 'SRS' | 'USER_STORIES' | 'TEST_CASES',
    title: string,
    versionNumber: number,
    content: object,
    approvedRequirementIds: string[],
  ): Promise<GeneratedArtifactDetail> {
    const created = await this.prisma.generatedArtifact.create({
      data: {
        projectId,
        artifactType,
        title,
        versionNumber,
        status: 'DRAFT',
        contentJson: content,
        sourceSnapshot: { approvedRequirementIds, generatedAt: new Date().toISOString() },
        generatedById: user.id,
      },
    });
    await this.prisma.activityLog.create({
      data: {
        projectId,
        actorId: user.id,
        action: `${artifactType}_GENERATED`,
        entityType: 'ARTIFACT',
        entityId: created.id,
        metadata: { versionNumber, approvedRequirements: approvedRequirementIds.length },
      },
    });
    return this.getById(projectId, created.id);
  }

  private mapSummary(r: {
    id: string;
    projectId: string;
    artifactType: GeneratedArtifactSummary['artifactType'];
    title: string;
    versionNumber: number;
    status: 'DRAFT' | 'FINALIZED';
    version: number;
    contentJson: unknown;
    generatedBy: { fullName: string };
    finalizedBy: { fullName: string } | null;
    finalizedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  }): GeneratedArtifactSummary {
    const content = r.contentJson as Partial<{
      businessRequirements: unknown[];
      systemRequirements: unknown[];
      stories: unknown[];
      testCases: unknown[];
      outstandingQuestions: unknown[];
    }>;
    const itemCount =
      content.businessRequirements?.length ??
      content.systemRequirements?.length ??
      content.stories?.length ??
      content.testCases?.length ??
      0;
    return {
      id: r.id,
      projectId: r.projectId,
      artifactType: r.artifactType,
      title: r.title,
      versionNumber: r.versionNumber,
      status: r.status,
      version: r.version,
      approvedRequirementCount: itemCount,
      outstandingQuestionCount: content.outstandingQuestions?.length ?? 0,
      generatedByName: r.generatedBy.fullName,
      finalizedByName: r.finalizedBy?.fullName ?? null,
      finalizedAt: r.finalizedAt ? r.finalizedAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    };
  }
}

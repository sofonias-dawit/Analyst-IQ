import { z } from 'zod';
import {
  AiProviderType,
  DocumentStatus,
  DocumentType,
  FileFormat,
  GlobalRole,
  GroundingType,
  Priority,
  ProjectRole,
  ProjectStatus,
  RequirementStatus,
  RequirementType,
  TargetErp,
} from './enums';

export const passwordSchema = z
  .string()
  .min(10, 'Password must be at least 10 characters long.')
  .max(128, 'Password must be at most 128 characters long.');

export const emailSchema = z.string().trim().toLowerCase().email('Please provide a valid email.');

export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  fullName: z.string().trim().min(2, 'Full name is required.').max(120),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Password is required.'),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const passwordResetRequestSchema = z.object({
  email: emailSchema,
});
export type PasswordResetRequestInput = z.infer<typeof passwordResetRequestSchema>;

export const passwordResetConfirmSchema = z.object({
  token: z.string().min(16, 'Invalid reset token.'),
  newPassword: passwordSchema,
});
export type PasswordResetConfirmInput = z.infer<typeof passwordResetConfirmSchema>;

export const updateProfileSchema = z
  .object({
    fullName: z.string().trim().min(2).max(120).optional(),
    currentPassword: z.string().min(1).optional(),
    newPassword: passwordSchema.optional(),
  })
  .refine((data) => !(data.newPassword && !data.currentPassword), {
    message: 'Current password is required to set a new password.',
    path: ['currentPassword'],
  });
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export const updateAdminUserSchema = z.object({
  globalRole: z.nativeEnum(GlobalRole).optional(),
  isActive: z.boolean().optional(),
});
export type UpdateAdminUserInput = z.infer<typeof updateAdminUserSchema>;

export const createProjectSchema = z.object({
  name: z.string().trim().min(2, 'Project name must be at least 2 characters.').max(120),
  description: z.string().trim().max(2000).optional(),
  targetErp: z.nativeEnum(TargetErp).default(TargetErp.ODOO),
});
export type CreateProjectInput = z.infer<typeof createProjectSchema>;

export const updateProjectSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  targetErp: z.nativeEnum(TargetErp).optional(),
});
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;

export const archiveProjectSchema = z.object({
  status: z.nativeEnum(ProjectStatus),
});
export type ArchiveProjectInput = z.infer<typeof archiveProjectSchema>;

export const addProjectMemberSchema = z.object({
  email: emailSchema,
  role: z.nativeEnum(ProjectRole).default(ProjectRole.ANALYST),
});
export type AddProjectMemberInput = z.infer<typeof addProjectMemberSchema>;

export const updateProjectMemberSchema = z.object({
  role: z.nativeEnum(ProjectRole),
});
export type UpdateProjectMemberInput = z.infer<typeof updateProjectMemberSchema>;

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().trim().max(200).optional(),
});
export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

export const projectListQuerySchema = paginationQuerySchema.extend({
  status: z.nativeEnum(ProjectStatus).optional(),
});
export type ProjectListQuery = z.infer<typeof projectListQuerySchema>;

export const updateAiSettingsSchema = z.object({
  provider: z.nativeEnum(AiProviderType).optional(),
  allowExternalEgress: z.boolean().optional(),
  ollamaBaseUrl: z.string().url().optional(),
  chatModel: z.string().trim().min(1).max(120).optional(),
  embedModel: z.string().trim().min(1).max(120).optional(),
  requestTimeoutMs: z.number().int().min(5000).max(600000).optional(),
  maxUploadMb: z.number().int().min(1).max(200).optional(),
});
export type UpdateAiSettingsInput = z.infer<typeof updateAiSettingsSchema>;

export interface ApiErrorEnvelope {
  statusCode: number;
  error: string;
  message: string;
  details?: Array<{ field?: string; reason: string }>;
  requestId?: string;
  timestamp: string;
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface PublicUser {
  id: string;
  email: string;
  fullName: string;
  globalRole: GlobalRole;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface ProjectSummary {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  targetErp: TargetErp;
  status: ProjectStatus;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
  memberCount: number;
  documentCount: number;
  requirementCount: number;
  approvedRequirementCount: number;
  pendingReviewCount: number;
  openFindingCount: number;
  artifactCount: number;
  myRole: ProjectRole | null;
}

export interface DashboardSummary {
  totalProjects: number;
  activeProjects: number;
  uploadedDocuments: number;
  extractedRequirements: number;
  approvedRequirements: number;
  pendingReviews: number;
  detectedConflicts: number;
  generatedDocuments: number;
  requirementsByStatus: Record<RequirementStatus, number>;
  requirementsByGrounding: Record<GroundingType, number>;
  projectProgress: Array<{
    id: string;
    name: string;
    targetErp: TargetErp;
    documentCount: number;
    requirementCount: number;
    approvedRequirementCount: number;
    approvalPercentage: number;
  }>;
  recentActivity: Array<{
    id: string;
    projectId: string | null;
    projectName: string | null;
    actorName: string | null;
    action: string;
    entityType: string;
    entityId: string | null;
    createdAt: string;
  }>;
}

export const bulkReviewRequirementsSchema = z.object({
  requirementIds: z.array(z.string().uuid()).min(1).max(100),
  status: z.nativeEnum(RequirementStatus),
  note: z.string().trim().max(500).optional(),
});
export type BulkReviewRequirementsInput = z.infer<typeof bulkReviewRequirementsSchema>;

export interface GlobalSearchResult {
  projects: Array<{ id: string; name: string; targetErp: TargetErp }>;
  documents: Array<{ id: string; projectId: string; title: string; status: DocumentStatus }>;
  requirements: Array<{
    id: string;
    projectId: string;
    code: string;
    title: string;
    status: RequirementStatus;
  }>;
}

export interface AiTestConnectionResult {
  ok: boolean;
  provider: AiProviderType;
  latencyMs: number;
  message: string;
  models?: string[];
}

export interface AiSettingsView {
  provider: AiProviderType;
  allowExternalEgress: boolean;
  ollamaBaseUrl: string;
  chatModel: string;
  embedModel: string;
  requestTimeoutMs: number;
  maxUploadMb: number;
  externalWarningActive: boolean;
}

// ---------------------------------------------------------------------------
// Phase 3 — Documents, Chunks & Analysis Jobs
// ---------------------------------------------------------------------------

export const updateDocumentSchema = z.object({
  title: z.string().trim().min(2).max(200).optional(),
  documentType: z.nativeEnum(DocumentType).optional(),
});
export type UpdateDocumentInput = z.infer<typeof updateDocumentSchema>;

export interface SourceReference {
  label: string;
  excerpt: string;
  pageStart?: number;
  pageEnd?: number;
  headingPath?: string[];
  paragraphIndex?: number;
  quoteVerified?: boolean;
}

export interface DocumentVersionView {
  id: string;
  versionNumber: number;
  originalFilename: string;
  fileFormat: FileFormat;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  pageCount: number | null;
  errorMessage: string | null;
  createdAt: string;
}

export interface DocumentSummary {
  id: string;
  projectId: string;
  title: string;
  documentType: DocumentType;
  status: DocumentStatus;
  currentVersionId: string | null;
  latestVersion: DocumentVersionView | null;
  versionCount: number;
  chunkCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentChunkView {
  id: string;
  chunkIndex: number;
  content: string;
  tokenCount: number;
  pageStart: number | null;
  pageEnd: number | null;
  headingPath: string[];
  paragraphIndex: number | null;
  sourceRef: SourceReference;
}

export interface AnalysisJobView {
  id: string;
  projectId: string;
  documentVersionId: string | null;
  jobType: string;
  status: string;
  progress: number;
  modelName: string | null;
  attempts: number;
  errorCode: string | null;
  errorMessage: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Phase 4 — Requirements Management, Review Workflow & Analysis Findings
// ---------------------------------------------------------------------------

export const createRequirementSchema = z.object({
  title: z.string().trim().min(3, 'Title must be at least 3 characters.').max(240),
  description: z.string().trim().min(5, 'Description must be at least 5 characters.').max(2000),
  requirementType: z.nativeEnum(RequirementType).default(RequirementType.BUSINESS),
  priority: z.nativeEnum(Priority).default(Priority.MEDIUM),
  groundingType: z.nativeEnum(GroundingType).default(GroundingType.EXPLICIT),
  actorId: z.string().uuid().nullable().optional(),
  processId: z.string().uuid().nullable().optional(),
});
export type CreateRequirementInput = z.infer<typeof createRequirementSchema>;

export const updateRequirementSchema = z.object({
  version: z.number().int().min(1),
  title: z.string().trim().min(3).max(240).optional(),
  description: z.string().trim().min(5).max(2000).optional(),
  requirementType: z.nativeEnum(RequirementType).optional(),
  priority: z.nativeEnum(Priority).optional(),
  groundingType: z.nativeEnum(GroundingType).optional(),
  actorId: z.string().uuid().nullable().optional(),
  processId: z.string().uuid().nullable().optional(),
  note: z.string().trim().max(500).optional(),
});
export type UpdateRequirementInput = z.infer<typeof updateRequirementSchema>;

export const reviewRequirementSchema = z.object({
  status: z.nativeEnum(RequirementStatus),
  note: z.string().trim().max(1000).optional(),
});
export type ReviewRequirementInput = z.infer<typeof reviewRequirementSchema>;

export const createCommentSchema = z.object({
  body: z.string().trim().min(1, 'Comment cannot be empty.').max(2000),
});
export type CreateCommentInput = z.infer<typeof createCommentSchema>;

export const requirementListQuerySchema = paginationQuerySchema.extend({
  status: z.nativeEnum(RequirementStatus).optional(),
  requirementType: z.nativeEnum(RequirementType).optional(),
  groundingType: z.nativeEnum(GroundingType).optional(),
  priority: z.nativeEnum(Priority).optional(),
  documentId: z.string().uuid().optional(),
});
export type RequirementListQuery = z.infer<typeof requirementListQuerySchema>;

export const FindingStatusEnum = {
  OPEN: 'OPEN',
  ACCEPTED: 'ACCEPTED',
  DISMISSED: 'DISMISSED',
  RESOLVED: 'RESOLVED',
} as const;
export type FindingStatusValue = (typeof FindingStatusEnum)[keyof typeof FindingStatusEnum];

export const updateFindingStatusSchema = z.object({
  status: z.enum(['OPEN', 'ACCEPTED', 'DISMISSED', 'RESOLVED']),
});
export type UpdateFindingStatusInput = z.infer<typeof updateFindingStatusSchema>;

export const updateBusinessRuleSchema = z.object({
  statement: z.string().trim().min(5).max(1000).optional(),
  conditionText: z.string().trim().max(600).nullable().optional(),
  approvalThreshold: z.string().trim().max(200).nullable().optional(),
  reviewStatus: z.nativeEnum(RequirementStatus).optional(),
});
export type UpdateBusinessRuleInput = z.infer<typeof updateBusinessRuleSchema>;

export const updateBusinessActorSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  responsibilities: z.string().trim().max(1000).nullable().optional(),
  reviewStatus: z.nativeEnum(RequirementStatus).optional(),
});
export type UpdateBusinessActorInput = z.infer<typeof updateBusinessActorSchema>;

export interface RequirementSourceView {
  id: string;
  documentId: string;
  documentTitle: string;
  chunkId: string | null;
  sourceRef: SourceReference;
  quote: string | null;
}

export interface RequirementCommentView {
  id: string;
  authorId: string;
  authorName: string;
  body: string;
  createdAt: string;
}

export interface RequirementRevisionView {
  id: string;
  changeType: string;
  changedByName: string;
  note: string | null;
  previousData: Record<string, unknown> | null;
  newData: Record<string, unknown>;
  createdAt: string;
}

export interface RequirementView {
  id: string;
  projectId: string;
  code: string;
  title: string;
  description: string;
  requirementType: RequirementType;
  priority: Priority;
  status: RequirementStatus;
  groundingType: GroundingType;
  origin: 'AI_EXTRACTED' | 'MANUAL';
  version: number;
  confidenceScore: number | null;
  actorName: string | null;
  processName: string | null;
  reviewedByName: string | null;
  reviewedAt: string | null;
  sources: RequirementSourceView[];
  commentCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface RequirementDetailView extends RequirementView {
  actorId: string | null;
  processId: string | null;
  comments: RequirementCommentView[];
  revisions: RequirementRevisionView[];
}

export interface BusinessActorView {
  id: string;
  code: string;
  name: string;
  actorType: string;
  responsibilities: string | null;
  groundingType: GroundingType;
  reviewStatus: RequirementStatus;
  sourceChunkId: string | null;
  sourceRef: SourceReference | null;
}

export interface BusinessRuleView {
  id: string;
  code: string;
  statement: string;
  conditionText: string | null;
  approvalThreshold: string | null;
  groundingType: GroundingType;
  reviewStatus: RequirementStatus;
  sourceChunkId: string | null;
  sourceRef: SourceReference | null;
}

export interface AnalysisFindingView {
  id: string;
  code: string;
  findingType: string;
  severity: string;
  title: string;
  description: string;
  suggestedClarification: string | null;
  status: FindingStatusValue;
  relatedRequirementIds: string[];
  sourceRef: SourceReference | null;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Phase 5 — Generated Artifacts (BRS / SRS) & Export
// ---------------------------------------------------------------------------

export const ArtifactTypeEnum = {
  BRS: 'BRS',
  SRS: 'SRS',
  USER_STORIES: 'USER_STORIES',
  TEST_CASES: 'TEST_CASES',
  GAP_REPORT: 'GAP_REPORT',
  RTM: 'RTM',
} as const;
export type ArtifactTypeValue = (typeof ArtifactTypeEnum)[keyof typeof ArtifactTypeEnum];

export const generateArtifactSchema = z.object({
  artifactType: z.enum(['BRS', 'SRS', 'USER_STORIES', 'TEST_CASES']).default('BRS'),
  title: z.string().trim().min(3).max(200).optional(),
  scopeSummary: z.string().trim().max(2000).optional(),
  objectives: z.array(z.string().trim().min(3).max(500)).max(20).optional(),
  assumptions: z.array(z.string().trim().min(3).max(500)).max(20).optional(),
  constraints: z.array(z.string().trim().min(3).max(500)).max(20).optional(),
  dependencies: z.array(z.string().trim().min(3).max(500)).max(20).optional(),
});
export type GenerateArtifactInput = z.infer<typeof generateArtifactSchema>;

export const brsRequirementRowSchema = z.object({
  code: z.string(),
  title: z.string(),
  description: z.string(),
  priority: z.string(),
  requirementType: z.string(),
  groundingType: z.string(),
  actorName: z.string().nullable(),
  processName: z.string().nullable(),
  sourceDocument: z.string(),
  sourceRefLabel: z.string(),
  quote: z.string().nullable(),
});
export type BrsRequirementRow = z.infer<typeof brsRequirementRowSchema>;

export const brsContentSchema = z.object({
  projectName: z.string(),
  targetErp: z.string(),
  generatedAt: z.string(),
  versionNumber: z.number().int(),
  sections: z.array(
    z.object({
      number: z.number().int(),
      key: z.string(),
      title: z.string(),
      body: z.string(),
    }),
  ),
  actors: z.array(
    z.object({
      code: z.string(),
      name: z.string(),
      actorType: z.string(),
      responsibilities: z.string().nullable(),
    }),
  ),
  processes: z.array(
    z.object({
      code: z.string(),
      name: z.string(),
      description: z.string().nullable(),
    }),
  ),
  businessRequirements: z.array(brsRequirementRowSchema),
  businessRules: z.array(
    z.object({
      code: z.string(),
      statement: z.string(),
      conditionText: z.string().nullable(),
      approvalThreshold: z.string().nullable(),
      sourceRefLabel: z.string(),
    }),
  ),
  outstandingQuestions: z.array(
    z.object({
      code: z.string(),
      title: z.string(),
      question: z.string(),
      severity: z.string(),
    }),
  ),
});
export type BrsDocumentContent = z.infer<typeof brsContentSchema>;

export const updateArtifactSchema = z.object({
  version: z.number().int().min(1),
  title: z.string().trim().min(3).max(200).optional(),
  status: z.enum(['DRAFT', 'FINALIZED']).optional(),
  sections: z
    .array(
      z.object({
        number: z.number().int(),
        key: z.string(),
        title: z.string(),
        body: z.string(),
      }),
    )
    .optional(),
});
export type UpdateArtifactInput = z.infer<typeof updateArtifactSchema>;

export interface GeneratedArtifactSummary {
  id: string;
  projectId: string;
  artifactType: ArtifactTypeValue;
  title: string;
  versionNumber: number;
  status: 'DRAFT' | 'FINALIZED';
  version: number;
  approvedRequirementCount: number;
  outstandingQuestionCount: number;
  generatedByName: string;
  finalizedByName: string | null;
  finalizedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GeneratedArtifactDetail extends GeneratedArtifactSummary {
  contentJson: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// SRS, User Stories, Functional Test Cases & RTM
// ---------------------------------------------------------------------------

export interface SrsSystemRequirementRow {
  code: string;
  parentBrCode: string;
  title: string;
  description: string;
  category: 'FUNCTIONAL' | 'NON_FUNCTIONAL' | 'DATA' | 'INTEGRATION' | 'VALIDATION';
  priority: string;
  acceptanceCriteria: string;
}

export interface SrsDocumentContent {
  projectName: string;
  targetErp: string;
  generatedAt: string;
  versionNumber: number;
  sections: Array<{ number: number; key: string; title: string; body: string }>;
  systemRequirements: SrsSystemRequirementRow[];
  rolesAndPermissions: Array<{ role: string; responsibilities: string }>;
  businessRules: Array<{ code: string; statement: string; approvalThreshold: string | null }>;
}

export interface UserStoryRow {
  code: string;
  title: string;
  asA: string;
  iWant: string;
  soThat: string;
  relatedRequirementCode: string;
  priority: string;
  acceptanceCriteria: string[];
}

export interface UserStoriesDocumentContent {
  projectName: string;
  targetErp: string;
  generatedAt: string;
  versionNumber: number;
  stories: UserStoryRow[];
}

export interface TestCaseRow {
  code: string;
  scenario: string;
  scenarioType: 'POSITIVE' | 'NEGATIVE' | 'BOUNDARY';
  relatedRequirementCode: string;
  preconditions: string;
  steps: string[];
  testData: string;
  expectedResult: string;
  actualResult: string;
  status: 'NOT_RUN' | 'PASSED' | 'FAILED' | 'BLOCKED';
}

export interface TestCasesDocumentContent {
  projectName: string;
  targetErp: string;
  generatedAt: string;
  versionNumber: number;
  testCases: TestCaseRow[];
}

export interface RtmRow {
  requirementId: string;
  code: string;
  title: string;
  status: RequirementStatus;
  groundingType: GroundingType;
  sourceDocument: string;
  sourceRefLabel: string;
  srsCodes: string[];
  userStoryCodes: string[];
  testCaseCodes: string[];
  fullyCovered: boolean;
}

export interface RtmSummary {
  totalApprovedRequirements: number;
  coveredBySrs: number;
  coveredByStories: number;
  coveredByTests: number;
  srsCoveragePercent: number;
  storyCoveragePercent: number;
  testCoveragePercent: number;
  rows: RtmRow[];
}

// ---------------------------------------------------------------------------
// Process Diagrams & Project-Aware AI Assistant
// ---------------------------------------------------------------------------

export const diagramNodeSchema = z.object({
  id: z.string().min(1),
  type: z.enum(['start', 'end', 'activity', 'decision', 'approval', 'exception']).default('activity'),
  position: z.object({ x: z.number(), y: z.number() }),
  data: z.object({
    label: z.string().min(1).max(200),
    actor: z.string().max(120).optional(),
    condition: z.string().max(240).optional(),
    sourceRef: z.string().max(120).optional(),
  }),
});
export type DiagramNode = z.infer<typeof diagramNodeSchema>;

export const diagramEdgeSchema = z.object({
  id: z.string().min(1),
  source: z.string().min(1),
  target: z.string().min(1),
  label: z.string().max(120).optional(),
});
export type DiagramEdge = z.infer<typeof diagramEdgeSchema>;

export const generateDiagramSchema = z.object({
  title: z.string().trim().min(2).max(200).optional(),
  processId: z.string().uuid().optional(),
});
export type GenerateDiagramInput = z.infer<typeof generateDiagramSchema>;

export const updateDiagramSchema = z.object({
  version: z.number().int().min(1),
  title: z.string().trim().min(2).max(200).optional(),
  nodes: z.array(diagramNodeSchema).optional(),
  edges: z.array(diagramEdgeSchema).optional(),
});
export type UpdateDiagramInput = z.infer<typeof updateDiagramSchema>;

export interface ProcessDiagramSummary {
  id: string;
  projectId: string;
  processId: string | null;
  title: string;
  version: number;
  nodeCount: number;
  edgeCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProcessDiagramDetail extends ProcessDiagramSummary {
  nodes: DiagramNode[];
  edges: DiagramEdge[];
}

export const askAssistantSchema = z.object({
  threadId: z.string().uuid().optional(),
  question: z.string().trim().min(3, 'Question must be at least 3 characters.').max(2000),
});
export type AskAssistantInput = z.infer<typeof askAssistantSchema>;

export interface AssistantCitation {
  type: 'DOCUMENT_CHUNK' | 'REQUIREMENT' | 'BUSINESS_RULE' | 'ACTOR' | 'FINDING';
  code?: string;
  title: string;
  sourceLabel: string;
  excerpt: string;
  documentId?: string;
  chunkId?: string;
}

export interface AssistantMessageView {
  id: string;
  role: 'USER' | 'ASSISTANT';
  content: string;
  citations: AssistantCitation[];
  insufficientData: boolean;
  modelName: string | null;
  createdAt: string;
}

export interface AssistantThreadSummary {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messageCount: number;
}

export interface AssistantAnswerResponse {
  threadId: string;
  userMessage: AssistantMessageView;
  assistantMessage: AssistantMessageView;
}

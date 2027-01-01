export const GlobalRole = {
  ADMIN: 'ADMIN',
  BUSINESS_ANALYST: 'BUSINESS_ANALYST',
  REVIEWER: 'REVIEWER',
} as const;
export type GlobalRole = (typeof GlobalRole)[keyof typeof GlobalRole];

export const ProjectRole = {
  OWNER: 'OWNER',
  ANALYST: 'ANALYST',
  REVIEWER: 'REVIEWER',
} as const;
export type ProjectRole = (typeof ProjectRole)[keyof typeof ProjectRole];

export const ProjectStatus = {
  ACTIVE: 'ACTIVE',
  ARCHIVED: 'ARCHIVED',
} as const;
export type ProjectStatus = (typeof ProjectStatus)[keyof typeof ProjectStatus];

export const DocumentType = {
  BRS: 'BRS',
  SRS: 'SRS',
  BUSINESS_MANUAL: 'BUSINESS_MANUAL',
  PROCEDURE_MANUAL: 'PROCEDURE_MANUAL',
  SOP: 'SOP',
  POLICY: 'POLICY',
  OPERATIONAL_MANUAL: 'OPERATIONAL_MANUAL',
  USER_MANUAL: 'USER_MANUAL',
  ORG_STRUCTURE: 'ORG_STRUCTURE',
  PROCESS_DOC: 'PROCESS_DOC',
  FUNCTIONAL_SPEC: 'FUNCTIONAL_SPEC',
  BUSINESS_FORM: 'BUSINESS_FORM',
  AUDIT_REPORT: 'AUDIT_REPORT',
  EXISTING_SYSTEM_DOC: 'EXISTING_SYSTEM_DOC',
  OTHER: 'OTHER',
} as const;
export type DocumentType = (typeof DocumentType)[keyof typeof DocumentType];

export const FileFormat = {
  PDF: 'PDF',
  DOCX: 'DOCX',
  TXT: 'TXT',
} as const;
export type FileFormat = (typeof FileFormat)[keyof typeof FileFormat];

export const DocumentStatus = {
  UPLOADED: 'UPLOADED',
  PROCESSING: 'PROCESSING',
  ANALYZED: 'ANALYZED',
  FAILED: 'FAILED',
} as const;
export type DocumentStatus = (typeof DocumentStatus)[keyof typeof DocumentStatus];

export const GroundingType = {
  EXPLICIT: 'EXPLICIT',
  INFERRED: 'INFERRED',
  SUGGESTED: 'SUGGESTED',
  MISSING_UNCLEAR: 'MISSING_UNCLEAR',
} as const;
export type GroundingType = (typeof GroundingType)[keyof typeof GroundingType];

export const RequirementType = {
  BUSINESS: 'BUSINESS',
  FUNCTIONAL: 'FUNCTIONAL',
  NON_FUNCTIONAL: 'NON_FUNCTIONAL',
  DATA: 'DATA',
  INTEGRATION: 'INTEGRATION',
  VALIDATION: 'VALIDATION',
} as const;
export type RequirementType = (typeof RequirementType)[keyof typeof RequirementType];

export const RequirementStatus = {
  DRAFT: 'DRAFT',
  UNDER_REVIEW: 'UNDER_REVIEW',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
} as const;
export type RequirementStatus = (typeof RequirementStatus)[keyof typeof RequirementStatus];

export const Priority = {
  LOW: 'LOW',
  MEDIUM: 'MEDIUM',
  HIGH: 'HIGH',
  CRITICAL: 'CRITICAL',
} as const;
export type Priority = (typeof Priority)[keyof typeof Priority];

export const AiProviderType = {
  OLLAMA: 'ollama',
  OPENAI_COMPATIBLE: 'openai_compatible',
  GEMINI: 'gemini',
  MOCK: 'mock',
} as const;
export type AiProviderType = (typeof AiProviderType)[keyof typeof AiProviderType];

export const TargetErp = {
  ODOO: 'ODOO',
  SAP: 'SAP',
  DYNAMICS_365: 'DYNAMICS_365',
  ERPNEXT: 'ERPNEXT',
  OTHER: 'OTHER',
} as const;
export type TargetErp = (typeof TargetErp)[keyof typeof TargetErp];

export const COOKIE_NAMES = {
  ACCESS_TOKEN: 'analystiq_at',
  REFRESH_TOKEN: 'analystiq_rt',
  CSRF_TOKEN: 'analystiq_csrf',
} as const;

export const CSRF_HEADER_NAME = 'x-csrf-token';

'use client';

import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileSearch,
  Lightbulb,
  Sparkles,
  XCircle,
} from 'lucide-react';
import type { GroundingType, RequirementStatus } from '@analystiq/shared';

export function StatusBadge({ status }: { status: RequirementStatus }) {
  const map: Record<RequirementStatus, { cls: string; label: string; Icon: typeof Clock }> = {
    DRAFT: {
      cls: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
      label: 'Draft',
      Icon: Clock,
    },
    UNDER_REVIEW: {
      cls: 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300',
      label: 'Under Review',
      Icon: FileSearch,
    },
    APPROVED: {
      cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
      label: 'Approved',
      Icon: CheckCircle2,
    },
    REJECTED: {
      cls: 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300',
      label: 'Rejected',
      Icon: XCircle,
    },
  };
  const { cls, label, Icon } = map[status];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${cls}`}>
      <Icon className="h-3 w-3" />
      {label}
    </span>
  );
}

export function GroundingBadge({ grounding }: { grounding: GroundingType }) {
  const map: Record<GroundingType, { cls: string; label: string; Icon: typeof CheckCircle2 }> = {
    EXPLICIT: {
      cls: 'bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300',
      label: 'Explicit',
      Icon: CheckCircle2,
    },
    INFERRED: {
      cls: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300',
      label: 'Inferred',
      Icon: Sparkles,
    },
    SUGGESTED: {
      cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
      label: 'Suggested',
      Icon: Lightbulb,
    },
    MISSING_UNCLEAR: {
      cls: 'bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300',
      label: 'Unclear',
      Icon: AlertCircle,
    },
  };
  const { cls, label, Icon } = map[grounding];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${cls}`}>
      <Icon className="h-3 w-3" />
      {label}
    </span>
  );
}

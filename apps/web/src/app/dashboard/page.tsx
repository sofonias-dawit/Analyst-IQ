'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileCheck2,
  FileText,
  FolderKanban,
  ListChecks,
  Plus,
} from 'lucide-react';
import type { DashboardSummary } from '@analystiq/shared';
import { AppShell } from '@/components/app-shell';
import { apiFetch, ApiClientError } from '@/lib/api';

export default function DashboardPage() {
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<DashboardSummary>('/dashboard/summary')
      .then(setData)
      .catch((err) => setError(err instanceof ApiClientError ? err.message : 'Failed to load dashboard.'))
      .finally(() => setLoading(false));
  }, []);

  const kpis = data
    ? [
        { label: 'Total Projects', value: data.totalProjects, icon: FolderKanban, tone: 'text-accent' },
        { label: 'Uploaded Documents', value: data.uploadedDocuments, icon: FileText, tone: 'text-sky-600' },
        { label: 'Extracted Requirements', value: data.extractedRequirements, icon: ListChecks, tone: 'text-indigo-600' },
        { label: 'Approved Requirements', value: data.approvedRequirements, icon: CheckCircle2, tone: 'text-emerald-600' },
        { label: 'Pending Reviews', value: data.pendingReviews, icon: Clock, tone: 'text-amber-600' },
        { label: 'Detected Conflicts', value: data.detectedConflicts, icon: AlertTriangle, tone: 'text-rose-600' },
        { label: 'Generated Documents', value: data.generatedDocuments, icon: FileCheck2, tone: 'text-teal-600' },
      ]
    : [];

  return (
    <AppShell
      title="Dashboard"
      subtitle="Live metrics computed from your authorized analysis projects."
      actions={
        <Link href="/projects" className="btn-primary">
          <Plus className="h-4 w-4" />
          New Project
        </Link>
      }
    >
      {loading && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 7 }).map((_, i) => (
            <div key={i} className="card h-24 animate-pulse bg-slate-200/60 dark:bg-slate-800/60" />
          ))}
        </div>
      )}

      {error && (
        <div className="card border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </div>
      )}

      {data && !loading && (
        <div className="space-y-6">
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {kpis.map((kpi) => {
              const Icon = kpi.icon;
              return (
                <div key={kpi.label} className="card flex items-start justify-between p-5">
                  <div>
                    <div className="text-xs font-medium text-textSecondary">{kpi.label}</div>
                    <div className="mt-2 text-2xl font-semibold tabular-nums text-textPrimary">
                      {kpi.value}
                    </div>
                  </div>
                  <Icon className={`h-5 w-5 ${kpi.tone}`} />
                </div>
              );
            })}
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="card p-5">
              <h2 className="mb-4 text-sm font-semibold text-textPrimary">
                Requirements by Review Status
              </h2>
              <div className="space-y-3 text-xs">
                {(
                  [
                    ['APPROVED', 'Approved', 'bg-emerald-500'],
                    ['UNDER_REVIEW', 'Under Review', 'bg-blue-500'],
                    ['DRAFT', 'Draft (Unreviewed)', 'bg-slate-400'],
                    ['REJECTED', 'Rejected', 'bg-rose-500'],
                  ] as const
                ).map(([key, label, color]) => {
                  const count = data.requirementsByStatus[key] ?? 0;
                  const pct =
                    data.extractedRequirements > 0
                      ? Math.round((count / data.extractedRequirements) * 100)
                      : 0;
                  return (
                    <div key={key}>
                      <div className="mb-1 flex items-center justify-between">
                        <span className="font-medium text-textPrimary">{label}</span>
                        <span className="font-mono text-textSecondary">
                          {count} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                        <div className={`h-full rounded-full ${color} transition-all`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="card p-5">
              <h2 className="mb-4 text-sm font-semibold text-textPrimary">
                Evidence Grounding Breakdown
              </h2>
              <div className="space-y-3 text-xs">
                {(
                  [
                    ['EXPLICIT', 'Explicit (Source Verified)', 'bg-teal-500'],
                    ['INFERRED', 'Inferred from Context', 'bg-indigo-500'],
                    ['SUGGESTED', 'Suggested Improvement', 'bg-amber-500'],
                    ['MISSING_UNCLEAR', 'Missing / Unclear', 'bg-orange-500'],
                  ] as const
                ).map(([key, label, color]) => {
                  const count = data.requirementsByGrounding[key] ?? 0;
                  const pct =
                    data.extractedRequirements > 0
                      ? Math.round((count / data.extractedRequirements) * 100)
                      : 0;
                  return (
                    <div key={key}>
                      <div className="mb-1 flex items-center justify-between">
                        <span className="font-medium text-textPrimary">{label}</span>
                        <span className="font-mono text-textSecondary">
                          {count} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                        <div className={`h-full rounded-full ${color} transition-all`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <section className="card p-5 lg:col-span-2">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-textPrimary">Project Analysis Progress</h2>
                <Link href="/projects" className="text-xs font-medium text-accent hover:underline">
                  View all
                </Link>
              </div>

              {data.projectProgress.length === 0 ? (
                <div className="rounded-lg border border-dashed border-borderSubtle p-8 text-center">
                  <p className="text-sm font-medium text-textPrimary">No active projects yet</p>
                  <p className="mt-1 text-xs text-textSecondary">
                    Create your first business analysis project to organize manuals and requirements.
                  </p>
                  <Link href="/projects" className="btn-primary mt-4">
                    Create Project
                  </Link>
                </div>
              ) : (
                <div className="space-y-4">
                  {data.projectProgress.map((proj) => (
                    <Link
                      key={proj.id}
                      href={`/projects/${proj.id}`}
                      className="block rounded-lg border border-borderSubtle p-4 transition hover:border-blue-500/50"
                    >
                      <div className="flex items-center justify-between">
                        <div className="font-medium text-textPrimary">{proj.name}</div>
                        <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-textSecondary dark:bg-slate-800">
                          {proj.targetErp}
                        </span>
                      </div>
                      <div className="mt-2 flex items-center justify-between text-xs text-textSecondary">
                        <span>
                          {proj.documentCount} docs · {proj.approvedRequirementCount}/
                          {proj.requirementCount} requirements approved
                        </span>
                        <span className="font-mono font-medium tabular-nums">
                          {proj.approvalPercentage}%
                        </span>
                      </div>
                      <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                        <div
                          className="h-full rounded-full bg-accent transition-all"
                          style={{ width: `${proj.approvalPercentage}%` }}
                        />
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </section>

            <section className="card p-5">
              <h2 className="mb-4 text-sm font-semibold text-textPrimary">Recent Activity</h2>
              {data.recentActivity.length === 0 ? (
                <p className="text-xs text-textSecondary">No activity recorded yet.</p>
              ) : (
                <ul className="space-y-3">
                  {data.recentActivity.map((item) => (
                    <li key={item.id} className="border-b border-borderSubtle pb-3 last:border-0 last:pb-0">
                      <div className="text-xs font-medium text-textPrimary">
                        {item.action.replace(/_/g, ' ')}
                      </div>
                      <div className="mt-0.5 text-[11px] text-textSecondary">
                        {item.actorName ?? 'System'}
                        {item.projectName ? ` · ${item.projectName}` : ''}
                      </div>
                      <div className="mt-0.5 font-mono text-[10px] text-slate-400">
                        {new Date(item.createdAt).toLocaleString()}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}
    </AppShell>
  );
}
